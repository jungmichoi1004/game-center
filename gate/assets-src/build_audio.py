"""소리 자원 가공: 끊김 없는 반복(loop) 만들기, 발소리 샘플 분리, 음량 정규화."""
import subprocess, numpy as np, os, json
RAW = os.environ.get('GATE_RAW', '/home/user/gate-src/raw')
OUT = os.path.join(os.path.dirname(__file__), '..', 'public', 'assets')
SR = 44100
def load(f):
    raw = subprocess.run(['ffmpeg', '-v', 'error', '-i', f'{RAW}/{f}', '-ac', '2', '-ar', str(SR), '-f', 'f32le', '-'],
                         capture_output=True, check=True).stdout
    return np.frombuffer(raw, np.float32).reshape(-1, 2).copy()
def save(x, name, br='128k'):
    p = os.path.join(OUT, name)
    subprocess.run(['ffmpeg', '-v', 'error', '-y', '-f', 'f32le', '-ar', str(SR), '-ac', '2', '-i', '-',
                    '-c:a', 'libmp3lame', '-b:a', br, p], input=x.astype(np.float32).tobytes(), check=True)
    print(f'{name:18s} {len(x)/SR:6.2f}s {os.path.getsize(p)//1024} KB')
def norm(x, peak=0.89):
    return x * (peak / max(1e-6, np.abs(x).max()))
def loopify(x, cross_s):
    c = int(cross_s * SR)
    y = x[c:].copy()
    t = np.linspace(0, 1, c)[:, None]
    fin, fout = np.sqrt(t), np.sqrt(1 - t)       # equal-power crossfade
    y[-c:] = y[-c:] * fout + x[:c] * fin
    return y
save(norm(loopify(load('amb_forest.mp3'), 3.0), 0.7), 'amb_forest.mp3', '112k')
save(norm(loopify(load('bgm_forest.mp3'), 5.0), 0.8), 'bgm_forest.mp3', '112k')
save(norm(loopify(load('amb_stream.mp3'), 2.5), 0.75), 'amb_stream.mp3', '96k')
save(norm(loopify(load('amb_bamboo.mp3'), 2.5), 0.75), 'amb_bamboo.mp3', '96k')
save(norm(load('sfx_bell.mp3')), 'sfx_bell.mp3', '96k')
save(norm(load('sfx_gate_open.mp3')), 'sfx_gate_open.mp3', '96k')
save(norm(load('sfx_moktak.mp3'), 0.8), 'sfx_moktak.mp3', '96k')
save(norm(load('sfx_chime.mp3')), 'sfx_chime.mp3', '96k')
save(norm(load('sfx_lotus.mp3')), 'sfx_lotus.mp3', '96k')
# 발소리: 6개 샘플을 하나의 파일에 0.5초 간격으로 배치하고 offset 기록
st = load('sfx_steps.mp3')
on = [0.52, 1.08, 1.84, 2.24, 3.16, 3.96]
seg = int(0.32 * SR); slot = int(0.5 * SR)
out = np.zeros((slot * len(on), 2), np.float32)
for i, o in enumerate(on):
    a = int((o - 0.03) * SR); s = st[a:a + seg].copy()
    env = np.ones(seg); f = int(0.01 * SR); env[:f] = np.linspace(0, 1, f); env[-int(0.08*SR):] = np.linspace(1, 0, int(0.08*SR))
    s *= env[:, None]; s = norm(s, 0.85)
    out[i * slot:i * slot + seg] = s
save(out, 'sfx_steps.mp3', '96k')
# 나무 다리 발소리(v7): 같은 방식으로 8개
stw = load('sfx_steps_wood.mp3')
onw = [0.364, 1.023, 1.676, 2.38, 3.003, 3.722, 4.44, 5.034]
outw = np.zeros((slot * len(onw), 2), np.float32)
for i, o in enumerate(onw):
    a = int((o - 0.03) * SR); s = stw[a:a + seg].copy()
    env = np.ones(seg); f = int(0.01 * SR); env[:f] = np.linspace(0, 1, f); env[-int(0.08*SR):] = np.linspace(1, 0, int(0.08*SR))
    s *= env[:, None]; s = norm(s, 0.85)
    outw[i * slot:i * slot + seg] = s
save(outw, 'sfx_steps_wood.mp3', '96k')
json.dump({'steps': {'slot': 0.5, 'len': 0.32, 'count': len(on)}, 'steps_wood': {'slot': 0.5, 'len': 0.32, 'count': len(onw)}},
          open(os.path.join(os.path.dirname(__file__), '..', 'client', 'audio.json'), 'w'))
