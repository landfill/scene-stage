# 건물 앞 StepChase 오락기 검수

각 이미지는 같은 URL·카메라·뷰포트로 `main`의 `b02d0dc`와 `feat/cabinets-per-venue`를 캡처해 나란히 붙였다. 왼쪽이 main, 오른쪽이 작업 브랜치다. `overview`는 안내판에서 해당 건물을 골랐을 때 도착하는 정면 전경이고, `approach`는 광장에서 건물 쪽을 보는 대표 시점이다. 데스크톱은 1440×900, Pixel 7은 390×844 뷰포트다.

| 건물 | 오락기 위치 (x, z), 자리 이유와 보이는 점 | 정면 overview | 광장 approach |
| --- | --- | --- | --- |
| 88번가 피아노홀 | (-8.5, -20.5), 서쪽 앞마당 가장자리. 정면 포스터 열과 입구 앞을 비운다. 비교에서 두 시점 모두 포스터·문·입간판이 그대로 보인다. | [데스크톱](comparisons/hall-overview-desktop.png) · [Pixel 7](comparisons/hall-overview-pixel7.png) | [데스크톱](comparisons/hall-approach-desktop.png) · [Pixel 7](comparisons/hall-approach-pixel7.png) |
| 12번가 재즈바 | (-12.55, -6.2), 기존 남쪽 화단 자리 유지. 포스터와 문이 있는 정면 동선 바깥이다. 비교에서 외관과 입구가 가려지지 않는다. | [데스크톱](comparisons/bar-overview-desktop.png) · [Pixel 7](comparisons/bar-overview-pixel7.png) | [데스크톱](comparisons/bar-approach-desktop.png) · [Pixel 7](comparisons/bar-approach-pixel7.png) |
| 24번가 극장 | (0.3, 14.5), 서쪽 앞마당 가장자리. 극장 문·유리창·안내판을 비운다. 비교에서 차양의 큰 포스터와 출입구가 보인다. | [데스크톱](comparisons/cinema-overview-desktop.png) · [Pixel 7](comparisons/cinema-overview-pixel7.png) | [데스크톱](comparisons/cinema-approach-desktop.png) · [Pixel 7](comparisons/cinema-approach-pixel7.png) |
| 52번가 카드룸 | (10.3, -5.0), 광장 북동쪽 끝으로 옮겼다. 동쪽 화단 길의 입간판, 카드룸 유리창·문, 판을 잃은 사람 자리와 겹치지 않는다. 해당 건물 정면을 보는 비교에서 유리창과 입구가 모두 보이고 오락기는 화면 밖에 있다. | [데스크톱](comparisons/cafe-overview-desktop.png) · [Pixel 7](comparisons/cafe-overview-pixel7.png) | [데스크톱](comparisons/cafe-approach-desktop.png) · [Pixel 7](comparisons/cafe-approach-pixel7.png) |
| 1번가 갤러리 | (2.0, 3.0), 남쪽 앞마당 가장자리. 유리문과 작품 창 앞을 비운다. 비교에서 작품 창·문과 광장 안내판이 가려지지 않는다. | [데스크톱](comparisons/gallery-overview-desktop.png) · [Pixel 7](comparisons/gallery-overview-pixel7.png) | [데스크톱](comparisons/gallery-approach-desktop.png) · [Pixel 7](comparisons/gallery-approach-pixel7.png) |

건물별로 오락기 앞에 섰을 때의 상호작용 자세도 점검했다. 다섯 자세는 모두 걸을 수 있고 건물 출입 버튼이 놓인 정면 중앙과 겹치지 않는다. 카드룸 오락기는 이전 위치 (13.8, -10.5)에서 정면 창을 가려 북동쪽 가장자리로 이동했다. 이 변경으로 카드룸 비교 화면에는 오락기가 보이지 않지만, 유리창과 입구를 가리는 물체가 없음을 같은 프레임에서 확인할 수 있다.

캡처 URL은 overview가 `/piano-hall`, `/jazz-bar`, `/cinema`, `/card-room`, `/gallery`이고, approach는 각각 `?shot=plaza`, `?shot=jazz-yard`, `?shot=cinema`, `?shot=cafe`, `?shot=gallery`다. 모든 캡처에 `q=low&npc=0`을 적용했다. 화면을 좌우로 나눈 비교 PNG가 각 링크의 파일이다.

주소 규칙: 재즈바는 `/games/stepchase` 및 `/games/stepchase/play`를 유지한다. 나머지 오락기는 같은 경로에 `?at=hall`, `?at=cinema`, `?at=cafe`, `?at=gallery`를 붙여 위치를 구분한다. 정적 상세 페이지 경로와 충돌하지 않는다.

성능: 다섯 대의 모델을 재질별 8개 메시로 합쳐 draw call은 8회(한 대일 때와 동일)다. 이전 구현에서 측정한 180개 `requestAnimationFrame` 간격은 데스크톱과 Pixel 7 에뮬레이션 모두 평균·중앙값·95백분위 16.67ms였으며 missed frame은 없었다. 이 값은 60Hz 화면 주사 간격이지 GPU 렌더 시간 단독 측정치는 아니다.
