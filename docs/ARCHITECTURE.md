# Life OS · architecture, structure et plan de développement

Ce document répond aux cinq points de méthode demandés avant le développement, puis décrit ce qui a été livré en V1.

---

## 1. Architecture technique retenue

### Le choix : une application web « local-first »

| Critère | Décision | Pourquoi |
|---|---|---|
| Type d'application | **SPA installable (PWA)**, sans serveur | Une seule base de code pour ordinateur, tablette et smartphone ; installable sur l'écran d'accueil ; fonctionne hors ligne. |
| Interface | **React 19 + TypeScript strict**, Vite | Écosystème mûr, typage de bout en bout, build en moins d'une seconde. |
| Données | **IndexedDB via Dexie 4**, requêtes réactives (`useLiveQuery`) | Les écrans se mettent à jour d'eux-mêmes après chaque écriture ; transactions atomiques ; rien ne quitte l'appareil, sauf copie chiffrée si la synchronisation est activée. |
| Graphiques | **SVG maison** (`src/components/charts.tsx`) | Contrôle total du rendu (marques fines, infobulles, vue tableau), aucun poids de bibliothèque, palette validée pour le daltonisme. |
| Glisser-déposer | **dnd-kit** | Souris, tactile **et clavier** (accessibilité). |
| Dates | **date-fns** + locale `fr` | Semaine ISO (lundi), formats français. |
| Style | **CSS natif à variables** (un design system dans `src/styles/app.css`) | Thèmes sombre et clair sélectionnés (pas une inversion automatique), zéro dépendance. Le thème Sapin et laiton tient à part, dans `src/styles/sapin.css`. |

### Pourquoi pas un backend dès la V1 ?

Un backend (comptes, base distante, synchronisation) apporte la synchronisation multi-appareils mais aussi : hébergement à payer, authentification à sécuriser, données intimes (journal, santé) stockées chez un tiers. Pour un usage personnel, **le local-first donne la meilleure confidentialité et la meilleure réactivité**, et l'export/import JSON couvre la sauvegarde. La synchronisation chiffrée de bout en bout, facultative, s'est ajoutée ensuite sans changer le modèle de données (voir plus bas).

### Fiabilité des données

- **Une seule porte d'écriture** : `src/db/repo.ts`. Horodatage, cohérence (ex. supprimer un objectif détache ses tâches) et journal d'historique au même endroit.
- **Transactions** pour toute opération multi-tables (import, suppression en cascade, données d'exemple).
- **Stockage persistant** demandé au navigateur (`navigator.storage.persist()`), pour qu'il n'efface pas la base en cas de manque d'espace.
- **Sauvegarde JSON versionnée** (`format`, `version`) et **restauration validée** avant toute écriture (tout ou rien).
- **Aucune valeur inventée** : une statistique sans donnée vaut « – », jamais 0.
- **Rappel de sauvegarde** discret sur le tableau de bord si la dernière date de plus de 7 jours (jamais sur une base vide ni sur les données d'exemple).
- **Tests** : plus de 100 tests unitaires sur la logique (séries, taux, planification, prochaine action, grille du tableau de bord, saisie des heures, sauvegarde, coach, amorces du journal, échéances, humeur du jour, point du jour, pays et villes visités, anniversaires, globe, cartes des projets, tableaux, lecture et disposition des schémas, synchronisation entre plusieurs appareils simulés) et un parcours de bout en bout dans Chromium.

---

## 2. Structure de l'application

```
life-os/
├── index.html                 CSP stricte : aucune ressource tierce, hors service de synchronisation
├── public/                    manifeste PWA, icône, service worker (hors ligne)
├── src/
│   ├── main.tsx / App.tsx      routes, thème, raccourcis, verrouillage, rappels
│   ├── db/
│   │   ├── schema.ts           modèle de données typé
│   │   ├── db.ts               base Dexie (versionnée, migrations)
│   │   ├── repo.ts             toutes les écritures + historique
│   │   ├── backup.ts           export / import / CSV / effacement
│   │   └── demo.ts             données d'exemple (à la demande, signalées)
│   ├── lib/                    logique pure, testée
│   │   ├── habits.ts           échéances, séries, record, taux
│   │   ├── planner.ts          créneaux libres, organisation de la journée
│   │   ├── stats.ts            scores, régularité, analyses par domaine
│   │   ├── coach.ts            recommandations, bilan, organisation de la semaine
│   │   ├── journal.ts          amorces d'écriture tirées de la journée
│   │   ├── docs.ts             documents : blocs, tableaux, lecture d'un contenu Notion ou Mermaid
│   │   ├── diagram.ts          disposition automatique d'un schéma (moteur ELK, chargé au premier schéma affiché)
│   │   ├── checkin.ts          ce qui reste à noter dans la journée
│   │   ├── mood.ts             humeur du jour, commune à Santé et au Journal
│   │   ├── countries.ts        197 pays et 39 territoires, décompte par continent
│   │   ├── world-map.ts        carte du monde en pixels (générée par scripts/build-world.mjs)
│   │   ├── globe.ts            de la carte à la sphère et retour, points des terres, rotation
│   │   ├── deck.ts             cartes en éventail des projets, réduction des photos
│   │   ├── birthdays.ts        anniversaires : dates de l'année, âge, prochains
│   │   ├── search.ts           recherche globale
│   │   ├── notifications.ts    rappels locaux
│   │   ├── security.ts         code PBKDF2, stockage persistant
│   │   └── settings.ts         préférences et widgets
│   ├── sync/                   synchronisation facultative
│   │   ├── merge.ts            fusion de deux versions à partir de la dernière version commune
│   │   ├── crypto.ts           code de liaison, clés, chiffrement
│   │   ├── engine.ts           un tour : recevoir, fusionner, comparer, envoyer
│   │   ├── manager.ts          quand synchroniser, relier, arrêter
│   │   └── store.ts            suivi, dans une base séparée
│   ├── components/             design system, graphiques, éditeurs, mise en page
│   │   ├── Globe.tsx           globe de verre en points, dessiné sur un canevas ; une tour par pays autour
│   │   ├── WorldMap.tsx        la même carte à plat : clic, glisser, zoom, pincement
│   │   ├── Timeline.tsx        planning horaire d'une journée
│   │   ├── DocTable.tsx        tableau modifiable
│   │   ├── DocDiagram.tsx      schéma modifiable
│   │   ├── measures.tsx        mesures du jour, communes au Point du jour et à Santé
│   │   ├── controls.tsx        liste, date, heure, nombre, curseur, interrupteur (clavier compris)
│   │   └── icons.tsx           icônes d'humeur, d'énergie, de priorité ; emoji d'habitude → icône (la base garde l'emoji)
│   ├── widgets/                widgets du tableau de bord
│   └── pages/                  un fichier par module
├── worker/                     service de synchronisation à installer chez Cloudflare
└── tests/                      tests unitaires (Vitest + IndexedDB simulée)
```

### Synchronisation

- **Facultative.** Sans elle, aucun échange réseau. Le service (`worker/`) appartient à l'utilisateur et ne reçoit que du chiffré (AES-GCM ; clés dérivées d'un code de 120 bits qui reste sur les appareils).
- **Aucune écriture de l'app n'a changé** : les modifications locales se trouvent en comparant la base à la dernière version commune, gardée dans une base à part (`life-os-sync`). Le modèle de données et les sauvegardes sont intacts.
- **Fusion champ par champ**, blocs, étapes et cases compris. Deux textes longs modifiés des deux côtés sont gardés l'un à la suite de l'autre. Une modification l'emporte sur une suppression.
- **Garde-fous** : si beaucoup de données disparaissent d'un appareil, rien n'est supprimé ailleurs sans réponse ; « Tout effacer » détache d'abord l'appareil ; jamais de synchronisation des données d'exemple ; rien n'est modifié pendant une saisie.
- **Propres à chaque appareil** : thème, rappels, code de verrouillage, date de sauvegarde.

### Modèle de données

| Table | Contenu | Clé |
|---|---|---|
| `tasks` | tâches **et** événements importants (date, heure, durée, priorité, domaine, objectif lié, rappel) | id |
| `goals` | objectifs (horizon jour/semaine/mois/année, perso/pro, étapes, échéance, prioritaire) | id |
| `habits` / `habitLogs` | habitudes (quotidienne, jours fixes, n fois par semaine) et coches datées | id / `habitId\|date` |
| `health` | une saisie par jour : sommeil, qualité, activité, énergie, humeur, qualité des repas (`waterGlasses`, ancienne saisie de l'eau, reste conservé et exporté) | date |
| `timeLogs` | temps consacré par domaine de vie | id |
| `books`, `learnings`, `skills` | lectures, formations, compétences (avec historique de niveau) | id |
| `notes` | notes, idées, réflexions (étiquettes, épinglage) | id |
| `journal` | une page par jour : texte libre + réussites, leçons, gratitude, priorité de demain ; l'humeur se note désormais dans `health`, les anciennes (`mood`) restent lues pour les jours où `health` n'en a pas | date |
| `reviews` | bilans hebdomadaires | lundi de la semaine |
| `history` | journal de toutes les actions (créations, réalisations, suppressions) | auto |
| `settings` | préférences, disposition des widgets, verrouillage ; pays visités (clé `travel`) ; une ville visitée par ligne (clés `city:…`) ; un document par ligne (clés `doc:…`) ; un anniversaire par ligne (clés `birthday:…`) | clé |

Sept **domaines de vie** transverses (Personnel, Projets, Activités sportives, Apprentissage, Relations, Formalités, Travaux) relient tâches, objectifs, habitudes et temps : c'est ce qui permet l'analyse « progrès par domaine ».

---

## 3. Pages et interactions

| Page | Contenu | Interactions clés |
|---|---|---|
| **Tableau de bord** | bloc « Votre journée » (prochaine action, avancement, énergie), tâches du jour, habitudes du jour, objectifs prioritaires, sommeil/repas, progression hebdomadaire, compteur de régularité, événements, journal rapide, coach | cocher sans quitter la page ; **mode Personnaliser** : un plan de la grille où l'on déplace et masque les cartes, enregistré automatiquement ; trois tailles de cartes réparties en rangées toujours pleines (`packWidgets`) ; sur mobile, seules les deux premières cartes sont dépliées |
| **Point du jour** | l'unique écran de la journée. Dans l'ordre : sommeil, énergie, humeur, qualité des repas et activité ; habitudes ; quelques mots ; tâches à faire ; planning horaire ; suggestions ; tâches à planifier | ajout rapide (Entrée), **réordonner par glisser-déposer** (souris, tactile, clavier), reporter à demain, **organisation automatique** dans les créneaux libres, report des retards ; la saisie est facultative et enregistrée au fur et à mesure dans `health`, `habitLogs` et `journal` ; navigation de jour en jour : un jour passé se corrige, un jour à venir se prépare (sans saisie) ; le tableau de bord rappelle ce qui n'est pas encore noté ; l'ancienne adresse `/today` y mène |
| **Calendrier** | mois complet : événements, anniversaires, avancement des tâches, score du jour, pages de journal, légende, événements du mois | sélection d'un jour → détail, ajout, accès au planning et au journal |
| **Anniversaires** | les proches, du prochain anniversaire au plus lointain, un bloc par mois ; âge et jours restants ; note facultative | année de naissance facultative ; ils reviennent chaque année dans le calendrier (un 29 février se fête le 28 les années ordinaires) et dans « Événements à venir » ; suppression annulable |
| **Objectifs** | chiffres clés, filtres (derrière un bouton sur smartphone), cartes avec avancement, échéance et prochaine étape, réussites | déplier une carte pour ses étapes et ses actions, étapes cochables, avancement manuel sans étapes, épingler, atteindre, archiver, réactiver |
| **Habitudes** | habitudes du jour, une ligne par habitude (semaine en cours, série, record, taux 30 j), **calendrier de régularité sur 26 semaines**, classement | cocher aujourd'hui ou corriger un jour passé, archiver sans perdre l'historique |
| **Santé & énergie** | saisie du jour (sommeil, qualité, énergie, humeur, qualité des repas, activité, note), temps consacré, évolution 7/30/90 jours, dont le graphique « Humeur et énergie » | enregistrement automatique, objectifs en lignes de référence, vue tableau de chaque graphique |
| **Développement** | vue d'ensemble (en cours, objectifs liés, compétences, dernières réflexions), puis livres, formations, compétences (niveau actuel/visé), réflexions et bilans | progression de lecture, notes, historique de niveau |
| **Journal** | page du jour (texte libre, amorces, 4 questions, humeur partagée avec Santé et lien vers son historique, note), historique avec recherche, notes et idées | enregistrement automatique (aussitôt si l'on change de jour ou de page), recherche plein texte, épinglage, étiquettes |
| **Projets IA** | une carte par document, en éventail, avec photo facultative | glisser, flèches ou clavier pour faire défiler ; la carte de face ouvre son document ; photo réduite et enregistrée à part, annulable |
| **Documents** | pages faites de blocs : titre, texte, tableau, schéma à cases reliées ; recherche | cases modifiables sur place, jusqu'à trois colonnes dans la largeur d'un téléphone, collage depuis un tableur, tri, export CSV ; les cases d'un schéma se placent seules, on les relie en les touchant ; le schéma tient dans la largeur de l'écran ; légende commune aux schémas d'un document ; « Coller depuis Notion » reconnaît tableaux et schémas Mermaid ; suppressions annulables |
| **Voyages** | globe en points (ou carte à plat, d'un bouton), une tour par pays autour, allumée s'il est visité, pays visités, part du monde, encadré à droite avec les villes visitées sous chaque pays, liste par continent | à la souris, un clic coche un pays ; au doigt, un appui le choisit et un bouton confirme ; glisser pour tourner, pincer, vue par continent ; rotation lente au repos, coupée si l'appareil demande moins de mouvement ; liste cochable au clavier ; annulable |
| **Statistiques** | régularité, taux de réalisation, habitudes les plus suivies, évolution quotidienne/hebdomadaire/mensuelle, répartition du temps, progrès par domaine | un filtre de période pour toute la page, infobulles au survol et au clavier, **vue tableau** |
| **Coach** | conseils, bilan de la semaine, organisation de la semaine, questions de réflexion | chaque conseil cite ses chiffres ; propositions appliquées en un clic, annulables |
| **Historique** | toutes les actions, groupées par jour | filtres et recherche |
| **Réglages** | profil, thème, journée type, objectifs santé, notifications, code de verrouillage, stockage, export/import | |

Transverses : **recherche globale et palette de commandes** (`⌘K` / `Ctrl+K` ou `/`), **ajout rapide** (`N`), navigation latérale (ordinateur), barre réduite avec logo et libellés courts (tablette), barre d'onglets (smartphone).

---

## 4. Fonctionnalités nécessitant une API ou un service externe

| Fonctionnalité | Besoin externe | V1 (livrée) | Plus tard |
|---|---|---|---|
| **Coach IA** conversationnel | Un modèle de langage (API Claude d'Anthropic, par exemple) | Coach **local à règles transparentes** : il analyse vos données réelles, cite ses chiffres, n'invente rien | Phase 2 : API Claude **via un petit serveur relais** (la clé ne doit jamais être dans le navigateur), envoi d'un résumé minimal et explicite, avec consentement |
| Notifications application fermée | Service de push web (VAPID) + serveur | Rappels locaux tant que l'app est ouverte ou installée | Phase 3 : Web Push |
| Synchronisation multi-appareils | Stockage distant | Synchronisation **chiffrée de bout en bout**, facultative, dans l'espace Cloudflare de l'utilisateur | – |
| Sommeil, pas, activité automatiques | Apple Santé (HealthKit), Google Health Connect, Fitbit, Garmin, Oura… | Saisie manuelle (demandée en V1) | Phase 4 : import de fichiers d'export, puis connecteurs (HealthKit exige une app native) |
| Calendrier externe | Google Calendar / Microsoft Graph (OAuth) | Calendrier interne | Phase 3 : import iCal (.ics) sans compte, puis OAuth |
| Couvertures et métadonnées de livres | Open Library / Google Books | Saisie manuelle | Phase 2 (API gratuite, sans clé) |

Tout le reste (planification, séries, statistiques, recherche, export, verrouillage) fonctionne **sans aucun service externe**.

---

## 5. Plan de développement par étapes

### Phase 1 · V1 fonctionnelle — **livrée**
Les 8 modules, le tableau de bord personnalisable, calendrier, recherche globale, historique, export JSON/CSV et restauration, rappels locaux, code de verrouillage, thèmes sombre, clair et sapin, responsive, PWA hors ligne, tests.

### Phase 2 · Profondeur et IA (2 à 3 semaines)
- Coach IA conversationnel (API Claude via relais serveur, consentement explicite, résumé de données minimal).
- Chiffrement des données au repos (clé dérivée du code, AES-GCM).
- Tâches récurrentes ; sous-tâches ; glisser une tâche directement sur le planning horaire.
- Domaines de vie personnalisables (nom, couleur, icône).
- Métadonnées de livres (Open Library).

### Phase 3 · Multi-appareils (3 à 4 semaines)
- Synchronisation chiffrée de bout en bout : **livrée** (sans compte Life OS).
- Notifications push application fermée.
- Import iCal, puis Google / Outlook Calendar.

### Phase 4 · Données automatiques
- Import des exports Apple Santé / Google Fit ; connecteurs Oura, Fitbit, Garmin.
- Application mobile native (Capacitor ou React Native) si l'intégration HealthKit est souhaitée.

---

## Sécurité : ce que la V1 garantit, et ce qu'elle ne garantit pas

**Garanti**
- Aucune donnée envoyée : pas de serveur, pas de traceur, pas de police ou script tiers (Content-Security-Policy `connect-src 'self'`).
- Code de verrouillage dérivé par PBKDF2-SHA-256 (210 000 itérations, sel aléatoire), comparaison à temps constant, verrouillage automatique après inactivité.
- Contenus saisis affichés comme texte (React), jamais interprétés comme HTML.

**Pas encore**
- Le code protège l'accès à l'interface ; **il ne chiffre pas la base**. Une personne ayant accès à votre session de navigateur et aux outils de développement pourrait lire IndexedDB. Le chiffrement au repos est la première tâche de la phase 2.
- Effacer les données du navigateur efface Life OS : **exportez régulièrement** (Réglages › Données ; un rappel s'affiche après 7 jours sans sauvegarde).
