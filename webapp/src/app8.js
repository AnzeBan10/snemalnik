/* ================= Slovenski glas v aplikaciji (Piper, v spletnem delavcu): dela brez interneta in kvote =================
 * Vrstni red: glas v aplikaciji → (po izbiri) Googlov glas Gemini → glas naprave. */
const PV = { w: null, state: 'idle', rate: 22050, h: null, err: '', ready: null, noted: 0, cur: '', lp: '', pr: null, errs: {}, has: {}, hq: {} };
const NARR = { gen: null, q: [], cur: null, au: null, playId: null, url: null, speed: 1, err: null, slow: null, ck: null, clock: null };   // zvočna verzija zapiskov (app9.js)
const pvUsable = () => (S.voice || 'auto') !== 'device' && typeof Worker !== 'undefined' && typeof WebAssembly === 'object' && PV.state !== 'failed';
const pvCan = () => pvUsable() && !NARR.gen;   // med pripravo zvočne verzije je delavec zaseden: branje gre prek glasu naprave
function pvStop() { if (NARR.gen) return; try { if (PV.w) PV.w.postMessage({ t: 'stop' }); } catch (e) { } PV.h = null; }
function pvFail(msg) { PV.state = 'failed'; PV.err = msg || 'neznana napaka'; try { if (PV.w) PV.w.terminate(); } catch (e) { } PV.w = null; const f = PV.ready; PV.ready = null; if (f) f.rej(new Error(PV.err)); }
/* glas jezika lang (sl | it | en) naložimo v delavca; naenkrat je naložen en glas, zamenjava traja nekaj sekund (it in en se ob prvi uporabi prenesejo) */
function pvEnsure(lang) {
  lang = langOk(lang) ? lang : 'sl';
  if (PV.state === 'failed') return Promise.reject(new Error(PV.err));
  if (PV.state === 'ready' && PV.cur === lang) return Promise.resolve();
  if (PV.state === 'loading' && PV.lp === lang && PV.pr) return PV.pr;
  const prev = PV.state === 'loading' && PV.pr ? PV.pr.catch(() => { }) : Promise.resolve();
  const p = prev.then(() => {
    if (PV.state === 'failed') throw new Error(PV.err);
    if (PV.state === 'ready' && PV.cur === lang) return;
    return new Promise((res, rej) => {
      PV.state = 'loading'; PV.lp = lang; PV.ready = { res, rej, lang };
      try { if (!PV.w) pvStart(); PV.w.postMessage({ t: 'init', v: lang }); } catch (e) { pvFail(String((e && e.message) || e)); }
    });
  });
  PV.pr = p; p.catch(() => { });
  return p;
}
function pvStart() {
  const w = new Worker(new URL('tts/worker.js', location.href).href); PV.w = w;
  const big = {};
  w.onmessage = e => {
    const m = e.data || {}, v = m.v || 'sl', nm = LANGS[v].adj;
    if (m.t === 'ready') { PV.state = 'ready'; PV.cur = v; delete PV.errs[v]; PV.rate = m.rate || 22050; const r = PV.ready; PV.ready = null; if (r) r.res(); }
    else if (m.t === 'stage') { if (m.s === 'model' && !big[v]) { big[v] = true; toast('Pripravljam ' + nm + ' glas … (prvič traja nekaj sekund)', 3500); } }
    else if (m.t === 'prog') { if (m.total > 5e6 && m.n < m.total && (v !== 'sl' || !window.Android)) toast('Prenašam ' + nm + ' glas … ' + Math.round(100 * m.n / m.total) + ' %', 1500); }
    else if (m.t === 'err' && PV.state === 'loading') {
      if (v === 'sl') pvFail(m.msg);
      else { PV.state = 'idle'; PV.cur = ''; PV.errs[v] = m.msg; const r = PV.ready; PV.ready = null; if (r) r.rej(new Error(m.msg)); }   // tuji glas se ni prenesel: slovenski ostane uporaben
    }
    else if (m.t === 'has') { PV.has[v] = !!m.ok; const f = PV.hq[v]; if (f) { delete PV.hq[v]; f(!!m.ok); } }
    else if (PV.h) PV.h(m);
  };
  w.onerror = e => { const msg = (e && e.message) || 'delavca ni mogoče zagnati'; if (PV.state === 'loading') pvFail(msg); else if (PV.h) PV.h({ t: 'err', msg }); };
}
/* ali je tuji glas že preneseno shranjen v napravi (odgovor pride asinhrono) */
function pvHas(lang) { return new Promise(res => { try { if (PV.state === 'failed' || typeof Worker === 'undefined') return res(false); if (!PV.w) pvStart(); const t = setTimeout(() => { delete PV.hq[lang]; res(false); }, 4000); PV.hq[lang] = ok => { clearTimeout(t); res(ok); }; PV.w.postMessage({ t: 'has', v: lang }); } catch (e) { res(false); } }); }
function pvNote(lang, msg) {
  const t = Date.now(); if (t - PV.noted < 120000) return; PV.noted = t;
  if (lang && lang !== 'sl') toast(LANGS[lang].adj[0].toUpperCase() + LANGS[lang].adj.slice(1) + ' glas ni na voljo (' + (msg || PV.errs[lang] || 'ni prenesen') + '). Za prvi prenos (~60 MB) je potreben internet. Berem z glasom naprave.', 6000);
  else toast('Slovenski glas v aplikaciji ni na voljo (' + PV.err + '). Berem z glasom naprave.', 5000);
}
/* prebere besedilo z glasom v aplikaciji (lang: sl | it | en); ob napaki preostanek prebere naslednji glas */
function pvSay(text, fallback, lang, force) {
  lang = langOk(lang) ? lang : 'sl';
  const pieces = ttsPieces(text, 170, lang), sents = pieces.map(x => x.t);
  if (!sents.length) return Promise.resolve('done');
  const dev = fallback || ttsSayDevice;
  if (!(force ? (typeof Worker !== 'undefined' && typeof WebAssembly === 'object' && PV.state !== 'failed' && !NARR.gen) : pvCan())) return dev(sents.join(' '), lang);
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
      const em = msg || (lang === 'sl' ? PV.err : PV.errs[lang]); if (lang === 'sl') PV.err = em; if (!rest) { res('done'); return; }
      if (!ttsDevAvail()) { TTS.cvErr = LANGS[lang].adj[0].toUpperCase() + LANGS[lang].adj.slice(1) + ' glas v aplikaciji ne dela (' + em + ').'; res('cvfail'); return; }
      pvNote(lang, em); HL.off += sb[k] || 0; res(dev(rest, lang));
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
    pvEnsure(lang).then(() => {
      if (dead()) return;
      PV.h = m => {
        if (dead()) return;
        if (m.id !== id) return;
        if (m.t === 'pcm') { q.push({ k: m.k, f: m.f, rate: m.rate }); pump(); }
        else if (m.t === 'err') fall(m.msg);
      };
      const sl = lang === 'sl';
      PV.w.postMessage({ t: 'say', id, v: lang, sents, pitch: sl ? S.vpitch || 1 : 1, form: sl ? S.vform || 0 : 0, hz: sl ? S.vhz || 0 : 0 });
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
