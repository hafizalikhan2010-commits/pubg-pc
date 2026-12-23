import * as THREE from 'three';
import type { CharacterAppearance, WeaponId } from '../../shared/types.ts';
import { createWeaponModel, type WeaponModel } from './weaponMeshes.ts';

export interface CharacterCombatAnimState {
  hasWeapon: boolean;
  aiming: boolean;
  reloading: boolean;
  reloadProgress: number;
  equipProgress: number;
  recoilKick: number;
}

export interface CharacterRig {
  root: THREE.Group;
  bodyPivot: THREE.Group;
  headGroup: THREE.Group;
  leftLeg: THREE.Group;
  rightLeg: THREE.Group;
  leftArm: THREE.Group;
  rightArm: THREE.Group;
  torsoGroup: THREE.Group;
  setFppLocalHidden: (hidden: boolean) => void;
  setEquippedWeapon: (weaponId: WeaponId | null) => void;
  triggerActionAnim: () => void;
  updateAnimation: (
    dt: number,
    horizontalSpeed: number,
    grounded: boolean,
    crouching: boolean,
    pitch: number,
    combat?: CharacterCombatAnimState
  ) => void;
  dispose: () => void;
}

/**
 * Builds a composite 10-part tactical survivor character with weapon hold mount
 * and combat animations (idle hold, aim/ADS, recoil kick, reload, weapon switch).
 */
export function createCharacterRig(
  accentHex: string,
  appearance?: CharacterAppearance
): CharacterRig {
  const root = new THREE.Group();
  const bodyPivot = new THREE.Group();
  root.add(bodyPivot);

  const geometries: THREE.BufferGeometry[] = [];
  const materials: THREE.Material[] = [];

  const trackGeo = <T extends THREE.BufferGeometry>(g: T): T => {
    geometries.push(g);
    return g;
  };
  const trackMat = <T extends THREE.Material>(m: T): T => {
    materials.push(m);
    return m;
  };

  const matFatigues = trackMat(
    new THREE.MeshStandardMaterial({
      color: appearance?.fatigues ?? 0x3b443b,
      roughness: 0.88,
      metalness: 0.04,
    })
  );
  const matVest = trackMat(
    new THREE.MeshStandardMaterial({
      color: appearance?.vest ?? 0x262b30,
      roughness: 0.62,
      metalness: 0.18,
    })
  );
  const matBoots = trackMat(
    new THREE.MeshStandardMaterial({ color: 0x1b1d20, roughness: 0.5, metalness: 0.15 })
  );
  const matSkin = trackMat(
    new THREE.MeshStandardMaterial({ color: 0xc99c7c, roughness: 0.72, metalness: 0.02 })
  );
  const matHelmet = trackMat(
    new THREE.MeshStandardMaterial({
      color: appearance?.helmet ?? 0x333b42,
      roughness: 0.34,
      metalness: 0.52,
    })
  );
  const matVisor = trackMat(
    new THREE.MeshStandardMaterial({ color: 0x101820, roughness: 0.12, metalness: 0.88 })
  );
  const matAccent = trackMat(
    new THREE.MeshStandardMaterial({ color: accentHex, roughness: 0.45, metalness: 0.25 })
  );

  const shadowGeo = trackGeo(new THREE.CircleGeometry(0.42, 16));
  shadowGeo.rotateX(-Math.PI / 2);
  const shadowMat = trackMat(
    new THREE.MeshBasicMaterial({
      color: 0x000000,
      transparent: true,
      opacity: 0.28,
      depthWrite: false,
    })
  );
  const contactShadow = new THREE.Mesh(shadowGeo, shadowMat);
  contactShadow.position.y = 0.02;
  root.add(contactShadow);

  const makeLeg = (xOffset: number) => {
    const legPivot = new THREE.Group();
    legPivot.position.set(xOffset, 0.86, 0);

    const thigh = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.2, 0.66, 0.22)), matFatigues);
    thigh.position.y = -0.34;
    thigh.castShadow = true;
    legPivot.add(thigh);

    const boot = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.21, 0.2, 0.28)), matBoots);
    boot.position.set(0, -0.76, -0.03);
    boot.castShadow = true;
    legPivot.add(boot);

    return legPivot;
  };

  const leftLeg = makeLeg(-0.14);
  const rightLeg = makeLeg(0.14);
  bodyPivot.add(leftLeg, rightLeg);

  const torsoGroup = new THREE.Group();
  torsoGroup.position.y = 0.86;
  bodyPivot.add(torsoGroup);

  const pelvis = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.46, 0.14, 0.26)), matVest);
  pelvis.position.y = 0.05;
  pelvis.castShadow = true;
  torsoGroup.add(pelvis);

  const chest = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.48, 0.48, 0.28)), matVest);
  chest.position.y = 0.34;
  chest.castShadow = true;
  torsoGroup.add(chest);

  const backpack = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.34, 0.4, 0.18)), matFatigues);
  backpack.position.set(0, 0.34, 0.22);
  backpack.castShadow = true;
  torsoGroup.add(backpack);

  const chestPatch = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.26, 0.07, 0.31)), matAccent);
  chestPatch.position.set(0, 0.42, 0);
  torsoGroup.add(chestPatch);

  const makeArm = (xOffset: number) => {
    const armPivot = new THREE.Group();
    armPivot.position.set(xOffset, 0.52, 0);

    const sleeve = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.15, 0.44, 0.16)), matFatigues);
    sleeve.position.y = -0.2;
    sleeve.castShadow = true;
    armPivot.add(sleeve);

    const glove = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.13, 0.16, 0.14)), matBoots);
    glove.position.y = -0.48;
    glove.castShadow = true;
    armPivot.add(glove);

    return armPivot;
  };

  const leftArm = makeArm(-0.33);
  const rightArm = makeArm(0.33);
  torsoGroup.add(leftArm, rightArm);

  // Weapon mount attached to torso right shoulder (rotates smoothly with aim/recoil/reload)
  const weaponMount = new THREE.Group();
  weaponMount.position.set(0.22, 0.34, -0.34);
  torsoGroup.add(weaponMount);

  let activeWeaponId: WeaponId | null = null;
  let activeWeaponModel: WeaponModel | null = null;

  const setEquippedWeapon = (weaponId: WeaponId | null) => {
    if (weaponId === activeWeaponId) return;
    if (activeWeaponModel) {
      weaponMount.remove(activeWeaponModel.group);
      activeWeaponModel.dispose();
      activeWeaponModel = null;
    }
    activeWeaponId = weaponId;
    if (weaponId) {
      activeWeaponModel = createWeaponModel(weaponId);
      weaponMount.add(activeWeaponModel.group);
    }
  };

  const headGroup = new THREE.Group();
  headGroup.position.set(0, 0.62, 0);
  torsoGroup.add(headGroup);

  const head = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.25, 0.27, 0.25)), matSkin);
  head.position.y = 0.15;
  head.castShadow = true;
  headGroup.add(head);

  const helmetShell = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.31, 0.17, 0.32)), matHelmet);
  helmetShell.position.set(0, 0.26, 0.01);
  helmetShell.castShadow = true;
  headGroup.add(helmetShell);

  const visor = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.24, 0.08, 0.06)), matVisor);
  visor.position.set(0, 0.18, -0.14);
  headGroup.add(visor);

  const helmetBand = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.32, 0.035, 0.33)), matAccent);
  helmetBand.position.set(0, 0.23, 0.01);
  headGroup.add(helmetBand);

  let stridePhase = 0;
  let idleTime = 0;
  let crouchBlend = 0;
  let actionTimer = 0;
  let adsBlend = 0;

  return {
    root,
    bodyPivot,
    headGroup,
    leftLeg,
    rightLeg,
    leftArm,
    rightArm,
    torsoGroup,
    setFppLocalHidden: (hidden: boolean) => {
      bodyPivot.visible = !hidden;
    },
    setEquippedWeapon,
    triggerActionAnim: () => {
      actionTimer = 0.32;
    },
    updateAnimation: (dt, horizontalSpeed, grounded, crouching, pitch, combat) => {
      idleTime += dt;
      if (actionTimer > 0) {
        actionTimer = Math.max(0, actionTimer - dt);
      }

      const targetCrouch = crouching ? 1 : 0;
      crouchBlend = THREE.MathUtils.damp(crouchBlend, targetCrouch, 14, dt);

      const breatheY = horizontalSpeed < 0.2 ? Math.sin(idleTime * 2.3) * 0.015 : 0;
      bodyPivot.position.y = -0.32 * crouchBlend + breatheY;
      torsoGroup.rotation.x = -0.22 * crouchBlend;
      headGroup.rotation.x = THREE.MathUtils.clamp(pitch * 0.55, -0.5, 0.5);

      const actionArmLift = actionTimer > 0 ? Math.sin((actionTimer / 0.32) * Math.PI) * 1.15 : 0;

      // Leg locomotion
      if (!grounded) {
        leftLeg.rotation.x = THREE.MathUtils.damp(leftLeg.rotation.x, 0.35, 10, dt);
        rightLeg.rotation.x = THREE.MathUtils.damp(rightLeg.rotation.x, -0.25, 10, dt);
      } else if (horizontalSpeed > 0.25) {
        const freq = horizontalSpeed > 6.5 ? 12.2 : crouching ? 7.0 : 8.5;
        stridePhase += dt * freq;
        const amp = Math.min(0.72, horizontalSpeed * 0.095);
        leftLeg.rotation.x = Math.sin(stridePhase) * amp;
        rightLeg.rotation.x = -Math.sin(stridePhase) * amp;
      } else {
        leftLeg.rotation.x = THREE.MathUtils.damp(leftLeg.rotation.x, 0, 12, dt);
        rightLeg.rotation.x = THREE.MathUtils.damp(rightLeg.rotation.x, 0, 12, dt);
      }

      // Upper body / arm combat animations
      if (combat?.hasWeapon && activeWeaponModel) {
        const targetAds = combat.aiming ? 1 : 0;
        adsBlend = THREE.MathUtils.damp(adsBlend, targetAds, 16, dt);

        const reloadDip = combat.reloading
          ? Math.sin(combat.reloadProgress * Math.PI) * 0.72
          : 0;
        const equipDip = combat.equipProgress < 1 ? (1 - combat.equipProgress) * 0.85 : 0;
        const recoil = combat.recoilKick;

        const armAimPitch = 1.28 + adsBlend * 0.26 + pitch * 0.55 + recoil * 0.14 - reloadDip - equipDip;
        rightArm.rotation.x = THREE.MathUtils.damp(rightArm.rotation.x, armAimPitch, 20, dt);
        leftArm.rotation.x = THREE.MathUtils.damp(leftArm.rotation.x, armAimPitch - 0.12, 20, dt);
        leftArm.rotation.y = THREE.MathUtils.damp(leftArm.rotation.y, 0.38, 16, dt);

        weaponMount.position.set(
          THREE.MathUtils.lerp(0.24, 0.14, adsBlend),
          THREE.MathUtils.lerp(0.32, 0.48, adsBlend) - reloadDip * 0.12 - equipDip * 0.18,
          THREE.MathUtils.lerp(-0.34, -0.39, adsBlend) + recoil * 0.08
        );
        weaponMount.rotation.set(
          pitch * 0.65 + recoil * 0.18 - reloadDip * 0.6 - equipDip * 0.8,
          0,
          reloadDip * 0.35
        );
      } else {
        leftArm.rotation.y = THREE.MathUtils.damp(leftArm.rotation.y, 0, 12, dt);
        if (!grounded) {
          leftArm.rotation.x = THREE.MathUtils.damp(leftArm.rotation.x, -0.4, 10, dt);
          rightArm.rotation.x = THREE.MathUtils.damp(rightArm.rotation.x, 0.35 + actionArmLift, 10, dt);
        } else if (horizontalSpeed > 0.25) {
          const amp = Math.min(0.72, horizontalSpeed * 0.095);
          leftArm.rotation.x = -Math.sin(stridePhase) * amp * 0.85;
          rightArm.rotation.x = Math.sin(stridePhase) * amp * 0.85 + actionArmLift;
        } else {
          leftArm.rotation.x = THREE.MathUtils.damp(leftArm.rotation.x, Math.sin(idleTime * 2.3) * 0.03, 12, dt);
          rightArm.rotation.x = THREE.MathUtils.damp(
            rightArm.rotation.x,
            -Math.sin(idleTime * 2.3) * 0.03 + actionArmLift,
            12,
            dt
          );
        }
      }
    },
    dispose: () => {
      activeWeaponModel?.dispose();
      for (const g of geometries) g.dispose();
      for (const m of materials) m.dispose();
    },
  };
}
