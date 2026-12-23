import {
  BOT_DIFFICULTY_PROFILES,
  BOT_PATROL_WAYPOINTS,
  isPointClearOfObstacles,
  isSegmentClearOfObstacles,
} from '../shared/bots.ts';
import {
  ITEM_CATALOG,
  ITEM_PICKUP_RADIUS,
  isAmmoItem,
  isWeaponItem,
} from '../shared/items.ts';
import type {
  BotDifficulty,
  InventoryItemKind,
  NetPlayerState,
  PlayerInputPacket,
  Vec3,
  WorldItem,
} from '../shared/types.ts';
import { AMMO_CATALOG, WEAPON_CATALOG } from '../shared/weapons.ts';
import { PLAYER_PHYSICS } from '../shared/worldConfig.ts';
import type { ServerPhysicsWorld } from './physicsWorld.ts';

export interface BotEntityView {
  id: string;
  state: NetPlayerState;
  isBot: boolean;
}

export interface BotWorldCallbacks {
  getAllEntities: () => Iterable<BotEntityView>;
  getWorldItems: () => WorldItem[];
  pickupItem: (botId: string, itemId: string) => void;
  useItem: (botId: string, kind: InventoryItemKind) => void;
  switchWeapon: (botId: string, slot: 0 | 1) => void;
  reload: (botId: string) => void;
  fire: (botId: string, yaw: number, pitch: number, ads: boolean) => void;
}

export interface BotRuntimeState {
  id: string;
  behavior: 'patrol' | 'loot' | 'combat' | 'heal' | 'recover';
  waypoint: { x: number; z: number } | null;
  recentWaypointIndices: number[];
  targetEnemyId: string | null;
  reactionReadyAtSec: number;
  lastDamagedById: string | null;
  lastDamagedAtSec: number;
  lastHeardShotPos: { x: number; z: number } | null;
  lastHeardShotAtSec: number;
  lastKnownEnemyPos: Vec3 | null;
  burstActiveUntilSec: number;
  nextBurstAtSec: number;
  burstShotsFired: number;
  strafeSign: -1 | 1;
  strafeActive: boolean;
  nextStrafeFlipAtSec: number;
  lastCheckPos: { x: number; z: number };
  lastCheckAtSec: number;
  stuckCount: number;
  recoverUntilSec: number;
  recoverAngle: number;
  steerBiasSign: -1 | 1;
  steerLockUntilSec: number;
  lockedSteerAngle: number | null;
  nextThinkAtSec: number;
  desiredYaw: number;
  desiredPitch: number;
  moveTargetDir: { x: number; z: number } | null;
  desiredSprint: boolean;
  desiredAds: boolean;
  desiredJump: boolean;
  respawnAtSec: number | null;
  inputSeq: number;
}

const STEER_OFFSETS_RAD = [
  0,
  0.52,   // ~30 deg
  -0.52,
  1.05,   // ~60 deg
  -1.05,
  1.57,   // ~90 deg
  -1.57,
  2.18,   // ~125 deg
  -2.18,
];

function randRange(min: number, max: number): number {
  return min + Math.random() * (max - min);
}

function wrapAngleRad(a: number): number {
  let out = a;
  while (out > Math.PI) out -= Math.PI * 2;
  while (out < -Math.PI) out += Math.PI * 2;
  return out;
}

function moveAngleToward(current: number, target: number, maxDelta: number): number {
  const diff = wrapAngleRad(target - current);
  if (Math.abs(diff) <= maxDelta) return target;
  return current + Math.sign(diff) * maxDelta;
}

export function createBotRuntimeState(
  id: string,
  spawnPos: Vec3,
  initialYaw: number,
  nowSec: number,
  staggerSec: number
): BotRuntimeState {
  return {
    id,
    behavior: 'patrol',
    waypoint: null,
    recentWaypointIndices: [],
    targetEnemyId: null,
    reactionReadyAtSec: 0,
    lastDamagedById: null,
    lastDamagedAtSec: 0,
    lastHeardShotPos: null,
    lastHeardShotAtSec: 0,
    lastKnownEnemyPos: null,
    burstActiveUntilSec: 0,
    nextBurstAtSec: 0,
    burstShotsFired: 0,
    strafeSign: Math.random() < 0.5 ? -1 : 1,
    strafeActive: Math.random() < 0.5,
    nextStrafeFlipAtSec: nowSec + randRange(1.4, 2.6),
    lastCheckPos: { x: spawnPos.x, z: spawnPos.z },
    lastCheckAtSec: nowSec,
    stuckCount: 0,
    recoverUntilSec: 0,
    recoverAngle: initialYaw,
    steerBiasSign: Math.random() < 0.5 ? -1 : 1,
    steerLockUntilSec: 0,
    lockedSteerAngle: null,
    nextThinkAtSec: nowSec + staggerSec,
    desiredYaw: initialYaw,
    desiredPitch: 0,
    moveTargetDir: null,
    desiredSprint: false,
    desiredAds: false,
    desiredJump: false,
    respawnAtSec: null,
    inputSeq: 0,
  };
}

export function notifyBotDamaged(
  brain: BotRuntimeState,
  attackerId: string,
  attackerPos: Vec3,
  nowSec: number,
  difficulty: BotDifficulty
): void {
  if (!attackerId || attackerId === brain.id) return;
  const profile = BOT_DIFFICULTY_PROFILES[difficulty];
  brain.lastDamagedById = attackerId;
  brain.lastDamagedAtSec = nowSec;
  brain.lastHeardShotPos = { x: attackerPos.x, z: attackerPos.z };
  brain.lastHeardShotAtSec = nowSec;
  // Reaction delay stays realistic even when hit (no instant 180-degree laser snap!)
  if (brain.targetEnemyId !== attackerId) {
    brain.targetEnemyId = attackerId;
    brain.burstShotsFired = 0;
    brain.reactionReadyAtSec =
      nowSec + randRange(profile.reactionMinSec * 0.78, profile.reactionMaxSec * 0.98);
  }
  brain.nextThinkAtSec = Math.min(brain.nextThinkAtSec, nowSec + 0.14);
}

/**
 * Allows bots within hearing range to organically investigate nearby gunfights
 * (human OR bot shots), promoting lively map-wide rotation and bot-vs-bot combat.
 */
export function notifyBotHeardShot(
  brain: BotRuntimeState,
  shooterId: string,
  shotPos: Vec3,
  botPos: Vec3,
  nowSec: number,
  difficulty: BotDifficulty
): void {
  if (!shooterId || shooterId === brain.id) return;
  if (brain.behavior === 'combat') return;
  const profile = BOT_DIFFICULTY_PROFILES[difficulty];
  const dist = Math.hypot(shotPos.x - botPos.x, shotPos.z - botPos.z);
  if (dist > profile.hearingRange || dist < 2) return;
  if (!brain.lastHeardShotAtSec || nowSec - brain.lastHeardShotAtSec > 2.2) {
    brain.lastHeardShotPos = { x: shotPos.x, z: shotPos.z };
    brain.lastHeardShotAtSec = nowSec;
  }
}

function getWeaponPreferredRange(state: NetPlayerState): { ideal: number; maxEngage: number } {
  const active = state.weapons[state.activeWeaponSlot];
  if (!active) return { ideal: 10, maxEngage: 0 };
  const cat = WEAPON_CATALOG[active.weaponId].category;
  switch (cat) {
    case 'shotgun':
      return { ideal: 7.5, maxEngage: 22 };
    case 'smg':
      return { ideal: 14, maxEngage: 34 };
    case 'sniper':
      return { ideal: 26, maxEngage: 56 };
    default:
      return { ideal: 18, maxEngage: 46 };
  }
}

function getTotalAmmoForSlot(state: NetPlayerState, slot: 0 | 1): number {
  const w = state.weapons[slot];
  if (!w) return 0;
  const spec = WEAPON_CATALOG[w.weaponId];
  const reserve = state.inventory.find((i) => i.kind === spec.ammoKind)?.quantity ?? 0;
  return w.ammoInMag + reserve;
}

function hasAnyUsableWeapon(state: NetPlayerState): boolean {
  return (
    (state.weapons[0] !== null && getTotalAmmoForSlot(state, 0) > 0) ||
    (state.weapons[1] !== null && getTotalAmmoForSlot(state, 1) > 0)
  );
}

function findHealItem(state: NetPlayerState): InventoryItemKind | null {
  const firstAid = state.inventory.find((i) => i.kind === 'first_aid' && i.quantity > 0);
  if (firstAid) return 'first_aid';
  const bandage = state.inventory.find((i) => i.kind === 'bandage' && i.quantity > 0);
  if (bandage) return 'bandage';
  const ration = state.inventory.find((i) => i.kind === 'field_ration' && i.quantity > 0);
  if (ration) return 'field_ration';
  const boost = state.inventory.find((i) => i.kind === 'energy_drink' && i.quantity > 0);
  if (boost) return 'energy_drink';
  return null;
}

/**
 * Selects a meaningful, obstacle-clear patrol waypoint favoring active travel between
 * nearby/mid-range island zones instead of tiny local jitter or trapped spots.
 */
function pickNextPatrolWaypoint(brain: BotRuntimeState, pos: Vec3): { x: number; z: number } {
  const candidates: Array<{ idx: number; wp: { x: number; z: number }; score: number }> = [];

  for (let i = 0; i < BOT_PATROL_WAYPOINTS.length; i++) {
    const wp = BOT_PATROL_WAYPOINTS[i];
    if (brain.recentWaypointIndices.includes(i)) continue;
    if (!isPointClearOfObstacles(wp.x, wp.z, 0.9)) continue;
    const dist = Math.hypot(wp.x - pos.x, wp.z - pos.z);
    if (dist < 14 || dist > 165) continue;
    // Slight preference for mid-range POIs (25-95m) so bots actually roam & encounter others
    const idealDistScore = 1 / (1 + Math.abs(dist - 55) * 0.025);
    candidates.push({ idx: i, wp, score: idealDistScore + Math.random() * 0.65 });
  }

  let chosenIdx = -1;
  if (candidates.length > 0) {
    candidates.sort((a, b) => b.score - a.score);
    const pickFrom = Math.min(4, candidates.length);
    chosenIdx = candidates[Math.floor(Math.random() * pickFrom)].idx;
  } else {
    chosenIdx = Math.floor(Math.random() * BOT_PATROL_WAYPOINTS.length);
  }

  brain.recentWaypointIndices.push(chosenIdx);
  if (brain.recentWaypointIndices.length > 4) {
    brain.recentWaypointIndices.shift();
  }
  return { ...BOT_PATROL_WAYPOINTS[chosenIdx] };
}

function findUsefulLoot(
  state: NetPlayerState,
  worldItems: WorldItem[],
  scanRadius: number
): WorldItem | null {
  const hasEmptyWeaponSlot = state.weapons[0] === null || state.weapons[1] === null;
  const armed = hasAnyUsableWeapon(state);
  const effectiveRadius = armed ? scanRadius : Math.max(scanRadius, 78);
  const needsHealth = state.health < state.maxHealth * 0.78;
  const healCount = state.inventory.reduce((acc, i) => {
    const m = ITEM_CATALOG[i.kind];
    return acc + (m && m.healAmount > 0 ? i.quantity : 0);
  }, 0);

  let bestItem: WorldItem | null = null;
  let bestScore = 0;

  for (const item of worldItems) {
    const dist = Math.hypot(item.position.x - state.position.x, item.position.z - state.position.z);
    if (dist > effectiveRadius) continue;
    if (Math.abs(item.position.y - state.position.y) > 4.2) continue;

    let priority = 0;
    if (isWeaponItem(item.kind)) {
      const alreadyHas =
        state.weapons[0]?.weaponId === item.kind || state.weapons[1]?.weaponId === item.kind;
      if (hasEmptyWeaponSlot && !alreadyHas) {
        priority = armed ? 7.5 : 24.0;
      }
    } else if (isAmmoItem(item.kind)) {
      const matches0 =
        state.weapons[0] && WEAPON_CATALOG[state.weapons[0].weaponId].ammoKind === item.kind;
      const matches1 =
        state.weapons[1] && WEAPON_CATALOG[state.weapons[1].weaponId].ammoKind === item.kind;
      if (matches0 || matches1) {
        const curQty = state.inventory.find((i) => i.kind === item.kind)?.quantity ?? 0;
        const maxRes = AMMO_CATALOG[item.kind].maxReserve;
        if (curQty < maxRes * 0.65) {
          priority = curQty < maxRes * 0.25 ? 11.0 : 5.0;
        }
      }
    } else {
      const meta = ITEM_CATALOG[item.kind];
      if (meta && meta.healAmount > 0 && (needsHealth || healCount < 2)) {
        priority = needsHealth ? 9.5 : 4.5;
      }
    }

    if (priority <= 0) continue;
    const score = priority / (1 + dist * 0.065);
    if (score > bestScore) {
      bestScore = score;
      bestItem = item;
    }
  }

  return bestItem;
}

function isEnemy(self: NetPlayerState, other: NetPlayerState): boolean {
  if (self.id === other.id) return false;
  if (other.health <= 0) return false;
  if ((other.flightPhase ?? 'ground') !== 'ground') return false;
  if (self.teamId && other.teamId && self.teamId === other.teamId) {
    return false;
  }
  return true;
}

function isWithinVisionCone(
  self: NetPlayerState,
  target: NetPlayerState,
  fovDeg: number
): boolean {
  const dx = target.position.x - self.position.x;
  const dz = target.position.z - self.position.z;
  const dist = Math.hypot(dx, dz);
  if (dist < 5.2) return true; // close footsteps / peripheral awareness
  const fwdX = -Math.sin(self.yaw);
  const fwdZ = -Math.cos(self.yaw);
  const dot = (dx * fwdX + dz * fwdZ) / dist;
  const minDot = Math.cos(((fovDeg * 0.5) * Math.PI) / 180);
  return dot >= minDot;
}

function hasLineOfSight(
  physics: ServerPhysicsWorld,
  self: NetPlayerState,
  target: NetPlayerState
): boolean {
  const origin: Vec3 = {
    x: self.position.x,
    y: self.position.y + PLAYER_PHYSICS.eyeOffsetStand,
    z: self.position.z,
  };
  const aimPos: Vec3 = {
    x: target.position.x,
    y: target.position.y + (target.crouching ? 0.85 : 1.18),
    z: target.position.z,
  };
  const dx = aimPos.x - origin.x;
  const dy = aimPos.y - origin.y;
  const dz = aimPos.z - origin.z;
  const dist = Math.hypot(dx, dy, dz);
  if (dist < 0.2) return true;

  const hit = physics.castBulletRay(
    self.id,
    origin,
    { x: dx / dist, y: dy / dist, z: dz / dist },
    dist + 0.4
  );
  if (!hit) return true;
  return hit.entityId === target.id;
}

/**
 * Samples 12 radial escape directions and returns the angle with the longest obstacle-clear run.
 * Used for smooth, non-oscillating wall/corner recovery.
 */
function findBestEscapeAngle(pos: Vec3, fallbackSign: -1 | 1, currentYaw: number): number {
  let bestAngle = wrapAngleRad(currentYaw + fallbackSign * Math.PI * 0.72);
  let bestClear = -1;

  for (let i = 0; i < 12; i++) {
    const ang = (i / 12) * Math.PI * 2;
    let clearDist = 0;
    for (let d = 1.0; d <= 5.0; d += 1.0) {
      if (isSegmentClearOfObstacles(pos.x, pos.z, pos.x + Math.sin(ang) * d, pos.z + Math.cos(ang) * d, 0.52, 0.5)) {
        clearDist = d;
      } else {
        break;
      }
    }
    const score = clearDist + Math.random() * 0.25;
    if (score > bestClear) {
      bestClear = score;
      bestAngle = ang;
    }
  }
  return bestAngle;
}

/**
 * Computes a smooth, hysteresis-stabilized obstacle avoidance vector around static structures.
 * Commits to a detour direction for 0.65-1.0s so bots glide around walls instead of shaking.
 */
function computeSteeredDirection(
  brain: BotRuntimeState,
  pos: Vec3,
  goalX: number,
  goalZ: number,
  nowSec: number
): { x: number; z: number; blockedAll: boolean } {
  const dx = goalX - pos.x;
  const dz = goalZ - pos.z;
  const dist = Math.hypot(dx, dz);
  if (dist < 0.15) return { x: 0, z: 0, blockedAll: false };

  const baseAngle = Math.atan2(dx, dz);
  const probeDist = Math.min(4.4, Math.max(2.0, dist));

  // If straight line is completely clear, clear any detour lock and glide directly
  if (
    isSegmentClearOfObstacles(
      pos.x,
      pos.z,
      pos.x + Math.sin(baseAngle) * probeDist,
      pos.z + Math.cos(baseAngle) * probeDist,
      0.56,
      0.6
    )
  ) {
    brain.lockedSteerAngle = null;
    brain.steerLockUntilSec = 0;
    return { x: dx / dist, z: dz / dist, blockedAll: false };
  }

  // Keep current committed detour angle while valid to eliminate left/right oscillation
  if (brain.lockedSteerAngle !== null && nowSec < brain.steerLockUntilSec) {
    const lx = pos.x + Math.sin(brain.lockedSteerAngle) * probeDist;
    const lz = pos.z + Math.cos(brain.lockedSteerAngle) * probeDist;
    if (isSegmentClearOfObstacles(pos.x, pos.z, lx, lz, 0.5, 0.6)) {
      return {
        x: Math.sin(brain.lockedSteerAngle),
        z: Math.cos(brain.lockedSteerAngle),
        blockedAll: false,
      };
    }
  }

  // Evaluate angled whiskers preferring the bot's committed bias sign on ties
  const orderedOffsets = STEER_OFFSETS_RAD.slice(1).sort((a, b) => {
    const absDiff = Math.abs(a) - Math.abs(b);
    if (Math.abs(absDiff) > 0.05) return absDiff;
    return Math.sign(a) === brain.steerBiasSign ? -1 : 1;
  });

  for (const offset of orderedOffsets) {
    const candAngle = wrapAngleRad(baseAngle + offset);
    const cx = pos.x + Math.sin(candAngle) * probeDist;
    const cz = pos.z + Math.cos(candAngle) * probeDist;
    if (isSegmentClearOfObstacles(pos.x, pos.z, cx, cz, 0.52, 0.6)) {
      brain.steerBiasSign = offset >= 0 ? 1 : -1;
      brain.lockedSteerAngle = candAngle;
      brain.steerLockUntilSec = nowSec + 0.72;
      return { x: Math.sin(candAngle), z: Math.cos(candAngle), blockedAll: false };
    }
  }

  brain.lockedSteerAngle = null;
  return { x: 0, z: 0, blockedAll: true };
}

/**
 * Steps a single AI bot's brain, returning the synthetic PlayerInputPacket
 * that feeds straight into the exact same ServerPhysicsWorld controller as human players.
 */
export function updateBotBrain(
  brain: BotRuntimeState,
  state: NetPlayerState,
  difficulty: BotDifficulty,
  physics: ServerPhysicsWorld,
  callbacks: BotWorldCallbacks,
  nowSec: number,
  tickDt: number
): PlayerInputPacket {
  const profile = BOT_DIFFICULTY_PROFILES[difficulty];
  brain.desiredJump = false;

  if (state.health <= 0) {
    return {
      seq: ++brain.inputSeq,
      dt: tickDt,
      moveX: 0,
      moveZ: 0,
      yaw: state.yaw,
      pitch: 0,
      sprint: false,
      walk: false,
      jump: false,
      crouch: false,
      ads: false,
      perspective: 'tpp',
    };
  }

  // Stuck detection & smooth escape recovery (runs every ~1.1s)
  if (nowSec - brain.lastCheckAtSec >= 1.1) {
    const moved = Math.hypot(
      state.position.x - brain.lastCheckPos.x,
      state.position.z - brain.lastCheckPos.z
    );
    const tryingToMove =
      brain.moveTargetDir !== null &&
      brain.behavior !== 'combat' &&
      brain.behavior !== 'heal';
    if (tryingToMove && moved < 0.75) {
      brain.stuckCount++;
      brain.behavior = 'recover';
      brain.recoverUntilSec = nowSec + (brain.stuckCount > 1 ? 1.25 : 0.9);
      brain.recoverAngle = findBestEscapeAngle(state.position, brain.steerBiasSign, state.yaw);
      brain.steerBiasSign = (brain.steerBiasSign * -1) as -1 | 1;
      brain.lockedSteerAngle = null;
      brain.steerLockUntilSec = 0;
      brain.desiredJump = true;
      if (brain.stuckCount >= 2) {
        brain.waypoint = pickNextPatrolWaypoint(brain, state.position);
        brain.stuckCount = 0;
      }
    } else if (moved >= 1.2) {
      brain.stuckCount = 0;
    }
    brain.lastCheckPos = { x: state.position.x, z: state.position.z };
    brain.lastCheckAtSec = nowSec;
  }

  // Staggered strategic decision update (keeps server CPU lean & eliminates twitching)
  if (nowSec >= brain.nextThinkAtSec) {
    brain.nextThinkAtSec = nowSec + profile.decisionIntervalSec;

    // 1. Switch to non-empty weapon if active weapon is dry
    const activeWep = state.weapons[state.activeWeaponSlot];
    const activeTotalAmmo = getTotalAmmoForSlot(state, state.activeWeaponSlot);
    if (!activeWep || activeTotalAmmo === 0) {
      const otherSlot: 0 | 1 = state.activeWeaponSlot === 0 ? 1 : 0;
      if (state.weapons[otherSlot] && getTotalAmmoForSlot(state, otherSlot) > 0) {
        callbacks.switchWeapon(state.id, otherSlot);
      }
    }

    // 2. Reload when mag is empty (or low outside combat)
    if (activeWep && !state.isReloading) {
      const spec = WEAPON_CATALOG[activeWep.weaponId];
      const reserve = state.inventory.find((i) => i.kind === spec.ammoKind)?.quantity ?? 0;
      if (
        reserve > 0 &&
        (activeWep.ammoInMag === 0 ||
          (brain.behavior !== 'combat' && activeWep.ammoInMag < spec.magSize * 0.45))
      ) {
        callbacks.reload(state.id);
      }
    }

    // 3. Scan for visible enemies (bots AND humans treated strictly symmetrically!)
    let closestEnemy: NetPlayerState | null = null;
    let closestScore = Infinity;

    for (const entity of callbacks.getAllEntities()) {
      if (!isEnemy(state, entity.state)) continue;
      const dist = Math.hypot(
        entity.state.position.x - state.position.x,
        entity.state.position.z - state.position.z
      );
      const recentlyHitBy =
        brain.lastDamagedById === entity.id && nowSec - brain.lastDamagedAtSec < 4.5;
      const detectRange = recentlyHitBy ? profile.visionRange + 10 : profile.visionRange;
      if (dist > detectRange) continue;

      // Enforce realistic forward vision cone unless the bot was recently hit by this attacker
      if (!recentlyHitBy && !isWithinVisionCone(state, entity.state, profile.visionFovDeg)) {
        continue;
      }

      if (!hasLineOfSight(physics, state, entity.state)) continue;

      const effectiveScore = recentlyHitBy ? dist * 0.85 : dist;
      if (effectiveScore < closestScore) {
        closestScore = effectiveScore;
        closestEnemy = entity.state;
      }
    }

    const activeRange = getWeaponPreferredRange(state);
    const hasUsableWeapon =
      state.weapons[state.activeWeaponSlot] !== null &&
      getTotalAmmoForSlot(state, state.activeWeaponSlot) > 0;
    const healKind = findHealItem(state);

    // 4. Recovery override — face & run straight along best escape vector (no wall-strafing!)
    if (nowSec < brain.recoverUntilSec) {
      brain.behavior = 'recover';
      brain.desiredAds = false;
      brain.desiredSprint = true;
      const escX = Math.sin(brain.recoverAngle);
      const escZ = Math.cos(brain.recoverAngle);
      brain.moveTargetDir = { x: escX, z: escZ };
      brain.desiredYaw = Math.atan2(-escX, -escZ);
      brain.desiredPitch = 0;
    } else if (
      state.health <= profile.healThresholdHp &&
      healKind &&
      (!closestEnemy || closestScore > 12)
    ) {
      // 5. Heal when hurt and safe
      brain.behavior = 'heal';
      brain.desiredAds = false;
      brain.desiredSprint = false;
      brain.moveTargetDir = closestEnemy
        ? {
            x: (state.position.x - closestEnemy.position.x) / Math.max(1, closestScore),
            z: (state.position.z - closestEnemy.position.z) / Math.max(1, closestScore),
          }
        : null;
      callbacks.useItem(state.id, healKind);
    } else if (closestEnemy && hasUsableWeapon) {
      // 6. Fair Combat state
      if (brain.targetEnemyId !== closestEnemy.id) {
        brain.targetEnemyId = closestEnemy.id;
        brain.burstShotsFired = 0;
        brain.reactionReadyAtSec =
          nowSec + randRange(profile.reactionMinSec, profile.reactionMaxSec);
        brain.burstActiveUntilSec = 0;
        brain.nextBurstAtSec = brain.reactionReadyAtSec;
      }
      brain.behavior = 'combat';
      brain.lastKnownEnemyPos = { ...closestEnemy.position };

      const dx = closestEnemy.position.x - state.position.x;
      const dz = closestEnemy.position.z - state.position.z;
      const dy =
        closestEnemy.position.y +
        (closestEnemy.crouching ? 0.85 : 1.15) -
        (state.position.y + PLAYER_PHYSICS.eyeOffsetStand);
      const horiz = Math.max(0.1, Math.hypot(dx, dz));

      brain.desiredYaw = Math.atan2(-dx, -dz);
      brain.desiredPitch = Math.max(-0.9, Math.min(0.9, Math.atan2(dy, horiz)));
      brain.desiredAds = horiz > 11;

      // Decide strafe direction & active flag only once per 1.4-2.6s (stops micro-shaking!)
      if (nowSec >= brain.nextStrafeFlipAtSec) {
        brain.strafeSign = (brain.strafeSign * -1) as -1 | 1;
        brain.strafeActive = Math.random() < profile.strafeChance;
        brain.nextStrafeFlipAtSec = nowSec + randRange(1.4, 2.6);
      }

      let radial = 0;
      if (horiz > activeRange.ideal * 1.25) radial = 0.85;
      else if (horiz < activeRange.ideal * 0.55) radial = -0.65;

      const toX = dx / horiz;
      const toZ = dz / horiz;
      const rightX = -toZ;
      const rightZ = toX;

      if (radial === 0 && !brain.strafeActive) {
        brain.moveTargetDir = null;
      } else {
        const goalX =
          state.position.x + toX * radial * 3.2 + rightX * (brain.strafeActive ? brain.strafeSign * 2.8 : 0);
        const goalZ =
          state.position.z + toZ * radial * 3.2 + rightZ * (brain.strafeActive ? brain.strafeSign * 2.8 : 0);
        const steered = computeSteeredDirection(brain, state.position, goalX, goalZ, nowSec);
        brain.moveTargetDir = steered.blockedAll ? null : { x: steered.x, z: steered.z };
      }
      brain.desiredSprint = horiz > activeRange.maxEngage * 0.9;
    } else {
      // No visible target right now
      brain.targetEnemyId = null;
      brain.desiredAds = false;
      brain.desiredPitch = 0;

      // 7. Loot useful items (prioritizes finding a weapon immediately if unarmed!)
      const loot = findUsefulLoot(state, callbacks.getWorldItems(), profile.lootScanRadius);
      if (loot) {
        brain.behavior = 'loot';
        const distLoot = Math.hypot(
          loot.position.x - state.position.x,
          loot.position.z - state.position.z
        );
        if (distLoot <= ITEM_PICKUP_RADIUS + 0.25) {
          callbacks.pickupItem(state.id, loot.id);
          brain.moveTargetDir = null;
          brain.desiredSprint = false;
        } else {
          const steered = computeSteeredDirection(
            brain,
            state.position,
            loot.position.x,
            loot.position.z,
            nowSec
          );
          if (steered.blockedAll) {
            brain.behavior = 'recover';
            brain.recoverUntilSec = nowSec + 0.85;
            brain.recoverAngle = findBestEscapeAngle(state.position, brain.steerBiasSign, state.yaw);
            brain.desiredYaw = Math.atan2(-Math.sin(brain.recoverAngle), -Math.cos(brain.recoverAngle));
            brain.desiredJump = true;
          } else {
            brain.moveTargetDir = { x: steered.x, z: steered.z };
            brain.desiredYaw = Math.atan2(-steered.x, -steered.z);
            brain.desiredSprint = distLoot > 4.5;
          }
        }
      } else {
        // 8. Explore / Roam toward heard gunfire OR meaningful POI patrol waypoints
        brain.behavior = 'patrol';
        if (
          hasUsableWeapon &&
          brain.lastHeardShotPos &&
          nowSec - brain.lastHeardShotAtSec < 7.0
        ) {
          const dHeard = Math.hypot(
            brain.lastHeardShotPos.x - state.position.x,
            brain.lastHeardShotPos.z - state.position.z
          );
          if (dHeard > 6.5) {
            brain.waypoint = { ...brain.lastHeardShotPos };
          } else {
            brain.lastHeardShotPos = null;
          }
        }

        if (
          !brain.waypoint ||
          Math.hypot(brain.waypoint.x - state.position.x, brain.waypoint.z - state.position.z) < 3.2
        ) {
          brain.waypoint = pickNextPatrolWaypoint(brain, state.position);
        }
        const steered = computeSteeredDirection(
          brain,
          state.position,
          brain.waypoint.x,
          brain.waypoint.z,
          nowSec
        );
        if (steered.blockedAll) {
          brain.behavior = 'recover';
          brain.recoverUntilSec = nowSec + 0.95;
          brain.recoverAngle = findBestEscapeAngle(state.position, brain.steerBiasSign, state.yaw);
          brain.desiredYaw = Math.atan2(-Math.sin(brain.recoverAngle), -Math.cos(brain.recoverAngle));
          brain.waypoint = pickNextPatrolWaypoint(brain, state.position);
          brain.desiredJump = true;
          brain.moveTargetDir = { x: Math.sin(brain.recoverAngle), z: Math.cos(brain.recoverAngle) };
        } else {
          brain.moveTargetDir = { x: steered.x, z: steered.z };
          brain.desiredYaw = Math.atan2(-steered.x, -steered.z);
          brain.desiredSprint = true;
        }
      }
    }
  }

  // Smooth yaw/pitch turning toward desired orientation
  const turnStep = profile.turnSpeedRadPerSec * tickDt;
  const nextYaw = moveAngleToward(state.yaw, brain.desiredYaw, turnStep);
  const nextPitch = moveAngleToward(state.pitch, brain.desiredPitch, turnStep * 0.9);

  // Convert world movement vector into bot-local (moveX, moveZ) matching stepCharacterActor
  let moveX = 0;
  let moveZ = 0;
  if (brain.moveTargetDir) {
    const sinY = Math.sin(nextYaw);
    const cosY = Math.cos(nextYaw);
    const fwdX = -sinY;
    const fwdZ = -cosY;
    const rightX = cosY;
    const rightZ = -sinY;
    moveZ = brain.moveTargetDir.x * fwdX + brain.moveTargetDir.z * fwdZ;
    moveX = brain.moveTargetDir.x * rightX + brain.moveTargetDir.z * rightZ;
    const mag = Math.hypot(moveX, moveZ);
    if (mag > 1) {
      moveX /= mag;
      moveZ /= mag;
    }
  }

  // Balanced combat burst firing (reaction delay, first-shot miss bias, burst pacing)
  if (brain.behavior === 'combat' && brain.targetEnemyId && nowSec >= brain.reactionReadyAtSec) {
    const activeWep = state.weapons[state.activeWeaponSlot];
    if (activeWep && activeWep.ammoInMag > 0 && !state.isReloading) {
      const yawErr = Math.abs(wrapAngleRad(brain.desiredYaw - nextYaw));
      if (yawErr < 0.22) {
        if (nowSec >= brain.nextBurstAtSec && nowSec > brain.burstActiveUntilSec) {
          brain.burstActiveUntilSec = nowSec + randRange(profile.burstMinSec, profile.burstMaxSec);
          brain.nextBurstAtSec =
            brain.burstActiveUntilSec +
            randRange(profile.burstCooldownMinSec, profile.burstCooldownMaxSec);
          brain.burstShotsFired = 0;
        }
        if (nowSec <= brain.burstActiveUntilSec) {
          const isOpeningShot = brain.burstShotsFired === 0;
          const errDeg = isOpeningShot ? profile.firstShotMissDeg : profile.aimErrorDeg;
          const errRad = (errDeg * Math.PI) / 180;
          const shotYaw = nextYaw + (Math.random() - 0.5) * 2 * errRad;
          const shotPitch = nextPitch + (Math.random() - 0.5) * 1.5 * errRad;
          callbacks.fire(state.id, shotYaw, shotPitch, brain.desiredAds);
          brain.burstShotsFired++;
        }
      }
    }
  }

  return {
    seq: ++brain.inputSeq,
    dt: tickDt,
    moveX,
    moveZ,
    yaw: nextYaw,
    pitch: nextPitch,
    sprint: brain.desiredSprint && moveZ > 0.25 && !brain.desiredAds,
    walk: false,
    jump: brain.desiredJump,
    crouch: false,
    ads: brain.desiredAds,
    perspective: 'tpp',
  };
}
