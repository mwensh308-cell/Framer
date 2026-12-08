# CHANGELOG

## 2026-12-08 — أول نسخة

### الجزء ١: ملخص المرجع والمشروع
- الفيديو: Short رأسي أبيض بالعربي «أقوى 30 إضافة لـClaude»: غلاف غامق، intro باللوجو والعنوان، بعدين بطاقة لكل قسم (أفاتار + اسم + نجوم) مع عدّاد «N / 30 collected» وشبكة 3×10 بتتلوّن، نصيحة، وآخر خطوة زرار «تابعني» بيتحوّل «✓ متابَع».
- الكابشن سطر واحد بيمشي كلمة كلمة ومقسوم صفحات صغيرة (٢–٤ كلمات).
- المرجع حوالي 27 ثانية؛ نسختنا من data.json فيها 9 خطوات و24.4 ثانية (732 فريم).
- ref/ فيه 8 فريمات + contact sheet (مش 10)، واشتغلنا عليهم.
- مكانش فيه مشروع collection-video قبل كده في الريبو (لا README ولا data.json ولا package.json)، فمفيش حاجة اتمسحت. out/before.png هو أول رندر كامل للصفحة الجديدة قبل ضبط المسافات على المرجع.

### إيه اللي اتغيّر في التصميم عن المرجع وليه
- **الأرقام اتظبطت على المرجع مش على البرومبت:** أرقام الخطوط والمسافات في البرومبت مش متسقة مع بعض (مثلًا شبكة 56px + 13px مسافة مش ممكن تدي 919px، وخط البيل 32px أصغر بكتير من المرجع). قسنا حبر الفريمات المرجعية بالبكسل بعد تكبيرها لـ1080×1920 وظبطنا عليه: الشبكة 68px ومسافة 11px (عرض 779)، عنوان القسم 78px، عنوان intro 90px بارتفاع سطر 1.3، الكابشن 54px، البيل 60px، النجوم 54px، العدّاد 31px، الزرار 320×117 بخط 56px. qa.mjs بيقيس كل نقطة ارتكاز رأسية وكلها في حدود 3px من المرجع (غير اللوجو).
- **اللوجو في intro نزل لـ y=200 بدل ~170** عشان قاعدة الأمان (مفيش عنصر فوق y=200). ده الاختلاف الوحيد اللي أكبر من 8px، ومكتوب في qa.txt على إنه مقصود.
- **البطاقة** صندوقها من y=500 لـ 1022 (المحتوى: أفاتار عند 551 زي المرجع). رقم «551–1027» في البرومبت طلع مكان الأفاتار مش البطاقة.
- **خطوة tip من غير شريط تجميع** زي البرومبت، مع إن المرجع بيعرض 30/30 فيها.
- **الكابشن بيتقسم صفحات** (لحد 4 كلمات وأقل من 940px) زي المرجع، فمكانش محتاج نصغّر الخط ولا نختصر أي نص.
- **حلقة زرقا** حوالين الأفاتارز اللي اتجمّعت في الخطوة الحالية، زي المرجع.
- **حركة بطيئة مستمرة:** zoom خفيف (1% على طول الخطوة) ودوران بطيء للوجو، عشان مفيش فريمين متتاليين متطابقين.
- **الخط:** المرجع مستخدم خط عربي أعرض من IBM Plex Sans Arabic، فالعناوين عندنا أضيق شوية في العرض حتى لو الارتفاع مطابق.
- **الأصول placeholders بالكود:** الأفاتارز أشكال هندسية، اللوجو نجمة برتقالية بـ8 أشعة، والموسيقى pad + arpeggio متولّدين في tools/make-assets.mjs. مفيش صور ناس حقيقية ولا ستوك ولا AI.
- **data.json:** ضفت "br": true على جزء «لـ» عشان العنوان يتكسر سطرين زي المرجع، وكملت الخطوات اللي كانت «[...]» من المرجع. c=pending بيتعامل كإنه أسود لما الكلمة تتقال (الرمادي بيتحدد من التوقيت).
- **الصوت:** ElevenLabs رجع «quota_exceeded» (فاضل 10 كريدت)، فكل النارّيشن سكوت بالمدة المتوقعة ومعاه تحذير تحت. أول ما الرصيد يرجع، npm run build هيولّد الصوت ويستخدم توقيت الكلمات الحقيقي من ElevenLabs.

<!-- build-warnings:start -->
## تحذيرات آخر build (2026-12-08 12:46 UTC)
- ⚠️ step 01: ElevenLabs failed (HTTP 401 quota_exceeded This request exceeds your quota of 10000. You have 10 credits remaining, while 57 credits are required for this request.)
- ⚠️ step 02: not requested (same error)
- ⚠️ step 03: not requested (same error)
- ⚠️ step 04: not requested (same error)
- ⚠️ step 05: not requested (same error)
- ⚠️ step 06: not requested (same error)
- ⚠️ step 07: not requested (same error)
- ⚠️ step 08: not requested (same error)
- ⚠️ step 09: not requested (same error)
- ⚠️ step 01: audio/step-01.wav missing, used 3950 ms of silence (captions timed on that length)
- ⚠️ step 02: audio/step-02.wav missing, used 2340 ms of silence (captions timed on that length)
- ⚠️ step 03: audio/step-03.wav missing, used 1915 ms of silence (captions timed on that length)
- ⚠️ step 04: audio/step-04.wav missing, used 2255 ms of silence (captions timed on that length)
- ⚠️ step 05: audio/step-05.wav missing, used 2350 ms of silence (captions timed on that length)
- ⚠️ step 06: audio/step-06.wav missing, used 2085 ms of silence (captions timed on that length)
- ⚠️ step 07: audio/step-07.wav missing, used 2150 ms of silence (captions timed on that length)
- ⚠️ step 08: audio/step-08.wav missing, used 1575 ms of silence (captions timed on that length)
- ⚠️ step 09: audio/step-09.wav missing, used 2350 ms of silence (captions timed on that length)
<!-- build-warnings:end -->
