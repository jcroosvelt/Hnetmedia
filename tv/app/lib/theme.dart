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
  static const ink = Color(0xFF111827);
  static const greyDark = Color(0xFF4B5563);
  static const greyBg = Color(0xFFF3F4F6);
  static const grey = Color(0xFF9CA3AF);
  static const greyLight = Color(0xFFE5E7EB);
}

const titleFont = 'Playfair Display';
const bodyFont = 'Inter';

TextStyle titleStyle(double size, {Color color = C.navy}) => TextStyle(
    fontFamily: titleFont, fontSize: size, height: 1.2, color: color, fontWeight: FontWeight.w700,
    fontVariations: const [FontVariation('wght', 700)]);

TextStyle textStyle(double size, {Color color = C.navy, int weight = 400}) => TextStyle(
    fontFamily: bodyFont, fontSize: size, height: 1.2, color: color,
    fontWeight: weight >= 600 ? FontWeight.w700 : FontWeight.w400,
    fontVariations: [FontVariation('wght', weight.toDouble())]);

ThemeData buildTheme() => ThemeData(
      useMaterial3: true,
      brightness: Brightness.light,
      fontFamily: bodyFont,
      scaffoldBackgroundColor: C.white,
      colorScheme: const ColorScheme.light(
          primary: C.orange, onPrimary: C.white, secondary: C.navyLight, onSecondary: C.white, surface: C.white, onSurface: C.navy),
      appBarTheme: const AppBarTheme(backgroundColor: C.white, surfaceTintColor: Colors.transparent, foregroundColor: C.navy),
      focusColor: C.cyan.withValues(alpha: .24),
    );
