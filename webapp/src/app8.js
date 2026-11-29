/* ================= Slovenski glas v aplikaciji (Piper, v spletnem delavcu): dela brez interneta in kvote =================
 * Vrstni red: glas v aplikaciji → (po izbiri) Googlov glas Gemini → glas naprave. */
const PV = { w: null, state: 'idle', rate: 22050, h: null, err: '', ready: null, noted: 0 };
const NARR = { gen: null, q: [], cur: null, au: null, playId: null, url: null, speed: 1, err: null, slow: null, ck: null, clock: null };   // zvočna verzija zapiskov (app9.js)
const pvUsable = () => (S.voice || 'auto') !== 'device' && typeof Worker !== 'undefined' && typeof WebAssembly === 'object' && PV.state !== 'failed';
const pvCan = () => pvUsable() && !NARR.gen;   // med pripravo zvočne verzije je delavec zaseden: branje gre prek glasu naprave
function pvStop() { if (NARR.gen) return; try { if (PV.w) PV.w.postMessage({ t: 'stop' }); } catch (e) { } PV.h = null; }
function pvFail(msg) { PV.state = 'failed'; PV.err = msg || 'neznana napaka'; try { if (PV.w) PV.w.terminate(); } catch (e) { } PV.w = null; const f = PV.ready; PV.ready = null; if (f) f.rej(new Error(PV.err)); }
function pvEnsure() {
  if (PV.state === 'ready') return Promise.resolve();
  if (PV.state === 'failed') return Promise.reject(new Error(PV.err));
  if (PV.state === 'loading' && PV.pr) return PV.pr;
  PV.state = 'loading';
  PV.pr = new Promise((res, rej) => {
    PV.ready = { res, rej };
    try {
      const w = new Worker(new URL('tts/worker.js', location.href).href); PV.w = w;
      let big = false;
      w.onmessage = e => {
        const m = e.data || {};
        if (m.t === 'ready') { PV.state = 'ready'; PV.rate = m.rate || 22050; const r = PV.ready; PV.ready = null; if (r) r.res(); }
        else if (m.t === 'stage') { if (m.s === 'model' && !big) { big = true; toast('Pripravljam slovenski glas … (prvič traja nekaj sekund)', 3500); } }
        else if (m.t === 'prog') { if (m.total > 5e6 && m.n < m.total && !window.Android) toast('Prenašam slovenski glas … ' + Math.round(100 * m.n / m.total) + ' %', 1500); }
        else if (m.t === 'err' && PV.state === 'loading') pvFail(m.msg);
        else if (PV.h) PV.h(m);
      };
      w.onerror = e => { const msg = (e && e.message) || 'delavca ni mogoče zagnati'; if (PV.state === 'loading') pvFail(msg); else if (PV.h) PV.h({ t: 'err', msg }); };
      w.postMessage({ t: 'init' });
    } catch (e) { pvFail(String((e && e.message) || e)); }
  });
  PV.pr.catch(() => { });
  return PV.pr;
}
function pvNote() {
  const t = Date.now(); if (t - PV.noted < 120000) return; PV.noted = t;
  toast('Slovenski glas v aplikaciji ni na voljo (' + PV.err + '). Berem z glasom naprave.', 5000);
}
/* prebere besedilo s slovenskim glasom; ob napaki preostanek prebere naslednji glas */
function pvSay(text, fallback) {
  const pieces = ttsPieces(text, 170), sents = pieces.map(x => x.t);
  if (!sents.length) return Promise.resolve('done');
  const dev = fallback || ttsSayDevice;
  if (!pvCan()) return dev(sents.join(' '));
  ttsCancel(); cvPrime();
  const tok = ++TTS.tok, id = tok;
  let hs = 0; const sb = sents.map(s => { const b = hs; hs += hlCount(s); return b; });   // št. besed pred posameznim stavkom (označevanje)
  return new Promise(res => {
    let fin = false, k = 0, playing = false; const q = [];
    const end = st => { if (fin) return; fin = true; PV.h = null; try { PV.w && PV.w.postMessage({ t: 'stop' }); } catch (e) { } if (TTS.tok === tok) TTS.cb = null; res(st); };
    TTS.cb = end;
    const dead = () => fin || TTS.tok !== tok;
    const fall = msg => {
      if (fin) return; const rest = sents.slice(k).join(' ');
      fin = true; PV.h = null; try { PV.w && PV.w.postMessage({ t: 'stop' }); } catch (e) { } if (TTS.tok === tok) TTS.cb = null;
      PV.err = msg || PV.err; if (!rest) { res('done'); return; }
      if (!ttsDevAvail()) { TTS.cvErr = 'Slovenski glas v aplikaciji ne dela (' + PV.err + ').'; res('cvfail'); return; }
      pvNote(); HL.off += sb[k] || 0; res(dev(rest));
    };
    const pump = async () => {
      if (playing) return; playing = true;
      try {
        while (!dead()) {
          if (k >= sents.length) { end('done'); return; }
          const it = q.find(x => x.k === k); if (!it) break;
          q.splice(q.indexOf(it), 1);
          if (it.f) { const ac = await cvAudioCtx(); if (dead()) return; const sk = k; await cvPlay(ac, { rate: it.rate, f: it.f }, t0 => hlAudioUnit(sents[sk], it.f, it.rate, sb[sk], ac, t0)); if (dead()) return; }
          const gap = pieces[k] ? pieces[k].p : 0; k++;
          try { PV.w && PV.w.postMessage({ t: 'allow', id, n: k + 3 }); } catch (e) { }
          if (gap > 0.1 && k < sents.length) { await new Promise(r => setTimeout(r, gap * 1000)); if (dead()) return; }
        }
      } catch (e) { if (!dead()) fall((e && e.message) || 'predvajanje ni uspelo'); }
      playing = false; if (!dead() && k < sents.length && q.find(x => x.k === k)) pump();
    };
    pvEnsure().then(() => {
      if (dead()) return;
      PV.h = m => {
        if (dead()) return;
        if (m.id !== id) return;
        if (m.t === 'pcm') { q.push({ k: m.k, f: m.f, rate: m.rate }); pump(); }
        else if (m.t === 'err') fall(m.msg);
      };
      PV.w.postMessage({ t: 'say', id, sents, pitch: S.vpitch || 1, form: S.vform || 0, hz: S.vhz || 0 });
    }).catch(e => { if (!dead()) fall(e && e.message); });
  });
}
/* gumb »Preizkusi slovenski glas« v nastavitvah */
async function voiceTest() {
  const mode = S.voice || 'auto';
  if (mode === 'gemini') return cvTest();
  if (mode === 'device') { const r = await ttsSayDevice('Pozdravljeni! Jaz sem vaš učitelj. Znam brati slovensko.'); return r === 'done' ? 'Glas naprave: preizkus je končan. Če nisi nič slišal, naprava nima slovenskega glasu.' : (r === 'nolang' ? 'Naprava nima slovenskega glasu.' : 'Glas naprave ni uspel (' + r + ').'); }
  const t0 = Date.now(); cvStop(); ttsCancel(); cvPrime();
  try {
    await pvEnsure(); const t1 = Date.now();
    return await new Promise(res => {
      const id = ++TTS.tok; PV.h = m => {
        if (m.id !== id) return;
        if (m.t === 'err') { PV.h = null; res('Ni uspelo: ' + m.msg); }
        else if (m.t === 'pcm') { PV.h = null; const ms = Date.now() - t1; cvAudioCtx().then(ac => cvPlay(ac, { rate: m.rate, f: m.f })).catch(() => { }); res('Slovenski glas v aplikaciji deluje ✓ (priprava ' + ((t1 - t0) / 1000).toFixed(1) + ' s, prvi stavek ' + (ms / 1000).toFixed(1) + ' s)'); }
      };
      PV.w.postMessage({ t: 'say', id, sents: ['Pozdravljeni! Jaz sem vaš učitelj. Znam brati slovensko.'], pitch: S.vpitch || 1, form: S.vform || 0, hz: S.vhz || 0 });
    });
  } catch (e) { return 'Ni uspelo: ' + ((e && e.message) || 'napaka') + '. Berem z glasom naprave.'; }
}
/* v aplikaciji (datoteke so lokalne) glas pripravimo vnaprej, da je ob prvem dotiku na »Beri« že pripravljen */
if (window.Android) setTimeout(() => { try { if (pvCan() && (S.voice || 'auto') === 'auto') pvEnsure().catch(() => { }); } catch (e) { } }, 7000);
