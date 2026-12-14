export type HeroId = 'deepseek' | 'claude' | 'chatgpt' | 'gemini' | 'doubao';

export type EnemyId =
  | 'goblin-grunt'
  | 'swift-spider'
  | 'shield-goblin'
  | 'goblin-shaman'
  | 'goblin-giant';

export type FacilityType = 'barracks' | 'prism' | 'matrix' | 'superweapon';

export type ElementType = 'fire' | 'ice' | 'electric' | 'poison' | 'dark';

export type SuperweaponType = 'nuke' | 'mind_control' | 'disassemble';

export type LaneId = 'left' | 'right' | 'center';

export type DamageType = 'physical' | 'magic';

export type InputMode =
  | { type: 'normal' }
  | { type: 'build'; facility: FacilityType }
  | { type: 'aim_commander_skill' }
  | { type: 'tech'; index: number }
  | { type: 'rally'; slotId: string; group?:number }
  | { type: 'choose_barracks_hero'; slotId: string };

export interface Point2D {
  x: number;
  y: number;
}

export interface TowerSlotDef {
  id: string;
  x: number;
  y: number;
  radius: number;
}

export interface WaveGroupDef {
  at: number;
  lane: LaneId;
  enemy: EnemyId;
  count: number;
  interval: number;
}

export interface WaveDef {
  hpScale?: number;
  wave: number;
  groups: WaveGroupDef[];
}

export interface MapData {
  id: string;
  name: string;
  image: string;
  coordinateSpace: {
    width: number;
    height: number;
    origin: 'top-left';
    scaleMode: 'contain';
  };
  enemyRoutes: {
    center?: [number,number][];
    left: [number, number][];
    right: [number, number][];
  };
  base: {
    x: number;
    y: number;
    radius: number;
  };
  towerSlots: TowerSlotDef[];
  commander: {
    spawn: [number, number];
    crossLaneDemo?: [number, number][];
    navigation: {
      status: string;
      walkablePolygons: [number, number][][];
    };
  };
  prototypeWaves: WaveDef[];
}

export interface LevelConfig {
  stage?: number;
  difficulty?: number;
  id: string;
  name: string;
  subtitle: string;
  focusTip: string;
  mapId: string;
  startGold: number;
  baseMaxHp: number;
  waves: WaveDef[];
}

export interface HeroSkillParams {
  maxDashDistance?: number;
  markRadius?: number;
  markDuration?: number;
  damage?: number;
  zoneRadius?: number;
  zoneDuration?: number;
  zoneDps?: number;
  wallArmorShred?: number;
  wallArmorShredDuration?: number;
  laneLength?: number;
  laneWidthRadius?: number;
  freezeDuration?: number;
}

export interface HeroGrowthConfig {
  maxHp: number;
  maxMp: number;
  attack: number;
  armor: number;
  magicResist: number;
  critRate: number;
  range: number;
}

export interface HeroProgressionConfig {
  maxLevel: number;
  baseXpToNext: number;
  xpGrowthFactor: number;
  killXpShareRadius: number;
  commanderGlobalXpShare: number;
  commanderRespawnSeconds: number;
  garrisonRespawnSeconds: number;
  garrisonEmpoweredMultiplier: number;
}

export interface HeroConfig {
  id: HeroId;
  aiName: string;
  title: string;
  damageType: DamageType;
  roleDesc: string;
  garrisonDesc: string;
  commanderSkillName: string;
  commanderSkillDesc: string;
  colorHex: string;
  weaponPath: string;
  sprites: {
    idle: string;
    attack: string;
    cast: string;
  };
  garrisonStats: {
    maxHp: number;
    hpRegen: number;
    maxMp: number;
    mpRegen: number;
    mpGainOnAttack: number;
    attack: number;
    attackInterval: number;
    range: number;
    armor: number;
    magicResist: number;
    critRate: number;
    critDamage: number;
    splashRadius?: number;
    slowRatio?: number;
    slowDuration?: number;
    armorShred?: number;
    armorShredDuration?: number;
    pierceCount?: number;
    projectileSpeed?: number;
    beamExtraRange?: number;
    beamHitRadius?: number;
    prioritizeClosestToBase?: boolean;
  };
  commanderStats: {
    maxHp: number;
    hpRegen: number;
    maxMp: number;
    mpRegen: number;
    mpGainOnAttack: number;
    skillMpCost: number;
    moveSpeed: number;
    attack: number;
    attackInterval: number;
    range: number;
    armor: number;
    magicResist: number;
    critRate: number;
    critDamage: number;
    skillCooldown: number;
    skillRange: number;
    skillNeedsAim: boolean;
  };
  growthPerLevel: HeroGrowthConfig;
  commanderSkillParams: HeroSkillParams;
}

export interface FacilityConfig {
  type: FacilityType;
  name: string;
  shortDesc: string;
  buildCost: number;
  upgradeCosts: [number, number, number, number];
  colorHex: string;
}

export interface ElementConfig {
  type: ElementType;
  name: string;
  shortDesc: string;
  colorHex: string;
  range: number;
  attackInterval: number;
  baseDamage: number;
}

export interface SuperweaponConfig {
  type: SuperweaponType;
  name: string;
  shortDesc: string;
  colorHex: string;
  cooldown: number;
}

export interface FacilitiesBundleConfig {
  facilityOrder: FacilityType[];
  facilities: Record<FacilityType, FacilityConfig>;
  elementTypes: ElementType[];
  elements: Record<ElementType, ElementConfig>;
  superweaponTypes: SuperweaponType[];
  superweapons: Record<SuperweaponType, SuperweaponConfig>;
}

export interface BalanceConfig {
  wave: {
    firstWaveDelay: number;
    waveGapSeconds: number;
    warningLeadSeconds: number;
  };
  economy: {
    waveGrant: number;
    sellRefundRatio: number;
    towerLevelDamageBonus: number;
    superweaponLevelBonus: number;
  };
  combat: {
    maxEffectiveArmor: number;
    maxEffectiveMagicResist: number;
    darkMarkDamageMultiplier: number;
    commanderMarkDamageMultiplier: number;
    minEnemySpeedMultiplier: number;
    maxEnemySpeedMultiplier: number;
    critDamageTextThreshold: number;
  };
  heroProgression: HeroProgressionConfig;
  prism: {
    attackRange: number;
    linkRange: number;
    baseDamage: number;
    attackInterval: number;
    feederBonus: number;
    maxFeeders: number;
    armorBonus: number;
  };
  elements: {
    fire: { radius: number; burnDuration: number; burnDps: number };
    ice: {
      radius: number;
      slowRatio: number;
      slowDuration: number;
      frostDotDuration: number;
      frostDotDps: number;
    };
    electric: {
      maxJumps: number;
      jumpRange: number;
      damageDecay: number;
      minJumpDamage: number;
    };
    poison: { radius: number; percentMaxHpPerSecPerStack: number };
    dark: { radius: number; markDuration: number };
  };
  superweapons: {
    nuke: {
      initialDamage: number;
      radiationDps: number;
      radiationDuration: number;
      radiationTickInterval: number;
    };
    mind_control: {
      count: number;
      bonusCountAtLv3: number;
      statMultiplier: number;
      duration: number;
      speedCap: number;
      armorCap: number;
      minAttackInterval: number;
      emptyRetryCooldown: number;
    };
    disassemble: {
      count: number;
      bonusCountAtLv3: number;
      duration: number;
      armorCap: number;
      giantAttackRange: number;
      giantMoveSpeed: number;
      giantAttackInterval: number;
      giantMinAttack: number;
      giantRenderScale: number;
      emptyRetryCooldown: number;
    };
  };
}

export interface HeroesBundleConfig {
  heroIds: HeroId[];
  heroes: Record<HeroId, HeroConfig>;
}

export interface EnemiesBundleConfig {
  enemies: Record<EnemyId, EnemyConfig>;
}

export interface LevelsBundleConfig {
  levels: LevelConfig[];
}

export interface GameConfigBundle {
  balance: BalanceConfig;
  heroes: HeroesBundleConfig;
  enemies: EnemiesBundleConfig;
  facilities: FacilitiesBundleConfig;
  levels: LevelsBundleConfig;
  mapData: MapData;
}

export interface EnemyConfig {
  id: EnemyId;
  name: string;
  roleDesc: string;
  damageType: DamageType;
  maxHp: number;
  moveSpeed: number;
  attack: number;
  attackInterval: number;
  attackRange: number;
  armor: number;
  magicResist: number;
  rewardGold: number;
  xpReward: number;
  baseDamage: number;
  isBoss: boolean;
  renderScale: number;
  hasteCooldown?: number;
  hasteRadius?: number;
  hasteBonus?: number;
  hasteDuration?: number;
  sprites: {
    idle: string;
    move: string;
    attack: string;
    hit: string;
    down: string;
  };
}

export interface TowerInstance {
  element?: ElementType;
  shots?: number;
  locked?:number;
  lockCount?:number;
  squad?: {role:number;group:number;uid?:number;wait:number}[];
  second?:Point2D;
  guard?: Point2D;
  rally?: Point2D;
  roadRadius?: number;
  priority?: 'auto' | 'front' | 'heavy' | 'support';
  slotId: string;
  x: number;
  y: number;
  facility: FacilityType;
  level: number;
  totalSpent: number;
  attackTimer: number;
  chargeTimer: number;
  heroId?: HeroId;
  heroLevel?: number;
  heroXp?: number;
  heroXpToNext?: number;
  heroHp?: number;
  heroMaxHp?: number;
  heroMp?: number;
  heroMaxMp?: number;
  heroAttack?: number;
  heroArmor?: number;
  heroMagicResist?: number;
  heroCritRate?: number;
  heroCritDamage?: number;
  heroRange?: number;
  heroRespawnTimer?: number;
  isPrismMain?: boolean;
  linkedFeeders: string[];
  prismMultiplier: number;
  lastTargetPos?: Point2D;
  fireFlashTimer: number;
  animState: 'idle' | 'move' | 'attack' | 'cast';
  animTimer: number;
  facingRight: boolean;
}

export interface EnemyInstance {
  link?:number;
  reflectAt?:number;
  lastHit?:number;
  warnAt?:number;
  element?:ElementType;
  reactionAt?:number;
  role?: number;
  elite?: boolean;
  skillAt?: number;
  stagePhase?: number;
  summoned?: boolean;
  revived?: boolean;
  frenzy?: boolean;
  uid: number;
  configId: EnemyId;
  name: string;
  damageType: DamageType;
  lane: LaneId;
  waypointIndex: number;
  roadOffset?:number;
  shiftAt?:number;
  x: number;
  y: number;
  hp: number;
  maxHp: number;
  baseSpeed: number;
  baseAttack: number;
  armor: number;
  magicResist: number;
  rewardGold: number;
  xpReward: number;
  baseDamage: number;
  isBoss: boolean;
  renderScale: number;
  spawnWave: number;
  routeProgress: number;
  facingRight: boolean;
  animState: 'move' | 'attack' | 'hit' | 'down';
  animTimer: number;
  attackTimer: number;
  hasteCooldownTimer: number;
  burnTimer: number;
  burnDps: number;
  slowTimer: number;
  slowRatio: number;
  freezeTimer: number;
  poisonStacks: number;
  poisonTickTimer: number;
  darkMarkTimer: number;
  commanderMarkTimer: number;
  armorShredTimer: number;
  armorShredAmount: number;
  hasteTimer: number;
  hasteBonus: number;
  blockedByWallTimer: number;
  dead: boolean;
  deathFadeTimer: number;
}

export interface AllyUnitInstance {
  uid: number;
  sourceEnemyId: EnemyId | 'super-giant';
  name: string;
  kind: 'mind_control' | 'super_giant' | 'soldier';
  slot?:string;
  job?:number;
  strikes?:number;
  post?:Point2D;
  x: number;
  y: number;
  hp: number;
  maxHp: number;
  attack: number;
  attackInterval: number;
  attackRange: number;
  moveSpeed: number;
  armor: number;
  lifeTimer: number;
  maxLife: number;
  attackTimer: number;
  renderScale: number;
  facingRight: boolean;
  animState: 'idle' | 'move' | 'attack';
  animTimer: number;
  dead: boolean;
}

export interface CommanderState {
  heroId: HeroId;
  level: number;
  xp: number;
  xpToNext: number;
  hp: number;
  maxHp: number;
  mp: number;
  maxMp: number;
  attack: number;
  armor: number;
  magicResist: number;
  critRate: number;
  critDamage: number;
  range: number;
  respawnTimer: number;
  x: number;
  y: number;
  targetX: number;
  targetY: number;
  moving: boolean;
  attackTimer: number;
  skillCooldownTimer: number;
  maxSkillCooldown: number;
  facingRight: boolean;
  animState: 'idle' | 'attack' | 'cast';
  animTimer: number;
  dashTimer: number;
}

export interface ZoneEffect {
  uid: number;
  kind: 'burn' | 'freeze' | 'shield_wall' | 'star_lane';
  x: number;
  y: number;
  endX?: number;
  endY?: number;
  radius: number;
  duration: number;
  remaining: number;
  dps: number;
  tickTimer: number;
}

export interface Projectile {
  uid: number;
  kind: 'cannon' | 'bolt' | 'frost' | 'star';
  x: number;
  y: number;
  targetX: number;
  targetY: number;
  targetUid?: number;
  speed: number;
  damage: number;
  damageType: DamageType;
  isCrit?: boolean;
  splashRadius?: number;
  slowRatio?: number;
  slowDuration?: number;
  armorShred?: number;
  armorShredDuration?: number;
  colorHex: string;
  done: boolean;
}

export interface WaveWarning {
  lane: LaneId;
  enemyId: EnemyId;
  enemyName: string;
  secondsLeft: number;
  count: number;
}

export interface BreachInfo {
  wave: number;
  lane: LaneId;
  enemyId: EnemyId;
  enemyName: string;
}

export interface GameSettings {
  screenShake: boolean;
  strongFlash: boolean;
  speedMultiplier: 1 | 2;
}

export type BurstStyle = 'summon' | 'fire' | 'ice' | 'poison' | 'dark';

export type VfxEvent =
  | {type:'sound';key:string;priority:number}
  | {
      type: 'laser';
      fromX: number;
      fromY: number;
      toX: number;
      toY: number;
      feeders: Point2D[];
      power: number;
    }
  | {
      type: 'chain_lightning';
      points: Point2D[];
      colorHex: string;
    }
  | {
      type: 'ring_burst';
      style?: BurstStyle;
      x: number;
      y: number;
      radius: number;
      colorHex: string;
      label?: string;
    }
  | {
      type: 'nuke';
      x: number;
      y: number;
    }
  | {
      type: 'mind_control';
      targets: Point2D[];
    }
  | {
      type: 'disassemble';
      sources: Point2D[];
      destX: number;
      destY: number;
    }
  | {
      type: 'floating_text';
      x: number;
      y: number;
      text: string;
      colorHex: string;
      important?: boolean;
    }
  | {
      type: 'screen_shake';
      intensity: number;
      duration: number;
    };
