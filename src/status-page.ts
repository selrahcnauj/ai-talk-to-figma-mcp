/**
 * Self-contained Figma UI3–styled live status dashboard served at GET /status
 * when requested by a browser (Accept: text/html).
 * Zero external CDN dependencies — loads instantaneously offline.
 */

export function renderStatusPage(port: number): string {
  const safePort = Number.isFinite(port) && port > 0 ? Math.floor(port) : 3055;
  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>Talk to Figma Relay</title>
  <link rel="preconnect" href="https://fonts.googleapis.com" />
  <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin />
  <link href="https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700&display=swap" rel="stylesheet" />
  <style>
    :root {
      --canvas: #1e1e1e;
      --canvas-dot: rgba(255, 255, 255, 0.06);
      --panel: #2c2c2c;
      --panel-elevated: #333333;
      --well: #383838;
      --hover: rgba(255, 255, 255, 0.08);
      --active: rgba(255, 255, 255, 0.12);
      --border: rgba(255, 255, 255, 0.10);
      --border-strong: rgba(255, 255, 255, 0.22);
      --text: #ffffff;
      --text-secondary: rgba(255, 255, 255, 0.70);
      --text-tertiary: rgba(255, 255, 255, 0.45);
      --brand: #0d99ff;
      --brand-hover: #007be5;
      --brand-tint: rgba(13, 153, 255, 0.14);
      --brand-ring: rgba(13, 153, 255, 0.45);
      --component: #9747ff;
      --component-tint: rgba(151, 71, 255, 0.16);
      --ok: #14ae5c;
      --ok-tint: rgba(20, 174, 92, 0.15);
      --warn: #f2994a;
      --warn-tint: rgba(242, 153, 74, 0.16);
      --err: #f24822;
      --err-tint: rgba(242, 72, 34, 0.16);
      --shadow-panel: 0 2px 10px rgba(0, 0, 0, 0.36), 0 0 0 1px var(--border);
      --shadow-dock: 0 6px 20px rgba(0, 0, 0, 0.45), 0 0 0 1px var(--border-strong);
      --shadow-frame: 0 10px 30px rgba(0, 0, 0, 0.32), 0 0 0 1px var(--border);
      --radius-panel: 12px;
      --radius-control: 6px;
      --radius-sm: 4px;
      --mono: ui-monospace, SFMono-Regular, "SF Mono", Menlo, Consolas, "Liberation Mono", monospace;
      --sans: "Inter", -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
    }

    html[data-theme="light"] {
      --canvas: #f5f5f5;
      --canvas-dot: rgba(0, 0, 0, 0.08);
      --panel: #ffffff;
      --panel-elevated: #fafafa;
      --well: #f0f0f0;
      --hover: rgba(0, 0, 0, 0.05);
      --active: rgba(0, 0, 0, 0.09);
      --border: rgba(0, 0, 0, 0.09);
      --border-strong: rgba(0, 0, 0, 0.20);
      --text: #1e1e1e;
      --text-secondary: rgba(0, 0, 0, 0.65);
      --text-tertiary: rgba(0, 0, 0, 0.42);
      --brand-tint: rgba(13, 153, 255, 0.12);
      --component-tint: rgba(151, 71, 255, 0.12);
      --ok-tint: rgba(20, 174, 92, 0.12);
      --warn-tint: rgba(242, 153, 74, 0.14);
      --err-tint: rgba(242, 72, 34, 0.12);
      --shadow-panel: 0 2px 10px rgba(0, 0, 0, 0.08), 0 0 0 1px var(--border);
      --shadow-dock: 0 6px 20px rgba(0, 0, 0, 0.12), 0 0 0 1px var(--border-strong);
      --shadow-frame: 0 6px 24px rgba(0, 0, 0, 0.08), 0 0 0 1px var(--border);
    }

    * { box-sizing: border-box; }

    button, input, select, textarea { font-family: inherit; }

    html, body {
      margin: 0;
      padding: 0;
      height: 100%;
      width: 100%;
      font-family: var(--sans);
      font-size: 11px;
      line-height: 1.4;
      background: var(--canvas);
      color: var(--text);
      -webkit-font-smoothing: antialiased;
    }

    body {
      background-image: radial-gradient(var(--canvas-dot) 1px, transparent 1px);
      background-size: 16px 16px;
      overflow: hidden;
    }

    .tabular { font-variant-numeric: tabular-nums; }
    .mono { font-family: var(--mono); }

    /* ── Figma UI3 Floating 3-Pane Shell ─────────────────────────────── */
    .workspace {
      display: grid;
      grid-template-columns: 256px minmax(0, 1fr) 260px;
      gap: 12px;
      height: 100vh;
      padding: 12px;
      position: relative;
    }

    .panel {
      background: var(--panel);
      border-radius: var(--radius-panel);
      box-shadow: var(--shadow-panel);
      display: flex;
      flex-direction: column;
      min-height: 0;
      overflow: hidden;
    }

    .panel-header {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 8px;
      height: 44px;
      padding: 0 12px;
      border-bottom: 1px solid var(--border);
      flex-shrink: 0;
    }

    .brand {
      display: flex;
      align-items: center;
      gap: 8px;
      min-width: 0;
    }

    .brand-icon {
      width: 22px;
      height: 22px;
      border-radius: 6px;
      background: var(--brand);
      color: #fff;
      display: inline-flex;
      align-items: center;
      justify-content: center;
      flex-shrink: 0;
    }

    .brand-title {
      font-size: 12px;
      font-weight: 600;
      letter-spacing: -0.01em;
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
    }

    .panel-title {
      font-size: 12px;
      font-weight: 600;
      letter-spacing: -0.01em;
    }

    .update-pill {
      display: none;
      align-items: center;
      height: 18px;
      padding: 0 7px;
      border-radius: 999px;
      background: var(--brand-tint);
      color: var(--brand);
      font-size: 10px;
      font-weight: 600;
      text-decoration: none;
      white-space: nowrap;
      flex-shrink: 0;
      transition: background-color 120ms ease;
    }
    .update-pill:hover {
      background: rgba(13, 153, 255, 0.24);
    }

    .panel-scroll {
      flex: 1;
      overflow-y: auto;
      padding: 8px;
    }

    .panel-scroll::-webkit-scrollbar { width: 6px; height: 6px; }
    .panel-scroll::-webkit-scrollbar-thumb {
      background: var(--border-strong);
      border-radius: 999px;
    }

    .section-label {
      display: flex;
      align-items: center;
      justify-content: space-between;
      font-size: 10px;
      font-weight: 600;
      letter-spacing: 0.05em;
      text-transform: uppercase;
      color: var(--text-tertiary);
      padding: 6px 8px 4px;
    }

    /* ── Status Pill ─────────────────────────────────────────────────── */
    .status-pill {
      display: inline-flex;
      align-items: center;
      gap: 5px;
      height: 20px;
      padding: 0 8px;
      border-radius: 999px;
      font-size: 10px;
      font-weight: 600;
      white-space: nowrap;
      flex-shrink: 0;
      background: var(--warn-tint);
      color: var(--warn);
    }
    .status-pill[data-state="running"] { background: var(--ok-tint); color: var(--ok); }
    .status-pill[data-state="stopped"] { background: var(--err-tint); color: var(--err); }
    .status-dot {
      width: 6px;
      height: 6px;
      border-radius: 50%;
      background: currentColor;
    }
    .status-pill[data-state="running"] .status-dot {
      animation: pulse 2s ease-in-out infinite;
    }
    @keyframes pulse {
      0%, 100% { opacity: 1; transform: scale(1); }
      50% { opacity: 0.45; transform: scale(0.8); }
    }

    /* ── Left Layers Tree ────────────────────────────────────────────── */
    .layer-item {
      display: flex;
      align-items: center;
      gap: 7px;
      width: 100%;
      border: 0;
      background: transparent;
      color: var(--text-secondary);
      padding: 6px 8px;
      border-radius: var(--radius-control);
      cursor: pointer;
      text-align: left;
      font-family: inherit;
      font-size: 11px;
      transition: background-color 120ms ease, color 120ms ease;
    }
    .layer-item:hover { background: var(--hover); color: var(--text); }
    .layer-item.is-selected {
      background: var(--brand-tint);
      color: var(--text);
    }
    .layer-item.is-selected .layer-icon { color: var(--brand); }
    .layer-icon {
      width: 14px;
      height: 14px;
      color: var(--text-tertiary);
      display: inline-flex;
      align-items: center;
      justify-content: center;
      flex-shrink: 0;
    }
    .layer-text {
      flex: 1;
      min-width: 0;
      display: flex;
      flex-direction: column;
    }
    .layer-name {
      font-weight: 500;
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
    }
    .layer-sub {
      font-size: 10px;
      font-family: var(--mono);
      color: var(--text-tertiary);
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
    }
    .layer-badge {
      font-size: 10px;
      font-weight: 600;
      padding: 1px 6px;
      border-radius: 999px;
      background: var(--well);
      color: var(--text-secondary);
      flex-shrink: 0;
    }
    .layer-item.is-selected .layer-badge {
      background: var(--brand);
      color: #fff;
    }

    /* ── Center Canvas & Artboard Frame ──────────────────────────────── */
    .canvas-stage {
      position: relative;
      display: flex;
      flex-direction: column;
      min-width: 0;
      min-height: 0;
      overflow-y: auto;
      padding: 18px 18px 80px;
    }
    .canvas-stage::-webkit-scrollbar { width: 6px; height: 6px; }
    .canvas-stage::-webkit-scrollbar-thumb {
      background: var(--border-strong);
      border-radius: 999px;
    }

    .artboard-wrap {
      width: 100%;
      max-width: 820px;
      margin: 0 auto;
    }

    .frame-label {
      display: flex;
      align-items: center;
      justify-content: space-between;
      margin-bottom: 6px;
      padding: 0 2px;
      font-size: 11px;
      font-weight: 500;
      color: var(--brand);
    }
    .frame-label-meta {
      font-size: 10px;
      color: var(--text-tertiary);
      font-weight: 400;
    }

    .artboard {
      background: var(--panel);
      border-radius: 8px;
      box-shadow: var(--shadow-frame);
      overflow: hidden;
    }

    /* ── 4-Column Hairline KPI Strip ─────────────────────────────────── */
    .kpi-grid {
      display: grid;
      grid-template-columns: repeat(4, minmax(0, 1fr));
      border-bottom: 1px solid var(--border);
    }
    .kpi-cell {
      padding: 14px 16px;
      border-right: 1px solid var(--border);
      min-width: 0;
    }
    .kpi-cell:last-child { border-right: 0; }
    .kpi-label {
      font-size: 10px;
      font-weight: 600;
      letter-spacing: 0.05em;
      text-transform: uppercase;
      color: var(--text-tertiary);
      margin-bottom: 6px;
    }
    .kpi-value {
      font-size: 22px;
      font-weight: 600;
      letter-spacing: -0.02em;
      line-height: 1.1;
      color: var(--text);
    }
    .kpi-sub {
      margin-top: 4px;
      font-size: 10px;
      color: var(--text-secondary);
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
    }

    /* ── Channel Cards Area ──────────────────────────────────────────── */
    .artboard-section {
      padding: 14px 16px;
      border-bottom: 1px solid var(--border);
    }
    .artboard-section:last-child { border-bottom: 0; }

    .section-head {
      display: flex;
      align-items: center;
      justify-content: space-between;
      margin-bottom: 10px;
    }
    .section-head h2 {
      margin: 0;
      font-size: 11px;
      font-weight: 600;
      letter-spacing: 0.03em;
      text-transform: uppercase;
      color: var(--text-secondary);
    }
    .section-count {
      font-size: 10px;
      color: var(--text-tertiary);
    }

    .channel-list {
      display: flex;
      flex-direction: column;
      gap: 8px;
    }

    .channel-card {
      background: var(--panel-elevated);
      border: 1px solid var(--border);
      border-radius: 8px;
      padding: 12px;
      display: grid;
      grid-template-columns: 128px minmax(0, 1fr);
      gap: 12px;
      align-items: center;
      transition: border-color 140ms ease;
    }
    .channel-card.no-thumb {
      grid-template-columns: minmax(0, 1fr);
    }
    .channel-thumb-wrap {
      width: 128px;
      aspect-ratio: 16 / 10;
      border-radius: 6px;
      overflow: hidden;
      background: var(--canvas);
      border: 1px solid var(--border);
      flex-shrink: 0;
    }
    .channel-thumb {
      width: 100%;
      height: 100%;
      object-fit: cover;
      display: block;
    }
    .channel-card-body {
      min-width: 0;
      display: flex;
      flex-direction: column;
      justify-content: space-between;
      gap: 10px;
    }
    .channel-card:hover { border-color: var(--border-strong); }
    .channel-card.is-highlighted {
      border-color: var(--brand);
      box-shadow: 0 0 0 1px var(--brand-ring);
    }

    .channel-card-top {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 10px;
    }
    .doc-title-row {
      display: flex;
      align-items: center;
      gap: 8px;
      min-width: 0;
    }
    .doc-icon {
      width: 24px;
      height: 24px;
      border-radius: 6px;
      background: var(--brand-tint);
      color: var(--brand);
      display: inline-flex;
      align-items: center;
      justify-content: center;
      flex-shrink: 0;
    }
    .doc-name {
      font-size: 13px;
      font-weight: 600;
      letter-spacing: -0.01em;
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
    }
    .queue-pill {
      display: inline-flex;
      align-items: center;
      gap: 5px;
      height: 20px;
      padding: 0 8px;
      border-radius: 999px;
      font-size: 10px;
      font-weight: 600;
      background: var(--well);
      color: var(--text-secondary);
      flex-shrink: 0;
    }
    .queue-pill.is-busy {
      background: var(--warn-tint);
      color: var(--warn);
    }
    .queue-pill.is-idle {
      background: var(--ok-tint);
      color: var(--ok);
    }

    .channel-meta-row {
      display: flex;
      align-items: center;
      justify-content: space-between;
      flex-wrap: wrap;
      gap: 8px;
    }

    .copy-chip {
      display: inline-flex;
      align-items: center;
      gap: 6px;
      height: 26px;
      padding: 0 9px;
      border-radius: var(--radius-control);
      border: 1px solid var(--border);
      background: var(--well);
      color: var(--text);
      font-family: var(--mono);
      font-size: 11px;
      cursor: pointer;
      transition: background-color 120ms ease, border-color 120ms ease, color 120ms ease;
    }
    .copy-chip:hover {
      background: var(--hover);
      border-color: var(--border-strong);
    }
    .copy-chip.is-copied {
      border-color: var(--ok);
      background: var(--ok-tint);
      color: var(--ok);
    }

    .agents-wrap {
      display: flex;
      align-items: center;
      flex-wrap: wrap;
      gap: 6px;
    }
    .agent-badge {
      display: inline-flex;
      align-items: center;
      gap: 6px;
      height: 24px;
      padding: 0 9px 0 4px;
      border-radius: 999px;
      background: var(--well);
      color: var(--text);
      border: 1px solid var(--border);
      font-size: 10px;
      font-weight: 500;
    }
    .agent-icon-badge {
      width: 16px;
      height: 16px;
      border-radius: 4px;
      display: inline-flex;
      align-items: center;
      justify-content: center;
      flex-shrink: 0;
      box-shadow: inset 0 0 0 1px rgba(0, 0, 0, 0.08);
    }
    .layer-agent-icons {
      display: inline-flex;
      align-items: center;
      flex-shrink: 0;
      margin-right: 2px;
    }
    .layer-agent-icons .agent-icon-badge {
      width: 14px;
      height: 14px;
      border-radius: 4px;
      box-shadow: 0 0 0 1.5px var(--panel);
    }
    .layer-agent-icons .agent-icon-badge + .agent-icon-badge {
      margin-left: -4px;
    }
    .agent-age {
      color: var(--text-tertiary);
      font-family: var(--mono);
    }

    /* ── Per-File MCP Token Stats ────────────────────────────────────── */
    .channel-stats-strip {
      display: flex;
      align-items: center;
      gap: 6px;
      font-size: 10.5px;
      color: var(--text-tertiary);
      padding-top: 6px;
      border-top: 1px solid var(--border);
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
    }
    .channel-stats-strip strong {
      color: var(--text-secondary);
      font-weight: 600;
    }
    .doc-title-row.is-clickable {
      cursor: pointer;
    }
    .doc-title-row.is-clickable:hover .doc-name {
      color: var(--brand);
    }
    .file-stats-panel {
      background: var(--well);
      border: 1px solid var(--border);
      border-radius: 8px;
      padding: 12px;
      display: flex;
      flex-direction: column;
      gap: 10px;
    }
    .file-stats-head {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 8px;
    }
    .file-stats-title {
      font-size: 10px;
      font-weight: 600;
      letter-spacing: 0.06em;
      text-transform: uppercase;
      color: var(--text-tertiary);
    }
    .file-stats-seg {
      display: inline-flex;
      padding: 2px;
      border-radius: 6px;
      background: var(--panel);
      border: 1px solid var(--border);
      gap: 2px;
    }
    .file-stats-seg button {
      height: 20px;
      padding: 0 8px;
      border: 0;
      border-radius: 4px;
      background: transparent;
      color: var(--text-secondary);
      font-size: 10.5px;
      font-weight: 600;
      cursor: pointer;
    }
    .file-stats-seg button:hover {
      color: var(--text);
    }
    .file-stats-seg button.is-active {
      background: var(--hover);
      color: var(--text);
    }
    .file-stats-kpis {
      display: grid;
      grid-template-columns: repeat(2, minmax(0, 1fr));
      gap: 8px;
    }
    .file-stats-kpi {
      background: var(--panel);
      border: 1px solid var(--border);
      border-radius: 6px;
      padding: 8px 10px;
      display: flex;
      flex-direction: column;
      gap: 2px;
    }
    .file-stats-kpi-val {
      font-size: 15px;
      font-weight: 700;
      letter-spacing: -0.02em;
      color: var(--text);
    }
    .file-stats-kpi-sub {
      font-size: 10px;
      color: var(--text-tertiary);
    }
    .file-stats-list {
      display: flex;
      flex-direction: column;
      gap: 6px;
    }
    .file-stats-row {
      display: flex;
      flex-direction: column;
      gap: 4px;
      padding: 6px 8px;
      border-radius: 6px;
      background: var(--panel);
      border: 1px solid var(--border);
    }
    .file-stats-row-main {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 8px;
      font-size: 11px;
    }
    .file-stats-left {
      display: flex;
      align-items: center;
      gap: 7px;
      min-width: 0;
      flex: 1;
    }
    .file-stats-rank {
      width: 17px;
      height: 17px;
      border-radius: 4px;
      background: var(--well);
      border: 1px solid var(--border);
      display: inline-flex;
      align-items: center;
      justify-content: center;
      font-size: 9.5px;
      font-weight: 700;
      color: var(--text-secondary);
      flex-shrink: 0;
    }
    .file-stats-rank.is-top {
      background: var(--brand-tint);
      border-color: var(--brand-ring);
      color: var(--brand);
    }
    .file-stats-name {
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
      font-family: var(--mono);
      font-size: 10.5px;
      color: var(--text);
    }
    .file-stats-name.is-agent {
      font-family: var(--sans);
      font-weight: 500;
    }
    .file-stats-meta {
      display: inline-flex;
      align-items: center;
      gap: 6px;
      flex-shrink: 0;
    }
    .file-stats-count {
      padding: 1px 6px;
      border-radius: 999px;
      background: var(--well);
      border: 1px solid var(--border);
      font-size: 9.5px;
      font-weight: 600;
      color: var(--text-secondary);
    }
    .file-stats-tok {
      font-weight: 700;
      font-size: 10.5px;
      color: var(--text);
      min-width: 40px;
      text-align: right;
    }
    .file-stats-bar-track {
      height: 4px;
      border-radius: 999px;
      background: var(--well);
      overflow: hidden;
    }
    .file-stats-bar-fill {
      display: flex;
      height: 100%;
      border-radius: 999px;
      overflow: hidden;
    }
    .file-stats-bar-out { height: 100%; background: var(--brand); }
    .file-stats-bar-in { height: 100%; background: rgba(13, 153, 255, 0.35); }
    .file-stats-empty {
      padding: 16px 10px;
      text-align: center;
      font-size: 11px;
      color: var(--text-tertiary);
      border: 1px dashed var(--border-strong);
      border-radius: 6px;
    }

    /* ── Empty State ─────────────────────────────────────────────────── */
    .empty-state {
      border: 1px dashed var(--border-strong);
      border-radius: 8px;
      padding: 28px 18px;
      text-align: center;
      color: var(--text-secondary);
    }
    .empty-icon {
      width: 34px;
      height: 34px;
      border-radius: 8px;
      background: var(--well);
      color: var(--text-tertiary);
      display: inline-flex;
      align-items: center;
      justify-content: center;
      margin-bottom: 10px;
    }
    .empty-title {
      font-size: 12px;
      font-weight: 600;
      color: var(--text);
      margin-bottom: 4px;
    }
    .empty-sub {
      font-size: 11px;
      color: var(--text-tertiary);
      max-width: 380px;
      margin: 0 auto;
    }

    /* ── Dev Mode Collapsible JSON Inspector ─────────────────────────── */
    .json-toggle {
      display: flex;
      align-items: center;
      justify-content: space-between;
      width: 100%;
      border: 0;
      background: transparent;
      color: var(--text-secondary);
      padding: 0;
      font-family: inherit;
      font-size: 11px;
      font-weight: 600;
      letter-spacing: 0.03em;
      text-transform: uppercase;
      cursor: pointer;
    }
    .json-toggle:hover { color: var(--text); }
    .json-toggle-left {
      display: inline-flex;
      align-items: center;
      gap: 6px;
    }
    .json-chevron {
      transition: transform 140ms ease;
    }
    .json-drawer.is-open .json-chevron {
      transform: rotate(90deg);
    }
    .json-body {
      display: none;
      margin-top: 10px;
      background: var(--canvas);
      border: 1px solid var(--border);
      border-radius: 6px;
      padding: 10px 12px;
      max-height: 280px;
      overflow: auto;
      font-family: var(--mono);
      font-size: 11px;
      line-height: 1.45;
      color: var(--text-secondary);
      white-space: pre;
      user-select: text;
    }
    .json-drawer.is-open .json-body { display: block; }

    /* ── Right Inspector Panel ───────────────────────────────────────── */
    .inspector-section {
      padding: 10px 12px;
      border-bottom: 1px solid var(--border);
    }
    .inspector-section:last-child { border-bottom: 0; }
    .inspector-heading {
      font-size: 10px;
      font-weight: 600;
      letter-spacing: 0.05em;
      text-transform: uppercase;
      color: var(--text-tertiary);
      margin-bottom: 8px;
    }
    .prop-grid {
      display: grid;
      grid-template-columns: 92px minmax(0, 1fr);
      row-gap: 6px;
      column-gap: 8px;
      align-items: center;
    }
    .prop-label {
      color: var(--text-secondary);
      font-size: 11px;
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
    }
    .prop-well {
      height: 24px;
      padding: 0 8px;
      border-radius: var(--radius-sm);
      background: var(--well);
      border: 1px solid transparent;
      display: flex;
      align-items: center;
      font-size: 11px;
      color: var(--text);
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
    }
    .prop-well.is-err { color: var(--err); }
    .prop-well.is-ok { color: var(--ok); }

    .cmd-btn {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 6px;
      width: 100%;
      padding: 7px 9px;
      margin-bottom: 6px;
      border-radius: var(--radius-control);
      border: 1px solid var(--border);
      background: var(--well);
      color: var(--text);
      font-family: var(--mono);
      font-size: 10px;
      cursor: pointer;
      text-align: left;
      transition: border-color 120ms ease, background-color 120ms ease;
    }
    .cmd-btn:last-child { margin-bottom: 0; }
    .cmd-btn:hover { border-color: var(--border-strong); background: var(--hover); }
    .cmd-btn span:first-child {
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
    }
    .cmd-btn .cmd-tag {
      font-family: var(--sans);
      font-size: 9px;
      font-weight: 600;
      text-transform: uppercase;
      color: var(--text-tertiary);
      flex-shrink: 0;
    }
    .cmd-btn.is-copied {
      border-color: var(--ok);
      color: var(--ok);
    }

    /* ── Bottom Floating UI3 Toolbar Dock ────────────────────────────── */
    .dock-wrap {
      position: fixed;
      left: 50%;
      bottom: 18px;
      transform: translateX(-50%);
      z-index: 20;
    }
    .dock {
      display: inline-flex;
      align-items: center;
      gap: 4px;
      padding: 5px 6px;
      border-radius: 12px;
      background: var(--panel);
      box-shadow: var(--shadow-dock);
    }
    .dock-sep {
      width: 1px;
      height: 18px;
      background: var(--border);
      margin: 0 2px;
    }
    .dock-btn {
      display: inline-flex;
      align-items: center;
      gap: 6px;
      height: 28px;
      padding: 0 9px;
      border: 1px solid transparent;
      border-radius: 7px;
      background: transparent;
      color: var(--text-secondary);
      font-family: inherit;
      font-size: 11px;
      font-weight: 500;
      cursor: pointer;
      text-decoration: none;
      white-space: nowrap;
      transition: background-color 120ms ease, color 120ms ease, border-color 120ms ease;
    }
    .dock-btn:hover { background: var(--hover); color: var(--text); }
    .dock-btn.is-active {
      background: var(--brand-tint);
      color: var(--brand);
    }
    .dock-btn.is-danger { color: var(--err); }
    .dock-btn.is-danger:hover { background: var(--err-tint); color: var(--err); }
    .dock-icon-only { padding: 0; width: 28px; justify-content: center; }

    .dock-seg {
      display: inline-flex;
      align-items: center;
      padding: 2px;
      gap: 2px;
      border-radius: 8px;
      background: var(--well);
      border: 1px solid var(--border);
    }
    .dock-seg-btn {
      height: 24px;
      padding: 0 8px;
      border-radius: 6px;
      border: 0;
    }
    .dock-seg-btn.is-active {
      background: var(--panel);
      color: var(--text);
      box-shadow: 0 1px 2px rgba(0, 0, 0, 0.22);
    }

    @keyframes dock-spin {
      to { transform: rotate(360deg); }
    }
    .dock-btn.is-spinning svg {
      animation: dock-spin 500ms ease;
    }

    /* ── Inline Stop Confirmation Popover ────────────────────────────── */
    .popover {
      position: absolute;
      right: 0;
      bottom: calc(100% + 8px);
      width: 240px;
      padding: 12px;
      border-radius: 10px;
      background: var(--panel);
      box-shadow: var(--shadow-dock);
      display: none;
    }
    .popover.is-open { display: block; }
    .popover-title {
      font-size: 12px;
      font-weight: 600;
      margin-bottom: 4px;
    }
    .popover-desc {
      font-size: 11px;
      color: var(--text-secondary);
      margin-bottom: 10px;
    }
    .popover-actions {
      display: flex;
      justify-content: flex-end;
      gap: 6px;
    }
    .btn {
      height: 26px;
      padding: 0 10px;
      border-radius: var(--radius-control);
      border: 1px solid var(--border);
      background: var(--well);
      color: var(--text);
      font-family: inherit;
      font-size: 11px;
      font-weight: 500;
      cursor: pointer;
    }
    .btn:hover { background: var(--hover); }
    .btn-danger {
      border-color: transparent;
      background: var(--err);
      color: #fff;
    }
    .btn-danger:hover { opacity: 0.9; background: var(--err); }

    @media (max-width: 1060px) {
      .workspace {
        grid-template-columns: 1fr;
        overflow-y: auto;
        height: auto;
        min-height: 100vh;
        padding-bottom: 84px;
      }
      body { overflow-y: auto; }
      .kpi-grid { grid-template-columns: repeat(2, minmax(0, 1fr)); }
      .kpi-cell:nth-child(2) { border-right: 0; }
      .kpi-cell:nth-child(1), .kpi-cell:nth-child(2) { border-bottom: 1px solid var(--border); }
      .canvas-stage { padding: 4px 0 8px; overflow: visible; }
    }
  </style>
</head>
<body>
  <div class="workspace">
    <!-- Left Floating Panel: Connected Files -->
    <aside class="panel">
      <div class="panel-header">
        <div class="brand">
          <span class="brand-icon" aria-hidden="true">
            <svg width="14" height="14" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linejoin="round">
              <path d="M8 2.1c.45 0 .82.31.93.75l.63 2.52a2.2 2.2 0 0 0 1.07 1.07l2.52.63c.44.11.75.48.75.93s-.31.82-.75.93l-2.52.63a2.2 2.2 0 0 0-1.07 1.07l-.63 2.52c-.11.44-.48.75-.93.75s-.82-.31-.93-.75l-.63-2.52a2.2 2.2 0 0 0-1.07-1.07l-2.52-.63C2.41 8.82 2.1 8.45 2.1 8s.31-.82.75-.93l2.52-.63a2.2 2.2 0 0 0 1.07-1.07l.63-2.52C7.18 2.41 7.55 2.1 8 2.1Z"/>
            </svg>
          </span>
          <span class="brand-title">Talk to Figma Relay</span>
        </div>
        <span class="status-pill" id="status-pill" data-state="connecting">
          <span class="status-dot"></span>
          <span id="status-pill-text">Syncing</span>
        </span>
      </div>
      <div class="panel-scroll">
        <div class="section-label">
          <span>Connected Files</span>
          <span class="tabular" id="sidebar-count">0</span>
        </div>
        <div id="channel-tree"></div>
      </div>
    </aside>

    <!-- Center Canvas -->
    <main class="canvas-stage">
      <div class="artboard-wrap">
        <div class="frame-label">
          <span id="frame-title">Relay Overview</span>
          <span class="frame-label-meta tabular" id="last-updated">Waiting for status…</span>
        </div>

        <section class="artboard">
          <!-- KPI Strip -->
          <div class="kpi-grid">
            <div class="kpi-cell">
              <div class="kpi-label">Figma Files</div>
              <div class="kpi-value tabular" id="kpi-plugins">0</div>
              <div class="kpi-sub" id="kpi-plugins-sub">0 channels open</div>
            </div>
            <div class="kpi-cell">
              <div class="kpi-label">AI Agents</div>
              <div class="kpi-value tabular" id="kpi-agents">0</div>
              <div class="kpi-sub" id="kpi-agents-sub">Connected sessions</div>
            </div>
            <div class="kpi-cell">
              <div class="kpi-label">Pending / Queue</div>
              <div class="kpi-value tabular" id="kpi-pending">0</div>
              <div class="kpi-sub tabular" id="kpi-pending-sub">Max depth 0</div>
            </div>
            <div class="kpi-cell">
              <div class="kpi-label">Messages</div>
              <div class="kpi-value tabular" id="kpi-messages">0</div>
              <div class="kpi-sub tabular" id="kpi-messages-sub">0 errors</div>
            </div>
          </div>

          <!-- Active Channels -->
          <div class="artboard-section">
            <div class="section-head">
              <h2>Active Channels & Agents</h2>
              <span class="section-count tabular" id="channels-summary">0 active</span>
            </div>
            <div id="channel-cards" class="channel-list"></div>
          </div>

          <!-- Dev Mode Raw JSON Drawer -->
          <div class="artboard-section json-drawer" id="json-drawer">
            <button type="button" class="json-toggle" id="btn-json-toggle" aria-expanded="false">
              <span class="json-toggle-left">
                <svg class="json-chevron" width="12" height="12" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">
                  <path d="M6 3l5 5-5 5"/>
                </svg>
                <span>Raw JSON Inspector</span>
              </span>
              <span class="mono" style="font-size:10px;color:var(--text-tertiary);text-transform:none;font-weight:400">/status?format=json</span>
            </button>
            <pre class="json-body" id="json-body">{}</pre>
          </div>
        </section>
      </div>
    </main>

    <!-- Right Floating Panel: Relay Inspector -->
    <aside class="panel">
      <div class="panel-header">
        <span class="panel-title">Relay Inspector</span>
        <a id="update-pill" class="update-pill" target="_blank" rel="noopener"></a>
      </div>
      <div class="panel-scroll" style="padding:0">
        <div class="inspector-section">
          <div class="inspector-heading">Server</div>
          <div class="prop-grid">
            <span class="prop-label">Version</span>
            <div class="prop-well mono tabular" id="prop-version">—</div>
            <span class="prop-label">Port</span>
            <div class="prop-well mono tabular" id="prop-port">${safePort}</div>
            <span class="prop-label">PID</span>
            <div class="prop-well mono tabular" id="prop-pid">—</div>
            <span class="prop-label">Uptime</span>
            <div class="prop-well tabular" id="prop-uptime">—</div>
            <span class="prop-label">Idle Timeout</span>
            <div class="prop-well tabular" id="prop-idle">—</div>
          </div>
        </div>

        <div class="inspector-section">
          <div class="inspector-heading">Queue & Traffic</div>
          <div class="prop-grid">
            <span class="prop-label">Total Conn</span>
            <div class="prop-well tabular" id="prop-total-conn">0</div>
            <span class="prop-label">Active Conn</span>
            <div class="prop-well tabular" id="prop-active-conn">0</div>
            <span class="prop-label">Queued Cmds</span>
            <div class="prop-well tabular" id="prop-queued">0</div>
            <span class="prop-label">Max Depth</span>
            <div class="prop-well tabular" id="prop-max-depth">0</div>
            <span class="prop-label">Unicast</span>
            <div class="prop-well tabular" id="prop-unicast">0</div>
            <span class="prop-label">Errors</span>
            <div class="prop-well tabular" id="prop-errors">0</div>
            <span class="prop-label">Blocked</span>
            <div class="prop-well tabular" id="prop-blocked">0</div>
            <span class="prop-label">Stale Cleaned</span>
            <div class="prop-well tabular" id="prop-stale">0</div>
          </div>
        </div>

        <div class="inspector-section">
          <div class="inspector-heading">Quick Commands</div>
          <button type="button" class="cmd-btn" data-copy="http://localhost:${safePort}/status?format=json" title="http://localhost:${safePort}/status?format=json">
            <span>/status?format=json</span>
            <span class="cmd-tag">Copy</span>
          </button>
          <button type="button" class="cmd-btn" data-copy="bun run socket:stop">
            <span>bun run socket:stop</span>
            <span class="cmd-tag">Copy</span>
          </button>
        </div>
      </div>
    </aside>
  </div>

  <!-- Bottom Floating UI3 Toolbar Dock -->
  <div class="dock-wrap">
    <div class="popover" id="stop-popover" role="dialog" aria-label="Stop Relay confirmation">
      <div class="popover-title">Stop relay server?</div>
      <div class="popover-desc">Disconnects all active Figma plugins and AI agents.</div>
      <div class="popover-actions">
        <button type="button" class="btn" id="btn-stop-cancel">Cancel</button>
        <button type="button" class="btn btn-danger" id="btn-stop-confirm">Stop Relay</button>
      </div>
    </div>

    <div class="dock">
      <div class="dock-seg" role="tablist" aria-label="Dashboard view">
        <button type="button" class="dock-btn dock-seg-btn is-active" id="btn-dock-overview" role="tab" aria-selected="true" title="Show all files (Overview)">
          <svg width="12" height="12" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round">
            <rect x="2" y="2" width="5" height="5" rx="1"/>
            <rect x="9" y="2" width="5" height="5" rx="1"/>
            <rect x="2" y="9" width="5" height="5" rx="1"/>
            <rect x="9" y="9" width="5" height="5" rx="1"/>
          </svg>
          <span>Overview</span>
        </button>
        <button type="button" class="dock-btn dock-seg-btn" id="btn-dock-json" role="tab" aria-selected="false" title="Toggle inline Raw JSON inspector (J)">
          <svg width="12" height="12" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round">
            <path d="M5.5 3.5c-1.5 0-1.5 1.5-1.5 2.5s0 1.5-1.5 2c1.5.5 1.5 1 1.5 2s0 2.5 1.5 2.5"/>
            <path d="M10.5 3.5c1.5 0 1.5 1.5 1.5 2.5s0 1.5 1.5 2c-1.5.5-1.5 1-1.5 2s0 2.5-1.5 2.5"/>
          </svg>
          <span>JSON</span>
        </button>
      </div>
      <div class="dock-sep"></div>
      <button type="button" class="dock-btn dock-icon-only" id="btn-refresh" title="Refresh now (R)" aria-label="Refresh now">
        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
          <path d="M21 12a9 9 0 1 1-2.64-6.36"/>
          <polyline points="21 3 21 9 15 9"/>
        </svg>
      </button>
      <button type="button" class="dock-btn dock-icon-only" id="btn-theme" title="Toggle light / dark theme (T)" aria-label="Toggle theme">
        <svg id="icon-sun" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
          <circle cx="12" cy="12" r="4"/>
          <path d="M12 2v2M12 20v2M4.93 4.93l1.41 1.41M17.66 17.66l1.41 1.41M2 12h2M20 12h2M4.93 19.07l1.41-1.41M17.66 6.34l1.41-1.41"/>
        </svg>
        <svg id="icon-moon" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" style="display:none">
          <path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z"/>
        </svg>
      </button>
      <div class="dock-sep"></div>
      <button type="button" class="dock-btn is-danger" id="btn-stop" title="Stop relay server">
        <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
          <path d="M18.36 6.64a9 9 0 1 1-12.73 0"/>
          <line x1="12" y1="2" x2="12" y2="12"/>
        </svg>
        <span>Stop</span>
      </button>
    </div>
  </div>

  <script>
    (function () {
      let svgUid = 0;

      function getAgentBadgeSpec(agentId) {
        switch (agentId) {
          case "antigravity": {
            const gid = "ag-grad-" + (++svgUid);
            return {
              bg: "#FFFFFF",
              color: "#1A73E8",
              svg: '<svg width="10" height="10" viewBox="0 0 600 600" fill="none"><defs><linearGradient id="' + gid + '" x1="0%" y1="100%" x2="100%" y2="0%"><stop offset="0%" stop-color="#3186FF"/><stop offset="35%" stop-color="#00B95C"/><stop offset="70%" stop-color="#FBBC04"/><stop offset="100%" stop-color="#FC413D"/></linearGradient></defs><path fill="url(#' + gid + ')" d="M543.8 563.8c33.5 25.1 83.7 8.4 37.7-37.7-138.2-134-108.9-502.5-280.6-502.5S158.5 392.1 20.4 526.1C-30 576.4 24.6 589 58 563.8c129.8-88 121.4-242.9 242.8-242.9s113 155 242.9 242.9"/></svg>',
            };
          }
          case "claude":
            return {
              bg: "#D97757",
              color: "#FFFFFF",
              svg: '<svg width="10" height="10" viewBox="0 0 24 24" fill="none"><path fill="currentColor" d="m4.7144 15.9555 4.7174-2.6471.079-.2307-.079-.1275h-.2307l-.7893-.0486-2.6956-.0729-2.3375-.0971-2.2646-.1214-.5707-.1215-.5343-.7042.0546-.3522.4797-.3218.686.0608 1.5179.1032 2.2767.1578 1.6514.0972 2.4468.255h.3886l.0546-.1579-.1336-.0971-.1032-.0972L6.973 9.8356l-2.55-1.6879-1.3356-.9714-.7225-.4918-.3643-.4614-.1578-1.0078.6557-.7225.8803.0607.2246.0607.8925.686 1.9064 1.4754 2.4893 1.8336.3643.3035.1457-.1032.0182-.0728-.164-.2733-1.3539-2.4467-1.445-2.4893-.6435-1.032-.17-.6194c-.0607-.255-.1032-.4674-.1032-.7285L6.287.1335 6.6997 0l.9957.1336.419.3642.6192 1.4147 1.0018 2.2282 1.5543 3.0296.4553.8985.2429.8318.091.255h.1579v-.1457l.1275-1.706.2368-2.0947.2307-2.6957.0789-.7589.3764-.9107.7468-.4918.5828.2793.4797.686-.0668.4433-.2853 1.8517-.5586 2.9021-.3643 1.9429h.2125l.2429-.2429.9835-1.3053 1.6514-2.0643.7286-.8196.85-.9046.5464-.4311h1.0321l.759 1.1293-.34 1.1657-1.0625 1.3478-.8804 1.1414-1.2628 1.7-.7893 1.36.0729.1093.1882-.0183 2.8535-.607 1.5421-.2794 1.8396-.3157.8318.3886.091.3946-.3278.8075-1.967.4857-2.3072.4614-3.4364.8136-.0425.0304.0486.0607 1.5482.1457.6618.0364h1.621l3.0175.2247.7892.522.4736.6376-.079.4857-1.2142.6193-1.6393-.3886-3.825-.9107-1.3113-.3279h-.1822v.1093l1.0929 1.0686 2.0035 1.8092 2.5075 2.3314.1275.5768-.3218.4554-.34-.0486-2.2039-1.6575-.85-.7468-1.9246-1.621h-.1275v.17l.4432.6496 2.3436 3.5214.1214 1.0807-.17.3521-.6071.2125-.6679-.1214-1.3721-1.9246L14.38 17.959l-1.1414-1.9428-.1397.079-.674 7.2552-.3156.3703-.7286.2793-.6071-.4614-.3218-.7468.3218-1.4753.3886-1.9246.3157-1.53.2853-1.9004.17-.6314-.0121-.0425-.1397.0182-1.4328 1.9672-2.1796 2.9446-1.7243 1.8456-.4128.164-.7164-.3704.0667-.6618.4008-.5889 2.386-3.0357 1.4389-1.882.929-1.0868-.0062-.1579h-.0546l-6.3385 4.1164-1.1293.1457-.4857-.4554.0608-.7467.2307-.2429 1.9064-1.3114Z"/></svg>',
            };
          case "cursor":
            return {
              bg: "#111827",
              color: "#FFFFFF",
              svg: '<svg width="10" height="10" viewBox="0 0 24 24" fill="none"><path fill="currentColor" d="M11.503.131 1.891 5.678a.84.84 0 0 0-.42.726v11.188c0 .3.162.575.42.724l9.609 5.55a1 1 0 0 0 .998 0l9.61-5.55a.84.84 0 0 0 .42-.724V6.404a.84.84 0 0 0-.42-.726L12.497.131a1.01 1.01 0 0 0-.996 0M2.657 6.338h18.55c.263 0 .43.287.297.515L12.23 22.918c-.062.107-.229.064-.229-.06V12.335a.59.59 0 0 0-.295-.51l-9.11-5.257c-.109-.063-.064-.23.061-.23"/></svg>',
            };
          case "copilot":
            return {
              bg: "#18181B",
              color: "#FFFFFF",
              svg: '<svg width="10" height="10" viewBox="0 0 24 24" fill="none"><path fill="currentColor" d="M23.922 16.997C23.061 18.492 18.063 22.02 12 22.02 5.937 22.02.939 18.492.078 16.997A.641.641 0 0 1 0 16.741v-2.869a.883.883 0 0 1 .053-.22c.372-.935 1.347-2.292 2.605-2.656.167-.429.414-1.055.644-1.517a10.098 10.098 0 0 1-.052-1.086c0-1.331.282-2.499 1.132-3.368.397-.406.89-.717 1.474-.952C7.255 2.937 9.248 1.98 11.978 1.98c2.731 0 4.767.957 6.166 2.093.584.235 1.077.546 1.474.952.85.869 1.132 2.037 1.132 3.368 0 .368-.014.733-.052 1.086.23.462.477 1.088.644 1.517 1.258.364 2.233 1.721 2.605 2.656a.841.841 0 0 1 .053.22v2.869a.641.641 0 0 1-.078.256Zm-11.75-5.992h-.344a4.359 4.359 0 0 1-.355.508c-.77.947-1.918 1.492-3.508 1.492-1.725 0-2.989-.359-3.782-1.259a2.137 2.137 0 0 1-.085-.104L4 11.746v6.585c1.435.779 4.514 2.179 8 2.179 3.486 0 6.565-1.4 8-2.179v-6.585l-.098-.104s-.033.045-.085.104c-.793.9-2.057 1.259-3.782 1.259-1.59 0-2.738-.545-3.508-1.492a4.359 4.359 0 0 1-.355-.508Zm2.328 3.25c.549 0 1 .451 1 1v2c0 .549-.451 1-1 1-.549 0-1-.451-1-1v-2c0-.549.451-1 1-1Zm-5 0c.549 0 1 .451 1 1v2c0 .549-.451 1-1 1-.549 0-1-.451-1-1v-2c0-.549.451-1 1-1Zm3.313-6.185c.136 1.057.403 1.913.878 2.497.442.544 1.134.938 2.344.938 1.573 0 2.292-.337 2.657-.751.384-.435.558-1.15.558-2.361 0-1.14-.243-1.847-.705-2.319-.477-.488-1.319-.862-2.824-1.025-1.487-.161-2.192.138-2.533.529-.269.307-.437.808-.438 1.578v.021c0 .265.021.562.063.893Zm-1.626 0c.042-.331.063-.628.063-.894v-.02c-.001-.77-.169-1.271-.438-1.578-.341-.391-1.046-.69-2.533-.529-1.505.163-2.347.537-2.824 1.025-.462.472-.705 1.179-.705 2.319 0 1.211.175 1.926.558 2.361.365.414 1.084.751 2.657.751 1.21 0 1.902-.394 2.344-.938.475-.584.742-1.44.878-2.497Z"/></svg>',
            };
          case "codex":
            return {
              bg: "#111827",
              color: "#FFFFFF",
              svg: '<svg width="10" height="10" viewBox="0 0 24 24" fill="none"><path fill="currentColor" d="M22.282 9.821a6 6 0 0 0-.516-4.91a6.05 6.05 0 0 0-6.51-2.9A6.065 6.065 0 0 0 4.981 4.18a6 6 0 0 0-3.998 2.9a6.05 6.05 0 0 0 .743 7.097a5.98 5.98 0 0 0 .51 4.911a6.05 6.05 0 0 0 6.515 2.9A6 6 0 0 0 13.26 24a6.06 6.06 0 0 0 5.772-4.206a6 6 0 0 0 3.997-2.9a6.06 6.06 0 0 0-.747-7.073M13.26 22.43a4.48 4.48 0 0 1-2.876-1.04l.141-.081l4.779-2.758a.8.8 0 0 0 .392-.681v-6.737l2.02 1.168a.07.07 0 0 1 .038.052v5.583a4.504 4.504 0 0 1-4.494 4.494M3.6 18.304a4.47 4.47 0 0 1-.535-3.014l.142.085l4.783 2.759a.77.77 0 0 0 .78 0l5.843-3.369v2.332a.08.08 0 0 1-.033.062L9.74 19.95a4.5 4.5 0 0 1-6.14-1.646M2.34 7.896a4.5 4.5 0 0 1 2.366-1.973V11.6a.77.77 0 0 0 .388.677l5.815 3.354l-2.02 1.168a.08.08 0 0 1-.071 0l-4.83-2.786A4.504 4.504 0 0 1 2.34 7.872zm16.597 3.855l-5.833-3.387L15.119 7.2a.08.08 0 0 1 .071 0l4.83 2.791a4.494 4.494 0 0 1-.676 8.105v-5.678a.79.79 0 0 0-.407-.667m2.01-3.023l-.141-.085l-4.774-2.782a.78.78 0 0 0-.785 0L9.409 9.23V6.897a.07.07 0 0 1 .028-.061l4.83-2.787a4.5 4.5 0 0 1 6.68 4.66zm-12.64 4.135l-2.02-1.164a.08.08 0 0 1-.038-.057V6.075a4.5 4.5 0 0 1 7.375-3.453l-.142.08L8.704 5.46a.8.8 0 0 0-.393.681zm1.097-2.365l2.602-1.5l2.607 1.5v2.999l-2.597 1.5l-2.607-1.5Z"/></svg>',
            };
          case "windsurf":
            return {
              bg: "#0B100F",
              color: "#00E5C0",
              svg: '<svg width="10" height="10" viewBox="0 0 24 24" fill="none"><path fill="currentColor" d="M23.55 5.067c-1.2038-.002-2.1806.973-2.1806 2.1765v4.8676c0 .972-.8035 1.7594-1.7597 1.7594-.568 0-1.1352-.286-1.4718-.7659l-4.9713-7.1003c-.4125-.5896-1.0837-.941-1.8103-.941-1.1334 0-2.1533.9635-2.1533 2.153v4.8957c0 .972-.7969 1.7594-1.7596 1.7594-.57 0-1.1363-.286-1.4728-.7658L.4076 5.1598C.2822 4.9798 0 5.0688 0 5.2882v4.2452c0 .2147.0656.4228.1884.599l5.4748 7.8183c.3234.462.8006.8052 1.3509.9298 1.3771.313 2.6446-.747 2.6446-2.0977v-4.893c0-.972.7875-1.7593 1.7596-1.7593h.003a1.798 1.798 0 0 1 1.4718.7658l4.9723 7.0994c.4135.5905 1.05.941 1.8093.941 1.1587 0 2.1515-.9645 2.1515-2.153v-4.8948c0-.972.7875-1.7594 1.7596-1.7594h.194a.22.22 0 0 0 .2204-.2202v-4.622a.22.22 0 0 0-.2203-.2203Z"/></svg>',
            };
          case "cline":
            return {
              bg: "#18181B",
              color: "#FFFFFF",
              svg: '<svg width="10" height="10" viewBox="0 0 24 24" fill="none"><path fill="currentColor" d="m23.365 13.556-1.442-2.895V8.994c0-2.764-2.218-5.002-4.954-5.002h-2.464c.178-.367.276-.779.276-1.213A2.77 2.77 0 0 0 12.018 0a2.77 2.77 0 0 0-2.763 2.779c0 .434.098.846.276 1.213H7.067c-2.736 0-4.954 2.238-4.954 5.002v1.667L.64 13.549c-.149.29-.149.636 0 .927l1.472 2.855v1.667C2.113 21.762 4.33 24 7.067 24h9.902c2.736 0 4.954-2.238 4.954-5.002V17.33l1.44-2.865c.143-.286.143-.622.002-.91m-12.854 2.36a2.27 2.27 0 0 1-2.261 2.273 2.27 2.27 0 0 1-2.261-2.273v-4.042A2.27 2.27 0 0 1 8.249 9.6a2.267 2.267 0 0 1 2.262 2.274zm7.285 0a2.27 2.27 0 0 1-2.26 2.273 2.27 2.27 0 0 1-2.262-2.273v-4.042A2.267 2.267 0 0 1 15.535 9.6a2.267 2.267 0 0 1 2.261 2.274z"/></svg>',
            };
          case "roocode":
            return {
              bg: "#6D28D9",
              color: "#FFFFFF",
              svg: '<svg width="10" height="10" viewBox="0 0 24 24" fill="none"><path fill="currentColor" fill-rule="evenodd" d="M20.113 5.5l-.442 1.557a.157.157 0 01-.196.106l-7.414-2.157a.16.16 0 00-.143.028l-7.342 5.74a.159.159 0 01-.074.032l-4.37.656a.154.154 0 00-.132.162l.02.245c.005.078.071.14.152.141l5.074.128.058.002 3.75-1.953a.16.16 0 01.164.01l2.657 1.847a.152.152 0 01.066.125l-.023 2.45c0 .032.01.063.028.089l3.737 5.227c.03.04.077.065.129.065h1.182a.153.153 0 00.14-.224l-2.664-4.919a.15.15 0 01.005-.152l1.389-2.169a.156.156 0 01.062-.055l4.965-2.456a.16.16 0 01.158.01l1.418.921a.16.16 0 00.087.026h1.289c.125 0 .2-.136.13-.237l-3.578-5.29c-.074-.109-.246-.082-.282.044z"/></svg>',
            };
          case "deepseek":
            return {
              bg: "#4D6BFE",
              color: "#FFFFFF",
              svg: '<svg width="10" height="10" viewBox="0 0 24 24" fill="none"><path fill="currentColor" d="M23.748 4.651c-.254-.124-.364.113-.512.233-.051.04-.094.09-.137.137-.372.397-.806.657-1.373.626-.829-.046-1.537.214-2.163.848-.133-.782-.575-1.248-1.247-1.548-.352-.155-.708-.311-.955-.65-.172-.24-.219-.509-.305-.774-.055-.16-.11-.323-.293-.35-.2-.031-.278.136-.356.276-.313.572-.434 1.202-.422 1.84.027 1.436.633 2.58 1.838 3.393.137.094.172.187.129.323-.082.28-.18.553-.266.833-.055.179-.137.218-.328.14a5.5 5.5 0 0 1-1.737-1.179c-.857-.828-1.631-1.743-2.597-2.46a12 12 0 0 0-.689-.47c-.985-.957.13-1.743.387-1.836.27-.098.094-.433-.778-.428-.872.003-1.67.295-2.687.685a3 3 0 0 1-.465.136 9.6 9.6 0 0 0-2.883-.101c-1.885.21-3.39 1.1-4.497 2.622C.082 8.776-.231 10.854.152 13.02c.403 2.284 1.568 4.175 3.36 5.653 1.857 1.533 3.997 2.284 6.438 2.14 1.482-.085 3.132-.284 4.994-1.86.47.234.962.328 1.78.398.629.058 1.235-.031 1.705-.129.735-.155.684-.836.418-.961-2.155-1.004-1.682-.595-2.112-.926 1.095-1.295 2.768-3.598 3.284-6.733.05-.346.115-.834.108-1.114-.004-.171.035-.238.23-.257a4.2 4.2 0 0 0 1.545-.475c1.397-.763 1.96-2.016 2.093-3.517.02-.23-.004-.467-.247-.588M11.58 18.168c-2.088-1.642-3.101-2.183-3.52-2.16-.39.024-.32.472-.234.763.09.288.207.487.371.74.114.167.192.416-.113.603-.673.416-1.842-.14-1.897-.168-1.361-.801-2.5-1.86-3.301-3.306-.775-1.393-1.225-2.888-1.299-4.482-.02-.385.094-.522.477-.592a4.7 4.7 0 0 1 1.53-.038c2.131.311 3.946 1.264 5.467 2.774.868.86 1.525 1.887 2.202 2.89.72 1.066 1.494 2.082 2.48 2.915.348.291.626.513.892.677-.802.09-2.14.109-3.055-.615zm1.001-6.44a.306.306 0 0 1 .415-.287.3.3 0 0 1 .113.074.3.3 0 0 1 .086.214c0 .17-.136.307-.308.307a.303.303 0 0 1-.306-.307m3.11 1.596c-.2.081-.4.151-.591.16a1.25 1.25 0 0 1-.798-.254c-.274-.23-.47-.358-.551-.758a1.7 1.7 0 0 1 .015-.588c.07-.327-.007-.537-.238-.727-.188-.156-.426-.199-.689-.199a.6.6 0 0 1-.254-.078.253.253 0 0 1-.114-.358 1 1 0 0 1 .192-.21c.356-.202.767-.136 1.146.016.352.144.618.408 1.001.782.392.451.462.576.685.915.176.264.336.536.446.848.066.194-.02.353-.25.45"/></svg>',
            };
          case "grok":
            return {
              bg: "#000000",
              color: "#FFFFFF",
              svg: '<svg width="10" height="10" viewBox="0 0 24 24" fill="none"><path fill="currentColor" fill-rule="evenodd" d="M9.27 15.29l7.978-5.897c.391-.29.95-.177 1.137.272.98 2.369.542 5.215-1.41 7.169-1.951 1.954-4.667 2.382-7.149 1.406l-2.711 1.257c3.889 2.661 8.611 2.003 11.562-.953 2.341-2.344 3.066-5.539 2.388-8.42l.006.007c-.983-4.232.242-5.924 2.75-9.383.06-.082.12-.164.179-.248l-3.301 3.305v-.01L9.267 15.292M7.623 16.723c-2.792-2.67-2.31-6.801.071-9.184 1.761-1.763 4.647-2.483 7.166-1.425l2.705-1.25a7.808 7.808 0 00-1.829-1A8.975 8.975 0 005.984 5.83c-2.533 2.536-3.33 6.436-1.962 9.764 1.022 2.487-.653 4.246-2.34 6.022-.599.63-1.199 1.259-1.682 1.925l7.62-6.815"/></svg>',
            };
          case "gemini":
            return {
              bg: "#4285F4",
              color: "#FFFFFF",
              svg: '<svg width="10" height="10" viewBox="0 0 24 24" fill="none"><path fill="currentColor" d="M11.04 19.32Q12 21.51 12 24q0-2.49.93-4.68.96-2.19 2.58-3.81t3.81-2.55Q21.51 12 24 12q-2.49 0-4.68-.93a12.3 12.3 0 0 1-3.81-2.58 12.3 12.3 0 0 1-2.58-3.81Q12 2.49 12 0q0 2.49-.96 4.68-.93 2.19-2.55 3.81a12.3 12.3 0 0 1-3.81 2.58Q2.49 12 0 12q2.49 0 4.68.96 2.19.93 3.81 2.55t2.55 3.81"/></svg>',
            };
          case "zed":
            return {
              bg: "#084CCF",
              color: "#FFFFFF",
              svg: '<svg width="10" height="10" viewBox="0 0 24 24" fill="none"><path fill="currentColor" d="M2.25 1.5a.75.75 0 0 0-.75.75v16.5H0V2.25A2.25 2.25 0 0 1 2.25 0h20.095c1.002 0 1.504 1.212.795 1.92L10.764 14.298h3.486V12.75h1.5v1.922a1.125 1.125 0 0 1-1.125 1.125H9.264l-2.578 2.578h11.689V9h1.5v9.375a1.5 1.5 0 0 1-1.5 1.5H5.185L2.562 22.5H21.75a.75.75 0 0 0 .75-.75V5.25H24v16.5A2.25 2.25 0 0 1 21.75 24H1.655C.653 24 .151 22.788.86 22.08L13.19 9.75H9.75v1.5h-1.5V9.375A1.125 1.125 0 0 1 9.375 8.25h5.314l2.625-2.625H5.625V15h-1.5V5.625a1.5 1.5 0 0 1 1.5-1.5h13.19L21.438 1.5z"/></svg>',
            };
          case "perplexity":
            return {
              bg: "#1FB8CD",
              color: "#FFFFFF",
              svg: '<svg width="10" height="10" viewBox="0 0 24 24" fill="none"><path fill="currentColor" d="M22.3977 7.0896h-2.3106V.0676l-7.5094 6.3542V.1577h-1.1554v6.1966L4.4904 0v7.0896H1.6023v10.3976h2.8882V24l6.932-6.3591v6.2005h1.1554v-6.0469l6.9318 6.1807v-6.4879h2.8882V7.0896zm-3.4657-4.531v4.531h-5.355l5.355-4.531zm-13.2862.0676 4.8691 4.4634H5.6458V2.6262zM2.7576 16.332V8.245h7.8476l-6.1149 6.1147v1.9723H2.7576zm2.8882 5.0404v-3.8852h.0001v-2.6488l5.7763-5.7764v7.0111l-5.7764 5.2993zm12.7086.0248-5.7766-5.1509V9.0618l5.7766 5.7766v6.5588zm2.8882-5.0652h-1.733v-1.9723L13.3948 8.245h7.8478v8.087z"/></svg>',
            };
          case "raycast":
            return {
              bg: "#FF6363",
              color: "#FFFFFF",
              svg: '<svg width="10" height="10" viewBox="0 0 24 24" fill="none"><path fill="currentColor" d="M6.004 15.492v2.504L0 11.992l1.258-1.249Zm2.504 2.504H6.004L12.008 24l1.253-1.253zm14.24-4.747L24 11.997 12.003 0 10.75 1.251 15.491 6h-2.865L9.317 2.692 8.065 3.944l2.06 2.06H8.691v9.31H18v-1.432l2.06 2.06 1.252-1.252-3.312-3.32V8.506ZM6.63 5.372 5.38 6.625l1.342 1.343 1.251-1.253Zm10.655 10.655-1.247 1.251 1.342 1.343 1.253-1.251zM3.944 8.059 2.692 9.31l3.312 3.314v-2.506zm9.936 9.937h-2.504l3.314 3.312 1.25-1.252z"/></svg>',
            };
          case "jetbrains":
            return {
              bg: "#111827",
              color: "#FFFFFF",
              svg: '<svg width="10" height="10" viewBox="0 0 24 24" fill="none"><path fill="currentColor" d="M2.345 23.997A2.347 2.347 0 0 1 0 21.652V10.988C0 9.665.535 8.37 1.473 7.433l5.965-5.961A5.01 5.01 0 0 1 10.989 0h10.666A2.347 2.347 0 0 1 24 2.345v10.664a5.056 5.056 0 0 1-1.473 3.554l-5.965 5.965A5.017 5.017 0 0 1 13.007 24v-.003H2.345Zm8.969-6.854H5.486v1.371h5.828v-1.371ZM3.963 6.514h13.523v13.519l4.257-4.257a3.936 3.936 0 0 0 1.146-2.767V2.345c0-.678-.552-1.234-1.234-1.234H10.989a3.897 3.897 0 0 0-2.767 1.145L3.963 6.514Zm-.192.192L2.256 8.22a3.944 3.944 0 0 0-1.145 2.768v10.664c0 .678.552 1.234 1.234 1.234h10.666a3.9 3.9 0 0 0 2.767-1.146l1.512-1.511H3.771V6.706Z"/></svg>',
            };
          case "ollama":
            return {
              bg: "#FFFFFF",
              color: "#111827",
              svg: '<svg width="10" height="10" viewBox="0 0 24 24" fill="none"><path fill="currentColor" d="M16.361 10.26a.894.894 0 0 0-.558.47l-.072.148.001.207c0 .193.004.217.059.353.076.193.152.312.291.448.24.238.51.3.872.205a.86.86 0 0 0 .517-.436.752.752 0 0 0 .08-.498c-.064-.453-.33-.782-.724-.897a1.06 1.06 0 0 0-.466 0zm-9.203.005c-.305.096-.533.32-.65.639a1.187 1.187 0 0 0-.06.52c.057.309.31.59.598.667.362.095.632.033.872-.205.14-.136.215-.255.291-.448.055-.136.059-.16.059-.353l.001-.207-.072-.148a.894.894 0 0 0-.565-.472 1.02 1.02 0 0 0-.474.007Zm4.184 2c-.131.071-.223.25-.195.383.031.143.157.288.353.407.105.063.112.072.117.136.004.038-.01.146-.029.243-.02.094-.036.194-.036.222.002.074.07.195.143.253.064.052.076.054.255.059.164.005.198.001.264-.03.169-.082.212-.234.15-.525-.052-.243-.042-.28.087-.355.137-.08.281-.219.324-.314a.365.365 0 0 0-.175-.48.394.394 0 0 0-.181-.033c-.126 0-.207.03-.355.124l-.085.053-.053-.032c-.219-.13-.259-.145-.391-.143a.396.396 0 0 0-.193.032zm.39-2.195c-.373.036-.475.05-.654.086-.291.06-.68.195-.951.328-.94.46-1.589 1.226-1.787 2.114-.04.176-.045.234-.045.53 0 .294.005.357.043.524.264 1.16 1.332 2.017 2.714 2.173.3.033 1.596.033 1.896 0 1.11-.125 2.064-.727 2.493-1.571.114-.226.169-.372.22-.602.039-.167.044-.23.044-.523 0-.297-.005-.355-.045-.531-.288-1.29-1.539-2.304-3.072-2.497a6.873 6.873 0 0 0-.855-.031zm.645.937a3.283 3.283 0 0 1 1.44.514c.223.148.537.458.671.662.166.251.26.508.303.82.02.143.01.251-.043.482-.08.345-.332.705-.672.957a3.115 3.115 0 0 1-.689.348c-.382.122-.632.144-1.525.138-.582-.006-.686-.01-.853-.042-.57-.107-1.022-.334-1.35-.68-.264-.28-.385-.535-.45-.946-.03-.192.025-.509.137-.776.136-.326.488-.73.836-.963.403-.269.934-.46 1.422-.512.187-.02.586-.02.773-.002zm-5.503-11a1.653 1.653 0 0 0-.683.298C5.617.74 5.173 1.666 4.985 2.819c-.07.436-.119 1.04-.119 1.503 0 .544.064 1.24.155 1.721.02.107.031.202.023.208a8.12 8.12 0 0 1-.187.152 5.324 5.324 0 0 0-.949 1.02 5.49 5.49 0 0 0-.94 2.339 6.625 6.625 0 0 0-.023 1.357c.091.78.325 1.438.727 2.04l.13.195-.037.064c-.269.452-.498 1.105-.605 1.732-.084.496-.095.629-.095 1.294 0 .67.009.803.088 1.266.095.555.288 1.143.503 1.534.071.128.243.393.264.407.007.003-.014.067-.046.141a7.405 7.405 0 0 0-.548 1.873c-.062.417-.071.552-.071.991 0 .56.031.832.148 1.279L3.42 24h1.478l-.05-.091c-.297-.552-.325-1.575-.068-2.597.117-.472.25-.819.498-1.296l.148-.29v-.177c0-.165-.003-.184-.057-.293a.915.915 0 0 0-.194-.25 1.74 1.74 0 0 1-.385-.543c-.424-.92-.506-2.286-.208-3.451.124-.486.329-.918.544-1.154a.787.787 0 0 0 .223-.531c0-.195-.07-.355-.224-.522a3.136 3.136 0 0 1-.817-1.729c-.14-.96.114-2.005.69-2.834.563-.814 1.353-1.336 2.237-1.475.199-.033.57-.028.776.01.226.04.367.028.512-.041.179-.085.268-.19.374-.431.093-.215.165-.333.36-.576.234-.29.46-.489.822-.729.413-.27.884-.467 1.352-.561.17-.035.25-.04.569-.04.319 0 .398.005.569.04a4.07 4.07 0 0 1 1.914.997c.117.109.398.457.488.602.034.057.095.177.132.267.105.241.195.346.374.43.14.068.286.082.503.045.343-.058.607-.053.943.016 1.144.23 2.14 1.173 2.581 2.437.385 1.108.276 2.267-.296 3.153-.097.15-.193.27-.333.419-.301.322-.301.722-.001 1.053.493.539.801 1.866.708 3.036-.062.772-.26 1.463-.533 1.854a2.096 2.096 0 0 1-.224.258.916.916 0 0 0-.194.25c-.054.109-.057.128-.057.293v.178l.148.29c.248.476.38.823.498 1.295.253 1.008.231 2.01-.059 2.581a.845.845 0 0 0-.044.098c0 .006.329.009.732.009h.73l.02-.074.036-.134c.019-.076.057-.3.088-.516.029-.217.029-1.016 0-1.258-.11-.875-.295-1.57-.597-2.226-.032-.074-.053-.138-.046-.141.008-.005.057-.074.108-.152.376-.569.607-1.284.724-2.228.031-.26.031-1.378 0-1.628-.083-.645-.182-1.082-.348-1.525a6.083 6.083 0 0 0-.329-.7l-.038-.064.131-.194c.402-.604.636-1.262.727-2.04a6.625 6.625 0 0 0-.024-1.358 5.512 5.512 0 0 0-.939-2.339 5.325 5.325 0 0 0-.95-1.02 8.097 8.097 0 0 1-.186-.152.692.692 0 0 1 .023-.208c.208-1.087.201-2.443-.017-3.503-.19-.924-.535-1.658-.98-2.082-.354-.338-.716-.482-1.15-.455-.996.059-1.8 1.205-2.116 3.01a6.805 6.805 0 0 0-.097.726c0 .036-.007.066-.015.066a.96.96 0 0 1-.149-.078A4.857 4.857 0 0 0 12 3.03c-.832 0-1.687.243-2.456.698a.958.958 0 0 1-.148.078c-.008 0-.015-.03-.015-.066a6.71 6.71 0 0 0-.097-.725C8.997 1.392 8.337.319 7.46.048a2.096 2.096 0 0 0-.585-.041Zm.293 1.402c.248.197.523.759.682 1.388.03.113.06.244.069.292.007.047.026.152.041.233.067.365.098.76.102 1.24l.002.475-.12.175-.118.178h-.278c-.324 0-.646.041-.954.124l-.238.06c-.033.007-.038-.003-.057-.144a8.438 8.438 0 0 1 .016-2.323c.124-.788.413-1.501.696-1.711.067-.05.079-.049.157.013zm9.825-.012c.17.126.358.46.498.888.28.854.36 2.028.212 3.145-.019.14-.024.151-.057.144l-.238-.06a3.693 3.693 0 0 0-.954-.124h-.278l-.119-.178-.119-.175.002-.474c.004-.669.066-1.19.214-1.772.157-.623.434-1.185.68-1.382.078-.062.09-.063.159-.012z"/></svg>',
            };
          case "lmstudio":
            return {
              bg: "#4338CA",
              color: "#FFFFFF",
              svg: '<svg width="10" height="10" viewBox="0 0 24 24" fill="none"><path fill="currentColor" d="M14.025 0c3.492 0 5.237 0 6.571.68a6.24 6.24 0 0 1 2.725 2.724C24 4.738 24 6.484 24 9.975v4.05c0 3.492 0 5.237-.68 6.571a6.24 6.24 0 0 1-2.724 2.725c-1.334.679-3.08.679-6.571.679h-4.05c-3.492 0-5.237 0-6.571-.68A6.24 6.24 0 0 1 .68 20.597C0 19.262 0 17.516 0 14.025v-4.05c0-3.492 0-5.237.68-6.571A6.23 6.23 0 0 1 3.404.68C4.738 0 6.484 0 9.975 0zM7.688 16.313a1.313 1.313 0 0 0 0 2.625h11.625a1.313 1.313 0 0 0 0-2.625zm-3-3.75a1.313 1.313 0 0 0 0 2.624h11.625a1.313 1.313 0 0 0 0-2.624zm3-3.75a1.313 1.313 0 0 0 0 2.624h11.625a1.313 1.313 0 0 0 0-2.624zm-3-3.75a1.313 1.313 0 0 0 0 2.625h11.625a1.313 1.313 0 0 0 0-2.625z"/></svg>',
            };
          case "warp":
            return {
              bg: "#01A4FF",
              color: "#FFFFFF",
              svg: '<svg width="10" height="10" viewBox="0 0 24 24" fill="none"><path fill="currentColor" d="M12.035 2.723h9.253A2.712 2.712 0 0 1 24 5.435v10.529a2.712 2.712 0 0 1-2.712 2.713H8.047Zm-1.681 2.6L6.766 19.677h5.598l-.399 1.6H2.712A2.712 2.712 0 0 1 0 18.565V8.036a2.712 2.712 0 0 1 2.712-2.712Z"/></svg>',
            };
          case "trae":
            return {
              bg: "#0B100F",
              color: "#32F08C",
              svg: '<svg width="10" height="10" viewBox="0 0 24 24" fill="none"><path fill="currentColor" d="M24 20.5H3.5V17H0V3.5h24ZM3.5 17h17V7h-17Zm8.5-5-2.5 2.5L7 12l2.5-2.5Zm7 0-2.5 2.5L14 12l2.5-2.5z"/></svg>',
            };
          case "opencode":
            return {
              bg: "#111827",
              color: "#FFFFFF",
              svg: '<svg width="10" height="10" viewBox="0 0 24 24" fill="none"><path fill="currentColor" d="M22 24H2V0h20zM17 4.8H7v14.4h10z"/></svg>',
            };
          case "kiro":
            return {
              bg: "#6D28D9",
              color: "#FFFFFF",
              svg: '<svg width="10" height="10" viewBox="0 0 24 24" fill="none"><path fill="currentColor" d="M4.594 6.677C6.67-2.226 18.746-2.211 21.16 6.632c.353 1.297 1.725 7.582-1.673 13.747-1.545 2.797-5.841 5.49-6.99 1.883C8.6 25.477 3.315 24.1 5.789 18.609l-.318.143c-3.57 1.305-3.863-1.208-3.173-2.513.45-.84.727-1.335.937-1.897.353-.975.458-1.568.593-2.498.27-1.837.277-3.607.765-5.167zm8.37.01a.92.92 0 00-.81.428c-.217.323-.33.825-.33 1.462 0 .705.15 1.89 1.14 1.89h.008c.757 0 1.214-.705 1.214-1.89 0-.622-.127-1.125-.367-1.455a1.014 1.014 0 00-.855-.435zm4.08 0a.92.92 0 00-.81.428c-.217.323-.33.825-.33 1.462 0 .705.15 1.89 1.14 1.89h.008c.757 0 1.215-.705 1.215-1.89 0-.622-.128-1.125-.368-1.455a1.014 1.014 0 00-.855-.435z"/></svg>',
            };
          case "goose":
            return {
              bg: "#111827",
              color: "#FFFFFF",
              svg: '<svg width="10" height="10" viewBox="0 0 24 24" fill="none"><path fill="currentColor" d="M21.595 23.61c1.167-.254 2.405-.944 2.405-.944l-2.167-1.784a12.124 12.124 0 01-2.695-3.131 12.127 12.127 0 00-3.97-4.049l-.794-.462a1.115 1.115 0 01-.488-.815.844.844 0 01.154-.575c.413-.582 2.548-3.115 2.94-3.44.503-.416 1.065-.762 1.586-1.159.074-.056.148-.112.221-.17.003-.002.007-.004.009-.007.167-.131.325-.272.45-.438.453-.524.563-.988.59-1.193-.061-.197-.244-.639-.753-1.148.319.02.705.272 1.056.569.235-.376.481-.773.727-1.171.165-.266-.08-.465-.086-.471h-.001V3.22c-.007-.007-.206-.25-.471-.086-.567.35-1.134.702-1.639 1.021 0 0-.597-.012-1.305.599a2.464 2.464 0 00-.438.45l-.007.009c-.058.072-.114.147-.17.221-.397.521-.743 1.083-1.16 1.587-.323.391-2.857 2.526-3.44 2.94a.842.842 0 01-.574.153 1.115 1.115 0 01-.815-.488l-.462-.794a12.123 12.123 0 00-4.049-3.97 12.133 12.133 0 01-3.13-2.695L1.332 0S.643 1.238.39 2.405c.352.428 1.27 1.49 2.34 2.302C1.58 4.167.73 3.75.06 3.4c-.103.765-.063 1.92.043 2.816.726.317 1.961.806 3.219 1.066-1.006.236-2.11.278-2.961.262.15.554.358 1.119.64 1.688.119.263.25.52.39.77.452.125 2.222.383 3.164.171l-2.51.897a27.776 27.776 0 002.544 2.726c2.031-1.092 2.494-1.241 4.018-2.238-2.467 2.008-3.108 2.828-3.8 3.67l-.483.678c-.25.351-.469.725-.65 1.117-.61 1.31-1.47 4.1-1.47 4.1-.154.486.202.842.674.674 0 0 2.79-.861 4.1-1.47.392-.182.766-.4 1.118-.65l.677-.483c.227-.187.453-.37.701-.586 0 0 1.705 2.02 3.458 3.349l.896-2.511c-.211.942.046 2.712.17 3.163.252.142.509.272.772.392.569.28 1.134.49 1.688.64-.016-.853.026-1.956.261-2.962.26 1.258.75 2.493 1.067 3.219.895.106 2.051.146 2.816.043a73.87 73.87 0 01-1.308-2.67c.811 1.07 1.874 1.988 2.302 2.34h-.001z"/></svg>',
            };
          case "qwen":
            return {
              bg: "#082DFF",
              color: "#FFFFFF",
              svg: '<svg width="10" height="10" viewBox="0 0 24 24" fill="none"><path fill="currentColor" d="M19.92 2.826h-5.906c0-.251-.065-.503-.195-.727l-.791-1.37A1.454 1.454 0 0 0 11.768 0h-1.58a1.454 1.454 0 0 0-1.26.727L6.506 4.92a1.454 1.454 0 0 0 0 1.455l.791 1.37a1.454 1.454 0 0 0 1.26.727h11.361a1.454 1.454 0 0 0 1.26-.727l.791-1.37a1.454 1.454 0 0 0 0-1.455l-.791-1.37a1.454 1.454 0 0 0-1.26-.727ZM.398 9.906l2.952 5.115a1.454 1.454 0 0 0-.533.533l-.791 1.37a1.454 1.454 0 0 0 0 1.455l.791 1.37a1.454 1.454 0 0 0 1.26.727h4.84a1.454 1.454 0 0 0 1.26-.727l.791-1.37a1.454 1.454 0 0 0 0-1.455L5.287 7.085a1.454 1.454 0 0 0-1.26-.727h-1.58a1.454 1.454 0 0 0-1.26.727l-.791 1.37a1.454 1.454 0 0 0 0 1.455Zm15.894 13.368 2.952-5.115c.218.126.467.195.727.195h1.58a1.454 1.454 0 0 0 1.26-.727l.791-1.37a1.454 1.454 0 0 0 0-1.455L21.18 10.61a1.454 1.454 0 0 0-1.26-.727h-1.58a1.454 1.454 0 0 0-1.26.727l-5.681 9.839a1.454 1.454 0 0 0 0 1.455l.791 1.37a1.454 1.454 0 0 0 1.26.726h1.58a1.454 1.454 0 0 0 1.26-.726Z"/></svg>',
            };
          case "mistral":
            return {
              bg: "#FA520F",
              color: "#FFFFFF",
              svg: '<svg width="10" height="10" viewBox="0 0 24 24" fill="none"><path fill="currentColor" d="M17.143 3.429v3.428h-3.429v3.429h-3.428V6.857H6.857V3.43H3.43v13.714H0v3.428h10.286v-3.428H6.857v-3.429h3.429v3.429h3.429v-3.429h3.428v3.429h-3.428v3.428H24v-3.428h-3.43V3.429z"/></svg>',
            };
          default:
            return {
              bg: "#64748B",
              color: "#FFFFFF",
              svg: '<svg width="8" height="8" viewBox="0 0 16 16" fill="none"><circle cx="8" cy="8" r="3.2" fill="currentColor"/></svg>',
            };
        }
      }

      function createAgentIconEl(agentId, title) {
        const spec = getAgentBadgeSpec(agentId || "generic");
        const iconEl = document.createElement("span");
        iconEl.className = "agent-icon-badge";
        iconEl.style.background = spec.bg;
        iconEl.style.color = spec.color;
        iconEl.innerHTML = spec.svg;
        if (title) iconEl.title = title;
        return iconEl;
      }

      let pollTimer = null;
      let selectedChannel = "__all__";
      let fileStatsMode = "commands";
      let stopped = false;

      function formatTokens(n) {
        const num = Number(n) || 0;
        if (num >= 1000000) return (num / 1000000).toFixed(2) + "M";
        if (num >= 1000) return (num / 1000).toFixed(1) + "k";
        return String(num);
      }

      function renderFileStatsPanel(ch) {
        const ts = ch.tokenStats || {
          commandCount: 0,
          totalInTokens: 0,
          totalOutTokens: 0,
          totalImages: 0,
          topCommands: [],
          agents: [],
        };
        const panel = document.createElement("div");
        panel.className = "file-stats-panel";

        const head = document.createElement("div");
        head.className = "file-stats-head";
        const title = document.createElement("span");
        title.className = "file-stats-title";
        title.textContent = "MCP Token Usage";

        const seg = document.createElement("div");
        seg.className = "file-stats-seg";
        ["commands", "agents"].forEach((mode) => {
          const b = document.createElement("button");
          b.type = "button";
          b.textContent = mode === "commands" ? "Commands" : "Agents";
          b.className = fileStatsMode === mode ? "is-active" : "";
          b.addEventListener("click", () => {
            fileStatsMode = mode;
            fetchStatus();
          });
          seg.appendChild(b);
        });
        head.appendChild(title);
        head.appendChild(seg);
        panel.appendChild(head);

        const totalTok = (ts.totalInTokens || 0) + (ts.totalOutTokens || 0);
        const kpis = document.createElement("div");
        kpis.className = "file-stats-kpis";

        const k1 = document.createElement("div");
        k1.className = "file-stats-kpi";
        k1.innerHTML =
          '<span class="file-stats-kpi-val tabular">~' + formatTokens(totalTok) + ' tok</span>' +
          '<span class="file-stats-kpi-sub tabular">↑' + formatTokens(ts.totalInTokens) + ' in · ↓' + formatTokens(ts.totalOutTokens) + ' out</span>';

        const cmdCount = ts.commandCount || 0;
        const imgSuffix = (ts.totalImages || 0) > 0 ? " · " + ts.totalImages + " img" : "";
        const k2 = document.createElement("div");
        k2.className = "file-stats-kpi";
        k2.innerHTML =
          '<span class="file-stats-kpi-val tabular">' + cmdCount + " " + (cmdCount === 1 ? "cmd" : "cmds") + "</span>" +
          '<span class="file-stats-kpi-sub">' + (cmdCount > 0 ? (ts.lastCommandLabel || "Active session") + imgSuffix : "No activity yet") + "</span>";

        kpis.appendChild(k1);
        kpis.appendChild(k2);
        panel.appendChild(kpis);

        const items = fileStatsMode === "agents"
          ? (Array.isArray(ts.agents) ? ts.agents : [])
          : (Array.isArray(ts.topCommands) ? ts.topCommands : []);

        if (items.length === 0) {
          const empty = document.createElement("div");
          empty.className = "file-stats-empty";
          empty.textContent = "Run any Figma command in this file to see token usage.";
          panel.appendChild(empty);
          return panel;
        }

        const list = document.createElement("div");
        list.className = "file-stats-list";
        const maxTok = Math.max(1, items[0].totalTokens || 1);

        items.forEach((item, idx) => {
          const row = document.createElement("div");
          row.className = "file-stats-row";
          row.title = item.name + ": ×" + item.count + " · ↑" + item.inTokens + " sent / ↓" + item.outTokens + " returned · avg " + (item.avgMs || 0) + "ms";

          const main = document.createElement("div");
          main.className = "file-stats-row-main";

          const left = document.createElement("div");
          left.className = "file-stats-left";
          if (fileStatsMode === "agents") {
            left.appendChild(createAgentIconEl(item.id || "generic", item.name || "MCP Agent"));
          } else {
            const rank = document.createElement("span");
            rank.className = "file-stats-rank" + (idx === 0 ? " is-top" : "");
            rank.textContent = String(idx + 1);
            left.appendChild(rank);
          }

          const name = document.createElement("span");
          name.className = "file-stats-name" + (fileStatsMode === "agents" ? " is-agent" : "");
          name.textContent = item.name || "unknown";
          left.appendChild(name);

          const meta = document.createElement("div");
          meta.className = "file-stats-meta tabular";
          const count = document.createElement("span");
          count.className = "file-stats-count";
          count.textContent = "×" + (item.count || 0);
          const tok = document.createElement("span");
          tok.className = "file-stats-tok";
          tok.textContent = "~" + formatTokens(item.totalTokens || 0);
          meta.appendChild(count);
          meta.appendChild(tok);

          main.appendChild(left);
          main.appendChild(meta);

          const track = document.createElement("div");
          track.className = "file-stats-bar-track";
          const fill = document.createElement("div");
          fill.className = "file-stats-bar-fill";
          fill.style.width = Math.max(5, Math.round(((item.totalTokens || 0) / maxTok) * 100)) + "%";
          const outPct = Math.round(((item.outTokens || 0) / Math.max(1, item.totalTokens || 1)) * 100);
          const barOut = document.createElement("div");
          barOut.className = "file-stats-bar-out";
          barOut.style.width = outPct + "%";
          const barIn = document.createElement("div");
          barIn.className = "file-stats-bar-in";
          barIn.style.width = (100 - outPct) + "%";
          fill.appendChild(barOut);
          fill.appendChild(barIn);
          track.appendChild(fill);

          row.appendChild(main);
          row.appendChild(track);
          list.appendChild(row);
        });

        panel.appendChild(list);
        return panel;
      }

      const el = (id) => document.getElementById(id);

      function applyTheme(theme) {
        const next = theme === "light" ? "light" : "dark";
        document.documentElement.setAttribute("data-theme", next);
        try { localStorage.setItem("figma_relay_theme", next); } catch (_) {}
        el("icon-sun").style.display = next === "dark" ? "block" : "none";
        el("icon-moon").style.display = next === "light" ? "block" : "none";
      }

      try {
        applyTheme(localStorage.getItem("figma_relay_theme") || "dark");
      } catch (_) {
        applyTheme("dark");
      }

      el("btn-theme").addEventListener("click", () => {
        const current = document.documentElement.getAttribute("data-theme") || "dark";
        applyTheme(current === "dark" ? "light" : "dark");
      });

      function formatUptime(sec) {
        const s = Math.max(0, Math.floor(Number(sec) || 0));
        const h = Math.floor(s / 3600);
        const m = Math.floor((s % 3600) / 60);
        const r = s % 60;
        if (h > 0) return h + "h " + m + "m " + r + "s";
        if (m > 0) return m + "m " + r + "s";
        return r + "s";
      }

      function formatAge(ts) {
        if (!ts) return "";
        const s = Math.max(0, Math.floor((Date.now() - ts) / 1000));
        if (s < 60) return s + "s";
        const m = Math.floor(s / 60);
        if (m < 60) return m + "m";
        return Math.floor(m / 60) + "h";
      }

      async function copyText(text, btn, labelEl, originalText) {
        try {
          if (navigator.clipboard && navigator.clipboard.writeText) {
            await navigator.clipboard.writeText(text);
          } else {
            const ta = document.createElement("textarea");
            ta.value = text;
            ta.style.position = "fixed";
            ta.style.left = "-9999px";
            document.body.appendChild(ta);
            ta.select();
            document.execCommand("copy");
            document.body.removeChild(ta);
          }
          btn.classList.add("is-copied");
          if (labelEl) labelEl.textContent = "Copied ✓";
          setTimeout(() => {
            btn.classList.remove("is-copied");
            if (labelEl) labelEl.textContent = originalText;
          }, 1400);
        } catch (_) {}
      }

      function setStatus(state, text) {
        const pill = el("status-pill");
        pill.setAttribute("data-state", state);
        el("status-pill-text").textContent = text;
      }

      const FIGMA_FILE_TYPE_ICONS = {"figjam":"data:image/png;base64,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","slides":"data:image/png;base64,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","figma":"data:image/png;base64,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","draw":"data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAADAAAAAwCAYAAABXAvmHAAAAAXNSR0IArs4c6QAAAARnQU1BAACxjwv8YQUAAAAJcEhZcwAADsMAAA7DAcdvqGQAAAxhSURBVGhDzVh7bJVnGf/OOS0dQ8dU5mWaRYzJZhZMXCIMY8x0bk63ZGKmW3Qu/mOcxBiv0egyiWKiWYzJLr339LSlg17Q9d7Tnpbe6B0G9EApk7a0UEoptPRCr/D4+z3vd9pz2q9XkPmSh/Ol33v5Pbff87yftdKIyWmV90M2HGyRaIgNYx0jrVZcvmqx0mvef8mArHqk1Ygr/ZBYabakU4nbI640B+E7/DrNn5OMKnH7qjC/dnlFotIC2JBaV4WJw4brlHngMJIKnwnMeX6kQAnMcy+pRMYhvCR4THDcYGWZAwKLRb47ZLzqxXNSAOIXK7lMLISoK61OPFQCFo5cMy+qLJ/3YQ73piwa2MRp8VrElWF+aSV32mETu75KAzo+IFsyK+Ur+Q3yHX+rPF7YKB/2leNdhXi4FhZenSc4F78Rg2FDBWwA6xZ40YSGDT6pTNyJ5fKtwibJPt0jF8avS/hoH7wmX86HZ5IrEONYEzLiCjgYdop5bmjoOE9ei3hSaYQ6ACoXV1yB7CpukZq+yzZckVn8ax0clvxzFyV45ar+rXNsTD6RDg+lUvHVRYGGeoiZYrLBtat03UIxLgfdIo6VIVJhzYRi2ZFVLYVdlxQgR+e1Eflja1AeyT4kG7wIm/hi2ZRcIjUXBvT984FWsRJJIIvPcBJ62cqolQ05TWJF5zRDgfV5wOMD+H14zmBilstdSaWyt+mUXL9xQ4ENjE/I7+qDssWL93GlmEOCqES4QNG3iqSwu1fn7ao8AgWQKw5nOIl6CgrEEPuGHHrAVmCtOZBZIa5UxG5suXzhYEDqLs6HS3x7t3w6k9bORyKb0HKnYf4+AE2uli9m1cnY7IyMTE/L1v1kKEho39XkgKMCaxUCiyuU3dUnZGh2VoEHh0flmaJGKFUiVgoBk0KN210ZAO+rkZj4IqnoMeHzZvAslAStsuasloUiFMhdiwKgOmS/mwwAHv9gSqWknOpUIBy+9rNynw9gGM+snFyDZOOvm3UgvR6KlcprR07r/O7xMXkgHYqiPqyJRpdUYCnXcWOISxMWz4ll8uD+SjncP6hARmZmZHcVEiquCIlcL1EsUCg2LF58VorcB3Z6wy+7a07omtmbN+XpYvw9Eblhg59TYE0htJIC2oNgERs7UldcQJ4oaJTzNqefuDoq2/9VAfYpRT6AjRAyViY8kNag88lQagDQ6ktgmxm5qet+Vg/mQZi5fQ2qqBuhNRdC61bAQbixh+DZ2OHAHx86JlM3TLzn9fTJx9PQEqDKunGoWy0JwCj5DAmylJUBK79VID8MNAO8GXta2qBQGeZSUZ6BNcgPKsJ1K/VgixXQBs5hMkBr4qXggMR82dtsYpfj9WP/ETc430IeeBhaOJTNlpVOtoHS6fAKlY7zy8uH3rXtLrK39SQMAWbyHtb5JnSQV1CciijHg5pN4nM/YovEt6wCmkxqAbYF+PVWSRSar4S2bhvCTflVXRBWBfg5APZh9AKo0sNnhIYVVyy/qWuz14n8uZmWB7V66+EtWtycRctzjfZS3IMeJyYNpZBX+GxkaQXwwoCBNbkopVo2oUAdOHtOAYzP3JAXEApkElZgd1pk8aHVNNwyYP3YQtnT1K7rOH5fT8tTaRu4nmXOM2djDRM6niEJAVGw6HGuUYhzjCJLK6AAsIiap9TIvd5CKUacc1yenJCvFyKe45GsYBUyEhXQNpnJrQfhGeHmARv943iHrmPo7K5FpUUoKXg1EGOedExAWAMC2IJ+6CcVJyTxZLcktXfJrlK2F4VaN+aUtGVZBZiMVkq5bEkNSFWv6Wd6x8blS7mYg8Tj3JCXNPkZv2Aqtw8W9AVkQ2IRAJhwm0Zx+xGBxAMI8wmAPZyLZzd7+kT0Rkkl8ova43JuJLJT5fhDC7yG/cLxragALxn3Z/ilasC0BWeGx+TzBxAq8RAsMkwBq0E8qZgPhXkhocc+gAYt+2yXrhuZnpXvFoKFWBtQwNw8GEmqYceakBCQh7IqJHDeVGSOmr4B+fnhNvlLc4dMorZMzszKg9noo5CHq1NAgZTJN4tadcN2cPzDjGdcOlh9XbSiWp9z8YsmLorP6GM+lFQo+V0XdV3/5JQ8lg+QjGUwShTabBdDhh5D6FmxRfL9ohYZmJjU+WdHxuTFsiPiSUSOxALw60XSZBfJbxTAg4iI1SkAceOwjakVsgsbbs3E33Ep4UXFwyJFsJzLKqsUS4WrAd4vxb0X9MC+sQnZmY1cSSiBp3gYFCFoNH7MASu+QF6pN9WY4+B7PfKpdOQHleX+aMm3vl0mV6Ym4YFpeADreRW18a2ogIJk1ifiQFiWvU/I6iFR/uYab43cnVwkeV2mLe5BdX4kl2xSglgHz1NIq2z60NjFoEeKP2UYjeOV1uPijmMvhHPQpWpBi8uX+KAhgINdfbjRMX9gkNUqoNwbLmEL9cqoPQ42xAZRiG9vR48eduH6ddmeDQvHcg4/EJiCpvcFeGlLil8Kuvt17iji+wdl75r8wJwoeDOKoBIq5dniBlDXDdwpZmVHLs4BjWubEYZjeQWWEwWGXyYhDn+14ZQCGp6akZ3/JgDcgWltKKiFidyeUCGf3ReQxksmpnvHJ+VredgjFiHDCxEqvYKHx7fh/nAelyCOV5vbcQbqAqzPcA3HsVgBTa75CU6irTHaA+0scdhXUROmQPI38e97pdgDlxoPDUEl2QPxGa3G9qxa6UCScpy4Mizb9iNJcdG3MtGCUAHWAih9H8ijeeCKzivo7gMdAzxCWVsLAg7HsqQCC0MmTDT+7Y7xHoRDy+A1Pey1ox0KlGDY//ATCYuPhUvL0yUNKICmhau8MCifTAfLIA+ifPXYD9TKpEYB24j179gMdnx4CA0ivxux6DEHCf5WFLD/xkX6uQSM8xLusBxtQ0OyGYXInWxaYhc2tZKxefw78svqoPb8HAfOXJR7kgE+md0nwo/daga8wNDAbSzlpKkdfcijbfsZdqzwODMEnmwXhml9IcTY52YJfsl+77we+FMUHQvcHa29Ct+Vyb0pJZIUnL+l/f3YafGQInEPJiCGRBQ9xM8vaEv2NAV1HhP78Tzc2BLK8R6G4Hl6JmSBYW9BAbAKKmjleVOln2KxQuzTYmzUnshrlCODQ/puAoBermRugAa9qCFKAOifGNdUFkn8QsVRncvbxYulvNHhjoAzlL1C4B1kXSGklZeWQ1P2hu1yf1e/PJpVJU/6G+EV1gLzOaV1YEh2HsTcWDZwyA1tOfAL8G4owsr+aFaNDKNQcfy6/pRYb7JgYg7ywoM1EQrcLg+42G16y+WhA345N7q4+RqdnpG/tZyVTan0SgCAUZx4IdKrJcKD4GH9jyDsGgaHdY23vcemS+zP70ssZmjyzGcWAHXEsg4FTEyy6wQQMMnDORWS3dEnwaFRqeu/Kn9t7ZDP7cccXGIsWNxU8BqJTiWPY3/7yshe50+NptK2XRmRzfzAmwpF+XkRdSMaN7znypvlAe7F1pxg+VU6DMv6FLBFPUGOx0FM2k2ppRJFhkFyh7pGnUOFI9ZhDVjnYwDZw2IFgvp2EeI+0Y+Yb8R+VXIXkjqt3bQa/zzdqf0RPehiwkfstZQCTjkQIVxIboaQApUtaN3Q55N58IsUYGgkl8kzfrQKGDX9lwGarTYMAaAfxX0it9O0JdcQik8VYG+GIhQwXWzYXhEK8L81eCCk5BxQKOXmhvgNB09ZtA7XxOcDxxRkdW+/xCDcNnqL5DlU8jNXR/TvlyYm5EmlU1MzXFRwyToAD+qnxbCXaxJbGTZb+nV64fswUepEiH0ms0r6pwz7HAVbBa8ymU3Bq7s4KNuy4VkoqmHKnFkAXsU2jmKPzsGFYeGE/4UQCKzGmH+25LB0jo4raI6TUOK3h4Nyt9eu1gxT9arDPhB+ZGMIK3Ydeil3nny7xLQFeGY7gpi/H9Z9rLBJduTVymbGOloSesiVYb4XmW9MtizMTdYJ/s6NO6IAv2KwUAEkb2ipODMZIUJBCEYpKL4jVS9fifWGR4+GD/bl+kGKLx0X3aKwmLE2qCcIlPEN0XcMLygEMjEJyr+FrV0oC8FzuNJZNEhZDgv+38RJAR18QQvZSizvxjsj5sOAjSWU2MuO0AK7KIVvFHpeKE7vTD+/8vvweRHvNJyMaJ9E8OzFVj00Zu0YveNCUgkRC5lpLcAXjOjcIxKd2woJ/TqJ0zv+bbm1offh88LfHUWhOrICcMv6L5Qh9WpKAtG/AAAAAElFTkSuQmCC","make":"data:image/png;base64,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","dev":"data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAADAAAAAwCAYAAABXAvmHAAAAAXNSR0IArs4c6QAAAARnQU1BAACxjwv8YQUAAAAJcEhZcwAADsMAAA7DAcdvqGQAAAm+SURBVGhDzVhtTJXnGX7PAVnqXJcsMavtsqzZfnWr/bORuh9bhCKCHLC6qox11M0tzVq7rsZkzbKPH9uiAgcQOBwBHXBgJXXEOtBkP9YJ6sBuyX6s1Vq7ZZmis9quAmLl69513c/z0pfD+8rhy+4lV17O83lf93M993M/rzPbk9GyVRTN9u0HvzpvWVC9W+5X37JNy60Z83gaHhenYaMF//f+ToZfXXJ/b51b5pYn13vrNkoojnfKzwE0VmCA/xdYQqE43nd6QjA85DfARw0YHo49Lmkx2FcftBoHiiRMhmTrN8gCQccQnCOt3r9NMDYBm61tGyVcXzSThC4P2fkOsEhohAcBdZRffYoIwdnWbPuwgsYvMYG0ODxZFwFy8RtG+LRJBdzU0/cDK2C8FiY1XjzQQQXyuYbvyZr2XRKuw+8FyDVEZ/DJOLTFDMRQ5dNw0RCPSFrlBvnDv/8uEyLySGKnOLV5/m1TwiZJT8D2jIN3gQDHhmxWtz4jo5OTcuODm/KZg99F2Qb/9inBJeCugG+jRYA6BqjMlhd7fgPfi3ScOyFOdN0CnXZXCRRBPhE5femsEtjWvReEHkOdT/uUMR8CaKfxnBuIsbmhCL9hYMNmfeuRb9syIISQBqSpfPJkdcuzMjY5Ie+O3JCVTd+C/iEfpgloy7AasmM7jfY9K+ZBwDuZU5evGk7D7zAJuTmMtz2M15gdfUx2nzyk3u8412vkg6in5wE2N8dyDzgtS8meuRCwng0z1MJDzv58+Wzjd2RV43at4+Hk9b7BJrTnuwDyKZBTl15XAk8cL1P56AohNfhUvEQ+3/w0yhCRmrBiKFMSXNlp4yUjRQK6nDogAW9WZctXW3fJxeF35a/X/ymf3P8EyiMzlp0y03OlNkdWJ56V0YkxeWdkWFbFS+H9fF05Gp049ye5MXZbtnftE6ciG7ZQlnacOzp2FgLqIQINiTTmH9VrZU3iBfnPzRvqzc63euWe6kK0Zx6V5DEdE30qsqaiT/ubkE85Nm9TocmHqvLkF6fbtW4cf091V6A96jkeJWbH8d8TKRIIx2EEvMJlf7RtF4x/XyfsvNAvn6iG9uMFuuRm2T3gmCAdqo5IzxUjn5Jj5bqCJGucA/LRPNn755e1fhJ/pcdAojwL9UWSDpKEn32zS4gGAer5irWS2faCXLWeP0rjK1FfCynAU4TTwI3s6U/U5MvDrc+pfK6ODMqnDyD6IJ0wZDfLMqTITj02cdk6+XX/73TsCZLoBtGytbon0plCJztHEUDA3YxmBfB/ZY6VzX91gqNv98nyKrRFaOTmdbhCdsDpcR11jD69Ldqv7XyPRh8TZdgWobce0uQclkRZn1mJMdDY0YXNXs49AQK0h2PSzilb/QioARgQvxkNnMosyYTxV24O6sBH3qLnYXAsz2xC7YN2OuCHMB7D4VVVID0D57Xv1u49kE/OFEl1jhpvPRwDifJ1srfvsLafmBTZ3h1VOTmNkCLaUU7cF2ZPBKyA2TwYGFpd0/pDGRgxmu+CbD5eBc/FELPZjpN6+nmhBkFeTNhGJ8flGlZvZQPkU1dgyVnwf0BXW8NmgZLYZ0mAgzzVBTkpCRBAO3WczhskIb6rciGbH8nAsJFNJ2SzQj2fC8Ph2RhuR5RMAAEFos2Pe5q1f+LcqyonPTNowIz2LN9sIhNCslOWI786Y+Q0itO7lCQg5alTmmfRNAJaYBHbIA8e2iEDt4znO872Qgo49qH5NJ0IRNxUYsoAA9Uq60iyKl963dznOOVjCST1UaDcHHpcWfTnnihfK7/seUn7M/3OO/wTrCocqCvFtkEEYOiDTTvk6qDx/stnT8ryMiwtpJOmE6ANo46PJ1Wf1DXy/C8mnpbbmvsMQj4lKNsAHVsPJkOJ0TkkQgdhvn3Z8vOe36oN40D24Z8iqjEI+BGYJiHE5v3r5dHm5+Xi0HUd4MiFM7IiinpGHpeAO7kHJoLBgGiO7D7RpH1fOn9SN2/YhkNfCbGcG5T5VCNWGxLaYyU0PjEuxYxI0fVKPozINcseQA7DZcKSZzbvlMvD7+lAR7CJl1fBOGxOjR6+hpAA4jxzn4tvaL8tjOlu7hNEQPtSesb48r5O7TuObfztLqTeFV9DGziW6Uk9wq+OEUBAl5MT8X9MnImD6NKwPX3fPiPL92Oi2vXwFt781KFyouFoTynW5OLwws1rYkIPr/vrEX3iWDlM6CWtiSHngUe5gXXlEPf39nfoXMZ4eB6piBo/pX0XQQSSUblOvpxAOEXyxufohb8gnKIcEYmntHqDBDCGSgBG7Dx9UNt2aO6Tg/S7EKs6nYDrKF1tnM5sV9ZvPD+Kbfskk7sypBQqVzrL01cxGwHXq7isONEsJcEMlM/RC6/JPTXwGEiYyw3bsR82YTQir1428ik+BiOof9TrCrhj8ze8rpGnEcbjFN7TbzUPz3+TORNTCXsKp8cWQEA93IgBEMczIQ13T7wCOd1bDXJ1hUZuBKLPQ23PyRhT51tDch9znxgOL0yWTEARR9/yPNljNT+BqFVyHKQRQhkQ6Bwl6auQVAi4qwAoEZJIPC8DQ4ZEJ1Yio4Y65tcFrAiSvt328Go/D/lU3OHizptYda78rM/E+rFJaP73xnjaMy3czotAMtQTMKY6S74CEv8aekf+du0fsqLuGzCGBJDjI/c5ZQ+vrZQPT88AAtzEDg7IlrN/lPdHR6SEmmfKgDk0VPr0mY65ENDVsJGDnkakWdVYKg80lEqoLiLLaExsvTyMm9dt5D7Xbw3KA5QPv/t4N+60Mc17ZW2xfOHQ9+EYxnmOD8OYZget3BTmRIAwmmTHMEkgMWP04AVfT0d478UT5uaVwE2NqbNGkEACvEfwDSnhlDftaDzm8GYGgZirhHxgjn+SikgYcjgx8KYSKLbffbgBde/49F04FoGAflJhX+Qoq9t2ygc49q8h+twffxJeRe6D+qUn4H4b9W00G4yknOjXcXE3333a3zilhx/rmd8ESmjBWAwC7FdfKB+richrl83Naxu/LODgY+a6dMYDSGXSE1sXJiFDICL3xrbI60NX5NLIe3Ifcx+mBjzB/fosFlwC+tCQWcPWTPBuoFdBnMYPNT8jX2r5AbQfQWTidyR+8PLvtziAdKeeeRLQ415jN34z5tfl6/8kph+llhReAng44YcX5rnBG2k08vD/+coyBeh8Mx7ryaULe4uHEK+dfo9+ZFLP8QSdu6SWDLTFtcfX+96Huib0IuEZ5KOEqoL2AKk+/HxiNijZm0/edxXWkfqBeC6GJz/LWoslvWWbLCNaA+BX5y0LqnfLfeozWooV1oyAx3H+B/ziuEja6Wg1AAAAAElFTkSuQmCC","sites":"data:image/png;base64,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","buzz":"data:image/png;base64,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"};

      const FIGMA_FILE_TYPE_LABELS = {
        figma: "Figma Design",
        figjam: "FigJam",
        slides: "Figma Slides",
        draw: "Figma Draw",
        make: "Figma Make",
        dev: "Figma Dev Mode",
        sites: "Figma Sites",
        buzz: "Figma Buzz",
      };

      function createFileTypeIconEl(editorType, size = 16, className = "layer-icon") {
        const key = String(editorType || "figma").toLowerCase();
        const resolved = FIGMA_FILE_TYPE_ICONS[key] ? key : "figma";
        const wrap = document.createElement("span");
        wrap.className = className;
        wrap.title = FIGMA_FILE_TYPE_LABELS[resolved] || "Figma Design";
        const img = document.createElement("img");
        img.src = FIGMA_FILE_TYPE_ICONS[resolved];
        img.width = size;
        img.height = size;
        img.alt = wrap.title;
        img.style.display = "block";
        img.style.width = size + "px";
        img.style.height = size + "px";
        img.style.borderRadius = Math.round(size * 0.23) + "px";
        wrap.appendChild(img);
        return wrap;
      }

      function renderTree(channels) {
        const tree = el("channel-tree");
        tree.innerHTML = "";
        el("sidebar-count").textContent = String(channels.length);

        const allBtn = document.createElement("button");
        allBtn.type = "button";
        allBtn.className = "layer-item" + (selectedChannel === "__all__" ? " is-selected" : "");
        allBtn.innerHTML =
          '<span class="layer-icon"><svg width="12" height="12" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.6"><rect x="2" y="2" width="5" height="5" rx="1"/><rect x="9" y="2" width="5" height="5" rx="1"/><rect x="2" y="9" width="5" height="5" rx="1"/><rect x="9" y="9" width="5" height="5" rx="1"/></svg></span>' +
          '<span class="layer-text"><span class="layer-name">All Channels</span><span class="layer-sub">Overview</span></span>' +
          '<span class="layer-badge tabular">' + channels.length + "</span>";
        allBtn.addEventListener("click", () => {
          selectedChannel = "__all__";
          fetchStatus();
        });
        tree.appendChild(allBtn);

        channels.forEach((ch) => {
          const btn = document.createElement("button");
          btn.type = "button";
          btn.className = "layer-item" + (selectedChannel === ch.channel ? " is-selected" : "");

          const icon = createFileTypeIconEl(ch.editorType);

          const textWrap = document.createElement("span");
          textWrap.className = "layer-text";
          const name = document.createElement("span");
          name.className = "layer-name";
          name.textContent = ch.documentName || "Untitled Document";
          const sub = document.createElement("span");
          sub.className = "layer-sub";
          sub.textContent = ch.channel;
          textWrap.appendChild(name);
          textWrap.appendChild(sub);

          const badge = document.createElement("span");
          badge.className = "layer-badge tabular";
          badge.textContent = String(ch.agentCount || 0);

          btn.appendChild(icon);
          btn.appendChild(textWrap);
          const chAgents = Array.isArray(ch.agents) ? ch.agents : [];
          if (chAgents.length > 0) {
            const seenIds = new Set();
            const iconsWrap = document.createElement("span");
            iconsWrap.className = "layer-agent-icons";
            for (const ag of chAgents) {
              const agId = ag.id || "generic";
              if (seenIds.has(agId)) continue;
              seenIds.add(agId);
              iconsWrap.appendChild(createAgentIconEl(agId, ag.name || "MCP Agent"));
              if (seenIds.size >= 3) break;
            }
            btn.appendChild(iconsWrap);
          }
          btn.appendChild(badge);
          btn.addEventListener("click", () => {
            selectedChannel = ch.channel;
            fetchStatus();
          });
          tree.appendChild(btn);
        });
      }

      function renderChannels(channels, port) {
        const container = el("channel-cards");
        container.innerHTML = "";
        const visible = selectedChannel === "__all__"
          ? channels
          : channels.filter((c) => c.channel === selectedChannel);

        el("channels-summary").textContent = channels.length + " active";
        if (selectedChannel !== "__all__" && visible.length === 1) {
          el("frame-title").textContent = visible[0].documentName || visible[0].channel;
        } else {
          el("frame-title").textContent = "Relay Overview";
        }

        if (visible.length === 0) {
          const empty = document.createElement("div");
          empty.className = "empty-state";
          empty.innerHTML =
            '<div class="empty-icon"><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="3" width="18" height="18" rx="2"/><path d="M9 9h6v6H9z"/></svg></div>' +
            '<div class="empty-title">No Figma plugin connected</div>' +
            '<div class="empty-sub">Open the <strong>AI Talk to Figma</strong> plugin in Figma Desktop. It connects automatically to <span class="mono">ws://localhost:' + port + "</span>.</div>";
          container.appendChild(empty);
          return;
        }

        visible.forEach((ch) => {
          const card = document.createElement("div");
          const hasThumb = Boolean(ch.hasThumbnail);
          card.className = "channel-card" + (hasThumb ? "" : " no-thumb") + (selectedChannel === ch.channel ? " is-highlighted" : "");

          if (hasThumb) {
            const thumbWrap = document.createElement("div");
            thumbWrap.className = "channel-thumb-wrap";
            const img = document.createElement("img");
            img.className = "channel-thumb";
            img.alt = (ch.documentName || ch.channel) + " preview";
            img.loading = "lazy";
            img.src = "/thumbnail/" + encodeURIComponent(ch.channel) + (ch.thumbnailUpdatedAt ? "?t=" + ch.thumbnailUpdatedAt : "");
            img.addEventListener("error", () => {
              thumbWrap.remove();
              card.classList.add("no-thumb");
            });
            thumbWrap.appendChild(img);
            card.appendChild(thumbWrap);
          }

          const body = document.createElement("div");
          body.className = "channel-card-body";

          const top = document.createElement("div");
          top.className = "channel-card-top";

          const titleRow = document.createElement("div");
          titleRow.className = "doc-title-row" + (selectedChannel === "__all__" ? " is-clickable" : "");
          if (selectedChannel === "__all__") {
            titleRow.title = "View token stats for " + (ch.documentName || ch.channel);
            titleRow.addEventListener("click", () => {
              selectedChannel = ch.channel;
              fetchStatus();
            });
          }
          const docIcon = createFileTypeIconEl(ch.editorType, 20, "doc-icon");
          docIcon.style.background = "transparent";
          const docName = document.createElement("span");
          docName.className = "doc-name";
          docName.textContent = ch.documentName || "Untitled Document";
          titleRow.appendChild(docIcon);
          titleRow.appendChild(docName);

          const queuePill = document.createElement("span");
          const busy = Boolean(ch.isProcessing) || (ch.queueDepth || 0) > 0;
          queuePill.className = "queue-pill tabular " + (busy ? "is-busy" : "is-idle");
          queuePill.textContent = busy
            ? "Processing · Q:" + (ch.queueDepth || 0)
            : "Idle · Q:0";

          top.appendChild(titleRow);
          top.appendChild(queuePill);

          const meta = document.createElement("div");
          meta.className = "channel-meta-row";

          const copyBtn = document.createElement("button");
          copyBtn.type = "button";
          copyBtn.className = "copy-chip";
          const copyLabel = document.createElement("span");
          copyLabel.textContent = ch.channel;
          const copyHint = document.createElement("span");
          copyHint.style.fontFamily = "var(--sans)";
          copyHint.style.fontSize = "10px";
          copyHint.style.color = "var(--text-tertiary)";
          copyHint.textContent = "Copy";
          copyBtn.appendChild(copyLabel);
          copyBtn.appendChild(copyHint);
          copyBtn.title = "Copy: Connect to Figma, channel " + ch.channel;
          copyBtn.addEventListener("click", () => {
            copyText("Connect to Figma, channel " + ch.channel, copyBtn, copyHint, "Copy");
          });

          const agentsWrap = document.createElement("div");
          agentsWrap.className = "agents-wrap";
          const agents = Array.isArray(ch.agents) ? ch.agents : [];
          if (agents.length === 0) {
            const none = document.createElement("span");
            none.style.fontSize = "10px";
            none.style.color = "var(--text-tertiary)";
            none.textContent = "No agents joined";
            agentsWrap.appendChild(none);
          } else {
            agents.forEach((ag) => {
              const badge = document.createElement("span");
              badge.className = "agent-badge";
              badge.appendChild(createAgentIconEl(ag.id || "generic", ag.name || "MCP Agent"));
              const name = document.createElement("span");
              name.textContent = ag.name || "MCP Agent";
              badge.appendChild(name);
              if (ag.connectedAt) {
                const age = document.createElement("span");
                age.className = "agent-age tabular";
                age.textContent = formatAge(ag.connectedAt);
                badge.appendChild(age);
              }
              agentsWrap.appendChild(badge);
            });
          }

          meta.appendChild(copyBtn);
          meta.appendChild(agentsWrap);
          body.appendChild(top);
          body.appendChild(meta);
          if (ch.tokenStats && ch.tokenStats.commandCount > 0) {
            const ts = ch.tokenStats;
            const totalTok = (ts.totalInTokens || 0) + (ts.totalOutTokens || 0);
            const strip = document.createElement("div");
            strip.className = "channel-stats-strip tabular";
            const imgStr = (ts.totalImages || 0) > 0 ? " +" + ts.totalImages + "img" : "";
            strip.innerHTML =
              "<strong>~" + formatTokens(totalTok) + " tok" + imgStr + "</strong>" +
              " · ↑" + formatTokens(ts.totalInTokens) + " in" +
              " · ↓" + formatTokens(ts.totalOutTokens) + " out" +
              " · " + ts.commandCount + (ts.commandCount === 1 ? " cmd" : " cmds");
            body.appendChild(strip);
          }
          card.appendChild(body);
          container.appendChild(card);

          if (selectedChannel !== "__all__" && visible.length === 1) {
            container.appendChild(renderFileStatsPanel(ch));
          }
        });
      }

      function renderData(data) {
        const stats = data.stats || {};
        const queue = data.queue || {};
        const allChannels = Array.isArray(queue.channels) ? queue.channels : [];
        // Show only channels with an active Figma plugin (even if 0 agents are connected)
        const channels = allChannels.filter((c) => (c.pluginCount || 0) > 0);
        const port = data.port || ${safePort};

        if (selectedChannel !== "__all__" && !channels.some((c) => c.channel === selectedChannel)) {
          selectedChannel = "__all__";
        }

        setStatus("running", "Live");
        el("last-updated").textContent = "Updated " + new Date().toLocaleTimeString();

        el("kpi-plugins").textContent = String(queue.pluginCount || 0);
        el("kpi-plugins-sub").textContent = channels.length + (channels.length === 1 ? " channel open" : " channels open");
        el("kpi-agents").textContent = String(queue.agentCount || 0);
        el("kpi-pending").textContent = String(queue.pendingRequests || 0);
        el("kpi-pending-sub").textContent = "Max depth " + (stats.queueDepthMax || 0);
        const totalMsg = (stats.messagesReceived || 0) + (stats.messagesSent || 0);
        el("kpi-messages").textContent = String(totalMsg);
        el("kpi-messages-sub").textContent = (stats.messagesReceived || 0) + " in · " + (stats.messagesSent || 0) + " out · " + (stats.errors || 0) + " err";

        const ver = data.version || (data.update && data.update.currentVersion) || "";
        el("prop-version").textContent = ver ? "v" + String(ver).replace(/^v/i, "") : "—";

        const updatePill = el("update-pill");
        if (updatePill) {
          if (data.update && data.update.hasUpdate && data.update.releaseUrl && data.update.latestVersion) {
            updatePill.textContent = "↑ " + data.update.latestVersion;
            updatePill.href = data.update.releaseUrl;
            updatePill.title = "Update available: v" + (data.update.currentVersion || "") + " → " + data.update.latestVersion;
            updatePill.style.display = "inline-flex";
          } else {
            updatePill.style.display = "none";
          }
        }
        el("prop-port").textContent = String(port);
        el("prop-pid").textContent = data.pid ? String(data.pid) : "—";
        el("prop-uptime").textContent = formatUptime(data.uptime);
        el("prop-idle").textContent = data.idleTimeoutMs > 0 ? Math.round(data.idleTimeoutMs / 1000) + "s" : "Disabled";

        el("prop-total-conn").textContent = String(stats.totalConnections || 0);
        el("prop-active-conn").textContent = String(stats.activeConnections || 0);
        el("prop-queued").textContent = String(stats.queuedCommands || 0);
        el("prop-max-depth").textContent = String(stats.queueDepthMax || 0);
        el("prop-unicast").textContent = String(stats.unicastResponses || 0);
        el("prop-errors").textContent = String(stats.errors || 0);
        el("prop-errors").className = "prop-well tabular" + ((stats.errors || 0) > 0 ? " is-err" : "");
        el("prop-blocked").textContent = String(stats.blockedCommands || 0);
        el("prop-stale").textContent = String(stats.cleanedStaleRequests || 0);

        el("json-body").textContent = JSON.stringify(data, null, 2);

        renderTree(channels);
        renderChannels(channels, port);
      }

      async function fetchStatus() {
        if (stopped) return;
        try {
          const res = await fetch("/status?format=json&ui=1", { cache: "no-store" });
          if (!res.ok) throw new Error("HTTP " + res.status);
          const data = await res.json();
          renderData(data);
        } catch (err) {
          setStatus("stopped", "Offline");
          el("last-updated").textContent = "Relay unreachable";
        }
      }

      function schedulePolling() {
        if (pollTimer) { clearInterval(pollTimer); pollTimer = null; }
        if (!stopped && !document.hidden) {
          pollTimer = setInterval(fetchStatus, 2000);
        }
      }

      document.addEventListener("visibilitychange", () => {
        if (document.hidden) {
          if (pollTimer) { clearInterval(pollTimer); pollTimer = null; }
        } else if (!stopped) {
          fetchStatus();
          schedulePolling();
        }
      });

      function syncDockViewState() {
        const jsonOpen = el("json-drawer").classList.contains("is-open");
        el("btn-dock-overview").classList.toggle("is-active", !jsonOpen);
        el("btn-dock-overview").setAttribute("aria-selected", String(!jsonOpen));
        el("btn-dock-json").classList.toggle("is-active", jsonOpen);
        el("btn-dock-json").setAttribute("aria-selected", String(jsonOpen));
        el("btn-json-toggle").setAttribute("aria-expanded", String(jsonOpen));
      }

      function toggleJsonDrawer(forceState) {
        const drawer = el("json-drawer");
        const nextOpen = typeof forceState === "boolean" ? forceState : !drawer.classList.contains("is-open");
        drawer.classList.toggle("is-open", nextOpen);
        syncDockViewState();
        if (nextOpen) {
          drawer.scrollIntoView({ behavior: "smooth", block: "nearest" });
        }
      }

      function triggerManualRefresh() {
        stopped = false;
        const btn = el("btn-refresh");
        btn.classList.remove("is-spinning");
        void btn.offsetWidth;
        btn.classList.add("is-spinning");
        setTimeout(() => btn.classList.remove("is-spinning"), 520);
        fetchStatus();
        schedulePolling();
      }

      el("btn-dock-overview").addEventListener("click", () => {
        selectedChannel = "__all__";
        toggleJsonDrawer(false);
        fetchStatus();
      });

      el("btn-dock-json").addEventListener("click", () => toggleJsonDrawer());

      el("btn-refresh").addEventListener("click", triggerManualRefresh);

      el("btn-json-toggle").addEventListener("click", () => toggleJsonDrawer());

      document.addEventListener("keydown", (e) => {
        if (e.ctrlKey || e.metaKey || e.altKey) return;
        const tag = e.target && e.target.tagName ? e.target.tagName.toLowerCase() : "";
        if (tag === "input" || tag === "textarea" || tag === "select") return;
        const key = e.key.toLowerCase();
        if (key === "escape") {
          el("stop-popover").classList.remove("is-open");
        } else if (key === "r") {
          triggerManualRefresh();
        } else if (key === "j") {
          toggleJsonDrawer();
        } else if (key === "t") {
          el("btn-theme").click();
        }
      });

      document.querySelectorAll(".cmd-btn").forEach((btn) => {
        const tag = btn.querySelector(".cmd-tag");
        btn.addEventListener("click", () => {
          copyText(btn.getAttribute("data-copy") || "", btn, tag, "Copy");
        });
      });

      const popover = el("stop-popover");
      el("btn-stop").addEventListener("click", (e) => {
        e.stopPropagation();
        popover.classList.toggle("is-open");
      });
      el("btn-stop-cancel").addEventListener("click", () => popover.classList.remove("is-open"));
      document.addEventListener("click", (e) => {
        if (!popover.contains(e.target) && e.target !== el("btn-stop")) {
          popover.classList.remove("is-open");
        }
      });
      el("btn-stop-confirm").addEventListener("click", async () => {
        popover.classList.remove("is-open");
        try {
          await fetch("/shutdown", { method: "POST" });
          stopped = true;
          schedulePolling();
          setStatus("stopped", "Stopped");
          el("last-updated").textContent = "Relay shut down cleanly";
        } catch (_) {
          setStatus("stopped", "Offline");
        }
      });

      syncDockViewState();
      fetchStatus();
      schedulePolling();
    })();
  </script>
</body>
</html>`;
}
