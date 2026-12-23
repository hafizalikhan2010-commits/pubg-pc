import * as THREE from 'three';
import type { RangeTargetState } from '../../shared/types.ts';

interface TargetVisualEntry {
  id: string;
  root: THREE.Group;
  hinge: THREE.Group;
  bodyMat: THREE.MeshStandardMaterial;
  headMat: THREE.MeshStandardMaterial;
  prevHp: number;
  flashTimer: number;
  alive: boolean;
  tiltAngle: number;
}

export class RangeTargetsRenderer {
  private parent = new THREE.Group();
  private entries = new Map<string, TargetVisualEntry>();
  private sharedGeo: THREE.BufferGeometry[] = [];
  private sharedMat: THREE.Material[] = [];
  private standMat: THREE.MeshStandardMaterial;

  constructor(scene: THREE.Scene) {
    scene.add(this.parent);
    this.standMat = new THREE.MeshStandardMaterial({
      color: 0x262d34,
      roughness: 0.45,
      metalness: 0.72,
    });
    this.sharedMat.push(this.standMat);
  }

  public sync(targets: RangeTargetState[]): void {
    for (const t of targets) {
      let entry = this.entries.get(t.id);
      if (!entry) {
        entry = this.createEntry(t);
        this.entries.set(t.id, entry);
        this.parent.add(entry.root);
      } else {
        if (t.hp < entry.prevHp) {
          entry.flashTimer = 0.14;
        }
        entry.prevHp = t.hp;
        entry.alive = t.alive;
      }
    }
  }

  public update(dt: number): void {
    for (const entry of this.entries.values()) {
      const targetTilt = entry.alive ? 0 : Math.PI * 0.46;
      entry.tiltAngle = THREE.MathUtils.damp(entry.tiltAngle, targetTilt, 11, dt);
      entry.hinge.rotation.x = -entry.tiltAngle;

      if (entry.flashTimer > 0) {
        entry.flashTimer = Math.max(0, entry.flashTimer - dt);
        entry.bodyMat.emissive.setHex(0xffffff);
        entry.headMat.emissive.setHex(0xf59e0b);
        entry.bodyMat.emissiveIntensity = 0.7;
        entry.headMat.emissiveIntensity = 0.9;
      } else {
        entry.bodyMat.emissiveIntensity = 0;
        entry.headMat.emissiveIntensity = 0;
      }
    }
  }

  private createEntry(t: RangeTargetState): TargetVisualEntry {
    const root = new THREE.Group();
    root.position.set(t.position.x, t.position.y, t.position.z);
    root.rotation.y = t.yaw;

    // Grounded steel tripod base
    const basePlate = new THREE.Mesh(
      this.trackGeo(new THREE.BoxGeometry(0.9, 0.08, 0.6)),
      this.standMat
    );
    basePlate.position.y = 0.04;
    basePlate.receiveShadow = true;
    root.add(basePlate);

    const hinge = new THREE.Group();
    hinge.position.y = 0.08;
    root.add(hinge);

    const pole = new THREE.Mesh(
      this.trackGeo(new THREE.BoxGeometry(0.12, 0.65, 0.12)),
      this.standMat
    );
    pole.position.y = 0.32;
    pole.castShadow = true;
    hinge.add(pole);

    const bodyMat = this.trackMat(
      new THREE.MeshStandardMaterial({ color: 0xe2e8f0, roughness: 0.65, metalness: 0.1 })
    );
    const bodyPanel = new THREE.Mesh(
      this.trackGeo(new THREE.BoxGeometry(0.62, 0.9, 0.12)),
      bodyMat
    );
    bodyPanel.position.y = 1.0;
    bodyPanel.castShadow = true;
    bodyPanel.receiveShadow = true;
    hinge.add(bodyPanel);

    // Bullseye stripe on torso
    const bullseye = new THREE.Mesh(
      this.trackGeo(new THREE.BoxGeometry(0.28, 0.28, 0.14)),
      this.trackMat(new THREE.MeshStandardMaterial({ color: 0xdc2626, roughness: 0.6 }))
    );
    bullseye.position.y = 1.08;
    hinge.add(bullseye);

    // Head target plate
    const headMat = this.trackMat(
      new THREE.MeshStandardMaterial({ color: 0xf59e0b, roughness: 0.5, metalness: 0.2 })
    );
    const headPanel = new THREE.Mesh(
      this.trackGeo(new THREE.BoxGeometry(0.3, 0.3, 0.12)),
      headMat
    );
    headPanel.position.y = 1.6;
    headPanel.castShadow = true;
    hinge.add(headPanel);

    return {
      id: t.id,
      root,
      hinge,
      bodyMat,
      headMat,
      prevHp: t.hp,
      flashTimer: 0,
      alive: t.alive,
      tiltAngle: 0,
    };
  }

  private trackGeo<T extends THREE.BufferGeometry>(g: T): T {
    this.sharedGeo.push(g);
    return g;
  }

  private trackMat<T extends THREE.Material>(m: T): T {
    this.sharedMat.push(m);
    return m;
  }

  public dispose(): void {
    this.parent.parent?.remove(this.parent);
    for (const g of this.sharedGeo) g.dispose();
    for (const m of this.sharedMat) m.dispose();
    this.entries.clear();
  }
}
