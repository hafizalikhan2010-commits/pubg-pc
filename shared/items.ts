import type { InventoryItemKind, WeaponId, WorldItem } from './types.ts';
import { AMMO_CATALOG, INITIAL_WEAPON_SPAWNS, WEAPON_CATALOG } from './weapons.ts';
import { WORLD_BUILDING_LOOT_ANCHORS, getGroundHeightAt } from './worldConfig.ts';

export interface ItemMetadata {
  kind: InventoryItemKind;
  name: string;
  shortLabel: string;
  description: string;
  healAmount: number;
  staminaAmount: number;
  colorHex: string;
  maxStack: number;
  isWeapon?: boolean;
  isAmmo?: boolean;
  ammoAmount?: number;
}

export const MAX_INVENTORY_SLOTS = 8;
export const ITEM_PICKUP_RADIUS = 2.6;

export function isWeaponItem(kind: InventoryItemKind): kind is WeaponId {
  return kind in WEAPON_CATALOG;
}

export function isAmmoItem(kind: InventoryItemKind): kind is keyof typeof AMMO_CATALOG {
  return kind in AMMO_CATALOG;
}

const WEAPON_META_ENTRIES = Object.values(WEAPON_CATALOG).reduce(
  (acc, w) => {
    acc[w.id] = {
      kind: w.id,
      name: w.name,
      shortLabel: w.shortName,
      description: `${w.category.toUpperCase()} · ${w.magSize} mag · ${AMMO_CATALOG[w.ammoKind].shortLabel}`,
      healAmount: 0,
      staminaAmount: 0,
      colorHex: w.accentHex,
      maxStack: 1,
      isWeapon: true,
    };
    return acc;
  },
  {} as Record<WeaponId, ItemMetadata>
);

const AMMO_META_ENTRIES = Object.values(AMMO_CATALOG).reduce(
  (acc, a) => {
    acc[a.kind] = {
      kind: a.kind,
      name: a.name,
      shortLabel: a.shortLabel,
      description: `Reserve ammo (+${a.pickupAmount} rds)`,
      healAmount: 0,
      staminaAmount: 0,
      colorHex: a.colorHex,
      maxStack: a.maxReserve,
      isAmmo: true,
      ammoAmount: a.pickupAmount,
    };
    return acc;
  },
  {} as Record<keyof typeof AMMO_CATALOG, ItemMetadata>
);

export const ITEM_CATALOG: Record<InventoryItemKind, ItemMetadata> = {
  bandage: {
    kind: 'bandage',
    name: 'Field Bandage',
    shortLabel: 'Bandage',
    description: 'Restores +15 Health',
    healAmount: 15,
    staminaAmount: 0,
    colorHex: '#F8FAFC',
    maxStack: 10,
  },
  first_aid: {
    kind: 'first_aid',
    name: 'First Aid Kit',
    shortLabel: 'Medkit',
    description: 'Restores +50 Health',
    healAmount: 50,
    staminaAmount: 15,
    colorHex: '#EF4444',
    maxStack: 3,
  },
  energy_drink: {
    kind: 'energy_drink',
    name: 'Electrolyte Boost',
    shortLabel: 'Boost',
    description: 'Restores +55 Stamina & +10 Health',
    healAmount: 10,
    staminaAmount: 55,
    colorHex: '#38BDF8',
    maxStack: 6,
  },
  field_ration: {
    kind: 'field_ration',
    name: 'Field Ration',
    shortLabel: 'Ration',
    description: 'Restores +25 Health & +30 Stamina',
    healAmount: 25,
    staminaAmount: 30,
    colorHex: '#D97706',
    maxStack: 5,
  },
  armor_plate: {
    kind: 'armor_plate',
    name: 'Ballistic Plate',
    shortLabel: 'Plate',
    description: 'Test utility plating item',
    healAmount: 0,
    staminaAmount: 0,
    colorHex: '#64748B',
    maxStack: 4,
  },
  utility_flare: {
    kind: 'utility_flare',
    name: 'Signal Flare',
    shortLabel: 'Flare',
    description: 'Test supply signal canister',
    healAmount: 0,
    staminaAmount: 0,
    colorHex: '#F59E0B',
    maxStack: 4,
  },
  ...AMMO_META_ENTRIES,
  ...WEAPON_META_ENTRIES,
};

function pickTierLoot(tier: string, index: number): InventoryItemKind {
  if (tier === 'military' || tier === 'research') {
    const pool: InventoryItemKind[] = [
      'kestrel_55',
      'ammo_556',
      'longbow_7',
      'ammo_762',
      'armor_plate',
      'first_aid',
      'energy_drink',
      'breaker_12',
    ];
    return pool[index % pool.length];
  }
  if (tier === 'industrial') {
    const pool: InventoryItemKind[] = [
      'breaker_12',
      'ammo_12g',
      'viper_9',
      'ammo_9mm',
      'field_ration',
      'armor_plate',
      'kestrel_55',
      'bandage',
    ];
    return pool[index % pool.length];
  }
  if (tier === 'farm') {
    const pool: InventoryItemKind[] = [
      'breaker_12',
      'ammo_12g',
      'field_ration',
      'bandage',
      'first_aid',
      'energy_drink',
      'longbow_7',
      'ammo_762',
    ];
    return pool[index % pool.length];
  }
  if (tier === 'coastal') {
    const pool: InventoryItemKind[] = [
      'viper_9',
      'ammo_9mm',
      'first_aid',
      'bandage',
      'energy_drink',
      'utility_flare',
      'breaker_12',
      'ammo_12g',
    ];
    return pool[index % pool.length];
  }
  const civilPool: InventoryItemKind[] = [
    'viper_9',
    'ammo_9mm',
    'kestrel_55',
    'ammo_556',
    'first_aid',
    'bandage',
    'energy_drink',
    'field_ration',
  ];
  return civilPool[index % civilPool.length];
}

export function createInitialWorldItems(): WorldItem[] {
  const spawns: Array<{ id: string; kind: InventoryItemKind; x: number; z: number; yOffset?: number }> = [
    // Preserved Phase 1-4 central Crossroad supplies
    { id: 'item_1', kind: 'first_aid', x: -3.2, z: 2.0 },
    { id: 'item_2', kind: 'bandage', x: 3.6, z: 2.4 },
    { id: 'item_3', kind: 'energy_drink', x: 2.8, z: -3.8 },
    { id: 'item_4', kind: 'field_ration', x: -6.2, z: -3.2 },
    { id: 'item_5', kind: 'armor_plate', x: -10.5, z: -5.0 },
    { id: 'item_6', kind: 'utility_flare', x: 11.2, z: -7.5 },
    { id: 'item_7', kind: 'first_aid', x: -22.5, z: -14.5, yOffset: 0.18 },
    { id: 'item_8', kind: 'energy_drink', x: -20.5, z: -13.2, yOffset: 0.18 },
    { id: 'item_9', kind: 'first_aid', x: -1.5, z: -25.0, yOffset: 2.2 },
    { id: 'item_10', kind: 'bandage', x: 8.5, z: 8.5 },
    // Ammo boxes around weapons
    { id: 'ammo_1', kind: 'ammo_556', x: -1.6, z: 1.5 },
    { id: 'ammo_2', kind: 'ammo_9mm', x: 1.6, z: 1.5 },
    { id: 'ammo_3', kind: 'ammo_12g', x: -4.8, z: -0.7 },
    { id: 'ammo_4', kind: 'ammo_762', x: 4.8, z: -0.7 },
    { id: 'ammo_5', kind: 'ammo_556', x: -21.0, z: -12.8, yOffset: 0.18 },
    { id: 'ammo_6', kind: 'ammo_762', x: 1.2, z: -25.2, yOffset: 2.2 },
    // Fictional weapon pickups across all 4 categories
    ...INITIAL_WEAPON_SPAWNS.map((w) => ({
      id: w.id,
      kind: w.weaponId as InventoryItemKind,
      x: w.x,
      z: w.z,
      yOffset: w.yOffset,
    })),
  ];

  const baseItems: WorldItem[] = spawns.map((s) => ({
    id: s.id,
    kind: s.kind,
    position: {
      x: s.x,
      y: getGroundHeightAt(s.x, s.z) + (s.yOffset ?? 0),
      z: s.z,
    },
  }));

  // Logical interior loot spawns generated directly from accessible buildings (incl. 2nd floors)
  const buildingItems: WorldItem[] = WORLD_BUILDING_LOOT_ANCHORS.map((anchor, idx) => ({
    id: anchor.id,
    kind: pickTierLoot(anchor.tier, idx),
    position: { x: anchor.x, y: anchor.y, z: anchor.z },
  }));

  // Selected outdoor landmarks (bridge approaches, pier end, lighthouse base, mountain trail)
  const outdoorSpawns: Array<{ id: string; kind: InventoryItemKind; x: number; z: number; yAbs?: number }> = [
    { id: 'out_bridge_c', kind: 'first_aid', x: 56, z: 18, yAbs: 1.48 },
    { id: 'out_pier_end', kind: 'longbow_7', x: -16, z: 245, yAbs: Math.max(0.55, getGroundHeightAt(-16, 222) + 0.3) },
    { id: 'out_pier_ammo', kind: 'ammo_762', x: -16, z: 242, yAbs: Math.max(0.55, getGroundHeightAt(-16, 222) + 0.3) },
    { id: 'out_lighthouse', kind: 'utility_flare', x: -33, z: 214 },
    { id: 'out_city_plaza', kind: 'kestrel_55', x: -92, z: -52 },
    { id: 'out_city_ammo', kind: 'ammo_556', x: -90, z: -50 },
    { id: 'out_city_smg', kind: 'viper_9', x: -102, z: -60 },
    { id: 'out_city_smg_ammo', kind: 'ammo_9mm', x: -100, z: -58 },
    { id: 'out_mil_yard', kind: 'ammo_556', x: 118, z: -92 },
    { id: 'out_mil_ar', kind: 'kestrel_55', x: 120, z: -94 },
    { id: 'out_mil_sr', kind: 'longbow_7', x: 112, z: -100 },
    { id: 'out_mil_sr_ammo', kind: 'ammo_762', x: 114, z: -98 },
    { id: 'out_farm_yard', kind: 'field_ration', x: 24, z: 118 },
    { id: 'out_farm_sg', kind: 'breaker_12', x: 22, z: 114 },
    { id: 'out_farm_sg_ammo', kind: 'ammo_12g', x: 25, z: 114 },
    { id: 'out_helios_pad', kind: 'armor_plate', x: 14, z: -170 },
    { id: 'out_helios_ar', kind: 'kestrel_55', x: 12, z: -166 },
    { id: 'out_helios_ammo', kind: 'ammo_556', x: 15, z: -166 },
    { id: 'out_town_wep', kind: 'viper_9', x: -8, z: 62 },
    { id: 'out_town_ammo', kind: 'ammo_9mm', x: -5, z: 62 },
    { id: 'out_ind_wep', kind: 'breaker_12', x: 128, z: 48 },
    { id: 'out_ind_ammo', kind: 'ammo_12g', x: 131, z: 48 },
    { id: 'out_ware_wep', kind: 'kestrel_55', x: 78, z: 86 },
    { id: 'out_ware_ammo', kind: 'ammo_556', x: 81, z: 86 },
    { id: 'out_res_wep', kind: 'viper_9', x: -124, z: 58 },
    { id: 'out_res_ammo', kind: 'ammo_9mm', x: -121, z: 58 },
    { id: 'out_coast_wep', kind: 'breaker_12', x: -24, z: 204 },
    { id: 'out_coast_ammo', kind: 'ammo_12g', x: -21, z: 204 },
    { id: 'out_cross_n_wep', kind: 'kestrel_55', x: -8, z: -14 },
    { id: 'out_cross_n_ammo', kind: 'ammo_556', x: -6, z: -14 },
    { id: 'out_cross_e_wep', kind: 'viper_9', x: 14, z: -10 },
    { id: 'out_cross_e_ammo', kind: 'ammo_9mm', x: 16, z: -10 },
    { id: 'out_cross_s_wep', kind: 'breaker_12', x: 12, z: 16 },
    { id: 'out_cross_s_ammo', kind: 'ammo_12g', x: 14, z: 16 },
  ];

  const outdoorItems: WorldItem[] = outdoorSpawns.map((s) => ({
    id: s.id,
    kind: s.kind,
    position: {
      x: s.x,
      y: s.yAbs ?? getGroundHeightAt(s.x, s.z),
      z: s.z,
    },
  }));

  return [...baseItems, ...buildingItems, ...outdoorItems];
}
