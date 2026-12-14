import { SpriteFrame, Sprite, Node, Vec3 } from 'cc';

export interface AnimFrameSpec {
  sprite: string;
  ms: number;
  offsetX?: number;
  offsetY?: number;
  scaleY?: number;
  rotationDeg?: number;
  event?: string;
}

export interface AnimClipSpec {
  loop: boolean;
  holdLastFrame?: boolean;
  frames: AnimFrameSpec[];
}

export interface UnitAnimSet {
  id: string;
  name: string;
  clips: Record<string, AnimClipSpec>;
}

export interface AnimManifest {
  version: number;
  frame: {
    width: number;
    height: number;
    pivotX: number;
    pivotY: number;
    facing: 'left' | 'right';
  };
  heroes?: UnitAnimSet[];
  enemies?: UnitAnimSet[];
}

export class SpriteAnimDriver {
  private currentClipName = '';
  private frameIndex = 0;
  private frameElapsedMs = 0;
  private stride = 0;
  private actionAge = 0;
  private idleTime = 0;
  private previousPosition: { x: number; y: number } | null = null;
  private travelFacing: boolean | null = null;

  constructor(
    private readonly spriteNode: Node,
    private readonly spriteComp: Sprite,
    private readonly clips: Record<string, AnimClipSpec>,
    private readonly frameMap: Map<string, SpriteFrame>,
    private readonly defaultFacingRight: boolean,
    private readonly baseScale: number,
    private readonly idlePhase: number,
  ) {}

  public play(
    clipName: string,
    facingRight: boolean,
    dt: number,
    position?: { x: number; y: number },
  ): void {
    if (dt === 0 && this.currentClipName === clipName) return;
    const advancing = clipName === 'move' && this.clips.move?.frames.length && position;
    let stepBob = 0;
    if (advancing && position && this.previousPosition) {
      const dx = position.x - this.previousPosition.x;
      const dy = position.y - this.previousPosition.y;
      const distance = Math.hypot(dx, dy);
      const strideLength = 92 * this.baseScale;
      if (distance < strideLength * 2) {
        this.stride = (this.stride + distance / strideLength) % 1;
      }
      if (Math.abs(dx) > Math.max(0.015, Math.abs(dy) * 0.18)) {
        this.travelFacing = dx > 0;
      }
      if (distance < 0.025) {
        clipName = 'idle';
      } else {
        facingRight = this.travelFacing ?? facingRight;
        stepBob = Math.sin(this.stride * Math.PI * 2) ** 2 * 5 * this.baseScale;
      }
    }
    if (position) this.previousPosition = { x: position.x, y: position.y };
    if (!advancing) {
      this.travelFacing = facingRight;
      this.stride = 0;
    }
    const clip = this.clips[clipName] ?? this.clips['idle'] ?? Object.values(this.clips)[0];
    if (!clip || clip.frames.length === 0) {
      return;
    }

    if (this.currentClipName !== clipName) {
      this.currentClipName = clipName;
      // Damage resolves on the first combat tick. Show contact on that tick too.
      const impact = clipName === 'attack'
        ? clip.frames.findIndex(f => f.event === 'impact' || f.event === 'cast')
        : 0;
      this.frameIndex = Math.max(0, impact);
      this.actionAge = 0;
      this.frameElapsedMs = 0;
    } else {
      this.actionAge += dt;
      this.frameElapsedMs += dt * 1000;
      while (this.frameElapsedMs >= Math.max(16, clip.frames[this.frameIndex].ms)) {
        const curMs = Math.max(16, clip.frames[this.frameIndex].ms);
        this.frameElapsedMs -= curMs;
        if (this.frameIndex + 1 < clip.frames.length) {
          this.frameIndex += 1;
        } else if (clip.loop) {
          this.frameIndex = 0;
        } else {
          this.frameElapsedMs = 0;
          break;
        }
      }
    }

    const distanceDriven = clipName === 'move' && advancing;
    const index = distanceDriven
      ? Math.min(clip.frames.length - 1, Math.floor(this.stride * clip.frames.length))
      : this.frameIndex;
    const frame = clip.frames[index];
    const key = frame.sprite.replace(/\.png$/, '');
    const sf = this.frameMap.get(key);
    if (sf && this.spriteComp.spriteFrame !== sf) {
      this.spriteComp.spriteFrame = sf;
    }

    const flipX = facingRight === this.defaultFacingRight ? 1 : -1;
    this.idleTime = (this.idleTime + dt) % 120;
    const idle = clipName === 'idle';
    const breath = idle ? Math.sin(this.idleTime * 4.4 + this.idlePhase) : 0;
    const scaleY = idle ? 1 + breath * .024 : frame.scaleY ?? 1;
    this.spriteNode.setScale(
      new Vec3(flipX * this.baseScale * (1 - breath * .012), scaleY * this.baseScale, 1),
    );
    const hit = clipName === 'hit';
    const duration = hit ? 0.18 : 0.28;
    const t = Math.min(1, this.actionAge / duration);
    const impulse = hit || clipName === 'attack' ? (1 - t) ** 2 * (1 + 2 * t) : 0;
    const lean = impulse * (hit ? -4 : 3) * (facingRight ? 1 : -1);
    const ox = (frame.offsetX ?? 0) * flipX * this.baseScale * 1.4;
    const oy = -(frame.offsetY ?? 0) * this.baseScale * 1.4;
    this.spriteNode.setPosition(new Vec3(ox + lean * this.baseScale * 3, oy + stepBob, 0));
    this.spriteNode.angle = ((frame.rotationDeg ?? 0) + breath * 1.35) * -flipX - lean;
  }
}
