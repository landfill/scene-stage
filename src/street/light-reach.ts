// 빛이 닿지 않는 화소에서는 그 빛의 반사 계산(GGX)을 건너뛴다.
// three.js는 거리의 등 열다섯 개를 모든 화소에서 끝까지 계산한다. 닿는 거리나 원뿔 밖이면 빛의 색이 정확히 0이라
// 결과에 0을 더할 뿐이므로(directLight.visible = 색이 0이 아님), 그 자리에서 돌아가도 그림은 같다.
import { ShaderChunk } from 'three';

const plain = ShaderChunk.lights_physical_pars_fragment;
/** 표준 재질의 직접광 계산. 함수 머리 바로 뒤에서, 닿지 않는 빛이면 돌아간다 */
export const reachChunk = plain.replace(/void RE_Direct_Physical\([^)]*\)\s*\{/, '$&\n\tif ( ! directLight.visible ) return;');

/**
 * 거리의 렌더러가 셰이더를 만드는 동안에만 바꿔 끼운다. 셰이더 조각은 three.js 전체가 나눠 쓰므로,
 * 같은 페이지에서 도는 작품들의 셰이더는 원래 글 그대로 둔다. run은 동기로 끝나야 한다(compileAsync는 글을 먼저 만들고 기다린다).
 */
export function withLightReach<T>(run: () => T): T {
  const before = ShaderChunk.lights_physical_pars_fragment;
  ShaderChunk.lights_physical_pars_fragment = reachChunk;
  try {
    return run();
  } finally {
    ShaderChunk.lights_physical_pars_fragment = before;
  }
}
