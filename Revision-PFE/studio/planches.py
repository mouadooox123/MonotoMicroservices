from pathlib import Path
from subprocess import run
p=Path(__file__).resolve().parent/'rendus'
shots=sorted(p.glob('??-?.jpg'))
for i in range(0,len(shots),16):
    run(['ffmpeg','-nostdin','-v','error','-y','-f','image2pipe','-c:v','mjpeg','-i','pipe:0','-vf','scale=380:-2,tile=4x4:padding=4:margin=0','-frames:v','1','-q:v','2',str(p/f'planche-{i//16}.jpg')],input=b''.join(x.read_bytes() for x in shots[i:i+16]),check=True)
