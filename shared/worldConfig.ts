import type { Vec3 } from './types.ts';

export const WORLD_CONFIG = {
  terrainSize: 240,
  terrainSegments: 96,
  playableRadius: 70,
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
  | 'building_roof';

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

/**
 * Deterministic Suncrest coastal highland terrain height function.
 * Used identically by server Rapier heightfield, client Rapier heightfield, and Three.js terrain mesh.
 */
export function getGroundHeightAt(x: number, z: number): number {
  const dist = Math.hypot(x, z);

  // Smooth central staging plaza (flat within r <= 12, smoothly blends out by r = 24)
  const plazaBlend = Math.min(1, Math.max(0, (dist - 11) / 15));
  const smoothPlaza = plazaBlend * plazaBlend * (3 - 2 * plazaBlend);

  // Multi-octave rolling hills
  const ridge1 = Math.sin(x * 0.045) * Math.cos(z * 0.042) * 3.4;
  const ridge2 = Math.sin(x * 0.095 + 1.2) * Math.sin(z * 0.085 - 0.6) * 1.45;
  const detail = Math.cos((x + z) * 0.16) * 0.35;

  let h = 1.2 + (ridge1 + ridge2 + detail) * smoothPlaza;

  // Gentle coastal drop-off outside playable perimeter into sea level
  if (dist > WORLD_CONFIG.playableRadius - 8) {
    const coastT = Math.min(1, (dist - (WORLD_CONFIG.playableRadius - 8)) / 30);
    const coastSmooth = coastT * coastT * (3 - 2 * coastT);
    h = h * (1 - coastSmooth) + (WORLD_CONFIG.waterLevel - 1.6) * coastSmooth;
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
 * Modular test-zone obstacles shared between server Rapier colliders and client 3D visuals.
 */
export const TEST_ARENA_OBSTACLES: StaticBoxObstacle[] = [
  // Central Outpost Shipping Containers
  {
    id: 'cont_1',
    kind: 'container_olive',
    x: -11,
    z: -8,
    width: 6.2,
    height: 2.7,
    depth: 2.5,
    rotY: 0.25,
  },
  {
    id: 'cont_2',
    kind: 'container_rust',
    x: 13,
    z: -10,
    width: 6.2,
    height: 2.7,
    depth: 2.5,
    rotY: -0.42,
  },
  {
    id: 'cont_3',
    kind: 'container_slate',
    x: -14,
    z: 14,
    width: 6.2,
    height: 2.7,
    depth: 2.5,
    rotY: 1.15,
  },
  {
    id: 'cont_4',
    kind: 'container_olive',
    x: 24,
    z: 8,
    width: 6.2,
    height: 2.7,
    depth: 2.5,
    rotY: 0.1,
  },

  // Enterable Tactical Shelter Building (West Outpost at x=-22, z=-14, doorway facing +Z)
  {
    id: 'shelter_floor',
    kind: 'building_floor',
    x: SHELTER_X,
    z: SHELTER_Z,
    absoluteY: SHELTER_BASE_Y,
    width: 7.4,
    height: 0.18,
    depth: 6.4,
    rotY: 0,
  },
  {
    id: 'shelter_wall_back',
    kind: 'building_wall',
    x: SHELTER_X,
    z: SHELTER_Z - 3.05,
    absoluteY: SHELTER_BASE_Y + 0.18,
    width: 7.4,
    height: 3.1,
    depth: 0.3,
    rotY: 0,
  },
  {
    id: 'shelter_wall_left',
    kind: 'building_wall',
    x: SHELTER_X - 3.55,
    z: SHELTER_Z,
    absoluteY: SHELTER_BASE_Y + 0.18,
    width: 0.3,
    height: 3.1,
    depth: 5.8,
    rotY: 0,
  },
  {
    id: 'shelter_wall_right',
    kind: 'building_wall',
    x: SHELTER_X + 3.55,
    z: SHELTER_Z,
    absoluteY: SHELTER_BASE_Y + 0.18,
    width: 0.3,
    height: 3.1,
    depth: 5.8,
    rotY: 0,
  },
  // Front wall split around a 2.2m-wide central doorway
  {
    id: 'shelter_wall_front_l',
    kind: 'building_wall',
    x: SHELTER_X - 2.4,
    z: SHELTER_Z + 3.05,
    absoluteY: SHELTER_BASE_Y + 0.18,
    width: 2.6,
    height: 3.1,
    depth: 0.3,
    rotY: 0,
  },
  {
    id: 'shelter_wall_front_r',
    kind: 'building_wall',
    x: SHELTER_X + 2.4,
    z: SHELTER_Z + 3.05,
    absoluteY: SHELTER_BASE_Y + 0.18,
    width: 2.6,
    height: 3.1,
    depth: 0.3,
    rotY: 0,
  },
  {
    id: 'shelter_door_lintel',
    kind: 'building_wall',
    x: SHELTER_X,
    z: SHELTER_Z + 3.05,
    absoluteY: SHELTER_BASE_Y + 2.48,
    width: 2.2,
    height: 0.8,
    depth: 0.3,
    rotY: 0,
  },
  {
    id: 'shelter_roof',
    kind: 'building_roof',
    x: SHELTER_X,
    z: SHELTER_Z,
    absoluteY: SHELTER_BASE_Y + 3.28,
    width: 7.9,
    height: 0.25,
    depth: 6.9,
    rotY: 0,
  },

  // Concrete Tactical Cover Walls (waist-high & full-height for TPP/FPP peek testing)
  {
    id: 'wall_n1',
    kind: 'concrete_wall',
    x: 0,
    z: -14,
    width: 7.5,
    height: 1.45,
    depth: 0.55,
    rotY: 0,
  },
  {
    id: 'wall_e1',
    kind: 'concrete_wall',
    x: 16,
    z: 2,
    width: 6.0,
    height: 2.2,
    depth: 0.6,
    rotY: Math.PI / 2,
  },
  {
    id: 'wall_w1',
    kind: 'concrete_wall',
    x: -18,
    z: 2,
    width: 6.5,
    height: 1.35,
    depth: 0.55,
    rotY: Math.PI / 2 + 0.18,
  },
  {
    id: 'wall_s1',
    kind: 'concrete_wall',
    x: 5,
    z: 18,
    width: 8.0,
    height: 2.3,
    depth: 0.6,
    rotY: -0.2,
  },

  // Elevated Concrete Platform + Walkable Ramp for physics & jump testing
  {
    id: 'platform_watch',
    kind: 'watchtower_base',
    x: 0,
    z: -25,
    width: 6.5,
    height: 2.2,
    depth: 6.5,
    rotY: 0,
  },
  {
    id: 'ramp_watch',
    kind: 'ramp_concrete',
    x: 0,
    z: -18.8,
    yOffset: 0.9,
    width: 3.0,
    height: 0.35,
    depth: 6.8,
    rotY: 0,
    rotX: 0.31,
  },

  // Secondary Outpost Bunker on East Ridge
  {
    id: 'bunker_east',
    kind: 'concrete_bunker',
    x: 34,
    z: -22,
    width: 7.0,
    height: 3.0,
    depth: 5.5,
    rotY: -0.55,
  },

  // Tactical Supply Crates (climbable/step-up heights)
  {
    id: 'crate_1',
    kind: 'crate_wood',
    x: -5.5,
    z: -5.5,
    width: 1.3,
    height: 1.2,
    depth: 1.3,
    rotY: 0.3,
  },
  {
    id: 'crate_2',
    kind: 'crate_wood',
    x: -7.0,
    z: -6.1,
    width: 1.1,
    height: 0.8,
    depth: 1.1,
    rotY: -0.15,
  },
  {
    id: 'crate_3',
    kind: 'crate_wood',
    x: 8.5,
    z: 6.0,
    width: 1.4,
    height: 1.25,
    depth: 1.4,
    rotY: 0.7,
  },
  {
    id: 'crate_4',
    kind: 'crate_wood',
    x: 2.0,
    z: -25.0,
    yOffset: 2.2,
    width: 1.2,
    height: 1.0,
    depth: 1.2,
    rotY: 0.4,
  },

  // Natural Coastal Boulders
  {
    id: 'boulder_1',
    kind: 'boulder',
    x: -29,
    z: -24,
    width: 4.2,
    height: 2.8,
    depth: 3.8,
    rotY: 0.9,
  },
  {
    id: 'boulder_2',
    kind: 'boulder',
    x: 30,
    z: 27,
    width: 4.8,
    height: 3.2,
    depth: 4.0,
    rotY: -0.4,
  },
  {
    id: 'boulder_3',
    kind: 'boulder',
    x: -36,
    z: 18,
    width: 3.5,
    height: 2.4,
    depth: 3.2,
    rotY: 1.7,
  },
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
