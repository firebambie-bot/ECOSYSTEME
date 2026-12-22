/**
 * Seeded random generator (sfc32). It only uses 32-bit integer operations,
 * so it produces the same sequence on every JavaScript engine.
 */
export class Rng {
  /** Full generator state, exposed so that snapshots can save and restore it. */
  readonly state = new Uint32Array(4);

  constructor(seed: number) {
    this.state[0] = seed;
    this.state[1] = 0x9e3779b9;
    this.state[2] = 0x243f6a88;
    this.state[3] = 1;
    for (let i = 0; i < 16; i++) this.nextUint32();
  }

  nextUint32(): number {
    const s = this.state;
    const a = s[0]!, b = s[1]!, c = s[2]!, d = s[3]!;
    const t = (((a + b) | 0) + d) | 0;
    s[3] = d + 1;
    s[0] = b ^ (b >>> 9);
    s[1] = c + (c << 3);
    s[2] = ((c << 21) | (c >>> 11)) + t;
    return t >>> 0;
  }

  /** Uniform in [0, 1). */
  next(): number {
    return this.nextUint32() / 4294967296;
  }

  /** Uniform in [min, max). */
  range(min: number, max: number): number {
    return min + (max - min) * this.next();
  }

  /**
   * Bell-shaped, mean 0, standard deviation 1, bounded to about [-5.2, 5.2].
   * A sum of uniforms avoids the log and cos of the usual methods.
   */
  bell(): number {
    let sum = 0;
    for (let i = 0; i < 9; i++) sum += this.next();
    return (sum - 4.5) / SQRT_9_OVER_12;
  }
}

/** Standard deviation of the sum of nine uniforms: sqrt(9 / 12). */
const SQRT_9_OVER_12 = 0.8660254037844386;
