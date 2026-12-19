// 장면을 짓는 도구: 미터 단위 UV를 가진 상자·벽(구멍 뚫린)·판, 같은 재질끼리 합치는 묶음, 빛 무늬(더하기 합성) 판.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

export type Tile = [number, number]; // 텍스처 한 장의 가로·세로(미터)

/** 상자: 면마다 실제 크기에 맞춰 UV를 늘린다(tile이 없으면 0..1) */
export function box(w: number, h: number, d: number, tile?: Tile) {
  const g = new THREE.BoxGeometry(w, h, d);
  if (tile) {
    const uv = g.attributes.uv as THREE.BufferAttribute;
    // 면 순서 +x, -x, +y, -y, +z, -z, 면마다 꼭짓점 4개
    const size: [number, number][] = [
      [d, h],
      [d, h],
      [w, d],
      [w, d],
      [w, h],
      [w, h],
    ];
    for (let f = 0; f < 6; f++)
      for (let k = 0; k < 4; k++) {
        const i = f * 4 + k;
        uv.setXY(i, (uv.getX(i) * size[f][0]) / tile[0], (uv.getY(i) * size[f][1]) / tile[1]);
      }
  }
  return g;
}
/** 세운 판(xy 평면, +z를 본다). 왼쪽 아래가 (x0,y0) */
export function panel(w: number, h: number, tile?: Tile) {
  const g = new THREE.PlaneGeometry(w, h);
  if (tile) {
    const uv = g.attributes.uv as THREE.BufferAttribute;
    for (let i = 0; i < uv.count; i++) uv.setXY(i, (uv.getX(i) * w) / tile[0], (uv.getY(i) * h) / tile[1]);
  }
  return g;
}
export interface Hole {
  x: number;
  y: number;
  w: number;
  h: number;
}
/** 구멍 뚫린 벽(xy 평면, +z를 본다, 왼쪽 아래가 원점). 구멍 둘레에 깊이 있는 문설주를 붙인다 */
export function wall(w: number, h: number, holes: Hole[], tile: Tile, reveal = 0.22) {
  const s = new THREE.Shape();
  s.moveTo(0, 0);
  s.lineTo(w, 0);
  s.lineTo(w, h);
  s.lineTo(0, h);
  s.lineTo(0, 0);
  for (const o of holes) {
    const p = new THREE.Path();
    p.moveTo(o.x, o.y);
    p.lineTo(o.x, o.y + o.h);
    p.lineTo(o.x + o.w, o.y + o.h);
    p.lineTo(o.x + o.w, o.y);
    p.lineTo(o.x, o.y);
    s.holes.push(p);
  }
  const g = new THREE.ShapeGeometry(s);
  const pos = g.attributes.position as THREE.BufferAttribute;
  const uv = g.attributes.uv as THREE.BufferAttribute;
  for (let i = 0; i < pos.count; i++) uv.setXY(i, pos.getX(i) / tile[0], pos.getY(i) / tile[1]);
  const parts: THREE.BufferGeometry[] = [g.toNonIndexed()];
  // 문설주: 구멍 네 변을 따라 안쪽으로 들어가는 얇은 면
  for (const o of holes) {
    const sides: [number, number, number, number, number][] = [
      // x, y, 길이, 회전(어느 쪽을 보는가: 위 변은 아래를, 창턱은 위를), 방향(0 가로 1 세로)
      [o.x + o.w / 2, o.y + o.h, o.w, Math.PI / 2, 0],
      [o.x + o.w / 2, o.y, o.w, -Math.PI / 2, 0],
      [o.x, o.y + o.h / 2, o.h, Math.PI / 2, 1],
      [o.x + o.w, o.y + o.h / 2, o.h, -Math.PI / 2, 1],
    ];
    for (const [x, y, len, rot, vert] of sides) {
      if (vert === 0 && y === o.y && o.y < 0.01) continue; // 바닥에 닿은 문 아래는 없다
      const p = panel(vert ? reveal : len, vert ? len : reveal, tile);
      if (vert) p.rotateY(rot);
      else p.rotateX(rot);
      p.translate(x, y, -reveal / 2);
      parts.push(p.toNonIndexed());
    }
  }
  return mergeGeometries(parts)!;
}

/** 벽의 구멍: 사각(기본), 위가 반원인 아치(arch, h는 아치 꼭대기까지), 둥근 창(round, 지름 w) */
export interface Opening extends Hole {
  arch?: boolean;
  round?: boolean;
}
/**
 * 둘레(outline, 왼쪽 아래부터 시계 반대)가 자유로운 벽(xy 평면, +z를 본다). 사각·아치·둥근 구멍을 뚫고 둘레에 문설주를 붙인다.
 * 톱니 지붕 박공처럼 위 끝이 꺾인 벽, 옛 공장의 아치 창에 쓴다
 */
export function shapeWall(outline: [number, number][], holes: Opening[], tile: Tile, reveal = 0.22) {
  const s = new THREE.Shape(outline.map(([x, y]) => new THREE.Vector2(x, y)));
  const arcs: { cx: number; cy: number; r: number; a0: number; a1: number }[] = [];
  for (const o of holes) {
    const p = new THREE.Path();
    if (o.round) {
      const r = o.w / 2;
      p.absarc(o.x + r, o.y + r, r, 0, Math.PI * 2, false);
      arcs.push({ cx: o.x + r, cy: o.y + r, r, a0: 0, a1: Math.PI * 2 });
    } else if (o.arch) {
      const r = o.w / 2,
        sy = o.y + o.h - r;
      p.moveTo(o.x, o.y);
      p.lineTo(o.x, sy);
      p.absarc(o.x + r, sy, r, Math.PI, 0, true);
      p.lineTo(o.x + o.w, o.y);
      p.lineTo(o.x, o.y);
      arcs.push({ cx: o.x + r, cy: sy, r, a0: 0, a1: Math.PI });
    } else {
      p.moveTo(o.x, o.y);
      p.lineTo(o.x, o.y + o.h);
      p.lineTo(o.x + o.w, o.y + o.h);
      p.lineTo(o.x + o.w, o.y);
      p.lineTo(o.x, o.y);
    }
    s.holes.push(p);
  }
  const g = new THREE.ShapeGeometry(s, 24);
  const pos = g.attributes.position as THREE.BufferAttribute;
  const uv = g.attributes.uv as THREE.BufferAttribute;
  for (let i = 0; i < pos.count; i++) uv.setXY(i, pos.getX(i) / tile[0], pos.getY(i) / tile[1]);
  const parts: THREE.BufferGeometry[] = [g.toNonIndexed()];
  // 곧은 문설주(사각 구멍의 네 변, 아치의 두 기둥과 창턱)
  for (const o of holes) {
    if (o.round) continue;
    const top = o.arch ? o.y + o.h - o.w / 2 : o.y + o.h;
    const sides: [number, number, number, number, number][] = [
      [o.x + o.w / 2, o.y, o.w, -Math.PI / 2, 0],
      [o.x, (o.y + top) / 2, top - o.y, Math.PI / 2, 1],
      [o.x + o.w, (o.y + top) / 2, top - o.y, -Math.PI / 2, 1],
    ];
    if (!o.arch) sides.push([o.x + o.w / 2, o.y + o.h, o.w, Math.PI / 2, 0]);
    for (const [x, y, len, rot, vert] of sides) {
      if (vert === 0 && y === o.y && o.y < 0.01) continue;
      const p = panel(vert ? reveal : len, vert ? len : reveal, tile);
      if (vert) p.rotateY(rot);
      else p.rotateX(rot);
      p.translate(x, y, -reveal / 2);
      parts.push(p.toNonIndexed());
    }
  }
  // 굽은 문설주: 호를 잘게 나눈 판(안쪽, 곧 둥근 가운데를 본다)
  const Z = new THREE.Vector3(0, 0, 1);
  for (const a of arcs) {
    const n = Math.max(8, Math.round(((a.a1 - a.a0) * a.r) / 0.12));
    for (let i = 0; i < n; i++) {
      const t0 = a.a0 + ((a.a1 - a.a0) * i) / n,
        t1 = a.a0 + ((a.a1 - a.a0) * (i + 1)) / n;
      const p0 = new THREE.Vector3(a.cx + a.r * Math.cos(t0), a.cy + a.r * Math.sin(t0), 0),
        p1 = new THREE.Vector3(a.cx + a.r * Math.cos(t1), a.cy + a.r * Math.sin(t1), 0);
      const d = new THREE.Vector3().subVectors(p1, p0);
      const len = d.length();
      d.normalize();
      const nrm = new THREE.Vector3().crossVectors(d, Z);
      // 호의 가운데를 보게(바깥을 보면 뒤집는다)
      const mid = p0.clone().add(p1).multiplyScalar(0.5);
      if (nrm.dot(new THREE.Vector3(a.cx - mid.x, a.cy - mid.y, 0)) < 0) {
        d.negate();
        nrm.negate();
      }
      const y = new THREE.Vector3().crossVectors(nrm, d);
      const q = panel(len + 0.004, reveal, tile);
      q.applyMatrix4(new THREE.Matrix4().makeBasis(d, y, nrm).setPosition(mid.x, mid.y, -reveal / 2));
      parts.push(q.toNonIndexed());
    }
  }
  return mergeGeometries(parts)!;
}

/** 같은 재질끼리 한 덩어리로 합친다 */
export class Batch {
  private parts = new Map<string, THREE.BufferGeometry[]>();
  constructor(private mats: Record<string, THREE.Material>) {}
  put(key: string, g: THREE.BufferGeometry, m?: THREE.Matrix4) {
    if (m) g.applyMatrix4(m);
    const ng = g.index ? g.toNonIndexed() : g;
    for (const a of Object.keys(ng.attributes)) if (a !== 'position' && a !== 'normal' && a !== 'uv' && a !== 'color') ng.deleteAttribute(a);
    if (!ng.attributes.uv) ng.setAttribute('uv', new THREE.BufferAttribute(new Float32Array((ng.attributes.position.count as number) * 2), 2));
    if (!ng.attributes.normal) ng.computeVertexNormals();
    const list = this.parts.get(key) ?? [];
    list.push(ng);
    this.parts.set(key, list);
  }
  /** 조립해서 장면에 넣는다 */
  build(scene: THREE.Object3D, eachPart?: (geometry: THREE.BufferGeometry, material: THREE.Material) => void) {
    const out: THREE.Mesh[] = [];
    for (const [key, list] of this.parts) {
      const mat = this.mats[key];
      if (!mat) throw new Error('재질 없음: ' + key);
      if (eachPart && !mat.transparent) for (const part of list) eachPart(part, mat);
      const hasColor = list.some((g) => g.attributes.color);
      if (hasColor) for (const g of list) if (!g.attributes.color) g.setAttribute('color', new THREE.BufferAttribute(new Float32Array(g.attributes.position.count * 3).fill(1), 3));
      const g = mergeGeometries(list)!;
      g.computeBoundingSphere();
      const mesh = new THREE.Mesh(g, mat);
      mesh.name = key;
      mesh.matrixAutoUpdate = false;
      mesh.updateMatrix();
      scene.add(mesh);
      out.push(mesh);
    }
    this.parts.clear();
    return out;
  }
}

/** 놓기: 위치·회전(y축) */
export const at = (x: number, y: number, z: number, ry = 0) => new THREE.Matrix4().makeRotationY(ry).setPosition(x, y, z);

/** 빛 무늬 판: 색(세기를 곱한)과 함께. 바닥이면 눕힌다 */
export function glowQuad(w: number, h: number, color: THREE.Color, k: number, flat: boolean) {
  const g = new THREE.PlaneGeometry(w, h);
  if (flat) g.rotateX(-Math.PI / 2);
  const c = new Float32Array(g.attributes.position.count * 3);
  for (let i = 0; i < c.length; i += 3) {
    c[i] = color.r * k;
    c[i + 1] = color.g * k;
    c[i + 2] = color.b * k;
  }
  g.setAttribute('color', new THREE.BufferAttribute(c, 3));
  return g;
}
export function additive(map: THREE.Texture, opts: Partial<THREE.MeshBasicMaterialParameters> = {}) {
  return new THREE.MeshBasicMaterial({
    map,
    vertexColors: true,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -2,
    toneMapped: false,
    ...opts,
  });
}

/** 잎·풀이 바람에 조금 흔들리게(높이에 비례). 인스턴스 메시와 일반 메시 모두 */
export function sway(mat: THREE.Material, uniforms: { uTime: { value: number }; uDay: { value: number }; leafTint: { value: THREE.Color } }, amp = 0.05) {
  mat.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, uniforms);
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nuniform float uTime;\nuniform float uDay;\nuniform vec3 leafTint;')
      .replace('#include <color_vertex>', `#include <color_vertex>
        #ifdef USE_INSTANCING_COLOR
          // 한낮에는 잎에 미리 구운 전구색 대신 높이와 인스턴스 위치로 명암을 낸다.
          vec3 base = instanceMatrix[3].xyz;
          float shade = 0.6 + 0.17 * sin(8.0 * base.x + base.z) + min(0.46, base.y * 0.14);
          vColor.rgb = mix(vColor.rgb, leafTint * shade, uDay);
        #endif`)
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
        {
          vec4 wp0 = modelMatrix * vec4(position, 1.0);
          #ifdef USE_INSTANCING
            wp0 = modelMatrix * instanceMatrix * vec4(position, 1.0);
          #endif
          float k = clamp(position.y + 0.5, 0.0, 1.0);
          float ph = wp0.x * 0.35 + wp0.z * 0.27;
          transformed.x += sin(uTime * 1.3 + ph) * ${amp.toFixed(3)} * k;
          transformed.z += cos(uTime * 1.1 + ph * 1.3) * ${(amp * 0.7).toFixed(3)} * k;
        }`,
      );
  };
  mat.customProgramCacheKey = () => 'sway' + amp;
  return mat;
}

/** 네 점(순서대로 둘레)으로 된 판. 앞면이 face 쪽을 보게 감기를 맞춘다. uv는 p0(0,0) p1(1,0) p2(1,1) p3(0,1) */
export function quadGeo(p: THREE.Vector3[], face: THREE.Vector3) {
  const n = new THREE.Vector3().subVectors(p[1], p[0]).cross(new THREE.Vector3().subVectors(p[2], p[0]));
  const uv = [0, 0, 1, 0, 1, 1, 0, 1];
  const order = n.dot(face) >= 0 ? [0, 1, 2, 0, 2, 3] : [0, 2, 1, 0, 3, 2];
  const pos: number[] = [],
    tex: number[] = [];
  for (const i of order) {
    pos.push(p[i].x, p[i].y, p[i].z);
    tex.push(uv[i * 2], uv[i * 2 + 1]);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(tex, 2));
  g.computeVertexNormals();
  return g;
}
const UP = new THREE.Vector3(0, 1, 0);
/** 바닥 위 띠: 선분 a→b에서 n 방향으로 width만큼. 텍스처 v=0이 선분 쪽(접지 그림자가 짙은 쪽) */
export function groundStrip(ax: number, az: number, bx: number, bz: number, nx: number, nz: number, width: number, y = 0.007) {
  return quadGeo(
    [new THREE.Vector3(ax, y, az), new THREE.Vector3(bx, y, bz), new THREE.Vector3(bx + nx * width, y, bz + nz * width), new THREE.Vector3(ax + nx * width, y, az + nz * width)],
    UP,
  );
}
/** 바닥 위 둥근(또는 늘인) 판: 가운데 (x,z), 크기 w×d, y축 회전 ry */
export function groundBlob(x: number, z: number, w: number, d = w, ry = 0, y = 0.006) {
  const g = new THREE.PlaneGeometry(w, d).rotateX(-Math.PI / 2);
  g.applyMatrix4(new THREE.Matrix4().makeRotationY(ry).setPosition(x, y, z));
  return g;
}
/** a에서 b로 가는 둥근 막대 */
export function rod(a: THREE.Vector3, b: THREE.Vector3, r: number, seg = 8) {
  const d = new THREE.Vector3().subVectors(b, a);
  const g = new THREE.CylinderGeometry(r, r, d.length(), seg, 1);
  g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(UP, d.clone().normalize()));
  g.translate((a.x + b.x) / 2, (a.y + b.y) / 2, (a.z + b.z) / 2);
  return g;
}
