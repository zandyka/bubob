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

function sparkle(cx: number, cy: number) {
  // Crisp 4-point star for Pop / K-Pop / J-Pop / Anime
  return (
    <path
      d={`M${cx} ${cy - 4.7} Q${cx + 0.7} ${cy - 0.7} ${cx + 4.5} ${cy} Q${cx + 0.7} ${cy + 0.7} ${cx} ${cy + 4.7} Q${cx - 0.7} ${cy + 0.7} ${cx - 4.5} ${cy} Q${cx - 0.7} ${cy - 0.7} ${cx} ${cy - 4.7} Z`}
      style={ACCENT_FILL}
    />
  );
}

function bolt(cx: number, cy: number) {
  // Electric lightning bolt for EDM / Electronic / Remix
  return (
    <path
      d={`M${cx + 1.1} ${cy - 4.8} L${cx - 3.0} ${cy + 0.4} H${cx + 0.3} L${cx - 1.2} ${cy + 4.8} L${cx + 3.1} ${cy - 0.5} H${cx - 0.2} Z`}
      style={ACCENT_FILL}
    />
  );
}

function rockEye(cx: number, cy: number, leftSide: boolean) {
  // Fierce inward-slanted eyes for Rock / Metal / Phonk
  const outerX = leftSide ? cx - 4.2 : cx + 4.2;
  const innerX = leftSide ? cx + 3.8 : cx - 3.8;
  return (
    <>
      <path
        d={`M${outerX} ${cy - 3.6} L${innerX} ${cy - 0.5} Q${innerX} ${cy + 3.4} ${cx} ${cy + 3.4} Q${outerX} ${cy + 3.4} ${outerX} ${cy - 3.6} Z`}
        style={EYE}
      />
      <path
        d={`M${outerX} ${cy - 4.3} L${innerX} ${cy - 1.4}`}
        strokeWidth={1.6}
        strokeLinecap="round"
        style={{ stroke: 'var(--color-orange-500)' }}
      />
    </>
  );
}

function shades() {
  // Sleek pixel-cool sunglasses for Hip-Hop / Rap / Trap
  return (
    <>
      <rect x={6.4} y={5.6} width={11.4} height={7.6} rx={2.2} fill="#18181b" stroke="var(--eye)" strokeWidth={1.5} />
      <rect x={26.2} y={5.6} width={11.4} height={7.6} rx={2.2} fill="#18181b" stroke="var(--eye)" strokeWidth={1.5} />
      <path d="M17.8 8.3 H26.2" stroke="var(--eye)" strokeWidth={1.7} strokeLinecap="round" />
      <path d="M8.8 11.1 L12.2 7.5 M28.6 11.1 L32.0 7.5" stroke="var(--color-orange-400)" strokeWidth={1.5} strokeLinecap="round" />
    </>
  );
}

function musicNote(cx: number, cy: number) {
  // Playful eighth-note eye for Party / Dangdut / Koplo / general music
  return (
    <g>
      <ellipse cx={cx - 1.3} cy={cy + 2.4} rx={2.3} ry={1.7} transform={`rotate(-18 ${cx - 1.3} ${cy + 2.4})`} style={ACCENT_FILL} />
      <path
        d={`M${cx + 0.6} ${cy + 2.1} V${cy - 4.1} L${cx + 4.0} ${cy - 2.9}`}
        fill="none"
        stroke="var(--color-orange-500)"
        strokeWidth={1.8}
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </g>
  );
}

function sadEye(cx: number, cy: number, leftSide: boolean) {
  // Soft tilted eyes + shimmering sky-blue teardrop for Sad / Galau / Ballad
  const outerX = leftSide ? cx - 3.6 : cx + 3.6;
  const innerX = leftSide ? cx + 3.2 : cx - 3.2;
  return (
    <>
      <path
        d={`M${outerX} ${cy - 0.8} Q${cx} ${cy - 3.5} ${innerX} ${cy - 2.6}`}
        strokeWidth={1.5}
        strokeLinecap="round"
        fill="none"
        style={{ stroke: SLEEPY }}
      />
      <ellipse cx={cx} cy={cy + 1.2} rx={2.6} ry={3.2} style={EYE} />
      <circle cx={cx + (leftSide ? -0.7 : 0.7)} cy={cy + 0.2} r={0.85} fill="#09090b" opacity={0.45} />
      {leftSide && (
        <path
          d={`M${cx - 3.6} ${cy + 3.4} Q${cx - 4.7} ${cy + 5.7} ${cx - 3.6} ${cy + 6.4} Q${cx - 2.5} ${cy + 5.7} ${cx - 3.6} ${cy + 3.4} Z`}
          fill="#38bdf8"
        />
      )}
    </>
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
    case 'music_pop':
      return (
        <>
          {sparkle(EYE_L, EYE_Y)}
          {sparkle(EYE_R, EYE_Y)}
        </>
      );
    case 'music_rock':
      return (
        <>
          {rockEye(EYE_L, EYE_Y, true)}
          {rockEye(EYE_R, EYE_Y, false)}
        </>
      );
    case 'music_edm':
      return (
        <>
          {bolt(EYE_L, EYE_Y)}
          {bolt(EYE_R, EYE_Y)}
        </>
      );
    case 'music_hiphop':
      return shades();
    case 'music_chill':
      return (
        <>
          {arc(EYE_L, EYE_Y - 0.4, false)}
          {arc(EYE_R, EYE_Y - 0.4, false)}
          <circle cx={EYE_L - 4.4} cy={EYE_Y + 3.4} r={1.3} style={ACCENT_FILL} opacity={0.55} />
          <circle cx={EYE_R + 4.4} cy={EYE_Y + 3.4} r={1.3} style={ACCENT_FILL} opacity={0.55} />
        </>
      );
    case 'music_sad':
      return (
        <>
          {sadEye(EYE_L, EYE_Y - 0.2, true)}
          {sadEye(EYE_R, EYE_Y - 0.2, false)}
        </>
      );
    case 'music_party':
      return (
        <>
          {musicNote(EYE_L, EYE_Y)}
          {musicNote(EYE_R, EYE_Y)}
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
