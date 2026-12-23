import RAPIER from '@dimforge/rapier3d-compat';
import {
  COLLISION_GROUP_HITBOX,
  COLLISION_GROUP_WORLD,
  createCharacterActor,
  createDoorColliders,
  eulerYXToQuat,
  makeInteractionGroups,
  populateStaticPhysicsWorld,
  stepCharacterActor,
  type CharacterPhysicsActor,
} from '../shared/characterController.ts';
import type { HitRegion, PlayerInputPacket, Vec3 } from '../shared/types.ts';
import {
  RANGE_TARGET_DEFS,
  getRangeTargetBasePos,
} from '../shared/weapons.ts';
import { PLAYER_PHYSICS, WORLD_CONFIG } from '../shared/worldConfig.ts';

export interface TargetColliderEntry {
  targetId: string;
  bodyCollider: RAPIER.Collider;
  headCollider: RAPIER.Collider;
  bodyRigidBody: RAPIER.RigidBody;
}

interface PlayerHitboxEntry {
  playerId: string;
  head: RAPIER.Collider;
  torso: RAPIER.Collider;
  leftArm: RAPIER.Collider;
  rightArm: RAPIER.Collider;
  leftLeg: RAPIER.Collider;
  rightLeg: RAPIER.Collider;
  all: RAPIER.Collider[];
  handles: Set<number>;
  crouching: boolean;
}

export type RayHitResult = {
  pos: Vec3;
  normal: Vec3;
  distance: number;
  kind:
    | 'world'
    | 'target_body'
    | 'target_head'
    | 'player_body'
    | 'player_head'
    | 'player_arm'
    | 'player_leg';
  entityId?: string;
  region?: HitRegion;
};

// Local-space hitbox geometry matching characterMesh.ts proportions
const STAND_HITBOX = {
  head: { y: 1.62, r: 0.19 },
  torso: { y: 1.15, hw: 0.24, hh: 0.29, hd: 0.15 },
  arm: { x: 0.35, y: 1.15, hw: 0.1, hh: 0.25, hd: 0.1 },
  leg: { x: 0.14, y: 0.43, hw: 0.105, hh: 0.43, hd: 0.13 },
} as const;

const CROUCH_HITBOX = {
  head: { y: 1.16, r: 0.18 },
  torso: { y: 0.8, hw: 0.24, hh: 0.23, hd: 0.16 },
  arm: { x: 0.35, y: 0.8, hw: 0.1, hh: 0.21, hd: 0.11 },
  leg: { x: 0.14, y: 0.3, hw: 0.11, hh: 0.3, hd: 0.14 },
} as const;

export class ServerPhysicsWorld {
  public world!: RAPIER.World;
  private actors = new Map<string, CharacterPhysicsActor>();
  private hitboxes = new Map<string, PlayerHitboxEntry>();
  private hitboxHandleMap = new Map<number, { playerId: string; region: HitRegion }>();
  private targetEntries = new Map<string, TargetColliderEntry>();
  private targetHandleMap = new Map<number, { targetId: string; isHead: boolean }>();
  private doorColliders = new Map<string, RAPIER.Collider>();
  private initialized = false;

  public async init(): Promise<void> {
    if (this.initialized) return;
    await RAPIER.init();
    this.world = new RAPIER.World({ x: 0, y: PLAYER_PHYSICS.gravity, z: 0 });
    this.world.timestep = WORLD_CONFIG.physicsDt;
    populateStaticPhysicsWorld(RAPIER, this.world);
    this.doorColliders = createDoorColliders(RAPIER, this.world);
    this.createRangeTargetColliders();
    this.world.step();
    this.initialized = true;
  }

  public setDoorOpen(doorId: string, open: boolean): void {
    const col = this.doorColliders.get(doorId);
    if (!col) return;
    const shouldEnable = !open;
    if (col.isEnabled() !== shouldEnable) {
      col.setEnabled(shouldEnable);
      this.world.step();
    }
  }

  private createRangeTargetColliders(): void {
    const targetGroups = makeInteractionGroups(
      COLLISION_GROUP_WORLD,
      COLLISION_GROUP_WORLD
    );
    for (const def of RANGE_TARGET_DEFS) {
      const base = getRangeTargetBasePos(def);
      const cy = Math.cos(def.yaw * 0.5);
      const sy = Math.sin(def.yaw * 0.5);
      const rot = { x: 0, y: sy, z: 0, w: cy };

      const rb = this.world.createRigidBody(
        RAPIER.RigidBodyDesc.fixed().setTranslation(base.x, base.y, base.z).setRotation(rot)
      );

      // Torso target panel (0.62m wide x 0.90m tall centered at y=1.08m)
      const bodyDesc = RAPIER.ColliderDesc.cuboid(0.31, 0.45, 0.14)
        .setTranslation(0, 1.08, 0)
        .setCollisionGroups(targetGroups);
      const bodyCollider = this.world.createCollider(bodyDesc, rb);

      // Head target plate (0.30m wide x 0.30m tall centered at y=1.68m)
      const headDesc = RAPIER.ColliderDesc.cuboid(0.15, 0.15, 0.14)
        .setTranslation(0, 1.68, 0)
        .setCollisionGroups(targetGroups);
      const headCollider = this.world.createCollider(headDesc, rb);

      this.targetEntries.set(def.id, {
        targetId: def.id,
        bodyCollider,
        headCollider,
        bodyRigidBody: rb,
      });
      this.targetHandleMap.set(bodyCollider.handle, { targetId: def.id, isHead: false });
      this.targetHandleMap.set(headCollider.handle, { targetId: def.id, isHead: true });
    }
  }

  public setTargetColliderEnabled(targetId: string, enabled: boolean): void {
    const entry = this.targetEntries.get(targetId);
    if (!entry) return;
    entry.bodyCollider.setEnabled(enabled);
    entry.headCollider.setEnabled(enabled);
  }

  private createPlayerHitboxes(playerId: string, spawnPos: Vec3): PlayerHitboxEntry {
    const hitboxGroups = makeInteractionGroups(COLLISION_GROUP_HITBOX, 0x0000);
    const makeBox = (hw: number, hh: number, hd: number) =>
      this.world.createCollider(
        RAPIER.ColliderDesc.cuboid(hw, hh, hd)
          .setSensor(true)
          .setCollisionGroups(hitboxGroups)
      );
    const head = this.world.createCollider(
      RAPIER.ColliderDesc.ball(STAND_HITBOX.head.r)
        .setSensor(true)
        .setCollisionGroups(hitboxGroups)
    );
    const torso = makeBox(STAND_HITBOX.torso.hw, STAND_HITBOX.torso.hh, STAND_HITBOX.torso.hd);
    const leftArm = makeBox(STAND_HITBOX.arm.hw, STAND_HITBOX.arm.hh, STAND_HITBOX.arm.hd);
    const rightArm = makeBox(STAND_HITBOX.arm.hw, STAND_HITBOX.arm.hh, STAND_HITBOX.arm.hd);
    const leftLeg = makeBox(STAND_HITBOX.leg.hw, STAND_HITBOX.leg.hh, STAND_HITBOX.leg.hd);
    const rightLeg = makeBox(STAND_HITBOX.leg.hw, STAND_HITBOX.leg.hh, STAND_HITBOX.leg.hd);

    const all = [head, torso, leftArm, rightArm, leftLeg, rightLeg];
    const handles = new Set<number>();
    const mapRegion = (col: RAPIER.Collider, region: HitRegion) => {
      handles.add(col.handle);
      this.hitboxHandleMap.set(col.handle, { playerId, region });
    };
    mapRegion(head, 'head');
    mapRegion(torso, 'torso');
    mapRegion(leftArm, 'arm');
    mapRegion(rightArm, 'arm');
    mapRegion(leftLeg, 'leg');
    mapRegion(rightLeg, 'leg');

    const entry: PlayerHitboxEntry = {
      playerId,
      head,
      torso,
      leftArm,
      rightArm,
      leftLeg,
      rightLeg,
      all,
      handles,
      crouching: false,
    };
    this.hitboxes.set(playerId, entry);
    this.syncHitboxEntry(entry, spawnPos, 0, false);
    return entry;
  }

  private syncHitboxEntry(
    entry: PlayerHitboxEntry,
    feetPos: Vec3,
    yaw: number,
    crouching: boolean
  ): void {
    const spec = crouching ? CROUCH_HITBOX : STAND_HITBOX;
    if (entry.crouching !== crouching) {
      entry.crouching = crouching;
      entry.head.setRadius(spec.head.r);
      entry.torso.setHalfExtents({ x: spec.torso.hw, y: spec.torso.hh, z: spec.torso.hd });
      entry.leftArm.setHalfExtents({ x: spec.arm.hw, y: spec.arm.hh, z: spec.arm.hd });
      entry.rightArm.setHalfExtents({ x: spec.arm.hw, y: spec.arm.hh, z: spec.arm.hd });
      entry.leftLeg.setHalfExtents({ x: spec.leg.hw, y: spec.leg.hh, z: spec.leg.hd });
      entry.rightLeg.setHalfExtents({ x: spec.leg.hw, y: spec.leg.hh, z: spec.leg.hd });
    }

    const rot = eulerYXToQuat(yaw, 0);
    const rightX = Math.cos(yaw);
    const rightZ = -Math.sin(yaw);

    entry.head.setTranslation({ x: feetPos.x, y: feetPos.y + spec.head.y, z: feetPos.z });
    entry.torso.setTranslation({ x: feetPos.x, y: feetPos.y + spec.torso.y, z: feetPos.z });
    entry.torso.setRotation(rot);

    entry.leftArm.setTranslation({
      x: feetPos.x - rightX * spec.arm.x,
      y: feetPos.y + spec.arm.y,
      z: feetPos.z - rightZ * spec.arm.x,
    });
    entry.leftArm.setRotation(rot);

    entry.rightArm.setTranslation({
      x: feetPos.x + rightX * spec.arm.x,
      y: feetPos.y + spec.arm.y,
      z: feetPos.z + rightZ * spec.arm.x,
    });
    entry.rightArm.setRotation(rot);

    entry.leftLeg.setTranslation({
      x: feetPos.x - rightX * spec.leg.x,
      y: feetPos.y + spec.leg.y,
      z: feetPos.z - rightZ * spec.leg.x,
    });
    entry.leftLeg.setRotation(rot);

    entry.rightLeg.setTranslation({
      x: feetPos.x + rightX * spec.leg.x,
      y: feetPos.y + spec.leg.y,
      z: feetPos.z + rightZ * spec.leg.x,
    });
    entry.rightLeg.setRotation(rot);
  }

  public syncPlayerHitboxes(playerId: string, feetPos: Vec3, yaw: number, crouching: boolean): void {
    const entry = this.hitboxes.get(playerId);
    if (!entry) return;
    this.syncHitboxEntry(entry, feetPos, yaw, crouching);
  }

  public addPlayer(playerId: string, spawnPos: Vec3): CharacterPhysicsActor {
    this.removePlayer(playerId);
    const actor = createCharacterActor(RAPIER, this.world, spawnPos);
    this.actors.set(playerId, actor);
    this.createPlayerHitboxes(playerId, spawnPos);
    this.world.step();
    return actor;
  }

  public removePlayer(playerId: string): void {
    const hitbox = this.hitboxes.get(playerId);
    if (hitbox) {
      for (const col of hitbox.all) {
        this.hitboxHandleMap.delete(col.handle);
        this.world.removeCollider(col, false);
      }
      this.hitboxes.delete(playerId);
    }
    const actor = this.actors.get(playerId);
    if (!actor) return;
    this.world.removeCharacterController(actor.controller);
    this.world.removeRigidBody(actor.rigidBody);
    this.actors.delete(playerId);
  }

  public setPlayerColliderEnabled(playerId: string, enabled: boolean): void {
    const actor = this.actors.get(playerId);
    if (actor) {
      actor.collider.setEnabled(enabled);
    }
    const hitbox = this.hitboxes.get(playerId);
    if (hitbox) {
      for (const col of hitbox.all) {
        col.setEnabled(enabled);
      }
    }
  }

  public stepPlayer(
    playerId: string,
    input: PlayerInputPacket,
    dt: number
  ): {
    position: Vec3;
    velocity: Vec3;
    grounded: boolean;
    crouching: boolean;
    sprinting: boolean;
    landImpactSpeed: number;
  } | null {
    const actor = this.actors.get(playerId);
    if (!actor) return null;
    const res = stepCharacterActor(RAPIER, this.world, actor, input, dt);
    this.syncPlayerHitboxes(playerId, res.position, input.yaw, res.crouching);
    return res;
  }

  /**
   * Authoritative line-of-sight bullet raycast against terrain, buildings, walls, doors,
   * shooting range targets, and segmented player/bot hitboxes (head, torso, arms, legs).
   * Movement capsules (GROUP_CHAR_BODY) are excluded so body/limb shots match visuals accurately.
   */
  public castBulletRay(
    shooterId: string,
    origin: Vec3,
    direction: Vec3,
    maxDistance: number
  ): RayHitResult | null {
    if (!this.initialized) return null;
    const shooterHitbox = this.hitboxes.get(shooterId);
    const ray = new RAPIER.Ray(origin, direction);
    const filterGroups = makeInteractionGroups(
      0xffff,
      COLLISION_GROUP_WORLD | COLLISION_GROUP_HITBOX
    );

    const hit = this.world.castRayAndGetNormal(
      ray,
      maxDistance,
      true,
      undefined,
      filterGroups,
      undefined,
      undefined,
      (col) => !shooterHitbox?.handles.has(col.handle)
    );
    if (!hit) return null;

    const toi = hit.timeOfImpact;
    const pos: Vec3 = {
      x: origin.x + direction.x * toi,
      y: origin.y + direction.y * toi,
      z: origin.z + direction.z * toi,
    };
    const normal: Vec3 = {
      x: hit.normal.x,
      y: hit.normal.y,
      z: hit.normal.z,
    };

    const handle = hit.collider.handle;

    const targetHit = this.targetHandleMap.get(handle);
    if (targetHit) {
      return {
        pos,
        normal,
        distance: toi,
        kind: targetHit.isHead ? 'target_head' : 'target_body',
        entityId: targetHit.targetId,
        region: targetHit.isHead ? 'head' : 'torso',
      };
    }

    const hitboxHit = this.hitboxHandleMap.get(handle);
    if (hitboxHit && hitboxHit.playerId !== shooterId) {
      const kind: RayHitResult['kind'] =
        hitboxHit.region === 'head'
          ? 'player_head'
          : hitboxHit.region === 'arm'
            ? 'player_arm'
            : hitboxHit.region === 'leg'
              ? 'player_leg'
              : 'player_body';
      return {
        pos,
        normal,
        distance: toi,
        kind,
        entityId: hitboxHit.playerId,
        region: hitboxHit.region,
      };
    }

    return {
      pos,
      normal,
      distance: toi,
      kind: 'world',
    };
  }

  public stepWorld(): void {
    if (!this.initialized) return;
    this.world.step();
  }
}
