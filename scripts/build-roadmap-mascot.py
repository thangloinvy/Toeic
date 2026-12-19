"""Generate the Roadmap Lottie. All texture uses the original approved WebP."""
import json
from pathlib import Path
from math import cos,pi,sin

END=57
def p(v): return {'a':0,'k':v}
def k(*steps):
    ease={'i':{'x':[.42],'y':[1]},'o':{'x':[.42],'y':[0]}}
    return {'a':1,'k':[{'t':t,'s':v if isinstance(v,list) else [v],**(ease if n+1<len(steps) else {'h':1})}
                       for n,(t,v) in enumerate(steps)]}
def tr(x=0,y=0,**kw):
    return dict(a=p([0,0,0]),p=p([x,y,0]),s=p([100,100,100]),r=p(0),o=p(100),sk=p(0),sa=p(0))|kw
def layer(i,name,ty=4,**kw): return dict(ddd=0,ip=0,op=END,st=0,sr=1,ty=ty,ind=i,nm=name)|kw
def rgb(h): return [round(int(h[i:i+2],16)/255,4) for i in (0,2,4)]+[1]
def c(v,i=None,o=None,closed=True): return {'v':v,'i':i or [[0,0]]*len(v),'o':o or [[0,0]]*len(v),'c':closed}
def path(*args,**kw): return {'ty':'sh','ks':p(c(*args,**kw))}
def ellipse(x,y,w,h): return {'ty':'el','d':1,'p':p([x,y]),'s':p([w,h])}
def stroke(h,w,opacity=100): return {'ty':'st','w':p(w),'c':p(rgb(h)),'o':p(opacity),'lc':2,'lj':2}
def fill(h): return {'ty':'fl','c':p(rgb(h)),'o':p(100),'r':1}
def g(name,*items,**kw): return {'ty':'gr','nm':name,'it':[*items,{'ty':'tr',**tr(**kw)}]}
def skin(x,y,w,h,light,dark):
    return g('Felt shade',ellipse(x,y,w,h),{'ty':'gf','o':p(100),'r':1,'t':1,'s':p([x,y-h/2]),'e':p([x,y+h/2]),
              'g':{'p':2,'k':p([0,*rgb(light)[:3],1,*rgb(dark)[:3]])}})
def eye(x,y,w,h,r): return g('Pupil',ellipse(0,0,w,h),fill('513018'),p=p([x,y]),r=p(r))
def lid(x,y): return g('Happy closed eye',path([[x-4,y+.5],[x,y-2],[x+4,y]],[[0,0],[-1.7,0],[-1.4,-1.7]],[[1.5,-1.6],[1.8,0],[0,0]],False),stroke('693c22',2.5))
def mask(points,mode='a'):
    return {'inv':False,'mode':mode,'pt':p(c(points)),'o':p(100),'x':p(0),'nm':'Bitmap cutout'}
def bmp(i,name,ks,points=None,mode='a'):
    return layer(i,name,2,refId='original',ks=ks,**({'hasMask':True,'masksProperties':[mask(points,mode)]} if points else {}))
l=skin(119.5,100,18,20,'e6b47b','f4c691')
r=skin(158.5,85,16.5,19,'dfae76','eeb983')
gaze=layer(2,'Look towards the ruler',ks=tr(o=k((0,0),(3,0),(9,100),(27,100),(34,0),(56,0))),shapes=[eye(122,97.5,9,14,-34),l,eye(161.2,82.5,7.8,13,-35),r])
hand=[(185,75),(188,69),(193,63),(197,59),(202,55),(207,54),(212,60),(211,67),(208,75),(210,80),(208,86),(205,92),(198,94),(190,91),(182,86),(180,83)]
wood=[(184,73),(186,69),(191,63),(198,58),(206,55),(211,61),(209,69),(206,75),(210,81),(207,88),(203,92),(196,92),(190,89),(184,86)]
hand_fade=k((0,0),(9,0),(13,100),(28,100),(33,0),(56,0))
hand_move=bmp(4,'Raise the pointing wrist',tr(184,86,a=p([184,86,0]),r=k((0,0),(9,0),(16,-13),(24,-10),(33,0),(56,0)),o=hand_fade),hand)
patch=bmp(3,'Ruler texture behind moving fingers',tr(0,-63,o=hand_fade),[(x,y+63) for x,y in wood])
star=[[round(214.8+(8.3 if j%2==0 else 3.9)*cos(-pi/2+j*pi/5),2),
       round(46.8+(8.3 if j%2==0 else 3.9)*sin(-pi/2+j*pi/5),2)] for j in range(10)]
mark=layer(5,'Ruler mark glints',ks=tr(o=k((0,0),(17,0),(22,100),(28,66),(36,0),(56,0))),shapes=[
  g('Star itself lights up',path(star),fill('ffdf78'),stroke('fff0b0',.95,90)),
  g('Golden halo',ellipse(214.5,46.8,19,19),stroke('ffca61',2.1,88)),
  g('Light on the tick',path([[192,48.7],[200,48.7],[207,48]],closed=False),stroke('ffe6a0',2.6,95)),
  g('Small rays',path([[219,33],[221,29]],closed=False),path([[226,42],[230,40]],closed=False),path([[223,55],[227,58]],closed=False),stroke('fff0b1',1.7,95))])
blink=layer(7,'Progress blink',ks=tr(o=k((0,0),(32,0),(36,100),(38,100),(41,0),(56,0))),shapes=[lid(119,100),l,lid(158,85),r])
# Keep a small overlap under the coat hem. The far foot supports the stance and
# both toe pivots stay anchored; only the heel portions rotate.
near=[(101,239),(131,240),(137,247),(137,272),(101,276)]
far=[(131,239),(153,236),(168,240),(167,251),(155,265),(139,268),(131,263)]
opening=[(99,244),(142,246),(169,239),(174,278),(98,278)]
def toe(i,name,x,y,theta,points):
    return bmp(i,name,tr(x,y,a=p([x,y,0]),r=k((0,0),(10,0),(17,theta),(23,theta*.94),(34,0),(56,0))),points)
near_toe=toe(8,'Near foot · toe planted',132,266,17,near)
far_toe=toe(9,'Far foot · toe planted',155,257,8,far)
body=bmp(1,'Still body and ruler',tr(),opening,'s')
data=dict(v='5.13.0',fr=30,ip=0,op=END,w=280,h=280,nm='Roadmap Sprout',ddd=0,
 markers=[dict(tm=0,cm='sprout-roadmap',dr=END)],assets=[dict(id='original',w=280,h=280,u='',p='',e=0)],
 layers=[blink,mark,hand_move,patch,gaze,body,near_toe,far_toe])
(Path(__file__).resolve().parents[1]/'src/components/mascots/mascot-sprout-roadmap.json').write_text(json.dumps(data,separators=(',',':'),ensure_ascii=False)+'\n')
