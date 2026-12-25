// 거리 한 장면: 렌더러·후처리(블룸), 재질, 짓기, 매 프레임 갱신(문·포스터 빛·흔들림), 화면 좌표 변환.
import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { clock, type Work } from '../catalog';
import { softwareRenderer } from '../player/stage-frames';
import { decodeImage } from './decode-image';
import { additive, Batch } from './kit';
import * as TX from './textures';
import { buildDistrict, type DistrictOut, type PosterIn, type Quad } from './district';
import { buildCabinet, finishCabinets } from './cabinet';
import { localTime, type StreetTime } from './local-time';
import { buildGacha } from './gacha-machine';
import { buildClocks } from './clocks';
import { streetLighting } from './daylight';
import { CABINETS } from './layout';
import { Mirror, wetGround, lightStreaks, type WetUniforms } from './wet';
import { withLightReach } from './light-reach';
import { buildRoom, type Room, type RoomCtx } from './rooms';
import { Lobby } from './lobby';
import { lampHaze } from './props';
import { Crowd } from './people';
import { loadCloseAssets, type CloseAssets } from './npc-close';
import { SPEECH_KEEP_DISTANCE, type SpeechPoint, type SpeechVisitor } from './speech';
import { SpeechVisibility } from './speech-visibility';
import { HillGhost } from './ghost';
import { recitalAfterglow } from './recital-afterglow';
import { memoryLamp } from './memory-lamp';
import { buildHalos, buildHills, buildMotes, buildNature, buildSky, ridgeTextures } from './nature';
import { hallPoster, posterGlow } from './hall-posters';
import { fontsReady, addressPlate, channelPlaque, shortsPoster, paintedLetters, banner, blade, chalkboard, chalkRow, exitSign, chipEdge, chipFace, concertBanner, directory, exhibitionBanner, ghostSign, hallSign, hazardStripe, jazzBlade, marquee, neonSign, noEntrySign, boothSign, filmBoard, lobbySign, showSheet, plaque, setList, standBoard, standCredit, transom, vinyl, wallLabel, watchedStub, jazzNeon, type Directory, type DirectoryGroup, type SignMap, type UV } from './labels';
import { HOLDEM } from '../games/holdem/meta';
import { perf, type PerfEnv } from './perf';
import { SCULPTURE, SIGN, SIGNS, VENUES, WALK, assignVenueWorks, directoryEntries, newest, onFacade, route, signFront, signNormal, spotName, standWorks, venueById, walkable, type Slot, type SpotId, type VenueId } from './layout';

export interface WorkSpec {
  work: Work;
  venue: VenueId;
  label: string;
}
export interface ScreenRect {
  x: number;
  y: number;
  w: number;
  h: number;
}

const yieldToBrowser = () => new Promise<void>(resolve => {
  if (!document.hidden) {
    setTimeout(resolve, 0);
    return;
  }
  // 숨은 탭에서는 매번 타이머가 초 단위로 밀릴 수 있다. 다음 작업에서 두 포트를 모두 닫는다.
  const { port1, port2 } = new MessageChannel();
  port1.onmessage = () => {
    port1.close();
    port2.close();
    resolve();
  };
  port2.postMessage(null);
});

// 거리 짓기가 오래 걸리는 기기에서도 입력과 막 그리기가 끼어들 수 있도록 한다.
// 우선순위가 높은 후속 작업을 계속 예약하면 재질 Worker의 응답이 뒤로 밀린다.
function buildCheckpoint(budget = 20) {
  let start = performance.now();
  return async (force = false) => {
    if (!force && performance.now() - start < budget) return;
    await yieldToBrowser();
    start = performance.now();
  };
}

/**
 * 블룸을 화소마다 한 표본으로 모은 장면에 더한다. three.js는 네 표본짜리 버퍼에 더하고 한 번 더 모으는데,
 * 화면 전체에 고르게 더하는 빛이라 모은 뒤에 더해도 값이 같다(네 표본에 같은 값을 더한 평균 = 평균에 더한 값).
 * 큰 부동소수점 버퍼를 다시 읽고 쓰고 모으는 일이 매 프레임 한 번씩 준다. 표본이 없는 낮음에서는 그대로다.
 */
class ResolvedBloomPass extends UnrealBloomPass {
  render(renderer: THREE.WebGLRenderer, writeBuffer: THREE.WebGLRenderTarget, readBuffer: THREE.WebGLRenderTarget, deltaTime: number, maskActive: boolean) {
    const samples = readBuffer.samples;
    // 장면을 그린 패스가 이미 한 표본으로 모아 두었다. 0이면 three가 그 모은 버퍼에 바로 그린다
    readBuffer.samples = 0;
    try {
      super.render(renderer, writeBuffer, readBuffer, deltaTime, maskActive);
    } finally {
      readBuffer.samples = samples;
    }
  }
}

/** 거리에서 쓰는 작품 표지: 원본 JPG 옆에 둔 같은 이름의 WebP(scripts/covers-webp.mjs가 만든다). 비디오 가게·공유 그림은 원본을 쓴다 */
export const streetCover = (cover: string) => cover.replace(/\.(jpe?g|png)$/i, '.webp');
/** 안내판의 화살표: 앞에서 오른쪽으로 잰 각(도). 곧장 앞·뒤는 좁게(±15°), 비스듬한 쪽은 넓게 */
function arrowFor(deg: number) {
  const a = Math.abs(deg),
    right = deg >= 0;
  return a < 15 ? '↑' : a < 67.5 ? (right ? '↗' : '↖') : a < 112.5 ? (right ? '→' : '←') : a < 165 ? (right ? '↘' : '↙') : '↓';
}

export class StreetWorld {
  renderer: THREE.WebGLRenderer;
  scene = new THREE.Scene();
  camera = new THREE.PerspectiveCamera(50, 1, 0.08, 1400);
  private composer!: EffectComposer;
  private bloom!: UnrealBloomPass;
  private time = { value: 0 };
  private lastSecond = -1;
  private streetExposure = 1.32;
  private daylight!: (time: StreetTime) => void;
  private roomMats!: Record<string, THREE.Material>;

  syncClock() {
    const second = Math.floor(Date.now() / 1000);
    if (second === this.lastSecond) return;
    this.lastSecond = second;
    const time = localTime(new Date(second * 1000));
    this.daylight(time);
    this.room?.setDaylight(time);
    this.lobby?.setDaylight(time);
    return time;
  }
  private district!: DistrictOut;
  private anchorCache?: ReturnType<StreetWorld['makeAnchors']>;
  private programsBeforeFrame = 0;
  cabinet!: ReturnType<typeof buildCabinet>[];
  gacha!: ReturnType<typeof buildGacha>;
  /** 안내판 글자판(SIGNS 순서). 줄의 자리(UV)는 모든 판이 같다 */
  private dirs: Directory[] = [];
  /** 안내판마다 판에 적힌 것(지금 여기, 건물 줄, 작은 지도): 휴대폰에서 크게 펼친 안내판이 같은 글을 쓴다 */
  private signInfo: { here: string; groups: DirectoryGroup[]; map: SignMap }[] = [];
  /** 버튼과 강조가 올라가는 안내판(가까이 마주 선 판, 없으면 -1) */
  private activeSign = -1;
  private specs: WorkSpec[] = [];
  private watched = new Set<string>();
  /** 본 작품이 하나 이상 생길 때만 만드는 포스터 모서리 반쪽 입장권 공유 자원 */
  private stub: { tex: THREE.CanvasTexture; geo: THREE.PlaneGeometry; mat: THREE.MeshBasicMaterial } | null = null;
  private posterGlow = new Map<string, { cur: number; hover: number; sel: number }>();
  private doorState = new Map<VenueId, { cur: number; open: number; hover: number; glow: number }>();
  private signTarget: UV | null = null;
  private cursor!: THREE.Mesh<THREE.RingGeometry, THREE.MeshBasicMaterial>;
  private cursorOn = 0;
  private cursorWant = 0;
  private points: THREE.ShaderMaterial[] = [];
  private motion = true;
  /** 카메라와 시계가 멈춰 있어도 다음에 거리를 다시 그려야 하는 변경. 방과 로비는 따로 관리한다. */
  needsRender = true;
  contextLost = false;
  private afterglow: ReturnType<typeof memoryLamp> = null;
  private mirror: Mirror | null = null;
  /** 거울에는 그리지 않는 것: 바닥 자신, 바닥에 붙은 빛 무늬·그림자 판, 먼 땅과 숲 */
  private mirrorHide: THREE.Object3D[] = [];
  // 감상실: 처음 들어갈 때 짓고 다시 쓴다(갤러리는 걸린 작품마다 다시)
  private mats!: Record<string, THREE.Material>;
  private barNeon: THREE.Texture | null = null;
  private renderPass!: RenderPass;
  private rooms = new Map<string, Room>();
  private exitTex: THREE.Texture | null = null;
  private coverOf = new Map<string, THREE.Texture>();
  private preparedTextures = new WeakSet<THREE.Texture>();
  private lateCovers: THREE.Texture[] = [];
  /** 작품 표지(거리용 WebP): 텍스처는 곧바로, 그림은 받는 대로. ready는 모두 받았거나 실패했을 때 */
  private covers: { loaded: Map<string, Promise<HTMLImageElement | null>>; ready: Promise<void> } = {
    loaded: new Map(),
    ready: Promise.resolve(),
  };
  private peopleReady: Promise<void> = Promise.resolve();
  /** 표지와 가까운 사람을 기다리는 것은 기준 화면과 계측 표뿐이다. */
  get imagesReady() {
    return Promise.all([this.covers.ready, this.peopleReady]);
  }
  private coverImage(slug: string) {
    const img = this.coverOf.get(slug)?.image as HTMLImageElement | undefined;
    return img && img.complete && img.naturalWidth ? img : null;
  }
  /** 첫 업로드를 놓친 표지·입간판만 한 장씩 준비한다. 돌아보는 순간 여러 장을 동시에 올리지 않게 한다. */
  private updateCover(t: THREE.Texture) {
    t.needsUpdate = true;
    if (!this.preparedTextures.has(t)) return;
    this.lateCovers.push(t);
    if (this.lateCovers.length === 1) this.queueCover();
  }
  private queueCover() {
    const upload = () => {
      const texture = this.lateCovers.shift()!;
      if (!this.contextLost) this.renderer.initTexture(texture);
      if (this.lateCovers.length) this.queueCover();
    };
    if (typeof requestIdleCallback === 'function') requestIdleCallback(upload, { timeout: 500 });
    else setTimeout(upload, 32);
  }
  /** 표지 텍스처를 곧바로 만들고 그림은 나란히 받는다. 그림이 오기 전 포스터는 어둡게 보인다 */
  private loadCovers(specs: WorkSpec[], first: string | null) {
    perf.start('covers');
    const loader = new THREE.ImageLoader();
    const loaded = new Map<string, Promise<HTMLImageElement | null>>();
    // 작품 주소로 들어오면 그 포스터부터 요청한다. 명판·벽 배치는 원래 작품 순서를 유지한다.
    const selected = specs.find(s => s.work.slug === first);
    const order = selected ? [selected, ...specs.filter(s => s !== selected)] : specs;
    for (const s of order) {
      const t = new THREE.Texture();
      t.colorSpace = THREE.SRGBColorSpace;
      t.anisotropy = 8;
      const ready = loader.loadAsync(streetCover(s.work.cover)).then(async img => {
        await decodeImage(img);
        if (!img.naturalWidth) return null;
        t.image = img;
        this.updateCover(t);
        this.needsRender = true;
        if (this.room) this.room.needsRender = true; // 감상실에 걸린 표지도 늦게 도착할 수 있다
        return img;
      }, () => null);
      loaded.set(s.work.slug, ready);
      this.coverOf.set(s.work.slug, t);
    }
    const ready = Promise.all(loaded.values()).then(() => perf.end('covers'));
    return { loaded, ready };
  }
  /** 지금 들어가 있는 감상실(또는 그 곁방) */
  room: Room | null = null;
  /** 지금 지나는 로비(감상실이 위층인 건물). 걷는 동안에만 있다 */
  lobby: Lobby | null = null;
  private lobbyBuilt: Lobby | null = null;
  /** 작품 화면을 놓을 방: 로비를 걷는 동안에는 곧 들어갈 감상실 */
  private seatRoom: Room | null = null;
  /** 높음: MSAA·원래 크기 재질·젖은 포장 반사·가로등 그림자. 낮음(휴대폰·소프트웨어 GPU): 빛 무늬로 대신한다 */
  readonly high: boolean;
  private dpr: number;
  private readonly requestedDpr: number;
  readonly autoSoftware: boolean;
  private qualityOption: 'auto' | 'high' | 'low';
  /** 거리의 사람들(?npc=0이면 없다) */
  private crowd: Crowd | null = null;
  private peopleOn: boolean;
  ghost: HillGhost | null = null;
  private busted: ReturnType<Crowd['bustedPlayer']> | null = null;
  private speechVisibility: SpeechVisibility | null;
  private speakerHead = new THREE.Vector3();

  constructor(canvas: HTMLCanvasElement, opts: { dpr: number; quality: 'auto' | 'high' | 'low'; small: boolean; people?: boolean; speech?: boolean }) {
    this.dpr = this.requestedDpr = opts.dpr;
    this.qualityOption = opts.quality;
    this.peopleOn = opts.people !== false;
    this.speechVisibility = opts.speech ? new SpeechVisibility() : null;
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance' });
    canvas.addEventListener('webglcontextlost', () => {
      this.contextLost = true;
      this.frameFence = null; // 복원된 컨텍스트에서는 예전 동기화 객체를 쓸 수 없다.
    });
    canvas.addEventListener('webglcontextrestored', () => {
      this.contextLost = false;
      this.needsRender = true;
      this.renderer.shadowMap.needsUpdate = true;
      if (this.room) this.room.needsRender = true;
      if (this.lobby) this.lobby.needsRender = true;
    });
    // GPU 없는 환경(헤드리스 SwiftShader, llvmpipe)은 낮음으로
    const gl = this.renderer.getContext();
    const software = softwareRenderer(gl);
    this.autoSoftware = software && opts.quality === 'auto';
    this.high = opts.quality === 'high' || (opts.quality === 'auto' && !opts.small && !software);
    this.renderer.setPixelRatio(opts.dpr);
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.32;
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.scene.fog = new THREE.FogExp2('#374474', 0.0083);
    // 레이어 1: 거리 카메라만 보는 작은 것(사람의 손·밑창·옷깃 등). 바닥 반사(거울 카메라)는 레이어 0만 그린다
    this.camera.layers.enable(1);
  }

  /** 재질을 그리고, 거리를 짓는다. progress(0..1) */
  async build(specs: WorkSpec[], progress: (p: number) => void, watched?: ReadonlySet<string>, first: string | null = null) {
    this.specs = specs;
    this.watched = new Set(watched ?? []);
    // 글자를 그리기 전까지만 준비되면 된다. 재질 계산·환경맵 생성과 나란히 받는다.
    const fonts = fontsReady();
    // 재질 계산(Worker)과 거리 짓기(메인 스레드)가 나란히 가므로 진행률은 두 몫을 더한다
    const share = { bake: 0, build: 0 };
    const report = (part: keyof typeof share, done: number) => {
      share[part] = done;
      progress((share.bake + share.build) / 2);
    };
    const S = this.high ? 1 : 0.5;
    const big = (n: number) => n * Math.max(S, 0.75);
    const jobs: [TX.GenName, number][] = [
      ['pavers', 1024 * S],
      ['ring', 1024 * S],
      ['brick', big(512)],
      ['concrete', big(512)],
      ['corten', big(384)],
      ['stone', big(512)],
      ['wood', big(512)],
      ['bark', 256],
    ];
    // 재질 8장은 Worker들에서 나란히 그린다(#98). 각 장의 계측은 맡긴 때부터 받은 때까지라 서로 겹친다
    perf.start('textures');
    const baking = TX.bakeTextures(jobs, {
      start: (name) => perf.start(`tex:${name}`),
      done: (name, finished, pbr) => {
        perf.end(`tex:${name}`);
        // 받는 대로 GPU로 넘긴다. 거리를 짓는 동안 GPU 쪽에서 밉맵까지 만들어 둔다
        for (const t of Object.values(pbr)) this.renderer.initTexture(t);
        report('bake', finished / jobs.length);
      },
    }).finally(() => perf.end('textures'));
    // 아래에서 거리를 다 짓고 나서 기다린다. 그 전에 실패해도 '처리하지 않은 거절'로 새지 않게 한다
    baking.catch(() => {});
    // 브라우저의 같은 출처 연결이 표지 요청으로 차기 전에 재질 Worker부터 시작한다.
    // 표지가 늦더라도 바닥과 벽을 만들 수 있어야 한다.
    await yieldToBrowser();
    const checkpoint = buildCheckpoint();
    // 늦게 온 표지는 이미 그려 둔 입간판과 배너에도 반영한다(#99).
    this.covers = this.loadCovers(specs, first);
    perf.start('npc-glb');
    // 느린 연결에서는 기본 인물로 먼저 연다. 뒤늦게 온 근접 모델도 같은 사람의 자리에 세운다.
    let close: CloseAssets | null = null;
    if (this.peopleOn) {
      this.peopleReady = loadCloseAssets().finally(() => perf.end('npc-glb')).then(async assets => {
        if (!assets) return;
        if (!this.crowd) {
          close = assets;
          return;
        }
        await this.crowd.setCloseAssets(assets, group => this.preparePeople(group));
        this.needsRender = true;
      }).catch(error => console.warn('근접 인물 대신 기본 인물을 표시합니다.', error));
    } else perf.end('npc-glb');
    // 비등방 필터의 한계를 GPU 할 일이 쌓이기 전에 물어 둔다(three가 기억한다). 셰이더 컴파일 뒤에 물으면 그만큼 멈춘다
    this.renderer.capabilities.getMaxAnisotropy();
    // 반사(청동·유리·젖은 듯한 돌): 남빛 하늘과 따뜻한 창들이 비치는 작은 환경
    perf.start('pmrem');
    const pmrem = new THREE.PMREMGenerator(this.renderer);
    const env = new THREE.Scene();
    env.add(new THREE.Mesh(new THREE.SphereGeometry(50, 24, 12), new THREE.MeshBasicMaterial({ color: '#0c1430', side: THREE.BackSide })));
    const warmM = new THREE.MeshBasicMaterial({ color: new THREE.Color('#ffb870').multiplyScalar(2.2) });
    for (let i = 0; i < 9; i++) {
      const a = (i / 9) * Math.PI * 2;
      const m = new THREE.Mesh(new THREE.BoxGeometry(6, 3 + (i % 3), 0.5), warmM);
      m.position.set(Math.cos(a) * 30, 2 + (i % 2) * 3, Math.sin(a) * 30);
      m.lookAt(0, 2, 0);
      env.add(m);
    }
    const floor = new THREE.Mesh(new THREE.PlaneGeometry(100, 100), new THREE.MeshBasicMaterial({ color: '#3a2c22' }));
    floor.rotation.x = -Math.PI / 2;
    floor.position.y = -1;
    env.add(floor);
    // 큰 밝기 덩어리뿐인 반사 환경은 낮음에서 각 면의 한 변을 절반으로 줄인다.
    this.scene.environment = pmrem.fromScene(env, 0.03, 0.1, 100, { size: this.high ? 256 : 128 }).texture;
    this.scene.environmentIntensity = 0.55;
    pmrem.dispose();
    perf.end('pmrem');
    await checkpoint();

    // 재질 8장을 기다리지 않는다: 재질과 거리를 먼저 짓고, 그림은 다 그려지면 끼운다(첫 컴파일보다 앞선다)
    perf.start('materials');
    const painted = new Map<TX.GenName, THREE.MeshStandardMaterial>();
    const std = (name: TX.GenName, o: THREE.MeshStandardMaterialParameters = {}) => {
      const mat = new THREE.MeshStandardMaterial({ roughness: 1, ...o });
      painted.set(name, mat);
      return mat;
    };
    const basic = (map: THREE.Texture, k = 1) => new THREE.MeshBasicMaterial({ map, color: new THREE.Color(k, k, k) });
    const shade = (map: THREE.Texture, color: string, opacity: number) =>
      new THREE.MeshBasicMaterial({ map, color, opacity, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -4, toneMapped: false, fog: true });
    const lampCol = (k: number) => new THREE.MeshBasicMaterial({ color: new THREE.Color('#ffcf8c').multiplyScalar(k) });
    const lobbyTex = TX.imageTex(TX.drawLobby, 1024, 768);
    const sideTex = TX.imageTex((g, w, h) => {
      const gr = g.createLinearGradient(0, 0, 0, h);
      gr.addColorStop(0, '#e8b27a');
      gr.addColorStop(0.5, '#8a5634');
      gr.addColorStop(1, '#4a2e1c');
      g.fillStyle = gr;
      g.fillRect(0, 0, w, h);
      // 세로 나무 루버와 틈
      for (let x = 0; x < w; x += 16) {
        g.fillStyle = 'rgba(20,10,6,0.55)';
        g.fillRect(x, 0, 3, h);
        g.fillStyle = 'rgba(255,220,170,0.08)';
        g.fillRect(x + 4, 0, 2, h);
      }
    }, 256, 256);
    const office = TX.imageTex(TX.drawUpper('office'), 512, 512);
    const booth = TX.imageTex(TX.drawUpper('booth'), 512, 512);
    const mats: Record<string, THREE.Material> = (this.mats = {
      pavers: std('pavers', { normalScale: new THREE.Vector2(0.9, 0.9), envMapIntensity: 0.5, color: new THREE.Color(1.18, 1.08, 0.96) }),
      ring: std('ring', { normalScale: new THREE.Vector2(0.9, 0.9), envMapIntensity: 0.5, color: new THREE.Color(1.18, 1.08, 0.96) }),
      brick: std('brick', { normalScale: new THREE.Vector2(1.2, 1.2) }),
      concrete: std('concrete', { normalScale: new THREE.Vector2(0.6, 0.6), color: new THREE.Color(1.15, 1.13, 1.1) }),
      corten: std('corten', { metalness: 0.25, normalScale: new THREE.Vector2(0.8, 0.8), envMapIntensity: 0.5 }),
      stone: std('stone', { normalScale: new THREE.Vector2(1.3, 1.3) }),
      wood: std('wood'),
      bark: std('bark', { vertexColors: true, color: '#a89a8a' }),
      soil: new THREE.MeshStandardMaterial({ color: '#16120e', roughness: 1 }),
      steel: new THREE.MeshStandardMaterial({ color: '#17171a', metalness: 0.7, roughness: 0.42 }),
      bronze: new THREE.MeshStandardMaterial({ color: '#a8743e', metalness: 1, roughness: 0.32, envMapIntensity: 1.3 }),
      glass: new THREE.MeshStandardMaterial({ color: '#9fb2c0', metalness: 0.3, roughness: 0.04, transparent: true, opacity: 0.14, envMapIntensity: 2.2, depthWrite: false, side: THREE.DoubleSide }),
      lamp: lampCol(1.5),
      lampHot: lampCol(3.0),
      inlay: new THREE.MeshBasicMaterial({ color: '#ca8348' }),
      lobbyBack: basic(lobbyTex, 0.95),
      lobbySide: basic(sideTex, 0.85),
      lobbyFloor: new THREE.MeshStandardMaterial({ color: '#4a3628', roughness: 0.22, envMapIntensity: 1.2 }),
      ceiling: new THREE.MeshBasicMaterial({ color: '#2a1d14' }),
      shelves: basic(TX.imageTex((g, w, h) => TX.drawShelves(g, w, h, 3), 512, 512), 0.85),
      gallery: basic(TX.imageTex((g, w, h) => TX.drawGalleryWall(g, w, h, 7), 1024, 512), 0.62),
      plaster: new THREE.MeshStandardMaterial({ color: '#e7e0d4', roughness: 0.92 }),
      felt: new THREE.MeshStandardMaterial({ color: '#1d6b58', roughness: 0.95 }),
      // 접지 그림자·빗물 자국·녹물: 검은(또는 녹빛) 판을 알파로만 얹는다
      aoLine: shade(TX.aoLine(), '#000000', 0.62),
      aoBlob: shade(TX.aoBlob(), '#000000', 0.55),
      streak: shade(TX.streaks(), '#000000', 0.42),
      stain: shade(TX.aoLine(), '#4a2510', 0.5),
      haze: lampHaze(TX.haze()),
      iron: new THREE.MeshStandardMaterial({ map: TX.manhole(), metalness: 0.55, roughness: 0.42, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1 }),
      grate: new THREE.MeshStandardMaterial({ map: TX.grate(), metalness: 0.5, roughness: 0.5, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1 }),
      rubber: new THREE.MeshStandardMaterial({ color: '#141414', roughness: 0.8 }),
      paintA: new THREE.MeshStandardMaterial({ color: '#2f6f6a', metalness: 0.4, roughness: 0.35 }),
      paintB: new THREE.MeshStandardMaterial({ color: '#c9b48a', metalness: 0.3, roughness: 0.4 }),
      cardroom: basic(TX.imageTex(TX.drawCardRoom, 1024, 384), 0.9),
      jazzroom: basic(TX.imageTex(TX.drawJazzRoom, 2048, 626), 0.95),
      // 위층 방 안쪽 벽(극장 영사·필름 보관실과 사무실, 52번가 카드룸 서재와 주인의 방)
      upperBooth: basic(booth, 0.8),
      upperOffice: basic(office, 0.85),
      loft: basic(office, 0.45),
      nightWindow: basic(booth, 0.11),
      upperLibrary: basic(TX.imageTex(TX.drawUpper('library'), 512, 512), 0.85),
      upperDen: basic(TX.imageTex(TX.drawUpper('den'), 512, 512), 0.85),
      pool: additive(TX.pool()),
      wash: additive(TX.wash()),
      down: additive(TX.downWash()),
    });
    this.roomMats = { ...mats };
    for (const name of ['lamp', 'lampHot', 'pool', 'haze', 'wash', 'down']) this.roomMats[name] = mats[name].clone();
    await checkpoint();
    // 젖은 포장: 같은 물웅덩이 지도와 거울을 포장·조각 둘레 동심원 포장이 나눠 쓴다
    const wet: WetUniforms = { tWet: { value: TX.puddles(this.high ? 512 : 256) }, tMirror: { value: null }, uMirrorM: { value: new THREE.Matrix4() }, uMirror: { value: 0 } };
    wetGround(mats.pavers as THREE.MeshStandardMaterial, wet);
    wetGround(mats.ring as THREE.MeshStandardMaterial, wet);
    if (this.high) {
      this.mirror = new Mirror();
      wet.tMirror.value = this.mirror.rt.texture;
      wet.uMirrorM.value = this.mirror.matrix;
      wet.uMirror.value = 1;
    }
    // 반복 텍스처(포장·벽돌 등)는 UV가 미터 단위라 그대로 반복한다
    perf.end('materials');
    report('build', 0.2);
    await checkpoint();

    const ridges = ridgeTextures();
    // 글자판
    await fonts;
    perf.start('signs');
    const byVenue = (id: VenueId) => specs.filter((s) => s.venue === id);
    const doorOf = (id: VenueId) => {
      const v = VENUES.find((x) => x.id === id)!;
      return onFacade(v, v.door.u, 0);
    };
    const hallV = VENUES.find((v) => v.id === 'hall')!,
      cinV = VENUES.find((v) => v.id === 'cinema')!,
      galV = VENUES.find((v) => v.id === 'gallery')!,
      cafeV = VENUES.find((v) => v.id === 'cafe')!,
      barV = VENUES.find((v) => v.id === 'bar')!;
    // 52번가 카드룸은 작품 대신 게임 한 줄. 5곡 이상인 건물은 최신 3곡 + '외 n곡' 한 줄로 접는다
    const linesOf = (v: (typeof VENUES)[number]) =>
      v.game
        ? [{ slug: HOLDEM.slug, label: `${HOLDEM.title} · ${HOLDEM.line}` }]
        : directoryEntries(
            v,
            byVenue(v.id).map((s) => ({ slug: s.work.slug, featuredOrder: s.work.featuredOrder, label: s.label })),
          ).map((entry) => ({
            slug: entry.key,
            label: entry.work ? entry.work.label : `외 ${entry.more}곡`,
          }));
    // 문 앞의 걸을 수 있는 자리(거리를 잴 끝)
    const doorFront = (v: (typeof VENUES)[number]) => {
      let d = 1.2,
        p = onFacade(v, v.door.u, d);
      while (!walkable(p.x, p.z) && d < v.stand) p = onFacade(v, v.door.u, (d += 0.2));
      return p;
    };
    const blocks = VENUES.map((v) => ({ v, pts: [onFacade(v, -v.width / 2, 0), onFacade(v, v.width / 2, 0), onFacade(v, v.width / 2, -7), onFacade(v, -v.width / 2, -7)] }));
    // 판마다: 그 자리에서 본 방향(문 쪽)과 걸어가는 거리, 지금 여기, 작은 지도. 줄의 짜임은 모두 같다
    this.dirs = SIGNS.map((sg, i) => {
      const n = signNormal(sg);
      const a0 = sg.ahead ?? { x: -n.x, z: -n.z };
      const al = Math.hypot(a0.x, a0.z);
      const f = { x: a0.x / al, z: a0.z / al },
        r = { x: -f.z, z: f.x };
      const me = signFront(sg);
      const groups = VENUES.map((v) => {
        const door = doorOf(v.id);
        const dx = door.x - me.x,
          dz = door.z - me.z;
        const deg = (Math.atan2(dx * r.x + dz * r.z, dx * f.x + dz * f.z) * 180) / Math.PI;
        const to = doorFront(v);
        let len = 0,
          at = me;
        for (const p of route(me.x, me.z, to.x, to.z)) {
          len += Math.hypot(p.x - at.x, p.z - at.z);
          at = p;
        }
        return { venue: v, arrow: arrowFor(deg), dist: Math.max(1, Math.round(len)), here: sg.venue === v.id, works: linesOf(v) };
      });
      const map: SignMap = {
        me,
        ahead: f,
        blocks: blocks.map((b) => ({ pts: b.pts, name: b.v.number, here: sg.venue === b.v.id })),
        walk: WALK,
        sculpture: { x: SCULPTURE.x, z: SCULPTURE.z, r: SCULPTURE.plinth },
        signs: SIGNS.filter((o) => o !== sg).map((o) => ({ x: o.x, z: o.z })),
      };
      this.signInfo[i] = { here: sg.here, groups, map };
      return directory(groups, SIGN.w / SIGN.h, { here: sg.here, res: this.high ? (i === 0 ? 1024 : 768) : i === 0 ? 768 : 512, map, watched: this.watched });
    });
    perf.end('signs');
    await checkpoint();
    report('build', 0.4);
    perf.start('district');
    const slotBySlug = new Map<string, Slot>();
    const wallByVenue = new Map<VenueId, WorkSpec[]>();
    let barChalk: WorkSpec[] = [];
    for (const v of VENUES) {
      const { wall, chalk } = assignVenueWorks(
        v,
        byVenue(v.id).map((s) => ({ ...s, slug: s.work.slug, featuredOrder: s.work.featuredOrder })),
      );
      wallByVenue.set(v.id, wall);
      wall.forEach((s, i) => {
        if (v.posters[i]) slotBySlug.set(s.slug, v.posters[i]);
      });
      if (v.id === 'bar') barChalk = chalk;
    }
    /** 표지를 그려 넣은 판: 지금 있는 표지로 그리고, 표지가 늦게 오면 같은 크기로 다시 그려 바꿔 끼운다 */
    const withCover = (slug: string, draw: (img: HTMLImageElement | null) => THREE.CanvasTexture) => {
      const t = draw(this.coverImage(slug));
      if (!this.coverImage(slug))
        this.covers.loaded.get(slug)?.then((img) => {
          if (!img) return;
          const next = draw(img);
          t.image = next.image;
          Object.assign(t.userData, next.userData); // 밝기(glow)는 새 그림에서 다시 잰다.
          this.updateCover(t);
          next.dispose();
        });
      return t;
    };
    // 표지를 그려 넣는 판은 표지가 와 있으면 한 번만 그린다. 재질이 아직 그려지는 중이면 그동안은 기다려도 늦어지지 않는다
    await Promise.race([this.covers.ready, baking]);
    const list: PosterIn[] = [];
    let hallPosters = 0;
    for (const s of specs) {
      const slot = slotBySlug.get(s.work.slug);
      if (!slot) continue; // 칠판에만 적는 곡은 벽 명판을 그리지 않는다
      const v = VENUES.find((x) => x.id === s.venue)!;
      const lab = wallLabel(s.work, v, v.label.w / v.label.h);
      // 88번가 피아노홀 벽 포스터는 같은 무대의 표지들이 서로 구별되게 곡마다 다른 포스터로 새로 그린다(#109)
      const cover = s.venue === 'hall' ? withCover(s.work.slug, (img) => hallPoster(img, s.work)) : this.coverOf.get(s.work.slug)!;
      list.push({ slug: s.work.slug, venue: s.venue, slot, cover, label: lab.texture, link: lab.link });
      // 캔버스의 실제 그리기 비용은 타이머에 잡히지 않는다. 사진이 들어간 판은 세 장씩 넘긴다.
      if (s.venue === 'hall') hallPosters++;
      await checkpoint(hallPosters === 3);
      if (hallPosters === 3) hallPosters = 0;
    }
    const transoms = new Map<VenueId, THREE.Texture>();
    for (const v of VENUES) {
      const first = (wallByVenue.get(v.id) ?? [])[0]?.work ?? byVenue(v.id)[0]?.work;
      transoms.set(v.id, transom(v, v.game ? HOLDEM.title : (first?.title ?? ''), this.transomAspect(v.id)));
    }
    const films = byVenue('cinema').map((s) => s.work.title);
    // 따로 내건 것: 88번가 피아노홀·12번가 재즈바 입간판(골라 둔 곡, 머리띠에 제목·아래 띠에 부제를 붙여 새로 그린다), 극장 차양 위 큰 포스터(표지 그대로)
    const latest = (id: VenueId, n = 2) => newest(byVenue(id).map((s) => ({ ...s, featuredOrder: s.work.featuredOrder })), n);
    const stands = (id: 'hall' | 'bar', kind: string) =>
      standWorks(id, byVenue(id).map((s) => s.work)).map((w, i) => ({
        key: `${kind}:${i}`,
        slug: w.slug,
        venue: id as VenueId,
        map: withCover(w.slug, (img) => standBoard(img, w.title, standCredit(w))),
      }));
    await checkpoint();
    const features = [
      ...stands('hall', 'stand'),
      ...stands('bar', 'bar-stand'),
      ...latest('cinema').map((s, i) => ({ key: `bill:${i}`, slug: s.work.slug, venue: 'cinema' as VenueId, map: this.coverOf.get(s.work.slug)! })),
    ];
    await checkpoint(true);

    // 짓기
    const batch = new Batch(mats);
    this.district = await buildDistrict(
      batch,
      this.scene,
      {
        signs: this.dirs.map((d) => d.texture),
        transoms,
        channel: channelPlaque(),
        shorts: shortsPoster(),
        chimney: paintedLetters([...'아트스트리트']),
        cinemaNumber: paintedLetters([cinV.number]),
        hallName: hallSign(hallV.name, hallV.en, 13.6 / 2.6),
        marquee: marquee(`${cinV.en} · ${cinV.name} · 오늘 상영 ${films.length}편`, films, 4.2 / 0.5),
        blade: blade(cinV.sign, `No.${cinV.number}`),
        plaque: plaque(galV.en, `${galV.name} · ${galV.kind}`),
        neon: neonSign(cafeV.en, 4.8 / 1.0),
        ghost: ghostSign(cafeV.name, "HOLD'EM · CARDS · COFFEE", 4.4 / 1.4),
        barNeon: (this.barNeon = jazzNeon(barV.en, barV.name, 4.6 / 1.15)),
        barBlade: jazzBlade('JAZZ', 'LIVE'),
        // 재즈바 벽에 남겨 둔 옛 음반점 간판
        barGhost: ghostSign('12번가 음반점', '12TH ST. RECORDS', 4.4 / 0.78),
        features,
        props: {
          banners: [banner('아트스트리트', '가을 밤 프로그램', '#7a2a2a'), banner(hallV.name, '오늘의 공연', '#33395f', true), banner(galV.name, '이별하는 돌', '#2f4f45')],
          chalk: chalkboard(cafeV.en),
          setList: setList(barV.en, barChalk.length ? barChalk.map((s) => s.work.title) : byVenue('bar').map((s) => s.work.title), barChalk.length > 0),
          chalkRows: barChalk.map((s, i) => ({ slug: s.work.slug, uv: chalkRow(i) })),
          chipFace: chipFace(cafeV.en),
          chipEdge: chipEdge(),
          plates: new Map(VENUES.map((v) => [v.id, addressPlate('아트스트리트', v.number)])),
          // 88번가 피아노홀 공연 깃발: 거기 오른 작품을 두 깃발에 나눠 적는다
          concert: [0, 1].map((k) =>
            concertBanner(
              hallV,
              byVenue('hall')
                .filter((_, i) => i % 2 === k)
                .map((s) => s.label),
              k ? '#1f2b4c' : '#5a1d22',
            ),
          ),
          // 갤러리 기획전: 가장 최근에 건 작품의 그림
          exhibition: (() => {
            const g = byVenue('gallery').sort((a, b) => b.work.featuredOrder - a.work.featuredOrder)[0];
            const banner = (img: HTMLImageElement | null) =>
              exhibitionBanner(img, galV.en, g?.work.title ?? galV.name, `${galV.name} 기획전 · ${byVenue('gallery').length}편`, 'NOW ON VIEW · 화–일 11:00–20:00');
            return g ? withCover(g.work.slug, banner) : banner(null);
          })(),
          vinyl: vinyl([
            [galV.name, 64, 'serif'],
            [galV.en, 34, 'caps'],
            ['화–일 11:00–20:00 · 월요일 휴관', 34, 'sans'],
          ]),
          hazard: hazardStripe(),
          noEntry: noEntrySign(),
        },
      },
      list,
      this.high,
      checkpoint,
    );
    const streaks = lightStreaks(this.district.highlights, wet.tWet.value, this.high);
    this.scene.add(streaks);
    this.syncWatchedMarks();
    await checkpoint();
    this.cabinet = CABINETS.map((c) => buildCabinet(batch, this.scene, c));
    finishCabinets(this.scene);
    await checkpoint();
    const clocks = buildClocks(batch, this.scene, mats);
    this.gacha = buildGacha(batch, this.scene, mats);
    // 가로등의 그림자 지도는 한 번만 만들고 해의 그림자만 시각에 맞춰 갱신한다.
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.shadowMap.autoUpdate = false;
    for (const spot of this.district.shadowLights) {
      spot.shadow.autoUpdate = false;
      spot.shadow.needsUpdate = true;
    }
    report('build', 0.65);
    await checkpoint();
    const day = { value: 0 }, lamps = { value: 1 };
    buildNature(batch, this.scene, this.district.plantLights, this.time, day, this.high ? 1 : 0.6);
    await checkpoint();
    // 언덕 길 첫 볼라드의 발광면과 바닥 빛을 함께 끌 수 있게 따로 묶는다.
    Object.assign(mats, { hillLampHot: mats.lampHot, hillPool: mats.pool });
    const visibility = this.speechVisibility;
    // 합쳐 그리는 거리 물체의 작은 원본 기하를 보존한다. 기존 그리기 배치는 그대로 쓴다.
    if (visibility) this.scene.traverse((o) => {
      if (o instanceof THREE.Mesh && !(o instanceof THREE.InstancedMesh)) visibility.add(o);
    });
    const built = batch.build(this.scene, visibility ? (g, mat) => {
      if (!g.boundingBox) g.computeBoundingBox();
      if (g.boundingBox!.max.y >= 0.6 && g.boundingBox!.min.y <= 2.2) visibility.add(new THREE.Mesh(g, mat));
    } : undefined);
    buildHills(this.scene, this.high ? 1 : 0.55, ridges);
    perf.end('district');
    const flat = new Set(['pavers', 'ring', 'pool', 'hillPool', 'aoLine', 'aoBlob', 'stain', 'iron', 'grate', 'haze']);
    perf.start('shadow');
    {
      // 그림자를 받는 것과 드리우는 것: 빛 무늬·그림자 판·유리·하늘은 빼고
      const noCast = new Set([...flat, 'wash', 'down', 'streak', 'glass', 'lamp', 'lampHot', 'hillLampHot']);
      this.scene.traverse((o) => {
        const m = o as THREE.Mesh;
        if (!m.isMesh || o.name === 'terrain' || o.name === 'crowns' || o.name === 'capsules') return;
        const mat = m.material as THREE.Material;
        if (mat instanceof THREE.ShaderMaterial) return;
        m.receiveShadow = mat instanceof THREE.MeshStandardMaterial;
        m.castShadow = !noCast.has(o.name) && !mat.transparent;
      });
      this.renderer.shadowMap.needsUpdate = true;
    }
    perf.end('shadow');
    await checkpoint();
    this.mirrorHide = [...built.filter((m) => flat.has(m.name)), ...['terrain', 'crowns'].map((n) => this.scene.getObjectByName(n)!).filter(Boolean)];
    // 사람들: 그림자 지도(한 번 그린다)를 짓고 나서 넣는다. 그림자는 받기만 하고 드리우지 않는다
    perf.start('npc-build');
    if (this.peopleOn) {
      this.crowd = new Crowd({ high: this.high, blob: mats.aoBlob, close });
      this.scene.add(this.crowd.group);
      this.mirrorHide.push(this.crowd.blob);
      this.busted = this.crowd.bustedPlayer();
      this.scene.add(this.busted.group);
    }
    perf.end('npc-build');
    await checkpoint();
    perf.start('postfx');
    const sky = buildSky(this.scene, wet.tWet.value, day);
    this.points.push(sky.stars, buildHalos(this.scene, this.district.highlights, lamps));
    this.points.push(buildMotes(this.scene, this.time));
    report('build', 0.85);
    await checkpoint();

    const lighting = streetLighting(this.scene, this.renderer, this.high, mats, sky.sky, streaks.material, lamps, day);
    this.daylight = time => {
      this.streetExposure = lighting(time);
      clocks(time);
    };
    for (const s of specs) this.posterGlow.set(s.work.slug, { cur: 0, hover: 0, sel: 0 });
    for (const v of VENUES) this.doorState.set(v.id, { cur: 0, open: 0, hover: 0, glow: 0 });
    // 바닥 커서: 누르면 걸어갈 자리
    this.cursor = new THREE.Mesh(
      new THREE.RingGeometry(0.2, 0.28, 48).rotateX(-Math.PI / 2),
      new THREE.MeshBasicMaterial({ color: '#ffd9a0', transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false }),
    );
    this.scene.add(this.cursor);
    this.mirrorHide.push(this.cursor);

    // 후처리: 장면 → 블룸 → 톤 매핑
    // 깊이는 장면을 그릴 때만 쓰고 뒤에서 읽지 않으므로 한 표본으로 모으지 않는다
    const rt = new THREE.WebGLRenderTarget(2, 2, { type: THREE.HalfFloatType, samples: this.high ? 4 : 0, resolveDepthBuffer: false });
    this.composer = new EffectComposer(this.renderer, rt);
    this.renderPass = new RenderPass(this.scene, this.camera);
    this.composer.addPass(this.renderPass);
    this.bloom = new ResolvedBloomPass(new THREE.Vector2(256, 256), 0.44, 0.55, 0.93);
    // 세로·가로 번짐의 가장자리 가중치를 0에 가깝게 한다. 작은 줄전구도 네모난 테두리가 생기지 않는다.
    for (const pass of this.bloom.separableBlurMaterials) {
      const weights = pass.uniforms.gaussianCoefficients.value as number[];
      const sigma = weights.length * 0.33;
      for (let i = 0; i < weights.length; i++) weights[i] = Math.exp(-0.5 * (i / sigma) ** 2);
    }
    this.composer.addPass(this.bloom);
    this.composer.addPass(new OutputPass());
    perf.end('postfx');
    report('build', 1);

    // 다 그려진 재질 8장을 끼운다
    const pbr = await baking;
    for (const [name, mat] of painted) Object.assign(mat, pbr[name]);
    streaks.material.uniforms.tStone.value = pbr.pavers.normalMap;
  }

  /** 거리 전체를 이미 컴파일했다면 추가되는 모델만 같은 조명과 출력 조건에서 준비한다. */
  private async preparePeople(group: THREE.Group) {
    if (!this.composer || this.contextLost) return;
    const r = this.renderer;
    const prev = r.getRenderTarget();
    let compiled: Promise<unknown>;
    try {
      r.setRenderTarget(this.composer.readBuffer);
      compiled = withLightReach(() => r.compileAsync(group, this.camera, this.scene));
    } finally {
      r.setRenderTarget(prev);
    }
    await compiled;
  }

  /**
   * 첫 프레임 전에, 막이 떠 있는 동안 GPU 준비를 미리 해 둔다(#100). 첫 프레임이 한꺼번에 하던 일이라 그동안 막의 불 켜기가 멈췄다.
   * - 셰이더: compileAsync로 미리 컴파일한다. KHR_parallel_shader_compile을 지원하면 컴파일·링크가 다른 스레드에서 돈다.
   *   장면은 후처리용 렌더 타깃에 그려지므로(톤 매핑·색 공간이 그 타깃 기준) 같은 타깃을 걸어 둔 채 컴파일해야
   *   첫 프레임과 같은 프로그램이 된다. 그림자와 최종 출력 패스는 첫 프레임에 남는다.
   * - 텍스처: 셰이더를 기다리는 동안 GPU로 올린다. 한 번에 30ms까지 올리고 짧게 쉬어(다음 프레임까지 기다리지 않고)
   *   그 틈에 막이 그려지게 한다.
   */
  async precompile() {
    const r = this.renderer;
    const checkpoint = buildCheckpoint(30);
    perf.start('shaders');
    const prev = r.getRenderTarget();
    r.setRenderTarget(this.composer.readBuffer);
    let compiled: Promise<unknown>;
    try {
      // 블룸도 같은 부동소수점 타깃에 그린다. 실제 패스의 재질을 미리 준비하되
      // 거리 장면에 추가하거나 준비용 프레임을 따로 그리지 않는다.
      const b = this.bloom;
      const bloom = new THREE.Mesh(new THREE.BufferGeometry(), [
        b.materialHighPassFilter, ...b.separableBlurMaterials, b.compositeMaterial, b.blendMaterial,
      ]);
      compiled = withLightReach(() => Promise.all([r.compileAsync(this.scene, this.camera), r.compileAsync(bloom, this.camera)]))
        .then(() => perf.end('shaders'));
    } finally {
      r.setRenderTarget(prev);
    }
    await checkpoint();
    perf.start('uploads');
    const textures = new Set<THREE.Texture>();
    const take = (v: unknown) => {
      if (v instanceof THREE.Texture && !(v as THREE.Texture & { isRenderTargetTexture?: boolean }).isRenderTargetTexture) textures.add(v);
    };
    this.scene.traverse((o) => {
      const m = (o as THREE.Mesh).material;
      for (const mat of Array.isArray(m) ? m : m ? [m] : []) {
        for (const v of Object.values(mat as unknown as Record<string, unknown>)) take(v);
        const uniforms = (mat as THREE.ShaderMaterial).uniforms;
        if (uniforms) for (const u of Object.values(uniforms)) take(u?.value);
      }
    });
    for (const t of textures) {
      this.preparedTextures.add(t);
      if (t.image) r.initTexture(t);
      await checkpoint();
    }
    perf.end('uploads');
    await compiled;
    this.programsBeforeFrame = r.info.programs?.length ?? 0;
    // 마지막 업로드와 첫 렌더 사이에 입력과 로딩 화면 갱신을 허용한다.
    await yieldToBrowser();
  }

  /** 계측 전용(?perf=1): 첫 프레임 직후 GPU 명령 완료를 기다린다 */
  finishGpu() {
    this.renderer.getContext().finish();
  }

  /** 계측 전용(?perf=1): GPU·품질·해상도·셰이더 프로그램 수를 모아 돌려준다 */
  perfInfo(): PerfEnv {
    const gl = this.renderer.getContext();
    const info = gl.getExtension('WEBGL_debug_renderer_info');
    const unmasked = info ? gl.getParameter(info.UNMASKED_RENDERER_WEBGL) : null;
    const gpu = String(unmasked || gl.getParameter(gl.RENDERER) || 'unknown');
    const parallelShaderCompile = Boolean(gl.getSupportedExtensions()?.includes('KHR_parallel_shader_compile'));
    return {
      gpu,
      quality: this.high ? 'high' : 'low',
      qualityOption: this.qualityOption,
      devicePixelRatio: window.devicePixelRatio || 1,
      renderDpr: this.dpr,
      viewport: `${innerWidth}×${innerHeight}`,
      canvasSize: `${this.renderer.domElement.width}×${this.renderer.domElement.height}`,
      parallelShaderCompile,
      programsBeforeFrame: this.programsBeforeFrame,
      programs: this.renderer.info.programs?.length ?? 0,
      userAgent: navigator.userAgent,
    };
  }

  addHillGhost(forced: boolean) {
    const lamp = ['hillLampHot', 'hillPool'].map(name => this.scene.getObjectByName(name)!);
    this.ghost = new HillGhost(this.mats.aoBlob, forced, () => {
      lamp.forEach(mesh => mesh.visible = false);
      window.setTimeout(() => {
        lamp.forEach(mesh => mesh.visible = true);
        this.needsRender = true;
      }, 160);
    });
    this.scene.add(this.ghost.group);
  }

  get hasBustedPlayer() {
    return !!this.busted;
  }
  get nearBustedPlayer() {
    if (!this.busted) return false;
    return this.busted.group.position.distanceToSquared(this.camera.position) < 20;
  }

  speechVisitors(W: number, H: number): SpeechVisitor[] {
    const eye = this.camera.position;
    const visitors: SpeechVisitor[] = (this.crowd?.nearbySpeakers(eye, SPEECH_KEEP_DISTANCE) ?? []).map((item) => ({
      ...item,
      point: () => this.speakerPoint(item.id, W, H),
    }));
    const busted = this.busted;
    if (busted) {
      const distance = Math.hypot(busted.group.position.x - eye.x, busted.group.position.z - eye.z);
      if (distance <= SPEECH_KEEP_DISTANCE) visitors.unshift({
        id: -1,
        kind: 'cards',
        distance,
        point: () => this.speakerPoint(-1, W, H),
      });
    }
    return visitors;
  }

  /** 머리 위 화면 자리. 화면 밖이면 가장자리에 붙이고, 카메라 뒤면 null */
  private speakerPoint(id: number, W: number, H: number): SpeechPoint | null {
    const head = id < 0 ? this.busted!.head(this.speakerHead) : this.crowd!.speechHead(id, this.speakerHead);
    const p = this.v.copy(head).project(this.camera);
    if (p.z < -1 || p.z > 1) return null;
    const eye = this.camera.position;
    const seen = Math.abs(p.x) < 1 && Math.abs(p.y) < 1
      && !this.speechVisibility?.blocked(eye, head) && !this.crowd?.coversSpeaker(id, eye, head);
    if (id < 0) this.busted!.head(head, true);
    else this.crowd!.speechHead(id, head, true);
    p.copy(head).project(this.camera);
    return { x: THREE.MathUtils.clamp((p.x + 1) * W / 2, 0, W), y: THREE.MathUtils.clamp((1 - p.y) * H / 2, 0, H), seen };
  }

  /** 말하는 동안 걷던 사람을 세워 이쪽을 보게 한다 */
  holdSpeaker(id: number | null) {
    this.crowd?.hold(id !== null && id >= 0 ? id : null);
  }

  private transomAspect(id: VenueId) {
    return id === 'cinema' ? 4.2 / 0.38 : id === 'bar' ? 1.5 / 0.42 : id === 'gallery' || id === 'cafe' ? 2.2 / 0.62 : 2.8 / 0.62;
  }

  /** 흔들림(나무·별·사람). photo: 기준 화면처럼 걷던 사람도 그 자세로 멈춘다 */
  setMotion(on: boolean, photo = false) {
    this.needsRender = true;
    this.motion = on;
    this.room?.setMotion(on);
    // 걷는 도중 움직임 줄이기를 켜면 바로 자리로 간다
    if (!on) this.lobby?.skip();
    if (!on) this.clearAfterglow();
    this.crowd?.setMode(on ? 'live' : photo ? 'photo' : 'still');
  }
  /** 서 있는 사람 밖으로 민다(나는 사람을 지나 걷지 않는다) */
  repel(x: number, z: number) {
    return this.crowd ? this.crowd.repel(x, z) : { x, z };
  }

  resize(w: number, h: number) {
    this.needsRender = true;
    if (this.frameFence) {
      (this.renderer.getContext() as WebGL2RenderingContext).deleteSync(this.frameFence);
      this.frameFence = null;
    }
    // 자동 설정에서 CPU로 그릴 때만 약 100만 픽셀로 제한한다. 클릭 판정과 시야각은 CSS 크기 그대로다.
    if (this.autoSoftware) {
      const ratio = Math.min(this.requestedDpr, 1, Math.max(0.7, Math.sqrt(1_000_000 / (w * h))));
      if (ratio !== this.dpr) {
        this.dpr = ratio;
        this.renderer.setPixelRatio(ratio);
        this.composer?.setPixelRatio(ratio);
      }
    }
    this.renderer.setSize(w, h, false);
    this.composer?.setSize(w, h);
    this.bloom?.setSize(Math.round((w * this.dpr) / 2), Math.round((h * this.dpr) / 2));
    this.camera.aspect = w / h;
    // 세로 화면은 시야를 넓혀 둘레가 보이게
    this.camera.fov = w / h < 0.8 ? 68 : w / h < 1.25 ? 58 : 50;
    this.camera.updateProjectionMatrix();
    this.mirror?.setSize((w * this.dpr) / 2, (h * this.dpr) / 2);
    for (const r of this.rooms.values()) r.resize(w / h);
    this.lobbyBuilt?.resize(w / h);
    for (const p of this.points) {
      if (p.uniforms.uPix) p.uniforms.uPix.value = this.dpr;
      if (p.uniforms.uHeight) p.uniforms.uHeight.value = h * this.dpr;
    }
  }

  // ── 상태 ─────────────────────────────────────────────────
  setHover(slug: string | null) {
    this.needsRender = true;
    for (const [k, s] of this.posterGlow) s.hover = k === slug ? 1 : 0;
  }
  setSelected(slug: string | null) {
    this.needsRender = true;
    for (const [k, s] of this.posterGlow) s.sel = k === slug ? 1 : 0;
  }
  setDoorHover(id: VenueId | null) {
    this.needsRender = true;
    for (const [k, s] of this.doorState) s.hover = k === id ? 1 : 0;
  }
  setDoorOpen(id: VenueId | null) {
    this.needsRender = true;
    for (const [k, s] of this.doorState) s.open = k === id ? 1 : 0;
  }
  private ensureStub() {
    if (!this.stub) {
      const tex = watchedStub();
      this.stub = {
        tex,
        geo: new THREE.PlaneGeometry(1, 1),
        mat: new THREE.MeshBasicMaterial({
          map: tex,
          transparent: true,
          depthWrite: false,
          toneMapped: true,
          color: new THREE.Color(0.84, 0.8, 0.74),
          polygonOffset: true,
          polygonOffsetFactor: -2,
          polygonOffsetUnits: -4,
        }),
      };
    }
    return this.stub;
  }
  /** 본 작품이 있는 포스터·입간판에만 반쪽 입장권 메쉬를 만들어 올린다(기록이 없는 첫 방문에는 텍스처를 만들지 않는다) */
  private syncWatchedMarks() {
    const sync = (item: { markMatrix: THREE.Matrix4; watchedMark: THREE.Mesh | null }, show: boolean, name: string) => {
      if (item.watchedMark) {
        item.watchedMark.visible = show;
        return;
      }
      if (!show) return;
      const stub = this.ensureStub();
      const mark = new THREE.Mesh(stub.geo, stub.mat);
      mark.applyMatrix4(item.markMatrix);
      mark.name = name;
      this.scene.add(mark);
      item.watchedMark = mark;
    };
    for (const [slug, p] of this.district.posters) sync(p, this.watched.has(slug), `watched-${slug}`);
    for (const f of this.district.features) sync(f, this.watched.has(f.slug), `watched-${f.key}`);
  }
  /** 끝까지 본 작품 표식을 갱신한다: 포스터 모서리는 필요 시 생성·토글, 안내판은 표시 줄이 바뀌면 다시 그린다 */
  setWatched(next: ReadonlySet<string>) {
    const changed: string[] = [];
    for (const slug of next) if (!this.watched.has(slug)) changed.push(slug);
    for (const slug of this.watched) if (!next.has(slug)) changed.push(slug);
    if (!changed.length) return;
    this.needsRender = true;
    this.watched = new Set(next);
    this.syncWatchedMarks();
    if (changed.some((slug) => this.dirs[0]?.lines.has(slug))) {
      for (const d of this.dirs) d.redraw(this.watched);
    }
  }
  /** 반쪽 입장권 공유 텍스처·재질·기하와 메쉬를 안전하게 정리한다 */
  disposeWatchedStub() {
    for (const p of this.district?.posters.values() ?? []) {
      if (!p.watchedMark) continue;
      this.scene.remove(p.watchedMark);
      p.watchedMark = null;
    }
    for (const f of this.district?.features ?? []) {
      if (!f.watchedMark) continue;
      this.scene.remove(f.watchedMark);
      f.watchedMark = null;
    }
    if (!this.stub) return;
    this.stub.tex.dispose();
    this.stub.mat.dispose();
    this.stub.geo.dispose();
    this.stub = null;
  }
  setTransom(id: VenueId, title: string) {
    this.needsRender = true;
    const d = this.district.doors.get(id)!;
    const v = VENUES.find((x) => x.id === id)!;
    const old = d.transom.material.map;
    d.transom.material.map = transom(v, title, this.transomAspect(id));
    d.transom.material.needsUpdate = true;
    old?.dispose();
  }
  /** 버튼을 올릴 안내판을 바꾼다(가리킨 줄의 강조는 거둔다) */
  setActiveSign(i: number) {
    if (i === this.activeSign) return;
    this.activeSign = i;
    this.signTarget = null;
  }
  /** 안내판에서 가리킨 줄(UV)을 밝힌다 */
  setSignHover(uv: UV | null) {
    this.needsRender = true;
    this.signTarget = uv;
    const p = this.district.signs[this.activeSign];
    if (!uv || !p) return;
    const uc = (uv.u0 + uv.u1) / 2,
      vc = (uv.v0 + uv.v1) / 2;
    const m = p.place.m((uc - 0.5) * p.w, p.bottom + p.h * (1 - vc), 0.022);
    this.district.signHighlight.matrix.copy(m).multiply(new THREE.Matrix4().makeScale((uv.u1 - uv.u0) * p.w, (uv.v1 - uv.v0) * p.h, 1));
  }
  /** 안내판에서 그 줄(작품 slug) 또는 건물 이름(건물 id)의 자리 */
  signUV(key: string): UV | null {
    const d = this.dirs[0];
    return d.lines.get(key) ?? d.heads.get(key) ?? null;
  }
  /** 안내판 i에 적힌 것(지금 여기, 건물마다 방향·거리·작품 줄, 작은 지도) */
  signText(i: number) {
    return this.signInfo[i];
  }
  setCursor(p: { x: number; z: number } | null) {
    if (!p && !this.cursorWant) return;
    this.needsRender = true;
    this.cursorWant = p ? 1 : 0;
    if (p) this.cursor.position.set(p.x, 0.03, p.z);
  }

  // ── 앵커(화면 위 버튼이 겹칠 자리) ─────────────────────────
  get anchors() {
    // 건물과 포스터의 꼭짓점은 고정이다. 화면 좌표만 카메라에 맞춰 매번 투영한다.
    return this.anchorCache ??= this.makeAnchors();
  }
  private makeAnchors() {
    const d = this.district;
    return {
      signs: d.signs.map(s => s.quad),
      channel: d.channel,
      hallBanner: d.hallBanner,
      shorts: d.shorts,
      chalkLines: d.chalkLines,
      posters: new Map([...d.posters].map(([k, v]) => [k, v.quad])),
      labels: new Map([...d.posters].map(([k, v]) => [k, v.labelQuad])),
      links: new Map([...d.posters].flatMap(([k, v]) => (v.linkQuad ? [[k, v.linkQuad] as const] : []))),
      features: new Map(d.features.map((f) => [f.key, f.quad])),
      doors: new Map([...d.doors].map(([k, v]) => [k, v.quad])),
      facades: new Map([...d.doors].map(([k, v]) => [k, v.facade])),
    };
  }
  doorInfo(id: VenueId) {
    return this.district.doors.get(id)!;
  }

  private v = new THREE.Vector3();
  /** 세계의 사각형 → 화면 사각형(뒤에 있거나 너무 비스듬하면 null) */
  // ── 감상실 ───────────────────────────────────────────────
  get inRoom() {
    return !!(this.room || this.lobby);
  }
  private roomCtx(): RoomCtx {
    return { mats: this.roomMats, env: this.scene.environment, exit: (this.exitTex ??= exitSign()) };
  }
  private othersOf(id: VenueId, slug: string) {
    return this.specs.filter((s) => s.venue === id && s.work.slug !== slug).map((s) => this.coverOf.get(s.work.slug)!).filter(Boolean);
  }
  private filmsOf(id: VenueId) {
    return this.specs.filter((s) => s.venue === id).map((s) => ({ title: s.work.title, time: clock(s.work.runtime, false) }));
  }
  /** 로비로 들어선다: 고른 작품의 포스터를 걸고, 그리기를 로비로 바꾼다. 곧 들어갈 감상실은 이 틈에 짓고 셰이더를 준비한다 */
  enterLobby(id: VenueId, slug: string, spot: SpotId) {
    const venue = venueById(id)!;
    const seat = (this.seatRoom = this.makeRoom(id, slug, spot));
    if (seat) {
      seat.resize(this.camera.aspect);
      const r = this.renderer;
      const prev = r.getRenderTarget();
      r.setRenderTarget(this.composer.readBuffer);
      void withLightReach(() => r.compileAsync(seat.scene, seat.camera)).catch(() => {});
      r.setRenderTarget(prev);
    }
    const hall = spotName(venue, 'seat');
    const lobby = (this.lobbyBuilt ??= new Lobby(this.roomCtx(), {
      office: lobbySign('매표소', 'BOX OFFICE', 1.5, 0.36),
      snack: lobbySign('매점', 'SNACK BAR', 1.5, 0.36),
      hall: lobbySign(hall, venue.en.toUpperCase(), 2, 0.4, true),
      now: lobbySign('지금 상영', '', 1.1, 0.25, true),
      board: filmBoard(hall, this.filmsOf(id)),
    }));
    lobby.show(this.coverOf.get(slug) ?? null, this.othersOf(id, slug));
    lobby.setDaylight(localTime());
    lobby.resize(this.camera.aspect);
    this.room = null;
    this.lobby = lobby;
    this.renderPass.scene = lobby.scene;
    this.renderPass.camera = lobby.camera;
    return lobby;
  }
  /** 그 건물 안으로: 방을 짓거나 꺼내고, 그리기를 방 장면·카메라로 바꾼다 */
  enterRoom(id: VenueId, slug: string, spot: SpotId = 'seat') {
    const room = this.makeRoom(id, slug, spot);
    if (!room) return null;
    this.lobby = null;
    this.room = this.seatRoom = room;
    room.setDaylight(localTime());
    room.resize(this.camera.aspect);
    this.renderPass.scene = room.scene;
    this.renderPass.camera = room.camera;
    return room;
  }
  private makeRoom(id: VenueId, slug: string, spot: SpotId) {
    const key = id === 'gallery' ? `gallery:${slug}` : spot === 'seat' ? id : `${id}:${spot}`;
    let room = this.rooms.get(key);
    if (!room) {
      if (id === 'gallery') {
        for (const [k, r] of this.rooms)
          if (k.startsWith('gallery:')) {
            r.dispose();
            this.rooms.delete(k);
          }
      }
      const built = buildRoom(id, {
        ...this.roomCtx(),
        label: this.district.posters.get(slug)?.label.material.map ?? null,
        prints: this.othersOf(id, slug),
        neon: this.barNeon,
        // 영사실에 처음 올라갈 때만 그린다
        ...(spot === 'booth' ? { sign: boothSign(), sheet: showSheet(this.filmsOf(id)) } : {}),
      }, spot);
      if (!built) return null;
      room = built;
      this.rooms.set(key, room);
    }
    return room;
  }
  clearAfterglow() {
    this.afterglow?.dispose();
    this.afterglow = null;
  }
  leaveRoom(endedSlug?: string) {
    this.needsRender = true;
    const lobby = this.lobby;
    this.room = this.lobby = this.seatRoom = null;
    lobby?.skip();
    // 방을 그리는 사이에 해의 위치가 바뀌었으면 첫 거리 프레임에서 그림자를 갱신한다.
    this.renderer.shadowMap.needsUpdate = true;
    this.renderPass.scene = this.scene;
    this.renderPass.camera = this.camera;
    this.clearAfterglow();
    const pool = this.roomMats.pool as THREE.MeshBasicMaterial;
    const start = performance.now() / 1000;
    this.afterglow = memoryLamp(endedSlug, this.motion, this.scene, this.district, pool, start)
      ?? recitalAfterglow(endedSlug, this.motion, this.scene, this.district, pool, start);
  }
  /** 앉은 자리에서 방 스크린이 화면에서 차지하는 사각형(정면이라 반듯한 직사각형). 걸어 들어오거나 층을 옮기는 중에도 그대로다 */
  roomRect(W: number, H: number) {
    const r = this.seatRoom;
    return r ? this.project(r.screen, W, H, r.seated()) : null;
  }

  project(q: Quad, W: number, H: number, cam: THREE.Camera = this.camera): ScreenRect | null {
    let x0 = Infinity,
      y0 = Infinity,
      x1 = -Infinity,
      y1 = -Infinity;
    for (const p of q) {
      this.v.copy(p).project(cam);
      if (this.v.z > 1 || this.v.z < -1) return null;
      const x = ((this.v.x + 1) / 2) * W,
        y = ((1 - this.v.y) / 2) * H;
      x0 = Math.min(x0, x);
      y0 = Math.min(y0, y);
      x1 = Math.max(x1, x);
      y1 = Math.max(y1, y);
    }
    return { x: x0, y: y0, w: x1 - x0, h: y1 - y0 };
  }
  /** 세계의 사각형 → 화면의 네 점(왼아래부터 시계 반대). 하나라도 뒤에 있으면 null */
  projectPts(q: Quad, W: number, H: number) {
    const out: { x: number; y: number; depth: number }[] = [];
    for (const p of q) {
      this.v.copy(p).applyMatrix4(this.camera.matrixWorldInverse);
      const depth = -this.v.z;
      this.v.applyMatrix4(this.camera.projectionMatrix);
      if (this.v.z > 1 || this.v.z < -1) return null;
      out.push({ x: ((this.v.x + 1) / 2) * W, y: ((1 - this.v.y) / 2) * H, depth });
    }
    return out;
  }
  /** 화면의 한 점 → 바닥(y=0) 위 자리 */
  private ray = new THREE.Raycaster();
  pickGround(cx: number, cy: number, W: number, H: number) {
    this.ray.setFromCamera(new THREE.Vector2((cx / W) * 2 - 1, -(cy / H) * 2 + 1), this.camera);
    const d = this.ray.ray.direction;
    if (d.y > -0.02) return null;
    const t = -this.ray.ray.origin.y / d.y;
    if (t > 80) return null;
    return { x: this.ray.ray.origin.x + d.x * t, z: this.ray.ray.origin.z + d.z * t };
  }

  // ── 매 프레임 ─────────────────────────────────────────────
  /** focus: 서 있거나 걸어가는 건물 앞. stand: 그리로 걸어가는 중이면 도착할 자리(걷는 사람이 미리 그 앞을 비운다) */
  update(t: number, dt: number, focus: VenueId | null, stand: { x: number; z: number } | null = null) {
    if (this.afterglow && !this.afterglow.update(t, this.camera)) this.clearAfterglow();
    if (this.motion) this.time.value = t;
    if (this.busted) this.busted.update(this.motion ? t : 0, this.camera.position);
    this.ghost?.update(this.camera, this.motion);
    // 움직임을 줄였을 때는 다음 프레임 없이도 강조·문·바닥 표시가 마지막 상태로 보인다.
    const k = this.motion ? Math.min(1, dt * 7) : 1;
    for (const [slug, s] of this.posterGlow) {
      const want = Math.max(s.hover, s.sel * 0.8);
      s.cur += (want - s.cur) * k;
      const p = this.district.posters.get(slug);
      if (!p) continue;
      p.lightbox.material.color.setScalar(s.cur ? 1 + s.cur * posterGlow(p.lightbox.material.map) : 1);
      p.label.material.emissiveIntensity = 0.1 + Math.max(s.cur, s.sel) * 0.14;
    }
    for (const f of this.district.features) f.mesh.material.color.setScalar(f.base + (this.posterGlow.get(f.slug)?.cur ?? 0) * 0.4);
    this.crowd?.update(dt, t, this.camera, focus, (id) => this.doorState.get(id)!.cur, stand);
    for (const [id, s] of this.doorState) {
      // 내가 들어가거나, 걷는 사람이 드나들 때 문이 열린다
      const want = Math.max(s.open, this.crowd?.wantsDoor(id) ? 1 : 0);
      s.cur += (want - s.cur) * (this.motion ? Math.min(1, dt * 2.6) : 1);
      s.glow += (s.hover - s.glow) * k;
      const d = this.district.doors.get(id)!;
      const v = VENUES.find((x) => x.id === id)!;
      const off = s.cur * (v.door.w / 2) * 0.92;
      d.leaves.forEach((leaf, i) => leaf.position.copy(d.shut[i]).addScaledVector(d.slide, (i === 0 ? -1 : 1) * off));
      d.transom.material.color.setScalar(1 + s.glow * 0.45);
    }
    const hl = this.district.signHighlight.material as THREE.MeshBasicMaterial;
    hl.opacity += ((this.signTarget ? 0.16 : 0) - hl.opacity) * k;
    this.cursorOn += (this.cursorWant - this.cursorOn) * k;
    this.cursor.material.opacity = this.cursorOn * (this.motion ? 0.55 + 0.25 * Math.sin(t * 4) : 0.55);
    this.cursor.visible = this.cursorOn > 0.01;
  }
  private frameFence: WebGLSync | null = null;
  render() {
    if (this.contextLost) return false;
    // CPU 렌더러에 프레임이 쌓이면 프로그램과 터치 응답까지 지연된다.
    // 앞 프레임이 끝나지 않았으면 이번 그리기만 건너뛴다. 이동과 소리는 계속 갱신한다.
    const gl = this.autoSoftware ? this.renderer.getContext() as WebGL2RenderingContext : null;
    if (gl && this.frameFence) {
      if (gl.clientWaitSync(this.frameFence, 0, 0) === gl.TIMEOUT_EXPIRED) return false;
      gl.deleteSync(this.frameFence);
      this.frameFence = null;
    }
    this.renderer.toneMappingExposure = this.inRoom ? 1.32 : this.streetExposure;
    // 미리 컴파일하지 않은 재질은 그리는 도중에 셰이더를 만든다
    withLightReach(() => {
      if (this.mirror && !this.inRoom) this.mirror.render(this.renderer, this.scene, this.camera, this.mirrorHide);
      this.composer.render();
    });
    if (gl) this.frameFence = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
    return true;
  }
}
