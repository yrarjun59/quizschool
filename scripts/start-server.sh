#!/usr/bin/env bash
# Start the QuizSchool dev or production server with a port-conflict guard.
#
# If the requested port is already taken, show the listener's PID, command,
# and working directory, then offer to kill it, use another port, or abort.
# Non-interactive runs abort instead of killing or guessing.
#
# Usage:
#   bun run dev
#   bun run start
#   PORT=3001 bun run dev
#   bash scripts/start-server.sh --dev
set -u
set -o pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
MODE="production"
case "${1:-}" in
  --dev|dev) MODE="dev" ;;
esac
PORT="${PORT:-3000}"

if ! [[ "$PORT" =~ ^[0-9]+$ ]] || [ "$PORT" -lt 1 ] || [ "$PORT" -gt 65535 ]; then
  echo "Invalid port: $PORT. Use a number from 1 to 65535." >&2
  exit 2
fi

port_busy() {
  local p="$1"
  if command -v ss >/dev/null 2>&1; then
    ss -tln 2>/dev/null | awk -v p=":$p" '$4 ~ p"$" {found=1} END {exit(found ? 0 : 1)}'
  elif command -v lsof >/dev/null 2>&1; then
    lsof -nP -iTCP:"$p" -sTCP:LISTEN -t >/dev/null 2>&1
  else
    return 1
  fi
}

port_pids() {
  local p="$1"
  if command -v ss >/dev/null 2>&1; then
    ss -tlnp 2>/dev/null \
      | awk -v p=":$p" '$4 ~ p"$" {print}' \
      | sed -n 's/.*pid=\([0-9][0-9]*\).*/\1/p' \
      | sort -u
  elif command -v lsof >/dev/null 2>&1; then
    lsof -nP -iTCP:"$p" -sTCP:LISTEN -t 2>/dev/null | sort -u
  fi
}

describe_listeners() {
  local pids="$1" pid cwd pgid
  if [ -z "$pids" ]; then
    echo "  Process details are not available (it may belong to another user)."
    return
  fi
  for pid in $pids; do
    echo "  PID $pid"
    ps -o pid=,ppid=,lstart=,cmd= -p "$pid" 2>/dev/null | sed 's/^/    /'
    pgid="$(ps -o pgid= -p "$pid" 2>/dev/null | tr -d ' ')"
    if [ -n "$pgid" ]; then
      echo "    process group: $pgid"
    fi
    cwd="$(readlink -f "/proc/$pid/cwd" 2>/dev/null || true)"
    if [ -n "$cwd" ]; then
      echo "    cwd: $cwd"
    fi
  done
}

choose_port() {
  local candidate
  while true; do
    read -r -p "New port (Enter to abort): " candidate
    if [ -z "$candidate" ]; then
      echo "Aborted. Nothing changed."
      exit 0
    fi
    if ! [[ "$candidate" =~ ^[0-9]+$ ]] || [ "$candidate" -lt 1 ] || [ "$candidate" -gt 65535 ]; then
      echo "Enter a port number from 1 to 65535."
      continue
    fi
    if port_busy "$candidate"; then
      echo "Port $candidate is also in use."
      describe_listeners "$(port_pids "$candidate")"
      continue
    fi
    PORT="$candidate"
    break
  done
}

stop_listeners() {
  local pids="$1" pid pgid mypgid alive
  mypgid="$(ps -o pgid= -p $$ 2>/dev/null | tr -d ' ')"
  echo "Stopping PID(s): $pids"
  for pid in $pids; do
    pgid="$(ps -o pgid= -p "$pid" 2>/dev/null | tr -d ' ')"
    if [ -n "$pgid" ] && [ "$pgid" != "1" ] && [ "$pgid" != "$mypgid" ]; then
      echo "  Stopping process group $pgid ($(ps -o cmd= -p "$pgid" 2>/dev/null | cut -c1-80))"
      kill -- "-$pgid" 2>/dev/null || kill "$pid" 2>/dev/null || true
    else
      kill "$pid" 2>/dev/null || true
    fi
  done
  for _ in $(seq 1 20); do
    alive=0
    for pid in $pids; do
      if kill -0 "$pid" 2>/dev/null; then
        alive=1
      fi
    done
    if [ "$alive" -eq 0 ]; then
      break
    fi
    sleep 0.25
  done
  for pid in $pids; do
    if kill -0 "$pid" 2>/dev/null; then
      pgid="$(ps -o pgid= -p "$pid" 2>/dev/null | tr -d ' ')"
      echo "PID $pid did not stop; sending SIGKILL."
      if [ -n "$pgid" ] && [ "$pgid" != "1" ] && [ "$pgid" != "$mypgid" ]; then
        kill -9 -- "-$pgid" 2>/dev/null || true
      else
        kill -9 "$pid" 2>/dev/null || true
      fi
    fi
  done
  sleep 0.5
  if port_busy "$PORT"; then
    echo "Port $PORT is still in use. Another process may have taken it or restarted it."
    echo "Aborting without starting a second server."
    exit 1
  fi
  echo "Port $PORT is free."
}

if [ "$MODE" = "production" ]; then
  if ! command -v bun >/dev/null 2>&1; then
    echo "bun is not installed or not on PATH." >&2
    exit 1
  fi
  if [ ! -f "$ROOT/.next/standalone/server.js" ]; then
    echo "Production build not found at $ROOT/.next/standalone/server.js" >&2
    echo "Run: bun run build" >&2
    exit 1
  fi
else
  if [ ! -x "$ROOT/node_modules/.bin/next" ] && ! command -v next >/dev/null 2>&1; then
    echo "next is not installed. Run: bun install" >&2
    exit 1
  fi
fi

if port_busy "$PORT"; then
  PIDS="$(port_pids "$PORT")"
  echo
  echo "Port $PORT is already in use."
  describe_listeners "$PIDS"
  echo

  if [ ! -t 0 ]; then
    echo "This session is not interactive, so nothing was killed and no port was changed."
    echo "Set PORT=<free-port> and run again, or stop the process above first."
    exit 1
  fi

  if [ -n "$PIDS" ]; then
    echo "Choose:"
    echo "  [k] Kill the existing server and start on port $PORT"
    echo "  [p] Start on a different port"
    echo "  [a] Abort (default)"
    read -r -p "Choice [k/p/a]: " choice
    case "$choice" in
      k|K) stop_listeners "$PIDS" ;;
      p|P) choose_port ;;
      *) echo "Aborted. Nothing changed."; exit 0 ;;
    esac
  else
    echo "Choose:"
    echo "  [p] Start on a different port"
    echo "  [a] Abort (default)"
    read -r -p "Choice [p/a]: " choice
    case "$choice" in
      p|P) choose_port ;;
      *) echo "Aborted. Nothing changed."; exit 0 ;;
    esac
  fi
fi

if [ "$PORT" != "3000" ]; then
  echo
  echo "Note: play.quiz still proxies to 127.0.0.1:3000."
  echo "This server will be at http://<LAN-IP>:$PORT until Apache is updated."
fi

echo
if [ "$MODE" = "dev" ]; then
  if [ "$PORT" != "3000" ]; then
    echo "Note: another dev server on this project can conflict over .next."
  fi
  echo "Starting QuizSchool dev server on 0.0.0.0:$PORT ..."
  echo "Log: $ROOT/dev.log"
  echo "Press Ctrl+C to stop."
  cd "$ROOT"
  NEXT_BIN="$ROOT/node_modules/.bin/next"
  if [ ! -x "$NEXT_BIN" ]; then
    NEXT_BIN="next"
  fi
  "$NEXT_BIN" dev -p "$PORT" 2>&1 | tee dev.log
else
  echo "Starting QuizSchool production server on 0.0.0.0:$PORT ..."
  echo "Log: $ROOT/server.log"
  echo "Press Ctrl+C to stop."
  # The standalone bundle reads .env, .next/static and public relative to its
  # own directory. Running it from the repo root silently loses all three.
  cd "$ROOT/.next/standalone"
  NODE_ENV=production PORT="$PORT" bun server.js 2>&1 | tee "$ROOT/server.log"
fi
