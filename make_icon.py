from PIL import Image, ImageDraw
import math
S=1024
im=Image.new('RGBA',(S,S),(0,0,0,0))
d=ImageDraw.Draw(im)
# rounded bg with vertical gradient
bg=Image.new('RGBA',(S,S))
bd=ImageDraw.Draw(bg)
for y in range(S):
    t=y/S
    bd.line([(0,y),(S,y)],fill=(int(14+10*t),int(22+14*t),int(48+30*t),255))
mask=Image.new('L',(S,S),0)
ImageDraw.Draw(mask).rounded_rectangle([24,24,S-24,S-24],radius=210,fill=255)
im.paste(bg,(0,0),mask)
d=ImageDraw.Draw(im)
def hexpts(cx,cy,r):
    return [(cx+r*math.cos(math.radians(60*i-30)),cy+r*math.sin(math.radians(60*i-30))) for i in range(6)]
cx=cy=S/2; R=118; gap=22
step=math.sqrt(3)*R+gap
cols=[(56,189,248),(129,140,248),(192,132,252),(251,191,36),(52,211,153),(251,113,133)]
# ring of 6 hexes
for i in range(6):
    a=math.radians(60*i-90)
    hx=cx+step*1.04*math.cos(a); hy=cy+step*1.04*math.sin(a)
    c=cols[i]
    d.polygon(hexpts(hx,hy,R),fill=c+(255,))
    d.polygon(hexpts(hx,hy,R*0.62),fill=(11,17,36,255))
# center hex (checked)
d.polygon(hexpts(cx,cy,R),fill=(16,185,129,255))
pts=[(cx-70,cy+4),(cx-18,cy+58),(cx+75,cy-52)]
d.line(pts,fill=(255,255,255,255),width=44,joint='curve')
for p in (pts[0],pts[2]):
    d.ellipse([p[0]-22,p[1]-22,p[0]+22,p[1]+22],fill=(255,255,255,255))
im.save('icon.png')
im.save('icon.ico',sizes=[(256,256),(128,128),(64,64),(48,48),(32,32),(16,16)])
