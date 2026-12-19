from PIL import Image, ImageDraw, ImageFont, ImageFilter
from math import hypot
from pathlib import Path
p=Path('public');p.mkdir(exist_ok=True)
im=Image.new('RGB',(1024,1024),'#163f35');d=ImageDraw.Draw(im)
for i in (220,512,804):
 d.line((i,112,i,912),fill='#79a792',width=17);d.line((112,i,912,i),fill='#79a792',width=17)
for x,y,color in [(220,220,'#f9edcc'),(804,804,'#f9edcc'),(512,512,'#85e6aa')]:
 d.ellipse((x-133,y-133,x+133,y+133),fill=color,outline='#163f35',width=12)
im.resize((512,512),Image.LANCZOS).save(p/'icon.png');im.resize((192,192),Image.LANCZOS).save(p/'mini.png')
image=Image.new('RGB',(1200,900),'#143d33');d=ImageDraw.Draw(image)
for i in range(0,1200,75):
 d.line((i,0,i,900),fill='#1e493d',width=2);d.line((0,i,1200,i),fill='#1e493d',width=2)
for x,y,col in [(900,375,'#7bddaa'),(1050,525,'#7bddaa'),(750,525,'#fff3d4'),(900,675,'#fff3d4'),(1050,225,'#fff3d4'),(750,225,'#7bddaa')]:
 d.ellipse((x-63,y-58,x+65,y+70),fill='#092e25');d.ellipse((x-63,y-63,x+63,y+63),fill=col)
font='C:/Windows/Fonts/msyh.ttc'
d.text((94,240),'万棋',font=ImageFont.truetype('C:/Windows/Fonts/msyhbd.ttc',168),fill='#fff7e2');d.text((108,501),'AI 棋局分析室',font=ImageFont.truetype(font,55),fill='#adf0c5');d.text((110,662),'实景摆棋   /   走法推演   /   棋谱复盘',font=ImageFont.truetype(font,27),fill='#d3ebdf');image.save('poster.png')