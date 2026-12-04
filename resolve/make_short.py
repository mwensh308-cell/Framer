#!/usr/bin/env python3
"""Build a 9:16 Short project in DaVinci Resolve from ./input (needs Resolve STUDIO running).

    python3 resolve/make_short.py                 # build project + queue render
    python3 resolve/make_short.py --dry-run       # no Resolve: show file roles + pause markers
    python3 resolve/make_short.py --env           # print the env vars for this OS and exit
    python3 resolve/make_short.py --start-render  # also start the render queue

Steps:
  1 new project "Short_<YYYY-MM-DD_HHMM>", timeline 1080x1920 @ 30 fps
  2 import ./input; voiceover -> A1, B-roll (video/images, filename order) -> V1, music -> A2 at -18 dB
  3 a blue timeline marker at the middle of every voiceover pause > 0.5 s (ffmpeg silencedetect)
  4 import ./captions/captions.srt as a subtitle track
  5 queue a render ("H.264 Master" or the closest preset), 1080x1920, to ./output

File roles in ./input are decided by name (override with --vo / --music):
  voiceover: name contains vo, voice, voiceover, narration, تعليق      music: music, bgm, song, موسيقى
  B-roll: every video/image file. If there is exactly one audio file and nothing is named as
  voiceover, that file is the voiceover.
Every step reports OK / FAILED / MANUAL; nothing is reported as done unless the API confirmed it.
"""
import argparse
import datetime as dt
import os
import platform
import re
import subprocess
import sys
from pathlib import Path

try:
    _HERE = Path(__file__).resolve().parent
except NameError:                     # some in-app runners do not define __file__
    _HERE = Path.cwd() / 'resolve'
# project root: SHORT_ROOT env var (needed when a copy runs from Resolve's Scripts folder), else ../ of this file
ROOT = Path(os.environ.get('SHORT_ROOT') or _HERE.parent).resolve()
FPS = 30
W, H = 1080, 1920
VIDEO_EXT = {'.mp4', '.mov', '.mkv', '.mxf', '.avi', '.webm', '.m4v', '.png', '.jpg', '.jpeg', '.tif', '.tiff', '.exr', '.dng'}
AUDIO_EXT = {'.wav', '.mp3', '.m4a', '.aac', '.flac', '.aif', '.aiff', '.ogg'}
VO_RE = re.compile(r'(^|[^a-z])(vo|voice|voiceover|narration|narr)([^a-z]|$)|تعليق|صوت', re.I)
MUSIC_RE = re.compile(r'music|bgm|song|track|موسيقى|مزيكا', re.I)

ENV = {
    'Darwin': {
        'RESOLVE_SCRIPT_API': '/Library/Application Support/Blackmagic Design/DaVinci Resolve/Developer/Scripting',
        'RESOLVE_SCRIPT_LIB': '/Applications/DaVinci Resolve/DaVinci Resolve.app/Contents/Libraries/Fusion/fusionscript.so',
        'PYTHONPATH': '$PYTHONPATH:$RESOLVE_SCRIPT_API/Modules/',
        'shell': 'export {k}="{v}"',
    },
    'Windows': {
        'RESOLVE_SCRIPT_API': r'%PROGRAMDATA%\Blackmagic Design\DaVinci Resolve\Support\Developer\Scripting',
        'RESOLVE_SCRIPT_LIB': r'C:\Program Files\Blackmagic Design\DaVinci Resolve\fusionscript.dll',
        'PYTHONPATH': r'%PYTHONPATH%;%RESOLVE_SCRIPT_API%\Modules\\',
        'shell': 'set {k}={v}',
    },
    'Linux': {
        'RESOLVE_SCRIPT_API': '/opt/resolve/Developer/Scripting',
        'RESOLVE_SCRIPT_LIB': '/opt/resolve/libs/Fusion/fusionscript.so',
        'PYTHONPATH': '$PYTHONPATH:$RESOLVE_SCRIPT_API/Modules/',
        'shell': 'export {k}="{v}"',
    },
}

results = []


def report(step, status, msg):
    results.append((step, status, msg))
    print(f'[{status:7}] {step}: {msg}', flush=True)


def print_env():
    osname = platform.system()
    e = ENV.get(osname, ENV['Linux'])
    print(f'# DaVinci Resolve scripting environment for {osname}')
    for k in ('RESOLVE_SCRIPT_API', 'RESOLVE_SCRIPT_LIB', 'PYTHONPATH'):
        print(e['shell'].format(k=k, v=e[k]))


# ------------------------------------------------------------------ files + audio analysis
def ffprobe_duration(p):
    out = subprocess.run(['ffprobe', '-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', str(p)],
                         capture_output=True, text=True).stdout.strip()
    try:
        return float(out)
    except ValueError:
        return None


def classify(input_dir, vo=None, music=None):
    files = sorted([p for p in input_dir.iterdir() if p.is_file() and not p.name.startswith('.')], key=lambda p: p.name.lower())
    audio = [p for p in files if p.suffix.lower() in AUDIO_EXT]
    broll = [p for p in files if p.suffix.lower() in VIDEO_EXT]
    vo_p = Path(vo).resolve() if vo else next((p for p in audio if VO_RE.search(p.stem)), None)
    mu_p = Path(music).resolve() if music else next((p for p in audio if MUSIC_RE.search(p.stem) and p != vo_p), None)
    rest = [p for p in audio if p not in (vo_p, mu_p)]
    if vo_p is None and len(rest) == 1 and mu_p is None:
        vo_p, rest = rest[0], []
    elif vo_p is None and rest:
        vo_p, rest = rest[0], rest[1:]
    skipped = rest + [p for p in files if p.suffix.lower() not in AUDIO_EXT | VIDEO_EXT]
    return vo_p, mu_p, broll, skipped


def pauses(vo, min_pause=0.5, noise=None):
    """Voiceover pauses longer than min_pause via ffmpeg silencedetect. Threshold defaults to the
    voice's own noise floor + 6 dB (10th percentile of per-50ms peak levels), like tools/tighten.sh."""
    if noise is None:
        st = subprocess.run(['ffmpeg', '-hide_banner', '-nostats', '-i', str(vo), '-af',
                             'aresample=16000,asetnsamples=800,astats=metadata=1:reset=1,'
                             'ametadata=print:key=lavfi.astats.Overall.Peak_level', '-f', 'null', '-'],
                            capture_output=True, text=True).stderr
        lv = sorted(float(x) for x in re.findall(r'Peak_level=(-?[\d.]+)', st))
        floor = lv[int(len(lv) * 0.10)] if lv else -50.0
        noise = max(-60.0, min(-20.0, floor + 6.0))
    st = subprocess.run(['ffmpeg', '-hide_banner', '-nostats', '-i', str(vo), '-af',
                         f'silencedetect=noise={noise:.1f}dB:d={min_pause}', '-f', 'null', '-'],
                        capture_output=True, text=True).stderr
    starts = [float(x) for x in re.findall(r'silence_start: (-?[\d.]+)', st)]
    ends = [float(x) for x in re.findall(r'silence_end: ([\d.]+)', st)]
    dur = ffprobe_duration(vo) or 0
    out = []
    for i, s in enumerate(starts):
        e = ends[i] if i < len(ends) else dur
        s = max(0.0, s)
        if s <= 0.01 or e >= dur - 0.01:        # leading / trailing silence is not a cut point
            continue
        out.append((s, e))
    return out, noise


def find_srt(path):
    p = Path(path)
    if p.exists():
        return p
    c = sorted((ROOT / 'captions' / 'out').glob('*/captions.srt'), key=lambda x: x.stat().st_mtime)
    return c[-1] if c else None


# ------------------------------------------------------------------ Resolve
def connect():
    # Inside Resolve (Workspace > Scripts / Console) these objects already exist; works in the free version too.
    g = globals()
    if g.get('resolve'):
        return g['resolve']
    if g.get('bmd'):
        return g['bmd'].scriptapp('Resolve')
    try:
        import DaVinciResolveScript as dvr  # noqa
    except ImportError:
        api = os.environ.get('RESOLVE_SCRIPT_API')
        if api:
            sys.path.append(os.path.join(api, 'Modules'))
        try:
            import DaVinciResolveScript as dvr  # noqa
        except ImportError:
            print('ERROR: DaVinciResolveScript module not found. Set these and retry:\n')
            print_env()
            sys.exit(2)
    r = dvr.scriptapp('Resolve')
    if r is None:
        print('ERROR: could not connect to Resolve. Check, in order:\n'
              '  1. Resolve is running with a project library open.\n'
              '  2. Preferences > System > General > "External scripting using" = Local.\n'
              '  3. You have Resolve STUDIO. The free version does not accept external scripts\n'
              '     (it only runs scripts from Workspace > Console / Scripts menu).')
        sys.exit(3)
    return r


def main():
    ap = argparse.ArgumentParser(description=__doc__.split('\n')[0])
    ap.add_argument('--input', default=str(ROOT / 'input'))
    ap.add_argument('--vo'); ap.add_argument('--music')
    ap.add_argument('--srt', default=str(ROOT / 'captions' / 'captions.srt'))
    ap.add_argument('--out', default=str(ROOT / 'output'))
    ap.add_argument('--name', default='Short_' + dt.datetime.now().strftime('%Y-%m-%d_%H%M'))
    ap.add_argument('--music-db', type=float, default=-18.0)
    ap.add_argument('--min-pause', type=float, default=0.5)
    ap.add_argument('--noise', type=float, default=None, help='silence threshold in dB (default: auto)')
    ap.add_argument('--preset', default='H.264 Master')
    ap.add_argument('--bake-music', action='store_true',
                    help='import a copy of the music pre-gained with ffmpeg (work/resolve/), instead of a clip volume')
    ap.add_argument('--start-render', action='store_true')
    ap.add_argument('--dry-run', action='store_true')
    ap.add_argument('--env', action='store_true')
    a = ap.parse_args()
    if a.env:
        print_env(); return

    vo, music, broll, skipped = classify(Path(a.input), a.vo, a.music)
    print(f'voiceover : {vo.name if vo else "-"}\nmusic     : {music.name if music else "-"}\n'
          f'b-roll    : {", ".join(p.name for p in broll) or "-"}\nskipped   : {", ".join(p.name for p in skipped) or "-"}')
    gaps, noise = pauses(vo, a.min_pause, a.noise) if vo else ([], None)
    if vo:
        print(f'pauses > {a.min_pause}s (threshold {noise:.1f} dB): {len(gaps)}')
        for s, e in gaps:
            m = (s + e) / 2
            print(f'  marker @ {m:7.3f}s  frame {round(m * FPS):5d}   (pause {s:.2f}-{e:.2f}, {e - s:.2f}s)')
    srt = find_srt(a.srt)
    print(f'subtitles : {srt if srt else "none found"}')
    if a.dry_run:
        return

    if a.bake_music and music:
        baked = ROOT / 'work' / 'resolve' / f'{music.stem}_{a.music_db:+.0f}dB.wav'
        baked.parent.mkdir(parents=True, exist_ok=True)
        subprocess.run(['ffmpeg', '-hide_banner', '-loglevel', 'error', '-y', '-i', str(music), '-af',
                        f'volume={a.music_db}dB', '-c:a', 'pcm_s24le', str(baked)], check=True)
        music = baked

    resolve = connect()
    product = resolve.GetProductName() if hasattr(resolve, 'GetProductName') else 'DaVinci Resolve'
    print(f'connected : {product} {resolve.GetVersionString()}')
    if 'Studio' not in product:
        print('note: product name has no "Studio"; external scripting normally needs Studio.')
    pm = resolve.GetProjectManager()

    # 1 -- project + timeline format (must be set BEFORE the first timeline exists)
    proj = pm.CreateProject(a.name)
    if not proj:
        report('1 project', 'FAILED', f'CreateProject("{a.name}") returned None (name already used?)'); sys.exit(4)
    ok = all(proj.SetSetting(k, v) for k, v in (('timelineResolutionWidth', str(W)), ('timelineResolutionHeight', str(H)),
                                                ('timelineFrameRate', str(FPS)), ('timelinePlaybackFrameRate', str(FPS))))
    report('1 project', 'OK' if ok else 'FAILED',
           f'{a.name} {proj.GetSetting("timelineResolutionWidth")}x{proj.GetSetting("timelineResolutionHeight")} '
           f'@ {proj.GetSetting("timelineFrameRate")} fps')

    # 2 -- import + place
    mp = proj.GetMediaPool()
    files = [str(p) for p in broll + [x for x in (vo, music) if x]]
    items = mp.ImportMedia(files) or []
    by_path = {}
    for it in items:
        by_path[os.path.normcase(os.path.abspath(it.GetClipProperty('File Path')))] = it
    get = lambda p: by_path.get(os.path.normcase(str(p.resolve())))     # noqa: E731
    report('2 import', 'OK' if len(items) == len(files) else 'FAILED', f'{len(items)}/{len(files)} files in the media pool')

    tl = mp.CreateEmptyTimeline(a.name)
    proj.SetCurrentTimeline(tl)
    while tl.GetTrackCount('audio') < 2:
        tl.AddTrack('audio', 'stereo')
    start = tl.GetStartFrame()
    placed = []
    rec = 0
    for p in broll:                                              # V1: B-roll back to back, video only
        it = get(p)
        if not it:
            continue
        n = int(it.GetClipProperty('Frames') or 0) or 5 * FPS   # stills: 5 s
        r = mp.AppendToTimeline([{'mediaPoolItem': it, 'startFrame': 0, 'endFrame': n - 1,
                                  'mediaType': 1, 'trackIndex': 1, 'recordFrame': start + rec}])
        placed += r or []
        rec += n
    report('2 b-roll V1', 'OK' if len(placed) == len(broll) else 'FAILED', f'{len(placed)}/{len(broll)} clips, {rec / FPS:.1f}s')
    vo_frames = round((ffprobe_duration(vo) or 0) * FPS) if vo else 0
    total = max(rec, vo_frames)                                  # music is trimmed to the edit length
    for p, track, label in ((vo, 1, 'voiceover A1'), (music, 2, 'music A2')):
        if not p:
            report('2 ' + label, 'SKIPPED', 'no file'); continue
        it = get(p)
        n = round((ffprobe_duration(p) or 0) * FPS)
        if track == 2 and total:
            n = min(n, total)
        r = it and mp.AppendToTimeline([{'mediaPoolItem': it, 'startFrame': 0, 'endFrame': max(0, n - 1),
                                         'mediaType': 2, 'trackIndex': track, 'recordFrame': start}])
        report('2 ' + label, 'OK' if r else 'FAILED', f'{p.name} ({n / FPS:.1f}s)')
        if r and track == 2 and a.bake_music:
            report('2 music level', 'OK', f'imported a copy pre-gained by {a.music_db} dB with ffmpeg ({p.name})')
        elif r and track == 2:
            # Clip volume is not settable on every Resolve version; try the property, then fall back.
            ok = False
            try:
                ok = bool(r[0].SetProperty('Volume', a.music_db))
            except Exception:
                ok = False
            if ok:
                report('2 music level', 'OK', f'clip volume {a.music_db} dB')
            else:
                report('2 music level', 'MANUAL', f'the API cannot set clip volume on this version. Edit page: select the '
                       f'music clip > Inspector > Audio > Volume = {a.music_db:.0f} dB (or A2 fader in Fairlight). '
                       f'Or re-run with --bake-music to import a copy already at {a.music_db:.0f} dB.')

    # 3 -- pause markers (frame offsets from the timeline start)
    n_ok = 0
    for i, (s, e) in enumerate(gaps, 1):
        f = round((s + e) / 2 * FPS)
        n_ok += bool(tl.AddMarker(f, 'Blue', f'cut {i}', f'pause {e - s:.2f}s ({s:.2f}-{e:.2f})', 1, ''))
    report('3 markers', 'OK' if n_ok == len(gaps) else 'FAILED', f'{n_ok}/{len(gaps)} pause markers')

    # 4 -- subtitles
    if not srt:
        report('4 subtitles', 'SKIPPED', f'no {a.srt} (run captions/transcribe.sh first)')
    else:
        sub = (mp.ImportMedia([str(srt)]) or [None])[0]
        if sub:
            r = mp.AppendToTimeline([{'mediaPoolItem': sub, 'recordFrame': start}])
            if tl.GetTrackCount('subtitle') > 0 and tl.GetItemListInTrack('subtitle', 1):
                report('4 subtitles', 'OK', f'{srt.name} on subtitle track 1')
            else:
                report('4 subtitles', 'MANUAL', f'{srt.name} is in the Media Pool, but this Resolve version will not put it on a '
                       'timeline via the API. Drag it from the Media Pool onto the timeline (it creates the subtitle track), '
                       'or File > Import > Subtitle.')
        else:
            report('4 subtitles', 'MANUAL', 'ImportMedia refused the .srt. In Resolve: File > Import > Subtitle > ' + str(srt))

    # 5 -- render job
    presets = proj.GetRenderPresetList() or []
    want = a.preset.lower()
    pick = next((p for p in presets if p.lower() == want), None) or \
        next((p for p in presets if 'h.264' in p.lower() and 'master' in p.lower()), None) or \
        next((p for p in presets if 'h.264' in p.lower() or 'h264' in p.lower()), None)
    if pick and proj.LoadRenderPreset(pick):
        how = f'preset "{pick}"'
    else:
        proj.SetCurrentRenderFormatAndCodec('mp4', 'H264')
        how = 'no H.264 preset found; format mp4 / codec H264'
    Path(a.out).mkdir(parents=True, exist_ok=True)
    ok = proj.SetRenderSettings({'SelectAllFrames': True, 'TargetDir': str(Path(a.out).resolve()), 'CustomName': a.name,
                                 'FormatWidth': W, 'FormatHeight': H, 'FrameRate': float(FPS)})
    job = proj.AddRenderJob()
    report('5 render queue', 'OK' if (ok and job) else 'FAILED', f'{how}, {W}x{H}, -> {a.out}/{a.name}  (job {job})')
    if a.start_render and job:
        proj.StartRendering(job)
        print('rendering started (watch the Deliver page)')
    pm.SaveProject()

    bad = [r for r in results if r[1] in ('FAILED', 'MANUAL')]
    print('\nsummary: ' + ('all steps done through the API' if not bad else f'{len(bad)} step(s) need you:'))
    for step, status, msg in bad:
        print(f'  - {step}: {status}: {msg}')


if __name__ == '__main__':
    main()
