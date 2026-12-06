"""Version the local module graph so each published edit reaches browser caches."""
from pathlib import Path
import hashlib
import re

ROOT=Path(__file__).resolve().parents[1]
DIST=ROOT/'studios/ct-to-dt'
def digest(file):return hashlib.sha256(file.read_bytes()).hexdigest()[:12]
def replace_import(file,name,version):
 text=file.read_text()
 text=re.sub(r'\./'+re.escape(name)+r'(?:\?v=[a-f0-9]+)?',f'./{name}?v={version}',text)
 file.write_text(text)

version=digest(DIST/'numerics.mjs')
for name in ['charts.mjs','app.mjs']:replace_import(DIST/name,'numerics.mjs',version)
replace_import(DIST/'app.mjs','charts.mjs',digest(DIST/'charts.mjs'))
html=(ROOT/'CT_to_DT_Conversion_Studio.html').read_text()
for name in ['app.mjs','styles.css']:
 html=re.sub(r'(?<=["\"])studios/ct-to-dt/'+re.escape(name)+r'(?:\?v=[a-f0-9]+)?','studios/ct-to-dt/'+name+'?v='+digest(DIST/name),html)
(ROOT/'CT_to_DT_Conversion_Studio.html').write_text(html)
print('Updated content versions for the local module graph and stylesheet.')
