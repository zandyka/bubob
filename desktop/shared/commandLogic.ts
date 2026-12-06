/**
 * Pure helpers for the command bar (Zenith's Command Bar / Quick Launcher,
 * Windows edition): a safe calculator (no eval), a tracking-param URL cleaner,
 * fuzzy matching and the small command grammar ("timer 10 tea", "kill 3000").
 */

/* ── Calculator: shunting-yard over + - * / % ^ ( ), unary minus, sqrt, "x" as times ── */
type Tok = { t: 'num'; v: number } | { t: 'op'; v: string } | { t: 'lp' } | { t: 'rp' } | { t: 'fn'; v: 'sqrt' };

function tokenize(src: string): Tok[] | null {
  const s = src.replace(/\s+/g, '').replace(/×|x(?=[\d(.])/gi, '*').replace(/÷/g, '/').replace(/,/g, '.');
  const out: Tok[] = [];
  let i = 0;
  while (i < s.length) {
    const c = s[i];
    if (/[\d.]/.test(c)) {
      let j = i;
      while (j < s.length && /[\d.]/.test(s[j])) j++;
      const n = Number(s.slice(i, j));
      if (!Number.isFinite(n)) return null;
      out.push({ t: 'num', v: n });
      i = j;
    } else if (s.startsWith('sqrt', i)) {
      out.push({ t: 'fn', v: 'sqrt' });
      i += 4;
    } else if ('+-*/%^'.includes(c)) {
      const prev = out[out.length - 1];
      if (c === '-' && (!prev || prev.t === 'op' || prev.t === 'lp')) {
        out.push({ t: 'num', v: 0 }); // unary minus → 0 - x
      }
      out.push({ t: 'op', v: c });
      i++;
    } else if (c === '(') {
      out.push({ t: 'lp' });
      i++;
    } else if (c === ')') {
      out.push({ t: 'rp' });
      i++;
    } else {
      return null;
    }
  }
  return out;
}

const PREC: Record<string, number> = { '+': 1, '-': 1, '*': 2, '/': 2, '%': 2, '^': 3 };

export function calculate(expr: string): number | null {
  if (!/[\d]/.test(expr) || !/[-+*/%^x×÷(]|sqrt/i.test(expr)) return null;
  const toks = tokenize(expr);
  if (!toks || toks.length === 0) return null;
  const output: Tok[] = [];
  const ops: Tok[] = [];
  for (const tk of toks) {
    if (tk.t === 'num') output.push(tk);
    else if (tk.t === 'fn' || tk.t === 'lp') ops.push(tk);
    else if (tk.t === 'op') {
      while (ops.length) {
        const top = ops[ops.length - 1];
        if (top.t === 'fn' || (top.t === 'op' && (PREC[top.v] > PREC[tk.v] || (PREC[top.v] === PREC[tk.v] && tk.v !== '^')))) {
          output.push(ops.pop()!);
        } else break;
      }
      ops.push(tk);
    } else {
      while (ops.length && ops[ops.length - 1].t !== 'lp') output.push(ops.pop()!);
      if (!ops.length) return null;
      ops.pop();
      if (ops.length && ops[ops.length - 1].t === 'fn') output.push(ops.pop()!);
    }
  }
  while (ops.length) {
    const op = ops.pop()!;
    if (op.t === 'lp') return null;
    output.push(op);
  }
  const st: number[] = [];
  for (const tk of output) {
    if (tk.t === 'num') st.push(tk.v);
    else if (tk.t === 'fn') {
      if (!st.length) return null;
      st.push(Math.sqrt(st.pop()!));
    } else if (tk.t === 'op') {
      if (st.length < 2) return null;
      const b = st.pop()!;
      const a = st.pop()!;
      st.push(
        tk.v === '+' ? a + b : tk.v === '-' ? a - b : tk.v === '*' ? a * b : tk.v === '/' ? a / b : tk.v === '%' ? a % b : a ** b,
      );
    }
  }
  if (st.length !== 1 || !Number.isFinite(st[0])) return null;
  return Math.round(st[0] * 1e10) / 1e10;
}

/* ── URL cleaner ── */
const TRACKING = new Set([
  'fbclid', 'gclid', 'dclid', 'gbraid', 'wbraid', 'msclkid', 'yclid', 'twclid', 'ttclid', 'igshid', 'igsh',
  'mc_cid', 'mc_eid', '_hsenc', '_hsmi', 'mkt_tok', 'ref_src', 'ref_url', 'si', 'spm', 'scm', 'vero_id', 'oly_enc_id',
  'oly_anon_id', 'wickedid', '__s', 's_cid', 'feature',
]);

/** Removes tracking parameters from a single http(s) link; returns null when the text isn't one or nothing changed. */
export function cleanUrl(text: string): string | null {
  const t = text.trim();
  if (!/^https?:\/\/\S+$/i.test(t)) return null;
  let u: URL;
  try {
    u = new URL(t);
  } catch {
    return null;
  }
  const keys = [...u.searchParams.keys()];
  let removed = false;
  for (const k of keys) {
    const lower = k.toLowerCase();
    // "feature"/"si" only on YouTube/Spotify-style share links, where they are pure tracking.
    if ((lower === 'feature' || lower === 'si') && !/youtu|spotify/i.test(u.hostname)) continue;
    if (lower.startsWith('utm_') || lower.startsWith('pk_') || TRACKING.has(lower)) {
      u.searchParams.delete(k);
      removed = true;
    }
  }
  if (!removed) return null;
  const s = u.toString();
  return s.endsWith('?') ? s.slice(0, -1) : s;
}

/* ── Fuzzy matching: subsequence with bonuses for word starts and contiguity ── */
export function fuzzyScore(query: string, target: string): number {
  const q = query.toLowerCase().trim();
  const t = target.toLowerCase();
  if (!q) return 1;
  if (t === q) return 1000;
  if (t.startsWith(q)) return 800 - t.length;
  const idx = t.indexOf(q);
  if (idx >= 0) return 600 - idx - t.length / 10;
  let score = 0;
  let ti = 0;
  let streak = 0;
  for (const ch of q) {
    const found = t.indexOf(ch, ti);
    if (found < 0) return 0;
    const wordStart = found === 0 || /[\s\-_./]/.test(t[found - 1]);
    streak = found === ti ? streak + 1 : 0;
    score += 10 + (wordStart ? 15 : 0) + streak * 5;
    ti = found + 1;
  }
  return Math.max(1, score - t.length / 5);
}

/* ── Grammar ── */
export type ParsedCommand =
  | { kind: 'timer'; minutes: number; label: string }
  | { kind: 'killport'; port: number }
  | { kind: 'translate'; text: string }
  | { kind: 'ask'; text: string }
  | { kind: 'url'; url: string }
  | { kind: 'search'; text: string }
  | null;

export function parseCommand(input: string): ParsedCommand {
  const s = input.trim();
  let m = /^(?:timer|t)\s+(\d+(?:[.,]\d+)?)\s*(m|min|menit|s|sec|detik|h|jam)?\s*(.*)$/i.exec(s);
  if (m) {
    const n = Number(m[1].replace(',', '.'));
    const unit = (m[2] ?? 'm').toLowerCase();
    const minutes = unit.startsWith('s') || unit === 'detik' ? n / 60 : unit.startsWith('h') || unit === 'jam' ? n * 60 : n;
    if (minutes > 0) return { kind: 'timer', minutes, label: m[3].trim() };
  }
  m = /^(?:kill|port|stop)\s+:?(\d{2,5})$/i.exec(s);
  if (m) return { kind: 'killport', port: Number(m[1]) };
  m = /^(?:tr|translate|terjemah(?:kan)?)\s+(.+)$/i.exec(s);
  if (m) return { kind: 'translate', text: m[1] };
  m = /^(?:ask|ai|tanya)\s+(.+)$/i.exec(s);
  if (m) return { kind: 'ask', text: m[1] };
  m = /^(?:g|google|search|cari)\s+(.+)$/i.exec(s);
  if (m) return { kind: 'search', text: m[1] };
  if (/^(https?:\/\/)?[\w-]+(\.[\w-]+)+(:\d+)?(\/\S*)?$/i.test(s) && !/\s/.test(s) && !/^\d+(\.\d+)*$/.test(s)) {
    return { kind: 'url', url: /^https?:\/\//i.test(s) ? s : `https://${s}` };
  }
  return null;
}
