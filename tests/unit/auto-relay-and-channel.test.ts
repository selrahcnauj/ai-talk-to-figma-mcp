import { EventEmitter } from "events";

const mockSockets: MockWebSocket[] = [];
class MockWebSocket extends EventEmitter {
  static OPEN = 1;
  static CONNECTING = 0;
  static CLOSING = 2;
  static CLOSED = 3;

  readyState = MockWebSocket.OPEN;
  sent: any[] = [];

  constructor(_url: string) {
    super();
    mockSockets.push(this);
    setTimeout(() => this.emit("open"), 0);
  }

  send(raw: string) {
    const parsed = JSON.parse(raw);
    this.sent.push(parsed);
    if (parsed.message?.command === "join" || parsed.message?.command === "ping") {
      setTimeout(() => {
        this.emit(
          "message",
          JSON.stringify({
            type: "broadcast",
            message: { id: parsed.id, result: { ok: true } },
          })
        );
      }, 0);
    }
  }

  terminate() {
    this.readyState = MockWebSocket.CLOSED;
    this.emit("close", 1006, Buffer.from("terminated"));
  }
}

jest.mock("ws", () => ({
  __esModule: true,
  default: MockWebSocket,
}));

import {
  ensureChannelJoined,
  ensureConnected,
  joinChannel,
  listConnectedChannels,
  getCurrentChannel,
  isChannelJoinedExplicitly,
  sendCommandToFigma,
  __resetConnectionStateForTests,
} from "../../src/talk_to_figma_mcp/utils/websocket";

describe("Auto-Relay & Auto-Join Channel", () => {
  const originalFetch = global.fetch;

  beforeEach(() => {
    mockSockets.length = 0;
    __resetConnectionStateForTests();
  });

  afterEach(() => {
    global.fetch = originalFetch;
    __resetConnectionStateForTests();
  });

  it("throws an actionable error when 0 plugins are connected", async () => {
    global.fetch = jest.fn().mockResolvedValue({
      ok: true,
      json: async () => ({
        status: "running",
        queue: { channels: [] },
      }),
    }) as any;

    await expect(ensureChannelJoined(3055)).rejects.toThrow(
      /No Figma plugin is currently connected/i
    );
    expect(getCurrentChannel()).toBeNull();
  });

  it("auto-joins when exactly 1 plugin channel is active", async () => {
    global.fetch = jest.fn().mockResolvedValue({
      ok: true,
      json: async () => ({
        status: "running",
        queue: {
          channels: [{ channel: "figma-solo", pluginCount: 1, agentCount: 0 }],
        },
      }),
    }) as any;

    const joined = await ensureChannelJoined(3055);
    expect(joined).toBe("figma-solo");
    expect(getCurrentChannel()).toBe("figma-solo");
    expect(isChannelJoinedExplicitly()).toBe(false);
    const activeSocket = mockSockets[mockSockets.length - 1];
    expect(activeSocket.sent.some((m: any) => m.type === "join" && m.channel === "figma-solo")).toBe(true);
  });

  it("throws a disambiguation error listing document names and channels when 2+ plugins are connected", async () => {
    global.fetch = jest.fn().mockResolvedValue({
      ok: true,
      json: async () => ({
        status: "running",
        queue: {
          channels: [
            { channel: "chan-alpha", documentName: "Portfolio Site", pluginCount: 1, agentCount: 0 },
            { channel: "chan-beta", pluginCount: 1, agentCount: 0 },
            { channel: "chan-empty", pluginCount: 0, agentCount: 1 },
          ],
        },
      }),
    }) as any;

    await expect(ensureChannelJoined(3055)).rejects.toThrow(
      /Multiple Figma plugins are connected \("Portfolio Site" \(chan-alpha\), chan-beta\)/i
    );
    expect(getCurrentChannel()).toBeNull();
  });

  it("lists connected plugin channels with documentName and currentChannel", async () => {
    global.fetch = jest.fn().mockResolvedValue({
      ok: true,
      json: async () => ({
        status: "running",
        queue: {
          channels: [
            { channel: "chan-alpha", documentName: "Portfolio Site", pluginCount: 1, agentCount: 2 },
            { channel: "chan-beta", documentName: "Design System", pluginCount: 1, agentCount: 0 },
            { channel: "chan-empty", pluginCount: 0, agentCount: 1 },
          ],
        },
      }),
    }) as any;

    const result = await listConnectedChannels(3055);
    expect(result).toEqual({
      currentChannel: null,
      connectedFiles: [
        { channel: "chan-alpha", documentName: "Portfolio Site", pluginCount: 1, agentCount: 2 },
        { channel: "chan-beta", documentName: "Design System", pluginCount: 1, agentCount: 0 },
      ],
    });
  });

  it("marks channel as explicitly joined when joinChannel is called directly", async () => {
    global.fetch = jest.fn().mockResolvedValue({
      ok: true,
      json: async () => ({
        status: "running",
        queue: { channels: [] },
      }),
    }) as any;

    await ensureConnected(3055);
    await joinChannel("manual-chan");
    expect(getCurrentChannel()).toBe("manual-chan");
    expect(isChannelJoinedExplicitly()).toBe(true);

    const fetchSpy = jest.fn();
    global.fetch = fetchSpy as any;

    const activeSocket = mockSockets[mockSockets.length - 1];
    const cmdPromise = sendCommandToFigma("get_document_info");
    await new Promise((r) => setTimeout(r, 10));
    const lastSent = activeSocket.sent[activeSocket.sent.length - 1];
    expect(lastSent.channel).toBe("manual-chan");
    expect(lastSent.message.command).toBe("get_document_info");
    expect(fetchSpy).not.toHaveBeenCalled();

    activeSocket.emit(
      "message",
      JSON.stringify({
        type: "broadcast",
        message: { id: lastSent.id, result: { name: "Doc" } },
      })
    );
    await expect(cmdPromise).resolves.toEqual({ name: "Doc" });
  });
});
