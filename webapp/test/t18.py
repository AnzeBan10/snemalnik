# Zapiski iz fotografij: omejitev 20 strani, zmanjšanje slik za Gemini (največ ~20 MB na zahtevo)
import asyncio, json, sys, os
from playwright.async_api import async_playwright
URL = 'file:///home/claude/snemalnik/webapp/snemalnik.html'
async def main():
    res = []
    ok = lambda n, c, extra='': (res.append(bool(c)), print(('PASS ' if c else 'FAIL ') + n + (' ' + str(extra)[:300] if extra and not c else '')))
    reqs = []
    async def gh(route):
        r = route.request
        if r.method == 'GET': return await route.fulfill(status=404, content_type='application/json', body='{}')
        body = json.loads(r.post_data or '{}'); parts = body['contents'][0]['parts']
        reqs.append({'n': sum(1 for p in parts if 'inlineData' in p), 'len': [len(p['inlineData']['data']) for p in parts if 'inlineData' in p], 'size': len(r.post_data or '')})
        return await route.fulfill(status=200, content_type='application/json', body=json.dumps({'candidates': [{'content': {'parts': [{'text': '# Zapiski iz slik\n\nVsebina strani.'}]}, 'finishReason': 'STOP'}]}))
    async with async_playwright() as p:
        b = await p.chromium.launch(executable_path='/usr/bin/google-chrome', headless=True, args=['--no-sandbox'])
        for case in ('real', 'fat'):
            ctx = await b.new_context(viewport={'width': 412, 'height': 915}); await ctx.route('**/generativelanguage.googleapis.com/**', gh)
            pg = await ctx.new_page(); errs = []; pg.on('pageerror', lambda e: errs.append(str(e)))
            await pg.goto(URL); await pg.wait_for_timeout(500)
            await pg.evaluate("S.gkey='AIzaTESTTESTTESTTESTTESTTEST'; S.narrAuto=false; saveS()")
            if case == 'fat':   # slike, ki bi presegle mejo: preveri, da se zmanjšajo
                await pg.evaluate("window.__sides = []; imgPrep = async function (b, side = 1800) { window.__sides.push(side); return { b64: 'A'.repeat(side >= 1500 ? 1000000 : 200000), thumb: 'x' }; }; 0")
            reqs.clear()
            mk = """async n => { const out = []; for (let i = 0; i < n; i++) { const c = document.createElement('canvas'); c.width = 1200; c.height = 900; const g = c.getContext('2d');
                g.fillStyle = '#fff'; g.fillRect(0, 0, 1200, 900); g.fillStyle = '#222'; for (let k = 0; k < 18; k++) g.fillRect(60, 60 + k * 45, 400 + (i * 37 + k * 53) % 600, 14);
                out.push(await new Promise(r => c.toBlob(r, 'image/jpeg', 0.9))); } return out; }"""
            await pg.evaluate("window.__f = (" + mk + ")(22)")
            await pg.evaluate("window.__f.then(f => { noteFromImages(f); return 0; })"); await pg.wait_for_timeout(600)
            ok(case + ': opozorilo o 20 straneh', 'prvih 20' in await pg.inner_text('#toast'), await pg.inner_text('#toast'))
            await pg.get_by_text('Začni', exact=True).click()
            await pg.wait_for_function("location.hash.startsWith('#note/')", timeout=40000)
            ok(case + ': poslanih natanko 20 slik', len(reqs) == 1 and reqs[0]['n'] == 20, reqs)
            ok(case + ': zahteva pod 20 MB', reqs and reqs[0]['size'] < 19e6, reqs and reqs[0]['size'])
            nimg = await pg.evaluate("DB.notes().then(a => a[0].imgs.length)")
            ok(case + ': zapisek ima 20 sličic', nimg == 20, nimg)
            if case == 'fat':
                ok('fat: prvi poskus 1500, nato zmanjšano na 1200', await pg.evaluate("window.__sides.filter(s => s === 1500).length") == 20 and await pg.evaluate("window.__sides.filter(s => s === 1200).length") == 20, await pg.evaluate("window.__sides.length"))
                ok('fat: poslane so zmanjšane slike', reqs[0]['len'][0] == 200000, reqs[0]['len'][:2])
            ok(case + ': brez napak', not errs, errs)
        await b.close()
    print('RESULT', sum(res), '/', len(res))
asyncio.run(main())
