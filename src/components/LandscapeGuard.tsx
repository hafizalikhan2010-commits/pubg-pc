import React, { useEffect, useState } from 'react';
import { RotateCw } from 'lucide-react';

export const LandscapeGuard: React.FC = () => {
  const [isPortraitMobile, setIsPortraitMobile] = useState(false);
  const [dismissed, setDismissed] = useState(false);

  useEffect(() => {
    const check = () => {
      const portrait = window.innerHeight > window.innerWidth && window.innerWidth < 640;
      setIsPortraitMobile(portrait);
      if (!portrait) setDismissed(false);
    };
    check();
    window.addEventListener('resize', check);
    return () => window.removeEventListener('resize', check);
  }, []);

  if (!isPortraitMobile || dismissed) return null;

  return (
    <div className="fixed inset-0 z-50 bg-[#0b1015]/95 flex flex-col items-center justify-center p-6 text-center gap-4">
      <RotateCw className="w-10 h-10 text-amber-400" />
      <div className="max-w-xs flex flex-col gap-1.5">
        <h2 className="font-display text-2xl font-bold text-slate-50">
          Rotate to Landscape
        </h2>
        <p className="text-sm text-slate-300">
          Suncrest Royale is designed for horizontal multi-touch play on mobile devices.
        </p>
      </div>
      <button
        type="button"
        onClick={() => setDismissed(true)}
        className="min-h-[44px] px-5 rounded-lg bg-[#19222d] border border-white/15 text-xs font-medium text-slate-200 cursor-pointer"
      >
        Continue in Portrait
      </button>
    </div>
  );
};
