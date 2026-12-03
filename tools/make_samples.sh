#!/usr/bin/env bash
# make_samples.sh [dir]  test media: 10 s 1920x1080 testsrc2 + 440 Hz tone, a voice-like
# on/off tone, a music bed, and an Arabic ASS file. Default dir: work/samples
source "$(dirname "$0")/_lib.sh"
O=${1:-$ROOT_DIR/work/samples}; mkdir -p "$O"
"${FF[@]}" -f lavfi -i testsrc2=s=1920x1080:r=30:d=10 -f lavfi -i "sine=f=440:r=48000:d=10,volume=0.5" -shortest \
  -c:v libx264 -pix_fmt yuv420p -c:a aac "$O/sample_16x9.mp4"
"${FF[@]}" -f lavfi -i testsrc=s=1440x1080:r=25:d=10 -f lavfi -i "sine=f=330:r=44100:d=10" -shortest \
  -c:v libx264 -pix_fmt yuv420p -c:a aac "$O/sample_4x3_25fps.mp4"
# "voice": 600 Hz bursts, on 0-2 s, 4-6 s, 8-10 s (rms about -20 dBFS)
"${FF[@]}" -f lavfi -i "aevalsrc='0.14*sin(2*PI*600*t)*(between(mod(t,4),0,2))':s=48000:d=10" -c:a pcm_s16le "$O/voice.wav"
"${FF[@]}" -f lavfi -i "sine=f=220:r=48000:d=4" -f lavfi -i "sine=f=277:r=48000:d=4" -filter_complex "[0][1]amix=inputs=2,volume=0.9" -c:a pcm_s16le "$O/music.wav"
cat > "$O/arabic.ass" <<'ASS'
[Script Info]
ScriptType: v4.00+
PlayResX: 1080
PlayResY: 1920
WrapStyle: 0
[V4+ Styles]
Format: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, OutlineColour, BackColour, Bold, Italic, Underline, StrikeOut, ScaleX, ScaleY, Spacing, Angle, BorderStyle, Outline, Shadow, Alignment, MarginL, MarginR, MarginV, Encoding
Style: Title,Noto Kufi Arabic Black,96,&H00FFFFFF,&H00FFFFFF,&H00000000,&H00000000,0,0,0,0,100,100,0,0,1,6,0,8,90,90,260,1
Style: Cap,Cairo Black,78,&H00FFFFFF,&H0000D7FF,&H00000000,&H64000000,0,0,0,0,100,100,0,0,1,7,2,2,90,90,400,1
[Events]
Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text
Dialogue: 0,0:00:00.00,0:00:10.00,Title,,0,0,0,,حكايات لأ
Dialogue: 0,0:00:00.00,0:00:03.30,Cap,,0,0,0,,في آخر مشهد… قالها: «لأ».
Dialogue: 0,0:00:03.30,0:00:06.60,Cap,,0,0,0,,سنة 1972 — 3 جوايز أوسكار، و30 حلقة!
Dialogue: 0,0:00:06.60,0:00:10.00,Cap,,0,0,0,,{\c&H0000D7FF&}ناصر{\c&H00FFFFFF&} ولا Michael؟ الظروف ولا الاختيار؟
ASS
ls "$O"
