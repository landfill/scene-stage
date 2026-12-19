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
  const shadowDirection = new THREE.Vector3();
  const color = (hex: string) => new THREE.Color(hex);
  const blue = color('#83bcf1'), haze = color('#bdcee4'), peach = color('#ffba8a');
  const horizon = color('#ffa475'), sand = color('#ead6b6'), ivory = color('#fff1d7');
  const sun = new THREE.Vector3();
  return ({ sun: position, direct, dawn, day, dusk, windows, lamps: glow }: StreetTime) => {
    const warm = dawn + dusk;
    daylight.value = day;
    lamps.value = glow;
    sky.uniforms.uDawn.value = dawn;
    sky.uniforms.uDusk.value = dusk;
    // Looking north from the entrance (-Z), east lies to the right (+X).
    sun.set(position.east, position.up, -position.north);
    sky.uniforms.uSun.value.copy(sun);
    sky.uniforms.uDirect.value = direct;
    // Keep the shadow frustum off the horizon. Fade into the moonlight
    // direction only after direct sun has died away.
    sun.y = Math.max(.12, sun.y);
    const sunlight = THREE.MathUtils.smoothstep(position.elevation, -5, 0);
    key.position.set(-40, 70, 30).normalize().lerp(sun.normalize(), sunlight).normalize();
    // Roughly one degree, including changes of season and tab restoration.
    if (shadowDirection.distanceToSquared(key.position) > .0003) {
      shadowDirection.copy(key.position);
      shadow.needsUpdate = renderer.shadowMap.needsUpdate = true;
    }
    key.position.multiplyScalar(76);
    key.color.set('#93b7ff').lerp(ivory, sunlight).lerp(horizon, warm * sunlight);
    key.intensity = .22 * (1 - sunlight) + 3.37 * direct;
    ambient.color.set('#546da0').lerp(blue, day).lerp(peach, warm * 0.45);
    ambient.groundColor.set('#49333b').lerp(sand, day).lerp(horizon, warm * 0.48);
    ambient.intensity = .97 + day * 1.63;
    scene.fog!.color.set('#172653').lerp(haze, day).lerp(peach, warm * 0.6);
    scene.environmentIntensity = .24 + .05 * day;
    bulbs(0.12 + 0.88 * glow);
    strings.material.color.copy(stringLight).multiplyScalar(0.08 + 0.92 * glow);
    pools(glow);
    shops(0.46 + 0.54 * windows);
    for (const { light, power } of lights)
      light.intensity = power * (light instanceof THREE.SpotLight ? glow : windows);
    streaks.uniforms.uPower.value = (high ? 0.28 : .86) * glow;
    return 1.04 + .28 * day;
  };
}
