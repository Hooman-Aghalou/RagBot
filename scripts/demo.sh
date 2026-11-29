#!/usr/bin/env bash
set -euo pipefail

repo_dir="$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")/.." && pwd)"
demo_python="${RAGBOT_DEMO_PYTHON:-/root/miniconda3/envs/faq/bin/python}"
if [[ ! -x "$demo_python" ]]; then
    echo "RagBot Python is unavailable. Set RAGBOT_DEMO_PYTHON to the project environment's Python." >&2
    exit 1
fi
exec "$demo_python" "$repo_dir/scripts/demo.py" "$@"
