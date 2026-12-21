"""Rasterize the Blender face export into northless Phaser sprites (nose +X).
Run the Blender script first, then: python tools/render-ship-sprites.py.
Requires NumPy and Pillow. Runtime uses the resulting RGBA PNGs only.
"""
import json
from pathlib import Path

import numpy as np
from PIL import Image

root = Path(__file__).resolve().parent.parent
catalog = json.loads((root/'art/ships/modelos.json').read_text())
out = root/'dist/art/ships'
out.mkdir(parents=True, exist_ok=True)
size, aa = 128, 2
side = size*aa
light = np.array([-.36, .49, .8])

def render(key, name, livery=None):
    rgba = np.zeros((side,side,4), dtype=np.uint8)
    depths = np.full((side,side), -np.inf)
    for tone, *face in catalog[key]['faces']:
        v = np.array(face[:9]).reshape((3,3))
        n = np.array(face[9:])
        if n[2] <= 0.001:
            continue
        color = (livery or {}).get(tone, tone)
        shade = .57 + .43*max(0.,float(n@light))
        rgb = np.minimum(255, np.array(list(bytes.fromhex(color)))*shade + 13).astype('uint8')

        pts = np.column_stack((v[:,1],v[:,0]))*(31*aa)+side/2
        x0,y0 = np.maximum(np.floor(pts.min(0)).astype(int),0)
        x1,y1 = np.minimum(np.ceil(pts.max(0)).astype(int),side-1)
        xx,yy = np.meshgrid(np.arange(x0,x1+1)+.5,np.arange(y0,y1+1)+.5)
        a,b,c = pts
        u,w = b-a,c-a
        det = u[0]*w[1]-u[1]*w[0]
        if abs(det)<.0001:
            continue
        beta = ((xx-a[0])*w[1]-(yy-a[1])*w[0])/det
        gamma = (u[0]*(yy-a[1])-u[1]*(xx-a[0]))/det
        z = v[0,2]+(v[1,2]-v[0,2])*beta+(v[2,2]-v[0,2])*gamma
        depth_slice=depths[y0:y1+1,x0:x1+1]
        mask=(beta>=-1e-8)&(gamma>=-1e-8)&(beta+gamma<=1.00000001)&(z>depth_slice)
        depth_slice[mask]=z[mask]
        rgba[y0:y1+1,x0:x1+1][mask]=[*rgb,255]
    Image.fromarray(rgba).resize((size,size),Image.Resampling.LANCZOS).save(out/(name+'.png'),optimize=True)

for key in catalog:
    render(key,key)
render('vigia-i','vigia-ambar',{'185eb4':'bf692c','36d8ff':'ffd090'})
render('vigia-i','vigia-menta',{'185eb4':'158265','36d8ff':'8dffd9'})
render('vigia-i','vigia-violeta',{'185eb4':'554ca5','36d8ff':'b5bdff'})
