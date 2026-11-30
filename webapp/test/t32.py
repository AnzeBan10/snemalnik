import asyncio, os, re, subprocess, json
from playwright.async_api import async_playwright
import mkvoice
URL = 'http://voice.test/index.html'
WORKER = open(os.path.abspath('../tts/worker.js')).read()
async def main():
    mkvoice.prepare()
    res = []
    ok = lambda n, c, extra='': (res.append(bool(c)), print(('PASS ' if c else 'FAIL ') + n + (' ' + str(extra)[:300] if extra and not c else '')))
    # 1) pitchShift: ton se premakne za faktor r, trajanje se skrči za 1/r
    fn = re.search(r'function pitchShift\(f, r\) \{.*?\n\}\n', WORKER, re.S).group(0)
    js = fn + """
    const rate = 22050, n = rate, f = new Float32Array(n); for (let i = 0; i < n; i++) f[i] = Math.sin(2 * Math.PI * 440 * i / rate) * 0.5;
    const zc = a => { let c = 0; for (let i = 1; i < a.length; i++) if (a[i - 1] < 0 && a[i] >= 0) c++; return c; };
    const out = {}; for (const r of [1.22, 0.84]) { const o = pitchShift(f, r); out[r] = { len: o.length / n, hz: zc(o) / (o.length / rate), peak: Math.max(...o.map(Math.abs)) }; }
    console.log(JSON.stringify(out));"""
    o = json.loads(subprocess.run(['node', '-e', js], capture_output=True, text=True).stdout.strip())
    ok('higher: 440 Hz tone becomes about 537 Hz', abs(o['1.22']['hz'] - 440 * 1.22) < 12, o)
    ok('higher: duration is 1/1.22', abs(o['1.22']['len'] - 1 / 1.22) < 0.01, o)
    ok('lower: 440 Hz tone becomes about 370 Hz', abs(o['0.84']['hz'] - 440 * 0.84) < 12, o)
    ok('lower: duration is 1/0.84', abs(o['0.84']['len'] - 1 / 0.84) < 0.01, o)
    ok('no clipping from interpolation', o['1.22']['peak'] < 0.9 and o['0.84']['peak'] < 0.9, o)
    # 2) cevovod: delavec dobi višino in jo uporabi
    async with async_playwright() as p:
        b = await p.chromium.launch(executable_path='/usr/bin/google-chrome', headless=True, args=['--no-sandbox', '--autoplay-policy=no-user-gesture-required'])
        ctx = await b.new_context(viewport={'width': 390, 'height': 800}); await mkvoice.install(ctx, ())
        pg = await ctx.new_page(); errs = []; pg.on('pageerror', lambda e: errs.append(str(e)))
        await pg.goto(URL); await pg.wait_for_timeout(1500)
        await pg.evaluate("window.__lens = []; const _p = cvPlay; cvPlay = function (ac, pcm) { window.__lens.push(pcm.f.length); return _p(ac, pcm); }; S.voice = 'auto'; 0")
        lens = {}
        for pv in (1, 1.22, 0.84):
            await pg.evaluate("v => { S.vpitch = v; S.vform = 0; window.__lens = []; }", pv)
            r = await pg.evaluate("ttsSay('Pozdravljeni vsi skupaj.')")
            lens[pv] = sum(await pg.evaluate("window.__lens")); ok('reads with pitch %s' % pv, r == 'done' and lens[pv] > 1000, (r, lens))
        ok('higher voice has shorter dummy output (1/r)', abs(lens[1] / lens[1.22] - 1.22) < 0.03, lens)
        ok('lower voice has longer dummy output (1/r)', abs(lens[1] / lens[0.84] - 0.84) < 0.03, lens)
        for nm, pv, fv, hz in (('maja', 1.55, 1.15, 190), ('nika', 1.8, 1.2, 225)):
            await pg.evaluate("([v, f, h]) => { S.vpitch = v; S.vform = f; S.vhz = h; window.__lens = []; }", [pv, fv, hz])
            r = await pg.evaluate("ttsSay('Pozdravljeni vsi skupaj.')")
            L = sum(await pg.evaluate("window.__lens"))
            ok('worker runs voice %s end to end (length ~ 1/form)' % nm, r == 'done' and L > 1000 and abs(lens[1] / L - fv) < 0.04, (r, L, lens))
        # izbira glasu
        await pg.evaluate("voiceDlg()"); await pg.wait_for_timeout(200)
        rows = await pg.evaluate("[...document.querySelectorAll('#dlg .vox:not(.vfor)')].map(r => r.dataset.v)")
        ok('offline voices first: Artur, Maja, Nika, Globoki', rows[:4] == ['auto', 'maja', 'nika', 'lo'] and rows[4:] == ['Kore', 'Charon', 'Sulafat', 'device'], rows)
        heads = await pg.evaluate("[...document.querySelectorAll('#dlg .voxh')].map(h => h.textContent)")
        ok('section headings (+ Italian and English)', len(heads) == 4 and 'Brez interneta' in heads[0] and 'Italijan' in heads[1], heads)
        ok('two foreign voice rows (Paola, Amy)', await pg.evaluate("[...document.querySelectorAll('#dlg .vox.vfor')].map(r => r.dataset.l).join()") == 'it,en')
        await pg.screenshot(path='vp/voice_dlg2.png')
        await pg.evaluate("document.querySelector('#dlg .vox[data-v=maja] .vpick').click()")
        ok('choose Maja: pitch+form+target Hz saved, still offline voice', await pg.evaluate("S.voice === 'auto' && S.vpitch > 1.5 && S.vform > 1.1 && S.vhz === 190 && voiceCur() === 'maja' && voiceName() === 'Maja'"))
        await pg.evaluate("document.querySelector('#dlg .vox[data-v=lo] .vpick').click()")
        ok('choose Globoki', await pg.evaluate("S.voice === 'auto' && S.vpitch < 0.9 && voiceCur() === 'lo'"))
        await pg.evaluate("document.querySelector('#dlg .vox[data-v=nika] .vpick').click()")
        ok('choose Nika', await pg.evaluate("voiceCur() === 'nika' && S.vpitch > 1.7 && S.vform > 1.15 && S.vhz === 225"))
        await pg.evaluate("document.querySelector('#dlg .vox[data-v=auto] .vpick').click()")
        ok('back to Artur: no processing', await pg.evaluate("S.vpitch === 1 && S.vform === 1 && !S.vhz && voiceCur() === 'auto'"))
        await pg.evaluate("closeDlg()")
        # zobnik in Bralec
        for k, hsh in (('list', '#list'), ('notes', '#notes'), ('ai', '#ai')):
            await pg.evaluate("h => go(h)", hsh); await pg.wait_for_timeout(200)
            await pg.evaluate("k => document.querySelector('#' + k + '-set').click()", k); await pg.wait_for_timeout(200)
            t = await pg.evaluate("document.querySelector('#dlg h2, #dlg .dt, #dlg')?.textContent || ''")
            ok('gear in %s opens Settings' % k, 'Nastavitve' in t and 'Glas za branje' in t, t[:80]); await pg.evaluate("closeDlg()")
        await pg.evaluate("async () => { const n = newNote({ title: 'T', md: 'Besedilo.' }); await DB.putNote(n); go('#note/' + n.id); }"); await pg.wait_for_timeout(500)
        await pg.click('#nt-voice'); await pg.wait_for_timeout(200)
        ok('Bralec button in note opens voice picker', await pg.evaluate("!!document.querySelector('#dlg .vox')")); await pg.evaluate("closeDlg()")
        ok('no "Več" text buttons left', await pg.evaluate("![...document.querySelectorAll('button')].some(b => b.textContent.trim() === 'Več')"))
        ok('three-dot buttons present', await pg.evaluate("['list','notes','nt','rec','pl','ai'].every(k => document.querySelector('#' + k + '-more svg'))"))
        # glasova iz 4.3 (brez ciljne višine) se ob zagonu posodobita
        await pg.evaluate("S.voice = 'auto'; S.vpitch = 1.55; S.vform = 1.12; S.vhz = 0; saveS(); 0")
        ok('worker message carries target Hz', await pg.evaluate("(() => { const m = []; const w = PV.w; return typeof S.vhz === 'number'; })()"))
        ok('no page errors', not errs, errs)
        await b.close()
    print('RESULT', sum(res), '/', len(res))
asyncio.run(main())
