# #78 거리 NPC 스타일라이즈드 리깅 GLB 리디자인

일반 거리 NPC(`src/street/people.ts`)를 사용자 확정 **스타일 B(Quaternius 스무스 셰이딩)** 리깅 GLB 모델로 리디자인하고, 2단계 거리 기반 LOD·근접 풀 상한·절두체 스킵으로 프레임 지연 없이 통합했다. 특수 NPC인 카드룸 앞 판 잃은 사람(`src/street/card-player.ts`)과 언덕 귀신(`src/street/ghost.ts`)은 변경하지 않았다.

## 1. 오프라인 전처리 (`scripts/bake-street-npcs.mjs`)

Quaternius `Ultimate Modular Men & Women`(**CC0 1.0 Universal**) 원본 4종을 한 번에 전처리해 단일 경량 에셋 `public/street/npcs.glb`로 묶었다.

| 모델 ID | 원본 파일 | 삼각형 | 정점 (원본 → 베이크) | 뼈 (원본 → 베이크) | 역할 슬롯 구성 |
| --- | --- | ---: | ---: | ---: | --- |
| `suit` | `modular_men/Suit.glb` | 6,564 | 13,333 → 5,970 | 49 → 20 | 웃옷·셔츠·넥타이·피부·바지·신발·머리카락·눈썹·눈 |
| `casual` | `modular_men/Casual.glb` | 6,206 | 12,516 → 5,497 | 49 → 20 | 웃옷·피부·반바지·다리·신발·밑창·머리카락·눈썹·눈 |
| `dress` | `modular_women/Formal.glb` | 6,124 | 12,342 → 5,191 | 51 → 20 | 웃옷·벨트·피부·치마·다리·신발·머리카락·눈썹·눈 |
| `blouse` | `modular_women/Casual.glb` | 6,396 | 12,912 → 5,830 | 51 → 20 | 웃옷·피부·바지·신발·머리카락·눈썹·눈 |

- **62° 스무스 법선 베이크**: 동일 위치 정점 중 법선 사잇각 `62°` 이하 면의 법선을 원본 프리미티브 내부에서 평균화해 얼굴·팔·다리·옷 표면은 매끈하게, 옷깃·벨트·머리카락 경계는 또렷하게 유지했다(추가 폴리곤 0%). `dress`는 허리띠 높이 기준 삼각형 단위로 상·하의를 나누고, 눈·눈썹도 분리해 경계 번짐을 없앴다.
- **본 축소 및 정규화**: 세부 손가락 뼈(30여 개)와 `Root` 가중치를 `Hand.L`/`Hand.R`·`Hips`로 병합해 **20본**으로 축소했다. 쉬는 자세의 뼈 세계 회전을 단위로 맞추고, 발바닥이 정확히 `y = 0`에 닿으며 키 `1.72m`·정면 `-Z`로 정규화했다.
- **단일 드로우콜 & 밤거리 팔레트**: 모델마다 메시 1개·재질 1개(근접 NPC 1명당 드로우콜 1)로 구성하고 정점 속성 `_ROLE`에 11개 역할을 기록했다. 런타임에서는 `flatShading: false`, `roughness: 0.72`, `metalness: 0.02` 단일 공유 셰이더(`street-npc-smooth-v1`)에 기존 `people.ts`의 밤거리 팔레트(`TOPS`, `COATS`, `BOTTOMS`, `DENIM`, `TIGHTS`, `SKIN`, `HAIR`, `GREY`, `SNEAKERS`, `LEATHER`, `SCARVES` 등)를 유니폼 `uRole[11]`로 주입해 4종 모델로 거리 39명의 다양한 옷차림을 표현한다.
- **에셋 용량 & 라이선스**: `public/street/npcs.glb` **605.9 KB**(620,424 B, gzip **269.5 KB** / 275,930 B). `THIRD_PARTY_NOTICES.md`에 CC0 1.0 출처를 명시했다.

## 2. 2단계 LOD·스켈레톤 리타깃 (`src/street/npc-close.ts`, `src/street/people.ts`, `src/street/world.ts`)

- **히스테리시스 LOD & 풀 상한**: 카메라 기준 `<= 14m` 진입 / `> 16m` 해제 히스테리시스, 동시 최대 풀 상한 **데스크톱 8명 / 모바일 6명**. 이미 근접 슬롯에 들어온 인물에 1.5m 우선 가산을 두어 경계 깜박임을 막았다.
- **원거리 0% 추가 비용 & 시야 밖 스킵**: `16m` 밖 및 풀 상한 밖 인물은 기존 `people.ts` 초경량 `InstancedMesh`를 그대로 유지한다. 카메라 절두체(패딩 반경 `2.2m`) 밖 근접 NPC는 스켈레톤 본 업데이트와 그리기를 생략한다.
- **기존 행동·규칙 100% 보존**:
  - `people.ts`의 기존 관절 각도(`LEAN, TWIST, HYAW, ROLL, HP, HY, TH, TO, KN, FT, UP, UO, UY, EL`)와 12개 행동(`stand, pocket, clasp, phone, photo, talk, listen, sit, sitPhone, sitTalk, cards, table`), 보행 경로·충돌을 20본 스켈레톤으로 리타깃했다.
  - 매 프레임 양발 뒤꿈치·발끝(`heelL/R`, `toeL/R`)의 최저 높이를 계산해 발바닥이 정확히 지면(`y = 0`)에 접지되도록 보정하고, 앉은 자세는 모델별 실제 허벅지·정강이 길이로 벤치·의자 높이에 맞췄다.
  - 휴대폰(`phone`, `sitPhone`, `photo`)은 양손 끝 사이 실제 본 좌표에 배치했고, `#47` 말풍선(`speechHead`)은 근접 `SkinnedMesh`의 실제 `Head` 본 세계 좌표를 참조하도록 연결했다.
  - 그림자·반사 기존 규칙을 그대로 따랐다(`receiveShadow = high`, `castShadow = false`, 정적 접지 그림자 `blob` 유지, 젖은 바닥 `Mirror` 반사 레이어 0 포함).

## 3. `main` vs 수정 후 같은 시점 비교 캡처

모든 비교 이미지는 실제 `/street` 렌더링(Chrome, Apple M4 Metal, 1280×800 `q=high`, 왼쪽 `main` `4ce2313` / 오른쪽 수정 후)에서 같은 카메라 위치·방향으로 찍어 나란히 합쳤다.

| 구분 | 비교 이미지 | 카메라 `(x, z)` · 확인 항목 |
| --- | --- | --- |
| 근접 걷는 NPC 정면·3/4 | [cmp-walk-front.webp](cmp-walk-front.webp) | `(-4.45, 7.45)` — 24번가 극장 앞 보행자(blouse) 정면·3/4, 스무스 셰이딩·보행 보폭·발바닥 접지·젖은 바닥 반사 |
| 행동 중인 NPC 근접 (벤치·대화) | [cmp-action-bench.webp](cmp-action-bench.webp) | `(-6.05, -4.95)` — 광장 남쪽 벤치 대화 2인(`sitTalk`), 벤치 착석·손 제스처·양발 접지 |
| 근접 1인 클로즈업 — 남성 정장 | [cmp-closeup-suit.webp](cmp-closeup-suit.webp) | `(-4.25, -14.35)` — 88번가 피아노홀 앞 남성 정장(suit), 스무스 얼굴·셔츠/넥타이 경계·관절 꺾임 없음·발바닥 접지 |
| 근접 1인 클로즈업 — 여성 드레스·스커트 | [cmp-closeup-dress.webp](cmp-closeup-dress.webp) | `(2.35, 12.45)` — 24번가 극장 앞 여성 드레스/스커트(dress) & 팔짱 대화(listen), 또렷한 허리 경계·밤거리 팔레트 조화·젖은 바닥 반사 |
| 거리 원경 (근접 GLB + 원거리 인스턴싱) | [cmp-street-wide.webp](cmp-street-wide.webp) | `(0.10, 13.80)` — 14m 안 근접 GLB(6명)와 16m 밖 광장·피아노홀 로비 원거리 `InstancedMesh`의 자연스러운 혼재 |

## 4. 성능 측정 (`main` vs 수정 후)

프로덕션 빌드(`vite preview`, Chrome Apple M4 Metal)에서 워밍업 후 연속 150프레임의 `requestAnimationFrame` 간격(중앙값·P95)과 프레임당 총 WebGL 드로우콜(젖은 바닥 반사 패스 + 메인 패스 + 후처리 합계)을 같은 조건으로 측정했다.

| 환경 · 시점 | 기준 (`main`) 중앙값 / P95 | 수정 후 중앙값 / P95 | 드로우콜 (`main` → 수정 후) | 비고 |
| --- | :---: | :---: | :---: | --- |
| 데스크톱 1440×900 `q=high` · `/cinema` (밀집) | 16.7 ms / 16.7 ms | 16.7 ms / 16.7 ms | 186 → 200 (+14) | 근접 GLB 7명 × 2패스(메인+거울 반사), 60fps 유지 |
| 데스크톱 1440×900 `q=high` · `/` (들머리) | 16.7 ms / 16.7 ms | 16.7 ms / 16.8 ms | 462 → 464 (+2) | 근접 GLB 1명 × 2패스 |
| 모바일 390×844 `q=low` · `/cinema` | 16.7 ms / 16.7 ms | 16.7 ms / 16.7 ms | 109 → 109 (+0) | `q=low` 거울 반사 없음, 60fps 유지 |
| 모바일 390×844 `q=low` · `/piano-hall` | 16.7 ms / 16.7 ms | 16.7 ms / 16.8 ms | 108 → 109 (+1) | 근접 GLB 1명(메인 패스 1콜), 60fps 유지 |
| 모바일 390×844 `q=low` · `/` (들머리) | 16.7 ms / 16.7 ms | 16.7 ms / 16.8 ms | 165 → 166 (+1) | 근접 GLB 1명, 60fps 유지 |

- **추가 에셋 용량**: `public/street/npcs.glb` **605.9 KB** (gzip **269.5 KB**).
- **LOD 히스테리시스·절두체 스킵·풀 상한 검증** (인물 `#3` 기준):
  - `20m` 원거리: `hasRig = false`
  - `13m` 진입: `hasRig = true, rigVisible = true`
  - `15m` 후퇴(히스테리시스 구간): `hasRig = true, rigVisible = true` (유지)
  - `16.6m` 이탈: `hasRig = false, rigVisible = false` (해제)
  - `13m` 시선 180° 반대(절두체 밖): `rigVisible = false` (스켈레톤 갱신 스킵)
  - 밀집 구역(`(2, 8)`): `active = 8 / maxActive = 8` (풀 상한 준수)

## 5. 빌드 및 테스트 확인

- `npm run build` (`tsc --noEmit && vite build && node scripts/detail-pages.mjs`): **통과**
- `npx playwright test tests/street-crowd.spec.mjs tests/street-speech.spec.mjs tests/street-eggs.spec.mjs tests/street.spec.mjs` (데스크톱 + 모바일): **103 passed, 3 skipped, 0 failed**
  - 기존 스킵 3건(모바일 전용 `test.skip`): `tests/street.spec.mjs:277`(모바일 좁은 시야 재즈바 가장자리 입간판 2건), `tests/street.spec.mjs:425`(데스크톱 키보드 전용 1건).
  - `#47` 말풍선(`tests/street-speech.spec.mjs`), `#49`/`#75` 카드룸·귀신(`tests/street-eggs.spec.mjs`), 경로 계산(`tests/street-crowd.spec.mjs`), 전체 거리 동작(`tests/street.spec.mjs`) 모두 실패 0건 통과.
