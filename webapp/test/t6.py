# Odzivnost: več velikosti zaslona, ščitenje pred prelivanjem, široki način, bližnjice
import asyncio, json
from playwright.async_api import async_playwright
URL = 'file:///home/claude/snemalnik/webapp/snemalnik.html'
VPS = [('320x568_small_phone', 320, 568), ('360x740_phone', 360, 740), ('412x915_phone', 412, 915), ('915x412_phone_land', 915, 412),
       ('768x1024_tablet', 768, 1024), ('1280x800_tablet_land', 1280, 800), ('1366x768_laptop', 1366, 768), ('1920x1080_monitor', 1920, 1080), ('2560x1440_big', 2560, 1440)]
MD = "# Fotosinteza\n\n## Osnove\n\nRastline pretvarjajo **svetlobo** v kemijsko energijo.\n\n- klorofil absorbira svetlobo\n- nastaja glukoza\n- sprošča se kisik\n\n| Faza | Kje |\n|---|---|\n| Svetlobna | tilakoide |\n| Calvinov cikel | stroma |\n\n> Povzetek: svetloba + CO2 + voda → glukoza + kisik.\n"
async def main():
    res = []
    ok = lambda n, c, extra='': (res.append(bool(c)), print(('PASS ' if c else 'FAIL ') + n + (' ' + str(extra) if extra and not c else '')))
    async with async_playwright() as p:
        b = await p.chromium.launch(executable_path='/usr/bin/google-chrome', headless=True, args=['--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream', '--use-file-for-fake-audio-capture=/tmp/fake.wav', '--autoplay-policy=no-user-gesture-required', '--no-sandbox'])
        ctx = await b.new_context(viewport={'width': 412, 'height': 915}, device_scale_factor=1, accept_downloads=True)
        await ctx.grant_permissions(['microphone'])
        pg = await ctx.new_page(); errs = []
        pg.on('pageerror', lambda e: errs.append(str(e)))
        await pg.goto(URL); await pg.wait_for_timeout(400)
        # podatki: 2 posnetka (hitro, prek DB) + 2 zapiska
        for i in range(2):
            await pg.click('#list-rec'); await pg.wait_for_timeout(150); await pg.click('#rec-main'); await pg.wait_for_timeout(1800)
            await pg.click('#rec-main'); await pg.click('#rec-right'); await pg.wait_for_timeout(250); await pg.click('#dlg .dbtns button:last-child'); await pg.wait_for_timeout(400)
            await pg.evaluate("go('#list', true)"); await pg.wait_for_timeout(200)
        await pg.evaluate("S.subjects=['Biologija','Zgodovina']; saveS()")
        await pg.evaluate("""async (md) => { const n = newNote({title:'Fotosinteza', subject:'Biologija', md, transcript:'prepis ...', cards:[{q:'Kaj je klorofil?', a:'Zeleno barvilo, ki absorbira svetlobo.'},{q:'Kje poteka Calvinov cikel?', a:'V stromi kloroplasta.'}]}); await DB.putNote(n);
          const m = newNote({title:'Zgodovina: prva svetovna vojna', subject:'Zgodovina', md:'# Prva svetovna vojna\\n\\nLeta 1914 se je začela vojna.'}); await DB.putNote(m); window.__nid = n.id; }""", MD)
        rid = await pg.evaluate("DB.all().then(a=>a[0].id)")
        nid = await pg.evaluate('__nid')
        for name, w, h in VPS:
            await pg.set_viewport_size({'width': w, 'height': h}); await pg.wait_for_timeout(250)
            wide = await pg.evaluate("document.documentElement.classList.contains('wide')")
            exp_wide = w >= 900 and h >= 480
            ok(f'{name}: wide={wide}', wide == exp_wide)
            shots = []
            async def snap(tag):
                f = f'test/vp/{name}__{tag}.png'; await pg.screenshot(path=f); shots.append(f)
                ov = await pg.evaluate("({sw: document.documentElement.scrollWidth, iw: innerWidth, bw: document.body.scrollWidth})")
                ok(f'{name}/{tag}: no horizontal overflow', ov['sw'] <= ov['iw'] + 1 and ov['bw'] <= ov['iw'] + 1, ov)
            async def vis(sel, tag):
                r = await pg.evaluate("s => { const e=document.querySelector(s); if(!e||e.offsetParent===null) return null; const r=e.getBoundingClientRect(); return {l:r.left,t:r.top,r:r.right,b:r.bottom,w:r.width,h:r.height}; }", sel)
                inside = r and r['l'] >= -1 and r['r'] <= w + 1 and r['t'] >= -1
                ok(f'{name}/{tag}: {sel} horizontally inside', bool(inside), r)
                return r
            await pg.evaluate("go('#list', true)"); await pg.wait_for_timeout(350); await snap('1list')
            await vis('#list-rec', 'list')
            await pg.evaluate(f"go('#notes', true)"); await pg.wait_for_timeout(300); await snap('2notes')
            await pg.evaluate(f"go('#rec', true)"); await pg.wait_for_timeout(350); await snap('3rec')
            rr = await vis('#rec-main', 'rec'); 
            if h >= 560 and rr: ok(f'{name}/rec: record button fully visible', rr['b'] <= h + 1, rr)
            await pg.evaluate("go('#list', true)"); await pg.wait_for_timeout(200)
            await pg.evaluate(f"go('#play/{rid}', true)"); await pg.wait_for_timeout(450); await snap('4play')
            pr = await vis('#pl-play', 'play')
            if h >= 560 and pr: ok(f'{name}/play: play button fully visible', pr['b'] <= h + 1, pr)
            await pg.evaluate(f"go('#edit/{rid}', true)"); await pg.wait_for_timeout(450); await snap('5edit')
            await pg.evaluate("go('#list', true)"); await pg.wait_for_timeout(200)
            await pg.evaluate(f"go('#note/{nid}', true)"); await pg.wait_for_timeout(450); await snap('6note')
            await vis('#nt-ai', 'note')
            await pg.evaluate(f"go('#cards/{nid}', true)"); await pg.wait_for_timeout(450); await snap('7cards')
            await pg.evaluate("go('#notes', true)"); await pg.wait_for_timeout(200)
            await pg.evaluate("settingsDlg()"); await pg.wait_for_timeout(250)
            await pg.click('#dlg .lrow:nth-child(1)'); await pg.wait_for_timeout(250); await snap('8settings')
            dl = await pg.evaluate("(()=>{const r=document.getElementById('dlg').getBoundingClientRect();return {l:r.left,r:r.right,t:r.top,b:r.bottom}})()")
            ok(f'{name}/settings dialog inside viewport', dl['l'] >= 0 and dl['r'] <= w + 1 and dl['t'] >= 0 and dl['b'] <= h + 1, dl)
            await pg.keyboard.press('Escape')
            await pg.evaluate("closeDlg(); go('#list', true)"); await pg.wait_for_timeout(200)
        # --- široki način: obnašanje
        await pg.set_viewport_size({'width': 1366, 'height': 768}); await pg.wait_for_timeout(300)
        await pg.evaluate("go('#list', true)"); await pg.wait_for_timeout(300)
        vis = await pg.evaluate("[...document.querySelectorAll('.screen')].filter(s=>s.offsetParent!==null).map(s=>s.id)")
        ok('wide: list + home visible', set(vis) == {'s-list', 's-home'}, vis)
        await pg.click('#list .item >> nth=0'); await pg.wait_for_timeout(500)
        vis = await pg.evaluate("[...document.querySelectorAll('.screen')].filter(s=>s.offsetParent!==null).map(s=>s.id)")
        ok('wide: list + play visible', set(vis) == {'s-list', 's-play'}, vis)
        ok('wide: open item highlighted', await pg.locator('#list .item.open').count() == 1)
        ok('wide: tabs visible', await pg.evaluate("document.getElementById('tabs').offsetParent!==null"))
        await pg.click('#tabs button[data-tab=notes]'); await pg.wait_for_timeout(300)
        vis = await pg.evaluate("[...document.querySelectorAll('.screen')].filter(s=>s.offsetParent!==null).map(s=>s.id)")
        ok('wide: switching tab keeps player', set(vis) == {'s-notes', 's-play'}, vis)
        await pg.click('#notes-list .nitem >> nth=0'); await pg.wait_for_timeout(500)
        vis = await pg.evaluate("[...document.querySelectorAll('.screen')].filter(s=>s.offsetParent!==null).map(s=>s.id)")
        ok('wide: notes + note visible', set(vis) == {'s-notes', 's-note'}, vis)
        ok('wide: open note highlighted', await pg.locator('#notes-list .nitem.open').count() == 1)
        # bližnjice
        await pg.click('#pl-back') if False else None
        await pg.evaluate("go('#list', true)"); await pg.wait_for_timeout(300)
        await pg.keyboard.press('r'); await pg.wait_for_timeout(400)
        ok('shortcut R opens recorder', await pg.evaluate("cur==='rec'"))
        await pg.keyboard.press('Space'); await pg.wait_for_timeout(1500)
        ok('Space starts recording', await pg.evaluate("R.state==='rec'"))
        await pg.keyboard.press('Space'); await pg.wait_for_timeout(300)
        ok('Space pauses', await pg.evaluate("R.state==='pause'"))
        await pg.keyboard.press('ArrowLeft'); await pg.wait_for_timeout(200)
        ok('Left rewinds', await pg.evaluate("R.pos < R.pcm.dur - 0.5"))
        await pg.evaluate("recReset(); go('#list', true)"); await pg.wait_for_timeout(300)
        await pg.evaluate(f"go('#play/{rid}', true)"); await pg.wait_for_timeout(500)
        await pg.keyboard.press('Space'); await pg.wait_for_timeout(600)
        ok('Space plays', await pg.evaluate("!audio.paused"))
        await pg.keyboard.press('Space'); await pg.wait_for_timeout(200)
        ok('Space pauses playback', await pg.evaluate("audio.paused"))
        t0 = await pg.evaluate("audio.currentTime"); await pg.keyboard.press('ArrowRight'); await pg.wait_for_timeout(200)
        ok('Right skips +5s', await pg.evaluate("audio.currentTime") > t0 + 0.9)
        await pg.keyboard.press('Escape'); await pg.wait_for_timeout(300)
        ok('Esc closes player', await pg.evaluate("cur==='list'"))
        await pg.keyboard.press('n'); await pg.wait_for_timeout(500)
        ok('N creates note', await pg.evaluate("cur==='note'"))
        # prilagajanje v živo: iz širokega v ozko med ogledom posnetka
        await pg.evaluate(f"go('#play/{rid}', true)"); await pg.wait_for_timeout(400)
        await pg.set_viewport_size({'width': 400, 'height': 800}); await pg.wait_for_timeout(300)
        vis = await pg.evaluate("[...document.querySelectorAll('.screen')].filter(s=>s.offsetParent!==null).map(s=>s.id)")
        ok('shrink: only player visible', vis == ['s-play'], vis)
        await pg.set_viewport_size({'width': 1400, 'height': 800}); await pg.wait_for_timeout(300)
        vis = await pg.evaluate("[...document.querySelectorAll('.screen')].filter(s=>s.offsetParent!==null).map(s=>s.id)")
        ok('grow: list + player', set(vis) == {'s-list', 's-play'}, vis)
        ok('no page errors', not errs, errs)
        await b.close()
    print('RESULT', sum(res), '/', len(res))
asyncio.run(main())
