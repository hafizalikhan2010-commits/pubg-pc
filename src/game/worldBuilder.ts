import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import type { GraphicsConfig } from '../../shared/graphicsPresets.ts';
import {
  MAP_LOCATIONS,
  RIVER_BRIDGES,
  ROAD_SEGMENTS,
  sampleRiverDistance,
  sampleRoadDistance,
} from '../../shared/mapLocations.ts';
import type { TimeOfDayMode, WeatherMode } from '../../shared/types.ts';
import {
  TEST_ARENA_OBSTACLES,
  TEST_HAZARD_PAD,
  WORLD_CONFIG,
  WORLD_DECOR_PROPS,
  WORLD_DOORS,
  WORLD_LANDMARKS,
  getGroundHeightAt,
  type StaticBoxObstacle,
} from '../../shared/worldConfig.ts';
import { EnvironmentSystem } from './environmentSystem.ts';
import type { WorldMaterials } from './materials.ts';

export interface BuiltWorld {
  group: THREE.Group;
  sunLight: THREE.DirectionalLight;
  hemiLight: THREE.HemisphereLight;
  cameraCollisionMeshes: THREE.Object3D[];
  applyGraphicsConfig: (config: GraphicsConfig, isSoftwareGl: boolean) => void;
  update: (dt: number, cameraPos: THREE.Vector3, openDoorIds: Set<string>) => void;
  setTimeOfDay: (mode: TimeOfDayMode) => void;
  setWeather: (mode: WeatherMode) => void;
  setAutoCycle: (enabled: boolean) => void;
  dispose: () => void;
}

interface DoorVisual {
  id: string;
  pivot: THREE.Group;
  closedRotY: number;
  openRotY: number;
  currentRotY: number;
}

interface CullItem {
  obj: THREE.Object3D;
  x: number;
  z: number;
  maxDist: number;
}

function deterministicRand(seed: number): number {
  const x = Math.sin(seed * 127.1 + 311.7) * 43758.5453123;
  return x - Math.floor(x);
}

function isBlockedForFoliage(x: number, z: number, margin = 3.0): boolean {
  if (Math.hypot(x, z) < 13) return true; // central staging plaza
  const river = sampleRiverDistance(x, z);
  if (river.dist < river.halfWidth + 4.5) return true;
  const road = sampleRoadDistance(x, z);
  if (road.dist < road.halfWidth + 3.2) return true;

  for (const loc of MAP_LOCATIONS) {
    if (loc.id === 'crossroad') continue;
    // Keep urban/military/depot plazas mostly open so buildings stay clear
    const d = Math.hypot(x - loc.x, z - loc.z);
    if (d < loc.radius * 0.62) return true;
  }

  for (const obs of TEST_ARENA_OBSTACLES) {
    if (obs.kind === 'building_floor' || obs.kind === 'building_roof' || obs.kind === 'ramp_concrete') continue;
    const dx = Math.abs(x - obs.x);
    const dz = Math.abs(z - obs.z);
    if (dx < Math.max(obs.width, obs.depth) * 0.55 + margin && dz < Math.max(obs.width, obs.depth) * 0.55 + margin) {
      return true;
    }
  }
  return false;
}

export function buildTestEnvironment(
  scene: THREE.Scene,
  renderer: THREE.WebGLRenderer,
  materials: WorldMaterials,
  cloudTexture: THREE.CanvasTexture,
  initialConfig: GraphicsConfig,
  isSoftwareGl: boolean
): BuiltWorld {
  const group = new THREE.Group();
  scene.add(group);

  let activeConfig = initialConfig;
  const geometries: THREE.BufferGeometry[] = [];
  const extraMaterials: THREE.Material[] = [];
  const trackGeo = <T extends THREE.BufferGeometry>(g: T): T => {
    geometries.push(g);
    return g;
  };
  const trackMat = <T extends THREE.Material>(m: T): T => {
    extraMaterials.push(m);
    return m;
  };

  // Studio environment IBL for metallic containers, visors, silos, and water
  const pmremGenerator = new THREE.PMREMGenerator(renderer);
  const envTex = pmremGenerator.fromScene(new RoomEnvironment(), 0.04).texture;
  scene.environment = envTex;
  pmremGenerator.dispose();

  // 3-point outdoor daylight rig with tight moving shadow frustum
  const hemiLight = new THREE.HemisphereLight(0xcbe4f9, 0x5c5340, 0.78);
  hemiLight.position.set(0, 80, 0);
  group.add(hemiLight);

  const sunLight = new THREE.DirectionalLight(0xfff1d6, 1.9);
  sunLight.position.set(64, 96, 48);
  sunLight.castShadow = !isSoftwareGl && initialConfig.shadowsEnabled;
  sunLight.shadow.mapSize.set(initialConfig.shadowMapSize, initialConfig.shadowMapSize);
  const d = 62;
  sunLight.shadow.camera.left = -d;
  sunLight.shadow.camera.right = d;
  sunLight.shadow.camera.top = d;
  sunLight.shadow.camera.bottom = -d;
  sunLight.shadow.camera.near = 10;
  sunLight.shadow.camera.far = 260;
  sunLight.shadow.bias = -0.0005;
  sunLight.shadow.normalBias = 0.03;
  group.add(sunLight);
  group.add(sunLight.target);

  const rimLight = new THREE.DirectionalLight(0x9bc4e8, 0.45);
  rimLight.position.set(-60, 35, -55);
  group.add(rimLight);

  const envSystem = new EnvironmentSystem(
    scene,
    renderer,
    sunLight,
    hemiLight,
    rimLight,
    materials,
    cloudTexture,
    initialConfig
  );

  const cameraCollisionMeshes: THREE.Object3D[] = [];
  const cullItems: CullItem[] = [];
  const lodObjects: THREE.LOD[] = [];
  const doorVisuals: DoorVisual[] = [];
  let lighthouseBeam: THREE.Group | null = null;
  let radarDishHead: THREE.Group | null = null;

  // 1. Sculpted 640x640m Suncrest Island Terrain (multi-biome vertex colors)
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
  const colorSeabed = new THREE.Color(0x526b6e);
  const colorSand = new THREE.Color(0xcab58a);
  const colorGrass = new THREE.Color(0x7d9254);
  const colorForestFloor = new THREE.Color(0x5a7042);
  const colorFarm = new THREE.Color(0xa69b60);
  const colorPlaza = new THREE.Color(0xa2a094);
  const colorSlope = new THREE.Color(0x777168);
  const colorAlpine = new THREE.Color(0x9b9fa3);
  const colorRoadAsphalt = new THREE.Color(0x4b5056);
  const colorRoadDirt = new THREE.Color(0x8c7858);
  const tmpColor = new THREE.Color();

  for (let i = 0; i < posAttr.count; i++) {
    const x = posAttr.getX(i);
    const z = posAttr.getZ(i);
    const y = getGroundHeightAt(x, z);
    posAttr.setY(i, y);

    const dist = Math.hypot(x, z);
    const river = sampleRiverDistance(x, z);
    const road = sampleRoadDistance(x, z);
    const hdx = getGroundHeightAt(x + 2, z) - y;
    const hdz = getGroundHeightAt(x, z + 2) - y;
    const slope = Math.hypot(hdx, hdz) * 0.5;

    if (y < WORLD_CONFIG.waterLevel - 0.5) {
      tmpColor.copy(colorSeabed);
    } else if (y < WORLD_CONFIG.waterLevel + 1.25 || river.dist < river.halfWidth + 2.8) {
      tmpColor.copy(colorSand);
    } else if (road.dist < road.halfWidth + 0.9) {
      tmpColor.copy(road.surface === 'asphalt' ? colorRoadAsphalt : colorRoadDirt);
    } else if (dist < 14) {
      tmpColor.copy(colorPlaza);
    } else if (y > 16.5) {
      tmpColor.copy(colorAlpine);
    } else if (slope > 0.34 || y > 12.0) {
      tmpColor.copy(colorSlope);
    } else if (Math.hypot(x - 22, z - 112) < 52) {
      tmpColor.copy(colorFarm);
    } else if (x < -45 && z > -20 && z < 60) {
      tmpColor.copy(colorForestFloor);
    } else {
      tmpColor.copy(colorGrass);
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

  // 2. Animated Coastal Ocean & Winding River Plane (extends far into horizon fog)
  const waterGeo = trackGeo(new THREE.PlaneGeometry(1400, 1400, 64, 64));
  waterGeo.rotateX(-Math.PI / 2);
  const waterMesh = new THREE.Mesh(waterGeo, materials.water);
  waterMesh.position.y = WORLD_CONFIG.waterLevel;
  waterMesh.receiveShadow = false;
  group.add(waterMesh);

  // 3. Elevated Road Ribbons along ROAD_SEGMENTS (non-colliding, polygonOffset prevents z-fighting)
  for (const road of ROAD_SEGMENTS) {
    const mat = road.surface === 'asphalt' ? materials.asphaltRoad : materials.dirtRoad;
    for (let i = 0; i < road.points.length - 1; i++) {
      const a = road.points[i];
      const b = road.points[i + 1];
      const dx = b.x - a.x;
      const dz = b.z - a.z;
      const segLen = Math.hypot(dx, dz);
      const subSteps = Math.max(1, Math.ceil(segLen / 10));
      const angleY = Math.atan2(dx, dz);

      for (let s = 0; s < subSteps; s++) {
        const t0 = s / subSteps;
        const t1 = (s + 1) / subSteps;
        const x0 = a.x + dx * t0;
        const z0 = a.z + dz * t0;
        const x1 = a.x + dx * t1;
        const z1 = a.z + dz * t1;
        const mx = (x0 + x1) * 0.5;
        const mz = (z0 + z1) * 0.5;
        // Skip water spans where bridges sit
        if (getGroundHeightAt(mx, mz) < WORLD_CONFIG.waterLevel + 0.15) continue;

        const y0 = getGroundHeightAt(x0, z0);
        const y1 = getGroundHeightAt(x1, z1);
        const pieceLen = Math.hypot(x1 - x0, z1 - z0) + 0.4;
        const pitchX = -Math.atan2(y1 - y0, Math.max(0.1, Math.hypot(x1 - x0, z1 - z0)));

        const slab = new THREE.Mesh(
          trackGeo(new THREE.PlaneGeometry(road.width, pieceLen)),
          mat
        );
        slab.rotation.order = 'YXZ';
        slab.rotation.set(-Math.PI / 2 + pitchX, angleY, 0);
        slab.position.set(mx, (y0 + y1) * 0.5 + 0.08, mz);
        slab.receiveShadow = true;
        group.add(slab);
      }
    }
  }

  // Central Plaza Tactical Perimeter Ring
  const plazaRingGeo = trackGeo(new THREE.RingGeometry(10.6, 11.1, 48));
  plazaRingGeo.rotateX(-Math.PI / 2);
  const plazaRingMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xd9a441,
      roughness: 0.75,
      metalness: 0.1,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -1,
    })
  );
  const plazaRing = new THREE.Mesh(plazaRingGeo, plazaRingMat);
  plazaRing.position.y = getGroundHeightAt(0, 0) + 0.04;
  plazaRing.receiveShadow = true;
  group.add(plazaRing);

  // 4. Composite Procedural Structures from shared TEST_ARENA_OBSTACLES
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
      const hull = new THREE.Mesh(
        trackGeo(new THREE.BoxGeometry(obs.width - 0.12, obs.height - 0.14, obs.depth - 0.12)),
        shellMat
      );
      hull.position.y = obs.height * 0.5;
      hull.castShadow = true;
      hull.receiveShadow = true;
      objGroup.add(hull);
      cameraCollisionMeshes.push(hull);

      const railTop = new THREE.Mesh(
        trackGeo(new THREE.BoxGeometry(obs.width, 0.14, obs.depth)),
        materials.metalFrame
      );
      railTop.position.y = obs.height - 0.07;
      objGroup.add(railTop);

      const railBot = new THREE.Mesh(
        trackGeo(new THREE.BoxGeometry(obs.width, 0.12, obs.depth)),
        materials.metalFrame
      );
      railBot.position.y = 0.06;
      objGroup.add(railBot);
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

      const cap = new THREE.Mesh(
        trackGeo(new THREE.BoxGeometry(obs.width + 0.12, 0.12, obs.depth + 0.12)),
        materials.concreteTrim
      );
      cap.position.y = obs.height - 0.06;
      objGroup.add(cap);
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

      const rim = new THREE.Mesh(
        trackGeo(new THREE.BoxGeometry(obs.width + 0.18, 0.18, obs.depth + 0.18)),
        materials.concreteTrim
      );
      rim.position.y = obs.height - 0.09;
      objGroup.add(rim);

      const postGeo = trackGeo(new THREE.BoxGeometry(0.16, 1.05, 0.16));
      for (const [px, pz] of [
        [-obs.width * 0.45, -obs.depth * 0.45],
        [obs.width * 0.45, -obs.depth * 0.45],
        [-obs.width * 0.45, obs.depth * 0.45],
        [obs.width * 0.45, obs.depth * 0.45],
      ]) {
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
    } else if (obs.kind === 'bridge_deck') {
      const deck = new THREE.Mesh(
        trackGeo(new THREE.BoxGeometry(obs.width, obs.height, obs.depth)),
        materials.concreteTrim
      );
      deck.position.y = obs.height * 0.5;
      deck.castShadow = true;
      deck.receiveShadow = true;
      objGroup.add(deck);
      cameraCollisionMeshes.push(deck);

      // Guard rails on both sides of bridge
      const railGeo = trackGeo(new THREE.BoxGeometry(0.22, 0.95, obs.depth));
      const railL = new THREE.Mesh(railGeo, materials.metalFrame);
      railL.position.set(-obs.width * 0.5 + 0.12, obs.height + 0.47, 0);
      const railR = new THREE.Mesh(railGeo, materials.metalFrame);
      railR.position.set(obs.width * 0.5 - 0.12, obs.height + 0.47, 0);
      objGroup.add(railL, railR);

      // Bridge concrete support piers into riverbed
      const pierGeo = trackGeo(new THREE.BoxGeometry(obs.width * 0.72, 4.6, 1.2));
      for (const pz of [-obs.depth * 0.28, obs.depth * 0.28]) {
        const pier = new THREE.Mesh(pierGeo, materials.concrete);
        pier.position.set(0, -2.3, pz);
        objGroup.add(pier);
      }
    } else if (obs.kind === 'concrete_bunker') {
      // Landmark colliders render their own composite LOD mesh below
      if (obs.id.endsWith('_col')) {
        return;
      }
      const body = new THREE.Mesh(
        trackGeo(new THREE.BoxGeometry(obs.width, obs.height - 0.35, obs.depth)),
        materials.concrete
      );
      body.position.y = (obs.height - 0.35) * 0.5;
      body.castShadow = true;
      body.receiveShadow = true;
      objGroup.add(body);
      cameraCollisionMeshes.push(body);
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
        materials.roofMat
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

  // 5. Interactive Hinged Doors
  for (const dDef of WORLD_DOORS) {
    const pivot = new THREE.Group();
    pivot.position.set(dDef.hingeX, dDef.hingeY, dDef.hingeZ);
    pivot.rotation.y = dDef.closedRotY;

    const panel = new THREE.Mesh(
      trackGeo(new THREE.BoxGeometry(dDef.width, dDef.height, dDef.thickness)),
      materials.doorWood
    );
    panel.position.set(dDef.width * 0.5, dDef.height * 0.5, 0);
    panel.castShadow = true;
    panel.receiveShadow = true;
    pivot.add(panel);

    // Metallic brass handle
    const handle = new THREE.Mesh(
      trackGeo(new THREE.BoxGeometry(0.14, 0.06, dDef.thickness + 0.12)),
      materials.siloMetal
    );
    handle.position.set(dDef.width - 0.24, 1.05, 0);
    pivot.add(handle);

    group.add(pivot);
    doorVisuals.push({
      id: dDef.id,
      pivot,
      closedRotY: dDef.closedRotY,
      openRotY: dDef.openRotY,
      currentRotY: dDef.closedRotY,
    });
    cullItems.push({ obj: pivot, x: dDef.centerX, z: dDef.centerZ, maxDist: 170 });
  }

  // 6. Iconic Region Landmarks with THREE.LOD (High detail close, lightweight proxy far)
  for (const lm of WORLD_LANDMARKS) {
    const lod = new THREE.LOD();
    lod.position.set(lm.x, lm.y, lm.z);

    const hi = new THREE.Group();
    const lo = new THREE.Group();

    if (lm.kind === 'lighthouse') {
      const base = new THREE.Mesh(
        trackGeo(new THREE.CylinderGeometry(lm.radius * 0.72, lm.radius, lm.height, 14)),
        materials.lighthouseWhite
      );
      base.position.y = lm.height * 0.5;
      base.castShadow = true;
      const stripe = new THREE.Mesh(
        trackGeo(new THREE.CylinderGeometry(lm.radius * 0.81, lm.radius * 0.89, lm.height * 0.25, 14)),
        materials.lighthouseRed
      );
      stripe.position.y = lm.height * 0.58;
      const cap = new THREE.Mesh(
        trackGeo(new THREE.CylinderGeometry(lm.radius * 0.9, lm.radius * 0.9, 1.8, 12)),
        materials.lampGlow
      );
      cap.position.y = lm.height + 0.9;
      const roof = new THREE.Mesh(
        trackGeo(new THREE.ConeGeometry(lm.radius * 1.1, 2.2, 12)),
        materials.lighthouseRed
      );
      roof.position.y = lm.height + 2.9;

      // Rotating beacon light beam cone
      lighthouseBeam = new THREE.Group();
      lighthouseBeam.position.y = lm.height + 0.9;
      const beamMat = trackMat(
        new THREE.MeshBasicMaterial({
          color: 0xfff3c4,
          transparent: true,
          opacity: 0.16,
          depthWrite: false,
          side: THREE.DoubleSide,
        })
      );
      const beamGeo = trackGeo(new THREE.ConeGeometry(7.5, 42, 12, 1, true));
      beamGeo.rotateZ(-Math.PI / 2);
      beamGeo.translate(21, 0, 0);
      lighthouseBeam.add(new THREE.Mesh(beamGeo, beamMat));
      hi.add(base, stripe, cap, roof, lighthouseBeam);
      cameraCollisionMeshes.push(base);

      const proxy = new THREE.Mesh(
        trackGeo(new THREE.CylinderGeometry(lm.radius * 0.7, lm.radius, lm.height + 2, 6)),
        materials.lighthouseWhite
      );
      proxy.position.y = (lm.height + 2) * 0.5;
      lo.add(proxy);
    } else if (lm.kind === 'silo') {
      const cyl = new THREE.Mesh(
        trackGeo(new THREE.CylinderGeometry(lm.radius, lm.radius, lm.height, 14)),
        materials.siloMetal
      );
      cyl.position.y = lm.height * 0.5;
      cyl.castShadow = true;
      const dome = new THREE.Mesh(
        trackGeo(new THREE.SphereGeometry(lm.radius, 12, 8, 0, Math.PI * 2, 0, Math.PI / 2)),
        materials.siloMetal
      );
      dome.position.y = lm.height;
      hi.add(cyl, dome);
      cameraCollisionMeshes.push(cyl);

      const proxy = new THREE.Mesh(
        trackGeo(new THREE.CylinderGeometry(lm.radius, lm.radius, lm.height + 1, 6)),
        materials.siloMetal
      );
      proxy.position.y = lm.height * 0.5;
      lo.add(proxy);
    } else if (lm.kind === 'smokestack') {
      const stack = new THREE.Mesh(
        trackGeo(new THREE.CylinderGeometry(lm.radius * 0.65, lm.radius, lm.height, 12)),
        materials.concreteTrim
      );
      stack.position.y = lm.height * 0.5;
      stack.castShadow = true;
      const band = new THREE.Mesh(
        trackGeo(new THREE.CylinderGeometry(lm.radius * 0.71, lm.radius * 0.76, 2.2, 12)),
        materials.lighthouseRed
      );
      band.position.y = lm.height - 3.0;
      hi.add(stack, band);
      const proxy = new THREE.Mesh(
        trackGeo(new THREE.CylinderGeometry(lm.radius * 0.65, lm.radius, lm.height, 6)),
        materials.concreteTrim
      );
      proxy.position.y = lm.height * 0.5;
      lo.add(proxy);
    } else if (lm.kind === 'radar_dish') {
      const base = new THREE.Mesh(
        trackGeo(new THREE.CylinderGeometry(1.4, 2.6, lm.height * 0.62, 10)),
        materials.concrete
      );
      base.position.y = lm.height * 0.31;
      radarDishHead = new THREE.Group();
      radarDishHead.position.y = lm.height * 0.68;
      const dish = new THREE.Mesh(
        trackGeo(new THREE.SphereGeometry(lm.radius, 14, 10, 0, Math.PI * 2, 0, Math.PI * 0.4)),
        materials.lighthouseWhite
      );
      dish.rotation.x = Math.PI * 0.72;
      radarDishHead.add(dish);
      hi.add(base, radarDishHead);
      const proxy = new THREE.Mesh(
        trackGeo(new THREE.BoxGeometry(3.5, lm.height * 0.75, 3.5)),
        materials.lighthouseWhite
      );
      proxy.position.y = lm.height * 0.37;
      lo.add(proxy);
    } else if (lm.kind === 'water_tower') {
      const legGeo = trackGeo(new THREE.CylinderGeometry(0.18, 0.22, lm.height * 0.72, 6));
      for (const [lx, lz] of [
        [-1.3, -1.3],
        [1.3, -1.3],
        [-1.3, 1.3],
        [1.3, 1.3],
      ]) {
        const leg = new THREE.Mesh(legGeo, materials.metalFrame);
        leg.position.set(lx, lm.height * 0.36, lz);
        hi.add(leg);
      }
      const tank = new THREE.Mesh(
        trackGeo(new THREE.CylinderGeometry(lm.radius, lm.radius, 3.8, 12)),
        materials.siloMetal
      );
      tank.position.y = lm.height * 0.78;
      const roof = new THREE.Mesh(
        trackGeo(new THREE.ConeGeometry(lm.radius + 0.3, 1.8, 12)),
        materials.metalFrame
      );
      roof.position.y = lm.height * 0.78 + 2.8;
      hi.add(tank, roof);

      const proxy = new THREE.Mesh(
        trackGeo(new THREE.BoxGeometry(lm.radius * 1.8, lm.height * 0.9, lm.radius * 1.8)),
        materials.siloMetal
      );
      proxy.position.y = lm.height * 0.45;
      lo.add(proxy);
    }

    lod.addLevel(hi, 0);
    lod.addLevel(lo, 145);
    group.add(lod);
    lodObjects.push(lod);
  }

  // 7. Interior Decor & Street Lamps (distance-culled)
  for (const prop of WORLD_DECOR_PROPS) {
    if (prop.kind === 'street_lamp') {
      const lampGroup = new THREE.Group();
      lampGroup.position.set(prop.x, prop.y, prop.z);
      const pole = new THREE.Mesh(
        trackGeo(new THREE.CylinderGeometry(0.08, 0.12, prop.height, 6)),
        materials.metalFrame
      );
      pole.position.y = prop.height * 0.5;
      const bulb = new THREE.Mesh(
        trackGeo(new THREE.BoxGeometry(0.55, 0.2, 0.28)),
        materials.lampGlow
      );
      bulb.position.set(0.28, prop.height, 0);
      lampGroup.add(pole, bulb);
      group.add(lampGroup);
      cullItems.push({ obj: lampGroup, x: prop.x, z: prop.z, maxDist: 230 });
    } else {
      const mesh = new THREE.Mesh(
        trackGeo(new THREE.BoxGeometry(prop.width, prop.height, prop.depth)),
        prop.kind === 'hay_bale' ? materials.crateWood : materials.doorWood
      );
      mesh.position.set(prop.x, prop.y + prop.height * 0.5, prop.z);
      mesh.rotation.y = prop.rotY;
      group.add(mesh);
      cullItems.push({ obj: mesh, x: prop.x, z: prop.z, maxDist: 105 });
    }
  }

  // Test Hazard Pad (Thermal Vent) preserved from Phase 2-4
  const hazardGroup = new THREE.Group();
  const hazY = getGroundHeightAt(TEST_HAZARD_PAD.x, TEST_HAZARD_PAD.z);
  hazardGroup.position.set(TEST_HAZARD_PAD.x, hazY + 0.04, TEST_HAZARD_PAD.z);
  const hazBase = new THREE.Mesh(
    trackGeo(new THREE.CylinderGeometry(TEST_HAZARD_PAD.radius, TEST_HAZARD_PAD.radius + 0.15, 0.08, 24)),
    materials.metalFrame
  );
  const hazRingGeo = trackGeo(new THREE.RingGeometry(TEST_HAZARD_PAD.radius - 0.25, TEST_HAZARD_PAD.radius, 28));
  hazRingGeo.rotateX(-Math.PI / 2);
  const hazRingMat = trackMat(new THREE.MeshBasicMaterial({ color: 0xef4444 }));
  const hazRing = new THREE.Mesh(hazRingGeo, hazRingMat);
  hazRing.position.y = 0.046;
  hazardGroup.add(hazBase, hazRing);
  group.add(hazardGroup);

  // 8. Instanced Forests (360 3-tier composite pine trees), Grass Tufts (960 crossed clusters), and Rocks (240)
  const MAX_TREES = 360;
  const MAX_ROCKS = 240;
  const MAX_GRASS = 960;

  const trunkGeo = trackGeo(new THREE.CylinderGeometry(0.16, 0.36, 3.8, 7));
  trunkGeo.translate(0, 1.9, 0);
  const canopyGeo = trackGeo(new THREE.ConeGeometry(2.35, 4.6, 8));
  canopyGeo.translate(0, 4.2, 0);
  const canopyMidGeo = trackGeo(new THREE.ConeGeometry(1.8, 3.8, 8));
  canopyMidGeo.translate(0, 6.1, 0);
  const canopyTopGeo = trackGeo(new THREE.ConeGeometry(1.15, 2.9, 7));
  canopyTopGeo.translate(0, 7.9, 0);

  const treeTrunks = new THREE.InstancedMesh(trunkGeo, materials.treeTrunk, MAX_TREES);
  const treeCanopies = new THREE.InstancedMesh(canopyGeo, materials.treeCanopy, MAX_TREES);
  const treeCanopiesMid = new THREE.InstancedMesh(canopyMidGeo, materials.treeCanopy, MAX_TREES);
  const treeCanopiesTop = new THREE.InstancedMesh(canopyTopGeo, materials.treeCanopy, MAX_TREES);

  const smallRockGeo = trackGeo(new THREE.DodecahedronGeometry(0.88, 1));
  smallRockGeo.translate(0, 0.34, 0);
  const smallRocks = new THREE.InstancedMesh(smallRockGeo, materials.rock, MAX_ROCKS);

  // Volumetric crossed 2-plane grass tuft geometry (visible from every angle, 4 triangles total)
  const grassCrossGeo = trackGeo(new THREE.BufferGeometry());
  const hw = 0.44;
  const gh = 0.68;
  grassCrossGeo.setAttribute(
    'position',
    new THREE.BufferAttribute(
      new Float32Array([
        -hw, 0, 0, hw, 0, 0, hw, gh, 0, -hw, 0, 0, hw, gh, 0, -hw, gh, 0,
        0, 0, -hw, 0, 0, hw, 0, gh, hw, 0, 0, -hw, 0, gh, hw, 0, gh, -hw,
      ]),
      3
    )
  );
  grassCrossGeo.setAttribute(
    'uv',
    new THREE.BufferAttribute(
      new Float32Array([
        0, 0, 1, 0, 1, 1, 0, 0, 1, 1, 0, 1,
        0, 0, 1, 0, 1, 1, 0, 0, 1, 1, 0, 1,
      ]),
      2
    )
  );
  grassCrossGeo.computeVertexNormals();
  const grassTufts = new THREE.InstancedMesh(grassCrossGeo, materials.grassTuft, MAX_GRASS);

  const dummy = new THREE.Object3D();
  const tintColor = new THREE.Color();

  let treeIdx = 0;
  let attempt = 1;
  while (treeIdx < MAX_TREES && attempt < 3600) {
    attempt++;
    const angle = deterministicRand(attempt * 3.1) * Math.PI * 2;
    const radius = 18 + Math.sqrt(deterministicRand(attempt * 7.7)) * 230;
    const x = Math.cos(angle) * radius;
    const z = Math.sin(angle) * radius;
    const y = getGroundHeightAt(x, z);
    if (y < WORLD_CONFIG.waterLevel + 1.1 || y > 15.5 || isBlockedForFoliage(x, z, 3.6)) continue;

    const scale = 0.8 + deterministicRand(attempt * 11.3) * 0.56;
    const tiltX = (deterministicRand(attempt * 17.3) - 0.5) * 0.08;
    const tiltZ = (deterministicRand(attempt * 21.1) - 0.5) * 0.08;
    dummy.position.set(x, y - 0.14, z);
    dummy.rotation.set(tiltX, deterministicRand(attempt * 5.9) * Math.PI * 2, tiltZ);
    dummy.scale.set(scale, scale, scale);
    dummy.updateMatrix();
    treeTrunks.setMatrixAt(treeIdx, dummy.matrix);
    treeCanopies.setMatrixAt(treeIdx, dummy.matrix);
    treeCanopiesMid.setMatrixAt(treeIdx, dummy.matrix);
    treeCanopiesTop.setMatrixAt(treeIdx, dummy.matrix);

    const shade = 0.74 + deterministicRand(attempt * 13.7) * 0.42;
    tintColor.setRGB(0.2 * shade, 0.36 * shade, 0.19 * shade);
    treeCanopies.setColorAt(treeIdx, tintColor);
    tintColor.setRGB(0.24 * shade, 0.41 * shade, 0.21 * shade);
    treeCanopiesMid.setColorAt(treeIdx, tintColor);
    tintColor.setRGB(0.29 * shade, 0.46 * shade, 0.24 * shade);
    treeCanopiesTop.setColorAt(treeIdx, tintColor);
    treeIdx++;
  }

  let rockIdx = 0;
  attempt = 1;
  while (rockIdx < MAX_ROCKS && attempt < 2000) {
    attempt++;
    const angle = deterministicRand(attempt * 19.1) * Math.PI * 2;
    const radius = 16 + Math.sqrt(deterministicRand(attempt * 23.3)) * 240;
    const x = Math.cos(angle) * radius;
    const z = Math.sin(angle) * radius;
    const y = getGroundHeightAt(x, z);
    if (y < WORLD_CONFIG.waterLevel + 0.1 || isBlockedForFoliage(x, z, 2.2)) continue;

    const sx = 0.8 + deterministicRand(attempt * 29.3) * 1.45;
    const sy = 0.52 + deterministicRand(attempt * 31.7) * 0.96;
    const sz = 0.8 + deterministicRand(attempt * 37.9) * 1.45;
    dummy.position.set(x, y - 0.16, z);
    dummy.rotation.set(
      deterministicRand(attempt * 41.1) * 0.28,
      deterministicRand(attempt * 43.3) * Math.PI * 2,
      0
    );
    dummy.scale.set(sx, sy, sz);
    dummy.updateMatrix();
    smallRocks.setMatrixAt(rockIdx, dummy.matrix);

    const rShade = 0.78 + deterministicRand(attempt * 47.7) * 0.34;
    tintColor.setRGB(rShade, rShade * 0.97, rShade * 0.92);
    smallRocks.setColorAt(rockIdx, tintColor);
    rockIdx++;
  }

  let grassIdx = 0;
  attempt = 1;
  while (grassIdx < MAX_GRASS && attempt < 4600) {
    attempt++;
    const angle = deterministicRand(attempt * 53.3) * Math.PI * 2;
    const radius = 14 + Math.sqrt(deterministicRand(attempt * 61.7)) * 185;
    const x = Math.cos(angle) * radius;
    const z = Math.sin(angle) * radius;
    const y = getGroundHeightAt(x, z);
    if (y < WORLD_CONFIG.waterLevel + 1.3 || y > 13.0 || isBlockedForFoliage(x, z, 1.8)) continue;

    const s = 0.78 + deterministicRand(attempt * 71.1) * 0.72;
    dummy.position.set(x, y - 0.04, z);
    dummy.rotation.set(0, deterministicRand(attempt * 79.3) * Math.PI, 0);
    dummy.scale.set(s, s, s);
    dummy.updateMatrix();
    grassTufts.setMatrixAt(grassIdx, dummy.matrix);
    grassIdx++;
  }

  treeTrunks.instanceMatrix.needsUpdate = true;
  treeCanopies.instanceMatrix.needsUpdate = true;
  treeCanopiesMid.instanceMatrix.needsUpdate = true;
  treeCanopiesTop.instanceMatrix.needsUpdate = true;
  if (treeCanopies.instanceColor) treeCanopies.instanceColor.needsUpdate = true;
  if (treeCanopiesMid.instanceColor) treeCanopiesMid.instanceColor.needsUpdate = true;
  if (treeCanopiesTop.instanceColor) treeCanopiesTop.instanceColor.needsUpdate = true;
  smallRocks.instanceMatrix.needsUpdate = true;
  if (smallRocks.instanceColor) smallRocks.instanceColor.needsUpdate = true;
  grassTufts.instanceMatrix.needsUpdate = true;

  treeTrunks.computeBoundingSphere();
  treeCanopies.computeBoundingSphere();
  treeCanopiesMid.computeBoundingSphere();
  treeCanopiesTop.computeBoundingSphere();
  smallRocks.computeBoundingSphere();
  grassTufts.computeBoundingSphere();

  group.add(treeTrunks, treeCanopies, treeCanopiesMid, treeCanopiesTop, smallRocks, grassTufts);

  const applyGraphicsConfig = (config: GraphicsConfig, softwareGl: boolean) => {
    activeConfig = config;
    const useShadows = !softwareGl && config.shadowsEnabled;
    sunLight.castShadow = useShadows;
    if (sunLight.shadow.mapSize.width !== config.shadowMapSize) {
      sunLight.shadow.mapSize.set(config.shadowMapSize, config.shadowMapSize);
      if (sunLight.shadow.map) {
        sunLight.shadow.map.dispose();
        sunLight.shadow.map = null;
      }
    }

    treeTrunks.count = Math.max(24, Math.floor(treeIdx * config.foliageDensity));
    treeCanopies.count = treeTrunks.count;
    treeCanopiesMid.count = treeTrunks.count;
    treeCanopiesTop.count = treeTrunks.count;
    smallRocks.count = Math.max(20, Math.floor(rockIdx * config.rockDensity));
    grassTufts.count = Math.max(40, Math.floor(grassIdx * config.grassDensity));

    treeCanopies.castShadow = useShadows;
    treeCanopiesMid.castShadow = useShadows;
    treeCanopiesTop.castShadow = useShadows;
    treeTrunks.castShadow = useShadows;
    smallRocks.castShadow = useShadows;
  };

  applyGraphicsConfig(initialConfig, isSoftwareGl);

  let cullAccum = 0;

  const update = (dt: number, cameraPos: THREE.Vector3, openDoorIds: Set<string>) => {
    materials.waterUniforms.uTime.value += dt;
    envSystem.update(dt, cameraPos, activeConfig);

    // Smoothly swing hinged doors open/closed
    for (const d of doorVisuals) {
      const target = openDoorIds.has(d.id) ? d.openRotY : d.closedRotY;
      if (Math.abs(d.currentRotY - target) > 0.005) {
        d.currentRotY = THREE.MathUtils.damp(d.currentRotY, target, 12, dt);
        d.pivot.rotation.y = d.currentRotY;
      }
    }

    // Rotate iconic landmarks (lighthouse beacon & research radar dish)
    if (lighthouseBeam) {
      lighthouseBeam.rotation.y += dt * 0.65;
      lighthouseBeam.visible =
        envSystem.getTimeOfDay() === 'night' ||
        envSystem.getTimeOfDay() === 'sunset' ||
        envSystem.getWeather() === 'fog';
    }
    if (radarDishHead) {
      radarDishHead.rotation.y += dt * 0.25;
    }

    // Distance-based culling & LOD update throttled to ~4Hz for zero CPU overhead
    cullAccum += dt;
    if (cullAccum >= 0.25) {
      cullAccum = 0;
      const distScale = activeConfig.cullDistance / 270;
      for (const item of cullItems) {
        const dSq =
          (cameraPos.x - item.x) * (cameraPos.x - item.x) +
          (cameraPos.z - item.z) * (cameraPos.z - item.z);
        const limit = item.maxDist * distScale;
        item.obj.visible = dSq <= limit * limit;
      }
      // Zero-GC manual LOD distance update against camera position
      for (const lod of lodObjects) {
        const dist = Math.hypot(cameraPos.x - lod.position.x, cameraPos.z - lod.position.z);
        if (lod.children.length >= 2) {
          lod.children[0].visible = dist < activeConfig.lodDistance;
          lod.children[1].visible = dist >= activeConfig.lodDistance;
        }
      }
    }
  };

  // Suppress unused import lint if RIVER_BRIDGES is used only in shared/worldConfig
  void RIVER_BRIDGES;

  return {
    group,
    sunLight,
    hemiLight,
    cameraCollisionMeshes,
    applyGraphicsConfig,
    update,
    setTimeOfDay: (mode) => envSystem.setTimeOfDay(mode),
    setWeather: (mode) => envSystem.setWeather(mode),
    setAutoCycle: (enabled) => envSystem.setAutoCycle(enabled),
    dispose: () => {
      envSystem.dispose();
      scene.remove(group);
      envTex.dispose();
      for (const m of extraMaterials) m.dispose();
      for (const g of geometries) g.dispose();
    },
  };
}
