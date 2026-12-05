import * as THREE from 'three';

const SEEN = 'scene-stage:hill-ghost-seen';
export const CORNER = { x: -17.05, z: -22.13 };
type Phase = 'crouched' | 'watching' | 'away' | 'approach';
type Clip = 'crouched' | 'approach';

export function ghostSeen() {
  try { return localStorage.getItem(SEEN) === '1'; } catch { return false; }
}

function loadClip(name: Clip) {
  const video = document.createElement('video');
  video.muted = true;
  video.playsInline = true;
  video.loop = name === 'crouched';
  video.preload = 'auto';
  video.src = '/ghosts/' + name + '.mp4';
  const texture = new THREE.VideoTexture(video);
  return { video, texture };
}

/** 색과 흑백 마스크를 세로로 포갠 영상. 발밑 여백만큼 판을 내려 포장 위에 세운다. */
export class HillGhost {
  readonly group = new THREE.Group();
  private material = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false,
    uniforms: { film: { value: null as THREE.VideoTexture | null }, opacity: { value: 1 } },
    vertexShader: `varying vec2 filmUV;
      void main() {
        filmUV = uv;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.);
      }`,
    fragmentShader: `uniform sampler2D film;
      uniform float opacity;
      varying vec2 filmUV;
      void main() {
        vec2 uv = vec2(filmUV.x, filmUV.y * .5);
        float a = texture2D(film, uv).r * opacity;
        if (a < .025) discard;
        vec3 rgb = texture2D(film, uv + vec2(0., .5)).rgb;
        gl_FragColor = vec4(pow(rgb, vec3(2.2)) * vec3(.105, .125, .18), a);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });
  private panel = new THREE.Mesh(new THREE.PlaneGeometry(1.09, 1.95), this.material);

  private clip: ReturnType<typeof loadClip> | null = null;
  private kind: Clip = 'crouched';
  private phase: Phase = 'crouched';
  private direction = new THREE.Vector2();
  private point = new THREE.Vector3();
  private nextPlay = 0;
  private encountered = false;
  private done = false;
  constructor(blob: THREE.Material, private forced: boolean, private blink: () => void) {
    this.group.position.set(CORNER.x, .01, CORNER.z);
    this.group.visible = false;
    this.group.name = 'hill-ghost';
    this.panel.position.y = .925;
    this.panel.renderOrder = 2;
    const shadow = new THREE.Mesh(new THREE.PlaneGeometry(.94, .58).rotateX(-Math.PI / 2), blob);
    shadow.position.y = .012;
    shadow.renderOrder = 1;
    this.group.add(this.panel, shadow);
    this.group.traverse(o => o.layers.set(1));
  }
  get state() {
    if (this.done) return 'gone';
    if (!this.group.visible) return 'hidden';
    if (this.phase === 'watching' && (this.clip?.video.currentTime ?? 0) < 5) return 'lifting';
    return this.phase;
  }
  private unload() {
    if (!this.clip) return;
    const { video, texture } = this.clip;
    video.pause();
    texture.dispose();
    video.removeAttribute('src');
    video.load();
    this.material.uniforms.film.value = null;
    this.clip = null;
    this.nextPlay = 0;
  }
  private play(video: HTMLVideoElement) {
    const now = performance.now();
    if (!video.paused || now < this.nextPlay) return;
    this.nextPlay = now + 1000;
    void video.play().catch(() => { /* 브라우저가 자동 재생을 막으면 잠시 뒤 다시 시도 */ });
  }
  /** 방·다른 탭으로 들어가면 디코더와 텍스처를 돌려준다. */
  suspend() {
    this.unload();
    if (this.encountered) this.done = true;
    this.phase = 'crouched';
    this.group.position.set(CORNER.x, .01, CORNER.z);
    this.group.visible = false;
    this.material.uniforms.opacity.value = 1;
  }
  private select(kind: Clip) {
    if (!this.clip || this.kind !== kind) {
      this.unload();
      this.kind = kind;
      this.clip = loadClip(kind);
      this.material.uniforms.film.value = this.clip.texture;
    }
    return this.clip.video;
  }
  private remember() {
    this.encountered = true;
    if (!this.forced) {
      try { localStorage.setItem(SEEN, '1'); } catch { /* 이 방문 동안만 기억 */ }
    }
  }
  update(camera: THREE.PerspectiveCamera, motion: boolean) {
    if (this.done) return;
    const p = this.group.position;
    if (!motion && this.phase !== 'crouched') {
      this.suspend();
      if (this.done) return;
    }
    const dx = camera.position.x - p.x, dz = camera.position.z - p.z;
    const distance = Math.hypot(dx, dz);
    if (distance > 11) {
      if (this.clip) this.suspend();
      return;
    }
    const screen = this.point.set(p.x, .82, p.z).project(camera);
    const inView = Math.abs(screen.x) < 1 && Math.abs(screen.y) < 1 && screen.z > -1 && screen.z < 1;
    if (!inView) {
      if (this.phase === 'watching' && (this.clip?.video.currentTime ?? 0) >= 5) this.phase = 'away';
      this.clip?.video.pause();
      this.nextPlay = 0;
      this.group.visible = false;
      return;
    }
    if (motion && this.phase === 'away' && distance <= 8) {
      this.phase = 'approach';
      this.direction.set(dx, dz).normalize();
    }
    const video = this.select(this.phase === 'approach' ? 'approach' : 'crouched');
    if (video.seeking) return;
    if (video.readyState < HTMLMediaElement.HAVE_CURRENT_DATA) {
      // 일부 모바일 브라우저는 preload를 생략해 play()를 불러야 첫 프레임을 푼다.
      this.play(video);
      this.group.visible = false;
      return;
    }
    this.group.visible = true;
    this.group.rotation.y = Math.atan2(dx, dz);
    if (motion && this.phase === 'crouched' && distance <= 8) {
      this.phase = 'watching';
      video.currentTime = 2.5;
    }
    if (this.phase === 'crouched') {
      video.pause();
      this.nextPlay = 0;
      if (video.currentTime > 0) video.currentTime = 0;
      return;
    }
    if (this.phase === 'away' || (this.phase === 'watching' && video.currentTime >= 6.5)) {
      video.pause();
      this.nextPlay = 0;
      return;
    }
    if (this.phase === 'approach') {
      if (!this.encountered) this.remember();
      const travel = .65 + Math.min(2.5, video.currentTime * .68);
      p.x = CORNER.x + travel * this.direction.x;
      p.z = CORNER.z + travel * this.direction.y;
      if (Math.hypot(camera.position.x - p.x, camera.position.z - p.z) < 2.6 || video.currentTime >= 4.25 || video.ended) {
        this.suspend();
        this.blink();
        return;
      }
      this.material.uniforms.opacity.value = 1 - THREE.MathUtils.smoothstep(video.currentTime, 4, 4.25);
    }
    this.play(video);
  }
}
