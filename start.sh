#!/usr/bin/env bash
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
WEB_DIR="$ROOT_DIR/web"
PIPELINE_DIR="$ROOT_DIR/pipeline"
DATASET_FILE="$WEB_DIR/public/data/dataset.json"

# Include common user-local tool locations (e.g., uv installed via curl/pipx/cargo)
export PATH="$HOME/.local/bin:$HOME/.cargo/bin:$PATH"

MODE="dev"
FULL_CHECK=0
TEST_ONLY=0
WEB_ONLY=0
PORT="${PORT:-3000}"

usage() {
  cat <<'EOF'
DeepTech-Radar Pre-Start Test Gate & Launcher

Usage:
  ./start.sh [options]

Options:
  --full         Run lint, typecheck, and ruff in addition to unit tests
  --prod         Build and start Next.js in production mode (default: dev)
  --test-only    Run pre-start unit tests and exit without starting the server
  --web-only     Run only web unit tests (skip Python pipeline tests)
  --port <PORT>  Port for the Next.js server (default: 3000 or $PORT)
  -h, --help     Show this help message
EOF
}

log_step() {
  printf '\n\033[1;36m==> %s\033[0m\n' "$1"
}

log_ok() {
  printf '\033[1;32m[OK]\033[0m %s\n' "$1"
}

log_err() {
  printf '\033[1;31m[FAIL]\033[0m %s\n' "$1" >&2
}

on_error() {
  local exit_code=$?
  log_err "Pre-start verification failed (exit code $exit_code). Application startup aborted."
  exit "$exit_code"
}
trap on_error ERR

while [[ $# -gt 0 ]]; do
  case "$1" in
    --full)
      FULL_CHECK=1
      shift
      ;;
    --prod)
      MODE="prod"
      shift
      ;;
    --test-only)
      TEST_ONLY=1
      shift
      ;;
    --web-only)
      WEB_ONLY=1
      shift
      ;;
    --port)
      if [[ $# -lt 2 || ! "$2" =~ ^[0-9]+$ ]]; then
        log_err "--port requires a numeric port value."
        exit 2
      fi
      PORT="$2"
      shift 2
      ;;
    -h|--help)
      usage
      exit 0
      ;;
    *)
      log_err "Unknown option: $1"
      usage
      exit 2
      ;;
  esac
done

log_step "Checking prerequisites"
command -v node >/dev/null 2>&1 || { log_err "node is required but not found in PATH."; exit 1; }
command -v npm >/dev/null 2>&1 || { log_err "npm is required but not found in PATH."; exit 1; }

if [[ ! -f "$DATASET_FILE" ]]; then
  log_err "Verified dataset not found at $DATASET_FILE."
  log_err "Generate it first with: cd pipeline && uv sync && uv run python -m src.run_pipeline"
  exit 1
fi
log_ok "Dataset verified at $DATASET_FILE"

if [[ ! -d "$WEB_DIR/node_modules" ]]; then
  log_step "Installing web dependencies (npm ci)"
  (cd "$WEB_DIR" && npm ci)
fi

if [[ "$WEB_ONLY" -eq 0 ]]; then
  log_step "Running Python pipeline unit tests"
  if command -v uv >/dev/null 2>&1; then
    if [[ "$FULL_CHECK" -eq 1 ]]; then
      (cd "$PIPELINE_DIR" && uv run ruff check src tests)
    fi
    (cd "$PIPELINE_DIR" && uv run pytest -v)
    log_ok "Pipeline unit tests passed"
  elif [[ -x "$PIPELINE_DIR/.venv/bin/pytest" ]]; then
    if [[ "$FULL_CHECK" -eq 1 && -x "$PIPELINE_DIR/.venv/bin/ruff" ]]; then
      (cd "$PIPELINE_DIR" && .venv/bin/ruff check src tests)
    fi
    (cd "$PIPELINE_DIR" && .venv/bin/pytest -v)
    log_ok "Pipeline unit tests passed"
  else
    log_err "Neither 'uv' nor 'pipeline/.venv/bin/pytest' is available to run Python unit tests."
    log_err "Install uv (https://docs.astral.sh/uv/) and run 'cd pipeline && uv sync --all-groups', or pass --web-only."
    exit 1
  fi
fi

log_step "Running Web unit tests (Vitest)"
if [[ "$FULL_CHECK" -eq 1 ]]; then
  (cd "$WEB_DIR" && npm run typecheck)
  (cd "$WEB_DIR" && npm run lint)
fi
(cd "$WEB_DIR" && npm test -- --run)
log_ok "Web unit tests passed"

if [[ "$TEST_ONLY" -eq 1 ]]; then
  log_ok "All pre-start unit tests passed (--test-only mode). Exiting without starting server."
  exit 0
fi

trap - ERR

if [[ "$MODE" == "prod" ]]; then
  log_step "Building production bundle"
  (cd "$WEB_DIR" && npm run build)
  log_step "Starting DeepTech-Radar (production) on http://localhost:$PORT"
  cd "$WEB_DIR"
  exec npm run start -- --port "$PORT"
else
  log_step "Starting DeepTech-Radar (dev) on http://localhost:$PORT"
  cd "$WEB_DIR"
  exec npm run dev -- --port "$PORT"
fi
