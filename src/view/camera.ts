import { WORLD_SIZE } from '../engine/index.ts';

/** Where the microscope points. `zoom` is in CSS pixels per world unit. */
export class Camera {
  x = WORLD_SIZE / 2;
  y = WORLD_SIZE / 2;
  zoom = 1;
  width = 1;
  height = 1;

  resize(width: number, height: number): void {
    this.width = Math.max(1, width);
    this.height = Math.max(1, height);
    this.clamp();
  }

  /** The whole world, with a small margin. */
  get minZoom(): number {
    return (Math.min(this.width, this.height) / WORLD_SIZE) * 0.9;
  }

  /** A first view close enough to see the creatures' shapes. */
  reset(): void {
    this.x = this.y = WORLD_SIZE / 2;
    this.zoom = Math.max(this.width, this.height) / 1150;
    this.clamp();
  }

  toWorld(px: number, py: number): { x: number; y: number } {
    return {
      x: this.x + (px - this.width / 2) / this.zoom,
      y: this.y + (py - this.height / 2) / this.zoom,
    };
  }

  pan(dx: number, dy: number): void {
    this.x -= dx / this.zoom;
    this.y -= dy / this.zoom;
    this.clamp();
  }

  /** Zooms while keeping the point under the cursor in place. */
  zoomAt(px: number, py: number, factor: number): void {
    const anchor = this.toWorld(px, py);
    this.zoom *= factor;
    this.clamp();
    const now = this.toWorld(px, py);
    this.x += anchor.x - now.x;
    this.y += anchor.y - now.y;
    this.clamp();
  }

  centre(x: number, y: number): void {
    this.x = x;
    this.y = y;
    this.clamp();
  }

  private clamp(): void {
    this.zoom = Math.min(12, Math.max(this.minZoom, this.zoom));
    this.x = Math.min(WORLD_SIZE, Math.max(0, this.x));
    this.y = Math.min(WORLD_SIZE, Math.max(0, this.y));
  }
}
