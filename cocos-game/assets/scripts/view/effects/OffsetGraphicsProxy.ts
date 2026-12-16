import type { Color, Graphics } from 'cc';

/**
 * Zero-allocation proxy that forwards tower-local `Graphics` calls into a shared battlefield `Graphics`
 * at `(ox, oy)` scaled by `(sx, sy)`. Prevents every tower from owning 4 GPU VertexBuffer/IndexBuffer pairs.
 */
export class OffsetGraphicsProxy {
  private target!: Graphics;
  private ox = 0;
  private oy = 0;
  private sx = 1;
  private sy = 1;

  public bind(target: Graphics, ox: number, oy: number, sx = 1, sy = 1): this {
    this.target = target;
    this.ox = ox;
    this.oy = oy;
    this.sx = sx;
    this.sy = sy;
    return this;
  }

  public get fillColor(): Color {
    return this.target.fillColor;
  }
  public set fillColor(c: Color) {
    this.target.fillColor = c;
  }

  public get strokeColor(): Color {
    return this.target.strokeColor;
  }
  public set strokeColor(c: Color) {
    this.target.strokeColor = c;
  }

  public get lineWidth(): number {
    return this.target.lineWidth;
  }
  public set lineWidth(w: number) {
    this.target.lineWidth = w * Math.max(0.5, (Math.abs(this.sx) + Math.abs(this.sy)) * 0.5);
  }

  /** No-op on shared buffer (the owning batch layer clears once per frame). */
  public clear(): void {}

  public moveTo(x: number, y: number): void {
    this.target.moveTo(this.ox + x * this.sx, this.oy + y * this.sy);
  }

  public lineTo(x: number, y: number): void {
    this.target.lineTo(this.ox + x * this.sx, this.oy + y * this.sy);
  }

  public bezierCurveTo(c1x: number, c1y: number, c2x: number, c2y: number, x: number, y: number): void {
    this.target.bezierCurveTo(
      this.ox + c1x * this.sx,
      this.oy + c1y * this.sy,
      this.ox + c2x * this.sx,
      this.oy + c2y * this.sy,
      this.ox + x * this.sx,
      this.oy + y * this.sy,
    );
  }

  public quadraticCurveTo(cx: number, cy: number, x: number, y: number): void {
    this.target.quadraticCurveTo(
      this.ox + cx * this.sx,
      this.oy + cy * this.sy,
      this.ox + x * this.sx,
      this.oy + y * this.sy,
    );
  }

  public rect(x: number, y: number, w: number, h: number): void {
    this.target.rect(this.ox + x * this.sx, this.oy + y * this.sy, w * this.sx, h * this.sy);
  }

  public fillRect(x: number, y: number, w: number, h: number): void {
    this.target.fillRect(this.ox + x * this.sx, this.oy + y * this.sy, w * this.sx, h * this.sy);
  }

  public roundRect(x: number, y: number, w: number, h: number, r: number): void {
    const s = Math.max(0.5, (Math.abs(this.sx) + Math.abs(this.sy)) * 0.5);
    this.target.roundRect(this.ox + x * this.sx, this.oy + y * this.sy, w * this.sx, h * this.sy, r * s);
  }

  public circle(cx: number, cy: number, r: number): void {
    if (Math.abs(this.sx - this.sy) < 0.001) {
      this.target.circle(this.ox + cx * this.sx, this.oy + cy * this.sy, r * Math.abs(this.sx));
    } else {
      this.target.ellipse(this.ox + cx * this.sx, this.oy + cy * this.sy, r * Math.abs(this.sx), r * Math.abs(this.sy));
    }
  }

  public ellipse(cx: number, cy: number, rx: number, ry: number): void {
    this.target.ellipse(
      this.ox + cx * this.sx,
      this.oy + cy * this.sy,
      rx * Math.abs(this.sx),
      ry * Math.abs(this.sy),
    );
  }

  public arc(cx: number, cy: number, r: number, startAngle: number, endAngle: number, counterclockwise: boolean): void {
    this.target.arc(
      this.ox + cx * this.sx,
      this.oy + cy * this.sy,
      r * Math.max(0.5, (Math.abs(this.sx) + Math.abs(this.sy)) * 0.5),
      startAngle,
      endAngle,
      counterclockwise,
    );
  }

  public close(): void {
    this.target.close();
  }

  public fill(): void {
    this.target.fill();
  }

  public stroke(): void {
    this.target.stroke();
  }
}
