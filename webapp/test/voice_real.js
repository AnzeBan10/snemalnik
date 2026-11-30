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

// dolgoročni povprečni spekter zvenečih okvirjev (glajen preko ~350 Hz, da se harmoniki zabrišejo) in ocena merila barve s (izhod ≈ vhod pri frekvenci f/s)
function fft(re, im) { const n = re.length; for (let i = 1, j = 0; i < n; i++) { let bit = n >> 1; for (; j & bit; bit >>= 1) j ^= bit; j ^= bit; if (i < j) { [re[i], re[j]] = [re[j], re[i]]; [im[i], im[j]] = [im[j], im[i]]; } } for (let len = 2; len <= n; len <<= 1) { const a = -2 * Math.PI / len, wr = Math.cos(a), wi = Math.sin(a); for (let i = 0; i < n; i += len) { let cr = 1, ci = 0; for (let k = 0; k < len / 2; k++) { const ur = re[i + k], ui = im[i + k], vr = re[i + k + len / 2] * cr - im[i + k + len / 2] * ci, vi = re[i + k + len / 2] * ci + im[i + k + len / 2] * cr; re[i + k] = ur + vr; im[i + k] = ui + vi; re[i + k + len / 2] = ur - vr; im[i + k + len / 2] = ui - vi; const t = cr * wr - ci * wi; ci = cr * wi + ci * wr; cr = t; } } } }
function ltas(f, sr, p) {
  const N = 1024, P = new Float64Array(N / 2); let cnt = 0;
  for (let i = 2; i < p.T.length - 2; i++) { if (!p.V[i]) continue; const a = i * p.hop - N / 2; if (a < 0 || a + N >= f.length) continue; const re = new Float64Array(N), im = new Float64Array(N); for (let k = 0; k < N; k++) re[k] = f[a + k] * (0.5 - 0.5 * Math.cos(2 * Math.PI * k / (N - 1))); fft(re, im); let e = 0; for (let k = 0; k < N / 2; k++) e += re[k] * re[k] + im[k] * im[k]; if (e < 1e-6) continue; for (let k = 0; k < N / 2; k++) P[k] += (re[k] * re[k] + im[k] * im[k]) / e; cnt++; }
  const hz = sr / N, wdt = Math.round(350 / hz / 2), L = new Float64Array(N / 2); for (let k = 0; k < N / 2; k++) { let s = 0, c = 0; for (let j = Math.max(0, k - wdt); j <= Math.min(N / 2 - 1, k + wdt); j++) { s += P[j]; c++; } L[k] = 10 * Math.log10(s / c + 1e-12); }
  return { L, hz, cnt };
}
function scaleEst(A, B) {   // najboljše s, pri katerem je B(f) ≈ A(f / s) na 300 do 4500 Hz (po odštetem povprečju)
  const at = (X, f) => { const x = f / X.hz, k = Math.floor(x); return k + 1 < X.L.length ? X.L[k] * (1 - (x - k)) + X.L[k + 1] * (x - k) : X.L[X.L.length - 1]; };
  let best = 1, be = 1e18; for (let sc = 0.7; sc <= 1.6; sc += 0.01) { const d = []; for (let f = 300; f <= 4500; f += 50) d.push(at(B, f) - at(A, f / sc)); const m = d.reduce((s, v) => s + v, 0) / d.length; const e = d.reduce((s, v) => s + (v - m) ** 2, 0); if (e < be) { be = e; best = sc; } }
  return best;
}
const avgL = arr => { const L = new Float64Array(arr[0].L.length); let n = 0; arr.forEach(x => { if (x.cnt) { for (let k = 0; k < L.length; k++) L[k] += x.L[k] * x.cnt; n += x.cnt; } }); for (let k = 0; k < L.length; k++) L[k] /= Math.max(1, n); return { L, hz: arr[0].hz, cnt: n }; };
const jump = y => { let m = 0; for (let i = 1; i < y.length; i++) m = Math.max(m, Math.abs(y[i] - y[i - 1])); return m; };
const rmsv = y => { let s = 0, n = 0; for (const v of y) if (Math.abs(v) > 0.02) { s += v * v; n++; } return Math.sqrt(s / Math.max(1, n)); };
const files = fs.readdirSync(dir).filter(x => /^s\d+\.wav$/.test(x)).sort((a, b) => parseInt(a.slice(1)) - parseInt(b.slice(1)));
const raw = files.map(n => readWav(path.join(dir, n)));
const base = raw.map(r => f0s(r.f, r.sr));
const allV = [].concat(...base.map(b => b.v));
const baseMed = med(base.map(b => med(b.v)));
const F = raw.map((r, i) => fm(r.f, r.sr, base[i].p));
console.log(JSON.stringify({ artur: { files: files.length, sr: raw[0].sr, f0_median: med(allV), f0_p10: pct(allV, .1), f0_p90: pct(allV, .9), voiced_frac: base.map(b => +b.vf.toFixed(2)), f0_per_sentence: base.map(b => Math.round(med(b.v))), formants_F2_F3_median: [med(F.map(x => x[0]).filter(Boolean)), med(F.map(x => x[1]).filter(Boolean))], baseMed } }));
const cands = { maja: { hz: 190, fr: 1.15, pre: 'm' }, nika: { hz: 225, fr: 1.2, pre: 'n' }, globoki: { pr: 0.8, fr: 0.92, pre: 'g' }, maja_k: { hz: 190, fr: 1.15, pre: 'm', win: 1.2 }, nika_k: { hz: 225, fr: 1.2, pre: 'n', win: 1.2 }, maja_n: { hz: 170, fr: 1.2, pre: 'p', win: 1.2 } };   // _k = krajša okna; _n = nižja ciljna višina; p = length_scale 1.2   // m, n, g = sinteza z length_scale = fr (kot v aplikaciji)
if (outDir) fs.mkdirSync(outDir, { recursive: true });
for (const [name, c] of Object.entries(cands)) {
  const pr = c.hz ? Math.max(1, Math.min(2.6, c.hz / baseMed)) : c.pr, res = { name, pr: +pr.toFixed(3), fr: c.fr, q: +(pr / c.fr).toFixed(3) }, vs = [], LA = [], LB = [], jr = [], rr = [], cc = [];
  const inp = files.map(n => readWav(path.join(dir, c.pre + n.slice(1))));
  inp.forEach((r, i) => {
    const o = voiceShift(r.f, r.sr, pr, c.fr, null, c.win);
    const m = f0s(o, r.sr); vs.push(...m.v); LA.push(ltas(r.f, r.sr, f0s(r.f, r.sr).p)); LB.push(ltas(o, r.sr, m.p));
    jr.push(jump(o) / jump(r.f)); rr.push(rmsv(o) / rmsv(r.f));
    // oblika intonacije: korelacija log f0 po delih stavka (po času, ker se trajanje spremeni)
    const a = f0s(r.f, r.sr).p, b = m.p, n = 20, A = [], B = []; for (let k = 0; k < n; k++) { const ia = Math.floor(k / n * a.T.length), ib = Math.floor(k / n * b.T.length); if (a.V[ia] && b.V[ib]) { A.push(Math.log(a.T[ia])); B.push(Math.log(b.T[ib])); } }
    if (A.length > 5) { const ma = A.reduce((s, v) => s + v, 0) / A.length, mb = B.reduce((s, v) => s + v, 0) / B.length; let sab = 0, saa = 0, sbb = 0; for (let k = 0; k < A.length; k++) { sab += (A[k] - ma) * (B[k] - mb); saa += (A[k] - ma) ** 2; sbb += (B[k] - mb) ** 2; } cc.push(sab / Math.sqrt(saa * sbb + 1e-12)); }
    if (outDir) writeWav(path.join(outDir, name + '_' + files[i]), o, r.sr);
  });
  Object.assign(res, { f0_median: Math.round(med(vs)), f0_p10: Math.round(pct(vs, .1)), f0_p90: Math.round(pct(vs, .9)), f0_ratio: +(med(vs) / med(allV)).toFixed(2), formant_scale: +scaleEst(avgL(LA), avgL(LB)).toFixed(2), jump_ratio_max: +Math.max(...jr).toFixed(2), rms_ratio: +med(rr).toFixed(2), contour_corr_median: +med(cc).toFixed(3) });
  console.log(JSON.stringify(res));
  if (outDir) { const parts = []; for (let i = 0; i < 4; i++) { parts.push(voiceShift(inp[i].f, inp[i].sr, pr, c.fr, null, c.win)); parts.push(new Float32Array(Math.round(0.45 * inp[i].sr))); } const tot = parts.reduce((a, p) => a + p.length, 0), all = new Float32Array(tot); let o = 0; for (const p of parts) { all.set(p, o); o += p.length; } writeWav(path.join(outDir, 'demo_' + name + '.wav'), all, inp[0].sr); }
}
if (outDir) { raw.forEach((r, i) => writeWav(path.join(outDir, 'artur_' + files[i]), r.f, r.sr)); const parts = []; for (let i = 0; i < 4; i++) { parts.push(raw[i].f, new Float32Array(Math.round(0.45 * raw[i].sr))); } const tot = parts.reduce((a, p) => a + p.length, 0), all = new Float32Array(tot); let o = 0; for (const p of parts) { all.set(p, o); o += p.length; } writeWav(path.join(outDir, 'demo_artur.wav'), all, raw[0].sr); }
