#!/usr/bin/env bash
# Sets up Sam on a Mac: the free video tools, the speech model, and the connection to Claude Code and Codex.
# Safe to run again: it only adds what is missing. No sudo, no login, no tracking.
#
#   curl -fsSL https://samedits.dev/install.sh | bash
#   curl -fsSL https://samedits.dev/install.sh | bash -s -- --check    (only report, change nothing)
#
# Settings: SAM_HOME (default ~/.sam), SAM_WHISPER_MODEL (use a model you already have).
set -euo pipefail

MCP_URL="${SAM_MCP_URL:-https://samedits.dev/sam-mcp.tgz}"
SAM_DIR="${SAM_HOME:-$HOME/.sam}"
MODEL="ggml-large-v3-turbo-q5_0.bin"
MODEL_URL="https://huggingface.co/ggerganov/whisper.cpp/resolve/main/$MODEL"
MODEL_SHA="394221709cd5ad1f40c46e6031ca61bce88931e6e088c188294c6d5a55ffa7e2"
CHECK=""
MISSING=0

say() { printf '\n%s\n' "$1"; }
ok() { printf '  ok       %s\n' "$1"; }
missing() { printf '  missing  %s\n' "$1"; MISSING=$((MISSING + 1)); }
stop() { printf '\nStopped: %s\n' "$1" >&2; exit 1; }
have() { command -v "$1" >/dev/null 2>&1; }

node_ok() { node -e 'const [a, b] = process.versions.node.split(".").map(Number); process.exit(a > 22 || (a === 22 && b >= 19) ? 0 : 1)'; }

# tool <command> <Homebrew formula>
tool() {
  if have "$1"; then ok "$1"
  elif [ -n "$CHECK" ]; then missing "$1 (brew install $2)"
  else
    printf '  adding   %s\n' "$2"
    brew install --quiet "$2" || stop "Homebrew could not install $2. Fix the error above and run this again."
    have "$1" || stop "$2 was installed but $1 is not on your PATH. Run: brew link $2"
    ok "$1"
  fi
}

# Sam uses any ggml-*.bin in its models folder, so one that is already there is kept.
find_model() {
  local f
  if [ -n "${SAM_WHISPER_MODEL:-}" ]; then
    [ -s "$SAM_WHISPER_MODEL" ] || stop "SAM_WHISPER_MODEL is set, but there is no file at $SAM_WHISPER_MODEL."
    printf '%s' "$SAM_WHISPER_MODEL"
    return
  fi
  for f in "$SAM_DIR"/models/ggml-*.bin; do
    if [ -s "$f" ]; then printf '%s' "$f"; return; fi
  done
}

whole() { [ -s "$1" ] && [ "$(shasum -a 256 "$1" | cut -d ' ' -f 1)" = "$MODEL_SHA" ]; }

speech_model() {
  local found part
  found="$(find_model)"
  if [ -n "$found" ]; then ok "$found"; return; fi
  if [ -n "$CHECK" ]; then missing "speech model (574 MB download)"; return; fi
  mkdir -p "$SAM_DIR/models"
  # Not named *.bin until it is whole, or Sam would try to use half a model. A stopped download carries on.
  part="$SAM_DIR/models/$MODEL.part"
  # A whole one can be left behind if the last run was cut off here; curl can't resume a finished file.
  if ! whole "$part"; then
    echo "  downloading 574 MB, once"
    curl -fL --retry 3 --progress-bar -C - -o "$part" "$MODEL_URL" || stop "The speech model did not finish downloading. Run this again to carry on."
    if ! whole "$part"; then
      rm -f "$part"
      stop "The speech model download was damaged and has been removed. Run this again."
    fi
  fi
  mv "$part" "$SAM_DIR/models/$MODEL"
  ok "$SAM_DIR/models/$MODEL"
}

graphics() {
  if have hyperframes; then ok "hyperframes"
  elif [ -n "$CHECK" ]; then missing "hyperframes (npm install -g hyperframes)"; return
  else
    echo "  adding   hyperframes"
    npm install -g --silent hyperframes || stop "npm could not install hyperframes. If it says EACCES, your Node needs admin rights for global tools: install Node with 'brew install node' and run this again."
    have hyperframes || stop "hyperframes was installed but is not on your PATH. Add $(npm prefix -g)/bin to it and run this again."
    ok "hyperframes"
  fi
  if [ -z "$CHECK" ]; then
    if hyperframes browser ensure >/dev/null 2>&1; then ok "browser for rendering"
    else echo "  note     the browser for rendering did not download; run: hyperframes browser ensure"; fi
  fi
}

# connect <command> <name> <mcp add arguments...>
connect() {
  local cli="$1" name="$2"
  shift 2
  have "$cli" || return 0
  AGENTS=$((AGENTS + 1))
  if "$cli" mcp get sam >/dev/null 2>&1; then ok "$name already has sam (left as it is)"
  elif [ -n "$CHECK" ]; then missing "sam in $name"
  else
    "$cli" mcp add sam "$@" -- npx -y "$MCP_URL" >/dev/null || stop "$name would not add Sam. Run this yourself to see why: $cli mcp add sam $* -- npx -y $MCP_URL"
    ok "added to $name"
  fi
}

# Everything is inside main, called on the last line, so a half-downloaded script does nothing.
main() {
  case "${1:-}" in
    "") ;;
    --check) CHECK=1 ;;
    *) stop "Unknown option $1. The only option is --check." ;;
  esac
  [ "$(uname -s)" = "Darwin" ] || stop "This installer is for Macs. On other systems, see https://samedits.dev/#agent"

  # Homebrew's folder is not on the PATH of every shell.
  for dir in /usr/local/bin /opt/homebrew/bin; do
    case ":$PATH:" in *":$dir:"*) ;; *) if [ -d "$dir" ]; then PATH="$PATH:$dir"; fi ;; esac
  done
  export PATH

  say "1/4 Video tools"
  if ! have brew; then
    if [ -n "$CHECK" ]; then missing "Homebrew (https://brew.sh)"
    else stop "Homebrew is needed first. Get it at https://brew.sh and run this again."; fi
  fi
  tool node node
  if have node && ! node_ok; then
    if [ -n "$CHECK" ]; then missing "Node 22.19 or newer (you have $(node -v))"
    else stop "Sam needs Node 22.19 or newer and you have $(node -v). Update Node and run this again."; fi
  fi
  tool ffmpeg ffmpeg
  tool ffprobe ffmpeg
  tool whisper-cli whisper-cpp
  tool python3 python

  say "2/4 Speech model"
  speech_model

  say "3/4 Graphics"
  graphics

  say "4/4 Your agent"
  if [ -z "$CHECK" ]; then
    # npx never looks at an address twice, so a Sam from before it could update itself would stay. Drop that copy.
    local cache old
    cache="$(npm config get cache)"
    for old in "$cache"/_npx/*/node_modules/sam-mcp; do
      if [ -d "$old" ] && [ ! -e "$old/dist/update.js" ]; then
        rm -rf "${old%/node_modules/sam-mcp}"
        ok "removed an older Sam"
      fi
    done
    # Fetched now so the agent's first start is quick.
    npm exec --silent --yes --package="$MCP_URL" -- node -e "" >/dev/null || stop "Could not download Sam. Check your connection and run this again."
  fi
  AGENTS=0
  connect claude "Claude Code" -s user
  connect codex "Codex"
  [ "$AGENTS" -gt 0 ] || echo "  note     no Claude Code or Codex here. For other agents, see https://samedits.dev/#agent"

  if [ -n "$CHECK" ]; then
    if [ "$MISSING" -eq 0 ]; then say "Everything is in place."; else say "$MISSING missing. Run this without --check to add them."; fi
  else
    say "Sam is ready. Start a new session in your agent and say: Edit a video with Sam."
  fi
}

# Nothing may read stdin: when this is piped into bash, stdin is the rest of this script.
main "$@" </dev/null
