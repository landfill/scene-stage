// WebGL 2가 없는 기기: 공연은 악보에 반응하는 조명으로, 기억은 원본 픽셀 부두와 종이 실루엣으로 그린다.
import { LightStage } from '../../whitney/light-stage';
import { createPixel } from '../scenes/pixel.js';
import { SHOTS, shotIndexAt, occurrence } from '../director.js';
import { END, saxAt } from '../audio.js';
import { disposeScene } from '../../dispose';

export function paperStage(canvas, host, still) {
  const g = canvas.getContext('2d', { alpha: false });
  canvas.dataset.renderer = 'canvas2d';
  const hall = document.createElement('canvas');
  const lights = new LightStage(hall, true, still);
  const sky = [createPixel('sunset'), createPixel('dusk')];
  let last = -1;
  function resize() {
    lights.resize(Math.max(2,host.clientWidth), Math.max(2,host.clientHeight));
    canvas.width = hall.width;
    canvas.height = hall.height;
    g.imageSmoothingEnabled = false;
    last = -1;
  }
  resize();

  function drawScene(i, t, level) {
    const sh = SHOTS[i], local = Math.max(0, t - sh.t0);
    const { width:w, height:h } = canvas;
    if (sh.stage === 'hall') {
      const sax = saxAt(t);
      lights.draw(t, level, Math.min(1,Math.max(0,(sax.pitch - 52)/32)), occurrence(i), local/(sh.t1-sh.t0));
      g.drawImage(hall, 0, 0);
      return;
    }
    const dusk = sh.stage === 'night' || sh.stage === 'pixelDusk' || sh.stage === 'dance' || sh.stage === 'house';
    const memory = sky[dusk ? 1 : 0];
    const time = still ? sh.t0 : t;
    memory.update({ t: time, shot: { local, alone: sh.alone } });
    const z = Math.max(w/320,h/180);
    g.save(); g.translate(w/2,h/2); g.scale(z,z); g.translate(-160,-90);
    g.drawImage(memory.canvas,0,0);
    if (sh.stage === 'drive') {
      g.fillStyle = '#1d102a'; g.fillRect(0,132,320,48);
      g.fillStyle = '#f9b477'; g.fillRect(0,134,320,1);
      for (let n=0;n<9;n++) g.fillRect(n*46 - ((time*66)%46),157,23,2);
      for (let n=0;n<4;n++) {
        const x = n*112 - ((time*44)%112);
        g.fillStyle='#291525';g.fillRect(x,53,3,84);g.fillRect(x-4,59,12,2);
        g.fillStyle='#ffd08c';g.fillRect(x+6,61,3,2);
      }
    } else if (sh.stage === 'house') {
      g.fillStyle='#160f24'; g.fillRect(0,124,320,56); g.fillRect(103,92,98,41);
      g.beginPath();g.moveTo(90,93);g.lineTo(151,57);g.lineTo(214,93);g.fill();
      g.fillRect(176,61,9,25);
      for (const x of [112,132,180]) {
        g.fillStyle=sh.alone && x===132 ? '#422846':'#f5ad60';g.fillRect(x,99,12,18);
        g.fillStyle='#39222d';g.fillRect(x+5,99,1,18);g.fillRect(x,107,12,1);
      }
      g.fillStyle='#af613d';g.fillRect(154,101,16,23);
      g.fillStyle='#ffe3a8';g.fillRect(164,112,2,2);
    } else if (sh.stage === 'dance') {
      g.fillStyle='#170d20'; g.fillRect(0,133,320,47);
      for (let x=18;x<320;x+=52) g.fillRect(x,0,4,134);
      g.fillRect(0,59,320,3);
      for (let i=0;i<18;i++) {
        const x=10+i*18, y=17+11*Math.sin(i*.74);
        g.fillStyle='#ffd999';g.fillRect(x,y,3,4);
      }
    }
    g.restore();
  }
  function draw(t, level, playing) {
    if (t>=last && t-last<.04) return;
    last=t;
    const i=shotIndexAt(t), sh=SHOTS[i];
    const u=sh.fade ? Math.min(1,(t-sh.t0)/sh.fade):1;
    if (i && u<1) drawScene(i-1,t,level);
    g.globalAlpha = u*u*(3-2*u);
    drawScene(i,t,level);
    g.globalAlpha=1;
    const fade=playing ? Math.max(0, 1-t/2.6, 1-(END-t)/3.4) : .35;
    if (fade>0) {
      g.fillStyle='rgba(0,0,0,'+fade+')';g.fillRect(0,0,canvas.width,canvas.height);
    }
  }
  return { resize, draw, dispose() { for (const p of sky) disposeScene(p.scene); } };
}
