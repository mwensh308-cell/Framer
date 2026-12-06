#!/usr/bin/env python3
"""Machiavelli long episode (16:9, 1920x1080/30, about 17-20 min).

    python3 episodes/machiavelli/build.py                              # temporary guide voice (MMS)
    python3 episodes/machiavelli/build.py --vo input/machiavelli/      # your recording: a folder of ch0..ch9 files
    python3 episodes/machiavelli/build.py --vo input/machiavelli/full.m4a   # or one file
    python3 episodes/machiavelli/build.py --skip-bg                    # cards / sound changes only

Text: episodes/machiavelli/script.txt. The voice is transcribed with faster-whisper and the script words are
realigned onto it, so every cut and card follows your pace (anchors below are script phrases).
Background: Commons paintings / photos with Ken Burns moves, a new shot about every 3.4 s; two diagrams
(timeline, chain) on the right. Remotion 'Wide': captions, chapter tags, quote / statement / stat / compare
cards, shake, flashes, sound effects.
Output: output/machiavelli.mp4, credits output/machiavelli_credits.txt, check frames work/machiavelli/check/.
"""
import argparse, csv, json, math, subprocess, sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
EP = ROOT / 'episodes/machiavelli'
WORK = ROOT / 'work/machiavelli'
PUB = ROOT / 'motion/public/ep/machiavelli'
SCRIPT = EP / 'script.txt'
GUIDE = WORK / 'tts'
PHOTO = ROOT / 'assets/photo/commons'
OUT = ROOT / 'output/machiavelli.mp4'
END = 5.0

sys.path.insert(0, str(ROOT / 'captions'))
from caption import norm, realign            # noqa: E402

# (anchor phrase, [Commons page ids or 'dust'], mode). Anchors are searched in order, each after the previous
# one. A segment runs to the next anchor and is cut into shots of about 3.4 s, cycling through its photos.
# mode: cover | fit (whole picture over a blurred copy) | soft (dim + blur, for cards and diagrams on top).
SHOTS = [
    # 0 hook
    ('فبراير ألف خمسمية', ['4622752'], 'soft'),
    ('راجل عنده أربعة', ['4622752'], 'cover'),
    ('يرفعوه لفوق', ['4622752'], 'fit'),
    ('ستّ مرات', ['dust'], ''),
    ('الراجل ده ما اعترفش', ['9578897'], 'soft'),
    ('وقعد في مزرعة', ['92777312'], 'cover'),
    ('كتاب صغير', ['174790543'], 'fit'),
    ('النهارده لو قلت', ['105518692'], 'cover'),
    ('بس السؤال اللي', ['9578897'], 'soft'),
    ('خليك معايا', ['131136214', '25671110', '87850086'], 'cover'),
    # 1 Florence
    ('تلاتة مايو', ['92777312'], 'soft'),
    ('فلورنسا وقتها', ['148622822', '38860057'], 'cover'),
    ('فيها البنوك', ['139570583', '26852555'], 'cover'),
    ('وكانت عايشة تحت', ['60849042', '105523635'], 'fit'),
    ('وعلى الورق', ['36710864'], 'cover'),
    ('في السنة دي', ['27120159'], 'cover'),
    ('أبوه، برناردو', ['15522692'], 'cover'),
    ('والكتب وقتها', ['174790543', '172029817'], 'fit'),
    ('الكتاب ده هيفضل', ['172029817'], 'soft'),
    ('ولما نيكولو كان', ['148622822'], 'soft'),
    ('يوم أحد', ['139570583'], 'cover'),
    ('عيلة منافسة', ['166450910'], 'fit'),
    ('وفي لحظة معينة', ['166450910'], 'cover'),
    ('جوليانو دي ميديتشي', ['60166303'], 'fit'),
    ('بس أخوه لورينزو', ['105523635', '24112573'], 'cover'),
    ('ورد لورينزو', ['171672024'], 'cover'),
    ('طفل عنده تسع', ['36710864'], 'soft'),
    # 2 Savonarola
    ('بس قبل كده', ['dust'], ''),
    ('سنة أربعة وتسعين', ['144633133', '15384345'], 'fit'),
    ('وعيلة ميديتشي، اللي', ['15384345'], 'cover'),
    ('والفراغ ده', ['dust'], ''),
    ('جيرولامو سافونارولا', ['21430085'], 'fit'),
    ('كان بيقف على المنبر', ['25671110'], 'cover'),
    ('والناس صدّقت', ['171672024'], 'soft'),
    ('وبيقولوا إن رسامين', ['26852555'], 'soft'),
    ('نيكولو الشاب', ['9578897'], 'cover'),
    ('وكان شايف حاجة', ['21430085'], 'soft'),
    ('وفعلاً. البابا', ['100409618', '106899351'], 'fit'),
    ('الناس اللي كانت بتهتف', ['25671110'], 'cover'),
    ('وفي تلاتة وعشرين', ['163751157', '152609168'], 'fit'),
    ('بعدها بسنين', ['118207304'], 'soft'),
    ('ومش هتصدّق', ['dust'], ''),
    # 3 secretary
    ('بعد إعدام سافونارولا', ['15187164'], 'cover'),
    ('ونيكولو ميكافيلي، اللي', ['65185683', '105518692'], 'fit'),
    ('ترجمة الكلام', ['15187164'], 'soft'),
    ('وفضل في الشغلانة', ['dust'], ''),
    ('اتبعت لفرنسا', ['11843246', '131136214'], 'fit'),
    ('وفي كل مرة', ['235935'], 'fit'),
    ('فلورنسا غنية', ['26852555'], 'cover'),
    ('وفي فرنسا', ['11843246'], 'soft'),
    # 4 Borgia
    ('بس الدرس الأكبر', ['dust'], ''),
    ('اتعلّمه من شاب', ['87850086'], 'soft'),
    ('تشيزاري بورجيا. ابن', ['87850086', '149751190'], 'fit'),
    ('أيوه… ابن البابا', ['100409618'], 'cover'),
    ('أبوه عمله كاردينال', ['15444894'], 'fit'),
    ('وبجيش، وبفلوس', ['150726481'], 'fit'),
    ('سنة ألف خمسمية واتنين', ['36710864'], 'cover'),
    ('وقعد ميكافيلي جنب', ['149751190', '85391153'], 'cover'),
    ('وتخيّل مين كمان', ['22127256'], 'fit'),
    ('خليني أحكيلك', ['87850086'], 'soft'),
    ('الحكاية الأولى', ['150726481'], 'soft'),
    ('بورجيا جاب راجل', ['dust'], ''),
    ('وريميرّو اتصرّف', ['26852555'], 'soft'),
    ('بس الناس كرهت', ['15444894'], 'soft'),
    ('في صباح يوم', ['117286315'], 'cover'),
    ('ميكافيلي كتب إن المنظر', ['117286315'], 'soft'),
    ('الرسالة كانت واضحة', ['87850086'], 'cover'),
    ('الحكاية التانية', ['26852555'], 'cover'),
    ('فبورجيا عمل نفسه', ['123335384'], 'cover'),
    ('وأول ما دخلوا', ['dust'], ''),
    ('وميكافيلي كان في المدينة', ['151253668'], 'fit'),
    ('ممكن تقول', ['149751190'], 'soft'),
    ('الراجل ده، في سنتين', ['150726481'], 'cover'),
    ('بس استنى', ['dust'], ''),
    ('سنة تلاتة، أبوه', ['106899351'], 'fit'),
    ('والبابا الجديد', ['100865', '131136214'], 'fit'),
    ('وفي شهور قليلة', ['15444894'], 'soft'),
    ('وميكافيلي اتعلّم الدرس', ['dust'], ''),
    # 5 militia
    ('ميكافيلي رجع فلورنسا', ['52322132'], 'cover'),
    ('فلورنسا لازم يبقى', ['26852555'], 'soft'),
    ('وفضل يزن', ['15187164'], 'cover'),
    ('بس قبل النجاح', ['22127256'], 'soft'),
    ('بيزا كانت عايشة', ['27120159', '92777312'], 'cover'),
    ('مشروع ضخم', ['32292133'], 'cover'),
    ('وفي الآخر؟ الحسابات', ['dust'], ''),
    ('ميكافيلي اتعلّم: الأفكار', ['9578897'], 'soft'),
    ('مدينة بيزا', ['154410354'], 'fit'),
    ('جيش ميكافيلي حاصرها', ['26852555'], 'cover'),
    ('ميكافيلي كان في قمة', ['105518692'], 'cover'),
    ('بس بعدها بتلات', ['dust'], ''),
    ('سنة اتناشر', ['235935'], 'cover'),
    ('وقابلوا جيش', ['150726481'], 'soft'),
    ('الفلاحين اللي', ['6632076'], 'cover'),
    ('وبراتو اتنهبت', ['6632076'], 'fit'),
    ('وفلورنسا استسلمت', ['36710864'], 'soft'),
    ('وعيلة ميديتشي رجعت', ['60849042', '27252846'], 'fit'),
    ('وفي سبعة نوفمبر', ['65185683'], 'soft'),
    # 6 prison
    ('بس الرفد', ['dust'], ''),
    ('بعدها بشهور', ['171672024'], 'soft'),
    ('ومن ضمن الأسامي', ['9578897'], 'soft'),
    ('اتقبض عليه', ['4622752'], 'cover'),
    ('الحبل… ستّ', ['4622752'], 'fit'),
    ('وما اعترفش. لأن', ['dust'], ''),
    ('والغريب إنه', ['25311253'], 'fit'),
    ('وبعدين حصلت', ['101192876'], 'fit'),
    ('وفلورنسا كلها احتفلت', ['148622822'], 'cover'),
    ('بس خرج لإيه', ['85391153'], 'soft'),
    ('فراح مزرعة', ['92777312', '32292133'], 'cover'),
    ('وفي ديسمبر من نفس', ['92777312'], 'soft'),
    ('قال له: الصبح', ['32292133'], 'cover'),
    ('وبعدين قال', ['25311253'], 'soft'),
    ('وفي آخر الجواب', ['174790543'], 'soft'),
    ('الكتيّب ده', ['dust'], ''),
    # 7 The Prince
    ('ميكافيلي كتب «الأمير» عشان', ['27252846'], 'fit'),
    ('أهداه لواحد', ['118261878', '27252846'], 'fit'),
    ('وبيقولوا إن لورينزو', ['27252846'], 'soft'),
    ('بس ليه الكتاب', ['dust'], ''),
    ('لأن قبل ميكافيلي', ['15187164'], 'soft'),
    ('ميكافيلي قال: ده كلام', ['9578897'], 'cover'),
    ('وكتب: «فيه فرق', ['9578897'], 'soft'),
    ('الفكرة الأولى', ['dust'], ''),
    ('ميكافيلي سأل', ['105518692'], 'soft'),
    ('وجاوب: الأحسن', ['41928036'], 'soft'),
    ('بس انتبه', ['52322132'], 'soft'),
    ('الفكرة التانية', ['dust'], ''),
    ('الأسد قوي', ['26852555'], 'soft'),
    ('فالحاكم لازم', ['87850086'], 'cover'),
    ('الفكرة التالتة', ['dust'], ''),
    ('ميكافيلي قال إن الحظ', ['15522692', '27120159'], 'cover'),
    ('بس الشاطر', ['15522692'], 'soft'),
    ('وقال إن الحظ', ['27120159'], 'soft'),
    ('الفكرة الرابعة', ['dust'], ''),
    ('ميكافيلي قال: لو مضطر', ['117286315'], 'soft'),
    ('لكن الخير', ['148622822'], 'soft'),
    ('الفكرة الخامسة', ['dust'], ''),
    ('الأغنيا والكبار', ['36710864'], 'cover'),
    ('والحاكم اللي يبني', ['139570583'], 'soft'),
    ('وده كلام غريب', ['174790543'], 'soft'),
    ('وآخر فصل', ['235935'], 'soft'),
    ('فجأة ميكافيلي', ['235935', '150726481'], 'fit'),
    ('وبيختم بأبيات', ['26852555'], 'soft'),
    ('يعني الكتاب اللي', ['9578897'], 'soft'),
    ('وهنا لازم نصحّح', ['dust'], ''),
    ('ميكافيلي… عمره', ['41928036'], 'cover'),
    ('اللي كتبه إن', ['172029817'], 'soft'),
    ('وفي حاجة تانية', ['174790543'], 'fit'),
    ('ميكافيلي نفسه كتب', ['172029817'], 'fit'),
    ('وفي الكتاب ده، دافع', ['15187164'], 'soft'),
    ('فمين ميكافيلي', ['85391153'], 'soft'),
    ('فيلسوف فرنساوي', ['21865896'], 'fit'),
    # 8 last years
    ('السنين اللي بعد', ['25311253'], 'soft'),
    ('كتب مسرحية', ['101192876'], 'cover'),
    ('وكتب كتاب عن فن', ['26852555'], 'cover'),
    ('وبعدين جت سنة', ['dust'], ''),
    ('جيش الإمبراطور', ['148024603', '6632076'], 'fit'),
    ('الجمهورية… اللي', ['36710864'], 'soft'),
    ('فقدّم على', ['65185683'], 'cover'),
    ('والجمهورية رفضته', ['15187164'], 'soft'),
    ('ميديتشي شايفاه', ['60849042'], 'soft'),
    ('وفي حكاية بتتقال', ['dust'], ''),
    ('بيقولوا إنه حكى', ['139570583'], 'soft'),
    ('وبعدين شاف رجالة', ['26852555'], 'soft'),
    ('فميكافيلي قال: أنا', ['9578897'], 'soft'),
    ('حقيقة ولا نكتة', ['105518692'], 'soft'),
    ('بعدها بأيام', ['85391153'], 'fit'),
    ('وكتاب «الأمير» ما اتنشرش', ['25311253'], 'soft'),
    # 9 legacy
    ('وأول ما اتنشر', ['dust'], ''),
    ('الكنيسة حطّته', ['131136214'], 'soft'),
    ('وفي إنجلترا', ['63441551'], 'fit'),
    ('وملك بروسيا', ['93500917'], 'fit'),
    ('وفضل اسم الراجل', ['dust'], ''),
    ('بس لو بصّيت', ['9578897'], 'soft'),           # timeline diagram on the right
    ('وفي القرن العشرين', ['dust'], ''),
    ('بيسألوك أسئلة', ['105518692'], 'soft'),
    ('يعني اسم الراجل', ['41928036'], 'cover'),
    ('بس فلورنسا نفسها', ['115681038', '132423716'], 'cover'),
    ('ومكتوب عليه', ['132423716'], 'soft'),
    ('ودلوقتي السؤال', ['9578897'], 'soft'),
    ('اكتب رأيك', ['148622822'], 'soft'),
]
# (name, from anchor, to anchor, playback speed)
DIAGRAMS = [('chain', 'وفي ديسمبر من نفس', 'قال له: الصبح', 1.1), ('timeline', 'بس لو بصّيت', 'وفي القرن العشرين', 1.0)]
CHAPTER_FILES = ['ch0_hook', 'ch1_florence', 'ch2_savonarola', 'ch3_secretary', 'ch4_borgia', 'ch5_militia',
                 'ch6_torture', 'ch7_prince', 'ch8_death', 'ch9_end']


def run(cmd, **kw):
    print('+', ' '.join(map(str, cmd))[:200], flush=True)
    subprocess.run(list(map(str, cmd)), check=True, **kw)


def join_chapters(folder):
    """input/machiavelli/ch0_hook.m4a … ch9_end.m4a (or ch0.m4a … ch9.m4a) -> one wav, 0.6 s between chapters."""
    files = []
    for i, key in enumerate(CHAPTER_FILES):
        hit = sorted(folder.glob(f'{key}.*')) or sorted(folder.glob(f'ch{i}.*')) or sorted(folder.glob(f'ch{i}_*.*'))
        if not hit:
            sys.exit(f'missing recording for chapter {i}: put {folder}/{key}.m4a')
        files.append(hit[0])
    ins = sum((['-i', f] for f in files), [])
    g = ''.join(f'[{i}]aresample=48000,aformat=channel_layouts=mono,apad=pad_dur=0.6[a{i}];' for i in range(len(files)))
    g += ''.join(f'[a{i}]' for i in range(len(files))) + f'concat=n={len(files)}:v=0:a=1[o]'
    out = WORK / 'vo_joined.wav'
    run(['ffmpeg', '-v', 'error', '-y', *ins, '-filter_complex', g, '-map', '[o]', out])
    return out


def voice_and_words(vo):
    PUB.mkdir(parents=True, exist_ok=True)
    if vo:
        p = Path(vo).resolve()
        src = join_chapters(p) if p.is_dir() else p
        cap = WORK / 'vo_captions'
    else:
        src, cap = GUIDE / 'voice.wav', GUIDE / 'cap'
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

    def hits(phrase):
        p = [t for t in (norm(x) for x in phrase.split()) if t]
        return [i for i in range(len(toks) - len(p) + 1) if toks[i:i + len(p)] == p], len(p)

    def at(phrase, nth=1, end=False):
        h, n = hits(phrase)
        if len(h) < nth:
            sys.exit(f'anchor not found in the voice-over: «{phrase}» #{nth}')
        return words[h[nth - 1] + n - 1]['end'] if end else words[h[nth - 1]]['start']

    def seq(phrases):
        """start times of phrases searched in order, each after the previous hit"""
        out, last = [], -1
        for ph in phrases:
            h, _ = hits(ph)
            h = [i for i in h if i > last]
            if not h:
                sys.exit(f'anchor not found (in order) in the voice-over: «{ph}»')
            last = h[0]
            out.append(words[last]['start'])
        return out
    return at, seq


def photo(pid):
    hit = list(PHOTO.glob(f'*-{pid}.*'))
    if not hit:
        sys.exit(f'missing photo {pid}: run scripts/commons.py "<query>" --thumb --only {pid}')
    return hit[0]


def shot(k, pid, mode, n, out):
    """n frames, 1920x1080. Ken Burns move picked by k: push in, pull out, pan right, pan left."""
    if pid == 'dust':
        run(['ffmpeg', '-v', 'error', '-y', '-stream_loop', '-1', '-ss', f'{(k * 2.3) % 9:.2f}', '-i', ROOT / 'output/dust_background.mp4',
             '-frames:v', n, '-vf', 'crop=1080:608:0:656,scale=1920:1080:flags=lanczos,eq=brightness=-0.04,fps=30,setsar=1',
             '-c:v', 'libx264', '-crf', '18', '-pix_fmt', 'yuv420p', out])
        return
    W, H = 3840, 2160
    if mode == 'fit':
        g = (f'[0]split[a][b];[a]scale={W}:{H}:force_original_aspect_ratio=increase,crop={W}:{H},boxblur=50:2,eq=brightness=-0.25[bg];'
             f'[b]scale=-2:{H}[fg0];[fg0]scale=w=min(iw\\,{W}):h=-2[fg];[bg][fg]overlay=(W-w)/2:(H-h)/2[c];[c]')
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


def build_background(T, at, seq):
    seg = WORK / 'shots'
    seg.mkdir(parents=True, exist_ok=True)
    starts = [0.0] + seq([ph for ph, _, _ in SHOTS])[1:]
    edges = [round(x * 30) for x in starts] + [round(T * 30)]
    files, k = [], 0
    for i, (ph, pids, mode) in enumerate(SHOTS):
        a, b = edges[i], edges[i + 1]
        if b <= a:
            sys.exit(f'empty segment at «{ph}»')
        count = max(len(pids), math.ceil((b - a) / 30 / 3.4)) if pids != ['dust'] else 1
        bounds = [a + round((b - a) * j / count) for j in range(count + 1)]
        for j in range(count):
            pid, nf = pids[j % len(pids)], bounds[j + 1] - bounds[j]
            out = seg / f'{k:03d}_{pid}_{mode or "x"}_{nf}.mp4'          # cached: same shot -> same file
            if not out.exists():
                shot(k, pid, mode, nf, out)
            files.append(f"file '{out}'"); k += 1
    (seg / 'list.txt').write_text('\n'.join(files) + '\n')
    base = seg / 'base.mp4'
    run(['ffmpeg', '-v', 'error', '-y', '-f', 'concat', '-safe', '0', '-i', seg / 'list.txt', '-c', 'copy', base])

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
    (ROOT / 'output/machiavelli_credits.txt').write_text('مصادر الصور (ويكيميديا كومنز):\n' + '\n'.join(lines) + '\n', 'utf-8')


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--vo', help='your recording: one file, or a folder with ch0_hook … ch9_end; default = guide voice')
    ap.add_argument('--skip-bg', action='store_true', help='reuse the last background (cards / sfx changes only)')
    a = ap.parse_args()
    words = voice_and_words(a.vo)
    at, seq = finder(words)
    T = words[-1]['end'] + END
    if not a.skip_bg:
        build_background(T, at, seq)

    S = lambda ph, d=0.0, nth=1: round(at(ph, nth) + d, 2)          # noqa: E731
    E = lambda ph, d=0.0, nth=1: round(at(ph, nth, end=True) + d, 2)  # noqa: E731

    def card(t, a_ph, b_ph, **props):
        a_t = a_ph if isinstance(a_ph, (int, float)) else S(a_ph)
        b_t = b_ph if isinstance(b_ph, (int, float)) else S(b_ph) - 0.05
        return {'type': t, 'from': a_t, 'to': b_t, 'props': props}

    def year(a_ph, b_ph, y, label, side='center'):
        return card('stat', a_ph, b_ph, **{'from': y - 40, 'to': y, 'label': label, 'side': side})

    chapters = [('تلاتة مايو', '1', 'فلورنسا'), ('بس قبل كده', '2', 'الراهب'), ('بعد إعدام سافونارولا', '3', 'السكرتير'),
                ('بس الدرس الأكبر', '4', 'بورجيا'), ('ميكافيلي رجع فلورنسا', '5', 'الجيش'), ('بس الرفد', '6', 'الزنزانة'),
                ('ميكافيلي كتب «الأمير» عشان', '7', '«الأمير»'), ('السنين اللي بعد', '8', 'آخر الأيام'), ('وأول ما اتنشر', '9', 'اللعنة')]
    cards = [{'type': 'chapter', 'from': S(ph), 'to': S(ph, 3.4), 'props': {'n': n, 'title': t}} for ph, n, t in chapters]
    fired_at = S('مرفود') - S('وفي سبعة نوفمبر')
    cards += [
        # 0 hook
        card('title', 0, 'راجل عنده', text='فلورنسا · فبراير 1513', highlight=['1513']),
        card('stat', 'ستّ مرات', 'الراجل ده ما', to=6, label='مرات… على الحبل', side='center'),
        card('stat', 'اتمنع من الكنيسة', 'النهارده لو قلت', to=400, prefix='+', label='سنة ممنوع من الكنيسة'),
        card('title', 'النهارده لو قلت', 'بس السؤال اللي', text='«ميكافيلي» = نصّاب؟', highlight=['نصّاب؟']),
        card('compare', 'بس السؤال اللي', 'خليك معايا', right={'title': 'شيطان؟', 'lines': ['علّم الحكام الشر']},
             left={'title': 'ولا صريح؟', 'lines': ['قال اللي بيعملوه في السر']}),
        # 1 Florence
        year('تلاتة مايو', 'فلورنسا وقتها', 1469, 'نيكولو ميكافيلي يتولد'),
        card('title', 'دي كانت نيويورك', 'فيها البنوك', text='نيويورك بتاعة الدنيا', highlight=['نيويورك']),
        card('tag', 'وكانت عايشة تحت', 'وعلى الورق', text='آل ميديتشي', sub='أغنى عيلة بنوك في أوروبا'),
        card('tag', 'أبوه، برناردو', 'والكتب وقتها', text='برناردو ميكافيلي', sub='محامي… بيحب الكتب'),
        card('stat', 'ولما نيكولو كان', 'يوم أحد', to=9, label='سنين… وأول درس في السياسة', side='center'),
        card('tag', 'عيلة منافسة', 'وفي لحظة معينة', text='مؤامرة باتزي', sub='عيد القيامة · 1478'),
        card('title', 'طلعت السكاكين', 'جوليانو دي ميديتشي', text='طلعت السكاكين', highlight=['السكاكين']),
        card('quote', 'طفل عنده تسع', 'بس قبل كده', text='السلطة بتتاخد بالسكينة… وبتتحمي بالحبل', by='أول درس شافه نيكولو'),
        # 2 Savonarola
        year('سنة أربعة وتسعين', 'وعيلة ميديتشي، اللي', 1494, 'شارل التامن يدخل إيطاليا', side='left'),
        card('tag', 'جيرولامو سافونارولا', 'كان بيقف على المنبر', text='جيرولامو سافونارولا', sub='الراهب اللي حكم فلورنسا'),
        card('title', 'والناس صدّقت', 'وبيقولوا إن رسامين', text='«محرقة الأباطيل»', highlight=['الأباطيل»']),
        year('وفي تلاتة وعشرين', 'بعدها بسنين', 1498, '23 مايو… إعدام سافونارولا', side='left'),
        card('quote', 'بعدها بسنين', 'ومش هتصدّق', text='كل الأنبيا اللي معاهم سلاح انتصروا… واللي من غير سلاح خسروا', by='ميكافيلي — «الأمير»'),
        # 3 secretary
        card('stat', 'ونيكولو ميكافيلي، اللي', 'ترجمة الكلام', to=29, label='سنة… مستشار تاني للجمهورية'),
        card('tag', 'ترجمة الكلام', 'وفضل في الشغلانة', text='دبلوماسي · مخابرات · تقارير', sub='الشغلانة بلغة النهارده'),
        card('stat', 'وفضل في الشغلانة', 'اتبعت لفرنسا', to=14, label='سنة في خدمة الجمهورية', side='center'),
        card('tag', 'اتبعت لفرنسا', 'وفي كل مرة', text='فرنسا · روما · ألمانيا', sub='مهمات ميكافيلي'),
        card('quote', 'وفي فرنسا', 'فميكافيلي رد', text='الإيطاليين ما يفهموش في الحرب', by='فرنساوي لميكافيلي'),
        card('quote', 'فميكافيلي رد', 'بس الدرس الأكبر', text='والفرنساويين ما يفهموش في السياسة', by='رد ميكافيلي'),
        # 4 Borgia
        card('stat', 'اتعلّمه من شاب', 'تشيزاري بورجيا. ابن', to=27, label='سنة… وإيطاليا كلها مرعوبة منه'),
        card('tag', 'تشيزاري بورجيا. ابن', 'أبوه عمله كاردينال', text='تشيزاري بورجيا', sub='ابن البابا ألكسندر السادس'),
        card('tag', 'وتخيّل مين كمان', 'خليني أحكيلك', text='ليوناردو دافنشي', sub='مهندس عسكري عند بورجيا'),
        card('tag', 'الحكاية الأولى', 'بورجيا جاب راجل', text='رومانيا… فوضى وعصابات', sub='الحكاية 1 من 2'),
        card('quote', 'ميكافيلي كتب إن المنظر', 'الرسالة كانت واضحة', text='«مبسوطين ومذهولين في نفس الوقت»', by='ميكافيلي عن أهل تشيزينا'),
        card('tag', 'الحكاية التانية', 'فبورجيا عمل نفسه', text='القادة اتآمروا', sub='الحكاية 2 من 2'),
        card('title', 'وأول ما دخلوا', 'وميكافيلي كان في المدينة', text='اتقبض عليهم… واتخنقوا', highlight=['واتخنقوا']),
        card('compare', 'ممكن تقول', 'بس استنى', right={'title': 'مجرم', 'lines': ['كداب', 'قاسي', 'قاتل']},
             left={'title': 'بس…', 'lines': ['في سنتين بنى دولة', 'فلورنسا ما قدرتش في 20 سنة']}),
        card('tag', 'والبابا الجديد', 'وفي شهور قليلة', text='البابا يوليوس التاني', sub='عدو بورجيا'),
        card('quote', 'وميكافيلي اتعلّم الدرس', 'ميكافيلي رجع فلورنسا', text='مهما كنت شاطر… في حاجة اسمها الحظ', by='الدرس التاني'),
        # 5 militia
        card('title', 'فلورنسا لازم يبقى', 'وفضل يزن', text='جيش من ولادها… مش مأجورين', highlight=['ولادها…']),
        card('tag', 'بيزا كانت عايشة', 'مشروع ضخم', text='تحويل نهر أرنو', sub='1504 · مع ليوناردو دافنشي'),
        card('title', 'وفي الآخر؟ الحسابات', 'ميكافيلي اتعلّم: الأفكار', text='فشل ذريع', highlight=['ذريع'], size=140),
        year('جيش ميكافيلي حاصرها', 'ميكافيلي كان في قمة', 1509, 'بيزا تستسلم'),
        card('tag', 'وقابلوا جيش', 'الفلاحين اللي', text='براتو · 1512', sub='الامتحان الحقيقي'),
        card('stat', 'وعيلة ميديتشي رجعت', 'وفي سبعة نوفمبر', to=18, label='سنة برّه… ورجعوا', side='center'),
        card('statement', 'وفي سبعة نوفمبر', 'بس الرفد', head='جمهورية فلورنسا', lines=['يُعفى نيكولو ميكافيلي', 'من جميع مناصبه'],
             date='7 نوفمبر 1512', stamp='مرفود', stampAt=round(max(1.0, fired_at), 2)),
        # 6 prison
        card('stat', 'الحبل… ستّ', 'وما اعترفش. لأن', to=6, label='مرات… وما اعترفش', side='center'),
        card('tag', 'والغريب إنه', 'حتى وهو متعلّق', text='شعر من الزنزانة', sub='أبيات ساخرة… وطلب رحمة بنكتة'),
        card('tag', 'وبعدين حصلت', 'وفلورنسا كلها احتفلت', text='البابا ليو العاشر', sub='أول بابا من عيلة ميديتشي'),
        card('tag', 'فراح مزرعة', 'وفي ديسمبر من نفس', text='سان أندريا', sub='المنفى… برّه فلورنسا'),
        card('quote', 'ولما الليل', 'وفي آخر الجواب', text='لما الليل ييجي… ألبس هدوم الملوك، وأدخل على الرجالة القدام', by='ميكافيلي — جواب لفيتوري، ديسمبر 1513'),
        card('title', 'الكتيّب ده', 'ميكافيلي كتب «الأمير» عشان', text='«الأمير»', highlight=['«الأمير»'], size=160),
        # 7 The Prince
        card('title', 'واهتم أكتر', 'بس ليه الكتاب', text='كلاب الصيد… أهم من «الأمير»', highlight=['كلاب']),
        card('compare', 'لأن قبل ميكافيلي', 'وكتب: «فيه فرق', right={'title': 'الكتب القديمة', 'lines': ['كريم', 'رحيم', 'صادق', 'أمين']},
             left={'title': 'ميكافيلي', 'lines': ['ده كلام جميل…', 'بس مش ده اللي بيحصل']}),
        card('quote', 'وكتب: «فيه فرق', 'الفكرة الأولى', text='فيه فرق كبير بين إزاي الناس عايشة… وإزاي المفروض تعيش', by='«الأمير» — الفصل 15'),
        card('tag', 'الفكرة الأولى', 'ميكافيلي سأل', text='الحب ولا الخوف؟', sub='الفكرة 1 من 5'),
        card('compare', 'وجاوب: الأحسن', 'بس انتبه', right={'title': 'الحب', 'lines': ['وقت ما يعجب الناس']},
             left={'title': 'الخوف', 'lines': ['وقت ما إنت تقرر', '«أأمن»']}),
        card('quote', 'بس انتبه', 'الفكرة التانية', text='خلّي الناس تخاف منك… بس إياك يكرهوك', by='«الأمير» — الفصل 17'),
        card('tag', 'الفكرة التانية', 'الأسد قوي', text='الأسد والتعلب', sub='الفكرة 2 من 5'),
        card('compare', 'الأسد قوي', 'الفكرة التالتة', right={'title': 'الأسد', 'lines': ['قوي', 'ما يشوفش الفخ']},
             left={'title': 'التعلب', 'lines': ['بيشوف الفخ', 'ضعيف قدام الديابة']}),
        card('tag', 'الفكرة التالتة', 'ميكافيلي قال إن الحظ', text='الحظ', sub='الفكرة 3 من 5'),
        card('stat', 'وقال إن الحظ', 'الفكرة الرابعة', to=50, prefix='%', label='حظ… والنص التاني في إيدينا', side='center'),
        card('tag', 'الفكرة الرابعة', 'ميكافيلي قال: لو مضطر', text='الضربة الواحدة', sub='الفكرة 4 من 5'),
        card('tag', 'الفكرة الخامسة', 'الأغنيا والكبار', text='اعتمد على الشعب', sub='الفكرة 5 من 5'),
        card('quote', 'والحاكم اللي يبني', 'وده كلام غريب', text='اللي يبني نفسه على الشعب… أثبت', by='«الأمير» — الفصل 9'),
        card('title', 'يعني الكتاب اللي', 'وهنا لازم نصحّح', text='كتاب «الشيطان»… آخره نداء لتحرير بلد', highlight=['لتحرير']),
        card('title', 'الجملة اللي الكل', 'ميكافيلي… عمره', text='«الغاية تبرر الوسيلة»', highlight=['تبرر']),
        card('title', 'ميكافيلي… عمره', 'اللي كتبه إن', text='عمره ما كتبها!', highlight=['كتبها!'], size=140),
        card('compare', 'اللي كتبه إن', 'وفي حاجة تانية', right={'title': 'الشائع', 'lines': ['«الغاية تبرر الوسيلة»']},
             left={'title': 'اللي كتبه فعلاً', 'lines': ['الناس بتحكم بالنتيجة', 'وصف… مش وصية']}),
        card('tag', 'ميكافيلي نفسه كتب', 'وفي الكتاب ده، دافع', text='«المطارحات»', sub='عن تاريخ روما بتاع ليفي'),
        card('quote', 'وقال إن الشعب', 'فمين ميكافيلي', text='الشعب أعقل وأوفى من أي أمير', by='ميكافيلي — «المطارحات»'),
        card('tag', 'فيلسوف فرنساوي', 'السنين اللي بعد', text='جان جاك روسو', sub='«الأمير» كتاب للجمهوريين'),
        # 8 last years
        card('tag', 'كتب مسرحية', 'وكتب كتاب عن فن', text='«ماندراجولا»', sub='كوميديا… والبابا عايز يتفرج'),
        year('وبعدين جت سنة', 'الجمهورية… اللي', 1527, 'نهب روما'),
        card('title', 'والجمهورية رفضته', 'ميديتشي شايفاه', text='الجمهورية رفضته', highlight=['رفضته']),
        card('compare', 'ميديتشي شايفاه', 'وفي حكاية بتتقال', right={'title': 'ميديتشي', 'lines': ['شايفاه بتاع الجمهورية']},
             left={'title': 'الجمهورية', 'lines': ['شايفاه بتاع ميديتشي']}),
        card('quote', 'فميكافيلي قال: أنا', 'حقيقة ولا نكتة', text='أفضّل أروح معاهم… وأفضل أتكلم في السياسة', by='حلم ميكافيلي — حكاية ما اتأكدتش'),
        card('stat', 'بعدها بأيام', 'وكتاب «الأمير» ما اتنشرش', to=58, label='سنة… 21 يونيو 1527', side='center'),
        year('وكتاب «الأمير» ما اتنشرش', 'وأول ما اتنشر', 1532, '«الأمير» يتنشر أخيراً'),
        # 9 legacy
        year('الكنيسة حطّته', 'وفي إنجلترا', 1559, 'قايمة الكتب الممنوعة'),
        card('tag', 'وفي إنجلترا', 'وملك بروسيا', text='شكسبير', sub='«ميكافيلي القاتل»'),
        card('tag', 'وملك بروسيا', 'وفضل اسم الراجل', text='فريدريك الكبير', sub='كتاب «ضد ميكافيلي»'),
        card('stat', 'وفضل اسم الراجل', 'بس لو بصّيت', to=500, label='سنة… والاسم مرادف للخبث', side='center'),
        card('tag', 'وفي القرن العشرين', 'يعني اسم الراجل', text='اختبار MACH-IV', sub='مقياس «الميكافيلية» · 1970'),
        card('quote', 'ومكتوب عليه', 'ودلوقتي السؤال', text='مفيش مديح يقدر يساوي اسم بالحجم ده', by='TANTO NOMINI NULLUM PAR ELOGIUM — قبره، 1787'),
        card('title', 'ميكافيلي كان شيطان', 'اكتب رأيك', text='شيطان؟ ولا صريح زيادة عن اللزوم؟', highlight=['شيطان؟'], size=96),
    ]
    big = [S('ستّ مرات'), S('طلعت السكاكين'), S('سافونارولا اتشنق'), S('مقطوعة نصّين'), S('اتخنقوا'), S('فجريوا'),
           round(S('وفي سبعة نوفمبر') + max(1.0, fired_at), 2), S('الحبل… ستّ'), S('ميكافيلي… عمره', 0.6), S('نيكولو ميكافيلي مات')]
    flashes = [S(ph) for ph, _, _ in chapters] + [S('طلعت السكاكين'), S('الكتيّب ده')]
    sfx = [{'src': 'sfx/whoosh.wav', 'at': round(t - 0.3, 2), 'volume': 0.45} for t in flashes]
    sfx += [{'src': 'sfx/hit.wav', 'at': t, 'volume': 0.7} for t in big]
    sfx += [{'src': 'sfx/typing.wav', 'at': S('وفي سبعة نوفمبر', 0.25), 'volume': 0.35}]
    sfx += [{'src': 'sfx/riser.wav', 'at': round(S(ph) - 1.4, 2), 'volume': 0.5}
            for ph in ('ستّ مرات', 'وفي لحظة معينة', 'في صباح يوم', 'الفلاحين اللي', 'الكتيّب ده', 'ميكافيلي… عمره')]
    sfx += [{'src': 'sfx/whoosh.wav', 'at': round(c['from'] - 0.2, 2), 'volume': 0.3} for c in cards if c['type'] in ('tag', 'stat', 'compare')]
    sfx = [s for s in sfx if s['at'] >= 0]
    props = {'bgVideo': 'ep/machiavelli/bg.mp4', 'voiceover': 'ep/machiavelli/voice.wav', 'captions': 'ep/machiavelli/captions.json',
             'cards': cards, 'sfx': sfx, 'shakes': big, 'flashes': flashes, 'endCardSec': END,
             'endCard': {'text': 'اكتب رأيك في الكومنتات… واشترك', 'buttonText': 'اشترك'}}
    pf = WORK / 'props.json'
    pf.write_text(json.dumps(props, ensure_ascii=False, indent=1), 'utf-8')

    run(['npx', 'remotion', 'render', 'src/index.ts', 'Wide', OUT, f'--props={pf}', '--log=error', '--codec=h264', '--crf=20',
         '--pixel-format=yuv420p', '--color-space=bt709', '--audio-codec=aac', '--concurrency=4'], cwd=ROOT / 'motion')

    chk = WORK / 'check'
    chk.mkdir(exist_ok=True)
    for name, t in (('01_hook', 1.5), ('02_stat6', S('ستّ مرات', 1.2)), ('03_compare', S('بس السؤال اللي', 2.5)),
                    ('04_quote', S('طفل عنده تسع', 2.0)), ('05_tag', S('جيرولامو سافونارولا', 1.5)), ('06_title', S('والناس صدّقت', 2.0)),
                    ('07_compare', S('ممكن تقول', 3.0)), ('08_statement', S('بس الرفد', -0.4)), ('09_chain', S('قال له: الصبح', -0.4)),
                    ('10_quote', S('ولما الليل', 3.0)), ('11_compare', S('الأسد قوي', 3.0)), ('12_myth', S('اللي كتبه إن', 3.0)),
                    ('13_timeline', S('وفي القرن العشرين', -0.4)), ('14_tag_latin', S('وفي القرن العشرين', 1.5)), ('15_end', T - 1)):
        run(['ffmpeg', '-v', 'error', '-y', '-ss', f'{t:.2f}', '-i', OUT, '-frames:v', '1', chk / f'{name}.jpg'])
    print(f'done: {OUT} ({T:.1f}s); check frames in {chk}')


if __name__ == '__main__':
    main()
