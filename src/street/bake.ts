// 시험: 블렌더(Cycles)로 구운 갤러리 조명(?bake=gallery).
// scripts/bake/gallery.py가 갤러리 메시에 라이트맵 UV를 펴고 거리의 빛(가로등·처마 다운라이트·벽 업라이트·계단 띠 조명·
// 실내등·창 불빛·하늘)을 직접광과 간접광으로 구워 public/street/bake/에 둔다. 여기서는 그 지오메트리(UV 두 벌)와
// 라이트맵을 받아 갤러리 메시에 끼우고, 구운 빛과 겹치는 실시간 빛과 빛 무늬 판(업라이트·테라스 빛 웅덩이·현수막 빛)을 끈다.
import * as THREE from 'three';

const DIR = '/street/bake/';
/** 라이트맵을 받는 재질(갤러리 메시 'gallery/재질') */
const BAKED = ['concrete', 'wood', 'ceiling'];
/** 구운 빛이 대신하는 빛 무늬 판 */
const FAKES = ['wash', 'pool', 'down'];

/** 실시간 직접광(점·스폿·방향·면광원)과 반구광을 빼고 라이트맵·환경 반사만 남긴다 */
const bakedLights = THREE.ShaderChunk.lights_fragment_begin.replace(/#if \( NUM_(POINT|SPOT|DIR|RECT_AREA|HEMI)_LIGHTS > 0 \)/g, '#if 0');

function bakedMaterial(src: THREE.MeshStandardMaterial, lightMap: THREE.Texture, intensity: number, envMap: THREE.Texture | null, env: number) {
  const m = src.clone();
  m.lightMap = lightMap;
  m.lightMapIntensity = intensity;
  // 장면 환경(scene.environment)을 그대로 쓰면 세기가 장면 값으로 덮이므로 재질에 직접 단다: 결(노멀 맵)이 보이는 옅은 반사만
  m.envMap = envMap;
  m.envMapIntensity = env;
  m.onBeforeCompile = (sh) => {
    sh.fragmentShader = sh.fragmentShader.replace('#include <lights_fragment_begin>', bakedLights);
  };
  m.customProgramCacheKey = () => 'baked';
  return m;
}

/**
 * GLB에서 이름별 지오메트리만 읽는다(위치·법선·UV 두 벌·인덱스, 노드 변환 없음).
 * GLTFLoader를 쓰면 공용 three 묶음에 애니메이션 등이 딸려 들어가 평소 방문자도 더 받게 되므로 시험에서는 이것으로 충분하다
 */
function readGlb(buf: ArrayBuffer) {
  const dv = new DataView(buf);
  const jsonLen = dv.getUint32(12, true);
  const json = JSON.parse(new TextDecoder().decode(new Uint8Array(buf, 20, jsonLen)));
  const bin = 20 + jsonLen + 8;
  const read = (i: number) => {
    const a = json.accessors[i];
    const v = json.bufferViews[a.bufferView];
    const n = { SCALAR: 1, VEC2: 2, VEC3: 3 }[a.type as 'SCALAR' | 'VEC2' | 'VEC3'];
    const off = bin + (v.byteOffset ?? 0) + (a.byteOffset ?? 0);
    const Arr = a.componentType === 5126 ? Float32Array : a.componentType === 5125 ? Uint32Array : Uint16Array;
    return { array: new Arr(buf.slice(off, off + a.count * n * Arr.BYTES_PER_ELEMENT)), n };
  };
  const out = new Map<string, THREE.BufferGeometry>();
  for (const node of json.nodes as { name: string; mesh?: number }[]) {
    if (node.mesh === undefined) continue;
    const p = json.meshes[node.mesh].primitives[0];
    const g = new THREE.BufferGeometry();
    const names: Record<string, string> = { POSITION: 'position', NORMAL: 'normal', TEXCOORD_0: 'uv', TEXCOORD_1: 'uv1' };
    for (const [k, name] of Object.entries(names)) {
      if (p.attributes[k] === undefined) continue;
      const { array, n } = read(p.attributes[k]);
      g.setAttribute(name, new THREE.BufferAttribute(array, n));
    }
    if (p.indices !== undefined) g.setIndex(new THREE.BufferAttribute(read(p.indices).array, 1));
    g.computeBoundingSphere();
    out.set(node.name, g);
  }
  return out;
}

export async function applyGalleryBake(scene: THREE.Scene, mats: Record<string, THREE.Material>) {
  const [glb, lightMap, meta] = await Promise.all([
    fetch(DIR + 'gallery.glb').then(async (r) => readGlb(await r.arrayBuffer())),
    new THREE.TextureLoader().loadAsync(DIR + 'gallery-lightmap.webp'),
    fetch(DIR + 'gallery.json').then((r) => r.json() as Promise<{ scale: number; exposure?: number; env?: number }>),
  ]);
  lightMap.colorSpace = THREE.SRGBColorSpace;
  lightMap.flipY = false;
  lightMap.channel = 1;
  lightMap.anisotropy = 4;
  lightMap.needsUpdate = true;
  // 구운 값은 Cycles의 확산 조명(색 없음) = 조도/π. three.js 라이트맵은 조도를 받으므로 π를 곱한다
  const intensity = meta.scale * Math.PI * (meta.exposure ?? 1);
  const env = meta.env ?? 0.15;
  const ceiling = new THREE.MeshStandardMaterial({ color: '#5a4636', roughness: 1 });
  const hidden: string[] = [];
  const swapped: string[] = [];
  scene.traverse((o) => {
    const m = o as THREE.Mesh;
    if (!m.isMesh || !o.name.startsWith('gallery/')) return;
    const kind = o.name.slice('gallery/'.length);
    if (FAKES.includes(kind)) {
      m.visible = false;
      hidden.push(kind);
      return;
    }
    if (!BAKED.includes(kind)) return;
    const g = glb.get('gallery_' + kind);
    if (!g || !g.attributes.uv1) throw new Error('구운 지오메트리 없음: ' + kind);
    m.geometry.dispose();
    m.geometry = g;
    const src = kind === 'ceiling' ? ceiling : (mats[kind] as THREE.MeshStandardMaterial);
    m.material = bakedMaterial(src, lightMap, intensity, scene.environment, env);
    swapped.push(kind);
  });
  console.info('[bake] gallery', { swapped, hidden, intensity: +intensity.toFixed(3) });
}
