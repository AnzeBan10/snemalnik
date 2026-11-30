// Pravi glas v nodu: enaka fonemizacija (espeak-ng WASM) in enak postopek kot v delavcu (worker.js) → WAV in kontrola smiselnosti.
// Uporaba: node voice_node.js <mapa s sl/it/en.onnx(+.json), piper_phonemize.*> <izhodna mapa> [jeziki]
const fs = require('fs'), path = require('path');
const [dir, outDir, langArg] = [process.argv[2], process.argv[3], process.argv[4] || 'sl,it,en'];
const createPiperPhonemize = require(path.join(path.resolve(dir), 'piper_phonemize.js'));
const ort = require('onnxruntime-web'); ort.env.wasm.numThreads = 1;   // enaka knjižnica kot v delavcu
const wsrc = fs.readFileSync(path.join(__dirname, '..', 'tts', 'worker.js'), 'utf8');
const { pitchTrack } = new Function(wsrc.slice(wsrc.indexOf('/* === VOICE:begin'), wsrc.indexOf('/* === VOICE:end')) + '; return { pitchTrack };')();
const TEXT = {
  sl: ['Pozdravljeni! Jaz sem vaš učitelj. Danes se bomo učili o fotosintezi.', 'Rastline iz svetlobe, vode in ogljikovega dioksida naredijo sladkor in kisik.'],
  it: ['Ciao! Sono Paola e leggo i tuoi appunti in italiano. Oggi parliamo di fotosintesi.', 'Le piante producono zucchero e ossigeno dalla luce, dall\'acqua e dall\'anidride carbonica.'],
  en: ['Hello! I am Amy, and I read your notes in English. Today we talk about photosynthesis.', 'Plants make sugar and oxygen from light, water and carbon dioxide.']
};
const wav = (f, sr) => { const b = Buffer.alloc(44 + f.length * 2); b.write('RIFF', 0); b.writeUInt32LE(36 + f.length * 2, 4); b.write('WAVEfmt ', 8); b.writeUInt32LE(16, 16); b.writeUInt16LE(1, 20); b.writeUInt16LE(1, 22); b.writeUInt32LE(sr, 24); b.writeUInt32LE(sr * 2, 28); b.writeUInt16LE(2, 32); b.writeUInt16LE(16, 34); b.write('data', 36); b.writeUInt32LE(f.length * 2, 40); for (let i = 0; i < f.length; i++) b.writeInt16LE(Math.max(-1, Math.min(1, f[i])) * 32767 | 0, 44 + i * 2); return b; };
const med = a => { const s = a.slice().sort((x, y) => x - y); return s.length ? s[s.length >> 1] : 0; };
(async () => {
  fs.mkdirSync(outDir, { recursive: true });
  let bad = 0; const maps = {};
  for (const v of langArg.split(',')) {
    const cfg = JSON.parse(fs.readFileSync(path.join(dir, v + '.onnx.json'), 'utf8')); maps[v] = JSON.stringify(cfg.phoneme_id_map || {});
    const lines = [], ph = await createPiperPhonemize({ print: l => lines.push(l), printErr: () => { }, locateFile: f => path.join(path.resolve(dir), f) });
    ph.callMain(['-l', (cfg.espeak && cfg.espeak.voice) || v, '--input', JSON.stringify(TEXT[v].map(text => ({ text }))), '--espeak_data', '/espeak-ng-data']);
    const ids = lines.map(l => { try { return JSON.parse(l).phoneme_ids || []; } catch (e) { return []; } });
    const sess = await ort.InferenceSession.create(new Uint8Array(fs.readFileSync(path.join(dir, v + '.onnx'))), { executionProviders: ['wasm'] }), sr = (cfg.audio && cfg.audio.sample_rate) || 22050, inf = cfg.inference || {}, parts = [];
    for (const id of ids) {
      const feeds = { input: new ort.Tensor('int64', BigInt64Array.from(id, x => BigInt(x)), [1, id.length]), input_lengths: new ort.Tensor('int64', BigInt64Array.from([BigInt(id.length)]), [1]), scales: new ort.Tensor('float32', Float32Array.from([inf.noise_scale ?? 0.667, inf.length_scale ?? 1, inf.noise_w ?? 0.8]), [3]) };
      if (cfg.speaker_id_map && Object.keys(cfg.speaker_id_map).length) feeds.sid = new ort.Tensor('int64', BigInt64Array.from([0n]), [1]);
      const o = await sess.run(feeds); parts.push(Float32Array.from((o.output || o[Object.keys(o)[0]]).data));
    }
    const n = parts.reduce((a, p) => a + p.length, 0), f = new Float32Array(n + parts.length * Math.round(sr * 0.3)); let o = 0; parts.forEach(p => { f.set(p, o); o += p.length + Math.round(sr * 0.3); });
    let mx = 0.01; for (let i = 0; i < f.length; i++) mx = Math.max(mx, Math.abs(f[i])); for (let i = 0; i < f.length; i++) f[i] *= 0.9 / mx;
    const pt = pitchTrack(f, sr), vv = []; for (let i = 0; i < pt.T.length; i++) if (pt.V[i]) vv.push(sr / pt.T[i]);
    let ss = 0; for (let i = 0; i < f.length; i++) ss += f[i] * f[i];
    const chars = TEXT[v].join(' ').length, sec = f.length / sr;
    const okAudio = ids.every(x => x.length > 5) && sec > chars * 0.04 && sec < chars * 0.2 && Number.isFinite(ss) && Math.sqrt(ss / f.length) > 0.02;
    console.log(v, 'espeak', cfg.espeak && cfg.espeak.voice, 'sr', sr, 'ids', ids.map(x => x.length).join('/'), 'sec', sec.toFixed(1), 's/char', (sec / chars).toFixed(3), 'f0 med', Math.round(med(vv)), 'voiced', (vv.length / pt.T.length).toFixed(2), okAudio ? 'OK' : 'NI OK');
    if (!okAudio) bad++;
    fs.writeFileSync(path.join(outDir, 'node_' + v + '.wav'), wav(f, sr));
  }
  const ks = Object.keys(maps), M = {}; ks.forEach(k => { M[k] = JSON.parse(maps[k]); });
  let conf = 0, shared = 0; for (const a of ks) for (const b of ks) if (a < b) for (const k of Object.keys(M[a])) if (k in M[b]) { shared++; if (JSON.stringify(M[a][k]) !== JSON.stringify(M[b][k])) { conf++; console.log('KONFLIKT', a, b, JSON.stringify(k), M[a][k], M[b][k]); } }
  console.log('phoneme_id_map: velikosti', ks.map(k => k + ':' + Object.keys(M[k]).length).join(' '), '| skupnih znakov', shared, '| konfliktov (isti znak, drugačna številka)', conf);
  if (conf && ks.length > 1) bad++;
  process.exit(bad ? 1 : 0);
})().catch(e => { console.error('NAPAKA', e && e.stack || e); process.exit(2); });
