#!/bin/sh
# Install files-tree into Herdr App and put it in the Files tab of your own layouts.
set -e
here=$(cd "$(dirname "$0")" && pwd)
app="${HERDR_APP_HOME:-$HOME/.config/herdr-app}"
if ! command -v herdr-app >/dev/null 2>&1; then
  echo "Warning: herdr-app isn't on PATH, so the mods weren't checked (herdr-app check)." >&2
fi
for m in files-tree files-tree-menu; do
  mkdir -p "$app/mods/$m"
  cp "$here/mods/$m/"* "$app/mods/$m/"
  if command -v herdr-app >/dev/null 2>&1; then
    if ! out=$(herdr-app check "$app/mods/$m" 2>&1); then
      printf '%s\n' "$out" | grep -v WARN >&2
      echo "Stopped: herdr-app check failed for $m. Layouts were not changed." >&2
      exit 1
    fi
    printf '%s\n' "$out" | grep -v WARN || true
  fi
done
python3 "$here/scripts/layouts.py" install
echo "Done. Open the panel's Files tab; right-click a row for its menu."
