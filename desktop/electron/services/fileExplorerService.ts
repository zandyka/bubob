import fs from 'fs';
import os from 'os';
import path from 'path';
import { Readable } from 'stream';
import { pipeline } from 'stream/promises';
import { guessMimeType, sanitizeFilename } from './fileTransferService';

export interface FsBookmark {
  label: string;
  path: string;
  kind: 'drive' | 'folder';
}

export interface FsEntry {
  name: string;
  path: string;
  isDir: boolean;
  sizeBytes: number;
  mtimeMs: number;
  ext: string;
}

export interface FsListing {
  currentPath: string;
  parentPath: string | null;
  entries: FsEntry[];
}

export class FileExplorerService {
  getRoots(dropDir: string): FsBookmark[] {
    const home = os.homedir();
    const bookmarks: FsBookmark[] = [];
    const quickFolders: Array<[string, string]> = [
      ['Desktop', path.join(home, 'Desktop')],
      ['Downloads', path.join(home, 'Downloads')],
      ['Nexo Drop', dropDir],
      ['Documents', path.join(home, 'Documents')],
      ['Coding', 'D:\\coding'],
    ];

    for (const [label, dir] of quickFolders) {
      if (fs.existsSync(dir)) {
        bookmarks.push({ label, path: dir, kind: 'folder' });
      }
    }

    // Detect mounted Windows drive letters C: .. Z:
    if (process.platform === 'win32') {
      for (let code = 67; code <= 90; code++) {
        const drive = `${String.fromCharCode(code)}:\\`;
        try {
          if (fs.existsSync(drive)) {
            bookmarks.push({ label: drive.slice(0, 2), path: drive, kind: 'drive' });
          }
        } catch {
          // Ignore inaccessible removable drives
        }
      }
    } else {
      bookmarks.push({ label: '/', path: '/', kind: 'drive' });
    }

    return bookmarks;
  }

  listDirectory(targetPath?: string, query?: string): FsListing {
    const resolved = this.normalizePath(targetPath || os.homedir());
    if (!fs.existsSync(resolved)) {
      throw new Error(`Path not found: ${resolved}`);
    }
    const stat = fs.statSync(resolved);
    if (!stat.isDirectory()) {
      throw new Error(`Not a directory: ${resolved}`);
    }

    const filter = (query ?? '').trim().toLowerCase();
    const dirents = fs.readdirSync(resolved, { withFileTypes: true });
    const entries: FsEntry[] = [];

    for (const d of dirents) {
      if (filter && !d.name.toLowerCase().includes(filter)) continue;
      const fullPath = path.join(resolved, d.name);
      try {
        const st = fs.statSync(fullPath);
        const isDir = st.isDirectory();
        entries.push({
          name: d.name,
          path: fullPath,
          isDir,
          sizeBytes: isDir ? 0 : st.size,
          mtimeMs: st.mtimeMs,
          ext: isDir ? '' : path.extname(d.name).toLowerCase(),
        });
      } catch {
        // Skip locked OS files (pagefile.sys, System Volume Information, etc.)
      }
    }

    entries.sort((a, b) => {
      if (a.isDir !== b.isDir) return a.isDir ? -1 : 1;
      return a.name.localeCompare(b.name, undefined, { numeric: true, sensitivity: 'base' });
    });

    const parsed = path.parse(resolved);
    const parentPath = parsed.root.toLowerCase() === resolved.toLowerCase() ? null : path.dirname(resolved);

    return {
      currentPath: resolved,
      parentPath,
      entries: entries.slice(0, 400),
    };
  }

  getFileMeta(targetPath: string): { path: string; name: string; sizeBytes: number; mimeType: string } {
    const resolved = this.normalizePath(targetPath);
    if (!fs.existsSync(resolved)) {
      throw new Error('File not found');
    }
    const stat = fs.statSync(resolved);
    if (!stat.isFile()) {
      throw new Error('Target is not a file');
    }
    const name = path.basename(resolved);
    return {
      path: resolved,
      name,
      sizeBytes: stat.size,
      mimeType: guessMimeType(name),
    };
  }

  createFolder(parentDir: string, folderName: string): FsEntry {
    const resolvedParent = this.normalizePath(parentDir);
    const safe = sanitizeFilename(folderName);
    const target = path.join(resolvedParent, safe);
    fs.mkdirSync(target, { recursive: true });
    const stat = fs.statSync(target);
    return {
      name: path.basename(target),
      path: target,
      isDir: true,
      sizeBytes: 0,
      mtimeMs: stat.mtimeMs,
      ext: '',
    };
  }

  async saveUploadToDir(targetDir: string, rawFilename: string, stream: Readable): Promise<FsEntry> {
    const resolvedDir = this.normalizePath(targetDir);
    if (!fs.existsSync(resolvedDir) || !fs.statSync(resolvedDir).isDirectory()) {
      throw new Error('Target folder does not exist');
    }
    const safeName = sanitizeFilename(rawFilename);
    const dest = this.dedupPath(path.join(resolvedDir, safeName));
    const tmp = `${dest}.part`;
    try {
      await pipeline(stream, fs.createWriteStream(tmp));
      fs.renameSync(tmp, dest);
    } catch (err) {
      if (fs.existsSync(tmp)) {
        try { fs.unlinkSync(tmp); } catch { /* ignore */ }
      }
      throw err;
    }
    const stat = fs.statSync(dest);
    const name = path.basename(dest);
    return {
      name,
      path: dest,
      isDir: false,
      sizeBytes: stat.size,
      mtimeMs: stat.mtimeMs,
      ext: path.extname(name).toLowerCase(),
    };
  }

  private normalizePath(raw: string): string {
    if (!raw || raw.includes('\0')) {
      throw new Error('Invalid path');
    }
    // Handle bare drive letters like "D:" -> "D:\\"
    const fixed = /^[a-zA-Z]:$/.test(raw.trim()) ? `${raw.trim()}\\` : raw.trim();
    return path.resolve(fixed);
  }

  private dedupPath(targetPath: string): string {
    if (!fs.existsSync(targetPath)) return targetPath;
    const dir = path.dirname(targetPath);
    const ext = path.extname(targetPath);
    const stem = path.basename(targetPath, ext);
    for (let i = 1; i < 1000; i++) {
      const candidate = path.join(dir, `${stem} (${i})${ext}`);
      if (!fs.existsSync(candidate)) return candidate;
    }
    return path.join(dir, `${stem}_${Date.now()}${ext}`);
  }
}
