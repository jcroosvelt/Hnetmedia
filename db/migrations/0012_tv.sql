-- ════════════════════════════════════════════════════════════════
-- HNet Media — migration 0012 : HNet TV (chaînes, bibliothèque, programmation, régie, bandeau)
--  • tv_sources   : vidéos et directs (YouTube, Facebook, HLS, MP4). Aucune clé de diffusion ici.
--  • tv_playlists : suites de vidéos (remplissage 24 h/24, soirées, etc.)
--  • tv_channels  : chaînes ; « régie » = direct qui prend l'antenne immédiatement
--  • tv_slots     : grille (une fois, chaque jour, jours choisis, chaque semaine) jusqu'à une date
--  • permission tv.manage (administrateur, rédacteur en chef)
-- Ajout seulement : aucune donnée existante n'est modifiée ni supprimée.
-- ════════════════════════════════════════════════════════════════

CREATE TABLE tv_sources (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  title         text NOT NULL,
  description   text,
  kind          text NOT NULL CHECK (kind IN ('youtube', 'facebook', 'hls', 'mp4')),
  url           text NOT NULL,
  youtube_id    text,
  is_live       boolean NOT NULL DEFAULT false,        -- direct (OBS, régie, YouTube Live…) : pas de durée
  duration_sec  integer CHECK (duration_sec IS NULL OR duration_sec BETWEEN 5 AND 86400),
  image_url     text,
  category      text,
  replay        boolean NOT NULL DEFAULT false,        -- proposé dans « Replay » après diffusion
  created_at    timestamptz NOT NULL DEFAULT now(),
  CHECK (is_live OR duration_sec IS NOT NULL)          -- une vidéo enregistrée a toujours une durée
);

CREATE TABLE tv_playlists (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name        text NOT NULL,
  created_at  timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE tv_playlist_items (
  playlist_id  uuid NOT NULL REFERENCES tv_playlists(id) ON DELETE CASCADE,
  position     integer NOT NULL,
  source_id    uuid NOT NULL REFERENCES tv_sources(id) ON DELETE RESTRICT,
  PRIMARY KEY (playlist_id, position)
);

CREATE TABLE tv_channels (
  id                  uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  number              integer NOT NULL UNIQUE CHECK (number BETWEEN 1 AND 999),
  slug                text NOT NULL UNIQUE,
  name                text NOT NULL,
  description         text,
  filler_playlist_id  uuid REFERENCES tv_playlists(id) ON DELETE SET NULL,  -- diffusée quand rien n'est prévu
  air_source_id       uuid REFERENCES tv_sources(id) ON DELETE SET NULL,    -- régie : prend l'antenne
  air_since           timestamptz,
  air_until           timestamptz,
  alert_text          text,                                                  -- flash info plein écran
  alert_until         timestamptz,
  active              boolean NOT NULL DEFAULT true,
  created_at          timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE tv_slots (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  channel_id    uuid NOT NULL REFERENCES tv_channels(id) ON DELETE CASCADE,
  source_id     uuid REFERENCES tv_sources(id) ON DELETE RESTRICT,
  playlist_id   uuid REFERENCES tv_playlists(id) ON DELETE RESTRICT,
  title         text,
  start_date    date NOT NULL,                          -- date et heure locales (fuseau d'Haïti)
  start_time    time NOT NULL,
  duration_sec  integer NOT NULL CHECK (duration_sec BETWEEN 5 AND 86400),
  repeat        text NOT NULL DEFAULT 'none' CHECK (repeat IN ('none', 'daily', 'weekly', 'days')),
  weekdays      integer[] NOT NULL DEFAULT '{}',        -- 1 = lundi … 7 = dimanche (repeat = 'days')
  repeat_until  date,                                   -- vide = sans fin
  skipped       date[] NOT NULL DEFAULT '{}',           -- dates annulées d'une série
  created_at    timestamptz NOT NULL DEFAULT now(),
  CHECK (num_nonnulls(source_id, playlist_id) = 1),
  CHECK (repeat_until IS NULL OR repeat_until >= start_date)
);
CREATE INDEX tv_slots_channel_idx ON tv_slots (channel_id, start_date);

CREATE TABLE tv_ticker (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  text        text NOT NULL,
  ends_at     timestamptz,
  created_at  timestamptz NOT NULL DEFAULT now()
);

-- Téléspectateurs connectés : identifiant aléatoire de l'appareil (empreinte), rien de personnel.
CREATE TABLE tv_presence (
  channel_id   uuid NOT NULL REFERENCES tv_channels(id) ON DELETE CASCADE,
  viewer_hash  text NOT NULL,
  last_seen    timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (channel_id, viewer_hash)
);

INSERT INTO permissions (code, description) VALUES ('tv.manage', 'Gérer HNet TV (chaînes, programmation, régie)');
INSERT INTO role_permissions (role_id, permission_code)
SELECT r.id, 'tv.manage' FROM roles r WHERE r.code IN ('administrateur', 'redacteur_en_chef');

-- La chaîne principale (vide : l'administrateur y programme ses contenus).
INSERT INTO tv_channels (number, slug, name, description)
VALUES (1, 'hnet-tv', 'HNet TV', 'La chaîne de HNet Media — L''actualité sans frontières');
