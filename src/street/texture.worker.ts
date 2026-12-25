// 거리 재질 한 장의 픽셀을 계산해 돌려준다(textures.ts의 bakeTextures가 여러 개를 띄워 나눠 맡긴다, #98)
import { GEN, type GenName } from './texgen';

self.onmessage = (e: MessageEvent<{ name: GenName; size: number }>) => {
  const p = GEN[e.data.name](e.data.size);
  (self as unknown as Worker).postMessage(p, [p.color.buffer, p.normal.buffer, p.rough.buffer]);
};
(self as unknown as Worker).postMessage('ready');
