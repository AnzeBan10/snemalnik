/* ================= pomožno: izbirniki, deljenje ================= */
function chipsRow(el, cur, onPick) {
  el.innerHTML = '';
  if (!S.subjects.length) { el.hidden = true; return; }
  el.hidden = false;
  [['', 'Vse'], ...S.subjects.map(s => [s, s])].forEach(([v, l]) => {
    const b = document.createElement('button'); b.className = 'chip' + (v === cur ? ' on' : ''); b.textContent = l; b.onclick = () => onPick(v); el.append(b);
  });
}
function listDlg(title, items, closeLabel = 'Zapri') {
  const w = document.createElement('div');
  items.forEach(it => {
    const b = document.createElement('button'); b.className = 'lrow'; b.innerHTML = `<span>${esc(it.t)}</span>${it.s ? `<small>${esc(it.s)}</small>` : ''}`;
    b.onclick = () => { closeDlg(); it.fn(); }; w.append(b);
  });
  dlg(title, w, [{ t: closeLabel }]);
}
function subjectPick(cur) {
  return new Promise(res => {
    const w = document.createElement('div');
    const add = (label, val, on) => { const b = document.createElement('button'); b.className = 'lrow'; b.innerHTML = `<span>${esc(label)}</span>${on ? '<small>✓</small>' : ''}`; b.onclick = () => { closeDlg(); res(val); }; w.append(b); };
    add('Brez predmeta', '', !cur);
    S.subjects.forEach(s => add(s, s, s === cur));
    const nb = document.createElement('button'); nb.className = 'lrow'; nb.innerHTML = '<span>+ Nov predmet …</span>';
    nb.onclick = async () => {
      closeDlg(); const n = await promptD('Nov predmet', '', 'Dodaj');
      if (!n) { res(undefined); return; }
      if (!S.subjects.includes(n)) { S.subjects.push(n); saveS(); }
      res(n);
    };
    w.append(nb);
    dlg('Predmet', w, [{ t: 'Prekliči', fn: () => res(undefined) }], { onCancel: () => res(undefined) });
  });
}
/* Android: izbiro opravi izvorni izbirnik (Bridge.pickFiles), datoteke pridejo prek /picked/…; drugje navaden <input type=file> */
const PICK = { n: 0, cb: {} };
window.onNativePick = (id, r) => { const cb = PICK.cb[id]; delete PICK.cb[id]; if (cb) cb(r); };
function pickFile(accept, multiple) {
  if (!(window.Android && Android.pickFiles)) return pickFileWeb(accept, multiple);
  return new Promise(res => {
    const id = String(++PICK.n); let mimes = String(accept || '').split(',').map(x => x.trim()).filter(x => x.includes('/'));
    if (/\.json/i.test(accept)) mimes = [];
    const fail = m => { dlg('Izbira datoteke ni uspela', '<p>' + esc(m) + '</p>', [{ t: 'V redu' }]); res([]); };
    PICK.cb[id] = async r => {
      if (r && r.error) { fail(r.error); return; }
      const out = [];
      try { for (const f of r || []) { const rr = await fetch(f.u, { cache: 'no-store' }); if (!rr.ok) throw new Error('Branje datoteke »' + f.n + '« ni uspelo (' + rr.status + ').'); out.push(new File([await rr.blob()], f.n, { type: f.t || '' })); } }
      catch (e) { fail((e && e.message) || String(e)); return; }
      res(out);
    };
    try { Android.pickFiles(id, mimes.join(','), !!multiple); } catch (e) { delete PICK.cb[id]; pickFileWeb(accept, multiple).then(res); }
  });
}
function pickFileWeb(accept, multiple) {
  return new Promise(res => {
    const i = document.createElement('input'); i.type = 'file'; i.accept = accept; i.multiple = !!multiple; i.style.display = 'none';
    i.onchange = () => { res(Array.from(i.files || [])); setTimeout(() => i.remove(), 500); };
    i.oncancel = () => { res([]); i.remove(); };
    document.body.append(i); i.click();
  });
}
async function shareText(text, title) {
  if (window.Android && Android.shareText) { Android.shareText(title || '', text); return; }
  try { if (!DESK && navigator.share) { await navigator.share({ title, text }); return; } } catch (e) { if (e.name === 'AbortError') return; }
  try { await navigator.clipboard.writeText(text); toast('Kopirano v odložišče.'); } catch (e) { toast('Deljenje ni na voljo.'); }
}
function openExternal(url) { if (window.Android && Android.openUrl) Android.openUrl(url); else window.open(url, '_blank', 'noopener'); }

/* ================= AI: samo Gemini (brezplačen Google ključ) ================= */
class AIError extends Error { constructor(msg, code) { super(msg); this.code = code; } }
const GBASE = 'https://generativelanguage.googleapis.com/v1beta/';
const GCAND = ['gemini-flash-latest', 'gemini-flash-lite-latest', 'gemini-2.5-flash', 'gemini-2.5-flash-lite'];   // rezerva, če seznama modelov ni mogoče prebrati
if (/^gemini-(2\.5-)?flash(-lite)?(-latest)?$/.test(S.gmodel || '')) { S.gmodel = ''; try { localStorage.setItem('snem_s', JSON.stringify(S)); } catch (e) { } }   // samodejno izbrani model ni več shranjen
/* Google pogosto zamenja modele: z ključem preberemo, kaj je trenutno na voljo (osveži se enkrat na dan), in izberemo stabilne različice */
let gDisc = null; const GNOTHINK = new Set();
async function gDiscover() {
  const k = S.gkey.slice(-8);
  if (!gDisc) { try { gDisc = JSON.parse(localStorage.getItem('snem_models') || 'null'); } catch (e) { gDisc = null; } }
  if (gDisc && gDisc.k === k && Date.now() - gDisc.t < 864e5) return gDisc.ids;
  const ctl = new AbortController(), to = setTimeout(() => ctl.abort(), 12000);
  try {
    const ids = [], tts = []; let tok = '';
    for (let i = 0; i < 4; i++) {
      const r = await fetch(GBASE + 'models?pageSize=200&key=' + encodeURIComponent(S.gkey) + (tok ? '&pageToken=' + encodeURIComponent(tok) : ''), { signal: ctl.signal });
      if (!r.ok) throw new Error('HTTP ' + r.status);
      const j = await r.json();
      (j.models || []).forEach(m => { const id = String(m.name).replace(/^models\//, ''); if ((m.supportedGenerationMethods || []).includes('generateContent') && !/-tts/.test(id)) ids.push(id); if (/^gemini-.*-tts/.test(id)) tts.push(id); });
      tok = j.nextPageToken || ''; if (!tok) break;
    }
    if (ids.length) { gDisc = { t: Date.now(), k, ids, tts }; try { localStorage.setItem('snem_models', JSON.stringify(gDisc)); } catch (e) { } return ids; }
  } catch (e) { } finally { clearTimeout(to); }
  return gDisc && gDisc.k === k ? gDisc.ids : null;
}
const gVer = id => { const m = /^gemini-(\d+(?:\.\d+)?)-/.exec(id); return m ? parseFloat(m[1]) : 0; };
async function aiCands(fast, tools) {
  const ids = await gDiscover();
  if (!ids || !ids.length) return tools ? ['gemini-2.5-flash', 'gemini-2.5-flash-lite', ...GCAND] : GCAND;
  const st = re => ids.filter(i => re.test(i)).sort((a, b) => gVer(b) - gVer(a));
  const flash = st(/^gemini-\d+(\.\d+)?-flash$/), lite = st(/^gemini-\d+(\.\d+)?-flash-lite$/), l25 = ids.filter(i => /^gemini-2\.5-flash(-lite)?$/.test(i));
  // hitra opravila najprej poskusijo lahki model, zahtevnejša (zapiski, kartice) navadni Flash; iskanje po spletu je brezplačno na modelih 2.5
  let c = tools ? [...l25, ...flash.slice(0, 2), ...lite.slice(0, 1)] : fast ? [...lite.slice(0, 1), ...flash.slice(0, 2), ...lite.slice(1, 2)] : [...flash.slice(0, 2), ...lite.slice(0, 2)];
  c = c.concat(['gemini-flash-latest', 'gemini-flash-lite-latest'].filter(a => ids.includes(a)));
  c = [...new Set(c)].slice(0, 6);
  return c.length ? c : GCAND;
}
function aiProv() { return S.gkey ? 'gemini' : null; }
async function aiCall(parts, o = {}) {
  if (!S.gkey) throw new AIError('AI ključ še ni nastavljen (Nastavitve → Umetna inteligenca).', 'nokey');
  return geminiCall(parts, o);
}
const waitFor = (ms, sig) => new Promise((ok, no) => {
  const t = setTimeout(ok, ms);
  if (sig) sig.addEventListener('abort', () => { clearTimeout(t); no(new DOMException('Preklicano', 'AbortError')); }, { once: true });
});
function retryMs(d, att) {
  try {
    const det = (d.error.details || []).find(x => x.retryDelay); const m = det && /([\d.]+)s/.exec(det.retryDelay);
    if (m) return Math.min(65000, Math.ceil(+m[1] * 1000) + 500);
  } catch (e) { }
  return Math.min(40000, 4000 * Math.pow(2, att));
}
/* bere Gemini odgovor, ki prihaja sproti (SSE), in sproti kliče o.onText(besedilo do zdaj) */
async function readGeminiStream(r, o, arm) {
  const rd = r.body.getReader(), dec = new TextDecoder();
  let buf = '', text = '', fr = '', block = '', gm = null;
  const onLine = line => {
    line = line.trim(); if (line.indexOf('data:') !== 0) return;
    let j; try { j = JSON.parse(line.slice(5)); } catch (e) { return; }
    if (j.error) throw new AIError('Napaka Gemini: ' + (j.error.message || 'neznana napaka'), 'api');
    if (j.promptFeedback && j.promptFeedback.blockReason) block = j.promptFeedback.blockReason;
    const c = j.candidates && j.candidates[0]; if (!c) return;
    if (c.finishReason) fr = c.finishReason;
    if (c.groundingMetadata) gm = c.groundingMetadata;
    const add = ((c.content && c.content.parts) || []).filter(p => !p.thought).map(p => p.text || '').join('');
    if (add) { text += add; try { o.onText(text); } catch (e) { } }
  };
  try {
    for (; ;) {
      arm(60000);
      const { done, value } = await rd.read(); if (done) break;
      buf += dec.decode(value, { stream: true });
      let i; while ((i = buf.indexOf('\n')) >= 0) { onLine(buf.slice(0, i)); buf = buf.slice(i + 1); }
    }
    if (buf.trim()) onLine(buf);
  } catch (e) {
    if (e instanceof AIError || e.name === 'AbortError' || !text.trim()) throw e;
    return { text: text + '\n\n*(odgovor se je prekinil)*', gm };
  }
  if (!text.trim()) throw new AIError(block ? 'Google je zavrnil obdelavo vsebine (' + block + ').' : fr === 'SAFETY' ? 'Google je zavrnil obdelavo vsebine.' : 'Model je vrnil prazen odgovor.', 'empty');
  return { text, gm };
}
async function geminiCall(parts, o) {
  const body = {
    contents: o.contents || [{ role: 'user', parts: parts.map(p => p.text != null ? { text: p.text } : { inlineData: { mimeType: p.mime, data: p.b64 } }) }],
    generationConfig: { temperature: o.temp != null ? o.temp : 0.3 }
  };
  if (o.json) body.generationConfig.responseMimeType = 'application/json';
  if (o.sys) body.systemInstruction = { parts: [{ text: o.sys }] };
  if (o.tools) body.tools = o.tools.map(t => Object.assign({}, t));
  if (o.minimal) { body.generationConfig = {}; delete body.systemInstruction; delete body.tools; if (o.sys && body.contents[0] && body.contents[0].parts) body.contents[0].parts.unshift({ text: o.sys + '\n\n' }); }   // skrajna rešitev: čisto preprosta zahteva
  const pref = S.gpref === 'fast' ? ['gemini-flash-lite-latest'] : S.gpref === 'pro' ? ['gemini-pro-latest'] : [];
  const models = (o.models || [...pref, S.gmodel, ...(await aiCands(!!o.fast, !!o.tools))]).filter((m, i, a) => m && a.indexOf(m) === i);
  let last, think = !!o.fast;     // fast: kratka opravila brez dolgega »razmišljanja« (hitrejši odgovor)
  const thinkOk = !!o.fast;
  const qinfo = []; let skipped = false;                // modeli, ki so zavrnili zaradi kvote
  let tmo = o.timeout || (o.fast ? 90000 : 240000);
  for (const model of models) {
    think = thinkOk && !GNOTHINK.has(model);   // nekateri modeli ne sprejmejo nastavitve razmišljanja
    for (let att = 0; att < 4; att++) {
      if (think && !/pro/i.test(model)) body.generationConfig.thinkingConfig = gVer(model) >= 3 ? { thinkingLevel: 'minimal' } : { thinkingBudget: 0 }; else delete body.generationConfig.thinkingConfig;
      let r, d, tOut = false; const t0 = Date.now(), ctl = new AbortController();
      const onAb = () => ctl.abort();
      if (o.signal) { if (o.signal.aborted) throw new DOMException('Preklicano', 'AbortError'); o.signal.addEventListener('abort', onAb, { once: true }); }
      let tm = 0; const arm = ms => { clearTimeout(tm); tm = setTimeout(() => { tOut = true; ctl.abort(); }, ms); };
      const clean = () => { clearTimeout(tm); if (o.signal) o.signal.removeEventListener('abort', onAb); };
      const url = GBASE + 'models/' + model + (o.onText ? ':streamGenerateContent?alt=sse&key=' : ':generateContent?key=') + encodeURIComponent(S.gkey);
      const fin = (text, g) => {
        if (o.meta) {
          o.meta.model = model; o.meta.ms = Date.now() - t0;
          if (g) { o.meta.src = (g.groundingChunks || []).map(x => x.web).filter(Boolean).map(w => ({ t: w.title || w.uri, u: w.uri })); o.meta.q = g.webSearchQueries || []; }
        }
        return text;
      };
      try {
        arm(tmo);
        r = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body), signal: ctl.signal });
        if (r.ok && o.onText) { const st = await readGeminiStream(r, o, arm); clean(); return fin(st.text, st.gm); }
        d = await r.json().catch(() => ({}));
        clean();
      } catch (e) {
        clean();
        if (tOut) { last = new AIError('Google se ni odzval v ' + Math.round((Date.now() - t0) / 1000) + ' s (model ' + model + '). Poskusi znova čez nekaj minut.', 'timeout'); tmo = Math.min(tmo, 120000); skipped = true; break; }   // zatika se: poskusi naslednji model
        if (e && (e.name === 'AbortError' || e instanceof AIError)) throw e;
        throw new AIError('Povezava z Googlom ni uspela (' + ((e && e.message) || 'napaka') + ' po ' + Math.round((Date.now() - t0) / 1000) + ' s' + (navigator.onLine === false ? '; naprava javlja, da ni omrežja' : '') + '). Preveri internet in poskusi znova.', 'net');
      }
      if (r.ok) {
        const c = d.candidates && d.candidates[0];
        if (!c) { const br = d.promptFeedback && d.promptFeedback.blockReason; throw new AIError(br ? 'Google je zavrnil obdelavo vsebine (' + br + ').' : 'Model ni vrnil odgovora.', 'empty'); }
        const t = ((c.content && c.content.parts) || []).filter(p => !p.thought).map(p => p.text || '').join('');
        if (!t.trim()) throw new AIError(c.finishReason === 'SAFETY' ? 'Google je zavrnil obdelavo vsebine.' : 'Model je vrnil prazen odgovor.', 'empty');
        return fin(t, c.groundingMetadata);
      }
      const msg = (d.error && d.error.message) || ('HTTP ' + r.status);
      if (r.status === 400 && body.generationConfig.thinkingConfig && !/API key/i.test(msg)) { think = false; GNOTHINK.add(model); att--; continue; }   // »invalid argument« zaradi razmišljanja: ponovi brez
      if (o.tools && body.tools && (r.status === 400 || r.status === 403 || r.status === 429) && /search|ground|tool|url.?context/i.test(msg)) {
        if (body.tools.length > 1) { body.tools = [body.tools[0]]; att--; continue; }
        last = new AIError('Iskanje po spletu ni na voljo (brezplačna kvota je porabljena ali ključ tega ne dovoli). Izklopi »Splet« ali poskusi jutri.', 'search'); break;
      }
      if (r.status === 429 && /limit:\s*0/.test(msg)) { last = new AIError('Model ' + model + ' ni vključen v brezplačno različico.', 'model'); break; }
      if (r.status === 429 || r.status === 503 || r.status === 500) {
        const wait = retryMs(d, att), daily = r.status === 429 && /PerDay/i.test(JSON.stringify((d.error && d.error.details) || '') + msg);
        if (r.status === 429) {
          // dnevna omejitev ali dolga čakalna doba: takoj poskusi naslednji model (vsak ima svojo kvoto); kratko minutno omejitev počakaj
          if (daily || wait > 25000 || att >= 1) { qinfo.push({ model, daily, wait }); last = new AIError('Omejitev za ' + model, 'quota'); break; }
          await waitFor(wait, o.signal); continue;
        }
        if (att < 2) { await waitFor(wait, o.signal); continue; }
        last = new AIError('Googlov strežnik je preobremenjen. Poskusi čez nekaj minut.', 'quota'); break;
      }
      if (r.status === 404) { last = new AIError('Model ' + model + ' ni na voljo.', 'model'); break; }
      if (r.status === 400 && /API key/i.test(msg)) throw new AIError('Gemini ključ ni veljaven. Preveri ga v Nastavitve → AI.', 'key');
      if (r.status === 401 || r.status === 403) throw new AIError('Google je zavrnil ključ (' + msg + ').', 'key');
      if (r.status === 413 || /too large|exceeds the maximum/i.test(msg)) throw new AIError('Posnetek ali slike so prevelike za eno zahtevo.', 'size');
      last = new AIError('Napaka Gemini (' + model + '): ' + msg, 'api'); break;   // morda model ne podpira zahteve: poskusi naslednjega
    }
  }
  if (qinfo.length && last && last.code === 'quota') {
    const allDaily = qinfo.every(q => q.daily), w = Math.max(5, Math.ceil(Math.min(...qinfo.map(q => q.wait)) / 1000));
    throw new AIError(allDaily
      ? 'Dnevna brezplačna omejitev Googla je porabljena za vse modele (' + qinfo.map(q => q.model.replace(/^gemini-/, '')).join(', ') + '). Poskusi jutri ali preveri kvote v Google AI Studio.'
      : 'Google omejuje brezplačno uporabo na število zahtev v minuti in dnevu. Počakaj približno ' + w + ' s in poskusi znova.', 'quota');
  }
  if (last && last.code === 'api' && !o.minimal && !o.tools) return geminiCall(parts, Object.assign({}, o, { minimal: true, models: models.slice(0, 3) }));   // vsi modeli so zavrnili zahtevo: poskusi brez dodatnih nastavitev
  throw last || new AIError('Gemini modela ni mogoče uporabiti.', 'model');
}
function parseJsonLoose(t) {
  t = String(t).trim().replace(/^```(?:json)?\s*/i, '').replace(/```\s*$/, '');
  try { return JSON.parse(t); } catch (e) {
    const a = t.indexOf('['), b = t.lastIndexOf(']');
    if (a >= 0 && b > a) return JSON.parse(t.slice(a, b + 1));
    throw e;
  }
}

/* okno z napredkom: da se ga skriti, delo pa teče v ozadju (trak na vrhu pokaže napredek in na koncu »Odpri«) */
const JOBS = [], NOTICES = []; let JOBN = 0, jobFlag = false;
function busy(msg) {
  const ac = new AbortController(), w = document.createElement('div');
  w.innerHTML = '<div class="spin"></div><p class="bmsg"></p><p class="hint" style="padding:0">Traja lahko minuto ali dve. Tapni »Skrij«, da medtem snemaš ali delaš kaj drugega; ko bo gotovo, ti sporočim.</p>';
  const m = $('.bmsg', w); m.textContent = msg;
  const id = 'job' + (++JOBN), job = { id, msg };
  const hide = () => { jobBar(); };
  job.shown = () => !$('#ov').hidden && w.isConnected;
  job.show = () => dlg('Delam …', w, [{ t: 'Prekliči', fn: () => ac.abort() }, { t: 'Skrij', fn: hide }], { onCancel: hide });
  JOBS.push(job); keepOn(true, id); WK.jobs++; workSync(msg); job.show();
  const end = () => {
    const i = JOBS.indexOf(job); if (i < 0) return !job.shown();
    const was = job.shown(); JOBS.splice(i, 1); keepOn(false, id); WK.jobs = Math.max(0, WK.jobs - 1); workSync();
    if (was) closeDlg();
    jobFlag = !was; setTimeout(() => { jobFlag = false; }, 0); jobBar();
    return !was;
  };
  return { signal: ac.signal, bg: () => !job.shown(), set: t => { job.msg = t; m.textContent = t; if (!job.shown()) jobBar(); }, close: end, end };
}
/* trak se po 6 s sam skrči v majhno utripajočo piko (dotik nanjo ga spet odpre; piko lahko premakneš z vlečenjem) */
let JOBMIN = false, JOBTM = 0, JOBAUTO = 6000;
function jobBar() {
  const el = $('#jobs'); if (!el) return; el.innerHTML = '';
  const run = JOBS.filter(j => !j.shown());
  if (!run.length || JOBMIN) { clearTimeout(JOBTM); JOBTM = 0; }
  if (!run.length) JOBMIN = false;
  else if (!JOBMIN && !JOBTM) JOBTM = setTimeout(() => { JOBTM = 0; JOBMIN = true; jobBar(); }, JOBAUTO);
  if (!JOBMIN) run.forEach(j => {
    const d = document.createElement('div'); d.className = 'jb'; d.innerHTML = '<div class="spin"></div><span class="jt"></span><button class="jo">Odpri</button><button class="jm" aria-label="Skrij v piko" title="Skrij v piko">' + ic('minus') + '</button>';
    $('.jt', d).textContent = j.msg; d.onclick = () => j.show();
    $('.jm', d).onclick = e => { e.stopPropagation(); JOBMIN = true; jobBar(); };
    el.append(d);
  });
  NOTICES.forEach(n => {
    const d = document.createElement('div'); d.className = 'jb ' + n.kind; d.innerHTML = '<span class="jt"></span>' + (n.label ? '<button class="ja"></button>' : '') + '<button class="jx" aria-label="Zapri">×</button>';
    $('.jt', d).textContent = (n.kind === 'err' ? '! ' : '✓ ') + n.msg;
    const rm = () => { const i = NOTICES.indexOf(n); if (i >= 0) NOTICES.splice(i, 1); jobBar(); };
    if (n.label) { const a = $('.ja', d); a.textContent = n.label; a.onclick = () => { rm(); n.fn && n.fn(); }; }
    $('.jx', d).onclick = rm; el.append(d);
  });
  el.hidden = !el.children.length;
  const dot = $('#jobdot'); if (dot) dot.hidden = !(run.length && JOBMIN);
}
(() => {
  const d = $('#jobdot'); if (!d) return; let sx = null, sy = 0, ox = 0, oy = 0, mv = false;
  const place = (x, y) => { x = Math.max(4, Math.min(innerWidth - 40, x)); y = Math.max(4, Math.min(innerHeight - 40, y)); d.style.left = x + 'px'; d.style.top = y + 'px'; d.style.right = 'auto'; };
  try { const p = JSON.parse(localStorage.getItem('jobdot') || 'null'); if (p) place(p.x, p.y); } catch (e) { }
  d.addEventListener('pointerdown', e => { const r = d.getBoundingClientRect(); sx = e.clientX; sy = e.clientY; ox = r.left; oy = r.top; mv = false; try { d.setPointerCapture(e.pointerId); } catch (x) { } });
  d.addEventListener('pointermove', e => { if (sx == null) return; if (!mv && Math.hypot(e.clientX - sx, e.clientY - sy) < 8) return; mv = true; place(ox + e.clientX - sx, oy + e.clientY - sy); });
  d.addEventListener('pointerup', () => {
    if (sx == null) return; sx = null;
    if (mv) { try { const r = d.getBoundingClientRect(); localStorage.setItem('jobdot', JSON.stringify({ x: r.left, y: r.top })); } catch (e) { } }
    else { JOBMIN = false; jobBar(); }
  });
  d.addEventListener('pointercancel', () => { sx = null; });
})();
function noticeAdd(msg, label, fn, kind = 'ok') { NOTICES.push({ msg, label, fn, kind }); while (NOTICES.length > 3) NOTICES.shift(); jobBar(); }
/* konec dela: če je bilo okno skrito, samo sporočilo v traku (brez preskoka na drug zaslon), sicer odpri rezultat */
function jobSay(bg, msg, hash, nav = true, ms) {
  if (bg) { toast(msg, ms); noticeAdd(msg, hash ? 'Odpri' : '', hash ? () => go(hash) : null, 'ok'); }
  else { toast(msg, ms); if (hash && nav) go(hash); }
}
function aiFail(e, extra, bg) {
  if (e && e.name === 'AbortError') { toast('Preklicano.'); return; }
  if (bg == null) bg = jobFlag; jobFlag = false;
  const key = e && (e.code === 'key' || e.code === 'nokey');
  const show = () => dlg('Ni uspelo', '<p>' + esc((e && e.message) || String(e)) + '</p>' + (extra ? '<p>' + esc(extra) + '</p>' : ''), [{ t: 'V redu' }, ...(key ? [{ t: 'Nastavitve AI', fn: aiSettings }] : [])]);
  if (bg) { noticeAdd('Ni uspelo: ' + String((e && e.message) || e).slice(0, 70), 'Poglej', show, 'err'); return; }
  show();
}
function aiSetupDlg(why) {
  const w = document.createElement('div'); w.innerHTML = '<p>' + esc(why) + '</p>'; w.append(aiHowTo());
  dlg('Vklopi brezplačni AI', w, [{ t: 'Pozneje' }, { t: 'Vnesi sama', fn: aiSettings }, { t: 'Odpri Google AI Studio', fn: aiSetupOpen }]);
}

/* ================= govor -> besedilo ================= */
const TR_PROMPT = 'Natančno prepiši govor iz tega zvočnega posnetka. Govor je običajno v slovenščini; če je v drugem jeziku, ga prepiši v tem jeziku. Dodaj ločila in razdeli besedilo v odstavke. Vrni SAMO prepis, brez uvoda, komentarjev in oznak govorcev. Če je kakšen del neslišen, ga izpusti. Ne izmišljaj si besed in ne ponavljaj besed v zanki. Če v posnetku ni govora, vrni prazen odgovor.';
function toRate(pcm, rate) {
  if (pcm.rate <= rate) return pcm;
  const src = pcm.samples(), r = pcm.rate / rate, n = Math.floor(src.length / r), out = new Int16Array(n);
  for (let i = 0; i < n; i++) { const a = Math.floor(i * r), b = Math.max(a + 1, Math.floor((i + 1) * r)); let s = 0; for (let k = a; k < b; k++) s += src[k]; out[i] = s / (b - a); }
  return new Pcm(rate, out);
}
function chunkBounds(p, maxSec = 240) {
  const total = p.dur; if (total <= maxSec * 1.25) return [[0, total]];
  const sil = findSilences(p), cuts = []; let from = 0;
  while (total - from > maxSec * 1.25) {
    const target = from + maxSec; let best = target, bd = 1e9;
    for (const [a, b] of sil) { const mid = (a + b) / 2; if (mid > from + maxSec * 0.5 && mid < from + maxSec * 1.25 && Math.abs(mid - target) < bd) { bd = Math.abs(mid - target); best = mid; } }
    cuts.push([from, best]); from = best;
  }
  cuts.push([from, total]); return cuts;
}
async function transcribePcm(pcm, ui, parts, anch) {   // anch: [[t0, t1, znak0, znak1], …] za označevanje ob predvajanju
  const p = toRate(pcm, 16000), ch = chunkBounds(p), r = p.rate, s = p.samples();
  for (let k = 0; k < ch.length; k++) {
    ui.set(ch.length > 1 ? `Pretvarjam govor v besedilo … (del ${k + 1} od ${ch.length})` : 'Pretvarjam govor v besedilo …');
    const a = Math.round(ch[k][0] * r), b = Math.min(s.length, Math.round(ch[k][1] * r));
    const seg = new Pcm(r, s.slice(a, b));
    let mx = 0; for (const v of seg.peaks) if (v > mx) mx = v;
    if (mx < 0.015) { continue; }
    try {
      const t = await aiCall([{ text: TR_PROMPT }, { mime: 'audio/wav', b64: await blobB64(wavBlob(seg)) }], { audio: true, fast: true, timeout: 180000, signal: ui.signal });
      const tt = t.trim(); if (tt && anch) { const st = parts.filter(Boolean).join('\n\n').length + (parts.some(Boolean) ? 2 : 0); anch.push([ch[k][0], ch[k][1], st, st + tt.length]); }
      parts.push(tt);
    } catch (e) { e.partial = parts.filter(Boolean).join('\n\n'); throw e; }
    if (k < ch.length - 1) await waitFor(1200, ui.signal);
  }
  return parts.filter(Boolean).join('\n\n');
}

/* ================= pisanje zapiskov ================= */
/* jezik zapiskov: slovenščina (privzeto), italijanščina ali angleščina; naslovi razdelkov in glave tabel so v izbranem jeziku */
const AI_LANG = {
  sl: 'Piši v knjižni slovenščini (razen če je vir v drugem jeziku in uporabnik ne zahteva drugače). Pazi na slovenske črke (č, š, ž) in pravilne končnice.',
  it: 'Piši v knjižni italijanščini (italiano standard), tudi če je vir v slovenščini ali drugem jeziku: vsebino zvesto prevedi. Tudi naslove razdelkov in glave tabel (Povzetek, Ključni pojmi, Vprašanja za ponavljanje, Sklepi, Naloge, Odprta vprašanja, Bistvo …) napiši v italijanščini (Riassunto, Concetti chiave, Domande di ripasso, Decisioni, Compiti, Questioni aperte, Punti chiave …); oznaki V in O zamenjaj z D in R. Pazi na pravilne naglase (à, è, é, ì, ò, ù) in črkovanje. Izjema: uporabnik v dodatnem navodilu izrecno zahteva drug jezik.',
  en: 'Piši v knjižni angleščini (standard English), tudi če je vir v slovenščini ali drugem jeziku: vsebino zvesto prevedi. Tudi naslove razdelkov in glave tabel (Povzetek, Ključni pojmi, Vprašanja za ponavljanje, Sklepi, Naloge, Odprta vprašanja, Bistvo …) napiši v angleščini (Summary, Key terms, Review questions, Decisions, Action items, Open questions, Key points …); oznaki V in O zamenjaj s Q in A. Pazi na pravilno črkovanje. Izjema: uporabnik v dodatnem navodilu izrecno zahteva drug jezik.'
};
const AI_SYS_HEAD = 'Si pomočnik za pisanje zapiskov (učenje, delo, sestanki). ', AI_SYS_TAIL = ' Vsebino povzemaj zvesto viru: ničesar ne izmišljaj in ne dodajaj dejstev, ki jih v viru ni. Nejasna mesta označi z [nejasno]. Izhod je izključno Markdown, brez ograd ``` in brez uvodnih ali zaključnih pripomb. Dovoljeni elementi: ena vrstica z # naslovom na začetku, ## in ### podnaslovi, odstavki, alineje (- ), oštevilčeni seznami (1. ), **krepko** za ključne pojme, *poševno*, citati (> ) za pomembna pravila ali opozorila ter preproste tabele (| a | b | z ločilno vrstico |---|---|) za primerjave.';
const AI_SYS = AI_SYS_HEAD + AI_LANG.sl + AI_SYS_TAIL;
const aiSys = lg => AI_SYS_HEAD + (AI_LANG[lg] || AI_LANG.sl) + AI_SYS_TAIL;
/* dodatek k navodilu sloga: izbrani jezik zapiskov (izrecno, ker so navodila slogov v slovenščini) */
const langInst = lg => lg && lg !== 'sl' && LANGS[lg] ? ' Jezik zapiskov: ' + LANGS[lg].sl + ' (tudi vsi naslovi razdelkov in glave tabel v tem jeziku).' : '';
const STYLES = {
  study: ['Lepi učni zapiski', 'Naredi pregledne, lepe učne zapiske: kratek naslov (#), pod njim razdelek ## Povzetek (2–3 stavki), nato razdelke z jasnimi podnaslovi, alineje, ključne pojme krepko in, kjer pomaga, tabele. Na koncu dodaj ## Ključni pojmi (pojem – kratka razlaga) in ## Vprašanja za ponavljanje (5–8 vprašanj).'],
  meeting: ['Zapisnik sestanka', 'Naredi zapisnik: naslov (#), ## Povzetek (2–3 stavki), ## Sklepi (alineje), ## Naloge (tabela s stolpci Kaj | Kdo | Do kdaj; če podatka ni, napiši –), ## Odprta vprašanja. Brez učnih vprašanj.'],
  summary: ['Splošen povzetek', 'Naredi pregleden povzetek za odraslega bralca: naslov (#), ## Bistvo (2–3 stavki), nato razdelke s podnaslovi in alinejami ter ## Kaj storiti naprej, če iz vsebine izhajajo konkretna dejanja. Brez učnih vprašanj in brez razlag, kot da bi bralec študiral.'],
  short: ['Kratki (samo bistvo)', 'Naredi zelo kratke zapiske: naslov (#) in samo najpomembnejše točke v alinejah (največ ena stran). Brez uvodov.'],
  detail: ['Podrobni', 'Naredi podrobne zapiske, ki ohranijo vse pomembne podrobnosti, primere, imena, letnice in številke. Strukturiraj s podnaslovi in alinejami. Začni z naslovom (#).'],
  exam: ['Za izpit', 'Naredi zapiske za pripravo na izpit: naslov (#), poudari definicije, formule, pravila, primerjave (v tabelah) in pogoste pasti. Na koncu dodaj ## Vprašanja in odgovori (8–12 parov, vsak v svoji alineji: **V:** … **O:** …).'],
  raw: ['Samo čist prepis', 'Besedilo samo očisti: popravi ločila, črkovanje in odstavke, odstrani polnila in ponavljanja, vsebine pa NE povzemaj in ne krajšaj. Začni s kratkim naslovom (#). Pri fotografijah čim bolj dobesedno prepiši vsebino in ohrani strukturo (naslovi, alineje, tabele).']
};
function styleDlg(o) {
  return new Promise(res => {
    const w = document.createElement('div'), who = 'Google (Gemini)';
    const info = o.audio ? 'Posnetek se pošlje Googlu (Gemini) za pretvorbo v besedilo, besedilo pa ' + who + ' za pisanje zapiskov.' : o.kind === 'text' ? 'Besedilo se pošlje: ' + who + '.' : 'Slike se pošljejo: ' + who + '.';
    w.innerHTML = `<label class="l">Slog zapiskov</label><select class="txt" id="sd-style">${Object.entries(STYLES).map(([k, v]) => `<option value="${k}">${esc(v[0])}</option>`).join('')}</select>
      <label class="l">Jezik zapiskov</label><select class="txt" id="sd-lang">${Object.entries(LANGS).map(([k, v]) => `<option value="${k}">${esc(v.name)}</option>`).join('')}</select>
      <label class="l">Predmet ali tema</label><select class="txt" id="sd-sub"><option value="">Brez predmeta</option>${S.subjects.map(s => `<option>${esc(s)}</option>`).join('')}</select>
      <label class="l">Dodatno navodilo (neobvezno)</label><input class="txt" id="sd-extra" placeholder="npr. poudari letnice">
      <p class="hint" style="text-align:left;padding:10px 0 0">${esc(info)} Ne pošiljaj občutljivih podatkov.</p>`;
    dlg(o.title, w, [{ t: 'Prekliči', fn: () => res(null) }, { t: 'Začni', fn: () => { const v = { style: $('#sd-style', w).value, lang: $('#sd-lang', w).value, subject: $('#sd-sub', w).value, extra: $('#sd-extra', w).value.trim() }; S.style = v.style; S.nlang = v.lang; saveS(); res(v); } }], { onCancel: () => res(null) });
    $('#sd-style', w).value = S.style || (S.airole === 'general' ? 'summary' : 'study'); $('#sd-lang', w).value = langOk(o.lang) ? o.lang : langOk(S.nlang) ? S.nlang : 'sl'; $('#sd-sub', w).value = S.subjects.includes(o.subject) ? o.subject : '';
  });
}
async function aiNotes(o) {
  const lg = langOk(o.lang) ? o.lang : 'sl', inst = (STYLES[o.style] || STYLES.study)[1] + langInst(lg) + (o.extra ? ' Dodatno navodilo uporabnika: ' + o.extra : '');
  const parts = o.imgs
    ? [{ text: 'Priložene so fotografije strani zapiskov, po vrstnem redu. Najprej natančno in dobesedno preberi vso vsebino (tudi ročno pisavo in tabele; skice opiši v oklepaju); ne popačuj besed in ne izmišljaj. ' + inst }, ...o.imgs.map(b64 => ({ mime: 'image/jpeg', b64 }))]
    : [{ text: inst + '\n\n=== VIR (prepis govora) ===\n' + o.text }];
  return cleanMd(await aiCall(parts, { sys: aiSys(lg), signal: o.signal }));
}
async function aiCards(note, signal) {
  const src = (note.md || note.transcript || '').slice(0, 120000), lg = noteLang(note);
  const t = await aiCall([{ text: 'Iz spodnjih zapiskov naredi 12–25 kartic za učenje (vprašanje in odgovor) v ' + LANGS[lg].loc + '. Vprašanja naj bodo konkretna, odgovori kratki (1–2 stavka). Brez ponavljanja. Vrni SAMO JSON polje oblike [{"q":"vprašanje","a":"odgovor"}].\n\n=== ZAPISKI ===\n' + src }], { json: true, signal });
  const arr = parseJsonLoose(t);
  if (!Array.isArray(arr)) throw new AIError('Kartic ni bilo mogoče prebrati iz odgovora.', 'api');
  const cards = arr.filter(c => c && typeof c.q === 'string' && typeof c.a === 'string' && c.q.trim() && c.a.trim()).slice(0, 60).map(c => ({ q: c.q.trim(), a: c.a.trim() }));
  if (!cards.length) throw new AIError('Kartic ni bilo mogoče sestaviti.', 'api');
  return cards;
}
function newNote(o) { const t = Date.now(); return Object.assign({ id: uid(), title: 'Nov zapisek', subject: '', created: t, updated: t, md: '', transcript: '', recId: '', imgs: [], cards: [], prev: null }, o); }

/* posnetek -> zapiski */
async function noteFromRec(meta) {
  if (!aiProv(true)) { aiSetupDlg('Za pretvorbo govora v zapiske potrebuješ brezplačen Google (Gemini) ključ.'); return; }
  const o = await styleDlg({ title: 'Zapiski iz posnetka', audio: true, subject: meta.subject || FS.note });
  if (!o) return;
  const ui = busy('Pripravljam …'), parts = [], anch = []; let tr = meta.tr || '';
  try {
    if (!tr) {
      const ab = await DB.pcm(meta.id); if (!ab) throw new Error('Posnetka ni mogoče naložiti.');
      tr = await transcribePcm(new Pcm(meta.rate, new Int16Array(ab)), ui, parts, anch);
      if (tr.trim()) { meta.tr = tr; meta.trA = anch; await DB.put(meta); }
    } else ui.set('Uporabljam že shranjen prepis …');
    if (!tr.trim()) throw new AIError('V posnetku nisem zaznala govora.', 'empty');
    ui.set('Pišem zapiske …');
    const md = await aiNotes({ ...o, text: tr, signal: ui.signal });
    const n = newNote({ title: titleOf(md) || meta.name, subject: o.subject, lang: o.lang, md, transcript: tr, recId: meta.id });
    await DB.putNote(n); const bg = ui.end(); try { narrAuto(n); } catch (e) { } jobSay(bg, 'Zapiski so pripravljeni.', '#note/' + n.id);
  } catch (e) {
    const bg = ui.end();
    const have = (tr || e.partial || '').trim();
    if (have && !(e && e.name === 'AbortError' && !tr)) {
      const n = newNote({ title: meta.name, subject: o.subject, lang: detectLang(have, o.lang), md: '', transcript: have, recId: meta.id });
      await DB.putNote(n);
      aiFail(e, 'Prepis govora je shranjen v novem zapisku. Tam tapni ✨ AI → »Naredi zapiske iz prepisa«, ko bo AI spet na voljo.', bg);
      return;
    }
    aiFail(e, '', bg);
  }
}

/* fotografije -> zapiski */
async function imgPrep(blob, side = 1800, q = 0.85, tside = 1000) {
  let bmp;
  try { bmp = await createImageBitmap(blob, { imageOrientation: 'from-image' }); }
  catch (e) { bmp = await new Promise((ok, no) => { const im = new Image(); im.onload = () => ok(im); im.onerror = () => no(new Error('Slike ni mogoče odpreti.')); im.src = URL.createObjectURL(blob); }); }
  const W = bmp.width || bmp.naturalWidth, H = bmp.height || bmp.naturalHeight;
  const mk = (side, q) => { const k = Math.min(1, side / Math.max(W, H)), cv = document.createElement('canvas'); cv.width = Math.round(W * k); cv.height = Math.round(H * k); cv.getContext('2d').drawImage(bmp, 0, 0, cv.width, cv.height); return cv.toDataURL('image/jpeg', q); };
  const big = mk(side, q), small = mk(tside, 0.7);
  try { bmp.close && bmp.close(); } catch (e) { }
  return { b64: big.split(',')[1], thumb: small };
}
/* Gemini sprejme največ približno 20 MB na zahtevo: pri več straneh slike zmanjšamo, po potrebi še enkrat */
async function imgPrepMany(blobs, ui) {
  const many = blobs.length > 8; let pr = [];
  for (const b of blobs) pr.push(await imgPrep(b, many ? 1500 : 1800, many ? 0.78 : 0.85, many ? 800 : 1000));
  if (pr.reduce((a, x) => a + x.b64.length, 0) > 14e6) { pr = []; ui.set('Zmanjšujem slike …'); for (const b of blobs) pr.push(await imgPrep(b, 1200, 0.68, 700)); }
  return pr;
}
async function noteFromImages(blobs) {
  if (!aiProv(false)) { aiSetupDlg('Za pretvorbo fotografij v zapiske potrebuješ brezplačen Google (Gemini) ključ.'); return; }
  if (blobs.length > 20) { toast('Uporabljenih bo prvih 20 strani.'); blobs = blobs.slice(0, 20); }
  const o = await styleDlg({ title: 'Zapiski iz fotografij (' + pl(blobs.length, 'stran', 'strani', 'strani', 'strani') + ')', subject: FS.note });
  if (!o) return;
  const ui = busy('Pripravljam slike …');
  try {
    const pr = await imgPrepMany(blobs, ui);
    ui.set('Berem in urejam zapiske …');
    const md = await aiNotes({ ...o, imgs: pr.map(p => p.b64), signal: ui.signal });
    const n = newNote({ title: titleOf(md) || 'Zapiski s fotografij', subject: o.subject, lang: o.lang, md, imgs: pr.map(p => p.thumb) });
    await DB.putNote(n); const bg = ui.end(); try { narrAuto(n); } catch (e) { } jobSay(bg, 'Zapiski so pripravljeni.', '#note/' + n.id);
  } catch (e) { const bg = ui.end(); aiFail(e, '', bg); }
}

/* kamera: slikaš stran za stranjo (slikaš naprej), na koncu »Končano« pošlje strani v zapiske.
 * Povečava (ščipanje, gumbi), bliskavica, ostrenje z dotikom, menjava kamere, osvetlitev, časovnik, mreža, pregled in brisanje strani. */
const CAM = { stream: null, track: null, shots: [], thumbs: [], pend: 0, done: null, facing: 'environment', caps: {}, z: 1, zmin: 1, zmax: 4, hw: false, torch: false, timer: 0, cd: 0, cdT: 0, rev: -1, revUrl: '', zRaf: 0, zvT: 0 };
const camShown = () => { const c = $('#cam'); return !!c && !c.hidden; };
function updCam() {
  const n = CAM.shots.length;
  $('#cam-badge').textContent = n; $('#cam-done').disabled = !n || CAM.pend > 0;
  const last = $('#cam-last'); last.style.visibility = n ? 'visible' : 'hidden';
  if (n) { $('#cam-lastimg').src = CAM.thumbs[n - 1] || ''; $('#cam-lastn').textContent = n; }
  $('#cam-hint').hidden = n > 0;
}
function camLayout() {
  const v = $('#cam-v'), fr = $('#cam-frame'), vw = v.videoWidth, vh = v.videoHeight; if (!vw || !vh) return;
  const k = Math.min(window.innerWidth / vw, window.innerHeight / vh);
  fr.style.width = Math.round(vw * k) + 'px'; fr.style.height = Math.round(vh * k) + 'px';
}
window.addEventListener('resize', () => { if (camShown()) camLayout(); });
$('#cam-v').addEventListener('resize', () => { if (camShown()) camLayout(); });
const camAdv = c => { try { const p = CAM.track && CAM.track.applyConstraints({ advanced: [c] }); if (p && p.catch) p.catch(() => { }); } catch (e) { } };
async function camStart() {
  try { CAM.stream && CAM.stream.getTracks().forEach(t => t.stop()); } catch (e) { }
  CAM.stream = CAM.track = null; CAM.torch = false;
  if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) throw Object.assign(new Error('Kamera ni podprta.'), { name: 'NoMediaDevices' });
  let st;
  try { st = await navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: CAM.facing }, width: { ideal: 2560 }, height: { ideal: 1920 } }, audio: false }); }
  catch (e) { if (e && (e.name === 'OverconstrainedError' || e.name === 'NotReadableError')) st = await navigator.mediaDevices.getUserMedia({ video: true, audio: false }); else throw e; }
  if (!camShown()) { st.getTracks().forEach(t => t.stop()); return; }   // medtem so kamero zaprli
  CAM.stream = st; const v = $('#cam-v'); v.srcObject = st; await v.play();
  camCaps(); camLayout();
}
function camCaps() {
  const t = CAM.track = CAM.stream.getVideoTracks()[0]; let c = {};
  try { c = (t.getCapabilities && t.getCapabilities()) || {}; } catch (e) { }
  CAM.caps = c; const z = c.zoom;
  if (z && typeof z.max === 'number' && z.max > z.min) { CAM.hw = true; CAM.zmin = z.min; CAM.zmax = Math.min(z.max, 10); }
  else { CAM.hw = false; CAM.zmin = 1; CAM.zmax = 4; }
  $('#cam-v').style.transform = ''; CAM.z = Math.max(CAM.zmin, Math.min(CAM.zmax, 1));
  if (CAM.hw) camAdv({ zoom: CAM.z });
  if (c.focusMode && c.focusMode.indexOf && c.focusMode.indexOf('continuous') >= 0) camAdv({ focusMode: 'continuous' });
  const fl = $('#cam-fl'); fl.hidden = !c.torch; camTorchUi();
  const ex = $('#cam-ex'), er = $('#cam-exr'), ec = c.exposureCompensation;
  ex.hidden = !(ec && ec.max > ec.min); $('#cam-exp').hidden = true; ex.classList.remove('on');
  if (!ex.hidden) { er.min = ec.min; er.max = ec.max; er.step = ec.step || (ec.max - ec.min) / 20; let cv = 0; try { cv = (t.getSettings() || {}).exposureCompensation || 0; } catch (e) { } er.value = cv; }
  $('#cam-gr').classList.toggle('on', !!S.camGrid); $('#cam-grid').hidden = !S.camGrid;
  camZoomUi(); camLevels();
  try { navigator.mediaDevices.enumerateDevices().then(ds => { $('#cam-flip').style.visibility = ds.filter(d => d.kind === 'videoinput').length > 1 ? 'visible' : 'hidden'; }).catch(() => { }); } catch (e) { }
}
function camLevels() {
  const box = $('#cam-zoom'); box.innerHTML = '';
  const lv = []; [0.5, 1, 2, 3, 5].forEach(z => { if (z >= CAM.zmin - 0.01 && z <= CAM.zmax + 0.01) lv.push(z); });
  if (CAM.zmax > 4 && lv.indexOf(5) < 0) lv.push(Math.floor(CAM.zmax));
  if (!CAM.hw && lv.indexOf(4) < 0) lv.push(4);
  lv.sort((a, b) => a - b).filter((z, i, A) => A.indexOf(z) === i).forEach(z => {
    const b = document.createElement('button'); b.textContent = String(z).replace('.', ',') + '×'; b.dataset.z = z; b.onclick = () => camZoom(z); box.append(b);
  });
  camZoomUi();
}
function camZoomUi() {
  const bs = $$('#cam-zoom button'); let best = null, bd = 1e9;
  bs.forEach(b => { const d = Math.abs(+b.dataset.z - CAM.z); if (d < bd) { bd = d; best = b; } });
  bs.forEach(b => { b.classList.toggle('on', b === best && bd < 0.2); });
  if (best && bd >= 0.2) { /* vmesna vrednost: gumb ostane neoznačen, napis pokaže številko */ }
}
function camZoom(z) {
  z = Math.max(CAM.zmin, Math.min(CAM.zmax, z)); if (!isFinite(z)) return; CAM.z = z;
  if (CAM.hw) { if (!CAM.zRaf) CAM.zRaf = requestAnimationFrame(() => { CAM.zRaf = 0; camAdv({ zoom: CAM.z }); }); }
  else $('#cam-v').style.transform = 'scale(' + z + ')';
  camZoomUi();
  const zv = $('#cam-zv'); zv.textContent = (Math.round(z * 10) / 10).toString().replace('.', ',') + '×'; zv.classList.add('on'); clearTimeout(CAM.zvT); CAM.zvT = setTimeout(() => zv.classList.remove('on'), 900);
}
function camFocus(x, y) {
  const fr = $('#cam-frame'), r = fr.getBoundingClientRect(), f = $('#cam-focus');
  f.style.left = (x - r.left - 35) + 'px'; f.style.top = (y - r.top - 35) + 'px'; f.classList.remove('go'); void f.offsetWidth; f.classList.add('go');
  const fm = CAM.caps.focusMode || [];
  if (fm.indexOf && fm.indexOf('single-shot') >= 0) {
    camAdv({ focusMode: 'single-shot', pointsOfInterest: [{ x: Math.max(0, Math.min(1, (x - r.left) / r.width)), y: Math.max(0, Math.min(1, (y - r.top) / r.height)) }] });
    setTimeout(() => { if (camShown() && fm.indexOf('continuous') >= 0) camAdv({ focusMode: 'continuous' }); }, 2500);
  }
}
function camTorchUi() { const b = $('#cam-fl'); b.innerHTML = ic(CAM.torch ? 'flash' : 'flashoff'); b.classList.toggle('on', CAM.torch); }
function camTimerUi() { $('#cam-tm-l').textContent = CAM.timer ? CAM.timer + ' s' : ''; $('#cam-tm').classList.toggle('on', !!CAM.timer); }
async function camOpen(done) {
  CAM.shots = []; CAM.thumbs = []; CAM.pend = 0; CAM.done = done; CAM.facing = 'environment'; CAM.timer = 0; CAM.rev = -1;
  $('#cam').hidden = false; $('#cam-rev').hidden = true; $('#cam-exp').hidden = true; camTimerUi(); camTorchUi(); $('#cam-flip').style.visibility = 'hidden'; updCam(); keepOn(true, 'cam');
  try { await camStart(); }
  catch (e) {
    camClose();
    dlg('Kamera ni na voljo', '<p>' + esc(e.name === 'NotAllowedError' ? 'Dovoli uporabo kamere: Nastavitve → Aplikacije → SnemalniZapiski → Dovoljenja → Kamera.' : 'Kamere ni mogoče odpreti: ' + (e.message || e.name)) + '</p>', [{ t: 'V redu' }]);
  }
}
function camClose() {
  const c = $('#cam'); if (!c || c.hidden) return; c.hidden = true;
  camCdStop(); camRevClose(); keepOn(false, 'cam');
  try { CAM.stream && CAM.stream.getTracks().forEach(t => t.stop()); } catch (e) { }
  CAM.stream = CAM.track = null; try { $('#cam-v').srcObject = null; $('#cam-v').style.transform = ''; } catch (e) { }
}
/* nazaj: najprej zapre pregled, nato vpraša, če so strani že posnete */
function camBack() {
  if (!camShown()) return;
  if (!$('#cam-rev').hidden) { camRevClose(); return; }
  if (CAM.shots.length) confirmD('Zavržem fotografije?', 'Posnetih strani: ' + CAM.shots.length + '. Če zapreš kamero, bodo zavržene.', 'Zavrži').then(ok => { if (ok) camClose(); });
  else camClose();
}
function camCdStop() { clearInterval(CAM.cdT); CAM.cd = 0; const e = $('#cam-cd'); if (e) e.hidden = true; }
function camShoot() {
  if (CAM.cd) { camCdStop(); return; }
  if (!CAM.timer) { camSnap(); return; }
  CAM.cd = CAM.timer; const e = $('#cam-cd'); e.hidden = false; e.textContent = CAM.cd;
  CAM.cdT = setInterval(() => { CAM.cd--; if (CAM.cd <= 0) { camCdStop(); camSnap(); } else $('#cam-cd').textContent = CAM.cd; }, 1000);
}
function camSnap() {
  const v = $('#cam-v'); if (!v.videoWidth) return;
  const z = CAM.hw ? 1 : CAM.z, vw = v.videoWidth, vh = v.videoHeight, sw = vw / z, sh = vh / z, sx = (vw - sw) / 2, sy = (vh - sh) / 2;
  const k = Math.min(1, 2200 / Math.max(sw, sh)), cv = document.createElement('canvas'); cv.width = Math.round(sw * k); cv.height = Math.round(sh * k);
  cv.getContext('2d').drawImage(v, sx, sy, sw, sh, 0, 0, cv.width, cv.height);
  const th = document.createElement('canvas'), tk = 160 / Math.max(cv.width, cv.height); th.width = Math.max(1, Math.round(cv.width * tk)); th.height = Math.max(1, Math.round(cv.height * tk)); th.getContext('2d').drawImage(cv, 0, 0, th.width, th.height);
  const tu = th.toDataURL('image/jpeg', 0.7); CAM.pend++; updCam();
  cv.toBlob(b => { CAM.pend--; if (b && camShown()) { CAM.shots.push(b); CAM.thumbs.push(tu); } updCam(); }, 'image/jpeg', 0.9);
  v.classList.add('flash'); setTimeout(() => v.classList.remove('flash'), 120);
  try { navigator.vibrate && navigator.vibrate(12); } catch (e) { }
}
/* pregled posnetih strani */
function camRev(i) {
  const n = CAM.shots.length; if (!n) { camRevClose(); return; }
  i = Math.max(0, Math.min(n - 1, i)); CAM.rev = i;
  if (CAM.revUrl) URL.revokeObjectURL(CAM.revUrl); CAM.revUrl = URL.createObjectURL(CAM.shots[i]);
  $('#cam-rimg').src = CAM.revUrl; $('#cam-rn').textContent = (i + 1) + ' / ' + n; $('#cam-rev').hidden = false;
  $('#cam-rl').style.visibility = i > 0 ? 'visible' : 'hidden'; $('#cam-rr').style.visibility = i < n - 1 ? 'visible' : 'hidden';
}
function camRevClose() { const r = $('#cam-rev'); if (r) r.hidden = true; CAM.rev = -1; if (CAM.revUrl) { URL.revokeObjectURL(CAM.revUrl); CAM.revUrl = ''; } }
$('#cam-shot').onclick = camShoot;
$('#cam-x').onclick = camBack;
$('#cam-done').onclick = () => { if (CAM.pend) return; const s = CAM.shots.slice(), f = CAM.done; camClose(); if (s.length && f) f(s); };
$('#cam-last').onclick = () => camRev(CAM.shots.length - 1);
$('#cam-rx').onclick = camRevClose;
$('#cam-rl').onclick = () => camRev(CAM.rev - 1);
$('#cam-rr').onclick = () => camRev(CAM.rev + 1);
$('#cam-rdel').onclick = () => { const i = CAM.rev; if (i < 0) return; CAM.shots.splice(i, 1); CAM.thumbs.splice(i, 1); updCam(); camRev(Math.min(i, CAM.shots.length - 1)); };
$('#cam-fl').onclick = () => { CAM.torch = !CAM.torch; camAdv({ torch: CAM.torch }); camTorchUi(); };
$('#cam-gr').onclick = () => { S.camGrid = !S.camGrid; saveS(); $('#cam-gr').classList.toggle('on', S.camGrid); $('#cam-grid').hidden = !S.camGrid; };
$('#cam-tm').onclick = () => { CAM.timer = CAM.timer === 0 ? 3 : CAM.timer === 3 ? 10 : 0; camTimerUi(); };
$('#cam-ex').onclick = () => { const p = $('#cam-exp'); p.hidden = !p.hidden; $('#cam-ex').classList.toggle('on', !p.hidden); };
$('#cam-exr').oninput = e => camAdv({ exposureCompensation: +e.target.value });
$('#cam-flip').onclick = async () => {
  CAM.facing = CAM.facing === 'environment' ? 'user' : 'environment';
  try { await camStart(); } catch (e) { CAM.facing = CAM.facing === 'environment' ? 'user' : 'environment'; try { await camStart(); } catch (x) { camClose(); toast('Kamere ni mogoče zamenjati.'); } }
};
/* ščipanje za povečavo, dotik za ostrenje, kolesce na računalniku */
(function () {
  const fr = $('#cam-frame'), pts = new Map(); let d0 = 0, z0 = 1, tT = 0, tX = 0, tY = 0, moved = false;
  const dist = () => { const a = [...pts.values()]; return Math.hypot(a[0].x - a[1].x, a[0].y - a[1].y) || 1; };
  fr.addEventListener('pointerdown', e => { try { fr.setPointerCapture(e.pointerId); } catch (x) { } pts.set(e.pointerId, { x: e.clientX, y: e.clientY }); if (pts.size === 2) { d0 = dist(); z0 = CAM.z; moved = true; } else { tT = Date.now(); tX = e.clientX; tY = e.clientY; moved = false; } });
  fr.addEventListener('pointermove', e => { if (!pts.has(e.pointerId)) return; pts.set(e.pointerId, { x: e.clientX, y: e.clientY }); if (pts.size === 2) camZoom(z0 * dist() / d0); else if (Math.hypot(e.clientX - tX, e.clientY - tY) > 12) moved = true; });
  const up = e => { const was = pts.size; pts.delete(e.pointerId); if (was === 1 && !moved && Date.now() - tT < 500 && e.type === 'pointerup') camFocus(e.clientX, e.clientY); };
  fr.addEventListener('pointerup', up); fr.addEventListener('pointercancel', up);
  fr.addEventListener('wheel', e => { e.preventDefault(); camZoom(CAM.z * (e.deltaY < 0 ? 1.1 : 0.9)); }, { passive: false });
  document.addEventListener('keydown', e => {
    if (!camShown() || !$('#cam-rev').hidden) return;
    if (e.key === ' ' || e.key === 'Enter') { e.preventDefault(); camShoot(); }
    else if (e.key === '+' || e.key === '=') camZoom(CAM.z + 0.25); else if (e.key === '-') camZoom(CAM.z - 0.25);
  });
})();

/* ================= uvoz zvočnih datotek ================= */
async function importAudio() {
  const files = await pickFile('audio/*,.m4a,.mp3,.wav,.ogg,.aac,.opus,.flac,.amr', true);
  for (const f of files) {
    const ui = busy('Uvažam »' + f.name + '« …');
    try {
      if (f.size > 120 * 1048576) throw new Error('Datoteka je prevelika (največ približno 120 MB).');
      const AC = window.AudioContext || window.webkitAudioContext, ctx = new AC();
      let buf; try { buf = await ctx.decodeAudioData(await f.arrayBuffer()); } finally { try { ctx.close(); } catch (e) { } }
      const rate = S.rate, off = new OfflineAudioContext(1, Math.max(1, Math.ceil(buf.duration * rate)), rate), src = off.createBufferSource();
      src.buffer = buf; src.connect(off.destination); src.start();
      const ch = (await off.startRendering()).getChannelData(0), i16 = new Int16Array(ch.length);
      for (let k = 0; k < ch.length; k++) { const v = ch[k]; i16[k] = (v < -1 ? -1 : v > 1 ? 1 : v) * 32767; }
      const meta = { id: uid(), name: f.name.replace(/\.[^.]+$/, '').slice(0, 80) || 'Uvoženo', created: Date.now(), dur: i16.length / rate, rate, bookmarks: [], size: i16.length * 2, subject: FS.rec || '' };
      await DB.put(meta, i16.buffer); ui.close(); toast('Uvoženo: ' + meta.name);
    } catch (e) { ui.close(); dlg('Uvoz ni uspel', '<p>' + esc((e && e.message) || 'Datoteke ni mogoče prebrati.') + '</p>', [{ t: 'V redu' }]); }
  }
  if (cur === 'list') renderList();
}
