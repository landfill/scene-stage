import * as T from 'three';
import { Show } from './engine.js';
window.T = T;
import { warpPerson, useShape, CLEAN, FLAT } from './paint/warp.js';
import { person2d, stage2d, post2d, PIANIST } from './paint/flat2d.js';
import { cleanPerson } from './paint/clean.js';
import { paintPerson } from './paint/material.js';
const q = new URLSearchParams(location.search);
const cv = document.getElementById('cv');
const r = new T.WebGLRenderer({ canvas: cv, antialias: false, preserveDrawingBuffer: true });
const show = new Show(r);
window.show = show;
const W = +(q.get('w') || 1280), H = +(q.get('h') || 720);
r.setPixelRatio(1); r.setSize(W, H, false);
(async () => {
  await show.load('orig/assets/', { samples: 4, shadow: 2048, aniso: 4, packed: true });
  if (q.get('flat')) { useShape(FLAT); warpPerson(show.people[0], T); person2d(show, 0, T, r, PIANIST); stage2d(show, T); post2d(show, T, r); }
  if (q.get('clean')) { useShape(CLEAN); warpPerson(show.people[0], T); await cleanPerson(show, 0, T, r, q); }
  if (q.get('warp')) warpPerson(show.people[0], T);
  if (q.get('paint')) await paintPerson(show, 0, T, r, q);
  show.post.size(W, H); show.post.dof = !q.get('flat');
  window.shot = (t, cam) => {
    show.update(t);
    show.post.fade = 1;
    if (cam) { const c = show.cam; c.position.set(...cam.p); c.fov = cam.f; c.aspect = W / H; c.lookAt(...cam.t); c.updateProjectionMatrix(); show.post.focus = cam.foc ?? c.position.distanceTo(new T.Vector3(...cam.t)); show.post.aperture = cam.ap ?? 0.008; }
    else show.direct(t, W / H);
    show.render(t);
  };
  
  // 무표정 두상: 피아니스트의 머리 부분만 기본 자세로 복제해 중립 조명에서 본다
  window.head = (view, opt = {}) => {
    const P = show.people[0];
    if (!window.hs) {
      const s = new T.Scene(); s.background = new T.Color(opt.bg || '#6a6f78');
      const k = new T.DirectionalLight('#fff', 2.6); k.position.set(-1.5, 2.6, 2.2); s.add(k);
      const f = new T.DirectionalLight('#a9c4ff', 1.0); f.position.set(2, .6, .6); s.add(f); s.add(new T.HemisphereLight('#fff', '#667', 1.0));
      window.hs = s; window.hc = new T.PerspectiveCamera(24, W / H, .01, 20); window.hm = [];
      const all = []; P.root.traverse((m) => m.isSkinnedMesh && all.push(m)); for (const m of all) { const n = m.name; if (n === 'shadow' || !m.visible) continue; const c = new T.Mesh(m.geometry, m.material); c.morphTargetInfluences = (m.morphTargetInfluences || []).map(() => 0); if (c.morphTargetInfluences && window.bias) for (const [k, v] of Object.entries(window.bias)) { const i = window.morphIx?.[n]?.[k]; if (i !== undefined) c.morphTargetInfluences[i] = v; }; c.name = n; s.add(c); window.hm.push(c); }
    }
    const a = view * Math.PI / 180, d = opt.d || 1.0, y = opt.y ?? 1.56;
    window.hc.position.set(Math.sin(a) * d, y + (opt.h || 0), Math.cos(a) * d + .02); window.hc.lookAt(opt.x || 0, y, .02);
    r.setRenderTarget(null); r.toneMapping = T.ACESFilmicToneMapping; const oc = r.outputColorSpace; r.outputColorSpace = T.SRGBColorSpace; r.render(window.hs, window.hc); r.outputColorSpace = oc; r.toneMapping = T.NoToneMapping;
  };
  window.vcam = (k) => { const L = (a, b) => a.map((v, i) => v + (b[i] - v) * k); return { p: L([-1.72, 1.40, 1.10], [-1.98, 1.36, 0.86]), t: L([-2.62, 1.02, 0.14], [-2.60, 1.00, 0.14]), f: 32, ap: 0.006 }; };
  window.where = (t) => { show.update(t); const h = show.people[0].bones.head; h.updateWorldMatrix(true, false); const p = new T.Vector3().setFromMatrixPosition(h.matrixWorld), z = new T.Vector3(0, 0, 1).transformDirection(h.matrixWorld), w = n => { const b = show.people[0].bones[n]; b.updateWorldMatrix(true, false); return new T.Vector3().setFromMatrixPosition(b.matrixWorld).toArray().map(x => +x.toFixed(3)); }; return [t, p.toArray().map(x => +x.toFixed(3)), z.toArray().map(x => +x.toFixed(2)), w('wrist.L'), w('wrist.R')]; };
  window.ready = true;
})().catch((e) => { console.error(e.stack || e); window.fail = String(e.stack || e); });
