import * as THREE from 'three';
import { ITEM_CATALOG, isAmmoItem, isWeaponItem } from '../../shared/items.ts';
import type { InventoryItemKind, WorldItem } from '../../shared/types.ts';
import { createWeaponModel, type WeaponModel } from './weaponMeshes.ts';

interface ItemVisualEntry {
  id: string;
  kind: InventoryItemKind;
  group: THREE.Group;
  ringMesh: THREE.Mesh;
  weaponModel?: WeaponModel;
  baseY: number;
  phase: number;
}

export class WorldItemsRenderer {
  private parentGroup = new THREE.Group();
  private entries = new Map<string, ItemVisualEntry>();
  private sharedGeo: THREE.BufferGeometry[] = [];
  private sharedMat: THREE.Material[] = [];

  private ringGeo: THREE.RingGeometry;
  private ringMat: THREE.MeshBasicMaterial;
  private ringWeaponMat: THREE.MeshBasicMaterial;
  private ringHighlightMat: THREE.MeshBasicMaterial;

  constructor(scene: THREE.Scene) {
    scene.add(this.parentGroup);

    this.ringGeo = new THREE.RingGeometry(0.4, 0.5, 24);
    this.ringGeo.rotateX(-Math.PI / 2);
    this.sharedGeo.push(this.ringGeo);

    this.ringMat = new THREE.MeshBasicMaterial({
      color: 0xe2e8f0,
      transparent: true,
      opacity: 0.4,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    this.ringWeaponMat = new THREE.MeshBasicMaterial({
      color: 0x38bdf8,
      transparent: true,
      opacity: 0.55,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    this.ringHighlightMat = new THREE.MeshBasicMaterial({
      color: 0xf59e0b,
      transparent: true,
      opacity: 0.95,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    this.sharedMat.push(this.ringMat, this.ringWeaponMat, this.ringHighlightMat);
  }

  public sync(items: WorldItem[]): void {
    const activeIds = new Set<string>();
    for (const item of items) {
      activeIds.add(item.id);
      if (!this.entries.has(item.id)) {
        const entry = this.createItemVisual(item);
        this.entries.set(item.id, entry);
        this.parentGroup.add(entry.group);
      }
    }

    for (const [id, entry] of this.entries.entries()) {
      if (!activeIds.has(id)) {
        this.parentGroup.remove(entry.group);
        entry.weaponModel?.dispose();
        this.entries.delete(id);
      }
    }
  }

  public update(
    dt: number,
    nearbyItemId: string | null,
    camPos?: { x: number; z: number }
  ): void {
    const cullDistSq = 90 * 90;
    for (const entry of this.entries.values()) {
      if (camPos) {
        const dx = entry.group.position.x - camPos.x;
        const dz = entry.group.position.z - camPos.z;
        const visible = dx * dx + dz * dz <= cullDistSq;
        entry.group.visible = visible;
        if (!visible) continue;
      }
      entry.phase += dt * 2.2;
      const itemMesh = entry.group.children[1];
      if (itemMesh) {
        const baseH = isWeaponItem(entry.kind) ? 0.42 : 0.28;
        itemMesh.position.y = baseH + Math.sin(entry.phase) * 0.05;
        itemMesh.rotation.y += dt * (isWeaponItem(entry.kind) ? 0.85 : 1.1);
      }
      entry.ringMesh.material =
        entry.id === nearbyItemId
          ? this.ringHighlightMat
          : isWeaponItem(entry.kind)
            ? this.ringWeaponMat
            : this.ringMat;
    }
  }

  private createItemVisual(item: WorldItem): ItemVisualEntry {
    const group = new THREE.Group();
    group.position.set(item.position.x, item.position.y, item.position.z);

    const ringMesh = new THREE.Mesh(
      this.ringGeo,
      isWeaponItem(item.kind) ? this.ringWeaponMat : this.ringMat
    );
    ringMesh.position.y = 0.03;
    if (isWeaponItem(item.kind)) {
      ringMesh.scale.setScalar(1.35);
    }
    group.add(ringMesh);

    const meshGroup = new THREE.Group();
    meshGroup.position.y = isWeaponItem(item.kind) ? 0.42 : 0.28;
    const meta = ITEM_CATALOG[item.kind];
    let weaponModel: WeaponModel | undefined;

    if (isWeaponItem(item.kind)) {
      weaponModel = createWeaponModel(item.kind);
      weaponModel.group.scale.setScalar(1.15);
      weaponModel.group.rotation.z = -0.18;
      meshGroup.add(weaponModel.group);
    } else if (isAmmoItem(item.kind)) {
      const box = new THREE.Mesh(
        this.trackGeo(new THREE.BoxGeometry(0.36, 0.18, 0.26)),
        this.trackMat(
          new THREE.MeshStandardMaterial({
            color: meta.colorHex,
            roughness: 0.48,
            metalness: 0.32,
          })
        )
      );
      const band = new THREE.Mesh(
        this.trackGeo(new THREE.BoxGeometry(0.37, 0.045, 0.27)),
        this.trackMat(new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.5 }))
      );
      band.position.y = 0.03;
      box.castShadow = true;
      meshGroup.add(box, band);
    } else if (item.kind === 'first_aid') {
      const box = new THREE.Mesh(
        this.trackGeo(new THREE.BoxGeometry(0.42, 0.2, 0.32)),
        this.trackMat(new THREE.MeshStandardMaterial({ color: 0xdc2626, roughness: 0.45, metalness: 0.15 }))
      );
      const cross1 = new THREE.Mesh(
        this.trackGeo(new THREE.BoxGeometry(0.18, 0.22, 0.06)),
        this.trackMat(new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.5 }))
      );
      const cross2 = new THREE.Mesh(
        this.trackGeo(new THREE.BoxGeometry(0.06, 0.22, 0.18)),
        this.trackMat(new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.5 }))
      );
      box.castShadow = true;
      meshGroup.add(box, cross1, cross2);
    } else if (item.kind === 'energy_drink') {
      const can = new THREE.Mesh(
        this.trackGeo(new THREE.CylinderGeometry(0.1, 0.1, 0.32, 12)),
        this.trackMat(new THREE.MeshStandardMaterial({ color: 0x0284c7, roughness: 0.25, metalness: 0.72 }))
      );
      const lid = new THREE.Mesh(
        this.trackGeo(new THREE.CylinderGeometry(0.09, 0.1, 0.04, 12)),
        this.trackMat(new THREE.MeshStandardMaterial({ color: 0xe2e8f0, roughness: 0.2, metalness: 0.85 }))
      );
      lid.position.y = 0.17;
      can.castShadow = true;
      meshGroup.add(can, lid);
    } else if (item.kind === 'bandage') {
      const roll = new THREE.Mesh(
        this.trackGeo(new THREE.CylinderGeometry(0.14, 0.14, 0.18, 12)),
        this.trackMat(new THREE.MeshStandardMaterial({ color: 0xf1f5f9, roughness: 0.85, metalness: 0.02 }))
      );
      const stripe = new THREE.Mesh(
        this.trackGeo(new THREE.CylinderGeometry(0.145, 0.145, 0.05, 12)),
        this.trackMat(new THREE.MeshStandardMaterial({ color: 0xef4444, roughness: 0.6 }))
      );
      roll.rotation.z = Math.PI / 2;
      stripe.rotation.z = Math.PI / 2;
      roll.castShadow = true;
      meshGroup.add(roll, stripe);
    } else if (item.kind === 'armor_plate') {
      const plate = new THREE.Mesh(
        this.trackGeo(new THREE.BoxGeometry(0.34, 0.4, 0.09)),
        this.trackMat(new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.38, metalness: 0.78 }))
      );
      plate.rotation.x = -0.35;
      plate.castShadow = true;
      meshGroup.add(plate);
    } else {
      const body = new THREE.Mesh(
        this.trackGeo(new THREE.BoxGeometry(0.32, 0.22, 0.26)),
        this.trackMat(
          new THREE.MeshStandardMaterial({
            color: meta.colorHex,
            roughness: 0.55,
            metalness: 0.22,
          })
        )
      );
      body.castShadow = true;
      meshGroup.add(body);
    }

    group.add(meshGroup);
    return {
      id: item.id,
      kind: item.kind,
      group,
      ringMesh,
      weaponModel,
      baseY: item.position.y,
      phase: Math.random() * Math.PI * 2,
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
    for (const entry of this.entries.values()) {
      entry.weaponModel?.dispose();
    }
    this.parentGroup.parent?.remove(this.parentGroup);
    for (const g of this.sharedGeo) g.dispose();
    for (const m of this.sharedMat) m.dispose();
    this.entries.clear();
  }
}
