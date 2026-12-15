import { ElementType, FacilityType, HeroId, SuperweaponType, TowerInstance } from './GameTypes';
import { RANK_PIP_TIERS, RankPipTier, TOWER_LEVEL_SCALES } from './TowerVisualConfig';

export type BaseTowerType = 'BARRACKS' | 'PRISM' | 'ELEMENT_MATRIX' | 'SUPER_WEAPON';

export type HeroThemeId = 'deepseek' | 'claude' | 'chatgpt' | 'gemini' | 'doubao';
export type ElementThemeId = 'ICE' | 'ELECTRIC' | 'POISON' | 'FIRE' | 'WIND' | 'DARK';
export type SpecialThemeId = 'PRISM_DEFAULT' | 'SW_NUKE' | 'SW_MIND' | 'SW_DISASSEMBLE';
export type ThemeId = HeroThemeId | ElementThemeId | SpecialThemeId;

export type BarracksSubClass = 'HEAVY' | 'AGILE' | 'RANGED';
export type MatrixSubClass = 'FOCUS_SINGLE' | 'FIELD_CONTROL' | 'CHAIN_STATUS';
export type PrismSubClass = 'SINGLE_PRISM' | 'WIDE_SPLITTER' | 'CHARGE_COIL';
export type SuperWeaponSubClass = 'SCAN_GRID' | 'HEAVY_CANNON' | 'GYRO_SINGULARITY';
export type TowerSubClass =
  | BarracksSubClass
  | MatrixSubClass
  | PrismSubClass
  | SuperWeaponSubClass;

export type TowerLevel = 1 | 2 | 3 | 4 | 5;

export interface TowerRenderSpec {
  baseType: BaseTowerType;
  themeId: ThemeId;
  subClass: TowerSubClass;
  level: TowerLevel;
}

export interface HeroThemeConfig {
  id: HeroThemeId;
  name: string;
  primaryHex: string;
  secondaryHex: string;
  trimHex: string;
  glowHex: string;
  material: 'azure_timber' | 'forged_copper' | 'granite_steel' | 'astral_ivory' | 'frost_marble';
  bannerStyle: 'swallowtail' | 'astrolabe_crest' | 'dragon_standard' | 'armillary_rings' | 'frost_bell';
  doorMotif: 'whale_bolt' | 'forge_tome' | 'dragon_shield' | 'twin_star' | 'frost_petal';
  defaultSubClass: BarracksSubClass;
  spriteId: string;
  idleParticleKind: 'sea_spark' | 'chimney_smoke' | 'shield_glint' | 'star_mote' | 'frost_drift';
}

export type MatrixPillarStyle =
  | 'crystal_obelisk'
  | 'tesla_copper'
  | 'vine_stele'
  | 'basalt_brazier'
  | 'wind_fluted'
  | 'obsidian_rift';

export type MatrixCoreGeometry =
  | 'hex_snow'
  | 'plasma_orb'
  | 'venom_bubble'
  | 'flame_octahedron'
  | 'cyclone_prism'
  | 'eclipse_sphere';

export type MatrixGroundPattern =
  | 'hex_frost'
  | 'coil_grid'
  | 'vine_ring'
  | 'solar_rune'
  | 'wind_spiral'
  | 'void_crescent';

export type MatrixWeatherKind =
  | 'blizzard'
  | 'thundercloud'
  | 'toxic_mist'
  | 'heat_vortex'
  | 'gale_cyclone'
  | 'void_maelstrom';

export interface ElementThemeConfig {
  id: ElementThemeId;
  name: string;
  primaryHex: string;
  highlightHex: string;
  stoneHex: string;
  stoneShadeHex: string;
  trimHex: string;
  pillarStyle: MatrixPillarStyle;
  coreGeometry: MatrixCoreGeometry;
  groundPattern: MatrixGroundPattern;
  weatherKind: MatrixWeatherKind;
  defaultSubClass: MatrixSubClass;
  spriteId: string;
}

export type PillarTiltMode = 'inward' | 'outward' | 'linked' | 'neutral';

export type HeadModuleStyle =
  | 'bastion_crenel'
  | 'agile_pike_tent'
  | 'watch_spire_window'
  | 'matrix_focus_cone'
  | 'matrix_field_halo'
  | 'matrix_chain_nexus'
  | 'prism_single_lens'
  | 'prism_wide_splitter'
  | 'prism_charge_coil'
  | 'sw_scan_grid'
  | 'sw_heavy_cannon'
  | 'sw_gyro_singularity';

export interface SubClassModuleConfig {
  id: TowerSubClass;
  baseType: BaseTowerType;
  label: string;
  pillarTilt: PillarTiltMode;
  groundRadiusScale: number;
  coreShapeOverride?: MatrixCoreGeometry;
  permanentPillarLinks: boolean;
  orbitMiniCores: number;
  headModuleStyle: HeadModuleStyle;
  barracksFixture?: 'crenel_shield' | 'lance_rack' | 'lantern_belfry';
  attackFxModifier: {
    beamWidthScale: number;
    aoeRadiusScale: number;
    chainDensity: number;
  };
}

export interface LevelEvolutionConfig {
  level: TowerLevel;
  scale: number;
  rankPip: RankPipTier;
  ringCount: number;
  ringSpeed: number;
  sparkCount: number;
  auraAlpha: number;
  groundSigil: boolean;
  stoneGlow: boolean;
  arcFlash: boolean;
  matrixPillarCount: 3 | 4;
  matrixCoreRaised: boolean;
  matrixRuneCage: boolean;
  matrixMicroWeather: boolean;
  preChargeSec: number;
  recoilStrength: number;
}

export const HERO_THEMES: Record<HeroThemeId, HeroThemeConfig> = {
  deepseek: {
    id: 'deepseek',
    name: '奔雷斥候',
    primaryHex: '#2F9BFF',
    secondaryHex: '#4682D6',
    trimHex: '#DCE8F5',
    glowHex: '#66E8FF',
    material: 'azure_timber',
    bannerStyle: 'swallowtail',
    doorMotif: 'whale_bolt',
    defaultSubClass: 'AGILE',
    spriteId: 'barracks-deepseek',
    idleParticleKind: 'sea_spark',
  },
  claude: {
    id: 'claude',
    name: '燧火工匠',
    primaryHex: '#FF7D3B',
    secondaryHex: '#C4562B',
    trimHex: '#E8B85C',
    glowHex: '#FFBC48',
    material: 'forged_copper',
    bannerStyle: 'astrolabe_crest',
    doorMotif: 'forge_tome',
    defaultSubClass: 'RANGED',
    spriteId: 'barracks-claude',
    idleParticleKind: 'chimney_smoke',
  },
  chatgpt: {
    id: 'chatgpt',
    name: '铁角卫士',
    primaryHex: '#3ED19E',
    secondaryHex: '#6E7A8A',
    trimHex: '#E2BE68',
    glowHex: '#7EF5C4',
    material: 'granite_steel',
    bannerStyle: 'dragon_standard',
    doorMotif: 'dragon_shield',
    defaultSubClass: 'HEAVY',
    spriteId: 'barracks-chatgpt',
    idleParticleKind: 'shield_glint',
  },
  gemini: {
    id: 'gemini',
    name: '星轨技师',
    primaryHex: '#9C6BFF',
    secondaryHex: '#6C46C2',
    trimHex: '#F2CC6E',
    glowHex: '#D8B4FF',
    material: 'astral_ivory',
    bannerStyle: 'armillary_rings',
    doorMotif: 'twin_star',
    defaultSubClass: 'RANGED',
    spriteId: 'barracks-gemini',
    idleParticleKind: 'star_mote',
  },
  doubao: {
    id: 'doubao',
    name: '霜铃术士',
    primaryHex: '#63D5FF',
    secondaryHex: '#54BBE6',
    trimHex: '#F0F6FC',
    glowHex: '#B6F2FF',
    material: 'frost_marble',
    bannerStyle: 'frost_bell',
    doorMotif: 'frost_petal',
    defaultSubClass: 'RANGED',
    spriteId: 'barracks-doubao',
    idleParticleKind: 'frost_drift',
  },
};

export const ELEMENT_THEMES: Record<ElementThemeId, ElementThemeConfig> = {
  ICE: {
    id: 'ICE',
    name: '极寒晶阵',
    primaryHex: '#4FD8FF',
    highlightHex: '#DCF9FF',
    stoneHex: '#C6DCEB',
    stoneShadeHex: '#7A9CB8',
    trimHex: '#96E4FF',
    pillarStyle: 'crystal_obelisk',
    coreGeometry: 'hex_snow',
    groundPattern: 'hex_frost',
    weatherKind: 'blizzard',
    defaultSubClass: 'FIELD_CONTROL',
    spriteId: 'matrix-ice',
  },
  ELECTRIC: {
    id: 'ELECTRIC',
    name: '雷霆矩阵',
    primaryHex: '#FFD54F',
    highlightHex: '#B8F6FF',
    stoneHex: '#8E98AA',
    stoneShadeHex: '#4E5868',
    trimHex: '#E0B24C',
    pillarStyle: 'tesla_copper',
    coreGeometry: 'plasma_orb',
    groundPattern: 'coil_grid',
    weatherKind: 'thundercloud',
    defaultSubClass: 'CHAIN_STATUS',
    spriteId: 'matrix-electric',
  },
  POISON: {
    id: 'POISON',
    name: '剧毒魔阵',
    primaryHex: '#76E04D',
    highlightHex: '#D8FFA6',
    stoneHex: '#828E72',
    stoneShadeHex: '#4B5442',
    trimHex: '#A69852',
    pillarStyle: 'vine_stele',
    coreGeometry: 'venom_bubble',
    groundPattern: 'vine_ring',
    weatherKind: 'toxic_mist',
    defaultSubClass: 'CHAIN_STATUS',
    spriteId: 'matrix-poison',
  },
  FIRE: {
    id: 'FIRE',
    name: '烈焰熔阵',
    primaryHex: '#FF6B35',
    highlightHex: '#FFE27A',
    stoneHex: '#8C6C5C',
    stoneShadeHex: '#523C32',
    trimHex: '#DA9444',
    pillarStyle: 'basalt_brazier',
    coreGeometry: 'flame_octahedron',
    groundPattern: 'solar_rune',
    weatherKind: 'heat_vortex',
    defaultSubClass: 'FOCUS_SINGLE',
    spriteId: 'matrix-fire',
  },
  WIND: {
    id: 'WIND',
    name: '疾风灵阵',
    primaryHex: '#58E6C2',
    highlightHex: '#DBFFF6',
    stoneHex: '#BCCFC9',
    stoneShadeHex: '#6F8A82',
    trimHex: '#82F2D6',
    pillarStyle: 'wind_fluted',
    coreGeometry: 'cyclone_prism',
    groundPattern: 'wind_spiral',
    weatherKind: 'gale_cyclone',
    defaultSubClass: 'FIELD_CONTROL',
    spriteId: 'matrix-ice',
  },
  DARK: {
    id: 'DARK',
    name: '虚空暗阵',
    primaryHex: '#B388FF',
    highlightHex: '#EED6FF',
    stoneHex: '#6E5E88',
    stoneShadeHex: '#3C3050',
    trimHex: '#D6AE58',
    pillarStyle: 'obsidian_rift',
    coreGeometry: 'eclipse_sphere',
    groundPattern: 'void_crescent',
    weatherKind: 'void_maelstrom',
    defaultSubClass: 'FIELD_CONTROL',
    spriteId: 'matrix-dark',
  },
};

export const SUBCLASS_MODULES: Record<TowerSubClass, SubClassModuleConfig> = {
  HEAVY: {
    id: 'HEAVY',
    baseType: 'BARRACKS',
    label: '重装守御',
    pillarTilt: 'neutral',
    groundRadiusScale: 1.0,
    permanentPillarLinks: false,
    orbitMiniCores: 0,
    headModuleStyle: 'bastion_crenel',
    barracksFixture: 'crenel_shield',
    attackFxModifier: { beamWidthScale: 1, aoeRadiusScale: 1, chainDensity: 1 },
  },
  AGILE: {
    id: 'AGILE',
    baseType: 'BARRACKS',
    label: '锐影突袭',
    pillarTilt: 'neutral',
    groundRadiusScale: 0.98,
    permanentPillarLinks: false,
    orbitMiniCores: 0,
    headModuleStyle: 'agile_pike_tent',
    barracksFixture: 'lance_rack',
    attackFxModifier: { beamWidthScale: 1, aoeRadiusScale: 1, chainDensity: 1 },
  },
  RANGED: {
    id: 'RANGED',
    baseType: 'BARRACKS',
    label: '星霜远卫',
    pillarTilt: 'neutral',
    groundRadiusScale: 1.02,
    permanentPillarLinks: false,
    orbitMiniCores: 0,
    headModuleStyle: 'watch_spire_window',
    barracksFixture: 'lantern_belfry',
    attackFxModifier: { beamWidthScale: 1, aoeRadiusScale: 1, chainDensity: 1 },
  },
  FOCUS_SINGLE: {
    id: 'FOCUS_SINGLE',
    baseType: 'ELEMENT_MATRIX',
    label: '聚能单核',
    pillarTilt: 'inward',
    groundRadiusScale: 0.96,
    coreShapeOverride: 'flame_octahedron',
    permanentPillarLinks: false,
    orbitMiniCores: 0,
    headModuleStyle: 'matrix_focus_cone',
    attackFxModifier: { beamWidthScale: 1.25, aoeRadiusScale: 0.95, chainDensity: 1 },
  },
  FIELD_CONTROL: {
    id: 'FIELD_CONTROL',
    baseType: 'ELEMENT_MATRIX',
    label: '场域控阵',
    pillarTilt: 'outward',
    groundRadiusScale: 1.24,
    coreShapeOverride: 'eclipse_sphere',
    permanentPillarLinks: false,
    orbitMiniCores: 1,
    headModuleStyle: 'matrix_field_halo',
    attackFxModifier: { beamWidthScale: 1.0, aoeRadiusScale: 1.3, chainDensity: 1 },
  },
  CHAIN_STATUS: {
    id: 'CHAIN_STATUS',
    baseType: 'ELEMENT_MATRIX',
    label: '连锁异常',
    pillarTilt: 'linked',
    groundRadiusScale: 1.08,
    permanentPillarLinks: true,
    orbitMiniCores: 2,
    headModuleStyle: 'matrix_chain_nexus',
    attackFxModifier: { beamWidthScale: 1.05, aoeRadiusScale: 1.0, chainDensity: 1.4 },
  },
  SINGLE_PRISM: {
    id: 'SINGLE_PRISM',
    baseType: 'PRISM',
    label: '聚焦主棱',
    pillarTilt: 'neutral',
    groundRadiusScale: 1.0,
    permanentPillarLinks: false,
    orbitMiniCores: 0,
    headModuleStyle: 'prism_single_lens',
    attackFxModifier: { beamWidthScale: 1.2, aoeRadiusScale: 1, chainDensity: 1 },
  },
  WIDE_SPLITTER: {
    id: 'WIDE_SPLITTER',
    baseType: 'PRISM',
    label: '广角分光',
    pillarTilt: 'neutral',
    groundRadiusScale: 1.06,
    permanentPillarLinks: false,
    orbitMiniCores: 2,
    headModuleStyle: 'prism_wide_splitter',
    attackFxModifier: { beamWidthScale: 1.0, aoeRadiusScale: 1.25, chainDensity: 1 },
  },
  CHARGE_COIL: {
    id: 'CHARGE_COIL',
    baseType: 'PRISM',
    label: '蓄能供流',
    pillarTilt: 'neutral',
    groundRadiusScale: 1.0,
    permanentPillarLinks: true,
    orbitMiniCores: 0,
    headModuleStyle: 'prism_charge_coil',
    attackFxModifier: { beamWidthScale: 0.9, aoeRadiusScale: 1, chainDensity: 1.3 },
  },
  SCAN_GRID: {
    id: 'SCAN_GRID',
    baseType: 'SUPER_WEAPON',
    label: '扫描光栅',
    pillarTilt: 'neutral',
    groundRadiusScale: 1.05,
    permanentPillarLinks: false,
    orbitMiniCores: 0,
    headModuleStyle: 'sw_scan_grid',
    attackFxModifier: { beamWidthScale: 1, aoeRadiusScale: 1.15, chainDensity: 1 },
  },
  HEAVY_CANNON: {
    id: 'HEAVY_CANNON',
    baseType: 'SUPER_WEAPON',
    label: '重型发射阵',
    pillarTilt: 'neutral',
    groundRadiusScale: 1.0,
    permanentPillarLinks: false,
    orbitMiniCores: 0,
    headModuleStyle: 'sw_heavy_cannon',
    attackFxModifier: { beamWidthScale: 1.2, aoeRadiusScale: 1.25, chainDensity: 1 },
  },
  GYRO_SINGULARITY: {
    id: 'GYRO_SINGULARITY',
    baseType: 'SUPER_WEAPON',
    label: '陀螺奇点仪',
    pillarTilt: 'neutral',
    groundRadiusScale: 1.08,
    permanentPillarLinks: false,
    orbitMiniCores: 3,
    headModuleStyle: 'sw_gyro_singularity',
    attackFxModifier: { beamWidthScale: 1.1, aoeRadiusScale: 1.15, chainDensity: 1.2 },
  },
};

export const LEVEL_EVOLUTION_CONFIG: Record<TowerLevel, LevelEvolutionConfig> = {
  1: {
    level: 1,
    scale: TOWER_LEVEL_SCALES[0],
    rankPip: RANK_PIP_TIERS[0],
    ringCount: 0,
    ringSpeed: 1.4,
    sparkCount: 1,
    auraAlpha: 64,
    groundSigil: false,
    stoneGlow: true,
    arcFlash: false,
    matrixPillarCount: 3,
    matrixCoreRaised: false,
    matrixRuneCage: false,
    matrixMicroWeather: false,
    preChargeSec: 0.06,
    recoilStrength: 0.85,
  },
  2: {
    level: 2,
    scale: TOWER_LEVEL_SCALES[1],
    rankPip: RANK_PIP_TIERS[1],
    ringCount: 1,
    ringSpeed: 1.9,
    sparkCount: 2,
    auraAlpha: 80,
    groundSigil: false,
    stoneGlow: true,
    arcFlash: false,
    matrixPillarCount: 3,
    matrixCoreRaised: true,
    matrixRuneCage: false,
    matrixMicroWeather: false,
    preChargeSec: 0.06,
    recoilStrength: 0.95,
  },
  3: {
    level: 3,
    scale: TOWER_LEVEL_SCALES[2],
    rankPip: RANK_PIP_TIERS[2],
    ringCount: 2,
    ringSpeed: 2.4,
    sparkCount: 3,
    auraAlpha: 98,
    groundSigil: false,
    stoneGlow: true,
    arcFlash: false,
    matrixPillarCount: 4,
    matrixCoreRaised: true,
    matrixRuneCage: false,
    matrixMicroWeather: false,
    preChargeSec: 0.06,
    recoilStrength: 1.08,
  },
  4: {
    level: 4,
    scale: TOWER_LEVEL_SCALES[3],
    rankPip: RANK_PIP_TIERS[3],
    ringCount: 2,
    ringSpeed: 2.9,
    sparkCount: 5,
    auraAlpha: 120,
    groundSigil: false,
    stoneGlow: true,
    arcFlash: true,
    matrixPillarCount: 4,
    matrixCoreRaised: true,
    matrixRuneCage: true,
    matrixMicroWeather: false,
    preChargeSec: 0.06,
    recoilStrength: 1.18,
  },
  5: {
    level: 5,
    scale: TOWER_LEVEL_SCALES[4],
    rankPip: RANK_PIP_TIERS[4],
    ringCount: 2,
    ringSpeed: 3.5,
    sparkCount: 7,
    auraAlpha: 142,
    groundSigil: true,
    stoneGlow: true,
    arcFlash: true,
    matrixPillarCount: 4,
    matrixCoreRaised: true,
    matrixRuneCage: true,
    matrixMicroWeather: true,
    preChargeSec: 0.08,
    recoilStrength: 1.32,
  },
};

const FACILITY_TO_BASE: Record<FacilityType, BaseTowerType> = {
  barracks: 'BARRACKS',
  prism: 'PRISM',
  matrix: 'ELEMENT_MATRIX',
  superweapon: 'SUPER_WEAPON',
};

const ELEMENT_MAP: Record<ElementType, ElementThemeId> = {
  fire: 'FIRE',
  ice: 'ICE',
  electric: 'ELECTRIC',
  poison: 'POISON',
  dark: 'DARK',
};

const SW_THEME_MAP: Record<SuperweaponType, SpecialThemeId> = {
  nuke: 'SW_NUKE',
  mind_control: 'SW_MIND',
  disassemble: 'SW_DISASSEMBLE',
};

const SW_SUBCLASS_MAP: Record<SuperweaponType, SuperWeaponSubClass> = {
  nuke: 'HEAVY_CANNON',
  mind_control: 'GYRO_SINGULARITY',
  disassemble: 'SCAN_GRID',
};

const PRISM_ROLE_SUBCLASS: Record<string, PrismSubClass> = {
  active: 'WIDE_SPLITTER',
  support: 'CHARGE_COIL',
  idle: 'SINGLE_PRISM',
};

const VALID_SUBCLASSES = new Set<string>(Object.keys(SUBCLASS_MODULES));

export function clampTowerLevel(level: number): TowerLevel {
  return Math.max(1, Math.min(5, Math.round(level))) as TowerLevel;
}

export function resolveTowerRenderSpec(
  tower: TowerInstance,
  activeElement: ElementType,
  activeSuperweapon: SuperweaponType,
): TowerRenderSpec {
  const baseType = FACILITY_TO_BASE[tower.facility];
  const level = clampTowerLevel(tower.level);

  let themeId: ThemeId = 'PRISM_DEFAULT';
  let defaultSub: TowerSubClass = 'SINGLE_PRISM';

  if (baseType === 'BARRACKS') {
    const heroKey = (tower.heroId ?? 'deepseek') as HeroThemeId;
    const hTheme = HERO_THEMES[heroKey] ?? HERO_THEMES.deepseek;
    themeId = hTheme.id;
    defaultSub = hTheme.defaultSubClass;
  } else if (baseType === 'ELEMENT_MATRIX') {
    const elKey = ELEMENT_MAP[tower.element ?? activeElement] ?? 'ICE';
    const eTheme = ELEMENT_THEMES[elKey];
    themeId = eTheme.id;
    defaultSub = eTheme.defaultSubClass;
  } else if (baseType === 'PRISM') {
    themeId = 'PRISM_DEFAULT';
    const roleKey = tower.isPrismMain ? 'active' : tower.prismRole ?? 'idle';
    defaultSub = PRISM_ROLE_SUBCLASS[roleKey] ?? 'SINGLE_PRISM';
  } else {
    themeId = SW_THEME_MAP[activeSuperweapon] ?? 'SW_NUKE';
    defaultSub = SW_SUBCLASS_MAP[activeSuperweapon] ?? 'HEAVY_CANNON';
  }

  const explicitSub = tower.subClass && VALID_SUBCLASSES.has(tower.subClass)
    ? (tower.subClass as TowerSubClass)
    : undefined;
  const subClass =
    explicitSub && SUBCLASS_MODULES[explicitSub].baseType === baseType
      ? explicitSub
      : defaultSub;

  return { baseType, themeId, subClass, level };
}

export function getHeroTheme(themeId: ThemeId): HeroThemeConfig {
  return HERO_THEMES[themeId as HeroThemeId] ?? HERO_THEMES.deepseek;
}

export function getElementTheme(themeId: ThemeId): ElementThemeConfig {
  return ELEMENT_THEMES[themeId as ElementThemeId] ?? ELEMENT_THEMES.ICE;
}

export function getSpecAccentHex(spec: TowerRenderSpec, swType: SuperweaponType): string {
  if (spec.baseType === 'BARRACKS') return getHeroTheme(spec.themeId).primaryHex;
  if (spec.baseType === 'ELEMENT_MATRIX') return getElementTheme(spec.themeId).primaryHex;
  if (spec.baseType === 'PRISM') return '#6EEBFF';
  return swType === 'nuke' ? '#FF943E' : swType === 'mind_control' ? '#E080FF' : '#78F0FF';
}
