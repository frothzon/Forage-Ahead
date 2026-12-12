#!/bin/sh
set -eu
location=$(CDPATH='' cd -- "$(dirname -- "$0")" && pwd -P)
data=${XDG_DATA_HOME:-"$HOME/.local/share"}
apps="$data/applications"
icons="$data/icons/hicolor/128x128/apps"
mkdir -p "$apps" "$icons"
cp "$location/resources/app/game/favicon.png" "$icons/forage-ahead.png"
# Escape special characters for a double-quoted Exec field and its desktop-entry string.
exe=$(printf '%s' "$location/forage-ahead" | sed 's/[\\"$`]/\\&/g; s/\\/\\\\/g; s/%/%%/g')
cat > "$apps/forage-ahead.desktop" <<EOF
[Desktop Entry]
Type=Application
Name=Forage Ahead
Comment=Explore the islands of Emerald Origin
Exec="$exe"
Icon=forage-ahead
Terminal=false
Categories=Game;RolePlaying;
StartupWMClass=forage-ahead
EOF
printf '%s\n' "Installed Forage Ahead in your applications menu."

