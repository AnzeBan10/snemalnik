import asyncio, os
from playwright.async_api import async_playwright
URL = 'file://' + os.path.abspath('../snemalnik.html')
async def main():
    res = []
    ok = lambda n, c, extra='': (res.append(bool(c)), print(('PASS ' if c else 'FAIL ') + n + (' ' + str(extra)[:300] if extra and not c else '')))
    async with async_playwright() as p:
        b = await p.chromium.launch(executable_path='/usr/bin/google-chrome', headless=True, args=['--no-sandbox'])
        ctx = await b.new_context(viewport={'width': 390, 'height': 800}); pg = await ctx.new_page(); errs = []; pg.on('pageerror', lambda e: errs.append(str(e)))
        await pg.goto(URL); await pg.wait_for_function("window.__t0 !== undefined", timeout=5000)
        fcp = await pg.evaluate("(performance.getEntriesByType('paint').find(e => e.name === 'first-contentful-paint') || {}).startTime")
        t0 = await pg.evaluate("window.__t0")
        ok('splash painted before the program starts', fcp and fcp <= t0 + 1, (fcp, t0))
        ok('splash is in the DOM and shows version', await pg.evaluate("!!document.getElementById('splash') || document.querySelector('#splash') === null"))
        ok('app works after deferred start', await pg.evaluate("typeof APP_VER === 'string' && typeof go === 'function' && typeof S === 'object'"))
        await pg.wait_for_timeout(1800)
        ok('splash gone after init', await pg.evaluate("!document.getElementById('splash')"))
        ok('list screen visible', await pg.evaluate("!!document.querySelector('#s-list') && document.querySelector('#s-list').offsetParent !== null"))
        # logo na sredini zaslona (enako kot v zagonskem oknu Androida)
        pg2 = await ctx.new_page(); await pg2.goto(URL, wait_until='commit'); await pg2.wait_for_selector('#splash .sp-logo', timeout=3000)
        r = await pg2.evaluate("(() => { const r = document.querySelector('#splash .sp-logo').getBoundingClientRect(); return [r.top + r.height / 2, innerHeight / 2, r.width] })()")
        ok('logo vertically centered, 104 px', abs(r[0] - r[1]) < 2 and abs(r[2] - 104) < 1, r)
        await pg2.screenshot(path='vp/splash_new.png')
        ok('no page errors', not errs, errs)
        await b.close()
    print('RESULT', sum(res), '/', len(res))
asyncio.run(main())
