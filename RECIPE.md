# files-tree

Herdr's Files panel for the focused pane's folder, drawn like IntelliJ's Project view: Gradle modules, blue source roots, green test roots, compact packages, dimmed build folders and a colored badge per file type. Right-click any row for the file operations the shipped panel leaves out (copy a path, new file or folder, rename, duplicate, copy and paste, move to Trash, show in Finder, open in an editor, give the path to an agent); drag a row onto a folder to move it; type in the box above the tree to find any file. A file opened from the tree can be edited in place and saved with ⌘S, and the view follows the file when an agent changes it on disk.

![files-tree](preview.png)

## What you see

One panel in the Files tab of the panel (`mod.json` `{ "place": "none", "title": "Files" }`), filling its slot: 10px rounded corners, `theme().background`, a 1px `border` line, 13px `foreground` text.

- **Header** (42px, 14px side padding, 1px `border` line under it): when a file is open, a `←` (20px wide, `muted`) first; then "Files" in semibold; then, right-aligned and truncated in 12px `dim`, the open file's relative path, else the root folder's name. At the right, when they apply: **Changed on disk · Reload** (24px high, 6px radius, 1px `blocked` border, `blocked` 12px text) and **Save ⌘S** (24px, `accent` background, `solid_foreground` 12px text; "Saving…" while it writes).
- **Find box** (tree view only): an input 28px high, 7px radius, 1px `input` border, 12.5px text, placeholder "Find a file", with 8px padding around it (2px below).
- **Tree** (scrolls, 6px padding): rows 28px high, 7px radius, indented `8 + depth × 18`px, 7px gap between parts:
  - a 12px chevron (`chevron-right.svg` / `chevron-down.svg`, `dim`) for folders, a 12px blank for files;
  - a 14px icon. Folders by kind: source root `src/<set>/java|kotlin` = `folder-source.svg` (filled at 35%) in `#4C8DF6`, or `#5FB865` when the source set name contains "test"; resource root `src/<set>/res|resources|assets` = `folder-resources.svg` in `ansi3` (`#5FB865` for test sets); a folder inside a source root = `folder-package.svg` in `muted`; `build`, `.gradle`, `.kotlin` outside source roots = `folder-excluded.svg` in `blocked`, name in `dim`; a folder with `build.gradle` or `build.gradle.kts` = `folder-module.svg` in `#4C8DF6`, name bold (700); anything else `folder.svg` in `muted`. Files: a 14px badge (3px radius, background = the theme color, letters in `background`, bold, 9px; 7px for two letters): `K` ansi5 (kt, kts), `J` ansi1 (java), `G` ansi6 (gradle, gradle.kts), `<>` ansi3 (xml) / ansi1 (html), `Py` ansi4, `Y` ansi1 (yml, yaml), `{}` ansi3 (json), `M` ansi4 (md), `P` dim (properties), `T` ansi6 (toml), `$` ansi2 (sh, zsh, bash), `JS` ansi3 (js, mjs), `TS` ansi4 (ts, tsx), `S` ansi1 (swift), `#` ansi4 (css), `I` ansi5 (png, jpg, jpeg, webp, gif, svg); any other file `file.svg` in `muted`;
  - the name, truncated. A chain of single folders inside a source root shows as one dotted row (`com.example.shop`);
  - a Git mark at the right, 11px: `A` (new or untracked) `ansi2`, `D`/`U` `ansi1`, `M` `blocked`.
  - Folders first, then by name. Under the rows, in 12px `dim` with 8px padding: the error, else "Loading files…", "No files" or "No folder"; and, when cut, "File list limited to 500 entries per folder and 5,000 total" (11px).
- **Find results** (while the box has text, in place of the tree): 28px rows: badge, the file name, then its folder in 11.5px `dim`, then the Git mark. Empty: "Looking…" while the list loads, else "No file matches".
- **Name field** (new file, new folder, rename): a row like the others, at the folder's depth, with a 24px input (6px radius, 1px `accent` border, 12.5px). For a new item it sits first under the folder, which opens; a rename replaces the row.
- **File view** (a file open): Herdr's editor fills the panel under the header, in the font family and size from `settings()`, syntax colors keyword `ansi5`, string `ansi2`, comment `dim`, function `ansi4`, type `ansi3`, number `ansi1`, constant `ansi6`. Otherwise a 12px-padded `dim` line: "Loading file…", "Binary file · no text preview", "This file is no longer available" or "Cannot preview this file (binary, too large, or unreadable)".
- **Right-click menu** (`files-tree-menu`, a popup at the pointer, 250px wide, `16 + 28 × items + 9 × separators` high, at most 560): 5px padding, `popover` background, 12.8px text; 28px rows, 9px side padding, 7px radius, the keyboard row in `selected`, hover `hover`; separators 1px `border` with 7px/4px margins. Items, top to bottom (each group only where it applies):
  - Copy relative path (not on the root), Copy full path
  - New file…, New folder…, Paste "*name*" here (after a Copy, same machine), Rename…, Duplicate, Copy file / Copy folder, Move to Trash (in `blocked`)
  - Show in Finder, Open in default app (files), Open in *editor* for each of Android Studio, Visual Studio Code, Cursor, Zed, IntelliJ IDEA, IntelliJ IDEA CE, WebStorm, Sublime Text found in `/Applications` (this computer only)
  - Give path to *agent* for up to 6 agents with a pane in the active space (pane name, else agent name, else program, else address)
- **Trash confirm** (in the same popup): 10px padding, `Move "<name>" to the Trash?`, then "You can put it back from the Trash." in 11.5px `dim`, then two 28px buttons at the right: **Cancel** (`raised`) and **Move to Trash** (`blocked` background, `solid_foreground` text).

## How it behaves

- **Which folder**: the focused pane's `cwd`, else the focused terminal's, else the active space's folder; on the space's machine. Changing focus or space switches the tree; each place keeps its open folders and open file, and coming back restores them.
- **Click** a folder: opens or closes it (closing also closes everything under it). Click a file: opens it in the file view. `←` goes back to the tree at the same scroll position, and scrolls the file's row into view if it was out of sight.
- **Right-click** a row: its menu. Right-click the empty space under the tree: the root folder's menu (no relative path, rename, duplicate, copy or trash). Right-click a find result: that file's menu. In the menu ↑/↓ move (wrapping), Enter picks, Esc closes; Move to Trash asks in place (Enter confirms, Esc goes back to the list).
- **Copy relative/full path**: to the clipboard.
- **New file… / New folder…**: the name field opens in that folder (a file row's parent). Enter makes it, Esc or leaving the field cancels. A `/` in the name makes the folders on the way. A new file opens in the file view, a new folder opens in the tree.
- **Rename…**: the name becomes editable with the part before the last `.` selected. A name with `/` is refused ("A name can't hold /"). Open folders and the open file follow the new name.
- **Duplicate**: a copy next to it, named like Finder: `name copy.ext`, then `name copy 2.ext`, … **Copy file/folder** remembers it (shared between Files panels on the same machine); **Paste "*name*" here** copies it into the folder (a file row's folder) under a free name the same way.
- **Move to Trash**: after the confirm; the open file closes if it was inside.
- **Drag** a row more than 6px: it turns 50% transparent; the folder under the pointer (a file's folder) gets a `hover` background and 1px `accent` border, unless it is the row's own folder or inside it. Release moves it there. An existing name is never overwritten: "*name* already exists there". A click within 300ms of a drop is ignored.
- **Compacted package rows** (`a.b.c`): Move, Duplicate, Copy and Move to Trash take the whole chain from `a`; Rename renames its last folder.
- **Give path to *agent***: puts `<full path> ` on the clipboard, focuses the agent's pane and pastes it into its prompt, without sending.
- **Find**: typing loads the list of every file under the root once (Git's tracked and untracked, not ignored; else `find`). Words, all of which must match, are matched against the file name; a word with `/` against the path. The first 5,000 matches are sorted shortest name first, then by path, and the best 200 show. Enter opens the first; Esc clears the box. A change on disk reloads the list while the box has text.
- **Editing**: a file on this computer up to 400 KB is editable. ⌘S (only ⌘, not ⌘⇧) or Save writes it, only if the file on disk still holds what was opened or last saved; else nothing is written, the edits stay, and a notification says "Not saved: *name* changed on disk after you opened it. Your edits are still here". Leaving a file with unsaved edits (back, another file, Enter in Find) shows "Unsaved changes. ⌘S saves them; do that again to drop them" once; leaving again drops them. Switching space keeps them; coming back brings them back (and offers Reload if the disk changed meanwhile).
- **Disk changes**: the folder is watched; a change re-lists the open folders, re-reads Git marks and re-reads the open file. With no unsaved edits the editor takes the new text at once (cursor kept where it fits); with edits, **Changed on disk · Reload** appears and replaces the text when clicked. Without a watch (another machine) the tree re-reads every 10 s while the window is active, and at once when the window becomes active again.
- **Highlighting**: by language name: `py` → python, `sh`/`zsh`/`bash` → bash, `xml`, `java`, `ts`/`tsx`/`mts`/`cts`/`jsx`/`mjs` → js, `toml` → yaml, `jsonc` → json, `svelte`/`vue` → html; others go by their extension (`txt` with none). `.kt`/`.kts` stay plain.
- **Another machine**: listed, changed and searched there; the editor is read-only and shows the file in full (up to 400 KB, then cut with "… (file truncated)"); no Finder, default app or editors in the menu.
- Errors go to a Herdr notification titled "Files" (error level, 5 s).

## Built from

- `mods/files-tree/` (`mod.json` `{ "place": "none", "title": "Files" }`): derived from Herdr's shipped `files` mod (Apache-2.0; NOTICE lists the changes), including its `repoStatus` that shares Git scans between panels in `globalThis[Symbol.for("herdr.repoStatus.v2")]` (reused while fresh, polled at most every 10 s, longer when Git is slow). No props.
- `mods/files-tree-menu/` (`mod.json` `{ "place": "none" }`): the popup, after the shipped `menu` mod.
- **How they talk**: one store `globalThis[Symbol.for("files-tree.menu.v1")]`. The panel writes `open = { items, title, owner }` (items are `{ label, danger?, confirm?, run(cx) }` or `{ separator: true }`) and calls `openOverlay({ mod: "files-tree-menu", kind: "popup", width: 250, height })`. The popup draws `open.items`; picking sets `chosen` and calls `closeOverlay(props()?.overlay)`. The panel's `cx.timer.every(60, …)` takes `chosen` when `open.owner` is itself and runs `item.run(cx)` with the timer's `cx`. `clip = { full, name, on }` (Copy) lives in the same store, so another Files panel can paste it.
- **`herdr` calls**: `spaces()`, `panes()`, `focused()`, `agents()` (location, agent items); `exec`; `readTextFile(path, { on })`; `writeTextFile(path, text, base)`; `watchFolder(root)` (this computer only, in a `cx.spawn` loop, cancelled on leaving); `openOverlay`/`closeOverlay`/`props()`; `notify({ title: "Files", level: "error", timeout: 5000 })`; `run("pane.focus", { pane })`, `run("terminal.paste", { terminal })`; `theme()`, `settings()`, `window()?.active`; `cx.write_to_clipboard`; `cx.timer.every(500, …)` (refresh when due). From `gpui-base`: `v_flex`, `h_flex`, `Editor`/`EditorState`, `Input`/`InputState`, `ScrollHandle` (`track_scroll`, `scroll_to_item`).
- **Programs** (all through `exec`, with `{ on: machine }` for another machine):
  - listing one folder: one `sh -c` script printing `kind\0name\0module\0chain\0` per entry (skips `.git`; stops after 500; `module` = has `build.gradle[.kts]`; inside a source root `chain` follows single-child folders up to 30 deep, ignoring `.DS_Store`);
  - `git rev-parse --show-toplevel --show-prefix`, then `git --no-optional-locks -c core.fsmonitor=false status --porcelain=v1 -z --no-renames --untracked-files=all`;
  - find list: `sh -c` with `git ls-files -co --exclude-standard -z` in a work tree, else `find . -maxdepth 12` pruning `.git`, `node_modules`, `build`, `.gradle`, `.venv`, `dist`; capped at 8 MB, 40,000 files, 15 s timeout;
  - OPS, `sh -c` with args, 30 s timeout, exit 3 = name taken: rename/move `mv --` (refused when the target exists and isn't the same file by `-ef`); file `mkdir -p` + `: >`; folder `mkdir -p`; copy `cp -R --` to a free Finder-style name; trash = `trash "$1"`, else a move into `~/.Trash` (adding ` HH.MM.SS` if taken), else `gio trash --`, else "No Trash here" (exit 4);
  - `open -R`, `open`, `open -a <app>`; at start, one `sh` test of `/Applications/<app>.app` for the 8 editors.
- **Art**: `chevron-right.svg`, `chevron-down.svg`, `folder.svg` and `file.svg` (Lucide, 24×24, `currentColor` stroke); `folder-source.svg` (folder filled at 0.35), `folder-resources.svg` (two lines inside), `folder-package.svg` (a dot), `folder-module.svg` (a filled square), `folder-excluded.svg` (an ✕), drawn on the same folder path.
- **Install** (`install.sh`, not part of a gallery install, which copies the two mod folders only): copies both mods into `~/.config/herdr-app/mods/` (or `$HERDR_APP_HOME`), runs `herdr-app check` on each and stops before touching layouts if one fails, then `scripts/layouts.py install` swaps `{"mod": "files"}` for `"files-tree"` in the person's own `layouts/*.json` (skipping the read-only shipped `main`, `terminals`, `win98`), backing each changed file up as `*.bak-files-tree-<time>`. `uninstall.sh` swaps back and renames the mod folders to `*.removed-<time>`. Reinstalling another layout can bring the shipped Files back; run `install.sh` again.

## Watch out

- A `cx` taken in a handler is dead after an `await`: do async work in `cx.spawn(async cx => …)` and use that `cx`. Menu items run from the panel's 60ms timer with the timer's `cx`, because the popup's `cx` belongs to the overlay and can't refresh or spawn work for the panel. Check the context is still current after every await (`this.context === context && key() === context.key`).
- `InputState`/`EditorState` are made in `init` or in handlers (the filter in `init`, name fields in `startEdit`, the editor inside a spawned task), never in `render`. Focus the name field with `cx.timer.after(30, () => input.focus())`, not in the same tick. `release()` the old `EditorState` when showing another file.
- The editor knows languages by name, not extension: map them (`LANG`). It has no Kotlin grammar; borrowing Java's colors for `.kt` reads worse than plain.
- `writeTextFile(path, text, expected)` refuses when the disk no longer holds `expected` (error matching /changed outside/): keep the opened (or last saved) text as `base` and pass it. It works on this computer only, so another machine's files are read-only.
- macOS `trash` doesn't take `--`: call `trash "$1"`. `gio trash --` is fine.
- Case-only renames on APFS (`Foo.kt` → `foo.kt`): the target "exists"; the `[ ! "$1" -ef "$2" ]` test lets the same file through, else the rename is refused as taken.
- Compacted package rows: a row's `path` is the end of the chain, `top` its first folder. Rename acts on `path`; move, duplicate, copy, trash and drag on `top`. The trash confirm shows the dotted chain.
- Give path to *agent* uses clipboard + `terminal.paste`: no Enter is sent, so the agent doesn't start; don't add a newline or a synthetic Enter.
- A drag is tracked on the rows (`on_mouse_down`, `on_mouse_move` with `pressed_button`, `on_mouse_up`); a move without the left button ends it (release outside the window). Suppress the click that follows a drop.
- Pause Git and listings while the window is inactive (`window()?.active === false`), except when arriving at a new place.
- Limits: 500 entries per folder, 5,000 rows in the tree (and 5,000 Git marks), 40 levels deep; find over 40,000 files, the best 200 of the first 5,000 matches; 400 KB editable or shown; 6 agents in the menu; 8 editors checked.
- Source roots assume Gradle's standard layout (`src/<set>/java|kotlin|res|resources|assets`); a module whose `sourceSets` move them isn't followed. "Test" is any source set name containing `test` (case-insensitive).
- Moving and Paste work within one machine; dragging from the panel into a terminal or Finder isn't supported. Give path replaces the clipboard.

## Done when

- `herdr-app check mods/files-tree` and `mods/files-tree-menu` pass; after `install.sh`, the person's own layout's Files tab shows "Files" with a "Find a file" box.
- In an Android repo, a module folder is bold with the module icon; `src/main/kotlin` is a blue filled folder, `src/test/kotlin` a green one, `src/main/res` an `ansi3` resource folder; under the source root `io/example/shop` shows as one `com.example.shop` row; `build` is dimmed with the ✕ folder; `.kt` files have a `K` badge.
- Editing a tracked file elsewhere shows `M` on its row; a new file shows `A`.
- Right-click a file: the menu lists the items above; Copy relative path puts `app/src/...` on the clipboard; ↑/↓/Enter/Esc work.
- New file… with `ui/Home.kt` makes `ui/` and opens `Home.kt`; Rename… selects the name without `.kt`; renaming to an existing name shows "… already exists there".
- Duplicate twice gives `name copy.ext` and `name copy 2.ext`; Copy file, then Paste on another folder copies it there.
- Move to Trash asks, Cancel goes back, Move to Trash removes it and it is in the Trash.
- Dragging a file onto a folder moves it; onto its own folder does nothing.
- Typing `home` in Find lists matching files shortest first, an ignored file isn't listed, Enter opens the first, Esc clears.
- Opening a file, typing, ⌘S writes it; changing the file from a terminal while it has unsaved edits shows "Changed on disk · Reload" and ⌘S says "Not saved"; with no edits the view follows the change at once.
- Leaving an edited file warns once; switching space and back brings the edits back.
- Give path to an agent in the space puts the path in its prompt, unsent.
- On a space on another machine, the tree lists there, the file is read-only, and the menu has no Finder or editor items.
