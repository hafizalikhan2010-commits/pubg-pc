import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Compass, MapPin, Minus, Plus, RotateCcw, X } from 'lucide-react';
import {
  MAP_LOCATIONS,
  RIVER_BRIDGES,
  RIVER_PATH,
  ROAD_SEGMENTS,
  type MapLocationDef,
} from '../../shared/mapLocations.ts';
import type { AircraftState, MapWaypoint } from '../../shared/types.ts';
import {
  WORLD_BUILDING_FOOTPRINTS,
  WORLD_CONFIG,
  getGroundHeightAt,
} from '../../shared/worldConfig.ts';
import type { HudTelemetry } from '../game/GameEngine.ts';

const HALF_SIZE = WORLD_CONFIG.terrainSize * 0.5;
const BASE_MAP_RES = 512;

let cachedTerrainCanvas: HTMLCanvasElement | null = null;

/**
 * Generates an offscreen topographic island map once from the real heightfield,
 * river, roads, bridges, and building footprints so minimap & full map are 100% accurate
 * with zero external image requests and zero per-frame terrain computation.
 */
function getTerrainBaseCanvas(): HTMLCanvasElement {
  if (cachedTerrainCanvas) return cachedTerrainCanvas;

  const canvas = document.createElement('canvas');
  canvas.width = BASE_MAP_RES;
  canvas.height = BASE_MAP_RES;
  const ctx = canvas.getContext('2d')!;
  const img = ctx.createImageData(BASE_MAP_RES, BASE_MAP_RES);
  const data = img.data;
  const waterY = WORLD_CONFIG.waterLevel;

  for (let py = 0; py < BASE_MAP_RES; py++) {
    const wz = (py / (BASE_MAP_RES - 1)) * WORLD_CONFIG.terrainSize - HALF_SIZE;
    for (let px = 0; px < BASE_MAP_RES; px++) {
      const wx = (px / (BASE_MAP_RES - 1)) * WORLD_CONFIG.terrainSize - HALF_SIZE;
      const h = getGroundHeightAt(wx, wz);

      // Subtle hillshade from east-north slope
      const hx = getGroundHeightAt(wx + 2.4, wz);
      const hz = getGroundHeightAt(wx, wz - 2.4);
      const shade = Math.max(0.76, Math.min(1.22, 1.0 + ((hx - h) + (hz - h)) * 0.085));

      let r = 24;
      let g = 68;
      let b = 96;

      if (h < waterY - 1.6) {
        r = 17;
        g = 52;
        b = 76;
      } else if (h < waterY) {
        r = 32;
        g = 94;
        b = 118;
      } else if (h < waterY + 0.9) {
        // Coastal sand
        r = 186;
        g = 170;
        b = 128;
      } else if (h < 5.5) {
        // Lowland olive-green grass
        r = 86;
        g = 114;
        b = 68;
      } else if (h < 13) {
        // Upland forest meadow
        r = 72;
        g = 98;
        b = 58;
      } else if (h < 20) {
        // Rocky ridge
        r = 118;
        g = 112;
        b = 98;
      } else {
        // Alpine peak
        r = 164;
        g = 162;
        b = 156;
      }

      const idx = (py * BASE_MAP_RES + px) * 4;
      data[idx] = Math.max(0, Math.min(255, Math.round(r * shade)));
      data[idx + 1] = Math.max(0, Math.min(255, Math.round(g * shade)));
      data[idx + 2] = Math.max(0, Math.min(255, Math.round(b * shade)));
      data[idx + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);

  const worldToBase = (wx: number, wz: number) => ({
    x: ((wx + HALF_SIZE) / WORLD_CONFIG.terrainSize) * BASE_MAP_RES,
    y: ((wz + HALF_SIZE) / WORLD_CONFIG.terrainSize) * BASE_MAP_RES,
  });

  // River spline overlay for crisp legibility
  ctx.save();
  ctx.strokeStyle = 'rgba(42, 126, 158, 0.85)';
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  for (let i = 0; i < RIVER_PATH.length - 1; i++) {
    const a = RIVER_PATH[i];
    const b = RIVER_PATH[i + 1];
    const pa = worldToBase(a.x, a.z);
    const pb = worldToBase(b.x, b.z);
    ctx.lineWidth = ((a.halfWidth + b.halfWidth) / WORLD_CONFIG.terrainSize) * BASE_MAP_RES;
    ctx.beginPath();
    ctx.moveTo(pa.x, pa.y);
    ctx.lineTo(pb.x, pb.y);
    ctx.stroke();
  }
  ctx.restore();

  // Road network
  for (const road of ROAD_SEGMENTS) {
    ctx.save();
    ctx.strokeStyle = road.surface === 'asphalt' ? '#2c333b' : '#8f7958';
    ctx.lineWidth = Math.max(2, (road.width / WORLD_CONFIG.terrainSize) * BASE_MAP_RES * 1.15);
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.beginPath();
    road.points.forEach((pt, idx) => {
      const p = worldToBase(pt.x, pt.z);
      if (idx === 0) ctx.moveTo(p.x, p.y);
      else ctx.lineTo(p.x, p.y);
    });
    ctx.stroke();

    if (road.surface === 'asphalt') {
      ctx.strokeStyle = 'rgba(220, 210, 180, 0.35)';
      ctx.lineWidth = 0.7;
      ctx.setLineDash([4, 4]);
      ctx.stroke();
    }
    ctx.restore();
  }

  // Bridges
  for (const br of RIVER_BRIDGES) {
    const p = worldToBase(br.x, br.z);
    ctx.save();
    ctx.translate(p.x, p.y);
    ctx.rotate(-br.rotY);
    const bw = (br.width / WORLD_CONFIG.terrainSize) * BASE_MAP_RES;
    const bl = (br.length / WORLD_CONFIG.terrainSize) * BASE_MAP_RES;
    ctx.fillStyle = '#c8bca6';
    ctx.fillRect(-bw * 0.5, -bl * 0.5, bw, bl);
    ctx.strokeStyle = '#334155';
    ctx.lineWidth = 0.8;
    ctx.strokeRect(-bw * 0.5, -bl * 0.5, bw, bl);
    ctx.restore();
  }

  // Building footprints
  for (const fp of WORLD_BUILDING_FOOTPRINTS) {
    const p = worldToBase(fp.x, fp.z);
    ctx.save();
    ctx.translate(p.x, p.y);
    ctx.rotate(-fp.rotY);
    const bw = Math.max(2.4, (fp.width / WORLD_CONFIG.terrainSize) * BASE_MAP_RES);
    const bd = Math.max(2.4, (fp.depth / WORLD_CONFIG.terrainSize) * BASE_MAP_RES);
    ctx.fillStyle = '#d6c8ad';
    ctx.fillRect(-bw * 0.5, -bd * 0.5, bw, bd);
    ctx.strokeStyle = 'rgba(15, 23, 42, 0.85)';
    ctx.lineWidth = 0.7;
    ctx.strokeRect(-bw * 0.5, -bd * 0.5, bw, bd);
    ctx.restore();
  }

  // Central staging plaza marker
  const plaza = worldToBase(0, -4);
  ctx.fillStyle = '#e2dcc8';
  ctx.beginPath();
  ctx.arc(plaza.x, plaza.y, 4.5, 0, Math.PI * 2);
  ctx.fill();

  cachedTerrainCanvas = canvas;
  return canvas;
}

function drawPlayerArrow(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  headingDeg: number,
  scale = 1
): void {
  const rad = (headingDeg * Math.PI) / 180;
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(rad);

  // View cone
  ctx.fillStyle = 'rgba(251, 191, 36, 0.2)';
  ctx.beginPath();
  ctx.moveTo(0, 0);
  ctx.arc(0, 0, 22 * scale, -Math.PI / 2 - 0.42, -Math.PI / 2 + 0.42);
  ctx.closePath();
  ctx.fill();

  // Chevron arrow
  ctx.fillStyle = '#fbbf24';
  ctx.strokeStyle = '#0b1015';
  ctx.lineWidth = 1.6 * scale;
  ctx.beginPath();
  ctx.moveTo(0, -8 * scale);
  ctx.lineTo(5.8 * scale, 5.5 * scale);
  ctx.lineTo(0, 2.5 * scale);
  ctx.lineTo(-5.8 * scale, 5.5 * scale);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
  ctx.restore();
}

function drawAircraftOverlay(
  ctx: CanvasRenderingContext2D,
  worldToScreen: (wx: number, wz: number) => { x: number; y: number },
  aircraft: AircraftState | null,
  scale = 1
): void {
  if (!aircraft || !aircraft.active) return;
  const startPt = worldToScreen(aircraft.route.startX, aircraft.route.startZ);
  const endPt = worldToScreen(aircraft.route.endX, aircraft.route.endZ);
  const curPt = worldToScreen(aircraft.position.x, aircraft.position.z);

  // Dashed flight corridor line
  ctx.save();
  ctx.strokeStyle = 'rgba(251, 191, 36, 0.85)';
  ctx.lineWidth = Math.max(1.5, 2.0 * scale);
  ctx.setLineDash([7 * scale, 5 * scale]);
  ctx.beginPath();
  ctx.moveTo(startPt.x, startPt.y);
  ctx.lineTo(endPt.x, endPt.y);
  ctx.stroke();
  ctx.setLineDash([]);

  // Remaining route indicator tick dots
  ctx.fillStyle = '#fbbf24';
  ctx.beginPath();
  ctx.arc(startPt.x, startPt.y, 2.5 * scale, 0, Math.PI * 2);
  ctx.arc(endPt.x, endPt.y, 2.5 * scale, 0, Math.PI * 2);
  ctx.fill();

  // Aircraft heading angle on north-up map (local -Z is yaw = 0 -> up on canvas)
  ctx.translate(curPt.x, curPt.y);
  ctx.rotate(-aircraft.yaw);

  // Simple crisp C-48 silhouette
  ctx.fillStyle = '#fef3c7';
  ctx.strokeStyle = '#0b1015';
  ctx.lineWidth = 1.4 * scale;
  ctx.beginPath();
  // Nose -> starboard wing -> fuselage -> tail -> port wing
  ctx.moveTo(0, -9 * scale);
  ctx.lineTo(2 * scale, -3 * scale);
  ctx.lineTo(11 * scale, 0.5 * scale);
  ctx.lineTo(11 * scale, 3 * scale);
  ctx.lineTo(2 * scale, 1.5 * scale);
  ctx.lineTo(1.8 * scale, 6.5 * scale);
  ctx.lineTo(5 * scale, 8.5 * scale);
  ctx.lineTo(5 * scale, 10 * scale);
  ctx.lineTo(0, 8.5 * scale);
  ctx.lineTo(-5 * scale, 10 * scale);
  ctx.lineTo(-5 * scale, 8.5 * scale);
  ctx.lineTo(-1.8 * scale, 6.5 * scale);
  ctx.lineTo(-2 * scale, 1.5 * scale);
  ctx.lineTo(-11 * scale, 3 * scale);
  ctx.lineTo(-11 * scale, 0.5 * scale);
  ctx.lineTo(-2 * scale, -3 * scale);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
  ctx.restore();
}

interface MinimapWidgetProps {
  telemetry: HudTelemetry;
  waypoint: MapWaypoint | null;
  onExpand: () => void;
}

export const MinimapWidget: React.FC<MinimapWidgetProps> = ({
  telemetry,
  waypoint,
  onExpand,
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const size = canvas.width;
    const half = size * 0.5;
    const viewWorldRadius = 115; // meters visible from player center to edge
    const pxPerMeter = half / viewWorldRadius;

    ctx.clearRect(0, 0, size, size);
    ctx.fillStyle = '#0f2d42';
    ctx.fillRect(0, 0, size, size);

    const base = getTerrainBaseCanvas();
    const basePxPerMeter = BASE_MAP_RES / WORLD_CONFIG.terrainSize;
    const playerBaseX = (telemetry.coords.x + HALF_SIZE) * basePxPerMeter;
    const playerBaseY = (telemetry.coords.z + HALF_SIZE) * basePxPerMeter;

    // Draw zoomed terrain centered on player (north-up)
    const drawScale = pxPerMeter / basePxPerMeter;
    ctx.save();
    ctx.translate(half - playerBaseX * drawScale, half - playerBaseY * drawScale);
    ctx.scale(drawScale, drawScale);
    ctx.drawImage(base, 0, 0);
    ctx.restore();

    // Subtle grid cross
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.08)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(half, 0);
    ctx.lineTo(half, size);
    ctx.moveTo(0, half);
    ctx.lineTo(size, half);
    ctx.stroke();

    // Nearby location dots
    for (const loc of MAP_LOCATIONS) {
      const mx = half + (loc.x - telemetry.coords.x) * pxPerMeter;
      const my = half + (loc.z - telemetry.coords.z) * pxPerMeter;
      if (mx < -10 || mx > size + 10 || my < -10 || my > size + 10) continue;
      ctx.fillStyle = 'rgba(248, 250, 252, 0.85)';
      ctx.beginPath();
      ctx.arc(mx, my, 2.2, 0, Math.PI * 2);
      ctx.fill();
    }

    // Allies shown clearly; enemies remain unrevealed for fair tactical play
    for (const ent of telemetry.mapEntities) {
      if (!ent.alive || !ent.isAlly) continue;
      const mx = half + (ent.x - telemetry.coords.x) * pxPerMeter;
      const my = half + (ent.z - telemetry.coords.z) * pxPerMeter;
      const clampedX = Math.max(8, Math.min(size - 8, mx));
      const clampedY = Math.max(8, Math.min(size - 8, my));
      ctx.fillStyle = '#34d399';
      ctx.strokeStyle = '#06281e';
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.arc(clampedX, clampedY, 3.8, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    }

    // Waypoint marker (clamped to border arrow if out of radar range)
    if (waypoint) {
      const dx = (waypoint.x - telemetry.coords.x) * pxPerMeter;
      const dy = (waypoint.z - telemetry.coords.z) * pxPerMeter;
      const distPx = Math.hypot(dx, dy);
      const maxEdge = half - 8;
      const wx = distPx > maxEdge ? half + (dx / distPx) * maxEdge : half + dx;
      const wy = distPx > maxEdge ? half + (dy / distPx) * maxEdge : half + dy;

      ctx.strokeStyle = 'rgba(56, 189, 248, 0.55)';
      ctx.lineWidth = 1.2;
      ctx.setLineDash([4, 3]);
      ctx.beginPath();
      ctx.moveTo(half, half);
      ctx.lineTo(wx, wy);
      ctx.stroke();
      ctx.setLineDash([]);

      ctx.fillStyle = '#38bdf8';
      ctx.strokeStyle = '#0b1015';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.arc(wx, wy, 4.4, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    }

    // Flight route & live transport aircraft
    drawAircraftOverlay(
      ctx,
      (wx, wz) => ({
        x: half + (wx - telemetry.coords.x) * pxPerMeter,
        y: half + (wz - telemetry.coords.z) * pxPerMeter,
      }),
      telemetry.aircraft,
      0.75
    );

    // Player arrow
    drawPlayerArrow(ctx, half, half, telemetry.headingDeg, 0.9);
  }, [
    telemetry.coords.x,
    telemetry.coords.z,
    telemetry.headingDeg,
    telemetry.mapEntities,
    telemetry.aircraft,
    waypoint,
  ]);

  return (
    <button
      type="button"
      onClick={(e) => {
        e.stopPropagation();
        onExpand();
      }}
      aria-label="Open full-screen map"
      title="Open Map (M)"
      className="relative w-[108px] h-[108px] sm:w-[132px] sm:h-[132px] rounded-xl overflow-hidden border border-white/25 bg-[#0e1318] shadow-lg cursor-pointer pointer-events-auto shrink-0"
    >
      <canvas ref={canvasRef} width={160} height={160} className="w-full h-full block" />
      <span className="absolute top-1 left-1/2 -translate-x-1/2 px-1 rounded bg-[#0e1318]/90 text-[9px] font-bold text-amber-300 leading-tight">
        N
      </span>
      <span className="absolute bottom-1 inset-x-1 px-1.5 py-0.5 rounded bg-[#0e1318]/90 text-[9px] font-semibold text-slate-100 truncate text-center leading-tight">
        {telemetry.locationName}
      </span>
    </button>
  );
};

interface FullScreenMapModalProps {
  open: boolean;
  telemetry: HudTelemetry;
  waypoint: MapWaypoint | null;
  onSetWaypoint: (wp: MapWaypoint | null) => void;
  onClose: () => void;
}

export const FullScreenMapModal: React.FC<FullScreenMapModalProps> = ({
  open,
  telemetry,
  waypoint,
  onSetWaypoint,
  onClose,
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const containerRef = useRef<HTMLDivElement | null>(null);

  const [zoom, setZoom] = useState(1.15);
  const [pan, setPan] = useState({ x: 0, z: 0 });
  const [selectedLoc, setSelectedLoc] = useState<MapLocationDef | null>(null);

  const dragRef = useRef<{
    active: boolean;
    moved: boolean;
    startX: number;
    startY: number;
    origPanX: number;
    origPanZ: number;
  }>({ active: false, moved: false, startX: 0, startY: 0, origPanX: 0, origPanZ: 0 });
  const activePointers = useRef(new Map<number, { x: number; y: number }>());
  const pinchStartRef = useRef<{ dist: number; zoom: number } | null>(null);

  const [canvasSize, setCanvasSize] = useState({ w: 640, h: 480 });

  useEffect(() => {
    if (!open) return;
    const updateSize = () => {
      const el = containerRef.current;
      if (!el) return;
      setCanvasSize({
        w: Math.max(260, el.clientWidth),
        h: Math.max(240, el.clientHeight),
      });
    };
    updateSize();
    window.addEventListener('resize', updateSize);
    return () => window.removeEventListener('resize', updateSize);
  }, [open]);

  const baseScale = useMemo(() => {
    return (Math.min(canvasSize.w, canvasSize.h) / WORLD_CONFIG.terrainSize) * 0.96;
  }, [canvasSize.w, canvasSize.h]);

  const pxPerMeter = baseScale * zoom;

  const screenToWorld = (clientX: number, clientY: number): { x: number; z: number } => {
    const canvas = canvasRef.current;
    if (!canvas) return { x: 0, z: 0 };
    const rect = canvas.getBoundingClientRect();
    const sx = clientX - rect.left;
    const sy = clientY - rect.top;
    return {
      x: pan.x + (sx - canvasSize.w * 0.5) / pxPerMeter,
      z: pan.z + (sy - canvasSize.h * 0.5) / pxPerMeter,
    };
  };

  useEffect(() => {
    if (!open) return;
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const w = canvasSize.w;
    const h = canvasSize.h;
    ctx.clearRect(0, 0, w, h);
    ctx.fillStyle = '#0f2d42';
    ctx.fillRect(0, 0, w, h);

    const base = getTerrainBaseCanvas();
    const worldToScreen = (wx: number, wz: number) => ({
      x: w * 0.5 + (wx - pan.x) * pxPerMeter,
      y: h * 0.5 + (wz - pan.z) * pxPerMeter,
    });

    const topLeft = worldToScreen(-HALF_SIZE, -HALF_SIZE);
    const drawSize = WORLD_CONFIG.terrainSize * pxPerMeter;
    ctx.drawImage(base, topLeft.x, topLeft.y, drawSize, drawSize);

    // Subtle 100m tactical grid overlay
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.09)';
    ctx.lineWidth = 1;
    for (let g = -300; g <= 300; g += 100) {
      const gx = worldToScreen(g, 0).x;
      ctx.beginPath();
      ctx.moveTo(gx, 0);
      ctx.lineTo(gx, h);
      ctx.stroke();

      const gy = worldToScreen(0, g).y;
      ctx.beginPath();
      ctx.moveTo(0, gy);
      ctx.lineTo(w, gy);
      ctx.stroke();
    }

    // Named locations with labels
    for (const loc of MAP_LOCATIONS) {
      const p = worldToScreen(loc.x, loc.z);
      const isSelected = selectedLoc?.id === loc.id;
      ctx.fillStyle = isSelected ? '#fbbf24' : '#f8fafc';
      ctx.strokeStyle = '#0b1015';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(p.x, p.y, isSelected ? 5 : 3.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      ctx.font = isSelected
        ? '700 12px "Plus Jakarta Sans", sans-serif'
        : '600 11px "Plus Jakarta Sans", sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'bottom';
      ctx.strokeStyle = 'rgba(11, 16, 21, 0.92)';
      ctx.lineWidth = 3.2;
      ctx.strokeText(loc.name, p.x, p.y - 7);
      ctx.fillStyle = isSelected ? '#fde68a' : '#f8fafc';
      ctx.fillText(loc.name, p.x, p.y - 7);
    }

    // Allies
    for (const ent of telemetry.mapEntities) {
      if (!ent.alive || !ent.isAlly) continue;
      const p = worldToScreen(ent.x, ent.z);
      ctx.fillStyle = '#34d399';
      ctx.strokeStyle = '#06281e';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(p.x, p.y, 5.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    }

    // Waypoint line + pin
    if (waypoint) {
      const pp = worldToScreen(telemetry.coords.x, telemetry.coords.z);
      const wp = worldToScreen(waypoint.x, waypoint.z);
      ctx.strokeStyle = 'rgba(56, 189, 248, 0.8)';
      ctx.lineWidth = 1.6;
      ctx.setLineDash([6, 4]);
      ctx.beginPath();
      ctx.moveTo(pp.x, pp.y);
      ctx.lineTo(wp.x, wp.y);
      ctx.stroke();
      ctx.setLineDash([]);

      ctx.fillStyle = '#38bdf8';
      ctx.strokeStyle = '#0b1015';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(wp.x, wp.y, 6.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    }

    // Flight route & live transport aircraft
    drawAircraftOverlay(ctx, worldToScreen, telemetry.aircraft, 1.05);

    // Player chevron
    const playerPt = worldToScreen(telemetry.coords.x, telemetry.coords.z);
    drawPlayerArrow(ctx, playerPt.x, playerPt.y, telemetry.headingDeg, 1.25);
  }, [
    open,
    canvasSize,
    pan,
    pxPerMeter,
    selectedLoc,
    telemetry.coords.x,
    telemetry.coords.z,
    telemetry.headingDeg,
    telemetry.mapEntities,
    telemetry.aircraft,
    waypoint,
  ]);

  if (!open) return null;

  const clampPan = (nx: number, nz: number) => ({
    x: Math.max(-HALF_SIZE, Math.min(HALF_SIZE, nx)),
    z: Math.max(-HALF_SIZE, Math.min(HALF_SIZE, nz)),
  });

  const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    e.currentTarget.setPointerCapture(e.pointerId);
    activePointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });

    if (activePointers.current.size === 2) {
      const pts = Array.from(activePointers.current.values());
      const dist = Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y);
      pinchStartRef.current = { dist, zoom };
      dragRef.current.active = false;
      return;
    }

    dragRef.current = {
      active: true,
      moved: false,
      startX: e.clientX,
      startY: e.clientY,
      origPanX: pan.x,
      origPanZ: pan.z,
    };
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!activePointers.current.has(e.pointerId)) return;
    activePointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });

    if (activePointers.current.size === 2 && pinchStartRef.current) {
      const pts = Array.from(activePointers.current.values());
      const dist = Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y);
      if (pinchStartRef.current.dist > 10) {
        const nextZoom = Math.max(
          0.9,
          Math.min(4.2, pinchStartRef.current.zoom * (dist / pinchStartRef.current.dist))
        );
        setZoom(nextZoom);
      }
      return;
    }

    if (!dragRef.current.active) return;
    const dx = e.clientX - dragRef.current.startX;
    const dy = e.clientY - dragRef.current.startY;
    if (Math.hypot(dx, dy) > 6) {
      dragRef.current.moved = true;
    }
    setPan(clampPan(dragRef.current.origPanX - dx / pxPerMeter, dragRef.current.origPanZ - dy / pxPerMeter));
  };

  const handlePointerUp = (e: React.PointerEvent<HTMLCanvasElement>) => {
    activePointers.current.delete(e.pointerId);
    if (activePointers.current.size < 2) {
      pinchStartRef.current = null;
    }

    if (dragRef.current.active && !dragRef.current.moved) {
      const worldPt = screenToWorld(e.clientX, e.clientY);
      const hitLoc = MAP_LOCATIONS.find(
        (loc) => Math.hypot(loc.x - worldPt.x, loc.z - worldPt.z) < 22
      );
      if (hitLoc) {
        setSelectedLoc(hitLoc);
      } else {
        setSelectedLoc(null);
      }
      onSetWaypoint({
        x: Math.round(worldPt.x),
        z: Math.round(worldPt.z),
        label: hitLoc?.name,
      });
    }
    dragRef.current.active = false;
  };

  const handleWheel = (e: React.WheelEvent<HTMLCanvasElement>) => {
    const factor = e.deltaY < 0 ? 1.15 : 0.87;
    setZoom((z) => Math.max(0.9, Math.min(4.2, z * factor)));
  };

  const wpDist = waypoint
    ? Math.round(Math.hypot(waypoint.x - telemetry.coords.x, waypoint.z - telemetry.coords.z))
    : null;

  return (
    <div className="fixed inset-0 z-30 bg-[#0b1015]/96 flex flex-col pointer-events-auto">
      {/* Header Bar */}
      <div className="flex items-center justify-between gap-2 px-3 sm:px-5 py-2.5 border-b border-white/12 bg-[#0e1318]">
        <div className="flex items-center gap-2.5 min-w-0">
          <Compass className="w-5 h-5 text-amber-400 shrink-0" />
          <div className="min-w-0">
            <h2 className="font-display text-lg sm:text-xl font-bold text-slate-50 leading-none truncate">
              Suncrest Island Map
            </h2>
            <p className="text-[11px] text-slate-300 font-mono-tabular mt-0.5 truncate">
              {telemetry.flightPhase === 'aircraft'
                ? 'Aboard C-48 · Tap any POI to mark your drop zone'
                : `${telemetry.locationName} · ${telemetry.coords.x}, ${telemetry.coords.z}`}
              {wpDist !== null ? ` · Waypoint ${wpDist}m` : telemetry.flightPhase === 'aircraft' ? '' : ' · Tap map to mark waypoint'}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          {waypoint && (
            <button
              type="button"
              onClick={() => onSetWaypoint(null)}
              className="min-h-[38px] px-2.5 rounded-lg bg-[#19222d] hover:bg-[#233040] border border-white/12 text-xs font-semibold text-sky-300 cursor-pointer flex items-center gap-1"
            >
              <MapPin className="w-3.5 h-3.5" />
              <span>Clear Pin</span>
            </button>
          )}
          <button
            type="button"
            onClick={() => {
              setPan({ x: telemetry.coords.x, z: telemetry.coords.z });
              setZoom(1.6);
            }}
            className="min-w-[38px] min-h-[38px] rounded-lg bg-[#19222d] hover:bg-[#233040] border border-white/12 text-slate-200 flex items-center justify-center cursor-pointer"
            title="Center on player"
            aria-label="Center map on player"
          >
            <RotateCcw className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={() => setZoom((z) => Math.max(0.9, z / 1.25))}
            className="min-w-[38px] min-h-[38px] rounded-lg bg-[#19222d] hover:bg-[#233040] border border-white/12 text-slate-200 flex items-center justify-center cursor-pointer"
            aria-label="Zoom out"
          >
            <Minus className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={() => setZoom((z) => Math.min(4.2, z * 1.25))}
            className="min-w-[38px] min-h-[38px] rounded-lg bg-[#19222d] hover:bg-[#233040] border border-white/12 text-slate-200 flex items-center justify-center cursor-pointer"
            aria-label="Zoom in"
          >
            <Plus className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close map"
            className="min-w-[40px] min-h-[40px] rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-950 flex items-center justify-center cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>
      </div>

      {/* Main Canvas + Quick Region Strip */}
      <div className="flex-1 flex flex-col sm:flex-row min-h-0">
        <div ref={containerRef} className="relative flex-1 min-h-0 touch-none overflow-hidden">
          <canvas
            ref={canvasRef}
            width={canvasSize.w}
            height={canvasSize.h}
            onPointerDown={handlePointerDown}
            onPointerMove={handlePointerMove}
            onPointerUp={handlePointerUp}
            onPointerCancel={handlePointerUp}
            onWheel={handleWheel}
            className="w-full h-full block cursor-crosshair"
          />

          {/* Compact Elevation / Key Legend */}
          <div className="absolute left-3 bottom-3 px-2.5 py-1.5 rounded-lg bg-[#0e1318]/90 border border-white/12 flex flex-wrap items-center gap-x-3 gap-y-1 text-[10px] text-slate-200 pointer-events-none">
            <span className="flex items-center gap-1">
              <span className="w-2.5 h-2.5 rounded-sm bg-[#2c333b] border border-white/25 inline-block" />
              Road
            </span>
            <span className="flex items-center gap-1">
              <span className="w-2.5 h-2.5 rounded-sm bg-[#d6c8ad] inline-block" />
              Building
            </span>
            <span className="flex items-center gap-1">
              <span className="w-2.5 h-2.5 rounded-sm bg-[#2a7e9e] inline-block" />
              River / Sea
            </span>
            <span className="flex items-center gap-1">
              <span className="w-2.5 h-2.5 rounded-full bg-[#38bdf8] inline-block" />
              Pin
            </span>
            <span className="flex items-center gap-1">
              <span className="w-2.5 h-2.5 rounded-full bg-[#34d399] inline-block" />
              Ally
            </span>
            <span className="flex items-center gap-1">
              <span className="w-3 h-[2px] border-t-2 border-dashed border-amber-400 inline-block" />
              Flight Path
            </span>
          </div>
        </div>

        {/* Named Regions List (horizontal strip on mobile landscape bottom, right column on wide) */}
        <aside className="sm:w-[224px] border-t sm:border-t-0 sm:border-l border-white/12 bg-[#0e1318] p-2 overflow-x-auto sm:overflow-y-auto flex sm:flex-col gap-1.5 shrink-0">
          {MAP_LOCATIONS.map((loc) => {
            const active = selectedLoc?.id === loc.id;
            return (
              <button
                key={loc.id}
                type="button"
                onClick={() => {
                  setSelectedLoc(loc);
                  setPan({ x: loc.x, z: loc.z });
                  setZoom(2.1);
                }}
                className={`text-left px-2.5 py-2 rounded-lg border transition-colors cursor-pointer shrink-0 sm:w-full ${
                  active
                    ? 'bg-[#1a2430] border-amber-400/70 text-amber-200'
                    : 'bg-[#121922] hover:bg-[#19222d] border-white/10 text-slate-100'
                }`}
              >
                <div className="text-xs font-semibold whitespace-nowrap">{loc.name}</div>
                <div className="text-[10px] text-slate-400 whitespace-nowrap">
                  {loc.regionLabel}
                </div>
              </button>
            );
          })}
        </aside>
      </div>
    </div>
  );
};
