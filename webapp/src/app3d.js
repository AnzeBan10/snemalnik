/* ================= AI zavihek: pogovor z AI učiteljem ================= */
const CHAT_SYS = 'Si prijazen in potrpežljiv učitelj in mentor za učenje. Odgovarjaj v knjižni slovenščini s pravilnimi slovenskimi črkami (č, š, ž) in končnicami, razen če uporabnik piše v drugem jeziku. Bodi natančen in zvest podanemu viru; ničesar ne izmišljaj, če nečesa ne veš, to pošteno povej. Razlagaj jasno in kratko, po potrebi s primeri. Za oblikovanje uporabljaj Markdown: alineje (- ), oštevilčene sezname, **krepko** za ključne pojme in preproste tabele. Če je priložena slika, najprej natančno preberi besedilo na njej in ga ne popačuj. Če uporabnik želi preverjanje znanja ali kviz, postavi samo eno vprašanje naenkrat, počakaj na odgovor, ga oceni, razloži pravilni odgovor in šele nato nadaljuj.';
const A = { msgs: [], src: { k: 'none', id: '' }, pend: [], busy: false, ctl: null, waitKey: false, tried: '' };
(function loadChat() {
  try { const j = JSON.parse(localStorage.getItem('snem_chat') || 'null'); if (j && Array.isArray(j.msgs)) { A.msgs = j.msgs.filter(m => m && m.t).slice(-60); if (j.src) A.src = j.src; } } catch (e) { }
})();
function saveChat() {
  try { localStorage.setItem('snem_chat', JSON.stringify({ src: A.src, msgs: A.msgs.slice(-60).map(m => ({ r: m.r, t: m.t })) })); } catch (e) { }
}
const SUGG = ['Razloži mi snov preprosto', 'Naredi mi načrt učenja za teden dni', 'Pojasni to s primerom iz vsakdanjega življenja', 'Kakšne naloge bi lahko bile na izpitu?'];
const QUIZ_PROMPT = 'Preveri moje znanje: postavi mi vprašanja iz vira enega za drugim (samo eno naenkrat), počakaj na moj odgovor, ga oceni in razloži pravilni odgovor, nato postavi naslednje vprašanje.';

async function srcInfo() {
  if (A.src.k === 'note') { const n = await DB.note(A.src.id); if (n) return { label: n.title || 'Zapisek', text: '=== ZAPISEK: ' + (n.title || '') + ' ===\n' + (n.md || n.transcript || '') }; A.src = { k: 'none', id: '' }; }
  if (A.src.k === 'all') {
    const all = (await DB.notes()).sort((a, b) => b.updated - a.updated); let t = '', used = 0;
    for (const n of all) { const part = '=== ZAPISEK: ' + (n.title || '') + ' ===\n' + (n.md || n.transcript || '') + '\n\n'; if (t.length + part.length > 110000) break; t += part; used++; }
    return { label: 'vsi zapiski (' + used + ')', text: t };
  }
  return { label: '', text: '' };
}
function enterAi() { renderAi(A.msgs.length > 0); $('#ai-body').scrollTop = A.msgs.length ? 1e6 : 0; }
async function renderAi(scroll) {
  const body = $('#ai-body'), box = $('#ai-msgs'), empty = $('#ai-empty');
  const has = A.msgs.length > 0;
  empty.hidden = has; box.hidden = !has; if (!has) box.innerHTML = '';
  $('#ai-key').hidden = !!aiProv();
  if (has) {
    box.innerHTML = '';
    A.msgs.forEach((m, k) => {
      const d = document.createElement('div'); d.className = 'bub ' + m.r;
      if (m.r === 'm') {
        d.innerHTML = '<div class="md">' + mdHtml(m.t) + '</div><div class="bact"><button data-a="copy">Kopiraj</button><button data-a="note">Shrani kot zapisek</button></div>';
        $('[data-a=copy]', d).onclick = () => copyText(m.t, 'Kopirano.');
        $('[data-a=note]', d).onclick = async () => { const n = newNote({ title: titleOf(m.t) || 'Odgovor AI', subject: FS.note, md: m.t }); await DB.putNote(n); toast('Shranjeno v Zapiske.'); };
      } else {
        d.textContent = m.t;
        if (m.thumbs && m.thumbs.length) { const g = document.createElement('div'); g.className = 'bimgs'; m.thumbs.forEach(s => { const im = document.createElement('img'); im.src = s; g.append(im); }); d.prepend(g); }
      }
      box.append(d);
    });
    if (A.busy) { const t = document.createElement('div'); t.className = 'bub m typing'; t.innerHTML = '<i></i><i></i><i></i>'; box.append(t); }
  }
  // vir
  const si = await srcInfo();
  const chip = $('#ai-srcb'); chip.textContent = si.label ? 'Vir: ' + si.label : 'Vir: brez (splošno vprašanje)';
  chip.classList.toggle('on', !!si.label);
  // slike čakajo
  const pend = $('#ai-pend'); pend.innerHTML = ''; pend.hidden = !A.pend.length;
  A.pend.forEach((p, k) => { const w = document.createElement('div'); w.className = 'pth'; w.innerHTML = '<img><button aria-label="Odstrani">×</button>'; $('img', w).src = p.thumb; $('button', w).onclick = () => { A.pend.splice(k, 1); renderAi(); }; pend.append(w); });
  $('#ai-send').disabled = false;
  $('#ai-send').classList.toggle('stop', A.busy);
  $('#ai-send').innerHTML = ic(A.busy ? 'stop' : 'send');
  if (scroll) setTimeout(() => { body.scrollTop = body.scrollHeight; }, 30);
}
function aiGrow() { const t = $('#ai-ta'); t.style.height = 'auto'; t.style.height = Math.min(t.scrollHeight, 130) + 'px'; }
async function aiSend(text) {
  if (A.busy) { if (A.ctl) A.ctl.abort(); return; }
  text = (text == null ? $('#ai-ta').value : text).trim();
  const imgs = A.pend.slice();
  if (!text && !imgs.length) return;
  if (!aiProv()) { aiSetupDlg('Za pogovor z AI potrebuješ brezplačen Google (Gemini) ključ. Vnese se samodejno.'); return; }
  $('#ai-ta').value = ''; aiGrow(); A.pend = [];
  A.msgs.push({ r: 'u', t: text || '(slika)', thumbs: imgs.map(i => i.thumb), imgs: imgs.map(i => i.b64) });
  A.busy = true; A.ctl = new AbortController(); saveChat(); renderAi(true);
  try {
    const si = await srcInfo();
    const sys = CHAT_SYS + (si.text ? '\n\nVIR (uporabnikovi zapiski; opiraj se nanj):\n' + si.text : '');
    let withImg = 0; const contents = [];
    for (let k = A.msgs.length - 1; k >= 0 && contents.length < 24; k--) {
      const m = A.msgs[k]; if (m.r === 'e') continue;
      const role = m.r === 'u' ? 'user' : 'model', parts = [];
      if (m.r === 'u' && m.imgs && m.imgs.length && withImg < 4) { m.imgs.forEach(b => { if (withImg < 4) { parts.push({ inlineData: { mimeType: 'image/jpeg', data: b } }); withImg++; } }); }
      parts.push({ text: m.t });
      if (contents.length && contents[0].role === role) contents[0].parts.unshift(...parts); else contents.unshift({ role, parts });
    }
    while (contents.length && contents[0].role !== 'user') contents.shift();
    const ans = cleanMd(await aiCall(null, { contents, sys, signal: A.ctl.signal, temp: 0.4 }));
    A.msgs.push({ r: 'm', t: ans });
  } catch (e) {
    if (e && e.name === 'AbortError') A.msgs.push({ r: 'e', t: 'Preklicano.' });
    else A.msgs.push({ r: 'e', t: (e && e.message) || 'Ni uspelo.', key: e && (e.code === 'key' || e.code === 'nokey') });
  }
  A.busy = false; A.ctl = null; saveChat(); if (cur === 'ai') renderAi(true);
}
function aiSrcDlg() {
  DB.notes().then(all => {
    all.sort((a, b) => b.updated - a.updated);
    const items = [{ t: 'Brez vira (splošno vprašanje)', s: A.src.k === 'none' ? '✓' : '', fn: () => { A.src = { k: 'none', id: '' }; saveChat(); renderAi(); } }];
    if (all.length) items.push({ t: 'Vsi moji zapiski', s: A.src.k === 'all' ? '✓' : String(all.length), fn: () => { A.src = { k: 'all', id: '' }; saveChat(); renderAi(); } });
    all.slice(0, 40).forEach(n => items.push({ t: n.title || 'Zapisek', s: A.src.k === 'note' && A.src.id === n.id ? '✓' : (n.subject || ''), fn: () => { A.src = { k: 'note', id: n.id }; saveChat(); renderAi(); } }));
    listDlg('Izberi vir za pogovor', items, 'Prekliči');
  });
}
function aiNew() { if (A.busy && A.ctl) A.ctl.abort(); A.msgs = []; A.pend = []; saveChat(); renderAi(); }
async function aiAttach(blobs) {
  try { for (const b of blobs.slice(0, 4 - A.pend.length)) A.pend.push(await imgPrep(b)); } catch (e) { toast(e.message || 'Slike ni mogoče odpreti.'); }
  renderAi();
}
function aiQuiz() {
  if (A.src.k === 'none') { toast('Najprej izberi zapisek, iz katerega naj te vprašam.', 3500); aiSrcDlg(); return; }
  aiSend(QUIZ_PROMPT);
}
function aiFromNote(id) { A.src = { k: 'note', id }; saveChat(); go('#ai'); setTimeout(() => $('#ai-ta').focus(), 200); }

$('#ai-send').onclick = () => aiSend();
$('#ai-ta').addEventListener('input', aiGrow);
$('#ai-ta').addEventListener('keydown', e => { if (e.key === 'Enter' && !e.shiftKey && DESK) { e.preventDefault(); aiSend(); } });
$('#ai-srcb').onclick = aiSrcDlg;
$('#ai-att').onclick = () => menu([
  { t: 'Fotografiraj', fn: () => camOpen(aiAttach) },
  { t: 'Izberi iz galerije', fn: async () => { const f = await pickFile('image/*', true); if (f.length) aiAttach(f); } }
]);
$('#ai-more').onclick = () => menu([
  { t: 'Nov pogovor', fn: aiNew },
  { t: 'Izberi vir (zapisek)', fn: aiSrcDlg },
  { t: 'Nastavitve AI', fn: aiSettings }
]);
$('#ai-key-b').onclick = aiSetupOpen;
$$('#ai-sugg button').forEach((b, k) => { b.textContent = SUGG[k]; b.onclick = () => aiSend(SUGG[k]); });
$('#ai-act-cam').onclick = () => { if (!aiProv()) { aiSetupDlg('Za pretvorbo fotografij v zapiske potrebuješ brezplačen Google (Gemini) ključ.'); return; } camOpen(noteFromImages); };
$('#ai-act-rec').onclick = () => { if (!aiProv()) { aiSetupDlg('Za pretvorbo govora v zapiske potrebuješ brezplačen Google (Gemini) ključ.'); return; } pickRecForNote(); };
$('#ai-act-src').onclick = aiSrcDlg;
$('#ai-act-quiz').onclick = aiQuiz;

/* ===== samodejna vstavitev ključa: po obisku Google AI Studio ključ vzamemo iz odložišča ===== */
const GKEY_RE = /AIza[0-9A-Za-z_\-]{30,}/;
function aiSetupOpen() { A.waitKey = true; openExternal('https://aistudio.google.com/apikey'); }
async function aiKeyCheck(tries = 3) {
  if (!A.waitKey || S.gkey) return;
  for (let k = 0; k < tries; k++) {
    let t = ''; try { t = await pasteText(); } catch (e) { }
    const m = GKEY_RE.exec(t || '');
    if (m && m[0] !== A.tried) {
      A.tried = m[0]; A.waitKey = false; S.gkey = m[0]; saveS();
      const f = $('#ai-g'); if (f) f.value = S.gkey;
      toast('Ključ je najden v odložišču. Preizkušam …', 3000);
      try { await aiCall([{ text: 'Odgovori samo z besedo: V redu' }]); closeDlg(); toast('AI je vklopljen ✓', 4000); if (cur === 'ai') renderAi(); }
      catch (e) { S.gkey = ''; saveS(); dlg('Ključ ne deluje', '<p>' + esc(e.message || 'Napaka') + '</p>', [{ t: 'V redu' }]); }
      return;
    }
    await sleep(500);
  }
}
document.addEventListener('visibilitychange', () => { if (!document.hidden) setTimeout(() => aiKeyCheck(), 300); });
window.addEventListener('focus', () => setTimeout(() => aiKeyCheck(2), 300));
