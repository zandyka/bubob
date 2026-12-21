import fs from 'fs';
import os from 'os';
import path from 'path';
import { describe, expect, it } from 'vitest';
import { MonevBridgeService } from '../electron/services/monevBridgeService';
import { isMonevReminderWindow } from '../shared/monevSchedule';

describe('MonevBridgeService manual Sudah Absen override', () => {
  it('persists manual submission for today, ignores stale extension false state, and resets tomorrow', async () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'bubob-monev-'));
    try {
      let current = new Date(2026, 11, 21, 17, 20); // Mon 2026-12-21 17:20
      const changes: boolean[] = [];
      const svc = new MonevBridgeService((st) => changes.push(st.submittedToday), tmpDir, () => current);

      // Initially not submitted
      expect(svc.getState().submittedToday).toBe(false);

      // User clicks "Sudah absen" (works even without Chrome extension connected)
      await svc.sendCommand('mark_submitted_today');
      const afterMark = svc.getState();
      expect(afterMark.submittedToday).toBe(true);
      expect(afterMark.lastSubmittedDate).toBe('2026-12-21');
      expect(isMonevReminderWindow({ ...afterMark, connected: true }, current.getTime())).toBe(false);
      expect(changes.at(-1)).toBe(true);

      // Survives Bubob Desktop restart on the same day
      const restarted = new MonevBridgeService(undefined, tmpDir, () => current);
      expect(restarted.getState().submittedToday).toBe(true);
      expect(restarted.getState().lastSubmittedDate).toBe('2026-12-21');

      // Automatically resets on the next day (Tue 2026-12-22 17:20)
      current = new Date(2026, 11, 22, 17, 20);
      expect(restarted.getState().submittedToday).toBe(false);
      expect(isMonevReminderWindow({ ...restarted.getState(), connected: true }, current.getTime())).toBe(true);

      // Can also be explicitly unmarked on the same day
      current = new Date(2026, 11, 21, 17, 25);
      await restarted.sendCommand('unmark_submitted_today');
      expect(restarted.getState().submittedToday).toBe(false);
    } finally {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });
});
