import numpy as np, wave, pathlib,json,uuid
base=pathlib.Path('assets/resources/sfx')
base.mkdir(exist_ok=True)
def meta(p,kind):
 f=pathlib.Path(str(p)+'.meta')
 if not f.exists():
  f.write_text(json.dumps(dict(ver='1.2.0' if kind=='directory' else '1.0.0',importer=kind,imported=True,uuid=str(uuid.uuid4()),files=[] if kind=='directory' else ['.json','.wav'],subMetas={},userData={}),indent=2))
meta(base,'directory')
rate=24000
rng=np.random.default_rng(187)
def noise(n,w):
 x=rng.standard_normal(n)
 return np.convolve(x,np.ones(w)/np.sqrt(w),mode='same')
def sound(name,secs,kind,n):
 t=np.arange(int(rate*secs))/rate
 u=t/secs; l=len(t)
 air=noise(l,2+n%5)
 bass=noise(l,57+n*4)
 click=noise(l,1)-noise(l,2)*.24
 env=np.exp(-(3+n%4)*u)
 if kind=='growl':
  f=135+n*4
  y=np.tanh(bass*1.2+.55*np.sin(6.28*f*t*(1-.4*u)))*(.6+.4*np.sin(t*(66+n))) * np.sin(np.pi*u)**.7
 elif kind=='boom':
  y=(bass+.55*noise(l,95)+.6*air*np.exp(-u*20))*env+np.sin(6.28*90*t*(1-.38*u))*env*.7
 elif kind=='metal':
  y=(.45*air+sum(np.sin(t*f*(1+n*.032)) for f in (2810,5191,8735,16317))*.18)*env+click*np.exp(-u*28)
 elif kind=='spark':
  y=(air*.4+click*np.maximum(0,np.sin((n+13)*t*23))**10+.3*np.sin(t*16000*np.exp(-u*2)))*env
 elif kind=='swish':
  y=(noise(l,11+n)+air*.32)*np.sin(np.pi*u)**3+air*.45*np.exp(-u*22)
 elif kind=='liquid':
  y=(noise(l,9)*.5+np.sin(t*1840*(1+u))*np.maximum(0,np.sin((n+6)*t*10))**5)*env
 else:
  y=(bass*.7+air*.4+click*np.exp(-u*30))*env
 y*=np.minimum(1,t*900)*np.minimum(1,(secs-t)*50)
 data=(y*27800/max(abs(y))).astype('<i2')
 path=base/(name+'.wav')
 with wave.open(str(path),'wb') as f:
  f.setparams((1,2,rate,0,'NONE',''));f.writeframes(data.tobytes())
 meta(path,'audio-clip')
for i,k in enumerate('hit swish metal swish spark boom growl hit liquid spark boom swish hit growl metal growl'.split()):
 sound('attack'+str(i),.15+.032*(i%5),k,i)
 sound('elite'+str(i),.55+.04*(i%6),['growl','liquid','metal','swish','spark','boom'][i%6],i+7)
for i,(name,(k,d)) in enumerate({'laser':('spark',.18),'chain_lightning':('spark',.32),'fire':('boom',.39),'ice':('metal',.35),'poison':('liquid',.33),'dark':('growl',.44),'summon':('swish',.5),'nuke':('boom',1.2),'mind_control':('swish',.7),'disassemble':('metal',.68),'warning':('spark',.5),'armor':('metal',.16),'impact':('hit',.14),'death':('swish',.24),'upgrade':('metal',.44),'base':('boom',.43),'meteor':('boom',.8),'tower':('hit',.18)}.items()):sound(name,d,k,i)

