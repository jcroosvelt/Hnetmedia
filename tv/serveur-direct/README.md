# Direct depuis OBS ou une régie

Vercel ne sait pas recevoir de vidéo. Trois façons de passer en direct :

| Source | Ce qu'il faut | Coût |
|---|---|---|
| **YouTube Live** (OBS, régie ou téléphone → YouTube) | coller le lien du direct dans la Bibliothèque, cocher « Direct » | gratuit |
| **Facebook Live** | coller le lien de la vidéo **publique**, cocher « Direct » | gratuit |
| **Votre serveur** (OBS / régie → HNet TV, sans YouTube) | ce dossier, sur un petit serveur avec un nom de domaine | serveur + domaine |

Un service du commerce (Cloudflare Stream, Mux, Restream…) qui fournit une adresse `.m3u8` marche aussi.

## Installer votre serveur
1. Serveur Linux avec Docker, nom de domaine pointé dessus, ports 80, 443, 1935 (TCP) et 8890 (UDP) ouverts.
2. `DOMAINE=direct.exemple.com MOT_DE_PASSE_REGIE='un-long-mot-de-passe' docker compose up -d`
3. **OBS** → Paramètres → Flux → Service « Personnalisé » :
   - Serveur : `rtmp://direct.exemple.com/live`
   - Clé de stream : `hnet?user=hnet&pass=VOTRE_MOT_DE_PASSE`
4. **Régie** (ATEM, vMix, encodeur) : même adresse RTMP, ou SRT
   `srt://direct.exemple.com:8890?streamid=publish:live/hnet:hnet:VOTRE_MOT_DE_PASSE`
5. Dans `/admin › HNet TV › Bibliothèque` : lien `https://direct.exemple.com/live/hnet/index.m3u8`, case « Direct ».
6. Démarrer le flux dans OBS, puis « Prendre l'antenne » en régie.

La clé de diffusion n'est **jamais** enregistrée dans le site ni dans l'application.

Vérifié en local (MediaMTX 1.19.0) : envoi RTMP simulé avec ffmpeg, lecture HLS (H.264 + AAC), mauvais mot de passe
refusé. **Non vérifié** : un vrai serveur en ligne, HTTPS par Caddy, SRT, une vraie régie.
