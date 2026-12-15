import { SpriteFrame, Sprite, Node, Vec3 } from 'cc';

export interface AnimFrameSpec {
  sprite: string;
  cell?:number;
  ms: number;
  offsetX?: number;
  offsetY?: number;
  scaleY?: number;
  rotationDeg?: number;
  event?: string;
}

export interface AnimClipSpec {
  loop: boolean;
  /** Distance per complete gait cycle, in unscaled 320x384 source pixels. */
  stride?:number;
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

export type WalkGait = 'nimble' | 'scurry' | 'march' | 'heavy';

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
    private readonly shadowNode?: Node,
    private readonly gait: WalkGait = 'nimble',
  ) {}

  public get articulated():boolean {return !!this.clips.move?.stride;}

  public play(
    clipName: string,
    facingRight: boolean,
    dt: number,
    position?: { x: number; y: number },
  ): boolean {
    if (dt === 0 && this.currentClipName && (this.currentClipName === clipName || (this.articulated&&clipName!=='down'))) return false;
    const rigStride=this.clips.move?.stride;
    const advancing = clipName === 'move' && this.clips.move?.frames.length && position;
    let stepBob = 0;
    let waddleDeg = 0;
    let squashY = 0;
    let footPlant = false;
    if (advancing && position && this.previousPosition) {
      const dx = position.x - this.previousPosition.x;
      const dy = position.y - this.previousPosition.y;
      const distance = Math.hypot(dx, dy);
      // Legacy hero and enemy clips retain their calibrated cadence.
      const strideFactor =
        this.gait === 'scurry' ? 74 : this.gait === 'heavy' ? 124 : this.gait === 'march' ? 96 : 92;
      const strideLength = (rigStride??strideFactor) * this.baseScale;
      const prevHalf = Math.floor(this.stride * 2);
      if (distance < strideLength * 2.5) {
        const next=(this.stride + distance / Math.max(8, strideLength)) % 1;
        this.stride=next>1-1e-9?0:next;
      }
      const nextHalf = Math.floor(this.stride * 2);
      if (distance > 0.35 && nextHalf !== prevHalf) {
        footPlant = true;
      }
      // Facing hysteresis prevents left/right flicker on near-vertical road stretches
      if (Math.abs(dx) > Math.max(0.06, Math.abs(dy) * 0.28)) {
        this.travelFacing = dx > 0;
      }
      if (distance < 0.025) {
        clipName = 'idle';
      } else {
        facingRight = this.travelFacing ?? facingRight;
        const stepWave = Math.sin(this.stride * Math.PI * 2);
        const hop = Math.abs(stepWave);
        if(rigStride){
          // Foot lift and body weight transfer are baked into the pose.
          stepBob=0;
        } else if (this.gait === 'scurry') {
          stepBob = Math.pow(hop, 0.7) * 6.5 * this.baseScale;
          waddleDeg = stepWave * 4.5 + (facingRight ? -4.2 : 4.2);
          squashY = (hop - 0.35) * 0.07;
        } else if (this.gait === 'heavy') {
          stepBob = Math.pow(hop, 1.1) * 5.2 * this.baseScale;
          waddleDeg = stepWave * 6.2;
          squashY = (hop - 0.35) * 0.11;
        } else if (this.gait === 'march') {
          stepBob = Math.pow(hop, 0.9) * 5.8 * this.baseScale;
          waddleDeg = stepWave * 3.8;
          squashY = (hop - 0.35) * 0.065;
        } else {
          // Iconic Kingdom Rush bouncy goblin waddle
          stepBob = Math.pow(hop, 0.82) * 9.5 * this.baseScale;
          waddleDeg = stepWave * 7.2;
          squashY = (hop - 0.35) * 0.085;
        }
      }
    }
    if (position) this.previousPosition = { x: position.x, y: position.y };
    if (!advancing) {
      this.travelFacing = facingRight;
      if(!rigStride||clipName==='down')this.stride=0;
    }
    const clip = this.clips[clipName] ?? this.clips['idle'] ?? Object.values(this.clips)[0];
    if (!clip || clip.frames.length === 0) {
      return false;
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
    } else if(!advancing||clipName!=='move') {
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
      ? Math.min(clip.frames.length - 1, Math.floor(this.stride * clip.frames.length + 1e-8))
      : this.frameIndex;
    const frame = clip.frames[index];
    const key = frame.sprite.replace(/\.png$/, '');
    const sf = this.frameMap.get(frame.cell===undefined?key:key+'#'+frame.cell);
    if (sf && this.spriteComp.spriteFrame !== sf) {
      this.spriteComp.spriteFrame = sf;
    }

    const flipX = facingRight === this.defaultFacingRight ? 1 : -1;
    this.idleTime = (this.idleTime + dt) % 120;
    const idle = clipName === 'idle';
    const breath = idle ? Math.sin(this.idleTime * 4.4 + this.idlePhase) : 0;
    const scaleY = (idle ? 1 + breath * .024 : frame.scaleY ?? 1) * (1 + squashY);
    const scaleX = (1 - breath * .012) * (1 - squashY * 0.62);
    const size=this.baseScale*(frame.cell===undefined?1:2);
    this.spriteNode.setScale(
      new Vec3(flipX * size * scaleX, scaleY * size, 1),
    );
    if (this.shadowNode) {
      const shScale = Math.max(0.68, 1 - stepBob * 0.042);
      this.shadowNode.setScale(shScale, shScale, 1);
    }
    const hit = clipName === 'hit';
    const duration = hit ? 0.18 : 0.28;
    const t = Math.min(1, this.actionAge / duration);
    const impulse = hit || clipName === 'attack' ? (1 - t) ** 2 * (1 + 2 * t) : 0;
    const lean = impulse * (hit ? -4 : 3) * (facingRight ? 1 : -1);
    const ox = (frame.offsetX ?? 0) * flipX * this.baseScale * 1.4;
    const oy = -(frame.offsetY ?? 0) * this.baseScale * 1.4;
    this.spriteNode.setPosition(new Vec3(ox + lean * this.baseScale * 3, oy + stepBob, 0));
    this.spriteNode.angle = ((frame.rotationDeg ?? 0) + breath * 1.35) * -flipX - lean + waddleDeg;
    return footPlant;
  }
}
