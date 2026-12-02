"""Scene clips (Ken Burns + grade + grain + vignette + captions + logo), transitions, assembly.

Each segment (scene or closing card) is rendered once and split into three pieces:
  head  - first T frames, the second half of the incoming transition  (lossless temp)
  core  - the part shown alone                                        (final encode)
  tail  - last T frames, the first half of the outgoing transition    (lossless temp)
Transitions are rendered from tail(k) + head(k+1). All final pieces share one x264 setup,
so they are joined with ffmpeg's concat demuxer without re-encoding.
"""
import math
from concurrent.futures import ThreadPoolExecutor, as_completed
from pathlib import Path

from PIL import Image, ImageDraw, ImageFilter

from . import ffmpeg, log
from .textrender import Typesetter, _hex

PAPER_EXPR = (
    "if(lt(X-(W*(1.16*P-0.08)+W*0.018*(sin(Y/H*31)+0.6*sin(Y/H*97+2.1)+0.3*sin(Y/H*263+0.7))),0),A,"
    "if(lt(X-(W*(1.16*P-0.08)+W*0.018*(sin(Y/H*31)+0.6*sin(Y/H*97+2.1)+0.3*sin(Y/H*263+0.7))),W*0.0035),"
    "if(eq(PLANE,0),222,if(eq(PLANE,1),126,130)),"
    "if(eq(PLANE,0),B*(0.45+0.55*min(1,(X-(W*(1.16*P-0.08)+W*0.018*(sin(Y/H*31)+0.6*sin(Y/H*97+2.1)"
    "+0.3*sin(Y/H*263+0.7))))/(W*0.03))),B)))"
)


def x264(cfg, fps):
    return ["-c:v", "libx264", "-preset", cfg.output.preset, "-crf", str(cfg.output.crf),
            "-profile:v", "high", "-pix_fmt", "yuv420p", "-g", str(fps * 2), "-bf", "2",
            "-video_track_timescale", str(fps * 512), "-an"]


LOSSLESS = ["-c:v", "libx264", "-preset", "ultrafast", "-qp", "0", "-pix_fmt", "yuv420p", "-an"]


def jobs(cfg):
    import os

    j = cfg.output.jobs
    if j == "auto" or not j:
        j = max(1, (os.cpu_count() or 2) // 2)
    return int(j)


# ------------------------------------------------------------------ filters
def _motion_filter(motion, W, H, N, fps, m, focus):
    ss = float(m.supersample)
    SW, SH = int(W * ss) // 2 * 2, int(H * ss) // 2 * 2
    fx, fy = focus
    pre = (f"scale={SW}:{SH}:force_original_aspect_ratio=increase:flags=lanczos,"
           f"crop={SW}:{SH}:(iw-{SW})*{fx}:(ih-{SH})*{fy},setsar=1,format=yuv420p")
    p = f"(on/{max(N - 1, 1)})"
    e = p if m.easing == "linear" else f"({p}*{p}*(3-2*{p}))"
    Z, PZ = float(m.zoom), float(m.pan_zoom)
    cx, cy = "(iw-iw/zoom)/2", "(ih-ih/zoom)/2"
    if motion == "zoom_in":
        z, x, y = f"1+{Z - 1:.4f}*{e}", cx, cy
    elif motion == "zoom_out":
        z, x, y = f"{Z:.4f}-{Z - 1:.4f}*{e}", cx, cy
    elif motion == "pan_left":      # camera travels to the left
        z, x, y = f"{PZ:.4f}", f"(iw-iw/zoom)*(1-{e})", cy
    elif motion == "pan_right":
        z, x, y = f"{PZ:.4f}", f"(iw-iw/zoom)*{e}", cy
    elif motion == "card":
        z, x, y = f"1+0.04*{e}", cx, cy
    else:
        raise ValueError(f"unknown motion '{motion}' (use zoom_in, zoom_out, pan_left, pan_right)")
    return f"{pre},zoompan=z='{z}':x='{x}':y='{y}':d={N}:s={W}x{H}:fps={fps}"


def _look_filter(look, grade=True):
    f = []
    if grade:
        f.append(f"eq=contrast={look.contrast}:saturation={look.saturation}:"
                 f"brightness={look.brightness}:gamma={look.gamma}")
    if look.vignette:
        f.append(f"vignette=angle={look.vignette}")
    if look.grain:
        f.append(f"noise=c0s={int(look.grain)}:c0f=t+u")
    return ",".join(f)


# ------------------------------------------------------------------ segment render
def render_segment(cfg, fmt, tl, k, image, motion, caps, logo_png, out_dir: Path, is_card=False):
    """caps: list of (png, x, y, start_f, end_f, fade_in, fade_out) in segment-local frames."""
    W, H, fps, T = fmt["w"], fmt["h"], tl.fps, tl.T
    s0, s1 = tl.seg_range(k)
    N = s1 - s0
    last = k == tl.n_segments - 1
    head = T if k > 0 else 0
    tail = T if not last else 0
    focus = cfg.motion.focus

    inputs = ["-i", image]
    fc = [f"[0:v]{_motion_filter(motion, W, H, N, fps, cfg.motion, focus)},{_look_filter(cfg.look, not is_card)}"]
    fades = []
    if k == 0 and cfg.look.fade_in:
        fades.append(f"fade=t=in:st=0:d={cfg.look.fade_in}")
    if last and cfg.look.fade_out:
        fades.append(f"fade=t=out:st={(N / fps) - cfg.look.fade_out:.3f}:d={cfg.look.fade_out}")
    fc[0] += ("," + ",".join(fades) if fades else "") + "[v0]"
    cur, idx = "v0", 1
    fd = float(cfg.captions.fade)
    for i, (png, x, y, a, b, fin, fout) in enumerate(caps):
        inputs += ["-loop", "1", "-framerate", str(fps), "-t", f"{b / fps + 0.2:.3f}", "-i", png]
        f = "format=rgba"
        if fin:
            f += f",fade=t=in:st={a / fps:.4f}:d={fd}:alpha=1"
        if fout:
            f += f",fade=t=out:st={max(a / fps, b / fps - fd):.4f}:d={fd}:alpha=1"
        fc.append(f"[{idx}:v]{f}[c{i}]")
        fc.append(f"[{cur}][c{i}]overlay=x={x}:y={y}:enable='between(n,{a},{b - 1})':eof_action=pass[o{i}]")
        cur, idx = f"o{i}", idx + 1
    if logo_png:
        m = cfg.logo[fmt["name"]].margin
        inputs += ["-loop", "1", "-framerate", str(fps), "-t", f"{N / fps + 0.2:.3f}", "-i", logo_png]
        fc.append(f"[{cur}][{idx}:v]overlay=x=W-w-{m}:y={m}:format=auto[lg]")
        cur, idx = "lg", idx + 1
    fc.append(f"[{cur}]format=yuv420p[vout]")

    parts = [("core", head, N - tail)]
    if head:
        parts.insert(0, ("head", 0, head))
    if tail:
        parts.append(("tail", N - tail, N))
    fc.append(f"[vout]split={len(parts)}" + "".join(f"[p{j}]" for j in range(len(parts))))
    outs, out_args = {}, []
    for j, (name, a, b) in enumerate(parts):
        fc.append(f"[p{j}]trim=start_frame={a}:end_frame={b},setpts=PTS-STARTPTS[{name}]")
    for name, a, b in parts:
        path = out_dir / f"seg{k:03d}_{name}.mp4"
        enc = x264(cfg, fps) if name == "core" else LOSSLESS
        out_args += ["-map", f"[{name}]", *enc, "-r", str(fps), str(path)]
        outs[name] = path
    ffmpeg.run(inputs + ["-filter_complex", ";".join(fc)] + out_args, desc=f"segment {k + 1}")
    return outs


def render_transition(cfg, tl, k, tail, head, out_dir: Path):
    kind = cfg.transitions.type
    if kind == "alternate":
        kind = "fade" if k % 2 == 0 else "paper"
    d = tl.T / tl.fps
    if kind == "paper":
        xf = f"xfade=transition=custom:duration={d:.4f}:offset=0:expr='{PAPER_EXPR}'"
    else:
        xf = f"xfade=transition=fade:duration={d:.4f}:offset=0"
    out = out_dir / f"trans{k:03d}.mp4"
    ffmpeg.run(["-i", tail, "-i", head, "-filter_complex", f"[0:v][1:v]{xf},format=yuv420p[v]",
                "-map", "[v]", "-frames:v", str(tl.T), *x264(cfg, tl.fps), "-r", str(tl.fps), out],
               desc=f"transition {k + 1}")
    return out


# ------------------------------------------------------------------ graphics
def prepare_logo(cfg, fmt, logo_path, out_dir):
    if not logo_path:
        return None
    lw = cfg.logo[fmt["name"]].width
    im = Image.open(logo_path).convert("RGBA")
    im = im.resize((lw, max(1, round(im.height * lw / im.width))), Image.LANCZOS)
    a = im.getchannel("A").point(lambda v: int(v * cfg.logo.opacity))
    im.putalpha(a)
    p = out_dir / "logo.png"
    im.save(p)
    return p


def make_card(cfg, fmt, logo_path, out_dir):
    cc = cfg.closing_card
    W, H = fmt["w"], fmt["h"]
    s = cc[fmt["name"]]
    # dark background with a soft light in the middle
    base = Image.new("RGBA", (W, H), _hex(cc.background))
    glow = Image.new("L", (W, H), 0)
    r = int(min(W, H) * 0.55)
    ImageDraw.Draw(glow).ellipse((W // 2 - r, H // 2 - r, W // 2 + r, H // 2 + r), fill=48)
    glow = glow.filter(ImageFilter.GaussianBlur(r // 2))
    light = Image.new("RGBA", (W, H), (255, 255, 255, 0))
    light.putalpha(glow)
    base.alpha_composite(light)

    ts = Typesetter(_font(cfg, cc.font), s.size, cfg.captions.engine)
    y = H // 2
    if logo_path:
        lg = Image.open(logo_path).convert("RGBA")
        lw = s.logo_width
        lg = lg.resize((lw, max(1, round(lg.height * lw / lg.width))), Image.LANCZOS)
        total = lg.height + int(s.size * 0.5) + int(s.size * 1.6)
        top = H // 2 - total // 2
        base.alpha_composite(lg, (W // 2 - lg.width // 2, top))
        y = top + lg.height + int(s.size * 0.5) + int(s.size * 0.8)
    bottom = ts.draw_centered(base, cc.text, y, cc.text_color, int(W * 0.86))
    if cc.accent_color:
        bar_w, bar_h = int(s.size * 1.4), max(4, s.size // 14)
        d = ImageDraw.Draw(base)
        by = bottom + int(s.size * 0.45)
        d.rectangle((W // 2 - bar_w // 2, by, W // 2 + bar_w // 2, by + bar_h), fill=_hex(cc.accent_color))
        bottom = by + bar_h
    if cc.subtext:
        sub = Typesetter(_font(cfg, cc.font), int(s.size * 0.5), cfg.captions.engine)
        sub.draw_centered(base, cc.subtext, bottom + int(s.size * 0.75), "#BBBBBB", int(W * 0.8))
    p = out_dir / "closing_card.png"
    base.convert("RGB").save(p)
    return p


def _font(cfg, rel):
    from .config import resolve

    p = resolve(cfg, rel, must_exist=True)
    if not p:
        raise FileNotFoundError(f"font not found: {rel}")
    return p


def caption_pngs(cfg, fmt, captions, seg_start, out_dir: Path):
    """Render caption PNGs for one format. Returns {caption index: (png, x, y)}."""
    c = cfg.captions
    fc = c[fmt["name"]]
    ts = Typesetter(_font(cfg, c.font), fc.size, c.engine)
    out = {}
    for i, cp in enumerate(captions):
        img, lines = ts.caption(cp.text, c, fc.max_width)
        p = out_dir / f"cap{i:03d}.png"
        img.save(p)
        x = (fmt["w"] - img.width) // 2
        y = fmt["h"] - fc.bottom_margin - img.height
        out[i] = (p, x, y, lines, img.size)
    return out


# ------------------------------------------------------------------ whole format
def render_format(cfg, fmt, tl, scenes, captions, paths, work: Path, out_file: Path):
    W, H, fps = fmt["w"], fmt["h"], tl.fps
    d = work / fmt["tag"]
    (d / "captions").mkdir(parents=True, exist_ok=True)
    (d / "pieces").mkdir(parents=True, exist_ok=True)

    log.info(f"typesetting {len(captions)} captions")
    pngs = caption_pngs(cfg, fmt, captions, 0, d / "captions")
    logo = prepare_logo(cfg, fmt, paths["logo"], d)
    card = make_card(cfg, fmt, paths["logo"], d) if tl.has_card else None

    seq = cfg.motion.sequence
    tasks = []
    for k in range(tl.n_segments):
        s0, _ = tl.seg_range(k)
        if k < tl.n_scenes:
            caps = []
            for i, cp in enumerate(captions):
                if cp.scene == k:
                    p, x, y, _, _ = pngs[i]
                    caps.append((p, x, y, cp.start - s0, cp.end - s0, cp.fade_in, cp.fade_out))
            tasks.append((k, scenes[k].image, seq[k % len(seq)], caps, logo, False))
        else:
            tasks.append((k, card, "card", [], None, True))

    n_jobs = jobs(cfg)
    log.info(f"rendering {tl.n_segments} segments at {W}x{H} ({n_jobs} in parallel)")
    pieces = {}
    with ThreadPoolExecutor(n_jobs) as ex:
        futs = {ex.submit(render_segment, cfg, fmt, tl, k, img, mo, caps, lg, d / "pieces", card_): k
                for k, img, mo, caps, lg, card_ in tasks}
        for done, f in enumerate(as_completed(futs), 1):
            k = futs[f]
            pieces[k] = f.result()
            label = "closing card" if k >= tl.n_scenes else f"scene {k + 1:02d} ({seq[k % len(seq)]})"
            log.info(f"  [{done}/{len(futs)}] {label}  {tl.sec(tl.seg_range(k)[1] - tl.seg_range(k)[0]):.1f}s")

    trans = {}
    if tl.T:
        log.info(f"rendering {tl.n_segments - 1} transitions ({cfg.transitions.type})")
        with ThreadPoolExecutor(n_jobs) as ex:
            futs = {ex.submit(render_transition, cfg, tl, k, pieces[k]["tail"], pieces[k + 1]["head"],
                              d / "pieces"): k for k in range(tl.n_segments - 1)}
            for f in as_completed(futs):
                trans[futs[f]] = f.result()

    lst = d / "pieces" / "concat.txt"
    with open(lst, "w", encoding="utf-8") as f:
        for k in range(tl.n_segments):
            f.write(f"file '{pieces[k]['core'].name}'\n")
            if k in trans:
                f.write(f"file '{trans[k].name}'\n")
    log.info("joining pieces and adding the audio mix")
    out_file.parent.mkdir(parents=True, exist_ok=True)
    ffmpeg.run(["-f", "concat", "-safe", "0", "-i", lst, "-i", paths["mix"],
                "-map", "0:v:0", "-map", "1:a:0", "-c:v", "copy", "-c:a", "aac", "-b:a", cfg.output.audio_bitrate,
                "-ar", "48000", "-t", f"{tl.total / fps:.3f}", "-movflags", "+faststart", out_file],
               desc="final mux")
    return pngs
