#!/usr/bin/env bash
# loudnorm.sh <in> <out>  two-pass EBU R128 to -14 LUFS, true peak -1.5 dBTP, LRA 11. Video is copied.
source "$(dirname "$0")/_lib.sh"
[[ $# -eq 2 ]] || die "usage: loudnorm.sh <in> <out>"
IN=$1; OUT=$2; need_file "$IN"; no_clobber "$IN" "$OUT"; mkout "$OUT"
has_audio "$IN" || die "no audio stream in $IN"
T="I=-14:TP=-1.5:LRA=11"
J=$(ffmpeg -hide_banner -nostats -i "$IN" -map 0:a:0 -af "loudnorm=$T:print_format=json" -f null - 2>&1 | sed -n '/^{/,/^}/p')
g(){ python3 -c "import json,sys;print(json.loads(sys.stdin.read())['$1'])" <<<"$J"; }
AF="loudnorm=$T:measured_I=$(g input_i):measured_TP=$(g input_tp):measured_LRA=$(g input_lra):measured_thresh=$(g input_thresh):offset=$(g target_offset):linear=true,aresample=48000"
VMAP=(); [[ -n "$(ffprobe -v error -select_streams v -show_entries stream=index -of csv=p=0 "$IN")" ]] && VMAP=(-map 0:v:0 -c:v copy)
"${FF[@]}" -i "$IN" "${VMAP[@]}" -map 0:a:0 -af "$AF" "${AENC[@]}" "$OUT"
echo "pass1 input: I=$(g input_i) LUFS, TP=$(g input_tp) dBTP"
echo "$OUT"
