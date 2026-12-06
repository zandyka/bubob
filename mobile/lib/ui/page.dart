import 'package:flutter/material.dart';

import '../app/theme.dart';
import 'buttons.dart';

/// Large-title page header: optional back button / leading, a Fraunces title and actions.
class PageHeader extends StatelessWidget {
  final String title;
  final String? subtitle;
  final Widget? leading;
  final List<Widget> actions;
  final bool showBack;
  final EdgeInsetsGeometry padding;

  const PageHeader({
    super.key,
    required this.title,
    this.subtitle,
    this.leading,
    this.actions = const [],
    this.showBack = false,
    this.padding = const EdgeInsets.fromLTRB(BubobSpace.gutter, BubobSpace.m, BubobSpace.m, BubobSpace.s),
  });

  @override
  Widget build(BuildContext context) {
    return Padding(
      padding: padding,
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        mainAxisSize: MainAxisSize.min,
        children: [
          Row(
            children: [
              if (showBack) ...[
                BubobIconButton(
                  icon: Icons.arrow_back_rounded,
                  label: 'Back',
                  onPressed: () => Navigator.of(context).maybePop(),
                ),
                const SizedBox(width: BubobSpace.m),
              ],
              if (leading != null) ...[leading!, const SizedBox(width: BubobSpace.m)],
              Expanded(
                child: Semantics(
                  header: true,
                  child: Text(
                    title,
                    maxLines: 1,
                    overflow: TextOverflow.ellipsis,
                    style: NexoText.display(showBack ? 28 : 32),
                  ),
                ),
              ),
              for (final a in actions) ...[const SizedBox(width: BubobSpace.s), a],
            ],
          ),
          if (subtitle != null) ...[
            const SizedBox(height: BubobSpace.xs),
            Text(subtitle!, style: NexoText.secondary),
          ],
        ],
      ),
    );
  }
}

/// Scrolling page body with a large title on top. Used by the tabs and pushed pages.
class BubobPage extends StatelessWidget {
  final String title;
  final String? subtitle;
  final Widget? leading;
  final List<Widget> actions;
  final List<Widget> children;
  final Future<void> Function()? onRefresh;
  final bool showBack;

  /// Extra space at the bottom (the floating dock sits above tab content).
  final double bottomPadding;
  final ScrollController? controller;

  const BubobPage({
    super.key,
    required this.title,
    required this.children,
    this.subtitle,
    this.leading,
    this.actions = const [],
    this.onRefresh,
    this.showBack = false,
    this.bottomPadding = BubobSpace.xxl,
    this.controller,
  });

  @override
  Widget build(BuildContext context) {
    final list = ListView(
      controller: controller,
      physics: const AlwaysScrollableScrollPhysics(parent: BouncingScrollPhysics()),
      padding: EdgeInsets.only(bottom: bottomPadding),
      children: [
        PageHeader(title: title, subtitle: subtitle, leading: leading, actions: actions, showBack: showBack),
        Padding(
          padding: const EdgeInsets.symmetric(horizontal: BubobSpace.gutter - 2),
          child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: children),
        ),
      ],
    );
    if (onRefresh == null) return list;
    return RefreshIndicator(
      color: NexoColors.accent,
      backgroundColor: NexoColors.surface,
      onRefresh: onRefresh!,
      child: list,
    );
  }
}

/// A full-screen pushed page (from More, Settings...) with its own Scaffold.
class BubobScaffold extends StatelessWidget {
  final String title;
  final String? subtitle;
  final List<Widget> actions;
  final List<Widget> children;
  final Future<void> Function()? onRefresh;

  /// Replaces the scrolling list (for pages that manage their own layout).
  final Widget? body;

  const BubobScaffold({
    super.key,
    required this.title,
    this.children = const [],
    this.subtitle,
    this.actions = const [],
    this.onRefresh,
    this.body,
  });

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      body: SafeArea(
        bottom: false,
        child: body == null
            ? BubobPage(
                title: title,
                subtitle: subtitle,
                actions: actions,
                showBack: true,
                onRefresh: onRefresh,
                bottomPadding: BubobSpace.xxl + MediaQuery.of(context).padding.bottom,
                children: children,
              )
            : Column(
                crossAxisAlignment: CrossAxisAlignment.stretch,
                children: [
                  PageHeader(title: title, subtitle: subtitle, actions: actions, showBack: true),
                  Expanded(child: body!),
                ],
              ),
      ),
    );
  }
}

/// Pushes a page with the platform's default transition.
Future<T?> pushPage<T>(BuildContext context, Widget page) {
  return Navigator.of(context).push<T>(MaterialPageRoute<T>(builder: (_) => page));
}
