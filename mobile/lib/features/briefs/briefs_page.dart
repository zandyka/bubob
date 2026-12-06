import 'package:flutter/material.dart';

import '../../app/theme.dart';
import '../../ui/page.dart';
import 'brief_recorder_view.dart';

/// Briefs and meeting notes (the same recorder as Deck > Brief).
class BriefsPage extends StatelessWidget {
  const BriefsPage({super.key});

  @override
  Widget build(BuildContext context) {
    return const BubobScaffold(
      title: 'Briefs',
      subtitle: 'Record a brief, get a transcript, summary and action plan.',
      body: Padding(
        padding: EdgeInsets.fromLTRB(BubobSpace.m, BubobSpace.s, BubobSpace.m, 0),
        child: BriefRecorderView(),
      ),
    );
  }
}
