import * as THREE from 'three';
import type { AircraftState } from '../../shared/types.ts';

export interface AircraftMesh {
  group: THREE.Group;
  update: (dt: number, state: AircraftState) => void;
  dispose: () => void;
}

/**
 * Original fictional quad-turboprop tactical transport: Suncrest C-48 Skyhawk.
 * Local -Z is nose forward; local +Z is rear cargo ramp (openable, jumpable interior).
 * Floor deck sits around local y = -1.1 to match FLIGHT_CONFIG.rampLocalOffset & interiorLocalPos.
 */
export function createAircraftMesh(metalBump?: THREE.Texture): AircraftMesh {
  const group = new THREE.Group();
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

  // Materials
  const matHull = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x525d6b,
      bumpMap: metalBump,
      bumpScale: metalBump ? 0.035 : 0,
      roughness: 0.48,
      metalness: 0.42,
    })
  );
  const matHullDark = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x2c343e,
      bumpMap: metalBump,
      bumpScale: metalBump ? 0.025 : 0,
      roughness: 0.62,
      metalness: 0.36,
    })
  );
  const matStripe = trackMat(
    new THREE.MeshStandardMaterial({ color: 0xd97706, roughness: 0.42, metalness: 0.16 })
  );
  const matDeck = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x1f252d,
      bumpMap: metalBump,
      bumpScale: metalBump ? 0.04 : 0,
      roughness: 0.85,
      metalness: 0.25,
    })
  );
  const matRib = trackMat(
    new THREE.MeshStandardMaterial({ color: 0x3b4654, roughness: 0.52, metalness: 0.52 })
  );
  const matGlass = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x0f1f2e,
      roughness: 0.12,
      metalness: 0.9,
      transparent: true,
      opacity: 0.86,
    })
  );
  const matPropDisc = trackMat(
    new THREE.MeshBasicMaterial({
      color: 0x1e293b,
      transparent: true,
      opacity: 0.32,
      side: THREE.DoubleSide,
      depthWrite: false,
    })
  );
  const matBeacon = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xef4444,
      emissive: 0xef4444,
      emissiveIntensity: 1.8,
      roughness: 0.25,
    })
  );
  const matStripLight = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xfef3c7,
      emissive: 0xf59e0b,
      emissiveIntensity: 1.4,
      roughness: 0.3,
    })
  );
  const matPortLight = trackMat(
    new THREE.MeshBasicMaterial({ color: 0xef4444 })
  );
  const matStarboardLight = trackMat(
    new THREE.MeshBasicMaterial({ color: 0x22c55e })
  );
  const matStrobe = trackMat(
    new THREE.MeshBasicMaterial({ color: 0xffffff })
  );
  const matBench = trackMat(
    new THREE.MeshStandardMaterial({ color: 0x7c2d12, roughness: 0.85, metalness: 0.08 })
  );

  // ---- HOLLOW CARGO BAY INTERIOR (so FPP cabin view looks straight down the open ramp) ----
  const bayWidth = 3.8;
  const bayHeight = 3.1;
  const bayLength = 13.6;
  const floorY = -1.1;
  const ceilY = floorY + bayHeight;

  // Deck floor
  const floor = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(bayWidth, 0.24, bayLength)),
    matDeck
  );
  floor.position.set(0, floorY - 0.12, 0.2);
  group.add(floor);

  // Raised metal deck tread strips guiding toward rear jump ramp
  for (const sx of [-1.05, 0, 1.05]) {
    const tread = new THREE.Mesh(
      trackGeo(new THREE.BoxGeometry(0.16, 0.04, bayLength - 0.6)),
      matRib
    );
    tread.position.set(sx, floorY + 0.02, 0.2);
    group.add(tread);
  }

  // Left & Right fuselage walls (double-thickness structural shell)
  const wallGeo = trackGeo(new THREE.BoxGeometry(0.32, bayHeight, bayLength));
  const leftWall = new THREE.Mesh(wallGeo, matHull);
  leftWall.position.set(-bayWidth * 0.5 - 0.12, floorY + bayHeight * 0.5, 0.2);
  group.add(leftWall);

  const rightWall = new THREE.Mesh(wallGeo, matHull);
  rightWall.position.set(bayWidth * 0.5 + 0.12, floorY + bayHeight * 0.5, 0.2);
  group.add(rightWall);

  // Tactical amber fuselage stripes outside
  const stripeGeo = trackGeo(new THREE.BoxGeometry(0.08, 0.34, bayLength - 1.2));
  const leftStripe = new THREE.Mesh(stripeGeo, matStripe);
  leftStripe.position.set(-bayWidth * 0.5 - 0.3, floorY + 1.05, 0.2);
  group.add(leftStripe);
  const rightStripe = new THREE.Mesh(stripeGeo, matStripe);
  rightStripe.position.set(bayWidth * 0.5 + 0.3, floorY + 1.05, 0.2);
  group.add(rightStripe);

  // Roof ceiling slab
  const roof = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(bayWidth + 0.56, 0.34, bayLength + 0.6)),
    matHull
  );
  roof.position.set(0, ceilY + 0.14, 0.1);
  group.add(roof);

  // Rounded outer dorsal fairing on top of fuselage
  const dorsal = new THREE.Mesh(
    trackGeo(new THREE.CylinderGeometry(1.85, 2.05, bayLength - 0.4, 10, 1, false, 0, Math.PI)),
    matHull
  );
  dorsal.rotation.set(Math.PI / 2, Math.PI / 2, 0);
  dorsal.scale.set(0.36, 1.08, 1);
  dorsal.position.set(0, ceilY + 0.26, 0.1);
  group.add(dorsal);

  // Belly fairing
  const belly = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(bayWidth + 0.18, 0.48, bayLength - 1.0)),
    matHullDark
  );
  belly.position.set(0, floorY - 0.42, 0);
  group.add(belly);

  // Interior structural ribs + side jump benches
  for (let z = -5.2; z <= 5.6; z += 2.15) {
    const ribL = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.14, bayHeight - 0.1, 0.2)), matRib);
    ribL.position.set(-bayWidth * 0.5 + 0.06, floorY + bayHeight * 0.5, z);
    group.add(ribL);
    const ribR = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.14, bayHeight - 0.1, 0.2)), matRib);
    ribR.position.set(bayWidth * 0.5 - 0.06, floorY + bayHeight * 0.5, z);
    group.add(ribR);
    const ribTop = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(bayWidth, 0.16, 0.22)), matRib);
    ribTop.position.set(0, ceilY - 0.08, z);
    group.add(ribTop);
  }

  // Troop benches running along left & right cabin walls
  const benchGeo = trackGeo(new THREE.BoxGeometry(0.48, 0.12, bayLength - 3.6));
  const leftBench = new THREE.Mesh(benchGeo, matBench);
  leftBench.position.set(-bayWidth * 0.5 + 0.34, floorY + 0.52, -0.3);
  group.add(leftBench);
  const rightBench = new THREE.Mesh(benchGeo, matBench);
  rightBench.position.set(bayWidth * 0.5 - 0.34, floorY + 0.52, -0.3);
  group.add(rightBench);

  // Overhead warm cabin light strips
  for (let z = -4.2; z <= 4.2; z += 2.8) {
    const strip = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.24, 0.08, 1.35)), matStripLight);
    strip.position.set(0, ceilY - 0.05, z);
    group.add(strip);
  }

  // Soft interior fill light so passengers see the deck clearly even at night
  const cabinLight = new THREE.PointLight(0xffcf86, 1.5, 16, 1.5);
  cabinLight.position.set(0, ceilY - 0.45, 1.8);
  group.add(cabinLight);

  // Jump status beacon above the open rear ramp (Red = hold, Green = jump!)
  const beaconHousing = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.75, 0.26, 0.36)), matHullDark);
  beaconHousing.position.set(0, ceilY - 0.22, 6.72);
  group.add(beaconHousing);
  const beaconL = new THREE.Mesh(trackGeo(new THREE.SphereGeometry(0.14, 10, 8)), matBeacon);
  beaconL.position.set(-0.2, ceilY - 0.24, 6.56);
  group.add(beaconL);
  const beaconR = new THREE.Mesh(trackGeo(new THREE.SphereGeometry(0.14, 10, 8)), matBeacon);
  beaconR.position.set(0.2, ceilY - 0.24, 6.56);
  group.add(beaconR);

  // Forward cockpit bulkhead
  const bulkhead = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(bayWidth + 0.4, bayHeight + 0.3, 0.35)),
    matHullDark
  );
  bulkhead.position.set(0, floorY + bayHeight * 0.5, -6.55);
  group.add(bulkhead);

  // Cockpit nose section (extends toward -Z)
  const noseUpper = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(3.4, 2.35, 3.6)),
    matHull
  );
  noseUpper.position.set(0, floorY + 1.25, -8.3);
  group.add(noseUpper);

  const noseCone = new THREE.Mesh(
    trackGeo(new THREE.ConeGeometry(1.75, 3.6, 10)),
    matHullDark
  );
  noseCone.rotation.x = -Math.PI / 2;
  noseCone.scale.set(1.05, 1, 0.78);
  noseCone.position.set(0, floorY + 1.05, -11.8);
  group.add(noseCone);

  // Cockpit windshield visor panes
  const windShield = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(2.9, 0.9, 1.35)),
    matGlass
  );
  windShield.rotation.x = 0.48;
  windShield.position.set(0, floorY + 2.32, -9.25);
  group.add(windShield);

  // Side landing gear sponsor pods (tucked streamlined blisters)
  const podGeo = trackGeo(new THREE.BoxGeometry(0.95, 1.05, 5.4));
  const podL = new THREE.Mesh(podGeo, matHullDark);
  podL.position.set(-bayWidth * 0.5 - 0.52, floorY + 0.2, 0.9);
  group.add(podL);
  const podR = new THREE.Mesh(podGeo, matHullDark);
  podR.position.set(bayWidth * 0.5 + 0.52, floorY + 0.2, 0.9);
  group.add(podR);

  // ---- ANIMATED REAR CARGO RAMP ----
  const rampPivot = new THREE.Group();
  rampPivot.position.set(0, floorY, 6.95);
  group.add(rampPivot);

  const rampSlab = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(bayWidth - 0.12, 0.24, 3.9)),
    matDeck
  );
  rampSlab.position.set(0, -0.05, 1.95);
  rampPivot.add(rampSlab);

  const rampStripe = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(bayWidth - 0.6, 0.05, 0.35)),
    matStripe
  );
  rampStripe.position.set(0, 0.09, 3.55);
  rampPivot.add(rampStripe);

  // Rear upper tail cone curving above the cargo ramp opening
  const tailBoom = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(3.4, 1.65, 7.2)),
    matHull
  );
  tailBoom.rotation.x = 0.18;
  tailBoom.position.set(0, ceilY + 0.45, 9.6);
  group.add(tailBoom);

  const tailTip = new THREE.Mesh(
    trackGeo(new THREE.ConeGeometry(1.4, 4.2, 8)),
    matHullDark
  );
  tailTip.rotation.x = Math.PI / 2;
  tailTip.position.set(0, ceilY + 1.15, 15.0);
  group.add(tailTip);

  // ---- HIGH SWEPT WING & 4 TURBOPROP NACELLES ----
  const wingSpan = 34;
  const mainWing = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(wingSpan, 0.44, 4.1)),
    matHull
  );
  mainWing.position.set(0, ceilY + 0.45, -1.2);
  group.add(mainWing);

  // Amber wingtips
  for (const side of [-1, 1]) {
    const tip = new THREE.Mesh(
      trackGeo(new THREE.BoxGeometry(1.6, 0.36, 3.1)),
      matStripe
    );
    tip.position.set(side * (wingSpan * 0.5 + 0.55), ceilY + 0.48, -0.95);
    group.add(tip);

    // Winglets
    const winglet = new THREE.Mesh(
      trackGeo(new THREE.BoxGeometry(0.18, 2.0, 1.8)),
      matHullDark
    );
    winglet.position.set(side * (wingSpan * 0.5 + 1.25), ceilY + 1.3, -0.75);
    winglet.rotation.z = side * -0.18;
    group.add(winglet);

    // Navigation light (Port = Red, Starboard = Green)
    const navLight = new THREE.Mesh(
      trackGeo(new THREE.SphereGeometry(0.2, 8, 8)),
      side < 0 ? matPortLight : matStarboardLight
    );
    navLight.position.set(side * (wingSpan * 0.5 + 1.32), ceilY + 2.25, -0.8);
    group.add(navLight);
  }

  // 4 turboprop engines + spinning propeller hubs
  const propPivots: THREE.Group[] = [];
  const engineXs = [-11.4, -6.2, 6.2, 11.4];
  for (const ex of engineXs) {
    const nacelle = new THREE.Mesh(
      trackGeo(new THREE.CylinderGeometry(0.58, 0.68, 4.2, 10)),
      matHullDark
    );
    nacelle.rotation.x = Math.PI / 2;
    nacelle.position.set(ex, ceilY - 0.1, -2.4);
    group.add(nacelle);

    const noseCap = new THREE.Mesh(
      trackGeo(new THREE.ConeGeometry(0.42, 0.9, 8)),
      matStripe
    );
    noseCap.rotation.x = -Math.PI / 2;
    noseCap.position.set(ex, ceilY - 0.1, -4.8);
    group.add(noseCap);

    const propPivot = new THREE.Group();
    propPivot.position.set(ex, ceilY - 0.1, -4.55);

    // Translucent spin disc
    const disc = new THREE.Mesh(trackGeo(new THREE.CircleGeometry(1.95, 16)), matPropDisc);
    propPivot.add(disc);

    // 4 blades
    const bladeGeo = trackGeo(new THREE.BoxGeometry(0.22, 3.85, 0.08));
    for (let b = 0; b < 2; b++) {
      const blade = new THREE.Mesh(bladeGeo, matRib);
      blade.rotation.z = (b * Math.PI) / 2;
      propPivot.add(blade);
    }

    group.add(propPivot);
    propPivots.push(propPivot);
  }

  // ---- HIGH T-TAIL ----
  const vTail = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(0.52, 6.8, 4.2)),
    matHull
  );
  vTail.position.set(0, ceilY + 4.05, 12.1);
  vTail.rotation.x = 0.24;
  group.add(vTail);

  const vTailStripe = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(0.56, 1.0, 3.4)),
    matStripe
  );
  vTailStripe.position.set(0, ceilY + 6.4, 12.6);
  vTailStripe.rotation.x = 0.24;
  group.add(vTailStripe);

  const hTail = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(12.2, 0.34, 2.8)),
    matHull
  );
  hTail.position.set(0, ceilY + 7.25, 12.9);
  group.add(hTail);

  const strobe = new THREE.Mesh(
    trackGeo(new THREE.SphereGeometry(0.24, 8, 8)),
    matStrobe
  );
  strobe.position.set(0, ceilY + 7.62, 13.4);
  group.add(strobe);

  let rampAngle = 0;
  let strobeTimer = 0;
  let lastCanJump = false;

  return {
    group,
    update: (dt: number, state: AircraftState) => {
      group.visible = state.active;
      if (!state.active) return;

      group.position.set(state.position.x, state.position.y, state.position.z);
      group.rotation.y = state.yaw;

      // Subtle atmospheric cruise roll/pitch banking feel
      strobeTimer += dt;
      group.rotation.z = Math.sin(strobeTimer * 0.55) * 0.018;
      group.rotation.x = Math.sin(strobeTimer * 0.42) * 0.008;

      // Spin all 4 turboprops rapidly
      for (let i = 0; i < propPivots.length; i++) {
        propPivots[i].rotation.z += dt * (24 + i * 0.6) * (i % 2 === 0 ? 1 : -1);
      }

      // Smoothly hinge rear cargo ramp open (-0.5 rad = sloped downward, +0.9 rad = closed flush)
      const targetRamp = state.rampOpen ? 0.38 : -1.05;
      rampAngle = THREE.MathUtils.damp(rampAngle, targetRamp, 4.5, dt);
      rampPivot.rotation.x = rampAngle;

      // Switch jump beacon Green when jump zone is active, Red otherwise
      const canJump = state.rampOpen;
      if (canJump !== lastCanJump) {
        lastCanJump = canJump;
        const hex = canJump ? 0x22c55e : 0xef4444;
        matBeacon.color.setHex(hex);
        matBeacon.emissive.setHex(hex);
      }

      // Aviation strobe blink
      strobe.visible = Math.sin(strobeTimer * 6.5) > 0.85;
    },
    dispose: () => {
      for (const g of geometries) g.dispose();
      for (const m of materials) m.dispose();
    },
  };
}
