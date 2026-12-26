// 연주자 다섯. 뼈대와 표정 모프는 원본 그대로이고, 겉모습은 2D로 다시 칠했다.
// 인물 파일(public/christmas-trio/*.bin)과 얼굴·손 그림(*.webp)은 scripts/bake-christmas-trio.mjs가 만든다.
// Rain Rig, Snow Rig © Blender Foundation | studio.blender.org, CC BY 4.0. 얼굴, 의상, 재질을 고쳤다.
import * as T from 'three';
import { FlatMaterial, LINE, outline } from './flat.js';
import { Reader } from './pack.js';
import { CAST } from './cast.js';

const HAIR = /^(hairshell|bun|wisp|hair|hair_main|hair_strand|braid|scalp)$/;
const PLAIN = { mouth: '#5a1522', gum_upper: '#a33a48', gum_lower: '#a33a48', tongue: '#c8505a', teeth_upper: '#fff6ea', teeth_lower: '#fff6ea', pearl: '#fff2e0', pin: '#fff2e0', ear1: '#e8ad45', 'ear-1': '#e8ad45', ear21: '#d8283a', 'ear2-1': '#d8283a', lash: LINE };
const NO_LINE = /^(eyes|cornea|lash|mouth|gum|teeth|tongue|scalp|button|glasses|clip|placket|brow$)/;
const HEAD_KEY = { pianist: [0.3, 0.42, 0.85], vibist: [-0.25, 0.42, 0.88] };

/** 흰자·홍채: 눈동자는 원본 안구의 텍스처 자리에 맞춘다 */
function eyeTexture(iris, cx, cy) {
  const c = document.createElement('canvas');
  c.width = c.height = 512;
  const x = c.getContext('2d'), disc = (r, color) => { x.fillStyle = color; x.beginPath(); x.arc(cx, cy, r, 0, 7); x.fill(); };
  x.scale(0.5, 0.5);
  x.fillStyle = '#fff6ea';
  x.fillRect(0, 0, 1024, 1024);
  disc(124, '#2a1420');
  disc(104, iris);
  x.save();
  x.beginPath();
  x.arc(cx, cy, 104, 0, 7);
  x.clip();
  x.fillStyle = 'rgba(30,10,20,.45)';
  x.fillRect(0, cy - 124, 1024, 95);
  x.restore();
  disc(56, '#160810');
  const t = new T.CanvasTexture(c);
  t.colorSpace = T.SRGBColorSpace;
  t.wrapS = t.wrapT = T.RepeatWrapping;
  t.anisotropy = 4;
  return t;
}
/** 눈동자와 반짝임. 시선 모프를 그대로 따라간다 */
const pupil = (center, radius) => new T.ShaderMaterial({
  transparent: true, depthWrite: false, uniforms: { C: { value: new T.Vector3(...center) }, R: { value: radius } },
  vertexShader: '#include <common>\n#include <morphtarget_pars_vertex>\n#include <skinning_pars_vertex>\nvarying vec3 q;void main(){q=position;vec3 objectNormal=normal;\n#include <skinbase_vertex>\n#include <begin_vertex>\n#include <morphtarget_vertex>\n#include <skinning_vertex>\n#include <project_vertex>\n}',
  fragmentShader: 'varying vec3 q;uniform vec3 C;uniform float R;void main(){if(q.z<C.z-.012)discard;vec2 d=vec2(q.x-sign(q.x)*C.x,q.y-C.y)/R;float p=1.-smoothstep(.43,.47,length(d)),h=1.-smoothstep(.93,1.,length((d-vec2(-.30,.36))/.24)),a=max(p,h);if(a<.01)discard;gl_FragColor=vec4(mix(vec3(.012,.004,.008),vec3(1.),h),a);}',
});

const unzip = async (r) => new Uint8Array(await new Response(r.body.pipeThrough(new DecompressionStream('gzip'))).arrayBuffer());
const get = async (url) => { const r = await fetch(url); if (!r.ok) throw new Error('인물 파일을 불러오지 못했습니다.'); return r; };

async function loadPerson(base, name, paint, anisotropy) {
  const all = await get(`${base}${name}.bin`).then(unzip);
  // 앞 4바이트는 설명(JSON)의 길이
  const size = new DataView(all.buffer).getUint32(0, true), info = JSON.parse(new TextDecoder().decode(all.subarray(4, 4 + size))), data = new Reader(all.subarray(4 + size));
  const C = CAST[name], gain = { value: 1 }, root = new T.Group(), bones = {}, head = {}, tail = {}, list = [];
  root.name = name;
  for (const [b, , h, t] of info.bones) { const o = new T.Bone(); o.name = b; bones[b] = o; head[b] = new T.Vector3(...h); tail[b] = new T.Vector3(...t); list.push(o); }
  for (const [b, parent] of info.bones) { if (parent) { bones[parent].add(bones[b]); bones[b].position.copy(head[b]).sub(head[parent]); } else { root.add(bones[b]); bones[b].position.copy(head[b]); } }
  root.updateMatrixWorld(true);
  const skeleton = new T.Skeleton(list, list.map((b) => new T.Matrix4().makeTranslation(-head[b.name].x, -head[b.name].y, -head[b.name].z)));
  const meshes = {}, faces = [], sphere = new T.Sphere(new T.Vector3(), 1.25);
  const picture = Object.fromEntries(['head', 'hands', 'body'].filter((n) => info.pictures.includes(n)).map((n) => [n, paint(`${base}${name}-${n}.webp`, anisotropy)]));

  const material = (m) => {
    const n = m.name, cut = m.cut, base2 = { gain, cut, edge: false };
    if (picture[n]) { const a = new T.Color(C.skin), b = new T.Color(C.shade), f = new FlatMaterial({ ...base2, map: picture[n], smooth: n === 'head', key: n === 'head' ? HEAD_KEY[name] ?? [-0.1, 0.42, 0.9] : [0.05, 0.62, 0.72], th: n === 'head' ? -0.22 : n === 'body' ? -0.34 : -0.12 }); f.uniforms.S.value.setRGB(b.r / a.r, b.g / a.g, b.b / a.b); return f; }
    if (n === 'eyes') return new FlatMaterial({ ...base2, map: eyeTexture(C.iris, C.rig === 'rain' ? 462 : 470, C.rig === 'rain' ? 555 : 552), shade: '#fff', side: T.DoubleSide, hollow: true, th: -2 });
    if (n === 'cornea') return pupil(info.iris.C, info.iris.R);
    if (HAIR.test(n)) return new FlatMaterial({ ...base2, color: C.hair, shade: C.hairShade, ring: m.tng, ringColor: C.ring, side: T.DoubleSide, th: n === 'braid' || n === 'hair' ? 0.15 : -0.1 });
    if (n === 'brow') return new FlatMaterial({ ...base2, color: C.brow, shade: C.brow });
    if (PLAIN[n]) return new FlatMaterial({ ...base2, color: PLAIN[n], shade: n === 'lash' ? LINE : undefined });
    const [color, shade, pattern] = C.cloth[n];
    return new FlatMaterial({ ...base2, color, shade, map: pattern ? paint(`${base}${pattern}.webp`, anisotropy) : null, knit: !!pattern, side: m.double ? T.DoubleSide : T.FrontSide, th: n === 'pants' || n === 'skirt' ? 0.02 : 0.12 });
  };

  for (const m of info.meshes) {
    const g = new T.BufferGeometry(), n = m.n, unit = (values, itemSize) => new T.BufferAttribute(values, itemSize, true);
    const range = (raw, k, box) => { const f = new Float32Array(raw.length); for (let i = 0; i < f.length; i++) f[i] = box[i % k] + raw[i] / 65535 * box[k + i % k]; return new T.BufferAttribute(f, k); };
    g.setAttribute('position', range(data.take(n * 3, 3, 2, new Uint16Array(n * 3)), 3, m.box));
    g.setAttribute('normal', unit(data.take(n * 3, 3, 1, new Int8Array(n * 3)), 3));
    if (m.line) g.setAttribute('hn', unit(data.take(n * 3, 3, 1, new Int8Array(n * 3)), 3));
    if (m.smooth) g.setAttribute('fn', unit(data.take(n * 3, 3, 1, new Int8Array(n * 3)), 3));
    if (m.tng) g.setAttribute('tng', unit(data.take(n * 3, 3, 1, new Int8Array(n * 3)), 3));
    g.setAttribute('uv', m.ubox ? range(data.take(n * 2, 2, 2, new Uint16Array(n * 2)), 2, m.ubox) : new T.BufferAttribute(new Float32Array(n * 2), 2));
    g.setAttribute('skinIndex', new T.BufferAttribute(data.take(n * 4, 4, 1, new Uint8Array(n * 4)), 4));
    g.setAttribute('skinWeight', unit(data.take(n * 4, 4, 1, new Uint8Array(n * 4)), 4));
    if (m.line) g.setAttribute('lw', m.lw ? unit(data.take(n, 1, 1, new Uint8Array(n)), 1) : unit(new Uint8Array(n).fill(255), 1));
    if (m.cut) g.setAttribute('cut', new T.BufferAttribute(Float32Array.from(data.take(n, 1, 1, new Int8Array(n)), (v) => v / 127), 1));
    g.setIndex(new T.BufferAttribute(data.take(m.tris * 3, 1, 3, n < 65536 ? new Uint16Array(m.tris * 3) : new Uint32Array(m.tris * 3)), 1));
    const targets = Object.keys(m.morph);
    if (targets.length) {
      g.morphTargetsRelative = true;
      g.morphAttributes.position = targets.map((k) => {
        const [count, scale] = m.morph[k], ids = data.take(count, 1, 3, new Uint32Array(count)), d = data.take(count * 3, 3, 2, new Int16Array(count * 3)), f = new Float32Array(n * 3);
        for (let i = 0; i < count; i++) for (let c = 0; c < 3; c++) f[ids[i] * 3 + c] = d[i * 3 + c] / 32767 * scale;
        return new T.BufferAttribute(f, 3);
      });
    }
    const mesh = new T.SkinnedMesh(g, material(m));
    mesh.name = m.name;
    mesh.bind(skeleton, new T.Matrix4());
    mesh.boundingSphere = sphere;
    if (m.name === 'cornea') mesh.renderOrder = 3;
    root.add(mesh);
    meshes[m.name] = mesh;
    if (targets.length) faces.push([mesh, targets]);
    if (m.line && !NO_LINE.test(m.name)) outline(mesh, { cut: m.cut, width: /pearl|pin|ear/.test(m.name) ? 0.55 : /wisp|shoes_parts|bowknot|capbtn/.test(m.name) ? 0.4 : 1, push: C.cloth[m.name] ? 0.00005 : 0.0006 });
  }
  const lids = C.rig === 'rain' ? 0.05 : 0;
  return {
    name, root, bones, head, tail, meshes, gain, height: 1.7, floor: info.floor,
    face(b) { for (const [mesh, targets] of faces) targets.forEach((k, i) => { mesh.morphTargetInfluences[i] = k === 'closed' ? Math.min(1, (b[k] || 0) + lids) : b[k] || 0; }); },
  };
}

export async function loadPeople(base, { anisotropy = 4, onLoad = () => {} } = {}) {
  const waits = [], cache = new Map();
  const paint = (url) => {
    if (cache.has(url)) return cache.get(url);
    const t = new T.Texture();
    t.colorSpace = T.SRGBColorSpace;
    t.wrapS = t.wrapT = T.RepeatWrapping;
    t.anisotropy = anisotropy;
    waits.push(new T.ImageLoader().loadAsync(url).then((image) => { t.image = image; t.needsUpdate = true; onLoad(); }));
    cache.set(url, t);
    return t;
  };
  const people = await Promise.all(Object.keys(CAST).map((n) => loadPerson(base, n, paint, anisotropy).then((p) => { onLoad(); return p; })));
  await Promise.all(waits);
  return people;
}
