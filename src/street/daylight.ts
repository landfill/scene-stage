import * as THREE from 'three';
import type { StreetTime } from './local-time';

// 밤의 원본 색과 세기에서 매번 보간한다. 방과 거리에서 텍스처는 공유하지만
// 객석 조명, 관람 후 잔상과 거리의 조광기는 서로 영향을 주지 않는다.
export function streetLighting(
  scene: THREE.Scene, renderer: THREE.WebGLRenderer, high: boolean,
  mats: Record<string, THREE.Material>, sky: THREE.ShaderMaterial,
  streaks: THREE.ShaderMaterial, lamps: { value: number }, daylight: { value: number },
) {
  const lights: { light: THREE.PointLight | THREE.SpotLight; power: number }[] = [];
  scene.traverse(o => {
    if (o instanceof THREE.PointLight || o instanceof THREE.SpotLight) lights.push({ light: o, power: o.intensity });
  });
  const dim = (...names: string[]) => {
    const sources = names.map(name => {
      const mat = mats[name] as THREE.MeshBasicMaterial;
      return { mat, original: mat.color.clone() };
    });
    return (k: number) => {
      for (const { mat, original } of sources) mat.color.copy(original).multiplyScalar(k);
    };
  };
  const strings = scene.getObjectByName('bulbs') as THREE.InstancedMesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>;
  const stringLight = strings.material.color.clone();
  const bulbs = dim('lamp', 'lampHot');
  const pools = dim('pool', 'haze', 'wash', 'down');
  const shops = dim('lobbyBack', 'lobbySide', 'cardroom', 'jazzroom', 'upperBooth', 'upperOffice', 'upperLibrary', 'upperDen', 'loft');
  const ambient = new THREE.HemisphereLight();
  const key = new THREE.DirectionalLight();
  scene.add(ambient, key, key.target);
  key.castShadow = true;
  const shadow = key.shadow;
  shadow.mapSize.setScalar(high ? 2048 : 1024);
  Object.assign(shadow.camera, { left: -36, right: 36, top: 36, bottom: -36, far: 160 });
  shadow.camera.updateProjectionMatrix();
  shadow.bias = -0.00035;
  shadow.normalBias = 0.045;
  shadow.autoUpdate = false;
  let shadowSlot = -1;
  const color = (hex: string) => new THREE.Color(hex);
  const blue = color('#83bcf1'), haze = color('#bdcee4'), peach = color('#ffba8a');
  const horizon = color('#ffa475'), sand = color('#ead6b6'), ivory = color('#fff1d7');
  const sun = new THREE.Vector3();
  return ({ hour, dawn, day, dusk, windows, lamps: glow }: StreetTime) => {
    const warm = dawn + dusk;
    daylight.value = day;
    lamps.value = glow;
    sky.uniforms.uDawn.value = dawn;
    sky.uniforms.uDusk.value = dusk;
    // 동쪽의 아침 햇살부터 서쪽 노을까지. 밤에는 원래의 달빛 방향을 쓴다.
    const orbit = THREE.MathUtils.clamp((hour - 6) / 13, 0, 1) * Math.PI;
    sun.set(Math.cos(orbit), 0.19 + Math.sin(orbit), -0.31).normalize();
    sky.uniforms.uSun.value.copy(sun);
    key.position.set(-40, 70, 30).normalize().lerp(sun, Math.min(1, day * 2 + warm)).normalize().multiplyScalar(76);
    key.color.set('#93b7ff').lerp(ivory, day).lerp(horizon, warm);
    key.intensity = 0.52 + 2.85 * day + 0.55 * warm;
    // 한 프레임마다 광장 전체를 다시 그리지 않는다. 새 각도의 그림자는 약 5분마다 갱신한다.
    const slot = day === 0 ? 0 : Math.floor(hour * 12);
    if (slot !== shadowSlot) {
      shadowSlot = slot;
      shadow.needsUpdate = renderer.shadowMap.needsUpdate = true;
    }
    ambient.color.set('#495e8d').lerp(blue, day).lerp(peach, warm * 0.62);
    ambient.groundColor.set('#54332a').lerp(sand, day).lerp(horizon, warm * 0.64);
    ambient.intensity = 1.65 + day * 0.95;
    scene.fog!.color.set('#374474').lerp(haze, day).lerp(peach, warm * 0.64);
    scene.environmentIntensity = 0.55 - 0.26 * day;
    bulbs(0.12 + 0.88 * glow);
    strings.material.color.copy(stringLight).multiplyScalar(0.08 + 0.92 * glow);
    pools(glow);
    shops(0.46 + 0.54 * windows);
    for (const { light, power } of lights)
      light.intensity = power * (light instanceof THREE.SpotLight ? glow : windows);
    streaks.uniforms.uPower.value = (high ? 0.30 : 1) * glow;
  };
}
