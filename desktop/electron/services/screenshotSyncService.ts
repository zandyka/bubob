import crypto from 'crypto';
import fs from 'fs';
import os from 'os';
import path from 'path';
import { SyncedScreenshotItem } from '../../shared/types';
import { LocalStorageService } from './storage';

export class ScreenshotSyncService {
  private items: SyncedScreenshotItem[];
  private readonly dir: string;
  private recentHashes = new Set<string>();
  private onChanged?: (items: SyncedScreenshotItem[], latest?: SyncedScreenshotItem) => void;

  constructor(
    private readonly storage: LocalStorageService,
    customDir?: string,
    onChanged?: (items: SyncedScreenshotItem[], latest?: SyncedScreenshotItem) => void,
  ) {
    this.dir = customDir ?? path.join(os.homedir(), 'Pictures', 'Bubob Screenshots');
    fs.mkdirSync(this.dir, { recursive: true });
    this.onChanged = onChanged;
    this.items = storage.loadScreenshots().filter((s) => fs.existsSync(s.filePath));
  }

  getDirectory(): string {
    return this.dir;
  }

  list(): SyncedScreenshotItem[] {
    return this.items.slice(0, 24);
  }

  getById(id: string): SyncedScreenshotItem | undefined {
    return this.items.find((s) => s.id === id);
  }

  hasHash(buf: Buffer): boolean {
    const hash = crypto.createHash('sha256').update(buf).digest('hex');
    return this.recentHashes.has(hash);
  }

  markHashSeen(buf: Buffer): void {
    const hash = crypto.createHash('sha256').update(buf).digest('hex');
    this.recentHashes.add(hash);
    if (this.recentHashes.size > 80) {
      const first = this.recentHashes.values().next().value;
      if (first) this.recentHashes.delete(first);
    }
  }

  recordFromBuffer(params: {
    buffer: Buffer;
    source: 'pc' | 'phone';
    name?: string;
    ext?: string;
    thumbnailDataUrl: string;
  }): SyncedScreenshotItem | null {
    if (params.buffer.length === 0) return null;
    const hash = crypto.createHash('sha256').update(params.buffer).digest('hex');
    if (this.recentHashes.has(hash)) {
      return null;
    }
    this.recentHashes.add(hash);

    const now = Date.now();
    const ext = (params.ext || 'png').replace(/^\./, '').toLowerCase();
    const safeExt = ext === 'jpg' || ext === 'jpeg' || ext === 'webp' ? ext : 'png';
    const baseName =
      params.name?.replace(/[^a-zA-Z0-9._-]+/g, '_').slice(0, 64) ||
      `${params.source}-ss-${new Date(now).toISOString().replace(/[:.]/g, '-')}.${safeExt}`;
    const finalName = baseName.includes('.') ? baseName : `${baseName}.${safeExt}`;
    const filePath = path.join(this.dir, `${now}-${finalName}`);
    fs.writeFileSync(filePath, params.buffer);

    const item: SyncedScreenshotItem = {
      id: crypto.randomUUID(),
      name: finalName,
      source: params.source,
      sizeBytes: params.buffer.length,
      filePath,
      thumbnailDataUrl: params.thumbnailDataUrl,
      createdAt: now,
    };

    this.items.unshift(item);
    if (this.items.length > 24) {
      this.items = this.items.slice(0, 24);
    }
    this.storage.saveScreenshots(this.items);
    this.onChanged?.(this.list(), item);
    return item;
  }

  deleteItem(id: string): boolean {
    const before = this.items.length;
    this.items = this.items.filter((s) => s.id !== id);
    if (this.items.length !== before) {
      this.storage.saveScreenshots(this.items);
      this.onChanged?.(this.list());
      return true;
    }
    return false;
  }
}
