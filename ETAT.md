# HNet Media — où en est-on ?

> **Dernière mise à jour : 26 décembre 2026** · Dernier changement : « ● En direct » dans le menu du site quand un direct est à l'antenne (YouTube Live de préférence, via HNet TV).
> Ce fichier est mis à jour **après chaque modification** (règle du propriétaire, 11 nov. 2026).
> Site en ligne : https://hnetmedia.vercel.app · Espace rédaction : `/admin` · Version anglaise : `/en`

## 1. Ce qui marche (testé de bout en bout)

| Domaine | État | Détail |
|---|---|---|
| **HNet TV — direct depuis le téléphone** | ❌ **Non connecté** : compte Mux Video payant et deux variables Vercel à ajouter | Le téléphone diffuse avec l'application **Larix Broadcaster** (RTMPS) en 16:9 ou 9:16. `/admin › HNet TV › Direct téléphone` : adresse de diffusion, signal reçu, mise à l'antenne, retour à la grille si le signal s'arrête (environ 1 minute), enregistrements de Mux ajoutés au Replay. Flux HLS lu par `/tv` et l'application. Essayé avec un faux Mux, **jamais avec le vrai service ni un vrai téléphone** |
| Signal « En direct » du site | ✅ En ligne, **pas encore vu avec un vrai direct** | Le menu (FR « En direct », EN « Live ») affiche un lien vers `/tv` seulement quand un direct est à l'antenne (mis en cache 1 minute). YouTube Live : `/admin › HNet TV › Bibliothèque`, coller le lien, cocher « Direct », puis « prendre l'antenne » en régie |
| **HNet TV — page `/tv`** | ⚠️ En ligne après déploiement, **pas encore essayée sur un vrai téléviseur** | Direct qui démarre seul (son à activer d'un appui : règle des navigateurs), plein écran d'office sur téléviseur, télécommande (haut/bas, numéros, Retour), Replay. Testée dans un navigateur (ordinateur, mobile, téléviseur simulé) |
| **HNet TV — régie** (`/admin › HNet TV`) | ⚠️ Code et base en place, **pas encore vérifié sur le site en ligne** | Chaînes, bibliothèque (YouTube, Facebook, .m3u8, .mp4), playlists, grille répétée, prise d'antenne, flash info, bandeau. **Aucun contenu** : à saisir par la rédaction. Testé sur base locale et dans un navigateur |
| **HNet TV — application** | ⚠️ **APK 1.0.1 compilé** (25 déc., universel 32 + 64 bits), pas encore essayé sur un appareil | Flutter (`tv/app`), fond blanc, menu « dock » (Direct, Replay, Actus, Réglages), s'ouvre toujours sur le direct ; 7 tests, captures faites sur la copie web ; jamais lancé sur un téléphone ou un téléviseur ; lecteurs YouTube / Facebook non essayés |
| Site public français | ✅ En ligne | Accueil, rubriques paginées, articles, auteurs, tags, pages fixes, recherche, RSS, plan du site |
| **Version anglaise** (`/en`) | ✅ En ligne | Interface traduite ; un article n'y paraît que si sa traduction est **relue et validée par un humain** (jamais de traduction automatique) |
| Contact | ✅ Actif | Message enregistré dans la base, lu dans `/admin › Messages` |
| Espace rédaction `/admin` | ✅ En ligne | Connexion sécurisée, 6 rôles, éditeur façon traitement de texte, images |
| Tableau de bord | ✅ En ligne | Chiffres réels : lectures, plus lus (articles, rédacteurs, rubriques, mots-clés), activité |
| Mesure des lectures | ✅ Branchée le 10 nov. | Anonyme (sans cookie ni IP) ; respecte « Ne pas suivre » |
| Publication programmée | ✅ Active | Via cron-job.org toutes les 5 min (secret `CRON_SECRET` en place) |
| Médias | ✅ | Ajout, suppression protégée, nettoyage des images inutilisées |
| Équipe, partenaires, offres d'emploi | ✅ | Gérés dans `/admin`, publiés seulement si actifs / ouverts |
| Rubriques | ✅ | Noms et descriptions FR/EN et ordre modifiables ; le menu suit la base |
| Pages fixes (6) | ✅ | À propos, Charte, Publicité, CGU, Confidentialité, Cookies : modifiables en FR et EN |
| Réglages | ✅ | Nom, slogan, réseaux sociaux, mentions légales, types de demande, textes anglais |
| Favicon et icônes | ✅ | Symbole réel du logo |
| Article à approuver | ✅ Code en ligne (notification active avec la clé Firebase) | Un rédacteur sans droit de publier clique « Soumettre » → les approbateurs reçoivent « Article à approuver » ; badge « À approuver » dans la liste ; rappel unique après 2 h ; testé avec un faux Firebase |
| **Commentaires des lecteurs** | ✅ En ligne | Sous chaque article (FR et EN) : nom + e-mail facultatif (jamais affiché) + texte ; **tout commentaire attend la validation** de la rédaction ; réponses sur un niveau ; modération dans `/admin › Commentaires` (approuver, refuser, indésirable, supprimer, répondre en public) pour administrateur, rédacteur en chef et éditeur ; anti-spam (champ piège, délai, 2 par minute / 5 par heure, 2 liens maximum, doublons) ; interrupteur « Commentaires ouverts » dans Réglages ; notifications push (nouveau dépôt, rappel après 30 min, auteur prévenu à la publication). Testé en API et dans un navigateur (affichage, réponse, envoi) avec une API simulée |
| Brouillon depuis un partage (appli Android) | ⚠️ Partie admin en ligne ; l'application Android n'envoie pas encore le contenu (nouvelle APK à venir) | `window.onAppShare({text, subject, files})` : un texte, un lien ou une **photo** (JPEG/PNG/WebP) deviennent un **brouillon** après confirmation (titre modifiable, description de la photo obligatoire, lien ajouté aux sources) ; jamais publié ; les vidéos ne sont pas prises en charge ; réservé aux rôles qui peuvent créer un article ; testé dans un navigateur avec un partage simulé |
| Notifications par rôle | ✅ Code en ligne (actives avec la clé Firebase) | **Administrateur** : compte verrouillé, nouveau compte. **Rédacteur en chef** : article à approuver, programmé bloqué, messages, abonnés. **Éditeur** : traduction anglaise à valider, article publié. **Journaliste / contributeur** : leur article publié, programmé, archivé, renvoyé pour modifications, corrigé. **Commercial** : demandes publicité / partenariat, article sponsorisé publié. Jamais de notification à l'auteur de l'action ; testé avec un faux Firebase |
| Notifications push (appli Android) | ⚠️ Variables Firebase ajoutées dans Vercel le 12 nov. (`/api/health` → `push: true` si la clé est lisible) ; pas encore testé de bout en bout sur un téléphone | Nouveau message de contact, nouvel abonné confirmé, article publié / programmé ; rappels des messages non traités (30 min puis toutes les 2 h, 3 maximum) via le cron existant ; testé avec un faux Firebase, pas encore sur un vrai téléphone |

## 2. Ce qui n'est PAS actif (et pourquoi)

| Fonction | État | Raison |
|---|---|---|
| Newsletter | ⏸️ Désactivée (annoncée « bientôt », formulaire masqué) | Il faut un nom de domaine vérifié chez Resend |
| E-mail d'alerte « nouveau message » | ⏸️ Non configuré | Demande les variables `RESEND_API_KEY`… dans Vercel (facultatif) |
| Adresses `redaction@hnetmedia.com`… | ⚠️ Affichées mais ne reçoivent rien | Domaine non possédé (décision du propriétaire : laisser tel quel) |
| Créole haïtien | ❌ Abandonné | Décision du propriétaire (10 nov.) |

## 3. À faire par le propriétaire

- [ ] **Direct téléphone** : créer un compte sur mux.com et passer à l'offre payante (le direct n'est pas dans l'offre gratuite) ; vérifier le prix sur leur page tarifs
- [ ] **Direct téléphone** : créer un jeton d'accès « Mux Video » (lecture et écriture), puis ajouter `MUX_TOKEN_ID` et `MUX_TOKEN_SECRET` dans Vercel et redéployer (ne jamais coller le secret dans une conversation)
- [ ] **Direct téléphone** : installer Larix Broadcaster, coller l'adresse affichée par l'administration et faire un premier essai court
- [ ] **HNet TV** : ouvrir `/admin › HNet TV` sur le site en ligne (se reconnecter si l'onglet manque) et confirmer qu'il fonctionne

- [ ] **HNet TV** : ouvrir `hnetmedia.vercel.app/tv` sur votre téléviseur (navigateur du téléviseur) et dire ce qui marche ou non
- [ ] **HNet TV** : ajouter de vraies vidéos et une playlist de remplissage dans `/admin › HNet TV`
- [ ] **HNet TV** : essayer l'APK 1.0.1 sur un téléphone et une Android TV ; garder la clé de signature (`hnet-tv-cle.zip`) en lieu sûr : sans elle, pas de mise à jour par-dessus
- [ ] (Facultatif) Direct sans YouTube : un serveur et un domaine (`tv/serveur-direct/`)

- [ ] Écrire les premiers **vrais articles** (image, rubrique, signature) ; les traduire dans l'onglet *English* et cocher « relue et validée »
- [ ] Compléter les **mentions légales** (directeur de la publication, hébergeur, immatriculation) dans Réglages
- [ ] Renseigner les **réseaux sociaux** (liens https) dans Réglages
- [ ] Créer les **fiches d'équipe**, et ajouter partenaires / offres d'emploi s'il y en a de vrais
- [ ] **Relire** les pages fixes (textes d'origine à adapter à la réalité)
- [ ] Décider du sort des **adresses e-mail** affichées (garder, remplacer ou retirer)
- [ ] **Acheter le nom de domaine** (puis changer `SITE_URL` dans Vercel et vérifier le domaine chez Resend)
- [ ] (Facultatif) Ajouter la clé **Resend** pour recevoir les messages de contact par e-mail
- [ ] **Tester les notifications push** : installer la dernière APK, se connecter à `/admin` dans l'appli, puis envoyer un message depuis le formulaire de contact (appli fermée)
- [ ] **Commentaires** : ajouter une phrase dans la page *Confidentialité* (`/admin › Pages du site`) disant que le nom, l'adresse e-mail (facultative) et le texte des commentaires sont conservés pour la modération, et que l'e-mail n'est jamais publié
- [ ] (Facultatif) Fournir une **image de marque haute définition** (le logo fait 280 px) pour l'aperçu de partage

## 4. À faire par moi (Claude), quand le propriétaire le demande

- [ ] **Newsletter** : le code est prêt (inscription, confirmation, désinscription) ; il s'active tout seul au prochain déploiement quand un domaine est vérifié chez Resend. Reste à prévoir l'envoi des numéros.

## 5. Décisions du propriétaire (à ne pas remettre en cause)

- Base de données **Neon**, branche `main` = production ; hébergement **Vercel** relié à GitHub (`main` = déploiement)
- **Resend** pour les e-mails (pas Brevo) ; authentification maison ; anti-spam par piège + délai
- Identité visuelle figée : **marine, orange, cyan** ; **Playfair Display + Inter** ; logo. La composition du site a été refaite le 10 nov.
- Aucune fausse donnée : sans contenu réel, un état vide honnête s'affiche
- Une fonction n'est présentée comme active que si elle l'est vraiment

## 6. Qualité

- Tests automatiques : **36 tests API** (dont push et HNet TV), 7 tests de l'application, régie vérifiée dans un navigateur ; vérifications navigateur (`e2e`, `roles`, `catalog`, `search`, `contact`, `pagination`) toutes passées (+ `seo` : 23 vérifications du HTML généré) et **495 vérifications navigateur** (ordinateur + mobile), tous passés au dernier changement
- La construction du site échoue si une phrase de l'interface n'a pas de traduction anglaise
- Base de production : migrations **0001 à 0012** appliquées (0012 le 23 déc., après la branche de secours `secours-avant-0012-hnet-tv` ; l'ancienne `secours-avant-migration-0003` a été supprimée avec l'accord du propriétaire, la limite Neon étant atteinte) ; branches de secours Neon conservées avant les migrations 0006 et 0007

## 7. Journal des modifications (le plus récent en haut)

- **26 déc. 2026 — Signal « En direct ».** Le propriétaire préfère YouTube Live à LiveKit (guide reçu, non appliqué : aucun serveur ni coût ajouté). Lien « En direct » dans le menu du site (`/api/tv?r=live`).
- **26 déc. 2026 — Mux à la place de Cloudflare.** Le téléphone diffuse avec Larix (Mux ne reçoit pas le direct d'un navigateur) ; Mux enregistre pour le Replay. Cloudflare et la caméra dans l'administration sont retirés. Aucune migration ; clé de diffusion jamais enregistrée.
- **26 déc. 2026 — Direct depuis le téléphone.** Cloudflare Stream (WebRTC), formats 16:9 et 9:16, Replay envoyé par le téléphone (Cloudflare n'enregistre pas les directs lancés d'un navigateur). Caméra et micro autorisés sur `/admin` seulement. Aucune migration ; adresse de diffusion jamais enregistrée.
- **26 déc. 2026 — Icône HNet TV.** Fond blanc à bords arrondis (icône adaptative Android, iOS, page `/tv`). Dans l'application Android après la prochaine compilation.

- **25 déc. 2026 — Version 1.0.1 de l'application** (nouveau logo) : APK compilé ici et livré (universel 32 + 64 bits, même clé de signature) ; pas encore essayé sur un appareil.

- **24 déc. 2026 — Logo HNet TV.** « Media » retiré du logo de la chaîne (le logo du site ne change pas) ; page `/tv`, application et bannière Android TV mises à jour. APK à recompiler sur demande.

- **24 déc. 2026 — HNet TV sur tous les appareils.** Page publique `/tv` (dossier `tv-web/`, lecteur HLS `hls.js` 1.7.5 copié dans le dépôt), sa propre CSP dans `vercel.json`, test `test/browser/tvweb.js`.

- **23 déc. 2026 — HNet TV, APK 1.0.0.** Universel (ARM 32 + 64 bits, Android 7 et plus), signé avec la clé du propriétaire (hors dépôt). La vidéo Facebook démarre sans appui.

- **23 déc. 2026 — HNet TV, interface.** Fond blanc partout (le logo, à lettres blanches, est posé sur une pastille marine), menu en « dock », onglet Guide retiré, l'application revient sur le direct à chaque ouverture.

- **23 déc. 2026 — HNet TV, base de données.** Migration 0012 appliquée en production après branche de secours Neon.

- **23 déc. 2026 — HNet TV.** Migration 0012 (tables `tv_*`, permission `tv.manage`, chaîne « HNet TV » vide), API `/api/tv`, régie dans `/admin`, application Flutter `tv/app`, serveur de direct facultatif pour OBS. APK non compilé.

- **23 déc. 2026 — Application** : interrupteur « Verrouillage de l'application » dans « Mon compte » (visible seulement dans l'app Android) ; APK désormais compilée dans la session Claude. Mise à jour `sanitize-html` non fusionnée : tous les aperçus Vercel échouent, elle ne peut pas y être validée.

- **23 déc. 2026 — Newsletter préparée** : pages de confirmation et de désinscription (FR/EN) ; formulaire masqué tant qu'aucun domaine d'envoi n'est vérifié.

- **23 déc. 2026 — Champs anglais** pour les fiches d'équipe, les partenaires et les offres d'emploi (facultatifs dans `/admin` ; vide = texte français). Migration 0011 (ajout de colonnes), appliquée après une branche de secours Neon.

- **23 déc. 2026 — Adresses anglaises des rubriques** : `/en/politics`, `/en/world`, `/en/economy`, `/en/health` (les anciennes adresses redirigent).

- **23 déc. 2026 — Style des pages Recherche, Équipe, Carrières.** Feuille `assets/pages.css` (couleurs et polices du site) : champ de recherche mis en avant, vignettes des résultats avec la photo de l'article, cartes d'équipe avec photo ou initiale, offres avec étiquettes et bouton « Postuler ». Vérifié sur mobile et ordinateur, sans erreur CSP.

- **23 déc. 2026 — Sécurité en production.** Fusion de `security-hardening` dans `main` (CSP et anti-clickjacking sur le site public, `security.txt`, journal de sécurité, assainissement HTML renforcé, `/api/health` réduit, détecteur de secrets). Tests : 29 API, 404 vérifications navigateur.

- **26 nov. 2026 — SEO et aperçus de liens.** `seoMeta()` (build.js) centralise robots, canonical, hreflang, Open Graph (type `article` + `article:*`, image : adresse https absolue, type, largeur/hauteur, texte alternatif) et carte X, dans le HTML initial. Rubriques/auteurs/tags vides et recherche : `noindex` et hors plan du site ; plan du site avec images ; `robots.txt` (admin et API bloqués, `/media/` et `/assets/` autorisés) ; RSS enrichi ; partage = adresse canonique + bouton « Partager » natif + Telegram ; envoi d'image : JPEG pour les photos opaques (compatible WhatsApp/LinkedIn), WebP seulement si transparence ; `/.well-known/assetlinks.json` (paquet `com.hnetmedia.hnet_admin`, empreinte SHA-256 de `signing/debug.keystore`). Test : `test/browser/seo.js`. **Limites** : les images déjà téléversées restent en WebP ; pas d'image d'aperçu générée par article (l'image principale obligatoire sert d'aperçu) ; aperçus non testés sur les vrais réseaux. App : branche `seo-links` du dépôt de l'app (non compilée, GitHub Actions bloqué).

| Date | Modification |
|---|---|
| 25 nov. | **Audit de sécurité** (demande du propriétaire) : correctifs sur la branche `security-hardening` (non fusionnée, déploiement en attente d'accord) — CSP publique, injection CSS, assainissement renforcé, journal de sécurité, `/api/health` réduit, détecteur de secrets, Dependabot ; voir § 8 |
| 13 nov. | **Images du texte réglables** (onglet « Image » du ruban, qui s'ouvre quand on touche une image) : taille Petite (⅓) / Moyenne (½) / Grande (¾) / Pleine largeur ; position À gauche / Centrée / À droite (le texte entoure l'image sur ordinateur) ; Monter / Descendre d'un bloc (glisser-déposer possible à la souris) ; Modifier ; Supprimer. Classes `fig-s/m/l`, `fig-left/right` acceptées par le serveur, toute autre classe retirée. Sur téléphone les images sont un peu plus larges et ne flottent pas. **Ajout d'images de tout format jusqu'à 20 Mo** : JPEG, PNG, WebP, GIF, BMP, AVIF (et HEIC si l'appareil sait le lire) ; l'appareil réduit à 1 600 px et ré-encode en WebP/JPEG léger (< 1,9 Mo) ; plusieurs méthodes de lecture, dont une pour les WebView Android anciens qui échouaient (« impossible de lire cette image ») ; SVG refusé (sécurité) ; messages d'erreur précis |
| 13 nov. | **Image principale obligatoire** (demande du propriétaire) : impossible de soumettre à l'approbation, de publier ou de programmer un article sans elle (l'éditeur le dit et ouvre le volet ; le serveur refuse aussi ; un article programmé sans image n'est pas publié automatiquement). **Plus de logo en haut de la page article** : l'en-tête est l'image de l'article (sans image, pas d'en-tête : les anciens articles restent publiés tels quels). **Aperçu des liens** (`og:image`, `twitter:image`) = image principale de l'article, avant l'image SEO manuelle |
| 12 nov. | Admin : réception d'un contenu partagé (`window.onAppShare`) → brouillon (texte, lien, photo) ; nouveau test navigateur `test/browser/share.js` (13 vérifications) |
| 12 nov. | **Interligne 1,20** sur tout le site (public, admin, éditeur, articles publiés) à la demande du propriétaire : toute valeur supérieure à 1,20 dans `style.css`, `article-body.css`, `article.css`, `comments.css`, `admin.css` et `admin.js` est ramenée à 1,20 ; les titres et pastilles déjà plus serrés (1 à 1,18) sont conservés |
| 12 nov. | **Page article refaite** (demande du propriétaire, modèle fourni : mise en page seulement, couleurs et polices inchangées) : photo pleine largeur avec retour, feuille blanche aux coins arrondis qui la chevauche, pastille de rubrique, titre Playfair, ligne d'auteur (photo, nom, date, temps de lecture), barre d'actions flottante (commentaires avec compteur réel, WhatsApp, Facebook, X, copier le lien). Aucune donnée inventée (pas de « J'aime », ni de compteur de lectures, ni de « Suivre »). Nouvelle feuille `assets/article.css` ; `style.css` intact |
| 12 nov. | Éditeur : interligne simple (1). Notifications « article publié / sponsorisé » : le lien ouvre l'article **dans l'admin** (la page publique n'existe qu'après la reconstruction du site, d'où un 404 si on touchait la notification trop tôt) |
| 12 nov. | Admin : compléments pour WebView ancien (`Array.at/findLast`, `Object.hasOwn`, `replaceAll`…) avant l'éditeur ; toute erreur inattendue de la page s'affiche en bandeau (diagnostic des brouillons qui ne s'ouvraient pas dans l'appli Android) |
| 12 nov. | `/api/health` expose `push` (oui/non : clé Firebase présente et lisible) pour vérifier la configuration sans rien dévoiler |
| 12 nov. | **Commentaires des lecteurs** : migration 0010 (table `comments`, permission `comment.moderate`), `/api/comments`, section sous les articles (`assets/comments.js` + `comments.css`), onglet `/admin › Commentaires`, interrupteur dans Réglages, rappels push |
| 12 nov. | Notifications pour tous les rôles : `push.notify` cible aussi des comptes précis ; « Renvoyer pour modifications » (`POST articles/:id/review-return`) ; alertes sécurité et comptes ; commercial ; programmés bloqués (une seule alerte) |
| 12 nov. | « Article à approuver » : migration 0009, `POST /api/admin/articles/:id/review`, bouton « Demander l'approbation », badge, rappel unique ; `push.notifyNewComment` prêt pour les futurs commentaires |
| 12 nov. | Notifications push pour l'appli Android : table `device_tokens` (migration 0008), `POST/DELETE /api/admin/devices`, `server/push.js` (Firebase HTTP v1), déclencheurs contact / abonné / publication, rappels dans `/api/scheduled` |
| 11 nov. | Création de ce fichier d'état |
| 10 nov. | **Version anglaise** (`/en`), rubriques modifiables, URLs propres sans `.html`, créole retiré, nettoyage des images inutilisées, image de partage, style des pages fixes et du contact |
| 10 nov. | **Refonte de l'interface publique** : accueil, en-tête, cartes, pied de page ; mesure des lectures enfin branchée |
| 10 nov. | Pages fixes modifiables depuis `/admin` ; texte du pied de page |
| 11 nov. | Règle enregistrée : chaque modification est poussée directement sur `main` (déploiement) |
| 9 nov. | Tableau de bord (2 designs), statistiques réelles, plus lus |
| 9 nov. | Favicon : symbole réel du logo |
| 8 nov. | Médias, équipe, partenaires, offres, réglages ; pagination des tags et auteurs |
| 7 nov. | Publication programmée, pagination des rubriques, `SITE_URL` |
| 6 nov. | Téléversement d'images, éditeur façon Word, contact réel, Resend, le site se construit depuis Neon |
| 5 nov. | Base Neon, espace `/admin`, sécurité, fonctions serveur |

## 8. Sécurité (audit du 25 nov. 2026 — `security-hardening` fusionnée le 23 déc. ; `security-sanitize-upgrade` à valider)

- **Fait sur `security-hardening`** : CSP + anti-clickjacking sur le site public (l'admin garde la sienne) ; plus aucun gestionnaire `onclick` ; adresse d'image encodée dans le CSS (injection CSS fermée) ; assainissement du HTML renforcé (pré-filtre, `nonTextTags` étendu, double passage) ; journal de sécurité (`server/seclog.js`, lignes `[sécu]` dans Vercel › Logs, sans secret ni IP en clair) ; `/api/health` public réduit à `ok` + `database` (le détail exige `Authorization: Bearer <CRON_SECRET>`) ; limite sur le changement de mot de passe ; IP lue dans `x-vercel-forwarded-for` ; `security.txt` ; détecteur de secrets (`npm run security:scan`, hook `.githooks/pre-commit`, workflow `.github/workflows/security.yml`) ; Dependabot ; `@neondatabase/serverless` 1.2.1. 29 tests API + toutes les suites navigateur passent ; la CSP a été vérifiée en vrai navigateur sur 9 pages.
- **`security-sanitize-upgrade`** : `sanitize-html` 2.18.2 (corrige 5 avis ; 2.13.1 en a). Testé en local ; **à vérifier sur l'aperçu Vercel avant fusion** (le module ESM `htmlparser2` 12 avait planté `/admin` sur Vercel) : `GET /api/admin/auth/session` doit répondre 401 JSON, pas 500.
- **À faire par le propriétaire** : voir le rapport de sécurité (rôle Neon à privilèges minimaux, restriction de la clé Firebase, 2FA des comptes, clé de signature de production, facturation GitHub Actions).

