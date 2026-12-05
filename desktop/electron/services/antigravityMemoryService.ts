import fs from 'fs';
import os from 'os';
import path from 'path';
import { MeetingMemoryRef, MemoryIndexStats } from '../../shared/types';

interface IndexedMemoryDoc {
  filePath: string;
  fileName: string;
  title: string;
  headings: string[];
  body: string;
  searchTitle: string;
  searchHeadings: string;
  searchBody: string;
  mtimeMs: number;
  size: number;
}

export interface MemoryRetrievalResult {
  matched: MeetingMemoryRef[];
  promptBlock: string;
}

const STOPWORDS = new Set([
  // Indonesian
  'yang', 'dan', 'di', 'ke', 'dari', 'untuk', 'pada', 'dengan', 'ini', 'itu', 'adalah',
  'atau', 'juga', 'sudah', 'akan', 'bisa', 'ada', 'tidak', 'jadi', 'karena', 'kalau',
  'kita', 'kami', 'saya', 'aku', 'kamu', 'anda', 'mereka', 'harus', 'perlu', 'tolong',
  'buat', 'bikin', 'terus', 'nanti', 'tadi', 'lagi', 'lebih', 'sama', 'agar', 'supaya',
  'dalam', 'oleh', 'saat', 'masih', 'belum', 'hanya', 'saja', 'seperti', 'kayak', 'gitu',
  'biar', 'punya', 'mau', 'ingin', 'semua', 'tiap', 'setiap', 'tentang', 'soal', 'baru',
  // English
  'the', 'and', 'for', 'with', 'that', 'this', 'from', 'have', 'will', 'your', 'into',
  'about', 'they', 'them', 'then', 'than', 'when', 'what', 'where', 'which', 'while',
  'been', 'were', 'here', 'there', 'also', 'just', 'make', 'need', 'should', 'could',
  'would', 'after', 'before', 'using', 'used', 'file', 'files', 'code', 'plan', 'task',
]);

// Short 2-char domain acronyms worth keeping (LM, HR, QA, UI, UX, BI, PR, DB, OK, AI)
const KEEP_SHORT_ACRONYMS = new Set([
  'lm', 'ai', 'hr', 'qa', 'ui', 'ux', 'bi', 'pr', 'db', 'id', 'it', 'pm', 'cs', 'ig', 'wa',
]);

export function tokenizeQueryTerms(text: string): string[] {
  const raw = text
    .toLowerCase()
    .replace(/[^a-z0-9_\-\s]/g, ' ')
    .split(/[\s_\-]+/)
    .map((t) => t.trim())
    .filter(Boolean);

  const unique: string[] = [];
  const seen = new Set<string>();
  for (const t of raw) {
    if (seen.has(t)) continue;
    if (t.length < 2) continue;
    if (t.length === 2 && !KEEP_SHORT_ACRONYMS.has(t)) continue;
    if (STOPWORDS.has(t)) continue;
    seen.add(t);
    unique.push(t);
  }
  return unique.slice(0, 48);
}

function cleanTitleFromFile(fileName: string, content: string): string {
  const headingMatch = /^#\s+(.+)$/m.exec(content);
  if (headingMatch?.[1]) {
    const cleaned = headingMatch[1]
      .replace(/\[([^\]]+)\]\([^)]+\)/g, '$1')
      .replace(/[`*_~]/g, '')
      .trim();
    if (cleaned.length >= 3 && !/^(task|walkthrough|implementation plan)$/i.test(cleaned)) {
      return cleaned.slice(0, 72);
    }
  }
  const base = path.basename(fileName, path.extname(fileName)).replace(/[_-]+/g, ' ').trim();
  if (headingMatch?.[1]) {
    return headingMatch[1].replace(/[`*_~]/g, '').trim().slice(0, 72);
  }
  return base || 'Antigravity Note';
}

function extractHeadings(content: string): string[] {
  const out: string[] = [];
  const regex = /^#{1,3}\s+(.+)$/gm;
  let m: RegExpExecArray | null;
  while ((m = regex.exec(content)) !== null) {
    const clean = m[1].replace(/[`*_~]/g, '').trim();
    if (clean.length >= 3) out.push(clean);
    if (out.length >= 12) break;
  }
  return out;
}

function extractTargetedExcerpt(body: string, matchedTerms: string[], maxLen = 520): string {
  const cleanBody = body
    .replace(/```[\s\S]*?```/g, ' ')
    .replace(/!\[[^\]]*\]\([^)]+\)/g, '')
    .replace(/\[([^\]]+)\]\([^)]+\)/g, '$1')
    .replace(/\r/g, '')
    .replace(/\n{3,}/g, '\n\n')
    .trim();

  if (cleanBody.length <= maxLen) return cleanBody;

  const lower = cleanBody.toLowerCase();
  let bestPos = -1;
  for (const term of matchedTerms) {
    const idx = lower.indexOf(term);
    if (idx !== -1 && (bestPos === -1 || idx < bestPos)) {
      bestPos = idx;
    }
  }

  if (bestPos <= 80) {
    return `${cleanBody.slice(0, maxLen).trim()}...`;
  }
  const start = Math.max(0, bestPos - 100);
  const slice = cleanBody.slice(start, start + maxLen).trim();
  return `...${slice}...`;
}

export class AntigravityMemoryService {
  private readonly brainDir: string;
  private readonly knowledgeDir: string;
  private cache = new Map<string, IndexedMemoryDoc>();
  private docs: IndexedMemoryDoc[] = [];
  private lastIndexedAt = 0;

  constructor(customPaths?: { brainDir?: string; knowledgeDir?: string }) {
    const agyRoot = path.join(os.homedir(), '.gemini', 'antigravity');
    this.brainDir = customPaths?.brainDir ?? path.join(agyRoot, 'brain');
    this.knowledgeDir = customPaths?.knowledgeDir ?? path.join(agyRoot, 'knowledge');
    this.refreshIndex();
  }

  refreshIndex(): MemoryIndexStats {
    const foundFiles: string[] = [];

    if (fs.existsSync(this.brainDir)) {
      this.collectMarkdownFiles(this.brainDir, 2, foundFiles);
    }
    if (fs.existsSync(this.knowledgeDir)) {
      this.collectMarkdownFiles(this.knowledgeDir, 3, foundFiles);
    }

    const nextSet = new Set(foundFiles);
    for (const oldKey of this.cache.keys()) {
      if (!nextSet.has(oldKey)) this.cache.delete(oldKey);
    }

    const indexed: IndexedMemoryDoc[] = [];
    for (const fp of foundFiles) {
      try {
        const stat = fs.statSync(fp);
        if (stat.size === 0 || stat.size > 512 * 1024) continue;
        const prev = this.cache.get(fp);
        if (prev && prev.mtimeMs === stat.mtimeMs && prev.size === stat.size) {
          indexed.push(prev);
          continue;
        }
        const raw = fs.readFileSync(fp, 'utf8');
        const fileName = path.basename(fp);
        const title = cleanTitleFromFile(fileName, raw);
        const headings = extractHeadings(raw);
        const trimmedBody = raw.slice(0, 6000);
        const doc: IndexedMemoryDoc = {
          filePath: fp,
          fileName,
          title,
          headings,
          body: trimmedBody,
          searchTitle: `${title} ${fileName}`.toLowerCase(),
          searchHeadings: headings.join(' ').toLowerCase(),
          searchBody: trimmedBody.toLowerCase(),
          mtimeMs: stat.mtimeMs,
          size: stat.size,
        };
        this.cache.set(fp, doc);
        indexed.push(doc);
      } catch {
        // Ignore unreadable file
      }
    }

    indexed.sort((a, b) => b.mtimeMs - a.mtimeMs);
    this.docs = indexed;
    this.lastIndexedAt = Date.now();
    return this.getStats();
  }

  getStats(): MemoryIndexStats {
    const recentTopics: string[] = [];
    const seen = new Set<string>();
    for (const d of this.docs) {
      const label = d.title.trim();
      const key = label.toLowerCase();
      if (!label || seen.has(key)) continue;
      if (/^(task|tasks)$/i.test(label)) continue;
      seen.add(key);
      recentTopics.push(label);
      if (recentTopics.length >= 8) break;
    }
    return {
      totalDocs: this.docs.length,
      lastIndexedAt: this.lastIndexedAt,
      recentTopics,
    };
  }

  retrieveRelevantContext(
    queryText: string,
    opts?: { hintTitle?: string; maxDocs?: number; maxChars?: number },
  ): MemoryRetrievalResult {
    // Refresh if older than 60s so newly created Antigravity plans/memories are immediately visible
    if (Date.now() - this.lastIndexedAt > 60_000) {
      this.refreshIndex();
    }
    if (this.docs.length === 0) {
      return { matched: [], promptBlock: '' };
    }

    const combinedQuery = `${opts?.hintTitle ?? ''} ${queryText}`.trim();
    const terms = tokenizeQueryTerms(combinedQuery);
    const maxDocs = opts?.maxDocs ?? 4;
    const maxChars = opts?.maxChars ?? 3200;
    const now = Date.now();

    const scored: Array<{ doc: IndexedMemoryDoc; score: number; matchedTerms: string[] }> = [];

    for (const doc of this.docs) {
      let score = 0;
      const matchedTerms: string[] = [];

      for (const term of terms) {
        const isShort = term.length <= 3;
        const wordRegex = isShort ? new RegExp(`\\b${term.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`, 'i') : null;
        const inTitle = wordRegex ? wordRegex.test(doc.searchTitle) : doc.searchTitle.includes(term);
        const inHeading = wordRegex ? wordRegex.test(doc.searchHeadings) : doc.searchHeadings.includes(term);
        const inBody = wordRegex ? wordRegex.test(doc.searchBody) : doc.searchBody.includes(term);

        if (inTitle || inHeading || inBody) {
          matchedTerms.push(term);
          if (inTitle) score += 6;
          if (inHeading) score += 3.5;
          if (inBody) score += 1.5;
        }
      }

      if (score > 0) {
        // Gentle recency boost for work from the last 14 days
        const ageDays = Math.max(0, (now - doc.mtimeMs) / 86_400_000);
        const recencyBoost = ageDays <= 14 ? 1 + (14 - ageDays) * 0.03 : 1;
        // Prefer richer named docs over generic task.md when tied
        const genericPenalty = doc.fileName.toLowerCase() === 'task.md' ? 0.78 : 1;
        scored.push({
          doc,
          score: score * recencyBoost * genericPenalty,
          matchedTerms,
        });
      }
    }

    scored.sort((a, b) => b.score - a.score);

    // Deduplicate by title so we don't repeat identical artifact titles from different versions
    const picked: Array<{ doc: IndexedMemoryDoc; matchedTerms: string[] }> = [];
    const usedTitles = new Set<string>();
    for (const item of scored) {
      const k = `${item.doc.title.toLowerCase()}::${item.doc.fileName.toLowerCase()}`;
      if (usedTitles.has(k)) continue;
      usedTitles.add(k);
      picked.push({ doc: item.doc, matchedTerms: item.matchedTerms });
      if (picked.length >= maxDocs) break;
    }

    const matched: MeetingMemoryRef[] = picked.map((p) => ({
      title: p.doc.title,
      fileName: p.doc.fileName,
      matchedTerms: p.matchedTerms.slice(0, 6),
    }));

    const sections: string[] = [];
    const recentTopics = this.getStats().recentTopics;
    if (recentTopics.length > 0) {
      sections.push(`Proyek & topik kerja aktif user di Antigravity: ${recentTopics.join(' | ')}`);
    }

    let usedChars = sections.join('\n').length;
    for (const p of picked) {
      const excerpt = extractTargetedExcerpt(p.doc.body, p.matchedTerms, 560);
      const block = `[Memori: ${p.doc.title} (${p.doc.fileName}) | cocok: ${p.matchedTerms.slice(0, 5).join(', ')}]\n${excerpt}`;
      if (usedChars + block.length + 2 > maxChars) break;
      sections.push(block);
      usedChars += block.length + 2;
    }

    return {
      matched,
      promptBlock: sections.join('\n\n'),
    };
  }

  private collectMarkdownFiles(dir: string, maxDepth: number, out: string[], depth = 0): void {
    if (depth > maxDepth) return;
    let entries: fs.Dirent[];
    try {
      entries = fs.readdirSync(dir, { withFileTypes: true });
    } catch {
      return;
    }
    for (const entry of entries) {
      if (entry.name.startsWith('.')) continue; // skips .system_generated, .user_uploaded
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) {
        this.collectMarkdownFiles(full, maxDepth, out, depth + 1);
      } else if (entry.isFile()) {
        const lower = entry.name.toLowerCase();
        if (lower.endsWith('.md') && !lower.includes('.resolved')) {
          out.push(full);
        }
      }
    }
  }
}
