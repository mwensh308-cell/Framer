#!/usr/bin/env python3
"""hekayat_vox - turn an Arabic script + scene images + narration into a dark documentary video.

    python build.py                      # uses the inputs in the current folder (or next to build.py)
    python build.py --project sample     # build the bundled 3-scene sample
    python build.py --only landscape     # just the 16:9 version
"""
import argparse
import json
import sys
import time
from pathlib import Path

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))

from vox import audio, config, ffmpeg, log, script, textrender, timeline, transcribe, video  # noqa: E402


def pick_project(arg):
    if arg:
        return Path(arg).resolve()
    cwd = Path.cwd()
    if (cwd / "script.txt").exists() or (cwd / "config.yaml").exists() and cwd != HERE:
        return cwd
    return HERE


def srt_time(sec):
    ms = int(round(sec * 1000))
    return f"{ms // 3600000:02d}:{ms // 60000 % 60:02d}:{ms // 1000 % 60:02d},{ms % 1000:03d}"


def write_srt(path, caps, fps):
    with open(path, "w", encoding="utf-8") as f:
        for i, c in enumerate(caps, 1):
            f.write(f"{i}\n{srt_time(c.start / fps)} --> {srt_time(c.end / fps)}\n{c.text}\n\n")


def qa_sheet(out_file, caps, fps, qa_dir, tag):
    """Grab a frame in the middle of each caption and tile them into one image."""
    from PIL import Image

    qa_dir.mkdir(parents=True, exist_ok=True)
    pick = caps if len(caps) <= 24 else [caps[round(i * (len(caps) - 1) / 23)] for i in range(24)]
    frames = []
    for i, c in enumerate(pick):
        t = (c.start + c.end) / 2 / fps
        p = qa_dir / f"{tag}_cap{i + 1:02d}.jpg"
        ffmpeg.run(["-ss", f"{t:.3f}", "-i", out_file, "-frames:v", "1", "-q:v", "3", p], desc="qa frame")
        frames.append(p)
    if not frames:
        return None
    ims = [Image.open(p) for p in frames]
    tw = 640 if ims[0].width > ims[0].height else 360
    th = round(ims[0].height * tw / ims[0].width)
    cols = 3 if tw == 640 else 4
    rows = (len(ims) + cols - 1) // cols
    sheet = Image.new("RGB", (cols * tw, rows * th), (20, 20, 20))
    for i, im in enumerate(ims):
        sheet.paste(im.resize((tw, th), Image.LANCZOS), ((i % cols) * tw, (i // cols) * th))
    sp = qa_dir / f"{tag}_contact_sheet.jpg"
    sheet.save(sp, quality=88)
    return sp


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--project", help="folder with script.txt, images/, voice.mp3 ... (default: current folder)")
    ap.add_argument("--config", help="config file (default: <project>/config.yaml merged over the built-in one)")
    ap.add_argument("--only", choices=list(config.FORMATS), help="render only one format")
    ap.add_argument("--retranscribe", action="store_true", help="ignore the cached whisper transcript")
    args = ap.parse_args()

    t_start = time.time()
    project = pick_project(args.project)
    cfg = config.load(project, Path(args.config).resolve() if args.config else None)
    formats = [args.only] if args.only else list(cfg.output.formats)
    steps = 4 + len(formats) + (1 if cfg.output.qa_frames else 0)
    work = config.resolve(cfg, cfg.paths.work)
    out_dir = config.resolve(cfg, cfg.paths.output)
    work.mkdir(parents=True, exist_ok=True)
    out_dir.mkdir(parents=True, exist_ok=True)
    log.banner(f"hekayat_vox  -  project: {project}")

    # ------------------------------------------------------------ 1. inputs
    log.step(1, steps, "Checking inputs and tools")
    ffmpeg.preflight()
    p = cfg.paths
    script_path = config.resolve(cfg, p.script, must_exist=True)
    voice = config.resolve(cfg, p.voice, must_exist=True)
    if not script_path:
        raise SystemExit(log.fail(f"script not found: {project / p.script}") or 2)
    if not voice:
        raise SystemExit(log.fail(f"narration not found: {project / p.voice}") or 2)
    paragraphs = script.read_script(script_path)
    images = script.find_images(config.resolve(cfg, p.images))
    if len(images) < len(paragraphs):
        raise SystemExit(log.fail(f"{len(paragraphs)} scenes in {p.script} but only {len(images)} images in "
                                  f"{p.images}/ (expected scene_01.jpg ... scene_{len(paragraphs):02d}.jpg)") or 2)
    if len(images) > len(paragraphs):
        log.warn(f"{len(images) - len(paragraphs)} extra image(s) ignored: {', '.join(i.name for i in images[len(paragraphs):])}")
    scenes = script.build_scenes(paragraphs, images)
    music = config.resolve(cfg, p.music, must_exist=True)
    whoosh = config.resolve(cfg, p.whoosh, must_exist=True)
    logo = config.resolve(cfg, p.logo, must_exist=True)
    voice_dur = ffmpeg.duration(voice)
    log.ok(f"{len(scenes)} scenes, {sum(len(s.words) for s in scenes)} words, narration {voice_dur:.1f}s")
    log.info(f"music: {music.name if music else 'none'}   whoosh: {whoosh.name if whoosh else 'none'}   "
             f"logo: {logo.name if logo else 'none'}")
    font = config.resolve(cfg, cfg.captions.font, must_exist=True)
    if not font:
        raise SystemExit(log.fail(f"caption font not found: {cfg.captions.font}") or 2)
    eng = textrender.make_engine(font, 48, cfg.captions.engine)
    if not textrender.shaping_self_test(eng):
        raise SystemExit(log.fail("Arabic shaping self-test failed: letters would render disconnected. "
                                  "Install Pillow with raqm, or `pip install uharfbuzz freetype-py`.") or 2)
    log.ok(f"Arabic shaping OK ({eng.name} engine, font {font.name})")

    # ------------------------------------------------------------ 2. transcription
    log.step(2, steps, f"Transcribing narration (whisper {cfg.transcription.model}, {cfg.transcription.language})")
    words_all = [w for s in scenes for w in s.words]
    wh = transcribe.transcribe(cfg, voice, " ".join(paragraphs), voice_dur, work, force=args.retranscribe)

    # ------------------------------------------------------------ 3. timeline
    log.step(3, steps, "Aligning script to narration and building the timeline")
    times, ratio = transcribe.align(words_all, wh, voice_dur)
    if wh is not None:
        msg = f"{ratio * 100:.0f}% of script words matched the transcript exactly (the rest are interpolated)"
        (log.ok if ratio >= 0.5 else log.warn)(msg)
        if ratio < 0.3:
            log.warn("low match: check that voice.mp3 reads script.txt, or set transcription.engine: proportional")
    tl = timeline.build(scenes, times, voice_dur, cfg)
    cleaner = script.make_cleaner(cfg.captions.strip_exclamation)
    caps = {fmt: timeline.captions_for(tl, scenes, cfg, fmt, cleaner) for fmt in formats}
    for sc in scenes:
        a, b = tl.B[sc.index], tl.B[sc.index + 1]
        log.info(f"scene {sc.index + 1:02d}  {tl.sec(a):6.2f}s -> {tl.sec(b):6.2f}s  {sc.image.name:<16} "
                 f"{sc.text[:48]}...")
    if tl.has_card:
        log.info(f"card      {tl.sec(tl.B[-2]):6.2f}s -> {tl.sec(tl.B[-1]):6.2f}s  closing card")
    first = caps[formats[0]]
    srt = out_dir / f"{cfg.output.name}_captions.srt"
    write_srt(srt, first, tl.fps)
    (work / "timeline.json").write_text(json.dumps({
        "fps": tl.fps, "transition_frames": tl.T, "boundaries_frames": tl.B,
        "scenes": [{"scene": s.index + 1, "image": s.image.name, "start": tl.sec(tl.B[s.index]),
                    "end": tl.sec(tl.B[s.index + 1])} for s in scenes],
        "captions": {f: [{"text": c.text, "start": tl.sec(c.start), "end": tl.sec(c.end), "scene": c.scene + 1}
                         for c in cs] for f, cs in caps.items()},
    }, ensure_ascii=False, indent=1), encoding="utf-8")
    log.ok(f"{len(first)} captions, total length {tl.sec(tl.total):.1f}s  (subtitles: {srt.name})")

    # ------------------------------------------------------------ 4. audio
    log.step(4, steps, "Mixing audio")
    mix = audio.mix(cfg, tl, voice, music, whoosh, work / "mix.wav")
    log.ok(f"mix ready ({tl.sec(tl.total):.1f}s)")

    # ------------------------------------------------------------ 5+. video
    paths = {"logo": logo, "mix": mix}
    results = {}
    for i, fmt_name in enumerate(formats):
        fmt = dict(config.FORMATS[fmt_name], name=fmt_name)
        log.step(5 + i, steps, f"Rendering {fmt['tag'].replace('x', ':')}  ({fmt['w']}x{fmt['h']})")
        out_file = out_dir / f"{cfg.output.name}_{fmt['tag']}.mp4"
        t0 = time.time()
        pngs = video.render_format(cfg, fmt, tl, scenes, caps[fmt_name], paths, work, out_file)
        info = ffmpeg.probe(out_file)
        v = next(s for s in info["streams"] if s["codec_type"] == "video")
        a = [s for s in info["streams"] if s["codec_type"] == "audio"]
        dur = float(info["format"]["duration"])
        log.ok(f"{out_file.name}: {v['width']}x{v['height']} {v['codec_name']} + "
               f"{a[0]['codec_name'] if a else 'NO AUDIO'}, {dur:.2f}s, "
               f"{out_file.stat().st_size / 1e6:.1f} MB  ({time.time() - t0:.0f}s)")
        if abs(dur - tl.sec(tl.total)) > 0.1:
            log.warn(f"duration {dur:.2f}s differs from the timeline ({tl.sec(tl.total):.2f}s)")
        for j, (png, x, y, lines, (w, h)) in pngs.items():
            if len(lines) > cfg.captions.max_lines or x < 0 or w > fmt["w"]:
                log.warn(f"caption {j + 1} needed {len(lines)} lines / {w}px: '{caps[fmt_name][j].text[:40]}'")
        results[fmt_name] = out_file

    # ------------------------------------------------------------ QA
    if cfg.output.qa_frames:
        log.step(steps, steps, "Saving QA frames (one per caption) for a visual check")
        for fmt_name, out_file in results.items():
            sheet = qa_sheet(out_file, caps[fmt_name], tl.fps, out_dir / "qa", config.FORMATS[fmt_name]["tag"])
            if sheet:
                log.ok(f"{sheet.relative_to(out_dir.parent) if out_dir.parent in sheet.parents else sheet}")

    log.banner(f"done in {time.time() - t_start:.0f}s")
    for f in results.values():
        print(f"    {f}")
    print(f"    {srt}")


if __name__ == "__main__":
    try:
        main()
    except (ffmpeg.FFmpegError, FileNotFoundError, RuntimeError, ValueError) as e:
        log.fail(str(e))
        sys.exit(1)
    except KeyboardInterrupt:
        log.fail("interrupted")
        sys.exit(130)
