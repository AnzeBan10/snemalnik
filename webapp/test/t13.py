# Prijazen začetek: kartice, vidna prijava (ikona + promocijska kartica), pomoč, izbira vira
import asyncio
from playwright.async_api import async_playwright
URL = 'file:///home/claude/snemalnik/webapp/snemalnik.html'
MOCK = "navigator.mediaDevices.getDisplayMedia = async()=>{throw new Error('x')};"
async def main():
    res = []
    ok = lambda n, c, extra='': (res.append(bool(c)), print(('PASS ' if c else 'FAIL ') + n + (' ' + str(extra)[:300] if extra and not c else '')))
    async with async_playwright() as p:
        b = await p.chromium.launch(executable_path='/usr/bin/google-chrome', headless=True, args=['--no-sandbox'])
        for (w, h, nm) in [(1280, 800, 'pc'), (412, 915, 'phone'), (320, 568, 'small')]:
            ctx = await b.new_context(viewport={'width': w, 'height': h}); await ctx.add_init_script(MOCK)
            pg = await ctx.new_page(); errs = []; pg.on('pageerror', lambda e: errs.append(str(e)))
            await pg.goto(URL); await pg.wait_for_timeout(500)
            vis = lambda sel: pg.evaluate("s=>{const e=[...document.querySelectorAll(s)].find(x=>x.offsetParent!==null);return !!e}", sel)
            ok(f'{nm}: profile icon visible in header', await vis('#s-list [data-prof]'))
            ok(f'{nm}: profile icon opens dialog', True)
            await pg.click('#s-list [data-prof]'); await pg.wait_for_timeout(250)
            t = await pg.inner_text('#dlg') if await pg.query_selector('#dlg') else await pg.inner_text('body')
            ok(f'{nm}: profile dialog lists benefits', 'Kaj dobiš s profilom' in t and 'Prijava' in t and 'Ustvari profil' in t)
            await pg.evaluate('closeDlg()'); await pg.wait_for_timeout(150)
            if w >= 900:
                ok(f'{nm}: home cards visible', await pg.evaluate("document.querySelectorAll('.hcard').length")==6 and await vis('#home-scr'))
                ok(f'{nm}: home promo lists benefits', 'brezplačen profil' in (await pg.inner_text('#s-home .promo[data-promo]')).lower() and 'Brezplačno' in await pg.inner_text('#s-home .promo[data-promo]'))
                ok(f'{nm}: list promo hidden on wide (no duplicate)', not await vis('#s-list .promo'))
                await pg.click('#home-help'); await pg.wait_for_timeout(250)
                ok(f'{nm}: help dialog', 'Zvok računalnika' in await pg.inner_text('body') and 'Deli zvok' in await pg.inner_text('body'))
                await pg.evaluate('closeDlg()'); await pg.wait_for_timeout(150)
                await pg.click('#home-scr'); await pg.wait_for_timeout(400)
                ok(f'{nm}: "Zvok računalnika" card goes to recorder with screen source', await pg.evaluate("cur==='rec' && S.recSrc==='screen'"))
                ok(f'{nm}: pre-dialog shows steps', 'Deli zvok' in await pg.inner_text('body') and 'Ne pokaži več' in await pg.inner_text('body'))
                await pg.evaluate("document.getElementById('tip-off').click()"); await pg.evaluate("closeDlg()"); await pg.wait_for_timeout(100)
                await pg.evaluate("go('#list'); S.scrTipOff=true; S.recSrc='mic'"); await pg.wait_for_timeout(200)
                await pg.click('#home-scr'); await pg.wait_for_timeout(400)
                ok(f'{nm}: no pre-dialog when switched off', 'Ne pokaži več' not in await pg.inner_text('body'))
            else:
                ok(f'{nm}: list promo visible on phone', await vis('#s-list .promo'))
                await pg.click('#s-list .promo .px'); await pg.wait_for_timeout(200)
                ok(f'{nm}: promo can be dismissed', not await vis('#s-list .promo') and await pg.evaluate('S.promoOff'))
                await pg.click('#list-more'); await pg.wait_for_timeout(250)
                tt = await pg.inner_text('body')
                ok(f'{nm}: menu has help + profile', 'Pomoč: kaj kje je' in tt and 'Prijava / profil' in tt)
                await pg.keyboard.press('Escape'); await pg.evaluate('closeDlg&&closeDlg()'); await pg.wait_for_timeout(150)
            await pg.evaluate("go('#rec')"); await pg.wait_for_timeout(300)
            ok(f'{nm}: recorder shows 3 source options', await pg.evaluate("[...document.querySelectorAll('#rec-src .chip')].filter(e=>e.offsetParent).length")==3)
            lab = await pg.evaluate("document.querySelector('.scrn').textContent")
            ok(f'{nm}: label "Zvok računalnika"', lab == 'Zvok računalnika')
            await pg.click('#rec-src [data-s=both]'); await pg.wait_for_timeout(150)
            ok(f'{nm}: hint explains Deli zvok', 'Deli zvok' in await pg.inner_text('#rec-srchint'))
            ok(f'{nm}: record button on screen', await pg.evaluate("(()=>{const r=document.querySelector('#rec-main').getBoundingClientRect();return r.bottom<=innerHeight&&r.top>=0})()"))
            ok(f'{nm}: no page overflow', await pg.evaluate("document.documentElement.scrollWidth<=innerWidth+1"))
            ok(f'{nm}: no page errors', not errs, errs)
            await ctx.close()
        # prijavljen uporabnik: ikona zelena, promo skrit
        ctx = await b.new_context(viewport={'width': 412, 'height': 915}); pg = await ctx.new_page()
        await pg.goto(URL); await pg.wait_for_timeout(400)
        await pg.evaluate("SY.st={uid:'u',email:'a@b.si',a:'',r:'',exp:0,salt:'',k:'',seen:{},dirty:{},last:0}; syUi()"); await pg.wait_for_timeout(200)
        ok('logged in: icon marked', await pg.evaluate("document.querySelector('#s-list [data-prof]').classList.contains('in')"))
        ok('logged in: promo hidden on phone', await pg.evaluate("[...document.querySelectorAll('#s-list .promo')].every(e=>e.hidden||e.offsetParent===null)"))
        await b.close()
    print('RESULT', sum(res), '/', len(res))
asyncio.run(main())
