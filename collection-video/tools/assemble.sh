#!/usr/bin/env bash
# frames + audio/mix.wav -> out/collection.mp4, plus out/cover.png and out/contact-sheet.jpg
set -euo pipefail
cd "$(dirname "$0")/.."
mkdir -p out
ffmpeg -v error -y -framerate 30 -i frames/%05d.png -i audio/mix.wav \
  -c:v libx264 -profile:v high -level 4.1 -pix_fmt yuv420p -crf 18 -preset slow \
  -c:a aac -b:a 192k -ar 48000 -ac 2 -movflags +faststart -shortest out/collection.mp4
# cover: the first (dark) frame
cp frames/00001.png out/cover.png
# contact sheet: 16 frames spread over the whole video, 4x4, 1080x1920
N=$(ls frames/*.png | wc -l)
LIST=()
for k in $(seq 0 15); do LIST+=("$(printf 'frames/%05d.png' $(( 1 + k * (N - 1) / 15 )))"); done
ARGS=(); for f in "${LIST[@]}"; do ARGS+=(-i "$f"); done
FILTER=""; for k in $(seq 0 15); do FILTER+="[$k:v]scale=270:480[s$k];"; done
for k in $(seq 0 15); do FILTER+="[s$k]"; done
LAYOUT=""; for r in 0 1 2 3; do for c in 0 1 2 3; do LAYOUT+="$((c*270))_$((r*480))|"; done; done
FILTER+="xstack=inputs=16:layout=${LAYOUT%|}"
ffmpeg -v error -y "${ARGS[@]}" -filter_complex "$FILTER" -frames:v 1 -q:v 3 out/contact-sheet.jpg
echo "out/collection.mp4 out/cover.png out/contact-sheet.jpg"
