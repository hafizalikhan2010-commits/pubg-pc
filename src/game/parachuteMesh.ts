import * as THREE from 'three';

export interface ParachuteMesh {
  group: THREE.Group;
  setState: (dt: number, openProgress: number, moveX: number, moveZ: number) => void;
  dispose: () => void;
}

/**
 * 7-cell tactical ram-air parachute canopy with suspension lines, harness straps,
 * elastic inflation animation, and aerodynamic steer banking.
 * Mounted at player root height so lines anchor near shoulder level (y = 1.45).
 */
export function createParachuteMesh(): ParachuteMesh {
  const group = new THREE.Group();
  const pivot = new THREE.Group();
  pivot.position.set(0, 1.45, 0);
  group.add(pivot);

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

  const matAmber = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xea580c,
      roughness: 0.72,
      metalness: 0.04,
      side: THREE.DoubleSide,
    })
  );
  const matSlate = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x334155,
      roughness: 0.74,
      metalness: 0.06,
      side: THREE.DoubleSide,
    })
  );
  const matCream = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xfef3c7,
      roughness: 0.76,
      metalness: 0.02,
      side: THREE.DoubleSide,
    })
  );
  const matLine = trackMat(
    new THREE.LineBasicMaterial({ color: 0x1e293b, transparent: true, opacity: 0.85 })
  );

  const canopyGroup = new THREE.Group();
  canopyGroup.position.set(0, 3.35, 0);
  pivot.add(canopyGroup);

  // 7 curved airfoil cells creating a wide ram-air canopy
  const cellCount = 7;
  const cellWidth = 0.84;
  const chord = 2.65;
  const totalWidth = cellCount * cellWidth;

  for (let i = 0; i < cellCount; i++) {
    const u = (i - (cellCount - 1) * 0.5) / ((cellCount - 1) * 0.5); // -1..1
    const x = i * cellWidth - totalWidth * 0.5 + cellWidth * 0.5;
    const archY = Math.cos(u * 1.1) * 0.62 - 0.15;
    const bankZ = -u * 0.24;

    const mat = i === 0 || i === cellCount - 1 ? matAmber : i % 2 === 0 ? matSlate : matCream;
    const cell = new THREE.Mesh(
      trackGeo(new THREE.BoxGeometry(cellWidth - 0.04, 0.34, chord)),
      mat
    );
    cell.position.set(x, archY, 0);
    cell.rotation.z = bankZ;
    cell.castShadow = true;
    canopyGroup.add(cell);

    // Slight nose intake lip
    const intake = new THREE.Mesh(
      trackGeo(new THREE.BoxGeometry(cellWidth - 0.06, 0.22, 0.14)),
      matSlate
    );
    intake.position.set(x, archY - 0.04, -chord * 0.5 - 0.02);
    intake.rotation.z = bankZ;
    canopyGroup.add(intake);
  }

  // Stabilizer end fins
  const finGeo = trackGeo(new THREE.BoxGeometry(0.08, 0.78, chord * 0.72));
  for (const side of [-1, 1]) {
    const fin = new THREE.Mesh(finGeo, matAmber);
    fin.position.set(side * (totalWidth * 0.5 + 0.06), -0.35, 0.12);
    fin.rotation.z = side * 0.25;
    canopyGroup.add(fin);
  }

  // 10 suspension lines anchored from left/right shoulder risers up to canopy span
  const linePositions: number[] = [];
  const linePairs: Array<[number, number, number, number]> = [
    [-0.22, -2.55, 0.1, -0.85],
    [-0.22, -1.75, 0.32, -0.85],
    [-0.22, -0.85, 0.45, -0.85],
    [-0.22, -2.55, 0.1, 0.92],
    [-0.22, -0.85, 0.45, 0.92],
    [0.22, 2.55, 0.1, -0.85],
    [0.22, 1.75, 0.32, -0.85],
    [0.22, 0.85, 0.45, -0.85],
    [0.22, 2.55, 0.1, 0.92],
    [0.22, 0.85, 0.45, 0.92],
  ];

  for (const [sx, cx, cy, cz] of linePairs) {
    linePositions.push(sx, 0, 0);
    linePositions.push(cx, 3.22 + cy, cz);
  }
  const linesGeo = trackGeo(new THREE.BufferGeometry());
  linesGeo.setAttribute('position', new THREE.Float32BufferAttribute(linePositions, 3));
  const linesMesh = new THREE.LineSegments(linesGeo, matLine);
  pivot.add(linesMesh);

  let bankRoll = 0;
  let pitchTilt = 0;
  let flutterPhase = 0;

  group.visible = false;

  return {
    group,
    setState: (dt: number, openProgress: number, moveX: number, moveZ: number) => {
      if (openProgress <= 0.01) {
        group.visible = false;
        return;
      }
      group.visible = true;
      flutterPhase += dt * (4.2 + Math.abs(moveZ) * 2.5);

      // Elastic canopy pop-open curve (overshoots slightly at ~0.7 then settles)
      const clamped = Math.max(0, Math.min(1, openProgress));
      const overshoot =
        clamped < 1
          ? Math.sin(clamped * Math.PI * 0.65) * 1.12
          : 1;
      const sx = 0.22 + 0.78 * overshoot;
      const sy = 0.35 + 0.65 * Math.min(1, clamped * 1.25);
      const sz = 0.18 + 0.82 * overshoot;

      canopyGroup.scale.set(sx, sy, sz);
      canopyGroup.position.y = THREE.MathUtils.lerp(1.4, 3.35, Math.min(1, clamped * 1.15));
      linesMesh.scale.y = Math.max(0.25, Math.min(1, clamped * 1.15));

      // Banking roll/pitch driven by steering input + subtle air flutter
      const targetRoll = -moveX * 0.28 + Math.sin(flutterPhase * 0.7) * 0.025;
      const targetPitch = -moveZ * 0.2 + Math.cos(flutterPhase) * 0.02;
      bankRoll = THREE.MathUtils.damp(bankRoll, targetRoll, 5.5, dt);
      pitchTilt = THREE.MathUtils.damp(pitchTilt, targetPitch, 5.5, dt);

      pivot.rotation.z = bankRoll;
      pivot.rotation.x = pitchTilt;
    },
    dispose: () => {
      for (const g of geometries) g.dispose();
      for (const m of materials) m.dispose();
    },
  };
}
