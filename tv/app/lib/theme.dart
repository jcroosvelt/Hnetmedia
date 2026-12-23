import 'package:material_ui/material_ui.dart';

/// Couleurs de HNet Media (mêmes valeurs que assets/style.css du site) : aucune autre.
class C {
  static const orange = Color(0xFFFF6B00);
  static const orangeLight = Color(0xFFFF8F3C);
  static const navy = Color(0xFF0A1F44);
  static const navyMid = Color(0xFF132B5E);
  static const navyLight = Color(0xFF1E4080);
  static const cyan = Color(0xFF00C8F0);
  static const white = Colors.white;
  static const grey = Color(0xFF9CA3AF);
  static const greyLight = Color(0xFFE5E7EB);
}

const titleFont = 'Playfair Display';
const bodyFont = 'Inter';

TextStyle titleStyle(double size, {Color color = C.white}) => TextStyle(
    fontFamily: titleFont, fontSize: size, height: 1.2, color: color, fontWeight: FontWeight.w700,
    fontVariations: const [FontVariation('wght', 700)]);

TextStyle textStyle(double size, {Color color = C.white, int weight = 400}) => TextStyle(
    fontFamily: bodyFont, fontSize: size, height: 1.2, color: color,
    fontWeight: weight >= 600 ? FontWeight.w700 : FontWeight.w400,
    fontVariations: [FontVariation('wght', weight.toDouble())]);

ThemeData buildTheme() => ThemeData(
      useMaterial3: true,
      brightness: Brightness.dark,
      fontFamily: bodyFont,
      scaffoldBackgroundColor: C.navy,
      colorScheme: const ColorScheme.dark(
          primary: C.orange, onPrimary: C.white, secondary: C.cyan, onSecondary: C.navy, surface: C.navyMid, onSurface: C.white),
      focusColor: C.cyan.withValues(alpha: .24),
    );
