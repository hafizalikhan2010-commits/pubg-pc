import React, { useEffect } from 'react';
import { Volume2, VolumeX } from 'lucide-react';
import type {
  BotConfig,
  BotDifficulty,
  BotTeamMode,
  ControlScheme,
  GraphicsQuality,
  PerspectiveMode,
  PlatformType,
} from '../../shared/types.ts';

interface TitleScreenProps {
  callsign: string;
  onCallsignChange: (value: string) => void;
  graphicsQuality: GraphicsQuality;
  onGraphicsChange: (q: GraphicsQuality) => void;
  perspective: PerspectiveMode;
  onPerspectiveChange: (p: PerspectiveMode) => void;
  controlScheme: ControlScheme;
  onControlSchemeChange: (c: ControlScheme) => void;
  botConfig: BotConfig;
  onBotConfigChange: (config: BotConfig) => void;
  detectedPlatform: PlatformType;
  muted: boolean;
  onToggleMute: () => void;
  onEnterWorld: () => void;
  joining: boolean;
}

export const TitleScreen: React.FC<TitleScreenProps> = ({
  callsign,
  onCallsignChange,
  graphicsQuality,
  onGraphicsChange,
  perspective,
  onPerspectiveChange,
  controlScheme,
  onControlSchemeChange,
  botConfig,
  onBotConfigChange,
  detectedPlatform,
  muted,
  onToggleMute,
  onEnterWorld,
  joining,
}) => {
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement) {
        if (e.key === 'Enter') onEnterWorld();
        return;
      }
      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        onEnterWorld();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onEnterWorld]);

  return (
    <div className="fixed inset-0 z-20 flex items-center justify-between px-4 sm:px-8 lg:px-14 py-2.5 bg-gradient-to-r from-[#0b1015]/90 via-[#0b1015]/60 to-transparent pointer-events-auto">
      {/* Left tactical deployment panel - fits comfortably in 360px mobile landscape & 1440px desktop */}
      <div className="w-full max-w-[460px] flex flex-col gap-2.5 sm:gap-3">
        {/* Bespoke inline SVG Suncrest Royale crest & wordmark */}
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <svg
              width="36"
              height="36"
              viewBox="0 0 40 40"
              fill="none"
              xmlns="http://www.w3.org/2000/svg"
              aria-hidden="true"
              className="shrink-0"
            >
              <polygon
                points="20,2 37,11 37,29 20,38 3,29 3,11"
                stroke="#F59E0B"
                strokeWidth="2.2"
                fill="#121820"
              />
              <path
                d="M11 24L16.5 15L21 21L24.5 16.5L29 24H11Z"
                fill="#F59E0B"
              />
              <circle cx="20" cy="11" r="2.2" fill="#FDE68A" />
            </svg>
            <div>
              <h1 className="font-display text-2xl sm:text-4xl font-bold tracking-wide text-slate-50 leading-none">
                Suncrest Royale
              </h1>
              <p className="text-[11px] sm:text-xs text-slate-300 mt-0.5">
                {detectedPlatform === 'android' ? 'Mobile Touch' : 'Desktop'} · AI Combat Grounds
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onToggleMute}
            aria-label={muted ? 'Unmute audio' : 'Mute audio'}
            className="min-w-[44px] min-h-[44px] flex items-center justify-center rounded-lg bg-[#161e27]/90 border border-white/15 text-slate-200 hover:bg-[#1f2935] transition-colors cursor-pointer"
          >
            {muted ? <VolumeX className="w-5 h-5" /> : <Volume2 className="w-5 h-5" />}
          </button>
        </div>

        {/* Callsign + Settings compact surface */}
        <div className="bg-[#111820]/92 border border-white/12 rounded-xl p-3 sm:p-3.5 flex flex-col gap-2.5">
          <div className="grid grid-cols-2 gap-2">
            <label className="flex flex-col gap-1">
              <span className="text-[11px] font-medium text-slate-300">Callsign</span>
              <input
                type="text"
                maxLength={16}
                value={callsign}
                onChange={(e) => onCallsignChange(e.target.value)}
                placeholder="Survivor"
                className="h-9 px-2.5 rounded-lg bg-[#0b1015] border border-white/15 text-xs sm:text-sm text-slate-100 focus:outline-none focus:border-amber-400"
              />
            </label>

            <div className="flex flex-col gap-1">
              <span className="text-[11px] font-medium text-slate-300">Camera</span>
              <div className="grid grid-cols-2 gap-1 p-0.5 rounded-lg bg-[#0b1015] border border-white/10">
                {(['tpp', 'fpp'] as PerspectiveMode[]).map((mode) => (
                  <button
                    key={mode}
                    type="button"
                    onClick={() => onPerspectiveChange(mode)}
                    className={`h-8 rounded-md text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer ${
                      perspective === mode
                        ? 'bg-amber-500 text-slate-950'
                        : 'text-slate-300 hover:text-white'
                    }`}
                  >
                    {mode.toUpperCase()}
                  </button>
                ))}
              </div>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-2">
            <div className="flex flex-col gap-1">
              <span className="text-[11px] font-medium text-slate-300">Graphics</span>
              <div className="grid grid-cols-3 gap-1 p-0.5 rounded-lg bg-[#0b1015] border border-white/10">
                {(['low', 'medium', 'high'] as GraphicsQuality[]).map((q) => (
                  <button
                    key={q}
                    type="button"
                    onClick={() => onGraphicsChange(q)}
                    className={`h-7 rounded-md text-[11px] font-medium capitalize transition-colors whitespace-nowrap cursor-pointer ${
                      graphicsQuality === q
                        ? 'bg-slate-200 text-slate-950'
                        : 'text-slate-300 hover:text-white'
                    }`}
                  >
                    {q}
                  </button>
                ))}
              </div>
            </div>

            <div className="flex flex-col gap-1">
              <span className="text-[11px] font-medium text-slate-300">Controls</span>
              <div className="grid grid-cols-3 gap-1 p-0.5 rounded-lg bg-[#0b1015] border border-white/10">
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
                    className={`h-7 rounded-md text-[11px] font-medium transition-colors whitespace-nowrap cursor-pointer ${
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

          {/* AI Bots Configuration */}
          <div className="grid grid-cols-3 gap-2">
            <div className="flex flex-col gap-1">
              <span className="text-[11px] font-medium text-slate-300">Bots</span>
              <div className="grid grid-cols-4 gap-0.5 p-0.5 rounded-lg bg-[#0b1015] border border-white/10">
                {[0, 3, 6, 10].map((count) => (
                  <button
                    key={count}
                    type="button"
                    onClick={() => onBotConfigChange({ ...botConfig, count })}
                    className={`h-7 rounded-md text-[11px] font-mono-tabular font-semibold transition-colors cursor-pointer ${
                      botConfig.count === count
                        ? 'bg-amber-500 text-slate-950'
                        : 'text-slate-300 hover:text-white'
                    }`}
                  >
                    {count}
                  </button>
                ))}
              </div>
            </div>

            <div className="flex flex-col gap-1">
              <span className="text-[11px] font-medium text-slate-300">Difficulty</span>
              <div className="grid grid-cols-3 gap-0.5 p-0.5 rounded-lg bg-[#0b1015] border border-white/10">
                {(['easy', 'normal', 'hard'] as BotDifficulty[]).map((difficulty) => (
                  <button
                    key={difficulty}
                    type="button"
                    onClick={() => onBotConfigChange({ ...botConfig, difficulty })}
                    className={`h-7 rounded-md text-[10px] font-semibold capitalize transition-colors cursor-pointer ${
                      botConfig.difficulty === difficulty
                        ? 'bg-slate-200 text-slate-950'
                        : 'text-slate-300 hover:text-white'
                    }`}
                  >
                    {difficulty === 'normal' ? 'Med' : difficulty}
                  </button>
                ))}
              </div>
            </div>

            <div className="flex flex-col gap-1">
              <span className="text-[11px] font-medium text-slate-300">Teams</span>
              <div className="grid grid-cols-2 gap-0.5 p-0.5 rounded-lg bg-[#0b1015] border border-white/10">
                {(
                  [
                    { id: 'ffa', label: 'FFA' },
                    { id: 'squads', label: 'Squad' },
                  ] as Array<{ id: BotTeamMode; label: string }>
                ).map((mode) => (
                  <button
                    key={mode.id}
                    type="button"
                    onClick={() => onBotConfigChange({ ...botConfig, teamMode: mode.id })}
                    className={`h-7 rounded-md text-[10px] font-semibold transition-colors cursor-pointer ${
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

          <button
            type="button"
            disabled={joining}
            onClick={onEnterWorld}
            className="min-h-[42px] w-full rounded-lg bg-amber-500 hover:bg-amber-400 active:scale-[0.99] text-slate-950 font-semibold text-sm tracking-wide transition-all cursor-pointer disabled:opacity-60"
          >
            {joining ? 'Connecting...' : 'Enter Test Grounds'}
          </button>
        </div>

        {/* Single flat control hint line */}
        <p className="text-xs text-slate-300/90 whitespace-nowrap truncate">
          WASD Move · LMB Fire · RMB Aim · R Reload · 1/2 Switch · B Mode · V Camera · Tab Bag
        </p>
      </div>
    </div>
  );
};
