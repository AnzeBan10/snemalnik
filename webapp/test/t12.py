# Gemini: omejitve kvote -> preskok na naslednji model; jasna sporočila
import asyncio, json, re
from playwright.async_api import async_playwright
URL = 'file:///home/claude/snemalnik/webapp/snemalnik.html'
FAST1 = 'gemini-3.5-flash-lite'; SLOW1 = 'gemini-3.8-flash'
def err429(daily, retry='1s', model='x'):
    qid = 'GenerateRequestsPerDayPerProjectPerModel-FreeTier' if daily else 'GenerateRequestsPerMinutePerProjectPerModel-FreeTier'
    return {'error': {'code': 429, 'message': 'You exceeded your current quota. * Quota exceeded for metric ... limit: 20, model: ' + model + '\nPlease retry in ' + retry + '.', 'status': 'RESOURCE_EXHAUSTED',
            'details': [{'@type': 'type.googleapis.com/google.rpc.QuotaFailure', 'violations': [{'quotaId': qid}]}, {'@type': 'type.googleapis.com/google.rpc.RetryInfo', 'retryDelay': retry}]}}
async def main():
    res = []
    ok = lambda n, c, extra='': (res.append(bool(c)), print(('PASS ' if c else 'FAIL ') + n + (' ' + str(extra)[:300] if extra and not c else '')))
    async with async_playwright() as p:
        b = await p.chromium.launch(executable_path='/usr/bin/google-chrome', headless=True, args=['--no-sandbox'])
        ctx = await b.new_context(viewport={'width': 412, 'height': 915})
        pg = await ctx.new_page(); errs = []; pg.on('pageerror', lambda e: errs.append(str(e)))
        plan = {'mode': 'daily-first'}; calls = []; think_seen = []
        LIST = ['gemini-3.8-flash', 'gemini-3.6-flash', 'gemini-3.5-flash-lite', 'gemini-3.1-flash-lite', 'gemini-3-flash-preview', 'gemini-2.5-flash', 'gemini-2.5-flash-lite', 'gemini-2.5-pro', 'gemini-flash-latest', 'text-embedding-004']
        lists = {'n': 0, 'fail': False}
        async def h(route):
            u = route.request.url
            if re.search(r'/v1beta/models\?', u):
                lists['n'] += 1
                if lists['fail']: return await route.fulfill(status=500, body='{}')
                return await route.fulfill(status=200, content_type='application/json', body=json.dumps({'models': [{'name': 'models/' + i, 'supportedGenerationMethods': ['embedContent'] if 'embedding' in i else ['generateContent']} for i in LIST]}))
            m = re.search(r'models/([^:]+):', u); model = m.group(1); calls.append(model)
            mode = plan['mode']
            def ok_(): return route.fulfill(status=200, content_type='application/json', body=json.dumps({'candidates': [{'content': {'parts': [{'text': 'Odgovor od ' + model}]}}]}))
            def q(daily, retry='1s'): return route.fulfill(status=429, content_type='application/json', body=json.dumps(err429(daily, retry, model)))
            if mode == 'think400' and b'thinkingConfig' in (route.request.post_data_buffer or b''):
                think_seen.append((model, 'thinkingLevel' in route.request.post_data, 'thinkingBudget' in route.request.post_data))
                return await route.fulfill(status=400, content_type='application/json', body=json.dumps({'error': {'code': 400, 'message': 'Request contains an invalid argument.', 'status': 'INVALID_ARGUMENT'}}))
            if mode == 'fussy400' and (b'thinkingConfig' in (route.request.post_data_buffer or b'') or b'systemInstruction' in (route.request.post_data_buffer or b'') or b'temperature' in (route.request.post_data_buffer or b'')):
                return await route.fulfill(status=400, content_type='application/json', body=json.dumps({'error': {'code': 400, 'message': 'Request contains an invalid argument.', 'status': 'INVALID_ARGUMENT'}}))
            if mode == 'bad400' and model == FAST1: return await route.fulfill(status=400, content_type='application/json', body=json.dumps({'error': {'code': 400, 'message': 'Request contains an invalid argument.', 'status': 'INVALID_ARGUMENT'}}))
            if mode == 'hang': return await (asyncio.sleep(30) if model == FAST1 else ok_())
            if mode == 'daily-first': return await (q(True) if model == FAST1 else ok_())
            if mode == 'all-daily': return await q(True)
            if mode == 'minute-short': return await (q(False, '1s') if calls.count(model) == 1 else ok_())
            if mode == 'minute-stuck': return await (q(False, '1s') if model == FAST1 else ok_())
            if mode == 'minute-long': return await q(False, '40s')
            return await ok_()
        await ctx.route('https://generativelanguage.googleapis.com/**', h)
        await pg.goto(URL); await pg.wait_for_timeout(400)
        await pg.evaluate("S.gkey='AIzaTESTKEYTESTKEYTESTKEY123456'; S.gmodel=''; saveS()")
        # 1) dnevna omejitev prvega modela -> takoj naslednji, brez ponavljanja
        r = await pg.evaluate("aiCall([{text:'Živjo'}], {fast:true})")
        ok('daily quota: next model answers', r == 'Odgovor od gemini-3.8-flash', r)
        ok('daily quota: first model asked once only', calls == [FAST1, 'gemini-3.8-flash'], calls)
        ok('fallback not remembered as chosen model', await pg.evaluate("S.gmodel") == '', await pg.evaluate("S.gmodel"))
        # 2) vsi modeli dnevno izčrpani
        plan['mode'] = 'all-daily'; calls.clear()
        e = await pg.evaluate("aiCall([{text:'x'}], {fast:true}).then(()=>'', e=>e.message + '|' + e.code)")
        ok('all daily: clear message', 'Dnevna brezplačna omejitev' in e and e.endswith('|quota'), e)
        ok('all daily: each model tried once', len(calls) >= 4 and len(set(calls)) == len(calls), calls)
        # 3) kratka minutna omejitev -> počaka in ponovi isti model
        plan['mode'] = 'minute-short'; calls.clear()
        t0 = await pg.evaluate("Date.now()")
        r = await pg.evaluate("aiCall([{text:'x'}], {fast:true})")
        dt = await pg.evaluate("Date.now()") - t0
        ok('short per-minute: waits then same model succeeds', r == 'Odgovor od ' + FAST1 and calls == [FAST1, FAST1] and 1000 <= dt < 8000, (r, calls, dt))
        # 4) minutna omejitev vztraja -> naslednji model
        plan['mode'] = 'minute-stuck'; calls.clear()
        r = await pg.evaluate("aiCall([{text:'x'}], {fast:true})")
        ok('stuck per-minute: moves on to next model', r == 'Odgovor od gemini-3.8-flash' and calls.count(FAST1) == 2, (r, calls))
        # 5) dolga čakalna doba -> brez čakanja naprej, na koncu pojasnilo
        plan['mode'] = 'minute-long'; calls.clear(); t0 = await pg.evaluate("Date.now()")
        e = await pg.evaluate("aiCall([{text:'x'}], {fast:true}).then(()=>'', e=>e.message)")
        dt = await pg.evaluate("Date.now()") - t0
        ok('long retry delay: no waiting, explains per-minute limit', 'v minuti' in e and 'Počakaj približno' in e and dt < 4000 and len(calls) >= 4, (e, dt, calls))
        # 5b) izbira modelov iz seznama Googla
        plan['mode'] = 'ok'; calls.clear()
        ok('model list read once and cached', lists['n'] == 1, lists)
        c_fast = await pg.evaluate("aiCands(true, false)"); c_slow = await pg.evaluate("aiCands(false, false)"); c_web = await pg.evaluate("aiCands(true, true)")
        ok('fast tasks start with newest Flash-Lite', c_fast[0] == FAST1 and 'gemini-3-flash-preview' not in c_fast and 'gemini-2.5-pro' not in c_fast, c_fast)
        ok('heavy tasks start with newest stable Flash', c_slow[0] == SLOW1 and c_slow[1] == 'gemini-3.6-flash', c_slow)
        ok('web search prefers 2.5 models (free grounding)', c_web[0] == 'gemini-2.5-flash', c_web)
        # 5c) zatikanje: prvi model se ne odzove -> naslednji
        plan['mode'] = 'hang'; calls.clear(); t0 = await pg.evaluate("Date.now()")
        r = await pg.evaluate("aiCall([{text:'x'}], {fast:true, timeout:1500})")
        dt = await pg.evaluate("Date.now()") - t0
        ok('hanging model: moves on after timeout', r == 'Odgovor od gemini-3.8-flash' and calls[0] == FAST1 and 1400 < dt < 6000, (r, calls, dt))
        # 5c2) »invalid argument« zaradi nastavitve razmišljanja -> ponovi brez nje, model si zapomni
        plan['mode'] = 'think400'; calls.clear(); think_seen.clear()
        r = await pg.evaluate("aiCall([{text:'x'}], {fast:true})")
        ok('invalid argument (thinking): retries same model without it', r == 'Odgovor od ' + FAST1 and calls == [FAST1, FAST1] and think_seen == [(FAST1, True, False)], (r, calls, think_seen))
        calls.clear(); think_seen.clear()
        r = await pg.evaluate("aiCall([{text:'x'}], {fast:true})")
        ok('model that rejected thinking is not asked with it again', r == 'Odgovor od ' + FAST1 and calls == [FAST1] and not think_seen, (r, calls, think_seen))
        plan['mode'] = 'bad400'; calls.clear()
        r = await pg.evaluate("aiCall([{text:'x'}], {fast:true})")
        ok('other 400 from a model: next model is tried', r == 'Odgovor od gemini-3.8-flash' and calls[0] == FAST1, (r, calls))
        await pg.evaluate("GNOTHINK.clear()")
        plan['mode'] = 'fussy400'; calls.clear()
        r = await pg.evaluate("aiCall([{text:'x'}], {fast:true, sys:'Si učitelj.', temp:0.4})")
        ok('all models reject settings: last-resort plain request works', r.startswith('Odgovor od '), (r, calls))
        await pg.evaluate("GNOTHINK.clear()")
        # 5d) seznam ni dosegljiv -> rezervni modeli
        await pg.evaluate("gDisc = null; localStorage.removeItem('snem_models')"); lists['fail'] = True; plan['mode'] = 'ok'; calls.clear()
        r = await pg.evaluate("aiCall([{text:'x'}], {fast:true})")
        ok('list unavailable: static fallback works', r == 'Odgovor od gemini-flash-latest' and lists['n'] >= 2, (r, calls))
        lists['fail'] = False
        # 5e) staro samodejno izbrani model se pri zagonu pobriše
        await pg.evaluate("S.gmodel='gemini-flash-latest'; saveS()"); await pg.reload(); await pg.wait_for_timeout(400)
        ok('old auto-picked model reset on start', await pg.evaluate("S.gmodel") == '')
        await pg.evaluate("S.gmodel='moj-model-123'; saveS()"); await pg.reload(); await pg.wait_for_timeout(400)
        ok('custom model kept', await pg.evaluate("S.gmodel") == 'moj-model-123')
        await pg.evaluate("S.gmodel=''; saveS()")
        # 6) AI zavihek pokaže sporočilo
        plan['mode'] = 'all-daily'
        await pg.evaluate("go('#ai')"); await pg.wait_for_timeout(300)
        await pg.evaluate("aiSend('Živjo')"); await pg.wait_for_timeout(1500)
        txt = await pg.inner_text('#ai-msgs')
        ok('AI tab shows the explanation', 'omejitev' in txt, txt[:200])
        # 7) meni: prijava / profil najdemo na vseh straneh
        for sel, scr in [('#list-more', '#list'), ('#notes-more', '#notes'), ('#ai-more', '#ai')]:
            await pg.evaluate(f"go('{scr}')"); await pg.wait_for_timeout(200)
            await pg.click(sel); await pg.wait_for_timeout(150)
            mt = await pg.inner_text('#menu')
            ok(f'menu {sel} has Prijava / profil', 'Prijava / profil' in mt, mt)
            await pg.keyboard.press('Escape'); await pg.evaluate("hideMenu()")
        ok('no page errors', not errs, errs)
        await b.close()
    print('RESULT', sum(res), '/', len(res))
asyncio.run(main())
