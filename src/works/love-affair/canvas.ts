// 원래 복셀 메시의 면과 정점 색, 건반의 발광, 인물의 관절을 그대로 쓴다.
// 캔버스에는 카메라에 투영한 삼각형을 깊이 검사와 함께 그린다.
import * as THREE from 'three';

export class VoxelCanvas {
  private g: CanvasRenderingContext2D;
  private frame!: ImageData;
  private depth!: Float32Array;
  private ratio = 1;
  private prev = -Infinity;
  private textures = new WeakMap<HTMLCanvasElement, ImageData>();
  private vp = new THREE.Matrix4();
  private mvp = new THREE.Matrix4();
  private projected = new Float32Array(0);

  constructor(private canvas: HTMLCanvasElement) {
    this.g = canvas.getContext('2d', { alpha: false })!;
  }
  due() {
    const now = performance.now();
    if (now - this.prev < 40) return false;
    this.prev = now;
    return true;
  }
  setPixelRatio(r: number) { this.ratio = r; }
  setSize(width: number, height: number) {
    const r = Math.min(this.ratio, Math.sqrt(420000 / (width * height)));
    const w = this.canvas.width = Math.max(2, Math.round(width * r));
    const h = this.canvas.height = Math.max(2, Math.round(height * r));
    this.frame = this.g.createImageData(w, h);
    this.depth = new Float32Array(w * h);
    this.prev = -Infinity;
  }
  render(scene: THREE.Scene, camera: THREE.PerspectiveCamera) {
    const { width: w, height: h, data } = this.frame;
    const depth = this.depth;
    depth.fill(0);
    new Uint32Array(data.buffer).fill(0xff070a12);
    camera.updateMatrixWorld();
    scene.updateMatrixWorld();
    this.vp.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
    scene.traverseVisible(node => {
      if (!(node instanceof THREE.Mesh)) return;
      const mat = node.material;
      if (mat.isShaderMaterial) return;
      const geo: THREE.BufferGeometry = node.geometry;
      const pos = geo.attributes.position.array;
      const norm = geo.attributes.normal.array;
      const colors = geo.attributes.color?.array;
      const uv = geo.attributes.uv?.array;
      const indices = geo.index!.array;
      const world = node.matrixWorld.elements;
      const M = this.mvp.multiplyMatrices(this.vp, node.matrixWorld).elements;
      let image: ImageData | undefined;
      const cv = mat.map?.image;
      if (cv instanceof HTMLCanvasElement) {
        image = this.textures.get(cv);
        if (!image) {
          image = cv.getContext('2d')!.getImageData(0, 0, cv.width, cv.height);
          this.textures.set(cv,image);
        }
      }
      if (this.projected.length < pos.length) this.projected = new Float32Array(pos.length);
      const p = this.projected;
      for (let i = 0; i < pos.length; i += 3) {
        const x = pos[i], y = pos[i+1], z = pos[i+2];
        const inv = 1 / (M[3]*x + M[7]*y + M[11]*z + M[15]);
        p[i] = w*.5*(1 + (M[0]*x + M[4]*y + M[8]*z + M[12])*inv);
        p[i+1] = h*.5*(1 - (M[1]*x + M[5]*y + M[9]*z + M[13])*inv);
        p[i+2] = inv;
      }
      const base: THREE.Color = mat.color;
      const emission: THREE.Color | undefined = mat.emissive;
      const light = (i:number) => (-world[i]*.34 + world[i+1]*.72 + world[i+2]*.21) / Math.hypot(world[i],world[i+1],world[i+2]);
      const nx = light(0), ny = light(4), nz = light(8);
      for (let i = 0; i < indices.length; i += 3) {
        const a = 3*indices[i], b = 3*indices[i+1], c = 3*indices[i+2];
        const za = p[a+2], zb = p[b+2], zc = p[c+2];
        if (za <= 0 || zb <= 0 || zc <= 0) continue;
        const ax = p[a], ay = p[a+1], bx = p[b], by = p[b+1], cx = p[c], cy = p[c+1];
        const area = (bx-ax)*(cy-ay)-(by-ay)*(cx-ax);
        if (Math.abs(area) < .001 || (area > 0 && mat.side !== THREE.DoubleSide)) continue;
        const x0 = Math.max(0,Math.ceil(Math.min(ax,bx,cx)-.5));
        const x1 = Math.min(w-1,Math.floor(Math.max(ax,bx,cx)-.5));
        const y0 = Math.max(0,Math.ceil(Math.min(ay,by,cy)-.5));
        const y1 = Math.min(h-1,Math.floor(Math.max(ay,by,cy)-.5));
        if (x1 < x0 || y1 < y0) continue;
        const k = mat.isMeshBasicMaterial ? 1.1 : .77 + .46*(norm[a]*nx + norm[a+1]*ny + norm[a+2]*nz);
        const r = 274*k*Math.sqrt((colors ? colors[a] : base.r)+(emission?.r ?? 0));
        const g = 252*k*Math.sqrt((colors ? colors[a+1] : base.g)+(emission?.g ?? 0));
        const blue = 225*k*Math.sqrt((colors ? colors[a+2] : base.b)+(emission?.b ?? 0));
        const dx = (cy-ay)/area, dy = (ay-by)/area;
        for(let y=y0;y<=y1;y++){
          let u = (x0+.5-ax)*dx - (y+.5-ay)*(cx-ax)/area;
          let v = (x0+.5-ax)*dy + (y+.5-ay)*(bx-ax)/area;
          for(let x=x0;x<=x1;x++,u+=dx,v+=dy){
            const t = 1-u-v;
            if(u<-.00001 || v<-.00001 || t<-.00001) continue;
            const z = t*za + u*zb + v*zc;
            const pixel = y*w+x;
            if(z <= depth[pixel]) continue;
            depth[pixel] = z;
            const o = pixel*4;
            if(image && uv){
              const sample = (j:number) => (uv[indices[i]*2+j]*za*t + uv[indices[i+1]*2+j]*zb*u + uv[indices[i+2]*2+j]*zc*v)/z;
              const s = 4*(Math.round(sample(0)*(image.width-1))+Math.round((1-sample(1))*(image.height-1))*image.width);
              data[o] = image.data[s]; data[o+1] = image.data[s+1]; data[o+2] = image.data[s+2];
            } else {
              data[o] = r; data[o+1] = g; data[o+2] = blue;
            }
          }
        }
      }
    });
    const g = this.g;
    g.putImageData(this.frame,0,0);
    const at = new THREE.Vector3(.2,4,-4).project(camera);
    const x = (1+at.x)*w/2, y = (1-at.y)*h/2;
    const sun = g.createRadialGradient(x,y,0,x,y,h*.83);
    sun.addColorStop(0,'#ffe4a947'); sun.addColorStop(1,'#ffe4a900');
    g.fillStyle = sun; g.fillRect(0,0,w,h);
    g.save();
    scene.traverseVisible(node => {
      if(node instanceof THREE.Sprite) {
        at.setFromMatrixPosition(node.matrixWorld).project(camera);
        if(at.z > 1) return;
        const size = h*node.scale.x*.29;
        g.globalAlpha = node.material.opacity;
        g.drawImage(node.material.map!.image as HTMLCanvasElement,(1+at.x)*w/2-size/2,(1-at.y)*h/2-size/2,size,size);
      } else if(node instanceof THREE.Points) {
        const pos = node.geometry.attributes.position;
        g.fillStyle = '#fff3cd'; g.globalAlpha = .62;
        for(let i = 0; i < pos.count; i++){
          at.fromBufferAttribute(pos,i).applyMatrix4(node.matrixWorld).project(camera);
          if(at.z < 1) g.fillRect((1+at.x)*w/2,(1-at.y)*h/2,1.15,1.15);
        }
      }
    });
    g.restore();
  }
}
