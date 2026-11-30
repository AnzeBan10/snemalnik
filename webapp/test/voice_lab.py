# Ženski glasovi drugih jezikov, ki berejo slovensko besedilo (slovenska fonemizacija espeak "sl", fonemi se preslikajo v tabelo glasu).
import sys, os, json, wave
import numpy as np
from piper import PiperVoice
d, out = sys.argv[1], sys.argv[2]
os.makedirs(out, exist_ok=True)
sent = [l.strip() for l in open(os.path.join(os.path.dirname(__file__), 'voice_sentences.txt'), encoding='utf-8') if l.strip()][:4]
for name in sorted(x[:-5] for x in os.listdir(d) if x.endswith('.onnx') and x.startswith('cand_')):
    try:
        v = PiperVoice.load(os.path.join(d, name + '.onnx'), config_path=os.path.join(d, name + '.onnx.json'))
        v.config.espeak_voice = 'sl'
        ns = max(1, int(getattr(v.config, 'num_speakers', 1) or 1))
        print(name, 'sample_rate', v.config.sample_rate, 'speakers', ns, flush=True)
        for sp in range(min(ns, 3)):
            ch = []
            for s in sent:
                for raw in v.synthesize_stream_raw(s, speaker_id=(sp if ns > 1 else None)):
                    ch.append(np.frombuffer(raw, dtype=np.int16))
                ch.append(np.zeros(int(0.45 * v.config.sample_rate), dtype=np.int16))
            a = np.concatenate(ch)
            fn = os.path.join(out, 'demo_%s%s.wav' % (name.replace('cand_', 'tuj_'), ('_g%d' % sp) if ns > 1 else ''))
            with wave.open(fn, 'wb') as w:
                w.setnchannels(1); w.setsampwidth(2); w.setframerate(v.config.sample_rate); w.writeframes(a.tobytes())
            print('  wrote', fn, round(len(a) / v.config.sample_rate, 1), 's', flush=True)
    except Exception as e:
        print(name, 'NAPAKA', repr(e), flush=True)
