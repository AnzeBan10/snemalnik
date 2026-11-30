// node f0wav.js datoteka.wav ...: mediana osnovne frekvence zvenečih delov
const fs = require('fs'), path = require('path');
const src = fs.readFileSync(path.join(__dirname, '..', 'tts', 'worker.js'), 'utf8');
const { pitchTrack } = new Function(src.slice(src.indexOf('/* === VOICE:begin'), src.indexOf('/* === VOICE:end')) + '; return { pitchTrack };')();
for (const fn of process.argv.slice(2)) {
  const b = fs.readFileSync(fn), sr = b.readUInt32LE(24), f = new Float32Array((b.length - 44) >> 1); for (let i = 0; i < f.length; i++) f[i] = b.readInt16LE(44 + i * 2) / 32768;
  const p = pitchTrack(f, sr), v = []; for (let i = 0; i < p.T.length; i++) if (p.V[i]) v.push(sr / p.T[i]); v.sort((a, c) => a - c);
  console.log(path.basename(fn), 'f0 median', Math.round(v[v.length >> 1] || 0), 'p10', Math.round(v[Math.floor(v.length * .1)] || 0), 'p90', Math.round(v[Math.floor(v.length * .9)] || 0), 'voiced', (v.length / p.T.length).toFixed(2));
}
