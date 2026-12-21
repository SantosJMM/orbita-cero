"""Pack a transparent 2×2 terrain sheet into four world-space PNGs."""
from math import hypot
from pathlib import Path
from PIL import Image

root = Path(__file__).resolve().parent.parent
out = root/'dist/art/terrain'
out.mkdir(parents=True, exist_ok=True)
sheet = Image.open(root/'art/terrain/concept-sheet.webp').convert('RGBA')
w,h=sheet.size

for index,name in enumerate(('station','asteroid-1','asteroid-2','asteroid-3')):
    x0,y0=index%2*w//2,index//2*h//2
    tile=sheet.crop((x0,y0,x0+w//2,y0+h//2))
    alpha=tile.getchannel('A')
    # Keep contours, not an opaque square. Reject tiles touching a divider.
    mask=alpha.point(lambda a:255 if a>=26 else 0)
    bbox=mask.getbbox()
    assert bbox and min(bbox[0],bbox[1],tile.width-bbox[2],tile.height-bbox[3])>=4, name
    l,t,r,b=bbox
    tile=tile.crop((l-3,t-3,r+3,b+3))
    nw,nh=tile.size
    if index:
        pixels=tile.getchannel('A')
        radius=max(hypot(x+.5-nw/2,y+.5-nh/2) for y in range(nh) for x in range(nw) if pixels.getpixel((x,y))>=26)
        # At nominal draw size 2.10r, the significant alpha remains inside r.
        scale=89/radius
    else:
        # Keep the station close to its full drawn size with a visible margin.
        scale=182/max(nw,nh)
    resized=tile.resize((max(1,round(nw*scale)),max(1,round(nh*scale))),Image.Resampling.LANCZOS)
    sprite=Image.new('RGBA',(192,192))
    sprite.paste(resized,((192-resized.width)//2,(192-resized.height)//2))
    sprite.save(out/(name+'.png'),optimize=True)
