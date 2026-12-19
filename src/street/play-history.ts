import { recordPageview } from '../pageviews';

// 바로 재생은 뒤로 가기용 포스터 기록을 먼저 만든다. 같은 동작의 마지막 화면만 기록한다.
export function streetPageChanged() {
  queueMicrotask(() => recordPageview());
}

// 감상실 앞에 이 페이지에서 만든 포스터 기록이 있을 때만 두 칸 돌아간다.
// 작품 링크로 처음 온 경우에는 한 칸만 돌아가 그 자리를 거리로 바꾼다.
let steps = 1;
let exiting = false;

export function pushPlay(state: { street: 'venue' | 'arcade'; at?: string }, url: string) {
  steps = history.state?.street === 'front' ? 2 : 1;
  history.pushState(state, '', url);
  streetPageChanged();
}

export function exitToStreet() {
  if (exiting) return;
  exiting = true;
  history.go(-steps);
}

export function arrivedAtStreet(url: string) {
  if (!exiting) return false;
  exiting = false;
  if (location.pathname + location.search !== url) history.replaceState({}, '', url);
  return true;
}
