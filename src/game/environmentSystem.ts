import * as THREE from 'three';
import type { GraphicsConfig } from '../../shared/graphicsPresets.ts';
import type { TimeOfDayMode, WeatherMode } from '../../shared/types.ts';
import type { WorldMaterials } from './materials.ts';

interface TimePalette {
  sky: THREE.Color;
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
}

const TIME_PALETTES: Record<TimeOfDayMode, TimePalette> = {
  dawn: {
    sky: new THREE.Color(0xd9a794),
    fog: new THREE.Color(0xd1a496),
    sunColor: new THREE.Color(0xffc992),
    sunIntensity: 1.5,
    sunPos: new THREE.Vector3(-85, 28, 52),
    hemiSky: new THREE.Color(0xf0c9b8),
    hemiGround: new THREE.Color(0x4b433c),
    hemiIntensity: 0.65,
    rimColor: new THREE.Color(0x889ec4),
    rimIntensity: 0.4,
    starOpacity: 0.15,
    emissiveLevel: 0.55,
    exposure: 1.05,
    waterColor: new THREE.Color(0x2d586e),
  },
  day: {
    sky: new THREE.Color(0xc5dce8),
    fog: new THREE.Color(0xc5dce8),
    sunColor: new THREE.Color(0xfff1d6),
    sunIntensity: 1.9,
    sunPos: new THREE.Vector3(64, 96, 48),
    hemiSky: new THREE.Color(0xcbe4f9),
    hemiGround: new THREE.Color(0x5c5340),
    hemiIntensity: 0.78,
    rimColor: new THREE.Color(0x9bc4e8),
    rimIntensity: 0.45,
    starOpacity: 0.0,
    emissiveLevel: 0.0,
    exposure: 1.1,
    waterColor: new THREE.Color(0x1c637c),
  },
  sunset: {
    sky: new THREE.Color(0xd98a68),
    fog: new THREE.Color(0xc98268),
    sunColor: new THREE.Color(0xffa466),
    sunIntensity: 1.65,
    sunPos: new THREE.Vector3(92, 24, -46),
    hemiSky: new THREE.Color(0xecad8a),
    hemiGround: new THREE.Color(0x473a32),
    hemiIntensity: 0.62,
    rimColor: new THREE.Color(0x6c7ca8),
    rimIntensity: 0.42,
    starOpacity: 0.28,
    emissiveLevel: 0.85,
    exposure: 1.02,
    waterColor: new THREE.Color(0x274c66),
  },
  night: {
    sky: new THREE.Color(0x111a28),
    fog: new THREE.Color(0x131e2f),
    sunColor: new THREE.Color(0x9cb8e2),
    sunIntensity: 0.72,
    sunPos: new THREE.Vector3(-56, 78, -62),
    hemiSky: new THREE.Color(0x3a4f70),
    hemiGround: new THREE.Color(0x1d232b),
    hemiIntensity: 0.56,
    rimColor: new THREE.Color(0x4e6791),
    rimIntensity: 0.38,
    starOpacity: 0.92,
    emissiveLevel: 1.65,
    exposure: 1.18,
    waterColor: new THREE.Color(0x0c2130),
  },
};

const _tmpSky = new THREE.Color();
const _tmpFog = new THREE.Color();
const _tmpFogTint = new THREE.Color(0xcbd5db);
const _tmpMoonColor = new THREE.Color(0xdbe8ff);
const _tmpSunOffset = new THREE.Vector3();

/**
 * Manages day/night lighting, sky dome celestial disc + starfield, atmospheric fog,
 * cloud canopy, and camera-anchored rain streaks with zero per-frame allocations.
 */
export class EnvironmentSystem {
  private group = new THREE.Group();
  private scene: THREE.Scene;
  private renderer: THREE.WebGLRenderer;
  private sunLight: THREE.DirectionalLight;
  private hemiLight: THREE.HemisphereLight;
  private rimLight: THREE.DirectionalLight;
  private materials: WorldMaterials;

  private starField: THREE.Points;
  private starMat: THREE.PointsMaterial;
  private sunDisc: THREE.Mesh;
  private sunDiscMat: THREE.MeshBasicMaterial;
  private rainLines: THREE.LineSegments;
  private rainMat: THREE.LineBasicMaterial;
  private rainPositions: Float32Array;
  private readonly RAIN_COUNT = 520;
  private cloudLayer: THREE.Mesh;
  private cloudMat: THREE.MeshBasicMaterial;

  private timeOfDay: TimeOfDayMode = 'day';
  private weather: WeatherMode = 'clear';
  private autoCycle = false;
  private cyclePhase = 0.25;
  private currentFogNear = 110;
  private currentFogFar = 320;
  private targetFogNear = 110;
  private targetFogFar = 320;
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

    // 1. Procedural Starfield dome (visible at dawn/sunset/night)
    const starCount = 480;
    const starPos = new Float32Array(starCount * 3);
    for (let i = 0; i < starCount; i++) {
      const a = ((Math.sin(i * 19.3) * 43758.5) % 1) * Math.PI * 2;
      const elev = 0.14 + Math.abs((Math.cos(i * 37.7) * 29834.1) % 1) * 0.84;
      const r = 460;
      starPos[i * 3] = Math.cos(a) * Math.cos(elev * Math.PI * 0.5) * r;
      starPos[i * 3 + 1] = Math.sin(elev * Math.PI * 0.5) * r;
      starPos[i * 3 + 2] = Math.sin(a) * Math.cos(elev * Math.PI * 0.5) * r;
    }
    const starGeo = new THREE.BufferGeometry();
    starGeo.setAttribute('position', new THREE.BufferAttribute(starPos, 3));
    this.geometries.push(starGeo);
    this.starMat = new THREE.PointsMaterial({
      color: 0xeaf2ff,
      size: 2.1,
      sizeAttenuation: true,
      transparent: true,
      opacity: 0,
      depthWrite: false,
      fog: false,
    });
    this.starField = new THREE.Points(starGeo, this.starMat);
    this.group.add(this.starField);

    // 2. Glowing Sun / Moon disc in sky dome
    const discGeo = new THREE.SphereGeometry(14, 16, 12);
    this.geometries.push(discGeo);
    this.sunDiscMat = new THREE.MeshBasicMaterial({ color: 0xfff3c4, fog: false });
    this.sunDisc = new THREE.Mesh(discGeo, this.sunDiscMat);
    this.group.add(this.sunDisc);

    // 3. Soft overhead cloud deck (drifts slowly, thickens in overcast/rain)
    const cloudGeo = new THREE.PlaneGeometry(1100, 1100, 1, 1);
    cloudGeo.rotateX(Math.PI / 2);
    this.geometries.push(cloudGeo);
    this.cloudMat = new THREE.MeshBasicMaterial({
      color: 0xeaf1f5,
      transparent: true,
      opacity: 0.14,
      side: THREE.DoubleSide,
      depthWrite: false,
      fog: true,
    });
    this.cloudLayer = new THREE.Mesh(cloudGeo, this.cloudMat);
    this.cloudLayer.position.y = 148;
    this.group.add(this.cloudLayer);

    // 4. Camera-anchored rain streaks (LineSegments, zero GC)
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
      this.rainPositions[idx + 3] = rx - 0.12;
      this.rainPositions[idx + 4] = ry - 1.15;
      this.rainPositions[idx + 5] = rz + 0.08;
    }
    rainGeo.setAttribute('position', new THREE.BufferAttribute(this.rainPositions, 3));
    this.geometries.push(rainGeo);
    this.rainMat = new THREE.LineBasicMaterial({
      color: 0xc8dced,
      transparent: true,
      opacity: 0.48,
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
    this.scene.background = p.sky.clone();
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
  }

  public update(dt: number, cameraPos: THREE.Vector3, config: GraphicsConfig): void {
    if (this.autoCycle) {
      this.cyclePhase = (this.cyclePhase + dt * 0.012) % 1;
      const modes: TimeOfDayMode[] = ['dawn', 'day', 'sunset', 'night'];
      this.timeOfDay = modes[Math.floor(this.cyclePhase * 4) % 4];
    }

    const p = TIME_PALETTES[this.timeOfDay];
    const blend = 1 - Math.exp(-2.8 * dt);

    // Weather atmosphere modifiers
    const isFoggy = this.weather === 'fog';
    const isRain = this.weather === 'rain';
    const isOvercast = this.weather === 'overcast';

    const fogNearScale = isFoggy ? 0.24 : isRain ? 0.42 : isOvercast ? 0.72 : 1.0;
    const fogFarScale = isFoggy ? 0.38 : isRain ? 0.56 : isOvercast ? 0.78 : 1.0;
    this.targetFogNear = config.fogNear * fogNearScale;
    this.targetFogFar = config.fogFar * fogFarScale;
    this.currentFogNear = THREE.MathUtils.lerp(this.currentFogNear, this.targetFogNear, blend);
    this.currentFogFar = THREE.MathUtils.lerp(this.currentFogFar, this.targetFogFar, blend);

    _tmpSky.copy(p.sky);
    _tmpFog.copy(p.fog);
    if (isRain || isOvercast) {
      _tmpSky.multiplyScalar(isRain ? 0.68 : 0.84);
      _tmpFog.multiplyScalar(isRain ? 0.7 : 0.86);
    } else if (isFoggy) {
      _tmpFog.lerp(_tmpFogTint, this.timeOfDay === 'night' ? 0.14 : 0.52);
      _tmpSky.lerp(_tmpFog, 0.55);
    }

    if (this.scene.background instanceof THREE.Color) {
      this.scene.background.lerp(_tmpSky, blend);
    }
    if (this.scene.fog instanceof THREE.Fog) {
      this.scene.fog.color.lerp(_tmpFog, blend);
      this.scene.fog.near = this.currentFogNear;
      this.scene.fog.far = this.currentFogFar;
    }

    const weatherSunDim = isRain ? 0.5 : isOvercast ? 0.65 : isFoggy ? 0.72 : 1.0;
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

    // Keep tight directional shadow frustum tracking the player (skip redundant matrix updates when stationary)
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

    // Update sky dome elements relative to camera
    this.starField.position.set(cameraPos.x, 0, cameraPos.z);
    const targetStars = isRain || isOvercast ? 0 : p.starOpacity;
    this.starMat.opacity = THREE.MathUtils.lerp(this.starMat.opacity, targetStars, blend);

    this.sunDisc.position.set(
      cameraPos.x + p.sunPos.x * 3.8,
      Math.max(12, p.sunPos.y * 3.4),
      cameraPos.z + p.sunPos.z * 3.8
    );
    this.sunDiscMat.color.copy(this.timeOfDay === 'night' ? _tmpMoonColor : p.sunColor);

    this.cloudLayer.position.x = cameraPos.x;
    this.cloudLayer.position.z = cameraPos.z;
    const targetCloudOpacity = isRain ? 0.58 : isOvercast ? 0.44 : isFoggy ? 0.34 : 0.14;
    this.cloudMat.opacity = THREE.MathUtils.lerp(this.cloudMat.opacity, targetCloudOpacity, blend);
    this.cloudMat.color.setHex(this.timeOfDay === 'night' ? 0x1d2938 : isRain ? 0x6f7f8f : 0xeaf1f5);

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
          posArr[idx + 4] = resetY - 1.15;
        }
      }
      (this.rainLines.geometry.attributes.position as THREE.BufferAttribute).needsUpdate = true;
    }
  }

  public dispose(): void {
    this.scene.remove(this.group);
    this.starMat.dispose();
    this.sunDiscMat.dispose();
    this.cloudMat.dispose();
    this.rainMat.dispose();
    for (const g of this.geometries) g.dispose();
  }
}
