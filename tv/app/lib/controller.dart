import 'dart:async';
import 'dart:math';

import 'package:flutter/foundation.dart';
import 'package:shared_preferences/shared_preferences.dart';

import 'api.dart';

/// État de la télévision : chaînes, programme à l'antenne (à l'heure du serveur), rappels, minuterie.
class TvController extends ChangeNotifier {
  TvController(this.api, this.prefs);
  final TvApi api;
  final SharedPreferences prefs;

  List<Channel> channels = [];
  Channel? channel;
  Now? now;
  String? error;
  Duration _skew = Duration.zero; // horloge de l'appareil corrigée par celle du serveur
  Timer? _poll, _tick, _presence, _sleep;
  DateTime? sleepAt;
  bool asleep = false;
  Program? dueReminder;

  DateTime get serverNow => DateTime.now().toUtc().add(_skew);

  Set<String> get reminders => (prefs.getStringList('reminders') ?? const []).toSet();
  bool get autoFullScreen => prefs.getBool('autoFull') ?? true;
  bool get showTicker => prefs.getBool('ticker') ?? true;
  set autoFullScreen(bool v) => _set('autoFull', v);
  set showTicker(bool v) => _set('ticker', v);
  void _set(String k, bool v) {
    prefs.setBool(k, v);
    notifyListeners();
  }

  String get viewerId {
    var id = prefs.getString('viewer');
    if (id == null) {
      final r = Random.secure();
      id = List.generate(32, (_) => 'abcdefghijklmnopqrstuvwxyz0123456789'[r.nextInt(36)]).join();
      prefs.setString('viewer', id);
    }
    return id;
  }

  Future<void> start() async {
    await load();
    _poll = Timer.periodic(const Duration(seconds: 15), (_) => refresh());
    _presence = Timer.periodic(const Duration(seconds: 45), (_) => _ping());
    _tick = Timer.periodic(const Duration(seconds: 1), (_) => _onTick());
    _ping();
  }

  Future<void> load() async {
    try {
      channels = await api.channels();
      final last = prefs.getString('channel');
      channel = channels.where((c) => c.slug == last).firstOrNull ?? channels.firstOrNull;
      error = channel == null ? 'Aucune chaîne disponible pour le moment.' : null;
      await refresh();
    } catch (_) {
      error = 'Connexion impossible. Vérifiez votre réseau.';
      notifyListeners();
    }
  }

  Future<void> refresh() async {
    final c = channel;
    if (c == null) return load();
    try {
      final sent = DateTime.now().toUtc();
      final n = await api.now(c.slug);
      if (c.slug != channel?.slug) return; // on a zappé entre-temps
      final received = DateTime.now().toUtc();
      _skew = n.serverTime.difference(sent.add(received.difference(sent) ~/ 2));
      now = n;
      error = null;
    } catch (_) {
      if (now == null) error = 'Connexion impossible. Vérifiez votre réseau.';
    }
    notifyListeners();
  }

  Future<void> _ping() async {
    if (asleep || channel == null) return;
    try {
      await api.presence(channel!.slug, viewerId);
    } catch (_) {/* le compteur de téléspectateurs n'est pas indispensable */}
  }

  void _onTick() {
    final p = now?.current;
    // Fin du programme : on demande tout de suite le suivant.
    if (p?.end != null && serverNow.isAfter(p!.end!)) {
      now = null;
      refresh();
    }
    for (final next in now?.next ?? const <Program>[]) {
      if (reminders.contains(next.key) && !serverNow.isBefore(next.start)) dueReminder = next;
    }
    final current = now?.current;
    if (current != null && reminders.contains(current.key)) dueReminder = current;
    if (dueReminder != null && reminders.contains(dueReminder!.key)) {
      prefs.setStringList('reminders', (reminders..remove(dueReminder!.key)).toList());
    }
    notifyListeners(); // barre de progression et compte à rebours
  }

  Future<void> select(Channel c) async {
    if (c.slug == channel?.slug) return;
    channel = c;
    now = null;
    prefs.setString('channel', c.slug);
    notifyListeners();
    await refresh();
    _ping();
  }

  /// Zapping : +1 chaîne suivante, -1 précédente.
  Future<void> zap(int step) async {
    if (channels.length < 2 || channel == null) return;
    final i = channels.indexWhere((c) => c.slug == channel!.slug);
    await select(channels[(i + step) % channels.length]);
  }

  Future<bool> selectNumber(int number) async {
    final c = channels.where((c) => c.number == number).firstOrNull;
    if (c == null) return false;
    await select(c);
    return true;
  }

  bool isReminded(Program p) => reminders.contains(p.key);
  void toggleReminder(Program p) {
    final r = reminders;
    r.contains(p.key) ? r.remove(p.key) : r.add(p.key);
    prefs.setStringList('reminders', r.toList());
    notifyListeners();
  }

  void dismissReminder() {
    dueReminder = null;
    notifyListeners();
  }

  /// Minuterie d'arrêt (0 = désactivée).
  void sleepIn(int minutes) {
    _sleep?.cancel();
    sleepAt = null;
    asleep = false;
    if (minutes > 0) {
      sleepAt = DateTime.now().add(Duration(minutes: minutes));
      _sleep = Timer(Duration(minutes: minutes), () {
        asleep = true;
        sleepAt = null;
        notifyListeners();
      });
    }
    notifyListeners();
  }

  void wake() {
    asleep = false;
    notifyListeners();
    refresh();
  }

  @override
  void dispose() {
    _poll?.cancel();
    _tick?.cancel();
    _presence?.cancel();
    _sleep?.cancel();
    super.dispose();
  }
}
