import 'dart:async';

import 'package:material_ui/material_ui.dart';
import 'package:flutter/services.dart';
import 'package:wakelock_plus/wakelock_plus.dart';

import '../controller.dart';
import '../theme.dart';
import '../widgets.dart';
import 'guide.dart';
import 'library.dart';
import 'live.dart';
import 'settings.dart';

const _tabs = [
  (Icons.live_tv, 'Direct'),
  (Icons.calendar_month, 'Guide'),
  (Icons.video_library_outlined, 'Replay'),
  (Icons.newspaper, 'Actus'),
  (Icons.settings_outlined, 'Réglages'),
];

class Shell extends StatefulWidget {
  const Shell({super.key, required this.tv, this.isTv = false});
  final TvController tv;
  final bool isTv;
  @override
  State<Shell> createState() => _ShellState();
}

class _ShellState extends State<Shell> {
  int tab = 0;
  late bool full = widget.isTv && widget.tv.autoFullScreen;
  // Même écran (donc même lecture) en petit et en plein écran.
  final _screenKey = GlobalKey();

  @override
  void initState() {
    super.initState();
    WakelockPlus.enable().catchError((_) {});
    _immersive();
  }

  void _immersive() => SystemChrome.setEnabledSystemUIMode(full ? SystemUiMode.immersiveSticky : SystemUiMode.edgeToEdge);

  void setFull(bool value) {
    setState(() => full = value);
    _immersive();
    SystemChrome.setPreferredOrientations(value ? [DeviceOrientation.landscapeLeft, DeviceOrientation.landscapeRight] : []);
  }

  @override
  Widget build(BuildContext context) => ListenableBuilder(
        listenable: widget.tv,
        builder: (context, _) {
          final tv = widget.tv;
          final screen = TvScreen(key: _screenKey, tv: tv, full: full);
          return PopScope(
            canPop: !full,
            onPopInvokedWithResult: (didPop, _) {
              if (!didPop) setFull(false);
            },
            child: Stack(children: [
              full ? FullScreen(tv: tv, screen: screen, onExit: () => setFull(false)) : _main(context, tv, screen),
              if (tv.dueReminder != null) _reminder(tv),
            ]),
          );
        },
      );

  Widget _reminder(TvController tv) => Positioned(
        left: 16,
        right: 16,
        top: 40,
        child: Center(
          child: ConstrainedBox(
            constraints: const BoxConstraints(maxWidth: 520),
            child: Material(
              color: C.navyLight,
              borderRadius: BorderRadius.circular(14),
              elevation: 8,
              child: Padding(
                padding: const EdgeInsets.all(14),
                child: Row(children: [
                  const Icon(Icons.notifications_active, color: C.orange),
                  const SizedBox(width: 12),
                  Expanded(child: Text('Votre programme commence : ${tv.dueReminder!.title}', style: textStyle(14, weight: 700))),
                  TextButton(
                    autofocus: true,
                    onPressed: () {
                      tv.dismissReminder();
                      setState(() => tab = 0);
                    },
                    child: const Text('Regarder'),
                  ),
                  IconButton(onPressed: tv.dismissReminder, tooltip: 'Fermer', icon: const Icon(Icons.close)),
                ]),
              ),
            ),
          ),
        ),
      );

  Widget _main(BuildContext context, TvController tv, Widget screen) {
    final size = MediaQuery.sizeOf(context);
    final wide = size.width > 700 && size.width > size.height;
    final page = switch (tab) {
      0 => LivePage(tv: tv, screen: screen, onFullScreen: () => setFull(true)),
      1 => GuidePage(tv: tv),
      2 => ReplayPage(tv: tv),
      3 => NewsPage(tv: tv),
      _ => SettingsPage(tv: tv),
    };
    return Scaffold(
      appBar: wide
          ? null
          : AppBar(
              backgroundColor: C.navy,
              toolbarHeight: 60,
              title: Row(children: [
                Image.asset('assets/images/logo.png', height: 38, semanticLabel: 'HNet'),
                const SizedBox(width: 6),
                Text('TV', style: titleStyle(26, color: C.orange)),
              ]),
              bottom: const PreferredSize(preferredSize: Size.fromHeight(2), child: ColoredBox(color: C.orange, child: SizedBox(height: 2, width: double.infinity))),
            ),
      body: SafeArea(
        child: wide ? Row(crossAxisAlignment: CrossAxisAlignment.stretch, children: [_rail(), Expanded(child: page)]) : page,
      ),
      bottomNavigationBar: wide
          ? null
          : NavigationBar(
              backgroundColor: C.navyMid,
              indicatorColor: C.orange,
              selectedIndex: tab,
              onDestinationSelected: (i) => setState(() => tab = i),
              destinations: [for (final t in _tabs) NavigationDestination(icon: Icon(t.$1), label: t.$2)],
            ),
    );
  }

  Widget _rail() => Container(
        width: 108,
        color: C.navyMid,
        child: SingleChildScrollView(
          child: Column(children: [
            const SizedBox(height: 14),
            Image.asset('assets/images/logo.png', width: 80, semanticLabel: 'HNet TV'),
            Text('TV', style: titleStyle(22, color: C.orange)),
            const SizedBox(height: 14),
            for (var i = 0; i < _tabs.length; i++)
              Padding(
                padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 4),
                child: TvFocus(
                  color: i == tab ? C.orange : Colors.transparent,
                  onTap: () => setState(() => tab = i),
                  child: SizedBox(
                    width: 88,
                    height: 62,
                    child: Column(mainAxisAlignment: MainAxisAlignment.center, children: [Icon(_tabs[i].$1), const SizedBox(height: 4), Text(_tabs[i].$2, style: textStyle(11, weight: 600))]),
                  ),
                ),
              ),
          ]),
        ),
      );
}

/// Plein écran : zapping à la télécommande (ou en balayant l'écran) et fiche d'information temporaire.
class FullScreen extends StatefulWidget {
  const FullScreen({super.key, required this.tv, required this.screen, required this.onExit});
  final TvController tv;
  final Widget screen;
  final VoidCallback onExit;
  @override
  State<FullScreen> createState() => _FullScreenState();
}

class _FullScreenState extends State<FullScreen> {
  final _focus = FocusNode();
  bool info = true;
  Timer? _hide, _digits;
  String typed = '';

  @override
  void initState() {
    super.initState();
    _show();
  }

  void _show() {
    _hide?.cancel();
    setState(() => info = true);
    _hide = Timer(const Duration(seconds: 6), () => setState(() => info = false));
  }

  void _zap(int step) {
    widget.tv.zap(step);
    _show();
  }

  void _digit(String d) {
    _digits?.cancel();
    setState(() => typed = (typed + d).substring((typed + d).length > 3 ? 1 : 0));
    _digits = Timer(const Duration(milliseconds: 1500), () {
      widget.tv.selectNumber(int.parse(typed));
      setState(() => typed = '');
      _show();
    });
  }

  KeyEventResult _key(FocusNode node, KeyEvent e) {
    if (e is! KeyDownEvent) return KeyEventResult.ignored;
    final k = e.logicalKey;
    if (k == LogicalKeyboardKey.arrowUp || k == LogicalKeyboardKey.channelUp) {
      _zap(1);
    } else if (k == LogicalKeyboardKey.arrowDown || k == LogicalKeyboardKey.channelDown) {
      _zap(-1);
    } else if (k == LogicalKeyboardKey.select || k == LogicalKeyboardKey.enter || k == LogicalKeyboardKey.info) {
      if (widget.tv.asleep) widget.tv.wake();
      _show();
    } else if (k == LogicalKeyboardKey.escape) {
      widget.onExit();
    } else if (RegExp(r'^\d$').hasMatch(e.character ?? '')) {
      _digit(e.character!);
    } else {
      return KeyEventResult.ignored;
    }
    return KeyEventResult.handled;
  }

  @override
  void dispose() {
    _hide?.cancel();
    _digits?.cancel();
    _focus.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final tv = widget.tv;
    final p = tv.now?.current;
    final next = tv.now?.next.firstOrNull;
    return Scaffold(
      backgroundColor: Colors.black,
      body: Focus(
        focusNode: _focus,
        autofocus: true,
        onKeyEvent: _key,
        child: GestureDetector(
          behavior: HitTestBehavior.opaque,
          onTap: () {
            _focus.requestFocus();
            if (tv.asleep) tv.wake();
            _show();
          },
          onVerticalDragEnd: (d) {
            final v = d.primaryVelocity ?? 0;
            if (v.abs() > 200) _zap(v < 0 ? 1 : -1);
          },
          child: Stack(fit: StackFit.expand, children: [
            widget.screen,
            if (typed.isNotEmpty) Positioned(top: 30, left: 30, child: Text(typed, style: titleStyle(56, color: C.cyan))),
            if (info)
              Positioned(
                left: 24,
                right: 24,
                bottom: 56,
                child: Container(
                  padding: const EdgeInsets.all(16),
                  decoration: BoxDecoration(color: C.navy.withValues(alpha: .93), borderRadius: BorderRadius.circular(14), border: const Border(left: BorderSide(color: C.orange, width: 5))),
                  child: Row(children: [
                    Text('${tv.channel?.number ?? ''}', style: titleStyle(36, color: C.orange)),
                    const SizedBox(width: 18),
                    Expanded(
                      child: Column(crossAxisAlignment: CrossAxisAlignment.start, mainAxisSize: MainAxisSize.min, children: [
                        Text(tv.channel?.name ?? '', style: textStyle(12, color: C.cyan, weight: 700)),
                        const SizedBox(height: 3),
                        Text(p?.title ?? '…', maxLines: 1, overflow: TextOverflow.ellipsis, style: titleStyle(20)),
                        const SizedBox(height: 8),
                        if (p != null) ProgramProgress(program: p, now: tv.serverNow),
                        if (next != null) ...[
                          const SizedBox(height: 7),
                          Text('À ${hm(next.start)} : ${next.title}', maxLines: 1, overflow: TextOverflow.ellipsis, style: textStyle(12, color: C.grey)),
                        ],
                      ]),
                    ),
                    const SizedBox(width: 10),
                    ExcludeFocus(child: IconButton(onPressed: widget.onExit, tooltip: 'Quitter le plein écran', icon: const Icon(Icons.fullscreen_exit, size: 28))),
                  ]),
                ),
              ),
          ]),
        ),
      ),
    );
  }
}
