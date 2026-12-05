import React, { useEffect, useRef, useState } from 'react';
import type { FaceMood } from './activity';

interface NotchFaceProps {
  mood: FaceMood;
  /** Rendered width in px. The face keeps a 44:20 aspect ratio. */
  width?: number;
  /** -1..1 horizontal / vertical gaze offset. */
  lookX?: number;
  lookY?: number;
  /** 0..1 mouth opening while the phone mic is talking through the PC. */
  speakingLevel?: number;
  bobbing?: boolean;
  onPoke?: (e: React.MouseEvent) => void;
  className?: string;
}

const EYE_L = 12;
const EYE_R = 32;
const EYE_Y = 10;
const WHITE = '#f5f5f4';
const TUNGSTEN = '#f97316';

/**
 * Bubob lives inside the notch: two soft pill eyes on pure black.
 * Blinks on an organic random rhythm, glances toward the pointer, and morphs
 * its eye shape per mood with a small spring pop.
 */
export const NotchFace: React.FC<NotchFaceProps> = ({
  mood,
  width = 44,
  lookX = 0,
  lookY = 0,
  speakingLevel = 0,
  bobbing = false,
  onPoke,
  className = '',
}) => {
  const [blink, setBlink] = useState(false);
  const timerRef = useRef<number | null>(null);

  useEffect(() => {
    let cancelled = false;
    const schedule = () => {
      const wait = 2600 + Math.random() * 3600;
      timerRef.current = window.setTimeout(() => {
        if (cancelled) return;
        setBlink(true);
        window.setTimeout(() => {
          if (cancelled) return;
          setBlink(false);
          // occasional double blink feels alive, not mechanical
          if (Math.random() < 0.22) {
            window.setTimeout(() => {
              if (cancelled) return;
              setBlink(true);
              window.setTimeout(() => !cancelled && setBlink(false), 110);
            }, 150);
          }
        }, 120);
        schedule();
      }, wait);
    };
    schedule();
    return () => {
      cancelled = true;
      if (timerRef.current) window.clearTimeout(timerRef.current);
    };
  }, []);

  const speaking = speakingLevel > 0.02;
  const canBlink = mood === 'neutral' || mood === 'curious' || mood === 'alert' || mood === 'focused';
  const gx = Math.max(-1, Math.min(1, lookX)) * 3;
  const gy = Math.max(-1, Math.min(1, lookY)) * 1.6 - (speaking ? 2 : 0);
  const height = (width * 20) / 44;

  return (
    <svg
      width={width}
      height={height}
      viewBox="0 0 44 20"
      fill="none"
      onClick={onPoke}
      className={`shrink-0 overflow-visible ${bobbing ? 'face-bob' : ''} ${
        mood === 'sleepy' ? 'face-breathe' : ''
      } ${onPoke ? 'cursor-pointer' : ''} ${className}`}
      aria-hidden="true"
    >
      <g className="face-gaze" style={{ transform: `translate(${gx}px, ${gy}px)` }}>
        <g key={mood} className="face-pop">
          <g className={`face-lids ${blink && canBlink ? 'is-blinking' : ''}`}>{renderEyes(mood)}</g>
        </g>
      </g>
      {speaking && (
        <rect
          x={22 - 3.5}
          y={16.5 - Math.min(5, 1.4 + speakingLevel * 5) / 2}
          width={7}
          height={Math.min(5, 1.4 + speakingLevel * 5)}
          rx={1.6}
          fill={WHITE}
          className="face-mouth"
        />
      )}
    </svg>
  );
};

function pill(cx: number, cy: number, w: number, h: number, fill = WHITE) {
  return <rect x={cx - w / 2} y={cy - h / 2} width={w} height={h} rx={w / 2} fill={fill} />;
}

function arc(cx: number, cy: number, up: boolean, color = WHITE) {
  const d = up
    ? `M${cx - 3.6} ${cy + 1.8} Q${cx} ${cy - 4.2} ${cx + 3.6} ${cy + 1.8}`
    : `M${cx - 3.6} ${cy - 0.2} Q${cx} ${cy + 3.4} ${cx + 3.6} ${cy - 0.2}`;
  return <path d={d} stroke={color} strokeWidth={2.4} strokeLinecap="round" />;
}

function heart(cx: number, cy: number) {
  return (
    <path
      d={`M${cx} ${cy + 4.2} L${cx - 3.9} ${cy + 0.3} A2.25 2.25 0 0 1 ${cx} ${cy - 2.6} A2.25 2.25 0 0 1 ${cx + 3.9} ${cy + 0.3} Z`}
      fill={TUNGSTEN}
    />
  );
}

function cross(cx: number, cy: number) {
  return (
    <path
      d={`M${cx - 3} ${cy - 3} L${cx + 3} ${cy + 3} M${cx + 3} ${cy - 3} L${cx - 3} ${cy + 3}`}
      stroke={TUNGSTEN}
      strokeWidth={2.2}
      strokeLinecap="round"
    />
  );
}

function renderEyes(mood: FaceMood): React.ReactNode {
  switch (mood) {
    case 'happy':
      return (
        <>
          {arc(EYE_L, EYE_Y, true)}
          {arc(EYE_R, EYE_Y, true)}
        </>
      );
    case 'focused':
      return (
        <>
          {pill(EYE_L, EYE_Y + 1, 7.5, 3.6)}
          {pill(EYE_R, EYE_Y + 1, 7.5, 3.6)}
        </>
      );
    case 'curious':
      return (
        <>
          {pill(EYE_L, EYE_Y, 6.4, 12.4)}
          {pill(EYE_R, EYE_Y - 0.8, 4.6, 8.2)}
        </>
      );
    case 'wink':
      return (
        <>
          {pill(EYE_L, EYE_Y, 5.6, 11)}
          {arc(EYE_R, EYE_Y, false)}
        </>
      );
    case 'in_love':
      return (
        <>
          {heart(EYE_L, EYE_Y - 0.6)}
          {heart(EYE_R, EYE_Y - 0.6)}
        </>
      );
    case 'dizzy':
      return (
        <g className="face-dizzy">
          {cross(EYE_L, EYE_Y)}
          {cross(EYE_R, EYE_Y)}
        </g>
      );
    case 'sleepy':
      return (
        <>
          {arc(EYE_L, EYE_Y + 1, false, '#a1a1aa')}
          {arc(EYE_R, EYE_Y + 1, false, '#a1a1aa')}
        </>
      );
    case 'alert':
      return (
        <>
          {pill(EYE_L, EYE_Y, 6.2, 13)}
          {pill(EYE_R, EYE_Y, 6.2, 13)}
        </>
      );
    default:
      return (
        <>
          {pill(EYE_L, EYE_Y, 5.6, 11)}
          {pill(EYE_R, EYE_Y, 5.6, 11)}
        </>
      );
  }
}
