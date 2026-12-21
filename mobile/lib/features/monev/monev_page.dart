import 'package:flutter/material.dart';
import 'package:provider/provider.dart';

import '../../app/theme.dart';
import '../../core/models/hub_models.dart';
import '../../core/services/remote_controller.dart';
import '../../ui/buttons.dart';
import '../../ui/fields.dart';
import '../../ui/haptics.dart';
import '../../ui/page.dart';
import '../../ui/section.dart';
import '../../ui/states.dart';
import '../../ui/toast.dart';

/// Monev Helper: fill today's Monev report on the PC's Chrome from the phone.
class MonevPage extends StatefulWidget {
  const MonevPage({super.key});

  @override
  State<MonevPage> createState() => _MonevPageState();
}

class _MonevPageState extends State<MonevPage> {
  final _notes = TextEditingController();
  bool _autoSubmit = false;
  String? _running;

  static const _quickChips = [
    ('Coding & bugfix', 'Lanjut coding fitur, refactor, dan perbaikan bug'),
    ('Rapat tim', 'Ikut meeting harian dan koordinasi bersama tim'),
    ('Olah data', 'Analisis data, rekap data, dan verifikasi laporan'),
    ('Riset materi', 'Mempelajari dokumentasi teknis dan riset materi'),
  ];

  @override
  void dispose() {
    _notes.dispose();
    super.dispose();
  }

  Future<void> _exec(String action, {Map<String, dynamic>? payload, String? success}) async {
    if (_running != null) return;
    setState(() => _running = action);
    final ok = await runGuarded(
      context,
      () => context.read<RemoteController>().runMonevCommand(action, payload: payload),
      success: success,
    );
    if (ok) Haptics.medium();
    if (mounted) setState(() => _running = null);
  }

  Map<String, dynamic> get _fillPayload => {
        'notes': _notes.text.trim(),
        'autoSubmit': _autoSubmit,
        'checkConfirmation': true,
      };

  @override
  Widget build(BuildContext context) {
    final monev = context.select<RemoteController, MonevBridgeState>((c) => c.snapshot.monev);
    final busy = _running != null;

    return BubobScaffold(
      title: 'Monev',
      subtitle: 'Fill your daily Monev report on the PC.',
      children: [
        const SizedBox(height: BubobSpace.s),
        NoticeBanner(
          tone: monev.submittedToday
              ? NoticeTone.success
              : (monev.connected ? NoticeTone.warning : NoticeTone.info),
          icon: monev.submittedToday
              ? Icons.check_circle_outline_rounded
              : (monev.connected ? Icons.edit_note_rounded : Icons.extension_off_outlined),
          title: monev.submittedToday
              ? 'Sudah absen hari ini'
              : (monev.connected ? 'Belum absen hari ini' : 'Monev Helper is offline'),
          message: monev.submittedToday
              ? 'Notifikasi pengingat Monev dimatikan sampai besok.'
              : monev.connected
                  ? 'Reminder ${monev.todayReminderTime} · Auto-isi darurat '
                      '${monev.autoFallbackEnabled ? monev.autoFallbackTime : 'off'}'
                  : 'Open Chrome on the PC and reload the Monev Helper extension in chrome://extensions.',
        ),
        const SectionHeader('Catatan kegiatan hari ini'),
        TextField(
          controller: _notes,
          minLines: 3,
          maxLines: 6,
          textCapitalization: TextCapitalization.sentences,
          style: const TextStyle(color: NexoColors.textPrimary, fontSize: 14, height: 1.45),
          decoration: bubobInput(hintText: 'Misal: lanjut coding fitur dashboard, meeting tim, perbaiki bug…'),
        ),
        const SizedBox(height: BubobSpace.s),
        Wrap(
          spacing: BubobSpace.s,
          runSpacing: BubobSpace.s,
          children: [
            for (final chip in _quickChips)
              BubobChip(
                label: chip.$1,
                icon: Icons.add_rounded,
                onTap: () {
                  final cur = _notes.text.trim();
                  _notes.text = cur.isEmpty ? chip.$2 : '$cur, ${chip.$2}';
                },
              ),
          ],
        ),
        const SizedBox(height: BubobSpace.m),
        BubobGroup(
          children: [
            ToggleRow(
              icon: Icons.send_outlined,
              title: 'Kirim otomatis',
              subtitle: 'Langsung klik Simpan di Monev setelah form terisi.',
              value: _autoSubmit,
              onChanged: (v) => setState(() => _autoSubmit = v),
            ),
          ],
        ),
        const SizedBox(height: BubobSpace.m),
        Row(
          children: [
            Expanded(
              child: BubobButton(
                expand: true,
                label: 'Isi dengan AI',
                icon: Icons.auto_awesome_rounded,
                busy: _running == 'generate_ai_and_fill',
                onPressed: busy
                    ? null
                    : () => _exec('generate_ai_and_fill',
                        payload: _fillPayload, success: 'AI selesai mengisi form Monev di PC'),
              ),
            ),
            const SizedBox(width: BubobSpace.s),
            Expanded(
              child: BubobButton.secondary(
                expand: true,
                label: 'Template lokal',
                busy: _running == 'generate_local_and_fill',
                onPressed: busy
                    ? null
                    : () => _exec('generate_local_and_fill',
                        payload: _fillPayload, success: 'Template lokal selesai mengisi form Monev di PC'),
              ),
            ),
          ],
        ),
        const SectionHeader('Aksi cepat'),
        BubobGroup(
          children: [
            BubobRow(
              icon: monev.submittedToday ? Icons.undo_rounded : Icons.check_circle_outline_rounded,
              iconColor: monev.submittedToday ? NexoColors.textSecondary : NexoColors.success,
              title: monev.submittedToday ? 'Batalkan tanda sudah absen' : 'Tandai sudah absen hari ini',
              subtitle: monev.submittedToday
                  ? 'Aktifkan kembali pengingat Monev hari ini.'
                  : 'Hilangkan notifikasi Monev di PC & HP sampai besok.',
              onTap: busy
                  ? null
                  : () => _exec(
                        monev.submittedToday ? 'unmark_submitted_today' : 'mark_submitted_today',
                        success: monev.submittedToday
                            ? 'Tanda sudah absen dibatalkan'
                            : 'Monev ditandai sudah absen hari ini',
                      ),
            ),
            BubobRow(
              icon: Icons.open_in_browser_rounded,
              title: 'Buka tab Monev',
              onTap: busy ? null : () => _exec('open_monev', success: 'Tab Monev dibuka di PC'),
            ),
            BubobRow(
              icon: Icons.web_asset_rounded,
              title: 'Buka popup extension',
              onTap: busy ? null : () => _exec('open_popup', success: 'Popup Monev dibuka di PC'),
            ),
            BubobRow(
              icon: Icons.bolt_rounded,
              iconColor: BubobTheme.of(context).accent,
              title: 'Auto-isi darurat sekarang',
              subtitle: 'Mengisi dan mengirim laporan hari ini sekarang juga.',
              onTap: busy
                  ? null
                  : () => _exec('auto_fallback_now',
                      payload: {'autoSubmit': _autoSubmit}, success: 'Auto-isi darurat dijalankan di PC'),
            ),
            ToggleRow(
              icon: Icons.schedule_rounded,
              title: 'Jadwal auto-isi darurat',
              subtitle: 'Isi otomatis jam ${monev.autoFallbackTime} kalau belum absen.',
              value: monev.autoFallbackEnabled,
              onChanged: busy
                  ? null
                  : (v) => _exec('toggle_fallback', payload: {'enabled': v}, success: 'Jadwal auto-isi diperbarui'),
            ),
          ],
        ),
        if (monev.lastReport != null) ...[
          const SectionHeader('Laporan terakhir'),
          _ReportBlock(title: 'Uraian aktivitas', body: monev.lastReport!.uraian),
          const SizedBox(height: BubobSpace.s),
          _ReportBlock(title: 'Pembelajaran', body: monev.lastReport!.pembelajaran),
          const SizedBox(height: BubobSpace.s),
          _ReportBlock(title: 'Kendala', body: monev.lastReport!.kendala),
        ],
      ],
    );
  }
}

class _ReportBlock extends StatelessWidget {
  final String title;
  final String body;

  const _ReportBlock({required this.title, required this.body});

  @override
  Widget build(BuildContext context) {
    return BubobCard(
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Text(title, style: NexoText.sectionLabel),
          const SizedBox(height: BubobSpace.s),
          SelectableText(
            body.isEmpty ? '-' : body,
            style: const TextStyle(fontSize: 13.5, height: 1.5, color: NexoColors.textPrimary),
          ),
        ],
      ),
    );
  }
}
