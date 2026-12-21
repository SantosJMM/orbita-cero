import bpy, math, json
from mathutils import Vector
from pathlib import Path
out=Path(__file__).resolve().parent
palette={'steel':'53647a','trim':'889eaf','dark':'253343','glass':'36d8ff','blue':'185eb4','gold':'cb8022','amber':'ffc064','red':'af332e','hot':'ff6553','copper':'a84d38','ivory':'e1cfab'}
mats={}
for key,h in palette.items():
 m=bpy.data.materials.new(key)
 rgb=tuple(int(h[i:i+2],16)/255 for i in (0,2,4))
 m.diffuse_color=(*rgb,1);m.use_nodes=True
 n=m.node_tree.nodes.get('Principled BSDF')
 n.inputs['Base Color'].default_value=(*rgb,1)
 n.inputs['Metallic'].default_value=.36
 n.inputs['Roughness'].default_value=.42
 if key in ('glass','amber','hot'):
  n.inputs['Emission Color'].default_value=(*rgb,1);n.inputs['Emission Strength'].default_value=.55
 mats[key]=m
def material(o,c):
 o.data.materials.append(mats[c]);return o
def box(n,x,y,z,w,l,h,c,bevel=.045):
 bpy.ops.mesh.primitive_cube_add(size=1,location=(x,y,z))
 o=bpy.context.object;o.name=n;o.dimensions=(w,l,h)
 bpy.ops.object.transform_apply(location=False,rotation=False,scale=True)
 if bevel:
  b=o.modifiers.new('Bisel','BEVEL');b.width=bevel;b.segments=1
 return material(o,c)
def hull(n,poly,bottom,top,c,shrink=.84):
 x=sum(a for a,b in poly)/len(poly);y=sum(b for a,b in poly)/len(poly)
 if sum(a*d-c*b for (a,b),(c,d) in zip(poly,poly[1:]+poly[:1]))<0:poly=poly[::-1]
 v=[(a,b,bottom) for a,b in poly]+[(x+(a-x)*shrink,y+(b-y)*shrink,top) for a,b in poly]
 k=len(poly);f=[tuple(range(k-1,-1,-1)),tuple(range(k,2*k))]+[(i,(i+1)%k,(i+1)%k+k,i+k) for i in range(k)]
 mesh=bpy.data.meshes.new(n);mesh.from_pydata(v,[],f);mesh.update();o=bpy.data.objects.new(n,mesh);bpy.context.collection.objects.link(o)
 return material(o,c)
def twin(n,p,b,t,c):
 for s in [-1,1]:hull(n,[(s*x,y) for x,y in p],b,t,c)
def core(w,l,c,top=.45):
 hull('Casco',[(0,l),(w*.73,l*.77),(w,.06),(w*.83,-l*.8),(w*.5,-l),(-w*.5,-l),(-w*.83,-l*.8),(-w,.06),(-w*.73,l*.77)],-.27,top,c)
def cockpit(w,length,y,c):
 hull('Marco de cabina',[(-w,y-length),(w,y-length),(w*.86,y+length*.51),(w*.46,y+length),(-w*.46,y+length),(-w*.86,y+length*.51)],.31,.65,'trim')
 hull('Cabina facetada',[(-w*.75,y-length*.8),(w*.75,y-length*.8),(w*.61,y+length*.50),(w*.3,y+length*.89),(-w*.3,y+length*.89),(-w*.61,y+length*.50)],.61,.79,c)
def engine(x,y,r,c):
 for tag,yy,rr,dep,col in [('Carcasa',y,r,.54,'dark'),('Tobera',y-.29,r*.87,.22,'trim'),('Núcleo',y-.42,r*.58,.11,c)]:
  bpy.ops.mesh.primitive_cylinder_add(vertices=10,radius=rr,depth=dep,location=(x,yy,-.03),rotation=(math.pi/2,0,0))
  o=bpy.context.object;o.name=tag;material(o,col)
def disk(n,x,y,z,r,depth,c):
 bpy.ops.mesh.primitive_cylinder_add(vertices=12,radius=r,depth=depth,location=(x,y,z))
 o=bpy.context.object;o.name=n;return material(o,c)
def vigia():
 core(.56,1.5,'blue')
 twin('Alas cortas',[(.3,.52),(.68,.4),(1.56,-.24),(1.58,-.74),(1.11,-.96),(.32,-.64)],-.15,.37,'blue')
 twin('Cantos de ala',[(.69,.34),(1.49,-.27),(1.55,-.51),(1.35,-.47),(.65,.14)],.30,.42,'trim')
 cockpit(.33,.62,.78,'glass')
 box('Módulo central',0,-.37,.45,.48,.64,.23,'dark')
 for s in [-1,1]:
  box('Barquilla',s*.65,-.78,.02,.52,.94,.52,'steel')
  box('Luz de ala',s*1.13,-.57,.38,.34,.08,.064,'glass')
  engine(s*.65,-1.18,.23,'glass')
 for x in [-.12,0,.12]:box('Luz de módulo',x,-.36,.59,.035,.25,.035,'glass',.009)
def scout():
 core(.35,1.1,'gold',.31)
 twin('Antena abierta',[(.16,-.28),(.56,.02),(.93,.55),(.66,1.57),(.50,1.7),(.55,1.27),(.68,.55),(.41,.36)],-.08,.22,'gold')
 twin('Terminal de antena',[(.48,1.48),(.60,1.49),(.54,1.76),(.47,1.8)],.14,.28,'amber')
 disk('Aro del sensor',0,.54,.37,.29,.28,'dark')
 disk('Lente circular',0,.54,.55,.176,.105,'amber')
 box('Cubierta central',0,-.44,.32,.35,.49,.16,'steel')
 engine(0,-.96,.22,'amber')
def guard():
 hull('Casco ancho',[(-.67,1.21),(.67,1.21),(1.46,.63),(1.64,.1),(1.58,-.56),(.98,-1.18),(-.98,-1.18),(-1.58,-.56),(-1.64,.1),(-1.46,.63)],-.37,.52,'dark')
 twin('Blindaje lateral',[(.43,1.19),(.93,1.07),(1.61,.49),(1.68,-.42),(1.28,-.83),(.59,-.72),(.43,.28)],-.13,.63,'red')
 twin('Placa de hombro',[(.69,.92),(1.01,.85),(1.46,.43),(1.55,.18),(1.05,.19),(.66,.4)],.50,.69,'copper')
 box('Blindaje central',0,.06,.52,.83,1.66,.32,'steel',.12)
 for s in [-1,1]:
  box('Luz horizontal',s*1.09,.04,.637,.42,.11,.08,'hot')
  box('Protección de motor',s*.7,-.97,-.07,.58,.63,.55,'dark')
  engine(s*.7,-1.27,.207,'hot')
 box('Sensor',0,.75,.65,.47,.10,.10,'hot')
def interceptor():
 core(.45,1.55,'copper',.33)
 twin('Ala en media luna',[(.27,-.53),(.68,-.90),(1.51,-.95),(1.61,-.26),(1.54,.43),(1.24,.96),(.84,1.34),(.69,1.38),(.92,.91),(1.07,.40),(1.01,.07),(.70,-.07),(.29,.13)],-.14,.31,'copper')
 twin('Placa clara',[(1.06,.73),(1.26,.88),(1.51,.47),(1.58,.19),(1.24,.24)],.24,.38,'ivory')
 cockpit(.24,.61,.73,'amber')
 for s in [-1,1]:
  box('Motor grande',s*.61,-.62,.025,.55,1.12,.52,'steel')
  box('Rejilla',s*.61,-.82,.29,.32,.37,.11,'dark')
  for j in [-.08,.0,.08]:box('Barra de calor',s*.61+j,-.85,.36,.032,.23,.026,'hot',.008)
  engine(s*.61,-1.18,.267,'hot')
meta=[('vigia-i','Vigía I',vigia),('explorador','Explorador',scout),('guardia','Guardia',guard),('interceptor','Interceptor',interceptor)]
data={}
for slug,name,make in meta:
 bpy.ops.object.select_all(action='SELECT');bpy.ops.object.delete(use_global=False)
 make()
 meshes=list(bpy.context.scene.objects)
 bpy.ops.export_scene.gltf(filepath=str(out/(slug+'.glb')),export_format='GLB',export_materials='EXPORT')
 depsgraph=bpy.context.evaluated_depsgraph_get()
 tris=[]
 for o in meshes:
  e=o.evaluated_get(depsgraph);mesh=e.to_mesh();mesh.calc_loop_triangles()
  color=palette[o.data.materials[0].name]
  for tri in mesh.loop_triangles:
   vs=[o.matrix_world@mesh.vertices[i].co for i in tri.vertices]
   normal=(vs[1]-vs[0]).cross(vs[2]-vs[0]).normalized()
   tris.append([color,*[round(float(g),4) for v in vs for g in v],*[round(float(g),4) for g in normal]])
  e.to_mesh_clear()
 data[slug]={'name':name,'faces':tris}
(out/'modelos.json').write_text(json.dumps(data,separators=(',',':')))
