from PIL import Image,ImageDraw,ImageFilter,ImageChops
import os,subprocess
D=os.environ['ASSETS']+'/';os.makedirs(D+'spin',exist_ok=True)
fade=Image.new('L',(960,720),0);ImageDraw.Draw(fade).rectangle((45,45,914,674),fill=255);fade=fade.filter(ImageFilter.GaussianBlur(20))
curve=[min(255,int(255*(1-(1-i/255)**1.12))) for i in range(256)]
fr=[]
for i in range(36):
    m=Image.open(f'f/{(20+i*10)%360:03d}.png').convert('RGBA');r,g,b,a=m.split()
    # fade only the soft shadow at the frame edge, never the monitor itself
    solid=a.point(lambda v:255 if v>250 else 0)
    a=ImageChops.lighter(ImageChops.multiply(a,fade),ImageChops.multiply(a,solid))
    rgb=Image.merge('RGB',(r,g,b)).point(curve*3);W=Image.new('RGB',m.size,'white');W.paste(rgb,(0,0),a)
    W.save(D+f'spin/{i:02d}.webp',quality=80,method=6);W.save(f'j{i:02d}.png');fr.append(W)
S=Image.new('RGB',(1920,1080),'white')
for k in range(12): S.paste(fr[k*3].resize((480,360)),(k%4*480,k//4*360))
S.save('v.png')
