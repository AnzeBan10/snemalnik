import asyncio, os, json
from playwright.async_api import async_playwright
URL = 'file://' + os.path.abspath('../snemalnik.html')
# posnetek: govor (šum) in premori; stavki imajo znana začetka
SEG = [(3.0, 0.9), (2.0, 0.9), (4.0, 0.9), (2.5, 0.0)]      # (govor, premor po njem) v sekundah
TEXT = ['Prvi stavek je tukaj in je kar dolg.', 'Drugi stavek je krajši.', 'Tretji stavek spet vsebuje veliko besed za branje.', 'Zadnji stavek je konec.']
async def main():
    res = []
    ok = lambda n, c, extra='': (res.append(bool(c)), print(('PASS ' if c else 'FAIL ') + n + (' ' + str(extra)[:400] if extra and not c else '')))
    async with async_playwright() as p:
        b = await p.chromium.launch(executable_path='/usr/bin/google-chrome', headless=True, args=['--no-sandbox', '--autoplay-policy=no-user-gesture-required'])
        ctx = await b.new_context(viewport={'width': 390, 'height': 800}); pg = await ctx.new_page(); errs = []; pg.on('pageerror', lambda e: errs.append(str(e)))
        await pg.goto(URL); await pg.wait_for_timeout(1500)
        # sintetičen posnetek v bazo
        await pg.evaluate("""async ([seg, text]) => {
          const rate = 16000; let tot = 1.0 + seg.reduce((a, s) => a + s[0] + s[1], 0); const a = new Int16Array(Math.round(tot * rate)); let t = 1.0;
          window.__starts = [];
          seg.forEach(s => { window.__starts.push(t); const n = Math.round(s[0] * rate), o = Math.round(t * rate); for (let i = 0; i < n; i++) a[o + i] = Math.round((Math.sin(i * 0.3) * 0.5 + (Math.random() - 0.5) * 0.4) * 12000); t += s[0] + s[1]; });
          const meta = { id: 'r1', name: 'Test', created: Date.now(), dur: tot, rate, size: a.length * 2, bookmarks: [], tr: text.join(' ') };
          await DB.put(meta, a.buffer); }""", [SEG, TEXT])
        starts = await pg.evaluate("window.__starts")
        # poravnava
        r = await pg.evaluate("""() => { const m = window.__m || null; return null }""")
        al = await pg.evaluate("""async () => { const meta = await DB.meta('r1'), pcm = new Pcm(meta.rate, new Int16Array(await DB.pcm('r1'))); const al = ptAlign(meta.tr, pcm.dur, ptPauses(pcm), null);
            const first = []; let prev = -1; al.tk.forEach((k, i) => { if (i === 0 || /[.!?]/.test(al.tk[i - 1].p)) first.push(al.t[i]); }); return { first, n: al.tk.length, mono: Array.from(al.t).every((v, i, x) => i === 0 || v >= x[i - 1]), p: ptPauses(pcm).length } }""")
        ok('pauses detected', al['p'] >= 3, al)
        ok('4 sentence starts found', len(al['first']) == 4, al)
        err = [abs(a - b2) for a, b2 in zip(al['first'], starts)]
        ok('sentence starts within 0.3 s of the real ones', all(e < 0.3 for e in err), (al['first'], starts, err))
        ok('times monotonic', al['mono'])
        # brez premorov (neprekinjen govor): ne sme se sesuti
        flat = await pg.evaluate("""() => { const al = ptAlign('Ena dva tri. Štiri pet šest.', 10, [], null); return Array.from(al.t) }""")
        ok('no pauses: even spread over the recording', flat[0] < 0.5 and flat[-1] < 10 and all(flat[i] <= flat[i + 1] for i in range(len(flat) - 1)), flat)
        # sidra (dva ločeno prepisana dela)
        txt2 = 'Prvi del besedila je tukaj. Drugi del besedila je tukaj.'
        anc = await pg.evaluate("""t => { const k = t.indexOf('Drugi'); const al = ptAlign(t, 20, [], [[0, 10, 0, k], [10, 20, k, t.length + 1]]); return Array.from(al.t) }""", txt2)
        ok('anchors: second part starts at its own time', anc[5] >= 10 and anc[4] < 10, anc)
        # uporabniški vmesnik
        await pg.evaluate("go('#play/r1')"); await pg.wait_for_timeout(1500)
        ok('transcript panel shown', await pg.evaluate("!$('#pl-tr').hidden && $$('#pl-tr .rw').length >= 20"), await pg.evaluate("$$('#pl-tr .rw').length"))
        await pg.screenshot(path='vp/play_tr0.png')
        await pg.evaluate("audio.currentTime = 5.0; inv()"); await pg.wait_for_timeout(500)
        cur = await pg.evaluate("[...document.querySelectorAll('#pl-tr .rw.on')].map(e => e.textContent)")
        ok('exactly one word highlighted while seeking', len(cur) == 1, cur)
        t_next = await pg.evaluate("(() => { const el = document.querySelector('#pl-tr .rw.on'); return PT.t[+el.dataset.i] })()")
        ok('highlighted word is the one spoken at that time', 4.0 <= t_next <= 5.1, t_next)
        await pg.evaluate("audio.currentTime = 1.0; inv()"); await pg.wait_for_timeout(300)
        ok('moves back with the audio', await pg.evaluate("document.querySelector('#pl-tr .rw.on').dataset.i") in ('0', '1'))
        await pg.screenshot(path='vp/play_tr1.png')
        # tap na besedo
        await pg.evaluate("document.querySelectorAll('#pl-tr .rw')[10].click()"); await pg.wait_for_timeout(300)
        ct = await pg.evaluate("audio.currentTime"); tt = await pg.evaluate("PT.t[10]")
        ok('tap on a word seeks the audio there', abs(ct - tt) < 0.6, (ct, tt))
        await pg.evaluate("audio.pause()")
        # posnetek brez prepisa
        await pg.evaluate("""async () => { const a = new Int16Array(16000 * 3); await DB.put({ id: 'r2', name: 'Brez', created: Date.now(), dur: 3, rate: 16000, size: a.length * 2, bookmarks: [] }, a.buffer); }""")
        await pg.evaluate("go('#play/r2')"); await pg.wait_for_timeout(1000)
        ok('no transcript: panel hidden', await pg.evaluate("$('#pl-tr').hidden && !$('#pl-sp').hidden"))
        await pg.evaluate("go('#play/r1')"); await pg.wait_for_timeout(1000)
        ok('panel back for transcribed recording', await pg.evaluate("!$('#pl-tr').hidden"))
        await pg.evaluate("async () => { const n = newNote({ title: 'Z prepisom', transcript: 'Prvi stavek je tukaj.', recId: 'r1' }); await DB.putNote(n); window.__nid = n.id; }")
        await pg.evaluate("go('#note/' + window.__nid)"); await pg.wait_for_timeout(800)
        await pg.evaluate("N.view = 'tr'; N.edit = false; renderNote ? renderNote() : 0"); await pg.wait_for_timeout(600)
        ok('note transcript has the listen button', 'Poslušaj posnetek' in await pg.evaluate("$('#nt-body').innerText"), await pg.evaluate("$('#nt-body').innerText"))
        await pg.evaluate("[...document.querySelectorAll('#nt-body button')].find(b => /Poslušaj/.test(b.textContent)).click()"); await pg.wait_for_timeout(800)
        ok('button opens the player', await pg.evaluate("cur") == 'play')
        ok('no page errors', not errs, errs)
        await b.close()
    print('RESULT', sum(res), '/', len(res))
asyncio.run(main())
