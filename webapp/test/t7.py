# Predogled: posnetki zaslona z realističnimi podatki (telefon + računalnik)
import asyncio, json
from playwright.async_api import async_playwright
URL = 'file:///home/claude/snemalnik/webapp/snemalnik.html'
MD = "# Fotosinteza\n\n## Osnove\n\nRastline pretvarjajo **svetlobo** v kemijsko energijo. Proces poteka v kloroplastih.\n\n- klorofil absorbira svetlobo\n- iz CO₂ in vode nastaja glukoza\n- kot stranski produkt se sprošča kisik\n\n## Faze\n\n| Faza | Kje poteka |\n|---|---|\n| Svetlobna | tilakoidne membrane |\n| Calvinov cikel | stroma |\n\n> Povzetek: svetloba + CO₂ + voda → glukoza + kisik.\n"
async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch(executable_path='/usr/bin/google-chrome', headless=True, args=['--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream', '--use-file-for-fake-audio-capture=/tmp/fake.wav', '--autoplay-policy=no-user-gesture-required', '--no-sandbox'])
        ctx = await b.new_context(viewport={'width': 412, 'height': 915}, device_scale_factor=2, is_mobile=True, has_touch=True)
        await ctx.grant_permissions(['microphone'])
        pg = await ctx.new_page()
        async def gem(route):
            if 'generativelanguage' in route.request.url:
                ans = "## Fotosinteza v kratkem\n\nRastline s pomočjo **klorofila** ujamejo svetlobo in iz ogljikovega dioksida ter vode naredijo glukozo.\n\n- **Svetlobna faza**: v tilakoidah nastaneta ATP in NADPH, sprosti se kisik\n- **Calvinov cikel**: v stromi se CO₂ veže v glukozo\n\n> Za izpit si zapomni: svetloba + CO₂ + voda → glukoza + kisik."
                return await route.fulfill(status=200, content_type='application/json', body=json.dumps({"candidates":[{"content":{"parts":[{"text":ans}]},"finishReason":"STOP"}]}))
            await route.continue_()
        await pg.route('**/*', gem)
        await pg.goto(URL); await pg.wait_for_timeout(400)
        names = ['Biologija – fotosinteza', 'Zgodovina – prva svetovna vojna', 'Anatomija – srce in ožilje', 'Posnetek 004']
        for i, n in enumerate(names):
            await pg.click('#list-rec'); await pg.wait_for_timeout(150); await pg.click('#rec-main'); await pg.wait_for_timeout(2600 if i == 0 else 1200)
            await pg.click('#rec-main'); await pg.click('#rec-right'); await pg.wait_for_timeout(250)
            await pg.fill('#dlg input.txt', n) if await pg.locator('#dlg input.txt').count() else None
            await pg.click('#dlg .dbtns button:last-child'); await pg.wait_for_timeout(300)
            await pg.evaluate("go('#list', true)"); await pg.wait_for_timeout(200)
        await pg.evaluate("S.subjects=['Biologija','Zgodovina','Anatomija']; saveS()")
        await pg.evaluate("""async (md) => { const all = await DB.all(); const sub = ['Biologija','Zgodovina','Anatomija','']; all.sort((a,b)=>a.created-b.created).forEach(()=>0);
          for (const m of all) { if (/Biolog/.test(m.name)) m.subject='Biologija'; else if (/Zgod/.test(m.name)) m.subject='Zgodovina'; else if (/Anat/.test(m.name)) m.subject='Anatomija'; m.tr = m.subject ? 'x' : ''; m.bookmarks = m.bookmarks||[]; await DB.put(m); }
          const n = newNote({title:'Fotosinteza', subject:'Biologija', md, transcript:'prepis ...', cards:[{q:'Kje poteka Calvinov cikel?', a:'V stromi kloroplasta.'},{q:'Kaj absorbira svetlobo?', a:'Klorofil.'}]}); await DB.putNote(n); window.__nid=n.id;
          await DB.putNote(newNote({title:'Zgodovina: vzroki za 1. svetovno vojno', subject:'Zgodovina', md:'# Vzroki za 1. svetovno vojno\\n\\nZavezništva, militarizem, imperializem in nacionalizem.'}));
          await DB.putNote(newNote({title:'Anatomija: srce', subject:'Anatomija', md:'# Srce\\n\\nŠtiri votline: dva preddvora in dva prekata.'})); }""", MD)
        nid = await pg.evaluate('__nid'); rid = await pg.evaluate("DB.all().then(a=>a.find(x=>/Biolog/.test(x.name)).id)")
        sh = lambda n: pg.screenshot(path=f'test/vp/prev_{n}.png')
        await pg.evaluate("go('#list', true)"); await pg.wait_for_timeout(400); await sh('1_posnetki')
        await pg.evaluate("go('#rec', true)"); await pg.wait_for_timeout(300); await pg.click('#rec-main'); await pg.wait_for_timeout(2800); await sh('2_snemanje')
        await pg.click('#rec-main'); await pg.evaluate("recReset(); go('#list', true)"); await pg.wait_for_timeout(300)
        await pg.evaluate(f"go('#play/{rid}', true)"); await pg.wait_for_timeout(500); await sh('3_predvajanje')
        await pg.evaluate("go('#notes', true)"); await pg.wait_for_timeout(400); await sh('4_zapiski')
        await pg.evaluate(f"go('#note/{nid}', true)"); await pg.wait_for_timeout(500); await sh('5_zapisek')
        await pg.evaluate("S.gkey='AIzaSyDEMO000000000000000000000000000'"); await pg.click('#nt-ai'); await pg.wait_for_timeout(250); await sh('6_ai_meni'); await pg.keyboard.press('Escape'); await pg.evaluate('hideMenu()')
        await pg.evaluate(f"go('#cards/{nid}', true)"); await pg.wait_for_timeout(400); await pg.click('#cd-card'); await pg.wait_for_timeout(200); await sh('7_kartice')
        await pg.evaluate("S.gkey='AIzaSyDEMO000000000000000000000000000'; saveS(); A.src={k:'note',id:window.__nid}; go('#ai', true)"); await pg.wait_for_timeout(500); await sh('6a_ai_hub')
        await pg.fill('#ai-ta', 'Razloži mi fotosintezo za izpit'); await pg.click('#ai-send'); await pg.wait_for_timeout(1500); await sh('6b_ai_pogovor')
        await pg.evaluate("go('#notes', true)")
        # računalnik
        await pg.set_viewport_size({'width': 1440, 'height': 860}); await pg.wait_for_timeout(300)
        await pg.evaluate(f"go('#note/{nid}', true)"); await pg.wait_for_timeout(500)
        await pg.screenshot(path='test/vp/prev_8_racunalnik_zapisek.png')
        await pg.evaluate("go('#list', true)"); await pg.wait_for_timeout(200)
        await pg.evaluate(f"go('#play/{rid}', true)"); await pg.wait_for_timeout(500)
        await pg.screenshot(path='test/vp/prev_9_racunalnik_posnetek.png')
        await pg.evaluate("go('#list', true)"); await pg.wait_for_timeout(300)
        await pg.screenshot(path='test/vp/prev_10_racunalnik_zacetek.png')
        await pg.evaluate("go('#ai', true)"); await pg.wait_for_timeout(500); await pg.screenshot(path='test/vp/prev_11_racunalnik_ai.png')
        await b.close()
asyncio.run(main())
