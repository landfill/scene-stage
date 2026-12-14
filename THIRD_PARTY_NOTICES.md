# 피아노 연주자의 손

## WebXR generic-hand

`@webxr-input-profiles/assets` **1.0.20**의 왼손과 오른손 메시를 원본 크기로 회전해 연주자의 손목에 배치하고, 원본 관절 위치·길이·방향을 함께 베이크했다. [원본 GLB와 프로필](https://cdn.jsdelivr.net/npm/@webxr-input-profiles/assets@1.0.20/dist/profiles/generic-hand/) · [패키지 라이선스](https://cdn.jsdelivr.net/npm/@webxr-input-profiles/assets@1.0.20/LICENSE.md)

MIT License

Copyright (c) 2019 Amazon

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is furnished
to do so, subject to the following conditions:

The above copyright notice and this permission notice (including the next
paragraph) shall be included in all copies or substantial portions of the
Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY, FITNESS
FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE AUTHORS
OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER LIABILITY,
WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM, OUT OF
OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE SOFTWARE.

## Hafnia Hands

Henning Pohl and Aske Mottelson (2022), *Hafnia Hands: A Multi-Skin Hand Texture Resource for Virtual Reality Research*. 커밋 `c9753a9912046d93d4733865ab7784a17c3460c4`의 Skin 2 텍스처 네 장을 WebP로 변환했다. Albedo·Normal은 512×512, Roughness·AmbientOcclusion은 256×256이다. [원본 텍스처](https://github.com/henningpohl/Hafnia-Hands/tree/c9753a9912046d93d4733865ab7784a17c3460c4/Hand%20models/Hands/Textures) · [논문](https://doi.org/10.3389/frvir.2022.719506) · [라이선스](https://github.com/henningpohl/Hafnia-Hands/blob/c9753a9912046d93d4733865ab7784a17c3460c4/LICENSE)

MIT License

Copyright (c) 2021 Aske Mottelson

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.

# 거리의 사람들

## Quaternius — Ultimate Modular Men & Women

Quaternius가 제작한 `Ultimate Modular Men & Women` 팩의 네 리깅 모델(`modular_men/Suit.glb`, `modular_men/Casual.glb`, `modular_women/Formal.glb`, `modular_women/Casual.glb`)에서 몸과 의상, 골격을 사용했다. `scripts/bake-street-npcs.mjs`로 법선을 다듬고 뼈를 20개로 줄인 뒤, 이 프로젝트의 피아노홀 연주자 두상과 머리카락을 단순화해 연결했다. 키 1.72m·발바닥 y=0에 맞추고 정점 속성을 양자화해 `public/street/npcs.glb`에 담았다. [Quaternius](https://quaternius.com/) · [원본 미러(quaternius-showcase)](https://github.com/trebeljahr/quaternius-showcase/tree/main/public/glb)

Creative Commons Zero v1.0 Universal (CC0 1.0) — Public Domain Dedication.
https://creativecommons.org/publicdomain/zero/1.0/
