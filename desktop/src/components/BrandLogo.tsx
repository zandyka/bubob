import React, { useEffect, useState } from 'react';

interface BrandLogoProps {
  customLogoUrl?: string | null;
  size?: number;
  active?: boolean;
  morphKey?: string | number;
}

export const BrandLogo: React.FC<BrandLogoProps> = ({
  customLogoUrl,
  size = 24,
  active = false,
  morphKey,
}) => {
  const [imgError, setImgError] = useState(false);

  useEffect(() => {
    setImgError(false);
  }, [customLogoUrl]);

  if (customLogoUrl && !imgError) {
    return (
      <img
        key={morphKey}
        src={customLogoUrl}
        alt="Bubob"
        onError={() => setImgError(true)}
        style={{ width: size, height: size }}
        className={`bubob-morph-pop rounded-md object-contain shrink-0 ${active ? 'bubob-float' : ''}`}
      />
    );
  }

  return (
    <div
      key={morphKey}
      style={{ width: size, height: size }}
      className="bubob-morph-pop relative flex items-center justify-center shrink-0"
    >
      <svg width={size} height={size} viewBox="0 0 36 36" fill="none" xmlns="http://www.w3.org/2000/svg">
        {/* Subtle outer precision ring */}
        <circle cx="18" cy="18" r="15" stroke="rgba(255,255,255,0.14)" strokeWidth="1.5" />
        {/* Smooth rotating machined orbital arc when active */}
        <path
          d="M18 3 A15 15 0 0 1 33 18"
          stroke="#f4f4f5"
          strokeWidth="1.75"
          strokeLinecap="round"
          className={active ? 'bubob-orbit' : ''}
        />
        {/* Crisp inner aperture */}
        <rect x="11" y="11" width="14" height="14" rx="4" stroke="rgba(212,212,216,0.72)" strokeWidth="1.4" />
        {/* Warm tungsten breathing core */}
        <circle
          cx="18"
          cy="18"
          r="2.9"
          className={active ? 'bubob-led-breathe' : ''}
          fill={active ? '#f97316' : '#71717a'}
        />
      </svg>
    </div>
  );
};
