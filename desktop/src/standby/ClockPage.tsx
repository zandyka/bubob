import React, { useState } from 'react';
import { CalendarDays, BellRing } from 'lucide-react';
import type { HubSnapshot, StandbyClockStyle } from '../../shared/types';
import { hhmm, longDate, nextEvent, relative, weatherIcon } from './helpers';

interface ClockPageProps {
  snap: HubSnapshot;
  now: Date;
  style: StandbyClockStyle;
  night: boolean;
  active: boolean;
  /** Bubob's pill, rendered by the parent so mood + poke live in one place. */
  face: React.ReactNode;
}

export const ClockPage: React.FC<ClockPageProps> = ({ snap, now, style, night, active, face }) => {
  const h = String(now.getHours()).padStart(2, '0');
  const m = String(now.getMinutes()).padStart(2, '0');

  if (style === 'serif') {
    return (
      <div className="absolute inset-0 flex flex-col items-center justify-center pb-6">
        <div className="sb-rise mb-6" data-active={active}>
          {face}
        </div>
        <div
          className="font-display text-zinc-50 leading-[0.86] font-[340] tracking-[-0.035em] flex items-baseline"
          style={{ fontSize: '15.5rem' }}
        >
          <span>{h}</span>
          <span className="sb-colon text-zinc-400 mx-[0.02em] -translate-y-[0.06em]">:</span>
          <span>{m}</span>
        </div>
        <ClockInfo snap={snap} now={now} night={night} align="center" />
      </div>
    );
  }

  // 'stack' and 'analog' share a two-column composition: big time left, Bubob + info right.
  return (
    <div className="absolute inset-0 flex items-center justify-center gap-[7rem] px-[6rem]">
      <div className="shrink-0 flex items-center justify-center">
        {style === 'stack' ? (
          <div
            className="font-display text-zinc-50 font-[340] tracking-[-0.04em] leading-[0.8] flex flex-col items-end"
            style={{ fontSize: '17rem' }}
          >
            <span>{h}</span>
            <span className="text-orange-300/95">{m}</span>
          </div>
        ) : (
          <AnalogClock now={now} night={night} sizeRem={36} />
        )}
      </div>
      <div className="flex flex-col items-start gap-1 min-w-[24rem] max-w-[30rem]">
        <div className="sb-rise mb-8" data-active={active}>
          {face}
        </div>
        {style === 'analog' && (
          <div className="font-display text-[5.5rem] leading-none font-[360] tracking-[-0.03em] text-zinc-50 mb-1">
            {h}
            <span className="sb-colon text-zinc-400">:</span>
            {m}
          </div>
        )}
        <ClockInfo snap={snap} now={now} night={night} align="start" />
      </div>
    </div>
  );
};

const ClockInfo: React.FC<{ snap: HubSnapshot; now: Date; night: boolean; align: 'center' | 'start' }> = ({
  snap,
  now,
  night,
  align,
}) => {
  const w = snap.widgets.weather;
  const WIcon = w ? weatherIcon(w.weatherCode, night) : null;
  const next = nextEvent(snap.calendarEvents, snap.reminders, now);
  const center = align === 'center';

  return (
    <div className={`flex flex-col ${center ? 'items-center mt-8' : 'items-start mt-3'} gap-5`}>
      <div className={`text-[1.75rem] text-zinc-300 font-medium ${center ? 'text-center' : ''}`}>{longDate(now)}</div>
      <div className={`flex ${center ? 'flex-row items-center gap-3' : 'flex-col items-start gap-3'}`}>
        {w && WIcon && (
          <div className="sb-card inline-flex items-center gap-3 px-5 py-3 rounded-full">
            <WIcon className="w-6 h-6 text-orange-300" strokeWidth={1.6} />
            <span className="font-mono-num text-[1.35rem] text-zinc-100 font-semibold">{Math.round(w.tempC)}°</span>
            <span className="text-[1.1rem] text-zinc-400">{w.condition}</span>
          </div>
        )}
        {next && (
          <div className="sb-card inline-flex items-center gap-3 pl-5 pr-6 py-3 rounded-full max-w-[34rem]">
            {next.kind === 'event' ? (
              <CalendarDays className="w-5 h-5 text-zinc-400 shrink-0" strokeWidth={1.6} />
            ) : (
              <BellRing className="w-5 h-5 text-zinc-400 shrink-0" strokeWidth={1.6} />
            )}
            <span className="text-[1.1rem] text-zinc-100 font-semibold truncate">{next.title}</span>
            <span className="text-[1.05rem] text-zinc-400 whitespace-nowrap font-mono-num">
              {next.ongoing && next.end ? `until ${hhmm(next.end)}` : relative(next.at, now.getTime())}
            </span>
          </div>
        )}
      </div>
    </div>
  );
};

/**
 * Clean analog face: Fraunces numerals, hairline minute ticks, off-white hands and
 * a soft accent second hand that sweeps continuously (CSS animation, no JS per frame).
 */
export const AnalogClock: React.FC<{ now: Date; night: boolean; sizeRem: number }> = ({ now, night, sizeRem }) => {
  const sec = now.getSeconds() + now.getMilliseconds() / 1000;
  const min = now.getMinutes() + sec / 60;
  const hour = (now.getHours() % 12) + min / 60;

  return (
    <svg
      viewBox="0 0 200 200"
      style={{ width: `${sizeRem}rem`, height: `${sizeRem}rem` }}
      className="drop-shadow-[0_2.5rem_4rem_rgba(0,0,0,0.65)]"
      aria-label={`Time ${hhmm(now)}`}
    >
      <defs>
        <radialGradient id="sb-face" cx="50%" cy="38%" r="70%">
          <stop offset="0%" stopColor="#1c1c20" />
          <stop offset="100%" stopColor="#0b0b0d" />
        </radialGradient>
      </defs>
      <circle cx="100" cy="100" r="98" fill="url(#sb-face)" />
      <circle cx="100" cy="100" r="97.5" fill="none" stroke="rgba(255,255,255,0.09)" strokeWidth="0.8" />
      <path d="M 30 42 A 92 92 0 0 1 170 42" fill="none" stroke="rgba(255,255,255,0.06)" strokeWidth="0.8" />
      {Array.from({ length: 60 }, (_, i) => {
        const major = i % 5 === 0;
        return (
          <line
            key={i}
            x1="100"
            y1={major ? 9 : 10}
            x2="100"
            y2={major ? 17 : 13.5}
            stroke={major ? 'rgba(244,244,245,0.75)' : 'rgba(244,244,245,0.22)'}
            strokeWidth={major ? 1.6 : 0.7}
            strokeLinecap="round"
            transform={`rotate(${i * 6} 100 100)`}
          />
        );
      })}
      {Array.from({ length: 12 }, (_, i) => {
        const n = i === 0 ? 12 : i;
        const a = (i * 30 * Math.PI) / 180;
        const r = 72;
        return (
          <text
            key={n}
            x={100 + Math.sin(a) * r}
            y={100 - Math.cos(a) * r}
            textAnchor="middle"
            dominantBaseline="central"
            className="font-display"
            fontSize={n % 3 === 0 ? 15 : 11}
            fill={n % 3 === 0 ? 'rgba(244,244,245,0.92)' : 'rgba(244,244,245,0.42)'}
            style={{ fontWeight: 380 }}
          >
            {n}
          </text>
        );
      })}
      {/* hour */}
      <g className="sb-hand" style={{ transform: `rotate(${hour * 30}deg)` }}>
        <line x1="100" y1="108" x2="100" y2="52" stroke="#f4f4f5" strokeWidth="6" strokeLinecap="round" />
      </g>
      {/* minute */}
      <g className="sb-hand" style={{ transform: `rotate(${min * 6}deg)` }}>
        <line x1="100" y1="110" x2="100" y2="24" stroke="#e4e4e7" strokeWidth="3.6" strokeLinecap="round" />
      </g>
      {/* second: hidden at night so the room stays still */}
      {!night && <SecondHand key={now.getMinutes()} sec={sec} />}
      <circle cx="100" cy="100" r="4.2" fill="#f4f4f5" />
      <circle cx="100" cy="100" r="1.8" style={{ fill: night ? '#0b0b0d' : 'var(--color-orange-500)' }} />
    </svg>
  );
};

/** Continuous sweep. The start offset is captured once per mount (re-synced every minute). */
const SecondHand: React.FC<{ sec: number }> = ({ sec }) => {
  const [delay] = useState(() => `-${sec.toFixed(2)}s`);
  return (
    <g className="sb-sweep" style={{ animationDelay: delay }}>
      <line
        x1="100"
        y1="122"
        x2="100"
        y2="18"
        strokeWidth="1.4"
        strokeLinecap="round"
        style={{ stroke: 'var(--color-orange-500)' }}
      />
      <circle cx="100" cy="122" r="3" style={{ fill: 'var(--color-orange-500)' }} />
    </g>
  );
};
