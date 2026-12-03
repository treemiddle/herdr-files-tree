# files-tree

Herdr App's Files panel, with the file operations it leaves out. Right-click any row:

| Item | What it does |
| --- | --- |
| Copy relative path / Copy full path | To the clipboard, for a prompt |
| New file… / New folder… | A name field in the tree, in that folder. A `/` in the name makes the folders on the way (`ui/Home.kt`) |
| Rename… | The row's name becomes editable (the extension isn't selected). A name with `/` is refused |
| Duplicate | A copy next to it, named like Finder does: `name copy.ext`, then `name copy 2.ext` |
| Copy file / Copy folder, then Paste "*name*" here | Copies it into the folder you paste on (a file row pastes into its folder), under a free name the same way. Works across Files panels on the same machine |
| Move to Trash | Asks first. With a `trash` command (macOS has `/usr/bin/trash`; `gio trash` on Linux) Put Back works; without one it is moved into `~/.Trash`, where you drag it out to get it back |
| Show in Finder / Open in default app / Open in *editor* | macOS, this computer only. Editors found in `/Applications`: Android Studio, Visual Studio Code, Cursor, Zed, IntelliJ IDEA, IntelliJ IDEA CE, WebStorm, Sublime Text |
| Give path to *agent* | Types the path into an agent's prompt in this space, without sending, for you to say what to do with it. Up to 6 agents are listed |

In the menu, ↑/↓ move, Enter picks, Esc closes; Move to Trash asks in place (Enter confirms, Esc goes back).

- **Move**: drag a row onto a folder (or onto a file, for its folder). An existing name there is never overwritten.
- **Find**: type in the box above the tree. Words match file names; a word with `/` matches the path. In a Git repository, ignored files are left out. Matches are sorted shortest name first, then by path, so the best 200 of the first 5,000 matches show. Enter opens the first match, Esc clears.
- Right-click the empty space under the tree for the root folder's menu.
- **IntelliJ's Project view look**, from Gradle's standard layout: modules (a folder with `build.gradle[.kts]`) get a module icon; `src/*/java|kotlin` is a filled blue source root (green for test source sets), modules are bold, `src/*/res|resources|assets` a resource root; folders inside a source root are packages, and a chain of single folders shows as one row (`com.example.shop`, as Compact Middle Packages does); `build`, `.gradle` and `.kotlin` are dimmed as excluded. Files get a colored badge by type (Kotlin, Java, Gradle, XML, Python, YAML, JSON, Markdown, shell, …). A module whose `sourceSets` move these folders isn't followed.
- On a compacted package row (`a.b.c`), Move, Duplicate, Copy and Move to Trash take the whole chain; Rename renames its last folder.
- **Edit**: a file opened from the tree can be edited in place. ⌘S (or the Save button) writes it, only if the file on disk still holds what was opened; if something else changed it meanwhile, nothing is overwritten and your edits stay. Leaving a file with unsaved edits warns once; leaving again drops them. Switching spaces keeps them: coming back brings them back. When the file changes on disk (an agent edited it), the view follows at once if you haven't edited it; if you have, a *Changed on disk · Reload* button offers the disk version. Files on another machine are read-only (shown in full), and so are files over 400 KB (cut at 400 KB).
- **Highlighting**: Herdr's editor knows languages by name, so extensions are mapped: `py` → python, `sh`/`zsh`/`bash` → bash, `xml`, `java`, `ts`/`tsx`/`jsx`/`mjs`/`mts`/`cts` → js, `toml` → yaml, `jsonc` → json, `svelte`/`vue` → html; others go by their extension. Herdr has no Kotlin grammar, so `.kt` and `.kts` stay plain.
- **Cmd-click a path in a terminal** (`CheckoutViewModel.kt:58:27` in a build error, say): the right panel switches to Files and opens it there, the cursor on that line and column. Code, config and text files on this computer; anything else, or a path on another machine, goes to Herdr's own opener. Herdr adds files-tree to the layout's `link_handlers` the first time it loads. It needs a layout whose right panel has the ids `panel` (shown) and `panel-body` (a stack) with a `files` child holding files-tree, as Herdr's main layout and its clones do; in any other layout the click goes to Herdr's opener.
- **Read Markdown and HTML rendered**: an open `.md`/`.markdown`/`.html`/`.htm` file gets a **Preview** button in the header. Markdown shows as a document (headings, lists, quotes, code blocks, tables with row lines); HTML as a page, without its CSS and scripts (Herdr's view has none), with a **Browser** button to open it in the default browser (macOS, this computer). The preview draws the editor's text, unsaved edits included. A relative link opens that file here, still rendered; web links go to the browser. **Source**, `←` or Esc goes back to the editor, edits and cursor kept.
- **Going back** from a file keeps the tree where it was, and brings the file's row into view if it scrolled away.
- **Another machine**: a space on another machine is listed, changed and searched there (`exec` on that machine). Finder, default app and editors are left out.

## See it

Recorded on a small sample project.

| | |
| --- | --- |
| **IntelliJ-style tree**: modules, source and test roots, compact packages, excluded folders, file badges, Git marks<br>![Tree](docs/media/tree.png) | **Rename from the right-click menu**: the name is selected without its extension<br>![Rename](docs/media/rename.gif) |
| **Drag a row onto a folder to move it**<br>![Drag to move](docs/media/drag.gif) | **Duplicate, then Copy file and Paste into another folder**<br>![Duplicate, copy and paste](docs/media/copy.gif) |
| **Edit in place, ⌘S saves**<br>![Edit and save](docs/media/edit.gif) | **Find a file by name**<br>![Filter](docs/media/filter.gif) |
| **Cmd-click a path in a terminal**: the panel opens the file at that line<br>![Open a clicked path](docs/media/open-link.gif) | **Preview Markdown**, follow a link to another document, back to the source<br>![Markdown preview](docs/media/doc-preview.gif) |
| **Preview HTML**: rendered without CSS or scripts; Browser opens the real page<br>![HTML preview](docs/media/html-preview.png) | |
| **Changed on disk while you edit**: nothing is overwritten; Reload takes the disk version<br>![Changed on disk](docs/media/changed-on-disk.png) | **Highlighting by language name** (Python here)<br>![Colors](docs/media/colors.png) |

## Install

Needs macOS (tested with Herdr App 0.1.18), `python3` and `git`, and `herdr-app` on your PATH for the install check (without it `install.sh` warns and skips the check). The tree, editing and Find also work on Linux; the Finder, default app and editor items are macOS only and are left out elsewhere.

```sh
git clone https://github.com/treemiddle/herdr-files-tree ~/herdr-files-tree
~/herdr-files-tree/install.sh
```

It copies `mods/files-tree` and `mods/files-tree-menu` into `~/.config/herdr-app/mods/`, checks them with `herdr-app check` (a failed check stops it before any layout changes), and points the Files tab of your own layouts at `files-tree` (Herdr's shipped `main`, `terminals` and `win98` are read-only, so they keep the shipped Files). Each changed layout is backed up first (`*.bak-files-tree-<time>`). `uninstall.sh` puts `files` back, takes files-tree out of the layout's `link_handlers`, and moves the mods aside.

With no layout of your own yet, `install.sh` installs the mods, changes no layout and says so. Make one, then run `install.sh` again:

```sh
herdr-app do layout.clone '{"name":"main"}'
```

Installed from the gallery (herdr.dev/mods, which copies the two mod folders only)? Point the Files block of your own layout (`"mod": "files"` in `~/.config/herdr-app/layouts/<name>.json`) at `files-tree`, or run `install.sh`.

Reinstalling another layout can put the shipped Files back: run `install.sh` here again.

## What it runs

Everything the shipped Files runs (`sh` to list a folder, `git rev-parse`, `git status --porcelain=v1`, `watchFolder`), plus, only when you ask:

- `sh -c` with `mv`, `mkdir -p`, `: >` for rename, move, new file and new folder, refusing an existing name, and `cp -R` for Duplicate and Paste
- `trash` (macOS), else a move into `~/.Trash`, else `gio trash`, for Move to Trash
- `git ls-files -co --exclude-standard` (else `find`, 12 folders deep, skipping `.git`, `node_modules`, `build`, `.gradle`, `.venv`, `dist`) once per folder while you type in the filter
- `uname` at start; on macOS, `open -R`, `open`, `open -a <editor>`, and at start a check of which editors are in `/Applications`
- `writeTextFile` when you save an edited file
- `terminal.paste` into the chosen agent's terminal, after putting the path on the clipboard

## Limits

- A folder lists its first 500 entries and the tree 5,000 rows; the filter looks through up to 40,000 files and shows the best 200 of the first 5,000 matches.
- Moving works within one machine. Dragging from the panel into a terminal or Finder isn't supported.
- Give path to *agent* replaces the clipboard with the path.
