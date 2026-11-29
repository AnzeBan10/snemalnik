/* ================= zvok (en skupen <audio>) ================= */
let dirty = true, dragging = false;
const inv = () => { dirty = true; };
const audio = new Audio();
audio.preload = 'auto';
try { audio.preservesPitch = true; audio.webkitPreservesPitch = true; } catch (e) { }
let aOwner = null, aUrl = null;
function setAudio(owner, blob) {
  if (aUrl) URL.revokeObjectURL(aUrl);
  aUrl = URL.createObjectURL(blob); audio.src = aUrl; aOwner = owner;
}
function clearAudio() {
  audio.pause(); audio.removeAttribute('src'); try { audio.load(); } catch (e) { }
  if (aUrl) URL.revokeObjectURL(aUrl); aUrl = null; aOwner = null;
}
function applySpeed() { audio.defaultPlaybackRate = P.speed; audio.playbackRate = P.speed; }

/* ================= stanje ================= */
const P = { id: null, meta: null, pcm: null, sil: [], loop: { a: null, b: null, on: false }, skip: false, speed: 1 };
const R = { state: 'idle', pcm: null, pos: 0, takeStart: 0, bm: [], name: 'Posnetek 001', audKey: -1 };
const E = { id: null, meta: null, pcm: null, pos: 0, selA: 0, selB: 0, bm: [], undo: [], zoom: 1, changed: false, recording: false, ov: null, ver: 0, audVer: -1, discard: false };
let cur = 'list', depth = 0;
const PPS = 48;

function mediaMeta(title) {
  try { if ('mediaSession' in navigator) navigator.mediaSession.metadata = new MediaMetadata({ title, artist: 'SnemalniZapiski' }); } catch (e) { }
}
try {
  const ms = navigator.mediaSession;
  ms.setActionHandler('play', () => audio.play());
  ms.setActionHandler('pause', () => audio.pause());
  ms.setActionHandler('seekbackward', () => { audio.currentTime = Math.max(0, audio.currentTime - 5); });
  ms.setActionHandler('seekforward', () => { audio.currentTime = audio.currentTime + 5; });
} catch (e) { }

async function loadTrack(id) {
  if (P.id === id && aOwner === 'P') return true;
  audio.pause(); P.id = null;
  const meta = await DB.meta(id), ab = meta && await DB.pcm(id);
  if (!meta || !ab) return false;
  P.meta = meta; P.pcm = new Pcm(meta.rate, new Int16Array(ab)); P.sil = findSilences(P.pcm);
  P.loop = { a: null, b: null, on: false };
  setAudio('P', wavBlob(P.pcm)); applySpeed(); P.id = id; mediaMeta(meta.name);
  return true;
}
const isPlaying = id => P.id === id && aOwner === 'P' && !audio.paused;

function audioTick() {
  if (audio.paused || aOwner !== 'P') return;
  const t = audio.currentTime;
  if (P.loop.on && P.loop.b != null && t >= P.loop.b) { audio.currentTime = P.loop.a; return; }
  if (P.skip) for (const [s, e] of P.sil) { if (t >= s && t < e - 0.05) { audio.currentTime = e; break; } if (s > t) break; }
}
audio.addEventListener('timeupdate', audioTick);
audio.addEventListener('loadedmetadata', () => { if (aOwner === 'P') applySpeed(); });
['play', 'pause', 'ended'].forEach(ev => audio.addEventListener(ev, () => {
  if (ev === 'ended') { if (aOwner === 'R' && R.pcm) R.pos = R.pcm.dur; if (aOwner === 'E' && E.pcm) E.pos = E.pcm.dur; }
  inv(); audioUI();
}));
function audioUI() {
  const pl = !audio.paused;
  $('#pl-play').innerHTML = ic(pl && aOwner === 'P' ? 'pause' : 'play');
  $('#rec-play').innerHTML = ic(pl && aOwner === 'R' ? 'pause' : 'play');
  $('#ed-play').innerHTML = ic(pl && aOwner === 'E' ? 'pause' : 'play');
  if (cur === 'list') $$('#list .item').forEach(d => {
    const id = d.dataset.id, c = P.id === id && aOwner === 'P';
    d.classList.toggle('cur', c); const b = $('.pb', d); if (b) b.innerHTML = ic(isPlaying(id) ? 'pause' : 'play');
  });
}

/* pomik s prstom po valovanju */
function bindScrub(cv, h) {
  let pid = null, x0 = 0, t0 = 0;
  cv.addEventListener('pointerdown', e => {
    if (h.enabled && !h.enabled()) return;
    pid = e.pointerId; try { cv.setPointerCapture(pid); } catch (er) { }
    x0 = e.clientX; t0 = h.get(); dragging = true; h.start && h.start();
  });
  cv.addEventListener('pointermove', e => { if (e.pointerId !== pid) return; h.set(t0 - (e.clientX - x0) / h.pps()); inv(); });
  const end = e => { if (e.pointerId !== pid) return; pid = null; dragging = false; h.end && h.end(); inv(); };
  cv.addEventListener('pointerup', end); cv.addEventListener('pointercancel', end);
}
function bindMini(cv, h) {
  const f = e => { const r = cv.getBoundingClientRect(); h.set(clamp((e.clientX - r.left) / r.width, 0, 1) * h.dur()); inv(); };
  let on = false;
  cv.addEventListener('pointerdown', e => { if (h.enabled && !h.enabled()) return; on = true; try { cv.setPointerCapture(e.pointerId); } catch (er) { } f(e); });
  cv.addEventListener('pointermove', e => { if (on) f(e); });
  const end = () => { on = false; }; cv.addEventListener('pointerup', end); cv.addEventListener('pointercancel', end);
}

/* ================= SEZNAM ================= */
let selMode = false; const selSet = new Set();
const FS = { rec: '', note: '', rq: '', nq: '' };
async function renderList() {
  let all = await DB.all(); const k = S.sort;
  if (FS.rec) all = all.filter(m => m.subject === FS.rec);
  if (FS.rq) { const q = FS.rq.toLowerCase(); all = all.filter(m => m.name.toLowerCase().includes(q) || (m.tr || '').toLowerCase().includes(q)); }
  all.sort((a, b) => k === 'old' ? a.created - b.created : k === 'name' ? a.name.localeCompare(b.name, 'sl') : b.created - a.created);
  chipsRow($('#list-chips'), FS.rec, v => { FS.rec = v; renderList(); });
  const el = $('#list'); el.innerHTML = '';
  if (!all.length) el.innerHTML = FS.rec || FS.rq ? '<div class="empty">Ni zadetkov.</div>' : '<div class="empty">Še ni posnetkov.<br>Tapni rdeči gumb spodaj za snemanje.</div>';
  all.forEach(m => el.append(rowEl(m)));
  updSel();
}
function rowEl(m) {
  const d = document.createElement('div');
  const oa = openArg();
  d.className = 'item' + (P.id === m.id && aOwner === 'P' ? ' cur' : '') + ((oa.n === 'play' || oa.n === 'edit') && oa.a === m.id ? ' open' : ''); d.dataset.id = m.id;
  d.innerHTML = (selMode ? `<input type="checkbox" class="ck" ${selSet.has(m.id) ? 'checked' : ''}>` : '') +
    `<button class="pb" aria-label="Predvajaj">${ic(isPlaying(m.id) ? 'pause' : 'play')}</button>` +
    `<div class="info"><div class="nm">${esc(m.name)}</div><div class="sub"><span>${dstr(m.created)}</span><span>${fmt(m.dur, false)}</span>${m.bookmarks && m.bookmarks.length ? ic('star') : ''}${m.tr ? ic('note') : ''}${m.subject ? '<span class="tag">' + esc(m.subject) + '</span>' : ''}</div></div>` +
    `<div class="prog"><input type="range" min="0" max="${m.dur}" step="0.01" value="0"><div class="pt"><span class="pa">00:00</span><span>${fmt(m.dur, false)}</span></div></div>`;
  $('.pb', d).onclick = e => { e.stopPropagation(); togglePlay(m.id); };
  const rg = $('input[type=range]', d); rg.onclick = e => e.stopPropagation();
  rg.oninput = () => { if (P.id === m.id && aOwner === 'P') { audio.currentTime = +rg.value; inv(); } };
  const ck = $('.ck', d); if (ck) ck.onclick = e => e.stopPropagation();
  d.onclick = () => { if (selMode) { selSet.has(m.id) ? selSet.delete(m.id) : selSet.add(m.id); renderList(); } else go('#play/' + m.id); };
  return d;
}
async function togglePlay(id) {
  if (selMode) return;
  if (P.id === id && aOwner === 'P') { audio.paused ? audio.play().catch(() => { }) : audio.pause(); return; }
  if (!await loadTrack(id)) { toast('Posnetka ni mogoče naložiti.'); return; }
  audio.currentTime = 0; audio.play().catch(() => { }); audioUI();
}
function renderListProg() {
  const d = $('#list .item.cur'); if (!d || aOwner !== 'P') return;
  const rg = $('input[type=range]', d); if (document.activeElement !== rg) rg.value = audio.currentTime;
  $('.pa', d).textContent = fmt(audio.currentTime, false);
}
function updSel() {
  $('#list-sel').hidden = !selMode; $('#list-bottom').hidden = selMode;
  $('#sel-n').textContent = selSet.size ? 'Izbrano: ' + selSet.size : 'Izberi posnetke';
}
$('#list-rec').onclick = () => go('#rec');
$('#list-more').onclick = () => menu([
  { t: selMode ? 'Končaj izbiranje' : 'Izberi in izbriši', fn: () => { selMode = !selMode; selSet.clear(); renderList(); } },
  { t: 'Razvrsti: najnovejši', fn: () => { S.sort = 'new'; saveS(); renderList(); } },
  { t: 'Razvrsti: najstarejši', fn: () => { S.sort = 'old'; saveS(); renderList(); } },
  { t: 'Razvrsti: po imenu', fn: () => { S.sort = 'name'; saveS(); renderList(); } },
  { t: 'Uvozi zvočno datoteko', fn: importAudio },
  { t: 'Pomoč: kaj kje je', fn: helpDlg },
  { t: syOn() ? 'Profil (' + SY.st.email + ')' : 'Prijava / profil', fn: accountDlg },
  { t: 'Nastavitve', fn: settingsDlg }
]);
$('#list-search').onclick = () => { const q = $('#list-q'); q.hidden = !q.hidden; if (!q.hidden) q.focus(); else { q.value = ''; FS.rq = ''; renderList(); } };
$('#list-q').oninput = e => { FS.rq = e.target.value.trim(); renderList(); };
$('#sel-cancel').onclick = () => { selMode = false; selSet.clear(); renderList(); };
$('#sel-del').onclick = async () => {
  if (!selSet.size) return;
  if (!await confirmD('Izbriši posnetke', `Izbrišem ${selSet.size} posnetkov? Tega ni mogoče razveljaviti.`, 'Izbriši')) return;
  for (const id of selSet) { if (P.id === id) { clearAudio(); P.id = null; } await DB.del(id); }
  selMode = false; selSet.clear(); toast('Izbrisano.'); renderList();
};

/* ================= SNEMANJE ================= */
const screenSilent = () => toast('Zvok zaslona je tih. Preveri, ali se zvok res predvaja in da si pri deljenju označila »Deli zvok«.', 7000);
const silentWarn = () => toast('Mikrofon daje samo tišino. Morda ga uporablja druga aplikacija (klic, glasovno sporočilo) ali je izklopljen.', 7000);
function nextName(all) {
  let n = 0; all.forEach(m => { const x = /^Posnetek (\d+)$/.exec(m.name); if (x) n = Math.max(n, +x[1]); });
  return 'Posnetek ' + String(n + 1).padStart(3, '0');
}
async function enterRec() { if (R.state === 'idle') R.name = nextName(await DB.all()); updRec(); inv(); }
function updRec() {
  const st = R.state, main = $('#rec-main');
  $('#rec-name').textContent = R.name;
  main.innerHTML = st === 'rec' ? ic('pause') : '<i></i>'; main.classList.toggle('rec', st !== 'rec');
  const pl = $('#rec-play'); pl.classList.toggle('hide', st === 'idle'); pl.disabled = st === 'rec';
  $('#rec-right').textContent = st === 'idle' ? 'Seznam' : 'Shrani';
  $('#rec-seek').style.display = st === 'pause' ? 'flex' : 'none';
  $('#rec-bm').disabled = st === 'idle'; $('#rec-bm').style.visibility = st === 'idle' ? 'hidden' : 'visible';
  let h = '';
  if (st === 'idle') h = 'Tapni rdeči gumb za začetek snemanja.';
  else if (st === 'rec') h = Cap.kind === 'mic' ? 'Snemam …' : '● Snemam zvok zaslona …';
  else h = R.pos < R.pcm.dur - 0.05 ? `Snemanje se bo nadaljevalo od ${fmt(R.pos, true)}. Kar je po tem, se zamenja.` : 'Premor. Če si se zmotil, povleci valovanje nazaj ali tapni »5 s nazaj«.';
  $('#rec-hint').textContent = h;
  const sr = $('#rec-src'); sr.style.display = st === 'idle' ? 'grid' : 'none';
  $$('#rec-src .chip').forEach(b => { b.classList.toggle('on', b.dataset.s === S.recSrc); b.classList.toggle('off', b.dataset.s !== 'mic' && !SCREEN_OK()); });
  const sh = $('#rec-srchint'); sh.style.display = st === 'idle' ? 'block' : 'none';
  sh.textContent = S.recSrc === 'mic' ? 'Posname tvoj glas iz mikrofona. Za Zoom ali video izberi »' + (window.Android ? 'Zvok telefona' : 'Zvok računalnika') + '«.' : NATSCREEN() ? 'Posname zvok videov, spletnih predavanj in drugih aplikacij. Zvoka klicev (Zoom, WhatsApp) Android ne dovoli. Ob začetku potrdi dovoljenje.' + (S.recSrc === 'both' ? ' Zraven se posname še tvoj mikrofon.' : '')
    : 'Ob začetku izberi zaslon ali zavihek in označi »Deli zvok«. Za Zoom izberi »Cel zaslon« ali zavihek s predavanjem.' + (S.recSrc === 'both' ? ' Zraven se posname še tvoj mikrofon.' : '');
  audioUI();
}
$$('#rec-src .chip').forEach(b => { b.onclick = () => { const v = b.dataset.s; if (v !== 'mic' && !SCREEN_OK()) { toast(IOS ? 'iPhone ne dovoli snemanja zvoka drugih aplikacij (omejitev Applea). Uporabi mikrofon ali Android.' : 'Ta naprava ne podpira snemanja zvoka zaslona.', 4500); return; } S.recSrc = v; saveS(); updRec(); }; });
async function recMain() {
  if (R.state === 'rec') { recPause(); return; }
  if (S.recSrc !== 'mic') pipOpen();
  const tt = setTimeout(() => toast(S.recSrc === 'mic' ? 'Čakam na mikrofon …' : 'Čakam na dovoljenje za zvok zaslona …', 3000), 600);
  try { await recBegin(); } catch (e) { pipClose(); micError(e); } finally { clearTimeout(tt); }
}
async function recBegin() {
  audio.pause();
  const rate = R.pcm ? R.pcm.rate : S.rate;
  await Cap.open(rate, S.recSrc);
  if (!R.pcm) { R.pcm = new Pcm(Cap.rate); R.bm = []; R.pos = 0; }
  else {
    if (Cap.rate !== R.pcm.rate) throw new Error('Vzorčna frekvenca naprave se ne ujema s posnetkom.');
    if (R.pos < R.pcm.dur - 0.001) { R.pcm.truncate(Math.round(R.pos * R.pcm.rate)); R.bm = R.bm.filter(b => b <= R.pos); }
  }
  R.takeStart = R.pcm.dur; R.state = 'rec';
  Cap.on = f => R.pcm.append(f);
  Cap.onmute = () => { if (R.state === 'rec') { recPause(); toast(Cap.kind === 'mic' ? 'Mikrofon je bil prekinjen – snemanje je v premoru.' : 'Deljenje zvoka zaslona se je ustavilo – snemanje je v premoru.', 4500); } };
  Cap.watch(Cap.kind === 'mic' ? silentWarn : screenSilent); Cap.live = true; wake(true); updRec(); inv();
}
function recPause() {
  if (R.state !== 'rec') return;
  Cap.live = false; R.state = 'pause'; R.pos = R.pcm.dur; wake(false); updRec(); inv();
}
async function recPlay() {
  if (R.state !== 'pause') return;
  if (aOwner === 'R' && !audio.paused) { audio.pause(); return; }
  if (aOwner !== 'R' || R.audKey !== R.pcm.len) { setAudio('R', wavBlob(R.pcm)); R.audKey = R.pcm.len; }
  audio.defaultPlaybackRate = 1; audio.playbackRate = 1;
  audio.currentTime = R.pos >= R.pcm.dur - 0.1 ? Math.max(0, R.pcm.dur - 8) : R.pos;
  try { await audio.play(); } catch (e) { }
}
async function recSave() {
  if (R.state === 'rec') recPause();
  if (!R.pcm || R.pcm.dur < 0.3) { toast('Posnetek je prekratek.'); return; }
  const name = await promptD('Shrani posnetek', R.name); if (name == null) return;
  const meta = { id: uid(), name, created: Date.now(), dur: R.pcm.dur, rate: R.pcm.rate, bookmarks: R.bm.slice(), size: R.pcm.len * 2, subject: FS.rec || '' };
  try { await DB.put(meta, R.pcm.buf.slice(0, R.pcm.len).buffer); } catch (e) { toast('Shranjevanje ni uspelo (premalo prostora?).', 5000); return; }
  recReset(); toast('Posnetek shranjen.'); go('#list', true);
}
function recReset() { pipClose(); Cap.close(); R.state = 'idle'; R.pcm = null; R.pos = 0; R.bm = []; wake(false); if (aOwner === 'R') clearAudio(); }
function guardRec() {
  dlg('Snemanje še poteka', '<p>Posnetka še nisi shranil.</p>', [
    { t: 'Nadaljuj' }, { t: 'Zavrži', fn: () => { recReset(); go('#list', true); } }, { t: 'Shrani', fn: recSave }
  ], { modal: true });
}
$('#rec-main').onclick = recMain;
$('#rec-play').onclick = recPlay;
$('#rec-right').onclick = () => { if (R.state === 'idle') go('#list', true); else recSave(); };
$('#rec-back').onclick = () => { if (R.state === 'idle') back('#list'); else guardRec(); };
$('#rec-name').onclick = async () => { if (R.state === 'idle') return; const n = await promptD('Ime posnetka', R.name, 'V redu'); if (n != null) { R.name = n; updRec(); } };
$('#rec-more').onclick = () => menu([
  { t: 'Pomoč: kaj kje je', fn: helpDlg },
  { t: syOn() ? 'Profil (' + SY.st.email + ')' : 'Prijava / profil', fn: accountDlg },
  { t: 'Nastavitve', fn: settingsDlg },
  ...(R.state !== 'idle' ? [{ t: 'Zavrži posnetek', cls: 'danger', fn: async () => { if (await confirmD('Zavrži posnetek', 'Posnetek bo izgubljen.', 'Zavrži')) { recReset(); go('#list', true); } } }] : [])
]);
$('#rec-bm').onclick = () => { if (R.state === 'idle') return; const t = R.state === 'rec' ? R.pcm.dur : R.pos; R.bm.push(t); R.bm.sort((a, b) => a - b); toast('Zaznamek pri ' + fmt(t, false)); inv(); };
$('#rec-b5').onclick = () => { R.pos = clamp(R.pos - 5, 0, R.pcm.dur); if (aOwner === 'R' && !audio.paused) audio.currentTime = R.pos; updRec(); inv(); };
$('#rec-f5').onclick = () => { R.pos = clamp(R.pos + 5, 0, R.pcm.dur); if (aOwner === 'R' && !audio.paused) audio.currentTime = R.pos; updRec(); inv(); };
bindScrub($('#rec-wave'), {
  enabled: () => R.state === 'pause', get: () => R.pos, pps: () => PPS,
  set: v => { R.pos = clamp(v, 0, R.pcm.dur); }, start: () => audio.pause(), end: () => updRec()
});
function renderRec() {
  const st = R.state;
  if (st === 'rec') R.pos = R.pcm.dur;
  else if (st === 'pause' && aOwner === 'R' && !audio.paused) R.pos = audio.currentTime;
  const t = st === 'idle' ? 0 : R.pos;
  $('#rec-time').textContent = fmt(t, true);
  drawWave($('#rec-wave'), {
    pcm: R.pcm || EMPTY, t, pps: PPS, bm: R.bm,
    redFrom: st === 'rec' ? R.takeStart : null,
    fadeFrom: st === 'pause' && R.pcm && R.pos < R.pcm.dur - 0.01 ? R.pos : null
  });
  if (st === 'pause' && dragging) $('#rec-hint').textContent = `Snemanje se bo nadaljevalo od ${fmt(R.pos, true)}.`;
}

/* ================= PREDVAJALNIK ================= */
async function enterPlay(id) {
  if (!await loadTrack(id)) { toast('Posnetka ni mogoče odpreti.'); go('#list', true); return; }
  $('#pl-name').textContent = P.meta.name; updPlay(); try { ptBuild(); } catch (e) { } inv();
}
function updPlay() {
  $('#pl-spd-v').textContent = 'x' + P.speed.toFixed(1);
  const l = P.loop; $('#pl-rep').classList.toggle('on', l.a != null);
  $('#pl-rep-l').textContent = l.a == null ? 'Ponovi' : l.b == null ? 'A → …' : 'A – B';
  $('#pl-skip').classList.toggle('on', P.skip);
  $('#pl-total').textContent = P.pcm ? 'Skupaj ' + fmt(P.pcm.dur, true) : '';
  audioUI();
}
const plOK = () => P.id && aOwner === 'P';
$('#pl-back').onclick = () => back('#list');
$('#pl-play').onclick = () => {
  if (!plOK()) return;
  if (audio.paused) { if (audio.currentTime >= P.pcm.dur - 0.05) audio.currentTime = 0; audio.play().catch(() => { }); } else audio.pause();
};
$('#pl-b5').onclick = () => { if (plOK()) { audio.currentTime = Math.max(0, audio.currentTime - 5); inv(); } };
$('#pl-f5').onclick = () => { if (plOK()) { audio.currentTime = Math.min(P.pcm.dur, audio.currentTime + 5); inv(); } };
$('#pl-rep').onclick = () => {
  if (!plOK()) return; const l = P.loop, t = audio.currentTime;
  if (l.a == null) { l.a = t; l.b = null; l.on = false; toast('Točka A nastavljena. Tapni še enkrat za točko B.', 3000); }
  else if (l.b == null) { if (t <= l.a + 0.3) { toast('Točka B naj bo za točko A.'); return; } l.b = t; l.on = true; audio.currentTime = l.a; if (audio.paused) audio.play().catch(() => { }); toast('Ponavljam odsek A – B.'); }
  else { P.loop = { a: null, b: null, on: false }; toast('Ponavljanje izklopljeno.'); }
  updPlay(); inv();
};
$('#pl-spd').onclick = () => menu([0.5, 0.75, 1, 1.25, 1.5, 1.75, 2].map(v => ({ t: 'x' + v.toFixed(2).replace(/0$/, '') + (v === P.speed ? '  ✓' : ''), fn: () => { P.speed = v; applySpeed(); updPlay(); } })));
$('#pl-skip').onclick = () => { P.skip = !P.skip; toast(P.skip ? 'Tišina se preskoči.' : 'Preskakovanje tišine izklopljeno.'); updPlay(); };
$('#pl-bm').onclick = async () => {
  if (!plOK()) return; const t = audio.currentTime, b = P.meta.bookmarks || (P.meta.bookmarks = []);
  b.push(t); b.sort((x, y) => x - y); await DB.put(P.meta); toast('Zaznamek pri ' + fmt(t, false)); inv();
};
$('#pl-edit').onclick = () => { if (P.id) go('#edit/' + P.id); };
$('#pl-more').onclick = () => {
  if (!plOK()) return;
  menu([
    { t: 'Preimenuj', fn: async () => { const n = await promptD('Preimenuj', P.meta.name, 'V redu'); if (n != null) { P.meta.name = n; await DB.put(P.meta); $('#pl-name').textContent = n; mediaMeta(n); } } },
    { t: 'Naredi zapiske (AI)', fn: () => noteFromRec(P.meta) },
    { t: 'Predmet: ' + (P.meta.subject || 'brez'), fn: async () => { const sj = await subjectPick(P.meta.subject); if (sj !== undefined) { P.meta.subject = sj; await DB.put(P.meta); toast('Predmet nastavljen.'); } } },
    { t: 'Deli / izvozi (WAV)', fn: () => exportWav(P.meta, P.pcm) },
    { t: 'Zaznamki (' + (P.meta.bookmarks || []).length + ')', fn: bmDlg },
    { t: 'Podrobnosti', fn: detailsDlg },
    { t: 'Izbriši', cls: 'danger', fn: async () => { if (await confirmD('Izbriši posnetek', `»${P.meta.name}« bo izbrisan.`, 'Izbriši')) { const id = P.id; clearAudio(); P.id = null; await DB.del(id); toast('Izbrisano.'); go('#list', true); } } }
  ]);
};
function bmDlg() {
  const b = P.meta.bookmarks || [];
  const w = document.createElement('div');
  if (!b.length) w.innerHTML = '<p>Ni zaznamkov. Med predvajanjem tapni »Zaznamek«.</p>';
  b.forEach((t, i) => {
    const r = document.createElement('div'); r.className = 'bmitem';
    r.innerHTML = `<button class="go">${fmt(t, true)}</button><button class="ibtn del" aria-label="Izbriši">${ic('trash')}</button>`;
    $('.go', r).onclick = () => { audio.currentTime = t; closeDlg(); inv(); };
    $('.del', r).onclick = async () => { b.splice(i, 1); await DB.put(P.meta); closeDlg(); bmDlg(); inv(); };
    w.append(r);
  });
  dlg('Zaznamki', w, [{ t: 'Zapri' }]);
}
function detailsDlg() {
  const m = P.meta;
  dlg('Podrobnosti', `<table><tr><td>Ime</td><td>${esc(m.name)}</td></tr><tr><td>Datum</td><td>${dstr(m.created)} ${tstr(m.created)}</td></tr><tr><td>Dolžina</td><td>${fmt(m.dur, true)}</td></tr><tr><td>Oblika</td><td>WAV, mono, 16-bit, ${m.rate} Hz</td></tr><tr><td>Velikost</td><td>${mb(m.dur * m.rate * 2)}</td></tr></table>`, [{ t: 'Zapri' }]);
}
const blobB64 = b => new Promise((res, rej) => { const r = new FileReader(); r.onload = () => res(String(r.result).split(',')[1] || ''); r.onerror = rej; r.readAsDataURL(b); });
async function saveBlob(blob, fname, mime) {
  if (window.Android && Android.saveBegin) {
    try {
      if (!Android.saveBegin(fname, mime)) throw new Error('begin');
      const CH = 3 * 256 * 1024;
      for (let o = 0; o < blob.size; o += CH) { if (!Android.saveChunk(await blobB64(blob.slice(o, o + CH)))) throw new Error('chunk'); }
      Android.saveEnd(); toast('Shranjeno v mapo Prenosi: ' + fname, 5000); return true;
    } catch (e) { try { Android.saveAbort(); } catch (_) { } toast('Izvoz ni uspel.', 4000); return false; }
  }
  try {
    const file = new File([blob], fname, { type: mime });
    if (!DESK && navigator.canShare && navigator.canShare({ files: [file] })) { await navigator.share({ files: [file], title: fname }); return true; }
  } catch (e) { if (e && e.name === 'AbortError') return false; }
  const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = fname; document.body.append(a); a.click();
  setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 5000); toast('Datoteka je v mapi Prenosi.'); return true;
}
const safeName = n => String(n).replace(/[\\/:*?"<>|]+/g, '_').trim() || 'zapisek';
function exportWav(meta, pcm) { return saveBlob(wavBlob(pcm), safeName(meta.name) + '.wav', 'audio/wav'); }
bindScrub($('#pl-wave'), {
  enabled: plOK, get: () => audio.currentTime, pps: () => PPS,
  set: v => { audio.currentTime = clamp(v, 0, P.pcm.dur); },
  start() { this._w = !audio.paused; audio.pause(); }, end() { if (this._w) audio.play().catch(() => { }); }
});
bindMini($('#pl-mini'), { enabled: plOK, dur: () => P.pcm.dur, set: v => { audio.currentTime = v; } });
function renderPlay() {
  if (!plOK()) return;
  const t = audio.currentTime;
  $('#pl-time').textContent = fmt(t, true);
  drawWave($('#pl-wave'), { pcm: P.pcm, t, pps: PPS, bm: P.meta.bookmarks, loop: P.loop });
  drawMini($('#pl-mini'), { pcm: P.pcm, pos: t, bm: P.meta.bookmarks });
  try { ptTick(t); } catch (e) { }
}

/* ================= UREJANJE ================= */
const selFull = () => E.selA <= 0.005 && E.selB >= E.pcm.dur - 0.005;
const resetSel = () => { E.selA = 0; E.selB = E.pcm.dur; };
async function enterEdit(id) {
  const meta = await DB.meta(id), ab = meta && await DB.pcm(id);
  if (!ab) { toast('Posnetka ni mogoče odpreti.'); go('#list', true); return; }
  audio.pause();
  Object.assign(E, { id, meta, pcm: new Pcm(meta.rate, new Int16Array(ab)), pos: 0, bm: (meta.bookmarks || []).slice(), undo: [], zoom: 1, changed: false, recording: false, ov: null, ver: 0, audVer: -1, discard: false });
  resetSel(); updEdit(); inv();
}
function updEdit() {
  const rec = E.recording, main = $('#ed-rec');
  main.innerHTML = rec ? ic('pause') : '<i></i>'; main.classList.toggle('rec', !rec);
  $('#ed-undo').disabled = rec || !E.undo.length;
  ['#ed-a', '#ed-b', '#ed-del', '#ed-trim', '#ed-zi', '#ed-zo'].forEach(s => { $(s).disabled = rec; });
  $('#ed-play').disabled = rec; $('#ed-save').disabled = rec;
  $('#ed-total').textContent = E.pcm ? 'Skupaj ' + fmt(E.pcm.dur, true) : '';
  $('#ed-mode').innerHTML = S.ovMode === 'cut' ? 'Prepis: <b>izbriše vse po posnetem</b>' : 'Prepis: <b>obdrži preostanek</b>';
  $('#ed-hint').textContent = rec ? 'Snemam prepis … tapni za konec.' : 'Povleci valovanje na mesto napake in tapni rdeči gumb: snemanje prepiše posnetek od tam.';
  audioUI();
}
function pushUndo() { E.undo.push({ pcm: E.pcm, bm: E.bm.slice(), pos: E.pos }); if (E.undo.length > 5) E.undo.shift(); }
function edChanged() { E.changed = true; E.ver++; resetSel(); updEdit(); inv(); }
function edDelete() {
  if (E.recording) return;
  if (selFull()) { toast('Najprej označi del: nastavi začetek in konec.'); return; }
  const r = E.pcm.rate, a = Math.round(E.selA * r), b = Math.round(E.selB * r), s = E.pcm.samples();
  if (b - a < 1) return; audio.pause(); pushUndo();
  const out = new Int16Array(s.length - (b - a)); out.set(s.subarray(0, a)); out.set(s.subarray(b), a);
  const A = E.selA, B = E.selB, d = B - A;
  E.bm = E.bm.filter(x => x < A || x >= B).map(x => x >= B ? x - d : x);
  E.pcm = new Pcm(r, out); E.pos = A; edChanged(); toast('Izbrisano ' + fmt(d, true));
}
function edTrim() {
  if (E.recording) return;
  if (selFull()) { toast('Najprej označi del, ki ga želiš obdržati.'); return; }
  const r = E.pcm.rate, a = Math.round(E.selA * r), b = Math.round(E.selB * r);
  if (b - a < 1) return; audio.pause(); pushUndo();
  const A = E.selA, B = E.selB;
  E.bm = E.bm.filter(x => x >= A && x < B).map(x => x - A);
  E.pcm = new Pcm(r, E.pcm.samples().slice(a, b)); E.pos = 0; edChanged(); toast('Obrezano.');
}
function edUndo() {
  if (E.recording || !E.undo.length) return;
  audio.pause(); const u = E.undo.pop();
  E.pcm = u.pcm; E.bm = u.bm; E.pos = clamp(u.pos, 0, E.pcm.dur); E.ver++; E.changed = E.undo.length > 0; resetSel(); updEdit(); inv();
}
async function edRecToggle() {
  if (E.recording) { edRecStop(); return; }
  audio.pause();
  const tt = setTimeout(() => toast('Čakam na mikrofon …', 3000), 600);
  try { await Cap.open(E.pcm.rate); if (Cap.rate !== E.pcm.rate) throw new Error('Vzorčna frekvenca naprave se ne ujema s posnetkom.'); } catch (e) { clearTimeout(tt); micError(e); return; }
  clearTimeout(tt);
  pushUndo();
  const pcm = E.pcm.clone(); E.pcm = pcm;
  const n = clamp(Math.round(E.pos * pcm.rate), 0, pcm.len);
  E.ov = { n, tail: pcm.buf.slice(n, pcm.len), t0: n / pcm.rate };
  pcm.truncate(n); E.recording = true;
  Cap.on = f => pcm.append(f);
  Cap.onmute = () => { if (E.recording) { edRecStop(); toast('Mikrofon je bil prekinjen.', 3500); } };
  Cap.watch(silentWarn); Cap.live = true; wake(true); updEdit(); inv();
}
function edRecStop() {
  if (!E.recording) return;
  Cap.live = false; E.recording = false; wake(false);
  const pcm = E.pcm, r = pcm.rate, n = E.ov.n, got = pcm.len - n, tail = E.ov.tail, t0 = E.ov.t0;
  if (got < r * 0.15) { const u = E.undo.pop(); E.pcm = u.pcm; E.pos = u.pos; E.ov = null; toast('Posnetek je prekratek – nič ni spremenjeno.'); updEdit(); inv(); return; }
  const t1 = t0 + got / r;
  if (S.ovMode === 'keep' && tail.length > got) {
    const a = new Int16Array(pcm.len + tail.length - got); a.set(pcm.samples()); a.set(tail.subarray(got), pcm.len);
    E.pcm = new Pcm(r, a); E.bm = E.bm.filter(x => x < t0 || x > t1);
  } else { E.bm = E.bm.filter(x => x <= t0); }
  E.pos = t1; E.ov = null; edChanged(); toast('Prepis dodan. Preveri s predvajanjem.');
}
async function edPlay() {
  if (E.recording) return;
  if (aOwner === 'E' && !audio.paused) { audio.pause(); return; }
  if (aOwner !== 'E' || E.audVer !== E.ver) { setAudio('E', wavBlob(E.pcm)); E.audVer = E.ver; }
  audio.defaultPlaybackRate = 1; audio.playbackRate = 1;
  audio.currentTime = E.pos >= E.pcm.dur - 0.05 ? 0 : E.pos;
  try { await audio.play(); } catch (e) { }
}
function edSave() {
  if (E.recording) return;
  if (!E.undo.length) { toast('Ni sprememb.'); back('#play/' + E.id); return; }
  dlg('Shrani spremembe', '<p>Kako naj shranim urejeni posnetek?</p>', [
    { t: 'Prekliči' }, { t: 'Kot nov', fn: () => saveEdit(true) }, { t: 'Prepiši original', fn: () => saveEdit(false) }
  ]);
}
async function saveEdit(asNew) {
  const pcm = E.pcm;
  const meta = asNew ? { id: uid(), name: E.meta.name + ' (urejeno)', created: Date.now() } : { ...E.meta };
  Object.assign(meta, { dur: pcm.dur, rate: pcm.rate, size: pcm.len * 2, bookmarks: E.bm.slice() }); delete meta.tr; delete meta.trA;
  try { await DB.put(meta, pcm.buf.slice(0, pcm.len).buffer); } catch (e) { toast('Shranjevanje ni uspelo (premalo prostora?).', 5000); return; }
  E.changed = false; E.discard = true; if (aOwner === 'P' || aOwner === 'E') { clearAudio(); P.id = null; }
  toast(asNew ? 'Shranjeno kot nov posnetek.' : 'Posnetek je prepisan.'); go('#play/' + meta.id, true);
}
function guardEdit() {
  dlg('Neshranjene spremembe', '<p>Spremembe bodo izgubljene, če ne shraniš.</p>', [
    { t: 'Nadaljuj' }, { t: 'Zavrži', fn: () => { E.discard = true; back('#play/' + E.id); } }, { t: 'Shrani', fn: edSave }
  ], { modal: true });
}
$('#ed-back').onclick = () => { if (E.recording) return; if (E.changed) guardEdit(); else back('#play/' + E.id); };
$('#ed-undo').onclick = edUndo;
$('#ed-del').onclick = edDelete; $('#ed-trim').onclick = edTrim;
$('#ed-a').onclick = () => { E.selA = E.pos; if (E.selB <= E.selA + 0.01) E.selB = E.pcm.dur; inv(); };
$('#ed-b').onclick = () => { E.selB = E.pos; if (E.selA >= E.selB - 0.01) E.selA = 0; inv(); };
$('#ed-zi').onclick = () => { E.zoom = clamp(E.zoom * 2, 1 / 16, 8); inv(); };
$('#ed-zo').onclick = () => { E.zoom = clamp(E.zoom / 2, 1 / 16, 8); inv(); };
$('#ed-rec').onclick = edRecToggle; $('#ed-play').onclick = edPlay; $('#ed-save').onclick = edSave;
$('#ed-mode').onclick = () => { S.ovMode = S.ovMode === 'cut' ? 'keep' : 'cut'; saveS(); updEdit(); };
bindScrub($('#ed-wave'), {
  enabled: () => !E.recording, get: () => E.pos, pps: () => PPS * E.zoom,
  set: v => { E.pos = clamp(v, 0, E.pcm.dur); }, start: () => audio.pause()
});
bindMini($('#ed-mini'), { enabled: () => !E.recording, dur: () => E.pcm.dur, set: v => { audio.pause(); E.pos = v; } });
function renderEdit() {
  if (!E.pcm) return;
  if (E.recording) E.pos = E.pcm.dur;
  else if (aOwner === 'E' && !audio.paused) E.pos = audio.currentTime;
  const t = E.pos, full = selFull();
  $('#ed-time').textContent = fmt(t, true);
  drawWave($('#ed-wave'), {
    pcm: E.pcm, t, pps: PPS * E.zoom, bm: E.bm, redFrom: E.recording ? E.ov.t0 : null,
    sel: E.recording ? null : [E.selA, E.selB], selPartial: !full
  });
  drawMini($('#ed-mini'), { pcm: E.pcm, pos: t, bm: E.bm, sel: [E.selA, E.selB], selPartial: !full });
}

/* ================= usmerjanje ================= */
let hashNow = '#list', histOK = true, lastTab = 'list';
const WIDE = () => document.documentElement.classList.contains('wide');
const openArg = () => { const [n, a] = (hashNow || '').slice(1).split('/'); return { n, a }; };
function renderSide() { return lastTab === 'notes' ? renderNotes() : renderList(); }
function showScreens() {
  const isSide = cur === 'list' || cur === 'notes', side = isSide ? cur : lastTab, wide = WIDE();
  $$('.screen').forEach(s => { const n = s.id.slice(2); s.classList.toggle('on', n === cur || (wide && (n === side || (isSide && n === 'home')))); });
  $('#tabs').hidden = !(isSide || cur === 'ai' || wide);
  $$('#tabs button').forEach(b => { const tb = b.dataset.tab; b.classList.toggle('on', wide ? (tb === side || (cur === 'ai' && tb === 'ai')) : tb === cur); });
}
const mqWide = window.matchMedia('(min-width: 900px) and (min-height: 480px)');
function applyLayout() {
  const w = mqWide.matches, root = document.documentElement;
  if (root.classList.contains('wide') === w) return;
  root.classList.toggle('wide', w);
  showScreens(); if (w) renderSide(); inv();
}
try { mqWide.addEventListener('change', applyLayout); } catch (e) { mqWide.addListener(applyLayout); }
function go(h, replace) {
  try { if (replace) history.replaceState({ d: depth }, '', h); else { history.pushState({ d: depth + 1 }, '', h); depth++; } } catch (e) { histOK = false; }
  hashNow = h; route();
}
function back(fb) { if (depth > 0 && histOK) history.back(); else go(fb, true); }
window.addEventListener('popstate', e => { depth = (e.state && e.state.d) || 0; hashNow = location.hash || '#list'; route(); });
function leave(name, target) {
  hideMenu(); closeDlg(); camClose();
  if (name === 'ai') aiLeave();
  if (name === 'note') noteLeave();
  if (name === 'rec') { Cap.close(); wake(false); if (aOwner === 'R') clearAudio(); }
  if (name === 'edit') { Cap.close(); wake(false); clearAudio(); P.id = null; E.pcm = null; E.undo = []; E.recording = false; }
  if (name === 'play' && target !== 'list') audio.pause();
  if (name === 'list') { selMode = false; selSet.clear(); }
}
function route() {
  const h = (hashNow || '#list').slice(1), [name, arg] = h.split('/');
  const target = ['list', 'notes', 'ai', 'note', 'cards', 'rec', 'play', 'edit'].includes(name) ? name : 'list';
  if (cur === 'rec' && target !== 'rec' && R.state !== 'idle') { go('#rec'); guardRec(); return; }
  if (cur === 'edit' && target !== 'edit' && (E.changed || E.recording) && !E.discard) { go('#edit/' + E.id); guardEdit(); return; }
  if (target === cur && (target === 'rec' || target === 'edit' || (target === 'play' && arg === P.id))) { inv(); return; }
  leave(cur, target); cur = target;
  if (target === 'list' || target === 'notes') lastTab = target;
  showScreens();
  if (target === 'list') renderList();
  else if (target === 'notes') renderNotes();
  else {
    if (WIDE()) renderSide();
    if (target === 'note') enterNote(arg);
    else if (target === 'cards') enterCards(arg);
    else if (target === 'rec') enterRec();
    else if (target === 'play') enterPlay(arg);
    else if (target === 'edit') enterEdit(arg);
    else if (target === 'ai') enterAi();
  }
  audioUI(); inv();
}
function frame() {
  requestAnimationFrame(frame);
  if (!(dirty || dragging || R.state === 'rec' || E.recording || !audio.paused)) return;
  dirty = false; audioTick();
  if (cur === 'rec') renderRec(); else if (cur === 'play') renderPlay(); else if (cur === 'edit') renderEdit(); else renderListProg();
}
window.addEventListener('resize', inv);
let bgNote = false;
document.addEventListener('visibilitychange', () => {
  if (document.hidden) {
    const svc = !!(window.Android && Android.recService && S.bg !== false) || (Cap.kind !== 'mic' && !!Cap.mode);   // zvok zaslona teče tudi, ko je okno zakrito (Zoom, predavanje)   // storitev v ospredju: snemanje teče naprej
    if (!svc) {
      if (R.state === 'rec') { recPause(); bgNote = true; }
      if (E.recording) { edRecStop(); bgNote = true; }
    }
  } else { if (bgNote) { bgNote = false; toast('Snemanje je bilo ustavljeno, ker si zapustil aplikacijo.', 4500); } inv(); }
});
window.addEventListener('beforeunload', e => { if (R.state !== 'idle' || E.changed) { e.preventDefault(); e.returnValue = ''; } });
window.addEventListener('error', e => { toast('Napaka: ' + e.message, 5000); });
window.addEventListener('unhandledrejection', e => { toast('Napaka: ' + ((e.reason && e.reason.message) || e.reason), 5000); });


/* plavajoče okno »Snemam zvok zaslona« (Chrome na računalniku): ostane nad Zoomom ali predavanjem, da veš, da snemanje deluje */
const PIP = { w: null, tick: 0 };
const PIP_CSS = 'html,body{margin:0;height:100%;background:#1f2937;font:600 14px/1.2 system-ui,sans-serif;color:#fff}#p{display:flex;align-items:center;gap:10px;height:100%;padding:0 14px;box-sizing:border-box}#p i{flex:none;width:12px;height:12px;border-radius:50%;background:#ef4444;animation:b 1.1s infinite}#p.pa i{background:#9ca3af;animation:none}#p span{flex:1;min-width:0;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}#p b{font-variant-numeric:tabular-nums;font-weight:600;opacity:.85}#p em{flex:none;display:block;width:34px;height:7px;border-radius:4px;background:rgba(255,255,255,.2);overflow:hidden}#p u{display:block;height:100%;width:0;background:#34d399;transition:width .25s}#p button{flex:none;border:0;border-radius:8px;background:#374151;color:#fff;font:600 13px system-ui,sans-serif;padding:7px 10px;cursor:pointer}@keyframes b{50%{opacity:.25}}';
async function pipOpen() {
  if (PIP.w || window.Android || !(window.documentPictureInPicture && documentPictureInPicture.requestWindow)) return;
  try {
    const w = await documentPictureInPicture.requestWindow({ width: 330, height: 64 });
    if (PIP.w) { try { w.close(); } catch (e) { } return; }
    PIP.w = w; const d = w.document;
    d.title = 'Snemam zvok zaslona';
    const st = d.createElement('style'); st.textContent = PIP_CSS; d.head.append(st);
    d.body.innerHTML = '<div id="p"><i></i><span id="t">Snemam zvok zaslona</span><b id="tm">00:00</b><em><u id="lv"></u></em><button id="pb">Premor</button></div>';
    d.getElementById('pb').onclick = () => { recMain(); };
    w.addEventListener('pagehide', () => { if (PIP.w === w) { PIP.w = null; clearInterval(PIP.tick); } });
    clearInterval(PIP.tick); PIP.tick = setInterval(pipUpd, 400); pipUpd();
  } catch (e) { PIP.w = null; }
}
function pipUpd() {
  const w = PIP.w; if (!w) return;
  try {
    const d = w.document, rec = R.state === 'rec';
    d.getElementById('p').className = rec ? '' : 'pa';
    d.getElementById('t').textContent = rec ? 'Snemam zvok zaslona' : 'Premor';
    d.getElementById('tm').textContent = fmt(R.pcm ? R.pcm.dur : 0);
    d.getElementById('pb').textContent = rec ? 'Premor' : 'Nadaljuj';
    let pk = 0; if (R.pcm) { const a = R.pcm.peaks, n = a.length; for (let i = Math.max(0, n - 6); i < n; i++) if (a[i] > pk) pk = a[i]; }
    d.getElementById('lv').style.width = Math.round(Math.min(1, pk * 3) * 100) + '%';
  } catch (e) { PIP.w = null; clearInterval(PIP.tick); }
}
function pipClose() { clearInterval(PIP.tick); const w = PIP.w; PIP.w = null; try { w && w.close(); } catch (e) { } }
/* naslov okna kaže, da zajem teče (viden tudi v opravilni vrstici) */
setInterval(() => {
  const t = R.state === 'rec' && !!Cap.mode && Cap.kind !== 'mic' ? '● Snemam zvok zaslona – SnemalniZapiski' : 'SnemalniZapiski';
  if (document.title !== t) document.title = t;
}, 500);
