# NeonSplit

NeonSplit analyse les sources Java d’un monolithe Spring Boot pour préparer
son découpage. La version actuelle utilise React, Laravel, un moteur d’analyse
Java et PostgreSQL. Elle propose un graphe, une proposition de découpage,
des indicateurs de cohésion structurelle et de couplage, et un assistant local.

Le [guide Laravel](MIGRATION-LARAVEL.md) décrit le fonctionnement et les limites
du portage. La version Spring Boot précédente reste disponible au tag
`spring-boot-baseline`.

## Démarrer

Avec Docker Desktop en mode conteneurs Linux ou Docker Engine avec Compose v2 :

Préparer `laravel-backend/.env` et sa clé locale comme indiqué dans le guide Laravel.
Ce fichier n’est pas publié dans Git.

```sh
docker compose -f compose.laravel.yml up --build -d
```

Ouvrir [NeonSplit sur localhost](http://127.0.0.1:8088). Le port écoute seulement
sur la boucle locale. Le fichier `compose.laravel.yml` définit les services actifs.

## Essayer l’import

1. Cliquer sur **Monolithe e-commerce**. Le ZIP d’exemple est envoyé et l’analyse
   progresse en direct. Ouvrir **Types et méthodes** pour voir les lignes
   et les cibles d’appels retrouvées.
2. Relancer **Monolithe e-commerce** dans la même session. Le rapport affiche
   **Rapport réutilisé**.
3. Choisir **Fichier Java seul** pour voir ce que l’analyse peut conclure à
   partir de `Pricing.java` et les informations qui exigent le projet complet.
4. Pour un essai manuel, glisser un `.java` UTF-8 ou un ZIP Maven dans la zone
   de dépôt. Pour un projet Maven, inclure `pom.xml` et les dossiers
   `src/main/java` des modules utiles.

Après l’analyse, ouvrir **Rayon X** pour explorer les packages et les classes,
puis sélectionner un élément et **Voir le code** pour consulter sa source.
Ouvrir **Proposition** pour examiner le regroupement par domaines métier et
son calcul. La cohésion structurelle simplifiée est la part des relations internes,
le couplage est la part des relations externes. Les deux parts se complètent.
La formule, ses limites et les compteurs sont affichés. La lecture guidée du
rayon X permet d’examiner une relation à la fois, avec sa preuve dans les sources.
Rejouer ensuite l’animation du découpage.
La page **Métriques** permet de sélectionner une mesure et de consulter ses
contributeurs. L’export reste à porter vers Laravel. La vue 3D, la simulation de panne et
le curseur de migration sont disponibles dans les vues d’architecture.

Les sources déposées sont lues sans exécution. La phase 1 résout les appels
à partir des sources et du JDK disponible. Les dépendances Maven externes,
les sources générées et les comportements à l’exécution demandent des
informations supplémentaires. Les diagnostics signalent les fichiers dont
la syntaxe ou l’encodage empêchent l’analyse.

## Archi

[Ouvrir la démonstration locale d’Archi](http://127.0.0.1:8088/?demo=archi)
charge l’exemple e-commerce puis affiche le rayon X et la discussion côte à côte.
La démonstration attend votre première question pour interroger l’analyse locale.

Après l’import, ouvrir **Archi** en bas à droite. Dans cette version, le mode local
interroge le graphe, les méthodes et les métriques par règles et mots-clés.
Il ne fait appel à aucun modèle génératif. Une référence ouvre la source à
la ligne citée dans Monaco. Le bouton de recentrage affiche le nœud en 2D.

Pour une démonstration, importer **Monolithe e-commerce**, puis essayer
les actions suivantes.

1. Dans **Discussion**, demander « Quels cycles faut-il corriger ? ». Ouvrir
   les lignes qui relient les commandes au stock, puis « Zoome sur OrderService ».
2. Dans **Soutenance**, démarrer une question, proposer une réponse et lire
   le corrigé avant de passer à la suivante. En mode local, les mots-clés
   signalent des notions évoquées, sans noter la justesse d’une phrase.
3. Dans **Débat**, examiner les atouts, les risques et le calcul du découpage.
   L’indice concerne le découpage initial. La simulation est prise
   en compte dans les questions sur les métriques du scénario actif.
4. Lancer **Visite guidée · 2 min**. Les étapes avancent automatiquement et
   les boutons permettent de suspendre la visite ou de changer de chapitre.

Les échanges sont séparés par mode. Le mode génératif et la recherche vectorielle
restent à porter vers Laravel. La visite guidée fonctionne avec la synthèse vocale
du navigateur. La version Spring Boot historique est conservée au tag
`spring-boot-baseline` avec sa documentation.

## Export

L’export et la compilation isolée restent à porter vers Laravel. L’API renvoie
un statut 501 avec un message explicite. Aucun export terminé n’est revendiqué
par cette version. Les contrats, les transactions, les données et les tests
restent à valider avant toute migration.

## Limites d’import et conservation

- Un seul dépôt, limité à 16 Mio. Un ZIP est limité à 2 000 entrées, 32 Mio
  décompressés et 8 Mio de sources Java cumulées. La taille maximale d’un
  fichier Java est de 512 Kio.
- Les entrées ZIP sont lues en mémoire par blocs. Les chemins ambigus et les
  archives invalides sont rejetés. Le serveur efface le dépôt temporaire à la
  fin de l’analyse ou en cas d’échec.
- PostgreSQL stocke 24 heures le rapport structuré par session de navigateur
  et empreinte, ainsi que les sources utilisées pour l’exploration et Archi.
  Le suivi et les résultats sont accessibles uniquement à la session propriétaire,
  dans la limite de conservation de l’analyse.

## Vérifier

La construction du backend exécute les tests Maven et celle du frontend
vérifie TypeScript et construit les exemples intégrés.

```sh
docker compose -f compose.laravel.yml config --quiet
docker compose -f compose.laravel.yml build
docker compose -f compose.laravel.yml ps
```

Avec Node.js 22 et l’application démarrée, lancer
`node frontend/scripts/smoke.mjs http://127.0.0.1:8088` pour vérifier l’import, la reprise SSE,
le cache par session et le rejet d’une archive invalide.

`node frontend/scripts/check-archi.mjs http://127.0.0.1:8088` vérifie les réponses locales sur les
deux exemples, les références, les actions visuelles et les questions du jury.

Pour arrêter les conteneurs en conservant le volume de PostgreSQL :

```sh
docker compose -f compose.laravel.yml down
```
