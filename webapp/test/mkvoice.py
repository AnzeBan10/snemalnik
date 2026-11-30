# Pripravi mapo za preizkus slovenskega glasu: knjižnice (iz npm) + PREIZKUSNI model (ne pravi glas; preverja samo cevovod)
import os, shutil, subprocess, json, mimetypes
ROOT = '/tmp/voicetest2'
def prepare():
    os.makedirs(ROOT + '/tts', exist_ok=True)
    if not os.path.exists(ROOT + '/tts/piper_phonemize.data'):
        subprocess.run(['bash', '/home/claude/snemalnik/scripts/fetch_voice.sh', ROOT + '/tts', '--no-model'], check=True, capture_output=True)
    # preizkusni modeli: sl (441 vzorcev na fonem), it (882: dvakrat daljši), en (220.5: polovica); it/en imata drugačno vzorčno frekvenco
    for nm, k, voice, rate in (('sl', 441.0, 'sl', 22050), ('it', 882.0, 'it', 22050), ('en', 220.5, 'en-us', 16000)):
        if os.path.exists(ROOT + '/tts/%s.onnx' % nm): continue
        import numpy as np, onnx
        from onnx import helper as h, TensorProto as T, numpy_helper as nh
        inp = h.make_tensor_value_info('input', T.INT64, [1, None]); il = h.make_tensor_value_info('input_lengths', T.INT64, [1]); sc = h.make_tensor_value_info('scales', T.FLOAT, [3])
        out = h.make_tensor_value_info('output', T.FLOAT, [1, 1, 1, None])
        nodes = [h.make_node('Cast', ['input_lengths'], ['lf'], to=T.FLOAT), h.make_node('Mul', ['lf', 'k'], ['lk']), h.make_node('Cast', ['lk'], ['li'], to=T.INT64),
                 h.make_node('Concat', ['one3', 'li'], ['shape'], axis=0), h.make_node('ConstantOfShape', ['shape'], ['out0'], value=nh.from_array(np.array([0.3], dtype=np.float32))),
                 h.make_node('Identity', ['scales'], ['sc_f']), h.make_node('ReduceSum', ['sc_f'], ['scs'], keepdims=0), h.make_node('Mul', ['out0', 'one'], ['output'])]
        inits = [nh.from_array(np.array([k], dtype=np.float32), 'k'), nh.from_array(np.array([1, 1, 1], dtype=np.int64), 'one3'), nh.from_array(np.array(1.0, dtype=np.float32), 'one')]
        m = h.make_model(h.make_graph(nodes, 'dummy', [inp, il, sc], [out], inits), opset_imports=[h.make_opsetid('', 13)]); m.ir_version = 8
        onnx.save(m, ROOT + '/tts/%s.onnx' % nm)
        json.dump({"audio": {"sample_rate": rate}, "espeak": {"voice": voice}, "inference": {"noise_scale": 0.667, "length_scale": 1, "noise_w": 0.8}, "num_speakers": 1, "speaker_id_map": {}}, open(ROOT + '/tts/%s.onnx.json' % nm, 'w'))
    shutil.copy('/home/claude/snemalnik/webapp/tts/worker.js', ROOT + '/tts/worker.js')
    shutil.copy('/home/claude/snemalnik/webapp/snemalnik.html', ROOT + '/index.html')
async def install(ctx, deny=(), host='http://voice.test'):
    async def h(route):
        p = route.request.url[len(host):].split('?')[0].split('#')[0] or '/index.html'
        if any(d in p for d in deny): return await route.fulfill(status=404, body='nf')
        f = os.path.join(ROOT, p.lstrip('/'))
        if os.path.isfile(f):
            mt = {'.js': 'application/javascript', '.wasm': 'application/wasm', '.json': 'application/json', '.html': 'text/html'}.get(os.path.splitext(f)[1], mimetypes.guess_type(f)[0] or 'application/octet-stream')
            return await route.fulfill(status=200, body=open(f, 'rb').read(), content_type=mt)
        return await route.fulfill(status=404, body='nf')
    await ctx.route(host + '/**', h)
