import type { AircraftState, FlightPhase, FlightRoute, PlayerInputPacket, Vec3 } from './types.ts';
import { TEST_ARENA_OBSTACLES, WORLD_CONFIG, getGroundHeightAt } from './worldConfig.ts';

export const FLIGHT_CONFIG = {
  cruiseAltitude: 112,
  aircraftSpeed: 22,
  autoEjectProgress: 0.92,
  canJumpStartProgress: 0.08,
  autoDeployAGL: 28,
  manualDeployMinAGL: 6,
  freefallTerminalY: -34,
  freefallDiveY: -46,
  freefallGlideSpeed: 22,
  freefallDiveForwardSpeed: 18,
  freefallStrafeSpeed: 15,
  parachuteCruiseForwardSpeed: 7.5,
  parachuteDiveForwardSpeed: 15.5,
  parachuteBrakeForwardSpeed: 2.2,
  parachuteStrafeSpeed: 9.5,
  parachuteCruiseDescentY: -5.6,
  parachuteDiveDescentY: -9.8,
  parachuteBrakeDescentY: -3.6,
  parachuteOpenDurationSec: 0.85,
  landingAnimDurationSec: 0.55,
  rampLocalOffset: { x: 0, y: -1.1, z: 7.8 },
  interiorLocalPos: { x: 0, y: -0.95, z: 2.2 },
} as const;

/**
 * Four predefined tactical transport routes traversing Suncrest Island (640x640m).
 */
export const FLIGHT_ROUTES: FlightRoute[] = [
  {
    id: 'sw_ne',
    name: 'Coastal Run (SW → NE)',
    startX: -245,
    startZ: 215,
    endX: 245,
    endZ: -205,
    altitude: FLIGHT_CONFIG.cruiseAltitude,
    speed: FLIGHT_CONFIG.aircraftSpeed,
  },
  {
    id: 'nw_se',
    name: 'Ridge Line (NW → SE)',
    startX: -240,
    startZ: -200,
    endX: 245,
    endZ: 185,
    altitude: FLIGHT_CONFIG.cruiseAltitude,
    speed: FLIGHT_CONFIG.aircraftSpeed,
  },
  {
    id: 's_n',
    name: 'Central Spine (S → N)',
    startX: -12,
    startZ: 260,
    endX: 16,
    endZ: -260,
    altitude: FLIGHT_CONFIG.cruiseAltitude,
    speed: FLIGHT_CONFIG.aircraftSpeed,
  },
  {
    id: 'w_e',
    name: 'Cross Highway (W → E)',
    startX: -265,
    startZ: 18,
    endX: 265,
    endZ: -26,
    altitude: FLIGHT_CONFIG.cruiseAltitude,
    speed: FLIGHT_CONFIG.aircraftSpeed,
  },
];

export function getRouteDurationSec(route: FlightRoute): number {
  const dist = Math.hypot(route.endX - route.startX, route.endZ - route.startZ);
  return Math.max(8, dist / Math.max(1, route.speed));
}

export function createInitialAircraftState(routeIndex = 0): AircraftState {
  const route = FLIGHT_ROUTES[((routeIndex % FLIGHT_ROUTES.length) + FLIGHT_ROUTES.length) % FLIGHT_ROUTES.length];
  return sampleAircraftState(route, 0, true);
}

/**
 * Deterministic aircraft world transform sampled identically by server and client.
 */
export function sampleAircraftState(
  route: FlightRoute,
  elapsedSec: number,
  active: boolean
): AircraftState {
  const duration = getRouteDurationSec(route);
  const progress = Math.max(0, Math.min(1, elapsedSec / duration));
  const dx = route.endX - route.startX;
  const dz = route.endZ - route.startZ;
  const yaw = Math.atan2(-dx, -dz); // matches local -Z forward convention
  const x = route.startX + dx * progress;
  const z = route.startZ + dz * progress;
  const y = route.altitude;
  const rampOpen = progress >= FLIGHT_CONFIG.canJumpStartProgress && progress <= 0.96;

  return {
    route,
    elapsedSec,
    progress,
    active,
    rampOpen,
    position: { x, y, z },
    yaw,
  };
}

export function getAircraftLocalToWorld(
  aircraft: AircraftState,
  localOffset: Vec3
): Vec3 {
  const c = Math.cos(aircraft.yaw);
  const s = Math.sin(aircraft.yaw);
  return {
    x: aircraft.position.x + localOffset.x * c + localOffset.z * s,
    y: aircraft.position.y + localOffset.y,
    z: aircraft.position.z - localOffset.x * s + localOffset.z * c,
  };
}

export function getAircraftExitWorldPos(aircraft: AircraftState): Vec3 {
  return getAircraftLocalToWorld(aircraft, FLIGHT_CONFIG.rampLocalOffset);
}

export function getAircraftInteriorWorldPos(aircraft: AircraftState): Vec3 {
  return getAircraftLocalToWorld(aircraft, FLIGHT_CONFIG.interiorLocalPos);
}

/**
 * Finds the highest solid horizontal landing surface (terrain, building roof, floor,
 * bridge deck, watchtower base, or bunker roof) underneath (x, z) at or below feetY + margin.
 * Prevents falling through buildings or terrain during freefall/parachute landing.
 */
export function getAirborneLandingSurfaceY(x: number, z: number, feetY: number): number {
  let highest = Math.max(getGroundHeightAt(x, z), WORLD_CONFIG.waterLevel + 0.05);

  for (const obs of TEST_ARENA_OBSTACLES) {
    if (
      obs.kind !== 'building_roof' &&
      obs.kind !== 'building_floor' &&
      obs.kind !== 'bridge_deck' &&
      obs.kind !== 'watchtower_base' &&
      obs.kind !== 'concrete_bunker' &&
      obs.kind !== 'container_olive' &&
      obs.kind !== 'container_rust' &&
      obs.kind !== 'container_slate'
    ) {
      continue;
    }

    const dx = x - obs.x;
    const dz = z - obs.z;
    const cos = Math.cos(-obs.rotY);
    const sin = Math.sin(-obs.rotY);
    const lx = dx * cos - dz * sin;
    const lz = dx * sin + dz * cos;
    if (Math.abs(lx) > obs.width * 0.5 + 0.35 || Math.abs(lz) > obs.depth * 0.5 + 0.35) {
      continue;
    }

    const baseGround =
      obs.absoluteY !== undefined
        ? obs.absoluteY
        : getGroundHeightAt(obs.x, obs.z) + (obs.yOffset ?? 0);
    const topY = baseGround + obs.height;
    if (topY <= feetY + 1.4 && topY > highest) {
      highest = topY;
    }
  }

  return highest;
}

export interface AirborneStepResult {
  phase: FlightPhase;
  position: Vec3;
  velocity: Vec3;
  parachuteOpen: number;
  altitudeAGL: number;
  landed: boolean;
  autoDeployed: boolean;
}

/**
 * Deterministic freefall and ram-air parachute physics step shared identically between
 * server authority and client prediction so airborne steering never jitters or rubberbands.
 */
export function stepAirbornePhysics(
  currentPhase: 'freefall' | 'parachute',
  currentPos: Vec3,
  currentVel: Vec3,
  currentParachuteOpen: number,
  input: Pick<PlayerInputPacket, 'moveX' | 'moveZ' | 'yaw'>,
  dt: number
): AirborneStepResult {
  const clampedDt = Math.min(Math.max(dt, 0.001), 0.05);
  let phase: FlightPhase = currentPhase;
  let parachuteOpen = currentParachuteOpen;
  let autoDeployed = false;

  const surfaceY = getAirborneLandingSurfaceY(currentPos.x, currentPos.z, currentPos.y);
  const preAGL = Math.max(0, currentPos.y - surfaceY);

  if (phase === 'freefall' && preAGL <= FLIGHT_CONFIG.autoDeployAGL) {
    phase = 'parachute';
    autoDeployed = true;
  }

  const ix = Math.max(-1, Math.min(1, input.moveX));
  const iz = Math.max(-1, Math.min(1, input.moveZ));
  const sinY = Math.sin(input.yaw);
  const cosY = Math.cos(input.yaw);

  let targetVx = 0;
  let targetVz = 0;
  let targetVy = 0;

  if (phase === 'freefall') {
    const fwdSpeed =
      iz > 0.1
        ? iz * FLIGHT_CONFIG.freefallDiveForwardSpeed
        : iz < -0.1
          ? iz * FLIGHT_CONFIG.freefallGlideSpeed * 0.55
          : 0;
    const strafeSpeed = ix * FLIGHT_CONFIG.freefallStrafeSpeed;
    targetVx = strafeSpeed * cosY - fwdSpeed * sinY;
    targetVz = -strafeSpeed * sinY - fwdSpeed * cosY;
    targetVy =
      iz > 0.35
        ? FLIGHT_CONFIG.freefallDiveY
        : FLIGHT_CONFIG.freefallTerminalY;
    parachuteOpen = 0;
  } else {
    // Parachute opening animation progress (0 -> 1 over ~0.85s)
    parachuteOpen = Math.min(1, parachuteOpen + clampedDt / FLIGHT_CONFIG.parachuteOpenDurationSec);
    const openScale = 0.25 + 0.75 * parachuteOpen;

    // Ram-air canopy always drifts gently forward when neutral; W dives forward, S flares/brakes
    const fwdSpeed =
      iz > 0.15
        ? FLIGHT_CONFIG.parachuteCruiseForwardSpeed +
          iz * (FLIGHT_CONFIG.parachuteDiveForwardSpeed - FLIGHT_CONFIG.parachuteCruiseForwardSpeed)
        : iz < -0.15
          ? FLIGHT_CONFIG.parachuteCruiseForwardSpeed +
            iz * (FLIGHT_CONFIG.parachuteCruiseForwardSpeed - FLIGHT_CONFIG.parachuteBrakeForwardSpeed)
          : FLIGHT_CONFIG.parachuteCruiseForwardSpeed;

    const strafeSpeed = ix * FLIGHT_CONFIG.parachuteStrafeSpeed;
    targetVx = (strafeSpeed * cosY - fwdSpeed * sinY) * openScale;
    targetVz = (-strafeSpeed * sinY - fwdSpeed * cosY) * openScale;

    const desiredSink =
      iz > 0.25
        ? FLIGHT_CONFIG.parachuteDiveDescentY
        : iz < -0.25
          ? FLIGHT_CONFIG.parachuteBrakeDescentY
          : FLIGHT_CONFIG.parachuteCruiseDescentY;

    // Smooth deceleration from freefall velocity to steady canopy descent
    targetVy = desiredSink + (1 - parachuteOpen) * -14;
  }

  const horizRate = phase === 'freefall' ? 4.2 : 5.2;
  const vertRate = phase === 'freefall' ? 3.5 : 6.0;
  const hb = 1 - Math.exp(-horizRate * clampedDt);
  const vb = 1 - Math.exp(-vertRate * clampedDt);

  const vx = currentVel.x + (targetVx - currentVel.x) * hb;
  const vy = currentVel.y + (targetVy - currentVel.y) * vb;
  const vz = currentVel.z + (targetVz - currentVel.z) * hb;

  let nx = currentPos.x + vx * clampedDt;
  let ny = currentPos.y + vy * clampedDt;
  let nz = currentPos.z + vz * clampedDt;

  // Keep airborne players over the playable island zone (prevent ocean drift)
  const maxR = WORLD_CONFIG.playableRadius - 6;
  const rDist = Math.hypot(nx, nz);
  if (rDist > maxR) {
    const sc = maxR / rDist;
    nx *= sc;
    nz *= sc;
  }

  const nextSurfaceY = getAirborneLandingSurfaceY(nx, nz, ny);
  let landed = false;
  if (ny <= nextSurfaceY) {
    ny = nextSurfaceY;
    landed = true;
    phase = 'landing';
  }

  return {
    phase,
    position: { x: nx, y: ny, z: nz },
    velocity: landed ? { x: 0, y: 0, z: 0 } : { x: vx, y: vy, z: vz },
    parachuteOpen: landed ? 0 : parachuteOpen,
    altitudeAGL: Math.max(0, ny - nextSurfaceY),
    landed,
    autoDeployed,
  };
}
