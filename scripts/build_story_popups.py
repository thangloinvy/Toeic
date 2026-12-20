"""Offline art pipeline. Run with Blender 4.3's Python (or bpy 4.3 + numpy<2).
Each board is one vertex-painted paper cutout mesh. No runtime texture downloads.
"""
from math import sin, cos, pi
from pathlib import Path
from random import Random

import bpy

OUT = Path(__file__).resolve().parents[1] / "src/components/student/book3d"
GOLD, INK, RED, PAPER = "ffda80", "172e45", "b73a32", "ffebbf"


class Board:
    def __init__(self, name, depth):
        self.name = name
        self.depth = depth
        self.vertices, self.faces, self.colors = [], [], []

    def cut(self, path, color, z=0, thickness=.022):
        # XY drawing coordinates, Z towards viewer. Convert to Blender Z-up.
        n, start = len(path), len(self.vertices)
        if sum(x*v-y*u for (x,y),(u,v) in zip(path,path[1:]+path[:1])) < 0:
            path = path[::-1]
        rgb = [int(color[i:i+2],16)/255 for i in (0,2,4)]
        for d in (z, z-thickness):
            self.vertices.extend((x,-d,y) for x,y in path)
            self.colors.extend([(*rgb,1)]*n)
        self.faces.extend([tuple(range(start,start+n)),tuple(reversed(range(start+n,start+2*n)))])
        for i in range(n):
            a, b = start+i, start+(i+1)%n
            self.faces.append((a,a+n,b+n,b))

    def rect(self, x, y, w, h, color, z=0):
        self.cut([(x,y),(x+w,y),(x+w,y+h),(x,y+h)],color,z)

    def disk(self,x,y,r,color,z=0,n=12):
        self.cut([(x+r*cos(i*2*pi/n),y+r*sin(i*2*pi/n)) for i in range(n)],color,z)

    def finish(self):
        mesh = bpy.data.meshes.new(self.name)
        mesh.from_pydata(self.vertices, [], self.faces)
        mesh.update()
        attr = mesh.color_attributes.new(name='Color', type='BYTE_COLOR', domain='POINT')
        for vertex, color in zip(attr.data, self.colors):
            vertex.color_srgb = color
        obj = bpy.data.objects.new(self.name, mesh)
        bpy.context.collection.objects.link(obj)
        obj.location.y = -self.depth


def sky():
    b = Board('Moon',-1.48)
    b.rect(-.75,0,.02,1.64,"ac905f")
    b.disk(-.74,1.98,.72,GOLD,.03,48)
    for x,y,s in [(-1.74,1.72,.9),(.46,2.04,.68),(1.95,1.36,.7)]:
        b.rect(x-.01,0,.02,y,"718999",.04)
        b.cut([(x+s*u,y+s*v) for u,v in [(-.86,0),(-.55,.08),(-.45,.2),(-.3,.23),(-.19,.19),(-.07,.32),(.15,.33),(.29,.25),(.37,.12),(.6,.09),(.84,0)]],"8daebe",.07)
    b.finish()


def harbor(rng):
    b = Board('City',-.86)
    for i in range(19):
        x = -2.56+i*.27
        h = .48+rng.random()*.62+(.66 if i==10 else 0)
        b.rect(x,0,.269,h,["243653","345c75","193c58"][i%3])
        if i%5 == 0:
            b.rect(x+.11,h,.05,.22,INK)
        for j in range(3,int(h*8)):
            if rng.random()>.3:
                b.rect(x+.065+(j%2)*.096,j*.12,.041,.062,GOLD,.03)
    b.finish()
    b = Board('Beacon',-.21)
    b.cut([(1.21,0),(1.46,1.51),(1.83,1.51),(2.09,0)],PAPER)
    for y in (.31,.92):
        d=.43-y*.16
        b.cut([(1.65-d,y),(1.65+d,y),(1.59+d,y+.28),(1.71-d,y+.28)],RED,.03)
    b.rect(1.29,1.48,.71,.12,INK,.04)
    b.rect(1.43,1.6,.44,.36,GOLD)
    for x in (1.4,1.63,1.87):
        b.rect(x,1.59,.03,.38,INK,.04)
    b.cut([(1.25,1.96),(1.65,2.26),(2.05,1.96)],RED,.06)
    b.rect(1.64,2.15,.025,.22,INK)
    b.finish()
    b = Board('Ship',.49)
    b.cut([(-2.28,.63),(-2,.04),(.58,.04),(1,.73),(.19,.63)],INK,.14)
    b.cut([(-2.12,.31),(-2,.04),(.58,.04),(.77,.33)],RED,.17)
    for i in range(22):
        b.disk(-1.98+i*.13,.49,.026,GOLD,.18,7)
    for i in range(3):
        x,y,w=-1.97+i*.22,.63+i*.18,2.36-i*.44
        b.rect(x,y,w,.184,PAPER,.065)
        b.rect(x-.045,y+.156,w+.09,.03,"a76c40",.096)
        for j in range(int(w/.147)):
            b.rect(x+.063+j*.147,y+.04,.07,.08,INK,.097)
    for x in (-1.33,-.71):
        b.rect(x,1.13,.265,.45,RED)
        b.rect(x-.01,1.55,.285,.14,INK,.03)
    for x in (-1.88,.41):
        b.rect(x,.61,.024,1.16,"c29a61",.025)
        for d in (-.36,.36):
            b.cut([(x,1.75),(x+.013,1.75),(x+d+.013,.68),(x+d,.68)],PAPER,.034)
    b.cut([(.42,1.77),(.78,1.66),(.42,1.57)],RED,.055)
    b.finish()


def hills(rng, forest):
    for k in range(2):
        b=Board('Ridge'+str(k),-.87+k*.57)
        if forest:
            for i in range(11):
                x=-2.58+i*.51
                h=.76+rng.random()*.84+(.76 if abs(x)>1 else 0)
                path=[(0,1),(-.15,.66),(-.07,.66),(-.22,.37),(-.13,.37),(-.31,.1),(.31,.1),(.13,.37),(.22,.37),(.07,.66),(.15,.66)]
                b.cut([(x+u*h,v*h) for u,v in path],["164639","257054","72904e"][(i+k)%3],i*.03)
        else:
            for i in range(5):
                x=-2.25+i*1.13+.23*k
                h=.62+rng.random()*.97+.62*(1-k)
                b.cut([(max(-2.75,x-1.5),0),(x,h),(min(2.75,x+1.5),0)],["324e72","657d93","355669"][(i+k)%3],i*.07)
                if k==0:
                    b.cut([(x-.25,h*5/6),(x,h),(x+.25,h*5/6),(x+.08,h*.89),(x-.06,h*.85)],PAPER,i*.07+.03)
        b.finish()
    b=Board('Cabin',.36)
    b.rect(-.78,0,1.56,1.04,"e7b270")
    b.rect(.39,1.25,.22,.34,RED)
    b.cut([(-1,.94),(0,1.76),(1,.94)],"943825",.04)
    b.rect(-.17,0,.34,.75,"5f4231",.04)
    for x in (-.61,.38):
        b.rect(x,.48,.23,.28,GOLD,.04)
        b.rect(x+.105,.48,.02,.28,INK,.07)
    b.finish()


def build(theme):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    rng=Random(42)
    sky()
    if theme=='harbor':
        harbor(rng)
    else:
        hills(rng,theme=='forest')
    colors = ['194337','386745','568246','879e40'] if theme=='forest' else ['296879','31869b','67b2b1','1b5e72']
    for i,color in enumerate(colors):
        b=Board('Fold'+str(i),-.05+i*.53)
        line=[(x,.47-i*.044+.09*sin(4*x+2*i)+.05*sin(7*x-i)) for x in [j*.07 for j in range(-40,41)]]
        b.cut([(-2.8,0)]+line+[(2.8,0)],color)
        b.cut(line+[(x,y-.018) for x,y in reversed(line)],"d7d68c" if theme=='forest' else "94d4c9",.025)
        b.finish()
    bpy.ops.export_scene.gltf(filepath=str(OUT / (theme+'.glb')),export_format='GLB',
        export_vertex_color='ACTIVE',export_materials='NONE',export_all_vertex_colors=True,
        export_normals=False,export_yup=True,export_cameras=False,export_lights=False)


if __name__=='__main__':
    for theme in ('harbor','forest','mountains'):
        build(theme)
