# collection-video

فيديو رأسي 1080×1920 بستايل «كولكشن»: صفحة HTML واحدة (`index.html`) بتتصوّر فريم بفريم بـPlaywright، وبعدين ffmpeg بيجمّعها مع الصوت.

## إعادة الاستخدام

1. عدّل `data.json`.
2. شغّل `npm run build`.

الناتج: `out/collection.mp4` و`out/cover.png` و`out/contact-sheet.jpg` و`out/qa.txt`.

---

### ملاحظات (مش خطوات)
- أول مرة على جهاز جديد: `npm install` بيتعمل لوحده لو كتبت `npm ci && npm run build`. محتاج Node 20+ وffmpeg وChromium بتاع Playwright (`npx playwright install chromium`).
- النارّيشن من ElevenLabs لو `ELEVENLABS_API_KEY` موجود وفيه رصيد؛ غير كده بيتحط سكوت وتحذير في CHANGELOG.md. ممكن كمان تحط `audio/step-XX.wav` بإيدك.
- `captions/step-XX.json` من برّه (مش متسجّل في `captions/.manifest.json`) بيتستخدم زي ما هو.
- `npm run preview` بيفتح الصفحة على http://127.0.0.1:5173 و`__seek(ms)` في الكونسول.
- الخطوات: `tools/check-timeline.mjs` → `tts.mjs` → `build-audio.mjs` → `record.mjs` → `assemble.sh` → `qa.mjs`.
