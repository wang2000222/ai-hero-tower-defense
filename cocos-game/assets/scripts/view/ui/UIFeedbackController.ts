import { Color, Graphics, Label, Node } from 'cc';
import { createUINode } from '../UiNodeUtils';
import { hexToColor } from '../BattleRenderer';

interface FlyingCoin {
  active: boolean;
  sx: number;
  sy: number;
  tx: number;
  ty: number;
  cx: number;
  cy: number;
  age: number;
  duration: number;
}

const MAX_COINS = 32;

export class UIFeedbackController {
  private readonly fxLayer: Node;
  private readonly coinGfx: Graphics;
  private readonly coins: FlyingCoin[] = [];
  private readonly bossRoot: Node;
  private readonly bossGfx: Graphics;
  private readonly bossLabel: Label;
  private bossTimer = 0;
  private goldDisplay = -1;
  private goldPopTimer = 0;

  constructor(
    parent: Node,
    topSafeOffset: number,
  ) {
    this.fxLayer = createUINode('UiFeedbackLayer', 720, 1280);
    this.coinGfx = this.fxLayer.addComponent(Graphics);
    parent.addChild(this.fxLayer);

    for (let i = 0; i < MAX_COINS; i++) {
      this.coins.push({
        active: false,
        sx: 0, sy: 0, tx: 0, ty: 0, cx: 0, cy: 0,
        age: 0, duration: 0.55,
      });
    }

    this.bossRoot = createUINode('BossIntroBanner', 440, 52);
    this.bossRoot.setPosition(0, 492 - topSafeOffset, 0);
    this.bossRoot.active = false;
    this.bossGfx = this.bossRoot.addComponent(Graphics);

    const lblNode = createUINode('BossTxt', 410, 40);
    this.bossLabel = lblNode.addComponent(Label);
    this.bossLabel.fontSize = 20;
    this.bossLabel.lineHeight = 24;
    this.bossLabel.isBold = true;
    this.bossLabel.horizontalAlign = Label.HorizontalAlign.CENTER;
    this.bossLabel.verticalAlign = Label.VerticalAlign.CENTER;
    this.bossLabel.enableOutline = true;
    this.bossLabel.outlineColor = new Color(32, 8, 6, 255);
    this.bossLabel.outlineWidth = 3;
    this.bossRoot.addChild(lblNode);
    parent.addChild(this.bossRoot);
  }

  public reset(goldValue: number): void {
    for (const c of this.coins) c.active = false;
    this.goldDisplay = goldValue;
    this.goldPopTimer = 0;
    this.bossTimer = 0;
    this.bossRoot.active = false;
  }

  public spawnCoins(
    sx: number,
    sy: number,
    tx: number,
    ty: number,
    count = 3,
  ): void {
    const n = Math.min(6, Math.max(1, count));
    for (let k = 0; k < n; k++) {
      const slot = this.coins.find((c) => !c.active);
      if (!slot) break;
      const spreadX = (k - (n - 1) * 0.5) * 28;
      slot.active = true;
      slot.sx = sx + spreadX * 0.4;
      slot.sy = sy;
      slot.tx = tx;
      slot.ty = ty;
      slot.cx = (sx + tx) * 0.5 + spreadX * 1.4;
      slot.cy = Math.max(sy, ty) + 64 + Math.abs(spreadX);
      slot.age = -k * 0.05;
      slot.duration = 0.52;
    }
  }

  public showBossBanner(name: string, isBoss: boolean): void {
    this.bossLabel.string = isBoss ? `☠ 首领降临 · ${name} ☠` : `⚠ 精英来袭 · ${name}`;
    this.bossLabel.color = isBoss ? hexToColor('#FFD75E') : hexToColor('#FFB578');
    this.bossTimer = isBoss ? 2.4 : 1.65;
    this.bossRoot.active = true;
  }

  public updateGoldCounter(targetGold: number, dt: number): { display: number; scale: number } {
    if (this.goldDisplay < 0) {
      this.goldDisplay = targetGold;
    } else if (this.goldDisplay !== targetGold) {
      const diff = targetGold - this.goldDisplay;
      const step = Math.sign(diff) * Math.max(1, Math.ceil(Math.abs(diff) * Math.min(1, dt * 14)));
      if (Math.abs(step) >= Math.abs(diff)) this.goldDisplay = targetGold;
      else this.goldDisplay += step;
    }
    if (this.goldPopTimer > 0) {
      this.goldPopTimer = Math.max(0, this.goldPopTimer - dt);
    }
    const pop = this.goldPopTimer > 0 ? 1 + Math.sin((this.goldPopTimer / 0.16) * Math.PI) * 0.18 : 1;
    return { display: Math.round(this.goldDisplay), scale: pop };
  }

  public tick(dt: number, modalOpen: boolean): void {
    this.fxLayer.active = !modalOpen;
    this.coinGfx.clear();

    if (!modalOpen) {
      for (const c of this.coins) {
        if (!c.active) continue;
        c.age += dt;
        if (c.age < 0) continue;
        if (c.age >= c.duration) {
          c.active = false;
          this.goldPopTimer = 0.16;
          continue;
        }
        const u = c.age / c.duration;
        const inv = 1 - u;
        const x = inv * inv * c.sx + 2 * inv * u * c.cx + u * u * c.tx;
        const y = inv * inv * c.sy + 2 * inv * u * c.cy + u * u * c.ty;
        this.coinGfx.fillColor = new Color(250, 198, 48, 245);
        this.coinGfx.circle(x, y, 6.2);
        this.coinGfx.fill();
        this.coinGfx.strokeColor = hexToColor('#FFF8C4', 240);
        this.coinGfx.lineWidth = 1.4;
        this.coinGfx.circle(x, y, 4.2);
        this.coinGfx.stroke();
      }
    }

    if (this.bossTimer > 0) {
      this.bossTimer = Math.max(0, this.bossTimer - dt);
      if (this.bossTimer === 0 || modalOpen) {
        this.bossRoot.active = false;
      } else {
        this.bossRoot.active = true;
        const a = this.bossTimer < 0.45 ? this.bossTimer / 0.45 : 1;
        this.bossGfx.clear();
        this.bossGfx.fillColor = new Color(46, 14, 14, Math.round(a * 224));
        this.bossGfx.roundRect(-214, -23, 428, 46, 23);
        this.bossGfx.fill();
        this.bossGfx.lineWidth = 2.4;
        this.bossGfx.strokeColor = new Color(255, 185, 76, Math.round(a * 238));
        this.bossGfx.roundRect(-214, -23, 428, 46, 23);
        this.bossGfx.stroke();
        const col = this.bossLabel.color;
        this.bossLabel.color = new Color(col.r, col.g, col.b, Math.round(a * 255));
      }
    }
  }
}
