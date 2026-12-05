import React, { useEffect, useRef, useState } from 'react';
import {
  AudioLines,
  Bell,
  BellRing,
  Bot,
  FileDown,
  Info,
  Lock,
  Mic,
  Smartphone,
  Webhook,
  X,
  type LucideIcon,
} from 'lucide-react';
import type { HubSnapshot, NotificationItem } from '../../shared/types';
import { PAGE_LABEL, type StandbyPageId } from './helpers';

export const StatusCluster: React.FC<{ snap: HubSnapshot }> = ({ snap }) => {
  const unread = snap.notifications.filter((n) => !n.read).length;
  const phone = snap.connectedPhones > 0;
  return (
    <div className="flex items-center gap-2 text-[1rem] text-zinc-400">
      <span className="font-semibold text-zinc-200 mr-2">{snap.brand.appName}</span>
      <span
        title={phone ? 'Phone connected' : 'No phone connected'}
        className="inline-flex items-center gap-2 rounded-full bg-white/[0.05] ring-1 ring-inset ring-white/[0.07] px-3 py-1.5"
      >
        <Smartphone className="w-4 h-4" strokeWidth={1.7} />
        <span className={`w-[0.45rem] h-[0.45rem] rounded-full ${phone ? 'bg-emerald-400' : 'bg-zinc-600'}`} />
      </span>
      <span
        title={unread ? `${unread} unread notifications` : 'No new notifications'}
        className="inline-flex items-center gap-2 rounded-full bg-white/[0.05] ring-1 ring-inset ring-white/[0.07] px-3 py-1.5"
      >
        <Bell className="w-4 h-4" strokeWidth={1.7} />
        <span className={`font-mono-num ${unread ? 'text-zinc-100 font-semibold' : 'text-zinc-500'}`}>{unread}</span>
      </span>
    </div>
  );
};

export const ActionButtons: React.FC<{ onLock: () => void; onDismiss: () => void }> = ({ onLock, onDismiss }) => (
  <div className="flex items-center gap-2.5">
    <button
      type="button"
      onClick={onLock}
      title="Lock Windows (Win+L)"
      className="inline-flex items-center gap-2 rounded-full bg-white/[0.06] hover:bg-white/[0.11] ring-1 ring-inset ring-white/[0.09] px-4 py-2.5 text-[1rem] text-zinc-200 transition-colors"
    >
      <Lock className="w-4 h-4" strokeWidth={1.7} />
      Lock Windows
    </button>
    <button
      type="button"
      onClick={onDismiss}
      title="Dismiss standby (Esc)"
      className="inline-flex items-center gap-2 rounded-full bg-zinc-100 hover:bg-white px-4.5 py-2.5 text-[1rem] font-semibold text-zinc-950 transition-colors"
    >
      <X className="w-4 h-4" strokeWidth={2.2} />
      Dismiss
    </button>
  </div>
);

export const PageDots: React.FC<{
  pages: StandbyPageId[];
  current: number;
  onSelect: (i: number) => void;
}> = ({ pages, current, onSelect }) => (
  <div className="flex items-center gap-1 rounded-full bg-black/40 ring-1 ring-inset ring-white/[0.07] px-2 py-1.5">
    {pages.map((p, i) => {
      const on = i === current;
      return (
        <button
          key={p}
          type="button"
          onClick={() => onSelect(i)}
          aria-label={PAGE_LABEL[p]}
          aria-current={on ? 'page' : undefined}
          title={PAGE_LABEL[p]}
          className="group h-7 px-1.5 flex items-center"
        >
          <span
            className={`block h-[0.45rem] rounded-full transition-[width,background-color] duration-500 ${
              on ? 'w-[1.6rem] bg-zinc-100' : 'w-[0.45rem] bg-white/30 group-hover:bg-white/60'
            }`}
          />
        </button>
      );
    })}
  </div>
);

const SOURCE_ICON: Record<NotificationItem['source'], LucideIcon> = {
  agent: Bot,
  reminder: BellRing,
  file: FileDown,
  mic: Mic,
  voice: AudioLines,
  api: Webhook,
  system: Info,
};

/**
 * Soft toast for notifications that arrive while standby is up.
 * The first snapshot only seeds the "seen" set, so nothing old pops up on open.
 */
export const NotificationPeek: React.FC<{ notifications: NotificationItem[]; demo?: NotificationItem | null }> = ({
  notifications,
  demo,
}) => {
  const seen = useRef<Set<string> | null>(null);
  const [item, setItem] = useState<NotificationItem | null>(demo ?? null);
  const [shown, setShown] = useState(Boolean(demo));

  useEffect(() => {
    if (demo) return;
    if (!seen.current) {
      seen.current = new Set(notifications.map((n) => n.id));
      return;
    }
    const fresh = notifications
      .filter((n) => !seen.current!.has(n.id) && !n.read)
      .sort((a, b) => b.createdAt - a.createdAt)[0];
    for (const n of notifications) seen.current.add(n.id);
    if (fresh) {
      setItem(fresh);
      setShown(true);
    }
  }, [notifications, demo]);

  useEffect(() => {
    if (!shown || demo) return;
    const id = window.setTimeout(() => setShown(false), 6000);
    return () => window.clearTimeout(id);
  }, [shown, item, demo]);

  const Icon = item ? SOURCE_ICON[item.source] ?? Info : Info;

  return (
    <div
      className="sb-peek absolute left-1/2 top-[5.25rem] z-40 w-[34rem] max-w-[calc(100%-4rem)]"
      data-shown={shown && Boolean(item)}
      role="status"
      aria-live="polite"
    >
      {item && (
        <div className="sb-card !bg-[rgba(24,24,27,0.92)] flex items-start gap-4 px-5 py-4 rounded-[1.4rem]">
          <span className="w-[2.6rem] h-[2.6rem] rounded-full bg-white/[0.07] flex items-center justify-center shrink-0">
            <Icon className="w-[1.25rem] h-[1.25rem] text-orange-300" strokeWidth={1.7} />
          </span>
          <div className="min-w-0 flex-1 pt-0.5">
            <div className="text-[1.1rem] text-zinc-50 font-semibold truncate">{item.title}</div>
            {item.body && <div className="text-[1rem] text-zinc-400 line-clamp-2 leading-snug mt-0.5">{item.body}</div>}
          </div>
          <button
            type="button"
            aria-label="Hide"
            onClick={() => setShown(false)}
            className="w-8 h-8 -mr-1 rounded-full text-zinc-500 hover:text-zinc-200 hover:bg-white/[0.08] flex items-center justify-center shrink-0 transition-colors"
          >
            <X className="w-4 h-4" strokeWidth={2} />
          </button>
        </div>
      )}
    </div>
  );
};
