// WebGL 2가 없는 기기를 위한 두 공연의 2D 조명 무대.
// 조명은 실제 음량·악보의 음높이에, 시점 이동은 컷 진행률에 맞춘다.
export class LightStage {
  private g: CanvasRenderingContext2D;
  private last = -1;
  constructor(private canvas: HTMLCanvasElement, private brass: boolean, private still: boolean) {
    this.g = canvas.getContext('2d', { alpha: false })!;
    canvas.dataset.renderer = 'canvas2d';
    canvas.setAttribute('aria-label', brass ? '금빛 색소폰과 공연장 조명' : '달빛 아래 빈 마이크와 객석의 불빛');
  }
  resize(w: number, h: number) {
    const scale = Math.min(devicePixelRatio, 1180 / Math.max(w, h));
    this.canvas.width = Math.max(2, Math.round(w * scale));
    this.canvas.height = Math.max(2, Math.round(h * scale));
    this.last = -1;
  }
  draw(time: number, level: number, pitch: number, shot: number, progress: number) {
    if (time >= this.last && time - this.last < .034) return;
    this.last = time;
    const g = this.g, w = this.canvas.width, h = this.canvas.height;
    const t = this.still ? 0 : time;
    const heat = this.still ? .35 : Math.min(1, .16 + level * 3.4);
    const high = this.brass ? '#ffce76' : '#ffb9dc';
    const low = this.brass ? '#cd642f' : '#8263df';
    const sky = g.createLinearGradient(0, 0, 0, h);
    sky.addColorStop(0, '#060615');
    sky.addColorStop(.69, this.brass ? '#532531' : '#3b2c69');
    sky.addColorStop(1, '#080713');
    g.fillStyle = sky; g.fillRect(0, 0, w, h);
    g.save();
    const s = Math.min(h / 450, w / 460);
    g.translate(w / 2, h / 2);
    g.scale(s, s);
    const glow = (x: number, y: number, r: number, color: string, a: number) => {
      const light = g.createRadialGradient(x,y,0,x,y,r);
      light.addColorStop(0,color); light.addColorStop(1,color+'00');
      g.globalAlpha = a; g.fillStyle = light; g.fillRect(x-r,y-r,r*2,r*2); g.globalAlpha = 1;
    };
    const oval = (x:number,y:number,rx:number,ry:number,color:string) => {
      g.beginPath(); g.ellipse(x,y,rx,ry,0,0,Math.PI*2); g.fillStyle=color; g.fill();
    };
    const zoom = this.still ? 1 : 1 + (shot % 4)*.07 + progress*.08;
    g.scale(zoom,zoom);
    g.globalCompositeOperation = 'lighter';
    glow(0,-22,180,low,.36 + heat*.18);
    for (let i=-3;i<=3;i++) {
      const x=i*113, dest=i*55+Math.sin(t*.26+i)*31;
      const beam=g.createLinearGradient(x,-180,dest,129);
      beam.addColorStop(0, i%2 ? high+'77' : low+'88'); beam.addColorStop(1,low+'00');
      g.beginPath();g.moveTo(x-8,-192);g.lineTo(x+8,-192);g.lineTo(dest+80,132);g.lineTo(dest-80,132);g.closePath();
      g.fillStyle=beam;g.fill();
      glow(x,-180,45,high,.3+heat*.5);oval(x,-180,7,4,'#fff2c5');
    }
    for (let i=0;i<136;i++) {
      const x=((i*173)%899)-450 + 8*Math.sin(i+t*.3);
      const y=126-((i*71+t*(1+i%4))%313);
      const r=.4+(1+Math.sin(t+i*3.7))*.7;
      oval(x,y,r,r,high+'ad');
    }
    for (let i=0;i<3;i++) {
      g.beginPath();g.arc(0,-11,115+i*8,0,Math.PI*2);g.strokeStyle=high+(i?'37':'92');g.lineWidth=i?.7:1.6;g.stroke();
    }
    for (let i=0;i<90;i++) {
      const a=i*Math.PI/45, r=144+heat*16*(1+Math.sin(i*.42+t*1.9));
      g.beginPath();g.moveTo(Math.cos(a)*136,Math.sin(a)*136-11);g.lineTo(Math.cos(a)*r,Math.sin(a)*r-11);
      g.strokeStyle=high+'66';g.lineWidth=1.2;g.stroke();
    }
    glow(0,20-pitch*86,91,high,.21+heat*.28);
    g.globalCompositeOperation='source-over';
    g.fillStyle='#100d20';g.fillRect(-1100,116,2200,760);
    oval(0,132,260,18,low+'65');oval(0,125,160,10,high+'7c');oval(0,127,75,4,'#19101d');
    const metal=g.createLinearGradient(-35,0,35,0);
    ['#382030',high,'#ffffde',low,'#331c34',high].forEach((c,i)=>metal.addColorStop(i/5,c));
    if (this.brass) {
      g.save(); g.translate(-6,-12); g.rotate(-.24);
      const tube=new Path2D('M-12 -99 C20 -126 30 -96 27 -72 L18 62 C14 122 -68 105 -53 49 L-45 26');
      g.lineCap='round'; g.strokeStyle='#371629';g.lineWidth=24;g.stroke(tube);
      g.strokeStyle=metal;g.lineWidth=20;g.stroke(tube);
      g.strokeStyle='#fff3bb';g.lineWidth=2;g.stroke(tube);
      const bell=new Path2D('M-61 52 Q-61 24 -82 0 L-10 14 Q-38 32 -40 56 Z');
      g.fillStyle=metal;g.fill(bell);
      g.save();g.translate(-46,7);g.rotate(.22);
      oval(0,0,38,13,'#ffcf6d');oval(0,0,33,10,'#823628');oval(1,2,25,7,'#2c121d');g.restore();
      g.strokeStyle='#201421';g.lineWidth=7;g.beginPath();g.moveTo(-10,-100);g.lineTo(-28,-86);g.stroke();
      for(let j=0;j<9;j++){
        const y=-68+j*15,x=16-j;
        oval(x,y,7,5,'#784126');oval(x-1,y-1,5,3.5,'#ffda88');
        if (Math.round(pitch*8)===j) glow(x,y,16,'#fff1a1',.9);
      }
      g.restore();
    } else {
      g.fillStyle=metal;g.fillRect(-4,-7,8,133);
      oval(0,124,34,5,'#0b0714');oval(0,122,32,3,'#cfa4c7');
      g.beginPath();g.roundRect(-34,-80,68,92,29);g.fill();
      g.fillStyle='#291936';
      for(let i=0;i<8;i++){
        const d=Math.abs(i-3.5)*1.4;
        g.fillRect(-30+d,-62+i*8,25-d,4);g.fillRect(5,-62+i*8,25-d,4);
      }
      g.strokeStyle=metal;g.lineWidth=6;
      g.beginPath();g.moveTo(-42,-43);g.lineTo(-42,-7);g.quadraticCurveTo(-42,27,0,27);g.quadraticCurveTo(42,27,42,-7);g.lineTo(42,-43);g.stroke();
      oval(0,-33,4,4,'#fff2dc');glow(0,-33,25,high,.4+heat*.5);
    }
    for(let i=0;i<80;i++){
      const x=(i*47%914)-457,y=167+13*Math.sin(i*12.6)+i%4*18;
      oval(x,y,14,17,'#090814');oval(x,y+29,25,21,'#090814');
      if(i%3===1) { const yy=y-18+4*Math.sin(t+i);glow(x,yy,15,high,.55);oval(x,yy,2,3,'#fff2d8'); }
    }
    g.restore();
  }
}
