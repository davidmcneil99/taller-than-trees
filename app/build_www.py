#!/usr/bin/env python3
"""Assemble the offline copy of the game that the phone app carries: the game's own files, the 3D engine and
the two fonts, with nothing left to fetch from the internet.

    python3 app/build_www.py            (run from the project folder; writes app/www)"""
import os, sys
sys.path.insert(0, os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), 'tools'))
from bundle import ROOT, bundle, tally

WWW = os.path.join(ROOT, 'app', 'www')

def main():
    # inside the app nothing is downloaded: if the game cannot start, the likely cause on a phone is a system web
    # view that has not been updated for years
    html, faces = bundle(WWW,
        'It draws in 3D and needs WebGL, which this phone is not providing.',
        'The web view built into this phone is too old to run it. Update Android System WebView and Chrome in the Play Store, then open the game again.')
    open(os.path.join(WWW, 'index.html'), 'w').write(html)
    print('www: %d files, %.2f MB, %d font faces' % (*tally(WWW), faces))

if __name__ == '__main__': main()
