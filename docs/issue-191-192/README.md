# 아트스트리트 거리 간판

아트스트리트에서 공연을 고르고 끝까지 감상할 수 있다. 일부 공연을 올리는 유튜브 채널은 거리의 간판에서만 안내한다. 공연 목록, 입장, 연주, 종료 화면에는 채널 버튼을 두지 않는다.

## 배치

[88번가 피아노홀](https://www.youtube.com/@88thStPianoHall)은 진입로의 기존 남색 깃발 아래쪽과 피아노홀 유리문 옆 명판에 표시한다. [별일 아닌 연대기](https://www.youtube.com/@SmallSceneBigHistory/shorts)는 광장 옆 갤러리 벽과 극장 포스터 위의 빈 공간에 작은 영화 포스터로 건다. 두 포스터는 같은 그림을 공유한다.

| 위치 | 데스크톱 | 모바일 |
| --- | --- | --- |
| 진입로 가로등 깃발 | [낮](desktop-hall-banner-day.webp) · [밤](desktop-hall-banner-night.webp) | [낮](mobile-hall-banner-day.webp) · [밤](mobile-hall-banner-night.webp) |
| 피아노홀 유리문 옆 명판 | [낮](desktop-hall-channel-day.webp) · [밤](desktop-hall-channel-night.webp) | [낮](mobile-hall-channel-day.webp) · [밤](mobile-hall-channel-night.webp) |
| 광장 남서쪽 갤러리 옆벽 | [낮](desktop-shorts-plaza-day.webp) · [밤](desktop-shorts-plaza-night.webp) | [낮](mobile-shorts-plaza-day.webp) · [밤](mobile-shorts-plaza-night.webp) |
| 24번가 극장 포스터 위 | [낮](desktop-shorts-cinema-day.webp) · [밤](desktop-shorts-cinema-night.webp) | [낮](mobile-shorts-cinema-day.webp) · [밤](mobile-shorts-cinema-night.webp) |

## 확인 방법

- Chromium에서 데스크톱 1120×700과 모바일 터치 에뮬레이션 390×844로 촬영했다. 두 환경 모두 화면 배율은 1이고 서울 시각 12시 15분과 21시 15분을 사용했다.
- 같은 위치를 보려면 `/?q=low&npc=0&shot=hall-banner`에서 `shot` 값을 `hall-banner`, `hall-channel`, `shorts-plaza`, `shorts-cinema` 중 하나로 지정한다. 이 모드는 촬영용으로 화면 조작부를 숨긴다.
- [브라우저 테스트](../../tests/street-channels.spec.mjs)는 촬영 후 안내판과 작품 포스터의 터치 영역을 복원한다. 간판을 누르면 지정한 주소가 새 탭에서 열리고 원래 탭의 주소, 위치, 방향이 유지되는지 검사한다. 광장 포스터 위에서 드래그하면 시점만 돌아가야 한다.
- 유튜브 요청에는 테스트용 응답을 반환한다. 실제 채널의 게시물과 재생 여부는 검사 범위에서 제외한다.
- WebGL을 끈 환경에서는 작품 주소로 직접 접속한 뒤 공연 목록을 열고 닫아 입장한다. 연주가 끝나면 기존 다시 보기 동작이 남고, 모든 단계에서 채널 링크가 없는지 검사한다.

기본 Playwright 화면 크기로 다시 촬영하려면 다음 명령을 실행한다.

```sh
CHANNEL_SHOTS=1 npm test -- tests/street-channels.spec.mjs
```
