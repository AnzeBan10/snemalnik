/* ================= ZAPISKI: seznam ================= */
async function renderNotes() {
  let all = await DB.notes();
  if (FS.note) all = all.filter(n => n.subject === FS.note);
  if (FS.nq) { const q = FS.nq.toLowerCase(); all = all.filter(n => (n.title + ' ' + n.md + ' ' + n.transcript).toLowerCase().includes(q)); }
  all.sort((a, b) => b.updated - a.updated);
  chipsRow($('#notes-chips'), FS.note, v => { FS.note = v; renderNotes(); });
  const el = $('#notes-list'); el.innerHTML = '';
  if (!all.length) el.innerHTML = FS.note || FS.nq ? '<div class="empty">Ni zadetkov.</div>' : '<div class="empty">Še ni zapiskov.<br>Tapni + spodaj: zapiske lahko narediš iz posnetka, fotografije ali ročno.</div>';
  all.forEach(n => {
    const oa = openArg(), d = document.createElement('div'); d.className = 'nitem' + (oa.n === 'note' && oa.a === n.id ? ' open' : ''); d.dataset.id = n.id;
    const pv = mdPlain(n.md || n.transcript || '').replace(/\s+/g, ' ').slice(0, 110);
    d.innerHTML = `<div class="nt">${esc(n.title || 'Zapisek')}</div><div class="np">${esc(pv) || '<i>prazno</i>'}</div>` +
      `<div class="sub"><span>${dstr(n.updated)}</span>${n.subject ? '<span class="tag">' + esc(n.subject) + '</span>' : ''}${n.transcript ? ic('mic') : ''}${n.imgs && n.imgs.length ? ic('cam') : ''}${n.cards && n.cards.length ? ic('cards') : ''}</div>`;
    d.onclick = () => go('#note/' + n.id);
    el.append(d);
  });
}
$('#notes-search').onclick = () => { const q = $('#notes-q'); q.hidden = !q.hidden; if (!q.hidden) q.focus(); else { q.value = ''; FS.nq = ''; renderNotes(); } };
$('#notes-q').oninput = e => { FS.nq = e.target.value.trim(); renderNotes(); };
$('#notes-more').onclick = () => menu([{ t: 'Nastavitve', fn: settingsDlg }, { t: 'Pomoč: kaj kje je', fn: helpDlg }, { t: syOn() ? 'Profil (' + SY.st.email + ')' : 'Prijava / profil', fn: accountDlg }, { t: 'Varnostna kopija zapiskov', fn: backupDlg }]);
$('#notes-add').onclick = () => menu([
  { t: 'Prazen zapisek', fn: newBlankNote },
  { t: 'Iz posnetka (govor → zapiski)', fn: pickRecForNote },
  { t: 'Fotografiraj zapiske', fn: () => { if (!aiProv()) { aiSetupDlg('Za pretvorbo fotografij v zapiske potrebuješ brezplačen Google (Gemini) ključ.'); return; } camOpen(noteFromImages); } },
  { t: 'Fotografije iz galerije', fn: async () => { const f = await pickFile('image/*', true); if (f.length) noteFromImages(f); } }
]);
async function newBlankNote() { const n = newNote({ subject: FS.note }); await DB.putNote(n); go('#note/' + n.id); }
async function pickRecForNote() {
  const all = (await DB.all()).sort((a, b) => b.created - a.created);
  if (!all.length) { toast('Najprej posnemi kaj v zavihku Posnetki.'); return; }
  listDlg('Izberi posnetek', all.slice(0, 40).map(m => ({ t: m.name, s: dstr(m.created) + ' · ' + fmt(m.dur, false) + (m.tr ? ' · prepisano' : ''), fn: () => noteFromRec(m) })), 'Prekliči');
}

/* ================= ZAPISEK ================= */
const N = { id: null, note: null, view: 'notes', edit: false, dirty: false, timer: 0 };
async function enterNote(id) {
  const n = await DB.note(id);
  if (!n) { toast('Zapiska ni mogoče odpreti.'); go('#notes', true); return; }
  n.cards = n.cards || []; n.imgs = n.imgs || [];
  Object.assign(N, { id, note: n, view: n.md || !n.transcript ? 'notes' : 'tr', edit: !n.md && !n.transcript && !n.imgs.length, dirty: false });
  renderNote();
}
function noteTouch() { N.note.updated = Date.now(); N.dirty = true; clearTimeout(N.timer); N.timer = setTimeout(saveNoteNow, 500); }
async function saveNoteNow() { clearTimeout(N.timer); if (!N.dirty || !N.note) return; N.dirty = false; try { await DB.putNote(N.note); } catch (e) { toast('Shranjevanje zapiska ni uspelo.', 4000); } }
function noteLeave() { saveNoteNow(); ttsStop(); }
function renderNote() {
  const n = N.note; if (!n) return;
  $('#nt-title').textContent = n.title || 'Zapisek';
  const hasTr = !!n.transcript, hasImg = n.imgs.length > 0, nc = n.cards.length;
  if (N.view === 'tr' && !hasTr) N.view = 'notes';
  if (N.view === 'img' && !hasImg) N.view = 'notes';
  const seg = $('#nt-seg'); seg.innerHTML = '';
  [['notes', 'Zapiski', 1], ['tr', 'Prepis', hasTr], ['cards', 'Kartice' + (nc ? ' (' + nc + ')' : ''), 1], ['img', 'Slike', hasImg]].forEach(([v, l, show]) => {
    if (!show) return; const b = document.createElement('button'); b.textContent = l; b.className = N.view === v ? 'on' : '';
    b.onclick = () => { saveNoteNow(); N.view = v; N.edit = false; ttsStop(); renderNote(); }; seg.append(b);
  });
  const ed = $('#nt-edit'); ed.style.visibility = N.view === 'notes' || N.view === 'tr' ? 'visible' : 'hidden'; ed.textContent = N.edit ? 'Končano' : 'Uredi';
  $('#nt-tools').hidden = !(N.edit && N.view === 'notes');
  const body = $('#nt-body'); body.innerHTML = '';
  if (N.view === 'notes' || N.view === 'tr') {
    const key = N.view === 'notes' ? 'md' : 'transcript';
    if (N.edit) {
      const ta = document.createElement('textarea'); ta.id = 'nt-ta'; ta.value = n[key] || '';
      ta.placeholder = key === 'md' ? 'Piši zapiske … Uporabi gumbe zgoraj za naslove, alineje in krepko.' : 'Prepis govora';
      ta.oninput = () => { n[key] = ta.value; noteTouch(); };
      body.append(ta); if (!n[key]) setTimeout(() => ta.focus(), 100);
    } else if (key === 'md') body.innerHTML = '<div class="md">' + (n.md ? mdHtml(n.md) : '<p class="mute">Zapisek je prazen. Tapni »Uredi« ali ✨ AI.</p>') + '</div>';
    else body.innerHTML = '<div class="md">' + n.transcript.split(/\n{2,}/).map(p => '<p>' + esc(p).replace(/\n/g, '<br>') + '</p>').join('') + '</div>';
    if (key === 'transcript' && !N.edit && n.recId) {   // prepis je povezan s posnetkom: poslušaj ga, rumeno je označeno, kje si
      DB.meta(n.recId).then(m => { if (!m || N.view !== 'tr' || N.note !== n) return; const b = document.createElement('button'); b.className = 'sbtn wide'; b.style.margin = '0 0 10px'; b.textContent = '▶ Poslušaj posnetek (označeno, kje si)'; b.onclick = () => go('#play/' + n.recId); body.prepend(b); }).catch(() => { });
    }
  } else if (N.view === 'cards') renderCardsList(body);
  else { const w = document.createElement('div'); w.className = 'imgs'; n.imgs.forEach(u => { const im = document.createElement('img'); im.src = u; w.append(im); }); body.append(w); }
  if (N.view === 'notes' && !N.edit && n.md) { try { narrMount(body); } catch (e) { } }
  if (N.view === 'notes' && !N.edit && n.md) { const ab = document.createElement('button'); ab.className = 'sbtn wide'; ab.id = 'nt-addmat'; ab.style.marginTop = '14px'; ab.innerHTML = ic('plus') + ' Dodaj gradivo temu zapisku'; ab.onclick = addMatMenu; body.append(ab); }
  updTts();
}
$('#nt-back').onclick = () => back('#notes');
$('#nt-edit').onclick = () => { N.edit = !N.edit; if (!N.edit) saveNoteNow(); renderNote(); };
$('#nt-title').onclick = async () => { const v = await promptD('Naslov zapiska', N.note.title, 'V redu'); if (v != null) { N.note.title = v; noteTouch(); saveNoteNow(); $('#nt-title').textContent = v; } };
$('#nt-more').onclick = () => {
  const n = N.note;
  menu([
    { t: 'Predmet: ' + (n.subject || 'brez'), fn: async () => { const s = await subjectPick(n.subject); if (s !== undefined) { n.subject = s; noteTouch(); saveNoteNow(); toast('Predmet nastavljen.'); } } },
    ...(n.recId ? [{ t: 'Poslušaj posnetek', fn: async () => { if (await DB.meta(n.recId)) go('#play/' + n.recId); else toast('Posnetek je bil izbrisan.'); } }] : []),
    { t: 'Jezik zapiska (branje): ' + LANGS[noteLang(n)].name, fn: () => setTimeout(() => menu(Object.entries(LANGS).map(([k, v]) => ({ t: v.name + (noteLang(n) === k ? ' ✓' : ''), fn: () => { n.lang = k; noteTouch(); saveNoteNow(); toast('Jezik zapiska: ' + v.name + '. Beri zdaj z ' + (k === 'sl' ? 'slovenskim' : v.adj + 'im') + ' glasom.', 3500); } }))), 50) },
    { t: 'Kopiraj besedilo', fn: async () => { try { await navigator.clipboard.writeText(n.md || n.transcript || ''); toast('Kopirano.'); } catch (e) { toast('Kopiranje ni uspelo.'); } } },
    { t: 'Izbriši zapisek', cls: 'danger', fn: async () => { if (await confirmD('Izbriši zapisek', `»${n.title}« bo izbrisan.`, 'Izbriši')) { N.dirty = false; await DB.delNote(n.id); N.note = null; toast('Izbrisano.'); go('#notes', true); } } }
  ]);
};
/* orodna vrstica za oblikovanje */
function mdTool(kind) {
  const ta = $('#nt-ta'); if (!ta) return;
  const v = ta.value, a = ta.selectionStart, b = ta.selectionEnd;
  if (kind === 'b' || kind === 'i') { const m = kind === 'b' ? '**' : '*', sel = v.slice(a, b) || 'besedilo'; ta.setRangeText(m + sel + m, a, b, 'select'); }
  else if (kind === 't') { ta.setRangeText('\n\n| Pojem | Razlaga |\n|---|---|\n|  |  |\n\n', a, b, 'end'); }
  else {
    const pre = { h1: '# ', h2: '## ', ul: '- ', ol: '1. ', q: '> ' }[kind], ls = v.lastIndexOf('\n', a - 1) + 1, le = v.indexOf('\n', a) < 0 ? v.length : v.indexOf('\n', a);
    const line = v.slice(ls, le).replace(/^(#{1,6}\s+|[-*+]\s+|\d+[.)]\s+|>\s*)/, '');
    ta.setRangeText(pre + line, ls, le, 'end');
  }
  ta.dispatchEvent(new Event('input')); ta.focus();
}
$$('#nt-tools button').forEach(b => { b.onmousedown = e => e.preventDefault(); b.onclick = () => mdTool(b.dataset.k); });

/* AI nad zapiskom */
function aiGuard() { if (!aiProv()) { aiSetupDlg('Za to potrebuješ brezplačen Google (Gemini) ključ.'); return false; } return true; }
$('#nt-ai').onclick = () => {
  if (!aiGuard()) return; const n = N.note, it = [{ t: 'Dodaj gradivo (slike, posnetek, besedilo)', fn: addMatMenu }];
  if (n.transcript) it.push({ t: 'Naredi zapiske iz prepisa', fn: redoFromTranscript });
  it.push({ t: 'Naredi kartice za učenje', fn: genCards });
  if (n.md) {
    it.push({ t: 'Pogovor z AI o zapisku', fn: aiAsk });
    it.push({ t: 'Dodaj povzetek', fn: genSummary });
    it.push({ t: 'Popravi pravopis in slog', fn: () => aiEdit('Popravi pravopis, slovnico in slog, vsebine pa ne spreminjaj.') });
    it.push({ t: 'Moje navodilo …', fn: aiCustom });
  }
  if (n.prev != null) it.push({ t: 'Razveljavi zadnjo AI spremembo', fn: () => { const t = n.md; n.md = n.prev; n.prev = t; noteTouch(); saveNoteNow(); N.view = 'notes'; renderNote(); toast('Razveljavljeno.'); } });
  menu(it);
};
/* spremeni zapisek (tudi če je uporabnik medtem odprl drugo stran): odprt zapisek se osveži, sicer se samo shrani */
function noteApply(n, fn, view) {
  const live = N.note && N.note.id === n.id ? N.note : null, t = live || n;
  fn(t); t.updated = Date.now();
  if (live && cur === 'note') { N.dirty = true; saveNoteNow(); if (view) N.view = view; N.edit = false; renderNote(); }
  else DB.putNote(t).catch(() => toast('Shranjevanje zapiska ni uspelo.', 4000));
  return t;
}
function setMd(n, md, bg, extra) {
  const t = noteApply(n, t => { t.prev = t.md; t.md = md; if (!t.title || t.title === 'Nov zapisek' || t.title === 'Zapiski s fotografij') t.title = titleOf(md) || t.title; if (extra) extra(t); }, 'notes');
  try { narrAuto(t); } catch (e) { }
}
async function redoFromTranscript() {
  const n = N.note, o = await styleDlg({ title: 'Zapiski iz prepisa', kind: 'text', subject: n.subject, lang: noteLang(n) }); if (!o) return;
  const ui = busy('Pišem zapiske …');
  try { const md = await aiNotes({ ...o, text: n.transcript, signal: ui.signal }); const bg = ui.end(); setMd(n, md, bg, t => { t.subject = o.subject; t.lang = o.lang; }); jobSay(bg, 'Zapiski so pripravljeni.', '#note/' + n.id, false); }
  catch (e) { const bg = ui.end(); aiFail(e, '', bg); }
}
async function aiEdit(inst) {
  const n = N.note, ui = busy('AI ureja zapiske …');
  try {
    /* navodilo je lahko prevod: jezik zapiska sledi vsebini */
    const md = cleanMd(await aiCall([{ text: 'Spodaj so zapiski v Markdownu. Navodilo: ' + inst + '\nVrni CELOTNE popravljene zapiske v istem Markdown formatu.\n\n=== ZAPISKI ===\n' + n.md }], { sys: aiSys(noteLang(n)), signal: ui.signal }));
    const bg = ui.end(); setMd(n, md, bg, t => { t.lang = detectLang(md, noteLang(n)); }); jobSay(bg, 'Končano. Razveljavi: ✨ AI → Razveljavi.', '#note/' + n.id, false, 4000);
  } catch (e) { const bg = ui.end(); aiFail(e, '', bg); }
}
function aiAsk() { aiFromNote(N.note.id); }
function aiCustom() {
  const inp = document.createElement('textarea'); inp.className = 'txt'; inp.rows = 4; inp.placeholder = 'npr. Dodaj primere. / Prevedi v angleščino. / Skrajšaj na pol.';
  dlg('Navodilo za AI', inp, [{ t: 'Prekliči' }, { t: 'Izvedi', fn: () => { const v = inp.value.trim(); if (v) aiEdit(v); } }]);
  setTimeout(() => inp.focus(), 80);
}
async function genSummary() {
  const n = N.note, ui = busy('Pišem povzetek …');
  try {
    const t = cleanMd(await aiCall([{ text: 'Napiši povzetek spodnjih zapiskov v 3–5 alinejah (vsaka ena kratka poved), v istem jeziku kot zapiski. Vrni SAMO alineje, ki se začnejo z "- ".\n\n' + n.md }], { sys: aiSys(noteLang(n)), signal: ui.signal }));
    const lines = n.md.split('\n'), k = lines.findIndex(l => /^#\s/.test(l)), hd = { it: 'Riassunto', en: 'Summary' }[noteLang(n)] || 'Povzetek', ins = '\n## ' + hd + '\n' + t + '\n';
    const md = k >= 0 ? [...lines.slice(0, k + 1), ins, ...lines.slice(k + 1)].join('\n') : '## ' + hd + '\n' + t + '\n\n' + n.md;
    const bg = ui.end(); setMd(n, md, bg); jobSay(bg, 'Povzetek je dodan.', '#note/' + n.id, false);
  } catch (e) { const bg = ui.end(); aiFail(e, '', bg); }
}
async function genCards() {
  const n = N.note;
  if (!n.md && !n.transcript) { toast('Zapisek je prazen.'); return; }
  if (n.cards.length && !await confirmD('Nove kartice', 'Obstoječe kartice bodo zamenjane.', 'Zamenjaj')) return;
  const ui = busy('Pripravljam kartice za učenje …');
  try { const cards = await aiCards(n, ui.signal), bg = ui.end(); noteApply(n, t => { t.cards = cards; }, bg ? null : 'cards'); jobSay(bg, 'Pripravljeno: ' + pl(cards.length, 'kartica', 'kartici', 'kartice', 'kartic') + '.', '#note/' + n.id, false); }
  catch (e) { const bg = ui.end(); aiFail(e, '', bg); }
}

/* izvoz, deljenje, branje */
$('#nt-word').onclick = () => {
  const n = N.note, w = document.createElement('div');
  w.innerHTML = '<label class="chk"><input type="checkbox" checked disabled><span>Zapiski</span></label>' +
    (n.cards.length ? `<label class="chk"><input type="checkbox" id="wd-c"><span>Kartice za učenje (${n.cards.length})</span></label>` : '') +
    (n.transcript ? `<label class="chk"><input type="checkbox" id="wd-t" ${n.md ? '' : 'checked'}><span>Prepis govora</span></label>` : '');
  dlg('Izvozi v Word', w, [{ t: 'Prekliči' }, { t: 'Izvozi', fn: async () => { const c = $('#wd-c', w), t = $('#wd-t', w), blob = makeDocx(n, { cards: c && c.checked, transcript: t && t.checked }); await saveBlob(blob, safeName(n.title) + '.docx', blob.type); } }]);
};
$('#nt-share').onclick = () => { const n = N.note; shareText(n.title + '\n\n' + mdPlain(n.md || n.transcript || ''), n.title); };
let ttsOn = false;
function ttsStop() { ttsCancel(); ttsOn = false; updTts(); try { hlEnd(); } catch (e) { } try { narrPause(); } catch (e) { } }
function updTts() { const b = $('#nt-tts'); if (b) { b.innerHTML = ic(ttsOn ? 'stop' : 'speaker') + '<span>' + (ttsOn ? 'Ustavi' : 'Preberi') + '</span>'; } }
$('#nt-tts').onclick = async () => {
  if (ttsOn) { ttsStop(); return; }
  try { narrPause(); } catch (e) { }
  if (!ttsAvail()) { toast('Branje na glas na tej napravi ni na voljo.'); return; }
  const n = N.note, lg = N.view === 'tr' ? detectLang(n.transcript, noteLang(n)) : noteLang(n), text = ttsClean(N.view === 'tr' ? n.transcript : (n.md || n.transcript || ''), lg);
  if (!text.trim()) { toast('Ni besedila za branje.'); return; }
  ttsOn = true; updTts(); try { hlBegin(text); } catch (e) { }
  const r = await ttsSay(text, lg);
  if (r !== 'cancel') { ttsOn = false; updTts(); try { hlEnd(); } catch (e) { } ttsFail(r, lg); }
};

/* ================= KARTICE ================= */
function renderCardsList(body) {
  const n = N.note, top = document.createElement('div'); top.className = 'cbar';
  top.innerHTML = `<button class="sbtn" id="cl-study" ${n.cards.length ? '' : 'disabled'}>${ic('cards')} Učenje</button><button class="sbtn" id="cl-add">${ic('plus')} Kartica</button><button class="sbtn" id="cl-ai">${ic('spark')} Z AI</button>`;
  body.append(top);
  $('#cl-study', top).onclick = () => go('#cards/' + n.id);
  $('#cl-add', top).onclick = () => cardDlg(null);
  $('#cl-ai', top).onclick = () => { if (aiGuard()) genCards(); };
  if (!n.cards.length) { const e = document.createElement('div'); e.className = 'empty'; e.textContent = 'Še ni kartic. Dodaj jih ročno ali jih naredi z AI.'; body.append(e); return; }
  n.cards.forEach((c, k) => {
    const d = document.createElement('div'); d.className = 'card-i';
    d.innerHTML = `<div class="cq">${esc(c.q)}</div><div class="ca">${esc(c.a)}</div>`;
    d.onclick = () => cardDlg(k); body.append(d);
  });
}
function cardDlg(k) {
  const n = N.note, c = k == null ? { q: '', a: '' } : n.cards[k], w = document.createElement('div');
  w.innerHTML = '<label class="l">Vprašanje</label><textarea class="txt" id="cd-q" rows="3"></textarea><label class="l">Odgovor</label><textarea class="txt" id="cd-a" rows="3"></textarea>';
  $('#cd-q', w).value = c.q; $('#cd-a', w).value = c.a;
  const save = () => { const q = $('#cd-q', w).value.trim(), a = $('#cd-a', w).value.trim(); if (!q || !a) { toast('Izpolni vprašanje in odgovor.'); return; } if (k == null) n.cards.push({ q, a }); else n.cards[k] = { q, a }; noteTouch(); saveNoteNow(); renderNote(); };
  dlg(k == null ? 'Nova kartica' : 'Kartica', w, [{ t: 'Prekliči' }, ...(k != null ? [{ t: 'Izbriši', fn: () => { n.cards.splice(k, 1); noteTouch(); saveNoteNow(); renderNote(); } }] : []), { t: 'Shrani', fn: save }]);
}
const C = { note: null, q: [], flip: false, total: 0, known: 0 };
async function enterCards(id) {
  const n = N.note && N.note.id === id ? N.note : await DB.note(id);
  if (!n || !(n.cards || []).length) { toast('Ni kartic.'); go('#note/' + id, true); return; }
  C.note = n; C.q = n.cards.map((_, k) => k).sort(() => Math.random() - 0.5); C.total = C.q.length; C.known = 0; C.flip = false; renderCard();
}
function renderCard() {
  const el = $('#cd-card'), n = C.note, done = !C.q.length;
  $('#cd-prog').textContent = `Znam: ${C.known} od ${C.total}`;
  $('#cd-btns').hidden = done; $('#cd-again').hidden = !done;
  if (done) { el.className = 'fcard done'; el.innerHTML = '<div class="cq">Odlično!</div><div class="ch">Vse kartice znaš.</div>'; return; }
  const c = n.cards[C.q[0]];
  el.className = 'fcard' + (C.flip ? ' back' : '');
  el.innerHTML = `<div class="ch">${C.flip ? 'Odgovor' : 'Vprašanje'}</div><div class="cq">${esc(C.flip ? c.a : c.q)}</div><div class="ch">${C.flip ? '' : 'Tapni za odgovor'}</div>`;
}
$('#cd-card').onclick = () => { if (C.q.length) { C.flip = !C.flip; renderCard(); } };
$('#cd-yes').onclick = () => { C.q.shift(); C.known++; C.flip = false; renderCard(); };
$('#cd-no').onclick = () => { C.q.push(C.q.shift()); C.flip = false; renderCard(); };
$('#cd-again').onclick = () => { C.q = C.note.cards.map((_, k) => k).sort(() => Math.random() - 0.5); C.known = 0; C.flip = false; renderCard(); };
$('#cd-back').onclick = () => back('#note/' + (C.note ? C.note.id : ''));

/* ================= NASTAVITVE ================= */
function settingsDlg() {
  listDlg('Nastavitve', [
    { t: 'Snemanje in mikrofon', s: S.micName ? 'Mikrofon: ' + S.micName : 'Kakovost, izbira mikrofona', fn: recSettings },
    { t: 'Umetna inteligenca (AI)', s: S.gkey ? 'Gemini ključ je nastavljen' : 'Ključ še ni nastavljen', fn: aiSettings },
    { t: 'Glas za branje', s: voiceName(), fn: voiceDlg },
    { t: 'Predmeti', s: S.subjects.length ? S.subjects.join(', ') : 'Razvrščanje posnetkov in zapiskov', fn: subjectsDlg },
    { t: 'Profil in sinhronizacija', s: syOn() ? SY.st.email + ' · ' + syStatus() : 'Isti zapiski in Gemini ključ na vseh napravah', fn: accountDlg },
    { t: 'Varnostna kopija zapiskov', s: 'Izvoz in uvoz', fn: backupDlg },
    { t: 'Pomoč: kaj kje je', s: 'kratka navodila', fn: helpDlg },
    { t: 'Video: kako dobiš AI ključ', s: 'navodilo v 1 minuti', fn: videoDlg },
    { t: 'Namesti in deli', s: 'povezave in QR kode za prijatelje', fn: installDlg },
    { t: 'Preveri posodobitve', s: 'različica ' + APP_VER, fn: updMenu },
    { t: 'O aplikaciji in zasebnosti', fn: aboutDlg }
  ]);
}
function recSettings() {
  const w = document.createElement('div');
  w.innerHTML = `<label class="l">Kakovost snemanja</label><select class="txt" id="st-rate"><option value="16000">Nizka (16 kHz) – majhne datoteke</option><option value="24000">Standardna (24 kHz) – priporočeno</option><option value="44100">Visoka (44,1 kHz)</option></select>
  <label class="chk"><input type="checkbox" id="st-wake"> <span>Med snemanjem naj zaslon ostane prižgan</span></label>
  <label class="chk"><input type="checkbox" id="st-bg"> <span>Snemaj tudi ob ugasnjenem zaslonu ali v drugi aplikaciji</span></label>
  <label class="chk"><input type="checkbox" id="st-ns"> <span>Zmanjšaj šum ozadja</span></label>
  <label class="chk"><input type="checkbox" id="st-agc"> <span>Samodejna glasnost</span></label>
  <label class="l">Mikrofon</label><button class="sbtn wide" id="st-mic"></button>
  <div id="st-mode-w"><label class="l">Način snemanja</label><select class="txt" id="st-mode"><option value="auto">Samodejno (priporočeno)</option><option value="browser">Samo prek brskalnika</option><option value="n1">Android: običajni mikrofon</option><option value="n6">Android: prepoznava govora</option><option value="n9">Android: neobdelan zvok</option><option value="n5">Android: kamkorder</option><option value="n7">Android: klic</option></select></div>
  <button class="sbtn wide" id="st-test" style="margin-top:10px">Test mikrofona</button>
  <p class="hint" style="text-align:left;padding:10px 0 0" id="st-info"></p>
  <p class="hint" style="text-align:left;padding:6px 0">Posnetki so shranjeni samo v tej aplikaciji. Če aplikacijo odstraniš, jih izgubiš – pomembne izvozi (Predvajalnik → Več → Deli).</p>`;
  dlg('Snemanje in mikrofon', w, [{ t: 'Zapri' }]);
  const g = s => $(s, w);
  g('#st-rate').value = String(S.rate); g('#st-wake').checked = !!S.wake; g('#st-bg').checked = S.bg !== false; g('#st-ns').checked = S.ns !== false; g('#st-agc').checked = S.agc !== false;
  g('#st-rate').onchange = () => { S.rate = +g('#st-rate').value; saveS(); toast('Velja za nove posnetke.'); };
  g('#st-wake').onchange = () => { S.wake = g('#st-wake').checked; saveS(); };
  g('#st-bg').onchange = () => { S.bg = g('#st-bg').checked; saveS(); };
  g('#st-ns').onchange = () => { S.ns = g('#st-ns').checked; saveS(); };
  g('#st-agc').onchange = () => { S.agc = g('#st-agc').checked; saveS(); };
  g('#st-mic').textContent = (S.micId || S.micNat) ? (S.micName || 'Izbran mikrofon') : 'Samodejno (privzeti mikrofon)';
  g('#st-mic').onclick = () => { closeDlg(); micDlg(); };
  g('#st-test').onclick = () => { closeDlg(); micTest(); };
  g('#st-mode-w').hidden = !NAT(); g('#st-mode').value = S.micMode || 'auto';
  g('#st-mode').onchange = () => { S.micMode = g('#st-mode').value; saveS(); Cap.close(); toast('Velja za naslednje snemanje.'); };
  try { navigator.storage.estimate().then(e => { g('#st-info').textContent = 'Porabljeno: ' + mb(e.usage || 0) + (e.quota ? ' od približno ' + mb(e.quota) : '') + (DB.ok ? '' : ' · shranjevanje ni na voljo'); }); } catch (e) { }
}
async function micDlg() {
  if (NAT() && S.micMode !== 'browser') {
    let l = []; try { l = JSON.parse(Android.micDevices()); } catch (e) { }
    const items = [{ t: 'Samodejno (privzeti mikrofon)', s: !S.micNat ? '✓' : '', fn: () => { S.micNat = 0; S.micName = ''; saveS(); Cap.close(); toast('Mikrofon: samodejno'); recSettings(); } }];
    l.forEach(d => { const nm = devName(d); items.push({ t: nm, s: S.micNat === d.id ? '✓' : '', fn: () => { S.micNat = d.id; S.micName = nm; saveS(); Cap.close(); toast('Mikrofon: ' + nm); recSettings(); } }); });
    listDlg('Izberi mikrofon', items, 'Nazaj'); return;
  }
  let devs = [];
  try {
    if (!navigator.mediaDevices) throw new Error('no');
    let l = await navigator.mediaDevices.enumerateDevices(); l = l.filter(d => d.kind === 'audioinput');
    if (l.length && !l[0].label) { const st = await timedGum({ audio: true }); st.getTracks().forEach(t => t.stop()); l = (await navigator.mediaDevices.enumerateDevices()).filter(d => d.kind === 'audioinput'); }
    devs = l;
  } catch (e) { toast('Seznama mikrofonov ni mogoče pridobiti.'); recSettings(); return; }
  const items = [{ t: 'Samodejno (privzeti mikrofon)', s: !S.micId ? '✓' : '', fn: () => { S.micId = ''; S.micName = ''; saveS(); toast('Mikrofon: samodejno'); recSettings(); } }];
  devs.forEach((d, k) => items.push({ t: d.label || 'Mikrofon ' + (k + 1), s: S.micId === d.deviceId ? '✓' : '', fn: () => { S.micId = d.deviceId; S.micName = d.label || 'Mikrofon ' + (k + 1); saveS(); toast('Mikrofon: ' + S.micName); recSettings(); } }));
  listDlg('Izberi mikrofon', items, 'Nazaj');
}
const DEVT = { 15: 'vgrajeni mikrofon', 3: 'žične slušalke z mikrofonom', 4: 'žične slušalke', 7: 'Bluetooth', 11: 'USB', 22: 'USB slušalke', 18: 'telefonija', 1: 'ušesna slušalka' };
const devName = d => (DEVT[d.type] || 'vhod') + (d.name && d.name !== 'null' ? ' – ' + d.name : '');

/* Test mikrofona: pokaže, kaj točno ne dela */
function micTest() {
  const w = document.createElement('div');
  w.innerHTML = `<p class="hint" style="text-align:left;padding:0 0 8px">Preverim, ali telefon da mikrofon aplikaciji. Med testom naj mikrofona ne uporablja nobena druga aplikacija.</p>
  <pre class="diag" id="mt-out">Preizkušam …</pre>
  <button class="sbtn wide" id="mt-copy" style="margin-top:8px">Kopiraj rezultat</button><button class="sbtn wide" id="mt-again" style="margin-top:8px">Preizkusi znova</button>`;
  dlg('Test mikrofona', w, [{ t: 'Zapri' }]);
  const out = $('#mt-out', w), L = []; let busyRun = false;
  const add = t => { L.push(t); out.textContent = L.join('\n'); };
  const MODE = ['običajen', 'zvonjenje', 'v klicu', 'komunikacija'];
  const run = async () => {
    if (busyRun) return; busyRun = true; L.length = 0; out.textContent = 'Preizkušam …';
    try { Cap.close(); } catch (e) { }
    let nOk = '', bOk = false;
    add('Način: ' + (NAT() ? 'aplikacija za Android' : 'brskalnik') + ' · ' + location.protocol);
    if (NAT()) {
      const j = await new Promise(res => { const t = setTimeout(() => { window.onMicProbe = null; res(null); }, 15000); window.onMicProbe = x => { clearTimeout(t); window.onMicProbe = null; res(x); }; try { Android.micProbe(); } catch (e) { clearTimeout(t); res(null); } });
      let r = null; try { r = JSON.parse(j); } catch (e) { }
      if (!r || r.fatal) add('Android test ni uspel' + (r && r.fatal ? ': ' + r.fatal : '.'));
      else {
        add('Telefon: ' + r.model + ' · Android SDK ' + r.sdk);
        add('Dovoljenje za mikrofon: ' + (r.perm ? 'da' : 'NE – dovoli v nastavitvah telefona'));
        add('Zvočni način: ' + (MODE[r.mode] || r.mode) + (r.mode > 1 ? ' (telefon je morda v klicu)' : ''));
        add('Mikrofon izklopljen v sistemu: ' + (r.muted ? 'DA' : 'ne'));
        add('Druga snemanja zdaj: ' + (r.others.length ? r.others.join(', ') : 'nobenega'));
        add('Vhodne naprave: ' + (r.devices.length ? r.devices.map(devName).join('; ') : 'nobene'));
        (r.tests || []).forEach(t => { add((t.ok ? '✓ ' : '✗ ') + t.src + ': ' + t.msg + (t.peak > 0 ? ' (glasnost ' + t.peak + ')' : '')); if (t.ok && !nOk) nOk = t.src; });
      }
    }
    try {
      const st = await getMic(), tr = st.getAudioTracks()[0]; add('✓ Brskalnik: mikrofon odprt' + (tr && tr.label ? ' (' + tr.label + ')' : '')); bOk = true; st.getTracks().forEach(t => t.stop());
    } catch (e) { add('✗ Brskalnik: ' + (e.name || 'napaka') + (e.message ? ' – ' + e.message : '')); }
    add('');
    if (nOk || bOk) add('Rezultat: mikrofon deluje' + (nOk ? ' (Android: ' + nOk + ')' : ' (prek brskalnika)') + '. Če snemanje vseeno ne uspe, mi pošlji ta izpis.');
    else add('Rezultat: noben način ne deluje.\nPreveri: 1) Nastavitve → Zasebnost → Dostop do mikrofona mora biti vklopljen (tudi v hitrih nastavitvah). 2) Zapri aplikacije, ki lahko poslušajo (Google Asistent, snemalnik zaslona, klici, Messenger, WhatsApp glasovno sporočilo). 3) Nastavitve → Aplikacije → SnemalniZapiski → Dovoljenja → Mikrofon: Dovoli. 4) Ponovno zaženi telefon in zaženi test, preden odpreš drugo aplikacijo.');
    busyRun = false;
  };
  $('#mt-again', w).onclick = run;
  $('#mt-copy', w).onclick = () => copyText(L.join('\n'), 'Rezultat kopiran.');
  run();
}
function copyText(t, msg) {
  if (window.Android && Android.clipboardSet) { Android.clipboardSet(t); toast(msg || 'Kopirano.'); return; }
  try { navigator.clipboard.writeText(t).then(() => toast(msg || 'Kopirano.'), () => toast('Kopiranje ni uspelo.')); } catch (e) { toast('Kopiranje ni uspelo.'); }
}
async function pasteText() {
  if (window.Android && Android.clipboardGet) return String(Android.clipboardGet() || '');
  try { return await navigator.clipboard.readText(); } catch (e) { return ''; }
}
function aiSettings() {
  const w = document.createElement('div');
  w.innerHTML = `<p><b>Brezplačen Google Gemini</b><br><span class="hint" style="padding:0">govor → besedilo, fotografije → zapiski, kartice, vprašanja o zapiskih</span></p>
  <div id="ai-how"></div>
  <button class="sbtn wide" id="ai-open">Odpri Google AI Studio</button>
  <label class="l">Gemini ključ</label>
  <div class="row2"><input class="txt" id="ai-g" type="password" autocomplete="off" placeholder="AIza…"><button class="sbtn" id="ai-paste">Prilepi ključ</button></div>
  <p class="hint" style="text-align:left;padding:8px 0 0">Ne vklapljaj plačevanja (Billing): brez tega Google nikoli ne zaračuna. V brezplačni različici lahko Google poslano vsebino uporabi za izboljšanje svojih izdelkov, zato ne pošiljaj občutljivih podatkov. Ključ je shranjen v tej napravi; če imaš profil (Nastavitve → Profil), se šifriran prenese tudi na druge tvoje naprave.</p>
  <button class="sbtn wide" id="ai-test">Preizkusi ključ</button><div id="ai-res" class="hint" style="text-align:left;padding:6px 0"></div>
  <label class="l">Izbira modela</label><select class="txt" id="ai-pref"><option value="">Samodejno (priporočeno)</option><option value="fast">Hitri (Flash-Lite)</option><option value="pro">Najpametnejši (Pro; pogosto ni brezplačen)</option></select>
  <label class="l">Gemini model po meri (pusti prazno za samodejno izbiro)</label><input class="txt" id="ai-m" placeholder="gemini-flash-latest">
  <label class="l">Glas za branje na glas</label><select class="txt" id="ai-voice"><option value="auto">Slovenski glas v aplikaciji (priporočeno, brez interneta)</option><option value="gemini">Googlov glas Gemini (lepši, a dnevno omejen)</option><option value="device">Glas naprave</option></select>
  <button class="sbtn wide" id="ai-voice-pick" style="margin-top:8px">Izberi glas in ga poslušaj (3 Googlovi + Artur)</button>
  <button class="sbtn wide" id="ai-vtest" style="margin-top:8px">Preizkusi slovenski glas</button><div id="ai-vres" class="hint" style="text-align:left;padding:6px 0"></div>
  <label class="chk"><input type="checkbox" id="ai-nauto"><span>Samodejno naredi zvočno verzijo novih zapiskov</span></label>
  <label class="chk"><input type="checkbox" id="ai-nai"><span>AI besedilo za poslušanje naredi bolj tekoče</span></label>`;
  const key = v => { const m = /AIza[0-9A-Za-z_\-]{20,}/.exec(v || ''); return m ? m[0] : (v || '').trim(); };
  const apply = () => { S.gkey = key($('#ai-g', w).value); S.gmodel = $('#ai-m', w).value.trim(); S.gpref = $('#ai-pref', w).value; S.voice = $('#ai-voice', w).value || 'auto'; S.narrAuto = $('#ai-nauto', w).checked; S.narrAi = $('#ai-nai', w).checked; saveS(); };
  dlg('Umetna inteligenca (Gemini)', w, [{ t: 'Prekliči' }, { t: 'Shrani', fn: () => { apply(); toast(S.gkey ? 'Ključ je shranjen.' : 'Ključ ni vnesen.'); } }]);
  $('#ai-g', w).value = S.gkey; $('#ai-m', w).value = S.gmodel; $('#ai-pref', w).value = S.gpref || ''; $('#ai-voice', w).value = ['device', 'gemini'].includes(S.voice) ? S.voice : 'auto'; $('#ai-nauto', w).checked = S.narrAuto !== false; $('#ai-nai', w).checked = S.narrAi !== false;
  $('#ai-how', w).replaceWith(aiHowTo());
  $('#ai-open', w).onclick = aiSetupOpen;
  $('#ai-paste', w).onclick = async () => {
    const t = await pasteText(), k = key(t);
    if (/^AIza/.test(k)) { $('#ai-g', w).value = k; toast('Ključ prilepljen. Tapni »Preizkusi ključ«.'); }
    else toast('V odložišču ni ključa. Najprej ga kopiraj v Google AI Studio.', 4000);
  };
  $('#ai-voice-pick', w).onclick = () => { apply(); closeDlg(); voiceDlg(); };
  $('#ai-vtest', w).onclick = async () => { apply(); const res = $('#ai-vres', w); if (S.voice === 'gemini' && !S.gkey) { res.textContent = 'Za Googlov glas najprej vnesi Gemini ključ.'; return; } res.textContent = 'Preizkušam …'; res.textContent = await voiceTest(); };
  $('#ai-test', w).onclick = async () => {
    apply(); const res = $('#ai-res', w);
    if (!S.gkey) { res.textContent = 'Najprej vnesi ključ.'; return; }
    res.textContent = 'Preizkušam …';
    try { const meta = {}; await aiCall([{ text: 'Odgovori samo z besedo: V redu' }], { fast: true, meta }); res.textContent = 'Gemini: deluje ✓ (' + (meta.ms / 1000).toFixed(1) + ' s, ' + meta.model + ')'; }
    catch (e) { res.textContent = 'Gemini: ' + e.message; }
  };
}
function subjectsDlg() {
  const w = document.createElement('div');
  const draw = () => {
    w.innerHTML = S.subjects.length ? '' : '<p>Še ni predmetov. Predmeti (npr. Zgodovina, Anatomija) omogočajo, da posnetke in zapiske razvrstiš in hitro najdeš.</p>';
    S.subjects.forEach((s, k) => {
      const r = document.createElement('div'); r.className = 'bmitem';
      r.innerHTML = `<span style="flex:1;font-size:17px">${esc(s)}</span><button class="ibtn del" aria-label="Izbriši">${ic('trash')}</button>`;
      $('.del', r).onclick = async () => {
        if (!await confirmD('Izbriši predmet', `»${s}« bo odstranjen z vseh posnetkov in zapiskov (ti ostanejo).`, 'Izbriši')) { subjectsDlg(); return; }
        S.subjects.splice(k, 1); saveS();
        for (const m of await DB.all()) if (m.subject === s) { m.subject = ''; await DB.put(m); }
        for (const n of await DB.notes()) if (n.subject === s) { n.subject = ''; await DB.putNote(n); }
        if (FS.rec === s) FS.rec = ''; if (FS.note === s) FS.note = '';
        subjectsDlg();
      };
      w.append(r);
    });
  };
  draw();
  dlg('Predmeti', w, [{ t: 'Zapri', fn: () => { if (cur === 'list') renderList(); else if (cur === 'notes') renderNotes(); } }, { t: 'Dodaj', fn: async () => { const n = await promptD('Nov predmet', '', 'Dodaj'); if (n && !S.subjects.includes(n)) { S.subjects.push(n); saveS(); } subjectsDlg(); } }]);
}
function backupDlg() {
  listDlg('Varnostna kopija zapiskov', [
    { t: 'Izvozi vse zapiske', s: 'datoteka .json v mapi Prenosi', fn: async () => { const notes = await DB.notes(); if (!notes.length) { toast('Ni zapiskov.'); return; } const d = new Date(), blob = new Blob([JSON.stringify({ app: 'snemalnik', v: 1, exported: d.toISOString(), subjects: S.subjects, notes })], { type: 'application/json' }); await saveBlob(blob, `snemalnik-zapiski-${d.getFullYear()}-${p2(d.getMonth() + 1)}-${p2(d.getDate())}.json`, 'application/json'); } },
    { t: 'Uvozi iz kopije', s: 'izberi datoteko .json', fn: async () => {
      const f = (await pickFile('.json,application/json', false))[0]; if (!f) return;
      try {
        const j = JSON.parse(await f.text()); if (j.app !== 'snemalnik' || !Array.isArray(j.notes)) throw new Error('To ni varnostna kopija aplikacije SnemalniZapiski.');
        let add = 0; for (const n of j.notes) { if (!n || !n.id) continue; const old = await DB.note(n.id); if (!old || (n.updated || 0) > (old.updated || 0)) { await DB.putNote(n); add++; } }
        (j.subjects || []).forEach(s => { if (!S.subjects.includes(s)) S.subjects.push(s); }); saveS();
        toast('Uvoženih zapiskov: ' + add); if (cur === 'notes') renderNotes();
      } catch (e) { dlg('Uvoz ni uspel', '<p>' + esc(e.message || 'Datoteke ni mogoče prebrati.') + '</p>', [{ t: 'V redu' }]); }
    } }
  ]);
}
function aboutDlg() {
  dlg('O aplikaciji', `<p><b>SnemalniZapiski</b> – glasovni snemalnik in učni zapiski. Brez reklam in sledenja.</p>
  <p>Posnetki in zapiski so shranjeni samo na tem telefonu. Na internet gre le tisto, kar sama pošlješ AI-ju (govor, fotografije ali besedilo), in to samo Googlu (Gemini).</p>
  <p>Pomembne stvari občasno izvozi (posnetki: WAV, zapiski: Word ali varnostna kopija).</p>`, [{ t: 'Zapri' }]);
}

/* ===== začetni zaslon (široki zasloni) in namestitev na računalnik ===== */
$('#home-rec').onclick = () => go('#rec');
$('#home-note').onclick = newBlankNote;
$('#home-imp').onclick = importAudio;
$('#home-set').onclick = settingsDlg;
let deferredInstall = null;
window.addEventListener('beforeinstallprompt', e => { e.preventDefault(); deferredInstall = e; $('#home-inst').hidden = false; });
window.addEventListener('appinstalled', () => { deferredInstall = null; $('#home-inst').hidden = true; toast('Aplikacija je nameščena.'); });
$('#home-inst').onclick = async () => { if (!deferredInstall) return; deferredInstall.prompt(); try { await deferredInstall.userChoice; } catch (e) { } deferredInstall = null; $('#home-inst').hidden = true; };
