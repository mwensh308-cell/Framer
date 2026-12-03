#!/usr/bin/env bash
# join.sh <list.txt> <out>   one clip path per line (relative to the list file; # = comment).
# 0.25 s crossfades: video xfade + audio acrossfade. Filtergraph is generated from the list.
source "$(dirname "$0")/_lib.sh"
[[ $# -eq 2 ]] || die "usage: join.sh <list.txt> <out>"
LIST=$1; OUT=$2; need_file "$LIST"; mkout "$OUT"; X=0.25
BASE=$(cd "$(dirname "$LIST")" && pwd)
mapfile -t FILES < <(grep -vE '^\s*(#|$)' "$LIST" | sed 's/\r$//')
N=${#FILES[@]}; [[ $N -ge 2 ]] || die "need at least 2 clips in $LIST"
INPUTS=(); FG=""; OFFSET=0
for i in "${!FILES[@]}"; do
  f=${FILES[$i]}; [[ $f = /* ]] || f="$BASE/$f"; need_file "$f"; no_clobber "$f" "$OUT"
  d=$(duration "$f"); INPUTS+=(-i "$f")
  FG+="[$i:v]scale=$W:$H:force_original_aspect_ratio=increase,crop=$W:$H,setsar=1,fps=$FPS,format=yuv420p,settb=AVTB[v$i];"
  if has_audio "$f"; then FG+="[$i:a]aresample=48000,aformat=sample_fmts=fltp:channel_layouts=stereo[a$i];"
  else FG+="anullsrc=r=48000:cl=stereo,atrim=duration=$d,aformat=sample_fmts=fltp[a$i];"; fi
  DUR[$i]=$d
done
pv="v0"; pa="a0"
for ((i=1;i<N;i++)); do
  OFFSET=$(awk -v o="$OFFSET" -v d="${DUR[$((i-1))]}" -v x=$X 'BEGIN{printf "%.3f",o+d-x}')
  nv="vx$i"; na="ax$i"; [[ $i -eq $((N-1)) ]] && nv="v" && na="a"
  FG+="[$pv][v$i]xfade=transition=fade:duration=$X:offset=$OFFSET[$nv];[$pa][a$i]acrossfade=d=$X:c1=tri:c2=tri[$na];"
  pv=$nv; pa=$na
done
"${FF[@]}" "${INPUTS[@]}" -filter_complex "${FG%;}" -map "[v]" -map "[a]" "${VENC[@]}" "${AENC[@]}" "$OUT"
echo "$OUT"
