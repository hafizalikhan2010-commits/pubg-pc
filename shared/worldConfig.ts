import { generateIslandBuildings } from './buildings.ts';
import { MAP_LOCATIONS, RIVER_BRIDGES, sampleRiverDistance, sampleRoadDistance } from './mapLocations.ts';
import type { Vec3 } from './types.ts';

export const WORLD_CONFIG = {
  terrainSize: 640,
  terrainSegments: 128,
  playableRadius: 268,
  waterLevel: -1.8,
  serverTickRate: 30,
  physicsDt: 1 / 60,
} as const;

export const PLAYER_PHYSICS = {
  radius: 0.36,
  standHalfHeight: 0.54, // total capsule height = 2*(0.54 + 0.36) = 1.80m
  crouchHalfHeight: 0.28, // total crouched height = 2*(0.28 + 0.36) = 1.28m
  eyeOffsetStand: 1.56,
  eyeOffsetCrouch: 1.04,
  slowWalkSpeed: 2.9,
  walkSpeed: 5.4,
  sprintSpeed: 8.4,
  crouchSpeed: 3.1,
  jumpSpeed: 6.6,
  gravity: -20.0,
  maxClimbAngleDeg: 46,
  autoStepHeight: 0.45,
  coyoteTime: 0.12,
} as const;

export const TEST_HAZARD_PAD = {
  x: 9.5,
  z: -3.5,
  radius: 2.1,
  dps: 14,
} as const;

export type ObstacleKind =
  | 'container_olive'
  | 'container_rust'
  | 'container_slate'
  | 'concrete_wall'
  | 'concrete_bunker'
  | 'watchtower_base'
  | 'crate_wood'
  | 'ramp_concrete'
  | 'boulder'
  | 'building_wall'
  | 'building_floor'
  | 'building_roof'
  | 'bridge_deck';

export interface StaticBoxObstacle {
  id: string;
  kind: ObstacleKind;
  x: number;
  z: number;
  /** Bottom-center Y offset relative to terrain height at (x, z) or absolute Y if absoluteY is true */
  yOffset?: number;
  absoluteY?: number;
  width: number;  // X extent
  height: number; // Y extent
  depth: number;  // Z extent
  rotY: number;   // radians around Y
  /** Optional pitch rotation around local X for walkable ramps */
  rotX?: number;
}

function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = Math.max(0, Math.min(1, (x - edge0) / (edge1 - edge0)));
  return t * t * (3 - 2 * t);
}

/**
 * Deterministic Suncrest Island height function (640m x 640m).
 * Includes central staging plaza (flat for Phase 1-4), northern alpine mountain ridge,
 * rolling hills, flat pads for all 9 named towns/facilities, winding river bed, and coastal drop-off.
 * Used identically by server Rapier heightfield, client Rapier heightfield, and Three.js terrain mesh.
 */
export function getGroundHeightAt(x: number, z: number): number {
  const dist = Math.hypot(x, z);

  // Base multi-octave rolling island topography
  const ridge1 = Math.sin(x * 0.017) * Math.cos(z * 0.016) * 6.2;
  const ridge2 = Math.sin(x * 0.038 + 1.1) * Math.sin(z * 0.035 - 0.8) * 2.8;
  const ridge3 = Math.cos((x - z * 0.7) * 0.075) * 0.9;
  let h = 2.6 + ridge1 + ridge2 + ridge3;

  // Northern Alpine Mountain Range (z < -125) rising dramatically up to ~28m
  const northT = smoothstep(-105, -245, z);
  const mountainPeak1 = Math.exp(-((x + 60) * (x + 60) + (z + 230) * (z + 230)) / 3600) * 22;
  const mountainPeak2 = Math.exp(-((x - 110) * (x - 110) + (z + 215) * (z + 215)) / 4200) * 20;
  const mountainPeak3 = Math.exp(-((x - 10) * (x - 10) + (z + 250) * (z + 250)) / 2800) * 18;
  h += northT * 7.5 + mountainPeak1 + mountainPeak2 + mountainPeak3;

  // Mild highland rise on East Military Ridge
  const eastRidge = Math.exp(-((x - 130) * (x - 130) + (z + 95) * (z + 95)) / 6500) * 4.5;
  h += eastRidge;

  // Flatten named location building pads smoothly so buildings sit flush with no floating corners
  const padHeights: Array<[string, number, number]> = [
    ['crossroad', 1.2, 24],       // Exact Phase 1-4 staging plaza elevation!
    ['harborview', 2.4, 34],
    ['ironridge', 5.2, 30],
    ['foundry', 2.0, 32],
    ['cratehaven', 2.1, 32],
    ['amberfield', 1.8, 28],
    ['elmwood', 4.6, 28],
    ['saltwind', 0.4, 30],
    ['helios', 6.4, 28],
  ];
  for (const [id, targetH, padR] of padHeights) {
    const loc = MAP_LOCATIONS.find((l) => l.id === id);
    if (!loc) continue;
    const ld = Math.hypot(x - loc.x, z - loc.z);
    if (ld < padR + 24) {
      const blend = 1 - smoothstep(padR, padR + 24, ld);
      h = h * (1 - blend) + targetH * blend;
    }
  }

  // Smoothly soften roads slightly so paths remain comfortably traversable
  const roadInfo = sampleRoadDistance(x, z);
  if (roadInfo.dist < roadInfo.halfWidth + 2.5) {
    // subtle crown leveling toward nearby terrain
    const rt = 1 - smoothstep(roadInfo.halfWidth, roadInfo.halfWidth + 2.5, roadInfo.dist);
    h = h - rt * 0.08;
  }

  // Carve the winding Suncrest River bed below sea level (shallow fordable banks)
  const river = sampleRiverDistance(x, z);
  if (river.dist < river.halfWidth + 8.5) {
    const bankT = 1 - smoothstep(river.halfWidth - 2.0, river.halfWidth + 8.5, river.dist);
    const bedY = WORLD_CONFIG.waterLevel - 1.35;
    h = h * (1 - bankT) + bedY * bankT;
  }

  // Smooth natural sandy beaches & coastal drop-off into ocean around island perimeter
  const irregularCoast =
    WORLD_CONFIG.playableRadius -
    18 +
    Math.sin(Math.atan2(z, x) * 3.0 + 0.5) * 14 +
    Math.cos(Math.atan2(z, x) * 5.0 - 0.8) * 8;
  if (dist > irregularCoast - 14) {
    const coastT = smoothstep(irregularCoast - 14, irregularCoast + 32, dist);
    h = h * (1 - coastT) + (WORLD_CONFIG.waterLevel - 4.2) * coastT;
  }

  // Preserve exact flat central Phase 1-4 staging pad within r <= 12
  if (dist < 18) {
    const plazaBlend = smoothstep(11, 18, dist);
    h = 1.2 * (1 - plazaBlend) + h * plazaBlend;
  }

  return h;
}

/**
 * Builds the Rapier heightfield array in column-major order:
 * col runs -X -> +X, row runs -Z -> +Z, index = col * (nrows + 1) + row.
 */
export function buildHeightfieldData(): {
  nrows: number;
  ncols: number;
  heights: Float32Array;
  scale: Vec3;
} {
  const nrows = WORLD_CONFIG.terrainSegments;
  const ncols = WORLD_CONFIG.terrainSegments;
  const size = WORLD_CONFIG.terrainSize;
  const half = size * 0.5;
  const heights = new Float32Array((nrows + 1) * (ncols + 1));

  for (let col = 0; col <= ncols; col++) {
    const x = -half + (col / ncols) * size;
    for (let row = 0; row <= nrows; row++) {
      const z = -half + (row / nrows) * size;
      heights[col * (nrows + 1) + row] = getGroundHeightAt(x, z);
    }
  }

  return {
    nrows,
    ncols,
    heights,
    scale: { x: size, y: 1, z: size },
  };
}

const SHELTER_X = -22;
const SHELTER_Z = -14;
const SHELTER_BASE_Y = getGroundHeightAt(SHELTER_X, SHELTER_Z);

/**
 * Preserved Phase 1-4 Suncrest Crossroad central plaza & shooting range obstacles.
 */
export const CROSSROAD_CORE_OBSTACLES: StaticBoxObstacle[] = [
  // Central Outpost Shipping Containers
  { id: 'cont_1', kind: 'container_olive', x: -11, z: -8, width: 6.2, height: 2.7, depth: 2.5, rotY: 0.25 },
  { id: 'cont_2', kind: 'container_rust', x: 13, z: -10, width: 6.2, height: 2.7, depth: 2.5, rotY: -0.42 },
  { id: 'cont_3', kind: 'container_slate', x: -14, z: 14, width: 6.2, height: 2.7, depth: 2.5, rotY: 1.15 },
  { id: 'cont_4', kind: 'container_olive', x: 24, z: 8, width: 6.2, height: 2.7, depth: 2.5, rotY: 0.1 },

  // Enterable Tactical Shelter Building (West Outpost at x=-22, z=-14, doorway facing +Z)
  { id: 'shelter_floor', kind: 'building_floor', x: SHELTER_X, z: SHELTER_Z, absoluteY: SHELTER_BASE_Y, width: 7.4, height: 0.18, depth: 6.4, rotY: 0 },
  { id: 'shelter_wall_back', kind: 'building_wall', x: SHELTER_X, z: SHELTER_Z - 3.05, absoluteY: SHELTER_BASE_Y + 0.18, width: 7.4, height: 3.1, depth: 0.3, rotY: 0 },
  { id: 'shelter_wall_left', kind: 'building_wall', x: SHELTER_X - 3.55, z: SHELTER_Z, absoluteY: SHELTER_BASE_Y + 0.18, width: 0.3, height: 3.1, depth: 5.8, rotY: 0 },
  { id: 'shelter_wall_right', kind: 'building_wall', x: SHELTER_X + 3.55, z: SHELTER_Z, absoluteY: SHELTER_BASE_Y + 0.18, width: 0.3, height: 3.1, depth: 5.8, rotY: 0 },
  { id: 'shelter_wall_front_l', kind: 'building_wall', x: SHELTER_X - 2.4, z: SHELTER_Z + 3.05, absoluteY: SHELTER_BASE_Y + 0.18, width: 2.6, height: 3.1, depth: 0.3, rotY: 0 },
  { id: 'shelter_wall_front_r', kind: 'building_wall', x: SHELTER_X + 2.4, z: SHELTER_Z + 3.05, absoluteY: SHELTER_BASE_Y + 0.18, width: 2.6, height: 3.1, depth: 0.3, rotY: 0 },
  { id: 'shelter_door_lintel', kind: 'building_wall', x: SHELTER_X, z: SHELTER_Z + 3.05, absoluteY: SHELTER_BASE_Y + 2.48, width: 2.2, height: 0.8, depth: 0.3, rotY: 0 },
  { id: 'shelter_roof', kind: 'building_roof', x: SHELTER_X, z: SHELTER_Z, absoluteY: SHELTER_BASE_Y + 3.28, width: 7.9, height: 0.25, depth: 6.9, rotY: 0 },

  // Concrete Tactical Cover Walls
  { id: 'wall_n1', kind: 'concrete_wall', x: 0, z: -14, width: 7.5, height: 1.45, depth: 0.55, rotY: 0 },
  { id: 'wall_e1', kind: 'concrete_wall', x: 16, z: 2, width: 6.0, height: 2.2, depth: 0.6, rotY: Math.PI / 2 },
  { id: 'wall_w1', kind: 'concrete_wall', x: -18, z: 2, width: 6.5, height: 1.35, depth: 0.55, rotY: Math.PI / 2 + 0.18 },
  { id: 'wall_s1', kind: 'concrete_wall', x: 5, z: 18, width: 8.0, height: 2.3, depth: 0.6, rotY: -0.2 },

  // Elevated Concrete Platform + Walkable Ramp
  { id: 'platform_watch', kind: 'watchtower_base', x: 0, z: -25, width: 6.5, height: 2.2, depth: 6.5, rotY: 0 },
  { id: 'ramp_watch', kind: 'ramp_concrete', x: 0, z: -18.8, yOffset: 0.9, width: 3.0, height: 0.35, depth: 6.8, rotY: 0, rotX: 0.31 },

  // Tactical Supply Crates & Boulders
  { id: 'crate_1', kind: 'crate_wood', x: -5.5, z: -5.5, width: 1.3, height: 1.2, depth: 1.3, rotY: 0.3 },
  { id: 'crate_2', kind: 'crate_wood', x: -7.0, z: -6.1, width: 1.1, height: 0.8, depth: 1.1, rotY: -0.15 },
  { id: 'crate_3', kind: 'crate_wood', x: 8.5, z: 6.0, width: 1.4, height: 1.25, depth: 1.4, rotY: 0.7 },
  { id: 'crate_4', kind: 'crate_wood', x: 2.0, z: -25.0, yOffset: 2.2, width: 1.2, height: 1.0, depth: 1.2, rotY: 0.4 },
  { id: 'boulder_1', kind: 'boulder', x: -29, z: -24, width: 4.2, height: 2.8, depth: 3.8, rotY: 0.9 },
  { id: 'boulder_2', kind: 'boulder', x: 30, z: 27, width: 4.8, height: 3.2, depth: 4.0, rotY: -0.4 },
  { id: 'boulder_3', kind: 'boulder', x: -36, z: 18, width: 3.5, height: 2.4, depth: 3.2, rotY: 1.7 },
];

// Bridge decks across Suncrest River
const BRIDGE_OBSTACLES: StaticBoxObstacle[] = RIVER_BRIDGES.map((b) => ({
  id: b.id,
  kind: 'bridge_deck',
  x: b.x,
  z: b.z,
  absoluteY: b.deckY - 0.35,
  width: b.width,
  height: 0.35,
  depth: b.length,
  rotY: b.rotY,
}));

// Generate all open-world buildings across all 9 island locations
const ISLAND_BUILDINGS = generateIslandBuildings(getGroundHeightAt);

export const WORLD_DOORS = ISLAND_BUILDINGS.doors;
export const WORLD_BUILDING_FOOTPRINTS = ISLAND_BUILDINGS.footprints;
export const WORLD_BUILDING_LOOT_ANCHORS = ISLAND_BUILDINGS.lootAnchors;
export const WORLD_LANDMARKS = ISLAND_BUILDINGS.landmarks;
export const WORLD_INTERIOR_WAYPOINTS = ISLAND_BUILDINGS.interiorWaypoints;
export const WORLD_DECOR_PROPS = ISLAND_BUILDINGS.decorProps;

/**
 * Combined static obstacle colliders shared identically between server Rapier world,
 * client Rapier prediction world, and Three.js visuals.
 */
export const TEST_ARENA_OBSTACLES: StaticBoxObstacle[] = [
  ...CROSSROAD_CORE_OBSTACLES,
  ...BRIDGE_OBSTACLES,
  ...ISLAND_BUILDINGS.obstacles,
];

export const SPAWN_POINTS: Array<{ x: number; z: number; yaw: number }> = [
  { x: 0, z: 5, yaw: 0 },
  { x: -6, z: 8, yaw: -0.3 },
  { x: 6, z: 8, yaw: 0.3 },
  { x: -10, z: 2, yaw: -0.7 },
  { x: 10, z: 2, yaw: 0.7 },
  { x: 0, z: 12, yaw: 0 },
  { x: -4, z: -2, yaw: 0.2 },
  { x: 4, z: -2, yaw: -0.2 },
];

export const PLAYER_ACCENT_COLORS = [
  '#F59E0B', // Suncrest Amber
  '#38BDF8', // Coastal Sky
  '#34D399', // Tactical Sage
  '#FB7185', // Signal Coral
  '#A78BFA', // Ridge Violet
  '#FBBF24', // Ochre Gold
];
