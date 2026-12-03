#!/usr/bin/env bash
# One-time: local venv with faster-whisper (no global installs).
set -euo pipefail; cd "$(dirname "$0")"
python3 -m venv .venv
.venv/bin/pip install -q --upgrade pip
.venv/bin/pip install -q "faster-whisper==1.2.1"
.venv/bin/python -c "import faster_whisper;print('faster-whisper',faster_whisper.__version__)"
