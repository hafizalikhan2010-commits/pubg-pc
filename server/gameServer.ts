import { randomUUID } from 'node:crypto';
import type { IncomingMessage } from 'node:http';
import type { Server as HttpServer } from 'node:http';
import { WebSocket, WebSocketServer } from 'ws';
import {
  BOT_DIFFICULTY_PROFILES,
  BOT_PATROL_WAYPOINTS,
  BOT_ROSTER,
  BOT_SPAWN_SLOTS,
  DEFAULT_BOT_CONFIG,
  isPointClearOfObstacles,
  resolveClearSpawnPoint,
  sanitizeBotConfig,
} from '../shared/bots.ts';
import {
  ITEM_CATALOG,
  ITEM_PICKUP_RADIUS,
  MAX_INVENTORY_SLOTS,
  createInitialWorldItems,
  isAmmoItem,
  isWeaponItem,
} from '../shared/items.ts';
import {
  FLIGHT_CONFIG,
  FLIGHT_ROUTES,
  createInitialAircraftState,
  getAircraftExitWorldPos,
  getAircraftInteriorWorldPos,
  getAirborneLandingSurfaceY,
  sampleAircraftState,
  stepAirbornePhysics,
} from '../shared/flightSystem.ts';
import { MAP_LOCATIONS } from '../shared/mapLocations.ts';
import type {
  AircraftState,
  AmmoKind,
  BotConfig,
  ClientToServerMessage,
  EliminationEvent,
  EquippedWeaponState,
  InventoryItemKind,
  NetPlayerState,
  PerspectiveMode,
  PlatformType,
  PlayerInputPacket,
  RangeTargetState,
  ServerToClientMessage,
  ShotVisualEvent,
  Vec3,
  WeaponId,
  WorldItem,
} from '../shared/types.ts';
import {
  AMMO_CATALOG,
  RANGE_TARGET_DEFS,
  WEAPON_CATALOG,
  getRangeTargetBasePos,
} from '../shared/weapons.ts';
import {
  PLAYER_ACCENT_COLORS,
  PLAYER_PHYSICS,
  SPAWN_POINTS,
  TEST_HAZARD_PAD,
  WORLD_CONFIG,
  WORLD_DOORS,
  getGroundHeightAt,
} from '../shared/worldConfig.ts';
import {
  createBotRuntimeState,
  notifyBotDamaged,
  notifyBotHeardShot,
  updateBotBrain,
  type BotEntityView,
  type BotRuntimeState,
  type BotWorldCallbacks,
} from './botBrain.ts';
import { ServerPhysicsWorld } from './physicsWorld.ts';

interface ConnectedPlayer {
  id: string;
  socket: WebSocket | null;
  isBot: boolean;
  state: NetPlayerState;
  inputQueue: PlayerInputPacket[];
  lastInput: PlayerInputPacket;
  spawnIndex: number;
  lastShotAtSec: number;
  reloadEndsAtSec: number | null;
  reloadDurationSec: number;
  equipReadyAtSec: number;
  equipDurationSec: number;
  landingEndsAtSec: number | null;
}

interface InternalTarget {
  state: RangeTargetState;
  respawnAtSec: number | null;
}

interface InternalBot {
  player: ConnectedPlayer;
  brain: BotRuntimeState;
  rosterIndex: number;
  dropProgress: number;
  targetDropPos: { x: number; z: number };
}

export class GameServer {
  private wss: WebSocketServer;
  private physics = new ServerPhysicsWorld();
  private players = new Map<string, ConnectedPlayer>();
  private bots = new Map<string, InternalBot>();
  private botConfig: BotConfig = { ...DEFAULT_BOT_CONFIG };
  private worldItems: WorldItem[] = [];
  private openDoorIds = new Set<string>();
  private targets = new Map<string, InternalTarget>();
  private tickInterval: NodeJS.Timeout | null = null;
  private spawnCounter = 0;
  private nextLootRespawnSec = 0;
  private botCallbacks: BotWorldCallbacks;
  private routeIndex = 0;
  private aircraft: AircraftState = createInitialAircraftState(0);

  constructor(httpServer: HttpServer) {
    this.wss = new WebSocketServer({
      server: httpServer,
      path: '/ws',
    });
    this.botCallbacks = {
      getAllEntities: () => this.getAllEntityViews(),
      getWorldItems: () => this.worldItems,
      pickupItem: (botId, itemId) => {
        const bot = this.bots.get(botId);
        if (bot) this.handlePickup(bot.player, itemId);
      },
      useItem: (botId, kind) => {
        const bot = this.bots.get(botId);
        if (bot) this.handleUseItem(bot.player, kind);
      },
      switchWeapon: (botId, slot) => {
        const bot = this.bots.get(botId);
        if (bot) this.handleSwitchWeapon(bot.player, slot);
      },
      reload: (botId) => {
        const bot = this.bots.get(botId);
        if (bot) this.handleStartReload(bot.player);
      },
      fire: (botId, yaw, pitch, ads) => {
        const bot = this.bots.get(botId);
        if (bot) this.handleFire(bot.player, yaw, pitch, ads);
      },
    };
  }

  public async start(): Promise<void> {
    await this.physics.init();
    this.worldItems = createInitialWorldItems();
    this.nextLootRespawnSec = this.nowSec() + 12;

    for (const def of RANGE_TARGET_DEFS) {
      this.targets.set(def.id, {
        state: {
          id: def.id,
          label: def.label,
          position: getRangeTargetBasePos(def),
          yaw: def.yaw,
          hp: def.maxHp,
          maxHp: def.maxHp,
          alive: true,
        },
        respawnAtSec: null,
      });
    }

    // Populate initial configured AI bots
    this.syncBotPopulation();

    this.wss.on('connection', (socket: WebSocket, _req: IncomingMessage) => {
      this.handleConnection(socket);
    });

    const tickMs = Math.round(1000 / WORLD_CONFIG.serverTickRate);
    this.tickInterval = setInterval(() => {
      this.tick(1 / WORLD_CONFIG.serverTickRate);
    }, tickMs);
  }

  public stop(): void {
    if (this.tickInterval) {
      clearInterval(this.tickInterval);
      this.tickInterval = null;
    }
    this.wss.close();
  }

  public getPlayerCount(): number {
    return this.players.size;
  }

  private nowSec(): number {
    return Date.now() / 1000;
  }

  private handleConnection(socket: WebSocket): void {
    const playerId = randomUUID().slice(0, 8);
    let joined = false;

    socket.on('message', (raw) => {
      let msg: ClientToServerMessage;
      try {
        msg = JSON.parse(raw.toString()) as ClientToServerMessage;
      } catch {
        return;
      }

      if (msg.type === 'client:ping') {
        this.send(socket, {
          type: 'server:pong',
          clientTime: msg.clientTime,
          serverTime: Date.now(),
        });
        return;
      }

      if (msg.type === 'client:join') {
        if (joined) return;
        joined = true;
        if (msg.botConfig) {
          this.applyBotConfig(msg.botConfig);
        }
        this.joinPlayer(playerId, socket, msg.callsign, msg.platform, msg.perspective);
        return;
      }

      if (!joined) return;
      const player = this.players.get(playerId);
      if (!player) return;

      switch (msg.type) {
        case 'client:configure_bots':
          this.applyBotConfig(msg.config);
          break;
        case 'client:input':
          if (player.inputQueue.length < 16) {
            player.inputQueue.push(this.sanitizeInput(msg.input));
          }
          break;
        case 'client:toggle_door':
          this.handleToggleDoor(player, msg.doorId);
          break;
        case 'client:pickup':
          this.handlePickup(player, msg.itemId);
          break;
        case 'client:drop':
          this.handleDrop(player, msg.itemKind);
          break;
        case 'client:use_item':
          this.handleUseItem(player, msg.itemKind);
          break;
        case 'client:switch_weapon':
          this.handleSwitchWeapon(player, msg.slot);
          break;
        case 'client:drop_weapon':
          this.handleDropWeapon(player, msg.slot);
          break;
        case 'client:reload':
          this.handleStartReload(player);
          break;
        case 'client:toggle_fire_mode':
          this.handleToggleFireMode(player);
          break;
        case 'client:fire':
          this.handleFire(player, msg.yaw, msg.pitch, Boolean(msg.ads));
          break;
        case 'client:respawn':
          this.handleRespawn(player);
          break;
        case 'client:jump_aircraft':
          this.handleJumpAircraft(player);
          break;
        case 'client:deploy_parachute':
          this.handleDeployParachute(player);
          break;
        case 'client:start_drop':
          this.handleStartDrop(player, msg.routeIndex);
          break;
      }
    });

    socket.on('close', () => {
      if (joined) this.leavePlayer(playerId);
    });

    socket.on('error', () => {
      if (joined) this.leavePlayer(playerId);
    });
  }

  private sanitizeInput(raw: PlayerInputPacket): PlayerInputPacket {
    const clamp = (v: number, min: number, max: number) =>
      Number.isFinite(v) ? Math.max(min, Math.min(max, v)) : 0;

    return {
      seq: Math.max(0, Math.floor(raw.seq || 0)),
      dt: clamp(raw.dt, 0.004, 0.05),
      moveX: clamp(raw.moveX, -1, 1),
      moveZ: clamp(raw.moveZ, -1, 1),
      yaw: Number.isFinite(raw.yaw) ? raw.yaw : 0,
      pitch: clamp(raw.pitch, -1.42, 1.42),
      sprint: Boolean(raw.sprint),
      walk: Boolean(raw.walk),
      jump: Boolean(raw.jump),
      crouch: Boolean(raw.crouch),
      ads: Boolean(raw.ads),
      perspective: raw.perspective === 'fpp' ? 'fpp' : 'tpp',
    };
  }

  private joinPlayer(
    playerId: string,
    socket: WebSocket,
    rawCallsign: string,
    platform: PlatformType,
    perspective: PerspectiveMode
  ): void {
    const idx = this.spawnCounter++;
    const spawn = SPAWN_POINTS[idx % SPAWN_POINTS.length];
    const spawnY = getGroundHeightAt(spawn.x, spawn.z) + 0.05;
    const accentColor = PLAYER_ACCENT_COLORS[idx % PLAYER_ACCENT_COLORS.length];

    const safeCallsign =
      (rawCallsign || 'Survivor')
        .replace(/[^a-zA-Z0-9 _-]/g, '')
        .trim()
        .slice(0, 16) || `Runner-${playerId.slice(0, 4)}`;

    const teamId = this.botConfig.teamMode === 'squads' ? 'alpha' : `solo_${playerId}`;

    // Ensure a fresh transport pass if current aircraft already passed jump zone
    if (!this.aircraft.active || this.aircraft.progress >= FLIGHT_CONFIG.autoEjectProgress - 0.12) {
      this.startNewFlight((this.routeIndex + 1) % FLIGHT_ROUTES.length, false);
    }

    const cabinPos = getAircraftInteriorWorldPos(this.aircraft);
    const groundAtCabin = getGroundHeightAt(cabinPos.x, cabinPos.z);

    // Match begins unarmed: players must loot weapons & ammo on the island
    const state: NetPlayerState = {
      id: playerId,
      callsign: safeCallsign,
      platform: platform === 'android' ? 'android' : 'pc',
      isBot: false,
      teamId,
      position: { ...cabinPos },
      velocity: { x: 0, y: 0, z: 0 },
      yaw: this.aircraft.yaw + Math.PI, // face out the open rear cargo ramp
      pitch: -0.22,
      grounded: false,
      crouching: false,
      sprinting: false,
      aiming: false,
      perspective: perspective === 'fpp' ? 'fpp' : 'tpp',
      accentColor,
      health: 100,
      maxHealth: 100,
      stamina: 100,
      inventory: [],
      weapons: [null, null],
      activeWeaponSlot: 0,
      isReloading: false,
      reloadProgress: 0,
      equipProgress: 1,
      lastProcessedSeq: 0,
      flightPhase: 'aircraft',
      parachuteOpen: 0,
      altitudeAGL: Math.max(0, cabinPos.y - groundAtCabin),
      airVel: { x: 0, y: 0, z: 0 },
    };

    // Place collider disabled while riding aboard aircraft so mid-air hits cannot occur
    this.physics.addPlayer(playerId, { x: spawn.x, y: spawnY, z: spawn.z });
    this.physics.setPlayerColliderEnabled(playerId, false);

    const player: ConnectedPlayer = {
      id: playerId,
      socket,
      isBot: false,
      state,
      inputQueue: [],
      spawnIndex: idx,
      lastShotAtSec: 0,
      reloadEndsAtSec: null,
      reloadDurationSec: 0,
      equipReadyAtSec: 0,
      equipDurationSec: 0,
      landingEndsAtSec: null,
      lastInput: {
        seq: 0,
        dt: 1 / WORLD_CONFIG.serverTickRate,
        moveX: 0,
        moveZ: 0,
        yaw: state.yaw,
        pitch: state.pitch,
        sprint: false,
        walk: false,
        jump: false,
        crouch: false,
        ads: false,
        perspective: state.perspective,
      },
    };

    this.players.set(playerId, player);

    this.send(socket, {
      type: 'server:welcome',
      playerId,
      serverTime: Date.now(),
      tickRate: WORLD_CONFIG.serverTickRate,
      players: this.getAllStates(),
      worldItems: this.worldItems,
      targets: this.getTargetStates(),
      botConfig: this.botConfig,
      openDoorIds: Array.from(this.openDoorIds),
      aircraft: this.aircraft,
    });

    this.broadcastExcept(playerId, {
      type: 'server:player_joined',
      player: state,
    });
  }

  private getAllStates(): NetPlayerState[] {
    const out: NetPlayerState[] = [];
    for (const p of this.players.values()) out.push(p.state);
    for (const b of this.bots.values()) out.push(b.player.state);
    return out;
  }

  private getAllEntityViews(): BotEntityView[] {
    const out: BotEntityView[] = [];
    for (const p of this.players.values()) out.push({ id: p.id, state: p.state, isBot: false });
    for (const b of this.bots.values()) out.push({ id: b.player.id, state: b.player.state, isBot: true });
    return out;
  }

  private findEntity(id: string): ConnectedPlayer | undefined {
    return this.players.get(id) ?? this.bots.get(id)?.player;
  }

  private applyBotConfig(rawConfig: BotConfig): void {
    this.botConfig = sanitizeBotConfig(rawConfig);
    this.reassignTeams();
    this.syncBotPopulation();
  }

  private reassignTeams(): void {
    for (const p of this.players.values()) {
      p.state.teamId = this.botConfig.teamMode === 'squads' ? 'alpha' : `solo_${p.id}`;
    }
    const squadOrder = ['bravo', 'charlie', 'alpha'] as const;
    for (const bot of this.bots.values()) {
      bot.player.state.teamId =
        this.botConfig.teamMode === 'squads'
          ? squadOrder[bot.rosterIndex % squadOrder.length]
          : `solo_${bot.player.id}`;
    }
  }

  private pickBestBotSpawn(excludeId?: string): { x: number; y: number; z: number; yaw: number } {
    let bestSlot = BOT_SPAWN_SLOTS[Math.floor(Math.random() * BOT_SPAWN_SLOTS.length)];
    let bestScore = -1;

    for (const slot of BOT_SPAWN_SLOTS) {
      const clear = resolveClearSpawnPoint(slot.x, slot.z, 1.0);
      let minDist = Infinity;
      for (const e of this.getAllEntityViews()) {
        if (e.id === excludeId || e.state.health <= 0) continue;
        const d = Math.hypot(e.state.position.x - clear.x, e.state.position.z - clear.z);
        if (d < minDist) minDist = d;
      }
      const jitter = Math.random() * 6;
      const score = (Number.isFinite(minDist) ? minDist : 40) + jitter;
      if (score > bestScore) {
        bestScore = score;
        bestSlot = { x: clear.x, z: clear.z, yaw: slot.yaw };
      }
    }

    const safe = resolveClearSpawnPoint(bestSlot.x, bestSlot.z, 1.0);
    return {
      x: safe.x,
      y: getGroundHeightAt(safe.x, safe.z) + 0.05,
      z: safe.z,
      yaw: bestSlot.yaw,
    };
  }

  private initMatchLoadout(player: ConnectedPlayer, preserveLoadout = false): void {
    if (preserveLoadout) return;
    player.state.inventory = [];
    player.state.weapons = [null, null];
    player.state.activeWeaponSlot = 0;
    this.cancelReload(player);
  }

  private createBotLoadout(): {
    weapons: Array<EquippedWeaponState | null>;
    inventory: Array<{ kind: InventoryItemKind; quantity: number }>;
  } {
    // Bots follow the exact same fair battle royale rule as human players: start empty & loot!
    return {
      weapons: [null, null],
      inventory: [],
    };
  }

  private syncBotPopulation(): void {
    const desired = this.botConfig.count;
    // Remove excess bots
    while (this.bots.size > desired) {
      const lastKey = Array.from(this.bots.keys()).pop();
      if (!lastKey) break;
      this.bots.delete(lastKey);
      this.physics.removePlayer(lastKey);
      this.broadcast({ type: 'server:player_left', playerId: lastKey });
    }

    // Spawn missing bots with unique personas & non-overlapping clear spawn slots
    const usedIndices = new Set<number>();
    for (const b of this.bots.values()) usedIndices.add(b.rosterIndex);

    const now = this.nowSec();
    const squadOrder = ['bravo', 'charlie', 'alpha'] as const;

    while (this.bots.size < desired) {
      let rosterIndex = 0;
      while (usedIndices.has(rosterIndex) && rosterIndex < BOT_ROSTER.length) {
        rosterIndex++;
      }
      usedIndices.add(rosterIndex);
      const persona = BOT_ROSTER[rosterIndex % BOT_ROSTER.length];
      const botId = `bot_${rosterIndex + 1}`;
      const spawn = this.pickBestBotSpawn(botId);
      const loadout = this.createBotLoadout();
      const teamId =
        this.botConfig.teamMode === 'squads'
          ? squadOrder[rosterIndex % squadOrder.length]
          : `solo_${botId}`;

      const boardPlane =
        this.aircraft.active && this.aircraft.progress < FLIGHT_CONFIG.autoEjectProgress - 0.1;
      const cabinPos = getAircraftInteriorWorldPos(this.aircraft);
      const startPos = boardPlane ? { ...cabinPos } : { x: spawn.x, y: spawn.y, z: spawn.z };
      const targetLoc = MAP_LOCATIONS[rosterIndex % MAP_LOCATIONS.length];
      const dropProgress = Math.min(
        0.78,
        Math.max(0.14, 0.16 + ((rosterIndex * 0.13) % 0.56))
      );

      const state: NetPlayerState = {
        id: botId,
        callsign: persona.name,
        platform: 'pc',
        isBot: true,
        teamId,
        appearance: {
          fatigues: persona.fatigues,
          vest: persona.vest,
          helmet: persona.helmet,
        },
        botBehavior: 'patrol',
        position: startPos,
        velocity: { x: 0, y: 0, z: 0 },
        yaw: boardPlane ? this.aircraft.yaw + Math.PI : spawn.yaw,
        pitch: 0,
        grounded: !boardPlane,
        crouching: false,
        sprinting: false,
        aiming: false,
        perspective: 'tpp',
        accentColor: persona.accentColor,
        health: 100,
        maxHealth: 100,
        stamina: 100,
        inventory: loadout.inventory,
        weapons: loadout.weapons,
        activeWeaponSlot: 0,
        isReloading: false,
        reloadProgress: 0,
        equipProgress: 1,
        lastProcessedSeq: 0,
        flightPhase: boardPlane ? 'aircraft' : 'ground',
        parachuteOpen: 0,
        altitudeAGL: boardPlane ? Math.max(0, cabinPos.y - getGroundHeightAt(cabinPos.x, cabinPos.z)) : 0,
        airVel: { x: 0, y: 0, z: 0 },
      };

      const player: ConnectedPlayer = {
        id: botId,
        socket: null,
        isBot: true,
        state,
        inputQueue: [],
        spawnIndex: rosterIndex,
        lastShotAtSec: 0,
        reloadEndsAtSec: null,
        reloadDurationSec: 0,
        equipReadyAtSec: 0,
        equipDurationSec: 0,
        landingEndsAtSec: null,
        lastInput: {
          seq: 0,
          dt: 1 / WORLD_CONFIG.serverTickRate,
          moveX: 0,
          moveZ: 0,
          yaw: state.yaw,
          pitch: 0,
          sprint: false,
          walk: false,
          jump: false,
          crouch: false,
          ads: false,
          perspective: 'tpp',
        },
      };

      const brain = createBotRuntimeState(
        botId,
        { x: spawn.x, y: spawn.y, z: spawn.z },
        spawn.yaw,
        now,
        (rosterIndex % 5) * 0.04
      );
      this.physics.addPlayer(botId, { x: spawn.x, y: spawn.y, z: spawn.z });
      if (boardPlane) {
        this.physics.setPlayerColliderEnabled(botId, false);
      }
      this.bots.set(botId, {
        player,
        brain,
        rosterIndex,
        dropProgress,
        targetDropPos: { x: targetLoc.x, z: targetLoc.z },
      });
      this.broadcast({ type: 'server:player_joined', player: state });
    }
  }

  private respawnBot(bot: InternalBot): void {
    const spawn = this.pickBestBotSpawn(bot.player.id);
    const loadout = this.createBotLoadout();

    bot.player.state.position = { x: spawn.x, y: spawn.y, z: spawn.z };
    bot.player.state.velocity = { x: 0, y: 0, z: 0 };
    bot.player.state.yaw = spawn.yaw;
    bot.player.state.pitch = 0;
    bot.player.state.health = bot.player.state.maxHealth;
    bot.player.state.stamina = 100;
    bot.player.state.crouching = false;
    bot.player.state.inventory = loadout.inventory;
    bot.player.state.weapons = loadout.weapons;
    bot.player.state.activeWeaponSlot = 0;
    bot.player.state.flightPhase = 'ground';
    bot.player.state.parachuteOpen = 0;
    bot.player.state.altitudeAGL = 0;
    bot.player.state.airVel = { x: 0, y: 0, z: 0 };
    bot.player.landingEndsAtSec = null;
    this.cancelReload(bot.player);
    bot.brain = createBotRuntimeState(
      bot.player.id,
      bot.player.state.position,
      spawn.yaw,
      this.nowSec(),
      0.1
    );
    this.physics.addPlayer(bot.player.id, bot.player.state.position);
  }

  private getAmmoCount(player: ConnectedPlayer, ammoKind: AmmoKind): number {
    return player.state.inventory.find((s) => s.kind === ammoKind)?.quantity ?? 0;
  }

  private addAmmo(player: ConnectedPlayer, ammoKind: AmmoKind, amount: number): boolean {
    const meta = AMMO_CATALOG[ammoKind];
    const existing = player.state.inventory.find((s) => s.kind === ammoKind);
    if (existing) {
      if (existing.quantity >= meta.maxReserve) return false;
      existing.quantity = Math.min(meta.maxReserve, existing.quantity + amount);
      return true;
    }
    if (player.state.inventory.length >= MAX_INVENTORY_SLOTS) return false;
    player.state.inventory.push({ kind: ammoKind, quantity: Math.min(meta.maxReserve, amount) });
    return true;
  }

  private consumeAmmo(player: ConnectedPlayer, ammoKind: AmmoKind, amount: number): number {
    const slotIdx = player.state.inventory.findIndex((s) => s.kind === ammoKind);
    if (slotIdx === -1) return 0;
    const slot = player.state.inventory[slotIdx];
    const taken = Math.min(slot.quantity, amount);
    slot.quantity -= taken;
    if (slot.quantity <= 0) {
      player.state.inventory.splice(slotIdx, 1);
    }
    return taken;
  }

  private handlePickup(player: ConnectedPlayer, itemId: string): void {
    if (player.state.health <= 0 || (player.state.flightPhase ?? 'ground') !== 'ground') return;
    const itemIdx = this.worldItems.findIndex((i) => i.id === itemId);
    if (itemIdx === -1) return;

    const item = this.worldItems[itemIdx];
    const dist = Math.hypot(
      player.state.position.x - item.position.x,
      player.state.position.z - item.position.z
    );
    const dy = Math.abs(player.state.position.y - item.position.y);
    if (dist > ITEM_PICKUP_RADIUS + 0.6 || dy > 2.4) return;

    // 1. Weapon pickup -> equip into empty slot, or swap with active slot and drop previous weapon
    if (isWeaponItem(item.kind)) {
      const spec = WEAPON_CATALOG[item.kind];
      const emptyIdx = player.state.weapons.findIndex((w) => w === null);
      const targetSlot: 0 | 1 = emptyIdx !== -1 ? (emptyIdx as 0 | 1) : player.state.activeWeaponSlot;

      const replaced = player.state.weapons[targetSlot];
      if (replaced) {
        this.spawnDroppedWeapon(player, replaced.weaponId);
      }

      const newEquipped: EquippedWeaponState = {
        slotIndex: targetSlot,
        weaponId: spec.id,
        ammoInMag: spec.magSize,
        fireMode: spec.fireModes[0],
      };
      player.state.weapons[targetSlot] = newEquipped;
      player.state.activeWeaponSlot = targetSlot;
      this.cancelReload(player);
      this.startEquipTimer(player, spec.equipDuration);
      this.worldItems.splice(itemIdx, 1);
      return;
    }

    // 2. Ammo pickup
    if (isAmmoItem(item.kind)) {
      const ammoMeta = AMMO_CATALOG[item.kind];
      if (this.addAmmo(player, item.kind, ammoMeta.pickupAmount)) {
        this.worldItems.splice(itemIdx, 1);
      }
      return;
    }

    // 3. Survival/utility item pickup
    const meta = ITEM_CATALOG[item.kind];
    if (!meta) return;

    const existing = player.state.inventory.find(
      (slot) => slot.kind === item.kind && slot.quantity < meta.maxStack
    );

    if (existing) {
      existing.quantity += 1;
    } else if (player.state.inventory.length < MAX_INVENTORY_SLOTS) {
      player.state.inventory.push({ kind: item.kind, quantity: 1 });
    } else {
      return;
    }

    this.worldItems.splice(itemIdx, 1);
  }

  private spawnDroppedWeapon(player: ConnectedPlayer, weaponId: WeaponId): void {
    const dropDist = 1.25;
    const dropX = player.state.position.x - Math.sin(player.state.yaw) * dropDist;
    const dropZ = player.state.position.z - Math.cos(player.state.yaw) * dropDist;
    const dropY = Math.max(player.state.position.y, getGroundHeightAt(dropX, dropZ));
    this.worldItems.push({
      id: `wdrop_${randomUUID().slice(0, 8)}`,
      kind: weaponId,
      position: { x: dropX, y: dropY, z: dropZ },
    });
  }

  private handleDropWeapon(player: ConnectedPlayer, slot: 0 | 1): void {
    const equipped = player.state.weapons[slot];
    if (!equipped) return;
    this.spawnDroppedWeapon(player, equipped.weaponId);
    player.state.weapons[slot] = null;
    if (player.state.activeWeaponSlot === slot) {
      this.cancelReload(player);
      const otherSlot: 0 | 1 = slot === 0 ? 1 : 0;
      if (player.state.weapons[otherSlot]) {
        player.state.activeWeaponSlot = otherSlot;
        this.startEquipTimer(player, WEAPON_CATALOG[player.state.weapons[otherSlot]!.weaponId].equipDuration);
      }
    }
  }

  private handleDrop(player: ConnectedPlayer, itemKind: InventoryItemKind): void {
    if (isWeaponItem(itemKind)) {
      const idx = player.state.weapons.findIndex((w) => w?.weaponId === itemKind);
      if (idx !== -1) this.handleDropWeapon(player, idx as 0 | 1);
      return;
    }
    const slotIdx = player.state.inventory.findIndex((s) => s.kind === itemKind);
    if (slotIdx === -1) return;

    const slot = player.state.inventory[slotIdx];
    const dropQty = isAmmoItem(itemKind) ? Math.min(slot.quantity, AMMO_CATALOG[itemKind].pickupAmount) : 1;
    slot.quantity -= dropQty;
    if (slot.quantity <= 0) {
      player.state.inventory.splice(slotIdx, 1);
    }

    const dropDist = 1.15;
    const dropX = player.state.position.x - Math.sin(player.state.yaw) * dropDist;
    const dropZ = player.state.position.z - Math.cos(player.state.yaw) * dropDist;
    const dropY = Math.max(player.state.position.y, getGroundHeightAt(dropX, dropZ));

    this.worldItems.push({
      id: `drop_${randomUUID().slice(0, 8)}`,
      kind: itemKind,
      position: { x: dropX, y: dropY, z: dropZ },
    });
  }

  private handleUseItem(player: ConnectedPlayer, itemKind: InventoryItemKind): void {
    if (player.state.health <= 0) return;
    if (isWeaponItem(itemKind) || isAmmoItem(itemKind)) return;
    const slotIdx = player.state.inventory.findIndex((s) => s.kind === itemKind);
    if (slotIdx === -1) return;

    const meta = ITEM_CATALOG[itemKind];
    if (!meta || (meta.healAmount <= 0 && meta.staminaAmount <= 0)) return;

    const slot = player.state.inventory[slotIdx];
    slot.quantity -= 1;
    if (slot.quantity <= 0) {
      player.state.inventory.splice(slotIdx, 1);
    }

    if (meta.healAmount > 0) {
      player.state.health = Math.min(player.state.maxHealth, player.state.health + meta.healAmount);
    }
    if (meta.staminaAmount > 0) {
      player.state.stamina = Math.min(100, player.state.stamina + meta.staminaAmount);
    }
  }

  private startEquipTimer(player: ConnectedPlayer, durationSec: number): void {
    player.equipDurationSec = durationSec;
    player.equipReadyAtSec = this.nowSec() + durationSec;
    player.state.equipProgress = 0;
  }

  private cancelReload(player: ConnectedPlayer): void {
    player.reloadEndsAtSec = null;
    player.reloadDurationSec = 0;
    player.state.isReloading = false;
    player.state.reloadProgress = 0;
  }

  private handleSwitchWeapon(player: ConnectedPlayer, slot: 0 | 1): void {
    if (slot !== 0 && slot !== 1) return;
    if (player.state.activeWeaponSlot === slot) return;
    const target = player.state.weapons[slot];
    if (!target) return;
    player.state.activeWeaponSlot = slot;
    this.cancelReload(player);
    this.startEquipTimer(player, WEAPON_CATALOG[target.weaponId].equipDuration);
  }

  private handleToggleFireMode(player: ConnectedPlayer): void {
    const equipped = player.state.weapons[player.state.activeWeaponSlot];
    if (!equipped) return;
    const modes = WEAPON_CATALOG[equipped.weaponId].fireModes;
    if (modes.length <= 1) return;
    const idx = modes.indexOf(equipped.fireMode);
    equipped.fireMode = modes[(idx + 1) % modes.length];
  }

  private handleStartReload(player: ConnectedPlayer): void {
    if (
      player.state.health <= 0 ||
      player.state.isReloading ||
      (player.state.flightPhase ?? 'ground') !== 'ground'
    ) {
      return;
    }
    const equipped = player.state.weapons[player.state.activeWeaponSlot];
    if (!equipped) return;
    const spec = WEAPON_CATALOG[equipped.weaponId];
    if (equipped.ammoInMag >= spec.magSize) return;
    if (this.getAmmoCount(player, spec.ammoKind) <= 0) return;

    player.reloadDurationSec = spec.reloadDuration;
    player.reloadEndsAtSec = this.nowSec() + spec.reloadDuration;
    player.state.isReloading = true;
    player.state.reloadProgress = 0;
  }

  private handleFire(
    player: ConnectedPlayer,
    rawYaw: number,
    rawPitch: number,
    ads: boolean
  ): void {
    if (
      player.state.health <= 0 ||
      player.state.isReloading ||
      (player.state.flightPhase ?? 'ground') !== 'ground'
    ) {
      return;
    }
    const now = this.nowSec();
    if (now < player.equipReadyAtSec) return;

    const equipped = player.state.weapons[player.state.activeWeaponSlot];
    if (!equipped) return;
    const spec = WEAPON_CATALOG[equipped.weaponId];

    // Enforce server-side fire rate (bots also respect balanced difficulty cadence scale)
    const botProfile = player.isBot ? BOT_DIFFICULTY_PROFILES[this.botConfig.difficulty] : null;
    const minInterval = botProfile
      ? spec.fireInterval * botProfile.fireCadenceScale
      : spec.fireInterval * 0.85;
    if (now - player.lastShotAtSec < minInterval) return;

    if (equipped.ammoInMag <= 0) {
      this.handleStartReload(player);
      return;
    }

    equipped.ammoInMag -= 1;
    player.lastShotAtSec = now;

    const yaw = Number.isFinite(rawYaw) ? rawYaw : player.state.yaw;
    const pitch = Number.isFinite(rawPitch) ? Math.max(-1.42, Math.min(1.42, rawPitch)) : player.state.pitch;
    player.state.yaw = yaw;
    player.state.pitch = pitch;

    const eyeH = player.state.crouching
      ? PLAYER_PHYSICS.eyeOffsetCrouch
      : PLAYER_PHYSICS.eyeOffsetStand;

    const origin: Vec3 = {
      x: player.state.position.x,
      y: player.state.position.y + eyeH,
      z: player.state.position.z,
    };

    // Visual muzzle approximate offset (right & slightly forward of eye)
    const sinY = Math.sin(yaw);
    const cosY = Math.cos(yaw);
    const muzzlePos: Vec3 = {
      x: origin.x + cosY * 0.24 - sinY * 0.65,
      y: origin.y - 0.14,
      z: origin.z - sinY * 0.24 - cosY * 0.65,
    };

    const moveSpeed = Math.hypot(player.state.velocity.x, player.state.velocity.z);
    const moveFactor = Math.min(1, moveSpeed / 5.4);
    const spreadDeg =
      (ads ? spec.adsSpreadDeg : spec.baseSpreadDeg) +
      moveFactor * (ads ? spec.moveSpreadBonusDeg * 0.35 : spec.moveSpreadBonusDeg);
    const spreadRad = (spreadDeg * Math.PI) / 180;

    const impacts: ShotVisualEvent['impacts'] = [];
    let hitConfirmed = false;
    let hitConfirmKind: 'body' | 'head' | 'arm' | 'leg' = 'body';
    let hitConfirmEliminated = false;
    let hitConfirmLabel: string | undefined;
    let totalDamageDealt = 0;

    // Alert nearby bots to the sound of gunfire (symmetric for human & bot shots!)
    for (const bot of this.bots.values()) {
      if (bot.player.id === player.id || bot.player.state.health <= 0) continue;
      if ((bot.player.state.flightPhase ?? 'ground') !== 'ground') continue;
      notifyBotHeardShot(
        bot.brain,
        player.id,
        origin,
        bot.player.state.position,
        now,
        this.botConfig.difficulty
      );
    }

    const damageScale = botProfile ? botProfile.damageMult : 1.0;

    for (let i = 0; i < spec.pellets; i++) {
      // Uniform cone spread inside spreadRad
      const r = Math.sqrt(Math.random()) * spreadRad;
      const theta = Math.random() * Math.PI * 2;
      const pYaw = yaw + Math.cos(theta) * r;
      const pPitch = pitch + Math.sin(theta) * r;

      const cp = Math.cos(pPitch);
      const dir: Vec3 = {
        x: -Math.sin(pYaw) * cp,
        y: Math.sin(pPitch),
        z: -Math.cos(pYaw) * cp,
      };

      const hit = this.physics.castBulletRay(player.id, origin, dir, spec.range);
      if (!hit) {
        impacts.push({
          pos: {
            x: origin.x + dir.x * Math.min(spec.range, 90),
            y: origin.y + dir.y * Math.min(spec.range, 90),
            z: origin.z + dir.z * Math.min(spec.range, 90),
          },
          normal: { x: -dir.x, y: -dir.y, z: -dir.z },
          hitKind: 'none',
          damage: 0,
        });
        continue;
      }

      let damage = 0;
      let eliminated = false;

      if (hit.kind === 'target_body' || hit.kind === 'target_head') {
        const entry = hit.entityId ? this.targets.get(hit.entityId) : undefined;
        if (entry && entry.state.alive) {
          damage = Math.max(
            1,
            Math.round((hit.kind === 'target_head' ? spec.damageHead : spec.damageBody) * damageScale)
          );
          entry.state.hp = Math.max(0, entry.state.hp - damage);
          if (entry.state.hp <= 0) {
            entry.state.alive = false;
            entry.respawnAtSec = now + 3.2;
            this.physics.setTargetColliderEnabled(entry.state.id, false);
            eliminated = true;
          }
          totalDamageDealt += damage;
          hitConfirmed = true;
          if (hit.kind === 'target_head') hitConfirmKind = 'head';
          if (eliminated) hitConfirmEliminated = true;
          hitConfirmLabel = entry.state.label;
        }
      } else if (
        hit.kind === 'player_body' ||
        hit.kind === 'player_head' ||
        hit.kind === 'player_arm' ||
        hit.kind === 'player_leg'
      ) {
        const victim = hit.entityId ? this.findEntity(hit.entityId) : undefined;
        if (victim && victim.state.health > 0) {
          // Friendly-fire check: never damage teammates sharing the same teamId
          const sameTeam =
            Boolean(player.state.teamId) &&
            Boolean(victim.state.teamId) &&
            player.state.teamId === victim.state.teamId;

          if (!sameTeam) {
            const baseDamage =
              hit.kind === 'player_head'
                ? spec.damageHead
                : hit.kind === 'player_arm'
                  ? spec.damageBody * 0.75
                  : hit.kind === 'player_leg'
                    ? spec.damageBody * 0.65
                    : spec.damageBody;
            damage = Math.max(1, Math.round(baseDamage * damageScale));
            victim.state.health = Math.max(0, victim.state.health - damage);
            eliminated = victim.state.health <= 0;
            totalDamageDealt += damage;
            hitConfirmed = true;
            if (hit.kind === 'player_head') {
              hitConfirmKind = 'head';
            } else if (hit.kind === 'player_body' && hitConfirmKind !== 'head') {
              hitConfirmKind = 'body';
            } else if (hit.kind === 'player_arm' && hitConfirmKind !== 'head' && hitConfirmKind !== 'body') {
              hitConfirmKind = 'arm';
            } else if (hit.kind === 'player_leg' && hitConfirmKind !== 'head' && hitConfirmKind !== 'body' && hitConfirmKind !== 'arm') {
              hitConfirmKind = 'leg';
            }
            if (eliminated) hitConfirmEliminated = true;
            hitConfirmLabel = victim.state.callsign;

            if (victim.isBot && !eliminated) {
              const victimBot = this.bots.get(victim.id);
              if (victimBot) {
                notifyBotDamaged(
                  victimBot.brain,
                  player.id,
                  player.state.position,
                  now,
                  this.botConfig.difficulty
                );
              }
            }

            if (eliminated) {
              this.physics.setPlayerColliderEnabled(victim.id, false);
              if (victim.isBot) {
                const victimBot = this.bots.get(victim.id);
                if (victimBot) {
                  victimBot.brain.respawnAtSec = now + 5.0;
                }
              }
              const elimEvent: EliminationEvent = {
                id: randomUUID().slice(0, 8),
                killerId: player.id,
                killerName: player.state.callsign,
                victimId: victim.id,
                victimName: victim.state.callsign,
                weaponId: spec.id,
                headshot: hit.kind === 'player_head',
                serverTime: Date.now(),
              };
              this.broadcast({ type: 'server:elimination', event: elimEvent });
            }
          }
        }
      }

      impacts.push({
        pos: hit.pos,
        normal: hit.normal,
        hitKind: hit.kind,
        damage,
      });
    }

    const shotEvent: ShotVisualEvent = {
      shooterId: player.id,
      weaponId: spec.id,
      muzzlePos,
      impacts,
      serverTime: Date.now(),
    };
    this.broadcast({ type: 'server:shot', event: shotEvent });

    if (hitConfirmed && player.socket) {
      this.send(player.socket, {
        type: 'server:hit_confirm',
        event: {
          hitKind: hitConfirmKind,
          damage: totalDamageDealt,
          eliminated: hitConfirmEliminated,
          targetLabel: hitConfirmLabel,
        },
      });
    }
  }

  private startNewFlight(routeIndex?: number, boardAllBots = false): void {
    if (routeIndex !== undefined && Number.isFinite(routeIndex)) {
      this.routeIndex = ((Math.floor(routeIndex) % FLIGHT_ROUTES.length) + FLIGHT_ROUTES.length) % FLIGHT_ROUTES.length;
    }
    this.aircraft = createInitialAircraftState(this.routeIndex);

    if (boardAllBots) {
      const cabinPos = getAircraftInteriorWorldPos(this.aircraft);
      const groundAtCabin = getGroundHeightAt(cabinPos.x, cabinPos.z);
      for (const bot of this.bots.values()) {
        if (bot.player.state.health <= 0) continue;
        bot.player.state.flightPhase = 'aircraft';
        bot.player.state.position = { ...cabinPos };
        bot.player.state.velocity = { x: 0, y: 0, z: 0 };
        bot.player.state.airVel = { x: 0, y: 0, z: 0 };
        bot.player.state.parachuteOpen = 0;
        bot.player.state.grounded = false;
        bot.player.state.altitudeAGL = Math.max(0, cabinPos.y - groundAtCabin);
        bot.player.landingEndsAtSec = null;
        this.physics.setPlayerColliderEnabled(bot.player.id, false);
        const loc = MAP_LOCATIONS[bot.rosterIndex % MAP_LOCATIONS.length];
        bot.targetDropPos = { x: loc.x, z: loc.z };
        bot.dropProgress = Math.min(0.78, Math.max(0.14, 0.16 + ((bot.rosterIndex * 0.13) % 0.56)));
      }
    }
  }

  private boardPlayerOnAircraft(player: ConnectedPlayer): void {
    const cabinPos = getAircraftInteriorWorldPos(this.aircraft);
    const groundAtCabin = getGroundHeightAt(cabinPos.x, cabinPos.z);
    player.state.flightPhase = 'aircraft';
    player.state.position = { ...cabinPos };
    player.state.velocity = { x: 0, y: 0, z: 0 };
    player.state.airVel = { x: 0, y: 0, z: 0 };
    player.state.parachuteOpen = 0;
    player.state.grounded = false;
    player.state.crouching = false;
    player.state.sprinting = false;
    player.state.aiming = false;
    player.state.altitudeAGL = Math.max(0, cabinPos.y - groundAtCabin);
    player.state.yaw = this.aircraft.yaw + Math.PI;
    player.state.pitch = -0.22;
    player.landingEndsAtSec = null;
    this.cancelReload(player);
    player.inputQueue = [];
    this.physics.setPlayerColliderEnabled(player.id, false);
  }

  private handleStartDrop(player: ConnectedPlayer, routeIndex?: number): void {
    if (player.state.health <= 0) {
      player.state.health = player.state.maxHealth;
      player.state.stamina = 100;
      this.initMatchLoadout(player, false);
    }
    const nextIdx =
      routeIndex !== undefined && Number.isFinite(routeIndex)
        ? Math.floor(routeIndex)
        : (this.routeIndex + 1) % FLIGHT_ROUTES.length;
    this.startNewFlight(nextIdx, false);
    this.boardPlayerOnAircraft(player);
  }

  private handleJumpAircraft(player: ConnectedPlayer): void {
    if (player.state.health <= 0) return;
    if (player.state.flightPhase !== 'aircraft') return;
    if (!this.aircraft.active || this.aircraft.progress < FLIGHT_CONFIG.canJumpStartProgress) return;

    const exitPos = getAircraftExitWorldPos(this.aircraft);
    const fwdX = -Math.sin(this.aircraft.yaw);
    const fwdZ = -Math.cos(this.aircraft.yaw);
    const surfaceY = getAirborneLandingSurfaceY(exitPos.x, exitPos.z, exitPos.y);

    player.state.flightPhase = 'freefall';
    player.state.position = { ...exitPos };
    player.state.velocity = { x: fwdX * 8, y: -6, z: fwdZ * 8 };
    player.state.airVel = { x: fwdX * 8, y: -6, z: fwdZ * 8 };
    player.state.parachuteOpen = 0;
    player.state.grounded = false;
    player.state.altitudeAGL = Math.max(0, exitPos.y - surfaceY);
    player.state.yaw = this.aircraft.yaw;
    player.inputQueue = [];
    this.physics.setPlayerColliderEnabled(player.id, false);
  }

  private handleDeployParachute(player: ConnectedPlayer): void {
    if (player.state.health <= 0) return;
    if (player.state.flightPhase !== 'freefall') return;
    const surfaceY = getAirborneLandingSurfaceY(
      player.state.position.x,
      player.state.position.z,
      player.state.position.y
    );
    const agl = Math.max(0, player.state.position.y - surfaceY);
    if (agl < FLIGHT_CONFIG.manualDeployMinAGL) return;

    player.state.flightPhase = 'parachute';
    player.state.parachuteOpen = 0.05;
    player.state.altitudeAGL = agl;
  }

  private handleRespawn(player: ConnectedPlayer): void {
    const spawn = SPAWN_POINTS[player.spawnIndex % SPAWN_POINTS.length];
    const spawnY = getGroundHeightAt(spawn.x, spawn.z) + 0.05;
    player.state.position = { x: spawn.x, y: spawnY, z: spawn.z };
    player.state.velocity = { x: 0, y: 0, z: 0 };
    player.state.airVel = { x: 0, y: 0, z: 0 };
    player.state.flightPhase = 'ground';
    player.state.parachuteOpen = 0;
    player.state.altitudeAGL = 0;
    player.landingEndsAtSec = null;
    player.state.health = player.state.maxHealth;
    player.state.stamina = 100;
    player.state.crouching = false;
    this.initMatchLoadout(player, false);
    player.inputQueue = [];
    this.physics.addPlayer(player.id, player.state.position);
  }

  private leavePlayer(playerId: string): void {
    if (!this.players.has(playerId)) return;
    this.players.delete(playerId);
    this.physics.removePlayer(playerId);
    this.broadcast({
      type: 'server:player_left',
      playerId,
    });
  }

  private getTargetStates(): RangeTargetState[] {
    return Array.from(this.targets.values()).map((t) => t.state);
  }

  private updateReloadAndEquip(player: ConnectedPlayer, now: number): void {
    const dead = player.state.health <= 0;
    if (player.reloadEndsAtSec !== null) {
      if (dead) {
        this.cancelReload(player);
      } else if (now >= player.reloadEndsAtSec) {
        const equipped = player.state.weapons[player.state.activeWeaponSlot];
        if (equipped) {
          const spec = WEAPON_CATALOG[equipped.weaponId];
          const needed = Math.max(0, spec.magSize - equipped.ammoInMag);
          const loaded = this.consumeAmmo(player, spec.ammoKind, needed);
          equipped.ammoInMag += loaded;
        }
        this.cancelReload(player);
      } else if (player.reloadDurationSec > 0) {
        const elapsed = player.reloadDurationSec - (player.reloadEndsAtSec - now);
        player.state.reloadProgress = Math.max(0, Math.min(1, elapsed / player.reloadDurationSec));
      }
    }

    if (now >= player.equipReadyAtSec) {
      player.state.equipProgress = 1;
    } else if (player.equipDurationSec > 0) {
      const elapsed = player.equipDurationSec - (player.equipReadyAtSec - now);
      player.state.equipProgress = Math.max(0, Math.min(1, elapsed / player.equipDurationSec));
    }
  }

  private replenishLootIfLow(now: number): void {
    if (now < this.nextLootRespawnSec) return;
    this.nextLootRespawnSec = now + 12;
    if (this.worldItems.length >= 28) return;

    const supplyPool: InventoryItemKind[] = [
      'bandage',
      'first_aid',
      'ammo_556',
      'ammo_9mm',
      'ammo_12g',
      'ammo_762',
      'kestrel_55',
      'viper_9',
      'breaker_12',
    ];
    for (let i = 0; i < 4; i++) {
      const wp = BOT_PATROL_WAYPOINTS[Math.floor(Math.random() * BOT_PATROL_WAYPOINTS.length)];
      const jitterX = wp.x + (Math.random() - 0.5) * 4;
      const jitterZ = wp.z + (Math.random() - 0.5) * 4;
      if (!isPointClearOfObstacles(jitterX, jitterZ, 0.9)) continue;
      const kind = supplyPool[Math.floor(Math.random() * supplyPool.length)];
      this.worldItems.push({
        id: `loot_${randomUUID().slice(0, 8)}`,
        kind,
        position: { x: jitterX, y: getGroundHeightAt(jitterX, jitterZ), z: jitterZ },
      });
    }
  }

  private tick(tickDt: number): void {
    if (this.players.size === 0) return;
    const now = this.nowSec();

    // Advance Suncrest C-48 transport aircraft along active flight route
    if (this.aircraft.active) {
      this.aircraft = sampleAircraftState(
        this.aircraft.route,
        this.aircraft.elapsedSec + tickDt,
        true
      );
      if (this.aircraft.progress >= FLIGHT_CONFIG.autoEjectProgress) {
        for (const player of this.players.values()) {
          if (player.state.flightPhase === 'aircraft') {
            this.handleJumpAircraft(player);
          }
        }
        for (const bot of this.bots.values()) {
          if (bot.player.state.flightPhase === 'aircraft') {
            this.handleJumpAircraft(bot.player);
          }
        }
      }
      if (this.aircraft.progress >= 1) {
        this.aircraft = { ...this.aircraft, active: false };
      }
    }

    this.replenishLootIfLow(now);

    // Respawn knocked-down shooting range targets after cooldown
    for (const target of this.targets.values()) {
      if (!target.state.alive && target.respawnAtSec !== null && now >= target.respawnAtSec) {
        target.state.alive = true;
        target.state.hp = target.state.maxHp;
        target.respawnAtSec = null;
        this.physics.setTargetColliderEnabled(target.state.id, true);
      }
    }

    // Step human players
    for (const player of this.players.values()) {
      const dead = player.state.health <= 0;
      const phase = player.state.flightPhase ?? 'ground';
      this.updateReloadAndEquip(player, now);

      if (phase === 'aircraft') {
        const cabinPos = getAircraftInteriorWorldPos(this.aircraft);
        player.state.position = cabinPos;
        player.state.velocity = { x: 0, y: 0, z: 0 };
        player.state.grounded = false;
        player.state.sprinting = false;
        player.state.aiming = false;
        player.state.altitudeAGL = Math.max(
          0,
          cabinPos.y - getGroundHeightAt(cabinPos.x, cabinPos.z)
        );
        while (player.inputQueue.length > 0) {
          const input = player.inputQueue.shift()!;
          player.state.yaw = input.yaw;
          player.state.pitch = input.pitch;
          player.state.perspective = input.perspective;
          player.state.lastProcessedSeq = input.seq;
          player.lastInput = input;
        }
        continue;
      }

      if (phase === 'freefall' || phase === 'parachute') {
        const stepAir = (input: PlayerInputPacket) => {
          const curPhase = player.state.flightPhase;
          if (curPhase !== 'freefall' && curPhase !== 'parachute') return;
          const res = stepAirbornePhysics(
            curPhase,
            player.state.position,
            player.state.airVel ?? player.state.velocity,
            player.state.parachuteOpen ?? 0,
            input,
            input.dt
          );
          player.state.flightPhase = res.phase;
          player.state.position = res.position;
          player.state.velocity = res.velocity;
          player.state.airVel = res.velocity;
          player.state.parachuteOpen = res.parachuteOpen;
          player.state.altitudeAGL = res.altitudeAGL;
          player.state.grounded = res.landed;
          player.state.yaw = input.yaw;
          player.state.pitch = input.pitch;
          player.state.aiming = false;
          player.state.perspective = input.perspective;
          player.state.lastProcessedSeq = input.seq;
          player.lastInput = input;

          if (res.landed) {
            player.landingEndsAtSec = now + FLIGHT_CONFIG.landingAnimDurationSec;
            this.physics.addPlayer(player.id, {
              x: res.position.x,
              y: res.position.y + 0.05,
              z: res.position.z,
            });
          }
        };

        if (player.inputQueue.length > 0) {
          while (player.inputQueue.length > 0) {
            const input = player.inputQueue.shift()!;
            stepAir(input);
          }
        } else {
          stepAir({ ...player.lastInput, moveX: 0, moveZ: 0, dt: tickDt });
        }
        continue;
      }

      if (phase === 'landing') {
        while (player.inputQueue.length > 0) {
          const input = player.inputQueue.shift()!;
          player.state.yaw = input.yaw;
          player.state.pitch = input.pitch;
          player.state.perspective = input.perspective;
          player.state.lastProcessedSeq = input.seq;
          player.lastInput = input;
        }
        player.state.velocity = { x: 0, y: 0, z: 0 };
        player.state.grounded = true;
        player.state.altitudeAGL = 0;
        if (player.landingEndsAtSec === null || now >= player.landingEndsAtSec) {
          player.state.flightPhase = 'ground';
          player.landingEndsAtSec = null;
        }
        continue;
      }

      if (player.inputQueue.length > 0) {
        while (player.inputQueue.length > 0) {
          const input = player.inputQueue.shift()!;
          const effectiveInput = dead
            ? { ...input, moveX: 0, moveZ: 0, sprint: false, jump: false, ads: false }
            : { ...input, sprint: input.sprint && !input.ads && player.state.stamina > 2 };

          const result = this.physics.stepPlayer(player.id, effectiveInput, input.dt);
          if (result) {
            player.state.position = result.position;
            player.state.velocity = result.velocity;
            player.state.grounded = result.grounded;
            player.state.crouching = result.crouching;
            player.state.sprinting = result.sprinting;

            if (result.sprinting && !dead) {
              player.state.stamina = Math.max(0, player.state.stamina - 16 * input.dt);
            } else {
              player.state.stamina = Math.min(100, player.state.stamina + 11 * input.dt);
            }

            if (result.landImpactSpeed > 11.5 && !dead) {
              const dmg = Math.round((result.landImpactSpeed - 11.5) * 8);
              player.state.health = Math.max(0, player.state.health - dmg);
            }
          }
          player.state.yaw = input.yaw;
          player.state.pitch = input.pitch;
          player.state.aiming = effectiveInput.ads;
          player.state.perspective = input.perspective;
          player.state.lastProcessedSeq = input.seq;
          player.lastInput = input;

          // Advance Rapier kinematic body position before processing the next queued input
          // so multiple 60Hz+ packets drained in one 30Hz server tick never overwrite each other.
          if (player.inputQueue.length > 0) {
            this.physics.stepWorld();
          }
        }
      } else {
        const idleInput: PlayerInputPacket = {
          ...player.lastInput,
          moveX: 0,
          moveZ: 0,
          jump: false,
          sprint: false,
          walk: false,
          dt: tickDt,
        };
        const result = this.physics.stepPlayer(player.id, idleInput, tickDt);
        if (result) {
          player.state.position = result.position;
          player.state.velocity = result.velocity;
          player.state.grounded = result.grounded;
          player.state.crouching = result.crouching;
          player.state.sprinting = false;
        }
        player.state.stamina = Math.min(100, player.state.stamina + 11 * tickDt);
      }

      if (!dead) {
        const distHaz = Math.hypot(
          player.state.position.x - TEST_HAZARD_PAD.x,
          player.state.position.z - TEST_HAZARD_PAD.z
        );
        if (distHaz <= TEST_HAZARD_PAD.radius) {
          player.state.health = Math.max(0, player.state.health - TEST_HAZARD_PAD.dps * tickDt);
          if (player.state.health <= 0) {
            this.physics.setPlayerColliderEnabled(player.id, false);
          }
        }
      }
    }

    // Step AI bots through aircraft/parachute drops and exact same Rapier physics controller
    for (const bot of this.bots.values()) {
      const dead = bot.player.state.health <= 0;
      if (dead) {
        if (bot.brain.respawnAtSec !== null && now >= bot.brain.respawnAtSec) {
          this.respawnBot(bot);
        }
        continue;
      }

      const bPhase = bot.player.state.flightPhase ?? 'ground';
      if (bPhase === 'aircraft') {
        const cabinPos = getAircraftInteriorWorldPos(this.aircraft);
        bot.player.state.position = cabinPos;
        bot.player.state.velocity = { x: 0, y: 0, z: 0 };
        bot.player.state.altitudeAGL = Math.max(
          0,
          cabinPos.y - getGroundHeightAt(cabinPos.x, cabinPos.z)
        );
        if (this.aircraft.progress >= bot.dropProgress) {
          this.handleJumpAircraft(bot.player);
        }
        continue;
      }

      if (bPhase === 'freefall' || bPhase === 'parachute') {
        const dx = bot.targetDropPos.x - bot.player.state.position.x;
        const dz = bot.targetDropPos.z - bot.player.state.position.z;
        const dist = Math.hypot(dx, dz);
        const targetYaw = dist > 4 ? Math.atan2(-dx, -dz) : bot.player.state.yaw;
        const steerZ = dist > 8 ? 1 : dist > 3 ? 0.35 : -0.5;
        const res = stepAirbornePhysics(
          bPhase,
          bot.player.state.position,
          bot.player.state.airVel ?? bot.player.state.velocity,
          bot.player.state.parachuteOpen ?? 0,
          { moveX: 0, moveZ: steerZ, yaw: targetYaw },
          tickDt
        );
        bot.player.state.flightPhase = res.phase;
        bot.player.state.position = res.position;
        bot.player.state.velocity = res.velocity;
        bot.player.state.airVel = res.velocity;
        bot.player.state.parachuteOpen = res.parachuteOpen;
        bot.player.state.altitudeAGL = res.altitudeAGL;
        bot.player.state.yaw = targetYaw;
        bot.player.state.grounded = res.landed;

        if (res.landed) {
          const groundY = getGroundHeightAt(res.position.x, res.position.z);
          let landPos = { x: res.position.x, y: res.position.y + 0.05, z: res.position.z };
          if (res.position.y <= groundY + 0.6) {
            const safe = resolveClearSpawnPoint(res.position.x, res.position.z, 1.0);
            landPos = { x: safe.x, y: getGroundHeightAt(safe.x, safe.z) + 0.05, z: safe.z };
          }
          bot.player.state.position = landPos;
          bot.player.landingEndsAtSec = now + FLIGHT_CONFIG.landingAnimDurationSec;
          this.physics.addPlayer(bot.player.id, landPos);
          bot.brain = createBotRuntimeState(
            bot.player.id,
            landPos,
            targetYaw,
            now,
            (bot.rosterIndex % 5) * 0.04
          );
        }
        continue;
      }

      if (bPhase === 'landing') {
        bot.player.state.velocity = { x: 0, y: 0, z: 0 };
        bot.player.state.grounded = true;
        bot.player.state.altitudeAGL = 0;
        if (bot.player.landingEndsAtSec === null || now >= bot.player.landingEndsAtSec) {
          bot.player.state.flightPhase = 'ground';
          bot.player.landingEndsAtSec = null;
        }
        continue;
      }

      this.updateReloadAndEquip(bot.player, now);
      const botInput = updateBotBrain(
        bot.brain,
        bot.player.state,
        this.botConfig.difficulty,
        this.physics,
        this.botCallbacks,
        now,
        tickDt
      );
      bot.player.state.botBehavior = bot.brain.behavior;

      const effectiveInput = {
        ...botInput,
        sprint: botInput.sprint && !botInput.ads && bot.player.state.stamina > 2,
      };
      const result = this.physics.stepPlayer(bot.player.id, effectiveInput, tickDt);
      if (result) {
        bot.player.state.position = result.position;
        bot.player.state.velocity = result.velocity;
        bot.player.state.grounded = result.grounded;
        bot.player.state.crouching = result.crouching;
        bot.player.state.sprinting = result.sprinting;
        if (result.sprinting) {
          bot.player.state.stamina = Math.max(0, bot.player.state.stamina - 14 * tickDt);
        } else {
          bot.player.state.stamina = Math.min(100, bot.player.state.stamina + 12 * tickDt);
        }
        // Automatically open nearby closed doors so bots enter accessible buildings smoothly
        for (const door of WORLD_DOORS) {
          if (this.openDoorIds.has(door.id)) continue;
          const distDoor = Math.hypot(result.position.x - door.centerX, result.position.z - door.centerZ);
          if (distDoor < 3.0 && Math.abs(result.position.y - door.hingeY) < 2.2) {
            this.openDoorIds.add(door.id);
            this.physics.setDoorOpen(door.id, true);
          }
        }
      }
      bot.player.state.yaw = botInput.yaw;
      bot.player.state.pitch = botInput.pitch;
      bot.player.state.aiming = effectiveInput.ads;
      bot.player.lastInput = botInput;
    }

    this.physics.stepWorld();

    this.broadcast({
      type: 'server:snapshot',
      serverTime: Date.now(),
      players: this.getAllStates(),
      worldItems: this.worldItems,
      targets: this.getTargetStates(),
      botConfig: this.botConfig,
      openDoorIds: Array.from(this.openDoorIds),
      aircraft: this.aircraft,
    });
  }

  private handleToggleDoor(player: ConnectedPlayer, doorId: string): void {
    if (player.state.health <= 0 || (player.state.flightPhase ?? 'ground') !== 'ground') return;
    const door = WORLD_DOORS.find((d) => d.id === doorId);
    if (!door) return;
    const dist = Math.hypot(
      player.state.position.x - door.centerX,
      player.state.position.z - door.centerZ
    );
    if (dist > 4.2 || Math.abs(player.state.position.y - door.hingeY) > 2.6) return;
    if (this.openDoorIds.has(door.id)) {
      this.openDoorIds.delete(door.id);
      this.physics.setDoorOpen(door.id, false);
    } else {
      this.openDoorIds.add(door.id);
      this.physics.setDoorOpen(door.id, true);
    }
  }

  private send(socket: WebSocket | null, msg: ServerToClientMessage): void {
    if (socket && socket.readyState === WebSocket.OPEN) {
      socket.send(JSON.stringify(msg));
    }
  }

  private broadcast(msg: ServerToClientMessage): void {
    const payload = JSON.stringify(msg);
    for (const player of this.players.values()) {
      if (player.socket && player.socket.readyState === WebSocket.OPEN) {
        player.socket.send(payload);
      }
    }
  }

  private broadcastExcept(excludeId: string, msg: ServerToClientMessage): void {
    const payload = JSON.stringify(msg);
    for (const player of this.players.values()) {
      if (player.id !== excludeId && player.socket && player.socket.readyState === WebSocket.OPEN) {
        player.socket.send(payload);
      }
    }
  }
}
