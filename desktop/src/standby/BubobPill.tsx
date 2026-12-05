import React, { useEffect, useRef, useState } from 'react';
import type { EyeStyle } from '../../shared/types';
import type { FaceMood } from '../notch/activity';
import { NotchFace } from '../notch/NotchFace';

interface BubobPillProps {
  mood: FaceMood;
  bobbing: boolean;
  eyeStyle: EyeStyle;
  speakingLevel?: number;
  /** Face width in rem; the pill grows around it. */
  faceRem: number;
  /** 'hero' = free-floating rounded pill, 'notch' = hangs from the top edge. */
  variant: 'hero' | 'notch';
  /** Follow the pointer (disabled for static previews). */
  track: boolean;
  onPoke?: () => void;
  className?: string;
}

/**
 * Bubob as he lives in the notch: a pure-black pill with two soft eyes.
 * The eyes drift toward the pointer with an eased follow (slower than the notch),
 * and wander back to center when the room goes quiet.
 */
export const BubobPill: React.FC<BubobPillProps> = ({
  mood,
  bobbing,
  eyeStyle,
  speakingLevel = 0,
  faceRem,
  variant,
  track,
  onPoke,
  className = '',
}) => {
  const ref = useRef<HTMLDivElement>(null);
  const [look, setLook] = useState({ x: 0, y: 0 });

  useEffect(() => {
    if (!track) return;
    const target = { x: 0, y: 0 };
    const cur = { x: 0, y: 0 };
    let raf = 0;
    let idle = 0;
    const step = () => {
      cur.x += (target.x - cur.x) * 0.07;
      cur.y += (target.y - cur.y) * 0.07;
      setLook({ x: cur.x, y: cur.y });
      raf = Math.abs(target.x - cur.x) + Math.abs(target.y - cur.y) > 0.004 ? requestAnimationFrame(step) : 0;
    };
    const kick = () => {
      if (!raf) raf = requestAnimationFrame(step);
    };
    const onMove = (e: MouseEvent) => {
      const r = ref.current?.getBoundingClientRect();
      if (!r) return;
      const cx = r.left + r.width / 2;
      const cy = r.top + r.height / 2;
      target.x = Math.max(-1, Math.min(1, (e.clientX - cx) / (window.innerWidth * 0.42)));
      target.y = Math.max(-1, Math.min(1, (e.clientY - cy) / (window.innerHeight * 0.42)));
      kick();
      window.clearTimeout(idle);
      idle = window.setTimeout(() => {
        target.x = 0;
        target.y = 0;
        kick();
      }, 6000);
    };
    window.addEventListener('mousemove', onMove, { passive: true });
    return () => {
      window.removeEventListener('mousemove', onMove);
      window.clearTimeout(idle);
      if (raf) cancelAnimationFrame(raf);
    };
  }, [track]);

  const shape =
    variant === 'hero'
      ? 'rounded-full ring-1 ring-inset ring-white/[0.07] shadow-[0_2.5rem_5.5rem_-1.75rem_rgba(0,0,0,0.95)]'
      : 'rounded-b-[1.4rem] shadow-[0_1rem_2.5rem_-1rem_rgba(0,0,0,0.9)]';

  return (
    <div
      ref={ref}
      onClick={onPoke}
      role={onPoke ? 'button' : undefined}
      aria-label={onPoke ? 'Poke Bubob' : undefined}
      className={`bg-black flex items-center justify-center ${shape} ${
        onPoke ? 'cursor-pointer active:scale-[0.97] transition-transform duration-200' : ''
      } ${className}`}
      style={
        variant === 'hero'
          ? { width: `${faceRem * 1.66}rem`, height: `${faceRem * 0.66}rem` }
          : // extends 0.75rem above the top edge so pixel-shift never opens a gap
            { width: `${faceRem * 2.1}rem`, height: `${faceRem * 0.66 + 0.75}rem`, paddingTop: '0.75rem' }
      }
    >
      {/* NotchFace sizes itself in px; CSS width/height override the SVG attributes so it follows rem scaling. */}
      <div style={{ width: `${faceRem}rem`, height: `${(faceRem * 20) / 44}rem` }} className="flex">
        <NotchFace
          width={faceRem * 16}
          mood={mood}
          lookX={look.x}
          lookY={look.y}
          bobbing={bobbing}
          eyeStyle={eyeStyle}
          speakingLevel={speakingLevel}
          className="w-full h-full"
        />
      </div>
    </div>
  );
};
