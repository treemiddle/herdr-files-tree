#!/usr/bin/env python3
"""Point the Files tab of your own layouts at files-tree (install) or back at files (uninstall).

Herdr's shipped layouts (main, terminals, win98) are read-only and replaced at start, so only
layouts you own are changed. Each changed file is backed up first (*.bak-files-tree-<time>).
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


def main():
    action = sys.argv[1]
    home = os.environ.get("HERDR_APP_HOME") or os.path.expanduser("~/.config/herdr-app")
    folder = os.path.join(home, "layouts")
    old, new = ("files", "files-tree") if action == "install" else ("files-tree", "files")
    stamp = time.strftime("%Y%m%d%H%M%S")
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
        if not swap(data, old, new):
            continue
        with open(f"{path}.bak-files-tree-{stamp}", "w") as f:
            f.write(text)
        with open(path, "w") as f:
            json.dump(data, f, indent=2, ensure_ascii=False)
            f.write("\n")
        print(f"  layouts/{name}: Files tab -> {new}")


if __name__ == "__main__":
    main()
