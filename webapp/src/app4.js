/* ================= zagon ================= */
window.onAndroidBack = () => {
  if (!$('#cam').hidden) { camBack(); return true; }
  if (!$('#ov').hidden) { if (!dlgModal) { const c = dlgCancel; closeDlg(); c && c(); } return true; }
  if (!$('#menu').hidden) { hideMenu(); return true; }
  return false;
};
(async function init() {
  paintIcons(); audioUI();
  await DB.open();
  if (!DB.ok) { const w = $('#list-warn'); w.hidden = false; w.textContent = 'Shranjevanje v brskalniku ni na voljo. Posnetki bodo ostali le, dokler je stran odprta. Odpri datoteko v Chromu z naslova file:///sdcard/Download/…'; }
  try { history.replaceState({ d: 0 }, '', location.hash || '#list'); } catch (e) { histOK = false; }
  hashNow = location.hash || '#list'; depth = 0;
  $$('#tabs button').forEach(b => {
    b.onclick = () => {
      if (WIDE() && b.dataset.tab !== 'ai' && cur !== 'list' && cur !== 'notes') { lastTab = b.dataset.tab; showScreens(); renderSide(); }
      else go('#' + b.dataset.tab, true);
    };
  });
  applyLayout();
  route(); showScreens(); requestAnimationFrame(frame);
  try { if (syOn()) setTimeout(() => syncNow(), 1200); } catch (e) { }
  /* začetni zaslon: vsaj kratek čas viden, nato zbledi (če se kaj zalomi, ga CSS po 7 s odstrani sam) */
  const sp = $('#splash'); if (sp) setTimeout(() => { sp.classList.add('out'); setTimeout(() => sp.remove(), 500); }, Math.max(0, 1000 - performance.now()));
})();

/* ===== bližnjice na tipkovnici (računalnik) ===== */
document.addEventListener('keydown', e => {
  if (e.ctrlKey || e.metaKey || e.altKey || document.getElementById('updwall')) return;
  const t = e.target, tag = (t && t.tagName) || '', k = e.key;
  const click = id => { const b = $(id); if (b && !b.disabled && b.offsetParent !== null) { b.click(); e.preventDefault(); return true; } return false; };
  if (k === 'Escape') {
    if (!$('#cam').hidden) { camBack(); return; }
    if (!$('#ov').hidden) { if (!dlgModal) { const c = dlgCancel; closeDlg(); c && c(); } return; }
    if (!$('#menu').hidden) { hideMenu(); return; }
    if (/INPUT|TEXTAREA|SELECT/.test(tag)) { t.blur(); return; }
    const bk = { rec: '#rec-back', play: '#pl-back', edit: '#ed-back', note: '#nt-back', cards: '#cd-back' }[cur];
    if (bk) click(bk);
    return;
  }
  if (/INPUT|TEXTAREA|SELECT|BUTTON/.test(tag) || (t && t.isContentEditable)) return;
  if (!$('#ov').hidden || !$('#menu').hidden || !$('#cam').hidden) return;
  if (cur === 'rec') {
    if (k === ' ') click('#rec-main'); else if (k === 'ArrowLeft') click('#rec-b5'); else if (k === 'ArrowRight') click('#rec-f5'); else if (k === 'b' || k === 'B') click('#rec-bm');
    return;
  }
  if (cur === 'play') {
    if (k === ' ') click('#pl-play'); else if (k === 'ArrowLeft') click('#pl-b5'); else if (k === 'ArrowRight') click('#pl-f5'); else if (k === 'b' || k === 'B') click('#pl-bm');
  } else if (cur === 'edit') {
    if (k === ' ') click('#ed-play');
  } else if (cur === 'cards') {
    if (k === ' ' || k === 'Enter') click('#cd-card'); else if (k === 'ArrowLeft') click('#cd-no'); else if (k === 'ArrowRight') click('#cd-yes');
  }
  const free = cur === 'list' || cur === 'notes' || cur === 'ai' || (WIDE() && (cur === 'play' || cur === 'note' || cur === 'cards'));
  if (free && (k === 'r' || k === 'R')) { e.preventDefault(); go('#rec'); }
  else if (free && (k === 'n' || k === 'N')) { e.preventDefault(); newBlankNote(); }
});
