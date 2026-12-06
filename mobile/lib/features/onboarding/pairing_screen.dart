import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:mobile_scanner/mobile_scanner.dart';
import 'package:provider/provider.dart';

import '../../app/theme.dart';
import '../../core/services/remote_controller.dart';
import '../../ui/bubob_face.dart';
import '../../ui/buttons.dart';
import '../../ui/fields.dart';
import '../../ui/haptics.dart';
import '../../ui/states.dart';
import '../../ui/toast.dart';

/// Scan the PC's QR code (or type its address and PIN) to pair.
class PairingScreen extends StatefulWidget {
  final VoidCallback? onPaired;

  const PairingScreen({super.key, this.onPaired});

  @override
  State<PairingScreen> createState() => _PairingScreenState();
}

class _PairingScreenState extends State<PairingScreen> {
  final _hostCtrl = TextEditingController();
  final _portCtrl = TextEditingController(text: '47821');
  final _pinCtrl = TextEditingController();
  bool _scanning = false;
  bool _manual = false;
  bool _busy = false;
  String? _error;

  @override
  void dispose() {
    _hostCtrl.dispose();
    _portCtrl.dispose();
    _pinCtrl.dispose();
    super.dispose();
  }

  Future<void> _handleQr(String raw) async {
    if (_busy) return;
    Haptics.medium();
    setState(() {
      _busy = true;
      _scanning = false;
      _error = null;
    });
    // Let the camera view unmount cleanly before anything else changes.
    await Future<void>.delayed(const Duration(milliseconds: 80));
    if (!mounted) return;
    await _pair(() => context.read<RemoteController>().pairWithQrJson(raw));
  }

  Future<void> _handleManual() async {
    final host = _hostCtrl.text.trim();
    final pin = _pinCtrl.text.trim();
    if (host.isEmpty) {
      setState(() => _error = "Enter your PC's address. You'll find it on the PC under Bubob > Phone.");
      return;
    }
    if (!RegExp(r'^\d{6}$').hasMatch(pin)) {
      setState(() => _error = 'The PIN is the 6 digits shown on your PC.');
      return;
    }
    FocusScope.of(context).unfocus();
    setState(() {
      _busy = true;
      _error = null;
    });
    await _pair(
      () => context.read<RemoteController>().pairManual(
            host: host,
            port: int.tryParse(_portCtrl.text.trim()) ?? 47821,
            pin: pin,
          ),
    );
  }

  Future<void> _pair(Future<void> Function() run) async {
    try {
      await run();
      Haptics.medium();
      widget.onPaired?.call();
    } catch (e) {
      if (mounted) setState(() => _error = friendlyError(e));
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    return ListView(
      padding: const EdgeInsets.fromLTRB(BubobSpace.xl, BubobSpace.xl, BubobSpace.xl, BubobSpace.xl),
      children: [
        const Align(
          alignment: Alignment.centerLeft,
          child: BubobNotchPill(mood: BubobMood.curious, width: 92, height: 44, hangFromTop: true),
        ),
        const SizedBox(height: BubobSpace.l),
        Text('Pair with your PC', style: NexoText.display(34)),
        const SizedBox(height: BubobSpace.s),
        const Text(
          'On your PC, click Bubob in the system tray and open Phone. A QR code appears there.',
          style: TextStyle(fontSize: 15, height: 1.45, color: NexoColors.textSecondary),
        ),
        const SizedBox(height: BubobSpace.xl),
        if (_scanning) ...[
          AspectRatio(
            aspectRatio: 1,
            child: Container(
              decoration: BoxDecoration(
                borderRadius: BorderRadius.circular(BubobRadii.xl),
                border: Border.all(color: NexoColors.border),
              ),
              clipBehavior: Clip.antiAlias,
              child: Stack(
                fit: StackFit.expand,
                children: [
                  MobileScanner(
                    onDetect: (capture) {
                      final code = capture.barcodes.firstOrNull?.rawValue;
                      if (code != null && code.isNotEmpty) _handleQr(code);
                    },
                  ),
                  IgnorePointer(
                    child: Center(
                      child: Container(
                        width: 200,
                        height: 200,
                        decoration: BoxDecoration(
                          borderRadius: BorderRadius.circular(BubobRadii.l),
                          border: Border.all(color: Colors.white.withValues(alpha: 0.7), width: 2),
                        ),
                      ),
                    ),
                  ),
                ],
              ),
            ),
          ),
          const SizedBox(height: BubobSpace.m),
          const Text(
            'Point the camera at the QR code on your PC.',
            textAlign: TextAlign.center,
            style: NexoText.secondary,
          ),
          const SizedBox(height: BubobSpace.m),
          BubobButton.secondary(
            label: 'Cancel',
            expand: true,
            onPressed: () => setState(() => _scanning = false),
          ),
        ] else ...[
          BubobButton(
            label: _busy ? 'Pairing…' : 'Scan QR code',
            icon: Icons.qr_code_scanner_rounded,
            busy: _busy,
            expand: true,
            onPressed: () => setState(() {
              _scanning = true;
              _error = null;
            }),
          ),
          const SizedBox(height: BubobSpace.s),
          BubobButton.ghost(
            label: _manual ? 'Hide manual pairing' : 'Enter the address and PIN instead',
            expand: true,
            onPressed: _busy ? null : () => setState(() => _manual = !_manual),
          ),
        ],
        if (_error != null) ...[
          const SizedBox(height: BubobSpace.l),
          NoticeBanner(
            title: "Couldn't pair",
            message: _error!,
            icon: Icons.error_outline_rounded,
            tone: NoticeTone.danger,
          ),
        ],
        AnimatedSize(
          duration: const Duration(milliseconds: 240),
          curve: Curves.easeOutCubic,
          alignment: Alignment.topCenter,
          child: _manual && !_scanning ? _buildManual() : const SizedBox(width: double.infinity),
        ),
        const SizedBox(height: BubobSpace.xl),
        const _HelpCard(),
      ],
    );
  }

  Widget _buildManual() {
    return Padding(
      padding: const EdgeInsets.only(top: BubobSpace.l),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          const Text('PC address', style: NexoText.sectionLabel),
          const SizedBox(height: BubobSpace.s),
          Row(
            children: [
              Expanded(
                flex: 7,
                child: TextField(
                  controller: _hostCtrl,
                  keyboardType: TextInputType.url,
                  autocorrect: false,
                  style: NexoText.mono.copyWith(fontSize: 15),
                  decoration: bubobInput(hintText: '192.168.1.12'),
                ),
              ),
              const SizedBox(width: BubobSpace.s),
              Expanded(
                flex: 3,
                child: TextField(
                  controller: _portCtrl,
                  keyboardType: TextInputType.number,
                  inputFormatters: [FilteringTextInputFormatter.digitsOnly],
                  style: NexoText.mono.copyWith(fontSize: 15),
                  decoration: bubobInput(hintText: 'Port'),
                ),
              ),
            ],
          ),
          const SizedBox(height: BubobSpace.m),
          const Text('PIN', style: NexoText.sectionLabel),
          const SizedBox(height: BubobSpace.s),
          TextField(
            controller: _pinCtrl,
            keyboardType: TextInputType.number,
            inputFormatters: [FilteringTextInputFormatter.digitsOnly, LengthLimitingTextInputFormatter(6)],
            style: NexoText.mono.copyWith(fontSize: 20, letterSpacing: 6),
            decoration: bubobInput(hintText: '6 digits'),
            onSubmitted: (_) => _handleManual(),
          ),
          const SizedBox(height: BubobSpace.xs),
          const Text(
            'Tailscale (100.x.y.z) or an https:// tunnel address works here too.',
            style: NexoText.caption,
          ),
          const SizedBox(height: BubobSpace.m),
          BubobButton.secondary(
            label: _busy ? 'Pairing…' : 'Pair with PIN',
            busy: _busy,
            expand: true,
            onPressed: _handleManual,
          ),
        ],
      ),
    );
  }
}

class _HelpCard extends StatelessWidget {
  const _HelpCard();

  @override
  Widget build(BuildContext context) {
    return Container(
      padding: const EdgeInsets.all(BubobSpace.l),
      decoration: BoxDecoration(
        color: NexoColors.surface,
        borderRadius: BorderRadius.circular(BubobRadii.l),
        border: Border.all(color: NexoColors.border),
      ),
      child: const Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Text('Having trouble?', style: NexoText.title),
          SizedBox(height: BubobSpace.s),
          _HelpLine(text: 'Keep the phone on the same Wi-Fi as the PC, and Bubob running there.'),
          _HelpLine(text: 'The PIN changes every few minutes. Use the one showing right now.'),
          _HelpLine(
            text: 'Away from home? Turn on Connect from anywhere in Bubob on the PC (Control Center > Phone) '
                'before scanning. Bubob then reaches the PC over the internet.',
          ),
        ],
      ),
    );
  }
}

class _HelpLine extends StatelessWidget {
  final String text;

  const _HelpLine({required this.text});

  @override
  Widget build(BuildContext context) {
    return Padding(
      padding: const EdgeInsets.only(top: BubobSpace.xs + 2),
      child: Row(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          const Padding(
            padding: EdgeInsets.only(top: 7, right: 10),
            child: SizedBox(
              width: 5,
              height: 5,
              child: DecoratedBox(decoration: BoxDecoration(color: NexoColors.textMuted, shape: BoxShape.circle)),
            ),
          ),
          Expanded(child: Text(text, style: NexoText.secondary)),
        ],
      ),
    );
  }
}
