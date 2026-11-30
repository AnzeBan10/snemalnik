/* ================= AI zavihek: pogovor z AI učiteljem ================= */
const CHAT_SYS = 'Si prijazen in potrpežljiv učitelj in mentor za učenje. Odgovarjaj v knjižni slovenščini s pravilnimi slovenskimi črkami (č, š, ž) in končnicami, razen če uporabnik piše v drugem jeziku. Bodi natančen in zvest podanemu viru; ničesar ne izmišljaj, če nečesa ne veš, to pošteno povej. Razlagaj jasno in kratko, po potrebi s primeri. Za oblikovanje uporabljaj Markdown: alineje (- ), oštevilčene sezname, **krepko** za ključne pojme in preproste tabele. Če je priložena slika, najprej natančno preberi besedilo na njej in ga ne popačuj. Če uporabnik želi preverjanje znanja ali kviz, postavi samo eno vprašanje naenkrat, počakaj na odgovor, ga oceni, razloži pravilni odgovor in šele nato nadaljuj. Če te uporabnik sprašuje na glas, odgovarjaj z navadnimi, lahko izgovorljivimi stavki.';
/* načini pogovora (kot »Gems« v aplikaciji Gemini) */
const MODES = {   /* [ime, navodilo, podnapis, vloge: t = učitelj, g = asistent] */
  teacher: ['Učitelj', '', 'razlaga in vodi', 't'],
  simple: ['Preprosta razlaga', 'Razlagaj zelo preprosto, kot bi razlagala desetletnemu otroku: kratki stavki, primerjave iz vsakdanjega življenja; strokovne izraze vedno razloži.', 'kot za otroka', 'tg'],
  quiz: ['Izpraševalec', 'Si izpraševalec. Postavi samo eno vprašanje naenkrat (iz vira ali teme, ki jo izbere uporabnik), počakaj na odgovor, ga oceni (pravilno, delno, napačno), kratko razloži pravilni odgovor in nato postavi naslednje vprašanje. Postopoma povečuj težavnost.', 'te sprašuje', 't'],
  short: ['Samo bistvo', 'Odgovarjaj zelo kratko: največ 5 alinej ali 4 stavki. Brez uvodov in ponavljanja.', 'zelo kratko', 'tg'],
  translate: ['Prevajalec', 'Si prevajalec med slovenščino, angleščino in italijanščino. Slovensko besedilo prevedi v angleščino, angleško ali italijansko besedilo pa v slovenščino, razen če uporabnik navede drug ciljni jezik (npr. »v italijanščino«). Vrni samo prevod, brez razlag.', 'SL ↔ EN ↔ IT', 'tg'],
  proof: ['Lektor', 'Si lektor. Popravi slovnične, pravopisne in slogovne napake v uporabnikovem besedilu. Najprej prikaži popravljeno besedilo, nato kratek seznam najpomembnejših popravkov s kratko razlago pravila.', 'popravi besedilo', 'tg'],
  plan: ['Načrt učenja', 'Si mentor za načrtovanje učenja. Če manjka podatek (rok, čas na dan, predznanje), ga vprašaj, sicer pripravi konkreten načrt po dnevih s cilji, časom in kratkimi ponovitvami.', 'načrt po dnevih', 't'],
  math: ['Matematika in naloge', 'Naloge rešuj korak za korakom, vsak korak jasno razloži, na koncu navedi rezultat in ga preveri. Formule piši v preprostem besedilu (npr. x^2, a/b).', 'korak za korakom', 'tg'],
  general: ['Splošno', '', 'karkoli', 'g'],
  email: ['Pisma in sporočila', 'Pomagaš pri pisanju. Po navodilu napiši ali popravi e-pošto, sporočilo ali pismo v primernem tonu (uradno, prijazno, kratko). Najprej takoj ponudi končno besedilo, nato po potrebi krajšo ali bolj uradno različico. Če manjka ključen podatek (komu, namen), ga vprašaj.', 'napiši ali odgovori', 'g'],
  meet: ['Sestanki in naloge', 'Iz podanega besedila ali zapiskov naredi zapisnik: kratek povzetek, sklepi, naloge v tabeli (Kaj | Kdo | Do kdaj; če podatka ni, napiši –) in odprta vprašanja.', 'zapisnik in naloge', 'g'],
  decide: ['Odločitve in načrti', 'Pomagaš pri odločitvah in načrtih: razjasni cilj, naštej možnosti s prednostmi in slabostmi, priporoči eno in jo utemelji; pri načrtu daj konkretne korake z roki.', 'primerjaj in načrtuj', 'g']
};
/* vlogi: učitelj (za učence in študente) in asistent (splošni AI za odrasle, ne uči in ne preverja znanja) */
const ASSIST_SYS = 'Si zanesljiv, neposreden in vljuden splošni AI asistent za odrasle. Odgovarjaj v knjižni slovenščini s pravilnimi slovenskimi črkami (č, š, ž) in končnicami, razen če uporabnik piše v drugem jeziku. Najprej odgovori ali opravi nalogo, šele nato po potrebi dodaj kratko razlago. Ne vzgajaj, ne uči in ne preverjaj znanja ter ne postavljaj kvizov, razen če uporabnik to izrecno zahteva. Piši konkretno in kratko; kjer pomaga, uporabi sezname in tabele. Če manjka ključen podatek, ga vprašaj z eno kratko vprašalno povedjo. Ničesar ne izmišljaj; če nečesa ne veš ali tega ni v virih, to pošteno povej. Pri zdravstvenih, pravnih in finančnih vprašanjih podaj splošne informacije in omeni, da to ne nadomesti strokovnjaka. Za oblikovanje uporabljaj Markdown: alineje (- ), oštevilčene sezname, **krepko** za ključno in preproste tabele. Če je priložena slika, najprej natančno preberi besedilo na njej in ga ne popačuj. Če te uporabnik sprašuje na glas, odgovarjaj z navadnimi, lahko izgovorljivimi stavki.';
const ROLES = {
  teacher: { k: 't', name: 'Učitelj', title: 'AI učitelj', sys: CHAT_SYS, def: 'teacher', h: ['Vprašaj karkoli', 'Razlaga snovi, kviz iz tvojih zapiskov, branje fotografij in več. V knjižni slovenščini.'], ph: 'Vprašaj karkoli …',
    sugg: ['Razloži mi snov preprosto', 'Naredi mi načrt učenja za teden dni', 'Pojasni to s primerom iz vsakdanjega življenja', 'Kakšne naloge bi lahko bile na izpitu?'] },
  general: { k: 'g', name: 'Asistent', title: 'AI asistent', sys: ASSIST_SYS, def: 'general', h: ['Kako ti lahko pomagam?', 'Splošni AI za vse: vprašanja, pisanje besedil, povzetki, ideje, načrti in odločitve. Odgovarja neposredno, brez šolskega tona.'], ph: 'Vprašaj ali naroči karkoli …',
    sugg: ['Povzemi to besedilo v nekaj alinej', 'Napiši vljuden odgovor na to sporočilo', 'Pomagaj mi se odločiti med dvema možnostma', 'Predlagaj ideje za večerjo iz tega, kar imam doma'] }
};
const roleOk = r => ROLES[r] ? r : 'teacher';
const modeOk = (m, r) => (MODES[m] && MODES[m][3].includes(ROLES[roleOk(r)].k)) ? m : ROLES[roleOk(r)].def;
const A = { live: '', sraf: 0, id: '', msgs: [], src: { k: 'none', id: '' }, mode: ROLES[roleOk(S.airole)].def, role: roleOk(S.airole), pend: [], busy: false, ctl: null, waitKey: false, tried: '', lastAbort: false };
let CH = [], readIdx = -1;
function loadChats() {
  try { CH = JSON.parse(localStorage.getItem('snem_chats') || '[]'); if (!Array.isArray(CH)) CH = []; } catch (e) { CH = []; }
  if (!CH.length) {
    try { const j = JSON.parse(localStorage.getItem('snem_chat') || 'null'); if (j && Array.isArray(j.msgs) && j.msgs.length) CH = [{ id: uid(), ts: Date.now(), src: j.src || { k: 'none', id: '' }, mode: 'teacher', msgs: j.msgs }]; } catch (e) { }
  }
  CH = CH.filter(c => c && c.id && Array.isArray(c.msgs) && c.msgs.length);
  CH.forEach(c => { if (!c.title) { const m = c.msgs.find(x => x.r === 'u'); c.title = ((m && (m.raw || m.t)) || 'Pogovor').replace(/\s+/g, ' ').slice(0, 48); } });
  CH.sort((a, b) => (b.ts || 0) - (a.ts || 0));
  A.id = uid();
  if (CH[0]) aiLoad(CH[0]);
}
function aiLoad(c) {
  A.id = c.id; A.msgs = c.msgs.filter(m => m && m.t).map(m => Object.assign({}, m)); A.src = c.src || { k: 'none', id: '' }; A.role = roleOk(c.role); A.mode = modeOk(c.mode, A.role); A.pend = [];
}
const chatTitle = () => { const m = A.msgs.find(x => x.r === 'u'); return ((m && (m.raw || m.t)) || 'Pogovor').replace(/\s+/g, ' ').slice(0, 48); };
function saveChat() {
  try {
    CH = CH.filter(c => c.id !== A.id);
    if (A.msgs.length) CH.unshift({ id: A.id, title: chatTitle(), ts: Date.now(), src: A.src, mode: A.mode, role: A.role, msgs: A.msgs.slice(-40).map(m => { const o = { r: m.r, t: m.t }; if (m.n && m.n.length) o.n = m.n; if (m.s && m.s.length) o.s = m.s; return o; }) });
    CH = CH.slice(0, 20);
    let js = JSON.stringify(CH);
    while (js.length > 3200000 && CH.length > 1) { CH.pop(); js = JSON.stringify(CH); }
    localStorage.setItem('snem_chats', js);
    if (A.msgs.length) syMark('chat:' + A.id);
  } catch (e) { }
}
loadChats();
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
const safeUrl = u => /^https?:\/\//i.test(u || '') ? u : '';
function bubble(m, k) {
  const d = document.createElement('div'); d.className = 'bub ' + m.r;
  const last = k === A.msgs.length - 1, lastU = m.r === 'u' && A.msgs.map(x => x.r).lastIndexOf('u') === k;
  if (m.r === 'm') {
    d.innerHTML = '<div class="md">' + mdHtml(m.t) + '</div><div class="bact"><button data-a="read" data-k="' + k + '">' + (readIdx === k ? 'Ustavi' : 'Beri') + '</button><button data-a="copy">Kopiraj</button><button data-a="note">Shrani kot zapisek</button><button data-a="share">Deli</button>' + (last && !A.busy ? '<button data-a="regen">Ponovi</button>' : '') + '</div>';
    if (m.s && m.s.length) {
      const sr = document.createElement('div'); sr.className = 'bsrc'; sr.innerHTML = '<span>Viri:</span>';
      m.s.forEach(s => { const u = safeUrl(s.u); if (!u) return; const a = document.createElement('a'); a.href = u; a.rel = 'noopener'; a.textContent = s.t || u; a.onclick = e => { e.preventDefault(); openExternal(u); }; sr.append(a); });
      if (sr.children.length > 1) $('.md', d).after(sr);
    }
    $('[data-a=read]', d).onclick = () => aiRead(k);
    $('[data-a=copy]', d).onclick = () => copyText(m.t, 'Kopirano.');
    $('[data-a=note]', d).onclick = async () => { const n = newNote({ title: titleOf(m.t) || 'Odgovor AI', subject: FS.note, md: m.t }); await DB.putNote(n); toast('Shranjeno v Zapiske.'); };
    $('[data-a=share]', d).onclick = () => shareText(mdPlain(m.t), (ROLES[A.role] || ROLES.teacher).title);
    const rg = $('[data-a=regen]', d); if (rg) rg.onclick = aiRegen;
  } else {
    d.textContent = m.t;
    const names = m.n || [];
    if (names.length) { const g = document.createElement('div'); g.className = 'bfiles'; names.forEach(n => { const s = document.createElement('span'); s.textContent = n; g.append(s); }); d.prepend(g); }
    if (m.thumbs && m.thumbs.length) { const g = document.createElement('div'); g.className = 'bimgs'; m.thumbs.forEach(s => { const im = document.createElement('img'); im.src = s; g.append(im); }); d.prepend(g); }
    if (m.r === 'e' && last && !A.busy && lastUserIdx() >= 0) { const b = document.createElement('div'); b.className = 'bact'; b.innerHTML = '<button>Poskusi znova</button>'; $('button', b).onclick = aiRegen; d.append(b); }
    if (lastU && !A.busy) { const b = document.createElement('div'); b.className = 'bact'; b.innerHTML = '<button data-a="edit">Uredi</button>'; $('button', b).onclick = aiEditLast; d.append(b); }
  }
  return d;
}
async function renderAi(scroll) {
  const body = $('#ai-body'), box = $('#ai-msgs'), empty = $('#ai-empty');
  const has = A.msgs.length > 0;
  empty.hidden = has; box.hidden = !has; if (!has) box.innerHTML = '';
  $('#ai-key').hidden = !!aiProv();
  aiRecent();
  if (has) {
    box.innerHTML = '';
    A.msgs.forEach((m, k) => box.append(bubble(m, k)));
    if (A.busy) {
      if (A.live) { const t = document.createElement('div'); t.className = 'bub m stream'; t.innerHTML = '<div class="md"></div>'; $('.md', t).innerHTML = mdHtml(A.live); box.append(t); }
      else { const t = document.createElement('div'); t.className = 'bub m typing'; t.innerHTML = '<i></i><i></i><i></i>'; box.append(t); }
    }
  }
  updChips();
  const si = await srcInfo();
  const chip = $('#ai-srcb'); chip.textContent = si.label ? 'Vir: ' + si.label : 'Vir: brez';
  chip.classList.toggle('on', !!si.label);
  const pend = $('#ai-pend'); pend.innerHTML = ''; pend.hidden = !A.pend.length;
  A.pend.forEach((p, k) => {
    const w = document.createElement('div');
    if (p.k === 'img') { w.className = 'pth'; w.innerHTML = '<img><button aria-label="Odstrani">×</button>'; $('img', w).src = p.thumb; }
    else { w.className = 'pfile'; w.innerHTML = '<span></span><button aria-label="Odstrani">×</button>'; $('span', w).textContent = p.name; }
    $('button', w).onclick = () => { A.pend.splice(k, 1); renderAi(); }; pend.append(w);
  });
  $('#ai-send').disabled = false;
  $('#ai-send').classList.toggle('stop', A.busy);
  $('#ai-send').innerHTML = ic(A.busy ? 'stop' : 'send');
  if (scroll) setTimeout(() => { body.scrollTop = body.scrollHeight; }, 30);
}
/* sproti dopisuje odgovor, ki prihaja od Googla */
function streamUi() {
  if (A.sraf) return;
  A.sraf = requestAnimationFrame(() => {
    A.sraf = 0; if (cur !== 'ai' || !A.busy) return;
    const box = $('#ai-msgs'); let el = $('.bub.stream', box);
    if (!el) { const ty = $('.bub.typing', box); el = document.createElement('div'); el.className = 'bub m stream'; el.innerHTML = '<div class="md"></div>'; if (ty) ty.replaceWith(el); else box.append(el); }
    $('.md', el).innerHTML = mdHtml(A.live);
    const b = $('#ai-body'); if (b.scrollHeight - b.scrollTop - b.clientHeight < 220) b.scrollTop = b.scrollHeight;
  });
}
function updChips() {
  const r = ROLES[A.role] || ROLES.teacher;
  $('#ai-modeb').textContent = 'Način: ' + (MODES[A.mode] || MODES[r.def])[0];
  $('#ai-modeb').classList.toggle('on', A.mode !== r.def);
  $('#ai-webb').textContent = 'Splet: ' + (S.aiWeb ? 'vklopljen' : 'izklopljen'); $('#ai-webb').classList.toggle('on', !!S.aiWeb);
  $('#ai-spkb').textContent = 'Beri sam: ' + (S.aiSpeak ? 'da' : 'ne'); $('#ai-spkb').classList.toggle('on', !!S.aiSpeak);
  aiRoleUi();
}
/* besedila zaslona glede na vlogo (učitelj ali asistent) */
function aiRoleUi() {
  const r = ROLES[A.role] || ROLES.teacher, h = $('#s-ai h1'); if (h) h.textContent = r.title;
  $$('#ai-role button').forEach(b => { const on = b.dataset.r === A.role; b.classList.toggle('on', on); b.setAttribute('aria-pressed', on ? 'true' : 'false'); });
  const hh = $('#ai-hero-h'), hp = $('#ai-hero-p'); if (hh) { hh.textContent = r.h[0]; hp.textContent = r.h[1]; }
  $$('#ai-sugg button').forEach((b, k) => { b.textContent = r.sugg[k] || ''; });
  $('#ai-ta').placeholder = r.ph;
  const q = $('#ai-act-quiz'); if (q) q.style.display = A.role === 'teacher' ? '' : 'none';
}
function aiRole(r) {
  r = roleOk(r); if (r === A.role) return;
  if (A.busy) { toast('Počakaj, da AI konča odgovor.', 2500); return; }
  A.role = r; A.mode = ROLES[r].def; S.airole = r; saveS(); saveChat(); updChips(); { const bd = $('#ai-body'); if (bd && !A.msgs.length) bd.scrollTop = 0; } toast(ROLES[r].name + (r === 'teacher' ? ': razlaga in preverjanje znanja' : ': splošni AI brez šolskega tona'), 2500);
}
function updRead() { $$('#ai-msgs [data-a=read]').forEach(b => { b.textContent = +b.dataset.k === readIdx ? 'Ustavi' : 'Beri'; }); }
function aiGrow() { const t = $('#ai-ta'); t.style.height = 'auto'; t.style.height = Math.min(t.scrollHeight, 130) + 'px'; }

/* ===== branje odgovorov na glas ===== */
function readMsg(k) {
  const m = A.msgs[k]; if (!m) return Promise.resolve('done');
  readIdx = k; updRead();
  const lg = detectLang(m.t, 'sl');
  return ttsSay(ttsClean(m.t, lg), lg).then(r => { if (readIdx === k && r !== 'cancel') { readIdx = -1; updRead(); if (r !== 'done' && !LV.on) ttsFail(r, lg); } return r; });
}
function aiRead(k) {
  if (readIdx === k) { ttsCancel(); readIdx = -1; updRead(); return; }
  if (!ttsAvail()) { toast('Branje na glas na tej napravi ni na voljo.'); return; }
  readMsg(k);
}

/* ===== priloge ===== */
function audioToWav(file, maxSec) {
  return (async () => {
    const AC = window.AudioContext || window.webkitAudioContext, ctx = new AC();
    let buf; try { buf = await ctx.decodeAudioData(await file.arrayBuffer()); } finally { try { ctx.close(); } catch (e) { } }
    if (buf.duration > maxSec) throw new Error('Posnetek je predolg za pogovor (največ ' + Math.round(maxSec / 60) + ' min). Za daljše posnetke uporabi »Posnetek v zapiske«.');
    const rate = 16000, off = new OfflineAudioContext(1, Math.max(1, Math.ceil(buf.duration * rate)), rate), src = off.createBufferSource();
    src.buffer = buf; src.connect(off.destination); src.start();
    const ch = (await off.startRendering()).getChannelData(0), i16 = new Int16Array(ch.length);
    for (let k = 0; k < ch.length; k++) { const v = ch[k]; i16[k] = (v < -1 ? -1 : v > 1 ? 1 : v) * 32767; }
    return blobB64(wavBlob(new Pcm(rate, i16)));
  })();
}
async function aiAttachFiles(files) {
  for (const f of files) {
    if (A.pend.length >= 6) { toast('Največ 6 prilog naenkrat.'); break; }
    const name = f.name || 'datoteka', type = f.type || '', low = name.toLowerCase();
    try {
      if (/^image\//.test(type) || /\.(jpe?g|png|webp|gif|heic)$/.test(low)) { A.pend.push(Object.assign({ k: 'img', name }, await imgPrep(f))); }
      else if (type === 'application/pdf' || low.endsWith('.pdf')) {
        if (f.size > 14e6) { toast(name + ' je prevelik (največ 14 MB).', 4000); continue; }
        A.pend.push({ k: 'file', name, mime: 'application/pdf', b64: await blobB64(f) });
      }
      else if (/^audio\//.test(type) || /\.(mp3|wav|m4a|aac|ogg|opus|flac|amr)$/.test(low)) {
        const ui = busy('Pripravljam zvok …'); try { A.pend.push({ k: 'file', name, mime: 'audio/wav', b64: await audioToWav(f, 420) }); } finally { ui.close(); }
      }
      else if (/^text\//.test(type) || /\.(txt|md|csv|tsv|json|html?)$/.test(low)) {
        let t = await f.text(); if (t.length > 60000) { t = t.slice(0, 60000); toast('Besedilo je skrajšano na 60.000 znakov.', 3500); }
        A.pend.push({ k: 'text', name, text: t });
      }
      else toast('Vrste datoteke »' + name + '« ne znam odpreti (podprti so slike, PDF, besedilo in zvok).', 4500);
    } catch (e) { toast((e && e.message) || 'Datoteke ni mogoče odpreti.', 4500); }
  }
  renderAi();
}
async function aiAttach(blobs) { await aiAttachFiles(blobs.slice(0, 6)); }

/* ===== pošiljanje ===== */
async function aiSend(text, opt = {}) {
  if (A.busy) { if (A.ctl) A.ctl.abort(); return null; }
  text = (text == null ? $('#ai-ta').value : text).trim();
  const att = A.pend.slice();
  if (!text && !att.length) return null;
  if (!aiProv()) { aiSetupDlg('Za pogovor z AI potrebuješ brezplačen Google (Gemini) ključ. Vnese se samodejno.'); return null; }
  if (D.rec) D.rec.cancel();
  ttsCancel(); readIdx = -1;
  $('#ai-ta').value = ''; aiGrow(); A.pend = [];
  const imgs = att.filter(a => a.k === 'img');
  const um = { r: 'u', t: text || (imgs.length ? '(slika)' : '(priloga)'), raw: text, att, thumbs: imgs.map(i => i.thumb), n: att.filter(a => a.k !== 'img').map(a => a.name) };
  A.msgs.push(um); A.busy = true; A.lastAbort = false; A.ctl = new AbortController(); saveChat(); renderAi(true);
  let ans = null;
  try {
    const si = await srcInfo(), rl = ROLES[A.role] || ROLES.teacher, mode = MODES[A.mode] || MODES[rl.def];
    const sys = rl.sys + (mode[1] ? '\n\nNAČIN POGOVORA (' + mode[0] + '): ' + mode[1] : '') + (si.text ? '\n\nVIR (uporabnikovi zapiski; opiraj se nanj):\n' + si.text : '');
    let withImg = 0, bytes = 0; const contents = [];
    for (let k = A.msgs.length - 1; k >= 0 && contents.length < 24; k--) {
      const m = A.msgs[k]; if (m.r === 'e') continue;
      const role = m.r === 'u' ? 'user' : 'model', parts = [];
      if (m.r === 'u' && m.att) {
        m.att.forEach(a => {
          if (a.k === 'img' && withImg < 4) { parts.push({ inlineData: { mimeType: 'image/jpeg', data: a.b64 } }); withImg++; }
          else if (a.k === 'file' && bytes + a.b64.length < 18e6) { parts.push({ inlineData: { mimeType: a.mime, data: a.b64 } }); bytes += a.b64.length; }
          else if (a.k === 'text') parts.push({ text: '=== PRILOGA: ' + a.name + ' ===\n' + a.text });
        });
      }
      parts.push({ text: m.t });
      if (contents.length && contents[0].role === role) contents[0].parts.unshift(...parts); else contents.unshift({ role, parts });
    }
    while (contents.length && contents[0].role !== 'user') contents.shift();
    const hasUrl = /https?:\/\/\S+/i.test(text);
    const tools = S.aiWeb ? [{ google_search: {} }, ...(hasUrl ? [{ url_context: {} }] : [])] : hasUrl ? [{ url_context: {} }] : null;
    const meta = {};
    A.live = '';
    const raw = await aiCall(null, { contents, sys, signal: A.ctl.signal, temp: 0.4, tools, meta, fast: true, onText: t => { A.live = t; streamUi(); } });
    ans = cleanMd(raw);
    const seen = new Set(), srcs = [];
    (meta.src || []).forEach(s => { if (s && s.u && !seen.has(s.t + s.u)) { seen.add(s.t + s.u); srcs.push({ t: String(s.t || '').slice(0, 60), u: s.u }); } });
    A.msgs.push({ r: 'm', t: ans, s: srcs.slice(0, 6) });
  } catch (e) {
    ans = null;
    if (e && e.name === 'AbortError') { A.lastAbort = true; A.msgs.push({ r: 'e', t: 'Preklicano.' }); }
    else A.msgs.push({ r: 'e', t: (e && e.message) || 'Ni uspelo.', key: e && (e.code === 'key' || e.code === 'nokey') });
  }
  A.busy = false; A.ctl = null; A.live = ''; saveChat(); if (cur === 'ai') renderAi(true);
  if (ans && cur === 'ai' && (S.aiSpeak || opt.speak)) {
    const p = readMsg(A.msgs.length - 1);
    if (opt.speak) { const r = await p; if (r !== 'done' && r !== 'cancel') LV.fail = true; }
  }
  return ans;
}
const rawOf = m => m.raw != null ? m.raw : (/^\((slika|priloga)\)$/.test(m.t) ? '' : m.t);
function lastUserIdx() { return A.msgs.map(x => x.r).lastIndexOf('u'); }
function aiRegen() {
  if (A.busy) return; const u = lastUserIdx(); if (u < 0) return;
  const um = A.msgs[u]; A.msgs.length = u; A.pend = (um.att || []).slice(); saveChat(); aiSend(rawOf(um));
}
function aiEditLast() {
  if (A.busy) return; const u = lastUserIdx(); if (u < 0) return;
  const um = A.msgs[u]; A.msgs.length = u; A.pend = (um.att || []).slice(); saveChat(); renderAi();
  const ta = $('#ai-ta'); ta.value = rawOf(um); aiGrow(); ta.focus();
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
function aiModeDlg() {
  listDlg('Način pogovora', Object.entries(MODES).filter(([k, v]) => v[3].includes((ROLES[A.role] || ROLES.teacher).k)).map(([k, v]) => ({ t: v[0], s: A.mode === k ? '✓' : v[2], fn: () => { A.mode = k; saveChat(); updChips(); toast('Način: ' + v[0]); } })), 'Prekliči');
}
function aiNew() {
  if (A.busy && A.ctl) A.ctl.abort();
  ttsCancel(); readIdx = -1; saveChat();
  A.id = uid(); A.msgs = []; A.pend = []; A.role = roleOk(S.airole); A.mode = ROLES[A.role].def; renderAi();
}
/* na začetnem zaslonu: zadnji pogovori, da se nanje vrneš z enim dotikom */
function aiRecent() {
  const w = $('#ai-recent'); if (!w) return;
  const list = CH.filter(c => c.id !== A.id && c.msgs && c.msgs.length).slice(0, 4);
  w.hidden = !list.length; w.innerHTML = ''; if (!list.length) return;
  const h = document.createElement('div'); h.className = 'airh'; h.innerHTML = '<b>Prejšnji pogovori</b><button class="sbtn" type="button">Vsi</button>'; w.append(h);
  $('button', h).onclick = aiHistDlg;
  list.forEach(c => {
    const b = document.createElement('button'); b.className = 'lrow'; b.innerHTML = '<span></span><small></small>'; const d = new Date(c.ts || Date.now());
    $('span', b).textContent = c.title || 'Pogovor'; $('small', b).textContent = d.getDate() + '. ' + (d.getMonth() + 1) + '. · ' + c.msgs.length + ' sporočil'; b.onclick = () => aiOpen(c.id); w.append(b);
  });
}
function aiHistDlg() {
  saveChat();
  const w = document.createElement('div');
  const fill = () => {
    w.innerHTML = '';
    if (!CH.length) { w.innerHTML = '<p class="hint">Še ni shranjenih pogovorov.</p>'; return; }
    CH.forEach(c => {
      const r = document.createElement('div'); r.className = 'hrow';
      const b = document.createElement('button'); b.className = 'lrow';
      const d = new Date(c.ts || Date.now());
      b.innerHTML = '<span></span><small></small>'; $('small', b).textContent = d.getDate() + '. ' + (d.getMonth() + 1) + '.' + (c.id === A.id ? ' ✓' : '');
      $('span', b).textContent = c.title || 'Pogovor';
      b.onclick = () => { closeDlg(); aiOpen(c.id); };
      const x = document.createElement('button'); x.className = 'hdel'; x.setAttribute('aria-label', 'Izbriši pogovor'); x.textContent = '×';
      x.onclick = () => { CH = CH.filter(y => y.id !== c.id); try { syMark('chat:' + c.id); } catch (e) { } if (c.id === A.id) { A.msgs = []; A.id = uid(); renderAi(); } try { localStorage.setItem('snem_chats', JSON.stringify(CH)); } catch (e) { } fill(); };
      r.append(b, x); w.append(r);
    });
  };
  fill();
  dlg('Zgodovina pogovorov', w, [{ t: 'Zapri' }, { t: 'Nov pogovor', fn: aiNew }]);
}
function aiOpen(id) {
  const c = CH.find(x => x.id === id); if (!c) return;
  if (A.busy && A.ctl) A.ctl.abort();
  ttsCancel(); readIdx = -1; saveChat(); aiLoad(c); renderAi(true);
}
async function aiPickFile() { const f = await pickFile('application/pdf,text/plain,text/markdown,text/csv,audio/*,image/*,.pdf,.txt,.md,.csv,.mp3,.wav,.m4a,.ogg,.aac,.flac', true); if (f.length) aiAttachFiles(f); }
function aiQuiz() {
  if (A.role !== 'teacher' && !A.busy) aiRole('teacher');
  if (A.src.k === 'none') { toast('Najprej izberi zapisek, iz katerega naj te vprašam.', 3500); aiSrcDlg(); return; }
  aiSend(QUIZ_PROMPT);
}
function aiFromNote(id) { A.src = { k: 'note', id }; saveChat(); go('#ai'); setTimeout(() => $('#ai-ta').focus(), 200); }
function webToggle(on) {
  S.aiWeb = on == null ? !S.aiWeb : !!on; saveS(); updChips();
  if (S.aiWeb) toast('Iskanje po spletu je vklopljeno (Googlovo iskanje, do 500 vprašanj na dan).', 4200); else toast('Iskanje po spletu je izklopljeno.');
}
function speakToggle() {
  S.aiSpeak = !S.aiSpeak; saveS(); updChips();
  if (S.aiSpeak) { if (!ttsAvail()) toast('Branje na glas na tej napravi ni na voljo.', 3500); else toast('Odgovore bom prebrala na glas.'); } else { ttsCancel(); readIdx = -1; updRead(); toast('Samodejno branje je izklopljeno.'); }
}

/* ===== govor: poslušanje mikrofona ===== */
const D = { rec: null, tick: 0, busy: false };
const LV = { on: false, rec: null, tc: null, fail: false };
/* zajame govor; pri auto=true se samodejno ustavi, ko utihneš. Cap mora biti že odprt. */
function listen(o = {}) {
  const pcm = new Pcm(Cap.rate || 16000), maxSec = o.maxSec || 120;
  let ended = false, speech = false, lastLoud = 0, floor = 0, aS = 0, aN = 0, res;
  const done = new Promise(r => { res = r; });
  const fin = ok => { if (ended) return; ended = true; Cap.live = false; Cap.on = null; Cap.onmute = null; Cap.onsilent = null; res(ok ? pcm : null); };
  Cap.on = f => {
    pcm.append(f);
    for (let i = 0; i < f.length; i += 2) { aS += f[i] * f[i]; aN++; }
    if (aN * 2 >= Cap.rate * 0.06) {
      const rms = Math.sqrt(aS / aN); aS = 0; aN = 0;
      const t = pcm.dur;
      if (o.onLevel) o.onLevel(rms);
      if (o.auto) {
        if (t < 0.5) floor = Math.max(floor, rms);
        const thr = Math.max(0.02, Math.min(floor, 0.04) * 2.5);
        if (t >= 0.5 && rms > thr) { speech = true; lastLoud = t; }
        if (speech && t - lastLoud > 1.4) fin(true);
        else if (!speech && t > (o.waitSec || 12)) fin(false);
      }
      if (t > maxSec) fin(pcm.dur > 0.4);
    }
  };
  Cap.onmute = () => fin(pcm.dur > 0.6);
  Cap.watch(() => { toast('Mikrofon daje samo tišino. Morda ga uporablja druga aplikacija ali je izklopljen.', 6000); fin(false); });
  Cap.live = true;
  return { done, pcm, stop: () => fin(pcm.dur > 0.3), cancel: () => fin(false) };
}
async function transcribeShort(pcm, signal) {
  const p = toRate(pcm, 16000); let mx = 0; for (const v of p.peaks) if (v > mx) mx = v;
  if (p.dur < 0.4 || mx < 0.02) return '';
  try { return (await aiCall([{ text: TR_PROMPT }, { mime: 'audio/wav', b64: await blobB64(wavBlob(p)) }], { signal, fast: true })).trim(); }
  catch (e) { if (e && e.code === 'empty') return ''; throw e; }
}
function micUi(st) {
  const b = $('#ai-mic'), ta = $('#ai-ta');
  b.classList.toggle('rec', st === 'rec'); b.classList.toggle('busy', st === 'busy');
  b.innerHTML = ic(st === 'rec' ? 'stop' : 'mic');
  clearInterval(D.tick);
  if (st === 'rec') {
    const t0 = Date.now(), upd = () => { const s = Math.floor((Date.now() - t0) / 1000); ta.placeholder = '● Poslušam … ' + Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0') + ' (tapni za konec)'; };
    upd(); D.tick = setInterval(upd, 500);
  } else ta.placeholder = st === 'busy' ? 'Pretvarjam govor v besedilo …' : 'Vprašaj karkoli …';
}
/* narekovanje: govor -> besedilo v vnosno polje */
async function aiMic() {
  if (LV.on) return;
  if (D.rec) { D.rec.stop(); return; }
  if (D.busy) return;
  if (!aiProv()) { aiSetupDlg('Za glasovni vnos potrebuješ brezplačen Google (Gemini) ključ.'); return; }
  if (Cap.live) { toast('Najprej ustavi snemanje.'); return; }
  ttsCancel(); readIdx = -1; updRead();
  try { await Cap.open(16000); } catch (e) { micError(e); return; }
  micUi('rec'); D.rec = listen({ maxSec: 120 });
  const pcm = await D.rec.done; D.rec = null; Cap.close();
  if (!pcm) { micUi('idle'); return; }
  D.busy = true; micUi('busy');
  try {
    const t = await transcribeShort(pcm), ta = $('#ai-ta');
    if (t) { ta.value = (ta.value.trim() ? ta.value.trim() + ' ' : '') + t; aiGrow(); ta.focus(); } else toast('Nisem zaznala govora.');
  } catch (e) { aiFail(e); }
  D.busy = false; micUi('idle');
}

/* ===== glasovni pogovor (govori → AI odgovori na glas → znova poslušam) ===== */
const LVT = {
  listen: ['Poslušam …', 'Govori. Ko utihneš, AI odgovori. Tapni krog, da pošlješ takoj.', ''],
  think: ['Razmišljam …', 'Tapni krog, da prekineš.', 'think'],
  speak: ['Govorim …', 'Tapni krog, da prekineš branje in govoriš ti.', 'speak']
};
function liveSt(st) {
  LV.st = st; const t = LVT[st];
  $('#lv-st').textContent = t[0]; $('#lv-sub').textContent = t[1]; $('#lv-big').className = 'lvbig ' + t[2];
}
const liveLevel = r => { $('#lv-big').style.setProperty('--lv', Math.min(1, r * 8).toFixed(2)); };
async function liveStart() {
  if (LV.on) return;
  if (!aiProv()) { aiSetupDlg('Za glasovni pogovor potrebuješ brezplačen Google (Gemini) ključ.'); return; }
  if (Cap.live || D.rec) { toast('Najprej ustavi snemanje.'); return; }
  if (cur !== 'ai') go('#ai');
  try { await Cap.open(16000); } catch (e) { micError(e); return; }
  if (!ttsAvail()) toast('Branje na glas na tej napravi ni na voljo: AI bo odgovarjal samo z besedilom.', 4500);
  LV.on = true; LV.fail = false; ttsCancel(); readIdx = -1; keepOn(true);
  $('#ai-bar').classList.add('live'); $('#ai-live').hidden = false;
  liveLoop();
}
function liveEnd() {
  if (!LV.on) return;
  LV.on = false;
  try { LV.rec && LV.rec.cancel(); } catch (e) { }
  try { LV.tc && LV.tc.abort(); } catch (e) { }
  if (A.busy && A.ctl) A.ctl.abort();
  ttsCancel(); readIdx = -1; Cap.close(); keepOn(false);
  $('#ai-bar').classList.remove('live'); $('#ai-live').hidden = true; liveLevel(0);
  if (cur === 'ai') renderAi();
}
async function liveLoop() {
  let empties = 0;
  while (LV.on) {
    liveSt('listen');
    LV.rec = listen({ auto: true, maxSec: 60, waitSec: 15, onLevel: liveLevel });
    const pcm = await LV.rec.done; LV.rec = null; liveLevel(0);
    if (!LV.on) break;
    if (!pcm) { if (++empties >= 2) { toast('Ne slišim govora. Glasovni pogovor je končan.', 4000); break; } continue; }
    liveSt('think');
    let t = ''; LV.tc = new AbortController();
    try { t = await transcribeShort(pcm, LV.tc.signal); }
    catch (e) { if (e && e.name === 'AbortError') { if (LV.on) continue; break; } aiFail(e); break; }
    if (!LV.on) break;
    if (!t) { if (++empties >= 3) { toast('Ne razumem govora. Glasovni pogovor je končan.', 4000); break; } continue; }
    empties = 0;
    const ans = await aiSend(t, { speak: true });
    if (!LV.on) break;
    if (ans == null) { if (A.lastAbort) continue; break; }
    if (LV.fail) break;
  }
  liveEnd();
}
function aiLeave() { if (LV.on) liveEnd(); if (D.rec) D.rec.cancel(); ttsCancel(); readIdx = -1; updRead(); }
document.addEventListener('visibilitychange', () => { if (document.hidden) { if (LV.on) liveEnd(); if (D.rec) D.rec.cancel(); } });

/* ===== povezave na zaslonu ===== */
$('#ai-send').onclick = () => aiSend();
$('#ai-ta').addEventListener('input', aiGrow);
$('#ai-ta').addEventListener('keydown', e => { if (e.key === 'Enter' && !e.shiftKey && DESK) { e.preventDefault(); aiSend(); } });
$('#ai-srcb').onclick = aiSrcDlg;
$('#ai-modeb').onclick = aiModeDlg;
$('#ai-webb').onclick = () => webToggle();
$('#ai-spkb').onclick = speakToggle;
$('#ai-mic').onclick = aiMic;
$('#lv-big').onclick = () => {
  if (LV.st === 'listen') { if (LV.rec) LV.rec.stop(); }
  else if (LV.st === 'think') { if (LV.tc) LV.tc.abort(); if (A.busy && A.ctl) A.ctl.abort(); }
  else if (LV.st === 'speak') ttsCancel();
};
$('#lv-end').onclick = liveEnd;
$('#ai-att').onclick = () => menu([
  { t: 'Fotografiraj', fn: () => camOpen(aiAttach) },
  { t: 'Slika iz galerije', fn: async () => { const f = await pickFile('image/*', true); if (f.length) aiAttach(f); } },
  { t: 'Datoteka (PDF, besedilo, zvok)', fn: aiPickFile }
]);
$('#ai-hist').onclick = aiHistDlg;
$('#ai-more').onclick = () => menu([
  { t: 'Nov pogovor', fn: aiNew },
  { t: 'Zgodovina pogovorov', fn: aiHistDlg },
  { t: 'Izberi vir (zapisek)', fn: aiSrcDlg },
  { t: 'Način pogovora', fn: aiModeDlg },
  { t: 'Glasovni pogovor', fn: liveStart },
  { t: 'Pomoč: kaj kje je', fn: helpDlg },
  { t: syOn() ? 'Profil (' + SY.st.email + ')' : 'Prijava / profil', fn: accountDlg },
  { t: 'Nastavitve AI', fn: aiSettings }
]);
$('#ai-key-b').onclick = aiSetupOpen;
$('#ai-key-login').onclick = accountDlg;
$$('#ai-sugg button').forEach(b => { b.onclick = () => aiSend(b.textContent); });
$$('#ai-role button').forEach(b => { b.onclick = () => aiRole(b.dataset.r); });
$('#ai-act-cam').onclick = () => { if (!aiProv()) { aiSetupDlg('Za pretvorbo fotografij v zapiske potrebuješ brezplačen Google (Gemini) ključ.'); return; } camOpen(noteFromImages); };
$('#ai-act-rec').onclick = () => { if (!aiProv()) { aiSetupDlg('Za pretvorbo govora v zapiske potrebuješ brezplačen Google (Gemini) ključ.'); return; } pickRecForNote(); };
$('#ai-act-src').onclick = aiSrcDlg;
$('#ai-act-quiz').onclick = aiQuiz;
$('#ai-act-live').onclick = liveStart;
$('#ai-act-web').onclick = () => { webToggle(true); $('#ai-ta').focus(); };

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
      try { await aiCall([{ text: 'Odgovori samo z besedo: V redu' }], { fast: true }); closeDlg(); toast('AI je vklopljen ✓', 4000); if (cur === 'ai') renderAi(); }
      catch (e) { S.gkey = ''; saveS(); dlg('Ključ ne deluje', '<p>' + esc(e.message || 'Napaka') + '</p>', [{ t: 'V redu' }]); }
      return;
    }
    await sleep(500);
  }
}
document.addEventListener('visibilitychange', () => { if (!document.hidden) setTimeout(() => aiKeyCheck(), 300); });
window.addEventListener('focus', () => setTimeout(() => aiKeyCheck(2), 300));
