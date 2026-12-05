import { Vector3 } from 'three';

// 스킨과 손톱에서 끝마디에 고정된 정점을 실제 바인드 행렬로 뼈 좌표에 옮긴다.
export function fingertipPads(man, depth = 0.010) {
  const lengths = [0.026, 0.021, 0.022, 0.021, 0.019];
  const pads = new Map();
  for (const mesh of man.root.children.filter((c) => c.isSkinnedMesh)) {
    const { skinIndex, skinWeight, position } = mesh.geometry.attributes;
    for (let i = 0; i < position.count; i++) {
      const index = skinIndex.getX(i), bone = mesh.skeleton.bones[index];
      const digit = bone.name.match(/^(?:t2|f([1-4])2)([LR])$/);
      if (!digit || skinWeight.getX(i) < 0.999) continue;
      const p = new Vector3().fromBufferAttribute(position, i).applyMatrix4(mesh.skeleton.boneInverses[index]);
      const length = lengths[Number(digit[1] ?? 0)];
      if (p.y < Math.max(0, length - depth)) continue;
      if (!pads.has(bone.name)) pads.set(bone.name, { bone, length, vertices: [] });
      pads.get(bone.name).vertices.push(p);
    }
  }
  return pads;
}
