#!/usr/bin/env python3
"""Generuje malé prémiové pozadia a kovové rámy zberateľských kariet."""
from pathlib import Path
import math
import numpy as np
from PIL import Image, ImageDraw, ImageFilter

OUT = Path(__file__).resolve().parents[1] / "public" / "deck" / "cards"
OUT.mkdir(parents=True, exist_ok=True)
W, H, S = 360, 504, 2

# Tierové farby zostávajú rovnaké; druhá farba obohacuje iba pozadie.
TIERS = [
    ("kredit", "#9aa4b2", "#26364d"),
    ("sloboda", "#d58a45", "#521f20"),
    ("smart", "#c7d2df", "#174b70"),
    ("telka", "#f0c744", "#174d3d"),
    ("optika", "#3ec6e0", "#103d78"),
    ("duo", "#6ea8ff", "#38227d"),
    ("fiveg", "#c86bff", "#721c62"),
    ("nekonecno", "#ff4d5e", "#40134f"),
    ("fttb4", "#ffad32", "#5a2410"),
    ("shop", "#f472b6", "#40206d"),
]

def rgb(h):
    return np.array([int(h[i:i+2], 16) for i in (1, 3, 5)], dtype=float)

def mix(a, b, t):
    return tuple(int(round(x)) for x in (np.array(a) * (1-t) + np.array(b) * t))

def background(i, color, second):
    w, h = W*S, H*S
    y, x = np.mgrid[0:h, 0:w].astype(float)
    x /= w; y /= h
    c, d = rgb(color), rgb(second)
    r = np.sqrt(((x-.5)*1.0)**2 + ((y-.39)*.86)**2)
    glow = np.exp(-(r/.32)**2)
    halo = np.exp(-(r/.62)**2)
    ang = np.arctan2((y-.39)*1.4, x-.5)
    rays = (np.cos(ang * (8+i)) ** 2) ** 5
    base = np.array([5., 8., 17.])
    img = base + (d-base) * (halo[...,None]*.85)
    img += (c-img) * (glow[...,None]*(.38 if i not in (0,2) else .30))
    img += c * (rays*halo*.12)[...,None]
    rng = np.random.default_rng(100+i)
    img += rng.normal(0, 1.7, (h,w))[...,None]
    im = Image.fromarray(np.uint8(np.clip(img,0,255)), "RGB").convert("RGBA")

    ov = Image.new("RGBA", im.size, (0,0,0,0))
    dr = ImageDraw.Draw(ov)
    cx, cy = w*.5, h*.39
    light = mix(c, (255,255,255), .35)
    col = tuple(int(v) for v in c)

    def line(points, alpha=100, width=1, color=light):
        dr.line([(int(a),int(b)) for a,b in points], fill=(*color,alpha), width=max(1,int(width*S)))
    def circle(rad, alpha=100, width=1, color=light, ox=0, oy=0):
        dr.ellipse((cx+ox-rad,cy+oy-rad,cx+ox+rad,cy+oy+rad), outline=(*color,alpha),width=max(1,int(width*S)))

    circle(150*S, 90, 1.2)
    circle(139*S, 45, .7)
    circle(112*S, 65, .7)

    for k in range(36):
        a=k*math.tau/36
        r1, r2=139*S, (150 if k%3 else 156)*S
        line([(cx+math.cos(a)*r1,cy+math.sin(a)*r1),(cx+math.cos(a)*r2,cy+math.sin(a)*r2)],110 if k%3==0 else 55)

    if i in (0, 2):  # kov / obvody
        for side in (-1,1):
            for k in range(7):
                yy=(155+k*30)*S
                x0=cx+side*180*S
                x1=cx+side*(132-(k%3)*15)*S
                pts=[(x0,yy),(x1,yy),(x1-side*24*S,yy-24*S),(x1-side*44*S,yy-24*S)]
                line(pts,85,1)
                ex,ey=pts[-1]
                dr.ellipse((ex-3*S,ey-3*S,ex+3*S,ey+3*S),outline=(*light,130),width=S)
    elif i in (1, 3, 8):  # art deco oblúky
        for k in range(6):
            rad=(65+k*22)*S
            top=cy-rad*1.25
            dr.arc((cx-rad,top,cx+rad,top+2*rad),180,360,fill=(*light,100-k*9),width=S)
            line([(cx-rad,top+rad),(cx-rad,h*.73)],65)
            line([(cx+rad,top+rad),(cx+rad,h*.73)],65)
    elif i in (4, 6):  # optické vlákna / signál
        for k in range(9):
            pts=[]
            for j in range(101):
                t=j/100
                xx=t*w
                yy=h*(.12+k*.065)+math.sin(t*math.tau+k*.45+i)*38*S
                pts.append((xx,yy))
            line(pts,65+(k%3)*20,.8)
        for k in range(3):
            circle((60+k*28)*S,75,.8)
    elif i in (5, 7):  # dvojité orbity / nekonečno
        for k in range(4):
            pts=[]
            for j in range(241):
                t=j/240*math.tau
                if i==7:
                    xx=145*S*math.sin(t)
                    yy=(65+k*12)*S*math.sin(2*t)
                else:
                    a=.6*k
                    xx=150*S*math.cos(t)
                    yy=55*S*math.sin(t)
                    xx,yy=xx*math.cos(a)-yy*math.sin(a),xx*math.sin(a)+yy*math.cos(a)
                pts.append((cx+xx,cy+yy))
            line(pts,100,1)
    else:
        for k in range(4):
            pts=[]
            for j in range(17):
                a=j*math.tau/16+k*.1
                rad=(80+k*25)*S*(1 if j%2==0 else .82)
                pts.append((cx+math.cos(a)*rad,cy+math.sin(a)*rad))
            line(pts,75,.8)

    # Perspektívna podlaha pod symbolom.
    floor=h*.61
    for k in range(7):
        yy=floor+(k/6)**1.7*h*.14
        line([(0,yy),(w,yy)],35,.7,col)
    for k in range(-5,6):
        line([(cx+k*16*S,floor),(cx+k*65*S,h*.76)],40,.7,col)
    for k in range(38):
        px=float(rng.uniform(8,W-8))*S
        py=float(rng.uniform(8,H*.76))*S
        rad=float(rng.uniform(.5,1.7))*S
        alpha=int(rng.uniform(60,180))
        if k%6==0:
            line([(px-rad*3,py),(px+rad*3,py)],alpha,.6)
            line([(px,py-rad*3),(px,py+rad*3)],alpha,.6)
        dr.ellipse((px-rad,py-rad,px+rad,py+rad),fill=(*light,alpha))

    im=Image.alpha_composite(im,ov)
    # Spodná časť zostáva tmavá, aby bol text dobre čitateľný.
    arr=np.array(im).astype(float)
    fade=np.clip((y-.60)/.20,0,1)*.72
    arr[...,:3]=arr[...,:3]*(1-fade[...,None])+np.array([5,8,16])*fade[...,None]
    return Image.fromarray(np.uint8(arr),"RGBA").convert("RGB").resize((W,H),Image.Resampling.LANCZOS)

def frame(i,color,ultra=False):
    w,h=W*S,H*S
    c=rgb(color)
    metal=rgb("#f3ce72") if ultra else c
    # Nízke strieborné tiery ostávajú svetlé; ostatné dostanú kovový lesk.
    y,x=np.mgrid[0:h,0:w].astype(float)
    t=(x/w*.55+y/h*.75)
    shine=.5+.5*np.cos(t*math.tau*2.1-.8)
    shine=shine**2
    base=np.array(mix(metal,(20,15,12),.48),float)
    hi=np.array(mix(metal,(255,255,255),.72),float)
    grad=base+(hi-base)*shine[...,None]
    if ultra or i in (4,5,6,7):
        # Jemná dúhová fólia na vyšších tieroch.
        phase=t*math.tau*1.4
        foil=np.stack([.5+.5*np.sin(phase+p) for p in (0,2.1,4.2)],axis=-1)*255
        amount=.22 if ultra else .12
        grad=grad*(1-amount)+foil*amount
    metal_im=Image.fromarray(np.uint8(np.dstack([grad,np.full((h,w),255)])),"RGBA")

    mask=Image.new("L",(w,h),0)
    m=ImageDraw.Draw(mask)
    outer=(1*S,1*S,w-1*S-1,h-1*S-1)
    m.rounded_rectangle(outer,radius=25*S,fill=255)
    bw=10 if ultra else 8
    m.rounded_rectangle((bw*S,bw*S,w-bw*S-1,h-bw*S-1),radius=(25-bw+3)*S,fill=0)
    out=Image.new("RGBA",(w,h),(0,0,0,0))
    out.paste(metal_im,(0,0),mask)
    dr=ImageDraw.Draw(out)

    dark=(12,10,12,235)
    light=(*mix(metal,(255,255,255),.75),255)
    mid=(*mix(metal,(255,255,255),.15),255)
    dr.rounded_rectangle(outer,radius=25*S,outline=dark,width=2*S)
    dr.rounded_rectangle((2*S,2*S,w-3*S,h-3*S),radius=23*S,outline=(*light[:3],180),width=S)
    dr.rounded_rectangle((bw*S,bw*S,w-bw*S-1,h-bw*S-1),radius=(28-bw)*S,outline=dark,width=2*S)
    inset=14 if ultra else 12
    dr.rounded_rectangle((inset*S,inset*S,w-inset*S-1,h-inset*S-1),radius=14*S,outline=(*mid[:3],155),width=S)

    # Rohové kovania zrkadlené do všetkých štyroch rohov.
    corner=Image.new("RGBA",(70*S,70*S),(0,0,0,0))
    cd=ImageDraw.Draw(corner)
    def P(points): return [(a*S,b*S) for a,b in points]
    length=39 if i<3 else 48
    if ultra: length=57
    pts=[(4,length),(4,17),(9,9),(17,4),(length,4),(length-7,11),(23,11),(12,22),(11,length-7)]
    cd.polygon(P(pts),fill=dark)
    inner=[(5,length-3),(5,18),(10,10),(18,5),(length-3,5),(length-9,9),(21,9),(9,21),(9,length-9)]
    cd.polygon(P(inner),fill=light)
    pts2=[(10,33),(10,22),(22,10),(33,10),(27,16),(16,27)]
    cd.polygon(P(pts2),fill=mid,outline=dark)
    gem=[(14,7),(21,14),(14,21),(7,14)]
    gc=mix(c,(255,255,255),.1)
    cd.polygon(P(gem),fill=(*mix(gc,(0,0,0),.25),255),outline=dark)
    cd.polygon(P([(14,7),(21,14),(14,14)]),fill=(*mix(gc,(255,255,255),.65),255))
    if i>=3 or ultra:
        cd.polygon(P([(30,5),(35,5),(28,12),(24,12)]),fill=mid)
        cd.polygon(P([(5,30),(5,35),(12,28),(12,24)]),fill=mid)
    if ultra or i>=6:
        cd.line(P([(3,length+5),(8,length+1),(13,length-5)]),fill=light,width=2*S)
        cd.line(P([(length+5,3),(length+1,8),(length-5,13)]),fill=light,width=2*S)

    for fx,fy in ((0,0),(1,0),(0,1),(1,1)):
        q=corner
        if fx:q=q.transpose(Image.Transpose.FLIP_LEFT_RIGHT)
        if fy:q=q.transpose(Image.Transpose.FLIP_TOP_BOTTOM)
        out.alpha_composite(q,(w-q.width if fx else 0,h-q.height if fy else 0))

    dr=ImageDraw.Draw(out)
    # Stredové ozdoby hore a dole.
    for top in (True,False):
        def yy(v):return (v if top else H-v)*S
        span=32 if ultra or i>=5 else 22
        pts=[((W/2-span)*S,yy(4)),((W/2-10)*S,yy(2)),((W/2)*S,yy(1)),((W/2+10)*S,yy(2)),((W/2+span)*S,yy(4)),((W/2+9)*S,yy(8)),((W/2)*S,yy(13)),((W/2-9)*S,yy(8))]
        dr.polygon(pts,fill=mid,outline=dark)
        dr.polygon([((W/2)*S,yy(3)),((W/2+5)*S,yy(7)),((W/2)*S,yy(11)),((W/2-5)*S,yy(7))],fill=light)

    if ultra:
        # Bočné kryštály pre ULTRA.
        for side in (0,1):
            xx=(5 if side==0 else W-5)*S
            cy=h//2
            dr.polygon([(xx,cy-18*S),(xx+5*S,cy),(xx,cy+18*S),(xx-4*S,cy)],fill=light,outline=dark)
    return out.resize((W,H),Image.Resampling.LANCZOS)

total=0
for i,(name,c,d) in enumerate(TIERS):
    p=OUT/f"bg-{name}.webp"
    background(i,c,d).save(p,"WEBP",quality=78,method=6)
    total+=p.stat().st_size
    p=OUT/f"frame-{name}.webp"
    frame(i,c).save(p,"WEBP",quality=84,method=6,alpha_quality=90)
    total+=p.stat().st_size
p=OUT/"frame-ultra.webp"
frame(8,"#ffcf55",ultra=True).save(p,"WEBP",quality=84,method=6,alpha_quality=90)
total+=p.stat().st_size
print(f"{len(list(OUT.glob('*.webp')))} files, {total/1024:.1f} KiB")
