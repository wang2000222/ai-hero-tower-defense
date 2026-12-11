import { ConfigStore } from './ConfigStore';
import { LevelConfig, MapData } from './GameTypes';

export function getLevelConfigs(): LevelConfig[] {
  return ConfigStore.levels;
}

export function getActiveMapData(): MapData {
  return ConfigStore.mapData;
}
