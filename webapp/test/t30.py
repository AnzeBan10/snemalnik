import asyncio, os, json
from playwright.async_api import async_playwright
import mkvoice
URL = 'file://' + os.path.abspath('../snemalnik.html')
async def main():
    mkvoice.prepare()
    res = []
    ok = lambda n, c, extra='': (res.append(bool(c)), print(('PASS ' if c else 'FAIL ') + n + (' ' + str(extra)[:300] if extra and not c else '')))
    async with async_playwright() as p:
        b = await p.chromium.launch(executable_path='/usr/bin/google-chrome', headless=True, args=['--no-sandbox', '--autoplay-policy=no-user-gesture-required'])
        ctx = await b.new_context(viewport={'width': 390, 'height': 800}); await mkvoice.route(ctx) if hasattr(mkvoice, 'route') else None
        pg = await ctx.new_page(); errs = []; pg.on('pageerror', lambda e: errs.append(str(e)))
        await pg.goto(URL); await pg.wait_for_timeout(1500)
        await pg.evaluate("window.__b = []; window.__f = window.fetch; window.fetch = async (u, o) => { if (String(u).includes('interactions')) { window.__b.push(JSON.parse(o.body)); return new Response('{}', { status: 500 }); } return Promise.reject(new Error('offline')); }; ttsSay = (t) => { window.__said = t; return Promise.resolve('done'); }; 0")
        await pg.evaluate("voiceDlg()"); await pg.wait_for_timeout(200)
        rows = await pg.evaluate("[...document.querySelectorAll('#dlg .vox:not(.vfor)')].map(r => r.dataset.v)")
        ok('8 voices listed', rows == ['auto', 'maja', 'nika', 'lo', 'Kore', 'Charon', 'Sulafat', 'device'], rows)
        await pg.screenshot(path='vp/voice_dlg.png')
        ok('default is Artur', await pg.evaluate("voiceCur()") == 'auto')
        await pg.evaluate("document.querySelector('#dlg .vox[data-v=Charon] .vpick').click()")
        ok('Google voice without key is not selected', await pg.evaluate("S.voice") == 'auto' and 'Gemini ključ' in await pg.evaluate("$('#toast').textContent"))
        await pg.evaluate("S.gkey = 'AIzaTESTTESTTESTTESTTESTTEST'; saveS()")
        await pg.evaluate("document.querySelector('#dlg .vox[data-v=Charon] .vpick').click()"); await pg.wait_for_timeout(100)
        ok('choose Charon', await pg.evaluate("S.voice === 'gemini' && S.cvoice === 'Charon' && voiceCur() === 'Charon'") and await pg.evaluate("document.querySelector('#dlg .vox.on').dataset.v") == 'Charon')
        await pg.evaluate("document.querySelector('#dlg .vox[data-v=Sulafat] .vplay').click()"); await pg.wait_for_timeout(200)
        ok('Poslušaj selects and speaks', await pg.evaluate("S.cvoice") == 'Sulafat' and 'učitelj' in (await pg.evaluate("window.__said || ''")))
        await pg.evaluate("document.querySelector('#dlg .vox[data-v=device] .vpick').click()")
        ok('choose device voice', await pg.evaluate("S.voice") == 'device' and await pg.evaluate("voiceName()") == 'Glas telefona ali računalnika')
        await pg.evaluate("document.querySelector('#dlg .vox[data-v=auto] .vpick').click()"); ok('back to Artur', await pg.evaluate("S.voice") == 'auto')
        # glas se res pošlje Googlu
        await pg.evaluate("delete window.ttsSay; 0")
        await pg.evaluate("closeDlg()")
        for v in ['Kore', 'Charon', 'Sulafat']:
            await pg.evaluate("v => { S.voice = 'gemini'; S.cvoice = v; CV.cool = 0; CV.bad.clear(); cvSpeak('Pozdravljeni.').catch(() => { }); }", v); await pg.wait_for_timeout(300)
        sent = await pg.evaluate("window.__b.map(x => x.generation_config.speech_config[0].voice)")
        ok('request carries the chosen voice', sent[-3:] == ['Kore', 'Charon', 'Sulafat'], sent)
        await pg.evaluate("S.cvoice = 'Neznan'; CV.cool = 0; cvSpeak('Pozdravljeni.').catch(() => { })"); await pg.wait_for_timeout(300)
        ok('unknown voice falls back to Kore', (await pg.evaluate("window.__b.slice(-1)[0].generation_config.speech_config[0].voice")) == 'Kore')
        # nastavitve
        await pg.evaluate("S.voice = 'auto'; settingsDlg()"); await pg.wait_for_timeout(200)
        ok('settings list shows the current voice', 'Glas za branje' in await pg.evaluate("$('#dlg').innerText") and 'Artur' in await pg.evaluate("$('#dlg').innerText"))
        await pg.evaluate("closeDlg(); aiSettings()"); await pg.wait_for_timeout(200)
        ok('AI settings has voice picker button', await pg.evaluate("!!$('#ai-voice-pick')"))
        await pg.evaluate("$('#ai-voice-pick').click()"); await pg.wait_for_timeout(200)
        ok('picker opens the voice dialog', 'Glas za branje' in await pg.evaluate("$('#dlg h2').textContent"))
        ok('no page errors', not errs, errs)
        await b.close()
    print('RESULT', sum(res), '/', len(res))
asyncio.run(main())
