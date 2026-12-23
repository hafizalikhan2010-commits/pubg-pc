import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import type { GraphicsConfig } from '../../shared/graphicsPresets.ts';
import {
  TEST_ARENA_OBSTACLES,
  TEST_HAZARD_PAD,
  WORLD_CONFIG,
  getGroundHeightAt,
  type StaticBoxObstacle,
} from '../../shared/worldConfig.ts';
import type { WorldMaterials } from './materials.ts';

export interface BuiltWorld {
  group: THREE.Group;
  sunLight: THREE.DirectionalLight;
  hemiLight: THREE.HemisphereLight;
  cameraCollisionMeshes: THREE.Object3D[];
  applyGraphicsConfig: (config: GraphicsConfig, isSoftwareGl: boolean) => void;
  dispose: () => void;
}

function deterministicRand(seed: number): number {
  const x = Math.sin(seed * 127.1 + 311.7) * 43758.5453123;
  return x - Math.floor(x);
}

function isNearObstacle(x: number, z: number, margin = 3.2): boolean {
  for (const obs of TEST_ARENA_OBSTACLES) {
    const dx = Math.abs(x - obs.x);
    const dz = Math.abs(z - obs.z);
    if (dx < obs.width * 0.5 + margin && dz < obs.depth * 0.5 + margin) {
      return true;
    }
  }
  return Math.hypot(x, z) < 11; // keep central spawn plaza clear
}

export function buildTestEnvironment(
  scene: THREE.Scene,
  renderer: THREE.WebGLRenderer,
  materials: WorldMaterials,
  initialConfig: GraphicsConfig,
  isSoftwareGl: boolean
): BuiltWorld {
  const group = new THREE.Group();
  scene.add(group);

  const geometries: THREE.BufferGeometry[] = [];
  const trackGeo = <T extends THREE.BufferGeometry>(g: T): T => {
    geometries.push(g);
    return g;
  };

  // Studio environment IBL for metallic containers, visors, and water
  const pmremGenerator = new THREE.PMREMGenerator(renderer);
  const envTex = pmremGenerator.fromScene(new RoomEnvironment(), 0.04).texture;
  scene.environment = envTex;
  pmremGenerator.dispose();

  // Suncrest coastal morning atmosphere & horizon-matched fog
  const skyColor = new THREE.Color(0xc5d9e6);
  scene.background = skyColor;
  scene.fog = new THREE.Fog(0xc5d9e6, initialConfig.fogNear, initialConfig.fogFar);

  // 3-point outdoor daylight rig
  const hemiLight = new THREE.HemisphereLight(0xcbe4f9, 0x5c5340, 0.72);
  hemiLight.position.set(0, 50, 0);
  group.add(hemiLight);

  const sunLight = new THREE.DirectionalLight(0xfff1d6, 1.85);
  sunLight.position.set(48, 68, 36);
  sunLight.castShadow = !isSoftwareGl && initialConfig.shadowsEnabled;
  sunLight.shadow.mapSize.set(initialConfig.shadowMapSize, initialConfig.shadowMapSize);
  const d = 52;
  sunLight.shadow.camera.left = -d;
  sunLight.shadow.camera.right = d;
  sunLight.shadow.camera.top = d;
  sunLight.shadow.camera.bottom = -d;
  sunLight.shadow.camera.near = 5;
  sunLight.shadow.camera.far = 180;
  sunLight.shadow.bias = -0.0005;
  sunLight.shadow.normalBias = 0.025;
  group.add(sunLight);
  group.add(sunLight.target);

  const rimLight = new THREE.DirectionalLight(0x9bc4e8, 0.45);
  rimLight.position.set(-45, 25, -40);
  group.add(rimLight);

  const cameraCollisionMeshes: THREE.Object3D[] = [];

  // 1. Sculpted Coastal Island Terrain
  const terrainGeo = trackGeo(
    new THREE.PlaneGeometry(
      WORLD_CONFIG.terrainSize,
      WORLD_CONFIG.terrainSize,
      WORLD_CONFIG.terrainSegments,
      WORLD_CONFIG.terrainSegments
    )
  );
  terrainGeo.rotateX(-Math.PI / 2);

  const posAttr = terrainGeo.attributes.position as THREE.BufferAttribute;
  const colors = new Float32Array(posAttr.count * 3);
  const colorSand = new THREE.Color(0xcab993);
  const colorGrass = new THREE.Color(0x919e66);
  const colorPlaza = new THREE.Color(0xa6a496);
  const colorSlope = new THREE.Color(0x7c766c);
  const tmpColor = new THREE.Color();

  for (let i = 0; i < posAttr.count; i++) {
    const x = posAttr.getX(i);
    const z = posAttr.getZ(i);
    const y = getGroundHeightAt(x, z);
    posAttr.setY(i, y);

    const dist = Math.hypot(x, z);
    if (y < WORLD_CONFIG.waterLevel + 1.0) {
      tmpColor.copy(colorSand);
    } else if (dist < 13) {
      tmpColor.copy(colorPlaza);
    } else {
      const hdx = getGroundHeightAt(x + 1, z) - y;
      const hdz = getGroundHeightAt(x, z + 1) - y;
      const slope = Math.hypot(hdx, hdz);
      if (slope > 0.34) {
        tmpColor.copy(colorSlope);
      } else {
        tmpColor.copy(colorGrass);
      }
    }
    colors[i * 3] = tmpColor.r;
    colors[i * 3 + 1] = tmpColor.g;
    colors[i * 3 + 2] = tmpColor.b;
  }
  terrainGeo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  terrainGeo.computeVertexNormals();

  const terrainMesh = new THREE.Mesh(terrainGeo, materials.terrain);
  terrainMesh.receiveShadow = true;
  group.add(terrainMesh);
  cameraCollisionMeshes.push(terrainMesh);

  // 2. Surrounding Coastal Sea Plane (extends well into horizon fog)
  const waterGeo = trackGeo(new THREE.PlaneGeometry(520, 520, 1, 1));
  waterGeo.rotateX(-Math.PI / 2);
  const waterMesh = new THREE.Mesh(waterGeo, materials.water);
  waterMesh.position.y = WORLD_CONFIG.waterLevel;
  waterMesh.receiveShadow = false;
  group.add(waterMesh);

  // Central Plaza Tactical Perimeter Ring (non-colliding ground marking, offset +0.025m)
  const plazaRingGeo = trackGeo(new THREE.RingGeometry(10.6, 11.1, 48));
  plazaRingGeo.rotateX(-Math.PI / 2);
  const plazaRingMat = new THREE.MeshStandardMaterial({
    color: 0xd9a441,
    roughness: 0.75,
    metalness: 0.1,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -1,
  });
  const plazaRing = new THREE.Mesh(plazaRingGeo, plazaRingMat);
  plazaRing.position.y = getGroundHeightAt(0, 0) + 0.025;
  plazaRing.receiveShadow = true;
  group.add(plazaRing);

  // 3. Composite Procedural Test Structures from shared TEST_ARENA_OBSTACLES
  const buildObstacleVisual = (obs: StaticBoxObstacle) => {
    const baseY =
      obs.absoluteY !== undefined
        ? obs.absoluteY
        : getGroundHeightAt(obs.x, obs.z) + (obs.yOffset ?? 0);

    const objGroup = new THREE.Group();
    objGroup.position.set(obs.x, baseY, obs.z);
    objGroup.rotation.order = 'YXZ';
    objGroup.rotation.y = obs.rotY;
    objGroup.rotation.x = obs.rotX ?? 0;

    if (
      obs.kind === 'container_olive' ||
      obs.kind === 'container_rust' ||
      obs.kind === 'container_slate'
    ) {
      const shellMat =
        obs.kind === 'container_olive'
          ? materials.containerOlive
          : obs.kind === 'container_rust'
            ? materials.containerRust
            : materials.containerSlate;

      // Primary hull
      const hull = new THREE.Mesh(
        trackGeo(new THREE.BoxGeometry(obs.width - 0.12, obs.height - 0.14, obs.depth - 0.12)),
        shellMat
      );
      hull.position.y = obs.height * 0.5;
      hull.castShadow = true;
      hull.receiveShadow = true;
      objGroup.add(hull);
      cameraCollisionMeshes.push(hull);

      // Steel structural corner posts & roof rails (roughness/metalness contrast)
      const railTop = new THREE.Mesh(
        trackGeo(new THREE.BoxGeometry(obs.width, 0.14, obs.depth)),
        materials.metalFrame
      );
      railTop.position.y = obs.height - 0.07;
      railTop.castShadow = true;
      objGroup.add(railTop);

      const railBot = new THREE.Mesh(
        trackGeo(new THREE.BoxGeometry(obs.width, 0.12, obs.depth)),
        materials.metalFrame
      );
      railBot.position.y = 0.06;
      objGroup.add(railBot);

      // End cargo doors + locking bars
      const doorFrame = new THREE.Mesh(
        trackGeo(new THREE.BoxGeometry(0.14, obs.height - 0.24, obs.depth - 0.26)),
        materials.metalFrame
      );
      doorFrame.position.set(obs.width * 0.5 - 0.04, obs.height * 0.5, 0);
      objGroup.add(doorFrame);
    } else if (obs.kind === 'concrete_wall') {
      const wallBody = new THREE.Mesh(
        trackGeo(new THREE.BoxGeometry(obs.width, obs.height - 0.12, obs.depth)),
        materials.concrete
      );
      wallBody.position.y = (obs.height - 0.12) * 0.5;
      wallBody.castShadow = true;
      wallBody.receiveShadow = true;
      objGroup.add(wallBody);
      cameraCollisionMeshes.push(wallBody);

      // Top weathered coping cap
      const cap = new THREE.Mesh(
        trackGeo(new THREE.BoxGeometry(obs.width + 0.12, 0.12, obs.depth + 0.12)),
        materials.concreteTrim
      );
      cap.position.y = obs.height - 0.06;
      cap.castShadow = true;
      cap.receiveShadow = true;
      objGroup.add(cap);

      // Concrete base footing
      const base = new THREE.Mesh(
        trackGeo(new THREE.BoxGeometry(obs.width + 0.14, 0.14, obs.depth + 0.18)),
        materials.concreteTrim
      );
      base.position.y = 0.07;
      objGroup.add(base);
    } else if (obs.kind === 'watchtower_base') {
      const deck = new THREE.Mesh(
        trackGeo(new THREE.BoxGeometry(obs.width, obs.height, obs.depth)),
        materials.concrete
      );
      deck.position.y = obs.height * 0.5;
      deck.castShadow = true;
      deck.receiveShadow = true;
      objGroup.add(deck);
      cameraCollisionMeshes.push(deck);

      // Trim rim + 4 corner steel stanchions on deck
      const rim = new THREE.Mesh(
        trackGeo(new THREE.BoxGeometry(obs.width + 0.18, 0.18, obs.depth + 0.18)),
        materials.concreteTrim
      );
      rim.position.y = obs.height - 0.09;
      objGroup.add(rim);

      const postGeo = trackGeo(new THREE.BoxGeometry(0.16, 1.05, 0.16));
      const offsets: Array<[number, number]> = [
        [-obs.width * 0.45, -obs.depth * 0.45],
        [obs.width * 0.45, -obs.depth * 0.45],
        [-obs.width * 0.45, obs.depth * 0.45],
        [obs.width * 0.45, obs.depth * 0.45],
      ];
      for (const [px, pz] of offsets) {
        const post = new THREE.Mesh(postGeo, materials.metalFrame);
        post.position.set(px, obs.height + 0.52, pz);
        post.castShadow = true;
        objGroup.add(post);
      }
    } else if (obs.kind === 'ramp_concrete') {
      const slab = new THREE.Mesh(
        trackGeo(new THREE.BoxGeometry(obs.width, obs.height, obs.depth)),
        materials.concrete
      );
      slab.position.y = obs.height * 0.5;
      slab.castShadow = true;
      slab.receiveShadow = true;
      objGroup.add(slab);
      cameraCollisionMeshes.push(slab);

      const curbGeo = trackGeo(new THREE.BoxGeometry(0.16, obs.height + 0.18, obs.depth));
      const leftCurb = new THREE.Mesh(curbGeo, materials.concreteTrim);
      leftCurb.position.set(-obs.width * 0.5 + 0.08, (obs.height + 0.18) * 0.5, 0);
      const rightCurb = new THREE.Mesh(curbGeo, materials.concreteTrim);
      rightCurb.position.set(obs.width * 0.5 - 0.08, (obs.height + 0.18) * 0.5, 0);
      objGroup.add(leftCurb, rightCurb);
    } else if (obs.kind === 'concrete_bunker') {
      const body = new THREE.Mesh(
        trackGeo(new THREE.BoxGeometry(obs.width, obs.height - 0.35, obs.depth)),
        materials.concrete
      );
      body.position.y = (obs.height - 0.35) * 0.5;
      body.castShadow = true;
      body.receiveShadow = true;
      objGroup.add(body);
      cameraCollisionMeshes.push(body);

      const roof = new THREE.Mesh(
        trackGeo(new THREE.BoxGeometry(obs.width + 0.6, 0.35, obs.depth + 0.6)),
        materials.concreteTrim
      );
      roof.position.y = obs.height - 0.175;
      roof.castShadow = true;
      roof.receiveShadow = true;
      objGroup.add(roof);

      const blastDoor = new THREE.Mesh(
        trackGeo(new THREE.BoxGeometry(1.4, 2.1, 0.16)),
        materials.metalFrame
      );
      blastDoor.position.set(0, 1.05, obs.depth * 0.5 + 0.02);
      objGroup.add(blastDoor);
    } else if (obs.kind === 'crate_wood') {
      const box = new THREE.Mesh(
        trackGeo(new THREE.BoxGeometry(obs.width, obs.height, obs.depth)),
        materials.crateWood
      );
      box.position.y = obs.height * 0.5;
      box.castShadow = true;
      box.receiveShadow = true;
      objGroup.add(box);
      cameraCollisionMeshes.push(box);

      const strap = new THREE.Mesh(
        trackGeo(new THREE.BoxGeometry(obs.width + 0.04, 0.08, obs.depth + 0.04)),
        materials.metalFrame
      );
      strap.position.y = obs.height * 0.5;
      objGroup.add(strap);
    } else if (obs.kind === 'boulder') {
      const boulder = new THREE.Mesh(
        trackGeo(new THREE.DodecahedronGeometry(0.5, 1)),
        materials.rock
      );
      boulder.scale.set(obs.width, obs.height, obs.depth);
      boulder.position.y = obs.height * 0.42;
      boulder.castShadow = true;
      boulder.receiveShadow = true;
      objGroup.add(boulder);
      cameraCollisionMeshes.push(boulder);
    } else if (obs.kind === 'building_floor') {
      const slab = new THREE.Mesh(
        trackGeo(new THREE.BoxGeometry(obs.width, obs.height, obs.depth)),
        materials.concreteTrim
      );
      slab.position.y = obs.height * 0.5;
      slab.receiveShadow = true;
      objGroup.add(slab);
      cameraCollisionMeshes.push(slab);
    } else if (obs.kind === 'building_wall') {
      const wall = new THREE.Mesh(
        trackGeo(new THREE.BoxGeometry(obs.width, obs.height, obs.depth)),
        materials.concrete
      );
      wall.position.y = obs.height * 0.5;
      wall.castShadow = true;
      wall.receiveShadow = true;
      objGroup.add(wall);
      cameraCollisionMeshes.push(wall);
    } else if (obs.kind === 'building_roof') {
      const roof = new THREE.Mesh(
        trackGeo(new THREE.BoxGeometry(obs.width, obs.height, obs.depth)),
        materials.concreteTrim
      );
      roof.position.y = obs.height * 0.5;
      roof.castShadow = true;
      roof.receiveShadow = true;
      objGroup.add(roof);
      cameraCollisionMeshes.push(roof);
    }

    group.add(objGroup);
  };

  for (const obs of TEST_ARENA_OBSTACLES) {
    buildObstacleVisual(obs);
  }

  // Test Hazard Pad (Thermal Vent) for verifying Health Damage & Healing
  const hazardGroup = new THREE.Group();
  const hazY = getGroundHeightAt(TEST_HAZARD_PAD.x, TEST_HAZARD_PAD.z);
  hazardGroup.position.set(TEST_HAZARD_PAD.x, hazY + 0.03, TEST_HAZARD_PAD.z);
  const hazBase = new THREE.Mesh(
    trackGeo(new THREE.CylinderGeometry(TEST_HAZARD_PAD.radius, TEST_HAZARD_PAD.radius + 0.15, 0.08, 24)),
    materials.metalFrame
  );
  hazBase.receiveShadow = true;
  const hazRingGeo = trackGeo(new THREE.RingGeometry(TEST_HAZARD_PAD.radius - 0.25, TEST_HAZARD_PAD.radius, 28));
  hazRingGeo.rotateX(-Math.PI / 2);
  const hazRingMat = new THREE.MeshBasicMaterial({
    color: 0xef4444,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -1,
  });
  const hazRing = new THREE.Mesh(hazRingGeo, hazRingMat);
  hazRing.position.y = 0.045;
  const hazCoreGeo = trackGeo(new THREE.CircleGeometry(TEST_HAZARD_PAD.radius - 0.55, 24));
  hazCoreGeo.rotateX(-Math.PI / 2);
  const hazCoreMat = new THREE.MeshBasicMaterial({
    color: 0xb91c1c,
    transparent: true,
    opacity: 0.65,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -1,
  });
  const hazCore = new THREE.Mesh(hazCoreGeo, hazCoreMat);
  hazCore.position.y = 0.044;
  hazardGroup.add(hazBase, hazRing, hazCore);
  group.add(hazardGroup);

  // 4. Instanced Coastal Pine Trees (2-layer foliage + trunk) & Rocks (scalable by graphics preset)
  const MAX_TREES = 70;
  const MAX_ROCKS = 80;

  const trunkGeo = trackGeo(new THREE.CylinderGeometry(0.16, 0.28, 2.8, 7));
  trunkGeo.translate(0, 1.4, 0);
  const canopyGeo = trackGeo(new THREE.ConeGeometry(1.7, 3.8, 7));
  canopyGeo.translate(0, 3.9, 0);
  const canopyTopGeo = trackGeo(new THREE.ConeGeometry(1.2, 2.6, 7));
  canopyTopGeo.translate(0, 5.5, 0);

  const treeTrunks = new THREE.InstancedMesh(trunkGeo, materials.treeTrunk, MAX_TREES);
  const treeCanopies = new THREE.InstancedMesh(canopyGeo, materials.treeCanopy, MAX_TREES);
  const treeCanopiesTop = new THREE.InstancedMesh(canopyTopGeo, materials.treeCanopy, MAX_TREES);
  treeTrunks.castShadow = true;
  treeCanopies.castShadow = true;
  treeCanopiesTop.castShadow = true;
  treeCanopies.receiveShadow = true;

  const smallRockGeo = trackGeo(new THREE.DodecahedronGeometry(0.65, 0));
  smallRockGeo.translate(0, 0.3, 0);
  const smallRocks = new THREE.InstancedMesh(smallRockGeo, materials.rock, MAX_ROCKS);
  smallRocks.castShadow = true;
  smallRocks.receiveShadow = true;

  const dummy = new THREE.Object3D();
  const tintColor = new THREE.Color();

  let treeIdx = 0;
  let attempt = 1;
  while (treeIdx < MAX_TREES && attempt < 600) {
    attempt++;
    const angle = deterministicRand(attempt * 3.1) * Math.PI * 2;
    const radius = 16 + deterministicRand(attempt * 7.7) * 58;
    const x = Math.cos(angle) * radius;
    const z = Math.sin(angle) * radius;
    const y = getGroundHeightAt(x, z);
    if (y < WORLD_CONFIG.waterLevel + 0.9 || isNearObstacle(x, z, 3.5)) continue;

    const scale = 0.85 + deterministicRand(attempt * 11.3) * 0.35; // ±15% variation
    dummy.position.set(x, y - 0.08, z);
    dummy.rotation.set(0, deterministicRand(attempt * 5.9) * Math.PI * 2, 0);
    dummy.scale.set(scale, scale, scale);
    dummy.updateMatrix();

    treeTrunks.setMatrixAt(treeIdx, dummy.matrix);
    treeCanopies.setMatrixAt(treeIdx, dummy.matrix);
    treeCanopiesTop.setMatrixAt(treeIdx, dummy.matrix);

    const shade = 0.85 + deterministicRand(attempt * 13.7) * 0.3;
    tintColor.setRGB(0.26 * shade, 0.39 * shade, 0.22 * shade);
    treeCanopies.setColorAt(treeIdx, tintColor);
    treeCanopiesTop.setColorAt(treeIdx, tintColor);
    treeIdx++;
  }

  let rockIdx = 0;
  attempt = 1;
  while (rockIdx < MAX_ROCKS && attempt < 500) {
    attempt++;
    const angle = deterministicRand(attempt * 19.1) * Math.PI * 2;
    const radius = 14 + deterministicRand(attempt * 23.3) * 62;
    const x = Math.cos(angle) * radius;
    const z = Math.sin(angle) * radius;
    const y = getGroundHeightAt(x, z);
    if (y < WORLD_CONFIG.waterLevel + 0.2 || isNearObstacle(x, z, 2.2)) continue;

    const sx = 0.7 + deterministicRand(attempt * 29.3) * 1.1;
    const sy = 0.5 + deterministicRand(attempt * 31.7) * 0.75;
    const sz = 0.7 + deterministicRand(attempt * 37.9) * 1.1;
    dummy.position.set(x, y - 0.1, z);
    dummy.rotation.set(
      deterministicRand(attempt * 41.1) * 0.3,
      deterministicRand(attempt * 43.3) * Math.PI * 2,
      0
    );
    dummy.scale.set(sx, sy, sz);
    dummy.updateMatrix();
    smallRocks.setMatrixAt(rockIdx, dummy.matrix);

    const rShade = 0.85 + deterministicRand(attempt * 47.7) * 0.3;
    tintColor.setRGB(rShade, rShade * 0.98, rShade * 0.95);
    smallRocks.setColorAt(rockIdx, tintColor);
    rockIdx++;
  }

  treeTrunks.instanceMatrix.needsUpdate = true;
  treeCanopies.instanceMatrix.needsUpdate = true;
  treeCanopiesTop.instanceMatrix.needsUpdate = true;
  if (treeCanopies.instanceColor) treeCanopies.instanceColor.needsUpdate = true;
  if (treeCanopiesTop.instanceColor) treeCanopiesTop.instanceColor.needsUpdate = true;
  smallRocks.instanceMatrix.needsUpdate = true;
  if (smallRocks.instanceColor) smallRocks.instanceColor.needsUpdate = true;

  treeTrunks.computeBoundingSphere();
  treeCanopies.computeBoundingSphere();
  treeCanopiesTop.computeBoundingSphere();
  smallRocks.computeBoundingSphere();

  group.add(treeTrunks, treeCanopies, treeCanopiesTop, smallRocks);

  const applyGraphicsConfig = (config: GraphicsConfig, softwareGl: boolean) => {
    const useShadows = !softwareGl && config.shadowsEnabled;
    sunLight.castShadow = useShadows;
    if (sunLight.shadow.mapSize.width !== config.shadowMapSize) {
      sunLight.shadow.mapSize.set(config.shadowMapSize, config.shadowMapSize);
      if (sunLight.shadow.map) {
        sunLight.shadow.map.dispose();
        sunLight.shadow.map = null;
      }
    }

    if (scene.fog instanceof THREE.Fog) {
      scene.fog.near = config.fogNear;
      scene.fog.far = config.fogFar;
    }

    const activeTrees = Math.max(8, Math.floor(treeIdx * config.foliageDensity));
    const activeRocks = Math.max(8, Math.floor(rockIdx * config.rockDensity));
    treeTrunks.count = activeTrees;
    treeCanopies.count = activeTrees;
    treeCanopiesTop.count = activeTrees;
    smallRocks.count = activeRocks;

    treeCanopies.castShadow = useShadows;
    treeTrunks.castShadow = useShadows;
    smallRocks.castShadow = useShadows;
  };

  applyGraphicsConfig(initialConfig, isSoftwareGl);

  return {
    group,
    sunLight,
    hemiLight,
    cameraCollisionMeshes,
    applyGraphicsConfig,
    dispose: () => {
      scene.remove(group);
      plazaRingMat.dispose();
      hazRingMat.dispose();
      hazCoreMat.dispose();
      envTex.dispose();
      for (const g of geometries) g.dispose();
    },
  };
}
