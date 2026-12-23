import type { BotConfig, BotDifficulty, BotTeamMode, WeaponId } from './types.ts';
import { MAP_LOCATIONS, RIVER_BRIDGES, sampleRiverDistance } from './mapLocations.ts';
import {
  TEST_ARENA_OBSTACLES,
  WORLD_CONFIG,
  WORLD_INTERIOR_WAYPOINTS,
  getGroundHeightAt,
} from './worldConfig.ts';

export interface BotDifficultyProfile {
  id: BotDifficulty;
  label: string;
  reactionMinSec: number;
  reactionMaxSec: number;
  aimErrorDeg: number;
  firstShotMissDeg: number;
  turnSpeedRadPerSec: number;
  visionRange: number;
  visionFovDeg: number;
  hearingRange: number;
  decisionIntervalSec: number;
  strafeChance: number;
  burstMinSec: number;
  burstMaxSec: number;
  burstCooldownMinSec: number;
  burstCooldownMaxSec: number;
  fireCadenceScale: number;
  damageMult: number;
  healThresholdHp: number;
  lootScanRadius: number;
}

/**
 * Balanced AI difficulty profiles designed so human players have realistic reaction windows,
 * clear flanking opportunities (forward vision cone instead of 360° ESP), and fair TTK.
 */
export const BOT_DIFFICULTY_PROFILES: Record<BotDifficulty, BotDifficultyProfile> = {
  easy: {
    id: 'easy',
    label: 'Easy',
    reactionMinSec: 0.95,
    reactionMaxSec: 1.5,
    aimErrorDeg: 9.0,
    firstShotMissDeg: 11.5,
    turnSpeedRadPerSec: 2.8,
    visionRange: 34,
    visionFovDeg: 115,
    hearingRange: 48,
    decisionIntervalSec: 0.28,
    strafeChance: 0.25,
    burstMinSec: 0.22,
    burstMaxSec: 0.36,
    burstCooldownMinSec: 1.15,
    burstCooldownMaxSec: 1.75,
    fireCadenceScale: 1.9,
    damageMult: 0.45,
    healThresholdHp: 35,
    lootScanRadius: 28,
  },
  normal: {
    id: 'normal',
    label: 'Normal',
    reactionMinSec: 0.62,
    reactionMaxSec: 1.05,
    aimErrorDeg: 5.6,
    firstShotMissDeg: 7.5,
    turnSpeedRadPerSec: 4.0,
    visionRange: 44,
    visionFovDeg: 130,
    hearingRange: 64,
    decisionIntervalSec: 0.2,
    strafeChance: 0.52,
    burstMinSec: 0.28,
    burstMaxSec: 0.46,
    burstCooldownMinSec: 0.85,
    burstCooldownMaxSec: 1.35,
    fireCadenceScale: 1.45,
    damageMult: 0.65,
    healThresholdHp: 45,
    lootScanRadius: 34,
  },
  hard: {
    id: 'hard',
    label: 'Hard',
    reactionMinSec: 0.34,
    reactionMaxSec: 0.62,
    aimErrorDeg: 3.1,
    firstShotMissDeg: 4.5,
    turnSpeedRadPerSec: 5.6,
    visionRange: 54,
    visionFovDeg: 145,
    hearingRange: 80,
    decisionIntervalSec: 0.14,
    strafeChance: 0.72,
    burstMinSec: 0.36,
    burstMaxSec: 0.56,
    burstCooldownMinSec: 0.55,
    burstCooldownMaxSec: 0.95,
    fireCadenceScale: 1.15,
    damageMult: 0.82,
    healThresholdHp: 58,
    lootScanRadius: 40,
  },
};

export const DEFAULT_BOT_CONFIG: BotConfig = {
  count: 6,
  difficulty: 'normal',
  teamMode: 'ffa',
};

export const MAX_BOT_COUNT = 10;

export function sanitizeBotConfig(raw?: Partial<BotConfig> | null): BotConfig {
  const count = Math.max(
    0,
    Math.min(MAX_BOT_COUNT, Math.round(Number.isFinite(raw?.count) ? Number(raw?.count) : DEFAULT_BOT_CONFIG.count))
  );
  const difficulty: BotDifficulty =
    raw?.difficulty === 'easy' || raw?.difficulty === 'normal' || raw?.difficulty === 'hard'
      ? raw.difficulty
      : DEFAULT_BOT_CONFIG.difficulty;
  const teamMode: BotTeamMode =
    raw?.teamMode === 'squads' || raw?.teamMode === 'ffa'
      ? raw.teamMode
      : DEFAULT_BOT_CONFIG.teamMode;
  return { count, difficulty, teamMode };
}

export interface BotPersona {
  name: string;
  accentColor: string;
  fatigues: string;
  vest: string;
  helmet: string;
  preferredWeapon: WeaponId;
}

export const BOT_ROSTER: BotPersona[] = [
  {
    name: 'Vance',
    accentColor: '#FB7185',
    fatigues: '#4A3F35',
    vest: '#2A2320',
    helmet: '#3B322C',
    preferredWeapon: 'kestrel_55',
  },
  {
    name: 'Kira',
    accentColor: '#38BDF8',
    fatigues: '#334149',
    vest: '#1F2933',
    helmet: '#2E3B46',
    preferredWeapon: 'viper_9',
  },
  {
    name: 'Tariq',
    accentColor: '#34D399',
    fatigues: '#3F4A3C',
    vest: '#252E24',
    helmet: '#354033',
    preferredWeapon: 'breaker_12',
  },
  {
    name: 'Mina',
    accentColor: '#A78BFA',
    fatigues: '#3E3A4B',
    vest: '#25222E',
    helmet: '#343040',
    preferredWeapon: 'longbow_7',
  },
  {
    name: 'Jax',
    accentColor: '#F97316',
    fatigues: '#4E4132',
    vest: '#2B241E',
    helmet: '#3E3328',
    preferredWeapon: 'kestrel_55',
  },
  {
    name: 'Sora',
    accentColor: '#2DD4BF',
    fatigues: '#2F4644',
    vest: '#1C2928',
    helmet: '#283B39',
    preferredWeapon: 'viper_9',
  },
  {
    name: 'Dax',
    accentColor: '#FACC15',
    fatigues: '#474532',
    vest: '#28261D',
    helmet: '#383629',
    preferredWeapon: 'breaker_12',
  },
  {
    name: 'Nia',
    accentColor: '#F472B6',
    fatigues: '#46373F',
    vest: '#291F24',
    helmet: '#3A2C33',
    preferredWeapon: 'kestrel_55',
  },
  {
    name: 'Orin',
    accentColor: '#60A5FA',
    fatigues: '#363E4D',
    vest: '#1F242E',
    helmet: '#2E3542',
    preferredWeapon: 'longbow_7',
  },
  {
    name: 'Tessa',
    accentColor: '#4ADE80',
    fatigues: '#37463A',
    vest: '#202B22',
    helmet: '#2E3B30',
    preferredWeapon: 'viper_9',
  },
];

/**
 * Distributed bot spawn slots around the map, intentionally clear of buildings,
 * containers, boulders, and the central human spawn pad.
 */
export const BOT_SPAWN_SLOTS: Array<{ x: number; z: number; yaw: number }> = [
  { x: -16, z: -20, yaw: -0.7 },
  { x: 18, z: -18, yaw: 0.7 },
  { x: -20, z: 8, yaw: -1.3 },
  { x: 24, z: -4, yaw: 1.4 },
  { x: -12, z: -26, yaw: -0.4 },
  { x: 14, z: 18, yaw: 0.5 },
  { x: -26, z: -3, yaw: -1.6 },
  { x: 26, z: 16, yaw: 2.3 },
  { x: 12, z: -28, yaw: 0.3 },
  { x: -8, z: 24, yaw: -0.2 },
  { x: 32, z: -12, yaw: 1.6 },
  { x: -28, z: -6, yaw: -1.4 },
];

/**
 * Named outdoor POI plazas & road intersections that bots use for meaningful long-range rotation.
 */
export const BOT_POI_CENTERS: Array<{ x: number; z: number; name: string }> = MAP_LOCATIONS.map(
  (l) => ({ x: l.x, z: l.z, name: l.name })
);

/**
 * Open-ground patrol & rotation waypoints for AI exploration across Suncrest Island.
 */
export const BOT_PATROL_WAYPOINTS: Array<{ x: number; z: number }> = [
  // Central Crossroad (Phase 1-4 staging & shelter)
  { x: -2.5, z: -1.5 },
  { x: 5.5, z: 1.5 },
  { x: 0, z: -9.5 },
  { x: -8.5, z: 4.5 },
  { x: 10.5, z: -2.5 },
  { x: 12.5, z: 11.5 },
  { x: -13.5, z: -18.5 },
  { x: -22, z: -7.5 },
  { x: -22, z: -13.5 },
  { x: -18, z: 12 },
  { x: 22, z: -14.5 },
  { x: 22, z: 18.5 },
  { x: 0, z: 22 },
  { x: -14, z: 24 },
  { x: 16, z: -24 },
  { x: -8, z: -28 },
  // Open-world highway connector nodes between POIs
  { x: -45, z: -24 },
  { x: -4, z: 36 },
  { x: 42, z: 18 },
  { x: 56, z: -48 },
  { x: 8, z: -85 },
  { x: 64, z: 62 },
  { x: -64, z: 32 },
  { x: -12, z: 148 },
  // Open-world regional plazas across all 9 named locations
  ...MAP_LOCATIONS.filter((l) => l.id !== 'crossroad').map((l) => ({ x: l.x, z: l.z })),
  // Accessible building interior & doorway approach waypoints
  ...WORLD_INTERIOR_WAYPOINTS.map((w) => ({ x: w.x, z: w.z })),
];

/**
 * Returns true if the horizontal point (x, z) is outside every solid static obstacle
 * footprint (walls, containers, bunker, crates, boulders, landmarks) by at least `clearance` meters.
 * Allows entering accessible building interiors, crossing bridges, and climbing stairs/ramps.
 */
export function isPointClearOfObstacles(x: number, z: number, clearance = 0.85): boolean {
  const maxR = WORLD_CONFIG.playableRadius - 6;
  if (Math.hypot(x, z) > maxR) return false;
  const h = getGroundHeightAt(x, z);
  const onRiverBridge =
    sampleRiverDistance(x, z).dist < 18 &&
    RIVER_BRIDGES.some((b) => {
      const dx = x - b.x;
      const dz = z - b.z;
      const cos = Math.cos(-b.rotY);
      const sin = Math.sin(-b.rotY);
      const lx = dx * cos - dz * sin;
      const lz = dx * sin + dz * cos;
      return Math.abs(lx) <= b.width * 0.5 + 0.6 && Math.abs(lz) <= b.length * 0.5 + 1.0;
    });
  if (!onRiverBridge && h < WORLD_CONFIG.waterLevel + 0.15) return false;

  for (const obs of TEST_ARENA_OBSTACLES) {
    if (
      obs.kind === 'building_floor' ||
      obs.kind === 'building_roof' ||
      obs.kind === 'ramp_concrete' ||
      obs.kind === 'bridge_deck'
    ) {
      continue;
    }

    const dx = x - obs.x;
    const dz = z - obs.z;
    const cos = Math.cos(-obs.rotY);
    const sin = Math.sin(-obs.rotY);
    const localX = dx * cos - dz * sin;
    const localZ = dx * sin + dz * cos;

    const halfW = obs.width * 0.5 + clearance;
    const halfD = obs.depth * 0.5 + clearance;
    if (Math.abs(localX) <= halfW && Math.abs(localZ) <= halfD) {
      return false;
    }
  }
  return true;
}

/**
 * Checks whether the straight 2D segment from (ax, az) to (bx, bz) intersects any solid obstacle footprint.
 * Fast analytical sampling for lightweight mobile-friendly bot obstacle avoidance whiskers.
 */
export function isSegmentClearOfObstacles(
  ax: number,
  az: number,
  bx: number,
  bz: number,
  clearance = 0.65,
  stepSize = 0.65
): boolean {
  const dx = bx - ax;
  const dz = bz - az;
  const dist = Math.hypot(dx, dz);
  if (dist < 0.05) return true;
  const steps = Math.max(1, Math.ceil(dist / stepSize));
  for (let i = 1; i <= steps; i++) {
    const t = i / steps;
    const px = ax + dx * t;
    const pz = az + dz * t;
    if (!isPointClearOfObstacles(px, pz, clearance)) {
      return false;
    }
  }
  return true;
}

/**
 * Ensures any spawn slot is strictly outside obstacles; if nudged needed, searches an expanding ring.
 */
export function resolveClearSpawnPoint(baseX: number, baseZ: number, clearance = 1.0): { x: number; z: number } {
  if (isPointClearOfObstacles(baseX, baseZ, clearance)) {
    return { x: baseX, z: baseZ };
  }
  for (let r = 1.5; r <= 12; r += 1.5) {
    for (let i = 0; i < 12; i++) {
      const ang = (i / 12) * Math.PI * 2;
      const cx = baseX + Math.cos(ang) * r;
      const cz = baseZ + Math.sin(ang) * r;
      if (isPointClearOfObstacles(cx, cz, clearance)) {
        return { x: cx, z: cz };
      }
    }
  }
  return { x: 0, z: 5 };
}
