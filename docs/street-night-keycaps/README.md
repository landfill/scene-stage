# 겨울 저녁의 광장과 닷츠 키캡

## 서울의 12월 19일

[거리 조명 #190](https://github.com/landfill/scene-stage/issues/190) · 2026년 12월 19일, 서울 시간대, Chromium 1220 × 790. 두 빌드 모두 `/?shot=clocks&npc=0&q=high`에서 새로고침 없이 시각만 바꿨다. 왼쪽의 시계탑과 오른쪽 전광판을 함께 보면 된다.

| 서울 | 변경 전 · fc2d470 | 변경 후 |
| --- | --- | --- |
| 12시 | ![기존 낮 광장](before-12.webp) | ![낮은 겨울 해와 시계탑 그림자](final-12.webp) |
| 17시 | ![기존 늦은 오후](before-17.webp) | ![노을이 남은 광장](final-17.webp) |
| 19시 | ![건물과 하늘에 남아 있던 노을](before-19.webp) | ![해가 지고 불이 켜진 피아노홀과 안내판](final-19.webp) |
| 22시 | ![기존 밤 광장](before-22.webp) | ![밤의 입구와 보도 주변 조명](final-22.webp) |

시계탑과 전광판은 기기의 현지 시각을 표시한다. 같은 순간의 태양 고도로 하늘과 거리 조명을 맞춘다. 서울의 겨울에는 17시 무렵에 노을이 지고 19시에는 직사광과 노을이 모두 사라진다. 창문이 먼저 밝아지고, 이어서 가로등과 그 주변 보도에 빛이 모인다. 같은 서울 19시라도 6월에는 해가 떠 있다.

- 브라우저가 제공하는 시간대의 대표 좌표를 사용한다. 위치 권한과 외부 API가 필요 없다. 실제 방문자의 위치와 대표 도시가 멀면 해가 지는 시각에 차이가 생긴다.
- 좌표가 없는 고정 시차 등은 북위 35도와 현재 UTC 시차의 기준 경선을 사용한다. 좌표표는 IANA tzdb의 공개 자료인 `zone.tab`에서 `node scripts/street-zones.mjs`로 갱신할 수 있다.
- [미 해군천문대의 태양 위치 근사식](https://aa.usno.navy.mil/faq/sun_approx)을 사용한다. 일광 절약 시간 전환 때도 태양의 이동은 이어진다. 그림자는 광원 방향이 약 1도 움직일 때 갱신한다.

## 닷츠 키캡 키링

수집함에서 키링을 직접 돌려 보는 방법은 [키링 4종의 각도별 화면과 모바일 검사 결과](../dots-viewer/README.md)에 정리했다.

[키캡 #189](https://github.com/landfill/scene-stage/issues/189) · 조조 정면과 알프레드 사선 실물 사진을 기준으로 비율을 잡았다. 조조 사진에서 흰 키캡의 밑변을 1로 보면 윗변은 약 0.75, 높이는 약 0.5, 분홍 하트의 폭은 약 1.2다. 윗면 가운데를 살짝 파고 옆면은 아래로 벌어지게 했다. 앞면의 검은 매듭 무늬, 뒤쪽 고리, 아래에 분리된 투명 스위치와 스프링이 두 시점에서 이어진다.

[뉴스1 현장 사진 원문 ↗](https://image.news1.kr/system/photos/2026/12/16/8267343/high.jpg/dims/optimize) · [기계와 투명 캡슐을 담은 현장 기사 ↗](https://www.econovill.com/news/articleView.html?idxno=761111)

| 실물에서 확인한 특징 | 변경 전 | 변경 후 · 정면 | 변경 후 · 사선 |
| --- | --- | --- | --- |
| 조조의 분홍 하트와 검은 선글라스 | ![이전 조조](before-jojo.webp) | ![조조 정면](after-jojo-front.webp) | ![조조 사선](after-jojo.webp) |
| 알프레드의 둥근 삼각형 몸체와 나비넥타이 | ![이전 알프레드](before-alfred.webp) | ![알프레드 정면](after-alfred-front.webp) | ![알프레드 사선](after-alfred.webp) |

### 거리에서 뽑기

서울 19시의 3D 거리에서 기계를 한 번 눌렀다. 앞선 사흘에 펠리페, 알프레드, 토드를 모은 기록을 준비하고 네 번째 뽑기를 진행했다. 아래는 각 단계에서 애니메이션을 멈춰 촬영한 화면이다.

| 배출구 | 보도에서 튀는 캡슐 | 잠시 나타나는 획득 알림 |
| --- | --- | --- |
| ![배출구 안의 조조](roll.webp) | ![투명 캡슐 안의 조조](bounce.webp) | ![거리에서 확인한 조조 획득](toast.webp) |

모바일 사진 거리에서도 같은 키캡을 사용한다. 알림이 사라진 뒤 **내 키캡**에서 모은 키캡을 누르면 크게 볼 수 있다. **정면 보기**와 **사선 보기**를 눌러도 획득 날짜와 수량은 그대로다.

| 변경 전 | 변경 후 | 작은 화면과 가로 화면 |
| --- | --- | --- |
| ![기존 획득 알림](before-toast.webp) | ![변경한 획득 알림](after-toast.webp) | ![320 × 568 화면](after-320.webp) |
| **844 × 390** | ![가로 화면의 수집함](after-844.webp) | [가로 화면 확대](after-844.webp) |

### 네 가지 키링

| 시점 | 펠리페 | 토드 | 알프레드 | 조조 |
| --- | --- | --- | --- | --- |
| 정면 | ![펠리페 정면](../../public/street/dots/felipe-front.webp) | ![토드 정면](../../public/street/dots/todd-front.webp) | ![알프레드 정면](../../public/street/dots/alfred-front.webp) | ![조조 정면](../../public/street/dots/jojo-front.webp) |
| 사선 | ![펠리페 사선](../../public/street/dots/felipe-angle.webp) | ![토드 사선](../../public/street/dots/todd-angle.webp) | ![알프레드 사선](../../public/street/dots/alfred-angle.webp) | ![조조 사선](../../public/street/dots/jojo-angle.webp) |

Blender에서 모델을 두 각도로 렌더링해 투명 WebP로 저장했다. 거리에서는 192px 축소본 네 장을 기계와 캡슐, 획득 알림에 공유한다. 수집함에서 선택한 키캡의 해당 시점만 512px로 불러온다. 네트워크 오류로 상세 이미지를 받지 못할 때는 정면 축소본을 표시한다.

### 재현과 검증

에셋을 수정할 때만 Blender 4.3과 ImageMagick이 필요하다. 일반 빌드와 배포에는 저장소의 WebP를 사용한다.

```sh
blender -b -t 4 -P scripts/render-dots.py -- /tmp/dots
sh scripts/dots-webp.sh /tmp/dots
```

```sh
npm run build
npm test -- tests/street-time-dots.spec.mjs tests/street-rendering.spec.mjs
```
