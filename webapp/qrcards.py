# QR kartice za Android, iPhone in računalnik z zapisano različico (site/qr-android.png, qr-iphone.png, qr-racunalnik.png). Zaženi po dvigu različice: python3 qrcards.py
import re, pathlib, segno
from PIL import Image, ImageDraw, ImageFont
here = pathlib.Path(__file__).parent; site = here.parent / 'site'
ver = re.search(r"versionName\s+'([^']+)'", (here.parent / 'app/build.gradle').read_text()).group(1)
FD = '/usr/share/fonts/opentype/inter/Inter-'
f = lambda sz, w: ImageFont.truetype(FD + w + '.otf', sz)
GREY = (143, 143, 148); INK = (28, 28, 30)
CARDS = [('android', 'ANDROID', 'Samsung, Pixel, Xiaomi ...', 'Prenesi, odpri, dovoli namestitev', 'https://anzeban10.github.io/snemalnik/namesti.html#android', (15, 118, 110)),
         ('iphone', 'iPHONE', 'iPhone in iPad (Safari)', 'Deli > Dodaj na začetni zaslon', 'https://anzeban10.github.io/snemalnik/namesti.html#ios', (29, 78, 216)),
         ('racunalnik', 'RAČUNALNIK', 'Windows, Mac, Linux (Chrome, Edge)', 'V Chromu ali Edgeu klikni ikono za namestitev', 'https://anzeban10.github.io/snemalnik/', (71, 85, 105))]
for name, plat, sub, how, url, col in CARDS:
    im = Image.new('RGB', (1200, 1650), (255, 255, 255)); d = ImageDraw.Draw(im); cx = 600
    d.rounded_rectangle((40, 40, 1160, 1610), 70, outline=col, width=6)
    d.text((cx, 150), 'SnemalniZapiski', font=f(84, 'Bold'), fill=col, anchor='mm')
    t = 'Različica ' + ver; tw = d.textlength(t, font=f(38, 'SemiBold')); d.rounded_rectangle((cx - tw / 2 - 30, 213, cx + tw / 2 + 30, 272), 30, outline=col, width=4); d.text((cx, 243), t, font=f(38, 'SemiBold'), fill=col, anchor='mm')
    pw = d.textlength(plat, font=f(66, 'Bold')); d.rounded_rectangle((cx - pw / 2 - 40, 300, cx + pw / 2 + 40, 395), 48, fill=col); d.text((cx, 350), plat, font=f(66, 'Bold'), fill=(255, 255, 255), anchor='mm')
    d.text((cx, 445), sub, font=f(40, 'Regular'), fill=GREY, anchor='mm')
    m = segno.make(url, error='m').matrix; n = len(m); c = 21; x0 = (1200 - n * c) // 2; y0 = 538
    for y, r in enumerate(m):
        for x, v in enumerate(r):
            if v: d.rectangle((x0 + x * c, y0 + y * c, x0 + (x + 1) * c - 1, y0 + (y + 1) * c - 1), fill=col)
    d.text((cx, 1365), 'Povezava za računalnik' if name == 'racunalnik' else 'Skeniraj s kamero telefona', font=f(56, 'Bold'), fill=INK, anchor='mm')
    d.text((cx, 1432), how, font=f(38, 'Regular'), fill=GREY, anchor='mm')
    d.text((cx, 1553), url.replace('https://', ''), font=f(32, 'Regular'), fill=GREY, anchor='mm')
    im.save(site / f'qr-{name}.png', optimize=True); print(name, ver, im.size)
