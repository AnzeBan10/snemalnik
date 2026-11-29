import asyncio, os
from playwright.async_api import async_playwright
URL = 'file://' + os.path.abspath('../snemalnik.html')
CASES = [
 ('Npr. hitrost je 50 km/h, tj. 14 m/s.', ['na primer hitrost', '50 kilometrov na uro', 'to je 14 metrov na sekundo']),
 ('Ljubljanska ulica. Jerica. Tica.', ['ulica.', 'Jerica.', 'Tica.']),
 ('Rojen 5. 3. 1900, ob 10:30, od 1914–1918, -5 °C.', ['petega marca 1900', '10 ur 30 minut', '1914 do 1918', 'minus 5 stopinj Celzija']),
 ('DNK in RNK ter ATP v EU.', ['de en ka', 'er en ka', 'a te pe', 'e u']),
 ('1 kg, 2 kg, 5 kg, 2,5 %, 3,50 €.', ['1 kilogram', '2 kilograma', '5 kilogramov', '2,5 odstotka', '3,50 evra']),
 ('in/ali, da/ne', ['in ali', 'da ali ne']),
 ('A → B ✓ lepo 😀 x ≥ 5', ['A, B', 'lepo', 'večje ali enako 5']),
]
async def main():
    res = []
    ok = lambda n, c, extra='': (res.append(bool(c)), print(('PASS ' if c else 'FAIL ') + n + (' ' + str(extra)[:300] if extra and not c else '')))
    async with async_playwright() as p:
        b = await p.chromium.launch(executable_path='/usr/bin/google-chrome', headless=True, args=['--no-sandbox'])
        pg = await (await b.new_context()).new_page(); errs = []; pg.on('pageerror', lambda e: errs.append(str(e)))
        await pg.goto(URL); await pg.wait_for_timeout(300)
        for src, want in CASES:
            out = await pg.evaluate("t => ttsPrep(t)", src)
            ok('prep: ' + src[:30], all(w in out for w in want) and 'undefined' not in out, out)
        out = await pg.evaluate("t => ttsPrep(t)", 'Cena je 5 €.')
        ok('no stray symbols', not any(c in out for c in '€→*#|'), out)
        md = '# Naslov\n\n1. Odpri aplikacijo\n2. Tapni gumb\n\n| Pojem | Opis |\n|---|---|\n| ATP | energija |\n\n- **V:** Kaj? **O:** To.'
        out = await pg.evaluate("m => ttsClean(m)", md)
        ok('ordered list read as Prvič/Drugič', 'Prvič: Odpri aplikacijo' in out and 'Drugič: Tapni gumb' in out, out)
        ok('table read with header labels', 'Tabela: Pojem, Opis' in out and 'Opis: energija' in out, out)
        ok('no markdown symbols left', not any(c in out for c in '|*#`'), out)
        ok('V/O expanded', 'Vprašanje:' in out and 'Odgovor:' in out, out)
        lng = 'Fotosinteza je proces, pri katerem rastline s pomočjo svetlobe iz vode in ogljikovega dioksida naredijo sladkor, ki ga potem porabijo za rast in razvoj, ter hkrati sproščajo kisik v ozračje.'
        pcs = await pg.evaluate("t => ttsPieces(t, 90)", lng)
        ok('long sentence split at commas/conjunctions', len(pcs) == 3 and all(len(x['t']) <= 90 for x in pcs) and pcs[0]['t'].endswith('iz vode') or pcs[0]['t'].endswith(','), pcs)
        ok('last piece has longer pause', pcs[-1]['p'] > pcs[0]['p'], pcs)
        ok('narrNorm == ttsPrep', await pg.evaluate("narrNorm === ttsPrep"))
        ok('no page errors', not errs, errs)
        await b.close()
    print('RESULT', sum(res), '/', len(res))
asyncio.run(main())
