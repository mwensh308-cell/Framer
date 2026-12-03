#!/usr/bin/env bash
# music_duck.sh <voice> <music> <out> [music_db]
# Music (looped/trimmed to the voice length) ducks ~14 dB under speech via sidechaincompress
# (threshold -40 dBFS, ratio 4), then fades out over the last 1.5 s. music_db = base music level (default -16).
# Output is audio only; container from the extension (.m4a/.mp4 = AAC, .wav = PCM).
source "$(dirname "$0")/_lib.sh"
[[ $# -ge 3 ]] || die "usage: music_duck.sh <voice> <music> <out> [music_db]"
V=$1; M=$2; OUT=$3; MDB=${4:--16}
need_file "$V"; need_file "$M"; no_clobber "$V" "$OUT"; no_clobber "$M" "$OUT"; mkout "$OUT"
D=$(duration "$V"); FO=$(awk -v d="$D" 'BEGIN{printf "%.3f",(d>1.5?d-1.5:0)}')
FG="[0:a]aresample=48000,aformat=sample_fmts=fltp:channel_layouts=stereo,asplit=2[vox][sc];\
[1:a]aresample=48000,aformat=sample_fmts=fltp:channel_layouts=stereo,atrim=duration=$D,volume=${MDB}dB[mus];\
[mus][sc]sidechaincompress=threshold=0.01:ratio=4:attack=15:release=350:makeup=1:knee=2[duck];\
[duck]afade=t=out:st=$FO:d=1.5[mf];[vox][mf]amix=inputs=2:duration=first:normalize=0,alimiter=limit=0.95[a]"
case "${OUT##*.}" in wav) AC=(-c:a pcm_s16le -ar 48000);; *) AC=("${AENC[@]}");; esac
"${FF[@]}" -i "$V" -stream_loop -1 -i "$M" -filter_complex "$FG" -map "[a]" -vn "${AC[@]}" -t "$D" "$OUT"
echo "$OUT"
