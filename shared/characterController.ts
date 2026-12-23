import type RAPIER_NS from '@dimforge/rapier3d-compat';
import {
  PLAYER_PHYSICS,
  TEST_ARENA_OBSTACLES,
  WORLD_CONFIG,
  WORLD_DOORS,
  buildHeightfieldData,
  getGroundHeightAt,
} from './worldConfig.ts';
import type { PlayerInputPacket, Vec3 } from './types.ts';

export type RapierModule = typeof RAPIER_NS;

// Explicit Rapier interaction group bitmasks
export const COLLISION_GROUP_WORLD = 0x0001;
export const COLLISION_GROUP_CHAR_BODY = 0x0002;
export const COLLISION_GROUP_HITBOX = 0x0004;

export function makeInteractionGroups(memberships: number, filter: number): number {
  return ((memberships & 0xffff) << 16) | (filter & 0xffff);
}

export interface CharacterPhysicsActor {
  rigidBody: RAPIER_NS.RigidBody;
  collider: RAPIER_NS.Collider;
  controller: RAPIER_NS.KinematicCharacterController;
  verticalVelocity: number;
  grounded: boolean;
  crouching: boolean;
  coyoteTimer: number;
  horizVelX: number;
  horizVelZ: number;
}

/**
 * Converts YXZ Euler (yaw around Y, pitch around X) into a unit quaternion.
 */
export function eulerYXToQuat(rotY: number, rotX = 0): { x: number; y: number; z: number; w: number } {
  const cy = Math.cos(rotY * 0.5);
  const sy = Math.sin(rotY * 0.5);
  const cx = Math.cos(rotX * 0.5);
  const sx = Math.sin(rotX * 0.5);
  return {
    x: cy * sx,
    y: sy * cx,
    z: -sy * sx,
    w: cy * cx,
  };
}

/**
 * Populates a Rapier world with the deterministic Suncrest Island terrain heightfield
 * and all static obstacles/buildings. Used identically on server and client.
 */
export function populateStaticPhysicsWorld(RAPIER: RapierModule, world: RAPIER_NS.World): void {
  const worldGroups = makeInteractionGroups(
    COLLISION_GROUP_WORLD,
    COLLISION_GROUP_WORLD | COLLISION_GROUP_CHAR_BODY
  );
  const hf = buildHeightfieldData();
  const hfDesc = RAPIER.ColliderDesc.heightfield(
    hf.nrows,
    hf.ncols,
    hf.heights,
    hf.scale
  );
  hfDesc.setFriction(0.9);
  hfDesc.setCollisionGroups(worldGroups);
  world.createCollider(hfDesc);

  for (const obs of TEST_ARENA_OBSTACLES) {
    const baseGround =
      obs.absoluteY !== undefined
        ? obs.absoluteY
        : getGroundHeightAt(obs.x, obs.z) + (obs.yOffset ?? 0);

    const centerY = baseGround + obs.height * 0.5;
    const desc = RAPIER.ColliderDesc.cuboid(
      obs.width * 0.5,
      obs.height * 0.5,
      obs.depth * 0.5
    );
    desc.setTranslation(obs.x, centerY, obs.z);
    desc.setRotation(eulerYXToQuat(obs.rotY, obs.rotX ?? 0));
    desc.setFriction(0.8);
    desc.setCollisionGroups(worldGroups);
    world.createCollider(desc);
  }
}

/**
 * Creates toggleable colliders for every hinged building door so closed doors block
 * movement & bullets while open doors allow free entry.
 */
export function createDoorColliders(
  RAPIER: RapierModule,
  world: RAPIER_NS.World
): Map<string, RAPIER_NS.Collider> {
  const worldGroups = makeInteractionGroups(
    COLLISION_GROUP_WORLD,
    COLLISION_GROUP_WORLD | COLLISION_GROUP_CHAR_BODY
  );
  const map = new Map<string, RAPIER_NS.Collider>();
  for (const d of WORLD_DOORS) {
    const desc = RAPIER.ColliderDesc.cuboid(d.width * 0.5, d.height * 0.5, d.thickness * 0.5);
    desc.setTranslation(d.centerX, d.hingeY + d.height * 0.5, d.centerZ);
    desc.setRotation(eulerYXToQuat(d.closedRotY, 0));
    desc.setFriction(0.7);
    desc.setCollisionGroups(worldGroups);
    const col = world.createCollider(desc);
    map.set(d.id, col);
  }
  return map;
}

export function createCharacterActor(
  RAPIER: RapierModule,
  world: RAPIER_NS.World,
  spawnPos: Vec3
): CharacterPhysicsActor {
  const halfHeight = PLAYER_PHYSICS.standHalfHeight;
  const centerY = spawnPos.y + halfHeight + PLAYER_PHYSICS.radius;

  const rbDesc = RAPIER.RigidBodyDesc.kinematicPositionBased().setTranslation(
    spawnPos.x,
    centerY,
    spawnPos.z
  );
  const rigidBody = world.createRigidBody(rbDesc);

  const colDesc = RAPIER.ColliderDesc.capsule(halfHeight, PLAYER_PHYSICS.radius);
  colDesc.setCollisionGroups(
    makeInteractionGroups(COLLISION_GROUP_CHAR_BODY, COLLISION_GROUP_WORLD)
  );
  const collider = world.createCollider(colDesc, rigidBody);

  const controller = world.createCharacterController(0.03);
  controller.setUp({ x: 0, y: 1, z: 0 });
  controller.setMaxSlopeClimbAngle((PLAYER_PHYSICS.maxClimbAngleDeg * Math.PI) / 180);
  controller.setMinSlopeSlideAngle((50 * Math.PI) / 180);
  controller.enableAutostep(PLAYER_PHYSICS.autoStepHeight, 0.25, true);
  controller.enableSnapToGround(0.35);
  controller.setApplyImpulsesToDynamicBodies(false);

  return {
    rigidBody,
    collider,
    controller,
    verticalVelocity: 0,
    grounded: true,
    crouching: false,
    coyoteTimer: PLAYER_PHYSICS.coyoteTime,
    horizVelX: 0,
    horizVelZ: 0,
  };
}

export function stepCharacterActor(
  RAPIER: RapierModule,
  world: RAPIER_NS.World,
  actor: CharacterPhysicsActor,
  input: PlayerInputPacket,
  dt: number
): {
  position: Vec3;
  velocity: Vec3;
  grounded: boolean;
  crouching: boolean;
  sprinting: boolean;
  landImpactSpeed: number;
} {
  const clampedDt = Math.min(Math.max(dt, 0.001), 0.05);

  // Handle crouch collider resize safely with headroom check
  if (input.crouch !== actor.crouching) {
    const prevHalf = actor.crouching
      ? PLAYER_PHYSICS.crouchHalfHeight
      : PLAYER_PHYSICS.standHalfHeight;
    const nextHalf = input.crouch
      ? PLAYER_PHYSICS.crouchHalfHeight
      : PLAYER_PHYSICS.standHalfHeight;

    const currentCenter = actor.rigidBody.translation();
    const feetY = currentCenter.y - (prevHalf + PLAYER_PHYSICS.radius);

    let canChange = true;
    if (!input.crouch) {
      const checkShape = new RAPIER.Capsule(nextHalf, PLAYER_PHYSICS.radius);
      const hit = world.castShape(
        { x: currentCenter.x, y: feetY + nextHalf + PLAYER_PHYSICS.radius, z: currentCenter.z },
        { x: 0, y: 0, z: 0, w: 1 },
        { x: 0, y: 1, z: 0 },
        checkShape,
        0,
        0.05,
        true,
        undefined,
        undefined,
        actor.collider
      );
      if (hit) {
        canChange = false;
      }
    }

    if (canChange) {
      actor.crouching = input.crouch;
      actor.collider.setHalfHeight(nextHalf);
      actor.rigidBody.setNextKinematicTranslation({
        x: currentCenter.x,
        y: feetY + nextHalf + PLAYER_PHYSICS.radius,
        z: currentCenter.z,
      });
      world.step();
    }
  }

  // Normalize horizontal input
  let ix = Math.max(-1, Math.min(1, input.moveX));
  let iz = Math.max(-1, Math.min(1, input.moveZ));
  const len = Math.hypot(ix, iz);
  if (len > 1) {
    ix /= len;
    iz /= len;
  }

  const sprinting = Boolean(input.sprint && !actor.crouching && iz > 0.25);
  const moveSpeed = actor.crouching
    ? PLAYER_PHYSICS.crouchSpeed
    : sprinting
      ? PLAYER_PHYSICS.sprintSpeed
      : input.walk
        ? PLAYER_PHYSICS.slowWalkSpeed
        : PLAYER_PHYSICS.walkSpeed;

  const sinY = Math.sin(input.yaw);
  const cosY = Math.cos(input.yaw);

  const targetMoveX = (ix * cosY - iz * sinY) * moveSpeed;
  const targetMoveZ = (-ix * sinY - iz * cosY) * moveSpeed;

  // Smooth responsiveness with snappy ground acceleration
  const accel = actor.grounded ? 16 : 6;
  const blend = 1 - Math.exp(-accel * clampedDt);
  actor.horizVelX += (targetMoveX - actor.horizVelX) * blend;
  actor.horizVelZ += (targetMoveZ - actor.horizVelZ) * blend;

  // Coyote time for responsive jumping near ledges
  if (actor.grounded) {
    actor.coyoteTimer = PLAYER_PHYSICS.coyoteTime;
  } else {
    actor.coyoteTimer = Math.max(0, actor.coyoteTimer - clampedDt);
  }

  const wasGrounded = actor.grounded;
  const preStepVelY = actor.verticalVelocity;

  if (actor.coyoteTimer > 0 && input.jump && !actor.crouching) {
    actor.verticalVelocity = PLAYER_PHYSICS.jumpSpeed;
    actor.grounded = false;
    actor.coyoteTimer = 0;
  } else {
    actor.verticalVelocity += PLAYER_PHYSICS.gravity * clampedDt;
    if (actor.verticalVelocity < -35) {
      actor.verticalVelocity = -35;
    }
  }

  const desiredTranslation = {
    x: actor.horizVelX * clampedDt,
    y: actor.verticalVelocity * clampedDt,
    z: actor.horizVelZ * clampedDt,
  };

  actor.controller.computeColliderMovement(actor.collider, desiredTranslation);
  const corrected = actor.controller.computedMovement();
  const isGroundedNow = actor.controller.computedGrounded();

  const curPos = actor.rigidBody.translation();
  let nextX = curPos.x + corrected.x;
  let nextY = curPos.y + corrected.y;
  let nextZ = curPos.z + corrected.z;

  // Natural coastal island perimeter containment
  const radialDist = Math.hypot(nextX, nextZ);
  if (radialDist > WORLD_CONFIG.playableRadius) {
    const scale = WORLD_CONFIG.playableRadius / radialDist;
    nextX *= scale;
    nextZ *= scale;
  }

  const activeHalf = actor.crouching
    ? PLAYER_PHYSICS.crouchHalfHeight
    : PLAYER_PHYSICS.standHalfHeight;

  let landImpactSpeed = 0;

  // Safety floor clamp so no entity ever falls through terrain
  const groundY = getGroundHeightAt(nextX, nextZ);
  const minCenterY = groundY + activeHalf + PLAYER_PHYSICS.radius;
  if (nextY < minCenterY) {
    nextY = minCenterY;
    if (!wasGrounded && preStepVelY < -2) {
      landImpactSpeed = Math.abs(preStepVelY);
    }
    actor.verticalVelocity = 0;
    actor.grounded = true;
  } else {
    if (!wasGrounded && isGroundedNow && preStepVelY < -2) {
      landImpactSpeed = Math.abs(preStepVelY);
    }
    actor.grounded = isGroundedNow;
    if (actor.grounded && actor.verticalVelocity < 0) {
      actor.verticalVelocity = -1.5;
    }
  }

  actor.rigidBody.setNextKinematicTranslation({ x: nextX, y: nextY, z: nextZ });

  const feetPosition: Vec3 = {
    x: nextX,
    y: nextY - (activeHalf + PLAYER_PHYSICS.radius),
    z: nextZ,
  };

  return {
    position: feetPosition,
    velocity: {
      x: corrected.x / clampedDt,
      y: actor.verticalVelocity,
      z: corrected.z / clampedDt,
    },
    grounded: actor.grounded,
    crouching: actor.crouching,
    sprinting,
    landImpactSpeed,
  };
}
