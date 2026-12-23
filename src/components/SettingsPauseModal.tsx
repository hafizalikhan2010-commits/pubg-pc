import React, { useState } from 'react';
import { Plane, X } from 'lucide-react';
import { FLIGHT_ROUTES } from '../../shared/flightSystem.ts';
import type {
  BotConfig,
  BotDifficulty,
  BotTeamMode,
  ControlScheme,
  GraphicsQuality,
  PerspectiveMode,
  TimeOfDayMode,
  WeatherMode,
} from '../../shared/types.ts';

interface SettingsPauseModalProps {
  open: boolean;
  graphicsQuality: GraphicsQuality;
  onGraphicsChange: (q: GraphicsQuality) => void;
  perspective: PerspectiveMode;
  onPerspectiveChange: (p: PerspectiveMode) => void;
  controlScheme: ControlScheme;
  onControlSchemeChange: (c: ControlScheme) => void;
  sensitivity: number;
  onSensitivityChange: (val: number) => void;
  volume: number;
  onVolumeChange: (val: number) => void;
  botConfig: BotConfig;
  onBotConfigChange: (config: BotConfig) => void;
  timeOfDay: TimeOfDayMode;
  onTimeOfDayChange: (mode: TimeOfDayMode) => void;
  weather: WeatherMode;
  onWeatherChange: (mode: WeatherMode) => void;
  autoCycle: boolean;
  onAutoCycleChange: (enabled: boolean) => void;
  onStartDrop: (routeIndex: number) => void;
  onResume: () => void;
  onLeaveWorld: () => void;
}

export const SettingsPauseModal: React.FC<SettingsPauseModalProps> = ({
  open,
  graphicsQuality,
  onGraphicsChange,
  perspective,
  onPerspectiveChange,
  controlScheme,
  onControlSchemeChange,
  sensitivity,
  onSensitivityChange,
  volume,
  onVolumeChange,
  botConfig,
  onBotConfigChange,
  timeOfDay,
  onTimeOfDayChange,
  weather,
  onWeatherChange,
  autoCycle,
  onAutoCycleChange,
  onStartDrop,
  onResume,
  onLeaveWorld,
}) => {
  const [selectedRoute, setSelectedRoute] = useState(0);
  if (!open) return null;

  return (
    <div className="fixed inset-0 z-30 flex items-center justify-center p-4 bg-black/70 pointer-events-auto">
      <div className="w-full max-w-md rounded-2xl bg-[#111820] border border-white/15 p-4 sm:p-5 flex flex-col gap-3 shadow-2xl max-h-[92vh] overflow-y-auto">
        <div className="flex items-center justify-between">
          <h2 className="font-display text-2xl font-bold text-slate-50 tracking-wide">
            Match Settings
          </h2>
          <button
            type="button"
            onClick={onResume}
            aria-label="Close settings"
            className="min-w-[44px] min-h-[44px] rounded-lg bg-[#19222d] hover:bg-[#222e3c] flex items-center justify-center text-slate-200 cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Graphics Quality */}
        <div className="flex flex-col gap-1.5">
          <span className="text-xs font-medium text-slate-300">Graphics Quality</span>
          <div className="grid grid-cols-3 gap-1.5 p-1 rounded-lg bg-[#0b1015] border border-white/10">
            {(['low', 'high', 'ultra'] as GraphicsQuality[]).map((q) => (
              <button
                key={q}
                type="button"
                onClick={() => onGraphicsChange(q)}
                className={`min-h-[36px] rounded-md text-xs font-semibold capitalize transition-colors cursor-pointer ${
                  graphicsQuality === q
                    ? 'bg-amber-500 text-slate-950'
                    : 'text-slate-300 hover:text-white'
                }`}
              >
                {q}
              </button>
            ))}
          </div>
        </div>

        {/* Camera Perspective & Controls */}
        <div className="grid grid-cols-2 gap-3">
          <div className="flex flex-col gap-1.5">
            <span className="text-xs font-medium text-slate-300">Camera</span>
            <div className="grid grid-cols-2 gap-1 p-1 rounded-lg bg-[#0b1015] border border-white/10">
              {(['tpp', 'fpp'] as PerspectiveMode[]).map((mode) => (
                <button
                  key={mode}
                  type="button"
                  onClick={() => onPerspectiveChange(mode)}
                  className={`min-h-[36px] rounded-md text-xs font-semibold transition-colors cursor-pointer ${
                    perspective === mode
                      ? 'bg-slate-200 text-slate-950'
                      : 'text-slate-300 hover:text-white'
                  }`}
                >
                  {mode.toUpperCase()}
                </button>
              ))}
            </div>
          </div>

          <div className="flex flex-col gap-1.5">
            <span className="text-xs font-medium text-slate-300">Controls</span>
            <div className="grid grid-cols-3 gap-1 p-1 rounded-lg bg-[#0b1015] border border-white/10">
              {(
                [
                  { id: 'auto', label: 'Auto' },
                  { id: 'touch', label: 'Touch' },
                  { id: 'desktop', label: 'PC' },
                ] as const
              ).map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => onControlSchemeChange(item.id)}
                  className={`min-h-[36px] rounded-md text-xs font-medium transition-colors cursor-pointer ${
                    controlScheme === item.id
                      ? 'bg-slate-200 text-slate-950'
                      : 'text-slate-300 hover:text-white'
                  }`}
                >
                  {item.label}
                </button>
              ))}
            </div>
          </div>
        </div>

        {/* Environment: Time of Day & Weather */}
        <div className="flex flex-col gap-2">
          <div className="flex items-center justify-between text-xs">
            <span className="font-medium text-slate-300">Time of Day</span>
            <button
              type="button"
              onClick={() => onAutoCycleChange(!autoCycle)}
              className={`px-2 py-0.5 rounded text-[11px] font-semibold border cursor-pointer transition-colors ${
                autoCycle
                  ? 'bg-amber-500 text-slate-950 border-amber-300'
                  : 'bg-[#0b1015] text-slate-300 border-white/15 hover:text-white'
              }`}
            >
              Auto Cycle: {autoCycle ? 'On' : 'Off'}
            </button>
          </div>
          <div className="grid grid-cols-4 gap-1 p-1 rounded-lg bg-[#0b1015] border border-white/10">
            {(['dawn', 'day', 'sunset', 'night'] as TimeOfDayMode[]).map((mode) => (
              <button
                key={mode}
                type="button"
                onClick={() => onTimeOfDayChange(mode)}
                className={`min-h-[34px] rounded-md text-[11px] font-semibold capitalize transition-colors cursor-pointer ${
                  timeOfDay === mode
                    ? 'bg-amber-500 text-slate-950'
                    : 'text-slate-300 hover:text-white'
                }`}
              >
                {mode}
              </button>
            ))}
          </div>

          <span className="text-xs font-medium text-slate-300">Weather</span>
          <div className="grid grid-cols-4 gap-1 p-1 rounded-lg bg-[#0b1015] border border-white/10">
            {(['clear', 'overcast', 'fog', 'rain'] as WeatherMode[]).map((mode) => (
              <button
                key={mode}
                type="button"
                onClick={() => onWeatherChange(mode)}
                className={`min-h-[34px] rounded-md text-[11px] font-semibold capitalize transition-colors cursor-pointer ${
                  weather === mode
                    ? 'bg-sky-400 text-slate-950'
                    : 'text-slate-300 hover:text-white'
                }`}
              >
                {mode}
              </button>
            ))}
          </div>
        </div>

        {/* AI Bot Controls */}
        <div className="flex flex-col gap-2 pt-0.5">
          <div className="flex items-center justify-between text-xs">
            <span className="font-medium text-slate-300">AI Opponents</span>
            <span className="font-mono-tabular text-amber-400">{botConfig.count} Bots</span>
          </div>
          <input
            type="range"
            min="0"
            max="10"
            step="1"
            value={botConfig.count}
            onChange={(e) =>
              onBotConfigChange({ ...botConfig, count: parseInt(e.target.value, 10) })
            }
            className="w-full accent-amber-500 cursor-pointer"
          />
          <div className="grid grid-cols-2 gap-2.5">
            <div className="grid grid-cols-3 gap-1 p-1 rounded-lg bg-[#0b1015] border border-white/10">
              {(['easy', 'normal', 'hard'] as BotDifficulty[]).map((difficulty) => (
                <button
                  key={difficulty}
                  type="button"
                  onClick={() => onBotConfigChange({ ...botConfig, difficulty })}
                  className={`min-h-[34px] rounded-md text-[11px] font-semibold capitalize transition-colors cursor-pointer ${
                    botConfig.difficulty === difficulty
                      ? 'bg-amber-500 text-slate-950'
                      : 'text-slate-300 hover:text-white'
                  }`}
                >
                  {difficulty}
                </button>
              ))}
            </div>
            <div className="grid grid-cols-2 gap-1 p-1 rounded-lg bg-[#0b1015] border border-white/10">
              {(
                [
                  { id: 'ffa', label: 'Free For All' },
                  { id: 'squads', label: 'Squads' },
                ] as Array<{ id: BotTeamMode; label: string }>
              ).map((mode) => (
                <button
                  key={mode.id}
                  type="button"
                  onClick={() => onBotConfigChange({ ...botConfig, teamMode: mode.id })}
                  className={`min-h-[34px] rounded-md text-[11px] font-semibold transition-colors cursor-pointer ${
                    botConfig.teamMode === mode.id
                      ? 'bg-sky-400 text-slate-950'
                      : 'text-slate-300 hover:text-white'
                  }`}
                >
                  {mode.label}
                </button>
              ))}
            </div>
          </div>
        </div>

        {/* Look Sensitivity */}
        <label className="flex flex-col gap-1">
          <div className="flex items-center justify-between text-xs">
            <span className="font-medium text-slate-300">Look Sensitivity</span>
            <span className="font-mono-tabular text-amber-400">{sensitivity.toFixed(1)}x</span>
          </div>
          <input
            type="range"
            min="0.4"
            max="2.2"
            step="0.1"
            value={sensitivity}
            onChange={(e) => onSensitivityChange(parseFloat(e.target.value))}
            className="w-full accent-amber-500 cursor-pointer"
          />
        </label>

        {/* Master Volume */}
        <label className="flex flex-col gap-1">
          <div className="flex items-center justify-between text-xs">
            <span className="font-medium text-slate-300">Master Volume</span>
            <span className="font-mono-tabular text-amber-400">{Math.round(volume * 100)}%</span>
          </div>
          <input
            type="range"
            min="0"
            max="1"
            step="0.05"
            value={volume}
            onChange={(e) => onVolumeChange(parseFloat(e.target.value))}
            className="w-full accent-amber-500 cursor-pointer"
          />
        </label>

        {/* Aircraft Drop / Re-Drop */}
        <div className="flex flex-col gap-1.5 pt-1 border-t border-white/10">
          <div className="flex items-center justify-between text-xs">
            <span className="font-medium text-slate-300 flex items-center gap-1.5">
              <Plane className="w-3.5 h-3.5 text-amber-400" />
              Aircraft Drop
            </span>
            <span className="text-[11px] text-amber-300 truncate max-w-[180px]">
              {FLIGHT_ROUTES[selectedRoute]?.name}
            </span>
          </div>
          <div className="grid grid-cols-4 gap-1 p-1 rounded-lg bg-[#0b1015] border border-white/10">
            {FLIGHT_ROUTES.map((route, idx) => (
              <button
                key={route.id}
                type="button"
                onClick={() => setSelectedRoute(idx)}
                className={`min-h-[32px] rounded-md text-[10px] font-semibold uppercase transition-colors cursor-pointer ${
                  selectedRoute === idx
                    ? 'bg-amber-500 text-slate-950'
                    : 'text-slate-300 hover:text-white'
                }`}
              >
                {route.id.replace('_', '→')}
              </button>
            ))}
          </div>
          <button
            type="button"
            onClick={() => onStartDrop(selectedRoute)}
            className="min-h-[38px] rounded-lg bg-[#1c2a3a] hover:bg-[#25374b] border border-amber-400/45 text-amber-200 text-xs font-semibold transition-colors cursor-pointer flex items-center justify-center gap-1.5"
          >
            <Plane className="w-3.5 h-3.5" />
            Board C-48 Aircraft (Re-Drop)
          </button>
        </div>

        {/* Actions */}
        <div className="grid grid-cols-2 gap-2.5 pt-1">
          <button
            type="button"
            onClick={onLeaveWorld}
            className="min-h-[42px] rounded-lg bg-[#1d2733] hover:bg-[#273444] text-slate-200 text-sm font-medium transition-colors cursor-pointer"
          >
            Leave World
          </button>
          <button
            type="button"
            onClick={onResume}
            className="min-h-[42px] rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-950 text-sm font-semibold transition-colors cursor-pointer"
          >
            Resume
          </button>
        </div>
      </div>
    </div>
  );
};
