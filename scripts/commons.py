#!/usr/bin/env python3
"""Pull historical photos and maps from Wikimedia Commons, with licences and Arabic credit lines.

    python scripts/commons.py "Cairo 1900" "Egypt 1920s" "King Farouk" "Suez Canal history"
    python scripts/commons.py "Suez Canal map" --allow tif,svg      # also accept these formats
    python scripts/commons.py "King Farouk" --thumb                 # download the 1600 px rendition, not the original
    python scripts/commons.py "Cairo 1900" --dry-run                # report only, download nothing
    python scripts/commons.py "Cairo 1900" --only 123,456           # keep only these page ids (from a dry run)

For each query: one search (gsrlimit 50) with imageinfo url|size|extmetadata (+sha1 to catch re-uploads).
Accepted licences: Public domain, CC0, CC BY (any version), CC BY-SA (any version). Everything else is rejected
(fair use, non-free, NC/ND, GFDL-only, "Attribution", empty licence) and listed with the reason.
Files under 1200 px on the long side are skipped, and so are svg / pdf / djvu / tif unless --allow names them.

Accepted files go to assets/photo/commons/<slug>-<pageid>.<ext>. An existing file is never overwritten: the
file is skipped and the script says which file it duplicates, either the same name or identical content (sha1).
Each newly downloaded file is appended to licences.csv with an Arabic credit line:
    الصورة: <author> — <licence> — ويكيميديا كومنز
Standard library only.
"""
import argparse
import csv
import hashlib
import html
import json
import re
import sys
import time
import unicodedata
import urllib.error
import urllib.parse
import urllib.request
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
DEST = ROOT / 'assets' / 'photo' / 'commons'
LEDGER = ROOT / 'licences.csv'
API = 'https://commons.wikimedia.org/w/api.php'
UA = 'commons-fetch/1.0 (historical photo research CLI; python-urllib)'
MIN_LONG = 1200
SKIP_EXT = {'svg', 'pdf', 'djvu', 'tif', 'tiff'}
COLS = ['file', 'title', 'descriptionurl', 'url', 'author', 'licence', 'licence_url', 'date', 'width', 'height',
        'query', 'pageid', 'sha1', 'credit_ar', 'rendition', 'downloaded_at']
_last = [0.0]
ORIGINALS_BLOCKED = [False]


class RateLimited(Exception):
    pass


# --------------------------------------------------------------------------------- http
def fetch(url, binary=False):
    """GET with a 1 s gap between requests, a User-Agent, and one retry on 429."""
    for attempt in (1, 2):
        wait = 1.0 - (time.time() - _last[0])
        if wait > 0:
            time.sleep(wait)
        _last[0] = time.time()
        try:
            req = urllib.request.Request(url, headers={'User-Agent': UA})
            with urllib.request.urlopen(req, timeout=120) as r:
                data = r.read()
            return data if binary else json.loads(data.decode('utf-8'))
        except urllib.error.HTTPError as e:
            if e.code == 429:
                ra = e.headers.get('Retry-After', '')
                if attempt == 2 or (ra.isdigit() and int(ra) > 60):
                    raise RateLimited(f'429, Retry-After {ra or "?"}s') from e
                delay = int(ra) if ra.isdigit() else 15
                print(f'  429 from {urllib.parse.urlparse(url).hostname}, retrying once in {delay}s', file=sys.stderr)
                time.sleep(delay)
                continue
            raise


# ----------------------------------------------------------------------------- metadata
def clean_html(s):
    s = s or ''
    # Commons often repeats the author in a hidden span ("Unknown author<span style="display: none;">Unknown author</span>")
    s = re.sub(r'<(\w+)[^>]*display:\s*none[^>]*>.*?</\1>', '', s, flags=re.S | re.I)
    s = re.sub(r'<br\s*/?>', ', ', s, flags=re.I)
    s = html.unescape(re.sub(r'<[^>]+>', '', s))
    return re.sub(r'\s+', ' ', s).strip(' ,;')


def author_of(em):
    """Artist (HTML stripped), cleaned of derivative-file prefixes; falls back to Credit when Artist is empty."""
    val = lambda k: (em.get(k) or {}).get('value', '')          # noqa: E731
    a = clean_html(val('Artist'))
    # derivative files: "Original name.jpg: National Photo Company (Restoration by X)" -> drop the file-name prefix
    a = re.sub(r'^[^:]{1,200}\.(jpe?g|png|tiff?|gif|webp)\s*:\s*', '', a, flags=re.I)
    if not a:
        c = clean_html(val('Credit'))
        if c and not re.fullmatch(r'(own work|unknown source|\S+\.(jpe?g|png|tiff?))', c, re.I):
            a = c
    a = re.sub(r'\s*\((talk|discussion|contribs)\)', '', a, flags=re.I)
    return a[:200]


def classify_licence(short, code, nonfree):
    """-> (accepted_name, None) or (None, reason)."""
    short, code = (short or '').strip(), (code or '').strip().lower()
    if str(nonfree).lower() in ('true', '1'):
        return None, 'non-free (NonFree flag)'
    if not short and not code:
        return None, 'empty licence field'
    s = short.lower()
    if re.search(r'fair use|non-free|nonfree', s):
        return None, f'non-free: {short}'
    if re.search(r'\bnc\b|-nc|\bnd\b|-nd', s + ' ' + code):
        return None, f'NC/ND licence: {short or code}'
    if s.startswith('public domain') or code == 'pd':
        return 'Public domain', None
    if s.startswith('cc0') or code == 'cc0':
        return 'CC0', None
    m = re.match(r'cc by(-sa)?(\s+[\d.]+.*)?$', s)
    if m:
        return short, None                                # keep the exact version / port, e.g. "CC BY-SA 3.0 de"
    m = re.match(r'cc-by(-sa)?-[\d.]+', code)
    if m:
        return short or code.upper(), None
    return None, f'licence not on the list: {short or code}'


def slugify(title):
    t = unicodedata.normalize('NFKD', title).encode('ascii', 'ignore').decode()
    t = re.sub(r'[^a-z0-9]+', '-', t.lower()).strip('-')
    return (t[:60].rstrip('-')) or 'file'


def credit_ar(author, licence):
    a = author or ''
    if not a or re.fullmatch(r'(unknown( author| photographer)?|anonymous|anonyme|unbekannt)\.?', a, re.I):
        a = 'مؤلف مجهول'
    lic = {'Public domain': 'ملكية عامة', 'CC0': 'CC0 (ملكية عامة)'}.get(licence, licence)
    return f'الصورة: {a} — {lic} — ويكيميديا كومنز'


# ---------------------------------------------------------------------------------- main
def sha1_file(p):
    h = hashlib.sha1()
    with open(p, 'rb') as f:
        for chunk in iter(lambda: f.read(1 << 20), b''):
            h.update(chunk)
    return h.hexdigest()


def search(query):
    qs = urllib.parse.urlencode({
        'action': 'query', 'format': 'json', 'generator': 'search', 'gsrsearch': query, 'gsrnamespace': 6,
        'gsrlimit': 50, 'prop': 'imageinfo', 'iiprop': 'url|size|extmetadata|sha1|mediatype', 'iiurlwidth': 1600})
    d = fetch(f'{API}?{qs}')
    return sorted((d.get('query') or {}).get('pages', {}).values(), key=lambda p: p.get('index', 0))


def main():
    ap = argparse.ArgumentParser(description='Historical photos and maps from Wikimedia Commons.')
    ap.add_argument('queries', nargs='+')
    ap.add_argument('--allow', default='', help='comma list of normally skipped formats to accept: svg,pdf,djvu,tif')
    ap.add_argument('--thumb', action='store_true', help='download the 1600 px rendition instead of the original')
    ap.add_argument('--min-long', type=int, default=MIN_LONG)
    ap.add_argument('--dry-run', action='store_true')
    ap.add_argument('--only', default='', help='comma list of Commons page ids: keep just these files')
    a = ap.parse_args()
    only = {x.strip() for x in a.only.split(',') if x.strip()}
    allow = {x.strip().lower().lstrip('.') for x in a.allow.split(',') if x.strip()}
    if 'tif' in allow:
        allow.add('tiff')
    skip_ext = SKIP_EXT - allow

    DEST.mkdir(parents=True, exist_ok=True)
    by_sha = {}
    for p in DEST.iterdir():
        if p.is_file():
            by_sha[sha1_file(p)] = p
    if LEDGER.exists():                                       # Commons sha1 of every file already fetched
        for r in csv.DictReader(LEDGER.open(encoding='utf-8')):
            if r.get('sha1') and (ROOT / r.get('file', '')).exists():
                by_sha.setdefault(r['sha1'], ROOT / r['file'])
    new_ledger = not LEDGER.exists()
    ledger = LEDGER.open('a', newline='', encoding='utf-8')
    w = csv.DictWriter(ledger, fieldnames=COLS)
    if new_ledger:
        w.writeheader()

    got, rejected, dupes = [], [], []
    for q in a.queries:
        print(f'\n== {q}', flush=True)
        try:
            pages = search(q)
        except Exception as e:
            print(f'  search failed: {e}')
            continue
        for p in pages:
            title = p.get('title', '').removeprefix('File:')
            ii = (p.get('imageinfo') or [{}])[0]
            em = ii.get('extmetadata') or {}
            val = lambda k: (em.get(k) or {}).get('value', '')          # noqa: E731
            ext = title.rsplit('.', 1)[-1].lower() if '.' in title else ''
            wdt, hgt = ii.get('width') or 0, ii.get('height') or 0

            def reject(why):
                rejected.append((q, title, why))

            if only and str(p.get('pageid')) not in only:
                continue
            if ext in skip_ext:
                reject(f"format .{ext} (use --allow {'tif' if ext == 'tiff' else ext})"); continue
            if ii.get('mediatype') not in ('BITMAP', 'DRAWING') and ext not in allow:
                reject(f"not a still image ({ii.get('mediatype', '?').lower()})"); continue
            lic, why = classify_licence(val('LicenseShortName'), val('License'), val('NonFree'))
            if not lic:
                reject(why); continue
            if max(wdt, hgt) < a.min_long:
                reject(f'too small ({wdt}x{hgt}, long side < {a.min_long})'); continue

            author = author_of(em)
            row = dict(title=title, descriptionurl=ii.get('descriptionurl', ''),
                       url=re.sub(r'\?utm_.*$', '', ii.get('url', '')), author=author, licence=lic,
                       licence_url=clean_html(val('LicenseUrl')), date=clean_html(val('DateTimeOriginal')),
                       width=wdt, height=hgt, query=q, pageid=p.get('pageid'), sha1=ii.get('sha1', ''),
                       credit_ar=credit_ar(author, lic))
            nbytes = ii.get('size') or 0
            # Wikimedia's standard thumbnail: the 2x responsive rendition (3840 px) when the original is that big,
            # else the 1x one (1920 px). Used with --thumb, or when originals are rate-limited (see fetch()).
            resp = ii.get('responsiveUrls') or {}
            scaled = [re.sub(r'\?utm_.*$', '', u) for u in (resp.get('2'), ii.get('thumburl')) if u and '/thumb/' in u]
            if not scaled:
                # original narrower than the requested size: the API hands back the original URL. Build the
                # largest standard thumbnail width that is still smaller than the original (w.wiki/GHai).
                m = re.match(r'https://upload\.wikimedia\.org/wikipedia/commons/(\w/\w\w)/([^?]+)', row['url'])
                sw = next((s for s in (2560, 1920, 1280, 960, 500) if s < wdt), None)
                if m and sw:
                    scaled = [f'https://thumb.wikimedia.org/wikipedia/commons/thumb/{m.group(1)}/{m.group(2)}/'
                              f'{sw}px-{m.group(2)}']
            rendition = scaled[0] if scaled else row['url']
            use_thumb = a.thumb or ORIGINALS_BLOCKED[0]
            src = rendition if use_thumb else row['url']
            out_ext = 'jpg' if ext in ('jpeg', 'jpe') else ext
            target = DEST / f'{slugify(title.rsplit(".", 1)[0])}-{p.get("pageid")}.{out_ext}'
            row['file'] = str(target.relative_to(ROOT))

            if target.exists():
                dupes.append((q, title, f'{row["file"]} already exists (same Commons page)'))
                continue
            if row['sha1'] in by_sha:
                dupes.append((q, title, f'identical content to {by_sha[row["sha1"]].relative_to(ROOT)}'))
                continue
            if a.dry_run:
                row['_bytes'] = nbytes
                got.append(row); continue
            try:
                data = fetch(src, binary=True)
            except RateLimited as e:
                if use_thumb or rendition == row['url']:
                    reject(f'download rate-limited ({e})'); continue
                print(f'  originals rate-limited ({e}): using Wikimedia standard thumbnails from now on', flush=True)
                ORIGINALS_BLOCKED[0] = True
                src = rendition
                try:
                    data = fetch(src, binary=True)
                except Exception as e2:
                    reject(f'download failed: {e2}'); continue
            except Exception as e:
                reject(f'download failed: {e}'); continue
            m = re.search(r'/(\d+)px-[^/]+$', src)
            row['rendition'] = f'{m.group(1)} px thumbnail' if m else 'original'
            h = hashlib.sha1(data).hexdigest()
            if h in by_sha:                                   # thumbnails: compare after download
                dupes.append((q, title, f'identical content to {by_sha[h].relative_to(ROOT)}'))
                continue
            with open(target, 'xb') as f:                     # 'x' = never overwrite
                f.write(data)
            by_sha[h] = by_sha[row['sha1']] = target
            row['downloaded_at'] = time.strftime('%Y-%m-%dT%H:%M:%SZ', time.gmtime())
            w.writerow(row)
            ledger.flush()
            got.append(row)
            print(f'  + {row["file"]}  ({wdt}x{hgt}, {lic}, {row["rendition"]}, {len(data) / 1e6:.1f} MB)', flush=True)
    ledger.close()

    # ------------------------------------------------------------------------------ report
    print(f'\n\nACCEPTED{" (dry run)" if a.dry_run else ""}: {len(got)}'
          + (f'  (~{sum(r.get("_bytes", 0) for r in got) / 1e6:.0f} MB of originals)' if a.dry_run else ''))
    print(f'{"query":20} {"size":>11}  {"licence":16} {"date":12} {"author":26} file')
    for r in got:
        print(f'{r["query"][:20]:20} {r["width"]}x{r["height"]:<5}  {r["licence"][:16]:16} {r["date"][:12]:12} '
              f'{r["author"][:26]:26} {Path(r["file"]).name}')
    print(f'\nDUPLICATES skipped: {len(dupes)}')
    for q, t, why in dupes:
        print(f'  [{q}] {t[:60]}: {why}')
    print(f'\nREJECTED: {len(rejected)}')
    reasons = {}
    for q, t, why in rejected:
        key = re.sub(r' \(\d+x\d+.*', '', why) if why.startswith('too small') else why
        reasons.setdefault(key, []).append((q, t))
    for why, items in sorted(reasons.items(), key=lambda kv: -len(kv[1])):
        print(f'  {len(items):3}  {why}')
        for q, t in items[:3]:
            print(f'         e.g. [{q}] {t[:70]}')
    if got and not a.dry_run:
        print(f'\nledger: {LEDGER.relative_to(ROOT)}  |  files: {DEST.relative_to(ROOT)}/')
        print('credit line example: ' + got[0]['credit_ar'])


if __name__ == '__main__':
    main()
