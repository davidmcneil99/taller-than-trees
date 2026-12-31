#!/usr/bin/env python3
"""Build the website: the game as a page of its own, in the folder docs/ that GitHub Pages serves.

    python3 web/build_site.py           (run from the project folder; needs "npm install" once)

It is the same game as index.html at the top of the project, with three differences:
  - the 3D engine and the fonts are carried with it (tools/bundle.py), so it needs nothing from other sites;
  - it can be added to a phone's home screen, where it opens full screen like an app (manifest, icons);
  - it stores itself on the device and then opens without a connection (sw.js).
Its address, name and description are in web/site.json. The address is only used for the picture and text
that a messaging app shows when the link is shared: everything else is relative, so the folder works at any path.

The shared leaderboard is switched on by one more entry in web/site.json:
    "board": { "project": "<the id of the Firebase project that holds the scores>" }
Without it the website keeps only each player's own best scores, like the other copies of the game.
The project needs a Firestore database with the rules in web/firestore.rules (see the README)."""
import hashlib, json, os, re, shutil, sys
sys.path.insert(0, os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), 'tools'))
from bundle import ROOT, bundle, tally

WEB = os.path.join(ROOT, 'web'); DOCS = os.path.join(ROOT, 'docs')
INK = '#0d0a14'

def main():
    site = json.load(open(os.path.join(WEB, 'site.json')))
    url = site['url'].rstrip('/') + '/'; name = site['name']; desc = site['description']
    esc = lambda s: s.replace('&', '&amp;').replace('"', '&quot;').replace('<', '&lt;')
    html, faces = bundle(DOCS,
        'It draws in 3D and needs WebGL, which this browser or device is not providing. Updating the browser, or opening the page in another one, usually fixes it.',
        'This browser is too old to run it, or part of the game did not arrive. Update the browser (on an iPhone, update iOS), check the connection and open the page again.')
    # icons and the picture for shared links
    shutil.copytree(os.path.join(WEB, 'static'), DOCS, dirs_exist_ok=True)
    head = '\n'.join([
        '<title>%s</title>' % esc(name),
        '<meta name="description" content="%s">' % esc(desc),
        '<meta name="theme-color" content="%s">' % INK,
        '<link rel="manifest" href="manifest.webmanifest">',
        '<link rel="icon" type="image/png" sizes="32x32" href="icons/favicon-32.png">',
        '<link rel="apple-touch-icon" href="icons/apple-touch-icon.png">',
        '<meta name="mobile-web-app-capable" content="yes">',
        '<meta name="apple-mobile-web-app-capable" content="yes">',
        '<meta name="apple-mobile-web-app-status-bar-style" content="black">',
        '<meta name="apple-mobile-web-app-title" content="%s">' % esc(name),
        '<meta property="og:type" content="website">',
        '<meta property="og:site_name" content="%s">' % esc(name),
        '<meta property="og:title" content="%s">' % esc(name),
        '<meta property="og:description" content="%s">' % esc(desc),
        '<meta property="og:url" content="%s">' % esc(url),
        '<meta property="og:image" content="%sog.jpg">' % esc(url),
        '<meta property="og:image:width" content="1200">',
        '<meta property="og:image:height" content="630">',
        '<meta name="twitter:card" content="summary_large_image">',
    ])
    board = site.get('board') or {}
    if board.get('project'):
        # (the id is not a secret: what may be done with it is decided by the database's rules)
        assert re.fullmatch(r'[a-z][a-z0-9-]{4,28}[a-z0-9]', board['project']), 'web/site.json: "board.project" is not a Firebase project id'
        cfg = {'kind': 'firestore', 'project': board['project']}
        if board.get('database'): cfg['database'] = board['database']
        head += '\n<script>\n// the shared leaderboard this copy of the game reads and posts to (web/firestore.rules guards it)\nwindow.TTT_BOARD = %s;\n</script>' % json.dumps(cfg)
    html, k1 = re.subn(r'<title>[^<]*</title>', lambda m: head, html)
    worker = ("<script>\n// keeps a copy of the game on this device, so that it opens without a connection after the first visit\n"
              "if ('serviceWorker' in navigator) (function () {\n"
              "  var had = !!navigator.serviceWorker.controller, again = false;\n"
              "  // A newer copy of the game has just been stored, and this page came from the older one: show the new one\n"
              "  // now, once, unless the player is already past the title (then it waits for the next visit).\n"
              "  navigator.serviceWorker.addEventListener('controllerchange', function () {\n"
              "    var g = window.__G;\n"
              "    if (had && !again && (!g || (g.state === 'title' && g.menus.kind === 'title'))) { again = true; location.reload(); }\n"
              "  });\n"
              "  // (the browser is also asked outright to look for a newer copy each time the page is opened: left to itself it\n"
              "  // may not look for a long while)\n"
              "  window.addEventListener('load', function () {\n"
              "    navigator.serviceWorker.register('sw.js').then(function (r) { return r && r.update ? r.update() : null; }).catch(function () {});\n"
              "  });\n"
              "})();\n</script>\n</body>")
    html, k2 = re.subn(r'</body>', lambda m: worker, html)
    assert (k1, k2) == (1, 1), (k1, k2)
    open(os.path.join(DOCS, 'index.html'), 'w').write(html)
    json.dump({
        'name': name, 'short_name': name, 'description': desc,
        'start_url': './', 'scope': './', 'display': 'fullscreen', 'display_override': ['fullscreen', 'standalone'],
        'orientation': 'landscape', 'background_color': INK, 'theme_color': INK, 'categories': ['games'],
        'icons': [
            {'src': 'icons/icon-192.png', 'sizes': '192x192', 'type': 'image/png', 'purpose': 'any'},
            {'src': 'icons/icon-512.png', 'sizes': '512x512', 'type': 'image/png', 'purpose': 'any'},
            {'src': 'icons/icon-maskable-512.png', 'sizes': '512x512', 'type': 'image/png', 'purpose': 'maskable'},
        ],
    }, open(os.path.join(DOCS, 'manifest.webmanifest'), 'w'), indent=2)
    # GitHub Pages would otherwise run the folder through Jekyll, which is not wanted here
    open(os.path.join(DOCS, '.nojekyll'), 'w').close()
    # the list of files to keep on the device, and a version that changes when any of them does
    files, digest = [], hashlib.sha256()
    for d, _, fs in sorted(os.walk(DOCS)):
        for f in sorted(fs):
            p = os.path.join(d, f); rel = os.path.relpath(p, DOCS).replace(os.sep, '/')
            if rel in ('sw.js', '.nojekyll', 'og.jpg') or rel.startswith('licences/'): continue
            files.append(rel); digest.update(rel.encode()); digest.update(open(p, 'rb').read())
    sw = open(os.path.join(WEB, 'sw.template.js')).read()
    version = digest.hexdigest()[:12]
    sw = sw.replace('__VERSION__', version).replace('__FILES__', json.dumps(['./'] + files, indent=1))
    assert '__' not in sw.split('const FILES')[0].replace('__VERSION__', '')
    open(os.path.join(DOCS, 'sw.js'), 'w').write(sw)
    print('docs: %d files, %.2f MB, %d font faces, %d kept on the device, version %s' % (*tally(DOCS), faces, len(files) + 1, version))
    print('shared leaderboard: ' + ('Firebase project ' + board['project'] if board.get('project') else 'off (no "board" in web/site.json)'))

if __name__ == '__main__': main()
