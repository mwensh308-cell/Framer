#!/usr/bin/env bash
# cut.sh <in> <start> <end> <out>   times: seconds or HH:MM:SS(.mmm)
# Frame-accurate (re-encoded) cut with 0.15 s audio fade in/out.
source "$(dirname "$0")/_lib.sh"
[[ $# -eq 4 ]] || die "usage: cut.sh <in> <start> <end> <out>"
IN=$1; S=$(to_sec "$2"); E=$(to_sec "$3"); OUT=$4
need_file "$IN"; no_clobber "$IN" "$OUT"; mkout "$OUT"
D=$(awk -v s="$S" -v e="$E" 'BEGIN{d=e-s; if(d<=0.3){exit 1}; printf "%.3f",d}') || die "end must be > start + 0.3 s"
FO=$(awk -v d="$D" 'BEGIN{printf "%.3f",d-0.15}')
ARGS=(-ss "$S" -i "$IN" -t "$D" -map 0:v:0 -vf "setsar=1,fps=$FPS,format=yuv420p" "${VENC[@]}")
has_audio "$IN" && ARGS+=(-map 0:a:0 -af "afade=t=in:st=0:d=0.15,afade=t=out:st=$FO:d=0.15" "${AENC[@]}")
"${FF[@]}" "${ARGS[@]}" "$OUT"
echo "$OUT"
