#!/usr/bin/env bash
# burn_subs.sh <in> <subs.ass> <out> [fontsdir]
# Burns ASS subtitles with libass (HarfBuzz + FriBiDi shaping for Arabic). Fonts from ./fonts by default.
source "$(dirname "$0")/_lib.sh"
[[ $# -ge 3 ]] || die "usage: burn_subs.sh <in> <subs.ass> <out> [fontsdir]"
IN=$1; SUBS=$2; OUT=$3; FONTS=${4:-$ROOT_DIR/fonts}
need_file "$IN"; need_file "$SUBS"; no_clobber "$IN" "$OUT"; mkout "$OUT"
ffmpeg -hide_banner -buildconf | grep -q enable-libass || die "this ffmpeg has no libass. Fix: use a static build with libass (e.g. johnvansickle.com/ffmpeg) or 'apt install ffmpeg' on Ubuntu 22.04+."
ldd "$(command -v ffmpeg)" | grep -q libharfbuzz || ffmpeg -hide_banner -buildconf | grep -q enable-libharfbuzz \
  || echo "warning: HarfBuzz not detected; Arabic may render unshaped" >&2
# copy to plain-named temp files so ':' ',' quotes in paths cannot break the filter string
TMP=$(mktemp -d "$ROOT_DIR/work/subs.XXXX"); trap 'rm -rf "$TMP"' EXIT
# libass defaults to a left-to-right base direction, which puts ! ? . « » on the wrong side of
# Arabic lines. In the temp copy (original untouched): set every style's Encoding to -1
# (libass auto base direction) and start each Dialogue with U+200F (RLM) so mixed Arabic/Latin
# lines are laid out right-to-left.
python3 - "$SUBS" "$TMP/s.ass" <<'PY'
import sys,re
src,dst=sys.argv[1:]
t=open(src,encoding='utf-8-sig').read()
out=[];fmt=None
for line in t.splitlines():
    if line.startswith('Format:') and fmt is None and 'Encoding' in line:
        fmt=[x.strip() for x in line[7:].split(',')]
    if line.startswith('Style:') and fmt:
        v=line[6:].split(',');i=fmt.index('Encoding');v[i]='-1';line='Style:'+','.join(v)
    if line.startswith('Dialogue:') and re.search('[\u0600-\u06FF]',line):
        head,txt=line.split(',',9)[:9],line.split(',',9)[9]
        m=re.match(r'^((?:\{[^}]*\})*)',txt);pre=m.group(1)
        txt=pre+'\u200f'+txt[len(pre):].replace('\\N','\\N\u200f')
        line=','.join(head)+','+txt
    out.append(line)
open(dst,'w',encoding='utf-8').write('\n'.join(out)+'\n')
PY
"${FF[@]}" -i "$IN" -map 0:v:0 -vf "ass=$TMP/s.ass:fontsdir=$FONTS,setsar=1,format=yuv420p" "${VENC[@]}" \
  $(has_audio "$IN" && echo "-map 0:a:0 -c:a copy") "$OUT"
echo "$OUT"
