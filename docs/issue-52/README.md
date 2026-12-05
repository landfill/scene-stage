# 아트스트리트의 다섯 번지

`main`의 `308af89`와 `feat/issue-52-artstreet-names`를 비교했다. 피아노홀 정면·입간판·로딩 막은 네온을 조정한 뒤 다시 촬영했고, 나머지 장면은 구현 커밋 `b299470`에서 촬영했다.

| 번지 | 간판 이름 | 영문 |
| --- | --- | --- |
| 88 | 88번가 피아노홀 | 88th St. Piano Hall |
| 12 | 12번가 재즈바 | Twelve Bar |
| 24 | 24번가 극장 | Cinema 24 |
| 52 | 52번가 카드룸 | Fifty-Two |
| 1 | 1번가 갤러리 | One of One |

영문 다섯 이름은 원문 대소문자와 철자를 유지했다. 약도에는 번지수만 적었다. 굴뚝에는 ‘아트스트리트’를 세로로 칠했고, 재즈바 벽에는 ‘12번가 음반점 / 12TH ST. RECORDS’를 남겼다. 카드룸 위층 왼쪽 창 너머는 책장이 두 단 있는 서재다. 피아노홀 유리문 오른쪽 명판 전체가 [피아노홀 유튜브 채널](https://www.youtube.com/@88thStPianoHall)로 이어진다.

## 변경 파일

| 파일 | 변경한 이유 |
| --- | --- |
| `src/street/layout.ts` | 이름·영문·번지수·문 위 간판 글자와 건물 앞 안내판의 현재 위치를 한데 정의했다. |
| `src/street/labels.ts`, `world.ts` | 안내판에 방향과 새 이름을 나란히 쓰고 약도와 법랑 주소판에 같은 번지수를 썼다. 정면 네온·깃발·칠 간판·칠판·작품 입간판과 채널 명판에 글자와 도안을 그렸다. |
| `src/street/district.ts`, `props.ts`, `textures.ts` | 넓힌 피아노홀 간판과 클릭 위치, 굴뚝의 세로 글씨, 극장 외벽 번호, 창 너머 책장을 장면에 배치했다. 재즈바 주소판은 아치 돌 장식 아래로 내리고, 광장을 보는 입간판 바깥쪽에 칠판을 붙였다. |
| `src/street/loading.ts`, `main.ts` | 실루엣의 네온·극장 번호·굴뚝 글자, 로딩 막·화면 위 표지·낭독 안내를 바꿨다. 채널 링크는 장면 속 명판에 맞춰 투영한다. |
| `src/street/people.ts`, `rooms.ts`, `sound.ts` | 등장인물 위치, 감상실, 주변음 설명의 장소 이름을 갱신했다. |
| `src/games/holdem/index.ts` | 게임 제목에 ‘아트스트리트’를 붙였다. |
| `index.html`, `scripts/detail-pages.mjs` | 루트 제목·설명·OG에 재즈바를 포함했다. 작품과 감상 페이지 제목·OG 제목은 작품명, 건물명, 마을 이름 순서다. `/street`의 HTML은 main에서 이미 루트 템플릿으로부터 생성된다. |
| `tests/street.spec.mjs`, `README.md` | 새 안내판 이름과 게임 입장·공유 제목·채널 링크를 검사하고 거리 설명을 갱신했다. |

## 전후 화면

각 파일의 왼쪽이 main, 오른쪽이 이 브랜치다. 각 쌍은 같은 Chrome, 같은 화면 크기와 카메라 위치·방향·화각으로 찍었다. 데스크톱은 1440×900, 모바일은 Pixel 7 에뮬레이션 390×844이고 두 기기 모두 DPR 1, `q=low`, 동작 줄이기를 사용했다. 표제 띠를 제외한 각각의 화면은 원래 해상도다. 이번에 다시 찍은 여섯 쌍에서 main 쪽 원본은 이전 촬영과 픽셀 단위로 같았다. 데스크톱 입간판과 모바일 세로 로딩 막은 비교 이미지 전체가 이전 파일과 같았다.

기준 화면 모드에서 사람과 장면 움직임을 고정했다. 안내판은 `sign-entry`, 피아노홀 입간판은 `stands` 시점이다. 다른 장면은 브라우저의 촬영용 카메라로 위치와 방향을 지정했다. 굴뚝 사진은 같은 광장 시점에서 양쪽 모두 4배 확대했고, 서재 사진은 카메라를 창 높이 6.1m에 맞췄다. 로딩 막은 마지막 불이 켜진 DOM을 페이드 직전에 고정했다.

| 장면 | 데스크톱 | 모바일 |
| --- | --- | --- |
| 로딩 막 | [전후](desktop-loading.webp) | [전후](mobile-loading.webp) |
| 화면 위 표지 | [전후](desktop-hud.webp) | [전후](mobile-hud.webp) |
| 들머리 안내판과 약도 | [전후](desktop-directory.webp) | [전후](mobile-directory.webp) |
| 피아노홀 네온 | [전후](desktop-hall.webp) | [전후](mobile-hall.webp) |
| 피아노홀 입간판 | [전후](desktop-stands.webp) | [전후](mobile-stands.webp) |
| 유튜브 명판 | [전후](desktop-channel.webp) | [전후](mobile-channel.webp) |
| 재즈바 정면 | [전후](desktop-bar.webp) | [전후](mobile-bar.webp) |
| 음반점의 옛 칠 간판 | [전후](desktop-ghost.webp) | [전후](mobile-ghost.webp) |
| 셋 리스트 칠판 | [전후](desktop-jazzboard.webp) | [전후](mobile-jazzboard.webp) |
| 극장 번호와 차양 | [전후](desktop-cinema.webp) | [전후](mobile-cinema.webp) |
| 극장 세로 간판 | [전후](desktop-blade.webp) | [전후](mobile-blade.webp) |
| 카드룸 정면 | [전후](desktop-cafe.webp) | [전후](mobile-cafe.webp) |
| 카드룸 위층 서재 | [전후](desktop-library.webp) | [전후](mobile-library.webp) |
| 굴뚝 | [전후](desktop-chimney.webp) | [전후](mobile-chimney.webp) |
| 갤러리 벽 간판 | [전후](desktop-gallery.webp) | [전후](mobile-gallery.webp) |
| 88번 주소판 | [전후](desktop-plate-hall.webp) | [전후](mobile-plate-hall.webp) |
| 12번 주소판 | [전후](desktop-plate-bar.webp) | [전후](mobile-plate-bar.webp) |
| 24번 주소판 | [전후](desktop-plate-cinema.webp) | [전후](mobile-plate-cinema.webp) |
| 52번 주소판 | [전후](desktop-plate-cafe.webp) | [전후](mobile-plate-cafe.webp) |
| 1번 주소판 | [전후](desktop-plate-gallery.webp) | [전후](mobile-plate-gallery.webp) |

- 피아노홀 정면 네온에서 두 이름 사이의 작은 건반 그림을 없앴다. 데스크톱과 모바일 모두 한글과 영문이 두 줄로 보이고 글자 주위에는 빛 번짐이 남는다. 입간판 시점에서는 정면 네온이 화면 위로 벗어나며, 작품 포스터 위 머리띠의 이름은 작게 보인다. 채널 명판의 두 줄과 테두리는 근접 화면에서 함께 보인다.
- 재즈바 정면에는 겹음표, 영문 네온, 파란 한글 줄이 보인다. 그 위 벽돌의 옛 칠 간판은 대비가 낮고 영문 획은 군데군데 끊겨 있다. 모바일 근접 사진에서는 왼쪽 음표 일부가 프레임 밖에 있고, 정면 사진에서는 음표까지 보인다. 셋 리스트의 머리글과 네 곡은 칠판 안에 들어간다.
- 극장 외벽의 24는 포스터 오른쪽에 있다. 차양에서 올라오는 빛과 줄전구가 외벽 앞을 지난다. 세로 간판에서는 ‘극장’ 아래에 작은 번호가 보인다. 갤러리의 한글 둘째 줄도 원경에서는 작다.
- 광장 정면에서 보는 카드룸 네온은 카드 두 장 오른쪽에 놓인다. 창 정면에서는 책장 위로 창틀과 등 빛이 겹친다. 굴뚝의 여섯 글자는 벽돌보다 밝고 날이 어두워 대비는 낮다.
- 모바일 안내판에서 다섯 화살표의 이름과 오른쪽 거리는 분리되어 보인다. 약도 번호와 화면 위 표지는 작다. 주소판 근접 화면에서는 다섯 번호가 모두 법랑 테두리 안에 있다.
- 로딩 제목은 데스크톱에서 한 줄, 모바일에서 두 줄이다. 데스크톱 실루엣에서 피아노홀 네온은 줄전구 아래, 유리문 위에 한 줄로 들어간다. SVG에서 글자 폭은 약 116, 건물 폭은 320이다. 모바일 세로(390×844)에서는 가로 그림의 가운데만 보여 피아노홀이 왼쪽 화면 밖에 있다. 모바일 가로(844×390)에서는 건물 양옆에 여백을 두고 문 위에 이름이 보인다.

## 검사 기록

피아노홀 네온 수정 후 `npm run build`가 통과했다. `npm test -- tests/street.spec.mjs --reporter=line`은 총 52개 중 49개 통과, 기기 조건으로 2개 생략, 1개 실패였다. 실패한 검사는 아래에 기록한 데스크톱 카드룸의 `data-ready` 대기였고 모바일의 같은 검사는 통과했다.

초기 구현 커밋의 검사 결과는 다음과 같다.

- `npm run build` 통과. TypeScript, Vite, `scripts/detail-pages.mjs`의 정적 HTML 생성과 포스터 자리 검사까지 실행했다. 첫 화면과 생성된 `/street`의 HTML이 같고, 건물 5개의 제목과 작품·감상 28개 페이지의 제목·OG 제목·정식 주소를 대조했다.
- 임시 데이터에서 `window-light`를 재즈바로 옮겨 포스터를 다섯 장으로 만들자 기존 빌드 검사가 `12번가 재즈바 포스터 자리 초과: 작품/자리 5/4`로 실패했다.
- 데스크톱과 모바일에서 피아노홀 명판을 직접 클릭해 정확한 채널 주소의 새 탭이 열리고 원래 건물 경로가 유지되는지 확인했다. 목적지 응답은 로컬에서 대체했다. 두 기기에서 카드룸 게임 머리글도 확인했다.
- 기본 Playwright 실행은 194개 중 127개 통과, 1개 실패, 조건부 생략 66개였다.
- 같은 빌드에서 `DECK=1`로 `tests/archive.spec.mjs` 전체를 추가 실행했다. 98개 통과, 기기 전용 2개 생략. #24의 Kenny G ‘세 번 넣고 꺼내기’는 데스크톱 18.5초, 모바일 18.4초로 통과했다. 두 실행의 중복을 제외하면 총 194개 중 189개 통과, 기존 실패 1개, 기기 조건으로 생략한 검사 4개다.
- 데스크톱에서 카드룸 주소로 바로 들어오는 기존 실패는 `308af89`와 `b299470` 빌드 양쪽에서 재현했다. 기본 품질로 `/card-room`을 열면 `legsTo` 재귀에서 `Maximum call stack size exceeded`가 발생했고 `data-ready`가 설정되지 않았다. 낮은 품질에서는 두 기기 모두 게임 화면에 들어갔다.
- 기본 OG 이미지 `public/street/og.jpg`는 작업 표에 없는 기존 정적 사진이다. 사진 속 안내판에는 예전 ‘오늘의 장면 & 오늘의 무대’가 보인다. 공유 제목과 설명은 새 이름을 쓴다.
- 옛 이름에 대해 대소문자를 구분한 `git grep -nI -E` 결과는 작업 표 밖에 있는 두 문서뿐이다. 이전 실패를 기록한 `docs/issue-16/포스터-자리-검사.md`의 1·3·8·9·11행과, 이식 당시 게임·공연장을 설명하는 `integration/README.md`의 21·55행이다. 화면에 쓰는 코드·메타데이터·루트 README에는 일치가 없다.
