import { FacilityType } from './GameTypes';

export const TOWER_LEVEL_SCALES = [1.0, 1.04, 1.08, 1.12, 1.16] as const;

export interface RankPipTier {
  name: string;
  fillHex: string;
  rimHex: string;
  glow: boolean;
  shimmer?: boolean;
}

export const RANK_PIP_TIERS: readonly [RankPipTier, RankPipTier, RankPipTier, RankPipTier, RankPipTier] = [
  { name: '古铜', fillHex: '#C6834D', rimHex: '#58361E', glow: false },
  { name: '亮银', fillHex: '#DCE7F2', rimHex: '#4A5666', glow: false },
  { name: '冰蓝', fillHex: '#6CE4FF', rimHex: '#204C66', glow: false },
  { name: '紫金', fillHex: '#C78BFF', rimHex: '#F2C65A', glow: true },
  { name: '流光金', fillHex: '#FFE66B', rimHex: '#FFF8D6', glow: true, shimmer: true },
];

export interface TowerIdleVisualConfig {
  ringCount: number;
  ringSpeed: number;
  satelliteCount: number;
  sparkCount: number;
  auraAlpha: number;
  groundSigil: boolean;
  groundLink: boolean;
  stoneGlow: boolean;
  arcFlash: boolean;
  brazierSparks: boolean;
  goldDust: boolean;
  beaconPillar: boolean;
  floatingCore: boolean;
  orbitRunes: boolean;
}

export interface TowerAttackVisualConfig {
  projectileScale: number;
  helixTrail: boolean;
  beamWidthBonus: number;
  linkPulseCount: number;
  linkSpiral: boolean;
  chromaticEdge: boolean;
  refractionGlow: boolean;
  runeStampRadius: number;
  groundResidue: boolean;
  novaBurst: boolean;
  meleeSlash: boolean;
  chargeGhost: boolean;
  blockSparks: boolean;
  summonGoldFlash: boolean;
  eliteShockwave: boolean;
}

export interface TowerUpgradeVisualConfig {
  pillarWidth: number;
  rippleCount: number;
  shakeIntensity: number;
  shakeDuration: number;
}

export interface SuperweaponVisualConfig {
  shockwaveLayers: number;
  particleMultiplier: number;
  shakeIntensity: number;
  shakeDuration: number;
  edgeDimDuration: number;
}

export interface TowerLevelVisualConfig {
  level: 1 | 2 | 3 | 4 | 5;
  scale: number;
  preChargeSec: number;
  recoilStrength: number;
  idle: TowerIdleVisualConfig;
  attack: TowerAttackVisualConfig;
  upgrade: TowerUpgradeVisualConfig;
  superweapon: SuperweaponVisualConfig;
}

const DEFAULT_SW: SuperweaponVisualConfig = {
  shockwaveLayers: 1,
  particleMultiplier: 1,
  shakeIntensity: 0,
  shakeDuration: 0,
  edgeDimDuration: 0,
};

export const TOWER_VISUAL_CONFIG: Record<
  FacilityType,
  readonly [
    TowerLevelVisualConfig,
    TowerLevelVisualConfig,
    TowerLevelVisualConfig,
    TowerLevelVisualConfig,
    TowerLevelVisualConfig,
  ]
> = {
  barracks: [
    {
      level: 1,
      scale: TOWER_LEVEL_SCALES[0],
      preChargeSec: 0,
      recoilStrength: 0,
      idle: {
        ringCount: 0, ringSpeed: 0, satelliteCount: 0, sparkCount: 1, auraAlpha: 38,
        groundSigil: false, groundLink: false, stoneGlow: false, arcFlash: false,
        brazierSparks: false, goldDust: false, beaconPillar: false, floatingCore: false, orbitRunes: false,
      },
      attack: {
        projectileScale: 1, helixTrail: false, beamWidthBonus: 0, linkPulseCount: 0, linkSpiral: false,
        chromaticEdge: false, refractionGlow: false, runeStampRadius: 0, groundResidue: false, novaBurst: false,
        meleeSlash: false, chargeGhost: false, blockSparks: false, summonGoldFlash: false, eliteShockwave: false,
      },
      upgrade: { pillarWidth: 26, rippleCount: 1, shakeIntensity: 0, shakeDuration: 0 },
      superweapon: DEFAULT_SW,
    },
    {
      level: 2,
      scale: TOWER_LEVEL_SCALES[1],
      preChargeSec: 0,
      recoilStrength: 0,
      idle: {
        ringCount: 0, ringSpeed: 0, satelliteCount: 0, sparkCount: 2, auraAlpha: 48,
        groundSigil: false, groundLink: false, stoneGlow: false, arcFlash: false,
        brazierSparks: false, goldDust: false, beaconPillar: false, floatingCore: false, orbitRunes: false,
      },
      attack: {
        projectileScale: 1, helixTrail: false, beamWidthBonus: 0, linkPulseCount: 0, linkSpiral: false,
        chromaticEdge: false, refractionGlow: false, runeStampRadius: 0, groundResidue: false, novaBurst: false,
        meleeSlash: false, chargeGhost: false, blockSparks: false, summonGoldFlash: false, eliteShockwave: false,
      },
      upgrade: { pillarWidth: 30, rippleCount: 1, shakeIntensity: 0, shakeDuration: 0 },
      superweapon: DEFAULT_SW,
    },
    {
      level: 3,
      scale: TOWER_LEVEL_SCALES[2],
      preChargeSec: 0,
      recoilStrength: 0,
      idle: {
        ringCount: 0, ringSpeed: 0, satelliteCount: 0, sparkCount: 3, auraAlpha: 64,
        groundSigil: false, groundLink: false, stoneGlow: false, arcFlash: false,
        brazierSparks: true, goldDust: false, beaconPillar: false, floatingCore: false, orbitRunes: false,
      },
      attack: {
        projectileScale: 1, helixTrail: false, beamWidthBonus: 0, linkPulseCount: 0, linkSpiral: false,
        chromaticEdge: false, refractionGlow: false, runeStampRadius: 0, groundResidue: false, novaBurst: false,
        meleeSlash: true, chargeGhost: false, blockSparks: false, summonGoldFlash: false, eliteShockwave: false,
      },
      upgrade: { pillarWidth: 34, rippleCount: 2, shakeIntensity: 0, shakeDuration: 0 },
      superweapon: DEFAULT_SW,
    },
    {
      level: 4,
      scale: TOWER_LEVEL_SCALES[3],
      preChargeSec: 0,
      recoilStrength: 0,
      idle: {
        ringCount: 1, ringSpeed: 1.4, satelliteCount: 0, sparkCount: 4, auraAlpha: 82,
        groundSigil: false, groundLink: false, stoneGlow: false, arcFlash: false,
        brazierSparks: true, goldDust: true, beaconPillar: false, floatingCore: false, orbitRunes: false,
      },
      attack: {
        projectileScale: 1, helixTrail: false, beamWidthBonus: 0, linkPulseCount: 0, linkSpiral: false,
        chromaticEdge: false, refractionGlow: false, runeStampRadius: 0, groundResidue: false, novaBurst: false,
        meleeSlash: true, chargeGhost: true, blockSparks: true, summonGoldFlash: false, eliteShockwave: false,
      },
      upgrade: { pillarWidth: 38, rippleCount: 2, shakeIntensity: 0, shakeDuration: 0 },
      superweapon: DEFAULT_SW,
    },
    {
      level: 5,
      scale: TOWER_LEVEL_SCALES[4],
      preChargeSec: 0,
      recoilStrength: 0,
      idle: {
        ringCount: 1, ringSpeed: 1.9, satelliteCount: 0, sparkCount: 6, auraAlpha: 108,
        groundSigil: true, groundLink: false, stoneGlow: false, arcFlash: false,
        brazierSparks: true, goldDust: true, beaconPillar: false, floatingCore: false, orbitRunes: false,
      },
      attack: {
        projectileScale: 1, helixTrail: false, beamWidthBonus: 0, linkPulseCount: 0, linkSpiral: false,
        chromaticEdge: false, refractionGlow: false, runeStampRadius: 0, groundResidue: false, novaBurst: false,
        meleeSlash: true, chargeGhost: true, blockSparks: true, summonGoldFlash: true, eliteShockwave: true,
      },
      upgrade: { pillarWidth: 44, rippleCount: 3, shakeIntensity: 4.5, shakeDuration: 0.16 },
      superweapon: DEFAULT_SW,
    },
  ],
  prism: [
    {
      level: 1,
      scale: TOWER_LEVEL_SCALES[0],
      preChargeSec: 0.06,
      recoilStrength: 0.85,
      idle: {
        ringCount: 0, ringSpeed: 1.2, satelliteCount: 0, sparkCount: 0, auraAlpha: 48,
        groundSigil: false, groundLink: false, stoneGlow: false, arcFlash: false,
        brazierSparks: false, goldDust: false, beaconPillar: false, floatingCore: false, orbitRunes: false,
      },
      attack: {
        projectileScale: 1, helixTrail: false, beamWidthBonus: 0, linkPulseCount: 1, linkSpiral: false,
        chromaticEdge: false, refractionGlow: false, runeStampRadius: 0, groundResidue: false, novaBurst: false,
        meleeSlash: false, chargeGhost: false, blockSparks: false, summonGoldFlash: false, eliteShockwave: false,
      },
      upgrade: { pillarWidth: 28, rippleCount: 1, shakeIntensity: 0, shakeDuration: 0 },
      superweapon: DEFAULT_SW,
    },
    {
      level: 2,
      scale: TOWER_LEVEL_SCALES[1],
      preChargeSec: 0.06,
      recoilStrength: 0.95,
      idle: {
        ringCount: 1, ringSpeed: 1.8, satelliteCount: 0, sparkCount: 1, auraAlpha: 64,
        groundSigil: false, groundLink: false, stoneGlow: false, arcFlash: false,
        brazierSparks: false, goldDust: false, beaconPillar: false, floatingCore: false, orbitRunes: false,
      },
      attack: {
        projectileScale: 1.05, helixTrail: false, beamWidthBonus: 0.9, linkPulseCount: 1, linkSpiral: false,
        chromaticEdge: false, refractionGlow: false, runeStampRadius: 0, groundResidue: false, novaBurst: false,
        meleeSlash: false, chargeGhost: false, blockSparks: false, summonGoldFlash: false, eliteShockwave: false,
      },
      upgrade: { pillarWidth: 32, rippleCount: 1, shakeIntensity: 0, shakeDuration: 0 },
      superweapon: DEFAULT_SW,
    },
    {
      level: 3,
      scale: TOWER_LEVEL_SCALES[2],
      preChargeSec: 0.06,
      recoilStrength: 1.05,
      idle: {
        ringCount: 2, ringSpeed: 2.3, satelliteCount: 0, sparkCount: 2, auraAlpha: 82,
        groundSigil: false, groundLink: false, stoneGlow: true, arcFlash: false,
        brazierSparks: false, goldDust: false, beaconPillar: false, floatingCore: false, orbitRunes: false,
      },
      attack: {
        projectileScale: 1.1, helixTrail: false, beamWidthBonus: 1.8, linkPulseCount: 2, linkSpiral: false,
        chromaticEdge: false, refractionGlow: false, runeStampRadius: 0, groundResidue: false, novaBurst: false,
        meleeSlash: false, chargeGhost: false, blockSparks: false, summonGoldFlash: false, eliteShockwave: false,
      },
      upgrade: { pillarWidth: 36, rippleCount: 2, shakeIntensity: 0, shakeDuration: 0 },
      superweapon: DEFAULT_SW,
    },
    {
      level: 4,
      scale: TOWER_LEVEL_SCALES[3],
      preChargeSec: 0.06,
      recoilStrength: 1.15,
      idle: {
        ringCount: 2, ringSpeed: 2.8, satelliteCount: 2, sparkCount: 3, auraAlpha: 102,
        groundSigil: false, groundLink: false, stoneGlow: true, arcFlash: true,
        brazierSparks: false, goldDust: false, beaconPillar: false, floatingCore: true, orbitRunes: false,
      },
      attack: {
        projectileScale: 1.16, helixTrail: false, beamWidthBonus: 2.8, linkPulseCount: 3, linkSpiral: true,
        chromaticEdge: false, refractionGlow: false, runeStampRadius: 0, groundResidue: false, novaBurst: false,
        meleeSlash: false, chargeGhost: false, blockSparks: false, summonGoldFlash: false, eliteShockwave: false,
      },
      upgrade: { pillarWidth: 40, rippleCount: 2, shakeIntensity: 0, shakeDuration: 0 },
      superweapon: DEFAULT_SW,
    },
    {
      level: 5,
      scale: TOWER_LEVEL_SCALES[4],
      preChargeSec: 0.08,
      recoilStrength: 1.28,
      idle: {
        ringCount: 2, ringSpeed: 3.4, satelliteCount: 3, sparkCount: 4, auraAlpha: 126,
        groundSigil: true, groundLink: false, stoneGlow: true, arcFlash: true,
        brazierSparks: false, goldDust: false, beaconPillar: false, floatingCore: true, orbitRunes: false,
      },
      attack: {
        projectileScale: 1.24, helixTrail: false, beamWidthBonus: 4.0, linkPulseCount: 4, linkSpiral: true,
        chromaticEdge: true, refractionGlow: true, runeStampRadius: 0, groundResidue: false, novaBurst: false,
        meleeSlash: false, chargeGhost: false, blockSparks: false, summonGoldFlash: false, eliteShockwave: false,
      },
      upgrade: { pillarWidth: 46, rippleCount: 3, shakeIntensity: 4.8, shakeDuration: 0.18 },
      superweapon: DEFAULT_SW,
    },
  ],
  matrix: [
    {
      level: 1,
      scale: TOWER_LEVEL_SCALES[0],
      preChargeSec: 0.06,
      recoilStrength: 0.85,
      idle: {
        ringCount: 0, ringSpeed: 1.4, satelliteCount: 0, sparkCount: 1, auraAlpha: 62,
        groundSigil: false, groundLink: false, stoneGlow: true, arcFlash: false,
        brazierSparks: false, goldDust: false, beaconPillar: false, floatingCore: false, orbitRunes: false,
      },
      attack: {
        projectileScale: 1.0, helixTrail: false, beamWidthBonus: 0, linkPulseCount: 0, linkSpiral: false,
        chromaticEdge: false, refractionGlow: false, runeStampRadius: 0, groundResidue: false, novaBurst: false,
        meleeSlash: false, chargeGhost: false, blockSparks: false, summonGoldFlash: false, eliteShockwave: false,
      },
      upgrade: { pillarWidth: 28, rippleCount: 1, shakeIntensity: 0, shakeDuration: 0 },
      superweapon: DEFAULT_SW,
    },
    {
      level: 2,
      scale: TOWER_LEVEL_SCALES[1],
      preChargeSec: 0.06,
      recoilStrength: 0.95,
      idle: {
        ringCount: 1, ringSpeed: 1.9, satelliteCount: 0, sparkCount: 2, auraAlpha: 78,
        groundSigil: false, groundLink: true, stoneGlow: true, arcFlash: false,
        brazierSparks: false, goldDust: false, beaconPillar: false, floatingCore: false, orbitRunes: false,
      },
      attack: {
        projectileScale: 1.08, helixTrail: false, beamWidthBonus: 0, linkPulseCount: 0, linkSpiral: false,
        chromaticEdge: false, refractionGlow: false, runeStampRadius: 0, groundResidue: false, novaBurst: false,
        meleeSlash: false, chargeGhost: false, blockSparks: false, summonGoldFlash: false, eliteShockwave: false,
      },
      upgrade: { pillarWidth: 32, rippleCount: 1, shakeIntensity: 0, shakeDuration: 0 },
      superweapon: DEFAULT_SW,
    },
    {
      level: 3,
      scale: TOWER_LEVEL_SCALES[2],
      preChargeSec: 0.06,
      recoilStrength: 1.08,
      idle: {
        ringCount: 2, ringSpeed: 2.4, satelliteCount: 2, sparkCount: 3, auraAlpha: 96,
        groundSigil: false, groundLink: true, stoneGlow: true, arcFlash: false,
        brazierSparks: false, goldDust: false, beaconPillar: false, floatingCore: true, orbitRunes: false,
      },
      attack: {
        projectileScale: 1.16, helixTrail: false, beamWidthBonus: 0, linkPulseCount: 0, linkSpiral: false,
        chromaticEdge: false, refractionGlow: false, runeStampRadius: 22, groundResidue: false, novaBurst: false,
        meleeSlash: false, chargeGhost: false, blockSparks: false, summonGoldFlash: false, eliteShockwave: false,
      },
      upgrade: { pillarWidth: 36, rippleCount: 2, shakeIntensity: 0, shakeDuration: 0 },
      superweapon: DEFAULT_SW,
    },
    {
      level: 4,
      scale: TOWER_LEVEL_SCALES[3],
      preChargeSec: 0.06,
      recoilStrength: 1.18,
      idle: {
        ringCount: 2, ringSpeed: 2.9, satelliteCount: 3, sparkCount: 4, auraAlpha: 118,
        groundSigil: false, groundLink: true, stoneGlow: true, arcFlash: true,
        brazierSparks: false, goldDust: false, beaconPillar: false, floatingCore: true, orbitRunes: true,
      },
      attack: {
        projectileScale: 1.24, helixTrail: true, beamWidthBonus: 0, linkPulseCount: 0, linkSpiral: false,
        chromaticEdge: false, refractionGlow: false, runeStampRadius: 28, groundResidue: true, novaBurst: false,
        meleeSlash: false, chargeGhost: false, blockSparks: false, summonGoldFlash: false, eliteShockwave: false,
      },
      upgrade: { pillarWidth: 40, rippleCount: 2, shakeIntensity: 0, shakeDuration: 0 },
      superweapon: DEFAULT_SW,
    },
    {
      level: 5,
      scale: TOWER_LEVEL_SCALES[4],
      preChargeSec: 0.08,
      recoilStrength: 1.3,
      idle: {
        ringCount: 2, ringSpeed: 3.5, satelliteCount: 4, sparkCount: 6, auraAlpha: 138,
        groundSigil: true, groundLink: true, stoneGlow: true, arcFlash: true,
        brazierSparks: false, goldDust: false, beaconPillar: false, floatingCore: true, orbitRunes: true,
      },
      attack: {
        projectileScale: 1.32, helixTrail: true, beamWidthBonus: 0, linkPulseCount: 0, linkSpiral: false,
        chromaticEdge: false, refractionGlow: false, runeStampRadius: 38, groundResidue: true, novaBurst: true,
        meleeSlash: false, chargeGhost: false, blockSparks: false, summonGoldFlash: false, eliteShockwave: false,
      },
      upgrade: { pillarWidth: 46, rippleCount: 3, shakeIntensity: 4.8, shakeDuration: 0.18 },
      superweapon: DEFAULT_SW,
    },
  ],
  superweapon: [
    {
      level: 1,
      scale: TOWER_LEVEL_SCALES[0],
      preChargeSec: 0,
      recoilStrength: 1.0,
      idle: {
        ringCount: 1, ringSpeed: 1.4, satelliteCount: 0, sparkCount: 2, auraAlpha: 72,
        groundSigil: false, groundLink: false, stoneGlow: false, arcFlash: false,
        brazierSparks: false, goldDust: false, beaconPillar: false, floatingCore: false, orbitRunes: false,
      },
      attack: {
        projectileScale: 1.0, helixTrail: false, beamWidthBonus: 0, linkPulseCount: 0, linkSpiral: false,
        chromaticEdge: false, refractionGlow: false, runeStampRadius: 0, groundResidue: false, novaBurst: false,
        meleeSlash: false, chargeGhost: false, blockSparks: false, summonGoldFlash: false, eliteShockwave: false,
      },
      upgrade: { pillarWidth: 30, rippleCount: 1, shakeIntensity: 0, shakeDuration: 0 },
      superweapon: { shockwaveLayers: 1, particleMultiplier: 1.0, shakeIntensity: 5.5, shakeDuration: 0.2, edgeDimDuration: 0 },
    },
    {
      level: 2,
      scale: TOWER_LEVEL_SCALES[1],
      preChargeSec: 0,
      recoilStrength: 1.1,
      idle: {
        ringCount: 1, ringSpeed: 1.9, satelliteCount: 0, sparkCount: 3, auraAlpha: 88,
        groundSigil: false, groundLink: false, stoneGlow: false, arcFlash: false,
        brazierSparks: false, goldDust: false, beaconPillar: false, floatingCore: false, orbitRunes: false,
      },
      attack: {
        projectileScale: 1.08, helixTrail: false, beamWidthBonus: 0, linkPulseCount: 0, linkSpiral: false,
        chromaticEdge: false, refractionGlow: false, runeStampRadius: 0, groundResidue: false, novaBurst: false,
        meleeSlash: false, chargeGhost: false, blockSparks: false, summonGoldFlash: false, eliteShockwave: false,
      },
      upgrade: { pillarWidth: 34, rippleCount: 1, shakeIntensity: 0, shakeDuration: 0 },
      superweapon: { shockwaveLayers: 2, particleMultiplier: 1.25, shakeIntensity: 6.5, shakeDuration: 0.22, edgeDimDuration: 0 },
    },
    {
      level: 3,
      scale: TOWER_LEVEL_SCALES[2],
      preChargeSec: 0,
      recoilStrength: 1.2,
      idle: {
        ringCount: 2, ringSpeed: 2.6, satelliteCount: 2, sparkCount: 5, auraAlpha: 108,
        groundSigil: false, groundLink: false, stoneGlow: false, arcFlash: true,
        brazierSparks: false, goldDust: false, beaconPillar: false, floatingCore: false, orbitRunes: false,
      },
      attack: {
        projectileScale: 1.15, helixTrail: false, beamWidthBonus: 0, linkPulseCount: 0, linkSpiral: false,
        chromaticEdge: false, refractionGlow: false, runeStampRadius: 0, groundResidue: false, novaBurst: false,
        meleeSlash: false, chargeGhost: false, blockSparks: false, summonGoldFlash: false, eliteShockwave: false,
      },
      upgrade: { pillarWidth: 38, rippleCount: 2, shakeIntensity: 0, shakeDuration: 0 },
      superweapon: { shockwaveLayers: 2, particleMultiplier: 1.5, shakeIntensity: 7.5, shakeDuration: 0.26, edgeDimDuration: 0 },
    },
    {
      level: 4,
      scale: TOWER_LEVEL_SCALES[3],
      preChargeSec: 0,
      recoilStrength: 1.3,
      idle: {
        ringCount: 2, ringSpeed: 3.1, satelliteCount: 3, sparkCount: 6, auraAlpha: 126,
        groundSigil: false, groundLink: false, stoneGlow: false, arcFlash: true,
        brazierSparks: false, goldDust: false, beaconPillar: true, floatingCore: false, orbitRunes: false,
      },
      attack: {
        projectileScale: 1.22, helixTrail: false, beamWidthBonus: 0, linkPulseCount: 0, linkSpiral: false,
        chromaticEdge: false, refractionGlow: false, runeStampRadius: 0, groundResidue: false, novaBurst: false,
        meleeSlash: false, chargeGhost: false, blockSparks: false, summonGoldFlash: false, eliteShockwave: false,
      },
      upgrade: { pillarWidth: 42, rippleCount: 2, shakeIntensity: 0, shakeDuration: 0 },
      superweapon: { shockwaveLayers: 3, particleMultiplier: 1.85, shakeIntensity: 9.0, shakeDuration: 0.3, edgeDimDuration: 0 },
    },
    {
      level: 5,
      scale: TOWER_LEVEL_SCALES[4],
      preChargeSec: 0,
      recoilStrength: 1.45,
      idle: {
        ringCount: 3, ringSpeed: 3.8, satelliteCount: 4, sparkCount: 8, auraAlpha: 145,
        groundSigil: true, groundLink: false, stoneGlow: false, arcFlash: true,
        brazierSparks: false, goldDust: false, beaconPillar: true, floatingCore: false, orbitRunes: false,
      },
      attack: {
        projectileScale: 1.32, helixTrail: false, beamWidthBonus: 0, linkPulseCount: 0, linkSpiral: false,
        chromaticEdge: false, refractionGlow: false, runeStampRadius: 0, groundResidue: false, novaBurst: false,
        meleeSlash: false, chargeGhost: false, blockSparks: false, summonGoldFlash: false, eliteShockwave: false,
      },
      upgrade: { pillarWidth: 48, rippleCount: 3, shakeIntensity: 5.0, shakeDuration: 0.18 },
      superweapon: { shockwaveLayers: 4, particleMultiplier: 2.2, shakeIntensity: 11.0, shakeDuration: 0.34, edgeDimDuration: 0.15 },
    },
  ],
};

export function getTowerVisualConfig(facility: FacilityType, level: number): TowerLevelVisualConfig {
  const idx = Math.max(0, Math.min(4, Math.round(level) - 1));
  return TOWER_VISUAL_CONFIG[facility][idx];
}
