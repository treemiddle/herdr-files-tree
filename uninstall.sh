#!/bin/sh
# Put Herdr's own Files back in your layouts and remove files-tree.
set -e
here=$(cd "$(dirname "$0")" && pwd)
app="${HERDR_APP_HOME:-$HOME/.config/herdr-app}"
python3 "$here/scripts/layouts.py" uninstall
for m in files-tree files-tree-menu; do
  [ -d "$app/mods/$m" ] && mv "$app/mods/$m" "$app/mods/$m.removed-$(date +%Y%m%d%H%M%S)"
done
echo "Done."
