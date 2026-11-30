/* ================= Dodaj gradivo obstoječemu zapisku (slike, posnetek, besedilo) ================= */
const AM_RULES = 'Spodaj so OBSTOJEČI ZAPISKI v Markdownu in NOVO GRADIVO. Zapiske dopolni z novim gradivom.\nPravila:\n- Ohrani vse obstoječe zapiske in njihovo obliko; ničesar ne briši in ne skrajšuj.\n- Novo vsebino vključi na ustrezna mesta (pod obstoječe podnaslove) ali jo dodaj v nov razdelek, če se ne ujema. Ničesar ne podvajaj.\n- Ničesar ne izmišljaj. Če so v zapiskih povzetek, ključni pojmi ali vprašanja za ponavljanje, jih posodobi tako, da zajamejo tudi novo gradivo.\n- Vrni CELOTNE zapiske v Markdownu (začni z naslovom #), brez uvoda in komentarjev.';
function addMatMenu() {
  if (!aiGuard()) return;
  listDlg('Dodaj gradivo', [
    { t: 'Fotografiraj strani', s: 'nove strani zapiskov', fn: () => camOpen(f => addMat({ imgs: f })) },
    { t: 'Fotografije iz galerije', s: 'do 20 slik', fn: async () => { const f = await pickFile('image/*', true); if (f.length) addMat({ imgs: f }); } },
    { t: 'Posnetek (govor)', s: 'izbereš med svojimi posnetki', fn: addMatRec },
    { t: 'Prilepi besedilo', s: 'npr. iz učbenika ali spletne strani', fn: addMatText }
  ], 'Prekliči');
}
async function addMatRec() {
  const all = (await DB.all()).sort((a, b) => b.created - a.created);
  if (!all.length) { toast('Najprej posnemi kaj v zavihku Posnetki.'); return; }
  listDlg('Izberi posnetek', all.slice(0, 40).map(m => ({ t: m.name, s: dstr(m.created) + ' · ' + fmt(m.dur, false) + (m.tr ? ' · prepisano' : ''), fn: () => addMat({ rec: m }) })), 'Prekliči');
}
function addMatText() {
  const ta = document.createElement('textarea'); ta.className = 'txt'; ta.id = 'am-ta'; ta.rows = 8; ta.placeholder = 'Prilepi besedilo, ki naj se doda zapisku …';
  dlg('Prilepi besedilo', ta, [{ t: 'Prekliči' }, { t: 'Naprej', fn: () => { const v = ta.value.trim(); if (v.length < 10) { toast('Besedilo je prekratko.'); return; } addMat({ text: v }); } }]);
  setTimeout(() => ta.focus(), 80);
}
function addMatDlg(title) {
  return new Promise(res => {
    const w = document.createElement('div');
    w.innerHTML = `<label class="l">Kako dodam?</label><select class="txt" id="am-mode"><option value="merge">Dopolni zapiske (AI združi staro in novo)</option><option value="append">Dodaj na konec kot nov del</option></select>
      <label class="l">Dodatno navodilo (neobvezno)</label><input class="txt" id="am-extra" placeholder="npr. to je iz druge ure">
      <p class="hint" style="text-align:left;padding:10px 0 0">Gradivo in zapiski se pošljejo Googlu (Gemini). Ne pošiljaj občutljivih podatkov. Če ti rezultat ni všeč: ✨ AI → Razveljavi.</p>`;
    dlg(title, w, [{ t: 'Prekliči', fn: () => res(null) }, { t: 'Dodaj', fn: () => res({ mode: $('#am-mode', w).value, extra: $('#am-extra', w).value.trim() }) }], { onCancel: () => res(null) });
  });
}
async function addMat(src) {
  const n = N.note; if (!n || !aiGuard()) return;
  let imgsIn = src.imgs;
  if (imgsIn && imgsIn.length > 20) { toast('Uporabljenih bo prvih 20 strani.'); imgsIn = imgsIn.slice(0, 20); }
  const o = await addMatDlg(src.imgs ? 'Dodaj ' + pl(imgsIn.length, 'stran', 'strani', 'strani', 'strani') : src.rec ? 'Dodaj posnetek' : 'Dodaj besedilo'); if (!o) return;
  const ui = busy('Pripravljam gradivo …');
  try {
    await saveNoteNow();
    let text = '', imgs = null, thumbs = [], tr = '';
    if (imgsIn) { const pr = await imgPrepMany(imgsIn, ui); imgs = pr.map(p => p.b64); thumbs = pr.map(p => p.thumb); }
    else if (src.rec) {
      const rec = src.rec, parts = [], anch = []; tr = rec.tr || '';
      if (!tr) { const ab = await DB.pcm(rec.id); if (!ab) throw new Error('Posnetka ni mogoče naložiti.'); tr = await transcribePcm(new Pcm(rec.rate, new Int16Array(ab)), ui, parts, anch); if (tr.trim()) { rec.tr = tr; rec.trA = anch; await DB.put(rec); } }
      else ui.set('Uporabljam že shranjen prepis …');
      if (!tr.trim()) throw new AIError('V posnetku nisem zaznala govora.', 'empty');
      text = tr;
    } else text = src.text;
    const old = (n.md || '').trim(), mat = imgs ? { imgs } : { text };
    let md;
    if (!old) { ui.set('Pišem zapiske …'); md = await aiNotes({ style: S.style || 'study', lang: noteLang(n), extra: o.extra, ...mat, signal: ui.signal }); }
    else if (o.mode === 'append') {
      ui.set('Pišem nov del zapiskov …');
      const add = await aiNotes({ style: S.style || 'study', lang: noteLang(n), extra: o.extra, ...mat, signal: ui.signal });
      md = n.md.trimEnd() + '\n\n## ' + ({ it: 'Materiale aggiunto', en: 'Added material' }[noteLang(n)] || 'Dodano gradivo') + ' (' + dstr(Date.now()) + ')\n\n' + add.replace(/^\s*#\s[^\n]*\n+/, '').trim() + '\n';
    } else {
      ui.set('AI združuje zapiske …');
      const head = AM_RULES + (o.extra ? '\nDodatno navodilo uporabnika: ' + o.extra : '') + '\n\n=== OBSTOJEČI ZAPISKI ===\n' + n.md + '\n\n=== NOVO GRADIVO ===\n';
      const parts = imgs
        ? [{ text: head + '(fotografije strani zapiskov, po vrstnem redu; najprej natančno preberi vso vsebino, tudi ročno pisavo in tabele; skice opiši v oklepaju)' }, ...imgs.map(b64 => ({ mime: 'image/jpeg', b64 }))]
        : [{ text: head + text }];
      md = cleanMd(await aiCall(parts, { sys: aiSys(noteLang(n)), signal: ui.signal }));
      if (md.length < n.md.length * 0.6) throw new AIError('AI je zapiske preveč skrajšal, zato jih nisem spremenila. Poskusi »Dodaj na konec kot nov del«.', 'api');
    }
    const bg = ui.end();
    setMd(n, md, bg, t => {
      if (thumbs.length) t.imgs = (t.imgs || []).concat(thumbs).slice(-40);
      if (tr && !(t.transcript || '').includes(tr.slice(0, 200))) t.transcript = (t.transcript ? t.transcript.trimEnd() + '\n\n' : '') + tr;
    });
    jobSay(bg, 'Gradivo je dodano. Razveljavi: ✨ AI → Razveljavi.', '#note/' + n.id, false, 4500);
  } catch (e) { const bg = ui.end(); aiFail(e, '', bg); }
}
