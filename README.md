# NeonSplit

NeonSplit analyse les sources Java d’un monolithe Spring Boot pour préparer
son découpage. L’interface propose un graphe, trois partitions calculées,
des métriques, un assistant et un export à vérifier.

## Démarrer

Avec Docker Desktop en mode conteneurs Linux ou Docker Engine avec Compose v2 :

```sh
docker compose up --build -d
```

Ouvrir [NeonSplit sur localhost](http://127.0.0.1:8086). Le port écoute seulement
sur la boucle locale. Pour modifier le port ou le mot de passe PostgreSQL,
copier `.env.example` en `.env` et ajuster les valeurs.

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
Comparer les trois propositions, choisir une partition et rejouer la séparation.
La page **Métriques** permet de sélectionner une mesure et de consulter ses
contributeurs. La page **Export** prépare les projets et affiche leur statut
de vérification avant le téléchargement. La vue 3D, la simulation de panne et
le curseur de migration sont disponibles dans les vues d’architecture.

Les sources déposées sont lues sans exécution. La phase 1 résout les appels
à partir des sources et du JDK disponible. Les dépendances Maven externes,
les sources générées et les comportements à l’exécution demandent des
informations supplémentaires. Les diagnostics signalent les fichiers dont
la syntaxe ou l’encodage empêchent l’analyse.

## Archi

[Ouvrir la démonstration locale d’Archi](http://127.0.0.1:8086/?demo=archi)
charge l’exemple e-commerce puis affiche le rayon X et la discussion côte à côte.
La démonstration attend votre première question avant de solliciter le modèle.

Après l’import, ouvrir **Archi** en bas à droite. Sans clé, le mode local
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
3. Dans **Débat**, comparer les trois propositions ou en défendre une.
   Les scores sont ceux des partitions initiales. La simulation est prise
   en compte dans les questions sur les métriques du scénario actif.
4. Lancer **Visite guidée · 2 min**. Les étapes avancent automatiquement et
   les boutons permettent de suspendre la visite ou de changer de chapitre.

Les échanges sont séparés par mode et réinitialisés au changement de
partition ou de projet. Pour activer le modèle génératif, renseigner
`ARCHI_API_KEY` dans le fichier `.env` à la racine, puis exécuter
`docker compose up -d --no-deps --force-recreate backend` et réimporter le
projet. La clé reste côté serveur. Le modèle est configurable avec
`ARCHI_MODEL`. Le mode IA envoie les extraits de code et les questions au
fournisseur du modèle pour calculer des embeddings et générer les réponses.
Les réponses affichent les extraits consultés avec leurs références.
Si le modèle échoue ou si le filtre rejette sa réponse, Archi indique qu’il
utilise la réponse locale. Toujours vérifier l’interprétation à partir des sources.
L’index vectoriel est limité aux 400 premiers extraits, par ordre de chemin,
et les extraits de plus de 8 000 caractères sont tronqués. La visite guidée
fonctionne avec la synthèse vocale du navigateur.

## Export

L’export crée des projets candidats, une passerelle, des contrats OpenAPI
à compléter et un rapport des tâches manuelles. Chaque service est soumis
à `javac` dans un conteneur sans réseau, avec processeurs d’annotations
désactivés et dépendances préchargées. Un statut non vérifié est affiché si
le compilateur n’est pas disponible. Les erreurs de compilation peuvent
inclure des dépendances spécifiques au projet qui restent à ajouter.
Le résultat nécessite une validation métier et technique avant migration.
OpenRewrite adapte le package du point d’entrée généré. La transformation des
sources métier et la récupération des ressources originales restent à
effectuer manuellement dans cette version.

## Limites d’import et conservation

- Un seul dépôt, limité à 16 Mio. Un ZIP est limité à 2 000 entrées, 32 Mio
  décompressés et 8 Mio de sources Java cumulées. La taille maximale d’un
  fichier Java est de 512 Kio.
- Les entrées ZIP sont lues en mémoire par blocs. Les chemins ambigus et les
  archives invalides sont rejetés. Le serveur efface le dépôt temporaire à la
  fin de l’analyse ou en cas d’échec.
- PostgreSQL stocke 24 heures le rapport structuré par session de navigateur
  et empreinte, ainsi que les sources utilisées pour l’exploration et Archi.
  Le lien de suivi reste disponible une heure après la fin de la tâche ou
  jusqu’au redémarrage du backend.

## Vérifier

La construction du backend exécute les tests Maven et celle du frontend
vérifie TypeScript et construit les exemples intégrés.

```sh
docker compose config --quiet
docker compose build
docker compose ps
```

Avec Node.js 22 et l’application démarrée, lancer
`node frontend/scripts/smoke.mjs` pour vérifier l’import, la reprise SSE,
le cache par session et le rejet d’une archive invalide.

`node frontend/scripts/check-archi.mjs` vérifie les réponses locales sur les
deux exemples, les références, les actions visuelles et les questions du jury.

Pour arrêter les conteneurs en conservant le volume de PostgreSQL :

```sh
docker compose down
```
