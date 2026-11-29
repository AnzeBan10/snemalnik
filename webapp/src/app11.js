/* ================= Rumeno označevanje besede med branjem =================
 * Besedilo, ki ga glas bere, se v zapisku razdeli na besede; trenutna beseda se obarva rumeno in zaslon se pomika za njo.
 * Čase besed ocenimo iz dolžine zvoka (stavek ali odstavek) in dolžine besed; pri glasu naprave jih popravijo dogodki glasu. */
const HL_W = /[\p{L}\p{N}]+(?:['’\-][\p{L}\p{N}]+)*/gu;
const HL_T = /([\p{L}\p{N}]+(?:['’\-][\p{L}\p{N}]+)*)([^\p{L}\p{N}\s]*)/gu;
const HL = { on: false, spans: [], map: null, off: 0, cur: -1, unit: null, raf: 0, userT: 0, scrT: 0, wps: 12 };
/* besede besedila: [{w: beseda, p: ločila za njo, s: začetek v nizu}] */
function hlToks(text) {
  const out = []; HL_T.lastIndex = 0; let m; const t = String(text || '');
  while ((m = HL_T.exec(t))) out.push({ w: m[1], p: m[2], s: m.index });
  return out;
}
const hlCount = text => hlToks(text).length;
/* začetki besed v časovnem razponu [t0, t1]: daljše besede in premori ob ločilih dobijo več časa */
function hlWeights(tk) {
  return tk.map((k, i) => { let w = k.w.length + 2; if (i < tk.length - 1) { if (/[,;:–—\-]/.test(k.p)) w += 3; else if (/[.!?…]/.test(k.p)) w += 6; } return w; });
}
function hlTimes(text, t0, t1) {
  const tk = hlToks(text), n = tk.length, t = new Float64Array(n); if (!n) return t;
  const wt = hlWeights(tk), tot = wt.reduce((a, b) => a + b, 0) || 1; let acc = 0;
  for (let i = 0; i < n; i++) { t[i] = t0 + (t1 - t0) * acc / tot; acc += wt[i]; }
  return t;
}
/* kje je v zvoku govor (brez tišine na začetku in koncu), v sekundah */
function hlSpeech(a, rate) {
  const n = a ? a.length : 0; if (!n || !rate) return [0, 0];
  let pk = 0; for (let i = 0; i < n; i += 8) { const v = Math.abs(a[i]); if (v > pk) pk = v; }
  const thr = pk * 0.04; let s = 0, e = n - 1;
  while (s < n && Math.abs(a[s]) <= thr) s++;
  while (e > s && Math.abs(a[e]) <= thr) e--;
  if (e - s < rate * 0.2) return [0, n / rate];
  return [Math.max(0, s - 0.03 * rate) / rate, Math.min(n, e + 1 + 0.03 * rate) / rate];
}
const hlFind = (t, x) => { let lo = 0, hi = t.length - 1, r = 0; while (lo <= hi) { const m = (lo + hi) >> 1; if (t[m] <= x) { r = m; lo = m + 1; } else hi = m - 1; } return r; };

/* ---- besede v prikazanem zapisku ---- */
function hlWrap(root) {
  const spans = [], nodes = [];
  const tw = document.createTreeWalker(root, NodeFilter.SHOW_TEXT, { acceptNode: n => n.nodeValue.trim() && !(n.parentElement && n.parentElement.closest('.bl,.narr,button,textarea,input,select,script,style')) ? NodeFilter.FILTER_ACCEPT : NodeFilter.FILTER_REJECT });
  while (tw.nextNode()) nodes.push(tw.currentNode);
  for (const nd of nodes) {
    const t = nd.nodeValue; HL_W.lastIndex = 0; let m, last = 0, frag = null;
    while ((m = HL_W.exec(t))) {
      frag = frag || document.createDocumentFragment();
      if (m.index > last) frag.append(t.slice(last, m.index));
      const sp = document.createElement('span'); sp.className = 'rw'; sp.textContent = m[0]; frag.append(sp); spans.push(sp); last = m.index + m[0].length;
    }
    if (frag) { if (last < t.length) frag.append(t.slice(last)); nd.replaceWith(frag); }
  }
  return spans;
}
function hlUnwrap() {
  const ps = new Set();
  HL.spans.forEach(sp => { if (sp.isConnected) { ps.add(sp.parentNode); sp.replaceWith(document.createTextNode(sp.textContent)); } });
  ps.forEach(p => { try { p.normalize(); } catch (e) { } });
}
/* začne označevanje za besedilo, ki ga bo prebral glas */
function hlBegin(text) {
  hlEnd();
  if (N.edit || !(N.view === 'notes' || N.view === 'tr')) return false;
  const root = $('#nt-body'); if (!root) return false;
  const sp = hlToks(text).map(k => k.w.toLowerCase());
  const spans = hlWrap(root);
  if (!spans.length || !sp.length) { HL.spans = spans; hlUnwrap(); HL.spans = []; return false; }
  const D = spans.map(s => s.textContent.toLowerCase()), map = new Int32Array(sp.length).fill(-1); let j = 0;
  for (let i = 0; i < sp.length; i++) {
    let f = -1;   // najprej naslednja beseda, nato malo naprej; dlje samo za daljše besede (kratke bi se zlahka zgrešile)
    for (let q = j, e = Math.min(D.length, j + (sp[i].length >= 4 ? 14 : 4)); q < e; q++) if (D[q] === sp[i]) { f = q; break; }
    if (f >= 0) { map[i] = f; j = f + 1; }
  }
  let last = -1; for (let i = 0; i < map.length; i++) { if (map[i] < 0) map[i] = last; else last = map[i]; }   // neuvrščena beseda ostane na prejšnji
  Object.assign(HL, { on: true, spans, map, off: 0, cur: -1, unit: null });
  return true;
}
function hlEnd() {
  if (HL.raf) { cancelAnimationFrame(HL.raf); HL.raf = 0; }
  if (HL.spans.length) hlUnwrap();
  Object.assign(HL, { on: false, spans: [], map: null, off: 0, cur: -1, unit: null });
}
function hlHalt() { HL.unit = null; }
function hlSet(i) {
  if (!HL.on || !HL.map) return;
  const j = HL.map[i]; if (j == null || j < 0 || j === HL.cur) return;
  const sp = HL.spans[j]; if (!sp) return;
  if (!sp.isConnected) { if (HL.spans[0] && !HL.spans[0].isConnected) HL.on = false; return; }   // zapisek je bil med branjem ponovno narisan
  const pv = HL.spans[HL.cur]; if (pv) pv.classList.remove('on');
  sp.classList.add('on'); HL.cur = j;
  hlScrollTo(sp);
}
function hlScrollTo(el) {
  const now = Date.now(); if (now - HL.userT < 4000 || now - HL.scrT < 300) return;
  const r = el.getBoundingClientRect(), vh = window.innerHeight;
  if (r.top > 110 && r.bottom < vh * 0.66) return;
  HL.scrT = now;
  let sc = null; for (let p = el.parentElement; p && p !== document.body; p = p.parentElement) { const o = getComputedStyle(p).overflowY; if ((o === 'auto' || o === 'scroll') && p.scrollHeight > p.clientHeight + 4) { sc = p; break; } }
  const dy = r.top - vh * 0.38;
  try { if (sc) sc.scrollBy({ top: dy, behavior: 'smooth' }); else window.scrollBy({ top: dy, behavior: 'smooth' }); } catch (e) { }
}
['wheel', 'touchstart', 'mousedown'].forEach(ev => document.addEventListener(ev, () => { HL.userT = Date.now(); }, { passive: true, capture: true }));

/* ---- zvok: enota (stavek ali odstavek) se začne predvajati ---- */
function hlLoop() {
  HL.raf = 0; const u = HL.unit; if (!HL.on || !u) return;
  try { hlSet(HL.off + u.base + hlFind(u.t, u.clock())); } catch (e) { }
  HL.raf = requestAnimationFrame(hlLoop);
}
function hlRun(u) { if (!HL.on) return; HL.unit = u; if (!HL.raf) HL.raf = requestAnimationFrame(hlLoop); }
/* zvok f (Float32/Int16) v AudioContextu ac se začne ob času t0: besede enote razporedi po govorjenem delu */
function hlAudioUnit(text, f, rate, base, ac, t0) {
  if (!HL.on) return;
  const [a, b] = hlSpeech(f, rate), t = hlTimes(text, a, b || f.length / rate);
  hlRun({ t, base, clock: () => ac.currentTime - t0 });
}

/* ---- glas naprave: dogodki začetka in položaja besede, sicer ocena po hitrosti ---- */
function hlDevUnit(text, base) {   // vrne upravljavca za en kos besedila, ki ga bere glas naprave
  if (!HL.on) return null;
  const tk = hlToks(text), wt = hlWeights(tk), tot = wt.reduce((a, b) => a + b, 0) || 1;
  const u = { t: null, base, t0: 0, exact: false, tot, started: 0 };
  const est = () => { const d = tot / HL.wps; return hlTimes(text, 0, d); };
  const api = {
    start() { u.t0 = performance.now(); u.started = u.t0; u.t = est(); hlRun({ t: u.t, base, clock: () => u.exact ? -1 : (performance.now() - u.t0) / 1000 }); },
    range(s) {   // položaj v nizu → beseda
      let k = 0; for (let i = 0; i < tk.length; i++) { if (tk[i].s <= s) k = i; else break; }
      u.exact = true; HL.unit = null; hlSet(HL.off + base + k);
    },
    end() { if (u.started && !u.exact) { const el = (performance.now() - u.started) / 1000; if (el > 0.4) HL.wps = Math.max(6, Math.min(25, 0.5 * HL.wps + 0.5 * tot / el)); } }
  };
  return api;
}
