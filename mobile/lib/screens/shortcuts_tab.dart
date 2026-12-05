import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:provider/provider.dart';

import '../services/remote_controller.dart';
import '../theme/nexo_theme.dart';

class ShortcutsTab extends StatefulWidget {
  const ShortcutsTab({super.key});

  @override
  State<ShortcutsTab> createState() => _ShortcutsTabState();
}

class _ShortcutsTabState extends State<ShortcutsTab> {
  int _mode = 0; // 0 = Launch, 1 = Monev Helper Remote
  final _cmdCtrl = TextEditingController();
  final _monevNotesCtrl = TextEditingController();
  bool _runningCmd = false;
  bool _runningMonev = false;
  bool _monevAutoSubmit = false;

  static const _quickChips = [
    ('Coding & Bugfix', 'Lanjut coding fitur, refactor, dan perbaikan bug'),
    ('Rapat Tim', 'Ikut meeting harian dan koordinasi bersama tim'),
    ('Olah Data', 'Analisis data, rekap data, dan verifikasi laporan'),
    ('Riset Materi', 'Mempelajari dokumentasi teknis dan riset materi'),
  ];

  @override
  void dispose() {
    _cmdCtrl.dispose();
    _monevNotesCtrl.dispose();
    super.dispose();
  }

  IconData _iconFor(String name) {
    switch (name) {
      case 'antigravity':
        return Icons.rocket_launch_outlined;
      case 'code':
        return Icons.code_rounded;
      case 'terminal':
        return Icons.terminal_rounded;
      case 'music':
        return Icons.music_note_rounded;
      case 'globe':
        return Icons.public_rounded;
      case 'folder':
        return Icons.folder_outlined;
      case 'activity':
        return Icons.monitor_heart_outlined;
      default:
        return Icons.north_east_rounded;
    }
  }

  Future<void> _execMonev(BuildContext context, String action, {Map<String, dynamic>? payload, String? successMsg}) async {
    setState(() => _runningMonev = true);
    try {
      await context.read<RemoteController>().runMonevCommand(action, payload: payload);
      HapticFeedback.mediumImpact();
      if (context.mounted && successMsg != null) {
        ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text(successMsg)));
      }
    } catch (e) {
      if (context.mounted) {
        ScaffoldMessenger.of(context).showSnackBar(
          SnackBar(content: Text(e.toString().replaceFirst('Exception: ', ''))),
        );
      }
    } finally {
      if (mounted) setState(() => _runningMonev = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    final ctrl = context.watch<RemoteController>();

    return Column(
      children: [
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
                _SegItem(
                  label: 'Quick Launch',
                  selected: _mode == 0,
                  onTap: () => setState(() => _mode = 0),
                ),
                _SegItem(
                  label: 'Monev Helper',
                  dot: ctrl.snapshot.monev.connected,
                  selected: _mode == 1,
                  onTap: () => setState(() => _mode = 1),
                ),
              ],
            ),
          ),
        ),

        Expanded(
          child: _mode == 0 ? _buildLaunchView(context, ctrl) : _buildMonevView(context, ctrl),
        ),
      ],
    );
  }

  Widget _buildLaunchView(BuildContext context, RemoteController ctrl) {
    final shortcuts = ctrl.snapshot.shortcuts;
    final allowShell = ctrl.snapshot.allowArbitraryTerminal;

    return ListView(
      padding: const EdgeInsets.fromLTRB(16, 6, 16, 28),
      children: [
        GridView.builder(
          shrinkWrap: true,
          physics: const NeverScrollableScrollPhysics(),
          itemCount: shortcuts.length,
          gridDelegate: const SliverGridDelegateWithFixedCrossAxisCount(
            crossAxisCount: 2,
            mainAxisSpacing: 8,
            crossAxisSpacing: 8,
            childAspectRatio: 2.15,
          ),
          itemBuilder: (context, idx) {
            final sc = shortcuts[idx];
            final isAntigravity = sc.id == 'antigravity';
            return Material(
              color: NexoColors.surface,
              borderRadius: BorderRadius.circular(10),
              child: InkWell(
                borderRadius: BorderRadius.circular(10),
                onTap: () async {
                  HapticFeedback.lightImpact();
                  try {
                    final out = await ctrl.runShortcut(sc.id);
                    if (context.mounted) {
                      ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text('${sc.name}: $out')));
                    }
                  } catch (e) {
                    if (context.mounted) {
                      ScaffoldMessenger.of(context).showSnackBar(
                        SnackBar(content: Text(e.toString().replaceFirst('Exception: ', ''))),
                      );
                    }
                  }
                },
                child: Container(
                  padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 10),
                  decoration: BoxDecoration(
                    borderRadius: BorderRadius.circular(10),
                    border: Border.all(color: isAntigravity ? NexoColors.accentBorder : NexoColors.border),
                  ),
                  child: Row(
                    children: [
                      Icon(
                        _iconFor(sc.icon),
                        size: 19,
                        color: isAntigravity ? NexoColors.accent : NexoColors.textPrimary,
                      ),
                      const SizedBox(width: 10),
                      Expanded(
                        child: Column(
                          crossAxisAlignment: CrossAxisAlignment.start,
                          mainAxisAlignment: MainAxisAlignment.center,
                          children: [
                            Text(
                              sc.name,
                              overflow: TextOverflow.ellipsis,
                              style: const TextStyle(
                                color: NexoColors.textPrimary,
                                fontWeight: FontWeight.w500,
                                fontSize: 13,
                              ),
                            ),
                            Text(
                              sc.kind,
                              style: NexoText.mono.copyWith(fontSize: 10, color: NexoColors.textMuted),
                            ),
                          ],
                        ),
                      ),
                    ],
                  ),
                ),
              ),
            );
          },
        ),

        const SizedBox(height: 16),
        _MirrorPhoneCard(
          onOpenSettings: () async {
            HapticFeedback.lightImpact();
            final opened = await ctrl.openPhoneSettings();
            if (opened) return;
            if (!context.mounted) return;
            ScaffoldMessenger.of(context).showSnackBar(
              const SnackBar(content: Text('Couldn\'t open Settings here. Open it from your home screen instead.')),
            );
          },
        ),

        const SizedBox(height: 20),
        const Divider(color: NexoColors.borderSubtle, height: 1),
        const SizedBox(height: 14),

        Row(
          children: [
            const Text('Terminal', style: NexoText.sectionLabel),
            const Spacer(),
            Text(
              allowShell ? 'unlocked' : 'locked on PC',
              style: NexoText.mono.copyWith(
                fontSize: 11,
                color: allowShell ? NexoColors.accent : NexoColors.textMuted,
              ),
            ),
          ],
        ),
        const SizedBox(height: 10),

        if (!allowShell)
          const Text(
            'Arbitrary commands are off by default. Enable "Allow arbitrary terminal commands" in the Desktop Island Settings if needed.',
            style: TextStyle(fontSize: 12, height: 1.45, color: NexoColors.textMuted),
          )
        else
          Row(
            children: [
              Expanded(
                child: TextField(
                  controller: _cmdCtrl,
                  style: NexoText.mono.copyWith(fontSize: 13),
                  decoration: InputDecoration(
                    hintText: 'git status',
                    hintStyle: const TextStyle(color: NexoColors.textMuted),
                    filled: true,
                    fillColor: NexoColors.surface,
                    contentPadding: const EdgeInsets.symmetric(horizontal: 12, vertical: 11),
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
                  ),
                ),
              ),
              const SizedBox(width: 8),
              SizedBox(
                height: 44,
                child: FilledButton(
                  onPressed: _runningCmd
                      ? null
                      : () async {
                          final cmd = _cmdCtrl.text.trim();
                          if (cmd.isEmpty) return;
                          setState(() => _runningCmd = true);
                          try {
                            await ctrl.runTerminalCommand(cmd);
                          } catch (e) {
                            if (context.mounted) {
                              ScaffoldMessenger.of(context).showSnackBar(
                                SnackBar(content: Text(e.toString().replaceFirst('Exception: ', ''))),
                              );
                            }
                          } finally {
                            if (mounted) setState(() => _runningCmd = false);
                          }
                        },
                  style: FilledButton.styleFrom(
                    backgroundColor: NexoColors.textPrimary,
                    foregroundColor: NexoColors.bg,
                    shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(8)),
                  ),
                  child: const Text('Run', style: TextStyle(fontWeight: FontWeight.w600)),
                ),
              ),
            ],
          ),

        if (ctrl.lastTerminalOutput.isNotEmpty) ...[
          const SizedBox(height: 12),
          Container(
            width: double.infinity,
            padding: const EdgeInsets.all(12),
            decoration: BoxDecoration(
              color: NexoColors.surface,
              borderRadius: BorderRadius.circular(8),
              border: Border.all(color: NexoColors.border),
            ),
            child: SelectableText(
              ctrl.lastTerminalOutput,
              style: NexoText.mono.copyWith(fontSize: 11, color: NexoColors.textSecondary, height: 1.4),
            ),
          ),
        ],
      ],
    );
  }

  Widget _buildMonevView(BuildContext context, RemoteController ctrl) {
    final monev = ctrl.snapshot.monev;

    return ListView(
      padding: const EdgeInsets.fromLTRB(16, 6, 16, 28),
      children: [
        // Live Bridge & Daily Status Header
        Container(
          padding: const EdgeInsets.all(14),
          decoration: BoxDecoration(
            color: NexoColors.surface,
            borderRadius: BorderRadius.circular(10),
            border: Border.all(color: NexoColors.border),
          ),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Row(
                children: [
                  Container(
                    width: 7,
                    height: 7,
                    decoration: BoxDecoration(
                      shape: BoxShape.circle,
                      color: monev.connected ? NexoColors.success : NexoColors.textMuted,
                    ),
                  ),
                  const SizedBox(width: 8),
                  Text(
                    monev.connected ? 'Chrome extension linked' : 'Extension offline',
                    style: const TextStyle(color: NexoColors.textPrimary, fontSize: 13, fontWeight: FontWeight.w600),
                  ),
                  const Spacer(),
                  if (monev.connected)
                    Container(
                      padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 3),
                      decoration: BoxDecoration(
                        color: monev.submittedToday ? NexoColors.surfaceRaised : NexoColors.accentMuted,
                        borderRadius: BorderRadius.circular(6),
                        border: Border.all(
                          color: monev.submittedToday ? NexoColors.border : NexoColors.accentBorder,
                        ),
                      ),
                      child: Text(
                        monev.submittedToday ? 'Sudah absen' : 'Belum absen',
                        style: NexoText.mono.copyWith(
                          fontSize: 10,
                          color: monev.submittedToday ? NexoColors.textPrimary : NexoColors.accent,
                        ),
                      ),
                    ),
                ],
              ),
              const SizedBox(height: 8),
              if (!monev.connected)
                const Text(
                  'Buka Chrome di PC lalu klik Reload pada extension Monev Helper di chrome://extensions agar terhubung ke Bubob.',
                  style: TextStyle(fontSize: 12, height: 1.45, color: NexoColors.textSecondary),
                )
              else
                Text(
                  'Reminder ${monev.todayReminderTime} · Auto-Isi Darurat ${monev.autoFallbackEnabled ? monev.autoFallbackTime : 'Off'}',
                  style: NexoText.mono.copyWith(fontSize: 11, color: NexoColors.textSecondary),
                ),
            ],
          ),
        ),

        const SizedBox(height: 16),

        // Notes Input + Quick Chips
        const Text('Catatan kegiatan hari ini', style: NexoText.sectionLabel),
        const SizedBox(height: 8),
        TextField(
          controller: _monevNotesCtrl,
          maxLines: 3,
          style: const TextStyle(color: NexoColors.textPrimary, fontSize: 13),
          decoration: InputDecoration(
            hintText: 'Misal: lanjut coding fitur dashboard, meeting tim, perbaiki bug...',
            hintStyle: const TextStyle(color: NexoColors.textMuted, fontSize: 12),
            filled: true,
            fillColor: NexoColors.surface,
            contentPadding: const EdgeInsets.all(12),
            border: OutlineInputBorder(
              borderRadius: BorderRadius.circular(10),
              borderSide: const BorderSide(color: NexoColors.border),
            ),
            enabledBorder: OutlineInputBorder(
              borderRadius: BorderRadius.circular(10),
              borderSide: const BorderSide(color: NexoColors.border),
            ),
            focusedBorder: OutlineInputBorder(
              borderRadius: BorderRadius.circular(10),
              borderSide: const BorderSide(color: NexoColors.accent),
            ),
          ),
        ),
        const SizedBox(height: 8),
        Wrap(
          spacing: 6,
          runSpacing: 6,
          children: _quickChips.map((chip) {
            return GestureDetector(
              onTap: () {
                final cur = _monevNotesCtrl.text.trim();
                _monevNotesCtrl.text = cur.isEmpty ? chip.$2 : '$cur, ${chip.$2}';
              },
              child: Container(
                padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 6),
                decoration: BoxDecoration(
                  color: NexoColors.surface,
                  borderRadius: BorderRadius.circular(7),
                  border: Border.all(color: NexoColors.border),
                ),
                child: Text(chip.$1, style: const TextStyle(fontSize: 11, color: NexoColors.textSecondary)),
              ),
            );
          }).toList(),
        ),

        const SizedBox(height: 10),
        Row(
          children: [
            const Expanded(
              child: Text(
                'Auto-submit (langsung klik Simpan di Monev)',
                style: TextStyle(fontSize: 12, color: NexoColors.textSecondary),
              ),
            ),
            Switch(
              value: _monevAutoSubmit,
              activeThumbColor: NexoColors.accent,
              onChanged: (v) => setState(() => _monevAutoSubmit = v),
            ),
          ],
        ),

        const SizedBox(height: 8),

        // Primary Generate & Fill Buttons
        Row(
          children: [
            Expanded(
              child: FilledButton(
                onPressed: _runningMonev
                    ? null
                    : () => _execMonev(
                          context,
                          'generate_ai_and_fill',
                          payload: {
                            'notes': _monevNotesCtrl.text.trim(),
                            'autoSubmit': _monevAutoSubmit,
                            'checkConfirmation': true,
                          },
                          successMsg: 'AI selesai meracik & mengisi form Monev di PC',
                        ),
                style: FilledButton.styleFrom(
                  backgroundColor: NexoColors.textPrimary,
                  foregroundColor: NexoColors.bg,
                  padding: const EdgeInsets.symmetric(vertical: 14),
                  shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(10)),
                ),
                child: Text(
                  _runningMonev ? 'Memproses...' : 'Generate AI & Isi',
                  style: const TextStyle(fontWeight: FontWeight.w600, fontSize: 13),
                ),
              ),
            ),
            const SizedBox(width: 8),
            Expanded(
              child: OutlinedButton(
                onPressed: _runningMonev
                    ? null
                    : () => _execMonev(
                          context,
                          'generate_local_and_fill',
                          payload: {
                            'notes': _monevNotesCtrl.text.trim(),
                            'autoSubmit': _monevAutoSubmit,
                            'checkConfirmation': true,
                          },
                          successMsg: 'Template lokal selesai mengisi form Monev di PC',
                        ),
                style: OutlinedButton.styleFrom(
                  backgroundColor: NexoColors.surface,
                  foregroundColor: NexoColors.textPrimary,
                  side: const BorderSide(color: NexoColors.border),
                  padding: const EdgeInsets.symmetric(vertical: 14),
                  shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(10)),
                ),
                child: const Text('Template Lokal', style: TextStyle(fontWeight: FontWeight.w500, fontSize: 13)),
              ),
            ),
          ],
        ),

        const SizedBox(height: 16),
        const Divider(color: NexoColors.borderSubtle, height: 1),
        const SizedBox(height: 14),

        // Quick Utility Actions
        const Text('Aksi cepat', style: NexoText.sectionLabel),
        const SizedBox(height: 10),
        GridView.count(
          crossAxisCount: 2,
          shrinkWrap: true,
          physics: const NeverScrollableScrollPhysics(),
          mainAxisSpacing: 8,
          crossAxisSpacing: 8,
          childAspectRatio: 3.1,
          children: [
            _MonevBtn(
              label: 'Buka Tab Monev',
              onTap: () => _execMonev(context, 'open_monev', successMsg: 'Tab Monev dibuka di PC'),
            ),
            _MonevBtn(
              label: 'Buka Popup',
              onTap: () => _execMonev(context, 'open_popup', successMsg: 'Popup Monev dibuka di PC'),
            ),
            _MonevBtn(
              label: 'Auto-Isi Darurat',
              accent: true,
              onTap: () => _execMonev(
                context,
                'auto_fallback_now',
                payload: {'autoSubmit': _monevAutoSubmit},
                successMsg: 'Auto-Isi Darurat dijalankan di PC',
              ),
            ),
            _MonevBtn(
              label: monev.autoFallbackEnabled ? 'Matikan Darurat' : 'Aktifkan Darurat',
              onTap: () => _execMonev(
                context,
                'toggle_fallback',
                payload: {'enabled': !monev.autoFallbackEnabled},
                successMsg: 'Jadwal Auto-Isi Darurat diperbarui',
              ),
            ),
          ],
        ),

        // Preview Last Report
        if (monev.lastReport != null) ...[
          const SizedBox(height: 18),
          const Divider(color: NexoColors.borderSubtle, height: 1),
          const SizedBox(height: 14),
          const Text('Preview laporan terakhir', style: NexoText.sectionLabel),
          const SizedBox(height: 10),
          _ReportBlock(title: 'Uraian aktivitas', body: monev.lastReport!.uraian),
          const SizedBox(height: 8),
          _ReportBlock(title: 'Pembelajaran', body: monev.lastReport!.pembelajaran),
          const SizedBox(height: 8),
          _ReportBlock(title: 'Kendala', body: monev.lastReport!.kendala),
        ],
      ],
    );
  }
}

/// "Show this phone on your PC" — the PC mirrors/controls this phone via scrcpy over ADB.
class _MirrorPhoneCard extends StatelessWidget {
  final VoidCallback onOpenSettings;

  const _MirrorPhoneCard({required this.onOpenSettings});

  static const _steps = [
    'Open Settings › About phone and tap Build number 7 times. That unlocks Developer options.',
    'In Settings › Developer options, turn on Wireless debugging (phone and PC on the same Wi-Fi), or USB debugging if you\'re using a cable.',
    'On your PC, open Bubob Control Center › Phone and press Mirror phone. If this phone asks to allow debugging, tap Allow.',
  ];

  @override
  Widget build(BuildContext context) {
    return Container(
      padding: const EdgeInsets.all(14),
      decoration: bubobGlassBox(radius: 16),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          const Row(
            children: [
              Icon(Icons.phone_android_rounded, size: 18, color: NexoColors.textPrimary),
              SizedBox(width: 8),
              Expanded(
                child: Text(
                  'Show this phone on your PC',
                  style: TextStyle(color: NexoColors.textPrimary, fontWeight: FontWeight.w700, fontSize: 14),
                ),
              ),
            ],
          ),
          const SizedBox(height: 6),
          const Text(
            'See this phone in a window on your PC and use it with your mouse and keyboard. One-time setup:',
            style: TextStyle(fontSize: 12.5, height: 1.45, color: NexoColors.textSecondary),
          ),
          const SizedBox(height: 12),
          for (var i = 0; i < _steps.length; i++)
            Padding(
              padding: const EdgeInsets.only(bottom: 10),
              child: Row(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Container(
                    width: 22,
                    height: 22,
                    alignment: Alignment.center,
                    decoration: BoxDecoration(
                      color: NexoColors.surfaceRaised,
                      shape: BoxShape.circle,
                      border: Border.all(color: NexoColors.border),
                    ),
                    child: Text(
                      '${i + 1}',
                      style: NexoText.mono.copyWith(fontSize: 11.5, fontWeight: FontWeight.w700),
                    ),
                  ),
                  const SizedBox(width: 10),
                  Expanded(
                    child: Text(
                      _steps[i],
                      style: const TextStyle(fontSize: 12.5, height: 1.45, color: NexoColors.textPrimary),
                    ),
                  ),
                ],
              ),
            ),
          const SizedBox(height: 2),
          OutlinedButton.icon(
            onPressed: onOpenSettings,
            icon: const Icon(Icons.settings_outlined, size: 17),
            label: const Text('Open Settings', style: TextStyle(fontWeight: FontWeight.w700, fontSize: 13)),
            style: OutlinedButton.styleFrom(
              foregroundColor: NexoColors.textPrimary,
              side: const BorderSide(color: NexoColors.border),
              padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 11),
              shape: const StadiumBorder(),
            ),
          ),
        ],
      ),
    );
  }
}

class _SegItem extends StatelessWidget {
  final String label;
  final bool selected;
  final bool dot;
  final VoidCallback onTap;

  const _SegItem({required this.label, required this.selected, required this.onTap, this.dot = false});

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
          child: Row(
            mainAxisAlignment: MainAxisAlignment.center,
            children: [
              if (dot)
                Container(
                  width: 5,
                  height: 5,
                  margin: const EdgeInsets.only(right: 6),
                  decoration: const BoxDecoration(color: NexoColors.success, shape: BoxShape.circle),
                ),
              Text(
                label,
                style: TextStyle(
                  fontSize: 12,
                  fontWeight: selected ? FontWeight.w600 : FontWeight.w400,
                  color: selected ? NexoColors.textPrimary : NexoColors.textSecondary,
                ),
              ),
            ],
          ),
        ),
      ),
    );
  }
}

class _MonevBtn extends StatelessWidget {
  final String label;
  final bool accent;
  final VoidCallback onTap;

  const _MonevBtn({required this.label, required this.onTap, this.accent = false});

  @override
  Widget build(BuildContext context) {
    return Material(
      color: NexoColors.surface,
      borderRadius: BorderRadius.circular(9),
      child: InkWell(
        borderRadius: BorderRadius.circular(9),
        onTap: onTap,
        child: Container(
          alignment: Alignment.center,
          padding: const EdgeInsets.symmetric(horizontal: 10),
          decoration: BoxDecoration(
            borderRadius: BorderRadius.circular(9),
            border: Border.all(color: accent ? NexoColors.accentBorder : NexoColors.border),
          ),
          child: Text(
            label,
            overflow: TextOverflow.ellipsis,
            style: TextStyle(
              fontSize: 12,
              fontWeight: FontWeight.w500,
              color: accent ? NexoColors.accent : NexoColors.textPrimary,
            ),
          ),
        ),
      ),
    );
  }
}

class _ReportBlock extends StatelessWidget {
  final String title;
  final String body;
  const _ReportBlock({required this.title, required this.body});

  @override
  Widget build(BuildContext context) {
    return Container(
      padding: const EdgeInsets.all(12),
      decoration: BoxDecoration(
        color: NexoColors.surface,
        borderRadius: BorderRadius.circular(9),
        border: Border.all(color: NexoColors.border),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Row(
            children: [
              Text(title, style: const TextStyle(fontSize: 11, fontWeight: FontWeight.w600, color: NexoColors.textSecondary)),
              const Spacer(),
              Text('${body.length} chr', style: NexoText.mono.copyWith(fontSize: 10, color: NexoColors.textMuted)),
            ],
          ),
          const SizedBox(height: 6),
          Text(
            body.isEmpty ? '-' : body,
            style: const TextStyle(fontSize: 12, height: 1.45, color: NexoColors.textPrimary),
          ),
        ],
      ),
    );
  }
}
