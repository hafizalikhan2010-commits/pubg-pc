export type PlatformType = 'android' | 'pc';

export type PerspectiveMode = 'tpp' | 'fpp';

export type GraphicsQuality = 'low' | 'high' | 'ultra';

export type HitRegion = 'head' | 'torso' | 'arm' | 'leg';

export type ControlScheme = 'auto' | 'touch' | 'desktop';

export type TimeOfDayMode = 'dawn' | 'day' | 'sunset' | 'night';

export type WeatherMode = 'clear' | 'overcast' | 'fog' | 'rain';

export type FlightPhase = 'aircraft' | 'freefall' | 'parachute' | 'landing' | 'ground';

export interface FlightRoute {
  id: string;
  name: string;
  startX: number;
  startZ: number;
  endX: number;
  endZ: number;
  altitude: number;
  speed: number;
}

export interface AircraftState {
  route: FlightRoute;
  elapsedSec: number;
  progress: number;
  active: boolean;
  rampOpen: boolean;
  position: Vec3;
  yaw: number;
}

export type MapLocationKind =
  | 'town'
  | 'city'
  | 'military'
  | 'industrial'
  | 'warehouse'
  | 'farm'
  | 'residential'
  | 'coastal'
  | 'research';

export interface MapWaypoint {
  x: number;
  z: number;
  label?: string;
}

export type BotDifficulty = 'easy' | 'normal' | 'hard';

export type BotTeamMode = 'ffa' | 'squads';

export interface BotConfig {
  count: number;
  difficulty: BotDifficulty;
  teamMode: BotTeamMode;
}

export interface CharacterAppearance {
  fatigues: string;
  vest: string;
  helmet: string;
}

export interface EliminationEvent {
  id: string;
  killerId: string;
  killerName: string;
  victimId: string;
  victimName: string;
  weaponId: WeaponId | 'hazard' | 'fall';
  headshot: boolean;
  serverTime: number;
}

export type WeaponCategory = 'ar' | 'smg' | 'shotgun' | 'sniper';

export type WeaponId = 'kestrel_55' | 'viper_9' | 'breaker_12' | 'longbow_7';

export type FireMode = 'auto' | 'semi' | 'burst';

export type AmmoKind = 'ammo_556' | 'ammo_9mm' | 'ammo_12g' | 'ammo_762';

export type InventoryItemKind =
  | 'bandage'
  | 'first_aid'
  | 'energy_drink'
  | 'field_ration'
  | 'utility_flare'
  | 'armor_plate'
  | AmmoKind
  | WeaponId;

export interface InventoryItem {
  kind: InventoryItemKind;
  quantity: number;
}

export interface EquippedWeaponState {
  slotIndex: 0 | 1;
  weaponId: WeaponId;
  ammoInMag: number;
  fireMode: FireMode;
}

export interface WorldItem {
  id: string;
  kind: InventoryItemKind;
  position: Vec3;
}

export interface RangeTargetState {
  id: string;
  label: string;
  position: Vec3;
  yaw: number;
  hp: number;
  maxHp: number;
  alive: boolean;
}

export interface Vec3 {
  x: number;
  y: number;
  z: number;
}

export interface PlayerInputPacket {
  seq: number;
  dt: number;
  moveX: number;
  moveZ: number;
  yaw: number;
  pitch: number;
  sprint: boolean;
  walk: boolean;
  jump: boolean;
  crouch: boolean;
  ads: boolean;
  perspective: PerspectiveMode;
}

export interface NetPlayerState {
  id: string;
  callsign: string;
  platform: PlatformType;
  isBot?: boolean;
  teamId?: string;
  appearance?: CharacterAppearance;
  botBehavior?: 'patrol' | 'loot' | 'combat' | 'heal' | 'recover';
  position: Vec3;
  velocity: Vec3;
  yaw: number;
  pitch: number;
  grounded: boolean;
  crouching: boolean;
  sprinting: boolean;
  aiming: boolean;
  perspective: PerspectiveMode;
  accentColor: string;
  health: number;
  maxHealth: number;
  stamina: number;
  inventory: InventoryItem[];
  weapons: Array<EquippedWeaponState | null>;
  activeWeaponSlot: 0 | 1;
  isReloading: boolean;
  reloadProgress: number; // 0..1
  equipProgress: number;  // 0..1 (1 = ready)
  lastProcessedSeq: number;
  flightPhase?: FlightPhase;
  parachuteOpen?: number; // 0..1
  altitudeAGL?: number;
  airVel?: Vec3;
}

export interface ShotVisualEvent {
  shooterId: string;
  weaponId: WeaponId;
  muzzlePos: Vec3;
  impacts: Array<{
    pos: Vec3;
    normal: Vec3;
    hitKind:
      | 'world'
      | 'target_body'
      | 'target_head'
      | 'player_body'
      | 'player_head'
      | 'player_arm'
      | 'player_leg'
      | 'none';
    damage: number;
  }>;
  serverTime: number;
}

export interface HitConfirmEvent {
  hitKind: 'body' | 'head' | 'arm' | 'leg';
  damage: number;
  eliminated: boolean;
  targetLabel?: string;
}

export type ClientToServerMessage =
  | {
      type: 'client:join';
      callsign: string;
      platform: PlatformType;
      perspective: PerspectiveMode;
      botConfig?: BotConfig;
    }
  | {
      type: 'client:configure_bots';
      config: BotConfig;
    }
  | {
      type: 'client:input';
      input: PlayerInputPacket;
    }
  | {
      type: 'client:toggle_door';
      doorId: string;
    }
  | {
      type: 'client:pickup';
      itemId: string;
    }
  | {
      type: 'client:drop';
      itemKind: InventoryItemKind;
    }
  | {
      type: 'client:use_item';
      itemKind: InventoryItemKind;
    }
  | {
      type: 'client:switch_weapon';
      slot: 0 | 1;
    }
  | {
      type: 'client:drop_weapon';
      slot: 0 | 1;
    }
  | {
      type: 'client:reload';
    }
  | {
      type: 'client:toggle_fire_mode';
    }
  | {
      type: 'client:fire';
      origin: Vec3;
      yaw: number;
      pitch: number;
      ads: boolean;
    }
  | {
      type: 'client:respawn';
    }
  | {
      type: 'client:jump_aircraft';
    }
  | {
      type: 'client:deploy_parachute';
    }
  | {
      type: 'client:start_drop';
      routeIndex?: number;
    }
  | {
      type: 'client:ping';
      clientTime: number;
    };

export type ServerToClientMessage =
  | {
      type: 'server:welcome';
      playerId: string;
      serverTime: number;
      tickRate: number;
      players: NetPlayerState[];
      worldItems: WorldItem[];
      targets: RangeTargetState[];
      botConfig: BotConfig;
      openDoorIds?: string[];
      aircraft?: AircraftState;
    }
  | {
      type: 'server:snapshot';
      serverTime: number;
      players: NetPlayerState[];
      worldItems: WorldItem[];
      targets: RangeTargetState[];
      botConfig: BotConfig;
      openDoorIds?: string[];
      aircraft?: AircraftState;
    }
  | {
      type: 'server:player_joined';
      player: NetPlayerState;
    }
  | {
      type: 'server:player_left';
      playerId: string;
    }
  | {
      type: 'server:shot';
      event: ShotVisualEvent;
    }
  | {
      type: 'server:hit_confirm';
      event: HitConfirmEvent;
    }
  | {
      type: 'server:elimination';
      event: EliminationEvent;
    }
  | {
      type: 'server:pong';
      clientTime: number;
      serverTime: number;
    };
