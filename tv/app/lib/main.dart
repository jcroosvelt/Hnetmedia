import 'package:flutter/foundation.dart';
import 'package:material_ui/material_ui.dart';
import 'package:flutter/services.dart';
import 'package:shared_preferences/shared_preferences.dart';

import 'api.dart';
import 'controller.dart';
import 'pages/shell.dart';
import 'theme.dart';

Future<void> main() async {
  WidgetsFlutterBinding.ensureInitialized();
  LicenseRegistry.addLicense(() async* {
    for (final f in ['Inter', 'PlayfairDisplay']) {
      yield LicenseEntryWithLineBreaks([f], await rootBundle.loadString('assets/fonts/OFL-$f.txt'));
    }
  });
  var isTv = false;
  try {
    isTv = await const MethodChannel('hnet.tv/device').invokeMethod<bool>('isTv') ?? false;
  } catch (_) {/* web, iOS */}
  final tv = TvController(TvApi(), await SharedPreferences.getInstance());
  tv.start();
  runApp(HNetTvApp(tv: tv, isTv: isTv));
}

class HNetTvApp extends StatelessWidget {
  const HNetTvApp({super.key, required this.tv, this.isTv = false});
  final TvController tv;
  final bool isTv;

  @override
  Widget build(BuildContext context) => MaterialApp(
        title: 'HNet TV',
        debugShowCheckedModeBanner: false,
        theme: buildTheme(),
        home: Shell(tv: tv, isTv: isTv),
      );
}
