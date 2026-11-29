/* ================= POSODOBITVE, POVEZAVE IN QR KODE ================= */
const APP_VER = '__VER__';
const UPD_URL = 'https://anzeban10.github.io/snemalnik/version.json';
const UPD_KEY = 'snem_upd';   // ločeno od nastavitev (se ne sinhronizira med napravami)
const updGet = () => { try { return JSON.parse(localStorage.getItem(UPD_KEY) || '{}'); } catch (e) { return {}; } };
const updSet = o => { try { localStorage.setItem(UPD_KEY, JSON.stringify(Object.assign(updGet(), o))); } catch (e) { } };
function verCmp(a, b) {
  const x = String(a).split('.').map(n => parseInt(n, 10) || 0), y = String(b).split('.').map(n => parseInt(n, 10) || 0);
  for (let i = 0; i < Math.max(x.length, y.length); i++) { const d = (x[i] || 0) - (y[i] || 0); if (d) return d > 0 ? 1 : -1; }
  return 0;
}
async function updFetch() {
  const ctl = new AbortController(), to = setTimeout(() => ctl.abort(), 8000);
  try {
    const r = await fetch(UPD_URL + '?t=' + Date.now(), { cache: 'no-store', signal: ctl.signal });
    if (!r.ok) return null; const j = await r.json();
    return j && /^\d+(\.\d+)*$/.test(String(j.v)) ? j : null;
  } catch (e) { return null; } finally { clearTimeout(to); }
}
/* samodejno (ob zagonu, največ na 6 ur) ali ročno (Nastavitve) */
async function updCheck(manual) {
  const u = updGet();
  if (!manual && (Date.now() - (u.at || 0) < 6 * 3600e3)) return;
  const j = await updFetch();
  if (!j) { if (manual) toast('Preverjanje ni uspelo. Preveri internet.', 3200); return; }
  updSet({ at: Date.now(), latest: j.v });
  if (verCmp(j.v, APP_VER) > 0) {
    if (!manual) {
      const w = updGet();
      if (w.skip === j.v && Date.now() - (w.skipAt || 0) < 86400e3) return;   // »Pozneje« molči en dan
      if (!$('#ov').hidden || R.state !== 'idle' || E.recording || !$('#cam').hidden || cur === 'rec') return;   // ne motimo snemanja ali dela
    }
    updDlg(j);
  } else if (manual) toast('Imaš najnovejšo različico (' + APP_VER + ').', 3200);
}
function updDlg(j) {
  const w = document.createElement('div'), an = !!window.Android;
  const notes = Array.isArray(j.notes) && j.notes.length ? '<p><b>Kaj je novega:</b></p><ul>' + j.notes.map(n => '<li>' + esc(n) + '</li>').join('') + '</ul>' : '';
  w.innerHTML = '<p>Na voljo je različica <b>' + esc(j.v) + '</b> (imaš ' + esc(APP_VER) + '). Zapiski in posnetki ostanejo.</p>' + notes +
    (an ? '<p class="hint" style="text-align:left;padding:4px 0 0">Tapni <b>Posodobi</b>, prenese se datoteka. Ko je prenesena, jo odpri in tapni <b>Namesti</b> (ob prvem vprašanju dovoli namestitev iz brskalnika).</p>'
      : '<p class="hint" style="text-align:left;padding:4px 0 0">Tapni <b>Osveži</b> in aplikacija se naloži na novo.</p>');
  dlg('Nova različica ' + j.v, w, [
    { t: 'Pozneje', fn: () => updSet({ skip: j.v, skipAt: Date.now() }) },
    { t: 'Povezave in QR', fn: installDlg },
    { t: an ? 'Posodobi' : 'Osveži', cls: 'acc', fn: () => updApply(j) }
  ]);
}
async function updApply(j) {
  if (window.Android) { openExternal(j.apk || 'https://github.com/AnzeBan10/snemalnik/releases/download/latest/SnemalniZapiski.apk'); toast('Prenos se začne v brskalniku. Nato odpri datoteko in tapni Namesti.', 6000); return; }
  try { const rs = await navigator.serviceWorker.getRegistrations(); await Promise.all(rs.map(r => r.update())); } catch (e) { }
  location.reload();
}

/* ---------- Namesti in deli: povezave in QR kode za Android, iPhone in računalnik ---------- */
const INST = {
  android: { t: 'Android telefon', h: 'Prenese se datoteka, ki jo odpreš in namestiš.', m: 'SnemalniZapiski za Android (brezplačno, brez oglasov): ' },
  ios: { t: 'iPhone in iPad', h: 'Odpri v Safariju → Deli → Dodaj na začetni zaslon.', m: 'SnemalniZapiski za iPhone (brezplačno, brez oglasov): ' },
  pc: { t: 'Računalnik', h: 'Odpri v Chromu ali Edgeu, desno v naslovni vrstici tapni Namesti.', m: 'SnemalniZapiski za računalnik (brezplačno, brez oglasov): ' }
};
function qrSvg(k) {
  const q = QR[k], n = q.n;
  return '<svg viewBox="-2 -2 ' + (n + 4) + ' ' + (n + 4) + '" shape-rendering="crispEdges" role="img" aria-label="QR koda: ' + esc(INST[k].t) + '"><rect x="-2" y="-2" width="' + (n + 4) + '" height="' + (n + 4) + '" fill="#fff"/><path d="' + q.d + '" fill="#111"/></svg>';
}
function installDlg() {
  const w = document.createElement('div'); w.className = 'instd';
  const mine = window.Android ? 'android' : IOS ? 'ios' : 'pc';
  const order = [mine].concat(['android', 'ios', 'pc'].filter(x => x !== mine));
  w.innerHTML = '<p class="hint" style="text-align:left;padding:0 0 8px">Prijatelju pokaži kodo, ali mu pošlji povezavo (tapni <b>Deli</b>). Brezplačno je in brez oglasov.</p>' + order.map(k =>
    '<div class="inst" data-k="' + k + '"><div class="instq">' + qrSvg(k) + '</div><div class="insti"><b>' + esc(INST[k].t) + (k === mine ? ' (ta naprava)' : '') + '</b><span class="hint" style="padding:2px 0 6px;text-align:left">' + esc(INST[k].h) + '</span>' +
    '<input class="txt" readonly value="' + esc(QR[k].url) + '" aria-label="Povezava"><div class="instb"><button class="sbtn" data-a="cp">Kopiraj</button><button class="sbtn" data-a="sh">Deli</button><button class="sbtn" data-a="op">Odpri</button></div></div></div>').join('') +
    '<p class="hint" style="text-align:left;padding:8px 0 0">Različica v tej aplikaciji: ' + esc(APP_VER) + '</p>';
  w.onclick = ev => {
    const b = ev.target.closest('button'); if (!b) return; const k = b.closest('.inst').dataset.k, u = QR[k].url;
    if (b.dataset.a === 'cp') copyText(u, 'Povezava kopirana.');
    else if (b.dataset.a === 'sh') shareText(INST[k].m + u, 'SnemalniZapiski');
    else openExternal(u);
  };
  $$('input', w).forEach(i => i.onfocus = () => i.select());
  dlg('Namesti in deli', w, [{ t: 'Zapri' }]);
}
function updMenu() {   // Nastavitve → Posodobitve
  updCheck(true);
}
/* ob zagonu: tiho preveri posodobitev (ko se zaslon umiri) */
setTimeout(() => { try { updCheck(false); } catch (e) { } }, 5000);

/* ---------- navodila: kako dobiš brezplačen Gemini ključ (AI) ---------- */
const VIDEO_URL = 'https://anzeban10.github.io/snemalnik/video/gemini-kljuc.mp4';
function aiHowTo() {
  const d = document.createElement('div'); d.className = 'aihow';
  d.innerHTML = '<ol class="steps"><li>Tapni <b>Odpri Google AI Studio</b>. Odpre se brskalnik. Prijavi se z <b>osebnim Google računom</b> (Gmail). Šolski ali službeni račun ključa pogosto ne dovoli.</li>' +
    '<li>Če vpraša po pogojih, kljukni prvo polje in tapni <b>Continue</b>.</li>' +
    '<li>Tapni <b>Create API key</b>. Če vpraša za projekt, izberi <b>Create API key in new project</b>.</li>' +
    '<li>Ob ključu (začne se z <b>AIza…</b>) tapni ikono <b>Copy</b> (dva kvadratka).</li>' +
    '<li>Vrni se v aplikacijo. Ključ se vnese sam, sicer tapni <b>Prilepi ključ</b>.</li></ol>' +
    '<p class="hint" style="text-align:left;padding:2px 0 8px">Je brezplačno in brez kartice. Plačevanja (Billing) ne vklapljaj. Če piše, da je omejitev dosežena, počakaj do jutri.</p>' +
    '<button class="sbtn wide" data-a="video">▶ Poglej video navodila</button>';
  d.querySelector('[data-a=video]').onclick = () => openExternal(VIDEO_URL);
  return d;
}
