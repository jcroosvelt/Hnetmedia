import 'dart:async';

import 'package:flutter/foundation.dart';
import 'package:material_ui/material_ui.dart';
import 'package:video_player/video_player.dart';
import 'package:webview_flutter/webview_flutter.dart';
import 'package:webview_flutter_android/webview_flutter_android.dart';
import 'package:youtube_player_iframe/youtube_player_iframe.dart';

import 'api.dart';
import 'theme.dart';
import 'widgets.dart';

/// Ce qu'il faut jouer. [position] donne l'endroit où reprendre pour être « à l'heure » (null : depuis le début).
class PlaySpec {
  const PlaySpec(this.source, {this.position, this.id = ''});
  final Source source;
  final int Function()? position;
  final String id;
  String get key => '${source.id}|${source.url}|$id';
}

typedef PlayerBuilder = Widget Function(PlaySpec spec);

/// Remplaçable dans les tests (les vrais lecteurs demandent un appareil).
PlayerBuilder playerBuilder = (spec) => switch (spec.source.kind) {
      'youtube' => _YouTube(key: ValueKey(spec.key), spec: spec),
      'facebook' => _WebPlayer(key: ValueKey(spec.key), page: facebookPage(spec.source.url), fallback: 'La vidéo Facebook se lit dans l’application mobile et TV.'),
      'webrtc' => _WebPlayer(key: ValueKey(spec.key), page: phoneLivePage(spec.source.url), fallback: 'Ce direct se lit dans l’application mobile et TV, ou sur la page /tv.'),
      _ => _Video(key: ValueKey(spec.key), spec: spec),
    };

/// Mire HNet TV : rien à diffuser, chargement ou panne.
class Mire extends StatelessWidget {
  const Mire({super.key, this.message, this.busy = false});
  final String? message;
  final bool busy;

  @override
  Widget build(BuildContext context) => ColoredBox(
        color: C.white,
        child: Center(
          child: FittedBox(
            fit: BoxFit.scaleDown,
            child: Padding(
              padding: const EdgeInsets.all(20),
              child: Column(mainAxisSize: MainAxisSize.min, children: [
                const Brand(height: 70),
                const SizedBox(height: 14),
                Row(mainAxisSize: MainAxisSize.min, children: [
                  for (final color in [C.navy, C.cyan, C.navyLight, C.orange, C.orangeLight, C.grey])
                    Container(width: 36, height: 8, color: color),
                ]),
                const SizedBox(height: 14),
                if (message != null) Text(message!, textAlign: TextAlign.center, style: textStyle(14, color: C.greyDark)),
                if (busy) const Padding(padding: EdgeInsets.only(top: 10), child: CircularProgressIndicator(color: C.orange)),
              ]),
            ),
          ),
        ),
      );
}

/// Fichier vidéo ou flux HLS (OBS, régie, serveur de diffusion).
class _Video extends StatefulWidget {
  const _Video({super.key, required this.spec});
  final PlaySpec spec;
  @override
  State<_Video> createState() => _VideoState();
}

class _VideoState extends State<_Video> {
  late VideoPlayerController c;
  Timer? _watch;
  bool failed = false;

  @override
  void initState() {
    super.initState();
    _open();
    _watch = Timer.periodic(const Duration(seconds: 10), (_) => _check());
  }

  Future<void> _open() async {
    c = VideoPlayerController.networkUrl(Uri.parse(widget.spec.source.url));
    try {
      await c.initialize();
      if (kIsWeb) await c.setVolume(0); // les navigateurs refusent la lecture automatique avec le son
      await c.setLooping(!widget.spec.source.live && widget.spec.position != null);
      await _seek();
      await c.play();
    } catch (_) {
      failed = true;
    }
    if (mounted) setState(() {});
  }

  Future<void> _seek() async {
    final at = widget.spec.position;
    if (at == null || widget.spec.source.live) return;
    await c.seekTo(Duration(seconds: at()));
  }

  /// Panne : nouvel essai. Décalage de plus de 15 s avec l'antenne : on se recale.
  Future<void> _check() async {
    if (!mounted) return;
    if (failed || c.value.hasError) {
      final old = c;
      setState(() => failed = false);
      await old.dispose();
      return _open();
    }
    final at = widget.spec.position;
    if (at == null || widget.spec.source.live || !c.value.isInitialized) return;
    if ((c.value.position.inSeconds - at()).abs() > 15) await _seek();
  }

  @override
  void dispose() {
    _watch?.cancel();
    c.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    if (failed) return const Mire(message: 'Signal momentanément interrompu. Nouvel essai…', busy: true);
    if (!c.value.isInitialized) return const Mire(busy: true);
    return ColoredBox(
      color: C.white,
      child: Center(child: AspectRatio(aspectRatio: c.value.aspectRatio, child: VideoPlayer(c))),
    );
  }
}

class _YouTube extends StatefulWidget {
  const _YouTube({super.key, required this.spec});
  final PlaySpec spec;
  @override
  State<_YouTube> createState() => _YouTubeState();
}

class _YouTubeState extends State<_YouTube> {
  late final YoutubePlayerController c = YoutubePlayerController.fromVideoId(
    videoId: widget.spec.source.youtubeId ?? '',
    autoPlay: true,
    startSeconds: widget.spec.source.live ? null : widget.spec.position?.call().toDouble(),
    params: const YoutubePlayerParams(showControls: false, showFullscreenButton: false, enableCaption: false, strictRelatedVideos: true, mute: kIsWeb),
  );

  @override
  void dispose() {
    c.close();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) =>
      IgnorePointer(child: ColoredBox(color: C.white, child: Center(child: YoutubePlayer(controller: c))));
}

/// Facebook Live / vidéos Facebook : lecteur officiel de Facebook (la vidéo doit être publique).
Uri facebookPage(String url) => Uri.https('www.facebook.com', '/plugins/video.php', {'href': url, 'show_text': 'false', 'autoplay': 'true'});

/// Direct envoyé depuis un téléphone : lecteur officiel de Cloudflare Stream.
Uri phoneLivePage(String url) => Uri.parse('${url.replaceFirst('/webRTC/play', '/iframe')}?autoplay=true');

class _WebPlayer extends StatefulWidget {
  const _WebPlayer({super.key, required this.page, required this.fallback});
  final Uri page;
  final String fallback;
  @override
  State<_WebPlayer> createState() => _WebPlayerState();
}

class _WebPlayerState extends State<_WebPlayer> {
  WebViewController? c;

  @override
  void initState() {
    super.initState();
    if (kIsWeb) return;
    c = WebViewController()
      ..setJavaScriptMode(JavaScriptMode.unrestricted)
      ..setBackgroundColor(C.white)
      ..loadRequest(widget.page);
    // La vidéo démarre seule : Android exige sinon un appui sur l'écran.
    final platform = c!.platform;
    if (platform is AndroidWebViewController) platform.setMediaPlaybackRequiresUserGesture(false);
  }

  @override
  Widget build(BuildContext context) => c == null ? Mire(message: widget.fallback) : WebViewWidget(controller: c!);
}
