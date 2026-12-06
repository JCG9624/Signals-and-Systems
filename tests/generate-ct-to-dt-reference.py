"""Independent numerical fixtures from SciPy's cont2discrete implementation."""
from pathlib import Path
import json
import subprocess
import numpy as np
from scipy import signal

ROOT=Path(__file__).resolve().parents[1]
presets=json.loads(subprocess.check_output(['node','--input-type=module','-e',"import {PRESETS} from './studios/ct-to-dt/numerics.mjs';console.log(JSON.stringify(PRESETS))"],cwd=ROOT,text=True))
models={key:{'num':p['num'],'den':p['den']} for key,p in presets.items()}
models['fourth']={'num':[2,.5,1],'den':np.poly([-1,-2,-3,-4]).tolist()}
models['repeated']={'num':[1],'den':np.poly([-1,-1,-1,-1]).tolist()}
methods=['zoh','foh','impulse','tustin','prewarp','forward','backward','gbt']
fixtures=[]
for name,p in models.items():
 for T in [.04,.22,.7]:
  A,B,C,D=signal.tf2ss(p['num'],p['den'])
  for method in methods:
   if method=='impulse' and np.any(D):continue
   options={'prewarp':.2/T,'alpha':.67}
   dt=T
   scipy_method={'tustin':'bilinear','prewarp':'bilinear','forward':'euler','backward':'backward_diff','gbt':'gbt'}.get(method,method)
   if method=='prewarp':dt=np.tan(np.pi*options['prewarp']*T)/(np.pi*options['prewarp'])
   ds=signal.cont2discrete((A,B,C,D),dt,method=scipy_method,alpha=.67)
   ad,bd,cd,dd,_=ds
   values=[]
   for f in [.013,.07/T,.21/T,.43/T]:
    z=np.exp(2j*np.pi*f*T)
    h=(cd@np.linalg.solve(z*np.eye(len(ad))-ad,bd)+dd)[0,0]
    values.append({'f':float(f),'re':float(h.real),'im':float(h.imag)})
   x=np.zeros(len(ad));step=[]
   for n in range(18):
    step.append(float((cd@x+dd.reshape(-1))[0]));x=ad@x+bd.reshape(-1)
   fixtures.append({'name':name,'num':p['num'],'den':p['den'],'method':method,'T':T,'options':options,'frequency':values,'step':step})
(ROOT/'tests/ct-to-dt-scipy-reference.json').write_text(json.dumps(fixtures,separators=(',',':')))
print(f'Generated {len(fixtures)} independent SciPy conversion cases.')
