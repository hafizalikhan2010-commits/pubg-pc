import * as THREE from 'three';
import type { WeaponId } from '../../shared/types.ts';
import { WEAPON_CATALOG } from '../../shared/weapons.ts';

export interface WeaponModel {
  group: THREE.Group;
  muzzleLocalPos: THREE.Vector3;
  dispose: () => void;
}

/**
 * Builds composite procedural 3D weapon models oriented facing -Z (matching Three.js forward).
 */
export function createWeaponModel(weaponId: WeaponId): WeaponModel {
  const group = new THREE.Group();
  const geos: THREE.BufferGeometry[] = [];
  const mats: THREE.Material[] = [];

  const trackGeo = <T extends THREE.BufferGeometry>(g: T): T => {
    geos.push(g);
    return g;
  };
  const trackMat = <T extends THREE.Material>(m: T): T => {
    mats.push(m);
    return m;
  };

  const spec = WEAPON_CATALOG[weaponId];

  const matReceiver = trackMat(
    new THREE.MeshStandardMaterial({ color: spec.colorHex, roughness: 0.42, metalness: 0.65 })
  );
  const matSteel = trackMat(
    new THREE.MeshStandardMaterial({ color: 0x1d2228, roughness: 0.28, metalness: 0.85 })
  );
  const matPolymer = trackMat(
    new THREE.MeshStandardMaterial({ color: 0x1a1e22, roughness: 0.78, metalness: 0.08 })
  );
  const matAccent = trackMat(
    new THREE.MeshStandardMaterial({ color: spec.accentHex, roughness: 0.4, metalness: 0.35 })
  );

  const addPart = (
    w: number,
    h: number,
    d: number,
    x: number,
    y: number,
    z: number,
    mat: THREE.Material,
    rotX = 0
  ) => {
    const mesh = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(w, h, d)), mat);
    mesh.position.set(x, y, z);
    mesh.rotation.x = rotX;
    mesh.castShadow = true;
    group.add(mesh);
    return mesh;
  };

  const muzzleLocalPos = new THREE.Vector3(0, 0.04, -0.65);

  if (weaponId === 'kestrel_55') {
    // Assault Rifle: balanced carbine with tactical rail, angled mag, stock, red-dot optic
    addPart(0.068, 0.095, 0.34, 0, 0.02, 0.0, matReceiver); // Receiver
    addPart(0.056, 0.072, 0.24, 0, 0.025, -0.27, matPolymer); // Handguard
    addPart(0.024, 0.024, 0.3, 0, 0.032, -0.49, matSteel); // Barrel
    addPart(0.034, 0.034, 0.05, 0, 0.032, -0.65, matSteel); // Muzzle brake
    addPart(0.046, 0.08, 0.22, 0, 0.015, 0.26, matPolymer); // Buttstock
    addPart(0.044, 0.14, 0.065, 0, -0.07, 0.09, matPolymer, 0.22); // Grip
    addPart(0.038, 0.19, 0.075, 0, -0.1, -0.09, matSteel, -0.18); // Curved mag
    addPart(0.04, 0.015, 0.44, 0, 0.075, -0.08, matSteel); // Top rail
    addPart(0.046, 0.044, 0.075, 0, 0.105, 0.01, matAccent); // Compact optic housing
    muzzleLocalPos.set(0, 0.032, -0.68);
  } else if (weaponId === 'viper_9') {
    // SMG: compact PDW frame, long straight stick mag, wire stock
    addPart(0.06, 0.088, 0.26, 0, 0.02, -0.01, matReceiver);
    addPart(0.052, 0.068, 0.12, 0, 0.022, -0.18, matPolymer);
    addPart(0.022, 0.022, 0.14, 0, 0.03, -0.29, matSteel);
    addPart(0.034, 0.034, 0.09, 0, 0.03, -0.38, matAccent); // Compensator collar
    addPart(0.04, 0.055, 0.14, 0, 0.018, 0.18, matSteel); // Folding stock
    addPart(0.042, 0.13, 0.055, 0, -0.07, 0.07, matPolymer, 0.18);
    addPart(0.032, 0.22, 0.048, 0, -0.12, -0.08, matSteel, -0.06); // Long 9mm stick mag
    addPart(0.038, 0.028, 0.06, 0, 0.078, 0.0, matSteel); // Low reflex sight
    muzzleLocalPos.set(0, 0.03, -0.44);
  } else if (weaponId === 'breaker_12') {
    // Shotgun: heavy receiver, twin barrel + tube mag, pump grip, full stock
    addPart(0.078, 0.095, 0.28, 0, 0.02, 0.02, matReceiver);
    addPart(0.034, 0.034, 0.46, 0, 0.048, -0.34, matSteel); // Heavy barrel
    addPart(0.03, 0.03, 0.42, 0, 0.008, -0.32, matSteel); // Tube magazine
    addPart(0.068, 0.058, 0.18, 0, 0.008, -0.26, matPolymer); // Pump forend
    addPart(0.056, 0.095, 0.26, 0, -0.015, 0.28, matPolymer, 0.1); // Full stock
    addPart(0.05, 0.13, 0.065, 0, -0.065, 0.13, matPolymer, 0.35);
    addPart(0.08, 0.032, 0.075, 0, 0.04, -0.08, matAccent); // Side shell saddle
    muzzleLocalPos.set(0, 0.048, -0.59);
  } else {
    // Sniper Rifle: long precision barrel, heavy bolt chassis, elevated telescopic scope, bipod
    addPart(0.072, 0.092, 0.38, 0, 0.02, 0.02, matReceiver);
    addPart(0.056, 0.066, 0.32, 0, 0.015, -0.31, matPolymer); // Chassis forend
    addPart(0.026, 0.026, 0.56, 0, 0.04, -0.62, matSteel); // Long fluted barrel
    addPart(0.042, 0.036, 0.085, 0, 0.04, -0.92, matSteel); // Heavy brake
    addPart(0.05, 0.1, 0.28, 0, 0.005, 0.32, matPolymer); // Precision stock
    addPart(0.042, 0.13, 0.06, 0, -0.07, 0.13, matPolymer, 0.15);
    addPart(0.038, 0.1, 0.09, 0, -0.07, -0.05, matSteel); // Box mag
    addPart(0.036, 0.02, 0.26, 0, 0.076, -0.04, matSteel); // Scope rail
    // Telescopic optic cylinder + turret ring
    const scopeGeo = trackGeo(new THREE.CylinderGeometry(0.026, 0.032, 0.32, 12));
    scopeGeo.rotateX(Math.PI / 2);
    const scopeMesh = new THREE.Mesh(scopeGeo, matSteel);
    scopeMesh.position.set(0, 0.112, -0.04);
    group.add(scopeMesh);
    addPart(0.062, 0.022, 0.025, 0, 0.112, -0.04, matAccent);
    // Folded bipod legs under forend
    addPart(0.018, 0.018, 0.2, -0.034, -0.02, -0.38, matSteel);
    addPart(0.018, 0.018, 0.2, 0.034, -0.02, -0.38, matSteel);
    muzzleLocalPos.set(0, 0.04, -0.96);
  }

  return {
    group,
    muzzleLocalPos,
    dispose: () => {
      for (const g of geos) g.dispose();
      for (const m of mats) m.dispose();
    },
  };
}
