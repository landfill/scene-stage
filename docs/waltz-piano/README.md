# 〈느린 오후의 왈츠〉 피아노 비교

[공연장](https://artstreet.life/works/slow-afternoon-waltz/play) 입구에서 **장면**을 열고 그랜드 또는 업라이트를 고른다. 사진을 누르면 해당 시점부터, 장면 창을 닫고 입장하면 원래의 시작 위치부터 듣는다. 입장할 때 고른 음원만 받는다. 기본값은 그랜드이며 업라이트를 불러오지 못하면 그랜드로 복구한다. 다른 여섯 곡에는 적용하지 않는다.

## 같은 18.896초 듣기

처음 13마디의 타건 101개를 같은 시각, 음높이, 세기로 재생했다. 그중 49개가 약타다. Chromium의 48kHz Web Audio로 렌더링했다. 비교용 파일에만 고정 이득과 끝 0.18초의 페이드아웃을 적용했다. 세 MP3를 다시 디코딩해 측정한 통합 음량은 모두 −20.44 LUFS다.

| 비교 음원 | 공연장 링크 | 최대 피크 |
| --- | --- | ---: |
| [그랜드 원음](grand-dry.mp3) | [추가 잔향 없이 재생](https://artstreet.life/works/slow-afternoon-waltz/play?piano=grand-dry&t=0) | −7.08 dBTP |
| [업라이트 원음](upright-dry.mp3) | [추가 잔향 없이 재생](https://artstreet.life/works/slow-afternoon-waltz/play?piano=upright-dry&t=0) | −6.38 dBTP |
| [업라이트와 짧은 실내 반사](upright.mp3) | [업라이트로 재생](https://artstreet.life/works/slow-afternoon-waltz/play?piano=upright&t=0) | −6.32 dBTP |

첫 반주의 반복 화음이 그랜드보다 둥글게 들리고 낮은 음과 멜로디의 강약 차이가 잘 드러난다. 약한 음만 울리는 13곳에서 타건 직전 30ms와 직후 10~40ms의 RMS 증가량 중앙값은 각각 4.44, 5.65, 5.75dB였다. 짧은 반사를 넣어도 다음 박의 윤곽을 유지했다. 음색의 선호와 실제 녹음의 감쇠 길이를 고려해 선택 기능으로 제공한다.

## 음원과 동기화

- VCSL Knight의 연주자 위치 녹음 가운데 세기 0.60 미만은 vl1, 그 외는 vl2를 쓴다. 타건 27개는 MIDI 29~85에서 4반음 간격으로 고른 뒤 곡에 쓰지 않는 약타를 제외했다. 해제 8개는 8반음 간격이다. 해당 건반에 맞춰 음높이를 조정한다. 페달 ON/OFF 2개를 더해 총 37개다.
- 671개 타건과 해제, 186회 페달 전환을 곡 시계로 예약한다. 건반을 놓는 소리는 페달이 울림을 끝내는 때와 구별한다. 탐색과 속도 변경 시 지나간 해제음을 재생하지 않는다. 손을 끌 때 그 손의 예약만 거둔다. 0.39초 실내 반사와 기계음은 업라이트에만 더한다.
- 음원마다 소리가 커지는 속도에는 차이가 있다. 같은 시각에 시작했을 때 업라이트의 파형이 자체 최대 진폭의 10%에 도달하는 시점은 그랜드보다 약 2~14ms 빠르다. 이를 맞추기 위해 건반이나 악보를 이동시키지 않았다.
- 원속도에서는 671음 모두 건반을 놓을 때까지 녹음 길이가 충분하다. 마지막 화음의 다섯 음은 원속도에서 페달 여운이 끝나기 전에, 50%·75%에서는 건반을 놓기 전에 자연 감쇠한다. 나머지 666음은 반속까지 건반을 놓을 때를 포함한다.

## 준비 비용

로컬 Chromium에서 HTTP 캐시를 끄고 48kHz 오디오 컨텍스트로 두 번 예열 후 12회씩 교차 측정했다. 표의 시간은 피아노 객체 생성부터 표본 디코딩 완료까지의 중앙값이다. 측정용 코드에서 모듈을 미리 묶었으므로 실제 배포 서버의 자바스크립트 전송과 휴대폰 지연은 포함하지 않는다.

| 음원 | 표본 요청 | 압축 용량 | 디코딩 후 PCM | 준비 시간 |
| --- | ---: | ---: | ---: | ---: |
| Salamander | 19 | 874,431바이트 | 16,512,000바이트 | 230.7ms |
| Knight | 1 | 863,410바이트 | 16,195,012바이트 | 159.8ms |

## 출처와 사용 권한

**웹 배포**에 쓰는 Knight는 Simon Dalzell(Ivy Audio)이 녹음한 [VCSL 업라이트](https://github.com/sgossner/VCSL/tree/c1ea7bcc3c7309650ab0da9d15c9cd1fbc4a4c7e/Chordophones/Zithers/Upright%20Piano%2C%20Knight)다. [CC0 1.0](../../public/piano/CC0-1.0.txt)으로 제공된다. [변환 스크립트](../../scripts/knight-samples.py)는 고정한 원본 판과 체크섬을 확인한 뒤 모노 변환, 앞뒤 정리, 레벨 보정, 페이드 및 MP3 인코딩을 한다. 묶음 파일의 SHA-256은 `1fc35d94943cb915ae640267b7fb4a139b0d76bf6fffc14b15539c23cdeb6131`이다.

**비교 음원과 영상**에서 업라이트는 위 CC0 녹음을 사용한다. 그랜드는 Alexander Holm의 [Salamander Grand Piano V3](https://archive.org/details/SalamanderGrandPianoV3), [CC BY 3.0](https://creativecommons.org/licenses/by/3.0/)이다. 웹과 비교 음원 모두 Tone.js가 배포한 표본을 모노 변환, 자르기, 음량 보정 후 음높이와 강약을 바꾸어 연주했다. 그랜드를 영상에 활용할 경우 저자, 원본, 변경 내용, 라이선스를 함께 표시한다. 기존 게시 영상은 수정하지 않았다. 이 설명은 악기 표본에 대한 것으로 곡 자체의 권리와는 별개다.

```sh
python3 scripts/knight-samples.py /tmp/knight/source /tmp/knight/encoded --download
npm test -- --project=desktop piano-knight.spec.mjs street-waltz-sound.spec.mjs
```
