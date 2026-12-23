import type { AmmoKind, FireMode, WeaponCategory, WeaponId } from './types.ts';
import { getGroundHeightAt } from './worldConfig.ts';

export interface WeaponSpec {
  id: WeaponId;
  name: string;
  shortName: string;
  category: WeaponCategory;
  ammoKind: AmmoKind;
  magSize: number;
  damageBody: number;
  damageHead: number;
  pellets: number; // >1 for shotgun
  fireInterval: number; // seconds between shots
  reloadDuration: number; // seconds
  equipDuration: number; // seconds to switch to this weapon
  range: number; // meters
  baseSpreadDeg: number; // hip-fire standing spread
  adsSpreadDeg: number; // aimed spread
  moveSpreadBonusDeg: number;
  recoilPitchDeg: number; // vertical kick per shot
  recoilYawDeg: number; // horizontal random kick range
  adsFovTpp: number;
  adsFovFpp: number;
  hasScope: boolean;
  fireModes: FireMode[];
  burstCount?: number;
  burstInterval?: number;
  colorHex: string;
  accentHex: string;
}

export const AMMO_CATALOG: Record<
  AmmoKind,
  { kind: AmmoKind; name: string; shortLabel: string; pickupAmount: number; maxReserve: number; colorHex: string }
> = {
  ammo_556: {
    kind: 'ammo_556',
    name: '5.56mm Pack',
    shortLabel: '5.56',
    pickupAmount: 30,
    maxReserve: 210,
    colorHex: '#65A30D',
  },
  ammo_9mm: {
    kind: 'ammo_9mm',
    name: '9mm Pack',
    shortLabel: '9mm',
    pickupAmount: 45,
    maxReserve: 270,
    colorHex: '#CA8A04',
  },
  ammo_12g: {
    kind: 'ammo_12g',
    name: '12G Shells',
    shortLabel: '12G',
    pickupAmount: 12,
    maxReserve: 64,
    colorHex: '#DC2626',
  },
  ammo_762: {
    kind: 'ammo_762',
    name: '7.62mm Pack',
    shortLabel: '7.62',
    pickupAmount: 15,
    maxReserve: 90,
    colorHex: '#475569',
  },
};

export const WEAPON_CATALOG: Record<WeaponId, WeaponSpec> = {
  kestrel_55: {
    id: 'kestrel_55',
    name: 'Kestrel-55',
    shortName: 'Kestrel-55',
    category: 'ar',
    ammoKind: 'ammo_556',
    magSize: 30,
    damageBody: 24,
    damageHead: 46,
    pellets: 1,
    fireInterval: 0.1, // 600 RPM
    reloadDuration: 2.1,
    equipDuration: 0.45,
    range: 140,
    baseSpreadDeg: 2.2,
    adsSpreadDeg: 0.45,
    moveSpreadBonusDeg: 1.5,
    recoilPitchDeg: 1.15,
    recoilYawDeg: 0.55,
    adsFovTpp: 52,
    adsFovFpp: 56,
    hasScope: false,
    fireModes: ['auto', 'semi'],
    colorHex: '#333A32',
    accentHex: '#D97706',
  },
  viper_9: {
    id: 'viper_9',
    name: 'Viper-9',
    shortName: 'Viper-9',
    category: 'smg',
    ammoKind: 'ammo_9mm',
    magSize: 35,
    damageBody: 16,
    damageHead: 28,
    pellets: 1,
    fireInterval: 0.072, // ~830 RPM
    reloadDuration: 1.55,
    equipDuration: 0.34,
    range: 85,
    baseSpreadDeg: 3.1,
    adsSpreadDeg: 0.95,
    moveSpreadBonusDeg: 1.1,
    recoilPitchDeg: 0.72,
    recoilYawDeg: 0.65,
    adsFovTpp: 56,
    adsFovFpp: 62,
    hasScope: false,
    fireModes: ['auto', 'burst'],
    burstCount: 3,
    burstInterval: 0.06,
    colorHex: '#2C333B',
    accentHex: '#38BDF8',
  },
  breaker_12: {
    id: 'breaker_12',
    name: 'Breaker-12',
    shortName: 'Breaker-12',
    category: 'shotgun',
    ammoKind: 'ammo_12g',
    magSize: 8,
    damageBody: 13,
    damageHead: 22,
    pellets: 8,
    fireInterval: 0.78,
    reloadDuration: 2.35,
    equipDuration: 0.48,
    range: 42,
    baseSpreadDeg: 6.4,
    adsSpreadDeg: 4.2,
    moveSpreadBonusDeg: 1.4,
    recoilPitchDeg: 4.2,
    recoilYawDeg: 1.4,
    adsFovTpp: 58,
    adsFovFpp: 64,
    hasScope: false,
    fireModes: ['semi'],
    colorHex: '#3E332B',
    accentHex: '#EF4444',
  },
  longbow_7: {
    id: 'longbow_7',
    name: 'Longbow-7',
    shortName: 'Longbow-7',
    category: 'sniper',
    ammoKind: 'ammo_762',
    magSize: 5,
    damageBody: 78,
    damageHead: 145,
    pellets: 1,
    fireInterval: 1.25,
    reloadDuration: 2.65,
    equipDuration: 0.56,
    range: 210,
    baseSpreadDeg: 4.2,
    adsSpreadDeg: 0.08,
    moveSpreadBonusDeg: 2.8,
    recoilPitchDeg: 5.5,
    recoilYawDeg: 0.6,
    adsFovTpp: 22,
    adsFovFpp: 22,
    hasScope: true,
    fireModes: ['semi'],
    colorHex: '#384047',
    accentHex: '#F59E0B',
  },
};

export const WEAPON_CATEGORY_LABELS: Record<WeaponCategory, string> = {
  ar: 'Assault Rifle',
  smg: 'SMG',
  shotgun: 'Shotgun',
  sniper: 'Sniper Rifle',
};

export interface RangeTargetDefinition {
  id: string;
  label: string;
  x: number;
  z: number;
  yOffset?: number;
  yaw: number;
  maxHp: number;
}

/**
 * Tactical shooting range targets around the central plaza.
 * Notice target_behind_wall sits directly behind concrete cover wall_n1 (x=0, z=-14, height=1.45m)
 * and target_in_shelter sits behind the shelter wall, enabling line-of-sight fairness tests.
 */
export const RANGE_TARGET_DEFS: RangeTargetDefinition[] = [
  { id: 'target_plaza_1', label: 'Mid Range', x: -3.5, z: -8.5, yaw: 0.15, maxHp: 100 },
  { id: 'target_plaza_2', label: 'Close Range', x: 5.8, z: -6.2, yaw: -0.35, maxHp: 100 },
  { id: 'target_cover_n1', label: 'Behind Cover', x: 0.0, z: -15.6, yaw: 0, maxHp: 100 },
  { id: 'target_east_1', label: 'Flank Dummy', x: 11.5, z: 3.5, yaw: -1.4, maxHp: 100 },
  { id: 'target_shelter_in', label: 'Inside Shelter', x: -22.0, z: -15.5, yOffset: 0.18, yaw: 0, maxHp: 100 },
  { id: 'target_tower', label: 'High Deck', x: 0.0, z: -24.5, yOffset: 2.2, yaw: 0, maxHp: 100 },
];

export interface WeaponWorldSpawn {
  id: string;
  weaponId: WeaponId;
  x: number;
  z: number;
  yOffset?: number;
}

export const INITIAL_WEAPON_SPAWNS: WeaponWorldSpawn[] = [
  { id: 'wep_ar_1', weaponId: 'kestrel_55', x: -1.8, z: 2.8 },
  { id: 'wep_smg_1', weaponId: 'viper_9', x: 1.8, z: 2.8 },
  { id: 'wep_sg_1', weaponId: 'breaker_12', x: -4.8, z: 0.5 },
  { id: 'wep_sr_1', weaponId: 'longbow_7', x: 4.8, z: 0.5 },
  // Extra pickups inside shelter & on watchtower deck
  { id: 'wep_sg_2', weaponId: 'breaker_12', x: -23.2, z: -13.0, yOffset: 0.18 },
  { id: 'wep_sr_2', weaponId: 'longbow_7', x: 1.4, z: -23.4, yOffset: 2.2 },
];

export function getRangeTargetBasePos(def: RangeTargetDefinition): { x: number; y: number; z: number } {
  return {
    x: def.x,
    y: getGroundHeightAt(def.x, def.z) + (def.yOffset ?? 0),
    z: def.z,
  };
}
