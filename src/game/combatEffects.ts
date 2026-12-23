import * as THREE from 'three';
import type { ShotVisualEvent, Vec3 } from '../../shared/types.ts';

interface TracerEntry {
  line: THREE.Line;
  mat: THREE.LineBasicMaterial;
  geo: THREE.BufferGeometry;
  life: number;
  maxLife: number;
}

interface FlashEntry {
  mesh: THREE.Mesh;
  life: number;
}

interface SparkBurst {
  mesh: THREE.Mesh;
  vel: THREE.Vector3;
  life: number;
  maxLife: number;
}

export class CombatEffects {
  private group = new THREE.Group();
  private tracers: TracerEntry[] = [];
  private flashes: FlashEntry[] = [];
  private sparks: SparkBurst[] = [];

  private flashGeo = new THREE.SphereGeometry(0.16, 6, 6);
  private flashMat = new THREE.MeshBasicMaterial({
    color: 0xffd166,
    transparent: true,
    opacity: 0.92,
    depthWrite: false,
  });

  private sparkGeo = new THREE.BoxGeometry(0.06, 0.06, 0.06);
  private worldSparkMat = new THREE.MeshBasicMaterial({ color: 0xfde68a });
  private targetSparkMat = new THREE.MeshBasicMaterial({ color: 0xef4444 });
  private headSparkMat = new THREE.MeshBasicMaterial({ color: 0xf59e0b });

  constructor(scene: THREE.Scene) {
    scene.add(this.group);
  }

  public spawnShot(event: ShotVisualEvent): void {
    // Muzzle flash sprite/sphere
    const flash = new THREE.Mesh(this.flashGeo, this.flashMat);
    flash.position.set(event.muzzlePos.x, event.muzzlePos.y, event.muzzlePos.z);
    const scale =
      event.weaponId === 'breaker_12'
        ? 1.8
        : event.weaponId === 'longbow_7'
          ? 2.1
          : event.weaponId === 'viper_9'
            ? 0.9
            : 1.3;
    flash.scale.setScalar(scale);
    this.group.add(flash);
    this.flashes.push({ mesh: flash, life: 0.055 });

    for (const impact of event.impacts) {
      // Bullet tracer streak
      const points = [
        new THREE.Vector3(event.muzzlePos.x, event.muzzlePos.y, event.muzzlePos.z),
        new THREE.Vector3(impact.pos.x, impact.pos.y, impact.pos.z),
      ];
      const geo = new THREE.BufferGeometry().setFromPoints(points);
      const isHit =
        impact.hitKind === 'target_body' ||
        impact.hitKind === 'target_head' ||
        impact.hitKind === 'player_body' ||
        impact.hitKind === 'player_head' ||
        impact.hitKind === 'player_arm' ||
        impact.hitKind === 'player_leg';
      const mat = new THREE.LineBasicMaterial({
        color: isHit ? 0xffb703 : 0xfff3c4,
        transparent: true,
        opacity: 0.85,
      });
      const line = new THREE.Line(geo, mat);
      this.group.add(line);
      this.tracers.push({ line, mat, geo, life: 0.085, maxLife: 0.085 });

      if (impact.hitKind !== 'none') {
        this.spawnImpactSparks(impact.pos, impact.normal, impact.hitKind);
      }
    }
  }

  private spawnImpactSparks(
    pos: Vec3,
    normal: Vec3,
    hitKind: ShotVisualEvent['impacts'][number]['hitKind']
  ): void {
    const mat =
      hitKind === 'target_head' || hitKind === 'player_head'
        ? this.headSparkMat
        : hitKind === 'target_body' ||
            hitKind === 'player_body' ||
            hitKind === 'player_arm' ||
            hitKind === 'player_leg'
          ? this.targetSparkMat
          : this.worldSparkMat;

    const count = hitKind === 'world' ? 3 : 5;
    for (let i = 0; i < count; i++) {
      const m = new THREE.Mesh(this.sparkGeo, mat);
      m.position.set(pos.x, pos.y, pos.z);
      const vel = new THREE.Vector3(
        normal.x * (2.2 + Math.random() * 2.5) + (Math.random() - 0.5) * 3.0,
        normal.y * (2.2 + Math.random() * 2.5) + Math.random() * 2.5,
        normal.z * (2.2 + Math.random() * 2.5) + (Math.random() - 0.5) * 3.0
      );
      this.group.add(m);
      this.sparks.push({ mesh: m, vel, life: 0.24, maxLife: 0.24 });
    }
  }

  public update(dt: number): void {
    for (let i = this.flashes.length - 1; i >= 0; i--) {
      const f = this.flashes[i];
      f.life -= dt;
      if (f.life <= 0) {
        this.group.remove(f.mesh);
        this.flashes.splice(i, 1);
      }
    }

    for (let i = this.tracers.length - 1; i >= 0; i--) {
      const t = this.tracers[i];
      t.life -= dt;
      if (t.life <= 0) {
        this.group.remove(t.line);
        t.geo.dispose();
        t.mat.dispose();
        this.tracers.splice(i, 1);
      } else {
        t.mat.opacity = (t.life / t.maxLife) * 0.85;
      }
    }

    for (let i = this.sparks.length - 1; i >= 0; i--) {
      const s = this.sparks[i];
      s.life -= dt;
      if (s.life <= 0) {
        this.group.remove(s.mesh);
        this.sparks.splice(i, 1);
      } else {
        s.vel.y -= 9.8 * dt;
        s.mesh.position.addScaledVector(s.vel, dt);
        s.mesh.scale.setScalar(s.life / s.maxLife);
      }
    }
  }

  public dispose(): void {
    for (const t of this.tracers) {
      t.geo.dispose();
      t.mat.dispose();
    }
    this.tracers = [];
    this.flashes = [];
    this.sparks = [];
    this.flashGeo.dispose();
    this.flashMat.dispose();
    this.sparkGeo.dispose();
    this.worldSparkMat.dispose();
    this.targetSparkMat.dispose();
    this.headSparkMat.dispose();
    this.group.parent?.remove(this.group);
  }
}
