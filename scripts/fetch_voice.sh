#!/usr/bin/env bash
# Prenese slovenski glas (Piper, sl_SI-artur) in knjižnice zanj v mapo $1. Datotek ne hranimo v gitu (glas je 63 MB).
# Uporaba: scripts/fetch_voice.sh site/tts            (v CI pred objavo)
#          scripts/fetch_voice.sh DIR --no-model      (samo knjižnice)
set -euo pipefail
OUT="${1:?mapa}"; NOMODEL="${2:-}"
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
ls -la "$OUT"
