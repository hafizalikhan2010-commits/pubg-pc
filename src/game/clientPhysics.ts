import RAPIER from '@dimforge/rapier3d-compat';
import {
  createCharacterActor,
  populateStaticPhysicsWorld,
  stepCharacterActor,
  type CharacterPhysicsActor,
} from '../../shared/characterController.ts';
import type { NetPlayerState, PlayerInputPacket, Vec3 } from '../../shared/types.ts';
import { PLAYER_PHYSICS, WORLD_CONFIG } from '../../shared/worldConfig.ts';

interface PendingInput {
  input: PlayerInputPacket;
}

export class ClientPhysicsWorld {
  private world: RAPIER.World | null = null;
  private localActor: CharacterPhysicsActor | null = null;
  private pendingInputs: PendingInput[] = [];
  private initialized = false;

  public predictedPosition: Vec3 = { x: 0, y: 1.2, z: 5 };
  public predictedVelocity: Vec3 = { x: 0, y: 0, z: 0 };
  public grounded = true;
  public crouching = false;
  public sprinting = false;

  public async init(): Promise<void> {
    if (this.initialized) return;
    await RAPIER.init();
    this.world = new RAPIER.World({ x: 0, y: PLAYER_PHYSICS.gravity, z: 0 });
    this.world.timestep = WORLD_CONFIG.physicsDt;
    populateStaticPhysicsWorld(RAPIER, this.world);
    this.world.step();
    this.initialized = true;
  }

  public spawnLocalPlayer(pos: Vec3): void {
    if (!this.world) return;
    if (this.localActor) {
      this.world.removeCharacterController(this.localActor.controller);
      this.world.removeRigidBody(this.localActor.rigidBody);
    }
    this.pendingInputs = [];
    this.localActor = createCharacterActor(RAPIER, this.world, pos);
    this.predictedPosition = { ...pos };
    this.world.step();
  }

  public stepLocalPrediction(input: PlayerInputPacket): void {
    if (!this.world || !this.localActor) return;
    this.pendingInputs.push({ input });
    if (this.pendingInputs.length > 90) {
      this.pendingInputs.shift();
    }

    const res = stepCharacterActor(RAPIER, this.world, this.localActor, input, input.dt);
    this.world.step();
    this.predictedPosition = res.position;
    this.predictedVelocity = res.velocity;
    this.grounded = res.grounded;
    this.crouching = res.crouching;
    this.sprinting = res.sprinting;
  }

  public reconcileWithServer(serverState: NetPlayerState): void {
    if (!this.world || !this.localActor) return;

    // Discard acknowledged inputs
    this.pendingInputs = this.pendingInputs.filter(
      (p) => p.input.seq > serverState.lastProcessedSeq
    );

    const dx = serverState.position.x - this.predictedPosition.x;
    const dy = serverState.position.y - this.predictedPosition.y;
    const dz = serverState.position.z - this.predictedPosition.z;
    const errorDist = Math.hypot(dx, dy, dz);

    // Only snap & replay if divergence exceeds tolerance (e.g. > 0.25m)
    if (errorDist > 0.25) {
      const half = serverState.crouching
        ? PLAYER_PHYSICS.crouchHalfHeight
        : PLAYER_PHYSICS.standHalfHeight;

      this.localActor.crouching = serverState.crouching;
      this.localActor.collider.setHalfHeight(half);
      this.localActor.grounded = serverState.grounded;
      this.localActor.verticalVelocity = serverState.velocity.y;

      this.localActor.rigidBody.setNextKinematicTranslation({
        x: serverState.position.x,
        y: serverState.position.y + half + PLAYER_PHYSICS.radius,
        z: serverState.position.z,
      });
      this.world.step();

      let latestPos = { ...serverState.position };
      let latestVel = { ...serverState.velocity };
      let latestGrounded = serverState.grounded;
      let latestCrouching = serverState.crouching;
      let latestSprinting = serverState.sprinting;

      for (const pending of this.pendingInputs) {
        const res = stepCharacterActor(
          RAPIER,
          this.world,
          this.localActor,
          pending.input,
          pending.input.dt
        );
        this.world.step();
        latestPos = res.position;
        latestVel = res.velocity;
        latestGrounded = res.grounded;
        latestCrouching = res.crouching;
        latestSprinting = res.sprinting;
      }

      this.predictedPosition = latestPos;
      this.predictedVelocity = latestVel;
      this.grounded = latestGrounded;
      this.crouching = latestCrouching;
      this.sprinting = latestSprinting;
    }
  }

  public dispose(): void {
    if (this.world) {
      this.world.free();
      this.world = null;
      this.localActor = null;
    }
  }
}
