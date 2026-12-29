// Each block holds a left singular vector u and the row uᵀA.
// Changing the cutoff only adds or subtracts the intervening outer products.
const ROWS = 128;
const COLS = 240;
const PIXELS = ROWS * COLS;
const HEADER = ROWS + 1;
const STRIDE = ROWS + COLS;
const colors: number[][] = [[4,13,34],[29,47,94],[94,83,150],[208,100,128],[251,151,95],[255,212,135],[255,248,199]];

export class Landscape {
  private factors: Float64Array;
  private level: number = 0;
  private image: Float64Array = new Float64Array(PIXELS);
  private colors: Uint8Array = new Uint8Array(256*4);
  private pixels: Uint8Array = new Uint8Array(PIXELS*4);
  constructor(bytes: Uint8Array) {
    if (bytes.byteLength !== 8*(HEADER+ROWS*STRIDE)) { throw new Error('图像分解数据长度不正确。'); }
    this.factors = new Float64Array(bytes.slice().buffer);
    let last = 101;
    for (let k=0;k<=ROWS;k++) {
      const e = this.factors[k];
      if (!Number.isFinite(e) || e < 0 || e > last) { throw new Error('图像误差表已损坏。'); }
      last = e;
    }
    for (let i=0;i<256;i++) {
      const t = i*(colors.length-1)/255, j = Math.min(colors.length-2,Math.floor(t));
      for (let c=0;c<3;c++) { this.colors[i*4+c] = Math.round(colors[j][c]+(colors[j+1][c]-colors[j][c])*(t-j)); }
      this.colors[i*4+3] = 255;
    }
  }
  error(level: number): number {
    if (!Number.isInteger(level) || level < 1 || level > ROWS) { throw new Error('图像可保留 1 到 128 层。'); }
    return this.factors[level];
  }
  reconstruct(count: number): Float64Array {
    this.error(count);
    if (count < this.level/2) { this.image.fill(0); this.level = 0; }
    const data = this.factors, dest = this.image;
    while (this.level !== count) {
      const direction = count > this.level ? 1 : -1;
      const offset = HEADER + (direction > 0 ? this.level : this.level-1) * STRIDE;
      const row = offset + ROWS;
      for (let y=0;y<ROWS;y++) {
        const u = direction * data[offset+y], start = y*COLS;
        for (let x=0;x<COLS;x++) { dest[start+x] += u * data[row+x]; }
      }
      this.level += direction;
    }
    return dest;
  }
  rgba(count: number): ArrayBuffer {
    const src = this.reconstruct(count);
    for (let i=0;i<PIXELS;i++) {
      const k = Math.max(0,Math.min(255,Math.round(src[i]*255)))*4;
      this.pixels[i*4] = this.colors[k];
      this.pixels[i*4+1] = this.colors[k+1];
      this.pixels[i*4+2] = this.colors[k+2];
      this.pixels[i*4+3] = 255;
    }
    return this.pixels.buffer as ArrayBuffer;
  }
}
