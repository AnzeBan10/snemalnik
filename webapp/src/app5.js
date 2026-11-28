/* ================= profil in sinhronizacija (Supabase) =================
 * Prijava z e-pošto in geslom. Zapiski (s karticami), pogovori z AI, predmeti in nastavitve AI se prenašajo med napravami,
 * Gemini ključ pa je šifriran z geslom (PBKDF2 + AES-GCM) že v napravi. Posnetki zvoka se ne prenašajo.
 * Strežnik hrani tabelo docs(user_id, kind, id, ts, del, data); spor se reši tako, da zmaga novejši ts. */
class SyncError extends Error { constructor(m, code) { super(m); this.code = code || 'api'; } }
const SY = { st: null, busy: false, err: '', pend: false, timer: 0, apply: false, n: { pull: 0, push: 0 } };
const syCfg = () => !!(SB.url && SB.key);
const syOn = () => !!(SY.st && SY.st.uid);
function syLoad() { try { const j = JSON.parse(localStorage.getItem('snem_sync') || 'null'); SY.st = j && j.uid ? j : null; } catch (e) { SY.st = null; } }
function sySave() { try { localStorage.setItem('snem_sync', JSON.stringify(SY.st)); } catch (e) { } }
syLoad();
const SYNC_KEYS = ['subjects', 'style', 'gpref', 'gmodel', 'aiSpeak', 'aiWeb', 'voice', 'narrAuto', 'narrAi'];
const sySettings = () => { const o = {}; SYNC_KEYS.forEach(k => { o[k] = S[k]; }); return o; };
const syB64 = u => { let s = ''; for (let i = 0; i < u.length; i++) s += String.fromCharCode(u[i]); return btoa(s); };
const syUnb64 = t => Uint8Array.from(atob(t), c => c.charCodeAt(0));

/* ---------- pomoč: označevanje sprememb ---------- */
function syDirty(key) { const st = SY.st; st.dirty[key] = Math.max(Date.now(), (st.seen[key] || 0) + 1); }
function syMark(key) { if (!syOn() || SY.apply) return; syDirty(key); sySave(); syncSoon(); }
/* kliče saveS(): spremenjene nastavitve AI in ključ */
function syTouch() {
  if (!syOn() || SY.apply) return;
  const st = SY.st, h = JSON.stringify(sySettings());
  let ch = false;
  if (h !== st.hs) { st.hs = h; syDirty('meta:settings'); ch = true; }
  if ((S.gkey || '') !== (st.hk || '')) { st.hk = S.gkey || ''; syDirty('meta:key'); ch = true; }
  if (ch) { sySave(); syncSoon(); }
}
/* zapiski: vsak zapis ali brisanje označimo za pošiljanje */
(function () {
  const put = DB.putNote.bind(DB), del = DB.delNote.bind(DB);
  DB._putNote = put; DB._delNote = del;
  DB.putNote = async function (n) { const r = await put(n); try { syMark('note:' + n.id); } catch (e) { } return r; };
  DB.delNote = async function (id) { const r = await del(id); try { syMark('note:' + id); } catch (e) { } return r; };
})();

/* ---------- omrežje ---------- */
const SY_ERR = {
  invalid_credentials: 'Napačna e-pošta ali geslo.', user_already_exists: 'Profil s to e-pošto že obstaja. Tapni »Prijava«.', email_exists: 'Profil s to e-pošto že obstaja. Tapni »Prijava«.',
  weak_password: 'Geslo je prekratko ali preveč preprosto.', email_address_invalid: 'E-poštni naslov ni veljaven.', validation_failed: 'E-poštni naslov ali geslo ni veljavno.',
  over_request_rate_limit: 'Preveč poskusov. Počakaj nekaj minut.', over_email_send_rate_limit: 'Preveč poskusov. Počakaj nekaj minut.', email_not_confirmed: 'Najprej potrdi e-pošto (povezava v sporočilu), nato se prijavi.',
  signup_disabled: 'Ustvarjanje novih profilov je izklopljeno.', same_password: 'Novo geslo mora biti drugačno od starega.'
};
async function sbFetch(path, o = {}) {
  if (!syCfg()) throw new SyncError('Profili v tej različici še niso nastavljeni.', 'cfg');
  const auth = o.auth !== false && SY.st && SY.st.a;
  if (auth && SY.st.exp - Date.now() < 90000 && !o.noRefresh) await syRefresh();
  for (let tries = 0; tries < 2; tries++) {
    const ctl = new AbortController(), to = setTimeout(() => ctl.abort(), o.timeout || 30000);
    const h = Object.assign({ apikey: SB.key, 'Content-Type': 'application/json', Authorization: 'Bearer ' + (auth ? SY.st.a : SB.key) }, o.headers || {});
    let r, txt = '';
    try { r = await fetch(SB.url + path, { method: o.method || 'GET', headers: h, body: o.body === undefined ? undefined : JSON.stringify(o.body), signal: ctl.signal }); txt = await r.text(); }
    catch (e) { throw new SyncError(e && e.name === 'AbortError' ? 'Strežnik se ne odziva.' : 'Ni internetne povezave.', 'net'); }
    finally { clearTimeout(to); }
    let j = null; try { j = txt ? JSON.parse(txt) : null; } catch (e) { }
    if (r.status === 401 && auth && tries === 0 && !o.noRefresh) { await syRefresh(); continue; }
    if (!r.ok) {
      const c = (j && (j.error_code || j.code)) || '', m = (j && (j.msg || j.message || j.error_description || j.error)) || ('Napaka ' + r.status);
      throw new SyncError(SY_ERR[c] || (r.status === 401 ? 'Prijava je potekla. Prijavi se znova.' : String(m)), r.status === 401 ? 'auth' : (c || 'api'));
    }
    return j;
  }
}
async function syRefresh() {
  const st = SY.st; if (!st || !st.r) throw new SyncError('Prijava je potekla. Prijavi se znova.', 'auth');
  let j;
  try { j = await sbFetch('/auth/v1/token?grant_type=refresh_token', { method: 'POST', body: { refresh_token: st.r }, auth: false }); }
  catch (e) { if (e.code !== 'net') { st.a = ''; st.r = ''; sySave(); throw new SyncError('Prijava je potekla. Prijavi se znova.', 'auth'); } throw e; }
  st.a = j.access_token; st.r = j.refresh_token; st.exp = Date.now() + (j.expires_in || 3600) * 1000; sySave();
}

/* ---------- šifriranje Gemini ključa ---------- */
async function syDerive(pw, salt) {
  const km = await crypto.subtle.importKey('raw', new TextEncoder().encode(pw), 'PBKDF2', false, ['deriveKey']);
  return crypto.subtle.deriveKey({ name: 'PBKDF2', salt, iterations: 150000, hash: 'SHA-256' }, km, { name: 'AES-GCM', length: 256 }, true, ['encrypt', 'decrypt']);
}
const syKeyObj = () => crypto.subtle.importKey('raw', syUnb64(SY.st.k), 'AES-GCM', false, ['encrypt', 'decrypt']);
async function syEnc(plain) {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const ct = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, await syKeyObj(), new TextEncoder().encode(plain));
  return { v: 1, salt: SY.st.salt, iv: syB64(iv), ct: syB64(new Uint8Array(ct)) };
}
async function syDec(key, o) { return new TextDecoder().decode(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: syUnb64(o.iv) }, key, syUnb64(o.ct))); }
async function syPutKey(key, saltB64) { SY.st.salt = saltB64; SY.st.k = syB64(new Uint8Array(await crypto.subtle.exportKey('raw', key))); }
function syApplyGkey(v) { SY.apply = true; try { S.gkey = v; if (SY.st) SY.st.hk = v; saveS(); } finally { SY.apply = false; } }
/* ob prijavi: iz gesla izpelje ključ in po potrebi prenese Gemini ključ iz profila */
async function syKeyInit(pw) {
  const st = SY.st, rows = await syGet('meta', ['key']), rk = rows[0] && !rows[0].del && rows[0].data && rows[0].data.salt ? rows[0] : null;
  if (rk) {
    try {
      const key = await syDerive(pw, syUnb64(rk.data.salt)), plain = await syDec(key, rk.data);
      await syPutKey(key, rk.data.salt); st.seen['meta:key'] = rk.ts;
      if (!S.gkey && plain) syApplyGkey(plain);
      else if (S.gkey && plain !== S.gkey) syDirty('meta:key');
      return;
    } catch (e) { st.seen['meta:key'] = rk.ts; }
  }
  const salt = crypto.getRandomValues(new Uint8Array(16)), key = await syDerive(pw, salt);
  await syPutKey(key, syB64(salt));
  if (S.gkey) syDirty('meta:key');
}

/* ---------- branje in pisanje strežnika ---------- */
const syQ = ids => '(' + ids.map(i => '"' + String(i).replace(/["\\]/g, '') + '"').join(',') + ')';
async function syGet(kind, ids) {
  const out = [];
  for (let i = 0; i < ids.length; i += 12) {
    const part = ids.slice(i, i + 12);
    const rows = await sbFetch('/rest/v1/docs?select=kind,id,ts,del,data&kind=eq.' + kind + '&id=in.' + encodeURIComponent(syQ(part)));
    out.push(...(rows || []));
  }
  return out;
}
async function syIndex() {
  const m = new Map();
  for (let off = 0; ; off += 1000) {
    const rows = await sbFetch('/rest/v1/docs?select=kind,id,ts,del&order=ts.asc,id.asc&limit=1000&offset=' + off) || [];
    rows.forEach(r => m.set(r.kind + ':' + r.id, { ts: +r.ts, del: !!r.del }));
    if (rows.length < 1000) break;
  }
  return m;
}
async function syRow(key) {
  const i = key.indexOf(':'), kind = key.slice(0, i), id = key.slice(i + 1);
  if (kind === 'note') { const n = await DB.note(id); return n ? { kind, id, del: false, data: n } : { kind, id, del: true, data: null }; }
  if (kind === 'chat') { const c = CH.find(x => x.id === id); return c ? { kind, id, del: false, data: c } : { kind, id, del: true, data: null }; }
  if (key === 'meta:settings') return { kind, id, del: false, data: { s: sySettings() } };
  if (key === 'meta:key') { if (!S.gkey || !SY.st.k) return null; return { kind, id, del: false, data: await syEnc(S.gkey) }; }
  return null;
}
/* prejeto vrstico uveljavi v napravi; vrne false, če je ne smemo (zapisek je ravno odprt) */
async function syApply(row) {
  const kind = row.kind, id = row.id;
  if (kind === 'note') {
    if (typeof cur !== 'undefined' && cur === 'note' && typeof N !== 'undefined' && N.id === id) return false;
    if (row.del) await DB._delNote(id); else if (row.data && row.data.id) await DB._putNote(row.data);
    return true;
  }
  if (kind === 'chat') {
    if (typeof cur !== 'undefined' && cur === 'ai' && id === A.id && A.msgs.length) return false;
    CH = CH.filter(c => c.id !== id);
    if (!row.del && row.data && Array.isArray(row.data.msgs) && row.data.msgs.length) CH.unshift(row.data);
    CH.sort((a, b) => (b.ts || 0) - (a.ts || 0)); CH = CH.slice(0, 20);
    try { localStorage.setItem('snem_chats', JSON.stringify(CH)); } catch (e) { }
    return true;
  }
  if (id === 'settings' && row.data && row.data.s) {
    SY.apply = true;
    try { SYNC_KEYS.forEach(k => { if (row.data.s[k] !== undefined) S[k] = row.data.s[k]; }); SY.st.hs = JSON.stringify(sySettings()); saveS(); } finally { SY.apply = false; }
    return true;
  }
  if (id === 'key' && row.data && row.data.ct) {
    if (row.data.salt !== SY.st.salt) { SY.err = 'Gemini ključ v profilu je šifriran z drugim geslom. Odjavi se in se prijavi znova.'; return false; }
    try { syApplyGkey(await syDec(await syKeyObj(), row.data)); } catch (e) { SY.err = 'Gemini ključa iz profila ni mogoče odšifrirati.'; return false; }
    return true;
  }
  return true;
}

/* ---------- sinhronizacija ---------- */
let syT = 0;
function syncSoon(ms = 3500) { if (!syOn() || !syCfg()) return; clearTimeout(SY.timer); SY.timer = setTimeout(() => syncNow(), ms); }
async function syncNow(manual) {
  if (!syOn() || !syCfg()) return false;
  if (SY.busy) { SY.pend = true; return false; }
  SY.busy = true; SY.err = ''; SY.n = { pull: 0, push: 0 }; syUi();
  let ok = false;
  try {
    const st = SY.st;
    if (!st.a && !st.r) throw new SyncError('Prijava je potekla. Prijavi se znova.', 'auth');
    if (st.first) {
      for (const n of await DB.notes()) { const k = 'note:' + n.id; if (!(k in st.seen) && !(k in st.dirty)) st.dirty[k] = n.updated || Date.now(); }
      CH.forEach(c => { const k = 'chat:' + c.id; if (!(k in st.seen) && !(k in st.dirty)) st.dirty[k] = c.ts || Date.now(); });
    }
    const rem = await syIndex();
    if (st.first) {
      const rs = rem.get('meta:settings');
      if (rs && !rs.del) {   // prva prijava: predmete združimo, ostalo prevzamemo s strežnika
        const rows = await syGet('meta', ['settings']), d = rows[0] && rows[0].data && rows[0].data.s;
        if (d) { const subj = [...new Set([...(S.subjects || []), ...(d.subjects || [])])]; await syApply({ kind: 'meta', id: 'settings', data: { s: Object.assign({}, d, { subjects: subj }) } }); }
        st.seen['meta:settings'] = rs.ts;
      }
      syDirty('meta:settings');
    }
    const pull = [], push = [];
    for (const [k, v] of rem) if (v.ts > (st.seen[k] || 0) && v.ts > (st.dirty[k] || 0)) pull.push(k);
    for (const k in st.dirty) { const rv = rem.get(k); if (!rv || st.dirty[k] > rv.ts) push.push(k); else if (!pull.includes(k)) delete st.dirty[k]; }
    // prejem
    const by = {};
    pull.forEach(k => { const i = k.indexOf(':'); (by[k.slice(0, i)] = by[k.slice(0, i)] || []).push(k.slice(i + 1)); });
    for (const kind in by) {
      for (const row of await syGet(kind, by[kind])) {
        const k = row.kind + ':' + row.id;
        if (await syApply(row)) { st.seen[k] = +row.ts; if (!(st.dirty[k] > +row.ts)) delete st.dirty[k]; SY.n.pull++; }
      }
      sySave();
    }
    // pošiljanje
    const rows = [];
    for (const k of push) {
      if (!(k in st.dirty)) continue;
      const row = await syRow(k);
      if (!row) { delete st.dirty[k]; continue; }
      rows.push({ k, ts: st.dirty[k], row: { user_id: st.uid, kind: row.kind, id: row.id, ts: st.dirty[k], del: row.del, data: row.data } });
    }
    for (let i = 0; i < rows.length;) {
      let n = 0, sz = 0; const batch = [];
      while (i + n < rows.length && n < 10 && (n === 0 || sz < 600000)) { sz += JSON.stringify(rows[i + n].row).length; batch.push(rows[i + n]); n++; }
      await sbFetch('/rest/v1/docs?on_conflict=user_id,kind,id', { method: 'POST', headers: { Prefer: 'resolution=merge-duplicates,return=minimal' }, body: batch.map(b => b.row), timeout: 60000 });
      batch.forEach(b => { st.seen[b.k] = b.ts; if (st.dirty[b.k] === b.ts) delete st.dirty[b.k]; SY.n.push++; });
      i += n; sySave();
    }
    st.first = false; st.last = Date.now(); sySave(); ok = !SY.err;
    if (SY.n.pull) { try { if (cur === 'notes') renderNotes(); else if (cur === 'list') renderList(); } catch (e) { } }
  } catch (e) {
    SY.err = e.code === 'net' ? 'Ni povezave; poskusim znova.' : (e.message || 'Napaka');
    if (e.code === 'auth') SY.st.a = '';
  } finally {
    SY.busy = false; syUi();
    if (SY.pend) { SY.pend = false; syncSoon(800); }
  }
  return ok;
}
function syStatus() {
  if (!syOn()) return '';
  if (SY.busy) return 'Sinhroniziram …';
  if (SY.err) return SY.err;
  if (!SY.st.last) return 'Še ni sinhronizirano';
  const d = new Date(SY.st.last);
  return 'Sinhronizirano ob ' + p2(d.getHours()) + ':' + p2(d.getMinutes());
}
let syUi = function () { const e = $('#sy-stat'); if (e) e.textContent = syStatus(); };

/* ---------- prijava, ustvarjanje profila, odjava ---------- */
async function syAuth(mode, email, pw) {
  email = String(email || '').trim().toLowerCase();
  if (!/^\S+@\S+\.\S+$/.test(email)) throw new SyncError('Vpiši veljaven e-poštni naslov.', 'val');
  if (pw.length < 8) throw new SyncError('Geslo naj ima vsaj 8 znakov.', 'val');
  if (!(window.crypto && crypto.subtle)) throw new SyncError('Ta način odpiranja ne omogoča šifriranja. Odpri aplikacijo prek povezave https://… ali namesti aplikacijo.', 'val');
  const j = await sbFetch(mode === 'up' ? '/auth/v1/signup' : '/auth/v1/token?grant_type=password', { method: 'POST', body: { email, password: pw }, auth: false });
  if (!j || !j.access_token) throw new SyncError('Profil je ustvarjen. Potrdi e-pošto (povezava v sporočilu) in se nato prijavi.', 'confirm');
  const uid = j.user && j.user.id, prev = SY.st, old = prev && prev.uid === uid ? prev : null;
  SY.st = Object.assign({ uid, email: (j.user && j.user.email) || email, salt: '', k: '', seen: {}, dirty: {}, last: 0, first: true, hs: JSON.stringify(sySettings()), hk: S.gkey || '' },
    old || {}, { a: j.access_token, r: j.refresh_token, exp: Date.now() + (j.expires_in || 3600) * 1000 });
  try { if (!old || !old.k) await syKeyInit(pw); } catch (e) { SY.st = prev; throw e; }
  sySave();
  await syncNow(true);   // morebitna napaka sinhronizacije se vidi v stanju; prijava je uspela
}
let syLogout = function () { clearTimeout(SY.timer); SY.st = null; try { localStorage.removeItem('snem_sync'); } catch (e) { } };
async function syChangePw(pw) {
  if (pw.length < 8) throw new SyncError('Geslo naj ima vsaj 8 znakov.', 'val');
  await sbFetch('/auth/v1/user', { method: 'PUT', body: { password: pw } });
  const salt = crypto.getRandomValues(new Uint8Array(16)), key = await syDerive(pw, salt);
  await syPutKey(key, syB64(salt));
  if (S.gkey) { syDirty('meta:key'); }
  sySave(); syncSoon(500);
}

/* ---------- zaslon »Profil« ---------- */
function accountDlg(mode) {
  const w = document.createElement('div'), g = s => $(s, w);
  const msg = (t, bad) => { const m = g('#sy-msg'); if (m) { m.textContent = t || ''; m.style.color = bad ? '#b3261e' : ''; } };
  const busy = (on, ids) => ids.forEach(i => { const b = g(i); if (b) b.disabled = on; });
  if (!syCfg()) {
    w.innerHTML = '<p>Profili v tej različici še niso vklopljeni.</p>';
    dlg('Profil', w, [{ t: 'Zapri' }]); return;
  }
  if (!syOn()) {
    w.innerHTML = `<p><b>Isti profil na vseh napravah</b><br><span class="hint" style="padding:0">Zapiski, kartice, pogovori z AI in Gemini ključ se prenesejo na telefon in računalnik. Ključ vpišeš samo enkrat.</span></p>
    <label class="l">E-pošta</label><input class="txt" id="sy-e" type="email" autocomplete="username" inputmode="email" placeholder="ime@primer.si">
    <label class="l">Geslo (vsaj 8 znakov)</label><input class="txt" id="sy-p" type="password" autocomplete="current-password">
    <div id="sy-msg" class="hint" style="text-align:left;padding:8px 0;min-height:18px"></div>
    <div class="row2"><button class="sbtn acc" id="sy-in">Prijava</button><button class="sbtn" id="sy-up">Ustvari profil</button></div>
    <div class="benef"><b>Kaj dobiš s profilom</b><ul><li>Isti zapiski, kartice in pogovori z AI na telefonu in računalniku</li><li>Gemini ključ vpišeš samo enkrat, na drugi napravi je že vnesen</li><li>Varnostna kopija zapiskov v oblaku, če zamenjaš ali izgubiš telefon</li><li>Samodejno usklajevanje: napišeš na računalniku, vidiš na telefonu</li><li>Brezplačno, brez reklam</li></ul></div>
    <p class="hint" style="text-align:left;padding:10px 0 0">Posnetki zvoka se ne prenašajo (ostanejo v napravi). Zapiski so shranjeni na strežniku Supabase, Gemini ključ pa je šifriran z geslom, ki ga ne poznamo. Če geslo pozabiš, zapiski v napravah ostanejo in lahko ustvariš nov profil.</p>`;
    dlg('Profil', w, [{ t: 'Zapri' }]);
    const go1 = async mode => {
      msg(mode === 'up' ? 'Ustvarjam profil …' : 'Prijavljam …'); busy(true, ['#sy-in', '#sy-up']);
      try {
        await syAuth(mode, g('#sy-e').value, g('#sy-p').value);
        closeDlg(); toast(mode === 'up' ? 'Profil je ustvarjen.' : 'Prijava uspela.');
        try { if (cur === 'notes') renderNotes(); else if (cur === 'list') renderList(); } catch (e) { }
      } catch (e) { msg(e.message || 'Napaka', e.code !== 'confirm'); busy(false, ['#sy-in', '#sy-up']); }
    };
    g('#sy-in').onclick = () => go1('in'); g('#sy-up').onclick = () => go1('up');
    g('#sy-p').onkeydown = e => { if (e.key === 'Enter') go1(mode === 'up' ? 'up' : 'in'); };
    setTimeout(() => { const e = g('#sy-e'); if (e) e.focus(); }, 80);
    return;
  }
  w.innerHTML = `<p><b></b><br><span class="hint" style="padding:0">Prijavljen. Zapiski, kartice, pogovori in Gemini ključ se samodejno prenašajo med tvojimi napravami.</span></p>
  <div id="sy-stat" class="hint" style="text-align:left;padding:4px 0 8px"></div><div id="sy-msg" class="hint" style="text-align:left;padding:0 0 6px"></div>
  <button class="sbtn wide" id="sy-now">Sinhroniziraj zdaj</button>
  <button class="sbtn wide" id="sy-pw" style="margin-top:8px">Spremeni geslo</button>
  <button class="sbtn wide" id="sy-out" style="margin-top:8px">Odjava</button>
  <p class="hint" style="text-align:left;padding:10px 0 0">Posnetki zvoka ostanejo samo v tej napravi.</p>`;
  $('b', w).textContent = SY.st.email;
  dlg('Profil', w, [{ t: 'Zapri' }]); syUi();
  g('#sy-now').onclick = async () => {
    busy(true, ['#sy-now']); msg('');
    if (!SY.st.a && !SY.st.r) { msg('Prijava je potekla. Odjavi se in se prijavi znova.', true); busy(false, ['#sy-now']); return; }
    const ok = await syncNow(true); busy(false, ['#sy-now']);
    msg(ok ? (SY.n.pull || SY.n.push ? 'Prejeto: ' + SY.n.pull + ', poslano: ' + SY.n.push + '.' : 'Vse je že usklajeno.') : SY.err, !ok);
  };
  g('#sy-pw').onclick = async () => {
    closeDlg();
    const inp = document.createElement('input'); inp.className = 'txt'; inp.type = 'password'; inp.autocomplete = 'new-password'; inp.placeholder = 'Novo geslo (vsaj 8 znakov)';
    dlg('Spremeni geslo', inp, [{ t: 'Prekliči' }, { t: 'Shrani', fn: async () => { try { await syChangePw(inp.value); toast('Geslo je spremenjeno.'); } catch (e) { toast(e.message || 'Napaka', 4000); } } }]);
    setTimeout(() => inp.focus(), 60);
  };
  g('#sy-out').onclick = async () => {
    closeDlg();
    if (await confirmD('Odjava', 'Zapiski in Gemini ključ ostanejo v tej napravi, vendar se ne bodo več prenašali.', 'Odjavi se')) { syLogout(); toast('Odjavljen.'); }
  };
}

/* ---------- zagon ---------- */
window.addEventListener('online', () => syncSoon(1500));
document.addEventListener('visibilitychange', () => { if (!document.hidden) syncSoon(1200); });
setInterval(() => { if (!document.hidden && syOn() && !SY.busy) syncNow(); }, 120000);
