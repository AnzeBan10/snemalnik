# Delo v ozadju: okno »Delam …« se da skriti (Skrij / nazaj / dotik zunaj), trak z napredkom, na koncu sporočilo »Odpri« brez preskoka, napake v traku, preklic, storitev v ospredju
import asyncio, json, sys, os
from playwright.async_api import async_playwright
URL = 'file://' + os.path.abspath(os.path.join(os.path.dirname(__file__), '..', 'snemalnik.html'))
MOCK = r'''(() => { window.__work = []; window.__awake = [];
  window.Android = { workOn(t) { window.__work.push('on'); }, workOff() { window.__work.push('off'); }, keepAwake(on) { window.__awake.push(!!on); }, recService() {}, ttsSpeak() {}, ttsStop() {} };
})();'''
async def main():
    res = []
    ok = lambda n, c, extra='': (res.append(bool(c)), print(('PASS ' if c else 'FAIL ') + n + (' ' + str(extra)[:300] if extra and not c else '')))
    st = {'gate': asyncio.Event(), 'mode': 'ok', 'n': 0}
    async def gh(route):
        r = route.request
        if r.method == 'GET': return await route.fulfill(status=200, content_type='application/json', body=json.dumps({'models': [{'name': 'models/gemini-3.5-flash', 'supportedGenerationMethods': ['generateContent']}]}))
        st['n'] += 1; await st['gate'].wait()
        if st['mode'] == 'key': return await route.fulfill(status=400, content_type='application/json', body=json.dumps({'error': {'message': 'API key not valid. Please pass a valid API key.'}}))
        return await route.fulfill(status=200, content_type='application/json', body=json.dumps({'candidates': [{'content': {'parts': [{'text': '# Popravljeno\n\nNovo besedilo po AI urejanju.'}]}, 'finishReason': 'STOP'}]}))
    async with async_playwright() as p:
        b = await p.chromium.launch(executable_path='/usr/bin/google-chrome', headless=True, args=['--no-sandbox'])
        ctx = await b.new_context(viewport={'width': 412, 'height': 915}); await ctx.add_init_script(MOCK); await ctx.route('**/generativelanguage.googleapis.com/**', gh)
        pg = await ctx.new_page(); errs = []; pg.on('pageerror', lambda e: errs.append(str(e)))
        await pg.goto(URL); await pg.wait_for_timeout(1500)
        await pg.evaluate("S.gkey='AIzaTESTTESTTESTTESTTESTTEST'; S.narrAuto=false; saveS()")
        mk = lambda t, md: pg.evaluate("async ([t, md]) => { const n = newNote({ title: t, md }); await DB.putNote(n); return n.id; }", [t, md])
        A = await mk('Prva', '# Prva\n\nStaro besedilo A.'); B = await mk('Druga', '# Druga\n\nStaro besedilo B.')
        # 1) dialog viden z gumboma Prekliči in Skrij
        await pg.evaluate("id => go('#note/' + id)", A); await pg.wait_for_function("cur==='note' && N.note && N.note.id", timeout=3000)
        await pg.evaluate("aiEdit('Popravi'); 0"); await pg.wait_for_selector('#dlg .spin', timeout=3000)
        btns = await pg.eval_on_selector_all('#dlg .dbtns button', 'els=>els.map(e=>e.textContent)')
        ok('okno Delam …: Prekliči + Skrij', btns == ['Prekliči', 'Skrij'], btns)
        ok('opomba pove, da lahko skriješ', 'Skrij' in await pg.inner_text('#dlg .hint'))
        ok('zaslon ostane prižgan, storitev v ospredju', await pg.evaluate("KEEP.size") == 1 and 'on' in await pg.evaluate("window.__work"))
        # 2) Skrij: okno izgine, trak pokaže delo, zaslon spodaj je uporaben
        await pg.click('#dlg .dbtns button:last-child'); await pg.wait_for_timeout(150)
        ok('po Skrij okno izgine', await pg.locator('#ov').is_hidden())
        ok('trak na vrhu kaže delo', await pg.is_visible('#jobs .jb') and 'AI ureja zapiske' in await pg.inner_text('#jobs'))
        ok('trak ne zakriva celega zaslona (aplikacija se da uporabljati)', await pg.evaluate("(() => { const r = document.getElementById('jobs').getBoundingClientRect(); return r.height < 80; })()"))
        # uporabnik med delom odide na drug zaslon (npr. snemanje)
        await pg.evaluate("go('#rec')"); await pg.wait_for_timeout(300)
        ok('trak ostane na drugih zaslonih', await pg.is_visible('#jobs .jb') and await pg.evaluate("cur") == 'rec')
        # 3) konec dela med snemanjem: ne preskoči, sporočilo z gumbom Odpri
        st['gate'].set(); await pg.wait_for_selector('#jobs .jb.ok', timeout=5000)
        ok('konec dela: ostane na zaslonu za snemanje', await pg.evaluate("cur") == 'rec')
        ok('sporočilo z gumbom Odpri', 'Končano' in await pg.inner_text('#jobs') and await pg.is_visible('#jobs .ja'))
        ma = await pg.evaluate("id => DB.note(id)", A)
        ok('zapisek A je v ozadju posodobljen in shranjen, stara različica ostane za razveljavitev', 'Novo besedilo' in ma['md'] and 'Staro besedilo A' in (ma['prev'] or ''), ma['md'])
        ok('zaslon in storitev sproščena po koncu', await pg.evaluate("KEEP.size") == 0 and (await pg.evaluate("window.__work"))[-1] == 'off', await pg.evaluate("window.__work"))
        await pg.click('#jobs .ja'); await pg.wait_for_timeout(400)
        ok('Odpri: odpre zapisek z novim besedilom', await pg.evaluate("cur") == 'note' and 'Novo besedilo' in await pg.inner_text('#nt-body') and await pg.is_hidden('#jobs'))
        # 4) dialog ostane viden: zapisek se posodobi na mestu, brez sporočila v traku
        st['gate'].clear()
        await pg.evaluate("aiEdit('Se enkrat'); 0"); await pg.wait_for_selector('#dlg .spin'); st['gate'].set(); await pg.wait_for_function("document.getElementById('ov').hidden", timeout=5000); await pg.wait_for_timeout(200)
        ok('gledano delo: brez traku, ostane v zapisku', await pg.is_hidden('#jobs') and await pg.evaluate("cur") == 'note')
        # 5) nazaj (Android) skrije, ne prekine
        st['gate'].clear()
        await pg.evaluate("aiEdit('Tretjic'); 0"); await pg.wait_for_selector('#dlg .spin')
        back = await pg.evaluate("window.onAndroidBack()")
        ok('gumb nazaj skrije okno in delo teče', back is True and await pg.locator('#ov').is_hidden() and await pg.is_visible('#jobs .jb') and await pg.evaluate("JOBS.length") == 1)
        # odpri iz traku in prekliči
        await pg.click('#jobs .jb'); await pg.wait_for_selector('#dlg .spin')
        ok('dotik na trak spet odpre okno', await pg.is_visible('#dlg .spin') and await pg.is_hidden('#jobs'))
        await pg.click('#dlg .dbtns button:first-child'); await pg.wait_for_timeout(300)
        ok('Prekliči: delo ustavljeno, ni traku, sproščeno', await pg.evaluate("JOBS.length") == 0 and await pg.is_hidden('#jobs') and await pg.evaluate("KEEP.size") == 0 and 'Preklicano' in await pg.inner_text('#toast'))
        st['gate'].set()
        # 6) dotik zunaj okna skrije
        st['gate'].clear()
        await pg.evaluate("aiEdit('Cetrtic'); 0"); await pg.wait_for_selector('#dlg .spin')
        await pg.mouse.click(5, 5); await pg.wait_for_timeout(150)
        ok('dotik zunaj okna skrije', await pg.locator('#ov').is_hidden() and await pg.is_visible('#jobs .jb'))
        st['gate'].set(); await pg.wait_for_selector('#jobs .jb.ok', timeout=5000); await pg.click('#jobs .jx'); await pg.wait_for_timeout(100)
        ok('sporočilo se da zapreti (×)', await pg.is_hidden('#jobs'))
        # 7) napaka, ko je okno skrito: sporočilo v traku, pojasnilo ob dotiku
        st['gate'].clear(); st['mode'] = 'key'
        await pg.evaluate("aiEdit('Napaka'); 0"); await pg.wait_for_selector('#dlg .spin'); await pg.click('#dlg .dbtns button:last-child')
        st['gate'].set(); await pg.wait_for_selector('#jobs .jb.err', timeout=5000)
        ok('napaka v ozadju: ni pojavnega okna, je opozorilo v traku', await pg.locator('#ov').is_hidden() and 'Ni uspelo' in await pg.inner_text('#jobs'))
        await pg.click('#jobs .ja'); await pg.wait_for_timeout(150)
        ok('Poglej: pokaže razlago napake', await pg.is_visible('#dlg') and 'ključ' in (await pg.inner_text('#dlg')).lower())
        await pg.click('#dlg .dbtns button:first-child'); st['mode'] = 'ok'
        # 8) dve deli hkrati na dveh zapiskih: oba se končata, vsak zapisek pravilen, storitev se izklopi šele po drugem
        st['gate'].clear(); st['n'] = 0; w0 = len(await pg.evaluate("window.__work"))
        await pg.evaluate("id => go('#note/' + id)", A); await pg.wait_for_function("N.note && N.note.id === " + json.dumps(A)); await pg.wait_for_timeout(200)
        await pg.evaluate("aiEdit('A2'); 0"); await pg.wait_for_selector('#dlg .spin'); await pg.click('#dlg .dbtns button:last-child')
        await pg.evaluate("id => go('#note/' + id)", B); await pg.wait_for_function("N.note && N.note.id === " + json.dumps(B)); await pg.wait_for_timeout(200)
        await pg.evaluate("aiEdit('B2'); 0"); await pg.wait_for_selector('#dlg .spin'); await pg.click('#dlg .dbtns button:last-child')
        ok('dve deli: dve vrstici v traku', await pg.locator('#jobs .jb').count() == 2 and await pg.evaluate("KEEP.size") == 2)
        st['gate'].set(); await pg.wait_for_function("JOBS.length === 0", timeout=6000); await pg.wait_for_timeout(300)
        mb = await pg.evaluate("id => DB.note(id)", B); ma = await pg.evaluate("id => DB.note(id)", A)
        ok('oba zapiska posodobljena', 'Novo besedilo' in mb['md'] and 'Novo besedilo' in ma['md'])
        ok('odprt zapisek B je osvežen na zaslonu, ostal v zapisku', 'Novo besedilo' in await pg.inner_text('#nt-body') and await pg.evaluate("cur") == 'note')
        wk = (await pg.evaluate("window.__work"))[w0:]
        ok('storitev: dvakrat vklopljena, izklopljena šele ob koncu zadnjega', wk.count('off') == 1 and wk[-1] == 'off' and await pg.evaluate("KEEP.size") == 0, wk)
        ok('brez napak v strani', not errs, errs[:3])
        await pg.screenshot(path=os.path.join(os.path.dirname(__file__), 'vp', 'jobs_last.png')) if os.path.isdir(os.path.join(os.path.dirname(__file__), 'vp')) else None
        await b.close()
    print('RESULT', sum(res), '/', len(res))
asyncio.run(main())
