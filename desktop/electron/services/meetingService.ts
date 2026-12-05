import crypto from 'crypto';
import fs from 'fs';
import os from 'os';
import path from 'path';
import { AppSettings, MeetingActionItem, MeetingMemoryRef, MeetingNote } from '../../shared/types';
import { AntigravityMemoryService } from './antigravityMemoryService';
import { LocalStorageService } from './storage';

interface StructuredPlanOutput {
  title?: string;
  transcript?: string;
  summary: string;
  keyPoints: string[];
  actionPlan: Array<{ text: string; owner?: string }>;
}

const ACTION_VERBS_REGEX =
  /\b(harus|perlu|tolong|buat|bikin|kirim|cek|check|revisi|fix|update|deploy|follow\s*up|siapkan|jadwalkan|konfirmasi|diskusi|hubungi|lapor|selesaikan|deadline|besok|senin|selasa|rabu|kamis|jumat|sabtu|minggu|hari ini|minggu depan|todo|action|next|plan|deliver|review|test)\b/i;

function slugify(input: string): string {
  return (
    input
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 42) || 'brief'
  );
}

function formatDateTag(ts: number): string {
  const d = new Date(ts);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  const hh = String(d.getHours()).padStart(2, '0');
  const mm = String(d.getMinutes()).padStart(2, '0');
  return `${y}${m}${day}-${hh}${mm}`;
}

export function extractLocalSummaryAndPlan(transcript: string, fallbackTitle?: string): StructuredPlanOutput {
  const cleaned = transcript.replace(/\r/g, '').trim();
  if (!cleaned) {
    return {
      title: fallbackTitle || 'Office Brief',
      summary: 'Belum ada transkrip teks. Edit notepad di bawah lalu klik Re-plan untuk menyusun rangkuman & rencana kerja.',
      keyPoints: [],
      actionPlan: [],
    };
  }

  const rawUnits = cleaned
    .split(/(?<=[.!?])\s+|\n+/)
    .map((s) => s.trim())
    .filter((s) => s.length >= 6);

  const units = rawUnits.length > 0 ? rawUnits : [cleaned];

  // Auto-derive crisp title from first meaningful clause if not supplied
  const derivedTitle =
    fallbackTitle?.trim() ||
    units[0]
      .replace(/^(oke|baik|halo|selamat\s+\w+|jadi|nah|ya)[,\s]+/i, '')
      .slice(0, 56)
      .trim() ||
    'Office Brief';

  const actionCandidates: Array<{ text: string; owner?: string }> = [];
  const keyPointCandidates: string[] = [];

  for (const sentence of units) {
    if (ACTION_VERBS_REGEX.test(sentence)) {
      const normalized = sentence.replace(/^[-•*\d.)\s]+/, '').trim();
      if (normalized.length >= 6 && !actionCandidates.some((a) => a.text.toLowerCase() === normalized.toLowerCase())) {
        actionCandidates.push({ text: normalized });
      }
    } else if (keyPointCandidates.length < 5) {
      const normalized = sentence.replace(/^[-•*\d.)\s]+/, '').trim();
      if (normalized.length >= 10) {
        keyPointCandidates.push(normalized);
      }
    }
  }

  // If no explicit action verbs were matched, turn top sentences into structured checklist items
  if (actionCandidates.length === 0) {
    for (const s of units.slice(0, 4)) {
      actionCandidates.push({ text: s.replace(/^[-•*\d.)\s]+/, '').trim() });
    }
  }

  const summarySentences = units.slice(0, 3);
  const summary = summarySentences.join(' ').slice(0, 420);

  return {
    title: derivedTitle,
    summary,
    keyPoints: (keyPointCandidates.length > 0 ? keyPointCandidates : units.slice(0, 3)).slice(0, 5),
    actionPlan: actionCandidates.slice(0, 8),
  };
}

function tryParseJsonBlock(raw: string): StructuredPlanOutput | null {
  const cleaned = raw
    .trim()
    .replace(/^```json\s*/i, '')
    .replace(/^```\s*/i, '')
    .replace(/```\s*$/i, '')
    .trim();
  const start = cleaned.indexOf('{');
  const end = cleaned.lastIndexOf('}');
  if (start === -1 || end === -1 || end <= start) return null;
  try {
    const obj = JSON.parse(cleaned.slice(start, end + 1)) as {
      title?: string;
      transcript?: string;
      summary?: string;
      keyPoints?: unknown;
      actionPlan?: unknown;
    };
    const keyPoints = Array.isArray(obj.keyPoints)
      ? obj.keyPoints.map((x) => String(x).trim()).filter(Boolean)
      : [];
    const actionPlan: Array<{ text: string; owner?: string }> = Array.isArray(obj.actionPlan)
      ? obj.actionPlan
          .map((item): { text: string; owner?: string } | null => {
            if (typeof item === 'string') return { text: item.trim() };
            if (item && typeof item === 'object') {
              const rec = item as { text?: unknown; task?: unknown; owner?: unknown };
              const text = String(rec.text ?? rec.task ?? '').trim();
              if (!text) return null;
              return { text, owner: rec.owner ? String(rec.owner).trim() : undefined };
            }
            return null;
          })
          .filter((x): x is { text: string; owner?: string } => Boolean(x && x.text))
      : [];
    return {
      title: obj.title?.trim(),
      transcript: obj.transcript?.trim(),
      summary: String(obj.summary ?? '').trim(),
      keyPoints,
      actionPlan,
    };
  } catch {
    return null;
  }
}

export class MeetingNotesService {
  private items: MeetingNote[];
  private readonly notesDir: string;
  private readonly audioDir: string;
  private onChanged?: () => void;

  constructor(
    private readonly storage: LocalStorageService,
    private settings: AppSettings,
    customNotesDir?: string,
    private readonly memoryService?: AntigravityMemoryService,
  ) {
    this.notesDir = customNotesDir ?? path.join(os.homedir(), 'Documents', 'Bubob Notes');
    this.audioDir = path.join(this.notesDir, 'audio');
    fs.mkdirSync(this.audioDir, { recursive: true });
    this.items = storage.loadMeetings();
  }

  setChangeListener(listener: () => void): void {
    this.onChanged = listener;
  }

  updateSettings(settings: AppSettings): void {
    this.settings = settings;
  }

  getNotesDir(): string {
    return this.notesDir;
  }

  list(): MeetingNote[] {
    return this.items.slice(0, 40);
  }

  getById(id: string): MeetingNote | undefined {
    return this.items.find((m) => m.id === id);
  }

  async createFromTranscript(params: {
    title?: string;
    transcript: string;
    durationSec?: number;
    source?: MeetingNote['source'];
  }): Promise<MeetingNote> {
    const now = Date.now();
    const id = crypto.randomUUID();
    const transcript = params.transcript.trim();
    const initial: MeetingNote = {
      id,
      title: params.title?.trim() || `Brief ${new Date(now).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}`,
      createdAt: now,
      updatedAt: now,
      durationSec: Math.max(0, Math.round(params.durationSec ?? 0)),
      source: params.source ?? 'phone_live',
      status: 'processing',
      transcript,
      summary: '',
      keyPoints: [],
      actionPlan: [],
    };
    this.items.unshift(initial);
    this.persist();

    const mem = this.memoryService?.retrieveRelevantContext(transcript, { hintTitle: params.title });
    initial.matchedMemories = mem?.matched ?? [];

    try {
      const structured = await this.summarizeTranscript(transcript, params.title, mem?.promptBlock);
      this.applyStructuredResult(initial, structured);
      initial.status = 'ready';
    } catch {
      const local = extractLocalSummaryAndPlan(transcript, params.title);
      this.applyStructuredResult(initial, local);
      initial.status = 'ready';
    }
    this.writeMarkdownFile(initial);
    this.persist();
    return initial;
  }

  async createFromAudioBuffer(params: {
    title?: string;
    audioBuffer: Buffer;
    mimeType?: string;
    durationSec?: number;
    locale?: string;
    extraNotes?: string;
  }): Promise<MeetingNote> {
    const now = Date.now();
    const id = crypto.randomUUID();
    const ext = (params.mimeType || '').includes('mp4') || (params.mimeType || '').includes('m4a') ? 'm4a' : 'wav';
    const fileName = `${formatDateTag(now)}-${slugify(params.title || 'brief')}.${ext}`;
    const audioPath = path.join(this.audioDir, fileName);
    fs.writeFileSync(audioPath, params.audioBuffer);

    const note: MeetingNote = {
      id,
      title: params.title?.trim() || `Brief ${new Date(now).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}`,
      createdAt: now,
      updatedAt: now,
      durationSec: Math.max(0, Math.round(params.durationSec ?? 0)),
      source: 'phone_audio',
      status: 'processing',
      transcript: params.extraNotes?.trim() || '',
      summary: '',
      keyPoints: [],
      actionPlan: [],
      audioFilePath: audioPath,
    };

    this.items.unshift(note);
    this.persist();

    const preMem = this.memoryService?.retrieveRelevantContext(params.extraNotes || '', {
      hintTitle: params.title,
    });

    try {
      const aiRes = await this.transcribeAndPlanAudio({
        audioBuffer: params.audioBuffer,
        mimeType: params.mimeType || 'audio/wav',
        locale: params.locale || 'id-ID',
        hintTitle: params.title,
        extraNotes: params.extraNotes,
        memoryContextBlock: preMem?.promptBlock,
      });
      this.applyStructuredResult(note, aiRes);

      // Second-pass memory retrieval against the newly transcribed spoken content
      const postMem = this.memoryService?.retrieveRelevantContext(note.transcript, {
        hintTitle: note.title,
      });
      note.matchedMemories = postMem?.matched ?? preMem?.matched ?? [];

      // If newly matched deep memory docs were discovered from the spoken transcript, refine plan once with them
      if (
        postMem &&
        postMem.matched.length > 0 &&
        postMem.promptBlock &&
        postMem.promptBlock !== (preMem?.promptBlock ?? '')
      ) {
        try {
          const refined = await this.summarizeTranscript(note.transcript, note.title, postMem.promptBlock);
          this.applyStructuredResult(note, { ...refined, transcript: note.transcript });
        } catch {
          // Keep initial AI plan if refinement fails
        }
      }

      note.status = 'ready';
      note.error = undefined;
    } catch (err) {
      const errMsg = err instanceof Error ? err.message : String(err);
      if (params.extraNotes?.trim()) {
        const local = extractLocalSummaryAndPlan(params.extraNotes.trim(), params.title);
        this.applyStructuredResult(note, local);
        note.matchedMemories = preMem?.matched ?? [];
        note.status = 'ready';
        note.error = `Audio tersimpan (${path.basename(audioPath)}). AI audio note: ${errMsg}`;
      } else {
        note.transcript = `[Rekaman audio tersimpan di ${audioPath}]\n\nTambahkan Gemini / OpenAI API key di Settings Desktop agar rekaman audio langsung ditranskrip otomatis, atau gunakan mode Live Speech di HP untuk transkrip gratis tanpa API key.`;
        note.summary = 'Audio berhasil direkam & disinkronkan ke PC. Siap ditranskrip atau diedit manual.';
        note.actionPlan = [
          {
            id: crypto.randomUUID(),
            text: 'Isi Gemini API Key di Settings Desktop (atau gunakan mode Live Speech) untuk auto-transkrip audio',
            done: false,
          },
        ];
        note.status = 'ready';
        note.error = errMsg;
      }
    }

    this.writeMarkdownFile(note);
    this.persist();
    return note;
  }

  async updateMeeting(
    id: string,
    patch: {
      title?: string;
      transcript?: string;
      summary?: string;
      toggleActionId?: string;
      addActionText?: string;
      resummarize?: boolean;
    },
  ): Promise<MeetingNote | null> {
    const note = this.items.find((m) => m.id === id);
    if (!note) return null;

    if (typeof patch.title === 'string' && patch.title.trim()) {
      note.title = patch.title.trim();
    }
    if (typeof patch.transcript === 'string') {
      note.transcript = patch.transcript;
    }
    if (typeof patch.summary === 'string') {
      note.summary = patch.summary;
    }
    if (patch.toggleActionId) {
      const target = note.actionPlan.find((a) => a.id === patch.toggleActionId);
      if (target) target.done = !target.done;
    }
    if (patch.addActionText?.trim()) {
      note.actionPlan.push({
        id: crypto.randomUUID(),
        text: patch.addActionText.trim(),
        done: false,
      });
    }
    if (patch.resummarize) {
      note.status = 'processing';
      this.persist();
      const mem = this.memoryService?.retrieveRelevantContext(note.transcript, { hintTitle: note.title });
      note.matchedMemories = mem?.matched ?? [];
      try {
        const res = await this.summarizeTranscript(note.transcript, note.title, mem?.promptBlock);
        this.applyStructuredResult(note, res);
      } catch {
        const local = extractLocalSummaryAndPlan(note.transcript, note.title);
        this.applyStructuredResult(note, local);
      }
      note.status = 'ready';
    }

    note.updatedAt = Date.now();
    this.writeMarkdownFile(note);
    this.persist();
    return note;
  }

  deleteMeeting(id: string): boolean {
    const before = this.items.length;
    this.items = this.items.filter((m) => m.id !== id);
    if (this.items.length !== before) {
      this.persist();
      return true;
    }
    return false;
  }

  private applyStructuredResult(note: MeetingNote, out: StructuredPlanOutput): void {
    if (out.title && out.title.trim()) {
      note.title = out.title.trim();
    }
    if (out.transcript && out.transcript.trim()) {
      note.transcript = out.transcript.trim();
    }
    note.summary = out.summary.trim() || note.summary;
    note.keyPoints = out.keyPoints;
    const prevDoneByText = new Map(note.actionPlan.map((a) => [a.text.toLowerCase(), a.done]));
    note.actionPlan = out.actionPlan.map((a): MeetingActionItem => ({
      id: crypto.randomUUID(),
      text: a.text,
      owner: a.owner,
      done: prevDoneByText.get(a.text.toLowerCase()) ?? false,
    }));
    note.updatedAt = Date.now();
  }

  private writeMarkdownFile(note: MeetingNote): void {
    try {
      fs.mkdirSync(this.notesDir, { recursive: true });
      const filePath =
        note.markdownFilePath && fs.existsSync(path.dirname(note.markdownFilePath))
          ? note.markdownFilePath
          : path.join(this.notesDir, `${formatDateTag(note.createdAt)}-${slugify(note.title)}.md`);

      const lines: string[] = [
        `# ${note.title}`,
        '',
        `- Tanggal: ${new Date(note.createdAt).toLocaleString()}`,
        `- Durasi: ${note.durationSec}s`,
        '',
        '## Ringkasan',
        note.summary || '-',
        '',
      ];

      if (note.keyPoints.length > 0) {
        lines.push('## Poin Penting');
        for (const p of note.keyPoints) lines.push(`- ${p}`);
        lines.push('');
      }

      if (note.actionPlan.length > 0) {
        lines.push('## Rencana & Action Plan');
        for (const a of note.actionPlan) {
          lines.push(`- [${a.done ? 'x' : ' '}] ${a.text}${a.owner ? ` (@${a.owner})` : ''}`);
        }
        lines.push('');
      }

      if (note.matchedMemories && note.matchedMemories.length > 0) {
        lines.push('## Konteks Memori Antigravity');
        for (const m of note.matchedMemories) {
          lines.push(`- ${m.title} (\`${m.fileName}\`) — cocok: ${m.matchedTerms.join(', ')}`);
        }
        lines.push('');
      }

      lines.push('## Transkrip Lengkap', '', note.transcript || '-', '');
      fs.writeFileSync(filePath, lines.join('\n'), 'utf8');
      note.markdownFilePath = filePath;
    } catch {
      // Ignore disk write issues on read-only paths
    }
  }

  private async transcribeAndPlanAudio(params: {
    audioBuffer: Buffer;
    mimeType: string;
    locale: string;
    hintTitle?: string;
    extraNotes?: string;
    memoryContextBlock?: string;
  }): Promise<StructuredPlanOutput> {
    const provider = this.settings.visionProvider || 'gemini';
    const apiKey = (this.settings.visionApiKey || (provider === 'openrouter' ? this.settings.openRouterApiKey : '')).trim();
    if (!apiKey) {
      throw new Error('API key belum diisi di Settings Desktop');
    }

    const instruction = [
      'Kamu adalah asisten notulis rapat kantor dan perencana kerja yang sangat rapi, tajam, dan paham konteks proyek user.',
      `Bahasa utama pembicara: ${params.locale} (pertahankan bahasa asli pembicara, biasanya Bahasa Indonesia / campuran istilah teknis Inggris).`,
      'Dengarkan audio brief/meeting ini secara menyeluruh lalu kembalikan HANYA valid JSON dengan skema persis berikut:',
      '{"title":"Judul singkat meeting","transcript":"Transkrip lengkap yang rapi & mudah dibaca","summary":"Ringkasan padat 2-4 kalimat","keyPoints":["poin penting 1","poin penting 2"],"actionPlan":[{"text":"Langkah kerja konkret 1 yang relevan dengan konteks proyek","owner":"opsional"}]}',
      params.memoryContextBlock
        ? `\nKONTEKS MEMORI KERJA USER (dari Antigravity — gunakan untuk memahami istilah proyek seperti LM, magang, dashboard, Agronow, holding, Monev, dll. agar rencana kerja jauh lebih akurat & siap eksekusi):\n${params.memoryContextBlock}`
        : '',
      params.hintTitle ? `Judul hint dari user: ${params.hintTitle}` : '',
      params.extraNotes ? `Catatan tambahan dari user: ${params.extraNotes}` : '',
    ]
      .filter(Boolean)
      .join('\n');

    if (provider === 'gemini') {
      const model = this.settings.visionModel.trim() || 'gemini-2.5-flash';
      const base64Audio = params.audioBuffer.toString('base64');
      const res = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(apiKey)}`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            contents: [
              {
                role: 'user',
                parts: [
                  { text: instruction },
                  {
                    inline_data: {
                      mime_type: params.mimeType,
                      data: base64Audio,
                    },
                  },
                ],
              },
            ],
            generationConfig: { responseMimeType: 'application/json' },
          }),
        },
      );
      const json = (await res.json()) as any;
      if (!res.ok) {
        throw new Error(json?.error?.message || `Gemini audio error (${res.status})`);
      }
      const rawText =
        json?.candidates?.[0]?.content?.parts
          ?.map((p: { text?: string }) => p.text ?? '')
          .join('')
          .trim() || '';
      const parsed = tryParseJsonBlock(rawText);
      if (parsed) return parsed;
      return {
        ...extractLocalSummaryAndPlan(rawText, params.hintTitle),
        transcript: rawText,
      };
    }

    if (provider === 'openai') {
      // Step 1: Whisper transcription
      const form = new FormData();
      const blob = new Blob([new Uint8Array(params.audioBuffer)], { type: params.mimeType });
      form.append('file', blob, 'meeting.wav');
      form.append('model', 'whisper-1');
      const trRes = await fetch('https://api.openai.com/v1/audio/transcriptions', {
        method: 'POST',
        headers: { Authorization: `Bearer ${apiKey}` },
        body: form,
      });
      const trJson = (await trRes.json()) as { text?: string; error?: { message?: string } };
      if (!trRes.ok) {
        throw new Error(trJson?.error?.message || `OpenAI Whisper error (${trRes.status})`);
      }
      const transcript = (trJson.text || '').trim();
      const postMem = this.memoryService?.retrieveRelevantContext(transcript, { hintTitle: params.hintTitle });
      const plan = await this.summarizeTranscript(transcript, params.hintTitle, postMem?.promptBlock || params.memoryContextBlock);
      return { ...plan, transcript };
    }

    throw new Error(`Provider ${provider} tidak mendukung upload audio langsung — pilih Google Gemini atau OpenAI di Settings, atau pakai mode Live Speech.`);
  }

  private async summarizeTranscript(
    transcript: string,
    hintTitle?: string,
    memoryContextBlock?: string,
  ): Promise<StructuredPlanOutput> {
    const clean = transcript.trim();
    if (!clean) return extractLocalSummaryAndPlan('', hintTitle);

    const provider = this.settings.visionProvider || 'gemini';
    const apiKey = (this.settings.visionApiKey || (provider === 'openrouter' ? this.settings.openRouterApiKey : '')).trim();
    if (!apiKey) {
      return extractLocalSummaryAndPlan(clean, hintTitle);
    }

    const prompt = [
      'Susun rangkuman rapat/brief dan action plan konkret yang langsung bisa dieksekusi dari transkrip berikut, dalam bahasa yang sama dengan transkrip.',
      'Jika konteks memori Antigravity relevan dengan apa yang dibahas (misal data LM, magang, dashboard, Agronow, holding, Monev, dsb.), kaitkan langkah kerja ke modul/sistem yang tepat.',
      'Kembalikan HANYA JSON valid:',
      '{"title":"Judul singkat","summary":"Ringkasan padat 2-4 kalimat","keyPoints":["poin 1"],"actionPlan":[{"text":"Langkah konkret","owner":"opsional"}]}',
      memoryContextBlock ? `\nKONTEKS MEMORI ANTIGRAVITY USER:\n${memoryContextBlock}\n` : '',
      hintTitle ? `Judul hint: ${hintTitle}` : '',
      'Transkrip:',
      clean,
    ]
      .filter(Boolean)
      .join('\n');

    if (provider === 'gemini') {
      const model = this.settings.visionModel.trim() || 'gemini-2.5-flash';
      const res = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(apiKey)}`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            contents: [{ role: 'user', parts: [{ text: prompt }] }],
            generationConfig: { responseMimeType: 'application/json' },
          }),
        },
      );
      const json = (await res.json()) as any;
      if (res.ok) {
        const text =
          json?.candidates?.[0]?.content?.parts
            ?.map((p: { text?: string }) => p.text ?? '')
            .join('')
            .trim() || '';
        const parsed = tryParseJsonBlock(text);
        if (parsed) return parsed;
      }
    } else if (provider === 'openai' || provider === 'openrouter') {
      const endpoint =
        provider === 'openrouter'
          ? 'https://openrouter.ai/api/v1/chat/completions'
          : 'https://api.openai.com/v1/chat/completions';
      const model = this.settings.visionModel.trim() || (provider === 'openrouter' ? 'google/gemini-2.5-flash' : 'gpt-4o-mini');
      const res = await fetch(endpoint, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${apiKey}`,
        },
        body: JSON.stringify({
          model,
          messages: [{ role: 'user', content: prompt }],
        }),
      });
      const json = (await res.json()) as any;
      if (res.ok) {
        const text = String(json?.choices?.[0]?.message?.content ?? '');
        const parsed = tryParseJsonBlock(text);
        if (parsed) return parsed;
      }
    }

    return extractLocalSummaryAndPlan(clean, hintTitle);
  }

  private persist(): void {
    if (this.items.length > 60) {
      this.items = this.items.slice(0, 60);
    }
    this.storage.saveMeetings(this.items);
    this.onChanged?.();
  }
}
