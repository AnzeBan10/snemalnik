# Izvorni izbirnik datotek (Android): simulacija mosta Android.pickFiles -> onNativePick -> /picked/...
import asyncio, json, sys, os, base64
sys.path.insert(0, os.path.dirname(__file__))
from playwright.async_api import async_playwright
URL = 'http://pick.test/index.html'
HTML = open('/home/claude/snemalnik/webapp/snemalnik.html', 'rb').read()
PNG = base64.b64decode('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==')
MOCK = r'''(() => { window.__picks = []; window.__mode = 'ok';
  window.Android = { pickFiles(id, mimes, multi) { window.__picks.push({ id, mimes, multi });
      setTimeout(() => { const m = window.__mode;
        if (m === 'ok') window.onNativePick(id, [{ n: 'IMG 1.png', t: 'image/png', s: 70, u: '/picked/a' }, { n: 'b.png', t: 'image/png', s: 70, u: '/picked/b' }]);
        else if (m === 'cancel') window.onNativePick(id, []);
        else if (m === 'err') window.onNativePick(id, { error: 'Datoteke ni mogoče prebrati: test' });
        else if (m === 'missing') window.onNativePick(id, [{ n: 'x.png', t: 'image/png', s: 1, u: '/picked/zz' }]); }, 30); },
    ttsSpeak() {}, ttsStop() {}, ttsSettings() {} }; })();'''
async def main():
    res = []
    ok = lambda n, c, extra='': (res.append(bool(c)), print(('PASS ' if c else 'FAIL ') + n + (' ' + str(extra)[:300] if extra and not c else '')))
    async with async_playwright() as p:
        b = await p.chromium.launch(executable_path='/usr/bin/google-chrome', headless=True, args=['--no-sandbox'])
        ctx = await b.new_context(viewport={'width': 412, 'height': 915}); await ctx.add_init_script(MOCK)
        async def h(route):
            u = route.request.url.split('?')[0]
            if u.endswith('/picked/zz'): return await route.fulfill(status=404, body='nf')
            if '/picked/' in u: return await route.fulfill(status=200, body=PNG, content_type='application/octet-stream')
            return await route.fulfill(status=200, body=HTML, content_type='text/html')
        await ctx.route('http://pick.test/**', h)
        pg = await ctx.new_page(); errs = []; pg.on('pageerror', lambda e: errs.append(str(e)))
        await pg.goto(URL); await pg.wait_for_timeout(600)
        r = await pg.evaluate("pickFile('image/*', true).then(a => a.map(f => ({ n: f.name, t: f.type, s: f.size })))")
        ok('slike iz galerije: dve datoteki z imenom in vrsto', len(r) == 2 and r[0]['n'] == 'IMG 1.png' and r[0]['t'] == 'image/png' and r[0]['s'] == len(PNG), r)
        pk = await pg.evaluate("window.__picks")
        ok('most dobi vrsto slik in več izbir', pk[0]['mimes'] == 'image/*' and pk[0]['multi'] is True, pk)
        # datoteka je res berljiva kot slika
        ok('datoteka se odpre kot slika (imgPrep)', await pg.evaluate("pickFile('image/*', true).then(async a => { const r = await imgPrep(a[0]); return !!r.b64 && r.b64.length > 10; })"))
        await pg.evaluate("pickFile('audio/*,.m4a,.mp3', true)"); await pg.wait_for_timeout(300)
        ok('zvok: samo vrste MIME', (await pg.evaluate("window.__picks"))[-1]['mimes'] == 'audio/*', (await pg.evaluate("window.__picks"))[-1])
        await pg.evaluate("pickFile('.json,application/json', false)"); await pg.wait_for_timeout(300)
        ok('json: vse datoteke (*/*)', (await pg.evaluate("window.__picks"))[-1]['mimes'] == '' and (await pg.evaluate("window.__picks"))[-1]['multi'] is False)
        await pg.evaluate("window.__mode = 'cancel'")
        ok('preklic: prazen seznam, brez napake', await pg.evaluate("pickFile('image/*', true).then(a => a.length)") == 0)
        ok('preklic ne pokaže okna z napako', 'Izbira datoteke ni uspela' not in await pg.inner_text('body'))
        await pg.evaluate("window.__mode = 'err'")
        r = await pg.evaluate("pickFile('image/*', true).then(a => a.length)")
        ok('napaka: prazen seznam in jasno sporočilo', r == 0 and 'Datoteke ni mogoče prebrati: test' in await pg.inner_text('.dlg'), await pg.inner_text('body') if False else '')
        await pg.evaluate("closeDlg()")
        await pg.evaluate("window.__mode = 'missing'")
        r = await pg.evaluate("pickFile('image/*', true).then(a => a.length)")
        ok('manjkajoča datoteka: sporočilo namesto tihe napake', r == 0 and '404' in await pg.inner_text('.dlg'))
        await pg.evaluate("closeDlg()")
        # brez mostu: navaden vnos (PC)
        ctx2 = await b.new_context(viewport={'width': 412, 'height': 915}); await ctx2.route('http://pick.test/**', h)
        pg2 = await ctx2.new_page(); await pg2.goto(URL); await pg2.wait_for_timeout(500)
        ok('brez Androida: pickFile uporabi <input type=file>', await pg2.evaluate("pickFile.toString().includes('pickFileWeb') && typeof Android === 'undefined'"))
        async with pg2.expect_file_chooser() as fc:
            asyncio.ensure_future(pg2.evaluate("window.__pf = pickFile('image/*', true)"))
        chooser = await fc.value
        await chooser.set_files([{'name': 'x.png', 'mimeType': 'image/png', 'buffer': PNG}])
        ok('PC: izbrana datoteka pride do aplikacije', await pg2.evaluate("window.__pf.then(a => a[0].name)") == 'x.png')
        ok('brez napak na strani', not errs, errs)
        await b.close()
    print('RESULT', sum(res), '/', len(res))
asyncio.run(main())
