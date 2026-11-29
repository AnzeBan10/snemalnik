# Ustvari src/qr.js: QR kode za povezave (SVG pot), da so v aplikaciji brez interneta. Zaženi samo, če se povezave spremenijo.
import segno, pathlib
BASE = 'https://anzeban10.github.io/snemalnik/'
LINKS = {
    'android': BASE + 'namesti.html#android',
    'ios': BASE + 'namesti.html#ios',
    'pc': BASE,
}
def path(url):
    m = [list(r) for r in segno.make(url, error='m', micro=False).matrix]
    n = len(m); d = []
    for y, r in enumerate(m):
        x = 0
        while x < n:
            if r[x]:
                s = x
                while x < n and r[x]: x += 1
                d.append(f'M{s} {y}h{x - s}v1h-{x - s}z')
            else: x += 1
    return n, ''.join(d)
out = {k: dict(url=u, n=path(u)[0], d=path(u)[1]) for k, u in LINKS.items()}
import json
(pathlib.Path(__file__).parent / 'src/qr.js').write_text('/* ustvari webapp/qrgen.py */\nconst QR = ' + json.dumps(out, ensure_ascii=False) + ';\n')
print({k: (v['n'], len(v['d'])) for k, v in out.items()})
