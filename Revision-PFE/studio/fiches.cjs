// Chaque extrait est relu dans les sources du projet lors de la construction du cours.
module.exports = [
[
"Une classe regroupe des données et des opérations. Une méthode est une opération de cette classe. Quand le client commande, le contrôleur reçoit la demande. Le service orchestre les règles métier et le dépôt lit ou écrit les données.",
"Un endpoint est une porte d’entrée HTTP. Ici, POST /orders reçoit un objet NewOrder avec la référence du produit et la quantité. Le contrôleur délègue à OrderService.place. Le repository sert à accéder aux données. Une entité JPA comme CustomerOrder représente un objet persistant.",
"Dans Rayon X, sélectionne OrderController, puis Voir le code. Suis la méthode place jusqu’à OrderService. Retrouve les appels à inventory et à billing.",
"Qui coordonne la réservation et la facturation ?",["OrderController","OrderService","OrderRepository"],1,
"Le contrôleur reçoit la requête. OrderService.place décide de l’ordre des opérations. Le dépôt conserve les données.",
"Pouvez-vous expliquer votre exemple sans jargon ?",
"Un client commande un produit. Le programme vérifie le montant, enregistre la commande, réserve le stock et crée la facture. Je suis ce parcours pour repérer les parties qui dépendent les unes des autres.",
[["orders/OrderController",19,24,[21,23]],["orders/OrderService",26,34,[30,31,32,33]]]
],
[
"Le monolithe regroupe plusieurs responsabilités dans une seule application que l’on déploie en bloc. Il peut être bien organisé. Sa simplicité est précieuse tant que les équipes peuvent évoluer au même rythme.",
"Dans la boutique, Spring crée et injecte les objets. L’annotation @Transactional sur place délimite une transaction gérée par Spring quand la méthode est appelée via son proxy. Sur une même ressource transactionnelle, les écritures peuvent être annulées ensemble en cas d’échec selon les règles de rollback.",
"Ouvre le package orders. Retrouve les champs products, inventory et billing. Ces références Java relient plusieurs parties de la boutique au sein du même déploiement.",
"Qu’est-ce qui caractérise le monolithe de la démo ?",["Une seule classe Java","Une base par package","Une seule unité de déploiement"],2,
"Plusieurs packages, tables et contrôleurs peuvent vivre dans une même application déployée ensemble.",
"Un monolithe est-il forcément une mauvaise architecture ?",
"Non. Un monolithe modulaire est souvent plus simple à exploiter. Je justifie une extraction par un besoin réel, par exemple déployer le stock indépendamment ou isoler une charge particulière.",
[["orders/OrderService",11,20,[14,15,16]],["orders/OrderService",26,32,[26,31]]]
],
[
"Un microservice est une application déployable séparément, responsable d’une capacité métier précise. Une fois les programmes séparés, un appel Java direct doit être repensé en échange réseau ou en événement.",
"Un contrat définit la requête, la réponse et les erreurs. Une réponse perdue peut pousser le client à réessayer une opération déjà faite. Une clé d’idempotence identifie le même ordre logique et permet de renvoyer son résultat sans débiter le stock deux fois. Il s’agit ici d’une piste de conception.",
"Sur le code de reserve, repère la modification du stock. Demande-toi comment éviter un second retrait si le réseau coupe après le premier.",
"Le stock a été réservé mais sa réponse se perd. Que vérifier avant de réessayer ?",["L’identifiant de l’opération déjà traitée","La couleur du nœud","Le nombre de packages"],0,
"On peut mémoriser l’identifiant de réservation et son résultat dans la même transaction que le retrait. Cette protection reste à concevoir.",
"Quels coûts introduisent les microservices ?",
"Les appels réseau apportent des délais et des pannes partielles. Je dois définir des contrats, surveiller les échanges et décider comment corriger un échec qui touche plusieurs services.",
[["inventory/InventoryService",17,24,[18,22]],["orders/OrderService",26,34,[31,32]]]
],
[
"NeonSplit est l’outil. La boutique est le système étudié. Le navigateur affiche les résultats, le serveur analyse le code et PostgreSQL conserve les résultats. Le conteneur de compilation intervient uniquement lors de la vérification des projets générés.",
"React et TypeScript pilotent l’interface. Vite la prépare et Caddy la sert. Java 25 et Spring Boot portent les API. L’import crée une tâche sur un thread virtuel dans une file bornée. Les événements SSE diffusent la progression dans un sens, du serveur au navigateur. PostgreSQL héberge aussi pgvector pour la recherche sémantique.",
"Importe l’exemple e-commerce et suis la progression. Recommence dans le même navigateur pour observer la réutilisation du rapport. Compare les quatre conteneurs techniques aux quatre groupes métier de la boutique.",
"Pourquoi l’API renvoie-t-elle un identifiant de tâche ?",["Pour lancer le code téléversé","Pour donner un nom au microservice","Pour suivre l’analyse asynchrone"],2,
"L’identifiant permet de retrouver le flux de progression et les résultats de cette analyse dans la session correspondante.",
"Pourquoi utiliser SSE ?",
"Le serveur doit surtout envoyer des événements de progression au navigateur. SSE fournit un flux HTTP adapté à ce besoin. Les questions du chat passent par des requêtes séparées.",
[["@analysis/AnalysisJobs",38,48,[40,41,48]],["@analysis/AnalysisJobs",115,128,[116,117,123,125]]]
],
[
"JavaParser lit le texte et construit un arbre syntaxique abstrait, ou AST. L’arbre décrit ce qui est écrit. SymbolSolver tente de relier chaque utilisation à la déclaration correspondante.",
"Dans inventory.reserve(...), le parseur voit un appel nommé reserve. Le résolveur cherche le type d’inventory et la signature appelée. Une bibliothèque externe ou un fichier absent peut empêcher la résolution. Les appels non résolus restent explicitement signalés. Un chemin qui sort du dossier et une archive démesurée sont refusés.",
"Teste d’abord Pricing.java seul, puis le ZIP de la boutique. Compare le nombre de types, les méthodes, les appels résolus et les limites indiquées. Un fichier seul ne suffit pas à reconstituer tous les modules.",
"Que fait SymbolSolver ?",["Il compile les projets","Il recherche la déclaration visée par un appel","Il choisit le découpage"],1,
"Il s’appuie sur les types disponibles dans les sources et le JDK. Un appel sans cible n’est pas une preuve d’absence de dépendance.",
"Comment protégez-vous l’import ?",
"Je limite la taille du dépôt et la décompression, je vérifie les chemins et je lis les sources sans les exécuter. Le cache associe le résultat à la session, à la version de l’analyse et à une empreinte du contenu.",
[["@ingestion/ArchiveReader",24,28,[24,25,28]],["@analysis/JavaSourceAnalyzer",218,228,[221,222,225]]]
],
[
"Un nœud représente un élément et une flèche représente une relation. Si A dépend de B et qu’un chemin revient de B vers A, on a un cycle. Le cycle peut exister sans boucle infinie pendant l’exécution.",
"JGraphT recherche les composantes fortement connexes avec l’algorithme de Kosaraju. Dans une telle composante, chaque type peut atteindre les autres par un chemin orienté. NeonSplit signale les groupes de plus d’un type. Une classe centrale est un autre signal, basé sur au moins 6 méthodes, 4 dépendances sortantes et un LCOM4 supérieur à 1.",
"Dans Archi, écris « Quels cycles faut-il corriger ? ». Ouvre les deux références. Puis saisis « Zoome sur OrderService ». Compare place et hasPendingReservation dans cette classe.",
"Pourquoi y a-t-il un cycle sans preuve de récursion infinie ?",["Le retour vise une autre méthode de la classe","Aucun appel n’est résolu","Le rouge indique une exception"],0,
"OrderService.place appelle InventoryService.reserve. Cette méthode appelle OrderService.hasPendingReservation, qui ne relance pas place.",
"Comment proposeriez-vous de rompre ce cycle ?",
"Je chercherais à rendre la décision de réservation autonome, par exemple en transmettant une demande déjà validée avec un identifiant. Une autre piste consiste à publier un événement. Il resterait à gérer doublons, échecs et cohérence.",
[["orders/OrderService",29,39,[31,37,38]],["inventory/InventoryService",16,23,[18]],["@graph/GraphExtractor",325,336,[325,326,334]]]
],
[
"La stratégie A part des responsabilités métier. Dans la démo, les commandes, le stock, les produits et la facturation ont chacun leurs propres règles.",
"Le Domain-Driven Design appelle contexte délimité une frontière à l’intérieur de laquelle le modèle métier garde un sens cohérent. NeonSplit en propose une approximation à partir des packages, des noms techniques ignorés et des familles de noms récurrentes. Les entretiens avec le métier restent indispensables.",
"Dans Propositions, ouvre Orders dans A. Repère les cinq types. ShopApplication reste visible dans Rayon X mais son rôle de simple lanceur isolé ne justifie pas un service supplémentaire.",
"Quels indices guident d’abord la proposition A ?",["La fréquence réelle des requêtes","Les packages et familles de noms","Le coût d’hébergement"],1,
"Ces indices reflètent l’organisation du code. Ils ne suffisent pas pour prouver une frontière métier.",
"Pourquoi ne pas séparer tous les contrôleurs de tous les services ?",
"Un tel découpage reproduirait les couches techniques. Je cherche une capacité métier cohérente, avec ses règles, ses entrées et ses données, pour limiter les modifications qui traversent plusieurs déploiements.",
[["@proposals/ProposalEngine",257,267,[257,259]],["@proposals/ProposalEngine",272,286,[275,284]]]
],
[
"La stratégie B pose une autre question. Quel service devrait être responsable de chaque donnée ? Un propriétaire contrôle les écritures et définit comment les autres services demandent un changement.",
"Les annotations JPA signalent les entités et les tables. Une relation MANAGES relie un repository à son entité. Pour les autres types, les voisins déjà affectés votent avec les poids des relations. Sans entités JPA, la stratégie B reste sans score. Un accès partagé observé dans le code ne prouve pas une écriture concurrente en production.",
"Compare les listes des types de A et B. Les noms des services changent, mais tu retrouveras exactement les mêmes regroupements. Cherche Product, StockItem et CustomerOrder parmi les entités partagées.",
"Pourquoi A et B ont-elles le même score sur cet exemple ?",["Leurs algorithmes sont identiques","Le score dépend du nom des services","Elles aboutissent aux mêmes groupes"],2,
"Les deux méthodes sont différentes. Le score utilise les relations dans la partition obtenue, indépendamment du nom choisi.",
"Comment éviter qu’un service modifie la table d’un autre ?",
"Je désigne un propriétaire des écritures, je lui donne les droits adaptés et je définis un contrat de commande ou un événement. La migration des données doit ensuite être testée.",
[["@proposals/ProposalEngine",298,314,[301,306,311]],["@proposals/ProposalEngine",316,331,[320,322,326]]]
],
[
"Leiden est un algorithme de détection de communautés. Il déplace des nœuds, affine les groupes et les agrège pour chercher une partition dont les liens internes sont plus marqués.",
"NeonSplit construit un graphe non orienté pour ce calcul. Pour une même paire, il additionne les poids des relations. Un appel, une écriture ou la gestion d’une entité vaut 3, une lecture ou un héritage vaut 2, une référence simple vaut 1. La graine 42 stabilise la recherche sur la même entrée. Le graphe orienté reste disponible pour analyser les cycles.",
"Regarde DemoCatalog. En A, il appartient au catalogue. En C, il rejoint Inventory. Lis la ligne 16, puis vérifie le nombre d’entités partagées. Demande-toi si un initialiseur de données doit peser sur une architecture de production.",
"Pourquoi faut-il discuter le résultat de Leiden ?",["Un groupe fortement lié peut mêler plusieurs responsabilités métier","Leiden ne lit aucune relation","Leiden mesure directement le trafic"],0,
"L’algorithme optimise une propriété du graphe. Il ne connaît ni les équipes ni les règles de gestion qui n’apparaissent pas dans les sources.",
"Pourquoi DemoCatalog change-t-il de groupe ?",
"Cette classe utilise aussi le stock. La partition C la regroupe avec Inventory. StockItem ne traverse alors plus la frontière. Je testerais aussi la sensibilité du résultat sans le code d’initialisation de la démo.",
[["catalog/DemoCatalog",10,18,[12,16]],["@metrics/MetricEngine",146,155,[150,151,152]],["@proposals/ProposalEngine",362,368,[365,366]]]
],
[
"Les chiffres proviennent du graphe. La règle de notation, elle, est un choix de conception. Un score de 40,3 sur 100 ne représente ni un taux de réussite ni un pourcentage de migration.",
"Pour C, la modularité positive vaut environ 0,32826. Sur 71 relations retenues, 26 traversent une frontière. Il en reste 45 à l’intérieur. Un groupe cyclique subsiste et 2 entités sur 4 sont partagées. Le calcul donne environ 13,13 + 22,18 + 0 + 5, soit 40,3 après arrondi final.",
"Passe de A à C dans le calculateur. Observe ce qui change réellement. Les sept sites d’appel et le groupe cyclique restent présents. Le gain provient surtout de l’entité StockItem.",
"Que signifie réellement 40,3 sur 100 ?",["40,3 % de la migration est terminée","Une note comparative selon un barème explicite","Le système a 40,3 % de chances de fonctionner"],1,
"Les coefficients 40, 35, 15 et 10 sont des choix. Ils permettent de comparer des hypothèses avec le même barème.",
"Pourquoi ces coefficients, et sont-ils universels ?",
"Le barème privilégie la cohésion structurelle et les relations internes. C’est une hypothèse de conception. Je vérifierais la sensibilité du classement à d’autres poids et je demanderais aux équipes quelles contraintes priment.",
[["@proposals/ProposalEngine",224,234,[228,229,230,231,232]]]
],
[
"La séparation est une simulation sur le graphe. Les particules représentent des sites d’appel Java qui franchiraient une frontière. Les flèches ne décrivent pas un trafic HTTP mesuré.",
"Le déplacement modifie l’affectation d’un fichier et recalcule les indicateurs. La simulation de panne remonte les appels vers les services potentiellement touchés. Le scénario Strangler Fig ordonne les extractions puis les bascules. Les plans de migration et de panne sont des hypothèses statiques.",
"Choisis C, ouvre Séparation puis Plein écran. Rejoue. Déplace DemoCatalog dans Catalog et observe le retour à trois entités partagées. Simule une panne d’Inventory. Réinitialise, puis parcours la migration progressive. La vue 3D est une autre lecture du graphe.",
"Que représentent les sept appels interservices ?",["Sept utilisateurs","Sept requêtes mesurées par seconde","Sept emplacements d’appel résolus entre groupes"],2,
"Un emplacement peut être exécuté zéro, une ou plusieurs fois. Il faudrait des traces d’exécution pour mesurer le trafic et la propagation réelle des pannes.",
"Pourquoi tous les types d’un fichier bougent-ils ensemble ?",
"Pour pouvoir exporter le fichier Java sans en dupliquer ou en casser les déclarations. Dans OrderController.java, le record NewOrder est imbriqué dans le même fichier que le contrôleur.",
[["@proposals/ProposalEngine",141,159,[146,155,159]],["@proposals/ProposalEngine",166,184,[169,172,181]]]
],
[
"Avant désigne les packages actuels. Après désigne les services simulés. On compare deux façons de grouper les mêmes types à partir du code disponible. Les performances en production restent inconnues.",
"Dans Inventory en C, un type externe dépend du groupe et le groupe utilise trois types externes. L’instabilité vaut 3 / (1 + 3) = 0,75. Un type abstrait ou interface sur quatre donne A = 0,25. D = |0,25 + 0,75 − 1| = 0. Ce calcul porte sur un seul groupe. Le tableau de bord agrège les groupes.",
"Compare les colonnes dans le tableau des mesures, puis ouvre Entités partagées. Pour C, retrouve Product et CustomerOrder. Repère aussi une limite de C, la distance moyenne passe d’environ 0,20 à 0,27.",
"Si Ca = 1 et Ce = 3, quelle est l’instabilité ?",["0,75","0,25","3"],0,
"Ce divisé par Ca + Ce donne 3 / 4. Quand le dénominateur vaut zéro, l’instabilité ne peut pas être calculée.",
"Pourquoi CBO et LCOM4 restent-ils inchangés ?",
"Le scénario redistribue les classes sans réécrire leurs dépendances ni les corps de méthodes. Leurs mesures internes restent donc stables. En revanche, les métriques qui utilisent les frontières peuvent changer.",
[["@metrics/MetricEngine",44,46,[45]],["@metrics/MetricEngine",74,82,[76,77,78]],["@graph/GraphExtractor",268,276,[269,270]]]
],
[
"Archi explique et guide. Sans clé, le mode local utilise des règles, les résultats du graphe et les références au code. Avec le mode génératif configuré, Spring AI transmet une question et des extraits sélectionnés au modèle.",
"RAG signifie génération augmentée par recherche. Des vecteurs numériques représentent les passages de code. pgvector aide à retrouver des passages proches de la question. Les outils visuels servent au zoom, au surlignage et au rejeu. La clé reste au serveur. En mode génératif, des extraits sont envoyés au fournisseur. Les commentaires du code sont traités comme des données non fiables.",
"Utilise « Quels cycles faut-il corriger ? », « Zoome sur OrderService », puis « Rejoue la séparation ». Teste Débat et Soutenance. En mode local, le corrigé recherche des notions par mots-clés. Il faut toujours relire les extraits cités.",
"Qui calcule le score de C ?",["Le modèle de langage","Le moteur Java de propositions et de métriques","La synthèse vocale"],1,
"Les calculs sont indépendants du modèle. Le mode local continue donc de fournir les indicateurs et des explications sans clé.",
"Comment limitez-vous les hallucinations ?",
"Je fournis les résultats calculés et les extraits pertinents, j’affiche leurs références et je prévois un repli local. Ces précautions ne garantissent pas toute interprétation. Je vérifie la réponse en ouvrant le code.",
[["@archi/ArchiService",85,103,[87,88,101]],["@archi/ArchiService",119,132,[120,121,132]]]
],
[
"L’export est un ensemble de projets candidats. Le ZIP contient la passerelle, les contrats OpenAPI à compléter, les configurations, les sources attribuées aux services et un rapport de migration. Un résultat de compilation ne prouve pas que le système fonctionne.",
"OpenRewrite prépare le package du point d’entrée généré. Les références Java entre services doivent encore être adaptées. Le compilateur lance javac 25 sans processeurs d’annotations dans un conteneur sans réseau avec des bibliothèques préchargées. Une dépendance absente peut donc faire échouer le contrôle. Non vérifié signifie que le contrôle n’a pas abouti.",
"Dans Export, génère le ZIP et ouvre le détail d’un service. Lis le rapport PDF. Pour une référence croisée, propose un contrat, un délai maximal et une règle de reprise. Prévois les migrations de données, les tests, l’observabilité et le retour arrière.",
"Que prouve le statut Compile ?",["Le projet a passé la vérification Java dans le contexte fourni","Les transactions distribuées sont correctes","Les données sont déjà migrées"],0,
"Le contrôle porte sur la compilation avec le classpath préchargé. Le déploiement, les échanges et la cohérence des données exigent des tests distincts.",
"Comment traitez-vous une classe manquante après extraction ?",
"Je vérifie si elle provient d’une dépendance Maven absente ou d’un autre service. Dans le second cas, je remplace la référence directe par un contrat explicite et je teste les erreurs réseau.",
[["@export/ExportService",122,132,[127,128,129]],["#compose.yml",34,47,[39,40,41,42]]]
],
[
"Structure ta réponse en quatre temps. Présente le problème, montre une preuve dans le code, justifie le choix, puis indique la limite qui reste à traiter.",
"Pour la soutenance, commence avec la boutique, ouvre le cycle Orders–Inventory et compare A, B et C. Explique le déplacement de DemoCatalog et les sept sites d’appel. Termine sur les vérifications d’export et les travaux manuels. Vise une démonstration courte et garde les détails pour les questions.",
"Répète sans lire. Ouvre le mode jury, lance le chronomètre et réponds à voix haute. Révèle ensuite une réponse possible. Refais les questions difficiles jusqu’à pouvoir expliquer chaque choix en tes propres mots.",
"Quelle conclusion peux-tu défendre devant le jury ?",["Le score garantit la bonne architecture","Toutes les étapes de migration sont automatiques","L’outil compare des hypothèses et fournit des preuves à vérifier"],2,
"Une bonne conclusion relie un résultat mesuré, une limite technique et la vérification qui suit.",
"Présentez NeonSplit en trente secondes.",
"NeonSplit aide à préparer le découpage d’un monolithe Java. Il analyse les dépendances et compare trois partitions. Sur la boutique, Leiden réduit le nombre d’entités partagées de trois à deux, mais le cycle entre commandes et stock subsiste. Je peux montrer les lignes concernées et les tâches à traiter avant une migration.",
[["orders/OrderService",29,33,[31]],["inventory/InventoryService",17,20,[18]],["catalog/DemoCatalog",13,17,[16]]]
]
]
