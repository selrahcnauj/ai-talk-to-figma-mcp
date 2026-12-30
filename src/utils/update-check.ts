export interface UpdateInfo {
  currentVersion: string;
  latestVersion: string | null;
  hasUpdate: boolean;
  releaseUrl: string | null;
  checkedAt: number | null;
}

const DEFAULT_REPO = "selrahcnauj/ai-talk-to-figma-mcp";
const DEFAULT_TIMEOUT_MS = 4000;

function parseSemverParts(version: string): number[] | null {
  const cleaned = String(version || "")
    .trim()
    .replace(/^v/i, "")
    .split("+")[0]
    .split("-")[0];
  if (!cleaned) return null;
  const parts = cleaned.split(".").map((n) => parseInt(n, 10));
  if (parts.length === 0 || parts.some((n) => !Number.isFinite(n) || n < 0)) {
    return null;
  }
  while (parts.length < 3) parts.push(0);
  return parts.slice(0, 3);
}

/**
 * Compare two semver core strings (ignores leading 'v', prerelease, and build metadata).
 * Returns 1 if a > b, -1 if a < b, 0 if equal or unparseable.
 */
export function compareSemver(a: string, b: string): number {
  const pa = parseSemverParts(a);
  const pb = parseSemverParts(b);
  if (!pa || !pb) return 0;
  for (let i = 0; i < 3; i++) {
    if (pa[i] > pb[i]) return 1;
    if (pa[i] < pb[i]) return -1;
  }
  return 0;
}

/**
 * Returns true if `latest` represents a newer version than `current`.
 * Prerelease tags (e.g. v2.0.0-beta.1) are ignored when checking stable updates.
 */
export function isNewerVersion(latest: string, current: string): boolean {
  const rawLatest = String(latest || "").trim();
  if (!rawLatest || /-/.test(rawLatest.replace(/^v/i, "").split("+")[0])) {
    return false;
  }
  return compareSemver(rawLatest, current) > 0;
}

/**
 * Silently check GitHub Releases for a newer version.
 * Never throws; returns hasUpdate=false on errors, rate limits, or when disabled.
 */
export async function checkForGithubUpdate(
  currentVersion: string,
  repo: string = DEFAULT_REPO,
  timeoutMs: number = DEFAULT_TIMEOUT_MS
): Promise<UpdateInfo> {
  if (process.env.FIGMA_MCP_CHECK_UPDATES === "false") {
    return {
      currentVersion,
      latestVersion: null,
      hasUpdate: false,
      releaseUrl: null,
      checkedAt: null,
    };
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(`https://api.github.com/repos/${repo}/releases/latest`, {
      headers: {
        Accept: "application/vnd.github+json",
        "User-Agent": "ai-talk-to-figma-mcp",
      },
      signal: controller.signal,
    });
    if (!res.ok) {
      return {
        currentVersion,
        latestVersion: null,
        hasUpdate: false,
        releaseUrl: null,
        checkedAt: Date.now(),
      };
    }
    const data = (await res.json()) as { tag_name?: string; html_url?: string };
    const latestVersion = typeof data.tag_name === "string" && data.tag_name.trim()
      ? data.tag_name.trim()
      : null;
    const releaseUrl = typeof data.html_url === "string" && data.html_url.trim()
      ? data.html_url.trim()
      : null;
    const hasUpdate = Boolean(latestVersion && isNewerVersion(latestVersion, currentVersion));
    return {
      currentVersion,
      latestVersion,
      hasUpdate,
      releaseUrl: hasUpdate ? releaseUrl : null,
      checkedAt: Date.now(),
    };
  } catch {
    return {
      currentVersion,
      latestVersion: null,
      hasUpdate: false,
      releaseUrl: null,
      checkedAt: Date.now(),
    };
  } finally {
    clearTimeout(timer);
  }
}
