'use strict'
const $=id=>document.getElementById(id),video=$('lesson'),episodes=data.episodes
const fmt=(v,d=2)=>v==null?'—':v.toLocaleString('fr-FR',{maximumFractionDigits:d})
const pad=n=>String(n).padStart(2,'0'),clock=s=>Math.floor(s/60)+':'+pad(Math.floor(s%60))
const escapeHtml=value=>String(value).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;')
const storage='neonsplit.revision.fr.v1'
let prefs={index:0,passed:[],rate:1},tab='cours',idx=0,oralMode=false,activeScene=-1,interval,quizChoice=null
const notes={}
try{Object.assign(prefs, JSON.parse(localStorage.getItem(storage)||'{}'))}catch{}
function persist(){try{localStorage.setItem(storage,JSON.stringify(prefs))}catch{}}
function progress(){
 $('total').textContent=prefs.passed.length+' / '+episodes.length
 $('progress').value=prefs.passed.length
 const headings={0:'01 · Les bases',3:'02 · L’analyse',6:'03 · Les choix',10:'04 · La simulation',12:'05 · La soutenance'}
 $('menu').innerHTML=episodes.map((e,i)=>(headings[i]?'<h2>'+headings[i]+'</h2>':'')+'<button data-go="'+i+'" class="'+(i===idx?'active ':'')+(prefs.passed.includes(i)?'passed':'')+'" '+(i===idx?'aria-current="step"':'')+'><span>'+(prefs.passed.includes(i)?'✓':e.num)+'</span><span>'+e.title+'</span><small>'+clock(e.duration)+'</small></button>').join('')
 $('compact').innerHTML=episodes.map((e,i)=>'<option value="'+i+'">'+e.num+' · '+e.title+(prefs.passed.includes(i)?' ✓':'')+'</option>').join('')
 $('compact').value=idx
}
function selectScene(){
 const now=video.currentTime
 const current=episodes[idx].scenes.findLastIndex(s=>s.at<=now)
 if(current===activeScene)return
 activeScene=current
 document.querySelectorAll('#stages button').forEach((btn,i)=>{btn.classList.toggle('active',current===i);btn.setAttribute('aria-pressed',String(current===i))})
}
function openChapter(number,play=false,scroll=true){
 if(!episodes[number])number=0
 idx=number;prefs.index=idx;persist();progress()
 const e=episodes[idx]
 video.pause();activeScene=-1;quizChoice=null
 $('error').hidden=true;$('title').textContent=e.title
 $('eyebrow').textContent='Épisode '+e.num+' sur 15'
 $('runtime').textContent=clock(e.duration)+'  ·  '+e.scenes.length+' scènes'
 video.src='videos/'+e.name+'.mp4'
 video.poster=e.cover
 $('download').href=video.src
 video.defaultPlaybackRate=prefs.rate
 video.playbackRate=prefs.rate
 $('speed').value=prefs.rate
 $('stages').innerHTML='<h2>Dans cet épisode</h2>'+e.scenes.map((s,i)=>'<button data-cue="'+i+'"><span>'+s.head+'</span><small>'+clock(s.at)+'</small></button>').join('')
 selectScene()
 $('next').textContent=idx===14?(oralMode?'Terminer le jury':'Revoir le cours ↺'):(oralMode?'Question suivante →':'Épisode suivant →')
 $('prev').disabled=idx===0
 $('oral').textContent=oralMode?'Quitter le jury':'Mode jury'
 document.querySelector('.guide').hidden=oralMode
 document.querySelector('.tabs').hidden=oralMode
 show(oralMode?'oral':'cours')
 if(play&&!oralMode)video.play().catch(()=>{})
 if(scroll)window.scrollTo({top:0})
}
function scoring(choice=2){
 const option=data.demo.propositions[choice],m=option.mesures,total=data.demo.relations
 const splits=[['Modularité',40*Math.max(m.modularity,0),40],['Liens internes',35*(total-m.cuts)/total,35],['Sans cycle',m.cycles?0:15,15],['Sans partage',10*(1-m.shared/4),10]]
 $('calc').innerHTML='<h3>Recalculer la note sur la boutique</h3><div class="actions">'+['A · Domaines','B · Données','C · Leiden'].map((s,j)=>'<button class="btn '+(choice===j?'active':'')+'" data-calc="'+j+'" aria-pressed="'+(choice===j)+'">'+s+'</button>').join('')+'</div><p>Modularité de '+fmt(m.modularity,5)+', '+(total-m.cuts)+' relations internes sur '+total+', '+m.cycles+' groupe cyclique et '+m.shared+' entités partagées sur 4.</p>'+splits.map(([s,v,max])=>'<div class="scoreline"><span>'+s+'</span><progress aria-label="'+s+'" max="'+max+'" value="'+v+'"></progress><b>'+fmt(v)+' / '+max+'</b></div>').join('')+'<strong>Total après arrondi final · '+fmt(splits.reduce((acc,x)=>acc+x[1],0),1)+' / 100</strong><p>Entités partagées — '+option.partage.join(', ')+'</p>'
}
function metrics(){
 const specs=[
 ['ca','Ca','Types externes qui dépendent du groupe.'],
 ['ce','Ce','Types externes dont dépend le groupe.'],
 ['instability','Instabilité','I = Ce / (Ca + Ce). Une unité isolée est exclue de la moyenne.'],
 ['abstraction','Abstraction','A = interfaces et classes abstraites / types du groupe.'],
 ['distance','Distance','D = |A + I − 1|. Une distance faible ne suffit pas pour valider le service.'],
 ['cbo','CBO','Nombre moyen de types distincts du projet utilisés par classe.'],
 ['lcom','LCOM4','Groupes de méthodes reliées par un champ ou un appel interne. Une valeur élevée suggère des responsabilités séparables.'],
 ['modularity','Modularité','Poids des liens internes rapporté au poids total, moins la part attendue à degrés identiques.'],
 ['cycles','Groupes cycliques','Groupes de plusieurs unités qui peuvent se rejoindre par des chemins dirigés.'],
 ['calls','Sites d’appel','Appels Java résolus qui traversent une frontière.'],
 ['shared','Entités partagées','Entités que plusieurs groupes référencent, propriétaire inclus.'],
 ['cuts','Relations traversantes','Toutes les relations qui franchissent les limites, appels inclus.']]
 const a=data.demo.avant,c=data.demo.propositions[2].mesures
 return '<h3>Les mesures de la boutique</h3><p>Les six premières lignes et LCOM4 sont des moyennes. Le périmètre avant et après exclut le lanceur isolé.</p><div class="table"><table><thead><tr><th>Indicateur</th><th>Avant</th><th>C</th><th>Interprétation</th></tr></thead><tbody>'+specs.map(([key,title,desc])=>'<tr><td>'+title+'</td><td>'+fmt(a[key],4)+'</td><td>'+fmt(c[key],4)+'</td><td>'+desc+'</td></tr>').join('')+'</tbody></table></div>'
}
function oral(){
 const e=episodes[idx]
 return '<div class="oral"><div class="kicker">Jury · Question '+e.num+' / 15</div><h2>'+e.jury+'</h2><p>Réponds à voix haute en 30 à 60 secondes. Donne un exemple du code et termine par une limite.</p><textarea aria-label="Mes mots-clés" placeholder="Note tes idées si tu veux. Elles restent dans cet onglet.">'+escapeHtml(notes[idx]||'')+'</textarea><div class="actions"><span class="time" id="timer">0:00</span><button class="btn" id="chrono">Démarrer</button><button class="btn primary" id="reveal" aria-expanded="false">Voir une réponse</button></div><div id="solution" class="answerbox" hidden><p>'+e.model+'</p><br><p>Vérifie ta réponse. As-tu donné une preuve, expliqué la décision et précisé ce qui reste à valider ?</p></div></div>'
}
function show(next){
 clearInterval(interval)
 tab=next
 const e=episodes[idx],body=$('content')
 document.querySelectorAll('[data-tab]').forEach(el=>{el.classList.toggle('active',el.dataset.tab===next);el.setAttribute('aria-pressed',String(el.dataset.tab===next))})
 if(tab!=='cours'&&tab!=='script')video.pause()
 if(tab==='cours'){
  body.innerHTML='<h2>L’idée à retenir</h2><p>'+e.simple+'</p><details><summary>Comment ça fonctionne dans le projet</summary><p>'+e.tech+'</p></details><div class="practice"><strong>À essayer dans NeonSplit</strong><p>'+e.practice+'</p></div>'+(idx===9?'<div id="calc" class="scoring"></div>':'')+(idx===11?metrics():'')+'<h3>Pour vérifier ta compréhension</h3><div class="actions"><button class="btn" data-show="code">Lire les extraits</button><button class="btn" data-show="quiz">Répondre au quiz</button><button class="btn" data-show="oral">Question du jury</button></div>'
  if(idx===9)scoring()
 }else if(tab==='mots'){
  body.innerHTML='<h2>Les mots du projet</h2><p>Ouvre un terme pour le relier à la boutique. Le bouton de chaque définition renvoie au chapitre correspondant.</p>'+vocab.map(([name,meaning,num])=>'<details class="practice"><summary>'+name+'</summary><p>'+meaning+'</p><br><button class="btn" data-go="'+(num-1)+'">Revoir l’épisode '+pad(num)+' →</button></details>').join('')
 }else if(tab==='code'){
  body.innerHTML='<h2>Les lignes à montrer</h2><p>'+e.tech+'</p>'+e.sources.map(source=>'<div class="snip"><p>'+escapeHtml(source.path)+'</p><pre><code>'+source.lines.map(l=>'<span class="'+(l.hot?'hot':'')+'"><b>'+l.n+'</b>'+escapeHtml(l.code)+'</span>').join('')+'</code></pre></div>').join('')+'<div class="practice"><strong>Exercice</strong><p>'+e.practice+'</p></div>'
 }else if(tab==='script'){
  body.innerHTML='<h2>Texte de la narration</h2><div class="transcript">'+e.scenes.map((s,i)=>'<button data-cue="'+i+'"><b>'+clock(s.at)+'</b><span>'+s.text+'</span></button>').join('')+'</div>'
 }else if(tab==='quiz'){
  body.innerHTML='<h2>'+e.question+'</h2><p>Choisis une réponse. Tu peux réessayer autant de fois que nécessaire.</p><div class="quizanswers">'+e.answers.map((s,i)=>'<button data-choice="'+i+'"><b>'+String.fromCharCode(65+i)+'</b>'+s+'</button>').join('')+'</div><div class="feedback" role="status" id="feedback"></div>'
  if(quizChoice!==null)answer(quizChoice)
 }else{
  body.innerHTML=oral()
  let elapsed=0,started=0
  const stop=()=>{if(started!==0)elapsed+=Date.now()-started;started=0;clearInterval(interval);$('chrono').textContent='Reprendre'}
  $('chrono').onclick=()=>{
   if(started)stop()
   else{started=Date.now();$('chrono').textContent='Pause';interval=setInterval(()=>$('timer').textContent=clock((elapsed+Date.now()-started)/1000),200)}
  }
  $('reveal').onclick=()=>{
   if(started)stop()
   const hidden=$('solution').hidden=!$('solution').hidden
   $('reveal').textContent=hidden?'Voir une réponse':'Masquer la réponse'
   $('reveal').setAttribute('aria-expanded',String(!hidden))
  }
  body.querySelector('textarea').oninput=ev=>notes[idx]=ev.target.value
 }
}
function answer(i){
 const e=episodes[idx],ok=i===e.correct
 quizChoice=i
 document.querySelectorAll('[data-choice]').forEach((btn,j)=>{btn.className=j===i?(ok?'good':'bad'):'';btn.setAttribute('aria-pressed',String(i===j))})
 $('feedback').textContent=(ok?'Bonne réponse. ':'À revoir. ')+e.reason
 if(ok&&!prefs.passed.includes(idx)){prefs.passed.push(idx);persist();progress()}
}
function navigate(i){openChapter(i)}
function watch(i){video.currentTime=episodes[idx].scenes[i].at;video.play().catch(()=>{});video.scrollIntoView({block:'nearest'})}
document.addEventListener('click',ev=>{
 const b=ev.target.closest('button')
 if(!b)return
 const d=b.dataset
 if('go'in d)navigate(+d.go)
 if('cue'in d)watch(+d.cue)
 if('tab'in d||'show'in d){show(d.tab||d.show);document.querySelector('.tabs').scrollIntoView({block:'nearest'})}
 if('choice'in d)answer(+d.choice)
 if('calc'in d)scoring(+d.calc)
})
$('oral').onclick=()=>{oralMode=!oralMode;openChapter(idx)}
$('compact').onchange=ev=>navigate(+ev.target.value)
$('prev').onclick=()=>navigate(Math.max(0,idx-1))
$('next').onclick=()=>{if(idx===14)oralMode=false;navigate((idx+1)%episodes.length)}
$('speed').onchange=()=>{prefs.rate=video.playbackRate=+$('speed').value;persist()}
video.ontimeupdate=selectScene
video.onended=()=>{if($('autoplay').checked&&idx+1<episodes.length)openChapter(idx+1,true);else{show('quiz');if(!document.fullscreenElement)document.querySelector('.tabs').scrollIntoView({block:'nearest'})}}
video.onerror=()=>{$('error').hidden=false}
const vocab=[
 ['Classe, objet et méthode','Une classe définit des données et des opérations. Un objet est une instance concrète. CustomerOrder est la classe, une commande enregistrée est un objet et confirm() est une méthode qui change son état.',1],
 ['Contrôleur, service, repository','Le contrôleur reçoit une demande HTTP. Le service décide quoi faire. Le repository lit ou écrit les données. Ces trois rôles peuvent rester dans la même application.',1],
 ['API, endpoint et HTTP','Une API définit comment communiquer. Un endpoint est une opération accessible par une adresse et une méthode HTTP. POST /orders demande la création d’une commande. Le corps JSON contient ici sku et quantity.',1],
 ['Package et déploiement','Un package classe les types Java sous un même nom. Déployer consiste à installer et démarrer une version du programme. Un dossier Java n’est donc pas automatiquement un service autonome.',2],
 ['Spring Boot, injection et transaction','Spring Boot facilite la configuration de l’application Java. Spring fournit ses dépendances à OrderService par constructeur. Une transaction locale peut garantir que plusieurs écritures sur la même ressource sont validées ensemble.',2],
 ['Contrat et idempotence','Le contrat fixe le sens des messages et des erreurs. Une opération idempotente conserve le même effet si la même demande est répétée. Pour le stock, une réservation identifiée ne doit retirer les unités qu’une fois.',3],
 ['Frontend et backend','Le frontend React affiche les graphes et les écrans. Le backend Spring Boot analyse, calcule et renvoie les résultats. La boutique étudiée est un autre projet Java.',4],
 ['SSE et thread virtuel','SSE signifie Server-Sent Events. Le serveur envoie la progression au navigateur. Un thread virtuel est une unité légère d’exécution Java. La concurrence est bornée pour limiter les ressources utilisées.',4],
 ['Maven et pom.xml','Maven organise la construction du projet Java. Son fichier pom.xml déclare notamment des dépendances. NeonSplit repère les descripteurs sans exécuter le build Maven du dépôt importé.',5],
 ['AST et SymbolSolver','L’arbre syntaxique représente la structure du texte Java. Le résolveur de symboles tente de retrouver la classe et la méthode désignées. Les dépendances absentes rendent certaines cibles incertaines.',5],
 ['Graphe, nœud, arête et cycle','On représente un élément par un nœud et une relation par une arête. Un chemin orienté qui revient au départ forme un cycle. Dans la boutique, les commandes et le stock se sollicitent mutuellement.',6],
 ['DDD et contexte délimité','Le Domain-Driven Design part des règles et du vocabulaire métier. Un contexte délimité est une frontière où ce vocabulaire a un sens cohérent. Le nom d’un package donne une piste à vérifier.',7],
 ['JPA, entité et table','JPA décrit la persistance des objets Java. Une classe comme StockItem représente une entité. Sa table stock_items conserve les lignes correspondantes. La structure réelle de la base doit être confirmée.',8],
 ['Leiden et modularité','Leiden cherche des groupes dans un graphe pondéré. La modularité mesure si les liens internes sont plus importants que prévu pour les degrés observés. Une bonne partition technique peut contredire les règles métier.',9],
 ['Partition et score','Une partition affecte les types aux services candidats. Le score résume des propriétés de cette partition. Il peut aider à comparer, mais ne valide pas la migration.',10],
 ['Impact de panne et Strangler Fig','La panne simulée identifie les appelants qui pourraient être touchés. La migration Strangler Fig consiste à rediriger progressivement des fonctions vers de nouveaux services, tout en gardant le reste opérationnel.',11],
 ['Couplage et cohésion','Le couplage décrit les liens entre éléments. La cohésion décrit à quel point les responsabilités d’un même élément vont ensemble. On cherche souvent un couplage externe limité et une forte cohésion interne.',12],
 ['RAG, vecteurs et outils','Le RAG recherche des extraits avant la génération. Un vecteur est une suite de nombres qui représente un extrait pour le comparer à une question. Un outil est une action contrôlée, comme demander un zoom sur une classe.',13],
 ['Docker, image et conteneur','Une image décrit un environnement. Un conteneur est une instance isolée de cette image. Compose définit comment démarrer les composants ensemble. Le compilateur de NeonSplit a son réseau désactivé.',14],
 ['OpenAPI, passerelle et compilation','OpenAPI décrit un contrat HTTP. La passerelle redirige les requêtes. La compilation transforme les sources Java en bytecode et révèle certaines erreurs avant toute exécution. Les tests restent indispensables.',14]
]
openChapter(prefs.index,false,false)
