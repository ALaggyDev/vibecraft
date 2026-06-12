const fade3D = (value: number): number =>
  value * value * value * (value * (value * 6 - 15) + 10);

const lerp = (start: number, end: number, amount: number): number =>
  start + (end - start) * amount;

const gradient3D = (
  hash: number,
  x: number,
  y: number,
  z: number,
): number => {
  const value = hash & 15;
  const first = value < 8 ? x : y;
  const second = value < 4 ? y : value === 12 || value === 14 ? x : z;
  return (value & 1 ? -first : first) + (value & 2 ? -second : second);
};

export class SimplexNoise {
  private readonly perm = new Uint8Array(512);

  constructor(seed = 0x5eed1234) {
    const values = Uint8Array.from({ length: 256 }, (_, index) => index);
    let state = seed >>> 0;
    const random = (): number => {
      state += 0x6d2b79f5;
      let value = state;
      value = Math.imul(value ^ (value >>> 15), value | 1);
      value ^= value + Math.imul(value ^ (value >>> 7), value | 61);
      return ((value ^ (value >>> 14)) >>> 0) / 4294967296;
    };
    for (let index = 255; index > 0; index -= 1) {
      const other = Math.floor(random() * (index + 1));
      [values[index], values[other]] = [values[other], values[index]];
    }
    for (let index = 0; index < 512; index += 1) {
      this.perm[index] = values[index & 255];
    }
  }

  noise2D(x: number, y: number): number {
    const gradients: readonly (readonly [number, number])[] = [
      [1, 1],
      [-1, 1],
      [1, -1],
      [-1, -1],
      [1, 0],
      [-1, 0],
      [1, 0],
      [-1, 0],
      [0, 1],
      [0, -1],
      [0, 1],
      [0, -1],
    ];
    const skew = (x + y) * 0.3660254037844386;
    const i = Math.floor(x + skew);
    const j = Math.floor(y + skew);
    const unskew = (i + j) * 0.21132486540518713;
    const x0 = x - (i - unskew);
    const y0 = y - (j - unskew);
    const [i1, j1] = x0 > y0 ? [1, 0] : [0, 1];
    const x1 = x0 - i1 + 0.21132486540518713;
    const y1 = y0 - j1 + 0.21132486540518713;
    const x2 = x0 - 1 + 0.42264973081037427;
    const y2 = y0 - 1 + 0.42264973081037427;
    const ii = i & 255;
    const jj = j & 255;
    const gi0 = this.perm[ii + this.perm[jj]] % 12;
    const gi1 = this.perm[ii + i1 + this.perm[jj + j1]] % 12;
    const gi2 = this.perm[ii + 1 + this.perm[jj + 1]] % 12;

    const contribution = (px: number, py: number, gradient: readonly [number, number]): number => {
      const falloff = 0.5 - px * px - py * py;
      if (falloff <= 0) return 0;
      return falloff ** 4 * (gradient[0] * px + gradient[1] * py);
    };
    return (
      70 *
      (contribution(x0, y0, gradients[gi0]) +
        contribution(x1, y1, gradients[gi1]) +
        contribution(x2, y2, gradients[gi2]))
    );
  }

  noise3D(x: number, y: number, z: number): number {
    const floorX = Math.floor(x);
    const floorY = Math.floor(y);
    const floorZ = Math.floor(z);
    const localX = x - floorX;
    const localY = y - floorY;
    const localZ = z - floorZ;
    const ix = floorX & 255;
    const iy = floorY & 255;
    const iz = floorZ & 255;
    const a = this.perm[ix] + iy;
    const aa = this.perm[a] + iz;
    const ab = this.perm[a + 1] + iz;
    const b = this.perm[ix + 1] + iy;
    const ba = this.perm[b] + iz;
    const bb = this.perm[b + 1] + iz;
    const u = fade3D(localX);
    const v = fade3D(localY);
    const w = fade3D(localZ);
    const x00 = lerp(
      gradient3D(this.perm[aa], localX, localY, localZ),
      gradient3D(this.perm[ba], localX - 1, localY, localZ),
      u,
    );
    const x10 = lerp(
      gradient3D(this.perm[ab], localX, localY - 1, localZ),
      gradient3D(this.perm[bb], localX - 1, localY - 1, localZ),
      u,
    );
    const x01 = lerp(
      gradient3D(this.perm[aa + 1], localX, localY, localZ - 1),
      gradient3D(this.perm[ba + 1], localX - 1, localY, localZ - 1),
      u,
    );
    const x11 = lerp(
      gradient3D(this.perm[ab + 1], localX, localY - 1, localZ - 1),
      gradient3D(this.perm[bb + 1], localX - 1, localY - 1, localZ - 1),
      u,
    );
    return lerp(lerp(x00, x10, v), lerp(x01, x11, v), w);
  }
}

export const hash3D = (x: number, y: number, z: number, seed: number): number => {
  let value = Math.imul(x, 0x1f123bb5) ^ Math.imul(y, 0x5f356495);
  value ^= Math.imul(z, 0x6c8e9cf5) ^ seed;
  value = Math.imul(value ^ (value >>> 15), 0x2c1b3c6d);
  value = Math.imul(value ^ (value >>> 12), 0x297a2d39);
  return ((value ^ (value >>> 15)) >>> 0) / 4294967295;
};
