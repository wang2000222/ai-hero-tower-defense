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

export type LaneId = 'left' | 'right' | 'center' | 'west' | 'east' | 'north';

export type DamageType = 'physical' | 'magic';

/** 敌人移动状态机枚举（借鉴《皇城突袭》） */
export enum EnemyMoveState {
  MOVING = 'MOVING',
  ENGAGING = 'ENGAGING',
  BLOCKED = 'BLOCKED',
  STUNNED = 'STUNNED',
  DEAD = 'DEAD',
  REACHED_GOAL = 'REACHED_GOAL',
}

/** 单位通行域：地面受近战拦截，飞行无视地面阻挡且视觉升空 */
export type UnitDomain = 'ground' | 'flying';

/** 独立减速效果条目（支持多源并存与自动过期） */
export interface SlowEffect {
  id: string;
  ratio: number;
  remaining: number;
}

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

export interface WidePathSpec {
  /** 中心基准路径有序路点（地图逻辑坐标） */
  centerPath: [number, number][];
  /** 道路总宽度（地图逻辑 px，默认容纳约 3 个单位并行） */
  roadWidth: number;
}

export interface MapData {
  id: string;
  name: string;
  image: string;
  /** 全局默认道路总宽度（逻辑 px，容纳约 3 个单位并行） */
  roadWidth?: number;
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
    west?: [number, number][];
    east?: [number, number][];
    north?: [number, number][];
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
  daily?:number;
  stage?: number;
  difficulty?: number;
  element?: ElementType;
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

export type PrismNetworkMode = 'global' | 'proximity';
export type PrismDynamicRole = 'idle' | 'active' | 'support';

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
    /** 充能能量转化系数（默认 1.0 = 纯等比叠加 N/K；<1.0 如 0.65 = 加权衰减防后期爆炸） */
    boostRate?: number;
    /** 联动分组模式：'global' 全场联动 | 'proximity' BFS 邻近互联 */
    networkMode?: PrismNetworkMode;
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
  /** Optional explicit visual subclass identifier overriding theme default */
  subClass?: string;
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
  /** 动态联动角色：'active' 本轮开火主体 | 'support' 本轮空闲充能 | 'idle' 全网待机 */
  prismRole?: PrismDynamicRole;
  /** 所属光棱联动网络总塔数 N */
  prismNetworkSize?: number;
  /** 本轮同时开火的攻击主体数量 K */
  prismActiveCount?: number;
  /** 充能态指向的最近攻击主体 slotId */
  prismSupportTargetId?: string;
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
  stalledFor?:number;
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
  /** 连续横向偏移量（px，范围 [-roadHalfWidth + margin, +roadHalfWidth - margin]） */
  lateralOffset?: number;
  /** 兼容别名（与 lateralOffset 实时同步，供旧逻辑/测试读取） */
  roadOffset?:number;
  homeOffset?:number;
  /** 沿中心基准路径累计行进弧长（px，连续平滑插值驱动） */
  pathDistance?: number;
  shiftAt?:number;
  /** 移动状态机当前状态 */
  moveState?: EnemyMoveState;
  /** 地面或飞行通行域 */
  unitDomain?: UnitDomain;
  /** 飞行视觉升空高度（地图逻辑 px，地面单位为 0） */
  flyHeight?: number;
  /** 当前唯一主拦截者 ID（如 'commander' 或 'ally:12'），单地面怪同时至多 1 个主阻挡者 */
  blockerId?: string;
  /** 实时水平/垂直速度（px/s），驱动朝向翻转 */
  vx?: number;
  vy?: number;
  /** 精确弧长进度 0.0 ~ 1.0 */
  pathProgress?: number;
  /** 距离终点城堡剩余弧长（px），供防御塔优先锁定最近终点敌人 */
  remainingDistance?: number;
  /** 独立眩晕计时器（秒） */
  stunTimer?: number;
  /** 多减速效果列表 */
  slowEffects?: SlowEffect[];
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
  /** Visual-only source element of active burn/frost DoT ('fire' | 'ice'). */
  burnElement?: 'fire' | 'ice';
  /** Visual-only element of the most recent damaging hit (undefined = physical/neutral). */
  lastHitElement?: ElementType | 'prism';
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
  source?: string;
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
  role?: number;
  wars?: number[];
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

export type BurstStyle = 'ascend' | 'sigil' | 'summon' | 'fire' | 'ice' | 'poison' | 'dark';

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
      level?: number;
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
      level?: number;
      element?: ElementType;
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
      type: 'wave_call';
      x: number;
      y: number;
    }
  | {
      type: 'tower_build';
      slotId: string;
      facility: FacilityType;
      x: number;
      y: number;
      element?: ElementType;
    }
  | {
      type: 'tower_upgrade';
      slotId: string;
      facility: FacilityType;
      x: number;
      y: number;
      level: number;
    }
  | {
      type: 'tower_sell';
      x: number;
      y: number;
      refund: number;
      facility: FacilityType;
    }
  | {
      type: 'tower_fire';
      slotId: string;
      facility: FacilityType;
      x: number;
      y: number;
      targetX: number;
      targetY: number;
      element?: ElementType;
    }
  | {
      type: 'unit_hit';
      uid: number;
      x: number;
      y: number;
      damage: number;
      isCrit: boolean;
      heavy: boolean;
      armor: number;
      frozen: boolean;
      element?: ElementType | 'prism';
      isDot?: boolean;
      blocked?: boolean;
      armorShred?: boolean;
    }
  | {
      type: 'hero_dash';
      heroId: HeroId;
      fromX: number;
      fromY: number;
      toX: number;
      toY: number;
      radius: number;
    }
  | {
      type: 'shield_deflect';
      x: number;
      y: number;
      armorShred?: boolean;
    }
  | {
      type: 'boss_skill';
      x: number;
      y: number;
      radius: number;
      isSlam?: boolean;
    }
  | {
      type: 'unit_death';
      uid: number;
      x: number;
      y: number;
      role?: number;
      isBoss?: boolean;
      elite?: boolean;
      element?: ElementType | 'prism';
      gold: number;
    }
  | {
      type: 'element_reaction';
      kind: 'steam' | 'electro_frost' | 'toxic_fire' | 'dark_devour';
      x: number;
      y: number;
    }
  | {
      type: 'boss_enter';
      name: string;
      x: number;
      y: number;
      isBoss: boolean;
    }
  | {
      type: 'screen_shake';
      intensity: number;
      duration: number;
    };
