from pathlib import Path
from zipfile import ZipFile, ZIP_DEFLATED, ZIP_STORED
root = Path(__file__).resolve().parent.parent
out = root / 'NeonSplit-revision.zip'
entries = [root/'Ouvrir-le-cours.html',root/'Projet-de-A-a-Z.html',root/'COMMENCER.txt',*sorted((root/'videos').glob('*.mp4'))]
assert len(entries)==18
with ZipFile(out,'w') as f:
    for p in entries:
        f.write(p,p.relative_to(root).as_posix(),ZIP_STORED if p.suffix=='.mp4' else ZIP_DEFLATED)
with ZipFile(out) as f:
    assert f.testzip() is None and len(f.namelist())==18
print('ZIP hors ligne valide',out.stat().st_size,'octets')
