// WebGL2가 없는 브라우저도 같은 종이 원화와 경첩, 카메라, 시간표를 사용한다.
import { Vector3 } from 'three-r128';

export function drawBook(canvas, camera, state) {
  const { book, pageL, pageR, coverBoard, coverHinge, coverTex, leafF, leafB, objs, LK, T } = state;
  const g = canvas.getContext('2d'), w = canvas.width, h = canvas.height;
  book.updateMatrixWorld(true);
  camera.updateMatrixWorld(true);
  const screen = (o, x, y, z) => {
    const v = new Vector3(x, y, z).applyMatrix4(o.matrixWorld).project(camera);
    return [(1 + v.x) * w / 2, (1 - v.y) * h / 2];
  };
  const point = (m, i) => {
    const a = m.geometry.attributes.position;
    return screen(m, a.getX(i), a.getY(i), a.getZ(i));
  };
  const bg = g.createRadialGradient(w*.5, h*.45, 0, w*.5, h*.45, Math.max(w,h)*.7);
  bg.addColorStop(0, LK.bg.clone().lerp(LK.p2c,.24).getStyle());
  bg.addColorStop(1, LK.bg.getStyle());
  g.fillStyle = bg;
  g.fillRect(0,0,w,h);
  // 원근이 도드라지는 책장은 얇은 가로 띠로 그린다. 같은 방법으로 조각의 기울기도 반영한다.
  function sheet(image, a, b, c, d, count, opacity = 1, from = 0, to = 1){
    if (!image || opacity <= 0) return;
    g.save();
    g.globalAlpha = Math.min(1,opacity);
    // 원근 때문에 양끝의 길이가 다른 만큼만 분할한다. 두 모서리 사이의 중심선을 따라 띠를 놓는다.
    const sx = c[0]-a[0], sy = c[1]-a[1], ex = d[0]-b[0], ey = d[1]-b[1];
    count = Math.max(count, Math.min(150, Math.ceil(Math.hypot(ex-sx,ey-sy)*.75)));
    const width = image.width*(to-from), height = image.height/count;
    for(let i=0;i<count;i++){
      const t = i/count;
      const x = a[0]+(c[0]-a[0])*t, y = a[1]+(c[1]-a[1])*t;
      const dx = b[0]+(d[0]-b[0])*t-x, dy = b[1]+(d[1]-b[1])*t-y;
      g.setTransform((dx+(ex-sx)/count*.5)/width,(dy+(ey-sy)/count*.5)/width,
        (sx+ex)/2/image.height,(sy+ey)/2/image.height,x-(ex-sx)/count*.25,y-(ey-sy)/count*.25);
      const bleed = count > 1 ? .9 * image.height / Math.max(1, Math.hypot(c[0]-a[0],c[1]-a[1])) : 0;
      g.drawImage(image,from*image.width,i*height,width,height,0,0,width,height+bleed);
    }
    g.restore();
  }
  function edge(a,b,c,d){
    g.save();
    g.beginPath(); g.moveTo(...a); g.lineTo(...b); g.lineTo(...d); g.lineTo(...c); g.closePath();
    g.shadowColor = '#000'; g.shadowBlur = h*.04; g.shadowOffsetY = h*.032;
    g.fillStyle = '#1e2540'; g.fill(); g.shadowBlur = 0; g.shadowOffsetY = 0;
    g.lineWidth = Math.max(1,h*.008); g.strokeStyle = '#27304b'; g.stroke();
    g.beginPath(); g.moveTo(...c); g.lineTo(...d); g.strokeStyle = '#cab697'; g.lineWidth = h*.012; g.stroke();
    g.restore();
  }
  for(const page of [pageR,pageL]){
    if(!page.visible || !page.material.map) continue;
    const q = [0,1,2,3].map(i => point(page,i));
    if(q[1][0] < q[0][0]) continue;
    edge(...q); sheet(page.material.map.image,...q,44);
  }
  if(coverHinge.rotation.z < Math.PI/2){
    const q = [[-1,-1],[1,-1],[-1,1],[1,1]].map(([x,z])=>screen(coverBoard,x*2.58,.03,z*3.65));
    edge(...q); sheet(coverTex.image,...q,64);
  }
  if(leafF.visible){
    const n = leafF.geometry.attributes.position.count/2;
    for(let i=0;i<n-1;i++){
      const a = point(leafF,i), b = point(leafF,i+1), c = point(leafF,i+n), d = point(leafF,i+n+1);
      const f = b[0]>a[0], j = f ? i : n-2-i;
      sheet((f ? leafF : leafB).material.map.image,...(f?[a,b,c,d]:[b,a,d,c]),4,1,j/(n-1),(j+1)/(n-1));
    }
  }
  for(const obj of Object.values(objs)){
    if(!obj.grp.visible) continue;
    const pieces = obj.pieces.filter(p=>p.mesh.visible).sort((a,b)=>a.hinge.position.z-b.hinge.position.z);
    for(const {mesh,mat} of pieces){
      const q = [0,1,2,3].map(i=>point(mesh,i));
      sheet(mat.map.image,...q,12,mat.opacity);
      if(mat.emissiveMap){
        g.globalCompositeOperation = 'screen';
        sheet(mat.emissiveMap.image,...q,12,mat.opacity*mat.emissiveIntensity*.65);
        g.globalCompositeOperation = 'source-over';
      }
    }
    g.save(); g.globalCompositeOperation = 'lighter';
    for(const {spr,spec} of obj.glows){
      if(!spr.visible) continue;
      const [x,y] = screen(spr,0,0,0), radius = Math.max(1,Math.abs(screen(spr,.5,0,0)[0]-x));
      const light = g.createRadialGradient(x,y,0,x,y,radius);
      light.addColorStop(0,spec.c); light.addColorStop(1,'transparent');
      g.globalAlpha = Math.min(1,spr.material.opacity*.68);
      g.fillStyle = light; g.fillRect(x-radius,y-radius,2*radius,2*radius);
    }
    g.restore();
  }
  g.save(); g.fillStyle = LK.dc.getStyle();
  for(let i=1;i<=100;i++){
    g.globalAlpha = LK.dop*(.35+.26*Math.sin(T+i));
    g.fillRect(w*((i*.618)%1),h*((i*.299+T*LK.dsp*.04+10)%1),1.6,1.6);
  }
  g.restore();
}
