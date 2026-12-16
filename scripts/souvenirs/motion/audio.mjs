// Run the existing Web Audio graph on a deterministic clock. Keep the room
// tail from the preceding bars, then copy only the requested sample range.
import { writeFile, access } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { resolve } from 'node:path';
import { createServer } from 'vite';
import { chromium } from 'playwright';
import { start, duration, sampleRate } from './timeline.mjs';

const root = fileURLToPath(new URL('../../../', import.meta.url));

export async function audio(output) {
  if (!output) throw new Error('Pass a new .f32le output path');
  await access(output).then(() => { throw new Error('Output exists'); }, e => {
    if (e.code !== 'ENOENT') throw e;
  });
  const server = await createServer({
    root, configFile: false, appType: 'custom',
    server: { host: '127.0.0.1', port: 0, hmr: false, ws: false, watch: null },
    optimizeDeps: { noDiscovery: true },
  });
  let browser;
  try {
    server.middlewares.use('/blank', (_, res) => {
      res.setHeader('Content-Type', 'text/html');
      res.end('<!doctype html><title>Piano bus</title>');
    });
    await server.listen();
    const origin = 'http://127.0.0.1:' + server.httpServer.address().port;
    browser = await chromium.launch({
      executablePath: process.env.CHROMIUM || undefined,
      headless: true, args: ['--disable-dev-shm-usage'],
    });
    const page = await browser.newPage();
    await page.route('**/*', route => new URL(route.request().url()).origin === origin
      ? route.continue() : route.abort());
    await page.goto(origin + '/blank');
    const { pcm, ...log } = await page.evaluate(async ({ start, duration, rate }) => {
      const base = '/src/works/piano-recital/';
      const slug = 'la-rue-des-souvenirs';
      const [{ Piano }, { readPiece }, { LEAD }, { pianoSound }, raw] = await Promise.all([
        ...['audio', 'piece', 'stage-score', 'sound-choice'].map(mod => import(base + mod + '.ts')),
        fetch(base + 'data/' + slug + '.json').then(r => r.json()),
      ]);
      const piece = readPiece(raw);
      const end = start + LEAD + duration + .15;
      const ac = new OfflineAudioContext(2, Math.ceil(end * rate), rate);
      const sound = pianoSound(slug, new URLSearchParams());
      const piano = new Piano(ac, ac.destination, piece, LEAD, () => {}, sound);
      await piano.ready;
      piano.start(0);
      const origin = LEAD + start - piano.now();
      // Advance through the actual look-ahead scheduler. No system clock
      // and no reimplementation of pedal holding, note velocity or reverb.
      for (let j = 1; j * .2 < end - .01; j++) {
        ac.suspend(j * .2).then(() => { piano.pump(); return ac.resume(); });
      }
      const buf = await ac.startRendering();
      const offset = Math.round(rate * origin);
      const pcm = new Float32Array(rate * duration * 2);
      for (let channel = 0; channel < 2; channel++) {
        const src = buf.getChannelData(channel);
        for (let i = 0; i < pcm.length / 2; ++i) pcm[2 * i + channel] = src[offset + i];
      }
      piano.dispose();
      const bytes = new Uint8Array(pcm.buffer);
      let str = '';
      for (let i = 0; i < bytes.length; i += 32768)
        str += String.fromCharCode(...bytes.subarray(i, i + 32768));
      return {
        pcm: btoa(str), start, player: start + LEAD, rate, sound,
        notes: piece.notes.filter(n => n.t >= start && n.t < start + duration).length,
        lifts: piece.lifts.filter(t => t >= start && t < start + duration).length
      };
    }, { start, duration, rate: sampleRate });
    const bytes = Buffer.from(pcm, 'base64');
    if (bytes.length !== duration * sampleRate * 8 || !bytes.some(b => b)) throw new Error('Missing stereo samples');
    await writeFile(output, bytes, { flag: 'wx' });
    console.log(JSON.stringify(log));
    return log;
  } finally {
    await browser?.close();
    await server.close();
  }
}
if (resolve(process.argv[1] || '') === fileURLToPath(import.meta.url)) await audio(process.argv[2]);
