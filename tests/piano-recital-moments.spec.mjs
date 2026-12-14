import { readFileSync } from 'node:fs';
import { expect, test } from '@playwright/test';
import { PerspectiveCamera, Vector3 } from 'three';
import { compileDirection, handCenterAt, restAt } from '../src/works/piano-recital/direction.ts';
import { Pianist } from '../src/works/piano-recital/pianist.ts';
import { readPiece, visualPedalAt } from '../src/works/piano-recital/piece.ts';
import { STAGING } from '../src/works/piano-recital/pieces.ts';
import { concertCamera, LEAD } from '../src/works/piano-recital/stage-score.ts';
import { Materials } from '../src/works/piano-recital/styles.ts';

// 악보 시각, 표정이 가장 잘 보이는 시각, 대본의 마디와 컷
const cast = [
  ['la-lampe', 107.65, 107.65, 29, 'profile'],
  ['evening-chorale', 22, 22, 9, 'profile'],
  ['sunlight-in-the-fold', 108.6, 108.6, 35, 'profile'],
  ['window-light', 112, 102, 35, 'hero'],
];

for (const [slug, moment, portrait, bar, shot] of cast) {
  const stage = STAGING[slug];
  const piece = readPiece(JSON.parse(readFileSync(new URL('../src/works/piano-recital/data/' + slug + '.json', import.meta.url))));
  const last = Math.max(...piece.notes.map(n => n.t + n.d));
  const dir = compileDirection(piece, stage);
  const title = stage.title;

  test(title + '의 눈길과 고갯짓은 악보에 맞고 두 손의 연주를 바꾸지 않는다', { tag: '@unit' }, ({ isMobile }) => {
    test.skip(isMobile, '모델 좌표 검사');
    const mats = new Materials();
    const man = new Pianist(stage.look, mats, piece, true, undefined, undefined, dir.expression, stage.comic);
    man.root.position.set(-.03, 0, .44);
    const get = name => man.root.getObjectByName(name);
    const draw = (t, opts) => {
      man.update(t, 1/60, restAt(t, last, dir.expression), visualPedalAt(piece, t, last), opts);
      man.root.updateMatrixWorld(true);
      const eyes = get('pianist-eyes');
      eyes.geometry.computeBoundingBox();
      return {
        gaze: eyes.material.uniforms.gaze.value.clone(),
        aperture: eyes.geometry.boundingBox.getSize(new Vector3()).y,
        facing: new Vector3(0, 0, 1).transformDirection(get('head').matrixWorld),
        hands: ['handL', 'handR'].flatMap(name => get(name).matrixWorld.toArray()),
      };
    };
    try {
      const auto = { directed: true, ceremony: true };
      const base = draw(moment, { ceremony: true });
      const pose = draw(moment, auto);
      expect(pose.hands).toEqual(base.hands);
      if (stage.prop === 'lamp') {
        expect(pose.aperture).toBeLessThan(.005);
        expect(draw(moment + 2, auto).aperture).toBeGreaterThan(.009);
      } else if (stage.prop === 'letter') {
        expect(pose.facing.x).toBeGreaterThan(.25);
        expect(pose.gaze.x).toBeGreaterThan(1);
        expect(pose.gaze.y).toBeLessThan(0);
      } else {
        expect(pose.facing.x).toBeLessThan(-.14);
        expect(pose.facing.y).toBeGreaterThan(0);
        expect(pose.gaze.y).toBeGreaterThan(0);
      }
      for (const opts of [{ reducedMotion: true }, { plain: true }]) {
        expect(draw(moment, opts)).toEqual(draw(moment, { ...opts, directed: true }));
      }
      draw(4, auto);
      expect(draw(moment, auto)).toEqual(pose);
      // 실제로 변형한 얼굴과 머리카락의 모든 정점을 투영한다.
      draw(portrait, auto);
      for (const aspect of [16/9, 1, 390/844, 9/21]) {
        const { pose } = concertCamera(dir, stage.prop, portrait, last, aspect, handCenterAt(piece, portrait), false);
        const camera = new PerspectiveCamera(pose.fov, aspect, .02, 80);
        camera.position.copy(pose.p);
        camera.lookAt(pose.t);
        camera.updateMatrixWorld(true);
        let extent = 0;
        for (const mesh of [get('pianist-face'), get('hair')]) {
          const v = new Vector3();
          for (let i = 0; i < mesh.geometry.attributes.position.count; i++) {
            mesh.getVertexPosition(i, v).applyMatrix4(mesh.matrixWorld).project(camera);
            extent = Math.max(extent, Math.abs(v.x), Math.abs(v.y));
          }
        }
        expect(extent, title + ' ' + aspect).toBeLessThan(1);
      }
    } finally {
      man.dispose();
      mats.dispose();
    }
  });

  test('브라우저 ' + title + '의 대표 장면에 직접 진입하고 다른 악구에서 되돌아온다', async ({ page }) => {
    test.setTimeout(180_000);
    const errors = [];
    page.on('pageerror', e => errors.push(e.message));
    page.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });
    await page.goto('/works/' + slug + '/play?q=low&npc=0&t=' + (moment + LEAD));
    await expect(page.locator('#street')).toHaveAttribute('data-ready', '1', { timeout: 60_000 });
    await page.locator('#enter').click();
    const venue = page.locator('#venue');
    await expect(venue).toHaveAttribute('data-phase', 'playing', { timeout: 90_000 });
    const actor = venue.locator('.pr');
    await expect(actor).toHaveAttribute('data-portrait', stage.prop);
    await expect(actor).toHaveAttribute('data-cue-bar', String(bar));
    await venue.locator('.v-play').evaluate(btn => btn.click());
    await expect(venue).toHaveAttribute('data-phase', 'paused');
    for (const t of [2, moment]) {
      await venue.locator('.v-seek').evaluate((seek, value) => {
        seek.value = String(value);
        seek.dispatchEvent(new Event('change'));
      }, t + LEAD);
      await expect(actor).toHaveAttribute('data-cue-bar', String(t === 2 ? 1 : bar));
    }
    await expect(actor).toHaveAttribute('data-shot', shot);
    await expect(actor).toHaveAttribute('data-cue-role', 'climax');
    expect(errors).toEqual([]);
  });
}
