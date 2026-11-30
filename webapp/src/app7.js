/* ================= Slovenski glas v oblaku (Gemini TTS): bere brez nameščanja glasov =================
 * Poskusi najprej Googlov glas; če ne uspe (kvota, omrežje, model), preostanek prebere glas naprave. */
class CvErr extends Error { constructor(msg, kind) { super(msg); this.kind = kind; } }
const CV = { ac: null, src: null, done: null, ctl: null, cool: 0, bad: new Set(), noted: 0, used: '' };
const CVOICES = ['Kore', 'Charon', 'Sulafat'];   // Googlovi glasovi, ki jih ponudimo (Gemini TTS)
const cvCan = () => S.voice === 'gemini' && !!S.gkey;
const cvOn = () => cvCan() && Date.now() > CV.cool && navigator.onLine !== false;
function cvStop() {
  try { if (CV.ctl) CV.ctl.abort(); } catch (e) { } CV.ctl = null;
  const s = CV.src; CV.src = null; if (s) { try { s.onended = null; s.stop(); } catch (e) { } }
  const d = CV.done; CV.done = null; if (d) d();
}
function cvPrime() {   // mora se zgoditi ob dotiku, sicer brskalnik ne dovoli zvoka
  try {
    if (!CV.ac) { const A = window.AudioContext || window.webkitAudioContext; if (A) CV.ac = new A(); }
    if (CV.ac && CV.ac.state === 'suspended') CV.ac.resume();
  } catch (e) { }
}
async function cvAudioCtx() {
  cvPrime(); if (!CV.ac) throw new CvErr('Brskalnik ne omogoča predvajanja zvoka.', 'play');
  if (CV.ac.state !== 'running') { try { await Promise.race([CV.ac.resume(), new Promise(r => setTimeout(r, 1200))]); } catch (e) { } }
  if (CV.ac.state !== 'running') throw new CvErr('Brskalnik ne dovoli samodejnega zvoka.', 'play');
  return CV.ac;
}
async function cvModels() {
  let ids = []; try { await gDiscover(); ids = (gDisc && gDisc.tts) || []; } catch (e) { }
  const good = ids.filter(i => !/lite|preview/.test(i) && gVer(i) >= 3.8).sort((a, b) => gVer(b) - gVer(a));   // slovenščino znajo šele glasovi 3.8 (ne Lite)
  return (good.length ? good : ['gemini-3.8-flash-tts']).filter(m => !CV.bad.has(m));
}
/* v odgovoru poiščemo zvočni blok (Interactions: steps[].content[]; starejše oblike: inlineData) */
function cvFind(o, out, depth) {
  if (!o || typeof o !== 'object' || depth > 8) return;
  if (typeof o.data === 'string' && o.data.length > 200 && (o.type === 'audio' || /audio/i.test(String(o.mime_type || o.mimeType || '')))) out.push(o);
  for (const k in o) cvFind(o[k], out, depth + 1);
}
function cvPcm(b64, mime) {
  const bin = atob(b64), n0 = bin.length, u = new Uint8Array(n0); for (let i = 0; i < n0; i++) u[i] = bin.charCodeAt(i);
  let rate = 24000, off = 0, ch = 1; const m = /rate=(\d+)/.exec(mime || ''); if (m) rate = +m[1];
  const dv = new DataView(u.buffer);
  if (n0 > 44 && u[0] === 82 && u[1] === 73 && u[2] === 70 && u[3] === 70) {   // WAV (RIFF)
    ch = dv.getUint16(22, true) || 1; rate = dv.getUint32(24, true) || rate; off = 12; let ok = false;
    while (off + 8 <= n0) { const id = String.fromCharCode(u[off], u[off + 1], u[off + 2], u[off + 3]), sz = dv.getUint32(off + 4, true); if (id === 'data') { off += 8; ok = true; break; } off += 8 + sz + (sz & 1); }
    if (!ok) off = 44;
  }
  const n = Math.floor((n0 - off) / (2 * ch)); if (n < 100) return null;
  const f = new Float32Array(n); for (let i = 0; i < n; i++) f[i] = dv.getInt16(off + i * 2 * ch, true) / 32768;
  return { rate, f };
}
async function cvSpeak(text, sig) {
  const models = await cvModels(); let last = null;
  if (!models.length) throw new CvErr('Googlov glas na tvojem ključu ni na voljo.', 'model');
  for (const model of models) {
    const ctl = new AbortController(); let tOut = false;
    const onAb = () => ctl.abort(); if (sig) { if (sig.aborted) throw new DOMException('Preklicano', 'AbortError'); sig.addEventListener('abort', onAb, { once: true }); }
    const tm = setTimeout(() => { tOut = true; ctl.abort(); }, 60000);
    try {
      const r = await fetch(GBASE + 'interactions?key=' + encodeURIComponent(S.gkey), {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, signal: ctl.signal,
        body: JSON.stringify({ model, input: [{ type: 'user_input', content: [{ type: 'text', text }] }], response_format: { type: 'audio' }, generation_config: { speech_config: [{ voice: CVOICES.includes(S.cvoice) ? S.cvoice : 'Kore' }] } })
      });
      const d = await r.json().catch(() => ({}));
      if (!r.ok) {
        const msg = (d && d.error && d.error.message) || ('HTTP ' + r.status);
        if (r.status === 429) { CV.cool = Date.now() + 3 * 60000; throw new CvErr('Brezplačna kvota Googlovega glasu je trenutno porabljena.', 'quota'); }
        if (r.status === 401 || r.status === 403) { CV.cool = Date.now() + 30 * 60000; throw new CvErr(msg, 'key'); }
        if (r.status === 404 || r.status === 400) { CV.bad.add(model); last = new CvErr(msg, 'model'); continue; }
        CV.cool = Date.now() + 60000; throw new CvErr(msg, 'api');
      }
      const out = []; cvFind(d, out, 0); const a = out[out.length - 1];
      const pcm = a && cvPcm(a.data, a.mime_type || a.mimeType);
      if (!pcm) { CV.cool = Date.now() + 60000; throw new CvErr('Google ni vrnil zvoka.', 'empty'); }
      CV.used = model; return pcm;
    } catch (e) {
      if (e instanceof CvErr) throw e;
      if (tOut) { CV.cool = Date.now() + 2 * 60000; throw new CvErr('Googlov glas se ni odzval.', 'timeout'); }
      if (e && e.name === 'AbortError') throw e;
      CV.cool = Date.now() + 30000; throw new CvErr('Povezava z Googlom ni uspela.', 'net');
    } finally { clearTimeout(tm); if (sig) sig.removeEventListener('abort', onAb); }
  }
  CV.cool = Date.now() + 10 * 60000; throw last || new CvErr('Googlov glas ni na voljo.', 'model');
}
function cvPlay(ac, pcm, onStart) {
  return new Promise((res, rej) => {
    const b = ac.createBuffer(1, pcm.f.length, pcm.rate); b.copyToChannel(pcm.f, 0);
    const s = ac.createBufferSource(); s.buffer = b; s.connect(ac.destination); CV.src = s;
    const wd = setTimeout(() => { CV.src = null; CV.done = null; rej(new CvErr('Zvok se ne predvaja.', 'play')); }, b.duration * 1000 + 5000);
    CV.done = () => { clearTimeout(wd); res(); };
    s.onended = () => { clearTimeout(wd); if (CV.src === s) CV.src = null; CV.done = null; res(); };
    if (onStart) { try { onStart(ac.currentTime + (ac.outputLatency || ac.baseLatency || 0)); } catch (e) { } }
    s.start();
  });
}
/* prvi stavek je kratek (hiter začetek), naslednji so daljši (manj zahtevkov) */
function cvGroups(text, lang) {
  const parts = ttsChunks(text, 300, lang), out = []; let cur = '';
  parts.forEach((p, i) => { if (i === 0) { out.push(p); return; } if (cur && (cur + ' ' + p).length > 800) { out.push(cur); cur = p; } else cur = cur ? cur + ' ' + p : p; });
  if (cur) out.push(cur); return out;
}
function cvNote(e) {
  const t = Date.now(); if (t - CV.noted < 120000) return; CV.noted = t;
  const m = { quota: 'Googlov slovenski glas je trenutno omejen (brezplačna kvota).', key: 'Gemini ključ ne dovoli glasu.', model: 'Googlov glas na tvojem ključu ni na voljo.', timeout: 'Googlov glas se ne odziva.', net: 'Googlov glas ni dosegljiv.' }[e && e.kind] || 'Googlov glas ni uspel.';
  toast(m + ' Berem z glasom v aplikaciji.', 4500);
}
function ttsSay(text, lang) {
  lang = langOk(lang) ? lang : 'sl';
  if (!cvOn()) return pvCan() ? pvSay(text, null, lang) : ttsSayDevice(text, lang);
  ttsCancel();
  const groups = cvGroups(String(text), lang);
  if (!groups.length) return Promise.resolve('done');
  cvPrime();
  const tok = ++TTS.tok, ctl = new AbortController(); CV.ctl = ctl;
  let hs = 0; const gb = groups.map(g => { const b = hs; hs += hlCount(g); return b; });   // št. besed pred posamezno skupino (označevanje)
  return new Promise(res => {
    let fin = false, k = 0;
    const end = st => { if (fin) return; fin = true; if (TTS.tok === tok) TTS.cb = null; res(st); };
    TTS.cb = end;
    const dead = () => fin || TTS.tok !== tok;
    const fall = e => {
      if (fin) return; fin = true; if (TTS.tok === tok) TTS.cb = null;
      if (!ttsDevAvail() && !pvCan()) { TTS.cvErr = (e && e.message) || ''; res('cvfail'); return; }
      cvNote(e); HL.off += gb[k] || 0; res(pvCan() ? pvSay(groups.slice(k).join(' '), null, lang) : ttsSayDevice(groups.slice(k).join(' '), lang));
    };
    (async () => {
      const pend = []; const get = i => { if (i < groups.length && !pend[i]) { pend[i] = cvSpeak(groups[i], ctl.signal); pend[i].catch(() => { }); } };
      try {
        get(0);
        for (k = 0; k < groups.length; k++) {
          const pcm = await pend[k]; if (dead()) return;
          get(k + 1);
          const ac = await cvAudioCtx(); if (dead()) return;
          const gk = k; await cvPlay(ac, pcm, t0 => hlAudioUnit(groups[gk], pcm.f, pcm.rate, gb[gk], ac, t0)); if (dead()) return;
        }
        end('done');
      } catch (e) { if (dead()) return; if (e && e.name === 'AbortError') end('cancel'); else fall(e); }
    })();
  });
}
/* gumb »Preizkusi slovenski glas« v nastavitvah */
async function cvTest() {
  cvStop(); CV.cool = 0; CV.bad.clear(); cvPrime(); const t0 = Date.now();
  try {
    const pcm = await cvSpeak('Pozdravljeni! Jaz sem vaš učitelj. Znam brati slovensko.'); const ac = await cvAudioCtx(); cvPlay(ac, pcm).catch(() => { });
    return 'Googlov slovenski glas deluje ✓ (' + ((Date.now() - t0) / 1000).toFixed(1) + ' s, ' + CV.used + ')';
  } catch (e) {
    const k = e && e.kind;
    return 'Ni uspelo: ' + ((e && e.message) || 'napaka') + (k === 'quota' ? ' Poskusi čez nekaj minut; vmes bere glas naprave.' : k === 'model' ? ' Ta ključ morda še nima dostopa do glasovnih modelov; vmes bere glas naprave.' : k === 'play' ? ' Tapni gumb še enkrat.' : ' Vmes bere glas naprave.');
  }
}
