# 거리 넘침 규칙 (#16) 구현 기록

12번가 재즈바 포스터 넘침(B안), 재즈바 앞마당 입간판 두 개(최신곡 중복 진열), 안내판 줄 접기(5곡 이상 건물만 최신 3곡 + '외 n곡')의 구현 결과다.

## 구현 규칙

- **벽·칠판 배정 (`src/street/layout.ts`의 `assignVenueWorks`)**: 빌드(`scripts/detail-pages.mjs`)와 브라우저가 같은 규칙을 쓴다. 12번가 재즈바는 `featuredOrder`가 큰 순으로 앞 4곡을 벽 포스터 자리에 배정하고, 나머지 곡은 앞마당 셋 리스트 칠판에 배정한다. 칠판 수용량은 `BAR_CHALK_CAPACITY = 4`(벽 4곡 + 칠판 4곡, 최대 8곡)다.
- **칠판이 빈 경우(현재 4곡)**: 벽 밖으로 내려간 곡이 없으면 칠판은 기존 크기와 '오늘의 연주'(시간대별 연주 순서·음료 안내·음표)를 그대로 유지하고, 칠판 줄 버튼과 정면의 '셋 리스트' 이동 버튼은 생성하지 않는다.
- **벽 밖 곡 주소·방향키**: `/works/{slug}`로 벽에 없는 곡에 들어오면 칠판 앞(`BAR_BOARD_POSE`)에 서서 그 곡이 선택되고 입장 버튼이 열린다. `[` `]` 키와 화면의 이전·다음 버튼은 벽 포스터만 순회하며, 칠판 곡이 선택된 상태에서 누르면 벽 포스터 양끝으로 돌아간다.
- **재즈바 입간판 두 개 (`BAR_STANDS`)**: 피아노홀과 같은 모델·머리띠·`NEW` 딱지를 쓰고 골라 둔 두 곡(`BAR_STANDS`의 slug)을 문 양옆 앞마당에 세운다. 누르면 벽 포스터를 거치지 않고 해당 곡 감상실(`/works/{slug}/play`)로 바로 입장한다.
- **안내판 줄 접기 (`directoryEntries`)**: 5곡 이상인 건물만 최신 3곡 + '외 n곡' 한 줄로 접고, 그 줄을 누르면 그 건물 정면으로 이동한다.
- **빌드 검사 (`scripts/detail-pages.mjs`)**: 재즈바는 벽 자리 수(4), 칠판 수용량(4), 전체 곡이 벽과 칠판에 중복·누락 없이 정확히 한 번씩 배정됐는지 검사한다. 다른 건물은 기존 '작품 수 ≤ 자리 수' 검사를 유지한다.

## 같은 자리에서 본 화면

`main` 열은 `f57e8cc` 기준 사진이다. `현재 · 4곡`은 실제 `src/data/works.json`, `+3곡 주입 · 7곡`은 테스트 주입(`window.__sceneStageExtraWorks`)으로 Amber Hour, Blue Window, Last Tram을 추가한 상태다. 모든 사진은 Chrome 고화질(`q=high`), `npc=0`, 고정 시점(`?shot=`)으로 촬영했다. 모바일은 Pixel 7 에뮬레이션이다.

### 데스크톱 1440 × 900 · 수직 50°

| 장면 | main · 4곡 | 현재 · 4곡 | +3곡 주입 · 7곡 |
| --- | --- | --- | --- |
| 재즈바 정면 | [![정면 main](desktop/front-main.jpg)](desktop/front-main.jpg) | [![정면 현재 4곡](desktop/front-current.jpg)](desktop/front-current.jpg) | [![정면 +3곡 주입](desktop/front-plus3.jpg)](desktop/front-plus3.jpg) |
| 재즈바 앞마당 | [![앞마당 main](desktop/yard-main.jpg)](desktop/yard-main.jpg) | [![앞마당 현재 4곡](desktop/yard-current.jpg)](desktop/yard-current.jpg) | [![앞마당 +3곡 주입](desktop/yard-plus3.jpg)](desktop/yard-plus3.jpg) |
| 셋 리스트 칠판 | [![칠판 main](desktop/list-main.jpg)](desktop/list-main.jpg) | [![칠판 현재 4곡](desktop/list-current.jpg)](desktop/list-current.jpg) | [![칠판 +3곡 주입](desktop/list-plus3.jpg)](desktop/list-plus3.jpg) |
| 들머리 안내판 | [![안내판 main](desktop/sign-main.jpg)](desktop/sign-main.jpg) | [![안내판 현재 4곡](desktop/sign-current.jpg)](desktop/sign-current.jpg) | [![안내판 +3곡 주입](desktop/sign-plus3.jpg)](desktop/sign-plus3.jpg) |

### 모바일 390 × 844 · 수직 68°

| 장면 | main · 4곡 | 현재 · 4곡 | +3곡 주입 · 7곡 |
| --- | --- | --- | --- |
| 재즈바 정면 | [![모바일 정면 main](mobile/front-main.jpg)](mobile/front-main.jpg) | [![모바일 정면 현재 4곡](mobile/front-current.jpg)](mobile/front-current.jpg) | [![모바일 정면 +3곡 주입](mobile/front-plus3.jpg)](mobile/front-plus3.jpg) |
| 재즈바 앞마당 | [![모바일 앞마당 main](mobile/yard-main.jpg)](mobile/yard-main.jpg) | [![모바일 앞마당 현재 4곡](mobile/yard-current.jpg)](mobile/yard-current.jpg) | [![모바일 앞마당 +3곡 주입](mobile/yard-plus3.jpg)](mobile/yard-plus3.jpg) |
| 셋 리스트 칠판 | [![모바일 칠판 main](mobile/list-main.jpg)](mobile/list-main.jpg) | [![모바일 칠판 현재 4곡](mobile/list-current.jpg)](mobile/list-current.jpg) | [![모바일 칠판 +3곡 주입](mobile/list-plus3.jpg)](mobile/list-plus3.jpg) |
| 들머리 안내판 | [![모바일 안내판 main](mobile/sign-main.jpg)](mobile/sign-main.jpg) | [![모바일 안내판 현재 4곡](mobile/sign-current.jpg)](mobile/sign-current.jpg) | [![모바일 안내판 +3곡 주입](mobile/sign-plus3.jpg)](mobile/sign-plus3.jpg) |

## 관찰 기록

- **현재 4곡**: 재즈바 벽 네 자리에 최신순(문 안쪽부터 I Will Always Love You, Who Gets the Last Word?, 바깥쪽 After the Last Word, Kenny G)으로 기존 크기 포스터가 걸린다. 문 양옆 앞마당에 최신 두 곡 입간판이 서고, 데스크톱 앞마당 비스듬한 시점에서는 오른쪽 입간판이 벽 오른쪽 명판(Kenny G) 일부와 겹친다. 넘친 곡이 없으므로 칠판은 기존 크기와 '오늘의 연주' 화면을 유지한다. 들머리 안내판은 6곡인 피아노홀만 최신 3곡 + '외 3곡'으로 접히고, 4곡인 재즈바는 4곡이 모두 표시된다.
- **+3곡 주입(7곡)**: 재즈바 벽 네 자리에 최신 4곡(Last Tram, Blue Window, Amber Hour, I Will Always Love You)만 걸리고, 문 양옆 입간판에는 최신 2곡(Last Tram, Blue Window)이 중복 진열된다. 칠판은 1.65배 크기로 커져 '셋 리스트 / 포스터 밖의 곡 · 눌러서 선택' 아래에 3곡(`01 Who Gets the Last Word?`, `02 After the Last Word`, `03 Kenny G`)이 표시되며 아래로 1줄 분량의 여백이 남는다. 들머리 안내판에서는 피아노홀('외 3곡')과 재즈바('외 4곡')가 모두 최신 3곡 + '외 n곡'으로 접힌다.
