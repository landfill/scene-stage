import { BufferAttribute, BufferGeometry } from 'three';
import mesh from './data/hands/mesh.json' with { type: 'json' };

function bytes(base64: string) {
  return Uint8Array.from(atob(base64), c => c.charCodeAt(0));
}

/** 베이크된 바인드 좌표와 UV는 양손이 공유하는 인덱스 메시 하나에 들어 있다. */
export function bakedHands(boneIndex: (name: string) => number) {
  const g = new BufferGeometry();
  const bones = mesh.bones.map(boneIndex);
  const indices = bytes(mesh.skinIndex).map(i => bones[i]);
  g.setIndex(new BufferAttribute(new Uint16Array(bytes(mesh.index).buffer), 1));
  g.setAttribute('position', new BufferAttribute(new Float32Array(bytes(mesh.position).buffer), 3));
  g.setAttribute('normal', new BufferAttribute(new Int16Array(bytes(mesh.normal).buffer), 3, true));
  const uv = new BufferAttribute(new Float32Array(bytes(mesh.uv).buffer), 2);
  g.setAttribute('uv', uv);
  g.setAttribute('uv1', uv);
  g.setAttribute('skinIndex', new BufferAttribute(indices, 4));
  g.setAttribute('skinWeight', new BufferAttribute(new Float32Array(bytes(mesh.skinWeight).buffer), 4));
  return g;
}
