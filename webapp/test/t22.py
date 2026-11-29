# Kamera: povečava (gumbi, ščipanje, digitalno), bliskavica, svetlost, menjava kamere, mreža, časovnik, serijsko slikanje, pregled in brisanje, nazaj z vprašanjem
import asyncio, json, sys, os
from playwright.async_api import async_playwright
URL = 'file://' + os.path.abspath(os.path.join(os.path.dirname(__file__), '..', 'snemalnik.html'))
MOCK = r'''(() => {
  const cv = document.createElement('canvas'); cv.width = 1280; cv.height = 960; const g = cv.getContext('2d'); let n = 0;
  setInterval(() => { n++; g.fillStyle = 'rgb(' + ((n * 37) % 255) + ',128,64)'; g.fillRect(0, 0, 1280, 960); g.fillStyle = '#fff'; g.font = '80px sans-serif'; g.fillText('Stran ' + n, 100, 200); }, 50);
  window.__cons = []; window.__gum = []; window.__hw = true; window.__ndev = 2;
  navigator.mediaDevices.getUserMedia = async c => {
    window.__gum.push(JSON.stringify(c));
    const st = cv.captureStream(15), t = st.getVideoTracks()[0];
    if (window.__hw) {
      t.getCapabilities = () => ({ zoom: { min: 1, max: 6, step: 0.1 }, torch: true, exposureCompensation: { min: -2, max: 2, step: 0.5 }, focusMode: ['single-shot', 'continuous'] });
      t.getSettings = () => ({ exposureCompensation: 0 });
      t.applyConstraints = async c => { window.__cons.push(JSON.stringify(c)); };
    } else { t.getCapabilities = () => ({}); }
    return st;
  };
  navigator.mediaDevices.enumerateDevices = async () => Array.from({ length: window.__ndev }, () => ({ kind: 'videoinput' }));
})();'''
async def main():
    res = []
    ok = lambda n, c, extra='': (res.append(bool(c)), print(('PASS ' if c else 'FAIL ') + n + (' ' + str(extra)[:300] if extra and not c else '')))
    async with async_playwright() as p:
        b = await p.chromium.launch(executable_path='/usr/bin/google-chrome', headless=True, args=['--no-sandbox'])
        ctx = await b.new_context(viewport={'width': 412, 'height': 915}); await ctx.add_init_script(MOCK)
        pg = await ctx.new_page(); errs = []; pg.on('pageerror', lambda e: errs.append(str(e)))
        await pg.goto(URL); await pg.wait_for_timeout(500)
        # --- strojna povečava, bliskavica, svetlost
        await pg.evaluate("camOpen(f => { window.__got = f; })"); await pg.wait_for_function("document.getElementById('cam-v').videoWidth > 0", timeout=5000); await pg.wait_for_timeout(200)
        ok('kamera odprta, okvir ima razmerje videa 4:3', await pg.evaluate("(() => { const f = document.getElementById('cam-frame').getBoundingClientRect(); return Math.abs(f.width / f.height - 4 / 3) < 0.02 && f.width > 300; })()"))
        lv = await pg.eval_on_selector_all('#cam-zoom button', 'els=>els.map(e=>e.textContent)')
        ok('gumbi za povečavo 1× 2× 3× 5×', lv == ['1×', '2×', '3×', '5×'], lv)
        ok('1× je označen', await pg.evaluate("document.querySelector('#cam-zoom button.on').textContent") == '1×')
        await pg.click('#cam-zoom button:nth-child(2)'); await pg.wait_for_timeout(150)
        cons = await pg.evaluate("window.__cons")
        ok('2×: nastavljena strojna povečava', await pg.evaluate("CAM.z") == 2 and any('"zoom":2' in c for c in cons), cons)
        ok('2× je označen', await pg.evaluate("document.querySelector('#cam-zoom button.on').textContent") == '2×')
        ok('napis povečave se pokaže', await pg.evaluate("document.getElementById('cam-zv').classList.contains('on') && document.getElementById('cam-zv').textContent") == '2×')
        # ščipanje: razdalja 100 -> 200 (iz 2× v 4×)
        await pg.evaluate("""(() => { const f = document.getElementById('cam-frame'), ev = (t, id, x) => f.dispatchEvent(new PointerEvent(t, { pointerId: id, clientX: x, clientY: 450, bubbles: true }));
          ev('pointerdown', 1, 150); ev('pointerdown', 2, 250); ev('pointermove', 2, 350); ev('pointerup', 2, 350); ev('pointerup', 1, 150); })()""")
        await pg.wait_for_timeout(150)
        ok('ščipanje poveča (2× → 4×)', abs(await pg.evaluate("CAM.z") - 4) < 0.05, await pg.evaluate("CAM.z"))
        ok('povečava ne preseže največje (6×)', (await pg.evaluate("camZoom(99); CAM.z")) == 6)
        # bliskavica
        ok('gumb bliskavice viden (naprava jo ima)', await pg.is_visible('#cam-fl'))
        await pg.click('#cam-fl'); await pg.wait_for_timeout(100)
        ok('bliskavica vklopljena', await pg.evaluate("CAM.torch") is True and any('"torch":true' in c for c in await pg.evaluate("window.__cons")) and await pg.evaluate("document.getElementById('cam-fl').classList.contains('on')"))
        # svetlost
        ok('gumb svetlosti viden', await pg.is_visible('#cam-ex'))
        await pg.click('#cam-ex'); ok('drsnik svetlosti se odpre', await pg.is_visible('#cam-exr'))
        await pg.evaluate("(() => { const r = document.getElementById('cam-exr'); r.value = 1.5; r.dispatchEvent(new Event('input')); })()")
        ok('svetlost poslana kameri', any('"exposureCompensation":1.5' in c for c in await pg.evaluate("window.__cons")))
        await pg.click('#cam-ex')
        # ostrenje z dotikom
        await pg.evaluate("(() => { const f = document.getElementById('cam-frame'), r = f.getBoundingClientRect(), ev = t => f.dispatchEvent(new PointerEvent(t, { pointerId: 5, clientX: r.left + 100, clientY: r.top + 100, bubbles: true })); ev('pointerdown'); ev('pointerup'); })()")
        await pg.wait_for_timeout(100)
        ok('dotik ostri (obroč + točka ostrenja)', await pg.evaluate("document.getElementById('cam-focus').classList.contains('go')") and any('single-shot' in c and 'pointsOfInterest' in c for c in await pg.evaluate("window.__cons")))
        # mreža
        await pg.click('#cam-gr'); ok('mreža vklopljena', await pg.evaluate("S.camGrid") is True and await pg.is_visible('#cam-grid'))
        await pg.click('#cam-gr'); ok('mreža izklopljena', await pg.evaluate("S.camGrid") is False and not await pg.is_visible('#cam-grid'))
        # menjava kamere
        ok('gumb za obračanje viden (2 kameri)', await pg.evaluate("getComputedStyle(document.getElementById('cam-flip')).visibility") == 'visible')
        await pg.click('#cam-flip'); await pg.wait_for_timeout(500)
        ok('zamenjana na sprednjo kamero', 'user' in (await pg.evaluate("window.__gum"))[-1] and await pg.evaluate("CAM.facing") == 'user')
        await pg.click('#cam-flip'); await pg.wait_for_timeout(500)
        ok('nazaj na zadnjo', 'environment' in (await pg.evaluate("window.__gum"))[-1])
        # --- serijsko slikanje
        ok('Končano je onemogočeno brez strani', await pg.is_disabled('#cam-done'))
        ok('namig viden', await pg.is_visible('#cam-hint'))
        for _ in range(3): await pg.click('#cam-shot'); await pg.wait_for_timeout(250)
        ok('3 strani, značka 3', await pg.evaluate("CAM.shots.length") == 3 and await pg.inner_text('#cam-badge') == '3')
        ok('sličica zadnje strani in namig skrit', await pg.is_visible('#cam-last') and not await pg.is_visible('#cam-hint'))
        ok('Končano omogočeno', not await pg.is_disabled('#cam-done'))
        # časovnik
        await pg.click('#cam-tm'); ok('časovnik 3 s', await pg.inner_text('#cam-tm-l') == '3 s')
        await pg.click('#cam-shot'); await pg.wait_for_timeout(300)
        ok('odštevanje se prikaže', await pg.is_visible('#cam-cd') and await pg.evaluate("CAM.shots.length") == 3)
        await pg.click('#cam-shot'); await pg.wait_for_timeout(200)
        ok('drug dotik prekliče odštevanje', not await pg.is_visible('#cam-cd') and await pg.evaluate("CAM.shots.length") == 3)
        await pg.click('#cam-shot'); await pg.wait_for_timeout(3500)
        ok('po 3 s se slika sama (4 strani)', await pg.evaluate("CAM.shots.length") == 4, await pg.evaluate("CAM.shots.length"))
        await pg.click('#cam-tm'); await pg.click('#cam-tm'); ok('časovnik se vrne na izklopljeno', await pg.inner_text('#cam-tm-l') == '')
        # pregled in brisanje
        await pg.click('#cam-last'); ok('pregled odprt, 4 / 4', await pg.is_visible('#cam-rev') and await pg.inner_text('#cam-rn') == '4 / 4')
        await pg.click('#cam-rl'); ok('prejšnja stran 3 / 4', await pg.inner_text('#cam-rn') == '3 / 4')
        await pg.click('#cam-rdel'); await pg.wait_for_timeout(100)
        ok('izbrisana stran: ostanejo 3', await pg.evaluate("CAM.shots.length") == 3 and await pg.inner_text('#cam-badge') == '3' and await pg.is_visible('#cam-rev'))
        await pg.click('#cam-rx'); ok('pregled se zapre', not await pg.is_visible('#cam-rev') and await pg.is_visible('#cam'))
        # nazaj: vpraša, ali zavreči
        await pg.evaluate("camBack()"); await pg.wait_for_timeout(200)
        ok('nazaj s posnetimi stranmi: vprašanje nad kamero', await pg.is_visible('#ov') and 'Zavržem' in await pg.inner_text('#dlg') and await pg.evaluate("(() => { const o = document.getElementById('ov'), c = document.getElementById('cam'); return +getComputedStyle(o).zIndex > +getComputedStyle(c).zIndex; })()"))
        await pg.click('#dlg .dbtns button:first-child'); await pg.wait_for_timeout(150)
        ok('Prekliči: kamera ostane odprta s stranmi', await pg.is_visible('#cam') and await pg.evaluate("CAM.shots.length") == 3)
        # Končano pošlje strani
        await pg.click('#cam-done'); await pg.wait_for_timeout(300)
        got = await pg.evaluate("window.__got ? window.__got.map(b => b.type + ':' + (b.size > 1000)) : null")
        ok('Končano: kamera zaprta, 3 JPEG strani poslane naprej', not await pg.is_visible('#cam') and got == ['image/jpeg:true'] * 3, got)
        # zavrži
        await pg.evaluate("window.__got = null; camOpen(f => { window.__got = f; })"); await pg.wait_for_function("document.getElementById('cam-v').videoWidth > 0"); await pg.click('#cam-shot'); await pg.wait_for_timeout(250)
        await pg.evaluate("camBack()"); await pg.wait_for_timeout(150); await pg.click('#dlg .dbtns button:last-child'); await pg.wait_for_timeout(200)
        ok('Zavrži: kamera zaprta, nič poslano', not await pg.is_visible('#cam') and await pg.evaluate("window.__got") is None)
        await pg.evaluate("camOpen(() => {})"); await pg.wait_for_function("document.getElementById('cam-v').videoWidth > 0"); await pg.evaluate("camBack()"); await pg.wait_for_timeout(100)
        ok('nazaj brez strani zapre brez vprašanja', not await pg.is_visible('#cam') and not await pg.is_visible('#ov'))
        # --- digitalna povečava (naprava brez strojne povečave) in obrez
        await pg.evaluate("window.__hw = false; window.__ndev = 1; window.__got = null; camOpen(f => { window.__got = f; })"); await pg.wait_for_function("document.getElementById('cam-v').videoWidth > 0"); await pg.wait_for_timeout(150)
        lv = await pg.eval_on_selector_all('#cam-zoom button', 'els=>els.map(e=>e.textContent)')
        ok('digitalno: gumbi 1× 2× 3× 4×', lv == ['1×', '2×', '3×', '4×'], lv)
        ok('digitalno: bliskavice in svetlosti ni', not await pg.is_visible('#cam-fl') and not await pg.is_visible('#cam-ex'))
        ok('ena kamera: brez gumba za obračanje', await pg.evaluate("getComputedStyle(document.getElementById('cam-flip')).visibility") == 'hidden')
        await pg.click('#cam-zoom button:nth-child(2)'); await pg.wait_for_timeout(100)
        ok('digitalno 2×: video povečan', 'scale(2)' in await pg.evaluate("document.getElementById('cam-v').style.transform"))
        await pg.click('#cam-shot'); await pg.wait_for_timeout(300); await pg.click('#cam-done'); await pg.wait_for_timeout(300)
        dims = await pg.evaluate("window.__got ? createImageBitmap(window.__got[0]).then(b => [b.width, b.height]) : null")
        ok('slika je obrezana na sredino (640×480 iz 1280×960)', dims == [640, 480], dims)
        # kolesce na računalniku
        await pg.evaluate("camOpen(() => {})"); await pg.wait_for_function("document.getElementById('cam-v').videoWidth > 0")
        await pg.evaluate("document.getElementById('cam-frame').dispatchEvent(new WheelEvent('wheel', { deltaY: -100, bubbles: true, cancelable: true }))")
        ok('kolesce poveča', (await pg.evaluate("CAM.z")) > 1.05, await pg.evaluate("CAM.z"))
        await pg.keyboard.press('Space'); await pg.wait_for_timeout(250)
        ok('preslednica slika', await pg.evaluate("CAM.shots.length") == 1)
        await pg.evaluate("camClose()")
        ok('zaslon se ne drži prižgan po zaprtju (keepOn)', await pg.evaluate("!KEEP.has('cam')"))
        ok('brez napak v strani', not errs, errs[:3])
        await pg.screenshot(path=os.path.join(os.path.dirname(__file__), 'vp', 'cam_last.png')) if os.path.isdir(os.path.join(os.path.dirname(__file__), 'vp')) else None
        await b.close()
    print('RESULT', sum(res), '/', len(res))
asyncio.run(main())
