"use strict";
/* Adresses anglaises des rubriques (/en/politics…). Table fixe : renommer un libellé dans /admin
   ne doit jamais changer une adresse. Une rubrique absente de la table garde son adresse française. */
const EN_SLUGS = { politique: "politics", monde: "world", economie: "economy", sante: "health", sport: "sport", culture: "culture", tech: "tech", opinions: "opinions" };

/** « /politique/page/2 » → « /politics/page/2 » (seul le premier segment change). */
function enPath(p) {
  return String(p).replace(/^(\/?)([a-z0-9-]+)(?=$|[/?#.])/, (m, slash, seg) => (Object.prototype.hasOwnProperty.call(EN_SLUGS, seg) ? slash + EN_SLUGS[seg] : m));
}

module.exports = { EN_SLUGS, enPath };
