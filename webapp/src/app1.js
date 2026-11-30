'use strict';
/* ================= pomožne funkcije ================= */
const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => Array.from(r.querySelectorAll(s));
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const p2 = n => String(n).padStart(2, '0');
const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
function fmt(t, cs) {
  t = Math.max(0, t || 0);
  const h = Math.floor(t / 3600), m = Math.floor(t % 3600 / 60), s = Math.floor(t % 60), c = Math.floor((t % 1) * 100);
  return (h ? h + ':' : '') + p2(m) + ':' + p2(s) + (cs ? '.' + p2(c) : '');
}
const dstr = ts => { const d = new Date(ts); return d.getDate() + '. ' + (d.getMonth() + 1) + '. ' + d.getFullYear(); };
const tstr = ts => { const d = new Date(ts); return p2(d.getHours()) + ':' + p2(d.getMinutes()); };
/* slovenska množina: 1 kartica, 2 kartici, 3–4 kartice, 5+ kartic */
const pl = (n, a, b, c, d) => n + ' ' + (n % 100 === 1 ? a : n % 100 === 2 ? b : n % 100 === 3 || n % 100 === 4 ? c : d);
const mb = b => (b / 1048576).toFixed(b < 10485760 ? 1 : 0).replace('.', ',') + ' MB';

const ICON = {
  back: '<path d="M19 12H5"/><path d="M12 19l-7-7 7-7"/>',
  play: '<path d="M8 5v14l11-7z"/>',
  pause: '<path d="M6 5h4v14H6zM14 5h4v14h-4z"/>',
  rew: '<path d="M11 18V6l-8 6z"/><path d="M21 18V6l-8 6z"/>',
  ff: '<path d="M13 18V6l8 6z"/><path d="M3 18V6l8 6z"/>',
  repeat: '<path d="M17 2l4 4-4 4"/><path d="M3 11v-1a4 4 0 014-4h14"/><path d="M7 22l-4-4 4-4"/><path d="M21 13v1a4 4 0 01-4 4H3"/>',
  skip: '<path d="M11 5L6 9H2v6h4l5 4z"/><path d="M23 9l-6 6"/><path d="M17 9l6 6"/>',
  trash: '<path d="M3 6h18"/><path d="M19 6l-1 14H6L5 6"/><path d="M10 11v6M14 11v6"/><path d="M9 6V4h6v2"/>',
  scissors: '<circle cx="6" cy="6" r="3"/><circle cx="6" cy="18" r="3"/><path d="M20 4L8.1 15.9"/><path d="M14.5 14.5L20 20"/><path d="M8.1 8.1L12 12"/>',
  undo: '<path d="M3 7v6h6"/><path d="M21 17a9 9 0 00-15-6.7L3 13"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  minus: '<path d="M5 12h14"/>',
  star: '<path d="M6 3h12v18l-6-4-6 4z"/>',
  note: '<path d="M6 3h9l4 4v14H6z"/><path d="M14 3v5h5"/><path d="M9 13h7M9 17h5"/>',
  mic: '<rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5 11a7 7 0 0014 0M12 18v3"/>',
  search: '<circle cx="11" cy="11" r="7"/><path d="M20 20l-4-4"/>',
  user: '<circle cx="12" cy="8" r="4"/><path d="M4 21a8 8 0 0116 0"/>',
  screen: '<rect x="3" y="4" width="18" height="12" rx="2"/><path d="M8 20h8M12 16v4"/>',
  help: '<circle cx="12" cy="12" r="9"/><path d="M9.5 9.5a2.5 2.5 0 015 .5c0 1.7-2.5 2-2.5 3.5"/><path d="M12 17h.01"/>',
  send: '<path d="M22 2L11 13"/><path d="M22 2l-7 20-4-9-9-4z"/>',
  history: '<path d="M3.5 12a8.5 8.5 0 1 0 2.6-6.1"/><path d="M3.5 4.5v4h4"/><path d="M12 7.5V12l3 2"/>',
  dots: '<g fill="currentColor" stroke="none"><circle cx="12" cy="5" r="2"/><circle cx="12" cy="12" r="2"/><circle cx="12" cy="19" r="2"/></g>',
  gear: '<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 0 1 0 2.83 2 2 0 0 1-2.83 0l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-2 2 2 2 0 0 1-2-2v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 0 1-2.83 0 2 2 0 0 1 0-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1-2-2 2 2 0 0 1 2-2h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 0 1 0-2.83 2 2 0 0 1 2.83 0l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 2-2 2 2 0 0 1 2 2v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 0 1 2.83 0 2 2 0 0 1 0 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 2 2 2 2 0 0 1-2 2h-.09a1.65 1.65 0 0 0-1.51 1z"/>',
  voice: '<circle cx="9" cy="8" r="3.5"/><path d="M2.5 20c0-3.6 2.9-6 6.5-6s6.5 2.4 6.5 6"/><path d="M17.5 8.5a4 4 0 0 1 0 5M20.5 6a8 8 0 0 1 0 10"/>',
  spark: '<path d="M12 3l1.8 5.2L19 10l-5.2 1.8L12 17l-1.8-5.2L5 10l5.2-1.8z"/><path d="M19 15l.7 2 2 .7-2 .7-.7 2-.7-2-2-.7 2-.7z"/>',
  cam: '<path d="M4 8h3l2-3h6l2 3h3v11H4z"/><circle cx="12" cy="13" r="3.5"/>',
  cards: '<rect x="3" y="7" width="14" height="12" rx="2"/><path d="M7 4h14v12"/>',
  share: '<circle cx="18" cy="5" r="3"/><circle cx="6" cy="12" r="3"/><circle cx="18" cy="19" r="3"/><path d="M8.6 10.5l6.8-4M8.6 13.5l6.8 4"/>',
  down: '<path d="M12 3v12M7 10l5 5 5-5M5 21h14"/>',
  close: '<path d="M6 6l12 12M18 6L6 18"/>',
  flash: '<path d="M13 2L4 14h7l-1 8 9-12h-7z"/>',
  flashoff: '<path d="M13 2L4 14h7l-1 8 9-12h-7z"/><path d="M3 3l18 18"/>',
  grid: '<rect x="3" y="3" width="18" height="18" rx="2"/><path d="M9 3v18M15 3v18M3 9h18M3 15h18"/>',
  timer: '<circle cx="12" cy="13" r="8"/><path d="M12 9v4l3 2M9 2h6"/>',
  flip: '<path d="M20 11a8 8 0 00-14.9-3M4 5v4h4"/><path d="M4 13a8 8 0 0014.9 3M20 19v-4h-4"/>',
  sun: '<circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M2 12h2M20 12h2M5 5l1.5 1.5M17.5 17.5L19 19M5 19l1.5-1.5M17.5 6.5L19 5"/>',
  headphones: '<path d="M4 15v-3a8 8 0 0116 0v3"/><rect x="3" y="14" width="4" height="7" rx="1.6"/><rect x="17" y="14" width="4" height="7" rx="1.6"/>',
  speaker: '<path d="M11 5L6 9H2v6h4l5 4z"/><path d="M15.5 8.5a5 5 0 010 7M18.5 5.5a9 9 0 010 13"/>',
  stop: '<rect x="6" y="6" width="12" height="12" rx="1"/>',
  check: '<path d="M5 12l5 5 9-10"/>',
  x: '<path d="M6 6l12 12M18 6L6 18"/>',
  edit: '<path d="M4 20h4L19 9l-4-4L4 16z"/>',
  list: '<path d="M8 6h13M8 12h13M8 18h13"/><circle cx="4" cy="6" r="1"/><circle cx="4" cy="12" r="1"/><circle cx="4" cy="18" r="1"/>'
};
const FILLED = { play: 1, pause: 1, rew: 1, ff: 1, stop: 1 };
const ic = n => `<svg class="i ${FILLED[n] ? 'f' : ''}" viewBox="0 0 24 24" aria-hidden="true">${ICON[n]}</svg>`;
function paintIcons(root = document) { $$('[data-ic]', root).forEach(e => { e.innerHTML = ic(e.dataset.ic); }); }

/* ================= nastavitve ================= */
const S = {
  rate: 24000, wake: true, ovMode: 'cut', sort: 'new',
  micId: '', micName: '', micNat: 0, micMode: 'auto', ns: true, agc: true, bg: true,
  recSrc: 'mic', promoOff: false, scrTipOff: false, iosTipOff: false, gkey: '', gmodel: '', gpref: '', aiSpeak: false, aiWeb: false, voice: 'auto', cvoice: 'Kore', vpitch: 1, vform: 0, vhz: 0, airole: 'teacher', narrAuto: true, narrAi: true, subjects: [], style: 'study'
};
try { Object.assign(S, JSON.parse(localStorage.getItem('snem_s') || '{}')); } catch (e) { }
const saveS = () => { try { localStorage.setItem('snem_s', JSON.stringify(S)); } catch (e) { } try { syTouch(); } catch (e) { } };

/* ================= PCM medpomnilnik (16-bit mono) ================= */
class Pcm {
  constructor(rate, init) {
    this.rate = rate;
    this.win = Math.round(rate * 0.04);          // 40 ms okno za valovanje
    this.ps = this.win / rate;
    this.buf = init || new Int16Array(rate * 30);
    this.len = init ? init.length : 0;
    this.peaks = []; this.acc = 0; this.accN = 0;
    if (this.len) this.rebuild();
  }
  get dur() { return this.len / this.rate; }
  get nPeaks() { return this.peaks.length + (this.accN > 0 ? 1 : 0); }
  rebuild() {
    const b = this.buf, w = this.win, n = this.len, pk = [];
    let i = 0;
    for (; i + w <= n; i += w) { let m = 0; for (let k = i; k < i + w; k++) { const a = b[k] < 0 ? -b[k] : b[k]; if (a > m) m = a; } pk.push(m / 32768); }
    let m = 0; for (let k = i; k < n; k++) { const a = b[k] < 0 ? -b[k] : b[k]; if (a > m) m = a; }
    this.peaks = pk; this.acc = m; this.accN = n - i;
  }
  ensure(n) {
    if (n <= this.buf.length) return;
    let c = Math.max(this.buf.length * 2, 1024); while (c < n) c *= 2;
    const nb = new Int16Array(c); nb.set(this.buf.subarray(0, this.len)); this.buf = nb;
  }
  append(f) {
    this.ensure(this.len + f.length);
    const b = this.buf, w = this.win; let L = this.len, acc = this.acc, an = this.accN;
    for (let i = 0; i < f.length; i++) {
      let s = f[i]; s = s < -1 ? -1 : s > 1 ? 1 : s;
      const v = (s < 0 ? s * 32768 : s * 32767) | 0;
      b[L++] = v; const a = v < 0 ? -v : v; if (a > acc) acc = a;
      if (++an === w) { this.peaks.push(acc / 32768); acc = 0; an = 0; }
    }
    this.len = L; this.acc = acc; this.accN = an;
  }
  truncate(n) {
    n = clamp(Math.round(n), 0, this.len); this.len = n;
    const full = Math.floor(n / this.win);
    if (this.peaks.length > full) this.peaks.length = full;
    let m = 0; for (let k = full * this.win; k < n; k++) { const a = this.buf[k] < 0 ? -this.buf[k] : this.buf[k]; if (a > m) m = a; }
    this.acc = m; this.accN = n - full * this.win;
  }
  peak(i) { const p = this.peaks; return i < p.length ? p[i] : (i === p.length && this.accN > 0 ? this.acc / 32768 : 0); }
  clone() { return new Pcm(this.rate, this.buf.slice(0, this.len)); }
  samples() { return this.buf.subarray(0, this.len); }
}
const EMPTY = new Pcm(24000, new Int16Array(0));

function wavBlob(p) {
  const n = p.len, h = new DataView(new ArrayBuffer(44));
  const w = (o, s) => { for (let i = 0; i < s.length; i++) h.setUint8(o + i, s.charCodeAt(i)); };
  w(0, 'RIFF'); h.setUint32(4, 36 + n * 2, true); w(8, 'WAVE'); w(12, 'fmt '); h.setUint32(16, 16, true);
  h.setUint16(20, 1, true); h.setUint16(22, 1, true); h.setUint32(24, p.rate, true); h.setUint32(28, p.rate * 2, true);
  h.setUint16(32, 2, true); h.setUint16(34, 16, true); w(36, 'data'); h.setUint32(40, n * 2, true);
  return new Blob([h.buffer, p.samples()], { type: 'audio/wav' });
}

function findSilences(p) {
  const pk = p.peaks; if (pk.length < 25) return [];
  const sorted = Float32Array.from(pk).sort();
  const floor = sorted[Math.floor(sorted.length * 0.1)];
  const thr = Math.min(0.04, Math.max(0.012, floor * 2.5));
  const out = [], minL = 0.7 / p.ps, pad = 0.15; let s = -1;
  for (let i = 0; i <= pk.length; i++) {
    const q = i < pk.length && pk[i] < thr;
    if (q && s < 0) s = i;
    if (!q && s >= 0) { if (i - s >= minL) out.push([s * p.ps + pad, i * p.ps - pad]); s = -1; }
  }
  return out;
}

/* ================= risanje valovanja ================= */
function sizeCanvas(cv) {
  const d = window.devicePixelRatio || 1, w = cv.clientWidth, h = cv.clientHeight;
  if (!w || !h) return null;
  const W = Math.round(w * d), H = Math.round(h * d);
  if (cv.width !== W || cv.height !== H) { cv.width = W; cv.height = H; }
  const g = cv.getContext('2d'); g.setTransform(d, 0, 0, d, 0, 0);
  return { g, w, h };
}
const NICE = [0.5, 1, 2, 5, 10, 15, 30, 60, 120, 300, 600, 900, 1800, 3600, 7200];
const GREY = '#8e8e93', LIGHT = '#cfcfd4', RED = '#e0312d', ORANGE = '#e39a00';
const amp = m => Math.min(1, Math.pow(m, 0.55) * 1.15);

function drawWave(cv, o) {
  const z = sizeCanvas(cv); if (!z) return;
  const { g, w, h } = z; g.clearRect(0, 0, w, h);
  const p = o.pcm, t = o.t, pps = o.pps, cx = w / 2, ph = h - 24, mid = ph / 2;
  const t0 = t - cx / pps, t1 = t + cx / pps, X = s => cx + (s - t) * pps;
  // izbor
  if (o.sel && o.selPartial) {
    const xa = Math.max(0, X(o.sel[0])), xb = Math.min(w, X(o.sel[1]));
    if (xb > xa) { g.fillStyle = 'rgba(224,49,45,.12)'; g.fillRect(xa, 0, xb - xa, ph); }
  }
  if (o.loop && o.loop.a != null) {
    const b = o.loop.b != null ? o.loop.b : t, xa = Math.max(0, X(o.loop.a)), xb = Math.min(w, X(b));
    if (xb > xa) { g.fillStyle = 'rgba(224,49,45,.12)'; g.fillRect(xa, 0, xb - xa, ph); }
  }
  // mreža
  const gs = NICE.find(s => s * pps >= 14) || 7200, ls = NICE.find(s => s * pps >= 70) || 7200;
  g.lineWidth = 1; g.strokeStyle = '#e6e6ea'; g.beginPath();
  for (let s = Math.ceil(t0 / gs) * gs; s <= t1; s += gs) { if (s < 0) continue; const x = Math.round(X(s)) + .5; g.moveTo(x, 0); g.lineTo(x, ph); }
  g.stroke();
  g.fillStyle = GREY; g.font = '11px system-ui,sans-serif'; g.textAlign = 'center';
  for (let s = Math.ceil(t0 / ls) * ls; s <= t1; s += ls) { if (s < 0) continue; g.fillText(fmt(s, false), X(s), h - 7); }
  // stolpci
  const ps = p.ps, n = p.nPeaks, step = 2;
  for (let x = 0; x < w; x += step) {
    const ta = t + (x - cx) / pps, tb = ta + step / pps;
    if (tb < 0) continue; if (ta > p.dur + ps) break;
    const i0 = Math.max(0, Math.floor(ta / ps)), i1 = Math.min(n - 1, Math.floor(tb / ps));
    if (i1 < i0) continue;
    let m = 0; for (let i = i0; i <= i1; i++) { const v = p.peak(i); if (v > m) m = v; }
    const a = Math.max(1, amp(m) * ph * 0.46);
    g.fillStyle = (o.redFrom != null && ta >= o.redFrom) ? RED : (o.fadeFrom != null && ta >= o.fadeFrom) ? LIGHT : GREY;
    g.fillRect(x, mid - a, 1.4, a * 2);
  }
  // zaznamki
  if (o.bm) o.bm.forEach(b => {
    const x = X(b); if (x < -8 || x > w + 8) return;
    g.fillStyle = ORANGE; g.fillRect(x - .75, 0, 1.5, ph);
    g.beginPath(); g.moveTo(x, 0); g.lineTo(x + 11, 5); g.lineTo(x, 10); g.fill();
  });
  // A–B
  if (o.loop && o.loop.a != null) {
    g.fillStyle = RED; g.font = '600 11px system-ui,sans-serif'; g.textAlign = 'left';
    g.fillRect(X(o.loop.a) - 1, 0, 2, ph); g.fillText('A', X(o.loop.a) + 4, ph - 6);
    if (o.loop.b != null) { g.fillRect(X(o.loop.b) - 1, 0, 2, ph); g.fillText('B', X(o.loop.b) + 4, ph - 6); }
  }
  // ročaji izbora
  if (o.sel) o.sel.forEach((s, k) => {
    const x = X(s); if (x < -10 || x > w + 10) return;
    g.fillStyle = '#2b2b2e'; g.fillRect(x - 1.5, 0, 3, ph);
    g.beginPath();
    if (k === 0) { g.moveTo(x, ph - 22); g.lineTo(x + 9, ph - 22); g.lineTo(x + 9, ph); g.lineTo(x, ph); }
    else { g.moveTo(x, ph - 22); g.lineTo(x - 9, ph - 22); g.lineTo(x - 9, ph); g.lineTo(x, ph); }
    g.fill();
  });
  // kazalec
  g.strokeStyle = RED; g.lineWidth = 2; g.beginPath(); g.moveTo(cx, 6); g.lineTo(cx, ph); g.stroke();
  g.fillStyle = RED; g.beginPath(); g.moveTo(cx - 7, 0); g.lineTo(cx + 7, 0); g.lineTo(cx, 9); g.fill();
}

function drawMini(cv, o) {
  const z = sizeCanvas(cv); if (!z) return;
  const { g, w, h } = z; g.clearRect(0, 0, w, h);
  const p = o.pcm, dur = Math.max(p.dur, 0.001), mid = h / 2;
  if (o.sel && o.selPartial) {
    g.fillStyle = 'rgba(224,49,45,.14)'; g.fillRect(o.sel[0] / dur * w, 0, (o.sel[1] - o.sel[0]) / dur * w, h);
  }
  const n = p.nPeaks;
  for (let x = 0; x < w; x += 2) {
    const ta = x / w * dur, tb = (x + 2) / w * dur;
    const i0 = Math.floor(ta / p.ps), i1 = Math.min(n - 1, Math.floor(tb / p.ps));
    let m = 0; for (let i = i0; i <= i1; i++) { const v = p.peak(i); if (v > m) m = v; }
    const a = Math.max(1, amp(m) * h * 0.46);
    g.fillStyle = ta < o.pos ? RED : '#b9b9bf'; g.fillRect(x, mid - a, 1.4, a * 2);
  }
  if (o.bm) { g.fillStyle = ORANGE; o.bm.forEach(b => g.fillRect(b / dur * w - 1, 0, 2, 7)); }
  g.fillStyle = RED; g.fillRect(clamp(o.pos / dur * w, 1, w - 1) - 1, 0, 2, h);
}

/* ================= shramba (IndexedDB, ob težavah le v pomnilniku) ================= */
const DB = {
  idb: null, ok: false, mem: { meta: new Map(), pcm: new Map(), notes: new Map() },
  async open() {
    try {
      this.idb = await new Promise((res, rej) => {
        const r = indexedDB.open('snemalnik', 2);
        r.onupgradeneeded = () => {
          const d = r.result, has = n => d.objectStoreNames.contains(n);
          if (!has('meta')) d.createObjectStore('meta', { keyPath: 'id' });
          if (!has('pcm')) d.createObjectStore('pcm');
          if (!has('notes')) d.createObjectStore('notes', { keyPath: 'id' });
        };
        r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); r.onblocked = () => rej(new Error('blocked'));
      });
      this.ok = true;
      try { navigator.storage && navigator.storage.persist && navigator.storage.persist(); } catch (e) { }
    } catch (e) { this.ok = false; }
  },
  req(stores, mode, fn) {
    return new Promise((res, rej) => {
      const t = this.idb.transaction(stores, mode); let out;
      out = fn(t);
      t.oncomplete = () => res(out && out.result); t.onerror = () => rej(t.error); t.onabort = () => rej(t.error || new Error('abort'));
    });
  },
  async all() { return this.ok ? this.req('meta', 'readonly', t => t.objectStore('meta').getAll()) : [...this.mem.meta.values()]; },
  async meta(id) { return this.ok ? this.req('meta', 'readonly', t => t.objectStore('meta').get(id)) : this.mem.meta.get(id); },
  async pcm(id) { return this.ok ? this.req('pcm', 'readonly', t => t.objectStore('pcm').get(id)) : this.mem.pcm.get(id); },
  async put(meta, ab) {
    if (!this.ok) { this.mem.meta.set(meta.id, meta); if (ab) this.mem.pcm.set(meta.id, ab); return; }
    return this.req(ab ? ['meta', 'pcm'] : ['meta'], 'readwrite', t => { t.objectStore('meta').put(meta); if (ab) t.objectStore('pcm').put(ab, meta.id); });
  },
  async del(id) {
    if (!this.ok) { this.mem.meta.delete(id); this.mem.pcm.delete(id); return; }
    return this.req(['meta', 'pcm'], 'readwrite', t => { t.objectStore('meta').delete(id); t.objectStore('pcm').delete(id); });
  },
  async notes() { return this.ok ? this.req('notes', 'readonly', t => t.objectStore('notes').getAll()) : [...this.mem.notes.values()]; },
  async note(id) { return this.ok ? this.req('notes', 'readonly', t => t.objectStore('notes').get(id)) : this.mem.notes.get(id); },
  async putNote(n) { if (!this.ok) { this.mem.notes.set(n.id, n); return; } return this.req('notes', 'readwrite', t => { t.objectStore('notes').put(n); }); },
  async delNote(id) {
    if (!this.ok) { this.mem.notes.delete(id); [...this.mem.pcm.keys()].forEach(k => { if (typeof k === 'string' && (k === 'narr:' + id || k === 'narrm:' + id || k === 'narrpm:' + id || k.startsWith('narrp:' + id + ':'))) this.mem.pcm.delete(k); }); return; }
    return this.req(['notes', 'pcm'], 'readwrite', t => { const p = t.objectStore('pcm'); t.objectStore('notes').delete(id); p.delete('narr:' + id); p.delete('narrm:' + id); p.delete('narrpm:' + id); p.delete(IDBKeyRange.bound('narrp:' + id + ':', 'narrp:' + id + ':\uffff')); });
  },
  /* poljubni zapisi (zvočna verzija zapiskov): ključ 'narr:ID' (zvok) in 'narrm:ID' (podatki) */
  async kv(k) { return this.ok ? this.req('pcm', 'readonly', t => t.objectStore('pcm').get(k)) : this.mem.pcm.get(k); },
  async setKv(k, v) { if (!this.ok) { this.mem.pcm.set(k, v); return; } return this.req('pcm', 'readwrite', t => { t.objectStore('pcm').put(v, k); }); },
  async delKvPrefix(pre) { if (!this.ok) { [...this.mem.pcm.keys()].forEach(k => { if (typeof k === 'string' && k.startsWith(pre)) this.mem.pcm.delete(k); }); return; } return this.req('pcm', 'readwrite', t => { t.objectStore('pcm').delete(IDBKeyRange.bound(pre, pre + '\uffff')); }); },
  async delKv(k) { if (!this.ok) { this.mem.pcm.delete(k); return; } return this.req('pcm', 'readwrite', t => { t.objectStore('pcm').delete(k); }); }
};

/* ================= mikrofon ================= */
const WORKLET = `class C extends AudioWorkletProcessor{constructor(){super();this.b=new Float32Array(2048);this.n=0}process(i){const c=i[0]&&i[0][0];if(c){for(let k=0;k<c.length;k++){this.b[this.n++]=c[k];if(this.n===2048){this.port.postMessage(this.b);this.b=new Float32Array(2048);this.n=0}}}return true}}registerProcessor('snem-cap',C)`;
const sleep = ms => new Promise(r => setTimeout(r, ms));
function timedGum(c) {
  let late = false;
  const gum = navigator.mediaDevices.getUserMedia(c);
  gum.then(st => { if (late) st.getTracks().forEach(t => t.stop()); }, () => { });
  return Promise.race([gum, new Promise((_, rej) => setTimeout(() => { late = true; const er = new Error('timeout'); er.name = 'MicTimeout'; rej(er); }, 20000))]);
}
/* odpre mikrofon: izbrana naprava -> privzeta; ob zasedenosti večkrat poskusi znova */
async function getMic() {
  const base = { channelCount: 1, echoCancellation: true, noiseSuppression: S.ns !== false, autoGainControl: S.agc !== false };
  const tries = [];
  if (S.micId) tries.push({ ...base, deviceId: { exact: S.micId } });
  tries.push(base);
  tries.push({ channelCount: 1, echoCancellation: false, noiseSuppression: false, autoGainControl: false });   // rezerva: brez obdelave zvoka
  let last;
  for (const a of tries) {
    for (let k = 0; k < 4; k++) {
      try { return await timedGum({ audio: a }); }
      catch (e) {
        last = e;
        if (e.name === 'NotReadableError' || e.name === 'AbortError') { if (k < 1) { await sleep(600); continue; } break; }
        if (e.name === 'OverconstrainedError' || e.name === 'NotFoundError') break;
        throw e;
      }
    }
  }
  throw last;
}
const IOS = !window.Android && (/iPhone|iPad|iPod/i.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1));   // tudi iPad (predstavlja se kot Mac)
const STANDALONE = navigator.standalone === true || (window.matchMedia && matchMedia('(display-mode: standalone)').matches);
const DESK = !window.Android && !IOS && !/Android/i.test(navigator.userAgent);
try { if (navigator.audioSession) navigator.audioSession.type = 'playback'; } catch (e) { }   // iOS: zvok se predvaja tudi, ko je stikalo za tiho vklopljeno
const NAT = () => !!(window.Android && Android.micStart);
const NATSCREEN = () => !!(window.Android && Android.screenStart && Android.screenOpen);
const SCREEN_OK = () => NATSCREEN() || !!(navigator.mediaDevices && navigator.mediaDevices.getDisplayMedia && !(window.Android));
function b64ToF32(b64) {
  const bin = atob(b64), n = bin.length >> 1, f = new Float32Array(n);
  for (let i = 0; i < n; i++) { let v = bin.charCodeAt(2 * i) | (bin.charCodeAt(2 * i + 1) << 8); if (v & 0x8000) v -= 0x10000; f[i] = v / 32768; }
  return f;
}
const Cap = {
  ctx: null, stream: null, node: null, src: null, sink: null, want: 0, rate: 0, _live: false, on: null, onmute: null, onsilent: null,
  zr: 0, dev: '', mode: '', nOpen: false, np: false, nrate: 0, nst: null,
  get live() { return this._live; },
  set live(v) { this._live = !!v; if (this.mode === 'native' && this.nOpen) this._natLive(!!v); },
  _devKey() { return this.mode === 'native' ? 'n' + (S.micNat || 0) : S.micId; },
  isLive() {
    if (this.mode === 'native') return this.nOpen;
    return !!(this.ctx && this.ctx.state !== 'closed' && this.stream && this.stream.getAudioTracks().some(t => t.readyState === 'live'));
  },
  _order() {
    const nat = NAT(), m = S.micMode || 'auto';
    if (!nat) return ['browser'];
    return m === 'browser' ? ['browser', 'native'] : ['native', 'browser'];
  },
  /* kind: 'mic' (mikrofon), 'screen' (zvok zaslona) ali 'both' (zvok zaslona + mikrofon) */
  async open(rate, kind = 'mic') {
    const want = this.mode === 'native' ? 'n' + (S.micNat || 0) : S.micId;
    if (this.isLive() && this.want === rate && this.dev === want && this.kind === kind) { if (this.ctx && this.ctx.state === 'suspended') await this.ctx.resume(); return; }
    this.close();
    if (kind !== 'mic') {
      if (NATSCREEN()) await this._openScreenNative(rate, kind === 'both'); else await this._openScreenBrowser(rate, kind === 'both');
      this.kind = kind; return;
    }
    this.kind = 'mic';
    const errs = [], errsList = []; let first = null;
    for (const m of this._order()) {
      try { if (m === 'native') await this._openNative(rate); else await this._openBrowser(rate); return; }
      catch (e) { errs.push((m === 'native' ? 'Android' : 'Brskalnik') + ': ' + (e.name || '') + (e.message ? ' ' + e.message : '')); errsList.push(e); if (!first) first = e; this.close(); }
    }
    const perm = errsList.find(e => e.name === 'NotAllowedError' || e.name === 'SecurityError');
    const pe = perm || first; pe.details = errs.join(' | '); throw pe;
  },
  /* --- izvorno snemanje (AudioRecord) --- */
  async _openNative(rate) {
    const mm = /^n(\d+)$/.exec(S.micMode || ''), src = mm ? +mm[1] : 0, fl = (S.ns !== false ? 1 : 0) | (S.agc !== false ? 2 : 0);
    let r; try { r = String(Android.micStart(rate, src, S.micNat || 0, fl)); } catch (e) { r = 'err:' + e.message; }
    if (r.slice(0, 2) !== 'ok') { const er = new Error(r.replace(/^err:/, '')); er.name = 'NativeMicError'; throw er; }
    const p = r.split(':');
    window.onNativePcm = b64 => this._nat(b64);
    window.onNativeMicLost = () => { if (this.nOpen) { this.nOpen = false; try { this.onmute && this.onmute(); } catch (e) { } } };
    Object.assign(this, { mode: 'native', want: rate, rate, nrate: +p[1] || rate, nOpen: true, np: false, _live: false, nst: { pos: 0 }, dev: 'n' + (S.micNat || 0) });
  },
  _nat(b64) {
    if (!this._live || !this.on || this.mode !== 'native') return;
    let f = b64ToF32(b64);
    if (this.nrate !== this.rate) {
      const ratio = this.nrate / this.rate, st = this.nst, n = f.length, len = Math.max(0, Math.ceil((n - st.pos) / ratio)), out = new Float32Array(len);
      let pos = st.pos;
      for (let k = 0; k < len; k++, pos += ratio) { const i = pos | 0, fr = pos - i; out[k] = i + 1 < n ? f[i] * (1 - fr) + f[i + 1] * fr : f[Math.min(i, n - 1)]; }
      st.pos = pos - n; f = out;
    }
    this._f(f);
  },
  _natLive(v) {
    if (!v && !this.np) { try { Android.micPause(); } catch (e) { } this.np = true; }
    else if (v && this.np) {
      let r = 'err'; try { r = String(Android.micResume()); } catch (e) { }
      this.np = false; if (r.slice(0, 2) !== 'ok') setTimeout(() => { try { this.onmute && this.onmute(); } catch (e) { } }, 0);
    }
  },
  /* --- snemanje prek brskalnika --- */
  async _openBrowser(rate, streams) {
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) { const e = new Error('no mic api'); e.name = 'NoMediaDevices'; throw e; }
    const stream = streams ? streams[0] : await getMic();
    await this._wire(stream, streams ? streams.slice(1) : [], rate, !!streams);
  },
  async _wire(stream, extra, rate, mix) {
    const AC = window.AudioContext || window.webkitAudioContext;
    let ctx; try { ctx = new AC({ sampleRate: rate }); } catch (e) { ctx = new AC(); }
    try { await ctx.resume(); } catch (e) { }
    const sink = ctx.createGain(); sink.gain.value = 0; sink.connect(ctx.destination);
    let src, node = null;
    if (mix) {   // zvok zaslona + mikrofon: vse seštejemo v en mono kanal
      src = ctx.createGain(); src.channelCount = 1; src.channelCountMode = 'explicit'; src.channelInterpretation = 'speakers';
      [stream, ...extra].forEach(st => ctx.createMediaStreamSource(st).connect(src));
    } else src = ctx.createMediaStreamSource(stream);
    if (ctx.audioWorklet && window.AudioWorkletNode) {
      try {
        const url = URL.createObjectURL(new Blob([WORKLET], { type: 'application/javascript' }));
        await ctx.audioWorklet.addModule(url); URL.revokeObjectURL(url);
        node = new AudioWorkletNode(ctx, 'snem-cap'); node.port.onmessage = e => this._f(e.data);
      } catch (e) { node = null; }
    }
    if (!node) { node = ctx.createScriptProcessor(4096, 1, 1); node.onaudioprocess = e => this._f(e.inputBuffer.getChannelData(0)); }
    src.connect(node); node.connect(sink);
    [stream, ...extra].forEach(st => st.getAudioTracks().forEach(t => { t.onmute = () => this.onmute && this.onmute(); t.onended = () => this.onmute && this.onmute(); }));
    Object.assign(this, { mode: 'browser', ctx, stream, extra, node, src, sink, want: rate, rate: ctx.sampleRate, _live: false, dev: S.micId });
  },
  /* --- zvok zaslona (računalnik: Chrome prosi za izbiro zaslona/zavihka in »Deli zvok«) --- */
  async _openScreenBrowser(rate, withMic) {
    if (!navigator.mediaDevices || !navigator.mediaDevices.getDisplayMedia) { const e = new Error('Ta brskalnik ne omogoča snemanja zvoka zaslona.'); e.name = 'ScreenUnsupported'; throw e; }
    let ds;
    try { ds = await navigator.mediaDevices.getDisplayMedia({ video: true, audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false }, systemAudio: 'include' }); }
    catch (e) { if (e && (e.name === 'NotAllowedError' || e.name === 'AbortError')) e.name = 'ScreenCancel'; throw e; }
    if (!ds.getAudioTracks().length) { ds.getTracks().forEach(t => t.stop()); const e = new Error('Pri deljenju zaslona ni bil označen zvok.'); e.name = 'ScreenNoAudio'; throw e; }
    ds.getVideoTracks().forEach(t => { try { t.stop(); ds.removeTrack(t); } catch (e) { } });
    let mic = null;
    if (withMic) { try { mic = await getMic(); } catch (e) { ds.getTracks().forEach(t => t.stop()); throw e; } }
    await this._wire(ds, mic ? [mic] : [], rate, true);
    this.zlimit = 10;
  },
  /* --- zvok zaslona (Android: AudioPlaybackCapture prek MediaProjection) --- */
  async _openScreenNative(rate, withMic) {
    const prep = await new Promise(res => {
      const to = setTimeout(() => res('err:Časovna omejitev: potrdilo za zajem zvoka ni prišlo.'), 90000);
      window.onScreenPrep = st => { clearTimeout(to); res(String(st)); };
      try { Android.screenStart(withMic ? 1 : 0); } catch (e) { clearTimeout(to); res('err:' + e.message); }
    });
    window.onScreenPrep = null;
    if (prep.slice(0, 2) !== 'ok') { const e = new Error(prep.replace(/^err:/, '')); e.name = /preklic|cancel/i.test(prep) ? 'ScreenCancel' : 'NativeMicError'; e.screen = true; e.details = e.message; try { Android.micStop(); } catch (x) { } throw e; }
    const fl = (S.ns !== false ? 1 : 0) | (S.agc !== false ? 2 : 0);
    let r; try { r = String(Android.screenOpen(rate, withMic ? 1 : 0, fl)); } catch (e) { r = 'err:' + e.message; }
    if (r.slice(0, 2) !== 'ok') { const e = new Error(r.replace(/^err:/, '')); e.name = 'NativeMicError'; e.screen = true; e.details = e.message; try { Android.micStop(); } catch (x) { } throw e; }
    const p = r.split(':');
    window.onNativePcm = b64 => this._nat(b64);
    window.onNativeMicLost = () => { if (this.nOpen) { this.nOpen = false; try { this.onmute && this.onmute(); } catch (e) { } } };
    Object.assign(this, { mode: 'native', want: rate, rate, nrate: +p[1] || rate, nOpen: true, np: false, _live: false, nst: { pos: 0 }, dev: 'n-screen', zlimit: 10 });
  },
  /* sprejem zvoka; če je mikrofon 3 s povsem tih (npr. ga uporablja druga aplikacija), opozori */
  _f(f) {
    if (!this._live || !this.on) return;
    if (this.onsilent) {
      let m = 0; for (let i = 0; i < f.length; i += 4) { const a = f[i] < 0 ? -f[i] : f[i]; if (a > m) m = a; }
      if (m === 0) { this.zr += f.length; if (this.zr > this.rate * (this.zlimit || 3)) { this.zr = -1e12; try { this.onsilent(); } catch (e) { } } }
      else if (this.zr >= 0) this.zr = 0;
    }
    this.on(f);
  },
  watch(fn) { this.zr = 0; this.onsilent = fn; },
  close() {
    this._live = false; this.on = null; this.onsilent = null;
    if (this.mode === 'native') { try { Android.micStop(); } catch (e) { } window.onNativePcm = null; }
    this.nOpen = false; this.np = false; this.mode = '';
    try { this.node && this.node.disconnect(); } catch (e) { }
    try { this.stream && this.stream.getTracks().forEach(t => { t.onmute = t.onended = null; t.stop(); }); } catch (e) { }
    try { (this.extra || []).forEach(st => st.getTracks().forEach(t => { t.onmute = t.onended = null; t.stop(); })); } catch (e) { }
    this.extra = null; this.kind = 'mic'; this.zlimit = 0;
    try { this.ctx && this.ctx.state !== 'closed' && this.ctx.close(); } catch (e) { }
    this.ctx = this.stream = this.node = this.src = this.sink = null;
  }
};

let wakeLock = null;
/* zaslon prižgan (npr. med AI obdelavo) */
const KEEP = new Set();   // več razlogov hkrati (snemanje, AI delo, kamera): zaslon ostane prižgan, dokler je kateri aktiven
function keepOn(on, src = 'job') {
  if (on) KEEP.add(src); else KEEP.delete(src);
  try { if (window.Android && Android.keepAwake) Android.keepAwake(KEEP.size > 0); } catch (e) { }
}
const WK = { narr: false, jobs: 0, on: false };   // storitev v ospredju: zvočna verzija in AI delo
function workSync(txt) {
  try {
    if (!window.Android) return; const want = WK.narr || WK.jobs > 0;
    if (want && Android.workOn) { Android.workOn(txt || 'Delam v ozadju …'); WK.on = true; }
    else if (!want && WK.on && Android.workOff) { Android.workOff(); WK.on = false; }
  } catch (e) { }
}
/* med snemanjem: zaslon + storitev v ospredju, da snemanje teče tudi ob ugasnjenem zaslonu */
async function wake(on) {
  try { if (window.Android && Android.recService) Android.recService(!!(on && S.bg !== false)); } catch (e) { }
  keepOn(!!(on && S.wake), 'rec');
  try {
    if (on && S.wake && navigator.wakeLock) { if (!wakeLock) { wakeLock = await navigator.wakeLock.request('screen'); wakeLock.addEventListener('release', () => { wakeLock = null; }); } }
    else if (wakeLock) { await wakeLock.release(); wakeLock = null; }
  } catch (e) { }
}

/* ================= pojavna okna ================= */
let toastT = 0;
function toast(msg, ms = 2400) { const t = $('#toast'); t.textContent = msg; t.classList.add('on'); clearTimeout(toastT); toastT = setTimeout(() => t.classList.remove('on'), ms); }
let dlgModal = false, dlgCancel = null;
function closeDlg() { $('#ov').hidden = true; dlgModal = false; dlgCancel = null; try { jobBar(); } catch (e) { } }
function dlg(title, body, btns, opt = {}) {
  const ov = $('#ov'), d = $('#dlg'); d.innerHTML = '';
  const h = document.createElement('h2'); h.textContent = title; d.append(h);
  const b = document.createElement('div'); if (typeof body === 'string') b.innerHTML = body; else if (body) b.append(body); d.append(b);
  const bar = document.createElement('div'); bar.className = 'dbtns';
  (btns || []).forEach(x => {
    const e = document.createElement('button'); e.textContent = x.t; e.className = 'tbtn ' + (x.cls || '');
    e.onclick = () => { closeDlg(); x.fn && x.fn(); }; bar.append(e);
  });
  d.append(bar); ov.hidden = false; dlgModal = !!opt.modal; dlgCancel = opt.onCancel || null;
  ov.onclick = ev => { if (ev.target === ov && !opt.modal) { closeDlg(); opt.onCancel && opt.onCancel(); } };
  try { jobBar(); } catch (e) { }
  return b;
}
const confirmD = (title, msg, ok = 'V redu') => new Promise(res => dlg(title, '<p>' + esc(msg) + '</p>', [{ t: 'Prekliči', fn: () => res(false) }, { t: ok, fn: () => res(true) }], { onCancel: () => res(false) }));
const promptD = (title, val, ok = 'Shrani') => new Promise(res => {
  const inp = document.createElement('input'); inp.className = 'txt'; inp.value = val; inp.maxLength = 80;
  dlg(title, inp, [{ t: 'Prekliči', fn: () => res(null) }, { t: ok, fn: () => res(inp.value.trim() || val) }], { onCancel: () => res(null) });
  setTimeout(() => { inp.focus(); inp.select(); }, 60);
});
let lastBtn = null;
document.addEventListener('click', e => { lastBtn = e.target && e.target.closest ? e.target.closest('button') : null; }, true);
function placeMenu(a) {
  const m = $('#menu'); m.style.top = m.style.left = m.style.right = '';
  if (!a || !document.body.contains(a)) return;
  const r = a.getBoundingClientRect(), vw = window.innerWidth, vh = window.innerHeight, mw = m.offsetWidth, mh = m.offsetHeight;
  let left = clamp(r.right - mw, 8, Math.max(8, vw - mw - 8)), top;
  if (r.top > vh * 0.55 && r.top - mh - 8 > 8) { top = r.top - mh - 8; left = clamp(r.left + r.width / 2 - mw / 2, 8, Math.max(8, vw - mw - 8)); }
  else top = clamp(r.bottom + 4, 8, Math.max(8, vh - mh - 8));
  m.style.top = top + 'px'; m.style.left = left + 'px'; m.style.right = 'auto';
}
function menu(items) {
  const m = $('#menu'); m.innerHTML = '';
  const a = lastBtn;
  items.forEach(it => { const b = document.createElement('button'); b.textContent = it.t; if (it.cls) b.className = it.cls; b.onclick = () => { hideMenu(); it.fn(); }; m.append(b); });
  m.hidden = false; $('#menuov').hidden = false; placeMenu(a);
}
function hideMenu() { $('#menu').hidden = true; $('#menuov').hidden = true; }
$('#menuov').onclick = hideMenu;
function micError(e) {
  if (e && e.name === 'ScreenCancel') { toast('Snemanje zvoka zaslona je preklicano.', 3500); return; }
  const n = e && e.name, where = location.protocol + (window.isSecureContext ? '' : ' (ni varen stik)');
  let msg;
  if (n === 'NotAllowedError' || n === 'SecurityError') msg = 'Mikrofon ni dovoljen. Dovoli ga v nastavitvah telefona (Aplikacije → SnemalniZapiski → Dovoljenja → Mikrofon) in poskusi znova.';
  else if (n === 'NoMediaDevices') msg = 'Ta način odpiranja ne omogoča mikrofona. Namesti aplikacijo ali jo odpri neposredno v Chromu.';
  else if (n === 'MicTimeout') msg = 'Mikrofon se ni odzval. Preveri, ali se je pojavilo vprašanje za dovoljenje, in poskusi znova.';
  else if (n === 'ScreenNoAudio') msg = 'Pri deljenju zaslona ni bil označen zvok. Poskusi znova: izberi zaslon ali zavihek in vklopi »Deli zvok« (pri zavihku »Deli zvok zavihka«).';
  else if (n === 'ScreenUnsupported') msg = 'Ta brskalnik ne omogoča snemanja zvoka zaslona. Uporabi Chrome ali Edge na računalniku.';
  else if (e && e.screen && n === 'NativeMicError') msg = 'Zvoka zaslona ni mogoče posneti. Poskusi znova in v oknu Androida potrdi »Začni zdaj«. Nekatere aplikacije (npr. s prepovedjo snemanja) svojega zvoka ne dovolijo.';
  else if (n === 'NotFoundError') msg = 'Naprava ne najde mikrofona.';
  else if (n === 'NativeMicError' && /dovoljenja/.test((e && e.message) || '')) msg = 'Aplikacija nima dovoljenja za mikrofon. Dovoli ga v nastavitvah telefona (Aplikacije → SnemalniZapiski → Dovoljenja → Mikrofon).';
  else if (n === 'NotReadableError' || n === 'AbortError' || n === 'NativeMicError') msg = 'Mikrofona ni mogoče odpreti. Običajno ga uporablja druga aplikacija (klic, glasovni pomočnik, snemalnik zaslona). Tapni »Test mikrofona«, da vidiš, kaj točno ne dela.';
  else if (n === 'OverconstrainedError') msg = 'Izbranega mikrofona ni več. V nastavitvah izberi »Samodejno«.';
  else msg = (e && e.message) || String(e);
  const det = (e && e.details) || ((n || 'napaka') + ' · ' + where);
  dlg('Snemanje ni uspelo', '<p>' + esc(msg) + '</p><p class="hint" style="text-align:left;padding:0">Podrobnosti: ' + esc(det) + '</p>', [{ t: 'V redu' }, ...(e && (e.screen || /^Screen/.test(n || '')) ? [] : [{ t: 'Test mikrofona', fn: () => micTest() }])]);
}

/* ================= branje na glas: izvorni Android TextToSpeech, sicer brskalnik ================= */
const TTS = { tok: 0, cb: null, ev: null, hinted: false };
const ttsDevAvail = () => !!(window.Android && Android.ttsSpeak) || ('speechSynthesis' in window);
const ttsAvail = () => ttsDevAvail() || (typeof pvCan === 'function' && pvCan()) || (typeof cvCan === 'function' && cvCan());
window.onNativeTts = (id, st) => { if (TTS.ev) TTS.ev(String(id), String(st)); };
/* ---- jeziki zapiskov in branja: slovenščina, italijanščina, angleščina ---- */
const LANGS = {
  sl: { name: 'Slovenščina', tag: 'sl-SI', adj: 'slovenski', sl: 'slovenščina', loc: 'slovenščini' },
  it: { name: 'Italiano', tag: 'it-IT', adj: 'italijanski', sl: 'italijanščina', loc: 'italijanščini', voice: 'Paola' },
  en: { name: 'English', tag: 'en-US', adj: 'angleški', sl: 'angleščina', loc: 'angleščini', voice: 'Amy' }
};
const langOk = l => l === 'it' || l === 'en' || l === 'sl';
const TTS_CONJ = { sl: 'in|ter|ali|ki|ker|ko|da|ampak|vendar|kjer|kadar|čeprav|saj', it: 'e|ed|ma|che|perché|quando|mentre|oppure|però|dove|anche|poiché|sebbene', en: 'and|but|or|which|that|because|when|while|although|where|so' };
/* jezik besedila po pogostih besedah in črkah (zaznava je dovolj zanesljiva za zapiske in odgovore; pri kratkem besedilu velja rezerva) */
const LG_W = {
  sl: 'je se da ki so ter tudi lahko ali kot bo pa pri ne od ker kaj ima imajo mora več samo lahko to ta ni bi bil bila bilo med nato zato kako',
  it: 'il di che è della delle del non sono per con una gli nel nella come più anche dei alla degli lo sul sulla ha hanno questo questa essere può molto quando loro dal dalla ma ci si',
  en: 'the and of is are that with for this was which from have not be as by it an or at has had were can will their they its than more also into these such when'
};
const LG_S = {}; Object.keys(LG_W).forEach(k => { LG_S[k] = new Set(LG_W[k].split(' ')); });
function detectLang(text, fb) {
  const t = String(text || '').slice(0, 4000).toLowerCase(), words = t.match(/[\p{L}']+/gu) || [], sc = { sl: 0, it: 0, en: 0 };
  for (const w of words) { for (const k in sc) if (LG_S[k].has(w)) sc[k]++; }
  sc.sl += 2 * (t.match(/[čšž]/g) || []).length; sc.it += (t.match(/[àèéìòù]/g) || []).length;
  const o = Object.entries(sc).sort((a, b) => b[1] - a[1]);
  if (o[0][1] < 3 || o[0][1] < o[1][1] * 1.3) return langOk(fb) ? fb : 'sl';
  return o[0][0];
}
/* jezik zapiska: izbran ob nastanku, sicer zaznan iz vsebine */
const noteLang = n => (n && langOk(n.lang)) ? n.lang : detectLang(n && (n.md || n.transcript), 'sl');

/* besedilo razdelimo na stavke; dolge režemo ob vejicah in veznikih (ne sredi misli). p = premor za kosom v sekundah (naslov in odstavek imata daljšega) */
function ttsPieces(text, max = 200, lang) {
  const out = []; let cur = '';
  const conj = new RegExp('\\s(?=(?:' + (TTS_CONJ[lang] || TTS_CONJ.sl) + ')\\s)', 'gi');
  const emit = (t, p) => { t = t.trim(); if (t) out.push({ t, p }); };
  const split = p => {
    while (p.length > max) {
      const lo = Math.floor(max * 0.4); let k = -1;
      for (let i = max; i >= lo; i--) { if (/[,;:–—]/.test(p[i - 1]) && p[i] === ' ') { k = i; break; } }
      if (k < 0) { const re = new RegExp(conj.source, 'gi'), seg = p.slice(0, max + 1); let m; while ((m = re.exec(seg))) if (m.index >= lo) k = m.index; }
      if (k < 0) { k = p.lastIndexOf(' ', max); if (k < max * 0.5) k = max; }
      emit(p.slice(0, k), 0.08); p = p.slice(k).trim();
    }
    return p;
  };
  const flush = p => { if (cur) { emit(cur, p); cur = ''; } };
  String(text || '').split(/\n+/).forEach(line => {
    (line.match(/[^.!?…:;]+[.!?…:;]*\s*/g) || [line]).forEach(s => {
      s = s.trim(); if (!s) return; s = split(s);
      if (cur && (cur + ' ' + s).length > max) flush(0.18);
      cur = cur ? cur + ' ' + s : s;
    });
    flush(line.length < 70 && !/[.!?…:;]\s*$/.test(line.trim()) ? 0.7 : 0.5);
  });
  return out.filter(x => /[\p{L}\p{N}]/u.test(x.t));
}
const ttsChunks = (text, max = 200, lang) => ttsPieces(text, max, lang).map(x => x.t);

/* ---- priprava besedila za branje: okrajšave, enote, številke, znaki in zgradba naj glas prebere razumljivo ---- */
const TTS_AB = [[/npr\.?/gi, 'na primer'], [/itd\./gi, 'in tako naprej'], [/ipd\./gi, 'in podobno'], [/idr\./gi, 'in drugi'], [/mdr\./gi, 'med drugim'], [/tj\./gi, 'to je'], [/t\.\s?j\./gi, 'to je'], [/t\.\s?i\./gi, 'tako imenovani'], [/oz\./gi, 'oziroma'], [/cca\.?|ca\./gi, 'približno'], [/pribl\./gi, 'približno'], [/dr\./gi, 'doktor'], [/prof\./gi, 'profesor'], [/mag\./gi, 'magister'], [/inž\./gi, 'inženir'], [/št\./gi, 'številka'], [/str\./gi, 'stran'], [/sl\./gi, 'slika'], [/tab\./gi, 'tabela'], [/gl\./gi, 'glej'], [/op\./gi, 'opomba'], [/tč\./gi, 'točka'], [/čl\./gi, 'člen'], [/odst\./gi, 'odstavek'], [/ang\./gi, 'angleško'], [/lat\./gi, 'latinsko'], [/nem\./gi, 'nemško'], [/sv\./gi, 'sveti'], [/m\.\s?in\./gi, 'med drugim'], [/vs\./gi, 'proti'], [/pr\.\s?n\.\s?št\./gi, 'pred našim štetjem'], [/n\.\s?št\./gi, 'našega štetja']];
const TTS_UN = {
  km: ['kilometer', 'kilometra', 'kilometre', 'kilometrov', 'kilometra'], m: ['meter', 'metra', 'metre', 'metrov', 'metra'], cm: ['centimeter', 'centimetra', 'centimetre', 'centimetrov', 'centimetra'], mm: ['milimeter', 'milimetra', 'milimetre', 'milimetrov', 'milimetra'],
  kg: ['kilogram', 'kilograma', 'kilograme', 'kilogramov', 'kilograma'], g: ['gram', 'grama', 'grame', 'gramov', 'grama'], mg: ['miligram', 'miligrama', 'miligrame', 'miligramov', 'miligrama'],
  l: ['liter', 'litra', 'litre', 'litrov', 'litra'], ml: ['mililiter', 'mililitra', 'mililitre', 'mililitrov', 'mililitra'], dl: ['deciliter', 'decilitra', 'decilitre', 'decilitrov', 'decilitra'],
  min: ['minuta', 'minuti', 'minute', 'minut', 'minute'], h: ['ura', 'uri', 'ure', 'ur', 'ure'], sek: ['sekunda', 'sekundi', 'sekunde', 'sekund', 'sekunde']
};
const ttsForm = (f, num) => { if (/[.,]/.test(num)) return f[4]; const n = parseInt(num, 10) % 100; return n === 1 ? f[0] : n === 2 ? f[1] : n === 3 || n === 4 ? f[2] : f[3]; };
const TTS_MON = ['januarja', 'februarja', 'marca', 'aprila', 'maja', 'junija', 'julija', 'avgusta', 'septembra', 'oktobra', 'novembra', 'decembra'];
const TTS_DAY = ['', 'prvega', 'drugega', 'tretjega', 'četrtega', 'petega', 'šestega', 'sedmega', 'osmega', 'devetega', 'desetega', 'enajstega', 'dvanajstega', 'trinajstega', 'štirinajstega', 'petnajstega', 'šestnajstega', 'sedemnajstega', 'osemnajstega', 'devetnajstega', 'dvajsetega', 'enaindvajsetega', 'dvaindvajsetega', 'triindvajsetega', 'štiriindvajsetega', 'petindvajsetega', 'šestindvajsetega', 'sedemindvajsetega', 'osemindvajsetega', 'devetindvajsetega', 'tridesetega', 'enaintridesetega'];
const TTS_ACR = { DNK: 'de en ka', RNK: 'er en ka', DNA: 'de en a', RNA: 'er en a', ATP: 'a te pe', EU: 'e u', ZDA: 'zet de a', USB: 'u es be', CPU: 'ce pe u', AI: 'a i', UI: 'u i', IT: 'i te', OZN: 'o zet en', WHO: 've ha o', SMS: 'es em es', pH: 'pe ha', CO2: 'ce o dva', H2O: 'ha dva o', O2: 'o dva', N2: 'en dva' };
const TTS_LET = { B: 'be', C: 'ce', Č: 'če', D: 'de', F: 'ef', G: 'ge', H: 'ha', J: 'je', K: 'ka', L: 'el', M: 'em', N: 'en', P: 'pe', R: 'er', S: 'es', Š: 'eš', T: 'te', V: 've', X: 'iks', Z: 'zet', Ž: 'že' };
const TTS_GR = { α: 'alfa', β: 'beta', γ: 'gama', δ: 'delta', Δ: 'delta', θ: 'teta', λ: 'lambda', μ: 'mi', π: 'pi', σ: 'sigma', Σ: 'vsota', φ: 'fi', ω: 'omega', Ω: 'omega' };
const TTS_SUP = { '⁰': '0', '¹': '1', '⁴': '4', '⁵': '5', '⁶': '6', '⁷': '7', '⁸': '8', '⁹': '9' };
function ttsPrep(t, lang) {
  if (lang === 'it' || lang === 'en') return ttsPrepX(t, lang);
  t = String(t || '').replace(/\r/g, '');
  t = t.replace(/\s?(?:→|⇒|➜|➔|➡|->)\s?/g, ', ').replace(/[\u{1F000}-\u{1FAFF}\u{2600}-\u{27BF}\u{FE0F}\u{200D}\u{2B50}]/gu, '');   // puščice, emotikoni
  t = t.replace(/(^|\s)V:\s/g, '$1Vprašanje: ').replace(/(^|\s)O:\s/g, '$1Odgovor: ');
  TTS_AB.forEach(([re, to]) => { t = t.replace(new RegExp('(^|[\\s(\\[,;:])(?:' + re.source + ')(?=$|[\\s),;:.!?])', re.flags.replace('g', '') + 'g'), (m, p1) => p1 + to); });
  t = t.replace(/\[\d+(?:[,–-]\s?\d+)*\]/g, '').replace(/\S+@\S+\.\S+/g, '');
  t = t.replace(/[₀-₉]/g, c => String(c.charCodeAt(0) - 0x2080));   // CO₂ → CO2
  /* enote */
  t = t.replace(/(\d+(?:[.,]\d+)?)\s?km\/h\b/g, (m, n) => n + ' ' + ttsForm(TTS_UN.km, n) + ' na uro').replace(/(\d+(?:[.,]\d+)?)\s?m\/s\b/g, (m, n) => n + ' ' + ttsForm(TTS_UN.m, n) + ' na sekundo').replace(/\bkm\/h\b/g, 'kilometrov na uro');
  t = t.replace(/(\d+(?:[.,]\d+)?)\s?(km|m|cm|mm)²/g, (m, n, u) => n + ' kvadratnih ' + TTS_UN[u][3]).replace(/(\d+(?:[.,]\d+)?)\s?(km|m|cm|mm)³/g, (m, n, u) => n + ' kubičnih ' + TTS_UN[u][3]);
  t = t.replace(/([\p{L}\d])²/gu, '$1 na kvadrat').replace(/([\p{L}\d])³/gu, '$1 na tretjo').replace(/([\p{L}\d])([⁰¹⁴-⁹])/gu, (m, a, d) => a + ' na ' + TTS_SUP[d]);
  t = t.replace(/(\d+(?:[.,]\d+)?)\s?(km|cm|mm|kg|mg|ml|dl|min|sek|m|g|l|h)(?![\p{L}\p{N}²³\/])/gu, (m, n, u) => n + ' ' + ttsForm(TTS_UN[u], n));
  t = t.replace(/(\d+(?:[.,]\d+)?)\s?%/g, (m, a) => a + ' ' + (/[.,]/.test(a) ? 'odstotka' : a === '1' ? 'odstotek' : a === '2' ? 'odstotka' : a === '3' || a === '4' ? 'odstotki' : 'odstotkov')).replace(/(\d)\s?‰/g, '$1 promilov');
  t = t.replace(/(\d+(?:[.,]\d+)?)\s?°\s?C\b/g, (m, n) => n + ' ' + (/[.,]/.test(n) ? 'stopinje' : ({ 1: 'stopinja', 2: 'stopinji', 3: 'stopinje', 4: 'stopinje' }[parseInt(n, 10) % 100] || 'stopinj')) + ' Celzija').replace(/°\s?C\b/g, 'stopinj Celzija').replace(/(\d)\s?°\s?F\b/g, '$1 stopinj Fahrenheita').replace(/(\d)\s?°/g, '$1 stopinj');
  t = t.replace(/(\d+(?:[.,]\d+)?)\s?(?:€|EUR\b)/g, (m, n) => n + ' ' + (/[.,]/.test(n) ? 'evra' : ({ 1: 'evro', 2: 'evra', 3: 'evre', 4: 'evre' }[parseInt(n, 10) % 100] || 'evrov'))).replace(/\$\s?(\d+(?:[.,]\d+)?)/g, '$1 dolarjev').replace(/(\d)\s?\$/g, '$1 dolarjev');
  /* datumi, ure, razponi */
  t = t.replace(/(^|[^\d])(\d{1,2})\.\s?(\d{1,2})\.\s?(\d{4})(?!\d)/g, (m, p, d, mo, y) => (+d >= 1 && +d <= 31 && +mo >= 1 && +mo <= 12) ? p + TTS_DAY[+d] + ' ' + TTS_MON[+mo - 1] + ' ' + y : m);
  t = t.replace(/(^|[^\d:])([01]?\d|2[0-3]):00(?![\d:])/g, '$1$2 ur').replace(/(^|[^\d:])([01]?\d|2[0-3]):([0-5]\d)(?![\d:])/g, '$1$2 ur $3 minut');
  t = t.replace(/(\d)\s?[–—]\s?(\d)/g, '$1 do $2').replace(/(^|[^\d-])(\d{1,4})-(\d{1,4})(?![\d-])/g, '$1$2 do $3').replace(/(^|[\s(])[−–-](?=\d)/g, '$1minus ');
  for (let i = 0; i < 3; i++) t = t.replace(/(\d)\.(\d{3})(?!\d)/g, '$1$2');
  /* znaki */
  t = t.replace(/≤/g, ' manjše ali enako ').replace(/≥/g, ' večje ali enako ').replace(/±/g, ' plus minus ').replace(/÷/g, ' deljeno z ').replace(/∞/g, ' neskončno ').replace(/√/g, ' koren iz ').replace(/≈/g, ' približno ').replace(/≠/g, ' ni enako ');
  t = t.replace(/\s<\s/g, ' manj kot ').replace(/\s>\s/g, ' več kot ').replace(/\s=\s/g, ' je ').replace(/\s\+\s/g, ' plus ').replace(/\s[×x]\s(?=\d)/g, ' krat ').replace(/&/g, ' in ');
  t = t.replace(/[αβγδΔθλμπσΣφωΩ]/g, c => ' ' + TTS_GR[c] + ' ');
  /* kratice: znane in samo-soglasniške (DNK, RNK …) se črkujejo */
  t = t.replace(/(^|[^\p{L}\p{N}])(DNK|RNK|DNA|RNA|ATP|EU|ZDA|USB|CPU|AI|UI|IT|OZN|WHO|SMS|pH|CO2|H2O|O2|N2)(?![\p{L}\p{N}])/gu, (m, p, a) => p + TTS_ACR[a]);
  t = t.replace(/(^|[^\p{L}\p{N}])([B-DF-HJ-NP-TV-XZČŠŽ]{2,5})(?![\p{L}\p{N}])/gu, (m, p, a) => p + a.split('').map(c => TTS_LET[c]).join(' '));
  t = t.replace(/(\p{L}{2,})\/(\p{L}{2,})/gu, (m, a, b) => /^(?:ali|in)$/i.test(a) || /^(?:ali|in)$/i.test(b) ? a + ' ' + b : a + ' ali ' + b).replace(/\//g, ' ');
  /* ločila: opombe v oklepajih in pomišljaji naj bodo vejice (premor), narekovaji se ne berejo */
  t = t.replace(/\s\(/g, ', ').replace(/\(/g, '').replace(/\)/g, ',').replace(/\s[–—-]\s/g, ', ').replace(/[„“”"»«‚‘]/g, '').replace(/\.{3}/g, '…');
  t = t.replace(/,\s*,/g, ',').replace(/,\s*([.!?;:])/g, '$1').replace(/[ \t]+/g, ' ').replace(/ ([,.;:!?])/g, '$1');
  return t.split('\n').map(l => l.trim()).filter(Boolean).map(l => /[.!?…:;]$/.test(l) ? l : l + '.').join('\n');
}
/* priprava besedila za italijanski in angleški glas: okrajšave, enote in znaki (številke in datume prebere že espeak-ng v tistem jeziku) */
const TTS_X = {
  en: {
    ab: [[/e\.g\./gi, 'for example'], [/i\.e\./gi, 'that is'], [/etc\./gi, 'et cetera'], [/vs\./gi, 'versus'], [/approx\./gi, 'approximately'], [/Dr\./g, 'Doctor'], [/Mr\./g, 'Mister'], [/Mrs\./g, 'Missus'], [/fig\./gi, 'figure'], [/cf\./gi, 'compare'], [/No\.(?=\s?\d)/g, 'number']],
    deg: ' degrees Celsius', degs: ' degrees ', eur: ' euros', usd: ' dollars', and: ' and ', or: ' or ', to: ' to ', minus: 'minus ',
    sym: { '≤': ' less than or equal to ', '≥': ' greater than or equal to ', '±': ' plus or minus ', '÷': ' divided by ', '∞': ' infinity ', '√': ' square root of ', '≈': ' approximately ', '≠': ' is not equal to ' },
    op: { lt: ' less than ', gt: ' greater than ', eq: ' equals ', plus: ' plus ', times: ' times ' },
    gr: { α: 'alpha', β: 'beta', γ: 'gamma', δ: 'delta', Δ: 'delta', θ: 'theta', λ: 'lambda', μ: 'mu', π: 'pi', σ: 'sigma', Σ: 'sigma', φ: 'phi', ω: 'omega', Ω: 'omega' },
    th: /(\d),(\d{3})(?!\d)/g
  },
  it: {
    ab: [[/ecc\./gi, 'eccetera'], [/ad es\./gi, 'ad esempio'], [/es\./gi, 'per esempio'], [/cfr\./gi, 'confronta'], [/ovv\./gi, 'ovvero'], [/n\.(?=\s?\d)/gi, 'numero'], [/pag\./gi, 'pagina'], [/sig\./gi, 'signor'], [/dott\./gi, 'dottor'], [/prof\./gi, 'professor'], [/ca\./gi, 'circa']],
    deg: ' gradi Celsius', degs: ' gradi ', eur: ' euro', usd: ' dollari', and: ' e ', or: ' o ', to: ' a ', minus: 'meno ',
    sym: { '≤': ' minore o uguale a ', '≥': ' maggiore o uguale a ', '±': ' più o meno ', '÷': ' diviso ', '∞': ' infinito ', '√': ' radice quadrata di ', '≈': ' circa ', '≠': ' diverso da ' },
    op: { lt: ' minore di ', gt: ' maggiore di ', eq: ' uguale a ', plus: ' più ', times: ' per ' },
    gr: { α: 'alfa', β: 'beta', γ: 'gamma', δ: 'delta', Δ: 'delta', θ: 'teta', λ: 'lambda', μ: 'mi', π: 'pi greco', σ: 'sigma', Σ: 'sigma', φ: 'fi', ω: 'omega', Ω: 'omega' },
    th: /(\d)\.(\d{3})(?!\d)/g
  }
};
function ttsPrepX(t, lang) {
  const X = TTS_X[lang] || TTS_X.en;
  t = String(t || '').replace(/\r/g, '');
  t = t.replace(/\s?(?:→|⇒|➜|➔|➡|->)\s?/g, ', ').replace(/[\u{1F000}-\u{1FAFF}\u{2600}-\u{27BF}\u{FE0F}\u{200D}\u{2B50}]/gu, '');
  X.ab.forEach(([re, to]) => { t = t.replace(new RegExp('(^|[\\s(\\[,;:])(?:' + re.source + ')(?=$|[\\s),;:.!?])', re.flags.replace('g', '') + 'g'), (m, p1) => p1 + to); });
  t = t.replace(/\[\d+(?:[,–-]\s?\d+)*\]/g, '').replace(/\S+@\S+\.\S+/g, '');
  t = t.replace(/[₀-₉]/g, c => String(c.charCodeAt(0) - 0x2080));
  t = t.replace(/(\d+(?:[.,]\d+)?)\s?°\s?C\b/g, '$1' + X.deg).replace(/°\s?C\b/g, X.deg.trim()).replace(/°/g, X.degs);
  t = t.replace(/(\d+(?:[.,]\d+)?)\s?(?:€|EUR\b)/g, '$1' + X.eur).replace(/\$\s?(\d+(?:[.,]\d+)?)/g, '$1' + X.usd);
  t = t.replace(/(\d)\s?[–—]\s?(\d)/g, '$1' + X.to + '$2').replace(/(^|[^\d-])(\d{1,4})-(\d{1,4})(?![\d-])/g, '$1$2' + X.to + '$3').replace(/(^|[\s(])[−–-](?=\d)/g, '$1' + X.minus);
  for (let i = 0; i < 3; i++) t = t.replace(X.th, '$1$2');
  Object.keys(X.sym).forEach(c => { t = t.split(c).join(X.sym[c]); });
  t = t.replace(/\s<\s/g, X.op.lt).replace(/\s>\s/g, X.op.gt).replace(/\s=\s/g, X.op.eq).replace(/\s\+\s/g, X.op.plus).replace(/\s[×x]\s(?=\d)/g, X.op.times).replace(/&/g, X.and);
  t = t.replace(/[αβγδΔθλμπσΣφωΩ]/g, c => ' ' + X.gr[c] + ' ');
  t = t.replace(/(\p{L}{2,})\/(\p{L}{2,})/gu, (m, a, b) => a + X.or + b).replace(/\//g, ' ');
  t = t.replace(/\s\(/g, ', ').replace(/\(/g, '').replace(/\)/g, ',').replace(/\s[–—-]\s/g, ', ').replace(/[„“”"»«‚]/g, '').replace(/[‘’]/g, "'").replace(/\.{3}/g, '…');
  t = t.replace(/,\s*,/g, ',').replace(/,\s*([.!?;:])/g, '$1').replace(/[ \t]+/g, ' ').replace(/ ([,.;:!?])/g, '$1');
  return t.split('\n').map(l => l.trim()).filter(Boolean).map(l => /[.!?…:;]$/.test(l) ? l : l + '.').join('\n');
}
/* zapiski → govorjeno besedilo: seznami in tabele po vrsti, brez znakov Markdowna */
const MD_ORD = {
  sl: [['Prvič', 'Drugič', 'Tretjič', 'Četrtič', 'Petič', 'Šestič', 'Sedmič', 'Osmič', 'Devetič', 'Desetič'], 'Točka ', 'Tabela: '],
  it: [['Primo', 'Secondo', 'Terzo', 'Quarto', 'Quinto', 'Sesto', 'Settimo', 'Ottavo', 'Nono', 'Decimo'], 'Punto ', 'Tabella: '],
  en: [['First', 'Second', 'Third', 'Fourth', 'Fifth', 'Sixth', 'Seventh', 'Eighth', 'Ninth', 'Tenth'], 'Point ', 'Table: ']
};
function mdSpeak(md, lang) {
  const MO = MD_ORD[lang] || MD_ORD.sl, ORD = MO[0], out = [], cnt = [0, 0, 0];
  for (const b of mdParse(md)) {
    if (b.t !== 'li') cnt.fill(0);
    if (b.t === 'li') {
      let pre = ''; if (b.ord) { cnt[b.lvl]++; for (let k = b.lvl + 1; k < 3; k++) cnt[k] = 0; pre = (b.lvl === 0 ? (ORD[cnt[0] - 1] || MO[1] + cnt[0]) : '') + (b.lvl === 0 ? ': ' : ''); } else { cnt[b.lvl] = 0; for (let k = b.lvl + 1; k < 3; k++) cnt[k] = 0; }
      out.push(pre + runsText(b.runs));
    } else if (b.t === 'table') {
      const head = b.head ? b.rows[0].map(runsText) : null;
      b.rows.forEach((r, k) => {
        const cells = r.map(runsText); if (head && k === 0) { out.push(MO[2] + head.join(', ') + '.'); return; }
        out.push(head ? cells.map((c, i) => i === 0 || !head[i] ? c : head[i] + ': ' + c).join('. ') : cells.join(', '));
      });
    } else if (b.t !== 'hr') out.push(runsText(b.runs));
  }
  return out.filter(Boolean).join('\n');
}
/* pobriše oznake Markdowna in pripravi besedilo za glas */
function ttsClean(md, lang) {
  let t = (typeof mdSpeak === 'function' ? mdSpeak(md, lang) : String(md || ''));
  t = t.replace(/https?:\/\/\S+/g, '').replace(/[*_`#>|~]+/g, ' ').replace(/•/g, ' ').replace(/[ \t]+/g, ' ').trim();
  return ttsPrep(t, lang);
}
function ttsCancel() {
  TTS.tok++; TTS.ev = null; try { hlHalt(); } catch (e) { }
  try { if (window.Android && Android.ttsStop) Android.ttsStop(); } catch (e) { }
  try { if ('speechSynthesis' in window) speechSynthesis.cancel(); } catch (e) { }
  try { cvStop(); } catch (e) { }
  try { pvStop(); } catch (e) { }
  const f = TTS.cb; TTS.cb = null; if (f) f('cancel');
}
/* prebere besedilo; vrne 'done' | 'cancel' | 'nolang' | 'noinit' | 'err' | 'unsupported' */
function ttsSayDevice(text, lang) {
  ttsCancel(); lang = langOk(lang) ? lang : 'sl';
  const tag = LANGS[lang].tag, chunks = ttsChunks(text, 200, lang);
  if (!chunks.length) return Promise.resolve('done');
  if (!ttsDevAvail()) return Promise.resolve('unsupported');
  const tok = ++TTS.tok;
  let hs = 0; const hu = chunks.map(c => { const b = hs; hs += hlCount(c); return HL.on ? hlDevUnit(c, b) : null; });   // rumeno označevanje besede
  return new Promise(res => {
    let fin = false, wd = 0;
    const end = st => { if (fin) return; fin = true; clearTimeout(wd); if (TTS.tok === tok) { TTS.cb = null; TTS.ev = null; } res(st); };
    const arm = ms => { clearTimeout(wd); wd = setTimeout(() => { if (fin) return; try { if (window.Android && Android.ttsStop) Android.ttsStop(); speechSynthesis.cancel(); } catch (e) { } end('err'); }, ms); };
    TTS.cb = end;
    if (window.Android && Android.ttsSpeak) {
      const pre = 't' + tok + '_', last = pre + (chunks.length - 1);
      TTS.ev = (id, st) => {
        if (id.indexOf(pre) !== 0) return;
        const ck = +id.slice(pre.length), hk = hu[ck];
        if (st === 'start') { if (hk) hk.start(); return; }
        if (/^r\d+:\d+$/.test(st)) { if (hk) hk.range(+st.slice(1, st.indexOf(':'))); return; }
        if (st === 'done' && hk) hk.end();
        if (st === 'done') { if (id === last) end('done'); else { const k = +id.slice(pre.length) + 1; arm((chunks[k] || '').length * 130 + 8000); } }
        else if (st === 'stop') end('cancel');
        else end(st);
      };
      arm(chunks[0].length * 130 + 20000);
      chunks.forEach((c, k) => { try { Android.ttsSpeak(c, tag, pre + k, k === 0); } catch (e) { end('err'); } });
    } else {
      const voices = speechSynthesis.getVoices ? speechSynthesis.getVoices() : [];
      const v = voices.find(x => new RegExp('^' + lang, 'i').test(x.lang));
      if (voices.length && !v && !TTS.hinted) { TTS.hinted = true; toast('Ta brskalnik nima ' + LANGS[lang].adj + 'ega glasu; branje bo morda zveneče tuje.', 4500); }
      let left = chunks.length; arm(chunks[0].length * 130 + 8000);
      chunks.forEach((c, k) => {
        const u = new SpeechSynthesisUtterance(c); u.lang = tag; if (v) u.voice = v;
        u.onstart = () => { arm(c.length * 130 + 6000); if (hu[k]) hu[k].start(); };
        u.onboundary = e => { if (hu[k] && e && (e.name === 'word' || e.name == null) && typeof e.charIndex === 'number') hu[k].range(e.charIndex); };
        u.onend = () => { if (hu[k]) hu[k].end(); if (--left === 0) end('done'); };
        u.onerror = e => { if (e && (e.error === 'canceled' || e.error === 'interrupted')) return; end('err'); };
        speechSynthesis.speak(u);
      });
    }
  });
}
/* sporočilo, če branje ne uspe */
function ttsFail(st, lang) {
  if (st === 'done' || st === 'cancel') return;
  const L = LANGS[langOk(lang) ? lang : 'sl'];
  if (st === 'nolang') {
    const A = L.adj[0].toUpperCase() + L.adj.slice(1);
    dlg(A + ' glas ni nameščen', '<p>Telefon nima ' + L.adj + 'ega glasu za branje. V nastavitvah govora (Besedilo v govor) izberi mehanizem »Google«, tapni zobnik ob njem, izberi Namesti glasovne podatke in prenesi ' + L.sl.replace(/ščina$/, 'ščino') + '.</p>',
      [{ t: 'V redu' }, ...(window.Android && Android.ttsSettings ? [{ t: 'Odpri nastavitve govora', fn: () => Android.ttsSettings() }] : [])]);
  } else if (st === 'noinit') {
    dlg('Branje na glas ni na voljo', '<p>Telefon nima delujočega mehanizma za govor. Namesti ali posodobi »Googlove govorne storitve« (Speech Services by Google) v Trgovini Play, nato poskusi znova.</p>',
      [{ t: 'V redu' }, ...(window.Android && Android.ttsSettings ? [{ t: 'Odpri nastavitve govora', fn: () => Android.ttsSettings() }] : [])]);
  } else if (st === 'cvfail') toast('Branje ni uspelo: ' + (TTS.cvErr || 'Googlov glas ni na voljo') + ' Na tej napravi ni glasu za branje.', 5000);
  else if (st === 'unsupported') toast('Branje na glas na tej napravi ni na voljo.', 3500);
  else toast('Branje ni uspelo.', 3000);
}
