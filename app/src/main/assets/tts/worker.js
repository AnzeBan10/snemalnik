/* SnemalniZapiski: glas v napravi (Piper): slovenski (sl_SI-artur) vedno v aplikaciji, italijanski (it_IT-paola) in angleški (en_US-amy)
 * se ob prvi uporabi prenesejo in shranijo (potem delujejo brez interneta). Brez kvote.
 * Fonemi: espeak-ng (WASM), glas: ONNX (onnxruntime-web). Vse teče v tem delavcu, da se aplikacija ne zatika.
 * V pomnilniku je naenkrat en glas (zamenjava sprosti prejšnjega), da telefon ne zmanjka pomnilnika. */
'use strict';
const BASE = new URL('./', self.location.href).href;
const TTS_CACHE = 'snem-tts-v1';
const REMOTE = 'https://anzeban10.github.io/snemalnik/tts/';   // italijanski in angleški glas: v aplikaciji (APK) se prenesesta od tod
const VOK = ['sl', 'it', 'en'];
let ORT = null, sess = null, cfg = null, phon = null, cur = 0, allow = 0, loadP = null, loadedV = '', inRun = 0, curV = 'sl';
const post = (m, tr) => self.postMessage(m, tr || []);
const sleep = ms => new Promise(r => setTimeout(r, ms));

async function getBuf(url, prog, store) {
  const r = await fetch(url);
  if (!r.ok) throw new Error('Datoteke glasu ni mogoče prebrati (' + r.status + ')');
  if (store && self.caches) {   // med branjem se kopija sproti zapisuje v shrambo (brez dvojnega pomnilnika); nepopolna prenosa shramba ne sprejme
    const cp = r.clone(), put = caches.open(TTS_CACHE).then(c => c.put(url, cp)).catch(() => { });
    const b = await getBuf2(r, prog); await put; return b;
  }
  return getBuf2(r, prog);
}
async function getBuf2(r, prog) {
  const total = +r.headers.get('Content-Length') || 0;
  if (!r.body || !prog || !total) return new Uint8Array(await r.arrayBuffer());
  const out = new Uint8Array(total), rd = r.body.getReader(); let n = 0;
  for (;;) {
    const { done, value } = await rd.read(); if (done) break;
    if (n + value.length > out.length) { const big = new Uint8Array(Math.max(out.length * 2, n + value.length)); big.set(out.subarray(0, n)); return rest(big, n, value, rd, prog, total); }
    out.set(value, n); n += value.length; prog(n, total);
  }
  return n === out.length ? out : out.slice(0, n);
}
async function rest(buf, n, first, rd, prog, total) {   // vrstica Content-Length je bila napačna (npr. stisnjen prenos)
  buf.set(first, n); n += first.length;
  for (;;) {
    const { done, value } = await rd.read(); if (done) break;
    if (n + value.length > buf.length) { const big = new Uint8Array(buf.length * 2); big.set(buf.subarray(0, n)); buf = big; }
    buf.set(value, n); n += value.length; prog(n, total);
  }
  return buf.slice(0, n);
}

/* datoteka glasu: najprej iz mape delavca (spletna stran ali assets), sicer s strežnika; veliki modeli it/en se shranijo v shrambo brskalnika */
async function haveCached(url) { try { return !!(self.caches && await caches.match(url)); } catch (e) { return false; } }
async function getVoiceFile(name, prog, keep) {
  const urls = [BASE + name]; if (BASE !== REMOTE) urls.push(REMOTE + name);
  let err = null;
  for (let i = 0; i < urls.length; i++) {
    const u = urls[i], remote = u.indexOf(REMOTE) === 0 && BASE !== REMOTE;
    try {
      if (remote && keep && self.caches) { const m = await caches.match(u); if (m) return prog ? await getBuf2(m, prog) : new Uint8Array(await m.arrayBuffer()); }
      return await getBuf(u, prog, remote && keep);
    } catch (e) { err = e; }
  }
  throw err || new Error('Datoteke glasu ni mogoče prebrati');
}
function init(v) {
  v = VOK.indexOf(v) >= 0 ? v : 'sl';
  const run = async () => {
    if (sess && loadedV === v) { post({ t: 'ready', v, rate: (cfg.audio && cfg.audio.sample_rate) || 22050 }); return; }
    if (!ORT) {
      importScripts(BASE + 'ort.wasm.min.js', BASE + 'piper_phonemize.js');
      ORT = self.ort;
      ORT.env.wasm.wasmPaths = BASE; ORT.env.wasm.numThreads = 1; ORT.env.wasm.proxy = false;
    }
    if (sess) {   // en glas naenkrat: prejšnjega sprostimo (počakamo, da konča tekočo sintezo)
      while (inRun > 0) await sleep(20);
      try { await sess.release(); } catch (e) { }
      sess = null; loadedV = ''; cfg = null;
    }
    const keep = v !== 'sl';
    const c = JSON.parse(new TextDecoder().decode(await getVoiceFile(v + '.onnx.json', null, keep)));
    post({ t: 'stage', s: 'model', v });
    const model = await getVoiceFile(v + '.onnx', (n, t) => post({ t: 'prog', n, total: t, v }), keep);
    post({ t: 'stage', s: 'start', v });
    const se = await ORT.InferenceSession.create(model, { executionProviders: ['wasm'], graphOptimizationLevel: 'all' });
    sess = se; cfg = c; loadedV = v;
    if (!phon) await newPhon();
    post({ t: 'ready', v, rate: (cfg.audio && cfg.audio.sample_rate) || 22050 });
  };
  const p = (loadP || Promise.resolve()).catch(() => { }).then(run);
  loadP = p;
  return p;
}

/* Fonemizator (espeak-ng v WASM) pušča pomnilnik: po ~150 povedih ob nadaljnjem klicu pade (»memory access out of bounds«).
   Zato ga po omejenem številu povedi ustvarimo na novo in fonemiziramo po majhnih delih. */
let phonSent = 0;
async function newPhon() {
  const lines = [];
  phon = await self.createPiperPhonemize({ print: l => lines.push(l), printErr: () => { }, locateFile: f => BASE + f });
  phon.__lines = lines; phonSent = 0;
}
async function phonemize(sents) {
  if (phonSent > 0 && phonSent + sents.length > 60) await newPhon();
  const lines = phon.__lines; lines.length = 0; phonSent += sents.length;
  phon.callMain(['-l', (cfg.espeak && cfg.espeak.voice) || 'sl', '--input', JSON.stringify(sents.map(text => ({ text }))), '--espeak_data', '/espeak-ng-data']);
  return lines.map(l => { try { return JSON.parse(l).phoneme_ids || []; } catch (e) { return []; } });
}

/* === VOICE:begin === višina in barva glasu (iz enega glasu naredimo več) */
/* hitrejše branje zvoka z razmerjem r: dvigne višino in barvo glasu za r, skrajša trajanje za r */
function pitchShift(f, r) {
  const n = f.length, m = Math.floor(n / r), o = new Float32Array(m);
  for (let i = 0; i < m; i++) {
    const x = i * r, k = Math.floor(x), t = x - k, a = f[Math.max(0, k - 1)], b = f[k], c = f[Math.min(n - 1, k + 1)], d = f[Math.min(n - 1, k + 2)];
    o[i] = b + 0.5 * t * (c - a + t * (2 * a - 5 * b + 4 * c - d + t * (3 * (b - c) + d - a)));   // kubična (Catmull-Rom)
  }
  return o;
}
/* osnovna frekvenca: normirana avtokorelacija na ~11 kHz, korak 10 ms; T[i] = perioda v vzorcih (pri polni frekvenci), V[i] = zveneče */
function pitchTrack(x, sr) {
  const D = 2, sd = sr / D, n = Math.floor(x.length / D), y = new Float32Array(n);
  for (let i = 0; i < n; i++) y[i] = (x[i * D] + x[i * D + 1]) * 0.5;
  const hop = Math.round(sd * 0.01), L = Math.round(sd * 0.03), lo = Math.floor(sd / 420), hi = Math.ceil(sd / 65);
  const nf = Math.floor(n / hop) + 1, T = new Float32Array(nf), V = new Uint8Array(nf), r = new Float32Array(hi + 2);
  for (let fi = 0; fi < nf; fi++) {
    const a = fi * hop - (L >> 1);
    if (a < 0 || a + L + hi + 2 >= n) continue;
    let e0 = 0; for (let i = 0; i < L; i++) e0 += y[a + i] * y[a + i];
    if (e0 / L < 2e-5) continue;   // tišina
    let el = 0; for (let i = 0; i < L; i++) el += y[a + lo - 1 + i] * y[a + lo - 1 + i];
    let mx = 0;
    for (let l = lo - 1; l <= hi + 1; l++) {
      let s = 0; for (let i = 0; i < L; i++) s += y[a + i] * y[a + l + i];
      r[l] = s / Math.sqrt(e0 * el + 1e-12); if (l >= lo && r[l] > mx) mx = r[l];
      el += y[a + l + L] * y[a + l + L] - y[a + l] * y[a + l];
    }
    if (mx < 0.5) continue;
    let bl = 0;   // prvi lokalni vrh, ki je skoraj tako visok kot najvišji (izogne se podvojeni periodi)
    for (let l = lo; l <= hi; l++) if (r[l] >= 0.88 * mx && r[l] >= r[l - 1] && r[l] >= r[l + 1]) { bl = l; break; }
    if (!bl) continue;
    const p0 = r[bl - 1], p1 = r[bl], p2 = r[bl + 1], den = p0 - 2 * p1 + p2, sh = den < -1e-9 ? 0.5 * (p0 - p2) / den : 0;
    T[fi] = (bl + Math.max(-1, Math.min(1, sh))) * D; V[fi] = 1;
  }
  const med = (a, b, c) => Math.max(Math.min(a, b), Math.min(Math.max(a, b), c));
  const T2 = T.slice();   // mediana po treh, osamljene in skočne okvirje odstranimo
  for (let i = 1; i < nf - 1; i++) {
    if (!V[i]) continue;
    if (!V[i - 1] && !V[i + 1]) { V[i] = 0; continue; }
    if (V[i - 1] && V[i + 1]) T2[i] = med(T[i - 1], T[i], T[i + 1]);
  }
  for (let i = 1; i < nf - 1; i++) if (V[i] && V[i - 1] && Math.abs(Math.log2(T2[i] / T2[i - 1])) > 0.42 && (!V[i + 1] || Math.abs(Math.log2(T2[i] / T2[i + 1])) > 0.42)) V[i] = 0;
  return { T: T2, V, hop: hop * D };
}
/* TD-PSOLA: višino spremeni za razmerje q, barva in trajanje ostaneta */
function psola(x, sr, q, pt0) {
  const n = x.length; if (n < 3000) return x;
  const pt = pt0 || pitchTrack(x, sr), T = pt.T, V = pt.V, hopF = pt.hop, H = Math.round(sr * 0.01), nf = T.length;
  const fr = t => Math.min(nf - 1, Math.max(0, Math.round(t / hopF)));
  const pos = [], per = [], vo = [];
  let pol = 1, t = 0;
  while (t < n) {
    const fi = fr(t), voiced = V[fi] === 1;
    if (!voiced) { pos.push(t); per.push(H); vo.push(0); t += H; continue; }
    const p0 = T[fi], prevV = vo.length && vo[vo.length - 1] === 1;
    let m, c = t, rad;
    if (prevV) rad = 0.3 * p0; else {   // začetek zvenečega dela: izberi polariteto in najmočnejši vrh
      let pm = 0, nm = 0; for (let i = Math.max(0, Math.round(t - p0)); i < Math.min(n, Math.round(t + 3 * p0)); i++) { if (x[i] > pm) pm = x[i]; if (-x[i] > nm) nm = -x[i]; }
      pol = pm >= nm ? 1 : -1; rad = 0.5 * p0;
    }
    let bv = -1e9; m = Math.round(c);
    for (let i = Math.max(0, Math.round(c - rad)); i <= Math.min(n - 1, Math.round(c + rad)); i++) { const v = x[i] * pol; if (v > bv) { bv = v; m = i; } }
    if (vo.length && m <= pos[pos.length - 1] + 0.4 * p0) m = Math.round(c);
    pos.push(m); per.push(p0); vo.push(1); t = Math.round(m + p0);
  }
  const M = pos.length;
  for (let i = 0; i < M; i++) if (vo[i] && i > 0 && i < M - 1 && vo[i - 1] && vo[i + 1]) per[i] = Math.max(sr / 450, Math.min(sr / 60, 0.5 * (pos[i + 1] - pos[i - 1])));
  const out = new Float32Array(n), ws = new Float32Array(n);
  let s = pos[0], k = 0;
  while (s < n) {
    while (k + 1 < M && Math.abs(pos[k + 1] - s) <= Math.abs(pos[k] - s)) k++;
    const P = per[k], len = Math.round(P), sp = pos[k], si0 = Math.round(s);
    for (let j = -len; j <= len; j++) {
      const a = sp + j, o = si0 + j; if (a < 0 || a >= n || o < 0 || o >= n) continue;
      const w = 0.5 + 0.5 * Math.cos(Math.PI * j / (len + 1)); out[o] += x[a] * w; ws[o] += w;
    }
    s += vo[k] ? P / q : P;
  }
  for (let i = 0; i < n; i++) out[i] /= Math.sqrt(Math.max(ws[i], 0.25));   // izmerjeno na pravem govoru: jakost zvenečih delov raste približno s korenom razmerja
  return out;
}
/* pr = razmerje višine (osnovnega tona), fr = razmerje barve (formantov); trajanje se ohrani, če je sinteza prej upočasnjena za fr */
function voiceShift(f, sr, pr, fr, pt) {
  const q = pr / fr;
  if (Math.abs(q - 1) > 0.03) f = psola(f, sr, q, pt);
  if (Math.abs(fr - 1) > 0.01) f = pitchShift(f, fr);
  return f;
}
/* === VOICE:end === */
/* Arturjev ton (mediane zadnjih stavkov): glas je vedno isti, zato se po nekaj stavkih ustali; po njem se izračuna, za koliko je treba ton dvigniti, da pristanemo na ciljni višini */
const F0H = [];
const medOf = a => { const s = a.slice().sort((x, y) => x - y); return s[s.length >> 1]; };
async function synth(ids, mode, pitch, form, hz) {
  const fr = form || pitch || 1;
  const inf = cfg.inference || {};
  const feeds = {
    input: new ORT.Tensor('int64', BigInt64Array.from(ids, v => BigInt(v)), [1, ids.length]),
    input_lengths: new ORT.Tensor('int64', BigInt64Array.from([BigInt(ids.length)]), [1]),
    scales: new ORT.Tensor('float32', Float32Array.from([inf.noise_scale ?? 0.667, (inf.length_scale ?? 1) * fr, inf.noise_w ?? 0.8]), [3])
  };
  if (cfg.speaker_id_map && Object.keys(cfg.speaker_id_map).length) feeds.sid = new ORT.Tensor('int64', BigInt64Array.from([0n]), [1]);
  inRun++; let out; try { out = await sess.run(feeds); } finally { inRun--; }
  const o = out.output || out[Object.keys(out)[0]];
  let f = new Float32Array(o.data);   // kopija
  const sr = (cfg.audio && cfg.audio.sample_rate) || 22050;
  let pr = pitch || 1, pt = null;
  if (hz > 0) {   // ciljna višina v Hz (ženski glas): razmerje izračunamo iz izmerjenega tona
    pt = pitchTrack(f, sr); const v = []; for (let i = 0; i < pt.T.length; i++) if (pt.V[i]) v.push(sr / pt.T[i]);
    if (v.length >= 10) { F0H.push(medOf(v)); if (F0H.length > 30) F0H.shift(); }
    if (F0H.length) pr = Math.max(1, Math.min(2.6, hz / medOf(F0H)));
  }
  if (Math.abs(pr - 1) > 0.01 || Math.abs(fr - 1) > 0.01) f = voiceShift(f, sr, pr, fr, pt);
  let mx = 0.01, ss = 0, nn = 0; for (let i = 0; i < f.length; i++) { const a = Math.abs(f[i]); if (a > mx) mx = a; if (a > 0.02) { ss += a * a; nn++; } }
  let g = 0.92 / mx;   // kot Piper: glasnost na vrh
  if (mode === 'rms' && nn > 200) g = Math.min(0.13 / Math.sqrt(ss / nn), 0.95 / mx);   // zvočna verzija: enaka glasnost vseh delov
  for (let i = 0; i < f.length; i++) f[i] *= g;
  return f;
}

async function say(id, sents, mode, pitch, form, hz, v) {
  cur = id; allow = 3; curV = v;
  try {
    await init(v);
    if (cur !== id) return;
    const ids = [];   // fonemizacija po delih (po 30 povedi), sproti med sintezo
    for (let k = 0; k < sents.length; k++) {
      while (cur === id && k >= allow) await sleep(40);
      if (cur !== id) return;
      if (k >= ids.length) { const part = await phonemize(sents.slice(k, k + 30)); for (let j = 0; j < Math.min(30, sents.length - k); j++) ids.push(part[j] || []); }
      if (cur !== id) return;
      let f = null;
      if (ids[k] && ids[k].length > 2) { f = await synth(ids[k], mode, pitch, form, hz); }
      if (cur !== id) return;
      post({ t: 'pcm', id, k, v, rate: (cfg.audio && cfg.audio.sample_rate) || 22050, f }, f ? [f.buffer] : []);
      await sleep(0);
    }
    if (cur === id) post({ t: 'end', id });
  } catch (e) { post({ t: 'err', id, v, msg: String((e && e.message) || e) }); }
}

self.onmessage = e => {
  const m = e.data || {};
  const vv = VOK.indexOf(m.v) >= 0 ? m.v : 'sl';
  if (m.t === 'init') { if (loadedV && vv !== loadedV) cur = 0; init(vv).catch(err => post({ t: 'err', id: 0, v: vv, msg: String((err && err.message) || err) })); }
  else if (m.t === 'say') {
    const cl = x => Math.max(0.6, Math.min(2.6, +x || 1));
    if (vv !== 'sl') say(m.id, m.sents, m.mode, 1, 0, 0, vv);   // višina in barva (Maja, Nika …) veljata samo za slovenski glas
    else say(m.id, m.sents, m.mode, cl(m.pitch), m.form ? cl(m.form) : 0, +m.hz > 0 ? Math.max(120, Math.min(320, +m.hz)) : 0, vv);
  }
  else if (m.t === 'has') { haveCached(REMOTE + vv + '.onnx').then(a => haveCached(BASE + vv + '.onnx').then(b => post({ t: 'has', v: vv, ok: a || b }))); }
  else if (m.t === 'allow') { if (m.id === cur) allow = Math.max(allow, m.n); }
  else if (m.t === 'stop') { cur = 0; }
};
