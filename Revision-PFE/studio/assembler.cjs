const fs=require('node:fs'),path=require('node:path'),{execFileSync}=require('node:child_process')
const chapters=require('./chapitres.cjs')
process.chdir(path.join(__dirname,'..'))
const ff=(...args)=>execFileSync('ffmpeg',['-nostdin','-hide_banner','-loglevel','error','-y',...args],{windowsHide:true})
const probe=file=>JSON.parse(execFileSync('ffprobe',['-v','error','-show_entries','stream=codec_name,width,height,duration,nb_frames,avg_frame_rate:chapter=start_time,end_time','-of','json',file],{windowsHide:true,encoding:'utf8'}))
const ok=(file,seconds,full=false)=>{
 const result=probe(file),[v,a]=result.streams
 if(!v||v.width!==1280||v.height!==720||!a||v.codec_name!=='h264'||a.codec_name!=='aac'||Math.abs(v.duration-seconds)>.07||Math.abs(a.duration-seconds)>.07||v.nb_frames!=seconds*24||full&&result.chapters.length!==15)throw Error(file+' '+JSON.stringify(result))
 console.log(file,Number(v.duration).toFixed(2),'s',v.nb_frames,'images',a.codec_name)
}
let cues=';FFMETADATA1\ntitle=NeonSplit · Comprendre et défendre le projet\n',sec=0,list=''
for(const ep of chapters){
 const file='videos/'+ep.name+'.mp4',raw='studio/rendus/'+ep.num+'.h264'
 if(!fs.existsSync(file)){if(process.argv.includes('--partiel'))continue;throw Error('Pas encore prêt '+file)}
 if(Math.abs(probe(file).streams[0].duration-ep.duration)>.05){
  const out='studio/rendus/'+ep.num+'-cadence.mp4'
  ff('-r','24','-i',raw,'-i',file,'-map','0:v','-map','1:a','-c','copy','-metadata','title=NeonSplit '+ep.num+' · '+ep.title,'-movflags','+faststart',out)
  ok(out,ep.duration);fs.copyFileSync(out,file)
 }
 ok(file,ep.duration)
 list+="file '../"+file+"'\nduration "+ep.duration+"\n"
 cues+='[CHAPTER]\nTIMEBASE=1/1000\nSTART='+sec*1000+'\nEND='+(sec+ep.duration)*1000+'\ntitle='+ep.num+' · '+ep.title+'\n'
 sec+=ep.duration
}
if(process.argv.includes('--partiel'))process.exit(0)
fs.writeFileSync('studio/videos.txt',list);fs.writeFileSync('studio/chapitres.txt',cues)
const complete='NeonSplit-cours-complet.mp4'
ff('-f','concat','-safe','0','-i','studio/videos.txt','-f','ffmetadata','-i','studio/chapitres.txt','-map','0:v','-map','0:a','-map_metadata','1','-map_chapters','1','-c','copy','-movflags','+faststart',complete)
ok(complete,sec,true)
