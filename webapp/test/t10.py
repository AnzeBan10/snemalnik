# Zvok zaslona: računalnik (getDisplayMedia) + Android (lažni most) + značka v kotu
import asyncio, json
from playwright.async_api import async_playwright
URL = 'file:///home/claude/snemalnik/webapp/snemalnik.html'
BROWSER_MOCK = r'''
(() => {
  window.__ds = { n: 0, noAudio: false, deny: false, last: null };
  navigator.mediaDevices.getDisplayMedia = async (c) => {
    window.__ds.n++; window.__ds.constraints = JSON.stringify(c);
    if (window.__ds.deny) { const e = new Error('Permission denied'); e.name = 'NotAllowedError'; throw e; }
    const ac = new AudioContext(); const osc = ac.createOscillator(); osc.frequency.value = 330; const g = ac.createGain(); g.gain.value = 0.4;
    const dst = ac.createMediaStreamDestination(); osc.connect(g); g.connect(dst); osc.start();
    const cv = document.createElement('canvas'); cv.width = cv.height = 16; cv.getContext('2d').fillRect(0, 0, 16, 16);
    const vs = cv.captureStream(5);
    const s = new MediaStream([...vs.getVideoTracks(), ...(window.__ds.noAudio ? [] : dst.stream.getAudioTracks())]);
    window.__ds.last = s; return s;
  };
  window.__pip = { n: 0, closed: false, win: null };
  Object.defineProperty(window, 'documentPictureInPicture', { configurable: true, value: { requestWindow: async () => {
    window.__pip.n++; const f = document.createElement('iframe'); f.style.cssText = 'position:fixed;left:-999px;width:330px;height:64px'; document.body.append(f);
    const w = { document: f.contentDocument, addEventListener() {}, close() { window.__pip.closed = true; f.remove(); } }; window.__pip.win = w; return w; } } });
})();
'''
NATIVE_MOCK = r'''
(() => {
  const st = { calls: [], k: 0, timer: 0, started: false, paused: false, prep: 'ok', open: 'ok:48000:100', mic: null };
  window.__m = st;
  const chunk = () => {
    const n = 4800, b = new Uint8Array(n * 2);
    for (let i = 0; i < n; i++) { const v = Math.round(Math.sin((st.t = (st.t || 0) + 1) * 0.05) * 9000); b[2*i] = v & 255; b[2*i+1] = (v >> 8) & 255; }
    let s = ''; for (let i = 0; i < b.length; i++) s += String.fromCharCode(b[i]); return btoa(s);
  };
  window.Android = {
    screenStart(mic) { st.calls.push(['screenStart', mic]); setTimeout(() => window.onScreenPrep && window.onScreenPrep(st.prep), 80); },
    screenOpen(rate, mic, fl) { st.calls.push(['screenOpen', rate, mic]); if (st.open.slice(0, 2) !== 'ok') return st.open; st.started = true; st.paused = false;
      st.timer = setInterval(() => { if (st.started && !st.paused && window.onNativePcm) window.onNativePcm(chunk()); }, 100); return st.open; },
    micStart() { st.calls.push(['micStart']); return 'err:ne uporabljamo'; },
    micStop() { st.calls.push(['micStop']); st.started = false; clearInterval(st.timer); },
    micPause() { st.calls.push(['micPause']); st.paused = true; }, micResume() { st.calls.push(['micResume']); st.paused = false; return 'ok'; },
    recService(on) { st.calls.push(['svc', on]); }, keepAwake() {}, clipboardGet() { return ''; }, clipboardSet() {},
    saveBegin() { return true; }, saveChunk() { return true; }, saveEnd() { return true; }, saveAbort() {}, openUrl() {}, shareText() {}
  };
})();
'''
async def main():
    res = []
    ok = lambda n, c, extra='': (res.append(bool(c)), print(('PASS ' if c else 'FAIL ') + n + (' ' + str(extra) if extra and not c else '')))
    async with async_playwright() as p:
        b = await p.chromium.launch(executable_path='/usr/bin/google-chrome', headless=True, args=['--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream', '--use-file-for-fake-audio-capture=/tmp/fake.wav', '--autoplay-policy=no-user-gesture-required', '--no-sandbox'])
        # ================= računalnik =================
        ctx = await b.new_context(viewport={'width': 1280, 'height': 800}, accept_downloads=True)
        await ctx.grant_permissions(['microphone'])
        await ctx.add_init_script(BROWSER_MOCK)
        pg = await ctx.new_page(); errs = []
        pg.on('pageerror', lambda e: errs.append(str(e)))
        await pg.goto(URL); await pg.wait_for_timeout(500)
        await pg.evaluate("go('#rec')"); await pg.wait_for_timeout(300)
        ok('source chips visible when idle', await pg.locator('#rec-src .chip').count() == 3 and await pg.locator('#rec-src').is_visible())
        ok('mic selected by default', await pg.evaluate("S.recSrc") == 'mic' and await pg.evaluate("document.querySelector('#rec-src .chip.on').dataset.s") == 'mic')
        await pg.click('#rec-src .chip[data-s=screen]'); await pg.wait_for_timeout(150)
        ok('screen selected + hint shown', await pg.evaluate("S.recSrc") == 'screen' and 'Deli zvok' in await pg.inner_text('#rec-srchint'))
        await pg.screenshot(path='test/vp/100_rec_src_pc.png')
        await pg.click('#rec-main'); await pg.wait_for_timeout(1800)
        ok('display capture requested with audio', await pg.evaluate('__ds.n') == 1 and '"audio"' in await pg.evaluate('__ds.constraints'))
        ok('recording state + kind screen', await pg.evaluate("R.state==='rec' && Cap.kind==='screen' && Cap.mode==='browser'"))
        ok('video track dropped (audio only)', await pg.evaluate("Cap.stream.getVideoTracks().length===0 && Cap.stream.getAudioTracks().length===1"))
        d = await pg.evaluate("R.pcm.dur"); pk = await pg.evaluate("Math.max(...R.pcm.peaks)")
        ok('system audio captured (signal present)', d > 1.0 and pk > 0.1, (d, pk))
        ok('source chips hidden while recording', not await pg.locator('#rec-src').is_visible())
        # plavajoče okno (Document PiP) + naslov okna
        ok('floating window opened once', await pg.evaluate('__pip.n') == 1)
        pt = await pg.evaluate("__pip.win.document.body.innerText")
        ok('floating window says recording + time', 'Snemam zvok zaslona' in pt and ':' in pt, pt)
        ok('window title shows recording', 'Snemam zvok zaslona' in await pg.title())
        await pg.wait_for_timeout(700)
        ok('floating level meter moves', await pg.evaluate("parseFloat(__pip.win.document.getElementById('lv').style.width) > 5"))
        ok('floating time advances', await pg.evaluate("__pip.win.document.getElementById('tm').textContent") != '00:00')
        await pg.evaluate("go('#list')"); await pg.wait_for_timeout(400)
        ok('recorder cannot be left while recording', await pg.evaluate("cur==='rec'"))
        await pg.evaluate("closeDlg()"); await pg.wait_for_timeout(100)
        await pg.screenshot(path='test/vp/101_rec_pc.png')
        await pg.evaluate("__pip.win.document.getElementById('pb').click()"); await pg.wait_for_timeout(700)   # premor z gumbom v plavajočem oknu
        ok('floating Pause button pauses', await pg.evaluate("R.state==='pause' && Cap.isLive()"))
        ok('floating window shows pause', 'Nadaljuj' in await pg.evaluate("__pip.win.document.body.innerText") and 'Snemam' not in await pg.title())
        await pg.evaluate("__pip.win.document.getElementById('pb').click()"); await pg.wait_for_timeout(600)
        ok('floating Resume reuses same share (no 2nd picker)', await pg.evaluate('__ds.n') == 1 and await pg.evaluate("R.state==='rec'") and await pg.evaluate('__pip.n') == 1)
        await pg.click('#rec-main'); await pg.wait_for_timeout(300)   # premor
        ok('pause keeps share open', await pg.evaluate("R.state==='pause' && Cap.isLive()"))
        await pg.click('#rec-main'); await pg.wait_for_timeout(500)
        # ustavi deljenje z gumbom Chroma -> premor + sporočilo
        await pg.evaluate("__ds.last.getAudioTracks()[0].stop(); __ds.last.getAudioTracks()[0].dispatchEvent(new Event('ended'))"); await pg.wait_for_timeout(300)
        ok('stopping the share pauses recording', await pg.evaluate("R.state==='pause'"))
        # shrani
        await pg.evaluate("go('#rec')"); await pg.click('#rec-right'); await pg.wait_for_timeout(300)
        await pg.click('#dlg .dbtns button:has-text("Shrani")'); await pg.wait_for_timeout(800)
        ok('saved to list, floating window closed', await pg.evaluate("cur==='list'") and await pg.evaluate('__pip.closed') and await pg.title() == 'SnemalniZapiski', await pg.title())
        ok('capture released after save', not await pg.evaluate("Cap.isLive()"))
        # oboje: zvok zaslona + mikrofon
        await pg.evaluate("go('#rec')"); await pg.wait_for_timeout(300)
        await pg.click('#rec-src .chip[data-s=both]'); await pg.click('#rec-main'); await pg.wait_for_timeout(1500)
        ok('both: mixed capture works', await pg.evaluate("R.state==='rec' && Cap.kind==='both' && Cap.extra && Cap.extra.length===1 && R.pcm.dur>0.8"))
        await pg.evaluate("R.pcm=null; recReset(); updRec()"); await pg.wait_for_timeout(200)
        ok('both: all tracks stopped on reset', await pg.evaluate("Cap.extra===null && Cap.kind==='mic'"))
        # brez označenega zvoka
        await pg.evaluate("__ds.noAudio=true; go('#rec')"); await pg.wait_for_timeout(200)
        await pg.click('#rec-src .chip[data-s=screen]'); await pg.click('#rec-main'); await pg.wait_for_timeout(700)
        ok('no audio shared -> clear dialog', 'ni bil označen zvok' in await pg.inner_text('#dlg') and await pg.evaluate("R.state")=='idle', await pg.inner_text('#dlg'))
        await pg.keyboard.press('Escape'); await pg.evaluate("closeDlg()")
        ok('after failed start source chips are back', await pg.locator('#rec-src').is_visible() and await pg.evaluate('__pip.closed'))
        # preklic izbirnika
        await pg.evaluate("__ds.noAudio=false; __ds.deny=true")
        await pg.click('#rec-main'); await pg.wait_for_timeout(500)
        ok('cancelled picker -> only toast, no error dialog', await pg.locator('#ov').is_hidden() and 'preklicano' in await pg.inner_text('#toast'))
        # mikrofon spet deluje normalno
        await pg.evaluate("__ds.deny=false"); await pg.click('#rec-src .chip[data-s=mic]')
        n0 = await pg.evaluate('__ds.n'); p0 = await pg.evaluate('__pip.n')
        await pg.click('#rec-main'); await pg.wait_for_timeout(1200)
        ok('mic mode unaffected', await pg.evaluate("R.state==='rec' && Cap.kind==='mic'") and await pg.evaluate('__ds.n') == n0)
        ok('no floating window for mic-only recording', await pg.evaluate('__pip.n') == p0 and 'Snemam zvok zaslona' not in await pg.title())
        ok('no page errors (pc)', not errs, errs)
        await ctx.close()
        # ================= Android (lažni most) =================
        ctx = await b.new_context(viewport={'width': 412, 'height': 915}, device_scale_factor=2, is_mobile=True, has_touch=True)
        await ctx.add_init_script(NATIVE_MOCK)
        pg = await ctx.new_page(); errs = []
        pg.on('pageerror', lambda e: errs.append(str(e)))
        await pg.goto(URL); await pg.wait_for_timeout(500)
        await pg.evaluate("go('#rec')"); await pg.wait_for_timeout(300)
        await pg.click('#rec-src .chip[data-s=screen]'); await pg.wait_for_timeout(150)
        ok('phone hint warns about calls', 'Zoom' in await pg.inner_text('#rec-srchint') and 'klicev' in await pg.inner_text('#rec-srchint'))
        await pg.screenshot(path='test/vp/102_rec_src_phone.png')
        await pg.click('#rec-main'); await pg.wait_for_timeout(1800)
        calls = await pg.evaluate('__m.calls')
        ok('consent then open (screen only)', ['screenStart', 0] in calls and ['screenOpen', 24000, 0] in calls and calls.index(['screenStart', 0]) < calls.index(['screenOpen', 24000, 0]), calls)
        ok('mic AudioRecord not used', not any(c[0] == 'micStart' for c in calls))
        ok('native screen recording works', await pg.evaluate("R.state==='rec' && Cap.kind==='screen' && Cap.mode==='native' && R.pcm.dur>1.0"))
        ok('no floating window on Android (notification instead)', await pg.evaluate("typeof __pip==='undefined'"))
        await pg.screenshot(path='test/vp/103_rec_phone.png')
        await pg.evaluate("go('#rec')"); await pg.wait_for_timeout(200)
        await pg.click('#rec-main'); await pg.wait_for_timeout(300)
        ok('pause pauses native capture', ['micPause'] in await pg.evaluate('__m.calls'))
        # Android prekine zajem
        await pg.click('#rec-main'); await pg.wait_for_timeout(400)
        await pg.evaluate("window.onNativeMicLost()"); await pg.wait_for_timeout(300)
        ok('Android stopping capture pauses recording', await pg.evaluate("R.state==='pause'") and 'prekinjen' in await pg.inner_text('#toast') or 'ustavilo' in await pg.inner_text('#toast'))
        await pg.evaluate("R.pcm=null; recReset(); updRec()"); await pg.wait_for_timeout(200)
        ok('reset stops native capture/service', ['micStop'] in await pg.evaluate('__m.calls'))
        # oboje -> mic=1
        await pg.evaluate("__m.calls=[]; go('#rec')"); await pg.wait_for_timeout(200)
        await pg.click('#rec-src .chip[data-s=both]'); await pg.click('#rec-main'); await pg.wait_for_timeout(1200)
        ok('both passes mic flag', ['screenStart', 1] in await pg.evaluate('__m.calls') and ['screenOpen', 24000, 1] in await pg.evaluate('__m.calls'))
        await pg.evaluate("R.pcm=null; recReset(); updRec()"); await pg.wait_for_timeout(200)
        # uporabnik zavrne dovoljenje
        await pg.evaluate("__m.prep='err:Zajem zvoka je bil preklican.'; go('#rec')"); await pg.wait_for_timeout(200)
        await pg.click('#rec-main'); await pg.wait_for_timeout(600)
        ok('declined consent -> toast only', await pg.locator('#ov').is_hidden() and await pg.evaluate("R.state")=='idle')
        # odprtje ne uspe
        await pg.evaluate("__m.prep='ok'; __m.open='err:48000: ni se odprl; '")
        await pg.click('#rec-main'); await pg.wait_for_timeout(700)
        ok('open failure explained', 'Zvoka zaslona ni mogoče' in await pg.inner_text('#dlg') and 'ni se odprl' in await pg.inner_text('#dlg') and 'Test mikrofona' not in await pg.inner_text('#dlg'), await pg.inner_text('#dlg'))
        await pg.evaluate("closeDlg()")
        # nepodprta naprava
        await pg.evaluate("delete window.Android.screenStart; go('#rec')"); await pg.wait_for_timeout(200)
        await pg.click('#rec-src .chip[data-s=mic]'); await pg.click('#rec-src .chip[data-s=screen]'); await pg.wait_for_timeout(200)
        ok('unsupported device keeps mic', await pg.evaluate("S.recSrc")=='mic' and 'ne podpira' in await pg.inner_text('#toast'))
        ok('no page errors (phone)', not errs, errs)
        # postavitve
        for (w, h) in [(320, 568), (360, 640), (412, 915), (915, 412), (1366, 768)]:
            await pg.evaluate("__m.open='ok:48000:100'; Android.screenStart=function(){}; S.recSrc='both'; saveS()")
            await pg.set_viewport_size({'width': w, 'height': h}); await pg.evaluate("go('#rec')"); await pg.wait_for_timeout(250)
            r = await pg.evaluate("""(()=>{const d=document.documentElement, q=s=>document.querySelector(s).getBoundingClientRect(); const m=q('#rec-main'), c=q('#rec-src'), h=q('#rec-srchint'); return {ov:d.scrollWidth>d.clientWidth+1, main:m.bottom<=innerHeight && m.top>=0, chips:c.right<=innerWidth+1 && c.left>=-1, hint:h.right<=innerWidth+1}})()""")
            ok(f'{w}x{h}: recorder with source row fits', not r['ov'] and r['main'] and r['chips'] and r['hint'], r)
        await b.close()
    print('RESULT', sum(res), '/', len(res))
asyncio.run(main())
