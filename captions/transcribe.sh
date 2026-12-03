#!/usr/bin/env bash
# transcribe.sh <video-or-audio> [out_dir]   -> out_dir/{words.json, transcript.txt, captions.ass}
# Extra options pass through, e.g.: --model small   --beam 1
set -euo pipefail; D="$(cd "$(dirname "$0")" && pwd)"
[[ $# -ge 1 ]] || { echo "usage: transcribe.sh <input> [out_dir] [--model medium] [--beam 5]"; exit 1; }
IN=$1; shift; ARGS=()
if [[ $# -ge 1 && $1 != --* ]]; then ARGS+=(--out "$1"); shift; fi
exec "$D/.venv/bin/python" "$D/caption.py" transcribe "$IN" "${ARGS[@]}" "$@"
