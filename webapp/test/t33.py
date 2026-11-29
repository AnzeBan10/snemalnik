# Trak z delom: gumb za skrčenje v utripajočo piko, samodejno skrčenje, dotik na piko, vlečenje pike, konec dela
import asyncio, json, os
from playwright.async_api import async_playwright
URL = 'file://' + os.path.abspath(os.path.join(os.path.dirname(__file__), '..', 'snemalnik.html'))
async def main():
    res = []
    ok = lambda n, c, extra='': (res.append(bool(c)), print(('PASS ' if c else 'FAIL ') + n + (' ' + str(extra)[:300] if extra and not c else '')))
    gate = asyncio.Event()
    async def gh(route):
        if route.request.method == 'GET': return await route.fulfill(status=200, content_type='application/json', body=json.dumps({'models': [{'name': 'models/gemini-3.5-flash', 'supportedGenerationMethods': ['generateContent']}]}))
        await gate.wait()
        return await route.fulfill(status=200, content_type='application/json', body=json.dumps({'candidates': [{'content': {'parts': [{'text': '# Novo\n\nNovo besedilo.'}]}, 'finishReason': 'STOP'}]}))
    async with async_playwright() as p:
        b = await p.chromium.launch(executable_path='/usr/bin/google-chrome', headless=True, args=['--no-sandbox'])
        ctx = await b.new_context(viewport={'width': 412, 'height': 915}); await ctx.route('**/generativelanguage.googleapis.com/**', gh)
        pg = await ctx.new_page(); errs = []; pg.on('pageerror', lambda e: errs.append(str(e)))
        await pg.goto(URL); await pg.wait_for_timeout(1500)
        await pg.evaluate("S.gkey='AIzaTESTTESTTESTTESTTESTTEST'; S.narrAuto=false; saveS()")
        nid = await pg.evaluate("async () => { const n = newNote({ title: 'A', md: '# A\\n\\nStaro.' }); await DB.putNote(n); return n.id; }")
        await pg.evaluate("id => go('#note/' + id)", nid); await pg.wait_for_function("cur==='note' && N.note && N.note.id", timeout=3000)
        await pg.evaluate("aiEdit('Popravi'); 0"); await pg.wait_for_selector('#dlg .spin', timeout=3000)
        await pg.click('#dlg .dbtns button:last-child'); await pg.wait_for_timeout(150)
        ok('after Skrij: bar visible, dot hidden', await pg.is_visible('#jobs .jb') and await pg.is_hidden('#jobdot'))
        ok('bar has minimize button', await pg.is_visible('#jobs .jb .jm svg'))
        # 1) gumb za skrčenje
        await pg.click('#jobs .jb .jm'); await pg.wait_for_timeout(150)
        ok('minimize: bar gone, dot visible', await pg.is_hidden('#jobs') and await pg.is_visible('#jobdot'))
        ok('dot is small (not in the way)', await pg.evaluate("(() => { const r = document.getElementById('jobdot').getBoundingClientRect(); return r.width <= 44 && r.height <= 44; })()"))
        ok('dot blinks (animation running)', await pg.evaluate("getComputedStyle(document.getElementById('jobdot'), '::before').animationName") == 'jdot')
        await pg.screenshot(path='vp/dot.png', clip={'x': 212, 'y': 0, 'width': 200, 'height': 160})
        # 2) dotik na piko: trak se vrne
        await pg.click('#jobdot'); await pg.wait_for_timeout(150)
        ok('tap dot: bar back, dot hidden', await pg.is_visible('#jobs .jb') and await pg.is_hidden('#jobdot'))
        # 3) samodejno skrčenje
        await pg.evaluate("JOBAUTO = 400; JOBMIN = true; jobBar(); JOBMIN = false; jobBar(); 0"); await pg.wait_for_timeout(700)
        ok('auto-collapse after delay', await pg.is_hidden('#jobs') and await pg.is_visible('#jobdot'))
        # 4) vlečenje
        box = await pg.locator('#jobdot').bounding_box(); cx, cy = box['x'] + box['width'] / 2, box['y'] + box['height'] / 2
        await pg.mouse.move(cx, cy); await pg.mouse.down(); await pg.mouse.move(cx - 150, cy + 300, steps=8); await pg.mouse.up(); await pg.wait_for_timeout(150)
        box2 = await pg.locator('#jobdot').bounding_box()
        ok('drag moves the dot', abs(box2['x'] - (box['x'] - 150)) < 12 and abs(box2['y'] - (box['y'] + 300)) < 12, (box, box2))
        ok('drag does not open the bar', await pg.is_hidden('#jobs') and await pg.is_visible('#jobdot'))
        ok('position remembered', await pg.evaluate("!!localStorage.getItem('jobdot')"))
        # 5) konec dela: pika izgine, sporočilo z Odpri
        gate.set(); await pg.wait_for_selector('#jobs .jb.ok', timeout=6000)
        ok('job finished: dot gone, notice shown', await pg.is_hidden('#jobdot') and 'Odpri' in await pg.inner_text('#jobs'))
        ok('no stale state', await pg.evaluate("JOBS.length === 0 && JOBMIN === false && JOBTM === 0"))
        ok('no page errors', not errs, errs)
        await b.close()
    print('RESULT', sum(res), '/', len(res))
asyncio.run(main())
