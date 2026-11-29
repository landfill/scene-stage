import type { Object3D, Material, Texture } from 'three';

// 장면에 매달린 지오메트리·재질·텍스처를 모두 GPU에서 내린다.
export function disposeScene(root: Object3D) {
  const materials = new Set<Material>();
  root.traverse((o) => {
    const node = o as Object3D & { geometry?: { dispose(): void }; material?: Material | Material[] };
    node.geometry?.dispose();
    const m = node.material;
    if (Array.isArray(m)) m.forEach((x) => materials.add(x));
    else if (m) materials.add(m);
  });
  for (const m of materials) {
    for (const value of Object.values(m) as unknown[]) {
      if (value && typeof value === 'object' && (value as Texture).isTexture) (value as Texture).dispose();
    }
    const uniforms = (m as Material & { uniforms?: Record<string, { value: unknown }> }).uniforms;
    if (uniforms)
      for (const u of Object.values(uniforms))
        if (u.value && typeof u.value === 'object' && (u.value as Texture).isTexture) (u.value as Texture).dispose();
    m.dispose();
  }
  const s = root as Object3D & { background?: unknown; environment?: unknown };
  for (const v of [s.background, s.environment])
    if (v && typeof v === 'object' && (v as Texture).isTexture) (v as Texture).dispose();
}
