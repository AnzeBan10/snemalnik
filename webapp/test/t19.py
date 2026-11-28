# Dodaj gradivo obstoječemu zapisku: slike, posnetek, besedilo; združi / na konec; razveljavi; varovalka pred skrajšanjem
import asyncio, json, sys, os, re
from playwright.async_api import async_playwright
URL = 'file:///home/claude/snemalnik/webapp/snemalnik.html'
OLD = '# Fotosinteza\n\n## Povzetek\nRastline pretvorijo svetlobo v energijo.\n\n## Faze\n- Svetlobna faza\n- Calvinov cikel\n'
async def main():
    res = []
    ok = lambda n, c, extra='': (res.append(bool(c)), print(('PASS ' if c else 'FAIL ') + n + (' ' + str(extra)[:300] if extra and not c else '')))
    reqs = []; mode = {'v': 'ok'}
    async def gh(route):
        r = route.request
        if r.method == 'GET': return await route.fulfill(status=404, content_type='application/json', body='{}')
        body = json.loads(r.post_data or '{}'); parts = body['contents'][0]['parts']; txt = ' '.join(p.get('text', '') for p in parts)
        reqs.append({'txt': txt, 'imgs': sum(1 for p in parts if 'inlineData' in p and 'image' in p['inlineData']['mimeType']), 'audio': sum(1 for p in parts if 'inlineData' in p and 'audio' in p['inlineData']['mimeType'])})
        if 'OBSTOJEČI ZAPISKI ===' in txt:
            old = txt.split('=== OBSTOJEČI ZAPISKI ===\n')[1].split('\n\n=== NOVO GRADIVO')[0]
            out = 'Pretiha vsebina.' if mode['v'] == 'short' else old + '\n\n## Nov razdelek\nTo je dodano iz novega gradiva.\n'
            if mode['v'] == 'short': out = '# X'
        else: out = '# Naslov novega dela\n\n## Klorofil\nZeleni pigment v kloroplastih.\n'
        return await route.fulfill(status=200, content_type='application/json', body=json.dumps({'candidates': [{'content': {'parts': [{'text': out}]}, 'finishReason': 'STOP'}]}))
    async with async_playwright() as p:
        b = await p.chromium.launch(executable_path='/usr/bin/google-chrome', headless=True, args=['--no-sandbox'])
        ctx = await b.new_context(viewport={'width': 412, 'height': 915}); await ctx.route('**/generativelanguage.googleapis.com/**', gh)
        pg = await ctx.new_page(); errs = []; pg.on('pageerror', lambda e: errs.append(str(e)))
        await pg.goto(URL); await pg.wait_for_timeout(500)
        await pg.evaluate("S.gkey='AIzaTESTTESTTESTTESTTESTTEST'; S.narrAuto=false; saveS()")
        nid = await pg.evaluate("async md => { const n = newNote({ title: 'Fotosinteza', md, transcript: 'Star prepis.' }); await DB.putNote(n); return n.id; }", OLD)
        await pg.evaluate("id => go('#note/' + id)", nid); await pg.wait_for_selector('#nt-addmat', timeout=5000)
        ok('gumb »Dodaj gradivo« je v zapisku', True)
        await pg.click('#nt-addmat'); await pg.wait_for_timeout(300)
        t = await pg.inner_text('body')
        ok('ponudba: fotografiraj, galerija, posnetek, besedilo', all(x in t for x in ['Fotografiraj strani', 'Fotografije iz galerije', 'Posnetek (govor)', 'Prilepi besedilo']))
        await pg.get_by_role('button', name='Prekliči').first.click()
        await pg.click('#nt-ai'); await pg.wait_for_timeout(300)
        ok('tudi v meniju ✨ AI', 'Dodaj gradivo (slike, posnetek, besedilo)' in await pg.inner_text('#menu'))
        await pg.keyboard.press('Escape'); await pg.evaluate("hideMenu()")
        # 1) besedilo, združi
        await pg.evaluate("addMatText()"); await pg.fill('#am-ta', 'Klorofil je zeleni pigment, ki absorbira svetlobo.'); await pg.get_by_role('button', name='Naprej').click()
        await pg.wait_for_timeout(300); await pg.get_by_role('button', name='Dodaj', exact=True).click()
        await pg.wait_for_function("N.note.md.includes('Nov razdelek')", timeout=15000)
        r = reqs[-1]
        ok('združi: AI dobi stare zapiske in novo besedilo', 'Svetlobna faza' in r['txt'] and 'Klorofil je zeleni pigment' in r['txt'], r['txt'][:200])
        ok('združi: obstoječi zapiski ohranjeni + novo dodano', 'Calvinov cikel' in await pg.evaluate("N.note.md") and 'To je dodano' in await pg.evaluate("N.note.md"))
        ok('združi: stara različica za razveljavitev', await pg.evaluate("N.note.prev") == OLD)
        # razveljavi prek menija AI
        await pg.click('#nt-ai'); await pg.get_by_text('Razveljavi zadnjo AI spremembo').click(); await pg.wait_for_timeout(300)
        ok('razveljavi vrne prejšnje zapiske', await pg.evaluate("N.note.md") == OLD)
        # 2) slike, na konec
        await pg.evaluate("""async () => { const fs = []; for (let i = 0; i < 3; i++) { const c = document.createElement('canvas'); c.width = 600; c.height = 400; const g = c.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, 600, 400); g.fillStyle = '#000'; g.fillRect(20, 20, 300 + i * 50, 10); fs.push(await new Promise(r => c.toBlob(r, 'image/jpeg', 0.9))); } window.__f = fs; }""")
        nimg0 = await pg.evaluate("N.note.imgs.length")
        await pg.evaluate("addMat({ imgs: window.__f }); 0"); await pg.wait_for_timeout(300)
        await pg.select_option('#am-mode', 'append'); await pg.fill('#am-extra', 'iz druge ure'); await pg.get_by_role('button', name='Dodaj', exact=True).click()
        await pg.wait_for_function("N.note.md.includes('Dodano gradivo')", timeout=15000)
        r = reqs[-1]; md = await pg.evaluate("N.note.md")
        ok('na konec: poslane 3 slike, brez starih zapiskov', r['imgs'] == 3 and 'Svetlobna faza' not in r['txt'] and 'iz druge ure' in r['txt'], (r['imgs'], r['txt'][:120]))
        ok('na konec: novi del pod naslovom z datumom, brez dvojnega glavnega naslova', md.startswith(OLD.rstrip()) and re.search(r'## Dodano gradivo \(\d+\. \d+\. \d{4}\)', md) and 'Naslov novega dela' not in md and '## Klorofil' in md, md[-200:])
        ok('na konec: sličice dodane zapisku', await pg.evaluate("N.note.imgs.length") == nimg0 + 3, await pg.evaluate("N.note.imgs.length"))
        # 3) slike, združi (en klic z vsemi slikami)
        await pg.evaluate("addMat({ imgs: window.__f }); 0"); await pg.wait_for_timeout(300); await pg.get_by_role('button', name='Dodaj', exact=True).click()
        await pg.wait_for_function("N.note.md.includes('Nov razdelek')", timeout=15000)
        r = reqs[-1]
        ok('združi slike: stari zapiski + 3 slike v enem klicu', r['imgs'] == 3 and 'Calvinov cikel' in r['txt'], (r['imgs']))
        # 4) posnetek s prepisom
        await pg.evaluate("""async () => { const m = { id: uid(), name: 'Ura 2', created: Date.now(), dur: 60, rate: 16000, tr: 'To je prepis druge ure o ATP in energiji celice.' }; await DB.put(m); window.__rec = m; }""")
        n0 = len(reqs)
        await pg.evaluate("addMat({ rec: window.__rec }); 0"); await pg.wait_for_timeout(300); await pg.get_by_role('button', name='Dodaj', exact=True).click()
        await pg.wait_for_function("N.note.transcript.includes('ATP')", timeout=15000)
        r = reqs[-1]
        ok('posnetek: uporabljen shranjen prepis (brez zvoka)', r['audio'] == 0 and 'ATP' in r['txt'] and len(reqs) == n0 + 1)
        ok('posnetek: prepis dodan v prepis zapiska, star ohranjen', 'Star prepis.' in await pg.evaluate("N.note.transcript"))
        # 5) varovalka: AI preveč skrajša -> zapisek nespremenjen
        mode['v'] = 'short'; before = await pg.evaluate("N.note.md")
        await pg.evaluate("addMatText()"); await pg.fill('#am-ta', 'Še malo besedila za dodajanje.'); await pg.get_by_role('button', name='Naprej').click()
        await pg.wait_for_timeout(300); await pg.get_by_role('button', name='Dodaj', exact=True).click(); await pg.wait_for_timeout(2500)
        ok('preveč skrajšano: zapisek ni spremenjen', await pg.evaluate("N.note.md") == before)
        ok('preveč skrajšano: uporabnik dobi pojasnilo', 'preveč skrajšal' in await pg.inner_text('body'))
        await pg.get_by_role('button', name='V redu').click() if await pg.get_by_role('button', name='V redu').count() else None
        mode['v'] = 'ok'
        # 6) prekliči: brez zahtev
        n0 = len(reqs); await pg.evaluate("addMatText()"); await pg.fill('#am-ta', 'Nekaj besedila za preklic.'); await pg.get_by_role('button', name='Naprej').click()
        await pg.wait_for_timeout(300); await pg.get_by_role('button', name='Prekliči').first.click(); await pg.wait_for_timeout(300)
        ok('preklic v pogovornem oknu: ni zahtev', len(reqs) == n0)
        # 7) prazen zapisek: gradivo ustvari zapiske
        nid2 = await pg.evaluate("async () => { const n = newNote({ title: 'Nov zapisek' }); await DB.putNote(n); return n.id; }")
        await pg.evaluate("id => go('#note/' + id)", nid2); await pg.wait_for_timeout(400)
        await pg.evaluate("addMatText()"); await pg.fill('#am-ta', 'Besedilo za prazen zapisek, dovolj dolgo.'); await pg.get_by_role('button', name='Naprej').click()
        await pg.wait_for_timeout(300); await pg.get_by_role('button', name='Dodaj', exact=True).click()
        await pg.wait_for_function("N.note.md.includes('Klorofil')", timeout=15000)
        ok('prazen zapisek: iz gradiva nastanejo zapiski', await pg.evaluate("N.note.title") == 'Naslov novega dela', await pg.evaluate("N.note.title"))
        ok('brez napak na strani', not errs, errs)
        await b.close()
    print('RESULT', sum(res), '/', len(res))
asyncio.run(main())
