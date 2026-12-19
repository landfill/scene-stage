# 거리 첫 로딩 단계별 계측 (이슈 #91)

거리(artstreet.life) 첫 로딩이 Windows와 Mac에서 다르게 느껴지는 원인을 찾기 위해 `performance.mark`·`performance.measure` 기반 계측을 넣었다. 일반 방문에서는 화면·콘솔에 아무것도 보이지 않으며, `gl.finish()` 같은 동기 GPU 대기도 하지 않는다.

[거리와 감상실 최적화 전후 비교 및 기기별 재현 방법](street-and-room.md)에서 #24와 함께 측정한 결과를 볼 수 있다.

## 계측하는 단계

| 키 | 의미 |
| --- | --- |
| `entry` | 탐색 시작(0ms)부터 `entry.ts` 모듈 평가 시작까지(HTML·CSS·글꼴 CSS 포함) |
| `mask-mount` | 불 켜는 막(`loading.ts`) SVG·DOM 생성 |
| `bundle` | `import('./main')` 거리 번들(`three-*.js`, `main-*.js`) 다운로드·파싱·초기 평가 |
| `fonts` | `fontsReady()` — 거리 간판·명판용 글꼴 6벌 로드 완료. 재질 계산과 병렬 |
| `world-init` | `new StreetWorld()` — WebGL 렌더러·컨텍스트 생성과 GPU 판별 |
| `textures` | 절차 텍스처 8장 전체(#98부터 Web Worker들에서 나란히 그린다) |
| `tex:pavers` … `tex:bark` | 절차 텍스처 8장(포석·원형 포석·벽돌·콘크리트·코르텐·돌담·나무·껍질) 각각, Worker에 맡긴 때부터 받은 때까지(서로 겹친다) |
| `pmrem` | `PMREMGenerator.fromScene()` 환경맵 생성. 재질 계산과 병렬 |
| `materials` | 나머지 실내·빛 캔버스 텍스처, 재질, `Mirror` 렌더 타깃 생성 |
| `signs` | 안내판 7장의 캔버스 텍스처 생성 |
| `covers` | 작품 표지 이미지 로드(`TextureLoader`, #99부터 거리 짓기와 나란히, 거리는 기다리지 않는다) |
| `district` | 작품 명판·문 위 안내·입간판·건물·오락기·자연·배치 병합·언덕 생성 |
| `shadow` | 그림자 활성화 및 메시 그림자 속성 순회(높음 품질, 실제 그림자 패스는 첫 프레임에서 실행) |
| `npc-glb` | `/street/npcs.glb` 다운로드·파싱(텍스처 생성과 **병렬** 진행) |
| `npc-build` | GLB 완료 대기 및 `Crowd`·인물 배치 |
| `postfx` | 하늘·먼지·조명·바닥 커서·`EffectComposer`·`UnrealBloomPass` 구성 |
| `shaders` | #100부터: 첫 프레임 전에 거리와 블룸 셰이더를 미리 컴파일(`compileAsync`, 막이 떠 있는 동안) |
| `uploads` | #100부터: 첫 프레임 전에 텍스처를 GPU로 미리 올리기(한 번에 30ms씩 나눠, 셰이더 컴파일과 겹침) |
| `first-frame` | 첫 `frame()` CPU 시간(그림자 맵·거울·후처리 첫 렌더와 남은 셰이더. #100 전에는 셰이더 컴파일·텍스처 올리기 전부 포함) |
| `first-frame-gpu` | 첫 `frame()` 직후 `gl.finish()` 대기 시간(`?perf=1` 전용) |
| `first-frame-raf` | 첫 프레임 뒤 다음 `requestAnimationFrame`까지의 지연(`?perf=1` 전용) |
| `loading-done` | `loading.done()` 호출부터 막이 완전히 걷힌 시각까지(동작 줄이기에서는 전환 생략) |
| `before-fade` | 탐색 시작(0ms)부터 `loading.done()` 호출까지(실제 로딩 시간) |
| `total` | 탐색 시작(0ms)부터 막이 걷힐 때까지 |

## 측정 방법

### 1. 주소 옵션

- 기본 계측: `/?perf=1`
- 품질 고정: `/?perf=1&q=high` (높음), `/?perf=1&q=low` (낮음)
- 기준 화면(`?shot=...`)에서는 `?perf=1`을 함께 붙여도 표가 뜨지 않는다.
- 건물 앞으로 걸어가도 `perf=1` 옵션은 주소에 유지된다.

### 2. 측정 순서 (Windows · Mac 공통)

로컬 미리보기 빌드(`npm run build && npm run preview`) 또는 배포 주소(`https://artstreet.life`)에서 아래 조건으로 각각 **3회** 잰다.

1. **첫 방문(캐시 없음, Cold)**
   - 새 시크릿/인프라이빗 창을 열거나, DevTools → Network 탭에서 **Disable cache**를 켠 뒤 주소를 연다.
   - 막이 걷히면 화면 오른쪽 아래 계측 표의 **복사** 버튼(또는 콘솔의 `console.table` 출력)으로 값을 옮겨 적는다.
   - 같은 방법으로 3회 반복한다(매회 새 시크릿 창 또는 캐시 비우기 후 새로고침).
2. **재방문(캐시 있음, Warm)**
   - **Disable cache**를 끈 상태에서 같은 탭을 일반 새로고침(F5 / Cmd+R)해 3회 잰다.
3. **품질 고정 비교**
   - `?perf=1&q=high`와 `?perf=1&q=low`로 각각 첫 방문 3회·재방문 3회를 잰다.
   - 품질 자동 판정(`auto`) 차이와 OS·드라이버 자체의 차이를 분리해 보기 위함이다.

### 3. 함께 적을 값

계측 표 상단과 복사본에 자동으로 포함된다.

- **브라우저 및 OS** (예: Windows 11 Chrome 13x / Edge 13x, macOS Safari / Chrome)
- **GPU 이름** (`UNMASKED_RENDERER_WEBGL`, 없으면 `RENDERER`) — 내장·외장 GPU, 원격 데스크톱/VM의 `Microsoft Basic Render Driver` 여부 확인
- **품질** (`high` / `low` 및 `auto`·`q=` 고정 여부)
- **배율과 크기** (`devicePixelRatio`, 실제 렌더 `dpr`, 화면 크기, 캔버스 화소 크기)
- **`KHR_parallel_shader_compile`** 지원 여부
- **`programs (pre)`와 `programs`** (첫 프레임 전후의 `renderer.info.programs.length`)
- **첫 방문 / 재방문** 구분과 각 단계 길이(ms) 3회 값(또는 중앙값)
- `first-frame` + `first-frame-gpu`가 길면 Chrome DevTools Performance 패널에서 첫 프레임 구간의 `compileShader` / `linkProgram` / `GPU` 시간도 함께 확인한다.

## Mac 측정 결과 (Apple M4 · macOS 26.5.2 · 로컬 미리보기)

`npm run build` 뒤 `vite preview`에서 각 조건당 첫 방문(새 브라우저 컨텍스트) 3회·재방문(같은 컨텍스트 새로고침) 3회를 재고 중앙값(ms)을 정리했다. 화면 크기는 `1440×900`이다.

### 하드웨어 GPU 측정 (Apple M4 Metal)

| 조건 | GPU | 품질 | dpr (렌더) | 캔버스 | 병렬 셰이더 | programs | 구분 | 번들 | 글꼴 | 텍스처 8장 합 | 건물·표지·자연 | 첫 프레임 | 막 걷기 전 | 막 걷힘 |
| --- | --- | --- | --- | --- | --- | ---: | --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Chrome Retina `q=high` | ANGLE Metal (Apple M4) | high | 2 → 1.6 | 2304×1440 | 지원 | 52 | 첫 방문 | 230.4 | 44.8 | 1593.2 | 223.3 | 539.2 | 2936.2 | 4143.9 |
| Chrome Retina `q=high` | ANGLE Metal (Apple M4) | high | 2 → 1.6 | 2304×1440 | 지원 | 52 | 재방문 | 95.1 | 197.5 | 1787.9 | 199.7 | 466.7 | 3284.6 | 4491.2 |
| Chrome Retina `q=low` | ANGLE Metal (Apple M4) | low | 2 → 1.6 | 2304×1440 | 지원 | 48 | 첫 방문 | 132.1 | 27.8 | 624.3 | 291.0 | 407.9 | 1743.2 | 2944.9 |
| Chrome Retina `q=low` | ANGLE Metal (Apple M4) | low | 2 → 1.6 | 2304×1440 | 지원 | 48 | 재방문 | 20.8 | 29.1 | 412.4 | 140.2 | 300.6 | 1062.1 | 2265.3 |
| Chrome `dpr=1` `q=high` | ANGLE Metal (Apple M4) | high | 1 → 1 | 1440×900 | 지원 | 52 | 첫 방문 | 78.8 | 12.5 | 1064.4 | 231.5 | 471.9 | 2097.6 | 3304.4 |
| Chrome `dpr=1` `q=high` | ANGLE Metal (Apple M4) | high | 1 → 1 | 1440×900 | 지원 | 52 | 재방문 | 20.6 | 36.6 | 1008.0 | 159.1 | 407.5 | 1832.7 | 3035.1 |
| Chrome `dpr=1` `q=low` | ANGLE Metal (Apple M4) | low | 1 → 1 | 1440×900 | 지원 | 48 | 첫 방문 | 73.7 | 11.5 | 423.1 | 192.4 | 273.8 | 1148.0 | 2351.0 |
| Chrome `dpr=1` `q=low` | ANGLE Metal (Apple M4) | low | 1 → 1 | 1440×900 | 지원 | 48 | 재방문 | 19.9 | 29.8 | 387.2 | 131.7 | 248.8 | 956.4 | 2159.5 |
| WebKit 26 `q=high` | Apple GPU | high | 2 → 1.6 | 2304×1440 | 지원 | 52 | 첫 방문 | 95.0 | 39.0 | 1421.0 | 208.0 | 656.0 | 2840.0 | 4049.0 |
| WebKit 26 `q=high` | Apple GPU | high | 2 → 1.6 | 2304×1440 | 지원 | 52 | 재방문 | 79.0 | 58.0 | 2037.0 | 167.0 | 888.0 | 3855.0 | 5059.0 |
| WebKit 26 `q=low` | Apple GPU | low | 2 → 1.6 | 2304×1440 | 지원 | 48 | 첫 방문 | 78.0 | 43.0 | 791.0 | 321.0 | 1116.0 | 2812.0 | 4016.0 |
| WebKit 26 `q=low` | Apple GPU | low | 2 → 1.6 | 2304×1440 | 지원 | 48 | 재방문 | 79.0 | 51.0 | 864.0 | 276.0 | 833.0 | 2515.0 | 3718.0 |

- 셰이더 파이프라인 캐시가 비어 있는 1회차 첫 방문에서는 `first-frame`이 Chrome `1365.7ms`, WebKit `7646.0ms`(`q=high`)·`6075.0ms`(`q=low`)까지 튀었다.
- Chrome CDP 트레이스(`?perf=1&q=high`)에서 첫 프레임 구간에 `GLES2Implementation::GetProgramiv`(689회, 189.7ms)와 `GLES2Implementation::GetShaderiv`(100회, 12.1ms), `CommandBufferHelper::Finish`(204회, 204.1ms)가 집중됐다. 첫 프레임 안에서 동기 IPC 스톨이 200회 이상 일어나므로 직후 `gl.finish()`(`first-frame-gpu`)는 `0.0ms`로 측정된다.

### 소프트웨어 렌더링 근사 (헤드리스 Chrome SwiftShader — GPU 측정과 별도)

원격 데스크톱·VM에서 `Microsoft Basic Render Driver` 등으로 떨어지는 경우의 근사치다. GPU 측정 결과와 섞지 않는다.

| 조건 | GPU | 품질 | dpr (렌더) | 병렬 셰이더 | programs | 구분 | `world-init` | 텍스처 8장 합 | `pmrem` | 첫 프레임 | 막 걷기 전 | 막 걷힘 |
| --- | --- | --- | --- | --- | ---: | --- | ---: | ---: | ---: | ---: | ---: | ---: |
| SwiftShader `q=low` | SwiftShader (Vulkan 1.3.0) | low | 1 → 1 | 미지원 | 48 | 첫 방문 | 313.4 | 702.4 | 766.8 | 16651.6 | 23401.0 | 24612.7 |
| SwiftShader `q=low` | SwiftShader (Vulkan 1.3.0) | low | 1 → 1 | 미지원 | 48 | 재방문 | 377.7 | 728.9 | 677.9 | 18973.0 | 24603.5 | 25805.4 |
| SwiftShader `q=high` | SwiftShader (Vulkan 1.3.0) | high | 1 → 1 | 미지원 | 52 | 첫 방문 | 171.3 | 1338.9 | 631.7 | 48973.3 | 54577.0 | 55788.7 |
| SwiftShader `q=high` | SwiftShader (Vulkan 1.3.0) | high | 1 → 1 | 미지원 | 52 | 재방문 | 298.4 | 1134.0 | 588.5 | 45739.1 | 52216.5 | 53418.0 |

