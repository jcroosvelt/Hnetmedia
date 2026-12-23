import 'package:material_ui/material_ui.dart';
import 'package:flutter/scheduler.dart';

import 'api.dart';
import 'controller.dart';
import 'player.dart';
import 'theme.dart';

String hm(DateTime? d) {
  if (d == null) return '—';
  final l = d.toLocal();
  return '${l.hour.toString().padLeft(2, '0')}:${l.minute.toString().padLeft(2, '0')}';
}

/// Élément utilisable au doigt ET à la télécommande : un cadre cyan montre où l'on est.
class TvFocus extends StatefulWidget {
  const TvFocus({super.key, required this.child, required this.onTap, this.radius = 12, this.autofocus = false, this.color, this.padding = EdgeInsets.zero});
  final Widget child;
  final VoidCallback onTap;
  final double radius;
  final bool autofocus;
  final Color? color;
  final EdgeInsets padding;
  @override
  State<TvFocus> createState() => _TvFocusState();
}

class _TvFocusState extends State<TvFocus> {
  bool focused = false;
  @override
  Widget build(BuildContext context) => Material(
        color: widget.color ?? Colors.transparent,
        borderRadius: BorderRadius.circular(widget.radius),
        child: InkWell(
          autofocus: widget.autofocus,
          focusColor: Colors.transparent, // le cadre cyan suffit à montrer où l'on est
          borderRadius: BorderRadius.circular(widget.radius),
          onTap: widget.onTap,
          onFocusChange: (v) => setState(() => focused = v),
          child: AnimatedContainer(
            duration: const Duration(milliseconds: 120),
            padding: widget.padding,
            foregroundDecoration: BoxDecoration(
              borderRadius: BorderRadius.circular(widget.radius),
              border: Border.all(color: focused ? C.cyan : Colors.transparent, width: 3),
            ),
            child: widget.child,
          ),
        ),
      );
}

class Pill extends StatelessWidget {
  const Pill(this.label, {super.key, this.color = C.navyLight});
  final String label;
  final Color color;
  @override
  Widget build(BuildContext context) => Container(
        padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 5),
        decoration: BoxDecoration(color: color, borderRadius: BorderRadius.circular(20)),
        child: Text(label, style: textStyle(11, color: C.white, weight: 700).copyWith(letterSpacing: .8)),
      );
}

Widget originPill(Program p) {
  if (p.isLive) return const Pill('● EN DIRECT', color: C.orange);
  if (p.origin == 'remplissage') return const Pill('REDIFFUSION');
  return const Pill('À L’ANTENNE');
}

class ProgramProgress extends StatelessWidget {
  const ProgramProgress({super.key, required this.program, required this.now});
  final Program program;
  final DateTime now;
  @override
  Widget build(BuildContext context) {
    final end = program.end;
    if (end == null) return const SizedBox(height: 5);
    final total = end.difference(program.start).inSeconds;
    final value = total <= 0 ? 0.0 : (now.difference(program.start).inSeconds / total).clamp(0.0, 1.0);
    return ClipRRect(
      borderRadius: BorderRadius.circular(3),
      child: LinearProgressIndicator(value: value, minHeight: 5, color: C.orange, backgroundColor: C.greyLight),
    );
  }
}

/// Bandeau défilant, comme à la télévision.
class Ticker extends StatefulWidget {
  const Ticker(this.messages, {super.key, this.height = 30});
  final List<String> messages;
  final double height;
  @override
  State<Ticker> createState() => _TickerState();
}

class _TickerState extends State<Ticker> with SingleTickerProviderStateMixin {
  late final _ticker = createTicker(_move);
  final _scroll = ScrollController();
  Duration _last = Duration.zero;

  @override
  void initState() {
    super.initState();
    SchedulerBinding.instance.addPostFrameCallback((_) {
      if (mounted && !MediaQuery.of(context).disableAnimations) _ticker.start();
    });
  }

  void _move(Duration elapsed) {
    final dt = (elapsed - _last).inMicroseconds / 1e6;
    _last = elapsed;
    if (_scroll.hasClients) _scroll.jumpTo(_scroll.offset + 60 * dt);
  }

  @override
  void dispose() {
    _ticker.dispose();
    _scroll.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    if (widget.messages.isEmpty) return const SizedBox.shrink();
    return Container(
      height: widget.height,
      color: C.white,
      child: Row(children: [
        Container(
          color: C.orange,
          height: widget.height,
          alignment: Alignment.center,
          padding: const EdgeInsets.symmetric(horizontal: 12),
          child: Text('INFO', style: textStyle(12, color: C.white, weight: 800)),
        ),
        Expanded(
          child: ListView.builder(
            controller: _scroll,
            scrollDirection: Axis.horizontal,
            physics: const NeverScrollableScrollPhysics(),
            itemBuilder: (_, i) => Center(
              child: Padding(
                padding: const EdgeInsets.symmetric(horizontal: 18),
                child: Text(widget.messages[i % widget.messages.length], style: textStyle(13, weight: 600)),
              ),
            ),
          ),
        ),
      ]),
    );
  }
}

/// L'écran de la télévision : image, logo de la chaîne, flash info et bandeau.
class TvScreen extends StatelessWidget {
  const TvScreen({super.key, required this.tv, this.full = false});
  final TvController tv;
  final bool full;

  @override
  Widget build(BuildContext context) {
    final n = tv.now;
    final p = n?.current;
    final Widget image;
    if (tv.asleep) {
      image = const Mire(message: 'Minuterie terminée. Appuyez pour reprendre.');
    } else if (p?.source != null) {
      // La clé change avec le programme : deux diffusions de la même vidéo sont deux lectures.
      image = playerBuilder(PlaySpec(p!.source!, id: p.mediaStart.toIso8601String(), position: () => p.offsetAt(tv.serverNow)));
    } else {
      image = Mire(message: tv.error ?? (n == null ? 'Connexion à la chaîne…' : 'Les programmes reprennent bientôt.'), busy: n == null && tv.error == null);
    }
    return LayoutBuilder(builder: (context, box) {
      final big = box.maxWidth > 700;
      return Stack(fit: StackFit.expand, children: [
        image,
        if (p?.source != null && !tv.asleep)
          Positioned(
            top: big ? 20 : 8,
            right: big ? 24 : 10,
            child: Opacity(opacity: .85, child: Image.asset('assets/images/logo.png', width: big ? 130 : 72)),
          ),
        if (n?.alert != null)
          Positioned(
            left: 12,
            right: 12,
            bottom: (tv.showTicker && n!.ticker.isNotEmpty ? 30 : 0) + 12,
            child: Container(
              padding: const EdgeInsets.all(12),
              decoration: BoxDecoration(color: C.orange, borderRadius: BorderRadius.circular(8)),
              child: Row(children: [
                Text('FLASH', style: textStyle(big ? 18 : 12, color: C.white, weight: 800)),
                const SizedBox(width: 12),
                Expanded(child: Text(n!.alert!, maxLines: 3, overflow: TextOverflow.ellipsis, style: textStyle(big ? 20 : 13, color: C.white, weight: 700))),
              ]),
            ),
          ),
        if (tv.showTicker && (n?.ticker.isNotEmpty ?? false))
          Positioned(left: 0, right: 0, bottom: 0, child: Ticker(n!.ticker, height: big ? 40 : 26)),
      ]);
    });
  }
}

/// Le logo HNet Media (lettres blanches) reste inchangé : sur fond blanc, il est posé sur une pastille marine.
class Brand extends StatelessWidget {
  const Brand({super.key, this.height = 30, this.stacked = false});
  final double height;
  final bool stacked;
  @override
  Widget build(BuildContext context) {
    final children = [
      Image.asset('assets/images/logo.png', height: height, semanticLabel: 'HNet'),
      SizedBox(width: 6, height: stacked ? 2 : 0),
      Text('TV', style: titleStyle(height * .7, color: C.orange)),
    ];
    return Container(
      padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 7),
      decoration: BoxDecoration(color: C.navy, borderRadius: BorderRadius.circular(14)),
      child: stacked ? Column(mainAxisSize: MainAxisSize.min, children: children) : Row(mainAxisSize: MainAxisSize.min, children: children),
    );
  }
}
