#!/usr/bin/env bash
# cover.sh <in> <out.jpg>  most representative frame of the first 3 s (thumbnail filter over
# 90 frames, which rejects outlier/black/transition frames), filled to 1080x1920, JPEG q2.
source "$(dirname "$0")/_lib.sh"
[[ $# -eq 2 ]] || die "usage: cover.sh <in> <out.jpg>"
IN=$1; OUT=$2; need_file "$IN"; no_clobber "$IN" "$OUT"; mkout "$OUT"
"${FF[@]}" -t 3 -i "$IN" -vf "thumbnail=n=90,scale=$W:$H:force_original_aspect_ratio=increase,crop=$W:$H,setsar=1" \
  -frames:v 1 -update 1 -q:v 2 "$OUT"
echo "$OUT"
