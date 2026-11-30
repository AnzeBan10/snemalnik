#!/usr/bin/env bash
# Prenese slovenski glas (Piper, sl_SI-artur) in knjižnice zanj v mapo $1. Datotek ne hranimo v gitu (glas je 63 MB).
# Uporaba: scripts/fetch_voice.sh site/tts            (APK: samo slovenski glas)
#          scripts/fetch_voice.sh DIR --no-model      (samo knjižnice)
#          scripts/fetch_voice.sh site/tts --extra    (spletna stran: še italijanski it_IT-paola in angleški en_US-amy; APK ju prenese od tam ob prvi uporabi)
set -euo pipefail
OUT="${1:?mapa}"; NOMODEL=""; EXTRA=0
for a in "${@:2}"; do case "$a" in --no-model) NOMODEL="--no-model";; --extra) EXTRA=1;; esac; done
mkdir -p "$OUT"; OUT="$(cd "$OUT" && pwd)"
TMP="$(mktemp -d)"; trap 'rm -rf "$TMP"' EXIT
cd "$TMP"
npm pack onnxruntime-web@1.18.0 @diffusionstudio/piper-wasm@1.0.0 >/dev/null
mkdir ort phon
tar xzf onnxruntime-web-1.18.0.tgz -C ort
tar xzf diffusionstudio-piper-wasm-1.0.0.tgz -C phon
cp ort/package/dist/ort.wasm.min.js ort/package/dist/ort-wasm-simd.wasm "$OUT/"
cp phon/package/build/piper_phonemize.js phon/package/build/piper_phonemize.wasm phon/package/build/piper_phonemize.data "$OUT/"
if [ "$NOMODEL" != "--no-model" ]; then
  HF=https://huggingface.co/rhasspy/piper-voices/resolve/main/sl/sl_SI/artur/medium
  curl -fL --retry 5 --retry-delay 3 -o "$OUT/sl.onnx" "$HF/sl_SI-artur-medium.onnx"
  curl -fL --retry 5 --retry-delay 3 -o "$OUT/sl.onnx.json" "$HF/sl_SI-artur-medium.onnx.json"
  test "$(stat -c%s "$OUT/sl.onnx")" -gt 50000000
  grep -q '"sample_rate"' "$OUT/sl.onnx.json"
fi
if [ "$EXTRA" = 1 ]; then
  HFR=https://huggingface.co/rhasspy/piper-voices/resolve/main
  get() { n="$1"; p="$2"; curl -fL --retry 5 --retry-delay 3 -o "$OUT/$n.onnx" "$HFR/$p.onnx"; curl -fL --retry 5 --retry-delay 3 -o "$OUT/$n.onnx.json" "$HFR/$p.onnx.json"; test "$(stat -c%s "$OUT/$n.onnx")" -gt 50000000; grep -q '"sample_rate"' "$OUT/$n.onnx.json"; }
  get it it/it_IT/paola/medium/it_IT-paola-medium
  get en en/en_US/amy/medium/en_US-amy-medium
fi
ls -la "$OUT"
