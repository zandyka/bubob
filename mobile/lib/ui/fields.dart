import 'package:flutter/material.dart';

import '../app/theme.dart';

/// The one text-field look: frosted glass fill, hairline border, brighter when focused.
/// Fill and borders come from the theme's inputDecorationTheme (see buildBubobTheme),
/// so they follow the active colour theme and glass strength.
InputDecoration bubobInput({
  String? hintText,
  String? labelText,
  String? errorText,
  Widget? prefixIcon,
  Widget? suffixIcon,
}) {
  return InputDecoration(
    hintText: hintText,
    labelText: labelText,
    errorText: errorText,
    prefixIcon: prefixIcon,
    suffixIcon: suffixIcon,
    filled: true,
    isDense: true,
    contentPadding: const EdgeInsets.symmetric(horizontal: 14, vertical: 13),
    hintStyle: const TextStyle(color: NexoColors.textMuted, fontSize: 13.5, fontWeight: FontWeight.w500),
    labelStyle: const TextStyle(color: NexoColors.textSecondary, fontSize: 13),
  );
}
