"""Build site/book.json from book.md.

The free part (the introduction and chapter one) is shipped in full.
Every other section ships only its title, sub-headings, a short teaser
and its reading time, so the paid text never reaches the website.
"""
import json
import re
from pathlib import Path

ROOT = Path(__file__).parent
FREE = 2  # number of "## " sections shipped in full
WPM = 160  # Arabic reading speed, words per minute

src = (ROOT / "book.md").read_text(encoding="utf-8")
head, *parts = re.split(r"^## ", src, flags=re.M)

title = re.search(r"^# (.+)$", head, re.M).group(1).strip()
subtitle = re.search(r"^\*\*(.+)\*\*$", head, re.M).group(1).strip()
note = re.search(r"^> (.+)$", head, re.M).group(1).strip()

ids = ["intro", "ch1", "ch2", "ch3", "ch4", "ch5", "outro", "extras"]
sections = []
for i, part in enumerate(parts):
    name, _, body = part.partition("\n")
    words = len(re.findall(r"\S+", body))
    subs = [s.strip() for s in re.findall(r"^### (.+)$", body, re.M)]
    paras = [p.strip() for p in body.split("\n\n")]
    teaser = next((p for p in paras if p and not p.startswith(("#", ">", "|", "-", "1.", "**"))), "")
    sec = {
        "id": ids[i],
        "title": name.strip(),
        "subs": subs,
        "minutes": max(1, round(words / WPM)),
        "free": i < FREE,
        "teaser": teaser.replace("**", ""),
    }
    if sec["free"]:
        sec["md"] = body.strip()
    sections.append(sec)

lines = src.split("\n")


def under(word):
    """Lines of the "### " section whose heading contains word."""
    start = next(i for i, l in enumerate(lines) if l.startswith("### ") and word in l)
    end = next((j for j in range(start + 1, len(lines)) if lines[j].startswith(("## ", "### "))), len(lines))
    return lines[start + 1:end]


numbered = re.compile(r"^\d+\. ")
rules = 0
for i, line in enumerate(lines):
    # a bold line that announces rules, followed by a numbered list
    if re.fullmatch(r"\*\*[^*]*قواعد[^*]*\*\*", line.strip()):
        j = i + 1
        while j < len(lines) and not lines[j].strip():
            j += 1
        while j < len(lines) and numbered.match(lines[j]):
            rules += 1
            j += 1

pdf = ROOT / "machiavelli-trend-book.pdf"
stats = {
    "chapters": sum(1 for s in sections if s["id"].startswith("ch")),
    "minutes": sum(s["minutes"] for s in sections),
    "words": len(re.findall(r"\S+", src)),
    "rules": rules,
    "signs": sum(1 for l in under("علامات") if l.startswith("- ")),
    "quotes": sum(1 for l in under("عبارات") if l.startswith("- ")),
    "dates": sum(1 for l in under("خط زمني") if re.match(r"^\| *\d{4}", l)),
    "questions": sum(1 for l in under("أسئلة") if numbered.match(l)),
}
if pdf.exists():
    stats["pages"] = len(re.findall(rb"/Type\s*/Page[^s]", pdf.read_bytes()))

out = {"title": title, "subtitle": subtitle, "note": note, "stats": stats, "sections": sections}
(ROOT / "site" / "book.json").write_text(
    json.dumps(out, ensure_ascii=False, indent=1), encoding="utf-8"
)
total = sum(s["minutes"] for s in sections)
print(f"{len(sections)} sections, {total} min total, free: {[s['id'] for s in sections if s['free']]}")
print("stats:", stats)
