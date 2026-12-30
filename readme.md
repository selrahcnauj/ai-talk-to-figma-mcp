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

> **Key advantage**: Unlike [Figma's official MCP](https://www.figma.com/mcp-catalog/) which requires a Dev Mode license, this MCP **works with any Figma account** (even free ones) — see the [full comparison](#-ai-talk-to-figma-mcp-vs-figma-official-mcp) below.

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

You don't need to keep a terminal window open — once set up, the connection starts automatically whenever you use your AI:
- **Windows:** automatically adds a small System Tray icon so you can monitor or stop it anytime (`FIGMA_MCP_TRAY=false` to run silently).
- **macOS / Linux:** runs quietly in the background and automatically turns off after 5 minutes of inactivity.
- **Manual controls (optional):** start with `bun run socket` (or `./launcher/relay.sh start` / `Talk to Figma Relay.command` on macOS / `create-linux-shortcut.sh` on Linux), and stop anytime with `bun run socket:stop`, the tray menu, or the dashboard. See [Relay Launcher Guide](launcher/README.md).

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

1. Open the **AI Talk to Figma** plugin in Figma — it connects automatically and shows `Auto-join ready`.
   - Click the **`● Live`** status pill anytime to open your live dashboard.
   - Open **Settings** (gear icon) to switch themes (`Auto | Light | Dark`), change the port, or stop the relay.
2. Start prompting your AI right away — **no channel ID copy-paste needed** when one Figma file is open.
3. **Working across multiple files?** Ask your AI to list your open Figma files (`list_channels`) and pick or switch between them by name.

✅ Ready to design with AI!

### Live Status Dashboard

![AI Talk to Figma Relay Status Dashboard](images/relay-status-dashboard.jpg)

Open **`http://localhost:3055/status`** in your browser to keep an eye on everything in one Figma-style view:
- See all open Figma files with live visual previews
- See which AI assistants are connected to each file at a glance
- Monitor live activity and stop the relay in one click (with Dark/Light mode)
- Raw JSON still available at `http://localhost:3055/status?format=json`

## Subsequent work sessions

Just open Figma + the plugin and start prompting your AI — everything reconnects automatically:

1. Your AI starts the background relay when needed (with a tray icon on Windows, quietly in the background on macOS/Linux).
2. With one Figma file open, your AI connects to it automatically. With multiple files open, just tell it which file to work on.
3. Stop anytime from the tray menu, the plugin's Settings, the dashboard, or `bun run socket:stop`.

## 💻 Platform support

- **Windows:** Fully tested, including the automatic System Tray monitor.
- **macOS & Linux:** Supported with background auto-start, the browser dashboard, and ready-to-use launcher scripts. *(Primarily tested on Windows — feedback from macOS/Linux users is welcome!)*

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

**Batch & speed**
- Build full screens and bulk-edit, clone, or delete hundreds of layers in a single step — dramatically faster than one-by-one edits
- Chain dependent actions together with automatic rollback if anything fails

**Motion & animation**
- Animate layers with built-in or reusable custom styles, keyframes, and timeline timing
- Create natural spring physics and staggered entrance animations across child layers

**Code & design handoff**
- Turn JSX directly into native Figma layers, or export designs as React, Tailwind, and CSS
- Add code blocks, Markdown specs, Dev Mode links, and visual spec cards right beside your designs

See [complete command list](COMMANDS.md).

## ⚖️ AI Talk to Figma MCP vs. Figma Official MCP

Both MCPs connect AI assistants to Figma, but they work differently and excel at different jobs. **AI Talk to Figma** runs inside your live Figma Desktop canvas via the Plugin API, while **Figma's official MCP** (Remote & Desktop) connects directly to Figma's native platform APIs.

| Feature | AI Talk to Figma MCP | Figma Official Remote MCP | Figma Official Desktop MCP |
| --- | --- | --- | --- |
| **Figma plan required** | Any plan (including Free) | Figma account + OAuth (paid/Dev Mode seat for some features) | Dev Mode license required |
| **Direct canvas editing** | Full, granular live editing (frames, auto-layout, text, colors, components, variables, styles, prototyping) | High-level generation / HTML import (`generate_figma_design`, `html_to_figma`) & scripted edits | Read-only |
| **Bulk & multi-step edits** | Built-in batch tools (build screens, bulk-edit/clone/delete hundreds of layers in one step) | Not focused on granular bulk canvas edits | Not supported |
| **Native Code Layers (`CODE_INSTANCE`)** | Not possible via Figma's Plugin API | Supported (`send_code_to_figma`) | Not supported |
| **Code Connect, comments, branches & libraries** | Not available via Plugin API | Supported natively | Partial read (Dev Mode context) |
| **Requires Figma plugin open** | Yes (runs locally inside your open Figma file) | No (cloud API by file URL) | No (local Figma Desktop Dev Mode) |
| **Multi-agent & live visibility** | Built-in parallel agent queue, live status dashboard with file previews, token usage tracking, and tool profiles | Standard remote MCP | Standard local MCP |

### Why choose AI Talk to Figma MCP

- **Works on any Figma plan** — no Dev Mode seat required.
- **True hands-on design editing** — directly creates, styles, reorganizes, and updates layers in your live Figma canvas with fine-grained control.
- **Fast bulk workflows** — build entire screens or update hundreds of layers in one step instead of slow one-by-one edits.
- **Built for real-time AI workflows** — runs locally with automatic startup, multi-file switching, safe parallel multi-agent editing, a live browser dashboard, and token usage tracking.
- **Extra creative & handoff tools** — motion/spring animations, JSX-to-Figma conversion, and on-canvas spec cards.

### Which MCP should you use?

| Scenario | Best MCP |
| --- | --- |
| Designing, prototyping, or restructuring layouts live in Figma | **AI Talk to Figma MCP** |
| Bulk rebranding, accessibility/contrast fixes, or mass text/style updates | **AI Talk to Figma MCP** |
| Designing on a Free Figma account (no Dev Mode seat) | **AI Talk to Figma MCP** |
| Running multiple AI agents in parallel on the same Figma file | **AI Talk to Figma MCP** |
| Adding motion/animations, spec cards, or converting JSX into editable Figma layers | **AI Talk to Figma MCP** |
| Creating or pushing native Figma Code Layers (`CODE_INSTANCE`) | **Figma Official Remote MCP** |
| Managing Code Connect mappings, file comments, branches, or team library search | **Figma Official Remote MCP** |
| Reading design context from a Figma URL without opening Figma Desktop / running a plugin | **Figma Official Remote MCP** |
| Quick read-only Dev Mode inspection of your local Figma Desktop selection (with Dev Mode) | **Figma Official Desktop MCP** |
| Full end-to-end design + code-layer workflow | **Use both side by side** |

> **Tip:** You don't have to pick just one. Running **AI Talk to Figma MCP** and **Figma's Official Remote MCP** side by side in your AI client's MCP config lets you use each for what it does best—without routing one through the other or slowing down your workflow.

## 📚 Documentation

- [Detailed installation](INSTALLATION.md) — Manual setup, tool profiles, Cursor, Windsurf and other IDEs
- [Relay Launcher](launcher/README.md) — Windows system tray launcher, shortcut generator, and Bash script
- [Available commands](COMMANDS.md) — Complete tool reference
- [Troubleshooting](TROUBLESHOOTING.md) — Common errors and how to fix them
- [Contributing](CONTRIBUTING.md) — Architecture, testing, contribution guide
- [Changelog](CHANGELOG.md) — Version history

## 🙏 Credits

This project is based on [claude-talk-to-figma-mcp](https://github.com/arinspunk/claude-talk-to-figma-mcp) by [Xúlio Zé](https://github.com/arinspunk), which in turn builds upon [cursor-talk-to-figma-mcp](https://github.com/sonnylazuardi/cursor-talk-to-figma-mcp) by Sonny Lazuardi.

If you want to know about all upstream contributions, you can visit the ["Contributors" chapter of the contribution guide](CONTRIBUTING.md#contributors).

[MIT License](LICENSE)

---

## 📊 Project status

✅ **Ready for daily use** — Actively used with multiple AI assistants on Windows, with cross-platform support for macOS and Linux.

**What's included in this fork:**
- Faster bulk edits and full-screen building in fewer steps
- Built-in animation & motion controls, plus JSX/code handoff and design specs
- Automatic relay startup and one-file auto-connect (no manual channel IDs)
- Live browser dashboard with file previews and connected AI visibility
- One-command setup CLI (`bun run setup:mcp`)

🚀 **Next up:**
- Community testing and polish for macOS and Linux
- Broader design-to-code exports (e.g., SwiftUI)
- Continued polish for multi-file and multi-agent workflows

### Need something specific?

**[Propose new ones on GitHub Issues](https://github.com/selrahcnauj/ai-talk-to-figma-mcp/issues)**

Your feedback and contributions keep the project alive. ❤️
