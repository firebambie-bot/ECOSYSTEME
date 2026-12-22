import { STRIDE } from '../sim/protocol.ts';
import type { Frame } from '../sim/protocol.ts';
import type { Camera } from './camera.ts';
import {
  CREATURE_FRAGMENT, CREATURE_VERTEX, GROUND_FRAGMENT, GROUND_VERTEX, PLANT_TEXTURE_SIZE,
  RING_FRAGMENT, RING_VERTEX,
} from './shaders.ts';

type Uniforms = (name: string) => WebGLUniformLocation | null;
interface Program { program: WebGLProgram; at: Uniforms }

function compile(gl: WebGL2RenderingContext, vertex: string, fragment: string): Program {
  const program = gl.createProgram();
  for (const [kind, source] of [[gl.VERTEX_SHADER, vertex], [gl.FRAGMENT_SHADER, fragment]] as const) {
    const shader = gl.createShader(kind)!;
    gl.shaderSource(shader, source);
    gl.compileShader(shader);
    if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS) && !gl.isContextLost()) {
      throw new Error(gl.getShaderInfoLog(shader) ?? 'Shader error');
    }
    gl.attachShader(program, shader);
  }
  gl.linkProgram(program);
  const cache = new Map<string, WebGLUniformLocation | null>();
  return {
    program,
    at: (name) => {
      if (!cache.has(name)) cache.set(name, gl.getUniformLocation(program, name));
      return cache.get(name)!;
    },
  };
}

export function openContext(canvas: HTMLCanvasElement, alpha: boolean): WebGL2RenderingContext | null {
  return canvas.getContext('webgl2', { alpha, antialias: false, powerPreference: 'high-performance' });
}

export interface View { x: number; y: number; scaleX: number; scaleY: number }

/** Draws any list of creatures in one call, for the world and for portraits. */
export class CreatureLayer {
  private readonly gl: WebGL2RenderingContext;
  private readonly program: Program;
  private readonly buffer: WebGLBuffer;
  private readonly array: WebGLVertexArrayObject;

  constructor(gl: WebGL2RenderingContext) {
    this.gl = gl;
    this.program = compile(gl, CREATURE_VERTEX, CREATURE_FRAGMENT);
    this.buffer = gl.createBuffer();
    this.array = gl.createVertexArray();
    gl.bindVertexArray(this.array);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.buffer);
    for (let k = 0; k < STRIDE / 4; k++) {
      gl.enableVertexAttribArray(k);
      gl.vertexAttribPointer(k, 4, gl.FLOAT, false, STRIDE * 4, k * 16);
      gl.vertexAttribDivisor(k, 1);
    }
    gl.bindVertexArray(null);
  }

  upload(creatures: Float32Array, count: number): void {
    const { gl } = this;
    gl.bindBuffer(gl.ARRAY_BUFFER, this.buffer);
    gl.bufferData(gl.ARRAY_BUFFER, creatures, gl.DYNAMIC_DRAW, 0, count * STRIDE);
  }

  draw(count: number, view: View, blend: number, time: number): void {
    const { gl, program: { program, at } } = this;
    gl.useProgram(program);
    gl.uniform2f(at('uCenter'), view.x, view.y);
    gl.uniform2f(at('uScale'), view.scaleX, view.scaleY);
    gl.uniform1f(at('uBlend'), blend);
    gl.uniform1f(at('uTime'), time);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    gl.bindVertexArray(this.array);
    gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, count);
    gl.bindVertexArray(null);
  }
}

export interface Ring { x: number; y: number; radius: number; filled: boolean }

export class Renderer {
  private readonly canvas: HTMLCanvasElement;
  private readonly gl: WebGL2RenderingContext;
  private ground!: Program;
  private ring!: Program;
  private creatures!: CreatureLayer;
  private uploaded: Frame | null = null;
  private drought = 0;
  /** Most device pixels per CSS pixel. Lowered on machines that cannot keep up. */
  sharpness = 2;

  constructor(canvas: HTMLCanvasElement) {
    const gl = openContext(canvas, false);
    if (!gl) throw new Error('WebGL2 is not available');
    this.canvas = canvas;
    this.gl = gl;
    this.prepare();
    canvas.addEventListener('webglcontextlost', (event) => event.preventDefault());
    canvas.addEventListener('webglcontextrestored', () => this.prepare());
  }

  private prepare(): void {
    const { gl } = this;
    this.ground = compile(gl, GROUND_VERTEX, GROUND_FRAGMENT);
    this.ring = compile(gl, RING_VERTEX, RING_FRAGMENT);
    this.creatures = new CreatureLayer(gl);
    this.uploaded = null;
    gl.bindTexture(gl.TEXTURE_2D, gl.createTexture());
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
    for (const [name, value] of [
      [gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR],
      [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE],
    ] as const) gl.texParameteri(gl.TEXTURE_2D, name, value);
  }

  draw(frame: Frame, camera: Camera, blend: number, time: number, rings: Ring[]): void {
    const { gl, canvas } = this;
    if (gl.isContextLost()) return;
    const ratio = Math.min(this.sharpness, devicePixelRatio);
    const width = Math.round(camera.width * ratio), height = Math.round(camera.height * ratio);
    if (canvas.width !== width || canvas.height !== height) {
      canvas.width = width;
      canvas.height = height;
    }
    gl.viewport(0, 0, width, height);

    if (this.uploaded !== frame) {
      this.creatures.upload(frame.creatures, frame.count);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.R8, PLANT_TEXTURE_SIZE, PLANT_TEXTURE_SIZE, 0,
        gl.RED, gl.UNSIGNED_BYTE, frame.plants);
      this.uploaded = frame;
    }
    this.drought += ((frame.drought ? 1 : 0) - this.drought) * 0.03;

    const view: View = {
      x: camera.x, y: camera.y,
      scaleX: (2 * camera.zoom) / camera.width, scaleY: (2 * camera.zoom) / camera.height,
    };
    gl.disable(gl.BLEND);
    gl.useProgram(this.ground.program);
    gl.uniform2f(this.ground.at('uCenter'), view.x, view.y);
    gl.uniform2f(this.ground.at('uScale'), view.scaleX, view.scaleY);
    gl.uniform1f(this.ground.at('uDrought'), this.drought);
    gl.uniform1f(this.ground.at('uTime'), time);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);

    this.creatures.draw(frame.count, view, blend, time);

    const pixel = 1 / camera.zoom;
    for (const ring of rings) {
      const { program, at } = this.ring;
      gl.useProgram(program);
      gl.uniform2f(at('uCenter'), view.x, view.y);
      gl.uniform2f(at('uScale'), view.scaleX, view.scaleY);
      gl.uniform3f(at('uRing'), ring.x, ring.y, ring.radius);
      gl.uniform1f(at('uMargin'), 3 * pixel);
      gl.uniform1f(at('uPixel'), pixel);
      gl.uniform1f(at('uFill'), ring.filled ? 0.12 : 0);
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    }
  }
}
