# Obdelava glasu (višina in barva): izmerjene lastnosti na umetnem govoru
import json, subprocess, os
d = os.path.dirname(os.path.abspath(__file__))
o = json.loads(subprocess.run(['node', os.path.join(d, 'voice_dsp.js')], capture_output=True, text=True, check=True).stdout)
res = []
ok = lambda n, c, extra='': (res.append(bool(c)), print(('PASS ' if c else 'FAIL ') + n + (' ' + str(extra)[:300] if extra and not c else '')))
b, p, f, l = o['base'], o['psola'], o['female'], o['low']
hi = lambda fm: [x for x in fm if x > 1000]
ok('PSOLA: pitch x1.4', abs(p['f0r'] - 1.4) < 0.04, p)
ok('PSOLA: duration unchanged', abs(p['len'] - 1) < 0.001, p)
ok('PSOLA: intonation contour preserved (corr > 0.99)', p['contourCorr'] > 0.99, p)
ok('PSOLA: formants unchanged (+-3%)', all(abs(a / c - 1) < 0.03 for a, c in zip(hi(p['formants']), hi(b['formants']))) and len(hi(p['formants'])) >= 2, (p['formants'], b['formants']))
# umetni vokal je ob normalizaciji, umerjeni na pravi govor (meritev voice-check), ~15 % tišji; pravi govor: 0,99 (Maja), 1,07 (Nika)
ok('PSOLA: loudness kept (noise exact, synthetic voiced within 20%)', abs(p['rmsV'] - 1) < 0.2 and abs(p['rmsN'] - 1) < 0.1, p)
ok('PSOLA: no clicks (max jump <= 1.3x original)', p['jumpRatio'] < 1.3, p)
ok('PSOLA: silence stays silent', p['silence'] < 1e-3, p)
ok('female: pitch x1.6', abs(f['f0r'] - 1.6) < 0.06, f)
ok('female: formants moved up ~14% (+-4%)', all(abs(a / (c * 1.14) - 1) < 0.04 for a, c in zip(hi(f['formants']), hi(b['formants']))) and len(hi(f['formants'])) >= 2, (f['formants'], b['formants']))
ok('female: duration same as original', abs(f['len'] - 1) < 0.005, f)
ok('female: no clicks, no clipping, loudness kept', f['jumpRatio'] < 1.3 and f['peak'] < 1.2 and abs(f['rmsV'] - 1) < 0.2, f)
ok('low voice: pitch x0.8, formants x0.92', abs(l['f0r'] - 0.8) < 0.05 and all(abs(a / (c * 0.92) - 1) < 0.05 for a, c in zip(hi(l['formants']), hi(b['formants']))), (l, b))
ok('low voice: duration same, no clicks', abs(l['len'] - 1) < 0.005 and l['jumpRatio'] < 1.3, l)
ok('edge: short and silent input are safe', o['edge']['short'] == 500 and o['edge']['zeros'] == 30000 and o['edge']['allZero'] == 0, o['edge'])
ok('speed: 10 s of audio processed in < 1.5 s here', o['ms10s'] < 1500, o['ms10s'])
print('RESULT', sum(res), '/', len(res))
