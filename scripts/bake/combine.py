"""시험: 빛 묶음별로 구운 갤러리 라이트맵을 세기 배분대로 합쳐 웹용 한 장으로 만든다(다시 굽지 않고 배분만 바꾼다).

    python scripts/bake/combine.py <굽기 폴더> <public/street/bake> [묶음=세기 또는 묶음=빨강,초록,파랑 ...]
    예) python scripts/bake/combine.py out public/street/bake sky=0.55,0.38,0.45 wash=0.55 steps=0.5

- 입력: <굽기 폴더>/groups/<묶음>.npy(scripts/bake/gallery.py, 조도/π, 아래 줄부터), <굽기 폴더>/gallery.glb
- 출력: gallery-lightmap.webp(sRGB 8비트, 위 줄부터 = glTF의 라이트맵 UV), gallery.json(scale: 텍스처 1.0이 뜻하는 값), gallery.glb
"""
import json
import os
import shutil
import sys

import numpy as np
from PIL import Image

src, dst = sys.argv[1], sys.argv[2]
weights = {'sky': 1, 'street': 1, 'down': 1, 'wash': 1, 'steps': 1, 'interior': 1}
extra = {}
for a in sys.argv[3:]:
    k, v = a.split('=')
    if k in weights:
        weights[k] = [float(x) for x in v.split(',')] if ',' in v else float(v)
    else:
        extra[k] = float(v)
os.makedirs(dst, exist_ok=True)

total = None
for g, w in weights.items():
    px = np.load(os.path.join(src, 'groups', g + '.npy')) * np.asarray(w, dtype=np.float32)  # 한 값이면 세기, 셋이면 색마다
    total = px if total is None else total + px
total = np.flipud(total)  # 블렌더 그림은 아래 줄부터

# 텍스처 1.0 = 밝은 쪽 0.3%를 넘는 값(업라이트 바로 위처럼 더 밝은 곳은 잘린다)
scale = float(np.percentile(total, 99.7))
enc = np.clip(total / scale, 0, 1)
enc = np.where(enc <= 0.0031308, enc * 12.92, 1.055 * np.power(enc, 1 / 2.4) - 0.055)
img = Image.fromarray((enc * 255 + 0.5).astype(np.uint8), 'RGB')
quality = int(extra.pop('quality', 90))
img.save(os.path.join(dst, 'gallery-lightmap.webp'), quality=quality, method=6)
shutil.copy(os.path.join(src, 'gallery.glb'), os.path.join(dst, 'gallery.glb'))
meta = {'scale': round(scale, 5), 'weights': weights, **{k: v for k, v in extra.items()}}
json.dump(meta, open(os.path.join(dst, 'gallery.json'), 'w'), indent=1)
print(json.dumps(meta), 'webp', os.path.getsize(os.path.join(dst, 'gallery-lightmap.webp')), 'bytes')
