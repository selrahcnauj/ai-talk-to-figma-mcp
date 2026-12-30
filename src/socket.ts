import { Server, ServerWebSocket } from "bun";
import { renderStatusPage } from "./status-page";
import { checkForGithubUpdate, UpdateInfo } from "./utils/update-check";
import pkg from "../package.json";

const CURRENT_VERSION = (pkg as { version?: string }).version || "0.0.0";
let updateInfo: UpdateInfo = {
  currentVersion: CURRENT_VERSION,
  latestVersion: null,
  hasUpdate: false,
  releaseUrl: null,
  checkedAt: null,
};

function buildUpdatePayload() {
  return {
    type: "update_available",
    currentVersion: updateInfo.currentVersion,
    latestVersion: updateInfo.latestVersion,
    releaseUrl: updateInfo.releaseUrl,
  };
}

function broadcastUpdateAvailable(): void {
  if (!updateInfo.hasUpdate || !updateInfo.latestVersion) return;
  const payload = JSON.stringify(buildUpdatePayload());
  for (const client of pluginClients) {
    if (client.readyState === WebSocket.OPEN) {
      try {
        client.send(payload);
      } catch {}
    }
  }
}

async function refreshUpdateInfo(): Promise<void> {
  const previousLatest = updateInfo.latestVersion;
  const next = await checkForGithubUpdate(CURRENT_VERSION);
  updateInfo = next;
  if (next.hasUpdate && next.latestVersion) {
    if (next.latestVersion !== previousLatest) {
      logger.info(`Update available: v${next.currentVersion} -> ${next.latestVersion} (${next.releaseUrl || ""})`);
    }
    broadcastUpdateAvailable();
  }
}

function wantsHtml(req: Request, url: URL): boolean {
  if (url.searchParams.get("format") === "json") return false;
  const accept = req.headers.get("accept") || "";
  return accept.includes("text/html");
}

// Enhanced logging system
const logger = {
  info: (message: string, ...args: any[]) => {
    console.log(`[INFO] ${message}`, ...args);
  },
  debug: (message: string, ...args: any[]) => {
    console.log(`[DEBUG] ${message}`, ...args);
  },
  warn: (message: string, ...args: any[]) => {
    console.warn(`[WARN] ${message}`, ...args);
  },
  error: (message: string, ...args: any[]) => {
    console.error(`[ERROR] ${message}`, ...args);
  }
};

// Store clients by channel
const channels = new Map<string, Set<ServerWebSocket<any>>>();

// Keep track of channel statistics
const stats = {
  totalConnections: 0,
  activeConnections: 0,
  messagesSent: 0,
  messagesReceived: 0,
  errors: 0,
  // Queue & routing stats
  queueDepthMax: 0,
  queuedCommands: 0,
  queueRejections: 0,
  blockedCommands: 0,
  unicastResponses: 0,
  discardedResponses: 0,
  cleanedStaleRequests: 0,
};

// ─── Command Queue & Response Routing Infrastructure ────────────────────────

// Track which client sent each request (for unicast response routing)
const requestToClient = new Map<string, { ws: ServerWebSocket<any>; timestamp: number }>();

// Track client roles per channel
const pluginClients = new Set<ServerWebSocket<any>>();
const agentClients = new Set<ServerWebSocket<any>>();

interface AgentMeta {
  id: string;
  name: string;
  rawName?: string;
  version?: string;
  pid?: number;
  sessionId: string;
  connectedAt: number;
  lastCommand?: string;
  lastActiveAt?: number;
}

function getChannelAgents(channelName: string): AgentMeta[] {
  const clients = channels.get(channelName);
  if (!clients) return [];
  const agents: AgentMeta[] = [];
  for (const client of clients) {
    if (!agentClients.has(client)) continue;
    const meta: AgentMeta = client.data?.agent || {
      id: "generic",
      name: "MCP Agent",
      sessionId: client.data?.sessionId || client.data?.clientId || "unknown",
      connectedAt: client.data?.connectedAt || Date.now(),
    };
    agents.push(meta);
  }
  return agents;
}

function getChannelPluginCount(channelName: string): number {
  const clients = channels.get(channelName);
  if (!clients) return 0;
  let count = 0;
  for (const client of clients) {
    if (pluginClients.has(client)) count++;
  }
  return count;
}

function getChannelDocumentName(channelName: string): string | undefined {
  const clients = channels.get(channelName);
  if (!clients) return undefined;
  for (const client of clients) {
    if (pluginClients.has(client) && typeof client.data?.documentName === "string" && client.data.documentName.trim()) {
      return client.data.documentName.trim();
    }
  }
  return undefined;
}

function getChannelThumbnail(channelName: string): { bytes: Uint8Array; updatedAt: number } | null {
  const clients = channels.get(channelName);
  if (!clients) return null;
  for (const client of clients) {
    if (pluginClients.has(client) && client.data?.thumbnailBytes) {
      return {
        bytes: client.data.thumbnailBytes as Uint8Array,
        updatedAt: Number(client.data.thumbnailUpdatedAt) || Date.now(),
      };
    }
  }
  return null;
}

function getChannelTokenStats(channelName: string): Record<string, any> | null {
  const clients = channels.get(channelName);
  if (!clients) return null;
  for (const client of clients) {
    if (pluginClients.has(client) && client.data?.tokenStats) {
      return client.data.tokenStats as Record<string, any>;
    }
  }
  return null;
}

function getChannelEditorType(channelName: string): string | undefined {
  const clients = channels.get(channelName);
  if (!clients) return undefined;
  for (const client of clients) {
    if (pluginClients.has(client) && typeof client.data?.editorType === "string" && client.data.editorType) {
      return client.data.editorType;
    }
  }
  return undefined;
}

function requestChannelThumbnailIfNeeded(channelName: string): void {
  const clients = channels.get(channelName);
  if (!clients) return;
  const now = Date.now();
  for (const client of clients) {
    if (!pluginClients.has(client) || client.data?.thumbnailBytes) continue;
    const lastRequested = Number(client.data?.thumbnailRequestedAt) || 0;
    if (now - lastRequested < 15_000) continue;
    client.data.thumbnailRequestedAt = now;
    try {
      client.send(JSON.stringify({ type: "request_thumbnail", channel: channelName }));
    } catch {
      // Ignore send errors on closing sockets
    }
  }
}

function broadcastChannelPresence(channelName: string): void {
  const clients = channels.get(channelName);
  if (!clients) return;
  const agents = getChannelAgents(channelName);
  const payload = JSON.stringify({
    type: "channel_presence",
    channel: channelName,
    agentCount: agents.length,
    agents,
  });
  for (const client of clients) {
    if (pluginClients.has(client) && client.readyState === WebSocket.OPEN) {
      try {
        client.send(payload);
        stats.messagesSent++;
      } catch (error) {
        logger.error(`Failed to send channel_presence to plugin:`, error);
        stats.errors++;
      }
    }
  }
}

// Session deduplication: MCP agents send a stable sessionId in join messages.
// When the same session reconnects (e.g., after context compaction), the old
// connection is closed to prevent stale connections polluting routing.
const sessionToClient = new Map<string, ServerWebSocket<any>>();

// Creation commands that ALWAYS require parentId (prevents implicit page-context dependency)
const CREATION_COMMANDS = new Set([
  "create_rectangle", "create_frame", "create_text", "create_ellipse",
  "create_polygon", "create_star", "create_vector", "create_line",
  "create_component_instance", "create_component_set", "set_svg",
  "clone_node", "create_component_from_node",
  // Batch creation commands
  "batch_create_tree", "batch_clone_and_place",
  // FigJam creation commands
  "create_section", "create_sticky", "create_shape_with_text", "create_connector",
]);

// Stateful commands blocked unconditionally (use parentId-based targeting instead)
const BLOCKED_COMMANDS = new Set(["set_current_page"]);

// Per-channel command queue
interface QueuedCommand {
  data: any;
  senderWs: ServerWebSocket<any>;
  requestId: string;
  enqueuedAt: number;
}

interface ChannelQueueState {
  queue: QueuedCommand[];
  isProcessing: boolean;
  currentCommandTimeout?: ReturnType<typeof setTimeout>;
  currentRequestId?: string;
}

// Per-command timeout: safety net if plugin hangs or disconnects
const COMMAND_TIMEOUT_MS = 120_000; // 2 minutes

const channelQueues = new Map<string, ChannelQueueState>();
const MAX_QUEUE_SIZE = 100;

// ─── Client Classification & Command Validation ──────────────────────────

function getPluginClient(channelName: string): ServerWebSocket<any> | null {
  const clients = channels.get(channelName);
  if (!clients) return null;
  for (const client of clients) {
    if (pluginClients.has(client)) return client;
  }
  return null;
}

function validateCommand(data: any, channelName: string): string | null {
  // Stateful commands are ALWAYS blocked regardless of agent count.
  // This prevents page-context conflicts between concurrent callers (sub-agents
  // sharing one MCP, team agents with separate MCPs, or any future multi-client scenario).
  const command = data.message?.command;
  const params = data.message?.params;

  if (BLOCKED_COMMANDS.has(command)) {
    return `"${command}" is a stateful command and is not allowed through the relay server. ` +
      `Instead, use the parentId parameter on creation commands to target a specific page or frame. ` +
      `Call get_pages to discover page node IDs, then pass the desired page ID as parentId.`;
  }

  if (CREATION_COMMANDS.has(command) && !params?.parentId) {
    return `"${command}" requires a parentId parameter. ` +
      `Pass the target page or frame node ID as parentId to specify where the element should be created. ` +
      `Call get_pages to discover available page IDs.`;
  }

  if (command === "batch_execute" && Array.isArray(params?.steps)) {
    for (let i = 0; i < params.steps.length; i++) {
      const step = params.steps[i];
      const stepCmd = step?.command;
      if (!stepCmd || typeof stepCmd !== "string") {
        return `batch_execute step ${i} is missing a valid command string.`;
      }
      if (BLOCKED_COMMANDS.has(stepCmd)) {
        return `batch_execute step ${i} uses blocked stateful command "${stepCmd}". Use parentId targeting instead.`;
      }
      if (stepCmd === "batch_execute") {
        return `batch_execute step ${i} cannot invoke nested "batch_execute". Flatten steps into the outer batch.`;
      }
      if (CREATION_COMMANDS.has(stepCmd) && !step?.params?.parentId) {
        return `batch_execute step ${i} ("${stepCmd}") requires a parentId parameter (or a "$ref:<step>.id" reference to a node created earlier in the batch).`;
      }
    }
  }

  return null; // Valid
}

function classifyClient(ws: ServerWebSocket<any>, data: any, channelName?: string): void {
  // Already classified
  if (pluginClients.has(ws) || agentClients.has(ws)) return;

  // Plugin sends responses (result/error fields) — it never sends commands
  if (data.message?.result !== undefined || data.message?.error !== undefined) {
    pluginClients.add(ws);
    logger.info(`Client ${ws.data?.clientId} classified as Figma plugin`);
    if (channelName) broadcastChannelPresence(channelName);
    return;
  }

  // Agent sends commands (command field in message)
  if (data.message?.command) {
    agentClients.add(ws);
    if (!ws.data.agent) {
      ws.data.agent = {
        id: "generic",
        name: "MCP Agent",
        sessionId: ws.data?.sessionId || ws.data?.clientId || "unknown",
        connectedAt: ws.data?.connectedAt || Date.now(),
      } satisfies AgentMeta;
    }
    logger.info(`Client ${ws.data?.clientId} classified as MCP agent`);
    if (channelName) broadcastChannelPresence(channelName);
    return;
  }
}

// ─── Queue Processing ──────────────────────────────────────────────────────

function ensureQueueState(channelName: string): ChannelQueueState {
  if (!channelQueues.has(channelName)) {
    channelQueues.set(channelName, { queue: [], isProcessing: false });
  }
  return channelQueues.get(channelName)!;
}

function enqueueCommand(data: any, ws: ServerWebSocket<any>, channelName: string): void {
  const requestId = data.message?.id;
  if (!requestId) {
    logger.warn("Command missing message.id, cannot queue");
    return;
  }

  const queueState = ensureQueueState(channelName);

  // Check queue size limit
  if (queueState.queue.length >= MAX_QUEUE_SIZE) {
    ws.send(JSON.stringify({
      type: "broadcast",
      message: {
        id: requestId,
        error: `Command queue is full (${MAX_QUEUE_SIZE} pending commands). Wait for existing commands to complete.`,
      },
      sender: "You",
      channel: channelName,
    }));
    stats.queueRejections++;
    stats.messagesSent++;
    return;
  }

  // Track sender for unicast response routing
  requestToClient.set(requestId, { ws, timestamp: Date.now() });

  if (ws.data?.agent) {
    ws.data.agent.lastCommand = data.message?.command;
    ws.data.agent.lastActiveAt = Date.now();
  }

  queueState.queue.push({
    data,
    senderWs: ws,
    requestId,
    enqueuedAt: Date.now(),
  });
  stats.queuedCommands++;

  // Track max depth
  if (queueState.queue.length > stats.queueDepthMax) {
    stats.queueDepthMax = queueState.queue.length;
  }

  const depth = queueState.queue.length;
  if (depth > 50) {
    logger.warn(`Queue depth warning: ${depth} commands pending in channel ${channelName}`);
  }

  processQueue(channelName);
}

function startCommandTimeout(
  channelName: string,
  queueState: ChannelQueueState,
  requestId: string
): void {
  if (queueState.currentCommandTimeout) {
    clearTimeout(queueState.currentCommandTimeout);
  }
  queueState.currentCommandTimeout = setTimeout(() => {
    // Guard: verify this timeout is still for the current in-flight command.
    // If handleResponseFromPlugin already processed this request, currentRequestId
    // will have been cleared — skip to avoid double-dequeue.
    if (queueState.currentRequestId !== requestId) return;

    logger.warn(`Command ${requestId} timed out after ${COMMAND_TIMEOUT_MS}ms in channel ${channelName}`);
    // Send timeout error to the requesting agent
    const entry = requestToClient.get(requestId);
    if (entry && entry.ws.readyState === WebSocket.OPEN) {
      try {
        entry.ws.send(JSON.stringify({
          type: "broadcast",
          message: { id: requestId, error: "Command timed out waiting for Figma plugin response" },
          sender: "User",
          channel: channelName,
        }));
        stats.messagesSent++;
      } catch (e) {
        logger.error(`Failed to send timeout error:`, e);
      }
    }
    requestToClient.delete(requestId);
    // Unblock queue
    queueState.isProcessing = false;
    queueState.currentCommandTimeout = undefined;
    queueState.currentRequestId = undefined;
    processQueue(channelName);
  }, COMMAND_TIMEOUT_MS);
}

function processQueue(channelName: string): void {
  const queueState = channelQueues.get(channelName);
  if (!queueState || queueState.isProcessing || queueState.queue.length === 0) return;

  queueState.isProcessing = true;
  const item = queueState.queue.shift()!;

  // Forward command to the Figma plugin.
  // If a classified plugin exists, send directly to it. Otherwise, forward to all
  // non-agent clients (bootstrap case: plugin hasn't been classified yet because
  // classification requires seeing a response, which requires receiving a command first).
  // Non-plugin clients (e.g., MCP) will simply ignore the message (no matching pending request).
  const pluginClient = getPluginClient(channelName);
  const senderAgent = item.senderWs.data?.agent;
  const payload = JSON.stringify({
    type: "broadcast",
    message: item.data.message,
    sender: "User",
    channel: channelName,
    ...(senderAgent
      ? {
          agent: {
            id: senderAgent.id,
            name: senderAgent.name,
            sessionId: senderAgent.sessionId,
          },
        }
      : {}),
  });

  let forwarded = false;
  if (pluginClient && pluginClient.readyState === WebSocket.OPEN) {
    // Classified plugin found — send directly
    try {
      pluginClient.send(payload);
      stats.messagesSent++;
      forwarded = true;
    } catch (error) {
      logger.error(`Failed to forward command to plugin:`, error);
      stats.errors++;
    }
  } else {
    // No classified plugin — forward to all non-agent clients (bootstrap fallback)
    const clients = channels.get(channelName);
    if (clients) {
      for (const client of clients) {
        if (!agentClients.has(client) && client.readyState === WebSocket.OPEN) {
          try {
            client.send(payload);
            stats.messagesSent++;
            forwarded = true;
          } catch (error) {
            logger.error(`Failed to forward command to non-agent client:`, error);
          }
        }
      }
    }
  }

  if (!forwarded) {
    // No plugin connected — reject the command
    logger.warn(`No plugin client in channel ${channelName}, rejecting queued command`);
    if (item.senderWs.readyState === WebSocket.OPEN) {
      item.senderWs.send(JSON.stringify({
        type: "broadcast",
        message: { id: item.requestId, error: "No Figma plugin connected to this channel" },
        sender: "You",
        channel: channelName,
      }));
      stats.messagesSent++;
    }
    requestToClient.delete(item.requestId);
    queueState.isProcessing = false;
    // Use setTimeout to avoid stack overflow when draining large queues without a plugin
    setTimeout(() => processQueue(channelName), 0);
    return;
  }

  // Track current command for timeout/disconnect handling
  queueState.currentRequestId = item.requestId;

  // Start per-command timeout (safety net if plugin hangs)
  startCommandTimeout(channelName, queueState, item.requestId);

  // Echo back to sender (for command echo filtering in websocket.ts)
  if (item.senderWs.readyState === WebSocket.OPEN) {
    try {
      item.senderWs.send(JSON.stringify({
        type: "broadcast",
        message: item.data.message,
        sender: "You",
        channel: channelName,
      }));
      stats.messagesSent++;
    } catch (error) {
      logger.error(`Failed to send command echo to sender:`, error);
    }
  }

  // Send queue position updates to all waiting agents
  queueState.queue.forEach((waiting, index) => {
    if (waiting.senderWs.readyState === WebSocket.OPEN) {
      try {
        waiting.senderWs.send(JSON.stringify({
          type: "queue_position",
          id: waiting.requestId,
          position: index + 1,
          queueSize: queueState.queue.length,
          message: {
            data: {
              status: "queued",
              progress: 0,
              message: `Queued at position ${index + 1} of ${queueState.queue.length}`,
            },
          },
        }));
        stats.messagesSent++;
      } catch (error) {
        logger.error(`Failed to send queue position update:`, error);
      }
    }
  });
}

function handleResponseFromPlugin(data: any, channelName: string): void {
  const responseId = data.message?.id;
  const entry = responseId ? requestToClient.get(responseId) : null;

  if (entry && entry.ws.readyState === WebSocket.OPEN) {
    // Unicast: send ONLY to the requesting agent
    try {
      entry.ws.send(JSON.stringify({
        type: "broadcast",
        message: data.message,
        sender: "User",
        channel: channelName,
      }));
      stats.unicastResponses++;
      stats.messagesSent++;
    } catch (error) {
      logger.error(`Failed to unicast response:`, error);
      stats.errors++;
    }
    requestToClient.delete(responseId);
  } else {
    // Sender disconnected or untracked response — discard to avoid confusing other agents
    if (responseId) {
      logger.info(`Discarding orphaned response for request ${responseId} (sender disconnected)`);
      requestToClient.delete(responseId);
    } else {
      logger.info(`Discarding untracked response (no request ID)`);
    }
    stats.discardedResponses++;
  }

  // Only unblock queue if this response matches the in-flight command.
  // Guards against stale responses (e.g., timeout already fired and dequeued next)
  // which would otherwise double-dequeue and break FIFO invariant.
  const queueState = channelQueues.get(channelName);
  if (queueState && responseId && responseId === queueState.currentRequestId) {
    if (queueState.currentCommandTimeout) {
      clearTimeout(queueState.currentCommandTimeout);
      queueState.currentCommandTimeout = undefined;
    }
    queueState.currentRequestId = undefined;
    queueState.isProcessing = false;
    processQueue(channelName);
  }
}

// ─── Cleanup ───────────────────────────────────────────────────────────────

function cleanupClient(ws: ServerWebSocket<any>, clientChannels: string[] = []): void {
  const isPlugin = pluginClients.has(ws);

  // If the disconnecting client is the plugin, flush the in-flight command
  // Scoped to channels this plugin was actually in (prevents aborting other channels)
  if (isPlugin) {
    const channelsToCheck = clientChannels.length > 0
      ? clientChannels
      : Array.from(channelQueues.keys()); // Fallback: check all (shouldn't happen)

    for (const channelName of channelsToCheck) {
      const queueState = channelQueues.get(channelName);
      if (!queueState) continue;

      if (queueState.isProcessing && queueState.currentRequestId) {
        const requestId = queueState.currentRequestId;
        logger.warn(`Plugin disconnected while command ${requestId} was in-flight on channel ${channelName}`);

        // Clear the command timeout
        if (queueState.currentCommandTimeout) {
          clearTimeout(queueState.currentCommandTimeout);
          queueState.currentCommandTimeout = undefined;
        }

        // Send error to the requesting agent
        const entry = requestToClient.get(requestId);
        if (entry && entry.ws.readyState === WebSocket.OPEN) {
          try {
            entry.ws.send(JSON.stringify({
              type: "broadcast",
              message: { id: requestId, error: "Figma plugin disconnected while processing command" },
              sender: "User",
              channel: channelName,
            }));
            stats.messagesSent++;
          } catch (e) {
            logger.error(`Failed to send plugin disconnect error:`, e);
          }
        }
        requestToClient.delete(requestId);

        // Unblock queue and drain remaining items (they'll fail with "No plugin connected")
        // Use setTimeout to avoid stack overflow when draining large queues
        queueState.isProcessing = false;
        queueState.currentRequestId = undefined;
        setTimeout(() => processQueue(channelName), 0);
      }
    }
  }

  // Clean up requestToClient entries for this client (agent disconnect case)
  if (!isPlugin) {
    for (const [requestId, entry] of requestToClient.entries()) {
      if (entry.ws === ws) {
        requestToClient.delete(requestId);
      }
    }
  }

  // Clean up queued commands from this client
  for (const [channelName, queueState] of channelQueues.entries()) {
    const before = queueState.queue.length;
    queueState.queue = queueState.queue.filter(item => {
      if (item.senderWs === ws) {
        logger.info(`Removing queued command ${item.requestId} from disconnected client`);
        requestToClient.delete(item.requestId);
        return false;
      }
      return true;
    });
    const removed = before - queueState.queue.length;
    if (removed > 0) {
      logger.info(`Cleaned up ${removed} queued commands from disconnected client in channel ${channelName}`);
    }
  }

  // Remove from role tracking
  agentClients.delete(ws);
  pluginClients.delete(ws);
}

// Periodic stale request cleanup (every 5 minutes)
setInterval(() => {
  const maxAge = 10 * 60 * 1000; // 10 minutes
  const now = Date.now();
  let cleaned = 0;
  for (const [requestId, entry] of requestToClient.entries()) {
    if (now - entry.timestamp > maxAge) {
      requestToClient.delete(requestId);
      cleaned++;
    }
  }
  if (cleaned > 0) {
    stats.cleanedStaleRequests += cleaned;
    logger.warn(`Cleaned up ${cleaned} stale request entries (age > 10 min)`);
  }
}, 5 * 60 * 1000);

// ─── CLI / Environment Configuration ───────────────────────────────────────

const cliArgs = process.argv.slice(2);
const portArg = cliArgs.find((arg) => arg.startsWith("--port="));
const idleTimeoutArg = cliArgs.find((arg) => arg.startsWith("--idle-timeout="));
const parsedPort = portArg ? parseInt(portArg.split("=")[1], 10) : parseInt(process.env.PORT || "3055", 10);
const serverPort = Number.isFinite(parsedPort) && parsedPort > 0 ? parsedPort : 3055;
const parsedIdleMs = idleTimeoutArg
  ? parseInt(idleTimeoutArg.split("=")[1], 10)
  : parseInt(process.env.RELAY_IDLE_TIMEOUT_MS || "0", 10);
const idleTimeoutMs = Number.isFinite(parsedIdleMs) && parsedIdleMs > 0 ? parsedIdleMs : 0;

let lastActivityAt = Date.now();
function touchActivity() {
  lastActivityAt = Date.now();
}

// ─── Connection Handling ───────────────────────────────────────────────────

function handleConnection(ws: ServerWebSocket<any>) {
  touchActivity();
  stats.totalConnections++;
  stats.activeConnections++;

  const clientId = `client_${Date.now()}_${Math.random().toString(36).substring(2, 9)}`;
  ws.data = { clientId, connectedAt: Date.now() };

  logger.info(`New client connected: ${clientId}`);

  try {
    ws.send(JSON.stringify({
      type: "system",
      message: "Please join a channel to start communicating with Figma",
    }));
  } catch (error) {
    logger.error(`Failed to send welcome message to client ${clientId}:`, error);
    stats.errors++;
  }
}

// ─── Server ────────────────────────────────────────────────────────────────

const server = Bun.serve({
  port: serverPort,
  // uncomment this to allow connections in windows wsl
  // hostname: "0.0.0.0",
  fetch(req: Request, server: Server) {
    const url = new URL(req.url);

    logger.debug(`Received ${req.method} request to ${url.pathname}`);

    // Handle CORS preflight
    if (req.method === "OPTIONS") {
      return new Response(null, {
        headers: {
          "Access-Control-Allow-Origin": "*",
          "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
          "Access-Control-Allow-Headers": "Content-Type, Authorization",
        },
      });
    }

    // Handle clean shutdown endpoint (loopback only)
    if (url.pathname === "/shutdown" && req.method === "POST") {
      const hostHeader = (url.hostname || "").toLowerCase();
      const isLoopback = hostHeader === "localhost" || hostHeader === "127.0.0.1" || hostHeader === "::1" || hostHeader === "[::1]";
      if (!isLoopback) {
        return new Response(JSON.stringify({ error: "Shutdown endpoint is only allowed from localhost" }), {
          status: 403,
          headers: {
            "Content-Type": "application/json",
            "Access-Control-Allow-Origin": "*",
          },
        });
      }
      logger.info("Received /shutdown request — stopping relay server cleanly");
      setTimeout(() => {
        server.stop(true);
        process.exit(0);
      }, 50);
      return new Response(JSON.stringify({ status: "shutting_down" }), {
        status: 200,
        headers: {
          "Content-Type": "application/json",
          "Access-Control-Allow-Origin": "*",
        },
      });
    }

    // Serve cached Figma file thumbnail for the browser status dashboard
    if (url.pathname.startsWith("/thumbnail/") && req.method === "GET") {
      const encodedChannel = url.pathname.slice("/thumbnail/".length);
      let channelName = "";
      try {
        channelName = decodeURIComponent(encodedChannel);
      } catch {
        return new Response("Invalid channel name", { status: 400 });
      }
      const thumb = channelName ? getChannelThumbnail(channelName) : null;
      if (!thumb) {
        return new Response("Thumbnail not found", { status: 404 });
      }
      const isJpeg =
        thumb.bytes.length >= 2 && thumb.bytes[0] === 0xff && thumb.bytes[1] === 0xd8;
      return new Response(thumb.bytes, {
        status: 200,
        headers: {
          "Content-Type": isJpeg ? "image/jpeg" : "image/png",
          "Cache-Control": "public, max-age=60",
          "Access-Control-Allow-Origin": "*",
        },
      });
    }

    // Handle status endpoint (HTML dashboard for browsers, minimal JSON for API/CLI callers)
    if (url.pathname === "/status" || (url.pathname === "/" && wantsHtml(req, url))) {
      if (wantsHtml(req, url)) {
        return new Response(renderStatusPage(server.port ?? serverPort), {
          headers: {
            "Content-Type": "text/html; charset=utf-8",
            "Cache-Control": "no-store",
          },
        });
      }
      const includeUiMeta = url.searchParams.get("ui") === "1";
      const allChannelNames = new Set<string>([
        ...channels.keys(),
        ...channelQueues.keys(),
      ]);
      return new Response(JSON.stringify({
        status: "running",
        version: CURRENT_VERSION,
        pid: process.pid,
        port: server.port,
        idleTimeoutMs,
        uptime: process.uptime(),
        stats,
        queue: {
          channels: Array.from(allChannelNames).map((name) => {
            const state = channelQueues.get(name);
            const agents = getChannelAgents(name);
            const docName = getChannelDocumentName(name);
            const thumb = includeUiMeta ? getChannelThumbnail(name) : null;
            const tokenStats = includeUiMeta ? getChannelTokenStats(name) : null;
            const editorType = includeUiMeta ? getChannelEditorType(name) : undefined;
            if (includeUiMeta && !thumb) {
              requestChannelThumbnailIfNeeded(name);
            }
            return {
              channel: name,
              ...(docName ? { documentName: docName } : {}),
              queueDepth: state ? state.queue.length : 0,
              isProcessing: state ? state.isProcessing : false,
              pluginCount: getChannelPluginCount(name),
              agentCount: agents.length,
              agents,
              ...(includeUiMeta
                ? {
                    hasThumbnail: Boolean(thumb),
                    ...(thumb ? { thumbnailUpdatedAt: thumb.updatedAt } : {}),
                    ...(editorType ? { editorType } : {}),
                    ...(tokenStats ? { tokenStats } : {}),
                  }
                : {}),
            };
          }),
          pendingRequests: requestToClient.size,
          agentCount: agentClients.size,
          pluginCount: pluginClients.size,
        },
        ...(includeUiMeta ? { update: updateInfo } : {}),
      }), {
        headers: {
          "Content-Type": "application/json",
          "Access-Control-Allow-Origin": "*"
        }
      });
    }

    // Handle WebSocket upgrade
    try {
      const success = server.upgrade(req, {
        headers: {
          "Access-Control-Allow-Origin": "*",
        },
      });

      if (success) {
        return; // Upgraded to WebSocket
      }
    } catch (error) {
      logger.error("Failed to upgrade WebSocket connection:", error);
      stats.errors++;
      return new Response("Failed to upgrade to WebSocket", { status: 500 });
    }

    return new Response("Claude to Figma WebSocket server running. Try connecting with a WebSocket client.", {
      headers: {
        "Content-Type": "text/plain",
        "Access-Control-Allow-Origin": "*",
      },
    });
  },
  websocket: {
    open: handleConnection,
    message(ws: ServerWebSocket<any>, message: string | Buffer) {
      touchActivity();
      try {
        stats.messagesReceived++;
        const clientId = ws.data?.clientId || "unknown";

        logger.debug(`Received message from client ${clientId}:`, typeof message === 'string' ? message : '<binary>');
        const data = JSON.parse(message as string);

        // ─── Plugin Metadata (thumbnail / updated document name) ─────
        if (data.type === "plugin_meta") {
          if (!pluginClients.has(ws)) {
            return;
          }
          if (typeof data.documentName === "string" && data.documentName.trim()) {
            ws.data.documentName = data.documentName.trim();
          }
          if (typeof data.editorType === "string" && data.editorType.trim()) {
            ws.data.editorType = data.editorType.trim().toLowerCase().slice(0, 24);
          }
          if (data.tokenStats && typeof data.tokenStats === "object") {
            const raw = data.tokenStats;
            const toNum = (v: unknown) => {
              const n = Number(v);
              return Number.isFinite(n) && n >= 0 ? Math.floor(n) : 0;
            };
            const topCommands = Array.isArray(raw.topCommands)
              ? raw.topCommands.slice(0, 15).map((item: any) => ({
                  name: String(item?.name || "unknown").slice(0, 80),
                  count: toNum(item?.count),
                  inTokens: toNum(item?.inTokens),
                  outTokens: toNum(item?.outTokens),
                  totalTokens: toNum(item?.totalTokens),
                  avgMs: toNum(item?.avgMs),
                  images: toNum(item?.images),
                }))
              : [];
            const agents = Array.isArray(raw.agents)
              ? raw.agents.slice(0, 15).map((item: any) => ({
                  id: String(item?.id || "generic").slice(0, 40),
                  name: String(item?.name || "MCP Agent").slice(0, 60),
                  count: toNum(item?.count),
                  inTokens: toNum(item?.inTokens),
                  outTokens: toNum(item?.outTokens),
                  totalTokens: toNum(item?.totalTokens),
                  avgMs: toNum(item?.avgMs),
                  images: toNum(item?.images),
                }))
              : [];
            ws.data.tokenStats = {
              commandCount: toNum(raw.commandCount),
              totalInTokens: toNum(raw.totalInTokens),
              totalOutTokens: toNum(raw.totalOutTokens),
              totalImages: toNum(raw.totalImages),
              lastCommandLabel:
                typeof raw.lastCommandLabel === "string"
                  ? raw.lastCommandLabel.slice(0, 120)
                  : null,
              topCommands,
              agents,
            };
          }
          if (
            typeof data.thumbnailBase64 === "string" &&
            data.thumbnailBase64.length > 0 &&
            data.thumbnailBase64.length <= 700_000
          ) {
            try {
              const decoded = Buffer.from(data.thumbnailBase64, "base64");
              if (decoded.length > 0 && decoded.length <= 524_288) {
                ws.data.thumbnailBytes = new Uint8Array(decoded);
                ws.data.thumbnailUpdatedAt = Date.now();
                logger.debug(`Cached thumbnail (${decoded.length} bytes) for plugin ${clientId}`);
              }
            } catch (err) {
              logger.warn(`Failed to decode thumbnail from plugin ${clientId}:`, err);
            }
          }
          return;
        }

        // ─── Join ──────────────────────────────────────────────────────
        if (data.type === "join") {
          const channelName = data.channel;
          if (!channelName || typeof channelName !== "string") {
            logger.warn(`Client ${clientId} attempted to join without a valid channel name`);
            ws.send(JSON.stringify({
              type: "error",
              message: "Channel name is required"
            }));
            stats.messagesSent++;
            return;
          }

          // Session deduplication: if this client sends a sessionId (MCP agents do),
          // close the previous connection with the same sessionId to prevent stale
          // connections from polluting routing when an agent reconnects (e.g., after compaction).
          const sessionId = data.sessionId;
          if (sessionId && typeof sessionId === "string") {
            const oldWs = sessionToClient.get(sessionId);
            if (oldWs && oldWs !== ws) {
              logger.info(`Session ${sessionId} reconnected (client ${clientId}). Closing stale connection.`);
              // Clean up the old connection's state before closing
              const oldChannels: string[] = [];
              channels.forEach((clients, ch) => {
                if (clients.has(oldWs)) oldChannels.push(ch);
              });
              channels.forEach((clients) => clients.delete(oldWs));
              cleanupClient(oldWs, oldChannels);
              try { oldWs.close(1000, "Replaced by reconnecting session"); } catch {}
              stats.activeConnections--;
            }
            sessionToClient.set(sessionId, ws);
            ws.data.sessionId = sessionId;
          }

          // Remove this client from any previous channel it belonged to
          // (prevents ghost channels when switching files or after regenerating a channel)
          for (const [prevChannel, prevClients] of Array.from(channels.entries())) {
            if (prevChannel === channelName || !prevClients.has(ws)) continue;
            prevClients.delete(ws);
            if (prevClients.size === 0) {
              channels.delete(prevChannel);
              channelQueues.delete(prevChannel);
              logger.debug(`Cleaned up empty previous channel: ${prevChannel}`);
            } else {
              broadcastChannelPresence(prevChannel);
            }
          }

          // Create channel if it doesn't exist
          if (!channels.has(channelName)) {
            logger.info(`Creating new channel: ${channelName}`);
            channels.set(channelName, new Set());
          }

          // Add client to channel
          const channelClients = channels.get(channelName)!;
          channelClients.add(ws);
          ws.data.connectedAt = ws.data.connectedAt || Date.now();
          if (data.role === "plugin") {
            pluginClients.add(ws);
            if (typeof data.documentName === "string" && data.documentName.trim()) {
              ws.data.documentName = data.documentName.trim();
            }
            if (typeof data.editorType === "string" && data.editorType.trim()) {
              ws.data.editorType = data.editorType.trim().toLowerCase().slice(0, 24);
            }
            logger.info(`Client ${clientId} classified as Figma plugin${ws.data.documentName ? ` (${ws.data.documentName})` : ""} on join`);
          } else if (data.role === "agent" || data.agent) {
            agentClients.add(ws);
            ws.data.agent = {
              id: data.agent?.id || "generic",
              name: data.agent?.name || "MCP Agent",
              rawName: data.agent?.rawName,
              version: data.agent?.version,
              pid: data.agent?.pid,
              sessionId: ws.data.sessionId || clientId,
              connectedAt: ws.data.connectedAt,
            } satisfies AgentMeta;
            logger.info(`Client ${clientId} classified as MCP agent (${ws.data.agent.name}) on join`);
          }
          logger.info(`Client ${clientId} joined channel: ${channelName}`);

          // Notify client they joined successfully
          try {
            ws.send(JSON.stringify({
              type: "system",
              message: `Joined channel: ${channelName}`,
              channel: channelName
            }));
            stats.messagesSent++;

            ws.send(JSON.stringify({
              type: "system",
              version: CURRENT_VERSION,
              message: {
                id: data.id,
                result: "Connected to channel: " + channelName,
              },
              channel: channelName
            }));
            stats.messagesSent++;

            logger.debug(`Connection confirmation sent to client ${clientId} for channel ${channelName}`);
          } catch (error) {
            logger.error(`Failed to send join confirmation to client ${clientId}:`, error);
            stats.errors++;
          }

          // Push updated agent roster to any connected plugins in this channel
          broadcastChannelPresence(channelName);

          // Notify newly joined plugin if a newer GitHub release is available
          if (data.role === "plugin" && updateInfo.hasUpdate && ws.readyState === WebSocket.OPEN) {
            try {
              ws.send(JSON.stringify(buildUpdatePayload()));
            } catch {}
          }

          // Notify other clients in channel
          try {
            let notificationCount = 0;
            channelClients.forEach((client) => {
              if (client !== ws && client.readyState === WebSocket.OPEN) {
                client.send(JSON.stringify({
                  type: "system",
                  message: "A new client has joined the channel",
                  channel: channelName
                }));
                stats.messagesSent++;
                notificationCount++;
              }
            });
            if (notificationCount > 0) {
              logger.debug(`Notified ${notificationCount} other clients in channel ${channelName}`);
            }
          } catch (error) {
            logger.error(`Error notifying channel about new client:`, error);
            stats.errors++;
          }

          return;
        }

        // ─── Identify (late MCP handshake update) ──────────────────────
        if (data.type === "identify") {
          agentClients.add(ws);
          ws.data.connectedAt = ws.data.connectedAt || Date.now();
          ws.data.agent = {
            id: data.agent?.id || "generic",
            name: data.agent?.name || "MCP Agent",
            rawName: data.agent?.rawName,
            version: data.agent?.version,
            pid: data.agent?.pid,
            sessionId: ws.data.sessionId || data.sessionId || clientId,
            connectedAt: ws.data.connectedAt,
            lastCommand: ws.data.agent?.lastCommand,
            lastActiveAt: ws.data.agent?.lastActiveAt,
          } satisfies AgentMeta;
          logger.info(`Client ${clientId} identified as ${ws.data.agent.name}`);
          if (data.channel && typeof data.channel === "string") {
            broadcastChannelPresence(data.channel);
          } else {
            channels.forEach((clients, ch) => {
              if (clients.has(ws)) broadcastChannelPresence(ch);
            });
          }
          return;
        }

        // ─── Regular Messages (Commands & Responses) ───────────────────
        if (data.type === "message") {
          const channelName = data.channel;
          if (!channelName || typeof channelName !== "string") {
            logger.warn(`Client ${clientId} sent message without a valid channel name`);
            ws.send(JSON.stringify({
              type: "error",
              message: "Channel name is required"
            }));
            stats.messagesSent++;
            return;
          }

          const channelClients = channels.get(channelName);
          if (!channelClients || !channelClients.has(ws)) {
            logger.warn(`Client ${clientId} attempted to send to channel ${channelName} without joining first`);
            ws.send(JSON.stringify({
              type: "error",
              message: "You must join the channel first"
            }));
            stats.messagesSent++;
            return;
          }

          // Classify client on first message
          classifyClient(ws, data, channelName);

          // Check if this is a command from an agent (has command field)
          const isCommand = !!data.message?.command;

          // Check if this is a response from the plugin (has result or error)
          const isResponse = data.message?.result !== undefined || data.message?.error !== undefined;

          if (isResponse) {
            // Response from Figma plugin → route via unicast
            handleResponseFromPlugin(data, channelName);
            return;
          }

          if (isCommand) {
            // Command from an agent → validate & queue

            // Command validation (parentId required, stateful commands blocked)
            const validationError = validateCommand(data, channelName);
            if (validationError) {
              ws.send(JSON.stringify({
                type: "broadcast",
                message: { id: data.message.id, error: validationError },
                sender: "You",
                channel: channelName,
              }));
              stats.blockedCommands++;
              stats.messagesSent++;
              return;
            }

            // Enqueue the command
            enqueueCommand(data, ws, channelName);
            return;
          }

          // Fallback: non-command, non-response messages (e.g., ping) → broadcast
          try {
            let broadcastCount = 0;
            channelClients.forEach((client) => {
              if (client.readyState === WebSocket.OPEN) {
                client.send(JSON.stringify({
                  type: "broadcast",
                  message: data.message,
                  sender: client === ws ? "You" : "User",
                  channel: channelName
                }));
                stats.messagesSent++;
                broadcastCount++;
              }
            });
            logger.debug(`Broadcasted non-command message to ${broadcastCount} clients in channel ${channelName}`);
          } catch (error) {
            logger.error(`Error broadcasting message to channel ${channelName}:`, error);
            stats.errors++;
          }
        }

        // ─── Progress Updates ──────────────────────────────────────────
        if (data.type === "progress_update") {
          const channelName = data.channel;
          if (!channelName || typeof channelName !== "string") {
            logger.warn(`Client ${clientId} sent progress update without a valid channel name`);
            return;
          }

          const channelClients = channels.get(channelName);
          if (!channelClients) {
            logger.warn(`Progress update for non-existent channel: ${channelName}`);
            return;
          }

          logger.debug(`Progress update for command ${data.id} in channel ${channelName}: ${data.message?.data?.status || 'unknown'} - ${data.message?.data?.progress || 0}%`);

          // Route progress update to the requesting agent (unicast) if tracked
          const requestId = data.id;

          // Reset relay-side command timeout while plugin reports active progress
          const queueState = channelQueues.get(channelName);
          if (
            queueState &&
            queueState.isProcessing &&
            queueState.currentRequestId &&
            (!requestId || requestId === queueState.currentRequestId)
          ) {
            startCommandTimeout(channelName, queueState, queueState.currentRequestId);
          }

          const entry = requestId ? requestToClient.get(requestId) : null;

          if (entry && entry.ws.readyState === WebSocket.OPEN) {
            // Unicast progress to the requesting agent only
            try {
              entry.ws.send(JSON.stringify(data));
              stats.messagesSent++;
            } catch (error) {
              logger.error(`Failed to unicast progress update:`, error);
            }
          } else {
            // Fallback: broadcast to all (legacy behavior)
            try {
              channelClients.forEach((client) => {
                if (client.readyState === WebSocket.OPEN) {
                  client.send(JSON.stringify(data));
                  stats.messagesSent++;
                }
              });
            } catch (error) {
              logger.error(`Error broadcasting progress update:`, error);
              stats.errors++;
            }
          }
        }

      } catch (err) {
        stats.errors++;
        logger.error("Error handling message:", err);
        try {
          ws.send(JSON.stringify({
            type: "error",
            message: "Error processing your message: " + (err instanceof Error ? err.message : String(err))
          }));
          stats.messagesSent++;
        } catch (sendError) {
          logger.error("Failed to send error message to client:", sendError);
        }
      }
    },
    close(ws: ServerWebSocket<any>, code: number, reason: string) {
      touchActivity();
      const clientId = ws.data?.clientId || "unknown";
      logger.info(`WebSocket closed for client ${clientId}: Code ${code}, Reason: ${reason || 'No reason provided'}`);

      // Collect channels this client was in BEFORE removal (needed for plugin disconnect scoping)
      const clientChannels: string[] = [];
      channels.forEach((clients, channelName) => {
        if (clients.has(ws)) clientChannels.push(channelName);
      });

      // Remove client from their channel
      channels.forEach((clients, channelName) => {
        if (clients.delete(ws)) {
          logger.debug(`Removed client ${clientId} from channel ${channelName} due to connection close`);

          // Notify other clients in same channel
          try {
            clients.forEach((client) => {
              if (client.readyState === WebSocket.OPEN) {
                client.send(JSON.stringify({
                  type: "system",
                  message: "A client has left the channel",
                  channel: channelName
                }));
                stats.messagesSent++;
              }
            });
          } catch (error) {
            logger.error(`Error notifying channel ${channelName} about client disconnect:`, error);
            stats.errors++;
          }

          // Clean up empty channels
          if (clients.size === 0) {
            channels.delete(channelName);
            channelQueues.delete(channelName);
            logger.debug(`Cleaned up empty channel: ${channelName}`);
          }
        }
      });

      // Clean up queue & routing state for this client
      cleanupClient(ws, clientChannels);

      // Push updated presence to remaining plugins in affected channels
      for (const ch of clientChannels) {
        if (channels.has(ch)) {
          broadcastChannelPresence(ch);
        }
      }

      // Clean up session deduplication entry (only if this ws is the current holder)
      if (ws.data?.sessionId) {
        const currentHolder = sessionToClient.get(ws.data.sessionId);
        if (currentHolder === ws) {
          sessionToClient.delete(ws.data.sessionId);
        }
      }

      stats.activeConnections--;
    },
    drain(ws: ServerWebSocket<any>) {
      const clientId = ws.data?.clientId || "unknown";
      logger.debug(`WebSocket backpressure relieved for client ${clientId}`);
    }
  }
});

logger.info(`Claude to Figma WebSocket server running on port ${server.port}`);
logger.info(`Status endpoint available at http://localhost:${server.port}/status`);
// Non-blocking GitHub release check on startup and every 6 hours
void refreshUpdateInfo();
const updateCheckTimer = setInterval(() => {
  void refreshUpdateInfo();
}, 6 * 60 * 60 * 1000);
if (typeof (updateCheckTimer as any).unref === "function") {
  (updateCheckTimer as any).unref();
}
if (idleTimeoutMs > 0) {
  logger.info(`Idle auto-shutdown enabled: ${Math.round(idleTimeoutMs / 1000)}s`);
  const idleCheckTimer = setInterval(() => {
    if (
      stats.activeConnections === 0 &&
      pluginClients.size === 0 &&
      agentClients.size === 0 &&
      Date.now() - lastActivityAt >= idleTimeoutMs
    ) {
      logger.info(`No active connections for ${Math.round(idleTimeoutMs / 1000)}s — shutting down relay cleanly`);
      server.stop(true);
      process.exit(0);
    }
  }, 30_000);
  if (typeof (idleCheckTimer as any).unref === "function") {
    (idleCheckTimer as any).unref();
  }
}

// Print server stats every 5 minutes
setInterval(() => {
  logger.info("Server stats:", {
    channels: channels.size,
    ...stats,
    queueState: Array.from(channelQueues.entries()).map(([name, state]) => ({
      channel: name,
      depth: state.queue.length,
      processing: state.isProcessing,
    })),
  });
}, 5 * 60 * 1000);
