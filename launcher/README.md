# Relay Launcher

Portable launcher scripts for starting the **Talk to Figma** WebSocket relay server on port `3055` without keeping a terminal window open.

## Prerequisites

1. [Bun](https://bun.sh/) installed (`bun` available on `PATH`, or at `%USERPROFILE%\.bun\bin\bun.exe` on Windows).
2. Dependencies installed and the project built so `dist/socket.js` exists:

```bash
# Windows
bun install && bun run build:win

# macOS / Linux
bun install && bun run build
```

## Windows System Tray Launcher (Auto-started on Windows)

When your AI client starts this fork's MCP server on Windows, **Auto-Relay automatically launches `talk-to-figma-tray.ps1`** in the background (unless `FIGMA_MCP_TRAY=false` is set). A single-instance mutex prevents duplicate tray icons across multiple agents.

Creating a manual shortcut is **optional** (useful if you want to start or monitor the relay before opening an AI client):

1. Generate the shortcut once from the repo root:

   ```powershell
   powershell -ExecutionPolicy Bypass -File .\launcher\create-shortcut.ps1
   ```

   To place the shortcut on your Desktop (or any other folder), pass `-OutputDir`:

   ```powershell
   powershell -ExecutionPolicy Bypass -File .\launcher\create-shortcut.ps1 -OutputDir "$env:USERPROFILE\Desktop"
   ```

2. Double-click **`Talk to Figma Relay.lnk`** (or `launcher\launch-talk-to-figma.vbs`) to start the relay hidden in the background.

### System tray controls

- **Tray icon color**
  - Green — relay is live on `http://localhost:3055/status`
  - Amber — starting up
  - Red — stopped (check the log)
- **Tooltip** — shows connected plugin count and active agent session names
- **Double-click** — opens the **Figma UI3 live status dashboard** at `http://localhost:3055/status` (live file thumbnails, AI agent brand icons, queue/traffic inspector, Dark/Light toggle, and Stop Relay; raw JSON at `?format=json`)

![AI Talk to Figma Relay Status Dashboard](../images/relay-status-dashboard.jpg)
- **Right-click menu**
  - **Open Status Page** — opens `http://localhost:3055/status`
  - **Open Relay Log** — opens `launcher/talk-to-figma-relay.log` in Notepad
  - **Restart Relay** — cleanly restarts the relay process (including auto-started relays)
  - **Quit (Stop Relay)** — stops the relay completely via `POST /shutdown` (works for both tray-owned and auto-started relays) and removes the tray icon

You can also stop the relay from any terminal:

```bash
bun run socket:stop
```

Logs are written to `launcher/talk-to-figma-relay.log` and `launcher/talk-to-figma-relay.err.log` (both gitignored).

## macOS / Linux / Git Bash

### Unified CLI controller (`relay.sh`)

```bash
./launcher/relay.sh start     # Start relay in background and verify /status
./launcher/relay.sh open      # Open http://localhost:3055/status in browser
./launcher/relay.sh status    # Print JSON status
./launcher/relay.sh logs      # Tail relay logs
./launcher/relay.sh restart   # Cleanly restart relay
./launcher/relay.sh stop      # Stop relay via POST /shutdown
```

*(For foreground terminal output, you can still run `./launcher/run-talk-to-figma.sh` or `bun run socket`.)*

### macOS Finder launcher

Double-click **`launcher/Talk to Figma Relay.command`** (run `chmod +x launcher/relay.sh "launcher/Talk to Figma Relay.command"` once, or let `bun run setup:mcp` do it for you). It starts the relay in the background and opens the Figma UI3 dashboard.

### Linux app-menu shortcut

Generate `~/.local/share/applications/talk-to-figma-relay.desktop` once:

```bash
bash ./launcher/create-linux-shortcut.sh
```

*(Or let `bun run setup:mcp` create it for you.)*

> `.gitattributes` enforces LF line endings on `*.sh` and `*.command` files so these scripts work cleanly on macOS and Linux even when committed from Windows.

## Files

| File | Purpose |
|------|---------|
| `launch-talk-to-figma.vbs` | Launches the tray controller hidden with no console window (Windows). |
| `talk-to-figma-tray.ps1` | Windows Forms system tray app that starts/monitors/stops `dist/socket.js`. |
| `create-shortcut.ps1` | Generates `Talk to Figma Relay.lnk` using paths local to this machine (`.lnk` files are gitignored). |
| `relay.sh` | Portable background relay controller (`start\|stop\|restart\|status\|open\|logs`) for macOS, Linux, and Git Bash. |
| `Talk to Figma Relay.command` | Double-clickable Finder launcher for macOS (starts relay + opens dashboard). |
| `create-linux-shortcut.sh` | Generates a `.desktop` app-menu shortcut on Linux. |
| `run-talk-to-figma.sh` | Portable Bash script to start the socket relay in the foreground. |
