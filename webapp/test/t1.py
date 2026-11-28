import asyncio, sys, json
from playwright.async_api import async_playwright

URL = 'file:///home/claude/snemalnik/webapp/snemalnik.html'
logs = []

async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch(executable_path='/usr/bin/google-chrome', headless=True, args=[
            '--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream',
            '--use-file-for-fake-audio-capture=/tmp/fake.wav', '--autoplay-policy=no-user-gesture-required', '--no-sandbox'])
        ctx = await b.new_context(viewport={'width': 412, 'height': 915}, device_scale_factor=2, is_mobile=True, has_touch=True, accept_downloads=True)
        await ctx.grant_permissions(['microphone'])
        pg = await ctx.new_page()
        pg.on('console', lambda m: logs.append(f'[{m.type}] {m.text}'))
        pg.on('pageerror', lambda e: logs.append(f'[PAGEERROR] {e}'))
        await pg.goto(URL); await pg.wait_for_timeout(500)
        print('secure ctx:', await pg.evaluate('isSecureContext'), '| db persistent:', await pg.evaluate('DB.ok'))
        await pg.screenshot(path='test/01_list_empty.png')
        # --- snemanje
        await pg.click('#list-rec'); await pg.wait_for_timeout(300)
        await pg.screenshot(path='test/02_rec_idle.png')
        await pg.click('#rec-main'); await pg.wait_for_timeout(3600)
        print('state', await pg.evaluate('R.state'), 'dur', await pg.evaluate('R.pcm.dur'), 'rate', await pg.evaluate('R.pcm.rate'), 'worklet?', await pg.evaluate('Cap.node instanceof AudioWorkletNode'))
        await pg.screenshot(path='test/03_recording.png')
        await pg.click('#rec-main'); await pg.wait_for_timeout(300)
        print('after pause time:', await pg.inner_text('#rec-time'), '| hint:', await pg.inner_text('#rec-hint'))
        await pg.click('#rec-b5'); await pg.wait_for_timeout(200)
        print('after -5s time:', await pg.inner_text('#rec-time'), '| hint:', await pg.inner_text('#rec-hint'))
        await pg.screenshot(path='test/04_paused_rewound.png')
        # popravek: nadaljuj od 1.0 s
        await pg.evaluate('R.pos=1.0; updRec(); inv()'); await pg.wait_for_timeout(100)
        await pg.click('#rec-main'); await pg.wait_for_timeout(2200)
        print('after overwrite-record dur:', await pg.evaluate('R.pcm.dur'), '(expect ~3.2)')
        await pg.click('#rec-bm')
        await pg.click('#rec-main'); await pg.wait_for_timeout(200)
        await pg.click('#rec-right'); await pg.wait_for_timeout(300)
        await pg.screenshot(path='test/05_save_dialog.png')
        await pg.click('#dlg .dbtns button:last-child'); await pg.wait_for_timeout(600)
        print('list items:', await pg.locator('#list .item').count(), '|', await pg.inner_text('#list .item .info'))
        await pg.screenshot(path='test/06_list.png')
        # --- predvajalnik
        await pg.click('#list .item .info'); await pg.wait_for_timeout(500)
        print('route', await pg.evaluate('location.hash'), 'cur', await pg.evaluate('cur'))
        await pg.click('#pl-play'); await pg.wait_for_timeout(1200)
        t = await pg.evaluate('audio.currentTime'); print('playing, currentTime', round(t, 2), 'paused', await pg.evaluate('audio.paused'))
        await pg.screenshot(path='test/07_player.png')
        await pg.click('#pl-spd'); await pg.wait_for_timeout(200)
        await pg.screenshot(path='test/08_speed_menu.png')
        await pg.click('#menu button:nth-child(5)'); await pg.wait_for_timeout(200)  # x1.5
        print('rate', await pg.evaluate('audio.playbackRate'), 'preservesPitch', await pg.evaluate('audio.preservesPitch'))
        await pg.click('#pl-play'); await pg.wait_for_timeout(100)
        await pg.click('#pl-bm'); await pg.click('#pl-rep'); await pg.wait_for_timeout(100)
        print('loop', await pg.evaluate('JSON.stringify(P.loop)'), 'bm', await pg.evaluate('JSON.stringify(P.meta.bookmarks)'), 'silences', await pg.evaluate('JSON.stringify(P.sil)'))
        await pg.screenshot(path='test/09_player_loopA.png')
        # --- urejanje
        await pg.click('#pl-edit'); await pg.wait_for_timeout(500)
        d0 = await pg.evaluate('E.pcm.dur'); print('edit dur', round(d0, 2))
        await pg.evaluate('E.pos=0.8'); await pg.click('#ed-a'); await pg.evaluate('E.pos=1.8'); await pg.click('#ed-b'); await pg.wait_for_timeout(100)
        await pg.screenshot(path='test/10_edit_sel.png')
        await pg.click('#ed-del'); await pg.wait_for_timeout(200)
        d1 = await pg.evaluate('E.pcm.dur'); print('after delete dur', round(d1, 2), 'expected ~', round(d0 - 1.0, 2))
        await pg.click('#ed-undo'); await pg.wait_for_timeout(100)
        print('after undo dur', round(await pg.evaluate('E.pcm.dur'), 2))
        # prepis od 1.0 s
        await pg.evaluate('E.pos=1.0; inv()'); await pg.click('#ed-rec'); await pg.wait_for_timeout(1500)
        await pg.screenshot(path='test/11_edit_recording.png')
        await pg.click('#ed-rec'); await pg.wait_for_timeout(300)
        d2 = await pg.evaluate('E.pcm.dur'); print('after overwrite(cut) dur', round(d2, 2), 'expected ~2.5')
        await pg.click('#ed-undo'); await pg.wait_for_timeout(100)
        await pg.click('#ed-mode'); await pg.evaluate('E.pos=1.0; inv()'); await pg.click('#ed-rec'); await pg.wait_for_timeout(1000); await pg.click('#ed-rec'); await pg.wait_for_timeout(300)
        print('after overwrite(keep) dur', round(await pg.evaluate('E.pcm.dur'), 2), 'expected ~', round(d0, 2))
        await pg.screenshot(path='test/12_edit_after.png')
        await pg.click('#ed-save'); await pg.wait_for_timeout(200)
        await pg.screenshot(path='test/13_edit_save_dialog.png')
        await pg.click('#dlg .dbtns button:nth-child(2)'); await pg.wait_for_timeout(800)  # kot nov
        print('after save route', await pg.evaluate('location.hash'), 'cur', await pg.evaluate('cur'))
        await pg.evaluate("go('#list', true)"); await pg.wait_for_timeout(500)
        print('list items:', await pg.locator('#list .item').count())
        # izvoz
        await pg.click('#list .item:first-child .info'); await pg.wait_for_timeout(500)
        await pg.click('#pl-more'); await pg.wait_for_timeout(150)
        async with pg.expect_download() as dl:
            await pg.click('#menu button:nth-child(4)')
        d = await dl.value; await d.save_as('/tmp/export.wav'); print('download', d.suggested_filename)
        # ponovno nalaganje: trajnost
        await pg.goto(URL); await pg.wait_for_timeout(500)
        print('after reload items:', await pg.locator('#list .item').count())
        await pg.screenshot(path='test/14_list_after_reload.png')
        await b.close()
    print('\n'.join(l for l in logs if 'error' in l.lower() or 'PAGEERROR' in l or 'warn' in l.lower()) or 'no console errors')

asyncio.run(main())
