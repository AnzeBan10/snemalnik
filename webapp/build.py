# Sestavi spletno aplikacijo (en sam HTML) in jo zapiše:
#  - ../app/src/main/assets/snemalnik.html  (za Android APK)
#  - ../site/index.html                     (za računalnik: PWA na GitHub Pages)
import urllib.parse, pathlib
here = pathlib.Path(__file__).parent
src = here / 'src'
css = (src / 'style.css').read_text()
body = (src / 'body.html').read_text()
js = '\n'.join((src / f).read_text() for f in ['config.js', 'qr.js', 'app1.js', 'app2.js', 'app3a.js', 'app3b.js', 'app3c.js', 'app3d.js', 'app4.js', 'app5.js', 'app6.js', 'app7.js', 'app8.js', 'app9.js', 'app10.js', 'app11.js', 'app12.js', 'app13.js'])
icon = (here / 'icon.svg').read_text()
import re
ver = re.search(r"versionName\s+'([^']+)'", (here.parent / 'app/build.gradle').read_text()).group(1)   # številka različice je samo na enem mestu
body = body.replace('__ICON__', icon.replace('<svg ', '<svg class="sp-logo" aria-hidden="true" ', 1)).replace('__VER__', ver)
js = js.replace('__VER__', ver)
fav = 'data:image/svg+xml,' + urllib.parse.quote(icon)

def page(pwa):
    head_extra = ''
    tail = ''
    if pwa:
        head_extra = '<link rel="manifest" href="manifest.webmanifest">\n<link rel="apple-touch-icon" href="apple-touch-icon.png">\n<meta name="mobile-web-app-capable" content="yes">\n<meta name="apple-mobile-web-app-capable" content="yes">\n<meta name="apple-mobile-web-app-title" content="Zapiski">\n<meta name="apple-mobile-web-app-status-bar-style" content="default">\n'
        tail = "<script>if('serviceWorker' in navigator && !window.Android && location.protocol === 'https:') addEventListener('load', function () { navigator.serviceWorker.register('sw.js').catch(function () { }); });</script>\n"
    return f"""<!DOCTYPE html>
<html lang="sl">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">
<meta name="theme-color" content="#fafafa">
<meta name="color-scheme" content="light">
<title>SnemalniZapiski</title>
<link rel="icon" href="{fav}">
{head_extra}<style>
{css}
</style>
</head>
<body>
{body}
<noscript>Za delovanje je potreben JavaScript.</noscript>
<script type="text/plain" id="app-js">
{js}
</script>
<script>/* najprej se nariše zagonski zaslon, šele nato se zažene program (da je zaslon viden takoj) */
(function () {{ var d = 0; function go() {{ if (d) return; d = 1; var s = document.createElement('script'); s.textContent = document.getElementById('app-js').textContent; document.body.appendChild(s); }}
  requestAnimationFrame(function () {{ setTimeout(go, 0); }}); setTimeout(go, 600); }})();</script>
{tail}</body>
</html>
"""

nam = here.parent / 'site/namesti.html'   # stran z navodili za namestitev pokaže zadnjo različico
if nam.exists():
    t = nam.read_text(); nam.write_text(re.sub(r'<!--VER-->.*?<!--/VER-->', '<!--VER-->' + ver + '<!--/VER-->', t))
apk = here.parent / 'app/src/main/assets/snemalnik.html'
apk.write_text(page(False))
site = here.parent / 'site'
site.mkdir(exist_ok=True)
(site / 'index.html').write_text(page(True))
(here / 'snemalnik.html').write_text(page(False))   # za teste (ni v gitu)
import json
vj = {'v': ver, 'code': int(re.search(r"versionCode\s+(\d+)", (here.parent / 'app/build.gradle').read_text()).group(1)), 'apk': 'https://github.com/AnzeBan10/snemalnik/releases/download/latest/SnemalniZapiski.apk', 'pwa': 'https://anzeban10.github.io/snemalnik/', 'guide': 'https://anzeban10.github.io/snemalnik/namesti.html', 'notes': [l.strip() for l in (here / 'whatsnew.txt').read_text().splitlines() if l.strip()]}
vj['force'] = not (here / 'optional_update').exists()   # nova različica je obvezna; datoteka webapp/optional_update (prazna) jo za to izdajo naredi neobvezno
(site / 'version.json').write_text(json.dumps(vj, ensure_ascii=False))   # aplikacija iz tega ugotovi, da obstaja novejša različica
worker = (here / 'tts/worker.js').read_text()          # slovenski glas: delavec (glas in knjižnice prenese scripts/fetch_voice.sh)
for d in (site / 'tts', here.parent / 'app/src/main/assets/tts'):
    d.mkdir(parents=True, exist_ok=True); (d / 'worker.js').write_text(worker)
vid = site / 'video'                                       # video navodilo: tudi v APK, da deluje brez interneta
if vid.exists():
    import shutil
    d = here.parent / 'app/src/main/assets/video'; d.mkdir(parents=True, exist_ok=True)
    for f in vid.glob('*.mp4'): shutil.copy2(f, d / f.name)
print(len(page(False)), 'bytes')
