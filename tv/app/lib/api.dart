import 'dart:convert';

import 'package:http/http.dart' as http;

/// Adresse du site (serveur) : `--dart-define=API_BASE_URL=…`. Vide sur le web = même origine.
const apiBaseUrl = String.fromEnvironment('API_BASE_URL', defaultValue: 'https://hnetmedia.vercel.app');

class Source {
  Source.fromJson(Map<String, dynamic> j)
      : id = j['id'] ?? '',
        title = j['title'] ?? '',
        description = j['description'],
        kind = j['kind'] ?? '',
        url = j['url'] ?? '',
        youtubeId = j['youtubeId'],
        live = j['live'] == true,
        durationSec = j['durationSec'],
        image = j['image'],
        category = j['category'];
  final String id, title, kind, url;
  final String? description, youtubeId, image, category;
  final bool live;
  final int? durationSec;
}

DateTime? _date(dynamic v) => v == null ? null : DateTime.parse(v as String).toUtc();

class Program {
  Program.fromJson(Map<String, dynamic> j)
      : title = j['title'] ?? '',
        origin = j['origin'] ?? 'mire',
        start = _date(j['start'])!,
        end = _date(j['end']),
        mediaStart = _date(j['mediaStart'])!,
        source = j['source'] == null ? null : Source.fromJson(j['source']);
  final String title, origin;
  final DateTime start, mediaStart;
  final DateTime? end; // null : à l'antenne jusqu'à nouvel ordre
  final Source? source;

  bool get isLive => source?.live == true;
  String get key => '${start.toIso8601String()}|$title';

  /// Position (en secondes) à laquelle on rejoint la vidéo à l'instant [now] du serveur.
  int offsetAt(DateTime now) {
    final s = source;
    if (s == null || s.live) return 0;
    var sec = now.difference(mediaStart).inSeconds;
    final d = s.durationSec ?? 0;
    if (d > 0) sec %= d;
    return sec < 0 ? 0 : sec;
  }
}

Program? _program(dynamic v) => v == null ? null : Program.fromJson(v as Map<String, dynamic>);

class Channel {
  Channel.fromJson(Map<String, dynamic> j)
      : slug = j['slug'],
        number = j['number'],
        name = j['name'],
        current = _program(j['current']);
  final String slug, name;
  final int number;
  final Program? current;
}

class Now {
  Now.fromJson(Map<String, dynamic> j)
      : serverTime = _date(j['serverTime'])!,
        current = _program(j['current']),
        next = [for (final p in j['next'] as List) Program.fromJson(p)],
        alert = j['alert'],
        ticker = List<String>.from(j['ticker'] ?? const []),
        viewers = j['viewers'] ?? 0;
  final DateTime serverTime;
  final Program? current;
  final List<Program> next;
  final String? alert;
  final List<String> ticker;
  final int viewers;
}

class Article {
  Article.fromJson(Map<String, dynamic> j)
      : title = j['title'] ?? '',
        excerpt = j['excerpt'],
        category = j['category'],
        image = j['image'],
        url = j['url'],
        date = _date(j['date']);
  final String title, url;
  final String? excerpt, category, image;
  final DateTime? date;
}

class TvApi {
  TvApi({http.Client? client, this.baseUrl = apiBaseUrl}) : client = client ?? http.Client();
  final http.Client client;
  final String baseUrl;

  Uri _uri(Map<String, String> q) =>
      (baseUrl.isEmpty ? Uri.base.resolve('/api/tv') : Uri.parse('$baseUrl/api/tv')).replace(queryParameters: q);

  Future<Map<String, dynamic>> _get(Map<String, String> q) async {
    final r = await client.get(_uri(q)).timeout(const Duration(seconds: 15));
    final j = jsonDecode(utf8.decode(r.bodyBytes)) as Map<String, dynamic>;
    if (r.statusCode != 200) throw Exception(j['error'] ?? 'Erreur ${r.statusCode}');
    return j;
  }

  Future<List<Channel>> channels() async => [for (final c in (await _get({'r': 'channels'}))['channels'] as List) Channel.fromJson(c)];
  Future<Now> now(String channel) async => Now.fromJson(await _get({'r': 'now', 'channel': channel}));
  Future<List<Program>> guide(String channel, String date) async =>
      [for (final p in (await _get({'r': 'guide', 'channel': channel, 'date': date}))['programs'] as List) Program.fromJson(p)];
  Future<List<Source>> replay() async => [for (final s in (await _get({'r': 'replay'}))['items'] as List) Source.fromJson(s)];
  Future<List<Article>> news() async => [for (final a in (await _get({'r': 'news'}))['items'] as List) Article.fromJson(a)];

  Future<int?> presence(String channel, String viewer) async {
    final r = await client
        .post(_uri({'r': 'presence'}), headers: {'content-type': 'application/json'}, body: jsonEncode({'channel': channel, 'viewer': viewer}))
        .timeout(const Duration(seconds: 15));
    return r.statusCode == 200 ? (jsonDecode(r.body)['viewers'] as int?) : null;
  }
}
