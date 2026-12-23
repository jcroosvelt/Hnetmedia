import 'package:material_ui/material_ui.dart';

import '../api.dart';
import '../player.dart';
import '../theme.dart';

/// Lecture à la demande (replay, « depuis le début »).
class VodPage extends StatelessWidget {
  const VodPage({super.key, required this.source, required this.builder});
  final Source source;
  final PlayerBuilder builder;

  @override
  Widget build(BuildContext context) => Scaffold(
        appBar: AppBar(backgroundColor: C.navy, title: Text('Replay', style: titleStyle(18))),
        body: LayoutBuilder(
          builder: (context, box) => ListView(children: [
            ConstrainedBox(
              constraints: BoxConstraints(maxHeight: box.maxHeight * .75),
              child: AspectRatio(aspectRatio: 16 / 9, child: builder(PlaySpec(source, id: 'vod'))),
            ),
            Padding(
              padding: const EdgeInsets.all(16),
              child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                Text(source.title, style: titleStyle(22)),
                if (source.description != null)
                  Padding(padding: const EdgeInsets.only(top: 8), child: Text(source.description!, style: textStyle(14, color: C.greyLight))),
              ]),
            ),
          ]),
        ),
      );
}
