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

/* okno z napredkom */
function busy(msg) {
  const ac = new AbortController(), w = document.createElement('div');
  w.innerHTML = '<div class="spin"></div><p class="bmsg"></p><p class="hint" style="padding:0">Ostani v aplikaciji, dokler se ne konča.</p>';
  const m = $('.bmsg', w); m.textContent = msg;
  dlg('Delam …', w, [{ t: 'Prekliči', fn: () => ac.abort() }], { modal: true });
  keepOn(true);
  return { signal: ac.signal, set: t => { m.textContent = t; }, close: () => { keepOn(false); closeDlg(); } };
}
function aiFail(e, extra) {
  if (e && e.name === 'AbortError') { toast('Preklicano.'); return; }
  const key = e && (e.code === 'key' || e.code === 'nokey');
  dlg('Ni uspelo', '<p>' + esc((e && e.message) || String(e)) + '</p>' + (extra ? '<p>' + esc(extra) + '</p>' : ''), [{ t: 'V redu' }, ...(key ? [{ t: 'Nastavitve AI', fn: aiSettings }] : [])]);
}
function aiSetupDlg(why) {
  dlg('Vklopi brezplačni AI', `<p>${esc(why)}</p><ol class="steps"><li>Tapni »Odpri Google AI Studio« in se prijavi z Google računom.</li><li>Tapni »Create API key« in nato »Copy« ob ključu.</li><li>Vrni se v aplikacijo: ključ se vnese sam.</li></ol><p class="hint" style="text-align:left;padding:0">Traja 2 minuti, brez kartice. Ključ je shranjen samo v tej aplikaciji.</p>`, [{ t: 'Pozneje' }, { t: 'Vnesi sama', fn: aiSettings }, { t: 'Odpri Google AI Studio', fn: aiSetupOpen }]);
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
async function transcribePcm(pcm, ui, parts) {
  const p = toRate(pcm, 16000), ch = chunkBounds(p), r = p.rate, s = p.samples();
  for (let k = 0; k < ch.length; k++) {
    ui.set(ch.length > 1 ? `Pretvarjam govor v besedilo … (del ${k + 1} od ${ch.length})` : 'Pretvarjam govor v besedilo …');
    const a = Math.round(ch[k][0] * r), b = Math.min(s.length, Math.round(ch[k][1] * r));
    const seg = new Pcm(r, s.slice(a, b));
    let mx = 0; for (const v of seg.peaks) if (v > mx) mx = v;
    if (mx < 0.015) { continue; }
    try {
      const t = await aiCall([{ text: TR_PROMPT }, { mime: 'audio/wav', b64: await blobB64(wavBlob(seg)) }], { audio: true, fast: true, timeout: 180000, signal: ui.signal });
      parts.push(t.trim());
    } catch (e) { e.partial = parts.filter(Boolean).join('\n\n'); throw e; }
    if (k < ch.length - 1) await waitFor(1200, ui.signal);
  }
  return parts.filter(Boolean).join('\n\n');
}

/* ================= pisanje zapiskov ================= */
const AI_SYS = 'Si pomočnik za učenje. Piši v knjižni slovenščini (razen če je vir v drugem jeziku in uporabnik ne zahteva drugače). Pazi na slovenske črke (č, š, ž) in pravilne končnice. Vsebino povzemaj zvesto viru: ničesar ne izmišljaj in ne dodajaj dejstev, ki jih v viru ni. Nejasna mesta označi z [nejasno]. Izhod je izključno Markdown, brez ograd ``` in brez uvodnih ali zaključnih pripomb. Dovoljeni elementi: ena vrstica z # naslovom na začetku, ## in ### podnaslovi, odstavki, alineje (- ), oštevilčeni seznami (1. ), **krepko** za ključne pojme, *poševno*, citati (> ) za pomembna pravila ali opozorila ter preproste tabele (| a | b | z ločilno vrstico |---|---|) za primerjave.';
const STYLES = {
  study: ['Lepi učni zapiski', 'Naredi pregledne, lepe učne zapiske: kratek naslov (#), pod njim razdelek ## Povzetek (2–3 stavki), nato razdelke z jasnimi podnaslovi, alineje, ključne pojme krepko in, kjer pomaga, tabele. Na koncu dodaj ## Ključni pojmi (pojem – kratka razlaga) in ## Vprašanja za ponavljanje (5–8 vprašanj).'],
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
      <label class="l">Predmet</label><select class="txt" id="sd-sub"><option value="">Brez predmeta</option>${S.subjects.map(s => `<option>${esc(s)}</option>`).join('')}</select>
      <label class="l">Dodatno navodilo (neobvezno)</label><input class="txt" id="sd-extra" placeholder="npr. poudari letnice">
      <p class="hint" style="text-align:left;padding:10px 0 0">${esc(info)} Ne pošiljaj občutljivih podatkov.</p>`;
    dlg(o.title, w, [{ t: 'Prekliči', fn: () => res(null) }, { t: 'Začni', fn: () => { const v = { style: $('#sd-style', w).value, subject: $('#sd-sub', w).value, extra: $('#sd-extra', w).value.trim() }; S.style = v.style; saveS(); res(v); } }], { onCancel: () => res(null) });
    $('#sd-style', w).value = S.style || 'study'; $('#sd-sub', w).value = S.subjects.includes(o.subject) ? o.subject : '';
  });
}
async function aiNotes(o) {
  const inst = (STYLES[o.style] || STYLES.study)[1] + (o.extra ? ' Dodatno navodilo uporabnika: ' + o.extra : '');
  const parts = o.imgs
    ? [{ text: 'Priložene so fotografije strani zapiskov, po vrstnem redu. Najprej natančno in dobesedno preberi vso vsebino (tudi ročno pisavo in tabele; skice opiši v oklepaju); ne popačuj besed in ne izmišljaj. ' + inst }, ...o.imgs.map(b64 => ({ mime: 'image/jpeg', b64 }))]
    : [{ text: inst + '\n\n=== VIR (prepis govora) ===\n' + o.text }];
  return cleanMd(await aiCall(parts, { sys: AI_SYS, signal: o.signal }));
}
async function aiCards(note, signal) {
  const src = (note.md || note.transcript || '').slice(0, 120000);
  const t = await aiCall([{ text: 'Iz spodnjih zapiskov naredi 12–25 kartic za učenje (vprašanje in odgovor) v slovenščini. Vprašanja naj bodo konkretna, odgovori kratki (1–2 stavka). Brez ponavljanja. Vrni SAMO JSON polje oblike [{"q":"vprašanje","a":"odgovor"}].\n\n=== ZAPISKI ===\n' + src }], { json: true, signal });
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
  const ui = busy('Pripravljam …'), parts = []; let tr = meta.tr || '';
  try {
    if (!tr) {
      const ab = await DB.pcm(meta.id); if (!ab) throw new Error('Posnetka ni mogoče naložiti.');
      tr = await transcribePcm(new Pcm(meta.rate, new Int16Array(ab)), ui, parts);
      if (tr.trim()) { meta.tr = tr; await DB.put(meta); }
    } else ui.set('Uporabljam že shranjen prepis …');
    if (!tr.trim()) throw new AIError('V posnetku nisem zaznala govora.', 'empty');
    ui.set('Pišem zapiske …');
    const md = await aiNotes({ ...o, text: tr, signal: ui.signal });
    const n = newNote({ title: titleOf(md) || meta.name, subject: o.subject, md, transcript: tr, recId: meta.id });
    await DB.putNote(n); ui.close(); toast('Zapiski so pripravljeni.'); try { narrAuto(n); } catch (e) { } go('#note/' + n.id);
  } catch (e) {
    ui.close();
    const have = (tr || e.partial || '').trim();
    if (have && !(e && e.name === 'AbortError' && !tr)) {
      const n = newNote({ title: meta.name, subject: o.subject, md: '', transcript: have, recId: meta.id });
      await DB.putNote(n);
      aiFail(e, 'Prepis govora je shranjen v novem zapisku. Tam tapni ✨ AI → »Naredi zapiske iz prepisa«, ko bo AI spet na voljo.');
      return;
    }
    aiFail(e);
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
    const n = newNote({ title: titleOf(md) || 'Zapiski s fotografij', subject: o.subject, md, imgs: pr.map(p => p.thumb) });
    await DB.putNote(n); ui.close(); toast('Zapiski so pripravljeni.'); try { narrAuto(n); } catch (e) { } go('#note/' + n.id);
  } catch (e) { ui.close(); aiFail(e); }
}

/* kamera */
const CAM = { stream: null, shots: [], done: null };
function updCam() { $('#cam-n').textContent = CAM.shots.length ? pl(CAM.shots.length, 'stran', 'strani', 'strani', 'strani') : 'Slikaj stran zapiskov'; $('#cam-done').disabled = !CAM.shots.length; $('#cam-undo').disabled = !CAM.shots.length; }
async function camOpen(done) {
  CAM.shots = []; CAM.done = done; $('#cam').hidden = false; updCam();
  try {
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) throw Object.assign(new Error('Kamera ni podprta.'), { name: 'NoMediaDevices' });
    CAM.stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: 'environment' }, width: { ideal: 1920 }, height: { ideal: 1440 } }, audio: false });
    const v = $('#cam-v'); v.srcObject = CAM.stream; await v.play();
  } catch (e) {
    camClose();
    dlg('Kamera ni na voljo', '<p>' + esc(e.name === 'NotAllowedError' ? 'Dovoli uporabo kamere: Nastavitve → Aplikacije → SnemalniZapiski → Dovoljenja → Kamera.' : 'Kamere ni mogoče odpreti: ' + (e.message || e.name)) + '</p>', [{ t: 'V redu' }]);
  }
}
function camClose() {
  const c = $('#cam'); if (!c || c.hidden) return; c.hidden = true;
  try { CAM.stream && CAM.stream.getTracks().forEach(t => t.stop()); } catch (e) { }
  CAM.stream = null; try { $('#cam-v').srcObject = null; } catch (e) { }
}
$('#cam-shot').onclick = () => {
  const v = $('#cam-v'); if (!v.videoWidth) return;
  const k = Math.min(1, 2200 / Math.max(v.videoWidth, v.videoHeight)), cv = document.createElement('canvas');
  cv.width = Math.round(v.videoWidth * k); cv.height = Math.round(v.videoHeight * k); cv.getContext('2d').drawImage(v, 0, 0, cv.width, cv.height);
  cv.toBlob(b => { if (b) { CAM.shots.push(b); updCam(); } }, 'image/jpeg', 0.9);
  v.classList.add('flash'); setTimeout(() => v.classList.remove('flash'), 120);
};
$('#cam-undo').onclick = () => { CAM.shots.pop(); updCam(); };
$('#cam-x').onclick = camClose;
$('#cam-done').onclick = () => { const s = CAM.shots.slice(), f = CAM.done; camClose(); if (s.length && f) f(s); };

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
