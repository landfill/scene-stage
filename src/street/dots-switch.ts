import { sfxEnabled, wake } from '../room/sound';
import type { caps } from './keycaps';

export type CapId = typeof caps[number]['id'];

// Milliseconds, local travel (in mesh units) and the dominant housing resonance.
// Felipe clicks, Todd bottoms out softly, Alfred has a heavier bump, Jojo snaps.
const feel = {
  felipe: { down: 38, up: 96, depth: 1470, rebound: .10, hz: 406, click: .88, pulse: 9 },
  todd:   { down: 53, up: 132, depth: 1630, rebound: .03, hz: 232, click: .17, pulse: 12 },
  alfred: { down: 46, up: 110, depth: 1560, rebound: .06, hz: 316, click: .48, pulse: 14 },
  jojo:   { down: 32, up: 84, depth: 1390, rebound: .13, hz: 488, click: 1, pulse: 8 },
};
type Feel = typeof feel[CapId];

// A short leaf click, the plastic stop hitting the housing and a faint spring tail.
// All modes decay independently. The return stop is higher and lighter.
function sample(ctx: AudioContext, profile: Feel, up: boolean) {
  const rate = ctx.sampleRate;
  const buffer = ctx.createBuffer(1, Math.ceil(.145 * rate), rate);
  const data = buffer.getChannelData(0);
  const f = profile.hz * (up ? 1.28 : 1);
  const snap = profile.click;
  const stop = (up ? profile.up * .25 : profile.down * .55) / 1000;
  function strike(start: number, hz: number, decay: number, volume: number, noise: number) {
    const offset = Math.round(start * rate);
    const phase = 2 * Math.PI * hz / rate;
    const damping = Math.exp(-1 / (rate * decay));
    let level = volume * (up ? .61 : 1);
    let filtered = 0;
    for (let i = offset; i < data.length && level > .0001; i++) {
      filtered += .58 * (Math.random() * 2 - 1 - filtered);
      data[i] += level * (Math.sin((i - offset) * phase) + noise * filtered);
      level *= damping;
    }
  }
  strike(0, f * 5.3, .002, .07 + snap * .17, 2.2);
  strike(.003, 3180 + f, .0017, .14 * snap, 1.8);
  strike(.007, f * 1.72, .003, .055, 1.4);
  strike(stop, f, .009, .29, .35);
  strike(stop + .0007, f * .64, .013, up ? .09 : .18, .13);
  strike(stop, f * 1.83, .006, .18, .95);
  strike(stop, 1280 + f, .0034, .21, 1.6);
  strike(stop + .0032, f * 2.82, .005, .09, 1.3);
  strike(stop + .0018, 2480 + f, .002, .08 + .08 * snap, 1.5);
  strike(stop + .004, 1830 + f * .54, .025, .013 + .014 * snap, .05);
  return buffer;
}

export function createSwitch(button: HTMLButtonElement, redraw: () => void) {
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  const voices = new Set<AudioBufferSourceNode>();
  const sounds = new Map<boolean, AudioBuffer>();
  let profile: Feel;
  let held = false, downAt = 0, releaseAt = 0, returning = false;
  let depth = 0;

  function play(up: boolean) {
    if (!sfxEnabled()) return;
    try {
      const { ctx, sfx } = wake();
      if (!sounds.has(up)) sounds.set(up, sample(ctx, profile, up));
      const voice = ctx.createBufferSource();
      voice.buffer = sounds.get(up)!;
      voice.playbackRate.value = .975 + Math.random() * .05;
      voice.connect(sfx);
      voice.onended = () => { voices.delete(voice); voice.disconnect(); };
      voice.start();
      voices.add(voice);
    } catch { /* Audio can be unavailable on mobile. Keep the key interactive. */ }
  }

  function clear() {
    for (const voice of voices) { voice.stop(); voice.disconnect(); }
    voices.clear();
    sounds.clear();
    held = returning = false;
    depth = downAt = releaseAt = 0;
    delete button.dataset.down;
  }

  return {
    select(id: CapId) { profile = feel[id]; },
    clear,
    down(touch: boolean) {
      if (held) return;
      held = true;
      returning = false;
      downAt = performance.now();
      releaseAt = 0;
      button.dataset.down = '1';
      redraw();
      play(false);
      if (touch && !reduced.matches) {
        try { navigator.vibrate?.(profile.pulse); } catch { /* Optional haptics. */ }
      }
    },
    up() {
      if (!held) return;
      held = false;
      // Even a tap shorter than one frame must reach the bottom.
      releaseAt = Math.max(performance.now(), downAt + profile.down + 24);
      redraw();
    },
    // Only request frames during the stroke. Holding a key costs no redraws.
    travel() {
      if (!downAt) return depth;
      const now = performance.now();
      if (!releaseAt || now < releaseAt || (!returning && depth !== profile.depth)) {
        const t = reduced.matches ? 1 : Math.min(1, (now - downAt) / profile.down);
        depth = profile.depth * t * (2 - t);
        if (t < 1 || releaseAt) redraw();
      } else {
        if (!returning) {
          returning = true;
          releaseAt = now;
          delete button.dataset.down;
          play(true);
        }
        const t = reduced.matches ? 1 : Math.min(1, (now - releaseAt) / profile.up);
        // Spring return, with a small overshoot at the top.
        const u = 1 - t;
        depth = profile.depth * u * u * (u - 18 * profile.rebound * t);
        if (t < 1) redraw();
        else downAt = 0;
      }
      return depth;
    },
  };
}
