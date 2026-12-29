#!/usr/bin/env python3
"""The Fruit System's own sounds, made from scratch, so no other Naim app rings like this one.

  alarm_soko_bell       Market Bell      the hand bell of a market crier: two swings of a small brass bell, D and A.
  alarm_mango_marimba   Mango Marimba    warm wooden bars that climb in G major pentatonic, then call back.
  alarm_basket_drum     Basket Drum      a hand drum (deep, open and slap strokes) with a seed rattle: the hardest to miss.
  fruit_ring            Fruit Ring       the notification: one short ring, two marimba bars and a water drop.

An alarm is one loop that repeats until it is answered (AlarmService on the phone, the open page in a browser). Alarms are
finished loud (-9 LUFS), the notification softer (-15 LUFS), all under -1 dBTP and with nothing below 180 Hz, which a phone
speaker cannot play. Fixed synthesis: the same files on every run.

Usage: python3 scripts/sounds/make_fruit_sounds.py     (needs numpy, and ffmpeg with libvorbis and libmp3lame)
Writes apps/web/public/sounds/*.mp3 and, when android/ exists, android/app/src/main/res/raw/*.ogg
"""
import json, os, re, subprocess, tempfile, wave
import numpy as np

SR = 44100
ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
rng = np.random.default_rng(20261229)


def tt(seconds): return np.arange(int(seconds * SR)) / SR


def put(mix, sig, at, gain=1.0):
    n = min(len(sig) // 2, int(.05 * SR)); sig = sig.copy(); sig[-n:] *= np.linspace(1, 0, n) ** 2   # a note never stops with a click
    i = int(at * SR); j = min(len(mix), i + len(sig)); mix[i:j] += gain * sig[: j - i]


def tail(x, ms=15):
    n = int(ms * SR / 1000); x[-n:] *= np.linspace(1, 0, n); return x


def lowpass(x, fc):
    spec = np.fft.rfft(x, len(x) * 2); f = np.fft.rfftfreq(len(x) * 2, 1 / SR); return np.fft.irfft(spec / np.sqrt(1 + (f / fc) ** 8))[: len(x)]


def handbell(f, seconds=1.1):
    """A small cast bell held in the hand: a strong strike tone, a twelfth above it, and a beat between two near partials."""
    t = tt(seconds)
    parts = [(1.0, 1.0, .55), (1.007, .55, .5), (2.76, .5, .3), (3.0, .35, .35), (5.4, .28, .16), (8.1, .12, .08)]
    x = sum(a * np.sin(2 * np.pi * f * r * t + p) * np.exp(-t / d) for (r, a, d), p in zip(parts, rng.uniform(0, 6.28, len(parts))))
    return (x + .2 * rng.standard_normal(len(t)) * np.exp(-t / .0025)) * np.minimum(1, t / .001)


def soko_bell():
    mix = np.zeros(int(2.5 * SR))
    for swing in (0.0, 1.12):                     # the arm swings: clapper out, clapper back, and a little hurry
        for at, f, g in ((0, 1174.66, 1), (.17, 880.0, .85), (.34, 1174.66, 1), (.5, 880.0, .8), (.66, 1174.66, .9)):
            put(mix, handbell(f), swing + at, g)
    return tail(mix, 60)


def bar(f, seconds=.8, hard=.5):
    """A rosewood marimba bar: the fundamental, the fourth harmonic it is tuned to, and the knock of the mallet."""
    t = tt(seconds)
    x = np.sin(2 * np.pi * f * t) * np.exp(-t / .26) + .42 * np.sin(2 * np.pi * 3.93 * f * t) * np.exp(-t / .07) + .16 * np.sin(2 * np.pi * 9.2 * f * t) * np.exp(-t / .025)
    return (x + hard * .35 * rng.standard_normal(len(t)) * np.exp(-t / .004)) * np.minimum(1, t / .0012)


def mango_marimba():
    g = {'G4': 392.0, 'A4': 440.0, 'B4': 493.88, 'D5': 587.33, 'E5': 659.25, 'G5': 783.99, 'A5': 880.0, 'B5': 987.77, 'D6': 1174.66}
    mix = np.zeros(int(2.64 * SR)); step = .165
    for k, n in enumerate(['G4', 'B4', 'D5', 'G5', 'E5', 'G5', 'A5', 'B5']): put(mix, bar(g[n]), k * step, 1); put(mix, bar(g[n] * 2, .5), k * step, .3)
    for k, pair in enumerate([('D6', 'B5'), ('B5', 'G5'), ('D6', 'B5')]):
        for n in pair: put(mix, bar(g[n], .9, .8), 1.4 + k * .27, .95)
    return tail(mix, 40)


def stroke(kind):
    t = tt(.5)
    if kind == 'deep':
        x = np.sin(2 * np.pi * np.cumsum(205 + 120 * np.exp(-t / .03)) / SR) * np.exp(-t / .16) + .5 * np.sin(2 * np.pi * 410 * t) * np.exp(-t / .07)
    elif kind == 'open':
        x = np.sin(2 * np.pi * np.cumsum(420 + 60 * np.exp(-t / .02)) / SR) * np.exp(-t / .12) + .6 * np.sin(2 * np.pi * 905 * t) * np.exp(-t / .06)
    else:
        n = rng.standard_normal(len(t)); x = .8 * lowpass(np.diff(n, prepend=0), 6000) * np.exp(-t / .02) + .8 * np.sin(2 * np.pi * 1330 * t) * np.exp(-t / .035)
    return (x + .25 * lowpass(rng.standard_normal(len(t)), 5000) * np.exp(-t / .004)) * np.minimum(1, t / .0008)


def rattle():
    t = tt(.09); n = np.diff(rng.standard_normal(len(t)), n=2, prepend=[0, 0]); return lowpass(n * np.exp(-((t - .02) / .018) ** 2), 6500) * .22


def basket_drum():
    beat = .15; bars = 16; mix = np.zeros(int(beat * bars * SR))
    play = {0: 'deep', 2: 'open', 3: 'open', 4: 'slap', 6: 'deep', 7: 'open', 8: 'deep', 10: 'open', 11: 'open', 12: 'slap', 13: 'slap', 14: 'slap'}
    for k in range(bars):
        put(mix, rattle(), k * beat, .55 if k % 2 else .9)
        if k in play: put(mix, stroke(play[k]), k * beat, 1.15 if play[k] == 'slap' else 1)
    return tail(mix, 20)


def fruit_ring():
    mix = np.zeros(int(1.25 * SR))
    put(mix, bar(659.25, 1.0, .5), 0, 1); put(mix, bar(987.77, 1.1, .5), .14, 1)
    t = tt(.16); drop = np.sin(2 * np.pi * np.cumsum(900 + 1500 * (t / .16) ** 2) / SR) * np.exp(-t / .035) * np.minimum(1, t / .002)
    put(mix, drop, .3, .55)
    return tail(mix, 120)


def highpass(x, fc):
    spec = np.fft.rfft(x, len(x) * 2); f = np.fft.rfftfreq(len(x) * 2, 1 / SR); return np.fft.irfft(spec / np.sqrt(1 + (fc / np.maximum(f, 1e-6)) ** 6))[: len(x)]


def loudness(path):
    out = subprocess.run(['ffmpeg', '-hide_banner', '-nostats', '-i', path, '-af', 'loudnorm=print_format=json', '-f', 'null', '-'], capture_output=True, text=True).stderr
    j = json.loads(re.search(r'\{[^{}]*input_i[^{}]*\}', out).group(0)); return float(j['input_i']), float(j['input_tp'])


def write(path, x):
    with wave.open(path, 'wb') as w: w.setnchannels(1); w.setsampwidth(2); w.setframerate(SR); w.writeframes((np.clip(x, -1, 1) * 32767).astype('<i2').tobytes())


def finish(x, lufs, name):
    x = highpass(x, 180); x /= np.max(np.abs(x)); tmp = tempfile.mkdtemp(); wav = os.path.join(tmp, 'a.wav'); drive = 1.0
    for _ in range(14):                           # louder by a soft limiter until it is as loud as asked
        y = np.tanh(x * drive) * .87 / max(1e-6, np.max(np.abs(np.tanh(x * drive)))); write(wav, np.tile(y, 3)); now, _tp = loudness(wav)
        if now >= lufs - .3: break
        drive *= 1.22
    if now > lufs + .3: y *= 10 ** ((lufs - now) / 20)
    write(wav, y); out = []
    raw = os.path.join(ROOT, 'android/app/src/main/res/raw')
    os.makedirs(os.path.join(ROOT, 'apps/web/public/sounds'), exist_ok=True)
    out.append((os.path.join(ROOT, f'apps/web/public/sounds/{name}.mp3'), ['-c:a', 'libmp3lame', '-b:a', '96k']))
    if os.path.isdir(os.path.join(ROOT, 'android')): os.makedirs(raw, exist_ok=True); out.append((os.path.join(raw, f'{name}.ogg'), ['-c:a', 'libvorbis', '-q:a', '5']))
    enc = os.path.join(tmp, 'p.ogg')
    for _ in range(8):
        subprocess.run(['ffmpeg', '-y', '-loglevel', 'error', '-i', wav, '-c:a', 'libvorbis', '-q:a', '5', enc], check=True)
        over = loudness(enc)[1] + 1.0
        if over <= 0: break
        y = y * 10 ** (-(over + .1) / 20); write(wav, y)
    for f, codec in out: subprocess.run(['ffmpeg', '-y', '-loglevel', 'error', '-i', wav, '-map_metadata', '-1', '-fflags', '+bitexact', '-flags:a', '+bitexact', *codec, f], check=True)
    write(wav, np.tile(y, 3)); i, tp = loudness(wav); print(f'{name}: {len(y) / SR:.2f} s, {i:.1f} LUFS, {tp:.1f} dBTP, {", ".join(os.path.relpath(f, ROOT) for f, _ in out)}')


for name, make, lufs in (('alarm_soko_bell', soko_bell, -9), ('alarm_mango_marimba', mango_marimba, -9), ('alarm_basket_drum', basket_drum, -9), ('fruit_ring', fruit_ring, -15)): finish(make(), lufs, name)
