"""v34 세계마다 다른 주변 소리(파일 없이 숫자로 합성 → 저작권 걱정 없음). 30초 끊김 없는 반복.
public/assets/amb_w{2..10}.mp3 — 숲 소리(amb_forest) 위에 겹쳐 그 세계 느낌을 더한다.
2 계곡: 폭포·물안개(낮게 울리는 물소리) · 3 호수: 잔물결 찰랑 · 4 사막: 모래바람 휘파람 · 5 동굴: 물방울·낮은 울림
6 산맥: 능선 바람 · 7 설산: 차가운 눈바람 · 8 정원: 벌 윙윙·작은 풍경 · 9 성: 먼 범종 · 10 하늘: 맑은 화음 울림
쓰는 법: python3 assets-src/build_world_audio.py"""
import os, subprocess, numpy as np
SR = 32000; DUR = 30; N = SR * DUR
OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'public', 'assets')
rng = np.random.default_rng(34)
t = np.arange(N) / SR

from scipy.signal import lfilter
def lp(x, fc):   # 1차 저역 통과(여러 번 겹치면 더 부드럽게)
    a = np.exp(-2 * np.pi * fc / SR)
    return lfilter([1 - a], [1, -a], x)
def lpf(x, fc, n=2):
    for _ in range(n): x = lp(x, fc)
    return x
def bp(x, lo, hi): return lpf(x, hi) - lpf(x, lo)
def noise(): return rng.standard_normal(N).astype(np.float64)
def slow(rate, depth=1.0, base=0.0):   # 천천히 바뀌는 0~1 곡선(반복 이음새가 맞게 정수 주기)
    k = max(1, round(rate * DUR)); ph = rng.uniform(0, 2 * np.pi, 3)
    v = sum(np.sin(2 * np.pi * (k + j) * t / DUR + ph[j]) / (j + 1) for j in range(3))
    v = (v - v.min()) / (v.max() - v.min()); return base + depth * v
def loopify(x, c=2.0):
    c = int(c * SR); y = x[c:].copy(); w = np.linspace(0, 1, c)[:, None]
    y[-c:] = y[-c:] * np.sqrt(1 - w) + x[:c] * np.sqrt(w); return y
def env(n, a, d):
    e = np.ones(n); A = int(a * SR); D = int(d * SR)
    e[:A] = np.linspace(0, 1, A); e[A:] = np.exp(-np.arange(n - A) / max(1, D)); return e
def add_at(buf, s, at):
    i = int(at * SR) % N; m = min(len(s), N - i); buf[i:i + m] += s[:m]
    if m < len(s): buf[:len(s) - m] += s[m:]
def tone(f, dur, a=0.01, d=0.3, harm=(1,)):
    n = int(dur * SR); tt = np.arange(n) / SR
    s = sum(np.sin(2 * np.pi * f * h * tt) / (i + 1) for i, h in enumerate(harm)); return s * env(n, a, d)
def reverb(x, delays=(0.031, 0.047, 0.071, 0.113, 0.17), g=0.45):
    y = x.copy()
    for k, dl in enumerate(delays):
        D = int(dl * SR); z = np.zeros_like(x); z[D:] = x[:-D]; y += z * g * (0.8 ** k)
    return y

def stereo(l, r=None, width=0.0):
    if r is None: r = np.roll(l, int(0.013 * SR))
    m = (l + r) / 2; return np.stack([m + (l - m) * (1 + width), m + (r - m) * (1 + width)], 1)

def w2():  # 계곡: 폭포(넓은 띠 잡음) + 물안개 낮은 울림
    a = bp(noise(), 120, 2400) * slow(0.1, 0.3, 0.7); b = bp(noise(), 1500, 6000) * 0.25 * slow(0.2, 0.5, 0.5)
    return stereo(a + b, bp(noise(), 120, 2400) * slow(0.1, 0.3, 0.7) + b)
def w3():  # 호수: 찰랑이는 잔물결(낮은 소리가 천천히 밀려왔다 빠짐)
    base = bp(noise(), 80, 900) * 0.35
    lap = np.zeros(N)
    for at in np.cumsum(rng.uniform(1.4, 3.2, 20)):
        if at > DUR: break
        n = int(1.2 * SR); s = bp(rng.standard_normal(n), 200, 1800) * env(n, 0.25, 0.35) * rng.uniform(0.6, 1.0)
        add_at(lap, s, at)
    return stereo(base + lap * 0.9)
def w4():  # 사막: 모래바람(띠 잡음의 높이가 천천히 오르내림) + 가는 휘파람
    w = bp(noise(), 200, 1800) * slow(0.08, 0.8, 0.2)
    whistle = np.sin(2 * np.pi * np.cumsum(520 + 160 * slow(0.07)) / SR) * 0.05 * slow(0.12, 1.0)
    hiss = bp(noise(), 3000, 8000) * 0.12 * slow(0.15, 1.0)
    return stereo(w + whistle + hiss)
def w5():  # 동굴: 낮은 울림 + 띄엄띄엄 물방울(울림 많이)
    hum = lpf(noise(), 90, 3) * 2.2 * slow(0.05, 0.4, 0.6)
    drops = np.zeros(N)
    for at in np.cumsum(rng.uniform(0.6, 2.4, 40)):
        if at > DUR: break
        f = rng.uniform(900, 1700); n = int(0.18 * SR); tt = np.arange(n) / SR
        s = np.sin(2 * np.pi * (f + 900 * tt / 0.18) * tt) * env(n, 0.002, 0.03) * rng.uniform(0.25, 0.55)
        add_at(drops, s, at)
    return stereo(hum + reverb(drops, (0.09, 0.15, 0.23, 0.31, 0.43), 0.55))
def w6():  # 산맥: 능선을 넘는 바람(돌풍)
    g = slow(0.09, 1.0) ** 2
    return stereo(bp(noise(), 150, 1400) * (0.25 + g), bp(noise(), 150, 1400) * (0.25 + g), 0.3)
def w7():  # 설산: 차갑고 높은 눈바람
    g = slow(0.07, 1.0) ** 1.5
    a = bp(noise(), 600, 5000) * (0.2 + 0.8 * g); low = lpf(noise(), 140, 2) * 0.9
    return stereo(a + low, bp(noise(), 600, 5000) * (0.2 + 0.8 * g) + low, 0.2)
def w8():  # 정원: 벌 윙윙 + 가끔 작은 풍경
    buzz = np.zeros(N)
    for at in np.cumsum(rng.uniform(3, 7, 8)):
        if at > DUR: break
        n = int(rng.uniform(1.5, 3) * SR); tt = np.arange(n) / SR; f = rng.uniform(190, 240)
        s = np.sign(np.sin(2 * np.pi * (f + 8 * np.sin(2 * np.pi * 3 * tt)) * tt)) * 0.03 * env(n, 0.4, n / SR / 3)
        add_at(buzz, lpf(s, 1200, 1), at)
    bells = np.zeros(N)
    for at in np.cumsum(rng.uniform(5, 9, 5)):
        if at > DUR: break
        add_at(bells, tone(rng.choice([1318, 1568, 1760]), 3.0, 0.003, 0.9, (1, 2.76, 5.4)) * 0.06, at)
    return stereo(buzz + reverb(bells))
def w9():  # 성: 먼 범종(낮고 긴 울림) 한 번씩 + 바람 살짝
    bell = np.zeros(N)
    for at in (2.0, 17.0):
        n = int(12 * SR); tt = np.arange(n) / SR
        s = sum(np.sin(2 * np.pi * f * tt) * a for f, a in ((82, 1), (164.8, .5), (247.5, .3), (410, .15)))
        s *= (1 + 0.3 * np.sin(2 * np.pi * 1.2 * tt)) * env(n, 0.02, 3.5) * 0.22
        add_at(bell, lpf(s, 900, 1), at)
    return stereo(bell + bp(noise(), 150, 900) * 0.12)
def w10():  # 하늘: 맑은 화음이 천천히 숨 쉬듯
    pad = np.zeros(N)
    for f, ph in ((261.6, 0), (329.6, 1), (392.0, 2), (523.3, 3), (659.3, 4)):
        k = round(DUR / 10); a = 0.5 + 0.5 * np.sin(2 * np.pi * k * t / DUR + ph)
        pad += (np.sin(2 * np.pi * f * t) + 0.3 * np.sin(2 * np.pi * f * 2.003 * t)) * a * 0.05
    air = bp(noise(), 2000, 7000) * 0.05
    return stereo(reverb(pad, (0.05, 0.11, 0.19), 0.35) + air, None, 0.3)

for n, f in ((2, w2), (3, w3), (4, w4), (5, w5), (6, w6), (7, w7), (8, w8), (9, w9), (10, w10)):
    x = loopify(f()); x = x / max(1e-6, np.abs(x).max()) * 0.8
    p = os.path.join(OUT, f'amb_w{n}.mp3')
    subprocess.run(['ffmpeg', '-v', 'error', '-y', '-f', 'f64le', '-ar', str(SR), '-ac', '2', '-i', '-', '-c:a', 'libmp3lame', '-b:a', '64k', p],
                   input=x.astype(np.float64).tobytes(), check=True)
    print(n, os.path.getsize(p) // 1024, 'KB')
