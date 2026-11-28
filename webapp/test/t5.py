# Izvorno snemanje (lažni Android most) + test mikrofona + odložišče
import asyncio, json, math
from playwright.async_api import async_playwright
URL = 'file:///home/claude/snemalnik/webapp/snemalnik.html'
MOCK = r'''
(() => {
  const st = { started: false, paused: false, timer: 0, calls: [], nrate: 48000, fail: false, silent: false, clip: 'AIzaSyA1234567890abcdefghijklmnopqrstu' };
  window.__m = st;
  const chunk = () => {
    const n = st.nrate / 10, b = new Uint8Array(n * 2);
    for (let i = 0; i < n; i++) { const v = st.silent ? 0 : Math.round(Math.sin((st.t = (st.t || 0) + 1) * 0.05) * 9000); b[2*i] = v & 255; b[2*i+1] = (v >> 8) & 255; }
    let s = ''; for (let i = 0; i < b.length; i++) s += String.fromCharCode(b[i]); return btoa(s);
  };
  window.Android = {
    micStart(rate, src, dev, fl) { st.calls.push(['start', rate, src, dev, fl]); if (st.fail) return 'err:MIC/48000: ni se odprl; '; st.started = true; st.paused = false;
      st.timer = setInterval(() => { if (st.started && !st.paused && window.onNativePcm) window.onNativePcm(chunk()); }, 100); return 'ok:' + st.nrate + ':1'; },
    micStop() { st.calls.push(['stop']); st.started = false; clearInterval(st.timer); },
    micPause() { st.calls.push(['pause']); st.paused = true; }, micResume() { st.calls.push(['resume']); st.paused = false; return 'ok'; },
    micDevices() { return JSON.stringify([{id: 3, type: 15, name: 'Built-in Mic'}, {id: 7, type: 22, name: 'USB-C Headset'}]); },
    micProbe() { setTimeout(() => window.onMicProbe(JSON.stringify({ model: 'Xiaomi Redmi 15C', sdk: 35, perm: true, mode: 0, muted: false, others: [], devices: [{id: 3, type: 15, name: 'Built-in Mic'}],
      tests: [{src: 'MIC', ok: true, peak: 812, msg: 'deluje'}, {src: 'VOICE_COMMUNICATION', ok: false, msg: 'ni se odprl'}] })), 200); },
    clipboardGet() { return st.clip; }, clipboardSet(t) { st.copied = t; },
    recService(on) { st.calls.push(['svc', on]); }, keepAwake(on) { st.calls.push(['awake', on]); },
    saveBegin() { return true; }, saveChunk() { return true; }, saveEnd() { return true; }, saveAbort() { }, openUrl(u) { st.opened = u; }, shareText() { }
  };
})();
'''
async def main():
    res = []
    ok = lambda n, c: (res.append(bool(c)), print(('PASS ' if c else 'FAIL ') + n))
    async with async_playwright() as p:
        b = await p.chromium.launch(executable_path='/usr/bin/google-chrome', headless=True, args=['--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream', '--use-file-for-fake-audio-capture=/tmp/fake.wav', '--autoplay-policy=no-user-gesture-required', '--no-sandbox'])
        ctx = await b.new_context(viewport={'width': 412, 'height': 915}, device_scale_factor=2, is_mobile=True, has_touch=True, accept_downloads=True)
        await ctx.grant_permissions(['microphone'])
        await ctx.add_init_script(MOCK)
        pg = await ctx.new_page(); errs = []
        pg.on('pageerror', lambda e: errs.append(str(e)))
        await pg.goto(URL); await pg.wait_for_timeout(500)
        ok('NAT detected', await pg.evaluate('NAT()'))
        # 1) izvorno snemanje 48k -> 24k
        await pg.click('#list-rec'); await pg.wait_for_timeout(200)
        await pg.click('#rec-main'); await pg.wait_for_timeout(2300)
        d = await pg.evaluate('({m:Cap.mode, dur:R.pcm.dur, rate:R.pcm.rate, st:R.state})')
        print(d)
        ok('native mode used', d['m'] == 'native' and d['st'] == 'rec')
        ok('pcm rate = requested 24k', d['rate'] == 24000)
        ok('duration ~2.2 s', 1.8 < d['dur'] < 2.6)
        ok('service on', await pg.evaluate("__m.calls.some(c=>c[0]==='svc'&&c[1]===true)"))
        # pavza: ne raste
        await pg.click('#rec-main'); await pg.wait_for_timeout(200)
        d1 = await pg.evaluate('R.pcm.dur'); await pg.wait_for_timeout(700); d2 = await pg.evaluate('R.pcm.dur')
        ok('paused does not grow', abs(d2 - d1) < 0.01)
        ok('mic paused call', await pg.evaluate("__m.calls.some(c=>c[0]==='pause')"))
        await pg.click('#rec-main'); await pg.wait_for_timeout(1200)
        d3 = await pg.evaluate('R.pcm.dur'); ok('resume grows', d3 - d2 > 0.8)
        ok('resume call', await pg.evaluate("__m.calls.some(c=>c[0]==='resume')"))
        # signal ni ničen
        pk = await pg.evaluate('(()=>{let m=0;const a=R.pcm.view?R.pcm.view():null;return 1})()')
        await pg.click('#rec-main'); await pg.wait_for_timeout(200)
        await pg.click('#rec-right'); await pg.wait_for_timeout(300); await pg.click('#dlg .dbtns button:last-child'); await pg.wait_for_timeout(500)
        ok('saved', await pg.locator('#list .item').count() == 1)
        ok('mic closed after leaving', await pg.evaluate("!Cap.nOpen"))
        # 2) izbira načina: samo brskalnik
        await pg.evaluate("S.micMode='browser'; saveS()")
        await pg.click('#list-rec'); await pg.wait_for_timeout(200); await pg.click('#rec-main'); await pg.wait_for_timeout(1500)
        ok('browser mode when forced', await pg.evaluate("Cap.mode==='browser' && R.pcm.dur>1"))
        await pg.click('#rec-main'); await pg.click('#rec-back'); await pg.wait_for_timeout(200)
        if await pg.locator('#dlg').is_visible():
            await pg.click('#dlg .dbtns button:nth-child(2)'); await pg.wait_for_timeout(300)
        # 3) native ne uspe -> rezerva brskalnik
        await pg.evaluate("S.micMode='auto'; saveS(); __m.fail=true; __m.calls.length=0; Cap.close()")
        await pg.evaluate("go('#list', true)"); await pg.wait_for_timeout(200)
        await pg.click('#list-rec'); await pg.wait_for_timeout(200); await pg.click('#rec-main'); await pg.wait_for_timeout(1800)
        d = await pg.evaluate('({m:Cap.mode, dur:R.pcm.dur})'); print(d)
        ok('falls back to browser', d['m'] == 'browser' and d['dur'] > 1)
        await pg.click('#rec-main'); await pg.evaluate("recReset(); go('#list', true)"); await pg.wait_for_timeout(300)
        # 4) native tiho + brskalnik ne uspe -> dialog z podrobnostmi
        await pg.evaluate("navigator.mediaDevices.getUserMedia = () => Promise.reject(Object.assign(new Error('Could not start audio source'), {name:'NotReadableError'})); 0")
        await pg.click('#list-rec'); await pg.wait_for_timeout(200); await pg.click('#rec-main'); await pg.wait_for_timeout(4500)
        txt = await pg.inner_text('#dlg'); print(txt.replace('\n', ' | ')[:500])
        ok('error dialog with details', 'Podrobnosti' in txt and 'Android' in txt and 'Brskalnik' in txt and 'Test mikrofona' in txt)
        await pg.screenshot(path='test/60_mic_error.png')
        # 5) test mikrofona
        await pg.click('#dlg .dbtns button:nth-child(2)'); await pg.wait_for_timeout(2500)
        out = await pg.inner_text('#mt-out'); print(out)
        ok('probe shown', 'Xiaomi Redmi 15C' in out and '✓ MIC' in out and '✗ VOICE_COMMUNICATION' in out)
        ok('browser failure shown', '✗ Brskalnik: NotReadableError' in out)
        ok('verdict', 'mikrofon deluje (Android: MIC)' in out)
        await pg.screenshot(path='test/61_mic_test.png')
        await pg.click('#mt-copy'); await pg.wait_for_timeout(200)
        ok('copied', 'Test' not in '' and 'Xiaomi' in (await pg.evaluate('__m.copied || ""')))
        await pg.keyboard.press('Escape'); await pg.wait_for_timeout(200)
        # 6) nastavitve: način + naprave
        await pg.evaluate("go('#list', true)"); await pg.wait_for_timeout(200)
        await pg.click('#list-more'); await pg.click('#menu button:last-child'); await pg.wait_for_timeout(200)
        await pg.click('#dlg .lrow:nth-child(1)'); await pg.wait_for_timeout(300)
        ok('mode select visible', await pg.locator('#st-mode').is_visible())
        await pg.select_option('#st-mode', 'n6'); ok('mode saved', await pg.evaluate("S.micMode")== 'n6')
        await pg.screenshot(path='test/62_rec_settings.png')
        await pg.click('#st-mic'); await pg.wait_for_timeout(300)
        items = await pg.eval_on_selector_all('#dlg .lrow', 'e=>e.map(x=>x.innerText.replace(/\\n/g," "))'); print(items)
        ok('native devices listed', any('USB' in i for i in items))
        await pg.click('#dlg .lrow:nth-child(3)'); await pg.wait_for_timeout(200)
        ok('device stored', await pg.evaluate("S.micNat===7 && /USB/.test(S.micName)"))
        await pg.keyboard.press('Escape')
        # 7) native: poslan src in naprava
        await pg.evaluate("__m.fail=false; __m.calls.length=0; navigator.mediaDevices.getUserMedia = () => Promise.reject(new Error('x')); 0")
        await pg.click('#list-rec'); await pg.wait_for_timeout(200); await pg.click('#rec-main'); await pg.wait_for_timeout(800)
        sc = await pg.evaluate("__m.calls.find(c=>c[0]==='start')"); print(sc)
        ok('src 6 + dev 7 + flags 3 passed', sc and sc[2] == 6 and sc[3] == 7 and sc[4] == 3)
        await pg.click('#rec-main'); await pg.evaluate("recReset()")
        # 8) prilepi ključ
        await pg.evaluate("go('#notes', true)"); await pg.wait_for_timeout(200)
        await pg.click('#notes-more'); await pg.click('#menu button:nth-child(1)'); await pg.wait_for_timeout(200)
        await pg.click('#dlg .lrow:nth-child(2)'); await pg.wait_for_timeout(200)
        await pg.click('#ai-paste'); await pg.wait_for_timeout(200)
        v = await pg.input_value('#ai-g'); ok('key pasted', v.startswith('AIza') and len(v) > 30)
        await pg.evaluate("__m.clip='  nekaj drugega  '"); await pg.click('#ai-paste'); await pg.wait_for_timeout(200)
        ok('no key in clipboard keeps field', (await pg.input_value('#ai-g')).startswith('AIza'))
        await pg.screenshot(path='test/63_ai_settings.png')
        ok('no page errors', not errs); print(errs)
        await b.close()
    print('RESULT', sum(res), '/', len(res))
asyncio.run(main())
