#!/usr/bin/env python3
"""Point the Files tab of your own layouts at files-tree (install) or back at files (uninstall).

Herdr's shipped layouts (main, terminals, win98) are read-only and replaced at start, so only
layouts you own are changed. Each changed file is backed up first (*.bak-files-tree-<time>).
Uninstall also takes files-tree out of the root's link_handlers, which Herdr adds on first load.
Install exits 3 when no layout of yours has a Files block.
"""
import json
import os
import sys
import time

SHIPPED = {"main", "terminals", "win98"}


def swap(node, old, new):
    changed = 0
    if isinstance(node, dict):
        content = node.get("content")
        if isinstance(content, dict) and content.get("mod") == old:
            content["mod"] = new
            changed += 1
        for v in node.values():
            changed += swap(v, old, new)
    elif isinstance(node, list):
        for v in node:
            changed += swap(v, old, new)
    return changed


def uses(node, mod):
    if isinstance(node, dict):
        content = node.get("content")
        if isinstance(content, dict) and content.get("mod") == mod:
            return True
        return any(uses(v, mod) for v in node.values())
    if isinstance(node, list):
        return any(uses(v, mod) for v in node)
    return False


def drop_link_handler(data):
    handlers = data.get("link_handlers") if isinstance(data, dict) else None
    if not isinstance(handlers, list) or "files-tree" not in handlers:
        return 0
    rest = [h for h in handlers if h != "files-tree"]
    if rest:
        data["link_handlers"] = rest
    else:
        del data["link_handlers"]
    return 1


NO_LAYOUT = """No layout of yours has a Files tab, so none was changed. The mods are installed,
but Herdr's shipped layouts (main, terminals, win98) are read-only. Make your own copy:

  herdr-app do layout.clone '{"name":"main"}'

then run install.sh again."""


def main():
    action = sys.argv[1]
    home = os.environ.get("HERDR_APP_HOME") or os.path.expanduser("~/.config/herdr-app")
    folder = os.path.join(home, "layouts")
    old, new = ("files", "files-tree") if action == "install" else ("files-tree", "files")
    stamp = time.strftime("%Y%m%d%H%M%S")
    active = 0
    for name in sorted(os.listdir(folder) if os.path.isdir(folder) else []):
        base, ext = os.path.splitext(name)
        if ext != ".json" or base in SHIPPED:
            continue
        path = os.path.join(folder, name)
        with open(path) as f:
            text = f.read()
        try:
            data = json.loads(text)
        except ValueError:
            continue
        swapped = swap(data, old, new)
        dropped = drop_link_handler(data) if action == "uninstall" else 0
        active += uses(data, "files-tree")
        if not swapped and not dropped:
            continue
        with open(f"{path}.bak-files-tree-{stamp}", "w") as f:
            f.write(text)
        with open(path, "w") as f:
            json.dump(data, f, indent=2, ensure_ascii=False)
            f.write("\n")
        if swapped:
            print(f"  layouts/{name}: Files tab -> {new}")
        if dropped:
            print(f"  layouts/{name}: files-tree removed from link_handlers")
    if action == "install" and not active:
        print(NO_LAYOUT, file=sys.stderr)
        sys.exit(3)


if __name__ == "__main__":
    main()
