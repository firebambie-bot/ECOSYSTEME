import { GENE_COUNT, MAX_CREATURES, PLANT_GRID, RULES_VERSION } from '../engine/index.ts';
import type { Snapshot } from '../engine/index.ts';
import type { SavedWorld } from '../sim/protocol.ts';
import { LinkError, fromBase64Url, toBase64Url } from './link.ts';

export const FILE_FORMAT = 1;
const APP = 'ecosysteme';

type Packed = { f64: string };

function pack(data: Float64Array): Packed {
  return { f64: toBase64Url(new Uint8Array(data.buffer, data.byteOffset, data.byteLength)) };
}

function unpack(packed: Packed, length: number): Float64Array {
  const bytes = fromBase64Url(packed.f64);
  if (bytes.byteLength !== length * 8) throw new LinkError('damaged');
  const data = new Float64Array(bytes.buffer);
  if (!data.every(Number.isFinite)) throw new LinkError('damaged');
  return data;
}

async function through(data: BodyInit, stream: GenericTransformStream): Promise<Response> {
  return new Response(new Response(data).body!.pipeThrough(stream as ReadableWritablePair<Uint8Array<ArrayBuffer>, Uint8Array<ArrayBuffer>>));
}

/** The whole state of a world as compressed JSON. */
export async function encodeFile({ snapshot, ancestors, samples }: SavedWorld): Promise<Blob> {
  const columns = Object.fromEntries(Object.entries(snapshot.columns).map(([k, v]) => [k, pack(v)]));
  const body = JSON.stringify({
    app: APP,
    format: FILE_FORMAT,
    rules: snapshot.rules,
    snapshot: { ...snapshot, rng: Array.from(snapshot.rng), plants: pack(snapshot.plants), columns },
    ancestors,
    samples,
  });
  return (await through(body, new CompressionStream('gzip'))).blob();
}

export async function decodeFile(file: Blob): Promise<SavedWorld> {
  let data;
  try {
    data = await (await through(file, new DecompressionStream('gzip'))).json();
  } catch {
    throw new LinkError('damaged');
  }
  if (data?.app !== APP) throw new LinkError('damaged');
  if (data.format !== FILE_FORMAT) throw new LinkError('format');
  if (data.rules !== RULES_VERSION) throw new LinkError('rules');
  try {
    const raw = data.snapshot;
    const count: number = raw.count;
    if (!Number.isInteger(count) || count < 0 || count > MAX_CREATURES) throw new LinkError('damaged');
    const columns = Object.fromEntries(Object.entries(raw.columns as Record<string, Packed>)
      .map(([k, v]) => [k, unpack(v, k === 'genes' ? count * GENE_COUNT : count)]));
    const snapshot: Snapshot = {
      ...raw,
      rng: Uint32Array.from(raw.rng),
      plants: unpack(raw.plants, PLANT_GRID * PLANT_GRID),
      columns,
    };
    return { snapshot, ancestors: data.ancestors, samples: data.samples };
  } catch {
    throw new LinkError('damaged');
  }
}
