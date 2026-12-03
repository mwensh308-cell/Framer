#!/usr/bin/env bash
# apply_edits.sh <out_dir>  realign your edited transcript.txt to the original timings, rebuild words.json + captions.ass
set -euo pipefail; D="$(cd "$(dirname "$0")" && pwd)"
[[ $# -eq 1 ]] || { echo "usage: apply_edits.sh <out_dir>"; exit 1; }
exec "$D/.venv/bin/python" "$D/caption.py" apply_edits "$1"
