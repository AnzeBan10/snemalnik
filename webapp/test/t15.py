# Slovenski glas v aplikaciji (Piper v delavcu): cevovod s preizkusnim modelom, rezerve, preklic
import asyncio, json, sys, os
sys.path.insert(0, os.path.dirname(__file__))
import mkvoice
from playwright.async_api import async_playwright
URL = 'http://voice.test/index.html'
MOCK = r'''
(() => { const st = { tts: [], stops: 0 }; window.__m = st;
  window.Android = { ttsSpeak(text, lang, id, flush) { st.tts.push({ text, lang, id }); setTimeout(() => window.onNativeTts(id, 'done'), 40); }, ttsStop() { st.stops++; }, ttsSettings() {} };
})();
'''
async def newpage(b, deny=(), android=True):
    ctx = await b.new_context(viewport={'width': 412, 'height': 915})
    if android: await ctx.add_init_script(MOCK)
    await mkvoice.install(ctx, deny)
    pg = await ctx.new_page(); errs = []; pg.on('pageerror', lambda e: errs.append(str(e)))
    await pg.goto(URL); await pg.wait_for_timeout(600)
    await pg.evaluate("S.gkey='AIzaTESTTESTTESTTESTTESTTEST'; S.voice='auto'; saveS()")
    # štejemo predvajane stavke
    await pg.evaluate("window.__plays = 0; const _p = cvPlay; cvPlay = function (ac, pcm) { window.__plays++; return _p(ac, pcm); }; 0")
    return ctx, pg, errs
async def main():
    mkvoice.prepare()
    res = []
    ok = lambda n, c, extra='': (res.append(bool(c)), print(('PASS ' if c else 'FAIL ') + n + (' ' + str(extra)[:300] if extra and not c else '')))
    async with async_playwright() as p:
        b = await p.chromium.launch(executable_path='/usr/bin/google-chrome', headless=True, args=['--no-sandbox', '--autoplay-policy=no-user-gesture-required'])
        # 1) osnovno: glas v aplikaciji bere, naprava molči
        ctx, pg, errs = await newpage(b)
        say = lambda t: pg.evaluate("t=>ttsSay(t)", t)
        r = await say('Pozdravljeni. Kako ste danes?')
        n1 = await pg.evaluate("ttsChunks('Pozdravljeni. Kako ste danes?', 130).length")
        ok('in-app voice reads and finishes', r == 'done' and await pg.evaluate("window.__plays") == n1 and n1 >= 1, (r, await pg.evaluate("window.__plays"), n1))
        ok('device voice not used', await pg.evaluate("window.__m.tts.length") == 0)
        ok('worker is ready after first use', await pg.evaluate("PV.state") == 'ready')
        # 2) dolgo besedilo: pretok (delavec ne dela daleč naprej), vsi stavki predvajani
        await pg.evaluate("window.__plays = 0")
        long = ' '.join(['To je stavek številka %d, ki je kratek.' % i for i in range(10)])
        r = await say(long)
        n10 = await pg.evaluate("t=>ttsChunks(t, 130).length", long)
        ok('long text: all parts played in order', r == 'done' and await pg.evaluate("window.__plays") == n10 and n10 >= 3, (r, await pg.evaluate("window.__plays"), n10))
        # 3) preklic med branjem
        await pg.evaluate("window.__plays = 0")
        pr = asyncio.ensure_future(say(long)); await pg.wait_for_timeout(900)
        await pg.evaluate("ttsCancel()"); r = await pr
        ok('cancel while reading: resolves cancel, device silent', r == 'cancel' and await pg.evaluate("window.__m.tts.length") == 0, r)
        await pg.wait_for_timeout(500)
        plays = await pg.evaluate("window.__plays"); await pg.wait_for_timeout(800)
        ok('cancel really stops (no more sentences played)', await pg.evaluate("window.__plays") == plays and plays < n10, plays)
        # 4) bere po preklicu spet
        await pg.evaluate("window.__plays = 0"); r = await say('Še enkrat. Hvala.')
        ok('reads again after cancel', r == 'done' and await pg.evaluate("window.__plays") >= 1, r)
        # 5) preizkusni gumb
        txt = await pg.evaluate("voiceTest()")
        ok('test button reports it works', 'deluje' in txt, txt)
        # 6) samo glas naprave: delavca sploh ne zaženemo
        ctx2, pg2, e2 = await newpage(b); await pg2.evaluate("S.voice='device'")
        r = await pg2.evaluate("ttsSay('Samo naprava.')")
        ok('device-only setting: no worker, device reads', r == 'done' and await pg2.evaluate("PV.w === null && window.__m.tts.length") >= 1, r)
        # 7) manjkajoči model -> rezerva (naprava), sporočilo, brez ponavljanja
        ctx3, pg3, e3 = await newpage(b, deny=('sl.onnx',))
        r = await pg3.evaluate("ttsSay('Model manjka. Naprava prebere.')")
        ok('missing model: device voice reads instead', r == 'done' and await pg3.evaluate("window.__m.tts.length") >= 1 and await pg3.evaluate("PV.state") == 'failed', (r, await pg3.evaluate("PV.err")))
        ok('missing model: user is told', 'Berem z glasom naprave' in await pg3.inner_text('#toast'), await pg3.inner_text('#toast'))
        await pg3.evaluate("window.__m.tts.length = 0")
        r = await pg3.evaluate("ttsSay('Spet.')")
        ok('after failure: goes straight to device (no retry loop)', r == 'done' and await pg3.evaluate("window.__m.tts.length") >= 1)
        # 8) brez naprave in brez modela: jasno sporočilo
        ctx4, pg4, e4 = await newpage(b, deny=('sl.onnx',), android=False)
        await pg4.evaluate("Object.defineProperty(window, 'speechSynthesis', {value: undefined, configurable: true}); delete window.speechSynthesis")
        r = await pg4.evaluate("ttsSay('Nič ne dela.')")
        ok('no engine at all: reports failure (cvfail)', r == 'cvfail', r)
        # 9) Googlov glas ne uspe (kvota) -> glas v aplikaciji (ne naprava)
        ctx5, pg5, e5 = await newpage(b)
        async def gh(route):
            if route.request.method == 'GET': return await route.fulfill(status=404, body='{}')
            return await route.fulfill(status=429, content_type='application/json', body=json.dumps({'error': {'code': 429, 'message': 'quota'}}))
        await ctx5.route('**/generativelanguage.googleapis.com/**', gh)
        await pg5.evaluate("S.voice='gemini'")
        r = await pg5.evaluate("ttsSay('Kvota je porabljena. Berem sam.')")
        ok('gemini quota: in-app voice takes over (device silent)', r == 'done' and await pg5.evaluate("window.__plays") >= 1 and await pg5.evaluate("window.__m.tts.length") == 0, (r, await pg5.evaluate("window.__plays")))
        # 10) nastavitve
        await pg5.evaluate("S.voice='auto'; aiSettings()"); await pg5.wait_for_timeout(300)
        opts = await pg5.evaluate("[...document.querySelectorAll('#ai-voice option')].map(o=>o.value)")
        ok('settings offer auto / gemini / device', opts == ['auto', 'gemini', 'device'], opts)
        await pg5.click('#ai-vtest'); await pg5.wait_for_timeout(2500)
        ok('settings test button works in app voice', 'deluje' in await pg5.inner_text('#ai-vres'), await pg5.inner_text('#ai-vres'))
        ok('no page errors', not errs and not e2 and not e3 and not e5, (errs, e2, e3, e5))
        await b.close()
    print('RESULT', sum(res), '/', len(res))
asyncio.run(main())
