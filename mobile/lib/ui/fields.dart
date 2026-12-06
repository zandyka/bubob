import 'package:flutter/material.dart';

import '../app/theme.dart';

OutlineInputBorder _border(Color color) => OutlineInputBorder(
      borderRadius: BorderRadius.circular(BubobRadii.s + 2),
      borderSide: BorderSide(color: color),
    );

/// The one text-field look: filled graphite, hairline border, accent when focused.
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
    fillColor: NexoColors.surface,
    isDense: true,
    contentPadding: const EdgeInsets.symmetric(horizontal: 14, vertical: 13),
    hintStyle: const TextStyle(color: NexoColors.textMuted, fontSize: 13.5, fontWeight: FontWeight.w500),
    labelStyle: const TextStyle(color: NexoColors.textSecondary, fontSize: 13),
    border: _border(NexoColors.border),
    enabledBorder: _border(NexoColors.border),
    focusedBorder: _border(NexoColors.accentBorder),
    errorBorder: _border(NexoColors.dangerBorder),
    focusedErrorBorder: _border(NexoColors.danger),
    disabledBorder: _border(NexoColors.borderSubtle),
  );
}
