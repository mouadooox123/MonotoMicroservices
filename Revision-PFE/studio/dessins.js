(() => {
const W=1280,H=720, c=document.createElement('canvas')
c.width=W;c.height=H;document.body.appendChild(c)
const g=c.getContext('2d',{alpha:false,willReadFrequently:false})
const ink='#F3F7FF',soft='#B1C2D9',aqua='#5DE4E2',violet='#B69AFF',pink='#FF96BC',lime='#B5E986',amber='#FFD392'
const colors=[aqua,violet,pink,lime],bg='#080F1D'
const clamp=n=>Math.min(1,Math.max(0,n)), ease=n=>1-Math.pow(1-clamp(n),3)
let t=0, k=0, beat=0, chapter=0
const base=document.createElement('canvas');base.width=W;base.height=H
const b=base.getContext('2d')
b.fillStyle=bg;b.fillRect(0,0,W,H)
for(const [x,y,h] of [[80,25,'#0C3842'],[1250,690,'#261D42']]){
 let fill=b.createRadialGradient(x,y,0,x,y,800);fill.addColorStop(0,h);fill.addColorStop(1,bg+'00')
 b.fillStyle=fill;b.fillRect(0,0,W,H)
}
b.fillStyle='#93DEFF10'
for(let x=0;x<W;x+=29)for(let y=0;y<H;y+=29)b.fillRect(x,y,2,2)
function text(s,x,y,size=27,color=ink,weight=600,max=1150,align='center',font='Segoe UI'){
 g.save();g.fillStyle=color;g.font=weight+' '+size+'px "'+font+'", Arial, sans-serif';g.textAlign=align;g.textBaseline='middle';g.fillText(s,x,y,max);g.restore()
}
function box(x,y,w,h,fill,stroke,r=18,lw=1.5){
 g.beginPath();g.roundRect(x,y,w,h,r)
 if(fill){g.fillStyle=fill;g.fill()}
 if(stroke){g.lineWidth=lw;g.strokeStyle=stroke;g.stroke()}
}
function dot(x,y,r,color){g.beginPath();g.arc(x,y,r,0,Math.PI*2);g.fillStyle=color;g.fill()}
function path(points,color,w=3){
 g.beginPath();g.moveTo(...points[0]);for(let p of points.slice(1))g.lineTo(...p)
 g.strokeStyle=color;g.lineWidth=w;g.lineCap='round';g.lineJoin='round';g.stroke()
}
function line(x,y,X,Y,color=aqua,at=0,seconds=2.35){
 let dx=X-x,dy=Y-y,d=Math.hypot(dx,dy),f=ease((t-at)/.7)
 if(f<=0 || d<2)return
 let tx=x+dx*f,ty=y+dy*f,theta=Math.atan2(dy,dx)
 path([[x,y],[tx,ty]],color+'98',3.2)
 g.save();g.translate(tx,ty);g.rotate(theta);path([[-12,-8],[0,0],[-12,8]],color,3);g.restore()
 const p=((Math.max(0,t-at)/seconds)%1)*f
 for(let j=4;j>=0;j--){const u=Math.max(0,p-j*.036);dot(x+dx*u,y+dy*u,6-j,color+(j===0?'ff':'55'))}
}
function appear(at,fn){
 const u=ease((t-at)/.72);if(!u)return
 g.save();g.globalAlpha*=u;g.translate(0,15*(1-u));fn();g.restore()
}
function tile(x,y,w,title,sub,color=aqua,at=0,h=114){
 appear(at,()=>{
 box(x-w/2,y-h/2,w,h,'#101E32',color+'9C',17,2)
 box(x-w/2+10,y-h/2+10,5,h-20,color,null,4)
 text(title,x+3,y-(sub?16:0),28,ink,650,w-37)
 if(sub)text(sub,x+3,y+22,22,color,500,w-32)
 })
}
function trail(cells,foot,y=329){
 const count=cells.length, gap=count===3?90:60, width=(1124-gap*(count-1))/count
 for(let i=0;i<count;i++){
 const [name,sub,color=colors[i]]=cells[i],cx=78+width/2+i*(width+gap)
 if(i)line(cx-width/2-gap+7,y,cx-width/2-7,y,color,.4+(i-1)*1.18)
 tile(cx,y,width,name,sub,color,i*1.18,126)
 }
 if(foot)note(foot,.7+count*.54)
}
function note(s,at=1.1,color=soft){
 appear(at,()=>{text(s,640,504,26,color,500,1135)})
}
function code(file,src,at=.9,color=aqua){
 appear(at,()=>{box(108,405,1064,113,'#081322',color+'58',16)
 text(file,134,434,21,color,650,1010,'left')
 text(src,134,478,25,ink,500,1010,'left','Consolas')})
}
function row(x,y,w,label,value,color,at=0){
 appear(at,()=>{box(x,y,w,60,'#14243A',color+'63',12)
 dot(x+24,y+30,6,color);text(label,x+44,y+30,24,ink,600,w*.57,'left')
 text(value,x+w-20,y+30,23,color,650,w*.4,'right')})
}
function bars(items,cap,foot){
 let step=items.length===4?66:79,start=items.length===4?215:233
 items.forEach(([label,amount,value,color=colors[k%4]],i)=>{
 const y=start+i*step,p=ease((t-.4-i*.46)/1.5)
 text(label,94,y,26,ink,600,325,'left')
 box(435,y-11,538,22,'#1C3047',null,10)
 if(p>0)box(435,y-11,Math.max(1,538*amount/cap*p),22,color,null,10)
 appear(.6+i*.46,()=>text(value,1170,y,26,color,700,177,'right'))
 })
 note(foot,2.2)
}
function duo(left,right,footer,top1='A',top2='B'){
 ;[left,right].forEach(([title,...list],i)=>{
 const x=78+575*i,co=i?violet:aqua
 appear(i*.65,()=>{box(x,187,550,277,'#0F1C30',co+'66',20)
 text(i?top2:top1,x+25,221,20,co,650,497,'left')
 text(title,x+25,269,32,ink,700,500,'left')})
 list.forEach((s,j)=>appear(.7+i*.55+j*.45,()=>{dot(x+33,322+j*47,4.5,co);text(s,x+51,322+j*47,23,soft,500,470,'left')}))
 })
 note(footer,2.8)
}
function cycle(phase,quiz=false){
 tile(282,281,369,'OrderService','Commandes',lime,.05,120)
 tile(998,281,369,'InventoryService','Stock',pink,.25,120)
 if(phase>=1){line(475,250,805,250,lime,.6);appear(.6,()=>text('reserve(…)',640,221,23,lime))}
 if(phase>=2){line(805,315,475,315,pink,phase===2?1.5:.9);appear(phase===2?1.5:.9,()=>text('hasPendingReservation(…)',640,348,21,pink,600,326))}
 if(phase===1)code('OrderService.java   ·   ligne 31','inventory.reserve(product.getSku(), quantity);',1.7,lime)
 else if(phase===2)code('InventoryService.java   ·   ligne 18','if (!orders.hasPendingReservation(sku)) {',2.5,pink)
 else if(quiz){row(135,405,490,'OrderService.java','L31',lime,1);row(655,405,490,'InventoryService.java','L18',pink,1.7);note('Montrer les deux appels avant de proposer une solution.',2.8)}
 else {row(212,399,856,'Deux dépendances opposées','1 groupe cyclique',pink,1.5);note('La récursion infinie ne se déduit pas de ce cycle.',2.7)}
}
function groups(split=false,moving=false){
 let f=split?ease((t-1.3)/2.5):0
 const labels=['Facturation','Catalogue','Stock','Commandes']
 const subs=['BillingService','ProductRepository','InventoryService','OrderService']
 const x0=split?99:139, w=split?1082:1002
 if(f<1){g.save();g.globalAlpha=1-f;box(x0,178,w,298,'#0E2035','#7998BB',22,2);text('BOUTIQUE  /  1 DÉPLOIEMENT',640,209,20,soft,650);g.restore()}
 for(let i=0;i<4;i++){
 const x=425+(i%2)*430+((i%2)*2-1)*85*f,y=285+Math.floor(i/2)*125+(Math.floor(i/2)*2-1)*16*f
 const active=chapter===2&&k===3&&i===0
 tile(x,y,388,labels[i],active?'Nouvelle version':subs[i],active?amber:colors[i],.2+i*.16,100)
 if(active&&t>1)box(x-201,y-57,402,114,null,amber,18,2+Math.sin(4*t))
 }
 if(split)note(moving?'Même code, nouvelles frontières proposées':'Un service peut être livré indépendamment des autres.',2.4)
 else if(k===3)note('La facture change. La boutique est redéployée en bloc.',1.4,amber)
}
function swap(reverse=false){
 ;['Catalog','Inventory'].forEach((s,i)=>{
 let x=102+i*562,co=i?pink:violet
 box(x,194,512,260,'#0E1D31',co+'99',22)
 text(s,x+26,232,30,co,650,462,'left')
 text(i?'StockItem  •  StockRepository':'Product  •  ProductRepository',x+26,280,23,ink,500,465,'left')
 })
 let p=ease((t-1.4)/2.45);if(reverse)p=1-p
 tile(358+p*562,374-42*Math.sin(p*Math.PI),350,'DemoCatalog','Initialisation',amber,.05,91)
 note(reverse?'Simulation  ·  Entités partagées    2 → 3':'Proposition C  ·  Entités partagées    3 → 2',2.4)
}
function scene(id,j){
 const seq=(items,foot)=>trail(items.map(s=>s.split('|')),foot)
 switch(id*10+j){
 case 10:seq(['Client|Un sac','Panier|Référence BAG-01','Commande|1 article'],'Exemple pédagogique  ·  boutique e-commerce');break
 case 11:case 12:trail(j===1?[['Navigateur','POST /orders'],['NewOrder','sku · quantity'],['OrderController','place(…)']]:[['OrderController','Recevoir'],['OrderService','Vérifier et calculer'],['ProductRepository','Chercher le produit']],null,281)
 if(j===1)code('OrderController.java   ·   ligne 23','return orders.place(request.sku(), request.quantity());',2.6)
 else code('OrderService.java   ·   ligne 29','Product product = findProduct(sku);',2.6);break
 case 13:seq(['Enregistrer|orders.save','Réserver|inventory.reserve','Facturer|billing.issue','Confirmer|order.confirm'],'OrderService.java  ·  lignes 30 à 33');break
 case 20:case 23:groups();break
 case 21:seq(['Commande|OrderService','Stock|InventoryService','Vérification|OrderService'],'Les appels Java restent dans le même processus.');break
 case 22:trail([['Début','@Transactional'],['Écritures','Même transaction'],['Fin','Valider ou annuler']],null,277);code('OrderService.java   ·   lignes 26 et 27','@Transactional    public CustomerOrder place(String sku, int quantity)',2);break
 case 30:groups(true);break
 case 31:seq(['Commandes|Référence · quantité','Contrat|Requête et réponse','Stock|Décider de réserver'],'Frontière envisagée  ·  contrat à concevoir');break
 case 32:tile(290,325,355,'Commandes','Résultat inconnu',lime);tile(990,325,355,'Stock','Réservation effectuée',pink,.6);line(478,292,802,292,aqua,.6);line(802,363,670,363,pink,1.8);appear(2.5,()=>{text('×',637,363,56,pink);text('Réponse perdue',637,413,23,pink)});note('Cas hypothétique  ·  faut-il renvoyer la demande ?',3);break
 case 33:seq(['Demande|Identifiant R-01','Nouvel essai|Même identifiant','Stock|1 réservation'],'Solution à implémenter  ·  conserver le résultat de chaque demande.');break
 case 40:duo(['La boutique','Produits et commandes','Code source Java et Maven','Exemple de monolithe'],['NeonSplit','Lit les sources sans les exécuter','Construit un graphe','Compare des découpages'],'Le projet importé est l’objet de l’analyse.','PROJET ÉTUDIÉ','OUTIL D’ANALYSE');break
 case 41:seq(['React|Formulaire de dépôt','Spring Boot|POST /api/analyses','Suivi|Identifiant de tâche'],'Traitement asynchrone sur des threads virtuels Java.');break
 case 42:seq(['Serveur|Analyse en cours','Flux SSE|Événements envoyés','Navigateur|Progression visible'],'SSE  ·  le serveur envoie des événements au navigateur.');break
 case 43:duo(['Interface et serveur','Caddy sert les fichiers React','Spring Boot pilote les calculs','API et progression en direct'],['Données et vérification','PostgreSQL conserve les résultats','pgvector indexe les extraits en mode IA','Le compilateur reste sans réseau'],'Docker Compose démarre quatre conteneurs.','ACCÈS À L’APPLICATION','SERVICES TECHNIQUES');break
 case 50:duo(['Pricing.java','Types et méthodes visibles','Appels résolus si possible','Contexte du projet incomplet'],['Projet Maven','Sources de plusieurs packages','Relations entre classes','Fichiers pom.xml repérés'],'La configuration réelle du déploiement reste à vérifier.','UN FICHIER JAVA','UNE ARCHIVE ZIP');break
 case 51:seq(['Dépôt|16 Mio maximum','Empreinte|SHA-256 et session','Archive|32 Mio décompressés'],'Un résultat en cache peut éviter une nouvelle analyse.');break
 case 52:trail([['Classe','OrderService'],['Méthode','place(…)'],['Appel','inventory.reserve(…)']],null,271);code('JavaParser   ·   arbre syntaxique abstrait (AST)','inventory.reserve(product.getSku(), quantity);',2);break
 case 53:bars([['Appels résolus',19,'19',aqua],['Cibles inconnues',14,'14',amber]],33,'');code('Cible retrouvée par SymbolSolver','inventory.reserve(…)  →  InventoryService.reserve(String, int)',2.2);break
 case 60:seq(['Route|POST /orders','Contrôleur|OrderController','Métier|OrderService'],'Une route est déclarée par le contrôleur, qui appelle le service.');break
 case 61:case 62:case 63:cycle(j);break
 case 70:seq(['Créer|place(…)','Retrouver|find(…)','Confirmer|confirm()'],'Le cycle de vie de la commande forme une piste de regroupement.');break
 case 71:seq(['Package|demo.orders','Indice métier|orders','Groupe proposé|Orders'],'Les termes techniques seuls renseignent peu sur le métier.');break
 case 72:bars([['Billing',3,'3 types',aqua],['Catalog',4,'4 types',violet],['Inventory',3,'3 types',pink],['Orders',5,'5 types',lime]],5,'15 types répartis  ·  le lanceur reste dans le rayon X.');break
 case 73:duo(['Indices fournis par le code','Noms de packages','Familles de noms','Dépendances observées'],['Validation avec l’équipe','Qui possède la règle ?','Que faut-il modifier ensemble ?','Où commence la transaction ?'],'DDD  ·  délimiter un contexte métier reste une décision humaine.','ANALYSE STATIQUE','ENTRETIEN MÉTIER');break
 case 80:case 81:if(!j){['Invoice','Product','StockItem','CustomerOrder'].forEach((s,i)=>row(210,191+76*i,860,s,['invoices','products','stock_items','customer_orders'][i],colors[i],i*.6));note('Quatre entités JPA et leurs tables déclarées.',2.8)}else seq(['StockRepository|Accès aux données','StockItem|Entité JPA','stock_items|Table déclarée'],'La relation MANAGES relie un dépôt à son entité.');break
 case 82:seq(['Entité|Point de départ','Voisins|Somme des poids','Affectation|Vote le plus fort'],'Les classes sans indice suffisant reprennent le groupe métier.');break
 case 83:duo(['A · Domaines','Catalog','Inventory','Orders et Billing'],['B · Tables','products','stock_items','customer_orders et invoices'],'Entités partagées  ·  Product, StockItem et CustomerOrder','PAR RESPONSABILITÉ','PAR DONNÉE');break
 case 90:case 110:groups(true,true);break
 case 91:bars([['Référence de type',1,'Poids 1',violet],['Lecture ou héritage',2,'Poids 2',aqua],['Appel, écriture ou gestion',3,'Poids 3',lime]],3,'Les relations d’une même paire sont additionnées.');break
 case 92:swap();break
 case 93:trail([['Graine fixe','42'],['Leiden','Communautés'],['Validation','Équipe métier']],null,271);code('DemoCatalog.java   ·   ligne 16','stock.save(new StockItem(product, 80));',2.5,pink);break
 case 100:bars([['Modularité positive',40,'40 points',aqua],['Relations internes',35,'35 points',violet],['Absence de cycle',15,'15 points',pink],['Entités sans partage',10,'10 points',lime]],40,'Barème de NeonSplit  ·  un choix de conception');break
 case 101:bars([['Relations internes',45,'45 sur 71',aqua],['Relations traversantes',26,'26 sur 71',pink],['Modularité de C',.32826*71,'0,3283',violet]],71,'Contribution des relations internes  ·  35 × 45 / 71 ≈ 22,18 points');break
 case 102:bars([['Absence de cycle',0,'0 / 15',pink],['Sans partage · A et B',2.5,'2,5 / 10',violet],['Sans partage · C',5,'5 / 10',lime]],15,'Dans C, 2 entités sur 4 restent propres à leur groupe.');break
 case 103:bars([['A · Domaines',37.8,'37,8 / 100',aqua],['B · Données',37.8,'37,8 / 100',violet],['C · Leiden',40.3,'40,3 / 100',lime]],100,'Écart de 2,5 points  ·  le groupe cyclique persiste.');break
 case 111:cycle(3,true);break
 case 112:if(t<6.5)swap(true);else{
   t-=6.5;tile(278,306,330,'Inventory','Panne simulée',pink);line(462,306,798,306,pink,.9)
   tile(1000,306,330,'Orders','Appelant exposé',amber,1.45)
   appear(1.9,()=>text('Impact possible',630,260,23,pink))
   note('La simulation remonte les appels. Elle ne coupe aucun service.',2)
 }break
 case 113:seq(['Passerelle|Recevoir le trafic','Extraction|Isoler le catalogue','Bascule|Rediriger une route','Contrôle|Retour possible'],'Strangler Fig  ·  le monolithe continue de servir les autres routes.');break
 case 120:seq(['Entrées · Ca|1 type externe','Inventory|4 types Java','Sorties · Ce|3 types externes'],'Proposition C  ·  compter les types externes distincts.');break
 case 121:seq(['Couplage sortant|Ce = 3','Total|Ca + Ce = 4','Instabilité|I = 3 / 4 = 0,75'],'Si Ca + Ce vaut zéro, l’instabilité est indéfinie.');break
 case 122:trail([['Abstraction','A = 1 / 4 = 0,25'],['Somme','A + I = 1'],['Distance','D = |A + I − 1| = 0']],'Un bon résultat sur un indicateur ne garantit pas l’autonomie.');break
 case 123:duo(['CBO · Couplage','Types distincts utilisés','Calcul par classe','Moyenne de la démo  1,80'],['LCOM4 · Cohésion','Méthodes reliées par un champ','ou un appel interne','Moyenne de la démo  1,67'],'Ces valeurs restent identiques quand on déplace seulement les types.','ENTRE CLASSES','DANS UNE CLASSE');break
 case 124:bars([['Packages initiaux',.32782,'0,3278',aqua],['Services de C',.32826,'0,3283',violet]],1,'Les deux modularités sont très proches.');break
 case 125:bars([['Entités partagées',2,'3 → 2',lime],['Sites d’appel',7,'7 → 7',aqua],['Groupes cycliques',1,'1 → 1',pink]],7,'Ouvrir une métrique pour retrouver ses contributeurs.');break
 case 130:cycle(3,true);break
 case 131:seq(['Question|Vecteur de recherche','pgvector|Extraits proches','Contexte|Code et références'],'RAG  ·  recherche de passages utiles avant génération.');break
 case 132:duo(['Analyse déterministe','Graphe et cycles','Indicateurs et scores','Sources et lignes'],['Archi','Explique avec les extraits','Conseille et répond','Peut se tromper'],'Mode génératif facultatif  ·  la clé reste côté serveur.','CALCULS JAVA','EXPLICATIONS');break
 case 133:seq(['Discussion|Zoom et rejeu','Débat|Comparer A, B et C','Soutenance|Question et corrigé'],'La visite guidée présente le projet en deux minutes.');break
 case 140:duo(['Projets Spring Boot','Un projet par service','Passerelle et contrats OpenAPI','Configuration Docker Compose'],['Rapport de migration','Vérification par service','Relations à adapter','Liste des tâches manuelles'],'L’archive fournit un point de départ à vérifier.','DANS LE ZIP','À EXAMINER');break
 case 141:trail([['OrderService','Projet Orders'],['Référence Java','Classe externe',pink],['InventoryService','Projet Inventory']],null,273);code('OrderService.java   ·   ligne 31','inventory.reserve(product.getSku(), quantity);',2.4,pink);break
 case 142:row(190,203,900,'Compile','Vérification réussie',lime,.1);row(190,292,900,'Ne compile pas','Erreurs Java',pink,.9);row(190,381,900,'Non vérifié','Contrôle incomplet',amber,1.8);note('javac 25  ·  réseau coupé  ·  processeurs d’annotations désactivés',2.7);break
 case 143:seq(['Contrats|Routes et erreurs','Données|Transactions','Validation|Tests et sécurité','Bascule|Retour arrière'],'Une compilation réussie ne suffit pas pour mettre en production.');break
 case 150:seq(['Problème|Couplage caché','Méthode|Analyser le code','Décision|Comparer les risques'],'À vous de répondre  ·  formulez le problème en une phrase.');break
 case 151:cycle(3,true);break
 case 152:swap();break
 case 153:duo(['Résultats disponibles','Relations localisées','Propositions comparées','Projets candidats exportables'],['Travail à poursuivre','Décisions métier','Contrats et tests','Déploiement progressif'],'« Je peux expliquer le choix et ses limites à partir du code. »','CE QUE JE MONTRE','CE QUE JE DOIS VALIDER');break
 default:throw Error(id+' / '+j)
 }
}
function caption(s){
 const words=s.split(' ');let lines=[],line=''
 g.font='500 26px "Segoe UI"'
 for(const w of words){const next=(line+' '+w).trim()
 if(g.measureText(next).width>1120&&line){lines.push(line);line=w}else line=next}
 lines.push(line)
 lines.forEach((l,i)=>text(l,640,619+(i-(lines.length-1)/2)*34,26,ink,500,1130))
}
window.paint=(ep,time)=>{
 const idx=ep.scenes.findLastIndex(s=>s.at<=time),cur=ep.scenes[idx]
 t=time-cur.at;k=idx;chapter=ep.no;beat=t/cur.seconds
 g.drawImage(base,0,0)
 path([[64,41],[76,41],[100,65],[110,65]],aqua,4);path([[64,65],[76,65],[100,41],[110,41]],violet,4)
 text('NeonSplit',128,53,26,ink,700,165,'left')
 text('COURS  /  '+ep.num+'    '+ep.title,303,54,22,soft,600,673,'left')
 const wide=168/ep.scenes.length
 ep.scenes.forEach((s,i)=>{box(1042+wide*i,50,wide-5,7,'#34445B',null,4)
 if(i<=idx)box(1042+wide*i,50,Math.max(1,(wide-5)*(i<idx?1:beat)),7,aqua,null,4)})
 text(cur.head,640,124,43,ink,700,1160)
 g.save();g.globalAlpha=.12+.88*ease(t/.35);scene(chapter,idx);g.restore()
 box(54,554,1172,130,'#091424F5','#2A3C55',18)
 caption(cur.text)
}
window.cv=c
})()
