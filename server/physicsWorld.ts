import RAPIER from '@dimforge/rapier3d-compat';
import {
  createCharacterActor,
  createDoorColliders,
  populateStaticPhysicsWorld,
  stepCharacterActor,
  type CharacterPhysicsActor,
} from '../shared/characterController.ts';
import type { PlayerInputPacket, Vec3 } from '../shared/types.ts';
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

export type RayHitResult = {
  pos: Vec3;
  normal: Vec3;
  distance: number;
  kind: 'world' | 'target_body' | 'target_head' | 'player_body' | 'player_head';
  entityId?: string;
};

export class ServerPhysicsWorld {
  public world!: RAPIER.World;
  private actors = new Map<string, CharacterPhysicsActor>();
  private playerHandleMap = new Map<number, string>();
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
    for (const def of RANGE_TARGET_DEFS) {
      const base = getRangeTargetBasePos(def);
      const cy = Math.cos(def.yaw * 0.5);
      const sy = Math.sin(def.yaw * 0.5);
      const rot = { x: 0, y: sy, z: 0, w: cy };

      const rb = this.world.createRigidBody(
        RAPIER.RigidBodyDesc.fixed().setTranslation(base.x, base.y, base.z).setRotation(rot)
      );

      // Torso target panel (0.62m wide x 0.90m tall centered at y=1.08m)
      const bodyDesc = RAPIER.ColliderDesc.cuboid(0.31, 0.45, 0.14).setTranslation(0, 1.08, 0);
      const bodyCollider = this.world.createCollider(bodyDesc, rb);

      // Head target plate (0.30m wide x 0.30m tall centered at y=1.68m)
      const headDesc = RAPIER.ColliderDesc.cuboid(0.15, 0.15, 0.14).setTranslation(0, 1.68, 0);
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

  public addPlayer(playerId: string, spawnPos: Vec3): CharacterPhysicsActor {
    this.removePlayer(playerId);
    const actor = createCharacterActor(RAPIER, this.world, spawnPos);
    this.actors.set(playerId, actor);
    this.playerHandleMap.set(actor.collider.handle, playerId);
    this.world.step();
    return actor;
  }

  public removePlayer(playerId: string): void {
    const actor = this.actors.get(playerId);
    if (!actor) return;
    this.playerHandleMap.delete(actor.collider.handle);
    this.world.removeCharacterController(actor.controller);
    this.world.removeRigidBody(actor.rigidBody);
    this.actors.delete(playerId);
  }

  public setPlayerColliderEnabled(playerId: string, enabled: boolean): void {
    const actor = this.actors.get(playerId);
    if (!actor) return;
    actor.collider.setEnabled(enabled);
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
    return stepCharacterActor(RAPIER, this.world, actor, input, dt);
  }

  /**
   * Authoritative line-of-sight bullet raycast against terrain, buildings, walls, rocks,
   * shooting range targets, and other player capsules. Respects nearest surface hit so
   * bullets cannot penetrate walls or obstacles.
   */
  public castBulletRay(
    shooterId: string,
    origin: Vec3,
    direction: Vec3,
    maxDistance: number
  ): RayHitResult | null {
    if (!this.initialized) return null;
    const shooterActor = this.actors.get(shooterId);
    const ray = new RAPIER.Ray(origin, direction);

    const hit = this.world.castRayAndGetNormal(
      ray,
      maxDistance,
      true,
      undefined,
      undefined,
      shooterActor?.collider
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
      };
    }

    const hitPlayerId = this.playerHandleMap.get(handle);
    if (hitPlayerId && hitPlayerId !== shooterId) {
      const hitActor = this.actors.get(hitPlayerId);
      let isHead = false;
      if (hitActor) {
        const half = hitActor.crouching
          ? PLAYER_PHYSICS.crouchHalfHeight
          : PLAYER_PHYSICS.standHalfHeight;
        const centerY = hitActor.rigidBody.translation().y;
        const topY = centerY + half + PLAYER_PHYSICS.radius;
        isHead = pos.y >= topY - 0.34;
      }
      return {
        pos,
        normal,
        distance: toi,
        kind: isHead ? 'player_head' : 'player_body',
        entityId: hitPlayerId,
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
