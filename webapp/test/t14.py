# Slovenski glas v oblaku (Gemini TTS) z rezervo na glas naprave
import asyncio, json, re, struct, base64, math
from playwright.async_api import async_playwright
URL = 'file:///home/claude/snemalnik/webapp/snemalnik.html'
def pcm(sec=0.25, rate=24000):
    return b''.join(struct.pack('<h', int(8000 * math.sin(i * 0.06))) for i in range(int(sec * rate)))
def wav(sec=0.25, rate=24000):
    d = pcm(sec, rate); return b'RIFF' + struct.pack('<I', 36 + len(d)) + b'WAVEfmt ' + struct.pack('<IHHIIHH', 16, 1, 1, rate, rate * 2, 2, 16) + b'data' + struct.pack('<I', len(d)) + d
B64L = base64.b64encode(wav(4)).decode(); B64W = base64.b64encode(wav()).decode(); B64R = base64.b64encode(pcm()).decode()
MOCK = r'''
(() => { const st = { tts: [], stops: 0 }; window.__m = st;
  window.Android = { ttsSpeak(text, lang, id, flush) { st.tts.push({ text, lang, id }); setTimeout(() => window.onNativeTts(id, 'done'), 40); }, ttsStop() { st.stops++; }, ttsSettings() {} };
})();
'''
async def main():
    res = []
    ok = lambda n, c, extra='': (res.append(bool(c)), print(('PASS ' if c else 'FAIL ') + n + (' ' + str(extra)[:300] if extra and not c else '')))
    async with async_playwright() as p:
        b = await p.chromium.launch(executable_path='/usr/bin/google-chrome', headless=True, args=['--no-sandbox', '--autoplay-policy=no-user-gesture-required'])
        ctx = await b.new_context(viewport={'width': 412, 'height': 915}); await ctx.add_init_script(MOCK)
        pg = await ctx.new_page(); errs = []; pg.on('pageerror', lambda e: errs.append(str(e)))
        plan = {'mode': 'ok'}; reqs = []
        LIST = ['gemini-2.5-flash', 'gemini-3.8-flash-tts', 'gemini-3.8-flash-lite-tts', 'gemini-3.1-flash-tts-preview', 'gemini-2.5-flash-preview-tts', 'gemini-3.9-flash-tts']
        async def h(route):
            u = route.request.url
            if route.request.method == 'GET':
                return await route.fulfill(status=200, content_type='application/json', body=json.dumps({'models': [{'name': 'models/' + i, 'supportedGenerationMethods': ['interactions'] if 'tts' in i else ['generateContent']} for i in LIST]}))
            if '/interactions' in u:
                body = json.loads(route.request.post_data); reqs.append(body); m = plan['mode']; n = len(reqs)
                J = lambda st, d: route.fulfill(status=st, content_type='application/json', body=json.dumps(d))
                if m == 'quota' or (m == 'second-fails' and n >= 2): return await J(429, {'error': {'code': 429, 'message': 'quota'}})
                if m == 'nomodel': return await J(404, {'error': {'message': 'model not found'}})
                if m == 'forbidden': return await J(403, {'error': {'message': 'denied'}})
                if m == 'empty': return await J(200, {'steps': []})
                if m == 'l16': return await J(200, {'steps': [{'type': 'model_output', 'content': [{'type': 'audio', 'mime_type': 'audio/l16;rate=24000', 'data': B64R}]}]})
                if m == 'slow': await asyncio.sleep(1.5)
                if m == 'long': return await J(200, {'steps': [{'type': 'model_output', 'content': [{'type': 'audio', 'data': B64L}]}]})
                return await J(200, {'steps': [{'type': 'thought', 'content': []}, {'type': 'model_output', 'content': [{'type': 'audio', 'data': B64W}]}]})
            return await route.continue_()
        await ctx.route('**/generativelanguage.googleapis.com/**', h)
        await pg.goto(URL); await pg.wait_for_timeout(500)
        await pg.evaluate("S.gkey='AIzaTESTTESTTESTTESTTESTTEST'; S.voice='gemini'; saveS(); PV.state = 'failed'; 0")
        say = lambda t: pg.evaluate("t=>ttsSay(t)", t)
        reset = lambda: pg.evaluate("window.__m.tts.length=0; CV.cool=0; CV.bad.clear(); CV.noted=0; gDisc=null; localStorage.removeItem('snem_models')")
        # 1) uspeh: Googlov glas, naprava molči
        await reset(); reqs.clear()
        r = await say('Pozdravljen svet. Kako si danes?')
        ok('cloud voice reads and finishes', r == 'done', r)
        ok('request: newest 3.x TTS model (not lite/preview), text, audio format', reqs and reqs[0]['model'] == 'gemini-3.9-flash-tts' and reqs[0]['input'][0]['content'][0]['text'].startswith('Pozdravljen') and reqs[0]['response_format'] == {'type': 'audio'} and reqs[0]['generation_config']['speech_config'][0]['voice'], reqs[:1])
        ok('device voice not used when cloud works', await pg.evaluate("window.__m.tts.length") == 0)
        # 2) več skupin: prvi stavek kratek, ostalo združeno
        await reset(); reqs.clear()
        long = ' '.join(['To je stavek številka %d in je kar dolg, da se nabere besedilo.' % i for i in range(30)])
        r = await say(long)
        ok('long text: several requests, first one short', r == 'done' and 2 <= len(reqs) <= 8 and len(reqs[0]['input'][0]['content'][0]['text']) <= 320, (r, len(reqs)))
        # 3) surov L16 brez glave
        await reset(); reqs.clear(); plan['mode'] = 'l16'
        r = await say('Raw PCM test.')
        ok('raw L16 audio is decoded and played', r == 'done' and await pg.evaluate("window.__m.tts.length") == 0, r)
        plan['mode'] = 'ok'
        # 4) kvota -> glas naprave + premor
        await reset(); reqs.clear(); plan['mode'] = 'quota'
        r = await say('Dober dan. Hvala.')
        t = await pg.evaluate("window.__m.tts.map(x=>x.lang+':'+x.text)")
        ok('quota: device voice (sl-SI) reads instead', r == 'done' and t and t[0].startswith('sl-SI:Dober dan'), (r, t))
        ok('quota: user is told once', 'omejen' in await pg.inner_text('#toast'), await pg.inner_text('#toast'))
        n0 = len(reqs); await pg.evaluate("window.__m.tts.length=0")
        r = await say('Še enkrat.')
        ok('quota: cooldown skips cloud on next read', r == 'done' and len(reqs) == n0 and await pg.evaluate("window.__m.tts.length") >= 1, (n0, len(reqs)))
        plan['mode'] = 'ok'
        # 5) napaka po prvem delu: preostanek bere naprava
        await reset(); reqs.clear(); plan['mode'] = 'second-fails'
        r = await say(long)
        t = await pg.evaluate("window.__m.tts.map(x=>x.text).join(' ')")
        ok('mid-way failure: device continues with the rest', r == 'done' and 'številka 29' in t and 'številka 0 ' not in t, (r, t[:80]))
        plan['mode'] = 'ok'
        # 6) model ne obstaja
        await reset(); reqs.clear(); plan['mode'] = 'nomodel'
        r = await say('Test modela.')
        ok('unknown model: tries next, then device voice', r == 'done' and await pg.evaluate("window.__m.tts.length") >= 1 and len(reqs) >= 1, (r, len(reqs)))
        await reset(); reqs.clear(); plan['mode'] = 'forbidden'
        r = await say('Test ključa.')
        ok('403: device voice, no retry storm', r == 'done' and len(reqs) == 1, (r, len(reqs)))
        await reset(); reqs.clear(); plan['mode'] = 'empty'
        r = await say('Prazen odgovor.')
        ok('empty audio: device voice', r == 'done' and await pg.evaluate("window.__m.tts.length") >= 1, r)
        plan['mode'] = 'ok'
        # 7) nastavitev »samo glas naprave«, brez ključa
        await reset(); reqs.clear(); await pg.evaluate("S.voice='device'")
        r = await say('Samo naprava.')
        ok('setting "device only": no cloud request', r == 'done' and not reqs and await pg.evaluate("window.__m.tts.length") >= 1, len(reqs))
        await pg.evaluate("S.voice='gemini'; S.gkey=''")
        await reset(); reqs.clear(); r = await say('Brez ključa.')
        ok('no Gemini key: device voice', r == 'done' and not reqs, len(reqs))
        await pg.evaluate("S.gkey='AIzaTESTTESTTESTTESTTESTTEST'")
        # 8) preklic med predvajanjem
        await reset(); reqs.clear(); plan['mode'] = 'slow'
        pr = asyncio.ensure_future(pg.evaluate("ttsSay('Dolgo čakanje na odgovor.')")); await pg.wait_for_timeout(300)
        await pg.evaluate("ttsCancel()"); r = await pr
        ok('cancel while waiting: resolves cancel, device silent', r == 'cancel' and await pg.evaluate("window.__m.tts.length") == 0, r)
        plan['mode'] = 'ok'
        await reset(); plan['mode'] = 'long'
        pr = asyncio.ensure_future(pg.evaluate("ttsSay('Predvajanje se bo prekinilo.')")); await pg.wait_for_timeout(700)
        await pg.evaluate("ttsCancel()"); r = await pr
        ok('cancel while playing: resolves cancel', r == 'cancel', r); plan['mode'] = 'ok'
        # 9) gumb »Preizkusi slovenski glas«
        await reset(); await pg.evaluate("aiSettings()"); await pg.wait_for_timeout(300)
        ok('settings has voice select + test button', await pg.evaluate("!!document.querySelector('#ai-voice') && !!document.querySelector('#ai-vtest')"))
        await pg.click('#ai-vtest'); await pg.wait_for_timeout(1200)
        txt = await pg.inner_text('#ai-vres')
        ok('test button reports success', 'deluje' in txt, txt)
        await pg.select_option('#ai-voice', 'device'); print(await pg.evaluate("[...document.querySelectorAll('button')].map(b=>b.textContent.trim()).filter(Boolean).slice(-8)")); await pg.evaluate("[...document.querySelectorAll('button')].filter(b=>/^shrani$/i.test(b.textContent.trim())).pop().click()"); await pg.wait_for_timeout(200)
        ok('voice setting saved', await pg.evaluate("S.voice") == 'device')
        plan['mode'] = 'quota'; await pg.evaluate("S.voice='gemini'; saveS(); aiSettings()"); await pg.wait_for_timeout(300)
        await pg.click('#ai-vtest'); await pg.wait_for_timeout(800)
        txt = await pg.inner_text('#ai-vres')
        ok('test button explains quota failure', 'Ni uspelo' in txt and 'kvota' in txt, txt)
        ok('voice is a synced setting', await pg.evaluate("SYNC_KEYS.includes('voice')"))
        ok('no page errors', not errs, errs)
        await b.close()
    print('RESULT', sum(res), '/', len(res))
asyncio.run(main())
