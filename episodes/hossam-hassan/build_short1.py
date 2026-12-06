#!/usr/bin/env python3
"""Short #1 of the Hossam Hassan episode: 9:16, 1080x1920, 30 fps, under 60 s.

    python3 episodes/hossam-hassan/build_short1.py                       # guide voice (ElevenLabs)
    python3 episodes/hossam-hassan/build_short1.py --vo input/short1_vo.m4a   # your recording

Steps: voice -> word timings (script text realigned onto faster-whisper timings for a recording)
-> scene times found from anchor phrases in the script -> background (dust + 3D title + diagrams)
with ffmpeg -> Remotion Story (captions, hooks, counters, end card) -> output/hossam-short1.mp4
-> 4 check frames in work/hossam-hassan/check/.
"""
import argparse, json, shutil, subprocess, sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
EP = ROOT / 'episodes/hossam-hassan'
WORK = ROOT / 'work/hossam-hassan'
PUB = ROOT / 'motion/public/ep/hossam'          # Remotion media (not committed)
SCRIPT = WORK / 'short1_guide.txt'              # the Short #1 text, one sentence per line
GUIDE = WORK / 'guide_tts'
TITLE3D = ROOT / 'output/hossam_title.mp4'
OUT = ROOT / 'output/hossam-short1.mp4'
END_CARD = 3.0

sys.path.insert(0, str(ROOT / 'captions'))
from caption import norm, realign            # noqa: E402  (same normaliser and realigner as the captions tool)


def run(cmd, **kw):
    print('+', ' '.join(map(str, cmd))[:300])
    subprocess.run(list(map(str, cmd)), check=True, **kw)


def voice_and_words(vo):
    PUB.mkdir(parents=True, exist_ok=True)
    if vo is None:                                   # guide voice: timings come from ElevenLabs
        src, words = GUIDE / 'voice.wav', json.loads((GUIDE / 'captions.json').read_text('utf-8'))
    else:
        src = Path(vo).resolve()
        cap = WORK / 'vo_captions'
        run([sys.executable, ROOT / 'captions/caption.py', 'transcribe', src, '--out', cap, '--model', 'medium'])
        orig = json.loads((cap / 'words_orig.json').read_text('utf-8'))
        words, ratio = realign(orig, SCRIPT.read_text('utf-8').split())
        print(f'script realigned to recording: match {ratio:.0%}')
        if ratio < 0.6:
            print('warning: the recording differs a lot from the script; check the captions')
    # loudness for Shorts (-14 LUFS), 48 kHz mono
    run(['ffmpeg', '-v', 'error', '-y', '-i', src, '-af', 'loudnorm=I=-14:TP=-1.5:LRA=11', '-ar', '48000', '-ac', '1',
         PUB / 'voice.wav'])
    (PUB / 'captions.json').write_text(json.dumps(words, ensure_ascii=False, indent=1), 'utf-8')
    return words


def finder(words):
    toks = [norm(w['text']) for w in words]

    def at(phrase, nth=1, end=False):
        p = [norm(t) for t in phrase.split()]
        hits = [i for i in range(len(toks) - len(p) + 1) if toks[i:i + len(p)] == p]
        if len(hits) < nth:
            sys.exit(f'anchor not found in the voice-over: «{phrase}» #{nth}')
        i = hits[nth - 1]
        return words[i + len(p) - 1]['end'] if end else words[i]['start']
    return at


PHOTO = ROOT / 'assets/photo/commons'
# shot list: (anchor phrase, nth occurrence, image id or 'dust', mode). The shot runs until the next anchor.
# mode: cover = fill 9:16 and crop; fit = whole photo across the width over a blurred copy of itself;
#       +soft = blurred and darker (a diagram sits on top).
SHOTS = [
    ('تسعة وستين هدف', 1, '85223556', 'cover'),          # Cairo Stadium
    ('أول دور ستاشر', 1, '195454667', 'cover'),          # Dallas stadium, Egypt flag on the pitch
    ('وفي سبعة نوفمبر', 1, 'dust', ''),                   # the statement: dark, text only
    ('ده حسام حسن', 1, 'dust', ''),                       # 3D title goes on top
    ('سنة تسعة وتمانين', 1, '124778198', 'fit+soft'),    # Cairo Stadium panorama under the timeline
    ('وفي ألفين أربعة', 1, '203143893', 'fit'),          # Egypt starting XI, World Cup 2026
    ('وفي المونديال', 1, '195454667', 'fit'),            # Dallas: Egypt v Australia
    ('ومصر لأول مرة', 1, '194973812', 'cover'),          # Egypt fans celebrating
    ('خسرنا من الأرجنتين', 1, '195580742', 'cover'),     # Messi v Egypt, round of 16
    ('بس الحكاية', 1, 'dust', ''),
    ('إيقاف من فيفا', 1, 'dust', ''),                     # the chain diagram on top from here
    ('خلاف مع صلاح', 1, '195580804', 'cover+soft'),
    ('للشناوي', 1, '195580792', 'cover+soft'),
    ('ومنع من الإعلام', 1, 'dust', ''),
    ('حسام حسن ما خسرش', 1, 'dust', ''),
    ('لو كنت مكان', 1, '194973812', 'fit+soft'),
]


def photo(pid):
    hit = [p for p in PHOTO.glob(f'*-{pid}.*')]
    if not hit:
        sys.exit(f'missing photo {pid}: run scripts/commons.py with --only {pid}')
    return hit[0]


def shot_clip(i, src, mode, n, out):
    """One shot of n frames at 1080x1920/30. Photos get a slow Ken Burns push (alternating in/out)."""
    if src == 'dust':
        run(['ffmpeg', '-v', 'error', '-y', '-stream_loop', '-1', '-ss', f'{(i * 3.7) % 9:.2f}',
             '-i', ROOT / 'output/dust_background.mp4', '-frames:v', n, '-vf', 'fps=30,setsar=1',
             '-c:v', 'libx264', '-crf', '18', '-pix_fmt', 'yuv420p', out])
        return
    soft = 'soft' in mode
    za, zb = (1.0, 1.12) if i % 2 == 0 else (1.12, 1.0)
    if mode.startswith('fit'):
        g = ('[0]split[a][b];'
             '[a]scale=2160:3840:force_original_aspect_ratio=increase,crop=2160:3840,boxblur=40:2,eq=brightness=-0.18[bg];'
             '[b]scale=2160:-2[fg];[bg][fg]overlay=0:(H-h)/2[c];[c]')
    else:
        g = '[0]scale=2160:3840:force_original_aspect_ratio=increase,crop=2160:3840[c];[c]'
    look = 'boxblur=18:2,eq=brightness=-0.22:saturation=0.8,' if soft else 'eq=brightness=-0.06:contrast=1.04,'
    g += (f"{look}zoompan=z='{za}+({zb}-{za})*on/{n}':x='iw/2-(iw/zoom/2)':y='ih/2-(ih/zoom/2)'"
          f":d={n}:s=1080x1920:fps=30,setsar=1,format=yuv420p")
    run(['ffmpeg', '-v', 'error', '-y', '-i', src, '-filter_complex', g, '-frames:v', n,
         '-c:v', 'libx264', '-crf', '18', out])


def build_background(T, s, at):
    seg = WORK / 'shots'
    seg.mkdir(exist_ok=True)
    starts = [0.0] + [at(ph, nth) for ph, nth, _, _ in SHOTS[1:]]
    frames = [round(x * 30) for x in starts] + [round(T * 30)]
    lst = []
    for i, (ph, nth, pid, mode) in enumerate(SHOTS):
        n = frames[i + 1] - frames[i]
        out = seg / f'{i:02d}.mp4'
        shot_clip(i, 'dust' if pid == 'dust' else photo(pid), mode, n, out)
        lst.append(f"file '{out}'")
    (seg / 'list.txt').write_text('\n'.join(lst) + '\n')
    base = seg / 'base.mp4'
    run(['ffmpeg', '-v', 'error', '-y', '-f', 'concat', '-safe', '0', '-i', seg / 'list.txt', '-c', 'copy', base])

    bg = PUB / 'bg.mp4'
    ins = ['-i', base]
    g, last, n = ['[0]setpts=PTS-STARTPTS[b0]'], 'b0', 1
    if TITLE3D.exists():                         # full-frame 3D title on the name drop
        ins += ['-i', TITLE3D]
        g.append(f'[{n}]fps=30,setpts=PTS-STARTPTS+{s["title"]:.3f}/TB[t{n}]')
        g.append(f"[{last}][t{n}]overlay=eof_action=pass:enable='between(t,{s['title']:.3f},{s['title'] + 3:.3f})'[b{n}]")
        last, n = f'b{n}', n + 1
    for name, a, b in (('timeline', s['timeline'], s['timeline_end']), ('chain', s['chain'], s['chain_end'])):
        ins += ['-c:v', 'libvpx-vp9', '-i', WORK / f'{name}.webm']   # keep the alpha channel
        g.append(f'[{n}]tpad=stop_mode=clone:stop_duration=60,scale=iw*0.78:-1,setpts=PTS-STARTPTS+{a:.3f}/TB[t{n}]')
        g.append(f"[{last}][t{n}]overlay=x=(W-w)/2:y=80:format=auto:eof_action=pass:enable='between(t,{a:.3f},{b:.3f})'[b{n}]")
        last, n = f'b{n}', n + 1
    run(['ffmpeg', '-v', 'error', '-y', *ins, '-filter_complex', ';'.join(g), '-map', f'[{last}]', '-t', f'{T:.3f}',
         '-c:v', 'libx264', '-preset', 'medium', '-crf', '18', '-pix_fmt', 'yuv420p', '-r', '30', bg])

    # attribution for the description (CC BY / BY-SA need it)
    used = {pid for _, _, pid, _ in SHOTS if pid != 'dust'}
    import csv
    rows = [r for r in csv.DictReader((ROOT / 'licences.csv').open(encoding='utf-8'))
            if any(r.get('file', '').endswith(f'-{pid}.jpg') or r.get('file', '').endswith(f'-{pid}.png') for pid in used)]
    lines = sorted({f"{r.get('credit_ar', '')} ({r.get('descriptionurl') or r.get('url', '')})" for r in rows})
    (ROOT / 'output/hossam-short1_credits.txt').write_text('مصادر الصور:\n' + '\n'.join(lines) + '\n', 'utf-8')


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--vo', help='your recording (wav/m4a/mp3); default = the ElevenLabs guide voice')
    a = ap.parse_args()

    words = voice_and_words(a.vo)
    at = finder(words)
    voice_end = words[-1]['end']
    T = min(59.5, voice_end + END_CARD)
    if voice_end + END_CARD > 59.5:
        print(f'warning: voice is {voice_end:.1f}s; the end card is cut to keep the Short under 60 s')
    f = lambda t: int(round(t * 30))                 # seconds -> frames

    s = dict(
        title=at('ده حسام حسن'),
        timeline=at('سنة تسعة وتمانين'), timeline_end=at('وفي ألفين أربعة') - 0.05,
        chain=at('إيقاف من فيفا'), chain_end=at('حسام حسن ما خسرش') - 0.1,
    )
    build_background(T, s, at)

    overlays = [
        {'type': 'counter', 'from': 0, 'to': f(at('لمصر', end=True) + 0.4),
         'props': {'from': 0, 'to': 69, 'separator': False, 'label': 'هدف دولي لمصر'}},
        {'type': 'hook', 'from': f(at('كل ده خلص')), 'to': f(at('سطرين', end=True) + 0.3),
         'props': {'text': 'كل ده خلص في بيان من سطرين', 'highlightWords': ['بيان']}},
        {'type': 'counter', 'from': f(at('ليلة أستراليا')), 'to': f(at('خسرنا') - 0.1),
         'props': {'from': 32, 'to': 16, 'separator': False, 'label': 'دور الـ16… لأول مرة في التاريخ'}},
        {'type': 'hook', 'from': f(at('بس الحكاية')), 'to': f(at('الصافرة', end=True) + 0.3),
         'props': {'text': 'الحكاية الحقيقية بدأت بعد الصافرة', 'highlightWords': ['بعد', 'الصافرة']}},
        {'type': 'hook', 'from': f(at('ما خسرش')), 'to': f(at('الميكروفون', end=True) + 0.4),
         'props': {'text': 'خسر في الميكروفون', 'highlightWords': ['الميكروفون']}},
        {'type': 'endCard', 'props': {'text': 'لو كنت مكان الاتحاد… كنت هتقيله؟ قولنا في الكومنتات', 'buttonText': 'اشترك'}},
    ]
    if not TITLE3D.exists():                     # no 3D title yet: name as a lower third
        overlays.insert(2, {'type': 'lowerThird', 'from': f(s['title']),
                            'props': {'title': 'حسام حسن', 'subtitle': '«العميد»', 'holdSec': 2.4}})
    props = {'bgVideo': 'ep/hossam/bg.mp4', 'voiceover': 'ep/hossam/voice.wav', 'captions': 'ep/hossam/captions.json',
             'showSafeZone': False, 'overlays': overlays}
    pf = WORK / 'short1_props.json'
    pf.write_text(json.dumps(props, ensure_ascii=False, indent=1), 'utf-8')

    OUT.parent.mkdir(exist_ok=True)
    run(['npx', 'remotion', 'render', 'src/index.ts', 'Story', OUT, f'--props={pf}', '--log=error', '--codec=h264',
         '--pixel-format=yuv420p', '--color-space=bt709', '--audio-codec=aac', '--concurrency=4'], cwd=ROOT / 'motion')

    chk = WORK / 'check'
    chk.mkdir(exist_ok=True)
    for name, t in (('1_hook', 4.0), ('2_timeline', s['timeline_end'] - 0.3), ('5_xi', at('وفي ألفين أربعة') + 1), ('6_argentina', at('خسرنا') + 1), ('3_chain', s['chain_end'] - 0.5),
                    ('4_end', T - 1)):
        run(['ffmpeg', '-v', 'error', '-y', '-ss', f'{t:.2f}', '-i', OUT, '-frames:v', '1', chk / f'{name}.jpg'])
    dur = subprocess.check_output(['ffprobe', '-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', OUT])
    print(f'done: {OUT} ({float(dur):.2f}s)  check frames: {chk}')


if __name__ == '__main__':
    main()
