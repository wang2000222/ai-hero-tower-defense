import { ConfigStore } from './ConfigStore';
import {
  BalanceConfig,
  ElementConfig,
  ElementType,
  FacilityConfig,
  FacilityType,
  SuperweaponConfig,
  SuperweaponType,
} from './GameTypes';

export function getFacilityConfigs(): Record<FacilityType, FacilityConfig> {
  return ConfigStore.facilities;
}

export function getFacilityOrder(): FacilityType[] {
  return ConfigStore.facilityOrder;
}

export function getElementConfigs(): Record<ElementType, ElementConfig> {
  return ConfigStore.elements;
}

export function getElementTypes(): ElementType[] {
  return ConfigStore.elementTypes;
}

export function getSuperweaponConfigs(): Record<
  SuperweaponType,
  SuperweaponConfig
> {
  return ConfigStore.superweapons;
}

export function getSuperweaponTypes(): SuperweaponType[] {
  return ConfigStore.superweaponTypes;
}

export function getBalanceConfig(): BalanceConfig {
  return ConfigStore.balance;
}
