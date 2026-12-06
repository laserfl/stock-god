import wave, numpy as np, sys, os

def load(path):
    w = wave.open(path, 'rb')
    ch, sw, sr, n = w.getnchannels(), w.getsampwidth(), w.getframerate(), w.getnframes()
    raw = w.readframes(n)
    w.close()
    if sw == 2:
        a = np.frombuffer(raw, dtype='<i2').astype(np.float32) / 32768.0
    elif sw == 4:
        a = np.frombuffer(raw, dtype='<i4').astype(np.float32) / 2147483648.0
    else:
        a = np.frombuffer(raw, dtype='u1').astype(np.float32) / 128.0 - 1.0
    if ch > 1:
        a = a.reshape(-1, ch).mean(axis=1)
    return a, sr

def resample(a, sr, target=22050):
    if sr == target:
        return a
    n_out = int(round(len(a) * target / sr))
    x_old = np.linspace(0, 1, len(a), endpoint=False)
    x_new = np.linspace(0, 1, n_out, endpoint=False)
    return np.interp(x_new, x_old, a).astype(np.float32)

def trim(a, thresh=0.008, keep=0.05):
    idx = np.where(np.abs(a) > thresh)[0]
    if not len(idx):
        return a
    sr = 22050
    s = max(0, idx[0] - int(keep * sr))
    e = min(len(a), idx[-1] + int(keep * sr))
    return a[s:e]

def norm(a, peak):
    m = float(np.max(np.abs(a))) or 1.0
    return a / m * peak

def save(path, a, sr=22050):
    a = np.clip(a, -1, 1)
    data = (a * 32767).astype('<i2').tobytes()
    w = wave.open(path, 'wb')
    w.setnchannels(1)
    w.setsampwidth(2)
    w.setframerate(sr)
    w.writeframes(data)
    w.close()
    print(path, len(a), 'samples', round(len(a) / sr, 2), 's', os.path.getsize(path), 'bytes')

here = os.path.dirname(os.path.abspath(__file__))
out = os.path.join(here, '..', '..', 'douyin-game', 'assets')

bgm, sr = load(os.path.join(here, 'bgm-raw.wav'))
print('bgm raw', sr)
bgm = resample(bgm, sr)
bgm = bgm[:int(20 * 22050)]
xf = int(0.4 * 22050)
if len(bgm) > xf * 3:
    t = np.linspace(0, 1, xf, dtype=np.float32)
    head = bgm[:xf].copy()
    bgm[-xf:] = bgm[-xf:] * (1 - t) + head * t
bgm = norm(bgm, 0.82)
save(os.path.join(out, 'bgm-loop.wav'), bgm)

for name, peak in (('win', 0.9), ('lose', 0.9)):
    a, sr = load(os.path.join(here, name + '-raw.wav'))
    a = resample(a, sr)
    a = trim(a)
    a = norm(a, peak)
    tail = int(0.02 * 22050)
    if len(a) > tail * 2:
        a[-tail:] *= np.linspace(1, 0, tail, dtype=np.float32)
        a[:tail] *= np.linspace(0, 1, tail, dtype=np.float32)
    save(os.path.join(out, 'sfx-%s.wav' % name), a)
