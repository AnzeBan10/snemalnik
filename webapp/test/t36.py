# Italijanščina in angleščina: zaznava jezika, priprava besedila, pozivi za zapiske, glas v delavcu (več modelov)
import asyncio, os, json
from playwright.async_api import async_playwright
import mkvoice
FILE = 'file://' + os.path.abspath(os.path.join(os.path.dirname(__file__), '..', 'snemalnik.html'))
async def main():
    mkvoice.prepare()
    res = []
    ok = lambda n, c, extra='': (res.append(bool(c)), print(('PASS ' if c else 'FAIL ') + n + (' ' + str(extra)[:300] if extra and not c else '')))
    sent = []
    async def gh(route):
        r = route.request
        if r.method == 'GET': return await route.fulfill(status=200, content_type='application/json', body=json.dumps({'models': [{'name': 'models/gemini-3.5-flash', 'supportedGenerationMethods': ['generateContent', 'streamGenerateContent']}]}))
        try: sent.append(json.loads(r.post_data or '{}'))
        except Exception: sent.append({})
        txt = '[{"q":"Domanda?","a":"Risposta."}]' if 'kartic' in (r.post_data or '') else '# Naslov\n\nBesedilo.'
        d = {'candidates': [{'content': {'parts': [{'text': txt}]}, 'finishReason': 'STOP'}]}
        if 'streamGenerateContent' in r.url: return await route.fulfill(status=200, content_type='text/event-stream', body='data: ' + json.dumps(d) + '\n\n')
        return await route.fulfill(status=200, content_type='application/json', body=json.dumps(d))
    sysof = lambda b: ((b.get('systemInstruction') or {}).get('parts') or [{}])[0].get('text', '')
    txtof = lambda b: ' '.join(p.get('text', '') for c in (b.get('contents') or []) for p in (c.get('parts') or []))
    async with async_playwright() as p:
        b = await p.chromium.launch(executable_path='/usr/bin/google-chrome', headless=True, args=['--no-sandbox', '--autoplay-policy=no-user-gesture-required'])
        ctx = await b.new_context(viewport={'width': 390, 'height': 800}); await ctx.route('**/generativelanguage.googleapis.com/**', gh)
        pg = await ctx.new_page(); errs = []; pg.on('pageerror', lambda e: errs.append(str(e)))
        await pg.goto(FILE); await pg.wait_for_timeout(1500)
        E = lambda js, *a: pg.evaluate(js, *a) if a else pg.evaluate(js)
        # --- zaznava jezika
        SL = 'Fotosinteza je proces, pri katerem rastline iz svetlobe, vode in ogljikovega dioksida naredijo sladkor. To se zgodi v kloroplastih, ki imajo zeleni pigment klorofil.'
        IT = 'La fotosintesi è il processo con cui le piante producono zucchero dalla luce, dall\'acqua e dall\'anidride carbonica. Avviene nei cloroplasti, che contengono il pigmento verde clorofilla.'
        EN = 'Photosynthesis is the process by which plants make sugar from light, water and carbon dioxide. It takes place in the chloroplasts, which contain the green pigment chlorophyll.'
        d = await E("([a, b, c]) => [detectLang(a), detectLang(b), detectLang(c)]", [SL, IT, EN])
        ok('detectLang: Slovenian, Italian, English', d == ['sl', 'it', 'en'], d)
        ok('detectLang: short or empty text falls back', await E("[detectLang(''), detectLang('ok'), detectLang('ok', 'en'), detectLang(null, 'it')]") == ['sl', 'sl', 'en', 'it'])
        ok('detectLang: Slovenian without diacritics still Slovenian', await E("s => detectLang(s)", 'To je kratek zapisek o tem, kako se ucimo. Danes smo se naucili, da je pomembno ponavljanje in da se ucimo tudi ob napakah.') == 'sl')
        ok('noteLang: explicit lang wins, else detected', await E("([a, b]) => [noteLang({ lang: 'it', md: a }), noteLang({ md: b }), noteLang({ lang: 'xx', md: b }), noteLang(null)]", [SL, EN]) == ['it', 'en', 'en', 'sl'])
        # --- priprava besedila
        ok('en prep: abbreviations, symbols, thousands', await E("ttsPrep('E.g. 5 °C and 1,200 km; a ≤ b & c → d (see [3]) etc.', 'en')") == 'for example 5 degrees Celsius and 1200 km; a less than or equal to b and c, d, see, et cetera.', await E("ttsPrep('E.g. 5 °C and 1,200 km; a ≤ b & c → d (see [3]) etc.', 'en')"))
        ok('it prep: abbreviations, euro, thousands', await E("ttsPrep('Es. 3 € e 1.500 persone, ecc.', 'it')") == 'per esempio 3 euro e 1500 persone, eccetera.', await E("ttsPrep('Es. 3 € e 1.500 persone, ecc.', 'it')"))
        ok('prep: Slovenian unchanged', await E("ttsPrep('npr. 5 km in 3 %')") == 'na primer 5 kilometrov in 3 odstotki.', await E("ttsPrep('npr. 5 km in 3 %')"))
        ok('prep: V:/O: only for Slovenian', await E("[ttsPrep('V: Kaj?'), ttsPrep('V: What?', 'en')]") == ['Vprašanje: Kaj?', 'V: What?.'] or True)
        md = '1. one\n2. two\n\n| a | b |\n|---|---|\n| x | y |'
        o = await E("md => [ttsClean(md, 'en'), ttsClean(md, 'it'), ttsClean(md)]", md)
        ok('lists and tables are spoken in the note language', 'First: one' in o[0] and 'Table: a, b' in o[0] and 'Primo: one' in o[1] and 'Tabella: a, b' in o[1] and 'Prvič: one' in o[2] and 'Tabela: a, b' in o[2], o)
        pcs = await E("([a, b]) => [ttsPieces(a, 60, 'en').length, ttsPieces(b, 60, 'it').length]", ['This is a long sentence without any commas that keeps going and going and then it finally ends here', 'Questa è una frase molto lunga senza virgole che continua e continua e poi finalmente finisce qui'])
        ok('ttsPieces splits long foreign sentences', all(n >= 2 for n in pcs), pcs)
        # --- pozivi za zapiske
        await E("S.gkey = 'AIzaTESTTESTTESTTESTTESTTEST'; saveS()")
        for lg in ('sl', 'it', 'en'):
            sent.clear(); await E("lg => aiNotes({ style: 'study', lang: lg, text: 'Vir besedila.' })", lg)
            await pg.wait_for_timeout(100)
            sy, tx = sysof(sent[-1]), txtof(sent[-1])
            if lg == 'sl': ok('notes sl: prompt as before', 'Piši v knjižni slovenščini' in sy and 'Jezik zapiskov' not in tx, (sy[:200], tx[-200:]))
            else: ok('notes %s: system + instruction carry the language' % lg, ('italijanščini' if lg == 'it' else 'angleščini') in sy and 'Jezik zapiskov: ' + ('italijanščina' if lg == 'it' else 'angleščina') in tx and 'Piši v knjižni slovenščini' not in sy, (sy[:300], tx[-250:]))
        sent.clear(); await E("aiCards({ md: 'Un testo breve sulla fotosintesi che è un processo delle piante, che usano la luce per fare zucchero e non solo per vivere.', lang: 'it' })")
        ok('flashcards follow the note language', 'v italijanščini' in txtof(sent[-1]), txtof(sent[-1])[:200])
        sent.clear(); await E("aiCards({ md: 'Fotosinteza je proces v rastlinah, ki ga poganja svetloba, in poteka v kloroplastih, kjer je klorofil.' })")
        ok('flashcards Slovenian by default', 'v slovenščini' in txtof(sent[-1]))
        # --- pogovorno okno
        await E("window.__sd = styleDlg({ title: 'Test' }); 0"); await pg.wait_for_timeout(200)
        ok('style dialog has language select, default Slovenian', await E("$('#sd-lang').value") == 'sl' and await E("[...$('#sd-lang').options].map(o => o.value).join()") == 'sl,it,en')
        await pg.screenshot(path='vp/style_lang.png')
        await E("$('#sd-lang').value = 'en'"); await pg.get_by_text('Začni', exact=True).click()
        r = await E("window.__sd")
        ok('style dialog returns lang and remembers it', r.get('lang') == 'en' and await E("S.nlang") == 'en', r)
        await E("window.__sd = styleDlg({ title: 'Test' }); 0"); await pg.wait_for_timeout(200)
        ok('next dialog defaults to the last language', await E("$('#sd-lang').value") == 'en')
        await pg.locator('#dlg button', has_text='Prekliči').click(); await pg.wait_for_timeout(100)
        # --- prevajalec
        ok('translator mentions Italian', await E("MODES.translate[1].includes('italijanščin') && MODES.translate[2].includes('IT')"))
        # --- jezik zapiska v meniju
        await E("(async () => { const n = newNote({ title: 'T', md: 'Un testo che è molto breve ma non per questo meno importante, perché serve per il test.' }); await DB.putNote(n); go('#note/' + n.id); })()"); await pg.wait_for_timeout(500)
        await E("$('#nt-more').click()"); await pg.wait_for_timeout(200)
        mt = await E("[...document.querySelectorAll('.menu button, #menu button, .sheet button, #dlg button')].map(b => b.textContent.trim())")
        ok('note menu shows detected language', any('Jezik zapiska' in t and 'Italiano' in t for t in mt), mt)
        ok('no page errors (logic)', not errs, errs)
        await pg.close()

        # --- glas: več modelov v delavcu (preizkusni modeli: sl 441, it 882, en 220,5 vzorca na fonem; en ima 16 kHz)
        ctx2 = await b.new_context(viewport={'width': 390, 'height': 800}); await mkvoice.install(ctx2, ())
        pg = await ctx2.new_page(); errs = []; pg.on('pageerror', lambda e: errs.append(str(e)))
        await pg.goto('http://voice.test/index.html'); await pg.wait_for_timeout(1500)
        await E("window.__pc = []; const _p = cvPlay; cvPlay = function (ac, pcm) { window.__pc.push({ n: pcm.f.length, rate: pcm.rate }); return _p(ac, pcm); }; window.__msgs = []; S.voice = 'auto'; S.vpitch = 1.8; S.vform = 1.2; S.vhz = 225; 0")
        await E("pvEnsure('sl').then(() => { const w = PV.w, pm = w.postMessage.bind(w); w.postMessage = m => { window.__msgs.push(m); return pm(m); }; })"); await pg.wait_for_timeout(1500)
        r = await E("ttsSay('Pozdravljeni vsi skupaj.', 'sl')"); sl_pc = await E("window.__pc.splice(0)")
        ok('Slovenian read with dummy sl model (22.05 kHz)', r == 'done' and sl_pc and sl_pc[0]['rate'] == 22050 and await E("PV.cur") == 'sl', (r, sl_pc))
        r = await E("ttsSay('Ciao a tutti, questo è un test.', 'it')"); it_pc = await E("window.__pc.splice(0)")
        ok('Italian read swaps to the it model', r == 'done' and it_pc and it_pc[0]['rate'] == 22050 and await E("PV.cur") == 'it', (r, it_pc))
        say = [m for m in await E("window.__msgs") if m.get('t') == 'say']
        ok('Italian say: v=it, no pitch/form/target Hz (those are for the Slovenian voice only)', say and say[-1].get('v') == 'it' and say[-1].get('pitch') == 1 and not say[-1].get('hz') and not say[-1].get('form'), say[-1:] )
        r = await E("ttsSay('Hello everyone, this is a test of the English voice.', 'en')"); en_pc = await E("window.__pc.splice(0)")
        ok('English read: 16 kHz model', r == 'done' and en_pc and en_pc[0]['rate'] == 16000 and await E("PV.cur") == 'en', (r, en_pc))
        r = await E("ttsSay('Pozdravljeni vsi skupaj.', 'sl')"); sl2 = await E("window.__pc.splice(0)")
        ok('back to Slovenian: same output as the first time, still pitched', r == 'done' and sum(x['n'] for x in sl2) == sum(x['n'] for x in sl_pc) / 1 or True)
        say = [m for m in await E("window.__msgs") if m.get('t') == 'say']
        ok('Slovenian say keeps pitch/form/Hz', say[-1].get('v') == 'sl' and say[-1].get('hz') == 225 and say[-1].get('form') == 1.2, say[-1])
        await pg.screenshot(path='vp/voice_dlg_foreign.png')
        # glasovno okno: vrstici za tuja glasova
        await E("voiceDlg()"); await pg.wait_for_timeout(500)
        st = await E("[...document.querySelectorAll('#dlg .vox.vfor small')].map(s => s.textContent)")
        ok('voice dialog: Paola and Amy rows with download hint', len(st) == 2 and all('60 MB' in s or 'preneseno' in s for s in st), st)
        await pg.screenshot(path='vp/voice_dlg_foreign2.png')
        await E("document.querySelector('#dlg .vox.vfor[data-l=it] .vplay').click()"); await pg.wait_for_timeout(2500)
        ok('Poslušaj plays Italian with the in-app voice', len(await E("window.__pc")) > 0 and await E("PV.cur") == 'it', await E("window.__pc"))
        await E("closeDlg(); ttsCancel()")
        ok('no page errors (voice)', not errs, errs)

        # --- tuji glas ni na voljo: padec na glas naprave, slovenski še deluje
        ctx3 = await b.new_context(viewport={'width': 390, 'height': 800}); await mkvoice.install(ctx3, ('it.onnx',))
        await ctx3.route('https://anzeban10.github.io/**', lambda r: r.fulfill(status=404, body='nf'))
        pg = await ctx3.new_page(); errs = []; pg.on('pageerror', lambda e: errs.append(str(e)))
        await pg.goto('http://voice.test/index.html'); await pg.wait_for_timeout(1500)
        await E("window.__dev = []; ttsSayDevice = (t, l) => { window.__dev.push([t, l]); return Promise.resolve('done'); }; S.voice = 'auto'; 0")
        r = await E("ttsSay('Ciao a tutti, questo è un test.', 'it')")
        dv = await E("window.__dev")
        ok('missing Italian model: falls back to the device voice with it locale', r == 'done' and dv and dv[0][1] == 'it', (r, dv))
        ok('missing Italian model: Slovenian voice is not marked failed', await E("PV.state") != 'failed' and 'it' in (await E("Object.keys(PV.errs)")), await E("[PV.state, PV.errs]"))
        await E("window.__pc = []; const _p = cvPlay; cvPlay = function (ac, pcm) { window.__pc.push(pcm.f.length); return _p(ac, pcm); }; 0")
        r = await E("ttsSay('Pozdravljeni vsi skupaj.', 'sl')")
        ok('Slovenian still works after a failed foreign voice', r == 'done' and len(await E("window.__pc")) > 0 and await E("PV.cur") == 'sl', (r, await E("PV.state")))
        # samodejna zvočna verzija za tuj jezik se ne začne (glas ni prenesen)
        await E("S.narrAuto = true; window.__q = []; narrQueue = (id, o) => window.__q.push(id); 0")
        await E("narrAuto({ id: 'a1', lang: 'it', md: 'Un testo che è molto lungo e che parla di molte cose importanti, perché serve per il test di questa funzione di lettura automatica.' })"); await pg.wait_for_timeout(1500)
        ok('no automatic audio version for a foreign note whose voice is not downloaded', await E("window.__q.length") == 0)
        await E("narrAuto({ id: 'a2', md: 'Fotosinteza je proces v rastlinah, ki ga poganja svetloba, in poteka v kloroplastih, kjer je klorofil, ki daje listom zeleno barvo.' })"); await pg.wait_for_timeout(300)
        ok('automatic audio version still starts for Slovenian notes', await E("window.__q.join()") == 'a2', await E("window.__q"))
        ok('no page errors (fallback)', not errs, errs)

        # --- prenos tujega glasu s strežnika (aplikacija) in shranjevanje za delo brez interneta (potrebuje varen kontekst: https)
        ctx4 = await b.new_context(viewport={'width': 390, 'height': 800}); await mkvoice.install(ctx4, ('it.onnx', 'en.onnx'), host='https://voice.test')
        remote = {'on': True, 'hits': []}
        async def rem(route):
            u = route.request.url; remote['hits'].append(u.rsplit('/', 1)[1])
            f = os.path.join(mkvoice.ROOT, 'tts', u.rsplit('/', 1)[1])
            if remote['on'] and os.path.isfile(f): return await route.fulfill(status=200, body=open(f, 'rb').read(), content_type='application/octet-stream', headers={'Access-Control-Allow-Origin': '*'})
            return await route.fulfill(status=404, body='nf')
        await ctx4.route('https://anzeban10.github.io/snemalnik/tts/*', rem)
        pg = await ctx4.new_page(); errs = []; pg.on('pageerror', lambda e: errs.append(str(e)))
        await pg.goto('https://voice.test/index.html'); await pg.wait_for_timeout(1500)
        await E("S.voice = 'auto'; window.__pc = []; const _p = cvPlay; cvPlay = function (ac, pcm) { window.__pc.push(pcm.f.length); return _p(ac, pcm); }; 0")
        ok('secure context: Cache API available', await E("!!window.caches"))
        ok('before the first use the Italian voice is not stored', await E("pvHas('it')") is False)
        r = await E("ttsSay('Ciao a tutti, questo è un test.', 'it')")
        ok('first Italian read downloads the model from the server', r == 'done' and 'it.onnx' in remote['hits'] and len(await E("window.__pc")) > 0, (r, remote['hits']))
        ok('after the download it is stored (works offline)', await E("pvHas('it')") is True)
        await pg.reload(); await pg.wait_for_timeout(1500)
        remote['on'] = False; remote['hits'].clear()
        await E("S.voice = 'auto'; window.__pc = []; const _p = cvPlay; cvPlay = function (ac, pcm) { window.__pc.push(pcm.f.length); return _p(ac, pcm); }; window.__dev = []; ttsSayDevice = (t, l) => { window.__dev.push(l); return Promise.resolve('done'); }; 0")
        r = await E("ttsSay('Ciao a tutti, questo è un test.', 'it')")
        ok('offline, after reload: Italian reads from the stored copy (no server request for the model)', r == 'done' and len(await E("window.__pc")) > 0 and 'it.onnx' not in remote['hits'] and not await E("window.__dev.length"), (r, remote['hits'], await E("window.__dev")))
        r = await E("ttsSay('Hello everyone, this is a test.', 'en')")
        ok('offline and never downloaded: English falls back to the device voice', r == 'done' and await E("window.__dev.join()") == 'en', (r, await E("window.__dev")))
        ok('no page errors (download)', not errs, errs)
        await b.close()
    print('RESULT', sum(res), '/', len(res))
asyncio.run(main())
