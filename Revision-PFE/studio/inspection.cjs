const fs=require('node:fs')
const {chromium}=require('../../frontend/node_modules/playwright-core')
const origin='http://127.0.0.1:8086'
let cookie
async function call(path, options = {}) {
  const headers = new Headers(options.headers)
  if (cookie) headers.set('Cookie', cookie)
  const response = await fetch(new URL(path, origin), {...options,headers,signal:AbortSignal.timeout(60000)})
  if(response.headers.has('set-cookie')) cookie=response.headers.get('set-cookie').split(';')[0]
  if(!response.ok)throw Error(path+' '+response.status)
  return response
}
async function inspect(){
  const browser=await chromium.launch({executablePath:'C:/Program Files/Google/Chrome/Application/chrome.exe',headless:true})
  try{
    const page=await browser.newPage()
    await page.goto(origin)
    console.log(await page.evaluate(async()=>{const enc={codec:'avc1.42001f',width:1280,height:720,framerate:24,bitrate:1700000,hardwareAcceleration:'prefer-software',avc:{format:'annexb'}};return (await VideoEncoder.isConfigSupported(enc)).supported}))
  }finally{await browser.close()}
  const form=new FormData()
  form.set('file',await (await call('/demo/ecommerce')).blob(),'shop.zip')
  const job=await (await call('/api/analyses',{method:'POST',body:form})).json()
  await (await call(job.eventsUrl)).text()
  const base='/api/analyses/'+job.id
  const [graph,opts,sc,report]=await Promise.all(['/graph','/proposals','/scenario',null].map(async route=>(await call(route?base+route:job.resultUrl,route==='/scenario'?{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({proposal:'C',moves:{}})}:{})).json()))
  const facts={types:report.typeCount,methodes:report.methodCount,calls:report.resolvedCalls,unresolved:report.unresolvedCalls,relations:graph.edges.filter(e=>e.relation!=='CONTAINS').length,propositions: opts.proposals.map(p=>({id:p.id,score:p.score,groupes:p.services.map(s=>[s.name,...s.types.map(id=>graph.nodes.find(n=>n.id===id).label)]),mesures:Object.fromEntries(p.metrics.metrics.map(m=>[m.id,m.value])),partage:p.metrics.metrics.find(m=>m.id==='shared').contributors.map(x=>graph.nodes.find(n=>n.id===x.nodeId).label)})),avant:Object.fromEntries(sc.metrics.before.metrics.map(m=>[m.id,m.value])),units:sc.metrics.after.units,stages:sc.stages.map(s=>s.title)}
  fs.writeFileSync('studio/exemple.json',JSON.stringify(facts,null,2))
  console.log(JSON.stringify(facts))
}
inspect().catch(e=>{console.error(e);process.exitCode=1})
