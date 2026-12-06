import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Activity,
  AppWindow,
  Bluetooth,
  Bot,
  Calculator,
  Camera,
  Clipboard,
  ClipboardCheck,
  Clock,
  Coffee,
  CornerDownLeft,
  EyeOff,
  Folder,
  Globe,
  Languages,
  Lock,
  Mic,
  Monitor,
  Moon,
  Plug,
  Power,
  Search,
  Settings2,
  Smartphone,
  Sun,
  TextQuote,
  Timer,
  Trash2,
  type LucideIcon,
  Download,
} from 'lucide-react';
import type { Appearance, CommandResult } from '../../shared/types';
import { NotchFace } from '../notch/NotchFace';
import { useAppearance } from '../shared/appearance';

const ICONS: Record<string, LucideIcon> = {
  activity: Activity,
  app: AppWindow,
  bluetooth: Bluetooth,
  bot: Bot,
  calculator: Calculator,
  camera: Camera,
  clipboard: Clipboard,
  'clipboard-check': ClipboardCheck,
  clock: Clock,
  coffee: Coffee,
  download: Download,
  'eye-off': EyeOff,
  folder: Folder,
  globe: Globe,
  languages: Languages,
  lock: Lock,
  mic: Mic,
  monitor: Monitor,
  moon: Moon,
  plug: Plug,
  power: Power,
  search: Search,
  settings: Settings2,
  smartphone: Smartphone,
  sun: Sun,
  text: TextQuote,
  timer: Timer,
  trash: Trash2,
};

const HINTS = ['timer 10 tea', 'kill 3000', 'tr selamat pagi', '12*7.5+3', 'ask fix the failing test', 'dark mode'];

/**
 * Alt+Space command bar (Zenith's Command Bar, Windows edition):
 * apps, Bubob actions, maths, timers, ports, translate, AI and clipboard in one box.
 */
export function CommandBarApp() {
  const [text, setText] = useState('');
  const [results, setResults] = useState<CommandResult[]>([]);
  const [active, setActive] = useState(0);
  const [message, setMessage] = useState<{ text: string; error: boolean; value?: string; confirm?: boolean } | null>(null);
  const [busy, setBusy] = useState(false);
  const [appearance, setAppearance] = useState<Appearance | undefined>(undefined);
  const [hint, setHint] = useState(HINTS[0]);
  const inputRef = useRef<HTMLInputElement | null>(null);
  const seq = useRef(0);
  useAppearance(appearance);

  const runQuery = useCallback(async (q: string) => {
    const mine = ++seq.current;
    const res = (await window.bubob?.commandQuery(q)) ?? [];
    if (mine === seq.current) {
      setResults(res);
      setActive(0);
    }
  }, []);

  useEffect(() => {
    const reset = () => {
      setText('');
      setMessage(null);
      setHint(HINTS[Math.floor(Math.random() * HINTS.length)]);
      void runQuery('');
      void window.bubob?.getSettings().then((s) => setAppearance(s.appearance));
      window.setTimeout(() => inputRef.current?.focus(), 0);
    };
    reset();
    return window.bubob?.onCommandOpen(reset);
  }, [runQuery]);

  useEffect(() => {
    const id = window.setTimeout(() => void runQuery(text), 35);
    return () => window.clearTimeout(id);
  }, [text, runQuery]);

  const choose = async (r: CommandResult | undefined) => {
    if (!r || busy) return;
    setBusy(true);
    try {
      const out = await window.bubob?.commandRun(r.id, text);
      if (!out) return;
      if (out.stay || !out.ok) {
        setMessage({ text: out.message ?? (out.ok ? 'Done' : 'Something went wrong'), error: !out.ok && !out.confirm, value: out.value, confirm: out.confirm });
      } else {
        setMessage(null);
      }
    } finally {
      setBusy(false);
    }
  };

  const onKey = (e: React.KeyboardEvent) => {
    if (e.key === 'Escape') {
      e.preventDefault();
      if (text) setText('');
      else window.bubob?.commandHide();
    } else if (e.key === 'ArrowDown') {
      e.preventDefault();
      setActive((a) => Math.min(results.length - 1, a + 1));
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setActive((a) => Math.max(0, a - 1));
    } else if (e.key === 'Enter') {
      e.preventDefault();
      void choose(results[active]);
    }
  };

  // Keep the selected row in view.
  const listRef = useRef<HTMLDivElement | null>(null);
  useEffect(() => {
    listRef.current?.querySelector<HTMLElement>(`[data-row="${active}"]`)?.scrollIntoView({ block: 'nearest' });
  }, [active]);

  const grouped = useMemo(() => {
    const out: Array<{ group: string; items: Array<{ r: CommandResult; i: number }> }> = [];
    results.forEach((r, i) => {
      const last = out[out.length - 1];
      if (last && last.group === r.group) last.items.push({ r, i });
      else out.push({ group: r.group, items: [{ r, i }] });
    });
    return out;
  }, [results]);

  return (
    <div className="w-full h-full p-3 select-none" onKeyDown={onKey}>
      <div className="h-full flex flex-col rounded-[26px] theme-backdrop ring-1 ring-inset ring-white/[0.12] shadow-[0_30px_80px_-20px_rgba(0,0,0,0.9)] overflow-hidden">
        <div className="flex items-center gap-3 px-5 h-[68px] border-b border-white/[0.06]">
          <div className="w-[44px] h-[24px] rounded-full bg-black ring-1 ring-inset ring-white/[0.07] flex items-center justify-center shrink-0">
            <NotchFace mood={busy ? 'focused' : message?.error ? 'dizzy' : text ? 'curious' : 'happy'} width={28} eyeStyle={appearance?.eyeStyle} />
          </div>
          <input
            ref={inputRef}
            value={text}
            onChange={(e) => {
              setText(e.target.value);
              setMessage(null);
            }}
            spellCheck={false}
            placeholder={`Search apps or try “${hint}”`}
            className="flex-1 bg-transparent text-[19px] text-zinc-50 placeholder:text-zinc-600 outline-none"
          />
          {busy && <span className="thinking-dots"><i /><i /><i /></span>}
        </div>

        {message && (
          <div
            className={`mx-3 mt-3 rounded-2xl px-4 py-3 text-[13.5px] leading-snug ${
              message.error ? 'bg-red-500/10 text-red-200' : message.confirm ? 'bg-orange-500/12 text-orange-200' : 'bg-white/[0.05] text-zinc-200'
            }`}
          >
            {message.text}
            {message.value && <div className="mt-1.5 text-[14px] text-zinc-50 whitespace-pre-wrap select-text">{message.value}</div>}
          </div>
        )}

        <div ref={listRef} className="flex-1 overflow-y-auto island-scroll px-2 py-2">
          {grouped.map((g) => (
            <div key={`${g.group}-${g.items[0].i}`} className="mb-1">
              <div className="px-3 pt-1.5 pb-1 text-[11.5px] text-zinc-600">{g.group}</div>
              {g.items.map(({ r, i }) => {
                const Icon = ICONS[r.icon ?? ''] ?? Search;
                const on = i === active;
                return (
                  <button
                    key={r.id}
                    type="button"
                    data-row={i}
                    onMouseMove={() => setActive(i)}
                    onClick={() => void choose(r)}
                    className={`relative w-full h-11 px-3 rounded-xl flex items-center gap-3 text-left transition-colors duration-100 ${
                      on ? 'bg-white/[0.07]' : ''
                    }`}
                  >
                    {on && <span className="absolute left-0 top-2.5 bottom-2.5 w-[2px] rounded-full bg-orange-500" />}
                    <span className={`w-8 h-8 rounded-lg flex items-center justify-center shrink-0 ${on ? 'bg-white/[0.08] text-zinc-100' : 'text-zinc-500'}`}>
                      <Icon className="w-4 h-4" strokeWidth={1.7} />
                    </span>
                    <span className="flex-1 min-w-0">
                      <span className={`block text-[14px] truncate ${r.group === 'Calculator' ? 'font-display text-[17px] text-zinc-50' : 'text-zinc-100'}`}>
                        {r.title}
                      </span>
                      {r.subtitle && <span className="block text-[12px] text-zinc-500 truncate">{r.subtitle}</span>}
                    </span>
                    {on && <CornerDownLeft className="w-3.5 h-3.5 text-zinc-500 shrink-0" strokeWidth={1.7} />}
                  </button>
                );
              })}
            </div>
          ))}
        </div>

        <div className="h-9 px-5 flex items-center gap-4 border-t border-white/[0.06] text-[11.5px] text-zinc-600">
          <span>↵ run</span>
          <span>↑↓ move</span>
          <span>esc close</span>
          <span className="ml-auto">Alt+Space</span>
        </div>
      </div>
    </div>
  );
}
