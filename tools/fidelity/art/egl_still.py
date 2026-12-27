"""A tiny surfaceless, single-frame OpenGL ES runner for the original portfolio shaders.
Not browser automation. No GPU or SDK headers are required on Mesa Linux.
"""
from ctypes import (CDLL, POINTER as P, byref, c_char_p as string, c_float as F,
                    c_int as I, c_uint as U, c_ubyte as B, c_void_p as Ptr)
import os
import numpy as np

os.environ.setdefault('EGL_PLATFORM', 'surfaceless')
os.environ.setdefault('LIBGL_ALWAYS_SOFTWARE', '1')
os.environ.setdefault('LP_NUM_THREADS', '2')
E = CDLL('libEGL.so.1')
G = CDLL('libGLESv2.so.2')

def api(lib, name, ret, *arg):
    fn = getattr(lib, name)
    fn.restype, fn.argtypes = ret, list(arg)
    return fn

def sig(lib, rows):
    for name, ret, *args in rows: api(lib, name, ret, *args)

sig(E, [
 ('eglGetDisplay',Ptr,Ptr),('eglInitialize',U,Ptr,P(I),P(I)),('eglBindAPI',U,U),
 ('eglChooseConfig',U,Ptr,P(I),P(Ptr),I,P(I)),('eglCreateContext',Ptr,Ptr,Ptr,Ptr,P(I)),
 ('eglCreatePbufferSurface',Ptr,Ptr,Ptr,P(I)),('eglMakeCurrent',U,Ptr,Ptr,Ptr,Ptr),
 ('eglDestroyContext',U,Ptr,Ptr),('eglDestroySurface',U,Ptr,Ptr),('eglTerminate',U,Ptr),
 ('eglGetError',I)])
sig(G, [
 ('glGetString',string,U),('glGetError',U),('glGetIntegerv',None,U,P(I)),
 ('glCreateShader',U,U),('glShaderSource',None,U,I,P(string),P(I)),('glCompileShader',None,U),
 ('glGetShaderiv',None,U,U,P(I)),('glGetShaderInfoLog',None,U,I,P(I),Ptr),
 ('glCreateProgram',U),('glAttachShader',None,U,U),('glLinkProgram',None,U),
 ('glGetProgramiv',None,U,U,P(I)),('glGetProgramInfoLog',None,U,I,P(I),Ptr),
 ('glUseProgram',None,U),('glDeleteShader',None,U),
 ('glGetAttribLocation',I,U,string),('glGetUniformLocation',I,U,string),
 ('glUniform1f',None,I,F),('glUniform1i',None,I,I),('glUniform2f',None,I,F,F),
 ('glUniform3f',None,I,F,F,F),('glUniformMatrix4fv',None,I,I,B,Ptr),
 ('glGenBuffers',None,I,P(U)),('glBindBuffer',None,U,U),('glBufferData',None,U,Ptr,Ptr,U),
 ('glEnableVertexAttribArray',None,U),('glDisableVertexAttribArray',None,U),
 ('glVertexAttribPointer',None,U,I,U,B,I,Ptr),('glViewport',None,I,I,I,I),
 ('glClearColor',None,F,F,F,F),('glClear',None,U),('glEnable',None,U),('glDisable',None,U),
 ('glBlendFuncSeparate',None,U,U,U,U),('glDrawArrays',None,U,I,I),
 ('glGenTextures',None,I,P(U)),('glBindTexture',None,U,U),('glActiveTexture',None,U),
 ('glTexParameteri',None,U,U,I),('glGenerateMipmap',None,U),('glPixelStorei',None,U,I),
 ('glTexImage2D',None,U,I,I,I,I,I,U,U,Ptr),('glCopyTexImage2D',None,U,I,U,I,I,I,I,I),
 ('glReadPixels',None,I,I,I,I,U,U,Ptr),('glFinish',None),
])

def attrs(pairs):
    return (I*(len(pairs)+1))(*pairs,0x3038)
def check(x):
    if not x: raise RuntimeError(f'EGL error: {E.eglGetError():#x}')
    return x

class Stage:
    def __init__(self,w,h):
        self.w,self.h=w,h
        self.d=check(E.eglGetDisplay(None))
        check(E.eglInitialize(self.d,None,None));check(E.eglBindAPI(0x30A0))
        cfg,n=Ptr(),I()
        check(E.eglChooseConfig(self.d,attrs([0x3033,1,0x3040,4,0x3024,8,0x3023,8,0x3022,8,0x3021,8]),byref(cfg),1,byref(n)))
        if not n.value: raise RuntimeError('No EGL RGBA8 ES2 pbuffer config')
        self.ctx=check(E.eglCreateContext(self.d,cfg,None,attrs([0x3098,2])))
        self.surface=check(E.eglCreatePbufferSurface(self.d,cfg,attrs([0x3057,w,0x3056,h])))
        check(E.eglMakeCurrent(self.d,self.surface,self.surface,self.ctx))
        G.glViewport(0,0,w,h);self.attribs=[]
        G.glPixelStorei(0x0CF5,1);G.glPixelStorei(0x0D05,1)
    def clear(self,rgba):
        G.glClearColor(*rgba);G.glClear(0x4000)
    def close(self):
        E.eglMakeCurrent(self.d,None,None,None);E.eglDestroySurface(self.d,self.surface)
        E.eglDestroyContext(self.d,self.ctx);E.eglTerminate(self.d)
    def program(self,v,f):
        p=G.glCreateProgram()
        for sid,src in [(0x8B31,v),(0x8B30,f)]:
            ptr=string(src.encode());s=G.glCreateShader(sid)
            G.glShaderSource(s,1,byref(ptr),None);G.glCompileShader(s)
            ok=I();G.glGetShaderiv(s,0x8B81,byref(ok))
            if not ok.value:
                log=(B*4096)();G.glGetShaderInfoLog(s,4096,None,log)
                raise RuntimeError(bytes(log).split(b'\x00')[0].decode())
            G.glAttachShader(p,s);G.glDeleteShader(s)
        G.glLinkProgram(p);ok=I();G.glGetProgramiv(p,0x8B82,byref(ok))
        if not ok.value:
            log=(B*4096)();G.glGetProgramInfoLog(p,4096,None,log)
            raise RuntimeError(bytes(log).split(b'\x00')[0].decode())
        for loc in self.attribs:G.glDisableVertexAttribArray(loc)
        self.attribs=[];G.glUseProgram(p);return p
    def set(self,p,k,v):
        loc=G.glGetUniformLocation(p,k.encode())
        if loc<0:return
        if isinstance(v,(int,bool)):G.glUniform1i(loc,v)
        elif isinstance(v,(float,np.floating)):G.glUniform1f(loc,v)
        elif np.shape(v)==(4,4):
            m=np.ascontiguousarray(v.T,dtype=np.float32)
            G.glUniformMatrix4fv(loc,1,0,m.ctypes.data_as(Ptr))
        else: [None,None,G.glUniform2f,G.glUniform3f][len(v)](loc,*v)
    def attribute(self,p,k,values):
        loc=G.glGetAttribLocation(p,k.encode())
        if loc<0:return
        a=np.ascontiguousarray(values,dtype=np.float32)
        bid=U();G.glGenBuffers(1,byref(bid));G.glBindBuffer(0x8892,bid)
        G.glBufferData(0x8892,a.nbytes,a.ctypes.data_as(Ptr),0x88E4)
        G.glVertexAttribPointer(loc,a.shape[-1],0x1406,0,0,None)
        G.glEnableVertexAttribArray(loc);self.attribs.append(loc)
    def texture(self,idx,image=None):
        G.glActiveTexture(0x84C0+idx)
        tid=U();G.glGenTextures(1,byref(tid));G.glBindTexture(0x0DE1,tid)
        for x in (0x2802,0x2803): G.glTexParameteri(0x0DE1,x,0x2901 if image is not None else 0x812F)
        G.glTexParameteri(0x0DE1,0x2801,0x2703 if image is not None else 0x2601)
        G.glTexParameteri(0x0DE1,0x2800,0x2601)
        if image is None: G.glCopyTexImage2D(0x0DE1,0,0x1908,0,0,self.w,self.h,0)
        else:
            a=np.ascontiguousarray(np.flipud(np.asarray(image.convert('RGBA'))),dtype=np.uint8)
            G.glTexImage2D(0x0DE1,0,0x1908,a.shape[1],a.shape[0],0,0x1908,0x1401,a.ctypes.data_as(Ptr))
            G.glGenerateMipmap(0x0DE1)
        return tid.value
    def image(self):
        a=np.empty((self.h,self.w,4),np.uint8)
        G.glFinish();G.glReadPixels(0,0,self.w,self.h,0x1908,0x1401,a.ctypes.data_as(Ptr))
        err=G.glGetError()
        if err:raise RuntimeError(f'GL {err:#x}')
        return np.flipud(a).copy()
