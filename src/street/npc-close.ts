// 가까운 거리의 사람(0~14m 진입 / 16m 해제, 동시 최대 6~8명): 전처리된 Quaternius 리깅 GLB(public/street/npcs.glb).
// · 사람마다 메시 하나·재질 하나(그리기 호출 1), 62° 기준 스무스 법선, 20본 스켈레톤.
// · 부위(_role.w)마다 팔레트 색을 입히고 얼굴에는 원거리와 같은 그림 한 칸을 겹친다. 셰이더 프로그램은 하나를 나눠 쓴다.
// · 쉬는 자세(T자)의 뼈 회전이 단위이므로 팔 내리기·관절 리타깃·발바닥 접지를 정확히 계산한다.
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { clone as cloneSkinned } from 'three/addons/utils/SkeletonUtils.js';
import { FACE_INK, faceCell } from './figure';

export type CloseModelId = 'suit' | 'casual' | 'dress' | 'blouse';
const MODEL_IDS: CloseModelId[] = ['suit', 'casual', 'dress', 'blouse'];
// bake-street-npcs.mjs의 ROLES에서 face는 skin 색과 얼굴 그림을 함께 사용한다.
const NUM_ROLES = 9;
const widthScale = (bx: number) => THREE.MathUtils.lerp(1, bx, 0.45);

/** people.ts의 관절 배열 인덱스(NQ=23)와 동일 */
const LEAN = 0,
  TWIST = 1,
  HYAW = 2,
  ROLL = 3,
  HP = 4,
  HY = 5,
  TH = 6,
  TO = 8,
  KN = 10,
  FT = 12,
  UP = 14,
  UO = 16,
  UY = 18,
  EL = 20,
  SHIFT = 22;

/** 뼈 인덱스(scripts/bake-street-npcs.mjs의 KEEP 순서) */
const B_HIPS = 0,
  B_ABD = 1,
  B_TORSO = 2,
  B_CHEST = 3,
  B_NECK = 4,
  B_HEAD = 5,
  B_SHO_L = 6,
  B_UARM_L = 7,
  B_LARM_L = 8,
  B_HAND_L = 9,
  B_SHO_R = 10,
  B_UARM_R = 11,
  B_LARM_R = 12,
  B_HAND_R = 13,
  B_ULEG_L = 14,
  B_LLEG_L = 15,
  B_FOOT_L = 16,
  B_ULEG_R = 17,
  B_LLEG_R = 18,
  B_FOOT_R = 19;

export interface ClosePalette {
  top: THREE.Color;
  inner: THREE.Color;
  accent: THREE.Color;
  skin: THREE.Color;
  bottom: THREE.Color;
  legs: THREE.Color;
  shoe: THREE.Color;
  sole: THREE.Color;
  hair: THREE.Color;
  face: number;
}

export interface ClosePoseInput {
  x: number;
  y: number;
  z: number;
  yaw: number;
  s: number;
  bx: number;
  seat: number | null;
  act: string;
  q: Float32Array;
}

interface ModelTemplate {
  id: CloseModelId;
  holder: THREE.Group;
  hipsRestY: number;
  upperLegOffY: number;
  halfHipWidth: number;
  thighLen: number;
  shinLen: number;
  footH: number;
  headTop: number;
  headRestY: number;
  heelL: THREE.Vector3;
  toeL: THREE.Vector3;
  heelR: THREE.Vector3;
  toeR: THREE.Vector3;
  footRestL: THREE.Vector3;
  footRestR: THREE.Vector3;
  handTipOffL: THREE.Vector3;
  handTipOffR: THREE.Vector3;
}

export interface CloseAssets {
  templates: Record<CloseModelId, ModelTemplate>;
}

const NPCS_URL = '/street/npcs.glb?v=3';
let sharedLoad: Promise<CloseAssets | null> | null = null;

/** public/street/npcs.glb를 한 번만 불러와 4종 템플릿을 준비한다 */
export function loadCloseAssets(): Promise<CloseAssets | null> {
  if (sharedLoad) return sharedLoad;
  const loader = new GLTFLoader();
  sharedLoad = new Promise<CloseAssets | null>((resolve) => {
    loader.load(
      NPCS_URL,
      (gltf) => {
        try {
          gltf.scene.updateMatrixWorld(true);
          const templates = {} as Record<CloseModelId, ModelTemplate>;
          const v = new THREE.Vector3();
          for (const id of MODEL_IDS) {
            const root = gltf.scene.getObjectByName(id);
            const mesh = gltf.scene.getObjectByName(`${id}-mesh`) as THREE.SkinnedMesh | undefined;
            if (!root || !mesh?.isSkinnedMesh || !mesh.geometry.hasAttribute('uv')) throw new Error(`missing ${id}`);
            const bones = mesh.skeleton.bones;
            const worldPos = bones.map((b) => v.setFromMatrixPosition(b.matrixWorld).clone());
            const u = mesh.userData as {
              heelL: [number, number, number];
              toeL: [number, number, number];
              heelR: [number, number, number];
              toeR: [number, number, number];
              handTipL: [number, number, number];
              handTipR: [number, number, number];
              headTop: number;
            };
            const holder = new THREE.Group();
            holder.name = `npc-${id}`;
            holder.add(root, mesh);
            const hipsRestY = worldPos[B_HIPS].y;
            const upperLegY = worldPos[B_ULEG_L].y;
            const kneeY = worldPos[B_LLEG_L].y;
            const footY = worldPos[B_FOOT_L].y;
            const handL = worldPos[B_HAND_L];
            const handR = worldPos[B_HAND_R];
            templates[id] = {
              id,
              holder,
              hipsRestY,
              upperLegOffY: upperLegY - hipsRestY,
              halfHipWidth: (worldPos[B_ULEG_R].x - worldPos[B_ULEG_L].x) * 0.5,
              thighLen: Math.hypot(worldPos[B_LLEG_L].y - upperLegY, worldPos[B_LLEG_L].z - worldPos[B_ULEG_L].z),
              shinLen: Math.hypot(footY - kneeY, worldPos[B_FOOT_L].z - worldPos[B_LLEG_L].z),
              footH: footY,
              headTop: u.headTop ?? 1.72,
              headRestY: worldPos[B_HEAD].y,
              heelL: new THREE.Vector3(...u.heelL).sub(worldPos[B_FOOT_L]),
              toeL: new THREE.Vector3(...u.toeL).sub(worldPos[B_FOOT_L]),
              heelR: new THREE.Vector3(...u.heelR).sub(worldPos[B_FOOT_R]),
              toeR: new THREE.Vector3(...u.toeR).sub(worldPos[B_FOOT_R]),
              footRestL: worldPos[B_FOOT_L].clone(),
              footRestR: worldPos[B_FOOT_R].clone(),
              handTipOffL: new THREE.Vector3(...u.handTipL).sub(handL),
              handTipOffR: new THREE.Vector3(...u.handTipR).sub(handR),
            };
          }
          resolve({ templates });
        } catch (err) {
          console.warn('close NPC assets parse failed:', err);
          resolve(null);
        }
      },
      undefined,
      (err) => {
        console.warn('close NPC assets load failed:', err);
        resolve(null);
      },
    );
  });
  return sharedLoad;
}

/** 스타일 B(스무스 셰이딩): 62° 법선, roughness 0.72, metalness 0.02, 역할별 밤거리 색 유니폼 */
function createNpcMaterial(faces: THREE.Texture, cell: THREE.Vector3) {
  const roleColors = Array.from({ length: NUM_ROLES }, () => new THREE.Color('#ffffff'));
  const mat = new THREE.MeshStandardMaterial({
    map: faces,
    roughness: 0.72,
    metalness: 0.02,
    envMapIntensity: 0.55,
    flatShading: false,
  });
  mat.onBeforeCompile = (sh) => {
    sh.uniforms.uRole = { value: roleColors };
    sh.uniforms.uFace = { value: cell };
    sh.vertexShader = sh.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
attribute vec4 _role;
uniform vec3 uRole[${NUM_ROLES}];
uniform vec3 uFace;
varying vec4 vRoleColor;`,
      )
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
  int role = int(_role.w + 0.5);
  bool face = role == 9;
  vec3 tint = uRole[face ? 3 : role];
  if (role == 8) tint = tint * (0.38 + 1.65 * uv.x) + vec3(0.13, 0.095, 0.11) * uv.x * uv.x;
  vRoleColor = vec4(tint, face ? 0.29 : (role == 3 || role == 8 ? 0.18 : 0.085));
  vMapUv = face ? uFace.xy + uv * uFace.z : vec2(-1.0);`,
      );
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying vec4 vRoleColor;')
      .replace(
        '#include <map_fragment>',
        `diffuseColor.rgb *= vRoleColor.rgb;
  if (vMapUv.x >= 0.0) { ${FACE_INK} }`,
      )
      .replace(
        '#include <opaque_fragment>',
        `float edge = smoothstep(0.04, 0.35, abs(dot(normal, normalize(vViewPosition))));
  outgoingLight = (outgoingLight + diffuseColor.rgb * vRoleColor.a) * mix(0.32, 1.0, edge);
#include <opaque_fragment>`,
      );
  };
  mat.customProgramCacheKey = () => 'street-npc-portrait-v2';
  return { mat, roleColors };
}

// ── 재사용 임시 수학 객체(프레임당 GC 0) ────────────────────────
const _Z = new THREE.Vector3(0, 0, 1);
const _Y = new THREE.Vector3(0, 1, 0);
const _X = new THREE.Vector3(1, 0, 0);
const _E = new THREE.Euler(0, 0, 0, 'YZX');
const _qDropL = new THREE.Quaternion().setFromAxisAngle(_Z, Math.PI / 2);
const _qDropR = new THREE.Quaternion().setFromAxisAngle(_Z, -Math.PI / 2);
const _qClav = new THREE.Quaternion();
const _qClavInv = new THREE.Quaternion();
const _qHang = new THREE.Quaternion();
const _qTmp = new THREE.Quaternion();
const _mHips = new THREE.Matrix4();
const _mUL = new THREE.Matrix4();
const _mLL = new THREE.Matrix4();
const _mFT = new THREE.Matrix4();
const _mLocal = new THREE.Matrix4();
const _v0 = new THREE.Vector3();
const _v1 = new THREE.Vector3();
const _v2 = new THREE.Vector3();
const _vOne = new THREE.Vector3(1, 1, 1);
/** 탁자에 올린 손을 뒤집는 각(라디안) */
const PRONATE = 1.3;

export class CloseRig {
  readonly modelId: CloseModelId;
  readonly group: THREE.Group;
  readonly mesh: THREE.SkinnedMesh;
  readonly bones: THREE.Bone[];
  readonly tpl: ModelTemplate;
  readonly roleColors: THREE.Color[];
  /** 현재 이 리그를 쓰는 사람 인덱스(-1이면 비어 있음) */
  owner = -1;
  /** 마지막으로 색을 입힌 사람 인덱스 */
  paintedFor = -1;
  /** 이번 프레임에 자세가 갱신됐는가 */
  posed = false;

  private cell = new THREE.Vector3(0, 0, 0.25);

  constructor(tpl: ModelTemplate, high: boolean, faces: THREE.Texture) {
    this.modelId = tpl.id;
    this.tpl = tpl;
    const cloned = cloneSkinned(tpl.holder) as THREE.Group;
    const mesh = cloned.getObjectByName(`${tpl.id}-mesh`) as THREE.SkinnedMesh;
    const { mat, roleColors } = createNpcMaterial(faces, this.cell);
    mesh.material = mat;
    mesh.name = `people-close-${tpl.id}`;
    // 양자화 정점이 [-1,1]이라 자동 바운딩 대신 Crowd의 시야 절두체 판정을 쓴다
    mesh.frustumCulled = false;
    mesh.receiveShadow = high;
    mesh.castShadow = false;
    cloned.visible = false;
    this.group = cloned;
    this.mesh = mesh;
    this.bones = mesh.skeleton.bones;
    this.roleColors = roleColors;
  }

  paint(p: ClosePalette) {
    const c = this.roleColors;
    c[0].copy(p.top);
    c[1].copy(p.inner);
    c[2].copy(p.accent);
    c[3].copy(p.skin);
    c[4].copy(p.bottom);
    c[5].copy(p.legs);
    c[6].copy(p.shoe);
    c[7].copy(p.sole);
    c[8].copy(p.hair);
    this.cell.set(...faceCell(p.face), 0.25);
  }

  // 전후 방향 배율을 포함한 다리 길이. 골반과 발 사이 거리로 보행 각도를 정할 때 쓴다.
  legReach(bx: number) {
    return (this.tpl.thighLen + this.tpl.shinLen) * widthScale(bx);
  }

  /** people.ts의 관절 값(q)을 20본 스켈레톤으로 리타깃하고 발바닥을 정확히 y=0에 맞춘다 */
  applyPose(inp: ClosePoseInput) {
    const { bones, tpl } = this;
    const q = inp.q;
    const s = inp.s;
    const bx = widthScale(inp.bx);
    const seated = inp.seat !== null;

    this.group.position.set(inp.x, inp.y, inp.z);
    this.group.rotation.set(0, inp.yaw, 0);
    this.group.scale.set(s * bx, s, s * bx);

    // 1) 골반 회전
    const hips = bones[B_HIPS];
    hips.position.x = q[SHIFT];
    hips.quaternion.setFromEuler(_E.set(0, q[HYAW], q[ROLL], 'YZX'));

    // 2) 척추 3마디 분배(앞으로 숙임은 -Rx)
    const lean = -q[LEAN];
    const twist = q[TWIST] - q[HYAW];
    const croll = -q[ROLL] * 0.6;
    bones[B_ABD].quaternion.setFromEuler(_E.set(lean * 0.3, twist * 0.3, croll * 0.3, 'YZX'));
    bones[B_TORSO].quaternion.setFromEuler(_E.set(lean * 0.35, twist * 0.35, croll * 0.35, 'YZX'));
    bones[B_CHEST].quaternion.setFromEuler(_E.set(lean * 0.35, twist * 0.35, croll * 0.35, 'YZX'));

    // 3) 목·머리(아래로 내려다봄은 -Rx)
    const hp = -(q[HP] - q[LEAN] * 0.6);
    const hy = q[HY];
    bones[B_NECK].quaternion.setFromEuler(_E.set(hp * 0.35, hy * 0.35, 0, 'YZX'));
    bones[B_HEAD].quaternion.setFromEuler(_E.set(hp * 0.65, hy * 0.65, 0, 'YZX'));

    // 4) 다리: 앉았을 때는 이 모델의 실제 허벅지·정강이 길이로 각도를 맞춘다
    let thL = q[TH],
      thR = q[TH + 1],
      knL = q[KN],
      knR = q[KN + 1],
      ftL = q[FT],
      ftR = q[FT + 1];
    if (seated) {
      const seatY = (inp.seat! - inp.y) / s;
      const hipTargetY = seatY + 0.085;
      const shinReach = (tpl.shinLen + tpl.footH) * Math.cos(0.12);
      const a = Math.acos(THREE.MathUtils.clamp((hipTargetY - shinReach) / tpl.thighLen, -0.78, 0.35));
      thL = a;
      thR = a;
      knL = 0.12 - a - 0.04;
      knR = 0.12 - a + 0.06;
      ftL = -0.12;
      ftR = -0.12;
      hips.position.y = hipTargetY - tpl.upperLegOffY;
    } else {
      hips.position.y = tpl.hipsRestY;
    }
    bones[B_ULEG_L].quaternion.setFromEuler(_E.set(thL, 0, -q[TO], 'YZX'));
    bones[B_LLEG_L].quaternion.setFromEuler(_E.set(knL, 0, 0, 'YZX'));
    bones[B_FOOT_L].quaternion.setFromEuler(_E.set(ftL, -q[HYAW], q[TO] - q[ROLL], 'XZY'));
    bones[B_ULEG_R].quaternion.setFromEuler(_E.set(thR, 0, q[TO + 1], 'YZX'));
    bones[B_LLEG_R].quaternion.setFromEuler(_E.set(knR, 0, 0, 'YZX'));
    bones[B_FOOT_R].quaternion.setFromEuler(_E.set(ftR, -q[HYAW], -q[TO + 1] - q[ROLL], 'XZY'));

    // 발바닥 접지 계산(캐릭터 로컬 공간에서 양발 뒤꿈치·발끝의 최저 y)
    _mHips.compose(hips.position, hips.quaternion, _vOne);
    const minY = Math.min(
      this.footMinY(_mHips, B_ULEG_L, B_LLEG_L, B_FOOT_L, tpl.heelL, tpl.toeL),
      this.footMinY(_mHips, B_ULEG_R, B_LLEG_R, B_FOOT_R, tpl.heelR, tpl.toeR),
    );
    if (!seated) {
      hips.position.y -= minY;
    } else if (minY < 0) {
      // 앉았을 때 신발이 바닥 밑으로 파묻히지 않게 최소한만 보정
      hips.position.y -= minY;
    }

    // 5) 팔(T자 쉬는 자세 → 자연스럽게 내린 자세 + 관절 회전)
    const isListen = inp.act === 'listen';
    const isPocket = inp.act === 'pocket';
    const isPhoto = inp.act === 'photo';
    const isPhone = inp.act === 'phone' || inp.act === 'sitPhone';
    const isTable = inp.act === 'table' || inp.act === 'cards';
    for (let k = 0; k < 2; k++) {
      const side = k ? 1 : -1;
      const bSho = k ? B_SHO_R : B_SHO_L;
      const bU = k ? B_UARM_R : B_UARM_L;
      const bL = k ? B_LARM_R : B_LARM_L;
      const bH = k ? B_HAND_R : B_HAND_L;

      let up = q[UP + k];
      let uo = q[UO + k];
      let uy = q[UY + k];
      let el = q[EL + k];

      // 팔짱(listen): 양손이 반대쪽 팔 안쪽(x≈∓0.09)에 단정히 얹히고 옆으로 삐져나오지 않게
      if (isListen) {
        up = k === 1 ? 0.3 : 0.24;
        uo = 0.04;
        uy = 0.66;
        el = 1.32;
      }
      // 주머니(pocket): 팔꿈치가 밖으로 벌어지지 않고 허리 옆 주머니 쪽으로
      if (isPocket) {
        up = -0.04;
        uo = 0.06;
        uy = 0.22;
        el = 0.45;
      }
      // 사진(photo): 두 손이 폰 양옆을 자연스럽게 감싸도록
      if (isPhoto) {
        uo = 0.04;
        uy = 0.28;
        el = 0.65;
      }

      // 팔을 내렸을 때 몸통·치마에 스치지 않도록 미세한 여유각(주머니·팔짱 제외)
      const outPad = isPocket || isListen ? 0 : 0.08 * THREE.MathUtils.clamp(1 - Math.max(0, up) * 2.0, 0, 1);
      uo += outPad;

      // 쇄골(Shoulder)에 내림 각도의 일부를 나눠 어깨가 각지지 않게
      const clavDrop = 0.16 * THREE.MathUtils.clamp(1 - Math.max(0, up) / 1.35, 0, 1);
      _qClav.setFromAxisAngle(_Z, -side * clavDrop);
      bones[bSho].quaternion.copy(_qClav);

      // 매달린 팔 기준 회전 R_hang = Ry(side*uy) * Rz(side*uo) * Rx(up)
      _qHang.setFromEuler(_E.set(up, side * uy, side * uo, 'YZX'));
      // Q_upper = Q_clav^-1 * R_hang * Q_drop(side)
      _qClavInv.copy(_qClav).invert();
      bones[bU].quaternion.copy(_qClavInv).multiply(_qHang).multiply(k ? _qDropR : _qDropL);

      // 팔꿈치 굽힘: Q_drop 이후 로컬 (side * +Y) 축이 세계 +X 축과 일치
      bones[bL].quaternion.setFromAxisAngle(_Y, side * el);
      // 손목: 휴대폰·사진·팔짱에서는 손바닥을 안쪽으로 살짝 접어 자연스럽게
      if (isPhoto || isPhone) {
        bones[bH].quaternion.setFromEuler(_E.set(0, side * 0.25, side * -0.18, 'YZX'));
      } else if (isListen) {
        bones[bH].quaternion.setFromEuler(_E.set(0, side * 0.28, 0, 'YZX'));
      } else if (isTable) {
        // 탁자에 올린 손: 손바닥이 아래를 보게 아래팔을 따라 돌린다(엄지가 위로 솟지 않는다)
        bones[bH].quaternion.setFromAxisAngle(_X, side * PRONATE);
      } else {
        bones[bH].quaternion.identity();
      }
    }

    this.group.updateMatrixWorld(true);
    this.posed = true;
  }

  private footMinY(mHips: THREE.Matrix4, uIdx: number, lIdx: number, fIdx: number, heelOff: THREE.Vector3, toeOff: THREE.Vector3) {
    const bU = this.bones[uIdx],
      bL = this.bones[lIdx],
      bF = this.bones[fIdx];
    _mUL.multiplyMatrices(mHips, _mLocal.compose(bU.position, bU.quaternion, _vOne));
    _mLL.multiplyMatrices(_mUL, _mLocal.compose(bL.position, bL.quaternion, _vOne));
    _mFT.multiplyMatrices(_mLL, _mLocal.compose(bF.position, bF.quaternion, _vOne));
    _v0.copy(heelOff).applyMatrix4(_mFT);
    _v1.copy(toeOff).applyMatrix4(_mFT);
    return Math.min(_v0.y, _v1.y);
  }

  /** 말풍선용 머리 좌표(세계): top=false 머리 가운데, top=true 정수리 위 */
  headWorld(out: THREE.Vector3, top = false) {
    const head = this.bones[B_HEAD];
    const h = this.tpl.headTop - this.tpl.headRestY;
    return out.set(0, top ? h + 0.05 : h * 0.48, 0).applyMatrix4(head.matrixWorld);
  }

  /** 휴대폰을 양손 가운데(손가락 끝 사이)에 얹는다 */
  phoneMatrix(out: THREE.Matrix4, photo: boolean) {
    const hL = this.bones[B_HAND_L];
    const hR = this.bones[B_HAND_R];
    const reach = photo ? 0.58 : 0.46;
    _v0.copy(this.tpl.handTipOffL).multiplyScalar(reach).applyMatrix4(hL.matrixWorld);
    _v1.copy(this.tpl.handTipOffR).multiplyScalar(reach).applyMatrix4(hR.matrixWorld);
    _v2.addVectors(_v0, _v1).multiplyScalar(0.5);
    if (!photo) _v2.y += 0.032;
    const pitch = photo ? 0.1 : -0.78;
    _qTmp.setFromEuler(_E.set(pitch, this.group.rotation.y, 0, 'YXZ'));
    return out.compose(_v2, _qTmp, _vOne);
  }
}

export class ClosePool {
  readonly group = new THREE.Group();
  readonly maxActive: number;
  private assets: CloseAssets;
  private high: boolean;
  /** 모델별 리그 풀(필요 시 지연 생성, 동시 활성 수는 maxActive로 상한) */
  private buckets: Record<CloseModelId, CloseRig[]> = { suit: [], casual: [], dress: [], blouse: [] };
  /** person.i → 현재 할당된 리그 */
  private byOwner = new Map<number, CloseRig>();

  constructor(assets: CloseAssets, high: boolean, private faces: THREE.Texture) {
    this.assets = assets;
    this.high = high;
    this.maxActive = high ? 8 : 6;
    this.group.name = 'people-close-pool';
  }

  get activeCount() {
    return this.byOwner.size;
  }

  get visibleCount() {
    let n = 0;
    for (const r of this.byOwner.values()) if (r.group.visible) n++;
    return n;
  }

  getRig(personId: number) {
    return this.byOwner.get(personId) ?? null;
  }

  /** 카드룸 앞 인물은 양복 모델의 머리 부분만 그린다. 정점과 인덱스를 공유하고 뼈는 쓰지 않는다. */
  cardPortrait(face: THREE.Texture) {
    const tpl = this.assets.templates.suit;
    const source = tpl.holder.getObjectByName('suit-mesh') as THREE.SkinnedMesh;
    const { headStart, dequant } = source.userData;
    const g = source.geometry;
    if (!g.index || !Number.isInteger(headStart)) return null;
    const head = new THREE.BufferGeometry();
    for (const key of ['position', 'normal', 'uv', '_role']) head.setAttribute(key, g.getAttribute(key));
    head.setIndex(g.index);
    head.setDrawRange(headStart, g.index.count - headStart);
    const { mat, roleColors } = createNpcMaterial(face, new THREE.Vector3(0, 0, 1));
    roleColors[3].set('#ce9f82');
    roleColors[8].set('#342632');
    const portrait = new THREE.Mesh(head, mat);
    // 좌표를 원래 크기로 되돌리고 정수리를 목 밑에서 31cm 위에 맞춘다.
    const [x, y, z, half] = dequant;
    portrait.position.set(x, y - tpl.headTop + 0.31, z);
    portrait.scale.setScalar(half);
    portrait.receiveShadow = this.high;
    return portrait;
  }

  has(personId: number) {
    return this.byOwner.has(personId);
  }

  acquire(personId: number, modelId: CloseModelId): CloseRig | null {
    const existing = this.byOwner.get(personId);
    if (existing) {
      if (existing.modelId === modelId) return existing;
      this.release(personId);
    }
    if (this.byOwner.size >= this.maxActive) return null;
    const list = this.buckets[modelId];
    let rig = list.find((r) => r.owner < 0);
    if (!rig) {
      rig = new CloseRig(this.assets.templates[modelId], this.high, this.faces);
      list.push(rig);
      this.group.add(rig.group);
    }
    rig.owner = personId;
    rig.paintedFor = -1;
    rig.posed = false;
    rig.group.visible = true;
    this.byOwner.set(personId, rig);
    return rig;
  }

  release(personId: number) {
    const rig = this.byOwner.get(personId);
    if (!rig) return;
    rig.owner = -1;
    rig.posed = false;
    rig.group.visible = false;
    this.byOwner.delete(personId);
  }
}
