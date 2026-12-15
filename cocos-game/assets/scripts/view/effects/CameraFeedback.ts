export class CameraFeedback {
  private timer = 0;
  private intensity = 0;
  private readonly maxAmplitude = 8;
  private seed = 91;

  public reset(): void {
    this.timer = 0;
    this.intensity = 0;
  }

  public addShake(intensity: number, duration: number): void {
    if (intensity <= 0 || duration <= 0) return;
    this.intensity = Math.min(this.maxAmplitude, Math.max(this.intensity, intensity));
    this.timer = Math.max(this.timer, duration);
  }

  public step(dt: number, enabled: boolean): { ox: number; oy: number } {
    if (!enabled || this.timer <= 0) {
      this.timer = 0;
      this.intensity = 0;
      return { ox: 0, oy: 0 };
    }
    this.timer = Math.max(0, this.timer - dt);
    const decay = this.timer > 0 ? Math.min(1, this.timer / 0.12) : 0;
    const amp = this.intensity * decay;
    this.seed = (Math.imul(this.seed, 1664525) + 1013904223) >>> 0;
    const rx = (this.seed / 4294967296) * 2 - 1;
    this.seed = (Math.imul(this.seed, 1664525) + 1013904223) >>> 0;
    const ry = (this.seed / 4294967296) * 2 - 1;
    if (this.timer === 0) {
      this.intensity = 0;
    }
    return { ox: rx * amp, oy: ry * amp };
  }
}
