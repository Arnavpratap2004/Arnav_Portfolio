#!/usr/bin/env python3
"""Bake correct, static fallbacks from this checkout's original shaders.

Linux: libEGL, EGL Mesa, libGLESv2, NumPy, Pillow/WebP. Run from anywhere.
Only pass --write to regenerate the checked-in public/fallback files.
"""
from pathlib import Path
import argparse
import hashlib
import json
import math
import re
import numpy as np
from PIL import Image
from egl_still import Stage, G

ROOT=Path(__file__).resolve().parents[3]
FIXED=7.25
precision='precision highp float;\n'
builtin=precision+'uniform mat4 projectionMatrix;uniform mat4 modelViewMatrix;attribute vec3 position;attribute vec2 uv;\n'
quad=np.array([[-1,-1],[1,-1],[-1,1],[-1,1],[1,-1],[1,1]],np.float32)
uv=(quad+1)/2
q3=np.column_stack((quad,np.zeros(6)))
C=lambda v: np.array([(v>>16)&255,(v>>8)&255,v&255])/255
def linear(v):
    v=np.asarray(v)
    return np.where(v>0.04045,((v+.055)/1.055)**2.4,v/12.92)
def proj(fov,aspect,near,far):
    p=np.zeros((4,4)); f=1/math.tan(math.radians(fov)*.5)
    p[0,0],p[1,1],p[2,2],p[2,3],p[3,2]=f/aspect,f,(far+near)/(near-far),2*far*near/(near-far),-1
    return p
def zmove(z):
    m=np.eye(4);m[2,3]=z;return m
def shader(src,name):
    t=re.search(r'const\s+'+name+r'\s*=\s*`(.*?)`',src,re.S)
    if not t: raise ValueError('Shader missing: '+name)
    return t[1]
def uses(s,p,unif):
    for key,val in unif.items():s.set(p,key,val)
def read_src(file):
    return (ROOT/'components/ui'/(file+'.tsx')).read_text()
def blend():
    G.glEnable(0x0BE2)
    # Three's non-premultiplied additive material.
    G.glBlendFuncSeparate(0x0302,1,1,1)
def quad3(s,p,perspective,mv,w,h):
    uses(s,p,{'projectionMatrix':perspective,'modelViewMatrix':mv})
    s.attribute(p,'position',q3*np.array([w,h,1]));s.attribute(p,'uv',uv)
    G.glDrawArrays(0x0004,0,6)
def to_webp(rgb,dst,quality):
    from io import BytesIO
    b=BytesIO();Image.fromarray(rgb,'RGB').save(b,'WEBP',quality=quality,method=4)
    data=b.getvalue()
    if dst is not None:dst.write_bytes(data)
    return {'bytes':len(data),'sha256':hashlib.sha256(data).hexdigest(),
            'dimensions':[rgb.shape[1],rgb.shape[0]],
            'meanRGB':[round(float(v),2) for v in rgb.mean(axis=(0,1))],
            'p95':round(float(np.percentile(rgb,95)),2)}
def waves(s):
    src=read_src('LineWaves')
    p=s.program(shader(src,'vertexShader'),shader(src,'fragmentShader'))
    # Read all Appearance props from the actual parent, not independently chosen mock values.
    experience=(ROOT/'components/sections/Experience.tsx').read_text()
    block=experience.split('<LineWaves',1)[1].split('/>',1)[0]
    def prop(k):return float(re.search(r'\b'+k+r'=\{(-?[.\d]+)\}',block)[1])
    def hexprop(k):return C(int(re.search(r'\b'+k+r'="#([A-Fa-f0-9]+)"',block)[1],16))
    uniforms={'uTime':FIXED,'uResolution':(s.w,s.h,s.w/s.h),'uMouse':(.5,.5),
        'uRotation':math.radians(prop('rotation')),'uEnableMouse':'enableMouseInteraction' in block}
    for k,v in [('Speed','speed'),('InnerLines','innerLineCount'),('OuterLines','outerLineCount'),
                ('WarpIntensity','warpIntensity'),('EdgeFadeWidth','edgeFadeWidth'),('ColorCycleSpeed','colorCycleSpeed'),
                ('Brightness','brightness'),('MouseInfluence','mouseInfluence')]: uniforms['u'+k]=prop(v)
    for i in range(1,4): uniforms['uColor'+str(i)]=hexprop('color'+str(i))
    s.clear((0,0,0,0));uses(s,p,uniforms);s.attribute(p,'position',quad);s.attribute(p,'uv',uv)
    G.glDrawArrays(0x0004,0,6)
    a=s.image()/255; rgb=a[:,:,:3]*a[:,:,3:]+C(0x06090F)*(1-a[:,:,3:])
    return np.rint(np.clip(rgb,0,1)*255).astype(np.uint8)
def glass(s,mobile=False):
    src=read_src('GlassBackground')
    s.clear((*linear(C(0x030712)),1));blend()
    projection=proj(45,s.w/s.h,.1,100)
    # Original perspective plane, texture inputs and source shader. TextureLoader's standard flipY.
    cp=s.program(builtin+shader(src,'causticsVert'),precision+shader(src,'causticsFrag'))
    s.texture(0,Image.open(ROOT/'public/assets/noise.webp'))
    uses(s,cp,{'tNoise':0,'uTime':FIXED})
    quad3(s,cp,projection,zmove(-15),15,10)
    pp=s.program(builtin+shader(src,'partVert'),precision+shader(src,'partFrag'))
    uses(s,pp,{'uTime':FIXED,'uMouse':(.5,.5),'projectionMatrix':projection,'modelViewMatrix':zmove(-10)})
    count=180 if mobile else 360
    rng=np.random.default_rng(42);r=rng.random((count,7))
    s.attribute(pp,'position',(r[:,:3]-.5)*[20,15,5]+[0,0,-2]);s.attribute(pp,'aRandomness',r[:,3:6]*2)
    s.attribute(pp,'aSize',r[:,6:]*.5+.1)
    G.glDrawArrays(0,0,count)
    s.texture(0)  # render target becomes tDiffuse, mirroring EffectComposer's two passes.
    s.texture(1,Image.open(ROOT/'public/assets/fracture.webp'))
    G.glDisable(0x0BE2)
    fp=s.program(builtin+shader(src,'fractVert'),precision+shader(src,'fractFrag'))
    uses(s,fp,{'uTime':FIXED,'uMouse':(.5,.5),'uResolution':(s.w,s.h),'tDiffuse':0,'tFracture':1})
    quad3(s,fp,np.eye(4),np.eye(4),1,1)
    return s.image()[:,:,:3]
def nebula(s):
    src=read_src('ParticleNebula')
    vs=re.findall(r'vertexShader:\s*`(.*?)`',src,re.S);fs=re.findall(r'fragmentShader:\s*`(.*?)`',src,re.S)
    if len(vs)!=2 or len(fs)!=2:raise ValueError('Expected original particle and dust shaders')
    # Original 30-cluster desktop scene; deterministic random sample rather than new visual design.
    rng=np.random.default_rng(213)
    palette=linear(np.array([C(h) for h in [0x3b82f6,0x8b5cf6,0xc026d3,0x06b6d4,0xf59e0b,0x10b981]]))
    projection=proj(75,s.w/s.h,1,3000);s.clear((0,0,0,0));blend()
    p=s.program(builtin+vs[0],precision+fs[0])
    pos=[];cols=[];sizes=[]
    for _ in range(30):
        center=(rng.random(3)-.5)*[4000,4000,3000]+[0,0,400]
        color=palette[rng.integers(0,6)]
        r=rng.random((500,8));rr=r[:,0]**2*400;theta=r[:,1]*math.tau;phi=np.arccos(2*r[:,2]-1)
        pos.append(center+rr[:,None]*np.column_stack([np.sin(phi)*np.cos(theta),np.sin(phi)*np.sin(theta),np.cos(phi)]))
        cols.append(np.where(r[:,3:4]>.85,1.,color*(.6+r[:,4:5]*.6)))
        sizes.append((r[:,5:6]*15+5)*np.where(r[:,6:7]>.95,4.,1.))
    for k,v in [('position',pos),('color',cols),('size',sizes)]:s.attribute(p,k,np.vstack(v))
    uses(s,p,{'time':0.,'projectionMatrix':projection,'modelViewMatrix':zmove(-800)})
    G.glDrawArrays(0,0,15000)
    p=s.program(builtin+vs[1],precision+fs[1]);r=rng.random((200,5))
    s.attribute(p,'position',(r[:,:3]-[.5,.5,0])*[4000,4000,800]+[0,0,200])
    s.attribute(p,'size',r[:,3:4]*60+30);s.attribute(p,'color',palette[(r[:,4]*6).astype(int)])
    uses(s,p,{'projectionMatrix':projection,'modelViewMatrix':zmove(-800)})
    G.glDrawArrays(0,0,200)
    # Three's default context uses premultipliedAlpha at presentation. Overlay its transparent
    # output on the exact section color rather than on generic black.
    a=s.image()/255;rgb=a[:,:,:3]+C(0x06090F)*(1-a[:,:,3:])
    return np.rint(np.clip(rgb,0,1)*255).astype(np.uint8)

def main():
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--write',action='store_true');parser.add_argument('--only',nargs='*')
    opt=parser.parse_args()
    specs=[('line-waves',1160,920,waves,87),('glass-desktop',1120,896,glass,80),
           ('glass-mobile',360,1250,lambda s:glass(s,True),83),('particle-nebula',1280,800,nebula,81)]
    report={}
    for key,w,h,render,quality in specs:
        if opt.only and key not in opt.only:continue
        s=Stage(w,h)
        try:
            for tag,i in [('renderer',0x1F01),('version',0x1F02)]:report[tag]=G.glGetString(i).decode()
            rgb=render(s);dest=ROOT/'public/fallback'/(key+'.webp')
            record=to_webp(rgb,dest if opt.write else None,quality)
            if not opt.write:
                same=hashlib.sha256(dest.read_bytes()).hexdigest()==record['sha256']
                if not same:raise AssertionError('Different encoded output for '+key+' (driver/encoder differences may require a visual comparison)')
            report[key]=record
        finally:s.close()
    print(json.dumps(report,indent=2))
if __name__=='__main__':main()
