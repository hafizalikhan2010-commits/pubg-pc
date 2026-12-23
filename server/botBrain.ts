import {
  BOT_DIFFICULTY_PROFILES,
  BOT_PATROL_WAYPOINTS,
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
  lastKnownEnemyPos: Vec3 | null;
  burstActiveUntilSec: number;
  nextBurstAtSec: number;
  strafeSign: -1 | 1;
  nextStrafeFlipAtSec: number;
  lastCheckPos: { x: number; z: number };
  lastCheckAtSec: number;
  recoverUntilSec: number;
  recoverDirSign: -1 | 1;
  steerBiasSign: -1 | 1;
  nextThinkAtSec: number;
  desiredYaw: number;
  desiredPitch: number;
  moveTargetDir: { x: number; z: number } | null;
  desiredSprint: boolean;
  desiredAds: boolean;
  desiredJump: boolean;
  wantsFire: boolean;
  respawnAtSec: number | null;
  inputSeq: number;
}

const STEER_OFFSETS_RAD = [
  0,
  0.56,   // ~32 deg
  -0.56,
  1.12,   // ~64 deg
  -1.12,
  1.72,   // ~98 deg
  -1.72,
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
    lastKnownEnemyPos: null,
    burstActiveUntilSec: 0,
    nextBurstAtSec: 0,
    strafeSign: Math.random() < 0.5 ? -1 : 1,
    nextStrafeFlipAtSec: nowSec + randRange(1.2, 2.5),
    lastCheckPos: { x: spawnPos.x, z: spawnPos.z },
    lastCheckAtSec: nowSec,
    recoverUntilSec: 0,
    recoverDirSign: Math.random() < 0.5 ? -1 : 1,
    steerBiasSign: Math.random() < 0.5 ? -1 : 1,
    nextThinkAtSec: nowSec + staggerSec,
    desiredYaw: initialYaw,
    desiredPitch: 0,
    moveTargetDir: null,
    desiredSprint: false,
    desiredAds: false,
    desiredJump: false,
    wantsFire: false,
    respawnAtSec: null,
    inputSeq: 0,
  };
}

export function notifyBotDamaged(
  brain: BotRuntimeState,
  attackerId: string,
  nowSec: number,
  difficulty: BotDifficulty
): void {
  if (!attackerId || attackerId === brain.id) return;
  const profile = BOT_DIFFICULTY_PROFILES[difficulty];
  brain.lastDamagedById = attackerId;
  brain.lastDamagedAtSec = nowSec;
  if (brain.targetEnemyId !== attackerId) {
    brain.targetEnemyId = attackerId;
    brain.reactionReadyAtSec = nowSec + randRange(profile.reactionMinSec * 0.65, profile.reactionMaxSec * 0.85);
  }
  // Immediately re-evaluate on next tick without unfair zero-latency snap
  brain.nextThinkAtSec = Math.min(brain.nextThinkAtSec, nowSec + 0.08);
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

function pickNextPatrolWaypoint(brain: BotRuntimeState, pos: Vec3): { x: number; z: number } {
  let bestIdx = Math.floor(Math.random() * BOT_PATROL_WAYPOINTS.length);
  for (let attempt = 0; attempt < 8; attempt++) {
    const idx = Math.floor(Math.random() * BOT_PATROL_WAYPOINTS.length);
    const wp = BOT_PATROL_WAYPOINTS[idx];
    const dist = Math.hypot(wp.x - pos.x, wp.z - pos.z);
    if (dist >= 8 && !brain.recentWaypointIndices.includes(idx)) {
      bestIdx = idx;
      break;
    }
  }
  brain.recentWaypointIndices.push(bestIdx);
  if (brain.recentWaypointIndices.length > 3) {
    brain.recentWaypointIndices.shift();
  }
  return { ...BOT_PATROL_WAYPOINTS[bestIdx] };
}

function findUsefulLoot(
  state: NetPlayerState,
  worldItems: WorldItem[],
  scanRadius: number
): WorldItem | null {
  const hasEmptyWeaponSlot = state.weapons[0] === null || state.weapons[1] === null;
  const activeWeapon = state.weapons[state.activeWeaponSlot];
  const needsHealth = state.health < state.maxHealth * 0.78;
  const healCount = state.inventory.reduce((acc, i) => {
    const m = ITEM_CATALOG[i.kind];
    return acc + (m && m.healAmount > 0 ? i.quantity : 0);
  }, 0);

  let bestItem: WorldItem | null = null;
  let bestScore = 0;

  for (const item of worldItems) {
    const dist = Math.hypot(item.position.x - state.position.x, item.position.z - state.position.z);
    if (dist > scanRadius) continue;
    if (Math.abs(item.position.y - state.position.y) > 3.2) continue;

    let priority = 0;
    if (isWeaponItem(item.kind)) {
      const alreadyHas =
        state.weapons[0]?.weaponId === item.kind || state.weapons[1]?.weaponId === item.kind;
      if (hasEmptyWeaponSlot && !alreadyHas) {
        priority = activeWeapon ? 7.5 : 14;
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
          priority = curQty < maxRes * 0.25 ? 8.5 : 4.5;
        }
      }
    } else {
      const meta = ITEM_CATALOG[item.kind];
      if (meta && meta.healAmount > 0 && (needsHealth || healCount < 2)) {
        priority = needsHealth ? 9.5 : 5.0;
      }
    }

    if (priority <= 0) continue;
    const score = priority / (1 + dist * 0.08);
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
  if (self.teamId && other.teamId && self.teamId === other.teamId) {
    return false;
  }
  return true;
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
    y: target.position.y + (target.crouching ? 0.9 : 1.25),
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
    dist + 0.5
  );
  if (!hit) return true;
  return hit.entityId === target.id;
}

/**
 * Computes an obstacle-aware steering direction around static buildings, walls,
 * containers, and coastal boulders using lightweight analytical whiskers.
 */
function computeSteeredDirection(
  brain: BotRuntimeState,
  pos: Vec3,
  goalX: number,
  goalZ: number
): { x: number; z: number; blockedAll: boolean } {
  const dx = goalX - pos.x;
  const dz = goalZ - pos.z;
  const dist = Math.hypot(dx, dz);
  if (dist < 0.15) return { x: 0, z: 0, blockedAll: false };

  const baseAngle = Math.atan2(dx, dz);
  const probeDist = Math.min(4.0, Math.max(1.8, dist));

  // First try straight line
  if (
    isSegmentClearOfObstacles(
      pos.x,
      pos.z,
      pos.x + Math.sin(baseAngle) * probeDist,
      pos.z + Math.cos(baseAngle) * probeDist,
      0.58,
      0.6
    )
  ) {
    return { x: dx / dist, z: dz / dist, blockedAll: false };
  }

  // Test diagonal/lateral whiskers, preferring brain.steerBiasSign to avoid jitter
  const orderedOffsets = STEER_OFFSETS_RAD.slice(1).sort((a, b) => {
    const absDiff = Math.abs(a) - Math.abs(b);
    if (Math.abs(absDiff) > 0.05) return absDiff;
    return Math.sign(a) === brain.steerBiasSign ? -1 : 1;
  });

  for (const offset of orderedOffsets) {
    const candAngle = baseAngle + offset;
    const cx = pos.x + Math.sin(candAngle) * probeDist;
    const cz = pos.z + Math.cos(candAngle) * probeDist;
    if (isSegmentClearOfObstacles(pos.x, pos.z, cx, cz, 0.56, 0.6)) {
      brain.steerBiasSign = offset >= 0 ? 1 : -1;
      return { x: Math.sin(candAngle), z: Math.cos(candAngle), blockedAll: false };
    }
  }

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
  brain.wantsFire = false;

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

  // Stuck detection & recovery check (runs continuously every ~0.95s)
  if (nowSec - brain.lastCheckAtSec >= 0.95) {
    const moved = Math.hypot(
      state.position.x - brain.lastCheckPos.x,
      state.position.z - brain.lastCheckPos.z
    );
    const tryingToMove = brain.moveTargetDir !== null && brain.behavior !== 'combat';
    if (tryingToMove && moved < 0.55) {
      brain.behavior = 'recover';
      brain.recoverUntilSec = nowSec + 0.9;
      brain.recoverDirSign = (brain.recoverDirSign * -1) as -1 | 1;
      brain.steerBiasSign = brain.recoverDirSign;
      brain.waypoint = pickNextPatrolWaypoint(brain, state.position);
      brain.desiredJump = true;
    }
    brain.lastCheckPos = { x: state.position.x, z: state.position.z };
    brain.lastCheckAtSec = nowSec;
  }

  // Staggered strategic decision update (keeps mobile server CPU overhead low)
  if (nowSec >= brain.nextThinkAtSec) {
    brain.nextThinkAtSec = nowSec + profile.decisionIntervalSec;

    // 1. Switch to non-empty weapon if current weapon is dry
    const activeWep = state.weapons[state.activeWeaponSlot];
    const activeTotalAmmo = getTotalAmmoForSlot(state, state.activeWeaponSlot);
    if (!activeWep || activeTotalAmmo === 0) {
      const otherSlot: 0 | 1 = state.activeWeaponSlot === 0 ? 1 : 0;
      if (state.weapons[otherSlot] && getTotalAmmoForSlot(state, otherSlot) > 0) {
        callbacks.switchWeapon(state.id, otherSlot);
      }
    }

    // 2. Reload when mag is empty (or low when out of combat)
    if (activeWep && !state.isReloading) {
      const spec = WEAPON_CATALOG[activeWep.weaponId];
      const reserve = state.inventory.find((i) => i.kind === spec.ammoKind)?.quantity ?? 0;
      if (reserve > 0 && (activeWep.ammoInMag === 0 || (brain.behavior !== 'combat' && activeWep.ammoInMag < spec.magSize * 0.45))) {
        callbacks.reload(state.id);
      }
    }

    // 3. Scan for visible enemies (bots AND humans treated symmetrically by teamId)
    let closestEnemy: NetPlayerState | null = null;
    let closestDist = Infinity;

    for (const entity of callbacks.getAllEntities()) {
      if (!isEnemy(state, entity.state)) continue;
      const dist = Math.hypot(
        entity.state.position.x - state.position.x,
        entity.state.position.z - state.position.z
      );
      const recentlyHitBy =
        brain.lastDamagedById === entity.id && nowSec - brain.lastDamagedAtSec < 5.0;
      const detectRange = recentlyHitBy ? profile.visionRange + 16 : profile.visionRange;
      if (dist > detectRange) continue;

      if (!hasLineOfSight(physics, state, entity.state)) continue;

      // Slight preference if they recently damaged this bot, otherwise strictly closest
      const effectiveScore = recentlyHitBy ? dist * 0.72 : dist;
      if (effectiveScore < closestDist) {
        closestDist = effectiveScore;
        closestEnemy = entity.state;
      }
    }

    const activeRange = getWeaponPreferredRange(state);
    const hasUsableWeapon =
      state.weapons[state.activeWeaponSlot] !== null &&
      getTotalAmmoForSlot(state, state.activeWeaponSlot) > 0;
    const healKind = findHealItem(state);

    // 4. Recovery override when stuck
    if (nowSec < brain.recoverUntilSec) {
      brain.behavior = 'recover';
      const perpAngle = state.yaw + brain.recoverDirSign * (Math.PI * 0.5);
      brain.moveTargetDir = { x: Math.sin(perpAngle), z: Math.cos(perpAngle) };
      brain.desiredSprint = true;
      brain.desiredAds = false;
    } else if (state.health <= profile.healThresholdHp && healKind && (!closestEnemy || closestDist > 12)) {
      // 5. Heal when hurt and not point-blank flanked
      brain.behavior = 'heal';
      brain.desiredAds = false;
      brain.desiredSprint = false;
      brain.moveTargetDir = closestEnemy
        ? {
            x: (state.position.x - closestEnemy.position.x) / Math.max(1, closestDist),
            z: (state.position.z - closestEnemy.position.z) / Math.max(1, closestDist),
          }
        : null;
      callbacks.useItem(state.id, healKind);
    } else if (closestEnemy && hasUsableWeapon) {
      // 6. Combat state
      if (brain.targetEnemyId !== closestEnemy.id) {
        brain.targetEnemyId = closestEnemy.id;
        brain.reactionReadyAtSec = nowSec + randRange(profile.reactionMinSec, profile.reactionMaxSec);
        brain.burstActiveUntilSec = 0;
        brain.nextBurstAtSec = brain.reactionReadyAtSec;
      }
      brain.behavior = 'combat';
      brain.lastKnownEnemyPos = { ...closestEnemy.position };

      const dx = closestEnemy.position.x - state.position.x;
      const dz = closestEnemy.position.z - state.position.z;
      const dy =
        closestEnemy.position.y +
        (closestEnemy.crouching ? 0.85 : 1.18) -
        (state.position.y + PLAYER_PHYSICS.eyeOffsetStand);
      const horiz = Math.max(0.1, Math.hypot(dx, dz));

      brain.desiredYaw = Math.atan2(-dx, -dz);
      brain.desiredPitch = Math.max(-0.9, Math.min(0.9, Math.atan2(dy, horiz)));
      brain.desiredAds = horiz > 11;

      if (nowSec >= brain.nextStrafeFlipAtSec) {
        brain.strafeSign = (brain.strafeSign * -1) as -1 | 1;
        brain.nextStrafeFlipAtSec = nowSec + randRange(0.9, 2.0);
      }

      // Tactical spacing + obstacle-aware strafing
      let radial = 0;
      if (horiz > activeRange.ideal * 1.25) radial = 0.85;
      else if (horiz < activeRange.ideal * 0.55) radial = -0.65;

      const doStrafe = Math.random() < profile.strafeChance;
      const toX = dx / horiz;
      const toZ = dz / horiz;
      const rightX = -toZ;
      const rightZ = toX;

      const goalX = state.position.x + toX * radial * 3.0 + rightX * (doStrafe ? brain.strafeSign * 2.8 : 0);
      const goalZ = state.position.z + toZ * radial * 3.0 + rightZ * (doStrafe ? brain.strafeSign * 2.8 : 0);
      const steered = computeSteeredDirection(brain, state.position, goalX, goalZ);
      brain.moveTargetDir = steered.blockedAll ? null : { x: steered.x, z: steered.z };
      brain.desiredSprint = horiz > activeRange.maxEngage * 0.9;
    } else {
      // No immediate visible target
      brain.targetEnemyId = null;
      brain.desiredAds = false;
      brain.desiredPitch = 0;

      // 7. Loot nearby useful equipment
      const loot = findUsefulLoot(state, callbacks.getWorldItems(), profile.lootScanRadius);
      if (loot) {
        brain.behavior = 'loot';
        const distLoot = Math.hypot(
          loot.position.x - state.position.x,
          loot.position.z - state.position.z
        );
        if (distLoot <= ITEM_PICKUP_RADIUS + 0.2) {
          callbacks.pickupItem(state.id, loot.id);
          brain.moveTargetDir = null;
          brain.desiredSprint = false;
        } else {
          const steered = computeSteeredDirection(brain, state.position, loot.position.x, loot.position.z);
          if (steered.blockedAll) {
            brain.behavior = 'recover';
            brain.recoverUntilSec = nowSec + 0.7;
            brain.desiredJump = true;
          } else {
            brain.moveTargetDir = { x: steered.x, z: steered.z };
            brain.desiredYaw = Math.atan2(-steered.x, -steered.z);
            brain.desiredSprint = distLoot > 5;
          }
        }
      } else {
        // 8. Explore / Patrol across waypoints
        brain.behavior = 'patrol';
        if (
          !brain.waypoint ||
          Math.hypot(brain.waypoint.x - state.position.x, brain.waypoint.z - state.position.z) < 2.4
        ) {
          brain.waypoint = pickNextPatrolWaypoint(brain, state.position);
        }
        const steered = computeSteeredDirection(
          brain,
          state.position,
          brain.waypoint.x,
          brain.waypoint.z
        );
        if (steered.blockedAll) {
          brain.behavior = 'recover';
          brain.recoverUntilSec = nowSec + 0.85;
          brain.waypoint = pickNextPatrolWaypoint(brain, state.position);
          brain.desiredJump = true;
          brain.moveTargetDir = null;
        } else {
          brain.moveTargetDir = { x: steered.x, z: steered.z };
          brain.desiredYaw = Math.atan2(-steered.x, -steered.z);
          brain.desiredSprint = true;
        }
      }
    }
  }

  // Smooth yaw/pitch turning toward desired orientation (no instant robotic snapping)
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

  // Combat burst firing (strictly respects reaction delay, turn alignment, and difficulty accuracy)
  if (brain.behavior === 'combat' && brain.targetEnemyId && nowSec >= brain.reactionReadyAtSec) {
    const activeWep = state.weapons[state.activeWeaponSlot];
    if (activeWep && activeWep.ammoInMag > 0 && !state.isReloading) {
      const yawErr = Math.abs(wrapAngleRad(brain.desiredYaw - nextYaw));
      if (yawErr < 0.24) {
        if (nowSec >= brain.nextBurstAtSec && nowSec > brain.burstActiveUntilSec) {
          brain.burstActiveUntilSec = nowSec + randRange(profile.burstMinSec, profile.burstMaxSec);
          brain.nextBurstAtSec =
            brain.burstActiveUntilSec +
            randRange(profile.burstCooldownMinSec, profile.burstCooldownMaxSec);
        }
        if (nowSec <= brain.burstActiveUntilSec) {
          const errRad = (profile.aimErrorDeg * Math.PI) / 180;
          const shotYaw = nextYaw + (Math.random() - 0.5) * 2 * errRad;
          const shotPitch = nextPitch + (Math.random() - 0.5) * 1.6 * errRad;
          callbacks.fire(state.id, shotYaw, shotPitch, brain.desiredAds);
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
