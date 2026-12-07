import 'dart:async';

import 'package:flutter/material.dart';
import 'package:provider/provider.dart';

import '../../app/theme.dart';
import '../../core/models/hub_models.dart';
import '../../core/services/remote_controller.dart';
import '../../ui/haptics.dart';
import '../../ui/inner_back.dart';
import '../../ui/sheets.dart';
import '../../ui/toast.dart';

/// Office Brief / Meeting Recorder + Synced Transcript Notepad + Auto Summary & Action Plan.
class BriefRecorderView extends StatefulWidget {
  /// Opens this brief's detail first (from the Pulse brief card).
  final String? initialNoteId;

  const BriefRecorderView({super.key, this.initialNoteId});

  @override
  State<BriefRecorderView> createState() => _BriefRecorderViewState();
}

class _BriefRecorderViewState extends State<BriefRecorderView> {
  bool _liveSpeechMode = true; // true = free continuous live transcript; false = full WAV audio upload
  String _locale = 'id-ID';
  final _titleCtrl = TextEditingController();
  final _liveBufCtrl = TextEditingController();
  bool _liveRunning = false;
  int _elapsedSec = 0;
  Timer? _ticker;

  // Detail viewer state
  String? _selectedId;
  int _detailTab = 0; // 0 = Plan, 1 = Notepad
  final _editTranscriptCtrl = TextEditingController();
  final _addTaskCtrl = TextEditingController();
  bool _busyDetail = false;

  @override
  void initState() {
    super.initState();
    final id = widget.initialNoteId;
    if (id != null) {
      final note = context.read<RemoteController>().snapshot.meetings.where((m) => m.id == id).firstOrNull;
      if (note != null) {
        _selectedId = note.id;
        _editTranscriptCtrl.text = note.transcript;
      }
    }
  }

  @override
  void dispose() {
    _liveRunning = false;
    _ticker?.cancel();
    _titleCtrl.dispose();
    _liveBufCtrl.dispose();
    _editTranscriptCtrl.dispose();
    _addTaskCtrl.dispose();
    super.dispose();
  }

  void _startTicker() {
    _ticker?.cancel();
    _elapsedSec = 0;
    _ticker = Timer.periodic(const Duration(seconds: 1), (_) {
      if (mounted) setState(() => _elapsedSec++);
    });
  }

  void _stopTicker() {
    _ticker?.cancel();
    _ticker = null;
  }

  Future<void> _toggleLiveSpeech(RemoteController ctrl) async {
    if (_liveRunning) {
      setState(() => _liveRunning = false);
      _stopTicker();
      await ctrl.cancelSpeechListening();
      final transcript = _liveBufCtrl.text.trim();
      if (transcript.isNotEmpty) {
        await _finalizeTranscript(ctrl, transcript);
      }
      return;
    }

    setState(() {
      _liveRunning = true;
      _liveBufCtrl.clear();
    });
    _startTicker();

    // Continuous auto-restarting Android speech recognition loop
    while (_liveRunning && mounted) {
      try {
        final chunk = await ctrl.listenSpeechChunk(locale: _locale);
        if (!mounted) break;
        if (chunk.isNotEmpty) {
          final prev = _liveBufCtrl.text.trim();
          _liveBufCtrl.text = prev.isEmpty ? chunk : '$prev\n$chunk';
          setState(() {});
        }
        await Future<void>.delayed(const Duration(milliseconds: 220));
      } catch (e) {
        if (!_liveRunning || !mounted) break;
        // Brief pause before retrying transient speech timeout
        await Future<void>.delayed(const Duration(milliseconds: 500));
      }
    }
  }

  Future<void> _finalizeTranscript(RemoteController ctrl, String transcript) async {
    try {
      final note = await ctrl.submitBriefTranscript(
        title: _titleCtrl.text.trim().isEmpty ? null : _titleCtrl.text.trim(),
        transcript: transcript,
        durationSec: _elapsedSec,
      );
      if (!mounted) return;
      _titleCtrl.clear();
      _liveBufCtrl.clear();
      _openDetail(note);
      BubobToast.success(context, 'Transkrip & rencana kerja selesai & sinkron ke Desktop');
    } catch (e) {
      if (mounted) {
        BubobToast.error(context, e);
      }
    }
  }

  Future<void> _toggleAudioRecord(RemoteController ctrl) async {
    Haptics.medium();
    if (ctrl.meetingRecording) {
      _stopTicker();
      try {
        final note = await ctrl.stopBriefAudioAndProcess(
          title: _titleCtrl.text.trim().isEmpty ? null : _titleCtrl.text.trim(),
          locale: _locale,
          extraNotes: _liveBufCtrl.text.trim().isEmpty ? null : _liveBufCtrl.text.trim(),
        );
        if (!mounted) return;
        _titleCtrl.clear();
        _liveBufCtrl.clear();
        _openDetail(note);
        BubobToast.success(context, 'Rekaman diproses & sinkron ke Desktop');
      } catch (e) {
        if (mounted) {
          BubobToast.error(context, e);
        }
      }
      return;
    }

    try {
      final ok = await ctrl.startBriefAudioRecording();
      if (ok && mounted) {
        _startTicker();
      } else if (mounted) {
        BubobToast.error(context, 'Bubob needs microphone access to record. Allow it in Android settings.');
      }
    } catch (e) {
      if (mounted) {
        BubobToast.error(context, e);
      }
    }
  }

  void _openDetail(MeetingNote note) {
    setState(() {
      _selectedId = note.id;
      _detailTab = 0;
      _editTranscriptCtrl.text = note.transcript;
    });
  }

  @override
  Widget build(BuildContext context) {
    // Rebuild only for brief-related changes, never for telemetry or media ticks.
    context.select<RemoteController, (List<MeetingNote>, bool, bool, MemoryIndexStats)>(
      (c) => (c.snapshot.meetings, c.meetingRecording, c.meetingProcessing, c.snapshot.memoryStats),
    );
    final ctrl = context.read<RemoteController>();
    final meetings = ctrl.snapshot.meetings;

    MeetingNote? selected;
    if (_selectedId != null) {
      selected = meetings.where((m) => m.id == _selectedId).firstOrNull;
      if (selected == null) _selectedId = null;
    }
    // Android back closes a brief's detail before leaving the page.
    return InnerBackHandler(
      enabled: selected != null,
      onBack: () => setState(() => _selectedId = null),
      child: selected != null ? _buildDetailView(context, ctrl, selected) : _buildList(context, ctrl, meetings),
    );
  }

  Widget _buildList(BuildContext context, RemoteController ctrl, List<MeetingNote> meetings) {
    final t = BubobTheme.of(context);

    final isRecording = _liveSpeechMode ? _liveRunning : ctrl.meetingRecording;

    return ListView(
      padding: EdgeInsets.zero,
      children: [
        // Recorder Card
        Container(
          padding: const EdgeInsets.all(14),
          decoration: t.glassBox(
            radius: 16,
            borderColor: isRecording ? NexoColors.dangerBorder : NexoColors.border,
          ),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [
              Row(
                children: [
                  Container(
                    width: 8,
                    height: 8,
                    decoration: BoxDecoration(
                      shape: BoxShape.circle,
                      color: isRecording ? NexoColors.danger : NexoColors.textMuted,
                    ),
                  ),
                  const SizedBox(width: 8),
                  Expanded(
                    child: Text(
                      isRecording
                          ? 'Merekam brief · ${formatClock(_elapsedSec)}'
                          : 'Rekam Brief / Meeting',
                      style: const TextStyle(
                        color: NexoColors.textPrimary,
                        fontWeight: FontWeight.w500,
                        fontSize: 13.5,
                      ),
                    ),
                  ),
                  GestureDetector(
                    onTap: () => setState(() => _locale = _locale == 'id-ID' ? 'en-US' : 'id-ID'),
                    child: Container(
                      padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 3),
                      decoration: BoxDecoration(
                        color: NexoColors.surfaceRaised,
                        borderRadius: BorderRadius.circular(6),
                        border: Border.all(color: NexoColors.border),
                      ),
                      child: Text(_locale, style: NexoText.mono.copyWith(fontSize: 10, color: t.accent)),
                    ),
                  ),
                ],
              ),

              const SizedBox(height: 10),

              // Mode toggle: Live Speech (Free Instant) vs Audio WAV (Full AI)
              Row(
                children: [
                  Expanded(
                    child: _ModePill(
                      label: 'Live Speech',
                      selected: _liveSpeechMode,
                      onTap: isRecording ? null : () => setState(() => _liveSpeechMode = true),
                    ),
                  ),
                  const SizedBox(width: 6),
                  Expanded(
                    child: _ModePill(
                      label: 'Audio WAV + AI',
                      selected: !_liveSpeechMode,
                      onTap: isRecording ? null : () => setState(() => _liveSpeechMode = false),
                    ),
                  ),
                ],
              ),

              const SizedBox(height: 10),

              TextField(
                controller: _titleCtrl,
                style: const TextStyle(color: NexoColors.textPrimary, fontSize: 13),
                decoration: InputDecoration(
                  hintText: 'Judul brief / meeting (opsional)',
                  hintStyle: const TextStyle(color: NexoColors.textMuted, fontSize: 12),
                  isDense: true,
                  filled: true,
                  fillColor: BubobTheme.of(context).glassFill,
                  contentPadding: const EdgeInsets.symmetric(horizontal: 12, vertical: 10),
                  border: OutlineInputBorder(
                    borderRadius: BorderRadius.circular(9),
                    borderSide: const BorderSide(color: NexoColors.border),
                  ),
                  enabledBorder: OutlineInputBorder(
                    borderRadius: BorderRadius.circular(9),
                    borderSide: const BorderSide(color: NexoColors.border),
                  ),
                ),
              ),

              const SizedBox(height: 12),

              // Big Record / Stop & Process button
              Row(
                children: [
                  Expanded(
                    child: FilledButton.icon(
                      onPressed: ctrl.meetingProcessing
                          ? null
                          : () {
                              if (_liveSpeechMode) {
                                _toggleLiveSpeech(ctrl);
                              } else {
                                _toggleAudioRecord(ctrl);
                              }
                            },
                      style: FilledButton.styleFrom(
                        backgroundColor: isRecording ? NexoColors.danger : NexoColors.textPrimary,
                        foregroundColor: isRecording ? Colors.white : NexoColors.bg,
                        padding: const EdgeInsets.symmetric(vertical: 14),
                        shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(10)),
                      ),
                      icon: Icon(
                        isRecording ? Icons.stop_rounded : Icons.fiber_manual_record_rounded,
                        size: 18,
                      ),
                      label: Text(
                        ctrl.meetingProcessing
                            ? 'Menyusun transkrip & plan...'
                            : isRecording
                                ? 'Selesai & Buat Plan'
                                : 'Mulai Rekam Brief',
                        style: const TextStyle(fontWeight: FontWeight.w600, fontSize: 13),
                      ),
                    ),
                  ),
                ],
              ),

              if (!_liveSpeechMode && ctrl.meetingRecording) ...[
                const SizedBox(height: 10),
                RepaintBoundary(
                  child: ValueListenableBuilder<double>(
                    valueListenable: ctrl.meetingRecordLevel,
                    builder: (context, level, _) => ClipRRect(
                      borderRadius: BorderRadius.circular(4),
                      child: LinearProgressIndicator(
                        minHeight: 4,
                        value: level.clamp(0.05, 1.0),
                        backgroundColor: NexoColors.surfaceRaised,
                        valueColor: const AlwaysStoppedAnimation(NexoColors.danger),
                      ),
                    ),
                  ),
                ),
              ],

              // Live Notepad Preview while recording or manual note entry
              const SizedBox(height: 10),
              TextField(
                controller: _liveBufCtrl,
                maxLines: _liveRunning ? 5 : 3,
                style: NexoText.mono.copyWith(fontSize: 11.5, height: 1.45),
                decoration: InputDecoration(
                  hintText: _liveSpeechMode
                      ? 'Transkrip langsung muncul di sini saat bicara (atau ketik/tempel catatan lalu proses)...'
                      : 'Catatan tambahan opsional saat merekam audio...',
                  hintStyle: const TextStyle(color: NexoColors.textMuted, fontSize: 11.5),
                  filled: true,
                  fillColor: BubobTheme.of(context).glassFill,
                  contentPadding: const EdgeInsets.all(10),
                  border: OutlineInputBorder(
                    borderRadius: BorderRadius.circular(9),
                    borderSide: const BorderSide(color: NexoColors.border),
                  ),
                  enabledBorder: OutlineInputBorder(
                    borderRadius: BorderRadius.circular(9),
                    borderSide: const BorderSide(color: NexoColors.border),
                  ),
                ),
              ),

              if (!isRecording && _liveBufCtrl.text.trim().isNotEmpty && !ctrl.meetingProcessing) ...[
                const SizedBox(height: 8),
                OutlinedButton(
                  onPressed: () => _finalizeTranscript(ctrl, _liveBufCtrl.text.trim()),
                  style: OutlinedButton.styleFrom(
                    foregroundColor: NexoColors.textPrimary,
                    side: const BorderSide(color: NexoColors.border),
                    shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(9)),
                  ),
                  child: const Text('Susun Plan dari Catatan', style: TextStyle(fontSize: 12)),
                ),
              ],
            ],
          ),
        ),

        const SizedBox(height: 14),

        // Synced History Header + Antigravity Memory Context Indicator
        Row(
          children: [
            Text('Brief tersinkron (${meetings.length})', style: NexoText.sectionLabel),
            if (ctrl.snapshot.memoryStats.totalDocs > 0) ...[
              const SizedBox(width: 8),
              Container(
                padding: const EdgeInsets.symmetric(horizontal: 6, vertical: 2),
                decoration: BoxDecoration(
                  color: t.accentMuted,
                  borderRadius: BorderRadius.circular(5),
                  border: Border.all(color: t.accentBorder),
                ),
                child: Text(
                  'Memori ${ctrl.snapshot.memoryStats.totalDocs}',
                  style: NexoText.mono.copyWith(fontSize: 9.5, color: t.accent),
                ),
              ),
            ],
            const Spacer(),
            TextButton(
              onPressed: () => runGuarded(context, ctrl.refreshSnapshot),
              child: const Text('Refresh', style: TextStyle(fontSize: 13, color: NexoColors.textSecondary)),
            ),
          ],
        ),
        const SizedBox(height: 8),

        if (meetings.isEmpty)
          const Padding(
            padding: EdgeInsets.symmetric(vertical: 20),
            child: Text(
              'Belum ada catatan brief. Rekam brief kantor di atas — otomatis muncul transkrip notepad + rangkuman & rencana kerja di HP dan PC.',
              style: TextStyle(fontSize: 12, height: 1.5, color: NexoColors.textMuted),
            ),
          )
        else
          ...meetings.map((m) {
            final done = m.actionPlan.where((a) => a.done).length;
            return GestureDetector(
              onTap: () => _openDetail(m),
              child: Container(
                margin: const EdgeInsets.only(bottom: 8),
                padding: const EdgeInsets.all(12),
                decoration: t.glassBox(radius: 12),
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Row(
                      children: [
                        Container(
                          width: 6,
                          height: 6,
                          decoration: BoxDecoration(
                            shape: BoxShape.circle,
                            color: m.status == 'processing' ? t.accent : NexoColors.success,
                          ),
                        ),
                        const SizedBox(width: 8),
                        Expanded(
                          child: Text(
                            m.title,
                            overflow: TextOverflow.ellipsis,
                            style: const TextStyle(
                              color: NexoColors.textPrimary,
                              fontWeight: FontWeight.w500,
                              fontSize: 13,
                            ),
                          ),
                        ),
                        Text(
                          m.actionPlan.isNotEmpty ? '$done/${m.actionPlan.length}' : formatClock(m.durationSec),
                          style: NexoText.mono.copyWith(fontSize: 11, color: NexoColors.textMuted),
                        ),
                      ],
                    ),
                    if (m.summary.isNotEmpty) ...[
                      const SizedBox(height: 5),
                      Text(
                        m.summary,
                        maxLines: 2,
                        overflow: TextOverflow.ellipsis,
                        style: const TextStyle(fontSize: 11.5, color: NexoColors.textSecondary, height: 1.4),
                      ),
                    ],
                  ],
                ),
              ),
            );
          }),

        const SizedBox(height: 16),
      ],
    );
  }

  Widget _buildDetailView(BuildContext context, RemoteController ctrl, MeetingNote note) {
    final t = BubobTheme.of(context);
    final done = note.actionPlan.where((a) => a.done).length;

    return ListView(
      padding: EdgeInsets.zero,
      children: [
        // Top Detail Header
        Row(
          children: [
            IconButton(
              visualDensity: VisualDensity.compact,
              onPressed: () => setState(() => _selectedId = null),
              icon: const Icon(Icons.arrow_back_rounded, size: 19, color: NexoColors.textPrimary),
            ),
            Expanded(
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Text(
                    note.title,
                    overflow: TextOverflow.ellipsis,
                    style: const TextStyle(color: NexoColors.textPrimary, fontWeight: FontWeight.w600, fontSize: 14),
                  ),
                  Text(
                    '${formatClock(note.durationSec)} · ${note.actionPlan.length} plan',
                    style: NexoText.mono.copyWith(fontSize: 10.5, color: NexoColors.textMuted),
                  ),
                ],
              ),
            ),
            IconButton(
              visualDensity: VisualDensity.compact,
              tooltip: 'Sync to PC To-Do',
              onPressed: _busyDetail
                  ? null
                  : () => runGuarded(
                        context,
                        () => ctrl.updateMeeting(note.id, pushToTodos: true),
                        success: 'Action plan dikirim ke To-Do PC',
                      ),
              icon: const Icon(Icons.checklist_rounded, size: 19, color: NexoColors.textSecondary),
            ),
            IconButton(
              visualDensity: VisualDensity.compact,
              tooltip: 'Hapus brief',
              onPressed: () async {
                final ok = await confirmAction(
                  context,
                  title: 'Delete this brief?',
                  message: 'It is removed from your phone and your PC.',
                  confirmLabel: 'Delete',
                  destructive: true,
                );
                if (!ok || !context.mounted) return;
                final done = await runGuarded(context, () => ctrl.deleteMeeting(note.id));
                if (done && mounted) setState(() => _selectedId = null);
              },
              icon: const Icon(Icons.delete_outline_rounded, size: 18, color: NexoColors.textMuted),
            ),
          ],
        ),

        const SizedBox(height: 8),

        // Plan vs Notepad Switch
        Row(
          children: [
            Expanded(
              child: _ModePill(
                label: 'Ringkasan & Plan ($done/${note.actionPlan.length})',
                selected: _detailTab == 0,
                onTap: () => setState(() => _detailTab = 0),
              ),
            ),
            const SizedBox(width: 6),
            Expanded(
              child: _ModePill(
                label: 'Notepad Transkrip',
                selected: _detailTab == 1,
                onTap: () => setState(() {
                  _detailTab = 1;
                  _editTranscriptCtrl.text = note.transcript;
                }),
              ),
            ),
          ],
        ),

        const SizedBox(height: 12),

        if (_detailTab == 0) ...[
          if (note.summary.isNotEmpty)
            Container(
              padding: const EdgeInsets.all(14),
              decoration: t.glassBox(radius: 14),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  const Text('Ringkasan', style: NexoText.sectionLabel),
                  const SizedBox(height: 6),
                  Text(
                    note.summary,
                    style: const TextStyle(color: NexoColors.textPrimary, fontSize: 12.5, height: 1.45),
                  ),
                ],
              ),
            ),

          if (note.matchedMemories.isNotEmpty) ...[
            const SizedBox(height: 10),
            Wrap(
              spacing: 6,
              runSpacing: 6,
              children: note.matchedMemories
                  .map(
                    (mem) => Container(
                      padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 4),
                      decoration: BoxDecoration(
                        color: t.accentMuted,
                        borderRadius: BorderRadius.circular(7),
                        border: Border.all(color: t.accentBorder),
                      ),
                      child: Row(
                        mainAxisSize: MainAxisSize.min,
                        children: [
                          Icon(Icons.psychology_outlined, size: 13, color: t.accent),
                          const SizedBox(width: 5),
                          Flexible(
                            child: Text(
                              mem.title,
                              maxLines: 1,
                              overflow: TextOverflow.ellipsis,
                              style: NexoText.mono.copyWith(fontSize: 10.5, color: NexoColors.textPrimary),
                            ),
                          ),
                        ],
                      ),
                    ),
                  )
                  .toList(),
            ),
          ],

          if (note.keyPoints.isNotEmpty) ...[
            const SizedBox(height: 10),
            Container(
              padding: const EdgeInsets.all(14),
              decoration: t.glassBox(radius: 14),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  const Text('Poin penting', style: NexoText.sectionLabel),
                  const SizedBox(height: 8),
                  ...note.keyPoints.map(
                    (p) => Padding(
                      padding: const EdgeInsets.only(bottom: 5),
                      child: Row(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          Text('·  ', style: TextStyle(color: t.accent, fontWeight: FontWeight.w600)),
                          Expanded(
                            child: Text(p, style: const TextStyle(color: NexoColors.textSecondary, fontSize: 12, height: 1.4)),
                          ),
                        ],
                      ),
                    ),
                  ),
                ],
              ),
            ),
          ],

          const SizedBox(height: 10),
          Container(
            padding: const EdgeInsets.all(14),
            decoration: t.glassBox(radius: 14),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                const Text('Rencana kerja / Action plan', style: NexoText.sectionLabel),
                const SizedBox(height: 8),
                ...note.actionPlan.map(
                  (act) => InkWell(
                    onTap: () {
                      Haptics.selection();
                      runGuarded(context, () => ctrl.updateMeeting(note.id, toggleActionId: act.id));
                    },
                    child: Padding(
                      padding: const EdgeInsets.symmetric(vertical: 7),
                      child: Row(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          Container(
                            width: 18,
                            height: 18,
                            margin: const EdgeInsets.only(top: 1),
                            decoration: BoxDecoration(
                              color: act.done ? t.accent : Colors.transparent,
                              borderRadius: BorderRadius.circular(5),
                              border: Border.all(color: act.done ? t.accent : NexoColors.border),
                            ),
                            child: act.done
                                ? Icon(Icons.check_rounded, size: 13, color: t.onAccent)
                                : null,
                          ),
                          const SizedBox(width: 10),
                          Expanded(
                            child: Text(
                              act.owner != null && act.owner!.isNotEmpty ? '${act.text} (@${act.owner})' : act.text,
                              style: TextStyle(
                                fontSize: 12.5,
                                height: 1.35,
                                decoration: act.done ? TextDecoration.lineThrough : null,
                                color: act.done ? NexoColors.textMuted : NexoColors.textPrimary,
                              ),
                            ),
                          ),
                        ],
                      ),
                    ),
                  ),
                ),
                const SizedBox(height: 8),
                Row(
                  children: [
                    Expanded(
                      child: TextField(
                        controller: _addTaskCtrl,
                        style: const TextStyle(color: NexoColors.textPrimary, fontSize: 12.5),
                        decoration: InputDecoration(
                          hintText: '+ Tambah langkah rencana...',
                          hintStyle: const TextStyle(color: NexoColors.textMuted, fontSize: 12),
                          isDense: true,
                          filled: true,
                          fillColor: BubobTheme.of(context).glassFill,
                          contentPadding: const EdgeInsets.symmetric(horizontal: 10, vertical: 9),
                          border: OutlineInputBorder(
                            borderRadius: BorderRadius.circular(8),
                            borderSide: const BorderSide(color: NexoColors.border),
                          ),
                        ),
                      ),
                    ),
                    const SizedBox(width: 6),
                    SizedBox(
                      height: 36,
                      child: FilledButton(
                        onPressed: () async {
                          final txt = _addTaskCtrl.text.trim();
                          if (txt.isEmpty) return;
                          _addTaskCtrl.clear();
                          await runGuarded(context, () => ctrl.updateMeeting(note.id, addActionText: txt));
                        },
                        style: FilledButton.styleFrom(
                          backgroundColor: NexoColors.textPrimary,
                          foregroundColor: NexoColors.bg,
                          padding: const EdgeInsets.symmetric(horizontal: 12),
                          shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(8)),
                        ),
                        child: const Icon(Icons.add_rounded, size: 18),
                      ),
                    ),
                  ],
                ),
              ],
            ),
          ),
        ] else ...[
          // Editable Synced Transcript Notepad
          Container(
            padding: const EdgeInsets.all(12),
            decoration: t.glassBox(radius: 14),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.stretch,
              children: [
                TextField(
                  controller: _editTranscriptCtrl,
                  maxLines: 12,
                  style: NexoText.mono.copyWith(fontSize: 12, height: 1.5),
                  decoration: const InputDecoration(
                    // Bare text inside the glass card: opt out of the themed field fill/borders.
                    filled: false,
                    border: InputBorder.none,
                    enabledBorder: InputBorder.none,
                    focusedBorder: InputBorder.none,
                    hintText: 'Transkrip percakapan...',
                    hintStyle: TextStyle(color: NexoColors.textMuted),
                  ),
                ),
                const SizedBox(height: 10),
                Row(
                  children: [
                    Expanded(
                      child: OutlinedButton(
                        onPressed: _busyDetail
                            ? null
                            : () async {
                                setState(() => _busyDetail = true);
                                try {
                                  await runGuarded(
                                    context,
                                    () => ctrl.updateMeeting(note.id, transcript: _editTranscriptCtrl.text),
                                    success: 'Notepad tersimpan ke PC',
                                  );
                                } finally {
                                  if (mounted) setState(() => _busyDetail = false);
                                }
                              },
                        style: OutlinedButton.styleFrom(
                          foregroundColor: NexoColors.textPrimary,
                          side: const BorderSide(color: NexoColors.border),
                          shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(9)),
                        ),
                        child: const Text('Simpan'),
                      ),
                    ),
                    const SizedBox(width: 8),
                    Expanded(
                      child: FilledButton(
                        onPressed: _busyDetail
                            ? null
                            : () async {
                                setState(() => _busyDetail = true);
                                try {
                                  final ok = await runGuarded(
                                    context,
                                    () => ctrl.updateMeeting(
                                      note.id,
                                      transcript: _editTranscriptCtrl.text,
                                      resummarize: true,
                                    ),
                                  );
                                  if (ok && mounted) setState(() => _detailTab = 0);
                                } finally {
                                  if (mounted) setState(() => _busyDetail = false);
                                }
                              },
                        style: FilledButton.styleFrom(
                          backgroundColor: NexoColors.textPrimary,
                          foregroundColor: NexoColors.bg,
                          shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(9)),
                        ),
                        child: Text(_busyDetail ? '...' : 'Susun Ulang Plan'),
                      ),
                    ),
                  ],
                ),
              ],
            ),
          ),
        ],

        const SizedBox(height: 18),
      ],
    );
  }
}

class _ModePill extends StatelessWidget {
  final String label;
  final bool selected;
  final VoidCallback? onTap;

  const _ModePill({required this.label, required this.selected, this.onTap});

  @override
  Widget build(BuildContext context) {
    return GestureDetector(
      onTap: onTap,
      child: Container(
        padding: const EdgeInsets.symmetric(vertical: 8, horizontal: 8),
        alignment: Alignment.center,
        decoration: BoxDecoration(
          color: selected ? NexoColors.surfaceRaised : NexoColors.bg,
          borderRadius: BorderRadius.circular(8),
          border: Border.all(color: selected ? BubobTheme.of(context).accentBorder : NexoColors.border),
        ),
        child: Text(
          label,
          overflow: TextOverflow.ellipsis,
          style: TextStyle(
            fontSize: 11.5,
            fontWeight: selected ? FontWeight.w500 : FontWeight.w400,
            color: selected ? NexoColors.textPrimary : NexoColors.textSecondary,
          ),
        ),
      ),
    );
  }
}
