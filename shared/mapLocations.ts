import type { MapLocationKind } from './types.ts';

export interface MapLocationDef {
  id: string;
  name: string;
  regionLabel: string;
  kind: MapLocationKind;
  x: number;
  z: number;
  radius: number;
  description: string;
}

export interface RoadPolyline {
  id: string;
  width: number;
  surface: 'asphalt' | 'dirt';
  points: Array<{ x: number; z: number }>;
}

export interface BridgeDef {
  id: string;
  x: number;
  z: number;
  width: number;
  length: number;
  rotY: number;
  deckY: number;
}

/**
 * Nine original named points of interest across Suncrest Island (540m walkable diameter).
 * Suncrest Crossroad stays at (0, 0) so Phase 1-4 staging, range targets, and cover remain intact.
 */
export const MAP_LOCATIONS: MapLocationDef[] = [
  {
    id: 'crossroad',
    name: 'Suncrest Crossroad',
    regionLabel: 'Small Town',
    kind: 'town',
    x: 0,
    z: -4,
    radius: 34,
    description: 'Central highland outpost, shelter, watchtower, and firing plaza.',
  },
  {
    id: 'harborview',
    name: 'Harborview City',
    regionLabel: 'Large City',
    kind: 'city',
    x: -92,
    z: -52,
    radius: 52,
    description: 'Dense urban grid with multi-story blocks, street cover, and rooftop angles.',
  },
  {
    id: 'ironridge',
    name: 'Ironridge Barracks',
    regionLabel: 'Military Training Area',
    kind: 'military',
    x: 118,
    z: -92,
    radius: 44,
    description: 'Fortified hillside camp with concrete bunkers, barracks, and container maze.',
  },
  {
    id: 'foundry',
    name: 'Foundry Yards',
    regionLabel: 'Industrial Area',
    kind: 'industrial',
    x: -132,
    z: 74,
    radius: 44,
    description: 'Heavy processing yard featuring steel tanks, smokestacks, and open factory bay.',
  },
  {
    id: 'cratehaven',
    name: 'Cratehaven Depot',
    regionLabel: 'Warehouse Complex',
    kind: 'warehouse',
    x: 116,
    z: 48,
    radius: 42,
    description: 'Logistics hub built around three wide-span steel warehouses and cargo stacks.',
  },
  {
    id: 'amberfield',
    name: 'Amberfield Farm',
    regionLabel: 'Farm Area',
    kind: 'farm',
    x: 22,
    z: 112,
    radius: 40,
    description: 'Rolling agricultural plains with red timber barn, grain silo, and farmhouse.',
  },
  {
    id: 'elmwood',
    name: 'Elmwood Estates',
    regionLabel: 'Residential Neighbourhood',
    kind: 'residential',
    x: -54,
    z: -146,
    radius: 42,
    description: 'Quiet hillside suburb of enterable two-story homes and courtyard cottages.',
  },
  {
    id: 'saltwind',
    name: 'Saltwind Village',
    regionLabel: 'Coastal Village',
    kind: 'coastal',
    x: -16,
    z: 196,
    radius: 42,
    description: 'Southern beachfront settlement with timber pier, boathouses, and beacon lighthouse.',
  },
  {
    id: 'helios',
    name: 'Helios Station',
    regionLabel: 'Abandoned Research Facility',
    kind: 'research',
    x: 14,
    z: -182,
    radius: 40,
    description: 'High-altitude brutalist science complex and radar array below the north ridge.',
  },
];

/**
 * Deterministic river centerline flowing from the NE alpine basin south to Saltwind Bay.
 * Used identically by terrain carving, river mesh generation, bridge placement, and minimap drawing.
 */
export const RIVER_PATH: Array<{ x: number; z: number; halfWidth: number }> = [
  { x: 64, z: -235, halfWidth: 6.5 },
  { x: 62, z: -180, halfWidth: 7.5 },
  { x: 58, z: -130, halfWidth: 8.5 },
  { x: 50, z: -80, halfWidth: 9.0 },
  { x: 48, z: -32, halfWidth: 9.2 },
  { x: 56, z: 18, halfWidth: 9.5 },
  { x: 62, z: 68, halfWidth: 10.0 },
  { x: 52, z: 118, halfWidth: 10.5 },
  { x: 36, z: 168, halfWidth: 12.0 },
  { x: 26, z: 225, halfWidth: 15.0 },
  { x: 18, z: 280, halfWidth: 19.0 },
];

/**
 * Computes distance and half-width to the winding Suncrest River centerline at (x, z).
 */
export function sampleRiverDistance(x: number, z: number): { dist: number; halfWidth: number } {
  let minDist = Infinity;
  let nearestWidth = 8.0;

  for (let i = 0; i < RIVER_PATH.length - 1; i++) {
    const a = RIVER_PATH[i];
    const b = RIVER_PATH[i + 1];
    const abx = b.x - a.x;
    const abz = b.z - a.z;
    const abLenSq = abx * abx + abz * abz;
    const t = abLenSq > 0 ? Math.max(0, Math.min(1, ((x - a.x) * abx + (z - a.z) * abz) / abLenSq)) : 0;
    const cx = a.x + abx * t;
    const cz = a.z + abz * t;
    const d = Math.hypot(x - cx, z - cz);
    if (d < minDist) {
      minDist = d;
      nearestWidth = a.halfWidth + (b.halfWidth - a.halfWidth) * t;
    }
  }

  return { dist: minDist, halfWidth: nearestWidth };
}

/**
 * Road network linking all 9 regions with island loop & cross-island highways.
 */
export const ROAD_SEGMENTS: RoadPolyline[] = [
  // East-West Cross Highway: Foundry -> Crossroad -> Cratehaven
  {
    id: 'road_ew_main',
    width: 6.2,
    surface: 'asphalt',
    points: [
      { x: -132, z: 74 },
      { x: -82, z: 46 },
      { x: -34, z: 18 },
      { x: 0, z: 12 },
      { x: 34, z: 16 },
      { x: 56, z: 18 },
      { x: 86, z: 32 },
      { x: 116, z: 48 },
    ],
  },
  // North-South Spine: Saltwind -> Amberfield -> Crossroad -> Elmwood -> Helios
  {
    id: 'road_ns_main',
    width: 5.8,
    surface: 'asphalt',
    points: [
      { x: -16, z: 196 },
      { x: 6, z: 152 },
      { x: 22, z: 112 },
      { x: 16, z: 62 },
      { x: 4, z: 22 },
      { x: 0, z: 12 },
      { x: -24, z: -36 },
      { x: -46, z: -88 },
      { x: -54, z: -146 },
      { x: -22, z: -170 },
      { x: 14, z: -182 },
    ],
  },
  // West Urban Connector: Foundry -> Harborview -> Elmwood
  {
    id: 'road_west_loop',
    width: 5.4,
    surface: 'asphalt',
    points: [
      { x: -132, z: 74 },
      { x: -124, z: 12 },
      { x: -92, z: -52 },
      { x: -78, z: -102 },
      { x: -54, z: -146 },
    ],
  },
  // Crossroad to Harborview shortcut
  {
    id: 'road_city_spur',
    width: 5.2,
    surface: 'asphalt',
    points: [
      { x: -28, z: -26 },
      { x: -62, z: -40 },
      { x: -92, z: -52 },
    ],
  },
  // East Military-Depot Link: Cratehaven -> Ironridge -> Helios
  {
    id: 'road_east_loop',
    width: 5.2,
    surface: 'dirt',
    points: [
      { x: 116, z: 48 },
      { x: 126, z: -16 },
      { x: 118, z: -92 },
      { x: 86, z: -142 },
      { x: 52, z: -168 },
      { x: 14, z: -182 },
    ],
  },
  // South Coastal Track: Foundry -> Saltwind -> Amberfield -> Cratehaven
  {
    id: 'road_south_coast',
    width: 4.8,
    surface: 'dirt',
    points: [
      { x: -132, z: 74 },
      { x: -98, z: 132 },
      { x: -54, z: 174 },
      { x: -16, z: 196 },
      { x: 22, z: 158 },
      { x: 46, z: 128 },
      { x: 84, z: 88 },
      { x: 116, z: 48 },
    ],
  },
];

/**
 * Returns minimum distance to any road polyline centerline and its surface metadata.
 */
export function sampleRoadDistance(x: number, z: number): { dist: number; halfWidth: number; surface: 'asphalt' | 'dirt' } {
  let minDist = Infinity;
  let bestHalf = 2.8;
  let bestSurface: 'asphalt' | 'dirt' = 'dirt';

  for (const road of ROAD_SEGMENTS) {
    const hw = road.width * 0.5;
    for (let i = 0; i < road.points.length - 1; i++) {
      const a = road.points[i];
      const b = road.points[i + 1];
      const abx = b.x - a.x;
      const abz = b.z - a.z;
      const abLenSq = abx * abx + abz * abz;
      const t = abLenSq > 0 ? Math.max(0, Math.min(1, ((x - a.x) * abx + (z - a.z) * abz) / abLenSq)) : 0;
      const cx = a.x + abx * t;
      const cz = a.z + abz * t;
      const d = Math.hypot(x - cx, z - cz);
      if (d < minDist) {
        minDist = d;
        bestHalf = hw;
        bestSurface = road.surface;
      }
    }
  }

  return { dist: minDist, halfWidth: bestHalf, surface: bestSurface };
}

/**
 * Solid road bridges spanning the Suncrest River at key road crossings.
 */
export const RIVER_BRIDGES: BridgeDef[] = [
  {
    id: 'bridge_central_east',
    x: 56,
    z: 18,
    width: 6.8,
    length: 28,
    rotY: Math.PI / 2 - 0.12,
    deckY: 1.45,
  },
  {
    id: 'bridge_north_research',
    x: 61,
    z: -162,
    width: 6.2,
    length: 25,
    rotY: Math.PI / 2 + 0.56,
    deckY: 4.55,
  },
  {
    id: 'bridge_south_farm',
    x: 54,
    z: 118,
    width: 6.2,
    length: 30,
    rotY: Math.PI / 2 - 0.72,
    deckY: 0.75,
  },
];

export function getNearestLocation(x: number, z: number): { location: MapLocationDef; dist: number } {
  let best = MAP_LOCATIONS[0];
  let bestDist = Infinity;
  for (const loc of MAP_LOCATIONS) {
    const d = Math.hypot(x - loc.x, z - loc.z);
    if (d < bestDist) {
      bestDist = d;
      best = loc;
    }
  }
  return { location: best, dist: bestDist };
}
