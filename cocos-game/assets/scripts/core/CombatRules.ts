import { ConfigStore } from '../config/ConfigStore';
import {
  BalanceConfig,
  DamageType,
  EnemyConfig,
  HeroProgressionConfig,
  TowerInstance,
} from '../config/GameTypes';
import { clamp, dist } from './MathUtils';

export interface DamageModifiers {
  damageType?: DamageType;
  armor: number;
  armorShred: number;
  magicResist?: number;
  darkMarked: boolean;
  commanderMarked: boolean;
  ignoreArmor?: boolean;
  critRate?: number;
  critDamage?: number;
}

export interface DamageResult {
  damage: number;
  isCrit: boolean;
}

/**
 * Computes final damage and critical strike outcome:
 * - Physical attacks mitigate via `armor - armorShred`
 * - Magic attacks mitigate via `magicResist`
 * - Crit rolls apply `critDamage` multiplier when `rng() < critRate`
 * - Amplification marks (`darkMarked`, `commanderMarked`) apply from BalanceConfig
 */
export function calculateDamageDetailed(
  rawDamage: number,
  mods: DamageModifiers,
  balance: BalanceConfig = ConfigStore.balance,
  rng: () => number = Math.random,
): DamageResult {
  const dmgType = mods.damageType ?? 'physical';
  let mitigation = 0;
  if (!mods.ignoreArmor) {
    if (dmgType === 'magic') {
      mitigation = clamp(
        mods.magicResist ?? 0,
        0,
        balance.combat.maxEffectiveMagicResist,
      );
    } else {
      mitigation = clamp(
        mods.armor - mods.armorShred,
        0,
        balance.combat.maxEffectiveArmor,
      );
    }
  }

  let dmg = rawDamage * (1 - mitigation);
  const isCrit =
    mods.critRate !== undefined &&
    mods.critRate > 0 &&
    rng() < mods.critRate;
  if (isCrit) {
    dmg *= mods.critDamage ?? 1.5;
  }
  if (mods.darkMarked) {
    dmg *= balance.combat.darkMarkDamageMultiplier;
  }
  if (mods.commanderMarked) {
    dmg *= balance.combat.commanderMarkDamageMultiplier;
  }
  return {
    damage: Math.max(1, Math.round(dmg)),
    isCrit,
  };
}

export function calculateDamage(
  rawDamage: number,
  mods: DamageModifiers,
  balance: BalanceConfig = ConfigStore.balance,
): number {
  return calculateDamageDetailed(rawDamage, mods, balance, () => 1).damage;
}

export function xpRequiredForLevel(
  level: number,
  progression: HeroProgressionConfig = ConfigStore.balance.heroProgression,
): number {
  if (level >= progression.maxLevel) {
    return 0;
  }
  return Math.round(
    progression.baseXpToNext *
      Math.pow(progression.xpGrowthFactor, Math.max(0, level - 1)),
  );
}

export interface PrismLinkAssignment {
  mainToFeeders: Record<string, string[]>;
  feederToMain: Record<string, string>;
  multipliers: Record<string, number>;
}

/**
 * Resolves single-direction "one main tower, multiple feeders" links for Prism
 * towers. Each feeder can power at most one main tower per cycle so cyclic
 * double-amplification never happens.
 */
export function computePrismLinks(
  towers: TowerInstance[],
  linkRange: number = ConfigStore.balance.prism.linkRange,
  feederBonus: number = ConfigStore.balance.prism.feederBonus,
  maxFeeders: number = ConfigStore.balance.prism.maxFeeders,
): PrismLinkAssignment {
  const prisms = towers.filter((t) => t.facility === 'prism');
  const mainToFeeders: Record<string, string[]> = {};
  const feederToMain: Record<string, string> = {};
  const multipliers: Record<string, number> = {};

  if (prisms.length === 0) {
    return { mainToFeeders, feederToMain, multipliers };
  }

  let mains = prisms.filter((t) => t.isPrismMain);
  if (mains.length === 0) {
    const sorted = [...prisms].sort(
      (a, b) => b.level - a.level || a.slotId.localeCompare(b.slotId),
    );
    mains = [sorted[0]];
  }

  for (const m of mains) {
    mainToFeeders[m.slotId] = [];
  }

  const nonMains = prisms.filter(
    (t) => !mains.some((m) => m.slotId === t.slotId),
  );

  for (const candidate of nonMains) {
    let bestMain: TowerInstance | null = null;
    let bestDist = Number.POSITIVE_INFINITY;

    for (const m of mains) {
      if (mainToFeeders[m.slotId].length >= maxFeeders) {
        continue;
      }
      const d = dist(candidate.x, candidate.y, m.x, m.y);
      if (d <= linkRange && d < bestDist) {
        bestDist = d;
        bestMain = m;
      }
    }

    if (bestMain) {
      feederToMain[candidate.slotId] = bestMain.slotId;
      mainToFeeders[bestMain.slotId].push(candidate.slotId);
    }
  }

  for (const p of prisms) {
    const feeders = mainToFeeders[p.slotId];
    if (feeders) {
      multipliers[p.slotId] = 1 + feeders.reduce((sum, id) => {
        const level = prisms.find(t => t.slotId === id)?.level ?? 1;
        return sum + feederBonus * (1 + (level - 1) * 0.4);
      }, 0);
    } else if (feederToMain[p.slotId]) {
      multipliers[p.slotId] = 0;
    } else {
      multipliers[p.slotId] = 1;
      mainToFeeders[p.slotId] = [];
    }
  }

  return { mainToFeeders, feederToMain, multipliers };
}

export interface MindControlStats {
  maxHp: number;
  hp: number;
  attack: number;
  armor: number;
  moveSpeed: number;
  attackInterval: number;
}

export function computeMindControlStats(
  enemyCfg: EnemyConfig,
  balance: BalanceConfig = ConfigStore.balance,
): MindControlStats {
  const mc = balance.superweapons.mind_control;
  const maxHp = Math.round(enemyCfg.maxHp * mc.statMultiplier);
  return {
    maxHp,
    hp: maxHp,
    attack: Math.round(enemyCfg.attack * mc.statMultiplier),
    armor: clamp(enemyCfg.armor * mc.statMultiplier, 0, mc.armorCap),
    moveSpeed: Math.min(
      Math.round(enemyCfg.moveSpeed * mc.statMultiplier),
      mc.speedCap,
    ),
    attackInterval: Math.max(
      mc.minAttackInterval,
      enemyCfg.attackInterval / mc.statMultiplier,
    ),
  };
}

export interface SuperGiantStats {
  maxHp: number;
  hp: number;
  attack: number;
  armor: number;
  moveSpeed: number;
  attackInterval: number;
}

export function computeDisassembleGiantStats(
  absorbedConfigs: EnemyConfig[],
  balance: BalanceConfig = ConfigStore.balance,
): SuperGiantStats {
  const dis = balance.superweapons.disassemble;
  let maxHp = 0;
  let attack = 0;
  let armor = 0;
  for (const cfg of absorbedConfigs) {
    maxHp += cfg.maxHp;
    attack += cfg.attack;
    armor += cfg.armor;
  }
  return {
    maxHp,
    hp: maxHp,
    attack: Math.max(dis.giantMinAttack, attack),
    armor: clamp(armor, 0, dis.armorCap),
    moveSpeed: dis.giantMoveSpeed,
    attackInterval: dis.giantAttackInterval,
  };
}
