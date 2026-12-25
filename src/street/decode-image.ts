// load가 끝난 사진을 미리 풀어 캔버스 작업을 줄인다. 브라우저가 decode를 미뤄도
// (특히 도중에 탭을 바꿔도) 거리의 문이나 포스터가 계속 비활성 상태로 남지 않게 한다.
export function decodeImage(img: HTMLImageElement) {
  if (document.hidden || !img.decode) return;
  return new Promise<void>(resolve => {
    const finish = () => {
      clearTimeout(timer);
      document.removeEventListener('visibilitychange', finish);
      resolve();
    };
    const timer = setTimeout(finish, 500);
    document.addEventListener('visibilitychange', finish);
    img.decode().then(finish, finish);
  });
}
