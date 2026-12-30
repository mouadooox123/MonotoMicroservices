/** Development preview using the unchanged React build and the Laravel API. */
const http = require('node:http')
const fs = require('node:fs')
const path = require('node:path')
const root = path.resolve(__dirname, '../../frontend/dist')
const types = {'.html':'text/html; charset=utf-8','.js':'application/javascript','.css':'text/css','.svg':'image/svg+xml','.json':'application/json','.zip':'application/zip','.java':'text/plain','.woff2':'font/woff2'}
http.createServer((req,res)=>{
  if(req.url.startsWith('/api/')){
    const upstream=http.request({hostname:'127.0.0.1',port:8087,path:req.url,method:req.method,
      headers:{...req.headers,host:'127.0.0.1:8087'}},reply=>{
      res.writeHead(reply.statusCode,reply.headers)
      reply.pipe(res)
    })
    upstream.on('error',()=>{if(!res.headersSent)res.writeHead(503,{'content-type':'application/json'});res.end(JSON.stringify({message:'Laravel ne répond pas sur le port 8087.'}))})
    req.pipe(upstream)
    return
  }
  let relative
  try{relative=decodeURIComponent(new URL(req.url,'http://localhost').pathname)}catch{res.writeHead(400);res.end();return}
  let file=path.resolve(root,'.'+relative)
  if(!file.startsWith(root+path.sep)&&file!==root){res.writeHead(404);res.end();return}
  if(!fs.existsSync(file)||fs.statSync(file).isDirectory())file=path.join(root,'index.html')
  res.writeHead(200,{'content-type':types[path.extname(file)]||'application/octet-stream'})
  fs.createReadStream(file).pipe(res)
}).listen(8088,'127.0.0.1',()=>console.log('React inchangé + Laravel · http://127.0.0.1:8088'))
