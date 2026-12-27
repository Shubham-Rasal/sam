#!/bin/bash
# Run the eval. Finished runs are reused. EVAL_TASKS=01,05 and EVAL_ARMS=claude-sam,codex-none narrow it; EVAL_JOBS sets how many run at once.
cd "$(dirname "$0")"; export PATH="$HOME/.nvm/versions/node/v22.23.2/bin:$PATH"
export PROMPTFOO_DISABLE_TELEMETRY=1 PROMPTFOO_DISABLE_UPDATE=1 PROMPTFOO_DISABLE_SHARING=1 PROMPTFOO_CONFIG_DIR="$PWD/.promptfoo" PROMPTFOO_PYTHON=/usr/local/bin/python3 REQUEST_TIMEOUT_MS=3600000 PROMPTFOO_EVAL_TIMEOUT_MS=0 PYTHONWARNINGS=ignore PROMPTFOO_PYTHON_WORKERS=4
mkdir -p runs; exec node node_modules/promptfoo/dist/src/main.js eval -c promptfooconfig.mjs --no-cache --no-share -j "${EVAL_JOBS:-4}" -o "runs/${EVAL_SET:-main}.json" "$@"
