import React, { useEffect, useState } from 'react';
import {
  ArrowLeft,
  Brain,
  Check,
  CheckSquare,
  Copy,
  ExternalLink,
  FileText,
  ListChecks,
  Mic,
  Plus,
  RefreshCw,
  Trash2,
} from 'lucide-react';
import type { MeetingNote, MemoryIndexStats } from '../../shared/types';
import { formatClock } from '../utils/format';

interface MeetingsPanelProps {
  meetings: MeetingNote[];
  memoryStats?: MemoryIndexStats;
}

export const MeetingsPanel: React.FC<MeetingsPanelProps> = ({ meetings, memoryStats }) => {
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);
  const [newTitle, setNewTitle] = useState('');
  const [newTranscript, setNewTranscript] = useState('');
  const [saving, setSaving] = useState(false);

  const selected = meetings.find((m) => m.id === selectedId) ?? null;
  const [draftTranscript, setDraftTranscript] = useState('');
  const [draftTab, setDraftTab] = useState<'plan' | 'notepad'>('plan');
  const [newTask, setNewTask] = useState('');
  const [copied, setCopied] = useState(false);
  const [replanning, setReplanning] = useState(false);

  useEffect(() => {
    if (selected) {
      setDraftTranscript(selected.transcript);
    }
  }, [selected?.id, selected?.transcript]);

  const handleCreate = async () => {
    if (!newTranscript.trim() || !window.bubob) return;
    setSaving(true);
    try {
      const created = await window.bubob.createMeetingFromTranscript({
        title: newTitle.trim() || undefined,
        transcript: newTranscript.trim(),
      });
      setNewTitle('');
      setNewTranscript('');
      setCreating(false);
      setSelectedId(created.id);
      setDraftTab('plan');
    } finally {
      setSaving(false);
    }
  };

  if (selected) {
    const doneCount = selected.actionPlan.filter((a) => a.done).length;
    return (
      <div className="py-3 space-y-2.5 panel-enter">
        {/* Detail Header */}
        <div className="flex items-center justify-between gap-2">
          <button
            type="button"
            onClick={() => setSelectedId(null)}
            title="Back"
            className="p-1.5 rounded-lg hover:bg-white/[0.08] text-zinc-400 hover:text-zinc-100"
          >
            <ArrowLeft className="w-3.5 h-3.5" strokeWidth={1.5} />
          </button>
          <div className="flex-1 min-w-0">
            <div className="text-xs font-medium text-zinc-100 truncate">{selected.title}</div>
            <div className="text-[10px] font-mono-num text-zinc-500">
              {new Date(selected.createdAt).toLocaleString([], {
                month: 'short',
                day: 'numeric',
                hour: '2-digit',
                minute: '2-digit',
              })}
              {selected.durationSec > 0 ? ` · ${formatClock(selected.durationSec)}` : ''}
            </div>
          </div>
          <div className="flex items-center gap-1 shrink-0">
            <button
              type="button"
              title="Open .md in Notepad"
              onClick={() => void window.bubob?.openMeetingNotepad(selected.id)}
              className="p-1.5 rounded-lg bg-white/[0.06] hover:bg-white/12 text-zinc-300"
            >
              <ExternalLink className="w-3.5 h-3.5" strokeWidth={1.5} />
            </button>
            <button
              type="button"
              title="Copy Markdown"
              onClick={() => {
                const md = [
                  `# ${selected.title}`,
                  '',
                  selected.summary,
                  '',
                  ...selected.actionPlan.map((a) => `- [${a.done ? 'x' : ' '}] ${a.text}`),
                  '',
                  selected.transcript,
                ].join('\n');
                void window.bubob?.copyTextToClipboard(md);
                setCopied(true);
                window.setTimeout(() => setCopied(false), 1400);
              }}
              className="p-1.5 rounded-lg bg-white/[0.06] hover:bg-white/12 text-zinc-300"
            >
              {copied ? (
                <Check className="w-3.5 h-3.5 text-emerald-400" strokeWidth={1.75} />
              ) : (
                <Copy className="w-3.5 h-3.5" strokeWidth={1.5} />
              )}
            </button>
            <button
              type="button"
              title="Delete brief"
              onClick={async () => {
                await window.bubob?.deleteMeeting(selected.id);
                setSelectedId(null);
              }}
              className="p-1.5 rounded-lg hover:bg-red-500/15 text-zinc-500 hover:text-red-400"
            >
              <Trash2 className="w-3.5 h-3.5" strokeWidth={1.5} />
            </button>
          </div>
        </div>

        {/* Plan / Notepad Toggle */}
        <div className="flex items-center justify-between gap-2">
          <div className="inline-flex rounded-lg bg-white/[0.05] border border-white/[0.08] p-0.5 text-[11px]">
            <button
              type="button"
              onClick={() => setDraftTab('plan')}
              className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md transition-colors ${
                draftTab === 'plan' ? 'bg-zinc-100 text-zinc-950 font-medium' : 'text-zinc-400 hover:text-zinc-200'
              }`}
            >
              <ListChecks className="w-3 h-3" strokeWidth={1.5} />
              <span>Plan</span>
              {selected.actionPlan.length > 0 && (
                <span className="font-mono-num text-[10px]">
                  {doneCount}/{selected.actionPlan.length}
                </span>
              )}
            </button>
            <button
              type="button"
              onClick={() => setDraftTab('notepad')}
              className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md transition-colors ${
                draftTab === 'notepad' ? 'bg-zinc-100 text-zinc-950 font-medium' : 'text-zinc-400 hover:text-zinc-200'
              }`}
            >
              <FileText className="w-3 h-3" strokeWidth={1.5} />
              <span>Notepad</span>
            </button>
          </div>

          <div className="flex items-center gap-1">
            <button
              type="button"
              title="Sync action plan to To-Do"
              onClick={() => void window.bubob?.updateMeeting(selected.id, { pushToTodos: true })}
              className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-white/[0.05] hover:bg-white/10 border border-white/[0.08] text-[11px] text-zinc-300"
            >
              <CheckSquare className="w-3 h-3" strokeWidth={1.5} />
              <span>To-Do</span>
            </button>
            <button
              type="button"
              title="Re-generate summary & plan"
              disabled={replanning}
              onClick={async () => {
                setReplanning(true);
                try {
                  await window.bubob?.updateMeeting(selected.id, {
                    transcript: draftTranscript,
                    resummarize: true,
                  });
                } finally {
                  setReplanning(false);
                }
              }}
              className="p-1.5 rounded-lg bg-white/[0.05] hover:bg-white/10 border border-white/[0.08] text-zinc-300"
            >
              <RefreshCw className={`w-3 h-3 ${replanning ? 'animate-spin' : ''}`} strokeWidth={1.5} />
            </button>
          </div>
        </div>

        {draftTab === 'plan' ? (
          <div className="space-y-2.5">
            {selected.summary && (
              <div className="glass-card rounded-xl p-3 text-xs text-zinc-200 leading-relaxed">
                {selected.summary}
              </div>
            )}

            {selected.matchedMemories && selected.matchedMemories.length > 0 && (
              <div className="flex flex-wrap items-center gap-1">
                <Brain className="w-3 h-3 text-orange-400 shrink-0 mr-0.5" strokeWidth={1.5} />
                {selected.matchedMemories.map((mem, idx) => (
                  <span
                    key={`${mem.fileName}-${idx}`}
                    title={`${mem.fileName} (${mem.matchedTerms.join(', ')})`}
                    className="rounded-md bg-orange-500/10 border border-orange-500/25 px-1.5 py-0.5 text-[10px] font-mono-num text-orange-200 truncate max-w-[155px]"
                  >
                    {mem.title}
                  </span>
                ))}
              </div>
            )}

            {selected.keyPoints.length > 0 && (
              <div className="glass-card rounded-xl p-3 space-y-1">
                {selected.keyPoints.map((pt, i) => (
                  <div key={i} className="text-[11px] text-zinc-300 flex gap-2">
                    <span className="text-orange-400">·</span>
                    <span>{pt}</span>
                  </div>
                ))}
              </div>
            )}

            <div className="glass-card rounded-xl p-2.5 space-y-1.5">
              {selected.actionPlan.map((act) => (
                <div
                  key={act.id}
                  onClick={() => void window.bubob?.updateMeeting(selected.id, { toggleActionId: act.id })}
                  className="flex items-start gap-2 rounded-lg bg-black/25 px-2.5 py-1.5 cursor-pointer hover:bg-black/40 transition-colors"
                >
                  <span
                    className={`mt-0.5 w-3.5 h-3.5 rounded flex items-center justify-center border shrink-0 ${
                      act.done ? 'bg-orange-500 border-orange-500 text-zinc-950' : 'border-white/25'
                    }`}
                  >
                    {act.done && <Check className="w-2.5 h-2.5" strokeWidth={2.5} />}
                  </span>
                  <span
                    className={`text-xs leading-snug ${
                      act.done ? 'line-through text-zinc-500' : 'text-zinc-100'
                    }`}
                  >
                    {act.text}
                    {act.owner ? <span className="text-orange-400 ml-1 font-mono-num">@{act.owner}</span> : null}
                  </span>
                </div>
              ))}

              <div className="flex gap-1.5 pt-1">
                <input
                  value={newTask}
                  onChange={(e) => setNewTask(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' && newTask.trim()) {
                      void window.bubob?.updateMeeting(selected.id, { addActionText: newTask });
                      setNewTask('');
                    }
                  }}
                  placeholder="+ Action item"
                  className="flex-1 glass-input rounded-lg px-2.5 py-1 text-xs"
                />
                <button
                  type="button"
                  onClick={() => {
                    if (!newTask.trim()) return;
                    void window.bubob?.updateMeeting(selected.id, { addActionText: newTask });
                    setNewTask('');
                  }}
                  className="px-2 rounded-lg bg-zinc-100 hover:bg-white text-zinc-950"
                >
                  <Plus className="w-3.5 h-3.5" strokeWidth={2} />
                </button>
              </div>
            </div>
          </div>
        ) : (
          <div className="space-y-2">
            <textarea
              rows={10}
              value={draftTranscript}
              onChange={(e) => setDraftTranscript(e.target.value)}
              onBlur={() => void window.bubob?.updateMeeting(selected.id, { transcript: draftTranscript })}
              className="w-full glass-input rounded-xl p-3 text-xs font-mono-num leading-relaxed resize-none"
            />
          </div>
        )}
      </div>
    );
  }

  return (
    <div className="py-3 space-y-2.5 panel-enter">
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2.5 text-xs text-zinc-300">
          <span className="inline-flex items-center gap-1" title="Synced briefs">
            <FileText className="w-3.5 h-3.5 text-zinc-400" strokeWidth={1.5} />
            <span className="font-mono-num text-zinc-400">{meetings.length}</span>
          </span>
          {(memoryStats?.totalDocs ?? 0) > 0 && (
            <span
              className="inline-flex items-center gap-1 text-[11px] font-mono-num text-zinc-400"
              title={`Antigravity memory active (${memoryStats!.totalDocs} docs: ${memoryStats!.recentTopics.slice(0, 4).join(', ')})`}
            >
              <Brain className="w-3.5 h-3.5 text-orange-400" strokeWidth={1.5} />
              <span>{memoryStats!.totalDocs}</span>
            </span>
          )}
        </div>
        <button
          type="button"
          onClick={() => setCreating((v) => !v)}
          title="New brief note"
          className="inline-flex items-center gap-1 rounded-lg bg-zinc-100 hover:bg-white text-zinc-950 px-2.5 py-1 text-xs font-medium transition-colors"
        >
          <Plus className="w-3.5 h-3.5" strokeWidth={2} />
          <span>New</span>
        </button>
      </div>

      {creating && (
        <div className="glass-card rounded-xl p-2.5 space-y-2">
          <input
            value={newTitle}
            onChange={(e) => setNewTitle(e.target.value)}
            placeholder="Title"
            className="w-full glass-input rounded-lg px-2.5 py-1.5 text-xs"
          />
          <textarea
            rows={4}
            value={newTranscript}
            onChange={(e) => setNewTranscript(e.target.value)}
            placeholder="Paste brief or meeting notes..."
            className="w-full glass-input rounded-lg px-2.5 py-1.5 text-xs resize-none"
          />
          <button
            type="button"
            disabled={saving || !newTranscript.trim()}
            onClick={() => void handleCreate()}
            className="w-full rounded-lg bg-zinc-100 hover:bg-white text-zinc-950 py-1.5 text-xs font-medium disabled:opacity-40"
          >
            {saving ? '...' : 'Generate Plan'}
          </button>
        </div>
      )}

      {meetings.length === 0 ? (
        <div className="glass-card rounded-xl py-8 text-center space-y-1.5">
          <Mic className="w-5 h-5 text-zinc-500 mx-auto" strokeWidth={1.5} />
          <div className="text-xs text-zinc-400">Record a brief on Phone Deck</div>
        </div>
      ) : (
        <div className="space-y-1.5">
          {meetings.map((m) => {
            const done = m.actionPlan.filter((a) => a.done).length;
            return (
              <div
                key={m.id}
                onClick={() => {
                  setSelectedId(m.id);
                  setDraftTab('plan');
                }}
                className="glass-card glass-card-hover rounded-xl p-2.5 cursor-pointer space-y-1"
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-1.5 min-w-0">
                    <span
                      className={`w-1.5 h-1.5 rounded-full shrink-0 ${
                        m.status === 'processing' ? 'bg-orange-500' : 'bg-emerald-400'
                      }`}
                    />
                    <span className="text-xs font-medium text-zinc-100 truncate">{m.title}</span>
                  </div>
                  <span className="text-[10px] font-mono-num text-zinc-500 shrink-0">
                    {m.actionPlan.length > 0 ? `${done}/${m.actionPlan.length}` : formatClock(m.durationSec)}
                  </span>
                </div>
                {m.summary && (
                  <div className="text-[11px] text-zinc-400 line-clamp-2 leading-snug">{m.summary}</div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};
