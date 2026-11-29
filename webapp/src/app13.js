/* ================= Prepis ob predvajanju posnetka: rumeno je označeno, kje v posnetku si =================
 * Besedilo (prepis) nima časov, zato čase besed ocenimo iz zvoka: govor se razporedi po dolžini besed brez premorov,
 * začetki stavkov pa se prilepijo na prave premore v posnetku (tako se napaka ne seštevajo). */
const PT = { id: null, txt: null, tk: [], t: null, el: [], cur: -1, userT: 0, scrT: 0, on: false };

/* premori v posnetku (glasnost pod pragom), [začetek, konec] v sekundah */
function ptPauses(p, minLen = 0.3) {
  const pk = p.peaks, n = pk.length; if (n < 25) return [];
  const sorted = Float32Array.from(pk).sort(), floor = sorted[Math.floor(n * 0.1)];
  const thr = Math.min(0.04, Math.max(0.012, floor * 2.5)), minN = Math.max(1, Math.round(minLen / p.ps)), out = []; let s = -1;
  for (let i = 0; i <= n; i++) { const q = i < n && pk[i] < thr; if (q && s < 0) s = i; if (!q && s >= 0) { if (i - s >= minN) out.push([s * p.ps, i * p.ps]); s = -1; } }
  return out;
}
/* delež govora (0..1) v razponu [a, b] → čas, pri čemer se premori preskočijo */
function ptVoiced(pauses, a, b) {
  const iv = []; let c = a;
  for (const [s, e] of pauses) { if (e <= a) continue; if (s >= b) break; if (s > c) iv.push([c, Math.min(s, b)]); c = Math.max(c, e); if (c >= b) break; }
  if (c < b) iv.push([c, b]);
  const tot = iv.reduce((x, y) => x + y[1] - y[0], 0);
  if (!iv.length || tot < 0.2) return { a, b, at: f => a + (b - a) * Math.max(0, Math.min(1, f)) };
  return { a: iv[0][0], b: iv[iv.length - 1][1], at: f => { let r = Math.max(0, Math.min(1, f)) * tot; for (const [s, e] of iv) { if (r <= e - s) return s + r; r -= e - s; } return iv[iv.length - 1][1]; } };
}
/* časi začetkov besed; anchors = [[t0, t1, znak0, znak1], …] (deli posnetka, ki so bili prepisani posebej) */
function ptAlign(text, dur, pauses, anchors) {
  const tk = hlToks(text), n = tk.length, T = new Float64Array(n); if (!n) return { tk, t: T };
  const wt = hlWeights(tk), sent = [0];
  for (let i = 1; i < n; i++) { const pv = tk[i - 1]; if (/[.!?…]/.test(pv.p) || /\n/.test(text.slice(pv.s + pv.w.length, tk[i].s))) sent.push(i); }
  const segs = anchors && anchors.length ? anchors : [[0, dur, 0, text.length + 1]];
  for (const [a, b, c0, c1] of segs) {
    let i0 = -1, i1 = -1; for (let i = 0; i < n; i++) if (tk[i].s >= c0 && tk[i].s < c1) { if (i0 < 0) i0 = i; i1 = i + 1; }
    if (i0 < 0) continue;
    const vm = ptVoiced(pauses, a, b), cum = new Float64Array(i1 - i0 + 1);
    for (let i = i0; i < i1; i++) cum[i - i0 + 1] = cum[i - i0] + wt[i];
    const tot = cum[i1 - i0] || 1, base = i => vm.at(cum[i - i0] / tot);
    const pts = [[i0, vm.a]]; let last = vm.a;
    const W = Math.max(2, Math.min(10, (b - a) * 0.05)), lp = pauses.filter(p => p[1] - p[0] >= 0.4 && p[1] > a && p[0] < b);
    for (const si of sent) {
      if (si <= i0 || si >= i1) continue;
      const te = base(si); let best = null, bd = 1e9;
      for (const p of lp) { const d = Math.abs(p[1] - te); if (d < bd && d <= W && p[1] > last + 0.3 && p[1] < b - 0.2) { bd = d; best = p; } }
      if (best) { pts.push([si, best[1]]); last = best[1]; }
    }
    pts.push([i1, vm.b]);
    for (let k = 0; k < pts.length - 1; k++) {
      const [ia, ta] = pts[k], [ib, tb] = pts[k + 1], span = cum[ib - i0] - cum[ia - i0] || 1, v2 = ptVoiced(pauses, ta, Math.max(tb, ta + 0.05));
      for (let i = ia; i < ib; i++) T[i] = v2.at((cum[i - i0] - cum[ia - i0]) / span);
    }
  }
  for (let i = 1; i < n; i++) if (T[i] < T[i - 1]) T[i] = T[i - 1];   // časi ne smejo nazaj
  return { tk, t: T };
}
/* ob odprtju posnetka z prepisom: besedilo se pokaže pod valovanjem, trenutna beseda je rumena */
function ptBuild() {
  const box = $('#pl-tr'), sp = $('#pl-sp'); if (!box || !sp) return;
  const text = (P.meta && P.meta.tr) || '';
  PT.on = !!text.trim() && !!P.pcm; box.hidden = !PT.on; sp.hidden = PT.on;
  if (!PT.on) { box.innerHTML = ''; PT.id = null; PT.txt = null; return; }
  if (PT.id === P.id && PT.txt === text && box.firstChild) return;
  PT.id = P.id; PT.txt = text; PT.cur = -1; PT.el = [];
  const al = ptAlign(text, P.pcm.dur, ptPauses(P.pcm), P.meta.trA); PT.tk = al.tk; PT.t = al.t;
  box.innerHTML = ''; let pos = 0, p = document.createElement('p'); box.append(p);
  al.tk.forEach((k, i) => {
    const before = text.slice(pos, k.s);
    if (/\n\s*\n/.test(before)) { p = document.createElement('p'); box.append(p); } else if (/\n/.test(before)) p.append(document.createElement('br'));
    if (before.replace(/\s+/g, '')) p.append(document.createTextNode(before.replace(/\s+/g, ' ')));
    else if (before) p.append(document.createTextNode(' '));
    const s = document.createElement('span'); s.className = 'rw'; s.dataset.i = i; s.textContent = k.w; p.append(s); PT.el.push(s);
    if (k.p) p.append(document.createTextNode(k.p));
    pos = k.s + k.w.length + k.p.length;
  });
  box.scrollTop = 0;
}
function ptTick(t) {
  if (!PT.on || PT.id !== P.id || !PT.t || !PT.t.length) return;
  const i = t < PT.t[0] - 0.4 ? -1 : hlFind(PT.t, t + 0.05);
  if (i === PT.cur) return;
  const o = PT.el[PT.cur]; if (o) o.classList.remove('on');
  PT.cur = i; const el = PT.el[i]; if (!el) return; el.classList.add('on');
  const now = Date.now(); if (now - PT.userT < 4000 || now - PT.scrT < 300) return;
  const box = $('#pl-tr'), r = el.getBoundingClientRect(), b = box.getBoundingClientRect();
  if (r.top < b.top + b.height * 0.12 || r.bottom > b.top + b.height * 0.7) { PT.scrT = now; try { box.scrollBy({ top: r.top - b.top - b.height * 0.3, behavior: 'smooth' }); } catch (e) { } }
}
(function () {
  const box = $('#pl-tr'); if (!box) return;
  ['touchmove', 'wheel'].forEach(ev => box.addEventListener(ev, () => { PT.userT = Date.now(); }, { passive: true }));
  box.addEventListener('click', e => {   // tap na besedo: zvok skoči nanjo
    const s = e.target.closest && e.target.closest('.rw'); if (!s || !plOK()) return;
    const i = +s.dataset.i; if (!(PT.t && PT.t[i] >= 0)) return;
    audio.currentTime = Math.max(0, PT.t[i] - 0.05); PT.userT = 0; if (audio.paused) audio.play().catch(() => { }); inv();
  });
})();
