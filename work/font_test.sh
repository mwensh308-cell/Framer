#!/usr/bin/env bash
# Renders a 2s 1080x1920 test clip with Arabic + mixed numbers via libass, then extracts a frame.
set -e; cd "$(dirname "$0")/.."
cat > work/font_test.ass <<'ASS'
[Script Info]
ScriptType: v4.00+
PlayResX: 1080
PlayResY: 1920
[V4+ Styles]
Format: Name, Fontname, Fontsize, PrimaryColour, OutlineColour, BackColour, Bold, Italic, Underline, StrikeOut, ScaleX, ScaleY, Spacing, Angle, BorderStyle, Outline, Shadow, Alignment, MarginL, MarginR, MarginV, Encoding
Style: Kufi,Noto Kufi Arabic Black,110,&H00FFFFFF,&H00000000,&H00000000,0,0,0,0,100,100,0,0,1,6,0,8,90,90,300,1
Style: Cairo,Cairo Black,72,&H0000D7FF,&H00000000,&H00000000,0,0,0,0,100,100,0,0,1,5,0,2,90,90,420,1
[Events]
Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text
Dialogue: 0,0:00:00.00,0:00:02.00,Kufi,,0,0,0,,حكايات لأ
Dialogue: 0,0:00:00.00,0:00:02.00,Cairo,,0,0,0,,ناصر الدسوقي × Michael Corleone\Nسنة 2016 — 30 حلقة، و1972؟
ASS
ffmpeg -loglevel error -y -f lavfi -i color=c=0x141417:s=1080x1920:r=30:d=2 \
  -vf "ass=work/font_test.ass:fontsdir=fonts" -c:v libx264 -pix_fmt yuv420p work/font_test.mp4
ffmpeg -loglevel error -y -ss 1 -i work/font_test.mp4 -frames:v 1 -vf scale=540:-1 work/font_test.jpg
echo "frame: work/font_test.jpg"
