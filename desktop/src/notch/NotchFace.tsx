import React, { useEffect, useRef, useState } from 'react';
import type { EyeStyle } from '../../shared/types';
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
  eyeStyle?: EyeStyle;
  onPoke?: (e: React.MouseEvent) => void;
  className?: string;
}

const EYE_L = 12;
const EYE_R = 32;
const EYE_Y = 10;
// CSS variables so the palette + eye-color settings recolor Bubob live.
const EYE = { fill: 'var(--eye)' } as const;
const ACCENT_FILL = { fill: 'var(--color-orange-500)' } as const;
const SLEEPY = '#a1a1aa';

/**
 * Bubob lives inside the notch: two soft eyes on pure black.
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
  eyeStyle = 'pill',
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
  const hasExplicitLook = lookX !== 0 || lookY !== 0;
  const gx = Math.max(-1, Math.min(1, lookX)) * 3;
  const gy = Math.max(-1, Math.min(1, lookY)) * 1.6 - (speaking ? 2 : 0);
  const gazeTransform = hasExplicitLook
    ? `translate(${gx}px, ${gy}px)`
    : speaking
      ? 'translate(var(--bubob-gaze-x, 0px), calc(var(--bubob-gaze-y, 0px) - 2px))'
      : 'translate(var(--bubob-gaze-x, 0px), var(--bubob-gaze-y, 0px))';
  const height = (width * 20) / 44;
  const mouthH = Math.min(5, 1.4 + speakingLevel * 5);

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
      <g className="face-gaze" style={{ transform: gazeTransform }}>
        <g key={`${mood}-${eyeStyle}`} className="face-pop">
          <g className={`face-lids ${blink && canBlink ? 'is-blinking' : ''}`}>{renderEyes(mood, eyeStyle)}</g>
        </g>
      </g>
      {speaking && (
        <rect x={18.5} y={16.5 - mouthH / 2} width={7} height={mouthH} rx={1.6} style={EYE} className="face-mouth" />
      )}
    </svg>
  );
};

/** One eye shape, adapted to the chosen eye style. */
function eye(style: EyeStyle, cx: number, cy: number, w: number, h: number) {
  if (style === 'round' && h > w * 1.2) {
    const r = Math.min(w, h) * 0.6;
    return <circle cx={cx} cy={cy} r={r} style={EYE} />;
  }
  const rx = style === 'pixel' ? Math.min(1.3, w / 4) : w / 2;
  const hh = style === 'pixel' && h > w * 1.2 ? h * 0.78 : h;
  return <rect x={cx - w / 2} y={cy - hh / 2} width={w} height={hh} rx={rx} style={EYE} />;
}

function arc(cx: number, cy: number, up: boolean, color?: string) {
  const d = up
    ? `M${cx - 3.6} ${cy + 1.8} Q${cx} ${cy - 4.2} ${cx + 3.6} ${cy + 1.8}`
    : `M${cx - 3.6} ${cy - 0.2} Q${cx} ${cy + 3.4} ${cx + 3.6} ${cy - 0.2}`;
  return (
    <path d={d} strokeWidth={2.4} strokeLinecap="round" fill="none" style={{ stroke: color ?? 'var(--eye)' }} />
  );
}

function heart(cx: number, cy: number) {
  return (
    <path
      d={`M${cx} ${cy + 4.2} L${cx - 3.9} ${cy + 0.3} A2.25 2.25 0 0 1 ${cx} ${cy - 2.6} A2.25 2.25 0 0 1 ${cx + 3.9} ${cy + 0.3} Z`}
      style={ACCENT_FILL}
    />
  );
}

function cross(cx: number, cy: number) {
  return (
    <path
      d={`M${cx - 3} ${cy - 3} L${cx + 3} ${cy + 3} M${cx + 3} ${cy - 3} L${cx - 3} ${cy + 3}`}
      strokeWidth={2.2}
      strokeLinecap="round"
      style={{ stroke: 'var(--color-orange-500)' }}
    />
  );
}

function renderEyes(mood: FaceMood, s: EyeStyle): React.ReactNode {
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
          {eye(s, EYE_L, EYE_Y + 1, 7.5, 3.6)}
          {eye(s, EYE_R, EYE_Y + 1, 7.5, 3.6)}
        </>
      );
    case 'curious':
      return (
        <>
          {eye(s, EYE_L, EYE_Y, 6.4, 12.4)}
          {eye(s, EYE_R, EYE_Y - 0.8, 4.6, 8.2)}
        </>
      );
    case 'wink':
      return (
        <>
          {eye(s, EYE_L, EYE_Y, 5.6, 11)}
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
          {arc(EYE_L, EYE_Y + 1, false, SLEEPY)}
          {arc(EYE_R, EYE_Y + 1, false, SLEEPY)}
        </>
      );
    case 'alert':
      return (
        <>
          {eye(s, EYE_L, EYE_Y, 6.2, 13)}
          {eye(s, EYE_R, EYE_Y, 6.2, 13)}
        </>
      );
    default:
      return (
        <>
          {eye(s, EYE_L, EYE_Y, 5.6, 11)}
          {eye(s, EYE_R, EYE_Y, 5.6, 11)}
        </>
      );
  }
}
