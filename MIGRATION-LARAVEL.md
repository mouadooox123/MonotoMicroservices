# Migration du backend vers Laravel

La branche main et le tag spring-boot-baseline conservent la version Spring Boot.
Le portage est réalisé sur migration/laravel-react.

## Interface conservée

Le portage conserve l’interface React et ses animations. Des améliorations ciblées ajoutent
une lecture guidée des relations et une proposition unique avec un calcul explicite.
Le routage vers Laravel est configuré dans l’infrastructure.
GET /api/status identifie le backend utilisé.

## Responsabilités

- laravel-backend reçoit les fichiers, gère les sessions, les jobs, les résultats et les API.
- analysis-engine est une application Java 25 en ligne de commande, sans serveur Spring.
  Elle utilise JavaParser, SymbolSolver et JGraphT. La proposition suit les packages métier
  ou les familles de noms récurrentes, sans clustering Leiden.
- Laravel envoie du JSON sur l’entrée standard. Le moteur renvoie du NDJSON avec progression et résultat.
- Les sources téléversées sont lues sans être exécutées. Le client ne choisit aucun argument de commande ni chemin d’exécution.
- Docker utilise PostgreSQL et une queue Laravel en base.
- L’aperçu natif Windows utilise SQLite. Le PHP du poste ne dispose pas de pdo_pgsql.

Laravel 12 est choisi pour rester compatible avec PHP 8.2 installé sur le poste.

## État du portage

| Fonction | État |
|---|---|
| Import Java et ZIP, limites et contrôle des archives | Disponible |
| Sessions, cache et suppression du dépôt temporaire | Disponible |
| Job Laravel et SSE avec reprise | Disponible |
| Rapport, graphe et lecture des sources | Disponible |
| Proposition unique, cohésion structurelle, couplage, déplacements et panne simulée | Disponible |
| Archi local, références, débat et soutenance | Disponible |
| Animations et visite React | Sources conservées, mêmes contrats API |
| Archi génératif et recherche vectorielle côté Laravel | À porter |
| Export et compilation isolée orchestrés par Laravel | À porter |

L’export répond explicitement avec le statut 501 en attendant son portage.
Le statut d’Archi précise que le mode génératif reste à porter.
La version sauvegardée conserve ces fonctions.

## Construire le moteur

Utiliser le JDK 25.

    mvn -B -ntp -f analysis-engine/pom.xml verify

Le JAR est produit dans analysis-engine/target/analysis-engine.jar.
Les tests d’analyse, d’archive et de partition vérifient aussi le calcul de l’indice.

## Proposition unique et calcul explicable

Les packages métier guident le regroupement. Si les dossiers ne reflètent que des couches
techniques, les familles de noms répétées servent d’indices. Les types d’un même fichier
restent ensemble. Les noms ne prouvent pas les frontières métier, qui restent à confirmer.

Soit Li le nombre de relations internes, Le le nombre de relations externes et Lt = Li + Le.

- Cohésion structurelle simplifiée H = Li / Lt.
- Couplage K = Le / Lt.
- Indice sur 100 = 100 × H = 100 × (1 − K).

Ces deux parts sont complémentaires. Les combiner une seconde fois ne fournit pas deux
critères indépendants. La cohésion mesurée est un proxy structurel, pas une mesure de la
cohérence métier ni une densité de graphe. Les relations sont celles du code, hors contenance,
sans pondération par type de relation. Des sites sources différents restent distincts.
Les compteurs bruts et le calcul numérique sont affichés. Les cycles, les appels traversants
et les entités partagées sont présentés séparément et ne sont pas déduits de l’indice.
La modularité reste une métrique du tableau détaillé et n’entre plus dans cet indice.

Sans relation ou avec moins de deux unités, l’indice est indisponible. Il ne faut pas donner
100/100 à une fusion dans un seul service. Plus généralement, fusionner des services peut
augmenter la part de liens internes : cet indice ne démontre pas un découpage optimal.

Le script infrastructure/migration/extract-engine.py documente l’extraction initiale.
Il remplace les annotations et exceptions de transport Spring par du Java standard.
Examiner les différences avant toute nouvelle extraction, car elle écraserait les adaptations du moteur.

## Aperçu natif Windows

Installer les dépendances Laravel depuis laravel-backend.

    composer install

Si .env n’existe pas, le copier depuis .env.example puis générer une seule fois la clé locale.

    php artisan key:generate

Si frontend/dist est absent ou ancien, construire les sources React existantes.
Depuis frontend, préparer les exemples puis construire.

    npm run demo
    npm run build

Depuis la racine, lancer l’aperçu avec le Java 25 du poste.

    powershell.exe -NoProfile -ExecutionPolicy Bypass -File infrastructure/migration/start-local.ps1 -JavaBin "chemin\vers\jdk25\bin\java.exe"

Ouvrir http://127.0.0.1:8088/?demo=archi.
Les processus et journaux sont enregistrés dans .local/migration.
Arrêter les processus de cet aperçu avant de démarrer Docker sur le même port.

## Docker avec PostgreSQL

Le fichier .env de Laravel doit contenir la clé locale. Il est exclu de Git et du contexte Docker.

    docker compose -f compose.laravel.yml up --build -d

La base et les volumes sont distincts de la version Spring Boot.
L’interface utilise le Dockerfile React existant.
Une configuration Caddy extérieure au frontend dirige les API vers Laravel.
Le scheduler supprime les analyses expirées toutes les heures.

## Vérifier les contrats

Depuis laravel-backend, exécuter les tests PHP.

    php artisan test

Depuis la racine, avec l’aperçu démarré, réutiliser les scripts existants.

    node frontend/scripts/smoke.mjs http://127.0.0.1:8088
    node frontend/scripts/check-proposals.mjs http://127.0.0.1:8088
    node frontend/scripts/check-archi.mjs http://127.0.0.1:8088
    node infrastructure/migration/check-ui.cjs

Le dernier test contrôle la proposition unique, l’affichage de la formule, les sources,
les animations, Archi et l’absence de débordement sur mobile.
Les tests d’export seront réintégrés lorsque cette partie sera portée.
