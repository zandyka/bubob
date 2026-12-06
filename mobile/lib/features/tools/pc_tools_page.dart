import 'package:flutter/material.dart';
import 'package:provider/provider.dart';

import '../../app/theme.dart';
import '../../core/models/hub_models.dart';
import '../../core/services/remote_controller.dart';
import '../../ui/buttons.dart';
import '../../ui/fields.dart';
import '../../ui/page.dart';
import '../../ui/section.dart';
import '../../ui/sheets.dart';
import '../../ui/states.dart';
import '../../ui/toast.dart';
import '../pulse/pulse_sheets.dart';

/// PC tools for developers: what is listening on which port (and stopping it), downloads, memory hogs.
class PcToolsPage extends StatefulWidget {
  const PcToolsPage({super.key});

  @override
  State<PcToolsPage> createState() => _PcToolsPageState();
}

class _PcToolsPageState extends State<PcToolsPage> {
  List<PortInfo>? _ports;
  String? _error;
  bool _loading = true;
  int? _killing;
  String _filter = '';

  @override
  void initState() {
    super.initState();
    // setState is not allowed during initState: load after the first frame.
    WidgetsBinding.instance.addPostFrameCallback((_) {
      if (mounted) _load();
    });
  }

  Future<void> _load() async {
    setState(() {
      _loading = true;
      _error = null;
    });
    try {
      final ports = await context.read<RemoteController>().fetchPorts();
      if (mounted) setState(() => _ports = ports);
    } catch (e) {
      if (mounted) setState(() => _error = friendlyError(e));
    } finally {
      if (mounted) setState(() => _loading = false);
    }
  }

  Future<void> _kill(PortInfo p) async {
    final name = p.process.isEmpty ? 'process ${p.pid}' : p.process;
    final ok = await confirmAction(
      context,
      title: 'Stop $name on port ${p.port}?',
      message: 'Anything unsaved in $name is lost. Use this for dev servers that got stuck.',
      confirmLabel: 'Stop it',
      destructive: true,
    );
    if (!ok || !mounted) return;
    setState(() => _killing = p.pid);
    final res = await runGuardedValue(context, () => context.read<RemoteController>().killPortProcess(p.pid));
    if (!mounted) return;
    setState(() => _killing = null);
    if (res == true) {
      BubobToast.success(context, 'Stopped $name');
      await _load();
    } else if (res == false) {
      BubobToast.error(context, "Your PC couldn't stop $name. It may need admin rights.");
    }
  }

  @override
  Widget build(BuildContext context) {
    return BubobScaffold(
      title: 'PC tools',
      subtitle: 'Ports, downloads and what is using memory.',
      onRefresh: _load,
      actions: [
        BubobIconButton(icon: Icons.visibility_outlined, label: 'Ask about the PC screen', onPressed: () => showAskPcSheet(context)),
      ],
      children: [
        SectionHeader('Listening ports', actionLabel: 'Refresh', onAction: _load),
        _buildPorts(),
        const _DownloadsSection(),
        const _MemorySection(),
      ],
    );
  }

  Widget _buildPorts() {
    final ports = _ports;
    if (_loading && ports == null) return const SkeletonCards(count: 3, height: 56);
    if (_error != null && ports == null) {
      return BubobCard(
        child: EmptyState(
          compact: true,
          icon: Icons.lan_outlined,
          title: "Couldn't list ports",
          message: _error!,
          actionLabel: 'Try again',
          onAction: _load,
        ),
      );
    }
    if (ports == null || ports.isEmpty) {
      return const BubobCard(
        child: EmptyState(
          compact: true,
          icon: Icons.lan_outlined,
          title: 'Nothing is listening',
          message: 'Start a dev server on your PC and it shows up here.',
        ),
      );
    }
    final q = _filter.trim().toLowerCase();
    final shown = q.isEmpty
        ? ports
        : ports.where((p) => '${p.port}'.contains(q) || p.process.toLowerCase().contains(q)).toList();
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        if (ports.length > 8) ...[
          TextField(
            onChanged: (v) => setState(() => _filter = v),
            style: const TextStyle(color: NexoColors.textPrimary, fontSize: 14),
            decoration: bubobInput(
              hintText: 'Filter by port or app',
              prefixIcon: const Icon(Icons.search_rounded, size: 18, color: NexoColors.textMuted),
            ),
          ),
          const SizedBox(height: BubobSpace.s),
        ],
        BubobGroup(
          children: [
            for (final p in shown.take(60))
              BubobRow(
                icon: Icons.lan_outlined,
                title: ':${p.port}  ${p.process.isEmpty ? 'Unknown app' : p.process}',
                subtitle: '${p.protocol.toUpperCase()} · ${p.address.isEmpty ? 'all addresses' : p.address} · PID ${p.pid}',
                subtitleLines: 1,
                trailing: _killing == p.pid
                    ? const SizedBox(width: 20, height: 20, child: CircularProgressIndicator(strokeWidth: 2))
                    : BubobIconButton(
                        icon: Icons.stop_circle_outlined,
                        label: 'Stop ${p.process.isEmpty ? 'process' : p.process} on port ${p.port}',
                        filled: false,
                        color: NexoColors.danger,
                        onPressed: p.pid > 0 && _killing == null ? () => _kill(p) : null,
                      ),
              ),
          ],
        ),
      ],
    );
  }
}

class _DownloadsSection extends StatelessWidget {
  const _DownloadsSection();

  @override
  Widget build(BuildContext context) {
    final downloads = context.select<RemoteController, List<PcDownloadItem>>((c) => c.snapshot.downloads);
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        const SectionHeader('Downloading on your PC'),
        if (downloads.isEmpty)
          const BubobCard(child: Text('Nothing is downloading right now.', style: NexoText.secondary))
        else
          BubobGroup(
            children: [
              for (final d in downloads.take(10))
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
    );
  }
}

class _MemorySection extends StatelessWidget {
  const _MemorySection();

  @override
  Widget build(BuildContext context) {
    final procs = context.select<RemoteController, List<ProcessInfo>>((c) => c.snapshot.topProcesses);
    if (procs.isEmpty) return const SizedBox.shrink();
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        const SectionHeader('Using the most memory'),
        BubobGroup(
          children: [
            for (final p in procs.take(8))
              BubobRow(
                title: p.name,
                subtitle: 'PID ${p.pid}',
                trailing: Text('${p.memMb.toStringAsFixed(0)} MB', style: NexoText.mono.copyWith(fontSize: 13)),
              ),
          ],
        ),
      ],
    );
  }
}
