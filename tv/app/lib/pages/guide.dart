import 'package:material_ui/material_ui.dart';

import '../api.dart';
import '../controller.dart';
import '../theme.dart';
import '../widgets.dart';
import 'live.dart';

/// Grille des programmes sur 7 jours (heures affichées dans le fuseau du téléspectateur).
class GuidePage extends StatefulWidget {
  const GuidePage({super.key, required this.tv});
  final TvController tv;
  @override
  State<GuidePage> createState() => _GuidePageState();
}

const _days = ['Lun', 'Mar', 'Mer', 'Jeu', 'Ven', 'Sam', 'Dim'];

/// Date du jour à Haïti (la grille du serveur est découpée en journées haïtiennes).
DateTime haitiDate(DateTime utc) {
  // Heure d'été : du 2e dimanche de mars au 1er dimanche de novembre.
  DateTime sunday(int month, int nth) {
    final first = DateTime.utc(utc.year, month, 1);
    return DateTime.utc(utc.year, month, 1 + (7 - first.weekday) % 7 + 7 * (nth - 1), month == 3 ? 7 : 6);
  }

  final summer = utc.isAfter(sunday(3, 2)) && utc.isBefore(sunday(11, 1));
  final local = utc.subtract(Duration(hours: summer ? 4 : 5));
  return DateTime.utc(local.year, local.month, local.day, 12);
}

class _GuidePageState extends State<GuidePage> {
  int day = 0;
  String? _key;
  Future<List<Program>>? _programs;

  Future<List<Program>> _load() {
    final tv = widget.tv;
    final slug = tv.channel?.slug;
    if (slug == null) return Future.value(const []);
    final date = haitiDate(tv.serverNow).add(Duration(days: day)).toIso8601String().substring(0, 10);
    if ('$slug|$date' != _key) {
      _key = '$slug|$date';
      _programs = tv.api.guide(slug, date);
    }
    return _programs!;
  }

  @override
  Widget build(BuildContext context) {
    final tv = widget.tv;
    final today = haitiDate(tv.serverNow);
    return Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
      Padding(padding: const EdgeInsets.fromLTRB(16, 16, 16, 8), child: Text('Guide des programmes', style: titleStyle(22))),
      SizedBox(
        height: 60,
        child: ListView(scrollDirection: Axis.horizontal, padding: const EdgeInsets.symmetric(horizontal: 16), children: [
          for (var i = 0; i < 7; i++)
            Padding(
              padding: const EdgeInsets.only(right: 8),
              child: TvFocus(
                color: i == day ? C.orange : C.navyMid,
                onTap: () => setState(() => day = i),
                padding: const EdgeInsets.symmetric(horizontal: 16),
                child: Column(mainAxisAlignment: MainAxisAlignment.center, children: [
                  Text(i == 0 ? 'Auj.' : _days[today.add(Duration(days: i)).weekday - 1], style: textStyle(12)),
                  Text('${today.add(Duration(days: i)).day}', style: textStyle(17, weight: 800)),
                ]),
              ),
            ),
        ]),
      ),
      if (tv.channels.length > 1)
        SizedBox(
          height: 48,
          child: ListView(scrollDirection: Axis.horizontal, padding: const EdgeInsets.fromLTRB(16, 8, 16, 0), children: [
            for (final c in tv.channels)
              Padding(
                padding: const EdgeInsets.only(right: 8),
                child: ChoiceChip(label: Text('${c.number} ${c.name}'), selected: c.slug == tv.channel?.slug, onSelected: (_) => tv.select(c)),
              ),
          ]),
        ),
      Expanded(
        child: FutureBuilder<List<Program>>(
          future: _load(),
          builder: (context, snap) {
            if (snap.hasError) return ErrorRetry(onRetry: () => setState(() => _key = null));
            if (snap.connectionState != ConnectionState.done) return const Center(child: CircularProgressIndicator(color: C.orange));
            // Aujourd'hui : on commence au programme en cours.
            final list = snap.data!.where((p) => day > 0 || p.end == null || p.end!.isAfter(tv.serverNow)).toList();
            if (list.isEmpty) return Center(child: Text('Aucun programme annoncé ce jour-là.', style: textStyle(14, color: C.grey)));
            return ListView.separated(
              padding: const EdgeInsets.all(16),
              itemCount: list.length,
              separatorBuilder: (_, _) => const SizedBox(height: 10),
              itemBuilder: (_, i) => ProgramTile(tv: tv, program: list[i]),
            );
          },
        ),
      ),
    ]);
  }
}

class ErrorRetry extends StatelessWidget {
  const ErrorRetry({super.key, required this.onRetry});
  final VoidCallback onRetry;
  @override
  Widget build(BuildContext context) => Center(
        child: Column(mainAxisSize: MainAxisSize.min, children: [
          Text('Connexion impossible.', style: textStyle(14, color: C.grey)),
          const SizedBox(height: 10),
          ActionButton(icon: Icons.refresh, label: 'Réessayer', onTap: onRetry),
        ]),
      );
}
