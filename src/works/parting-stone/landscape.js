// 이별하는 돌 — 풍경
// 원본 <script>의 '풍경' 블록(돌 → 낙조 → 밀물 → 비 → 보리밭 → 멀어지는 사람 → 돌)을 그대로 옮기고 함수로 감쌌다.
// 바꾼 곳: 캔버스와 장면 시각(S, E)을 인자로 받고, 창 크기 대신 캔버스 크기로 맞추며(resize를 밖에서 부른다),
// 그리기 함수와 크기 맞추기만 내보낸다.
export function createLandscape(cv, S, E) {
'use strict';
var LAST = S.length - 1;
var ctx=cv.getContext('2d'), w=0,h=0;
function resize(){
  var d=Math.min(window.devicePixelRatio||1,2);
  w=cv.clientWidth; h=cv.clientHeight; cv.width=w*d; cv.height=h*d; ctx.setTransform(d,0,0,d,0,0);
}

//              돌            낙조           밀물           비            보리밭         사람           돌
var TOP =[[38,45,52],  [56,60,84],   [42,54,82],   [40,50,60],  [66,72,74],   [48,50,70],   [28,32,38]];
var HOR =[[54,63,72],  [228,142,90], [234,152,98], [76,92,104], [202,174,112],[152,120,122],[50,52,58]];
var GND =[[44,52,60],  [72,58,62],   [34,68,92],   [40,52,62],  [70,78,46],   [42,44,54],   [32,34,40]];
var SUN =[0,1,.9,0,0,.0,0], SEA=[0,.35,1,.25,0,0,0], RAIN=[0,0,0,1,0,0,0],
    GRASS=[0,0,0,0,1,.3,0], STONE=[1,0,0,.75,0,0,1], FIG=[0,0,0,0,0,1,0];

function clamp(x){return x<0?0:x>1?1:x}
function ease(x){x=clamp(x);return x*x*(3-2*x)}
function lerp(a,b,f){return a+(b-a)*f}
function val(a,p){var i=Math.min(Math.floor(p),LAST),f=p-i;return lerp(a[i],a[Math.min(i+1,LAST)],f)}
function col(a,p){var i=Math.min(Math.floor(p),LAST),f=p-i,x=a[i],y=a[Math.min(i+1,LAST)];
  return [lerp(x[0],y[0],f),lerp(x[1],y[1],f),lerp(x[2],y[2],f)]}
function rgb(c,a){return 'rgba('+(c[0]|0)+','+(c[1]|0)+','+(c[2]|0)+','+(a===undefined?1:a)+')'}
function mix(a,b,f){return [lerp(a[0],b[0],f),lerp(a[1],b[1],f),lerp(a[2],b[2],f)]}
function u(k,t){return clamp((t-S[k])/(E[k]-S[k]))}
function pos(t){
  for(var k=0;k<LAST;k++){
    var a=E[k]-1, b=a+4.6;
    if(t<a) return k;
    if(t<b) return k+ease((t-a)/4.6);
  }
  return LAST;
}
function rnd(seed){var x=Math.sin(seed*127.1+311.7)*43758.5453;return x-Math.floor(x)}
var drops=[],stalks=[],motes=[],i;
for(i=0;i<130;i++)drops.push({x:rnd(i),y:rnd(i+.5),s:.6+rnd(i+.9)*.8});
for(i=0;i<230;i++)stalks.push({x:rnd(i*1.7),h:rnd(i*2.3)});
for(i=0;i<40;i++)motes.push({x:rnd(i*3.1),y:rnd(i*4.7),s:.4+rnd(i*5.3),p:rnd(i*6.1)*6.28});

var P_BODY=new Path2D('M40,98 C28,56 76,22 132,20 C192,18 238,46 242,92 C246,138 200,168 140,170 C84,172 50,142 40,98Z'),
    P_SHADE=new Path2D('M52,118 C80,150 130,160 176,152 C208,146 232,124 240,100 C242,138 200,168 140,170 C92,171 62,148 52,118Z'),
    P_LIGHT=new Path2D('M78,58 C98,38 134,32 160,36 C132,40 104,50 86,68 C80,72 74,64 78,58Z');
var WARM=[226,104,80];

function draw(T,t){
  var p=pos(T), hy=h*.64, m=Math.min(w,h), g, k, x, y, a;
  var top=col(TOP,p), hor=col(HOR,p), gnd=col(GND,p);

  // 하늘
  g=ctx.createLinearGradient(0,0,0,hy);
  g.addColorStop(0,rgb(top)); g.addColorStop(1,rgb(hor));
  ctx.fillStyle=g; ctx.fillRect(0,0,w,hy+1);

  // 지는 해
  var sun=val(SUN,p), r=m*.075, sx=w*.7,
      sy=lerp(h*.34,hy-r*.25,ease(u(1,T)))+ease(u(2,T))*r*1.25;
  if(sun>.01){
    g=ctx.createRadialGradient(sx,sy,0,sx,sy,r*5);
    g.addColorStop(0,'rgba(255,196,130,'+(.5*sun)+')'); g.addColorStop(1,'rgba(255,196,130,0)');
    ctx.fillStyle=g; ctx.fillRect(0,0,w,hy);
    ctx.fillStyle='rgba(255,214,160,'+sun+')';
    ctx.beginPath(); ctx.arc(sx,sy,r,0,6.2832); ctx.fill();
  }

  // 땅과 바다
  g=ctx.createLinearGradient(0,hy,0,h);
  g.addColorStop(0,rgb(mix(hor,gnd,.45))); g.addColorStop(1,rgb(gnd));
  ctx.fillStyle=g; ctx.fillRect(0,hy,w,h-hy);

  var sea=val(SEA,p);
  if(sea>.01){
    // 해의 물비늘
    for(k=0;k<14;k++){
      y=hy+(k+.6)/14*(h-hy)*.7;
      var ww=r*(.7+k*.3)*(.55+.45*Math.sin(t*1.3+k*1.7));
      ctx.fillStyle='rgba(255,200,140,'+(sun*sea*.4*(1-k/14))+')';
      ctx.fillRect(sx-ww+Math.sin(t*.7+k)*6,y,ww*2,1.6);
    }
    // 밀려오는 물결
    ctx.lineWidth=1;
    for(k=0;k<10;k++){
      var b=((k+(t*.11))%10)/10, yy=hy+(h-hy)*b*b*1.05, amp=1.5+b*7;
      ctx.strokeStyle='rgba(255,220,190,'+(sea*.26*Math.min(1,b*5)*(1-b*.4))+')';
      ctx.beginPath();
      for(x=0;x<=w+12;x+=12){
        y=yy+Math.sin(x*.013*(1.5-b)+t*.8+k*2.1)*amp;
        if(x===0)ctx.moveTo(x,y);else ctx.lineTo(x,y);
      }
      ctx.stroke();
    }
  }

  // 비
  var rn=val(RAIN,p);
  if(rn>.01){
    ctx.strokeStyle='rgba(200,222,236,'+(rn*.3)+')'; ctx.lineWidth=1; ctx.beginPath();
    drops.forEach(function(d){
      var len=14+d.s*12, X=(((d.x*w*1.3-t*d.s*46)%(w*1.3))+w*1.3)%(w*1.3), Y=(d.y*h+t*d.s*540)%h;
      ctx.moveTo(X,Y); ctx.lineTo(X-len*.26,Y+len);
    });
    ctx.stroke();
  }

  // 멀어지는 사람
  var fg=val(FIG,p);
  if(fg>.01){
    var pr=clamp((T-S[5]-1)/(E[5]+1.5-S[5])), fy=hy+h*.11;
    var px=pr+.022*Math.sin(pr*30)*(1-pr);            // 떨어지질 않는 걸음
    x=lerp(w*.22,w*.93,px); var kf=h/620*lerp(1.5,.8,pr);
    ctx.strokeStyle='rgba(255,255,255,'+(.09*fg)+')'; ctx.lineWidth=1;
    ctx.beginPath(); ctx.moveTo(0,fy+1); ctx.lineTo(w,fy+1); ctx.stroke();
    ctx.fillStyle='rgba(18,20,26,'+(.92*fg)+')';
    ctx.beginPath(); ctx.arc(x,fy-27*kf,4.3*kf,0,6.2832); ctx.fill();
    ctx.beginPath(); ctx.moveTo(x-3.8*kf,fy-22*kf); ctx.lineTo(x+3.8*kf,fy-22*kf);
    ctx.lineTo(x+5.6*kf,fy); ctx.lineTo(x-5.6*kf,fy); ctx.closePath(); ctx.fill();
    ctx.strokeStyle='rgba(206,62,72,'+fg+')'; ctx.lineWidth=2.2*kf; ctx.lineCap='round';
    ctx.beginPath(); ctx.moveTo(x+2*kf,fy-22*kf);
    for(k=1;k<=7;k++) ctx.lineTo(x-k*3.4*kf, fy-22*kf+Math.sin(t*3.2+k*.9)*1.6*kf*(k/4)+k*.7*kf);
    ctx.stroke();
    // 모퉁이
    g=ctx.createLinearGradient(w*.84,0,w,0);
    g.addColorStop(0,'rgba(26,28,36,'+(.96*fg)+')'); g.addColorStop(1,'rgba(36,38,48,'+(.96*fg)+')');
    ctx.fillStyle=g; ctx.fillRect(w*.84,hy-h*.2,w*.16+1,h);
  }

  // 보리밭
  var gr=val(GRASS,p);
  if(gr>.01){
    var n=Math.min(stalks.length,Math.floor(w/4.5)); ctx.lineWidth=1; ctx.lineCap='round';
    for(k=0;k<n;k++){
      var d=stalks[k], H=h*(.1+.22*d.h); x=d.x*w;
      var bend=(Math.sin(x*.006-t*1.4)+.5*Math.sin(x*.014-t*2.3+d.h*6))*H*.26+H*.16;
      ctx.strokeStyle='rgba(226,204,134,'+(gr*(.22+.4*d.h))+')';
      ctx.beginPath(); ctx.moveTo(x,h+2); ctx.quadraticCurveTo(x,h-H*.55,x+bend,h-H); ctx.stroke();
    }
  }

  // 돌
  var st=val(STONE,p);
  var heat=val([.04+.82*ease(u(0,T)),.8,.5,.4,.35,.6,.9],p);
  if(st>.01){
    var s=m*.0019*(1+.012*Math.sin(t*1.1)), cx=w*.5, cy=h*.76;
    g=ctx.createRadialGradient(cx,cy,0,cx,cy,m*.4);
    g.addColorStop(0,rgb(WARM,heat*.42*st)); g.addColorStop(1,rgb(WARM,0));
    ctx.fillStyle=g; ctx.fillRect(0,0,w,h);
    ctx.save(); ctx.globalAlpha=st; ctx.translate(cx,cy); ctx.scale(s,s); ctx.translate(-141,-96);
    ctx.fillStyle='rgba(0,0,0,.22)'; ctx.beginPath(); ctx.ellipse(146,178,96,9,0,0,6.2832); ctx.fill();
    ctx.fillStyle=rgb(mix([141,154,164],WARM,heat*.82)); ctx.fill(P_BODY);
    ctx.fillStyle=rgb(mix([84,96,107],[150,58,46],heat*.8),.55); ctx.fill(P_SHADE);
    ctx.fillStyle='rgba(255,255,255,'+(.24+heat*.18)+')'; ctx.fill(P_LIGHT);
    ctx.restore();
  }

  // 떠도는 온기
  motes.forEach(function(d){
    var X=(((d.x*w+Math.sin(t*.2+d.p)*30+t*6*d.s)%w)+w)%w, Y=(((d.y*h-t*5*d.s)%h)+h)%h;
    ctx.fillStyle=rgb(mix([255,255,255],[255,170,140],heat),.1+.08*Math.sin(t*.8+d.p));
    ctx.beginPath(); ctx.arc(X,Y,.8+d.s,0,6.2832); ctx.fill();
  });

  // 가장자리 어둠
  g=ctx.createRadialGradient(w/2,h*.5,m*.3,w/2,h*.5,Math.max(w,h)*.8);
  g.addColorStop(0,'rgba(0,0,0,0)'); g.addColorStop(1,'rgba(0,0,0,.38)');
  ctx.fillStyle=g; ctx.fillRect(0,0,w,h);
}

return { resize: resize, draw: draw };
}
