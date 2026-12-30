# Service de synchronisation de Life OS

Un petit service à installer dans son propre compte Cloudflare (offre gratuite). Il garde une copie **chiffrée** des données pour que le téléphone et l'ordinateur restent à jour l'un avec l'autre.

[![Deploy to Cloudflare](https://deploy.workers.cloudflare.com/button)](https://deploy.workers.cloudflare.com/?url=https://github.com/Florian4444/life-os/tree/main/worker)

1. Cliquer sur le bouton, créer un compte Cloudflare gratuit, relier son compte GitHub, puis valider.
2. Copier l'adresse obtenue : elle se termine par `workers.dev`.
3. Dans Life OS : Réglages, « Synchronisation », « Activer la synchronisation », coller l'adresse. Le code de liaison affiché sert ensuite sur les autres appareils.

Le premier appareil réserve le service ; tout autre code est ensuite refusé. Si le code est perdu sur tous les appareils, la copie en ligne est illisible : supprimer le service dans Cloudflare et le recréer.

## Ce que voit le service

Des noms opaques, des contenus chiffrés, leur taille et l'heure des échanges. Jamais le code, ni un texte, ni une date saisie dans l'app.

| Requête | Rôle |
|---|---|
| `GET /` | dit si le service est déjà réservé |
| `POST /claim` | le premier appareil réserve le service |
| `POST /pull` | lignes changées depuis un repère |
| `POST /push` | écrit des lignes, sauf si une version plus récente existe |
| `POST /erase` | efface tout |

Essai en local : `npm install`, puis `npm run dev`.
