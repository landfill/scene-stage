# 오늘의 장면과 오늘의 무대

Kenny G의 〈Dying Young〉, 영화 〈Love Affair〉의 복셀 피아노 장면, Claude Artifact 〈After the Last Word〉를 모은 비디오 아카이브입니다. 밤 11시, 불이 꺼지기 전의 비디오 가게를 무대로 삼았습니다. 선반에서 테이프를 꺼내 뒷면을 읽고, 데크에 넣으면 방 안의 브라운관에서 작품이 바로 재생됩니다. 세 작품 모두 외부 사이트로 나가지 않고 이 서비스 안에서 돌아갑니다. TypeScript, Vite, Three.js로 만들었습니다.

## 로컬 미리보기

Node.js 22.12 이상에서 실행합니다.

```sh
npm ci
npm run build
npm run preview -- --port 4173
```

개발 중에는 `npm run dev`를 씁니다. 빌드와 개발 서버는 시작 전에 `scripts/prepare-media.mjs`로 녹음 파일을 `public/media/`에 꺼내 둡니다.

## 감상 흐름

| 단계 | 화면 | 주소 |
| --- | --- | --- |
| 고르기 | 선반의 테이프를 가리키면 TV 채널이 바뀌며 미리보기가 나옵니다. 분류 칩을 누르면 다른 분류의 테이프는 어둠 속으로 물러납니다. | `/`, `/?category=scene&tape=love-affair` |
| 꺼내 보기 | 테이프가 손으로 날아옵니다. 끌어서 돌리고, 누르면 뒷면(한 줄 문구, 장면 컷, 사양, 대여 카드)이 보입니다. | `/works/{slug}` |
| 데크에 넣기 | 카세트가 슬리브에서 빠져 데크로 들어갑니다. 방 조명이 낮아지고 TV가 방 한가운데로 옵니다. 브라운관이 켜지고 트래킹 노이즈 뒤에 작품이 재생됩니다. | `/works/{slug}/play` |
| 감상 | 데크 버튼·VFD 카운터·릴, 탐색 막대, 작품별 리모컨(Love Affair 시점·허밍, After the Last Word 카메라 고정)을 씁니다. TV 빛이 작품 소리에 맞춰 벽에 번집니다. | |
| 끝 | `■ END` 뒤에 테이프가 되감기고, 대여 카드에 반납 도장이 찍힙니다. 기록은 이 브라우저에만 남습니다. | |
| 꺼내기 | ⏏ 버튼이나 브라우저 뒤로가기로 카세트가 나오고 다시 손에 듭니다. | |

단축키는 `Space` 재생·정지, `←` `→` 10초 이동, `M` 작품 소리, `F` 전체 화면, `Esc` 닫기입니다. 효과음(데크 기계음, 브라운관 켜짐, 채널 노이즈, 도장)은 모두 Web Audio로 합성하며 머리의 스위치로 끌 수 있습니다. 동작 줄이기 설정에서는 날아가는 연출, 노이즈, 카메라 드리프트를 생략합니다.

## 구조

```
src/
  main.ts              방 전체의 라우팅과 연출(선반 → 손 → 데크 → TV)
  catalog.ts           작품 데이터와 주소
  room/                방 UI: views(마크업), tv(브라운관), deck(재생 세션), sound(공유 오디오·효과음), rental(대여 카드)
  player/types.ts      공통 플레이어와 작품 사이의 계약(mount → play/pause/seek/time/dispose)
  works/               작품 모듈. 작품마다 별도 청크로 감상할 때만 받습니다.
    kenny-g/           landfill/kennyG @ 7c94701 에서 이식
    love-affair/       landfill/LoveAffair @ 3a380a1 에서 이식
    after-the-last-word/  Claude Artifact 제작본 렌더러(engine.js)와 녹음 재생기
```

작품은 `mount(host, ctx)`로 TV 화면 영역 하나에만 그리고, 소리는 아카이브가 공유하는 AudioContext의 공통 출력단으로만 냅니다. 음소거와 TV 빛의 레벨 측정은 이 출력단 뒤에서 합니다. `dispose()`는 rAF·타이머·워커·오디오 노드·AudioWorklet·WebGL 자원·DOM을 모두 놓습니다. 원본 서비스와 원본 저장소는 그대로 두고, 이식한 코드는 이 저장소에서 따로 관리합니다. 바뀐 부분은 [원본 코드·자산 인수 문서](integration/README.md)에 정리했습니다.

## 작품 등록

1. 세로 표지를 `public/covers/`에 넣습니다.
2. [작품 데이터](src/data/works.json)에 레코드를 추가합니다. 고유한 `id`와 영문 소문자·숫자·하이픈으로 된 `slug`를 정합니다. `category`는 `jazz`, `music`, `scene` 중 하나입니다.
3. 제목, 부제, 아티스트 또는 원작, 소개, 뒷면 한 줄(`backline`), 태그, 표지 경로와 대체 설명, 옆면 제목(`spine`), 포장 색(`ink`, `paper`), 상영 시간(초, `runtime`)을 적습니다.
4. `experienceType`은 `embedded`, `originalUrl`에는 원본 서비스의 HTTPS 주소를 둡니다.
5. `src/works/{slug}/`에 `mount`를 내보내는 모듈을 만들고 [등록부](src/works/index.ts)에 연결합니다.
6. `npm run build`로 ID, slug, 관련 작품, 표지, 주소를 검사하고 `/works/{slug}`, `/works/{slug}/play` HTML을 생성합니다.

정적 호스팅의 게시 폴더는 `dist/`입니다. 서버는 `/works/{slug}`와 `/works/{slug}/play` 요청에 해당 디렉터리의 `index.html`을 반환해야 하고, `/media/*.mp3`에는 Range 요청을 지원해야 탐색이 됩니다. 배포 주소가 정해지면 `SITE_ORIGIN`을 지정해 공유 이미지 URL을 절대 주소로 만들 수 있습니다.

## 검증

`npm test`는 로컬 Chrome으로 데스크톱(1440×900)과 모바일 에뮬레이션(390×844)에서 실제 작품을 재생하며 검사합니다. 테스트 서버가 없으면 빌드와 미리보기를 자동으로 시작합니다. Chrome이 없는 환경에서는 `npx playwright install chromium` 후 `PW_CHANNEL=chromium npm test`를 씁니다.

| 항목 | 확인 내용 |
| --- | --- |
| 직접 접속·새로고침 | 두 주소(`/works/{slug}`, `/play`)의 첫 응답에 제목·소개·표지가 있고, 새로고침해도 같은 테이프를 손에 듭니다. |
| 감상 | 세 작품마다 분류 → 꺼내기 → 뒷면 → 데크에 넣기 → 재생(카운터 진행) → 일시정지(카운터 정지) → 꺼내기 → 선반 복귀와 포커스를 검사합니다. |
| 자원 정리 | 같은 작품을 세 번 넣고 꺼낸 뒤 화면에 남은 요소와 페이지 오류가 없는지 봅니다. |
| 끝 | 마지막 구간에서 되감기 후 카운터가 0으로 돌아가고 반납 도장과 대여 카드 기록이 생깁니다. |
| 조작 | 감상 주소 직접 진입 후 PLAY, 10초 이동, 음소거 단축키, 선반 방향키·Enter·Esc, 안내 창 Esc를 검사합니다. |
| 화면 | 320·390·844·1440px에서 가로 넘침, 모바일 선반 밀기, 동작 줄이기에서의 넣기·꺼내기를 검사합니다. |

헤드리스 Chrome에서 재생을 검사하므로 소리는 사람이 직접 들어 확인해야 합니다. 모바일은 브라우저 에뮬레이션으로 검증했습니다.
