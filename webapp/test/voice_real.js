// Meritve na pravem govoru: node voice_real.js <mapa z s1.wav ...> [izhodna mapa za vzorce]
const fs = require('fs'), path = require('path');
const src = fs.readFileSync(path.join(__dirname, '..', 'tts', 'worker.js'), 'utf8');
const code = src.slice(src.indexOf('/* === VOICE:begin'), src.indexOf('/* === VOICE:end'));
const { pitchTrack, voiceShift, pitchShift } = new Function(code + '; return { pitchTrack, voiceShift, pitchShift };')();
const dir = process.argv[2], outDir = process.argv[3];
function readWav(p) { const b = fs.readFileSync(p); let o = 12, sr = 22050, ch = 1, data = null; while (o + 8 <= b.length) { const id = b.toString('ascii', o, o + 4), n = b.readUInt32LE(o + 4); if (id === 'fmt ') { ch = b.readUInt16LE(o + 10); sr = b.readUInt32LE(o + 12); } if (id === 'data') { data = b.subarray(o + 8, o + 8 + n); break; } o += 8 + n + (n & 1); } const f = new Float32Array(data.length >> 1); for (let i = 0; i < f.length; i++) f[i] = data.readInt16LE(i * 2) / 32768; return { f, sr }; }
function writeWav(p, f, sr) { const b = Buffer.alloc(44 + f.length * 2); b.write('RIFF', 0); b.writeUInt32LE(36 + f.length * 2, 4); b.write('WAVEfmt ', 8); b.writeUInt32LE(16, 16); b.writeUInt16LE(1, 20); b.writeUInt16LE(1, 22); b.writeUInt32LE(sr, 24); b.writeUInt32LE(sr * 2, 28); b.writeUInt16LE(2, 32); b.writeUInt16LE(16, 34); b.write('data', 36); b.writeUInt32LE(f.length * 2, 40); for (let i = 0; i < f.length; i++) b.writeInt16LE(Math.max(-32768, Math.min(32767, Math.round(f[i] * 32767))), 44 + i * 2); fs.writeFileSync(p, b); }
const med = a => { const s = a.slice().sort((x, y) => x - y); return s.length ? s[s.length >> 1] : 0; };
const pct = (a, q) => { const s = a.slice().sort((x, y) => x - y); return s.length ? s[Math.floor((s.length - 1) * q)] : 0; };
function f0s(f, sr) { const p = pitchTrack(f, sr), v = []; for (let i = 0; i < p.T.length; i++) if (p.V[i]) v.push(sr / p.T[i]); return { v, vf: v.length / p.T.length, p }; }
function formants(y, a, L, order = 18, SR) {
  const w = new Float64Array(L); for (let i = 0; i < L; i++) w[i] = (y[a + i] - (i ? 0.97 * y[a + i - 1] : 0)) * (0.5 - 0.5 * Math.cos(2 * Math.PI * i / (L - 1)));
  const r = new Float64Array(order + 1); for (let k = 0; k <= order; k++) { let s = 0; for (let i = 0; i + k < L; i++) s += w[i] * w[i + k]; r[k] = s; }
  r[0] *= 1.0001; if (r[0] < 1e-9) return []; let A = new Float64Array(order + 1); A[0] = 1; let e = r[0];
  for (let i = 1; i <= order; i++) { let acc = r[i]; for (let j = 1; j < i; j++) acc += A[j] * r[i - j]; const k = -acc / e; const B = A.slice(); for (let j = 1; j < i; j++) B[j] = A[j] + k * A[i - j]; B[i] = k; A = B; e *= (1 - k * k); }
  const pk = []; let prev = 0, prev2 = 0;
  for (let f = 250; f < 5000; f += 20) { let re = 0, im = 0; for (let k = 0; k <= order; k++) { re += A[k] * Math.cos(2 * Math.PI * f * k / SR); im -= A[k] * Math.sin(2 * Math.PI * f * k / SR); } const m = 1 / Math.hypot(re, im); if (prev > prev2 && prev > m) pk.push(f - 20); prev2 = prev; prev = m; }
  return pk;
}
// srednji formanti (druga in tretja vrednost po vrhovih) po zvenečih oknih
function fm(f, sr, p) { const F = [[], [], []], hop = p.hop; for (let i = 3; i < p.T.length - 3; i += 3) { if (!p.V[i]) continue; const a = i * hop - 330; if (a < 0 || a + 660 >= f.length) continue; const pk = formants(f, a, 660, 18, sr).filter(x => x > 800); for (let k = 0; k < 3; k++) if (pk[k]) F[k].push(pk[k]); } return F.map(med); }
const jump = y => { let m = 0; for (let i = 1; i < y.length; i++) m = Math.max(m, Math.abs(y[i] - y[i - 1])); return m; };
const rmsv = y => { let s = 0, n = 0; for (const v of y) if (Math.abs(v) > 0.02) { s += v * v; n++; } return Math.sqrt(s / Math.max(1, n)); };
const files = fs.readdirSync(dir).filter(x => /^s\d+\.wav$/.test(x)).sort((a, b) => parseInt(a.slice(1)) - parseInt(b.slice(1)));
const raw = files.map(n => readWav(path.join(dir, n)));
const base = raw.map(r => f0s(r.f, r.sr));
const allV = [].concat(...base.map(b => b.v));
const baseMed = med(base.map(b => med(b.v)));
const F = raw.map((r, i) => fm(r.f, r.sr, base[i].p));
console.log(JSON.stringify({ artur: { files: files.length, sr: raw[0].sr, f0_median: med(allV), f0_p10: pct(allV, .1), f0_p90: pct(allV, .9), voiced_frac: base.map(b => +b.vf.toFixed(2)), f0_per_sentence: base.map(b => Math.round(med(b.v))), formants_F2_F3_median: [med(F.map(x => x[0]).filter(Boolean)), med(F.map(x => x[1]).filter(Boolean))], baseMed } }));
const cands = { maja: { hz: 190, fr: 1.15, pre: 'm' }, nika: { hz: 225, fr: 1.2, pre: 'n' }, globoki: { pr: 0.8, fr: 0.92, pre: 'g' } };   // m, n, g = sinteza z length_scale = fr (kot v aplikaciji)
if (outDir) fs.mkdirSync(outDir, { recursive: true });
for (const [name, c] of Object.entries(cands)) {
  const pr = c.hz ? Math.max(1, Math.min(2.4, c.hz / baseMed)) : c.pr, res = { name, pr: +pr.toFixed(3), fr: c.fr, q: +(pr / c.fr).toFixed(3) }, vs = [], Fo = [[], []], jr = [], rr = [], cc = [];
  const inp = files.map(n => readWav(path.join(dir, c.pre + n.slice(1))));
  inp.forEach((r, i) => {
    const o = voiceShift(r.f, r.sr, pr, c.fr);
    const m = f0s(o, r.sr); vs.push(...m.v); const ff = fm(o, r.sr, m.p); if (ff[0]) Fo[0].push(ff[0]); if (ff[1]) Fo[1].push(ff[1]);
    jr.push(jump(o) / jump(r.f)); rr.push(rmsv(o) / rmsv(r.f));
    // oblika intonacije: korelacija log f0 po delih stavka (po času, ker se trajanje spremeni)
    const a = base[i].p, b = m.p, n = 20, A = [], B = []; for (let k = 0; k < n; k++) { const ia = Math.floor(k / n * a.T.length), ib = Math.floor(k / n * b.T.length); if (a.V[ia] && b.V[ib]) { A.push(Math.log(a.T[ia])); B.push(Math.log(b.T[ib])); } }
    if (A.length > 5) { const ma = A.reduce((s, v) => s + v, 0) / A.length, mb = B.reduce((s, v) => s + v, 0) / B.length; let sab = 0, saa = 0, sbb = 0; for (let k = 0; k < A.length; k++) { sab += (A[k] - ma) * (B[k] - mb); saa += (A[k] - ma) ** 2; sbb += (B[k] - mb) ** 2; } cc.push(sab / Math.sqrt(saa * sbb + 1e-12)); }
    if (outDir) writeWav(path.join(outDir, name + '_' + files[i]), o, r.sr);
  });
  Object.assign(res, { f0_median: Math.round(med(vs)), f0_p10: Math.round(pct(vs, .1)), f0_p90: Math.round(pct(vs, .9)), f0_ratio: +(med(vs) / med(allV)).toFixed(2), formants_F2_F3: [med(Fo[0]), med(Fo[1])], formant_ratio_F2: +(med(Fo[0]) / med(F.map(x => x[0]).filter(Boolean))).toFixed(2), jump_ratio_max: +Math.max(...jr).toFixed(2), rms_ratio: +med(rr).toFixed(2), contour_corr_median: +med(cc).toFixed(3) });
  console.log(JSON.stringify(res));
}
if (outDir) raw.forEach((r, i) => writeWav(path.join(outDir, 'artur_' + files[i]), r.f, r.sr));
