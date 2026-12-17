from PIL import Image, ImageDraw, ImageFont
import math, os
S=1024
img=Image.new('RGB',(S,S),(8,8,10))
d=ImageDraw.Draw(img,'RGBA')
cx,cy=S//2,S//2-90
# gold ring
for r,w in [(400,26),(360,6)]:
    d.ellipse([cx-r,cy-r,cx+r,cy+r],outline=(212,175,55,255),width=w)
# tiger stripes inside ring (black/gold arcs)
for i in range(14):
    a=math.radians(i*360/14)
    x1,y1=cx+300*math.cos(a),cy+300*math.sin(a)
    x2,y2=cx+352*math.cos(a+0.12),cy+352*math.sin(a+0.12)
    d.line([x1,y1,x2,y2],fill=(212,175,55,255),width=20)
# tiger head silhouette: gold circle face, ears
d.ellipse([cx-230,cy-210,cx+230,cy+250],fill=(212,175,55,255))
d.polygon([(cx-220,cy-140),(cx-150,cy-300),(cx-60,cy-190)],fill=(212,175,55,255))
d.polygon([(cx+220,cy-140),(cx+150,cy-300),(cx+60,cy-190)],fill=(212,175,55,255))
# black stripes on forehead/cheeks
for dx in (-120,-60,0,60,120):
    d.line([cx+dx,cy-205,cx+dx//2,cy-90],fill=(8,8,10,255),width=26)
for sgn in (-1,1):
    for j,dy in enumerate((-40,30,100)):
        d.line([cx+sgn*225,cy+dy,cx+sgn*120,cy+dy+30],fill=(8,8,10,255),width=22)
# eyes
for sgn in (-1,1):
    d.ellipse([cx+sgn*110-34,cy-40,cx+sgn*110+34,cy+10],fill=(8,8,10,255))
    d.ellipse([cx+sgn*110-10,cy-28,cx+sgn*110+10,cy-2],fill=(255,215,0,255))
# nose + muzzle
d.polygon([(cx-45,cy+90),(cx+45,cy+90),(cx,cy+140)],fill=(8,8,10,255))
d.arc([cx-90,cy+90,cx,cy+190],0,180,fill=(8,8,10,255),width=14)
d.arc([cx,cy+90,cx+90,cy+190],0,180,fill=(8,8,10,255),width=14)
# lobster claws (red-orange) bottom sides
for sgn in (-1,1):
    bx,by=cx+sgn*300,cy+300
    d.ellipse([bx-95,by-70,bx+95,by+80],fill=(220,60,30,255))
    d.polygon([(bx,by-70),(bx+sgn*110,by-170),(bx+sgn*30,by-40)],fill=(220,60,30,255))
    d.polygon([(bx-sgn*40,by-60),(bx-sgn*120,by-150),(bx-sgn*10,by-30)],fill=(180,40,20,255))
# text
def font(sz):
    for p in ['/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf']:
        if os.path.exists(p): return ImageFont.truetype(p,sz)
    return ImageFont.load_default()
d.text((cx,S-150),'NEUS',font=font(120),fill=(212,175,55,255),anchor='mm')
d.text((cx,S-70),'NEE MUSE',font=font(44),fill=(240,240,240,255),anchor='mm')
img.save(os.path.expanduser('~/workspace/neus/assets/neus-logo.png'))
print('saved png', img.size)
