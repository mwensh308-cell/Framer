#!/usr/bin/env python3
"""Download ONE video with yt-dlp, but only if it is on the allowed list. Everything else is refused.

    python3 scripts/fetch_url.py "<url>" --why "<one line: why this is allowed>" [--section "*00:01:20-00:02:05"]

Allowed, and only these:
  1. Uploads from my own channel: the channel IDs in scripts/my_channels.txt.
  2. YouTube videos whose licence is explicitly Creative Commons: the info json `license` field, or a
     Creative Commons statement in the description. The evidence is saved next to the file.
  3. Items on archive.org (the TV News Archive is refused: those are TV clips).

Refused: any other YouTube video, and any film, series, TV clip, sports footage or reupload, even with a CC label.
Downloading those breaks YouTube's terms and risks a copyright strike, and a strike can end the channel.

Each download keeps <id>.info.json beside the video as the licence evidence, and appends one row to licences.csv.
Refusals print the reason in Arabic and exit with code 2.
"""
import argparse
import csv
import datetime as dt
import hashlib
import json
import re
import shutil
import subprocess
import sys
import urllib.parse
import urllib.request
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
LEDGER = ROOT / 'licences.csv'
MY_CHANNELS = ROOT / 'scripts' / 'my_channels.txt'
OUT_TMPL = 'assets/video/%(extractor)s/%(id)s.%(ext)s'
FORMAT = 'bv*[height<=1080]+ba/b'
UA = 'fetch-url/1.0 (licence-checked downloader; python-urllib)'
# Same columns as scripts/commons.py writes, so the ledger stays one table.
COLS = ['file', 'title', 'descriptionurl', 'url', 'author', 'licence', 'licence_url', 'date', 'width', 'height',
        'query', 'pageid', 'sha1', 'credit_ar', 'rendition', 'downloaded_at']

YT_HOSTS = {'youtube.com', 'www.youtube.com', 'm.youtube.com', 'music.youtube.com', 'youtu.be',
            'youtube-nocookie.com', 'www.youtube-nocookie.com'}
IA_HOSTS = {'archive.org', 'www.archive.org'}

# Words that mark a film, series, TV clip, sports footage or a reupload. Checked on every video that is not from
# my own channel, in the title, description, tags and categories. A CC label does not override them: people put
# CC on reuploads they have no right to licence.
FORBIDDEN = [
    (r'\b(full movie|movie|film|trailer|teaser|official clip)\b|فيلم|افلام|أفلام|السينما', 'فيلم أو مقطع من فيلم'),
    (r'\b(episode|season|series|ep\.?\s*\d+|s\d+e\d+)\b|حلقة|الحلقة|مسلسل|الموسم', 'حلقة من مسلسل'),
    (r'\b(tv show|talk show|broadcast|live on air|mbc|cbc|dmc)\b|برنامج|توك شو|صدى البلد',
     'مقطع من برنامج تلفزيوني'),
    (r'\b(highlights|full match|goals?|match|league|cup|fifa|uefa|nba)\b|مباراة|ماتش|ملخص|أهداف|اهداف|الدوري|كأس',
     'لقطات رياضية'),
    (r'\b(re-?upload(ed)?|no copyright infringement|fair use|all rights reserved|credits? to|not my video|'
     r'i do not own)\b|إعادة رفع|اعادة رفع|جميع الحقوق|الحقوق محفوظة|لا أملك', 'إعادة رفع لمحتوى شخص آخر'),
]
CC_DESC = re.compile(r'creative\s*commons|creativecommons\.org/(licenses|publicdomain)|\bcc[\s-]?(by|0)\b', re.I)
SPORTS_CATEGORIES = {'Sports'}


class Refused(Exception):
    pass


def refuse(ar, en=''):
    raise Refused(f'{ar}\n   ({en})' if en else ar)


# ------------------------------------------------------------------------------- helpers
def run(cmd, **kw):
    return subprocess.run(cmd, text=True, capture_output=True, **kw)


def ytdlp_base():
    exe = shutil.which('yt-dlp')
    if not exe:
        sys.exit('yt-dlp is not on PATH. Install it with: python3 -m pip install --user -U yt-dlp')
    cmd = [exe]
    if shutil.which('deno') is None and shutil.which('node'):   # YouTube needs a JS runtime; deno is the default
        cmd += ['--js-runtimes', 'node']
    return cmd


def my_channels():
    if not MY_CHANNELS.exists():
        return set()
    return {ln.split('#')[0].strip() for ln in MY_CHANNELS.read_text(encoding='utf-8').splitlines()} - {''}


def host_of(url):
    h = (urllib.parse.urlsplit(url).hostname or '').lower()
    return h


def youtube_video_url(url):
    """Only single-video URLs. Channels, playlists and searches are refused (--no-playlist alone is not enough)."""
    u = urllib.parse.urlsplit(url)
    q = urllib.parse.parse_qs(u.query)
    if u.hostname and u.hostname.endswith('youtu.be') and len(u.path.strip('/')) == 11:
        return True
    if u.path == '/watch' and q.get('v'):
        return True
    return bool(re.match(r'^/(shorts|live|embed)/[\w-]{11}', u.path))


def forbidden_reason(info):
    text = ' '.join([info.get('title') or '', info.get('description') or '', ' '.join(info.get('tags') or [])])
    for pat, why in FORBIDDEN:
        m = re.search(pat, text, re.I)
        if m:
            return why, m.group(0)
    cats = set(info.get('categories') or [])
    if cats & SPORTS_CATEGORIES:
        return 'لقطات رياضية', 'category: Sports'
    return None


def ia_metadata(identifier):
    req = urllib.request.Request(f'https://archive.org/metadata/{urllib.parse.quote(identifier)}',
                                 headers={'User-Agent': UA})
    with urllib.request.urlopen(req, timeout=30) as r:
        return json.load(r).get('metadata') or {}


def strip_email(s):
    return re.sub(r'\S+@\S+', '', s or '').strip(' ,;') if s else ''


# ------------------------------------------------------------------------------- the gate
def check(url, info):
    """-> (kind, licence, licence_url, author, evidence) or raises Refused."""
    h = host_of(url)
    ext = (info.get('extractor') or '').lower()

    if h in YT_HOSTS:
        if ext != 'youtube':
            refuse('الرابط ده مش فيديو يوتيوب واحد.', f'extractor {ext}')
        cid, handle = info.get('channel_id') or '', info.get('uploader_id') or ''
        author = info.get('channel') or info.get('uploader') or ''
        mine = my_channels()
        if cid and cid in mine or handle and handle in mine:
            return ('own', 'My own channel (all rights mine)', info.get('channel_url') or '', author,
                    f'channel_id {cid} ({handle}) is listed in scripts/my_channels.txt')
        # not mine: CC only, and never a film/series/TV/sports/reupload
        lic = info.get('license') or ''
        if re.search(r'creative commons', lic, re.I):
            evidence = f'info.json license = "{lic}"'
            licence = 'CC BY 3.0 (YouTube Creative Commons)' if 'Attribution' in lic else lic
            lic_url = 'https://creativecommons.org/licenses/by/3.0/legalcode'
        else:
            m = CC_DESC.search(info.get('description') or '')
            if not m:
                refuse('مرفوض: الفيديو ده مش من قناتك، ومفيش أي دليل إنه بترخيص المشاع الإبداعي (Creative Commons). '
                       'تنزيله مخالف لشروط يوتيوب وممكن يجيب لقناتك إنذار حقوق ملكية (Copyright Strike)، '
                       'والإنذارات ممكن تقفل القناة.',
                       f'not own channel; license field = "{lic or "Standard YouTube License"}", no CC in description')
            d = info['description']
            snippet = d[max(0, m.start() - 120): m.end() + 160].replace('\n', ' ')
            evidence = f'description mentions Creative Commons: "...{snippet}..."'
            licence = 'Creative Commons (per description; check version)'
            urlm = re.search(r'https?://creativecommons\.org/\S+', d)
            lic_url = urlm.group(0).rstrip(').,') if urlm else ''
        bad = forbidden_reason(info)
        if bad:
            refuse(f'مرفوض: الفيديو ده شكله {bad[0]}، حتى لو مكتوب عليه Creative Commons. '
                   'الناس بتحط الترخيص ده على محتوى مش ملكهم، والتنزيل ممكن يجيب إنذار حقوق ملكية للقناة.',
                   f'matched "{bad[1]}"')
        return 'cc', licence, lic_url, author, evidence

    if h in IA_HOSTS:
        if ext != 'archive.org':
            refuse('الرابط ده مش عنصر على archive.org يقدر yt-dlp ينزله.', f'extractor {ext}')
        meta = ia_metadata(info.get('id') or '')
        coll = meta.get('collection') or []
        coll = [coll] if isinstance(coll, str) else coll
        if 'tvarchive' in coll or 'tvnews' in coll or 'TV-' in ''.join(coll):
            refuse('مرفوض: ده مقطع من أرشيف الأخبار التلفزيونية على archive.org، يعني تسجيل تلفزيوني مش متاح للاستخدام.',
                   f'collection {coll}')
        ident = info.get('id') or ''
        if re.match(r'(youtube|yt|tiktok|facebook|instagram)[-_]', ident, re.I) or 'youtube' in ' '.join(coll).lower():
            refuse('مرفوض: العنصر ده نسخة مرفوعة من يوتيوب أو منصة تانية على archive.org، يعني إعادة رفع.',
                   f'identifier {ident}, collection {coll}')
        lic_url = meta.get('licenseurl') or info.get('license') or ''
        licence = ia_licence_name(lic_url) or 'archive.org item, no licence stated (check the item page)'
        author = strip_email(meta.get('creator') if isinstance(meta.get('creator'), str)
                             else ', '.join(meta.get('creator') or [])) or strip_email(info.get('uploader'))
        return 'archive', licence, lic_url, author, f'archive.org collection {coll}, licenseurl "{lic_url}"'

    refuse('مرفوض: الموقع ده مش في القائمة المسموحة. المسموح بس: فيديوهات قناتك، فيديوهات يوتيوب بترخيص '
           'Creative Commons، وعناصر archive.org.', f'host {h or "?"}')


def ia_licence_name(u):
    u = (u or '').lower()
    if not u:
        return ''
    if 'publicdomain/zero' in u:
        return 'CC0'
    if 'publicdomain' in u:
        return 'Public domain'
    m = re.search(r'licenses/([a-z-]+)/([\d.]+)', u)
    return f'CC {m.group(1).upper()} {m.group(2)}' if m else u


# ------------------------------------------------------------------------------- section / ffmpeg
def parse_section(s):
    m = re.fullmatch(r'\*?(\d+(?::\d+){0,2}(?:\.\d+)?)-(\d+(?::\d+){0,2}(?:\.\d+)?)', s.strip())
    if not m:
        sys.exit(f'--section must look like "*00:01:20-00:02:05", got {s!r}')

    def secs(t):
        v = 0.0
        for part in t.split(':'):
            v = v * 60 + float(part)
        return v
    a, b = secs(m.group(1)), secs(m.group(2))
    if b <= a:
        sys.exit('--section end must be after its start')
    return a, b


def probe(path):
    r = run(['ffprobe', '-v', 'error', '-show_entries', 'format=duration:stream=codec_type,codec_name,width,height',
             '-of', 'json', str(path)])
    if r.returncode:
        raise RuntimeError(f'ffprobe failed on {path}: {r.stderr.strip()}')
    return json.loads(r.stdout)


def trim(src, a, b):
    dst = src.with_name(f'{src.stem}_{int(a)}-{int(b)}.mp4')
    if dst.exists():
        sys.exit(f'{dst.relative_to(ROOT)} already exists; not overwriting.')
    r = run(['ffmpeg', '-hide_banner', '-loglevel', 'error', '-n', '-ss', f'{a:.3f}', '-i', str(src),
             '-t', f'{b - a:.3f}', '-map', '0:v:0', '-map', '0:a:0?', '-c:v', 'libx264', '-preset', 'medium',
             '-crf', '18', '-pix_fmt', 'yuv420p', '-c:a', 'aac', '-b:a', '192k', '-movflags', '+faststart', str(dst)])
    if r.returncode:
        raise RuntimeError(f'ffmpeg trim failed: {r.stderr.strip()}')
    p = probe(dst)
    dur = float(p['format']['duration'])
    kinds = {s['codec_type'] for s in p['streams']}
    if abs(dur - (b - a)) > 0.25 or 'video' not in kinds:
        raise RuntimeError(f'trim check failed: {dur:.2f}s (wanted {b - a:.2f}s), streams {kinds}')
    print(f'  ffprobe: {dst.name}  {dur:.2f}s  ' + ', '.join(f"{s['codec_type']}:{s['codec_name']}" for s in p['streams']))
    return dst


def sha1(p):
    h = hashlib.sha1()
    with open(p, 'rb') as f:
        for c in iter(lambda: f.read(1 << 20), b''):
            h.update(c)
    return h.hexdigest()


# ------------------------------------------------------------------------------- main
def main():
    ap = argparse.ArgumentParser(description='Licence-checked yt-dlp download. See the module docstring.')
    ap.add_argument('url')
    ap.add_argument('--why', required=True, help='one line: why this download is allowed')
    ap.add_argument('--section', help='keep only this segment, e.g. "*00:01:20-00:02:05"')
    ap.add_argument('--check-only', action='store_true', help='run the licence gate, download nothing')
    a = ap.parse_args()
    if len(a.why.strip()) < 8:
        sys.exit('--why needs a real reason (one line).')
    section = parse_section(a.section) if a.section else None

    url = a.url.strip()
    h = host_of(url)
    try:
        if h not in YT_HOSTS | IA_HOSTS:
            check(url, {})
        if h in YT_HOSTS and not youtube_video_url(url):
            refuse('مرفوض: ابعت رابط فيديو واحد بس، مش قناة أو قائمة تشغيل أو بحث.', 'not a single-video URL')
        print(f'checking {url}', flush=True)
        r = run(ytdlp_base() + ['-J', '--no-playlist', url], cwd=ROOT)
        if r.returncode:
            sys.exit(f'yt-dlp could not read the page:\n{r.stderr.strip()[-800:]}')
        info = json.loads(r.stdout)
        kind, licence, lic_url, author, evidence = check(url, info)
    except Refused as e:
        print(f'\n⛔ {e}\n', file=sys.stderr)
        sys.exit(2)

    print(f'  allowed ({kind}): {evidence}')
    print(f'  licence: {licence}   author: {author}')
    if a.check_only:
        return

    cmd = ytdlp_base() + ['-f', FORMAT, '--write-info-json', '--no-playlist', '--no-overwrites',
                          '-o', OUT_TMPL, '--print', 'after_move:filepath', url]
    print('  $ ' + ' '.join(f'"{c}"' if ' ' in c or '*' in c else c for c in cmd), flush=True)
    r = run(cmd, cwd=ROOT)
    if r.returncode:
        sys.exit(f'yt-dlp download failed:\n{r.stderr.strip()[-1500:]}')
    lines = [ln for ln in r.stdout.splitlines() if ln.strip()]
    if not lines:                                   # --no-overwrites: already downloaded, nothing moved
        sys.exit('yt-dlp downloaded nothing: the file is probably already in assets/video. Not adding a ledger row.')
    path = Path(lines[-1])
    path = path if path.is_absolute() else ROOT / path
    info_json = path.with_suffix('.info.json')
    if not info_json.exists():
        sys.exit(f'{info_json} is missing: no licence evidence, stopping.')
    ev = path.with_suffix('.licence.txt')            # human-readable evidence, kept with the info json
    if not ev.exists():
        ev.write_text(f'url: {url}\nwhy: {a.why}\nlicence: {licence}\nlicence_url: {lic_url}\n'
                      f'evidence: {evidence}\nchecked: {dt.datetime.now().isoformat(timespec="seconds")}\n',
                      encoding='utf-8')

    final, rendition = path, f'full ({FORMAT})'
    if section:
        final = trim(path, *section)
        path.unlink()                               # keep only the segment; the info json stays
        rendition = f'section {a.section}'
    p = probe(final)
    v = next((s for s in p['streams'] if s['codec_type'] == 'video'), {})

    platform = {'own': 'قناتي على يوتيوب', 'cc': 'يوتيوب', 'archive': 'أرشيف الإنترنت'}[kind]
    lic_ar = {'Public domain': 'ملكية عامة', 'CC0': 'CC0 (ملكية عامة)'}.get(licence, licence)
    row = dict(file=str(final.relative_to(ROOT)), title=info.get('title', ''),
               descriptionurl=info.get('webpage_url') or url, url=url, author=author, licence=licence,
               licence_url=lic_url, date=info.get('upload_date', ''), width=v.get('width', ''),
               height=v.get('height', ''), query=f'why: {a.why}', pageid=info.get('id', ''), sha1=sha1(final),
               credit_ar=f'الفيديو: {author or "مؤلف مجهول"} — {lic_ar} — {platform}', rendition=rendition,
               downloaded_at=dt.datetime.now().isoformat(timespec='seconds'))
    new = not LEDGER.exists()
    with LEDGER.open('a', newline='', encoding='utf-8') as f:
        w = csv.DictWriter(f, fieldnames=COLS)
        if new:
            w.writeheader()
        w.writerow(row)
    print(f'\nsaved   {row["file"]}  ({row["width"]}x{row["height"]}, {float(p["format"]["duration"]):.1f}s)')
    print(f'evidence {info_json.relative_to(ROOT)}, {ev.relative_to(ROOT)}')
    print(f'ledger  licences.csv +1 row: {licence} — {author}')


if __name__ == '__main__':
    main()
