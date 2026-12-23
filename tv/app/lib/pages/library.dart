import 'package:material_ui/material_ui.dart';
import 'package:url_launcher/url_launcher.dart';

import '../api.dart';
import '../controller.dart';
import '../theme.dart';
import '../widgets.dart';
import 'live.dart';

/// Grille d'images commune aux écrans « Replay » et « Actualités ».
class _Cards<T> extends StatefulWidget {
  const _Cards({super.key, required this.title, required this.empty, required this.load, required this.card});
  final String title, empty;
  final Future<List<T>> Function() load;
  final Widget Function(BuildContext, T) card;
  @override
  State<_Cards<T>> createState() => _CardsState<T>();
}

class _CardsState<T> extends State<_Cards<T>> {
  late Future<List<T>> future = widget.load();

  @override
  Widget build(BuildContext context) => Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
        Padding(padding: const EdgeInsets.fromLTRB(16, 16, 16, 4), child: Text(widget.title, style: titleStyle(22))),
        Expanded(
          child: FutureBuilder<List<T>>(
            future: future,
            builder: (context, snap) {
              if (snap.hasError) return ErrorRetry(onRetry: () => setState(() => future = widget.load()));
              if (!snap.hasData) return const Center(child: CircularProgressIndicator(color: C.orange));
              if (snap.data!.isEmpty) return Center(child: Text(widget.empty, textAlign: TextAlign.center, style: textStyle(14, color: C.greyDark)));
              return GridView.builder(
                padding: const EdgeInsets.all(16),
                gridDelegate: const SliverGridDelegateWithMaxCrossAxisExtent(maxCrossAxisExtent: 380, mainAxisExtent: 290, crossAxisSpacing: 14, mainAxisSpacing: 14),
                itemCount: snap.data!.length,
                itemBuilder: (context, i) => widget.card(context, snap.data![i]),
              );
            },
          ),
        ),
      ]);
}

Widget _card({required VoidCallback onTap, String? image, String? kicker, required String title, String? detail}) => TvFocus(
      color: C.greyBg,
      onTap: onTap,
      child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
        ClipRRect(
          borderRadius: const BorderRadius.vertical(top: Radius.circular(12)),
          child: SizedBox(height: 170, width: double.infinity, child: Vignette(image, width: double.infinity, height: 170)),
        ),
        Padding(
          padding: const EdgeInsets.all(12),
          child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
            if (kicker != null) Text(kicker.toUpperCase(), style: textStyle(11, color: C.orange, weight: 700)),
            const SizedBox(height: 4),
            Text(title, maxLines: 2, overflow: TextOverflow.ellipsis, style: titleStyle(16)),
            if (detail != null) ...[
              const SizedBox(height: 5),
              Text(detail, maxLines: 2, overflow: TextOverflow.ellipsis, style: textStyle(12, color: C.greyDark)),
            ],
          ]),
        ),
      ]),
    );

class ReplayPage extends StatelessWidget {
  const ReplayPage({super.key, required this.tv});
  final TvController tv;
  @override
  Widget build(BuildContext context) => _Cards<Source>(
        key: const ValueKey('replay'),
        title: 'Replay',
        empty: 'Aucune émission à revoir pour le moment.',
        load: tv.api.replay,
        card: (context, s) => _card(
          onTap: () => openVod(context, s),
          image: s.image,
          kicker: s.category,
          title: s.title,
          detail: s.durationSec == null ? null : '${(s.durationSec! / 60).ceil()} min',
        ),
      );
}

class NewsPage extends StatelessWidget {
  const NewsPage({super.key, required this.tv});
  final TvController tv;
  @override
  Widget build(BuildContext context) => _Cards<Article>(
        key: const ValueKey('news'),
        title: 'Actualités HNet Media',
        empty: 'Les articles de HNet Media apparaîtront ici.',
        load: tv.api.news,
        card: (context, a) => _card(
          onTap: () => launchUrl(Uri.parse(a.url), mode: LaunchMode.externalApplication),
          image: a.image,
          kicker: a.category,
          title: a.title,
          detail: a.excerpt,
        ),
      );
}

class ErrorRetry extends StatelessWidget {
  const ErrorRetry({super.key, required this.onRetry});
  final VoidCallback onRetry;
  @override
  Widget build(BuildContext context) => Center(
        child: Column(mainAxisSize: MainAxisSize.min, children: [
          Text('Connexion impossible.', style: textStyle(14, color: C.greyDark)),
          const SizedBox(height: 10),
          ActionButton(icon: Icons.refresh, label: 'Réessayer', onTap: onRetry),
        ]),
      );
}
