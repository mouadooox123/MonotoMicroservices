from pathlib import Path
import subprocess as sp, json, array, math, statistics
root=Path(__file__).resolve().parent.parent
timeline=json.loads((root/'studio/narration.json').read_text(encoding='utf-8'))
def run(args):
    return sp.check_output(['ffmpeg','-v','error','-xerror','-nostdin',*args])
for i,video in enumerate(sorted((root/'videos').glob('*.mp4')),1):
    pcm=array.array('h',run(['-i',str(video),'-vn','-ar','8000','-ac','1','-f','s16le','-']))
    rms=[math.sqrt(sum(v*v for v in pcm[k:k+800])/800) for k in range(0,len(pcm)-799,800)]
    peaks=max(abs(max(pcm)),abs(min(pcm)))
    norm=round(20*math.log10(statistics.mean(rms)/32768),1)
    parts=[]; at=0
    for seconds,text in timeline[i]:
        n=sum(r>105 for r in rms[at*10:(at+seconds)*10])
        parts.append(round(100*n/(10*seconds)))
        at+=seconds
    print(i, 'activité par scène',parts,'niveau',norm,'dB','crête',round(20*math.log10(peaks/32768),1),'dB')
    assert min(parts)>30 and peaks<32767 and abs(len(pcm)/8000-at)<.05
run(['-i',str(root/'NeonSplit-cours-complet.mp4'),'-map','0:v','-map','0:a','-f','null','-'])
print('Décodage complet réussi.')
