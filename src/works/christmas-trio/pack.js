// 인물 파일의 숫자 묶음. 성분마다 앞 값과의 차이를 적고 바이트 자리별로 모아 두면 gzip이 잘 줄인다.
const zig = (v) => (v << 1) ^ (v >> 31), zag = (v) => (v >>> 1) ^ -(v & 1);

/** 차이도 같은 바이트 수에 담기게 한 바퀴 돌린다. 읽는 쪽 배열이 같은 크기라 저절로 되돌아온다 */
const wrap = (d, bytes) => { const m = 2 ** (8 * bytes); return ((((d + m / 2) % m) + m) % m) - m / 2; };

export class Writer {
  constructor() { this.parts = []; }
  /** values를 stride 성분으로 보고 성분별 차이를 bytes 바이트씩 적는다 */
  put(values, stride, bytes) {
    const n = values.length / stride, out = new Uint8Array(values.length * bytes);
    let o = 0;
    for (let c = 0; c < stride; c++) {
      let last = 0;
      for (let i = 0; i < n; i++) { const v = values[i * stride + c], d = zig(wrap(v - last, bytes)); last = v; for (let b = 0; b < bytes; b++) out[o + b * n + i] = (d >>> (8 * b)) & 255; }
      o += n * bytes;
    }
    this.parts.push(out);
  }
  done() { const all = new Uint8Array(this.parts.reduce((s, p) => s + p.length, 0)); let o = 0; for (const p of this.parts) { all.set(p, o); o += p.length; } return all; }
}
export class Reader {
  constructor(bytes) { this.b = bytes; this.o = 0; }
  take(length, stride, bytes, into) {
    const n = length / stride;
    for (let c = 0; c < stride; c++) {
      let last = 0;
      for (let i = 0; i < n; i++) { let d = 0; for (let b = 0; b < bytes; b++) d |= this.b[this.o + b * n + i] << (8 * b); last += zag(d); into[i * stride + c] = last; }
      this.o += n * bytes;
    }
    return into;
  }
}
