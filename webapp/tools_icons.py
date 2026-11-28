# Izdela PNG ikone za PWA iz icon.svg (zažene se ročno; rezultat je v site/).
import pathlib, sys
from playwright.sync_api import sync_playwright
here = pathlib.Path(__file__).parent; out = here.parent / 'site'
jobs = [('icon.svg', 'icon-192.png', 192), ('icon.svg', 'icon-512.png', 512), ('icon.svg', 'apple-touch-icon.png', 180), ('icon-maskable.svg', 'icon-maskable-512.png', 512)]
with sync_playwright() as p:
    b = p.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--no-sandbox'])
    for src, dst, n in jobs:
        pg = b.new_page(viewport={'width': n, 'height': n})
        svg = (here / src).read_text()
        pg.set_content(f'<html><body style="margin:0;background:transparent">{svg.replace("<svg ", f"<svg width=%d height=%d " % (n, n), 1)}</body></html>')
        pg.screenshot(path=str(out / dst), omit_background=True)
        pg.close()
    b.close()
print('ok')
