import * as THREE from 'three';
import type { GraphicsConfig } from '../../shared/graphicsPresets.ts';
import type { TimeOfDayMode, WeatherMode } from '../../shared/types.ts';
import type { WorldMaterials } from './materials.ts';

interface TimePalette {
  skyZenith: THREE.Color;
  skyHorizon: THREE.Color;
  fog: THREE.Color;
  sunColor: THREE.Color;
  sunIntensity: number;
  sunPos: THREE.Vector3;
  hemiSky: THREE.Color;
  hemiGround: THREE.Color;
  hemiIntensity: number;
  rimColor: THREE.Color;
  rimIntensity: number;
  starOpacity: number;
  emissiveLevel: number;
  exposure: number;
  waterColor: THREE.Color;
  cloudTint: THREE.Color;
}

const TIME_PALETTES: Record<TimeOfDayMode, TimePalette> = {
  dawn: {
    skyZenith: new THREE.Color(0x3a5478),
    skyHorizon: new THREE.Color(0xe6ab8c),
    fog: new THREE.Color(0xdba894),
    sunColor: new THREE.Color(0xffc992),
    sunIntensity: 1.55,
    sunPos: new THREE.Vector3(-85, 28, 52),
    hemiSky: new THREE.Color(0xf0c9b8),
    hemiGround: new THREE.Color(0x4b433c),
    hemiIntensity: 0.68,
    rimColor: new THREE.Color(0x889ec4),
    rimIntensity: 0.42,
    starOpacity: 0.16,
    emissiveLevel: 0.55,
    exposure: 1.06,
    waterColor: new THREE.Color(0x28566e),
    cloudTint: new THREE.Color(0xf6cfb9),
  },
  day: {
    skyZenith: new THREE.Color(0x2f6ba8),
    skyHorizon: new THREE.Color(0xc2dce9),
    fog: new THREE.Color(0xc2dce9),
    sunColor: new THREE.Color(0xfff1d6),
    sunIntensity: 2.05,
    sunPos: new THREE.Vector3(64, 96, 48),
    hemiSky: new THREE.Color(0xcbe4f9),
    hemiGround: new THREE.Color(0x5c5340),
    hemiIntensity: 0.82,
    rimColor: new THREE.Color(0x9bc4e8),
    rimIntensity: 0.48,
    starOpacity: 0.0,
    emissiveLevel: 0.0,
    exposure: 1.1,
    waterColor: new THREE.Color(0x165e78),
    cloudTint: new THREE.Color(0xf5f9fc),
  },
  sunset: {
    skyZenith: new THREE.Color(0x2d3f63),
    skyHorizon: new THREE.Color(0xe68c5e),
    fog: new THREE.Color(0xd08866),
    sunColor: new THREE.Color(0xffa466),
    sunIntensity: 1.75,
    sunPos: new THREE.Vector3(92, 24, -46),
    hemiSky: new THREE.Color(0xecad8a),
    hemiGround: new THREE.Color(0x473a32),
    hemiIntensity: 0.64,
    rimColor: new THREE.Color(0x6c7ca8),
    rimIntensity: 0.45,
    starOpacity: 0.3,
    emissiveLevel: 0.9,
    exposure: 1.04,
    waterColor: new THREE.Color(0x224a64),
    cloudTint: new THREE.Color(0xf7be97),
  },
  night: {
    skyZenith: new THREE.Color(0x070d18),
    skyHorizon: new THREE.Color(0x162438),
    fog: new THREE.Color(0x132032),
    sunColor: new THREE.Color(0xa6c4ec),
    sunIntensity: 0.78,
    sunPos: new THREE.Vector3(-56, 78, -62),
    hemiSky: new THREE.Color(0x3a4f70),
    hemiGround: new THREE.Color(0x1d232b),
    hemiIntensity: 0.58,
    rimColor: new THREE.Color(0x4e6791),
    rimIntensity: 0.4,
    starOpacity: 0.95,
    emissiveLevel: 1.7,
    exposure: 1.2,
    waterColor: new THREE.Color(0x0a1f2e),
    cloudTint: new THREE.Color(0x233349),
  },
};

const _tmpZenith = new THREE.Color();
const _tmpHorizon = new THREE.Color();
const _tmpFog = new THREE.Color();
const _tmpCloudTint = new THREE.Color();
const _tmpFogTint = new THREE.Color(0xcbd5db);
const _tmpMoonColor = new THREE.Color(0xdbe8ff);
const _tmpSunOffset = new THREE.Vector3();
const _tmpSunDir = new THREE.Vector3();

/**
 * Manages atmospheric Rayleigh/Mie sky dome shader, dual-altitude drifting fBM clouds,
 * dynamic day/night lighting, starfield, fog, water sky/sun sync, and camera-anchored rain.
 */
export class EnvironmentSystem {
  private group = new THREE.Group();
  private scene: THREE.Scene;
  private renderer: THREE.WebGLRenderer;
  private sunLight: THREE.DirectionalLight;
  private hemiLight: THREE.HemisphereLight;
  private rimLight: THREE.DirectionalLight;
  private materials: WorldMaterials;

  private skyDome: THREE.Mesh;
  private skyMat: THREE.ShaderMaterial;
  private starField: THREE.Points;
  private starMat: THREE.PointsMaterial;
  private sunDisc: THREE.Mesh;
  private sunDiscMat: THREE.MeshBasicMaterial;
  private rainLines: THREE.LineSegments;
  private rainMat: THREE.LineBasicMaterial;
  private rainPositions: Float32Array;
  private readonly RAIN_COUNT = 520;
  private cloudLayerLow: THREE.Mesh;
  private cloudLayerHigh: THREE.Mesh;
  private cloudMatLow: THREE.MeshBasicMaterial;
  private cloudMatHigh: THREE.MeshBasicMaterial;
  private cloudMapLow: THREE.CanvasTexture;
  private cloudMapHigh: THREE.CanvasTexture;

  private timeOfDay: TimeOfDayMode = 'day';
  private weather: WeatherMode = 'clear';
  private autoCycle = false;
  private cyclePhase = 0.25;
  private currentFogNear = 120;
  private currentFogFar = 350;
  private targetFogNear = 120;
  private targetFogFar = 350;
  private lastSunTargetX = Infinity;
  private lastSunTargetZ = Infinity;

  private geometries: THREE.BufferGeometry[] = [];

  constructor(
    scene: THREE.Scene,
    renderer: THREE.WebGLRenderer,
    sunLight: THREE.DirectionalLight,
    hemiLight: THREE.HemisphereLight,
    rimLight: THREE.DirectionalLight,
    materials: WorldMaterials,
    cloudTexture: THREE.CanvasTexture,
    initialConfig: GraphicsConfig
  ) {
    this.scene = scene;
    this.renderer = renderer;
    this.sunLight = sunLight;
    this.hemiLight = hemiLight;
    this.rimLight = rimLight;
    this.materials = materials;
    this.currentFogNear = initialConfig.fogNear;
    this.currentFogFar = initialConfig.fogFar;
    this.targetFogNear = initialConfig.fogNear;
    this.targetFogFar = initialConfig.fogFar;

    // 1. Procedural Atmospheric Sky Dome Shader (gradient + solar Mie glow)
    const skyGeo = new THREE.SphereGeometry(590, 28, 18);
    this.geometries.push(skyGeo);
    const p0 = TIME_PALETTES[this.timeOfDay];
    this.skyMat = new THREE.ShaderMaterial({
      side: THREE.BackSide,
      depthWrite: false,
      fog: false,
      uniforms: {
        uZenith: { value: p0.skyZenith.clone() },
        uHorizon: { value: p0.skyHorizon.clone() },
        uSunColor: { value: p0.sunColor.clone() },
        uSunDir: { value: p0.sunPos.clone().normalize() },
      },
      vertexShader: `
        varying vec3 vWorldDir;
        void main() {
          vWorldDir = normalize(position);
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }
      `,
      fragmentShader: `
        uniform vec3 uZenith;
        uniform vec3 uHorizon;
        uniform vec3 uSunColor;
        uniform vec3 uSunDir;
        varying vec3 vWorldDir;
        void main() {
          vec3 dir = normalize(vWorldDir);
          float elev = clamp(dir.y, 0.0, 1.0);
          vec3 sky = mix(uHorizon, uZenith, pow(elev, 0.52));
          // Subtle horizon atmospheric haze
          float haze = pow(1.0 - elev, 5.0);
          sky = mix(sky, uHorizon * 1.04, haze * 0.42);
          // Mie solar scattering halo + soft disc
          float sunDot = max(dot(dir, normalize(uSunDir)), 0.0);
          float halo = pow(sunDot, 10.0) * 0.28 + pow(sunDot, 96.0) * 0.45;
          sky += uSunColor * halo * smoothstep(-0.08, 0.14, dir.y);
          gl_FragColor = vec4(sky, 1.0);
        }
      `,
    });
    this.skyDome = new THREE.Mesh(skyGeo, this.skyMat);
    this.skyDome.frustumCulled = false;
    this.group.add(this.skyDome);

    // 2. Procedural Starfield dome (visible at dawn/sunset/night)
    const starCount = 520;
    const starPos = new Float32Array(starCount * 3);
    for (let i = 0; i < starCount; i++) {
      const a = ((Math.sin(i * 19.3) * 43758.5) % 1) * Math.PI * 2;
      const elev = 0.14 + Math.abs((Math.cos(i * 37.7) * 29834.1) % 1) * 0.84;
      const r = 510;
      starPos[i * 3] = Math.cos(a) * Math.cos(elev * Math.PI * 0.5) * r;
      starPos[i * 3 + 1] = Math.sin(elev * Math.PI * 0.5) * r;
      starPos[i * 3 + 2] = Math.sin(a) * Math.cos(elev * Math.PI * 0.5) * r;
    }
    const starGeo = new THREE.BufferGeometry();
    starGeo.setAttribute('position', new THREE.BufferAttribute(starPos, 3));
    this.geometries.push(starGeo);
    this.starMat = new THREE.PointsMaterial({
      color: 0xeaf2ff,
      size: 2.3,
      sizeAttenuation: true,
      transparent: true,
      opacity: 0,
      depthWrite: false,
      fog: false,
    });
    this.starField = new THREE.Points(starGeo, this.starMat);
    this.group.add(this.starField);

    // 3. Crisp Sun / Moon disc in sky dome
    const discGeo = new THREE.SphereGeometry(16, 16, 12);
    this.geometries.push(discGeo);
    this.sunDiscMat = new THREE.MeshBasicMaterial({ color: 0xfff5d4, fog: false });
    this.sunDisc = new THREE.Mesh(discGeo, this.sunDiscMat);
    this.group.add(this.sunDisc);

    // 4. Dual-altitude drifting volumetric-style fBM cloud canopy
    this.cloudMapLow = cloudTexture;
    this.cloudMapHigh = cloudTexture.clone();
    this.cloudMapHigh.repeat.set(3.8, 3.8);
    this.cloudMapHigh.offset.set(0.35, 0.22);
    this.cloudMapHigh.needsUpdate = true;

    const cloudGeoLow = new THREE.PlaneGeometry(1260, 1260, 1, 1);
    cloudGeoLow.rotateX(Math.PI / 2);
    this.geometries.push(cloudGeoLow);
    this.cloudMatLow = new THREE.MeshBasicMaterial({
      map: this.cloudMapLow,
      color: p0.cloudTint.clone(),
      transparent: true,
      opacity: 0.52,
      side: THREE.DoubleSide,
      depthWrite: false,
      fog: true,
    });
    this.cloudLayerLow = new THREE.Mesh(cloudGeoLow, this.cloudMatLow);
    this.cloudLayerLow.position.y = 148;
    this.group.add(this.cloudLayerLow);

    const cloudGeoHigh = new THREE.PlaneGeometry(1420, 1420, 1, 1);
    cloudGeoHigh.rotateX(Math.PI / 2);
    this.geometries.push(cloudGeoHigh);
    this.cloudMatHigh = new THREE.MeshBasicMaterial({
      map: this.cloudMapHigh,
      color: p0.cloudTint.clone(),
      transparent: true,
      opacity: 0.28,
      side: THREE.DoubleSide,
      depthWrite: false,
      fog: true,
    });
    this.cloudLayerHigh = new THREE.Mesh(cloudGeoHigh, this.cloudMatHigh);
    this.cloudLayerHigh.position.y = 196;
    this.cloudLayerHigh.visible = initialConfig.cloudLayers >= 2;
    this.group.add(this.cloudLayerHigh);

    // 5. Camera-anchored rain streaks (LineSegments, zero GC)
    const rainGeo = new THREE.BufferGeometry();
    this.rainPositions = new Float32Array(this.RAIN_COUNT * 6);
    for (let i = 0; i < this.RAIN_COUNT; i++) {
      const rx = (Math.random() - 0.5) * 46;
      const ry = Math.random() * 24;
      const rz = (Math.random() - 0.5) * 46;
      const idx = i * 6;
      this.rainPositions[idx] = rx;
      this.rainPositions[idx + 1] = ry;
      this.rainPositions[idx + 2] = rz;
      this.rainPositions[idx + 3] = rx - 0.14;
      this.rainPositions[idx + 4] = ry - 1.2;
      this.rainPositions[idx + 5] = rz + 0.08;
    }
    rainGeo.setAttribute('position', new THREE.BufferAttribute(this.rainPositions, 3));
    this.geometries.push(rainGeo);
    this.rainMat = new THREE.LineBasicMaterial({
      color: 0xc8dced,
      transparent: true,
      opacity: 0.5,
      depthWrite: false,
    });
    this.rainLines = new THREE.LineSegments(rainGeo, this.rainMat);
    this.rainLines.visible = false;
    this.rainLines.frustumCulled = false;
    this.group.add(this.rainLines);

    scene.add(this.group);
    this.applyImmediate(initialConfig);
  }

  public setTimeOfDay(mode: TimeOfDayMode): void {
    this.timeOfDay = mode;
  }

  public setWeather(mode: WeatherMode): void {
    this.weather = mode;
  }

  public setAutoCycle(enabled: boolean): void {
    this.autoCycle = enabled;
  }

  public getTimeOfDay(): TimeOfDayMode {
    return this.timeOfDay;
  }

  public getWeather(): WeatherMode {
    return this.weather;
  }

  private applyImmediate(config: GraphicsConfig): void {
    const p = TIME_PALETTES[this.timeOfDay];
    this.scene.background = p.skyHorizon.clone();
    this.scene.fog = new THREE.Fog(p.fog.getHex(), config.fogNear, config.fogFar);
    this.sunLight.color.copy(p.sunColor);
    this.sunLight.intensity = p.sunIntensity;
    this.hemiLight.color.copy(p.hemiSky);
    this.hemiLight.groundColor.copy(p.hemiGround);
    this.hemiLight.intensity = p.hemiIntensity;
    this.rimLight.color.copy(p.rimColor);
    this.rimLight.intensity = p.rimIntensity;
    this.starMat.opacity = p.starOpacity;
    this.materials.windowGlow.emissiveIntensity = p.emissiveLevel;
    this.materials.lampGlow.emissiveIntensity = Math.max(0.2, p.emissiveLevel * 1.1);
    this.materials.waterUniforms.uSunDir.value.copy(p.sunPos).normalize();
    this.materials.waterUniforms.uSunColor.value.copy(p.sunColor);
    this.materials.waterUniforms.uSkyColor.value.copy(p.skyHorizon);
    this.materials.waterUniforms.uReflectStrength.value = config.waterReflections ? 0.85 : 0.25;
  }

  public update(dt: number, cameraPos: THREE.Vector3, config: GraphicsConfig): void {
    if (this.autoCycle) {
      this.cyclePhase = (this.cyclePhase + dt * 0.012) % 1;
      const modes: TimeOfDayMode[] = ['dawn', 'day', 'sunset', 'night'];
      this.timeOfDay = modes[Math.floor(this.cyclePhase * 4) % 4];
    }

    const p = TIME_PALETTES[this.timeOfDay];
    const blend = 1 - Math.exp(-2.8 * dt);

    const isFoggy = this.weather === 'fog';
    const isRain = this.weather === 'rain';
    const isOvercast = this.weather === 'overcast';

    const fogNearScale = isFoggy ? 0.24 : isRain ? 0.42 : isOvercast ? 0.72 : 1.0;
    const fogFarScale = isFoggy ? 0.38 : isRain ? 0.56 : isOvercast ? 0.78 : 1.0;
    this.targetFogNear = config.fogNear * fogNearScale;
    this.targetFogFar = config.fogFar * fogFarScale;
    this.currentFogNear = THREE.MathUtils.lerp(this.currentFogNear, this.targetFogNear, blend);
    this.currentFogFar = THREE.MathUtils.lerp(this.currentFogFar, this.targetFogFar, blend);

    _tmpZenith.copy(p.skyZenith);
    _tmpHorizon.copy(p.skyHorizon);
    _tmpFog.copy(p.fog);
    _tmpCloudTint.copy(p.cloudTint);
    if (isRain || isOvercast) {
      const m = isRain ? 0.62 : 0.8;
      _tmpZenith.multiplyScalar(m);
      _tmpHorizon.multiplyScalar(m);
      _tmpFog.multiplyScalar(isRain ? 0.66 : 0.84);
      _tmpCloudTint.multiplyScalar(isRain ? 0.56 : 0.78);
    } else if (isFoggy) {
      _tmpFog.lerp(_tmpFogTint, this.timeOfDay === 'night' ? 0.14 : 0.52);
      _tmpZenith.lerp(_tmpFog, 0.5);
      _tmpHorizon.lerp(_tmpFog, 0.65);
    }

    // Update sky dome shader uniforms
    this.skyDome.position.copy(cameraPos);
    (this.skyMat.uniforms.uZenith.value as THREE.Color).lerp(_tmpZenith, blend);
    (this.skyMat.uniforms.uHorizon.value as THREE.Color).lerp(_tmpHorizon, blend);
    (this.skyMat.uniforms.uSunColor.value as THREE.Color).lerp(p.sunColor, blend);
    _tmpSunDir.copy(p.sunPos).normalize();
    (this.skyMat.uniforms.uSunDir.value as THREE.Vector3).lerp(_tmpSunDir, blend).normalize();

    if (this.scene.background instanceof THREE.Color) {
      this.scene.background.lerp(_tmpHorizon, blend);
    }
    if (this.scene.fog instanceof THREE.Fog) {
      this.scene.fog.color.lerp(_tmpFog, blend);
      this.scene.fog.near = this.currentFogNear;
      this.scene.fog.far = this.currentFogFar;
    }

    const weatherSunDim = isRain ? 0.48 : isOvercast ? 0.65 : isFoggy ? 0.72 : 1.0;
    this.sunLight.color.lerp(p.sunColor, blend);
    this.sunLight.intensity = THREE.MathUtils.lerp(
      this.sunLight.intensity,
      p.sunIntensity * weatherSunDim,
      blend
    );
    this.hemiLight.color.lerp(p.hemiSky, blend);
    this.hemiLight.groundColor.lerp(p.hemiGround, blend);
    this.hemiLight.intensity = THREE.MathUtils.lerp(this.hemiLight.intensity, p.hemiIntensity, blend);
    this.rimLight.color.lerp(p.rimColor, blend);
    this.rimLight.intensity = THREE.MathUtils.lerp(this.rimLight.intensity, p.rimIntensity, blend);
    this.renderer.toneMappingExposure = THREE.MathUtils.lerp(
      this.renderer.toneMappingExposure,
      p.exposure,
      blend
    );

    // Sync water shader sun/sky reflection uniforms
    this.materials.waterUniforms.uSunDir.value.copy(_tmpSunDir);
    this.materials.waterUniforms.uSunColor.value.lerp(p.sunColor, blend);
    this.materials.waterUniforms.uSkyColor.value.lerp(_tmpHorizon, blend);
    this.materials.waterUniforms.uReflectStrength.value = THREE.MathUtils.lerp(
      this.materials.waterUniforms.uReflectStrength.value,
      config.waterReflections ? (isRain ? 0.55 : 0.88) : 0.25,
      blend
    );

    // Keep tight directional shadow frustum tracking the player
    if (
      Math.abs(cameraPos.x - this.lastSunTargetX) > 0.08 ||
      Math.abs(cameraPos.z - this.lastSunTargetZ) > 0.08
    ) {
      this.lastSunTargetX = cameraPos.x;
      this.lastSunTargetZ = cameraPos.z;
      _tmpSunOffset.copy(p.sunPos);
      this.sunLight.position.set(
        cameraPos.x + _tmpSunOffset.x,
        cameraPos.y + _tmpSunOffset.y,
        cameraPos.z + _tmpSunOffset.z
      );
      this.sunLight.target.position.set(cameraPos.x, 0, cameraPos.z);
      this.sunLight.target.updateMatrixWorld();
    }

    // Starfield & sun/moon disc
    this.starField.position.set(cameraPos.x, 0, cameraPos.z);
    const targetStars = isRain || isOvercast ? 0 : p.starOpacity;
    this.starMat.opacity = THREE.MathUtils.lerp(this.starMat.opacity, targetStars, blend);

    this.sunDisc.position.set(
      cameraPos.x + p.sunPos.x * 4.4,
      Math.max(16, p.sunPos.y * 4.0),
      cameraPos.z + p.sunPos.z * 4.4
    );
    this.sunDiscMat.color.copy(this.timeOfDay === 'night' ? _tmpMoonColor : p.sunColor);

    // Drifting dual-altitude cloud canopy
    const cloudSpeed = isRain ? 0.018 : isOvercast ? 0.01 : 0.0055;
    this.cloudMapLow.offset.x = (this.cloudMapLow.offset.x + dt * cloudSpeed) % 1;
    this.cloudMapLow.offset.y = (this.cloudMapLow.offset.y + dt * cloudSpeed * 0.4) % 1;
    this.cloudLayerLow.position.x = cameraPos.x;
    this.cloudLayerLow.position.z = cameraPos.z;
    const lowOpacity = isRain ? 0.92 : isOvercast ? 0.78 : isFoggy ? 0.65 : 0.52;
    this.cloudMatLow.opacity = THREE.MathUtils.lerp(this.cloudMatLow.opacity, lowOpacity, blend);
    this.cloudMatLow.color.lerp(_tmpCloudTint, blend);

    this.cloudLayerHigh.visible = config.cloudLayers >= 2;
    if (this.cloudLayerHigh.visible) {
      this.cloudMapHigh.offset.x = (this.cloudMapHigh.offset.x - dt * cloudSpeed * 0.55 + 1) % 1;
      this.cloudMapHigh.offset.y = (this.cloudMapHigh.offset.y + dt * cloudSpeed * 0.22) % 1;
      this.cloudLayerHigh.position.x = cameraPos.x;
      this.cloudLayerHigh.position.z = cameraPos.z;
      const highOpacity = isRain ? 0.65 : isOvercast ? 0.5 : 0.28;
      this.cloudMatHigh.opacity = THREE.MathUtils.lerp(this.cloudMatHigh.opacity, highOpacity, blend);
      this.cloudMatHigh.color.lerp(_tmpCloudTint, blend);
    }

    // Water color tint + emissive night lights
    this.materials.water.color.lerp(p.waterColor, blend);
    const emTarget = isRain ? Math.max(p.emissiveLevel, 0.55) : p.emissiveLevel;
    this.materials.windowGlow.emissiveIntensity = THREE.MathUtils.lerp(
      this.materials.windowGlow.emissiveIntensity,
      emTarget,
      blend
    );
    this.materials.lampGlow.emissiveIntensity = THREE.MathUtils.lerp(
      this.materials.lampGlow.emissiveIntensity,
      Math.max(0.22, emTarget * 1.15),
      blend
    );

    // Animate rain streaks anchored smoothly around camera
    this.rainLines.visible = isRain;
    if (isRain) {
      this.rainLines.position.set(cameraPos.x, cameraPos.y - 6, cameraPos.z);
      const posArr = this.rainPositions;
      const dropSpeed = 24 * dt;
      for (let i = 0; i < this.RAIN_COUNT; i++) {
        const idx = i * 6;
        posArr[idx + 1] -= dropSpeed;
        posArr[idx + 4] -= dropSpeed;
        if (posArr[idx + 1] < -8) {
          const resetY = 18 + (i % 7) * 1.4;
          posArr[idx + 1] = resetY;
          posArr[idx + 4] = resetY - 1.2;
        }
      }
      (this.rainLines.geometry.attributes.position as THREE.BufferAttribute).needsUpdate = true;
    }
  }

  public dispose(): void {
    this.scene.remove(this.group);
    this.skyMat.dispose();
    this.starMat.dispose();
    this.sunDiscMat.dispose();
    this.cloudMatLow.dispose();
    this.cloudMatHigh.dispose();
    this.cloudMapHigh.dispose();
    this.rainMat.dispose();
    for (const g of this.geometries) g.dispose();
  }
}
