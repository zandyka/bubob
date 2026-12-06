import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:nexo_remote/features/splash/bubob_intro.dart';
import 'package:nexo_remote/features/splash/intro_timeline.dart';

void main() {
  group('logo formation timeline', () {
    test('starts empty and ends as an open, settled face', () {
      final first = introFrame(0);
      expect(first.dotScale, 0);
      expect(first.pillStarted, isFalse);

      final end = introFrame(1);
      expect(end.stretchX, closeTo(1, 1e-9));
      expect(end.stretchY, closeTo(1, 1e-9));
      expect(end.blackness, closeTo(1, 1e-9));
      expect(end.eyeWidth, closeTo(1, 1e-9));
      expect(end.eyeOpen, closeTo(1, 1e-9));
      expect(end.lookX, 0);
      expect(end.happy, closeTo(0, 1e-9));
      expect(end.glow, 0);
    });

    test('dot, then pill, then eyes — in that order', () {
      final dot = introFrame(0.10);
      expect(dot.dotScale, greaterThan(0.5));
      expect(dot.pillStarted, isFalse);

      final pill = introFrame(0.30);
      expect(pill.pillStarted, isTrue);
      expect(pill.eyeWidth, 0);

      final eyes = introFrame(0.55);
      expect(eyes.eyeWidth, closeTo(1, 1e-9));
      expect(eyes.eyeOpen, greaterThan(0.5));
    });

    test('glances both ways and blinks', () {
      expect(lookAt(0.3), closeTo(-1, 1e-9));
      expect(lookAt(0.7), closeTo(1, 1e-9));
      expect(introFrame(0.77).eyeOpen, lessThan(0.3));
      expect(introFrame(0.88).happy, greaterThan(0.9));
    });

    test('wordmark letters arrive one after another', () {
      expect(introLetter(0.74, 0), greaterThan(introLetter(0.74, 4)));
      expect(introLetter(1, 4), closeTo(1, 1e-9));
      expect(introTagline(0.8), 0);
    });
  });

  test('the intro clock never jumps more than one step per frame', () {
    expect(advanceIntroClock(0, 16), 16);
    expect(advanceIntroClock(100, 900), 100 + introMaxStepMs);
    expect(advanceIntroClock(100, -5), 100);
  });

  testWidgets('a long stall slows the intro instead of skipping the dot',
      (tester) async {
    var done = 0;
    await tester
        .pumpWidget(MaterialApp(home: BubobIntro(onDone: () => done++)));
    expect(find.text('B'), findsOneWidget);
    await tester
        .pump(BubobIntro.startDelay); // first frame + settle, ticker starts
    await tester.pump(const Duration(milliseconds: 16));
    await tester.pump(
        const Duration(milliseconds: 3000)); // one huge hitch on a slow phone
    expect(done, 0); // advanced only 50 ms of animation, not 3 s
    for (var i = 0; i < 400 && done == 0; i++) {
      await tester.pump(const Duration(milliseconds: 16));
    }
    expect(done, 1);
  });

  testWidgets('a tap skips it', (tester) async {
    var skipped = 0;
    await tester
        .pumpWidget(MaterialApp(home: BubobIntro(onDone: () => skipped++)));
    await tester.pump(const Duration(milliseconds: 200));
    await tester.tap(find.byType(BubobIntro));
    await tester.pump();
    expect(skipped, 1);
  });
}
