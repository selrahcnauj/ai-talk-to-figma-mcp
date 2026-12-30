import WebSocket from "ws";
import { v4 as uuidv4 } from "uuid";
import { logger } from "./logger";
import { serverUrl, defaultPort, WS_URL, reconnectInterval } from "../config/config";
import { FigmaCommand, FigmaResponse, CommandProgressUpdate, PendingRequest, ProgressMessage } from "../types";

// WebSocket connection and request tracking
let ws: WebSocket | null = null;
let currentChannel: string | null = null;
let lastJoinedChannel: string | null = null;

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

/**
 * Connects to the Figma server via WebSocket.
 * @param port - Optional port for the connection (defaults to defaultPort from config)
 */
export function connectToFigma(port: number = defaultPort) {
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
          logger.error(`Failed to auto-rejoin channel ${rejoinChannel}:`, err);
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
      setTimeout(() => connectToFigma(port), backoff);
    });
    
  } catch (error) {
    logger.error(`Failed to create WebSocket connection: ${error instanceof Error ? error.message : String(error)}`);
    // Attempt to reconnect after a delay
    setTimeout(() => connectToFigma(port), reconnectInterval);
  }
}

/**
 * Join a specific channel in Figma.
 * @param channelName - Name of the channel to join
 * @returns Promise that resolves when successfully joined the channel
 */
export async function joinChannel(channelName: string): Promise<void> {
  if (!ws || ws.readyState !== WebSocket.OPEN) {
    throw new Error("Not connected to Figma");
  }

  try {
    await sendCommandToFigma("join", { channel: channelName });
    currentChannel = channelName;
    lastJoinedChannel = channelName;

    try {
      await sendCommandToFigma("ping", {}, 12000);
      logger.info(`Joined channel: ${channelName}`);
    } catch (verificationError) {
      currentChannel = null;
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
 * Get the current channel the connection is joined to.
 * @returns The current channel name or null if not connected to any channel
 */
export function getCurrentChannel(): string | null {
  return currentChannel;
}

/**
 * Send a command to Figma via WebSocket.
 * @param command - The command to send
 * @param params - Additional parameters for the command
 * @param timeoutMs - Timeout in milliseconds before failing
 * @returns A promise that resolves with the Figma response
 */
export function sendCommandToFigma(
  command: FigmaCommand,
  params: unknown = {},
  timeoutMs: number = 300000
): Promise<unknown> {
  return new Promise((resolve, reject) => {
    // If not connected, try to connect first
    if (!ws || ws.readyState !== WebSocket.OPEN) {
      connectToFigma();
      reject(new Error("Not connected to Figma. Attempting to connect..."));
      return;
    }

    // Check if we need a channel for this command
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