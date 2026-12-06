import {
  CurrencyRatesData,
  SiteMonitorItem,
  TodoItem,
  WeatherWidgetData,
  WidgetsState,
  WorldClockCity,
} from '../../shared/types';
import { LocalStorageService } from './storage';

const WMO_CONDITIONS: Record<number, string> = {
  0: 'Clear sky',
  1: 'Mainly clear',
  2: 'Partly cloudy',
  3: 'Overcast',
  45: 'Fog',
  48: 'Rime fog',
  51: 'Light drizzle',
  53: 'Drizzle',
  55: 'Dense drizzle',
  61: 'Light rain',
  63: 'Rain',
  65: 'Heavy rain',
  71: 'Light snow',
  73: 'Snow',
  80: 'Rain showers',
  81: 'Heavy showers',
  95: 'Thunderstorm',
};

function computeMoonPhase(date = new Date()): string {
  const knownNewMoon = Date.UTC(2000, 0, 6, 18, 14, 0);
  const synodicMs = 29.53058867 * 86400 * 1000;
  const age = (((date.getTime() - knownNewMoon) % synodicMs) + synodicMs) % synodicMs;
  const frac = age / synodicMs;
  if (frac < 0.06 || frac >= 0.94) return 'New Moon';
  if (frac < 0.22) return 'Waxing Crescent';
  if (frac < 0.28) return 'First Quarter';
  if (frac < 0.44) return 'Waxing Gibbous';
  if (frac < 0.56) return 'Full Moon';
  if (frac < 0.72) return 'Waning Gibbous';
  if (frac < 0.78) return 'Last Quarter';
  return 'Waning Crescent';
}

function aqiLabelFromUs(aqi: number): string {
  if (aqi <= 50) return 'Good';
  if (aqi <= 100) return 'Moderate';
  if (aqi <= 150) return 'Sensitive';
  if (aqi <= 200) return 'Unhealthy';
  return 'Hazardous';
}

const DEFAULT_WORLD_CLOCKS: WorldClockCity[] = [
  { id: 'jkt', label: 'Jakarta', timeZone: 'Asia/Jakarta' },
  { id: 'tyo', label: 'Tokyo', timeZone: 'Asia/Tokyo' },
  { id: 'ldn', label: 'London', timeZone: 'Europe/London' },
  { id: 'nyc', label: 'New York', timeZone: 'America/New_York' },
];

const DEFAULT_SITES: SiteMonitorItem[] = [
  { id: 'gh', name: 'GitHub', url: 'https://github.com', ok: true, statusCode: 200, latencyMs: 0, checkedAt: 0 },
  { id: 'cf', name: 'Cloudflare', url: 'https://1.1.1.1', ok: true, statusCode: 200, latencyMs: 0, checkedAt: 0 },
];

const FALLBACK_CURRENCY: CurrencyRatesData = {
  base: 'USD',
  rates: { USD: 1, IDR: 16250, EUR: 0.92, GBP: 0.79, JPY: 154, SGD: 1.34 },
  updatedAt: 0,
};

export class WidgetDataService {
  private state: WidgetsState;
  private screenTimeDateKey = '';
  private unsavedScreenTimeSec = 0;

  constructor(
    private readonly storage: LocalStorageService,
    private readonly onChanged?: (state: WidgetsState) => void,
  ) {
    const saved = storage.loadWidgetsState() as Partial<WidgetsState> & { screenTimeDateKey?: string };
    const today = this.todayKey();
    const sameDay = !saved.screenTimeDateKey || saved.screenTimeDateKey === today;
    this.state = {
      todos: saved.todos ?? [],
      quickNote: saved.quickNote ?? '',
      weather: saved.weather ?? null,
      worldClocks: saved.worldClocks?.length ? saved.worldClocks : [...DEFAULT_WORLD_CLOCKS],
      siteMonitors: saved.siteMonitors?.length ? saved.siteMonitors : [...DEFAULT_SITES],
      currency: saved.currency?.rates ? saved.currency : { ...FALLBACK_CURRENCY },
      photos: saved.photos ?? [],
      screenTimeSecToday: sameDay ? (saved.screenTimeSecToday ?? 0) : 0,
      overlayEnabled: saved.overlayEnabled ?? false,
      overlayWidgets: saved.overlayWidgets?.length ? saved.overlayWidgets : ['clock', 'stats'],
    };
    this.screenTimeDateKey = today;
  }

  private todayKey(): string {
    const d = new Date();
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  }

  getState(): WidgetsState {
    return {
      ...this.state,
      todos: [...this.state.todos],
      worldClocks: [...this.state.worldClocks],
      siteMonitors: [...this.state.siteMonitors],
      photos: [...this.state.photos],
      overlayWidgets: [...this.state.overlayWidgets],
    };
  }

  recordScreenTime(deltaSec: number, idleMs: number): void {
    const key = this.todayKey();
    if (key !== this.screenTimeDateKey) {
      this.screenTimeDateKey = key;
      this.state.screenTimeSecToday = 0;
      this.unsavedScreenTimeSec = 0;
    }
    if (idleMs < 90_000) {
      this.state.screenTimeSecToday += deltaSec;
      this.unsavedScreenTimeSec += deltaSec;
      if (this.unsavedScreenTimeSec >= 60) {
        this.unsavedScreenTimeSec = 0;
        this.saveToDisk();
      }
    }
  }

  flush(): void {
    if (this.unsavedScreenTimeSec > 0) {
      this.unsavedScreenTimeSec = 0;
      this.saveToDisk();
    }
  }

  addTodo(text: string): TodoItem {
    const todo: TodoItem = {
      id: `td-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      text: text.trim().slice(0, 200),
      done: false,
      createdAt: Date.now(),
    };
    this.state.todos.unshift(todo);
    this.persist();
    return todo;
  }

  toggleTodo(id: string): WidgetsState {
    const item = this.state.todos.find((t) => t.id === id);
    if (item) {
      item.done = !item.done;
      this.persist();
    }
    return this.getState();
  }

  deleteTodo(id: string): WidgetsState {
    this.state.todos = this.state.todos.filter((t) => t.id !== id);
    this.persist();
    return this.getState();
  }

  setQuickNote(note: string): WidgetsState {
    this.state.quickNote = note.slice(0, 8000);
    this.persist();
    return this.getState();
  }

  addSiteMonitor(name: string, url: string): WidgetsState {
    const cleanUrl = /^https?:\/\//i.test(url.trim()) ? url.trim() : `https://${url.trim()}`;
    this.state.siteMonitors.push({
      id: `site-${Date.now()}`,
      name: name.trim() || cleanUrl.replace(/^https?:\/\//, '').split('/')[0],
      url: cleanUrl,
      ok: true,
      statusCode: 0,
      latencyMs: 0,
      checkedAt: 0,
    });
    this.persist();
    void this.pingSites();
    return this.getState();
  }

  removeSiteMonitor(id: string): WidgetsState {
    this.state.siteMonitors = this.state.siteMonitors.filter((s) => s.id !== id);
    this.persist();
    return this.getState();
  }

  addWorldClock(label: string, timeZone: string): WidgetsState {
    this.state.worldClocks.push({
      id: `wc-${Date.now()}`,
      label: label.trim() || timeZone,
      timeZone: timeZone.trim(),
    });
    this.persist();
    return this.getState();
  }

  removeWorldClock(id: string): WidgetsState {
    this.state.worldClocks = this.state.worldClocks.filter((c) => c.id !== id);
    this.persist();
    return this.getState();
  }

  addPhoto(dataUrl: string): WidgetsState {
    if (dataUrl) {
      this.state.photos = [dataUrl, ...this.state.photos].slice(0, 12);
      this.persist();
    }
    return this.getState();
  }

  removePhoto(idx: number): WidgetsState {
    this.state.photos.splice(idx, 1);
    this.persist();
    return this.getState();
  }

  setOverlayConfig(enabled: boolean, widgets?: string[]): WidgetsState {
    this.state.overlayEnabled = enabled;
    if (widgets) this.state.overlayWidgets = widgets;
    this.persist();
    return this.getState();
  }

  /** Last geocoded weather city — prayer times follow it when no coordinates are set. */
  lastLocation: { name: string; latitude: number; longitude: number } | null = null;

  async refreshWeather(city: string): Promise<WeatherWidgetData | null> {
    const q = city.trim() || 'Jakarta';
    try {
      const geoRes = await fetch(
        `https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(q)}&count=1&language=en&format=json`,
      );
      if (!geoRes.ok) return this.state.weather;
      const geo = (await geoRes.json()) as {
        results?: Array<{ name: string; latitude: number; longitude: number }>;
      };
      const loc = geo.results?.[0];
      if (!loc) return this.state.weather;
      this.lastLocation = { name: loc.name, latitude: loc.latitude, longitude: loc.longitude };

      const [wRes, aqiRes] = await Promise.all([
        fetch(
          `https://api.open-meteo.com/v1/forecast?latitude=${loc.latitude}&longitude=${loc.longitude}&current=temperature_2m,apparent_temperature,relative_humidity_2m,weather_code,wind_speed_10m&daily=sunrise,sunset&timezone=auto&forecast_days=1`,
        ),
        fetch(
          `https://air-quality-api.open-meteo.com/v1/air-quality?latitude=${loc.latitude}&longitude=${loc.longitude}&current=us_aqi`,
        ).catch(() => null),
      ]);

      if (!wRes.ok) return this.state.weather;
      const wData = (await wRes.json()) as {
        current?: {
          temperature_2m?: number;
          apparent_temperature?: number;
          relative_humidity_2m?: number;
          weather_code?: number;
          wind_speed_10m?: number;
        };
        daily?: { sunrise?: string[]; sunset?: string[] };
      };
      let aqi = 42;
      if (aqiRes && aqiRes.ok) {
        const aData = (await aqiRes.json()) as { current?: { us_aqi?: number } };
        if (typeof aData.current?.us_aqi === 'number') aqi = Math.round(aData.current.us_aqi);
      }

      const code = wData.current?.weather_code ?? 0;
      const extractTime = (iso?: string) => (iso && iso.includes('T') ? iso.split('T')[1].slice(0, 5) : '--:--');

      this.state.weather = {
        city: loc.name,
        tempC: Math.round(wData.current?.temperature_2m ?? 28),
        feelsLikeC: Math.round(wData.current?.apparent_temperature ?? 29),
        condition: WMO_CONDITIONS[code] ?? 'Clear',
        weatherCode: code,
        humidity: Math.round(wData.current?.relative_humidity_2m ?? 60),
        windKph: Math.round(wData.current?.wind_speed_10m ?? 10),
        aqi,
        aqiLabel: aqiLabelFromUs(aqi),
        sunrise: extractTime(wData.daily?.sunrise?.[0]),
        sunset: extractTime(wData.daily?.sunset?.[0]),
        moonPhase: computeMoonPhase(),
        updatedAt: Date.now(),
      };
      this.persist();
      return this.state.weather;
    } catch {
      return this.state.weather;
    }
  }

  async refreshCurrency(): Promise<CurrencyRatesData> {
    try {
      const res = await fetch('https://api.frankfurter.app/latest?from=USD&to=IDR,EUR,GBP,JPY,SGD');
      if (res.ok) {
        const data = (await res.json()) as { base?: string; rates?: Record<string, number> };
        if (data.rates) {
          this.state.currency = {
            base: data.base ?? 'USD',
            rates: { USD: 1, ...data.rates },
            updatedAt: Date.now(),
          };
          this.persist();
        }
      }
    } catch {
      // Keep fallback/cached rates
    }
    return this.state.currency;
  }

  async pingSites(): Promise<SiteMonitorItem[]> {
    const updated = await Promise.all(
      this.state.siteMonitors.map(async (site) => {
        const start = Date.now();
        const controller = new AbortController();
        const timer = setTimeout(() => controller.abort(), 4500);
        try {
          const res = await fetch(site.url, { method: 'HEAD', signal: controller.signal });
          const latency = Date.now() - start;
          return {
            ...site,
            ok: res.status >= 200 && res.status < 500,
            statusCode: res.status,
            latencyMs: latency,
            checkedAt: Date.now(),
          };
        } catch {
          return {
            ...site,
            ok: false,
            statusCode: 0,
            latencyMs: Date.now() - start,
            checkedAt: Date.now(),
          };
        } finally {
          clearTimeout(timer);
        }
      }),
    );
    this.state.siteMonitors = updated;
    this.onChanged?.(this.getState());
    return updated;
  }

  private saveToDisk(): void {
    this.storage.saveWidgetsState({
      ...this.state,
      screenTimeDateKey: this.screenTimeDateKey,
    } as WidgetsState);
  }

  private persist(): void {
    this.unsavedScreenTimeSec = 0;
    this.saveToDisk();
    this.onChanged?.(this.getState());
  }
}
