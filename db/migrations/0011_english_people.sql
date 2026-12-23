-- ════════════════════════════════════════════════════════════════
-- 0011 — Traductions anglaises (facultatives) des fiches d'équipe, partenaires et offres.
-- Ajout de colonnes seulement ; vide = le texte français est affiché sur la version anglaise.
-- ════════════════════════════════════════════════════════════════
ALTER TABLE authors  ADD COLUMN role_en text, ADD COLUMN bio_en text;
ALTER TABLE partners ADD COLUMN description_en text;
ALTER TABLE jobs     ADD COLUMN title_en text, ADD COLUMN contract_en text, ADD COLUMN location_en text, ADD COLUMN description_en text;
