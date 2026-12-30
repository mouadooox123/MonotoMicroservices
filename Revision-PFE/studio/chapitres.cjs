const voix=require('./narration.json')
const chapitres = [
['Une commande en ligne','commande','Que se passe-t-il après le clic ?|La requête entre par le contrôleur|Qui applique les règles métier ?|Enregistrer, réserver, facturer'],
['Le monolithe','monolithe','Quatre métiers, un déploiement|Des appels dans le même programme|Une transaction locale|Une petite modification, une livraison commune'],
['Les microservices','microservices','Déployer le stock séparément|Un contrat entre deux équipes|La réponse se perd en chemin|Éviter une double réservation'],
['Les composants de NeonSplit','architecture','Deux applications à distinguer|Un dépôt, un identifiant|La progression en direct|Un rôle par conteneur'],
['Du fichier au graphe','analyse','Que contient le dépôt ?|Contrôler avant de lire|Du texte à l’arbre syntaxique|Trouver la cible d’un appel'],
['Le cycle commandes – stock','cycle','Une flèche signifie « dépend de »|La commande appelle le stock|Le stock revient vers la commande|Un cycle entre classes, deux méthodes distinctes'],
['A · Domaines métier','domaines','Quelles règles évoluent ensemble ?|Les indices dans les noms|Quatre domaines candidats|Où placer la limite ?'],
['B · Propriété des données','donnees','Qui a le droit de modifier la donnée ?|Repérer l’entité et son dépôt|Propager les affectations|Deux approches, une même partition'],
['C · Communautés Leiden','leiden','Regrouper les types fortement liés|Construire le graphe pondéré|DemoCatalog change de groupe|Une frontière à remettre en question'],
['Défendre un score','score','Un score calculé sur le code|Les relations internes|Cycles et propriété des entités|Pourquoi C arrive en tête'],
['Simuler la séparation','separation','Les types rejoignent leurs services|Que représentent les particules ?|Déplacer une classe et simuler une panne|Migrer une route à la fois'],
['Lire les métriques','metriques','Qui dépend de qui ?|Mesurer l’instabilité|Abstraction et distance|Couplage et cohésion|Comparer les liens au modèle de référence|Retrouver les causes dans le code'],
['Archi et la recherche de code','archi','Une question, deux références|Retrouver les passages utiles|Séparer le calcul de l’explication|Piloter la démonstration'],
['Exporter et vérifier','export','Que contient le ZIP ?|Pourquoi la compilation peut échouer|Vérifier sans exécuter le projet|Ce qui reste à valider'],
['Répétition devant le jury','jury','Quel problème résolvez-vous ?|Pouvez-vous le prouver ?|Pourquoi recommander C ?|La migration est-elle terminée ?']
]
module.exports=chapitres.map(([title,slug,h],index)=>{
 const no=index+1, num=String(no).padStart(2,'0'),heads=h.split('|')
 let duration=0
 const scenes=voix[no].map(([seconds,text],i)=>{const at=duration;duration+=seconds;return {head:heads[i],at,seconds,text:text.replaceAll('Néon Split','NeonSplit')}})
 if(heads.length!==scenes.length)throw Error(title)
 return {no,num,title,slug,scenes,duration,name:num+'-'+slug}
})
