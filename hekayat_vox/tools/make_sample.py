#!/usr/bin/env python3
"""Create the 3-scene test project in ../sample (images, narration, music, whoosh, logo).

Narration uses espeak-ng (free, robotic) only so the pipeline can be tested end to end.
Replace sample/voice.mp3 with a real recording for a real episode.
"""
import random
import shutil
import subprocess
import sys
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw, ImageFilter

ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / "sample"
sys.path.insert(0, str(ROOT))

SCENES = [
    "في قلب الصحراء الكبرى، كانت هناك مدينة لا يعرف أحد اسمها. يقول الرحالة إنها اختفت في ليلة واحدة! فماذا حدث هناك؟",
    "عام 1850 عثر راعٍ على بوابة حجرية مدفونة تحت الرمال: نقوش غريبة، وأبراج محطمة، وصمت ثقيل. لم يصدقه أحد في القرية!!",
    "اليوم يحاول العلماء فك لغز هذه المدينة، فبعضهم يقول إنها دمرت بعاصفة رملية هائلة استمرت أياما طويلة، "
    "وآخرون يؤكدون أن السر الحقيقي ما زال مدفونا تحت أقدامنا. فهل نعرف الحقيقة يوما ما؟",
]


def sky(w, h, top, bottom):
    t = np.linspace(0, 1, h)[:, None, None]
    arr = (np.array(top)[None, None] * (1 - t) + np.array(bottom)[None, None] * t)
    return np.repeat(arr, w, axis=1)


def stars(img, rng, n, ymax):
    d = ImageDraw.Draw(img)
    for _ in range(n):
        x, y = rng.uniform(0, img.width), rng.uniform(0, img.height * ymax)
        r = rng.choice([0.6, 0.8, 1.2, 1.8])
        b = int(rng.uniform(120, 255))
        d.ellipse((x - r, y - r, x + r, y + r), fill=(b, b, min(255, b + 20)))


def grain(img, rng, amount=10):
    a = np.asarray(img).astype(np.int16)
    a += rng.integers(-amount, amount + 1, a.shape[:2], dtype=np.int16)[:, :, None]
    return Image.fromarray(np.clip(a, 0, 255).astype(np.uint8))


def scene1(w, h):        # night desert, moon, lone city silhouette
    rng = np.random.default_rng(1)
    img = Image.fromarray(sky(w, h, (8, 12, 30), (52, 40, 60)).astype(np.uint8))
    stars(img, random.Random(1), 450, 0.6)
    d = ImageDraw.Draw(img)
    glow = Image.new("L", (w, h), 0)
    ImageDraw.Draw(glow).ellipse((w * 0.68, h * 0.12, w * 0.68 + 260, h * 0.12 + 260), fill=110)
    img.paste((235, 225, 200), (0, 0), glow.filter(ImageFilter.GaussianBlur(70)))
    d.ellipse((w * 0.68 + 70, h * 0.12 + 70, w * 0.68 + 190, h * 0.12 + 190), fill=(240, 232, 210))
    # distant city
    x = w * 0.18
    for bw, bh in [(60, 120), (40, 190), (90, 95), (35, 240), (70, 140), (50, 170), (110, 80)]:
        d.rectangle((x, h * 0.62 - bh, x + bw, h * 0.7), fill=(20, 18, 28))
        d.ellipse((x + bw * 0.2, h * 0.62 - bh - bw * 0.3, x + bw * 0.8, h * 0.62 - bh + bw * 0.3), fill=(20, 18, 28))
        x += bw + 8
    xs = np.arange(w)
    a = np.asarray(img).copy()
    for base, amp, col in [(0.66, 30, (34, 28, 36)), (0.74, 45, (54, 40, 40)), (0.85, 60, (80, 58, 48))]:
        y = base * h + amp * (np.sin(xs / 300 + base * 9) + 0.5 * np.sin(xs / 120 + base * 3))
        m = np.arange(h)[:, None] > y[None, :]
        a[m] = col
    return grain(Image.fromarray(a).filter(ImageFilter.GaussianBlur(0.8)), rng)


def scene2(w, h):        # stone gate half buried at sunset
    rng = np.random.default_rng(2)
    a = sky(w, h, (40, 22, 30), (200, 110, 55)).astype(np.uint8)
    img = Image.fromarray(a)
    glow = Image.new("L", (w, h), 0)
    ImageDraw.Draw(glow).ellipse((w * 0.2, h * 0.45, w * 0.2 + 420, h * 0.45 + 420), fill=160)
    img.paste((255, 190, 110), (0, 0), glow.filter(ImageFilter.GaussianBlur(90)))
    d = ImageDraw.Draw(img)
    gx, gw, top = w * 0.42, w * 0.3, h * 0.22
    stone = (46, 32, 30)
    d.rectangle((gx, top, gx + gw * 0.25, h), fill=stone)
    d.rectangle((gx + gw * 0.75, top, gx + gw, h), fill=stone)
    d.rectangle((gx - 30, top - 60, gx + gw + 30, top + 40), fill=stone)
    d.pieslice((gx + gw * 0.25 - 2, top + 40 - gw * 0.25, gx + gw * 0.75 + 2, top + 40 + gw * 0.25), 180, 360, fill=stone)
    for i in range(9):     # carved marks
        yy = top + 80 + i * 55
        d.line((gx + 25, yy, gx + gw * 0.25 - 25, yy + 18), fill=(80, 60, 50), width=4)
        d.line((gx + gw * 0.75 + 25, yy + 10, gx + gw - 25, yy), fill=(80, 60, 50), width=4)
    a = np.asarray(img).copy()
    xs = np.arange(w)
    for base, amp, col in [(0.7, 40, (120, 72, 44)), (0.8, 50, (150, 92, 52)), (0.9, 35, (170, 108, 60))]:
        y = base * h + amp * (np.sin(xs / 260 + base * 7) + 0.4 * np.sin(xs / 90 + base))
        m = np.arange(h)[:, None] > y[None, :]
        a[m] = col
    return grain(Image.fromarray(a).filter(ImageFilter.GaussianBlur(0.8)), rng)


def scene3(w, h):        # dusty sky, broken towers, scientists' lamps
    rng = np.random.default_rng(3)
    img = Image.fromarray(sky(w, h, (70, 62, 58), (150, 120, 90)).astype(np.uint8))
    d = ImageDraw.Draw(img)
    r = random.Random(3)
    x = 60
    while x < w:
        bw, bh = r.randint(70, 160), r.randint(200, 620)
        c = r.randint(38, 60)
        pts = [(x, h), (x, h - bh), (x + bw * 0.3, h - bh - r.randint(0, 60)),
               (x + bw * 0.55, h - bh + r.randint(30, 120)), (x + bw, h - bh + r.randint(-40, 80)), (x + bw, h)]
        d.polygon(pts, fill=(c, c - 6, c - 10))
        for k in range(r.randint(2, 6)):
            wy = h - bh + 60 + k * 70
            if wy < h - 60:
                d.rectangle((x + bw * 0.35, wy, x + bw * 0.55, wy + 34), fill=(25, 20, 18))
        x += bw + r.randint(20, 120)
    for lx in (w * 0.3, w * 0.36, w * 0.71):       # lamps
        g = Image.new("L", (w, h), 0)
        ImageDraw.Draw(g).ellipse((lx - 60, h * 0.83 - 60, lx + 60, h * 0.83 + 60), fill=200)
        img.paste((255, 200, 120), (0, 0), g.filter(ImageFilter.GaussianBlur(28)))
    dust = Image.fromarray((rng.random((h // 8, w // 8)) * 255).astype(np.uint8)).resize((w, h), Image.BICUBIC)
    dust = dust.filter(ImageFilter.GaussianBlur(30)).point(lambda v: int(v * 0.35))
    img.paste((190, 160, 120), (0, 0), dust)
    return grain(img.filter(ImageFilter.GaussianBlur(0.8)), rng)


def logo(path):
    from vox.textrender import Typesetter

    s = 600
    im = Image.new("RGBA", (s, s), (0, 0, 0, 0))
    d = ImageDraw.Draw(im)
    d.ellipse((10, 10, s - 10, s - 10), fill=(12, 12, 14, 235), outline=(242, 193, 78, 255), width=22)
    ts = Typesetter(ROOT / "fonts" / "Cairo-Black.ttf", 150)
    ts.draw_centered(im, "حكايات", s // 2 - 10, "#FFFFFF", s - 120, 1)
    im.save(path)


def sh(*cmd):
    subprocess.run([str(c) for c in cmd], check=True, capture_output=True)


def main():
    if not shutil.which("espeak-ng"):
        sys.exit("espeak-ng is needed to synthesise the test narration (apt install espeak-ng / brew install espeak-ng)")
    (OUT / "images").mkdir(parents=True, exist_ok=True)
    (OUT / "sfx").mkdir(exist_ok=True)
    tmp = OUT / "_tmp"
    tmp.mkdir(exist_ok=True)
    (OUT / "script.txt").write_text("\n\n".join(SCENES) + "\n", encoding="utf-8")
    for i, fn in enumerate([scene1, scene2, scene3], 1):
        fn(1920, 1080).save(OUT / "images" / f"scene_{i:02d}.jpg", quality=90)
    logo(OUT / "logo.png")

    # narration: espeak-ng per paragraph with pauses between scenes
    parts = []
    for i, text in enumerate(SCENES):
        wav = tmp / f"v{i}.wav"
        sh("espeak-ng", "-v", "ar", "-s", "135", "-p", "38", "-w", wav, text)
        parts.append(wav)
    inputs, fc = [], []
    for i, wav in enumerate(parts):
        inputs += ["-i", wav]
        fc.append(f"[{i}:a]aresample=44100,apad=pad_dur={0.9 if i < len(parts) - 1 else 0.6}[a{i}]")
    fc.append("".join(f"[a{i}]" for i in range(len(parts))) + f"concat=n={len(parts)}:v=0:a=1,"
              "adelay=400:all=1,highpass=f=90,lowpass=f=9000[out]")
    sh("ffmpeg", "-y", "-loglevel", "error", *inputs, "-filter_complex", ";".join(fc), "-map", "[out]",
       "-ac", "1", "-b:a", "128k", OUT / "voice.mp3")

    # ambient music: low drone chord with slow movement (25 s, looped by the pipeline)
    sh("ffmpeg", "-y", "-loglevel", "error", "-f", "lavfi", "-i",
       "aevalsrc='0.22*sin(2*PI*55*t)*(0.7+0.3*sin(2*PI*0.08*t))+0.14*sin(2*PI*82.4*t)*(0.6+0.4*sin(2*PI*0.05*t+1))"
       "+0.10*sin(2*PI*110*t+sin(2*PI*0.3*t))+0.06*sin(2*PI*164.8*t)*(0.5+0.5*sin(2*PI*0.11*t))':s=44100:d=25",
       "-af", "lowpass=f=900,aecho=0.8:0.7:420|780:0.35|0.25,volume=4,afade=t=in:d=0.05,afade=t=out:st=24.9:d=0.1",
       "-ac", "2", "-b:a", "160k", OUT / "music.mp3")

    # whoosh: filtered noise with a fast rise and slower tail
    sh("ffmpeg", "-y", "-loglevel", "error", "-f", "lavfi", "-i", "anoisesrc=color=pink:d=0.9:a=0.6:seed=7",
       "-af", "highpass=f=250,lowpass=f=3200,afade=t=in:d=0.38:curve=exp,afade=t=out:st=0.38:d=0.52:curve=exp,volume=2",
       "-ac", "2", OUT / "sfx" / "whoosh.wav")
    shutil.rmtree(tmp)
    print(f"sample project written to {OUT}")


if __name__ == "__main__":
    main()
