# SnemalniZapiski

Glasovni snemalnik in učni zapiski za Android (WebView ovojnica okoli spletne aplikacije v `app/src/main/assets/snemalnik.html`).

- **Posnetki**: snemanje, previjanje in prepis napake, predvajanje (hitrost, ponavljanje A–B, preskok tišine, zaznamki), urejanje, izvoz WAV, uvoz zvočnih datotek.
- **Zapiski**: ročni zapiski, zapiski iz govora, zapiski iz fotografij, kartice za učenje, izvoz v Word (.docx), predmeti, iskanje, varnostna kopija.
- **AI**: brezplačen Google Gemini ključ. Brez ključa vse ostalo deluje.
- Brez reklam in sledenja. Internet se uporablja samo za klice AI, ki jih sproži uporabnik.

APK: zavihek **Releases** → `SnemalniZapiski.apk`. Podpisni ključ (`app/snemalnik.keystore`) je namenoma v repozitoriju, da se nove različice namestijo čez stare.

**Računalnik**: https://anzeban10.github.io/snemalnik/ (v Chromu ali Edgeu: ikona »Namesti« v naslovni vrstici). Mapa `site/` se objavi z GitHub Pages (Settings → Pages → Source: GitHub Actions). Izvorna koda spletnega dela je v `webapp/` (`python3 build.py` sestavi `snemalnik.html` za APK in `site/index.html`).
