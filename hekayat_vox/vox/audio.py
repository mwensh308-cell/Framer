"""Narration on top, music under it (-22 dB) ducked by the voice, whooshes on transitions."""
from . import ffmpeg, log

FMT = "aformat=sample_fmts=fltp:sample_rates=48000:channel_layouts=stereo"


def mix(cfg, tl, voice, music, whoosh, out_wav):
    a = cfg.audio
    total = tl.total / tl.fps
    inputs = ["-i", voice]
    fc = [f"[0:a]{FMT},volume={a.voice_db}dB,apad=whole_dur={total:.3f}[vo]"]
    layers = []
    idx = 1

    if music:
        inputs += ["-stream_loop", "-1", "-i", music]
        fc.append(f"[{idx}:a]{FMT},atrim=0:{total:.3f},asetpts=PTS-STARTPTS,volume={a.music_db}dB,"
                  f"afade=t=in:st=0:d={a.music_fade_in}[mu0]")
        if a.ducking:
            fc.append("[vo]asplit=2[vo][sc]")
            fc.append(f"[mu0][sc]sidechaincompress=threshold={a.duck_threshold}:ratio={a.duck_ratio}:"
                      f"attack={a.duck_attack}:release={a.duck_release}:makeup=1[mu]")
            layers.append("[mu]")
        else:
            layers.append("[mu0]")
        idx += 1
        log.info(f"music at {a.music_db} dB" + (" with ducking under the voice" if a.ducking else ""))

    if whoosh and tl.T:
        wd = ffmpeg.duration(whoosh)
        times = [max(0.0, tl.B[k] / tl.fps - wd / 2 + cfg.transitions.whoosh_offset)
                 for k in range(1, tl.n_segments)]
        inputs += ["-i", whoosh]
        n = len(times)
        fc.append(f"[{idx}:a]{FMT},volume={cfg.transitions.whoosh_db}dB,asplit={n}" +
                  "".join(f"[w{i}]" for i in range(n)))
        for i, t in enumerate(times):
            fc.append(f"[w{i}]adelay=delays={int(t * 1000)}:all=1[wd{i}]")
            layers.append(f"[wd{i}]")
        idx += 1
        log.info(f"{n} whoosh sounds on the transitions")

    chain = (f"[vo]{''.join(layers)}amix=inputs={1 + len(layers)}:normalize=0:duration=first:dropout_transition=0,"
             f"atrim=0:{total:.3f},afade=t=out:st={max(0, total - a.fade_out):.3f}:d={a.fade_out}")
    if a.loudnorm:
        chain += f",loudnorm=I={a.target_lufs}:TP=-1.5:LRA=11,aresample=48000"
    fc.append(chain + "[out]")
    ffmpeg.run(inputs + ["-filter_complex", ";".join(fc), "-map", "[out]", "-c:a", "pcm_s16le",
                         "-ar", "48000", "-t", f"{total:.3f}", out_wav], desc="audio mix")
    return out_wav
