import 'package:flutter/material.dart';
import 'package:mobile_scanner/mobile_scanner.dart';
import 'package:provider/provider.dart';

import '../services/remote_controller.dart';
import '../theme/nexo_theme.dart';
import '../widgets/bubob_face.dart';

class PairingScreen extends StatefulWidget {
  const PairingScreen({super.key});

  @override
  State<PairingScreen> createState() => _PairingScreenState();
}

class _PairingScreenState extends State<PairingScreen> {
  final _hostCtrl = TextEditingController();
  final _portCtrl = TextEditingController(text: '47821');
  final _pinCtrl = TextEditingController();
  bool _scanning = false;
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
    setState(() {
      _busy = true;
      _scanning = false;
      _error = null;
    });
    // Allow MobileScanner widget to unmount cleanly before _RootGate swaps screens
    await Future<void>.delayed(const Duration(milliseconds: 80));
    if (!mounted) return;
    try {
      await context.read<RemoteController>().pairWithQrJson(raw);
    } catch (e) {
      if (mounted) {
        setState(() => _error = e.toString().replaceFirst('Exception: ', ''));
      }
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  Future<void> _handleManualPair() async {
    if (_hostCtrl.text.trim().isEmpty || _pinCtrl.text.trim().isEmpty) {
      setState(() => _error = 'Enter your PC IP address and 6-digit PIN');
      return;
    }
    setState(() {
      _busy = true;
      _error = null;
    });
    try {
      await context.read<RemoteController>().pairManual(
            host: _hostCtrl.text.trim(),
            port: int.tryParse(_portCtrl.text.trim()) ?? 47821,
            pin: _pinCtrl.text.trim(),
          );
    } catch (e) {
      if (mounted) {
        setState(() => _error = e.toString().replaceFirst('Exception: ', ''));
      }
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      backgroundColor: NexoColors.bg,
      body: SafeArea(
        child: SingleChildScrollView(
          padding: const EdgeInsets.symmetric(horizontal: 22, vertical: 24),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [
              const SizedBox(height: 16),
              const Align(
                alignment: Alignment.centerLeft,
                child: BubobNotchPill(mood: BubobMood.curious, width: 92, height: 44),
              ),
              const SizedBox(height: 20),
              const Text(
                'Pair with Bubob Desktop',
                style: TextStyle(
                  fontSize: 24,
                  fontWeight: FontWeight.w600,
                  letterSpacing: -0.5,
                  color: NexoColors.textPrimary,
                ),
              ),
              const SizedBox(height: 6),
              const Text(
                'On your PC, click Bubob in the system tray, open Phone, and scan the code over the same Wi-Fi.',
                style: TextStyle(fontSize: 13, height: 1.45, color: NexoColors.textSecondary),
              ),
              const SizedBox(height: 24),

              if (_scanning) ...[
                Container(
                  height: 280,
                  decoration: BoxDecoration(
                    borderRadius: BorderRadius.circular(12),
                    border: Border.all(color: NexoColors.border),
                  ),
                  clipBehavior: Clip.antiAlias,
                  child: MobileScanner(
                    onDetect: (capture) {
                      final code = capture.barcodes.firstOrNull?.rawValue;
                      if (code != null && code.isNotEmpty) {
                        _handleQr(code);
                      }
                    },
                  ),
                ),
                const SizedBox(height: 12),
                OutlinedButton(
                  onPressed: () => setState(() => _scanning = false),
                  style: OutlinedButton.styleFrom(
                    foregroundColor: NexoColors.textPrimary,
                    side: const BorderSide(color: NexoColors.border),
                    padding: const EdgeInsets.symmetric(vertical: 14),
                    shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(10)),
                  ),
                  child: const Text('Cancel scanner'),
                ),
              ] else ...[
                FilledButton.icon(
                  onPressed: _busy ? null : () => setState(() => _scanning = true),
                  style: FilledButton.styleFrom(
                    backgroundColor: NexoColors.textPrimary,
                    foregroundColor: NexoColors.bg,
                    padding: const EdgeInsets.symmetric(vertical: 15),
                    shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(10)),
                  ),
                  icon: const Icon(Icons.qr_code_scanner_rounded, size: 19),
                  label: Text(
                    _busy ? 'Pairing...' : 'Scan Desktop QR Code',
                    style: const TextStyle(fontWeight: FontWeight.w600, fontSize: 14),
                  ),
                ),
              ],

              if (_error != null) ...[
                const SizedBox(height: 14),
                Container(
                  padding: const EdgeInsets.all(12),
                  decoration: BoxDecoration(
                    color: NexoColors.dangerMuted,
                    borderRadius: BorderRadius.circular(10),
                    border: Border.all(color: NexoColors.dangerBorder),
                  ),
                  child: Text(_error!, style: const TextStyle(color: NexoColors.textPrimary, fontSize: 13)),
                ),
              ],

              const SizedBox(height: 28),
              const Divider(color: NexoColors.borderSubtle, height: 1),
              const SizedBox(height: 18),
              const Text('Manual / Tailscale / Remote HTTPS', style: NexoText.sectionLabel),
              const SizedBox(height: 12),

              Row(
                children: [
                  Expanded(
                    flex: 7,
                    child: TextField(
                      controller: _hostCtrl,
                      keyboardType: TextInputType.url,
                      style: NexoText.mono.copyWith(fontSize: 13.5),
                      decoration: _inputDecoration('192.168.1.12 / 100.x.y.z / https://...'),
                    ),
                  ),
                  const SizedBox(width: 10),
                  Expanded(
                    flex: 3,
                    child: TextField(
                      controller: _portCtrl,
                      keyboardType: TextInputType.number,
                      style: NexoText.mono.copyWith(fontSize: 14),
                      decoration: _inputDecoration('47821'),
                    ),
                  ),
                ],
              ),
              const SizedBox(height: 10),
              TextField(
                controller: _pinCtrl,
                keyboardType: TextInputType.number,
                style: NexoText.mono.copyWith(fontSize: 16, letterSpacing: 4),
                decoration: _inputDecoration('6-digit PIN'),
              ),
              const SizedBox(height: 14),
              OutlinedButton(
                onPressed: _busy ? null : _handleManualPair,
                style: OutlinedButton.styleFrom(
                  foregroundColor: NexoColors.textPrimary,
                  backgroundColor: NexoColors.surface,
                  side: const BorderSide(color: NexoColors.border),
                  padding: const EdgeInsets.symmetric(vertical: 14),
                  shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(10)),
                ),
                child: const Text('Connect with PIN', style: TextStyle(fontWeight: FontWeight.w500)),
              ),
            ],
          ),
        ),
      ),
    );
  }

  InputDecoration _inputDecoration(String hint) => InputDecoration(
        hintText: hint,
        hintStyle: const TextStyle(color: NexoColors.textMuted, letterSpacing: 0),
        filled: true,
        fillColor: NexoColors.surface,
        contentPadding: const EdgeInsets.symmetric(horizontal: 14, vertical: 13),
        border: OutlineInputBorder(
          borderRadius: BorderRadius.circular(8),
          borderSide: const BorderSide(color: NexoColors.border),
        ),
        enabledBorder: OutlineInputBorder(
          borderRadius: BorderRadius.circular(8),
          borderSide: const BorderSide(color: NexoColors.border),
        ),
        focusedBorder: OutlineInputBorder(
          borderRadius: BorderRadius.circular(8),
          borderSide: const BorderSide(color: NexoColors.accent),
        ),
      );
}
