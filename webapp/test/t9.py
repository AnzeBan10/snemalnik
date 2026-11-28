# AI zavihek 2.3: branje na glas (izvorni TTS), glasovni vnos in pogovor, spletno iskanje, priloge, načini, zgodovina
import asyncio, json, re, os
from playwright.async_api import async_playwright
URL = 'file:///home/claude/snemalnik/webapp/snemalnik.html'
calls = []
MOCK = r'''
(() => {
  const st = { clip: '', opened: null, tts: [], ttsStops: 0, ttsMode: 'ok', ttsSettings: 0, mic: [], k: 0, started: false, paused: false, timer: 0 };
  window.__m = st;
  const chunk = () => {
    const n = 4800, b = new Uint8Array(n * 2), k = st.k++, loud = k >= 6 && k < 18;
    for (let i = 0; i < n; i++) { const v = loud ? Math.round(Math.sin((st.t = (st.t || 0) + 1) * 0.05) * 9000) : 30; b[2*i] = v & 255; b[2*i+1] = (v >> 8) & 255; }
    let s = ''; for (let i = 0; i < b.length; i++) s += String.fromCharCode(b[i]); return btoa(s);
  };
  window.Android = {
    clipboardGet() { return st.clip; }, clipboardSet(t) { st.copied = t; }, openUrl(u) { st.opened = u; }, recService() {}, keepAwake() {},
    saveBegin() { return true; }, saveChunk() { return true; }, saveEnd() { return true; }, saveAbort() {}, shareText(t, x) { st.shared = t; },
    micStart(rate) { st.mic.push('start'); st.started = true; st.paused = false; st.k = 0;
      st.timer = setInterval(() => { if (st.started && !st.paused && window.onNativePcm) window.onNativePcm(chunk()); }, 100); return 'ok:48000:1'; },
    micStop() { st.mic.push('stop'); st.started = false; clearInterval(st.timer); },
    micPause() { st.mic.push('pause'); st.paused = true; }, micResume() { st.mic.push('resume'); st.paused = false; st.k = 0; return 'ok'; },
    ttsSpeak(text, lang, id, flush) { st.tts.push({ text, lang, id, flush });
      setTimeout(() => { if (st.ttsMode === 'ok') window.onNativeTts(id, 'done'); else window.onNativeTts(id, st.ttsMode); }, st.ttsDelay || 60); },
    ttsStop() { st.ttsStops++; }, ttsSettings() { st.ttsSettings++; }
  };
})();
'''
def gem(text, g=None):
    c = {"content": {"parts": [{"text": text}]}, "finishReason": "STOP"}
    if g: c["groundingMetadata"] = g
    return {"candidates": [c]}
async def handler(route):
    req = route.request; url = req.url
    if 'generativelanguage' in url:
        if '/interactions' in url: return await route.fulfill(status=404, content_type='application/json', body='{}')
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
        body = json.loads(req.post_data); model = re.search(r'models/([^:]+):', url).group(1)
        contents = body['contents']; sysi = (body.get('systemInstruction') or {}).get('parts', [{}])[0].get('text', '')
        last = contents[-1]['parts'][-1].get('text', '')
        parts = [p for c in contents for p in c['parts']]
        calls.append({'think': (body.get('generationConfig') or {}).get('thinkingConfig'), 'stream': 'streamGenerateContent' in url, 'model': model, 'n': len(contents), 'sys': sysi, 'last': last, 'tools': body.get('tools'), 'mimes': [p['inlineData']['mimeType'] for p in parts if 'inlineData' in p], 'texts': [p.get('text', '') for p in parts if 'text' in p]})
        J = lambda status, d: route.fulfill(status=status, content_type='application/json', body=json.dumps(d))
        if 'V redu' in last: return await J(200, gem('V redu'))
        if any(t.startswith('Natančno prepiši') for t in [p.get('text', '') for p in parts]): return await J(200, gem('Kaj je mitoza?'))
        if 'FAILSEARCH' in last and body.get('tools'): return await J(400, {"error": {"message": "Search grounding is not supported for this model"}})
        if 'SLOW' in last: await asyncio.sleep(3)
        if 'NETFAIL' in last: return await route.abort()
        if 'NOTHINK' in last and (body.get('generationConfig') or {}).get('thinkingConfig'): return await J(400, {'error': {'message': 'Thinking budget is not supported for this model'}})
        if body.get('tools') and any('google_search' in t for t in body['tools']):
            return await J(200, gem('Danes je sončno.', {"groundingChunks": [{"web": {"uri": "https://vreme.arso.gov.si/x", "title": "arso.gov.si"}}, {"web": {"uri": "https://example.com/a", "title": "example.com"}}], "webSearchQueries": ["vreme danes"]}))
        return await J(200, gem('# Mitoza\n\nCelična delitev poteka v **štirih fazah**.\n\n- profaza\n- metafaza'))
    await route.continue_()
async def main():
    res = []
    ok = lambda n, c, extra='': (res.append(bool(c)), print(('PASS ' if c else 'FAIL ') + n + (' ' + str(extra) if extra and not c else '')))
    os.makedirs('/tmp/att', exist_ok=True)
    open('/tmp/att/a.txt', 'w').write('Prva vrstica priloge.\nDruga vrstica.')
    open('/tmp/att/x.pdf', 'wb').write(b'%PDF-1.4\n%fake\n')
    open('/tmp/att/y.docx', 'wb').write(b'PK')
    async with async_playwright() as p:
        b = await p.chromium.launch(executable_path='/usr/bin/google-chrome', headless=True, args=['--no-sandbox'])
        ctx = await b.new_context(viewport={'width': 412, 'height': 915}, device_scale_factor=2, is_mobile=True, has_touch=True)
        await ctx.add_init_script(MOCK)
        pg = await ctx.new_page(); errs = []
        pg.on('pageerror', lambda e: errs.append(str(e)))
        await pg.route('**/*', handler)
        # stari pogovor (en sam) mora preiti v zgodovino
        await pg.goto(URL); await pg.wait_for_timeout(400)
        await pg.evaluate("""localStorage.setItem('snem_chat', JSON.stringify({src:{k:'none',id:''}, msgs:[{r:'u',t:'Stara vprašanje'},{r:'m',t:'Star odgovor'}]})); localStorage.removeItem('snem_chats'); S.gkey='AIzaSyDEMOKEY0123456789abcdefghijklmnop'; S.voice='device'; saveS();""")
        await pg.reload(); await pg.wait_for_timeout(500)
        ok('old chat migrated', await pg.evaluate("A.msgs.length===2 && CH.length===1"))
        shot = lambda n: pg.screenshot(path=f'test/vp/{n}.png')
        # ---------- branje zapiska (izvorni TTS) ----------
        await pg.evaluate("""async () => { const n = newNote({title:'Mitoza', md:'# Mitoza\\n\\nCelična delitev je **zelo** pomembna. Ima štiri faze.\\n\\n- profaza\\n- metafaza'}); await DB.putNote(n); window.__nid = n.id; }""")
        await pg.evaluate("go('#note/' + __nid)"); await pg.wait_for_timeout(400)
        await pg.evaluate("__m.ttsDelay=500"); await pg.click('#nt-tts'); await pg.wait_for_timeout(120)
        tts = await pg.evaluate('__m.tts')
        ok('native tts called with sl-SI', len(tts) >= 1 and all(t['lang'] == 'sl-SI' for t in tts), tts)
        ok('first chunk flushes, rest queue', tts[0]['flush'] and not any(t['flush'] for t in tts[1:]))
        ok('markdown stripped from speech', not any(re.search(r'[#*•]', t['text']) for t in tts), tts)
        ok('button says Ustavi while reading', 'Ustavi' in await pg.inner_text('#nt-tts'))
        await pg.wait_for_timeout(1500); await pg.evaluate("__m.ttsDelay=60")
        ok('button back to Preberi when done', 'Preberi' in await pg.inner_text('#nt-tts'))
        await pg.evaluate("__m.ttsMode='nolang'; __m.tts=[]"); await pg.click('#nt-tts'); await pg.wait_for_timeout(400)
        ok('missing Slovenian voice dialog', 'Slovenski glas' in await pg.inner_text('#dlg h2'))
        await shot('90_tts_nolang')
        await pg.click('#dlg .dbtns button:has-text("Odpri nastavitve govora")'); await pg.wait_for_timeout(100)
        ok('opens TTS settings', await pg.evaluate('__m.ttsSettings') == 1)
        await pg.evaluate("__m.ttsMode='noinit'"); await pg.click('#nt-tts'); await pg.wait_for_timeout(400)
        ok('no engine dialog', 'ni na voljo' in await pg.inner_text('#dlg h2'))
        await pg.keyboard.press('Escape'); await pg.evaluate("__m.ttsMode='ok'")
        await pg.evaluate("go('#ai')"); await pg.wait_for_timeout(300)
        # ---------- pogovor, odgovor, gumbi ----------
        await pg.evaluate("A.msgs=[]; A.id=uid(); renderAi()")
        await pg.fill('#ai-ta', 'Kaj je mitoza?'); await pg.click('#ai-send'); await pg.wait_for_timeout(900)
        ok('reply rendered', await pg.locator('#ai-msgs .bub.m').count() == 1)
        acts = await pg.locator('#ai-msgs .bub.m .bact button').all_inner_texts()
        ok('reply buttons', acts == ['Beri', 'Kopiraj', 'Shrani kot zapisek', 'Deli', 'Ponovi'], acts)
        await pg.evaluate("__m.tts=[]; __m.ttsDelay=700"); await pg.click('#ai-msgs [data-a=read]'); await pg.wait_for_timeout(100)
        t = await pg.evaluate('__m.tts')
        ok('reply read aloud w/o markdown', len(t) >= 1 and not any(re.search(r'[#*]', x['text']) for x in t), t)
        ok('read button shows Ustavi', 'Ustavi' in await pg.inner_text('#ai-msgs [data-a=read]'))
        await pg.click('#ai-msgs [data-a=read]'); await pg.wait_for_timeout(100)
        ok('stop cancels native tts', await pg.evaluate('__m.ttsStops') >= 1 and 'Beri' in await pg.inner_text('#ai-msgs [data-a=read]'))
        await pg.click('#ai-msgs [data-a=share]'); await pg.wait_for_timeout(100)
        ok('share works', await pg.evaluate('__m.shared') == 'AI učitelj')
        await pg.evaluate("__m.ttsDelay=60")
        # samodejno branje
        await pg.click('#ai-spkb'); ok('auto-read on', await pg.evaluate('S.aiSpeak') and 'da' in await pg.inner_text('#ai-spkb'))
        await pg.evaluate("__m.tts=[]"); await pg.fill('#ai-ta', 'Še eno'); await pg.click('#ai-send'); await pg.wait_for_timeout(900)
        ok('auto-read speaks new reply', len(await pg.evaluate('__m.tts')) >= 1)
        await pg.click('#ai-spkb'); ok('auto-read off', not await pg.evaluate('S.aiSpeak'))
        # ponovi
        n0 = len(calls); await pg.click('#ai-msgs [data-a=regen]'); await pg.wait_for_timeout(900)
        ok('regenerate re-asks last question', len(calls) == n0 + 1 and calls[-1]['last'] == 'Še eno' and await pg.locator('#ai-msgs .bub.u').count() == 2, calls[-1]['last'])
        # pretočni odgovor, brez razmišljanja, brez lažnega »ni interneta«
        ok('chat uses streaming endpoint', calls[-1]['stream'])
        ok('thinking disabled for chat', calls[-1]['think'] == {'thinkingBudget': 0}, calls[-1]['think'])
        txt = await pg.inner_text('#ai-msgs .bub.m >> nth=-1')
        ok('streamed chunks joined into one answer', 'Mitoza' in txt and 'fazah' in txt and 'metafaza' in txt, txt)
        # uredi
        await pg.click('#ai-msgs .bub.u [data-a=edit]'); await pg.wait_for_timeout(200)
        ok('edit puts text back and drops exchange', await pg.input_value('#ai-ta') == 'Še eno' and await pg.locator('#ai-msgs .bub.u').count() == 1)
        await pg.fill('#ai-ta', '')
        n0 = len(calls); await pg.fill('#ai-ta', 'NOTHINK vprašanje'); await pg.click('#ai-send'); await pg.wait_for_timeout(1200)
        ok('thinking 400 retried without thinkingConfig', len(calls) == n0 + 2 and calls[-1]['think'] is None and await pg.locator('#ai-msgs .bub.m').count() >= 1, [c['think'] for c in calls[n0:]])
        await pg.evaluate("Object.defineProperty(navigator,'onLine',{get:()=>false,configurable:true})")
        await pg.fill('#ai-ta', 'ONLINEFALSE vprašanje'); await pg.click('#ai-send'); await pg.wait_for_timeout(1000)
        ok('navigator.onLine=false does not block AI', 'Ni internetne povezave' not in (await pg.inner_text('#ai-msgs')) and calls[-1]['last'].startswith('ONLINEFALSE'))
        await pg.evaluate("delete navigator.onLine")
        await pg.fill('#ai-ta', 'NETFAIL vprašanje'); await pg.click('#ai-send'); await pg.wait_for_timeout(1200)
        em = await pg.inner_text('#ai-msgs .bub.e >> nth=-1')
        ok('network error shows real details', 'Povezava z Googlom ni uspela (' in em and ' s' in em, em)
        await pg.click('#ai-msgs .bub.e [data-a], #ai-msgs .bub.e button'); await pg.wait_for_timeout(300)
        await pg.evaluate("A.msgs=A.msgs.filter(m=>m.r!=='e'); renderAi()")
        await pg.evaluate("A.msgs=[]; renderAi()")
        # ---------- načini ----------
        await pg.click('#ai-modeb'); await pg.wait_for_timeout(200)
        await shot('91_modes')
        await pg.click('#dlg .lrow:has-text("Prevajalec")'); await pg.wait_for_timeout(200)
        ok('mode chip updated', 'Prevajalec' in await pg.inner_text('#ai-modeb'))
        await pg.fill('#ai-ta', 'dober dan'); await pg.click('#ai-send'); await pg.wait_for_timeout(900)
        ok('mode in system prompt', 'Si prevajalec' in calls[-1]['sys'], calls[-1]['sys'][-120:])
        # ---------- spletno iskanje ----------
        ok('no tools by default', calls[-1]['tools'] is None)
        await pg.click('#ai-webb'); ok('web on', await pg.evaluate('S.aiWeb'))
        await pg.fill('#ai-ta', 'Kakšno je vreme?'); await pg.click('#ai-send'); await pg.wait_for_timeout(1000)
        c = calls[-1]
        ok('search tool sent', c['tools'] == [{'google_search': {}}], c['tools'])
        ok('free-tier search model used', c['model'] == 'gemini-2.5-flash', c['model'])
        ok('default model not overwritten', await pg.evaluate("S.gmodel") in ('', 'gemini-flash-latest'), await pg.evaluate('S.gmodel'))
        links = await pg.locator('#ai-msgs .bub.m .bsrc a').all_inner_texts()
        ok('sources shown', links == ['arso.gov.si', 'example.com'], links)
        await pg.locator('#ai-msgs .bub.m .bsrc a').first.click(); await pg.wait_for_timeout(100)
        ok('source opens externally', 'vreme.arso.gov.si' in (await pg.evaluate('__m.opened') or ''))
        await shot('92_sources')
        await pg.fill('#ai-ta', 'Povzemi https://example.com/clanek'); await pg.click('#ai-send'); await pg.wait_for_timeout(1000)
        ok('url_context added for links', any('url_context' in t for t in calls[-1]['tools']), calls[-1]['tools'])
        await pg.fill('#ai-ta', 'FAILSEARCH test'); await pg.click('#ai-send'); await pg.wait_for_timeout(1200)
        ok('search failure explained', 'Iskanje po spletu ni na voljo' in await pg.inner_text('#ai-msgs .bub.e'))
        ok('retry button on error', await pg.locator('#ai-msgs .bub.e [data-a], #ai-msgs .bub.e button').count() == 1)
        await pg.click('#ai-webb'); ok('web off', not await pg.evaluate('S.aiWeb'))
        # ---------- priloge ----------
        await pg.evaluate("A.msgs=[]; A.id=uid(); A.mode='teacher'; renderAi()")
        async def attach(path):
            await pg.click('#ai-att'); await pg.wait_for_timeout(150)
            async with pg.expect_file_chooser() as fc:
                await pg.click('#menu button:has-text("Datoteka")')
            await (await fc.value).set_files(path); await pg.wait_for_timeout(700)
        await attach('/tmp/att/a.txt'); ok('text attachment chip', await pg.locator('#ai-pend .pfile').count() == 1)
        await attach('/tmp/att/x.pdf'); ok('pdf attachment chip', await pg.locator('#ai-pend .pfile').count() == 2)
        await attach('/tmp/att/y.docx'); ok('unsupported file rejected', await pg.locator('#ai-pend .pfile').count() == 2)
        await shot('93_attach')
        await pg.fill('#ai-ta', 'Povzemi priloge'); await pg.click('#ai-send'); await pg.wait_for_timeout(900)
        c = calls[-1]
        ok('pdf sent inline', 'application/pdf' in c['mimes'], c['mimes'])
        ok('text file sent as text part', any('=== PRILOGA: a.txt ===' in t and 'Prva vrstica' in t for t in c['texts']))
        ok('attachment names shown in bubble', 'a.txt' in await pg.inner_text('#ai-msgs .bub.u'))
        # ---------- glasovni vnos (narekovanje) ----------
        await pg.evaluate("A.msgs=[]; A.id=uid(); renderAi(); __m.mic=[]")
        await pg.click('#ai-mic'); await pg.wait_for_timeout(600)
        ok('mic recording state', await pg.evaluate("document.getElementById('ai-mic').classList.contains('rec')") and 'Poslušam' in await pg.get_attribute('#ai-ta', 'placeholder'))
        await shot('94_dictation')
        await pg.wait_for_timeout(1500); await pg.click('#ai-mic'); await pg.wait_for_timeout(1500)
        ok('dictation filled textarea', await pg.input_value('#ai-ta') == 'Kaj je mitoza?', await pg.input_value('#ai-ta'))
        ok('audio sent as wav', any(c['mimes'] == ['audio/wav'] for c in calls[-3:]))
        ok('mic released after dictation', 'stop' in await pg.evaluate('__m.mic'))
        ok('mic button idle again', not await pg.evaluate("document.getElementById('ai-mic').classList.contains('rec')"))
        await pg.fill('#ai-ta', '')
        # ---------- glasovni pogovor ----------
        await pg.evaluate("__m.tts=[]; __m.mic=[]")
        n0 = len(calls); await pg.click('#ai-act-live'); await pg.wait_for_timeout(500)
        ok('live bar visible', await pg.locator('#ai-live').is_visible() and await pg.evaluate("document.getElementById('ai-bar').classList.contains('live')"))
        ok('live: listening', 'Poslušam' in await pg.inner_text('#lv-st'))
        await shot('95_live_listen')
        await pg.wait_for_timeout(4600)
        ok('live: transcribed + asked + answered', len(calls) >= n0 + 2 and await pg.locator('#ai-msgs .bub.u').count() == 1 and await pg.locator('#ai-msgs .bub.m').count() == 1, (len(calls) - n0))
        ok('live: reply spoken', len(await pg.evaluate('__m.tts')) >= 1)
        await pg.wait_for_timeout(1500)
        ok('live: listens again after answer', 'Poslušam' in await pg.inner_text('#lv-st') and await pg.evaluate("__m.mic.filter(x=>x==='resume').length") >= 1)
        await pg.click('#lv-end'); await pg.wait_for_timeout(300)
        ok('live ended: bar hidden, mic released', not await pg.locator('#ai-live').is_visible() and 'stop' in await pg.evaluate('__m.mic'))
        ok('live: normal input back', await pg.locator('#ai-ta').is_visible())
        # odhod z zaslona konča glasovni pogovor
        await pg.click('#ai-act-live') if await pg.locator('#ai-act-live').is_visible() else await pg.evaluate("liveStart()")
        await pg.wait_for_timeout(400); ok('live restarts', await pg.evaluate('LV.on'))
        await pg.evaluate("go('#list')"); await pg.wait_for_timeout(300)
        ok('leaving AI tab ends live', not await pg.evaluate('LV.on') and not await pg.locator('#ai-live').is_visible())
        await pg.evaluate("go('#ai')"); await pg.wait_for_timeout(200)
        # ---------- zgodovina ----------
        await pg.evaluate("A.msgs=[]; A.id=uid(); renderAi()")
        await pg.fill('#ai-ta', 'Drugi pogovor o fiziki'); await pg.click('#ai-send'); await pg.wait_for_timeout(900)
        await pg.click('#ai-more'); await pg.click('#menu button:has-text("Zgodovina")'); await pg.wait_for_timeout(250)
        rows = await pg.locator('#dlg .hrow .lrow span').all_inner_texts()
        ok('history lists chats', 'Drugi pogovor o fiziki' in rows and 'Stara vprašanje' in rows and len(rows) >= 3, rows)
        await shot('96_history')
        await pg.click('#dlg .hrow:has-text("Stara vprašanje") .lrow'); await pg.wait_for_timeout(300)
        ok('opens old chat', await pg.evaluate("A.msgs.length===2 && A.msgs[0].t==='Stara vprašanje'"))
        await pg.click('#ai-more'); await pg.click('#menu button:has-text("Zgodovina")'); await pg.wait_for_timeout(250)
        n = await pg.locator('#dlg .hrow').count()
        await pg.click('#dlg .hrow:has-text("Drugi pogovor") .hdel'); await pg.wait_for_timeout(200)
        ok('delete chat', await pg.locator('#dlg .hrow').count() == n - 1)
        await pg.keyboard.press('Escape')
        await pg.reload(); await pg.wait_for_timeout(500)
        ok('history persists', await pg.evaluate("CH.length>=2 && !CH.some(c=>c.title.startsWith('Drugi pogovor'))"))
        # ---------- nastavitve modela ----------
        await pg.evaluate("aiSettings()"); await pg.wait_for_timeout(200)
        await pg.select_option('#ai-pref', 'fast'); await pg.click('#dlg .dbtns button:has-text("Shrani")'); await pg.wait_for_timeout(100)
        await pg.evaluate("A.msgs=[]; A.id=uid(); renderAi()")
        await pg.fill('#ai-ta', 'hitro'); await pg.click('#ai-send'); await pg.wait_for_timeout(800)
        ok('fast model preference used', calls[-1]['model'] == 'gemini-flash-lite-latest', calls[-1]['model'])
        ok('no page errors', not errs, errs)
        # ---------- postavitve ----------
        for (w, h) in [(320, 568), (360, 640), (412, 915), (768, 1024), (915, 412), (1366, 768)]:
            await pg.set_viewport_size({'width': w, 'height': h}); await pg.wait_for_timeout(250)
            await pg.evaluate("go('#ai'); A.msgs=[]; renderAi()"); await pg.wait_for_timeout(250)
            r = await pg.evaluate("""(()=>{const d=document.documentElement, q=s=>document.querySelector(s).getBoundingClientRect(); const bar=q('#ai-bar'), s=q('#ai-send'), m=q('#ai-mic'); return {ov:d.scrollWidth>d.clientWidth+1, sOk:s.right<=innerWidth&&s.bottom<=innerHeight, mOk:m.right<=innerWidth, bar:bar.bottom<=innerHeight+1}})()""")
            ok(f'{w}x{h}: new AI bar fits', not r['ov'] and r['sOk'] and r['mOk'] and r['bar'], r)
        await pg.set_viewport_size({'width': 412, 'height': 915}); await pg.wait_for_timeout(200)
        await pg.evaluate("go('#ai')"); await pg.wait_for_timeout(300); await shot('97_ai_home')
        await pg.evaluate("liveStart()"); await pg.wait_for_timeout(300)
        await pg.set_viewport_size({'width': 320, 'height': 568}); await pg.wait_for_timeout(300)
        r = await pg.evaluate("""(()=>{const q=s=>document.querySelector(s).getBoundingClientRect(), e=q('#lv-end'), b=q('#lv-big'); return e.right<=innerWidth && b.left>=0 && e.bottom<=innerHeight})()""")
        ok('live bar fits at 320', r)
        await shot('98_live_320'); await pg.evaluate("liveEnd()")
        await b.close()
        # ---------- brskalnik brez izvornega TTS ----------
        b2 = await p.chromium.launch(executable_path='/usr/bin/google-chrome', headless=True, args=['--no-sandbox'])
        c2 = await b2.new_context(viewport={'width': 1280, 'height': 800})
        await c2.add_init_script("""window.__sp=[]; window.SpeechSynthesisUtterance=function(t){this.text=t}; Object.defineProperty(window,'speechSynthesis',{value:{speak(u){window.__sp.push(u.text);setTimeout(()=>u.onend&&u.onend({}),15)},cancel(){},getVoices(){return[]}}});""")
        p2 = await c2.new_page(); e2 = []; p2.on('pageerror', lambda e: e2.append(str(e)))
        await p2.goto(URL); await p2.wait_for_timeout(400)
        r = await p2.evaluate("(async()=>{const a=ttsAvail(); const r=await ttsSay('Prvi stavek je tukaj. Drugi stavek je tudi tukaj.\\n\\nTretji odstavek.'); return [a,r,__sp.length]})()")
        ok('browser TTS fallback speaks', r[0] and r[1] == 'done' and r[2] >= 1, r)
        r = await p2.evaluate("(()=>{const long=('Beseda '.repeat(80)).trim()+'. Konec.'; const c=ttsChunks(long); return [c.length, Math.max(...c.map(x=>x.length))]})()")
        ok('long text split into short chunks', r[0] >= 2 and r[1] <= 200, r)
        ok('chunks ignore punctuation-only', await p2.evaluate("ttsChunks('... --- !!!').length===0"))
        ok('no page errors (browser)', not e2, e2)
        await b2.close()
    print('RESULT', sum(res), '/', len(res))
asyncio.run(main())
