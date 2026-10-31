"""Validate gradients, learning on unseen synthetic data and JS/Python inference parity."""
import importlib.util, json, subprocess, tempfile
from pathlib import Path
import numpy as np
spec=importlib.util.spec_from_file_location('trainer',Path(__file__).with_name('train-capture.py'));m=importlib.util.module_from_spec(spec);spec.loader.exec_module(m)
rng=np.random.default_rng(3);x=rng.normal(0,.12,24000)
target=[np.array([.7,.2,-.1,1.5,.1,.8])];y,_=m.forward(x,target)
weights=[np.array([.9,.1,0,1.1,.03,.9])];loss,g=m.gradients(x[:512],y[:512],weights)
for j in range(6):
    eps=1e-5;w=weights[0];w[j]+=eps;a=m.gradients(x[:512],y[:512],weights)[0];w[j]-=2*eps;b=m.gradients(x[:512],y[:512],weights)[0];w[j]+=eps
    assert abs((a-b)/(2*eps)-g[0][j])<1e-5,(j,g[0][j])
learned,report=m.train(x,y,stages=1,taps=3,steps=250)
assert report['validationESR']<report['initialValidationESR']*.1,report
model={'format':'capzule-capture-v1','name':'synthetic verification','sampleRate':48000,'stages':[{'taps':learned[0][:-3].tolist(),'drive':float(learned[0][-3]),'bias':float(learned[0][-2]),'gain':float(learned[0][-1])}]}
core=Path(__file__).resolve().parents[1]/'src/models/capture-core.js'
program="const fs=require('node:fs'),C=require(process.argv[1]),d=JSON.parse(fs.readFileSync(0,'utf8')),p=new C.Processor(d.model,1);process.stdout.write(JSON.stringify(d.x.map(x=>p.sample(x))));"
actual=json.loads(subprocess.run(['node','-e',program,str(core)],input=json.dumps({'model':model,'x':x[:2048].tolist()}),capture_output=True,text=True,check=True).stdout)
expected,_=m.forward(x[:2048],learned);assert np.max(np.abs(expected-actual))<1e-10
print(json.dumps({**report,'gradientCheck':True,'pythonJsMaxError':float(np.max(np.abs(expected-actual)))}))
