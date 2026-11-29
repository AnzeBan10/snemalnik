// Preizkus obdelave glasu na umetnem govoru (zveneči zlogi z nihajočim tonom, šum, tišina). Izpiše metrike kot JSON.
const fs = require('fs'), path = require('path');
const src = fs.readFileSync(path.join(__dirname, '..', 'tts', 'worker.js'), 'utf8');
const code = src.slice(src.indexOf('/* === VOICE:begin'), src.indexOf('/* === VOICE:end'));
const { pitchTrack, psola, voiceShift, pitchShift } = new Function(code + '; return { pitchTrack, psola, voiceShift, pitchShift };')();
const SR = 22050;
let seed = 12345; const rnd = () => (seed = (seed * 1664525 + 1013904223) >>> 0) / 4294967296 - 0.5;
// umetni govor: [tišina] [vokal A, f0 130 -> 100] [šum] [vokal B, f0 110 -> 85 (padanje ob koncu povedi)] [tišina]
function res(x, f, bw) { const r = Math.exp(-Math.PI * bw / SR), c = -r * r, b = 2 * r * Math.cos(2 * Math.PI * f / SR), a = 1 - b - c; const y = new Float32Array(x.length); let y1 = 0, y2 = 0; for (let i = 0; i < x.length; i++) { const v = a * x[i] + b * y1 + c * y2; y[i] = v; y2 = y1; y1 = v; } return y; }
function vowel(dur, f0a, f0b, F) {
  const n = Math.round(dur * SR), src = new Float32Array(n); let ph = 0;
  for (let i = 0; i < n; i++) {
    const f0 = (f0a + (f0b - f0a) * i / n) * (1 + 0.004 * rnd()); ph += f0 / SR;
    if (ph >= 1) { ph -= 1; }
    const t = ph; src[i] = t < 0.4 ? 0.5 * (1 - Math.cos(Math.PI * t / 0.4)) : t < 0.6 ? Math.cos(Math.PI * (t - 0.4) / 0.4) : 0; // glotalni pulz
  }
  let d = new Float32Array(n); for (let i = 1; i < n; i++) d[i] = src[i] - src[i - 1];
  let y = new Float32Array(n); [[F[0], 80], [F[1], 110], [F[2], 150]].forEach(([f, bw]) => { const r = res(d, f, bw); for (let i = 0; i < n; i++) y[i] += r[i]; });
  const env = new Float32Array(n); for (let i = 0; i < n; i++) env[i] = Math.min(1, i / 400, (n - i) / 400); for (let i = 0; i < n; i++) y[i] *= env[i] * 0.5; return y;
}
function noise(dur) { const n = Math.round(dur * SR), y = new Float32Array(n); let p = 0; for (let i = 0; i < n; i++) { const w = rnd(); y[i] = (w - p) * 0.12 * Math.min(1, i / 300, (n - i) / 300); p = w; } return y; }
const sil = d => new Float32Array(Math.round(d * SR));
const F = [500, 1500, 2500];
// razteg = koliko počasneje je izgovorjeno (sintezator z length_scale > 1: enak ton in barva, daljše trajanje)
function build(sc) { seed = 777; const parts = [sil(0.15 * sc), vowel(0.55 * sc, 130, 100, F), noise(0.15 * sc), vowel(0.55 * sc, 110, 85, F), sil(0.2 * sc)]; const N = parts.reduce((a, p) => a + p.length, 0), x = new Float32Array(N); let o = 0; for (const p of parts) { x.set(p, o); o += p.length; } return x; }
const x = build(1);
const segA = [Math.round(0.25 * SR), Math.round(0.65 * SR)];
const rms = (y, a, b) => { let s = 0; for (let i = a; i < b; i++) s += y[i] * y[i]; return Math.sqrt(s / (b - a)); };
function medF0(y) { const p = pitchTrack(y, SR); const v = []; for (let i = 0; i < p.T.length; i++) if (p.V[i]) v.push(SR / p.T[i]); v.sort((a, b) => a - b); return { med: v[v.length >> 1] || 0, n: v.length, p }; }
// ocena formantov z LPC (Levinson-Durbin), vrhovi ovojnice
function formants(y, a, b, order = 18) {
  const L = b - a, w = new Float64Array(L); for (let i = 0; i < L; i++) w[i] = (y[a + i] - (i ? 0.97 * y[a + i - 1] : 0)) * (0.5 - 0.5 * Math.cos(2 * Math.PI * i / (L - 1)));
  const r = new Float64Array(order + 1); for (let k = 0; k <= order; k++) { let s = 0; for (let i = 0; i + k < L; i++) s += w[i] * w[i + k]; r[k] = s; }
  r[0] *= 1.0001; let A = new Float64Array(order + 1); A[0] = 1; let e = r[0];
  for (let i = 1; i <= order; i++) { let acc = r[i]; for (let j = 1; j < i; j++) acc += A[j] * r[i - j]; const k = -acc / e; const B = A.slice(); for (let j = 1; j < i; j++) B[j] = A[j] + k * A[i - j]; B[i] = k; A = B; e *= (1 - k * k); }
  const pk = []; let prev = 0, prev2 = 0;
  for (let f = 250; f < 4500; f += 10) { let re = 0, im = 0; for (let k = 0; k <= order; k++) { re += A[k] * Math.cos(2 * Math.PI * f * k / SR); im -= A[k] * Math.sin(2 * Math.PI * f * k / SR); } const m = 1 / Math.hypot(re, im); if (prev > prev2 && prev > m) pk.push(f - 10); prev2 = prev; prev = m; }
  return pk.slice(0, 3);
}
const out = {};
const base = medF0(x); out.base = { f0: base.med, formants: formants(x, segA[0], segA[1]) };
// 1) samo PSOLA, višina x1.4: barva in trajanje ostaneta
const y1 = psola(x, SR, 1.4), m1 = medF0(y1);
out.psola = { len: y1.length / x.length, f0r: m1.med / base.med, formants: formants(y1, segA[0], segA[1]),
  rmsV: rms(y1, ...segA) / rms(x, ...segA), rmsN: rms(y1, Math.round(0.72 * SR), Math.round(0.84 * SR)) / rms(x, Math.round(0.72 * SR), Math.round(0.84 * SR)),
  silence: rms(y1, 0, Math.round(0.1 * SR)) };
// potek višine (intonacija): korelacija logaritma f0 po okvirjih med izvirnikom in obdelavo
{ const a = base.p, b = m1.p, A = [], B = []; for (let i = 0; i < Math.min(a.T.length, b.T.length); i++) if (a.V[i] && b.V[i]) { A.push(Math.log(a.T[i])); B.push(Math.log(b.T[i])); }
  const ma = A.reduce((s, v) => s + v, 0) / A.length, mb = B.reduce((s, v) => s + v, 0) / B.length; let sab = 0, saa = 0, sbb = 0; for (let i = 0; i < A.length; i++) { sab += (A[i] - ma) * (B[i] - mb); saa += (A[i] - ma) ** 2; sbb += (B[i] - mb) ** 2; }
  out.psola.contourCorr = sab / Math.sqrt(saa * sbb); out.psola.frames = A.length; }
// preskoki (kliki): največja razlika sosednjih vzorcev glede na izvirnik
const jump = y => { let m = 0; for (let i = 1; i < y.length; i++) m = Math.max(m, Math.abs(y[i] - y[i - 1])); return m; };
out.psola.jumpRatio = jump(y1) / jump(x);
// 2) ženski glas: višina x1.6, barva x1.14; sintezator je govor upočasnil za 1.14 (enak ton in barva)
const y2 = voiceShift(build(1.14), SR, 1.6, 1.14), m2 = medF0(y2);
out.female = { len: y2.length / x.length, f0r: m2.med / base.med, formants: formants(y2, segA[0], segA[1]), jumpRatio: jump(y2) / jump(x), peak: Math.max(...y2.map(Math.abs)) / Math.max(...x.map(Math.abs)), rmsV: rms(y2, ...segA) / rms(x, ...segA) };
// 3) nižji glas: višina x0.8, barva x0.92
const y3 = voiceShift(build(0.92), SR, 0.8, 0.92), m3 = medF0(y3);
out.low = { len: y3.length / x.length, f0r: m3.med / base.med, formants: formants(y3, segA[0], segA[1]), jumpRatio: jump(y3) / jump(x), rmsV: rms(y3, ...segA) / rms(x, ...segA) };
// 4) kratek vhod in tišina ne povzročita napake
out.edge = { short: psola(new Float32Array(500), SR, 1.4).length, zeros: psola(new Float32Array(30000), SR, 1.4).length, allZero: Math.max(...psola(new Float32Array(30000), SR, 1.4).map(Math.abs)) };
// 5) hitrost: koliko ms traja obdelava 10 s govora (na tem računalniku)
const long = new Float32Array(SR * 10); for (let i = 0; i < 10; i++) long.set(x.subarray(0, Math.min(x.length, SR)), i * SR);
const t0 = Date.now(); voiceShift(long, SR, 1.6, 1.14); out.ms10s = Date.now() - t0;
fs.writeFileSync('/tmp/voice_out.f32', Buffer.from(y2.buffer)); fs.writeFileSync('/tmp/voice_in.f32', Buffer.from(x.buffer));
console.log(JSON.stringify(out));
