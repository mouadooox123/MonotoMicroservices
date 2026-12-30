const {spawnSync}=require('node:child_process')
const path=require('node:path'),fs=require('node:fs')
const java=process.env.NEONSPLIT_JAVA_BIN||'java'
const folder=path.resolve(__dirname,'../..')
const r=spawnSync(java,['-Dneonsplit.debug=true','-Xmx384m','-jar',path.join(folder,'analysis-engine/target/analysis-engine.jar')],{
 input:JSON.stringify({operation:'analyze',path:path.join(folder,'frontend/public/demo/ecommerce-monolith.zip'),filename:'ecommerce-monolith.zip'}),
 encoding:'utf8',maxBuffer:32*1024*1024,windowsHide:true})
console.log('exit',r.status,'stderr',r.stderr)
if(r.error)throw r.error
const lines=r.stdout.trim().split(/\r?\n/)
for(const line of lines){
 try {const f=JSON.parse(line);console.log(f.type,f.type==='result'?{types:f.data.report.typeCount}:f.data)}catch{console.log(line.slice(0,300))}
}
