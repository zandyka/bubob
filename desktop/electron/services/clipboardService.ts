import crypto from 'crypto';
import { ClipboardItem, ClipboardState, SnippetItem } from '../../shared/types';
import { LocalStorageService } from './storage';

const MAX_HISTORY = 60;

function detectKind(text: string): ClipboardItem['kind'] {
  const trimmed = text.trim();
  if (/^https?:\/\/\S+$/i.test(trimmed)) return 'link';
  if (/^[a-zA-Z]:\\[^\n]+$/.test(trimmed) || /^\/[^\s]+\.[a-zA-Z0-9]{1,8}$/.test(trimmed)) return 'file';
  return 'text';
}

export class ClipboardHistoryService {
  private state: ClipboardState;
  private lastTextHash = '';
  private lastImageHash = '';

  constructor(
    private readonly storage: LocalStorageService,
    private readonly onChange?: (state: ClipboardState) => void,
  ) {
    this.state = storage.loadClipboardState();
  }

  getState(): ClipboardState {
    return {
      items: [...this.state.items],
      snippets: [...this.state.snippets],
    };
  }

  recordText(rawText: string): ClipboardItem | null {
    const text = rawText.trim();
    if (!text) return null;
    const hash = crypto.createHash('sha1').update(text).digest('hex');
    if (hash === this.lastTextHash) return null;
    this.lastTextHash = hash;

    const existingIdx = this.state.items.findIndex((i) => i.kind !== 'image' && i.text === text);
    let item: ClipboardItem;
    if (existingIdx >= 0) {
      item = { ...this.state.items[existingIdx], createdAt: Date.now() };
      this.state.items.splice(existingIdx, 1);
    } else {
      item = {
        id: `clip-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        kind: detectKind(text),
        text: text.slice(0, 12000),
        pinned: false,
        createdAt: Date.now(),
      };
    }

    this.state.items.unshift(item);
    this.trimAndSave();
    return item;
  }

  recordImageDataUrl(dataUrl: string): ClipboardItem | null {
    if (!dataUrl || !dataUrl.startsWith('data:image/')) return null;
    const hash = crypto.createHash('sha1').update(dataUrl.slice(0, 4096) + String(dataUrl.length)).digest('hex');
    if (hash === this.lastImageHash) return null;
    this.lastImageHash = hash;

    const item: ClipboardItem = {
      id: `clip-img-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      kind: 'image',
      text: `Screenshot ${new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}`,
      imageDataUrl: dataUrl,
      pinned: false,
      createdAt: Date.now(),
    };

    this.state.items.unshift(item);
    this.trimAndSave();
    return item;
  }

  togglePin(id: string): ClipboardState {
    const item = this.state.items.find((i) => i.id === id);
    if (item) {
      item.pinned = !item.pinned;
      this.trimAndSave();
    }
    return this.getState();
  }

  deleteItem(id: string): ClipboardState {
    this.state.items = this.state.items.filter((i) => i.id !== id);
    this.trimAndSave();
    return this.getState();
  }

  clearUnpinned(): ClipboardState {
    this.state.items = this.state.items.filter((i) => i.pinned);
    this.trimAndSave();
    return this.getState();
  }

  addSnippet(input: { title: string; body: string; tag?: string }): SnippetItem {
    const snippet: SnippetItem = {
      id: `snip-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      title: input.title.trim() || 'Untitled snippet',
      body: input.body,
      tag: (input.tag ?? 'general').trim() || 'general',
      createdAt: Date.now(),
    };
    this.state.snippets.unshift(snippet);
    this.storage.saveClipboardState(this.state);
    this.onChange?.(this.getState());
    return snippet;
  }

  deleteSnippet(id: string): ClipboardState {
    this.state.snippets = this.state.snippets.filter((s) => s.id !== id);
    this.storage.saveClipboardState(this.state);
    this.onChange?.(this.getState());
    return this.getState();
  }

  private trimAndSave(): void {
    const pinned = this.state.items.filter((i) => i.pinned);
    const unpinned = this.state.items.filter((i) => !i.pinned).slice(0, Math.max(10, MAX_HISTORY - pinned.length));
    this.state.items = [...pinned, ...unpinned].sort((a, b) => {
      if (a.pinned !== b.pinned) return a.pinned ? -1 : 1;
      return b.createdAt - a.createdAt;
    });
    this.storage.saveClipboardState(this.state);
    this.onChange?.(this.getState());
  }
}
