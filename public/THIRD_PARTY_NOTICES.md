# 출처와 라이선스

## 88번가 피아노홀

- 업라이트는 Simon Dalzell(Ivy Audio)이 녹음한 [VCSL Knight](https://github.com/sgossner/VCSL/tree/c1ea7bcc3c7309650ab0da9d15c9cd1fbc4a4c7e/Chordophones/Zithers/Upright%20Piano%2C%20Knight) 표본을 사용합니다. [CC0 1.0](/piano/CC0-1.0.txt)으로 제공되며 강약별 타건과 해제 및 페달 소리를 모노 변환하고 길이와 음량을 조정해 MP3로 묶었습니다.
- 그랜드는 Alexander Holm의 [Salamander Grand Piano V3](https://archive.org/details/SalamanderGrandPianoV3)를 사용합니다. [CC BY 3.0](https://creativecommons.org/licenses/by/3.0/)에 따라 모노 변환한 표본의 길이와 음량을 조정했습니다. [원본과 변경 내역](/media/piano/LICENSE.txt)

## StepChase

Surroundyou의 [landfill/StepChase](https://github.com/landfill/StepChase)에서
[커밋 `7f555bfd3718e9658ae792c2c5ee2e4c7a83756c`](https://github.com/landfill/StepChase/tree/7f555bfd3718e9658ae792c2c5ee2e4c7a83756c)의
1인 캠페인과 온라인 2인 대전을 옮겼습니다. 기준 커밋에서 별도 소프트웨어 라이선스 표기를 찾지 못했습니다.
[공개 원본 서비스](https://step-chase.vercel.app/)

## 종로 구구주의보

Surroundyou의 [종로 구구주의보](https://jongno-gugu.vercel.app/)에서 게임 코드와 구운 모델·그림·음원을 옮겼습니다.
Three.js(MIT, Copyright © 2010-2026 three.js authors)와 아래 Black Han Sans, Do Hyeon 글꼴을 사용합니다.

## 오락기 글꼴

StepChase의 Black Han Sans, Noto Sans KR, Orbitron과 종로 구구주의보의 Black Han Sans, Do Hyeon은 Fontsource에서 받았습니다.
네 글꼴이 배포하는 SIL Open Font License 1.1 전문과 각 저작권 표기를 아래에 싣습니다.

```text
Copyright 2015 The Black Han Sans Project Authors (https://github.com/zesstype/Black-Han-Sans)
Google Inc.
Copyright 2018 The Orbitron Project Authors (https://github.com/theleagueof/orbitron)
Copyright 2018 The Do Hyeon Project Authors

This Font Software is licensed under the SIL Open Font License, Version 1.1.
This license is copied below, and is also available with a FAQ at:
http://scripts.sil.org/OFL


-----------------------------------------------------------
SIL OPEN FONT LICENSE Version 1.1 - 26 February 2007
-----------------------------------------------------------

PREAMBLE
The goals of the Open Font License (OFL) are to stimulate worldwide
development of collaborative font projects, to support the font creation
efforts of academic and linguistic communities, and to provide a free and
open framework in which fonts may be shared and improved in partnership
with others.

The OFL allows the licensed fonts to be used, studied, modified and
redistributed freely as long as they are not sold by themselves. The
fonts, including any derivative works, can be bundled, embedded,
redistributed and/or sold with any software provided that any reserved
names are not used by derivative works. The fonts and derivatives,
however, cannot be released under any other type of license. The
requirement for fonts to remain under this license does not apply
to any document created using the fonts or their derivatives.

DEFINITIONS
"Font Software" refers to the set of files released by the Copyright
Holder(s) under this license and clearly marked as such. This may
include source files, build scripts and documentation.

"Reserved Font Name" refers to any names specified as such after the
copyright statement(s).

"Original Version" refers to the collection of Font Software components as
distributed by the Copyright Holder(s).

"Modified Version" refers to any derivative made by adding to, deleting,
or substituting -- in part or in whole -- any of the components of the
Original Version, by changing formats or by porting the Font Software to a
new environment.

"Author" refers to any designer, engineer, programmer, technical
writer or other person who contributed to the Font Software.

PERMISSION & CONDITIONS
Permission is hereby granted, free of charge, to any person obtaining
a copy of the Font Software, to use, study, copy, merge, embed, modify,
redistribute, and sell modified and unmodified copies of the Font
Software, subject to the following conditions:

1) Neither the Font Software nor any of its individual components,
in Original or Modified Versions, may be sold by itself.

2) Original or Modified Versions of the Font Software may be bundled,
redistributed and/or sold with any software, provided that each copy
contains the above copyright notice and this license. These can be
included either as stand-alone text files, human-readable headers or
in the appropriate machine-readable metadata fields within text or
binary files as long as those fields can be easily viewed by the user.

3) No Modified Version of the Font Software may use the Reserved Font
Name(s) unless explicit written permission is granted by the corresponding
Copyright Holder. This restriction only applies to the primary font name as
presented to the users.

4) The name(s) of the Copyright Holder(s) or the Author(s) of the Font
Software shall not be used to promote, endorse or advertise any
Modified Version, except to acknowledge the contribution(s) of the
Copyright Holder(s) and the Author(s) or with their explicit written
permission.

5) The Font Software, modified or unmodified, in part or in whole,
must be distributed entirely under this license, and must not be
distributed under any other license. The requirement for fonts to
remain under this license does not apply to any document created
using the Font Software.

TERMINATION
This license becomes null and void if any of the above conditions are
not met.

DISCLAIMER
THE FONT SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND,
EXPRESS OR IMPLIED, INCLUDING BUT NOT LIMITED TO ANY WARRANTIES OF
MERCHANTABILITY, FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT
OF COPYRIGHT, PATENT, TRADEMARK, OR OTHER RIGHT. IN NO EVENT SHALL THE
COPYRIGHT HOLDER BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER LIABILITY,
INCLUDING ANY GENERAL, SPECIAL, INDIRECT, INCIDENTAL, OR CONSEQUENTIAL
DAMAGES, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING
FROM, OUT OF THE USE OR INABILITY TO USE THE FONT SOFTWARE OR FROM
OTHER DEALINGS IN THE FONT SOFTWARE.
```

## 온라인 대전 라이브러리

[Trystero](https://github.com/dmotz/trystero)의 코어와 Nostr 모듈을 사용합니다. Nostr 모듈에는 [noble-secp256k1](https://github.com/paulmillr/noble-secp256k1)이 포함됩니다.

```text
Copyright (c) 2021 Dan Motzenbecker
Copyright (c) 2019 Paul Miller (https://paulmillr.com)

Permission is hereby granted, free of charge, to any person
obtaining a copy of this software and associated documentation
files (the "Software"), to deal in the Software without
restriction, including without limitation the rights to use,
copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the
Software is furnished to do so, subject to the following
conditions:

The above copyright notice and this permission notice shall be
included in all copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND,
EXPRESS OR IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES
OF MERCHANTABILITY, FITNESS FOR A PARTICULAR PURPOSE AND
NONINFRINGEMENT. IN NO EVENT SHALL THE AUTHORS OR COPYRIGHT
HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER LIABILITY,
WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING
FROM, OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR
OTHER DEALINGS IN THE SOFTWARE.
```

# 재즈바 공연 〈세 사람의 크리스마스〉

## Rain Rig, Snow Rig

연주자 다섯 명의 얼굴·몸·의상 메시와 뼈대. © Blender Foundation | [studio.blender.org](https://studio.blender.org), [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). 원본 공연에서 고친 얼굴과 의상을 바탕으로, 얼굴 비율을 다듬고 점을 줄이고 텍스처를 2D 그림으로 다시 그렸다(`public/christmas-trio/`).

## Salamander Grand Piano V3

공연 녹음(`public/christmas-trio/band.mp3`)의 피아노 소리. Alexander Holm, [CC BY 3.0](https://creativecommons.org/licenses/by/3.0/). 원본 공연의 녹음을 그대로 쓴다.
