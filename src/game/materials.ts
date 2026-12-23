import * as THREE from 'three';
import type { ProceduralTextureSet } from './textures.ts';

export interface WorldMaterials {
  terrain: THREE.MeshStandardMaterial;
  water: THREE.MeshStandardMaterial;
  waterUniforms: { uTime: { value: number } };
  concrete: THREE.MeshStandardMaterial;
  concreteTrim: THREE.MeshStandardMaterial;
  asphaltRoad: THREE.MeshStandardMaterial;
  dirtRoad: THREE.MeshStandardMaterial;
  containerOlive: THREE.MeshStandardMaterial;
  containerRust: THREE.MeshStandardMaterial;
  containerSlate: THREE.MeshStandardMaterial;
  metalFrame: THREE.MeshStandardMaterial;
  crateWood: THREE.MeshStandardMaterial;
  doorWood: THREE.MeshStandardMaterial;
  roofMat: THREE.MeshStandardMaterial;
  rock: THREE.MeshStandardMaterial;
  treeTrunk: THREE.MeshStandardMaterial;
  treeCanopy: THREE.MeshStandardMaterial;
  grassTuft: THREE.MeshStandardMaterial;
  siloMetal: THREE.MeshStandardMaterial;
  lighthouseWhite: THREE.MeshStandardMaterial;
  lighthouseRed: THREE.MeshStandardMaterial;
  lampGlow: THREE.MeshStandardMaterial;
  windowGlow: THREE.MeshStandardMaterial;
  dispose: () => void;
}

export function createWorldMaterials(textures: ProceduralTextureSet): WorldMaterials {
  const terrain = new THREE.MeshStandardMaterial({
    map: textures.terrain,
    vertexColors: true,
    roughness: 0.94,
    metalness: 0.02,
  });

  // Animated water shader extending MeshStandardMaterial for real PBR sky/sun reflection
  const waterUniforms = { uTime: { value: 0 } };
  const water = new THREE.MeshStandardMaterial({
    color: 0x1c637c,
    roughness: 0.16,
    metalness: 0.42,
    transparent: true,
    opacity: 0.86,
  });
  water.onBeforeCompile = (shader) => {
    shader.uniforms.uTime = waterUniforms.uTime;
    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
        uniform float uTime;
        varying vec2 vWaterWorldXZ;`
      )
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
        vec4 wPos = modelMatrix * vec4(transformed, 1.0);
        float w1 = sin(wPos.x * 0.11 + uTime * 1.15) * 0.08;
        float w2 = cos(wPos.z * 0.09 - uTime * 0.9) * 0.06;
        transformed.y += w1 + w2;
        vWaterWorldXZ = wPos.xz;`
      );
    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
        uniform float uTime;
        varying vec2 vWaterWorldXZ;`
      )
      .replace(
        '#include <color_fragment>',
        `#include <color_fragment>
        float shimmer = sin(vWaterWorldXZ.x * 0.35 + uTime * 1.5) * cos(vWaterWorldXZ.y * 0.32 - uTime * 1.2);
        float crest = smoothstep(0.55, 0.95, shimmer);
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.74, 0.88, 0.95), crest * 0.28);`
      );
  };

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

  const asphaltRoad = new THREE.MeshStandardMaterial({
    map: textures.asphalt,
    color: 0xc4c8cc,
    roughness: 0.84,
    metalness: 0.05,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -2,
  });

  const dirtRoad = new THREE.MeshStandardMaterial({
    color: 0x8f7c5c,
    roughness: 0.96,
    metalness: 0.02,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -2,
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

  const doorWood = new THREE.MeshStandardMaterial({
    map: textures.woodPlank,
    color: 0xb08b63,
    roughness: 0.76,
    metalness: 0.06,
  });

  const roofMat = new THREE.MeshStandardMaterial({
    map: textures.roofTile,
    color: 0xcad0d6,
    roughness: 0.82,
    metalness: 0.14,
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
    color: 0xffffff,
    roughness: 0.86,
    metalness: 0.02,
  });

  const grassTuft = new THREE.MeshStandardMaterial({
    map: textures.grassBlade,
    alphaTest: 0.45,
    side: THREE.DoubleSide,
    roughness: 0.92,
    metalness: 0.0,
  });

  const siloMetal = new THREE.MeshStandardMaterial({
    color: 0xb7c0c7,
    roughness: 0.34,
    metalness: 0.74,
  });

  const lighthouseWhite = new THREE.MeshStandardMaterial({
    color: 0xedece6,
    roughness: 0.72,
    metalness: 0.04,
  });

  const lighthouseRed = new THREE.MeshStandardMaterial({
    color: 0xa6392f,
    roughness: 0.65,
    metalness: 0.08,
  });

  const lampGlow = new THREE.MeshStandardMaterial({
    color: 0xfff3c4,
    emissive: 0xffc864,
    emissiveIntensity: 0.25,
    roughness: 0.3,
    metalness: 0.1,
  });

  const windowGlow = new THREE.MeshStandardMaterial({
    color: 0x26323c,
    emissive: 0xffbe66,
    emissiveIntensity: 0.0,
    roughness: 0.15,
    metalness: 0.6,
  });

  const all = [
    terrain,
    water,
    concrete,
    concreteTrim,
    asphaltRoad,
    dirtRoad,
    containerOlive,
    containerRust,
    containerSlate,
    metalFrame,
    crateWood,
    doorWood,
    roofMat,
    rock,
    treeTrunk,
    treeCanopy,
    grassTuft,
    siloMetal,
    lighthouseWhite,
    lighthouseRed,
    lampGlow,
    windowGlow,
  ];

  return {
    terrain,
    water,
    waterUniforms,
    concrete,
    concreteTrim,
    asphaltRoad,
    dirtRoad,
    containerOlive,
    containerRust,
    containerSlate,
    metalFrame,
    crateWood,
    doorWood,
    roofMat,
    rock,
    treeTrunk,
    treeCanopy,
    grassTuft,
    siloMetal,
    lighthouseWhite,
    lighthouseRed,
    lampGlow,
    windowGlow,
    dispose: () => {
      for (const mat of all) mat.dispose();
    },
  };
}
