# iPhone/iPad (PWA): zaznava, namestitvena kartica, brez zvoka zaslona, zvočna seja, odklep zvoka; Android/računalnik nespremenjena
import asyncio, json, sys, os
sys.path.insert(0, os.path.dirname(__file__))
import mkvoice
from playwright.async_api import async_playwright
URL = 'http://voice.test/index.html'
IPHONE = 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_4 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.4 Mobile/15E148 Safari/604.1'
MAC = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.4 Safari/605.1.15'
ANDROID = 'Mozilla/5.0 (Linux; Android 14; SM-S921B) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Mobile Safari/537.36'
DESKTOP = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36'
NOSCREEN = "try { delete navigator.mediaDevices.getDisplayMedia; Object.defineProperty(MediaDevices.prototype, 'getDisplayMedia', { value: undefined, configurable: true }); } catch (e) {}"
async def main():
    mkvoice.prepare(); res = []
    ok = lambda n, c, extra='': (res.append(bool(c)), print(('PASS ' if c else 'FAIL ') + n + (' ' + str(extra)[:300] if extra and not c else '')))
    async with async_playwright() as p:
        b = await p.chromium.launch(executable_path='/usr/bin/google-chrome', headless=True, args=['--no-sandbox', '--autoplay-policy=no-user-gesture-required'])
        async def mk(ua, init='', w=390, h=844, touch=True):
            ctx = await b.new_context(user_agent=ua, viewport={'width': w, 'height': h}, has_touch=touch)
            if init: await ctx.add_init_script(init)
            await mkvoice.install(ctx); pg = await ctx.new_page(); errs = []; pg.on('pageerror', lambda e: errs.append(str(e)))
            await pg.goto(URL); await pg.wait_for_timeout(700); return ctx, pg, errs
        # 1) iPhone v Safariju
        ctx, pg, errs = await mk(IPHONE, NOSCREEN + "; navigator.audioSession = { type: 'auto' };")
        ok('iPhone: IOS=true, DESK=false', await pg.evaluate("IOS === true && DESK === false && STANDALONE === false"))
        ok('iPhone: kartica za namestitev je vidna', await pg.locator('#s-list [data-ios]').is_visible())
        ok('iPhone: kartica zvoka zaslona skrita', await pg.evaluate("document.querySelector('#home-scr').hidden") is True)
        ok('iPhone: zvočna seja = playback', await pg.evaluate("navigator.audioSession.type") == 'playback')
        await pg.click('#s-list [data-i=how]'); await pg.wait_for_timeout(200)
        t = await pg.inner_text('body')
        ok('iPhone: navodila Safari → Deli → Dodaj na začetni zaslon', 'Safariju' in t and 'Dodaj na začetni zaslon' in t and 'Deli' in t)
        await pg.get_by_role('button', name='V redu').click()
        ok('iPhone: SCREEN_OK je false, izbira zvoka zaslona pojasni omejitev', await pg.evaluate("SCREEN_OK()") is False)
        await pg.evaluate("go('#rec')"); await pg.wait_for_timeout(300)
        await pg.evaluate("document.querySelector('#rec-src .chip[data-s=screen]').click()"); await pg.wait_for_timeout(300)
        ok('iPhone: snemanje zaslona: jasno sporočilo', 'iPhone ne dovoli' in await pg.inner_text('#toast'), await pg.inner_text('#toast'))
        await pg.evaluate("go('#list')"); await pg.wait_for_timeout(300)
        await pg.click('#s-list [data-i=x]'); ok('iPhone: Ne pokaži več skrije kartico', not await pg.locator('#s-list [data-ios]').is_visible())
        await pg.reload(); await pg.wait_for_timeout(700)
        ok('iPhone: izbira se zapomni', not await pg.locator('#s-list [data-ios]').is_visible() and await pg.evaluate("S.iosTipOff") is True)
        ok('iPhone: brez napak', not errs, errs)
        # 2) iPhone z ikone na začetnem zaslonu (standalone)
        ctx2, pg2, e2 = await mk(IPHONE, NOSCREEN + "; Object.defineProperty(navigator, 'standalone', { value: true });")
        ok('iPhone standalone: kartica skrita', await pg2.evaluate("STANDALONE === true") and not await pg2.locator('#s-list [data-ios]').is_visible())
        # 3) iPad (predstavlja se kot Mac s tipalom)
        ctx3, pg3, e3 = await mk(MAC, NOSCREEN + "; Object.defineProperty(navigator, 'maxTouchPoints', { value: 5 }); Object.defineProperty(navigator, 'platform', { value: 'MacIntel' });", 820, 1180)
        ok('iPad: prepoznan kot iOS, ne kot računalnik', await pg3.evaluate("IOS === true && DESK === false"))
        # 4) Android Chrome: brez iOS kartice, zvok zaslona viden
        ctx4, pg4, e4 = await mk(ANDROID)
        ok('Android (spletno): ni iOS, kartice ni', await pg4.evaluate("IOS === false && DESK === false") and not await pg4.locator('#s-list [data-ios]').is_visible() and True)
        # 5) računalnik
        ctx5, pg5, e5 = await mk(DESKTOP, '', 1100, 800, False)
        ok('računalnik: DESK, brez kartice', await pg5.evaluate("DESK === true && IOS === false") and not await pg5.locator('#s-list [data-ios]').is_visible())
        ok('brez napak (vsi)', not (e2 or e3 or e4 or e5), (e2, e3, e4, e5))
        # 6) iOS: odklep zvoka ob prvem dotiku predvajanja zvočne verzije, nato dejansko predvajanje
        ctx6, pg6, e6 = await mk(IPHONE, NOSCREEN + """; window.__plays = []; const op = HTMLMediaElement.prototype.play; HTMLMediaElement.prototype.play = function () { window.__plays.push({ src: String(this.src).slice(0, 8), t: this.duration }); return op.call(this); };""")
        await pg6.evaluate("S.voice='auto'; S.narrAuto=false; S.narrAi=false; S.gkey=''; saveS()")
        nid = await pg6.evaluate("async () => { const n = newNote({ title: 'T', md: '# Fotosinteza\\n\\nFotosinteza je proces, pri katerem rastline pretvorijo svetlobo v energijo. To je dolg stavek za preizkus predvajanja.\\n\\nDrugi odstavek zapiska za poslušanje.' }); await DB.putNote(n); return n.id; }")
        await pg6.evaluate("id => go('#note/' + id)", nid); await pg6.wait_for_selector('#nr-make', timeout=5000); await pg6.click('#nr-make')
        await pg6.wait_for_selector('#nr-play', timeout=30000)
        await pg6.evaluate("window.__plays.length = 0; 0"); await pg6.click('#nr-play'); await pg6.wait_for_timeout(800)
        pl = await pg6.evaluate("window.__plays"); st = await pg6.evaluate("({ unl: NARR.au.__unl === true, paused: NARR.au.paused, t: NARR.au.currentTime })")
        ok('iOS: prvi dotik odklene zvok (tiha datoteka), nato predvaja pravo', st['unl'] and len(pl) >= 2 and not st['paused'] and st['t'] > 0.2, (pl, st))
        ok('iOS: zvočna verzija deluje (brez napak)', not e6, e6)
        await b.close()
    print('RESULT', sum(res), '/', len(res))
asyncio.run(main())
