#!/usr/bin/env bash
# Generates placeholder media in public/demo: 12 s vertical background, a "voice" of tone bursts
# timed to captions.json (one burst per word), and a word-level captions JSON.
set -euo pipefail
cd "$(dirname "$0")/.."
O=public/demo; mkdir -p "$O"
python3 - "$O" <<'PY'
import json,sys,wave,math,struct
o=sys.argv[1]
text="في آخر مشهد من أعظم فيلم في التاريخ… ست بتسأل جوزها: هو صحيح؟ والراجل يقول «لأ». وكان بيكدب. وفي مصر، شاب سمع نفس الكلمة سنة 2016!"
t=0.35;words=[]
for w in text.split():
    d=0.22+0.045*len(w); words.append({"text":w,"start":round(t,2),"end":round(t+d,2)}); t+=d+0.06
    if w[-1] in '.!?؟،…:»': t+=0.35
json.dump(words,open(f"{o}/captions.json","w"),ensure_ascii=False,indent=1)
sr=48000;n=int((t+0.6)*sr);buf=[0.0]*n
for i,w in enumerate(words):
    f=180+40*(i%4); a,b=int(w['start']*sr),int(w['end']*sr)
    for k in range(a,min(b,n)):
        e=min(1,(k-a)/600,(b-k)/600); buf[k]=0.25*e*(math.sin(2*math.pi*f*k/sr)+0.4*math.sin(2*math.pi*2*f*k/sr))
with wave.open(f"{o}/voice.wav","wb") as wv:
    wv.setnchannels(1);wv.setsampwidth(2);wv.setframerate(sr)
    wv.writeframes(b''.join(struct.pack('<h',int(max(-1,min(1,x))*32767)) for x in buf))
print(f"captions: {len(words)} words, {t:.2f}s")
PY
ffmpeg -hide_banner -loglevel error -y -f lavfi -i "gradients=s=540x960:c0=0x1b2a3a:c1=0x3a1b1b:c2=0x0d3a44:c3=0x2a2218:speed=0.015:r=30:d=6" \
  -f lavfi -i "testsrc2=s=540x960:r=30:d=6" -filter_complex "[1]format=gray,boxblur=20,format=yuva420p,colorchannelmixer=aa=0.12[t];[0][t]overlay,scale=1080:1920,format=yuv420p" \
  -c:v libx264 -crf 22 -an "$O/bg.mp4"
ls -la "$O"
