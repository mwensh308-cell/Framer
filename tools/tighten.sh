#!/usr/bin/env bash
# tighten.sh <in> [options]   remove dead air from a voiceover or talking video (auto-editor + ffmpeg)
#   --min-silence S     cut silences longer than S seconds        (default 0.35)
#   --margin S          keep S seconds before/after speech         (default 0.08)
#   --threshold auto|-40dB   auto = noise floor + 6 dB             (default auto)
#   --keep-pauses-before-punch "T1,T2,..." | file.txt   keep up to 0.8 s of silence before each timestamp
#                       (seconds or MM:SS(.ms), in ORIGINAL time; file = one timestamp per line)
#   --punch-pause S     pause length kept before punches            (default 0.8)
#   --out FILE          default ./output/<name>_tight.mp4 (.m4a for audio-only input)
# Writes next to the output: <name>_cuts.json (keep ranges in seconds, for apply_cuts.sh),
# <name>_cuts.v3 (auto-editor timeline) and <name>_cuts.xml (Premiere/Resolve XML).
source "$(dirname "$0")/_lib.sh"
AE="$TOOLS_DIR/.venv-ae/bin/auto-editor"
[[ -x "$AE" ]] || die "auto-editor venv missing. Run: python3 -m venv tools/.venv-ae && tools/.venv-ae/bin/pip install auto-editor"
[[ $# -ge 1 ]] || die "usage: tighten.sh <in> [--min-silence 0.35] [--margin 0.08] [--threshold auto] [--keep-pauses-before-punch T1,T2] [--out FILE]"
IN=$1; shift; need_file "$IN"
MINSIL=0.35; MARGIN=0.08; TH=auto; PUNCH=""; PP=0.8; OUT=""
while [[ $# -gt 0 ]]; do case $1 in
  --min-silence) MINSIL=$2; shift 2;; --margin) MARGIN=$2; shift 2;; --threshold) TH=$2; shift 2;;
  --keep-pauses-before-punch) PUNCH=$2; shift 2;; --punch-pause) PP=$2; shift 2;; --out) OUT=$2; shift 2;;
  *) die "unknown option $1";; esac; done
NAME=$(basename "${IN%.*}")
HASV=$(ffprobe -v error -select_streams v -show_entries stream=index -of csv=p=0 "$IN" | head -1)
EXT=mp4; [[ -z "$HASV" ]] && EXT=m4a
OUT=${OUT:-$ROOT_DIR/output/${NAME}_tight.$EXT}; mkout "$OUT"; no_clobber "$IN" "$OUT"
OD=$(dirname "$OUT"); BASE=$(basename "${OUT%.*}"); BASE=${BASE%_tight}
WK=$(mktemp -d "$ROOT_DIR/work/tighten.XXXX"); trap 'rm -rf "$WK"' EXIT

# 1) threshold: noise floor = 10th percentile of per-frame (1/30 s) peak level; volumedetect for reference
if [[ $TH == auto ]]; then
  ffmpeg -hide_banner -loglevel error -y -i "$IN" -vn -ac 1 -ar 48000 "$WK/a.wav"
  VD=$(ffmpeg -hide_banner -nostats -i "$WK/a.wav" -af volumedetect -f null - 2>&1 | grep -oE "(mean|max)_volume: [-0-9.]+ dB" | tr '\n' ' ')
  FLOOR=$(ffmpeg -hide_banner -nostats -i "$WK/a.wav" -af "asetnsamples=n=1600:p=0,astats=metadata=1:reset=1,ametadata=print:key=lavfi.astats.Overall.Peak_level:file=-" -f null - 2>/dev/null \
    | grep -oE "Peak_level=-?[0-9.]+" | cut -d= -f2 | sort -g | awk '{a[NR]=$1} END{if(NR==0){print -60}else{print a[int(NR*0.10)+1]}}')
  TH=$(awk -v f="$FLOOR" 'BEGIN{t=f+6; if(t<-60)t=-60; if(t>-20)t=-20; printf "%.1fdB",t}')
  echo "volumedetect: $VD| noise floor (p10 frame peak): ${FLOOR} dB -> threshold $TH"
fi

# 2) punch pauses -> --add-in ranges (original time)
ADD=()
if [[ -n $PUNCH ]]; then
  [[ -f $PUNCH ]] && PUNCH=$(grep -vE '^\s*(#|$)' "$PUNCH" | tr '\n' ',')
  for p in ${PUNCH//,/ }; do s=$(to_sec "$p"); a=$(awk -v s="$s" -v d="$PP" 'BEGIN{x=s-d; if(x<0)x=0; printf "%.3f",x}'); ADD+=(--add-in "${a}sec,${s}sec"); done
  echo "punch pauses kept before: ${PUNCH%,}"
fi

COMMON=(--edit "audio:threshold=$TH" --margin "${MARGIN}s" --smooth "${MINSIL}s,0.1s" "${ADD[@]}" --progress none --no-open)
# 3) cut lists: auto-editor timeline (v3) + NLE XML, then a plain keep-range JSON in seconds
"$AE" "$IN" "${COMMON[@]}" --export v3 -o "$OD/${BASE}_cuts.v3" >/dev/null
"$AE" "$IN" "${COMMON[@]}" --export premiere -o "$OD/${BASE}_cuts.xml" >/dev/null 2>&1 || echo "note: XML export skipped"
python3 - "$OD/${BASE}_cuts.v3" "$OD/${BASE}_cuts.json" "$IN" <<'PY'
import json,sys
from fractions import Fraction
v3,out,src=sys.argv[1:]
d=json.load(open(v3)); tb=Fraction(d['timebase'])
track=(d['v'] or d['a'])[0]
# v3 clips: 'offset' = position in the SOURCE, 'start' = position in the output timeline
keep=[{'start':round(float(c['offset']/tb),6),'end':round(float((c['offset']+c['dur'])/tb),6)} for c in sorted(track,key=lambda c:c['start'])]
merged=[]
for r in keep:
    if merged and r['start']-merged[-1]['end']<1e-4: merged[-1]['end']=r['end']
    else: merged.append(dict(r))
json.dump({'source':src,'timebase':d['timebase'],'keep':merged},open(out,'w'),indent=1)
PY
# 4) render with the same keep ranges (so b-roll gets identical cuts via apply_cuts.sh)
"$TOOLS_DIR/apply_cuts.sh" "$IN" "$OD/${BASE}_cuts.json" "$OUT" >/dev/null

# 5) report + sync check
python3 - "$IN" "$OUT" "$OD/${BASE}_cuts.json" <<'PY'
import json,subprocess,sys
def d(f,sel=None):
    a=['ffprobe','-v','error']+(['-select_streams',sel,'-show_entries','stream=duration'] if sel else ['-show_entries','format=duration'])+['-of','csv=p=0',f]
    o=subprocess.check_output(a).decode().split()
    return float(o[0]) if o and o[0]!='N/A' else None
src,out,cj=sys.argv[1:]
keep=json.load(open(cj))['keep']; exp=sum(k['end']-k['start'] for k in keep)
a,b=d(src),d(out); va,aa=d(out,'v:0'),d(out,'a:0')
print(f"before: {a:.2f}s  after: {b:.2f}s  removed: {a-b:.2f}s ({(a-b)/a*100:.1f}%)  segments kept: {len(keep)}")
if va is not None:
    diff=abs(va-aa); ok=diff<=0.05 and abs(va-exp)<=0.05
    print(f"sync check: video {va:.3f}s, audio {aa:.3f}s, cut list {exp:.3f}s -> {'OK' if ok else 'MISMATCH'} (|v-a| = {diff*1000:.0f} ms)")
    sys.exit(0 if ok else 2)
else:
    print(f"audio {aa:.3f}s vs cut list {exp:.3f}s -> {'OK' if abs(aa-exp)<=0.05 else 'MISMATCH'}")
PY
echo "$OUT"
