import * as THREE from 'three';
import type { ProceduralTextureSet } from './textures.ts';

export interface WaterUniforms {
  uTime: { value: number };
  uSunDir: { value: THREE.Vector3 };
  uSunColor: { value: THREE.Color };
  uSkyColor: { value: THREE.Color };
  uReflectStrength: { value: number };
}

export interface WorldMaterials {
  terrain: THREE.MeshStandardMaterial;
  water: THREE.MeshStandardMaterial;
  waterUniforms: WaterUniforms;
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
    bumpMap: textures.terrainBump,
    bumpScale: 0.14,
    roughnessMap: textures.terrainRough,
    vertexColors: true,
    roughness: 1.0,
    metalness: 0.02,
  });

  // Upgraded animated ocean & river shader extending MeshStandardMaterial for real PBR lighting,
  // multi-octave Gerstner ripples, Fresnel sky reflection, sun specular glint, and crest foam.
  const waterUniforms: WaterUniforms = {
    uTime: { value: 0 },
    uSunDir: { value: new THREE.Vector3(0.45, 0.72, 0.35).normalize() },
    uSunColor: { value: new THREE.Color(0xfff1d6) },
    uSkyColor: { value: new THREE.Color(0x9bcbe8) },
    uReflectStrength: { value: 0.85 },
  };

  const water = new THREE.MeshStandardMaterial({
    color: 0x165a73,
    roughness: 0.14,
    metalness: 0.48,
    transparent: true,
    opacity: 0.88,
  });
  water.onBeforeCompile = (shader) => {
    shader.uniforms.uTime = waterUniforms.uTime;
    shader.uniforms.uSunDir = waterUniforms.uSunDir;
    shader.uniforms.uSunColor = waterUniforms.uSunColor;
    shader.uniforms.uSkyColor = waterUniforms.uSkyColor;
    shader.uniforms.uReflectStrength = waterUniforms.uReflectStrength;

    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
        uniform float uTime;
        varying vec3 vWaterWorldPos;`
      )
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
        vec4 wPos = modelMatrix * vec4(transformed, 1.0);
        float w1 = sin(wPos.x * 0.10 + uTime * 1.15) * 0.09;
        float w2 = cos(wPos.z * 0.085 - uTime * 0.92) * 0.07;
        float w3 = sin((wPos.x * 0.18 - wPos.z * 0.14) + uTime * 1.75) * 0.035;
        transformed.y += w1 + w2 + w3;
        wPos.y += w1 + w2 + w3;
        vWaterWorldPos = wPos.xyz;`
      );

    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
        uniform float uTime;
        uniform vec3 uSunDir;
        uniform vec3 uSunColor;
        uniform vec3 uSkyColor;
        uniform float uReflectStrength;
        varying vec3 vWaterWorldPos;`
      )
      .replace(
        '#include <color_fragment>',
        `#include <color_fragment>
        vec2 p = vWaterWorldPos.xz;
        float r1 = sin(p.x * 0.42 + uTime * 1.45) * cos(p.y * 0.36 - uTime * 1.12);
        float r2 = sin((p.x * 0.95 - p.y * 0.82) - uTime * 1.95) * 0.5;
        float r3 = cos((p.x * 1.75 + p.y * 1.35) + uTime * 2.35) * 0.25;
        vec3 rippleN = normalize(vec3((r1 + r2) * 0.09, 1.0, (r2 + r3) * 0.09));
        vec3 viewD = normalize(cameraPosition - vWaterWorldPos);
        float fresnel = pow(1.0 - max(dot(viewD, rippleN), 0.0), 3.4);
        vec3 reflectCol = mix(diffuseColor.rgb * 1.35, uSkyColor, clamp(0.28 + fresnel * 0.72, 0.0, 1.0));
        diffuseColor.rgb = mix(diffuseColor.rgb, reflectCol, clamp(fresnel * uReflectStrength + 0.12, 0.0, 0.92));

        // Sun specular sparkle highlight
        vec3 halfV = normalize(uSunDir + viewD);
        float sunSpec = pow(max(dot(rippleN, halfV), 0.0), 160.0) * uReflectStrength;
        diffuseColor.rgb += uSunColor * sunSpec * 1.35;

        // Subtle animated white wave crest foam
        float crest = smoothstep(0.68, 1.15, r1 + r2 * 0.7);
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.84, 0.92, 0.96), crest * 0.24);`
      );
  };

  const concrete = new THREE.MeshStandardMaterial({
    map: textures.concrete,
    bumpMap: textures.concreteBump,
    bumpScale: 0.08,
    roughnessMap: textures.concreteRough,
    color: 0xd0d2cd,
    roughness: 1.0,
    metalness: 0.04,
  });

  const concreteTrim = new THREE.MeshStandardMaterial({
    bumpMap: textures.concreteBump,
    bumpScale: 0.04,
    color: 0x737980,
    roughness: 0.72,
    metalness: 0.14,
  });

  const asphaltRoad = new THREE.MeshStandardMaterial({
    map: textures.asphalt,
    bumpMap: textures.asphaltBump,
    bumpScale: 0.05,
    roughnessMap: textures.asphaltRough,
    color: 0xcbd0d4,
    roughness: 1.0,
    metalness: 0.04,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -2,
  });

  const dirtRoad = new THREE.MeshStandardMaterial({
    map: textures.terrain,
    bumpMap: textures.terrainBump,
    bumpScale: 0.12,
    color: 0x99835f,
    roughness: 0.95,
    metalness: 0.02,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -2,
  });

  const containerOlive = new THREE.MeshStandardMaterial({
    map: textures.containerRib,
    bumpMap: textures.containerBump,
    bumpScale: 0.1,
    color: 0x55684a,
    roughness: 0.56,
    metalness: 0.42,
  });

  const containerRust = new THREE.MeshStandardMaterial({
    map: textures.containerRib,
    bumpMap: textures.containerBump,
    bumpScale: 0.11,
    color: 0xa1593f,
    roughness: 0.64,
    metalness: 0.36,
  });

  const containerSlate = new THREE.MeshStandardMaterial({
    map: textures.containerRib,
    bumpMap: textures.containerBump,
    bumpScale: 0.1,
    color: 0x455c72,
    roughness: 0.52,
    metalness: 0.46,
  });

  const metalFrame = new THREE.MeshStandardMaterial({
    bumpMap: textures.metalBump,
    bumpScale: 0.03,
    color: 0x2c343d,
    roughness: 0.34,
    metalness: 0.82,
  });

  const crateWood = new THREE.MeshStandardMaterial({
    map: textures.crateWood,
    bumpMap: textures.crateBump,
    bumpScale: 0.07,
    roughness: 0.84,
    metalness: 0.04,
  });

  const doorWood = new THREE.MeshStandardMaterial({
    map: textures.woodPlank,
    bumpMap: textures.woodBump,
    bumpScale: 0.06,
    color: 0xc2986c,
    roughness: 0.72,
    metalness: 0.05,
  });

  const roofMat = new THREE.MeshStandardMaterial({
    map: textures.roofTile,
    bumpMap: textures.roofBump,
    bumpScale: 0.09,
    color: 0xcad2da,
    roughness: 0.76,
    metalness: 0.16,
  });

  const rock = new THREE.MeshStandardMaterial({
    map: textures.rock,
    bumpMap: textures.rockBump,
    bumpScale: 0.14,
    roughness: 0.9,
    metalness: 0.05,
  });

  const treeTrunk = new THREE.MeshStandardMaterial({
    map: textures.bark,
    bumpMap: textures.barkBump,
    bumpScale: 0.12,
    roughness: 0.94,
    metalness: 0.02,
  });

  const treeCanopy = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    roughness: 0.82,
    metalness: 0.02,
  });

  const grassTuft = new THREE.MeshStandardMaterial({
    map: textures.grassBlade,
    alphaTest: 0.42,
    side: THREE.DoubleSide,
    roughness: 0.88,
    metalness: 0.0,
  });

  const siloMetal = new THREE.MeshStandardMaterial({
    bumpMap: textures.metalBump,
    bumpScale: 0.04,
    color: 0xc2cbd2,
    roughness: 0.3,
    metalness: 0.78,
  });

  const lighthouseWhite = new THREE.MeshStandardMaterial({
    bumpMap: textures.concreteBump,
    bumpScale: 0.03,
    color: 0xf0eee8,
    roughness: 0.68,
    metalness: 0.05,
  });

  const lighthouseRed = new THREE.MeshStandardMaterial({
    color: 0xa8382d,
    roughness: 0.58,
    metalness: 0.1,
  });

  const lampGlow = new THREE.MeshStandardMaterial({
    color: 0xfff3c4,
    emissive: 0xffc864,
    emissiveIntensity: 0.25,
    roughness: 0.28,
    metalness: 0.12,
  });

  const windowGlow = new THREE.MeshStandardMaterial({
    color: 0x263440,
    emissive: 0xffbe66,
    emissiveIntensity: 0.0,
    roughness: 0.12,
    metalness: 0.72,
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
