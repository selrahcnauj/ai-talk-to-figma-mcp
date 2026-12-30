![Claude Talk to Figma collage](images/claude-talk-to-figma.png)

# <del>Claude</del> <ins>AI Agents</ins> Talk to Figma MCP

Enable your AI agents to read, analyze, and modify Figma designs.

Works with your favorite agentic tools:

- [Claude Desktop](https://claude.ai/)
- [Claude Code](https://docs.anthropic.com/en/docs/claude-code)
- [Cursor](https://cursor.com/)
- [Antigravity](https://antigravity.google/)
- [Windsurf](https://windsurf.com/)
- [VS Code](https://code.visualstudio.com/) + [GitHub Copilot](https://github.com/features/copilot)
- [Cline](https://marketplace.visualstudio.com/items?itemName=saoudrizwan.claude-dev)
- [Roo Code](https://marketplace.visualstudio.com/items?itemName=RooVeterinaryInc.roo-cline)

## 👩🏽‍💻 Who it's for

### UX/UI Teams

Automate repetitive design tasks and maintain brand consistency without manual effort:

- **Automated accessibility audits** - Detect and fix contrast issues in seconds
- **Bulk style updates** - Change colors, typography, or spacing across the entire document with a single command
- **Visual hierarchy analysis** - Get instant feedback on your design structure

### Developers

Generate production-ready code directly from designs:

- **React/Vue/SwiftUI components** - From design to code in one step
- **Code with design tokens** - Keep design and development in sync
- **Reduce handoff friction** - Fewer back-and-forth iterations with the design team

> **Key advantage**: Unlike [Figma's official MCP](https://www.figma.com/mcp-catalog/) which requires a Dev Mode license, this MCP **works with any Figma account** (even free ones).

## 💡 Real-world use cases

**Accessibility:**
> "Find all text with contrast ratio <4.5:1 and suggest colors that meet WCAG AA"

**Rebranding:**
> "Change #FF6B6B to #E63946 in all primary buttons throughout the document"

**Design analysis:**
> "Analyze the visual hierarchy of this screen and suggest improvements based on design principles"

**Developer handoff:**
> "Generate the React component for 'CardProduct' including PropTypes and styles in CSS modules"

## ⚡️ Quick installation

**Setup:** 5 minutes | **First automation:** 2 minutes

### Requirements

- [Bun](https://bun.sh/) (required to build and run this fork locally)
- [Node.js](https://nodejs.org/en/download) installed
- [Figma Desktop](https://www.figma.com/downloads/)
- AI client:
  - [Claude Desktop](https://claude.ai/download)
  - [Claude Code](https://docs.anthropic.com/en/docs/claude-code)
  - [Cursor](https://cursor.com/downloads)
  - [Antigravity](https://antigravity.google/download)
  - [Windsurf](https://windsurf.com/download)
  - [VS Code](https://code.visualstudio.com/) + [GitHub Copilot](https://github.com/features/copilot)
  - [Cline](https://marketplace.visualstudio.com/items?itemName=saoudrizwan.claude-dev)
  - [Roo Code](https://marketplace.visualstudio.com/items?itemName=RooVeterinaryInc.roo-cline)

### Step 1: Clone and build (relay auto-starts!)

*Enables the Agent to send commands to Figma.*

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

You do **not** need to start the relay server manually anymore — your AI client's MCP server **auto-starts it on port `3055`**:
- **Windows:** automatically launches the hidden System Tray icon (set `FIGMA_MCP_TRAY=false` for headless mode).
- **macOS / Linux:** runs headless in the background with a 5-minute idle auto-shutdown (`FIGMA_MCP_RELAY_IDLE_MS`).
- **Manual controls (optional):** start with `bun run socket` (or `./launcher/relay.sh start` / `Talk to Figma Relay.command` on macOS / `create-linux-shortcut.sh` on Linux), stop anytime with `bun run socket:stop`, tray **Quit (Stop Relay)**, or **Stop Relay** in the browser dashboard at `http://localhost:3055/status`. See [Relay Launcher Guide](launcher/README.md) for details.

### Step 2: Install the plugin in Figma

*Enables Figma to receive commands from the agent and return responses.*

In Figma Desktop go to Menu → Plugins → Development → Import plugin from manifest → inside the folder where you installed the MCP, select `src/claude_mcp_plugin/manifest.json`

### Step 3: Configure your Agentic Tool

*Enables the agent to use the MCP's read and modify tools.*

#### One-Command Setup CLI (Recommended)

Run the interactive installer to auto-detect and configure your AI clients (Claude Desktop, Cursor, Antigravity, Antigravity CLI, Windsurf, and VS Code):

```bash
bun run setup:mcp
```

It backs up existing configs to `.bak`, lets you choose a `FIGMA_MCP_PROFILE` (`full`, `design`, or `slim`), prints the Claude Code CLI command & Figma `manifest.json` path, and optionally creates a Windows tray shortcut.

#### Manual setup: Claude Desktop

Download [claude-talk-to-figma-mcp.dxt](https://github.com/arinspunk/claude-talk-to-figma-mcp/releases) (from Assets section of the latest release) and double-click. Claude configures itself automatically *(upstream build — use `bun run setup:mcp` for this fork's new tools)*.

#### Cursor

1. Open **Cursor Settings → Tools & Integrations**
2. Click **"New MCP Server"** to open the `mcp.json` file
3. Add this configuration (replace the path with your local clone):
  ```json
  {
    "mcpServers": {
      "ClaudeTalkToFigma": {
        "command": "bun",
        "args": ["run", "/absolute/path/to/ai-talk-to-figma-mcp/dist/talk_to_figma_mcp/server.js"],
        "env": {
          "FIGMA_MCP_PROFILE": "full"
        }
      }
    }
  }
  ```
4. Save the file and restart Cursor

> **💡 Tip**: Set `FIGMA_MCP_PROFILE` to `full` (all 13 tool groups), `design` (core design/component/variable/style/media groups), or `slim` (minimal schema footprint — `batch_execute` can still run any plugin command). See [Tool Profiles](INSTALLATION.md#tool-profiles-optional--reduce-schema-token-usage) for details.

#### Other Agentic Tools

For other tools (Claude Code, Windsurf, VS Code + GitHub Copilot, Cline, Roo Code), you can follow the instructions in the ["Configure your Agentic Tool" chapter of the detailed installation guide](INSTALLATION.md#3-configure-your-agentic-tool).

### Step 4: Start working

1. Open the **AI Talk to Figma** plugin in Figma (it connects automatically to `ws://localhost:3055` and displays `Auto-join ready`).
   - Click the **`● Live`** status pill in the plugin header anytime to open the live dashboard.
   - Open **Settings** (gear icon) for port config, **`Auto | Light | Dark`** theme, and **`Stop Relay`**.
2. Prompt your AI directly — **no channel ID copy-paste needed** when 1 Figma file is open! The MCP server auto-starts the relay and **auto-joins** the single active plugin channel.
3. **Multiple Figma files open?** Ask your AI to list open files (`list_channels`) — it shows each file's document name and channel ID so you can pick or switch files with `join_channel`.

✅ Ready to design with AI!

### Live Status Dashboard

![AI Talk to Figma Relay Status Dashboard](images/relay-status-dashboard.jpg)

Open **`http://localhost:3055/status`** in your browser for a Figma UI3–styled live dashboard featuring:
- Connected Figma files with **live PNG file thumbnails** (auto-refreshed on page switch, only sent for browsers — default JSON stays minimal)
- **AI agent brand icons** for every connected session
- Real-time queue/traffic inspector, Dark/Light theme toggle, and a **Stop Relay** button
- Minimal raw JSON available at `http://localhost:3055/status?format=json`

## Subsequent work sessions

In day-to-day work, just open Figma + the plugin and start prompting your AI:

1. **Auto-Relay** starts the relay automatically on `:3055` (with the tray icon on Windows, headless on macOS/Linux).
2. **Auto-Join** connects automatically when 1 Figma file is open (or use `list_channels` / `join_channel` when multiple files are open).
3. **Stop anytime** with `bun run socket:stop`, right-clicking the tray icon → **Quit (Stop Relay)**, or clicking **Stop Relay** in `http://localhost:3055/status`.

## 💻 Platform support

- **Windows:** Fully tested (includes auto-launched System Tray monitor).
- **macOS & Linux:** Supported via Bun and Bash (`./launcher/relay.sh`, macOS `Talk to Figma Relay.command`, Linux `create-linux-shortcut.sh`; `.gitattributes` enforces LF line endings for `*.sh` and `*.command`), using headless auto-relay + the browser dashboard at `http://localhost:3055/status`. *(Primarily tested on Windows — issues and feedback from macOS/Linux users are welcome!)*

## 🤖 Multi-Agent & Parallel execution

This MCP server supports **safe parallel execution** out of the box, allowing multiple AI agents (e.g. Claude Code's sub-agents or team swarms) to work simultaneously on your Figma file without locking up the plugin. A built-in command queue processes requests sequentially on the server side, preventing the Figma API from timing out.

> **Note**: Because multiple agents can modify the document simultaneously, relying on implicit page context is unsafe. As a result, stateful commands like `set_current_page` are **blocked**. All agents must explicitly provide the intended `parentId` parameter when executing any creation or structural modification command (e.g., `create_frame`, `create_text`).

*(Special thanks to [@mmabas77](https://github.com/mmabas77) for architecting and contributing this feature!)*

## 🐳 Alternative: Using Docker

If you prefer Docker or need to run the WebSocket server in a team environment, see the [Docker installation guide](INSTALLATION.md#alternative-using-docker) in the detailed installation documentation.

## 🛠️ Capabilities

**Design analysis**
- Get document information, current selection, styles
- Scan text, audit components, export assets

**Element creation**
- Shapes, text, frames with full style control
- Clone, group, organize elements

**Modification**
- Colors, borders, corners, shadows
- Auto-layout, advanced typography
- Local components and team library components

**Batch & performance**
- Multi-step command pipelines with `$ref` chaining and rollback (`batch_execute`)
- Declarative nested UI tree creation (`batch_create_tree`), bulk updates, deletes, and cloning (`batch_modify_nodes`, `batch_delete_nodes`, `batch_clone_and_place`)

**Figma Motion**
- Built-in and custom animation styles, keyframe tracks, and timeline duration control
- Physical-to-normalized spring physics and staggered child animations

**Code & design specs**
- Bidirectional JSX ↔ Figma creation and React + Tailwind + Motion / CSS extraction
- Canvas code blocks, Markdown specs, Dev Mode resources, annotation categories, and visual spec cards

See [complete command list](COMMANDS.md).

## 📚 Documentation

- [Detailed installation](INSTALLATION.md) — Manual setup, tool profiles, Cursor, Windsurf and other IDEs
- [Relay Launcher](launcher/README.md) — Windows system tray launcher, shortcut generator, and Bash script
- [Available commands](COMMANDS.md) — Complete tool reference
- [Troubleshooting](TROUBLESHOOTING.md) — Common errors and how to fix them
- [Contributing](CONTRIBUTING.md) — Architecture, testing, contribution guide
- [Changelog](CHANGELOG.md) — Version history

## 🙏 Credits

Based on [cursor-talk-to-figma-mcp](https://github.com/sonnylazuardi/cursor-talk-to-figma-mcp) by Sonny Lazuardi. Adapted for Claude Desktop and extended with new tools by [Xúlio Zé](https://github.com/arinspunk).

If you want to know about all project contributions, you can visit the ["Contributors" chapter of the contribution guide](CONTRIBUTING.md#contributors).

[MIT License](LICENSE)

---

## 📊 Project status

✅ **Stable production** - Tool ready for daily use in design and development teams

🚀 **Under active development:**
- Complete support for Figma Variables
- Enhanced export to Tailwind CSS/SwiftUI

### Need something specific?

**[Propose new ones on GitHub Issues](https://github.com/selrahcnauj/ai-talk-to-figma-mcp/issues)**

Your feedback and contributions keep the project alive. ❤️
