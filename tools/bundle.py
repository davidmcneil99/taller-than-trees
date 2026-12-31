#!/usr/bin/env python3
"""One job, used twice: assemble a copy of the game that carries its 3D engine and its two fonts, so that
nothing is left to fetch from anywhere else. The phone app packs such a copy (app/build_www.py) and the
website is one (web/build_site.py).

The game's own page (index.html at the top of the project) loads the engine from a CDN and the fonts from
Google Fonts; here both are swapped for local files. The fonts are fetched once into app/fonts-src and
reused after that. The engine comes from node_modules (npm install)."""
import os, re, shutil, urllib.request

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
FSRC = os.path.join(ROOT, 'app', 'fonts-src')
THREE = os.path.join(ROOT, 'node_modules', 'three')
UA = 'Mozilla/5.0 (Linux; Android 14) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0 Mobile Safari/537.36'
FONT_CSS = 'https://fonts.googleapis.com/css2?family=Unbounded:wght@500;800&family=Saira+Condensed:wght@500;700&display=swap'
LICENCES = {
    'Unbounded-OFL.txt': 'https://raw.githubusercontent.com/google/fonts/main/ofl/unbounded/OFL.txt',
    'SairaCondensed-OFL.txt': 'https://raw.githubusercontent.com/google/fonts/main/ofl/sairacondensed/OFL.txt',
}

def fetch(url, dest):
    if os.path.exists(dest) and os.path.getsize(dest) > 0: return
    req = urllib.request.Request(url, headers={'User-Agent': UA})
    with urllib.request.urlopen(req, timeout=60) as r, open(dest, 'wb') as f: f.write(r.read())

def fonts(www):
    """Copies the Latin faces of the two typefaces into www/fonts with a style sheet for them. Returns how many."""
    os.makedirs(FSRC, exist_ok=True)
    css_path = os.path.join(FSRC, 'fonts.css'); fetch(FONT_CSS, css_path)
    css = open(css_path).read()
    out, files = [], {}
    # only the Latin faces: the game's text is English
    for m in re.finditer(r'/\* latin \*/\s*@font-face\s*\{(.*?)\}', css, re.S):
        body = m.group(1)
        fam = re.search(r"font-family:\s*'([^']+)'", body).group(1); wt = re.search(r'font-weight:\s*(\d+)', body).group(1)
        url = re.search(r'url\((https://fonts\.gstatic\.com/[^)]+\.woff2)\)', body).group(1)
        name = files.get(url) or (fam.replace(' ', '') + '-' + wt + '.woff2'); files[url] = name
        fetch(url, os.path.join(FSRC, name))
        rng = re.search(r'unicode-range:\s*([^;]+);', body)
        out.append("@font-face { font-family: '%s'; font-style: normal; font-weight: %s; font-display: swap; src: url(%s) format('woff2');%s }" % (fam, wt, name, (' unicode-range: ' + rng.group(1).strip() + ';') if rng else ''))
    for n, u in LICENCES.items(): fetch(u, os.path.join(FSRC, n))
    dst = os.path.join(www, 'fonts'); os.makedirs(dst, exist_ok=True)
    for name in set(files.values()): shutil.copy(os.path.join(FSRC, name), os.path.join(dst, name))
    open(os.path.join(dst, 'fonts.css'), 'w').write("/* The game's two typefaces, carried with it. Both are under the SIL Open Font Licence (see licences/). */\n" + '\n'.join(out) + '\n')
    lic = os.path.join(www, 'licences'); os.makedirs(lic, exist_ok=True)
    for n in LICENCES: shutil.copy(os.path.join(FSRC, n), os.path.join(lic, n))
    return len(out)

def bundle(www, no_webgl, no_start):
    """Fills the folder www (emptied first) with the game, its engine and its fonts, and returns the page's HTML
    for the caller to finish and write as www/index.html. The two texts replace what the page says when it
    cannot start: without WebGL, and when its code will not load."""
    assert "'" not in no_webgl and "'" not in no_start
    if os.path.isdir(www): shutil.rmtree(www)
    os.makedirs(www)
    shutil.copytree(os.path.join(ROOT, 'src'), os.path.join(www, 'src'))
    # the 3D engine travels with the game instead of coming from a CDN
    lib = os.path.join(www, 'src', 'lib')
    for f in ('three.module.js', 'three.core.js'): shutil.copy(os.path.join(THREE, 'build', f), os.path.join(lib, f))
    open(os.path.join(lib, 'three.js'), 'w').write("// The 3D engine is carried with the game: nothing is fetched from anywhere else.\nexport * from './three.module.js';\n")
    os.makedirs(os.path.join(www, 'licences'), exist_ok=True)
    shutil.copy(os.path.join(THREE, 'LICENSE'), os.path.join(www, 'licences', 'three.js-MIT.txt'))
    faces = fonts(www)
    # what the page says when it cannot start is reworded for where this copy runs
    mj = os.path.join(www, 'src', 'main.js'); js = open(mj).read()
    js, r1 = re.subn(r"'This version draws in 3D and needs WebGL, which this browser or device is not providing\.[^']*'", "'" + no_webgl + "'", js)
    js, r2 = re.subn(r"'This version downloads its 3D engine once when it opens[^']*'", "'" + no_start + "'", js)
    js, r3 = re.subn(r" \+ '<br>The original 2D version of the game needs neither\.</div>'", " + '</div>'", js)
    assert (r1, r2, r3) == (1, 1, 1), ('main.js wording', r1, r2, r3)
    open(mj, 'w').write(js)
    html = open(os.path.join(ROOT, 'index.html')).read()
    html, k1 = re.subn(r'<link rel="preconnect"[^>]*>\n', '', html)
    html, k2 = re.subn(r'<link href="https://fonts\.googleapis\.com/[^>]*>', '<link href="fonts/fonts.css" rel="stylesheet">', html)
    html, k3 = re.subn(r'<meta name="claude:search"[^>]*>\n', '', html)
    html, k4 = re.subn(r'<div id="share" hidden><claude-share></claude-share></div>\n', '', html)
    html, k5 = re.subn(r'<title>[^<]*</title>', '<title>Taller Than Trees</title>', html)
    assert (k1, k2, k3, k4, k5) == (2, 1, 1, 1, 1), (k1, k2, k3, k4, k5)
    assert 'https://' not in html and 'http://' not in html, 'the page still names an outside address'
    return html, faces

def tally(www):
    total = sum(os.path.getsize(os.path.join(d, f)) for d, _, fs in os.walk(www) for f in fs)
    return sum(len(fs) for _, _, fs in os.walk(www)), total / 1e6
