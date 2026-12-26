# HNet TV

La télévision de HNet Media : une application native (Flutter) pour téléphone, tablette et Android TV (iOS préparé),
pilotée depuis `/admin › HNet TV`.

## Parties
| Où | Quoi |
|---|---|
| `tv/app/` | application Flutter (`com.hnetmedia.tv`) |
| `tv-web/` | page publique `/tv` : la chaîne dans le navigateur (téléviseurs connectés, iPhone, ordinateur) |
| `api/tv.js`, `server/tv.js`, `server/tv-engine.js` | API publique et moteur de diffusion |
| `admin-app/tv.js`, `tv.css` | régie et programmation |
| `db/migrations/0012_tv.sql` | tables `tv_*`, permission `tv.manage` (administrateur, rédacteur en chef) |
| `tv/serveur-direct/` | serveur facultatif pour diffuser depuis OBS / régie sans YouTube |

## Interface de l'application (choix du propriétaire, 23 déc. 2026)
Fond blanc partout ; menu en « dock » : Direct, Replay, Actus, Réglages (pas d'onglet Guide) ; l'application s'ouvre
(et se rouvre) toujours sur le direct.

## Logo de la chaîne (choix du propriétaire, 24 déc. 2026)
HNet **sans « Media »**, suivi de « TV » en orange : `tv-web/logo.png` et `tv/app/assets/images/logo.png` (même image),
reprise dans la bannière Android TV. Le logo du site HNet Media (`assets/logo.png`) ne change pas.

## Icône (choix du propriétaire, 26 déc. 2026)
Symbole HNet sur **fond blanc à bords arrondis** (Android, iOS, page `/tv`). Les icônes du site ne changent pas.

## Comment la chaîne décide ce qui passe
1. **Régie** (« Prendre l'antenne ») ; 2. **grille** (si deux programmes se chevauchent, le dernier commencé l'emporte,
puis le premier reprend) ; 3. **playlist de remplissage** en boucle ; 4. **mire**.
Tout le monde est au même endroit de la vidéo. Les heures de la grille sont celles d'Haïti.
La durée des vidéos YouTube / Facebook est saisie à la main (nécessaire à la programmation).

## Page `/tv` (navigateur)
JavaScript ancien (vieux téléviseurs), sans dépendance sauf `hls.js` (`tv-web/vendor`, chargé seulement si le navigateur
ne lit pas le HLS). La vidéo démarre seule ; si le navigateur refuse le son, elle démarre muette avec « Activer le son ».
Sur téléviseur (reconnu à son nom) : plein écran d'office, haut/bas = chaînes, chiffres = numéro, Retour = page.
Pas encore essayée sur un vrai téléviseur. Les appareils sans navigateur (Chromecast seul, Apple TV) ne sont pas couverts.

## Essais
```bash
npm test                                  # dont test/tv.test.js (moteur + API)
node test/browser/tv.js                   # régie dans un navigateur
node test/browser/tvweb.js                # page /tv (ordinateur, mobile, téléviseur simulé)
cd tv/app && flutter analyze && flutter test
```
Captures de l'application : voir l'en-tête de `tools/captures.js`.

## APK (toujours demander au propriétaire avant)
`tv/build-apk.sh` produit un APK **universel** (ARM 32 et 64 bits). Sans clé de signature
(`HNET_KEYSTORE_PATH`, `HNET_KEYSTORE_PASSWORD`, alias `hnettv`), il est signé en « debug » : bon pour essayer, pas pour distribuer.

## Limites connues
- L'APK 1.0.1 n'a pas encore été essayé sur un appareil ou un téléviseur.
- Les lecteurs YouTube et Facebook n'ont pas pu être essayés (hôtes inaccessibles ici) ; ils exigent une vidéo publique
  et intégrable. YouTube garde son propre logo dans l'image.
- Les rappels s'affichent quand l'application est ouverte (pas encore de notification hors de l'application).
- Pas de téléversement de vidéos : on donne un lien (YouTube, Facebook, `.mp4`, `.m3u8`).

## Direct depuis le téléphone (Mux + Larix)

Le téléphone diffuse avec **Larix Broadcaster** vers **Mux** ; la régie met le signal à l'antenne.
(Mux ne reçoit pas un direct envoyé par un navigateur : pas de caméra dans l'administration.)

À faire une seule fois (propriétaire) :
1. mux.com : créer le compte et passer à l'offre payante (le direct n'est pas dans l'offre gratuite).
2. Mux → Settings → Access Tokens : jeton « Mux Video », lecture et écriture.
3. Vercel → variables d'environnement : `MUX_TOKEN_ID` et `MUX_TOKEN_SECRET`, puis redéployer.
4. Sur le téléphone : installer Larix, `/admin › HNet TV › Direct téléphone › Afficher l'adresse de diffusion`,
   ajouter une connexion dans Larix avec cette adresse (`rtmps://global-live.mux.com:443/app/<clé>`).

À chaque direct :
- Lancer la diffusion dans Larix (orientation Paysage = 16:9, Portrait = 9:16), attendre « Signal reçu »
  dans l'administration, puis « Mettre à l'antenne ».
- Signal coupé plus d'une minute : la programmation reprend seule.
- Mux enregistre chaque direct : bouton « Ajouter au Replay ».
- Les enregistrements restent stockés (et facturés) chez Mux tant qu'on ne les supprime pas dans Mux.
