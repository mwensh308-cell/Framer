#!/usr/bin/env python3
"""Build chapters.json, script.txt and script.md (recording sheet) from chapters_src.py.
    python3 episodes/rasputin/make_script.py"""
import json, sys
from pathlib import Path
EP = Path(__file__).resolve().parent
sys.path.insert(0, str(EP))
from chapters_src import TITLE, CH

json.dump({k: t for k, _, _, t in CH}, open(EP / 'chapters.json', 'w'), ensure_ascii=False, indent=1)
(EP / 'script.txt').write_text('\n'.join(t for *_, t in CH) + '\n')

md = [f'# {TITLE} — سكريبت جاهز للتسجيل (حوالي 21 دقيقة)', '',
      '## قبل ما تسجّل',
      '- ملف واحد للحلقة كلها زي المرة اللي فاتت، أو ملف لكل فصل بالأسامي اللي جنب كل فصل.',
      '- اسكت ثانية بين كل فقرة والتانية. ولو غلطت: اسكت ثانيتين وعيد الجملة من أولها.',
      '- الكلام اللي بين `[ ]` إرشاد ليك، متقراهوش.',
      '- الأسامي الروسي زي ما بتتنطق:',
      '  - جريجوري راسبوتين، بوكروفسكويه، نهر تورا، فيرخوتوريه',
      '  - نيقولا التاني، ألكسندرا، أليكسي، أولجا، تاتيانا، ماريا، أناستاسيا',
      '  - سپاوا (سْپا-وا)، إيليودور، ستوليبين، خيونيا جوسيفا',
      '  - فيليكس يوسوبوف، إيرينا، ديمتري، بوريشكيفيتش، نهر مويكا، كوسوروتوف، إيكاترينبرج',
      '- النبرة: الخطّاف وفصل «الليلة» بصوت واطي ومشدود. فصل «الحقيقة» أهدى، كأنك بتفتح ملف.',
      '- فين تحط الملف: `./input/rasputin/`.', '', '---', '']
for i, (k, name, dur, t) in enumerate(CH):
    md += [f'### الفصل {i}: {name} — `{k}` ({dur})', '']
    md += [f'> {line}' for line in t.split('\n')] + ['']
(EP / 'script.md').write_text('\n'.join(md))
print('words', sum(len(t.split()) for *_, t in CH))
