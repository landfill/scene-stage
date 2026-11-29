# 원본 코드와 자산

현재 세 작품은 원본 주소에서 감상합니다. 다음 내부 통합의 대표작은 **Kenny G**입니다. 원본 MIDI부터 음원 합성 워커와 장면 렌더러까지 있고, 보관한 소스로 현재 배포된 JavaScript를 재현했습니다.

| 작품 | 보관 파일과 출처 | 실행 환경과 자산 | 다음 작업과 예상량 |
| --- | --- | --- | --- |
| Kenny G | [소스 묶음](sources/kenny-g.tar.gz) · [저장소](https://github.com/landfill/kennyG) · 커밋 `7c94701` | Vite 7, Three.js 0.178, Web Audio. `src/assets/dying-young.mid`, 악곡 데이터, 합성 워커, 복셀·픽셀 장면, 폰트 의존성과 잠금 파일 | 독립 정적 빌드를 내부에 올린 뒤 공통 제어 연결. 중간 규모. 오디오와 렌더링 자원의 수명이 주된 작업입니다. |
| Love Affair | [소스 묶음](sources/love-affair.tar.gz) · [저장소](https://github.com/landfill/LoveAffair) · 커밋 `3a380a1` | Vite 5, TypeScript, Three.js 0.170. `src/assets/loveaffair.mid`와 파서, 피아노·허밍 합성, 3D 인물·건반·방과 카메라 | 외부 연결 유지. 추후 독립 빌드 내장은 중간 규모로, 기존 재생·볼륨·시점·반복 조작을 연결해야 합니다. |
| After the Last Word | [소스·녹음 묶음](sources/after-the-last-word.tar.gz) · [공개 Artifact](https://claude.ai/artifact/QsnbyfLSRTivFWzXDf6Neo) | Canvas 2D, 자체 HTML/JS, 표준 Python 빌더. 템플릿, 실제 HTML 두 종, 이벤트 JSON, MIDI, MP3, 제작 노트와 이벤트 감사 결과 | 외부 연결 유지. 정적 내장은 작은 규모. 모바일 레이아웃, 6분의 음악과 3초 잔향, 오디오 정리 확인이 필요합니다. |

## 원본 확인과 재현

- **Kenny G**는 이 프로젝트 옆의 `../kennyG`에서 해당 커밋의 소스·도구·잠금 파일을 추출했습니다. 묶음을 풀고 `kenny-g/`에서 `npm ci`, `npm run song`, `npm run build`를 실행했습니다. 생성된 메인 JS가 [배포본](https://kenny-g.vercel.app/)과 일치했습니다.
- **Love Affair**는 같은 제작 계정의 원본 커밋을 내려받았습니다. 묶음을 풀고 `landfill-LoveAffair-3a380a1/`에서 `npm ci`, `npm run build`를 실행했습니다. 메인 JS가 [배포본](https://love-affair.vercel.app/)과 일치했습니다.
- **After the Last Word**는 `../ClairKeys/local-test-data/results/after-the-last-word/poster-animation/`에 보관된 제작본을 사용했습니다. 공개 Artifact에서 제목, 연주 구간, 녹음 파일명과 재생 조작을 대조했습니다. 공개본과의 바이트 단위 동일성은 확인되지 않았습니다.
- Artifact 묶음을 풀고 `after-the-last-word/poster-animation/after-the-last-word-poster-with-audio.html`을 열면 보관된 녹음 내장판을 확인할 수 있습니다. 다시 생성하려면 같은 디렉터리에서 `python3 build_poster.py --root .. --with-audio --out /tmp/after-the-last-word-build`를 실행합니다. 템플릿 재생성과 보관된 HTML의 차이는 viewport 설정과 내장 오디오의 Blob URL 처리입니다. 두 원본 HTML도 함께 보관했습니다.

## Kenny G 통합 지점

| 작업 | 원본 위치와 연결 방법 |
| --- | --- |
| 실행·로딩 | `index.html`에서 `src/main.js`를 실행합니다. 홀과 앞부분 오디오 버퍼가 준비되면 ‘공연 입장’이 활성화됩니다. 전체 곡 합성과 다른 장면 준비는 이어서 진행됩니다. 감상 진입 시 이 독립 문서를 로드합니다. |
| 시작·일시정지 | 입장 클릭의 `player.unlock()`와 `startPlay(0)`가 사용자 제스처로 AudioContext를 엽니다. 기존 `setPaused()`는 suspend/resume을 사용합니다. Space와 좌우 5초 탐색은 원본의 `keydown` 처리에 있습니다. |
| 음소거 | `src/audio.js`에서 소스별 gain이 analyser를 거쳐 destination에 연결됩니다. 합성이 끝났을 때도 음소거가 유지되도록 최종 출력단에 공통 gain을 두는 편이 적합합니다. |
| 화면 크기 | `src/gfx/pipeline.js`의 `resize()`와 `pipe.onResize`가 렌더러와 각 장면 카메라를 조정합니다. 내부 영역에서는 그 영역의 크기가 기준이 되어야 합니다. |
| 종료 | `Player.stop()`은 현재 소스를 멈춥니다. 통합 시에는 진행 중인 합성 워커, 오디오 컨텍스트, 이전 소스와 예약된 비동기 작업, 프레임 루프, 타이머, 전역 리스너, WebGL 텍스처·지오메트리·렌더 타깃까지 해제해야 합니다. 준비 중 종료와 재진입도 점검합니다. |
| 격리 | 원본은 전체 화면 CSS와 전역 키 입력을 사용합니다. 독립 문서 안에서 먼저 검증하고 공통 조작이 필요해지면 동일 출처 메시지로 시작·정지·음소거·종료를 연결합니다. |

작품별 MIDI·녹음의 내부 재배포 허용 범위는 다음 단계에서 확인할 사항입니다. 현재 로컬 보관 묶음은 정적 사이트의 게시 폴더에 포함되지 않습니다.

## 아카이브 표지

[세 표지 이미지](../public/covers/)는 내장 imagegen 도구로 새로 만들었습니다. 각 원본을 로컬 JPEG로 변환했습니다. VHS 라벨, 옆면 제목과 바코드는 아카이브가 렌더링합니다.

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
