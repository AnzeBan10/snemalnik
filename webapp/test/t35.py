# Vloga AI: učitelj (učenci) / asistent (splošni AI za odrasle)
import asyncio, os, json
from playwright.async_api import async_playwright
URL = 'file://' + os.path.abspath(os.path.join(os.path.dirname(__file__), '..', 'snemalnik.html'))
async def main():
    res = []
    ok = lambda n, c, extra='': (res.append(bool(c)), print(('PASS ' if c else 'FAIL ') + n + (' ' + str(extra)[:300] if extra and not c else '')))
    sent = []
    async def gh(route):
        r = route.request
        if r.method == 'GET': return await route.fulfill(status=200, content_type='application/json', body=json.dumps({'models': [{'name': 'models/gemini-3.5-flash', 'supportedGenerationMethods': ['generateContent']}]}))
        try: sent.append(json.loads(r.post_data or '{}'))
        except Exception: sent.append({})
        d = {'candidates': [{'content': {'parts': [{'text': 'Odgovor.'}]}, 'finishReason': 'STOP'}]}
        if 'streamGenerateContent' in r.url: return await route.fulfill(status=200, content_type='text/event-stream', body='data: ' + json.dumps(d) + '\n\n')
        return await route.fulfill(status=200, content_type='application/json', body=json.dumps(d))
    sysof = lambda b: ((b.get('systemInstruction') or {}).get('parts') or [{}])[0].get('text', '')
    async with async_playwright() as p:
        b = await p.chromium.launch(executable_path='/usr/bin/google-chrome', headless=True, args=['--no-sandbox'])
        ctx = await b.new_context(viewport={'width': 390, 'height': 800}); await ctx.route('**/generativelanguage.googleapis.com/**', gh)
        pg = await ctx.new_page(); errs = []; pg.on('pageerror', lambda e: errs.append(str(e)))
        await pg.goto(URL); await pg.wait_for_timeout(1500)
        await pg.evaluate("S.gkey = 'AIzaTESTTESTTESTTESTTESTTEST'; saveS(); go('#ai'); aiNew()"); await pg.wait_for_timeout(500)
        T = lambda s: pg.evaluate("s => $(s).innerText", s)
        ok('default role is teacher', await pg.evaluate("A.role === 'teacher'") and await T('#s-ai h1') == 'AI učitelj')
        ok('switch shows both roles', await pg.evaluate("$$('#ai-role button').map(b => b.dataset.r).join()") == 'teacher,general')
        ok('quiz action visible for teacher', await pg.evaluate("$('#ai-act-quiz').offsetParent !== null"))
        await pg.screenshot(path='vp/role_teacher.png')
        # učitelj: pošlje se učiteljevo navodilo
        await pg.evaluate("aiSend('Pozdravljen')"); await pg.wait_for_function("!A.busy", timeout=8000)
        s1 = sysof(sent[-1]); ok('teacher sends teacher system prompt', 'učitelj' in s1 and 'asistent' not in s1, s1[:120])
        # preklop na asistenta
        await pg.evaluate("aiNew()"); await pg.click('#ai-role [data-r=general]'); await pg.wait_for_timeout(250)
        ok('assistant: role, title, mode chip', await pg.evaluate("A.role === 'general' && A.mode === 'general' && S.airole === 'general'") and await T('#s-ai h1') == 'AI asistent' and 'Splošno' in await T('#ai-modeb'), await T('#ai-modeb'))
        ok('assistant: hero text has no teaching', 'brez šolskega tona' in await T('#ai-hero-p') and 'kviz' not in (await T('#ai-hero-p')).lower())
        ok('assistant: quiz action hidden', await pg.evaluate("$('#ai-act-quiz').offsetParent === null"))
        sug = await pg.evaluate("$$('#ai-sugg button').map(b => b.textContent)")
        ok('assistant: general suggestions (no learning plan or exam)', len(sug) == 4 and not any(('učenj' in x.lower() or 'izpit' in x.lower()) for x in sug), sug)
        ok('assistant: placeholder', 'naroči' in await pg.evaluate("$('#ai-ta').placeholder"))
        await pg.screenshot(path='vp/role_assistant.png')
        await pg.evaluate("aiSend('Napiši mi pozdrav')"); await pg.wait_for_function("!A.busy", timeout=8000)
        s2 = sysof(sent[-1]); ok('assistant sends assistant prompt (does not teach)', 'asistent' in s2 and 'Ne vzgajaj, ne uči' in s2 and 'potrpežljiv učitelj' not in s2, s2[:140])
        # načini za asistenta
        await pg.click('#ai-modeb'); await pg.wait_for_timeout(250)
        t = await T('#dlg')
        ok('assistant modes: general ones only', all(x in t for x in ('Splošno', 'Pisma in sporočila', 'Sestanki in naloge', 'Prevajalec', 'Lektor')) and not any(x in t for x in ('Izpraševalec', 'Načrt učenja', 'Učitelj')), t)
        await pg.evaluate("closeDlg()")
        await pg.evaluate("aiNew()"); await pg.click('#ai-role [data-r=teacher]'); await pg.wait_for_timeout(200)
        await pg.click('#ai-modeb'); await pg.wait_for_timeout(250); t = await T('#dlg')
        ok('teacher modes: learning ones, no assistant-only', all(x in t for x in ('Izpraševalec', 'Načrt učenja', 'Prevajalec')) and not any(x in t for x in ('Pisma in sporočila', 'Sestanki in naloge')), t)
        await pg.evaluate("closeDlg()")
        # vloga se shrani s pogovorom in obnovi
        await pg.evaluate("aiNew()"); await pg.click('#ai-role [data-r=general]'); await pg.wait_for_timeout(150)
        await pg.evaluate("aiSend('Shrani me')"); await pg.wait_for_function("!A.busy", timeout=8000)
        cid = await pg.evaluate("A.id"); await pg.evaluate("S.airole = 'teacher'; aiNew(); 0")
        ok('new chat follows last chosen role', await pg.evaluate("A.role === 'teacher'"))
        await pg.evaluate("id => aiOpen(id)", cid); await pg.wait_for_timeout(300)
        ok('saved chat restores its role and mode', await pg.evaluate("A.role === 'general' && A.mode === 'general'") and await T('#s-ai h1') == 'AI asistent')
        # mid-chat preklop ohrani sporočila
        n = await pg.evaluate("A.msgs.length"); await pg.click('#ai-role [data-r=teacher]'); await pg.wait_for_timeout(200)
        ok('switching mid-chat keeps messages and saves role', await pg.evaluate("A.msgs.length") == n and await pg.evaluate("CH.find(c => c.id === A.id).role") == 'teacher')
        # quiz iz asistenta preklopi nazaj na učitelja
        await pg.evaluate("aiNew()"); await pg.click('#ai-role [data-r=general]'); await pg.evaluate("aiQuiz()"); await pg.wait_for_timeout(300)
        ok('quiz request switches to teacher', await pg.evaluate("A.role === 'teacher'"))
        # slogi zapiskov za odrasle
        ok('note styles include meeting minutes and general summary', await pg.evaluate("Object.keys(STYLES).includes('meeting') && Object.keys(STYLES).includes('summary') && STYLES.meeting[1].includes('Naloge') && !STYLES.summary[1].includes('Vprašanja za ponavljanje')"))
        # stara shranjena stanja delujejo
        ok('unknown role/mode fall back safely', await pg.evaluate("roleOk('x') === 'teacher' && modeOk('quiz', 'general') === 'general' && modeOk('email', 'teacher') === 'teacher' && modeOk('translate', 'general') === 'translate'"))
        ok('no page errors', not errs, errs)
        await b.close()
    print('RESULT', sum(res), '/', len(res))
asyncio.run(main())
