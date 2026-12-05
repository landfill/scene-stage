import { BufferAttribute, BufferGeometry, Matrix4, Vector3 } from 'three';
import mesh from './data/hands/mesh.json' with { type: 'json' };

const handBind = mesh.hands;
export type HandSide = keyof typeof handBind;

// 롤은 손가락 굽힘 평면의 법선에서 실제 WebXR 관절의 +Y(손톱 쪽)까지의 회전이다.
function bindDigits(side: HandSide) {
  return handBind[side].digits.map((joints, digit) => {
    const segments = joints.map(j => {
      const dir = new Vector3().fromArray(j.dir), up = new Vector3().fromArray(j.up);
      // 실제 손톱 축에서 마디 방향 성분을 빼서 회전 기저를 만든다.
      up.addScaledVector(dir, -up.dot(dir)).normalize();
      const lateral = new Vector3().crossVectors(dir, new Vector3(0, 0, 1)).normalize();
      const roll = Math.atan2(up.dot(lateral), up.dot(lateral.clone().cross(dir)));
      return { ...j, dir, up, position: new Vector3().fromArray(j.position), roll };
    });
    const last = segments[2];
    const surface = handBind[side].surfaceLengths[digit];
    return { segments, root: segments[0].position, surface, contactLength: (last.length + surface) / 2 };
  });
}
export const digits = { L: bindDigits('L'), R: bindDigits('R') };

function bytes(base64: string) {
  return Uint8Array.from(atob(base64), c => c.charCodeAt(0));
}

/** 베이크된 바인드 좌표와 UV는 양손이 공유하는 인덱스 메시 하나에 들어 있다. */
export function bakedHands(boneIndex: (name: string) => number, wrist: (s: HandSide) => Matrix4) {
  const g = new BufferGeometry();
  const bones = mesh.bones.map(boneIndex);
  const indices = bytes(mesh.skinIndex).map(i => bones[i]);
  g.setIndex(new BufferAttribute(new Uint16Array(bytes(mesh.index).buffer), 1));
  g.setAttribute('position', new BufferAttribute(new Float32Array(bytes(mesh.position).buffer), 3));
  const normal = new BufferAttribute(new Float32Array(bytes(mesh.normal).buffer), 3);
  const v = new Vector3();
  for (const s of ['L', 'R'] as const) {
    const { firstVertex, count, origin } = handBind[s];
    const offset = new Vector3().fromArray(origin);
    const matrix = wrist(s);
    for (let i = firstVertex; i < firstVertex + count; i++) {
      v.fromBufferAttribute(g.attributes.position, i).sub(offset).applyMatrix4(matrix);
      g.attributes.position.setXYZ(i, v.x, v.y, v.z);
      v.fromBufferAttribute(normal, i).transformDirection(matrix);
      normal.setXYZ(i, v.x, v.y, v.z);
    }
  }
  g.setAttribute('normal', normal);
  const uv = new BufferAttribute(new Float32Array(bytes(mesh.uv).buffer), 2);
  g.setAttribute('uv', uv);
  g.setAttribute('uv1', uv);
  g.setAttribute('skinIndex', new BufferAttribute(indices, 4));
  g.setAttribute('skinWeight', new BufferAttribute(new Float32Array(bytes(mesh.skinWeight).buffer), 4));
  return g;
}

/** Sew the final 20-point forearm ring to the wrist cap of the pinned WebXR
 * hand. Copy its skin weights as well as its coordinates so rotation cannot
 * open a seam between the two independently skinned meshes. */
export function joinWrist(forearm: BufferGeometry, hand: BufferGeometry, side: HandSide, wrist: Matrix4) {
  const count = 20;
  const source = hand.attributes;
  const target = forearm.attributes;
  const inverse = wrist.clone().invert();
  const end = handBind[side].firstVertex + handBind[side].count;
  const ring = Array.from({ length: count }, (_, j) => {
    const index = end - count + j;
    const point = new Vector3().fromBufferAttribute(source.position, index).applyMatrix4(inverse);
    const angle = (Math.atan2(point.z, point.x) + 2 * Math.PI) % (2 * Math.PI);
    return { index, angle };
  }).sort((a, b) => a.angle - b.angle);
  const start = target.position.count - count;
  for (const [j, { index }] of ring.entries()) {
    for (const name of ['position', 'skinIndex', 'skinWeight']) {
      const src = source[name], dst = target[name];
      for (let k = 0; k < src.itemSize; k++) dst.setComponent(start + j, k, src.getComponent(index, k));
    }
  }
  forearm.computeVertexNormals();
}
