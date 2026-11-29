import asyncio, os, json
from playwright.async_api import async_playwright
URL = 'file://' + os.path.abspath('../snemalnik.html')
async def main():
    res = []
    ok = lambda n, c, extra='': (res.append(bool(c)), print(('PASS ' if c else 'FAIL ') + n + (' ' + str(extra)[:300] if extra and not c else '')))
    async with async_playwright() as p:
        b = await p.chromium.launch(executable_path='/usr/bin/google-chrome', headless=True, args=['--no-sandbox'])
        pg = await (await b.new_context(viewport={'width': 390, 'height': 800})).new_page(); errs = []; pg.on('pageerror', lambda e: errs.append(str(e)))
        await pg.add_init_script("localStorage.setItem('snem_chats', JSON.stringify([{id:'c1',title:'Fotosinteza',ts:Date.now(),src:{k:'none',id:''},mode:'teacher',msgs:[{r:'u',t:'Kaj je fotosinteza?'},{r:'m',t:'Proces.'}]},{id:'c2',title:'Celica',ts:Date.now()-1e6,src:{k:'none',id:''},mode:'teacher',msgs:[{r:'u',t:'Celica?'},{r:'m',t:'Osnovna enota.'}]}]))")
        await pg.goto(URL); await pg.wait_for_timeout(1500)
        await pg.evaluate("go('#ai'); aiNew()"); await pg.wait_for_timeout(600)
        ok('history button in AI header', await pg.evaluate("!!$('#ai-hist') && $('#ai-hist').offsetParent !== null"))
        ok('recent list shown on empty AI screen', await pg.evaluate("!$('#ai-recent').hidden && $$('#ai-recent .lrow').length === 2"), await pg.evaluate("$('#ai-recent').innerText"))
        await pg.screenshot(path='vp/ai_recent.png')
        await pg.evaluate("$('#ai-recent .lrow').click()"); await pg.wait_for_timeout(500)
        ok('tap opens the old chat', await pg.evaluate("A.id === 'c1' && A.msgs.length === 2 && !$('#ai-msgs').hidden"), await pg.evaluate("A.id"))
        await pg.evaluate("$('#ai-hist').click()"); await pg.wait_for_timeout(300)
        t = await pg.evaluate("$('#dlg').innerText")
        ok('header button opens the history dialog', 'Zgodovina pogovorov' in t and 'fotosinteza' in t and 'Celica' in t, t)
        ok('no page errors', not errs, errs)
        await b.close()
    print('RESULT', sum(res), '/', len(res))
asyncio.run(main())
