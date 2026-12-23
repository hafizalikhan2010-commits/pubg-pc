import React, { useRef, useState } from 'react';
import {
  Backpack,
  Crosshair,
  DoorOpen,
  Eye,
  Hand,
  Map as MapIcon,
  MapPin,
  Plane,
  RotateCw,
  Settings,
  Volume2,
  VolumeX,
  Wind,
} from 'lucide-react';
import { FLIGHT_CONFIG } from '../../shared/flightSystem.ts';
import { ITEM_CATALOG } from '../../shared/items.ts';
import type { EquippedWeaponState, MapWaypoint } from '../../shared/types.ts';
import { WEAPON_CATALOG } from '../../shared/weapons.ts';
import type { HudTelemetry } from '../game/GameEngine.ts';
import type { InputManager } from '../game/inputManager.ts';
import { MinimapWidget } from './TacticalMap.tsx';

interface GameHUDProps {
  telemetry: HudTelemetry;
  input: InputManager;
  useTouchOverlay: boolean;
  muted: boolean;
  inventoryOpen: boolean;
  waypoint: MapWaypoint | null;
  onToggleMute: () => void;
  onToggleInventory: () => void;
  onOpenMap: () => void;
  onPickupNearest: () => void;
  onToggleDoor: () => void;
  onRespawn: () => void;
  onOpenSettings: () => void;
  onRequestPointerLock: () => void;
  onSwitchWeaponSlot: (slot: 0 | 1) => void;
  onReload: () => void;
  onToggleFireMode: () => void;
  onJumpAircraft: () => void;
  onDeployParachute: () => void;
}

interface StickVisual {
  active: boolean;
  originX: number;
  originY: number;
  knobX: number;
  knobY: number;
  sprinting: boolean;
}

function headingLabel(deg: number): string {
  const dirs = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'];
  return dirs[Math.round(deg / 45) % 8];
}

function getReserveAmmo(telemetry: HudTelemetry, weapon: EquippedWeaponState | null): number {
  if (!weapon) return 0;
  const spec = WEAPON_CATALOG[weapon.weaponId];
  const entry = telemetry.inventory.find((i) => i.kind === spec.ammoKind);
  return entry ? entry.quantity : 0;
}

export const GameHUD: React.FC<GameHUDProps> = ({
  telemetry,
  input,
  useTouchOverlay,
  muted,
  inventoryOpen,
  waypoint,
  onToggleMute,
  onToggleInventory,
  onOpenMap,
  onPickupNearest,
  onToggleDoor,
  onRespawn,
  onOpenSettings,
  onRequestPointerLock,
  onSwitchWeaponSlot,
  onReload,
  onToggleFireMode,
  onJumpAircraft,
  onDeployParachute,
}) => {
  const [stick, setStick] = useState<StickVisual>({
    active: false,
    originX: 0,
    originY: 0,
    knobX: 0,
    knobY: 0,
    sprinting: false,
  });

  const movePointerId = useRef<number | null>(null);
  const moveOrigin = useRef<{ x: number; y: number }>({ x: 0, y: 0 });
  const lookPointerId = useRef<number | null>(null);
  const lookLast = useRef<{ x: number; y: number }>({ x: 0, y: 0 });
  const [sprintToggle, setSprintToggle] = useState(false);

  const MAX_STICK_RADIUS = 46;

  const handleMovePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (movePointerId.current !== null) return;
    e.stopPropagation();
    e.currentTarget.setPointerCapture(e.pointerId);
    movePointerId.current = e.pointerId;
    moveOrigin.current = { x: e.clientX, y: e.clientY };
    setStick({
      active: true,
      originX: e.clientX,
      originY: e.clientY,
      knobX: 0,
      knobY: 0,
      sprinting: false,
    });
  };

  const handleMovePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (movePointerId.current !== e.pointerId) return;
    const dx = e.clientX - moveOrigin.current.x;
    const dy = e.clientY - moveOrigin.current.y;
    const dist = Math.hypot(dx, dy);
    const clamped = Math.min(dist, MAX_STICK_RADIUS);
    const angle = Math.atan2(dy, dx);
    const kx = Math.cos(angle) * clamped;
    const ky = Math.sin(angle) * clamped;

    const normX = kx / MAX_STICK_RADIUS;
    const normZ = -ky / MAX_STICK_RADIUS;
    const autoSprint = sprintToggle || (dist > MAX_STICK_RADIUS * 0.88 && normZ > 0.55);
    const slowWalk = !autoSprint && dist > 6 && dist < MAX_STICK_RADIUS * 0.45;

    input.setTouchMove(normX, normZ, autoSprint, slowWalk);
    setStick({
      active: true,
      originX: moveOrigin.current.x,
      originY: moveOrigin.current.y,
      knobX: kx,
      knobY: ky,
      sprinting: autoSprint,
    });
  };

  const handleMovePointerEnd = (e: React.PointerEvent<HTMLDivElement>) => {
    if (movePointerId.current !== e.pointerId) return;
    movePointerId.current = null;
    input.setTouchMove(0, 0, false, false);
    setStick((prev) => ({ ...prev, active: false, knobX: 0, knobY: 0, sprinting: false }));
  };

  const handleLookPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (lookPointerId.current !== null) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    lookPointerId.current = e.pointerId;
    lookLast.current = { x: e.clientX, y: e.clientY };
  };

  const handleLookPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (lookPointerId.current !== e.pointerId) return;
    const dx = e.clientX - lookLast.current.x;
    const dy = e.clientY - lookLast.current.y;
    lookLast.current = { x: e.clientX, y: e.clientY };
    input.addTouchLookDelta(dx, dy);
  };

  const handleLookPointerEnd = (e: React.PointerEvent<HTMLDivElement>) => {
    if (lookPointerId.current !== e.pointerId) return;
    lookPointerId.current = null;
  };

  const handlePerspectiveToggle = (e: React.MouseEvent | React.PointerEvent) => {
    e.stopPropagation();
    input.togglePerspective();
  };

  const healthPct = Math.max(0, Math.min(100, (telemetry.health / Math.max(1, telemetry.maxHealth)) * 100));
  const healthBarColor =
    healthPct > 55 ? 'bg-emerald-400' : healthPct > 25 ? 'bg-amber-400' : 'bg-red-500';

  const postureLabel = !telemetry.grounded
    ? 'Airborne'
    : telemetry.aiming
      ? telemetry.scoped
        ? 'Scoped'
        : 'ADS'
      : telemetry.crouching
        ? 'Crouch'
        : telemetry.sprinting
          ? 'Sprint'
          : telemetry.walking
            ? 'Walk'
            : 'Ready';

  const nearbyMeta = telemetry.nearbyItem ? ITEM_CATALOG[telemetry.nearbyItem.kind] : null;
  const totalItemCount = telemetry.inventory.reduce((acc, s) => acc + s.quantity, 0);
  const activeWeapon = telemetry.weapons[telemetry.activeWeaponSlot] ?? null;
  const activeSpec = activeWeapon ? WEAPON_CATALOG[activeWeapon.weaponId] : null;
  const activeReserve = getReserveAmmo(telemetry, activeWeapon);
  const canFireModeToggle = activeSpec ? activeSpec.fireModes.length > 1 : false;

  // Dynamic crosshair offset in px
  const spreadOffset = Math.max(6, Math.min(44, Math.round(telemetry.crosshairSpread)));
  const hit = telemetry.hitFeedback;

  const wpDist = waypoint
    ? Math.round(Math.hypot(waypoint.x - telemetry.coords.x, waypoint.z - telemetry.coords.z))
    : null;
  const wpBearing = waypoint
    ? (((Math.atan2(waypoint.x - telemetry.coords.x, -(waypoint.z - telemetry.coords.z)) * 180) /
        Math.PI) +
        360) %
      360
    : null;

  const flightPhase = telemetry.flightPhase;
  const isGround = flightPhase === 'ground';
  const isAirborne = !isGround;
  const altPct = Math.max(0, Math.min(100, (telemetry.altitudeAGL / FLIGHT_CONFIG.cruiseAltitude) * 100));
  const autoDeployPct = Math.max(
    0,
    Math.min(100, (FLIGHT_CONFIG.autoDeployAGL / FLIGHT_CONFIG.cruiseAltitude) * 100)
  );

  return (
    <div className="fixed inset-0 z-10 pointer-events-none select-none">
      {/* Sniper Scope Overlay */}
      {telemetry.scoped && telemetry.health > 0 && (
        <div className="fixed inset-0 pointer-events-none flex items-center justify-center overflow-hidden">
          <div
            className="relative rounded-full border-2 border-[#0b1015] shadow-[0_0_0_120vmax_#05070a]"
            style={{ width: '78vmin', height: '78vmin' }}
          >
            {/* Inner subtle ring */}
            <div className="absolute inset-2 rounded-full border border-white/15" />
            {/* Horizontal & Vertical crosshairs */}
            <div className="absolute left-0 right-0 top-1/2 -translate-y-1/2 h-[1.5px] bg-black/90" />
            <div className="absolute top-0 bottom-0 left-1/2 -translate-x-1/2 w-[1.5px] bg-black/90" />
            {/* Center red dot */}
            <div className="absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 w-1.5 h-1.5 rounded-full bg-red-500" />
            {/* Mil-dots horizontal */}
            {[-28, -18, -9, 9, 18, 28].map((pct) => (
              <div
                key={`h-${pct}`}
                className="absolute top-1/2 -translate-y-1/2 w-[2px] h-2.5 bg-black/85"
                style={{ left: `${50 + pct}%` }}
              />
            ))}
            {/* Mil-dots vertical */}
            {[-28, -18, -9, 9, 18, 28].map((pct) => (
              <div
                key={`v-${pct}`}
                className="absolute left-1/2 -translate-x-1/2 h-[2px] w-2.5 bg-black/85"
                style={{ top: `${50 + pct}%` }}
              />
            ))}
            {/* Rangefinder label */}
            <div className="absolute bottom-[16%] left-1/2 -translate-x-1/2 font-mono-tabular text-[11px] font-semibold text-amber-200/80 bg-black/45 px-2 py-0.5 rounded">
              4x · LONGBOW-7
            </div>
          </div>
        </div>
      )}

      {/* Damage perimeter flash */}
      {telemetry.damageFlash && (
        <div className="fixed inset-0 border-[6px] border-red-500/55 pointer-events-none" />
      )}

      {/* Top Perimeter HUD Bar */}
      <div className="relative z-10 flex items-start justify-between px-3 sm:px-5 pt-2.5 sm:pt-3.5 gap-2">
        {/* Top-Left: Compass, Region, Camera Toggle, Bag & Map */}
        <div className="flex flex-col items-start gap-1.5 pointer-events-auto max-w-[66vw]">
          <div className="flex items-center gap-1.5 flex-wrap">
            <div className="h-9 sm:h-10 px-2.5 sm:px-3 rounded-lg bg-[#0e1318]/90 border border-white/12 flex items-center gap-2 text-xs text-slate-100">
              <span className="font-mono-tabular font-semibold text-amber-400">
                {String(telemetry.headingDeg).padStart(3, '0')}° {headingLabel(telemetry.headingDeg)}
              </span>
              <span className="text-slate-500 hidden md:inline" aria-hidden="true">
                ·
              </span>
              <span className="font-semibold text-slate-100 hidden md:inline truncate max-w-[140px]">
                {telemetry.locationName}
              </span>
              <span className="text-slate-500 hidden lg:inline" aria-hidden="true">
                ·
              </span>
              <span className="font-mono-tabular text-slate-300 hidden lg:inline">
                {telemetry.coords.x}, {telemetry.coords.z}
              </span>
            </div>

            <button
              type="button"
              onClick={handlePerspectiveToggle}
              className="min-w-[44px] h-9 sm:h-10 px-2.5 sm:px-3 rounded-lg bg-[#0e1318]/90 hover:bg-[#172029] border border-white/15 flex items-center gap-1.5 text-xs font-semibold text-slate-100 transition-colors cursor-pointer whitespace-nowrap"
              title="Switch Camera (V)"
            >
              <Eye className="w-3.5 h-3.5 text-amber-400" />
              <span>{telemetry.perspective.toUpperCase()}</span>
            </button>

            <button
              type="button"
              onClick={onToggleInventory}
              className={`min-w-[44px] h-9 sm:h-10 px-2.5 sm:px-3 rounded-lg border flex items-center gap-1.5 text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                inventoryOpen
                  ? 'bg-amber-500 text-slate-950 border-amber-300'
                  : 'bg-[#0e1318]/90 hover:bg-[#172029] text-slate-100 border-white/15'
              }`}
              title="Open Backpack (Tab / I)"
            >
              <Backpack className="w-3.5 h-3.5" />
              <span>Bag</span>
              <span className="font-mono-tabular">({totalItemCount})</span>
            </button>

            <button
              type="button"
              onClick={onOpenMap}
              className="min-w-[44px] h-9 sm:h-10 px-2.5 sm:px-3 rounded-lg bg-[#0e1318]/90 hover:bg-[#172029] border border-white/15 flex items-center gap-1.5 text-xs font-semibold text-slate-100 transition-colors cursor-pointer whitespace-nowrap"
              title="Open Island Map (M)"
            >
              <MapIcon className="w-3.5 h-3.5 text-sky-400" />
              <span className="hidden sm:inline">Map</span>
            </button>
          </div>

          {waypoint && wpDist !== null && wpBearing !== null && (
            <div className="px-2.5 py-1 rounded-md bg-[#0e1318]/88 border border-sky-400/40 flex items-center gap-1.5 text-[11px] font-mono-tabular text-sky-200 pointer-events-none">
              <MapPin className="w-3 h-3 text-sky-400 shrink-0" />
              <span>
                {waypoint.label ?? 'Pin'} · {wpDist}m {headingLabel(wpBearing)}
              </span>
            </div>
          )}
        </div>

        {/* Top-Right: Bots, Telemetry & Settings */}
        <div className="flex flex-col items-end gap-1.5 pointer-events-auto">
          <div className="flex items-center gap-2">
            <div className="h-10 px-3 rounded-lg bg-[#0e1318]/88 border border-white/12 flex items-center gap-2 text-xs text-slate-200">
              <span className="font-mono-tabular text-sky-300 font-semibold">
                {telemetry.botsAlive}/{telemetry.botsTotal} Bots
              </span>
              <span className="text-slate-500 hidden sm:inline" aria-hidden="true">
                ·
              </span>
              <span className="font-mono-tabular text-amber-300">{telemetry.pingMs} ms</span>
              <span className="text-slate-500 hidden sm:inline" aria-hidden="true">
                ·
              </span>
              <span className="font-mono-tabular text-slate-300 hidden sm:inline">
                {telemetry.fps} FPS
              </span>
            </div>

            <button
              type="button"
              onClick={onToggleMute}
              aria-label={muted ? 'Unmute audio' : 'Mute audio'}
              className="min-w-[44px] min-h-[44px] rounded-lg bg-[#0e1318]/88 hover:bg-[#172029] border border-white/15 flex items-center justify-center text-slate-100 transition-colors cursor-pointer"
            >
              {muted ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4" />}
            </button>

            <button
              type="button"
              onClick={onOpenSettings}
              aria-label="Open settings and pause menu"
              className="min-w-[44px] min-h-[44px] rounded-lg bg-[#0e1318]/88 hover:bg-[#172029] border border-white/15 flex items-center justify-center text-slate-100 transition-colors cursor-pointer"
            >
              <Settings className="w-4 h-4" />
            </button>
          </div>

          <div className="flex items-start gap-2">
            {/* Compact Elimination Feed beside minimap */}
            {telemetry.killFeed.length > 0 && (
              <div className="flex flex-col items-end gap-1 pointer-events-none">
                {telemetry.killFeed.map((ev) => (
                  <div
                    key={ev.id}
                    className="px-2.5 py-1 rounded-md bg-[#0e1318]/88 border border-white/10 text-[11px] flex items-center gap-1.5"
                  >
                    <span className="font-semibold text-amber-300">{ev.killerName}</span>
                    <span className="text-slate-400">
                      {ev.headshot ? 'HS' : 'KO'}
                    </span>
                    <span className="font-semibold text-slate-100">{ev.victimName}</span>
                  </div>
                ))}
              </div>
            )}

            <MinimapWidget
              telemetry={telemetry}
              waypoint={waypoint}
              onExpand={onOpenMap}
            />
          </div>
        </div>
      </div>

      {/* Aircraft Flight Banner */}
      {flightPhase === 'aircraft' && telemetry.health > 0 && (
        <div className="fixed inset-x-0 top-16 sm:top-4 flex justify-center px-3 pointer-events-none z-15">
          <div className="px-3.5 py-2 rounded-xl bg-[#0e1318]/92 border border-amber-400/50 flex items-center gap-3 text-xs text-slate-100 shadow-lg">
            <Plane className="w-4 h-4 text-amber-400 shrink-0" />
            <div className="flex flex-col leading-tight">
              <span className="font-semibold text-amber-200">
                {telemetry.aircraft?.route.name ?? 'Suncrest C-48'}
              </span>
              <span className="font-mono-tabular text-[11px] text-slate-300">
                ALT {telemetry.altitudeAGL}m · {telemetry.airSpeedMs} m/s · {telemetry.jumpersOnPlane} Onboard
              </span>
            </div>
          </div>
        </div>
      )}

      {/* Airborne Vertical Altimeter (Freefall & Parachute) */}
      {(flightPhase === 'freefall' || flightPhase === 'parachute') && telemetry.health > 0 && (
        <div className="fixed left-3.5 sm:left-5 top-1/2 -translate-y-1/2 flex items-center gap-2 pointer-events-none z-15">
          <div className="relative w-3 h-40 sm:h-48 rounded-full bg-[#0e1318]/90 border border-white/20 overflow-hidden">
            <div
              className={`absolute bottom-0 inset-x-0 transition-all duration-100 ${
                flightPhase === 'freefall' ? 'bg-amber-400' : 'bg-emerald-400'
              }`}
              style={{ height: `${altPct}%` }}
            />
            <div
              className="absolute inset-x-0 h-[2px] bg-red-400"
              style={{ bottom: `${autoDeployPct}%` }}
            />
          </div>
          <div className="px-2 py-1.5 rounded-lg bg-[#0e1318]/90 border border-white/15 flex flex-col gap-0.5 text-[11px] font-mono-tabular">
            <span className="text-slate-100 font-bold text-sm leading-none">
              {telemetry.altitudeAGL}m
            </span>
            <span className="text-amber-300 leading-none">
              {telemetry.airSpeedMs} m/s
            </span>
            <span className="text-[9px] text-slate-400 leading-none flex items-center gap-1 pt-0.5">
              <Wind className="w-2.5 h-2.5" />
              {flightPhase === 'freefall' ? 'FREEFALL' : 'CANOPY'}
            </span>
          </div>
        </div>
      )}

      {/* Center Dynamic Tactical Reticle & Hitmarker (ground combat only) */}
      {isGround && !telemetry.scoped && telemetry.health > 0 && (
        <div className="fixed inset-0 flex items-center justify-center pointer-events-none">
          <div className="relative">
            {/* Center dot */}
            <span
              className={`block w-1.5 h-1.5 rounded-full shadow-[0_0_2px_rgba(0,0,0,0.95)] ${
                telemetry.aiming ? 'bg-red-400' : 'bg-amber-300'
              }`}
            />
            {/* Top tick */}
            <span
              className="absolute left-1/2 -translate-x-1/2 w-[2px] h-2.5 bg-white/90 shadow-[0_0_2px_rgba(0,0,0,0.9)]"
              style={{ bottom: `${spreadOffset}px` }}
            />
            {/* Bottom tick */}
            <span
              className="absolute left-1/2 -translate-x-1/2 w-[2px] h-2.5 bg-white/90 shadow-[0_0_2px_rgba(0,0,0,0.9)]"
              style={{ top: `${spreadOffset}px` }}
            />
            {/* Left tick */}
            <span
              className="absolute top-1/2 -translate-y-1/2 h-[2px] w-2.5 bg-white/90 shadow-[0_0_2px_rgba(0,0,0,0.9)]"
              style={{ right: `${spreadOffset}px` }}
            />
            {/* Right tick */}
            <span
              className="absolute top-1/2 -translate-y-1/2 h-[2px] w-2.5 bg-white/90 shadow-[0_0_2px_rgba(0,0,0,0.9)]"
              style={{ left: `${spreadOffset}px` }}
            />
          </div>
        </div>
      )}

      {/* Hitmarker & Damage Number (visible both hip-fire and scoped) */}
      {hit && telemetry.health > 0 && (
        <div className="fixed inset-0 flex items-center justify-center pointer-events-none z-15">
          <div className="relative w-12 h-12">
            {([45, 135, 225, 315] as const).map((deg) => (
              <span
                key={deg}
                className={`absolute left-1/2 top-1/2 w-[2.5px] h-3 -ml-[1.25px] -mt-[1.5px] rounded-full shadow-[0_0_3px_rgba(0,0,0,0.95)] ${
                  hit.kind === 'head' || hit.eliminated ? 'bg-red-400' : 'bg-white'
                }`}
                style={{
                  transform: `rotate(${deg}deg) translateY(-10px)`,
                }}
              />
            ))}
            <div
              className={`absolute left-12 -top-2 font-mono-tabular text-xs font-bold whitespace-nowrap px-1.5 py-0.5 rounded bg-black/70 border ${
                hit.kind === 'head'
                  ? 'text-red-300 border-red-400/50'
                  : 'text-amber-200 border-amber-300/40'
              }`}
            >
              -{hit.damage}
              {hit.kind === 'head' ? ' HS' : ''}
              {hit.eliminated ? ' KO' : ''}
            </div>
          </div>
        </div>
      )}

      {/* Reload Progress Bar under crosshair */}
      {telemetry.isReloading && telemetry.health > 0 && (
        <div className="fixed inset-x-0 top-[56%] flex flex-col items-center gap-1 pointer-events-none z-15">
          <div className="w-36 h-1.5 rounded-full bg-black/75 border border-white/20 overflow-hidden">
            <div
              className="h-full bg-amber-400 transition-all duration-75"
              style={{ width: `${Math.max(4, Math.min(100, telemetry.reloadProgress * 100))}%` }}
            />
          </div>
          <span className="font-mono-tabular text-[11px] font-semibold text-amber-200 bg-black/65 px-2 py-0.5 rounded">
            Reloading {Math.round(telemetry.reloadProgress * 100)}%
          </span>
        </div>
      )}

      {/* Nearby Item Pickup & Door Interact Prompts */}
      {isGround && (nearbyMeta || telemetry.nearbyDoor) && telemetry.health > 0 && (
        <div
          className={`fixed inset-x-0 flex items-center justify-center gap-2 pointer-events-none px-4 z-15 flex-wrap ${
            useTouchOverlay ? 'bottom-32' : 'bottom-36'
          }`}
        >
          {telemetry.nearbyDoor && (
            <button
              type="button"
              onClick={onToggleDoor}
              className="pointer-events-auto min-h-[44px] px-4 rounded-xl bg-[#0e1318]/92 hover:bg-[#18212b] border border-sky-400/60 flex items-center gap-2 text-xs sm:text-sm font-semibold text-slate-100 shadow-lg cursor-pointer"
            >
              <DoorOpen className="w-4 h-4 text-sky-400" />
              <span>
                {useTouchOverlay
                  ? telemetry.nearbyDoor.isOpen
                    ? 'Close Door'
                    : 'Open Door'
                  : `[E] ${telemetry.nearbyDoor.isOpen ? 'Close Door' : 'Open Door'}`}
              </span>
            </button>
          )}
          {nearbyMeta && (
            <button
              type="button"
              onClick={onPickupNearest}
              className="pointer-events-auto min-h-[44px] px-4 rounded-xl bg-[#0e1318]/92 hover:bg-[#18212b] border border-amber-400/60 flex items-center gap-2.5 text-xs sm:text-sm font-semibold text-slate-100 shadow-lg cursor-pointer"
            >
              <Hand className="w-4 h-4 text-amber-400" />
              <span>
                {useTouchOverlay ? `Pick Up · ${nearbyMeta.name}` : `[F] Pick Up ${nearbyMeta.name}`}
              </span>
            </button>
          )}
        </div>
      )}

      {/* Bottom Center Stack: Active Weapon / Slots + HP Bar */}
      <div className="fixed inset-x-0 bottom-2.5 sm:bottom-3 flex flex-col items-center gap-1.5 pointer-events-none px-3 z-15">
        {/* Desktop Airborne Action CTA */}
        {flightPhase === 'aircraft' && telemetry.health > 0 && (
          <button
            type="button"
            disabled={!telemetry.canJumpAircraft}
            onClick={(e) => {
              e.stopPropagation();
              onJumpAircraft();
            }}
            className="pointer-events-auto min-w-[168px] min-h-[54px] px-6 rounded-2xl bg-amber-500 hover:bg-amber-400 disabled:bg-[#1a2430] disabled:text-slate-400 border-2 border-amber-200/80 disabled:border-white/15 text-slate-950 font-display font-bold text-xl tracking-wide shadow-xl cursor-pointer transition-colors"
          >
            {telemetry.canJumpAircraft
              ? useTouchOverlay
                ? 'JUMP'
                : 'JUMP [SPACE]'
              : 'APPROACHING ZONE'}
          </button>
        )}

        {flightPhase === 'freefall' && telemetry.health > 0 && telemetry.canDeployParachute && (
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onDeployParachute();
            }}
            className="pointer-events-auto min-w-[184px] min-h-[54px] px-6 rounded-2xl bg-emerald-500 hover:bg-emerald-400 border-2 border-emerald-200/85 text-slate-950 font-display font-bold text-xl tracking-wide shadow-xl cursor-pointer transition-colors"
          >
            {useTouchOverlay ? 'DEPLOY' : 'DEPLOY [SPACE]'}
          </button>
        )}

        {flightPhase === 'parachute' && telemetry.health > 0 && (
          <div className="px-3.5 py-1.5 rounded-xl bg-[#0e1318]/90 border border-emerald-400/45 text-xs font-medium text-emerald-200">
            {useTouchOverlay ? 'Use left stick to steer canopy' : 'WASD to steer canopy · Mouse to look'}
          </div>
        )}

        {/* Weapon Slots & Ammo Controls (ground combat only) */}
        {isGround && (
        <div className="flex items-stretch gap-1.5 pointer-events-auto max-w-full overflow-x-auto">
          {([0, 1] as const).map((slotIdx) => {
            const w = telemetry.weapons[slotIdx];
            const spec = w ? WEAPON_CATALOG[w.weaponId] : null;
            const reserve = getReserveAmmo(telemetry, w);
            const active = telemetry.activeWeaponSlot === slotIdx;

            return (
              <button
                key={slotIdx}
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  onSwitchWeaponSlot(slotIdx);
                }}
                className={`min-h-[42px] min-w-[92px] sm:min-w-[136px] px-2 sm:px-2.5 py-1 rounded-xl border text-left transition-colors cursor-pointer flex flex-col justify-center ${
                  active
                    ? 'bg-[#17202b]/95 border-amber-400/80 text-slate-50'
                    : 'bg-[#0e1318]/86 border-white/12 text-slate-300 hover:bg-[#161e27]'
                }`}
              >
                <div className="flex items-center justify-between gap-2 text-[10px]">
                  <span className="font-mono-tabular font-semibold text-amber-400">
                    {slotIdx + 1} · {spec ? spec.category.toUpperCase() : 'EMPTY'}
                  </span>
                  {w && (
                    <span className="font-mono-tabular text-slate-200 font-bold">
                      {w.ammoInMag}
                      <span className="text-slate-400 font-normal">/{reserve}</span>
                    </span>
                  )}
                </div>
                <div className="flex items-center justify-between gap-1.5">
                  <span className="text-[11px] sm:text-xs font-semibold truncate">
                    {spec ? spec.shortName : 'Empty Slot'}
                  </span>
                  {active && w && (
                    <span className="text-[9px] sm:text-[10px] font-mono-tabular uppercase text-sky-300">
                      {w.fireMode}
                    </span>
                  )}
                </div>
              </button>
            );
          })}

          {activeWeapon && activeSpec && (
            <div className="flex flex-col gap-1 shrink-0">
              <button
                type="button"
                disabled={!canFireModeToggle}
                onClick={(e) => {
                  e.stopPropagation();
                  onToggleFireMode();
                }}
                className="flex-1 min-w-[46px] sm:min-w-[54px] px-1.5 sm:px-2 rounded-lg bg-[#0e1318]/88 hover:bg-[#172029] disabled:opacity-45 border border-white/15 text-[10px] font-mono-tabular font-semibold uppercase text-sky-300 cursor-pointer"
                title="Switch Fire Mode (B)"
              >
                {activeWeapon.fireMode}
              </button>
              <button
                type="button"
                disabled={telemetry.isReloading || activeWeapon.ammoInMag >= activeSpec.magSize || activeReserve <= 0}
                onClick={(e) => {
                  e.stopPropagation();
                  onReload();
                }}
                className="flex-1 min-w-[46px] sm:min-w-[54px] px-1.5 sm:px-2 rounded-lg bg-[#0e1318]/88 hover:bg-[#172029] disabled:opacity-40 border border-white/15 text-[10px] font-semibold text-amber-300 cursor-pointer"
                title="Reload (R)"
              >
                {useTouchOverlay ? 'RLD' : '[R]'}
              </button>
            </div>
          )}
        </div>
        )}

        {/* Player Status Bar (Health, Stamina, Posture) */}
        <div className="w-[216px] sm:w-[290px] rounded-xl bg-[#0e1318]/90 border border-white/12 px-3 py-1.5 flex flex-col gap-1">
          <div className="flex items-center justify-between text-xs">
            <div className="flex items-center gap-2">
              <span className="font-semibold text-slate-300">HP</span>
              <span className="font-mono-tabular font-bold text-slate-50">
                {telemetry.health}
              </span>
              <span className="font-mono-tabular text-slate-400">/ {telemetry.maxHealth}</span>
            </div>
            <span className="text-[11px] font-medium text-amber-300">{postureLabel}</span>
          </div>

          <div className="w-full h-2 rounded-full bg-slate-800 overflow-hidden">
            <div
              className={`h-full transition-all duration-150 ${healthBarColor}`}
              style={{ width: `${healthPct}%` }}
            />
          </div>

          <div className="flex items-center gap-2">
            <span className="text-[10px] font-medium text-slate-400">STM</span>
            <div className="flex-1 h-1 rounded-full bg-slate-800 overflow-hidden">
              <div
                className="h-full bg-sky-400 transition-all duration-100"
                style={{ width: `${Math.max(0, Math.min(100, telemetry.stamina))}%` }}
              />
            </div>
          </div>
        </div>

        {/* Desktop Pointer Lock Hint */}
        {!useTouchOverlay && !telemetry.pointerLocked && !inventoryOpen && (
          <button
            type="button"
            onClick={onRequestPointerLock}
            className="pointer-events-auto h-7 px-3 rounded-lg bg-[#0e1318]/86 border border-white/12 text-[11px] text-slate-300 hover:text-white transition-colors cursor-pointer"
          >
            {isAirborne
              ? 'Click to lock mouse · Space Jump/Deploy · WASD Steer · M Map · V Camera'
              : 'Click to lock mouse · LMB Fire · RMB Aim · E Door · M Map · R Reload · 1/2 Switch · V Camera · Tab Bag'}
          </button>
        )}
      </div>

      {/* Incapacitated / Respawn Overlay */}
      {telemetry.health <= 0 && (
        <div className="fixed inset-0 z-25 bg-black/70 flex items-center justify-center p-4 pointer-events-auto">
          <div className="rounded-2xl bg-[#111820] border border-red-500/40 p-5 text-center flex flex-col gap-3 max-w-xs w-full">
            <h2 className="font-display text-2xl font-bold text-red-400">
              Health Depleted
            </h2>
            <p className="text-xs text-slate-300">
              Return to the central Suncrest staging area to continue combat testing.
            </p>
            <button
              type="button"
              onClick={onRespawn}
              className="min-h-[44px] rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-950 font-semibold text-sm cursor-pointer"
            >
              Respawn at Outpost
            </button>
          </div>
        </div>
      )}

      {/* Mobile Multi-Touch Control Layer */}
      {useTouchOverlay && (
        <>
          {/* Left movement / canopy steering joystick zone (hidden only inside aircraft) */}
          {flightPhase !== 'aircraft' && (
          <div
            onPointerDown={handleMovePointerDown}
            onPointerMove={handleMovePointerMove}
            onPointerUp={handleMovePointerEnd}
            onPointerCancel={handleMovePointerEnd}
            className="fixed left-0 bottom-0 w-[34%] h-[62%] pointer-events-auto touch-none"
          >
            {!stick.active && (
              <div className="absolute left-5 bottom-6 w-24 h-24 rounded-full border border-white/20 bg-black/25 flex items-center justify-center">
                <div className="w-10 h-10 rounded-full bg-white/25 border border-white/40" />
              </div>
            )}

            {stick.active && (
              <div
                style={{
                  left: stick.originX - 52,
                  top: stick.originY - 52,
                }}
                className={`fixed w-[104px] h-[104px] rounded-full border-2 pointer-events-none ${
                  stick.sprinting
                    ? 'border-amber-400/80 bg-amber-500/15'
                    : 'border-white/35 bg-black/30'
                }`}
              >
                <div
                  style={{
                    transform: `translate(${stick.knobX}px, ${stick.knobY}px)`,
                  }}
                  className="absolute left-1/2 top-1/2 -ml-5 -mt-5 w-10 h-10 rounded-full bg-white/80 border border-white"
                />
              </div>
            )}
          </div>
          )}

          {/* Left secondary claw/thumb Fire trigger (ground only) */}
          {isGround && (
          <button
            type="button"
            aria-label="Fire weapon"
            onPointerDown={(e) => {
              e.stopPropagation();
              e.currentTarget.setPointerCapture(e.pointerId);
              input.setTouchFire(true);
            }}
            onPointerUp={(e) => {
              e.stopPropagation();
              input.setTouchFire(false);
            }}
            onPointerCancel={(e) => {
              e.stopPropagation();
              input.setTouchFire(false);
            }}
            className="fixed left-5 top-[34%] w-[58px] h-[58px] rounded-full bg-amber-500/88 active:bg-amber-400 border-2 border-amber-200/80 text-slate-950 flex items-center justify-center shadow-lg pointer-events-auto touch-none"
          >
            <Crosshair className="w-6 h-6" />
          </button>
          )}

          {/* Right look rotation zone (always active across aircraft, freefall, canopy, ground) */}
          <div
            onPointerDown={handleLookPointerDown}
            onPointerMove={handleLookPointerMove}
            onPointerUp={handleLookPointerEnd}
            onPointerCancel={handleLookPointerEnd}
            className="fixed right-0 bottom-0 w-[56%] h-[74%] pointer-events-auto touch-none"
          />

          {/* Right-side Combat & Movement Button Cluster (ground only) */}
          {isGround && (
          <div className="fixed right-3.5 bottom-3.5 flex flex-col items-end gap-2 pointer-events-auto z-20">
            {/* Upper row: ADS + Reload + Primary Fire */}
            <div className="flex items-center gap-2">
              <button
                type="button"
                aria-label="Reload weapon"
                onPointerDown={(e) => {
                  e.stopPropagation();
                  onReload();
                }}
                className={`w-[50px] h-[50px] rounded-full border flex flex-col items-center justify-center text-[10px] font-bold transition-colors touch-none ${
                  telemetry.isReloading
                    ? 'bg-amber-500/90 text-slate-950 border-amber-200'
                    : 'bg-[#0e1318]/88 text-slate-100 border-white/20'
                }`}
              >
                <RotateCw className="w-4 h-4" />
                <span>RLD</span>
              </button>

              <button
                type="button"
                aria-label="Aim down sights"
                onPointerDown={(e) => {
                  e.stopPropagation();
                  input.toggleTouchAds();
                }}
                className={`w-[54px] h-[54px] rounded-full border flex items-center justify-center text-xs font-bold transition-colors touch-none ${
                  telemetry.aiming
                    ? 'bg-sky-400 text-slate-950 border-sky-200'
                    : 'bg-[#0e1318]/88 text-slate-100 border-white/20'
                }`}
              >
                ADS
              </button>

              <button
                type="button"
                aria-label="Fire weapon"
                onPointerDown={(e) => {
                  e.stopPropagation();
                  e.currentTarget.setPointerCapture(e.pointerId);
                  input.setTouchFire(true);
                }}
                onPointerUp={(e) => {
                  e.stopPropagation();
                  input.setTouchFire(false);
                }}
                onPointerCancel={(e) => {
                  e.stopPropagation();
                  input.setTouchFire(false);
                }}
                className="w-[74px] h-[74px] rounded-full bg-amber-500/92 active:bg-amber-400 border-2 border-amber-200/85 text-slate-950 flex flex-col items-center justify-center gap-0.5 text-[11px] font-bold shadow-xl touch-none"
              >
                <Crosshair className="w-6 h-6" />
                <span>FIRE</span>
              </button>
            </div>

            {/* Lower row: Sprint + Crouch + Jump */}
            <div className="flex items-end gap-2">
              <button
                type="button"
                onPointerDown={(e) => {
                  e.stopPropagation();
                  const next = !sprintToggle;
                  setSprintToggle(next);
                  input.setTouchSprint(next);
                }}
                className={`min-w-[50px] min-h-[46px] px-2.5 rounded-xl border text-[11px] font-semibold transition-colors touch-none ${
                  sprintToggle || telemetry.sprinting
                    ? 'bg-amber-500 text-slate-950 border-amber-300'
                    : 'bg-[#0e1318]/88 text-slate-100 border-white/20'
                }`}
              >
                Sprint
              </button>

              <button
                type="button"
                onPointerDown={(e) => {
                  e.stopPropagation();
                  input.toggleCrouch();
                }}
                className={`min-w-[52px] min-h-[46px] px-2.5 rounded-xl border text-[11px] font-semibold transition-colors touch-none ${
                  telemetry.crouching
                    ? 'bg-sky-400 text-slate-950 border-sky-200'
                    : 'bg-[#0e1318]/88 text-slate-100 border-white/20'
                }`}
              >
                Crouch
              </button>

              <button
                type="button"
                onPointerDown={(e) => {
                  e.stopPropagation();
                  input.triggerJump();
                }}
                className="w-[58px] h-[54px] rounded-2xl bg-slate-100/92 active:bg-white border border-white text-slate-950 text-xs font-bold shadow-lg touch-none"
              >
                Jump
              </button>
            </div>
          </div>
          )}
        </>
      )}
    </div>
  );
};
