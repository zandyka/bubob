import fs from 'fs';
import os from 'os';
import path from 'path';
import { describe, expect, it } from 'vitest';
import { AntigravityMemoryService } from '../electron/services/antigravityMemoryService';
import { MeetingNotesService, extractLocalSummaryAndPlan } from '../electron/services/meetingService';
import { DEFAULT_SETTINGS, LocalStorageService } from '../electron/services/storage';

describe('MeetingNotesService + AntigravityMemoryService', () => {
  it('extracts structured Indonesian summary and action plan locally without an API key', () => {
    const out = extractLocalSummaryAndPlan(
      'Halo tim, hari ini kita bahas rilis aplikasi mobile. Tolong buat halaman dashboard baru dan perbaiki bug login sebelum besok sore. Setelah itu kirim laporan hasil testing ke pak Budi.',
      'Brief Rilis Mobile',
    );
    expect(out.title).toBe('Brief Rilis Mobile');
    expect(out.summary.length).toBeGreaterThan(20);
    expect(out.actionPlan.length).toBeGreaterThanOrEqual(2);
  });

  it('retrieves relevant Antigravity memory docs (LM, magang, dashboard) and attaches them to generated briefs', async () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'bubob-meet-'));
    const brainDir = path.join(tmpDir, 'brain');
    const convA = path.join(brainDir, 'conv-lm');
    const convB = path.join(brainDir, 'conv-magang');
    fs.mkdirSync(convA, { recursive: true });
    fs.mkdirSync(convB, { recursive: true });

    fs.writeFileSync(
      path.join(convA, 'lm-progress.md'),
      '# Progress Data LM & Dashboard Holding\nSinkronisasi data LM dari Google Sheets ke dashboard pelatihan holding sudah berjalan 80%.',
      'utf8',
    );
    fs.writeFileSync(
      path.join(convB, 'monev-magang.md'),
      '# Laporan Magang Monev Helper\nAutomasi laporan harian magang dan auto-isi darurat pukul 17:30.',
      'utf8',
    );

    const memorySvc = new AntigravityMemoryService({ brainDir, knowledgeDir: path.join(tmpDir, 'knowledge') });
    expect(memorySvc.getStats().totalDocs).toBe(2);

    const notesDir = path.join(tmpDir, 'notes');
    const storage = new LocalStorageService(tmpDir);
    const svc = new MeetingNotesService(
      storage,
      { ...DEFAULT_SETTINGS, visionApiKey: '' },
      notesDir,
      memorySvc,
    );

    const created = await svc.createFromTranscript({
      title: 'Brief Kantor LM',
      transcript: 'Tolong cek data LM di dashboard holding dan pastikan laporan magang hari ini sudah selesai.',
      durationSec: 45,
      source: 'phone_live',
    });

    expect(created.status).toBe('ready');
    expect(created.matchedMemories?.length).toBeGreaterThanOrEqual(1);
    expect(created.matchedMemories?.some((m) => m.fileName === 'lm-progress.md')).toBe(true);
    expect(created.markdownFilePath).toBeTruthy();
    const mdText = fs.readFileSync(created.markdownFilePath!, 'utf8');
    expect(mdText).toContain('Konteks Memori Antigravity');
    expect(mdText).toContain('lm-progress.md');

    const firstAction = created.actionPlan[0];
    const updated = await svc.updateMeeting(created.id, { toggleActionId: firstAction.id });
    expect(updated?.actionPlan[0].done).toBe(true);

    fs.rmSync(tmpDir, { recursive: true, force: true });
  });
});
