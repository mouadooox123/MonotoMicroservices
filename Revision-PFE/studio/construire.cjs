const fs=require('node:fs'), path=require('node:path')
require('./construire-az.cjs')
process.chdir(__dirname)
const meta=require('./chapitres.cjs'),fiches=require('./fiches.cjs'),demo=require('./exemple.json')
function loadSource([id,start,end,highlight]){
 const p=id.startsWith('@')?'backend/src/main/java/fr/neonsplit/'+id.slice(1)+'.java':id.startsWith('#')?id.slice(1):'samples/ecommerce-monolith/src/main/java/fr/neonsplit/demo/'+id+'.java'
 const all=fs.readFileSync(path.resolve('../..',p),'utf8').split(/\r?\n/)
 const lines=all.slice(start-1,end).map((code,i)=>({code,n:start+i,hot:highlight.includes(start+i)}))
 if(!lines.length||!lines.some(l=>l.hot))throw Error(p)
 return {path:p,lines}
}
const episodes=meta.map((ep,i)=>{
 const [simple,tech,practice,question,answers,correct,reason,jury,model,src]=fiches[i]
 const cover='data:image/jpeg;base64,'+fs.readFileSync('rendus/'+ep.num+'-0.jpg').toString('base64')
 return {...ep,simple,tech,practice,question,answers,correct,reason,jury,model,sources:src.map(loadSource),cover}
})
const json=JSON.stringify({episodes,demo}).replaceAll('<','\\u003c')
const html=fs.readFileSync('index.template','utf8').replace('__DONNEES__',()=>json).replace('__SCRIPT__',()=>fs.readFileSync('cours.js','utf8'))
fs.writeFileSync('../Ouvrir-le-cours.html',html)
console.log(episodes.length,'épisodes,',episodes.flatMap(x=>x.scenes).length,'scènes,',episodes.flatMap(x=>x.sources).length,'extraits.')
