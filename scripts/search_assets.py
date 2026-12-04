#!/usr/bin/env python3
"""Search free stock / open-access APIs for b-roll and stills, one CSV of licensed candidates.

    python scripts/search_assets.py "old cairo 1930" --type video --limit 20
    python scripts/search_assets.py "pyramids giza" --type photo --commercial-only
    python scripts/search_assets.py "tahrir square" --refresh          # ignore the cache

Sources (one function each; a source whose key is missing is skipped quietly):
  Pexels (PEXELS_KEY)   Pixabay (PIXABAY_KEY)   Openverse   Wikimedia Commons   Internet Archive
  NASA Image and Video Library   Smithsonian Open Access (SI_KEY)   The Met (Collection API v1.1)

Output: out/candidates.csv (every licensed row, best first) and the best 10 printed as a table.
Raw API responses are cached in .cache/<source>/ so a repeated query makes no network calls.
Rows without a licence are rejected, never written with a blank licence.
Standard library only.
"""
import argparse
import csv
import hashlib
import html
import json
import os
import re
import sys
import time
import urllib.error
import urllib.parse
import urllib.request
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
CACHE = ROOT / '.cache'
OUT = ROOT / 'out'
UA = 'asset-search/1.0 (stock-footage research CLI; python-urllib)'
FIELDS = ['source', 'title', 'page_url', 'direct_url', 'thumbnail', 'licence', 'licence_url', 'author',
          'width', 'height', 'duration_seconds']
EXTRA = ['media_type', 'score']

# seconds between requests per host (documented limits, rounded down to be polite)
MIN_INTERVAL = {
    'api.pexels.com': 0.5,              # 200 req/hour, 20k/month
    'pixabay.com': 0.7,                 # 100 req/60 s
    'api.openverse.org': 0.7,           # anonymous: 100/min burst, 1000/day
    'commons.wikimedia.org': 1.0,       # no hard limit; serial requests + User-Agent requested
    'archive.org': 1.0,
    'images-api.nasa.gov': 0.5,
    'api.si.edu': 0.5,                  # api.data.gov: 1000 req/hour per key
    'collectionapi.metmuseum.org': 0.1, # 80 req/s documented
}
_last = {}
REFRESH = False
STATS = {'requests': 0, 'cached': 0}
MISSING = {}       # env var -> source name
WARN = []


# ------------------------------------------------------------------------------------- http
def _cache_path(source, url):
    clean = re.sub(r'(api_key|key)=[^&]+', r'\1=***', url)          # never put keys in the cache key
    return CACHE / source / (hashlib.sha1(clean.encode()).hexdigest()[:20] + '.json')


def get_json(source, url, headers=None):
    """GET url -> parsed JSON. Cached forever per URL (use --refresh). Spaced per host; one retry on 429."""
    cp = _cache_path(source, url)
    if cp.exists() and not REFRESH:
        STATS['cached'] += 1
        return json.loads(cp.read_text(encoding='utf-8'))
    host = urllib.parse.urlparse(url).hostname
    for attempt in (1, 2):
        wait = MIN_INTERVAL.get(host, 0.5) - (time.time() - _last.get(host, 0))
        if wait > 0:
            time.sleep(wait)
        _last[host] = time.time()
        req = urllib.request.Request(url, headers={'User-Agent': UA, 'Accept': 'application/json', **(headers or {})})
        STATS['requests'] += 1
        try:
            with urllib.request.urlopen(req, timeout=30) as r:
                body = r.read().decode('utf-8')
            data = json.loads(body)
            cp.parent.mkdir(parents=True, exist_ok=True)
            cp.write_text(body, encoding='utf-8')
            return data
        except urllib.error.HTTPError as e:
            if e.code == 429 and attempt == 1:
                ra = e.headers.get('Retry-After', '')
                delay = min(60, int(ra)) if ra.isdigit() else 10
                print(f'  {source}: 429 rate limited, retrying once in {delay}s', file=sys.stderr)
                time.sleep(delay)
                continue
            raise


def strip_html(s):
    return html.unescape(re.sub(r'<[^>]+>', '', s or '')).strip()


def clean_url(u):
    return re.sub(r'[?&]utm_[^#]*$', '', u or '')


def cc_name(url):
    """https://creativecommons.org/licenses/by-nc-nd/4.0/ -> 'CC BY-NC-ND 4.0'"""
    if not url:
        return ''
    m = re.search(r'creativecommons\.org/licenses/([a-z-]+)/([\d.]+)', url)
    if m:
        return f'CC {m.group(1).upper()} {m.group(2)}'
    if 'publicdomain/zero' in url:
        return 'CC0 1.0'
    if 'publicdomain/mark' in url:
        return 'Public Domain Mark 1.0'
    return ''


def num(x):
    try:
        return int(float(x))
    except (TypeError, ValueError):
        return ''


def dur(x):
    if x in (None, ''):
        return ''
    if isinstance(x, str) and ':' in x:
        s = 0.0
        for part in x.split(':'):
            s = s * 60 + float(part)
        return round(s, 1)
    try:
        return round(float(x), 1)
    except ValueError:
        return ''


def need_key(var, name):
    k = os.environ.get(var, '').strip()
    if not k:
        MISSING[var] = name
    return k


# ----------------------------------------------------------------------------------- sources
def pexels(q, kind, limit):
    key = need_key('PEXELS_KEY', 'Pexels')
    if not key:
        return []
    rows, h = [], {'Authorization': key}
    lic = ('Pexels License', 'https://www.pexels.com/license/')
    if kind in ('video', 'all'):
        d = get_json('pexels', 'https://api.pexels.com/videos/search?' + urllib.parse.urlencode({'query': q, 'per_page': min(limit, 80)}), h)
        for v in d.get('videos', []):
            files = sorted([f for f in v.get('video_files', []) if f.get('file_type') == 'video/mp4'],
                           key=lambda f: (f.get('height') or 0) * (f.get('width') or 0), reverse=True)
            best = files[0] if files else {}
            rows.append(dict(source='Pexels', title=re.sub(r'[-/]', ' ', v.get('url', '').rstrip('/').split('/')[-1]).strip() or f"Pexels video {v.get('id')}",
                             page_url=v.get('url'), direct_url=best.get('link', ''), thumbnail=v.get('image'),
                             licence=lic[0], licence_url=lic[1], author=(v.get('user') or {}).get('name', ''),
                             width=v.get('width'), height=v.get('height'), duration_seconds=v.get('duration'), media_type='video'))
    if kind in ('photo', 'all'):
        d = get_json('pexels', 'https://api.pexels.com/v1/search?' + urllib.parse.urlencode({'query': q, 'per_page': min(limit, 80)}), h)
        for p in d.get('photos', []):
            rows.append(dict(source='Pexels', title=p.get('alt') or f"Pexels photo {p.get('id')}", page_url=p.get('url'),
                             direct_url=(p.get('src') or {}).get('original'), thumbnail=(p.get('src') or {}).get('medium'),
                             licence=lic[0], licence_url=lic[1], author=p.get('photographer'),
                             width=p.get('width'), height=p.get('height'), duration_seconds='', media_type='photo'))
    return rows


def pixabay(q, kind, limit):
    key = need_key('PIXABAY_KEY', 'Pixabay')
    if not key:
        return []
    rows = []
    lic = ('Pixabay Content License', 'https://pixabay.com/service/license-summary/')
    qs = {'key': key, 'q': q[:100], 'per_page': max(3, min(limit, 200)), 'safesearch': 'true'}
    if kind in ('video', 'all'):
        d = get_json('pixabay', 'https://pixabay.com/api/videos/?' + urllib.parse.urlencode(qs))
        for v in d.get('hits', []):
            vs = v.get('videos') or {}
            best = next((vs[k] for k in ('large', 'medium', 'small', 'tiny') if vs.get(k, {}).get('url')), {})
            rows.append(dict(source='Pixabay', title=v.get('tags') or f"Pixabay video {v.get('id')}", page_url=v.get('pageURL'),
                             direct_url=best.get('url', ''), thumbnail=best.get('thumbnail', ''), licence=lic[0], licence_url=lic[1],
                             author=v.get('user'), width=best.get('width'), height=best.get('height'),
                             duration_seconds=v.get('duration'), media_type='video'))
    if kind in ('photo', 'all'):
        d = get_json('pixabay', 'https://pixabay.com/api/?' + urllib.parse.urlencode({**qs, 'image_type': 'photo'}))
        for p in d.get('hits', []):
            rows.append(dict(source='Pixabay', title=p.get('tags') or f"Pixabay photo {p.get('id')}", page_url=p.get('pageURL'),
                             direct_url=p.get('largeImageURL'), thumbnail=p.get('previewURL'), licence=lic[0], licence_url=lic[1],
                             author=p.get('user'), width=p.get('imageWidth'), height=p.get('imageHeight'),
                             duration_seconds='', media_type='photo'))
    return rows


def openverse(q, kind, limit):
    if kind == 'video':                      # Openverse indexes images and audio only
        return []
    d = get_json('openverse', 'https://api.openverse.org/v1/images/?' + urllib.parse.urlencode({'q': q, 'page_size': min(limit, 20)}))
    rows = []
    for r in d.get('results', []):
        code, ver = (r.get('license') or '').lower(), r.get('license_version') or ''
        lic = {'cc0': 'CC0 1.0', 'pdm': 'Public Domain Mark 1.0'}.get(code) or (f'CC {code.upper()} {ver}'.strip() if code else '')
        rows.append(dict(source='Openverse', title=r.get('title'), page_url=r.get('foreign_landing_url'), direct_url=r.get('url'),
                         thumbnail=r.get('thumbnail'), licence=lic, licence_url=r.get('license_url'),
                         author=r.get('creator'), width=r.get('width'), height=r.get('height'), duration_seconds='',
                         media_type='photo'))
    return rows


def wikimedia(q, kind, limit):
    filt = {'video': ' filetype:video', 'photo': ' filetype:bitmap'}.get(kind, '')
    d = get_json('wikimedia', 'https://commons.wikimedia.org/w/api.php?' + urllib.parse.urlencode({
        'action': 'query', 'format': 'json', 'generator': 'search', 'gsrnamespace': 6, 'gsrsearch': q + filt,
        'gsrlimit': min(limit, 50), 'prop': 'imageinfo', 'iiprop': 'url|size|extmetadata|mediatype', 'iiurlwidth': 480}))
    pages = sorted((d.get('query') or {}).get('pages', {}).values(), key=lambda p: p.get('index', 0))
    rows = []
    for p in pages:
        ii = (p.get('imageinfo') or [{}])[0]
        mt = ii.get('mediatype', '')
        if mt not in ('BITMAP', 'VIDEO', 'DRAWING'):
            continue
        em = ii.get('extmetadata') or {}
        g = lambda k: strip_html((em.get(k) or {}).get('value', ''))          # noqa: E731
        rows.append(dict(source='Wikimedia', title=g('ObjectName') or p.get('title', '').removeprefix('File:'),
                         page_url=ii.get('descriptionurl'), direct_url=clean_url(ii.get('url')), thumbnail=clean_url(ii.get('thumburl')),
                         licence=g('LicenseShortName') or g('UsageTerms'), licence_url=g('LicenseUrl'), author=g('Artist'),
                         width=ii.get('width'), height=ii.get('height'), duration_seconds=dur(ii.get('duration')),
                         media_type='video' if mt == 'VIDEO' else 'photo'))
    return rows


def internet_archive(q, kind, limit):
    if kind == 'photo':
        return []
    query = f'({q}) AND mediatype:movies AND licenseurl:* AND -collection:tvarchive'
    d = get_json('archive', 'https://archive.org/advancedsearch.php?' + urllib.parse.urlencode(
        [('q', query), ('rows', limit), ('output', 'json')] + [('fl[]', f) for f in
                                                               ('identifier', 'title', 'year', 'licenseurl', 'collection', 'creator')]))
    rows = []
    for doc in (d.get('response') or {}).get('docs', []):
        ident = doc['identifier']
        try:
            meta = get_json('archive', f'https://archive.org/metadata/{urllib.parse.quote(ident)}')
        except Exception as e:                                   # one bad item should not drop the source
            WARN.append(f'Internet Archive {ident}: {e}')
            meta = {}
        vids = [f for f in meta.get('files', []) if re.search(r'mpeg4|h\.264', f.get('format', ''), re.I)]
        best = max(vids, key=lambda f: num(f.get('height')) or 0, default={})
        creator = doc.get('creator')
        lurl = doc.get('licenseurl', '')
        title = doc.get('title') or ident
        if doc.get('year'):
            title += f" ({doc['year']})"
        rows.append(dict(source='Internet Archive', title=title, page_url=f'https://archive.org/details/{ident}',
                         direct_url=f"https://archive.org/download/{ident}/{urllib.parse.quote(best['name'])}" if best else '',
                         thumbnail=f'https://archive.org/services/img/{ident}', licence=cc_name(lurl), licence_url=lurl,
                         author=', '.join(creator) if isinstance(creator, list) else (creator or ''),
                         width=num(best.get('width')), height=num(best.get('height')), duration_seconds=dur(best.get('length')),
                         media_type='video'))
    return rows


def nasa(q, kind, limit):
    mt = {'video': 'video', 'photo': 'image'}.get(kind, 'image,video')
    d = get_json('nasa', 'https://images-api.nasa.gov/search?' + urllib.parse.urlencode({'q': q, 'media_type': mt, 'page_size': min(limit, 100)}))
    rows = []
    for it in ((d.get('collection') or {}).get('items') or [])[:limit]:
        m = (it.get('data') or [{}])[0]
        nid = m.get('nasa_id', '')
        text = (m.get('description') or '') + ' ' + (m.get('title') or '')
        if re.search(r'©|copyright', text, re.I):
            continue                                        # third-party material: no usable licence
        thumb = next((l.get('href') for l in it.get('links', []) if l.get('rel') == 'preview'), '')
        direct = ''
        try:
            files = [x['href'] for x in (get_json('nasa', 'https://images-api.nasa.gov/asset/' + urllib.parse.quote(nid))
                                         .get('collection') or {}).get('items', [])]
            pref = ['~orig.mp4', '~large.mp4', '~medium.mp4'] if m.get('media_type') == 'video' else ['~orig.jpg', '~orig.png', '~large.jpg']
            direct = next((f for p in pref for f in files if f.endswith(p)), '')
        except Exception as e:
            WARN.append(f'NASA {nid}: {e}')
        rows.append(dict(source='NASA', title=m.get('title'), page_url=f'https://images.nasa.gov/details/{urllib.parse.quote(nid)}',
                         direct_url=direct.replace('http://', 'https://').replace(' ', '%20'), thumbnail=(thumb or '').replace(' ', '%20'),
                         licence='NASA media guidelines (not copyrighted unless noted)',
                         licence_url='https://www.nasa.gov/nasa-brand-center/images-and-media/',
                         author=m.get('photographer') or m.get('secondary_creator') or m.get('center', ''),
                         width='', height='', duration_seconds='', media_type='video' if m.get('media_type') == 'video' else 'photo'))
    return rows


def smithsonian(q, kind, limit):
    key = need_key('SI_KEY', 'Smithsonian Open Access')
    if not key or kind == 'video':                         # Open Access media is almost all images
        return []
    d = get_json('smithsonian', 'https://api.si.edu/openaccess/api/v1.0/search?' + urllib.parse.urlencode(
        {'q': f'{q} AND online_media_type:Images', 'rows': min(limit * 2, 100), 'api_key': key}))
    rows = []
    for r in (d.get('response') or {}).get('rows', []):
        dn = (r.get('content') or {}).get('descriptiveNonRepeating') or {}
        media = [m for m in (dn.get('online_media') or {}).get('media', []) if m.get('type') == 'Images']
        if not media:
            continue
        m = media[0]
        if (m.get('usage') or {}).get('access') != 'CC0':
            continue                                       # not open access -> no reuse licence
        jpg = next((x for x in m.get('resources', []) if 'High-resolution JPEG' in x.get('label', '')), {})
        names = ((r.get('content') or {}).get('freetext') or {}).get('name') or []
        rows.append(dict(source='Smithsonian', title=r.get('title'), page_url=dn.get('record_link') or m.get('guid'),
                         direct_url=jpg.get('url') or m.get('content'), thumbnail=m.get('thumbnail'),
                         licence='CC0 1.0', licence_url='https://creativecommons.org/publicdomain/zero/1.0/',
                         author=names[0].get('content', '') if names else (dn.get('data_source') or ''),
                         width=jpg.get('width') or m.get('width'), height=jpg.get('height') or m.get('height'),
                         duration_seconds='', media_type='photo'))
        if len(rows) >= limit:
            break
    return rows


def met(q, kind, limit):
    # Collection API v1.1 search (v1/search was retired on 2026-10-01): q, limit, offset, hasImages,
    # departmentId; unknown params such as isPublicDomain are ignored, so PD is checked per object.
    if kind == 'video':
        return []
    d = get_json('met', 'https://collectionapi.metmuseum.org/public/collection/v1.1/search?' + urllib.parse.urlencode(
        {'q': q, 'hasImages': 'true', 'limit': min(limit * 3, 100), 'offset': 0}))
    rows = []
    for oid in d.get('objectIDs') or []:
        try:
            o = get_json('met', f'https://collectionapi.metmuseum.org/public/collection/v1/objects/{oid}')
        except Exception as e:
            WARN.append(f'Met {oid}: {e}')
            continue
        if not o.get('isPublicDomain') or not o.get('primaryImage'):
            continue                                       # in copyright / no open image -> no licence
        title = o.get('title') or f'Met object {oid}'
        if o.get('objectDate'):
            title += f" ({o['objectDate']})"
        rows.append(dict(source='The Met', title=title, page_url=o.get('objectURL'), direct_url=o.get('primaryImage'),
                         thumbnail=o.get('primaryImageSmall'), licence='CC0 1.0 (Met Open Access)',
                         licence_url='https://creativecommons.org/publicdomain/zero/1.0/',
                         author=o.get('artistDisplayName') or o.get('culture') or '', width='', height='',
                         duration_seconds='', media_type='photo'))
        if len(rows) >= limit:
            break
    return rows


SOURCES = [('Pexels', pexels), ('Pixabay', pixabay), ('Openverse', openverse), ('Wikimedia', wikimedia),
           ('Internet Archive', internet_archive), ('NASA', nasa), ('Smithsonian Open Access', smithsonian), ('The Met', met)]


# ----------------------------------------------------------------------------------- ranking
def licence_score(lic):
    l = (lic or '').lower()
    if re.search(r'\bnc\b|-nc|noncommercial|\bnd\b|-nd|noderiv', l):
        return 1.0                                         # non-commercial / no-derivatives: risky on a monetised channel
    if re.search(r'cc0|public domain|pdm|pd-|not copyrighted', l):
        return 5.0
    if 'pexels' in l or 'pixabay' in l:
        return 4.5
    if re.search(r'by-sa|by sa', l):
        return 3.5
    if re.search(r'cc[ -]by|attribution', l):
        return 4.0
    return 2.0


def score(r, rank, n, kind, query):
    w, h = num(r.get('width')) or 0, num(r.get('height')) or 0
    # a 9:16 crop of this frame: how tall can it be? 1920 px or more = full quality
    crop_h = min(h, w * 16 / 9) if w and h else 0
    res = min(1.0, crop_h / 1920) if crop_h else 0.35      # unknown size: neutral-low
    rel = 1 - rank / max(n, 1)                             # the API's own relevance order
    typ = 1.0 if kind == 'all' or r['media_type'] == kind else 0.0
    words = [w for w in re.findall(r'\w+', query.lower()) if len(w) > 2]
    title = str(r.get('title') or '').lower()
    hit = sum(w in title for w in words) / len(words) if words else 0
    # relevance first (title match + API order), then licence safety, then usable 9:16 resolution
    return round(hit * 5 + rel * 3 + licence_score(r['licence']) * 0.8 + res * 3 + typ, 2)


def main():
    global REFRESH
    ap = argparse.ArgumentParser(description='Search free stock / open-access media APIs.')
    ap.add_argument('query')
    ap.add_argument('--type', choices=['video', 'photo', 'all'], default='all')
    ap.add_argument('--limit', type=int, default=20, help='results to ask each source for')
    ap.add_argument('--commercial-only', action='store_true', help='drop NC / ND licences')
    ap.add_argument('--refresh', action='store_true', help='ignore cached responses')
    ap.add_argument('--out', default=str(OUT / 'candidates.csv'))
    a = ap.parse_args()
    REFRESH = a.refresh

    rows, rejected, per = [], 0, {}
    for name, fn in SOURCES:
        try:
            got = fn(a.query, a.type, a.limit)
        except Exception as e:
            WARN.append(f'{name}: {type(e).__name__}: {e}')
            got = []
        keep = []
        for i, r in enumerate(got):
            if not (r.get('licence') or '').strip():
                rejected += 1
                continue
            if a.commercial_only and licence_score(r['licence']) <= 1.0:
                rejected += 1
                continue
            r['score'] = score(r, i, len(got), a.type, a.query)
            keep.append(r)
        if name not in MISSING.values():
            per[name] = len(keep)
        rows += keep

    rows.sort(key=lambda r: r['score'], reverse=True)
    out = Path(a.out)
    out.parent.mkdir(parents=True, exist_ok=True)
    with out.open('w', newline='', encoding='utf-8') as f:
        w = csv.DictWriter(f, fieldnames=FIELDS + EXTRA, extrasaction='ignore')
        w.writeheader()
        for r in rows:
            w.writerow({k: ('' if r.get(k) is None else r.get(k)) for k in FIELDS + EXTRA})

    print(f'\n"{a.query}"  type={a.type}  ->  {len(rows)} licensed rows ({rejected} rejected: no/unwanted licence)')
    print('per source: ' + ', '.join(f'{k} {v}' for k, v in per.items()))
    print(f'network requests: {STATS["requests"]}, from cache: {STATS["cached"]}\n')
    hdr = f'{"#":>2}  {"source":16} {"type":5} {"size":>11} {"dur":>6}  {"licence":28} title'
    print(hdr)
    print('-' * len(hdr))
    for i, r in enumerate(rows[:10], 1):
        size = f"{r['width']}x{r['height']}" if r.get('width') and r.get('height') else '?'
        d = f"{float(r['duration_seconds']):.0f}s" if r.get('duration_seconds') not in ('', None) else ''
        t = re.sub(r'\s+', ' ', str(r.get('title') or ''))[:60]
        print(f'{i:>2}  {r["source"]:16} {r["media_type"]:5} {size:>11} {d:>6}  {str(r["licence"])[:28]:28} {t}')
    if not rows:
        print('  (no licensed results: try fewer or broader words, e.g. "cairo street" instead of "old cairo 1930")')
    print(f'\nall rows: {out}')
    for w_ in WARN:
        print('warning: ' + w_, file=sys.stderr)
    if MISSING:
        print('\nSkipped, key not set:')
        for var, name in MISSING.items():
            print(f'  {name:24} export {var}=...')


if __name__ == '__main__':
    main()
