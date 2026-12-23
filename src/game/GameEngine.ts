import * as THREE from 'three';
import { DEFAULT_BOT_CONFIG } from '../../shared/bots.ts';
import {
  FLIGHT_CONFIG,
  createInitialAircraftState,
  getAircraftInteriorWorldPos,
  sampleAircraftState,
} from '../../shared/flightSystem.ts';
import { GRAPHICS_PRESETS } from '../../shared/graphicsPresets.ts';
import { ITEM_PICKUP_RADIUS } from '../../shared/items.ts';
import { getNearestLocation } from '../../shared/mapLocations.ts';
import type {
  AircraftState,
  BotConfig,
  EliminationEvent,
  EquippedWeaponState,
  FlightPhase,
  GraphicsQuality,
  HitConfirmEvent,
  InventoryItem,
  InventoryItemKind,
  NetPlayerState,
  PerspectiveMode,
  PlatformType,
  PlayerInputPacket,
  RangeTargetState,
  ShotVisualEvent,
  TimeOfDayMode,
  WeaponId,
  WeatherMode,
  WorldItem,
} from '../../shared/types.ts';
import { WEAPON_CATALOG } from '../../shared/weapons.ts';
import { PLAYER_PHYSICS, WORLD_DOORS, getGroundHeightAt } from '../../shared/worldConfig.ts';
import { createAircraftMesh, type AircraftMesh } from './aircraftMesh.ts';
import { ProceduralAudio } from './audio.ts';
import { createCharacterRig, type CharacterRig } from './characterMesh.ts';
import { ClientPhysicsWorld } from './clientPhysics.ts';
import { CombatEffects } from './combatEffects.ts';
import { InputManager } from './inputManager.ts';
import { createWorldMaterials, type WorldMaterials } from './materials.ts';
import { NetworkClient, type ConnectionStatus } from './networkClient.ts';
import { createParachuteMesh, type ParachuteMesh } from './parachuteMesh.ts';
import { RangeTargetsRenderer } from './rangeTargetsMesh.ts';
import { createProceduralTextures, type ProceduralTextureSet } from './textures.ts';
import { createWeaponModel, type WeaponModel } from './weaponMeshes.ts';
import { buildTestEnvironment, type BuiltWorld } from './worldBuilder.ts';
import { WorldItemsRenderer } from './worldItemsMesh.ts';

export interface HudHitFeedback {
  id: number;
  kind: 'body' | 'head' | 'arm' | 'leg';
  damage: number;
  eliminated: boolean;
  targetLabel?: string;
}

export interface HudTelemetry {
  connectionStatus: ConnectionStatus;
  playersOnline: number;
  botsAlive: number;
  botsTotal: number;
  botConfig: BotConfig;
  killFeed: EliminationEvent[];
  pingMs: number;
  fps: number;
  headingDeg: number;
  perspective: PerspectiveMode;
  crouching: boolean;
  sprinting: boolean;
  walking: boolean;
  aiming: boolean;
  scoped: boolean;
  grounded: boolean;
  pointerLocked: boolean;
  health: number;
  maxHealth: number;
  stamina: number;
  inventory: InventoryItem[];
  weapons: Array<EquippedWeaponState | null>;
  activeWeaponSlot: 0 | 1;
  isReloading: boolean;
  reloadProgress: number;
  equipProgress: number;
  crosshairSpread: number;
  hitFeedback: HudHitFeedback | null;
  nearbyItem: WorldItem | null;
  nearbyDoor: { id: string; isOpen: boolean } | null;
  locationName: string;
  timeOfDay: TimeOfDayMode;
  weather: WeatherMode;
  autoCycle: boolean;
  mapEntities: Array<{
    id: string;
    x: number;
    z: number;
    yaw: number;
    isBot: boolean;
    teamId?: string;
    isAlly: boolean;
    alive: boolean;
  }>;
  damageFlash: boolean;
  coords: { x: number; y: number; z: number };
  flightPhase: FlightPhase;
  altitudeAGL: number;
  airSpeedMs: number;
  aircraft: AircraftState | null;
  canJumpAircraft: boolean;
  canDeployParachute: boolean;
  jumpersOnPlane: number;
}

interface RemotePlayerVisual {
  id: string;
  callsign: string;
  accentColor: string;
  isBot: boolean;
  teamId?: string;
  labelTag: string;
  alive: boolean;
  rig: CharacterRig;
  parachute: ParachuteMesh;
  nameSprite: THREE.Sprite;
  nameMat: THREE.SpriteMaterial;
  nameTex: THREE.CanvasTexture;
  targetPos: THREE.Vector3;
  currentPos: THREE.Vector3;
  targetYaw: number;
  currentYaw: number;
  targetPitch: number;
  grounded: boolean;
  crouching: boolean;
  aiming: boolean;
  reloading: boolean;
  reloadProgress: number;
  equipProgress: number;
  weaponId: WeaponId | null;
  recoilKick: number;
  horizontalSpeed: number;
  flightPhase: FlightPhase;
  parachuteOpen: number;
}

const _camDesired = new THREE.Vector3();
const _camLookTarget = new THREE.Vector3();
const _camShoulder = new THREE.Vector3();
const _camDir = new THREE.Vector3();
const _rayOrigin = new THREE.Vector3();
const _raycaster = new THREE.Raycaster();

function detectSoftwareWebGL(): boolean {
  try {
    const canvas = document.createElement('canvas');
    const gl = canvas.getContext('webgl2') || canvas.getContext('webgl');
    if (!gl) return true;
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
    const gpu = String(gl.getParameter(param));
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
  } catch {
    return false;
  }
}

function createNameplateSprite(
  callsign: string,
  accentColor: string,
  tag?: string
): {
  sprite: THREE.Sprite;
  material: THREE.SpriteMaterial;
  texture: THREE.CanvasTexture;
} {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 64;
  const ctx = canvas.getContext('2d')!;
  ctx.clearRect(0, 0, 256, 64);

  ctx.fillStyle = tag === 'ALLY' ? 'rgba(16, 48, 36, 0.86)' : 'rgba(14, 19, 24, 0.8)';
  ctx.beginPath();
  ctx.roundRect(12, 12, 232, 40, 8);
  ctx.fill();

  const barColor = tag === 'ALLY' ? '#34D399' : accentColor;
  ctx.fillStyle = barColor;
  ctx.fillRect(20, 22, 6, 20);

  ctx.textBaseline = 'middle';
  let textX = 36;
  if (tag) {
    ctx.fillStyle = tag === 'ALLY' ? '#34D399' : '#F59E0B';
    ctx.font = '700 15px "Plus Jakarta Sans", sans-serif';
    ctx.fillText(tag, textX, 33);
    textX += tag === 'ALLY' ? 46 : 38;
  }

  ctx.fillStyle = '#f8fafc';
  ctx.font = '600 21px "Plus Jakarta Sans", sans-serif';
  ctx.fillText(callsign, textX, 33, 236 - textX);

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  const material = new THREE.SpriteMaterial({ map: texture, depthTest: true, transparent: true });
  const sprite = new THREE.Sprite(material);
  sprite.scale.set(1.65, 0.41, 1);
  sprite.position.y = 2.18;
  return { sprite, material, texture };
}

export class GameEngine {
  private container: HTMLElement;
  private isSoftwareGl: boolean;
  private renderer: THREE.WebGLRenderer;
  private scene: THREE.Scene;
  private camera: THREE.PerspectiveCamera;
  private textures: ProceduralTextureSet;
  private materials: WorldMaterials;
  private world: BuiltWorld;
  private worldItemsRenderer: WorldItemsRenderer;
  private rangeTargetsRenderer: RangeTargetsRenderer;
  private combatEffects: CombatEffects;
  private physics = new ClientPhysicsWorld();
  private network: NetworkClient;
  public readonly input = new InputManager();
  public readonly audio = new ProceduralAudio();

  private localRig: CharacterRig | null = null;
  private localParachute: ParachuteMesh | null = null;
  private aircraftMesh: AircraftMesh;
  private aircraftState: AircraftState = createInitialAircraftState(0);
  private lastFlightPhase: FlightPhase = 'ground';
  private localPlayerId: string | null = null;
  private remotePlayers = new Map<string, RemotePlayerVisual>();
  private worldItems: WorldItem[] = [];
  private nearbyItem: WorldItem | null = null;
  private openDoorIds = new Set<string>();
  private nearbyDoor: { id: string; isOpen: boolean } | null = null;
  private timeOfDay: TimeOfDayMode = 'day';
  private weather: WeatherMode = 'clear';
  private autoCycle = false;

  // FPP viewmodel attached to camera
  private viewmodelRoot = new THREE.Group();
  private viewmodelWeaponId: WeaponId | null = null;
  private viewmodelMesh: WeaponModel | null = null;
  private vmAdsBlend = 0;
  private vmRecoil = 0;
  private vmSwayTime = 0;

  // Authoritative player & combat state
  private health = 100;
  private maxHealth = 100;
  private stamina = 100;
  private inventory: InventoryItem[] = [];
  private weapons: Array<EquippedWeaponState | null> = [null, null];
  private activeWeaponSlot: 0 | 1 = 0;
  private isReloading = false;
  private reloadProgress = 0;
  private equipProgress = 1;
  private damageFlashTimer = 0;
  private localRecoilBloom = 0;
  private localShotCooldown = 0;
  private burstRemaining = 0;
  private burstTimer = 0;
  private hitFeedback: HudHitFeedback | null = null;
  private hitFeedbackTimer = 0;
  private hitFeedbackSeq = 0;
  private lastShotSoundAt = 0;
  private botConfig: BotConfig = { ...DEFAULT_BOT_CONFIG };
  private localTeamId?: string;
  private killFeed: EliminationEvent[] = [];

  private graphicsQuality: GraphicsQuality;
  private mode: 'lobby' | 'playing' = 'lobby';
  private paused = false;
  private disposed = false;

  private frameId = 0;
  private lastTime = performance.now();
  private orbitTime = 0;
  private inputSeq = 0;
  private readonly FIXED_DT = 1 / 60;
  private physicsAccum = 0;
  private pendingJumpLatch = false;
  private lastItemsSignature = '';
  private lastCamFollowY = 0;
  private smoothedTppDist = 3.55;
  private tppBlend = 1;
  private currentFov = 70;
  private smoothedCamPos = new THREE.Vector3(0, 8, 18);
  private camInitialized = false;
  private walkingFlag = false;
  private aimingFlag = false;
  private crosshairSpread = 10;

  private stepAccum = 0;
  private wasGrounded = true;

  private fpsFrames = 0;
  private fpsAccum = 0;
  private currentFps = 60;
  private adaptiveDprScale = 1.0;
  private adaptiveCheckAccum = 0;
  private hudThrottleAccum = 0;
  private connectionStatus: ConnectionStatus = 'disconnected';
  private pingMs = 0;

  private detachInput: (() => void) | null = null;
  private onTelemetry: (telemetry: HudTelemetry) => void;
  private onContextLost?: (lost: boolean) => void;

  constructor(
    container: HTMLElement,
    initialGraphics: GraphicsQuality,
    onTelemetry: (telemetry: HudTelemetry) => void,
    onContextLost?: (lost: boolean) => void
  ) {
    this.container = container;
    this.graphicsQuality = initialGraphics;
    this.onTelemetry = onTelemetry;
    this.onContextLost = onContextLost;
    this.isSoftwareGl = detectSoftwareWebGL();

    const preset = GRAPHICS_PRESETS[initialGraphics];

    this.renderer = new THREE.WebGLRenderer({
      antialias: !this.isSoftwareGl && preset.antialias,
      powerPreference: 'high-performance',
    });
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.05;
    this.renderer.setPixelRatio(
      this.isSoftwareGl ? 1 : Math.min(window.devicePixelRatio || 1, preset.maxPixelRatio)
    );
    this.renderer.shadowMap.enabled = !this.isSoftwareGl && preset.shadowsEnabled;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.setSize(
      container.clientWidth || window.innerWidth,
      container.clientHeight || window.innerHeight
    );

    this.renderer.domElement.style.display = 'block';
    this.renderer.domElement.style.width = '100%';
    this.renderer.domElement.style.height = '100%';
    container.appendChild(this.renderer.domElement);

    this.scene = new THREE.Scene();
    const aspect =
      (container.clientWidth || window.innerWidth) /
      Math.max(1, container.clientHeight || window.innerHeight);
    this.camera = new THREE.PerspectiveCamera(70, aspect, 0.08, preset.farClip);
    this.camera.add(this.viewmodelRoot);
    this.scene.add(this.camera);

    const maxAniso = this.renderer.capabilities.getMaxAnisotropy();
    this.textures = createProceduralTextures(maxAniso, preset.textureSize);
    this.materials = createWorldMaterials(this.textures);
    this.world = buildTestEnvironment(
      this.scene,
      this.renderer,
      this.materials,
      this.textures.cloudMap,
      preset,
      this.isSoftwareGl
    );
    this.worldItemsRenderer = new WorldItemsRenderer(this.scene);
    this.rangeTargetsRenderer = new RangeTargetsRenderer(this.scene);
    this.combatEffects = new CombatEffects(this.scene);
    this.aircraftMesh = createAircraftMesh(this.textures.metalBump);
    this.aircraftMesh.group.visible = false;
    this.scene.add(this.aircraftMesh.group);

    if (!this.isSoftwareGl) {
      this.renderer.compile(this.scene, this.camera);
    }

    this.detachInput = this.input.attach(this.renderer.domElement);
    this.input.onPerspectiveChange = (mode) => {
      this.audio.playPerspectiveSwitch(mode === 'fpp');
    };
    this.input.onPickupRequested = () => this.pickupNearestItem();
    this.input.onReloadRequested = () => this.reloadActiveWeapon();
    this.input.onSwitchWeaponSlot = (slot) => this.switchWeaponSlot(slot);
    this.input.onCycleWeapon = () => this.cycleWeapon();
    this.input.onToggleFireMode = () => this.toggleFireMode();
    this.input.onToggleDoor = () => this.toggleNearestDoor();

    this.network = new NetworkClient({
      onStatusChange: (status) => {
        this.connectionStatus = status;
        this.emitTelemetry();
      },
      onWelcome: (playerId, players, worldItems, targets, botConfig, openDoorIds, aircraft) => {
        this.botConfig = botConfig;
        if (aircraft) this.aircraftState = aircraft;
        this.syncOpenDoors(openDoorIds ?? []);
        this.handleWelcome(playerId, players, worldItems, targets);
      },
      onSnapshot: (players, worldItems, targets, _serverTime, botConfig, openDoorIds, aircraft) => {
        this.botConfig = botConfig;
        if (aircraft) this.aircraftState = aircraft;
        this.syncOpenDoors(openDoorIds ?? []);
        this.handleSnapshot(players, worldItems, targets);
      },
      onPlayerJoined: (player) => {
        this.upsertRemotePlayer(player);
      },
      onPlayerLeft: (playerId) => {
        this.removeRemotePlayer(playerId);
      },
      onShot: (event) => {
        this.handleShotEvent(event);
      },
      onHitConfirm: (event) => {
        this.handleHitConfirm(event);
      },
      onElimination: (event) => {
        this.killFeed = [event, ...this.killFeed].slice(0, 3);
        this.emitTelemetry();
      },
      onLatencyUpdate: (ms) => {
        this.pingMs = ms;
      },
    });

    window.addEventListener('resize', this.handleResize);
    this.renderer.domElement.addEventListener('webglcontextlost', this.handleContextLost);
    this.renderer.domElement.addEventListener('webglcontextrestored', this.handleContextRestored);

    void this.physics.init();
    this.startLoop();
  }

  public async joinMatch(
    callsign: string,
    platform: PlatformType,
    perspective: PerspectiveMode,
    botConfig?: BotConfig
  ): Promise<void> {
    await this.physics.init();
    if (botConfig) {
      this.botConfig = { ...botConfig };
    }
    this.input.setPerspective(perspective);
    this.tppBlend = perspective === 'tpp' ? 1 : 0;
    this.mode = 'playing';
    this.paused = false;
    this.camInitialized = false;
    this.health = 100;
    this.maxHealth = 100;
    this.stamina = 100;
    this.inventory = [];
    this.weapons = [null, null];
    this.activeWeaponSlot = 0;
    this.killFeed = [];
    this.network.connect(callsign, platform, perspective, this.botConfig);
  }

  public configureBots(config: BotConfig): void {
    this.botConfig = { ...config };
    if (this.mode === 'playing') {
      this.network.sendConfigureBots(config);
    }
    this.emitTelemetry();
  }

  public leaveMatch(): void {
    this.network.disconnect();
    this.mode = 'lobby';
    this.paused = false;
    this.killFeed = [];
    this.localTeamId = undefined;
    this.input.exitPointerLock();
    this.localPlayerId = null;
    this.nearbyItem = null;
    this.nearbyDoor = null;
    this.openDoorIds.clear();
    this.physics.syncOpenDoors([]);
    this.worldItems = [];
    this.worldItemsRenderer.sync([]);
    this.syncViewmodelWeapon(null);
    this.aircraftMesh.group.visible = false;
    this.audio.setFlightAudio('ground', 0, 0);
    if (this.localRig) {
      this.scene.remove(this.localRig.root);
      this.localRig.dispose();
      this.localRig = null;
    }
    if (this.localParachute) {
      this.localParachute.dispose();
      this.localParachute = null;
    }
    for (const id of Array.from(this.remotePlayers.keys())) {
      this.removeRemotePlayer(id);
    }
  }

  public setPaused(paused: boolean): void {
    this.paused = paused;
    if (paused) {
      this.input.exitPointerLock();
      this.input.setTouchFire(false);
    }
  }

  public setVolume(vol: number): void {
    this.audio.setVolume(vol);
  }

  public pickupNearestItem(): void {
    if (this.paused || this.health <= 0 || !this.nearbyItem) return;
    this.audio.playPickup();
    this.localRig?.triggerActionAnim();
    this.network.sendPickup(this.nearbyItem.id);
  }

  public dropItem(kind: InventoryItemKind): void {
    this.audio.playDrop();
    this.localRig?.triggerActionAnim();
    this.network.sendDrop(kind);
  }

  public dropWeaponSlot(slot: 0 | 1): void {
    if (!this.weapons[slot]) return;
    this.audio.playDrop();
    this.network.sendDropWeapon(slot);
  }

  public useItem(kind: InventoryItemKind): void {
    if (this.health <= 0) return;
    this.audio.playHeal();
    this.localRig?.triggerActionAnim();
    this.network.sendUseItem(kind);
  }

  public switchWeaponSlot(slot: 0 | 1): void {
    if (this.paused || this.health <= 0) return;
    if (this.activeWeaponSlot === slot || !this.weapons[slot]) return;
    this.audio.playWeaponSwitch();
    this.burstRemaining = 0;
    this.network.sendSwitchWeapon(slot);
  }

  public cycleWeapon(): void {
    const other: 0 | 1 = this.activeWeaponSlot === 0 ? 1 : 0;
    if (this.weapons[other]) {
      this.switchWeaponSlot(other);
    }
  }

  public reloadActiveWeapon(): void {
    if (this.paused || this.health <= 0 || this.isReloading) return;
    const active = this.weapons[this.activeWeaponSlot];
    if (!active) return;
    const spec = WEAPON_CATALOG[active.weaponId];
    if (active.ammoInMag >= spec.magSize) return;
    const reserve = this.inventory.find((i) => i.kind === spec.ammoKind)?.quantity ?? 0;
    if (reserve <= 0) {
      this.audio.playEmptyClick();
      return;
    }
    this.audio.playReload();
    this.burstRemaining = 0;
    this.network.sendReload();
  }

  public toggleFireMode(): void {
    const active = this.weapons[this.activeWeaponSlot];
    if (!active) return;
    if (WEAPON_CATALOG[active.weaponId].fireModes.length <= 1) return;
    this.audio.playUiClick();
    this.network.sendToggleFireMode();
  }

  public respawn(): void {
    this.audio.playUiClick();
    this.network.sendRespawn();
  }

  public jumpFromAircraft(): void {
    if (this.paused || this.health <= 0) return;
    if (this.physics.flightPhase !== 'aircraft') return;
    if (!this.aircraftState.active || this.aircraftState.progress < FLIGHT_CONFIG.canJumpStartProgress) return;
    this.audio.playJump();
    this.network.sendJumpAircraft();
  }

  public deployParachute(): void {
    if (this.paused || this.health <= 0) return;
    if (this.physics.flightPhase !== 'freefall') return;
    if (this.physics.altitudeAGL < FLIGHT_CONFIG.manualDeployMinAGL) return;
    this.audio.playParachuteOpen();
    this.physics.flightPhase = 'parachute';
    this.physics.parachuteOpen = Math.max(this.physics.parachuteOpen, 0.05);
    this.network.sendDeployParachute();
  }

  public startAircraftDrop(routeIndex?: number): void {
    this.audio.playUiClick();
    this.paused = false;
    this.network.sendStartDrop(routeIndex);
    this.emitTelemetry();
  }

  public setGraphicsQuality(quality: GraphicsQuality): void {
    this.graphicsQuality = quality;
    this.adaptiveDprScale = 1.0;
    const preset = GRAPHICS_PRESETS[quality];
    this.renderer.setPixelRatio(
      this.isSoftwareGl ? 1 : Math.min(window.devicePixelRatio || 1, preset.maxPixelRatio)
    );
    this.renderer.shadowMap.enabled = !this.isSoftwareGl && preset.shadowsEnabled;
    this.camera.far = preset.farClip;
    this.camera.updateProjectionMatrix();
    this.world.applyGraphicsConfig(preset, this.isSoftwareGl);
  }

  public getGraphicsQuality(): GraphicsQuality {
    return this.graphicsQuality;
  }

  public toggleNearestDoor(): void {
    if (this.paused || this.health <= 0 || !this.nearbyDoor) return;
    const doorId = this.nearbyDoor.id;
    const wasOpen = this.openDoorIds.has(doorId);
    if (wasOpen) {
      this.openDoorIds.delete(doorId);
    } else {
      this.openDoorIds.add(doorId);
    }
    this.physics.syncOpenDoors(Array.from(this.openDoorIds));
    this.audio.playUiClick();
    this.network.sendToggleDoor(doorId);
    this.nearbyDoor = { id: doorId, isOpen: !wasOpen };
    this.emitTelemetry();
  }

  public setTimeOfDay(mode: TimeOfDayMode): void {
    this.timeOfDay = mode;
    this.world.setTimeOfDay(mode);
    this.emitTelemetry();
  }

  public setWeather(mode: WeatherMode): void {
    this.weather = mode;
    this.world.setWeather(mode);
    this.emitTelemetry();
  }

  public setAutoCycle(enabled: boolean): void {
    this.autoCycle = enabled;
    this.world.setAutoCycle(enabled);
    this.emitTelemetry();
  }

  private syncOpenDoors(doorIds: string[]): void {
    this.openDoorIds = new Set(doorIds);
    this.physics.syncOpenDoors(doorIds);
  }

  private getActiveWeapon(): EquippedWeaponState | null {
    return this.weapons[this.activeWeaponSlot] ?? null;
  }

  private syncViewmodelWeapon(weaponId: WeaponId | null): void {
    if (weaponId === this.viewmodelWeaponId) return;
    if (this.viewmodelMesh) {
      this.viewmodelRoot.remove(this.viewmodelMesh.group);
      this.viewmodelMesh.dispose();
      this.viewmodelMesh = null;
    }
    this.viewmodelWeaponId = weaponId;
    if (weaponId) {
      this.viewmodelMesh = createWeaponModel(weaponId);
      this.viewmodelRoot.add(this.viewmodelMesh.group);
    }
  }

  private handleWelcome(
    playerId: string,
    players: NetPlayerState[],
    worldItems: WorldItem[],
    targets: RangeTargetState[]
  ): void {
    this.localPlayerId = playerId;
    this.worldItems = worldItems;
    this.worldItemsRenderer.sync(worldItems);
    this.rangeTargetsRenderer.sync(targets);

    if (this.localRig) {
      this.scene.remove(this.localRig.root);
      this.localRig.dispose();
      this.localRig = null;
    }
    if (this.localParachute) {
      this.localParachute.dispose();
      this.localParachute = null;
    }
    for (const id of Array.from(this.remotePlayers.keys())) {
      this.removeRemotePlayer(id);
    }

    for (const p of players) {
      if (p.id === playerId) {
        this.applyLocalAuthoritativeState(p, true);
        this.input.setYawPitch(p.yaw, p.flightPhase === 'aircraft' ? -0.22 : -0.06);
        this.localRig = createCharacterRig(p.accentColor, p.appearance, this.textures.fabricBump);
        this.localParachute = createParachuteMesh();
        this.localRig.root.add(this.localParachute.group);
        this.localRig.root.position.set(p.position.x, p.position.y, p.position.z);
        this.localRig.root.rotation.y = p.yaw;
        this.localRig.setEquippedWeapon(this.getActiveWeapon()?.weaponId ?? null);
        this.localRig.setFppLocalHidden(this.input.getPerspective() === 'fpp');
        this.scene.add(this.localRig.root);
      } else {
        this.upsertRemotePlayer(p);
      }
    }
    this.emitTelemetry();
  }

  private applyLocalAuthoritativeState(p: NetPlayerState, forceSpawn: boolean): void {
    if (!forceSpawn && p.health < this.health) {
      this.damageFlashTimer = 0.3;
      this.audio.playDamage();
    }
    const wasDead = this.health <= 0;
    const nowAlive = p.health > 0;
    this.health = p.health;
    this.maxHealth = p.maxHealth;
    this.stamina = p.stamina;
    this.localTeamId = p.teamId;
    this.inventory = p.inventory;
    this.weapons = p.weapons;
    this.activeWeaponSlot = p.activeWeaponSlot;
    this.isReloading = p.isReloading;
    this.reloadProgress = p.reloadProgress;
    this.equipProgress = p.equipProgress;

    const activeWid = this.getActiveWeapon()?.weaponId ?? null;
    this.localRig?.setEquippedWeapon(activeWid);
    this.syncViewmodelWeapon(activeWid);

    if (forceSpawn || (wasDead && nowAlive)) {
      this.physics.spawnLocalPlayer(p.position);
      this.physics.flightPhase = p.flightPhase ?? 'ground';
      this.physics.parachuteOpen = p.parachuteOpen ?? 0;
      this.physics.altitudeAGL = p.altitudeAGL ?? 0;
      this.physics.airVel = p.airVel ?? { x: 0, y: 0, z: 0 };
      this.lastFlightPhase = this.physics.flightPhase;
    } else {
      const prevPhase = this.physics.flightPhase;
      this.physics.reconcileWithServer(p);
      if (prevPhase === 'freefall' && this.physics.flightPhase === 'parachute') {
        this.audio.playParachuteOpen();
      } else if (
        (prevPhase === 'freefall' || prevPhase === 'parachute') &&
        this.physics.flightPhase === 'landing'
      ) {
        this.audio.playHeavyLand();
      }
    }
  }

  private handleSnapshot(
    players: NetPlayerState[],
    worldItems: WorldItem[],
    targets: RangeTargetState[]
  ): void {
    this.worldItems = worldItems;
    const sig =
      worldItems.length > 0
        ? `${worldItems.length}:${worldItems[0].id}:${worldItems[worldItems.length - 1].id}`
        : '0';
    if (sig !== this.lastItemsSignature) {
      this.lastItemsSignature = sig;
      this.worldItemsRenderer.sync(worldItems);
    }
    this.rangeTargetsRenderer.sync(targets);

    const seenIds = new Set<string>();
    for (const p of players) {
      seenIds.add(p.id);
      if (p.id === this.localPlayerId) {
        this.applyLocalAuthoritativeState(p, false);
      } else {
        this.upsertRemotePlayer(p);
      }
    }
    for (const existingId of Array.from(this.remotePlayers.keys())) {
      if (!seenIds.has(existingId)) {
        this.removeRemotePlayer(existingId);
      }
    }
  }

  private handleShotEvent(event: ShotVisualEvent): void {
    this.combatEffects.spawnShot(event);
    const spec = WEAPON_CATALOG[event.weaponId];
    if (event.shooterId !== this.localPlayerId) {
      this.audio.playWeaponShot(spec.category);
      const remote = this.remotePlayers.get(event.shooterId);
      if (remote) remote.recoilKick = 1.0;
    }
  }

  private handleHitConfirm(event: HitConfirmEvent): void {
    this.audio.playHitMarker(event.hitKind === 'head');
    this.hitFeedback = {
      id: ++this.hitFeedbackSeq,
      kind: event.hitKind,
      damage: event.damage,
      eliminated: event.eliminated,
      targetLabel: event.targetLabel,
    };
    this.hitFeedbackTimer = 0.28;
    this.emitTelemetry();
  }

  private computeEntityTag(p: NetPlayerState): string {
    const isAlly =
      Boolean(this.localTeamId) && Boolean(p.teamId) && this.localTeamId === p.teamId;
    if (isAlly) return 'ALLY';
    return p.isBot ? 'BOT' : '';
  }

  private upsertRemotePlayer(p: NetPlayerState): void {
    if (p.id === this.localPlayerId) return;
    const weaponId = p.weapons[p.activeWeaponSlot]?.weaponId ?? null;
    const labelTag = this.computeEntityTag(p);
    const alive = p.health > 0;
    let remote = this.remotePlayers.get(p.id);
    if (!remote) {
      const rig = createCharacterRig(p.accentColor, p.appearance, this.textures.fabricBump);
      const parachute = createParachuteMesh();
      rig.root.add(parachute.group);
      rig.setEquippedWeapon(weaponId);
      const nameplate = createNameplateSprite(p.callsign, p.accentColor, labelTag || undefined);
      rig.root.add(nameplate.sprite);
      rig.root.position.set(p.position.x, p.position.y, p.position.z);
      rig.root.rotation.y = p.yaw;
      rig.root.visible = alive;
      this.scene.add(rig.root);

      remote = {
        id: p.id,
        callsign: p.callsign,
        accentColor: p.accentColor,
        isBot: Boolean(p.isBot),
        teamId: p.teamId,
        labelTag,
        alive,
        rig,
        parachute,
        nameSprite: nameplate.sprite,
        nameMat: nameplate.material,
        nameTex: nameplate.texture,
        targetPos: new THREE.Vector3(p.position.x, p.position.y, p.position.z),
        currentPos: new THREE.Vector3(p.position.x, p.position.y, p.position.z),
        targetYaw: p.yaw,
        currentYaw: p.yaw,
        targetPitch: p.pitch,
        grounded: p.grounded,
        crouching: p.crouching,
        aiming: p.aiming,
        reloading: p.isReloading,
        reloadProgress: p.reloadProgress,
        equipProgress: p.equipProgress,
        weaponId,
        recoilKick: 0,
        horizontalSpeed: Math.hypot(p.velocity.x, p.velocity.z),
        flightPhase: p.flightPhase ?? 'ground',
        parachuteOpen: p.parachuteOpen ?? 0,
      };
      this.remotePlayers.set(p.id, remote);
    } else {
      remote.targetPos.set(p.position.x, p.position.y, p.position.z);
      remote.targetYaw = p.yaw;
      remote.targetPitch = p.pitch;
      remote.grounded = p.grounded;
      remote.crouching = p.crouching;
      remote.aiming = p.aiming;
      remote.reloading = p.isReloading;
      remote.reloadProgress = p.reloadProgress;
      remote.equipProgress = p.equipProgress;
      remote.weaponId = weaponId;
      remote.teamId = p.teamId;
      remote.alive = alive;
      remote.flightPhase = p.flightPhase ?? 'ground';
      remote.parachuteOpen = p.parachuteOpen ?? 0;
      remote.rig.root.visible = alive && remote.flightPhase !== 'aircraft';
      remote.rig.setEquippedWeapon(weaponId);
      remote.horizontalSpeed = Math.hypot(p.velocity.x, p.velocity.z);

      if (remote.labelTag !== labelTag) {
        remote.labelTag = labelTag;
        remote.rig.root.remove(remote.nameSprite);
        remote.nameMat.dispose();
        remote.nameTex.dispose();
        const nextPlate = createNameplateSprite(
          remote.callsign,
          remote.accentColor,
          labelTag || undefined
        );
        remote.nameSprite = nextPlate.sprite;
        remote.nameMat = nextPlate.material;
        remote.nameTex = nextPlate.texture;
        remote.rig.root.add(nextPlate.sprite);
      }
    }
  }

  private removeRemotePlayer(playerId: string): void {
    const remote = this.remotePlayers.get(playerId);
    if (!remote) return;
    this.scene.remove(remote.rig.root);
    remote.nameMat.dispose();
    remote.nameTex.dispose();
    remote.parachute.dispose();
    remote.rig.dispose();
    this.remotePlayers.delete(playerId);
  }

  private startLoop(): void {
    const tick = () => {
      if (this.disposed) return;

      const now = performance.now();
      const rawDt = (now - this.lastTime) / 1000;
      this.lastTime = now;
      const dt = Math.min(Math.max(rawDt, 0.001), 0.05);

      this.updateFps(rawDt);

      if (this.damageFlashTimer > 0) this.damageFlashTimer = Math.max(0, this.damageFlashTimer - dt);
      if (this.hitFeedbackTimer > 0) {
        this.hitFeedbackTimer = Math.max(0, this.hitFeedbackTimer - dt);
        if (this.hitFeedbackTimer <= 0) this.hitFeedback = null;
      }

      if (this.mode === 'lobby') {
        this.updateLobbyCamera(dt);
      } else {
        this.updateGameplay(dt);
      }

      this.world.update(dt, this.camera.position, this.openDoorIds);
      this.renderer.render(this.scene, this.camera);

      if (this.isSoftwareGl) {
        this.afterDraw(tick);
      } else {
        this.frameId = requestAnimationFrame(tick);
      }
    };

    this.frameId = requestAnimationFrame(tick);
  }

  private afterDraw(cb: () => void): void {
    const gl = this.renderer.getContext() as WebGL2RenderingContext;
    if (typeof gl.fenceSync === 'function') {
      const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
      gl.flush();
      const poll = () => {
        if (this.disposed) return;
        const state = sync && gl.getSyncParameter(sync, gl.SYNC_STATUS);
        if (state === gl.UNSIGNALED) {
          this.frameId = window.setTimeout(poll, 5);
        } else {
          if (sync) gl.deleteSync(sync);
          this.frameId = window.setTimeout(cb, 80);
        }
      };
      this.frameId = window.setTimeout(poll, 5);
    } else {
      this.frameId = window.setTimeout(cb, 80);
    }
  }

  private updateFps(rawDt: number): void {
    this.fpsFrames++;
    this.fpsAccum += rawDt;
    if (this.fpsAccum >= 0.5) {
      this.currentFps = Math.round(this.fpsFrames / this.fpsAccum);
      this.fpsFrames = 0;
      this.fpsAccum = 0;
    }

    // Gentle adaptive resolution scaling on hardware GPUs to keep mobile frame pacing smooth
    if (this.isSoftwareGl || this.mode !== 'playing') return;
    this.adaptiveCheckAccum += rawDt;
    if (this.adaptiveCheckAccum >= 2.0) {
      this.adaptiveCheckAccum = 0;
      const preset = GRAPHICS_PRESETS[this.graphicsQuality];
      const baseDpr = Math.min(window.devicePixelRatio || 1, preset.maxPixelRatio);
      let nextScale = this.adaptiveDprScale;
      if (this.currentFps < 26 && nextScale > 0.72) {
        nextScale = Math.max(0.72, nextScale - 0.14);
      } else if (this.currentFps >= 48 && nextScale < 1.0) {
        nextScale = Math.min(1.0, nextScale + 0.08);
      }
      if (Math.abs(nextScale - this.adaptiveDprScale) >= 0.04) {
        this.adaptiveDprScale = nextScale;
        this.renderer.setPixelRatio(Math.max(0.7, baseDpr * nextScale));
      }
    }
  }

  private updateLobbyCamera(dt: number): void {
    this.orbitTime += dt * 0.14;
    const radius = 29;
    const camX = Math.cos(this.orbitTime) * radius;
    const camZ = Math.sin(this.orbitTime) * radius - 4;
    this.camera.position.set(camX, 11.5, camZ);
    this.camera.lookAt(0, 2.4, -6);
    this.viewmodelRoot.visible = false;
  }

  private updateNearbyItem(): void {
    if (!this.localPlayerId || this.health <= 0) {
      this.nearbyItem = null;
      return;
    }
    const pos = this.physics.predictedPosition;
    let closest: WorldItem | null = null;
    let bestDist = ITEM_PICKUP_RADIUS;

    for (const item of this.worldItems) {
      const d = Math.hypot(pos.x - item.position.x, pos.z - item.position.z);
      const dy = Math.abs(pos.y - item.position.y);
      if (d <= bestDist && dy <= 2.2) {
        bestDist = d;
        closest = item;
      }
    }
    this.nearbyItem = closest;
  }

  private updateNearbyDoor(): void {
    if (!this.localPlayerId || this.health <= 0) {
      this.nearbyDoor = null;
      return;
    }
    const pos = this.physics.predictedPosition;
    let bestId: string | null = null;
    let bestDist = 3.6;

    for (const d of WORLD_DOORS) {
      const horiz = Math.hypot(pos.x - d.centerX, pos.z - d.centerZ);
      const vert = Math.abs(pos.y - d.hingeY);
      if (horiz <= bestDist && vert <= 2.4) {
        bestDist = horiz;
        bestId = d.id;
      }
    }

    this.nearbyDoor = bestId
      ? { id: bestId, isOpen: this.openDoorIds.has(bestId) }
      : null;
  }

  private tryFireWeapon(active: EquippedWeaponState, yaw: number, pitch: number, ads: boolean): void {
    const spec = WEAPON_CATALOG[active.weaponId];
    if (active.ammoInMag <= 0) {
      this.reloadActiveWeapon();
      return;
    }

    this.localShotCooldown = spec.fireInterval;
    this.vmRecoil = 1.0;
    this.localRecoilBloom = Math.min(1.0, this.localRecoilBloom + 0.35);

    const nowMs = performance.now();
    if (nowMs - this.lastShotSoundAt > 35) {
      this.audio.playWeaponShot(spec.category);
      this.lastShotSoundAt = nowMs;
    }

    const pos = this.physics.predictedPosition;
    const eyeH = this.physics.crouching
      ? PLAYER_PHYSICS.eyeOffsetCrouch
      : PLAYER_PHYSICS.eyeOffsetStand;

    this.network.sendFire(
      { x: pos.x, y: pos.y + eyeH, z: pos.z },
      yaw,
      pitch,
      ads
    );

    // Apply tactile camera recoil kick (reduced slightly when aiming down sights)
    const adsFactor = ads ? 0.65 : 1.0;
    const pitchKick = (spec.recoilPitchDeg * Math.PI) / 180 * adsFactor;
    const yawKick = (((Math.random() - 0.5) * 2 * spec.recoilYawDeg * Math.PI) / 180) * adsFactor;
    this.input.applyRecoil(pitchKick, yawKick);
  }

  private updateGameplay(dt: number): void {
    const snap = this.input.sample();
    const dead = this.health <= 0;

    // Smoothly extrapolate aircraft position every render frame so glide motion stays 60+ fps
    if (this.aircraftState.active) {
      this.aircraftState = sampleAircraftState(
        this.aircraftState.route,
        this.aircraftState.elapsedSec + dt,
        true
      );
      if (this.aircraftState.progress >= 1) {
        this.aircraftState = { ...this.aircraftState, active: false };
      }
    }
    this.aircraftMesh.update(dt, this.aircraftState);

    const phase = this.physics.flightPhase;
    // Trigger jump/deploy with Spacebar when airborne
    if (snap.jump && !this.paused && !dead) {
      if (phase === 'aircraft') {
        this.jumpFromAircraft();
      } else if (phase === 'freefall') {
        this.deployParachute();
      } else if (phase === 'ground') {
        this.pendingJumpLatch = true;
      }
    }

    // Decay recoil & bloom smoothly
    this.vmRecoil = THREE.MathUtils.damp(this.vmRecoil, 0, 14, dt);
    this.localRecoilBloom = THREE.MathUtils.damp(this.localRecoilBloom, 0, 6.5, dt);
    this.localShotCooldown = Math.max(0, this.localShotCooldown - dt);

    const isGround = phase === 'ground';
    const sprintAllowed = isGround && !this.paused && !dead && snap.sprint && this.stamina > 2;
    this.walkingFlag = isGround && !this.paused && !dead && snap.walk;
    this.aimingFlag = isGround && !this.paused && !dead && snap.ads;

    if (this.localPlayerId) {
      // Fixed 60Hz physics accumulator decouples movement from variable frame rate (30/60/90/120/144Hz)
      this.physicsAccum = Math.min(0.1, this.physicsAccum + dt);
      let physicsStepped = false;

      while (this.physicsAccum >= this.FIXED_DT) {
        const useJump = this.pendingJumpLatch;
        this.pendingJumpLatch = false;

        const stepInput: PlayerInputPacket =
          this.paused || dead
            ? {
                seq: ++this.inputSeq,
                dt: this.FIXED_DT,
                moveX: 0,
                moveZ: 0,
                yaw: snap.yaw,
                pitch: snap.pitch,
                sprint: false,
                walk: false,
                jump: false,
                crouch: snap.crouch,
                ads: false,
                perspective: snap.perspective,
              }
            : {
                seq: ++this.inputSeq,
                dt: this.FIXED_DT,
                moveX: snap.moveX,
                moveZ: snap.moveZ,
                yaw: snap.yaw,
                pitch: snap.pitch,
                sprint: sprintAllowed,
                walk: snap.walk,
                jump: useJump,
                crouch: snap.crouch,
                ads: this.aimingFlag,
                perspective: snap.perspective,
              };

        if (this.physics.flightPhase === 'aircraft') {
          const cabinPos = getAircraftInteriorWorldPos(this.aircraftState);
          this.physics.syncToPosition(cabinPos, 'aircraft');
          this.physics.altitudeAGL = Math.max(0, cabinPos.y - getGroundHeightAt(cabinPos.x, cabinPos.z));
        } else if (
          this.physics.flightPhase === 'freefall' ||
          this.physics.flightPhase === 'parachute'
        ) {
          const airRes = this.physics.stepAirborneLocal(stepInput);
          if (airRes.autoDeployed) {
            this.audio.playParachuteOpen();
          }
          if (airRes.landed) {
            this.audio.playHeavyLand();
          }
        } else if (this.physics.flightPhase === 'landing') {
          // Wait briefly for knee-bend impact animation while server transitions to ground
        } else {
          if (stepInput.jump && this.physics.grounded && !this.physics.crouching) {
            this.audio.playJump();
          }
          this.physics.stepLocalPrediction(stepInput);
        }

        this.network.sendInput(stepInput);
        this.physicsAccum -= this.FIXED_DT;
        physicsStepped = true;
      }

      // Single interpolated render position shared identically by character mesh & camera
      const alpha = this.physicsAccum / this.FIXED_DT;
      const renderPos =
        this.physics.flightPhase === 'aircraft'
          ? getAircraftInteriorWorldPos(this.aircraftState)
          : this.physics.computeRenderPosition(alpha, dt);

      const curPhase = this.physics.flightPhase;
      const activeWeapon = this.getActiveWeapon();

      // Weapon Firing Logic (ground combat only)
      if (
        curPhase === 'ground' &&
        !this.paused &&
        !dead &&
        activeWeapon &&
        !this.isReloading &&
        this.equipProgress >= 0.99
      ) {
        const spec = WEAPON_CATALOG[activeWeapon.weaponId];
        if (activeWeapon.fireMode === 'auto') {
          if (snap.fireHeld && this.localShotCooldown <= 0) {
            this.tryFireWeapon(activeWeapon, snap.yaw, snap.pitch, snap.ads);
          }
        } else if (activeWeapon.fireMode === 'burst') {
          if (snap.fireJustPressed && this.burstRemaining <= 0 && this.localShotCooldown <= 0) {
            this.burstRemaining = spec.burstCount ?? 3;
            this.burstTimer = 0;
          }
          if (this.burstRemaining > 0) {
            this.burstTimer -= dt;
            if (this.burstTimer <= 0) {
              this.tryFireWeapon(activeWeapon, snap.yaw, snap.pitch, snap.ads);
              this.burstRemaining -= 1;
              this.burstTimer = spec.burstInterval ?? 0.06;
            }
          }
        } else {
          if (snap.fireJustPressed && this.localShotCooldown <= 0) {
            this.tryFireWeapon(activeWeapon, snap.yaw, snap.pitch, snap.ads);
          }
        }
      }

      if (curPhase === 'ground' && physicsStepped && !this.wasGrounded && this.physics.grounded) {
        this.audio.playLand();
      }
      if (physicsStepped) {
        this.wasGrounded = this.physics.grounded;
      }

      const hSpeed = Math.hypot(this.physics.predictedVelocity.x, this.physics.predictedVelocity.z);
      const totalAirSpeed = Math.hypot(
        this.physics.airVel.x,
        this.physics.airVel.y,
        this.physics.airVel.z
      );

      // Update continuous turboprop engine drone / high-altitude wind rush audio
      this.audio.setFlightAudio(
        curPhase,
        this.physics.altitudeAGL,
        curPhase === 'aircraft' ? this.aircraftState.route.speed : totalAirSpeed
      );
      this.lastFlightPhase = curPhase;

      if (curPhase === 'ground' && this.physics.grounded && hSpeed > 1.2) {
        this.stepAccum += dt * (this.physics.sprinting ? 3.1 : 2.1);
        if (this.stepAccum >= 1) {
          this.stepAccum -= 1;
          this.audio.playFootstep(this.physics.sprinting);
        }
      } else {
        this.stepAccum = 0.65;
      }

      // Compute dynamic crosshair spread pixels for UI feedback
      if (curPhase === 'ground' && activeWeapon) {
        const spec = WEAPON_CATALOG[activeWeapon.weaponId];
        const moveRatio = Math.min(1, hSpeed / 5.4);
        const deg =
          (this.aimingFlag ? spec.adsSpreadDeg : spec.baseSpreadDeg) +
          moveRatio * (this.aimingFlag ? spec.moveSpreadBonusDeg * 0.35 : spec.moveSpreadBonusDeg) +
          this.localRecoilBloom * 2.4;
        this.crosshairSpread = Math.round(Math.max(4, Math.min(34, deg * 4.5 + 4)));
      } else {
        this.crosshairSpread = 8;
      }

      if (this.localRig) {
        this.localRig.root.position.set(renderPos.x, renderPos.y, renderPos.z);
        this.localRig.root.rotation.y = snap.yaw;
        this.localRig.root.visible = curPhase !== 'aircraft';
        this.localRig.setFppLocalHidden(this.tppBlend < 0.15 && curPhase === 'ground');
        this.localRig.updateAnimation(
          dt,
          hSpeed,
          this.physics.grounded,
          this.physics.crouching,
          snap.pitch,
          {
            hasWeapon: Boolean(activeWeapon),
            aiming: this.aimingFlag,
            reloading: this.isReloading,
            reloadProgress: this.reloadProgress,
            equipProgress: this.equipProgress,
            recoilKick: this.vmRecoil,
            flightPhase: curPhase,
            steerX: snap.moveX,
            steerZ: snap.moveZ,
          }
        );
      }

      if (this.localParachute) {
        this.localParachute.setState(
          dt,
          curPhase === 'parachute' ? this.physics.parachuteOpen : 0,
          snap.moveX,
          snap.moveZ
        );
      }

      if (curPhase === 'ground') {
        this.updateNearbyItem();
        this.updateNearbyDoor();
      } else {
        this.nearbyItem = null;
        this.nearbyDoor = null;
      }

      this.worldItemsRenderer.update(dt, this.nearbyItem?.id ?? null, renderPos);
      this.rangeTargetsRenderer.update(dt);
      this.combatEffects.update(dt);
      this.updatePlayerCamera(
        dt,
        renderPos,
        snap.yaw,
        snap.pitch,
        this.aimingFlag,
        snap.perspective,
        curPhase
      );
      this.updateFppViewmodel(dt, hSpeed, this.aimingFlag, curPhase);
    } else {
      this.updateLobbyCamera(dt);
    }

    for (const remote of this.remotePlayers.values()) {
      remote.recoilKick = THREE.MathUtils.damp(remote.recoilKick, 0, 14, dt);
      remote.currentPos.x = THREE.MathUtils.damp(remote.currentPos.x, remote.targetPos.x, 14, dt);
      remote.currentPos.y = THREE.MathUtils.damp(remote.currentPos.y, remote.targetPos.y, 14, dt);
      remote.currentPos.z = THREE.MathUtils.damp(remote.currentPos.z, remote.targetPos.z, 14, dt);

      let yawDiff = remote.targetYaw - remote.currentYaw;
      while (yawDiff > Math.PI) yawDiff -= Math.PI * 2;
      while (yawDiff < -Math.PI) yawDiff += Math.PI * 2;
      remote.currentYaw += yawDiff * (1 - Math.exp(-14 * dt));

      remote.rig.root.position.copy(remote.currentPos);
      remote.rig.root.rotation.y = remote.currentYaw;
      remote.rig.root.visible = remote.alive && remote.flightPhase !== 'aircraft';
      remote.rig.updateAnimation(
        dt,
        remote.horizontalSpeed,
        remote.grounded,
        remote.crouching,
        remote.targetPitch,
        {
          hasWeapon: Boolean(remote.weaponId),
          aiming: remote.aiming,
          reloading: remote.reloading,
          reloadProgress: remote.reloadProgress,
          equipProgress: remote.equipProgress,
          recoilKick: remote.recoilKick,
          flightPhase: remote.flightPhase,
        }
      );
      remote.parachute.setState(
        dt,
        remote.flightPhase === 'parachute' ? remote.parachuteOpen : 0,
        0,
        0
      );
    }

    this.hudThrottleAccum += dt;
    if (this.hudThrottleAccum >= 0.1) {
      this.hudThrottleAccum = 0;
      this.emitTelemetry();
    }
  }

  private updateFppViewmodel(
    dt: number,
    hSpeed: number,
    ads: boolean,
    phase: FlightPhase
  ): void {
    const active = this.getActiveWeapon();
    const spec = active ? WEAPON_CATALOG[active.weaponId] : null;
    const isScoped = Boolean(ads && spec?.hasScope);
    const showVm =
      phase === 'ground' && this.tppBlend < 0.25 && Boolean(this.viewmodelMesh) && !isScoped;
    this.viewmodelRoot.visible = showVm;
    if (!showVm || !active) return;

    this.vmSwayTime += dt * (hSpeed > 0.5 ? 7.5 : 2.1);
    const swayAmp = hSpeed > 0.5 ? 0.008 : 0.002;
    this.vmAdsBlend = THREE.MathUtils.damp(this.vmAdsBlend, ads ? 1 : 0, 16, dt);

    const reloadDip = this.isReloading ? Math.sin(this.reloadProgress * Math.PI) * 0.22 : 0;
    const equipDip = this.equipProgress < 1 ? (1 - this.equipProgress) * 0.28 : 0;

    const hipX = 0.24;
    const hipY = -0.22;
    const hipZ = -0.46;

    const adsX = 0.0;
    const adsY = -0.115;
    const adsZ = -0.34;

    this.viewmodelRoot.position.set(
      THREE.MathUtils.lerp(hipX, adsX, this.vmAdsBlend) + Math.cos(this.vmSwayTime) * swayAmp * (1 - this.vmAdsBlend * 0.7),
      THREE.MathUtils.lerp(hipY, adsY, this.vmAdsBlend) + Math.sin(this.vmSwayTime * 2) * swayAmp * (1 - this.vmAdsBlend * 0.7) - reloadDip - equipDip,
      THREE.MathUtils.lerp(hipZ, adsZ, this.vmAdsBlend) + this.vmRecoil * 0.06
    );

    this.viewmodelRoot.rotation.set(
      this.vmRecoil * 0.11 - reloadDip * 1.4 - equipDip * 1.6,
      0,
      reloadDip * 0.9
    );
  }

  private updatePlayerCamera(
    dt: number,
    pos: { x: number; y: number; z: number },
    yaw: number,
    pitch: number,
    ads: boolean,
    perspective: PerspectiveMode,
    phase: FlightPhase
  ): void {
    const isTpp = perspective === 'tpp';
    this.tppBlend = THREE.MathUtils.damp(this.tppBlend, isTpp ? 1 : 0, 16, dt);

    const sinY = Math.sin(yaw);
    const cosY = Math.cos(yaw);
    const cosP = Math.cos(pitch);
    const sinP = Math.sin(pitch);

    const fwdX = -sinY * cosP;
    const fwdY = sinP;
    const fwdZ = -cosY * cosP;

    const rightX = cosY;
    const rightZ = -sinY;

    // 1. AIRCRAFT CAMERA (FPP = inside cargo bay looking down open rear ramp; TPP = wide exterior chase)
    if (phase === 'aircraft') {
      const targetFov = isTpp ? 68 : 78;
      this.currentFov = THREE.MathUtils.damp(this.currentFov, targetFov, 8, dt);
      if (Math.abs(this.camera.fov - this.currentFov) > 0.05) {
        this.camera.fov = this.currentFov;
        this.camera.updateProjectionMatrix();
      }

      if (!isTpp) {
        // Seated inside the cargo bay looking out the open rear ramp over Suncrest Island
        const cabinEye = getAircraftInteriorWorldPos(this.aircraftState);
        this.camera.position.set(cabinEye.x, cabinEye.y + 1.42, cabinEye.z);
        _camLookTarget.set(
          this.camera.position.x + fwdX * 40,
          this.camera.position.y + fwdY * 40,
          this.camera.position.z + fwdZ * 40
        );
        this.camera.lookAt(_camLookTarget);
      } else {
        // Wide exterior cinematic chase framing the C-48 Skyhawk and island terrain below
        const ac = this.aircraftState.position;
        const dist = 34;
        _camDesired.set(
          ac.x - fwdX * dist,
          ac.y + 8 - fwdY * dist * 0.55,
          ac.z - fwdZ * dist
        );
        this.smoothedCamPos.lerp(_camDesired, 1 - Math.exp(-8 * dt));
        this.camera.position.copy(this.smoothedCamPos);
        this.camera.lookAt(ac.x, ac.y + 1.2, ac.z);
      }
      this.camInitialized = false;
      return;
    }

    // 2. FREEFALL CAMERA (dynamic high-speed FOV + wide dive chase framing)
    if (phase === 'freefall') {
      const targetFov = isTpp ? 84 : 88;
      this.currentFov = THREE.MathUtils.damp(this.currentFov, targetFov, 8, dt);
      if (Math.abs(this.camera.fov - this.currentFov) > 0.05) {
        this.camera.fov = this.currentFov;
        this.camera.updateProjectionMatrix();
      }
      const dist = isTpp ? 6.2 : 0.3;
      _camShoulder.set(pos.x, pos.y + (isTpp ? 1.5 : 1.1), pos.z);
      _camDesired.set(
        _camShoulder.x - fwdX * dist,
        _camShoulder.y - fwdY * dist + (isTpp ? 1.8 : 0),
        _camShoulder.z - fwdZ * dist
      );
      this.smoothedCamPos.lerp(_camDesired, 1 - Math.exp(-12 * dt));
      this.camera.position.copy(this.smoothedCamPos);
      _camLookTarget.set(
        _camShoulder.x + fwdX * 45,
        _camShoulder.y + fwdY * 45,
        _camShoulder.z + fwdZ * 45
      );
      this.camera.lookAt(_camLookTarget);
      this.camInitialized = false;
      return;
    }

    // 3. PARACHUTE CAMERA (elevated chase framing ram-air canopy + player + drop zone)
    if (phase === 'parachute') {
      const targetFov = isTpp ? 74 : 78;
      this.currentFov = THREE.MathUtils.damp(this.currentFov, targetFov, 8, dt);
      if (Math.abs(this.camera.fov - this.currentFov) > 0.05) {
        this.camera.fov = this.currentFov;
        this.camera.updateProjectionMatrix();
      }
      if (isTpp) {
        const dist = 9.2;
        _camShoulder.set(pos.x, pos.y + 3.1, pos.z);
        _camDesired.set(
          _camShoulder.x - fwdX * dist,
          _camShoulder.y - fwdY * dist * 0.6 + 1.4,
          _camShoulder.z - fwdZ * dist
        );
      } else {
        _camShoulder.set(pos.x, pos.y + 1.58, pos.z);
        _camDesired.copy(_camShoulder);
      }
      this.smoothedCamPos.lerp(_camDesired, 1 - Math.exp(-10 * dt));
      this.camera.position.copy(this.smoothedCamPos);
      _camLookTarget.set(
        _camShoulder.x + fwdX * 40,
        _camShoulder.y + fwdY * 40,
        _camShoulder.z + fwdZ * 40
      );
      this.camera.lookAt(_camLookTarget);
      this.camInitialized = false;
      return;
    }

    const active = this.getActiveWeapon();
    const spec = active ? WEAPON_CATALOG[active.weaponId] : null;
    const isScoped = Boolean(ads && spec?.hasScope);

    // Smooth ADS FOV zoom (including tight telescopic Sniper scope zoom)
    const targetFov = ads && spec
      ? isTpp
        ? spec.adsFovTpp
        : spec.adsFovFpp
      : isTpp
        ? this.physics.sprinting
          ? 75
          : 68
        : this.physics.sprinting
          ? 82
          : 76;

    this.currentFov = THREE.MathUtils.damp(this.currentFov, targetFov, isScoped ? 16 : 12, dt);
    if (Math.abs(this.camera.fov - this.currentFov) > 0.05) {
      this.camera.fov = this.currentFov;
      this.camera.updateProjectionMatrix();
    }

    const eyeH = this.physics.crouching
      ? PLAYER_PHYSICS.eyeOffsetCrouch
      : PLAYER_PHYSICS.eyeOffsetStand;

    // Initialize camera follow height on spawn/teleport; smooth only Y gently to absorb stair/slope bumps
    const targetEyeY = pos.y + eyeH;
    if (!this.camInitialized || Math.abs(targetEyeY - this.lastCamFollowY) > 2.5) {
      this.lastCamFollowY = targetEyeY;
      this.camInitialized = true;
    } else if (isScoped || this.tppBlend < 0.08) {
      this.lastCamFollowY = targetEyeY;
    } else {
      this.lastCamFollowY = THREE.MathUtils.damp(this.lastCamFollowY, targetEyeY, 22, dt);
    }

    // Single consistent anchor drives shoulder, camera position, AND lookAt target (zero pitch wobble or horizontal lag)
    _rayOrigin.set(pos.x, this.lastCamFollowY, pos.z);

    const effectiveTpp = isScoped ? 0 : this.tppBlend;
    const targetTppDist = (ads ? 2.1 : 3.55) * effectiveTpp;
    const shoulderOffset = (ads ? 0.62 : 0.56) * effectiveTpp;

    _camShoulder.set(
      _rayOrigin.x + rightX * shoulderOffset,
      _rayOrigin.y + 0.16 * effectiveTpp,
      _rayOrigin.z + rightZ * shoulderOffset
    );

    let safeDist = targetTppDist;
    if (effectiveTpp > 0.05 && targetTppDist > 0.05) {
      _camDir.set(-fwdX, -fwdY, -fwdZ);
      _raycaster.set(_camShoulder, _camDir);
      _raycaster.near = 0.1;
      _raycaster.far = targetTppDist;
      const hits = _raycaster.intersectObjects(this.world.cameraCollisionMeshes, false);
      if (hits.length > 0) {
        safeDist = Math.max(0.35, hits[0].distance - 0.22);
      }
    }

    // Pull in immediately against walls to avoid clipping, ease back out smoothly
    if (safeDist < this.smoothedTppDist) {
      this.smoothedTppDist = safeDist;
    } else {
      this.smoothedTppDist = THREE.MathUtils.damp(this.smoothedTppDist, safeDist, 14, dt);
    }

    _camDesired.set(
      _camShoulder.x - fwdX * this.smoothedTppDist,
      _camShoulder.y - fwdY * this.smoothedTppDist,
      _camShoulder.z - fwdZ * this.smoothedTppDist
    );

    this.smoothedCamPos.copy(_camDesired);
    this.camera.position.copy(this.smoothedCamPos);

    _camLookTarget.set(
      _camShoulder.x + fwdX * 32,
      _camShoulder.y + fwdY * 32,
      _camShoulder.z + fwdZ * 32
    );
    this.camera.lookAt(_camLookTarget);
  }

  private emitTelemetry(): void {
    const snap = this.input.peekState();
    const deg = (((-snap.yaw * 180) / Math.PI) % 360 + 360) % 360;
    const pos = this.physics.predictedPosition;
    const active = this.getActiveWeapon();
    const spec = active ? WEAPON_CATALOG[active.weaponId] : null;
    const scoped = Boolean(this.aimingFlag && spec?.hasScope && !this.paused);

    const nowMs = Date.now();
    this.killFeed = this.killFeed.filter((e) => nowMs - e.serverTime < 6000);
    let botsAlive = 0;
    let botsTotal = 0;
    const mapEntities: HudTelemetry['mapEntities'] = [];
    for (const r of this.remotePlayers.values()) {
      if (r.isBot) {
        botsTotal++;
        if (r.alive) botsAlive++;
      }
      if (r.alive) {
        const isAlly =
          Boolean(this.localTeamId) && Boolean(r.teamId) && this.localTeamId === r.teamId;
        mapEntities.push({
          id: r.id,
          x: r.currentPos.x,
          z: r.currentPos.z,
          yaw: r.currentYaw,
          isBot: r.isBot,
          teamId: r.teamId,
          isAlly,
          alive: r.alive,
        });
      }
    }

    const nearest = getNearestLocation(pos.x, pos.z);

    this.onTelemetry({
      connectionStatus: this.connectionStatus,
      playersOnline: (this.localPlayerId ? 1 : 0) + this.remotePlayers.size,
      botsAlive,
      botsTotal,
      botConfig: this.botConfig,
      killFeed: this.killFeed,
      pingMs: this.pingMs,
      fps: this.currentFps,
      headingDeg: Math.round(deg),
      perspective: snap.perspective,
      crouching: this.physics.crouching,
      sprinting: this.physics.sprinting,
      walking: this.walkingFlag,
      aiming: this.aimingFlag,
      scoped,
      grounded: this.physics.grounded,
      pointerLocked: this.input.isPointerLocked(),
      health: Math.round(this.health),
      maxHealth: this.maxHealth,
      stamina: Math.round(this.stamina),
      inventory: this.inventory,
      weapons: this.weapons,
      activeWeaponSlot: this.activeWeaponSlot,
      isReloading: this.isReloading,
      reloadProgress: this.reloadProgress,
      equipProgress: this.equipProgress,
      crosshairSpread: this.crosshairSpread,
      hitFeedback: this.hitFeedback,
      nearbyItem: this.nearbyItem,
      nearbyDoor: this.nearbyDoor,
      locationName: nearest.location.name,
      timeOfDay: this.timeOfDay,
      weather: this.weather,
      autoCycle: this.autoCycle,
      mapEntities,
      damageFlash: this.damageFlashTimer > 0,
      coords: {
        x: Math.round(pos.x),
        y: Math.round(pos.y),
        z: Math.round(pos.z),
      },
      flightPhase: this.physics.flightPhase,
      altitudeAGL: Math.round(this.physics.altitudeAGL),
      airSpeedMs: Math.round(
        this.physics.flightPhase === 'aircraft'
          ? this.aircraftState.route.speed
          : Math.hypot(this.physics.airVel.x, this.physics.airVel.y, this.physics.airVel.z)
      ),
      aircraft: this.aircraftState.active ? this.aircraftState : null,
      canJumpAircraft:
        this.physics.flightPhase === 'aircraft' &&
        this.aircraftState.active &&
        this.aircraftState.progress >= FLIGHT_CONFIG.canJumpStartProgress,
      canDeployParachute:
        this.physics.flightPhase === 'freefall' &&
        this.physics.altitudeAGL >= FLIGHT_CONFIG.manualDeployMinAGL,
      jumpersOnPlane:
        (this.physics.flightPhase === 'aircraft' ? 1 : 0) +
        Array.from(this.remotePlayers.values()).filter(
          (r) => r.alive && r.flightPhase === 'aircraft'
        ).length,
    });
  }

  private handleResize = (): void => {
    if (this.disposed) return;
    const width = this.container.clientWidth || window.innerWidth;
    const height = Math.max(1, this.container.clientHeight || window.innerHeight);
    this.camera.aspect = width / height;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(width, height);
  };

  private handleContextLost = (e: Event): void => {
    e.preventDefault();
    this.onContextLost?.(true);
  };

  private handleContextRestored = (): void => {
    this.onContextLost?.(false);
  };

  public dispose(): void {
    this.disposed = true;
    cancelAnimationFrame(this.frameId);
    clearTimeout(this.frameId);

    this.network.disconnect();
    this.detachInput?.();
    window.removeEventListener('resize', this.handleResize);
    this.renderer.domElement.removeEventListener('webglcontextlost', this.handleContextLost);
    this.renderer.domElement.removeEventListener('webglcontextrestored', this.handleContextRestored);

    this.leaveMatch();
    this.scene.remove(this.aircraftMesh.group);
    this.aircraftMesh.dispose();
    this.combatEffects.dispose();
    this.rangeTargetsRenderer.dispose();
    this.worldItemsRenderer.dispose();
    this.world.dispose();
    this.materials.dispose();
    this.textures.dispose();
    this.physics.dispose();
    this.audio.dispose();

    this.renderer.dispose();
    if (this.renderer.domElement.parentNode === this.container) {
      this.container.removeChild(this.renderer.domElement);
    }
  }
}
