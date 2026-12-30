const fs=require('node:fs'),path=require('node:path'),{pathToFileURL}=require('node:url'),{execFileSync}=require('node:child_process')
const {chromium}=require('../../frontend/node_modules/playwright-core')
const chapters=require('./chapitres.cjs')
process.chdir(path.join(__dirname,'..'))
for(const sub of ['videos','studio/rendus'])fs.mkdirSync(sub,{recursive:true})
const fps=24, sleep=ms=>new Promise(done=>setTimeout(done,ms))
const ff=(...args)=>execFileSync('ffmpeg',['-nostdin','-hide_banner','-loglevel','error','-y',...args],{stdio:'inherit',windowsHide:true})
async function render(){
const browser=await chromium.launch({executablePath:'C:/Program Files/Google/Chrome/Application/chrome.exe',headless:true,args:['--disable-background-timer-throttling','--disable-renderer-backgrounding']})
try{
 const page=await browser.newPage({viewport:{width:1280,height:720}})
 await page.goto(pathToFileURL(path.resolve('studio/planche.html')).href)
 await page.evaluate(()=>document.fonts.ready)
 const pending=process.argv.slice(2).map(Number).filter(Boolean)
 for(const ep of chapters){
   if(pending.length&&!pending.includes(ep.no))continue
   const file='studio/rendus/'+ep.num+'.h264',audio='studio/voix/'+ep.num+'.wav'
   for(let i=0;i<ep.scenes.length;i++){
     const data=await page.evaluate(({ep,i})=>{paint(ep,ep.scenes[i].at+5.3);return cv.toDataURL('image/jpeg',.92).split(',')[1]},{ep,i})
     fs.writeFileSync('studio/rendus/'+ep.num+'-'+i+'.jpg',Buffer.from(data,'base64'))
   }
   if(process.argv.includes('images'))continue
   const start=Date.now()
   fs.writeFileSync(file,Buffer.alloc(0))
   await page.evaluate(async ({fps,ep})=>{
     window.vidChunks=[];window.error=null
     window.enc=new VideoEncoder({output:chunk=>{const bytes=new Uint8Array(chunk.byteLength);chunk.copyTo(bytes);window.vidChunks.push(bytes)},error:err=>{window.error=err.message}})
     enc.configure({codec:'avc1.42001f',width:1280,height:720,framerate:fps,bitrate:1420000,hardwareAcceleration:'prefer-software',avc:{format:'annexb'},latencyMode:'realtime'})
     window.nextPart=async(start,end)=>{
       for(let frame=start;frame<end;frame++){
         paint(ep,frame/fps)
         const vf=new VideoFrame(cv,{timestamp:Math.round(frame*1e6/fps),duration:Math.round(1e6/fps)})
         enc.encode(vf,{keyFrame:frame%(2*fps)===0||ep.scenes.some(s=>s.at*fps===frame)})
         vf.close()
         while(enc.encodeQueueSize>6)await new Promise(r=>setTimeout(r,3))
         if(window.error)throw new Error(window.error)
       }
       await enc.flush()
       const data=await new Promise(ok=>{const r=new FileReader();r.onload=()=>ok(r.result.split(',')[1]);r.readAsDataURL(new Blob(vidChunks))})
       vidChunks.length=0
       return data
     }
   },{fps,ep})
   for(let f=0;f<ep.duration*fps;f+=4*fps){
     const part=await page.evaluate(([start,end])=>nextPart(start,end),[f,Math.min(f+4*fps,ep.duration*fps)])
     fs.appendFileSync(file,Buffer.from(part,'base64'))
   }
   await page.evaluate(()=>enc.close())
   let n=0;while(!fs.existsSync(audio)&&n++<360)await sleep(2500)
   if(!fs.existsSync(audio))throw Error('Piste manquante '+ep.num)
   ff('-r',String(fps),'-i',file,'-i',audio,'-c:v','copy','-af','aformat=channel_layouts=mono,loudnorm=I=-18:TP=-4:LRA=8,aresample=48000,alimiter=limit=0.65:level=false:latency=true','-ac','1','-ar','48000','-c:a','aac','-b:a','112k','-metadata','title=NeonSplit '+ep.num+' · '+ep.title,'-movflags','+faststart','videos/'+ep.name+'.mp4')
   console.log('Vidéo '+ep.num+' · '+ep.duration+' s en '+Math.round((Date.now()-start)/1000)+' s')
 }
}finally{await browser.close()}
}
render().catch(e=>{console.error(e);process.exitCode=1})
