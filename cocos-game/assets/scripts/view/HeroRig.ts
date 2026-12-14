import { Color, Node, Sprite, SpriteFrame, UITransform } from 'cc';
import { HeroId } from '../config/GameTypes';
import { createUINode } from './UiNodeUtils';

export const HERO_RIG_PARTS = [
  'head',
  'torso',
  'thigh',
  'shin',
  'boot',
  'weapon',
  'skirt',
  'hair-tip',
  'cloth-tab',
] as const;

export type HeroRigPart = (typeof HERO_RIG_PARTS)[number];

type Spring = { angle: number; speed: number };
type Point = { x: number; y: number };
type Leg = { thigh: Node; shin: Node; boot: Node };

interface PartPlacement {
  w: number;
  h: number;
  x: number;
  y: number;
  ax?: number;
  ay?: number;
}

export interface HeroRigProfile {
  stance: number;
  cycleDistance: number;
  upperLeg: number;
  lowerLeg: number;
  farTint: [number, number, number];
  skirtBehindTorso?: boolean;
  fileMap?: Partial<Record<HeroRigPart, string>>;
  head: PartPlacement;
  torso: PartPlacement;
  weapon: PartPlacement;
  skirt: PartPlacement;
  hairTip: PartPlacement;
  clothTab: PartPlacement;
  thigh: { w: number; h: number };
  shin: { w: number; h: number };
  boot: PartPlacement;
}

const DEFAULT_PROFILE: HeroRigProfile = {
  stance: 0.56,
  cycleDistance: 98,
  upperLeg: 62,
  lowerLeg: 66,
  farTint: [182, 189, 214],
  head: { w: 126, h: 128, x: 5, y: 220 },
  torso: { w: 112, h: 98, x: 0, y: 135 },
  weapon: { w: 135, h: 82, x: 41, y: 148 },
  skirt: { w: 101, h: 46, x: 3, y: 127, ax: 0.5, ay: 0.92 },
  hairTip: { w: 42, h: 38, x: -33, y: 197, ax: 0.85, ay: 0.77 },
  clothTab: { w: 37, h: 26, x: -33, y: 167, ax: 0.85, ay: 0.76 },
  thigh: { w: 47, h: 75 },
  shin: { w: 38, h: 76 },
  boot: { w: 54, h: 31, x: 0, y: -11, ax: 0.32, ay: 0.12 },
};

export const HERO_RIG_PROFILES: Record<HeroId, HeroRigProfile> = {
  deepseek: {
    ...DEFAULT_PROFILE,
    fileMap: { weapon: 'crossbow' },
  },
  claude: {
    ...DEFAULT_PROFILE,
    skirtBehindTorso: true,
    farTint: [198, 182, 182],
    head: { w: 136, h: 129, x: 4, y: 230 },
    torso: { w: 112, h: 100, x: 0, y: 140 },
    weapon: { w: 94, h: 82, x: 46, y: 124 },
    skirt: { w: 104, h: 70, x: 2, y: 120, ax: 0.5, ay: 0.9 },
    hairTip: { w: 56, h: 74, x: -34, y: 202, ax: 0.8, ay: 0.86 },
    clothTab: { w: 54, h: 58, x: -36, y: 152, ax: 0.86, ay: 0.84 },
    thigh: { w: 38, h: 76 },
    shin: { w: 35, h: 75 },
    boot: { w: 52, h: 50, x: 0, y: -14, ax: 0.35, ay: 0.16 },
  },
  chatgpt: {
    ...DEFAULT_PROFILE,
    skirtBehindTorso: true,
    farTint: [184, 202, 198],
    head: { w: 128, h: 139, x: 4, y: 234 },
    torso: { w: 96, h: 112, x: 0, y: 144 },
    weapon: { w: 104, h: 96, x: 48, y: 132 },
    skirt: { w: 106, h: 86, x: 2, y: 126, ax: 0.5, ay: 0.9 },
    hairTip: { w: 60, h: 78, x: -32, y: 204, ax: 0.8, ay: 0.86 },
    clothTab: { w: 68, h: 70, x: -36, y: 130, ax: 0.88, ay: 0.82 },
    thigh: { w: 36, h: 77 },
    shin: { w: 33, h: 78 },
    boot: { w: 50, h: 53, x: 0, y: -14, ax: 0.35, ay: 0.16 },
  },
  gemini: {
    ...DEFAULT_PROFILE,
    skirtBehindTorso: true,
    farTint: [192, 184, 214],
    head: { w: 142, h: 118, x: 4, y: 228 },
    torso: { w: 108, h: 105, x: 0, y: 142 },
    weapon: { w: 98, h: 84, x: 48, y: 126 },
    skirt: { w: 104, h: 68, x: 2, y: 118, ax: 0.5, ay: 0.9 },
    hairTip: { w: 58, h: 78, x: -34, y: 202, ax: 0.8, ay: 0.86 },
    clothTab: { w: 56, h: 60, x: -38, y: 148, ax: 0.86, ay: 0.84 },
    thigh: { w: 38, h: 76 },
    shin: { w: 35, h: 76 },
    boot: { w: 52, h: 50, x: 0, y: -14, ax: 0.35, ay: 0.16 },
  },
  doubao: {
    ...DEFAULT_PROFILE,
    skirtBehindTorso: true,
    farTint: [204, 192, 198],
    head: { w: 134, h: 138, x: 4, y: 230 },
    torso: { w: 122, h: 97, x: 0, y: 142 },
    weapon: { w: 82, h: 96, x: 44, y: 128 },
    skirt: { w: 106, h: 72, x: 2, y: 122, ax: 0.5, ay: 0.9 },
    hairTip: { w: 54, h: 74, x: -32, y: 202, ax: 0.8, ay: 0.86 },
    clothTab: { w: 60, h: 56, x: -32, y: 162, ax: 0.86, ay: 0.84 },
    thigh: { w: 38, h: 76 },
    shin: { w: 41, h: 74 },
    boot: { w: 48, h: 59, x: 0, y: -14, ax: 0.35, ay: 0.16 },
  },
};

export function getHeroRigPartFileName(
  heroId: HeroId,
  part: HeroRigPart,
): string {
  return HERO_RIG_PROFILES[heroId].fileMap?.[part] ?? part;
}

/**
 * Articulated 2D IK + spring-physics character rig supporting all 5 heroes.
 * Uses travel-tied stride phase, 2-bone analytical leg IK, spring follow-through
 * for skirt/hair-tip/cloth-tab, idle breathing, and attack recoil.
 */
export class HeroRig {
  public readonly root: Node;
  private readonly upper = createUINode('UpperBody');
  private readonly head: Node;
  private readonly weapon: Node;
  private readonly skirt: Node;
  private readonly hairTip: Node;
  private readonly clothTab: Node;
  private readonly torso: Node;
  private readonly profile: HeroRigProfile;

  private readonly skirtMotion: Spring = { angle: 0, speed: 0 };
  private readonly hairMotion: Spring = { angle: 0, speed: 0 };
  private readonly clothMotion: Spring = { angle: 0, speed: 0 };

  private lastPace = 0;
  private attackTime = 0;
  private attacking = false;
  private readonly far: Leg;
  private readonly near: Leg;
  private last: Point | null = null;
  private phase = 0;
  private idleTime = 0;
  private blend = 0;
  private facing = true;
  private axis: Point = { x: 1, y: 0 };

  constructor(
    host: Node,
    heroId: HeroId,
    private readonly frames: Map<HeroRigPart, SpriteFrame>,
    private readonly scale: number,
  ) {
    this.profile = HERO_RIG_PROFILES[heroId];
    this.root = createUINode(`HeroRig_${heroId}`);
    host.addChild(this.root);

    const [r, g, b] = this.profile.farTint;
    this.far = this.makeLeg('Far', new Color(r, g, b, 255));
    this.near = this.makeLeg('Near', Color.WHITE);

    this.root.addChild(this.upper);
    const p = this.profile;

    this.clothTab = this.makePart(
      this.upper,
      'cloth-tab',
      p.clothTab.w,
      p.clothTab.h,
      p.clothTab.x,
      p.clothTab.y,
    );
    this.clothTab
      .getComponent(UITransform)!
      .setAnchorPoint(p.clothTab.ax ?? 0.85, p.clothTab.ay ?? 0.76);

    if (p.skirtBehindTorso) {
      this.skirt = this.makePart(
        this.upper,
        'skirt',
        p.skirt.w,
        p.skirt.h,
        p.skirt.x,
        p.skirt.y,
      );
      this.torso = this.makePart(
        this.upper,
        'torso',
        p.torso.w,
        p.torso.h,
        p.torso.x,
        p.torso.y,
      );
    } else {
      this.torso = this.makePart(
        this.upper,
        'torso',
        p.torso.w,
        p.torso.h,
        p.torso.x,
        p.torso.y,
      );
      this.skirt = this.makePart(
        this.upper,
        'skirt',
        p.skirt.w,
        p.skirt.h,
        p.skirt.x,
        p.skirt.y,
      );
    }
    this.skirt
      .getComponent(UITransform)!
      .setAnchorPoint(p.skirt.ax ?? 0.5, p.skirt.ay ?? 0.92);

    this.hairTip = this.makePart(
      this.upper,
      'hair-tip',
      p.hairTip.w,
      p.hairTip.h,
      p.hairTip.x,
      p.hairTip.y,
    );
    this.hairTip
      .getComponent(UITransform)!
      .setAnchorPoint(p.hairTip.ax ?? 0.85, p.hairTip.ay ?? 0.77);

    this.head = this.makePart(
      this.upper,
      'head',
      p.head.w,
      p.head.h,
      p.head.x,
      p.head.y,
    );

    this.weapon = this.makePart(
      this.upper,
      'weapon',
      p.weapon.w,
      p.weapon.h,
      p.weapon.x,
      p.weapon.y,
    );
  }

  public animate(
    visible: boolean,
    moving: boolean,
    facing: boolean,
    dt: number,
    point: Point,
    attack = false,
    castRemaining = 0,
  ): void {
    if (dt === 0 && visible && this.root.active && this.last) return;
    this.root.active = visible;
    const previous = this.last;
    const previousFacing = this.facing;
    this.last = { ...point };
    const dx = previous ? point.x - previous.x : 0;
    const dy = previous ? point.y - previous.y : 0;
    const distance = Math.hypot(dx, dy);
    const localDistance = distance / this.scale;
    const cycleDist = this.profile.cycleDistance;
    const walking =
      visible &&
      moving &&
      localDistance > 0.08 &&
      localDistance < cycleDist * 0.7;
    const delta = Math.min(dt, 0.2);
    this.attackTime = attack ? (this.attacking ? this.attackTime + delta : 0) : 0;
    this.attacking = attack;

    if (walking) {
      this.phase = (this.phase + localDistance / cycleDist) % 1;
      if (castRemaining > 0) {
        this.facing = facing;
      } else if (Math.abs(dx) > Math.abs(dy) * 0.2) {
        this.facing = dx > 0;
      }
      this.axis = { x: (this.facing ? dx : -dx) / distance, y: dy / distance };
    } else if (!moving) {
      this.facing = facing;
    }

    this.blend +=
      Math.sign((walking ? 1 : 0) - this.blend) *
      Math.min(
        Math.abs((walking ? 1 : 0) - this.blend),
        delta * (walking ? 12 : 10),
      );
    if (!visible) return;

    this.idleTime = (this.idleTime + delta) % 120;
    this.root.setScale(this.facing ? this.scale : -this.scale, this.scale, 1);

    const breathe =
      Math.sin(this.idleTime * 4.1) * (1 - this.blend) * (attack ? 0.2 : 1);
    const step = Math.sin(this.phase * Math.PI * 2);
    const hipLift =
      ((1 - Math.cos(this.phase * Math.PI * 4)) * 2.2 -
        Math.abs(this.axis.y) * 21) *
      this.blend;
    // Keep feet on their travel cycle while the torso and hands cast independently.
    const progress = 1 - Math.max(0, Math.min(1, castRemaining / 0.55));
    const lift = Math.sin(Math.PI * Math.sqrt(progress)) ** 2;
    const reach = Math.sin(Math.PI * progress) ** 2;
    const slash = this.profile === HERO_RIG_PROFILES.deepseek;
    const strike = attack ? Math.sin(Math.PI * Math.min(1, this.attackTime / 0.32)) ** 2 : 0;
    this.upper.angle = (slash ? -4 : 3) * lift - 3 * reach - 2 * strike;
    this.upper.setPosition(this.blend * 3 + reach * 6, hipLift + breathe * 1.6 + lift * 4, 0);
    this.head.angle = step * 1.4 * this.blend + breathe * 1.1 - this.upper.angle * 0.65;

    const recoil = attack
      ? Math.sin(Math.PI * Math.min(1, this.attackTime / 0.19)) ** 2
      : 0;
    const pace = walking
      ? Math.min(1.4, localDistance / (Math.max(delta, 0.001) * 440))
      : 0;
    const turn =
      this.facing !== previousFacing && (pace > 0.05 || this.lastPace > 0.05);
    const change = Math.max(-1, Math.min(1, pace - this.lastPace));
    this.lastPace = pace;
    const wind = Math.sin(this.idleTime * 2.35 + 0.65);
    const kick = change + (turn ? 0.7 : 0);

    this.skirtMotion.speed += kick * 33;
    this.hairMotion.speed += kick * 55;
    this.clothMotion.speed += kick * 48;

    this.skirt.angle = this.followThrough(
      this.skirtMotion,
      pace * 2.4 + step * 4.4 * this.blend + wind * 1.7 + recoil * 1.2,
      17,
      10,
      delta,
    );
    this.hairTip.angle = this.followThrough(
      this.hairMotion,
      pace * 8 +
        Math.sin(this.phase * Math.PI * 2 - 0.65) * 7 * this.blend +
        wind * 2.7 +
        recoil * 5.6,
      22,
      14,
      delta,
    );
    this.clothTab.angle = this.followThrough(
      this.clothMotion,
      pace * 5 +
        Math.sin(this.phase * Math.PI * 2 - 1.1) * 5 * this.blend +
        Math.sin(this.idleTime * 2.1 - 0.6) * 2.4 +
        recoil * 7,
      19,
      11,
      delta,
    );

    this.torso.setScale(1 + breathe * 0.008, 1 + breathe * 0.019, 1);
    const w = this.profile.weapon;
    this.weapon.setPosition(
      w.x - step * 1.25 * this.blend - recoil * 9 + reach * 15 + strike * 5,
      w.y + breathe * 2.6 - hipLift * 0.3 + recoil * 5 + lift * (slash ? 10 : 22),
      0,
    );
    this.weapon.angle = -step * 1.45 * this.blend + breathe * 1.7 + recoil * 8 + lift * (slash ? 38 : 24) - reach * (slash ? 56 : 12);

    this.placeLeg(this.far, (this.phase + 0.5) % 1, 10, -3, hipLift);
    this.placeLeg(this.near, this.phase, -10, 0, hipLift);
  }

  private followThrough(
    motion: Spring,
    target: number,
    stiffness: number,
    damping: number,
    dt: number,
  ): number {
    const ticks = Math.max(1, Math.ceil(dt / (1 / 120)));
    const step = dt / ticks;
    for (let i = 0; i < ticks; i++) {
      motion.speed +=
        ((target - motion.angle) * stiffness * stiffness -
          motion.speed * damping) *
        step;
      motion.angle += motion.speed * step;
    }
    return motion.angle;
  }

  private makePart(
    parent: Node,
    part: HeroRigPart,
    w: number,
    h: number,
    x = 0,
    y = 0,
  ): Node {
    const node = createUINode(part, w, h);
    const sprite = node.addComponent(Sprite);
    sprite.sizeMode = Sprite.SizeMode.CUSTOM;
    sprite.trim = false;
    sprite.spriteFrame = this.frames.get(part) ?? null;
    node.setPosition(x, y, 0);
    parent.addChild(node);
    return node;
  }

  private makeLeg(label: string, tint: Color): Leg {
    const leg = createUINode(`${label}Leg`);
    this.root.addChild(leg);
    const p = this.profile;
    const thigh = this.makePart(leg, 'thigh', p.thigh.w, p.thigh.h);
    const shin = this.makePart(leg, 'shin', p.shin.w, p.shin.h);
    const boot = this.makePart(leg, 'boot', p.boot.w, p.boot.h);
    boot
      .getComponent(UITransform)!
      .setAnchorPoint(p.boot.ax ?? 0.32, p.boot.ay ?? 0.12);
    for (const node of [thigh, shin, boot]) {
      node.getComponent(Sprite)!.color = tint;
    }
    return { thigh, shin, boot };
  }

  private placeLeg(
    leg: Leg,
    phase: number,
    restX: number,
    restY: number,
    hipLift: number,
  ): void {
    const stance = this.profile.stance;
    const stride = this.profile.cycleDistance * stance;
    const planted = phase < stance;
    const u = planted ? phase / stance : (phase - stance) / (1 - stance);
    const smooth = u * u * (3 - 2 * u);
    const along = stride * (planted ? 0.5 - u : -0.5 + smooth);
    const lift = planted ? 0 : Math.sin(Math.PI * u) * 20;
    const ankle = {
      x: restX + along * this.axis.x * this.blend,
      y: 12 + restY + (along * this.axis.y + lift) * this.blend,
    };
    const hip = { x: restX * 0.42 + this.blend * 3, y: 135 + hipLift };
    const dx = ankle.x - hip.x;
    const dy = ankle.y - hip.y;
    const actual = Math.max(0.1, Math.hypot(dx, dy));
    const upper = this.profile.upperLeg;
    const lower = this.profile.lowerLeg;
    const length = Math.min(upper + lower - 0.2, actual);
    const nx = dx / actual;
    const ny = dy / actual;
    const projection =
      (upper * upper + length * length - lower * lower) / (2 * length);
    const bend = Math.sqrt(Math.max(0, upper * upper - projection * projection));
    const knee = {
      x: hip.x + nx * projection - ny * bend,
      y: hip.y + ny * projection + nx * bend,
    };
    const end = { x: hip.x + nx * length, y: hip.y + ny * length };
    this.placeSegment(leg.thigh, hip, knee);
    this.placeSegment(leg.shin, knee, end);
    leg.boot.setPosition(end.x, end.y + this.profile.boot.y, 0);
    leg.boot.angle = planted ? 0 : Math.sin(Math.PI * u) * 12 * this.blend;
  }

  private placeSegment(node: Node, a: Point, b: Point): void {
    node.setPosition((a.x + b.x) / 2, (a.y + b.y) / 2, 0);
    node.angle = (Math.atan2(b.x - a.x, a.y - b.y) * 180) / Math.PI;
  }
}
