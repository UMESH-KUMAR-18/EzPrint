#!/usr/bin/env bash
# ==============================================================================
# EzPrint Local Development Launcher (FastAPI Backend + React Native Expo Go)
# Double-click this file (via Git Bash on Windows) or run: ./start.sh
# Optional flag: ./start.sh --tunnel  (use Expo tunnel if LAN Wi-Fi blocks ports)
# ==============================================================================

set -u

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
BACKEND_DIR="$ROOT_DIR/backend"
FRONTEND_DIR="$ROOT_DIR/frontend"
LOG_FILE="$BACKEND_DIR/uvicorn.log"
BACKEND_PORT="${BACKEND_PORT:-8000}"
EXPO_MODE="lan"
BACKEND_PID=""

for arg in "$@"; do
  if [[ "$arg" == "--tunnel" ]]; then
    EXPO_MODE="tunnel"
  fi
done

pause_on_exit() {
  local exit_code=$?
  if [[ $exit_code -ne 0 ]]; then
    echo ""
    echo "[ERROR] Launcher exited with code $exit_code."
    read -r -p "Press Enter to close..." _
  fi
}

cleanup() {
  if [[ -n "$BACKEND_PID" ]] && kill -0 "$BACKEND_PID" 2>/dev/null; then
    echo ""
    echo "Stopping FastAPI backend (PID: $BACKEND_PID)..."
    if command -v taskkill.exe >/dev/null 2>&1; then
      taskkill.exe //PID "$BACKEND_PID" //T //F >/dev/null 2>&1 || true
    fi
    kill "$BACKEND_PID" 2>/dev/null || true
    wait "$BACKEND_PID" 2>/dev/null || true
  fi
}

trap cleanup INT TERM EXIT

find_free_port() {
  local requested_port="$1"
  "$PYTHON_BIN" -c "
import socket, sys
start = int(sys.argv[1])
for port in range(start, start + 50):
    s = socket.socket(socket.AF_INET, socket.SOCK_STREAM)
    try:
        s.bind(('0.0.0.0', port))
        s.close()
        print(port)
        sys.exit(0)
    except OSError:
        s.close()
sys.exit(1)
" "$requested_port" 2>/dev/null
}

detect_lan_ip() {
  local ip=""
  if command -v powershell.exe >/dev/null 2>&1; then
    ip="$(powershell.exe -NoProfile -Command "
      \$cfg = Get-NetIPAddress -AddressFamily IPv4 |
        Where-Object {
          \$_.IPAddress -notlike '127.*' -and
          \$_.IPAddress -notlike '169.254.*' -and
          \$_.PrefixOrigin -in @('Dhcp','Manual')
        } |
        Sort-Object InterfaceMetric |
        Select-Object -First 1 -ExpandProperty IPAddress;
      if (\$cfg) { Write-Output \$cfg }
    " 2>/dev/null | tr -d '\r' | head -n 1)"
  elif command -v ip >/dev/null 2>&1; then
    ip="$(ip route get 1.1.1.1 2>/dev/null | awk '{for(i=1;i<=NF;i++) if($i=="src") print $(i+1)}' | head -n 1)"
  elif command -v ipconfig >/dev/null 2>&1; then
    ip="$(ipconfig getifaddr en0 2>/dev/null || ipconfig getifaddr en1 2>/dev/null || true)"
  fi
  echo "$ip"
}

echo "============================================================"
echo "  EzPrint Development Stack Launcher"
echo "============================================================"

# 1. Ensure .env exists and safely read BACKEND_PORT (handles Windows CRLF edits)
if [[ -f "$ROOT_DIR/.env" ]]; then
  ENV_PORT="$(grep -E '^BACKEND_PORT=' "$ROOT_DIR/.env" | tail -n 1 | cut -d '=' -f2- | tr -d '[:space:]\r\"'\''' || true)"
  if [[ -n "$ENV_PORT" ]]; then
    BACKEND_PORT="$ENV_PORT"
  fi
else
  echo "[WARN] .env not found in project root. Copying from .env.example..."
  cp "$ROOT_DIR/.env.example" "$ROOT_DIR/.env"
fi

# 2. Locate or create Python virtual environment
PYTHON_BIN=""
if [[ -f "$BACKEND_DIR/.venv/Scripts/python.exe" ]]; then
  PYTHON_BIN="$BACKEND_DIR/.venv/Scripts/python.exe"
elif [[ -f "$BACKEND_DIR/.venv/bin/python" ]]; then
  PYTHON_BIN="$BACKEND_DIR/.venv/bin/python"
else
  echo "[INFO] Creating Python virtual environment in backend/.venv..."
  if command -v python >/dev/null 2>&1; then
    python -m venv "$BACKEND_DIR/.venv"
  elif command -v python3 >/dev/null 2>&1; then
    python3 -m venv "$BACKEND_DIR/.venv"
  else
    echo "[ERROR] Python is not installed or not on PATH."
    exit 1
  fi

  if [[ -f "$BACKEND_DIR/.venv/Scripts/python.exe" ]]; then
    PYTHON_BIN="$BACKEND_DIR/.venv/Scripts/python.exe"
  else
    PYTHON_BIN="$BACKEND_DIR/.venv/bin/python"
  fi

  echo "[INFO] Installing FastAPI backend dependencies..."
  "$PYTHON_BIN" -m pip install -r "$BACKEND_DIR/requirements.txt" || exit 1
fi

# 3. Verify frontend node_modules
if [[ ! -d "$FRONTEND_DIR/node_modules" ]]; then
  echo "[INFO] Installing Expo frontend dependencies..."
  (cd "$FRONTEND_DIR" && npm install) || exit 1
fi

# 4. Select an available backend port (handles Windows WinError 10013 / busy ports)
REQUESTED_PORT="$BACKEND_PORT"
FREE_PORT="$(find_free_port "$REQUESTED_PORT" || true)"
if [[ -z "$FREE_PORT" ]]; then
  echo "[ERROR] Could not find an available TCP port starting from $REQUESTED_PORT."
  read -r -p "Press Enter to close..." _
  exit 1
fi
if [[ "$FREE_PORT" != "$REQUESTED_PORT" ]]; then
  echo "[INFO] Port $REQUESTED_PORT is in use or restricted by Windows. Using port $FREE_PORT instead."
  BACKEND_PORT="$FREE_PORT"
fi

# 5. Detect LAN IP so physical devices running Expo Go can reach FastAPI
LAN_IP="$(detect_lan_ip)"
if [[ -n "$LAN_IP" ]]; then
  export REACT_NATIVE_PACKAGER_HOSTNAME="$LAN_IP"
  export EXPO_PUBLIC_API_URL="http://${LAN_IP}:${BACKEND_PORT}/api/v1"
  API_DISPLAY_URL="http://${LAN_IP}:${BACKEND_PORT}"
else
  API_DISPLAY_URL="http://localhost:${BACKEND_PORT}"
fi

# 6. Start FastAPI Backend in background
echo "[1/2] Starting FastAPI backend on 0.0.0.0:${BACKEND_PORT}..."
(
  cd "$BACKEND_DIR" || exit 1
  exec "$PYTHON_BIN" -m uvicorn app.main:app --host 0.0.0.0 --port "$BACKEND_PORT" --reload
) > "$LOG_FILE" 2>&1 &
BACKEND_PID=$!

BACKEND_READY=0
for _ in 1 2 3 4 5 6 7 8 9 10; do
  if ! kill -0 "$BACKEND_PID" 2>/dev/null; then
    break
  fi
  if "$PYTHON_BIN" -c "import urllib.request; urllib.request.urlopen('http://127.0.0.1:${BACKEND_PORT}/api/v1/health', timeout=1)" >/dev/null 2>&1; then
    BACKEND_READY=1
    break
  fi
  sleep 0.5
done

if [[ $BACKEND_READY -ne 1 ]]; then
  echo "[ERROR] FastAPI backend failed to start. Check logs below:"
  cat "$LOG_FILE"
  read -r -p "Press Enter to close..." _
  exit 1
fi

echo "      Backend PID : $BACKEND_PID"
echo "      Swagger Docs: ${API_DISPLAY_URL}/docs"
echo "      Health Check: ${API_DISPLAY_URL}/api/v1/health"
echo "      Backend Logs: backend/uvicorn.log"
echo ""

# 7. Start Expo Metro Bundler in foreground so QR code is shown for Expo Go
echo "[2/2] Starting Expo Go dev server (mode: ${EXPO_MODE})..."
echo "      Ensure your mobile phone and PC are on the SAME Wi-Fi network."
echo "      Scan the QR code below with Expo Go (Android) or Camera app (iOS)."
echo "============================================================"
echo ""

cd "$FRONTEND_DIR" || exit 1
if [[ "$EXPO_MODE" == "tunnel" ]]; then
  npx expo start --tunnel
else
  npx expo start --host lan
fi

EXIT_CODE=$?
if [[ $EXIT_CODE -ne 0 ]]; then
  echo ""
  echo "[ERROR] Expo exited with code $EXIT_CODE."
  read -r -p "Press Enter to close..." _
  exit $EXIT_CODE
fi
