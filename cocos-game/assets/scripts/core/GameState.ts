import { ConfigStore } from '../config/ConfigStore';
import {
  AllyUnitInstance,
  BalanceConfig,
  BreachInfo,
  CommanderState,
  DamageType,
  ElementType,
  EnemyId,
  EnemyInstance,
  FacilityType,
  GameSettings,
  HeroId,
  LaneId,
  LevelConfig,
  MapData,
  Point2D,
  Projectile,
  SuperweaponType,
  TowerInstance,
  VfxEvent,
  WaveWarning,
  ZoneEffect,
} from '../config/GameTypes';
import {
  calculateDamage,
  calculateDamageDetailed,
  computeDisassembleGiantStats,
  computeMindControlStats,
  computePrismLinks,
  xpRequiredForLevel,
} from './CombatRules';
import { clamp, clampToWalkable, dist, distToSegment } from './MathUtils';

interface ScheduledSpawn {
  spawnTime: number;
  lane: LaneId;
  enemy: EnemyId;
  wave: number;
}

export class GameState {
  public readonly level: LevelConfig;
  public readonly mapData: MapData;
  public readonly balance: BalanceConfig;
  public readonly settings: GameSettings;

  public gold: number;
  public baseHp: number;
  public baseMaxHp: number;
  public elapsedTime = 0;
  public currentWave = 0;
  public readonly totalWaves: number;
  public phase: 'playing' | 'victory' | 'defeat' = 'playing';
  public firstBreach: BreachInfo | null = null;

  public readonly activeElement: ElementType;
  public readonly activeSuperweapon: SuperweaponType;
  public superweaponCooldown = 0;
  public nukeRadiationTimer = 0;
  private nukeRadiationTickTimer = 0;

  public commander: CommanderState;
  public towers: TowerInstance[] = [];
  public enemies: EnemyInstance[] = [];
  public allies: AllyUnitInstance[] = [];
  public zones: ZoneEffect[] = [];
  public projectiles: Projectile[] = [];
  public waveWarnings: WaveWarning[] = [];
  public vfxQueue: VfxEvent[] = [];

  private nextUid = 1;
  private spawnQueue: ScheduledSpawn[] = [];
  private rng: () => number;

  constructor(
    level: LevelConfig,
    mapData: MapData,
    commanderHeroId: HeroId,
    options?: {
      forcedElement?: ElementType;
      forcedSuperweapon?: SuperweaponType;
      rng?: () => number;
      settings?: Partial<GameSettings>;
      balance?: BalanceConfig;
    },
  ) {
    this.level = level;
    this.mapData = mapData;
    this.balance = options?.balance ?? ConfigStore.balance;
    this.rng = options?.rng ?? Math.random;
    this.settings = {
      screenShake: options?.settings?.screenShake ?? true,
      strongFlash: options?.settings?.strongFlash ?? true,
      speedMultiplier: options?.settings?.speedMultiplier ?? 1,
    };

    this.gold = level.startGold;
    this.baseHp = level.baseMaxHp;
    this.baseMaxHp = level.baseMaxHp;
    this.totalWaves = level.waves.length;

    const elTypes = ConfigStore.elementTypes;
    const swTypes = ConfigStore.superweaponTypes;
    this.activeElement =
      options?.forcedElement ??
      elTypes[Math.floor(this.rng() * elTypes.length)];
    this.activeSuperweapon =
      options?.forcedSuperweapon ??
      swTypes[Math.floor(this.rng() * swTypes.length)];

    const cmdCfg = ConfigStore.getHero(commanderHeroId);
    const cs = cmdCfg.commanderStats;
    const [spawnX, spawnY] = mapData.commander.spawn;
    this.commander = {
      heroId: commanderHeroId,
      level: 1,
      xp: 0,
      xpToNext: xpRequiredForLevel(1, this.balance.heroProgression),
      hp: cs.maxHp,
      maxHp: cs.maxHp,
      mp: cs.maxMp,
      maxMp: cs.maxMp,
      attack: cs.attack,
      armor: cs.armor,
      magicResist: cs.magicResist,
      critRate: cs.critRate,
      critDamage: cs.critDamage,
      range: cs.range,
      respawnTimer: 0,
      x: spawnX,
      y: spawnY,
      targetX: spawnX,
      targetY: spawnY,
      moving: false,
      attackTimer: 0,
      skillCooldownTimer: 0,
      maxSkillCooldown: cs.skillCooldown,
      facingRight: true,
      animState: 'idle',
      animTimer: 0,
      dashTimer: 0,
    };

    this.buildSpawnSchedule();
  }

  private buildSpawnSchedule(): void {
    let waveStart = this.balance.wave.firstWaveDelay;
    const waveGap = this.balance.wave.waveGapSeconds;

    for (const waveDef of this.level.waves) {
      let maxGroupEnd = 0;
      for (const grp of waveDef.groups) {
        for (let i = 0; i < grp.count; i++) {
          const offset = grp.at + i * grp.interval;
          if (offset > maxGroupEnd) {
            maxGroupEnd = offset;
          }
          this.spawnQueue.push({
            spawnTime: waveStart + offset,
            lane: grp.lane,
            enemy: grp.enemy,
            wave: waveDef.wave,
          });
        }
      }
      waveStart += maxGroupEnd + waveGap;
    }

    this.spawnQueue.sort((a, b) => a.spawnTime - b.spawnTime);
  }

  public getAvailableBarracksHeroes(): HeroId[] {
    return ConfigStore.heroIds.filter((id) => id !== this.commander.heroId);
  }

  public getTowerAtSlot(slotId: string): TowerInstance | undefined {
    return this.towers.find((t) => t.slotId === slotId);
  }

  public hasSuperweaponFacility(): boolean {
    return this.towers.some((t) => t.facility === 'superweapon');
  }

  public getSuperweaponLevel(): number {
    let maxLv = 0;
    for (const t of this.towers) {
      if (t.facility === 'superweapon' && t.level > maxLv) {
        maxLv = t.level;
      }
    }
    return maxLv;
  }

  public canBuildTower(
    slotId: string,
    facility: FacilityType,
    heroId?: HeroId,
  ): { ok: boolean; reason?: string } {
    const slot = this.mapData.towerSlots.find((s) => s.id === slotId);
    if (!slot) {
      return { ok: false, reason: '无效据点' };
    }
    if (this.getTowerAtSlot(slotId)) {
      return { ok: false, reason: '该据点已建造设施' };
    }
    const cost = ConfigStore.facilities[facility].buildCost;
    if (this.gold < cost) {
      return { ok: false, reason: `金币不足（需要 ${cost}）` };
    }
    if (facility === 'barracks') {
      const chosen = heroId ?? this.getAvailableBarracksHeroes()[0];
      if (!chosen || chosen === this.commander.heroId) {
        return { ok: false, reason: '该英雄已担任大统领' };
      }
    }
    return { ok: true };
  }

  public buildTower(
    slotId: string,
    facility: FacilityType,
    heroId?: HeroId,
  ): boolean {
    const check = this.canBuildTower(slotId, facility, heroId);
    if (!check.ok) {
      return false;
    }
    const slot = this.mapData.towerSlots.find((s) => s.id === slotId)!;
    const facCfg = ConfigStore.facilities[facility];
    this.gold -= facCfg.buildCost;

    const assignedHero =
      facility === 'barracks'
        ? heroId ?? this.getAvailableBarracksHeroes()[0]
        : undefined;
    const heroStats = assignedHero
      ? ConfigStore.getHero(assignedHero).garrisonStats
      : undefined;

    const existingPrisms = this.towers.filter((t) => t.facility === 'prism');
    const isPrismMain = facility === 'prism' && existingPrisms.length === 0;

    const tower: TowerInstance = {
      slotId: slot.id,
      x: slot.x,
      y: slot.y,
      facility,
      level: 1,
      totalSpent: facCfg.buildCost,
      attackTimer: 0.2,
      chargeTimer: 0,
      heroId: assignedHero,
      heroLevel: heroStats ? 1 : undefined,
      heroXp: heroStats ? 0 : undefined,
      heroXpToNext: heroStats
        ? xpRequiredForLevel(1, this.balance.heroProgression)
        : undefined,
      heroHp: heroStats?.maxHp,
      heroMaxHp: heroStats?.maxHp,
      heroMp: heroStats ? 0 : undefined,
      heroMaxMp: heroStats?.maxMp,
      heroAttack: heroStats?.attack,
      heroArmor: heroStats?.armor,
      heroMagicResist: heroStats?.magicResist,
      heroCritRate: heroStats?.critRate,
      heroCritDamage: heroStats?.critDamage,
      heroRange: heroStats?.range,
      heroRespawnTimer: heroStats ? 0 : undefined,
      isPrismMain,
      linkedFeeders: [],
      prismMultiplier: 1,
      fireFlashTimer: 0,
      animState: 'idle',
      animTimer: 0,
      facingRight: slot.x < this.mapData.coordinateSpace.width * 0.5,
    };

    this.towers.push(tower);
    this.refreshPrismLinks();

    let label = facCfg.name;
    if (facility === 'matrix') {
      label = `${ConfigStore.elements[this.activeElement].name}矩阵`;
    } else if (facility === 'superweapon') {
      label = ConfigStore.superweapons[this.activeSuperweapon].name;
    } else if (facility === 'barracks' && assignedHero) {
      label = `召唤 ${ConfigStore.getHero(assignedHero).title}`;
    }

    this.vfxQueue.push({
      type: 'ring_burst',
      style: facility === 'barracks' ? 'summon' : undefined,
      x: slot.x,
      y: slot.y,
      radius: 68,
      colorHex: facCfg.colorHex,
      label,
    });
    return true;
  }

  public upgradeTower(slotId: string): boolean {
    const tower = this.getTowerAtSlot(slotId);
    if (!tower) {
      return false;
    }
    const cfg = ConfigStore.facilities[tower.facility];
    if (tower.level > cfg.upgradeCosts.length) {
      return false;
    }
    const cost = cfg.upgradeCosts[tower.level - 1];
    if (this.gold < cost) {
      return false;
    }
    this.gold -= cost;
    tower.totalSpent += cost;
    tower.level += 1;
    this.refreshPrismLinks();

    this.vfxQueue.push({
      type: 'floating_text',
      x: tower.x,
      y: tower.y - 36,
      text: `Lv.${tower.level}`,
      colorHex: '#FFE066',
      important: true,
    });
    return true;
  }

  public sellTower(slotId: string): number {
    const idx = this.towers.findIndex((t) => t.slotId === slotId);
    if (idx < 0) {
      return 0;
    }
    const tower = this.towers[idx];
    const refund = Math.round(
      tower.totalSpent * this.balance.economy.sellRefundRatio,
    );
    this.gold += refund;
    this.towers.splice(idx, 1);
    this.refreshPrismLinks();

    this.vfxQueue.push({
      type: 'floating_text',
      x: tower.x,
      y: tower.y - 24,
      text: `+${refund}G`,
      colorHex: '#FFD54F',
    });
    return refund;
  }

  public setPrismMain(slotId: string): boolean {
    const target = this.getTowerAtSlot(slotId);
    if (!target || target.facility !== 'prism') {
      return false;
    }
    for (const t of this.towers) {
      if (t.facility === 'prism') {
        t.isPrismMain = t.slotId === slotId;
      }
    }
    this.refreshPrismLinks();
    return true;
  }

  public refreshPrismLinks(): void {
    const prismCfg = this.balance.prism;
    const links = computePrismLinks(
      this.towers,
      prismCfg.linkRange,
      prismCfg.feederBonus,
      prismCfg.maxFeeders,
    );
    for (const t of this.towers) {
      if (t.facility === 'prism') {
        t.linkedFeeders = links.mainToFeeders[t.slotId] ?? [];
        t.prismMultiplier = links.multipliers[t.slotId] ?? 1;
      }
    }
  }

  public moveCommanderTo(rawX: number, rawY: number): Point2D {
    if (this.commander.respawnTimer > 0) {
      return { x: this.commander.x, y: this.commander.y };
    }
    const dest = clampToWalkable(
      rawX,
      rawY,
      this.mapData.commander.navigation.walkablePolygons,
    );
    this.commander.targetX = dest.x;
    this.commander.targetY = dest.y;
    this.commander.moving =
      dist(this.commander.x, this.commander.y, dest.x, dest.y) > 4;
    if (Math.abs(dest.x - this.commander.x) > 4) {
      this.commander.facingRight = dest.x >= this.commander.x;
    }
    return dest;
  }

  public castCommanderSkill(aimX?: number, aimY?: number): boolean {
    if (
      this.phase !== 'playing' ||
      this.commander.respawnTimer > 0 ||
      this.commander.skillCooldownTimer > 0
    ) {
      return false;
    }
    const heroCfg = ConfigStore.getHero(this.commander.heroId);
    const mpCost = heroCfg.commanderStats.skillMpCost;
    if (this.commander.mp < mpCost) {
      this.vfxQueue.push({
        type: 'floating_text',
        x: this.commander.x,
        y: this.commander.y - 42,
        text: `蓝量不足 (需${mpCost})`,
        colorHex: '#64B5F6',
        important: true,
      });
      return false;
    }
    this.commander.mp -= mpCost;
    const sp = heroCfg.commanderSkillParams;
    const tx = aimX ?? this.commander.x;
    const ty = aimY ?? this.commander.y;

    this.commander.skillCooldownTimer = heroCfg.commanderStats.skillCooldown;
    this.commander.animState = 'cast';
    this.commander.animTimer = 0.55;
    if (Math.abs(tx - this.commander.x) > 4) {
      this.commander.facingRight = tx >= this.commander.x;
    }

    switch (this.commander.heroId) {
      case 'deepseek': {
        const d = dist(this.commander.x, this.commander.y, tx, ty);
        const maxDash = sp.maxDashDistance ?? 220;
        const ratio = d > maxDash && d > 1 ? maxDash / d : 1;
        const dashDest = clampToWalkable(
          this.commander.x + (tx - this.commander.x) * ratio,
          this.commander.y + (ty - this.commander.y) * ratio,
          this.mapData.commander.navigation.walkablePolygons,
        );
        this.commander.x = dashDest.x;
        this.commander.y = dashDest.y;
        this.commander.targetX = dashDest.x;
        this.commander.targetY = dashDest.y;
        this.commander.moving = false;
        this.commander.dashTimer = 0.35;

        const markRadius = sp.markRadius ?? 170;
        const markDuration = sp.markDuration ?? 6.0;
        const skillDmg = sp.damage ?? 75;
        const targets = this.enemies.filter(
          (e) => !e.dead && dist(e.x, e.y, dashDest.x, dashDest.y) <= markRadius,
        );
        for (const e of targets) {
          e.commanderMarkTimer = Math.max(e.commanderMarkTimer, markDuration);
          this.applyDamageToEnemy(e, skillDmg, true);
        }
        this.vfxQueue.push({
          type: 'ring_burst',
          x: dashDest.x,
          y: dashDest.y,
          radius: markRadius,
          colorHex: heroCfg.colorHex,
          label: heroCfg.commanderSkillName,
        });
        break;
      }
      case 'claude': {
        const radius = sp.zoneRadius ?? 118;
        const duration = sp.zoneDuration ?? 5.0;
        this.zones.push({
          uid: this.nextUid++,
          kind: 'burn',
          x: tx,
          y: ty,
          radius,
          duration,
          remaining: duration,
          dps: sp.zoneDps ?? 52,
          tickTimer: 0,
        });
        this.vfxQueue.push({
          type: 'ring_burst',
          x: tx,
          y: ty,
          radius,
          colorHex: heroCfg.colorHex,
          label: heroCfg.commanderSkillName,
        });
        break;
      }
      case 'chatgpt': {
        const wallPos = clampToWalkable(
          tx,
          ty,
          this.mapData.commander.navigation.walkablePolygons,
        );
        const radius = sp.zoneRadius ?? 95;
        const duration = sp.zoneDuration ?? 5.0;
        this.zones.push({
          uid: this.nextUid++,
          kind: 'shield_wall',
          x: wallPos.x,
          y: wallPos.y,
          radius,
          duration,
          remaining: duration,
          dps: sp.zoneDps ?? 22,
          tickTimer: 0,
        });
        this.vfxQueue.push({
          type: 'ring_burst',
          x: wallPos.x,
          y: wallPos.y,
          radius,
          colorHex: heroCfg.colorHex,
          label: heroCfg.commanderSkillName,
        });
        break;
      }
      case 'gemini': {
        const dx = tx - this.commander.x;
        const dy = ty - this.commander.y;
        const len = Math.max(1, Math.sqrt(dx * dx + dy * dy));
        const laneLength = sp.laneLength ?? 340;
        const duration = sp.zoneDuration ?? 4.5;
        const endX = this.commander.x + (dx / len) * laneLength;
        const endY = this.commander.y + (dy / len) * laneLength;
        this.zones.push({
          uid: this.nextUid++,
          kind: 'star_lane',
          x: this.commander.x,
          y: this.commander.y,
          endX,
          endY,
          radius: sp.laneWidthRadius ?? 75,
          duration,
          remaining: duration,
          dps: sp.zoneDps ?? 66,
          tickTimer: 0,
        });
        this.vfxQueue.push({
          type: 'floating_text',
          x: this.commander.x,
          y: this.commander.y - 40,
          text: `${heroCfg.commanderSkillName}!`,
          colorHex: heroCfg.colorHex,
          important: true,
        });
        break;
      }
      case 'doubao': {
        const radius = sp.zoneRadius ?? 125;
        const freezeDur = sp.freezeDuration ?? 3.0;
        const zoneDur = sp.zoneDuration ?? 3.0;
        const skillDmg = sp.damage ?? 55;
        for (const e of [...this.enemies]) {
          if (!e.dead && dist(e.x, e.y, tx, ty) <= radius) {
            e.freezeTimer = Math.max(e.freezeTimer, freezeDur);
            this.applyDamageToEnemy(e, skillDmg, true);
          }
        }
        this.zones.push({
          uid: this.nextUid++,
          kind: 'freeze',
          x: tx,
          y: ty,
          radius,
          duration: zoneDur,
          remaining: zoneDur,
          dps: sp.zoneDps ?? 18,
          tickTimer: 0,
        });
        this.vfxQueue.push({
          type: 'ring_burst',
          x: tx,
          y: ty,
          radius,
          colorHex: heroCfg.colorHex,
          label: heroCfg.commanderSkillName,
        });
        break;
      }
    }

    this.vfxQueue.push({ type: 'screen_shake', intensity: 6, duration: 0.22 });
    return true;
  }

  public canCastSuperweapon(): boolean {
    return (
      this.phase === 'playing' &&
      this.hasSuperweaponFacility() &&
      this.superweaponCooldown <= 0
    );
  }

  public castSuperweapon(): boolean {
    if (!this.canCastSuperweapon()) {
      return false;
    }

    const level = this.getSuperweaponLevel();
    const levelScale = 1 + (level - 1) * this.balance.economy.superweaponLevelBonus;
    const swCfg = ConfigStore.superweapons[this.activeSuperweapon];
    const swBal = this.balance.superweapons;
    this.superweaponCooldown = swCfg.cooldown;

    if (this.activeSuperweapon === 'nuke') {
      const nukeCfg = swBal.nuke;
      const dmg = Math.round(nukeCfg.initialDamage * levelScale);
      for (const e of [...this.enemies]) {
        if (!e.dead) {
          this.applyDamageToEnemy(e, dmg, true);
        }
      }
      this.nukeRadiationTimer = nukeCfg.radiationDuration;
      this.nukeRadiationTickTimer = nukeCfg.radiationTickInterval;
      this.vfxQueue.push({
        type: 'nuke',
        x: this.mapData.coordinateSpace.width * 0.5,
        y: this.mapData.coordinateSpace.height * 0.45,
      });
      this.vfxQueue.push({
        type: 'screen_shake',
        intensity: 14,
        duration: 0.45,
      });
      return true;
    }

    if (this.activeSuperweapon === 'mind_control') {
      const mcCfg = swBal.mind_control;
      const eligible = this.enemies.filter((e) => !e.dead && !e.isBoss);
      const count = mcCfg.count + (level >= 3 ? mcCfg.bonusCountAtLv3 : 0);
      const picked = this.pickRandomDistinct(eligible, count);
      if (picked.length === 0) {
        this.superweaponCooldown = mcCfg.emptyRetryCooldown;
        this.vfxQueue.push({
          type: 'floating_text',
          x: this.commander.x,
          y: this.commander.y - 40,
          text: '无有效转化目标',
          colorHex: '#FFAB91',
        });
        return false;
      }

      const targets: Point2D[] = [];
      for (const e of picked) {
        const enemyCfg = ConfigStore.getEnemy(e.configId);
        const stats = computeMindControlStats(enemyCfg, this.balance);
        this.allies.push({
          uid: this.nextUid++,
          sourceEnemyId: e.configId,
          name: `转化·${enemyCfg.name}`,
          kind: 'mind_control',
          x: e.x,
          y: e.y,
          hp: stats.hp,
          maxHp: stats.maxHp,
          attack: stats.attack,
          attackInterval: stats.attackInterval,
          attackRange: Math.max(60, enemyCfg.attackRange),
          moveSpeed: stats.moveSpeed,
          armor: stats.armor,
          lifeTimer: mcCfg.duration,
          maxLife: mcCfg.duration,
          attackTimer: 0.2,
          renderScale: enemyCfg.renderScale,
          facingRight: !e.facingRight,
          animState: 'idle',
          animTimer: 0,
          dead: false,
        });
        targets.push({ x: e.x, y: e.y });
        e.dead = true;
        e.deathFadeTimer = 0;
      }
      this.enemies = this.enemies.filter((e) => !e.dead);
      this.vfxQueue.push({ type: 'mind_control', targets });
      this.vfxQueue.push({
        type: 'screen_shake',
        intensity: 8,
        duration: 0.25,
      });
      return true;
    }

    const disCfg = swBal.disassemble;
    const eligible = this.enemies.filter((e) => !e.dead && !e.isBoss);
    const count = disCfg.count + (level >= 3 ? disCfg.bonusCountAtLv3 : 0);
    const picked = this.pickRandomDistinct(eligible, count);
    if (picked.length === 0) {
      this.superweaponCooldown = disCfg.emptyRetryCooldown;
      this.vfxQueue.push({
        type: 'floating_text',
        x: this.commander.x,
        y: this.commander.y - 40,
        text: '无有效吸收目标',
        colorHex: '#FFAB91',
      });
      return false;
    }

    const absorbedConfigs = picked.map((e) => ConfigStore.getEnemy(e.configId));
    const giantStats = computeDisassembleGiantStats(
      absorbedConfigs,
      this.balance,
    );
    let sumX = 0;
    let sumY = 0;
    const sources: Point2D[] = [];

    for (const e of picked) {
      sumX += e.x;
      sumY += e.y;
      sources.push({ x: e.x, y: e.y });
      e.dead = true;
      e.deathFadeTimer = 0;
    }
    this.enemies = this.enemies.filter((e) => !e.dead);

    const spawnX = sumX / picked.length;
    const spawnY = sumY / picked.length;
    this.allies.push({
      uid: this.nextUid++,
      sourceEnemyId: 'super-giant',
      name: '重组超级巨人',
      kind: 'super_giant',
      x: spawnX,
      y: spawnY,
      hp: giantStats.hp,
      maxHp: giantStats.maxHp,
      attack: giantStats.attack,
      attackInterval: giantStats.attackInterval,
      attackRange: disCfg.giantAttackRange,
      moveSpeed: giantStats.moveSpeed,
      armor: giantStats.armor,
      lifeTimer: disCfg.duration,
      maxLife: disCfg.duration,
      attackTimer: 0.2,
      renderScale: disCfg.giantRenderScale,
      facingRight: true,
      animState: 'idle',
      animTimer: 0,
      dead: false,
    });

    this.vfxQueue.push({
      type: 'disassemble',
      sources,
      destX: spawnX,
      destY: spawnY,
    });
    this.vfxQueue.push({
      type: 'screen_shake',
      intensity: 11,
      duration: 0.35,
    });
    return true;
  }

  private pickRandomDistinct<T>(items: T[], count: number): T[] {
    const pool = [...items];
    const result: T[] = [];
    while (pool.length > 0 && result.length < count) {
      const idx = Math.floor(this.rng() * pool.length);
      result.push(pool[idx]);
      pool.splice(idx, 1);
    }
    return result;
  }

  public update(rawDt: number): void {
    if (this.phase !== 'playing') {
      return;
    }
    const dt = Math.min(rawDt, 0.1) * this.settings.speedMultiplier;
    this.elapsedTime += dt;

    if (this.superweaponCooldown > 0) {
      this.superweaponCooldown = Math.max(0, this.superweaponCooldown - dt);
    }
    if (this.commander.skillCooldownTimer > 0) {
      this.commander.skillCooldownTimer = Math.max(
        0,
        this.commander.skillCooldownTimer - dt,
      );
    }

    this.processWaveSpawns();
    this.updateWaveWarnings();
    this.updateNukeRadiation(dt);
    this.updateZones(dt);
    this.updateCommander(dt);
    this.updateTowers(dt);
    this.updateProjectiles(dt);
    this.updateAllies(dt);
    this.updateEnemies(dt);
    this.checkEndConditions();
  }

  private processWaveSpawns(): void {
    while (
      this.spawnQueue.length > 0 &&
      this.spawnQueue[0].spawnTime <= this.elapsedTime
    ) {
      const item = this.spawnQueue.shift()!;
      if (item.wave > this.currentWave) {
        this.currentWave = item.wave;
      }
      this.spawnEnemy(item.enemy, item.lane);
    }
  }

  private updateWaveWarnings(): void {
    const windowSec = this.balance.wave.warningLeadSeconds;
    const grouped = new Map<string, WaveWarning>();

    for (const item of this.spawnQueue) {
      const delta = item.spawnTime - this.elapsedTime;
      if (delta < 0 || delta > windowSec) {
        continue;
      }
      const key = `${item.lane}:${item.enemy}:${item.wave}`;
      const existing = grouped.get(key);
      if (existing) {
        existing.count += 1;
        if (delta < existing.secondsLeft) {
          existing.secondsLeft = delta;
        }
      } else {
        grouped.set(key, {
          lane: item.lane,
          enemyId: item.enemy,
          enemyName: ConfigStore.getEnemy(item.enemy).name,
          secondsLeft: delta,
          count: 1,
        });
      }
    }
    this.waveWarnings = Array.from(grouped.values());
  }

  private spawnEnemy(enemyId: EnemyId, lane: LaneId): void {
    const cfg = ConfigStore.getEnemy(enemyId);
    const route = this.mapData.enemyRoutes[lane];
    const [sx, sy] = route[0];

    this.enemies.push({
      uid: this.nextUid++,
      configId: enemyId,
      name: cfg.name,
      lane,
      waypointIndex: 1,
      x: sx,
      y: sy,
      hp: cfg.maxHp,
      maxHp: cfg.maxHp,
      baseSpeed: cfg.moveSpeed,
      baseAttack: cfg.attack,
      armor: cfg.armor,
      damageType: cfg.damageType,
      magicResist: cfg.magicResist,
      xpReward: cfg.xpReward,
      rewardGold: cfg.rewardGold,
      baseDamage: cfg.baseDamage,
      isBoss: cfg.isBoss,
      renderScale: cfg.renderScale,
      routeProgress: 0,
      facingRight: lane === 'left',
      animState: 'move',
      animTimer: 0,
      attackTimer: 0,
      hasteCooldownTimer: cfg.hasteCooldown ? 1.5 : 0,
      burnTimer: 0,
      burnDps: 0,
      slowTimer: 0,
      slowRatio: 0,
      freezeTimer: 0,
      poisonStacks: 0,
      poisonTickTimer: 0.5,
      darkMarkTimer: 0,
      commanderMarkTimer: 0,
      armorShredTimer: 0,
      armorShredAmount: 0,
      hasteTimer: 0,
      hasteBonus: 0,
      blockedByWallTimer: 0,
      dead: false,
      deathFadeTimer: 0,
    });
  }

  private updateNukeRadiation(dt: number): void {
    if (this.nukeRadiationTimer <= 0) {
      return;
    }
    const nukeCfg = this.balance.superweapons.nuke;
    this.nukeRadiationTimer = Math.max(0, this.nukeRadiationTimer - dt);
    this.nukeRadiationTickTimer -= dt;
    if (this.nukeRadiationTickTimer <= 0) {
      this.nukeRadiationTickTimer += nukeCfg.radiationTickInterval;
      const tickDmg = Math.round(
        nukeCfg.radiationDps * nukeCfg.radiationTickInterval,
      );
      for (const e of [...this.enemies]) {
        if (!e.dead) {
          this.applyDamageToEnemy(e, tickDmg, true, false);
        }
      }
    }
  }

  private updateZones(dt: number): void {
    const chatgptParams = ConfigStore.getHero('chatgpt').commanderSkillParams;
    const wallShred = chatgptParams.wallArmorShred ?? 0.25;
    const wallShredDur = chatgptParams.wallArmorShredDuration ?? 1.0;

    for (const z of this.zones) {
      z.remaining -= dt;
      z.tickTimer -= dt;
      const shouldTick = z.tickTimer <= 0;
      if (shouldTick) {
        z.tickTimer += 0.5;
      }

      for (const e of [...this.enemies]) {
        if (e.dead) {
          continue;
        }
        const inside =
          z.kind === 'star_lane' &&
          z.endX !== undefined &&
          z.endY !== undefined
            ? distToSegment(e.x, e.y, z.x, z.y, z.endX, z.endY) <= z.radius
            : dist(e.x, e.y, z.x, z.y) <= z.radius;

        if (!inside) {
          continue;
        }

        if (z.kind === 'shield_wall') {
          e.blockedByWallTimer = 0.2;
          e.armorShredTimer = Math.max(e.armorShredTimer, wallShredDur);
          e.armorShredAmount = Math.max(e.armorShredAmount, wallShred);
        }

        if (shouldTick && z.dps > 0) {
          this.applyDamageToEnemy(e, Math.round(z.dps * 0.5), true, false);
        }
      }
    }
    this.zones = this.zones.filter((z) => z.remaining > 0);
  }

  private updateCommander(dt: number): void {
    const cmd = this.commander;
    const cfg = ConfigStore.getHero(cmd.heroId);

    if (cmd.respawnTimer > 0) {
      cmd.respawnTimer = Math.max(0, cmd.respawnTimer - dt);
      cmd.moving = false;
      cmd.animState = 'idle';
      if (cmd.respawnTimer <= 0) {
        cmd.hp = cmd.maxHp;
        cmd.mp = cmd.maxMp;
        cmd.animState = 'idle';
        this.vfxQueue.push({
          type: 'floating_text',
          x: cmd.x,
          y: cmd.y - 46,
          text: '统领复活!',
          colorHex: '#81C784',
          important: true,
        });
      }
      return;
    }

    cmd.hp = Math.min(cmd.maxHp, cmd.hp + cfg.commanderStats.hpRegen * dt);
    cmd.mp = Math.min(cmd.maxMp, cmd.mp + cfg.commanderStats.mpRegen * dt);

    if (cmd.dashTimer > 0) {
      cmd.dashTimer = Math.max(0, cmd.dashTimer - dt);
    }
    if (cmd.animTimer > 0) {
      cmd.animTimer -= dt;
      if (cmd.animTimer <= 0) {
        cmd.animState = 'idle';
      }
    }

    if (cmd.moving) {
      const dx = cmd.targetX - cmd.x;
      const dy = cmd.targetY - cmd.y;
      const d = Math.sqrt(dx * dx + dy * dy);
      const step = cfg.commanderStats.moveSpeed * dt;
      if (d <= step) {
        cmd.x = cmd.targetX;
        cmd.y = cmd.targetY;
        cmd.moving = false;
      } else {
        cmd.x += (dx / d) * step;
        cmd.y += (dy / d) * step;
        cmd.facingRight = dx >= 0;
      }
      return;
    }

    cmd.attackTimer -= dt;
    if (cmd.attackTimer <= 0) {
      const target = this.pickEnemyInRange(
        cmd.x,
        cmd.y,
        cmd.range,
        cmd.heroId === 'deepseek',
      );
      if (target) {
        cmd.attackTimer = cfg.commanderStats.attackInterval;
        cmd.facingRight = target.x >= cmd.x;
        cmd.animState = 'attack';
        cmd.animTimer = 0.32;
        cmd.mp = Math.min(cmd.maxMp, cmd.mp + cfg.commanderStats.mpGainOnAttack);
        this.performHeroAttack(
          cmd.x,
          cmd.y,
          target,
          cmd.attack,
          cmd.heroId,
          1,
          {
            damageType: cfg.damageType,
            critRate: cmd.critRate,
            critDamage: cmd.critDamage,
          },
        );
      } else {
        cmd.attackTimer = 0.1;
      }
    }
  }

  private updateTowers(dt: number): void {
    const prismCfg = this.balance.prism;
    const lvBonus = this.balance.economy.towerLevelDamageBonus;

    for (const tower of this.towers) {
      if (tower.fireFlashTimer > 0) {
        tower.fireFlashTimer = Math.max(0, tower.fireFlashTimer - dt);
      }
      if (tower.animTimer > 0) {
        tower.animTimer -= dt;
        if (tower.animTimer <= 0) {
          tower.animState = 'idle';
        }
      }

      if (tower.facility === 'superweapon') {
        continue;
      }

      if (tower.facility === 'barracks' && tower.heroId) {
        const heroCfg = ConfigStore.getHero(tower.heroId);
        if ((tower.heroRespawnTimer ?? 0) > 0) {
          tower.heroRespawnTimer = Math.max(
            0,
            (tower.heroRespawnTimer ?? 0) - dt,
          );
          tower.animState = 'idle';
          if (tower.heroRespawnTimer <= 0) {
            tower.heroHp = tower.heroMaxHp ?? heroCfg.garrisonStats.maxHp;
            tower.heroMp = tower.heroMaxMp ?? heroCfg.garrisonStats.maxMp;
            tower.animState = 'idle';
            this.vfxQueue.push({
              type: 'floating_text',
              x: tower.x,
              y: tower.y - 46,
              text: '英雄复活!',
              colorHex: '#81C784',
              important: true,
            });
          }
          continue;
        }
        const maxHp = tower.heroMaxHp ?? heroCfg.garrisonStats.maxHp;
        const maxMp = tower.heroMaxMp ?? heroCfg.garrisonStats.maxMp;
        tower.heroHp = Math.min(
          maxHp,
          (tower.heroHp ?? maxHp) + heroCfg.garrisonStats.hpRegen * dt,
        );
        tower.heroMp = Math.min(
          maxMp,
          (tower.heroMp ?? 0) + heroCfg.garrisonStats.mpRegen * dt,
        );
      }

      const levelMult = 1 + (tower.level - 1) * lvBonus;
      tower.attackTimer -= dt;
      if (tower.attackTimer > 0) {
        continue;
      }

      if (tower.facility === 'barracks' && tower.heroId) {
        const heroCfg = ConfigStore.getHero(tower.heroId);
        const range = tower.heroRange ?? heroCfg.garrisonStats.range;
        const target = this.pickEnemyInRange(
          tower.x,
          tower.y,
          range,
          Boolean(heroCfg.garrisonStats.prioritizeClosestToBase),
        );
        if (!target) {
          tower.attackTimer = 0.15;
          continue;
        }
        const maxMp = tower.heroMaxMp ?? heroCfg.garrisonStats.maxMp;
        const isEmpowered = (tower.heroMp ?? 0) >= maxMp && maxMp > 0;
        const empowerMult = isEmpowered
          ? this.balance.heroProgression.garrisonEmpoweredMultiplier
          : 1;
        if (isEmpowered) {
          tower.heroMp = 0;
          this.vfxQueue.push({
            type: 'floating_text',
            x: tower.x,
            y: tower.y - 48,
            text: '满蓝强击!',
            colorHex: '#64B5F6',
            important: true,
          });
        } else {
          tower.heroMp = Math.min(
            maxMp,
            (tower.heroMp ?? 0) + heroCfg.garrisonStats.mpGainOnAttack,
          );
        }

        tower.attackTimer = heroCfg.garrisonStats.attackInterval;
        tower.facingRight = target.x >= tower.x;
        tower.animState = 'attack';
        tower.animTimer = 0.32;
        tower.fireFlashTimer = 0.18;
        const baseAtk = tower.heroAttack ?? heroCfg.garrisonStats.attack;
        this.performHeroAttack(
          tower.x,
          tower.y,
          target,
          Math.round(baseAtk * levelMult * empowerMult),
          tower.heroId,
          tower.level,
          {
            damageType: heroCfg.damageType,
            critRate: tower.heroCritRate ?? heroCfg.garrisonStats.critRate,
            critDamage:
              tower.heroCritDamage ?? heroCfg.garrisonStats.critDamage,
            isEmpowered,
          },
        );
      } else if (tower.facility === 'prism') {
        if (tower.prismMultiplier <= 0) {
          tower.attackTimer = 0.25;
          continue;
        }
        const target = this.pickEnemyInRange(
          tower.x,
          tower.y,
          prismCfg.attackRange,
          true,
        );
        if (!target) {
          tower.attackTimer = 0.15;
          continue;
        }
        tower.attackTimer = prismCfg.attackInterval;
        tower.fireFlashTimer = 0.35;
        tower.lastTargetPos = { x: target.x, y: target.y };

        const dmg = Math.round(
          prismCfg.baseDamage * levelMult * tower.prismMultiplier,
        );
        this.applyDamageToEnemy(target, dmg, true);

        const feederPoints: Point2D[] = [];
        for (const fid of tower.linkedFeeders) {
          const feeder = this.getTowerAtSlot(fid);
          if (feeder) {
            feeder.fireFlashTimer = 0.35;
            feederPoints.push({ x: feeder.x, y: feeder.y });
          }
        }
        this.vfxQueue.push({
          type: 'laser',
          fromX: tower.x,
          fromY: tower.y,
          toX: target.x,
          toY: target.y,
          feeders: feederPoints,
          power: tower.prismMultiplier,
        });
      } else if (tower.facility === 'matrix') {
        const elCfg = ConfigStore.elements[this.activeElement];
        const target = this.pickEnemyInRange(
          tower.x,
          tower.y,
          elCfg.range,
          true,
        );
        if (!target) {
          tower.attackTimer = 0.15;
          continue;
        }
        tower.attackTimer = elCfg.attackInterval;
        tower.fireFlashTimer = 0.28;
        this.triggerElementMatrixAttack(
          tower.x,
          tower.y,
          target,
          Math.round(elCfg.baseDamage * levelMult),
        );
      }
    }
  }

  private performHeroAttack(
    originX: number,
    originY: number,
    target: EnemyInstance,
    damage: number,
    heroId: HeroId,
    level: number,
    combatOpts?: {
      damageType: DamageType;
      critRate: number;
      critDamage: number;
      isEmpowered?: boolean;
    },
  ): void {
    const cfg = ConfigStore.getHero(heroId);
    const g = cfg.garrisonStats;
    const damageType = combatOpts?.damageType ?? cfg.damageType;
    const critRate = combatOpts?.critRate ?? g.critRate;
    const critDamage = combatOpts?.critDamage ?? g.critDamage;

    if (heroId === 'chatgpt') {
      target.armorShredTimer = Math.max(
        target.armorShredTimer,
        g.armorShredDuration ?? 4.0,
      );
      target.armorShredAmount = Math.max(
        target.armorShredAmount,
        g.armorShred ?? 0.3,
      );
      this.applyDamageToEnemy(target, damage, false, true, {
        damageType,
        critRate,
        critDamage,
      });
      this.vfxQueue.push({
        type: 'ring_burst',
        x: target.x,
        y: target.y,
        radius: 42,
        colorHex: cfg.colorHex,
      });
      return;
    }

    if (heroId === 'gemini') {
      const dx = target.x - originX;
      const dy = target.y - originY;
      const len = Math.max(1, Math.sqrt(dx * dx + dy * dy));
      const beamLen = g.range + (g.beamExtraRange ?? 40);
      const hitRadius = g.beamHitRadius ?? 36;
      const ex = originX + (dx / len) * beamLen;
      const ey = originY + (dy / len) * beamLen;

      let hits = 0;
      for (const e of [...this.enemies]) {
        if (
          !e.dead &&
          distToSegment(e.x, e.y, originX, originY, ex, ey) <= hitRadius
        ) {
          this.applyDamageToEnemy(e, damage, true, true, {
            damageType,
            critRate,
            critDamage,
          });
          hits++;
          if (hits >= (g.pierceCount ?? 4) + level - 1) {
            break;
          }
        }
      }
      this.vfxQueue.push({
        type: 'chain_lightning',
        points: [
          { x: originX, y: originY },
          { x: ex, y: ey },
        ],
        colorHex: cfg.colorHex,
      });
      return;
    }

    const kind =
      heroId === 'claude' ? 'cannon' : heroId === 'doubao' ? 'frost' : 'bolt';
    const isCrit = critRate > 0 && this.rng() < critRate;
    const finalRawDamage = isCrit ? Math.round(damage * critDamage) : damage;
    this.projectiles.push({
      uid: this.nextUid++,
      kind,
      x: originX,
      y: originY,
      targetX: target.x,
      targetY: target.y,
      targetUid: target.uid,
      speed: g.projectileSpeed ?? 520,
      damage: finalRawDamage,
      damageType,
      isCrit,
      splashRadius: g.splashRadius,
      slowRatio: g.slowRatio,
      slowDuration: g.slowDuration,
      colorHex: cfg.colorHex,
      done: false,
    });
  }

  private triggerElementMatrixAttack(
    originX: number,
    originY: number,
    primary: EnemyInstance,
    damage: number,
  ): void {
    const el = this.activeElement;
    const elCfg = ConfigStore.elements[el];
    const elBal = this.balance.elements;

    switch (el) {
      case 'fire': {
        const p = elBal.fire;
        for (const e of [...this.enemies]) {
          if (!e.dead && dist(e.x, e.y, primary.x, primary.y) <= p.radius) {
            e.burnTimer = Math.max(e.burnTimer, p.burnDuration);
            e.burnDps = Math.max(e.burnDps, p.burnDps);
            this.applyDamageToEnemy(e, damage, true);
          }
        }
        this.vfxQueue.push({
          type: 'ring_burst',
          style: this.activeElement === 'electric' ? undefined : this.activeElement,
          x: primary.x,
          y: primary.y,
          radius: p.radius,
          colorHex: elCfg.colorHex,
        });
        break;
      }
      case 'ice': {
        const p = elBal.ice;
        for (const e of [...this.enemies]) {
          if (!e.dead && dist(e.x, e.y, primary.x, primary.y) <= p.radius) {
            e.slowTimer = Math.max(e.slowTimer, p.slowDuration);
            e.slowRatio = Math.max(e.slowRatio, p.slowRatio);
            e.burnTimer = Math.max(e.burnTimer, p.frostDotDuration);
            e.burnDps = Math.max(e.burnDps, p.frostDotDps);
            this.applyDamageToEnemy(e, damage, true);
          }
        }
        this.vfxQueue.push({
          type: 'ring_burst',
          style: this.activeElement === 'electric' ? undefined : this.activeElement,
          x: primary.x,
          y: primary.y,
          radius: p.radius,
          colorHex: elCfg.colorHex,
        });
        break;
      }
      case 'electric': {
        const p = elBal.electric;
        const points: Point2D[] = [{ x: originX, y: originY }];
        const hitIds = new Set<number>();
        let curr: EnemyInstance | null = primary;
        let currDmg = damage;

        for (let hop = 0; hop < p.maxJumps && curr; hop++) {
          hitIds.add(curr.uid);
          points.push({ x: curr.x, y: curr.y });
          this.applyDamageToEnemy(curr, currDmg, true);
          currDmg = Math.max(
            p.minJumpDamage,
            Math.round(currDmg * p.damageDecay),
          );

          let next: EnemyInstance | null = null;
          let bestDist = p.jumpRange;
          for (const candidate of this.enemies) {
            if (candidate.dead || hitIds.has(candidate.uid)) {
              continue;
            }
            const d = dist(curr.x, curr.y, candidate.x, candidate.y);
            if (d < bestDist) {
              bestDist = d;
              next = candidate;
            }
          }
          curr = next;
        }
        this.vfxQueue.push({
          type: 'chain_lightning',
          points,
          colorHex: elCfg.colorHex,
        });
        break;
      }
      case 'poison': {
        const p = elBal.poison;
        for (const e of [...this.enemies]) {
          if (!e.dead && dist(e.x, e.y, primary.x, primary.y) <= p.radius) {
            e.poisonStacks += 1;
            this.applyDamageToEnemy(e, damage, true);
          }
        }
        this.vfxQueue.push({
          type: 'ring_burst',
          style: this.activeElement === 'electric' ? undefined : this.activeElement,
          x: primary.x,
          y: primary.y,
          radius: p.radius,
          colorHex: elCfg.colorHex,
        });
        break;
      }
      case 'dark': {
        const p = elBal.dark;
        for (const e of [...this.enemies]) {
          if (!e.dead && dist(e.x, e.y, primary.x, primary.y) <= p.radius) {
            e.darkMarkTimer = Math.max(e.darkMarkTimer, p.markDuration);
            this.applyDamageToEnemy(e, damage, true);
          }
        }
        this.vfxQueue.push({
          type: 'ring_burst',
          style: this.activeElement === 'electric' ? undefined : this.activeElement,
          x: primary.x,
          y: primary.y,
          radius: p.radius,
          colorHex: elCfg.colorHex,
        });
        break;
      }
    }
  }

  private updateProjectiles(dt: number): void {
    for (const p of this.projectiles) {
      if (p.done) {
        continue;
      }
      if (p.targetUid !== undefined) {
        const target = this.enemies.find(
          (e) => e.uid === p.targetUid && !e.dead,
        );
        if (target) {
          p.targetX = target.x;
          p.targetY = target.y;
        }
      }

      const dx = p.targetX - p.x;
      const dy = p.targetY - p.y;
      const d = Math.sqrt(dx * dx + dy * dy);
      const step = p.speed * dt;

      if (d <= step + 8) {
        p.x = p.targetX;
        p.y = p.targetY;
        p.done = true;

        if (p.splashRadius && p.splashRadius > 0) {
          for (const e of [...this.enemies]) {
            if (!e.dead && dist(e.x, e.y, p.x, p.y) <= p.splashRadius) {
              if (p.slowRatio && p.slowDuration) {
                e.slowTimer = Math.max(e.slowTimer, p.slowDuration);
                e.slowRatio = Math.max(e.slowRatio, p.slowRatio);
              }
              this.applyDamageToEnemy(e, p.damage, false, true, {
                damageType: p.damageType,
                isCritOverride: p.isCrit,
              });
            }
          }
          this.vfxQueue.push({
            type: 'ring_burst',
            x: p.x,
            y: p.y,
            radius: p.splashRadius,
            colorHex: p.colorHex,
          });
        } else {
          const hit =
            this.enemies.find((e) => e.uid === p.targetUid && !e.dead) ??
            this.pickEnemyInRange(p.x, p.y, 48, true);
          if (hit) {
            this.applyDamageToEnemy(hit, p.damage, false, true, {
              damageType: p.damageType,
              isCritOverride: p.isCrit,
            });
          }
        }
      } else {
        p.x += (dx / d) * step;
        p.y += (dy / d) * step;
      }
    }
    this.projectiles = this.projectiles.filter((p) => !p.done);
  }

  private updateAllies(dt: number): void {
    for (const ally of this.allies) {
      if (ally.dead) {
        continue;
      }
      ally.lifeTimer -= dt;
      if (ally.lifeTimer <= 0) {
        ally.dead = true;
        continue;
      }
      if (ally.animTimer > 0) {
        ally.animTimer -= dt;
        if (ally.animTimer <= 0) {
          ally.animState = 'idle';
        }
      }
      if (ally.attackTimer > 0) {
        ally.attackTimer -= dt;
      }

      const target = this.pickNearestEnemy(ally.x, ally.y);
      if (!target) {
        ally.animState = 'idle';
        continue;
      }

      const d = dist(ally.x, ally.y, target.x, target.y);
      ally.facingRight = target.x >= ally.x;

      if (d <= ally.attackRange) {
        if (ally.attackTimer <= 0) {
          ally.attackTimer = ally.attackInterval;
          ally.animState = 'attack';
          ally.animTimer = 0.3;
          this.applyDamageToEnemy(target, ally.attack, false);
        }
      } else {
        const dx = target.x - ally.x;
        const dy = target.y - ally.y;
        ally.x += (dx / d) * ally.moveSpeed * dt;
        ally.y += (dy / d) * ally.moveSpeed * dt;
        ally.animState = 'move';
      }
    }
    this.allies = this.allies.filter((a) => !a.dead);
  }

  private updateEnemies(dt: number): void {
    const poisonPct = this.balance.elements.poison.percentMaxHpPerSecPerStack;
    const minSpd = this.balance.combat.minEnemySpeedMultiplier;
    const maxSpd = this.balance.combat.maxEnemySpeedMultiplier;

    for (const e of [...this.enemies]) {
      if (e.dead) {
        e.deathFadeTimer -= dt;
        continue;
      }

      if (e.animTimer > 0) {
        e.animTimer -= dt;
        if (e.animTimer <= 0) {
          e.animState = 'move';
        }
      }
      if (e.slowTimer > 0) {
        e.slowTimer = Math.max(0, e.slowTimer - dt);
        if (e.slowTimer === 0) e.slowRatio = 0;
      }
      if (e.freezeTimer > 0) {
        e.freezeTimer = Math.max(0, e.freezeTimer - dt);
      }
      if (e.darkMarkTimer > 0) {
        e.darkMarkTimer = Math.max(0, e.darkMarkTimer - dt);
      }
      if (e.commanderMarkTimer > 0) {
        e.commanderMarkTimer = Math.max(0, e.commanderMarkTimer - dt);
      }
      if (e.armorShredTimer > 0) {
        e.armorShredTimer = Math.max(0, e.armorShredTimer - dt);
        if (e.armorShredTimer === 0) e.armorShredAmount = 0;
      }
      if (e.hasteTimer > 0) {
        e.hasteTimer = Math.max(0, e.hasteTimer - dt);
        if (e.hasteTimer === 0) e.hasteBonus = 0;
      }
      if (e.blockedByWallTimer > 0) {
        e.blockedByWallTimer = Math.max(0, e.blockedByWallTimer - dt);
      }

      if (e.burnTimer > 0) {
        e.burnTimer = Math.max(0, e.burnTimer - dt);
        e.hp -= e.burnDps * dt;
        if (e.hp <= 0) {
          this.killEnemy(e);
          continue;
        }
      }

      if (e.poisonStacks > 0) {
        e.poisonTickTimer -= dt;
        if (e.poisonTickTimer <= 0) {
          e.poisonTickTimer += 1.0;
          const poisonDmg = Math.max(
            1,
            Math.round(e.maxHp * poisonPct * e.poisonStacks),
          );
          this.applyDamageToEnemy(e, poisonDmg, true, false);
          if (e.dead) {
            continue;
          }
        }
      }

      const cfg = ConfigStore.getEnemy(e.configId);
      if (cfg.hasteCooldown && e.freezeTimer <= 0) {
        e.hasteCooldownTimer -= dt;
        if (e.hasteCooldownTimer <= 0) {
          e.hasteCooldownTimer = cfg.hasteCooldown;
          e.animState = 'attack';
          e.animTimer = 0.45;
          const r = cfg.hasteRadius ?? 170;
          for (const allyEnemy of this.enemies) {
            if (!allyEnemy.dead && dist(e.x, e.y, allyEnemy.x, allyEnemy.y) <= r) {
              allyEnemy.hasteTimer = Math.max(
                allyEnemy.hasteTimer,
                cfg.hasteDuration ?? 3.5,
              );
              allyEnemy.hasteBonus = Math.max(
                allyEnemy.hasteBonus,
                cfg.hasteBonus ?? 0.35,
              );
            }
          }
          this.vfxQueue.push({
            type: 'ring_burst',
            x: e.x,
            y: e.y,
            radius: r,
            colorHex: '#CE93D8',
            label: '萨满急行',
          });
        }
      }

      if (e.freezeTimer > 0) {
        continue;
      }

      if (e.attackTimer > 0) {
        e.attackTimer -= dt;
      }
      const blockingAlly = this.allies.find(
        (a) => !a.dead && dist(e.x, e.y, a.x, a.y) <= cfg.attackRange,
      );
      if (blockingAlly) {
        e.facingRight = blockingAlly.x >= e.x;
        if (e.attackTimer <= 0) {
          e.attackTimer = cfg.attackInterval;
          e.animState = 'attack';
          e.animTimer = 0.35;
          const dmg = calculateDamage(
            e.baseAttack,
            {
              damageType: e.damageType,
              armor: blockingAlly.armor,
              armorShred: 0,
              magicResist: 0,
              darkMarked: false,
              commanderMarked: false,
            },
            this.balance,
          );
          blockingAlly.hp -= dmg;
          if (blockingAlly.hp <= 0) {
            blockingAlly.dead = true;
          }
        }
        continue;
      }

      if (
        this.commander.respawnTimer <= 0 &&
        dist(e.x, e.y, this.commander.x, this.commander.y) <=
          cfg.attackRange + 14
      ) {
        e.facingRight = this.commander.x >= e.x;
        if (e.attackTimer <= 0) {
          e.attackTimer = cfg.attackInterval;
          e.animState = 'attack';
          e.animTimer = 0.35;
          const dmgRes = calculateDamageDetailed(
            e.baseAttack,
            {
              damageType: e.damageType,
              armor: this.commander.armor,
              armorShred: 0,
              magicResist: this.commander.magicResist,
              darkMarked: false,
              commanderMarked: false,
            },
            this.balance,
            this.rng,
          );
          this.commander.hp = Math.max(0, this.commander.hp - dmgRes.damage);
          this.vfxQueue.push({
            type: 'floating_text',
            x: this.commander.x,
            y: this.commander.y - 34,
            text: `-${dmgRes.damage}`,
            colorHex: '#EF5350',
          });
          if (this.commander.hp <= 0) {
            this.commander.hp = 0;
            this.commander.moving = false;
            this.commander.animState = 'idle';
            this.commander.respawnTimer =
              this.balance.heroProgression.commanderRespawnSeconds;
            this.vfxQueue.push({
              type: 'floating_text',
              x: this.commander.x,
              y: this.commander.y - 48,
              text: '统领阵亡!',
              colorHex: '#FF5252',
              important: true,
            });
          }
        }
        continue;
      }

      if (e.attackTimer <= 0) {
        const targetBarracks = this.towers.find(
          (t) =>
            t.facility === 'barracks' &&
            t.heroId &&
            (t.heroRespawnTimer ?? 0) <= 0 &&
            (t.heroHp ?? 0) > 0 &&
            dist(e.x, e.y, t.x, t.y) <= cfg.attackRange + 18,
        );
        if (targetBarracks) {
          e.attackTimer = cfg.attackInterval;
          e.animState = 'attack';
          e.animTimer = 0.35;
          const dmgRes = calculateDamageDetailed(
            e.baseAttack,
            {
              damageType: e.damageType,
              armor: targetBarracks.heroArmor ?? 0,
              armorShred: 0,
              magicResist: targetBarracks.heroMagicResist ?? 0,
              darkMarked: false,
              commanderMarked: false,
            },
            this.balance,
            this.rng,
          );
          targetBarracks.heroHp = Math.max(
            0,
            (targetBarracks.heroHp ?? 0) - dmgRes.damage,
          );
          this.vfxQueue.push({
            type: 'floating_text',
            x: targetBarracks.x,
            y: targetBarracks.y - 34,
            text: `-${dmgRes.damage}`,
            colorHex: '#EF5350',
          });
          if (targetBarracks.heroHp <= 0) {
            targetBarracks.heroHp = 0;
            targetBarracks.animState = 'idle';
            targetBarracks.heroRespawnTimer =
              this.balance.heroProgression.garrisonRespawnSeconds;
            this.vfxQueue.push({
              type: 'floating_text',
              x: targetBarracks.x,
              y: targetBarracks.y - 48,
              text: '英雄阵亡!',
              colorHex: '#FF5252',
              important: true,
            });
          }
        }
      }

      if (e.blockedByWallTimer > 0) {
        continue;
      }

      const route = this.mapData.enemyRoutes[e.lane];
      const speedMult = clamp(1 - e.slowRatio + e.hasteBonus, minSpd, maxSpd);
      let remainingMove = e.baseSpeed * speedMult * dt;

      while (remainingMove > 0 && e.waypointIndex < route.length) {
        const [wx, wy] = route[e.waypointIndex];
        const dx = wx - e.x;
        const dy = wy - e.y;
        const segDist = Math.sqrt(dx * dx + dy * dy);
        if (Math.abs(dx) > 1) {
          e.facingRight = dx >= 0;
        }
        if (segDist <= remainingMove) {
          e.x = wx;
          e.y = wy;
          remainingMove -= segDist;
          e.waypointIndex += 1;
        } else {
          e.x += (dx / segDist) * remainingMove;
          e.y += (dy / segDist) * remainingMove;
          remainingMove = 0;
        }
      }

      e.routeProgress =
        (e.waypointIndex - 1) / Math.max(1, route.length - 1);

      if (
        e.waypointIndex >= route.length ||
        dist(e.x, e.y, this.mapData.base.x, this.mapData.base.y) <=
          this.mapData.base.radius * 0.65
      ) {
        this.baseHp = Math.max(0, this.baseHp - e.baseDamage);
        if (!this.firstBreach) {
          this.firstBreach = {
            wave: Math.max(1, this.currentWave),
            lane: e.lane,
            enemyId: e.configId,
            enemyName: e.name,
          };
        }
        this.vfxQueue.push({
          type: 'floating_text',
          x: this.mapData.base.x,
          y: this.mapData.base.y - 30,
          text: `基地 -${e.baseDamage}`,
          colorHex: '#FF5252',
          important: true,
        });
        e.dead = true;
        e.deathFadeTimer = 0;
      }
    }

    this.enemies = this.enemies.filter(
      (e) => !e.dead || e.deathFadeTimer > 0,
    );
  }

  public applyDamageToEnemy(
    enemy: EnemyInstance,
    rawDamage: number,
    ignoreArmor: boolean,
    showText: boolean = true,
    opts?: {
      damageType?: DamageType;
      critRate?: number;
      critDamage?: number;
      isCritOverride?: boolean;
    },
  ): number {
    if (enemy.dead) {
      return 0;
    }
    const useOverride = opts?.isCritOverride !== undefined;
    const result = calculateDamageDetailed(
      rawDamage,
      {
        damageType: opts?.damageType ?? 'physical',
        armor: enemy.armor,
        armorShred: enemy.armorShredAmount,
        magicResist: enemy.magicResist,
        darkMarked: enemy.darkMarkTimer > 0,
        commanderMarked: enemy.commanderMarkTimer > 0,
        ignoreArmor,
        critRate: useOverride ? 0 : opts?.critRate,
        critDamage: opts?.critDamage,
      },
      this.balance,
      this.rng,
    );
    const finalDmg = result.damage;
    const isCrit = useOverride ? Boolean(opts?.isCritOverride) : result.isCrit;
    enemy.hp -= finalDmg;
    if (enemy.animState !== 'down') {
      enemy.animState = 'hit';
      enemy.animTimer = 0.18;
    }

    const isCritOrKey =
      isCrit ||
      finalDmg >= this.balance.combat.critDamageTextThreshold ||
      enemy.commanderMarkTimer > 0 ||
      enemy.darkMarkTimer > 0 ||
      enemy.isBoss;
    if (showText && (isCritOrKey || enemy.hp <= 0)) {
      this.vfxQueue.push({
        type: 'floating_text',
        x: enemy.x + (this.rng() - 0.5) * 16,
        y: enemy.y - 28,
        text: isCrit ? `暴击 -${finalDmg}!` : `-${finalDmg}`,
        colorHex: isCrit
          ? '#FFB300'
          : enemy.commanderMarkTimer > 0
            ? '#FFD54F'
            : '#FFFFFF',
        important: isCritOrKey,
      });
    }

    if (enemy.hp <= 0) {
      this.killEnemy(enemy);
    }
    return finalDmg;
  }

  private killEnemy(enemy: EnemyInstance): void {
    if (enemy.dead) {
      return;
    }
    enemy.hp = 0;
    enemy.dead = true;
    enemy.animState = 'down';
    enemy.deathFadeTimer = 0.45;
    this.gold += enemy.rewardGold;
    this.vfxQueue.push({
      type: 'floating_text',
      x: enemy.x,
      y: enemy.y - 42,
      text: `+${enemy.rewardGold}G`,
      colorHex: '#FFE082',
    });

    const prog = this.balance.heroProgression;
    const cmdDist = dist(enemy.x, enemy.y, this.commander.x, this.commander.y);
    const cmdXp =
      this.commander.respawnTimer <= 0 && cmdDist <= prog.killXpShareRadius
        ? enemy.xpReward
        : Math.round(enemy.xpReward * prog.commanderGlobalXpShare);
    this.grantCommanderXp(cmdXp);

    for (const tower of this.towers) {
      if (
        tower.facility === 'barracks' &&
        tower.heroId &&
        dist(enemy.x, enemy.y, tower.x, tower.y) <= prog.killXpShareRadius
      ) {
        this.grantTowerHeroXp(tower, enemy.xpReward);
      }
    }
  }

  private grantCommanderXp(amount: number): void {
    const prog = this.balance.heroProgression;
    const cmd = this.commander;
    if (amount <= 0 || cmd.level >= prog.maxLevel) {
      return;
    }
    cmd.xp += amount;
    const growth = ConfigStore.getHero(cmd.heroId).growthPerLevel;
    while (
      cmd.level < prog.maxLevel &&
      cmd.xpToNext > 0 &&
      cmd.xp >= cmd.xpToNext
    ) {
      cmd.xp -= cmd.xpToNext;
      cmd.level += 1;
      cmd.xpToNext = xpRequiredForLevel(cmd.level, prog);
      cmd.maxHp += growth.maxHp;
      cmd.hp = Math.min(
        cmd.maxHp,
        cmd.hp + growth.maxHp + Math.round(cmd.maxHp * 0.25),
      );
      cmd.maxMp += growth.maxMp;
      cmd.mp = Math.min(
        cmd.maxMp,
        cmd.mp + growth.maxMp + Math.round(cmd.maxMp * 0.25),
      );
      cmd.attack += growth.attack;
      cmd.armor = Math.min(
        this.balance.combat.maxEffectiveArmor,
        cmd.armor + growth.armor,
      );
      cmd.magicResist = Math.min(
        this.balance.combat.maxEffectiveMagicResist,
        cmd.magicResist + growth.magicResist,
      );
      cmd.critRate = Math.min(1, cmd.critRate + growth.critRate);
      cmd.range += growth.range;
      this.vfxQueue.push({
        type: 'floating_text',
        x: cmd.x,
        y: cmd.y - 54,
        text: `升级 Lv.${cmd.level}!`,
        colorHex: '#FFE082',
        important: true,
      });
    }
    if (cmd.level >= prog.maxLevel) {
      cmd.xp = 0;
      cmd.xpToNext = 0;
    }
  }

  private grantTowerHeroXp(tower: TowerInstance, amount: number): void {
    if (tower.facility !== 'barracks' || !tower.heroId || amount <= 0) {
      return;
    }
    const prog = this.balance.heroProgression;
    const level = tower.heroLevel ?? 1;
    if (level >= prog.maxLevel) {
      return;
    }
    let heroXp = (tower.heroXp ?? 0) + amount;
    let heroLevel = level;
    let xpToNext = tower.heroXpToNext ?? xpRequiredForLevel(heroLevel, prog);
    const growth = ConfigStore.getHero(tower.heroId).growthPerLevel;

    while (heroLevel < prog.maxLevel && xpToNext > 0 && heroXp >= xpToNext) {
      heroXp -= xpToNext;
      heroLevel += 1;
      xpToNext = xpRequiredForLevel(heroLevel, prog);
      const nextMaxHp = (tower.heroMaxHp ?? 0) + growth.maxHp;
      const nextMaxMp = (tower.heroMaxMp ?? 0) + growth.maxMp;
      tower.heroMaxHp = nextMaxHp;
      tower.heroHp = Math.min(
        nextMaxHp,
        (tower.heroHp ?? nextMaxHp) + growth.maxHp + Math.round(nextMaxHp * 0.25),
      );
      tower.heroMaxMp = nextMaxMp;
      tower.heroMp = Math.min(
        nextMaxMp,
        (tower.heroMp ?? 0) + growth.maxMp + Math.round(nextMaxMp * 0.25),
      );
      tower.heroAttack = (tower.heroAttack ?? 0) + growth.attack;
      tower.heroArmor = Math.min(
        this.balance.combat.maxEffectiveArmor,
        (tower.heroArmor ?? 0) + growth.armor,
      );
      tower.heroMagicResist = Math.min(
        this.balance.combat.maxEffectiveMagicResist,
        (tower.heroMagicResist ?? 0) + growth.magicResist,
      );
      tower.heroCritRate = Math.min(1, (tower.heroCritRate ?? 0) + growth.critRate);
      tower.heroRange = (tower.heroRange ?? 0) + growth.range;
      this.vfxQueue.push({
        type: 'floating_text',
        x: tower.x,
        y: tower.y - 54,
        text: `升级 Lv.${heroLevel}!`,
        colorHex: '#FFE082',
        important: true,
      });
    }
    tower.heroLevel = heroLevel;
    if (heroLevel >= prog.maxLevel) {
      tower.heroXp = 0;
      tower.heroXpToNext = 0;
    } else {
      tower.heroXp = heroXp;
      tower.heroXpToNext = xpToNext;
    }
  }

  private pickEnemyInRange(
    x: number,
    y: number,
    range: number,
    prioritizeProgress: boolean,
  ): EnemyInstance | null {
    let best: EnemyInstance | null = null;
    let bestScore = Number.NEGATIVE_INFINITY;

    for (const e of this.enemies) {
      if (e.dead) {
        continue;
      }
      const d = dist(x, y, e.x, e.y);
      if (d > range) {
        continue;
      }
      const markBonus = e.commanderMarkTimer > 0 ? 10 : 0;
      const score =
        markBonus + (prioritizeProgress ? e.routeProgress : -d * 0.001);
      if (score > bestScore) {
        bestScore = score;
        best = e;
      }
    }
    return best;
  }

  private pickNearestEnemy(x: number, y: number): EnemyInstance | null {
    let best: EnemyInstance | null = null;
    let bestDist = Number.POSITIVE_INFINITY;
    for (const e of this.enemies) {
      if (e.dead) {
        continue;
      }
      const d = dist(x, y, e.x, e.y);
      if (d < bestDist) {
        bestDist = d;
        best = e;
      }
    }
    return best;
  }

  private checkEndConditions(): void {
    if (this.baseHp <= 0) {
      this.phase = 'defeat';
      return;
    }
    const livingEnemies = this.enemies.some((e) => !e.dead);
    if (this.spawnQueue.length === 0 && !livingEnemies) {
      this.phase = 'victory';
    }
  }
}
