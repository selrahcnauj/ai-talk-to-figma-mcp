# Detailed installation

📖 [**Commands**](COMMANDS.md) | 🚀 [**Installation**](INSTALLATION.md) | 🛠️ [**Contributing**](CONTRIBUTING.md) | 🆘 [**Troubleshooting**](TROUBLESHOOTING.md) | 📜 [**Changelog**](CHANGELOG.md)

This guide covers all installation and configuration methods for different Agentic Tools.

## Prerequisites

- [Bun](https://bun.sh/) (required to build and run this fork locally)
- [Node.js](https://nodejs.org/en/download)
- [Figma Desktop](https://www.figma.com/downloads/)
- Agentic Tool:
  - [Claude Desktop](https://claude.ai/download)
  - [Claude Code](https://docs.anthropic.com/en/docs/claude-code)
  - [Cursor](https://cursor.com/downloads)
  - [Windsurf](https://windsurf.com/download)
  - [VS Code](https://code.visualstudio.com/) + [GitHub Copilot](https://github.com/features/copilot)
  - [Cline](https://marketplace.visualstudio.com/items?itemName=saoudrizwan.claude-dev)
  - [Roo Code](https://marketplace.visualstudio.com/items?itemName=RooVeterinaryInc.roo-cline)

---

## 1. Install and Start the WebSocket Server

Clone this fork, install dependencies, and build:

```bash
git clone https://github.com/selrahcnauj/ai-talk-to-figma-mcp.git
cd ai-talk-to-figma-mcp
bun install

# Windows
bun run build:win

# macOS / Linux
bun run build
```

### Auto-Relay (Automatic — Default)

Once your AI client is configured (Step 3), you do **not** need to start the relay manually:
- On **AI client startup** or the **first Figma tool call**, the MCP server checks `http://localhost:3055/status` and starts the relay automatically if it isn't running.
- On **Windows**, it automatically spawns the hidden System Tray controller (`launcher/talk-to-figma-tray.ps1`).
- On **macOS / Linux**, it starts `dist/socket.js` headless in the background with a 5-minute idle auto-shutdown.

| Env variable | Default | Purpose |
|--------------|---------|---------|
| `FIGMA_MCP_AUTO_RELAY` | `true` | Set to `false` to disable auto-spawning the relay. |
| `FIGMA_MCP_TRAY` | `true` *(Windows)* | Set to `false` to run headless without the Windows tray icon. |
| `FIGMA_MCP_RELAY_IDLE_MS` | `300000` headless / `0` tray | Auto-shutdown idle timeout in milliseconds (`0` disables). |

### Manual Start / Stop (Optional)

- **Windows System Tray Shortcut:** Run `powershell -ExecutionPolicy Bypass -File .\launcher\create-shortcut.ps1` once, then double-click `Talk to Figma Relay.lnk`. See [launcher/README.md](launcher/README.md).
- **macOS / Linux / Git Bash:** Use `./launcher/relay.sh {start|stop|restart|status|open|logs}`, double-click `launcher/Talk to Figma Relay.command` on macOS, or run `bash ./launcher/create-linux-shortcut.sh` on Linux for an app-menu shortcut.
- **Stop relay anytime:** Run `bun run socket:stop`, right-click the tray icon → **Quit (Stop Relay)**, click **Stop Relay** in the Figma plugin's Settings, or click **Stop Relay** in the browser dashboard.

### Live Status Dashboard

![AI Talk to Figma Relay Status Dashboard](images/relay-status-dashboard.jpg)

Open **`http://localhost:3055/status`** in a browser for the Figma UI3–styled dashboard (live file thumbnails, AI agent brand icons, queue/traffic inspector, Dark/Light toggle, and Stop Relay). API/CLI callers and `http://localhost:3055/status?format=json` continue receiving minimal JSON.

> **Platform support:** Primarily tested on Windows. macOS and Linux are supported via Bun/Bash (`.gitattributes` enforces LF line endings for `*.sh` and `*.command`) and use headless auto-relay + the browser dashboard.

---

## Alternative: Using Docker

If you prefer Docker or need to run the WebSocket server in a team environment, you can use Docker instead of the standard installation method.

### Prerequisites

- [Docker](https://www.docker.com/get-started) installed and running

### Steps

#### 1. Clone and build

```bash
git clone https://github.com/selrahcnauj/ai-talk-to-figma-mcp.git
cd ai-talk-to-figma-mcp
docker build -t figma-websocket .
```

#### 2. Run the WebSocket server

```bash
docker run -d -p 3055:3055 --name figma-ws figma-websocket
```

*Verify the server is running at: `http://localhost:3055/status`*

#### 3. Install the plugin and configure MCP

Follow the same steps as the standard installation:
- [Setup Figma Plugin](#2-setup-figma-plugin)
- [Configure your Agentic Tool](#3-configure-your-agentic-tool)

### Use cases

Docker is especially useful for:
- **Team environments** - Run a shared WebSocket server on a cloud instance
- **Isolated dependencies** - Avoid installing Bun/Node.js locally
- **Reproducible deployments** - Consistent environment across different machines

---

## 2. Setup Figma Plugin

1. In Figma Desktop: **Menu → Plugins → Development → Import plugin from manifest...**
2. Navigate to the folder where you cloned the repository.
3. Select `src/claude_mcp_plugin/manifest.json` (do **not** select the root `manifest.json` — that is for Claude Desktop `.dxt`).
4. Open the **AI Talk to Figma** plugin — click the **`● Live`** status pill anytime to open the dashboard, or the gear icon for port settings, **`Auto | Light | Dark`** theme, and **`Stop Relay`**.


---

## 3. Configure your Agentic Tool

Once built, point your AI tool to this fork's MCP server.

### Quickest: One-Command Setup CLI

```bash
bun run setup:mcp
```

Automatically detects and configures:
- **Claude Desktop**
- **Cursor**
- **Antigravity** (`~/.gemini/antigravity/mcp_config.json`)
- **Antigravity CLI** (`~/.gemini/config/mcp_config.json`)
- **Windsurf**
- **VS Code (GitHub Copilot)**

It backs up existing configs to `.bak`, lets you pick a `FIGMA_MCP_PROFILE`, prints the exact `claude mcp add` command for **Claude Code**, displays the Figma `manifest.json` path, and optionally creates the Windows tray shortcut.

> **Using this fork's new tools?** The `npx` examples below install the upstream published package. To enable this fork's **Batch**, **Motion**, **Code & Spec**, **Auto-Relay**, **Auto-Join**, `list_channels`, and **Tool Profile** features, use `bun run setup:mcp` or point your MCP client at your local build:
>
> ```json
> {
>   "mcpServers": {
>     "ClaudeTalkToFigma": {
>       "command": "bun",
>       "args": ["run", "/absolute/path/to/ai-talk-to-figma-mcp/dist/talk_to_figma_mcp/server.js"]
>     }
>   }
> }
> ```

### Tool Profiles (Optional — Reduce Schema Token Usage)

You can control which tool groups are registered via environment variables in your MCP server config:

```json
"env": {
  "FIGMA_MCP_PROFILE": "slim"
}
```

| Profile | Included tool groups |
|---------|----------------------|
| `full` *(default)* | All 13 groups (`document`, `batch`, `creation`, `modification`, `text`, `component`, `image`, `svg`, `variable`, `figjam`, `style`, `motion`, `code-spec`) |
| `design` | `document`, `batch`, `component`, `variable`, `style`, `image`, `svg` |
| `slim` | `document`, `batch`, `variable`, `style` *(smallest schema footprint — `batch_execute` can still invoke all plugin commands in `code.js`)* |

To pick an exact custom set, set `FIGMA_MCP_TOOL_GROUPS` to a comma-separated list of group names (e.g., `"document,batch,motion,code-spec"`). When set, `FIGMA_MCP_TOOL_GROUPS` overrides `FIGMA_MCP_PROFILE`.

### Claude Desktop

#### Option A: DXT Package (easiest)

1. Download `claude-talk-to-figma-mcp.dxt` from [releases](https://github.com/arinspunk/claude-talk-to-figma-mcp/releases)
2. Double-click the `.dxt` file → it installs automatically in Claude Desktop

#### Option B: JSON Configuration

In Claude Desktop, go to **Settings → Developer → Edit Config**. This will open the `claude_desktop_config.json` file. Add the following configuration:

```json
{
  "mcpServers": {
    "ClaudeTalkToFigma": {
      "command": "npx",
      "args": ["-p", "claude-talk-to-figma-mcp@latest", "claude-talk-to-figma-mcp-server"]
    }
  }
}
```

**Restart Claude Desktop** for changes to take effect.

---

### Claude Code

From your terminal:

```bash
claude mcp add ClaudeTalkToFigma -- npx -p claude-talk-to-figma-mcp@latest claude-talk-to-figma-mcp-server
```

Verify with:

```bash
claude mcp list
```

Alternatively, create a `.mcp.json` file in your project root (recommended for per-project configurations):

```json
{
  "mcpServers": {
    "ClaudeTalkToFigma": {
      "command": "npx",
      "args": ["-p", "claude-talk-to-figma-mcp@latest", "claude-talk-to-figma-mcp-server"]
    }
  }
}
```

Inside Claude Code, use `/mcp` to check the server status.

---

### Cursor

1. Open **Cursor Settings → Tools & MCP**
2. Click **"New MCP Server"** to open the `mcp.json` file
3. Add this configuration:

```json
{
  "mcpServers": {
    "ClaudeTalkToFigma": {
      "command": "npx",
      "args": ["-p", "claude-talk-to-figma-mcp@latest", "claude-talk-to-figma-mcp-server"]
    }
  }
}
```

4. Save the file and restart Cursor

---

### Antigravity

1. Click **Additional options (3 dots icon top right in Agent chat) → MCP Servers → Manage MCP Servers → View raw config** to open the `mcp_config.json` file
2. Add this configuration:
```json
{
  "mcpServers": {
    "ClaudeTalkToFigma": {
      "command": "npx",
      "args": [
        "-p",
        "claude-talk-to-figma-mcp@latest",
        "claude-talk-to-figma-mcp-server"
      ]
    }
  }
}
```
3. Save the file and restart Antigravity

---

### Windsurf (Codeium)

1. Open **Windsurf Settings → Cascade → MCP Servers** (or click the MCPs icon in the Cascade panel)
2. Click **"View raw config"** to edit `mcp_config.json`
   - **macOS:** `~/.codeium/windsurf/mcp_config.json`
   - **Windows:** `%USERPROFILE%\.codeium\windsurf\mcp_config.json`

3. Add the configuration:

```json
{
  "mcpServers": {
    "ClaudeTalkToFigma": {
      "command": "npx",
      "args": ["-p", "claude-talk-to-figma-mcp@latest", "claude-talk-to-figma-mcp-server"]
    }
  }
}
```

4. Save and click the **Refresh** button in the Cascade panel to load the server

---

### VS Code + GitHub Copilot

**Requirement:** GitHub Copilot enabled on your account.

#### Option A: Command line

```bash
code --add-mcp "{\"name\":\"ClaudeTalkToFigma\",\"command\":\"npx\",\"args\":[\"-p\",\"claude-talk-to-figma-mcp@latest\",\"claude-talk-to-figma-mcp-server\"]}"
```

#### Option B: From the Command Palette

1. Open **Command Palette** (`Cmd+Shift+P` / `Ctrl+Shift+P`)
2. Search for **"MCP: Add Server"**
3. Select **"Command (stdio)"**
4. Enter the command: `npx`
5. Enter the arguments: `-p claude-talk-to-figma-mcp@latest claude-talk-to-figma-mcp-server`
6. Set the name: `ClaudeTalkToFigma`
7. Choose whether to add it **globally** or only for the **current workspace**

This will generate an entry in your `mcp.json` (or `.vscode/mcp.json` for workspace):

```json
{
  "servers": {
    "ClaudeTalkToFigma": {
      "type": "stdio",
      "command": "npx",
      "args": ["-p", "claude-talk-to-figma-mcp@latest", "claude-talk-to-figma-mcp-server"]
    }
  }
}
```

Confirm it works by typing `#` in the Copilot chat to see the available MCP tools.

---

### Cline (VS Code extension)

1. Open the **Cline** extension in VS Code
2. Go to **Settings → MCP Servers** (or find "Installed" → "Configure MCP Servers")
3. The `cline_mcp_settings.json` file will open
   - **macOS:** `~/Library/Application Support/Code/User/globalStorage/saoudrizwan.claude-dev/settings/cline_mcp_settings.json`
   - **Windows:** `%APPDATA%\Code\User\globalStorage\saoudrizwan.claude-dev\settings\cline_mcp_settings.json`

4. Add under `"mcpServers"`:

```json
{
  "mcpServers": {
    "ClaudeTalkToFigma": {
      "command": "npx",
      "args": ["-p", "claude-talk-to-figma-mcp@latest", "claude-talk-to-figma-mcp-server"],
      "disabled": false,
      "alwaysAllow": []
    }
  }
}
```

5. Save. Cline will automatically detect the new server.

---

### Roo Code (VS Code extension)

1. Open **Roo Code** in VS Code
2. Click the **MCP icon** in the Roo Code panel navigation bar
3. Select **"Edit MCP Settings"** (opens `mcp_settings.json`)
   - **macOS:** `~/Library/Application Support/Code/User/globalStorage/rooveterinaryinc.roo-cline/settings/mcp_settings.json`
   - **Windows:** `%APPDATA%\Code\User\globalStorage\rooveterinaryinc.roo-cline\settings\mcp_settings.json`

4. Add under `"mcpServers"`:

```json
{
  "mcpServers": {
    "ClaudeTalkToFigma": {
      "command": "npx",
      "args": ["-p", "claude-talk-to-figma-mcp@latest", "claude-talk-to-figma-mcp-server"],
      "disabled": false,
      "alwaysAllow": []
    }
  }
}
```

5. Save and restart Roo Code

**Note:** Roo Code also supports per-project configuration by creating a `.roo/mcp.json` file in the project root with the same structure.
