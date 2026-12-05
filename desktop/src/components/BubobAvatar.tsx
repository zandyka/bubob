import React, { useEffect, useState } from 'react';
import { BrandLogo } from './BrandLogo';

export type CompanionMood = 'focused' | 'happy' | 'curious' | 'wink' | 'in_love' | 'dizzy';

interface BubobAvatarProps {
  mood: CompanionMood;
  size?: number;
  active?: boolean;
  playingMusic?: boolean;
  speakingLevel?: number;
  useMascot?: boolean;
  customLogoUrl?: string | null;
  morphKey?: string | number;
  onPoke?: (e: React.MouseEvent) => void;
}

/**
 * Bubob Companion Avatar — anodized graphite + glass visor + smooth organic motion.
 * Features idle float, natural blink, rhythmic music bob, dizzy wobble, morph spring pop,
 * and warm tungsten (#F97316) breathing status LED.
 */
export const BubobAvatar: React.FC<BubobAvatarProps> = ({
  mood,
  size = 26,
  active = false,
  playingMusic = false,
  speakingLevel = 0,
  useMascot = true,
  customLogoUrl,
  morphKey,
  onPoke,
}) => {
  const [blinking, setBlinking] = useState(false);

  useEffect(() => {
    const id = window.setInterval(() => {
      setBlinking(true);
      window.setTimeout(() => setBlinking(false), 125);
    }, 3900);
    return () => window.clearInterval(id);
  }, []);

  if (!useMascot) {
    return (
      <BrandLogo
        customLogoUrl={customLogoUrl}
        size={size}
        active={active}
        morphKey={morphKey}
      />
    );
  }

  const isSpeaking = speakingLevel > 0.02;
  const mouthHeight = Math.max(1.6, Math.min(4.8, 1.6 + speakingLevel * 4.0));
  const motionClass =
    mood === 'dizzy'
      ? 'bubob-dizzy'
      : playingMusic
        ? 'bubob-music-bob'
        : 'bubob-float';

  const headTilt = mood === 'curious' ? '-rotate-6' : '';

  return (
    <div
      key={morphKey}
      onClick={onPoke}
      style={{ width: size, height: size }}
      title={`Bubob · ${mood}`}
      className={`bubob-morph-pop relative flex items-center justify-center shrink-0 transition-transform duration-200 ${headTilt} ${
        onPoke ? 'cursor-pointer hover:scale-105 active:scale-90' : ''
      }`}
    >
      <svg
        width={size}
        height={size}
        viewBox="0 0 38 38"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        className={motionClass}
      >
        <defs>
          <linearGradient id="bubobChassis" x1="19" y1="10" x2="19" y2="32" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="#28282d" />
            <stop offset="100%" stopColor="#131316" />
          </linearGradient>
          <linearGradient id="bubobVisorSheen" x1="8" y1="13" x2="22" y2="24" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="rgba(255,255,255,0.18)" />
            <stop offset="45%" stopColor="rgba(255,255,255,0)" />
          </linearGradient>
        </defs>

        {/* Matte headphones when Spotify/media is playing */}
        {playingMusic && (
          <>
            <path d="M5 19 A14 13 0 0 1 33 19" stroke="rgba(255,255,255,0.34)" strokeWidth="1.8" strokeLinecap="round" />
            <rect x="2.4" y="16.5" width="3" height="7" rx="1.5" fill="#e4e4e7" />
            <rect x="32.6" y="16.5" width="3" height="7" rx="1.5" fill="#e4e4e7" />
          </>
        )}

        {/* Antenna & warm tungsten breathing LED */}
        <line x1="19" y1="6.8" x2="19" y2="10.8" stroke="rgba(255,255,255,0.30)" strokeWidth="1.5" strokeLinecap="round" />
        <circle
          cx="19"
          cy="5"
          r="2.3"
          className={active || isSpeaking ? 'bubob-led-breathe' : ''}
          fill={isSpeaking ? '#f87171' : active || mood === 'in_love' || mood === 'dizzy' ? '#f97316' : '#52525b'}
        />

        {/* Anodized graphite body */}
        <rect
          x="5.5"
          y="10.5"
          width="27"
          height="21"
          rx="8"
          fill="url(#bubobChassis)"
          stroke={isSpeaking ? 'rgba(248,113,113,0.72)' : 'rgba(255,255,255,0.20)'}
          strokeWidth="1.3"
        />

        {/* Optical smoked glass visor */}
        <rect x="8.5" y="13.5" width="21" height="15" rx="5" fill="#08080a" />
        <rect x="8.5" y="13.5" width="21" height="15" rx="5" fill="url(#bubobVisorSheen)" />

        {/* Expressive eyes */}
        {blinking && mood !== 'dizzy' && mood !== 'in_love' ? (
          <>
            <line x1="11.5" y1="20.5" x2="16.5" y2="20.5" stroke="#d4d4d8" strokeWidth="1.7" strokeLinecap="round" />
            <line x1="21.5" y1="20.5" x2="26.5" y2="20.5" stroke="#d4d4d8" strokeWidth="1.7" strokeLinecap="round" />
          </>
        ) : (
          <>
            {mood === 'focused' && (
              <>
                <rect x="11.5" y="19" width="5.4" height="2.4" rx="1.2" fill="#f4f4f5" />
                <rect x="21.1" y="19" width="5.4" height="2.4" rx="1.2" fill="#f4f4f5" />
              </>
            )}

            {mood === 'happy' && (
              <>
                <path d="M11.6 21.2 Q14.2 17.6 16.8 21.2" stroke="#f4f4f5" strokeWidth="1.9" strokeLinecap="round" fill="none" />
                <path d="M21.2 21.2 Q23.8 17.6 26.4 21.2" stroke="#f4f4f5" strokeWidth="1.9" strokeLinecap="round" fill="none" />
              </>
            )}

            {mood === 'curious' && (
              <>
                <circle cx="14.2" cy="20.2" r="2.5" fill="#f4f4f5" />
                <circle cx="23.8" cy="20.2" r="1.9" fill="#f4f4f5" />
                <circle cx="14.8" cy="19.6" r="0.75" fill="#08080a" />
              </>
            )}

            {mood === 'wink' && (
              <>
                <circle cx="14.2" cy="20.2" r="2.2" fill="#f4f4f5" />
                <path d="M21.2 20.4 L26.2 20.4" stroke="#f4f4f5" strokeWidth="1.9" strokeLinecap="round" />
              </>
            )}

            {mood === 'in_love' && (
              <>
                <path
                  d="M14.2 22.8 L11.7 20.3 A1.6 1.6 0 0 1 14.2 18.4 A1.6 1.6 0 0 1 16.7 20.3 Z"
                  fill="#f97316"
                />
                <path
                  d="M23.8 22.8 L21.3 20.3 A1.6 1.6 0 0 1 23.8 18.4 A1.6 1.6 0 0 1 26.3 20.3 Z"
                  fill="#f97316"
                />
              </>
            )}

            {mood === 'dizzy' && (
              <>
                <path d="M12 18.3 L16.2 22.5 M16.2 18.3 L12 22.5" stroke="#f97316" strokeWidth="1.8" strokeLinecap="round" />
                <path d="M21.8 18.3 L26 22.5 M26 18.3 L21.8 22.5" stroke="#f97316" strokeWidth="1.8" strokeLinecap="round" />
              </>
            )}
          </>
        )}

        {/* Live speaking waveform mouth */}
        {isSpeaking && (
          <rect
            x="15.5"
            y={25.5 - mouthHeight / 2}
            width="7"
            height={mouthHeight}
            rx="1.5"
            fill="#f87171"
          />
        )}
      </svg>
    </div>
  );
};
