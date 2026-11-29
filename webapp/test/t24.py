# Rumeno označevanje besede med branjem (glas naprave z dogodki položaja, ocena brez njih, glas v aplikaciji, pomikanje, ustavitev) + besedilo zvočne verzije + začetni zaslon
import asyncio, json, sys, os
sys.path.insert(0, os.path.dirname(__file__))
import mkvoice
from playwright.async_api import async_playwright
URL = 'http://voice.test/index.html'
MOCK = r'''(() => { window.__ttsMode = 'ranges'; window.__step = 60; window.__dur = 1500; window.__q = []; window.__run = false; window.__work = [];
  function next() {
    if (window.__run) return; const it = window.__q.shift(); if (!it) return; window.__run = true; const t = it[0], id = it[1];
    window.onNativeTts(id, 'start'); const words = []; const re = /[\p{L}\p{N}]+/gu; let m; while ((m = re.exec(t))) words.push([m.index, m.index + m[0].length]);
    const done = () => { window.__run = false; window.onNativeTts(id, 'done'); next(); }; let i = 0;
    const step = () => { if (i < words.length) { window.onNativeTts(id, 'r' + words[i][0] + ':' + words[i][1]); i++; setTimeout(step, window.__step); } else done(); };
    if (window.__ttsMode === 'ranges') step(); else setTimeout(done, window.__dur);
  }
  window.Android = { workOn() { window.__work.push('on'); }, workOff() { window.__work.push('off'); }, keepAwake() {}, recService() {}, ttsStop() { window.__q.length = 0; window.__run = false; },
    ttsSpeak(t, l, id, flush) { if (flush) { window.__q.length = 0; } window.__q.push([t, id]); next(); } };
  window.__seq = []; let last = null;
  setInterval(() => { const e = document.querySelector('.rw.on'), k = document.querySelector('.kw.on'), x = e || k; const tx = x ? x.textContent + (k && !e ? '#k' : '') : null; if (tx && tx !== last) { window.__seq.push(tx); } last = tx; }, 8);
})();'''
MD = '# Naslov\n\nPrva poved je kratka. Druga poved je malo daljša.\n\n- točka ena\n- točka dve'
WORDS = ['Naslov', 'Prva', 'poved', 'je', 'kratka', 'Druga', 'poved', 'je', 'malo', 'daljša', 'točka', 'ena', 'točka', 'dve']
def monotone(seq, words):
    pos = -1
    for w in seq:
        try: i = words.index(w, pos + 1)
        except ValueError: return False
        pos = i
    return True
async def main():
    mkvoice.prepare(); res = []
    ok = lambda n, c, extra='': (res.append(bool(c)), print(('PASS ' if c else 'FAIL ') + n + (' ' + str(extra)[:300] if extra and not c else '')))
    async with async_playwright() as p:
        b = await p.chromium.launch(executable_path='/usr/bin/google-chrome', headless=True, args=['--no-sandbox', '--autoplay-policy=no-user-gesture-required'])
        ctx = await b.new_context(viewport={'width': 412, 'height': 915}); await ctx.add_init_script(MOCK); await mkvoice.install(ctx)
        pg = await ctx.new_page(); errs = []; pg.on('pageerror', lambda e: errs.append(str(e)))
        await pg.goto(URL); await pg.wait_for_timeout(150)
        ok('začetni zaslon viden ob zagonu z napisom različice', await pg.evaluate("!!document.getElementById('splash')") and await pg.evaluate("APP_VER") in await pg.evaluate("document.querySelector('#splash small').textContent"))
        await pg.wait_for_function("!document.getElementById('splash')", timeout=6000)
        ok('začetni zaslon po zagonu izgine', True)
        await pg.evaluate("S.gkey=''; S.voice='device'; S.narrAuto=false; saveS()")
        mk = lambda md: pg.evaluate("async md => { const n = newNote({ title: 'T', md }); await DB.putNote(n); return n.id; }", md)
        openn = lambda id: pg.evaluate("id => { NARR.cur = null; go('#note/' + id); }", id)
        seq = lambda: pg.evaluate("window.__seq")
        clear = lambda: pg.evaluate("window.__seq.length = 0; 0")
        A = await mk(MD); await openn(A); await pg.wait_for_selector('#nt-body h1', timeout=4000)
        before = await pg.evaluate("document.getElementById('nt-body').innerText")
        # 1) glas naprave z dogodki položaja besede: označena je točno tista beseda
        await clear(); await pg.click('#nt-tts')
        await pg.wait_for_function("document.querySelector('.rw.on')", timeout=4000)
        ok('med branjem je beseda rumeno označena', await pg.evaluate("getComputedStyle(document.querySelector('.rw.on')).backgroundColor") == 'rgb(255, 225, 77)')
        await pg.wait_for_function("!ttsOn", timeout=20000); s = await seq()
        ok('označene so vse besede po vrsti', s == WORDS, s)
        ok('po koncu ni več označb in besedilo je nespremenjeno', await pg.evaluate("document.querySelectorAll('.rw').length") == 0 and await pg.evaluate("document.getElementById('nt-body').innerText") == before)
        ok('gumb se vrne na Preberi', 'Preberi' in await pg.inner_text('#nt-tts'))
        # 2) brez dogodkov položaja: ocena po hitrosti, premik po besedah znotraj stavka
        await pg.evaluate("window.__ttsMode = 'plain'; window.__dur = 1800"); await clear(); await pg.click('#nt-tts')
        await pg.wait_for_function("!ttsOn", timeout=20000); s = await seq()
        ok('ocena: označeno je več besed, začne se pri prvi', len(s) >= 8 and s[0] == 'Naslov', s)
        ok('ocena: besede si sledijo po vrsti', monotone(s, WORDS), s)
        ok('ocena: označena je tudi zadnja beseda', 'dve' in s or 'ena' in s, s)
        # 3) ustavitev med branjem odstrani označbe
        await pg.evaluate("window.__dur = 6000"); await clear(); await pg.click('#nt-tts'); await pg.wait_for_function("document.querySelector('.rw.on')", timeout=4000)
        await pg.click('#nt-tts'); await pg.wait_for_timeout(200)
        ok('Ustavi: označbe izginejo, besedilo je nespremenjeno', await pg.evaluate("document.querySelectorAll('.rw').length") == 0 and await pg.evaluate("document.getElementById('nt-body').innerText") == before and 'Preberi' in await pg.inner_text('#nt-tts'))
        # 4) pomikanje: dolg zapisek, označena beseda ostane na vidnem mestu
        long_md = '# Dolgo\n\n' + '\n\n'.join('Odstavek številka %d govori o zanimivi snovi, ki jo je treba znati.' % i for i in range(1, 70))
        L = await mk(long_md); await openn(L); await pg.wait_for_selector('#nt-body h1')
        await pg.evaluate("window.__ttsMode = 'ranges'; window.__step = 12"); await clear(); await pg.click('#nt-tts'); await pg.wait_for_timeout(5500)
        vis = await pg.evaluate("(() => { const e = document.querySelector('.rw.on'); if (!e) return null; const r = e.getBoundingClientRect(); return [r.top, r.bottom, window.innerHeight]; })()")
        ok('označena beseda je med branjem vidna na zaslonu (zaslon se pomika)', vis and vis[0] > 0 and vis[1] < vis[2], vis)
        sc = await pg.evaluate("(() => { let m = window.scrollY; document.querySelectorAll('*').forEach(e => { if (e.scrollTop > m) m = e.scrollTop; }); return m; })()")
        ok('besedilo se je res pomaknilo', sc > 150, sc)
        await pg.click('#nt-tts'); await pg.wait_for_timeout(200)
        # roka uporabnika ima prednost
        await pg.evaluate("window.__step = 12; window.__seq.length = 0; 0"); await pg.click('#nt-tts'); await pg.wait_for_function("document.querySelector('.rw.on')")
        await pg.evaluate("HL.userT = Date.now(); window.scrollTo(0, 0); document.querySelectorAll('*').forEach(e => { if (e.scrollTop) e.scrollTop = 0; }); 0"); await pg.wait_for_timeout(600)
        ok('ko uporabnik sam drsi, se zaslon ne vleče nazaj', await pg.evaluate("(() => { let m = window.scrollY; document.querySelectorAll('*').forEach(e => { if (e.scrollTop > m) m = e.scrollTop; }); return m; })()") < 150)
        await pg.click('#nt-tts'); await pg.wait_for_timeout(200)
        # 5) glas v aplikaciji (Piper): ocena po dolžini zvoka stavka
        await pg.evaluate("S.voice='auto'; saveS()"); A2 = await mk(MD); await openn(A2); await pg.wait_for_selector('#nt-body h1')
        await clear(); await pg.click('#nt-tts'); await pg.wait_for_function("document.querySelector('.rw.on')", timeout=30000)
        await pg.wait_for_function("!ttsOn", timeout=60000); s = await seq()
        ok('glas v aplikaciji: označene besede po vrsti čez več stavkov', len(s) >= 9 and s[0] == 'Naslov' and monotone(s, WORDS), s)
        ok('glas v aplikaciji: označena je tudi beseda iz zadnjega odstavka', any(w in s for w in ('točka', 'ena', 'dve')), s)
        ok('po koncu ni označb', await pg.evaluate("document.querySelectorAll('.rw').length") == 0)
        # 6) zvočna verzija: besedilo z označeno besedo
        await pg.evaluate("S.narrAi=false; saveS()")
        await pg.evaluate("id => narrQueue(id, { ai: false, len: 'full' })", A2); await pg.wait_for_function("!NARR.gen && NARR.q.length === 0", timeout=60000)
        meta = await pg.evaluate("id => DB.kv('narrm:' + id)", A2)
        ok('meta vsebuje besedilo in čase kosov', meta and meta.get('segs') and meta.get('tl') and len(meta['segs']) == len(meta['tl']), str(meta)[:200])
        tl = meta['tl']; ok('časi kosov naraščajo in so v okviru dolžine', all(a[0] <= a[1] for a in tl) and all(tl[i][1] <= tl[i + 1][0] + 0.01 for i in range(len(tl) - 1)) and tl[-1][1] <= meta['dur'] + 0.05, tl)
        await openn(A2); await pg.wait_for_selector('#nr-txt', timeout=5000)
        nw = await pg.evaluate("document.querySelectorAll('#nr-txt .kw').length")
        ok('besedilo zvočne verzije je prikazano po besedah', nw >= 12, nw)
        await clear(); await pg.click('#nr-play'); await pg.wait_for_function("document.querySelector('.kw.on')", timeout=8000)
        await pg.wait_for_function("NARR.au && (NARR.au.ended || NARR.au.currentTime > NARR.au.duration - 0.2)", timeout=20000); await pg.wait_for_timeout(200)
        s = [w[:-2] for w in await seq() if w.endswith('#k')]
        ok('predvajanje: označene besede po vrsti', len(s) >= 8 and s[0] == 'Naslov' and monotone(s, WORDS), s)
        # dotik besede skoči nanjo
        await pg.evaluate("NARR.au.pause()"); i = 9
        await pg.evaluate("i => narrSeekWord(i)", i); await pg.wait_for_timeout(300)
        d = await pg.evaluate("[NARR.au.currentTime, NARR.kw.t[%d]]" % i)
        ok('dotik besede premakne zvok nanjo', abs(d[0] - d[1]) < 0.6, d)
        await pg.evaluate("NARR.au.pause()")
        # skrij / pokaži besedilo
        await pg.click('#nr-more'); await pg.wait_for_timeout(150); txt = await pg.inner_text('#menu')
        ok('meni ponudi Skrij besedilo', 'Skrij besedilo' in txt, txt)
        await pg.click('#menu button:has-text("Skrij besedilo")'); await pg.wait_for_timeout(200)
        ok('besedilo skrito', await pg.locator('#nr-txt').count() == 0)
        await pg.evaluate("S.narrTxt = true; saveS(); narrUi()")
        # stara zvočna verzija brez besedila: opomba
        await pg.evaluate("async id => { const m = await DB.kv('narrm:' + id); delete m.segs; delete m.tl; await DB.setKv('narrm:' + id, m); }", A2); await openn(A2); await pg.wait_for_selector('#nr-play', timeout=5000)
        ok('stara verzija brez besedila: opomba, brez napake', await pg.locator('#nr-txt').count() == 0 and 'rumeno označevanje' in await pg.inner_text('#narr-bar'))
        ok('brez napak v strani', not errs, errs[:3])
        await b.close()
    print('RESULT', sum(res), '/', len(res))
asyncio.run(main())
