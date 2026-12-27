// Rebuild the keyboard poses after editing the hand geometry or the IK limits.
// The live solver also handles added pieces and unfamiliar chords.
//
// --keep-wrists keeps the wrist pose of every chord already in key-poses.json and refreshes
// only its fingertip targets. Use it when only the targets change (for example the press
// depth). The wrist search is a greedy step search, so seating every chord again can land in
// a slightly different pose on another machine, and the motion tests are tuned to the
// reviewed poses. New chords are still planned and seated.
import { readFile, writeFile } from 'node:fs/promises';
import { createServer } from 'vite';

const server = await createServer({ server: { middlewareMode: true }, appType: 'custom' });
try {
  const work = '/src/works/piano-recital/';
  const [{ Pianist }, { STAGING }, { Materials }, { readPiece }] = await Promise.all(
    ['pianist', 'pieces', 'styles', 'piece'].map((name) => server.ssrLoadModule(work + name + '.ts')),
  );
  const posesFile = new URL('..' + work + 'data/hands/key-poses.json', import.meta.url);
  const previous = process.argv.includes('--keep-wrists') ? JSON.parse(await readFile(posesFile, 'utf8')) : {};
  // HandPath reads a chord's key right before it plans and seats a missing chord.
  let asked;
  const library = new Proxy({}, {
    get(target, key) {
      if (typeof key === 'string') asked = key;
      return target[key];
    },
  });
  const seat = Pianist.prototype.seatChord;
  Pianist.prototype.seatChord = function (frame, hand) {
    // Keys baked before the press depth have no 'd' (held with a black key) mark.
    const old = previous[asked] ?? previous[asked?.replace(/d/g, '')];
    if (old?.length === 6 + 4 * frame.targets.filter(Boolean).length) {
      frame.wrist.fromArray(old);
      [frame.yaw, frame.pitch, frame.roll] = old.slice(3, 6);
      return;
    }
    return seat.call(this, frame, hand);
  };
  const tracks = {};
  for (const [slug, stage] of Object.entries(STAGING)) {
    const data = new URL('..' + work + 'data/' + slug + '.json', import.meta.url);
    const piece = readPiece(JSON.parse(await readFile(data, 'utf8')));
    const player = new Pianist(stage.look, new Materials(), piece, false, library, {});
    player.root.position.set(-0.03, 0, 0.44);
    const track = {};
    for (let frame = 0; frame <= piece.length * 120; frame++) {
      player.update(frame / 120, 1 / 120, 0, 0);
      player.wristCorrections.forEach((entry, hand) => {
        if (entry && entry.slice(0, 6).some((x) => Math.abs(x) > 1e-9)) track[2 * frame + hand] = entry;
      });
    }
    tracks[piece.title] = track;
    console.log(slug, Object.keys(track).length, 'wrist corrections');
    player.dispose();
  }
  await writeFile(
    new URL('..' + work + 'data/hands/wrist-adjustments.json', import.meta.url),
    JSON.stringify(tracks) + '\n',
  );
  const entries = Object.entries(library).sort(([a], [b]) => a.localeCompare(b, 'en'));
  const json =
    '{\n' +
    entries.map(([key, values]) => '  ' + JSON.stringify(key) + ': ' + JSON.stringify(values)).join(',\n') +
    '\n}\n';
  await writeFile(posesFile, json);
  console.log('Baked', entries.length, 'keyboard poses.');
} finally {
  await server.close();
}
