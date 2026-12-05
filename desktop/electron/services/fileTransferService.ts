import crypto from 'crypto';
import fs from 'fs';
import os from 'os';
import path from 'path';
import { Readable } from 'stream';
import { pipeline } from 'stream/promises';
import { TransferFileItem } from '../../shared/types';
import { LocalStorageService } from './storage';

const MIME_BY_EXT: Record<string, string> = {
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.gif': 'image/gif',
  '.svg': 'image/svg+xml',
  '.mp4': 'video/mp4',
  '.mov': 'video/quicktime',
  '.mp3': 'audio/mpeg',
  '.wav': 'audio/wav',
  '.pdf': 'application/pdf',
  '.zip': 'application/zip',
  '.rar': 'application/vnd.rar',
  '.7z': 'application/x-7z-compressed',
  '.apk': 'application/vnd.android.package-archive',
  '.txt': 'text/plain',
  '.md': 'text/markdown',
  '.json': 'application/json',
  '.csv': 'text/csv',
  '.docx': 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  '.xlsx': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
};

export function sanitizeFilename(raw: string): string {
  const base = path.basename(raw || 'file.bin').trim();
  const cleaned = base.replace(/[<>:"/\\|?*\x00-\x1F]/g, '_').replace(/^\.+/, '');
  return cleaned.length > 0 ? cleaned.slice(0, 180) : `drop_${Date.now()}.bin`;
}

export function guessMimeType(filename: string, fallback = 'application/octet-stream'): string {
  const ext = path.extname(filename).toLowerCase();
  return MIME_BY_EXT[ext] ?? fallback;
}

export interface QuickShareToken {
  token: string;
  fileId: string;
  expiresAt: number;
}

export class FileTransferService {
  private readonly dropDir: string;
  private items: TransferFileItem[];
  private quickTokens = new Map<string, QuickShareToken>();

  constructor(
    private readonly storage: LocalStorageService,
    customDropDir?: string,
    private readonly onChanged?: (items: TransferFileItem[], latestIncoming?: TransferFileItem) => void,
  ) {
    this.dropDir = customDropDir ?? path.join(os.homedir(), 'Downloads', 'Bubob Drop');
    fs.mkdirSync(this.dropDir, { recursive: true });
    this.items = storage.loadTransfers().filter((item) => fs.existsSync(item.localPath));
  }

  createQuickShareToken(fileId: string, ttlMs = 15 * 60 * 1000): QuickShareToken | null {
    const item = this.getFileById(fileId);
    if (!item) return null;
    const token = crypto.randomBytes(12).toString('hex');
    const entry: QuickShareToken = {
      token,
      fileId: item.id,
      expiresAt: Date.now() + ttlMs,
    };
    this.quickTokens.set(token, entry);
    return entry;
  }

  resolveQuickShareToken(token: string): TransferFileItem | null {
    const entry = this.quickTokens.get(token);
    if (!entry) return null;
    if (Date.now() > entry.expiresAt) {
      this.quickTokens.delete(token);
      return null;
    }
    return this.getFileById(entry.fileId);
  }

  getDropDir(): string {
    return this.dropDir;
  }

  listFiles(): TransferFileItem[] {
    const alive = this.items.filter((item) => fs.existsSync(item.localPath));
    if (alive.length !== this.items.length) {
      this.items = alive;
      this.persist();
    }
    return [...this.items];
  }

  getFileById(id: string): TransferFileItem | null {
    const found = this.items.find((f) => f.id === id);
    if (!found || !fs.existsSync(found.localPath)) return null;
    return found;
  }

  sharePcFile(filePath: string): TransferFileItem | null {
    const resolved = path.resolve(filePath);
    if (!fs.existsSync(resolved)) return null;
    const stat = fs.statSync(resolved);
    if (!stat.isFile()) return null;

    const name = path.basename(resolved);
    // Avoid duplicating the exact same PC path in tray — bump to top instead
    this.items = this.items.filter((i) => !(i.direction === 'pc_to_phone' && i.localPath === resolved));

    const item: TransferFileItem = {
      id: crypto.randomUUID(),
      name,
      sizeBytes: stat.size,
      mimeType: guessMimeType(name),
      direction: 'pc_to_phone',
      localPath: resolved,
      createdAt: Date.now(),
    };

    this.items.unshift(item);
    this.trimAndPersist();
    this.onChanged?.(this.listFiles());
    return item;
  }

  async receiveFromPhoneStream(
    rawFilename: string,
    inputStream: Readable,
    mimeHeader?: string,
  ): Promise<TransferFileItem> {
    fs.mkdirSync(this.dropDir, { recursive: true });
    const safeName = sanitizeFilename(rawFilename);
    const destPath = this.deduplicatePath(path.join(this.dropDir, safeName));
    const tmpPath = `${destPath}.part`;

    try {
      const writeStream = fs.createWriteStream(tmpPath);
      await pipeline(inputStream, writeStream);
      fs.renameSync(tmpPath, destPath);
    } catch (err) {
      if (fs.existsSync(tmpPath)) {
        try { fs.unlinkSync(tmpPath); } catch { /* ignore */ }
      }
      throw err;
    }

    const stat = fs.statSync(destPath);
    const finalName = path.basename(destPath);
    const item: TransferFileItem = {
      id: crypto.randomUUID(),
      name: finalName,
      sizeBytes: stat.size,
      mimeType: mimeHeader && mimeHeader !== 'application/octet-stream'
        ? mimeHeader
        : guessMimeType(finalName),
      direction: 'phone_to_pc',
      localPath: destPath,
      createdAt: Date.now(),
    };

    this.items.unshift(item);
    this.trimAndPersist();
    this.onChanged?.(this.listFiles(), item);
    return item;
  }

  removeItem(id: string): boolean {
    const before = this.items.length;
    this.items = this.items.filter((i) => i.id !== id);
    if (this.items.length !== before) {
      this.persist();
      this.onChanged?.(this.listFiles());
      return true;
    }
    return false;
  }

  private deduplicatePath(targetPath: string): string {
    if (!fs.existsSync(targetPath)) return targetPath;
    const dir = path.dirname(targetPath);
    const ext = path.extname(targetPath);
    const stem = path.basename(targetPath, ext);
    let idx = 1;
    while (idx < 1000) {
      const candidate = path.join(dir, `${stem} (${idx})${ext}`);
      if (!fs.existsSync(candidate)) return candidate;
      idx++;
    }
    return path.join(dir, `${stem}_${Date.now()}${ext}`);
  }

  private trimAndPersist(): void {
    if (this.items.length > 50) {
      this.items = this.items.slice(0, 50);
    }
    this.persist();
  }

  private persist(): void {
    this.storage.saveTransfers(this.items);
  }
}
