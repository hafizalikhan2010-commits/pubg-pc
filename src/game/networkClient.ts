import type {
  AircraftState,
  BotConfig,
  ClientToServerMessage,
  EliminationEvent,
  HitConfirmEvent,
  InventoryItemKind,
  NetPlayerState,
  PerspectiveMode,
  PlatformType,
  PlayerInputPacket,
  RangeTargetState,
  ServerToClientMessage,
  ShotVisualEvent,
  Vec3,
  WorldItem,
} from '../../shared/types.ts';

export type ConnectionStatus = 'disconnected' | 'connecting' | 'connected' | 'reconnecting';

export interface NetworkCallbacks {
  onStatusChange: (status: ConnectionStatus) => void;
  onWelcome: (
    playerId: string,
    players: NetPlayerState[],
    worldItems: WorldItem[],
    targets: RangeTargetState[],
    botConfig: BotConfig,
    openDoorIds: string[],
    aircraft?: AircraftState
  ) => void;
  onSnapshot: (
    players: NetPlayerState[],
    worldItems: WorldItem[],
    targets: RangeTargetState[],
    serverTime: number,
    botConfig: BotConfig,
    openDoorIds: string[],
    aircraft?: AircraftState
  ) => void;
  onPlayerJoined: (player: NetPlayerState) => void;
  onPlayerLeft: (playerId: string) => void;
  onShot: (event: ShotVisualEvent) => void;
  onHitConfirm: (event: HitConfirmEvent) => void;
  onElimination: (event: EliminationEvent) => void;
  onLatencyUpdate: (pingMs: number) => void;
}

export class NetworkClient {
  private ws: WebSocket | null = null;
  private status: ConnectionStatus = 'disconnected';
  private callbacks: NetworkCallbacks;
  private joinParams: {
    callsign: string;
    platform: PlatformType;
    perspective: PerspectiveMode;
    botConfig?: BotConfig;
  } | null = null;
  private pingTimer: number | null = null;
  private reconnectTimer: number | null = null;
  private intentionallyClosed = false;

  constructor(callbacks: NetworkCallbacks) {
    this.callbacks = callbacks;
  }

  public connect(
    callsign: string,
    platform: PlatformType,
    perspective: PerspectiveMode,
    botConfig?: BotConfig
  ): void {
    this.intentionallyClosed = false;
    this.joinParams = { callsign, platform, perspective, botConfig };
    this.openSocket(false);
  }

  private openSocket(isReconnect: boolean): void {
    if (this.ws) {
      this.ws.onopen = null;
      this.ws.onmessage = null;
      this.ws.onclose = null;
      this.ws.onerror = null;
      this.ws.close();
      this.ws = null;
    }

    this.setStatus(isReconnect ? 'reconnecting' : 'connecting');

    const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
    const wsUrl = `${protocol}//${window.location.host}/ws`;
    const socket = new WebSocket(wsUrl);
    this.ws = socket;

    socket.onopen = () => {
      this.setStatus('connected');
      if (this.joinParams) {
        this.send({
          type: 'client:join',
          callsign: this.joinParams.callsign,
          platform: this.joinParams.platform,
          perspective: this.joinParams.perspective,
          botConfig: this.joinParams.botConfig,
        });
      }
      this.startPingLoop();
    };

    socket.onmessage = (event) => {
      let msg: ServerToClientMessage;
      try {
        msg = JSON.parse(String(event.data)) as ServerToClientMessage;
      } catch {
        return;
      }

      switch (msg.type) {
        case 'server:welcome':
          this.callbacks.onWelcome(
            msg.playerId,
            msg.players,
            msg.worldItems,
            msg.targets,
            msg.botConfig,
            msg.openDoorIds ?? [],
            msg.aircraft
          );
          break;
        case 'server:snapshot':
          this.callbacks.onSnapshot(
            msg.players,
            msg.worldItems,
            msg.targets,
            msg.serverTime,
            msg.botConfig,
            msg.openDoorIds ?? [],
            msg.aircraft
          );
          break;
        case 'server:player_joined':
          this.callbacks.onPlayerJoined(msg.player);
          break;
        case 'server:player_left':
          this.callbacks.onPlayerLeft(msg.playerId);
          break;
        case 'server:shot':
          this.callbacks.onShot(msg.event);
          break;
        case 'server:hit_confirm':
          this.callbacks.onHitConfirm(msg.event);
          break;
        case 'server:elimination':
          this.callbacks.onElimination(msg.event);
          break;
        case 'server:pong':
          this.callbacks.onLatencyUpdate(Math.max(1, Math.round(Date.now() - msg.clientTime)));
          break;
      }
    };

    socket.onclose = () => {
      this.stopPingLoop();
      if (this.intentionallyClosed) {
        this.setStatus('disconnected');
        return;
      }
      this.setStatus('reconnecting');
      this.reconnectTimer = window.setTimeout(() => {
        if (!this.intentionallyClosed) {
          this.openSocket(true);
        }
      }, 1500);
    };

    socket.onerror = () => {
      // onclose handles reconnect
    };
  }

  public sendConfigureBots(config: BotConfig): void {
    if (this.joinParams) {
      this.joinParams.botConfig = config;
    }
    this.send({ type: 'client:configure_bots', config });
  }

  public sendInput(input: PlayerInputPacket): void {
    this.send({ type: 'client:input', input });
  }

  public sendToggleDoor(doorId: string): void {
    this.send({ type: 'client:toggle_door', doorId });
  }

  public sendPickup(itemId: string): void {
    this.send({ type: 'client:pickup', itemId });
  }

  public sendDrop(itemKind: InventoryItemKind): void {
    this.send({ type: 'client:drop', itemKind });
  }

  public sendUseItem(itemKind: InventoryItemKind): void {
    this.send({ type: 'client:use_item', itemKind });
  }

  public sendSwitchWeapon(slot: 0 | 1): void {
    this.send({ type: 'client:switch_weapon', slot });
  }

  public sendDropWeapon(slot: 0 | 1): void {
    this.send({ type: 'client:drop_weapon', slot });
  }

  public sendReload(): void {
    this.send({ type: 'client:reload' });
  }

  public sendToggleFireMode(): void {
    this.send({ type: 'client:toggle_fire_mode' });
  }

  public sendFire(origin: Vec3, yaw: number, pitch: number, ads: boolean): void {
    this.send({ type: 'client:fire', origin, yaw, pitch, ads });
  }

  public sendRespawn(): void {
    this.send({ type: 'client:respawn' });
  }

  public sendJumpAircraft(): void {
    this.send({ type: 'client:jump_aircraft' });
  }

  public sendDeployParachute(): void {
    this.send({ type: 'client:deploy_parachute' });
  }

  public sendStartDrop(routeIndex?: number): void {
    this.send({ type: 'client:start_drop', routeIndex });
  }

  public disconnect(): void {
    this.intentionallyClosed = true;
    this.stopPingLoop();
    if (this.reconnectTimer !== null) {
      clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }
    if (this.ws) {
      this.ws.close();
      this.ws = null;
    }
    this.setStatus('disconnected');
  }

  public getStatus(): ConnectionStatus {
    return this.status;
  }

  private setStatus(next: ConnectionStatus): void {
    if (this.status !== next) {
      this.status = next;
      this.callbacks.onStatusChange(next);
    }
  }

  private startPingLoop(): void {
    this.stopPingLoop();
    const sendPing = () => {
      this.send({ type: 'client:ping', clientTime: Date.now() });
    };
    sendPing();
    this.pingTimer = window.setInterval(sendPing, 2000);
  }

  private stopPingLoop(): void {
    if (this.pingTimer !== null) {
      clearInterval(this.pingTimer);
      this.pingTimer = null;
    }
  }

  private send(msg: ClientToServerMessage): void {
    if (this.ws && this.ws.readyState === WebSocket.OPEN) {
      this.ws.send(JSON.stringify(msg));
    }
  }
}
