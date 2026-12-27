"""Refresh the Google Scholar numbers shown on the homepage.

Usage: python update_scholar.py <path to scholar.json>

Reads one public profile page. If Scholar refuses or the page looks wrong, the
existing file is kept, and the run only fails once the numbers are STALE_DAYS old.
"""
import json
import re
import sys
import urllib.error
import urllib.request
from datetime import date
from html import unescape
from pathlib import Path

USER = 'h5K5LXEAAAAJ'
URL = f'https://scholar.google.com/citations?user={USER}&hl=en&pagesize=100'
REWRITE_DAYS = 7   # refresh the date this often even if nothing changed
STALE_DAYS = 21


def fetch():
    request = urllib.request.Request(URL, headers={'User-Agent': 'Mozilla/5.0 (compatible; homepage-citation-counter/1.0)'})
    with urllib.request.urlopen(request, timeout=30) as response:
        return response.read().decode(response.headers.get_content_charset() or 'utf-8', 'replace')


def parse(page):
    totals = [int(n) for n in re.findall(r'<td class="gsc_rsb_std">(\d+)</td>', page)]
    # Bars are numbered from the newest year (1) back; years without citations have no bar.
    years = re.findall(r'<span class="gsc_g_t"[^>]*>(\d{4})</span>', page)
    bars = {int(back): int(n) for back, n in re.findall(r'class="gsc_g_a" style="[^"]*z-index:(\d+)"><span class="gsc_g_al">(\d+)</span>', page)}
    by_year = {year: bars.get(len(years) - i, 0) for i, year in enumerate(years)}
    papers = {}
    for row in re.findall(r'<tr class="gsc_a_tr">.*?</tr>', page, re.S):
        links = {}
        for attrs, text in re.findall(r'<a\b([^>]*)>(.*?)</a>', row, re.S):
            for name in ('gsc_a_at', 'gsc_a_ac'):
                if re.search(rf'class="[^"]*\b{name}\b', attrs):
                    href = re.search(r'href="([^"]*)"', attrs)
                    links[name] = (unescape(href.group(1)) if href else '', unescape(re.sub(r'<[^>]+>', '', text)).strip())
        href, title = links['gsc_a_at']
        ident = re.search(rf'citation_for_view={USER}:([\w-]+)', href).group(1)
        url, count = links.get('gsc_a_ac', ('', ''))
        papers[ident] = {'title': title, 'citations': int(count) if count.isdigit() else 0,
                         'url': url if url.startswith('https://scholar.google.com/') else ''}
    if len(totals) < 6 or not papers:
        raise ValueError('the profile table was not found (probably a verification page)')
    return {'citations': totals[0], 'h_index': totals[2], 'i10_index': totals[4], 'by_year': by_year, 'papers': papers}


def main(path):
    old = json.loads(path.read_text(encoding='utf-8')) if path.exists() else None
    age = (date.today() - date.fromisoformat(old['updated'])).days if old else None
    try:
        new = parse(fetch())
        if old and not new['by_year']:
            new['by_year'] = old.get('by_year', {})
        if old and len(new['papers']) < len(old['papers']) / 2:
            raise ValueError(f"only {len(new['papers'])} papers found, expected about {len(old['papers'])}")
    except (urllib.error.URLError, TimeoutError, ValueError, KeyError, AttributeError) as error:
        print(f'::warning::Google Scholar could not be read, keeping the previous numbers: {error}')
        return 1 if age is None or age > STALE_DAYS else 0
    if old and age < REWRITE_DAYS and all(old.get(k) == v for k, v in new.items()):
        print('No change.')
        return 0
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps({'updated': date.today().isoformat(), **new}, ensure_ascii=False, indent=1) + '\n',
                    encoding='utf-8', newline='\n')
    print(f"citations={new['citations']} h={new['h_index']} papers={len(new['papers'])}")
    return 0


if __name__ == '__main__':
    sys.exit(main(Path(sys.argv[1])))
