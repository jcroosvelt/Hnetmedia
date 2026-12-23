import 'package:material_ui/material_ui.dart';

import '../controller.dart';
import '../theme.dart';
import '../widgets.dart';

class SettingsPage extends StatelessWidget {
  const SettingsPage({super.key, required this.tv});
  final TvController tv;

  @override
  Widget build(BuildContext context) {
    final left = tv.sleepAt?.difference(DateTime.now());
    return ListView(padding: const EdgeInsets.all(16), children: [
      Text('Réglages', style: titleStyle(22)),
      const SizedBox(height: 16),
      Text('Minuterie d’arrêt', style: textStyle(15, weight: 700)),
      const SizedBox(height: 4),
      Text(left == null ? 'La télévision reste allumée.' : 'Arrêt dans ${left.inMinutes + 1} min.', style: textStyle(13, color: C.greyDark)),
      const SizedBox(height: 10),
      Wrap(spacing: 8, runSpacing: 8, children: [
        for (final m in const [0, 15, 30, 60, 90])
          TvFocus(
            radius: 22,
            color: (m == 0 && tv.sleepAt == null) ? C.orange : C.greyBg,
            onTap: () => tv.sleepIn(m),
            padding: const EdgeInsets.symmetric(horizontal: 18, vertical: 12),
            child: Text(m == 0 ? 'Aucune' : '$m min', style: textStyle(13, color: (m == 0 && tv.sleepAt == null) ? C.white : C.navy, weight: 700)),
          ),
      ]),
      const SizedBox(height: 20),
      SwitchListTile(
        value: tv.showTicker,
        onChanged: (v) => tv.showTicker = v,
        title: Text('Bandeau d’information', style: textStyle(15, weight: 700)),
        subtitle: Text('Le texte qui défile en bas de l’écran.', style: textStyle(12, color: C.greyDark)),
      ),
      SwitchListTile(
        value: tv.autoFullScreen,
        onChanged: (v) => tv.autoFullScreen = v,
        title: Text('Sur un téléviseur, démarrer en plein écran', style: textStyle(15, weight: 700)),
        subtitle: Text('Comme en allumant la télé.', style: textStyle(12, color: C.greyDark)),
      ),
      const SizedBox(height: 20),
      Text('Télécommande en plein écran', style: textStyle(15, weight: 700)),
      const SizedBox(height: 6),
      Text('▲ ▼ changer de chaîne · OK afficher les informations · chiffres : numéro de chaîne · Retour : quitter le plein écran.',
          style: textStyle(13, color: C.greyDark)),
      const SizedBox(height: 30),
      const Center(child: Brand(height: 52)),
      const SizedBox(height: 8),
      Center(child: Text('HNet TV — L’actualité sans frontières', style: textStyle(12, color: C.greyDark))),
    ]);
  }
}
