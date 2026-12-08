#!/usr/bin/env python3
"""Rasputin long episode (16:9, 1920x1080/30, about 20-23 min).

    python3 episodes/rasputin/build.py                              # temporary guide voice (MMS)
    python3 episodes/rasputin/build.py --vo input/rasputin/      # your recording: a folder of ch0..ch10 files
    python3 episodes/rasputin/build.py --vo input/rasputin/full.m4a   # or one file
    python3 episodes/rasputin/build.py --skip-bg                    # cards / sound changes only

Text: episodes/rasputin/script.txt. The voice is transcribed with faster-whisper and the script words are
realigned onto it, so every cut and card follows your pace (anchors below are script phrases).
Background: Commons paintings / photos with Ken Burns moves, a new shot about every 3.4 s; two diagrams
(timeline, chain) on the right. Remotion 'Wide' with film grain: captions, chapter tags, a cast row that fills up,
portrait / tally / quote / statement / stat / compare cards, shake, flashes, sound effects.
Output: output/rasputin.mp4, credits output/rasputin_credits.txt, check frames work/rasputin/check/.
"""
import argparse, csv, json, math, subprocess, sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
EP = ROOT / 'episodes/rasputin'
WORK = ROOT / 'work/rasputin'
PUB = ROOT / 'motion/public/ep/rasputin'
SCRIPT = EP / 'script.txt'
GUIDE = WORK / 'tts'
PHOTO = ROOT / 'assets/photo/commons'
OUT = ROOT / 'output/rasputin.mp4'
END = 5.0
HOOK = 5.5          # cold open before the voice: fast cuts + a question on screen
HOOK_SHOTS = ['9028986', '175691998', '3266736']

sys.path.insert(0, str(ROOT / 'captions'))
from caption import norm, realign            # noqa: E402

# (anchor phrase, [Commons page ids or 'dust'], mode). Anchors are searched in order, each after the previous
# one. A segment runs to the next anchor and is cut into shots of about 3.4 s, cycling through its photos.
# mode: cover | fit (whole picture over a blurred copy) | soft (dim + blur, for cards and diagrams on top).
# (anchor phrase, [Commons page ids | 'dust' | 'v:<file>@<start sec>'], mode). Anchors are searched in order.
# mode: cover | fit (whole picture over a blurred copy) | soft (dim + blur, for cards on top).
SHOTS = [
    # 0 hook
    ('ليلة من ليالي', ['48214874'], 'soft'),
    ('قصر على نهر', ['48214874'], 'cover'),
    ('على الترابيزة', ['175691998'], 'cover'),
    ('الضيف ياكل', ['1354206'], 'fit'),
    ('صاحب القصر يطلع', ['23560931'], 'fit'),
    ('وبعد شوية… يفتح', ['9028986'], 'cover'),
    ('رصاصة تانية', ['3266736'], 'cover'),
    ('الراجل ده اسمه', ['3279588'], 'soft'),
    ('ونفس الليلة دي', ['2608858'], 'soft'),
    ('وبعد أقل من سنتين', ['21391922'], 'fit'),
    ('بس الحكاية دي', ['dust'], ''),
    ('فخليك معايا', ['33995398', '2601642'], 'cover'),
    ('ولا الحقيقة… أغرب', ['106507931'], 'soft'),
    # 1 Siberia
    ('خلينا نرجع', ['dust'], ''),
    ('سنة ألف تمانمية تسعة', ['2823507'], 'cover'),
    ('برد بيوصل', ['70658898', '15591'], 'cover'),
    ('في بيت فلاح', ['11161354'], 'cover'),
    ('ما دخلش مدرسة', ['2823507'], 'soft'),
    ('وهو شاب، كان', ['70658898'], 'cover'),
    ('وعلى فكرة… اسم', ['dust'], ''),
    ('عنده تمنتاشر سنة', ['111462720'], 'cover'),
    ('وبعدين، وهو حوالي', ['4213720'], 'cover'),
    ('وقعد هناك شهور', ['89626267'], 'cover'),
    ('وبعدها بدأ يلف', ['132424', '16920523'], 'cover'),
    ('وصل لحد جبل', ['77493900'], 'cover'),
    ('والناس في روسيا', ['116630073'], 'soft'),
    ('وهنا لازم نصحح', ['dust'], ''),
    ('راسبوتين… عمره ما', ['3279588'], 'fit'),
    ('ما دخلش الرهبنة', ['3279588'], 'soft'),
    ('بس الناس بدأت', ['30197412'], 'cover'),
    # 2 capital
    ('سنة ألف تسعمية وتلاتة', ['116825220'], 'cover'),
    ('عاصمة الإمبراطورية', ['92411521', '136967216'], 'cover'),
    ('وفجأة يدخل', ['3279588'], 'cover'),
    ('المفروض يطردوه', ['106507931'], 'soft'),
    ('الطبقة العليا', ['8783847'], 'cover'),
    ('وراسبوتين كان عنده', ['9028986'], 'cover'),
    ('كل اللي قابلوه', ['33993658'], 'fit'),
    ('رجال دين كبار', ['30197412'], 'soft'),           # chain diagram on the right
    ('وفي أول نوفمبر', ['10826110'], 'soft'),
    ('خلي بالك من التوقيت', ['65353583'], 'cover'),
    ('في يناير، العساكر', ['1667135', '58143969', '16270274'], 'fit'),
    ('وبعدها إضرابات', ['16270274'], 'cover'),
    ('القيصر كان تايه', ['107690507'], 'fit'),
    ('بس السبب الحقيقي', ['dust'], ''),
    ('كان سر', ['20913751'], 'soft'),
    # 3 secret
    ('القيصر نيقولا والإمبراطورة', ['66919943', '131137693'], 'fit'),
    ('وفي روسيا، البنت', ['132631583'], 'cover'),
    ('وفي صيف ألف', ['20917271'], 'fit'),
    ('المدافع ضربت', ['23016275'], 'soft'),
    ('وبعد أسابيع قليلة', ['2691220'], 'fit'),
    ('الدكاترة عرفوا', ['dust'], ''),
    ('يعني أي خبطة', ['3268381'], 'fit'),
    ('والمرض ده جه منين', ['153483073'], 'cover'),
    ('تخيّل الإحساس ده', ['31387840'], 'soft'),
    ('والقرار اللي اتاخد', ['131118661'], 'cover'),
    ('ولي عهد روسيا', ['38694581'], 'fit'),
    ('وفي الوضع ده', ['3279588'], 'cover'),
    ('في كل مرة أليكسي', ['11135018'], 'cover'),
    ('ييجي، ويقعد', ['33995398'], 'cover'),
    ('والولد… يهدى', ['20671683'], 'cover'),
    ('إزاي؟ لحد النهارده', ['dust'], ''),
    ('في أطبا بيقولوا', ['20917241'], 'soft'),
    ('وراسبوتين قال لهم', ['1354206'], 'soft'),
    ('بس بالنسبة لألكسندرا', ['31387840'], 'fit'),
    ('ربنا بعت راجل', ['33995398'], 'soft'),
    # 4 Spala
    ('سنة ألف تسعمية واتناشر', ['2907639'], 'cover'),
    ('أليكسي عنده تمن', ['20671683'], 'soft'),
    ('نزيف جوّه الفخدة', ['3268381'], 'soft'),
    ('الدكاترة قالوا', ['116630073'], 'cover'),
    ('والحكومة بدأت', ['dust'], ''),
    ('وفي اللحظة دي', ['148979375'], 'soft'),
    ('وراسبوتين رد بتلغراف', ['2823507'], 'soft'),
    ('الدكاترة ما لقوش', ['2691220'], 'soft'),
    ('بس ألكسندرا ما', ['33995398'], 'cover'),
    ('بقى الحاجة الوحيدة', ['20917241'], 'soft'),
    ('واللي ييجي على', ['3279588'], 'soft'),
    ('وده بالظبط', ['dust'], ''),
    # 5 scandal
    ('جوّه القصر', ['131118661'], 'soft'),
    ('البوليس السري', ['2601642'], 'cover'),
    ('سهر للصبح', ['30197412'], 'cover'),
    ('وكان عنده فلسفة', ['1354206'], 'soft'),
    ('والكنيسة بدأت', ['116630073'], 'soft'),
    ('وبعدين وقعت الكارثة', ['17909803'], 'fit'),
    ('والجوابات فيها', ['1967801'], 'soft'),
    ('هي غالباً كانت', ['148979375'], 'fit'),
    ('والجرايد ولّعت', ['12435979'], 'fit'),
    ('والكاريكاتير بقى', ['56800330', '98432220'], 'fit'),
    ('ورئيس الوزرا', ['18159798'], 'fit'),
    ('والقيصر بعّد', ['107690507'], 'soft'),
    ('وستوليبين نفسه', ['46366995'], 'fit'),
    ('ومجلس النواب', ['10826110'], 'soft'),
    ('القيصر كان في موقف', ['93387407'], 'fit'),
    ('فسكت', ['dust'], ''),
    # 6 knife
    ('سنة ألف تسعمية وأربعتاشر', ['2823507'], 'cover'),
    ('راسبوتين خارج من', ['111462720'], 'cover'),
    ('مدّت إيدها', ['dust'], ''),
    ('جوسيفا كانت من', ['17909803'], 'soft'),
    ('والجرح كان عميق', ['1354206'], 'soft'),
    ('بس ما ماتش', ['dust'], ''),
    ('اتنقل على عربية', ['132424'], 'cover'),
    ('ودي كانت أول مرة', ['3279588'], 'soft'),
    ('والتوقيت كان غريب', ['33610919', '32722859'], 'fit'),
    ('وأوروبا كلها', ['106076567'], 'cover'),
    ('وراسبوتين، وهو نايم', ['1354206'], 'fit'),
    ('وفي تلغراف منهم', ['dust'], ''),
    ('بعض المؤرخين', ['107690507'], 'soft'),
    ('بس هو ما كانش', ['2823507'], 'soft'),
    ('وفي أول أغسطس', ['155110663'], 'soft'),
    # 7 war
    ('روسيا دخلت الحرب', ['150017947', '155110663'], 'cover'),
    ('بس الجيش ده', ['11963164'], 'cover'),
    ('في أول سنة بس', ['151783045'], 'soft'),
    ('وهنا القيصر خد', ['139594610'], 'cover'),
    ('قرر يسيب العاصمة', ['134970509'], 'soft'),
    ('الوزرا ترجّوه', ['93387407'], 'soft'),
    ('بس هو راح', ['139594610'], 'soft'),
    ('ومين اللي فضل', ['1967801'], 'fit'),
    ('وألكسندرا كانت بتسمع', ['33995398'], 'cover'),
    ('وهنا بقى للأسطورة', ['dust'], ''),
    ('ألكسندرا كانت بتكتب', ['62054649'], 'soft'),
    ('وصديقنا ده', ['3279588'], 'fit'),
    ('والوزرا بدأوا', ['dust'], ''),
    ('ووزرا اتعيّنوا', ['56800330'], 'fit'),
    ('المؤرخين لحد النهارده', ['106507931'], 'soft'),
    ('بس الشعب ما كانش', ['12435979'], 'soft'),
    ('وكان في مشكلة تانية', ['148979375'], 'cover'),
    ('فالإشاعة اللي', ['98432220'], 'soft'),
    ('وما كانش في أي دليل', ['11963164'], 'soft'),
    ('وفي نوفمبر ألف تسعمية وستاشر', ['14753094'], 'soft'),
    ('وبعدها بأيام، نائب', ['dust'], ''),
    # 8 night
    ('الضيف كان أمير', ['30075927'], 'fit'),
    ('يوسوبوف كان وريث', ['48214874'], 'soft'),
    ('وكان متجوز', ['23560931'], 'fit'),
    ('وكان عنده خطة', ['23560931'], 'soft'),
    ('ودخل معاه في الخطة', ['35250277', '59264991'], 'soft'),
    ('والطُعم كان', ['982447'], 'fit'),
    ('وإيرينا في الحقيقة', ['dust'], ''),
    ('وفي نص الليل', ['136967216'], 'soft'),
    ('ونزّله البدروم', ['175692455', '175692674'], 'cover'),
    ('وعلى الترابيزة', ['175691998'], 'soft'),
    ('ومن هنا، كل اللي', ['31247190'], 'soft'),
    ('يوسوبوف بيقول: راسبوتين', ['3279588'], 'cover'),
    ('وما حصلّوش أي', ['9028986'], 'soft'),
    ('لا وقع', ['175691998'], 'cover'),
    ('ويوسوبوف قعد يغني', ['30075927'], 'soft'),
    ('يوسوبوف ما استحملش', ['dust'], ''),
    ('وقال لراسبوتين: بص', ['116630073'], 'soft'),
    ('وضربه رصاصة', ['dust'], ''),
    ('راسبوتين وقع على', ['175692455'], 'soft'),
    ('وبعد شوية، يوسوبوف نزل', ['175692674'], 'soft'),
    ('وهنا أشهر مشهد', ['dust'], ''),
    ('يوسوبوف بيقول: الجثة', ['9028986'], 'cover'),
    ('وفجأة راسبوتين نطّ', ['dust'], ''),
    ('يوسوبوف فلت منه', ['175692674'], 'soft'),
    ('وراسبوتين… طلع وراه', ['48214874'], 'cover'),
    ('بوريشكيفيتش طلع', ['dust'], ''),
    ('لفّوا الجثة', ['136967216'], 'soft'),
    ('ورموها من فوق', ['3266736', '17000624'], 'cover'),
    ('وفي الاستعجال', ['17000624'], 'soft'),
    ('وبعدها بتلات أيام', ['3266736'], 'soft'),
    # 9 truth
    ('الحكاية اللي سمعتها', ['106507931'], 'soft'),
    ('بس فيه مشكلة واحدة', ['dust'], ''),
    ('يعني إيه؟ إما', ['175691998'], 'soft'),
    ('وغرقان؟ أغلب', ['3266736'], 'soft'),
    ('طب ليه يوسوبوف', ['31247190'], 'fit'),
    ('فكّر فيها', ['23560931'], 'soft'),
    ('بس لو الراجل ده', ['106507931'], 'cover'),
    ('والأغرب؟ في نظرية', ['dust'], ''),
    ('وإن ظابط مخابرات', ['49254593'], 'soft'),
    ('النظرية دي ما', ['48214874'], 'soft'),
    ('بس الأكيد إن', ['48214874'], 'cover'),
    # 10 curse
    ('يوسوبوف وديمتري', ['23560931'], 'soft'),          # timeline diagram on the right
    ('والشعب فعلاً فرح', ['116630073'], 'cover'),
    ('بس القيصر ما سامحش', ['107690507'], 'soft'),
    ('واتضح بعدها', ['59264991'], 'soft'),
    ('وتفتكر موت راسبوتين', ['dust'], ''),
    ('بعد أقل من تلات شهور', ['157094869', '8328454', '56504455'], 'fit'),
    ('والقيصر نيقولا التاني… اتنازل', ['93387407'], 'soft'),
    ('وبعدها بكام يوم، عساكر', ['11008735'], 'cover'),
    ('وبعدين جت الرسالة', ['2608858'], 'soft'),
    ('بس اللي حصل… حصل', ['dust'], ''),
    ('في يوليو ألف تسعمية وتمنتاشر', ['666884', '21391922', '19584445'], 'fit'),
    ('أليكسي، الولد اللي', ['38694581'], 'soft'),
    ('وده كان بعد موت', ['dust'], ''),
    ('وفيليكس يوسوبوف؟', ['31247190'], 'fit'),
    ('وفي التلاتينات', ['dust'], ''),
    ('أما بنت راسبوتين', ['18726768', '160733406'], 'fit'),
    ('وفي السبعينات', ['dust'], ''),
    ('فهل راسبوتين كان', ['3279588'], 'soft'),
    ('كان فلاح دخل', ['33995398'], 'soft'),
    ('راسبوتين ما وقّعش', ['67866887'], 'soft'),
    ('بس الشعب كان محتاج', ['12435979'], 'soft'),
    ('ودلوقتي السؤال', ['31387840'], 'soft'),
    ('اكتب رأيك', ['2823507'], 'soft'),
]
# (name, from anchor, to anchor, playback speed)
DIAGRAMS = [('chain', 'رجال دين كبار', 'وفي أول نوفمبر', 1.0), ('timeline', 'يوسوبوف وديمتري', 'وتفتكر موت راسبوتين', 1.0)]
CHAPTER_FILES = ['ch0_hook', 'ch1_siberia', 'ch2_capital', 'ch3_secret', 'ch4_spala', 'ch5_scandal', 'ch6_knife',
                 'ch7_war', 'ch8_night', 'ch9_truth', 'ch10_end']
# cast row (reference style: a collection that fills up): (page id, name, face centre x, y as fractions, side as fraction of width)
CAST = [('33993658', 'جريجوري راسبوتين', .42, .27, .62), ('93387407', 'القيصر نيقولا التاني', .45, .2, .45),
        ('1967801', 'الإمبراطورة ألكسندرا', .5, .24, .5), ('20917241', 'أليكسي', .45, .33, .4),
        ('17909803', 'إيليودور', .48, .13, .25), ('18159798', 'بيوتر ستوليبين', .45, .33, .7),
        ('31576354', 'فلاديمير بوريشكيفيتش', .5, .3, .7), ('23560931', 'فيليكس يوسوبوف', .32, .2, .4),
        ('59264991', 'الدوق الأكبر ديمتري', .43, .28, .4), ('18726768', 'ماريا راسبوتين', .5, .17, .35)]


def run(cmd, **kw):
    print('+', ' '.join(map(str, cmd))[:200], flush=True)
    subprocess.run(list(map(str, cmd)), check=True, **kw)


def join_chapters(folder):
    """input/rasputin/ch0_hook.m4a … ch10_end.m4a (or ch0.m4a … ch10.m4a) -> one wav, 0.6 s between chapters."""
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
    for w in words:
        w['start'] = round(w['start'] + HOOK, 3); w['end'] = round(w['end'] + HOOK, 3)
    run(['ffmpeg', '-v', 'error', '-y', '-i', src, '-af', f'adelay={int(HOOK * 1000)}:all=1,loudnorm=I=-14:TP=-1.5:LRA=11', '-ar', '48000', '-ac', '1', PUB / 'voice.wav'])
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
    if pid.startswith('v:'):                       # archival film: v:<Commons page id>@<start sec>
        vid, ss = pid[2:].split('@')
        src = next(iter(sorted((ROOT / 'assets/video/commons').glob(f'{vid}.*'))), None)
        if not src:
            sys.exit(f'missing video {vid}: run python3 work/rasputin/getvid.py {vid}')
        if mode == 'cover':
            g = '[0]fps=30,scale=1920:1080:force_original_aspect_ratio=increase,crop=1920:1080'
        else:
            g = ('[0]fps=30,split[a][b];[a]scale=1920:1080:force_original_aspect_ratio=increase,crop=1920:1080,boxblur=30:2,'
                 'eq=brightness=-0.28[bg];[b]scale=-2:1080[fg];[bg][fg]overlay=(W-w)/2:0')
        g += ',eq=contrast=1.08:saturation=0.85,unsharp=5:5:0.6,setsar=1,format=yuv420p'
        run(['ffmpeg', '-v', 'error', '-y', '-stream_loop', '-1', '-ss', ss, '-i', src, '-an', '-filter_complex', g,
             '-frames:v', n, '-c:v', 'libx264', '-crf', '18', out])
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
    shots = [('(hook)', HOOK_SHOTS, 'cover')] + SHOTS
    starts = [0.0] + seq([ph for ph, _, _ in SHOTS])
    edges = [round(x * 30) for x in starts] + [round(T * 30)]
    files, k = [], 0
    for i, (ph, pids, mode) in enumerate(shots):
        a, b = edges[i], edges[i + 1]
        if b <= a:
            sys.exit(f'empty segment at «{ph}»')
        count = max(len(pids), math.ceil((b - a) / 30 / 3.4)) if pids != ['dust'] else 1
        if ph == '(hook)':
            count = len(pids)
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

    used = {p for _, pids, _ in shots for p in pids if p != 'dust'}
    rows = [r for r in csv.DictReader((ROOT / 'licences.csv').open(encoding='utf-8'))
            if any(Path(r.get('file', '')).stem.endswith(f'-{p}') for p in used)]
    lines = sorted({f"{r['credit_ar']} ({r['descriptionurl']})" for r in rows})
    vids = {p[2:].split('@')[0] for p in used if p.startswith('v:')}
    vl = WORK / 'video_licences.csv'
    if vids and vl.exists():
        lines += sorted({f'فيديو أرشيفي: {r[1]} — {r[2]} — ويكيميديا كومنز ({r[3]})' for r in csv.reader(vl.open(encoding='utf-8'))
                         if Path(r[0]).stem in vids})
    (ROOT / 'output/rasputin_credits.txt').write_text('مصادر الصور (ويكيميديا كومنز):\n' + '\n'.join(lines) + '\n', 'utf-8')


def cast_crops():
    """square face crops for the cast row -> motion/public/ep/rasputin/cast/<id>.jpg"""
    from PIL import Image
    d = PUB / 'cast'
    d.mkdir(parents=True, exist_ok=True)
    for pid, _, cx, cy, s in CAST:
        im = Image.open(photo(pid)).convert('RGB')
        w, h = im.size
        side = min(s * w, w, h)
        x0 = min(max(0, cx * w - side / 2), w - side); y0 = min(max(0, cy * h - side / 2), h - side)
        im.crop((round(x0), round(y0), round(x0 + side), round(y0 + side))).resize((300, 300), Image.LANCZOS).save(d / f'{pid}.jpg', quality=90)


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--vo', help='your recording: one file, or a folder with ch0_hook … ch10_end; default = guide voice')
    ap.add_argument('--skip-bg', action='store_true', help='reuse the last background (cards / sfx changes only)')
    a = ap.parse_args()
    words = voice_and_words(a.vo)
    at, seq = finder(words)
    T = words[-1]['end'] + END
    cast_crops()
    if not a.skip_bg:
        build_background(T, at, seq)

    S = lambda ph, d=0.0, nth=1: round(at(ph, nth) + d, 2)          # noqa: E731

    def card(t, a_ph, b_ph, **props):
        a_t = a_ph if isinstance(a_ph, (int, float)) else S(a_ph)
        b_t = b_ph if isinstance(b_ph, (int, float)) else S(b_ph) - 0.05
        return {'type': t, 'from': a_t, 'to': b_t, 'props': props}

    def year(a_ph, b_ph, y, label, side='center'):
        return card('stat', a_ph, b_ph, **{'from': y - 40, 'to': y, 'label': label, 'side': side})

    people = [{'img': f'ep/rasputin/cast/{pid}.jpg', 'name': name} for pid, name, *_ in CAST]

    def cast(i, a_ph, b_ph, role=None):
        return card('cast', a_ph, b_ph, people=people, at=i, **({'role': role} if role else {}))

    kills = [{'text': 'السكينة · 1914', 'mark': '✗'}, {'text': 'سم السيانيد', 'mark': '✗'}, {'text': 'رصاصة يوسوبوف', 'mark': '✗'},
             {'text': 'رصاص بوريشكيفيتش', 'mark': '✗'}, {'text': 'النهر المتلّج', 'mark': '✓'}]

    def tally(n, a_ph, b_ph):
        return card('tally', a_ph, b_ph, title='محاولات قتل راسبوتين', items=kills, upto=n)

    chapters = [('خلينا نرجع', '1', 'سيبيريا'), ('سنة ألف تسعمية وتلاتة', '2', 'العاصمة'), ('القيصر نيقولا والإمبراطورة', '3', 'السر'),
                ('سنة ألف تسعمية واتناشر', '4', 'المعجزة'), ('جوّه القصر، راسبوتين', '5', 'الفضيحة'),
                ('سنة ألف تسعمية وأربعتاشر', '6', 'السكينة'), ('روسيا دخلت الحرب', '7', 'الحرب'), ('الضيف كان أمير', '8', 'الليلة'),
                ('الحكاية اللي سمعتها', '9', 'الحقيقة'), ('يوسوبوف وديمتري افتكروا', '10', 'اللعنة')]
    cards = [{'type': 'chapter', 'from': S(ph), 'to': S(ph, 3.4), 'props': {'n': n, 'title': t}} for ph, n, t in chapters]
    diary_stamp = round(max(1.2, S('خلي بالك') - S('اتعرفنا على راجل') - 1.0), 2)
    tele_stamp = round(max(1.2, S('وتاني يوم') - S('وراسبوتين رد بتلغراف') - 1.0), 2)
    autopsy_stamp = round(max(1.0, S('وسم؟ الدكتور') - S('والتقرير قال')), 2)
    q = round(HOOK * 0.42, 2)
    cards += [
        # cold open: the question
        card('title', 0.15, q, text='سم يكفي 5 رجالة… و4 رصاصات… ونهر متلّج', highlight=['متلّج'], size=96),
        card('title', q, HOOK - 0.1, text='إزاي الراجل ده… ما ماتش؟', highlight=['ماتش؟'], size=130),
        # 0 hook
        card('title', HOOK, 'قصر على نهر', text='سانت بطرسبرج · ديسمبر 1916', highlight=['1916']),
        card('tag', 'قصر على نهر', 'على الترابيزة', text='أوضة في البدروم', sub='تحت قصر على نهر مويكا'),
        card('stat', 'كمية تكفي', 'الضيف ياكل', to=5, label='رجالة… تكفيهم كمية السم', side='center'),
        card('title', 'وبعد شوية… يفتح', 'رصاصة تانية', text='يفتح عين… ويقوم', highlight=['ويقوم']),
        cast(0, 'الراجل ده اسمه', 'ونفس الليلة دي', role='فلاح من سيبيريا'),
        card('quote', 'ونفس الليلة دي', 'وبعد أقل من سنتين', text='لو اتقتلت على إيد الأمرا… العيلة المالكة مش هتعيش بعدي سنتين',
             by='رسالة منسوبة لراسبوتين'),
        card('title', 'وبعد أقل من سنتين', 'بس الحكاية دي', text='العيلة المالكة كلها… اتقتلت', highlight=['اتقتلت']),
        card('title', 'بس الحكاية دي', 'فخليك معايا', text='نص اللي سمعته… ما حصلش', highlight=['حصلش']),
        card('compare', 'ولا الحقيقة… أغرب', 'خلينا نرجع', right={'title': 'الأسطورة', 'lines': ['راهب', 'حكم روسيا', 'ما بيموتش']},
             left={'title': 'الحقيقة', 'lines': ['أغرب بكتير…']}),
        # 1 Siberia
        year('سنة ألف تمانمية تسعة', 'برد بيوصل', 1869, 'جريجوري يتولد في سيبيريا'),
        card('stat', 'برد بيوصل', 'في بيت فلاح', to=30, label='درجة تحت الصفر', side='center'),
        card('title', 'وعلى فكرة… اسم', 'بس الحقيقة إن الاسم', text='«راسبوتين» = الفاسد؟', highlight=['الفاسد؟']),
        card('tag', 'بس الحقيقة إن الاسم', 'عنده تمنتاشر سنة', text='«راسبوتيه»', sub='يعني: مفترق الطرق'),
        card('stat', 'عنده تمنتاشر سنة', 'وبعدين، وهو حوالي', to=7, label='عيال… عاش منهم 3', side='center'),
        card('tag', 'مشي لدير بعيد', 'وقعد هناك شهور', text='دير فيرخوتوريه', sub='جبال الأورال'),
        card('tag', 'وصل لحد جبل', 'والناس في روسيا', text='جبل آثوس · القدس', sub='آلاف الكيلومترات على رجليه'),
        card('tag', 'والناس في روسيا', 'وهنا لازم نصحح', text='«ستارتس»', sub='راجل حكيم… بيشفي'),
        card('title', 'راسبوتين… عمره ما', 'ما دخلش الرهبنة', text='عمره ما كان راهب!', highlight=['راهب!'], size=140),
        card('compare', 'ما دخلش الرهبنة', 'بس الناس بدأت', right={'title': 'الشائع', 'lines': ['«الراهب» راسبوتين']},
             left={'title': 'الحقيقة', 'lines': ['فلاح متجوز', 'وعنده عيال']}),
        # 2 capital
        year(S('سنة ألف تسعمية وتلاتة', 3.4), 'وفجأة يدخل', 1903, 'راسبوتين يوصل بطرسبرج', side='left'),
        card('tag', 'الطبقة العليا', 'وراسبوتين كان عنده', text='جلسات أرواح · منجّمين', sub='موضة الطبقة العليا'),
        card('title', 'وراسبوتين كان عنده', 'كل اللي قابلوه', text='العينين', highlight=['العينين'], size=160),
        card('quote', 'كل اللي قابلوه', 'رجال دين كبار', text='عينيه زرقا فاتحة… وبيبصّلك كأنه شايف جوّاك', by='كل اللي قابلوه… حتى أعداءه'),
        cast(1, 'وفي أول نوفمبر', 'اتعرفنا على راجل', role='القيصر'),
        card('statement', 'اتعرفنا على راجل', 'خلي بالك', head='مذكرات القيصر نيقولا التاني',
             lines=['«اتعرفنا على راجل من ربنا…', 'جريجوري، من مقاطعة توبولسك»'], date='1 نوفمبر 1905', stamp='أول لقاء', stampAt=diary_stamp),
        year('في يناير، العساكر', 'وبعدها إضرابات', 1905, '«الأحد الدامي»', side='left'),
        card('tag', 'وبعدها إضرابات', 'القيصر كان تايه', text='إضرابات · ثورة · هزيمة', sub='قدام اليابان'),
        card('title', 'كان سر', 'القيصر نيقولا والإمبراطورة', text='سر العيلة المالكة', highlight=['سر']),
        # 3 secret
        cast(2, S('القيصر نيقولا والإمبراطورة', 3.4), 'وفي صيف ألف', role='الإمبراطورة'),
        year('وفي صيف ألف', 'المدافع ضربت', 1904, 'أخيراً… ولد', side='left'),
        cast(3, 'المدافع ضربت', 'وبعد أسابيع قليلة', role='ولي العهد'),
        card('title', 'الدكاترة عرفوا', 'يعني أي خبطة', text='الهيموفيليا', highlight=['الهيموفيليا'], size=150),
        card('portrait', 'ألكسندرا كانت حفيدة', 'تخيّل الإحساس ده', img='ep/rasputin/cast/1967801.jpg', name='ألكسندرا',
             sub='حفيدة الملكة فيكتوريا', side='left'),
        card('title', 'والقرار اللي اتاخد', 'ولي عهد روسيا', text='محدش يعرف', highlight=['يعرف'], size=140),
        card('tag', 'وفي نظرية تانية', 'وراسبوتين قال لهم', text='الأسبرين', sub='دوا جديد… بيمنع تجلط الدم'),
        card('quote', 'وراسبوتين قال لهم', 'يمكن صدفة', text='ابعدوا الأدوية بتاعتكم عنه', by='راسبوتين للدكاترة'),
        # 4 Spala
        year(S('سنة ألف تسعمية واتناشر', 3.4), 'نزيف جوّه الفخدة', 1912, 'رحلة صيد في بولندا', side='left'),
        card('title', 'الدكاترة قالوا', 'والحكومة بدأت', text='مفيش أمل', highlight=['أمل'], size=150),
        card('statement', 'وراسبوتين رد بتلغراف', 'وتاني يوم', head='تلغراف · من بوكروفسكويه',
             lines=['ربنا شاف دموعك، وسمع صلاتك.', 'الصغير مش هيموت.'], date='أكتوبر 1912', stamp='وصل', stampAt=tele_stamp),
        card('title', 'وتاني يوم', 'الدكاترة ما لقوش', text='النزيف وقف… والولد عاش', highlight=['عاش']),
        card('title', 'بقى الحاجة الوحيدة', 'واللي ييجي', text='بين ابنها… والموت', highlight=['والموت']),
        # 5 scandal
        card('compare', 'بس برّه القصر', 'سهر للصبح', right={'title': 'جوّه القصر', 'lines': ['راجل ربنا', 'بيصلّي']},
             left={'title': 'برّه القصر', 'lines': ['راجل تاني خالص']}),
        card('tag', 'سهر للصبح', 'وكان عنده فلسفة', text='تقارير البوليس السري', sub='سهر · شرب · ستات'),
        cast(4, 'وبعدين وقعت الكارثة', 'والجوابات فيها', role='صاحبه… وعدوه'),
        card('quote', 'والجوابات فيها', 'هي غالباً كانت', text='أنا ما برتاحش غير وإنت قاعد جنبي', by='من جوابات الإمبراطورة المسرّبة'),
        cast(5, 'ورئيس الوزرا، بيوتر', 'والقيصر بعّد', role='رئيس الوزرا'),
        card('tag', 'وستوليبين نفسه', 'ومجلس النواب', text='ستوليبين يتقتل', sub='في الأوبرا · قدام القيصر'),
        card('tag', 'ومجلس النواب', 'القيصر كان في موقف', text='الدوما', sub='مين الفلاح ده؟'),
        card('title', 'فسكت', 'سنة ألف تسعمية وأربعتاشر', text='فسكت…', highlight=['فسكت…'], size=160),
        # 6 knife
        card('tag', 'اسمها خيونيا', 'مدّت إيدها', text='خيونيا جوسيفا', sub='1914 · بوكروفسكويه'),
        card('title', 'وطلّعت سكينة', 'وصرخت', text='سكينة… في بطنه', highlight=['سكينة…']),
        card('quote', 'وصرخت', 'جوسيفا كانت من', text='أنا قتلت المسيح الدجال!', by='خيونيا جوسيفا'),
        card('title', 'بس ما ماتش', 'اتنقل على عربية', text='بس ما ماتش', highlight=['ماتش'], size=150),
        tally(1, 'ودي كانت أول مرة', 'والتوقيت كان غريب'),
        year('والتوقيت كان غريب', 'وأوروبا كلها', 1914, 'سراييفو… ولي عهد النمسا يتقتل', side='left'),
        card('quote', 'وفي تلغراف منهم', 'بعض المؤرخين', text='الحرب دي هتبقى نهاية روسيا… ونهايتكم إنتم', by='راسبوتين للقيصر (بالمعنى)'),
        card('title', 'وفي أول أغسطس', 'روسيا دخلت الحرب', text='ألمانيا تعلن الحرب على روسيا', highlight=['الحرب']),
        # 7 war
        card('tag', 'بس الجيش ده', 'في أول سنة بس', text='ناقصه كل حاجة', sub='سلاح · طلقات · جزم · أكل'),
        card('title', 'في أول سنة بس', 'وهنا القيصر خد', text='مئات الآلاف… في سنة واحدة', highlight=['مئات']),
        card('title', 'قرر يسيب العاصمة', 'الوزرا ترجّوه', text='القيصر يقود الجيش بنفسه', highlight=['بنفسه']),
        card('compare', 'ومين اللي فضل', 'وهنا بقى للأسطورة', right={'title': 'الجبهة', 'lines': ['القيصر']},
             left={'title': 'العاصمة', 'lines': ['ألكسندرا', '…وراسبوتين']}),
        card('quote', 'ألكسندرا كانت بتكتب', 'والوزرا بدأوا', text='«صديقنا بيقول»… «اسمع كلام صديقنا»', by='جوابات ألكسندرا للقيصر'),
        card('stat', 'والوزرا بدأوا', 'ووزرا اتعيّنوا', to=4, label='رؤسا وزارة… في أقل من سنة', side='center'),
        card('tag', 'وكان في مشكلة تانية', 'فالإشاعة اللي', text='ألكسندرا… أصلها ألماني', sub='وروسيا في حرب مع ألمانيا'),
        card('title', 'فالإشاعة اللي', 'وما كانش في أي دليل', text='الألمانية والفلاح بيحكموا روسيا', highlight=['الألمانية', 'والفلاح']),
        card('quote', 'وفي نوفمبر ألف تسعمية وستاشر', 'وبعدها بأيام، نائب', text='ده غباء… ولا خيانة؟', by='بافيل ميليوكوف · الدوما، نوفمبر 1916'),
        card('quote', 'وبعدها بأيام، نائب', 'النائب ده اسمه', text='لازم روسيا تتخلص من القوى المظلمة اللي حوالين العرش', by='نائب يميني في الدوما'),
        cast(6, 'النائب ده اسمه', 'الضيف كان أمير', role='النائب'),
        # 8 the night
        cast(7, 'يوسوبوف كان وريث', 'وكان متجوز', role='أغنى وريث في روسيا'),
        card('tag', 'وكان متجوز', 'وكان عنده خطة', text='الأميرة إيرينا', sub='بنت أخت القيصر'),
        card('title', 'وكان عنده خطة', 'ودخل معاه', text='نقتل راسبوتين… وننقذ روسيا', highlight=['نقتل']),
        cast(8, 'ودخل معاه في الخطة', 'والطُعم كان', role='ابن عم القيصر'),
        card('tag', 'والطُعم كان', 'وإيرينا في الحقيقة', text='قصر يوسوبوف', sub='على نهر مويكا'),
        card('title', 'وإيرينا في الحقيقة', 'وفي نص الليل', text='إيرينا… كانت في القرم', highlight=['القرم']),
        card('tag', 'ونزّله البدروم', 'وعلى الترابيزة', text='البدروم', sub='سجاد · شمع · جرامافون'),
        card('tag', 'ومن هنا، كل اللي', 'يوسوبوف بيقول: راسبوتين', text='المصدر الوحيد', sub='مذكرات يوسوبوف… بعدها بسنين'),
        tally(2, 'وما حصلّوش أي', 'ويوسوبوف قعد يغني'),
        card('title', 'ويوسوبوف قعد يغني', 'يوسوبوف ما استحملش', text='ساعتين… والسم مش شغال', highlight=['ساعتين…']),
        card('quote', 'وقال لراسبوتين: بص', 'وضربه رصاصة', text='بص على الصليب ده… وصلّي', by='يوسوبوف لراسبوتين'),
        card('title', 'والدكتور كشف', 'وبعد شوية، يوسوبوف نزل', text='الدكتور: مات', highlight=['مات'], size=150),
        card('quote', 'يوسوبوف بيقول: الجثة', 'وفجأة راسبوتين نطّ', text='الجثة فتحت عين… وبعدين التانية. وبصّت لي بكره', by='مذكرات يوسوبوف'),
        tally(3, 'وفجأة راسبوتين نطّ', 'وراسبوتين… طلع وراه'),
        tally(4, 'وتالت رصاصة', 'لفّوا الجثة'),
        tally(5, 'ورموها من فوق', 'وفي الاستعجال'),
        card('tag', 'وفي الاستعجال', 'وبعدها بتلات أيام', text='جزمة راسبوتين', sub='نسيوها على الكوبري'),
        card('title', 'وبعدها بتلات أيام', 'الحكاية اللي سمعتها', text='الجثة… تحت التلج', highlight=['التلج']),
        # 9 truth
        card('compare', 'راجل خد سم', 'بس فيه مشكلة', right={'title': 'الأسطورة', 'lines': ['سم يكفي 5', 'رصاص', 'غرق']},
             left={'title': 'السؤال', 'lines': ['ده حصل فعلاً؟']}),
        card('title', 'بس فيه مشكلة واحدة', 'الطبيب الشرعي', text='التشريح', highlight=['التشريح'], size=160),
        card('tag', 'الطبيب الشرعي', 'والتقرير قال', text='د. كوسوروتوف', sub='الطبيب الشرعي'),
        card('statement', 'والتقرير قال', 'يعني إيه؟ إما', head='تقرير التشريح · د. كوسوروتوف',
             lines=['3 رصاصات: البطن · الضهر · الجبهة', 'أثر سم؟ لا'], date='ديسمبر 1916', stamp='مفيش سم', stampAt=autopsy_stamp),
        card('tally', 'وغرقان؟ أغلب', 'طب ليه يوسوبوف', title='حسب التشريح',
             items=[{'text': 'السم… مفيش أثر', 'mark': '✗'}, {'text': 'الغرق… مات قبل الميّة', 'mark': '✗'},
                    {'text': 'رصاصة في الجبهة', 'mark': '✓'}], upto=3),
        card('compare', 'فكّر فيها', 'والأغرب؟', right={'title': 'راجل أعزل', 'lines': ['يوسوبوف = قاتل']},
             left={'title': 'شيطان ما بيموتش', 'lines': ['يوسوبوف = بطل']}),
        card('tag', 'وإن ظابط مخابرات', 'وليه إنجلترا', text='ظابط مخابرات إنجليزي؟', sub='نظرية… من غير دليل قاطع'),
        card('title', 'بس الأكيد إن', 'يوسوبوف وديمتري', text='الليلة دي… لسه فيها أسرار', highlight=['أسرار']),
        # 10 the curse
        year('بعد أقل من تلات شهور', 'والقيصر نيقولا التاني… اتنازل', 1917, 'ثورة', side='left'),
        card('title', 'والقيصر نيقولا التاني… اتنازل', 'وبعدها بكام يوم، عساكر', text='300 سنة رومانوف… خلصت', highlight=['خلصت']),
        card('quote', 'فيها كلام معناه', 'المؤرخين بيشكّوا', text='لو قتلني الأمرا… محدش من عيلة القيصر هيعيش أكتر من سنتين',
             by='رسالة منسوبة لراسبوتين — مشكوك فيها'),
        year('في يوليو ألف تسعمية وتمنتاشر', 'أليكسي، الولد اللي', 1918, 'إيكاترينبرج', side='left'),
        card('stat', 'أليكسي، الولد اللي', 'وده كان بعد موت', to=13, label='سنة… عمر أليكسي', side='center'),
        card('title', S('أقل من سنتين', nth=2), 'وفيليكس يوسوبوف؟', text='أقل من سنتين', highlight=['سنتين'], size=150),
        card('tag', 'وفيليكس يوسوبوف؟', 'وفي التلاتينات', text='يوسوبوف في باريس', sub='عاش لحد 1967'),
        card('quote', 'ومن ساعتها، الأفلام', 'أما بنت راسبوتين', text='أي تشابه مع أشخاص حقيقيين… هو مجرد صدفة', by='من بعد قضية يوسوبوف'),
        cast(9, 'أما بنت راسبوتين', 'وفي السبعينات', role='مدرّبة أسود'),
        card('compare', 'فهل راسبوتين كان', 'كان فلاح دخل', right={'title': 'الأسطورة', 'lines': ['الراهب', 'اللي حكم روسيا']},
             left={'title': 'الحقيقة', 'lines': ['مش راهب', 'وما حكمش روسيا']}),
        card('title', 'راسبوتين ما وقّعش', 'بس الشعب كان محتاج', text='العَرَض… مش المرض', highlight=['العَرَض…']),
        card('title', 'ودلوقتي السؤال', 'اكتب رأيك', text='كنت هتبعده؟', highlight=['هتبعده؟'], size=140),
    ]
    big = [q, S('وفي الجاتوه'), S('ويضربه رصاصة'), S('وطلّعت سكينة'), S('وضربه رصاصة'), S('وفجأة راسبوتين نطّ'), S('وتالت رصاصة'),
           S('بس فيه مشكلة واحدة'), S('اتضربوا بالنار'), S('راسبوتين… عمره ما', 0.6),
           round(S('اتعرفنا على راجل') + diary_stamp, 2), round(S('والتقرير قال') + autopsy_stamp, 2)]
    flashes = [HOOK] + [S(ph) for ph, _, _ in chapters] + [S('وطلّعت سكينة'), S('وضربه رصاصة'), S('وتالت رصاصة')]
    sfx = [{'src': 'sfx/whoosh.wav', 'at': round(t - 0.3, 2), 'volume': 0.45} for t in flashes]
    sfx += [{'src': 'sfx/hit.wav', 'at': t, 'volume': 0.7} for t in big]
    sfx += [{'src': 'sfx/typing.wav', 'at': S(ph, 0.25), 'volume': 0.35} for ph in ('اتعرفنا على راجل', 'وراسبوتين رد بتلغراف', 'والتقرير قال')]
    sfx += [{'src': 'sfx/riser.wav', 'at': round(S(ph) - 1.4, 2), 'volume': 0.5}
            for ph in ('وبعدين وقعت الكارثة', 'مدّت إيدها', 'وفي اللحظة دي', 'وهنا أشهر مشهد', 'بس فيه مشكلة واحدة',
                       'في يوليو ألف تسعمية وتمنتاشر', 'راسبوتين… عمره ما')]
    sfx += [{'src': 'sfx/whoosh.wav', 'at': round(c['from'] - 0.2, 2), 'volume': 0.3}
            for c in cards if c['type'] in ('tag', 'stat', 'compare', 'cast', 'portrait', 'tally')]
    sfx += [{'src': 'sfx/riser.wav', 'at': 0.0, 'volume': 0.55}, {'src': 'sfx/hit.wav', 'at': round(HOOK - 0.15, 2), 'volume': 0.8}]
    sfx = [s for s in sfx if s['at'] >= 0]
    props = {'bgVideo': 'ep/rasputin/bg.mp4', 'voiceover': 'ep/rasputin/voice.wav', 'captions': 'ep/rasputin/captions.json',
             'cards': cards, 'sfx': sfx, 'shakes': big, 'flashes': flashes, 'endCardSec': END, 'film': True,
             'endCard': {'text': 'اكتب رأيك في الكومنتات… واشترك', 'buttonText': 'اشترك'}}
    pf = WORK / 'props.json'
    pf.write_text(json.dumps(props, ensure_ascii=False, indent=1), 'utf-8')

    run(['npx', 'remotion', 'render', 'src/index.ts', 'Wide', OUT, f'--props={pf}', '--log=error', '--codec=h264', '--crf=20',
         '--pixel-format=yuv420p', '--color-space=bt709', '--audio-codec=aac', '--concurrency=4'], cwd=ROOT / 'motion')

    chk = WORK / 'check'
    chk.mkdir(exist_ok=True)
    for name, t in (('00_hook_q1', 1.2), ('00_hook_q2', HOOK - 1.0), ('01_hook', HOOK + 1.5), ('02_cast', S('الراجل ده اسمه', 1.5)), ('03_quote', S('ونفس الليلة دي', 3.0)),
                    ('04_compare', S('ولا الحقيقة… أغرب', 2.0)), ('05_chain', S('رجال دين كبار', 6.0)),
                    ('06_statement', S('خلي بالك', -0.4)), ('07_portrait', S('ألكسندرا كانت حفيدة', 1.5)),
                    ('08_telegram', S('وتاني يوم', -0.4)), ('09_tag', S('سهر للصبح', 1.5)), ('10_tally1', S('ودي كانت أول مرة', 1.5)),
                    ('11_cast_yusupov', S('يوسوبوف كان وريث', 1.5)), ('12_tally5', S('ورموها من فوق', 1.5)),
                    ('13_autopsy', S('يعني إيه؟ إما', -0.4)), ('14_truth', S('طب ليه يوسوبوف', -0.4)),
                    ('15_timeline', S('وتفتكر موت راسبوتين', -0.6)), ('16_stat13', S('أليكسي، الولد اللي', 1.5)), ('17_end', T - 1)):
        run(['ffmpeg', '-v', 'error', '-y', '-ss', f'{t:.2f}', '-i', OUT, '-frames:v', '1', chk / f'{name}.jpg'])
    print(f'done: {OUT} ({T:.1f}s); check frames in {chk}')


if __name__ == '__main__':
    main()
