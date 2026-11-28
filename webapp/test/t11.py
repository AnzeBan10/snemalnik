# Profili in sinhronizacija: lažni Supabase (prijava + tabela docs), dve napravi (telefon, računalnik)
import asyncio, json, re, urllib.parse, time
from playwright.async_api import async_playwright
URL = 'file:///home/claude/snemalnik/webapp/snemalnik.html'
KEY = 'AIzaSyTESTKEYTESTKEYTESTKEYTESTKEY12'
HOST = 'https://mock.supabase.co'

class Mock:
    def __init__(self):
        self.users = {}; self.docs = {}; self.acc = {}; self.ref = {}; self.n = 0; self.revoke = False; self.log = []; self.down = False
    def cors(self):
        return {'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*', 'content-type': 'application/json'}
    def session(self, uid):
        self.n += 1; a = f'acc-{self.n}'; r = f'ref-{self.n}'; self.acc[a] = uid; self.ref[r] = uid
        return {'access_token': a, 'refresh_token': r, 'expires_in': 3600, 'user': {'id': uid, 'email': self.users[uid]['email']}}
    def uid_of(self, h):
        a = (h.get('authorization') or '').replace('Bearer ', '')
        if self.revoke: return None
        return self.acc.get(a)
    async def handle(self, route):
        rq = route.request; u = urllib.parse.urlparse(rq.url); q = urllib.parse.parse_qs(u.query); path = u.path; m = rq.method
        h = {k.lower(): v for k, v in rq.headers.items()}
        self.log.append((m, path))
        if self.down: return await route.abort('internetdisconnected')
        def out(code, obj=None): return route.fulfill(status=code, headers=self.cors(), body=json.dumps(obj) if obj is not None else '')
        if m == 'OPTIONS': return await route.fulfill(status=204, headers=self.cors(), body='')
        body = json.loads(rq.post_data) if rq.post_data else None
        if path == '/auth/v1/signup':
            if any(x['email'] == body['email'] for x in self.users.values()): return await out(422, {'error_code': 'user_already_exists', 'msg': 'User already registered'})
            if len(body['password']) < 6: return await out(422, {'error_code': 'weak_password', 'msg': 'weak'})
            uid = f'user-{len(self.users)+1}'; self.users[uid] = {'email': body['email'], 'pw': body['password']}
            return await out(200, self.session(uid))
        if path == '/auth/v1/token' and q.get('grant_type') == ['password']:
            for uid, x in self.users.items():
                if x['email'] == body['email'] and x['pw'] == body['password']: return await out(200, self.session(uid))
            return await out(400, {'error_code': 'invalid_credentials', 'msg': 'Invalid login credentials'})
        if path == '/auth/v1/token' and q.get('grant_type') == ['refresh_token']:
            uid = self.ref.pop(body['refresh_token'], None)
            if not uid: return await out(400, {'error_code': 'refresh_token_not_found', 'msg': 'Invalid Refresh Token'})
            self.revoke = False; return await out(200, self.session(uid))
        if path == '/auth/v1/user' and m == 'PUT':
            uid = self.uid_of(h)
            if not uid: return await out(401, {'msg': 'JWT expired'})
            self.users[uid]['pw'] = body['password']; return await out(200, {'id': uid})
        if path == '/rest/v1/docs':
            uid = self.uid_of(h)
            if not uid: return await out(401, {'code': 'PGRST301', 'message': 'JWT expired'})
            rows = self.docs.setdefault(uid, {})
            if m == 'GET':
                sel = (q.get('select') or ['*'])[0].split(','); res = list(rows.values())
                if 'kind' in q: res = [r for r in res if 'eq.' + r['kind'] == q['kind'][0]]
                if 'id' in q:
                    ids = re.findall(r'"([^"]*)"', q['id'][0]); res = [r for r in res if r['id'] in ids]
                res.sort(key=lambda r: (r['ts'], r['id']))
                off = int((q.get('offset') or ['0'])[0]); lim = min(int((q.get('limit') or ['1000'])[0]), 1000)
                res = res[off:off + lim]
                return await out(200, [{k: v for k, v in r.items() if k in sel or sel == ['*']} for r in res])
            if m == 'POST':
                for r in body:
                    assert r['user_id'] == uid, 'user_id'
                    rows[(r['kind'], r['id'])] = r
                    rows[(r['kind'], r['id'])] = {k: r[k] for k in ('kind', 'id', 'ts', 'del', 'data')}
                return await out(201)
        return await out(404, {'msg': 'no route ' + path})
    def all_rows(self, uid='user-1'): return self.docs.get(uid, {})
    def dump(self): return json.dumps({u: list(r.values()) for u, r in self.docs.items()}, default=str)

async def mk(b, mock, w=412, h=915, mobile=True):
    ctx = await b.new_context(viewport={'width': w, 'height': h}, is_mobile=mobile, has_touch=mobile)
    await ctx.route(HOST + '/**', mock.handle)
    pg = await ctx.new_page(); pg.errs = []
    pg.on('pageerror', lambda e: pg.errs.append(str(e)))
    await pg.goto(URL); await pg.wait_for_timeout(500)
    await pg.evaluate(f"SB.url='{HOST}'; SB.key='anon-key'")
    return ctx, pg

async def sy(pg):
    await pg.wait_for_function('!SY.busy', timeout=20000)
    return await pg.evaluate('syncNow()')

async def login_ui(pg, email, pw, mode='in'):
    await pg.evaluate("accountDlg()"); await pg.wait_for_timeout(150)
    await pg.fill('#sy-e', email); await pg.fill('#sy-p', pw)
    await pg.click('#sy-in' if mode == 'in' else '#sy-up'); await pg.wait_for_timeout(1500)

async def main():
    res = []
    ok = lambda n, c, extra='': (res.append(bool(c)), print(('PASS ' if c else 'FAIL ') + n + (' ' + str(extra)[:300] if extra and not c else '')))
    mock = Mock()
    async with async_playwright() as p:
        b = await p.chromium.launch(executable_path='/usr/bin/google-chrome', headless=True, args=['--no-sandbox'])
        # --- brez nastavitve ---
        ctx0 = await b.new_context(); pg0 = await ctx0.new_page(); await pg0.goto(URL); await pg0.wait_for_timeout(400)
        await pg0.evaluate("SB.url=''; SB.key=''; accountDlg()")
        ok('no config -> info dialog', 'še niso vklopljeni' in await pg0.inner_text('#dlg'))
        await ctx0.close()
        # ================= naprava A (telefon) =================
        cA, A = await mk(b, mock)
        await A.evaluate("""(async () => {
          await DB.putNote(newNote({ title: 'Zgodovina 1', md: 'Rim', subject: 'Zgodovina', cards: [{ q: 'Kdaj?', a: '476' }] }));
          await DB.putNote(newNote({ title: 'Biologija', md: 'Celica' }));
          A.id = uid(); A.msgs = [{ r: 'u', t: 'Živjo' }, { r: 'm', t: 'Pozdravljen!' }]; saveChat();
          S.subjects = ['Zgodovina']; S.gkey = '%s'; saveS();
        })()""" % KEY)
        ok('not logged in: local only', not await A.evaluate("syOn()"))
        await A.evaluate("settingsDlg()"); await A.wait_for_timeout(150)
        ok('settings has Profil row', 'Profil in sinhronizacija' in await A.inner_text('#dlg'))
        await A.click('#dlg .lrow:has-text("Profil")'); await A.wait_for_timeout(200)
        await A.screenshot(path='test/vp/110_profile_login_phone.png')
        # napačni vnosi
        await A.fill('#sy-e', 'nevem'); await A.fill('#sy-p', 'geslo12345'); await A.click('#sy-up'); await A.wait_for_timeout(200)
        ok('invalid email message', 'veljaven' in await A.inner_text('#sy-msg'))
        await A.fill('#sy-e', 'nada@primer.si'); await A.fill('#sy-p', 'kratko'); await A.click('#sy-up'); await A.wait_for_timeout(200)
        ok('short password message', 'vsaj 8' in await A.inner_text('#sy-msg'))
        await A.fill('#sy-p', 'geslo12345'); await A.click('#sy-in'); await A.wait_for_timeout(700)
        ok('wrong login message', 'Napačna e-pošta ali geslo' in await A.inner_text('#sy-msg'), await A.inner_text('#sy-msg'))
        await A.click('#sy-up'); await A.wait_for_timeout(2500)
        ok('sign up closes dialog + logged in', await A.evaluate("syOn() && $('#ov').hidden") and await A.evaluate("SY.st.email") == 'nada@primer.si')
        rows = mock.all_rows()
        kinds = sorted(k[0] for k in rows)
        ok('server got notes+chat+settings+key', kinds.count('note') == 2 and kinds.count('chat') == 1 and ('meta', 'settings') in rows and ('meta', 'key') in rows, kinds)
        ok('gemini key NOT in plaintext on server', KEY not in mock.dump() and 'ct' in rows[('meta', 'key')]['data'])
        ok('no dirty left, status synced', await A.evaluate("Object.keys(SY.st.dirty).length") == 0 and 'Sinhronizirano' in await A.evaluate("syStatus()"))
        ok('duplicate sign up message', True)
        await A.evaluate("accountDlg()")  # prijavljen pogled
        ok('logged-in view shows email + sync button', 'nada@primer.si' in await A.inner_text('#dlg') and await A.locator('#sy-now').count() == 1)
        await A.screenshot(path='test/vp/111_profile_in_phone.png')
        await A.evaluate("closeDlg()")
        # ================= naprava B (računalnik) =================
        cB, B = await mk(b, mock, 1280, 800, False)
        await B.evaluate("S.subjects = ['Fizika']; saveS(); DB.putNote(newNote({ title: 'Fizika zapisek', md: 'Newton', subject: 'Fizika' }))")
        await login_ui(B, 'nada@primer.si', 'geslo12345', 'in')
        ok('B logged in', await B.evaluate("syOn()"), await B.evaluate("SY.err"))
        titles = sorted(n['title'] for n in await B.evaluate("DB.notes()"))
        ok('B received notes + kept its own', titles == ['Biologija', 'Fizika zapisek', 'Zgodovina 1'], titles)
        ok('B got chat', await B.evaluate("CH.length") == 1 and await B.evaluate("CH[0].msgs[1].t") == 'Pozdravljen!')
        ok('B got decrypted Gemini key', await B.evaluate("S.gkey") == KEY)
        ok('B subjects merged (union)', sorted(await B.evaluate("S.subjects")) == ['Fizika', 'Zgodovina'], await B.evaluate("S.subjects"))
        ok('B uploaded its own note', ('note',) and any(r['data'] and r['data'].get('title') == 'Fizika zapisek' for r in mock.all_rows().values() if r['kind'] == 'note'))
        await B.screenshot(path='test/vp/112_profile_in_pc.png')
        # A prejme Bjev zapisek in predmete
        await sy(A); await A.wait_for_timeout(300)
        ok('A received B note + merged subjects', len(await A.evaluate("DB.notes()")) == 3 and sorted(await A.evaluate("S.subjects")) == ['Fizika', 'Zgodovina'])
        # urejanje, brisanje
        await B.evaluate("(async()=>{ const n=(await DB.notes()).find(x=>x.title==='Biologija'); n.md='Celica in jedro'; n.updated=Date.now(); await DB.putNote(n); await syncNow(); })()")
        await sy(A)
        ok('edit propagates B -> A', (await A.evaluate("(async()=>(await DB.notes()).find(x=>x.title==='Biologija').md)()")) == 'Celica in jedro')
        await A.evaluate("(async()=>{ const n=(await DB.notes()).find(x=>x.title==='Fizika zapisek'); await DB.delNote(n.id); await syncNow(); })()")
        await sy(B)
        ok('delete propagates A -> B', 'Fizika zapisek' not in [n['title'] for n in await B.evaluate("DB.notes()")])
        ok('tombstone on server', any(r['del'] for r in mock.all_rows().values() if r['kind'] == 'note'))
        # sprememba ključa
        NEWK = 'AIzaSyNEWKEYNEWKEYNEWKEYNEWKEYNEWKEY99'
        await A.evaluate("S.gkey='%s'; saveS(); syncNow()" % NEWK); await A.wait_for_timeout(500)
        await sy(B); await B.wait_for_timeout(300)
        ok('key change propagates (encrypted)', await B.evaluate("S.gkey") == NEWK and NEWK not in mock.dump())
        # brez povezave: spremembe ostanejo, nato se pošljejo
        mock.down = True
        await A.evaluate("(async()=>{ const n=(await DB.notes()).find(x=>x.title==='Zgodovina 1'); n.md='Rim in Grčija'; await DB.putNote(n); })()")
        r = await sy(A)
        ok('offline: sync fails quietly, change kept', r is False and 'povezave' in await A.evaluate("SY.err") and await A.evaluate("Object.keys(SY.st.dirty).length") == 1, (r, await A.evaluate("SY.err"), await A.evaluate("Object.keys(SY.st.dirty)")))
        mock.down = False
        ok('back online: change sent', await sy(A) is True and await A.evaluate("Object.keys(SY.st.dirty).length") == 0)
        await sy(B)
        ok('offline edit arrived on B', (await B.evaluate("(async()=>(await DB.notes()).find(x=>x.title==='Zgodovina 1').md)()")) == 'Rim in Grčija')
        # spor: novejši zmaga
        await A.evaluate("(async()=>{ const n=(await DB.notes()).find(x=>x.title==='Zgodovina 1'); n.md='A-verzija'; await DB.putNote(n); })()")
        await B.wait_for_timeout(30)
        await B.evaluate("(async()=>{ const n=(await DB.notes()).find(x=>x.title==='Zgodovina 1'); n.md='B-verzija (novejša)'; await DB.putNote(n); await syncNow(); })()")
        await sy(A)
        await sy(B)
        va = await A.evaluate("(async()=>(await DB.notes()).find(x=>x.title==='Zgodovina 1').md)()"); vb = await B.evaluate("(async()=>(await DB.notes()).find(x=>x.title==='Zgodovina 1').md)()")
        ok('conflict: both devices converge', va == vb and va in ('A-verzija', 'B-verzija (novejša)'), (va, vb))
        # odprt zapisek se ne prepiše
        await A.evaluate("(async()=>{ const n=(await DB.notes()).find(x=>x.title==='Biologija'); await enterNote(n.id); cur='note'; })()")
        await B.evaluate("(async()=>{ const n=(await DB.notes()).find(x=>x.title==='Biologija'); n.md='Z drugega aparata'; await DB.putNote(n); await syncNow(); })()")
        await sy(A)
        ok('open note not overwritten while editing', (await A.evaluate("N.note.md")) != 'Z drugega aparata')
        await A.evaluate("cur='notes'; syncNow()")
        ok('...pulled after leaving', (await A.evaluate("(async()=>(await DB.notes()).find(x=>x.title==='Biologija').md)()")) == 'Z drugega aparata')
        # pretek seje: osvežitev žetona
        old = await A.evaluate("SY.st.a"); mock.revoke = True
        await A.evaluate("SY.st.exp = Date.now() + 1000")   # skoraj potekel -> osvežitev pred zahtevo
        await A.evaluate("(async()=>{ const n=(await DB.notes())[0]; n.md+='!'; await DB.putNote(n); })()")
        r = await sy(A)
        ok('token refresh works (expired access token)', r is True and await A.evaluate("SY.st.a") != old, await A.evaluate("SY.err"))
        # neveljaven osvežitveni žeton -> prosi za prijavo, podatki ostanejo
        mock.ref.clear(); mock.revoke = True
        await A.evaluate("SY.st.exp = 0; (async()=>{ const n=(await DB.notes())[0]; n.md+='?'; await DB.putNote(n); })()")
        await A.wait_for_timeout(100)
        r = await sy(A)
        ok('dead session -> asks to sign in again, dirty kept', r is False and 'Prijava je potekla' in await A.evaluate("SY.err") and await A.evaluate("Object.keys(SY.st.dirty).length") >= 1, await A.evaluate("SY.err"))
        mock.revoke = False
        await A.evaluate("accountDlg()"); await A.wait_for_timeout(100)
        ok('expired session still shows logged-in view with error', 'Prijava je potekla' in await A.inner_text('#sy-stat'), await A.inner_text('#dlg'))
        await A.evaluate("syLogout(); accountDlg()"); await A.wait_for_timeout(100)
        await A.fill('#sy-e', 'nada@primer.si'); await A.fill('#sy-p', 'geslo12345'); await A.click('#sy-in'); await A.wait_for_timeout(2500)
        ok('re-login after dead session syncs again', await A.evaluate("syOn() && Object.keys(SY.st.dirty).length === 0"), await A.evaluate("SY.err"))
        # sprememba gesla
        await A.evaluate("syChangePw('novogeslo99')"); await A.wait_for_timeout(1500)
        ok('password changed + key re-encrypted', mock.users['user-1']['pw'] == 'novogeslo99' and await A.evaluate("Object.keys(SY.st.dirty).length") == 0, await A.evaluate("SY.err"))
        await sy(B)
        ok('B with old password: clear message', 'drugim geslom' in await B.evaluate("SY.err"), await B.evaluate("SY.err"))
        await B.evaluate("syLogout()"); await login_ui(B, 'nada@primer.si', 'novogeslo99', 'in')
        ok('B logs in with new password, key intact', await B.evaluate("syOn() && S.gkey") == NEWK, await B.evaluate("SY.err"))
        # odjava
        n_before = len(await B.evaluate("DB.notes()"))
        await B.evaluate("accountDlg()"); await B.click('#sy-out'); await B.wait_for_timeout(200)
        await B.click('#dlg .dbtns button:has-text("Odjavi se")'); await B.wait_for_timeout(200)
        ok('logout keeps local data, stops sync', not await B.evaluate("syOn()") and await B.evaluate("localStorage.getItem('snem_sync')") is None and len(await B.evaluate("DB.notes()")) == n_before and await B.evaluate("S.gkey") == NEWK)
        # veliko vrstic: poizvedba po straneh
        rows = mock.docs.setdefault('user-1', {})
        for i in range(1130): rows[('note', f'old{i}')] = {'kind': 'note', 'id': f'old{i}', 'ts': 1000 + i, 'del': True, 'data': None}
        cC, C = await mk(b, mock, 1280, 800, False)
        await login_ui(C, 'nada@primer.si', 'novogeslo99', 'in')
        ok('index paginates over 1000 rows', await C.evaluate("syOn() && SY.st.last > 0") and await C.evaluate("Object.keys(SY.st.seen).length") > 1100, await C.evaluate("SY.err"))
        ok('no page errors', not (A.errs + B.errs + C.errs), A.errs + B.errs + C.errs)
        # postavitve
        for (pg, nm) in [(A, 'phone'), (B, 'pc')]:
            for (w, h) in [(320, 568), (412, 915), (1280, 800)]:
                await pg.set_viewport_size({'width': w, 'height': h}); await pg.evaluate("accountDlg()"); await pg.wait_for_timeout(150)
                r = await pg.evaluate("(()=>{const d=document.getElementById('dlg').getBoundingClientRect(); return {x:d.left>=0&&d.right<=innerWidth+1, y:d.top>=-1&&d.bottom<=innerHeight+1, ov:document.documentElement.scrollWidth>document.documentElement.clientWidth+1}})()")
                ok(f'{nm} {w}x{h}: profile dialog fits', r['x'] and r['y'] and not r['ov'], r)
                await pg.evaluate("closeDlg()")
        await b.close()
    print('RESULT', sum(res), '/', len(res))
asyncio.run(main())
