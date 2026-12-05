import React, { useEffect, useState } from 'react';
import {
  Activity,
  BatteryCharging,
  Calculator,
  Check,
  Clock,
  CloudSun,
  Coins,
  Disc3,
  Globe,
  ImagePlus,
  Layers,
  Moon,
  Plus,
  RefreshCw,
  StickyNote,
  Sunrise,
  Sunset,
  Trash2,
} from 'lucide-react';
import type { HubSnapshot } from '../../shared/types';
import { formatShortHours } from '../utils/format';

interface WidgetsPanelProps {
  snapshot: HubSnapshot;
}

type WidgetSection = 'overview' | 'desk' | 'tools' | 'monitor';

function safeEvalCalc(expr: string): string {
  const clean = expr.replace(/[^0-9+\-*/().%\s]/g, '').trim();
  if (!clean) return '0';
  try {
    // eslint-disable-next-line no-new-func
    const val = Function(`"use strict"; return (${clean});`)() as unknown;
    if (typeof val === 'number' && Number.isFinite(val)) {
      return Number.isInteger(val) ? String(val) : val.toFixed(4).replace(/\.?0+$/, '');
    }
    return 'Err';
  } catch {
    return 'Err';
  }
}

export const WidgetsPanel: React.FC<WidgetsPanelProps> = ({ snapshot }) => {
  const [section, setSection] = useState<WidgetSection>('overview');
  const [now, setNow] = useState(() => new Date());
  const [todoInput, setTodoInput] = useState('');
  const [noteDraft, setNoteDraft] = useState(snapshot.widgets.quickNote);
  const [cityInput, setCityInput] = useState(snapshot.widgets.weather?.city ?? 'Jakarta');
  const [siteName, setSiteName] = useState('');
  const [siteUrl, setSiteUrl] = useState('');
  const [photoIdx, setPhotoIdx] = useState(0);

  // Calculator state
  const [calcExpr, setCalcExpr] = useState('');
  const [calcOut, setCalcOut] = useState('0');

  // Currency converter state
  const [currAmount, setCurrAmount] = useState('100');
  const [currFrom, setCurrFrom] = useState('USD');
  const [currTo, setCurrTo] = useState('IDR');

  useEffect(() => {
    setNoteDraft(snapshot.widgets.quickNote);
  }, [snapshot.widgets.quickNote]);

  useEffect(() => {
    const id = window.setInterval(() => setNow(new Date()), 1000);
    return () => window.clearInterval(id);
  }, []);

  const w = snapshot.widgets;
  const t = snapshot.telemetry;

  // Day & Year progress
  const startOfDay = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  const dayPct = Math.min(100, Math.max(0, ((now.getTime() - startOfDay) / 86_400_000) * 100));
  const startOfYear = new Date(now.getFullYear(), 0, 1).getTime();
  const endOfYear = new Date(now.getFullYear() + 1, 0, 1).getTime();
  const yearPct = Math.min(100, Math.max(0, ((now.getTime() - startOfYear) / (endOfYear - startOfYear)) * 100));

  const rates = w.currency.rates;
  const convertedCurrency = (() => {
    const amt = parseFloat(currAmount);
    if (!Number.isFinite(amt)) return '0';
    const rFrom = rates[currFrom] ?? 1;
    const rTo = rates[currTo] ?? 1;
    const res = (amt / rFrom) * rTo;
    return res >= 100 ? res.toLocaleString(undefined, { maximumFractionDigits: 0 }) : res.toFixed(2);
  })();

  const formatTzTime = (tz: string) => {
    try {
      return new Intl.DateTimeFormat('en-GB', {
        hour: '2-digit',
        minute: '2-digit',
        timeZone: tz,
      }).format(now);
    } catch {
      return '--:--';
    }
  };

  const handleCalcKey = (key: string) => {
    if (key === 'C') {
      setCalcExpr('');
      setCalcOut('0');
      return;
    }
    if (key === '⌫') {
      setCalcExpr((e) => e.slice(0, -1));
      return;
    }
    if (key === '=') {
      const res = safeEvalCalc(calcExpr);
      setCalcOut(res);
      if (res !== 'Err') setCalcExpr(res);
      return;
    }
    setCalcExpr((e) => e + key);
  };

  return (
    <div className="py-3 space-y-3">
      {/* Sub-navigation + Desktop Overlay Popout Toggle */}
      <div className="flex items-center justify-between gap-2">
        <div className="inline-flex rounded-lg bg-white/5 border border-white/8 p-0.5 text-[11px]">
          {([
            ['overview', 'Time & Sky'],
            ['desk', 'Tasks & Notes'],
            ['tools', 'Calc & FX'],
            ['monitor', 'Net & PC'],
          ] as const).map(([id, label]) => (
            <button
              key={id}
              type="button"
              onClick={() => setSection(id)}
              className={`px-2 py-1 rounded-md transition-colors ${
                section === id ? 'bg-zinc-100 text-zinc-950 font-medium' : 'text-zinc-400 hover:text-zinc-200'
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        <button
          type="button"
          onClick={() => void window.bubob?.setWidgetOverlay(!w.overlayEnabled)}
          title="Toggle floating desktop widget overlay"
          className={`inline-flex items-center gap-1 rounded-lg px-2 py-1 text-[11px] border transition-colors ${
            w.overlayEnabled
              ? 'border-orange-500/40 bg-orange-500/15 text-orange-300'
              : 'border-white/10 bg-white/5 text-zinc-400 hover:text-zinc-100'
          }`}
        >
          <Layers className="w-3 h-3" strokeWidth={1.6} />
          Overlay
        </button>
      </div>

      {/* SECTION 1: CLOCK, WORLD CLOCK, WEATHER + AQI + SUN/MOON, DAY/YEAR PROGRESS, SPINNING RECORD */}
      {section === 'overview' && (
        <div className="space-y-2.5">
          {/* Clock + Day/Year Progress */}
          <div className="grid grid-cols-2 gap-2">
            <div className="glass-card rounded-xl p-3">
              <div className="flex items-center justify-between text-[11px] text-zinc-400">
                <span>Local time</span>
                <Clock className="w-3.5 h-3.5" strokeWidth={1.6} />
              </div>
              <div className="mt-1 text-2xl font-medium font-mono-num text-zinc-100">
                {now.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' })}
              </div>
              <div className="text-[11px] text-zinc-400 mt-0.5">
                {now.toLocaleDateString([], { weekday: 'short', month: 'short', day: 'numeric' })}
              </div>
            </div>

            <div className="glass-card rounded-xl p-3 flex flex-col justify-between">
              <div className="flex items-center justify-between text-[11px] text-zinc-400">
                <span>Progress</span>
                <span className="font-mono-num text-zinc-500">
                  {formatShortHours(w.screenTimeSecToday)} screen
                </span>
              </div>
              <div className="space-y-2 mt-1">
                <div>
                  <div className="flex justify-between text-[10px] font-mono-num text-zinc-400 mb-1">
                    <span>Day</span>
                    <span>{dayPct.toFixed(0)}%</span>
                  </div>
                  <div className="h-1.5 rounded-full bg-white/10 overflow-hidden">
                    <div style={{ width: `${dayPct}%` }} className="h-full bg-orange-500 rounded-full" />
                  </div>
                </div>
                <div>
                  <div className="flex justify-between text-[10px] font-mono-num text-zinc-400 mb-1">
                    <span>Year</span>
                    <span>{yearPct.toFixed(1)}%</span>
                  </div>
                  <div className="h-1.5 rounded-full bg-white/10 overflow-hidden">
                    <div style={{ width: `${yearPct}%` }} className="h-full bg-zinc-200 rounded-full" />
                  </div>
                </div>
              </div>
            </div>
          </div>

          {/* World Clocks */}
          <div className="glass-card rounded-xl p-3">
            <div className="flex items-center justify-between mb-2">
              <span className="text-xs text-zinc-400">World clock</span>
              <Globe className="w-3.5 h-3.5 text-zinc-500" strokeWidth={1.6} />
            </div>
            <div className="grid grid-cols-4 gap-2">
              {w.worldClocks.slice(0, 4).map((c) => (
                <div key={c.id} className="rounded-lg bg-black/25 border border-white/6 p-2">
                  <div className="text-[10px] text-zinc-400 truncate">{c.label}</div>
                  <div className="text-xs font-mono-num font-medium text-zinc-100 mt-0.5">
                    {formatTzTime(c.timeZone)}
                  </div>
                </div>
              ))}
            </div>
          </div>

          {/* Weather + Air Quality + Sun & Moon */}
          <div className="glass-card rounded-xl p-3 space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-1.5 text-xs text-zinc-300">
                <CloudSun className="w-3.5 h-3.5 text-zinc-400" strokeWidth={1.5} />
                <span>Weather & air quality</span>
              </div>
              <div className="flex items-center gap-1">
                <input
                  value={cityInput}
                  onChange={(e) => setCityInput(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') void window.bubob?.refreshWeather(cityInput);
                  }}
                  className="w-24 glass-input rounded-md px-2 py-0.5 text-[11px]"
                  placeholder="City"
                />
                <button
                  type="button"
                  onClick={() => void window.bubob?.refreshWeather(cityInput)}
                  className="p-1 rounded-md bg-white/5 hover:bg-white/10 text-zinc-300"
                  title="Refresh weather"
                >
                  <RefreshCw className="w-3 h-3" strokeWidth={1.6} />
                </button>
              </div>
            </div>

            {w.weather ? (
              <>
                <div className="flex items-baseline justify-between">
                  <div>
                    <span className="text-2xl font-mono-num font-medium text-zinc-100">
                      {w.weather.tempC}°C
                    </span>
                    <span className="ml-2 text-xs text-zinc-400">{w.weather.condition}</span>
                  </div>
                  <div className="text-right font-mono-num text-[11px]">
                    <span className="text-orange-400">AQI {w.weather.aqi}</span>
                    <span className="text-zinc-500"> · {w.weather.aqiLabel}</span>
                  </div>
                </div>
                <div className="grid grid-cols-3 gap-2 text-[11px] font-mono-num text-zinc-400 pt-1 border-t border-white/6">
                  <div className="flex items-center gap-1">
                    <Sunrise className="w-3 h-3 text-zinc-500" />
                    <span>{w.weather.sunrise}</span>
                  </div>
                  <div className="flex items-center gap-1">
                    <Sunset className="w-3 h-3 text-zinc-500" />
                    <span>{w.weather.sunset}</span>
                  </div>
                  <div className="flex items-center gap-1 truncate">
                    <Moon className="w-3 h-3 text-zinc-500 shrink-0" />
                    <span className="truncate">{w.weather.moonPhase}</span>
                  </div>
                </div>
              </>
            ) : (
              <div className="text-xs text-zinc-500">Fetching live weather for {cityInput}...</div>
            )}
          </div>

          {/* Photos & Spinning Record Row */}
          <div className="grid grid-cols-2 gap-2">
            <div className="glass-card rounded-xl p-2.5 flex flex-col justify-between min-h-[104px]">
              <div className="flex items-center justify-between text-[11px] text-zinc-400">
                <span>Photos</span>
                <button
                  type="button"
                  onClick={() => void window.bubob?.pickWidgetPhoto()}
                  className="p-1 rounded hover:bg-white/10 text-zinc-300"
                  title="Add photo"
                >
                  <ImagePlus className="w-3.5 h-3.5" strokeWidth={1.6} />
                </button>
              </div>
              {w.photos.length > 0 ? (
                <div
                  onClick={() => setPhotoIdx((i) => (i + 1) % w.photos.length)}
                  className="mt-1.5 h-16 rounded-lg overflow-hidden border border-white/10 cursor-pointer relative"
                >
                  <img
                    src={w.photos[photoIdx % w.photos.length]}
                    alt="Photo widget"
                    className="w-full h-full object-cover"
                  />
                </div>
              ) : (
                <div className="text-[11px] text-zinc-500 py-4 text-center">Add a desktop photo</div>
              )}
            </div>

            <div className="glass-card rounded-xl p-2.5 flex items-center gap-2.5 min-h-[104px]">
              <div className="w-14 h-14 rounded-full bg-zinc-950 border border-white/15 flex items-center justify-center relative shrink-0 overflow-hidden">
                {snapshot.media.thumbnailDataUrl ? (
                  <img
                    src={snapshot.media.thumbnailDataUrl}
                    alt="Vinyl"
                    className={`w-full h-full object-cover ${
                      snapshot.media.status === 'playing' ? 'vinyl-spin' : ''
                    }`}
                  />
                ) : (
                  <Disc3 className="w-6 h-6 text-zinc-500" strokeWidth={1.4} />
                )}
                <span className="w-3 h-3 rounded-full bg-zinc-950 border border-white/30 absolute" />
              </div>
              <div className="min-w-0">
                <div className="text-[11px] text-zinc-400">Spinning record</div>
                <div className="text-xs font-medium text-zinc-100 truncate mt-0.5">
                  {snapshot.media.active ? snapshot.media.title : 'Idle turntable'}
                </div>
                <div className="text-[10px] text-zinc-500 truncate">
                  {snapshot.media.active ? snapshot.media.artist : 'Play music to spin'}
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* SECTION 2: TO-DO LIST & QUICK NOTE */}
      {section === 'desk' && (
        <div className="space-y-3">
          {/* To-Do */}
          <div className="glass-card rounded-xl p-3 space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-xs font-medium text-zinc-200">To-do list</span>
              <span className="text-[10px] font-mono-num text-zinc-500">
                {w.todos.filter((i) => !i.done).length} left
              </span>
            </div>
            <div className="flex gap-1.5">
              <input
                value={todoInput}
                onChange={(e) => setTodoInput(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && todoInput.trim()) {
                    void window.bubob?.addTodo(todoInput);
                    setTodoInput('');
                  }
                }}
                placeholder="Add a task"
                className="flex-1 glass-input rounded-lg px-2.5 py-1.5 text-xs"
              />
              <button
                type="button"
                onClick={() => {
                  if (!todoInput.trim()) return;
                  void window.bubob?.addTodo(todoInput);
                  setTodoInput('');
                }}
                className="px-2.5 rounded-lg bg-zinc-100 hover:bg-white text-zinc-950"
              >
                <Plus className="w-3.5 h-3.5" strokeWidth={2} />
              </button>
            </div>
            <div className="space-y-1 max-h-36 overflow-y-auto island-scroll">
              {w.todos.length === 0 ? (
                <div className="text-[11px] text-zinc-500 py-3 text-center">No tasks yet</div>
              ) : (
                w.todos.map((item) => (
                  <div
                    key={item.id}
                    className="flex items-center gap-2 rounded-lg bg-black/25 px-2.5 py-1.5"
                  >
                    <button
                      type="button"
                      onClick={() => void window.bubob?.toggleTodo(item.id)}
                      className={`w-4 h-4 rounded flex items-center justify-center border shrink-0 ${
                        item.done
                          ? 'bg-orange-500 border-orange-500 text-zinc-950'
                          : 'border-white/25 hover:border-white/50'
                      }`}
                    >
                      {item.done && <Check className="w-3 h-3" strokeWidth={2.4} />}
                    </button>
                    <span
                      className={`flex-1 text-xs truncate ${
                        item.done ? 'line-through text-zinc-500' : 'text-zinc-100'
                      }`}
                    >
                      {item.text}
                    </span>
                    <button
                      type="button"
                      onClick={() => void window.bubob?.deleteTodo(item.id)}
                      className="text-zinc-500 hover:text-red-400 p-0.5"
                    >
                      <Trash2 className="w-3 h-3" />
                    </button>
                  </div>
                ))
              )}
            </div>
          </div>

          {/* Quick Note */}
          <div className="glass-card rounded-xl p-3 space-y-2">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-1.5 text-xs font-medium text-zinc-200">
                <StickyNote className="w-3.5 h-3.5 text-zinc-400" strokeWidth={1.5} />
                <span>Quick note</span>
              </div>
              <span className="text-[10px] font-mono-num text-zinc-500">auto-saves on blur</span>
            </div>
            <textarea
              rows={5}
              value={noteDraft}
              onChange={(e) => setNoteDraft(e.target.value)}
              onBlur={() => void window.bubob?.setQuickNote(noteDraft)}
              placeholder="Scratchpad for ideas, commands, or meeting notes"
              className="w-full glass-input rounded-lg p-2.5 text-xs resize-none leading-relaxed"
            />
          </div>
        </div>
      )}

      {/* SECTION 3: CALCULATOR & CURRENCY CONVERTER */}
      {section === 'tools' && (
        <div className="space-y-3">
          {/* Calculator */}
          <div className="glass-card rounded-xl p-3 space-y-2">
            <div className="flex items-center justify-between text-xs text-zinc-300">
              <span className="inline-flex items-center gap-1.5">
                <Calculator className="w-3.5 h-3.5 text-zinc-400" strokeWidth={1.5} />
                Calculator
              </span>
              <span className="font-mono-num text-[11px] text-zinc-500">{calcExpr || '0'}</span>
            </div>
            <div className="rounded-lg bg-black/35 border border-white/8 px-3 py-2 text-right text-lg font-mono-num text-zinc-100">
              {calcOut}
            </div>
            <div className="grid grid-cols-4 gap-1.5">
              {['C', '(', ')', '/', '7', '8', '9', '*', '4', '5', '6', '-', '1', '2', '3', '+', '0', '.', '⌫', '='].map(
                (key) => (
                  <button
                    key={key}
                    type="button"
                    onClick={() => handleCalcKey(key)}
                    className={`py-1.5 rounded-lg text-xs font-mono-num transition-colors ${
                      key === '='
                        ? 'bg-zinc-100 text-zinc-950 font-semibold hover:bg-white'
                        : ['/', '*', '-', '+'].includes(key)
                          ? 'bg-orange-500/15 text-orange-300 border border-orange-500/25 hover:bg-orange-500/25'
                          : 'bg-white/5 text-zinc-200 border border-white/8 hover:bg-white/10'
                    }`}
                  >
                    {key}
                  </button>
                ),
              )}
            </div>
          </div>

          {/* Currency Converter */}
          <div className="glass-card rounded-xl p-3 space-y-2">
            <div className="flex items-center justify-between text-xs text-zinc-300">
              <span className="inline-flex items-center gap-1.5">
                <Coins className="w-3.5 h-3.5 text-zinc-400" strokeWidth={1.5} />
                Currency
              </span>
              <span className="text-[10px] font-mono-num text-zinc-500">live rates</span>
            </div>
            <div className="grid grid-cols-12 gap-1.5 items-center">
              <input
                value={currAmount}
                onChange={(e) => setCurrAmount(e.target.value)}
                className="col-span-5 glass-input rounded-lg px-2.5 py-1.5 text-xs font-mono-num"
              />
              <select
                value={currFrom}
                onChange={(e) => setCurrFrom(e.target.value)}
                className="col-span-3 glass-input rounded-lg px-1.5 py-1.5 text-xs font-mono-num"
              >
                {Object.keys(rates).map((c) => (
                  <option key={c} value={c} className="bg-zinc-950">{c}</option>
                ))}
              </select>
              <span className="col-span-1 text-center text-zinc-500 text-xs">→</span>
              <select
                value={currTo}
                onChange={(e) => setCurrTo(e.target.value)}
                className="col-span-3 glass-input rounded-lg px-1.5 py-1.5 text-xs font-mono-num"
              >
                {Object.keys(rates).map((c) => (
                  <option key={c} value={c} className="bg-zinc-950">{c}</option>
                ))}
              </select>
            </div>
            <div className="text-right font-mono-num text-base font-medium text-zinc-100">
              {convertedCurrency} <span className="text-xs text-orange-400">{currTo}</span>
            </div>
          </div>
        </div>
      )}

      {/* SECTION 4: PING & WEBSITE CHECK, BATTERIES & PC STATS */}
      {section === 'monitor' && (
        <div className="space-y-3">
          {/* PC Stats + Battery */}
          <div className="glass-card rounded-xl p-3 space-y-2">
            <div className="flex items-center justify-between text-xs text-zinc-300">
              <span className="inline-flex items-center gap-1.5">
                <Activity className="w-3.5 h-3.5 text-zinc-400" strokeWidth={1.5} />
                PC stats & battery
              </span>
              {t.hasBattery && (
                <span className="inline-flex items-center gap-1 font-mono-num text-[11px] text-zinc-300">
                  <BatteryCharging className="w-3.5 h-3.5 text-emerald-400" strokeWidth={1.6} />
                  {t.batteryPercent}% {t.isCharging ? 'AC' : ''}
                </span>
              )}
            </div>
            <div className="grid grid-cols-4 gap-1.5 font-mono-num text-center">
              {[
                ['CPU', `${Math.round(t.cpuPercent)}%`],
                ['RAM', `${t.ramUsedGb.toFixed(1)}G`],
                ['Disk', `${Math.round(t.diskPercent)}%`],
                ['Down', `${Math.round(t.netDownKbps)}K`],
              ].map(([label, val]) => (
                <div key={label} className="rounded-lg bg-black/25 border border-white/6 py-2">
                  <div className="text-[10px] text-zinc-500">{label}</div>
                  <div className="text-xs font-medium text-zinc-100 mt-0.5">{val}</div>
                </div>
              ))}
            </div>
          </div>

          {/* Ping & Website Check */}
          <div className="glass-card rounded-xl p-3 space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-xs font-medium text-zinc-200">Ping & website check</span>
              <button
                type="button"
                onClick={() => void window.bubob?.pingSites()}
                className="inline-flex items-center gap-1 text-[11px] text-zinc-400 hover:text-zinc-100"
              >
                <RefreshCw className="w-3 h-3" /> Check
              </button>
            </div>
            <div className="space-y-1.5">
              {w.siteMonitors.map((s) => (
                <div
                  key={s.id}
                  className="flex items-center justify-between rounded-lg bg-black/25 px-2.5 py-1.5 text-xs"
                >
                  <div className="flex items-center gap-2 min-w-0">
                    <span
                      className={`w-1.5 h-1.5 rounded-full shrink-0 ${
                        s.ok ? 'bg-emerald-400' : 'bg-red-400'
                      }`}
                    />
                    <span className="text-zinc-100 truncate">{s.name}</span>
                  </div>
                  <div className="flex items-center gap-2 shrink-0 font-mono-num text-[11px]">
                    <span className={s.ok ? 'text-zinc-300' : 'text-red-400'}>
                      {s.checkedAt ? `${s.latencyMs}ms` : '—'}
                    </span>
                    <button
                      type="button"
                      onClick={() => void window.bubob?.removeSiteMonitor(s.id)}
                      className="text-zinc-500 hover:text-red-400"
                    >
                      <Trash2 className="w-3 h-3" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
            <div className="grid grid-cols-12 gap-1.5 pt-1">
              <input
                value={siteName}
                onChange={(e) => setSiteName(e.target.value)}
                placeholder="Label"
                className="col-span-4 glass-input rounded-lg px-2 py-1 text-[11px]"
              />
              <input
                value={siteUrl}
                onChange={(e) => setSiteUrl(e.target.value)}
                placeholder="https://example.com"
                className="col-span-6 glass-input rounded-lg px-2 py-1 text-[11px] font-mono-num"
              />
              <button
                type="button"
                onClick={() => {
                  if (!siteUrl.trim()) return;
                  void window.bubob?.addSiteMonitor(siteName, siteUrl);
                  setSiteName('');
                  setSiteUrl('');
                }}
                className="col-span-2 rounded-lg bg-zinc-100 hover:bg-white text-zinc-950 flex items-center justify-center"
              >
                <Plus className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
