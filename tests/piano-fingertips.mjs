import { Vector3 } from 'three';
import meshData from '../src/works/piano-recital/data/hands/mesh.json' with { type: 'json' };

// 관절 끝은 움직임을 재는 기준이고, 살의 끝 10mm는 건반 접촉을 재는 표면이다.
export function fingertipPads(man) {
  const pads = new Map();
  for (const mesh of man.root.children.filter(c => c.isSkinnedMesh)) {
    const { position, skinIndex, skinWeight } = mesh.geometry.attributes;
    for (let i = 0; i < position.count; i++) {
      const index = skinIndex.getX(i), bone = mesh.skeleton.bones[index];
      const digit = bone.name.match(/^(?:t2|f([1-4])2)([LR])$/);
      if (!digit || skinWeight.getX(i) < 0.999) continue;
      if (!pads.has(bone)) {
        const finger = Number(digit[1] ?? 0), side = digit[2];
        const length = meshData.hands[side].digits[finger][2].length;
        pads.set(bone, { bone, finger, hand: Number(side === 'R'), length, vertices: [] });
      }
      const p = new Vector3().fromBufferAttribute(position, i).applyMatrix4(mesh.skeleton.boneInverses[index]);
      pads.get(bone).vertices.push(p);
    }
  }
  for (const pad of pads.values()) {
    const end = Math.max(...pad.vertices.map(p => p.y));
    pad.vertices = pad.vertices.filter(p => p.y >= end - 0.010 - 1e-7);
  }
  return [...pads.values()];
}
