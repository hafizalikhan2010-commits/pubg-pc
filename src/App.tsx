import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { DEFAULT_BOT_CONFIG } from '../shared/bots.ts';
import type {
  BotConfig,
  ControlScheme,
  GraphicsQuality,
  InventoryItemKind,
  MapWaypoint,
  PerspectiveMode,
  PlatformType,
  TimeOfDayMode,
  WeatherMode,
} from '../shared/types.ts';
import { GameHUD } from './components/GameHUD.tsx';
import { InventoryDrawer } from './components/InventoryDrawer.tsx';
import { LandscapeGuard } from './components/LandscapeGuard.tsx';
import { SettingsPauseModal } from './components/SettingsPauseModal.tsx';
import { FullScreenMapModal } from './components/TacticalMap.tsx';
import { TitleScreen } from './components/TitleScreen.tsx';
import { GameEngine, type HudTelemetry } from './game/GameEngine.ts';

function detectMobilePlatform(): PlatformType {
  if (typeof window === 'undefined') return 'pc';
  const coarse = window.matchMedia?.('(pointer: coarse)').matches;
  const hasTouch = navigator.maxTouchPoints > 0;
  const uaMobile = /Android|iPhone|iPad|iPod/i.test(navigator.userAgent);
  return coarse || (hasTouch && uaMobile) ? 'android' : 'pc';
}

const INITIAL_TELEMETRY: HudTelemetry = {
  connectionStatus: 'disconnected',
  playersOnline: 0,
  botsAlive: 0,
  botsTotal: 0,
  botConfig: DEFAULT_BOT_CONFIG,
  killFeed: [],
  pingMs: 0,
  fps: 60,
  headingDeg: 0,
  perspective: 'tpp',
  crouching: false,
  sprinting: false,
  walking: false,
  aiming: false,
  scoped: false,
  grounded: true,
  pointerLocked: false,
  health: 100,
  maxHealth: 100,
  stamina: 100,
  inventory: [],
  weapons: [null, null],
  activeWeaponSlot: 0,
  isReloading: false,
  reloadProgress: 0,
  equipProgress: 0,
  crosshairSpread: 12,
  hitFeedback: null,
  nearbyItem: null,
  nearbyDoor: null,
  locationName: 'Suncrest Crossroad',
  timeOfDay: 'day',
  weather: 'clear',
  autoCycle: false,
  mapEntities: [],
  damageFlash: false,
  coords: { x: 0, y: 1, z: 5 },
  flightPhase: 'ground',
  altitudeAGL: 0,
  airSpeedMs: 0,
  aircraft: null,
  canJumpAircraft: false,
  canDeployParachute: false,
  jumpersOnPlane: 0,
};

export default function App() {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const engineRef = useRef<GameEngine | null>(null);

  const detectedPlatform = useMemo(() => detectMobilePlatform(), []);

  const [screen, setScreen] = useState<'title' | 'playing'>('title');
  const [joining, setJoining] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [inventoryOpen, setInventoryOpen] = useState(false);
  const [mapOpen, setMapOpen] = useState(false);
  const [waypoint, setWaypoint] = useState<MapWaypoint | null>(null);
  const [contextLost, setContextLost] = useState(false);

  const [callsign, setCallsign] = useState('Survivor');
  const [graphicsQuality, setGraphicsQuality] = useState<GraphicsQuality>(
    detectedPlatform === 'android' ? 'high' : 'ultra'
  );
  const [perspective, setPerspective] = useState<PerspectiveMode>('tpp');
  const [controlScheme, setControlScheme] = useState<ControlScheme>('auto');
  const [sensitivity, setSensitivity] = useState(1.0);
  const [volume, setVolume] = useState(0.8);
  const [botConfig, setBotConfig] = useState<BotConfig>({ ...DEFAULT_BOT_CONFIG });
  const [timeOfDay, setTimeOfDay] = useState<TimeOfDayMode>('day');
  const [weather, setWeather] = useState<WeatherMode>('clear');
  const [autoCycle, setAutoCycle] = useState(false);
  const [muted, setMuted] = useState(false);
  const [telemetry, setTelemetry] = useState<HudTelemetry>(INITIAL_TELEMETRY);

  const useTouchOverlay =
    controlScheme === 'touch' ||
    (controlScheme === 'auto' && detectedPlatform === 'android');

  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    const engine = new GameEngine(
      container,
      graphicsQuality,
      (nextTelemetry) => {
        setTelemetry(nextTelemetry);
      },
      (lost) => setContextLost(lost)
    );
    engine.setVolume(volume);
    engineRef.current = engine;

    engine.input.onPauseRequested = () => {
      setMapOpen((isMapOpen) => {
        if (isMapOpen) {
          engine.setPaused(false);
          return false;
        }
        setInventoryOpen((invOpen) => {
          if (invOpen) {
            engine.setPaused(false);
            return false;
          }
          setSettingsOpen((prev) => {
            const next = !prev;
            engine.setPaused(next);
            return next;
          });
          return false;
        });
        return false;
      });
    };

    engine.input.onToggleInventory = () => {
      setSettingsOpen(false);
      setMapOpen(false);
      setInventoryOpen((prev) => {
        const next = !prev;
        if (next) {
          engine.input.exitPointerLock();
        }
        engine.audio.playUiClick();
        return next;
      });
    };

    engine.input.onToggleMap = () => {
      setSettingsOpen(false);
      setInventoryOpen(false);
      setMapOpen((prev) => {
        const next = !prev;
        if (next) {
          engine.input.exitPointerLock();
          engine.setPaused(true);
        } else {
          engine.setPaused(false);
        }
        engine.audio.playUiClick();
        return next;
      });
    };

    return () => {
      engineRef.current = null;
      engine.dispose();
    };
    // Initialize WebGL canvas once per mount
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const handleGraphicsChange = useCallback((q: GraphicsQuality) => {
    setGraphicsQuality(q);
    engineRef.current?.audio.playUiClick();
    engineRef.current?.setGraphicsQuality(q);
  }, []);

  const handlePerspectiveChange = useCallback((p: PerspectiveMode) => {
    setPerspective(p);
    engineRef.current?.input.setPerspective(p);
  }, []);

  const handleSensitivityChange = useCallback((val: number) => {
    setSensitivity(val);
    engineRef.current?.input.setSensitivity(val);
  }, []);

  const handleVolumeChange = useCallback((val: number) => {
    setVolume(val);
    engineRef.current?.setVolume(val);
  }, []);

  const handleBotConfigChange = useCallback((next: BotConfig) => {
    setBotConfig(next);
    engineRef.current?.audio.playUiClick();
    engineRef.current?.configureBots(next);
  }, []);

  const handleToggleMute = useCallback(() => {
    setMuted((prev) => {
      const next = !prev;
      engineRef.current?.audio.setMuted(next);
      return next;
    });
  }, []);

  const handleEnterWorld = useCallback(async () => {
    const engine = engineRef.current;
    if (!engine || joining) return;
    setJoining(true);
    engine.audio.playUiClick();
    await engine.joinMatch(callsign, detectedPlatform, perspective, botConfig);
    setJoining(false);
    setSettingsOpen(false);
    setInventoryOpen(false);
    setMapOpen(false);
    setWaypoint(null);
    setScreen('playing');
  }, [botConfig, callsign, detectedPlatform, joining, perspective]);

  const handleLeaveWorld = useCallback(() => {
    engineRef.current?.audio.playUiClick();
    engineRef.current?.leaveMatch();
    setSettingsOpen(false);
    setInventoryOpen(false);
    setMapOpen(false);
    setWaypoint(null);
    setScreen('title');
  }, []);

  const handleOpenSettings = useCallback(() => {
    engineRef.current?.audio.playUiClick();
    engineRef.current?.setPaused(true);
    setInventoryOpen(false);
    setSettingsOpen(true);
  }, []);

  const handleResume = useCallback(() => {
    engineRef.current?.audio.playUiClick();
    engineRef.current?.setPaused(false);
    setSettingsOpen(false);
  }, []);

  const handleToggleInventory = useCallback(() => {
    setSettingsOpen(false);
    setInventoryOpen((prev) => {
      const next = !prev;
      if (next) {
        engineRef.current?.input.exitPointerLock();
      }
      engineRef.current?.audio.playUiClick();
      return next;
    });
  }, []);

  const handleOpenMap = useCallback(() => {
    setSettingsOpen(false);
    setInventoryOpen(false);
    engineRef.current?.input.exitPointerLock();
    engineRef.current?.setPaused(true);
    engineRef.current?.audio.playUiClick();
    setMapOpen(true);
  }, []);

  const handleCloseMap = useCallback(() => {
    engineRef.current?.audio.playUiClick();
    engineRef.current?.setPaused(false);
    setMapOpen(false);
  }, []);

  const handleTimeOfDayChange = useCallback((mode: TimeOfDayMode) => {
    setTimeOfDay(mode);
    setAutoCycle(false);
    engineRef.current?.audio.playUiClick();
    engineRef.current?.setAutoCycle(false);
    engineRef.current?.setTimeOfDay(mode);
  }, []);

  const handleWeatherChange = useCallback((mode: WeatherMode) => {
    setWeather(mode);
    engineRef.current?.audio.playUiClick();
    engineRef.current?.setWeather(mode);
  }, []);

  const handleAutoCycleChange = useCallback((enabled: boolean) => {
    setAutoCycle(enabled);
    engineRef.current?.audio.playUiClick();
    engineRef.current?.setAutoCycle(enabled);
  }, []);

  const handleToggleDoor = useCallback(() => {
    engineRef.current?.toggleNearestDoor();
  }, []);

  const handlePickupNearest = useCallback(() => {
    engineRef.current?.pickupNearestItem();
  }, []);

  const handleDropItem = useCallback((kind: InventoryItemKind) => {
    engineRef.current?.dropItem(kind);
  }, []);

  const handleUseItem = useCallback((kind: InventoryItemKind) => {
    engineRef.current?.useItem(kind);
  }, []);

  const handleSwitchWeaponSlot = useCallback((slot: 0 | 1) => {
    engineRef.current?.switchWeaponSlot(slot);
  }, []);

  const handleDropWeaponSlot = useCallback((slot: 0 | 1) => {
    engineRef.current?.dropWeaponSlot(slot);
  }, []);

  const handleReload = useCallback(() => {
    engineRef.current?.reloadActiveWeapon();
  }, []);

  const handleToggleFireMode = useCallback(() => {
    engineRef.current?.toggleFireMode();
  }, []);

  const handleRespawn = useCallback(() => {
    engineRef.current?.respawn();
  }, []);

  const handleJumpAircraft = useCallback(() => {
    engineRef.current?.jumpFromAircraft();
  }, []);

  const handleDeployParachute = useCallback(() => {
    engineRef.current?.deployParachute();
  }, []);

  const handleStartDrop = useCallback((routeIndex: number) => {
    setSettingsOpen(false);
    engineRef.current?.startAircraftDrop(routeIndex);
  }, []);

  const handleRequestPointerLock = useCallback(() => {
    if (!useTouchOverlay) {
      engineRef.current?.input.requestPointerLock();
    }
  }, [useTouchOverlay]);

  return (
    <div className="relative w-full h-full overflow-hidden bg-[#0e1318]">
      <div ref={mountRef} className="w-full h-full" />

      {contextLost && (
        <div className="fixed inset-0 z-40 bg-[#0b1015]/95 flex items-center justify-center p-6 text-center">
          <div className="max-w-sm flex flex-col gap-2">
            <h2 className="font-display text-2xl font-bold text-slate-100">
              Graphics Context Paused
            </h2>
            <p className="text-sm text-slate-300">
              Restoring WebGL rendering surface...
            </p>
          </div>
        </div>
      )}

      {screen === 'title' && (
        <TitleScreen
          callsign={callsign}
          onCallsignChange={setCallsign}
          graphicsQuality={graphicsQuality}
          onGraphicsChange={handleGraphicsChange}
          perspective={perspective}
          onPerspectiveChange={handlePerspectiveChange}
          controlScheme={controlScheme}
          onControlSchemeChange={setControlScheme}
          botConfig={botConfig}
          onBotConfigChange={handleBotConfigChange}
          detectedPlatform={detectedPlatform}
          muted={muted}
          onToggleMute={handleToggleMute}
          onEnterWorld={handleEnterWorld}
          joining={joining}
        />
      )}

      {screen === 'playing' && engineRef.current && (
        <GameHUD
          telemetry={telemetry}
          input={engineRef.current.input}
          useTouchOverlay={useTouchOverlay}
          muted={muted}
          inventoryOpen={inventoryOpen}
          waypoint={waypoint}
          onToggleMute={handleToggleMute}
          onToggleInventory={handleToggleInventory}
          onOpenMap={handleOpenMap}
          onPickupNearest={handlePickupNearest}
          onToggleDoor={handleToggleDoor}
          onRespawn={handleRespawn}
          onOpenSettings={handleOpenSettings}
          onRequestPointerLock={handleRequestPointerLock}
          onSwitchWeaponSlot={handleSwitchWeaponSlot}
          onReload={handleReload}
          onToggleFireMode={handleToggleFireMode}
          onJumpAircraft={handleJumpAircraft}
          onDeployParachute={handleDeployParachute}
        />
      )}

      <FullScreenMapModal
        open={screen === 'playing' && mapOpen}
        telemetry={telemetry}
        waypoint={waypoint}
        onSetWaypoint={setWaypoint}
        onClose={handleCloseMap}
      />

      <InventoryDrawer
        open={screen === 'playing' && inventoryOpen}
        inventory={telemetry.inventory}
        weapons={telemetry.weapons}
        activeWeaponSlot={telemetry.activeWeaponSlot}
        health={telemetry.health}
        maxHealth={telemetry.maxHealth}
        onUseItem={handleUseItem}
        onDropItem={handleDropItem}
        onSwitchWeaponSlot={handleSwitchWeaponSlot}
        onDropWeaponSlot={handleDropWeaponSlot}
        onClose={() => setInventoryOpen(false)}
      />

      <SettingsPauseModal
        open={screen === 'playing' && settingsOpen}
        graphicsQuality={graphicsQuality}
        onGraphicsChange={handleGraphicsChange}
        perspective={telemetry.perspective}
        onPerspectiveChange={handlePerspectiveChange}
        controlScheme={controlScheme}
        onControlSchemeChange={setControlScheme}
        sensitivity={sensitivity}
        onSensitivityChange={handleSensitivityChange}
        volume={volume}
        onVolumeChange={handleVolumeChange}
        botConfig={botConfig}
        onBotConfigChange={handleBotConfigChange}
        timeOfDay={timeOfDay}
        onTimeOfDayChange={handleTimeOfDayChange}
        weather={weather}
        onWeatherChange={handleWeatherChange}
        autoCycle={autoCycle}
        onAutoCycleChange={handleAutoCycleChange}
        onStartDrop={handleStartDrop}
        onResume={handleResume}
        onLeaveWorld={handleLeaveWorld}
      />

      <LandscapeGuard />
    </div>
  );
}
