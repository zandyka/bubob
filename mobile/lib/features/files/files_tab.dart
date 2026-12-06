import 'dart:io';

import 'package:file_picker/file_picker.dart';
import 'package:flutter/material.dart';
import 'package:provider/provider.dart';

import '../../app/connection_chip.dart';
import '../../app/theme.dart';
import '../../core/models/hub_models.dart';
import '../../core/services/remote_controller.dart';
import '../../ui/buttons.dart';
import '../../ui/fields.dart';
import '../../ui/haptics.dart';
import '../../ui/inner_back.dart';
import '../../ui/page.dart';
import '../../ui/section.dart';
import '../../ui/segmented.dart';
import '../../ui/sheets.dart';
import '../../ui/states.dart';
import '../../ui/toast.dart';
import 'screenshots_view.dart';

enum _FilesMode { tray, explorer, screenshots }

/// Files: send things to the PC, grab files from it, browse its drives, and screenshots both ways.
class FilesTab extends StatefulWidget {
  const FilesTab({super.key});

  @override
  State<FilesTab> createState() => _FilesTabState();
}

class _FilesTabState extends State<FilesTab> {
  _FilesMode _mode = _FilesMode.tray;

  /// Views are built the first time they are opened (the explorer loads drives then).
  final Set<_FilesMode> _opened = {_FilesMode.tray};

  @override
  Widget build(BuildContext context) {
    final counts = context.select<RemoteController, (int, int)>(
      (c) => (c.snapshot.files.length, c.snapshot.screenshots.length),
    );
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        const PageHeader(title: 'Files', actions: [ConnectionChip()]),
        Padding(
          padding: const EdgeInsets.symmetric(horizontal: BubobSpace.l),
          child: BubobSegmented<_FilesMode>(
            selected: _mode,
            onChanged: (m) => setState(() {
              _mode = m;
              _opened.add(m);
            }),
            options: [
              SegmentOption(_FilesMode.tray, counts.$1 > 0 ? 'Tray (${counts.$1})' : 'Tray'),
              const SegmentOption(_FilesMode.explorer, 'PC files'),
              SegmentOption(_FilesMode.screenshots, counts.$2 > 0 ? 'Shots (${counts.$2})' : 'Shots'),
            ],
          ),
        ),
        const SizedBox(height: BubobSpace.s),
        Expanded(
          child: IndexedStack(
            index: _mode.index,
            children: [
              const _TrayView(),
              // Hidden views get no tickers, and the explorer only takes Android back while shown.
              if (_opened.contains(_FilesMode.explorer))
                TickerMode(enabled: _mode == _FilesMode.explorer, child: const _ExplorerView())
              else
                const SizedBox.shrink(),
              if (_opened.contains(_FilesMode.screenshots))
                TickerMode(enabled: _mode == _FilesMode.screenshots, child: const ScreenshotsView())
              else
                const SizedBox.shrink(),
            ],
          ),
        ),
      ],
    );
  }
}

String _cleanError(Object e) => friendlyError(e);

// ---------------------------------------------------------------------------
// Tray: phone <-> PC transfers
// ---------------------------------------------------------------------------

class _TrayView extends StatelessWidget {
  const _TrayView();

  Future<void> _send(BuildContext context) async {
    final ctrl = context.read<RemoteController>();
    final picked = await FilePicker.pickFiles();
    if (picked.isEmpty || !context.mounted) return;
    var sent = 0;
    for (final pf in picked) {
      final path = pf.path;
      if (path == null) continue;
      try {
        await ctrl.uploadFileToPc(File(path), fileName: pf.name);
        sent++;
      } catch (e) {
        if (context.mounted) BubobToast.error(context, "Couldn't send ${pf.name}: ${_cleanError(e)}");
      }
    }
    if (sent > 0 && context.mounted) {
      Haptics.medium();
      BubobToast.success(context, 'Sent $sent file${sent > 1 ? 's' : ''} to Downloads\\Bubob Drop on your PC');
    }
  }

  @override
  Widget build(BuildContext context) {
    final s = context.select<RemoteController, (List<TransferFileItem>, double?, String?, List<PcDownloadItem>, bool)>(
      (c) => (c.snapshot.files, c.uploadProgress, c.uploadingName, c.snapshot.downloads, c.viaRelay),
    );
    final (files, uploadPct, uploadingName, downloads, viaRelay) = s;
    final ctrl = context.read<RemoteController>();

    return RefreshIndicator(
      color: BubobTheme.of(context).accent,
      backgroundColor: NexoColors.surface,
      onRefresh: () async {
        await runGuarded(context, ctrl.refreshFiles);
      },
      child: ListView(
        physics: const AlwaysScrollableScrollPhysics(parent: BouncingScrollPhysics()),
        padding: const EdgeInsets.fromLTRB(BubobSpace.l, BubobSpace.s, BubobSpace.l, BubobSpace.xxl),
        children: [
          if (viaRelay) ...[
            const NoticeBanner(
              icon: Icons.wifi_rounded,
              message: "You're connected over the internet. Browsing works; sending and saving files needs the same Wi-Fi as your PC.",
            ),
            const SizedBox(height: BubobSpace.m),
          ],
          BubobCard(
            borderColor: uploadPct != null ? BubobTheme.of(context).accentBorder : null,
            onTap: uploadPct != null || viaRelay ? null : () => _send(context),
            child: Row(
              children: [
                RowIcon(
                  uploadPct != null ? Icons.cloud_upload_outlined : Icons.north_east_rounded,
                  color: uploadPct != null ? BubobTheme.of(context).accent : null,
                ),
                const SizedBox(width: BubobSpace.m),
                Expanded(
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Text(
                        uploadPct != null
                            ? 'Sending ${uploadingName ?? 'file'} · ${(uploadPct * 100).round()}%'
                            : 'Send files to your PC',
                        maxLines: 1,
                        overflow: TextOverflow.ellipsis,
                        style: NexoText.title,
                      ),
                      const SizedBox(height: 2),
                      Text(
                        uploadPct != null ? 'Keep Bubob open until it finishes.' : 'They land in Downloads\\Bubob Drop.',
                        style: const TextStyle(fontSize: 12.5, color: NexoColors.textSecondary),
                      ),
                      if (uploadPct != null) ...[
                        const SizedBox(height: BubobSpace.s),
                        BubobProgressBar(value: uploadPct),
                      ],
                    ],
                  ),
                ),
              ],
            ),
          ),
          if (downloads.isNotEmpty) ...[
            const SectionHeader('Downloading on your PC'),
            BubobGroup(
              children: [
                for (final d in downloads.take(8))
                  BubobRow(
                    icon: Icons.downloading_rounded,
                    iconColor: BubobTheme.of(context).accent,
                    title: d.name,
                    subtitle: d.sizeBytes > 0 ? '${formatBytesCompact(d.sizeBytes)} so far' : 'Starting…',
                    subtitleLines: 1,
                  ),
              ],
            ),
          ],
          SectionHeader('In the tray', actionLabel: 'Refresh', onAction: () => runGuarded(context, ctrl.refreshFiles)),
          if (files.isEmpty)
            const EmptyState(
              icon: Icons.inbox_outlined,
              title: 'The tray is empty',
              message: 'Drop a file on the notch on your PC, or send one from here. You can also browse PC files above.',
            )
          else
            BubobGroup(
              children: [for (final item in files.take(50)) _TrayRow(key: ValueKey(item.id), item: item)],
            ),
        ],
      ),
    );
  }
}

class _TrayRow extends StatelessWidget {
  final TransferFileItem item;

  const _TrayRow({super.key, required this.item});

  @override
  Widget build(BuildContext context) {
    final dl = context.select<RemoteController, double?>((c) => c.downloadProgressFor(item.id));
    final ctrl = context.read<RemoteController>();
    final fromPc = item.direction == 'pc_to_phone';
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        BubobRow(
          icon: fromPc ? Icons.south_west_rounded : Icons.north_east_rounded,
          iconColor: fromPc ? BubobTheme.of(context).accent : null,
          title: item.name,
          subtitle: '${formatBytesCompact(item.sizeBytes)} · ${fromPc ? 'from your PC' : 'sent to your PC'}',
          subtitleLines: 1,
          trailing: Row(
            mainAxisSize: MainAxisSize.min,
            children: [
              BubobIconButton(
                icon: Icons.download_rounded,
                label: 'Save ${item.name} to this phone',
                filled: false,
                onPressed: dl != null
                    ? null
                    : () async {
                        final saved = await runGuardedValue(context, () => ctrl.downloadFileFromPc(item));
                        if (saved != null && context.mounted) BubobToast.success(context, 'Saved to $saved');
                      },
              ),
              BubobIconButton(
                icon: Icons.close_rounded,
                label: 'Remove ${item.name} from the tray',
                filled: false,
                color: NexoColors.textMuted,
                onPressed: () => runGuarded(context, () => ctrl.deleteSharedFile(item.id)),
              ),
            ],
          ),
        ),
        if (dl != null)
          Padding(
            padding: const EdgeInsets.fromLTRB(BubobSpace.l, 0, BubobSpace.l, BubobSpace.m),
            child: BubobProgressBar(value: dl, height: 3),
          ),
      ],
    );
  }
}

// ---------------------------------------------------------------------------
// PC explorer
// ---------------------------------------------------------------------------

class _ExplorerView extends StatefulWidget {
  const _ExplorerView();

  @override
  State<_ExplorerView> createState() => _ExplorerViewState();
}

class _ExplorerViewState extends State<_ExplorerView> {
  List<FsBookmark> _roots = const [];
  FsListing? _listing;
  bool _loading = true;
  String? _error;
  final _search = TextEditingController();

  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addPostFrameCallback((_) {
      if (mounted) _init();
    });
  }

  @override
  void dispose() {
    _search.dispose();
    super.dispose();
  }

  Future<void> _init() async {
    final ctrl = context.read<RemoteController>();
    try {
      final roots = await ctrl.fetchFsRoots();
      if (mounted) setState(() => _roots = roots);
    } catch (_) {
      // The listing below reports the error.
    }
    if (!mounted) return;
    await _open(_roots.isNotEmpty ? _roots.first.path : null);
  }

  Future<void> _open(String? path, {String? query}) async {
    setState(() {
      _loading = true;
      _error = null;
    });
    try {
      final listing = await context.read<RemoteController>().listFsDirectory(path, query: query ?? _search.text);
      if (mounted) {
        setState(() {
          _listing = listing;
          _loading = false;
        });
      }
    } catch (e) {
      if (mounted) {
        setState(() {
          _error = _cleanError(e);
          _loading = false;
        });
      }
    }
  }

  void _openFresh(String? path) {
    _search.clear();
    _open(path, query: '');
  }

  Future<void> _uploadHere() async {
    final cur = _listing?.currentPath;
    if (cur == null || cur.isEmpty) return;
    final ctrl = context.read<RemoteController>();
    final picked = await FilePicker.pickFiles();
    if (picked.isEmpty || !mounted) return;
    var sent = 0;
    for (final pf in picked) {
      final path = pf.path;
      if (path == null) continue;
      try {
        await ctrl.uploadFileToFsDir(cur, File(path), fileName: pf.name);
        sent++;
      } catch (e) {
        if (mounted) BubobToast.error(context, "Couldn't upload ${pf.name}: ${_cleanError(e)}");
      }
    }
    if (sent > 0 && mounted) {
      Haptics.medium();
      await _open(cur);
      if (mounted) BubobToast.success(context, 'Uploaded $sent file${sent > 1 ? 's' : ''} to this folder');
    }
  }

  Future<void> _newFolder() async {
    final cur = _listing?.currentPath;
    if (cur == null || cur.isEmpty) return;
    final name = await promptText(context, title: 'New folder', hint: 'Folder name', confirmLabel: 'Create');
    if (name == null || name.isEmpty || !mounted) return;
    final ok = await runGuarded(context, () => context.read<RemoteController>().createFsFolder(cur, name));
    if (ok && mounted) await _open(cur);
  }

  void _fileActions(FsEntry entry) {
    final ctrl = context.read<RemoteController>();
    showBubobSheet<void>(
      context,
      title: entry.name,
      subtitle: '${formatBytesCompact(entry.sizeBytes)} · ${entry.path}',
      builder: (sheetCtx) => BubobGroup(
        children: [
          BubobRow(
            icon: Icons.download_rounded,
            title: 'Save to this phone',
            subtitle: 'Goes to Download/Bubob Drop',
            onTap: () async {
              Navigator.pop(sheetCtx);
              final saved = await runGuardedValue(context, () => ctrl.downloadFsFile(entry));
              if (saved != null && mounted) BubobToast.success(context, 'Saved to $saved');
            },
          ),
          BubobRow(
            icon: Icons.open_in_new_rounded,
            title: 'Open on the PC',
            onTap: () {
              Navigator.pop(sheetCtx);
              runGuarded(context, () => ctrl.openFsPathOnPc(entry.path), success: 'Opened ${entry.name} on your PC');
            },
          ),
          BubobRow(
            icon: Icons.inbox_outlined,
            title: 'Put in the tray',
            subtitle: 'Also pins it to the notch shelf',
            onTap: () {
              Navigator.pop(sheetCtx);
              runGuarded(context, () => ctrl.shareFsFileToDrop(entry.path), success: 'Added to the tray');
            },
          ),
        ],
      ),
    );
  }

  @override
  Widget build(BuildContext context) {
    final parent = _listing?.parentPath;
    // Android back goes up one folder before leaving the tab.
    return InnerBackHandler(
      enabled: parent != null && parent.isNotEmpty,
      onBack: () {
        final up = _listing?.parentPath;
        if (up != null && up.isNotEmpty) _openFresh(up);
      },
      child: _buildExplorer(context),
    );
  }

  Widget _buildExplorer(BuildContext context) {
    // Explorer data lives in this State; the controller is only watched for upload progress.
    final uploadPct = context.select<RemoteController, double?>((c) => c.uploadProgress);
    final listing = _listing;

    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        if (_roots.isNotEmpty)
          SizedBox(
            height: 44,
            child: ListView.separated(
              scrollDirection: Axis.horizontal,
              padding: const EdgeInsets.symmetric(horizontal: BubobSpace.l),
              itemCount: _roots.length,
              separatorBuilder: (_, _) => const SizedBox(width: BubobSpace.s),
              itemBuilder: (_, i) {
                final r = _roots[i];
                return Center(
                  child: BubobChip(
                    label: r.label,
                    selected: listing?.currentPath.toLowerCase() == r.path.toLowerCase(),
                    onTap: () => _openFresh(r.path),
                  ),
                );
              },
            ),
          ),
        Padding(
          padding: const EdgeInsets.fromLTRB(BubobSpace.m, BubobSpace.s, BubobSpace.s, 0),
          child: Row(
            children: [
              BubobIconButton(
                icon: Icons.arrow_upward_rounded,
                label: 'Up one folder',
                onPressed: listing?.parentPath != null ? () => _openFresh(listing!.parentPath) : null,
              ),
              const SizedBox(width: BubobSpace.s),
              Expanded(
                child: Text(
                  listing?.currentPath ?? (_loading ? 'Loading…' : 'PC files'),
                  maxLines: 2,
                  overflow: TextOverflow.ellipsis,
                  style: NexoText.mono.copyWith(fontSize: 12.5, color: NexoColors.textSecondary),
                ),
              ),
              BubobIconButton(
                icon: Icons.create_new_folder_outlined,
                label: 'New folder here',
                filled: false,
                onPressed: listing == null ? null : _newFolder,
              ),
              BubobIconButton(
                icon: Icons.upload_file_rounded,
                label: 'Upload into this folder',
                filled: false,
                onPressed: listing == null || uploadPct != null ? null : _uploadHere,
              ),
            ],
          ),
        ),
        Padding(
          padding: const EdgeInsets.fromLTRB(BubobSpace.l, BubobSpace.s, BubobSpace.l, BubobSpace.s),
          child: TextField(
            controller: _search,
            textInputAction: TextInputAction.search,
            style: const TextStyle(color: NexoColors.textPrimary, fontSize: 14),
            onSubmitted: (q) => _open(listing?.currentPath, query: q),
            decoration: bubobInput(
              hintText: 'Search this folder',
              prefixIcon: const Icon(Icons.search_rounded, size: 18, color: NexoColors.textMuted),
              suffixIcon: ValueListenableBuilder<TextEditingValue>(
                valueListenable: _search,
                builder: (context, v, _) => v.text.isEmpty
                    ? const SizedBox.shrink()
                    : IconButton(
                        tooltip: 'Clear search',
                        icon: const Icon(Icons.close_rounded, size: 18, color: NexoColors.textMuted),
                        onPressed: () => _openFresh(listing?.currentPath),
                      ),
              ),
            ),
          ),
        ),
        if (uploadPct != null)
          Padding(
            padding: const EdgeInsets.fromLTRB(BubobSpace.l, 0, BubobSpace.l, BubobSpace.s),
            child: BubobProgressBar(value: uploadPct, height: 3),
          ),
        Expanded(child: _buildList(listing)),
      ],
    );
  }

  Widget _buildList(FsListing? listing) {
    if (_loading && listing == null) {
      return const Padding(
        padding: EdgeInsets.all(BubobSpace.l),
        child: SkeletonCards(count: 6, height: 48),
      );
    }
    if (_error != null) {
      return SingleChildScrollView(
        child: EmptyState(
          icon: Icons.folder_off_outlined,
          title: "Couldn't open this folder",
          message: _error!,
          actionLabel: 'Try again',
          onAction: () => listing == null ? _init() : _open(listing.currentPath),
        ),
      );
    }
    if (listing == null || listing.entries.isEmpty) {
      return RefreshIndicator(
        color: BubobTheme.of(context).accent,
        backgroundColor: NexoColors.surface,
        onRefresh: () => listing == null ? _init() : _open(listing.currentPath),
        child: ListView(
          physics: const AlwaysScrollableScrollPhysics(),
          children: [
            EmptyState(
              icon: Icons.folder_open_outlined,
              title: listing == null ? 'Browse your PC' : 'Nothing here',
              message: listing == null
                  ? 'Pick a drive above to start.'
                  : _search.text.isEmpty
                      ? 'This folder is empty.'
                      : 'Nothing matches "${_search.text}".',
            ),
          ],
        ),
      );
    }
    return RefreshIndicator(
      color: BubobTheme.of(context).accent,
      backgroundColor: NexoColors.surface,
      onRefresh: () => _open(listing.currentPath),
      child: ListView.separated(
        physics: const AlwaysScrollableScrollPhysics(parent: BouncingScrollPhysics()),
        padding: const EdgeInsets.fromLTRB(BubobSpace.s, 0, BubobSpace.s, BubobSpace.xxl),
        itemCount: listing.entries.length,
        separatorBuilder: (_, _) => const Divider(indent: 64),
        itemBuilder: (_, i) {
          final entry = listing.entries[i];
          return _EntryRow(
            key: ValueKey(entry.path),
            entry: entry,
            onTap: () => entry.isDir ? _openFresh(entry.path) : _fileActions(entry),
          );
        },
      ),
    );
  }
}

class _EntryRow extends StatelessWidget {
  final FsEntry entry;
  final VoidCallback onTap;

  const _EntryRow({super.key, required this.entry, required this.onTap});

  @override
  Widget build(BuildContext context) {
    final dl = entry.isDir ? null : context.select<RemoteController, double?>((c) => c.downloadProgressFor(entry.path));
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        BubobRow(
          icon: entry.isDir ? Icons.folder_rounded : Icons.insert_drive_file_outlined,
          iconColor: entry.isDir ? NexoColors.textPrimary : NexoColors.textSecondary,
          title: entry.name,
          subtitle: entry.isDir ? null : formatBytesCompact(entry.sizeBytes),
          chevron: entry.isDir,
          onTap: onTap,
        ),
        if (dl != null)
          Padding(
            padding: const EdgeInsets.fromLTRB(64, 0, BubobSpace.l, BubobSpace.s),
            child: BubobProgressBar(value: dl, height: 3),
          ),
      ],
    );
  }
}
