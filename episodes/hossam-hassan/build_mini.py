#!/usr/bin/env python3
"""Mini episode (16:9, 1920x1080/30, about 4 min): Hossam Hassan in short.

    python3 episodes/hossam-hassan/build_mini.py                          # temporary guide voice
    python3 episodes/hossam-hassan/build_mini.py --vo input/mini_vo.m4a   # your recording

Text: episodes/hossam-hassan/mini_script.txt. A recording is transcribed with faster-whisper and the script
words are realigned onto those timings, so every cut below follows YOUR pace (anchors are script phrases).
Background: Commons photos with Ken Burns moves, a new shot every 2-4 s, diagrams on the right side.
Remotion 'Wide': captions, chapter tags, quote / statement / stat / compare cards, shake, flashes, sound effects.
Output: output/hossam-mini.mp4, check frames in work/hossam-hassan/mini_check/, photo credits in
output/hossam-mini_credits.txt.
"""
import argparse, csv, json, math, subprocess, sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
WORK = ROOT / 'work/hossam-hassan'
PUB = ROOT / 'motion/public/ep/hossam-mini'
SCRIPT = ROOT / 'episodes/hossam-hassan/mini_script.txt'
GUIDE = WORK / 'mini_tts'
PHOTO = ROOT / 'assets/photo/commons'
OUT = ROOT / 'output/hossam-mini.mp4'
END = 4.0

sys.path.insert(0, str(ROOT / 'captions'))
from caption import norm, realign            # noqa: E402

# (anchor phrase, [photo ids or 'dust'], mode). A segment runs to the next anchor and is cut into shots of
# about 3 s, cycling through its photos. mode: cover | fit (whole photo over a blurred copy) | soft (dim + blur,
# for cards and diagrams on top).
SHOTS = [
    ('تسعة وستين هدف', ['85223556'], 'cover'),
    ('أول دور ستاشر', ['195454667'], 'cover'),
    ('وعقد لحد', ['195580272'], 'cover'),
    ('وبعد أقل من شهرين', ['dust'], ''),
    ('إزاي نفس الراجل', ['124778198', '195580806'], 'cover'),
    ('تعرف حسام حسن', ['dust'], ''),
    ('خلينا نرجع', ['1611939'], 'soft'),                      # timeline diagram on the right
    ('سنة أربعة وتمانين', ['87619377', '85223556'], 'cover'),
    ('سبعتاشر نوفمبر', ['1611939', '124778198'], 'cover'),
    ('اللي يكسب يروح', ['41610638'], 'fit'),
    ('عرضية', ['dust'], ''),
    ('ومصر في كاس العالم', ['85223556'], 'soft'),
    ('وبعدها؟ تلات بطولات', ['9376990'], 'fit'),
    ('هدّاف بطولة', ['118646314'], 'soft'),
    ('ورفع كاس', ['118646314', '119062410'], 'cover'),
    ('وفي نص الحكاية', ['dust'], ''),
    ('وهنا تفهم حسام', ['87619377'], 'soft'),
    ('في فبراير ألفين', ['34191448', '118376461'], 'cover'),
    ('الرد ما جاش', ['203143893'], 'fit'),
    ('تعادل مع بلجيكا', ['195454667', '195580289'], 'cover'),
    ('ولأول مرة… مصر', ['194973812'], 'cover'),
    ('تلاتة يوليو', ['195454667'], 'fit'),
    ('إمام عاشور', ['195580374'], 'fit'),
    ('ركلات ترجيح', ['195581234'], 'cover'),
    ('أربعة اتنين', ['195580272'], 'soft'),
    ('وبعدها الأرجنتين', ['195580742', '195580375'], 'cover'),
    ('خسرنا تلاتة اتنين', ['195580306'], 'cover'),
    ('كان المفروض', ['195580216'], 'soft'),
    ('بس اللي حصل', ['dust'], ''),
    ('الأولى: فيفا', ['195580221'], 'soft'),
    ('التانية: توتر', ['195580804', '195580800'], 'cover'),
    ('التالتة: قال', ['195580792'], 'fit'),
    ('الرابعة: خناقة', ['118376461'], 'soft'),
    ('والخامسة: منع', ['dust'], ''),
    ('في سبتمبر الاتحاد', ['124778198'], 'soft'),               # chain diagram on the right
    ('حسام حسن طول', ['dust'], ''),
    ('حسام حسن ما خسرش', ['dust'], ''),
    ('والسؤال ليك', ['194973812'], 'soft'),
]
# (name, from, to, playback speed): the chain is sped up so it completes inside its short window
DIAGRAMS = [('timeline', 'خلينا نرجع', 'سنة أربعة وتمانين', 1.0), ('chain', 'في سبتمبر الاتحاد', 'وفي سبعة نوفمبر', 1.8)]


def run(cmd, **kw):
    print('+', ' '.join(map(str, cmd))[:200], flush=True)
    subprocess.run(list(map(str, cmd)), check=True, **kw)


def voice_and_words(vo):
    PUB.mkdir(parents=True, exist_ok=True)
    src = Path(vo).resolve() if vo else GUIDE / 'voice.wav'
    cap = WORK / ('mini_vo_captions' if vo else 'mini_tts/cap')
    if vo or not (cap / 'words_orig.json').exists():
        run([sys.executable, ROOT / 'captions/caption.py', 'transcribe', src, '--out', cap, '--model', 'medium' if vo else 'small'])
    orig = json.loads((cap / 'words_orig.json').read_text('utf-8'))
    words, ratio = realign(orig, SCRIPT.read_text('utf-8').split())
    print(f'script realigned onto the voice: match {ratio:.0%}')
    run(['ffmpeg', '-v', 'error', '-y', '-i', src, '-af', 'loudnorm=I=-14:TP=-1.5:LRA=11', '-ar', '48000', '-ac', '1', PUB / 'voice.wav'])
    (PUB / 'captions.json').write_text(json.dumps(words, ensure_ascii=False, indent=1), 'utf-8')
    return words


def finder(words):
    toks = [norm(w['text']) for w in words]

    def at(phrase, nth=1, end=False):
        p = [norm(t) for t in phrase.split()]
        p = [t for t in p if t]
        hits = [i for i in range(len(toks) - len(p) + 1) if toks[i:i + len(p)] == p]
        if len(hits) < nth:
            sys.exit(f'anchor not found in the voice-over: «{phrase}» #{nth}')
        i = hits[nth - 1]
        return words[i + len(p) - 1]['end'] if end else words[i]['start']
    return at


def photo(pid):
    hit = list(PHOTO.glob(f'*-{pid}.*'))
    if not hit:
        sys.exit(f'missing photo {pid}: run scripts/commons.py "<query>" --thumb --only {pid}')
    return hit[0]


def shot(k, pid, mode, n, out):
    """n frames, 1920x1080. Ken Burns move picked by k: push in, pull out, pan right, pan left."""
    if pid == 'dust':   # the 9:16 bokeh loop, centre band blown up to 16:9, darker
        run(['ffmpeg', '-v', 'error', '-y', '-stream_loop', '-1', '-ss', f'{(k * 2.3) % 9:.2f}', '-i', ROOT / 'output/dust_background.mp4',
             '-frames:v', n, '-vf', 'crop=1080:608:0:656,scale=1920:1080:flags=lanczos,eq=brightness=-0.04,fps=30,setsar=1',
             '-c:v', 'libx264', '-crf', '18', '-pix_fmt', 'yuv420p', out])
        return
    W, H = 3840, 2160
    if mode == 'fit':
        g = (f'[0]split[a][b];[a]scale={W}:{H}:force_original_aspect_ratio=increase,crop={W}:{H},boxblur=50:2,eq=brightness=-0.25[bg];'
             f'[b]scale=-2:{H}[fg];[bg][fg]overlay=(W-w)/2:0[c];[c]')
    else:
        g = f'[0]scale={W}:{H}:force_original_aspect_ratio=increase,crop={W}:{H}[c];[c]'
    look = 'boxblur=14:2,eq=brightness=-0.24:saturation=0.75,' if mode == 'soft' else 'eq=brightness=-0.04:contrast=1.05,'
    m = k % 4
    if m == 0:   z, x, y = f"1+0.12*on/{n}", 'iw/2-(iw/zoom/2)', 'ih/2-(ih/zoom/2)'
    elif m == 1: z, x, y = f"1.12-0.12*on/{n}", 'iw/2-(iw/zoom/2)', 'ih/2-(ih/zoom/2)'
    elif m == 2: z, x, y = '1.12', f'(iw-iw/zoom)*on/{n}', 'ih/2-(ih/zoom/2)'
    else:        z, x, y = '1.12', f'(iw-iw/zoom)*(1-on/{n})', 'ih/2-(ih/zoom/2)'
    g += f"{look}zoompan=z='{z}':x='{x}':y='{y}':d={n}:s=1920x1080:fps=30,setsar=1,format=yuv420p"
    run(['ffmpeg', '-v', 'error', '-y', '-i', photo(pid), '-filter_complex', g, '-frames:v', n, '-c:v', 'libx264', '-crf', '18', out])


def build_background(T, at):
    seg = WORK / 'mini_shots'
    seg.mkdir(exist_ok=True)
    starts = [0.0] + [at(ph) for ph, _, _ in SHOTS[1:]]
    edges = [round(x * 30) for x in starts] + [round(T * 30)]
    files, cuts, k = [], [], 0
    for i, (ph, pids, mode) in enumerate(SHOTS):
        a, b = edges[i], edges[i + 1]
        count = max(len(pids), math.ceil((b - a) / 30 / 3.4)) if pids != ['dust'] else 1
        bounds = [a + round((b - a) * j / count) for j in range(count + 1)]
        for j in range(count):
            pid, nf = pids[j % len(pids)], bounds[j + 1] - bounds[j]
            out = seg / f'{k:03d}_{pid}_{mode or "x"}_{nf}.mp4'          # cached: same shot -> same file
            if not out.exists():
                shot(k, pid, mode, nf, out)
            files.append(f"file '{out}'"); cuts.append(bounds[j] / 30); k += 1
    (seg / 'list.txt').write_text('\n'.join(files) + '\n')
    base = seg / 'base.mp4'
    run(['ffmpeg', '-v', 'error', '-y', '-f', 'concat', '-safe', '0', '-i', seg / 'list.txt', '-c', 'copy', base])

    # diagrams: crop the drawn area of the 9:16 render, put it on the right third
    ins, g, last, n = ['-i', base], ['[0]setpts=PTS-STARTPTS[b0]'], 'b0', 1
    for name, a_ph, b_ph, speed in DIAGRAMS:
        a, b = at(a_ph), at(b_ph) - 0.05
        ins += ['-c:v', 'libvpx-vp9', '-i', WORK / f'{name}.webm']
        g.append(f'[{n}]tpad=stop_mode=clone:stop_duration=60,setpts=(PTS-STARTPTS)/{speed},crop=920:1320:80:240,scale=-2:840,setpts=PTS+{a:.3f}/TB[t{n}]')
        g.append(f"[{last}][t{n}]overlay=x=W-w-110:y=40:format=auto:eof_action=pass:enable='between(t,{a:.3f},{b:.3f})'[b{n}]")
        last, n = f'b{n}', n + 1
    run(['ffmpeg', '-v', 'error', '-y', *ins, '-filter_complex', ';'.join(g), '-map', f'[{last}]', '-t', f'{T:.3f}',
         '-c:v', 'libx264', '-preset', 'medium', '-crf', '19', '-pix_fmt', 'yuv420p', '-r', '30', PUB / 'bg.mp4'])

    used = {p for _, pids, _ in SHOTS for p in pids if p != 'dust'}
    rows = [r for r in csv.DictReader((ROOT / 'licences.csv').open(encoding='utf-8'))
            if any(Path(r.get('file', '')).stem.endswith(f'-{p}') for p in used)]
    lines = sorted({f"{r['credit_ar']} ({r['descriptionurl']})" for r in rows})
    (ROOT / 'output/hossam-mini_credits.txt').write_text('مصادر الصور:\n' + '\n'.join(lines) + '\n', 'utf-8')
    return cuts


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--vo', help='your recording; default = the temporary guide voice')
    ap.add_argument('--skip-bg', action='store_true', help='reuse the last background (cards/sfx changes only)')
    a = ap.parse_args()
    words = voice_and_words(a.vo)
    at = finder(words)
    T = words[-1]['end'] + END
    e = lambda ph: at(ph, end=True)            # noqa: E731

    if not a.skip_bg:
        build_background(T, at)

    S = lambda ph, d=0.0: round(at(ph) + d, 2)          # noqa: E731
    chapters = [('خلينا نرجع', '1', 'البداية'), ('سبعتاشر نوفمبر', '2', 'هدف 89'), ('وفي نص الحكاية', '3', 'الصدمة'),
                ('في فبراير ألفين', '4', 'المدرب'), ('الرد ما جاش', '5', 'المونديال'), ('الأولى: فيفا', '6', 'الأزمات'),
                ('حسام حسن طول', '7', 'الخلاصة')]
    cards = [{'type': 'chapter', 'from': S(ph), 'to': S(ph, 3.2), 'props': {'n': n, 'title': t}} for ph, n, t in chapters]
    stmt = {'head': 'بيان', 'lines': ['قرر مجلس الإدارة إنهاء التعاقد', 'مع الجهاز الفني لمنتخب مصر'],
            'date': '7 نوفمبر 2026', 'stamp': 'إنهاء التعاقد'}
    cards += [
        {'type': 'stat', 'from': 0, 'to': e('لمصر.') + 0.3, 'props': {'to': 69, 'label': 'هدف دولي لمصر'}},
        {'type': 'stat', 'from': S('أول دور ستاشر'), 'to': e('العالم.') + 0.2, 'props': {'from': 32, 'to': 16, 'label': 'دور الـ16… لأول مرة'}},
        {'type': 'stat', 'from': S('وعقد لحد'), 'to': S('وبعد أقل') - 0.05, 'props': {'from': 2026, 'to': 2030, 'label': 'عقد لحد'}},
        {'type': 'statement', 'from': S('بيان من'), 'to': S('إزاي نفس') - 0.05, 'props': {**stmt, 'stampAt': 1.2}},
        {'type': 'title', 'from': S('تعرف حسام حسن'), 'to': S('خلينا نرجع') - 0.05, 'props': {'text': 'حسام حسن «العميد»', 'highlight': ['«العميد»']}},
        {'type': 'title', 'from': S('عرضية'), 'to': S('ومصر في كاس') - 0.05, 'props': {'text': 'عرضية… وراس حسام… جوّه!', 'highlight': ['جوّه!']}},
        {'type': 'stat', 'from': S('ومصر في كاس'), 'to': S('وبعدها؟ تلات') - 0.05, 'props': {'to': 56, 'label': 'سنة غياب عن كاس العالم', 'side': 'center'}},
        {'type': 'stat', 'from': S('وبعدها؟ تلات'), 'to': S('هدّاف بطولة') - 0.05, 'props': {'to': 3, 'label': 'بطولات أمم أفريقيا'}},
        {'type': 'stat', 'from': S('هدّاف بطولة'), 'to': S('ورفع كاس') - 0.05, 'props': {'to': 7, 'label': 'أهداف في أمم أفريقيا 98', 'side': 'center'}},
        {'type': 'title', 'from': S('سنة ألفين، هدّاف'), 'to': S('وهنا تفهم') - 0.05, 'props': {'text': 'من الأهلي… للزمالك', 'highlight': ['للزمالك']}},
        {'type': 'quote', 'from': S('لما يحس'), 'to': S('في فبراير ألفين') - 0.05, 'props': {'text': 'لما يحس إنه اتظلم… مش بيسكت', 'by': 'ودي ميزة… لحد ما تبقى مشكلة'}},
        {'type': 'stat', 'from': S('أربعة اتنين'), 'to': S('وبعدها الأرجنتين') - 0.05, 'props': {'to': 16, 'label': 'دور الـ16 لأول مرة في التاريخ', 'side': 'center'}},
        {'type': 'title', 'from': S('بس اللي حصل'), 'to': S('الأولى: فيفا') - 0.05, 'props': {'text': 'بعد الصافرة… اتغيّر كل حاجة', 'highlight': ['الصافرة…']}},
        {'type': 'tag', 'from': S('الأولى: فيفا'), 'to': S('التانية: توتر') - 0.05, 'props': {'sub': 'الأزمة 1 من 5', 'text': 'إيقاف 3 ماتشات من فيفا'}},
        {'type': 'tag', 'from': S('التانية: توتر'), 'to': S('التالتة: قال') - 0.05, 'props': {'sub': 'الأزمة 2 من 5', 'text': 'توتر مع محمد صلاح'}},
        {'type': 'quote', 'from': S('التالتة: قال'), 'to': S('الرابعة: خناقة', 0.7), 'props': {'text': '«منتهي»', 'by': 'الأزمة 3 من 5 · حسام حسن عن محمد الشناوي'}},
        {'type': 'tag', 'from': S('الرابعة: خناقة', 0.75), 'to': S('والخامسة: منع') - 0.05, 'props': {'sub': 'الأزمة 4 من 5', 'text': 'خناقة مع مصطفى محمد'}},
        {'type': 'tag', 'from': S('والخامسة: منع'), 'to': S('في سبتمبر الاتحاد') - 0.05, 'props': {'sub': 'الأزمة 5 من 5', 'text': 'منع من الظهور الإعلامي'}},
        {'type': 'statement', 'from': S('وفي سبعة نوفمبر'), 'to': S('حسام حسن طول') - 0.05, 'props': {**stmt, 'stampAt': 1.0}},
        {'type': 'compare', 'from': S('الطريقة دي جابت'), 'to': S('حسام حسن ما خسرش') - 0.05, 'props': {
            'right': {'title': 'اللي جابته', 'lines': ['69 هدف دولي', '3 بطولات أمم أفريقيا', 'دور الـ16 لأول مرة']},
            'left': {'title': 'اللي ودّته', 'lines': ['إيقاف من فيفا', 'أزمات مع النجوم', 'منع إعلامي', 'إنهاء التعاقد']}}},
        {'type': 'title', 'from': S('حسام حسن ما خسرش'), 'to': S('والسؤال ليك') - 0.05, 'props': {'text': 'ما خسرش في الملعب… خسر في الميكروفون', 'highlight': ['الميكروفون']}},
        {'type': 'title', 'from': S('لو كنت مكان'), 'to': e('فرصة؟') + 0.3, 'props': {'text': 'كنت هتقيله؟ ولا هتديله فرصة؟', 'highlight': ['هتقيله؟'], 'size': 104}},
    ]
    big = [S('بيان من', 1.2), S('عرضية', 1.0), S('أربعة اتنين'), S('«منتهي».', 0.1), S('وفي سبعة نوفمبر', 1.0), S('حسام حسن ما خسرش', 1.4)]
    flashes = [S(ph) for ph, _, _ in chapters] + [S('عرضية', 1.0), S('أربعة اتنين')]
    sfx = [{'src': 'sfx/whoosh.wav', 'at': round(t - 0.3, 2), 'volume': 0.45} for t in flashes]
    sfx += [{'src': 'sfx/hit.wav', 'at': t, 'volume': 0.7} for t in big]
    sfx += [{'src': 'sfx/typing.wav', 'at': S('بيان من', 0.25), 'volume': 0.35}, {'src': 'sfx/typing.wav', 'at': S('وفي سبعة نوفمبر', 0.25), 'volume': 0.35}]
    sfx += [{'src': 'sfx/riser.wav', 'at': round(S('ركلات ترجيح') - 1.4, 2), 'volume': 0.5}, {'src': 'sfx/riser.wav', 'at': round(S('بس اللي حصل') - 1.4, 2), 'volume': 0.5}]
    sfx += [{'src': 'sfx/whoosh.wav', 'at': round(c['from'] - 0.2, 2), 'volume': 0.3} for c in cards if c['type'] in ('tag', 'stat', 'compare')]
    props = {'bgVideo': 'ep/hossam-mini/bg.mp4', 'voiceover': 'ep/hossam-mini/voice.wav', 'captions': 'ep/hossam-mini/captions.json',
             'cards': cards, 'sfx': sfx, 'shakes': big, 'flashes': flashes, 'endCardSec': END,
             'endCard': {'text': 'اكتب رأيك في الكومنتات… واشترك', 'buttonText': 'اشترك'}}
    pf = WORK / 'mini_props.json'
    pf.write_text(json.dumps(props, ensure_ascii=False, indent=1), 'utf-8')

    run(['npx', 'remotion', 'render', 'src/index.ts', 'Wide', OUT, f'--props={pf}', '--log=error', '--codec=h264', '--crf=20',
         '--pixel-format=yuv420p', '--color-space=bt709', '--audio-codec=aac', '--concurrency=4'], cwd=ROOT / 'motion')

    chk = WORK / 'mini_check'
    chk.mkdir(exist_ok=True)
    for name, t in (('01_stat69', 1.5), ('02_statement', S('بيان من', 2.0)), ('03_title', S('تعرف حسام', 1.2)),
                    ('04_timeline', S('سنة أربعة وتمانين', -0.3)), ('05_cross', S('عرضية', 1.6)), ('06_xi', S('الرد ما جاش', 1.5)),
                    ('07_quote', S('«منتهي».', 0.4)), ('08_chain', S('وفي سبعة نوفمبر', -0.3)), ('09_compare', S('حسام حسن ما خسرش', -0.5)),
                    ('10_end', T - 1)):
        run(['ffmpeg', '-v', 'error', '-y', '-ss', f'{t:.2f}', '-i', OUT, '-frames:v', '1', chk / f'{name}.jpg'])
    print(f'done: {OUT} ({T:.1f}s); check frames in {chk}')


if __name__ == '__main__':
    main()
