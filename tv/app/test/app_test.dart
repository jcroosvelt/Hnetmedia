import 'dart:convert';

import 'package:flutter/services.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:hnet_tv/api.dart';
import 'package:hnet_tv/controller.dart';
import 'package:hnet_tv/main.dart';
import 'package:hnet_tv/player.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart';
import 'package:material_ui/material_ui.dart';
import 'package:shared_preferences/shared_preferences.dart';

Map<String, dynamic> program(String title, DateTime start, Duration length, {bool live = false, String origin = 'programme'}) => {
      'title': title,
      'origin': origin,
      'start': start.toIso8601String(),
      'end': start.add(length).toIso8601String(),
      'mediaStart': start.toIso8601String(),
      'source': {'id': title, 'title': title, 'kind': 'mp4', 'url': 'https://x.example/$title.mp4', 'live': live, 'durationSec': live ? null : length.inSeconds},
    };

MockClient server({bool down = false}) => MockClient((request) async {
      if (down) throw http.ClientException('panne');
      final q = request.url.queryParameters;
      final now = DateTime.now().toUtc();
      final current = program(q['channel'] == 'deux' ? 'Magazine' : 'Le Journal', now.subtract(const Duration(minutes: 10)), const Duration(hours: 1));
      final body = switch (q['r']) {
        'channels' => {
            'channels': [
              {'slug': 'une', 'number': 1, 'name': 'HNet TV', 'current': current},
              {'slug': 'deux', 'number': 2, 'name': 'HNet Culture', 'current': current},
            ]
          },
        'now' => {
            'serverTime': now.toIso8601String(),
            'current': current,
            'next': [program('Le Débat', now.add(const Duration(minutes: 50)), const Duration(hours: 1))],
            'alert': 'Alerte de test',
            'ticker': <String>[],
            'viewers': 7,
          },
        _ => {'viewers': 7, 'items': [], 'programs': []},
      };
      return http.Response.bytes(utf8.encode(jsonEncode(body)), 200);
    });

Future<TvController> open(WidgetTester tester, {bool isTv = false, bool down = false, Size size = const Size(400, 850)}) async {
  SharedPreferences.setMockInitialValues({});
  playerBuilder = (spec) => Text('LECTURE ${spec.source.title}', textDirection: TextDirection.ltr);
  tester.view.physicalSize = size;
  tester.view.devicePixelRatio = 1;
  addTearDown(tester.view.reset);
  final tv = TvController(TvApi(client: server(down: down), baseUrl: 'https://x.example'), await SharedPreferences.getInstance());
  addTearDown(tv.dispose);
  await tv.load();
  await tester.pumpWidget(HNetTvApp(tv: tv, isTv: isTv));
  await tester.pump(const Duration(milliseconds: 300));
  return tv;
}

/// Démonte l'application : les minuteries (bandeau, fiche d'information) s'arrêtent.
Future<void> close(WidgetTester tester) => tester.pumpWidget(const SizedBox());

void main() {
  test('on rejoint un programme en cours au bon endroit', () {
    final start = DateTime.utc(2027, 1, 1, 12);
    final p = Program.fromJson(program('a', start, const Duration(minutes: 30)));
    expect(p.offsetAt(start.add(const Duration(minutes: 12))), 720);
    expect(p.offsetAt(start.add(const Duration(minutes: 42))), 720, reason: 'la vidéo recommence');
    expect(Program.fromJson(program('d', start, const Duration(hours: 1), live: true)).offsetAt(start.add(const Duration(minutes: 5))), 0);
  });

  test('direct du téléphone : ouvert dans le lecteur de Cloudflare', () {
    final page = phoneLivePage('https://customer-abc.cloudflarestream.com/0123456789abcdef0123456789abcdef/webRTC/play');
    expect(page.toString(), 'https://customer-abc.cloudflarestream.com/0123456789abcdef0123456789abcdef/iframe?autoplay=true');
  });

  testWidgets('direct : programme, flash info, téléspectateurs et rappel', (tester) async {
    final tv = await open(tester);
    expect(find.text('LECTURE Le Journal'), findsOneWidget);
    expect(find.text('Le Journal'), findsWidgets);
    expect(find.text('Alerte de test'), findsOneWidget);
    expect(find.text('7'), findsOneWidget);
    await tester.scrollUntilVisible(find.text('Le Débat'), 200, scrollable: find.byType(Scrollable).first);
    await tester.ensureVisible(find.text('Le Débat'));
    await tester.pumpAndSettle();
    await tester.tap(find.text('Le Débat'));
    await tester.pump();
    expect(tv.reminders, hasLength(1));
    await close(tester);
  });

  testWidgets('téléviseur : plein écran, zapping à la télécommande et numéro de chaîne', (tester) async {
    final tv = await open(tester, isTv: true, size: const Size(1280, 720));
    expect(find.byTooltip('Quitter le plein écran'), findsOneWidget);
    await tester.sendKeyEvent(LogicalKeyboardKey.arrowUp);
    await tester.pump(const Duration(milliseconds: 100));
    expect(tv.channel!.slug, 'deux');
    expect(find.text('LECTURE Magazine'), findsOneWidget);
    await tester.sendKeyEvent(LogicalKeyboardKey.digit1, character: '1');
    await tester.pump(const Duration(seconds: 2));
    expect(tv.channel!.slug, 'une');
    await tester.pump(const Duration(seconds: 8));
    expect(find.byTooltip('Quitter le plein écran'), findsNothing, reason: 'la fiche s’efface');
    await close(tester);
  });

  testWidgets('grand écran : menu latéral, réglages et minuterie', (tester) async {
    final tv = await open(tester, size: const Size(1280, 720));
    await tester.tap(find.text('Réglages').first);
    await tester.pumpAndSettle();
    await tester.tap(find.text('30 min'));
    await tester.pump();
    expect(tv.sleepAt, isNotNull);
    await tester.pump(const Duration(minutes: 31));
    expect(tv.asleep, isTrue);
    await close(tester);
  });

  testWidgets('dock : quatre onglets, sans guide', (tester) async {
    await open(tester);
    for (final label in ['Direct', 'Replay', 'Actus', 'Réglages']) {
      expect(find.text(label), findsWidgets);
    }
    expect(find.text('Guide'), findsNothing);
    await tester.tap(find.text('Actus'));
    await tester.pumpAndSettle();
    expect(find.text('Actualités HNet Media'), findsOneWidget);
    await close(tester);
  });

  testWidgets('en revenant dans l’application, on retrouve le direct', (tester) async {
    await open(tester);
    await tester.tap(find.text('Réglages'));
    await tester.pumpAndSettle();
    for (final state in [AppLifecycleState.inactive, AppLifecycleState.hidden, AppLifecycleState.paused, AppLifecycleState.hidden, AppLifecycleState.inactive, AppLifecycleState.resumed]) {
      tester.binding.handleAppLifecycleStateChanged(state);
    }
    await tester.pump(const Duration(milliseconds: 300));
    expect(find.text('LECTURE Le Journal'), findsOneWidget);
    await close(tester);
  });

  testWidgets('sans réseau : la mire et un message clair', (tester) async {
    await open(tester, down: true);
    expect(find.textContaining('Connexion impossible'), findsOneWidget);
    await close(tester);
  });
}
