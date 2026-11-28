import asyncio
from playwright.async_api import async_playwright
URL = 'file:///home/claude/snemalnik/webapp/snemalnik.html'
logs=[]
async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch(executable_path='/usr/bin/google-chrome', headless=True, args=['--use-fake-ui-for-media-stream','--use-fake-device-for-media-stream','--use-file-for-fake-audio-capture=/tmp/fake.wav','--autoplay-policy=no-user-gesture-required','--no-sandbox'])
        ctx = await b.new_context(viewport={'width':412,'height':915}, device_scale_factor=2, is_mobile=True, has_touch=True)
        await ctx.grant_permissions(['microphone'])
        pg = await ctx.new_page()
        pg.on('console', lambda m: logs.append(f'[{m.type}] {m.text}')); pg.on('pageerror', lambda e: logs.append(f'[PAGEERROR] {e}'))
        await pg.goto(URL); await pg.wait_for_timeout(400)
        # 3 posnetki hitro
        for i in range(3):
            await pg.click('#list-rec'); await pg.wait_for_timeout(200)
            await pg.click('#rec-main'); await pg.wait_for_timeout(1500+i*500)
            await pg.click('#rec-right'); await pg.wait_for_timeout(250)
            await pg.click('#dlg .dbtns button:last-child'); await pg.wait_for_timeout(500)
        print('items', await pg.locator('#list .item').count())
        # inline predvajanje
        await pg.click('#list .item:nth-child(1) .pb'); await pg.wait_for_timeout(900)
        print('inline playing:', await pg.evaluate('!audio.paused'), 'cur rows:', await pg.locator('#list .item.cur').count(), 'time label:', await pg.inner_text('#list .item.cur .pa'))
        await pg.screenshot(path='test/20_list_inline.png')
        # preklop na drug posnetek
        await pg.click('#list .item:nth-child(2) .pb'); await pg.wait_for_timeout(500)
        print('switched, cur id matches 2nd:', await pg.evaluate("document.querySelector('#list .item.cur').dataset.id===document.querySelectorAll('#list .item')[1].dataset.id"))
        # izbira in brisanje
        await pg.click('#list-more'); await pg.screenshot(path='test/21_list_menu.png')
        await pg.click('#menu button:nth-child(1)'); await pg.wait_for_timeout(200)
        await pg.click('#list .item:nth-child(3)'); await pg.wait_for_timeout(200)
        await pg.screenshot(path='test/22_list_select.png')
        await pg.click('#sel-del'); await pg.wait_for_timeout(200); await pg.click('#dlg .dbtns button:last-child'); await pg.wait_for_timeout(400)
        print('after delete items', await pg.locator('#list .item').count())
        # vračanje med snemanjem -> opozorilo
        await pg.click('#list-rec'); await pg.wait_for_timeout(200); await pg.click('#rec-main'); await pg.wait_for_timeout(700)
        await pg.go_back(); await pg.wait_for_timeout(400)
        print('back during recording -> dialog visible:', await pg.evaluate("!document.getElementById('ov').hidden"), '| still on', await pg.evaluate('cur'), '| state', await pg.evaluate('R.state'))
        await pg.screenshot(path='test/23_guard.png')
        await pg.click('#dlg .dbtns button:nth-child(1)'); await pg.wait_for_timeout(300)  # Nadaljuj
        print('continue ->', await pg.evaluate('cur'), await pg.evaluate('R.state'))
        await pg.click('#rec-main'); await pg.wait_for_timeout(200)
        await pg.click('#rec-back'); await pg.wait_for_timeout(300); await pg.click('#dlg .dbtns button:nth-child(2)'); await pg.wait_for_timeout(500)  # Zavrži
        print('discard ->', await pg.evaluate('cur'), await pg.evaluate('R.state'), 'items', await pg.locator('#list .item').count())
        # zmogljivost: 60 min posnetek
        r = await pg.evaluate('''() => { const t0=performance.now(); const p=new Pcm(24000); const f=new Float32Array(2048); for(let i=0;i<2048;i++)f[i]=Math.sin(i/9)*0.3; const n=Math.ceil(24000*3600/2048); for(let i=0;i<n;i++)p.append(f); const t1=performance.now(); const sil=findSilences(p); const t2=performance.now(); const w=wavBlob(p); const t3=performance.now(); return {dur:p.dur, append_ms:Math.round(t1-t0), silences_ms:Math.round(t2-t1), wav_ms:Math.round(t3-t2), wavMB:Math.round(w.size/1048576)}; }''')
        print('60 min perf:', r)
        await b.close()
    print('\n'.join(l for l in logs if 'ScriptProcessor' not in l) or 'no console issues')
asyncio.run(main())
