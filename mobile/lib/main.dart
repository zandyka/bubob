import 'package:flutter/material.dart';

import 'app/app.dart';

export 'app/app.dart' show AppGate, BubobApp;

void main() {
  WidgetsFlutterBinding.ensureInitialized();
  runApp(const BubobApp());
}
