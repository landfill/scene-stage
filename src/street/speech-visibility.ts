import * as THREE from 'three';

/** 머리 높이와 겹치는 불투명한 물체만, 재질별로 합치기 전의 작은 기하로 시선을 검사한다. */
export class SpeechVisibility {
  private parts: { bounds: THREE.Box3; mesh: THREE.Mesh }[] = [];
  private ray = new THREE.Raycaster();
  private hits: THREE.Intersection[] = [];
  private hit = new THREE.Vector3();

  add(mesh: THREE.Mesh) {
    const mat = mesh.material;
    if (Array.isArray(mat) || mat.transparent || !mat.depthWrite || !mesh.visible) return;
    mesh.updateWorldMatrix(true, false);
    const g = mesh.geometry;
    if (!g.boundingBox) g.computeBoundingBox();
    const bounds = g.boundingBox!.clone().applyMatrix4(mesh.matrixWorld);
    if (bounds.max.y < 0.6 || bounds.min.y > 2.2) return;
    this.parts.push({ bounds, mesh });
  }

  blocked(eye: THREE.Vector3, head: THREE.Vector3) {
    const ray = this.ray.ray;
    ray.origin.copy(eye);
    ray.direction.subVectors(head, eye);
    const far = ray.direction.length() - 0.04;
    ray.direction.normalize();
    this.ray.far = far;
    for (const { bounds, mesh } of this.parts) {
      if (!ray.intersectBox(bounds, this.hit) || (this.hit.distanceToSquared(eye) > far * far && !bounds.containsPoint(eye))) continue;
      this.hits.length = 0;
      mesh.raycast(this.ray, this.hits);
      if (this.hits.length) return true;
    }
    return false;
  }
}
