# Zvočna verzija zapiskov: samodejna priprava, predvajalnik, shranjevanje, preklic, zastarelost, brisanje
import asyncio, json, sys, os
sys.path.insert(0, os.path.dirname(__file__))
import mkvoice
from playwright.async_api import async_playwright
URL = 'http://voice.test/index.html'
MD = ('# Fotosinteza\n\nFotosinteza je proces, pri katerem rastline pretvorijo svetlobo v kemično energijo, npr. v glukozo.\n\n## Faze\n\n- Svetlobna faza: poteka v tilakoidah (cca. 50 %)\n- Calvinov cikel: poteka v stromi, tj. brez svetlobe\n\nKončni rezultat: CO2 + H2O → glukoza + O2.\n')
MOCK = r'''(() => { window.Android = { ttsSpeak(t, l, id) { setTimeout(() => window.onNativeTts(id, 'done'), 20); }, ttsStop() {}, ttsSettings() {} }; })();'''
async def newpage(b, key=True):
    ctx = await b.new_context(viewport={'width': 412, 'height': 915}); await ctx.add_init_script(MOCK)
    await mkvoice.install(ctx)
    pg = await ctx.new_page(); errs = []; pg.on('pageerror', lambda e: errs.append(str(e)))
    await pg.goto(URL); await pg.wait_for_timeout(600)
    await pg.evaluate("S.gkey=%s; S.voice='auto'; saveS()" % ("'AIzaTESTTESTTESTTESTTESTTEST'" if key else "''"))
    return ctx, pg, errs
async def mknote(pg, md=MD):
    return await pg.evaluate("async md => { const n = newNote({ title: 'Test', md }); await DB.putNote(n); return n.id; }", md)
async def main():
    mkvoice.prepare()
    res = []
    ok = lambda n, c, extra='': (res.append(bool(c)), print(('PASS ' if c else 'FAIL ') + n + (' ' + str(extra)[:300] if extra and not c else '')))
    async with async_playwright() as p:
        b = await p.chromium.launch(executable_path='/usr/bin/google-chrome', headless=True, args=['--no-sandbox', '--autoplay-policy=no-user-gesture-required'])
        # 0) normalizacija besedila
        ctx, pg, errs = await newpage(b)
        t = await pg.evaluate("narrNorm(%s)" % json.dumps('Npr. 50 % vode, tj. cca. 20 °C → glej (str. 5)\nNaslov\nA = B'))
        ok('normalizacija: okrajšave in znaki', 'na primer' in t.lower() and 'odstotkov' in t and 'to je' in t and 'stopinj Celzija' in t and '→' not in t and 'približno' in t, t)
        ok('normalizacija: vsaka vrstica se konča s ločilom', all(l[-1] in '.!?…:;' for l in t.split('\n')), t)
        segs = await pg.evaluate("narrSegs(narrNorm('Naslov\\nTo je prva poved. To je druga poved.'))")
        ok('odseki: naslov ima daljši premor', segs and segs[0]['p'] >= 0.7 and segs[-1]['p'] == 0.5, segs)
        # 1) ročno: gumb »Naredi zvočno verzijo« (brez AI, brez samodejnosti)
        await pg.evaluate("S.narrAuto=false; S.narrAi=false; saveS()")
        nid = await mknote(pg)
        await pg.evaluate("id => go('#note/' + id)", nid); await pg.wait_for_timeout(700)
        ok('vrstica z gumbom se prikaže', await pg.locator('#nr-make').count() == 1)
        await pg.click('#nr-make')
        await pg.wait_for_selector('#nr-play', timeout=20000)
        m = await pg.evaluate("id => DB.kv('narrm:' + id)", nid)
        ok('zvočna verzija shranjena (meta)', m and m['dur'] > 1 and m['rate'] == 22050 and m['ai'] is False, m)
        ab = await pg.evaluate("async id => (await DB.kv('narr:' + id)).byteLength", nid)
        ok('zvok shranjen, velikost ustreza trajanju', abs(ab - m['dur'] * 22050 * 2) < 4, (ab, m))
        # trajanje vsebuje premore: > vsota samih stavkov
        segs = await pg.evaluate("narrSegs(narrNorm(ttsClean(%s)))" % json.dumps(MD))
        pauses = sum(s['p'] for s in segs)
        ok('premori med odstavki so v datoteki', m['dur'] >= pauses - 0.1, (m['dur'], pauses))
        # predvajalnik
        await pg.click('#nr-play'); await pg.wait_for_timeout(700)
        st = await pg.evaluate("({p: NARR.au && !NARR.au.paused, t: NARR.au && NARR.au.currentTime})")
        ok('predvajanje teče', st['p'] and st['t'] > 0.2, st)
        ok('gumb prikaže premor', 'M6 5h4' in await pg.inner_html('#nr-play'))
        await pg.click('#nr-sp'); sp = await pg.evaluate("NARR.au.playbackRate")
        ok('hitrost 1.25×', abs(sp - 1.25) < 0.01 and '1.25' in await pg.inner_text('#nr-sp'), sp)
        await pg.evaluate("const s = document.querySelector('#nr-seek'); s.value = 2; s.dispatchEvent(new Event('input'))"); await pg.wait_for_timeout(200)
        ok('drsnik premakne predvajanje', await pg.evaluate("NARR.au.currentTime") >= 1.9)
        await pg.click('#nr-play'); await pg.wait_for_timeout(200)
        ok('premor ustavi predvajanje', await pg.evaluate("NARR.au.paused"))
        await pg.screenshot(path='test/vp/narr_ready.png')
        # branje na glas (Beri) ustavi zvočno verzijo
        await pg.click('#nr-play'); await pg.wait_for_timeout(300)
        await pg.evaluate("ttsStop()")
        ok('ttsStop ustavi zvočno verzijo', await pg.evaluate("NARR.au.paused"))
        # 2) zapustitev zapiska ustavi predvajanje
        await pg.click('#nr-play'); await pg.wait_for_timeout(300)
        await pg.evaluate("go('#notes')"); await pg.wait_for_timeout(400)
        ok('izhod iz zapiska ustavi predvajanje', await pg.evaluate("NARR.au.paused"))
        # 3) po vnovičnem odprtju se zapis naloži iz shrambe (brez ponovne priprave)
        await pg.evaluate("NARR.cur = null; id => go('#note/' + id)") ; await pg.evaluate("id => go('#note/' + id)", nid); await pg.wait_for_selector('#nr-play', timeout=5000)
        ok('ponovno odprt zapisek takoj pokaže predvajalnik', await pg.locator('#nr-make').count() == 0)
        # 4) sprememba zapiskov -> zastarelo -> Posodobi
        await pg.evaluate("async id => { const n = await DB.note(id); n.md += '\\n\\nNov odstavek o kloroplastih in klorofilu.\\n'; await DB.putNote(n); }", nid)
        await pg.evaluate("id => go('#notes')", nid); await pg.wait_for_timeout(200); await pg.evaluate("id => go('#note/' + id)", nid); await pg.wait_for_selector('#nr-upd', timeout=5000)
        ok('zastarela verzija ponudi Posodobi', True)
        await pg.click('#nr-upd'); await pg.wait_for_function("!NARR.gen && NARR.q.length === 0 && !!document.querySelector('#nr-play')", timeout=20000)
        m2 = await pg.evaluate("id => DB.kv('narrm:' + id)", nid)
        ok('posodobljena verzija je daljša', m2['dur'] > m['dur'], (m['dur'], m2['dur']))
        # 5) shrani WAV prek menija
        await pg.evaluate("window.__saved = null; saveBlob = async function (b, f, mt) { window.__saved = { size: b.size, f, mt }; }; 0")
        await pg.click('#nr-more'); await pg.wait_for_timeout(200)
        await pg.get_by_text('Shrani zvočno datoteko (WAV)').click(); await pg.wait_for_timeout(400)
        sv = await pg.evaluate("window.__saved")
        ok('WAV se shrani z imenom zapiska', sv and sv['f'].endswith('.wav') and sv['mt'] == 'audio/wav' and sv['size'] > 44 + m2['dur'] * 44100 * 0.99, sv)
        # 6) izbris zvočne verzije
        await pg.click('#nr-more'); await pg.wait_for_timeout(200); await pg.get_by_text('Izbriši zvočno verzijo').click(); await pg.wait_for_timeout(400)
        ok('izbris vrne gumb Naredi', await pg.locator('#nr-make').count() == 1 and await pg.evaluate("id => DB.kv('narr:' + id)", nid) is None)
        # 7) brisanje zapiska pobriše tudi zvok
        await pg.click('#nr-make'); await pg.wait_for_selector('#nr-play', timeout=20000)
        await pg.evaluate("id => DB.delNote(id)", nid)
        ok('brisanje zapiska pobriše zvok', await pg.evaluate("id => DB.kv('narr:' + id)", nid) is None and await pg.evaluate("id => DB.kv('narrm:' + id)", nid) is None)
        ok('stran brez napak (1)', not errs, errs)
        # 8) samodejno ob novih zapiskih (setMd) in napredek
        ctx2, pg2, e2 = await newpage(b, key=False)
        await pg2.evaluate("S.narrAuto=true; saveS()")
        nid2 = await mknote(pg2, '')
        await pg2.evaluate("id => go('#note/' + id)", nid2); await pg2.wait_for_timeout(600)
        await pg2.evaluate("async () => { N.note.md = ''; setMd(N.note, %s); }" % json.dumps(MD))
        await pg2.wait_for_timeout(200)
        ok('samodejno: takoj po zapiskih se pokaže priprava', await pg2.locator('#nr-pg').count() == 1 or await pg2.locator('#nr-play').count() == 1)
        await pg2.wait_for_selector('#nr-play', timeout=25000)
        ok('samodejno: zvočna verzija se naredi sama', await pg2.evaluate("id => DB.kv('narrm:' + id)", nid2) is not None)
        # 9) samodejno izklopljeno -> ne dela samo
        await pg2.evaluate("S.narrAuto=false; saveS()")
        nid3 = await mknote(pg2, MD); n3 = await pg2.evaluate("id => DB.note(id)", nid3)
        await pg2.evaluate("n => narrAuto(n)", n3); await pg2.wait_for_timeout(1500)
        ok('samodejno izklopljeno: nič ni narejeno', await pg2.evaluate("id => DB.kv('narr:' + id)", nid3) is None)
        # kratki zapiski: ne
        await pg2.evaluate("S.narrAuto=true; saveS()"); await pg2.evaluate("n => { n.md = 'Kratko.'; narrAuto(n); }", n3); await pg2.wait_for_timeout(500)
        ok('prekratek zapisek: ne dela', await pg2.evaluate("NARR.gen === null && NARR.q.length === 0"))
        # 10) preklic med pripravo; potem normalno nadaljuje, glas ni obtičal
        long = '\n\n'.join('Odstavek številka %d govori o zelo pomembni temi, ki jo je treba dobro razumeti, saj se pojavi na izpitu. Druga poved je tu zaradi dolžine.' % i for i in range(30))
        await pg2.evaluate("const _ns = narrSynth; narrSynth = async function (a, g) { await new Promise(r => setTimeout(r, 1500)); return _ns(a, g); }; 0")
        nid4 = await mknote(pg2, long)
        await pg2.evaluate("id => go('#note/' + id)", nid4); await pg2.wait_for_selector('#nr-make', timeout=5000)
        await pg2.click('#nr-make'); await pg2.wait_for_selector('#nr-x', timeout=5000); await pg2.wait_for_timeout(500)
        ok('med pripravo: Beri uporabi glas naprave (delavec zaseden)', await pg2.evaluate("pvCan()") is False)
        await pg2.click('#nr-x'); await pg2.wait_for_function("NARR.gen === null", timeout=8000); await pg2.wait_for_timeout(2000)
        ok('preklic: ni shranjeno', await pg2.evaluate("id => DB.kv('narr:' + id)", nid4) is None and await pg2.locator('#nr-make').count() == 1)
        r = await pg2.evaluate("ttsSay('Po preklicu spet bere.')")
        ok('po preklicu glas v aplikaciji spet dela', r == 'done' and await pg2.evaluate("pvCan()") is True, r)
        await pg2.click('#nr-make'); await pg2.wait_for_selector('#nr-play', timeout=40000)
        ok('po preklicu je ponovna priprava uspešna', await pg2.evaluate("id => DB.kv('narrm:' + id)", nid4) is not None)
        ok('stran brez napak (2)', not e2, e2)
        # 11) glas samo na napravi: vrstice ni (ni delavca)
        ctx3, pg3, e3 = await newpage(b); await pg3.evaluate("S.voice='device'; saveS()")
        nid5 = await mknote(pg3); await pg3.evaluate("id => go('#note/' + id)", nid5); await pg3.wait_for_timeout(700)
        ok('glas naprave: vrstice zvočne verzije ni', await pg3.locator('#narr-bar').count() == 0)
        # 12) AI besedilo: poslano v Gemini, rezultat se prebere; ob napaki rezerva
        ctx4, pg4, e4 = await newpage(b)
        calls = []
        async def gh(route):
            req = route.request
            if req.method == 'GET': return await route.fulfill(status=200, content_type='application/json', body=json.dumps({'models': [{'name': 'models/gemini-3.5-flash', 'supportedGenerationMethods': ['generateContent']}]}))
            body = req.post_data or ''; calls.append(body)
            txt = 'Fotosinteza je proces, v katerem rastline s svetlobo naredijo sladkor. Poteka v dveh fazah.\n\nNajprej poteka svetlobna faza v tilakoidah. Nato sledi Calvinov cikel v stromi.'
            return await route.fulfill(status=200, content_type='application/json', body=json.dumps({'candidates': [{'content': {'parts': [{'text': txt}]}, 'finishReason': 'STOP'}]}))
        await ctx4.route('**/generativelanguage.googleapis.com/**', gh)
        await pg4.evaluate("S.narrAuto=true; S.narrAi=true; saveS()")
        nid6 = await mknote(pg4, '')
        await pg4.evaluate("id => go('#note/' + id)", nid6); await pg4.wait_for_timeout(500)
        await pg4.evaluate("setMd(N.note, %s)" % json.dumps(MD)); await pg4.wait_for_selector('#nr-play', timeout=30000)
        m6 = await pg4.evaluate("id => DB.kv('narrm:' + id)", nid6)
        ok('AI: besedilo za poslušanje je šlo v Gemini', any('ZAPISKI' in c and 'Fotosinteza' in c for c in calls), len(calls))
        ok('AI: zvočna verzija označena kot AI', m6 and m6['ai'] is True, m6)
        # AI odpove -> rezerva na izvirne zapiske
        async def gh2(route):
            if route.request.method == 'GET': return await route.fulfill(status=200, content_type='application/json', body=json.dumps({'models': [{'name': 'models/gemini-3.5-flash', 'supportedGenerationMethods': ['generateContent']}]}))
            return await route.fulfill(status=500, content_type='application/json', body=json.dumps({'error': {'code': 500, 'message': 'x'}}))
        await ctx4.unroute('**/generativelanguage.googleapis.com/**'); await ctx4.route('**/generativelanguage.googleapis.com/**', gh2)
        await pg4.evaluate("window.__dummy = 0; narrQueue(N.note.id, { ai: true })"); await pg4.wait_for_function("NARR.gen === null && NARR.q.length === 0", timeout=60000)
        m7 = await pg4.evaluate("id => DB.kv('narrm:' + id)", nid6)
        ok('AI odpove: zvočna verzija se kljub temu naredi iz zapiskov', m7 and m7['ai'] is False and m7['ts'] > m6['ts'], m7)
        ok('stran brez napak (3)', not e3 and not e4, (e3, e4))
        await pg4.screenshot(path='test/vp/narr_ai.png')
        await b.close()
    print('RESULT', sum(res), '/', len(res))
asyncio.run(main())
