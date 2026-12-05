import React, { useState } from 'react';
import {
  Check,
  Copy,
  FileText,
  Image as ImageIcon,
  Link2,
  Pin,
  Plus,
  ScanText,
  Search,
  Trash2,
} from 'lucide-react';
import type { ClipboardState } from '../../shared/types';

interface ClipboardPanelProps {
  clipboard: ClipboardState;
}

export const ClipboardPanel: React.FC<ClipboardPanelProps> = ({ clipboard }) => {
  const [tab, setTab] = useState<'history' | 'snippets'>('history');
  const [query, setQuery] = useState('');
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [ocrBusyId, setOcrBusyId] = useState<string | null>(null);
  const [ocrError, setOcrError] = useState<string | null>(null);

  const [snipTitle, setSnipTitle] = useState('');
  const [snipBody, setSnipBody] = useState('');
  const [snipTag, setSnipTag] = useState('dev');

  const filteredItems = clipboard.items.filter((i) =>
    !query.trim() || i.text.toLowerCase().includes(query.trim().toLowerCase()),
  );

  const filteredSnippets = clipboard.snippets.filter((s) =>
    !query.trim() ||
    s.title.toLowerCase().includes(query.trim().toLowerCase()) ||
    s.body.toLowerCase().includes(query.trim().toLowerCase()) ||
    s.tag.toLowerCase().includes(query.trim().toLowerCase()),
  );

  const markCopied = (id: string) => {
    setCopiedId(id);
    window.setTimeout(() => setCopiedId((prev) => (prev === id ? null : prev)), 1400);
  };

  const handleOcr = async (id: string, imageDataUrl: string) => {
    if (!window.bubob) return;
    setOcrBusyId(id);
    setOcrError(null);
    try {
      await window.bubob.ocrClipboardImage(imageDataUrl);
      markCopied(id);
    } catch (err) {
      setOcrError(err instanceof Error ? err.message : String(err));
    } finally {
      setOcrBusyId(null);
    }
  };

  const handleAddSnippet = async () => {
    if (!snipTitle.trim() || !snipBody.trim() || !window.bubob) return;
    await window.bubob.addSnippet({ title: snipTitle, body: snipBody, tag: snipTag });
    setSnipTitle('');
    setSnipBody('');
  };

  return (
    <div className="py-3 space-y-3">
      {/* Mode Switch + Search */}
      <div className="flex items-center gap-2">
        <div className="inline-flex rounded-lg bg-white/5 border border-white/8 p-0.5 text-[11px]">
          <button
            type="button"
            onClick={() => setTab('history')}
            className={`px-2.5 py-1 rounded-md transition-colors ${
              tab === 'history' ? 'bg-zinc-100 text-zinc-950 font-medium' : 'text-zinc-400 hover:text-zinc-200'
            }`}
          >
            History ({clipboard.items.length})
          </button>
          <button
            type="button"
            onClick={() => setTab('snippets')}
            className={`px-2.5 py-1 rounded-md transition-colors ${
              tab === 'snippets' ? 'bg-zinc-100 text-zinc-950 font-medium' : 'text-zinc-400 hover:text-zinc-200'
            }`}
          >
            Snippets ({clipboard.snippets.length})
          </button>
        </div>

        <div className="flex-1 relative">
          <Search className="w-3.5 h-3.5 text-zinc-500 absolute left-2.5 top-1/2 -translate-y-1/2" strokeWidth={1.6} />
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search"
            className="w-full glass-input rounded-lg pl-8 pr-2.5 py-1 text-xs"
          />
        </div>

        {tab === 'history' && clipboard.items.some((i) => !i.pinned) && (
          <button
            type="button"
            onClick={() => void window.bubob?.clearClipboardHistory()}
            className="text-[11px] text-zinc-400 hover:text-zinc-100 px-2 py-1 rounded-md hover:bg-white/5"
          >
            Clear
          </button>
        )}
      </div>

      {ocrError && (
        <div className="rounded-lg border border-red-400/30 bg-red-500/10 px-2.5 py-1.5 text-[11px] text-red-200">
          OCR failed: {ocrError}
        </div>
      )}

      {tab === 'history' ? (
        <div className="space-y-1.5">
          {filteredItems.length === 0 ? (
            <div className="py-8 text-center text-xs text-zinc-500">
              Copy text, links, or images on Windows to see them here
            </div>
          ) : (
            filteredItems.map((item) => (
              <div
                key={item.id}
                className="glass-card glass-card-hover rounded-xl p-2.5 flex items-start gap-2.5 transition-colors"
              >
                <div className="w-6 h-6 rounded-md bg-white/5 border border-white/8 flex items-center justify-center shrink-0 mt-0.5 text-zinc-400">
                  {item.kind === 'image' ? (
                    <ImageIcon className="w-3.5 h-3.5" strokeWidth={1.6} />
                  ) : item.kind === 'link' ? (
                    <Link2 className="w-3.5 h-3.5 text-orange-400" strokeWidth={1.5} />
                  ) : (
                    <FileText className="w-3.5 h-3.5" strokeWidth={1.6} />
                  )}
                </div>

                <div
                  className="flex-1 min-w-0 cursor-pointer"
                  onClick={async () => {
                    await window.bubob?.copyClipboardItem(item.id);
                    markCopied(item.id);
                  }}
                >
                  {item.kind === 'image' && item.imageDataUrl ? (
                    <img
                      src={item.imageDataUrl}
                      alt={item.text}
                      className="max-h-20 rounded-md border border-white/10 object-contain mb-1"
                    />
                  ) : (
                    <div className="text-xs text-zinc-100 line-clamp-2 break-words">{item.text}</div>
                  )}
                  <div className="text-[10px] font-mono-num text-zinc-500 mt-0.5">
                    {item.kind} · {new Date(item.createdAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                  </div>
                </div>

                <div className="flex items-center gap-1 shrink-0">
                  {item.kind === 'image' && item.imageDataUrl && (
                    <button
                      type="button"
                      disabled={ocrBusyId === item.id}
                      onClick={() => void handleOcr(item.id, item.imageDataUrl!)}
                      title="Extract text (OCR)"
                      className="p-1.5 rounded-md hover:bg-white/10 text-zinc-400 hover:text-orange-400"
                    >
                      <ScanText className="w-3.5 h-3.5" strokeWidth={1.6} />
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={async () => {
                      await window.bubob?.copyClipboardItem(item.id);
                      markCopied(item.id);
                    }}
                    title="Copy"
                    className="p-1.5 rounded-md hover:bg-white/10 text-zinc-400 hover:text-zinc-100"
                  >
                    {copiedId === item.id ? (
                      <Check className="w-3.5 h-3.5 text-emerald-400" strokeWidth={1.8} />
                    ) : (
                      <Copy className="w-3.5 h-3.5" strokeWidth={1.6} />
                    )}
                  </button>
                  <button
                    type="button"
                    onClick={() => void window.bubob?.togglePinClipboard(item.id)}
                    title={item.pinned ? 'Unpin' : 'Pin'}
                    className={`p-1.5 rounded-md hover:bg-white/10 ${
                      item.pinned ? 'text-orange-400' : 'text-zinc-500 hover:text-zinc-200'
                    }`}
                  >
                    <Pin className="w-3.5 h-3.5" strokeWidth={1.6} />
                  </button>
                  <button
                    type="button"
                    onClick={() => void window.bubob?.deleteClipboardItem(item.id)}
                    title="Delete"
                    className="p-1.5 rounded-md hover:bg-white/10 text-zinc-500 hover:text-red-400"
                  >
                    <Trash2 className="w-3.5 h-3.5" strokeWidth={1.6} />
                  </button>
                </div>
              </div>
            ))
          )}
        </div>
      ) : (
        <div className="space-y-3">
          {/* Add Snippet Form */}
          <div className="glass-card rounded-xl p-2.5 space-y-2">
            <div className="grid grid-cols-3 gap-1.5">
              <input
                value={snipTitle}
                onChange={(e) => setSnipTitle(e.target.value)}
                placeholder="Snippet title"
                className="col-span-2 glass-input rounded-lg px-2.5 py-1 text-xs"
              />
              <input
                value={snipTag}
                onChange={(e) => setSnipTag(e.target.value)}
                placeholder="Tag"
                className="glass-input rounded-lg px-2 py-1 text-xs font-mono-num"
              />
            </div>
            <div className="flex gap-1.5">
              <textarea
                rows={2}
                value={snipBody}
                onChange={(e) => setSnipBody(e.target.value)}
                placeholder="Reusable text, command, or prompt"
                className="flex-1 glass-input rounded-lg px-2.5 py-1.5 text-xs resize-none"
              />
              <button
                type="button"
                onClick={() => void handleAddSnippet()}
                className="px-2.5 rounded-lg bg-zinc-100 hover:bg-white text-zinc-950 font-medium text-xs flex items-center justify-center"
              >
                <Plus className="w-4 h-4" strokeWidth={2} />
              </button>
            </div>
          </div>

          {/* Saved Snippets */}
          <div className="space-y-1.5">
            {filteredSnippets.length === 0 ? (
              <div className="py-6 text-center text-xs text-zinc-500">No saved snippets</div>
            ) : (
              filteredSnippets.map((s) => (
                <div
                  key={s.id}
                  className="glass-card glass-card-hover rounded-xl p-2.5 flex items-start justify-between gap-2"
                >
                  <div
                    className="min-w-0 flex-1 cursor-pointer"
                    onClick={async () => {
                      await window.bubob?.copyTextToClipboard(s.body);
                      markCopied(s.id);
                    }}
                  >
                    <div className="flex items-center gap-2">
                      <span className="text-xs font-medium text-zinc-100 truncate">{s.title}</span>
                      <span className="text-[10px] font-mono-num text-zinc-500">{s.tag}</span>
                    </div>
                    <div className="text-[11px] text-zinc-400 line-clamp-2 mt-0.5">{s.body}</div>
                  </div>
                  <div className="flex items-center gap-1 shrink-0">
                    <button
                      type="button"
                      onClick={async () => {
                        await window.bubob?.copyTextToClipboard(s.body);
                        markCopied(s.id);
                      }}
                      className="p-1.5 rounded-md hover:bg-white/10 text-zinc-400 hover:text-zinc-100"
                    >
                      {copiedId === s.id ? (
                        <Check className="w-3.5 h-3.5 text-emerald-400" strokeWidth={1.8} />
                      ) : (
                        <Copy className="w-3.5 h-3.5" strokeWidth={1.6} />
                      )}
                    </button>
                    <button
                      type="button"
                      onClick={() => void window.bubob?.deleteSnippet(s.id)}
                      className="p-1.5 rounded-md hover:bg-white/10 text-zinc-500 hover:text-red-400"
                    >
                      <Trash2 className="w-3.5 h-3.5" strokeWidth={1.6} />
                    </button>
                  </div>
                </div>
              ))
            )}
          </div>
        </div>
      )}
    </div>
  );
};
