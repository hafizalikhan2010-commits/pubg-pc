import * as THREE from 'three';
import type { ProceduralTextureSet } from './textures.ts';

export interface WorldMaterials {
  terrain: THREE.MeshStandardMaterial;
  water: THREE.MeshStandardMaterial;
  concrete: THREE.MeshStandardMaterial;
  concreteTrim: THREE.MeshStandardMaterial;
  containerOlive: THREE.MeshStandardMaterial;
  containerRust: THREE.MeshStandardMaterial;
  containerSlate: THREE.MeshStandardMaterial;
  metalFrame: THREE.MeshStandardMaterial;
  crateWood: THREE.MeshStandardMaterial;
  rock: THREE.MeshStandardMaterial;
  treeTrunk: THREE.MeshStandardMaterial;
  treeCanopy: THREE.MeshStandardMaterial;
  dispose: () => void;
}

export function createWorldMaterials(textures: ProceduralTextureSet): WorldMaterials {
  const terrain = new THREE.MeshStandardMaterial({
    map: textures.terrain,
    vertexColors: true,
    roughness: 0.92,
    metalness: 0.02,
  });

  const water = new THREE.MeshStandardMaterial({
    color: 0x246b82,
    roughness: 0.2,
    metalness: 0.35,
    transparent: true,
    opacity: 0.88,
  });

  const concrete = new THREE.MeshStandardMaterial({
    map: textures.concrete,
    color: 0xc9cbc6,
    roughness: 0.88,
    metalness: 0.04,
  });

  const concreteTrim = new THREE.MeshStandardMaterial({
    color: 0x73787e,
    roughness: 0.72,
    metalness: 0.12,
  });

  const containerOlive = new THREE.MeshStandardMaterial({
    map: textures.containerRib,
    color: 0x546449,
    roughness: 0.62,
    metalness: 0.38,
  });

  const containerRust = new THREE.MeshStandardMaterial({
    map: textures.containerRib,
    color: 0x9b563c,
    roughness: 0.68,
    metalness: 0.32,
  });

  const containerSlate = new THREE.MeshStandardMaterial({
    map: textures.containerRib,
    color: 0x45586c,
    roughness: 0.56,
    metalness: 0.42,
  });

  const metalFrame = new THREE.MeshStandardMaterial({
    color: 0x2c333a,
    roughness: 0.38,
    metalness: 0.78,
  });

  const crateWood = new THREE.MeshStandardMaterial({
    map: textures.crateWood,
    roughness: 0.84,
    metalness: 0.04,
  });

  const rock = new THREE.MeshStandardMaterial({
    map: textures.rock,
    roughness: 0.9,
    metalness: 0.05,
  });

  const treeTrunk = new THREE.MeshStandardMaterial({
    color: 0x5c4636,
    roughness: 0.94,
    metalness: 0.02,
  });

  const treeCanopy = new THREE.MeshStandardMaterial({
    color: 0x415e38,
    roughness: 0.86,
    metalness: 0.02,
  });

  const all = [
    terrain,
    water,
    concrete,
    concreteTrim,
    containerOlive,
    containerRust,
    containerSlate,
    metalFrame,
    crateWood,
    rock,
    treeTrunk,
    treeCanopy,
  ];

  return {
    terrain,
    water,
    concrete,
    concreteTrim,
    containerOlive,
    containerRust,
    containerSlate,
    metalFrame,
    crateWood,
    rock,
    treeTrunk,
    treeCanopy,
    dispose: () => {
      for (const mat of all) mat.dispose();
    },
  };
}
