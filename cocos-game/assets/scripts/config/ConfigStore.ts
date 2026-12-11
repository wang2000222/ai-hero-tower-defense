import {
  BalanceConfig,
  ElementConfig,
  ElementType,
  EnemyConfig,
  EnemyId,
  FacilitiesBundleConfig,
  FacilityConfig,
  FacilityType,
  GameConfigBundle,
  HeroConfig,
  HeroId,
  LevelConfig,
  MapData,
  SuperweaponConfig,
  SuperweaponType,
} from './GameTypes';

/**
 * Central runtime registry for all data-driven JSON configs
 * (`assets/resources/configs/*.json` and `map.json`).
 */
export class ConfigStore {
  private static bundle: GameConfigBundle | null = null;

  public static apply(bundle: GameConfigBundle): void {
    this.bundle = bundle;
  }

  public static isLoaded(): boolean {
    return this.bundle !== null;
  }

  private static requireBundle(): GameConfigBundle {
    if (!this.bundle) {
      throw new Error(
        '[ConfigStore] Config bundle not loaded. Call ConfigStore.apply(...) before accessing configs.',
      );
    }
    return this.bundle;
  }

  public static get balance(): BalanceConfig {
    return this.requireBundle().balance;
  }

  public static get heroIds(): HeroId[] {
    return this.requireBundle().heroes.heroIds;
  }

  public static get heroes(): Record<HeroId, HeroConfig> {
    return this.requireBundle().heroes.heroes;
  }

  public static getHero(id: HeroId): HeroConfig {
    return this.heroes[id];
  }

  public static get enemies(): Record<EnemyId, EnemyConfig> {
    return this.requireBundle().enemies.enemies;
  }

  public static getEnemy(id: EnemyId): EnemyConfig {
    return this.enemies[id];
  }

  public static get facilitiesBundle(): FacilitiesBundleConfig {
    return this.requireBundle().facilities;
  }

  public static get facilityOrder(): FacilityType[] {
    return this.facilitiesBundle.facilityOrder;
  }

  public static get facilities(): Record<FacilityType, FacilityConfig> {
    return this.facilitiesBundle.facilities;
  }

  public static get elementTypes(): ElementType[] {
    return this.facilitiesBundle.elementTypes;
  }

  public static get elements(): Record<ElementType, ElementConfig> {
    return this.facilitiesBundle.elements;
  }

  public static get superweaponTypes(): SuperweaponType[] {
    return this.facilitiesBundle.superweaponTypes;
  }

  public static get superweapons(): Record<SuperweaponType, SuperweaponConfig> {
    return this.facilitiesBundle.superweapons;
  }

  public static get levels(): LevelConfig[] {
    return this.requireBundle().levels.levels;
  }

  public static get mapData(): MapData {
    return this.requireBundle().mapData;
  }
}
