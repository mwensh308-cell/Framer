#!/usr/bin/env bash
# vertical.sh <in> <out> [blur|pan] [x_offset]
#   blur (default): blurred, darkened copy fills 1080x1920; sharp video centered on top.
#   pan: fill 1080x1920 by center crop, then ease (cosine) from center toward x_offset
#        pixels (+ right / - left) over the clip. Clamped to the frame edges.
source "$(dirname "$0")/_lib.sh"
[[ $# -ge 2 ]] || die "usage: vertical.sh <in> <out> [blur|pan] [x_offset]"
IN=$1; OUT=$2; MODE=${3:-blur}; OFF=${4:-0}
need_file "$IN"; no_clobber "$IN" "$OUT"; mkout "$OUT"
case $MODE in
  blur) VF="[0:v]split=2[a][b];[a]scale=$W:$H:force_original_aspect_ratio=increase,crop=$W:$H,boxblur=24:2,eq=brightness=-0.10:saturation=0.9[bg];[b]scale=$W:$H:force_original_aspect_ratio=decrease[fg];[bg][fg]overlay=(W-w)/2:(H-h)/2,setsar=1,fps=$FPS,format=yuv420p[v]";;
  pan)  D=$(duration "$IN")
        VF="[0:v]scale=$W:$H:force_original_aspect_ratio=increase,crop=$W:$H:x='max(0,min(iw-ow,(iw-ow)/2+($OFF)*(0.5-0.5*cos(PI*min(t/$D,1)))))':y='(ih-oh)/2',setsar=1,fps=$FPS,format=yuv420p[v]";;
  *) die "mode must be blur or pan";;
esac
MAP=(-map "[v]"); has_audio "$IN" && MAP+=(-map 0:a:0 "${AENC[@]}")
"${FF[@]}" -i "$IN" -filter_complex "$VF" "${MAP[@]}" "${VENC[@]}" "$OUT"
echo "$OUT"
