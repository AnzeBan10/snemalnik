# Zvočna verzija: skrajšana verzija, ocena časa, varovalka pred predolgo pripravo, nadaljevanje po prekinitvi, storitev v ospredju
import asyncio, json, sys, os
sys.path.insert(0, os.path.dirname(__file__))
import mkvoice
from playwright.async_api import async_playwright
URL = 'http://voice.test/index.html'
MOCK = r'''(() => { window.__work = []; window.__says = []; window.__slow = false;
  window.Android = { workOn(t) { window.__work.push('on:' + t); }, workOff() { window.__work.push('off'); }, ttsSpeak(t, l, id) { setTimeout(() => window.onNativeTts(id, 'done'), 20); }, ttsStop() {}, ttsSettings() {} };
  const op = Worker.prototype.postMessage;
  Worker.prototype.postMessage = function (d, t) { if (d && d.t === 'say') window.__says.push(d.sents.length); if (d && d.t === 'allow' && window.__slow) { const me = this; setTimeout(() => op.call(me, d, t), 60); return; } return op.call(this, d, t); };
})();'''
def longmd(n=70):
    return '# Dolga snov\n\n## Povzetek\nTo je kratek povzetek celotne snovi, ki vsebuje glavne pojme in zveze med njimi, dovolj dolg, da se uporabi pri skrajšani različici.\n\n' + '\n\n'.join('Odstavek številka %d govori o zelo pomembni temi, ki jo je treba dobro razumeti, saj se pogosto pojavi na izpitu in v vsakdanjem življenju, zato jo preberi večkrat.' % i for i in range(n))
async def main():
    mkvoice.prepare(); res = []
    ok = lambda n, c, extra='': (res.append(bool(c)), print(('PASS ' if c else 'FAIL ') + n + (' ' + str(extra)[:300] if extra and not c else '')))
    reqs = []
    async def gh(route):
        r = route.request
        if r.method == 'GET': return await route.fulfill(status=200, content_type='application/json', body=json.dumps({'models': [{'name': 'models/gemini-3.5-flash', 'supportedGenerationMethods': ['generateContent']}]}))
        txt = ' '.join(p.get('text', '') for p in json.loads(r.post_data or '{}')['contents'][0]['parts']); reqs.append(txt)
        out = ('Skrajšano besedilo za poslušanje. ' + 'Najpomembnejša misel je jasna in kratka. ' * 40) if 'ZGOŠČENO' in txt else 'Prepisano besedilo za poslušanje. Povedi so kratke.'
        return await route.fulfill(status=200, content_type='application/json', body=json.dumps({'candidates': [{'content': {'parts': [{'text': out}]}, 'finishReason': 'STOP'}]}))
    async with async_playwright() as p:
        b = await p.chromium.launch(executable_path='/usr/bin/google-chrome', headless=True, args=['--no-sandbox', '--autoplay-policy=no-user-gesture-required'])
        ctx = await b.new_context(viewport={'width': 412, 'height': 915}); await ctx.add_init_script(MOCK); await mkvoice.install(ctx); await ctx.route('**/generativelanguage.googleapis.com/**', gh)
        pg = await ctx.new_page(); errs = []; pg.on('pageerror', lambda e: errs.append(str(e)))
        await pg.goto(URL); await pg.wait_for_timeout(600)
        await pg.evaluate("S.gkey='AIzaTESTTESTTESTTESTTESTTEST'; S.voice='auto'; S.narrAuto=false; S.narrAi=true; saveS()")
        mk = lambda md: pg.evaluate("async md => { const n = newNote({ title: 'T', md }); await DB.putNote(n); return n.id; }", md)
        openn = lambda id: pg.evaluate("id => { NARR.cur = null; go('#note/' + id); }", id)
        idle = lambda: pg.wait_for_function("!NARR.gen && NARR.q.length === 0", timeout=60000)
        L = await mk(longmd()); await openn(L); await pg.wait_for_selector('#nr-make', timeout=5000)
        # 1) dolg zapisek: samo cela verzija, ocena časa
        ok('dolg zapisek: ni gumba za krajšanje, je gumb za celo verzijo', await pg.locator('#nr-short').count() == 0 and await pg.locator('#nr-make').count() == 1)
        t = await pg.inner_text('#narr-bar')
        ok('prikazana ocena dolžine in časa priprave', 'min govora' in t and 'Priprava traja' in t, t)
        # 2) samodejno: tudi pri počasni napravi vedno cela verzija (vse iz zapiskov)
        await pg.evaluate("S.narrAuto=true; S.narrRtf=3; S.narrAi=false; saveS()")
        a = await mk(longmd()); n = await pg.evaluate("id => DB.note(id)", a); await pg.evaluate("n => narrAuto(n)", n); await idle()
        ma = await pg.evaluate("id => DB.kv('narrm:' + id)", a)
        ok('samodejno + počasna naprava: cela verzija', ma['len'] == 'full' and ma['dur'] > 100, ma)
        ok('hitrost naprave se je zapomnila', ((await pg.evaluate("S.narrRtf")) or 0) > 0, await pg.evaluate("S.narrRtf"))
        w = await pg.evaluate("window.__work")
        ok('Android: delo v ospredju vklopljeno in izklopljeno', w and w[0].startswith('on:') and w[-1] == 'off', w)
        await pg.evaluate("S.narrAuto=false; saveS()")
        # 3) skrajšana verzija je samo izbirna (meni), cela verzija pa ima vso vsebino
        await openn(a); await pg.wait_for_selector('#nr-more', timeout=5000); await pg.click('#nr-more'); await pg.wait_for_timeout(200)
        ok('meni ponudi neobvezno skrajšano verzijo', 'Naredi skrajšano verzijo' in await pg.inner_text('#menu'))
        await pg.evaluate("hideMenu()"); await pg.evaluate("S.narrAi=true; saveS()"); n0 = len(reqs)
        await pg.evaluate("id => narrQueue(id, { ai: true, len: 'short' })", a); await idle()
        ms = await pg.evaluate("id => DB.kv('narrm:' + id)", a)
        ok('skrajšana (če jo izrecno izbereš): len=short, AI', ms['len'] == 'short' and ms['ai'] is True and ms['dur'] < ma['dur'] and any('ZGOŠČENO' in r for r in reqs[n0:]), ms)
        await pg.evaluate("S.narrAi=false; saveS()")
        # 4) osnova: cela verzija, število sintetiziranih kosov
        d = await mk(longmd()); await openn(d); await pg.wait_for_selector('#nr-make', timeout=5000)
        await pg.evaluate("window.__says.length = 0; 0"); await pg.click('#nr-make'); await pg.wait_for_selector('#nr-play', timeout=60000)
        md0 = await pg.evaluate("id => DB.kv('narrm:' + id)", d); total = (await pg.evaluate("window.__says"))[-1]
        ok('cela verzija brez AI', md0['len'] == 'full' and md0['ai'] is False and md0['dur'] > 100, md0)
        # 5) poslušanje med pripravo (počasen delavec)
        await pg.evaluate("id => { DB.delKv('narr:' + id); DB.delKv('narrm:' + id); NARR.cur = null; 0; }", d); await pg.evaluate("window.__slow = true; 0")
        nd = await pg.evaluate("id => DB.note(id)", d); await openn(d); await pg.wait_for_selector('#nr-make', timeout=5000)
        await pg.click('#nr-make'); await pg.wait_for_selector('#nr-part', timeout=40000)
        ok('med pripravo: gumb Poslušaj pripravljeni del', 'Poslušaj pripravljeni del' in await pg.inner_text('#nr-part') and 'Pripravljeno za poslušanje' in await pg.inner_text('#narr-bar'))
        await pg.click('#nr-part'); await pg.wait_for_timeout(900)
        st = await pg.evaluate("({ p: NARR.au && !NARR.au.paused, t: NARR.au && NARR.au.currentTime, id: NARR.playId, d: NARR.au && NARR.au.duration })")
        ok('pripravljeni del se predvaja', st['p'] and st['t'] > 0.3 and st['id'] == 'part:' + d and st['d'] > 3, st)
        ok('gumb pokaže Premor', 'Premor' in await pg.inner_text('#nr-part'), await pg.inner_text('#nr-part'))
        await pg.click('#nr-part'); await pg.wait_for_timeout(300)
        pp = await pg.evaluate("({ paused: NARR.au.paused, pos: NARR.partPos || NARR.resumeAt })")
        ok('premor ustavi in si zapomni položaj', pp['paused'] and pp['pos'] > 0.3, pp)
        await pg.evaluate("window.__slow = false; 0"); await idle()
        ok('po koncu: končna verzija, enaka dolžina', abs((await pg.evaluate("id => DB.kv('narrm:' + id)", d))['dur'] - md0['dur']) < 0.02)
        await pg.wait_for_selector('#nr-play', timeout=5000); await pg.click('#nr-play'); await pg.wait_for_timeout(500)
        ok('končna verzija nadaljuje tam, kjer si končal med pripravo', await pg.evaluate("NARR.au.currentTime") >= pp['pos'] - 0.3, (await pg.evaluate("NARR.au.currentTime"), pp))
        await pg.evaluate("narrPause()")
        # 6) preklic med pripravo in nadaljevanje (napredek ohranjen, sintetizira se le preostanek)
        await pg.evaluate("id => { DB.delKv('narr:' + id); DB.delKv('narrm:' + id); NARR.cur = null; 0; }", d); await pg.evaluate("window.__slow = true; 0")
        await openn(d); await pg.wait_for_selector('#nr-make', timeout=5000); await pg.click('#nr-make')
        await pg.wait_for_function("NARR.gen && NARR.gen.pct > 0.4", timeout=60000); await pg.evaluate("narrCancel('%s')" % d); await idle()
        ck = await pg.evaluate("id => DB.kv('narrpm:' + id)", d)
        ok('preklic: kontrolna točka je shranjena', ck and ck['nb'] >= 1 and 0.3 <= ck['pct'] < 1, ck)
        await openn(d); await pg.wait_for_selector('#nr-resume', timeout=5000)
        ok('ponudi nadaljevanje z odstotkom', 'Nadaljuj pripravo' in await pg.inner_text('#nr-resume') and '%' in await pg.inner_text('#nr-resume'), await pg.inner_text('#nr-resume'))
        await pg.evaluate("window.__slow = false; window.__says.length = 0; 0"); await pg.click('#nr-resume'); await pg.wait_for_selector('#nr-play', timeout=60000)
        md2 = await pg.evaluate("id => DB.kv('narrm:' + id)", d); sy = await pg.evaluate("window.__says")
        ok('nadaljevanje: sintetizira le preostale kose', sy and sy[-1] < total, (sy, total))
        ok('nadaljevanje: enaka dolžina kot v enem kosu', abs(md2['dur'] - md0['dur']) < 0.02, (md0['dur'], md2['dur']))
        ok('kontrolna točka po koncu pobrisana', await pg.evaluate("id => DB.kv('narrpm:' + id)", d) is None and await pg.evaluate("id => DB.kv('narrp:' + id + ':0000')", d) is None)
        # 7) brisanje zapisa pobriše tudi kontrolno točko
        await pg.evaluate("id => { DB.delKv('narr:' + id); DB.delKv('narrm:' + id); NARR.cur = null; 0; }", d); await pg.evaluate("window.__slow = true; 0")
        await pg.evaluate("n => narrQueue(n.id, { ai: false, len: 'full' })", nd)
        await pg.wait_for_function("NARR.gen && NARR.gen.pct > 0.3", timeout=60000); await pg.evaluate("narrCancel('%s')" % d); await idle(); await pg.evaluate("window.__slow = false; 0")
        await pg.evaluate("id => DB.delNote(id)", d)
        ok('brisanje zapisa pobriše kontrolno točko', await pg.evaluate("id => DB.kv('narrpm:' + id)", d) is None and await pg.evaluate("id => DB.kv('narrp:' + id + ':0000')", d) is None)
        # 10) fonemizator ne pade po veliko povedih (prej: memory access out of bounds po ~150 povedih)
        txt = ' '.join('Odstavek številka %d govori o zelo pomembni temi, ki jo je treba dobro razumeti, saj se pogosto pojavi na izpitu.' % i for i in range(70))
        rr = []
        for i in range(4):
            rr.append(await pg.evaluate("""async t => { const g = { ctl: new AbortController(), auto: false, pct: 0 }; try { const r = await narrSynth(narrSegs(narrNorm(t)), g); return r.i16.length > 1000; } catch (e) { return String(e.message || e); } }""", txt))
        ok('4 zaporedne dolge priprave na istem delavcu (280 povedi)', rr == [True] * 4, rr)
        ok('brez napak na strani', not errs, errs)
        await b.close()
    print('RESULT', sum(res), '/', len(res))
asyncio.run(main())
