import 'dart:io';

import 'package:file_picker/file_picker.dart';
import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:provider/provider.dart';

import '../models/hub_models.dart';
import '../services/remote_controller.dart';
import '../theme/nexo_theme.dart';

class DropTab extends StatefulWidget {
  const DropTab({super.key});

  @override
  State<DropTab> createState() => _DropTabState();
}

class _DropTabState extends State<DropTab> {
  int _mode = 0; // 0 = Drop, 1 = Explorer
  List<FsBookmark> _roots = [];
  FsListing? _listing;
  bool _loadingFs = false;
  String? _fsError;
  final _searchCtrl = TextEditingController();

  @override
  void dispose() {
    _searchCtrl.dispose();
    super.dispose();
  }

  Future<void> _initExplorer() async {
    if (_roots.isEmpty) {
      await _loadRoots();
    }
    if (_listing == null) {
      await _openDir(_roots.isNotEmpty ? _roots.first.path : null);
    }
  }

  Future<void> _loadRoots() async {
    try {
      final roots = await context.read<RemoteController>().fetchFsRoots();
      if (mounted) setState(() => _roots = roots);
    } catch (_) {}
  }

  Future<void> _openDir(String? targetPath, {String? query}) async {
    setState(() {
      _loadingFs = true;
      _fsError = null;
    });
    try {
      final listing = await context.read<RemoteController>().listFsDirectory(
            targetPath,
            query: query ?? _searchCtrl.text,
          );
      if (mounted) {
        setState(() {
          _listing = listing;
          _loadingFs = false;
        });
      }
    } catch (e) {
      if (mounted) {
        setState(() {
          _fsError = e.toString().replaceFirst('Exception: ', '');
          _loadingFs = false;
        });
      }
    }
  }

  Future<void> _pickAndUploadToDrop(BuildContext context) async {
    final ctrl = context.read<RemoteController>();
    final picked = await FilePicker.pickFiles();
    if (picked.isEmpty) return;

    int uploaded = 0;
    for (final pf in picked) {
      final path = pf.path;
      if (path == null) continue;
      try {
        await ctrl.uploadFileToPc(File(path), fileName: pf.name);
        uploaded++;
      } catch (e) {
        if (context.mounted) {
          ScaffoldMessenger.of(context).showSnackBar(
            SnackBar(content: Text('Failed ${pf.name}: ${e.toString().replaceFirst('Exception: ', '')}')),
          );
        }
      }
    }

    if (uploaded > 0 && context.mounted) {
      HapticFeedback.mediumImpact();
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(content: Text('Sent $uploaded file${uploaded > 1 ? 's' : ''} to PC (Downloads\\Bubob Drop)')),
      );
    }
  }

  Future<void> _uploadToCurrentDir(BuildContext context) async {
    final cur = _listing?.currentPath;
    if (cur == null || cur.isEmpty) return;
    final ctrl = context.read<RemoteController>();
    final picked = await FilePicker.pickFiles();
    if (picked.isEmpty) return;

    int uploaded = 0;
    for (final pf in picked) {
      final path = pf.path;
      if (path == null) continue;
      try {
        await ctrl.uploadFileToFsDir(cur, File(path), fileName: pf.name);
        uploaded++;
      } catch (e) {
        if (context.mounted) {
          ScaffoldMessenger.of(context).showSnackBar(
            SnackBar(content: Text('Failed ${pf.name}: ${e.toString().replaceFirst('Exception: ', '')}')),
          );
        }
      }
    }
    if (uploaded > 0) {
      HapticFeedback.mediumImpact();
      await _openDir(cur);
      if (context.mounted) {
        ScaffoldMessenger.of(context).showSnackBar(
          SnackBar(content: Text('Uploaded $uploaded file${uploaded > 1 ? 's' : ''} to folder')),
        );
      }
    }
  }

  Future<void> _promptNewFolder(BuildContext context) async {
    final cur = _listing?.currentPath;
    if (cur == null || cur.isEmpty) return;
    final nameCtrl = TextEditingController();
    final created = await showDialog<String>(
      context: context,
      builder: (ctx) => AlertDialog(
        backgroundColor: NexoColors.surface,
        shape: RoundedRectangleBorder(
          borderRadius: BorderRadius.circular(12),
          side: const BorderSide(color: NexoColors.border),
        ),
        title: const Text('New folder', style: TextStyle(color: NexoColors.textPrimary, fontSize: 15)),
        content: TextField(
          controller: nameCtrl,
          autofocus: true,
          style: const TextStyle(color: NexoColors.textPrimary, fontSize: 14),
          decoration: InputDecoration(
            hintText: 'Folder name',
            hintStyle: const TextStyle(color: NexoColors.textMuted),
            filled: true,
            fillColor: NexoColors.bg,
            border: OutlineInputBorder(
              borderRadius: BorderRadius.circular(8),
              borderSide: const BorderSide(color: NexoColors.border),
            ),
          ),
        ),
        actions: [
          TextButton(onPressed: () => Navigator.pop(ctx), child: const Text('Cancel', style: TextStyle(color: NexoColors.textSecondary))),
          FilledButton(
            style: FilledButton.styleFrom(backgroundColor: NexoColors.textPrimary, foregroundColor: NexoColors.bg),
            onPressed: () => Navigator.pop(ctx, nameCtrl.text.trim()),
            child: const Text('Create'),
          ),
        ],
      ),
    );
    nameCtrl.dispose();
    if (created != null && created.isNotEmpty && context.mounted) {
      await context.read<RemoteController>().createFsFolder(cur, created);
      await _openDir(cur);
    }
  }

  void _showFileActions(BuildContext context, FsEntry entry) {
    final ctrl = context.read<RemoteController>();
    showModalBottomSheet<void>(
      context: context,
      backgroundColor: NexoColors.surface,
      shape: const RoundedRectangleBorder(
        borderRadius: BorderRadius.vertical(top: Radius.circular(16)),
        side: BorderSide(color: NexoColors.border),
      ),
      builder: (ctx) => Padding(
        padding: const EdgeInsets.fromLTRB(16, 16, 16, 26),
        child: Column(
          mainAxisSize: MainAxisSize.min,
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            Text(
              entry.name,
              maxLines: 2,
              overflow: TextOverflow.ellipsis,
              style: const TextStyle(color: NexoColors.textPrimary, fontWeight: FontWeight.w600, fontSize: 14),
            ),
            const SizedBox(height: 4),
            Text(
              '${formatBytesCompact(entry.sizeBytes)} · ${entry.path}',
              maxLines: 1,
              overflow: TextOverflow.ellipsis,
              style: NexoText.mono.copyWith(fontSize: 11, color: NexoColors.textMuted),
            ),
            const SizedBox(height: 16),
            _SheetAction(
              icon: Icons.download_rounded,
              label: 'Download to phone',
              accent: true,
              onTap: () async {
                Navigator.pop(ctx);
                try {
                  final saved = await ctrl.downloadFsFile(entry);
                  if (context.mounted) {
                    ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text('Saved: $saved')));
                  }
                } catch (e) {
                  if (context.mounted) {
                    ScaffoldMessenger.of(context).showSnackBar(
                      SnackBar(content: Text(e.toString().replaceFirst('Exception: ', ''))),
                    );
                  }
                }
              },
            ),
            const SizedBox(height: 8),
            _SheetAction(
              icon: Icons.open_in_new_rounded,
              label: 'Open on PC',
              onTap: () async {
                Navigator.pop(ctx);
                await ctrl.openFsPathOnPc(entry.path);
                if (context.mounted) {
                  ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text('Opened ${entry.name} on PC')));
                }
              },
            ),
            const SizedBox(height: 8),
            _SheetAction(
              icon: Icons.swap_vert_rounded,
              label: 'Pin to Bubob Shelf',
              onTap: () async {
                Navigator.pop(ctx);
                await ctrl.shareFsFileToDrop(entry.path);
                if (context.mounted) {
                  ScaffoldMessenger.of(context).showSnackBar(const SnackBar(content: Text('Added to Drop tray')));
                }
              },
            ),
          ],
        ),
      ),
    );
  }

  @override
  Widget build(BuildContext context) {
    final ctrl = context.watch<RemoteController>();

    return Column(
      children: [
        // Crisp monochrome segmented switch: Drop | Explorer
        Padding(
          padding: const EdgeInsets.fromLTRB(16, 12, 16, 8),
          child: Container(
            height: 36,
            padding: const EdgeInsets.all(3),
            decoration: BoxDecoration(
              color: NexoColors.surface,
              borderRadius: BorderRadius.circular(9),
              border: Border.all(color: NexoColors.border),
            ),
            child: Row(
              children: [
                _SegmentBtn(
                  label: 'Drop (${ctrl.snapshot.files.length})',
                  selected: _mode == 0,
                  onTap: () => setState(() => _mode = 0),
                ),
                _SegmentBtn(
                  label: 'PC Explorer',
                  selected: _mode == 1,
                  onTap: () {
                    setState(() => _mode = 1);
                    _initExplorer();
                  },
                ),
              ],
            ),
          ),
        ),

        Expanded(
          child: _mode == 0 ? _buildDropView(context, ctrl) : _buildExplorerView(context, ctrl),
        ),
      ],
    );
  }

  Widget _buildDropView(BuildContext context, RemoteController ctrl) {
    final files = ctrl.snapshot.files;
    final uploadPct = ctrl.uploadProgress;

    return RefreshIndicator(
      color: NexoColors.accent,
      backgroundColor: NexoColors.surface,
      onRefresh: () => ctrl.refreshFiles(),
      child: ListView(
        padding: const EdgeInsets.fromLTRB(16, 6, 16, 28),
        children: [
          Material(
            color: NexoColors.surface,
            borderRadius: BorderRadius.circular(10),
            child: InkWell(
              borderRadius: BorderRadius.circular(10),
              onTap: uploadPct != null ? null : () => _pickAndUploadToDrop(context),
              child: Container(
                padding: const EdgeInsets.symmetric(vertical: 18, horizontal: 16),
                decoration: BoxDecoration(
                  borderRadius: BorderRadius.circular(10),
                  border: Border.all(color: uploadPct != null ? NexoColors.accentBorder : NexoColors.border),
                ),
                child: Column(
                  children: [
                    Icon(
                      uploadPct != null ? Icons.cloud_upload_outlined : Icons.north_east_rounded,
                      size: 22,
                      color: uploadPct != null ? NexoColors.accent : NexoColors.textPrimary,
                    ),
                    const SizedBox(height: 6),
                    Text(
                      uploadPct != null
                          ? 'Sending ${ctrl.uploadingName ?? 'file'} (${(uploadPct * 100).round()}%)'
                          : 'Send files to PC',
                      textAlign: TextAlign.center,
                      style: const TextStyle(color: NexoColors.textPrimary, fontWeight: FontWeight.w600, fontSize: 14),
                    ),
                    const SizedBox(height: 3),
                    Text(
                      uploadPct != null ? 'Streaming over Wi-Fi...' : 'Saves directly to Downloads\\Bubob Drop',
                      textAlign: TextAlign.center,
                      style: const TextStyle(color: NexoColors.textMuted, fontSize: 11),
                    ),
                    if (uploadPct != null) ...[
                      const SizedBox(height: 10),
                      ClipRRect(
                        borderRadius: BorderRadius.circular(2),
                        child: LinearProgressIndicator(
                          minHeight: 3,
                          value: uploadPct,
                          backgroundColor: NexoColors.border,
                          valueColor: const AlwaysStoppedAnimation(NexoColors.accent),
                        ),
                      ),
                    ],
                  ],
                ),
              ),
            ),
          ),

          const SizedBox(height: 18),
          const Divider(color: NexoColors.borderSubtle, height: 1),
          const SizedBox(height: 12),

          Row(
            children: [
              Text('Recent tray (${files.length})', style: NexoText.sectionLabel),
              const Spacer(),
              GestureDetector(
                onTap: () => ctrl.refreshFiles(),
                child: const Text('Refresh', style: TextStyle(fontSize: 12, color: NexoColors.textSecondary)),
              ),
            ],
          ),
          const SizedBox(height: 10),

          if (files.isEmpty)
            const Padding(
              padding: EdgeInsets.symmetric(vertical: 24),
              child: Text(
                'Drag any file onto the Dynamic Island on your PC, or switch to PC Explorer above to browse all drives.',
                style: TextStyle(fontSize: 12, height: 1.5, color: NexoColors.textMuted),
              ),
            )
          else
            ...files.map((item) {
              final fromPc = item.direction == 'pc_to_phone';
              final dlPct = ctrl.downloadProgressFor(item.id);
              return Container(
                margin: const EdgeInsets.only(bottom: 8),
                padding: const EdgeInsets.all(12),
                decoration: BoxDecoration(
                  color: NexoColors.surface,
                  borderRadius: BorderRadius.circular(10),
                  border: Border.all(color: NexoColors.border),
                ),
                child: Column(
                  children: [
                    Row(
                      children: [
                        Container(
                          width: 32,
                          height: 32,
                          decoration: BoxDecoration(
                            color: fromPc ? NexoColors.accentMuted : NexoColors.surfaceRaised,
                            borderRadius: BorderRadius.circular(8),
                            border: Border.all(color: fromPc ? NexoColors.accentBorder : NexoColors.border),
                          ),
                          child: Icon(
                            fromPc ? Icons.south_west_rounded : Icons.north_east_rounded,
                            size: 15,
                            color: fromPc ? NexoColors.accent : NexoColors.textSecondary,
                          ),
                        ),
                        const SizedBox(width: 10),
                        Expanded(
                          child: Column(
                            crossAxisAlignment: CrossAxisAlignment.start,
                            children: [
                              Text(
                                item.name,
                                overflow: TextOverflow.ellipsis,
                                style: const TextStyle(color: NexoColors.textPrimary, fontSize: 13, fontWeight: FontWeight.w500),
                              ),
                              Text(
                                '${formatBytesCompact(item.sizeBytes)} · ${fromPc ? 'from PC' : 'sent to PC'}',
                                style: NexoText.mono.copyWith(fontSize: 11, color: NexoColors.textMuted),
                              ),
                            ],
                          ),
                        ),
                        IconButton(
                          visualDensity: VisualDensity.compact,
                          onPressed: dlPct != null
                              ? null
                              : () async {
                                  HapticFeedback.lightImpact();
                                  try {
                                    final saved = await ctrl.downloadFileFromPc(item);
                                    if (context.mounted) {
                                      ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text('Saved: $saved')));
                                    }
                                  } catch (e) {
                                    if (context.mounted) {
                                      ScaffoldMessenger.of(context).showSnackBar(
                                        SnackBar(content: Text(e.toString().replaceFirst('Exception: ', ''))),
                                      );
                                    }
                                  }
                                },
                          icon: const Icon(Icons.download_rounded, size: 19, color: NexoColors.textPrimary),
                        ),
                        IconButton(
                          visualDensity: VisualDensity.compact,
                          onPressed: () => ctrl.deleteSharedFile(item.id),
                          icon: const Icon(Icons.close_rounded, size: 17, color: NexoColors.textMuted),
                        ),
                      ],
                    ),
                    if (dlPct != null) ...[
                      const SizedBox(height: 8),
                      ClipRRect(
                        borderRadius: BorderRadius.circular(2),
                        child: LinearProgressIndicator(
                          minHeight: 3,
                          value: dlPct,
                          backgroundColor: NexoColors.border,
                          valueColor: const AlwaysStoppedAnimation(NexoColors.accent),
                        ),
                      ),
                    ],
                  ],
                ),
              );
            }),
        ],
      ),
    );
  }

  Widget _buildExplorerView(BuildContext context, RemoteController ctrl) {
    final listing = _listing;
    final uploadPct = ctrl.uploadProgress;

    return Column(
      children: [
        // Horizontal Drive & Quick Folder Strip
        if (_roots.isNotEmpty)
          SizedBox(
            height: 36,
            child: ListView.separated(
              scrollDirection: Axis.horizontal,
              padding: const EdgeInsets.symmetric(horizontal: 16),
              itemCount: _roots.length,
              separatorBuilder: (_, _) => const SizedBox(width: 6),
              itemBuilder: (_, idx) {
                final r = _roots[idx];
                final active = listing?.currentPath.toLowerCase() == r.path.toLowerCase();
                return GestureDetector(
                  onTap: () {
                    _searchCtrl.clear();
                    _openDir(r.path, query: '');
                  },
                  child: Container(
                    padding: const EdgeInsets.symmetric(horizontal: 10),
                    alignment: Alignment.center,
                    decoration: BoxDecoration(
                      color: active ? NexoColors.textPrimary : NexoColors.surface,
                      borderRadius: BorderRadius.circular(7),
                      border: Border.all(color: active ? NexoColors.textPrimary : NexoColors.border),
                    ),
                    child: Text(
                      r.label,
                      style: TextStyle(
                        fontSize: 11,
                        fontFamily: r.kind == 'drive' ? 'monospace' : null,
                        fontWeight: FontWeight.w600,
                        color: active ? NexoColors.bg : NexoColors.textSecondary,
                      ),
                    ),
                  ),
                );
              },
            ),
          ),

        // Current Path + Actions Bar
        Padding(
          padding: const EdgeInsets.fromLTRB(16, 10, 16, 8),
          child: Row(
            children: [
              Material(
                color: NexoColors.surface,
                borderRadius: BorderRadius.circular(8),
                child: InkWell(
                  borderRadius: BorderRadius.circular(8),
                  onTap: listing?.parentPath != null
                      ? () {
                          _searchCtrl.clear();
                          _openDir(listing!.parentPath, query: '');
                        }
                      : null,
                  child: Container(
                    width: 34,
                    height: 34,
                    decoration: BoxDecoration(
                      borderRadius: BorderRadius.circular(8),
                      border: Border.all(color: NexoColors.border),
                    ),
                    child: Icon(
                      Icons.arrow_upward_rounded,
                      size: 16,
                      color: listing?.parentPath != null ? NexoColors.textPrimary : NexoColors.textMuted,
                    ),
                  ),
                ),
              ),
              const SizedBox(width: 8),
              Expanded(
                child: Text(
                  listing?.currentPath ?? 'Loading...',
                  maxLines: 1,
                  overflow: TextOverflow.ellipsis,
                  style: NexoText.mono.copyWith(fontSize: 11, color: NexoColors.textSecondary),
                ),
              ),
              IconButton(
                visualDensity: VisualDensity.compact,
                tooltip: 'New folder',
                onPressed: () => _promptNewFolder(context),
                icon: const Icon(Icons.create_new_folder_outlined, size: 18, color: NexoColors.textSecondary),
              ),
              IconButton(
                visualDensity: VisualDensity.compact,
                tooltip: 'Upload file into this folder',
                onPressed: uploadPct != null ? null : () => _uploadToCurrentDir(context),
                icon: const Icon(Icons.upload_file_rounded, size: 18, color: NexoColors.textPrimary),
              ),
            ],
          ),
        ),

        // Inline Filter Input
        Padding(
          padding: const EdgeInsets.fromLTRB(16, 0, 16, 8),
          child: TextField(
            controller: _searchCtrl,
            style: const TextStyle(color: NexoColors.textPrimary, fontSize: 13),
            onSubmitted: (q) => _openDir(listing?.currentPath, query: q),
            decoration: InputDecoration(
              hintText: 'Filter current folder...',
              hintStyle: const TextStyle(color: NexoColors.textMuted, fontSize: 12),
              prefixIcon: const Icon(Icons.search_rounded, size: 16, color: NexoColors.textMuted),
              suffixIcon: _searchCtrl.text.isNotEmpty
                  ? IconButton(
                      icon: const Icon(Icons.close, size: 15, color: NexoColors.textMuted),
                      onPressed: () {
                        _searchCtrl.clear();
                        _openDir(listing?.currentPath, query: '');
                      },
                    )
                  : null,
              isDense: true,
              filled: true,
              fillColor: NexoColors.surface,
              contentPadding: const EdgeInsets.symmetric(vertical: 9),
              border: OutlineInputBorder(
                borderRadius: BorderRadius.circular(8),
                borderSide: const BorderSide(color: NexoColors.border),
              ),
              enabledBorder: OutlineInputBorder(
                borderRadius: BorderRadius.circular(8),
                borderSide: const BorderSide(color: NexoColors.border),
              ),
            ),
          ),
        ),

        if (uploadPct != null)
          Padding(
            padding: const EdgeInsets.fromLTRB(16, 0, 16, 8),
            child: LinearProgressIndicator(
              minHeight: 3,
              value: uploadPct,
              backgroundColor: NexoColors.border,
              valueColor: const AlwaysStoppedAnimation(NexoColors.accent),
            ),
          ),

        const Divider(color: NexoColors.borderSubtle, height: 1),

        // Directory Entries List
        Expanded(
          child: _loadingFs
              ? const Center(child: Text('Reading folder...', style: TextStyle(color: NexoColors.textMuted, fontSize: 12)))
              : _fsError != null
                  ? Center(
                      child: Padding(
                        padding: const EdgeInsets.all(20),
                        child: Text(_fsError!, style: const TextStyle(color: NexoColors.danger, fontSize: 12)),
                      ),
                    )
                  : listing == null || listing.entries.isEmpty
                      ? const Center(
                          child: Text('Empty folder', style: TextStyle(color: NexoColors.textMuted, fontSize: 12)),
                        )
                      : RefreshIndicator(
                          color: NexoColors.accent,
                          backgroundColor: NexoColors.surface,
                          onRefresh: () => _openDir(listing.currentPath),
                          child: ListView.separated(
                            padding: const EdgeInsets.fromLTRB(16, 6, 16, 24),
                            itemCount: listing.entries.length,
                            separatorBuilder: (_, _) => const Divider(color: NexoColors.borderSubtle, height: 1),
                            itemBuilder: (ctx, idx) {
                              final entry = listing.entries[idx];
                              final dlPct = ctrl.downloadProgressFor(entry.path);
                              return InkWell(
                                onTap: () {
                                  if (entry.isDir) {
                                    _searchCtrl.clear();
                                    _openDir(entry.path, query: '');
                                  } else {
                                    _showFileActions(context, entry);
                                  }
                                },
                                child: Padding(
                                  padding: const EdgeInsets.symmetric(vertical: 11),
                                  child: Column(
                                    children: [
                                      Row(
                                        children: [
                                          Icon(
                                            entry.isDir ? Icons.folder_rounded : Icons.insert_drive_file_outlined,
                                            size: 18,
                                            color: entry.isDir ? NexoColors.textPrimary : NexoColors.textMuted,
                                          ),
                                          const SizedBox(width: 12),
                                          Expanded(
                                            child: Text(
                                              entry.name,
                                              overflow: TextOverflow.ellipsis,
                                              style: TextStyle(
                                                color: NexoColors.textPrimary,
                                                fontSize: 13,
                                                fontWeight: entry.isDir ? FontWeight.w500 : FontWeight.w400,
                                              ),
                                            ),
                                          ),
                                          const SizedBox(width: 8),
                                          Text(
                                            entry.isDir ? 'dir' : formatBytesCompact(entry.sizeBytes),
                                            style: NexoText.mono.copyWith(fontSize: 11, color: NexoColors.textMuted),
                                          ),
                                          if (entry.isDir)
                                            const Padding(
                                              padding: EdgeInsets.only(left: 4),
                                              child: Icon(Icons.chevron_right_rounded, size: 16, color: NexoColors.textMuted),
                                            ),
                                        ],
                                      ),
                                      if (dlPct != null) ...[
                                        const SizedBox(height: 6),
                                        LinearProgressIndicator(
                                          minHeight: 2.5,
                                          value: dlPct,
                                          backgroundColor: NexoColors.border,
                                          valueColor: const AlwaysStoppedAnimation(NexoColors.accent),
                                        ),
                                      ],
                                    ],
                                  ),
                                ),
                              );
                            },
                          ),
                        ),
        ),
      ],
    );
  }
}

class _SegmentBtn extends StatelessWidget {
  final String label;
  final bool selected;
  final VoidCallback onTap;
  const _SegmentBtn({required this.label, required this.selected, required this.onTap});

  @override
  Widget build(BuildContext context) {
    return Expanded(
      child: GestureDetector(
        onTap: () {
          HapticFeedback.selectionClick();
          onTap();
        },
        child: Container(
          alignment: Alignment.center,
          decoration: BoxDecoration(
            color: selected ? NexoColors.surfaceRaised : Colors.transparent,
            borderRadius: BorderRadius.circular(6),
            border: selected ? Border.all(color: NexoColors.border) : null,
          ),
          child: Text(
            label,
            style: TextStyle(
              fontSize: 12,
              fontWeight: selected ? FontWeight.w600 : FontWeight.w400,
              color: selected ? NexoColors.textPrimary : NexoColors.textSecondary,
            ),
          ),
        ),
      ),
    );
  }
}

class _SheetAction extends StatelessWidget {
  final IconData icon;
  final String label;
  final bool accent;
  final VoidCallback onTap;

  const _SheetAction({required this.icon, required this.label, required this.onTap, this.accent = false});

  @override
  Widget build(BuildContext context) {
    return Material(
      color: accent ? NexoColors.textPrimary : NexoColors.surfaceRaised,
      borderRadius: BorderRadius.circular(10),
      child: InkWell(
        borderRadius: BorderRadius.circular(10),
        onTap: onTap,
        child: Container(
          padding: const EdgeInsets.symmetric(vertical: 13, horizontal: 14),
          decoration: BoxDecoration(
            borderRadius: BorderRadius.circular(10),
            border: Border.all(color: accent ? NexoColors.textPrimary : NexoColors.border),
          ),
          child: Row(
            children: [
              Icon(icon, size: 17, color: accent ? NexoColors.bg : NexoColors.textPrimary),
              const SizedBox(width: 10),
              Text(
                label,
                style: TextStyle(
                  color: accent ? NexoColors.bg : NexoColors.textPrimary,
                  fontSize: 13,
                  fontWeight: FontWeight.w600,
                ),
              ),
            ],
          ),
        ),
      ),
    );
  }
}
