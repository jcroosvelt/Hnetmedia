import 'package:material_ui/material_ui.dart';

import '../api.dart';
import '../controller.dart';
import '../player.dart';
import '../theme.dart';
import '../widgets.dart';
import 'vod.dart';

class LivePage extends StatelessWidget {
  const LivePage({super.key, required this.tv, required this.screen, required this.onFullScreen});
  final TvController tv;
  final Widget screen;
  final VoidCallback onFullScreen;

  @override
  Widget build(BuildContext context) => LayoutBuilder(builder: (context, box) {
        final wide = box.maxWidth > 900;
        final player = ClipRRect(
          borderRadius: BorderRadius.circular(wide ? 16 : 0),
          child: AspectRatio(
            aspectRatio: 16 / 9,
            child: Stack(fit: StackFit.expand, children: [
              screen,
              Material(
                color: Colors.transparent,
                child: InkWell(
                  key: const Key('open-full'),
                  focusColor: Colors.transparent,
                  onTap: tv.asleep ? tv.wake : onFullScreen,
                ),
              ),
            ]),
          ),
        );
        if (!wide) {
          return ListView(padding: EdgeInsets.zero, children: [
            player,
            Padding(padding: const EdgeInsets.all(16), child: _Infos(tv: tv, onFullScreen: onFullScreen)),
            Padding(padding: const EdgeInsets.fromLTRB(16, 0, 16, 24), child: _Next(tv: tv)),
          ]);
        }
        return Row(crossAxisAlignment: CrossAxisAlignment.start, children: [
          Expanded(
            flex: 16,
            child: ListView(padding: const EdgeInsets.all(20), children: [player, const SizedBox(height: 16), _Infos(tv: tv, onFullScreen: onFullScreen)]),
          ),
          Expanded(flex: 9, child: ListView(padding: const EdgeInsets.fromLTRB(0, 20, 20, 20), children: [_Next(tv: tv)])),
        ]);
      });
}

class _Infos extends StatelessWidget {
  const _Infos({required this.tv, required this.onFullScreen});
  final TvController tv;
  final VoidCallback onFullScreen;

  @override
  Widget build(BuildContext context) {
    final n = tv.now;
    final p = n?.current;
    return Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
      if (tv.channels.length > 1)
        SizedBox(
          height: 44,
          child: ListView(scrollDirection: Axis.horizontal, children: [
            for (final c in tv.channels)
              Padding(
                padding: const EdgeInsets.only(right: 8),
                child: TvFocus(
                  radius: 22,
                  color: c.slug == tv.channel?.slug ? C.orange : C.greyBg,
                  onTap: () => tv.select(c),
                  padding: const EdgeInsets.symmetric(horizontal: 16),
                  child: Center(child: Text('${c.number}  ${c.name}', style: textStyle(13, color: c.slug == tv.channel?.slug ? C.white : C.navy, weight: 700))),
                ),
              ),
          ]),
        ),
      const SizedBox(height: 14),
      if (p != null) ...[
        Row(children: [
          originPill(p),
          const Spacer(),
          const Icon(Icons.visibility_outlined, size: 16, color: C.navyLight),
          const SizedBox(width: 5),
          Text('${n!.viewers}', style: textStyle(13, color: C.navyLight, weight: 600)),
        ]),
        const SizedBox(height: 10),
        Text(p.title.isEmpty ? 'Programmes à venir' : p.title, style: titleStyle(24)),
        const SizedBox(height: 4),
        Text(p.end == null ? 'Depuis ${hm(p.start)}' : '${hm(p.start)} – ${hm(p.end)}', style: textStyle(13, color: C.greyDark)),
        const SizedBox(height: 10),
        ProgramProgress(program: p, now: tv.serverNow),
        if (p.source?.description != null)
          Padding(padding: const EdgeInsets.only(top: 10), child: Text(p.source!.description!, style: textStyle(14, color: C.greyDark))),
        const SizedBox(height: 14),
        Wrap(spacing: 10, runSpacing: 10, children: [
          ActionButton(icon: Icons.fullscreen, label: 'Plein écran', primary: true, autofocus: true, onTap: onFullScreen),
          if (p.source != null && !p.isLive)
            ActionButton(
              icon: Icons.replay,
              label: 'Depuis le début',
              onTap: () => openVod(context, p.source!),
            ),
        ]),
      ],
    ]);
  }
}

class ActionButton extends StatelessWidget {
  const ActionButton({super.key, required this.icon, required this.label, required this.onTap, this.primary = false, this.autofocus = false});
  final IconData icon;
  final String label;
  final VoidCallback onTap;
  final bool primary, autofocus;
  @override
  Widget build(BuildContext context) => TvFocus(
        radius: 24,
        autofocus: autofocus,
        color: primary ? C.orange : C.greyBg,
        onTap: onTap,
        padding: const EdgeInsets.symmetric(horizontal: 18, vertical: 12),
        child: Row(mainAxisSize: MainAxisSize.min, children: [
          Icon(icon, size: 20, color: primary ? C.white : C.navy),
          const SizedBox(width: 8),
          Text(label, style: textStyle(14, color: primary ? C.white : C.navy, weight: 700)),
        ]),
      );
}

class _Next extends StatelessWidget {
  const _Next({required this.tv});
  final TvController tv;

  @override
  Widget build(BuildContext context) {
    final next = tv.now?.next ?? const <Program>[];
    return Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
      Text('À suivre', style: titleStyle(20)),
      const SizedBox(height: 10),
      if (next.isEmpty) Text('Rien d’annoncé pour le moment.', style: textStyle(14, color: C.greyDark)),
      for (final p in next) Padding(padding: const EdgeInsets.only(bottom: 10), child: ProgramTile(tv: tv, program: p)),
    ]);
  }
}

/// Une ligne de programme ; toucher un programme à venir pose ou retire un rappel.
class ProgramTile extends StatelessWidget {
  const ProgramTile({super.key, required this.tv, required this.program});
  final TvController tv;
  final Program program;

  @override
  Widget build(BuildContext context) {
    final p = program;
    final upcoming = p.start.isAfter(tv.serverNow);
    final current = !upcoming && (p.end == null || p.end!.isAfter(tv.serverNow));
    final reminded = tv.isReminded(p);
    return TvFocus(
      color: current ? C.greyLight : C.greyBg,
      onTap: () {
        if (upcoming) {
          tv.toggleReminder(p);
        } else if (p.source != null && !p.isLive && !current) {
          openVod(context, p.source!);
        }
      },
      padding: const EdgeInsets.all(10),
      child: Row(children: [
        ClipRRect(borderRadius: BorderRadius.circular(8), child: Vignette(p.source?.image, width: 92, height: 52)),
        const SizedBox(width: 12),
        Expanded(
          child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
            Text('${hm(p.start)}${current ? '  ·  En ce moment' : ''}${p.isLive ? '  ·  Direct' : ''}',
                style: textStyle(12, color: current ? C.orange : C.greyDark, weight: 600)),
            const SizedBox(height: 4),
            Text(p.title, maxLines: 2, overflow: TextOverflow.ellipsis, style: textStyle(14, weight: 700)),
          ]),
        ),
        if (upcoming)
          Icon(reminded ? Icons.notifications_active : Icons.notifications_none, color: reminded ? C.orange : C.greyDark, semanticLabel: reminded ? 'Retirer le rappel' : 'Me le rappeler'),
      ]),
    );
  }
}

class Vignette extends StatelessWidget {
  const Vignette(this.url, {super.key, this.width, this.height});
  final String? url;
  final double? width, height;
  @override
  Widget build(BuildContext context) {
    final fallback = Container(
      width: width,
      height: height,
      color: C.navy,
      alignment: Alignment.center,
      child: Padding(padding: const EdgeInsets.all(8), child: Image.asset('assets/images/logo.png')),
    );
    if (url == null) return fallback;
    return Image.network(url!, width: width, height: height, fit: BoxFit.cover, errorBuilder: (_, _, _) => fallback);
  }
}

/// Utilisé aussi par l'écran « Replay ».
void openVod(BuildContext context, Source source) =>
    Navigator.of(context).push(MaterialPageRoute<void>(builder: (_) => VodPage(source: source, builder: playerBuilder)));
