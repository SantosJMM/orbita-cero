"""Original Órbita Cero sound effects; no samples or dependencies."""
from array import array
from math import exp, pi, sin, tanh
from pathlib import Path
from random import Random
from sys import byteorder
import wave

RATE = 24000
OUT = Path(__file__).resolve().parents[1] / "dist/sfx"
OUT.mkdir(parents=True, exist_ok=True)
TAU = 2*pi

def tone(f,t):
    return sin(TAU*f*t)

def decay(t,d,k=7):
    if t<0 or t>=d: return 0
    return min(1,t/.006) * exp(-k*t/d) * min(1,(d-t)/.012)

def bell(t,f,d=.45):
    return (tone(f,t)+.24*tone(f*2.001,t)+.12*tone(f*3.02,t))*decay(t,d,5)

def chirp(t,f0,f1,d,k=5):
    return sin(TAU*(f0*t+(f1-f0)*t*t/(2*d)))*decay(t,d,k)

def make(name,d,fn,peak=.68,loop=False):
    rng=Random(10237)
    samples=[]; slow=0; mid=0
    for i in range(round(d*RATE)):
        t=i/RATE
        white=rng.uniform(-1,1);slow+=.09*(white-slow);mid+=.34*(white-mid)
        end=1 if loop else min(1,t/.005,(d-t)/.015)
        samples.append(fn(t,white,slow,mid)*end)
    norm=peak/max(abs(x) for x in samples)
    pcm=array('h',(round(32767*x*norm) for x in samples))
    if byteorder!='little': pcm.byteswap()
    with wave.open(str(OUT/(name+'.wav')),'wb') as w:
        w.setparams((1,2,RATE,len(pcm),'NONE','not compressed'));w.writeframes(pcm.tobytes())

make('arranque',.4,lambda t,*_: .70*bell(t,392,.24)+.61*bell(t-.11,587.33,.28),.49)
make('motores',2,lambda t,*_: .56*tone(56,t+tone(.5,t)*.001)+.26*tone(112,t)+.22*tone(168,t+tone(1.5,t)*.00055)+.12*tone(252,t)*tone(3,t),.63,True)
make('laser',.19,lambda t,n,l,m: .85*chirp(t,1900,195,.145)+.44*chirp(t,795,136,.19,6)+.14*(n-m)*decay(t,.082),.64)
make('ion',.26,lambda t,n,l,m: .59*tanh(2.8*chirp(t,610,128,.25,4))+.30*m*decay(t,.24)+.36*chirp(t,860,416,.20,4)*tone(106,t),.55)
make('roca',.19,lambda t,n,l,m: .65*(m-l)*decay(t,.17)+.29*bell(t,398,.13)+.15*bell(t,697,.08),.54)
make('casco',.29,lambda t,n,l,m: .52*chirp(t,155,49,.28,5)+.59*m*decay(t,.19)+.24*(n-l)*decay(t,.052),.72)
make('fijado',.22,lambda t,*_: .57*bell(t,714,.13)+.45*bell(t-.062,1038,.15),.43)
make('derribo',.52,lambda t,n,l,m: .53*chirp(t,148,38,.51,4)+.40*l*decay(t,.48,3)+.26*m*decay(t,.12),.67)
make('nucleo',.67,lambda t,*_: .58*bell(t,466.16)+.54*bell(t-.085,622.25)+.58*bell(t-.20,932.33),.53)
make('soltar',.48,lambda t,*_: .63*bell(t,739.99,.28)+.58*bell(t-.12,493.88,.34),.46)
# Three-note clearance signal with a low pedal and a short glassy tail.
make('entrega',1.37,lambda t,*_: .60*bell(t,392,.53)+.63*bell(t-.17,493.88,.54)+.71*bell(t-.34,587.33,.66)+.31*bell(t-.34,783.99,.79)+.23*bell(t-.32,196,.99),.63)
