/* book.js — 팝업북 한 권
   원본: landfill/A.I. @ c619416 의 js/book.js(Three.js 무대·책·책장·팝업 조각·빛·물·카메라),
   js/audio.js(배경음악·효과음 합성), js/narration.js(여성 낭독), js/main.js(책장 넘기기·자막·언어).
   원본은 전역 스크립트 여러 개가 한 범위를 함께 썼다. 아카이브 이식에서는 그 범위를 createBook() 하나로 감싸
   화면(root) 하나마다 책 한 권을 만들고 치울 수 있게 했다. 본문은 원본 그대로이고, 바꾼 곳은 아래뿐이다.
   · Three.js는 원본과 같은 r128을 쓴다(three-r128 별칭). 색·빛 계산이 원본과 같다.
   · 화면 크기와 마우스 위치는 창(innerWidth/innerHeight)이 아니라 root 요소를 기준으로 한다.
   · 소리는 새 AudioContext 대신 아카이브의 공유 컨텍스트로 만들고, 마지막에 공통 출력단(output)으로 보낸다.
     정지하면 음악 예약을 멈추고(halt), 이어 보면 다시 짠다(resume).
   · 낭독 순서·자동 넘김·입력·렌더 루프는 아카이브 재생기(../index.ts)의 시간표가 맡는다. 여기서는
     넘기기(go), 한 장면으로 바로 놓기(snap), 한 줄 읽기(say), 한 프레임 진행(tick)만 내준다. */
import * as THREE from 'three-r128';
import { drawBook } from './canvas.js';
import { W, H, TAU, REDUCED, clamp, ease, easeBack, rng, mk, grainCv, D, finishPaper } from './paper.js';
import { SC } from './scenes.js';
import { EN, UI } from './i18n.js';

export function createBook(root, opt) {
  /* 현재 언어: 원본 i18n.js의 LANG·TX. 책마다 따로 둔다 */
  let LANG = opt.lang === 'en' ? 'en' : 'ko';
  const TX = i => LANG === 'en' ? EN[i] : SC[i];

  let disposed = false, quiet = false;
  const timers = new Set();
  const later = (fn, ms) => { const id = setTimeout(() => { timers.delete(id); if(!disposed) fn(); }, ms); timers.add(id); return id; };
  const $ = s => root.querySelector(s);
  const vw = () => Math.max(1, root.clientWidth), vh = () => Math.max(1, root.clientHeight);

  /* =========================================================
     Three.js 무대
     ========================================================= */
  const canvas = $('.wai-gl');
  const ratio = Math.min(window.devicePixelRatio || 1, 1.75);
  const context = canvas.getContext('webgl2', { antialias:true, powerPreference:'high-performance' });
  const renderer = context ? new THREE.WebGLRenderer({ canvas, context, antialias:true, powerPreference:'high-performance' }) : null;
  if(renderer){
    renderer.setPixelRatio(ratio);
    renderer.outputEncoding = THREE.sRGBEncoding;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.08;
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  }
  const ANISO = renderer ? Math.min(8, renderer.capabilities.getMaxAnisotropy()) : 1;
  const MOBILE = Math.min(innerWidth, innerHeight) < 600;

  const scene = new THREE.Scene();
  scene.background = new THREE.Color('#0a0c16');
  scene.fog = new THREE.Fog('#0a0c16', 20, 50);
  const cam = new THREE.PerspectiveCamera(32, vw() / vh(), .1, 200);

  const hemi = new THREE.HemisphereLight('#b8c0e0', '#141624', .5); scene.add(hemi);
  const key = new THREE.DirectionalLight('#fff2dc', 1); key.castShadow = true;
  key.shadow.mapSize.set(MOBILE ? 1024 : 2048, MOBILE ? 1024 : 2048);
  Object.assign(key.shadow.camera, { left:-8, right:8, top:8, bottom:-8, near:1, far:40 });
  key.shadow.bias = -.0006; key.shadow.normalBias = .03; key.shadow.radius = 3;
  scene.add(key); scene.add(key.target);
  const p1 = new THREE.PointLight('#ffd9a0', 0, 8, 1.4); const p2 = new THREE.PointLight('#8fb8ff', 0, 8, 1.4); scene.add(p1, p2);

  function tex(cv){ const t = new THREE.CanvasTexture(cv); t.encoding = THREE.sRGBEncoding; t.anisotropy = ANISO; return t; }

  const glowTex = (() => { const c = mk(128, 128), g = c.getContext('2d'), q = g.createRadialGradient(64, 64, 0, 64, 64, 64);
    q.addColorStop(0, 'rgba(255,255,255,1)'); q.addColorStop(.25, 'rgba(255,255,255,.45)'); q.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = q; g.fillRect(0, 0, 128, 128); return new THREE.CanvasTexture(c); })();
  const beamTex = (() => { const c = mk(64, 256), g = c.getContext('2d'), d = g.createImageData(64, 256);
    for(let y = 0; y < 256; y++) for(let x = 0; x < 64; x++){ const u = (x - 31.5) / 32, v = y / 255, a = Math.exp(-u * u * 5) * Math.pow(1 - v, 1.4) * (v < .04 ? v / .04 : 1), i = (y * 64 + x) * 4;
      d.data[i] = d.data[i + 1] = d.data[i + 2] = 255; d.data[i + 3] = a * 255; }
    g.putImageData(d, 0, 0); return new THREE.CanvasTexture(c); })();

  /* ---------- 책 ---------- */
  const book = new THREE.Group(); scene.add(book);
  /* 표지 천 색은 표지 그림(sRGB 텍스처)과 같은 톤으로 보이도록 선형 색으로 바꿔 지정 */
  const boardMat = new THREE.MeshStandardMaterial({ color:new THREE.Color('#1c2748').convertSRGBToLinear(), roughness:.85 });
  const edgeMat = new THREE.MeshStandardMaterial({ color:'#e2d6bf', roughness:.95 });
  const mkBox = (w, h, d, m, x, y) => { const b = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m); b.position.set(x, y, 0); b.castShadow = b.receiveShadow = true; book.add(b); return b; };

  /* 면지: 실제 양장본처럼 앞표지와 뒤표지 안쪽에 똑같이 붙는다 */
  const endpaperTex = (() => { const c = mk(512, 716), g = c.getContext('2d');
    g.fillStyle = '#1d2747'; g.fillRect(0, 0, 512, 716); g.fillStyle = g.createPattern(grainCv, 'repeat'); g.fillRect(0, 0, 512, 716);
    for(let y = 30; y < 716; y += 56) for(let x = (y / 56 % 2) * 28 + 20; x < 512; x += 56) D.star(g, 'rgba(217,184,119,.28)', x, y, 5);
    return tex(c); })();
  const endpaperMat = new THREE.MeshStandardMaterial({ map:endpaperTex, roughness:.9 });
  /* BoxGeometry 면 순서: +x, -x, +y(윗면), -y(아랫면), +z, -z */
  mkBox(W + .16, .06, H + .3, [boardMat, boardMat, endpaperMat, boardMat, boardMat, boardMat], W / 2 + .08, -.25);

  /* 앞표지: 뒤판과 같은 크기·두께의 양장 판. 책등 아래(y -.11)를 축으로 돌아서,
     덮으면 오른쪽 종이 더미 위에, 펼치면 뒤판과 같은 높이의 왼쪽 판이 된다 */
  const coverTopMat = new THREE.MeshStandardMaterial({ roughness:.72, metalness:.04 });
  const coverHinge = new THREE.Group(); coverHinge.position.set(0, -.11, 0); book.add(coverHinge);
  const coverBoard = new THREE.Mesh(new THREE.BoxGeometry(W + .16, .06, H + .3),
    [boardMat, boardMat, coverTopMat, endpaperMat, boardMat, boardMat]);
  coverBoard.position.set(W / 2 + .08, .14, 0); coverBoard.castShadow = coverBoard.receiveShadow = true; coverHinge.add(coverBoard);
  const stackL = mkBox(W - .03, .22, H - .03, edgeMat, -W / 2, -.11);
  mkBox(W - .03, .22, H - .03, edgeMat, W / 2, -.11);
  const pageGeo = x => { const g = new THREE.PlaneGeometry(W, H); g.rotateX(-Math.PI / 2); g.translate(x, .003, 0); return g; };
  const pageMatL = new THREE.MeshStandardMaterial({ roughness:.95, color:'#ffffff' });
  const pageMatR = new THREE.MeshStandardMaterial({ roughness:.95, color:'#ffffff' });
  const pageL = new THREE.Mesh(pageGeo(-W / 2), pageMatL), pageR = new THREE.Mesh(pageGeo(W / 2), pageMatR);
  pageL.receiveShadow = pageR.receiveShadow = true; book.add(pageL, pageR);

  /* 왼쪽 종이 더미와 왼쪽 면은 앞표지와 한 몸처럼 같은 축으로 돈다.
     덮인 상태(theta 0)에서는 오른쪽 더미 안에 뒤집혀 겹쳐 있으므로 숨기고, 표지가 들리는 순간부터 보인다 */
  const leftHinge = new THREE.Group(); leftHinge.position.set(0, -.11, 0); book.add(leftHinge);
  const leftBlock = new THREE.Group(); leftBlock.position.set(0, .11, 0); leftHinge.add(leftBlock);
  leftBlock.add(stackL, pageL);
  function setCover(theta){
    coverHinge.rotation.z = theta; leftHinge.rotation.z = theta - Math.PI;
    stackL.visible = pageL.visible = theta > .04;
  }

  const SEG = 48, LEAF_Y = .012;
  const leafGeo = new THREE.PlaneGeometry(W, H, SEG, 1); leafGeo.rotateX(-Math.PI / 2);
  const leafBackGeo = new THREE.BufferGeometry(); leafBackGeo.setIndex(leafGeo.index);
  leafBackGeo.setAttribute('position', leafGeo.attributes.position); leafBackGeo.setAttribute('normal', leafGeo.attributes.normal);
  { const uv = leafGeo.attributes.uv.clone(); for(let i = 0; i < uv.count; i++) uv.setX(i, 1 - uv.getX(i)); leafBackGeo.setAttribute('uv', uv); }
  const leafFrontMat = new THREE.MeshStandardMaterial({ roughness:.95, side:THREE.FrontSide });
  const leafBackMat = new THREE.MeshStandardMaterial({ roughness:.95, side:THREE.BackSide });
  const leafF = new THREE.Mesh(leafGeo, leafFrontMat), leafB = new THREE.Mesh(leafBackGeo, leafBackMat);
  [leafF, leafB].forEach(m => { m.castShadow = true; m.receiveShadow = true; m.frustumCulled = false; book.add(m); });
  function setLeaf(theta, curl){
    const pos = leafGeo.attributes.position, xs = [0], ys = [0], dx = W / SEG; let px = 0, py = 0;
    for(let i = 1; i <= SEG; i++){ const u = (i - .5) / SEG, phi = theta + curl * Math.pow(u, 1.6); px += Math.cos(phi) * dx; py += Math.sin(phi) * dx; xs.push(px); ys.push(py); }
    for(let v = 0; v < pos.count; v++){ const c = v % (SEG + 1); pos.setX(v, xs[c]); pos.setY(v, ys[c] + LEAF_Y); }
    pos.needsUpdate = true; leafGeo.computeVertexNormals();
  }
  function showLeaf(b){ leafF.visible = leafB.visible = b; }
  function setMap(m, t){ if(m.map !== t){ m.map = t; m.needsUpdate = true; } }

  const table = new THREE.Mesh(new THREE.PlaneGeometry(120, 120), new THREE.MeshStandardMaterial({ color:'#15182a', roughness:1 }));
  table.rotation.x = -Math.PI / 2; table.position.y = -.29; scene.add(table);

  /* ---------- 먼지·거품·눈 입자 ---------- */
  const NP = MOBILE ? 260 : 420;
  const pGeo = new THREE.BufferGeometry(); { const pp = new Float32Array(NP * 3), sd = new Float32Array(NP * 3), r = rng(77);
    for(let i = 0; i < NP; i++){ pp[i * 3] = (r() - .5) * 11.5; pp[i * 3 + 1] = r() * 7; pp[i * 3 + 2] = -3.6 + r() * 6.8; sd[i * 3] = r(); sd[i * 3 + 1] = r(); sd[i * 3 + 2] = r(); }
    pGeo.setAttribute('position', new THREE.BufferAttribute(pp, 3)); pGeo.setAttribute('seed', new THREE.BufferAttribute(sd, 3)); }
  const pMat = new THREE.ShaderMaterial({ transparent:true, depthWrite:false, blending:THREE.AdditiveBlending,
    uniforms:{ uTime:{ value:0 }, uOff:{ value:0 }, uColor:{ value:new THREE.Color('#ffe8c0') }, uSize:{ value:4 }, uWob:{ value:.4 }, uOp:{ value:.4 }, uPR:{ value:ratio } },
    vertexShader:`attribute vec3 seed; uniform float uTime,uOff,uSize,uWob,uOp,uPR; varying float vA;
      void main(){ vec3 p=position; float hh=7.0; p.y=mod(position.y+uOff*(0.6+seed.x*0.8),hh);
        p.x+=sin(uTime*0.3*(0.5+seed.y)+seed.z*6.283)*uWob; p.z+=cos(uTime*0.25*(0.5+seed.x)+seed.z*6.283)*uWob;
        vec4 mv=modelViewMatrix*vec4(p,1.0); gl_Position=projectionMatrix*mv;
        gl_PointSize=uSize*(0.45+seed.y)*uPR*(34.0/-mv.z);
        vA=uOp*smoothstep(0.0,0.7,p.y)*smoothstep(hh,hh-1.6,p.y)*(0.55+0.45*sin(uTime*1.7*(0.5+seed.x)+seed.z*40.0)); }`,
    fragmentShader:`uniform vec3 uColor; varying float vA; void main(){ float d=length(gl_PointCoord-0.5); float a=smoothstep(0.5,0.0,d); gl_FragColor=vec4(uColor,a*a*vA); }` });
  const points = new THREE.Points(pGeo, pMat); points.renderOrder = 30; points.frustumCulled = false; scene.add(points);

  /* =========================================================
     조각 · 빛 · 물 만들기
     ========================================================= */
  const PXU = 110;
  function makePiece(p){
    const cw = Math.max(8, Math.min(1400, Math.round(p.w * PXU))), ch = Math.max(8, Math.min(1400, Math.round(p.h * PXU))), S = {};
    const cv = mk(cw, ch), g = cv.getContext('2d');
    g.save(); g.scale(cw / p.w, ch / p.h); p.draw(g, p.w, p.h, S); g.restore();
    finishPaper(cv, g, p.rim || '#f3ead9', 2.4);
    const map = tex(cv);
    const mat = new THREE.MeshStandardMaterial({ map, transparent:true, alphaTest:.06, side:THREE.DoubleSide, roughness:.9, metalness:0, opacity:0 });
    if(p.glow){ const ec = mk(cw, ch), eg = ec.getContext('2d'); eg.fillStyle = '#000'; eg.fillRect(0, 0, cw, ch);
      eg.save(); eg.scale(cw / p.w, ch / p.h); p.glow(eg, p.w, p.h, S); eg.restore();
      mat.emissive = new THREE.Color('#ffffff'); mat.emissiveMap = tex(ec); mat.emissiveIntensity = p.ei ?? 1; }
    const geo = new THREE.PlaneGeometry(p.w, p.h); geo.translate(0, p.h / 2, 0);
    const mesh = new THREE.Mesh(geo, mat); mesh.castShadow = true; mesh.receiveShadow = true;
    mesh.customDepthMaterial = new THREE.MeshDepthMaterial({ depthPacking:THREE.RGBADepthPacking, map, alphaTest:.5 });
    const hinge = new THREE.Group(); hinge.rotation.order = 'YXZ'; hinge.position.set(p.x || 0, Math.max(p.y0 || 0, .006), p.z || 0); hinge.rotation.y = p.yaw || 0; hinge.add(mesh);
    hinge.rotation.x = -Math.PI / 2; mesh.visible = false;
    return { hinge, mesh, mat, spec:p, base:hinge.position.clone(), f:0, f0:0 };
  }
  function makeBeam(b){
    const A = new THREE.Vector3(...b.from), B = new THREE.Vector3(...b.to), len = A.distanceTo(B);
    const geo = new THREE.PlaneGeometry(b.w, len); geo.translate(0, -len / 2, 0);
    const pa = geo.attributes.position; for(let i = 0; i < pa.count; i++){ const y = pa.getY(i); pa.setX(i, pa.getX(i) * (y < -len / 2 ? (b.spread || 2) : .6)); }
    const mat = new THREE.MeshBasicMaterial({ map:beamTex, color:new THREE.Color(b.c), transparent:true, opacity:0, depthWrite:false, blending:THREE.AdditiveBlending, side:THREE.DoubleSide, fog:false });
    const m = new THREE.Mesh(geo, mat); m.renderOrder = 20;
    const y = A.clone().sub(B).normalize(), zf = b.flat ? new THREE.Vector3(0, 1, 0) : new THREE.Vector3(0, .6, 1).normalize();
    const x = new THREE.Vector3().crossVectors(y, zf); if(x.lengthSq() < 1e-5) x.set(1, 0, 0); x.normalize();
    const z = new THREE.Vector3().crossVectors(x, y).normalize();
    m.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(x, y, z)); m.position.copy(A);
    return { m, spec:b, ph:Math.random() * 6 };
  }
  function makeWater(w){
    const geo = new THREE.PlaneGeometry(w.w, w.d, 36, 26); geo.rotateX(-Math.PI / 2);
    const col = new THREE.Color(w.c);
    const mat = new THREE.MeshStandardMaterial({ color:col.clone().multiplyScalar(.55), emissive:col.clone().multiplyScalar(.12), transparent:true, opacity:0, roughness:.3, metalness:.35, side:THREE.DoubleSide, depthWrite:false });
    const m = new THREE.Mesh(geo, mat); m.position.set(w.x || 0, 0, w.z || 0); m.renderOrder = 10;
    return { m, spec:w, base:Float32Array.from(geo.attributes.position.array) };
  }

  const objs = {};
  function buildScene(i){
    const s = SC[i], grp = new THREE.Group(); grp.visible = false; book.add(grp);
    const o = { i, grp, pieces:[], glows:[], beams:[], waters:[], state:'hidden', timer:0, tOpen:0, gf:0, gf0:0, maxDelay:0 };
    s.pieces.forEach((p, k) => { const pc = makePiece(p); pc.delay = p.d ?? k * .12; o.maxDelay = Math.max(o.maxDelay, pc.delay); grp.add(pc.hinge); o.pieces.push(pc); });
    (s.glows || []).forEach(gs => { const spr = new THREE.Sprite(new THREE.SpriteMaterial({ map:glowTex, color:new THREE.Color(gs.c), transparent:true, opacity:0, depthWrite:false, blending:THREE.AdditiveBlending, fog:false }));
      spr.position.set(gs.x, gs.y, gs.z); spr.renderOrder = 21; grp.add(spr); o.glows.push({ spr, spec:gs, ph:Math.random(), fired:false }); });
    (s.beams || []).forEach(b => { const bm = makeBeam(b); grp.add(bm.m); o.beams.push(bm); });
    (s.water || []).forEach(w => { const wm = makeWater(w); grp.add(wm.m); o.waters.push(wm); });
    return o;
  }
  function disposeScene(o){
    book.remove(o.grp);
    o.grp.traverse(n => { if(n.geometry) n.geometry.dispose(); if(n.material){ const m = n.material; if(m.map && m.map !== glowTex && m.map !== beamTex) m.map.dispose(); if(m.emissiveMap) m.emissiveMap.dispose(); m.dispose(); }
      if(n.customDepthMaterial) n.customDepthMaterial.dispose(); });
  }
  const RISE = REDUCED ? .5 : 1.15, FOLD = REDUCED ? .3 : .55;
  function riseScene(o){ o.state = 'rising'; o.timer = 0; o.tOpen = 0; o.grp.visible = true; o.glows.forEach(g => g.fired = false); }
  function foldScene(o){ if(o.state === 'hidden') return; o.pieces.forEach(pc => pc.f0 = pc.f); o.gf0 = o.gf; o.state = 'folding'; o.timer = 0; }
  function updateScene(o, dt, t){
    if(o.state === 'hidden') return;
    o.timer += dt; if(o.state !== 'folding') o.tOpen += dt;
    const fold = o.state === 'folding', fk = fold ? 1 - ease(clamp(o.timer / FOLD)) : 1;
    for(const pc of o.pieces){
      let f = fold ? pc.f0 * fk : easeBack(clamp((o.timer - pc.delay * (REDUCED ? .4 : 1)) / RISE));
      if(!fold && o.timer - pc.delay * (REDUCED ? .4 : 1) <= 0) f = 0;
      pc.f = f; pc.hinge.rotation.x = -(1 - f) * Math.PI / 2;
      const vis = f > .004; pc.mesh.visible = vis; pc.mat.opacity = clamp(f * 5);
      if(vis && pc.spec.anim) pc.spec.anim(pc, t, o.tOpen, f);
    }
    o.gf = fold ? o.gf0 * fk : ease(clamp((o.timer - .25) / 1.6));
    const gf = o.gf;
    for(const G of o.glows){ const s = G.spec; let a = s.op * gf;
      if(s.seq != null){ const k = clamp((o.tOpen - s.seq) / .9); a *= k; if(k > 0 && !G.fired && !fold){ G.fired = true; Sfx.chime(); } }
      if(s.pulse) a *= .72 + .28 * Math.sin(t * s.pulse * 2 + G.ph * 6);
      if(s.flicker) a *= .8 + .2 * Math.sin(t * 13 + G.ph * 9) * Math.sin(t * 7.3 + G.ph * 17);
      if(s.rise){ const fr = (t * .12 + G.ph) % 1; G.spr.position.y = s.y + fr * 3.4; G.spr.position.x = s.x + Math.sin(t * .5 + G.ph * 6) * .3; a *= Math.sin(fr * Math.PI); }
      const sc = s.s * (.55 + .45 * gf); G.spr.scale.set(sc, sc, 1); G.spr.material.opacity = a; G.spr.visible = a > .003; }
    for(const B of o.beams){ B.m.material.opacity = B.spec.op * gf * (.82 + .18 * Math.sin(t * .7 + B.ph)); B.m.visible = gf > .01; }
    for(const Wt of o.waters){ const s = Wt.spec, pa = Wt.m.geometry.attributes.position, b = Wt.base;
      Wt.m.visible = gf > .01; if(!Wt.m.visible) continue;
      Wt.m.position.y = s.level * gf; Wt.m.material.opacity = s.op * gf;
      for(let i = 0; i < pa.count; i++){ const x = b[i * 3], z = b[i * 3 + 2]; pa.setY(i, .028 * (Math.sin(x * 1.6 + t * 1.2) + .6 * Math.sin(z * 2.1 - t * .85))); }
      pa.needsUpdate = true; Wt.m.geometry.computeVertexNormals(); }
    if(o.state === 'rising' && o.timer > o.maxDelay + RISE + .1) o.state = 'open';
    if(fold && o.timer > FOLD + .05){ o.state = 'hidden'; o.grp.visible = false; }
  }

  /* ---------- 펼침면 종이 ---------- */
  const spreads = {};
  function wrapText(g, text, maxW){ const words = text.split(' '), lines = []; let cur = '';
    words.forEach(w => { const t = cur ? cur + ' ' + w : w; if(g.measureText(t).width > maxW && cur){ lines.push(cur); cur = w; } else cur = t; }); if(cur) lines.push(cur); return lines; }
  function makeSpread(i){
    const s = SC[i], cw = 2048, ch = 1434, u = cw / 10, c = mk(cw, ch), g = c.getContext('2d');
    g.fillStyle = '#efe5d1'; g.fillRect(0, 0, cw, ch);
    const r = rng(100 + i); g.strokeStyle = 'rgba(120,90,60,.07)'; g.lineWidth = 1.2;
    for(let k = 0; k < 420; k++){ const x = r() * cw, y = r() * ch, l = 6 + r() * 18, a = r() * TAU; g.beginPath(); g.moveTo(x, y); g.quadraticCurveTo(x + Math.cos(a) * l * .5 + 3, y + Math.sin(a) * l * .5, x + Math.cos(a) * l, y + Math.sin(a) * l); g.stroke(); }
    g.fillStyle = g.createPattern(grainCv, 'repeat'); g.fillRect(0, 0, cw, ch);
    const gc = mk(cw, ch), gg = gc.getContext('2d'); gg.save(); gg.scale(u, u); s.ground(gg); gg.restore();
    gg.globalCompositeOperation = 'destination-in';
    gg.fillStyle = D.lg(gg, 0, 0, 0, ch, [[0,'#000'],[.72,'#000'],[.85,'rgba(0,0,0,0)']]); gg.fillRect(0, 0, cw, ch);
    gg.fillStyle = D.lg(gg, 0, 0, cw, 0, [[0,'rgba(0,0,0,0)'],[.035,'#000'],[.965,'#000'],[1,'rgba(0,0,0,0)']]); gg.fillRect(0, 0, cw, ch);
    gg.fillStyle = D.lg(gg, 0, 0, 0, ch, [[0,'rgba(0,0,0,0)'],[.03,'#000'],[1,'#000']]); gg.fillRect(0, 0, cw, ch);
    g.globalCompositeOperation = 'multiply'; g.globalAlpha = .92; g.drawImage(gc, 0, 0); g.globalAlpha = 1; g.globalCompositeOperation = 'source-over';
    g.fillStyle = D.lg(g, cw / 2 - 170, 0, cw / 2 + 170, 0, [[0,'rgba(70,45,25,0)'],[.5,'rgba(70,45,25,.34)'],[1,'rgba(70,45,25,0)']]); g.fillRect(cw / 2 - 170, 0, 340, ch);
    g.fillStyle = D.lg(g, 0, 0, 0, ch, [[0,'rgba(70,45,25,.12)'],[.05,'rgba(70,45,25,0)'],[.95,'rgba(70,45,25,0)'],[1,'rgba(70,45,25,.14)']]); g.fillRect(0, 0, cw, ch);
    const ink = '#3d302a', en = LANG === 'en', tx = TX(i), px = k => Math.round(u * k);
    const KF = '"Gowun Batang", serif', EF = '"Cormorant Garamond", Georgia, serif';
    g.textBaseline = 'alphabetic'; g.textAlign = 'left'; g.fillStyle = 'rgba(61,48,42,.7)';
    g.font = en ? `italic 400 ${px(.15)}px ${EF}` : `400 ${px(.13)}px ${KF}`; g.fillText(en ? `Chapter ${i + 1}` : `제${i + 1}장`, u * .5, u * 6.2);
    g.fillStyle = ink; g.font = en ? `500 ${px(.3)}px ${EF}` : `700 ${px(.26)}px ${KF}`; g.fillText(tx.title, u * .5, u * 6.55);
    g.fillStyle = 'rgba(61,48,42,.35)'; g.fillRect(u * .5, u * 6.66, u * .7, 2);
    g.textAlign = 'right'; g.fillStyle = 'rgba(61,48,42,.82)'; g.font = en ? `italic 400 ${px(.165)}px ${EF}` : `400 ${px(.135)}px ${KF}`;
    const lines = wrapText(g, tx.line, u * 3.7), ly = s.end ? 6.05 : 6.3;
    lines.forEach((ln, k) => g.fillText(ln, u * 9.5, u * (ly + k * .21)));
    if(s.end){ g.fillStyle = ink; g.font = en ? `italic 500 ${px(.28)}px ${EF}` : `700 ${px(.24)}px ${KF}`; g.fillText(en ? '— The End —' : '— 끝 —', u * 9.5, u * 6.62); }
    g.textAlign = 'center'; g.fillStyle = 'rgba(61,48,42,.55)'; g.font = `italic 500 ${Math.round(u * .15)}px "Cormorant Garamond", Georgia, serif`;
    g.fillText(String(i * 2 + 1), u * 2.5, u * 6.9); g.fillText(String(i * 2 + 2), u * 7.5, u * 6.9);
    const L = mk(cw / 2, ch), R = mk(cw / 2, ch); L.getContext('2d').drawImage(c, 0, 0); R.getContext('2d').drawImage(c, -cw / 2, 0);
    return { L:tex(L), R:tex(R) };
  }
  function makeCover(){
    const cw = 1024, ch = 1434, c = mk(cw, ch), g = c.getContext('2d');
    g.fillStyle = D.lg(g, 0, 0, 0, ch, [[0,'#1c2748'],[1,'#0f152b']]); g.fillRect(0, 0, cw, ch);
    const r = rng(11); g.globalAlpha = .05; for(let y = 0; y < ch; y += 3){ g.fillStyle = r() < .5 ? '#fff' : '#000'; g.fillRect(0, y, cw, 1); }
    for(let x = 0; x < cw; x += 3){ g.fillStyle = r() < .5 ? '#fff' : '#000'; g.fillRect(x, 0, 1, ch); } g.globalAlpha = 1;
    g.fillStyle = D.lg(g, 0, 0, 140, 0, [[0,'rgba(0,0,0,.5)'],[1,'rgba(0,0,0,0)']]); g.fillRect(0, 0, 140, ch);
    const gold = D.lg(g, 0, 0, cw, ch, [[0,'#f3dc9a'],[.5,'#b8904a'],[1,'#e8c77e']]);
    g.strokeStyle = gold; g.lineWidth = 3; g.strokeRect(100, 90, 834, 1254); g.lineWidth = 1.2; g.strokeRect(116, 106, 802, 1222);
    g.fillStyle = gold; D.stars(g, cw, 420, 40, 12, '#e8c77e', 2.2);
    g.textAlign = 'center'; g.fillStyle = gold;
    /* 제목의 두 마침표를 작은 금빛 별로 바꿔 그림 */
    g.font = 'italic 500 250px "Cormorant Garamond", Georgia, serif'; g.textAlign = 'left';
    const wA = g.measureText('A').width, wI = g.measureText('I').width, gap = 62, x0 = 518 - (wA + wI + gap * 2) / 2;
    g.fillText('A', x0, 600); g.fillText('I', x0 + wA + gap, 600);
    D.star(g, gold, x0 + wA + gap * .42, 584, 19); D.star(g, gold, x0 + wA + gap + wI + gap * .42, 584, 19);
    g.textAlign = 'center';
    const en = LANG === 'en', EF = '"Cormorant Garamond", Georgia, serif';
    g.font = en ? `italic 500 60px ${EF}` : '400 50px "Gowun Batang", serif'; g.fillText(en ? 'The Boy Who Learned to Love' : '사랑을 배운 아이', 518, 720);
    g.fillRect(418, 760, 200, 2);
    g.font = en ? `500 30px ${EF}` : '400 26px "Gowun Batang", serif'; g.fillStyle = 'rgba(232,199,126,.85)'; g.fillText(en ? 'A Pop-up Book  ·  Fourteen Scenes' : '입체 그림책 · 열네 개의 장면', 518, 815);
    /* 옆모습의 아이가 별을 올려다보는 금박 그림 */
    g.strokeStyle = D.lg(g, 270, 0, 770, 0, [[0,'rgba(232,199,126,0)'],[.5,'rgba(232,199,126,.75)'],[1,'rgba(232,199,126,0)']]); g.lineWidth = 2;
    g.beginPath(); g.moveTo(270, 1192); g.lineTo(770, 1192); g.stroke();
    D.profileChild(g, 452, 1190, 300, q => D.lg(q, -.1, -1, .1, 0, [[0,'#f6e2a4'],[.55,'#c69f55'],[1,'#e8c77e']]));
    D.line(g, 'rgba(232,199,126,.55)', 1.5, [662, 896, 662, 966]); D.line(g, 'rgba(232,199,126,.55)', 1.5, [627, 931, 697, 931]);
    D.star(g, gold, 662, 931, 17); D.star(g, 'rgba(232,199,126,.6)', 724, 1012, 7); D.star(g, 'rgba(232,199,126,.5)', 598, 872, 5);
    g.font = en ? `italic 400 28px ${EF}` : '400 22px "Gowun Batang", serif'; g.fillStyle = 'rgba(232,199,126,.7)';
    g.fillText(en ? 'A tribute to the film A.I. (2001)' : '영화 「A.I.」(2001)에 바치는 헌정', 518, 1270);
    return tex(c);
  }
  function spreadOf(i){ return spreads[i] || (spreads[i] = makeSpread(i)); }
  function ensure(i){ if(i < 0 || i >= SC.length) return; spreadOf(i); if(!objs[i]) objs[i] = buildScene(i); }
  function prune(keep){ const k = new Set(keep);
    Object.keys(objs).forEach(i => { i = +i; if(!k.has(i) && objs[i].state === 'hidden'){ disposeScene(objs[i]); delete objs[i]; } });
    Object.keys(spreads).forEach(i => { i = +i; if(!k.has(i)){ spreads[i].L.dispose(); spreads[i].R.dispose(); delete spreads[i]; } }); }

  /* =========================================================
     빛과 분위기 전환
     ========================================================= */
  const C3 = c => new THREE.Color(c), V3 = a => new THREE.Vector3(...a);
  const COVER_LOOK = { bg:'#0a0c16', hemi:['#b8c0e0','#141624',.55], key:['#fff2dc',1.05,[4,9,6]], p1:['#ffd9a0',.9,[3,3,2],9], p2:['#8fb8ff',.5,[-2,3,2],8], dust:['#ffe8c0',4,.08,.5,.4] };
  function lookOf(l){ return { bg:C3(l.bg), fog:l.fog || 1, hs:C3(l.hemi[0]), hg:C3(l.hemi[1]), hi:l.hemi[2], kc:C3(l.key[0]), ki:l.key[1], kp:V3(l.key[2]).normalize().multiplyScalar(14),
    p1c:C3(l.p1[0]), p1i:l.p1[1], p1p:V3(l.p1[2]), p1d:l.p1[3], p2c:C3(l.p2[0]), p2i:l.p2[1], p2p:V3(l.p2[2]), p2d:l.p2[3],
    dc:C3(l.dust[0]), ds:l.dust[1], dsp:l.dust[2], dw:l.dust[3], dop:l.dust[4] }; }
  const LK = lookOf(COVER_LOOK); let LT = lookOf(COVER_LOOK);
  const tableCol = new THREE.Color();
  function updateLook(dt){
    const k = 1 - Math.exp(-dt * 1.6), n = (a, b) => a + (b - a) * k;
    LK.bg.lerp(LT.bg, k); LK.hs.lerp(LT.hs, k); LK.hg.lerp(LT.hg, k); LK.kc.lerp(LT.kc, k); LK.p1c.lerp(LT.p1c, k); LK.p2c.lerp(LT.p2c, k); LK.dc.lerp(LT.dc, k);
    LK.kp.lerp(LT.kp, k); LK.p1p.lerp(LT.p1p, k); LK.p2p.lerp(LT.p2p, k);
    ['fog','hi','ki','p1i','p1d','p2i','p2d','ds','dsp','dw','dop'].forEach(f => LK[f] = n(LK[f], LT[f]));
    scene.background.copy(LK.bg); scene.fog.color.copy(LK.bg);
    tableCol.copy(LK.bg).multiplyScalar(.6); table.material.color.copy(tableCol);
    hemi.color.copy(LK.hs); hemi.groundColor.copy(LK.hg); hemi.intensity = LK.hi;
    key.color.copy(LK.kc); key.intensity = LK.ki; key.position.copy(LK.kp);
    p1.color.copy(LK.p1c); p1.intensity = LK.p1i; p1.position.copy(LK.p1p); p1.distance = LK.p1d;
    p2.color.copy(LK.p2c); p2.intensity = LK.p2i; p2.position.copy(LK.p2p); p2.distance = LK.p2d;
    const u = pMat.uniforms; u.uColor.value.copy(LK.dc); u.uSize.value = LK.ds; u.uWob.value = LK.dw; u.uOp.value = LK.dop;
    u.uOff.value += LK.dsp * dt * (REDUCED ? .4 : 1);
  }

  /* =========================================================
     카메라
     ========================================================= */
  let camMode = 'cover', camDist = 20; const camPos = new THREE.Vector3(), camTgt = new THREE.Vector3(), mouse = { x:0, y:0, sx:0, sy:0 };
  const CAM_DIR = new THREE.Vector3(0, .7, 1).normalize();
  function camGoal(){
    const aspect = vw() / vh(), t = Math.tan(cam.fov * Math.PI / 360);
    const cover = camMode === 'cover', tgt = cover ? new THREE.Vector3(2.5, .2, .4) : new THREE.Vector3(0, 1.35, .2);
    const nw = cover ? 7.2 : (aspect < .7 ? 10.4 : 11.2), nh = cover ? 9.2 : 10.4;
    const d = Math.max(nw / 2 / (t * aspect), nh / 2 / t);
    tgt.y -= d * t * (cover ? .24 : .13);
    return { pos:tgt.clone().addScaledVector(CAM_DIR, d), tgt, d };
  }
  function updateCamera(dt, T, snap){
    const gl = camGoal(), k = snap ? 1 : 1 - Math.exp(-dt * 1.3);
    camPos.lerp(gl.pos, k); camTgt.lerp(gl.tgt, k); camDist = gl.d;
    mouse.sx += (mouse.x - mouse.sx) * (1 - Math.exp(-dt * 2)); mouse.sy += (mouse.y - mouse.sy) * (1 - Math.exp(-dt * 2));
    const drift = REDUCED ? 0 : 1;
    cam.position.set(camPos.x + (mouse.sx * .9 + Math.sin(T * .13) * .25) * drift, camPos.y + (-mouse.sy * .5 + Math.sin(T * .17) * .15) * drift, camPos.z);
    cam.lookAt(camTgt);
    scene.fog.near = camDist - 2 + 4 * LK.fog; scene.fog.far = camDist + 30 * LK.fog;
  }
  function resize(){ const w = vw(), h = vh(); if(renderer) renderer.setSize(w, h, false);
    else { canvas.width = Math.round(w * ratio); canvas.height = Math.round(h * ratio); }
    cam.aspect = w / h; cam.updateProjectionMatrix(); pMat.uniforms.uPR.value = ratio; }
  const onMove = e => { if(e.pointerType === 'mouse'){ const r = root.getBoundingClientRect(); mouse.x = (e.clientX - r.left) / Math.max(1, r.width) * 2 - 1; mouse.y = (e.clientY - r.top) / Math.max(1, r.height) * 2 - 1; } };
  root.addEventListener('pointermove', onMove);

  /* =========================================================
     소리: 배경음악과 효과음 (Web Audio로 합성) — 원본 audio.js
     ========================================================= */
  const MODES = { major:[0,2,4,5,7,9,11], minor:[0,2,3,5,7,8,10], dorian:[0,2,3,5,7,9,10], lydian:[0,2,4,6,7,9,11], mixolydian:[0,2,4,5,7,9,10] };
  const dm = (m, d) => { const sc = MODES[m.mode], o = Math.floor(d / 7); return m.root + sc[((d % 7) + 7) % 7] + 12 * o; };
  const mtof = m => 440 * Math.pow(2, (m - 69) / 12);
  const Aud = {
    ctx:null, on:true, duckOn:false,
    /* 아카이브: 공유 컨텍스트(opt.audio)를 쓰고 압축기 뒤를 공통 출력단(opt.output)으로 보낸다 */
    init(){
      if(this.ctx) return;
      const c = this.ctx = opt.audio;
      const comp = this.comp = c.createDynamicsCompressor(); comp.threshold.value = -20; comp.knee.value = 18; comp.ratio.value = 3.5; comp.attack.value = .01; comp.release.value = .35;
      this.master = c.createGain(); this.master.gain.value = .85; this.master.connect(comp); comp.connect(opt.output);
      this.rev = c.createConvolver(); this.rev.buffer = this.impulse(4.2, 2.4); const rv = c.createGain(); rv.gain.value = .8; this.rev.connect(rv); rv.connect(this.master);
      this.bus();
      this.fx = c.createGain(); this.fx.gain.value = .7; this.fx.connect(this.master); const fs = c.createGain(); fs.gain.value = .35; this.fx.connect(fs); fs.connect(this.rev);
      const n = c.sampleRate * 2, b = c.createBuffer(1, n, c.sampleRate), d = b.getChannelData(0); for(let i = 0; i < n; i++) d[i] = Math.random() * 2 - 1; this.noise = b;
      this.level();
    },
    /* 음악 버스. 원본 init()의 음악 줄을 떼어 냈다. 정지할 때(cut) 새 버스로 갈아 끼워 이미 예약된 음을 끊는다 */
    bus(){ const c = this.ctx; this.mus = c.createGain(); this.mus.gain.value = 0; this.mus.connect(this.master); const ms = this.ms = c.createGain(); ms.gain.value = .65; this.mus.connect(ms); ms.connect(this.rev); },
    cut(){ if(!this.ctx) return; const m = this.mus, ms = this.ms, now = this.ctx.currentTime;
      m.gain.cancelScheduledValues(now); m.gain.setTargetAtTime(0, now, .04); setTimeout(() => { m.disconnect(); ms.disconnect(); }, 400); this.bus(); },
    impulse(sec, decay){ const c = this.ctx, n = Math.floor(c.sampleRate * sec), b = c.createBuffer(2, n, c.sampleRate);
      for(let ch = 0; ch < 2; ch++){ const d = b.getChannelData(ch); for(let i = 0; i < n; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / n, decay); } return b; },
    level(){ if(!this.ctx) return; const v = this.on && Music.run ? (this.duckOn ? .26 : .5) : 0; this.mus.gain.setTargetAtTime(v, this.ctx.currentTime, .7); },
    duck(b){ this.duckOn = b; this.level(); },
    setOn(b){ this.on = b; this.level(); }
  };
  const Music = {
    mood:null, nextBar:0, nextNote:0, barIdx:0, md:9, deg:0, timer:null,
    /* 아카이브: 재생 중(run)일 때만 음을 예약한다 */
    run:false,
    start(m){ if(!Aud.ctx) return; this.mood = m; if(!this.run) return; const t = Aud.ctx.currentTime + .1; this.nextBar = t; this.nextNote = t + 1.6;
      if(!this.timer) this.timer = setInterval(() => this.tick(), 120); },
    setMood(m){ if(!Aud.ctx) return; if(!this.mood || !this.run){ this.start(m); return; } this.mood = m; this.barIdx = 0; this.nextBar = Math.min(this.nextBar, Aud.ctx.currentTime + .4); },
    resume(){ this.run = true; this.start(this.mood || SC[0].mood); Aud.level(); },
    halt(){ this.run = false; clearInterval(this.timer); this.timer = null; Aud.cut(); },
    tick(){ const c = Aud.ctx; if(!c || !this.mood) return; const now = c.currentTime;
      if(this.nextBar < now - 2) this.nextBar = now + .1; if(this.nextNote < now - 2) this.nextNote = now + .2;
      while(this.nextBar < now + 1.2){ this.bar(this.nextBar); this.nextBar += this.mood.bar; }
      while(this.nextNote < now + 1.2){ this.note(this.nextNote); this.nextNote += this.mood.beat * (Math.random() < .22 ? 2 : 1); } },
    bar(t){ const m = this.mood, deg = m.prog[this.barIdx++ % m.prog.length]; this.deg = deg; const dur = m.bar + 3.6;
      [deg, deg + 2, deg + 4, deg + 6].forEach((d, i) => this.pad(t + i * .05, dm(m, d) + 12, dur, .03 - i * .004, m.bright));
      this.bass(t, dm(m, deg) - 12, dur); },
    pad(t, midi, dur, vol, cut){ const c = Aud.ctx, f = mtof(midi), g = c.createGain(), lp = c.createBiquadFilter();
      lp.type = 'lowpass'; lp.frequency.value = cut; lp.Q.value = .5;
      g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(vol, t + 2.4); g.gain.setValueAtTime(vol, t + dur - 3.2); g.gain.linearRampToValueAtTime(0, t + dur);
      [[-7,'sawtooth',1],[7,'sawtooth',1],[0,'triangle',.5]].forEach(([dt, ty, mul]) => { const o = c.createOscillator(); o.type = ty; o.frequency.value = f * mul; o.detune.value = dt; o.connect(lp); o.start(t); o.stop(t + dur + .05); });
      lp.connect(g); g.connect(Aud.mus); },
    bass(t, midi, dur){ const c = Aud.ctx, g = c.createGain(), o = c.createOscillator(); o.type = 'sine'; o.frequency.value = mtof(midi);
      g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(.07, t + 1.6); g.gain.setValueAtTime(.07, t + dur - 3); g.gain.linearRampToValueAtTime(0, t + dur);
      o.connect(g); g.connect(Aud.mus); o.start(t); o.stop(t + dur + .05); },
    note(t){ const m = this.mood; if(Math.random() < m.rest) return;
      const chord = [this.deg, this.deg + 2, this.deg + 4].map(d => ((d % 7) + 7) % 7);
      for(let k = 0; k < 4; k++){ this.md += [-2,-1,-1,1,1,2,0,3,-3][Math.floor(Math.random() * 9)]; this.md = Math.max(7, Math.min(16, this.md));
        if(chord.includes(((this.md % 7) + 7) % 7) || Math.random() < .3) break; }
      this.box(t, dm(m, this.md) + 12, .07);
      if(Math.random() < .12) this.box(t + m.beat * .5, dm(m, this.md + 2) + 12, .04); },
    box(t, midi, vol){ const c = Aud.ctx, f = mtof(midi), g = c.createGain(), o = c.createOscillator(), o2 = c.createOscillator(), g2 = c.createGain(), out = c.createGain();
      o.type = 'sine'; o.frequency.value = f; o2.type = 'sine'; o2.frequency.value = f * 4.01;
      g.gain.setValueAtTime(.0001, t); g.gain.exponentialRampToValueAtTime(vol, t + .006); g.gain.exponentialRampToValueAtTime(.0001, t + 2.8);
      g2.gain.setValueAtTime(.0001, t); g2.gain.exponentialRampToValueAtTime(vol * .3, t + .004); g2.gain.exponentialRampToValueAtTime(.0001, t + .5);
      o.connect(g); o2.connect(g2); g.connect(out); g2.connect(out);
      if(c.createStereoPanner){ const p = c.createStereoPanner(); p.pan.value = (Math.random() - .5) * .7; out.connect(p); p.connect(Aud.mus); } else out.connect(Aud.mus);
      o.start(t); o2.start(t); o.stop(t + 2.9); o2.stop(t + .6); }
  };
  /* 아카이브: 탐색으로 장면을 바로 놓을 때(quiet)와 정지 중에는 효과음을 내지 않는다 */
  const Sfx = {
    noise(t, dur, type, f0, f1, vol, q){ const c = Aud.ctx, s = c.createBufferSource(), f = c.createBiquadFilter(), g = c.createGain();
      s.buffer = Aud.noise; f.type = type; f.Q.value = q || .7; f.frequency.setValueAtTime(f0, t); if(f1) f.frequency.exponentialRampToValueAtTime(f1, t + dur * .45);
      g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(vol, t + dur * .18); g.gain.linearRampToValueAtTime(0, t + dur);
      s.connect(f); f.connect(g); g.connect(Aud.fx); s.start(t, Math.random() * .8); s.stop(t + dur + .05); },
    turn(){ if(!Aud.ctx || quiet) return; const t = Aud.ctx.currentTime + .02; this.noise(t, 1.3, 'bandpass', 700, 2600, .3, .7); this.noise(t + .2, .5, 'highpass', 3000, 0, .06); },
    land(){ if(!Aud.ctx || quiet) return; this.noise(Aud.ctx.currentTime + .01, .28, 'lowpass', 420, 0, .35, .5); },
    pop(){ if(!Aud.ctx || !Music.mood || quiet) return; const t = Aud.ctx.currentTime + .05, m = Music.mood;
      this.noise(t, .16, 'highpass', 1800, 0, .1); [0, 2, 4, 7].forEach((d, i) => Music.box(t + .12 + i * .09, dm(m, Music.deg + d) + 24, .045)); },
    chime(){ if(!Aud.ctx || !Music.mood || quiet) return; Music.box(Aud.ctx.currentTime + .02, dm(Music.mood, Music.deg + 7 + Math.floor(Math.random() * 5)) + 24, .06); }
  };

  /* =========================================================
     낭독: Web Speech API 여성 목소리 — 원본 narration.js
     (브라우저가 직접 소리 내므로 공통 출력단을 거치지 않는다)
     ========================================================= */
  const Narr = {
    supported:'speechSynthesis' in window && 'SpeechSynthesisUtterance' in window,
    on:true, vc:{}, pc:{}, token:0, timer:null, utts:[],
    /* 언어별로 여성 목소리만 고른다. 남성 목소리밖에 없으면 자막으로 대신한다. */
    VOICES:{
      ko:{ lang:/^ko/i, name:/korean|한국/i, male:/InJoon|Hyunsu|Gook|Bong|Jinho|Minjun|Hyunwoo|\bMale\b|남성|SMTm/i,
           pref:[/SunHi/i, /Heami/i, /Yuna/i, /Google.*(한국|Korean)/i, /Sora|Seoyeon|Jimin|Yujin|Hyejin|Hana|Sumi|Female|여성|SMTf/i] },
      en:{ lang:/^en/i, name:/^$/, male:/David|Mark|Guy|Ryan|Christopher|Eric|Roger|Steffan|Daniel|\bAlex\b|Fred|\bTom\b|Aaron|Arthur|Andrew|Brian|George|Thomas|Oliver|Rishi|\bMale\b/i,
           pref:[/Aria/i, /Jenny/i, /Sonia/i, /Libby/i, /Michelle/i, /\bAna\b/i, /Emma/i, /Samantha/i, /Google US English/i, /Google UK English Female/i, /Zira/i,
                 /Karen|Moira|Tessa|Serena|Victoria|Allison|Ava|Susan|Hazel|Natasha|Clara|Female/i] }
    },
    pick(L){
      L = L || LANG; if(!this.supported) return null; if(this.vc[L]) return this.vc[L];
      const cfg = this.VOICES[L], list = speechSynthesis.getVoices().filter(v => cfg.lang.test(v.lang) || cfg.name.test(v.name)); if(!list.length) return null;
      for(const re of cfg.pref){ const v = list.find(v => re.test(v.name) && !cfg.male.test(v.name)); if(v){ this.vc[L] = v; this.pc[L] = 1.02; return v; } }
      const v = list.find(v => !cfg.male.test(v.name)); if(v){ this.vc[L] = v; this.pc[L] = 1.1; return v; }
      return null;
    },
    prime(){ if(!this.supported) return; try { const u = new SpeechSynthesisUtterance(' '); u.volume = 0; speechSynthesis.speak(u); } catch(e){} },
    stop(){ this.token++; clearTimeout(this.timer); let busy = false;
      if(this.supported) try { busy = speechSynthesis.speaking || speechSynthesis.pending; if(busy) speechSynthesis.cancel(); } catch(e){}
      Aud.duck(false); return busy; },
    /* 아카이브: 원본 play()에서 한 줄을 읽는 부분. 줄 순서와 줄 사이 쉼은 재생기의 시간표가 맡는다.
       목소리가 없거나 낭독을 껐으면 false(자막만). 읽으면 true이고, 다 읽으면(오류·안전 시간 포함) done을 부른다.
       읽는 동안 줄인 음악은 그 장의 낭독이 끝날 때(stop) 되돌린다 — 원본처럼 줄 사이에서는 줄인 채로 둔다. */
    say(line, done){
      const wasBusy = this.stop(), tok = this.token;
      const v = this.on ? this.pick() : null, en = LANG === 'en';
      if(!v) return false;
      let fired = false; const fin = () => { if(fired || tok !== this.token) return; fired = true; clearTimeout(this.timer); done(); };
      const speak = () => {
        if(tok !== this.token) return;
        const u = new SpeechSynthesisUtterance(line); u.voice = v; u.lang = v.lang; u.rate = en ? .82 : .84; u.pitch = this.pc[LANG] || 1; u.volume = 1;
        u.onend = fin; u.onerror = fin; this.utts.push(u); if(this.utts.length > 30) this.utts.splice(0, 15);
        Aud.duck(true); try { speechSynthesis.resume(); speechSynthesis.speak(u); } catch(e){ fin(); }
        this.timer = setTimeout(fin, 4000 + line.length * (en ? 130 : 270));
      };
      /* 방금 cancel()한 직후 곧바로 speak()하면 첫 문장이 버려지는 브라우저가 있어 잠깐 기다린다 */
      if(wasBusy) this.timer = setTimeout(speak, 180); else speak();
      return true;
    }
  };
  const onVoices = () => { Narr.pick('ko'); Narr.pick('en'); };
  if(Narr.supported){ speechSynthesis.addEventListener('voiceschanged', onVoices); onVoices(); }

  /* =========================================================
     책장 넘기기 제어 — 원본 main.js
     ========================================================= */
  const ui = { cap:$('.wai-caption p'), no:$('.wai-chap .no'), ti:$('.wai-chap .ti'), note:$('.wai-note'), loading:$('.wai-loading') };
  const ST = { cur:-1, busy:false, turn:null };
  let capTimer = null, noteTimer = null;

  function setCaption(t){ ui.cap.classList.add('out'); clearTimeout(capTimer); capTimer = setTimeout(() => { ui.cap.textContent = t; if(t) ui.cap.classList.remove('out'); }, REDUCED ? 0 : 320); }
  function setChapter(i){ ui.no.textContent = `${String(i + 1).padStart(2, '0')} / ${SC.length}`; ui.ti.textContent = TX(i).title; }

  /* to === -1 은 책을 덮고 표지로 돌아가는 넘김. 넘기는 중이면 false */
  function go(to){
    if(ST.busy || to === ST.cur || to < -1 || to >= SC.length) return false;
    Narr.stop(); setCaption('');
    const from = ST.cur, fwd = to > from, toCover = to < 0;
    ensure(toCover ? 0 : to);
    if(from >= 0 && objs[from]) foldScene(objs[from]);
    if(from >= 0 && !toCover){
      setMap(leafFrontMat, fwd ? spreadOf(from).R : spreadOf(to).R);
      setMap(leafBackMat, fwd ? spreadOf(to).L : spreadOf(from).L);
    }
    ST.turn = { t:0, fwd, from, to, started:false, landed:false, rose:false };
    ST.busy = true; camMode = toCover ? 'cover' : 'open';
    if(toCover){ LT = lookOf(COVER_LOOK); root.classList.add('closing'); }
    else { if(from < 0) root.classList.add('open'); LT = lookOf(SC[to].look); Music.setMood(SC[to].mood); setChapter(to); }
    return true;
  }
  function updateTurn(dt){
    const T = ST.turn; T.t += dt;
    const L0 = T.from < 0 ? .2 : (REDUCED ? .3 : .55), LD = REDUCED ? .6 : 1.45;
    const p = clamp((T.t - L0) / LD);
    const cover = T.from < 0 || T.to < 0;  /* 표지를 여닫을 때는 책장 대신 양장 앞표지가 돈다 */
    if(T.t >= L0 && !T.started){ T.started = true; showLeaf(!cover); Sfx.turn();
      if(T.fwd) setMap(pageMatR, spreadOf(T.to).R);
      if(T.to >= 0 && (T.from < 0 || !T.fwd)) setMap(pageMatL, spreadOf(T.to).L); }
    if(!T.started) return;
    const e = ease(p), theta = T.fwd ? Math.PI * e : Math.PI * (1 - e);
    if(cover) setCover(theta); else setLeaf(theta, (T.fwd ? -1 : 1) * .75 * Math.sin(theta));
    if(T.to >= 0 && p >= .86 && !T.rose){ T.rose = true; riseScene(objs[T.to]); Sfx.pop(); }
    if(p >= 1 && !T.landed){ T.landed = true; Sfx.land(); showLeaf(false);
      if(T.to < 0) setMap(pageMatR, spreadOf(0).R);
      else if(T.fwd) setMap(pageMatL, spreadOf(T.to).L); else setMap(pageMatR, spreadOf(T.to).R); }
    if(T.landed && T.t > L0 + LD + .25){
      ST.cur = T.to; ST.busy = false; ST.turn = null;
      const c = ST.cur;
      if(c < 0){ prune([0, 1]); root.classList.remove('open', 'closing'); applyPendingLang(); return; }
      prune([c - 1, c, c + 1]);
      later(() => { if(ST.cur === c){ ensure(c + 1); ensure(c - 1); } }, 3200);
      applyPendingLang();
    }
  }
  /* 아카이브: 탐색하면 넘기는 동작 없이 그 장(to)이 다 펼쳐진 모습, 또는 덮인 표지(-1)로 바로 놓는다. 소리는 내지 않는다 */
  function snap(to){
    quiet = true;
    Narr.stop(); clearTimeout(capTimer); ui.cap.textContent = ''; ui.cap.classList.add('out');
    ST.turn = null; ST.busy = false; showLeaf(false);
    Object.values(objs).forEach(o => { if(o.i !== to){ o.state = 'hidden'; o.grp.visible = false; } });
    if(to < 0){
      ST.cur = -1; camMode = 'cover'; LT = lookOf(COVER_LOOK); Music.setMood(SC[0].mood);
      setCover(0); ensure(0); setMap(pageMatR, spreadOf(0).R);
      root.classList.remove('open', 'closing');
      prune([0, 1]);
    } else {
      ST.cur = to; camMode = 'open'; LT = lookOf(SC[to].look); Music.setMood(SC[to].mood);
      ensure(to); setCover(Math.PI);
      setMap(pageMatL, spreadOf(to).L); setMap(pageMatR, spreadOf(to).R);
      const o = objs[to]; if(o.state === 'hidden' || o.state === 'folding') riseScene(o); updateScene(o, 30, T);
      setChapter(to); root.classList.add('open'); root.classList.remove('closing');
      prune([to - 1, to, to + 1]);
      later(() => { if(ST.cur === to){ ensure(to + 1); ensure(to - 1); } }, 1200);
    }
    updateLook(30); updateCamera(0, T, true);
    quiet = false;
  }
  function showNote(t){ ui.note.textContent = t; ui.note.hidden = false; clearTimeout(noteTimer); noteTimer = setTimeout(() => ui.note.hidden = true, 6500); }
  function voiceCheck(){ if(!Narr.supported) showNote(UI[LANG].noSpeech); else if(Narr.on && !Narr.pick()) showNote(UI[LANG].noVoice); else ui.note.hidden = true; }

  /* ---------- 한국어 ⇄ English ---------- */
  let pendingLang = null;
  function applyTexts(){
    const t = UI[LANG];
    root.lang = LANG; root.classList.toggle('en', LANG === 'en');
    root.querySelectorAll('[data-t]').forEach(el => { el.textContent = t[el.dataset.t]; });
    if(ST.cur >= 0) setChapter(ST.cur);
  }
  function rebuildTextures(){
    if(coverTex){ coverTex.dispose(); coverTex = makeCover(); setMap(coverTopMat, coverTex); }
    Object.keys(spreads).forEach(k => { spreads[k].L.dispose(); spreads[k].R.dispose(); delete spreads[k]; });
    if(ST.cur < 0) setMap(pageMatR, spreadOf(0).R);
    else { setMap(pageMatL, spreadOf(ST.cur).L); setMap(pageMatR, spreadOf(ST.cur).R); }
  }
  /* 넘기는 중에는 원본처럼 넘김이 끝난 뒤에 바꾼다 */
  function setLang(l){
    if(ST.busy){ pendingLang = l; return; }
    LANG = l; try { localStorage.setItem('ai-popup-lang', l); } catch(e){}
    applyTexts(); if(coverTex) rebuildTextures();
  }
  function applyPendingLang(){ if(!pendingLang) return false; const l = pendingLang; pendingLang = null; if(l !== LANG){ setLang(l); return true; } return false; }

  /* ---------- 입력: 좌우로 쓸어 넘기기 ---------- */
  let down = null;
  const onDown = e => { down = { x:e.clientX, y:e.clientY, t:performance.now() }; };
  const onUp = e => { if(!down || ST.cur < 0) return; const dx = e.clientX - down.x, dy = e.clientY - down.y; down = null;
    if(Math.abs(dx) > 50 && Math.abs(dx) > Math.abs(dy)) opt.onSwipe?.(dx < 0 ? 1 : -1); };
  canvas.addEventListener('pointerdown', onDown);
  canvas.addEventListener('pointerup', onUp);

  /* =========================================================
     시작
     ========================================================= */
  let coverTex = null;
  let T = 0;
  function tick(dt){
    T += dt;
    if(ST.turn) updateTurn(dt);
    for(const k in objs) updateScene(objs[k], dt, T);
    updateLook(dt); updateCamera(dt, T, false);
    pMat.uniforms.uTime.value = T;
  }
  function render(){
    if(renderer) renderer.render(scene, cam);
    else drawBook(canvas, cam, { book, pageL, pageR, coverBoard, coverHinge, coverTex, leafF, leafB, objs, LK, T });
  }
  async function boot(){
    applyTexts();
    const sample = SC.map(s => s.title + s.line).join('') + '제장끝사랑을배운아이입체그림책열네개의장면영화에바치는헌정「」()·—0123456789';
    const enSample = EN.map(s => s.title + s.line).join('') + 'A.I. Chapter The End Pop-up Book Fourteen Scenes 0123456789 —·()';
    try { await Promise.race([ Promise.all([
        document.fonts.load('400 40px "Gowun Batang"', sample), document.fonts.load('700 40px "Gowun Batang"', sample),
        document.fonts.load('italic 500 80px "Cormorant Garamond"', enSample), document.fonts.load('500 80px "Cormorant Garamond"', enSample),
        document.fonts.load('italic 400 80px "Cormorant Garamond"', enSample) ]),
      new Promise(r => setTimeout(r, 4000)) ]); } catch(e){}
    if(disposed) return;
    resize();
    Aud.init();
    coverTex = makeCover();
    ensure(0);
    setMap(coverTopMat, coverTex); setMap(pageMatR, spreadOf(0).R);
    setLeaf(0, 0); showLeaf(false); setCover(0);
    updateLook(1); updateCamera(0, 0, true);
    render();
    ui.loading.classList.add('gone');
    later(() => ensure(1), 600);
  }

  return {
    ready: boot(),
    tick(dt, silent){ quiet = !!silent; tick(dt); quiet = false; },
    render(){ if(!disposed) render(); },
    resize(){ if(!disposed && coverTex){ resize(); updateCamera(0, T, true); } },
    go, snap,
    busy: () => ST.busy,
    current: () => ST.cur,
    lang: () => LANG,
    pendingLang: () => pendingLang,
    setLang,
    line: (i, k) => TX(i).narr[k] || '',
    title: i => TX(i).title,
    caption(t){ setCaption(t); },
    say: (line, done) => Narr.say(line, done),
    stopVoice(){ Narr.stop(); },
    prime(){ Narr.prime(); },
    voiceCheck,
    voice: () => Narr.on,
    setVoice(on){ Narr.on = on; if(!on) Narr.stop(); },
    music: () => Aud.on,
    setMusic(on){ Aud.setOn(on); },
    resumeMusic(){ Music.resume(); },
    haltMusic(){ Music.halt(); },
    dispose(){
      if(disposed) return;
      disposed = true;
      timers.forEach(clearTimeout); timers.clear(); clearTimeout(capTimer); clearTimeout(noteTimer);
      Music.run = false; clearInterval(Music.timer); Music.timer = null;
      Narr.stop();
      if(Narr.supported) speechSynthesis.removeEventListener('voiceschanged', onVoices);
      if(Aud.comp){ Aud.comp.disconnect(); Aud.master.disconnect(); }
      root.removeEventListener('pointermove', onMove);
      canvas.removeEventListener('pointerdown', onDown);
      canvas.removeEventListener('pointerup', onUp);
      Object.keys(objs).forEach(k => { disposeScene(objs[k]); delete objs[k]; });
      Object.keys(spreads).forEach(k => { spreads[k].L.dispose(); spreads[k].R.dispose(); delete spreads[k]; });
      if(coverTex) coverTex.dispose();
      scene.traverse(n => { if(n.geometry) n.geometry.dispose();
        const ms = Array.isArray(n.material) ? n.material : n.material ? [n.material] : [];
        ms.forEach(m => { if(m.map) m.map.dispose(); m.dispose(); }); });
      glowTex.dispose(); beamTex.dispose(); endpaperTex.dispose(); leafBackGeo.dispose();
      renderer?.dispose();
      renderer?.forceContextLoss();
    }
  };
}
