# 오늘의 장면과 오늘의 무대

Kenny G의 〈Dying Young〉, 영화 〈Love Affair〉의 복셀 피아노 장면, Claude Artifact 〈After the Last Word〉를 모은 VHS 아카이브입니다. TypeScript와 Vite로 만들었습니다.

## 로컬 미리보기

Node.js 22.12 이상에서 실행합니다.

```sh
npm ci
npm run build
npm run preview -- --port 4173
```

[로컬 선반](http://127.0.0.1:4173/)에서 테이프 옆면을 누르거나 좌우 방향키, 드래그, 선반 위의 휠로 작품을 고릅니다. 작품 상세에서 **새 탭에서 감상**을 누르면 원본 플레이어가 열립니다. 원본 탭을 닫으면 상세 화면으로, 브라우저 뒤로가기를 누르면 이전 선반 또는 목록으로 돌아옵니다. 개발 중에는 `npm run dev`로 실행합니다.

| 작품 | 상세 주소 | 분류 |
| --- | --- | --- |
| Kenny G · Dying Young | [/works/kenny-g](http://127.0.0.1:4173/works/kenny-g) | 재즈 연주 |
| Love Affair | [/works/love-affair](http://127.0.0.1:4173/works/love-affair) | 오늘의 장면 |
| After the Last Word · Claude Artifact 예시 | [/works/claude-artifact](http://127.0.0.1:4173/works/claude-artifact) | 오늘의 음악 |

## 작품 등록

1. 세로 표지를 `public/covers/`에 넣습니다.
2. [작품 데이터](src/data/works.json)에 레코드를 추가합니다. 고유한 `id`와 영문 소문자·숫자·하이픈으로 된 `slug`를 정합니다. `category`는 `jazz`, `music`, `scene` 중 하나입니다.
3. 제목, 부제, 아티스트 또는 원작, 소개, 태그, 표지 경로와 대체 설명을 적습니다. 옆면 제목은 `spine`, 포장 색은 `ink`와 `paper`로 지정합니다.
4. `experienceType`을 `external`로 두고 원본 HTTPS 주소, 출처와 사용 정보를 입력합니다. 최초 공개일을 모르면 `publishedAt`에는 `null`을 씁니다. `featuredOrder`가 가장 작은 작품이 첫 추천작이며 `relatedIds`는 함께 볼 작품의 ID입니다.
5. `npm run build`로 ID, slug, 관련 작품, 표지와 URL을 검사하고 작품별 HTML을 생성합니다.

선반 상태는 홈 주소의 `category`, `view`, `tape`에 담깁니다. 예를 들어 [장면 분류의 목록](http://127.0.0.1:4173/?category=scene&view=list&tape=love-affair)을 바로 열 수 있습니다. 브라우저 방문 기록에는 선택을 열었던 요소와 스크롤 위치도 보관합니다.

정적 호스팅의 게시 폴더는 `dist/`입니다. 서버는 `/works/{slug}` 요청에 해당 디렉터리의 `index.html`을 반환해야 합니다. 작품별 HTML에는 공유 제목, 소개와 표지 경로가 들어갑니다. 배포 주소가 정해지면 빌드할 때 `SITE_ORIGIN`을 지정하여 공유 이미지 URL을 절대 주소로 생성할 수 있습니다.

## 검증

`npm test`는 로컬 Chrome으로 데스크톱과 모바일 에뮬레이션에서 탐색을 재현합니다. 테스트 서버가 없으면 빌드와 미리보기를 자동 시작합니다. Chrome이 없는 환경에서는 `npx playwright install chromium` 후 `PW_CHANNEL=chromium npm test`를 사용합니다.

| 항목 | 확인 내용 |
| --- | --- |
| 데스크톱과 모바일 감상 | 1440×900과 390×844에서 세 작품을 선택하고 상세를 거쳐 실제 원본 탭을 열었습니다. Kenny G와 Love Affair는 재생 시계 진행, Claude Artifact는 녹음 재생 및 일시정지 상태 전환을 확인했습니다. |
| 직접 접속과 새로고침 | 세 상세 주소의 첫 HTTP 응답에 각 작품의 제목이 있고 새로고침 후 같은 작품과 원본 링크가 표시됩니다. |
| 뒤로가기 | 분류 목록 → 상세 → 새로고침 → 새 탭 열기·닫기 → 뒤로가기에서 필터, 목록, 선택 작품, 포커스를 검사합니다. |
| 키보드 | Tab으로 표지까지 이동한 뒤 좌우 방향키로 선택하고 Enter로 상세에 진입합니다. 다음 Tab은 감상 링크로, 뒤로가기는 선택했던 표지로 이동합니다. |
| 터치·화면 | 모바일 터치 스와이프, 데스크톱 드래그, 320·390·844·1440px 너비의 가로 넘침, 동작 줄이기와 안내 창의 Esc 닫기를 검사합니다. |

자동 회귀 검사는 외부 응답만 대체해 네트워크와 관계없이 새 탭 목적지와 복귀를 검사합니다. 실제 원본 재생 확인은 별도로 진행했습니다. 모바일은 브라우저 에뮬레이션으로 검증했습니다.

## 다음 단계 자료

[원본 코드·자산 인수 문서](integration/README.md)에 세 작품의 소스 묶음, 재빌드 방법, 대표 작품의 재생·종료 통합 지점을 정리했습니다. 원본 자료는 `integration/sources/`에 보관하고 미리보기에는 표지와 아카이브 UI만 빌드합니다.
