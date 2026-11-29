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
const NARR_SHORT = 'Spodaj so zapiski v Markdownu. Napiši ZGOŠČENO različico za poslušanje, ki jo bo prebral umetni glas v slovenščini.\nPravila:\n- Največ 700 besed (približno 5 minut govora). Ohrani najpomembnejše pojme, definicije, pravila in ključna dejstva; opusti podrobnosti in daljše primere.\n- Ničesar ne izmišljaj. Ohrani vrstni red tem.\n- Brez Markdown oznak, alinej, tabel in posebnih znakov: vse naj bodo tekoče, kratke povedi (do 25 besed) z naravnimi prehodi. Odstavke loči s prazno vrstico.\n- Okrajšave in znake napiši z besedami (npr. → na primer, % → odstotkov).\n- Brez uvoda in zaključka tipa »Tukaj je besedilo«. Vrni SAMO besedilo za poslušanje.\n\n=== ZAPISKI ===\n';
const narrWords = md => (String(md || '').match(/\S+/g) || []).length;
const narrRtf = () => S.narrRtf > 0 ? S.narrRtf : (window.Android ? 1.2 : 0.3);   // sekund računanja na sekundo govora (izmerjeno na tej napravi)
const narrMins = md => narrWords(ttsClean(md)) / 145;
function narrDur(min) { min = Math.max(0, min); if (min < 1) return 'manj kot minuto'; if (min < 90) return 'približno ' + Math.round(min) + ' min'; return 'približno ' + Math.floor(min / 60) + ' h ' + Math.round(min % 60) + ' min'; }
const narrNow = () => NARR.clock ? NARR.clock() : Date.now();
const narrWork = (on, txt) => { WK.narr = !!on; workSync(txt || 'Priprava zvoka …'); };
/* brez AI: samo razdelek Povzetek (če ga je), sicer prvih 700 besed */
function narrShortFallback(md) {
  const m = String(md).match(/^##\s*Povzetek[^\n]*\n([\s\S]*?)(?=\n#{1,2}\s|$)/mi), t = ttsClean(m && m[1].trim().length > 80 ? m[1] : md).trim(), w = t.split(/\s+/);
  return w.length > 700 ? w.slice(0, 700).join(' ') + '.' : t;
}
/* AI: zapiske preoblikuje v tekoč govorjeni jezik (cela: po delih; skrajšana: ena zahteva) */
async function narrAiText(md, g, len) {
  if (len === 'short') {
    g.stage = 'AI piše skrajšano besedilo za poslušanje …'; narrUi();
    return cleanMd(await aiCall([{ text: NARR_SHORT + String(md).slice(0, 60000) }], { sys: NARR_SYS, signal: g.ctl.signal, fast: true, temp: 0.3 })).replace(/[*_`#>|]+/g, ' ');
  }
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
const NARR_BATCH = 30;   // toliko kosov se shrani naenkrat (kontrolna točka za nadaljevanje)
/* ck: { done: [Int16Array] že narejeni kosi s prejšnjega zagona, save(items) } */
function narrSynth(segs, g, ck) {
  return new Promise((res, rej) => {
    const sig = g.ctl.signal, abort = () => { try { if (PV.w) PV.w.postMessage({ t: 'stop' }); } catch (e) { } PV.h = null; rej(new DOMException('Preklicano', 'AbortError')); };
    if (sig.aborted) return abort();
    sig.addEventListener('abort', abort, { once: true });   // preklic velja tudi med nalaganjem glasu
    pvEnsure().then(() => {
      if (sig.aborted) return;
      const id = ++TTS.tok, total = segs.length, parts = new Array(total), W = segs.map(s => s.t.length), sumW = W.reduce((a, b) => a + b, 0) || 1;
      const k0 = ck && ck.done ? ck.done.length : 0, pend = [];
      let got = k0, done = 0, run = 0, runSec = 0, rate = PV.rate, lastNote = -1, aud = 0, saving = Promise.resolve(); const t0 = narrNow();
      for (let k = 0; k < k0; k++) { parts[k] = ck.done[k]; done += W[k]; aud += ck.done[k].length + Math.round(segs[k].p * rate); }
      g.cnt = k0; g.aud = aud / rate;
      g.snap = () => {   // že pripravljeni del zvoka (za poslušanje med pripravo)
        let n = 0; for (let k = 0; k < got; k++) n += (parts[k] ? parts[k].length : 0) + Math.round(segs[k].p * rate);
        const out = new Int16Array(n); let o = 0; for (let k = 0; k < got; k++) { if (parts[k]) { out.set(parts[k], o); o += parts[k].length; } o += Math.round(segs[k].p * rate); }
        return { rate, i16: out };
      };
      const done0 = done;
      g.flush = () => { if (!ck || !pend.length) return saving; const items = pend.splice(0); saving = saving.then(() => ck.save(items, got, done / sumW)).catch(() => { }); return saving; };
      const finish = () => {
        PV.h = null; let n = 0; segs.forEach((s, k) => { n += (parts[k] ? parts[k].length : 0) + Math.round(s.p * rate); });
        const out = new Int16Array(n); let o = 0; segs.forEach((s, k) => { if (parts[k]) { out.set(parts[k], o); o += parts[k].length; } o += Math.round(s.p * rate); });
        const tl = []; let o2 = 0;   // kdaj se v zvoku govor posameznega kosa začne in konča (za rumeno označevanje besed)
        segs.forEach((s, k) => { const pk = parts[k], sp = hlSpeech(pk, rate); tl.push([Math.round((o2 / rate + sp[0]) * 100) / 100, Math.round((o2 / rate + sp[1]) * 100) / 100]); o2 += (pk ? pk.length : 0) + Math.round(s.p * rate); });
        res({ rate, i16: out, tl, segs: segs.map(s => [s.t, s.p >= 0.5 ? 1 : 0]) });
      };
      if (k0 >= total) return finish();
      PV.h = m => {
        if (m.id !== id) return;
        const k = k0 + m.k;
        if (m.t === 'pcm') {
          rate = m.rate || rate; got++; run++; done += W[k] || 0;
          let i16 = new Int16Array(0);
          if (m.f) { const f = m.f; i16 = new Int16Array(f.length); for (let i = 0; i < f.length; i++) { const v = f[i] < -1 ? -1 : f[i] > 1 ? 1 : f[i]; i16[i] = v < 0 ? v * 32768 : v * 32767; } runSec += f.length / rate; }
          parts[k] = i16; pend.push(i16); aud += i16.length + Math.round(segs[k].p * rate); g.cnt = got; g.aud = aud / rate;
          const el = narrNow() - t0, frac = (done - done0) / Math.max(1, sumW - done0);
          g.pct = done / sumW; g.eta = run >= 3 && frac > 0.01 ? el / frac * (1 - frac) : 0;
          if (run >= 8 && runSec > 5) g.rtf = el / 1000 / runSec;
          narrUi(true); const st = Math.floor(g.pct * 20); if (st !== lastNote) { lastNote = st; narrWork(true, 'Priprava zvoka: ' + Math.round(g.pct * 100) + ' %'); }
          if (pend.length >= NARR_BATCH) g.flush();
          try { PV.w.postMessage({ t: 'allow', id, n: m.k + 8 }); } catch (e) { }
          if (got === total) finish();
        } else if (m.t === 'err') { PV.h = null; rej(new Error(m.msg)); }
      };
      PV.w.postMessage({ t: 'say', id, sents: segs.slice(k0).map(s => s.t), mode: 'rms' });
    }).catch(rej);
  });
}

/* ---------- vrsta in priprava ---------- */
function narrAuto(n) {
  if (!n || !n.md || n.md.trim().length < 60 || S.narrAuto === false || !narrUsable()) return;
  narrQueue(n.id, { ai: S.narrAi !== false && !!aiProv(), auto: true, len: 'full' });   // vedno cela verzija: vse iz zapiskov, enaka kakovost
}
function narrQueue(id, o) {
  if (NARR.gen && NARR.gen.id === id) return;
  NARR.err = null; const k = NARR.q.findIndex(x => x.id === id); if (k >= 0) NARR.q.splice(k, 1);
  NARR.q.push({ id, len: 'full', ...o }); narrUi(); if (!NARR.gen) narrNext();
}
async function narrCkLoad(id, h) {
  const m = await DB.kv('narrpm:' + id); if (!m || m.h !== h) return null;
  const done = [];
  for (let b = 0; b < m.nb; b++) { const r = await DB.kv('narrp:' + id + ':' + String(b).padStart(4, '0')); if (!r) return null; let o = 0; r.lens.forEach(l => { done.push(new Int16Array(r.ab, o * 2, l)); o += l; }); }
  return { m, done };
}
async function narrCkClear(id) { await DB.delKvPrefix('narrp:' + id + ':'); await DB.delKv('narrpm:' + id); if (NARR.ck && NARR.ck.id === id) NARR.ck = null; }
async function narrNext() {
  if (NARR.gen) return; const job = NARR.q.shift(); if (!job) return;
  const g = NARR.gen = { id: job.id, pct: 0, eta: 0, stage: 'Pripravljam …', ctl: new AbortController(), auto: !!job.auto, len: job.len, rtf: 0 };
  narrUi(); narrWork(true, 'Pripravljam zvočno verzijo …');
  try {
    if (N.note && N.note.id === job.id) await saveNoteNow();
    const n = (N.note && N.note.id === job.id) ? N.note : await DB.note(job.id);
    if (!n || !n.md) throw new Error('Zapisek je prazen.');
    const h = narrHash(n) + '|' + job.len;
    let text = null, ai = false, done = [], resumed = null;
    if (job.resume) resumed = await narrCkLoad(n.id, h); else await narrCkClear(n.id);
    if (resumed) { text = resumed.m.script; ai = resumed.m.ai; done = resumed.done; }
    else {
      if (job.ai && aiProv()) {
        try { const t = await narrAiText(n.md, g, job.len); if (t.trim().length >= (job.len === 'short' ? 200 : 0.3 * ttsClean(n.md).length)) { text = t; ai = true; } else if (!g.auto) toast('AI je besedilo preveč skrajšal; uporabljam izvirne zapiske.', 3500); }
        catch (e) { if (e && e.name === 'AbortError') throw e; if (!g.auto) toast('AI besedila ni naredil (' + ((e && e.message) || 'napaka') + '). Uporabljam izvirne zapiske.', 4500); }
      }
      if (text == null) text = job.len === 'short' ? narrShortFallback(n.md) : ttsClean(n.md);
    }
    const segs = narrSegs(narrNorm(text)); if (!segs.length) throw new Error('V zapisku ni besedila za branje.');
    if (done.length > segs.length) done = [];
    let nb = resumed ? resumed.m.nb : 0;
    const ck = {
      done,
      async save(items, k, pct) {
        const lens = items.map(x => x.length), buf = new Int16Array(lens.reduce((a, b) => a + b, 0)); let o = 0; items.forEach(x => { buf.set(x, o); o += x.length; });
        await DB.setKv('narrp:' + n.id + ':' + String(nb).padStart(4, '0'), { lens, ab: buf.buffer }); nb++;
        await DB.setKv('narrpm:' + n.id, { h, len: job.len, ai, script: text, nb, k, pct, ts: Date.now() });
      }
    };
    g.stage = done.length ? 'Nadaljujem pripravo glasu …' : 'Pripravljam glas …'; g.pct = done.length ? done.reduce((a, x, i) => a + segs[i].t.length, 0) / (segs.reduce((a, x) => a + x.t.length, 0) || 1) : 0; narrUi();
    let r;
    try { r = await narrSynth(segs, g, ck); }
    catch (e) { try { if (g.flush) await g.flush(); } catch (x) { } throw e; }
    const dur = r.i16.length / r.rate, ab = r.i16.buffer, meta = { h: narrHash(n), ai, len: job.len, rate: r.rate, dur, ts: Date.now(), bytes: ab.byteLength, segs: r.segs, tl: r.tl };
    await DB.setKv('narr:' + n.id, ab); await DB.setKv('narrm:' + n.id, meta); await narrCkClear(n.id);
    if (NARR.playId === n.id) { narrPause(); narrReset(); }
    if (String(NARR.playId) === 'part:' + n.id) { NARR.resumeAt = NARR.au && !isNaN(NARR.au.currentTime) ? NARR.au.currentTime : (NARR.partPos || 0); narrReset(); }
    NARR.partPos = 0;
    NARR.cur = { id: n.id, meta };
    if (!g.auto || (N.note && N.note.id === n.id)) toast('Zvočna verzija je pripravljena.', 2500);
  } catch (e) {
    if (!(e && e.name === 'AbortError')) NARR.err = { id: job.id, msg: (e && e.message) || 'neznana napaka' };
  } finally {
    if (g.rtf > 0) { S.narrRtf = Math.max(0.02, Math.round(g.rtf * 100) / 100); try { saveS(); } catch (e) { } }   // zapomni si hitrost te naprave
    NARR.gen = null; narrWork(false);
    try { const m = await DB.kv('narrpm:' + job.id); NARR.ck = m ? { id: job.id, h: m.h, len: m.len, ai: m.ai, pct: m.pct } : (NARR.ck && NARR.ck.id === job.id ? null : NARR.ck); } catch (e) { }
    narrUi(); narrNext();
  }
}
function narrCancel(id) { const k = NARR.q.findIndex(x => x.id === id); if (k >= 0) NARR.q.splice(k, 1); if (NARR.gen && NARR.gen.id === id) NARR.gen.ctl.abort(); narrUi(); }

/* iOS: predvajanje se mora začeti sinhrono ob dotiku. Tiha datoteka odklene element, da se kasneje (po branju iz baze) lahko predvaja */
let NARR_SIL = null;
function narrUnlock(a) {
  if (a.__unl) return; a.__unl = true;
  try { NARR_SIL = NARR_SIL || URL.createObjectURL(wavBlob(new Pcm(8000, new Int16Array(800)))); a.src = NARR_SIL; const p = a.play(); if (p && p.catch) p.catch(() => { }); } catch (e) { }
}
/* ---------- poslušanje že pripravljenega dela med pripravo ---------- */
function narrPartPlay() {
  const g = NARR.gen; if (!g || !g.snap) return; const a = narrAu(); narrUnlock(a);
  if (NARR.partOn && NARR.playId === 'part:' + g.id) { if (!a.paused) { a.pause(); return; } }
  const s = g.snap(), pos = NARR.partPos || 0;
  if (!s.i16.length) { toast('Še ni dovolj pripravljenega.'); return; }
  narrReset(); NARR.partOn = true; NARR.playId = 'part:' + g.id; NARR.partDur = s.i16.length / s.rate;
  NARR.url = URL.createObjectURL(wavBlob(new Pcm(s.rate, s.i16))); a.src = NARR.url; a.defaultPlaybackRate = NARR.speed; a.playbackRate = NARR.speed;
  a.addEventListener('loadedmetadata', () => { try { a.currentTime = Math.min(pos, Math.max(0, NARR.partDur - 0.3)); } catch (e) { } a.play().catch(() => { }); }, { once: true });
  narrUi();
}
function narrPartEnd() {   // konec pripravljenega dela: če je medtem nastalo več zvoka, nadaljuj
  const a = NARR.au, g = NARR.gen; if (!a || !String(NARR.playId).startsWith('part:')) return;
  NARR.partPos = a.currentTime;
  if (g && g.snap && g.aud > NARR.partDur + 1.5) { NARR.partPos = NARR.partDur; narrPartPlay(); } else narrUi();
}

/* ---------- predvajalnik ---------- */
function narrAu() {
  if (NARR.au) return NARR.au;
  const a = NARR.au = new Audio(); a.preload = 'auto'; try { a.preservesPitch = true; a.webkitPreservesPitch = true; } catch (e) { }
  a.addEventListener('timeupdate', () => narrTick());
  ['play', 'pause', 'ended'].forEach(ev => a.addEventListener(ev, () => {
    if (ev === 'play') { try { audio.pause(); } catch (e) { } try { ttsCancel(); ttsOn = false; updTts(); try { hlEnd(); } catch (e) { } } catch (e) { } }
    if (NARR.kw) { if (ev === 'play') { if (!NARR.kwRaf) NARR.kwRaf = requestAnimationFrame(narrKwLoop); } else narrKw(); }
    if (String(NARR.playId).startsWith('part:')) { if (ev === 'ended') narrPartEnd(); else { if (ev === 'pause') NARR.partPos = a.currentTime; narrUi(); } return; }
    narrTick(true);
  }));
  return a;
}
function narrReset() { const a = NARR.au; if (a) { a.pause(); a.removeAttribute('src'); try { a.load(); } catch (e) { } } if (NARR.url) URL.revokeObjectURL(NARR.url); NARR.url = null; NARR.playId = null; NARR.partOn = false; }
function narrPause() { if (NARR.au && !NARR.au.paused) NARR.au.pause(); }
async function narrPlay() {
  const id = N.note.id, a = narrAu(); narrUnlock(a);
  if (NARR.playId !== id) {
    narrReset(); const ab = await DB.kv('narr:' + id), m = NARR.cur && NARR.cur.id === id && NARR.cur.meta;
    if (!ab || !m) { toast('Zvočne verzije ni mogoče naložiti.'); return; }
    NARR.url = URL.createObjectURL(wavBlob(new Pcm(m.rate, new Int16Array(ab)))); a.src = NARR.url; NARR.playId = id; a.defaultPlaybackRate = NARR.speed; a.playbackRate = NARR.speed;
    if (NARR.resumeAt > 1) { const at = NARR.resumeAt; NARR.resumeAt = 0; a.addEventListener('loadedmetadata', () => { try { a.currentTime = at; } catch (e) { } }, { once: true }); }   // nadaljuj tam, kjer si končal med pripravo
    try { if ('mediaSession' in navigator) navigator.mediaSession.metadata = new MediaMetadata({ title: N.note.title || 'Zapisek', artist: 'SnemalniZapiski' }); } catch (e) { }
  }
  if (a.paused) { try { await a.play(); } catch (e) { toast('Predvajanje ni uspelo.'); } } else a.pause();
}
/* besedilo zvočne verzije: rumeno označena je beseda, ki se predvaja; dotik besede skoči nanjo */
function narrTxtBuild(meta, id) {
  NARR.kw = null;
  if (!meta.segs || !meta.tl || meta.segs.length !== meta.tl.length || S.narrTxt === false) return null;
  const box = document.createElement('div'); box.className = 'nr-txt'; box.id = 'nr-txt';
  const els = [], times = []; let p = null;
  meta.segs.forEach(([t, par], k) => {
    p = p || document.createElement('p');
    const tk = hlToks(t), tt = hlTimes(t, meta.tl[k][0], meta.tl[k][1]); let last = 0;
    tk.forEach((w, i) => {
      if (w.s > last) p.append(t.slice(last, w.s));
      const sp = document.createElement('span'); sp.className = 'kw'; sp.textContent = w.w; sp.dataset.i = els.length; p.append(sp); els.push(sp); times.push(tt[i]); last = w.s + w.w.length;
    });
    if (last < t.length) p.append(t.slice(last));
    p.append(' ');
    if (par || k === meta.segs.length - 1) { box.append(p); p = null; }
  });
  if (!els.length) return null;
  box.style.position = 'relative';
  const k = NARR.kw = { id, box, els, t: Float64Array.from(times), cur: -1, userT: 0 };
  ['wheel', 'touchstart'].forEach(ev => box.addEventListener(ev, () => { k.userT = Date.now(); }, { passive: true }));
  box.onclick = e => { const sp = e.target.closest ? e.target.closest('.kw') : null; if (sp) narrSeekWord(+sp.dataset.i); };
  return box;
}
async function narrSeekWord(i) {
  const k = NARR.kw; if (!k || !N.note) return;
  try { if (NARR.playId !== k.id) await narrPlay(); const a = narrAu(); a.currentTime = k.t[i]; if (a.paused) await a.play(); } catch (e) { }
  narrKw();
}
function narrKw() {
  const k = NARR.kw, a = NARR.au; if (!k || !a || !k.box.isConnected || NARR.playId !== k.id) return;
  const i = hlFind(k.t, a.currentTime + 0.04); if (i === k.cur) return;
  const pv = k.els[k.cur]; if (pv) pv.classList.remove('on');
  const e = k.els[i]; if (!e) return; e.classList.add('on'); k.cur = i;
  const b = k.box; if (Date.now() - k.userT < 4000) return;
  if (e.offsetTop < b.scrollTop + 16 || e.offsetTop + e.offsetHeight > b.scrollTop + b.clientHeight - 16) { try { b.scrollTo({ top: Math.max(0, e.offsetTop - b.clientHeight * 0.35), behavior: 'smooth' }); } catch (x) { b.scrollTop = Math.max(0, e.offsetTop - b.clientHeight * 0.35); } }
}
function narrKwLoop() { NARR.kwRaf = 0; narrKw(); const a = NARR.au; if (a && !a.paused && NARR.kw) NARR.kwRaf = requestAnimationFrame(narrKwLoop); }
function narrTick(full) {
  narrKw();
  const a = NARR.au, bar = $('#narr-bar'); if (!bar || !a || NARR.playId !== (N.note && N.note.id)) { if (full && bar) narrUi(); return; }
  const sk = $('#nr-seek', bar), t = $('#nr-t', bar); if (sk && document.activeElement !== sk) sk.value = a.currentTime; if (t) t.textContent = narrT(a.currentTime);
  if (full) { const b = $('#nr-play', bar); if (b) { b.innerHTML = ic(a.paused ? 'play' : 'pause'); b.setAttribute('aria-label', a.paused ? 'Predvajaj' : 'Premor'); } }
}

/* ---------- vmesnik v zapisku ---------- */
async function narrMount(body) {
  if (!narrUsable() && !(NARR.cur && NARR.cur.id === N.note.id)) return;
  const d = document.createElement('div'); d.className = 'narr'; d.id = 'narr-bar'; body.prepend(d);
  const id = N.note.id;
  if (!NARR.cur || NARR.cur.id !== id) {
    NARR.cur = { id, meta: null, loading: true }; narrUi();
    try { const m = await DB.kv('narrm:' + id), c = await DB.kv('narrpm:' + id); if (N.note && N.note.id === id) { NARR.cur = { id, meta: m || null }; NARR.ck = c ? { id, h: c.h, len: c.len, ai: c.ai, pct: c.pct } : null; } } catch (e) { NARR.cur = { id, meta: null }; }
  }
  narrUi();
}
function narrUi(light) {
  const bar = $('#narr-bar'), n = N.note; if (!bar || !n) return;
  const id = n.id, g = NARR.gen && NARR.gen.id === id ? NARR.gen : null, queued = NARR.q.some(x => x.id === id);
  if (g && light) {
    const pg = $('#nr-pg i', bar), tx = $('#nr-pt', bar), pa = $('#nr-pa', bar);
    if (pg && (!g.snap || g.cnt < 6 || $('#nr-part', bar))) { pg.style.width = Math.round(g.pct * 100) + '%'; if (tx) tx.textContent = Math.round(g.pct * 100) + ' %' + (g.eta > 4000 ? ' · še ' + narrDur(g.eta / 60000) : ''); if (pa) pa.textContent = 'Pripravljeno za poslušanje: ' + narrT(g.aud); return; }
  }
  const meta = NARR.cur && NARR.cur.id === id ? NARR.cur.meta : null, loading = NARR.cur && NARR.cur.id === id && NARR.cur.loading;
  const hdr = (meta && meta.len === 'short' ? 'Zvočna verzija (skrajšana)' : 'Zvočna verzija');
  const head = '<div class="nr-h">' + ic('headphones') + '<span>' + hdr + '</span><span class="sp"></span>';
  const redo = (len, resume) => narrQueue(id, { ai: S.narrAi !== false && !!aiProv(), len, resume });
  if (g || queued) {
    bar.innerHTML = head + '</div><div class="nr-sub" id="nr-st">' + esc(g ? g.stage : 'V vrsti …') + '</div>' + (g ? '<div class="nr-pg" id="nr-pg"><i style="width:' + Math.round(g.pct * 100) + '%"></i></div><div class="nr-time"><span id="nr-pt">' + Math.round(g.pct * 100) + ' %</span></div>' + (g.snap && g.cnt >= 6 ? '<div class="nr-sub" id="nr-pa">Pripravljeno za poslušanje: ' + narrT(g.aud) + '</div><button class="sbtn acc wide" id="nr-part">' + ic(NARR.partOn && NARR.au && !NARR.au.paused ? 'pause' : 'play') + (NARR.partOn && NARR.au && !NARR.au.paused ? ' Premor' : ' Poslušaj pripravljeni del') + '</button>' : '') + (window.Android ? '<div class="nr-sub">Delo poteka tudi, če zaslon ugasneš ali zapustiš aplikacijo.</div>' : '') : '') + '<div class="nr-row" style="justify-content:flex-end"><button class="sbtn sm" id="nr-x">Prekliči</button></div>';
    $('#nr-x', bar).onclick = () => narrCancel(id);
    const pt = $('#nr-part', bar); if (pt) pt.onclick = () => narrPartPlay();
    return;
  }
  if (loading) { bar.innerHTML = head + '</div>'; return; }
  if (meta) {
    const stale = meta.h !== narrHash(n), a = NARR.au, mine = a && NARR.playId === id, pos = mine ? a.currentTime : 0, playing = mine && !a.paused;
    bar.innerHTML = head + '<button class="ibtn" id="nr-more" aria-label="Več">⋯</button></div>' +
      '<div class="nr-row"><button class="nr-play" id="nr-play">' + ic(playing ? 'pause' : 'play') + '</button><div class="nr-mid"><input type="range" id="nr-seek" min="0" max="' + meta.dur.toFixed(2) + '" step="0.1" value="' + pos + '"><div class="nr-time"><span id="nr-t">' + narrT(pos) + '</span><span>' + narrT(meta.dur) + '</span></div></div><button class="sbtn sm" id="nr-sp">' + NARR.speed + '×</button></div>' +
      (stale ? '<div class="nr-stale">Zapiski so se spremenili.<button class="sbtn sm acc" id="nr-upd">Posodobi</button></div>' : '') +
      (NARR.err && NARR.err.id === id ? '<div class="nr-err">Priprava ni uspela: ' + esc(NARR.err.msg) + '</div>' : '');
    $('#nr-play', bar).onclick = () => narrPlay();
    const tbox = narrTxtBuild(meta, id); if (tbox) { $('.nr-row', bar).after(tbox); narrKw(); }
    else if (!meta.segs) { const hn = document.createElement('div'); hn.className = 'nr-sub'; hn.textContent = 'Za rumeno označevanje besed izberi ⋯ in Naredi znova.'; $('.nr-row', bar).after(hn); }
    $('#nr-seek', bar).oninput = e => { const au = narrAu(); if (NARR.playId === id) au.currentTime = +e.target.value; $('#nr-t', bar).textContent = narrT(+e.target.value); narrKw(); };
    $('#nr-sp', bar).onclick = () => { const L = [1, 1.25, 1.5, 0.85]; NARR.speed = L[(L.indexOf(NARR.speed) + 1) % L.length]; const au = narrAu(); au.defaultPlaybackRate = NARR.speed; au.playbackRate = NARR.speed; $('#nr-sp', bar).textContent = NARR.speed + '×'; };
    $('#nr-more', bar).onclick = () => menu([
      { t: 'Shrani zvočno datoteko (WAV)', fn: async () => { const ab = await DB.kv('narr:' + id); if (ab) await saveBlob(wavBlob(new Pcm(meta.rate, new Int16Array(ab))), safeName(n.title || 'zapisek') + ' (zvočno).wav', 'audio/wav'); } },
      ...(meta.segs ? [{ t: S.narrTxt === false ? 'Pokaži besedilo' : 'Skrij besedilo', fn: () => { S.narrTxt = S.narrTxt === false; saveS(); narrUi(); } }] : []),
      meta.len === 'short' ? { t: 'Naredi celo verzijo', fn: () => redo('full') } : { t: 'Naredi skrajšano verzijo (okoli 5 min)', fn: () => redo('short') },
      { t: 'Naredi znova', fn: () => redo(meta.len || 'full') },
      { t: 'Izbriši zvočno verzijo', cls: 'danger', fn: async () => { narrPause(); if (NARR.playId === id) narrReset(); await DB.delKv('narr:' + id); await DB.delKv('narrm:' + id); NARR.cur = { id, meta: null }; narrUi(); } }
    ]);
    const u = $('#nr-upd', bar); if (u) u.onclick = () => redo(meta.len || 'full');
    return;
  }
  /* še ni zvočne verzije: ocena časa, izbira cela / skrajšana, nadaljevanje prekinjene priprave */
  const hasKey = !!aiProv(), mins = narrMins(n.md), rtf = narrRtf();
  const ck = NARR.ck && NARR.ck.id === id && NARR.ck.h === narrHash(n) + '|' + NARR.ck.len ? NARR.ck : null;
  let h = '';
  h += '<div class="nr-sub">Zapiske pretvori v eno tekočo zvočno datoteko. ' + (mins >= 1 ? 'Zapiski so dolgi okoli ' + Math.round(mins) + ' min govora. Priprava traja ' + narrDur(mins * rtf) + ' (ocena za ta telefon); pripravljen del lahko poslušaš že med pripravo.' : '') + '</div>';
  if (ck) h += '<button class="sbtn acc wide" id="nr-resume">' + ic('headphones') + ' Nadaljuj pripravo (' + Math.round((ck.pct || 0) * 100) + ' % je že narejeno)</button>';
  h += '<button class="sbtn acc wide" id="nr-make"' + (ck ? ' style="margin-top:8px"' : '') + '>' + ic('headphones') + (ck ? ' Začni znova' : ' Naredi zvočno verzijo') + '</button>';
  if (hasKey) h += '<label class="chk"><input type="checkbox" id="nr-ai" ' + (S.narrAi !== false ? 'checked' : '') + '><span>AI besedilo naredi bolj tekoče</span></label>';
  if (NARR.err && NARR.err.id === id) h += '<div class="nr-err">Priprava ni uspela: ' + esc(NARR.err.msg) + '</div>';
  bar.innerHTML = head + '</div>' + h;
  const ai = $('#nr-ai', bar); if (ai) ai.onchange = () => { S.narrAi = ai.checked; saveS(); };
  const go1 = (len, resume) => narrQueue(id, { ai: S.narrAi !== false && hasKey, len, resume });
  $('#nr-make', bar).onclick = () => go1('full');
  const rs = $('#nr-resume', bar); if (rs) rs.onclick = () => go1(ck.len || 'full', true);
}
