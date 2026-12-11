# 원본 코드와 자산

작품은 모두 아카이브 안에서 재생됩니다. 원본 서비스와 원본 저장소는 그대로 두었습니다. 아래 보관 묶음의 코드를 `src/works/`로 옮겨 아카이브의 공통 플레이어 규격(`src/player/types.ts`)에 맞게 다시 구성했습니다.

| 작품 | 보관 파일과 출처 | 실행 환경과 자산 | 아카이브 이식 |
| --- | --- | --- | --- |
| Kenny G | [소스 묶음](sources/kenny-g.tar.gz) · [저장소](https://github.com/landfill/kennyG) · 커밋 `7c94701` | Vite 7, Three.js 0.178, Web Audio. `src/assets/dying-young.mid`, 악곡 데이터, 합성 워커, 복셀·픽셀 장면, 폰트 의존성과 잠금 파일 | `src/works/kenny-g/`. 장면·연출·합성기·자막은 원본 그대로이고, 진입점 `index.js`만 새로 썼습니다. |
| Love Affair | [소스 묶음](sources/love-affair.tar.gz) · [저장소](https://github.com/landfill/LoveAffair) · 커밋 `3a380a1` | Vite 5, TypeScript, Three.js 0.170. `src/assets/loveaffair.mid`와 파서, 피아노·허밍 합성, 3D 인물·건반·방과 카메라 | `src/works/love-affair/`. Three.js는 0.178로 맞췄습니다. 시점 다섯 개·허밍·픽셀 필터는 데크 리모컨으로 옮겼습니다. |
| After the Last Word | [소스·녹음 묶음](sources/after-the-last-word.tar.gz) · [공개 Artifact](https://claude.ai/artifact/QsnbyfLSRTivFWzXDf6Neo) | Canvas 2D, 자체 HTML/JS, 표준 Python 빌더. 템플릿, 실제 HTML 두 종, 이벤트 JSON, MIDI, MP3, 제작 노트와 이벤트 감사 결과 | `src/works/after-the-last-word/`. `engine.js`는 템플릿의 palette → render 블록을 그대로 감쌌고, 악보는 `score.json`으로 뽑았습니다. 녹음은 빌드 때 묶음에서 꺼내 `/media/`로 서빙합니다. |
| 1917 | [소스 묶음](sources/1917.tar.gz) · [저장소](https://github.com/landfill/1917) · 커밋 `58e3214` | Vite 7, TypeScript, Canvas 2D(320×180 픽셀), Web Audio 합성. 이미지·오디오 파일 없음 | `src/works/1917/`. 장면·전환·자막·그림·합성기는 원본 그대로이고, 연출가(`main.ts`)를 `index.ts`로 다시 썼습니다. |
| Who Gets the Last Word? | [원본 HTML 묶음](sources/small-hours.tar.gz) · [공개 페이지](https://small-hours-last-word.surroundyou.chatgpt.site/) · 2026-11-30 받음 | HTML 한 장(13.5MB): Canvas 2D 포스터(1000×585), 원곡 MIDI에서 옮긴 악보 데이터, data URI로 넣은 MP3 녹음(5분 16초) | `src/works/small-hours/`. `poster.js`는 그리는 코드를 한 줄도 바꾸지 않고 함수로 감쌌고, 재생기는 `index.ts`에 새로 썼습니다. 녹음은 빌드 때 HTML에서 풀어 `/media/small-hours.mp3`로 서빙합니다. |
| A.I. 팝업북 | [소스 묶음](sources/ai-popup-book.tar.gz) · [저장소](https://github.com/landfill/A.I.) · 커밋 `c619416` | 빌드 없는 정적 페이지. 전역 스크립트 7개(모듈 없음), Three.js r128(cdnjs), Canvas 2D 종이 조각, Web Audio 합성 음악·효과음, Web Speech API 여성 낭독, 구글 글꼴(Gowun Batang, Cormorant Garamond). 이미지·오디오 파일 없음 | `src/works/ai-popup-book/`. `paper.js`·`scenes.js`·`i18n.js`는 내보내기만 붙였고, `book.js`·`audio.js`·`narration.js`와 `main.js`의 넘기기 부분은 `core/book.js`의 `createBook()` 하나로 감쌌습니다. 재생기(시간표)는 `index.ts`에 새로 썼습니다. |
| I Will Always Love You | 보관 묶음 없음 · [공개 페이지](https://whitney-nu.vercel.app/) · 비공개 저장소 `landfill/whitney` 커밋 `1b1627a` | Vite 6, TypeScript, Three.js 0.170(복셀 무대·후처리), Canvas 2D 픽셀 장면, Web Audio 합성. 원곡 노래방 MIDI(`song.mid`), 채보(`melody.json`), 원곡 가사 자막(`lyrics.local.ts`)이 함께 들어 있음 | `src/works/whitney/`. `stage.ts`·`pixel.ts`·`timeline.ts`·`midi.ts`·`midiscore.ts`·`melody.json`은 그대로, `score.ts`는 원본의 MIDI 모드(앵커 포함)와 내장 자작 악보를 남기고 주소 옵션을 뺐고, `audio.ts`는 플레이어만 바꿨습니다. 진입점(`main.ts`)은 `index.ts`로 다시 썼습니다. `song.mid`는 원본에서 가사 메타 이벤트(FF 05) 199개만 뺀 사본입니다(음표·템포·화음 기호는 그대로). 원곡 가사 자막(`lyrics.local.ts`)과 가사 음절 합성(`singing.ts`)은 옮기지 않았습니다. 원본 기본 캡션(`lyrics.ts`)은 노래 줄에 맞춰 새로 쓴 자막(`captions.ts`)으로 바꿨습니다. |
| 이별하는 돌 | [원본 HTML·녹음 묶음](sources/parting-stone.tar.gz) · [공개 Artifact](https://claude.ai/artifact/4sJpk27nzk8iKFpjLNZXsP) · 버전 `1794321700-43d4` | HTML 한 장, Canvas 2D 저녁 풍경, 구글 글꼴(Gowun Batang, Hahmlet). 행마다 녹음한 낭송 MP3 17개(제목 포함, 앞 행과 한 호흡인 두 행은 녹음 없음)와 피아노 MP3 한 곡(2분 34초) | `src/works/parting-stone/`. `landscape.js`는 원본 '풍경' 블록을 그대로 함수로 감쌌고, 시행·시각 상수는 `poem.ts`로, 재생기는 `index.ts`에 새로 썼습니다. 녹음은 빌드 때 묶음에서 꺼내 `/media/parting-stone/`으로 서빙합니다. |
| 피아노 독주회(창가에 접어 둔 햇살 · 볕이 접힌 편지 · 창가의 등불 · 저녁 종소리) | [악보·표본 묶음](sources/clairkeys-piano.tar.gz) · [Clairkeys 공개 악보](https://clairkeys.vercel.app/explore) 110·109·108·107 · 저장소 [landfill/ClairKeys](https://github.com/landfill/ClairKeys) 커밋 `6acfe76` · 2026-12-01 받음 | 원본은 음악만 있는 건반 따라 치기 화면입니다. 곡마다 음표 데이터(음높이·시작·길이·손, `animationDataUrl`의 JSON)와 MusicXML 악보(마디 시각·셈여림·크레셴도). 소리는 Salamander 그랜드 피아노 V3 표본 30개(Alexander Holm, CC BY 3.0, Clairkeys가 모노·길이 다듬기·80kbps로 고친 판, 묶음 안 `LICENSE.txt`) | `src/works/piano-recital/`. 원본 코드는 옮기지 않았습니다. 음표는 `data/{slug}.json`으로 줄여 담고(셈여림·쐐기 포함, OCR로 읽힌 문구는 뺌), 연주 화면(피아노·연주자·무대·화풍)과 소리(표본 재생·페달·잔향)를 새로 지었습니다. 표본은 빌드 때 묶음에서 꺼내 `/media/piano/`로 서빙합니다. |
| 피아노 독주회 · 느린 오후의 왈츠 | [LilyPond 악보](sources/windowsill-afternoon/window_afternoon.ly) · [MIDI](sources/windowsill-afternoon/window_afternoon.midi) · [PDF 악보](sources/windowsill-afternoon/window_afternoon.pdf) · 2026-12-04 받음 | 새로 지은 피아노 독주곡(3/8, 내림가장조, Andante dolce, 86마디, 약 2분 10초). 받은 악보의 제목은 '창가에 머문 오후(A Windowsill Afternoon)'였고, 다른 피아노곡과 겹치지 않게 이 서비스에서는 '느린 오후의 왈츠(Slow Afternoon Waltz)'로 부릅니다(받은 파일은 고치지 않음). LilyPond 2.24 원본과 그 원본이 만든 MIDI·PDF. 함께 받은 MP3(General MIDI 음원으로 렌더링한 녹음)는 쓰지 않았습니다 | `src/works/piano-recital/data/slow-afternoon-waltz.json`. 음표(음높이·시작·길이·손)와 마디 시각은 MIDI의 템포 변화(리타르단도·페르마타 포함)를 따라 초 단위로 풀었고, 손은 MIDI 트랙(오른손·왼손)으로 나눴습니다. 셈여림(pp~mf)과 크레셴도·디미누엔도는 `.ly`에서 마디·박 위치를 읽어 옮겼습니다. 무대와 소리는 다른 네 곡과 같은 공연장·표본 피아노이고, 곡에 맞춘 빛(오후의 꿀빛)과 연주자 차림만 더했습니다. |
| 피아노 독주회 · 기억의 거리(La rue des souvenirs) | [MIDI](sources/la-rue-des-souvenirs/la_rue_des_souvenirs.mid) · [PDF 악보](sources/la-rue-des-souvenirs/la_rue_des_souvenirs.pdf) · 2026-12-04 받음 | Surroundyou가 지은 피아노 독주곡(3/4, 가단조, Andante nostalgico ♩=64, 52마디, 약 2분 32초). 악보의 제목 'La rue des souvenirs'와 한국어 제목 '기억의 거리'를 함께 씁니다. LilyPond 2.24가 만든 PDF와 MIDI(오른손·왼손 두 트랙, 서스테인 페달 포함). 함께 받은 MP3(같은 MIDI를 피아노 표본으로 렌더링한 녹음)는 쓰지 않았습니다 | `src/works/piano-recital/data/la-rue-des-souvenirs.json`. 음표·마디 시각은 MIDI의 템포 변화를 따라 초 단위로 풀고, 손은 트랙으로 나눴습니다. 페달 갈이는 추측하지 않고 MIDI의 페달(CC64)을 떼는 시각을 그대로 담았습니다. 셈여림(pp~f)과 크레셴도·디미누엔도(끝의 morendo 포함)는 PDF 악보에서 마디·박 위치를 읽어 옮겼습니다. 연주자는 〈볕이 접힌 편지〉와 같은 사람(물결 머리·턱시도)이고, 빛(저녁 골목의 살구빛)만 곡에 맞췄습니다. |
| 피아노 독주회 · 비가 그친 복도(The Corridor After the Rain) | [LilyPond 원본](sources/after-the-rain-corridor/AI-20261211T124343Z-017-LY226.ly) · [MIDI](sources/after-the-rain-corridor/AI-20261211T124343Z-017-LY226.midi) · [PDF 악보](sources/after-the-rain-corridor/AI-20261211T124343Z-017-LY226.pdf) · 2026-12-11 받음 | AI 창작곡 017(3/4, 내림마장조, Andante ♩=88, 36마디, 약 1분 15초). 악보 제목은 ID `AI-20261211T124343Z-017-LY226`이고 부제 '비가 그친 복도'를 곡 제목으로 씁니다. 원본은 `\version "2.24.4"`로 썼지만 PDF·MIDI는 LilyPond 2.26.0으로 컴파일했습니다(아래 「AI 창작곡 목록」). 같은 곡의 앞선 판 016과 두 판의 MP3(General MIDI·Salamander 렌더링)는 쓰지 않았습니다 | `src/works/piano-recital/data/after-the-rain-corridor.json`. 음표·마디 시각은 MIDI의 템포 변화(33~36마디 리타르단도)를 따라 초 단위로 풀고, 손은 MIDI 트랙(upper·lower)으로 나눴습니다. 페달은 MIDI(CC64)를 그대로 옮겨, 뗐다 곧바로 밟는 순간은 페달 갈이(`lifts`)로, 뗀 채 두는 구간은 `pedalUp`으로 담았습니다(그 구간에서 놓은 음은 바로 사그라듭니다). 셈여림(p~ppp)과 크레셴도·디미누엔도는 `.ly`에서 마디·박 위치를 읽어 옮겼습니다. 무대와 소리는 다른 곡과 같은 공연장·표본 피아노이고, 곡에 맞춘 빛(젖은 밤 복도의 흰빛과 푸른 잿빛), 새 연주자(틀어 올린 머리·청회색 드레스), 마루의 물웅덩이 소품을 더했습니다. |

## AI 창작곡 목록

| 순번 | 주제목 | 부제 | 최초 악보 생성 시각 (UTC) | 파일 |
| --- | --- | --- | --- | --- |
| 016 | `AI-20261211T115034Z-016-LY224` | 비가 그친 복도 | 2026-12-11 11:50:34 | [LilyPond 2.24.4](sources/after-the-rain-corridor/AI-20261211T115034Z-016-LY224.ly) · [PDF](sources/after-the-rain-corridor/AI-20261211T115034Z-016-LY224.pdf) · [MIDI](sources/after-the-rain-corridor/AI-20261211T115034Z-016-LY224.midi) · [MP3](sources/after-the-rain-corridor/AI-20261211T115034Z-016-LY224.mp3) |
| 017 | `AI-20261211T124343Z-017-LY226` | 비가 그친 복도 | 2026-12-11 12:43:43 | [LilyPond 원본(2.24.4 문법, 2.26.0으로 컴파일)](sources/after-the-rain-corridor/AI-20261211T124343Z-017-LY226.ly) · [PDF](sources/after-the-rain-corridor/AI-20261211T124343Z-017-LY226.pdf) · [MIDI](sources/after-the-rain-corridor/AI-20261211T124343Z-017-LY226.midi) · [MP3](sources/after-the-rain-corridor/AI-20261211T124343Z-017-LY226.mp3) |

## 거리의 게임

홀덤카페 STEAM & SPADES(`/card-room`)와 광장 서쪽의 오락기(`/games/stepchase`)에서 합니다. 거리 게임은 작품 목록(`works.json`)과 공통 플레이어 계약 밖에 두었습니다.

| 게임 | 보관 파일과 출처 | 실행 환경과 자산 | 이식 |
| --- | --- | --- | --- |
| 홀덤 복기 테이블 | [원본 HTML](sources/holdem-table.html.gz) · [공개 Artifact](https://claude.ai/artifact/11cd5MiBS7hYTxDSrqCyhw) | HTML 한 장(65KB): 텍사스 홀덤 6·9인 토너먼트(봇 5·8명, 8판마다 블라인드 인상), 승률(몬테카를로)·팟 오즈 채점, 169칸 프리플랍 승률 표, 용어집, Web Audio 합성 효과음, 구글 글꼴(Do Hyeon, IBM Plex Sans KR, IBM Plex Mono). 이미지·오디오 파일 없음 | `src/games/holdem/`. `table.js`는 원본 `<script>`를 함수 하나로 감싸고 표시한 줄만 바꿨습니다(문서 대신 뿌리 안에서 찾고 듣기, 자체 AudioContext 대신 공유 컨텍스트와 공통 출력단, Artifact hot 저장 대신 `snapshot`/`saved`, 나갈 때 모두 놓는 `dispose`). `table.css`는 원본 스타일의 모든 선택자를 `.whd` 안으로 가뒀고, `markup.html`은 원본 `<body>` 그대로입니다. 글꼴은 `@fontsource`로 담았습니다. |
| StepChase | [원본 묶음](sources/stepchase.tar.gz) · [landfill/StepChase 기준 커밋](https://github.com/landfill/StepChase/tree/7f555bfd3718e9658ae792c2c5ee2e4c7a83756c) · [공개 사이트](https://step-chase.vercel.app/) | TypeScript, Three.js 0.172, Web Audio 합성. 계단·구름·캐릭터·효과음을 코드로 만듭니다. 묶음은 기준 커밋의 `git archive`입니다. | `src/games/stepchase/`에 선두(P2)·추격자(P1) 캠페인과 훈련·저장, 온라인 2인 대전을 옮겼습니다. Three.js는 거리의 0.178을 쓰고, CSS와 입력을 게임 화면에 가뒀습니다. 화면 크기를 관찰해 렌더러를 맞추고 공유 출력단으로 소리를 냅니다. 온라인 모드를 고르면 Trystero를 따로 불러 원본의 공개 로비에 접속합니다. 로컬 2인 분할 대전은 원본 묶음에 보관되어 있습니다. [출처와 글꼴 라이선스](../public/THIRD_PARTY_NOTICES.md) |

후보였던 다른 홀덤 페이지(`riverroom-holdem.surroundyou.chatgpt.site`)는 이 작업 환경에서 이름 해석이 되지 않아 내용을 확인하지 못했습니다. 코드를 직접 읽고 검증할 수 있는 위 Artifact를 골랐습니다.

## 원본 확인과 재현

- **Kenny G**는 이 프로젝트 옆의 `../kennyG`에서 해당 커밋의 소스·도구·잠금 파일을 추출했습니다. 묶음을 풀고 `kenny-g/`에서 `npm ci`, `npm run song`, `npm run build`를 실행했습니다. 생성된 메인 JS가 [배포본](https://kenny-g.vercel.app/)과 일치했습니다.
- **Love Affair**는 같은 제작 계정의 원본 커밋을 내려받았습니다. 묶음을 풀고 `landfill-LoveAffair-3a380a1/`에서 `npm ci`, `npm run build`를 실행했습니다. 메인 JS가 [배포본](https://love-affair.vercel.app/)과 일치했습니다.
- **After the Last Word**는 `../ClairKeys/local-test-data/results/after-the-last-word/poster-animation/`에 보관된 제작본을 사용했습니다. 공개 Artifact에서 제목, 연주 구간, 녹음 파일명과 재생 조작을 대조했습니다. 공개본과의 바이트 단위 동일성은 확인되지 않았습니다.
- Artifact 묶음을 풀고 `after-the-last-word/poster-animation/after-the-last-word-poster-with-audio.html`을 열면 보관된 녹음 내장판을 확인할 수 있습니다. 다시 생성하려면 같은 디렉터리에서 `python3 build_poster.py --root .. --with-audio --out /tmp/after-the-last-word-build`를 실행합니다. 템플릿 재생성과 보관된 HTML의 차이는 viewport 설정과 내장 오디오의 Blob URL 처리입니다. 두 원본 HTML도 함께 보관했습니다.
- **피아노 독주회**는 `clairkeys.vercel.app/api/sheet/{id}`(공개 악보 정보), 그 `animationDataUrl`(음표 JSON), `/api/sheet/{id}/score`(MusicXML과 마디 시각)를 그대로 받아 묶음의 `sheets/`에 두었습니다. 작품용 `data/{slug}.json`은 이 셋에서 음표·마디·셈여림만 뽑은 것입니다. 표본은 ClairKeys 저장소의 `public/samples/piano/`(커밋 `6acfe76`)를 그대로 담았습니다.
- **느린 오후의 왈츠**(받을 때 제목 창가에 머문 오후)는 받은 파일 그대로를 `sources/windowsill-afternoon/`에 두었습니다. MIDI(분해능 384, 템포 이벤트 36개)를 읽어 음표 671개(오른손 264·왼손 407)와 86마디의 시각을 얻었고, 마지막 음이 끝나는 130.06초가 곡 길이입니다. 악보의 마디 수·박자와 MIDI의 마디 경계가 맞는 것을 확인했습니다.
- **기억의 거리**는 받은 MIDI·PDF를 그대로 `sources/la-rue-des-souvenirs/`에 두었습니다. MIDI(분해능 480, 템포 이벤트 156개)를 읽어 음표 794개(오른손 290·왼손 504)와 52마디의 시각을 얻었고, 마지막 음이 끝나는 152.36초가 곡 길이입니다. 같은 음이 앞 음이 끝나기 전에 다시 시작하는 곳 11군데는 앞 음을 다음 시작 직전에서 끊었고, 페달을 떼는 곳은 53군데입니다. 악보의 마디 수·박자와 MIDI의 마디 경계가 맞는 것을 확인했습니다.

## 이식하며 바꾼 곳

| 작품 | 바꾼 곳 | 이유 |
| --- | --- | --- |
| 공통 | 창 크기 대신 TV 화면 영역(`ResizeObserver`)을 기준으로 맞춤. 전역 키 입력, 시작·엔딩 화면, 재생 막대 제거 | 데크와 브라운관이 조작과 연출을 맡습니다. |
| 공통 | 오디오 컨텍스트를 아카이브가 하나 만들어 넘기고, 작품 소리는 공통 출력단으로 보냄 | 데크 음소거, TV 빛 레벨 측정, Safari의 제스처 제한 대응 |
| Kenny G | `pipeline.js`: `sizeOf()`로 크기를 받고 `dispose()` 추가. `audio.js`: 공유 컨텍스트 사용, 합성 워커 `cancel()`, 정지 위치 기억(일시정지를 suspend 대신 정지·재시작으로) | 공유 컨텍스트를 멈추면 효과음까지 멈추기 때문입니다. |
| Love Affair | `audio.ts`: 공유 컨텍스트·출력단과 `dispose()`. `voice.ts`: 워크릿이 `stop` 메시지를 받으면 `process()`가 `false`를 돌려 끝남. `voiceBasic.ts`: 오실레이터 정지 | 연결을 끊어도 `process()`가 `true`면 워크릿이 계속 돌기 때문입니다. |
| After the Last Word | 시계·조작·URL·검증 블록 대신 `index.ts`의 녹음 재생기. 녹음의 `currentTime`을 기준 시계로 하고 0.12초까지 보간하는 원본 방식은 유지 | |
| 1917 | 시간표: 프롤로그(봉인 → 명령서 타이핑, 약 11.7초)는 저절로 흐르고, 이야기 장면은 원본의 장면 길이와 전환 시간을 이어 붙여 탐색할 수 있게 함(약 5분 9초). 클릭하면 원본처럼 다음 자막으로 | 원본은 길게 눌러 봉인을 뜯고 클릭으로 넘기는 구조라 데크의 재생·탐색에 맞췄습니다. |
| 1917 | 질주(XIII)는 시간표에서 60초를 차지. 가만히 두면 `run.ts`의 `autopilot()`이 입력을 대신 만들어 스스로 달리고(쓰러지면 한 번 더, 또 쓰러지면 결말로), 조작하면 직접 달림. 질주 중 방향키·WASD·Shift·Space는 작품이 먼저 가져감 | 보기만 해도 끝까지 가고, 하고 싶으면 할 수 있게 하려는 것입니다. |
| 1917 | `audio.ts`: 공유 컨텍스트·출력단(`attach`), 일시정지는 출력과 악보 진행만 멈춤(`setPaused`), `dispose()`. 위쪽 버튼(처음으로·건너뛰기·소리)과 장면 선택 창, 시작 버튼 제거. 스틱·질주 버튼은 화면 영역 안 좌표로 | |
| Who Gets the Last Word? | 캔버스와 동작 줄이기를 인자로 받음. 아래쪽 막대(구간·마디·시계·음소거·재생·탐색)는 데크·공연장이 맡고, 구간 이동은 리모컨 '구간'으로, 구간과 마디는 상태 표시로 | 녹음의 `currentTime`을 기준 시계로 하는 원본 방식은 그대로입니다. |
| A.I. 팝업북 | Three.js는 원본과 같은 r128을 별칭 패키지(`three-r128`)로 따로 담음. 화면 크기·마우스는 화면 영역 기준. 시간표: 덮인 표지(3초) → 장마다 넘김 → 0.9초 → 낭독 줄들(줄마다 원본이 자막만 보여 줄 때의 길이, 한국어·영어 중 긴 쪽) → 2.6초, 마지막 장에서 5초(약 10분 15초). 목소리가 줄 길이보다 길면 다 읽을 때까지 시계가 기다림. 위쪽 버튼과 넘기기 막대·책 펼치기 버튼은 리모컨의 장·언어·음악·낭독으로. 처음 언어는 한국어(원본은 영어) | 원본은 낭독이 끝나면 넘기는 구조라 탐색이 없고, Three.js 0.178은 색 관리·빛 단위가 달라 원본과 다르게 보이기 때문입니다. 낭독은 브라우저가 직접 소리 내므로 공통 출력단을 거치지 않습니다. |
| I Will Always Love You | 음악은 원본 사이트의 기본 재생과 같은 MIDI 모드: 노래방 MIDI의 열네 트랙(멜로디·베이스·드럼·스트링·기타·전기 피아노·색소폰 등)을 앱의 합성 악기로 다시 연주하고, MIDI에 없는 도입부(0~약 44초)는 MIDI 벌스 2절의 선율을 채보 박자에 맞춰 피아노로 칩니다. 원본의 `?midi=off`(내장 자작 악보)·`?melody`·`?sing` 선택지는 두지 않았습니다. 자막(`captions.ts`)은 원곡 가사를 옮기거나 번역하지 않고 무대·객석·픽셀 장면을 따라 새로 쓴 문장 37개로, 노래가 나오는 동안 이어집니다. 시각은 원본 MIDI의 가사 줄 시작·끝을 원본과 같은 시간 정렬로 옮긴 값(글자는 쓰지 않음)과 도입부 선율의 구절이고, 표시 규칙은 원본 `retimeByMidi`와 같습니다(줄 시작 0.15초 전 ~ 끝 0.7초 뒤). 원본 기본 캡션의 제목 문구와 간주 장면 문구 둘은 그대로 남겼습니다. `audio.ts` 플레이어: 공유 컨텍스트·출력단, 일시정지는 `suspend` 대신 버스를 끊고 위치를 기억했다가 그 위치에서 다시 짬. Three.js는 0.178로. 시작·엔딩 화면, 재생 막대, 음량, 전체화면, 단축키 제거. 재생 전에는 3초 지점의 무대를 어둡게 보여 줌 | 처음 이식 때는 원곡 MIDI·채보를 빼고 자작 악보로 연주했으나, 원본 사이트에서 듣는 곡과 달라 2026-12-04 원본 기본값(MIDI 모드)으로 바꿨습니다. 같은 입력이라 합성 결과(이벤트 2,424개·보컬 178개·피아노 801개)가 원본과 같은 것을 확인했습니다. 화면에 쓰지 않는 원곡 가사 글자는 공개 저장소에 싣지 않으려고 MIDI에서 빼고 `lyrics.local.ts`도 옮기지 않았습니다. 원본 README는 원곡 MIDI·채보를 비공개·비상업 용도로만 쓰라고 적고 있습니다(아래 재배포 범위 참고). 영상과 캡션 시각은 두 모드가 같습니다. |
| 이별하는 돌 | 시간표: 원본은 낭송이 한 행을 다 읽고 쉼(GAPS)을 둘 때까지 시계를 붙잡고, 앞 행과 한 호흡인 행(TIED)은 녹음이 정한 지점에서 띄운다. 이 `frame()` 진행을 녹음 길이로 미리 한 번 돌려(1/120초 간격) 벽시계 → 이야기 시계 표를 만들고, 마지막 장면 뒤 4초 동안 피아노가 잦아들게 함(약 1분 25초). 소리는 `<audio>` 대신 디코딩한 버퍼를 그 시각에 예약해 공통 출력단으로. 소리 켜기·멈춤·처음부터·전문 보기 막대와 화살표·스페이스 키는 데크·감상실이 맡고, 장면 이동과 전문 보기는 리모컨으로. 글자 크기는 창 단위 대신 화면 영역 단위(`cqw`·`cqh`)로 | 원본은 낭송 길이에 따라 흐름이 정해져 탐색이 없기 때문입니다. 낭송을 켠 채의 흐름을 그대로 굳혔으므로 행이 떠오르는 순간과 목소리가 원본과 같이 맞습니다. |
| 피아노 독주회 | 새로 지은 화면: 여섯 곡 모두 같은 로우폴리 공연장(각진 면, 검은 래커 그랜드 피아노와 금빛 철골·붉은 펠트, 나무 살 벽과 업라이트, 비치는 나무 마루, 스포트라이트와 빛기둥). 피아노(88건반, 열린 뚜껑, 페달)와 피아니스트를 코드로 짓습니다. 피아니스트는 관절 사이를 링으로 이어 감싼 한 덩어리 몸(스킨드 메시)과 뼈대 48개로, 조각한 얼굴(감은 눈·눈썹·콧대·입술), 팔 IK(아래팔 비틀림이 손등을 따라 손목에서 이어짐), 마디 셋의 손가락 IK(손끝이 건반 윗면에 정확히 닿고 누르면 건반과 함께 내려감), 페달 발을 갖습니다. 외부 인물 모델(GLB)은 이 작업 환경에서 받을 수 있는 곳이 막혀 있고 Mixamo 계열은 공개 저장소에 다시 배포하기 어려워 쓰지 않았습니다. 곡마다 빛의 색과 연주자의 차림만 다르고, 카메라는 대부분 객석에서 본 넓은 장면에 머뭅니다. 소리: 셈여림 기호와 쐐기에서 세기를, 왼손 베이스가 바뀌는 곳에서 페달 갈이를 정하고(MIDI에 페달이 있는 곡은 그것을 따름), 오른손 맨 윗음을 선율로 조금 세게. 첫 음 앞 3.2초(불이 켜지고 손이 건반으로), 마지막 음 뒤 5.5초(울림과 손을 거둠) | 원본에는 무대 화면이 없고, 공연장(고치홀)에 맞는 연주 장면이 필요했기 때문입니다. 원본 악보의 반복 기호는 Clairkeys 재생과 같이 펼치지 않았습니다. |
| 피아노 독주회 · 따라 치기 | 리모컨 '카메라'에 따라 치기를 더함: 건반을 바로 위에서 내려다보는 카메라(지금부터 3초 안에 칠 음이 다 들어오게 좌우를 맞추고, 손이 크게 옮겨 갈 때만 따라감), 그 위에 내려오는 음표(오른손 주황·왼손 하늘색, 검은건반 음은 진하게, 마디선·마디 번호, C 이름), 음표 안 손가락 번호, 눌린 건반을 손 색으로 물들임. '빠르기'(100%·75%·50%)는 표본 재생 속도는 그대로 두고 음 사이와 길이만 늘림. 손가락 번호는 손마다 동시에 치는 음을 묶어 한 묶음씩, 손가락 사이 벌림(짝마다 편한 폭과 최대 폭)·엄지 넘기기·검은건반 엄지·같은 손가락 연타·도약의 비용을 더해 가장 싼 길(동적 계획법)로 고름(왼손은 음높이를 뒤집어 같은 규칙). 건반을 떼는 때는 음 길이와 따로 두어, 같은 손가락이 다음 음으로 가거나 손을 옮겨야 하면 옮기기 시작할 때 떼고 소리는 페달이 이어 줌. 손목 위치는 지금 누르고 있는 음까지 함께 보고 정함 | Clairkeys의 따라 치기 화면은 옮기지 않았고, 이 공연장의 3D 피아니스트 손을 그대로 보면서 따라 칠 수 있게 새로 지었습니다. 손가락 번호가 화면의 손과 맞아야 따라 칠 수 있으므로, 연주자의 손끝이 실제로 그 번호의 손가락으로 그 건반 위에 닿도록 손 계획을 함께 고쳤습니다(다른 곡에도 적용). |

원본 저장소에 생긴 수정은 자동으로 들어오지 않습니다. 반영할 때는 위 기준 커밋과의 차이를 보고 해당 파일을 옮깁니다.

작품별 MIDI·녹음의 재배포 허용 범위는 아직 확인되지 않았습니다. 지금은 After the Last Word의 녹음(11.6MB), Who Gets the Last Word?의 녹음(10.1MB), Love Affair의 MIDI, I Will Always Love You의 노래방 MIDI(가사 이벤트 뺌)와 도입부 채보, 이별하는 돌의 낭송·피아노 녹음(2.2MB)이 배포 폴더(`dist/`)에 포함됩니다. 이별하는 돌의 시 지은이와 두 녹음의 출처는 원본에 적혀 있지 않습니다. Kenny G는 MIDI에서 만든 악곡 데이터(`song.js`)만 포함됩니다.

## 아카이브 표지

[Kenny G, Love Affair, After the Last Word 표지](../public/covers/)는 내장 imagegen 도구로 새로 만들었습니다. 각 원본을 로컬 JPEG로 변환했습니다. 1917 표지는 작품의 IX 장면(불타는 도시) 프레임을 세로로 잘라 픽셀 그대로 키웠습니다. Who Gets the Last Word? 표지는 트레이딩 포스 구간(212초)의 포스터 오른쪽(드럼)을 세로로 잘랐습니다. 이별하는 돌 표지는 첫 장면(돌)이 낙조로 넘어가는 순간의 풍경을 720×1080으로 그려 시행 없이 담았습니다. 피아노 독주회 여섯 곡(창가에 접어 둔 햇살, 볕이 접힌 편지, 창가의 등불, 저녁 종소리, 느린 오후의 왈츠, 기억의 거리) 표지는 공연 장면을 720×1080으로 그렸습니다. 곡마다 무대 빛깔(연출표의 `mood`)과 구도(`cover`: 시각·카메라 자리·화각)가 다릅니다: 왼쪽 위에서 본 낮빛 무대, 손과 악보 가까이, 멀리서 본 남빛 방의 등불 하나, 보랏빛 커튼 앞 뒷모습, 위에서 내려다본 피아노, 옆에서 본 연주자. `npm run dev` 뒤 `node scripts/piano-covers.mjs`로 다시 찍고 `node scripts/covers-webp.mjs`로 거리용 WebP를 만듭니다. VHS 라벨, 옆면 제목과 바코드는 아카이브가 렌더링합니다.

<details>
<summary>kenny-g.jpg 생성 프롬프트</summary>

Use case: photorealistic-natural. Make one original portrait-orientation full bleed editorial photograph for a vintage jazz VHS sleeve. Intimate, extremely tactile black and white silver gelatin photo of a curly, long dark-haired male soprano saxophonist in profile looking down, eyes closed, playing a straight soprano saxophone. Strong theatrical side light on the face, curls, metallic saxophone keys and hands. Framed from upper waist to head, face in the upper middle-right, instrument diagonal down through center. Almost black background, subtly smoky, a faint diffuse stage light. Beautiful rich true blacks with cream highlights, authentic coarse 35 mm film grain, tiny analog print imperfections, art-directed 1990s jazz record photography. Edge-to-edge image. No letters, no numbers, no logos, no text, no border, no sleeve mockup.

</details>

<details>
<summary>love-affair.jpg 생성 프롬프트</summary>

Portrait full-bleed original artwork, 1990s European arthouse film still, book cover photography, no text. A grand piano in a softly sunlit coastal villa sitting room, a pale linen curtain hanging from tall open French windows, lush shadowed foliage outside, a wooden stool, bare wood floor. Framed intimately at piano height, diagonal from keys at lower left to open sunny window upper right. Faded warm coral, terracotta and deep maroon ink, muted rose light, elegant moody analog 35 mm grain and halation. No people, text, frames, graphics, or watermark.

</details>

<details>
<summary>after-the-last-word.jpg 생성 프롬프트</summary>

A vintage jazz poster illustration, tightly cropped vertical portrait print. Five small jazz musicians shown as graphic silhouettes playing trumpet, tenor sax, upright bass, drums and piano on a tiny club stage. Restrained two-color dark forest green and faded chartreuse risograph printing on aged warm cream uncoated stock, elongated figurative shapes, layered pools of elliptical stage light, postwar jazz album design. Bold minimal carefully composed graphic forms and dry ink texture. Full bleed flat printed art only. Absolutely no letters, typography, symbols, watermark, borders, or mockup.

</details>
