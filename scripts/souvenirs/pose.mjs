// 같은 악보 시각의 연주자와 건반을 한 번만 평가한다. 카메라는 이 결과를 공유한다.
import { readFile, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { Vector3 } from 'three';
import { createServer } from 'vite';

const root = fileURLToPath(new URL('../../', import.meta.url));
const slug = 'la-rue-des-souvenirs';
const base = '/src/works/piano-recital/';

// Three.js Y-up → 카메라 무대 Z-up. 두 좌표계 모두 +X가 높은 음 쪽이다.
const xyz = ({ x, y, z }) => [x, -z, y];

export function snapshot(t) {
  return withPerformance(sample => sample(t));
}

// A single rig and decoded score drive both instantaneous and timed exposures.
export async function withPerformance(run) {
  const server = await createServer({
    root, configFile: false, server: { middlewareMode: true, hmr: false, ws: false, watch: null },
    appType: 'custom', optimizeDeps: { noDiscovery: true },
  });
  let player, materials;
  try {
    const [{ Pianist }, { STAGING }, { Materials }, music, piano, direction, { LEAD, TAIL }] =
      await Promise.all(['pianist', 'pieces', 'styles', 'piece', 'piano', 'direction', 'stage-score']
        .map(name => server.ssrLoadModule(base + name + '.ts')));
    const raw = JSON.parse(await readFile(root + base + 'data/' + slug + '.json', 'utf8'));
    const piece = music.readPiece(raw);
    const stage = STAGING[slug];
    const { expression } = direction.compileDirection(piece, stage);
    const release = Math.max(...piece.notes.map(n => n.t + n.d));
    materials = new Materials();
    player = new Pianist(stage.look, materials, piece, true, undefined, undefined, expression, stage.comic);
    player.root.position.set(-0.03, 0, 0.44);
    // 기존 연출 코드가 이 포즈에 계산한 시선·호흡·눈꺼풀 값을 함께 보관한다.
    const setExpression = player.setExpression.bind(player);
    let face;
    player.setExpression = (blink, effort, release, breath, look, focus, eyes) => {
      face = { blink, effort, release, breath, look, focus, eyes };
      setExpression(blink, effort, release, breath, look, focus, eyes);
    };
    const hands = player.root.children.find(o => o.isSkinnedMesh && o.geometry.hasAttribute('uv1'));
    const { position, uv, skinWeight, skinIndex } = hands.geometry.attributes;
    const thumbs = {};
    // Tag only vertices driven primarily by a distal phalanx. 0–4 are the
    // left thumb through little finger, 5–9 the corresponding right fingers.
    const fingertip = new Array(position.count).fill(-1);
    for (const side of ['L', 'R']) {
      thumbs[side] = Array.from({ length: position.count }, (_, i) => {
        const weights = [0, 0, 0];
        for (let j = 0; j < 4; ++j) {
          const bone = hands.skeleton.bones[skinIndex.getComponent(i, j)];
          const digit = bone.name.match(/^t([0-2])([LR])$/);
          const weight = skinWeight.getComponent(i, j);
          if (digit?.[2] === side) weights[Number(digit[1])] += weight;
          const tip = bone.name.match(/^(?:t|f([1-4]))2([LR])$/);
          if (tip?.[2] === side && weight > .5)
            fingertip[i] = (side === 'R' ? 5 : 0) + Number(tip[1] ?? 0);
        }
        return weights;
      });
    }
    const coords = [...uv.array], indices = [...hands.geometry.index.array];
    const notesByKey = Array.from({ length: 88 }, (_, i) => piece.notes.filter(n => n.midi === i + 21));
    function sample(t) {
      if (!Number.isFinite(t) || t < -LEAD || t > piece.length + TAIL) throw Error('Invalid score time');
      const pedal = music.visualPedalAt(piece, t, release);
      const rest = direction.restAt(t, release, expression);
      player.update(t, 1 / 60, rest, pedal, {
        directed: true, ceremony: true, memoryEnding: true, reducedMotion: false, plain: false,
      });
      player.root.updateMatrixWorld(true);

      const vertices = Array.from({ length: position.count }, (_, i) =>
        xyz(hands.getVertexPosition(i, new Vector3()).applyMatrix4(hands.matrixWorld)));
      const keys = Array.from({ length: 88 }, (_, index) => {
        const midi = index + 21;
        const pressure = piece.reviewed ? music.keyPressure : piano.autoKeyPressure;
        const depth = Math.max(0, ...notesByKey[index].map(n => pressure(n, t)));
        return {
          midi, x: piano.keyX(midi), black: piano.isBlack(midi), depth,
          front: piano.keySurface(midi, 0, depth),
          back: piano.keySurface(midi, -piano.WL, depth),
        };
      });
      const bones = Object.fromEntries(hands.skeleton.bones.map(b => {
        const basis = [0, 1, 2].map(i => xyz(new Vector3().setFromMatrixColumn(b.matrixWorld, i)));
        return [b.name, { p: xyz(b.getWorldPosition(new Vector3())), basis }];
      }));
      return {
        slug, scoreTime: t, playerTime: t + LEAD, bar: piece.barAt(t) + 1,
        length: piece.length, duration: LEAD + piece.length + TAIL, release,
        notes: piece.notes.length, lifts: piece.lifts.length, pedal, damper: xyz(piano.damperTip(pedal)),
        held: piece.notes.filter(n => n.t <= t && t < n.up), keys,
        keyboard: {
          white: piano.WHITE_TOP_WIDTH, length: piano.WL, black: piano.BW,
          blackFront: -piano.BLACK_TOP_FRONT, blackTop: piano.BLACK_TOP_WIDTH,
          blackLength: piano.BL, height: piano.KEY_TOP,
        },
        bones, face, hands: { vertices, thumbs, fingertip, uv: coords, indices },
      };
    }
    return await run(sample, piece, hands);
  } finally {
    player?.dispose();
    materials?.dispose();
    await server.close();
  }
}

if (resolve(process.argv[1] ?? '') === fileURLToPath(import.meta.url)) {
  const [, , output, time = '68.1'] = process.argv;
  if (!output) throw Error('node scripts/souvenirs/pose.mjs <output.json> [score seconds]');
  const pose = await snapshot(Number(time));
  await writeFile(output, JSON.stringify(pose) + '\n', { flag: 'wx' });
  console.log(pose.bar, pose.playerTime, pose.held.map(n => n.midi), pose.pedal);
}
