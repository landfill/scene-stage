// Who Gets the Last Word? — Small Hours Jazz Club
// 원본: https://small-hours-last-word.surroundyou.chatgpt.site/ 의 <script>에서 그리는 부분.
// 팔레트·도형 도우미·악보 데이터(원곡 MIDI의 음 시작·길이·세기)·연주자·무대·카메라·render는
// 한 줄도 바꾸지 않고 createPoster(cv, reduce)로 감쌌다. 바꾼 곳은 둘뿐이다.
// · 캔버스를 문서에서 찾지 않고 인자로 받는다
// · 동작 줄이기를 matchMedia 대신 인자(reduce)로 받는다
// 재생·탐색·소리·조작 부분(녹음이 기준 시계)은 index.ts가 아카이브 규격으로 다시 맡는다.
export function createPoster(cv, reduce) {
const g=cv.getContext('2d');

const palette={cream:'#f4e8c9',ink:'#202824',navy:'#283e48',rust:'#b34b3a',gold:'#d9a64a',teal:'#52827a'};
const {cream,ink,navy,rust,gold,teal}=palette;
const TAU=Math.PI*2;
const paths=new Map();
function path(d,fill,stroke=null,width=1){
  let p=paths.get(d);if(!p){p=new Path2D(d);if(paths.size<350)paths.set(d,p)}
  if(fill){g.fillStyle=fill;g.fill(p)}
  if(stroke){g.strokeStyle=stroke;g.lineWidth=width;g.stroke(p)}
}
function ell(x,y,rx,ry,color,rotation=0){
  g.beginPath();g.ellipse(x,y,rx,ry,rotation,0,TAU);g.fillStyle=color;g.fill()
}
function line(x,y,u,v,color,width=1){
  g.beginPath();g.moveTo(x,y);g.lineTo(u,v);g.lineWidth=width;g.strokeStyle=color;g.stroke()
}
function group(x,y,a,fn){g.save();g.translate(x,y);g.rotate(a);fn();g.restore()}
function rect(x,y,w,h,color){g.fillStyle=color;g.fillRect(x,y,w,h)}
function type(s,x,y,font,color){g.font=font;g.fillStyle=color;g.fillText(s,x,y)}



// Exact note-ons, note lengths and velocities from the original 208-bar MIDI.
// 384 PPQN at 160 BPM gives precisely 1024 ticks per second.
const music = (() => {
  const ppq=384, rate=1024, lastStrike=310.5;
  const sections=[[0,"Intro"],[12,"Head"],[60,"Piano solo I"],[108,"Piano solo II"],
    [156,"Bass solo"],[204,"Trading fours"],[252,"Head out"],[300,"Coda"]];
  const trades=["piano","drums","bass","drums","piano","drums","bass","drums"];
  const shots=[[60,108,165],[108,156,165],[156,204,506],
    ...trades.map((k,i)=>[204+i*6,210+i*6,{piano:165,bass:506,drums:820}[k]])];
  const names=["p","c","b","ride","hat","snare","kick","tomHi","tomLo","crash"];
  const decay={p:10,c:10,b:8,ride:8,hat:15,snare:13,kick:11,tomHi:10,tomLo:10,crash:5};
  // Lane-local chord dictionaries followed by delta tick and dictionary-index pairs.
  const bytes=atob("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gAMCgAMIgAMKgAMLgAMHgAMEgAMMgAYNgAYMgAYDgAYOgAYPgAYQgAkRgAMSgAYTgAYOgAYDgAYIgAMJgAMCgAMIgAMKgAMLgAMHgAMEgAMFgAMGgAMHgAMEgAMFgAMGgAMHgAMIgAMGgAMHgAMCgAMUgAMKgAMLgAMCgAMVgAMHgAMKgAMEgAMIgAMGgAMHgAMWgAMXgAMYgAMZgAMagAMVgAMKgAMLgAMHgAMEgAMHgAMbgAMagAMGgAMLgAMCgAMagAMXgAMcgAMVgAMbgAMZgAMGgAMHgAMWgAMagAMdgAMWgAMbgAMCgAMWgAMLgAMGgAMVgAMCgAMGgAMFgAMUgAMKgAMJgAMCgAMIgAMKgAMLgAMHgAMEgAMFgAMHgAMCgAMWgAMGgAMEgAMRgAMUgAMKgAMGgAMLgAMJgAMHgAMCgAMWgAMLgAMGgAMEgAMFgAMGgAMIgAMJgAMCgAMIgAMKgAMRgAMNgAMEgAMFgAMGgAMHgAMEgAMFgAMKgAMGgAMHgAMWgAMHgAMCgAMIgAMKgAMRgAMFgAMUgAMKgAMLgAMHgAMIgAMGgAMEgAMFgAMGgAMIgAMJgAMCgAMIgAMKgAMRgAMNgAMEgAMFgAMGgAMHgAMEgAMFgAMHgAMCgAMWgAMGgAMEgAMRgAMUgAMKgAMGgAMLgAMJgAMHgAMCgAMWgAMLgAMGgAMHgAMWgAMXgAMYgAMZgAMagAMVgAMKgAMLgAMHgAMEgAMHgAMbgAMagAMGgAMLgAMHgAMCgAMagAMVgAMLgAMbgAMIgAMGgAMEgAMFgAMegAMRgAMUgAMGgAMbgAMWgAMCgAMVgAMGgAMCgAMWgAMagAMdgAMZgAMagAMCgAMJgAMLgAMKgAMHgAMEgAMFgAMGgAMHgAMIgAMGgAMHgAMCgAMUgAMKgAMLgAMCgAMVgAMHgAMKgAMEgAMIgAMGgAMHgAMWgAMXgAMYgAMZgAMagAMVgAMKgAMLgAMHgAMEgAMFgAMGgAMHgAMEgAMFgAMHgAMCgAMWgAMGgAMEgAMRgAMUgAMKgAMGgAMLgAMJgAMHgAMCgAMWgAMLgAMGgAMEgAMFgAMGgAMIgAMJgAMCgAMIgAMKgAMRgAMNgAMEgAMFgAMGgAMHgAMEgAMFgAMKgAMGgAMHgAMWgAMHgAMCgAMIgAMKgAMRgAMFgAMUgAMKgAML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BASaAQCABgCABgDmBwKaBACAAwHmAQKaAQCAAwCAAwCAAwCACQGAAwCAAwDmBAKaAQCAAwHmAQKaAQCAAwCAAwCAAwCAAwGAAwPmAQSaAQWAAwPmAQSaAQWABgWAAwPmAQSaAQWAAwWAAwOAAwWAAwXmBASaAQWAAwWAAwOAAwPmAQSaAQWAAwWACQCABgCABgDmBwKaBAGAAwCAAwDmBAKaAQCAAwHmAQKaAQCAAwCAAwCAAwHmAQKaAQCABgCAAwCAAwGAAwPmAQSaAQWAAwPmAQSaAQWAAwWAAwWAAwOAAwWAAwOAAwWAAwPmAQSaAQWAAwWAAwWAAwWAAwOAAwPmAQSaAQWAAwPmAQSaAQWAAwWAAwOAAwWAAwXmBASaAQOAAwWAAwXmBASaAQWAAwOAAwWAAwOAAwWAAwPmAQSaAQWAAwWAAwWAAwPmAQSaBwOAAwWAAwXmBASaAQWAAwPmAQSaAQWAAwWAAwWAAwWAAwOAAwPmAQSaAQWAAwPmAQSaAQWABgWAAwPmAQSaAQWABgWAAwOAAwWAAwOAAwWAAwWAAwOAAwPmAQSaAQWAAwPmAQSaBwWAAwPmAQSaAQWAAwWAAwWAAwWAAwOAAwPmAQSaAQWAAwPmAQSaAQWAAwWAAwOAAwWAAwXmBASaAQWAAwPmAQSaAQWABgWAAwOAAwWAAwOAAwWAAwWAAwOAAwPmAQSaAQWAAwPmAQSaBwCABgCABgDmBwKaBACAAwCAAwGAAwPmAQSaAQWAAwWACQGAAwCAAwDmBAKaAQCAAwHmAQKaAQCAAwCAAwCAAwCAAwGAAwPmAQSaAQWAAwPmAQSaAQWABgWAAwPmAQSaAQWABgWAAwOAAwWAAwOAAwWAAwWAAwOAAwPmAQSaAQWAAwPmAQSaBwWAAwPmAQSaAQWABgWAAwPmAQSaBwCABgCABgaADAeAAweAAwfmBAiaAQfmBAiaAQeABgCABgCABgDmBwKaBAeAAweAAwfmBAiaAQfmBAiaAQeABgeAGACABgCABgDmBwKaBAeAAweAAwfmBAiaAQfmBAiaAQeABgeAAweAAwfmBAiaAQfmBAiaAQeABgCABgCABgDmBwKaBAaAEgeABgeAAweAAwfmBAiaAQfmBAiaAQeABgCABgCABgDmBwKaBAeAAweAAwfmBAiaAQfmBAiaAQeABgeAAweAAwfmBAiaAQfmBAiaAQeABgCABgCABgDmBwKaBAeAAweAAwfmBAiaAQfmBAiaAQeABgCABgCAEgCAAwHmAQKaAQCAAwCAAwGAAwCAAwDmBAKaAQCAAwHmAQKaAQCAAwCAAwCAAwHmAQKaAQCANgeAAweAAwfmBAiaAQfmBAiaAQeABgCABgCABgDmBwKaNAWAAwPmAQSaAQWAAwWAAwWAAwWAAwOAAwPmAQSaAQWAAwPmAQSaAQWAAwWAAwOAAwWAAwXmBASAJAmaDQCABgCABgDmBwKaBAeAAweAAwfmBAiaAQfmBAiaAQeANgqAAwvmAQmaAQqAAwqAAwqAAwqAAwuAAwPmAQSaAQWAAwPmAQSaAQWAAwWAAwOAAwWAAwXmBASaAQOAAwWAAwXmBASaAQWAAwPmAQSaAQWAAwWAAwWAAwWAAwOAAwPmAQSaAQWAAwPmAQSaAQWABgOAAwWAAwXmBASaAQWAAwPmAQSaAQWAAwWAAwWAAwWAAwOAAwPmAQSaAQWAAwPmAQSaAQWABgWAAwPmAQSaAQWABgWAAwOAAwWAAwOAAwWAAwWAAwOAAwPmAQSaAQWAAwPmAQSaBwCABgCABgDmBwKaBACAAwHmAQKaAQCAAwCAAwCAAwCACQCAAwHmAQKaAQCAAwCAAwGAAwCAAwDmBAKaAQCAAwHmAQKaAQCABgCAAwCACQCAAwHmAQKaAQCAAwCAAwCAAwCAAwGAAwPmAQSaAQWAAwPmAQSaAQWAAwWAAwOAAwWAAwXmBASaAQWAAwPmAQSaAQWABgWAAwWACQyABgyAEgCAAwHmAQKaAQCAAwCAAwGAAwCAAwDmBAKaAQCAAwGAAwWAAwOAAwWAAwWADwUMASw95gEBLD2AAwEsQuYBASxCgAMBLFaAAwEsOYADASw55gEBLDmZAQEsR4ADASxbgAMBLEfmAQEsUYAD6AKALQCABgCABgGABgGABgCABgGABgKABgOADAGABgGABgGABgGABgCABgGABgGABgCABgCABgGABgGADACABgGABgCABgCABgCABgGABgGABgKABgKABgOABgOABgKABgOABgKABgOABgKABgKABgKABgKABgSABgGABgGABgGABgGABgCABgGABgGADAGABgGABgGABgGABgGABgKABgOADAGABgCABgCABgGABgGABgKABgKABgKABgKABgOABgOABgKABgOABgKABgKABgSABgKABgOABgOABgKABgKABgOABgOABgKABgGABgGABgGABgGABgCABgGABgGADAGABgCABgCABgGABgGABgKABgKABgKABgKABgOABgOABgKABgOABgKABgOADAGABgGABgGABgGABgGABgCABgCABgGABgCABgCABgGABgKABgKABgOABgKABgKABgKABgOABgOABgKABgKABgOABgOABgKABgOABgKABgKABgKABgKABgOABgKABgSABgOABgKABgKABgOABgOABgKABgKABgKABgKABgKABgKABgKABgOABgKABgKABgSABgKABgOABgOABgKABgKABgOABgOABgKABgKABgKABgKABgKABgOABgKABgKABgSABgGABgGABgGABgGABgGABgKABgOADAGABgCABgCABgGABgGABgKABgKABgKABgKABgKABgKABgKABgOABgKABgKABgSABgKABgKABgKABgSABgGABgGAEgWABgaABgaABgWABgGABgGABgGABgGABgWABgaABgaABgWABgWABgXmDQeaBAGABgGABgGABgGABgWABgaABgaABgWABgWABgaABgaABgWABgGABgGABgGABgGACQWACQWABgWABgWABgaABgaABgWABgGABgGABgGABgGABgWABgaABgaABgWABgWABgaABgaABgWABgGABgGABgGABgGABgWABgaABgaABgWABgGABgGAEgCABgGABgGABgCABgCABgGABgCABgCAEgiAEgiADAiABgWABgaABgaABgWABgGABgGABgGABgGAGwOAFQOABgKABgOABgOABgKABgKABgOABgOABgKALQiACQGABgGABgGABgGABgWABgaABgaABgWALQmACQqABgiABgiABgKABgKABgOABgOABgKABgOABgKABgKABgOABgOABgKABgKABgKABgOABgKABgKABgOABgOABgKABgKABgKABgKABgKABgKABgKABgOABgKABgKABgSABgGABgGABgGABgGABgCABgGABgGADACABgGABgGABgCABgCABgCABgGADACABgGABgGABgKABgKABgOABgOABgKABgKABgKABgOADAuADwuACQCABgGABgGABgCABgCABgKABgOADAOADwOADAQUASY9mQEBJj3mAQEmOZkBASZRmQEBJkLmAQEmVpkBASY55gEBJkeZAQEmR+YBASZCgAMBJkKZAQEmR+YEASZHgAMBJk2ZAQEmTYADASZN5gEBJluAAwEmUYADASZWgAMBJmGAA4AB5i4AmhYB5goCgAwAmjEB5hYAgBsDgBUCmhkE5goCmg0E5g0FmgcE5jEAgCQCgAwAmg0B5hYCgA8FmhYE5goCmgoE5hkCmhkE5i4Amg0B5hYCgA8FmhYE5goCgAwAmiUB5hkDgAkCgBUCgAYFgBUCmhkEgAwE5gcCgAYFmhMEgA8E5hYCgA8FgAwFgAYCgAYFgAkCmgoE5hkCmhkE5g0FgAYCgAYFgAkCmgoE5iUCgAwAmg0B5hYCgA8FgAwFgAYCgAYFgAkCmgoE5hAFmgcEgHsGgLgCAeYZA4ADB4AGB5oNCOYBB4AVB5o6CYAPCeYHCpoKCYAGCeYWApoZBIADC+YNB5oHCOYBB5oHC4AMDOY3B5oKCOYBB5oHCOYEDZoEDoAGD4AGEOYZApoZBIAMBOYWAoAPBZoKBOYWAoAPBYAMBYAGAoAGBYAJApoKBOYxAJoZAeYNA4AJAIAYApoZBOYNBYAJAJoHEeYNA5ocAeYHAoAGBYAJAIAGCpocEoAGEwsBJD2AAwEkQoADASRHgAMBJEKZAQEkQuYBASRHmQEBJE2ZAQEkTeYBASRRgAMBJFaAAwEkYYADRIBIAIByAIASAIAkAYAeAYAGAYBUAIAwAIASAYAeAYAMAYAYAYBsAIASAYAeAYBOAIAGAIAwAYBIAYAkAYASAYAMAYASAYAMAYAYAYAqAYASAYAMAYAkAIAwAIASAYAMAYASAYAMAYASAYAGAYDOAwCADwKAGwKARQHmCgOaEASAGAHmLgWaBwKAEgKAQgLmEAWABgaaBAeAGwKAPAGAEgGAHgGAEgGADAGAEgGADAGAWgCAHgCAKgGAEgiABgiABgiABgiAPAGAEgmADAoJATI95gEBMkKZAQEyR4ADATJHmQEBMkLmBAEyR+YBATJN5gEBMk2ZAQEyQuYBI4BdAIBIAOZ2AZoxAIAwAOZeAZphAIBgAOa+AQGAYAGAYAGaMQDmXgGAGAGamQMAgDYCgBUC5gQDgEgBgAkBmhAE5kYDmgoF5g0DmkYFgAwCgAkG5g0HgMYBAZoxAIAwAIBIAIBIAOYQAZoTCAsBLVGZAQEtVoADAS09mQEBLUfmAQEtR4ADAS1C5gEBLUKAAwEtQpkBAS1HmQEBLU3mAQEtTYADIuZeAIBIAJp2AeYxAIAwAJpeAeZhAIBgAJq+AQGAYAGAYAHmMQCaXgGAGAHmmQMCmjcDgBgEgEUFgAwG5hMHmkYD5gcImgcE5kwIgA8ImgcJgAwKgMYBAeYxAIAwAIBIAIBIAJoQBuYTBwQBMU3mAQExUYADATFWgAMBMWGAAwSA0Q8AgIMDAYBUAoAMAw==");
  const lanes={}; let offset=0;
  function integer(){
    let n=0,m=1,b;
    do{b=bytes.charCodeAt(offset++);n+=(b&127)*m;m*=128}while(b&128);
    return n;
  }
  for(const k of names){
    const shapes=Array.from({length:integer()},()=>{
      const notes=Array.from({length:integer()},()=>[integer(),integer(),integer()]);
      return {notes,high:notes[notes.length-1][0],vel:Math.max(...notes.map(n=>n[1]))};
    });
    let tick=0;
    lanes[k]=Array.from({length:integer()},()=>({tick:tick+=integer(),shape:shapes[integer()]}));
  }
  function lastOnset(lane,tick){
    let a=0,b=lane.length;
    while(a<b){const j=(a+b)>>1;if(lane[j].tick<=tick)a=j+1;else b=j}
    return lane[a-1];
  }
  function at(t){
    t=Math.max(0,Math.min(316,t));
    const tick=t*rate, ph=sections.reduce((p,s,i)=>t>=s[0]?i:p,0);
    const trading=ph===5?Math.floor((t-204)/6):-1;
    const lead=ph===2||ph===3?"piano":ph===4?"bass":trading>=0?trades[trading]:"";
    const m={ph,lead,bar:Math.min(208,1+Math.floor(tick/(4*ppq))),trade:trading,
      label:sections[ph][1]+(trading>=0?" · "+lead[0].toUpperCase()+lead.slice(1):""),
      beat:Math.min(t,lastStrike)*rate/ppq,motionTime:Math.min(t,lastStrike),
      note:62,lh:54,bn:34,keysR:[],keysL:[]};
    for(const k of names){
      const e=lastOnset(lanes[k],tick);
      const age=e?(tick-e.tick)/rate:Infinity;
      m[k]=e&&age<2?(e.shape.vel/127)*Math.exp(-decay[k]*age):0;
      if(!e)continue;
      if(k==="p")m.note=e.shape.high;
      if(k==="c")m.lh=e.shape.high;
      if(k==="b")m.bn=e.shape.high;
      if((k==="p"||k==="c")&&age<2){
        const keys=k==="p"?m.keysR:m.keysL;
        for(const [pitch,,len] of e.shape.notes)if(tick<e.tick+len)keys.push(pitch);
      }
    }
    m.tom=Math.max(m.tomHi,m.tomLo);
    return m;
  }
  return {duration:316,lastStrike,sections,shots,at};
})();

const performers=(()=>{
 const {ink:K,cream:C,rust:R,gold:Y,teal:T,navy:N}=palette;
 function head(x,y,a,flip,hat){
  group(x,y,a,()=>{g.scale(flip,1);
   path("M-15 -25 Q4 -34 15 -20 L15 -10 23 -2 16 1 15 11 Q10 17 2 15 L1 29 -15 22 -11 6 Q-23 -6 -15 -25Z",Y);
   path("M-17 -6 Q-30 -31 -8 -35 Q10 -39 17 -22 L5 -18 -3 -19 -4 -7 -10 -2 -11 8Z",K);
   path("M-2 12 Q6 18 14 10 L10 20 1 23Z",R);
   line(6,-11,15,-12,K,2); line(13,5,17,4,K,1.3);
   if(hat){path("M-26 -23 L-17 -29 -14 -43 8 -40 15 -28 27 -24 Q4 -18 -26 -23Z",K);line(-14,-30,10,-28,T,3)}
  })
 }
 function piano(t,m){
  const right=m.p||0,left=m.c||0;
  const played=Math.max(left,right), sw=.006*Math.sin(m.beat*Math.PI*.5)+.045*played;
  // Perspective keybed: the bass end is nearest to the player's left wrist.
  const keyOf=n=>Math.max(0,Math.min(22,Math.round((n-48)*.52)));
  const keys=[keyOf(m.lh||55),keyOf(m.note||74)];
  path("M42 287h69v9H42z M48 294h7l-4 64h-5z M102 294h6l5 62h-5z",K);
  path("M62 260Q89 252 130 265L145 335 158 342 157 347 129 346 111 286 92 288 86 340 99 349 97 353 68 350 68 286Z",N);
  group(81,267,sw,()=>{
   path("M-22 16Q-28 -18 -15 -59Q-7 -82 9 -95L32 -92 48 -71 52 -29 25 -32 15 4Z",K);
   path("M13 -91L29 -89 39 -70 28 -77 21 -57 18 -75 9 -78Z",C);
   head(20,-109,.08,1,false);
  });
  path("M161 232L240 211Q294 205 357 193L368 202Q374 225 343 237L250 260 163 254Z",K);
  path("M169 257l8 0 -5 94 -5 0z M238 260l12 -2 7 97 -7 1z M344 236l7 -3 -8 94 -5 0z",K);
  path("M166 229L242 211 257 215 174 238Z",C);
  for(let j=1;j<23;j++){let x=167+j*3.45,y=229-j*.82;line(x,y,x+7,y+7,N,.7);if(![2,6].includes(j%7))line(x+1,y,x+4,y+3.2,K,2.2)}
  for(const [j,force] of [[keys[0],left],[keys[1],right]]){
   const x=167+j*3.45,y=229-j*.82;
   if(force>.05){g.save();g.globalAlpha*=force;path(`M${x} ${y}l3 -.7 7 6.8 -3 .7Z`,R);g.restore()}
  }
  path("M222 211L356 189 360 193 229 217Z",Y);
  path("M224 207L253 137 257 139 231 210Z",K);
  path("M206 182Q249 155 320 111L354 90Q366 89 353 102L270 173 220 190Z",K);
  line(214,185,350,99,T,1.6);
  // Draw the hands over the keys so even a quiet chord reads independently.
  keys.forEach((j,i)=>{
   const hit=i?right:left, tip=170+j*3.45, ky=233-j*.82, lift=9*(1-hit);
   const wx=tip-13,wy=ky-6-lift, sx=104+i*6+sw*60, sy=193+i*3;
   path(`M${sx} ${sy}q7 -6 14 5l18 25L${wx-4} ${wy-2}l4 7 -35 6q-11 1 -16 -7l-19 -25Z`,i?N:T);
   path(`M${wx-5} ${wy-2}q8 -4 13 0l8 7 -2 2 -9 -6 5 6 -2 1 -7 -5 -5 1Z`,Y);
  });
 }
 function bass(t,m){
  const pl=m.b||0, pitch=m.bn||34, shift=Math.max(-27,Math.min(38,(pitch-37)*3));
  path("M441 210L486 209 492 340 509 350 507 356 480 354 465 260 454 342 463 350 461 357 433 354Z",K);
  group(461,218,Math.sin(m.beat*Math.PI*.5)*.007+pl*.019,()=>{
   path("M-21 15Q-31 -39 -18 -71L-9 -94 11 -101 29 -85 35 -1Z",N);
   path("M-9 -95l12 14 13 -17 9 7 -20 38 -11 -27Z",C);
   head(4,-115,-.1,1,true);
  });
  group(526,350,-.105+(.018*pl),()=>{
   line(0,-20,-1,10,K,3);
   const body="M-8 -181Q-38 -180 -34 -153Q-35 -140 -24 -131Q-20 -117 -36 -105Q-58 -89 -53 -60Q-48 -22 -13 -17Q29 -11 41 -38Q55 -70 33 -103Q20 -117 22 -131Q40 -162 20 -175L8 -184Z";
   path(body,R,K,3.5);
   path("M-36 -95Q-57 -54 -27 -32Q-14 -24 5 -25Q-30 -22 -40 -43Q-50 -65 -36 -95Z",Y);
   path("M-7 -169L-2 -287 6 -286 7 -164 3 -92 -6 -92Z",K);
   path("M-5 -281l-1 -20q-10 -6 -5 -15q7 -11 17 -4q8 8 0 18l1 20Z",R,K,2);
   ell(-4,-313,4,4,Y);
   for(let j=0;j<4;j++){let v=-3+j*2;const bend=j===pitch%4 ? 3*pl*Math.cos(t*65) : 0;path(`M${v} -286 Q${v+bend} -150 ${v+bend} -126 T${v*1.4} -64`,null,C,.8);line(j%2?4:-4,-285-j*4,j%2?10:-10,-287-j*4,K,2)}
   path("M-8 -65H8L3 -27 -3 -27Z",K);line(-12,-82,13,-82,Y,3);
   for(let s of [-1,1]){g.save();g.scale(s,1);path("M18 -120q9 -5 4 9l-6 17q-3 9 3 5",null,K,2.3);g.restore()}
   let ly=-223+shift;
   path(`M-46 -159Q-28 -176 -7 ${ly-3}l7 3 -6 10 -27 62 -16 15Z`,T);
   ell(-3,ly,7,4,Y,-.5);
   path(`M-61 -184Q-72 -175 -68 -143L${-32+pl*8} ${-128+pl*5}l9 -5 -34 -24 4 -21Z`,N);
   path(`M${-34+pl*7} ${-134+pl*5} l13 -2 ${17-pl*4} 5 3 4 -4 1 -7 -4 -11 2Z`,Y)
  })
 }
 function drums(t,m){
  const x=808,r=m.ride||0,s=m.snare||0,h=m.hat||0,f=m.tomHi||0,l=m.tomLo||0,k=m.kick||0,c=m.crash||0;
  const hit=Math.max(r,s,h,f,l,k,c);
  group(x,245,.004*Math.sin(m.beat*Math.PI)+.012*hit,()=>{
   path("M-44 16Q-45 -33 -27 -58L-15 -75 10 -77Q43 -61 43 -6L27 22Z",K);
   path("M-17 -73l14 8 15 -11 -6 21 -14 17Z",T);
   head(-4,-90,-.05,-1,false);
   // The pedal chick uses a foot. Each stick chooses a drum from its own lane.
   const leftCrash=c>s, floor=l>r&&l>f, rack=f>r&&!floor;
   const lh=leftCrash?c:s, rh=floor?l:rack?f:r;
   const sticks=[[-24,-41,-51,-36,leftCrash?750:755,leftCrash?171:242,lh],
                 [22,-42,45,-45,floor?890:rack?851:915,floor?247:rack?223:170,rh]];
   sticks.forEach(([sx,sy,u,v,tx,ty,n],i)=>{
    const wx=u+(tx-x-u)*.32*n,wy=v+(ty-245-v)*.36*n;
    path(`M${sx} ${sy}q10 -4 14 9l${i?7:-13} 13L${wx} ${wy+4}l-1 -7 -17 4 -21 -16Z`,i?N:T);
    ell(wx,wy,7,4,Y);line(wx-4,wy+1,tx-x,ty-245-17*(1-n),Y,2.8);
   })
  });
  function stand(x,y){line(x,y,x,343,K,2.2);for(let j of [-21,18])line(x,325,x+j,350,K,2.2)}
  stand(750,173);stand(915,173); stand(716,206);stand(756,264);stand(889,272);
  function cym(x,y,w,a){group(x,y,a,()=>{ell(0,0,w,4.2,K);ell(0,-2,w,3.6,Y);ell(-2,-4,7,2.4,Y);line(0,-6,0,-10,K,2)})}
  cym(750,170,29,.12+c*.09);cym(915,170,53,-.09+r*.045);cym(716,210,31,.02);cym(716,203+h*4,31,.02);
  function shell(x,y,w,d){path(`M${x-w} ${y}h${2*w}v${d}q-${w} 7 -${2*w} 0Z`,R,K,2);ell(x,y,w,5,C);for(let j of [-.75,-.1,.72])line(x+j*w,y+3,x+j*w,y+d-1,Y,2)}
  shell(890,247+l*2,29,42);shell(755,242+s,26,16);
  ell(823,302,49+m.kick,52+m.kick,K);ell(820,301,44,48,C);ell(820,301,39,43,T);
  line(783,327,773,352,K,3);line(859,328,866,352,K,3);
  ell(831,324,7,7,K); shell(851,223+f,23,23)
 }
 return {piano,bass,drums}
})();


const scene=(()=>{
  // A single repeatable paper tile. Keeping it fixed avoids noisy flicker.
  const tile=document.createElement('canvas');tile.width=tile.height=128;
  const c=tile.getContext('2d');let seed=43;
  function rand(){seed=(Math.imul(1664525,seed)+1013904223)>>>0;return seed/4294967296}
  for(let i=0;i<2900;i++){
    c.fillStyle=i%3?'rgba(32,40,36,.09)':'rgba(253,246,218,.18)';
    c.fillRect(rand()*128,rand()*128,.45+rand()*1.1,.4+rand()*.8)
  }
  const grain=g.createPattern(tile,'repeat');
  function backdrop(){
    rect(0,0,1000,585,cream);
    path('M623 0H1000V480L816 505Z',teal);
    ell(870,235,162,162,rust);
    for(let i=0;i<7;i++){
      g.beginPath();g.arc(870,235,137-i*8,-1.83,-.39);
      g.strokeStyle=cream;g.lineWidth=i===0?2:1;g.stroke()
    }
    path('M0 247L240 174 383 530 0 548Z',gold);
    path('M319 538L444 179 589 179 690 539Z','#ddc698');
    path('M589 179L644 179 753 539H681Z',teal);
    path('M0 515Q428 540 1000 491V585H0Z',navy);
    path('M0 538Q469 558 1000 509L1000 514Q448 560 0 541Z',teal);
    path('M22 553l270 5 47 4 -285 -4z M489 551l176 -7 51 0 -170 9z M739 548l220 -20 27 1 -196 20z',ink)
  }
  function title(){
    type('WHO GETS THE',42,46,'bold 19px monospace',ink);
    line(195,40,302,40,rust,3);
    g.save();g.translate(36,149);g.scale(.9,.98);
    type('Last Word?',2,2,'italic bold 119px Georgia,serif',gold);
    type('Last Word?',0,0,'italic bold 119px Georgia,serif',ink);g.restore();
    type('S M A L L   H O U R S',713,35,'bold 16px monospace',cream);
    type('J A Z Z   C L U B',713,59,'bold 13px monospace',cream);
    line(713,71,925,71,cream,1.5)
  }
  function floor(){
    ell(184,357,132,4,ink,-.014);ell(496,360,55,3.8,ink,-.03);
    ell(824,355,102,3.1,ink,-.045)
  }
  function light(m,t){
    const leads=music.shots;
    for(const [a,b,x] of leads){
      if(t<a||t>b)continue;
      let v=Math.min(1,(t-a)/.48,(b-t)/.48);
      g.save();g.globalAlpha=.25*v;
      path('M'+(x+55)+' 2l45 -3 88 346q-121 22 -297 4Z',cream);
      ell(x+15,349,145,9,cream,-.03);g.restore()
    }
  }
  function finish(){g.fillStyle=grain;g.fillRect(0,0,1000,585)}
  return {backdrop,title,floor,light,finish}
})();
// (원본: const reduce=matchMedia('(prefers-reduced-motion: reduce)'); — 동작 줄이기는 아카이브가 넘겨준다)
function camera(t){
  const shots=music.shots;
  for(const [a,b,x] of shots)if(t>=a&&t<b&&!reduce()){
    const z=Math.min(1,(t-a)/.9,(b-t)/.9);
    const k=.062*z*z*(3-2*z);g.translate(-x*k,-194*k);g.scale(1+k,1+k)
  }
}
function render(t,m){
  const s=cv.width/1000;
  g.setTransform(s,0,0,s,0,0);scene.backdrop();
  g.save();g.beginPath();g.rect(0,158,1000,397);g.clip();g.translate(0,169);
  camera(t);scene.light(m,t);scene.floor();
  performers.piano(m.motionTime,m);performers.bass(m.motionTime,m);performers.drums(m.motionTime,m);
  g.restore();scene.title();
  type('PIANO',55,568,'bold 12px monospace',cream);
  type('UPRIGHT BASS',422,568,'bold 12px monospace',cream);
  type('DRUMS',771,568,'bold 12px monospace',cream);
  scene.finish();
}

  return {
    duration: music.duration,
    sections: music.sections,
    /** t초의 한 장면을 그리고, 그 순간의 악보 상태(구간 이름, 마디)를 돌려준다 */
    show(t) {
      const m = music.at(t);
      render(t, m);
      return { label: t >= 312 ? 'Coda · 잔향' : m.label, bar: m.bar, ph: m.ph };
    },
  };
}
