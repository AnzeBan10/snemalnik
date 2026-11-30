# Obvezna posodobitev: čez cel zaslon, dokler je ne posodobiš
import asyncio, os, json
from playwright.async_api import async_playwright
URL = 'file://' + os.path.abspath(os.path.join(os.path.dirname(__file__), '..', 'snemalnik.html'))
async def main():
    res = []
    ok = lambda n, c, extra='': (res.append(bool(c)), print(('PASS ' if c else 'FAIL ') + n + (' ' + str(extra)[:300] if extra and not c else '')))
    state = {'v': '9.9', 'force': True, 'off': False}
    async def ver(route):
        if state['off']: return await route.abort()
        d = {'v': state['v'], 'code': 99, 'apk': 'https://github.com/AnzeBan10/snemalnik/releases/download/latest/SnemalniZapiski.apk', 'notes': ['Prva novost', 'Druga novost']}
        if state['force'] is False: d['force'] = False
        return await route.fulfill(status=200, content_type='application/json', body=json.dumps(d), headers={'Access-Control-Allow-Origin': '*'})
    async with async_playwright() as p:
        b = await p.chromium.launch(executable_path='/usr/bin/google-chrome', headless=True, args=['--no-sandbox'])
        async def newpage(init=None):
            ctx = await b.new_context(viewport={'width': 390, 'height': 800}); await ctx.route('**/anzeban10.github.io/snemalnik/version.json*', ver)
            if init: await ctx.add_init_script(init)
            pg = await ctx.new_page(); errs = []; pg.on('pageerror', lambda e: errs.append(str(e)))
            return ctx, pg, errs
        E = lambda pg, js: pg.evaluate(js)
        # 1) nova različica → zaslon čez vse
        ctx, pg, errs = await newpage()
        await pg.goto(URL); await pg.wait_for_selector('#updwall', timeout=6000)
        ok('wall shows the title and versions', 'Aplikacija ima novo verzijo' in await E(pg, "$('#updwall').innerText") and '9.9' in await E(pg, "$('#updwall').innerText"))
        ok('wall lists what is new', 'Prva novost' in await E(pg, "$('#updwall').innerText"))
        ok('wall covers the whole screen', await E(pg, "(() => { const r = $('#updwall').getBoundingClientRect(); return r.width >= innerWidth && r.height >= innerHeight && getComputedStyle($('#updwall')).position === 'fixed'; })()"))
        ok('everything else is inert, wall is not', await E(pg, "[...document.body.children].filter(e => e.dataset.wi).length > 3 && !$('#updwall').inert"))
        ok('tapping through the wall hits the wall (not the app)', await E(pg, "(() => { const e = document.elementFromPoint(innerWidth / 2, innerHeight - 90); return !!(e && e.closest('#updwall')); })()"))
        await pg.keyboard.press('r'); await pg.wait_for_timeout(200)
        ok('keyboard shortcut R does not start recording', await E(pg, "R.state === 'idle' && !E.recording"))
        ok('PWA button says Osveži', 'Osveži' in await E(pg, "$('#uw-go').innerText"))
        await pg.screenshot(path='vp/updwall.png')
        ok('stored need is remembered', (await E(pg, "updGet().need")) == '9.9')
        # 2) brez interneta ob naslednjem zagonu: zaslon še vedno (zapomnjeno)
        state['off'] = True
        await pg.reload(); await pg.wait_for_selector('#updwall', timeout=6000)
        ok('offline restart: wall still shown from the stored state', True)
        # 3) Preveri znova: ko strežnik ne zahteva več novejše različice, zaslon izgine
        state['off'] = False; state['v'] = await E(pg, "APP_VER")
        await pg.click('#uw-re'); await pg.wait_for_timeout(800)
        ok('"Preveri znova" with no newer version removes the wall and restores the app', await E(pg, "!$('#updwall') && [...document.body.children].every(e => !e.inert) && !updGet().need"))
        await ctx.close()
        # 4) neobvezna (force: false) → navaden pogovor
        state.update(v='9.9', force=False, off=False)
        ctx, pg, errs = await newpage(); await pg.goto(URL); await pg.wait_for_timeout(2500)
        ok('force:false: no wall, normal dialog with Pozneje', not await E(pg, "!!$('#updwall')") and 'Nova različica 9.9' in await E(pg, "$('#ov').innerText") and 'pozneje' in (await E(pg, "$('#ov').innerText")).lower(), await E(pg, "JSON.stringify([!!$('#updwall'), $('#ov').innerText.slice(0, 200), updGet()])"))
        await ctx.close()
        # 5) med snemanjem se ne prekine; po koncu se pokaže
        state.update(v='9.9', force=True)
        ctx, pg, errs = await newpage(); await pg.goto(URL); await pg.wait_for_function("typeof R !== 'undefined' && R.state === 'idle'", timeout=5000)
        await pg.evaluate("R.state = 'recording'"); await pg.wait_for_timeout(2300)
        ok('while recording the wall is held back', not await E(pg, "!!$('#updwall')"))
        await pg.evaluate("R.state = 'idle'"); await pg.wait_for_selector('#updwall', timeout=8000)
        ok('after recording the wall appears', True)
        await ctx.close()
        # 6) ista ali starejša različica: nič
        state.update(v='0.1', force=True)
        ctx, pg, errs = await newpage(); await pg.goto(URL); await pg.wait_for_timeout(2300)
        ok('current or older version: no wall', not await E(pg, "!!$('#updwall')") and not await E(pg, "updGet().need"))
        await pg.evaluate("updSet({ need: '0.5', nj: { v: '0.5', notes: [] } }); 0"); await pg.reload(); await pg.wait_for_timeout(2300)
        ok('stale stored need (older than this version) is ignored', not await E(pg, "!!$('#updwall')"))
        await ctx.close()
        # 7) Android: gumb Posodobi odpre APK
        state.update(v='9.9', force=True)
        ctx, pg, errs = await newpage("window.Android = { openUrl: u => { window.__opened = u; } };")
        await pg.goto(URL); await pg.wait_for_selector('#updwall', timeout=6000)
        ok('Android: button says Posodobi', 'Posodobi' in await E(pg, "$('#uw-go').innerText"))
        await pg.click('#uw-go'); await pg.wait_for_timeout(200)
        ok('Android: Posodobi opens the APK download', 'SnemalniZapiski.apk' in (await E(pg, "window.__opened || ''")))
        await pg.screenshot(path='vp/updwall_android.png')
        ok('no page errors', not errs, errs)
        await b.close()
    print('RESULT', sum(res), '/', len(res))
asyncio.run(main())
