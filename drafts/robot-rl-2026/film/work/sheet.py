# python3 sheet.py out.png cols files...
import sys
from PIL import Image,ImageDraw
o,c,f=sys.argv[1],int(sys.argv[2]),sys.argv[3:]
I=[Image.open(x).convert('RGB') for x in f];w,h=I[0].size;r=-(-len(I)//c);S=Image.new('RGB',(c*(w+6),r*(h+20)),'#333');d=ImageDraw.Draw(S)
for i,(m,n) in enumerate(zip(I,f)):x,y=i%c*(w+6),i//c*(h+20);S.paste(m,(x,y+14));d.text((x+3,y+1),n.split('/')[-1][:-4],fill='#fff')
S.save(o)
