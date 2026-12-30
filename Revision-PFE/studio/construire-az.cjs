const fs=require('node:fs'),path=require('node:path')
process.chdir(__dirname)
const groups=[],points=[]
const dr=[1,2].flatMap(n=>fs.readFileSync('az-dr-0'+n+'.txt','utf8').trim().split(/\r?\n/))
if(dr.length!==100)throw Error('Traductions '+dr.length)
for(let n=1;n<=5;n++)for(const line of fs.readFileSync('az-0'+n+'.txt','utf8').split(/\r?\n/)){
 if(!line.trim())continue
 if(line.startsWith('# ')){groups.push({name:line.slice(2),sources:[]});continue}
 const cols=line.split('|'),more=dr[points.length].split('|')
 if(cols.length!==6||more.length!==3)throw Error('Colonnes au point '+(points.length+1))
 const [title,fr,drtext,why,how,example]=cols,[drwhy,drhow,drex]=more
 points.push({no:points.length+1,group:groups.length-1,title,fr,dr:drtext,why,how,example,drwhy,drhow,drex})
}
if(points.length!==100||groups.length!==10)throw Error('Périmètre du cours')
for(let i=0;i<10;i++)if(points.filter(p=>p.group===i).length!==10)throw Error('Chapitre '+i)
const sample='samples/ecommerce-monolith/src/main/java/fr/neonsplit/demo/'
const backend='backend/src/main/java/fr/neonsplit/'
const refs=[
 [[sample+'orders/OrderService.java','public CustomerOrder place'],[sample+'inventory/InventoryService.java','public void reserve']],
 [[sample+'orders/OrderController.java','public class OrderController'],[sample+'orders/CustomerOrder.java','class CustomerOrder']],
 [['frontend/src/App.tsx','const STEPS'],[backend+'analysis/AnalysisJobs.java','private static final int WORKERS'],['backend/src/main/resources/db/migration/V1__analysis_cache.sql','CREATE TABLE']],
 [[backend+'ingestion/ArchiveReader.java','MAX_UPLOAD_BYTES'],[backend+'analysis/JavaSourceAnalyzer.java','private CallSite resolveCall'],[backend+'api/AnalysisController.java','ResponseEntity<AcceptedAnalysis> upload']],
 [[backend+'graph/GraphExtractor.java','stronglyConnectedSets()'],['frontend/src/workers/graph-layout.ts','self.onmessage'],['frontend/src/SourceViewer.tsx','export default function']],
 [[backend+'proposals/ProposalEngine.java','private Map<String, String> domains'],[backend+'proposals/ProposalEngine.java','private Map<String, String> dataOwnership'],[backend+'proposals/ProposalEngine.java','new LeidenAlgorithm']],
 [[backend+'metrics/MetricEngine.java','int ca ='],[backend+'metrics/MetricEngine.java','private Double modularity'],[backend+'graph/GraphExtractor.java','private int cohesion']],
 [[backend+'proposals/ProposalEngine.java','private Double score'],[backend+'proposals/ProposalEngine.java','public Blast blast'],[backend+'proposals/ProposalEngine.java','private List<Stage> stages']],
 [[backend+'archi/ArchiService.java','if (local'],[backend+'archi/ArchiService.java','.tools(visual)'],[backend+'archi/ProjectGuide.java','private String debate']],
 [[backend+'export/ExportService.java','private String rewriteBootstrap'],['infrastructure/compiler/CompilerWorker.java','"-proc:none"'],['compose.yml','network_mode: none']]
]
const questions=[
 'Quel problème la séparation peut-elle résoudre, et quel risque introduit-elle ?',
 'Suis une requête depuis le contrôleur jusqu’au repository. Quel rôle a chacun ?',
 'Dessine NeonSplit avec ses quatre conteneurs puis explique le parcours du fichier.',
 'Que peux-tu conclure si un appel Java reste sans cible ?',
 'Montre les deux lignes du cycle puis explique ce qu’une flèche signifie.',
 'Pourquoi un groupe Leiden doit-il encore être discuté avec le métier ?',
 'Calcule I et D pour Inventory dans C. Pourquoi CBO ne bouge-t-il pas ?',
 'Recalcule le score de C puis explique les limites de la simulation.',
 'Comment Archi répond-il sans clé et avec une recherche vectorielle ?',
 'Que reste-t-il à faire après un ZIP et une compilation réussie ?'
]
const files=new Set()
refs.forEach((set,i)=>{
 groups[i].question=questions[i]
 groups[i].sources=set.map(([p,needle])=>{
  const all=fs.readFileSync(path.resolve('../..',p),'utf8').split(/\r?\n/)
  const pos=all.findIndex(line=>line.includes(needle));if(pos<0)throw Error(p+' / '+needle)
  const start=Math.max(0,pos-2),end=Math.min(all.length,pos+13)
  files.add(p)
  return {path:p,start:start+1,lines:all.slice(start,end).map((code,j)=>({n:start+j+1,code,hot:start+j===pos}))}
 })
})
// Store structured, public teaching content for independent review.
fs.writeFileSync('az-contenu.json',JSON.stringify({groups,points},null,2))
const content=JSON.stringify({groups,points}).replaceAll('<','\\u003c')
const out=fs.readFileSync('az.template','utf8').replace('__AZ__',()=>content).replace('__AZ_JS__',()=>fs.readFileSync('az.js','utf8'))
fs.writeFileSync('../Projet-de-A-a-Z.html',out)
console.log(points.length+' points bilingues, '+groups.length+' chapitres, '+files.size+' fichiers source référencés.')
