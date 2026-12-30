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
  <title>Talk to Figma Relay · :${safePort}</title>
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

    .live-dot {
      width: 6px;
      height: 6px;
      border-radius: 50%;
      background: var(--ok);
    }
    .dock-btn:not(.is-active) .live-dot { background: var(--text-tertiary); }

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
          <span id="frame-title">Relay :${safePort}</span>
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
        <span style="display:inline-flex;align-items:center;gap:6px">
          <a id="update-pill" class="update-pill" target="_blank" rel="noopener"></a>
          <span class="mono" style="font-size:10px;color:var(--text-tertiary)" id="inspector-port">:${safePort}</span>
        </span>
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
          <button type="button" class="cmd-btn" data-copy="http://localhost:${safePort}/status?format=json">
            <span>http://localhost:${safePort}/status?format=json</span>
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
      <div class="popover-desc">Disconnects all active Figma plugins and AI agents on port ${safePort}.</div>
      <div class="popover-actions">
        <button type="button" class="btn" id="btn-stop-cancel">Cancel</button>
        <button type="button" class="btn btn-danger" id="btn-stop-confirm">Stop Relay</button>
      </div>
    </div>

    <div class="dock">
      <button type="button" class="dock-btn is-active" id="btn-auto-refresh" title="Toggle 2s auto-refresh">
        <span class="live-dot"></span>
        <span id="auto-refresh-label">Live 2s</span>
      </button>
      <button type="button" class="dock-btn dock-icon-only" id="btn-refresh" title="Refresh now" aria-label="Refresh now">
        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
          <path d="M21 12a9 9 0 1 1-2.64-6.36"/>
          <polyline points="21 3 21 9 15 9"/>
        </svg>
      </button>
      <div class="dock-sep"></div>
      <a class="dock-btn" href="/status?format=json" target="_blank" rel="noopener">Raw JSON</a>
      <button type="button" class="dock-btn dock-icon-only" id="btn-theme" title="Toggle light / dark theme" aria-label="Toggle theme">
        <svg id="icon-sun" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
          <circle cx="12" cy="12" r="4"/>
          <path d="M12 2v2M12 20v2M4.93 4.93l1.41 1.41M17.66 17.66l1.41 1.41M2 12h2M20 12h2M4.93 19.07l1.41-1.41M17.66 6.34l1.41-1.41"/>
        </svg>
        <svg id="icon-moon" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" style="display:none">
          <path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z"/>
        </svg>
      </button>
      <div class="dock-sep"></div>
      <button type="button" class="dock-btn is-danger" id="btn-stop">Stop Relay</button>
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

      let autoRefresh = true;
      let pollTimer = null;
      let selectedChannel = "__all__";
      let stopped = false;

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

          const icon = document.createElement("span");
          icon.className = "layer-icon";
          icon.innerHTML = '<svg width="12" height="12" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.6"><path d="M5 1v14M11 1v14M1 5h14M1 11h14"/></svg>';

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
          el("frame-title").textContent = "Relay :" + port;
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
          titleRow.className = "doc-title-row";
          const docIcon = document.createElement("span");
          docIcon.className = "doc-icon";
          docIcon.innerHTML = '<svg width="13" height="13" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.6"><path d="M4 2h5l3 3v9H4V2z"/><path d="M9 2v3h3"/></svg>';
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
          card.appendChild(body);
          container.appendChild(card);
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

        el("inspector-port").textContent = ":" + port;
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
        if (autoRefresh && !stopped && !document.hidden) {
          pollTimer = setInterval(fetchStatus, 2000);
        }
      }

      document.addEventListener("visibilitychange", () => {
        if (document.hidden) {
          if (pollTimer) { clearInterval(pollTimer); pollTimer = null; }
        } else if (autoRefresh && !stopped) {
          fetchStatus();
          schedulePolling();
        }
      });

      el("btn-auto-refresh").addEventListener("click", () => {
        autoRefresh = !autoRefresh;
        el("btn-auto-refresh").classList.toggle("is-active", autoRefresh);
        el("auto-refresh-label").textContent = autoRefresh ? "Live 2s" : "Paused";
        schedulePolling();
      });

      el("btn-refresh").addEventListener("click", () => {
        stopped = false;
        fetchStatus();
        schedulePolling();
      });

      el("btn-json-toggle").addEventListener("click", () => {
        const drawer = el("json-drawer");
        const open = drawer.classList.toggle("is-open");
        el("btn-json-toggle").setAttribute("aria-expanded", String(open));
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
          autoRefresh = false;
          schedulePolling();
          el("btn-auto-refresh").classList.remove("is-active");
          el("auto-refresh-label").textContent = "Stopped";
          setStatus("stopped", "Stopped");
          el("last-updated").textContent = "Relay shut down cleanly";
        } catch (_) {
          setStatus("stopped", "Offline");
        }
      });

      fetchStatus();
      schedulePolling();
    })();
  </script>
</body>
</html>`;
}
