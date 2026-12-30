import sys,glob
from PIL import Image,ImageDraw,ImageFont
W,H=1920,1080
f=sys.argv[1] if len(sys.argv)>1 else None
def F(s,w=500):
    x=ImageFont.truetype(f,s)
    try: x.set_variation_by_axes([min(s,40),w] if len(x.get_variation_axes())>1 else [w])
    except Exception: pass
    return x
im=Image.new('RGB',(W,H),'#070a14');d=ImageDraw.Draw(im)
# current slide
sl=Image.new('RGB',(1210,681));p=sl.load()
for y in range(681):
    for x in range(1210):
        t=(x/1210+y/681)/2; p[x,y]=(int(16+70*t),int(28+4*t),int(92+100*t))
s=ImageDraw.Draw(sl)
s.text((80,190),'Welcome to the',font=F(56,400),fill='#cfd6ff');s.text((76,255),'Annual\nConference',font=F(136,600),fill='white',spacing=4)
s.rounded_rectangle((80,590,420,604),7,fill='#00eeed')
d.text((60,40),'NOW',font=F(38,600),fill='#00eeed');im.paste(sl,(60,100))
d.text((1330,40),'NEXT',font=F(38,600),fill='#9aa3bd')
d.rounded_rectangle((1330,100,1860,398),6,fill='#f4f5fa');d.text((1370,150),"Today's\nspeakers",font=F(72,600),fill='#101116');d.rounded_rectangle((1370,340,1560,350),5,fill='#6a24d6')
d.text((1330,450),'NOTES',font=F(38,600),fill='#9aa3bd')
d.text((1330,510),'Thank the sponsors\nFire exits: left and rear\nIntroduce first speaker',font=F(44,400),fill='#e8ebf5',spacing=22)
d.rectangle((0,840,W,H),fill='#0d1222')
d.text((60,872),'TIME LEFT',font=F(34,600),fill='#9aa3bd');d.text((56,905),'12:45',font=F(136,600),fill='#3dff9e')
d.rounded_rectangle((560,945,1540,975),15,fill='#232a42');d.rounded_rectangle((560,945,1170,975),15,fill='#3dff9e')
d.text((1620,872),'CLOCK',font=F(34,600),fill='#9aa3bd');d.text((1616,922),'10:17',font=F(92,500),fill='white')
im.save('screen.png')
