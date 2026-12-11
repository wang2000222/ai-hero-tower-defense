import { ConfigStore } from './ConfigStore';
import { EnemyConfig, EnemyId } from './GameTypes';

export function getEnemyConfigs(): Record<EnemyId, EnemyConfig> {
  return ConfigStore.enemies;
}
