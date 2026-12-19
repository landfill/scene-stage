import * as THREE from 'three';
import { createSwitch, type CapId } from './dots-switch';

// scripts/dots_mesh.py exports a common switch and one small mesh per mascot.
// Keep the packed arrays on the GPU, including the baked contact shadows.
async function loadGeometry(id: string, signal: AbortSignal) {
  const response = await fetch('/street/dots/' + id + '.mesh', { signal });
  if (!response.ok || !response.body) throw Error('Missing keyring');
  const data = await new Response(response.body.pipeThrough(new DecompressionStream('gzip'))).arrayBuffer();
  const [magic, vertices, solid, glass] = new Uint32Array(data, 0, 4);
  // DOT2 has one travel weight per vertex. The original DOT1 mascots move as a unit.
  const weighted = id === 'switch-v2';
  const indices = 16 + (weighted ? 16 * vertices : 15 * vertices + vertices % 2);
  if (magic !== (weighted ? 0x32544f44 : 0x31544f44) || vertices > 65535 || !solid || data.byteLength !== indices + (solid + glass) * 2)
    throw Error('Invalid keyring');
  const geometry = new THREE.BufferGeometry();
  const n = 3 * vertices;
  geometry.setAttribute('position', new THREE.BufferAttribute(new Int16Array(data, 16, n), 3));
  geometry.setAttribute('normal', new THREE.BufferAttribute(new Int8Array(data, 16 + 2 * n, n), 3, true));
  geometry.setAttribute('tint', new THREE.BufferAttribute(new Uint8Array(data, 16 + 3 * n, n), 3, true));
  geometry.setAttribute('finish', new THREE.BufferAttribute(new Uint8Array(data, 16 + 4 * n, n), 3, true));
  const travel = weighted ? new Uint8Array(data, 16 + 5 * n, vertices) : new Uint8Array(vertices).fill(255);
  geometry.setAttribute('travel', new THREE.BufferAttribute(travel, 1, true));
  geometry.setIndex(new THREE.BufferAttribute(new Uint16Array(data, indices, solid + glass), 1));
  geometry.addGroup(0, solid, 0);
  if (glass) geometry.addGroup(solid, glass, 1);
  return geometry;
}

function studio(acrylic: boolean, stroke: THREE.Uniform<number>) {
  return new THREE.ShaderMaterial({
    uniforms: { stroke },
    transparent: acrylic, depthWrite: !acrylic,
    defines: acrylic ? { ACRYLIC: 1 } : {},
    vertexShader: `
      attribute vec3 tint, finish;
      attribute float travel;
      uniform float stroke;
      varying vec3 N, albedo, surface;
      void main() {
        N = normalize(normalMatrix * normal);
        albedo = tint * tint;
        surface = finish;
        vec3 local = position;
        local.y -= stroke * travel;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(local, 1.);
      }`,
    fragmentShader: `
      varying vec3 N, albedo, surface;
      // Reflections of wide light panels and a dark horizon in the metal and acrylic.
      vec3 panels(vec3 r) {
        float top = smoothstep(.1, .83, r.y);
        float strip = smoothstep(.71, .82, abs(r.x)) * (1. - smoothstep(.91, .98, abs(r.x)));
        float band = smoothstep(.01, .09, abs(r.y + .26));
        return vec3(.018, .024, .035) + vec3(.52, .61, .8) * top
          + vec3(1., .95, .89) * (strip * 1.45 + (1. - band) * 1.25 + .28 * smoothstep(.51, .88, -r.y));
      }
      void main() {
        vec3 n = normalize(N);
        vec3 r = reflect(vec3(0., 0., -1.), n);
        float edge = 1. - clamp(n.z, 0., 1.);
        float fresnel = edge * edge * edge;
        #ifdef ACRYLIC
          vec3 env = panels(r);
          float alpha = .23 + .46 * fresnel + .11 * env.g;
          gl_FragColor = vec4(.082 * albedo + .58 * env, alpha);
        #else
          float rough = surface.x;
          float metal = surface.y;
          float ao = surface.z;
          float key = max(0., dot(n, vec3(-.54, .69, .48)));
          float fill = max(0., dot(n, vec3(.83, .18, .52)));
          float rim = max(0., dot(n, vec3(.48, .58, -.66)));
          vec3 diffuse = albedo * (vec3(.44, .45, .52) + .11 * n.y
            + key * vec3(.72, .66, .58) + fill * vec3(.32, .34, .44));
          float spec = pow(max(0., dot(r, normalize(vec3(-.58, .62, .55)))), 10. / (rough + .06));
          float side = pow(max(0., dot(r, normalize(vec3(.83, .18, .46)))), 24.);
          vec3 color = mix(diffuse, albedo * panels(r), metal);
          color += vec3(1., .95, .89) * spec * (.12 + .47 * (1. - smoothstep(.1, .5, rough)));
          color += vec3(.8, .88, 1.) * (.13 * side + 1.3 * rim * rim + .043 * fresnel);
          color *= ao;
          float peak = max(color.r, max(color.g, color.b));
          color /= 1. + max(0., peak - .79) * .73;
          gl_FragColor = vec4(color, 1.);
        #endif
        #include <colorspace_fragment>
      }`,
  });
}

const yawHome = -Math.atan2(5.42, 12);
const pitchHome = Math.atan2(4.08, Math.hypot(5.42, 12));
const clampPitch = (x: number) => THREE.MathUtils.clamp(x, -Math.PI / 2, Math.PI / 2);

export function createViewer(stage: HTMLElement, failed: () => void) {
  const canvas = document.createElement('canvas');
  canvas.className = 'dots-model';
  canvas.setAttribute('aria-hidden', 'true');
  const context = canvas.getContext('webgl2', { alpha: true, antialias: true, powerPreference: 'low-power' });
  if (!context) throw Error('WebGL2 unavailable');
  const renderer = new THREE.WebGLRenderer({ canvas, context, alpha: true, antialias: true });
  renderer.debug.onShaderError = () => { throw Error('Keyring shader failed'); };
  // All vertices are within 2.15 of the pivot, including the folded clip.
  const camera = new THREE.OrthographicCamera(-2.2, 2.2, 2.2, -2.2, .1, 10);
  camera.position.z = 5;
  const scene = new THREE.Scene();
  const model = new THREE.Group();
  scene.add(model);
  model.scale.setScalar(.0001);
  const stroke = new THREE.Uniform(0);
  const materials = [studio(false, stroke), studio(true, stroke)];
  const dialog = stage.closest('dialog')!;
  const button = stage.querySelector<HTMLButtonElement>('.dots-press')!;
  const key = createSwitch(button, requestDraw);
  const controller = new AbortController();
  const { signal } = controller;
  const loaded = new Map<string, Promise<THREE.BufferGeometry>>();
  function geometry(id: string) {
    if (!loaded.has(id)) loaded.set(id, loadGeometry(id, signal));
    return loaded.get(id)!;
  }

  let yaw = yawHome, pitch = pitchHome;
  let frame = 0, ready = false, size = 0;
  // No animation loop. Coalesce pointer events and restore fine detail on release.
  function draw() {
    frame = 0;
    if (!ready || signal.aborted || !size) return;
    const pixels = Math.min(pointer?.mode === 'turn' ? 288 : 560, Math.ceil(size * Math.max(1.7, devicePixelRatio)));
    // A fresh canvas is 300 × 150, so width alone misses a 300px first draw.
    if (canvas.width !== pixels || canvas.height !== pixels) renderer.setSize(pixels, pixels, false);
    model.rotation.set(pitch, yaw, 0);
    stroke.value = key.travel();
    renderer.render(scene, camera);
  }
  function requestDraw() {
    if (!frame && ready) frame = requestAnimationFrame(draw);
  }
  function reset() {
    yaw = yawHome;
    pitch = pitchHome;
    requestDraw();
  }
  function turn(dx: number, dy: number) {
    yaw = (yaw + dx) % (2 * Math.PI);
    pitch = clampPitch(pitch + dy);
    requestDraw();
  }
  // Ray-test only a tap or a stationary hold, never the stream of rotation events.
  const ray = new THREE.Raycaster();
  function hitsKey(x: number, y: number) {
    const rect = canvas.getBoundingClientRect();
    ray.setFromCamera(new THREE.Vector2(
      (x - rect.left) * 2 / rect.width - 1, 1 - (y - rect.top) * 2 / rect.height,
    ), camera);
    return ray.intersectObjects(model.children, false).length > 0;
  }

  type Pointer = {
    id: number; x: number; y: number; touch: boolean; target: HTMLElement;
    mode: 'pending' | 'turn' | 'press';
  };
  let pointer: Pointer | null = null;
  let keyboard = '', hold = 0;

  function press() {
    if (!pointer || pointer.mode !== 'pending' || !hitsKey(pointer.x, pointer.y)) return;
    pointer.mode = 'press';
    key.down(pointer.touch);
  }
  function release() {
    clearTimeout(hold);
    if (!pointer) return;
    const { target, id, mode } = pointer;
    pointer = null;
    if (target.hasPointerCapture(id)) target.releasePointerCapture(id);
    if (mode === 'press') key.up();
    if (mode === 'turn') {
      delete stage.dataset.drag;
      requestDraw();
    }
  }
  function cancel() {
    release();
    keyboard = '';
    key.clear();
    requestDraw();
  }
  function start(e: PointerEvent) {
    if (!ready || pointer || keyboard || !e.isPrimary || e.button !== 0) return;
    const target = e.currentTarget as HTMLElement;
    if (target === stage && (e.target as Element).closest('button')) return;
    target.setPointerCapture(e.pointerId);
    const touch = e.pointerType === 'touch';
    pointer = { id: e.pointerId, x: e.clientX, y: e.clientY, touch, target,
      mode: target === button ? 'press' : 'pending' };
    if (target === button) key.down(touch);
    else hold = window.setTimeout(press, 135);
  }
  stage.addEventListener('pointermove', e => {
    if (pointer?.id !== e.pointerId || pointer.target !== stage) return;
    const dx = e.clientX - pointer.x, dy = e.clientY - pointer.y;
    if (pointer.mode !== 'turn') {
      if (Math.hypot(dx, dy) < (pointer.touch ? 6 : 3)) return;
      clearTimeout(hold);
      if (pointer.mode === 'press') key.up();
      pointer.mode = 'turn';
      stage.dataset.drag = '1';
    }
    const speed = Math.PI / Math.max(132, size * .72);
    turn(dx * speed, dy * speed);
    pointer.x = e.clientX;
    pointer.y = e.clientY;
  }, { signal });
  const end = (e: PointerEvent) => {
    if (e.pointerId !== pointer?.id) return;
    if (e.type === 'pointerup') press();
    else if (pointer.mode === 'press') return cancel();
    release();
  };
  for (const target of [stage, button]) {
    target.addEventListener('pointerdown', start, { signal });
    target.addEventListener('pointerup', end, { signal });
    target.addEventListener('pointercancel', end, { signal });
    target.addEventListener('lostpointercapture', end, { signal });
  }
  button.addEventListener('keydown', e => {
    if (e.key !== 'Enter' && e.key !== ' ') return;
    e.preventDefault();
    if (!ready || pointer || keyboard || e.repeat) return;
    keyboard = e.key;
    key.down(false);
  }, { signal });
  function lift() {
    if (!keyboard) return;
    keyboard = '';
    key.up();
  }
  button.addEventListener('keyup', e => { if (keyboard === e.key) lift(); }, { signal });
  button.addEventListener('blur', lift, { signal });
  // Assistive technologies may activate the button without a pointer or key event.
  button.addEventListener('click', e => {
    if (ready && !e.detail && !keyboard && !pointer) { key.down(false); key.up(); }
  }, { signal });
  window.addEventListener('blur', cancel, { signal });
  document.addEventListener('visibilitychange', () => { if (document.hidden) cancel(); }, { signal });
  canvas.addEventListener('webglcontextlost', failed, { signal });
  dialog.addEventListener('keydown', e => {
    if (!ready || e.altKey || e.metaKey || e.ctrlKey) return;
    const step = Math.PI / 12;
    switch (e.key) {
      case 'ArrowLeft': turn(-step, 0); break;
      case 'ArrowRight': turn(step, 0); break;
      case 'ArrowUp': turn(0, -step); break;
      case 'ArrowDown': turn(0, step); break;
      case 'Home': reset(); break;
      default: return;
    }
    e.preventDefault();
  }, { signal });
  stage.querySelector('.dots-reset')!.addEventListener('click', reset, { signal });
  stage.querySelector('.dots-left')!.addEventListener('click', () => turn(-Math.PI / 4, 0), { signal });
  stage.querySelector('.dots-right')!.addEventListener('click', () => turn(Math.PI / 4, 0), { signal });
  const resize = new ResizeObserver(() => {
    size = Math.min(stage.clientWidth, stage.clientHeight);
    requestDraw();
  });
  resize.observe(stage);
  stage.prepend(canvas);

  let version = 0;
  return {
    async show(id: CapId) {
      const ticket = ++version;
      ready = false;
      cancel();
      key.select(id);
      reset();
      try {
        const parts = await Promise.all([geometry('switch-v2'), geometry(id)]);
        if (signal.aborted || ticket !== version) return false;
        model.clear();
        for (const part of parts) model.add(new THREE.Mesh(part, materials));
        size = Math.min(stage.clientWidth, stage.clientHeight);
        ready = true;
        draw();
        return true;
      } catch {
        if (!signal.aborted && ticket === version) failed();
        return false;
      }
    },
    dispose() {
      ready = false;
      cancel();
      controller.abort();
      resize.disconnect();
      cancelAnimationFrame(frame);
      canvas.remove();
      for (const part of loaded.values()) void part.then(g => g.dispose(), () => {});
      for (const mat of materials) mat.dispose();
      renderer.dispose();
      if (!context.isContextLost()) renderer.forceContextLoss();
    },
  };
}

export type Viewer = ReturnType<typeof createViewer>;
