import React, { useState } from 'react';
import { Check, Copy, Eye, EyeOff, Send } from 'lucide-react';
import type { ScreenChatMessage } from '../../shared/types';

interface AskScreenPanelProps {
  messages: ScreenChatMessage[];
  onSend: (question: string, includeScreen: boolean) => Promise<void>;
  onClear: () => void;
}

const QUICK_PROMPTS = ['Explain what is on my screen', 'Find the bug here', 'Summarize this'];

export const AskScreenPanel: React.FC<AskScreenPanelProps> = ({ messages, onSend, onClear }) => {
  const [input, setInput] = useState('');
  const [includeScreen, setIncludeScreen] = useState(true);
  const [busy, setBusy] = useState(false);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const submit = async (text: string) => {
    const q = text.trim();
    if (!q || busy) return;
    setInput('');
    setBusy(true);
    try {
      await onSend(q, includeScreen);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="py-3 flex flex-col gap-2.5 text-xs">
      <div className="flex items-center justify-between">
        <span className="text-zinc-300 font-medium">Ask Bubob about your screen</span>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setIncludeScreen((v) => !v)}
            className={`inline-flex items-center gap-1 rounded-md px-2 py-0.5 text-[11px] border transition-colors ${
              includeScreen
                ? 'border-orange-500/40 bg-orange-500/15 text-orange-200'
                : 'border-white/10 bg-white/5 text-zinc-400'
            }`}
          >
            {includeScreen ? <Eye className="w-3 h-3 text-orange-400" strokeWidth={1.5} /> : <EyeOff className="w-3 h-3" strokeWidth={1.5} />}
            <span>{includeScreen ? 'Screen on' : 'Text only'}</span>
          </button>
          {messages.length > 0 && (
            <button
              type="button"
              onClick={onClear}
              className="text-[11px] text-zinc-500 hover:text-zinc-200"
            >
              Clear
            </button>
          )}
        </div>
      </div>

      <div className="space-y-2 max-h-64 overflow-y-auto island-scroll">
        {messages.length === 0 ? (
          <div className="glass-card rounded-xl p-3 space-y-2">
            <p className="text-[11px] text-zinc-400 leading-relaxed">
              Ask anything about what is visible on your screen. Press{' '}
              <span className="font-mono-num text-zinc-200 border border-white/10 rounded px-1 py-0.5">
                Alt+Shift+B
              </span>{' '}
              anytime to open.
            </p>
            <div className="flex flex-wrap gap-1.5">
              {QUICK_PROMPTS.map((p) => (
                <button
                  key={p}
                  type="button"
                  onClick={() => void submit(p)}
                  className="rounded-lg bg-white/5 hover:bg-white/10 border border-white/10 px-2.5 py-1 text-[11px] text-zinc-200 transition-colors"
                >
                  {p}
                </button>
              ))}
            </div>
          </div>
        ) : (
          messages.map((m) => (
            <div
              key={m.id}
              className={`rounded-xl p-2.5 border ${
                m.role === 'user'
                  ? 'bg-white/6 border-white/10 text-zinc-100'
                  : 'bg-black/30 border-white/8 text-zinc-100'
              }`}
            >
              <div className="flex items-center justify-between mb-1">
                <span className="text-[10px] font-mono-num text-zinc-500">
                  {m.role === 'user' ? (m.withScreen ? 'you · screen' : 'you') : m.model || 'bubob'}
                </span>
                {m.role === 'assistant' && (
                  <button
                    type="button"
                    onClick={() => {
                      void navigator.clipboard.writeText(m.text);
                      setCopiedId(m.id);
                      window.setTimeout(() => setCopiedId(null), 1200);
                    }}
                    className="p-0.5 text-zinc-500 hover:text-white"
                    title="Copy response"
                  >
                    {copiedId === m.id ? <Check className="w-3 h-3 text-emerald-400" /> : <Copy className="w-3 h-3" />}
                  </button>
                )}
              </div>
              <div className="whitespace-pre-wrap text-xs leading-relaxed select-text">{m.text}</div>
            </div>
          ))
        )}
        {busy && (
          <div className="rounded-xl bg-black/30 border border-white/8 px-2.5 py-2 text-[11px] font-mono-num text-zinc-400">
            {includeScreen ? 'Capturing screen & asking AI...' : 'Thinking...'}
          </div>
        )}
      </div>

      <form
        onSubmit={(e) => {
          e.preventDefault();
          void submit(input);
        }}
        className="flex items-center gap-1.5"
      >
        <input
          value={input}
          onChange={(e) => setInput(e.target.value)}
          placeholder="Ask about your screen"
          disabled={busy}
          className="flex-1 glass-input rounded-lg px-2.5 py-2 text-xs disabled:opacity-50"
        />
        <button
          type="submit"
          disabled={busy || !input.trim()}
          className="p-2 rounded-lg bg-zinc-100 hover:bg-white text-zinc-950 disabled:opacity-40 transition-colors"
          title="Send"
        >
          <Send className="w-3.5 h-3.5" strokeWidth={1.8} />
        </button>
      </form>
    </div>
  );
};
