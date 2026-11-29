import asyncio, os
from playwright.async_api import async_playwright
URL = 'file://' + os.path.abspath('../snemalnik.html')
MP4 = os.path.abspath('../../site/video/gemini-kljuc.mp4')
async def main():
    res = []
    ok = lambda n, c, extra='': (res.append(bool(c)), print(('PASS ' if c else 'FAIL ') + n + (' ' + str(extra)[:300] if extra and not c else '')))
    async with async_playwright() as p:
        b = await p.chromium.launch(executable_path='/usr/bin/google-chrome', headless=True, args=['--no-sandbox', '--autoplay-policy=no-user-gesture-required'])
        ctx = await b.new_context(viewport={'width': 390, 'height': 800})
        async def vid(r): await r.fulfill(status=200, content_type='video/mp4', body=open(MP4, 'rb').read(), headers={'access-control-allow-origin': '*'})
        await ctx.route('**/video/gemini-kljuc.mp4', vid)
        pg = await ctx.new_page(); errs = []; pg.on('pageerror', lambda e: errs.append(str(e)))
        await pg.goto(URL); await pg.wait_for_timeout(1500)
        # iz navodil za ključ
        await pg.evaluate("aiSetupDlg('Za to potrebuješ ključ.')"); await pg.wait_for_timeout(200)
        await pg.evaluate("document.querySelector('#dlg [data-a=video]').click()"); await pg.wait_for_timeout(1200)
        d = await pg.evaluate("(() => { const v = document.querySelector('#dlg video'); return v ? [v.readyState, v.duration, v.src.slice(-22), v.videoWidth] : null })()")
        ok('PWA: video dialog plays inside the app', d and d[0] >= 1 and 50 < d[1] < 60 and d[3] == 720, d)
        await pg.screenshot(path='vp/video_dlg.png')
        t = await pg.evaluate("$('#dlg').innerText")
        ok('dialog has close and browser buttons', 'ZAPRI' in t.upper() and 'ODPRI V BRSKALNIKU' in t.upper(), t)
        await pg.evaluate("window.__v = document.querySelector('#dlg video'); [...document.querySelectorAll('#dlg .tbtn')].find(b => b.textContent === 'Zapri').click()"); await pg.wait_for_timeout(200)
        ok('Zapri stops the video', await pg.evaluate("window.__v.paused && !window.__v.getAttribute('src')"))
        # Android: blob
        await pg.evaluate("window.Android = {}; videoDlg(); 0"); await pg.wait_for_timeout(1500)
        d = await pg.evaluate("(() => { const v = document.querySelector('#dlg video'); return [v.src.slice(0, 5), v.readyState, v.duration] })()")
        ok('Android: video via blob, seekable', d[0] == 'blob:' and d[1] >= 1 and 50 < d[2] < 60, d)
        await pg.evaluate("document.querySelector('#dlg video').currentTime = 20"); await pg.wait_for_timeout(300)
        ok('seeking works', 19 < await pg.evaluate("document.querySelector('#dlg video').currentTime") < 22)
        await pg.evaluate("closeDlg()")
        # brez videa: sporočilo
        await ctx.unroute('**/video/gemini-kljuc.mp4')
        await pg.evaluate("window.Android = undefined; videoDlg(); 0"); await pg.wait_for_timeout(1500)
        t = await pg.evaluate("$('#dlg').innerText")
        ok('missing video shows message', 'potrebuje internet' in t, t)
        await pg.evaluate("closeDlg(); settingsDlg()"); await pg.wait_for_timeout(200)
        ok('settings has video entry', 'Video: kako dobiš AI ključ' in await pg.evaluate("$('#dlg').innerText"))
        ok('no page errors', not [e for e in errs if 'video' not in e.lower()], errs)
        await b.close()
    print('RESULT', sum(res), '/', len(res))
asyncio.run(main())
