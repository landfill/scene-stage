"""〈느린 오후의 왈츠〉의 Knight 업라이트 표본을 재생성한다.

Python 3.12, NumPy 2.3.5, SciPy 1.17.0, FFmpeg 7.1.5 + libmp3lame에서 확인.
python3 scripts/knight-samples.py /tmp/knight/source /tmp/knight/encoded --download
이미 받은 파일은 재사용한다. 원본이 있으면 --download를 빼고 오프라인으로 실행한다.
CC0 1.0, Versilian Community Sample Library, Simon Dalzell (Ivy Audio).
"""

import argparse
import json
import struct
import hashlib
from pathlib import Path
import subprocess
from urllib.parse import quote
from urllib.request import urlopen
import warnings

import numpy as np
from scipy.io.wavfile import read, WavFileWarning

REV = 'c1ea7bcc3c7309650ab0da9d15c9cd1fbc4a4c7e'
URL = f'https://raw.githubusercontent.com/sgossner/VCSL/{REV}/'
FOLDER = 'Chordophones/Zithers/Upright Piano, Knight/'
RAW_SHA256 = 'd01108466df596f8def7cb80298e8081870f5783349366c175456fe8e0132392'
RATE = 44100

# 왈츠의 음표를 가장 가까운 표본에 배정한다. 중간이면 위쪽, v < 0.60이면 vl1.
# 곡에서 쓰는 각 표본의 길이를 초로 정하고, 자를 때 MP3 프레임(1152 표본) 수로 반올림한다.
# 음높이 변환 후에도 마지막 화음을 제외한 모든 음은 50% 속도에서 건반을 놓을 때까지 담는다.
# 마지막 화음은 100% 속도에서 끝까지 누르는 길이에 맞춰 약 6초간 감쇠를 담는다.
SECONDS = {
    **{f'v1-{m}': n for m, n in zip(range(33, 78, 4), [6, 2.10, 6, 2.68, 2.06, 2.63, 1.80, 2.45, 1.68, 6, 6, 6])},
    **{f'v2-{m}': n for m, n in zip(range(29, 86, 4), [2.06, 2.15, 2.06, 2.06, 2.15, 2.06, 1.80, 1.80, 1.80, 2.11, 2.90, 2.96, 4.25, 1.84, 1.66])},
    **{f'r-{m}': n for m, n in zip(range(29, 86, 8), [.68, .72, .59, .54, .45, .4, .34, .33])},
    'pedal-off': .56, 'pedal-on': .6,
}


def source(stem):
    kind, key = stem.split('-')
    if kind == 'pedal':
        state = key.title()
        return f'Pedal/{state}/Player_Ped{state}_000.wav'
    # 이 라이브러리의 파일은 C3가 MIDI 60이다.
    midi = int(key)
    pitch = ('C C# D D# E F F# G G# A A# B'.split()[midi % 12] + str(midi // 12 - 2))
    if kind == 'r':
        return f'Releases/Player_rel_rr1_{pitch}.wav'
    return f'Sustains/Player_vl{kind[-1]}_rr1_{pitch}.wav'


def prepare(folder, download):
    files = {'LICENSE': 'LICENSE', 'README.md': 'README.md', 'Info.txt': FOLDER + 'Info.txt',
             'PitchValueConversionChart.txt': FOLDER + 'PitchValueConversionChart.txt'}
    files.update({stem + '.wav': FOLDER + source(stem) for stem in SECONDS})
    folder.mkdir(exist_ok=True, parents=True)
    digest = hashlib.sha256()
    for name, remote in sorted(files.items()):
        dest = folder / name
        if not dest.exists() and download:
            with urlopen(URL + quote(remote), timeout=90) as response:
                dest.write_bytes(response.read())
        digest.update(hashlib.sha256(dest.read_bytes()).digest())
    if digest.hexdigest() != RAW_SHA256:
        raise ValueError('원본 표본 또는 라이선스의 체크섬을 확인하세요.')


def rms(x):
    return np.mean(x * x) ** .5


def db(amp):
    return np.round(20 * np.log10(amp + 1e-10), 1)


def encode(stem, raw, dest):
    with warnings.catch_warnings():
        warnings.simplefilter('ignore', WavFileWarning)  # REAPER의 추가 메타데이터
        rate, stereo = read(raw / (stem + '.wav'))
    if rate != RATE or stereo.shape[1] != 2 or stereo.dtype != np.int32:
        raise ValueError(stem)
    # 24비트 좌우 채널을 모노로 합칠 때 고음의 위상 상쇄를 줄인다.
    a, b = stereo.astype('float64').T / 2**31
    attack = RATE // 4
    if rms(a[:attack]) < rms(b[:attack]):
        a, b = b, a
    if rms(a[:attack] + b[:attack]) < 1.53 * rms(a[:attack]):
        x = .83 * a + .17 * b
    else:
        x = .61 * a + .39 * b

    strike = stem.startswith('v')
    start = 0
    if strike:
        power = np.abs(x)
        peak = power.max()
        start = max(0, min(np.argmax(power > peak * .01) - 32,
                           np.argmax(power > peak * .1) - int(.002 * RATE)))
    x = x[start:start + round(SECONDS[stem] * RATE / 1152) * 1152]
    x[:20] *= np.sin(np.linspace(0, np.pi * .5, 20)) ** 2
    fade = int(RATE * (min(.7, SECONDS[stem] * .19) if strike else .19))
    x[-fade:] *= np.cos(np.linspace(0, np.pi * .5, fade)) ** 2
    if strike:
        # 타건 세기에 따른 최종 음량은 재생기가 정한다. 녹음된 두 강약의 음색을 보존한다.
        midi = int(stem.split('-')[1])
        level = np.interp(midi, [29, 45, 53, 61, 69, 77, 85], [-18.6, -18.5, -19.7, -19.4, -20.8, -22.7, -25])
        gain = min(level - db(rms(x[:attack])), -2.5 - db(np.abs(x).max()))
        x *= 10 ** (gain / 20)

    # Xing 헤더로 디코더가 앞쪽 인코더 지연과 뒤쪽 여백을 제거할 수 있게 한다.
    subprocess.run([
        'ffmpeg', '-nostdin', '-hide_banner', '-loglevel', 'error', '-threads', '1', '-y',
        '-f', 'f32le', '-ar', str(RATE), '-ac', '1', '-i', 'pipe:0', '-map_metadata', '-1',
        '-codec:a', 'libmp3lame', '-b:a', '80k', '-ar', str(RATE), '-write_xing', '1',
        '-id3v2_version', '0', str(dest / (stem + '.mp3')),
    ], input=x.astype('<f4').tobytes(), check=True)


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('source', type=Path)
    parser.add_argument('output', type=Path)
    parser.add_argument('--bank', type=Path, default=Path('public/piano/knight.bin'))
    parser.add_argument('--download', action='store_true')
    args = parser.parse_args()
    prepare(args.source, args.download)
    args.output.mkdir(exist_ok=True, parents=True)
    for stem in sorted(SECONDS):
        encode(stem, args.source, args.output)

    # 한 번만 전송하고 각 MP3를 따로 디코딩한다. 앞의 네 바이트는 UTF-8 목차 길이.
    files = [(name, (args.output / (name + '.mp3')).read_bytes()) for name in sorted(SECONDS)]
    header = json.dumps([(name, len(data)) for name, data in files], separators=(',', ':')).encode()
    args.bank.parent.mkdir(exist_ok=True, parents=True)
    args.bank.write_bytes(struct.pack('<I', len(header)) + header + b''.join(data for _, data in files))
