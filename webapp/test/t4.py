import asyncio, json, re, os, sys
from playwright.async_api import async_playwright
URL = 'file:///home/claude/snemalnik/webapp/snemalnik.html'
logs = []
calls = []
NOTES_MD = "# Fotosinteza\n\n## Povzetek\nRastline pretvarjajo svetlobo v **kemijsko energijo**.\n\n## Potek\n- Svetlobna faza\n  - poteka v tilakoidah\n- Calvinov cikel\n\n1. Prva stopnja\n2. Druga stopnja\n\n> Pomembno: potrebna je svetloba.\n\n| Pojem | Razlaga |\n|---|---|\n| Klorofil | Zeleni pigment |\n| ATP | Energijska valuta |\n\n## Ključni pojmi\n- **Kloroplast** – organel, kjer poteka fotosinteza\n"
CARDS = [{"q": "Kje poteka fotosinteza?", "a": "V kloroplastih."}, {"q": "Kaj je klorofil?", "a": "Zeleni pigment."}, {"q": "Kaj je ATP?", "a": "Energijska valuta celice."}]

def gem_text(t):
    return {"candidates": [{"content": {"parts": [{"text": t}]}, "finishReason": "STOP"}]}

async def handler(route, request):
    url = request.url
    if 'generativelanguage' in url:
        body = json.loads(request.post_data or '{}')
        parts = body['contents'][0]['parts']
        kinds = [('audio' if 'audio' in p.get('inlineData', {}).get('mimeType', '') else 'image') for p in parts if 'inlineData' in p]
        txt = ' '.join(p.get('text', '') for p in parts)
        calls.append({'url': url.split('?')[0], 'kinds': kinds, 'json': body['generationConfig'].get('responseMimeType'), 'sys': bool(body.get('systemInstruction')), 'txt': txt[:60]})
        key = re.search(r'key=([^&]+)', url).group(1)
        if key == 'BADKEY':
            return await route.fulfill(status=400, content_type='application/json', body=json.dumps({"error": {"code": 400, "message": "API key not valid. Please pass a valid API key.", "status": "INVALID_ARGUMENT"}}))
        if 'audio' in kinds:
            return await route.fulfill(status=200, content_type='application/json', body=json.dumps(gem_text("Danes se bomo učili o fotosintezi.\n\nRastline pretvarjajo svetlobo v energijo.")))
        if body['generationConfig'].get('responseMimeType') == 'application/json':
            return await route.fulfill(status=200, content_type='application/json', body=json.dumps(gem_text("```json\n" + json.dumps(CARDS) + "\n```")))
        if 'Vprašanje:' in txt:
            return await route.fulfill(status=200, content_type='application/json', body=json.dumps(gem_text("Fotosinteza je proces, pri katerem rastline iz svetlobe naredijo energijo.")))
        if 'V redu' in txt:
            return await route.fulfill(status=200, content_type='application/json', body=json.dumps(gem_text("V redu")))
        if 'povzetek' in txt.lower() and 'alinejah' in txt:
            return await route.fulfill(status=200, content_type='application/json', body=json.dumps(gem_text("- Prva poved.\n- Druga poved.")))
        return await route.fulfill(status=200, content_type='application/json', body=json.dumps(gem_text(NOTES_MD)))
    if 'anthropic' in url:
        calls.append({'url': url, 'claude': True, 'hdr': {k: v for k, v in request.headers.items() if k in ('x-api-key', 'anthropic-version', 'anthropic-dangerous-direct-browser-access')}})
        return await route.fulfill(status=200, content_type='application/json', body=json.dumps({"content": [{"type": "text", "text": "# Claude zapisek\n\nVsebina."}]}))
    await route.continue_()

async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch(executable_path='/usr/bin/google-chrome', headless=True, args=['--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream', '--use-file-for-fake-audio-capture=/tmp/fake.wav', '--autoplay-policy=no-user-gesture-required', '--no-sandbox'])
        ctx = await b.new_context(viewport={'width': 412, 'height': 915}, device_scale_factor=2, is_mobile=True, has_touch=True, accept_downloads=True)
        await ctx.grant_permissions(['microphone', 'camera'])
        pg = await ctx.new_page()
        pg.on('console', lambda m: logs.append(f'[{m.type}] {m.text}')); pg.on('pageerror', lambda e: logs.append(f'[PAGEERROR] {e}'))
        await pg.route('**/*', handler)
        await pg.goto(URL); await pg.wait_for_timeout(500)
        shot = lambda n: pg.screenshot(path=f'test/{n}.png')
        ok = lambda name, cond: print(('PASS ' if cond else 'FAIL ') + name)

        # 1. zavihki
        ok('tabs visible on list', await pg.evaluate("!document.getElementById('tabs').hidden"))
        await pg.click('#tabs button[data-tab=notes]'); await pg.wait_for_timeout(300)
        ok('notes screen', await pg.evaluate("cur==='notes'"))
        await shot('40_notes_empty')

        # 2. nastavitve + napačen ključ
        await pg.click('#notes-more'); await pg.click('#menu button:nth-child(1)'); await pg.wait_for_timeout(200)
        await shot('41_settings')
        await pg.click('#dlg .lrow:nth-child(2)'); await pg.wait_for_timeout(200)
        await pg.fill('#ai-g', 'BADKEY'); await pg.click('#ai-test'); await pg.wait_for_timeout(600)
        res = await pg.inner_text('#ai-res'); print('bad key test ->', res)
        ok('bad key message', 'ni veljaven' in res)
        await pg.fill('#ai-g', 'GOODKEY'); await pg.click('#ai-test'); await pg.wait_for_timeout(800)
        res = await pg.inner_text('#ai-res'); print('good key test ->', res.replace('\n', ' | '))
        ok('gemini test ok', 'Gemini: deluje' in res)
        await shot('42_ai_settings')
        await pg.click('#dlg .dbtns button:last-child'); await pg.wait_for_timeout(200)  # Shrani
        ok('key saved', await pg.evaluate("S.gkey==='GOODKEY'"))
        ok('no claude left', not await pg.evaluate("document.body.innerHTML.toLowerCase().includes('claude') || typeof claudeCall!=='undefined'"))

        # 3. predmet + prazen zapisek + urejanje
        await pg.click('#notes-add'); await pg.wait_for_timeout(150); await shot('43_add_menu')
        await pg.click('#menu button:nth-child(1)'); await pg.wait_for_timeout(400)
        ok('new note opens in edit mode', await pg.evaluate("cur==='note' && N.edit"))
        await pg.fill('#nt-ta', '# Moj naslov\n\nPrvi odstavek z **debelo**.\n- a\n- b')
        await pg.click('#nt-tools button[data-k=h2]'); await pg.wait_for_timeout(100)
        await pg.click('#nt-edit'); await pg.wait_for_timeout(300)
        html = await pg.inner_html('#nt-body'); ok('md rendered', '<h1>Moj naslov</h1>' in html and '<strong>debelo</strong>' in html and 'class="li"' in html)
        await shot('44_note_manual')
        await pg.click('#nt-title'); await pg.fill('#dlg input.txt', 'Moj prvi zapisek'); await pg.click('#dlg .dbtns button:last-child'); await pg.wait_for_timeout(200)
        await pg.click('#nt-more'); await pg.click('#menu button:nth-child(1)'); await pg.wait_for_timeout(150)  # Predmet
        await pg.click('#dlg .lrow:last-of-type'); await pg.wait_for_timeout(150)  # + Nov predmet
        await pg.fill('#dlg input.txt', 'Biologija'); await pg.click('#dlg .dbtns button:last-child'); await pg.wait_for_timeout(300)
        ok('subject set', await pg.evaluate("N.note.subject==='Biologija' && S.subjects.includes('Biologija')"))
        await pg.go_back(); await pg.wait_for_timeout(400)
        ok('back to notes with chip', await pg.evaluate("cur==='notes'") and await pg.locator('#notes-chips .chip').count() == 2)
        await shot('45_notes_list_chips')

        # 4. posnetek -> zapiski (govor)
        await pg.click('#tabs button[data-tab=list]'); await pg.wait_for_timeout(200)
        await pg.click('#list-rec'); await pg.wait_for_timeout(200)
        await pg.click('#rec-main'); await pg.wait_for_timeout(2500)
        await pg.click('#rec-right'); await pg.wait_for_timeout(250); await pg.click('#dlg .dbtns button:last-child'); await pg.wait_for_timeout(500)
        ok('recording saved', await pg.locator('#list .item').count() == 1)
        await pg.click('#list .item .info'); await pg.wait_for_timeout(500)
        await pg.click('#pl-more'); await pg.wait_for_timeout(100); await shot('46_player_menu')
        await pg.click('#menu button:nth-child(2)'); await pg.wait_for_timeout(300)  # Naredi zapiske (AI)
        await shot('47_style_dlg')
        await pg.click('#dlg .dbtns button:last-child'); await pg.wait_for_timeout(2500)
        ok('note from recording', await pg.evaluate("cur==='note' && !!N.note.transcript && N.note.md.includes('Fotosinteza')"))
        ok('audio call had wav', any('audio' in c.get('kinds', []) for c in calls))
        ok('notes call used system prompt', any(c.get('sys') for c in calls if not c.get('kinds')))
        ok('transcript cached on recording', await pg.evaluate("DB.all().then(a=>!!a[0].tr)"))
        await shot('48_note_ai')
        # Prepis zavihek
        await pg.click('#nt-seg button:nth-child(2)'); await pg.wait_for_timeout(200); await shot('49_transcript')
        await pg.click('#nt-seg button:nth-child(1)'); await pg.wait_for_timeout(200)

        # 5. kartice
        await pg.click('#nt-ai'); await pg.wait_for_timeout(150); await shot('50_ai_menu')
        items = await pg.eval_on_selector_all('#menu button', 'els=>els.map(e=>e.textContent)'); print('ai menu:', items)
        await pg.click('#menu button:nth-child(2)'); await pg.wait_for_timeout(1500)  # Kartice
        ok('cards generated', await pg.evaluate("N.note.cards.length===3 && N.view==='cards'"))
        await shot('51_cards_list')
        await pg.click('#cl-study'); await pg.wait_for_timeout(400)
        ok('study screen', await pg.evaluate("cur==='cards' && C.q.length===3"))
        await shot('52_card_front'); await pg.click('#cd-card'); await pg.wait_for_timeout(150); await shot('53_card_back')
        await pg.click('#cd-no'); await pg.click('#cd-yes'); await pg.click('#cd-yes'); await pg.click('#cd-yes'); await pg.wait_for_timeout(200)
        ok('all known -> done', await pg.evaluate("C.q.length===0 && !document.getElementById('cd-again').hidden"))
        await shot('54_card_done')
        await pg.go_back(); await pg.wait_for_timeout(400)

        # 6. povzetek + razveljavi
        await pg.click('#nt-seg button:nth-child(1)'); await pg.wait_for_timeout(200)
        before = await pg.evaluate('N.note.md')
        await pg.click('#nt-ai'); await pg.click('#menu button:nth-child(4)'); await pg.wait_for_timeout(1500)  # Dodaj povzetek
        after = await pg.evaluate('N.note.md'); ok('summary inserted', 'Prva poved' in after and after != before)
        await pg.click('#nt-ai'); items = await pg.eval_on_selector_all('#menu button', 'els=>els.map(e=>e.textContent)'); ok('undo item present', any('Razveljavi' in t for t in items))
        await pg.click('#menu button:last-child'); await pg.wait_for_timeout(200)
        ok('undo works', await pg.evaluate('N.note.md') == before)
        # vprašaj o zapisku
        await pg.click('#nt-ai'); await pg.click('#menu button:nth-child(3)'); await pg.wait_for_timeout(250)
        ok('ask menu item', 'Vprašaj' in await pg.inner_text('#dlg h2'))
        await pg.fill('#dlg textarea', 'Kaj je fotosinteza?'); await pg.click('#dlg .dbtns button:last-child'); await pg.wait_for_timeout(1500)
        ok('ask answer shown', 'Fotosinteza je proces' in await pg.inner_text('#dlg'))
        await shot('55a_ask_answer')
        await pg.click('#dlg .dbtns button:last-child'); await pg.wait_for_timeout(300)
        ok('answer appended', 'Kaj je fotosinteza?' in await pg.evaluate('N.note.md'))
        await pg.click('#nt-ai'); await pg.click('#menu button:last-child'); await pg.wait_for_timeout(200)
        ok('ask undone', await pg.evaluate('N.note.md') == before)

        # 7. Word izvoz
        await pg.click('#nt-word'); await pg.wait_for_timeout(200); await shot('55_word_dlg')
        await pg.check('#wd-c'); await pg.check('#wd-t')
        async with pg.expect_download() as dl:
            await pg.click('#dlg .dbtns button:last-child')
        d = await dl.value; path = '/tmp/out.docx'; await d.save_as(path); print('docx name:', d.suggested_filename, os.path.getsize(path))

        # 8. fotografije iz galerije
        await pg.evaluate("go('#notes', true)"); await pg.wait_for_timeout(400)
        await pg.click('#notes-add'); await pg.wait_for_timeout(150)
        async with pg.expect_file_chooser() as fc:
            await pg.click('#menu button:nth-child(4)')
        f = await fc.value; await f.set_files('/tmp/page1.jpg'); await pg.wait_for_timeout(500)
        await shot('56_style_dlg_img')
        n0 = len(calls)
        await pg.click('#dlg .dbtns button:last-child'); await pg.wait_for_timeout(2000)
        ok('note from photo', await pg.evaluate("cur==='note' && N.note.imgs.length===1 && N.note.md.includes('Fotosinteza')"))
        ok('image sent as inlineData', any('image' in c.get('kinds', []) for c in calls[n0:]))
        await pg.click('#nt-seg button:last-child'); await pg.wait_for_timeout(300); await shot('57_note_images')
        await pg.go_back(); await pg.wait_for_timeout(400)

        # 9. kamera
        await pg.click('#notes-add'); await pg.wait_for_timeout(150); await pg.click('#menu button:nth-child(3)'); await pg.wait_for_timeout(1200)
        ok('camera overlay open', await pg.evaluate("!document.getElementById('cam').hidden && document.getElementById('cam-v').videoWidth>0"))
        await pg.click('#cam-shot'); await pg.wait_for_timeout(300); await pg.click('#cam-shot'); await pg.wait_for_timeout(300)
        ok('2 shots', await pg.evaluate('CAM.shots.length') == 2); await shot('58_camera')
        await pg.click('#cam-done'); await pg.wait_for_timeout(400)
        ok('camera closed -> style dlg', await pg.evaluate("document.getElementById('cam').hidden && !document.getElementById('ov').hidden"))
        await pg.click('#dlg .dbtns button:first-child'); await pg.wait_for_timeout(200)  # Prekliči

        # 10. iskanje + chipi
        await pg.click('#notes-search'); await pg.fill('#notes-q', 'fotosint'); await pg.wait_for_timeout(300)
        cnt = await pg.locator('#notes-list .nitem').count(); ok('search finds notes', cnt >= 1); print('search count', cnt)
        await pg.fill('#notes-q', 'zzzz'); await pg.wait_for_timeout(200); ok('search none', await pg.locator('#notes-list .nitem').count() == 0)
        await pg.click('#notes-search'); await pg.wait_for_timeout(200)
        await pg.click('#notes-chips .chip:nth-child(2)'); await pg.wait_for_timeout(200)
        ok('subject filter', await pg.locator('#notes-list .nitem').count() == 1)
        await shot('59_filter')
        await pg.click('#notes-chips .chip:nth-child(1)'); await pg.wait_for_timeout(200)

        # 11. varnostna kopija izvoz + uvoz
        await pg.click('#notes-more'); await pg.click('#menu button:nth-child(2)'); await pg.wait_for_timeout(200)
        async with pg.expect_download() as dl2:
            await pg.click('#dlg .lrow:nth-child(1)')
        d2 = await dl2.value; await d2.save_as('/tmp/backup.json'); j = json.load(open('/tmp/backup.json')); print('backup notes:', len(j['notes']), j['subjects'])
        ok('backup has notes', len(j['notes']) >= 3 and j['app'] == 'snemalnik')
        await pg.evaluate("DB.notes().then(a=>Promise.all(a.map(n=>DB.delNote(n.id)))).then(()=>renderNotes())"); await pg.wait_for_timeout(300)
        await pg.click('#notes-more'); await pg.click('#menu button:nth-child(2)'); await pg.wait_for_timeout(200)
        async with pg.expect_file_chooser() as fc2:
            await pg.click('#dlg .lrow:nth-child(2)')
        await (await fc2.value).set_files('/tmp/backup.json'); await pg.wait_for_timeout(700)
        ok('restore', await pg.locator('#notes-list .nitem').count() == len(j['notes']))

        # 12. uvoz zvoka
        await pg.click('#tabs button[data-tab=list]'); await pg.wait_for_timeout(200)
        await pg.click('#list-more'); items = await pg.eval_on_selector_all('#menu button', 'els=>els.map(e=>e.textContent)'); print('list menu', items)
        idx = [i for i, t in enumerate(items) if 'Uvozi' in t][0] + 1
        async with pg.expect_file_chooser() as fc3:
            await pg.click(f'#menu button:nth-child({idx})')
        await (await fc3.value).set_files('/tmp/fake.wav'); await pg.wait_for_timeout(3000)
        ok('audio imported', await pg.locator('#list .item').count() == 2)
        await shot('60_list_after_import')

        # 13. mikrofon izbira
        await pg.click('#list-more'); await pg.click('#menu button:last-child'); await pg.wait_for_timeout(200)
        await pg.click('#dlg .lrow:nth-child(1)'); await pg.wait_for_timeout(300); await shot('61_rec_settings')
        await pg.click('#st-mic'); await pg.wait_for_timeout(800); await shot('62_mic_list')
        labels = await pg.eval_on_selector_all('#dlg .lrow', 'els=>els.map(e=>e.textContent)'); print('mics:', labels)
        ok('mic list has devices', len(labels) >= 2)
        await pg.click('#dlg .lrow:nth-child(2)'); await pg.wait_for_timeout(300)
        ok('mic id stored', await pg.evaluate('!!S.micId'))
        await pg.click('#dlg .dbtns button:last-child'); await pg.wait_for_timeout(200)
        # snemanje z izbranim mikrofonom
        await pg.click('#list-rec'); await pg.wait_for_timeout(200); await pg.click('#rec-main'); await pg.wait_for_timeout(1200)
        ok('records with chosen mic', await pg.evaluate("R.state==='rec' && R.pcm.dur>0.5"))
        await pg.click('#rec-main'); await pg.wait_for_timeout(200)
        await pg.click('#rec-back'); await pg.wait_for_timeout(300); await pg.click('#dlg .dbtns button:nth-child(2)'); await pg.wait_for_timeout(300)  # Zavrži
        # izmišljen izbran mikrofon, ki ne obstaja -> pade nazaj na privzetega
        await pg.evaluate("S.micId='does-not-exist'; saveS()")
        await pg.click('#list-rec'); await pg.wait_for_timeout(200); await pg.click('#rec-main'); await pg.wait_for_timeout(1200)
        ok('falls back when mic missing', await pg.evaluate("R.state==='rec'"))
        await pg.click('#rec-main'); await pg.click('#rec-back'); await pg.wait_for_timeout(300); await pg.click('#dlg .dbtns button:nth-child(2)'); await pg.wait_for_timeout(300)

        print('--- klici AI:', len(calls))
        for c in calls: print(c)
        errs = [l for l in logs if 'PAGEERROR' in l or '[error]' in l]
        print('--- napake v konzoli:', errs[:10])
        await b.close()
asyncio.run(main())
