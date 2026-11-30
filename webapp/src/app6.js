/* ================= prijazen začetek: profil na vidnem mestu, pomoč, hitri gumbi ================= */
const PROMO_LIST = ['Isti zapiski, kartice in pogovori z AI na telefonu in računalniku', 'Gemini ključ vpišeš samo enkrat, drugje je že vnesen', 'Varnostna kopija zapiskov v oblaku, če zamenjaš ali izgubiš telefon', 'Brezplačno in brez reklam'];
function updProf() {
  const on = syOn();
  $$('[data-prof]').forEach(b => {
    b.classList.toggle('in', on);
    const t = on ? 'Profil: ' + SY.st.email : 'Prijava / profil'; b.setAttribute('aria-label', t); b.title = t;
    b.onclick = () => accountDlg();
  });
}
function promoRender() {
  $$('[data-promo]').forEach(e => {
    const home = e.hasAttribute('data-home');
    if (!syCfg()) { e.hidden = true; return; }
    if (syOn()) {
      if (!home) { e.hidden = true; return; }
      e.hidden = false; e.className = 'promo in';
      e.innerHTML = '<p class="pin"><b></b><br><span class="hint" style="padding:0"></span></p><div class="prow"><button class="sbtn" data-p="sync">Sinhroniziraj zdaj</button><button class="sbtn" data-p="acc">Moj profil</button></div>';
      $('b', e).textContent = 'Prijavljen: ' + SY.st.email; $('span', e).textContent = syStatus();
    } else {
      if (!home && S.promoOff) { e.hidden = true; return; }
      e.hidden = false; e.className = 'promo';
      e.innerHTML = '<b class="pt">Ustvari brezplačen profil</b><ul>' + PROMO_LIST.map(x => '<li>' + esc(x) + '</li>').join('') + '</ul><div class="prow"><button class="sbtn acc" data-p="in">Prijava</button><button class="sbtn" data-p="up">Ustvari profil</button></div>' + (home ? '' : '<button class="px" data-p="x" aria-label="Skrij">×</button>');
    }
    e.onclick = ev => {
      const b = ev.target.closest && ev.target.closest('button'); if (!b) return; const k = b.dataset.p;
      if (k === 'x') { S.promoOff = true; saveS(); promoRender(); }
      else if (k === 'sync') { b.disabled = true; syncNow(true).then(() => { promoRender(); toast(SY.err || 'Sinhronizirano.', 2600); }); }
      else accountDlg(k === 'up' ? 'up' : undefined);
    };
  });
}
(function () { const o = syUi; syUi = function () { o(); try { updProf(); promoRender(); } catch (e) { } }; })();
const syLogout0 = syLogout; syLogout = function () { syLogout0(); try { updProf(); promoRender(); } catch (e) { } };

/* ---------- pomoč ---------- */
function helpDlg() {
  const w = document.createElement('div'); w.className = 'helpd';
  w.innerHTML = `
  <h3>Snemanje</h3><p>Zavihek <b>Posnetki</b> → rdeči gumb. Nad uro izbereš, kaj snemaš: <b>Mikrofon</b> (govor v prostoru), <b>Zvok računalnika</b> (Zoom, seminar, video) ali <b>Oboje</b>.</p>
  <h3>Zvok računalnika (Chrome ali Edge)</h3><ol><li>Izberi »Zvok računalnika« in pritisni rdeči gumb.</li><li>V oknu izberi zavihek ali <b>cel zaslon</b>. Za Zoom izberi cel zaslon.</li><li>Vklopi <b>»Deli zvok«</b> in potrdi.</li></ol><p>Med snemanjem se prikaže majhno okno »Snemam zvok zaslona«, da veš, da deluje.</p>
  <h3>iPhone in iPad</h3><p>Aplikacija deluje kot spletna aplikacija: v Safariju tapni Deli → <b>Dodaj na začetni zaslon</b> in jo odpiraj z ikone. Snemanje zvoka drugih aplikacij iPhone ne dovoli. Med snemanjem naj bo aplikacija odprta in zaslon prižgan, sicer iPhone snemanje ustavi.</p>
  <h3>Zvok telefona</h3><p>Posname videe in spletna predavanja v drugih aplikacijah. Zvoka klicev (Zoom, WhatsApp) Android ne dovoli. Zoom zato snemaj na računalniku.</p>
  <h3>Zapiski</h3><p>Odpri posnetek → Več → <b>Naredi zapiske (AI)</b>. Zapiske lahko narediš tudi iz fotografij strani ali ročno. Iz zapiskov nastanejo kartice za učenje, izvoziš jih v Word.</p>
  <h3>AI: učitelj ali asistent</h3><p>Na vrhu zaslona AI preklopiš med <b>Učiteljem</b> (razlaga snovi, kviz, načrt učenja) in <b>Asistentom</b> (splošni AI za odrasle: odgovarja in piše neposredno, ne uči in ne preverja znanja). Postavljaj vprašanja, izberi zapisek kot vir, vklopi <b>Splet</b> za aktualne odgovore ali tapni mikrofon in govori. Potrebuješ brezplačen Gemini ključ (Nastavitve → Umetna inteligenca).</p>
  <h3>Dodaj gradivo k zapisku</h3><p>V zapisku tapni »Dodaj gradivo«: dodaš lahko nove fotografije, posnetek ali besedilo. AI jih vključi v obstoječe zapiske ali doda na konec. Če ti ni všeč, tapni ✨ AI → Razveljavi.</p>
  <h3>Italijanščina in angleščina</h3><p>Ko delaš zapiske (iz posnetka, fotografij ali besedila), izberi <b>Jezik zapiskov</b>: Slovenščina, Italiano ali English. AI napiše vse, tudi naslove razdelkov, v izbranem jeziku. Beri jih lahko s Paolo (italijanščina) ali Amy (angleščina): v zapisku tapni <b>Bralec</b> in poslušaj. Prvič se prenese ~60 MB na jezik (potreben je internet), potem glasova delujeta brez interneta. Jezik zapiska se zazna sam, v meniju ⋯ ga lahko spremeniš.</p>
  <h3>Zvočna verzija zapiskov</h3><p>Ko so zapiski narejeni, aplikacija sama pripravi eno tekočo zvočno datoteko. V zapisku jo najdeš na vrhu: pritisni predvajaj, premikaj drsnik, spremeni hitrost ali jo shrani. Zapiski se zanjo prej preoblikujejo v lep govorjeni jezik. Priprava dolgih zapiskov traja; pripravljen del lahko poslušaš že med pripravo, če se prekine, pa nadaljuje, kjer je obstala.</p>
  <h3>Kamera</h3><p>Slikaj stran za stranjo, na koncu tapni <b>Končano</b>. Povečaš s ščipanjem ali gumbi 1× 2× 3×, z dotikom ostriš, zgoraj so bliskavica, mreža, časovnik in svetlost, spodaj obračanje kamere. Sličica levo od sprožilca odpre pregled in brisanje strani.</p>
  <h3>Delo v ozadju</h3><p>Ko AI piše zapiske, tapni <b>Skrij</b>: medtem lahko snemaš ali delaš kaj drugega. Trak na vrhu pokaže napredek, na koncu pa <b>Odpri</b>.</p>
  <h3>Rumena beseda</h3><p>Ko aplikacija bere zapiske ali zvočno verzijo, se beseda, ki jo bere, obarva rumeno in besedilo se pomika za njo. V zvočni verziji tapneš besedo in zvok skoči nanjo.</p>
  <h3>Branje na glas</h3><p>Aplikacija ima vgrajen slovenski glas, ki dela brez interneta in ni omejen. Nič ni treba nameščati. Ob prvi uporabi se pripravi nekaj sekund. Izbereš lahko tudi Googlov glas ali glas naprave: Nastavitve → Umetna inteligenca.</p>
  <h3>Prepis posnetka</h3><p>Če je posnetek prepisan, se v predvajalniku pod valovanjem pokaže besedilo in <b>rumeno označi, kje v posnetku si</b>. Tapni besedo in zvok skoči nanjo. Prepis najdeš tudi v zapisku (Prepis → Poslušaj posnetek).</p>
  <h3>Prejšnji pogovori z AI</h3><p>V zavihku AI tapni <b>ikono ure</b> zgoraj: seznam prejšnjih pogovorov, odpri, nadaljuj ali izbriši. Na začetnem zaslonu AI so zadnji pogovori tudi navedeni.</p>
  <h3>Glas za branje</h3><p>V zapisku tapni <b>Bralec</b> (ali zobnik → Glas za branje): Artur, Maja (ženski), Nika (ženski) in Globoki delujejo vedno, brez interneta; Kore, Charon in Sulafat so Googlovi (potrebujejo internet). Vsakega lahko pred izbiro poslušaš.</p>
  <h3>Gemini ključ (AI)</h3><p>Ko aplikacija prvič potrebuje AI, ti korak za korakom pokaže, kako dobiš brezplačen ključ. Tam je tudi <b>video navodilo</b>.</p>
  <h3>Posodobitve in prijatelji</h3><p>Ko izide nova različica, se čez cel zaslon pokaže <b>Aplikacija ima novo verzijo</b> in je ne moreš uporabljati, dokler je ne posodobiš (tapni <b>Posodobi</b> ali <b>Osveži</b>); snemanje se ne prekine. Zapiski in posnetki ostanejo. Ročno: Nastavitve → <b>Preveri posodobitve</b>. Nastavitve → <b>Namesti in deli</b> pokaže povezave in QR kode za Android, iPhone in računalnik.</p>
  <h3>Profil</h3><p>Ikona osebe zgoraj: z njo prenesi zapiske, kartice, pogovore in Gemini ključ na vse svoje naprave. Posnetki zvoka ostanejo v napravi.</p>
  <h3>Bližnjice (računalnik)</h3><p><kbd>R</kbd> snemanje · <kbd>N</kbd> nov zapisek · <kbd>Preslednica</kbd> predvajaj ali snemaj · <kbd>Esc</kbd> nazaj</p>`;
  w.insertAdjacentHTML('beforeend', '<p class="hint" style="text-align:left;padding:8px 0 0">SnemalniZapiski, različica __VER__</p>');
  dlg('Pomoč: kaj kje je', w, [{ t: 'Zapri' }]);
}

/* ---------- začetni zaslon (računalnik) ---------- */
function screenTip() {
  const w = document.createElement('div');
  w.innerHTML = '<p><b>Tako posnameš zvok računalnika:</b></p><ol class="steps"><li>Pritisni <b>Začni</b>.</li><li>V oknu Chroma izberi zavihek ali <b>cel zaslon</b> (za Zoom izberi cel zaslon).</li><li>Vklopi <b>»Deli zvok«</b> in potrdi.</li></ol><p class="hint" style="text-align:left;padding:0">Med snemanjem ostane majhno okno »Snemam zvok zaslona«, da veš, da deluje.</p><label class="chk"><input type="checkbox" id="tip-off"> <span>Ne pokaži več</span></label>';
  dlg('Zvok računalnika', w, [{ t: 'Prekliči' }, { t: 'Začni', fn: () => { if ($('#tip-off', w).checked) { S.scrTipOff = true; saveS(); } recMain(); } }]);
}
function homeScreen() {
  if (!SCREEN_OK()) { dlg('Zvok računalnika', '<p>Ta brskalnik ne omogoča snemanja zvoka zaslona. Uporabi Chrome ali Edge na računalniku.</p>', [{ t: 'V redu' }]); return; }
  S.recSrc = 'screen'; saveS(); go('#rec');
  if (!window.Android && !S.scrTipOff) setTimeout(screenTip, 50);
}
$('#home-rec').onclick = () => { S.recSrc = 'mic'; saveS(); go('#rec'); };
$('#home-scr').onclick = homeScreen;
$('#home-ai').onclick = () => go('#ai');
$('#home-help').onclick = helpDlg;
function iosHowDlg() {
  const w = document.createElement('div');
  w.innerHTML = '<ol class="steps"><li>Aplikacijo odpri v <b>Safariju</b> (ne v Chromu ali drugi aplikaciji).</li><li>Tapni gumb <b>Deli</b> (kvadrat s puščico navzgor, spodaj ali zgoraj).</li><li>Pomakni se navzdol in izberi <b>»Dodaj na začetni zaslon«</b>, nato <b>Dodaj</b>.</li><li>Odpiraj jo vedno <b>z ikone na začetnem zaslonu</b>. Zapiski v Safariju in v aplikaciji z ikone se namreč shranjujejo ločeno.</li></ol><p class="hint" style="text-align:left">Brez dodajanja na začetni zaslon lahko iPhone po tednu dni brez uporabe izbriše shranjene zapiske.</p>';
  dlg('Namesti na iPhone', w, [{ t: 'V redu' }]);
}
function iosCard() {
  const show = IOS && !STANDALONE && !S.iosTipOff;
  $$('[data-ios]').forEach(e => {
    e.hidden = !show; if (!show) return;
    e.innerHTML = '<b>Namesti na iPhone</b><p style="margin:4px 0 8px;font-size:13.5px">Odpri meni <b>Deli</b> v Safariju in izberi <b>»Dodaj na začetni zaslon«</b>. Tako deluje kot prava aplikacija in zapiski se ne izbrišejo.</p><div class="prow"><button class="sbtn acc" data-i="how">Pokaži kako</button><button class="sbtn" data-i="x">Ne pokaži več</button></div>';
    e.onclick = ev => { const k = ev.target.closest('[data-i]'); if (!k) return; if (k.dataset.i === 'how') iosHowDlg(); else { S.iosTipOff = true; saveS(); iosCard(); } };
  });
}
iosCard();
if (IOS) { const c = $('#home-scr'); if (c) c.hidden = true; }   // iPhone ne dovoli snemanja zvoka drugih aplikacij
if (window.Android) { const n = $('.scrn'), t = $('.scrs'); if (n) n.textContent = 'Zvok telefona'; if (t) t.textContent = 'video, predavanje'; }
updProf(); promoRender();
