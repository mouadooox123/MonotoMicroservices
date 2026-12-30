"""Transfer a completed private Sound result over a non-terminal stdin pipe."""
from pathlib import Path
import subprocess, sys, json
here = Path(__file__).parent / "voix"
helper = Path(sys.argv[1])
job = here / (sys.argv[2] + ".pending")
raw = job.read_bytes()
job.unlink()
for link in json.loads(raw.decode("utf-8-sig")):
    path = here / link["name"]
    if not path.is_file():
        r = subprocess.run([sys.executable, "-I", str(helper)], cwd=here, input=json.dumps(link).encode(), capture_output=True, timeout=100)
        if r.returncode:
            sys.exit("Transfert Sound non confirmé")
    if path.stat().st_size != link["size"]:
        sys.exit("Taille inattendue")
    suffix = ".wav" if link["mimeType"] == "audio/wav" else ".dat"
    out = here / (sys.argv[2] + suffix)
    if not out.exists(): path.rename(out)
    print(out.name, out.stat().st_size)
