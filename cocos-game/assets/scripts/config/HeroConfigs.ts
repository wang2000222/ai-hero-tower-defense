import { ConfigStore } from './ConfigStore';
import { HeroConfig, HeroId } from './GameTypes';

export function getHeroConfigs(): Record<HeroId, HeroConfig> {
  return ConfigStore.heroes;
}

export function getHeroIds(): HeroId[] {
  return ConfigStore.heroIds;
}
