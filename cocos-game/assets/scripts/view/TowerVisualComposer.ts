import { Color, Graphics, Node, Sprite, SpriteFrame } from 'cc';
import { Point2D, SuperweaponType, TowerInstance } from '../config/GameTypes';
import {
  ELEMENT_THEMES,
  ElementThemeConfig,
  getElementTheme,
  getHeroTheme,
  HERO_THEMES,
  LEVEL_EVOLUTION_CONFIG,
  MatrixPillarStyle,
  SUBCLASS_MODULES,
  TowerRenderSpec,
} from '../config/TowerRenderSpec';
import { RANK_PIP_TIERS } from '../config/TowerVisualConfig';
import { GameState } from '../core/GameState';
import { TowerAnimState, TowerTransformOut } from './animation/TowerAnimationController';

export interface ComposerTowerView {
  facilitySprite: Sprite;
  partPivot?: Node;
  partSprite?: Sprite;
  backModuleGfx?: Graphics;
  frontModuleGfx?: Graphics;
  overlayGfx?: Graphics;
}

function parseHex(hex: string, alpha: number = 255): Color {
  const clean = hex.replace('#', '');
  const r = parseInt(clean.slice(0, 2), 16) || 255;
  const g = parseInt(clean.slice(2, 4), 16) || 255;
  const b = parseInt(clean.slice(4, 6), 16) || 255;
  return new Color(r, g, b, alpha);
}

function mixColor(a: Color, b: Color, t: number, alpha?: number): Color {
  const u = Math.max(0, Math.min(1, t));
  return new Color(
    Math.round(a.r + (b.r - a.r) * u),
    Math.round(a.g + (b.g - a.g) * u),
    Math.round(a.b + (b.b - a.b) * u),
    alpha ?? Math.round(a.a + (b.a - a.a) * u),
  );
}

/**
 * Four-dimension decoupled tower visual composer.
 * Always renders strictly in 5 layered passes:
 *   1. Base shadow (feathered environmental cast + tight contact occlusion)
 *   2. Stone foundation, rank pips & ground array/sigil
 *   3. Themed architectural body (-base & -part sprites)
 *   4. Subclass modules (3->4 elemental pillars split into back/front around core, prism heads, SW frames, barracks fixtures)
 *   5. Level evolution VFX (energy rings, Lv.4 rune cage, Lv.5 micro-weather field, upgrade/build pulses)
 */
export class TowerVisualComposer {
  /** Layer 1: Stroke-free smooth radial-gradient ground shadow blending softly into the grass */
  public renderBaseShadow(
    padShadowGfx: Graphics,
    _floorGfx: Graphics,
    screenPos: Point2D,
    padRadius: number,
  ): void {
    // 10 concentric steps approximate a radial gradient from rgba(28,42,18,0.45) at center to 0 at edge.
    const maxRx = padRadius * 1.15;
    const maxRy = maxRx * 0.45;
    const cy = screenPos.y - 3.5;
    const steps: readonly [number, number][] = [
      [1.0, 4],
      [0.9, 6],
      [0.8, 9],
      [0.7, 11],
      [0.6, 14],
      [0.5, 16],
      [0.4, 18],
      [0.3, 21],
      [0.2, 22],
      [0.12, 24],
    ];
    for (const [frac, alpha] of steps) {
      padShadowGfx.fillColor = new Color(28, 42, 18, alpha);
      padShadowGfx.ellipse(screenPos.x + 1.5, cy, maxRx * frac, maxRy * frac);
      padShadowGfx.fill();
    }
  }

  /** Layer 2: Organic grass tufts, ground element arrays, superweapon charge arc & 1~5 rank pips */
  public renderFoundationAndRank(
    floorGfx: Graphics,
    spec: TowerRenderSpec,
    tower: TowerInstance,
    state: GameState,
    screenPos: Point2D,
    padRadius: number,
    isSelected: boolean,
    clock: number,
    skipMatrixArray: boolean = false,
  ): void {
    const drawTuft = (tx: number, ty: number, scale: number, col: Color) => {
      floorGfx.fillColor = col;
      floorGfx.moveTo(tx - 4 * scale, ty);
      floorGfx.lineTo(tx - 6 * scale, ty + 6 * scale);
      floorGfx.lineTo(tx - 1.5 * scale, ty + 2 * scale);
      floorGfx.lineTo(tx, ty + 8 * scale);
      floorGfx.lineTo(tx + 2 * scale, ty + 2 * scale);
      floorGfx.lineTo(tx + 6.5 * scale, ty + 6.5 * scale);
      floorGfx.lineTo(tx + 4 * scale, ty);
      floorGfx.close();
      floorGfx.fill();
    };
    drawTuft(screenPos.x - padRadius * 0.72, screenPos.y - padRadius * 0.36, 0.9, new Color(74, 110, 44, 210));
    drawTuft(screenPos.x - padRadius * 0.24, screenPos.y - padRadius * 0.58, 0.85, new Color(98, 134, 54, 195));
    drawTuft(screenPos.x + padRadius * 0.28, screenPos.y - padRadius * 0.56, 0.85, new Color(84, 120, 48, 200));
    drawTuft(screenPos.x + padRadius * 0.72, screenPos.y - padRadius * 0.34, 0.95, new Color(74, 110, 44, 210));

    if (isSelected) {
      floorGfx.lineWidth = 3.2;
      floorGfx.strokeColor = new Color(255, 232, 112, 235);
      floorGfx.ellipse(screenPos.x, screenPos.y, padRadius * 1.04, padRadius * 0.73);
      floorGfx.stroke();
    }

    const evo = LEVEL_EVOLUTION_CONFIG[spec.level];
    const subCfg = SUBCLASS_MODULES[spec.subClass];

    // Elemental Matrix ritual array is handled by MatrixEffectSystem when attached
    if (spec.baseType === 'ELEMENT_MATRIX') {
      if (!skipMatrixArray) {
        this.drawElementGroundArray(
          floorGfx,
          getElementTheme(spec.themeId),
          screenPos,
          padRadius * subCfg.groundRadiusScale,
          spec.level,
          clock,
        );
      }
    } else if (evo.groundSigil) {
      const sigilCol =
        spec.baseType === 'PRISM'
          ? new Color(110, 242, 255, 135)
          : spec.baseType === 'BARRACKS'
            ? parseHex(getHeroTheme(spec.themeId).primaryHex, 140)
            : new Color(255, 214, 96, 130);
      const rx = padRadius * 1.14;
      const ry = padRadius * 0.79;
      floorGfx.strokeColor = sigilCol;
      floorGfx.lineWidth = 1.6;
      floorGfx.ellipse(screenPos.x, screenPos.y - 1, rx, ry);
      floorGfx.stroke();
      for (let sIdx = 0; sIdx < 6; sIdx++) {
        const a0 = clock * 0.9 + (sIdx * Math.PI) / 3;
        const a1 = a0 + (Math.PI * 2) / 3;
        floorGfx.moveTo(screenPos.x + Math.cos(a0) * rx, screenPos.y - 1 + Math.sin(a0) * ry);
        floorGfx.lineTo(screenPos.x + Math.cos(a1) * rx, screenPos.y - 1 + Math.sin(a1) * ry);
      }
      floorGfx.stroke();
    }

    // Superweapon ground 2.5D circular charge progress arc (Charging -> Ready)
    if (spec.baseType === 'SUPER_WEAPON') {
      const maxCd = Math.max(1, state.towerStats(tower).cooldown);
      const progress = Math.max(0, Math.min(1, 1 - state.superweaponCooldown / maxCd));
      const ready = progress >= 0.999;
      const rx = padRadius * 1.06;
      const ry = rx * 0.76;
      const swTheme =
        state.activeSuperweapon === 'nuke'
          ? new Color(255, 136, 52, 255)
          : state.activeSuperweapon === 'mind_control'
            ? new Color(214, 114, 255, 255)
            : new Color(98, 238, 255, 255);
      const swCol = ready ? new Color(255, 224, 96, 245) : swTheme;

      // Dark backing track
      floorGfx.strokeColor = new Color(24, 18, 16, 170);
      floorGfx.lineWidth = 4.6;
      floorGfx.ellipse(screenPos.x, screenPos.y - 1, rx, ry);
      floorGfx.stroke();

      // Active charge arc + bright leading energy spark bead
      const steps = Math.max(2, Math.round(progress * 28));
      if (steps > 1 && progress > 0.02) {
        floorGfx.strokeColor = new Color(swCol.r, swCol.g, swCol.b, ready ? 245 : 215);
        floorGfx.lineWidth = ready ? 3.2 : 2.6;
        let lastX = screenPos.x;
        let lastY = screenPos.y - 1 + ry;
        for (let k = 0; k <= steps; k++) {
          const ang = Math.PI * 0.5 - (k / 28) * Math.PI * 2;
          lastX = screenPos.x + Math.cos(ang) * rx;
          lastY = screenPos.y - 1 + Math.sin(ang) * ry;
          if (k === 0) floorGfx.moveTo(lastX, lastY);
          else floorGfx.lineTo(lastX, lastY);
        }
        floorGfx.stroke();
        // Leading spark bead while charging; 4 cardinal sparks when ready
        if (!ready) {
          floorGfx.fillColor = new Color(255, 252, 232, 245);
          floorGfx.circle(lastX, lastY, 3.2);
          floorGfx.fill();
        } else {
          const pulse = 0.5 + 0.5 * Math.sin(clock * 6.5);
          floorGfx.strokeColor = new Color(255, 248, 200, Math.round(145 + 95 * pulse));
          floorGfx.lineWidth = 1.6;
          floorGfx.ellipse(screenPos.x, screenPos.y - 1, rx * (1.06 + pulse * 0.08), ry * (1.06 + pulse * 0.08));
          floorGfx.stroke();
        }
      }
    }

    // 1~5 progressive diamond rank pips at front rim of stone foundation
    const tierStyle = RANK_PIP_TIERS[spec.level - 1];
    const rimCol = parseHex(tierStyle.rimHex, 240);
    const fillCol = parseHex(tierStyle.fillHex, 255);
    for (let j = 0; j < spec.level; j++) {
      const x = screenPos.x + (j - (spec.level - 1) / 2) * 9.5;
      const y = screenPos.y - padRadius * 0.72;
      if (tierStyle.glow) {
        const pulseA = tierStyle.shimmer ? Math.round(70 + 55 * Math.sin(clock * 6 + j)) : 65;
        floorGfx.fillColor = parseHex(tierStyle.fillHex, pulseA);
        floorGfx.circle(x, y, 6.2);
        floorGfx.fill();
      }
      floorGfx.fillColor = rimCol;
      floorGfx.circle(x, y, 4.3);
      floorGfx.fill();
      floorGfx.fillColor = fillCol;
      floorGfx.moveTo(x, y + 3.4);
      floorGfx.lineTo(x + 3.4, y);
      floorGfx.lineTo(x, y - 3.4);
      floorGfx.lineTo(x - 3.4, y);
      floorGfx.close();
      floorGfx.fill();
    }
  }

  private drawElementGroundArray(
    g: Graphics,
    theme: ElementThemeConfig,
    p: Point2D,
    baseRadius: number,
    level: number,
    clock: number,
  ): void {
    const lv = Math.max(1, Math.min(5, level));
    const rx = baseRadius * (1.06 + (lv - 1) * 0.05);
    const ry = rx * 0.76; // Strict 2.5D top-down ground ellipse
    const darkCol = parseHex(theme.primaryHex, 65 + lv * 10);
    const col = parseHex(theme.primaryHex, 118 + lv * 18);
    const hiCol = parseHex(theme.highlightHex, 115 + lv * 22);
    const rot = clock * (0.42 + lv * 0.14);

    // Outer stepped-ramp 2.5D ground ring (dark halo + bright rim)
    g.strokeColor = new Color(Math.round(darkCol.r * 0.35), Math.round(darkCol.g * 0.35), Math.round(darkCol.b * 0.35), 140 + lv * 12);
    g.lineWidth = lv >= 4 ? 3.8 : 2.8;
    g.ellipse(p.x, p.y - 1, rx, ry);
    g.stroke();

    g.strokeColor = col;
    g.lineWidth = lv >= 4 ? 1.9 : 1.4;
    g.ellipse(p.x, p.y - 1, rx, ry);
    g.stroke();

    // Lv.2+: inner secondary ritual ring
    if (lv >= 2) {
      g.strokeColor = hiCol;
      g.lineWidth = 1.25;
      g.ellipse(p.x, p.y - 1, rx * 0.8, ry * 0.8);
      g.stroke();
    }

    // Element-specific geometric rune pattern scaling with level
    const pat = theme.groundPattern;
    g.strokeColor = col;
    g.lineWidth = 1.35;
    if (pat === 'hex_frost' || pat === 'solar_rune') {
      const sides = pat === 'hex_frost' ? 6 : lv >= 3 ? 6 : 4;
      for (let i = 0; i < sides; i++) {
        const a0 = rot + (i * Math.PI * 2) / sides;
        const a1 = a0 + (Math.PI * 4) / sides;
        g.moveTo(p.x + Math.cos(a0) * rx, p.y - 1 + Math.sin(a0) * ry);
        g.lineTo(p.x + Math.cos(a1) * rx, p.y - 1 + Math.sin(a1) * ry);
      }
      g.stroke();
    } else if (pat === 'coil_grid' || pat === 'wind_spiral') {
      const spokes = 4 + lv;
      for (let i = 0; i < spokes; i++) {
        const a0 = rot + (i * Math.PI * 2) / spokes;
        g.moveTo(p.x + Math.cos(a0) * rx * 0.52, p.y - 1 + Math.sin(a0) * ry * 0.52);
        g.lineTo(p.x + Math.cos(a0 + 0.35) * rx, p.y - 1 + Math.sin(a0 + 0.35) * ry);
      }
      g.stroke();
    } else {
      const nodes = 3 + lv;
      for (let i = 0; i < nodes; i++) {
        const a0 = -rot + (i * Math.PI * 2) / nodes;
        g.fillColor = hiCol;
        g.fillRect(p.x + Math.cos(a0) * rx * 0.9 - 1.8, p.y - 1 + Math.sin(a0) * ry * 0.9 - 1.8, 3.6, 3.6);
      }
    }

    // Lv.4+: counter-rotating outer rune segments + glowing pixel diamond nodes
    if (lv >= 4) {
      const orx = rx * 1.16;
      const ory = orx * 0.76;
      const segs = lv >= 5 ? 6 : 4;
      const step = (Math.PI * 2) / segs;
      g.strokeColor = hiCol;
      g.lineWidth = lv >= 5 ? 1.8 : 1.4;
      for (let s = 0; s < segs; s++) {
        const a0 = -rot * 1.25 + s * step;
        g.moveTo(p.x + Math.cos(a0) * orx, p.y - 1 + Math.sin(a0) * ory);
        for (let k = 1; k <= 5; k++) {
          const a = a0 + (step * 0.56 * k) / 5;
          g.lineTo(p.x + Math.cos(a) * orx, p.y - 1 + Math.sin(a) * ory);
        }
        g.stroke();
      }
      if (lv >= 5) {
        g.fillColor = new Color(255, 252, 232, 220);
        for (let i = 0; i < 6; i++) {
          const a = rot * 1.4 + (i * Math.PI) / 3;
          const nx = p.x + Math.cos(a) * orx;
          const ny = p.y - 1 + Math.sin(a) * ory;
          g.moveTo(nx, ny + 3.2);
          g.lineTo(nx + 2.5, ny);
          g.lineTo(nx, ny - 3.2);
          g.lineTo(nx - 2.5, ny);
          g.close();
          g.fill();
        }
      }
    }
  }

  /** Layer 3: Selects themed base/part sprites cleanly from four-dimension config & drives part motion */
  public applyThemedBody(
    view: ComposerTowerView,
    spec: TowerRenderSpec,
    facilitySprites: Map<string, SpriteFrame>,
    ambientTint: Color,
    tx: TowerTransformOut,
    animState: TowerAnimState | undefined,
    state: GameState,
    stage: number,
    clock: number,
  ): boolean {
    const spriteId = this.resolveSpriteId(spec, state.activeSuperweapon);
    const layeredBase = facilitySprites.get(`${spriteId}-base`);
    const layeredPart = facilitySprites.get(`${spriteId}-part`);
    const hasLayeredArt = Boolean(layeredBase && layeredPart);
    const frame = hasLayeredArt ? layeredBase : facilitySprites.get(spriteId);
    if (frame && view.facilitySprite.spriteFrame !== frame) {
      view.facilitySprite.spriteFrame = frame;
    }

    view.facilitySprite.color = ambientTint;
    if (view.partPivot && view.partSprite) {
      if (hasLayeredArt && layeredPart) {
        view.partPivot.active = true;
        view.partSprite.color =
          spec.baseType === 'BARRACKS' || stage === 12 || stage === 15
            ? ambientTint
            : new Color(246, 242, 232, 255);
        if (view.partSprite.spriteFrame !== layeredPart) {
          view.partSprite.spriteFrame = layeredPart;
        }
        this.animateLayeredPart(view.partPivot, spec, tx, animState, state, clock);
      } else {
        view.partPivot.active = false;
      }
    }
    return hasLayeredArt;
  }

  private resolveSpriteId(spec: TowerRenderSpec, swType: SuperweaponType): string {
    if (spec.baseType === 'BARRACKS') {
      return HERO_THEMES[spec.themeId as keyof typeof HERO_THEMES]?.spriteId ?? 'barracks';
    }
    if (spec.baseType === 'ELEMENT_MATRIX') {
      return ELEMENT_THEMES[spec.themeId as keyof typeof ELEMENT_THEMES]?.spriteId ?? 'matrix-ice';
    }
    if (spec.baseType === 'PRISM') {
      return 'prism';
    }
    return `superweapon-${swType}`;
  }

  private animateLayeredPart(
    partPivot: Node,
    spec: TowerRenderSpec,
    tx: TowerTransformOut,
    animState: TowerAnimState | undefined,
    state: GameState,
    clock: number,
  ): void {
    const t = clock + (animState?.idlePhase ?? 0);
    const pre = tx.preCharge;
    const rec = tx.recoilAmount;
    const evo = LEVEL_EVOLUTION_CONFIG[spec.level];

    let px = 0;
    let py = 0;
    let sx = 1;
    let sy = 1;
    let angle = 0;

    if (spec.baseType === 'PRISM') {
      py = Math.sin(t * 3.1) * 3.0 - pre * 2.4;
      sx = 1 - pre * 0.08 + rec * 0.14;
      sy = 1 + pre * 0.06 + rec * 0.14;
      angle = Math.sin(t * 1.9) * 1.6;
    } else if (spec.baseType === 'ELEMENT_MATRIX') {
      // Lv.1 rests recessed low in the altar well (-13px); Lv.2+ levitates above pillars (+1.5px)
      const baseLift = evo.matrixCoreRaised ? 1.5 : -13.0;
      const hoverAmp = evo.matrixCoreRaised ? 2.6 : 0.9;
      const subCfg = SUBCLASS_MODULES[spec.subClass];
      const coreScale = evo.matrixCoreRaised ? 1.0 + (spec.level - 2) * 0.04 : 0.84;

      py = baseLift + Math.sin(t * 2.7) * hoverAmp - pre * 2.2;
      sx = coreScale * (1 - pre * 0.08 + rec * 0.15);
      sy = coreScale * (1 + pre * 0.06 + rec * 0.15);
      if (subCfg.id === 'CHAIN_STATUS') {
        angle = Math.sin(t * 4.5) * 3.2;
      } else if (subCfg.id === 'FIELD_CONTROL') {
        sx *= 1 + Math.sin(t * 3.0) * 0.04;
        sy = sx;
      } else {
        angle = Math.sin(t * 2.0) * 2.0;
      }
      px -= rec * tx.recoilDirX * 2.6;
      py += rec * tx.recoilDirY * 2.2;
    } else if (spec.baseType === 'BARRACKS') {
      const heroTheme = getHeroTheme(spec.themeId);
      if (heroTheme.bannerStyle === 'astrolabe_crest') {
        py = Math.sin(t * 2.8) * 0.6;
        sx = 1 + Math.sin(t * 4.4) * 0.04;
        sy = sx;
        angle = Math.sin(t * 2.2) * 3.2;
      } else if (heroTheme.bannerStyle === 'armillary_rings') {
        py = Math.sin(t * 2.6) * 2.2;
        sx = 1 + Math.sin(t * 3.4) * 0.035;
        sy = sx;
        angle = Math.sin(t * 1.9) * 3.0;
      } else if (heroTheme.bannerStyle === 'frost_bell') {
        px = Math.sin(t * 2.6) * 1.2;
        py = Math.sin(t * 5.2) * 0.4;
        angle = Math.sin(t * 2.6) * 4.5;
      } else {
        px = Math.sin(t * 3.8) * 0.7;
        py = Math.sin(t * 4.4) * 0.7;
        angle = Math.sin(t * 4.2) * 3.6;
        sx = 1 + Math.sin(t * 5.2) * 0.035;
      }
    } else {
      const ready = state.superweaponCooldown <= 0;
      py = Math.sin(t * 2.6) * 1.8;
      sx = ready ? 1 + 0.06 * (0.5 + 0.5 * Math.sin(t * 5.2)) : 1;
      sy = sx;
    }

    partPivot.setPosition(px, py, 0);
    partPivot.setScale(sx, sy, 1);
    partPivot.angle = angle;
  }

  /** Layer 4: Subclass hardware & multi-pillar 2.5D structure (skips geometric pillars when whole hand-painted PNG is present) */
  public renderSubClassModules(
    backGfx: Graphics,
    frontGfx: Graphics,
    spec: TowerRenderSpec,
    animState: TowerAnimState | undefined,
    clock: number,
    hasLayeredArt: boolean = false,
  ): void {
    backGfx.clear();
    frontGfx.clear();
    const t = clock + (animState?.idlePhase ?? 0);
    const charge = animState?.preCharge ?? 0;
    const sub = SUBCLASS_MODULES[spec.subClass];
    const evo = LEVEL_EVOLUTION_CONFIG[spec.level];

    if (spec.baseType === 'ELEMENT_MATRIX') {
      if (hasLayeredArt) {
        this.drawMatrixPillarsAndSubclass(backGfx, frontGfx, spec, getElementTheme(spec.themeId), sub, evo.matrixPillarCount, evo.matrixCoreRaised, charge, t);
      } else {
        // Hand-painted 4-pillar stone altar PNG already contains all pillars; overlay only soft glowing wisps
        const el = getElementTheme(spec.themeId);
        const colGlow = parseHex(el.primaryHex, 200);
        const coreY = 3;
        if (sub.orbitMiniCores > 0) {
          for (let m = 0; m < sub.orbitMiniCores; m++) {
            const ang = t * 2.1 + (m * Math.PI * 2) / sub.orbitMiniCores;
            const gSat = Math.sin(ang) < 0 ? frontGfx : backGfx;
            gSat.fillColor = colGlow;
            gSat.circle(Math.cos(ang) * 14, coreY + Math.sin(ang) * 5, 2.2);
            gSat.fill();
          }
        }
      }
    } else if (spec.baseType === 'BARRACKS') {
      this.drawBarracksSubclassFixtures(frontGfx, spec, getHeroTheme(spec.themeId), sub, t);
    } else if (spec.baseType === 'PRISM') {
      this.drawPrismSubclassModule(backGfx, frontGfx, spec, sub, charge, t);
    } else {
      this.drawSuperweaponSubclassModule(backGfx, frontGfx, spec, sub, t);
    }
  }

  private drawMatrixPillarsAndSubclass(
    backGfx: Graphics,
    frontGfx: Graphics,
    spec: TowerRenderSpec,
    el: ElementThemeConfig,
    sub: (typeof SUBCLASS_MODULES)[keyof typeof SUBCLASS_MODULES],
    pillarCount: 3 | 4,
    coreRaised: boolean,
    charge: number,
    t: number,
  ): void {
    const centerY = -19.5;
    const coreY = coreRaised ? 10.5 + Math.sin(t * 2.7) * 2.6 : -3.5 + Math.sin(t * 2.7) * 0.9;
    const rx = sub.pillarTilt === 'outward' ? 20.5 : sub.pillarTilt === 'inward' ? 17.5 : 19.0;
    const ry = 6.2;
    const pillarH = 27 + spec.level * 1.9;
    const tiltDx = sub.pillarTilt === 'inward' ? -4.2 : sub.pillarTilt === 'outward' ? 4.0 : 0;

    // 3 pillars (Lv.1~2): rear + front-left + front-right; 4 pillars (Lv.3~5): twin rear + twin front
    const angles =
      pillarCount === 3
        ? [Math.PI * 0.5, -Math.PI * 0.82, -Math.PI * 0.18]
        : [Math.PI * 0.72, Math.PI * 0.28, -Math.PI * 0.72, -Math.PI * 0.28];

    const colL = parseHex(el.stoneHex, 255);
    const colR = parseHex(el.stoneShadeHex, 255);
    const colTrim = parseHex(el.trimHex, 255);
    const colGlow = parseHex(el.primaryHex, 240);
    const colHi = parseHex(el.highlightHex, 255);
    const outline = new Color(36, 32, 34, 235);

    const anchorNodes: { x: number; y: number; topX: number; topY: number; isFront: boolean }[] = [];

    for (const a of angles) {
      const cosA = Math.cos(a);
      const sinA = Math.sin(a);
      const bx = cosA * rx;
      const by = centerY + sinA * ry;
      const isFront = sinA < 0;
      const g = isFront ? frontGfx : backGfx;
      const topX = bx + cosA * tiltDx;
      const topY = by + pillarH;
      anchorNodes.push({ x: bx, y: by, topX, topY, isFront });

      this.drawSingleElementPillar(
        g,
        el.pillarStyle,
        bx,
        by,
        topX,
        topY,
        isFront ? 4.4 : 3.7,
        colL,
        colR,
        colTrim,
        colGlow,
        colHi,
        outline,
        t,
      );
    }

    // Subclass-specific inter-pillar architecture & head module around the central well/core
    if (sub.permanentPillarLinks && anchorNodes.length >= 3) {
      // CHAIN_STATUS: permanent glowing energy tethers linking pillar tips + core
      for (let i = 0; i < anchorNodes.length; i++) {
        const p0 = anchorNodes[i];
        const p1 = anchorNodes[(i + 1) % anchorNodes.length];
        const gLink = p0.isFront && p1.isFront ? frontGfx : backGfx;
        gLink.strokeColor = new Color(colGlow.r, colGlow.g, colGlow.b, Math.round(115 + charge * 90));
        gLink.lineWidth = 1.4;
        gLink.moveTo(p0.topX, p0.topY - 3);
        gLink.lineTo(p1.topX, p1.topY - 3);
        gLink.stroke();
      }
    }

    if (sub.id === 'FOCUS_SINGLE') {
      // Converging inner focal conduits aiming at the sharp core center
      for (const node of anchorNodes) {
        const g = node.isFront ? frontGfx : backGfx;
        g.strokeColor = new Color(colHi.r, colHi.g, colHi.b, Math.round(90 + charge * 130));
        g.lineWidth = 1.1 + charge * 0.9;
        g.moveTo(node.topX, node.topY - 2);
        g.lineTo(0, coreY);
        g.stroke();
      }
    } else if (sub.id === 'FIELD_CONTROL') {
      // Wide halo containment ring framing the spherical core
      frontGfx.strokeColor = new Color(colGlow.r, colGlow.g, colGlow.b, 145);
      frontGfx.lineWidth = 1.5;
      frontGfx.ellipse(0, coreY, 17, 6.2);
      frontGfx.stroke();
    }

    // Orbiting mini satellite cores (CHAIN_STATUS / FIELD_CONTROL)
    for (let m = 0; m < sub.orbitMiniCores; m++) {
      const ang = t * 2.4 + (m * Math.PI * 2) / Math.max(1, sub.orbitMiniCores);
      const sx = Math.cos(ang) * 14.5;
      const sy = coreY + Math.sin(ang) * 5.2;
      const gSat = Math.sin(ang) < 0 ? frontGfx : backGfx;
      gSat.fillColor = colGlow;
      gSat.circle(sx, sy, 3.0);
      gSat.fill();
      gSat.fillColor = colHi;
      gSat.circle(sx, sy, 1.5);
      gSat.fill();
    }
  }

  private drawSingleElementPillar(
    g: Graphics,
    style: MatrixPillarStyle,
    bx: number,
    by: number,
    tx: number,
    ty: number,
    hw: number,
    colL: Color,
    colR: Color,
    colTrim: Color,
    colGlow: Color,
    colHi: Color,
    outline: Color,
    t: number,
  ): void {
    const topW = hw * 0.68;
    // Left lit bevel face
    g.fillColor = colL;
    g.moveTo(bx - hw, by);
    g.lineTo(tx - topW, ty);
    g.lineTo(tx, ty + 3);
    g.lineTo(bx, by);
    g.close();
    g.fill();

    // Right shaded bevel face
    g.fillColor = colR;
    g.moveTo(bx, by);
    g.lineTo(tx, ty + 3);
    g.lineTo(tx + topW, ty);
    g.lineTo(bx + hw, by);
    g.close();
    g.fill();

    // Warm dark outline framing the 3D prism column
    g.strokeColor = outline;
    g.lineWidth = 1.25;
    g.moveTo(bx - hw, by);
    g.lineTo(tx - topW, ty);
    g.lineTo(tx, ty + 3.5);
    g.lineTo(tx + topW, ty);
    g.lineTo(bx + hw, by);
    g.stroke();

    // Element-specific modeling details on every pillar
    const mx = (bx + tx) * 0.5;
    const my = (by + ty) * 0.5;
    if (style === 'crystal_obelisk') {
      // Sharp crystalline bevel cap + inner frost seam
      g.fillColor = colHi;
      g.moveTo(tx, ty + 7.5);
      g.lineTo(tx - topW * 0.9, ty);
      g.lineTo(tx + topW * 0.9, ty);
      g.close();
      g.fill();
      g.strokeColor = colGlow;
      g.lineWidth = 1.3;
      g.moveTo(bx, by + 3);
      g.lineTo(tx, ty + 4);
      g.stroke();
    } else if (style === 'tesla_copper') {
      // Twin copper induction collars + glowing insulator sphere tip
      for (const f of [0.38, 0.72]) {
        const cx = bx + (tx - bx) * f;
        const cy = by + (ty - by) * f;
        g.strokeColor = colTrim;
        g.lineWidth = 2.4;
        g.moveTo(cx - hw * 1.15, cy);
        g.lineTo(cx + hw * 1.15, cy);
        g.stroke();
      }
      g.fillColor = colHi;
      g.circle(tx, ty + 3, 2.8);
      g.fill();
    } else if (style === 'vine_stele') {
      // Diagonal glowing emerald vine + bubbling flask cap
      g.strokeColor = colGlow;
      g.lineWidth = 1.5;
      g.moveTo(bx - hw * 0.6, by + 3);
      g.lineTo(mx + hw * 0.6, my);
      g.lineTo(tx - hw * 0.4, ty);
      g.stroke();
      g.fillColor = colGlow;
      g.circle(tx, ty + 2.5, 2.9);
      g.fill();
    } else if (style === 'basalt_brazier') {
      // Molten crack seam + brazier cup flame at top
      g.strokeColor = colGlow;
      g.lineWidth = 1.5;
      g.moveTo(bx, by + 3);
      g.lineTo(mx - 1, my);
      g.lineTo(tx, ty + 1);
      g.stroke();
      g.fillColor = colHi;
      g.circle(tx, ty + 3.5 + Math.sin(t * 10 + bx) * 0.6, 2.4);
      g.fill();
    } else if (style === 'wind_fluted') {
      // Tapered curved wind vane tip
      g.strokeColor = colHi;
      g.lineWidth = 1.4;
      g.moveTo(tx, ty + 1);
      g.lineTo(tx, ty + 7.5);
      g.stroke();
    } else {
      // obsidian_rift: gold rune band + violet crack
      g.strokeColor = colTrim;
      g.lineWidth = 2.0;
      g.moveTo(mx - hw * 0.9, my);
      g.lineTo(mx + hw * 0.9, my);
      g.stroke();
      g.strokeColor = colGlow;
      g.lineWidth = 1.4;
      g.moveTo(bx, by + 4);
      g.lineTo(tx, ty + 3);
      g.stroke();
    }
  }

  private drawBarracksSubclassFixtures(
    frontGfx: Graphics,
    spec: TowerRenderSpec,
    hero: ReturnType<typeof getHeroTheme>,
    sub: (typeof SUBCLASS_MODULES)[keyof typeof SUBCLASS_MODULES],
    t: number,
  ): void {
    const accent = parseHex(hero.glowHex, 195);
    const pulse = 0.5 + 0.5 * Math.sin(t * 3.8);

    if (sub.barracksFixture === 'crenel_shield') {
      // HEAVY: subtle protective shield ward sigil at gate threshold
      frontGfx.strokeColor = new Color(accent.r, accent.g, accent.b, Math.round(75 + pulse * 65));
      frontGfx.lineWidth = 1.2;
      frontGfx.ellipse(0, -17, 10, 4.2);
      frontGfx.stroke();
    } else if (sub.barracksFixture === 'lance_rack' || sub.barracksFixture === 'lantern_belfry') {
      // Subtle warm glowing window/eave shimmer (zero hard geometric patches)
      frontGfx.fillColor = new Color(accent.r, accent.g, accent.b, Math.round(48 + pulse * 52));
      frontGfx.circle(-12, 4, 2.4);
      frontGfx.circle(12, 4, 2.4);
      frontGfx.fill();
    }
  }

  private drawPrismSubclassModule(
    backGfx: Graphics,
    frontGfx: Graphics,
    spec: TowerRenderSpec,
    sub: (typeof SUBCLASS_MODULES)[keyof typeof SUBCLASS_MODULES],
    charge: number,
    t: number,
  ): void {
    const cy = 21 + Math.sin(t * 3.1) * 3.0;
    if (sub.headModuleStyle === 'prism_wide_splitter') {
      // Dual flanking translucent optical splitter fins
      for (const sx of [-1, 1]) {
        const fx = sx * (13.5 - charge * 2.5);
        frontGfx.fillColor = new Color(145, 245, 255, 195);
        frontGfx.moveTo(fx, cy + 5);
        frontGfx.lineTo(fx + sx * 3.5, cy);
        frontGfx.lineTo(fx, cy - 5);
        frontGfx.lineTo(fx - sx * 2.0, cy);
        frontGfx.close();
        frontGfx.fill();
      }
    } else if (sub.headModuleStyle === 'prism_charge_coil') {
      // Supporting prism neck induction bands channeling power upward
      for (const ny of [-4, 4]) {
        frontGfx.strokeColor = new Color(120, 236, 255, 175);
        frontGfx.lineWidth = 1.6;
        frontGfx.ellipse(0, ny, 7.5, 2.5);
        frontGfx.stroke();
      }
    } else {
      // SINGLE_PRISM precision optical aiming diamond
      backGfx.strokeColor = new Color(175, 250, 255, Math.round(115 + charge * 90));
      backGfx.lineWidth = 1.2;
      backGfx.circle(0, cy, 11.5 - charge * 3);
      backGfx.stroke();
    }
  }

  private drawSuperweaponSubclassModule(
    backGfx: Graphics,
    frontGfx: Graphics,
    spec: TowerRenderSpec,
    sub: (typeof SUBCLASS_MODULES)[keyof typeof SUBCLASS_MODULES],
    t: number,
  ): void {
    if (sub.headModuleStyle === 'sw_scan_grid') {
      // Disassemble: rotating holographic cyan scan brackets
      const rot = t * 1.4;
      frontGfx.strokeColor = new Color(120, 242, 255, 165);
      frontGfx.lineWidth = 1.5;
      for (let k = 0; k < 4; k++) {
        const a = rot + k * (Math.PI / 2);
        const rx = Math.cos(a) * 19;
        const ry = 8 + Math.sin(a) * 7;
        frontGfx.moveTo(rx - 2.5, ry);
        frontGfx.lineTo(rx + 2.5, ry);
      }
      frontGfx.stroke();
    } else if (sub.headModuleStyle === 'sw_heavy_cannon') {
      // Nuke: twin thermal vent glow slats flanking the silo gantry
      const pulse = 0.5 + 0.5 * Math.sin(t * 4.2);
      frontGfx.strokeColor = new Color(255, 148, 62, Math.round(125 + pulse * 80));
      frontGfx.lineWidth = 1.8;
      for (const sx of [-1, 1]) {
        frontGfx.moveTo(sx * 14, -12);
        frontGfx.lineTo(sx * 17, -2);
      }
      frontGfx.stroke();
    } else {
      // GYRO_SINGULARITY (mind_control): dual counter-tilted psychic gyro rings
      const rot = t * 2.1;
      for (const sign of [-1, 1]) {
        const g = sign > 0 ? frontGfx : backGfx;
        g.strokeColor = new Color(224, 138, 255, 170);
        g.lineWidth = 1.4;
        g.ellipse(Math.cos(rot * sign) * 2.5, 22, 18, 6);
        g.stroke();
      }
    }
  }

  /** Layer 5: Upgrade/build VFX, level rings, Lv.4 rune cage & Lv.5 micro-weather field */
  public renderLevelEvolutionFx(
    g: Graphics,
    spec: TowerRenderSpec,
    tower: TowerInstance,
    state: GameState,
    animState: TowerAnimState,
    clock: number,
    hasLayeredArt: boolean,
    skipMatrixEvolution: boolean = false,
  ): void {
    g.clear();
    const t = clock + animState.idlePhase;
    const evo = LEVEL_EVOLUTION_CONFIG[spec.level];

    // Build drop ring
    if (animState.buildAge < 0.65) {
      const u = animState.buildAge / 0.65;
      const a = Math.round((1 - u) * 195);
      g.strokeColor = new Color(255, 224, 118, a);
      g.lineWidth = 3;
      g.ellipse(0, -28, 32 * (0.6 + 0.6 * u), 14 * (0.6 + 0.6 * u));
      g.stroke();
    }

    // Upgrade light pillar & staggered ripples
    if (animState.upgradeAge < 0.75) {
      const u = animState.upgradeAge / 0.75;
      const a = Math.round((1 - u) * 225);
      const pw = 26 + spec.level * 4;
      g.fillColor = new Color(255, 232, 132, Math.round(a * 0.44));
      g.fillRect(-pw * 0.5 * (1 - u * 0.35), -24, pw * (1 - u * 0.35), 84 + u * 42);
      g.fillColor = new Color(255, 250, 210, Math.round(a * 0.52));
      g.fillRect(-pw * 0.2 * (1 - u * 0.35), -24, pw * 0.4 * (1 - u * 0.35), 88 + u * 42);
      const ripples = spec.level >= 5 ? 3 : spec.level >= 3 ? 2 : 1;
      for (let r = 0; r < ripples; r++) {
        const ru = Math.max(0, Math.min(1, u * 1.25 - r * 0.22));
        if (ru <= 0) continue;
        g.strokeColor = new Color(255, 232, 132, Math.round((1 - ru) * 220));
        g.lineWidth = 2.8 - r * 0.4;
        g.ellipse(0, -22, 22 + ru * (36 + r * 10), 10 + ru * (16 + r * 4));
        g.stroke();
      }
    }

    if (spec.baseType === 'ELEMENT_MATRIX') {
      if (!skipMatrixEvolution) {
        this.drawMatrixEvolutionFx(g, spec, getElementTheme(spec.themeId), evo, animState, t, hasLayeredArt);
      }
    } else if (spec.baseType === 'PRISM') {
      this.drawPrismEvolutionFx(g, spec, tower, evo, animState, t, hasLayeredArt);
    } else if (spec.baseType === 'BARRACKS') {
      this.drawBarracksEvolutionFx(g, spec, getHeroTheme(spec.themeId), evo, t);
    } else {
      this.drawSuperweaponEvolutionFx(g, spec, state.activeSuperweapon, state.superweaponCooldown, evo, t);
    }
  }

  private drawMatrixEvolutionFx(
    g: Graphics,
    spec: TowerRenderSpec,
    el: ElementThemeConfig,
    evo: (typeof LEVEL_EVOLUTION_CONFIG)[1],
    s: TowerAnimState,
    t: number,
    hasLayeredArt: boolean = false,
  ): void {
    const cy = hasLayeredArt
      ? (evo.matrixCoreRaised ? 10.5 : -3.5) + Math.sin(t * 2.7) * (evo.matrixCoreRaised ? 2.6 : 0.9)
      : 4 + Math.sin(t * 2.5) * 1.4;
    const charge = s.preCharge;
    const recoilFlash = s.attackAge < 0.18 ? 1 - s.attackAge / 0.18 : 0;
    const col = parseHex(el.primaryHex, 255);
    const hi = parseHex(el.highlightHex, 255);
    const pulse = 0.5 + 0.5 * Math.sin(t * 4.0);

    // Soft core breathing halo + pixelfx crisp 4-point hot glint
    g.fillColor = new Color(col.r, col.g, col.b, Math.round(Math.min(185, evo.auraAlpha * 0.58 + pulse * 24 + charge * 75 + recoilFlash * 80)));
    g.circle(0, cy, (8.5 + spec.level * 0.85) * (1.2 + recoilFlash * 0.38));
    g.fill();
    if (spec.level >= 2 || charge > 0.08 || recoilFlash > 0) {
      const starR = 5.5 + spec.level * 1.3 + charge * 7 + recoilFlash * 9;
      g.strokeColor = new Color(255, 252, 240, Math.round(125 + pulse * 65 + charge * 65));
      g.lineWidth = 1.5;
      g.moveTo(-starR, cy);
      g.lineTo(starR, cy);
      g.moveTo(0, cy - starR * 0.85);
      g.lineTo(0, cy + starR * 0.85);
      g.stroke();
    }

    // Pillar-to-core energy conduits / jagged arcs (scaling across Lv.1~5)
    const pillarAnchors: readonly [number, number][] = [
      [-15, -6],
      [15, -6],
      [-12, 8],
      [12, 8],
    ];
    const activeConduits = spec.level >= 4 ? 4 : spec.level >= 2 ? 2 : charge > 0.15 ? 2 : 0;
    const arcStep = Math.floor(t * 10);
    for (let pi = 0; pi < activeConduits; pi++) {
      const [px, py] = pillarAnchors[pi];
      const midX = (px * 0.5) + Math.sin(arcStep * 3.1 + pi * 2.4) * (el.weatherKind === 'thundercloud' ? 5.5 : 2.2);
      const midY = (py + cy) * 0.5 + Math.cos(arcStep * 2.7 + pi) * 2.2;
      g.strokeColor = new Color(col.r, col.g, col.b, Math.round(92 + spec.level * 18 + charge * 85));
      g.lineWidth = el.weatherKind === 'thundercloud' ? 2.2 : 1.5;
      g.moveTo(px, py);
      g.lineTo(midX, midY);
      g.lineTo(0, cy);
      g.stroke();
      if (spec.level >= 3 || charge > 0.25) {
        g.strokeColor = new Color(hi.r, hi.g, hi.b, Math.round(135 + pulse * 75 + charge * 45));
        g.lineWidth = 0.9;
        g.moveTo(px, py);
        g.lineTo(midX, midY);
        g.lineTo(0, cy);
        g.stroke();
      }
    }

    // Crisp rising pixelfx elemental motes scaling Lv.1 -> Lv.5
    const moteCount = Math.min(7, 1 + spec.level);
    for (let m = 0; m < moteCount; m++) {
      const u = (t * (0.52 + spec.level * 0.08) + m / moteCount) % 1;
      const mx = Math.sin(t * 2.3 + m * 1.9) * (9 + spec.level * 1.4);
      const my = cy - 9 + u * (22 + spec.level * 3);
      const ma = Math.round(Math.sin(u * Math.PI) * 215);
      if (el.weatherKind === 'toxic_mist') {
        g.strokeColor = new Color(hi.r, hi.g, hi.b, ma);
        g.lineWidth = 1.2;
        g.circle(mx, my, 1.5 + u * 1.4);
        g.stroke();
      } else if (el.weatherKind === 'blizzard') {
        g.fillColor = new Color(hi.r, hi.g, hi.b, ma);
        g.moveTo(mx, my + 2.4);
        g.lineTo(mx + 1.8, my);
        g.lineTo(mx, my - 2.4);
        g.lineTo(mx - 1.8, my);
        g.close();
        g.fill();
      } else {
        g.fillColor = new Color(col.r, col.g, col.b, ma);
        g.fillRect(mx - 1.8, my - 1.8, 3.6, 3.6);
        g.fillColor = new Color(255, 250, 232, ma);
        g.fillRect(mx - 0.8, my - 0.8, 1.6, 1.6);
      }
    }

    // Lv.2+ soft rotating energy ring
    const drawArcSeg = (rx: number, ry: number, startRad: number, spanRad: number) => {
      g.moveTo(Math.cos(startRad) * rx, cy + Math.sin(startRad) * ry);
      for (let i = 1; i <= 8; i++) {
        const ang = startRad + (spanRad * i) / 8;
        g.lineTo(Math.cos(ang) * rx, cy + Math.sin(ang) * ry);
      }
      g.stroke();
    };
    if (evo.ringCount >= 1) {
      const rot = t * (evo.ringSpeed + charge * 3.2);
      g.strokeColor = new Color(col.r, col.g, col.b, Math.round(95 + pulse * 40 + charge * 55));
      g.lineWidth = 1.6;
      for (let k = 0; k < 3; k++) drawArcSeg(21, 7.8, rot + k * ((Math.PI * 2) / 3), (80 * Math.PI) / 180);
    }
    if (evo.ringCount >= 2) {
      const rot2 = -t * (evo.ringSpeed * 1.35 + charge * 4.0);
      g.strokeColor = new Color(hi.r, hi.g, hi.b, Math.round(115 + charge * 75 + recoilFlash * 55));
      g.lineWidth = 1.4;
      for (let k = 0; k < 2; k++) drawArcSeg(14.5 * (1 - charge * 0.3), 5.6 * (1 - charge * 0.3), rot2 + k * Math.PI, (110 * Math.PI) / 180);
    }

    // Lv.4+ 3D rune cage only for layered vector placeholder towers (skip on full hand-painted PNGs)
    if (evo.matrixRuneCage && hasLayeredArt) {
      const cageRot = t * 1.45;
      const cageR = 14.5;
      g.strokeColor = new Color(hi.r, hi.g, hi.b, Math.round(155 + pulse * 55));
      g.lineWidth = 1.25;
      const verts: Point2D[] = [];
      for (let i = 0; i < 4; i++) {
        const a = cageRot + i * (Math.PI / 2);
        verts.push({ x: Math.cos(a) * cageR, y: cy + Math.sin(a) * 5.2 });
      }
      const topPole = { x: 0, y: cy + 14.5 };
      const botPole = { x: 0, y: cy - 14.5 };
      for (let i = 0; i < 4; i++) {
        const v0 = verts[i];
        const v1 = verts[(i + 1) % 4];
        g.moveTo(v0.x, v0.y);
        g.lineTo(v1.x, v1.y);
        g.moveTo(topPole.x, topPole.y);
        g.lineTo(v0.x, v0.y);
        g.lineTo(botPole.x, botPole.y);
      }
      g.stroke();
    }

    // Lv.5: Overhead Element Micro-Weather Field
    if (evo.matrixMicroWeather) {
      const wY = cy + 20;
      const wk = el.weatherKind;
      if (wk === 'blizzard' || wk === 'gale_cyclone') {
        g.strokeColor = new Color(hi.r, hi.g, hi.b, 145);
        g.lineWidth = 1.3;
        g.ellipse(0, wY, 17, 5.2);
        g.stroke();
        for (let i = 0; i < 5; i++) {
          const u = (t * 0.8 + i * 0.2) % 1;
          const ang = t * 3.2 + i * 1.25;
          g.fillColor = new Color(hi.r, hi.g, hi.b, Math.round(Math.sin(u * Math.PI) * 225));
          g.circle(Math.cos(ang) * 16, wY + 5 - u * 18, 1.7);
          g.fill();
        }
      } else if (wk === 'thundercloud') {
        g.fillColor = new Color(78, 92, 122, 115);
        g.ellipse(-6, wY, 11, 5.5);
        g.ellipse(6, wY + 1, 10, 5.0);
        g.ellipse(0, wY + 3, 12, 5.5);
        g.fill();
        if (Math.floor(t * 10) % 3 === 0) {
          const sx = ((Math.floor(t * 17) % 3) - 1) * 7;
          g.strokeColor = new Color(220, 248, 255, 235);
          g.lineWidth = 1.5;
          g.moveTo(sx, wY - 2);
          g.lineTo(sx - 3, wY - 8);
          g.lineTo(sx + 2, wY - 14);
          g.stroke();
        }
      } else if (wk === 'toxic_mist') {
        for (let i = 0; i < 4; i++) {
          const bu = (t * 0.9 + i * 0.25) % 1;
          g.strokeColor = new Color(hi.r, hi.g, hi.b, Math.round((1 - bu) * 215));
          g.lineWidth = 1.3;
          g.circle((i - 1.5) * 7, cy + bu * 22, 1.8 + bu * 2.2);
          g.stroke();
        }
      } else if (wk === 'heat_vortex') {
        for (let i = 0; i < 5; i++) {
          const u = (t * 1.2 + i * 0.2) % 1;
          const a = t * 3.5 + i * 1.3;
          g.fillColor = new Color(255, 198, 78, Math.round((1 - u) * 230));
          g.circle(Math.cos(a) * (14 - u * 6), cy + 2 + u * 22, 1.9);
          g.fill();
        }
      } else {
        // void_maelstrom
        g.strokeColor = new Color(hi.r, hi.g, hi.b, 165);
        g.lineWidth = 1.4;
        g.ellipse(0, wY - 2, 16, 5);
        g.stroke();
        for (let i = 0; i < 5; i++) {
          const a = t * 2.6 + i * ((Math.PI * 2) / 5);
          const r = 16 * (1 - ((t * 1.1 + i * 0.2) % 1));
          g.fillColor = new Color(hi.r, hi.g, hi.b, 215);
          g.circle(Math.cos(a) * r, wY - 2 + Math.sin(a) * r * 0.35, 1.8);
          g.fill();
        }
      }
    }

    if (recoilFlash > 0) {
      const expand = 1 - recoilFlash;
      g.strokeColor = new Color(hi.r, hi.g, hi.b, Math.round(recoilFlash * 225));
      g.lineWidth = 2.4 * recoilFlash + 0.8;
      g.ellipse(0, cy, 12 + expand * 28, 5.5 + expand * 12);
      g.stroke();
    }
  }

  private drawPrismEvolutionFx(
    g: Graphics,
    spec: TowerRenderSpec,
    tower: TowerInstance,
    evo: (typeof LEVEL_EVOLUTION_CONFIG)[1],
    s: TowerAnimState,
    t: number,
    hasLayeredArt: boolean,
  ): void {
    const bob = Math.sin(t * 3.1) * 3.0;
    const feeders = tower.linkedFeeders.length;
    const charge = s.preCharge;
    const recoilFlash = s.attackAge < 0.16 ? 1 - s.attackAge / 0.16 : 0;
    const cy = 21 + bob - charge * 2.6;
    const role = tower.prismRole ?? 'idle';
    const isActive = role === 'active' || tower.isPrismMain;
    const isSupport = role === 'support';
    const netSize = tower.prismNetworkSize ?? 1;
    const pulse = 0.5 + 0.5 * Math.sin(t * 4.8);

    if (spec.level >= 3) {
      const shaftAlpha = Math.round(Math.min(235, 58 + (netSize - 1) * 14 + (isSupport ? 50 : 0) + (isActive ? 70 : 0) + charge * 90));
      g.strokeColor = new Color(72, 232, 255, Math.round(shaftAlpha * 0.45));
      g.lineWidth = 4.4 + charge * 2.0;
      g.moveTo(0, -18);
      g.lineTo(0, cy - 10);
      g.stroke();
      g.strokeColor = new Color(215, 252, 255, shaftAlpha);
      g.lineWidth = 1.6 + charge * 1.0;
      g.moveTo(0, -18);
      g.lineTo(0, cy - 10);
      g.stroke();
      for (let m = 0; m < 2; m++) {
        const u = (t * (1.25 + (isActive || isSupport ? 0.8 : 0)) + m * 0.5) % 1;
        g.fillColor = new Color(225, 255, 255, Math.round(Math.sin(u * Math.PI) * 225));
        g.circle(0, -17 + u * (cy + 7), 2.0 + charge * 0.8);
        g.fill();
      }
    }

    const drawArcSeg = (rx: number, ry: number, startRad: number, spanRad: number, steps: number) => {
      g.moveTo(Math.cos(startRad) * rx, cy + Math.sin(startRad) * ry);
      for (let i = 1; i <= steps; i++) {
        const ang = startRad + (spanRad * i) / steps;
        g.lineTo(Math.cos(ang) * rx, cy + Math.sin(ang) * ry);
      }
      g.stroke();
    };
    if (evo.ringCount >= 1) {
      const outerRot = t * (evo.ringSpeed + (isSupport || isActive ? 1.5 : 0) + charge * 3.5);
      g.strokeColor = new Color(72, 235, 255, Math.round(115 + pulse * 50 + charge * 70));
      g.lineWidth = 2.0;
      for (let k = 0; k < 3; k++) drawArcSeg(22 + feeders * 1.1, 8.5, outerRot + k * ((Math.PI * 2) / 3), (80 * Math.PI) / 180, 8);
    }
    if (evo.ringCount >= 2) {
      const innerScale = 1 - charge * 0.35;
      const innerRot = -t * (evo.ringSpeed * 1.35 + (isSupport || isActive ? 1.8 : 0) + charge * 4.2);
      g.strokeColor = new Color(210, 252, 255, Math.round(145 + charge * 90 + recoilFlash * 60));
      g.lineWidth = 1.6;
      for (let k = 0; k < 2; k++) drawArcSeg((14.5 + feeders * 0.6) * innerScale, 5.8 * innerScale, innerRot + k * Math.PI, (110 * Math.PI) / 180, 10);
    }

    if (evo.arcFlash && (Math.floor(t * 6) % 3 === 0 || charge > 0.1)) {
      const step = Math.floor(t * 10);
      const a0 = ((step * 83) % 628) / 100;
      const a1 = a0 + 1.9;
      g.strokeColor = new Color(180, 248, 255, 200);
      g.lineWidth = 1.4;
      g.moveTo(Math.cos(a0) * 16, cy + Math.sin(a0) * 8);
      g.lineTo(Math.cos(a0 + 0.8) * 7, cy + Math.sin(a0 + 0.8) * 4);
      g.lineTo(Math.cos(a1) * 16, cy + Math.sin(a1) * 8);
      g.stroke();
    }

    const satCount = spec.level >= 5 ? 3 : spec.level >= 4 ? 2 : 0;
    if (satCount > 0) {
      const mirrorRx = 19 * (1 - charge * 0.3);
      const mirrorRy = 7.8 * (1 - charge * 0.3);
      const mirrorRot = t * (2.2 + charge * 3.2);
      for (let i = 0; i < satCount; i++) {
        const a = mirrorRot + i * ((Math.PI * 2) / satCount);
        const nx = Math.cos(a) * mirrorRx;
        const ny = cy + Math.sin(a) * mirrorRy;
        g.strokeColor = new Color(135, 245, 255, Math.round(120 + charge * 110 + recoilFlash * 100));
        g.lineWidth = 1.2 + charge * 1.1;
        g.moveTo(nx, ny);
        g.lineTo(0, cy);
        g.stroke();
        g.fillColor = new Color(225, 255, 255, 235);
        g.moveTo(nx, ny + 3.8);
        g.lineTo(nx + 3.0, ny);
        g.lineTo(nx, ny - 3.8);
        g.lineTo(nx - 3.0, ny);
        g.close();
        g.fill();
      }
    }

    const radius = (8.2 + feeders * 1.0) * (1 - charge * 0.14);
    g.fillColor = new Color(112, 245, 255, Math.round(Math.min(220, evo.auraAlpha + feeders * 16 + pulse * 26 + charge * 85 + recoilFlash * 90)));
    g.circle(0, cy, radius * (1.55 + recoilFlash * 0.45));
    g.fill();

    if (spec.level >= 2 || charge > 0.05 || recoilFlash > 0) {
      const flareLen = (8 + spec.level * 1.6 + feeders * 1.8 + charge * 12 + recoilFlash * 16) * (isActive ? 1.18 : 1);
      g.strokeColor = new Color(235, 255, 255, Math.round(135 + pulse * 55 + charge * 60));
      g.lineWidth = 1.5 + charge * 1.1;
      g.moveTo(-flareLen, cy);
      g.lineTo(flareLen, cy);
      g.moveTo(0, cy - flareLen * 0.85);
      g.lineTo(0, cy + flareLen * 0.85);
      g.stroke();
    }

    if (recoilFlash > 0) {
      const expand = 1 - recoilFlash;
      g.strokeColor = new Color(195, 252, 255, Math.round(recoilFlash * 225));
      g.lineWidth = 2.4 * recoilFlash + 0.8;
      g.ellipse(0, cy, 12 + expand * 28, 5.5 + expand * 12);
      g.stroke();
    }

    if (!hasLayeredArt) {
      g.fillColor = tower.isPrismMain ? new Color(165, 252, 255, 245) : new Color(115, 224, 248, 230);
      g.moveTo(0, cy + radius * 1.35);
      g.lineTo(radius * 0.85, cy);
      g.lineTo(0, cy - radius * 1.1);
      g.lineTo(-radius * 0.85, cy);
      g.close();
      g.fill();
    }
  }

  private drawBarracksEvolutionFx(
    g: Graphics,
    spec: TowerRenderSpec,
    hero: ReturnType<typeof getHeroTheme>,
    evo: (typeof LEVEL_EVOLUTION_CONFIG)[1],
    t: number,
  ): void {
    const themeCol = parseHex(hero.primaryHex, 255);
    const lanternCol = mixColor(themeCol, new Color(255, 236, 175, 255), 0.35, 255);
    const flickL = 0.5 + 0.5 * Math.sin(t * 14.5);
    const flickR = 0.5 + 0.5 * Math.cos(t * 13.0 + 1.1);

    for (const [tx, fl] of [[-11, flickL], [11, flickR]] as const) {
      g.fillColor = new Color(lanternCol.r, lanternCol.g, lanternCol.b, Math.round(68 + 62 * fl));
      g.circle(tx, -14, 3.8 + fl * 1.4);
      g.fill();
      g.fillColor = new Color(255, 244, 210, Math.round(145 + 65 * fl));
      g.circle(tx, -14, 1.8);
      g.fill();
    }

    if (hero.idleParticleKind === 'chimney_smoke') {
      for (let i = 0; i < 2; i++) {
        const u = (t * 0.6 + i * 0.5) % 1;
        g.fillColor = new Color(235, 224, 208, Math.round((1 - u) * 95));
        g.circle(-20 + Math.sin(t * 2.4 + i) * 3, 25 + u * 20, 2.8 + u * 3.6);
        g.fill();
      }
    } else if (hero.idleParticleKind === 'star_mote') {
      for (let i = 0; i < 2; i++) {
        const a = t * 2.1 + i * Math.PI;
        g.fillColor = new Color(230, 205, 255, 195);
        g.circle(Math.cos(a) * 14, 25 + Math.sin(a) * 4, 1.8);
        g.fill();
      }
    } else if (hero.idleParticleKind === 'frost_drift') {
      for (let i = 0; i < 2; i++) {
        const u = (t * 0.5 + i * 0.5) % 1;
        g.fillColor = new Color(210, 248, 255, Math.round(Math.sin(u * Math.PI) * 185));
        g.circle(-16 + i * 32 + Math.sin(t * 3 + i) * 3, 18 - u * 24, 1.7);
        g.fill();
      }
    }

    if (spec.level >= 3) {
      for (let i = 0; i < 3; i++) {
        const u = (t * 1.15 + i * 0.33) % 1;
        g.fillColor = new Color(lanternCol.r, lanternCol.g, lanternCol.b, Math.round((1 - u) * 225));
        g.circle((i - 1) * 11 + Math.sin(t * 4.5 + i * 2) * 2.5, -18 + u * 20, 1.6 + (1 - u) * 0.9);
        g.fill();
      }
    }

    if (spec.level >= 4) {
      const pulse = 0.5 + 0.5 * Math.sin(t * 2.8);
      g.fillColor = new Color(themeCol.r, themeCol.g, themeCol.b, Math.round(evo.auraAlpha * 0.24 + pulse * 18));
      g.ellipse(0, 2, 26, 20);
      g.fill();
      for (let i = 0; i < evo.sparkCount; i++) {
        const u = (t * 0.5 + i / evo.sparkCount) % 1;
        g.fillColor = new Color(
          Math.min(255, themeCol.r + 75),
          Math.min(255, themeCol.g + 75),
          Math.min(255, themeCol.b + 55),
          Math.round(Math.sin(u * Math.PI) * 215),
        );
        g.circle(Math.sin(t * 1.6 + i * 2.1) * 24, 26 - u * 50, 1.8);
        g.fill();
      }
    }
  }

  private drawSuperweaponEvolutionFx(
    g: Graphics,
    spec: TowerRenderSpec,
    swType: SuperweaponType,
    cooldown: number,
    evo: (typeof LEVEL_EVOLUTION_CONFIG)[1],
    t: number,
  ): void {
    const ready = cooldown <= 0;
    const coreY = swType === 'mind_control' ? 22 : swType === 'nuke' ? -10 : -13;
    const themeCol =
      swType === 'nuke'
        ? new Color(255, 148, 62, 255)
        : swType === 'mind_control'
          ? new Color(224, 128, 255, 255)
          : new Color(120, 240, 255, 255);

    const ringSpeed = (ready ? 1.45 : 0.55) * evo.ringSpeed;
    const drawArc = (rx: number, ry: number, startRad: number, spanRad: number) => {
      g.moveTo(Math.cos(startRad) * rx, coreY + Math.sin(startRad) * ry);
      for (let i = 1; i <= 8; i++) {
        const ang = startRad + (spanRad * i) / 8;
        g.lineTo(Math.cos(ang) * rx, coreY + Math.sin(ang) * ry);
      }
      g.stroke();
    };
    g.strokeColor = new Color(themeCol.r, themeCol.g, themeCol.b, ready ? 215 : 115);
    g.lineWidth = 1.8;
    for (let k = 0; k < 2; k++) drawArc(20, 8, t * ringSpeed + k * Math.PI, Math.PI * 0.65);
    if (evo.ringCount >= 2) {
      g.strokeColor = new Color(255, 232, 145, ready ? 220 : 105);
      g.lineWidth = 1.5;
      for (let k = 0; k < 2; k++) drawArc(13, 5.5, -t * ringSpeed * 1.3 + k * Math.PI, Math.PI * 0.65);
    }

    // Lv.4~5 vertical positioning beacon light pillar + rising pixel sparks when Ready
    if (ready && spec.level >= 4) {
      const pulse = 0.5 + 0.5 * Math.sin(t * 4.8);
      const beamH = spec.level >= 5 ? 116 : 84;
      const outerW = spec.level >= 5 ? 14 : 11;
      g.fillColor = new Color(themeCol.r, themeCol.g, themeCol.b, Math.round(48 + pulse * 36));
      g.fillRect(-outerW * 0.5, coreY, outerW, beamH);
      g.fillColor = new Color(255, 250, 224, Math.round(115 + pulse * 65));
      g.fillRect(-2.0, coreY, 4.0, beamH + 6);
      // Rising beacon pixel glints
      const moteN = spec.level >= 5 ? 5 : 3;
      for (let m = 0; m < moteN; m++) {
        const mu = (t * 1.15 + m / moteN) % 1;
        const mx = Math.sin(t * 3.2 + m * 2.1) * (outerW * 0.65);
        const my = coreY + mu * beamH;
        g.fillColor = new Color(255, 252, 232, Math.round(Math.sin(mu * Math.PI) * 235));
        g.fillRect(mx - 1.5, my - 1.5, 3.0, 3.0);
      }
    }

    if (ready) {
      const u = (t * 0.85) % 1;
      const rx = 20 + u * 26;
      g.strokeColor = new Color(themeCol.r, themeCol.g, themeCol.b, Math.round((1 - u) * 220));
      g.lineWidth = 2.4;
      g.ellipse(0, -18, rx, rx * 0.76 * 0.55);
      g.stroke();
      // Ready 4-point pixel spark crest
      const cr = 6.5 + 2.5 * Math.sin(t * 7.2);
      g.strokeColor = new Color(255, 250, 220, 235);
      g.lineWidth = 1.6;
      g.moveTo(-cr, coreY);
      g.lineTo(cr, coreY);
      g.moveTo(0, coreY - cr);
      g.lineTo(0, coreY + cr);
      g.stroke();
    }
  }
}
