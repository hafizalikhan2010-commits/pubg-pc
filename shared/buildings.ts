import type { StaticBoxObstacle } from './worldConfig.ts';

export type BuildingStyle =
  | 'cottage'
  | 'townhouse_2f'
  | 'warehouse'
  | 'barracks'
  | 'barn'
  | 'research_lab'
  | 'city_block';

export interface DoorDef {
  id: string;
  buildingId: string;
  locationId: string;
  hingeX: number;
  hingeY: number;
  hingeZ: number;
  width: number;
  height: number;
  thickness: number;
  closedRotY: number;
  openRotY: number;
  centerX: number;
  centerZ: number;
}

export interface BuildingLootAnchor {
  id: string;
  locationId: string;
  x: number;
  y: number;
  z: number;
  tier: 'military' | 'industrial' | 'civilian' | 'farm' | 'research' | 'coastal';
}

export interface BuildingFootprint {
  id: string;
  locationId: string;
  style: BuildingStyle;
  x: number;
  z: number;
  width: number;
  depth: number;
  rotY: number;
  roofColor: string;
  wallColor: string;
}

export interface LandmarkDef {
  id: string;
  locationId: string;
  kind: 'lighthouse' | 'silo' | 'smokestack' | 'radar_dish' | 'water_tower' | 'watch_frame';
  x: number;
  y: number;
  z: number;
  height: number;
  radius: number;
}

export interface InteriorWaypointDef {
  x: number;
  z: number;
  locationId: string;
}

export interface BuildingDecorProp {
  id: string;
  locationId: string;
  kind: 'desk' | 'shelf' | 'hay_bale' | 'fuel_tank' | 'pier_plank' | 'street_lamp';
  x: number;
  y: number;
  z: number;
  width: number;
  height: number;
  depth: number;
  rotY: number;
}

export interface IslandBuildingsBundle {
  obstacles: StaticBoxObstacle[];
  doors: DoorDef[];
  lootAnchors: BuildingLootAnchor[];
  footprints: BuildingFootprint[];
  landmarks: LandmarkDef[];
  interiorWaypoints: InteriorWaypointDef[];
  decorProps: BuildingDecorProp[];
}

interface BuildPlacement {
  id: string;
  locationId: string;
  style: BuildingStyle;
  x: number;
  z: number;
  rotY?: number;
  tier: BuildingLootAnchor['tier'];
}

const BUILDING_PLACEMENTS: BuildPlacement[] = [
  // Harborview City (Large City — x:-92, z:-52)
  { id: 'hv_block_n', locationId: 'harborview', style: 'city_block', x: -96, z: -72, rotY: 0, tier: 'civilian' },
  { id: 'hv_block_w', locationId: 'harborview', style: 'city_block', x: -116, z: -48, rotY: Math.PI / 2, tier: 'civilian' },
  { id: 'hv_town_e', locationId: 'harborview', style: 'townhouse_2f', x: -72, z: -42, rotY: -Math.PI / 2, tier: 'civilian' },
  { id: 'hv_town_s', locationId: 'harborview', style: 'townhouse_2f', x: -94, z: -26, rotY: Math.PI, tier: 'civilian' },
  { id: 'hv_cottage_sw', locationId: 'harborview', style: 'cottage', x: -114, z: -24, rotY: 0.25, tier: 'civilian' },

  // Ironridge Barracks (Military Training Area — x:118, z:-92)
  { id: 'ir_barracks_n', locationId: 'ironridge', style: 'barracks', x: 116, z: -108, rotY: 0, tier: 'military' },
  { id: 'ir_barracks_s', locationId: 'ironridge', style: 'barracks', x: 122, z: -76, rotY: Math.PI, tier: 'military' },
  { id: 'ir_warehouse', locationId: 'ironridge', style: 'warehouse', x: 96, z: -92, rotY: Math.PI / 2, tier: 'military' },

  // Foundry Yards (Industrial Area — x:-132, z:74)
  { id: 'fy_factory', locationId: 'foundry', style: 'warehouse', x: -136, z: 64, rotY: 0, tier: 'industrial' },
  { id: 'fy_office', locationId: 'foundry', style: 'townhouse_2f', x: -112, z: 84, rotY: -Math.PI / 2, tier: 'industrial' },
  { id: 'fy_shed', locationId: 'foundry', style: 'cottage', x: -152, z: 86, rotY: 0.15, tier: 'industrial' },

  // Cratehaven Depot (Warehouse Complex — x:116, z:48)
  { id: 'ch_wh_1', locationId: 'cratehaven', style: 'warehouse', x: 108, z: 34, rotY: 0, tier: 'industrial' },
  { id: 'ch_wh_2', locationId: 'cratehaven', style: 'warehouse', x: 132, z: 58, rotY: Math.PI / 2, tier: 'industrial' },
  { id: 'ch_wh_3', locationId: 'cratehaven', style: 'barracks', x: 96, z: 64, rotY: 0.1, tier: 'industrial' },

  // Amberfield Farm (Farm Area — x:22, z:112)
  { id: 'af_barn', locationId: 'amberfield', style: 'barn', x: 14, z: 100, rotY: 0.12, tier: 'farm' },
  { id: 'af_house', locationId: 'amberfield', style: 'cottage', x: -4, z: 114, rotY: -0.25, tier: 'farm' },
  { id: 'af_shed', locationId: 'amberfield', style: 'cottage', x: 4, z: 128, rotY: 0.4, tier: 'farm' },

  // Elmwood Estates (Residential Neighbourhood — x:-54, z:-146)
  { id: 'ew_home_1', locationId: 'elmwood', style: 'townhouse_2f', x: -64, z: -156, rotY: 0, tier: 'civilian' },
  { id: 'ew_home_2', locationId: 'elmwood', style: 'cottage', x: -42, z: -152, rotY: -0.15, tier: 'civilian' },
  { id: 'ew_home_3', locationId: 'elmwood', style: 'townhouse_2f', x: -62, z: -130, rotY: Math.PI, tier: 'civilian' },
  { id: 'ew_home_4', locationId: 'elmwood', style: 'cottage', x: -40, z: -134, rotY: Math.PI + 0.2, tier: 'civilian' },

  // Saltwind Village (Coastal Village — x:-16, z:196)
  { id: 'sw_house_1', locationId: 'saltwind', style: 'cottage', x: -30, z: 192, rotY: 0.2, tier: 'coastal' },
  { id: 'sw_house_2', locationId: 'saltwind', style: 'cottage', x: -4, z: 190, rotY: -0.15, tier: 'coastal' },
  { id: 'sw_boathouse', locationId: 'saltwind', style: 'barracks', x: -20, z: 210, rotY: Math.PI, tier: 'coastal' },

  // Helios Station (Abandoned Research Facility — x:14, z:-182)
  { id: 'hs_lab_main', locationId: 'helios', style: 'research_lab', x: 14, z: -186, rotY: 0, tier: 'research' },
  { id: 'hs_wing_w', locationId: 'helios', style: 'barracks', x: -12, z: -180, rotY: Math.PI / 2, tier: 'research' },
];

function toWorld(
  ox: number,
  oz: number,
  rotY: number,
  lx: number,
  lz: number
): { x: number; z: number } {
  const c = Math.cos(rotY);
  const s = Math.sin(rotY);
  return {
    x: ox + lx * c + lz * s,
    z: oz - lx * s + lz * c,
  };
}

function addLocalBox(
  obstacles: StaticBoxObstacle[],
  placement: BuildPlacement,
  baseY: number,
  suffix: string,
  kind: StaticBoxObstacle['kind'],
  lx: number,
  ly: number,
  lz: number,
  width: number,
  height: number,
  depth: number,
  localRotY = 0,
  rotX?: number
): void {
  const rotY = placement.rotY ?? 0;
  const p = toWorld(placement.x, placement.z, rotY, lx, lz);
  obstacles.push({
    id: `${placement.id}_${suffix}`,
    kind,
    x: p.x,
    z: p.z,
    absoluteY: baseY + ly,
    width,
    height,
    depth,
    rotY: rotY + localRotY,
    ...(rotX !== undefined ? { rotX } : {}),
  });
}

function addLocalDoor(
  doors: DoorDef[],
  placement: BuildPlacement,
  baseY: number,
  suffix: string,
  lx: number,
  ly: number,
  lz: number,
  width = 1.8,
  height = 2.35
): void {
  const rotY = placement.rotY ?? 0;
  const hinge = toWorld(placement.x, placement.z, rotY, lx - width * 0.5, lz);
  const center = toWorld(placement.x, placement.z, rotY, lx, lz);
  doors.push({
    id: `${placement.id}_${suffix}`,
    buildingId: placement.id,
    locationId: placement.locationId,
    hingeX: hinge.x,
    hingeY: baseY + ly,
    hingeZ: hinge.z,
    width,
    height,
    thickness: 0.12,
    closedRotY: rotY,
    openRotY: rotY - Math.PI * 0.58,
    centerX: center.x,
    centerZ: center.z,
  });
}

function addLootAnchor(
  list: BuildingLootAnchor[],
  placement: BuildPlacement,
  baseY: number,
  suffix: string,
  lx: number,
  ly: number,
  lz: number
): void {
  const p = toWorld(placement.x, placement.z, placement.rotY ?? 0, lx, lz);
  list.push({
    id: `loot_${placement.id}_${suffix}`,
    locationId: placement.locationId,
    x: Number(p.x.toFixed(2)),
    y: Number((baseY + ly).toFixed(2)),
    z: Number(p.z.toFixed(2)),
    tier: placement.tier,
  });
}

function addWallWithWindow(
  obstacles: StaticBoxObstacle[],
  placement: BuildPlacement,
  baseY: number,
  name: string,
  side: 'north' | 'south' | 'east' | 'west',
  span: number,
  offsetDist: number,
  height: number,
  wallT: number,
  winWidth = 2.0,
  sillH = 1.0,
  winH = 1.35
): void {
  const segLen = Math.max(0.8, (span - winWidth) * 0.5);
  const segOffset = (winWidth + segLen) * 0.5;
  const topH = Math.max(0.35, height - sillH - winH);

  if (side === 'north' || side === 'south') {
    const z = side === 'south' ? offsetDist : -offsetDist;
    addLocalBox(obstacles, placement, baseY, `${name}_l`, 'building_wall', -segOffset, 0, z, segLen, height, wallT);
    addLocalBox(obstacles, placement, baseY, `${name}_r`, 'building_wall', segOffset, 0, z, segLen, height, wallT);
    addLocalBox(obstacles, placement, baseY, `${name}_sill`, 'building_wall', 0, 0, z, winWidth, sillH, wallT);
    addLocalBox(obstacles, placement, baseY, `${name}_hdr`, 'building_wall', 0, sillH + winH, z, winWidth, topH, wallT);
  } else {
    const x = side === 'east' ? offsetDist : -offsetDist;
    addLocalBox(obstacles, placement, baseY, `${name}_b`, 'building_wall', x, 0, -segOffset, wallT, height, segLen);
    addLocalBox(obstacles, placement, baseY, `${name}_f`, 'building_wall', x, 0, segOffset, wallT, height, segLen);
    addLocalBox(obstacles, placement, baseY, `${name}_sill`, 'building_wall', x, 0, 0, wallT, sillH, winWidth);
    addLocalBox(obstacles, placement, baseY, `${name}_hdr`, 'building_wall', x, sillH + winH, 0, wallT, topH, winWidth);
  }
}

function addWallWithDoor(
  obstacles: StaticBoxObstacle[],
  doors: DoorDef[],
  placement: BuildPlacement,
  baseY: number,
  name: string,
  z: number,
  span: number,
  height: number,
  wallT: number,
  doorW = 2.2,
  doorH = 2.45,
  withHingedDoor = true
): void {
  const segLen = Math.max(0.8, (span - doorW) * 0.5);
  const segOff = (doorW + segLen) * 0.5;
  addLocalBox(obstacles, placement, baseY, `${name}_l`, 'building_wall', -segOff, 0, z, segLen, height, wallT);
  addLocalBox(obstacles, placement, baseY, `${name}_r`, 'building_wall', segOff, 0, z, segLen, height, wallT);
  if (height > doorH + 0.15) {
    addLocalBox(obstacles, placement, baseY, `${name}_lintel`, 'building_wall', 0, doorH, z, doorW, height - doorH, wallT);
  }
  if (withHingedDoor) {
    addLocalDoor(doors, placement, baseY, `door_${name}`, 0, 0, z, doorW - 0.1, doorH - 0.05);
  }
}

function stylePalette(style: BuildingStyle): { wall: string; roof: string } {
  switch (style) {
    case 'cottage':
      return { wall: '#d9cfc0', roof: '#8c4b37' };
    case 'townhouse_2f':
      return { wall: '#cfc7b9', roof: '#515a63' };
    case 'warehouse':
      return { wall: '#7f8a92', roof: '#4e5962' };
    case 'barracks':
      return { wall: '#9ea398', roof: '#5e665a' };
    case 'barn':
      return { wall: '#8f392d', roof: '#4d3b32' };
    case 'research_lab':
      return { wall: '#d6dce0', roof: '#5a6b78' };
    case 'city_block':
      return { wall: '#b8bec2', roof: '#495057' };
  }
}

/**
 * Generates all accessible island buildings, solid colliders, windows, doorways,
 * hinged doors, staircases, loot anchors, interior bot waypoints, and landmarks.
 */
export function generateIslandBuildings(
  getGroundHeightAt: (x: number, z: number) => number
): IslandBuildingsBundle {
  const obstacles: StaticBoxObstacle[] = [];
  const doors: DoorDef[] = [];
  const lootAnchors: BuildingLootAnchor[] = [];
  const footprints: BuildingFootprint[] = [];
  const landmarks: LandmarkDef[] = [];
  const interiorWaypoints: InteriorWaypointDef[] = [];
  const decorProps: BuildingDecorProp[] = [];

  for (const p of BUILDING_PLACEMENTS) {
    const baseY = getGroundHeightAt(p.x, p.z) - 0.04;
    const rotY = p.rotY ?? 0;
    const pal = stylePalette(p.style);
    const wallT = 0.34;

    if (p.style === 'cottage') {
      const w = 9.0;
      const d = 7.4;
      const h = 3.2;
      const floorH = 0.22;
      const fb = baseY + floorH;
      addLocalBox(obstacles, p, baseY, 'floor', 'building_floor', 0, 0, 0, w, floorH, d);
      addWallWithDoor(obstacles, doors, p, fb, 'front', d * 0.5 - wallT * 0.5, w, h, wallT, 2.2, 2.4, true);
      addWallWithWindow(obstacles, p, fb, 'back', 'north', w, d * 0.5 - wallT * 0.5, h, wallT, 2.2, 1.0, 1.3);
      addWallWithWindow(obstacles, p, fb, 'left', 'west', d - wallT * 2, w * 0.5 - wallT * 0.5, h, wallT, 1.8, 1.0, 1.3);
      addWallWithWindow(obstacles, p, fb, 'right', 'east', d - wallT * 2, w * 0.5 - wallT * 0.5, h, wallT, 1.8, 1.0, 1.3);
      addLocalBox(obstacles, p, fb, 'roof', 'building_roof', 0, h, 0, w + 0.8, 0.3, d + 0.8);

      addLootAnchor(lootAnchors, p, fb, 'a', -1.8, 0.04, -1.2);
      addLootAnchor(lootAnchors, p, fb, 'b', 2.0, 0.04, 0.6);
      interiorWaypoints.push({ ...toWorld(p.x, p.z, rotY, 0, 0), locationId: p.locationId });
      interiorWaypoints.push({ ...toWorld(p.x, p.z, rotY, 0, d * 0.5 + 2.2), locationId: p.locationId });
      footprints.push({ id: p.id, locationId: p.locationId, style: p.style, x: p.x, z: p.z, width: w, depth: d, rotY, roofColor: pal.roof, wallColor: pal.wall });
      const dp = toWorld(p.x, p.z, rotY, -2.5, -2.2);
      decorProps.push({ id: `${p.id}_desk`, locationId: p.locationId, kind: 'desk', x: dp.x, y: fb, z: dp.z, width: 1.6, height: 0.78, depth: 0.8, rotY });
    } else if (p.style === 'barracks') {
      const w = 13.0;
      const d = 7.4;
      const h = 3.5;
      const floorH = 0.24;
      const fb = baseY + floorH;
      addLocalBox(obstacles, p, baseY, 'floor', 'building_floor', 0, 0, 0, w, floorH, d);
      // Both front and back doors open for fast flow-through
      addWallWithDoor(obstacles, doors, p, fb, 'front', d * 0.5 - wallT * 0.5, w, h, wallT, 2.4, 2.5, true);
      addWallWithDoor(obstacles, doors, p, fb, 'back', -(d * 0.5 - wallT * 0.5), w, h, wallT, 2.4, 2.5, false);
      addWallWithWindow(obstacles, p, fb, 'left', 'west', d - wallT * 2, w * 0.5 - wallT * 0.5, h, wallT, 2.0, 1.05, 1.25);
      addWallWithWindow(obstacles, p, fb, 'right', 'east', d - wallT * 2, w * 0.5 - wallT * 0.5, h, wallT, 2.0, 1.05, 1.25);
      addLocalBox(obstacles, p, fb, 'roof', 'building_roof', 0, h, 0, w + 0.6, 0.32, d + 0.6);

      addLootAnchor(lootAnchors, p, fb, 'a', -3.6, 0.04, -1.1);
      addLootAnchor(lootAnchors, p, fb, 'b', 3.4, 0.04, 1.2);
      addLootAnchor(lootAnchors, p, fb, 'c', 0.0, 0.04, 0.0);
      interiorWaypoints.push({ ...toWorld(p.x, p.z, rotY, -2.5, 0), locationId: p.locationId });
      interiorWaypoints.push({ ...toWorld(p.x, p.z, rotY, 2.5, 0), locationId: p.locationId });
      footprints.push({ id: p.id, locationId: p.locationId, style: p.style, x: p.x, z: p.z, width: w, depth: d, rotY, roofColor: pal.roof, wallColor: pal.wall });
    } else if (p.style === 'warehouse') {
      const w = 16.0;
      const d = 11.0;
      const h = 5.4;
      const floorH = 0.25;
      const fb = baseY + floorH;
      addLocalBox(obstacles, p, baseY, 'floor', 'building_floor', 0, 0, 0, w, floorH, d);
      // Wide open cargo bay doors on both ends
      addWallWithDoor(obstacles, doors, p, fb, 'front', d * 0.5 - wallT * 0.5, w, h, wallT, 4.4, 3.6, false);
      addWallWithDoor(obstacles, doors, p, fb, 'back', -(d * 0.5 - wallT * 0.5), w, h, wallT, 4.4, 3.6, false);
      addWallWithWindow(obstacles, p, fb, 'left', 'west', d - wallT * 2, w * 0.5 - wallT * 0.5, h, wallT, 2.8, 2.8, 1.4);
      addWallWithWindow(obstacles, p, fb, 'right', 'east', d - wallT * 2, w * 0.5 - wallT * 0.5, h, wallT, 2.8, 2.8, 1.4);
      addLocalBox(obstacles, p, fb, 'roof', 'building_roof', 0, h, 0, w + 0.8, 0.36, d + 0.8);
      // Interior tactical crates
      addLocalBox(obstacles, p, fb, 'crate_a', 'crate_wood', -4.8, 0, -2.5, 1.8, 1.4, 1.8, 0.12);
      addLocalBox(obstacles, p, fb, 'crate_b', 'crate_wood', 4.6, 0, 2.2, 2.0, 1.5, 1.6, -0.2);

      addLootAnchor(lootAnchors, p, fb, 'a', -4.2, 0.04, 1.8);
      addLootAnchor(lootAnchors, p, fb, 'b', 4.4, 0.04, -2.4);
      addLootAnchor(lootAnchors, p, fb, 'c', 0, 0.04, 0);
      interiorWaypoints.push({ ...toWorld(p.x, p.z, rotY, 0, -2.5), locationId: p.locationId });
      interiorWaypoints.push({ ...toWorld(p.x, p.z, rotY, 0, 2.5), locationId: p.locationId });
      footprints.push({ id: p.id, locationId: p.locationId, style: p.style, x: p.x, z: p.z, width: w, depth: d, rotY, roofColor: pal.roof, wallColor: pal.wall });
    } else if (p.style === 'barn') {
      const w = 14.5;
      const d = 10.5;
      const h = 5.2;
      const floorH = 0.24;
      const fb = baseY + floorH;
      addLocalBox(obstacles, p, baseY, 'floor', 'building_floor', 0, 0, 0, w, floorH, d);
      addWallWithDoor(obstacles, doors, p, fb, 'front', d * 0.5 - wallT * 0.5, w, h, wallT, 3.8, 3.4, false);
      addWallWithDoor(obstacles, doors, p, fb, 'back', -(d * 0.5 - wallT * 0.5), w, h, wallT, 3.4, 3.2, false);
      addWallWithWindow(obstacles, p, fb, 'left', 'west', d - wallT * 2, w * 0.5 - wallT * 0.5, h, wallT, 2.0, 1.2, 1.4);
      addWallWithWindow(obstacles, p, fb, 'right', 'east', d - wallT * 2, w * 0.5 - wallT * 0.5, h, wallT, 2.0, 1.2, 1.4);
      addLocalBox(obstacles, p, fb, 'roof', 'building_roof', 0, h, 0, w + 0.9, 0.35, d + 0.9);
      // Hay bale cover inside
      addLocalBox(obstacles, p, fb, 'hay_1', 'crate_wood', -4.2, 0, 1.0, 1.6, 1.1, 1.6, 0.2);

      addLootAnchor(lootAnchors, p, fb, 'a', -3.2, 0.04, -2.0);
      addLootAnchor(lootAnchors, p, fb, 'b', 3.4, 0.04, 1.5);
      interiorWaypoints.push({ ...toWorld(p.x, p.z, rotY, 0, 0), locationId: p.locationId });
      footprints.push({ id: p.id, locationId: p.locationId, style: p.style, x: p.x, z: p.z, width: w, depth: d, rotY, roofColor: pal.roof, wallColor: pal.wall });
      const hp = toWorld(p.x, p.z, rotY, 4.2, -2.6);
      decorProps.push({ id: `${p.id}_hay`, locationId: p.locationId, kind: 'hay_bale', x: hp.x, y: fb, z: hp.z, width: 1.5, height: 1.0, depth: 1.2, rotY });
    } else if (p.style === 'townhouse_2f' || p.style === 'city_block' || p.style === 'research_lab') {
      const w = p.style === 'city_block' ? 14.0 : p.style === 'research_lab' ? 15.0 : 11.2;
      const d = p.style === 'city_block' ? 10.2 : p.style === 'research_lab' ? 10.8 : 9.4;
      const h1 = 3.3;
      const h2 = 3.2;
      const floorH = 0.24;
      const fb = baseY + floorH;
      const f2 = fb + h1;
      const stairX = -w * 0.5 + 1.65;

      // Ground floor slab + outer walls
      addLocalBox(obstacles, p, baseY, 'floor1', 'building_floor', 0, 0, 0, w, floorH, d);
      addWallWithDoor(obstacles, doors, p, fb, 'front', d * 0.5 - wallT * 0.5, w, h1, wallT, 2.4, 2.5, true);
      addWallWithWindow(obstacles, p, fb, 'back1', 'north', w, d * 0.5 - wallT * 0.5, h1, wallT, 2.6, 1.0, 1.35);
      addWallWithWindow(obstacles, p, fb, 'left1', 'west', d - wallT * 2, w * 0.5 - wallT * 0.5, h1, wallT, 2.2, 1.0, 1.35);
      addWallWithWindow(obstacles, p, fb, 'right1', 'east', d - wallT * 2, w * 0.5 - wallT * 0.5, h1, wallT, 2.2, 1.0, 1.35);

      // Second floor slab split cleanly to leave an open stairwell slot on the west edge
      const mainSlabW = w - 3.0;
      addLocalBox(obstacles, p, fb, 'floor2_main', 'building_floor', 1.5, h1 - 0.16, 0, mainSlabW, 0.24, d - 0.1);
      // North landing slab connecting top of stairs to floor 2
      addLocalBox(obstacles, p, fb, 'floor2_landing', 'building_floor', stairX, h1 - 0.16, -d * 0.5 + 1.55, 2.7, 0.24, 2.9);

      // Walkable interior staircase ramp (pitch ~29 deg, comfortably below 46 deg climb max)
      addLocalBox(
        obstacles,
        p,
        fb,
        'stairs',
        'ramp_concrete',
        stairX,
        h1 * 0.45,
        0.55,
        2.15,
        0.26,
        6.1,
        0,
        0.5
      );

      // Second floor outer walls with windows
      addWallWithWindow(obstacles, p, f2, 'front2', 'south', w, d * 0.5 - wallT * 0.5, h2, wallT, 2.8, 1.0, 1.4);
      addWallWithWindow(obstacles, p, f2, 'back2', 'north', w, d * 0.5 - wallT * 0.5, h2, wallT, 2.8, 1.0, 1.4);
      addWallWithWindow(obstacles, p, f2, 'left2', 'west', d - wallT * 2, w * 0.5 - wallT * 0.5, h2, wallT, 2.2, 1.0, 1.4);
      addWallWithWindow(obstacles, p, f2, 'right2', 'east', d - wallT * 2, w * 0.5 - wallT * 0.5, h2, wallT, 2.2, 1.0, 1.4);

      // Flat roof with subtle overhang
      addLocalBox(obstacles, p, f2, 'roof', 'building_roof', 0, h2, 0, w + 0.7, 0.34, d + 0.7);

      addLootAnchor(lootAnchors, p, fb, 'g1', 1.8, 0.04, 0.6);
      addLootAnchor(lootAnchors, p, fb, 'g2', 2.4, 0.04, -2.0);
      addLootAnchor(lootAnchors, p, f2, 'u1', 1.6, 0.14, 1.0);
      addLootAnchor(lootAnchors, p, f2, 'u2', 3.0, 0.14, -1.8);
      interiorWaypoints.push({ ...toWorld(p.x, p.z, rotY, 1.8, 0.5), locationId: p.locationId });
      interiorWaypoints.push({ ...toWorld(p.x, p.z, rotY, 0, d * 0.5 + 2.4), locationId: p.locationId });
      footprints.push({ id: p.id, locationId: p.locationId, style: p.style, x: p.x, z: p.z, width: w, depth: d, rotY, roofColor: pal.roof, wallColor: pal.wall });
    }
  }

  // Iconic Region Landmarks (rendered with LOD & night lights)
  const addLandmark = (
    id: string,
    locationId: string,
    kind: LandmarkDef['kind'],
    x: number,
    z: number,
    height: number,
    radius: number
  ) => {
    landmarks.push({ id, locationId, kind, x, y: getGroundHeightAt(x, z), z, height, radius });
  };

  addLandmark('lm_saltwind_lighthouse', 'saltwind', 'lighthouse', -38, 214, 19, 2.2);
  addLandmark('lm_amberfield_silo_1', 'amberfield', 'silo', 27, 98, 11.5, 2.4);
  addLandmark('lm_amberfield_silo_2', 'amberfield', 'silo', 32.5, 100.5, 9.5, 2.1);
  addLandmark('lm_foundry_stack_1', 'foundry', 'smokestack', -149, 60, 22, 1.5);
  addLandmark('lm_foundry_stack_2', 'foundry', 'smokestack', -142, 54, 18, 1.3);
  addLandmark('lm_helios_radar', 'helios', 'radar_dish', 28, -196, 15, 3.6);
  addLandmark('lm_ironridge_tower', 'ironridge', 'water_tower', 132, -104, 14, 2.5);
  addLandmark('lm_harbor_tower', 'harborview', 'water_tower', -76, -70, 13, 2.2);

  // Solid smokestack / silo / lighthouse base colliders so players & bots can't walk through them
  for (const lm of landmarks) {
    obstacles.push({
      id: `${lm.id}_col`,
      kind: 'concrete_bunker',
      x: lm.x,
      z: lm.z,
      width: lm.radius * 1.9,
      height: Math.min(lm.height, 8),
      depth: lm.radius * 1.9,
      rotY: 0,
    });
  }

  // Street lamps illuminating key intersections at dusk/night
  const lampCoords: Array<[string, number, number]> = [
    ['crossroad', -8, 12],
    ['crossroad', 8, 12],
    ['harborview', -94, -46],
    ['harborview', -106, -34],
    ['ironridge', 110, -92],
    ['foundry', -126, 74],
    ['cratehaven', 112, 46],
    ['amberfield', 22, 114],
    ['elmwood', -52, -142],
    ['saltwind', -16, 198],
    ['helios', 14, -172],
  ];
  lampCoords.forEach(([locId, lx, lz], idx) => {
    decorProps.push({
      id: `lamp_${idx}`,
      locationId: locId,
      kind: 'street_lamp',
      x: lx,
      y: getGroundHeightAt(lx, lz),
      z: lz,
      width: 0.3,
      height: 5.2,
      depth: 0.3,
      rotY: 0,
    });
  });

  // Saltwind Village Timber Pier (walkable dock stretching into the bay)
  const pierY = getGroundHeightAt(-16, 222);
  obstacles.push({
    id: 'saltwind_pier_deck',
    kind: 'building_floor',
    x: -16,
    z: 234,
    absoluteY: Math.max(0.25, pierY),
    width: 5.4,
    height: 0.3,
    depth: 30,
    rotY: 0,
  });

  return {
    obstacles,
    doors,
    lootAnchors,
    footprints,
    landmarks,
    interiorWaypoints,
    decorProps,
  };
}
