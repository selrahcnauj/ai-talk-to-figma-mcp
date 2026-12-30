import { compareSemver, isNewerVersion, checkForGithubUpdate } from "../../src/utils/update-check";

describe("GitHub update checker", () => {
  const originalEnv = process.env.FIGMA_MCP_CHECK_UPDATES;
  const originalFetch = global.fetch;

  afterEach(() => {
    if (originalEnv === undefined) {
      delete process.env.FIGMA_MCP_CHECK_UPDATES;
    } else {
      process.env.FIGMA_MCP_CHECK_UPDATES = originalEnv;
    }
    global.fetch = originalFetch;
  });

  describe("compareSemver / isNewerVersion", () => {
    it("detects newer major, minor, and patch versions", () => {
      expect(compareSemver("v1.2.0", "1.1.0")).toBe(1);
      expect(isNewerVersion("v1.2.0", "1.1.0")).toBe(true);
      expect(isNewerVersion("v2.0.0", "1.9.9")).toBe(true);
      expect(isNewerVersion("v1.1.1", "1.1.0")).toBe(true);
    });

    it("returns false for equal or older versions", () => {
      expect(isNewerVersion("v1.1.0", "1.1.0")).toBe(false);
      expect(isNewerVersion("1.1.0", "1.1.0")).toBe(false);
      expect(isNewerVersion("v1.0.9", "1.1.0")).toBe(false);
    });

    it("ignores prerelease tags", () => {
      expect(isNewerVersion("v2.0.0-beta.1", "1.1.0")).toBe(false);
    });
  });

  describe("checkForGithubUpdate", () => {
    it("skips network call when FIGMA_MCP_CHECK_UPDATES=false", async () => {
      process.env.FIGMA_MCP_CHECK_UPDATES = "false";
      const fetchSpy = jest.fn();
      global.fetch = fetchSpy as any;

      const info = await checkForGithubUpdate("1.1.0");
      expect(info.hasUpdate).toBe(false);
      expect(info.latestVersion).toBeNull();
      expect(fetchSpy).not.toHaveBeenCalled();
    });

    it("reports update when GitHub returns a newer release", async () => {
      delete process.env.FIGMA_MCP_CHECK_UPDATES;
      global.fetch = jest.fn().mockResolvedValue({
        ok: true,
        json: async () => ({
          tag_name: "v1.2.0",
          html_url: "https://github.com/selrahcnauj/ai-talk-to-figma-mcp/releases/tag/v1.2.0",
        }),
      }) as any;

      const info = await checkForGithubUpdate("1.1.0");
      expect(info.hasUpdate).toBe(true);
      expect(info.latestVersion).toBe("v1.2.0");
      expect(info.releaseUrl).toBe(
        "https://github.com/selrahcnauj/ai-talk-to-figma-mcp/releases/tag/v1.2.0"
      );
    });

    it("silently fails on network error", async () => {
      delete process.env.FIGMA_MCP_CHECK_UPDATES;
      global.fetch = jest.fn().mockRejectedValue(new Error("offline")) as any;

      const info = await checkForGithubUpdate("1.1.0");
      expect(info.hasUpdate).toBe(false);
      expect(info.latestVersion).toBeNull();
    });
  });
});
