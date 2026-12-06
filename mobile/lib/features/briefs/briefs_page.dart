import 'package:flutter/material.dart';

import '../../app/theme.dart';
import '../../ui/page.dart';
import 'brief_recorder_view.dart';

/// Briefs and meeting notes: the recorder plus every synced brief.
/// Opened from More, or from the Pulse brief card (optionally straight into one brief).
class BriefsPage extends StatelessWidget {
  /// Show this brief's detail first.
  final String? openNoteId;

  const BriefsPage({super.key, this.openNoteId});

  @override
  Widget build(BuildContext context) {
    return BubobScaffold(
      title: 'Briefs',
      subtitle: 'Record a brief, get a transcript, summary and action plan.',
      body: Padding(
        padding: const EdgeInsets.fromLTRB(BubobSpace.m, BubobSpace.s, BubobSpace.m, 0),
        child: BriefRecorderView(initialNoteId: openNoteId),
      ),
    );
  }
}
