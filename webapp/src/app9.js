/* ================= Zvočna verzija zapiskov: ena tekoča datoteka, ki jo samo predvajaš =================
 * Zapiski → (AI: lep govorjeni jezik) → normalizacija (okrajšave, znaki) → slovenski glas v aplikaciji (Piper) →
 * ena zvočna datoteka s pravimi premori med odstavki. Shrani se v napravi; predvajalnik ima drsnik in hitrost. */
const NARR_SYS = 'Si urednik besedil za poslušanje. Pišeš v knjižni slovenščini. Besedilo bo prebral umetni glas kot tekoče, prijetno predavanje.';
const NARR_PROMPT = 'Spodaj so zapiski v Markdownu. Preoblikuj jih v besedilo za poslušanje, ki ga bo prebral umetni glas v slovenščini.\nPravila:\n- Ohrani VSE pomembne podatke, definicije in vrstni red. Ničesar ne izmišljaj in ne izpuščaj.\n- Brez Markdown oznak, alinej, tabel, številčenja in posebnih znakov. Alineje in tabele spremeni v tekoče povedi z naravnimi prehodi (najprej, nato, poleg tega, nazadnje).\n- Naslove spremeni v kratke prehodne povedi ali jih vključi v besedilo. Ne reci »naslov« ali »podnaslov«.\n- Okrajšave in znake napiši z besedami (npr. → na primer, itd. → in tako naprej, % → odstotkov, °C → stopinj Celzija).\n- Povedi naj bodo kratke in jasne (do 25 besed). Odstavke loči s prazno vrstico.\n- Brez uvoda in zaključka tipa »Tukaj je besedilo«. Vrni SAMO besedilo za poslušanje.\n\n=== ZAPISKI ===\n';
const narrHash = n => { let h = 5381; const s = 'v1|' + (n.md || ''); for (let i = 0; i < s.length; i++) h = ((h << 5) + h + s.charCodeAt(i)) | 0; return String(h >>> 0); };
const narrT = t => { t = Math.max(0, Math.round(t || 0)); return Math.floor(t / 60) + ':' + String(t % 60).padStart(2, '0'); };
const narrUsable = () => { try { return pvUsable(); } catch (e) { return false; } };

/* ---------- besedilo ---------- */
const NARR_AB = [[/npr\.?/gi, 'na primer'], [/itd\./gi, 'in tako naprej'], [/ipd\./gi, 'in podobno'], [/tj\./gi, 'to je'], [/t\.\s?j\./gi, 'to je'], [/t\.\s?i\./gi, 'tako imenovani'], [/oz\./gi, 'oziroma'], [/cca\.?|ca\./gi, 'približno'], [/dr\./gi, 'doktor'], [/prof\./gi, 'profesor'], [/št\./gi, 'številka'], [/str\./gi, 'stran'], [/sl\./gi, 'slika'], [/tab\./gi, 'tabela'], [/gl\./gi, 'glej'], [/m\.\s?in\./gi, 'med drugim'], [/vs\./gi, 'proti']];
function narrNorm(t) {
  t = String(t || '').replace(/\r/g, '');
  NARR_AB.forEach(([re, to]) => { t = t.replace(new RegExp('(^|[\\s(\\[,;:])' + re.source + '(?=$|[\\s),;:.!?])', re.flags.replace('g', '') + 'g'), (m, p1) => p1 + to); });
  t = t.replace(/\[\d+(?:[,–-]\s?\d+)*\]/g, '');
  t = t.replace(/(\d+(?:,\d+)?)\s?%/g, (m, a) => a + ' ' + (/,/.test(a) ? 'odstotka' : a === '1' ? 'odstotek' : a === '2' ? 'odstotka' : a === '3' || a === '4' ? 'odstotki' : 'odstotkov'));
  t = t.replace(/(\d)\s?°\s?C\b/g, '$1 stopinj Celzija').replace(/°\s?C\b/g, 'stopinj Celzija').replace(/(\d)\s?€/g, '$1 evrov');
  t = t.replace(/\s(?:→|⇒|->)\s/g, ', ').replace(/(?:→|⇒)/g, ', ').replace(/\s=\s/g, ' je ').replace(/≈/g, ' približno ').replace(/≠/g, ' ni enako ').replace(/\s\+\s/g, ' plus ').replace(/\s[×x]\s(?=\d)/g, ' krat ').replace(/&/g, ' in ');
  for (let i = 0; i < 3; i++) t = t.replace(/(\d)\.(\d{3})(?!\d)/g, '$1$2');
  t = t.replace(/\s\(/g, ', ').replace(/\(/g, '').replace(/\)/g, ',').replace(/,\s*,/g, ',').replace(/,\s*([.!?;:])/g, '$1');
  t = t.replace(/[ \t]+/g, ' ').replace(/ ([,.;:!?])/g, '$1');
  return t.split('\n').map(l => l.trim()).filter(Boolean).map(l => /[.!?…:;]$/.test(l) ? l : l + '.').join('\n');
}
/* AI: zapiske preoblikuje v tekoč govorjeni jezik (po delih, da ni predolgo) */
async function narrAiText(md, g) {
  const paras = String(md).split(/\n{2,}/), parts = []; let cur = '';
  paras.forEach(p => { if (cur && (cur + '\n\n' + p).length > 7000) { parts.push(cur); cur = p; } else cur = cur ? cur + '\n\n' + p : p; });
  if (cur) parts.push(cur);
  const out = [];
  for (let i = 0; i < parts.length; i++) {
    g.stage = 'AI piše besedilo za poslušanje' + (parts.length > 1 ? ' (' + (i + 1) + '/' + parts.length + ')' : '') + ' …'; narrUi();
    const t = cleanMd(await aiCall([{ text: NARR_PROMPT + parts[i] }], { sys: NARR_SYS, signal: g.ctl.signal, fast: true, temp: 0.3 }));
    out.push(t.replace(/[*_`#>|]+/g, ' '));
  }
  return out.join('\n\n');
}
/* besedilo → kosi z dolžino premora (odstavek in naslov imata daljši premor) */
function narrSegs(text) {
  const out = [];
  String(text).split(/\n+/).map(s => s.trim()).filter(Boolean).forEach(par => {
    const head = par.length < 70 && !/[.!?…:;]/.test(par.replace(/\.$/, '')) && par.split(/\s+/).length <= 8;   // kratka vrstica brez ločil = naslov
    const ch = ttsChunks(par, 170);
    ch.forEach((c, i) => out.push({ t: c, p: i === ch.length - 1 ? (head ? 0.8 : 0.5) : 0.16 }));
  });
  return out;
}

/* ---------- sinteza ---------- */
function narrSynth(segs, g) {
  return new Promise((res, rej) => {
    const sig = g.ctl.signal, abort = () => { try { if (PV.w) PV.w.postMessage({ t: 'stop' }); } catch (e) { } PV.h = null; rej(new DOMException('Preklicano', 'AbortError')); };
    if (sig.aborted) return abort();
    sig.addEventListener('abort', abort, { once: true });   // preklic velja tudi med nalaganjem glasu
    pvEnsure().then(() => {
      if (sig.aborted) return;
      const id = ++TTS.tok, total = segs.length, parts = new Array(total), W = segs.map(s => s.t.length), sumW = W.reduce((a, b) => a + b, 0) || 1;
      let got = 0, done = 0, rate = PV.rate; const t0 = Date.now();
      PV.h = m => {
        if (m.id !== id) return;
        if (m.t === 'pcm') {
          rate = m.rate || rate; got++; done += W[m.k] || 0;
          if (m.f) { const f = m.f, i16 = new Int16Array(f.length); for (let i = 0; i < f.length; i++) { const v = f[i] < -1 ? -1 : f[i] > 1 ? 1 : f[i]; i16[i] = v < 0 ? v * 32768 : v * 32767; } parts[m.k] = i16; }
          g.pct = done / sumW; g.eta = g.pct > 0.03 ? (Date.now() - t0) / g.pct * (1 - g.pct) : 0; narrUi(true);
          try { PV.w.postMessage({ t: 'allow', id, n: m.k + 8 }); } catch (e) { }
          if (got === total) {
            PV.h = null; let n = 0; segs.forEach((s, k) => { n += (parts[k] ? parts[k].length : 0) + Math.round(s.p * rate); });
            const out = new Int16Array(n); let o = 0; segs.forEach((s, k) => { if (parts[k]) { out.set(parts[k], o); o += parts[k].length; } o += Math.round(s.p * rate); });
            res({ rate, i16: out });
          }
        } else if (m.t === 'err') { PV.h = null; rej(new Error(m.msg)); }
      };
      PV.w.postMessage({ t: 'say', id, sents: segs.map(s => s.t), mode: 'rms' });
    }).catch(rej);
  });
}

/* ---------- vrsta in priprava ---------- */
function narrAuto(n) {
  if (!n || !n.md || n.md.trim().length < 60 || S.narrAuto === false || !narrUsable()) return;
  narrQueue(n.id, { ai: S.narrAi !== false && !!aiProv(), auto: true });
}
function narrQueue(id, o) {
  if (NARR.gen && NARR.gen.id === id) return;
  NARR.err = null; const k = NARR.q.findIndex(x => x.id === id); if (k >= 0) NARR.q.splice(k, 1);
  NARR.q.push({ id, ...o }); narrUi(); if (!NARR.gen) narrNext();
}
async function narrNext() {
  if (NARR.gen) return; const job = NARR.q.shift(); if (!job) return;
  const g = NARR.gen = { id: job.id, pct: 0, eta: 0, stage: 'Pripravljam …', ctl: new AbortController(), auto: !!job.auto };
  narrUi();
  try {
    if (N.note && N.note.id === job.id) await saveNoteNow();
    const n = (N.note && N.note.id === job.id) ? N.note : await DB.note(job.id);
    if (!n || !n.md) throw new Error('Zapisek je prazen.');
    let text = null, ai = false;
    if (job.ai && aiProv()) {
      try { const t = await narrAiText(n.md, g); if (t.trim().length >= 0.3 * ttsClean(n.md).length) { text = t; ai = true; } else if (!g.auto) toast('AI je besedilo preveč skrajšal; uporabljam izvirne zapiske.', 3500); }
      catch (e) { if (e && e.name === 'AbortError') throw e; if (!g.auto) toast('AI besedila ni naredil (' + ((e && e.message) || 'napaka') + '). Uporabljam izvirne zapiske.', 4500); }
    }
    if (text == null) text = ttsClean(n.md);
    const segs = narrSegs(narrNorm(text)); if (!segs.length) throw new Error('V zapisku ni besedila za branje.');
    g.stage = 'Pripravljam glas …'; narrUi();
    const r = await narrSynth(segs, g);
    const dur = r.i16.length / r.rate, ab = r.i16.buffer;
    await DB.setKv('narr:' + n.id, ab);
    await DB.setKv('narrm:' + n.id, { h: narrHash(n), ai, rate: r.rate, dur, ts: Date.now(), bytes: ab.byteLength });
    if (NARR.playId === n.id) { narrPause(); narrReset(); }
    NARR.cur = { id: n.id, meta: { h: narrHash(n), ai, rate: r.rate, dur, ts: Date.now(), bytes: ab.byteLength } };
    if (!g.auto || (N.note && N.note.id === n.id)) toast('Zvočna verzija je pripravljena.', 2500);
  } catch (e) {
    if (!(e && e.name === 'AbortError')) NARR.err = { id: job.id, msg: (e && e.message) || 'neznana napaka' };
  } finally { NARR.gen = null; narrUi(); narrNext(); }
}
function narrCancel(id) { const k = NARR.q.findIndex(x => x.id === id); if (k >= 0) NARR.q.splice(k, 1); if (NARR.gen && NARR.gen.id === id) NARR.gen.ctl.abort(); narrUi(); }

/* ---------- predvajalnik ---------- */
function narrAu() {
  if (NARR.au) return NARR.au;
  const a = NARR.au = new Audio(); a.preload = 'auto'; try { a.preservesPitch = true; a.webkitPreservesPitch = true; } catch (e) { }
  a.addEventListener('timeupdate', () => narrTick());
  ['play', 'pause', 'ended'].forEach(ev => a.addEventListener(ev, () => {
    if (ev === 'play') { try { audio.pause(); } catch (e) { } try { ttsCancel(); ttsOn = false; updTts(); } catch (e) { } }
    narrTick(true);
  }));
  return a;
}
function narrReset() { const a = NARR.au; if (a) { a.pause(); a.removeAttribute('src'); try { a.load(); } catch (e) { } } if (NARR.url) URL.revokeObjectURL(NARR.url); NARR.url = null; NARR.playId = null; }
function narrPause() { if (NARR.au && !NARR.au.paused) NARR.au.pause(); }
async function narrPlay() {
  const id = N.note.id, a = narrAu();
  if (NARR.playId !== id) {
    narrReset(); const ab = await DB.kv('narr:' + id), m = NARR.cur && NARR.cur.id === id && NARR.cur.meta;
    if (!ab || !m) { toast('Zvočne verzije ni mogoče naložiti.'); return; }
    NARR.url = URL.createObjectURL(wavBlob(new Pcm(m.rate, new Int16Array(ab)))); a.src = NARR.url; NARR.playId = id; a.defaultPlaybackRate = NARR.speed; a.playbackRate = NARR.speed;
    try { if ('mediaSession' in navigator) navigator.mediaSession.metadata = new MediaMetadata({ title: N.note.title || 'Zapisek', artist: 'SnemalniZapiski' }); } catch (e) { }
  }
  if (a.paused) { try { await a.play(); } catch (e) { toast('Predvajanje ni uspelo.'); } } else a.pause();
}
function narrTick(full) {
  const a = NARR.au, bar = $('#narr-bar'); if (!bar || !a || NARR.playId !== (N.note && N.note.id)) { if (full && bar) narrUi(); return; }
  const sk = $('#nr-seek', bar), t = $('#nr-t', bar); if (sk && document.activeElement !== sk) sk.value = a.currentTime; if (t) t.textContent = narrT(a.currentTime);
  if (full) { const b = $('#nr-play', bar); if (b) { b.innerHTML = ic(a.paused ? 'play' : 'pause'); b.setAttribute('aria-label', a.paused ? 'Predvajaj' : 'Premor'); } }
}

/* ---------- vmesnik v zapisku ---------- */
async function narrMount(body) {
  if (!narrUsable() && !(NARR.cur && NARR.cur.id === N.note.id)) return;
  const d = document.createElement('div'); d.className = 'narr'; d.id = 'narr-bar'; body.prepend(d);
  const id = N.note.id;
  if (!NARR.cur || NARR.cur.id !== id) { NARR.cur = { id, meta: null, loading: true }; narrUi(); try { const m = await DB.kv('narrm:' + id); if (N.note && N.note.id === id) NARR.cur = { id, meta: m || null }; } catch (e) { NARR.cur = { id, meta: null }; } }
  narrUi();
}
function narrUi(light) {
  const bar = $('#narr-bar'), n = N.note; if (!bar || !n) return;
  const id = n.id, g = NARR.gen && NARR.gen.id === id ? NARR.gen : null, queued = NARR.q.some(x => x.id === id);
  if (g && light) { const pg = $('#nr-pg i', bar), tx = $('#nr-pt', bar); if (pg) { pg.style.width = Math.round(g.pct * 100) + '%'; if (tx) tx.textContent = Math.round(g.pct * 100) + ' %' + (g.eta > 4000 ? ' · še približno ' + (g.eta > 90000 ? Math.round(g.eta / 60000) + ' min' : Math.round(g.eta / 1000) + ' s') : ''); return; } }
  const meta = NARR.cur && NARR.cur.id === id ? NARR.cur.meta : null, loading = NARR.cur && NARR.cur.id === id && NARR.cur.loading;
  const hdr = '<div class="nr-h">' + ic('headphones') + '<span>Zvočna verzija</span><span class="sp"></span>';
  if (g || queued) {
    bar.innerHTML = hdr + '</div><div class="nr-sub" id="nr-st">' + esc(g ? g.stage : 'V vrsti …') + '</div>' + (g ? '<div class="nr-pg" id="nr-pg"><i style="width:' + Math.round(g.pct * 100) + '%"></i></div><div class="nr-time"><span id="nr-pt">' + Math.round(g.pct * 100) + ' %</span></div>' : '') + '<div class="nr-row" style="justify-content:flex-end"><button class="sbtn sm" id="nr-x">Prekliči</button></div>';
    $('#nr-x', bar).onclick = () => narrCancel(id); return;
  }
  if (loading) { bar.innerHTML = hdr + '</div>'; return; }
  if (meta) {
    const stale = meta.h !== narrHash(n), a = NARR.au, mine = a && NARR.playId === id, pos = mine ? a.currentTime : 0, playing = mine && !a.paused;
    bar.innerHTML = hdr + '<button class="ibtn" id="nr-more" aria-label="Več">⋯</button></div>' +
      '<div class="nr-row"><button class="nr-play" id="nr-play">' + ic(playing ? 'pause' : 'play') + '</button><div class="nr-mid"><input type="range" id="nr-seek" min="0" max="' + meta.dur.toFixed(2) + '" step="0.1" value="' + pos + '"><div class="nr-time"><span id="nr-t">' + narrT(pos) + '</span><span>' + narrT(meta.dur) + '</span></div></div><button class="sbtn sm" id="nr-sp">' + NARR.speed + '×</button></div>' +
      (stale ? '<div class="nr-stale">Zapiski so se spremenili.<button class="sbtn sm acc" id="nr-upd">Posodobi</button></div>' : '') +
      (NARR.err && NARR.err.id === id ? '<div class="nr-err">Priprava ni uspela: ' + esc(NARR.err.msg) + '</div>' : '');
    $('#nr-play', bar).onclick = () => narrPlay();
    $('#nr-seek', bar).oninput = e => { const au = narrAu(); if (NARR.playId === id) au.currentTime = +e.target.value; $('#nr-t', bar).textContent = narrT(+e.target.value); };
    $('#nr-sp', bar).onclick = () => { const L = [1, 1.25, 1.5, 0.85]; NARR.speed = L[(L.indexOf(NARR.speed) + 1) % L.length]; const au = narrAu(); au.defaultPlaybackRate = NARR.speed; au.playbackRate = NARR.speed; $('#nr-sp', bar).textContent = NARR.speed + '×'; };
    $('#nr-more', bar).onclick = () => menu([
      { t: 'Shrani zvočno datoteko (WAV)', fn: async () => { const ab = await DB.kv('narr:' + id); if (ab) await saveBlob(wavBlob(new Pcm(meta.rate, new Int16Array(ab))), safeName(n.title || 'zapisek') + ' (zvočno).wav', 'audio/wav'); } },
      { t: 'Naredi znova', fn: () => narrQueue(id, { ai: S.narrAi !== false && !!aiProv() }) },
      { t: 'Izbriši zvočno verzijo', cls: 'danger', fn: async () => { narrPause(); if (NARR.playId === id) narrReset(); await DB.delKv('narr:' + id); await DB.delKv('narrm:' + id); NARR.cur = { id, meta: null }; narrUi(); } }
    ]);
    const u = $('#nr-upd', bar); if (u) u.onclick = () => narrQueue(id, { ai: S.narrAi !== false && !!aiProv() });
    return;
  }
  const hasKey = !!aiProv();
  bar.innerHTML = hdr + '</div><div class="nr-sub">Zapiske pretvori v eno tekočo zvočno datoteko. Nato samo pritisneš predvajaj.</div><button class="sbtn acc wide" id="nr-make">' + ic('headphones') + ' Naredi zvočno verzijo</button>' +
    (hasKey ? '<label class="chk"><input type="checkbox" id="nr-ai" ' + (S.narrAi !== false ? 'checked' : '') + '><span>AI besedilo naredi bolj tekoče</span></label>' : '') +
    (NARR.err && NARR.err.id === id ? '<div class="nr-err">Priprava ni uspela: ' + esc(NARR.err.msg) + '</div>' : '');
  const ai = $('#nr-ai', bar); if (ai) ai.onchange = () => { S.narrAi = ai.checked; saveS(); };
  $('#nr-make', bar).onclick = () => narrQueue(id, { ai: S.narrAi !== false && hasKey });
}
