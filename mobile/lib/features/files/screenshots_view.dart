import 'dart:convert';
import 'dart:io';
import 'dart:typed_data';

import 'package:file_picker/file_picker.dart';
import 'package:flutter/material.dart';
import 'package:provider/provider.dart';

import '../../app/theme.dart';
import '../../core/models/hub_models.dart';
import '../../core/services/remote_controller.dart';
import '../../ui/buttons.dart';
import '../../ui/haptics.dart';
import '../../ui/page.dart';
import '../../ui/section.dart';
import '../../ui/sheets.dart';
import '../../ui/states.dart';
import '../../ui/toast.dart';

/// Screenshots both ways: phone screenshots appear on the PC (ready to paste),
/// PC screenshots land here with a one-tap save to the gallery.
class ScreenshotsView extends StatelessWidget {
  /// Bottom padding so the last row clears the dock.
  final double bottomPadding;

  const ScreenshotsView({super.key, this.bottomPadding = BubobSpace.xxl});

  @override
  Widget build(BuildContext context) {
    final s = context.select<RemoteController, (List<SyncedScreenshotItem>, bool, bool, bool)>(
      (c) => (c.snapshot.screenshots, c.autoScreenshotSync, c.syncingScreenshot, c.viaRelay),
    );
    final (shots, autoSync, syncing, viaRelay) = s;
    final ctrl = context.read<RemoteController>();

    return RefreshIndicator(
      color: BubobTheme.of(context).accent,
      backgroundColor: NexoColors.surface,
      onRefresh: () async {
        await runGuarded(context, ctrl.refreshSnapshot);
      },
      child: CustomScrollView(
        physics: const AlwaysScrollableScrollPhysics(parent: BouncingScrollPhysics()),
        slivers: [
          SliverPadding(
            padding: const EdgeInsets.fromLTRB(BubobSpace.l, BubobSpace.s, BubobSpace.l, 0),
            sliver: SliverList(
              delegate: SliverChildListDelegate([
                if (viaRelay) ...[
                  const NoticeBanner(
                    icon: Icons.wifi_rounded,
                    message: 'Sending and saving screenshots works on the same Wi-Fi as your PC.',
                  ),
                  const SizedBox(height: BubobSpace.m),
                ],
                BubobGroup(
                  children: [
                    ToggleRow(
                      icon: Icons.sync_rounded,
                      title: 'Send new screenshots to the PC',
                      subtitle: 'They pop up in the notch and are ready to paste with Ctrl+V.',
                      value: autoSync,
                      onChanged: (v) async {
                        final ok = await ctrl.setAutoScreenshotSync(v);
                        if (v && !ok && context.mounted) {
                          BubobToast.error(context, 'Bubob needs access to your photos to send screenshots.');
                        }
                      },
                    ),
                    Padding(
                      padding: const EdgeInsets.fromLTRB(BubobSpace.l, BubobSpace.m, BubobSpace.l, BubobSpace.l),
                      child: Row(
                        children: [
                          Expanded(
                            child: BubobButton(
                              expand: true,
                              label: syncing ? 'Sending…' : 'Send latest',
                              icon: Icons.north_east_rounded,
                              busy: syncing,
                              compact: true,
                              onPressed: () async {
                                final ok = await runGuardedValue(context, ctrl.syncLatestPhoneScreenshot);
                                if (ok == null || !context.mounted) return;
                                if (ok) {
                                  BubobToast.success(context, 'Sent. Press Ctrl+V on the PC to paste it.');
                                } else {
                                  BubobToast.show(context, 'No screenshots found on this phone yet.');
                                }
                              },
                            ),
                          ),
                          const SizedBox(width: BubobSpace.s),
                          Expanded(
                            child: BubobButton.secondary(
                              expand: true,
                              label: 'Pick image',
                              icon: Icons.photo_library_outlined,
                              compact: true,
                              onPressed: syncing ? null : () => _pickAndSend(context),
                            ),
                          ),
                        ],
                      ),
                    ),
                  ],
                ),
                SectionHeader(shots.isEmpty ? 'Recent' : 'Recent (${shots.length})'),
              ]),
            ),
          ),
          if (shots.isEmpty)
            const SliverToBoxAdapter(
              child: EmptyState(
                icon: Icons.screenshot_outlined,
                title: 'No screenshots yet',
                message: 'Take one on the PC (Win+Shift+S or PrtSc) or on this phone and it shows up here.',
              ),
            )
          else
            SliverPadding(
              padding: EdgeInsets.fromLTRB(BubobSpace.l, 0, BubobSpace.l, bottomPadding),
              sliver: SliverGrid(
                gridDelegate: const SliverGridDelegateWithFixedCrossAxisCount(
                  crossAxisCount: 2,
                  mainAxisSpacing: BubobSpace.s,
                  crossAxisSpacing: BubobSpace.s,
                  childAspectRatio: 1.18,
                ),
                delegate: SliverChildBuilderDelegate(
                  (ctx, i) => _ShotTile(item: shots[i]),
                  childCount: shots.length > 60 ? 60 : shots.length,
                ),
              ),
            ),
        ],
      ),
    );
  }

  static Future<void> _pickAndSend(BuildContext context) async {
    final ctrl = context.read<RemoteController>();
    final picked = await FilePicker.pickFiles(type: FileType.image);
    if (picked.isEmpty || picked.first.path == null || !context.mounted) return;
    await runGuarded(
      context,
      () => ctrl.uploadPhoneScreenshotFile(File(picked.first.path!), name: picked.first.name),
      success: 'Sent. Press Ctrl+V on the PC to paste it.',
    );
  }
}

class _ShotTile extends StatefulWidget {
  final SyncedScreenshotItem item;

  const _ShotTile({required this.item});

  @override
  State<_ShotTile> createState() => _ShotTileState();
}

class _ShotTileState extends State<_ShotTile> {
  String? _for;
  Uint8List? _thumb;

  Uint8List? _bytes() {
    final url = widget.item.thumbnailDataUrl;
    if (url == _for) return _thumb;
    _for = url;
    _thumb = null;
    final comma = url.indexOf(',');
    if (comma >= 0) {
      try {
        _thumb = base64Decode(url.substring(comma + 1));
      } catch (_) {}
    }
    return _thumb;
  }

  @override
  Widget build(BuildContext context) {
    final item = widget.item;
    final thumb = _bytes();
    final fromPc = item.source == 'pc';
    return Semantics(
      button: true,
      label: '${fromPc ? 'PC' : 'Phone'} screenshot ${item.name}',
      excludeSemantics: true,
      child: Material(
        color: BubobTheme.of(context).glassFill,
        shape: RoundedRectangleBorder(
          borderRadius: BorderRadius.circular(BubobRadii.m),
          side: const BorderSide(color: NexoColors.border),
        ),
        clipBehavior: Clip.antiAlias,
        child: InkWell(
          onTap: () {
            Haptics.selection();
            pushPage<void>(context, ScreenshotViewer(item: item));
          },
          child: Stack(
            fit: StackFit.expand,
            children: [
              if (thumb != null)
                Image.memory(thumb, fit: BoxFit.cover, gaplessPlayback: true, cacheWidth: 400)
              else
                const Center(child: Icon(Icons.image_outlined, color: NexoColors.textMuted)),
              Positioned(
                top: 8,
                left: 8,
                child: Container(
                  padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 3),
                  decoration: BoxDecoration(
                    color: const Color(0xCC09090B),
                    borderRadius: BorderRadius.circular(10),
                  ),
                  child: Text(
                    fromPc ? 'From PC' : 'From phone',
                    style: const TextStyle(fontSize: 11, fontWeight: FontWeight.w700, color: NexoColors.textPrimary),
                  ),
                ),
              ),
            ],
          ),
        ),
      ),
    );
  }
}

/// Full-size screenshot with pinch to zoom, save to gallery and delete.
class ScreenshotViewer extends StatefulWidget {
  final SyncedScreenshotItem item;

  const ScreenshotViewer({super.key, required this.item});

  @override
  State<ScreenshotViewer> createState() => _ScreenshotViewerState();
}

class _ScreenshotViewerState extends State<ScreenshotViewer> {
  late Future<Uint8List> _bytes;
  bool _saving = false;

  @override
  void initState() {
    super.initState();
    _bytes = context.read<RemoteController>().fetchFullScreenshotBytes(widget.item.id);
  }

  Future<void> _save() async {
    setState(() => _saving = true);
    final ok = await runGuardedValue(
      context,
      () => context.read<RemoteController>().saveSyncedScreenshotToGallery(widget.item),
    );
    if (!mounted) return;
    setState(() => _saving = false);
    if (ok == true) BubobToast.success(context, 'Saved to your gallery (Pictures/Bubob)');
    if (ok == false) BubobToast.error(context, "Couldn't save the image. Check storage permission.");
  }

  Future<void> _delete() async {
    final ok = await confirmAction(
      context,
      title: 'Delete this screenshot?',
      message: 'It is removed from Bubob on your phone and PC.',
      confirmLabel: 'Delete',
      destructive: true,
    );
    if (!ok || !mounted) return;
    final done = await runGuarded(context, () => context.read<RemoteController>().deleteSyncedScreenshot(widget.item.id));
    if (done && mounted) Navigator.of(context).maybePop();
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      backgroundColor: Colors.black,
      body: SafeArea(
        child: Column(
          children: [
            Padding(
              padding: const EdgeInsets.fromLTRB(BubobSpace.s, BubobSpace.s, BubobSpace.s, BubobSpace.s),
              child: Row(
                children: [
                  BubobIconButton(
                    icon: Icons.arrow_back_rounded,
                    label: 'Back',
                    onPressed: () => Navigator.of(context).maybePop(),
                  ),
                  const SizedBox(width: BubobSpace.m),
                  Expanded(
                    child: Text(
                      widget.item.name,
                      maxLines: 1,
                      overflow: TextOverflow.ellipsis,
                      style: NexoText.title,
                    ),
                  ),
                  BubobIconButton(icon: Icons.delete_outline_rounded, label: 'Delete', onPressed: _delete),
                  const SizedBox(width: BubobSpace.s),
                  BubobButton(label: 'Save', icon: Icons.download_rounded, compact: true, busy: _saving, onPressed: _save),
                ],
              ),
            ),
            Expanded(
              child: FutureBuilder<Uint8List>(
                future: _bytes,
                builder: (context, snap) {
                  if (snap.connectionState != ConnectionState.done) {
                    return const Center(child: CircularProgressIndicator(strokeWidth: 2));
                  }
                  if (!snap.hasData) {
                    return Center(
                      child: EmptyState(
                        icon: Icons.broken_image_outlined,
                        title: "Couldn't load the full image",
                        message: snap.error == null ? 'Try again in a moment.' : friendlyError(snap.error!),
                        actionLabel: 'Try again',
                        onAction: () => setState(() {
                          _bytes = context.read<RemoteController>().fetchFullScreenshotBytes(widget.item.id);
                        }),
                      ),
                    );
                  }
                  return InteractiveViewer(
                    maxScale: 5,
                    child: Center(child: Image.memory(snap.data!, fit: BoxFit.contain)),
                  );
                },
              ),
            ),
          ],
        ),
      ),
    );
  }
}

/// Screenshots as its own page (opened from More).
class ScreenshotsPage extends StatelessWidget {
  const ScreenshotsPage({super.key});

  @override
  Widget build(BuildContext context) {
    return BubobScaffold(
      title: 'Screenshots',
      body: ScreenshotsView(bottomPadding: BubobSpace.xxl + MediaQuery.of(context).padding.bottom),
    );
  }
}
