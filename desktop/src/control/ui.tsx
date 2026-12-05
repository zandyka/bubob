import React from 'react';

export function Switch({
  on,
  onChange,
  label,
}: {
  on: boolean;
  onChange: (next: boolean) => void;
  label: string;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={on}
      aria-label={label}
      data-on={on}
      onClick={() => onChange(!on)}
      className="cc-switch focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-orange-400"
    />
  );
}

export function Group({
  title,
  aside,
  children,
  className = '',
}: {
  title?: string;
  aside?: React.ReactNode;
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <section className={className}>
      {(title || aside) && (
        <div className="mb-2 px-1 flex items-end justify-between gap-3">
          {title && <h3 className="text-[13px] font-medium text-zinc-400">{title}</h3>}
          {aside}
        </div>
      )}
      <div className="rounded-2xl bg-white/[0.028] ring-1 ring-inset ring-white/[0.06] divide-y divide-white/[0.055]">
        {children}
      </div>
    </section>
  );
}

export function Row({
  title,
  desc,
  children,
  stack = false,
}: {
  title: React.ReactNode;
  desc?: React.ReactNode;
  children?: React.ReactNode;
  stack?: boolean;
}) {
  return (
    <div className={`px-4 py-3 ${stack ? 'space-y-2.5' : 'flex items-center justify-between gap-6'}`}>
      <div className="min-w-0">
        <div className="text-[13px] text-zinc-100">{title}</div>
        {desc && <div className="mt-0.5 text-[12px] leading-snug text-zinc-500">{desc}</div>}
      </div>
      {children && <div className={stack ? '' : 'shrink-0 flex items-center gap-2'}>{children}</div>}
    </div>
  );
}

export function Segmented<T extends string>({
  value,
  options,
  onChange,
}: {
  value: T;
  options: Array<{ value: T; label: string }>;
  onChange: (v: T) => void;
}) {
  return (
    <div className="inline-flex items-center rounded-full bg-black/40 ring-1 ring-inset ring-white/[0.07] p-0.5">
      {options.map((opt) => (
        <button
          key={opt.value}
          type="button"
          onClick={() => onChange(opt.value)}
          className={`h-7 px-3 rounded-full text-[12px] transition-colors duration-150 ${
            value === opt.value ? 'bg-zinc-100 text-zinc-950 font-medium' : 'text-zinc-400 hover:text-zinc-100'
          }`}
        >
          {opt.label}
        </button>
      ))}
    </div>
  );
}

export const inputCls =
  'h-9 w-full rounded-xl bg-black/40 ring-1 ring-inset ring-white/[0.08] px-3 text-[13px] text-zinc-100 placeholder:text-zinc-600 outline-none focus:ring-orange-500/60 transition-[box-shadow] duration-150';

export const primaryBtn =
  'h-9 px-4 rounded-full bg-zinc-100 hover:bg-white text-zinc-950 text-[13px] font-medium active:scale-[0.97] transition-[transform,background-color] duration-150';

export const ghostBtn =
  'h-9 px-4 rounded-full bg-white/[0.06] hover:bg-white/[0.1] text-zinc-200 text-[13px] active:scale-[0.97] transition-[transform,background-color] duration-150';
