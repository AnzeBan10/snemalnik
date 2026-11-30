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
/* ob zagonu in ob vrnitvi v aplikacijo (največ na 30 min) ali ročno (Nastavitve). Nova različica je OBVEZNA: čez cel zaslon, dokler je ne posodobiš
   (razen če je v version.json force: false, takrat je navaden pogovor z »Pozneje«) */
async function updCheck(manual, soft) {
  const u = updGet();
  if (soft && Date.now() - (u.at || 0) < 30 * 60e3) return;
  const j = await updFetch();
  if (!j) { if (manual) toast('Preverjanje ni uspelo. Preveri internet.', 3200); return; }
  const newer = verCmp(j.v, APP_VER) > 0, force = j.force !== false;
  const slim = { v: j.v, apk: j.apk || '', notes: Array.isArray(j.notes) ? j.notes.slice(0, 6).map(String) : [] };
  updSet({ at: Date.now(), latest: j.v, need: newer && force ? j.v : '', nj: newer && force ? slim : null });
  if (newer && force) { updWall(slim); return; }
  if (newer) {
    if (!manual) {
      const w = updGet();
      if (w.skip === j.v && Date.now() - (w.skipAt || 0) < 86400e3) return;   // »Pozneje« molči en dan
      if (!$('#ov').hidden || updBusy()) return;   // ne motimo snemanja ali dela
    }
    updDlg(j);
  } else if (manual) toast('Imaš najnovejšo različico (' + APP_VER + ').', 3200);
}
/* obvezna posodobitev: zaslon čez vse, vse ostalo je neaktivno; snemanja ne prekinemo (zaslon se pokaže takoj po koncu) */
const UPDW = { timer: 0 };
const updNeed = () => { const u = updGet(); return u.need && u.nj && verCmp(u.need, APP_VER) > 0 ? u.nj : null; };
const updBusy = () => { try { return R.state !== 'idle' || E.recording || !$('#cam').hidden || cur === 'rec'; } catch (e) { return false; } };
function updWallOff() { const w = $('#updwall'); if (w) w.remove(); $$('[data-wi]').forEach(el => { el.inert = false; delete el.dataset.wi; }); document.documentElement.classList.remove('updlock'); }
function updWall(j) {
  j = j || updNeed(); if (!j) return;
  if (!$('#updwall') && updBusy()) {
    if (!UPDW.timer) UPDW.timer = setInterval(() => { if (!updBusy()) { clearInterval(UPDW.timer); UPDW.timer = 0; updWall(); } }, 3000);
    return;
  }
  const an = !!window.Android;
  let w = $('#updwall'); if (!w) { w = document.createElement('div'); w.id = 'updwall'; w.setAttribute('role', 'alertdialog'); w.setAttribute('aria-modal', 'true'); w.setAttribute('aria-labelledby', 'uw-h'); document.body.append(w); }
  const notes = j.notes && j.notes.length ? '<div class="uwn"><b>Kaj je novega:</b><ul>' + j.notes.map(n => '<li>' + esc(n) + '</li>').join('') + '</ul></div>' : '';
  w.innerHTML = '<div class="uwi"><svg viewBox="0 0 64 64" width="72" height="72" fill="none" stroke="currentColor" stroke-width="3.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="32" cy="32" r="27"/><path d="M32 44V21M22 30l10-10 10 10"/></svg>' +
    '<h1 id="uw-h">Aplikacija ima novo verzijo</h1><p class="uws">Za nadaljevanje jo moraš posodobiti. Zapiski in posnetki ostanejo.</p>' +
    '<p class="uwv">Nova različica <b>' + esc(j.v) + '</b> · imaš ' + esc(APP_VER) + '</p>' + notes +
    '<button class="uwb" id="uw-go" type="button">' + (an ? 'Posodobi' : 'Osveži') + '</button>' +
    '<p class="hint" style="padding:10px 0 0">' + (an ? 'Prenese se datoteka. Ko je prenesena, jo odpri in tapni <b>Namesti</b> (ob prvem vprašanju dovoli namestitev iz brskalnika).' : 'Aplikacija se naloži na novo.') + '</p>' +
    '<button class="uwl" id="uw-re" type="button">Že posodobljeno? Preveri znova</button></div>';
  $('#uw-go', w).onclick = () => updApply(j);
  $('#uw-re', w).onclick = async () => {
    const x = await updFetch();
    if (!x) { toast('Preverjanje ni uspelo. Preveri internet.', 3200); return; }
    if (verCmp(x.v, APP_VER) > 0 && x.force !== false) { updSet({ need: x.v, nj: { v: x.v, apk: x.apk || '', notes: Array.isArray(x.notes) ? x.notes.slice(0, 6).map(String) : [] } }); toast('Nova različica še ni nameščena.', 3000); updWall(updGet().nj); }
    else { updSet({ need: '', nj: null }); updWallOff(); }
  };
  [...document.body.children].forEach(el => { if (el !== w && el.tagName !== 'SCRIPT' && el.id !== 'toast' && !el.inert) { el.inert = true; el.dataset.wi = '1'; } });
  document.documentElement.classList.add('updlock');
  try { document.activeElement && document.activeElement.blur && document.activeElement.blur(); } catch (e) { }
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
  try { const ks = await caches.keys(); await Promise.all(ks.filter(k => k.indexOf('snemalnizapiski') === 0).map(k => caches.delete(k))); } catch (e) { }   // stara kopija strani (glasov ne brišemo)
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
setTimeout(() => { try { if (updNeed()) updWall(); updCheck(false, false); } catch (e) { } }, 800);   // že znana obvezna posodobitev se pokaže takoj, tudi brez interneta
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') { try { if (updNeed()) updWall(); updCheck(false, true); } catch (e) { } } });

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
  d.querySelector('[data-a=video]').onclick = videoDlg;
  return d;
}
/* video navodilo se predvaja v aplikaciji (v APK je shranjen, zato deluje tudi brez interneta) */
async function videoDlg() {
  const w = document.createElement('div'), v = document.createElement('video'); let blob = '';
  v.controls = true; v.playsInline = true; v.preload = 'metadata'; v.setAttribute('playsinline', ''); v.style.cssText = 'display:block;margin:0 auto;max-width:100%;max-height:64vh;border-radius:12px;background:#000';
  const msg = document.createElement('p'); msg.className = 'hint'; msg.style.cssText = 'text-align:left;padding:8px 0 0'; msg.textContent = 'Video nima zvoka: sledi korakom na sliki.';
  w.append(v, msg);
  const stop = () => { try { v.pause(); v.removeAttribute('src'); v.load(); } catch (e) { } if (blob) { try { URL.revokeObjectURL(blob); } catch (e) { } blob = ''; } };
  dlg('Video: kako dobiš AI ključ', w, [{ t: 'Zapri', fn: stop }, { t: 'Odpri v brskalniku', fn: () => { stop(); openExternal(VIDEO_URL); } }], { onCancel: stop });
  v.onloadedmetadata = () => { if (v.currentTime < 0.1) v.currentTime = 1.6; };   // namesto praznega začetka se pokaže naslovna slika
  v.onerror = () => { msg.textContent = 'Videa ni mogoče predvajati (potrebuje internet). Tapni »Odpri v brskalniku«.'; };
  const url = 'video/gemini-kljuc.mp4';
  try {
    if (window.Android) { const r = await fetch(url); if (!r.ok) throw new Error('video'); blob = URL.createObjectURL(await r.blob()); v.src = blob; }   // blob: premikanje po videu deluje tudi v aplikaciji
    else v.src = url;
    v.load();
  } catch (e) { v.onerror && v.onerror(); }
}

/* ---------- glas za branje: izbira med glasovi, vsak se da poslušati ---------- */
/* Artur, Maja, Nika in Globoki so vgrajeni v aplikacijo (delujejo vedno, brez interneta); Googlovi glasovi so v oblaku */
const VOICES = [
  { h: 'Brez interneta (delujejo vedno)' },
  { id: 'auto', k: 'auto', p: 1, f: 1, t: 'Artur', s: 'moški, izvirni glas' },
  { id: 'maja', k: 'auto', p: 1.55, f: 1.15, hz: 190, t: 'Maja', s: 'ženski, nežen in miren' },
  { id: 'nika', k: 'auto', p: 1.8, f: 1.2, hz: 225, t: 'Nika', s: 'ženski, svetlejši in mlajši' },
  { id: 'lo', k: 'auto', p: 0.8, f: 0.92, t: 'Globoki', s: 'moški, nižji in globlji' },
  { h: 'Z internetom (Google, dnevno omejeni)' },
  { id: 'Kore', k: 'gemini', t: 'Kore', s: 'odločen in jasen' },
  { id: 'Charon', k: 'gemini', t: 'Charon', s: 'informativen in miren' },
  { id: 'Sulafat', k: 'gemini', t: 'Sulafat', s: 'topel' },
  { h: 'Naprava' },
  { id: 'device', k: 'device', t: 'Glas telefona ali računalnika', s: 'kakovost je odvisna od naprave' }
];
/* tuji jeziki: italijanski in angleški glas (Piper). Ob prvi uporabi se prenese ~60 MB (enkrat), potem deluje brez interneta; slovenski glas za to ni potreben */
const FVOICES = [
  { l: 'it', t: 'Italijanščina: Paola', s: 'ženski, naraven glas za italijanske zapiske', smp: 'Ciao! Sono Paola. Leggo i tuoi appunti in italiano, con una voce naturale.' },
  { l: 'en', t: 'Angleščina: Amy', s: 'ženski, naraven glas za angleške zapiske', smp: "Hello! I'm Amy. I read your notes in English, with a natural voice." }
];
/* starejša različica je shranila samo višino (1.22): to je zdaj Maja */
if (!S.vform && S.vpitch && Math.abs(S.vpitch - 1) > 0.02) { const v = VOICES.find(x => x.id === (S.vpitch > 1 ? 'maja' : 'lo')); S.vpitch = v.p; S.vform = v.f; S.vhz = v.hz || 0; saveS(); }
{ const mv = VOICES.find(x => x.hz && Math.abs(x.p - (S.vpitch || 1)) < 0.03); if (mv && (S.vhz !== mv.hz || S.vform !== mv.f)) { S.vform = mv.f; S.vhz = mv.hz; saveS(); } }   /* glasova iz 4.3: dobita ciljno višino */
const voiceCur = () => {
  if (S.voice === 'gemini') return CVOICES.includes(S.cvoice) ? S.cvoice : 'Kore';
  if (S.voice === 'device') return 'device';
  const v = VOICES.find(x => x.k === 'auto' && Math.abs(x.p - (S.vpitch || 1)) < 0.03);
  return v ? v.id : 'auto';
};
const voiceName = () => (VOICES.find(v => v.id === voiceCur()) || VOICES[1]).t;
function voiceSet(v) {
  if (v.k === 'gemini') { if (!S.gkey) { toast('Googlovi glasovi potrebujejo brezplačen Gemini ključ (Nastavitve → Umetna inteligenca).', 4500); return false; } S.voice = 'gemini'; S.cvoice = v.id; }
  else { S.voice = v.k; if (v.k === 'auto') { S.vpitch = v.p; S.vform = v.f; S.vhz = v.hz || 0; } }
  saveS(); return true;
}
function voiceDlg() {
  const w = document.createElement('div'); w.className = 'voxd';
  const list = document.createElement('div'), hint = document.createElement('p'); hint.className = 'hint'; hint.style.cssText = 'text-align:left;padding:8px 0 0';
  hint.textContent = 'Artur, Maja, Nika in Globoki so v aplikaciji: delujejo brez interneta in brez omejitve, tudi zvočna verzija zapiskov. Vsi so narejeni iz istega slovenskega glasu, zato enako zavijajo pri pikah in vejicah. Že narejene zvočne verzije ostanejo v starem glasu. Googlovi glasovi potrebujejo internet in so dnevno omejeni; ko je omejitev dosežena, bere Artur. Italijanske in angleške zapiske beremo s Paolo in Amy (prenos enkrat, ~60 MB na jezik); Googlovi glasovi znajo vse tri jezike.';
  w.append(list, hint);
  const draw = () => {
    list.innerHTML = ''; const cur = voiceCur();
    const drawF = () => {
    const fh = document.createElement('div'); fh.className = 'voxh'; fh.textContent = 'Italijanščina in angleščina'; list.append(fh);
    FVOICES.forEach(f => {
      const r = document.createElement('div'); r.className = 'vox vfor'; r.dataset.l = f.l;
      r.innerHTML = '<div class="vpick"><span><b></b><small></small></span></div><button class="sbtn vplay" type="button">▶ Poslušaj</button>';
      $('b', r).textContent = f.t; const sm = $('small', r); sm.textContent = f.s + ' · ' + (PV.has[f.l] ? 'preneseno ✓ (deluje brez interneta)' : 'prvič se prenese ~60 MB');
      pvHas(f.l).then(ok => { if (ok && sm.isConnected) sm.textContent = f.s + ' · preneseno ✓ (deluje brez interneta)'; });
      $('.vplay', r).onclick = async () => {
        ttsCancel(); sm.textContent = f.s + ' · pripravljam …';
        const st = await pvSay(f.smp, null, f.l, true);
        if (sm.isConnected) { sm.textContent = f.s + ' · ' + (PV.errs[f.l] ? 'ni uspelo (potreben je internet za prvi prenos)' : 'preneseno ✓ (deluje brez interneta)'); if (st !== 'done' && st !== 'cancel' && PV.errs[f.l]) delete PV.has[f.l]; else if (!PV.errs[f.l]) PV.has[f.l] = true; }
      };
      list.append(r);
    });
    };
    VOICES.forEach(v => {
      if (v.h && /^Z internetom/.test(v.h)) drawF();   // italijanščina in angleščina takoj za slovenskimi glasovi brez interneta
      if (v.h) { const h = document.createElement('div'); h.className = 'voxh'; h.textContent = v.h; list.append(h); return; }
      const r = document.createElement('div'); r.className = 'vox' + (v.id === cur ? ' on' : ''); r.dataset.v = v.id;
      r.innerHTML = '<button class="vpick" type="button"><i></i><span><b></b><small></small></span></button><button class="sbtn vplay" type="button">▶ Poslušaj</button>';
      $('b', r).textContent = v.t; $('small', r).textContent = v.s;
      $('.vpick', r).onclick = () => { if (voiceSet(v)) { ttsCancel(); draw(); } };
      $('.vplay', r).onclick = async () => {
        if (!voiceSet(v)) return; draw(); ttsCancel(); try { CV.cool = 0; CV.bad.clear(); } catch (e) { }
        ttsSay('Pozdravljeni! Jaz sem vaš učitelj. S tem glasom ti berem zapiske.');
      };
      list.append(r);
    });
  };
  draw();
  dlg('Glas za branje', w, [{ t: 'Zapri', fn: () => { try { ttsCancel(); } catch (e) { } } }], { onCancel: () => { try { ttsCancel(); } catch (e) { } } });
}
/* nastavitve (zobnik) in bralec v zapisku */
['list', 'notes', 'ai'].forEach(k => { const b = $('#' + k + '-set'); if (b) b.onclick = () => settingsDlg(); });
$('#nt-voice').onclick = () => voiceDlg();
