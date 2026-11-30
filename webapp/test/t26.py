import asyncio, os, json, cv2, numpy as np
from playwright.async_api import async_playwright
URL = 'file://' + os.path.abspath('../snemalnik.html')
VJ = 'https://anzeban10.github.io/snemalnik/version.json'
async def main():
    res = []
    ok = lambda n, c, extra='': (res.append(bool(c)), print(('PASS ' if c else 'FAIL ') + n + (' ' + str(extra)[:300] if extra and not c else '')))
    state = {'v': '99.0', 'status': 200, 'hits': 0}
    async def route(r):
        state['hits'] += 1
        if state['status'] != 200: await r.fulfill(status=state['status'], body='x'); return
        await r.fulfill(status=200, content_type='application/json', headers={'access-control-allow-origin': '*'}, body=json.dumps({'force': False, 'v': state['v'], 'apk': 'https://example.com/a.apk', 'notes': ['Prva novost', 'Druga novost']}))
    async with async_playwright() as p:
        b = await p.chromium.launch(executable_path='/usr/bin/google-chrome', headless=True, args=['--no-sandbox'])
        ctx = await b.new_context(viewport={'width': 390, 'height': 800}); await ctx.route(VJ + '*', route)
        pg = await ctx.new_page(); errs = []; pg.on('pageerror', lambda e: errs.append(str(e)))
        await pg.goto(URL); await pg.wait_for_timeout(500)
        ver = await pg.evaluate("APP_VER")
        ok('APP_VER is set', ver and ver != '__VER__', ver)
        ok('verCmp', await pg.evaluate("[verCmp('4.0','3.9'), verCmp('3.10','3.9'), verCmp('4.0','4.0.0'), verCmp('3.9','4.0'), verCmp('4.0.1','4.0')]") == [1, 1, 0, -1, 1])
        dl = lambda: pg.evaluate("$('#ov').hidden ? '' : $('#dlg').innerText")
        # 1) ročno preverjanje: novejša različica
        await pg.evaluate("updCheck(true); 0"); await pg.wait_for_timeout(500)
        t = await dl()
        ok('manual: dialog for newer version', 'Nova različica 99.0' in t and 'Prva novost' in t and 'Druga novost' in t, t)
        ok('PWA button is Osveži', 'Osveži' in t and 'Posodobi' not in t, t)
        await pg.screenshot(path='vp/upd_dlg.png')
        # Povezave in QR
        await pg.evaluate("[...document.querySelectorAll('#dlg .tbtn')].find(b => b.textContent === 'Povezave in QR').click()"); await pg.wait_for_timeout(300)
        n = await pg.evaluate("document.querySelectorAll('#dlg .inst').length")
        ok('install dialog has 3 sections', n == 3, n)
        urls = await pg.evaluate("[...document.querySelectorAll('#dlg .inst input')].map(i => i.value)")
        ok('links correct', urls == ['https://anzeban10.github.io/snemalnik/', 'https://anzeban10.github.io/snemalnik/namesti.html#android', 'https://anzeban10.github.io/snemalnik/namesti.html#ios'], urls)
        await pg.screenshot(path='vp/install_dlg.png')
        # QR kode se res skenirajo
        det = cv2.QRCodeDetector(); dec = []
        for i in range(3):
            png = await pg.locator('#dlg .inst svg').nth(i).screenshot()
            img = cv2.imdecode(np.frombuffer(png, np.uint8), 1); img = cv2.resize(img, None, fx=3, fy=3, interpolation=cv2.INTER_NEAREST)
            dec.append(det.detectAndDecode(img)[0])
        ok('QR codes decode to the links', dec == urls, dec)
        # kopiraj / deli / odpri
        await pg.evaluate("window.__c=[]; window.__oe = openExternal; copyText = (t) => window.__c.push(['cp', t]); shareText = (t) => window.__c.push(['sh', t]); openExternal = (u) => window.__c.push(['op', u]); 0")
        for a in ['cp', 'sh', 'op']: await pg.evaluate("a => document.querySelector('#dlg .inst[data-k=ios] [data-a=' + a + ']').click()", a)
        c = await pg.evaluate("window.__c")
        ok('copy/share/open use the iOS link', [x[0] for x in c] == ['cp', 'sh', 'op'] and all(urls[2] in x[1] for x in c), c)
        await pg.evaluate("closeDlg()")
        # 2) ista različica
        state['v'] = ver
        await pg.evaluate("updCheck(true); 0"); await pg.wait_for_timeout(500)
        ok('manual: up to date, no dialog', await dl() == '' and 'najnovejšo' in await pg.evaluate("$('#toast').textContent"))
        # 3) napaka omrežja
        state['status'] = 500
        await pg.evaluate("updCheck(true); 0"); await pg.wait_for_timeout(500)
        ok('manual: failure toast', 'ni uspelo' in await pg.evaluate("$('#toast').textContent"))
        state['status'] = 200; state['v'] = '99.0'
        # 4) samodejno: prikaže, Pozneje molči
        await pg.evaluate("localStorage.removeItem('snem_upd'); updCheck(false); 0"); await pg.wait_for_timeout(500)
        ok('auto: dialog shown', 'Nova različica' in await dl())
        await pg.evaluate("[...document.querySelectorAll('#dlg .tbtn')].find(b => b.textContent === 'Pozneje').click()")
        await pg.evaluate("localStorage.setItem('snem_upd', JSON.stringify(Object.assign(JSON.parse(localStorage.getItem('snem_upd')), {at: 0}))); updCheck(false); 0"); await pg.wait_for_timeout(500)
        ok('auto: Pozneje stays quiet', await dl() == '')
        h = state['hits']; await pg.evaluate("updCheck(false, true); 0"); await pg.wait_for_timeout(300)
        ok('auto: on return to the app not more than once per 30 min', state['hits'] == h)
        await pg.evaluate("localStorage.removeItem('snem_upd'); R.state = 'rec'; updCheck(false); 0"); await pg.wait_for_timeout(500)
        ok('auto: silent while recording', await dl() == '')
        await pg.evaluate("R.state = 'idle'")
        # 5) Android: Posodobi odpre APK
        await pg.evaluate("openExternal = window.__oe; window.Android = { openUrl: u => { window.__u = u; }, clipboardSet: () => { }, shareText: () => { } }; localStorage.removeItem('snem_upd'); updCheck(true); 0"); await pg.wait_for_timeout(500)
        t = await dl()
        ok('Android: Posodobi + steps', 'Posodobi' in t and 'Namesti' in t, t)
        await pg.evaluate("[...document.querySelectorAll('#dlg .tbtn')].find(b => b.textContent === 'Posodobi').click()")
        ok('Android: opens apk link', await pg.evaluate("window.__u") == 'https://example.com/a.apk')
        await pg.evaluate("installDlg()")
        first = await pg.evaluate("document.querySelector('#dlg .inst').dataset.k")
        ok('Android: own platform first', first == 'android', first)
        await pg.evaluate("closeDlg()")
        # 6) nastavitve
        await pg.evaluate("settingsDlg()")
        t = await dl()
        ok('settings has both entries', 'Namesti in deli' in t and 'Preveri posodobitve' in t, t)
        ok('no page errors', not errs, errs)
        await b.close()
    print('RESULT', sum(res), '/', len(res))
asyncio.run(main())
