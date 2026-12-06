import React, { useEffect, useState } from 'react';
import { EyeOff } from 'lucide-react';
import { NotchFace } from '../notch/NotchFace';

/** Full-screen privacy curtain (Zenith's Privacy Blur) — shown on every display, lifted with Ctrl+Alt+P. */
export function PrivacyCurtainApp() {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const id = window.setInterval(() => setNow(new Date()), 15_000);
    return () => window.clearInterval(id);
  }, []);

  return (
    <div
      className="w-screen h-screen flex flex-col items-center justify-center gap-8 text-zinc-100 select-none"
      style={{
        background:
          'radial-gradient(80% 60% at 50% 40%, rgba(255,255,255,0.035), transparent 70%), radial-gradient(60% 50% at 50% 110%, color-mix(in srgb, var(--color-orange-500) 10%, transparent), transparent 70%), #050506',
      }}
    >
      <div className="w-[200px] h-[78px] rounded-[39px] bg-black ring-1 ring-inset ring-white/[0.07] flex items-center justify-center">
        <NotchFace mood="sleepy" width={110} />
      </div>
      <div className="text-center">
        <div className="font-display text-[88px] leading-none font-light tracking-[-0.04em] [font-variant-numeric:tabular-nums]">
          {now.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', hour12: false })}
        </div>
        <div className="mt-4 inline-flex items-center gap-2 text-[15px] text-zinc-400">
          <EyeOff className="w-4 h-4" strokeWidth={1.6} /> Screen hidden for privacy
        </div>
      </div>
      <button
        type="button"
        onClick={() => void window.bubob?.setPrivacyBlur(false)}
        className="h-11 px-6 rounded-full bg-white/[0.08] hover:bg-white/[0.13] text-[14px] text-zinc-100 transition-colors"
      >
        Show my screen
      </button>
      <div className="absolute bottom-8 text-[12.5px] text-zinc-600">Ctrl+Alt+P toggles the curtain</div>
    </div>
  );
}
