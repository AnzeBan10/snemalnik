/* SnemalniZapiski: slovenski glas v napravi (Piper, glas sl_SI-artur). Deluje brez interneta in brez kvote.
 * Fonemi: espeak-ng (WASM), glas: ONNX (onnxruntime-web). Vse teče v tem delavcu, da se aplikacija ne zatika. */
'use strict';
const BASE = new URL('./', self.location.href).href;
let ORT = null, sess = null, cfg = null, phon = null, cur = 0, allow = 0, initP = null;
const post = (m, tr) => self.postMessage(m, tr || []);
const sleep = ms => new Promise(r => setTimeout(r, ms));

async function getBuf(url, prog) {
  const r = await fetch(url);
  if (!r.ok) throw new Error('Datoteke glasu ni mogoče prebrati (' + r.status + ')');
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

function init() {
  if (initP) return initP;
  initP = (async () => {
    importScripts(BASE + 'ort.wasm.min.js', BASE + 'piper_phonemize.js');
    ORT = self.ort;
    ORT.env.wasm.wasmPaths = BASE; ORT.env.wasm.numThreads = 1; ORT.env.wasm.proxy = false;
    cfg = JSON.parse(new TextDecoder().decode(await getBuf(BASE + 'sl.onnx.json')));
    post({ t: 'stage', s: 'model' });
    const model = await getBuf(BASE + 'sl.onnx', (n, t) => post({ t: 'prog', n, total: t }));
    post({ t: 'stage', s: 'start' });
    sess = await ORT.InferenceSession.create(model, { executionProviders: ['wasm'], graphOptimizationLevel: 'all' });
    await newPhon();
    post({ t: 'ready', rate: (cfg.audio && cfg.audio.sample_rate) || 22050 });
  })();
  initP.catch(() => { initP = null; });
  return initP;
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

/* višina glasu: fonemi se raztegnejo za faktor r, nato se zvok z istim faktorjem pospeši (višji ton, enaka hitrost) ali upočasni (nižji ton) */
function pitchShift(f, r) {
  const n = f.length, m = Math.floor(n / r), o = new Float32Array(m);
  for (let i = 0; i < m; i++) {
    const x = i * r, k = Math.floor(x), t = x - k, a = f[Math.max(0, k - 1)], b = f[k], c = f[Math.min(n - 1, k + 1)], d = f[Math.min(n - 1, k + 2)];
    o[i] = b + 0.5 * t * (c - a + t * (2 * a - 5 * b + 4 * c - d + t * (3 * (b - c) + d - a)));   // kubična (Catmull-Rom)
  }
  return o;
}
async function synth(ids, mode, pitch) {
  const inf = cfg.inference || {};
  const feeds = {
    input: new ORT.Tensor('int64', BigInt64Array.from(ids, v => BigInt(v)), [1, ids.length]),
    input_lengths: new ORT.Tensor('int64', BigInt64Array.from([BigInt(ids.length)]), [1]),
    scales: new ORT.Tensor('float32', Float32Array.from([inf.noise_scale ?? 0.667, (inf.length_scale ?? 1) * (pitch || 1), inf.noise_w ?? 0.8]), [3])
  };
  if (cfg.speaker_id_map && Object.keys(cfg.speaker_id_map).length) feeds.sid = new ORT.Tensor('int64', BigInt64Array.from([0n]), [1]);
  const out = await sess.run(feeds);
  const o = out.output || out[Object.keys(out)[0]];
  let f = new Float32Array(o.data);   // kopija
  if (pitch && Math.abs(pitch - 1) > 0.01) f = pitchShift(f, pitch);
  let mx = 0.01, ss = 0, nn = 0; for (let i = 0; i < f.length; i++) { const a = Math.abs(f[i]); if (a > mx) mx = a; if (a > 0.02) { ss += a * a; nn++; } }
  let g = 0.92 / mx;   // kot Piper: glasnost na vrh
  if (mode === 'rms' && nn > 200) g = Math.min(0.13 / Math.sqrt(ss / nn), 0.95 / mx);   // zvočna verzija: enaka glasnost vseh delov
  for (let i = 0; i < f.length; i++) f[i] *= g;
  return f;
}

async function say(id, sents, mode, pitch) {
  cur = id; allow = 3;
  try {
    await init();
    const ids = [];   // fonemizacija po delih (po 30 povedi), sproti med sintezo
    for (let k = 0; k < sents.length; k++) {
      while (cur === id && k >= allow) await sleep(40);
      if (cur !== id) return;
      if (k >= ids.length) { const part = await phonemize(sents.slice(k, k + 30)); for (let j = 0; j < Math.min(30, sents.length - k); j++) ids.push(part[j] || []); }
      if (cur !== id) return;
      let f = null;
      if (ids[k] && ids[k].length > 2) { f = await synth(ids[k], mode, pitch); }
      if (cur !== id) return;
      post({ t: 'pcm', id, k, rate: (cfg.audio && cfg.audio.sample_rate) || 22050, f }, f ? [f.buffer] : []);
      await sleep(0);
    }
    if (cur === id) post({ t: 'end', id });
  } catch (e) { post({ t: 'err', id, msg: String((e && e.message) || e) }); }
}

self.onmessage = e => {
  const m = e.data || {};
  if (m.t === 'init') init().catch(err => post({ t: 'err', id: 0, msg: String((err && err.message) || err) }));
  else if (m.t === 'say') say(m.id, m.sents, m.mode, Math.max(0.7, Math.min(1.4, +m.pitch || 1)));
  else if (m.t === 'allow') { if (m.id === cur) allow = Math.max(allow, m.n); }
  else if (m.t === 'stop') { cur = 0; }
};
