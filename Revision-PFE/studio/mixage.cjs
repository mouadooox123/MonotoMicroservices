const {execFileSync}=require('node:child_process')
const chapters=require('./chapitres.cjs')
for(const ep of chapters){
 const file='studio/rendus/'+ep.num+'.h264',audio='studio/voix/'+ep.num+'.wav'
 const out='videos/'+ep.name+'.mp4'
 execFileSync('ffmpeg',['-loglevel','error','-nostdin','-y','-r','24','-i',file,'-i',audio,'-c:v','copy','-af','aformat=channel_layouts=mono,loudnorm=I=-18:TP=-4:LRA=8,aresample=48000,alimiter=limit=0.65:level=false:latency=true','-ac','1','-ar','48000','-c:a','aac','-b:a','112k','-metadata','title=NeonSplit '+ep.num+' · '+ep.title,'-movflags','+faststart',out],{windowsHide:true})
 const text=execFileSync('ffmpeg',['-nostdin','-hide_banner','-loglevel','info','-i',out,'-vn','-af','ebur128=peak=true:framelog=verbose','-f','null','-'],{windowsHide:true,stdio:['ignore','ignore','pipe']})
 console.log(ep.num,'OK')
}
require('./assembler.cjs')
