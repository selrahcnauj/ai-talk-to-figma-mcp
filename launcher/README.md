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

## Windows System Tray Launcher (Recommended on Windows)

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
- **Double-click** — opens `http://localhost:3055/status` in your browser
- **Right-click menu**
  - **Open Status Page** — opens `http://localhost:3055/status`
  - **Open Relay Log** — opens `launcher/talk-to-figma-relay.log` in Notepad
  - **Restart Relay** — cleanly restarts the relay process
  - **Quit (Stop Relay)** — stops the relay completely and removes the tray icon

Logs are written to `launcher/talk-to-figma-relay.log` and `launcher/talk-to-figma-relay.err.log` (both gitignored).

## Bash / Git Bash / macOS / Linux

Run the relay in your terminal:

```bash
./launcher/run-talk-to-figma.sh
```

*(Equivalent to running `npm run socket` / `bun run socket` from the repo root.)*

## Files

| File | Purpose |
|------|---------|
| `launch-talk-to-figma.vbs` | Launches the tray controller hidden with no console window (Windows). |
| `talk-to-figma-tray.ps1` | Windows Forms system tray app that starts/monitors/stops `dist/socket.js`. |
| `create-shortcut.ps1` | Generates `Talk to Figma Relay.lnk` using paths local to this machine (`.lnk` files are gitignored). |
| `run-talk-to-figma.sh` | Portable Bash script to start the socket relay in a terminal. |
