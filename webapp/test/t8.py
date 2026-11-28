# AI zavihek: pogovor, vir, slike, kviz, ključ iz odložišča, trajnost
import asyncio, json, re
from playwright.async_api import async_playwright
URL = 'file:///home/claude/snemalnik/webapp/snemalnik.html'
calls = []
MOCK = r'''
(() => { const st = { clip: '', opened: null }; window.__m = st;
  window.Android = { clipboardGet() { return st.clip; }, clipboardSet(t) { st.copied = t; }, openUrl(u) { st.opened = u; }, recService() {}, keepAwake() {}, saveBegin() { return true; }, saveChunk() { return true; }, saveEnd() { return true; }, saveAbort() {}, shareText() {} };
})();
'''
def gem(text): return {"candidates": [{"content": {"parts": [{"text": text}]}, "finishReason": "STOP"}]}
async def handler(route):
    req = route.request; url = req.url
    if 'generativelanguage' in url:
        if route.request.method == 'GET': return await route.fulfill(status=404, content_type='application/json', body='{}')   # seznam modelov: rezervni modeli
        _orig = route.fulfill
        async def _ful(**kw):
            if 'streamGenerateContent' in url and kw.get('status') == 200:
                d = json.loads(kw['body']); c = d['candidates'][0]; t = c['content']['parts'][0]['text']
                h = max(1, len(t) // 2); c1 = {'candidates': [{'content': {'parts': [{'text': t[:h]}]}}]}
                c2 = {'candidates': [{'content': {'parts': [{'text': t[h:]}]}, 'finishReason': 'STOP', **({'groundingMetadata': c['groundingMetadata']} if 'groundingMetadata' in c else {})}]}
                kw['content_type'] = 'text/event-stream'; kw['body'] = 'data: ' + json.dumps(c1) + '\r\n\r\n' + 'data: ' + json.dumps(c2) + '\r\n\r\n'
            await _orig(**kw)
        route.fulfill = _ful
        body = json.loads(req.post_data); key = re.search(r'key=([^&]+)', url).group(1)
        contents = body['contents']; sysi = (body.get('systemInstruction') or {}).get('parts', [{}])[0].get('text', '')
        last = contents[-1]['parts'][-1].get('text', '')
        calls.append({'n': len(contents), 'roles': [c['role'] for c in contents], 'sys': sysi, 'last': last, 'img': any('inlineData' in p for c in contents for p in c['parts']), 'key': key})
        if 'SLOW' in last: await asyncio.sleep(3)
        if 'V redu' in last: return await route.fulfill(status=200, content_type='application/json', body=json.dumps(gem('V redu')))
        if 'Preveri moje znanje' in last: return await route.fulfill(status=200, content_type='application/json', body=json.dumps(gem('**Vprašanje 1:** Kje poteka Calvinov cikel?')))
        return await route.fulfill(status=200, content_type='application/json', body=json.dumps(gem('# Odgovor\n\nFotosinteza poteka v **kloroplastih**.\n\n- svetlobna faza\n- Calvinov cikel')))
    await route.continue_()
async def main():
    res = []
    ok = lambda n, c, extra='': (res.append(bool(c)), print(('PASS ' if c else 'FAIL ') + n + (' ' + str(extra) if extra and not c else '')))
    async with async_playwright() as p:
        b = await p.chromium.launch(executable_path='/usr/bin/google-chrome', headless=True, args=['--no-sandbox'])
        ctx = await b.new_context(viewport={'width': 412, 'height': 915}, device_scale_factor=2, is_mobile=True, has_touch=True)
        await ctx.add_init_script(MOCK)
        pg = await ctx.new_page(); errs = []
        pg.on('pageerror', lambda e: errs.append(str(e)))
        await pg.route('**/*', handler)
        await pg.goto(URL); await pg.wait_for_timeout(500)
        shot = lambda n: pg.screenshot(path=f'test/vp/{n}.png')
        ok('three tabs', await pg.locator('#tabs button').count() == 3)
        await pg.click('#tabs button[data-tab=ai]'); await pg.wait_for_timeout(400)
        ok('AI tab open', await pg.evaluate("cur==='ai'") and await pg.locator('#s-ai.on').count() == 1)
        ok('tab highlighted', await pg.evaluate("document.querySelector('#tabs button[data-tab=ai]').classList.contains('on')"))
        ok('key card visible without key', await pg.locator('#ai-key').is_visible())
        await shot('80_ai_nokey')
        # brez ključa: pošiljanje odpre navodila
        await pg.fill('#ai-ta', 'Pozdravljeni'); await pg.click('#ai-send'); await pg.wait_for_timeout(300)
        ok('setup dialog without key', 'Vklopi brezplačni AI' in await pg.inner_text('#dlg h2'))
        await shot('81_ai_setup')
        ok('no AI call without key', len(calls) == 0)
        await pg.keyboard.press('Escape')
        # samodejna zaznava ključa iz odložišča
        await pg.click('#ai-key-b'); await pg.wait_for_timeout(200)
        ok('opens AI Studio', 'aistudio.google.com' in (await pg.evaluate('__m.opened') or ''))
        await pg.evaluate("__m.clip='AIzaSyDEMOKEY0123456789abcdefghijklmnop'")
        await pg.evaluate("document.dispatchEvent(new Event('visibilitychange'))"); await pg.wait_for_timeout(1800)
        ok('key auto-saved', await pg.evaluate("S.gkey.startsWith('AIzaSyDEMOKEY')"))
        ok('key tested with gemini', any(c['last'] == 'Odgovori samo z besedo: V redu' for c in calls))
        ok('key card hidden after', not await pg.locator('#ai-key').is_visible())
        await pg.evaluate("__m.clip='nekaj drugega'")
        # vir: zapisek
        await pg.evaluate("""async () => { const n = newNote({title:'Fotosinteza', md:'# Fotosinteza\\n\\nPoteka v kloroplastih.'}); await DB.putNote(n); window.__nid = n.id; await DB.putNote(newNote({title:'Zgodovina', md:'# Zgodovina\\n\\nLeta 1914.'})); }""")
        await pg.click('#ai-srcb'); await pg.wait_for_timeout(300)
        items = await pg.eval_on_selector_all('#dlg .lrow', 'e=>e.map(x=>x.innerText.replace(/\\n/g," "))'); print(items)
        ok('source list', len(items) == 4 and 'Vsi moji zapiski' in items[1])
        await pg.click('#dlg .lrow >> text=Fotosinteza'); await pg.wait_for_timeout(300)
        ok('source chip', 'Vir: Fotosinteza' in await pg.inner_text('#ai-srcb'))
        # pogovor
        calls.clear()
        await pg.fill('#ai-ta', 'Kje poteka fotosinteza?'); await pg.click('#ai-send'); await pg.wait_for_timeout(1200)
        ok('answer rendered', 'kloroplastih' in await pg.inner_text('#ai-msgs') and await pg.locator('#ai-msgs .bub.m h1').count() == 1)
        c = calls[-1]; ok('system has source + persona', 'učitelj' in c['sys'] and 'Poteka v kloroplastih' in c['sys'] and 'Leta 1914' not in c['sys'])
        ok('first request 1 turn user', c['roles'] == ['user'])
        await shot('82_ai_chat')
        await pg.fill('#ai-ta', 'Pojasni še Calvinov cikel'); await pg.click('#ai-send'); await pg.wait_for_timeout(1200)
        c = calls[-1]; ok('multi-turn history', c['roles'] == ['user', 'model', 'user'], c['roles'])
        # shrani kot zapisek
        n0 = await pg.evaluate("DB.notes().then(a=>a.length)")
        await pg.locator('#ai-msgs .bub.m').first.locator('[data-a=note]').click(); await pg.wait_for_timeout(300)
        ok('answer saved as note', await pg.evaluate("DB.notes().then(a=>a.length)") == n0 + 1)
        # slika
        await pg.click('#ai-att'); await pg.wait_for_timeout(200)
        async with pg.expect_file_chooser() as fc:
            await pg.click('#menu button:nth-child(2)')
        await (await fc.value).set_files('/tmp/page1.jpg'); await pg.wait_for_timeout(800)
        ok('pending image thumb', await pg.locator('#ai-pend .pth').count() == 1)
        await shot('83_ai_img_pending')
        await pg.fill('#ai-ta', 'Preberi, kaj piše na sliki'); await pg.click('#ai-send'); await pg.wait_for_timeout(1500)
        ok('image sent as inlineData', calls[-1]['img'])
        ok('user bubble shows image', await pg.locator('#ai-msgs .bub.u img').count() == 1)
        ok('pending cleared', await pg.locator('#ai-pend .pth').count() == 0)
        # kviz
        await pg.click('#ai-more'); await pg.click('#menu button:nth-child(1)'); await pg.wait_for_timeout(300)  # Nov pogovor
        ok('new chat clears', await pg.locator('#ai-msgs .bub').count() == 0 and await pg.locator('#ai-empty').is_visible())
        await shot('84_ai_empty_key')
        await pg.click('#ai-act-quiz'); await pg.wait_for_timeout(1200)
        ok('quiz sent with source', 'Preveri moje znanje' in calls[-1]['last'] and 'Poteka v kloroplastih' in calls[-1]['sys'])
        ok('quiz question shown', 'Calvinov' in await pg.inner_text('#ai-msgs'))
        await shot('85_ai_quiz')
        # trajnost
        await pg.reload(); await pg.wait_for_timeout(600)
        await pg.evaluate("go('#ai', true)"); await pg.wait_for_timeout(400)
        ok('chat persisted', await pg.locator('#ai-msgs .bub').count() >= 2 and 'Vir: Fotosinteza' in await pg.inner_text('#ai-srcb'))
        # preklic
        await pg.fill('#ai-ta', 'SLOW vprašanje'); await pg.click('#ai-send'); await pg.wait_for_timeout(400)
        ok('typing indicator', await pg.locator('#ai-msgs .typing').count() == 1)
        ok('send turns to stop', await pg.evaluate("document.getElementById('ai-send').classList.contains('stop')"))
        await pg.click('#ai-send'); await pg.wait_for_timeout(500)
        ok('cancelled', await pg.locator('#ai-msgs .bub.e').count() == 1 and not await pg.evaluate('A.busy'))
        # hitra dejanja
        await pg.evaluate("A.msgs=[]; saveChat(); renderAi()"); await pg.wait_for_timeout(200)
        await pg.click('#ai-sugg button:nth-child(1)'); await pg.wait_for_timeout(1200)
        ok('suggestion sends', 'Razloži mi snov preprosto' in calls[-1]['last'])
        await pg.evaluate("A.msgs=[]; saveChat(); renderAi()")
        await pg.click('#ai-act-src'); await pg.wait_for_timeout(300); ok('source action opens picker', 'Izberi vir' in await pg.inner_text('#dlg h2')); await pg.keyboard.press('Escape')
        # široki zasloni
        await pg.set_viewport_size({'width': 1366, 'height': 768}); await pg.wait_for_timeout(400)
        vis = await pg.evaluate("[...document.querySelectorAll('.screen')].filter(s=>s.offsetParent!==null).map(s=>s.id)")
        ok('wide: side + AI visible', set(vis) == {'s-list', 's-ai'}, vis)
        await pg.click('#tabs button[data-tab=notes]'); await pg.wait_for_timeout(300)
        vis = await pg.evaluate("[...document.querySelectorAll('.screen')].filter(s=>s.offsetParent!==null).map(s=>s.id)")
        ok('wide: switch side tab keeps AI', set(vis) == {'s-notes', 's-ai'}, vis)
        await shot('86_ai_wide')
        for w, h in [(320, 568), (915, 412), (768, 1024)]:
            await pg.set_viewport_size({'width': w, 'height': h}); await pg.wait_for_timeout(300)
            await pg.evaluate("go('#ai', true)"); await pg.wait_for_timeout(300)
            ov = await pg.evaluate("document.documentElement.scrollWidth <= innerWidth + 1")
            ok(f'{w}x{h}: no overflow', ov); await shot(f'87_ai_{w}x{h}')
            r = await pg.evaluate("(()=>{const r=document.querySelector('#ai-send').getBoundingClientRect();return {b:r.bottom,r:r.right}})()")
            ok(f'{w}x{h}: send button inside', r['b'] <= h + 1 and r['r'] <= w + 1, r)
        ok('no page errors', not errs, errs)
        await b.close()
    print('RESULT', sum(res), '/', len(res))
asyncio.run(main())
