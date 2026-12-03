// A file browser for the focused pane's folder: Herdr's Files panel, plus a right-click menu
// (copy a path, rename, new file or folder, move to Trash, show in Finder, open in an editor,
// hand the path to an agent), drag a row onto a folder to move it, and a filter that finds
// any file. Another machine's folder works the same, run there, without Finder or editors.
import { View, div, svg } from "gpui-kit";
import { v_flex, h_flex, Editor, EditorState, InputState, Input, ScrollHandle, TextView } from "gpui-base";
import { spaces, panes, focused, agents, exec, readTextFile, writeTextFile, watchFolder, theme, settings, window, run, openOverlay, notify } from "herdr";

// The panels share data in one VM, but their host tasks belong to separate copies.
const scans = globalThis[Symbol.for("herdr.repoStatus.v2")] ??= new Map();
// What the menu overlay (files-tree-menu, another copy) shows and runs.
const menus = globalThis[Symbol.for("files-tree.menu.v1")] ??= { open: null };
// A path Cmd-clicked in a terminal: link.js leaves it in the storage it shares with this panel.
function takeLink() {
  try {
    const raw = localStorage.getItem("files-tree.link");
    if (!raw) return null;
    localStorage.removeItem("files-tree.link");
    return JSON.parse(raw);
  } catch { return null; }
}

async function repoStatus(root, on, { after, visiting, urgent, allowInactive }, cx, current) {
  const repo = JSON.stringify([on, root]), now = Date.now();
  for (const [key, scan] of scans) {
    if (scan.pollAt <= now || (!scan.pollAt && scan.task.is_done())) scans.delete(key);
  }
  while (current()) {
    let scan = scans.get(repo);
    const pending = scan && !scan.pollAt && !scan.task.is_done();
    const reusable = scan?.status?.code === 0 && Date.now() < scan.pollAt
      && (scan.started >= after || (!urgent && Date.now() < scan.watchAt));
    if (!reusable && (!pending || (visiting && scan.started !== undefined && scan.started < after))) {
      if (!allowInactive && window()?.active === false) return null;
      const next = {};
      next.task = cx.spawn(async cx => {
        await cx.sleep(25); // Let both listeners for a watch batch join before starting Git.
        if (!allowInactive && window()?.active === false) return;
        next.started = Date.now();
        try {
          next.status = await exec("git", ["--no-optional-locks", "-c", "core.fsmonitor=false", "status", "--porcelain=v1", "-z", "--no-renames", "--untracked-files=all"], { cwd: root, on });
        } catch (error) {
          next.error = error;
        } finally {
          const finished = Date.now(), duration = finished - next.started;
          const delay = duration < 500 ? 0 : Math.min(60000, 5 * duration);
          next.watchAt = finished + delay;
          next.pollAt = finished + Math.max(10000, delay);
          if (next.status?.code !== 0 && scans.get(repo) === next) scans.delete(repo);
        }
      });
      scans.set(repo, next);
      scan = next;
    }
    // Resume through our own host task, so another copy's close cannot cancel our follow-up work.
    while (current() && !scan.pollAt && !scan.task.is_done()) await cx.sleep(50);
    if (!current()) return null;
    if (!scan.pollAt) continue; // The scanning copy closed or reloaded.
    return scan;
  }
  return null;
}

function location() {
  const space = spaces().find(s => s.active), f = focused();
  const pane = f?.pane ? panes().find(p => p.pane === f.pane) : null;
  const on = f?.pane === null ? (f.terminal?.includes("/") ? f.terminal.split("/")[0] : null) : space?.machine ?? null;
  return { cwd: pane?.cwd || f?.cwd || space?.folder, on, space: space?.id };
}
const key = () => JSON.stringify(location());
// Herdr's editor knows languages by name, not extension. It has no Kotlin grammar, so .kt and
// .kts stay plain (borrowing Java's colors only some lines, which reads worse than none).
const LANG = { py: "python", sh: "bash", zsh: "bash", bash: "bash", xml: "xml", java: "java", ts: "js", tsx: "js", mts: "js", cts: "js", jsx: "js", mjs: "js", toml: "yaml", jsonc: "json", svelte: "html", vue: "html" };
const PER_FOLDER = 500, TOTAL = 5000, MATCHES = 200, SCAN_MATCHES = 5000, SEARCH_FILES = 40000;
const EDITORS = ["Android Studio", "Visual Studio Code", "Cursor", "Zed", "IntelliJ IDEA", "IntelliJ IDEA CE", "WebStorm", "Sublime Text"];
const parentOf = (path) => path.includes("/") ? path.slice(0, path.lastIndexOf("/")) : "";
const nameOf = (path) => path.slice(path.lastIndexOf("/") + 1);
// Files that read better rendered: Markdown as a document, HTML as a page (Herdr's view has no CSS).
// Herdr's HTML view draws no CSS or scripts: drop them (and <head>) so their text doesn't show.
const pageBody = (html) => html.replace(/<head[\s\S]*?<\/head>|<style[\s\S]*?<\/style>|<script[\s\S]*?<\/script>|<!--[\s\S]*?-->/gi, "");
const docKind = (path) => /\.(md|markdown)$/i.test(path ?? "") ? "md" : /\.html?$/i.test(path ?? "") ? "html" : null;
// `to` (absolute) relative to the folder `from`, with ../ when it lies outside.
function relativeTo(from, to) {
  const a = from.split("/").filter(Boolean), b = to.split("/").filter(Boolean);
  let i = 0;
  while (i < a.length && i < b.length && a[i] === b[i]) i++;
  return [...Array(a.length - i).fill(".."), ...b.slice(i)].join("/");
}

// One folder's entries. A folder says whether it is a Gradle module (build.gradle[.kts]) and,
// with `packages` (inside a source root), the single-folder chain under it ("example/shop"),
// which the tree shows as one package row, as IntelliJ's Compact Middle Packages does.
async function directory(path, on, packages) {
  const script = 'r=$1; deep=$2; n=0; for p in "$r"/* "$r"/.[!.]* "$r"/..?*; do [ -e "$p" ] || [ -L "$p" ] || continue; name=${p##*/}; [ "$name" = .git ] && continue; mod=0; chain=; if [ -d "$p" ]; then kind=d; { [ -f "$p/build.gradle" ] || [ -f "$p/build.gradle.kts" ]; } && mod=1; if [ "$deep" = 1 ]; then q=$p; i=0; while [ $i -lt 30 ]; do c=; k=0; for x in "$q"/* "$q"/.[!.]* "$q"/..?*; do [ -e "$x" ] || [ -L "$x" ] || continue; [ "${x##*/}" = .DS_Store ] && continue; k=$((k+1)); c=$x; [ $k -gt 1 ] && break; done; if [ $k = 1 ] && [ -d "$c" ] && [ ! -L "$c" ]; then chain="$chain/${c##*/}"; q=$c; i=$((i+1)); else break; fi; done; fi; else kind=f; fi; printf "%s\\0%s\\0%s\\0%s\\0" "$kind" "$name" "$mod" "${chain#/}"; n=$((n+1)); [ "$n" -gt 500 ] && break; done; test -d "$r"';
  const r = await exec("sh", ["-c", script, "files", path, packages ? "1" : "0"], { on });
  if (r.code !== 0) throw new Error(r.stderr || "Cannot list this folder");
  const fields = r.stdout.split("\0"), out = [];
  for (let i = 0; i + 3 < fields.length; i += 4) out.push({ name: fields[i + 1], dir: fields[i] === "d", module: fields[i + 2] === "1", chain: fields[i + 3] });
  return out;
}

// IntelliJ's Project view, by Gradle's standard layout: source roots (blue, green for tests),
// resource roots, packages inside source roots, modules, and excluded build output.
const SOURCE = /(?:^|\/)src\/([^/]+)\/(java|kotlin|res|resources|assets)(\/.*)?$/;
const inSource = (path) => { const m = path.match(SOURCE); return Boolean(m) && (m[2] === "java" || m[2] === "kotlin"); };
// IntelliJ's source and test root colors; the theme's ANSI blue and green are too pale for this.
const SOURCE_BLUE = "#4C8DF6", TEST_GREEN = "#5FB865";
const EXCLUDED = new Set(["build", ".gradle", ".kotlin"]);
function folderLook(path, entry, t) {
  const m = path.match(SOURCE), test = Boolean(m) && /test/i.test(m[1]);
  const code = Boolean(m) && (m[2] === "java" || m[2] === "kotlin");
  if (m && !m[3]) return code ? { icon: "folder-source", color: test ? TEST_GREEN : SOURCE_BLUE } : { icon: "folder-resources", color: test ? TEST_GREEN : t.ansi3 };
  if (code) return { icon: "folder-package", color: t.muted };
  if (!m && EXCLUDED.has(entry.name)) return { icon: "folder-excluded", color: t.blocked, dim: true };
  if (entry.module) return { icon: "folder-module", color: SOURCE_BLUE, bold: true };
  return { icon: "folder", color: t.muted };
}
const BADGES = {
  kt: ["K", "ansi5"], java: ["J", "ansi1"], gradle: ["G", "ansi6"], xml: ["<>", "ansi3"], html: ["<>", "ansi1"],
  py: ["Py", "ansi4"], yml: ["Y", "ansi1"], yaml: ["Y", "ansi1"], json: ["{}", "ansi3"], md: ["M", "ansi4"],
  properties: ["P", "dim"], toml: ["T", "ansi6"], sh: ["$", "ansi2"], zsh: ["$", "ansi2"], bash: ["$", "ansi2"],
  js: ["JS", "ansi3"], mjs: ["JS", "ansi3"], ts: ["TS", "ansi4"], tsx: ["TS", "ansi4"], swift: ["S", "ansi1"], css: ["#", "ansi4"],
  png: ["I", "ansi5"], jpg: ["I", "ansi5"], jpeg: ["I", "ansi5"], webp: ["I", "ansi5"], gif: ["I", "ansi5"], svg: ["I", "ansi5"],
};
function fileIcon(name, t) {
  const lower = name.toLowerCase();
  const ext = lower.endsWith(".gradle.kts") ? "gradle" : lower.endsWith(".kts") ? "kt" : lower.includes(".") ? lower.slice(lower.lastIndexOf(".") + 1) : "";
  const badge = BADGES[ext];
  if (!badge) return svg("mods/files-tree/file.svg").size(14).flex_none().text_color(t.muted);
  return h_flex().size(14).flex_none().rounded(3).bg(t[badge[1]]).items_center().justify_center()
    .text_size(badge[0].length > 1 ? 7 : 9).font_bold().text_color(t.background).child(badge[0]);
}

// Every file under root, for the filter: Git's list (tracked and new, not ignored), else find.
const LIST_ALL = `cd "$1" || exit 1
if git rev-parse --is-inside-work-tree >/dev/null 2>&1; then git ls-files -co --exclude-standard -z | head -c 8000000
else find . -maxdepth 12 \\( -name .git -o -name node_modules -o -name build -o -name .gradle -o -name .venv -o -name dist \\) -prune -o -type f -print0 | head -c 8000000; fi`;

// File operations, run with sh on the folder's machine. Exit 3: the target already exists.
const OPS = {
  rename: '[ -e "$2" ] && [ ! "$1" -ef "$2" ] && exit 3; mv -- "$1" "$2"',
  move: '[ -e "$2" ] && [ ! "$1" -ef "$2" ] && exit 3; mv -- "$1" "$2"',
  file: '[ -e "$1" ] && exit 3; mkdir -p -- "$(dirname -- "$1")" && : > "$1"',
  folder: '[ -e "$1" ] && exit 3; mkdir -p -- "$1"',
  // Copies $1 into folder $2 under its own name, or "name copy.ext", "name copy 2.ext", … if taken.
  copy: 'src=$1; name=${src##*/}; case "$name" in ?*.*) base=${name%.*}; ext=.${name##*.};; *) base=$name; ext=;; esac; t="$2/$name"; n=1; while [ -e "$t" ]; do [ $n = 1 ] && t="$2/$base copy$ext" || t="$2/$base copy $n$ext"; n=$((n+1)); done; cp -R -- "$src" "$t" && printf %s "$t"',
  trash: 'if command -v trash >/dev/null 2>&1; then trash "$1"; elif [ -d "$HOME/.Trash" ]; then n=$(basename -- "$1"); d="$HOME/.Trash/$n"; [ -e "$d" ] && d="$HOME/.Trash/$n $(date +%H.%M.%S)"; mv -- "$1" "$d"; elif command -v gio >/dev/null 2>&1; then gio trash -- "$1"; else echo "No Trash here" >&2; exit 4; fi',
};

export default class FilesTree extends View {
  init(_props, cx) {
    this.saved = new Map();
    this.scroll = ScrollHandle.new(); // the tree keeps its place while a file is open
    this.entries = new Map(); this.folders = new Set(); this.pending = new Set(); this.marks = {};
    this.edit = null; // { mode: "rename" | "file" | "folder", path, parent, input }
    this.drag = null; this.dropOn = null; // a row held down, and the folder it is over
    this.query = ""; this.all = null; // the filter, and every file under the root for it
    this.filter = InputState.new({ placeholder: "Find a file" });
    this.filter.on("change", (_e, cx) => { this.query = this.filter.value(); if (this.query && !this.all) this.loadAll(cx); cx.notify(); });
    this.filter.on("submit", (_e, cx) => { const first = this.matches()[0]; if (first && this.leave()) this.show(first, cx); });
    this.editors = []; this.mac = false; // Finder, default app and editors are macOS only
    exec("uname").then((r) => {
      this.mac = r.code === 0 && r.stdout.trim() === "Darwin";
      if (!this.mac) return;
      return exec("sh", ["-c", 'for a; do [ -d "/Applications/$a.app" ] && echo "$a"; done; exit 0', "sh", ...EDITORS]).then((r) => {
        this.editors = r.code === 0 ? r.stdout.split("\n").filter(Boolean) : [];
      });
    }).catch(() => {});
    this.refresh(cx);
    cx.timer.every(500, cx => this.refreshIfDue(cx));
    // A menu item chosen in the overlay runs here, with this panel's cx.
    cx.timer.every(60, cx => {
      const link = this.context?.cwd && !this.on ? takeLink() : null;
      if (link && Date.now() - link.at < 5000 && this.leave()) { this.show(relativeTo(this.root, link.path), cx, null, link); cx.notify(); }
      const item = menus.chosen;
      if (!item || menus.open?.owner !== this) return;
      menus.chosen = null; menus.open = null;
      item.run(cx);
      cx.notify();
    });
  }

  refreshIfDue(cx) {
    const active = window()?.active !== false, context = this.context;
    const refocused = active && this.windowActive === false;
    this.windowActive = active;
    if (!context) return;
    if (refocused && (context.dirtyAt || !context.watch)) context.catchUp = true;
    if (!active || this.loading) return;
    const now = Date.now();
    if (context.catchUp || (context.dirtyAt && now >= context.watchAt) || now >= context.pollAt) this.refresh(cx);
  }

  watch(root, context, cx) {
    if (context.on || context.watch?.root === root) return;
    context.watch?.pending?.cancel();
    const watch = { root };
    context.watch = watch;
    cx.spawn(async cx => {
      try {
        while (this.context === context && context.watch === watch) {
          watch.pending = watchFolder(root);
          const paths = await watch.pending;
          if (paths.length && context.watch === watch && this.current(context)) {
            context.dirtyAt = Date.now() + 1;
            this.allStale(cx);
            this.checkFile(cx);
            this.refreshIfDue(cx);
          }
        }
      } catch {
        if (context.watch === watch) context.watch = null;
      }
    });
  }

  current(context) {
    return this.context === context && key() === context.key;
  }

  async loadFolder(path, context) {
    const { on, cwd: root } = context;
    const entries = await directory(path ? `${root}/${path}` : root, on, inSource(path));
    if (!this.current(context) || (path && !this.folders.has(path))) return;
    const used = [...this.entries.entries()].filter(([p]) => p !== path).reduce((n, [, e]) => n + e.length, 0);
    this.entries.set(path, entries.slice(0, Math.max(0, Math.min(PER_FOLDER, TOTAL - used))).sort((a, b) => Number(b.dir) - Number(a.dir) || a.name.localeCompare(b.name)));
    if (entries.length > PER_FOLDER || used + entries.length > TOTAL) this.limited = true;
  }

  refresh(cx) {
    const { cwd, on } = location(), next = key();
    const visiting = next !== this.context?.key;
    if (visiting) {
      if (this.context) {
        const draft = this.dirty ? { text: this.code.value(), base: this.base } : this.code ? null : this.pendingDraft;
        this.saved.set(this.context.key, { folders: this.folders, file: this.file, draft });
        this.context.watch?.pending?.cancel();
      }
      const saved = this.saved.get(next);
      this.context = { key: next, cwd, on, dirtyAt: 0 }; this.root = cwd; this.on = on; this.entries = new Map(); this.folders = new Set(saved?.folders);
      this.pending = new Set(); this.marks = {}; this.show(null); this.error = null; this.limited = false;
      this.loading = false; this.all = null; this.cancelEdit();
      if (this.query.trim()) this.loadAll(cx);
      if (saved?.file) this.show(saved.file, cx, saved.draft);
    }
    const context = this.context;
    const now = Date.now();
    if (!cwd) {
      context.catchUp = false;
      context.dirtyAt = 0;
      context.pollAt = now + 10000;
      return;
    }
    if (this.loading) return;
    if (context.catchUp && !context.dirtyAt) context.dirtyAt = now + 1;
    const request = {
      after: visiting ? now + 1 : context.dirtyAt || (context.lastStatus ?? -1) + 1,
      visiting,
      urgent: visiting || context.catchUp,
      allowInactive: visiting,
    };
    context.catchUp = false;
    context.pollAt = context.watchAt = now + 10000;
    this.loading = true;
    this.limited = false;
    cx.spawn(async cx => {
      try {
        this.watch(cwd, context, cx);
        const dirtyAtListing = context.dirtyAt;
        for (const path of ["", ...this.folders]) {
          if (!this.current(context)) return;
          await this.loadFolder(path, context).catch((e) => { if (!path) throw e; this.folders.delete(path); });
        }
        cx.notify(); // show the new listing now; Git's marks follow
        const top = await exec("git", ["rev-parse", "--show-toplevel", "--show-prefix"], { cwd, on }).catch(() => null);
        if (!this.current(context)) return;
        const marks = {};
        let covered = dirtyAtListing;
        if (top?.code === 0) {
          const [root, prefix = ""] = top.stdout.split("\n");
          const scan = await repoStatus(root, on, request, cx, () => this.context === context);
          if (!scan || !this.current(context)) return;
          const { status, started, pollAt, watchAt } = scan;
          context.lastStatus = started;
          context.pollAt = pollAt;
          context.watchAt = watchAt;
          covered = Math.min(dirtyAtListing, started);
          if (request.urgent && request.after > started) context.catchUp = true;
          if (status?.code === 0) for (const entry of status.stdout.split("\0").filter(Boolean).slice(0, TOTAL)) {
            const xy = entry.slice(0, 2), rel = entry.slice(3);
            // Keyed under the panel's folder (not Git's real path), so a folder reached through a symlink still matches.
            if (!rel.startsWith(prefix)) continue;
            marks[`${cwd}/${rel.slice(prefix.length)}`] = xy === "??" || xy.includes("A") ? "A" : xy.includes("U") ? "U" : xy.includes("D") ? "D" : "M";
          }
        } else {
          context.watchAt = Date.now();
        }
        if (!this.current(context)) return;
        if (context.dirtyAt <= covered) context.dirtyAt = 0;
        this.marks = marks; this.error = null;
        this.checkFile(cx);
      } catch (e) { if (this.current(context)) this.error = String(e); }
      finally {
        if (this.context === context) this.loading = false;
        cx.notify();
      }
    });
  }

  // Reads the folders again now, after this panel changed them.
  reload(cx) {
    if (!this.context) return;
    this.context.catchUp = true;
    this.allStale(cx);
    if (this.loading) { this.context.dirtyAt = Date.now() + 1; return; }
    this.refresh(cx);
  }

  toggle(path, cx) {
    if (this.folders.has(path)) {
      for (const folder of [...this.folders]) if (folder === path || folder.startsWith(path + "/")) {
        this.folders.delete(folder);
        this.entries.delete(folder);
      }
    } else this.openFolder(path, cx);
    cx.notify();
  }

  openFolder(path, cx) {
    if (!path || this.folders.has(path)) return;
    this.folders.add(path);
    if (!this.entries.has(path) && !this.pending.has(path)) {
      const context = this.context;
      this.pending.add(path);
      cx.spawn(async cx => {
        try { await this.loadFolder(path, context); }
        catch (e) { if (this.current(context)) this.error = String(e); }
        finally { if (this.context === context) this.pending.delete(path); cx.notify(); }
      });
    }
  }

  // Opens a file; `draft` ({ text, base }) brings back unsaved edits kept while in another space.
  show(path, cx, draft, at) {
    this.code?.release(); this.code = null; this.file = path; this.fileError = null;
    this.base = null; this.dirty = false; this.warned = null; this.stale = null; this.preview = false; this.doc = null;
    this.pendingDraft = draft ?? null; // kept until the editor holds it, so leaving again doesn't drop it
    if (!path || !cx) return;
    const context = this.context, root = this.root, on = this.on;
    cx.spawn(async cx => {
      try {
        const text = await readTextFile(`${root}/${path}`, { on });
        if (this.file !== path || !this.current(context)) return;
        if (text === null) { this.fileError = "This file is no longer available"; return; }
        if (text.includes("\0")) { this.fileError = "Binary file · no text preview"; return; }
        const t = theme(), name = nameOf(path), ext = name.includes(".") ? name.split(".").pop() : "txt";
        const editable = !on && text.length <= 400000;
        const code = EditorState.new({ language: LANG[ext] ?? ext, readonly: !editable,
          value: text.length > 400000 ? text.slice(0, 400000) + "\n… (file truncated)" : draft && editable ? draft.text : text,
          syntax: { keyword: t.ansi5, string: t.ansi2, comment: t.dim, function: t.ansi4, type: t.ansi3, number: t.ansi1, constant: t.ansi6 } });
        this.code = code; this.pendingDraft = null;
        if (at?.line) this.goTo(code, at.line, at.column);
        if (editable) {
          this.base = draft ? draft.base : text;
          this.dirty = Boolean(draft) && draft.text !== draft.base;
          if (draft && text !== draft.base) this.stale = text;
          code.on("change", (_e, cx) => {
            const dirty = code.value() !== this.base;
            if (this.code === code && dirty !== this.dirty) { this.dirty = dirty; this.warned = null; cx.notify(); }
          });
        }
      } catch { if (this.file === path && this.current(context)) this.fileError = "Cannot preview this file (binary, too large, or unreadable)"; }
      finally { cx.notify(); }
    });
  }

  // Follows changes made on disk to the open file: taken in when there are no edits here,
  // offered with Reload when there are.
  checkFile(cx) {
    const code = this.code, path = this.file;
    if (!code || this.base === null || this.saving || this.checking) return;
    this.checking = true;
    cx.spawn(async cx => {
      try {
        const text = await readTextFile(`${this.root}/${path}`);
        if (this.code !== code || text === null || this.saving) return;
        const stale = text === this.base ? null : text;
        if (stale === this.stale) return;
        this.stale = stale;
        if (stale !== null && !this.dirty) this.reloadFile();
        cx.notify();
      } catch {}
      finally { this.checking = false; }
    });
  }

  // Replaces the editor's text with what is on disk (this.stale), keeping the cursor where it fits.
  reloadFile() {
    const code = this.code, text = this.stale ?? this.base;
    if (!code || text === null) return;
    const at = code.selected_range();
    this.base = text; this.stale = null; this.dirty = false; this.warned = null; this.doc = null;
    code.set_value(text);
    const n = Math.min(at.start, text.length);
    try { code.set_selected_range({ start: n, end: n }); } catch {}
  }

  // The open Markdown or HTML file, rendered. Built once per text: the editor can't change it
  // while the preview shows, and a change on disk (reloadFile) clears it.
  docView() {
    const text = this.code.value(), kind = docKind(this.file);
    if (this.doc?.text !== text) this.doc = { text, body: kind === "html" ? pageBody(text) : text };
    const view = kind === "md" ? TextView.markdown(`files-md-${this.file}`, this.doc.body) : TextView.html(`files-html-${this.file}`, this.doc.body);
    return view.selectable(true).on_link_click((url, cx) => this.openLink(url, cx));
  }

  // A link in a preview: web and mail links go to the browser; a relative path opens here.
  openLink(url, cx) {
    if (/^(https?|mailto):/i.test(url)) {
      if (!this.on) exec(this.mac ? "open" : "xdg-open", [url]).catch(() => {});
      return;
    }
    const path = decodeURIComponent(url.replace(/^file:\/\//, "").replace(/[#?].*$/, ""));
    if (!path) return;
    let target = relativeTo(this.root, path);
    if (!path.startsWith("/")) {
      const out = [];
      for (const part of `${parentOf(this.file)}/${path}`.split("/")) {
        if (part === "..") { if (out.length && out[out.length - 1] !== "..") out.pop(); else out.push(".."); }
        else if (part && part !== ".") out.push(part);
      }
      target = out.join("/");
    }
    // Keep reading: a linked document opens rendered too.
    if (this.leave()) { this.show(target, cx); this.preview = Boolean(docKind(target)); cx.notify(); }
  }

  // Puts the cursor on a 1-based line (and column), which scrolls it into view.
  goTo(code, line, column) {
    const text = code.value();
    let at = 0;
    for (let n = 1; n < line; n++) { const i = text.indexOf("\n", at); if (i < 0) break; at = i + 1; }
    const end = text.indexOf("\n", at);
    at = Math.min(at + Math.max(0, (column ?? 1) - 1), end < 0 ? text.length : end);
    code.set_selected_range({ start: at, end: at });
  }

  // Writes the edited file only if it still holds what was opened (or last saved).
  save(cx) {
    const code = this.code, path = this.file, base = this.base, root = this.root;
    if (!code || base === null || !this.dirty || this.saving) return;
    const text = code.value();
    this.saving = true;
    cx.spawn(async cx => {
      try {
        await writeTextFile(`${root}/${path}`, text, base);
        if (this.code === code) { this.base = text; this.dirty = code.value() !== text; this.warned = null; this.stale = null; }
      } catch (e) {
        this.say(/changed outside/i.test(String(e)) ? `Not saved: ${nameOf(path)} changed on disk after you opened it. Your edits are still here` : `Not saved: ${String(e).replace(/^Error: /, "")}`);
      } finally { this.saving = false; cx.notify(); }
    });
  }

  // Leaving a file with unsaved edits asks once; doing it again drops them.
  leave() {
    if (!this.dirty || this.warned === this.file) return true;
    this.warned = this.file;
    this.say("Unsaved changes. ⌘S saves them; do that again to drop them");
    return false;
  }

  // --- the filter ------------------------------------------------------------
  // The file list is out of date: read it again now while the filter is in use, else on next use.
  allStale(cx) {
    if (this.query.trim()) this.loadAll(cx);
    else this.all = null;
  }

  loadAll(cx) {
    const context = this.context;
    if (this.allLoading) { this.allAgain = true; return; }
    if (!context?.cwd) return;
    this.allLoading = true;
    cx.spawn(async cx => {
      try {
        const r = await exec("sh", ["-c", LIST_ALL, "sh", context.cwd], { on: context.on, timeout: 15000 });
        if (this.context !== context) return;
        this.all = r.stdout.split("\0").filter(Boolean).slice(0, SEARCH_FILES).map((p) => p.replace(/^\.\//, ""));
      } catch { this.all = []; }
      finally {
        this.allLoading = false;
        if (this.allAgain) { this.allAgain = false; this.loadAll(cx); }
        cx.notify();
      }
    });
  }

  // The shortest names first, picked from every match (up to SCAN_MATCHES), not the first found.
  matches() {
    const words = this.query.trim().toLowerCase().split(/\s+/).filter(Boolean);
    if (!words.length || !this.all) return [];
    const out = [];
    for (const path of this.all) {
      const name = nameOf(path).toLowerCase(), full = path.toLowerCase();
      if (words.every((w) => (w.includes("/") ? full : name).includes(w))) out.push(path);
      if (out.length >= SCAN_MATCHES) break;
    }
    return out.sort((a, b) => nameOf(a).length - nameOf(b).length || a.localeCompare(b)).slice(0, MATCHES);
  }

  // --- the right-click menu ----------------------------------------------------
  // `top` is where a compacted package row starts (its first folder); moving, copying and
  // trashing take the whole chain from there, as the row shows it.
  openMenu(path, dir, cx, top = path) {
    const full = path ? `${this.root}/${path}` : this.root, local = !this.on, name = path ? nameOf(path) : nameOf(this.root);
    const whole = `${this.root}/${top}`, shown = top === path ? name : path.slice(parentOf(top).length).replace(/^\//, "").split("/").join(".");
    const folder = dir ? path : parentOf(path);
    const items = [
      ...(path ? [{ label: "Copy relative path", run: (cx) => cx.write_to_clipboard(path) }] : []),
      { label: "Copy full path", run: (cx) => cx.write_to_clipboard(full) },
      { separator: true },
      { label: "New file…", run: (cx) => this.startEdit("file", folder, cx) },
      { label: "New folder…", run: (cx) => this.startEdit("folder", folder, cx) },
      ...(menus.clip && menus.clip.on === this.on ? [{ label: `Paste "${menus.clip.name}" here`, run: (cx) => this.copyInto(menus.clip.full, folder, cx) }] : []),
      ...(path ? [
        { label: "Rename…", run: (cx) => this.startEdit("rename", path, cx) },
        { label: "Duplicate", run: (cx) => this.copyInto(whole, parentOf(top), cx) },
        { label: dir ? "Copy folder" : "Copy file", run: () => { menus.clip = { full: whole, name: nameOf(top), on: this.on }; } },
        { label: "Move to Trash", danger: true, confirm: `Move "${shown}" to the Trash?`, run: (cx) => this.trash(top, cx) },
      ] : []),
      ...(local && this.mac ? [
        { separator: true },
        { label: "Show in Finder", run: () => exec("open", ["-R", full]).catch(() => {}) },
        ...(dir ? [] : [{ label: "Open in default app", run: () => exec("open", [full]).catch(() => {}) }]),
        ...this.editors.map((app) => ({ label: `Open in ${app}`, run: () => exec("open", ["-a", app, full]).catch(() => {}) })),
      ] : []),
      ...this.agentItems(full),
    ];
    menus.open = { items, title: name, owner: this };
    menus.chosen = null;
    const rows = items.filter((i) => !i.separator).length, gaps = items.length - rows;
    openOverlay({ mod: "files-tree-menu", kind: "popup", width: 250, height: Math.min(560, 16 + rows * 28 + gaps * 9) });
  }

  // Agents in this space on the same machine: their pane gets the path typed in (not sent),
  // to say what to do with it.
  agentItems(full) {
    const space = spaces().find((s) => s.active);
    const tabs = new Set((space?.tabs ?? []).map((tb) => tb.id));
    const here = panes().filter((p) => tabs.has(p.tab) && p.terminal);
    const list = agents().map((a) => ({ a, p: here.find((p) => p.terminal === a.address) })).filter((x) => x.p);
    if (!list.length) return [];
    return [{ separator: true }, ...list.slice(0, 6).map(({ a, p }) => ({
      label: `Give path to ${p.name || a.name || a.program?.name || a.address}`,
      run: (cx) => {
        cx.write_to_clipboard(`${full} `);
        run("pane.focus", { pane: p.pane });
        run("terminal.paste", { terminal: a.address });
      },
    }))];
  }

  // --- rename, new file, new folder -------------------------------------------
  startEdit(mode, path, cx) {
    this.cancelEdit();
    const value = mode === "rename" ? nameOf(path) : "";
    const input = InputState.new({ value, placeholder: mode === "file" ? "File name" : mode === "folder" ? "Folder name" : "" });
    const dot = value.lastIndexOf(".");
    if (value) input.set_selected_range({ start: 0, end: mode === "rename" && dot > 0 ? dot : value.length });
    input.on("submit", (_e, cx) => this.finishEdit(cx));
    input.on("blur", (_e, cx) => { if (this.edit?.input === input) { this.cancelEdit(); cx.notify(); } });
    this.edit = { mode, path, parent: mode === "rename" ? parentOf(path) : path, input };
    if (mode !== "rename" && path) this.openFolder(path, cx);
    this.show(null);
    cx.timer.after(30, () => input.focus());
    cx.notify();
  }

  cancelEdit() {
    this.edit = null;
  }

  finishEdit(cx) {
    const edit = this.edit;
    if (!edit) return;
    const name = edit.input.value().trim();
    this.cancelEdit();
    cx.notify();
    if (!name || (edit.mode === "rename" && name === nameOf(edit.path))) return;
    if (name.includes("/") && edit.mode === "rename") return this.say("A name can't hold /");
    const target = edit.parent ? `${edit.parent}/${name}` : name;
    const args = edit.mode === "rename" ? [`${this.root}/${edit.path}`, `${this.root}/${target}`] : [`${this.root}/${target}`];
    this.op(edit.mode, args, cx, (cx) => {
      if (edit.mode === "rename") this.renamed(edit.path, target);
      if (edit.mode === "file") this.show(target, cx);
      if (edit.mode === "folder") this.openFolder(target, cx);
    });
  }

  // Keeps open folders and the shown file pointing at a renamed or moved path.
  renamed(from, to) {
    const swap = (p) => p === from ? to : p.startsWith(from + "/") ? to + p.slice(from.length) : p;
    this.folders = new Set([...this.folders].map(swap));
    for (const k of [...this.entries.keys()]) if (k === from || k.startsWith(from + "/")) this.entries.delete(k);
    if (this.file) this.file = swap(this.file);
  }

  // Copies a file or folder (a full path) into a folder of this tree, under a free name.
  copyInto(full, folder, cx) {
    this.op("copy", [full, folder ? `${this.root}/${folder}` : this.root], cx, (cx) => { if (folder) this.openFolder(folder, cx); });
  }

  trash(path, cx) {
    this.op("trash", [`${this.root}/${path}`], cx, () => {
      if (this.file === path || this.file?.startsWith(path + "/")) this.show(null);
      this.renamed(path, path);
      this.folders.delete(path);
    });
  }

  move(from, toFolder, cx) {
    const target = toFolder ? `${toFolder}/${nameOf(from)}` : nameOf(from);
    if (target === from || toFolder === from || toFolder.startsWith(from + "/")) return;
    this.op("move", [`${this.root}/${from}`, `${this.root}/${target}`], cx, (cx) => {
      this.renamed(from, target);
      this.openFolder(toFolder, cx);
    });
  }

  op(kind, args, cx, after) {
    const context = this.context;
    cx.spawn(async cx => {
      try {
        const r = await exec("sh", ["-c", OPS[kind], "sh", ...args], { on: context.on, timeout: 30000 });
        if (r.code === 3) this.say(`"${nameOf(args[args.length - 1])}" already exists there`);
        else if (r.code !== 0) this.say(r.stderr.trim() || "That didn't work");
        else if (this.context === context) after?.(cx);
      } catch (e) { this.say(String(e)); }
      this.reload(cx);
      cx.notify();
    });
  }

  say(text) {
    notify({ title: "Files", body: text, level: "error", timeout: 5000 });
  }

  // --- rows --------------------------------------------------------------------
  editRow(t, depth) {
    return h_flex().id("file-edit").h(28).flex_none().pl(8 + depth * 18).pr(6).gap(7).items_center()
      .child(this.edit.mode === "folder" ? svg("mods/files-tree/chevron-right.svg").size(12).flex_none().text_color(t.dim) : div().w(12).flex_none())
      .child(svg(`mods/files-tree/${this.edit.mode === "folder" ? "folder" : "file"}.svg`).size(14).flex_none().text_color(t.muted))
      .on_key_down((e, cx) => { if (e.key === "escape") { this.cancelEdit(); cx.stop_propagation(); cx.notify(); } })
      .child(Input.new(this.edit.input).flex_1().h(24).px(6).rounded(6).border_1().border_color(t.accent).bg(t.background).text_size(12.5).text_color(t.foreground));
  }

  row(t, path, entry, depth, open, top = path) {
    const mark = this.marks[`${this.root}/${path}`];
    if (this.edit?.mode === "rename" && this.edit.path === path) return this.editRow(t, depth);
    const isDrop = this.dropOn === path, look = entry.dir ? folderLook(path, entry, t) : null;
    return h_flex().id(`file-${path}`).h(28).flex_none().pl(8 + depth * 18).pr(8).gap(7).items_center().rounded(7).cursor_pointer()
      .hover(s => s.bg(t.hover))
      .when(isDrop, el => el.bg(t.hover).border_1().border_color(t.accent))
      .when(this.drag?.path === top && this.drag.moved, el => el.opacity(0.5))
      .on_mouse_down("left", (e) => { this.drag = { path: top, x: e.position?.x ?? 0, y: e.position?.y ?? 0, moved: false }; })
      .on_mouse_down("right", (_e, cx) => { cx.stop_propagation(); this.openMenu(path, entry.dir, cx, top); })
      .on_mouse_move((e, cx) => {
        if (!this.drag) return;
        if (e.pressed_button !== "left") { this.drag = null; this.dropOn = null; cx.notify(); return; }
        if (!this.drag.moved && Math.abs((e.position?.x ?? 0) - this.drag.x) + Math.abs((e.position?.y ?? 0) - this.drag.y) > 6) { this.drag.moved = true; cx.notify(); }
        if (!this.drag.moved) return;
        const target = entry.dir ? path : parentOf(path);
        const ok = target !== parentOf(this.drag.path) && target !== this.drag.path && !target.startsWith(this.drag.path + "/");
        const next = ok ? target : null;
        if (next !== this.dropOn) { this.dropOn = next; cx.notify(); }
      })
      .on_mouse_up("left", (_e, cx) => {
        const drag = this.drag, to = this.dropOn;
        this.drag = null; this.dropOn = null;
        if (drag?.moved) { this.dropped = Date.now(); if (to !== null) this.move(drag.path, to, cx); cx.notify(); }
      })
      .on_click((_e, cx) => { if (Date.now() - (this.dropped ?? 0) < 300) return; entry.dir ? this.toggle(path, cx) : this.leave() && this.show(path, cx); })
      .child(entry.dir ? svg(`mods/files-tree/chevron-${open ? "down" : "right"}.svg`).size(12).flex_none().text_color(t.dim) : div().w(12).flex_none())
      .child(look ? svg(`mods/files-tree/${look.icon}.svg`).size(14).flex_none().text_color(look.color) : fileIcon(entry.name, t))
      .child(div().flex_1().min_w(0).truncate().when(Boolean(look?.bold), el => el.font_weight(700)).when(Boolean(look?.dim), el => el.text_color(t.dim))
        .child(entry.chain ? [entry.name, ...entry.chain.split("/")].join(".") : entry.name))
      .when(Boolean(mark), el => el.child(div().text_size(11).text_color(mark === "A" ? t.ansi2 : mark === "D" || mark === "U" ? t.ansi1 : t.blocked).child(mark)));
  }

  // Brings the row of a file just closed into view, if the tree lost its place.
  reveal(path) {
    if (!path || this.query.trim()) return;
    const at = this.order().indexOf(path);
    if (at >= 0) this.scroll.scroll_to_item(at);
  }

  // The paths of the tree's rows, in the order rows() draws them.
  order(prefix = "", out = []) {
    for (const entry of this.entries.get(prefix) ?? []) {
      const base = prefix ? `${prefix}/${entry.name}` : entry.name, path = entry.chain ? `${base}/${entry.chain}` : base;
      out.push(path);
      if (entry.dir && this.folders.has(path)) this.order(path, out);
    }
    return out;
  }

  rows(prefix, depth, out, t) {
    if (out.length >= TOTAL || depth > 40) return out;
    if (this.edit && this.edit.mode !== "rename" && this.edit.path === prefix) out.push(this.editRow(t, depth));
    for (const entry of this.entries.get(prefix) ?? []) {
      if (out.length >= TOTAL) break;
      const base = prefix ? `${prefix}/${entry.name}` : entry.name;
      const path = entry.chain ? `${base}/${entry.chain}` : base, open = this.folders.has(path);
      out.push(this.row(t, path, entry, depth, open, base));
      if (entry.dir && open) this.rows(path, depth + 1, out, t);
    }
    return out;
  }

  matchRows(t) {
    const list = this.matches();
    if (!list.length) return [div().p(8).text_size(12).text_color(t.dim).child(this.all ? "No file matches" : "Looking…")];
    return list.map((path) => {
      const mark = this.marks[`${this.root}/${path}`], dir = parentOf(path);
      return h_flex().id(`match-${path}`).h(28).flex_none().px(8).gap(7).items_center().rounded(7).cursor_pointer().hover(s => s.bg(t.hover))
        .on_mouse_down("right", (_e, cx) => { cx.stop_propagation(); this.openMenu(path, false, cx); })
        .on_click((_e, cx) => { if (this.leave()) this.show(path, cx); })
        .child(fileIcon(nameOf(path), t))
        .child(div().flex_none().truncate().child(nameOf(path)))
        .child(div().flex_1().min_w(0).truncate().text_size(11.5).text_color(t.dim).child(dir))
        .when(Boolean(mark), el => el.child(div().text_size(11).text_color(mark === "A" ? t.ansi2 : mark === "D" || mark === "U" ? t.ansi1 : t.blocked).child(mark)));
    });
  }

  render(cx) {
    if (key() !== this.context?.key) this.refresh(cx);
    else this.refreshIfDue(cx);
    const t = theme();
    const font = this.code ? settings() : null;
    const searching = Boolean(this.query.trim());
    return v_flex().id("files-tree").size_full().min_h(0).rounded(10).overflow_hidden().bg(t.background).border_1().border_color(t.border).text_color(t.foreground).text_size(13)
      .on_key_down((e, cx) => {
        if (this.file && e.key === "s" && e.modifiers.platform && !e.modifiers.shift) { this.save(cx); cx.stop_propagation(); }
        else if (this.preview && e.key === "escape") { this.preview = false; cx.stop_propagation(); cx.notify(); }
      })
      .child(h_flex().h(42).flex_none().px(14).gap(8).items_center().border_b(1).border_color(t.border)
        .when(Boolean(this.file), el => el.child(div().id("files-back").w(20).cursor_pointer().text_color(t.muted).on_click((_e, cx) => { if (this.preview) { this.preview = false; cx.notify(); return; } const back = this.file; if (this.leave()) { this.show(null); this.reveal(back); } cx.notify(); }).child("←")))
        .child(div().font_semibold().child("Files"))
        .child(div().flex_1().min_w(0).truncate().text_right().text_size(12).text_color(t.dim).child(this.file ?? this.root?.split(/[\\/]/).pop() ?? ""))
        .when(Boolean(this.code) && Boolean(docKind(this.file)), el => el
          .when(docKind(this.file) === "html" && this.mac && !this.on, el => el.child(div().id("files-browser").flex_none().px(8).h(24).rounded(6).items_center().flex().cursor_pointer()
            .border_1().border_color(t.border).text_size(12).hover((s) => s.bg(t.hover))
            .on_click(() => { exec("open", [`${this.root}/${this.file}`]).catch(() => {}); }).child("Browser")))
          .child(div().id("files-preview").flex_none().px(8).h(24).rounded(6).items_center().flex().cursor_pointer()
            .border_1().border_color(this.preview ? t.accent : t.border).text_color(this.preview ? t.accent : t.foreground).text_size(12).hover((s) => s.bg(t.hover))
            .on_click((_e, cx) => { this.preview = !this.preview; this.doc = null; cx.notify(); }).child(this.preview ? "Source" : "Preview")))
        .when(this.stale !== null && this.stale !== undefined, el => el.child(div().id("files-reload").flex_none().px(8).h(24).rounded(6).items_center().flex().cursor_pointer()
          .border_1().border_color(t.blocked).text_color(t.blocked).text_size(12).hover((s) => s.bg(t.hover))
          .on_click((_e, cx) => { this.reloadFile(); cx.notify(); }).child("Changed on disk · Reload")))
        .when(this.dirty, el => el.child(div().id("files-save").flex_none().px(8).h(24).rounded(6).items_center().flex().cursor_pointer()
          .bg(t.accent).text_color(t.solid_foreground).text_size(12).hover((s) => s.opacity(0.88))
          .on_click((_e, cx) => this.save(cx)).child(this.saving ? "Saving…" : "Save ⌘S"))))
      .when(!this.file, el => el
        .child(h_flex().id("files-tree-filter").flex_none().px(8).pt(8).pb(2).gap(6).items_center()
          .on_key_down((e, cx) => { if (e.key === "escape" && this.query) { this.filter.set_value(""); this.query = ""; cx.stop_propagation(); cx.notify(); } })
          .child(Input.new(this.filter).flex_1().h(28).px(8).rounded(7).border_1().border_color(t.input).bg(t.background).text_size(12.5).text_color(t.foreground)))
        .child(v_flex().id("files-tree-list").flex_1().min_h(0).overflow_y_scrollbar().track_scroll(this.scroll).p(6)
          .on_mouse_down("right", (_e, cx) => this.openMenu("", true, cx))
          .on_mouse_up("left", (_e, cx) => { if (this.drag) { this.drag = null; this.dropOn = null; cx.notify(); } })
          .children(searching ? this.matchRows(t) : this.rows("", 0, [], t))
          .when(!searching && (Boolean(this.error) || !this.entries.get("")?.length), el => el.child(div().p(8).text_size(12).text_color(t.dim).child(this.error || (this.loading ? "Loading files…" : this.root ? "No files" : "No folder"))))
          .when(!searching && this.limited, el => el.child(div().p(8).text_size(11).text_color(t.dim).child("File list limited to 500 entries per folder and 5,000 total")))))
      .when(Boolean(this.file), el => el.child(this.code && this.preview
        ? div().id(`files-doc-${this.file}`).flex_1().min_h(0).overflow_y_scrollbar().px(18).py(14).text_size(14).child(this.docView())
        : this.code
        ? Editor.new(this.code).font_family(font.font_family).text_size(font.font_size).flex_1().min_h(0)
        : div().p(12).text_color(t.dim).child(this.fileError || "Loading file…")));
  }
}
