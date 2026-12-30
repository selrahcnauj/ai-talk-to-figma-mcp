import WebSocket from "ws";
import { v4 as uuidv4 } from "uuid";
import { spawn } from "child_process";
import fs from "fs";
import os from "os";
import path from "path";
import { logger } from "./logger";
import { serverUrl, defaultPort, WS_URL, reconnectInterval } from "../config/config";
import { FigmaCommand, FigmaResponse, CommandProgressUpdate, PendingRequest, ProgressMessage } from "../types";

// WebSocket connection and request tracking
let ws: WebSocket | null = null;
let currentChannel: string | null = null;
let lastJoinedChannel: string | null = null;
let channelJoinedExplicitly = false;
let relayStartPromise: Promise<boolean> | null = null;
let connectPromise: Promise<void> | null = null;
let autoJoinPromise: Promise<string> | null = null;
let reconnectTimer: ReturnType<typeof setTimeout> | null = null;

// Stable session ID for this MCP process — survives reconnections.
// Sent in join messages so the server can deduplicate reconnecting agents
// (e.g., after context compaction) instead of counting them as separate agents.
const SESSION_ID = `mcp_${process.pid}_${Date.now()}`;

export interface AgentIdentity {
  id: string;
  name: string;
  rawName?: string;
  version?: string;
  pid: number;
}

let agentIdentity: AgentIdentity = {
  id: "generic",
  name: "MCP Agent",
  pid: process.pid,
};

export function normalizeAgentIdentity(rawName?: string, version?: string): AgentIdentity {
  const override = process.env.MCP_AGENT_NAME?.trim();
  const source = override || rawName?.trim() || "";

  let id = "generic";
  let name = source || "MCP Agent";

  if (/antigravity[-_\s]?cli|agy/i.test(source)) {
    id = "antigravity";
    name = "Antigravity CLI";
  } else if (/antigravity/i.test(source)) {
    id = "antigravity";
    name = "Antigravity";
  } else if (/claude[-_\s]?code/i.test(source)) {
    id = "claude";
    name = "Claude Code";
  } else if (/claude/i.test(source)) {
    id = "claude";
    name = "Claude Desktop";
  } else if (/codex|openai|chatgpt/i.test(source)) {
    id = "codex";
    name = "Codex";
  } else if (/cursor/i.test(source)) {
    id = "cursor";
    name = "Cursor";
  } else if (/windsurf|codeium/i.test(source)) {
    id = "windsurf";
    name = "Windsurf";
  } else if (/roo[-_\s]?code|roocode|roo[-_\s]?cline/i.test(source)) {
    id = "roocode";
    name = "Roo Code";
  } else if (/cline/i.test(source)) {
    id = "cline";
    name = "Cline";
  } else if (/copilot|visual studio code|vscode/i.test(source)) {
    id = "copilot";
    name = "GitHub Copilot";
  } else if (/deepseek/i.test(source)) {
    id = "deepseek";
    name = "DeepSeek";
  } else if (/grok|xai/i.test(source)) {
    id = "grok";
    name = "Grok";
  } else if (/gemini[-_\s]?cli/i.test(source)) {
    id = "gemini";
    name = "Gemini CLI";
  } else if (/gemini/i.test(source)) {
    id = "gemini";
    name = "Gemini";
  } else if (/zed/i.test(source)) {
    id = "zed";
    name = "Zed";
  } else if (/perplexity/i.test(source)) {
    id = "perplexity";
    name = "Perplexity";
  } else if (/raycast/i.test(source)) {
    id = "raycast";
    name = "Raycast";
  } else if (/jetbrains|intellij|webstorm|pycharm|junie/i.test(source)) {
    id = "jetbrains";
    name = "JetBrains";
  } else if (/ollama/i.test(source)) {
    id = "ollama";
    name = "Ollama";
  } else if (/lm[-_\s]?studio/i.test(source)) {
    id = "lmstudio";
    name = "LM Studio";
  } else if (/warp/i.test(source)) {
    id = "warp";
    name = "Warp";
  } else if (/trae/i.test(source)) {
    id = "trae";
    name = "TRAE";
  } else if (/opencode/i.test(source)) {
    id = "opencode";
    name = "OpenCode";
  } else if (/kiro/i.test(source)) {
    id = "kiro";
    name = "Kiro";
  } else if (/goose/i.test(source)) {
    id = "goose";
    name = "Goose";
  } else if (/qwen/i.test(source)) {
    id = "qwen";
    name = "Qwen";
  } else if (/mistral|le[-_\s]?chat/i.test(source)) {
    id = "mistral";
    name = "Mistral";
  }

  return {
    id,
    name: override || name,
    ...(rawName ? { rawName } : {}),
    ...(version ? { version } : {}),
    pid: process.pid,
  };
}

export function setAgentIdentity(rawName?: string, version?: string): void {
  agentIdentity = normalizeAgentIdentity(rawName, version);
  if (ws && ws.readyState === WebSocket.OPEN && currentChannel) {
    try {
      ws.send(JSON.stringify({
        type: "identify",
        channel: currentChannel,
        sessionId: SESSION_ID,
        role: "agent",
        agent: agentIdentity,
      }));
    } catch (err) {
      logger.warn(`Failed to send identify update: ${err instanceof Error ? err.message : String(err)}`);
    }
  }
}

// Map of pending requests for promise tracking
const pendingRequests = new Map<string, PendingRequest>();

export interface RelayChannelStatus {
  channel: string;
  documentName?: string;
  queueDepth?: number;
  isProcessing?: boolean;
  pluginCount: number;
  agentCount?: number;
}

export interface RelayStatusResponse {
  status: string;
  pid?: number;
  port?: number;
  idleTimeoutMs?: number;
  uptime?: number;
  queue?: {
    channels?: RelayChannelStatus[];
    pendingRequests?: number;
    agentCount?: number;
    pluginCount?: number;
  };
}

function getStatusUrl(port: number = defaultPort): string {
  const protocol = serverUrl === "localhost" ? "http" : "https";
  return serverUrl === "localhost"
    ? `${protocol}://${serverUrl}:${port}/status`
    : `${protocol}://${serverUrl}/status`;
}

/**
 * Check if the WebSocket relay HTTP status endpoint is healthy.
 */
export async function isRelayHealthy(port: number = defaultPort, timeoutMs: number = 1000): Promise<RelayStatusResponse | null> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(getStatusUrl(port), { signal: controller.signal });
    if (!res.ok) return null;
    const data = (await res.json()) as RelayStatusResponse;
    return data && data.status === "running" ? data : null;
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

function resolveSocketScriptPath(): string | null {
  const candidates = [
    path.resolve(__dirname, "../socket.js"),
    path.resolve(__dirname, "../../dist/socket.js"),
    path.resolve(process.cwd(), "dist/socket.js"),
  ];
  for (const candidate of candidates) {
    if (fs.existsSync(candidate)) {
      return candidate;
    }
  }
  return null;
}

function resolveTrayScriptPath(): string | null {
  const candidates = [
    path.resolve(__dirname, "../../launcher/talk-to-figma-tray.ps1"),
    path.resolve(__dirname, "../launcher/talk-to-figma-tray.ps1"),
    path.resolve(process.cwd(), "launcher/talk-to-figma-tray.ps1"),
  ];
  for (const candidate of candidates) {
    if (fs.existsSync(candidate)) {
      return candidate;
    }
  }
  return null;
}

function resolveBunExecutable(): string | null {
  if (typeof process.versions === "object" && (process.versions as any).bun) {
    return process.execPath;
  }
  const home = os.homedir();
  const candidates = [
    path.join(home, ".bun", "bin", process.platform === "win32" ? "bun.exe" : "bun"),
  ];
  for (const candidate of candidates) {
    if (fs.existsSync(candidate)) {
      return candidate;
    }
  }
  return "bun";
}

/**
 * Ensure the local WebSocket relay is running, spawning dist/socket.js detached if needed.
 */
export async function ensureRelayRunning(port: number = defaultPort): Promise<boolean> {
  if (serverUrl !== "localhost" || process.env.FIGMA_MCP_AUTO_RELAY === "false") {
    return (await isRelayHealthy(port)) !== null;
  }

  if (relayStartPromise) {
    return relayStartPromise;
  }

  relayStartPromise = (async () => {
    const existing = await isRelayHealthy(port);
    if (existing) {
      return true;
    }

    const socketPath = resolveSocketScriptPath();
    if (!socketPath) {
      logger.warn("Auto-relay: dist/socket.js not found. Build the project first (bun run build:win / bun run build).");
      return false;
    }

    const useTray = process.platform === "win32" && process.env.FIGMA_MCP_TRAY !== "false";
    const trayScript = useTray ? resolveTrayScriptPath() : null;
    const envIdle = process.env.FIGMA_MCP_RELAY_IDLE_MS;

    let pollDeadlineMs = 5000;
    let pollIntervalMs = 150;

    if (trayScript) {
      // Tray mode defaults to staying open until the user quits via tray or socket:stop
      const idleMs = envIdle !== undefined && envIdle !== "" ? Math.max(0, Math.floor(Number(envIdle))) : 0;
      const psArgs = [
        "-NoProfile",
        "-ExecutionPolicy",
        "Bypass",
        "-WindowStyle",
        "Hidden",
        "-File",
        trayScript,
        "-Port",
        String(port),
        "-IdleTimeoutMs",
        String(Number.isFinite(idleMs) ? idleMs : 0),
      ];
      pollDeadlineMs = 8000;
      pollIntervalMs = 200;

      logger.info(`Auto-relay: starting Windows System Tray launcher (${trayScript})`);
      try {
        const child = spawn("powershell.exe", psArgs, {
          detached: true,
          stdio: "ignore",
          windowsHide: true,
          cwd: path.resolve(path.dirname(socketPath), ".."),
        });
        child.on("error", (err) => {
          logger.warn(`Auto-relay tray spawn error: ${err instanceof Error ? err.message : String(err)}`);
        });
        child.unref();
      } catch (err) {
        logger.warn(`Auto-relay failed to spawn tray: ${err instanceof Error ? err.message : String(err)}`);
        return false;
      }
    } else {
      const bunExe = resolveBunExecutable();
      if (!bunExe) {
        logger.warn("Auto-relay: bun executable not found.");
        return false;
      }

      const idleMs = envIdle !== undefined && envIdle !== "" ? Number(envIdle) : 300000;
      const args = ["run", socketPath, `--port=${port}`];
      if (Number.isFinite(idleMs) && idleMs > 0) {
        args.push(`--idle-timeout=${Math.floor(idleMs)}`);
      }

      logger.info(`Auto-relay: starting relay server (${bunExe} ${args.join(" ")})`);
      try {
        const child = spawn(bunExe, args, {
          detached: true,
          stdio: "ignore",
          windowsHide: true,
          cwd: path.resolve(path.dirname(socketPath), ".."),
        });
        child.on("error", (err) => {
          logger.warn(`Auto-relay spawn error: ${err instanceof Error ? err.message : String(err)}`);
        });
        child.unref();
      } catch (err) {
        logger.warn(`Auto-relay failed to spawn: ${err instanceof Error ? err.message : String(err)}`);
        return false;
      }
    }

    const deadline = Date.now() + pollDeadlineMs;
    while (Date.now() < deadline) {
      const status = await isRelayHealthy(port, 500);
      if (status) {
        logger.info(`Auto-relay: relay is healthy on port ${port} (pid=${status.pid ?? "unknown"})`);
        return true;
      }
      await new Promise((r) => setTimeout(r, pollIntervalMs));
    }

    logger.warn(`Auto-relay: relay did not become healthy on port ${port} within ${Math.round(pollDeadlineMs / 1000)}s`);
    return false;
  })().finally(() => {
    relayStartPromise = null;
  });

  return relayStartPromise;
}

/**
 * Connects to the Figma server via WebSocket.
 * @param port - Optional port for the connection (defaults to defaultPort from config)
 */
export function connectToFigma(port: number = defaultPort) {
  if (reconnectTimer) {
    clearTimeout(reconnectTimer);
    reconnectTimer = null;
  }

  // If already connected, do nothing
  if (ws && ws.readyState === WebSocket.OPEN) {
    logger.info('Already connected to Figma');
    return;
  }

  // If connection is in progress (CONNECTING state), wait
  if (ws && ws.readyState === WebSocket.CONNECTING) {
    logger.info('Connection to Figma is already in progress');
    return;
  }

  // If there's an existing socket in a closing state, clean it up
  if (ws && (ws.readyState === WebSocket.CLOSING || ws.readyState === WebSocket.CLOSED)) {
    ws.removeAllListeners();
    ws = null;
  }

  const wsUrl = serverUrl === 'localhost' ? `${WS_URL}:${port}` : WS_URL;
  logger.info(`Connecting to Figma socket server at ${wsUrl}...`);
  
  try {
    ws = new WebSocket(wsUrl);
    
    // Add connection timeout
    const connectionTimeout = setTimeout(() => {
      if (ws && ws.readyState === WebSocket.CONNECTING) {
        logger.error('Connection to Figma timed out');
        ws.terminate();
      }
    }, 10000); // 10 second connection timeout
    
    ws.on('open', () => {
      clearTimeout(connectionTimeout);
      logger.info('Connected to Figma socket server');
      if (lastJoinedChannel && ws && ws.readyState === WebSocket.OPEN) {
        const rejoinChannel = lastJoinedChannel;
        logger.info(`Auto-rejoining previous channel: ${rejoinChannel}`);
        try {
          ws.send(JSON.stringify({
            id: uuidv4(),
            type: "join",
            channel: rejoinChannel,
            sessionId: SESSION_ID,
            role: "agent",
            agent: agentIdentity,
          }));
          currentChannel = rejoinChannel;
        } catch (err) {
          logger.error(`Failed to auto-rejoin channel ${rejoinChannel}: ${err instanceof Error ? err.message : String(err)}`);
          currentChannel = null;
        }
      } else {
        currentChannel = null;
      }
    });

    ws.on("message", (data: any) => {
      try {
        const json = JSON.parse(data) as ProgressMessage;

        // Handle queue position updates from server-side command queue
        if ((json as any).type === 'queue_position') {
          const queueRequestId = (json as any).id;
          if (queueRequestId && pendingRequests.has(queueRequestId)) {
            const request = pendingRequests.get(queueRequestId)!;
            request.lastActivity = Date.now();
            // Reset timeout — command is queued and will be processed eventually
            clearTimeout(request.timeout);
            request.timeout = setTimeout(() => {
              if (pendingRequests.has(queueRequestId)) {
                logger.error(`Request ${queueRequestId} timed out while queued`);
                pendingRequests.delete(queueRequestId);
                request.reject(new Error('Request to Figma timed out while queued'));
              }
            }, 300000); // 5 min timeout while queued
          }
          return;
        }

        // Handle progress updates
        if (json.type === 'progress_update') {
          const progressData = json.message.data as CommandProgressUpdate;
          const requestId = json.id || '';

          if (requestId && pendingRequests.has(requestId)) {
            const request = pendingRequests.get(requestId)!;

            // Update last activity timestamp
            request.lastActivity = Date.now();

            // Reset the timeout to prevent timeouts during long-running operations
            clearTimeout(request.timeout);

            // Create a new timeout with extended time for long operations
            request.timeout = setTimeout(() => {
              if (pendingRequests.has(requestId)) {
                logger.error(`Request ${requestId} timed out after extended period of inactivity`);
                pendingRequests.delete(requestId);
                request.reject(new Error('Request to Figma timed out'));
              }
            }, 120000); // 120 second timeout for inactivity during progress updates

            // Log progress
            logger.info(`Progress update for ${progressData.commandType}: ${progressData.progress}% - ${progressData.message}`);

            // For completed updates, we could resolve the request early if desired
            if (progressData.status === 'completed' && progressData.progress === 100) {
              // Optionally resolve early with partial data
              // request.resolve(progressData.payload);
              // pendingRequests.delete(requestId);

              // Instead, just log the completion, wait for final result from Figma
              logger.info(`Operation ${progressData.commandType} completed, waiting for final result`);
            }
          }
          return;
        }

        // Handle regular responses
        const myResponse = json.message;
        logger.debug(`Received message: ${JSON.stringify(myResponse)}`);

        // Skip command echoes (own messages broadcast back to sender)
        if (myResponse.command) {
          return;
        }

        // Handle response to a request (success or error)
        if (
          myResponse.id &&
          pendingRequests.has(myResponse.id)
        ) {
          const request = pendingRequests.get(myResponse.id)!;
          clearTimeout(request.timeout);

          // Check for error at root level or nested inside result
          const error = myResponse.error ?? (myResponse.result && myResponse.result.error);

          if (error) {
            logger.error(`Error from Figma: ${error}`);
            request.reject(new Error(String(error)));
          } else {
            request.resolve(myResponse.result ?? myResponse);
          }

          pendingRequests.delete(myResponse.id);
        } else {
          // Handle broadcast messages or events
          logger.info(`Received broadcast message: ${JSON.stringify(myResponse)}`);
        }
      } catch (error) {
        logger.error(`Error parsing message: ${error instanceof Error ? error.message : String(error)}`);
      }
    });

    ws.on('error', (error) => {
      logger.error(`Socket error: ${error}`);
      // Don't attempt to reconnect here, let the close handler do it
    });

    ws.on('close', (code, reason) => {
      clearTimeout(connectionTimeout);
      logger.info(`Disconnected from Figma socket server with code ${code} and reason: ${reason || 'No reason provided'}`);
      ws = null;

      // Reject all pending requests
      for (const [id, request] of pendingRequests.entries()) {
        clearTimeout(request.timeout);
        request.reject(new Error(`Connection closed with code ${code}: ${reason || 'No reason provided'}`));
        pendingRequests.delete(id);
      }

      // Attempt to reconnect with exponential backoff
      const backoff = Math.min(30000, reconnectInterval * Math.pow(1.5, Math.floor(Math.random() * 5))); // Max 30s
      logger.info(`Attempting to reconnect in ${backoff/1000} seconds...`);
      reconnectTimer = setTimeout(() => {
        reconnectTimer = null;
        connectToFigma(port);
      }, backoff);
    });
    
  } catch (error) {
    logger.error(`Failed to create WebSocket connection: ${error instanceof Error ? error.message : String(error)}`);
    // Attempt to reconnect after a delay
    reconnectTimer = setTimeout(() => {
      reconnectTimer = null;
      connectToFigma(port);
    }, reconnectInterval);
  }
}

/**
 * Ensure the relay server is running and this MCP process has an open WebSocket connection.
 */
export async function ensureConnected(port: number = defaultPort): Promise<void> {
  if (ws && ws.readyState === WebSocket.OPEN) {
    return;
  }

  if (connectPromise) {
    return connectPromise;
  }

  connectPromise = (async () => {
    await ensureRelayRunning(port);

    if (ws && ws.readyState === WebSocket.OPEN) {
      return;
    }

    connectToFigma(port);

    await new Promise<void>((resolve, reject) => {
      const socket = ws;
      if (!socket) {
        reject(new Error("Could not initialize WebSocket connection to Figma relay."));
        return;
      }
      if (socket.readyState === WebSocket.OPEN) {
        resolve();
        return;
      }

      const timeout = setTimeout(() => {
        cleanup();
        reject(new Error(`Timed out connecting to Figma relay on port ${port}.`));
      }, 5000);

      const onOpen = () => {
        cleanup();
        resolve();
      };
      const onError = (err: Error) => {
        cleanup();
        reject(new Error(`Failed to connect to Figma relay: ${err.message}`));
      };
      const onClose = (code: number, reason: Buffer) => {
        cleanup();
        reject(new Error(`Connection to Figma relay closed (${code}): ${reason?.toString() || "No reason provided"}`));
      };

      const cleanup = () => {
        clearTimeout(timeout);
        socket.removeListener("open", onOpen);
        socket.removeListener("error", onError);
        socket.removeListener("close", onClose);
      };

      socket.once("open", onOpen);
      socket.once("error", onError);
      socket.once("close", onClose);
    });
  })().finally(() => {
    connectPromise = null;
  });

  return connectPromise;
}

/**
 * Auto-join an active Figma plugin channel when no channel has been joined yet.
 * Handles 0, 1, and 2+ connected plugin edge cases explicitly.
 */
export async function ensureChannelJoined(port: number = defaultPort): Promise<string> {
  if (currentChannel) {
    return currentChannel;
  }

  if (autoJoinPromise) {
    return autoJoinPromise;
  }

  autoJoinPromise = (async () => {
    const status = await isRelayHealthy(port);
    if (!status) {
      throw new Error(
        `Figma relay is not reachable at http://${serverUrl}:${port}/status. Ensure the relay can start or run "bun run socket".`
      );
    }

    const channels = status.queue?.channels || [];
    const active = channels.filter((c) => c && c.pluginCount > 0);

    if (active.length === 0) {
      throw new Error(
        `No Figma plugin is currently connected to the relay (http://${serverUrl}:${port}). Open the "AI Talk to Figma" plugin in Figma Desktop and try again.`
      );
    }

    if (active.length > 1) {
      const list = active
        .map((c) => (c.documentName ? `"${c.documentName}" (${c.channel})` : c.channel))
        .join(", ");
      throw new Error(
        `Multiple Figma plugins are connected (${list}). Call join_channel with the specific channel ID you want to target.`
      );
    }

    const targetChannel = active[0].channel;
    logger.info(`Auto-joining single active Figma plugin channel: ${targetChannel}`);
    await joinChannel(targetChannel, false);
    return targetChannel;
  })().finally(() => {
    autoJoinPromise = null;
  });

  return autoJoinPromise;
}

/**
 * Join a specific channel in Figma.
 * @param channelName - Name of the channel to join
 * @param explicit - Whether the user/agent explicitly selected this channel (default true)
 * @returns Promise that resolves when successfully joined the channel
 */
export async function joinChannel(channelName: string, explicit: boolean = true): Promise<void> {
  await ensureConnected();

  if (!ws || ws.readyState !== WebSocket.OPEN) {
    throw new Error("Not connected to Figma");
  }

  try {
    await sendRawCommand("join", { channel: channelName });
    currentChannel = channelName;
    lastJoinedChannel = channelName;
    channelJoinedExplicitly = explicit;

    try {
      await sendRawCommand("ping", {}, 12000);
      logger.info(`Joined channel: ${channelName}`);
    } catch (verificationError) {
      currentChannel = null;
      channelJoinedExplicitly = false;
      const errorMsg = verificationError instanceof Error
        ? verificationError.message
        : String(verificationError);
      logger.error(`Failed to verify channel ${channelName}: ${errorMsg}`);
      throw new Error(`Failed to verify connection to channel "${channelName}". The Figma plugin may not be connected to this channel.`);
    }
  } catch (error) {
    logger.error(`Failed to join channel: ${error instanceof Error ? error.message : String(error)}`);
    throw error;
  }
}

/**
 * List all connected Figma plugin channels (with document names when reported).
 */
export async function listConnectedChannels(port: number = defaultPort): Promise<{
  currentChannel: string | null;
  connectedFiles: Array<{
    channel: string;
    documentName: string | null;
    pluginCount: number;
    agentCount: number;
  }>;
}> {
  await ensureRelayRunning(port);
  const status = await isRelayHealthy(port);
  if (!status) {
    throw new Error(
      `Figma relay is not reachable at http://${serverUrl}:${port}/status. Ensure the relay can start or run "bun run socket".`
    );
  }
  const active = (status.queue?.channels || []).filter((c) => c && c.pluginCount > 0);
  return {
    currentChannel,
    connectedFiles: active.map((c) => ({
      channel: c.channel,
      documentName: c.documentName || null,
      pluginCount: c.pluginCount,
      agentCount: c.agentCount ?? 0,
    })),
  };
}

/**
 * Get the current channel the connection is joined to.
 * @returns The current channel name or null if not connected to any channel
 */
export function getCurrentChannel(): string | null {
  return currentChannel;
}

/**
 * Whether the current channel was explicitly chosen via join_channel.
 */
export function isChannelJoinedExplicitly(): boolean {
  return channelJoinedExplicitly;
}

/**
 * Low-level WebSocket send helper that assumes the socket is already open
 * (and currentChannel is set for non-join commands).
 */
function sendRawCommand(
  command: FigmaCommand,
  params: unknown = {},
  timeoutMs: number = 300000
): Promise<unknown> {
  return new Promise((resolve, reject) => {
    if (!ws || ws.readyState !== WebSocket.OPEN) {
      reject(new Error("Not connected to Figma."));
      return;
    }

    const requiresChannel = command !== "join";
    if (requiresChannel && !currentChannel) {
      reject(new Error("Must join a channel before sending commands"));
      return;
    }

    const id = uuidv4();
    const request = {
      id,
      type: command === "join" ? "join" : "message",
      ...(command === "join"
        ? { channel: (params as any).channel, sessionId: SESSION_ID, role: "agent", agent: agentIdentity }
        : { channel: currentChannel }),
      message: {
        id,
        command,
        params: {
          ...(params as any),
          commandId: id, // Include the command ID in params
        },
      },
    };

    // Set timeout for request
    const timeout = setTimeout(() => {
      if (pendingRequests.has(id)) {
        pendingRequests.delete(id);
        logger.error(`Request ${id} to Figma timed out after ${timeoutMs / 1000} seconds`);
        reject(new Error('Request to Figma timed out'));
      }
    }, timeoutMs);

    // Store the promise callbacks to resolve/reject later
    pendingRequests.set(id, {
      resolve,
      reject,
      timeout,
      lastActivity: Date.now()
    });

    // Send the request
    logger.info(`Sending command to Figma: ${command}`);
    logger.debug(`Request details: ${JSON.stringify(request)}`);
    ws.send(JSON.stringify(request));
  });
}

/**
 * Send a command to Figma via WebSocket.
 * Automatically ensures the relay is running, connected, and joined to a channel
 * when only a single Figma plugin is connected.
 * @param command - The command to send
 * @param params - Additional parameters for the command
 * @param timeoutMs - Timeout in milliseconds before failing
 * @returns A promise that resolves with the Figma response
 */
export async function sendCommandToFigma(
  command: FigmaCommand,
  params: unknown = {},
  timeoutMs: number = 300000
): Promise<unknown> {
  if (command !== "join" && command !== "ping") {
    await ensureConnected();
    if (!currentChannel) {
      await ensureChannelJoined();
    }
  }

  try {
    return await sendRawCommand(command, params, timeoutMs);
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    if (
      command !== "join" &&
      command !== "ping" &&
      !channelJoinedExplicitly &&
      /No Figma plugin connected/i.test(message)
    ) {
      logger.info("Plugin disconnected from auto-joined channel; attempting to re-detect active plugin channel once...");
      currentChannel = null;
      await ensureChannelJoined();
      return await sendRawCommand(command, params, timeoutMs);
    }
    throw error;
  }
}

/**
 * Internal helper used by unit tests to reset module connection state.
 */
export function __resetConnectionStateForTests(options?: {
  mockWs?: any;
  currentChannel?: string | null;
  lastJoinedChannel?: string | null;
  channelJoinedExplicitly?: boolean;
}): void {
  if (reconnectTimer) {
    clearTimeout(reconnectTimer);
    reconnectTimer = null;
  }
  for (const [id, request] of pendingRequests.entries()) {
    clearTimeout(request.timeout);
    pendingRequests.delete(id);
  }
  ws = options && "mockWs" in options ? options.mockWs : null;
  currentChannel = options && "currentChannel" in options ? (options.currentChannel ?? null) : null;
  lastJoinedChannel = options && "lastJoinedChannel" in options ? (options.lastJoinedChannel ?? null) : null;
  channelJoinedExplicitly = options && "channelJoinedExplicitly" in options ? Boolean(options.channelJoinedExplicitly) : false;
  relayStartPromise = null;
  connectPromise = null;
  autoJoinPromise = null;
}