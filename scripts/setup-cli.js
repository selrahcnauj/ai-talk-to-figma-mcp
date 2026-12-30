#!/usr/bin/env node
/**
 * Interactive one-command setup CLI for AI Talk to Figma MCP.
 * Zero external dependencies — runs with `bun scripts/setup-cli.js` or `node scripts/setup-cli.js`.
 */

import fs from "fs";
import os from "os";
import path from "path";
import readline from "readline";
import { spawnSync } from "child_process";
import { fileURLToPath } from "url";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const REPO_ROOT = path.resolve(__dirname, "..");
const SERVER_PATH = path.join(REPO_ROOT, "dist", "talk_to_figma_mcp", "server.js");
const MANIFEST_PATH = path.join(REPO_ROOT, "src", "claude_mcp_plugin", "manifest.json");
const CREATE_SHORTCUT_SCRIPT = path.join(REPO_ROOT, "launcher", "create-shortcut.ps1");

const IS_WIN = process.platform === "win32";
const IS_MAC = process.platform === "darwin";
const HOME = os.homedir();
const APPDATA = process.env.APPDATA || path.join(HOME, "AppData", "Roaming");

// ─── ANSI Color Helpers (respects NO_COLOR / FORCE_COLOR / TTY) ──────────

const USE_COLOR =
  process.env.FORCE_COLOR !== undefined
    ? process.env.FORCE_COLOR !== "0"
    : process.env.NO_COLOR === undefined && Boolean(process.stdout.isTTY);

const paint = (code) => (text) => (USE_COLOR ? `\x1b[${code}m${text}\x1b[0m` : String(text));

const c = {
  bold: paint("1"),
  dim: paint("2"),
  cyan: paint("36"),
  green: paint("32"),
  yellow: paint("33"),
  red: paint("31"),
  magenta: paint("35"),
  gray: paint("90"),
  brightCyan: paint("96"),
  brightGreen: paint("92"),
};

const LINE_WIDTH = 66;
const divider = () => c.gray("  " + "─".repeat(LINE_WIDTH));

function printBanner() {
  const art = [
    "  ┌──────────────────────────────────────────────────────────────────┐",
    "  │   _____ _                         __  __  ____ ____              │",
    "  │  |  ___(_) __ _ _ __ ___   __ _  |  \\/  |/ ___|  _ \\             │",
    "  │  | |_  | |/ _` | '_ ` _ \\ / _` | | |\\/| | |   | |_) |            │",
    "  │  |  _| | | (_| | | | | | | (_| | | |  | | |___|  __/             │",
    "  │  |_|   |_|\\__, |_| |_| |_|\\__,_| |_|  |_|\\____|_|                │",
    "  │           |___/                                                  │",
    "  │         AI Agents Talk to Figma · Interactive Setup              │",
    "  └──────────────────────────────────────────────────────────────────┘",
  ];
  console.log("");
  art.forEach((line, i) => {
    if (i === 7) {
      console.log(c.bold(c.brightCyan(line)));
    } else if (i === 0 || i === art.length - 1) {
      console.log(c.gray(line));
    } else {
      console.log(c.cyan(line));
    }
  });
  console.log("");
}

function printSection(step, title) {
  console.log("");
  console.log(`  ${c.bold(c.magenta(`Step ${step}`))} ${c.gray("·")} ${c.bold(title)}`);
  console.log(divider());
}

function printEnvBox() {
  console.log(`  ${c.gray("╭─")} ${c.bold("Environment")} ${c.gray("─".repeat(LINE_WIDTH - 14))}`);
  console.log(`  ${c.gray("│")}  ${c.dim("Repo root:")}     ${REPO_ROOT}`);
  console.log(`  ${c.gray("│")}  ${c.dim("Server bundle:")} ${SERVER_PATH}`);
  console.log(`  ${c.gray("│")}  ${c.dim("Figma plugin:")}  ${MANIFEST_PATH}`);
  console.log(`  ${c.gray("╰" + "─".repeat(LINE_WIDTH + 1))}`);
}

function getClients() {
  const claudeDesktopPath = IS_WIN
    ? path.join(APPDATA, "Claude", "claude_desktop_config.json")
    : IS_MAC
      ? path.join(HOME, "Library", "Application Support", "Claude", "claude_desktop_config.json")
      : path.join(HOME, ".config", "Claude", "claude_desktop_config.json");

  const vscodeUserPath = IS_WIN
    ? path.join(APPDATA, "Code", "User", "mcp.json")
    : IS_MAC
      ? path.join(HOME, "Library", "Application Support", "Code", "User", "mcp.json")
      : path.join(HOME, ".config", "Code", "User", "mcp.json");

  return [
    {
      id: "claude-desktop",
      name: "Claude Desktop",
      configPath: claudeDesktopPath,
      rootKey: "mcpServers",
      includeType: false,
      detected: fs.existsSync(path.dirname(claudeDesktopPath)),
    },
    {
      id: "cursor",
      name: "Cursor",
      configPath: path.join(HOME, ".cursor", "mcp.json"),
      rootKey: "mcpServers",
      includeType: false,
      detected: fs.existsSync(path.join(HOME, ".cursor")),
    },
    {
      id: "antigravity",
      name: "Antigravity",
      configPath: path.join(HOME, ".gemini", "antigravity", "mcp_config.json"),
      rootKey: "mcpServers",
      includeType: false,
      detected: fs.existsSync(path.join(HOME, ".gemini", "antigravity")),
    },
    {
      id: "antigravity-cli",
      name: "Antigravity CLI",
      configPath: path.join(HOME, ".gemini", "config", "mcp_config.json"),
      rootKey: "mcpServers",
      includeType: false,
      detected:
        fs.existsSync(path.join(HOME, ".gemini", "config")) ||
        fs.existsSync(path.join(HOME, ".gemini", "antigravity-cli")),
    },
    {
      id: "windsurf",
      name: "Windsurf",
      configPath: path.join(HOME, ".codeium", "windsurf", "mcp_config.json"),
      rootKey: "mcpServers",
      includeType: false,
      detected: fs.existsSync(path.join(HOME, ".codeium", "windsurf")),
    },
    {
      id: "vscode",
      name: "VS Code (Copilot)",
      configPath: vscodeUserPath,
      rootKey: "servers",
      includeType: true,
      detected: fs.existsSync(path.dirname(vscodeUserPath)),
    },
  ];
}

function createPrompt() {
  const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
  const ask = (question) =>
    new Promise((resolve) => rl.question(question, (answer) => resolve(answer.trim())));
  return { rl, ask };
}

function readJsonOrEmpty(filePath) {
  if (!fs.existsSync(filePath)) return {};
  const raw = fs.readFileSync(filePath, "utf8").trim();
  if (!raw) return {};
  return JSON.parse(raw);
}

function writeConfig(client, profile) {
  const dir = path.dirname(client.configPath);
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true });
  }

  let data = {};
  if (fs.existsSync(client.configPath)) {
    const backupPath = `${client.configPath}.bak`;
    fs.copyFileSync(client.configPath, backupPath);
    try {
      data = readJsonOrEmpty(client.configPath);
    } catch (err) {
      throw new Error(
        `Existing config at ${client.configPath} is not valid JSON (backup saved to ${backupPath}): ${err.message}`
      );
    }
  }

  if (!data || typeof data !== "object") data = {};
  if (!data[client.rootKey] || typeof data[client.rootKey] !== "object") {
    data[client.rootKey] = {};
  }

  const entry = {
    ...(client.includeType ? { type: "stdio" } : {}),
    command: "bun",
    args: ["run", SERVER_PATH],
    env: {
      FIGMA_MCP_PROFILE: profile,
    },
  };

  data[client.rootKey].ClaudeTalkToFigma = entry;
  fs.writeFileSync(client.configPath, `${JSON.stringify(data, null, 2)}\n`, "utf8");
}

async function main() {
  const { rl, ask } = createPrompt();
  try {
    printBanner();
    printEnvBox();

    // ── Step 1: Build Check ────────────────────────────────────────────────
    printSection(1, "Build Check");
    if (!fs.existsSync(SERVER_PATH)) {
      const buildScript = IS_WIN ? "build:win" : "build";
      console.log(`  ${c.yellow("!")} Server bundle not found: ${c.dim(SERVER_PATH)}`);
      const doBuild = await ask(
        `  ${c.cyan("?")} Run ${c.bold(`bun run ${buildScript}`)} now? ${c.dim("[Y/n]")}: `
      );
      if (!doBuild || /^y/i.test(doBuild)) {
        console.log("");
        const res = spawnSync("bun", ["run", buildScript], {
          cwd: REPO_ROOT,
          stdio: "inherit",
          shell: IS_WIN,
        });
        if (res.status !== 0) {
          console.error(`\n  ${c.red("✗ Build failed.")} Fix the error above and re-run setup.\n`);
          process.exit(1);
        }
        console.log(`\n  ${c.green("✓")} Build completed successfully.`);
      } else {
        console.log(`  ${c.yellow("!")} Skipped build. Remember to run ${c.bold(`bun run ${buildScript}`)} before using the MCP.`);
      }
    } else {
      console.log(`  ${c.green("✓")} Build ready ${c.dim("(dist/talk_to_figma_mcp/server.js found)")}`);
    }

    // ── Step 2: MCP Clients ────────────────────────────────────────────────
    printSection(2, "Select MCP Clients");
    const clients = getClients();
    clients.forEach((client, idx) => {
      const num = c.bold(c.cyan(`${idx + 1}.`));
      const label = client.name.padEnd(20);
      const badge = client.detected
        ? c.brightGreen("[detected] ")
        : c.dim("[not found]");
      console.log(`  ${num} ${label} ${badge}`);
      console.log(`     ${c.dim("└─ " + client.configPath)}`);
    });
    console.log("");
    console.log(`  ${c.bold(c.cyan("A."))} All detected clients`);
    console.log(`  ${c.bold(c.cyan("N."))} Skip config edits ${c.dim("(show instructions only)")}\n`);

    const selection = await ask(
      `  ${c.cyan("?")} Choose clients ${c.dim("(e.g. 1,3 or A or N) [A]")}: `
    );
    let selected = [];
    if (!selection || /^a$/i.test(selection)) {
      selected = clients.filter((cl) => cl.detected);
    } else if (/^n$/i.test(selection)) {
      selected = [];
    } else {
      const indices = selection
        .split(",")
        .map((s) => parseInt(s.trim(), 10) - 1)
        .filter((i) => Number.isInteger(i) && i >= 0 && i < clients.length);
      selected = indices.map((i) => clients[i]);
    }

    // ── Step 3: Tool Profile ───────────────────────────────────────────────
    printSection(3, "Choose Tool Profile");
    console.log(`  ${c.bold(c.cyan("1."))} ${c.bold("full")}   ${c.green("(13 groups)")} ${c.dim("— All tools: doc, batch, create, modify, text, motion, code-spec...")}`);
    console.log(`  ${c.bold(c.cyan("2."))} ${c.bold("design")} ${c.yellow("(7 groups)")}  ${c.dim("— document, batch, component, variable, style, image, svg")}`);
    console.log(`  ${c.bold(c.cyan("3."))} ${c.bold("slim")}   ${c.magenta("(4 groups)")}  ${c.dim("— Lowest token usage (batch_execute still runs all plugin commands)")}\n`);

    const profileChoice = await ask(
      `  ${c.cyan("?")} Tool profile ${c.dim("[1]")}: `
    );
    const profile = profileChoice === "2" ? "design" : profileChoice === "3" ? "slim" : "full";
    console.log(`  ${c.green("✓")} Selected profile: ${c.bold(profile)}`);

    // Write selected configs
    if (selected.length > 0) {
      console.log("");
      for (const client of selected) {
        try {
          writeConfig(client, profile);
          console.log(`  ${c.green("✓")} Configured ${c.bold(client.name)}`);
          console.log(`    ${c.dim(client.configPath)} ${c.gray("(backup: .bak)")}`);
        } catch (err) {
          console.error(`  ${c.red("✗")} ${c.bold(client.name)}: ${err.message}`);
        }
      }
    } else {
      console.log(`\n  ${c.dim("• Skipped editing client config files.")}`);
    }

    // ── Step 4: Optional OS Launcher / Shortcut ────────────────────────────
    if (IS_WIN && fs.existsSync(CREATE_SHORTCUT_SCRIPT)) {
      printSection(4, "Windows System Tray Shortcut");
      console.log(`  ${c.dim("Auto-relay launches the tray icon automatically on Windows.")}`);
      console.log(`  ${c.dim("A shortcut is optional if you want to start/monitor it manually.\n")}`);
      const makeShortcut = await ask(
        `  ${c.cyan("?")} Create ${c.bold("Talk to Figma Relay.lnk")} shortcut? ${c.dim("[y/N]")}: `
      );
      if (/^y/i.test(makeShortcut)) {
        const dest = await ask(
          `  ${c.cyan("?")} Location (${c.bold("1")}=launcher folder, ${c.bold("2")}=Desktop) ${c.dim("[2]")}: `
        );
        const psArgs = ["-NoProfile", "-ExecutionPolicy", "Bypass", "-File", CREATE_SHORTCUT_SCRIPT];
        if (!dest || dest === "2") {
          psArgs.push("-OutputDir", path.join(HOME, "Desktop"));
        }
        console.log("");
        spawnSync("powershell.exe", psArgs, { stdio: "inherit" });
      }
    } else if (IS_MAC) {
      printSection(4, "macOS Finder Launcher");
      const relaySh = path.join(REPO_ROOT, "launcher", "relay.sh");
      const macCmd = path.join(REPO_ROOT, "launcher", "Talk to Figma Relay.command");
      if (fs.existsSync(relaySh) && fs.existsSync(macCmd)) {
        const makeExec = await ask(
          `  ${c.cyan("?")} Make ${c.bold("Talk to Figma Relay.command")} executable for Finder? ${c.dim("[Y/n]")}: `
        );
        if (!makeExec || /^y/i.test(makeExec)) {
          try {
            fs.chmodSync(relaySh, 0o755);
            fs.chmodSync(macCmd, 0o755);
            console.log(`  ${c.green("✓")} Ready: ${c.dim(macCmd)}`);
          } catch (err) {
            console.log(`  ${c.yellow("!")} Could not chmod: ${err.message}`);
          }
        }
      }
    } else {
      const linuxScript = path.join(REPO_ROOT, "launcher", "create-linux-shortcut.sh");
      if (fs.existsSync(linuxScript)) {
        printSection(4, "Linux Desktop Shortcut");
        const makeDesktop = await ask(
          `  ${c.cyan("?")} Create app-menu shortcut (${c.bold("talk-to-figma-relay.desktop")})? ${c.dim("[y/N]")}: `
        );
        if (/^y/i.test(makeDesktop)) {
          console.log("");
          spawnSync("bash", [linuxScript], { stdio: "inherit" });
        }
      }
    }

    // ── Summary / Next Steps ───────────────────────────────────────────────
    console.log("");
    console.log(`  ${c.gray("╭─")} ${c.bold(c.brightGreen("Setup Complete · Next Steps"))} ${c.gray("─".repeat(LINE_WIDTH - 29))}`);
    console.log(`  ${c.gray("│")}`);
    console.log(`  ${c.gray("│")}  ${c.bold("1. Import the Figma plugin (one-time)")}`);
    console.log(`  ${c.gray("│")}     ${c.dim("Menu → Plugins → Development → Import plugin from manifest...")}`);
    console.log(`  ${c.gray("│")}     ${c.yellow(MANIFEST_PATH)}`);
    console.log(`  ${c.gray("│")}`);
    console.log(`  ${c.gray("│")}  ${c.bold("2. Claude Code CLI")} ${c.dim("(if you use Claude Code)")}`);
    console.log(`  ${c.gray("│")}     ${c.cyan(`claude mcp add ClaudeTalkToFigma -e FIGMA_MCP_PROFILE=${profile} -- bun run "${SERVER_PATH}"`)}`);
    console.log(`  ${c.gray("│")}`);
    console.log(`  ${c.gray("│")}  ${c.bold("3. Restart your AI client(s)")}`);
    console.log(`  ${c.gray("│")}     ${c.dim("Auto-relay starts on :3055 (with tray icon on Windows) and auto-joins")}`);
    console.log(`  ${c.gray("│")}     ${c.dim("when 1 Figma file is open. Use")} ${c.cyan("list_channels")} ${c.dim("to pick when multiple are open.")}`);
    console.log(`  ${c.gray("│")}`);
    console.log(`  ${c.gray("│")}  ${c.bold("4. Stop the relay manually anytime")}`);
    console.log(`  ${c.gray("│")}     ${c.cyan("bun run socket:stop")} ${c.dim("(or right-click tray icon → Quit)")}`);
    console.log(`  ${c.gray("│")}`);
    console.log(`  ${c.gray("╰" + "─".repeat(LINE_WIDTH + 1))}\n`);
  } finally {
    rl.close();
  }
}

main().catch((err) => {
  console.error(`\n  ${c.red("✗ Setup error:")} ${err.message || err}\n`);
  process.exit(1);
});
