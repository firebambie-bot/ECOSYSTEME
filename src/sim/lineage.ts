import { GENE_COUNT } from '../engine/genes.ts';
import type { World } from '../engine/index.ts';

/** One creature, living or dead, as remembered by its descendants. */
export interface Ancestor {
  id: number;
  parent: number;
  generation: number;
  genes: number[];
}

const WIDTH = 2 + GENE_COUNT;

/**
 * Remembers the parent and genes of every creature ever born. Ids are handed
 * out in sequence, so an id is also a position in one flat array.
 */
export class Lineage {
  private data = new Float32Array(WIDTH * 4096);
  private lastId = 0;

  /** Records creatures born since the last call. Call it after every tick. */
  record(world: World): void {
    // Newcomers are always at the end, in order of id.
    let i = world.count;
    while (i > 0 && world.id[i - 1]! > this.lastId) i--;
    for (; i < world.count; i++) {
      const id = world.id[i]!;
      this.put(id, world.parent[i]!, world.generation[i]!,
        world.genes.subarray(i * GENE_COUNT, (i + 1) * GENE_COUNT));
    }
  }

  private put(id: number, parent: number, generation: number, genes: ArrayLike<number>): void {
    if ((id + 1) * WIDTH > this.data.length) {
      const grown = new Float32Array(Math.max(this.data.length * 2, (id + 1) * WIDTH));
      grown.set(this.data);
      this.data = grown;
    }
    this.data[id * WIDTH] = parent;
    this.data[id * WIDTH + 1] = generation;
    this.data.set(genes, id * WIDTH + 2);
    this.lastId = Math.max(this.lastId, id);
  }

  get(id: number): Ancestor | null {
    const at = id * WIDTH;
    // Size, the first gene, is never zero for a recorded creature.
    if (id <= 0 || at >= this.data.length || this.data[at + 2] === 0) return null;
    return {
      id,
      parent: this.data[at]!,
      generation: this.data[at + 1]!,
      genes: Array.from(this.data.subarray(at + 2, at + WIDTH)),
    };
  }

  /** From the parent back to the founder. */
  ancestors(id: number): Ancestor[] {
    const line: Ancestor[] = [];
    let next = this.get(id)?.parent ?? 0;
    for (let a = this.get(next); a; a = this.get(next)) {
      line.push(a);
      next = a.parent;
    }
    return line;
  }

  /** Every ancestor of the living, which is all a saved world needs. */
  export(world: World): Ancestor[] {
    const seen = new Set<number>();
    for (let i = 0; i < world.count; i++) {
      for (let id = world.id[i]!; id > 0 && !seen.has(id); id = this.get(id)?.parent ?? 0) seen.add(id);
    }
    return [...seen].sort((a, b) => a - b).map((id) => this.get(id)).filter((a) => a !== null);
  }

  import(ancestors: readonly Ancestor[]): void {
    for (const a of ancestors) this.put(a.id, a.parent, a.generation, a.genes);
  }
}
