"""Read the script, split scenes / sentences, and clean caption punctuation."""
import re
from dataclasses import dataclass, field
from pathlib import Path

IMAGE_EXT = {".jpg", ".jpeg", ".png", ".webp", ".bmp"}
SENTENCE_END = (".", "!", "?", "؟", "…", "۔")
SOFT_BREAK = ("،", ",", "؛", ";", ":")
CLOSERS = "\"'»”’)]}"


@dataclass
class Scene:
    index: int                  # 0-based
    text: str
    image: Path
    first_word: int             # global index of the first word
    words: list = field(default_factory=list)   # raw words of this scene

    @property
    def last_word(self):
        return self.first_word + len(self.words) - 1


def read_script(path: Path) -> list[str]:
    raw = path.read_text(encoding="utf-8-sig").replace("\r\n", "\n").replace("\r", "\n")
    blocks = [b.strip() for b in re.split(r"\n\s*\n", raw) if b.strip()]
    if len(blocks) == 1 and "\n" in blocks[0]:
        # no blank lines: treat every non-empty line as a scene
        blocks = [l.strip() for l in blocks[0].split("\n") if l.strip()]
    return [re.sub(r"\s+", " ", b) for b in blocks]


def _scene_number(p: Path):
    nums = re.findall(r"\d+", p.stem)
    return (int(nums[-1]) if nums else 10**9, p.name.lower())


def find_images(folder: Path) -> list[Path]:
    if not folder.is_dir():
        return []
    imgs = [p for p in folder.iterdir() if p.suffix.lower() in IMAGE_EXT and not p.name.startswith(".")]
    return sorted(imgs, key=_scene_number)


def build_scenes(paragraphs: list[str], images: list[Path]) -> list[Scene]:
    scenes, w = [], 0
    for i, text in enumerate(paragraphs):
        words = text.split(" ")
        scenes.append(Scene(index=i, text=text, image=images[i], first_word=w, words=words))
        w += len(words)
    return scenes


# ---------------------------------------------------------------- sentences
def _ends_with(word: str, chars) -> bool:
    return word.rstrip(CLOSERS).endswith(chars)


def sentences(words: list[str]) -> list[tuple[int, int]]:
    """Split a scene into sentences: list of (start, end_exclusive) word indexes."""
    out, start = [], 0
    for i, w in enumerate(words):
        if _ends_with(w, SENTENCE_END):
            out.append((start, i + 1))
            start = i + 1
    if start < len(words):
        out.append((start, len(words)))
    return out


def chunk_sentence(words: list[str], a: int, b: int, max_chars: int, cleaner) -> list[tuple[int, int]]:
    """Split words[a:b] into caption-sized pieces, preferring commas, then the middle."""
    text = cleaner(" ".join(words[a:b]))
    if len(text) <= max_chars or b - a <= 1:
        return [(a, b)]
    total = len(" ".join(words[a:b]))
    best, best_score = None, None
    pos = 0
    for i in range(a, b - 1):
        pos += len(words[i]) + 1
        balance = abs(pos / total - 0.5)          # 0 = perfect middle
        score = balance - (0.22 if _ends_with(words[i], SOFT_BREAK) else 0.0)
        if best_score is None or score < best_score:
            best, best_score = i + 1, score
    return (chunk_sentence(words, a, best, max_chars, cleaner)
            + chunk_sentence(words, best, b, max_chars, cleaner))


# ---------------------------------------------------------------- caption text
def make_cleaner(strip_exclamation=False):
    def clean(t: str) -> str:
        t = t.replace("?", "؟").replace(",", "،").replace(";", "،").replace("؛", "،")
        t = re.sub(r"(?<!\d)\s*:\s*|\s*:\s*(?!\d)", "، ", t)        # ":" -> "،" (clock times like 10:30 stay)
        t = re.sub(r"!{2,}", "!", t)                                # "!!" -> "!"
        if strip_exclamation:
            t = t.replace("!", "")
        t = re.sub(r"(?<=\d)\.(?=\d)", "٫", t)                      # 3.5 -> ٣٫٥ style decimal mark
        t = t.replace("…", " ").replace("۔", " ").replace(".", " ")  # no full stops in captions
        t = re.sub(r"\s+([،!؟])", r"\1", t)                         # no space before punctuation
        t = re.sub(r"([،!؟])\1+", r"\1", t)
        t = re.sub(r"،\s*([!؟])", r"\1", t)
        t = re.sub(r"([؟!])\s*،", r"\1", t)
        t = re.sub(r"\s{2,}", " ", t).strip()
        t = t.strip("، ")
        return t
    return clean
