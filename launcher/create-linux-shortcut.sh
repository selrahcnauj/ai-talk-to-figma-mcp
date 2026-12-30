#!/usr/bin/env bash
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
APP_DIR="${XDG_DATA_HOME:-$HOME/.local/share}/applications"
DESKTOP_FILE="${APP_DIR}/talk-to-figma-relay.desktop"

chmod +x "${SCRIPT_DIR}/relay.sh" "${SCRIPT_DIR}/run-talk-to-figma.sh" 2>/dev/null || true
mkdir -p "$APP_DIR"

cat > "$DESKTOP_FILE" <<EOF
[Desktop Entry]
Type=Application
Name=Talk to Figma Relay
Comment=Start Talk to Figma WebSocket Relay (port 3055) and open dashboard
Exec=bash -lc '"${SCRIPT_DIR}/relay.sh" start && "${SCRIPT_DIR}/relay.sh" open'
Terminal=false
Categories=Development;Utility;
EOF

echo "Created desktop launcher: ${DESKTOP_FILE}"
echo "Launch it from your app menu or run: ${SCRIPT_DIR}/relay.sh start"
