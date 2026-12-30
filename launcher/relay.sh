#!/usr/bin/env bash
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
REPO_DIR="$(cd "$SCRIPT_DIR/.." && pwd)"
PORT="${PORT:-3055}"
STATUS_URL="http://localhost:${PORT}/status"
SHUTDOWN_URL="http://localhost:${PORT}/shutdown"
LOG_FILE="${SCRIPT_DIR}/talk-to-figma-relay.log"
ERR_FILE="${SCRIPT_DIR}/talk-to-figma-relay.err.log"

resolve_bun() {
  if command -v bun >/dev/null 2>&1; then
    command -v bun
    return 0
  fi
  if [ -x "${HOME}/.bun/bin/bun" ]; then
    echo "${HOME}/.bun/bin/bun"
    return 0
  fi
  return 1
}

is_running() {
  if command -v curl >/dev/null 2>&1; then
    curl -sf --max-time 1 "$STATUS_URL" >/dev/null 2>&1
    return $?
  fi
  local bun_bin
  if bun_bin="$(resolve_bun)"; then
    "$bun_bin" -e "fetch('${STATUS_URL}',{signal:AbortSignal.timeout(1000)}).then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))" >/dev/null 2>&1
    return $?
  fi
  return 1
}

cmd_start() {
  if is_running; then
    echo "Relay is already running at ${STATUS_URL}"
    return 0
  fi

  local bun_bin
  if ! bun_bin="$(resolve_bun)"; then
    echo "Error: bun not found in PATH or \$HOME/.bun/bin/bun" >&2
    exit 1
  fi

  if [ ! -f "${REPO_DIR}/dist/socket.js" ]; then
    echo "Error: ${REPO_DIR}/dist/socket.js not found. Run 'bun run build' first." >&2
    exit 1
  fi

  : > "$LOG_FILE"
  : > "$ERR_FILE"

  (
    cd "$REPO_DIR"
    nohup "$bun_bin" run dist/socket.js --port="$PORT" >"$LOG_FILE" 2>"$ERR_FILE" </dev/null &
  )

  local i=0
  while [ $i -lt 35 ]; do
    if is_running; then
      echo "Relay started at ${STATUS_URL}"
      return 0
    fi
    sleep 0.15
    i=$((i + 1))
  done

  echo "Error: relay did not respond at ${STATUS_URL} within 5s. Check ${ERR_FILE}" >&2
  exit 1
}

cmd_stop() {
  if ! is_running; then
    echo "Relay is not running on port ${PORT}."
    return 0
  fi

  if command -v curl >/dev/null 2>&1; then
    curl -sf -X POST --max-time 2 "$SHUTDOWN_URL" >/dev/null 2>&1 || true
  else
    local bun_bin
    if bun_bin="$(resolve_bun)"; then
      "$bun_bin" -e "fetch('${SHUTDOWN_URL}',{method:'POST'}).catch(()=>{})" >/dev/null 2>&1 || true
    fi
  fi

  sleep 0.3
  echo "Stopped relay on port ${PORT}."
}

cmd_status() {
  if command -v curl >/dev/null 2>&1; then
    curl -sf --max-time 2 "$STATUS_URL" || { echo "Relay is not running on port ${PORT}."; exit 1; }
    echo ""
  else
    local bun_bin
    bun_bin="$(resolve_bun)" || { echo "Error: neither curl nor bun found." >&2; exit 1; }
    "$bun_bin" -e "fetch('${STATUS_URL}').then(async r=>{if(!r.ok)process.exit(1);console.log(await r.text())}).catch(()=>{console.log('Relay is not running on port ${PORT}.');process.exit(1)})"
  fi
}

cmd_open() {
  if command -v open >/dev/null 2>&1; then
    open "$STATUS_URL"
  elif command -v xdg-open >/dev/null 2>&1; then
    xdg-open "$STATUS_URL" >/dev/null 2>&1 &
  elif command -v start >/dev/null 2>&1; then
    start "$STATUS_URL"
  else
    echo "Open in your browser: ${STATUS_URL}"
  fi
}

cmd_logs() {
  echo "=== ${LOG_FILE} ==="
  [ -f "$LOG_FILE" ] && tail -n 50 "$LOG_FILE" || echo "(no log file yet)"
  if [ -s "$ERR_FILE" ]; then
    echo "=== ${ERR_FILE} ==="
    tail -n 30 "$ERR_FILE"
  fi
}

case "${1:-help}" in
  start)   cmd_start ;;
  stop)    cmd_stop ;;
  restart) cmd_stop; cmd_start ;;
  status)  cmd_status ;;
  open)    cmd_open ;;
  logs)    cmd_logs ;;
  *)
    echo "Usage: $(basename "$0") {start|stop|restart|status|open|logs}"
    echo "Optional env: PORT=3055"
    ;;
esac
