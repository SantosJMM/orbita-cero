"""Create the fictional ship-destruction effect sheet (Pillow only)."""
from math import cos, sin, tau
from pathlib import Path
from random import Random

from PIL import Image, ImageDraw, ImageFilter

FRAME, COUNT, COLS, AA = 96, 12, 6, 2
S = FRAME * AA
seed = Random(307)
rays = [(tau * j / 12 + seed.uniform(-.14, .14), seed.uniform(19, 42),
         seed.uniform(1, 3.8), seed.uniform(.32, .94)) for j in range(12)]
puffs = [(tau * j / 9 + seed.uniform(-.24, .24), seed.uniform(9, 20),
          seed.uniform(5, 10)) for j in range(9)]
sheet = Image.new('RGBA', (FRAME * COLS, FRAME * (COUNT // COLS)))

def ellipse(draw, x, y, r, **kw):
    draw.ellipse(tuple(round(v * AA) for v in (x-r, y-r, x+r, y+r)), **kw)

for i in range(COUNT):
    t = i / (COUNT - 1)
    c = FRAME / 2
    image = Image.new('RGBA', (S, S))
    for a, reach, width in puffs:
        size = width * (.54 + t * .95)
        shift = 1 + reach * t
        f = max(0, 1 - t)
        smoke = Image.new('RGBA', (S, S))
        ellipse(ImageDraw.Draw(smoke), c + cos(a)*shift, c + sin(a)*shift, size,
                fill=(70, 76, 103, int(99*f)), outline=None)
        image = Image.alpha_composite(image, smoke.filter(ImageFilter.GaussianBlur(2*AA)))

    flare = Image.new('RGBA', (S, S))
    fd = ImageDraw.Draw(flare)
    intensity = (1 - t)**2.1
    for r, color, opacity in [(16+5*t,(238,67,38),155),(12+5*t,(255,134,58),215),
                              (8+2*t,(255,205,109),245),(4+2*t,(255,246,206),250)]:
        ellipse(fd,c,c,r,fill=(*color,int(opacity*intensity)))
    image = Image.alpha_composite(image, flare.filter(ImageFilter.GaussianBlur(AA*.95)))
    shell = Image.new('RGBA', (S, S))
    sd = ImageDraw.Draw(shell)
    ring = 5 + t*34
    ellipse(sd,c,c,ring,outline=(255,172,99,int(162*(1-t)**1.5)),width=max(1,round((2.05-t)*AA)))
    for a, reach, width, end in rays:
        if t >= end:
            continue
        fade=(1-t/end)**.8
        r=5+reach*t
        head=(c+r*cos(a),c+r*sin(a))
        travel=max(2,5*(1-t)+reach*.11)
        tail=(head[0]-cos(a)*travel,head[1]-sin(a)*travel)
        sd.line(tuple(round(v*AA) for v in (*tail,*head)),fill=(250,112,61,int(210*fade)),width=max(1,round(width*fade*AA)))
        ellipse(sd,*head,max(.7,width*.56*fade),fill=(255,220,147,int(248*fade)))
    image = Image.alpha_composite(image, shell)
    sheet.paste(image.resize((FRAME, FRAME), Image.Resampling.LANCZOS), (i % COLS * FRAME, i // COLS * FRAME))
root=Path(__file__).resolve().parent.parent
path=root/'dist/art/fx/destruccion.png'
path.parent.mkdir(parents=True,exist_ok=True)
sheet.save(path,optimize=True)
