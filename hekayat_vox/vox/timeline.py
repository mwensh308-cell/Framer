"""Frame-exact timeline: scene boundaries, transitions, and caption timing.

All times are integer frame numbers so the scene pieces, transitions and the audio line up
exactly. Scene k is fully visible from B[k] + T/2 to B[k+1] - T/2; the transition into
scene k+1 is centred on B[k+1], which sits in the pause between the two paragraphs.
"""
from dataclasses import dataclass, field

from .script import chunk_sentence, sentences


@dataclass
class Caption:
    scene: int
    text: str
    start: int          # global frame
    end: int            # global frame (exclusive)
    fade_in: bool = True
    fade_out: bool = True


@dataclass
class Timeline:
    fps: int
    T: int                          # transition length in frames (even)
    B: list                         # B[0]=0, B[k]=scene k start, B[n]=card start (or end), B[n+1]=end
    has_card: bool = True
    word_times: list = field(default_factory=list)

    @property
    def n_scenes(self):
        return len(self.B) - (2 if self.has_card else 1)

    @property
    def n_segments(self):
        return len(self.B) - 1

    @property
    def total(self):
        return self.B[-1]

    def seg_range(self, k):
        """Global [start, end) frames of segment k (scenes 0..n-1, card = n) incl. overlaps."""
        h = self.T // 2
        start = 0 if k == 0 else self.B[k] - h
        end = self.total if k == self.n_segments - 1 else self.B[k + 1] + h
        return start, end

    def sec(self, f):
        return f / self.fps


def build(scenes, word_times, voice_dur, cfg):
    fps = int(cfg.output.fps)
    if cfg.transitions.type == "cut":
        T = 0
    else:
        T = max(2, int(round(cfg.transitions.duration * fps)))
        T += T % 2
    h = T // 2
    f = lambda s: int(round(s * fps))

    B = [0]
    for sc in scenes[1:]:
        prev_end = word_times[sc.first_word - 1][1]
        cur_start = word_times[sc.first_word][0]
        mid = (prev_end + cur_start) / 2 if cur_start >= prev_end else cur_start
        B.append(f(mid))
    voice_end = f(voice_dur)
    B.append(max(voice_end, B[-1] + 1))
    card = f(cfg.closing_card.duration) if cfg.closing_card.duration > 0 else 0
    if card:
        B.append(B[-1] + h + card)

    # every segment needs room for its own transitions plus a little core
    min_len = T + max(6, fps // 3)
    for k in range(1, len(B)):
        if B[k] - B[k - 1] < min_len:
            B[k] = B[k - 1] + min_len
    return Timeline(fps=fps, T=T, B=B, has_card=bool(card), word_times=word_times)


def captions_for(tl: Timeline, scenes, cfg, fmt, cleaner):
    """Sentence-by-sentence captions with no overlaps and nothing during transitions."""
    c = cfg.captions
    max_chars = c[fmt].max_chars
    fps, h = tl.fps, tl.T // 2
    min_d = int(c.min_duration * fps)
    hold = int(c.hold_after_speech * fps)
    lead = int(0.06 * fps)
    out = []
    for sc in scenes:
        k = sc.index
        lo = tl.B[k] + (h if k > 0 else 0)
        hi = tl.B[k + 1] - (h if k + 1 < tl.n_segments else 0)
        pieces = []
        for a, b in sentences(sc.words):
            pieces += chunk_sentence(sc.words, a, b, max_chars, cleaner)
        items = []
        for a, b in pieces:
            text = cleaner(" ".join(sc.words[a:b]))
            if not text:
                continue
            ws = tl.word_times[sc.first_word + a][0]
            we = tl.word_times[sc.first_word + b - 1][1]
            items.append([text, int(round(ws * fps)) - lead, int(round(we * fps))])
        # starts: monotonic, inside the scene window
        prev = lo - min_d
        for it in items:
            it[1] = min(max(it[1], lo, prev + min_d), hi - 1)
            prev = it[1]
        for i, it in enumerate(items):
            if i + 1 < len(items):
                end = items[i + 1][1]
            else:
                end = min(hi, max(it[2] + hold, it[1] + min_d))
            end = min(max(end, it[1] + 1), hi)
            if end <= it[1]:
                continue
            out.append(Caption(scene=k, text=it[0], start=it[1], end=end))
    # safety: never overlap, drop empty
    clean = []
    for cp in out:
        if clean and cp.start < clean[-1].end:
            clean[-1].end = cp.start
            if clean[-1].end <= clean[-1].start:
                clean.pop()
        clean.append(cp)
    out = [cp for cp in clean if cp.end > cp.start]
    # fades only where a caption is not directly followed / preceded by another
    for i, cp in enumerate(out):
        cp.fade_in = not (i > 0 and out[i - 1].end >= cp.start)
        cp.fade_out = not (i + 1 < len(out) and out[i + 1].start <= cp.end)
    return out
