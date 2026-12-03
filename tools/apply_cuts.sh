#!/usr/bin/env bash
# apply_cuts.sh <in> <cuts.json> <out>   apply keep ranges from tighten.sh (seconds) to any matching video,
# e.g. the b-roll recorded alongside the voiceover. No re-detection. Re-encodes to the Shorts spec.
source "$(dirname "$0")/_lib.sh"
[[ $# -eq 3 ]] || die "usage: apply_cuts.sh <in> <cuts.json> <out>"
IN=$1; CJ=$2; OUT=$3; need_file "$IN"; need_file "$CJ"; no_clobber "$IN" "$OUT"; mkout "$OUT"
# video: frame times are k/FPS, so test against range +- half a frame; audio: exact boundaries
VEXPR=$(python3 -c "import json,sys;k=json.load(open(sys.argv[1]))['keep'];h=0.5/$FPS;print('+'.join(f\"between(t,{r['start']-h:.6f},{r['end']-h:.6f})\" for r in k))" "$CJ")
AEXPR=$(python3 -c "import json,sys;k=json.load(open(sys.argv[1]))['keep'];h=0.5/48000;print('+'.join(f\"between(t,{r['start']-h:.6f},{r['end']-h:.6f})\" for r in k))" "$CJ")
WK=$(mktemp -d "$ROOT_DIR/work/cuts.XXXX"); trap 'rm -rf "$WK"' EXIT
HASV=$(ffprobe -v error -select_streams v -show_entries stream=index -of csv=p=0 "$IN" | head -1)
ARGS=(-i "$IN")
if [[ -n $HASV ]]; then
  ARGS+=(-filter_complex "[0:v]fps=$FPS,select='$VEXPR',setpts=N/FRAME_RATE/TB,setsar=1,format=yuv420p[v]" -map "[v]" "${VENC[@]}")
fi
if has_audio "$IN"; then
  ARGS+=(-af "aselect='$AEXPR',asetpts=N/SR/TB,aresample=48000" -map 0:a:0 "${AENC[@]}")
fi
"${FF[@]}" "${ARGS[@]}" "$OUT"
echo "$OUT"
