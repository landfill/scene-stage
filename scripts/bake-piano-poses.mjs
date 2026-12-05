// Rebuild the keyboard poses after editing the hand geometry or the IK limits.
// The live solver also handles added pieces and unfamiliar chords.
import { readFile, writeFile } from 'node:fs/promises';
import { createServer } from 'vite';

const server = await createServer({ server: { middlewareMode: true }, appType: 'custom' });
try {
  const work = '/src/works/piano-recital/';
  const [{ Pianist }, { STAGING }, { Materials }, { readPiece }] = await Promise.all(
    ['pianist', 'pieces', 'styles', 'piece'].map((name) => server.ssrLoadModule(work + name + '.ts')),
  );
  const library = {};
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
  await writeFile(new URL('..' + work + 'data/hands/key-poses.json', import.meta.url), json);
  console.log('Baked', entries.length, 'keyboard poses.');
} finally {
  await server.close();
}
