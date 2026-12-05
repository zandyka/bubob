import React from 'react';
import { BellRing, Droplets, Moon, Sun, Sunrise, Sunset, Thermometer, Wind, Leaf } from 'lucide-react';
import type { HubSnapshot } from '../../shared/types';
import { buildAgenda, hhmm, longDate, relative, weatherIcon, zoneTime } from './helpers';

interface DayPageProps {
  snap: HubSnapshot;
  now: Date;
  night: boolean;
  active: boolean;
}

export const DayPage: React.FC<DayPageProps> = ({ snap, now, night, active }) => {
  const agenda = buildAgenda(snap.calendarEvents, snap.reminders, now);
  const t = now.getTime();
  const shown = agenda.slice(0, 7);
  const more = agenda.length - shown.length;

  return (
    <div className="absolute inset-0 flex items-stretch gap-[3.5rem] px-[7rem] pt-[7.5rem] pb-[6.5rem]">
      {/* Agenda */}
      <section className="sb-rise flex-[1.35] min-w-0 flex flex-col" data-active={active}>
        <div className="flex items-baseline gap-4">
          <h2 className="font-display text-[4rem] leading-none text-zinc-50 font-[400] tracking-[-0.02em]">Today</h2>
          <span className="text-[1.35rem] text-zinc-500">{longDate(now)}</span>
        </div>

        {shown.length === 0 ? (
          <div className="mt-10 sb-card px-8 py-10 flex items-center gap-5">
            <Leaf className="w-8 h-8 text-zinc-500 shrink-0" strokeWidth={1.4} />
            <div>
              <div className="text-[1.35rem] text-zinc-200 font-semibold">A clear day</div>
              <div className="text-[1.05rem] text-zinc-500 mt-1">No events or reminders left on the list.</div>
            </div>
          </div>
        ) : (
          <ol className="mt-9 flex flex-col">
            {shown.map((item) => {
              const past = item.kind === 'event' ? item.end < t : false;
              const live = item.kind === 'event' && item.at <= t && item.end > t;
              const overdue = item.kind === 'reminder' && item.overdue;
              return (
                <li
                  key={`${item.kind}-${item.id}`}
                  className={`flex items-center gap-6 py-[1.05rem] border-b border-white/[0.06] last:border-b-0 ${
                    past ? 'opacity-40' : ''
                  }`}
                >
                  <span className="w-[5.2rem] shrink-0 font-mono-num text-[1.4rem] text-zinc-300 font-semibold">
                    {hhmm(item.at)}
                  </span>
                  <span
                    className={`w-[0.3rem] self-stretch rounded-full shrink-0 ${
                      live ? 'bg-orange-400' : overdue ? 'bg-orange-400/60' : 'bg-white/[0.14]'
                    }`}
                  />
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2.5">
                      {item.kind === 'reminder' && (
                        <BellRing className="w-[1.1rem] h-[1.1rem] text-zinc-500 shrink-0" strokeWidth={1.7} />
                      )}
                      <span className="text-[1.45rem] text-zinc-100 font-semibold truncate">{item.title}</span>
                    </div>
                    <div className="text-[1.02rem] text-zinc-500 truncate mt-0.5">
                      {item.kind === 'event'
                        ? [`${hhmm(item.at)} – ${hhmm(item.end)}`, item.location].filter(Boolean).join(' · ')
                        : overdue
                          ? 'Reminder · overdue'
                          : 'Reminder'}
                    </div>
                  </div>
                  <span
                    className={`shrink-0 text-[1.05rem] font-mono-num ${
                      live ? 'text-orange-300 font-semibold' : 'text-zinc-500'
                    }`}
                  >
                    {live ? 'Now' : past ? 'Done' : relative(item.at, t)}
                  </span>
                </li>
              );
            })}
            {more > 0 && <li className="pt-4 text-[1.05rem] text-zinc-500">and {more} more later</li>}
          </ol>
        )}
      </section>

      {/* Weather + world clocks */}
      <section className="sb-rise flex-1 min-w-0 flex flex-col gap-6" data-active={active} style={{ transitionDelay: '80ms' }}>
        <WeatherCard snap={snap} night={night} />
        <WorldClocks snap={snap} now={now} />
      </section>
    </div>
  );
};

const WeatherCard: React.FC<{ snap: HubSnapshot; night: boolean }> = ({ snap, night }) => {
  const w = snap.widgets.weather;
  if (!w) {
    return (
      <div className="sb-card p-8 text-[1.1rem] text-zinc-500">
        Weather appears here once a city is set in Control Center.
      </div>
    );
  }
  const Icon = weatherIcon(w.weatherCode, night);
  const details: Array<{ icon: React.ElementType; label: string; value: string }> = [
    { icon: Thermometer, label: 'Feels like', value: `${Math.round(w.feelsLikeC)}°` },
    { icon: Droplets, label: 'Humidity', value: `${Math.round(w.humidity)}%` },
    { icon: Wind, label: 'Wind', value: `${Math.round(w.windKph)} km/h` },
    { icon: Leaf, label: 'Air', value: w.aqiLabel || String(w.aqi) },
    { icon: Sunrise, label: 'Sunrise', value: w.sunrise },
    { icon: Sunset, label: 'Sunset', value: w.sunset },
  ];
  return (
    <div className="sb-card p-7">
      <div className="flex items-center justify-between gap-4">
        <div>
          <div className="text-[1.1rem] text-zinc-400">{w.city}</div>
          <div className="font-display text-[5rem] leading-none mt-1 text-zinc-50 font-[360] tracking-[-0.03em]">
            {Math.round(w.tempC)}°
          </div>
          <div className="text-[1.15rem] text-zinc-300 mt-2">{w.condition}</div>
        </div>
        <Icon className="w-[5.5rem] h-[5.5rem] text-orange-300/90 shrink-0" strokeWidth={1.1} />
      </div>
      <div className="mt-6 grid grid-cols-3 gap-x-4 gap-y-4">
        {details.map(({ icon: I, label, value }) => (
          <div key={label} className="min-w-0">
            <div className="flex items-center gap-1.5 text-[0.92rem] text-zinc-500">
              <I className="w-[1rem] h-[1rem]" strokeWidth={1.7} />
              {label}
            </div>
            <div className="text-[1.2rem] text-zinc-100 font-semibold font-mono-num mt-0.5 truncate">{value}</div>
          </div>
        ))}
      </div>
    </div>
  );
};

const WorldClocks: React.FC<{ snap: HubSnapshot; now: Date }> = ({ snap, now }) => {
  const clocks = snap.widgets.worldClocks.slice(0, 4);
  if (clocks.length === 0) return null;
  return (
    <div className="sb-card px-7 py-3">
      {clocks.map((c) => {
        const z = zoneTime(c.timeZone, now);
        const day = z.hour >= 6 && z.hour < 18;
        const DayIcon = day ? Sun : Moon;
        return (
          <div
            key={c.id}
            className="flex items-center gap-4 py-[0.85rem] border-b border-white/[0.06] last:border-b-0"
          >
            <DayIcon className={`w-5 h-5 shrink-0 ${day ? 'text-orange-300/80' : 'text-zinc-500'}`} strokeWidth={1.6} />
            <div className="min-w-0 flex-1">
              <div className="text-[1.2rem] text-zinc-100 font-semibold truncate">{c.label}</div>
              <div className="text-[0.95rem] text-zinc-500">
                {z.dayShift > 0 ? 'Tomorrow, ' : z.dayShift < 0 ? 'Yesterday, ' : ''}
                {z.offset}
              </div>
            </div>
            <span className="font-display text-[2.1rem] leading-none text-zinc-100 font-[400] tabular-nums">{z.time}</span>
          </div>
        );
      })}
    </div>
  );
};
