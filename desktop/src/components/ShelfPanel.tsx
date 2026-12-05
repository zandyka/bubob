import React, { useState } from 'react';
import {
  ArrowDownLeft,
  ArrowUpRight,
  ExternalLink,
  FolderOpen,
  GripVertical,
  QrCode,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import type { TransferFileItem } from '../../shared/types';
import { formatBytes } from '../utils/format';

interface ShelfPanelProps {
  files: TransferFileItem[];
  dropDir: string;
}

export const ShelfPanel: React.FC<ShelfPanelProps> = ({ files, dropDir }) => {
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [qrModal, setQrModal] = useState<{ name: string; url: string; qrDataUrl: string } | null>(null);

  const toggleSelect = (id: string) => {
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const handleQrShare = async (item: TransferFileItem) => {
    const res = await window.bubob?.createQuickQrShare(item.id);
    if (res) {
      setQrModal({ name: item.name, url: res.url, qrDataUrl: res.qrDataUrl });
    }
  };

  const handleBulkRemove = async () => {
    for (const id of selected) {
      await window.bubob?.removeSharedFile(id);
    }
    setSelected(new Set());
  };

  return (
    <div className="py-3 space-y-3">
      {/* Shelf Header Actions */}
      <div className="flex items-center justify-between gap-2">
        <div>
          <div className="text-xs font-medium text-zinc-100">File shelf & drop</div>
          <div className="text-[11px] text-zinc-500">Drag files in, drag out to any app, or QR-send to phone</div>
        </div>
        <div className="flex items-center gap-1.5 shrink-0">
          {selected.size > 0 && (
            <button
              type="button"
              onClick={() => void handleBulkRemove()}
              className="rounded-lg border border-red-400/30 bg-red-500/10 px-2 py-1 text-[11px] text-red-200"
            >
              Remove ({selected.size})
            </button>
          )}
          <button
            type="button"
            onClick={() => void window.bubob?.pickFilesToShare()}
            className="inline-flex items-center gap-1.5 rounded-lg bg-zinc-100 hover:bg-white text-zinc-950 px-2.5 py-1 text-xs font-medium transition-colors"
          >
            <Upload className="w-3.5 h-3.5" strokeWidth={1.8} />
            Add
          </button>
          <button
            type="button"
            onClick={() => void window.bubob?.openDropFolder()}
            title={dropDir || 'Open Drop Folder'}
            className="p-1.5 rounded-lg border border-white/10 bg-white/5 hover:bg-white/10 text-zinc-300"
          >
            <FolderOpen className="w-3.5 h-3.5" strokeWidth={1.6} />
          </button>
        </div>
      </div>

      {/* Instant QR Send Modal */}
      {qrModal && (
        <div className="glass-card rounded-xl p-3 flex items-center gap-3 border-orange-500/35">
          <img
            src={qrModal.qrDataUrl}
            alt="QR download"
            className="w-24 h-24 rounded-lg bg-white p-1.5 border border-white/20 shrink-0"
          />
          <div className="flex-1 min-w-0 space-y-1">
            <div className="flex items-center justify-between gap-1">
              <span className="text-xs font-medium text-zinc-100 truncate">{qrModal.name}</span>
              <button
                type="button"
                onClick={() => setQrModal(null)}
                className="p-1 rounded hover:bg-white/10 text-zinc-400"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
            <div className="text-[11px] text-zinc-400">
              Scan with any phone camera on the same Wi-Fi to download immediately
            </div>
            <div className="text-[10px] font-mono-num text-orange-400 truncate">{qrModal.url}</div>
          </div>
        </div>
      )}

      {/* File Shelf List (Supports native OS Drag-Out + Multi-Select) */}
      {files.length === 0 ? (
        <div
          onClick={() => void window.bubob?.pickFilesToShare()}
          className="glass-card rounded-xl border-dashed py-8 text-center cursor-pointer hover:bg-white/6 transition-colors"
        >
          <Upload className="w-5 h-5 text-zinc-500 mx-auto mb-2" strokeWidth={1.5} />
          <div className="text-xs text-zinc-300">Drop files onto the notch to hold them here</div>
          <div className="text-[11px] text-zinc-500 mt-0.5">Or click to pick files from your PC</div>
        </div>
      ) : (
        <div className="space-y-1.5">
          {files.map((item) => {
            const isChecked = selected.has(item.id);
            return (
              <div
                key={item.id}
                draggable
                onDragStart={(e) => {
                  e.preventDefault();
                  const dragPaths =
                    selected.has(item.id) && selected.size > 1
                      ? files.filter((f) => selected.has(f.id)).map((f) => f.localPath)
                      : [item.localPath];
                  window.bubob?.startFileDrag(dragPaths);
                }}
                className={`glass-card glass-card-hover rounded-xl px-2.5 py-2 flex items-center gap-2 transition-colors ${
                  isChecked ? 'border-orange-500/50 bg-orange-500/10' : ''
                }`}
              >
                <input
                  type="checkbox"
                  checked={isChecked}
                  onChange={() => toggleSelect(item.id)}
                  className="accent-orange-500 w-3.5 h-3.5 shrink-0"
                />
                <GripVertical
                  className="w-3.5 h-3.5 text-zinc-500 cursor-grab shrink-0"
                  strokeWidth={1.6}
                />
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-1.5">
                    {item.direction === 'phone_to_pc' ? (
                      <ArrowDownLeft className="w-3 h-3 text-orange-400 shrink-0" />
                    ) : (
                      <ArrowUpRight className="w-3 h-3 text-zinc-400 shrink-0" />
                    )}
                    <span className="text-xs text-zinc-100 truncate">{item.name}</span>
                  </div>
                  <div className="text-[10px] font-mono-num text-zinc-500">
                    {formatBytes(item.sizeBytes)} · {item.direction === 'phone_to_pc' ? 'from phone' : 'on shelf'}
                  </div>
                </div>
                <div className="flex items-center gap-1 shrink-0">
                  <button
                    type="button"
                    onClick={() => void handleQrShare(item)}
                    title="Send to phone via QR"
                    className="p-1.5 rounded-md hover:bg-white/10 text-zinc-400 hover:text-orange-400"
                  >
                    <QrCode className="w-3.5 h-3.5" strokeWidth={1.6} />
                  </button>
                  <button
                    type="button"
                    onClick={() => void window.bubob?.openFile(item.localPath)}
                    title="Open"
                    className="p-1.5 rounded-md hover:bg-white/10 text-zinc-400 hover:text-zinc-100"
                  >
                    <ExternalLink className="w-3.5 h-3.5" strokeWidth={1.6} />
                  </button>
                  <button
                    type="button"
                    onClick={() => void window.bubob?.removeSharedFile(item.id)}
                    title="Remove from shelf"
                    className="p-1.5 rounded-md hover:bg-white/10 text-zinc-500 hover:text-red-400"
                  >
                    <Trash2 className="w-3.5 h-3.5" strokeWidth={1.6} />
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};
