import { Field, STRIDE } from '../sim/protocol.ts';
import { CreatureLayer, openContext } from './renderer.ts';

export interface Sitter { id: number; genes: number[] }

/** A small canvas that shows a few creatures side by side, large and to scale. */
export class Portrait {
  private readonly canvas: HTMLCanvasElement;
  private readonly gl: WebGL2RenderingContext | null;
  private readonly layer: CreatureLayer | null;
  private count = 0;
  private key = '';

  constructor(canvas: HTMLCanvasElement) {
    this.canvas = canvas;
    this.gl = openContext(canvas, true);
    this.layer = this.gl && new CreatureLayer(this.gl);
  }

  show(sitters: Sitter[]): void {
    const key = JSON.stringify(sitters);
    if (key === this.key) return;
    this.key = key;
    this.count = sitters.length;
    const data = new Float32Array(sitters.length * STRIDE);
    sitters.forEach(({ id, genes }, i) => {
      const at = i * STRIDE;
      const x = i * SLOT_WIDTH + SLOT_WIDTH / 2 + 5;
      data.set([x, 0, x, 0, 1, 0, 1, 0, ...genes], at);
      data[at + Field.energy] = 0.8;
      data[at + Field.id] = id;
      data[at + Field.age] = 100;
      data[at + Field.pace] = genes[1]! * 0.5;
    });
    this.layer?.upload(data, this.count);
  }

  draw(time: number): void {
    const { gl, layer, canvas } = this;
    if (!gl || !layer || canvas.clientWidth === 0) return;
    const ratio = Math.min(2, devicePixelRatio);
    const width = Math.round(canvas.clientWidth * ratio), height = Math.round(canvas.clientHeight * ratio);
    if (canvas.width !== width || canvas.height !== height) {
      canvas.width = width;
      canvas.height = height;
    }
    gl.viewport(0, 0, width, height);
    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT);
    const span = Math.max(1, this.count) * SLOT_WIDTH;
    const scale = Math.min(width / span, height / SLOT_HEIGHT);
    layer.draw(this.count, { x: span / 2, y: 0, scaleX: (2 * scale) / width, scaleY: (2 * scale) / height }, 1, time);
  }
}

/** World units given to each sitter; the largest creatures just fit. */
const SLOT_WIDTH = 84;
const SLOT_HEIGHT = 50;
