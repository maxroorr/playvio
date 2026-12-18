from fontTools.ttLib import TTFont
from fontTools.varLib.instancer import instantiateVariableFont
from fontTools.pens.svgPathPen import SVGPathPen
from fontTools.pens.transformPen import TransformPen
import cairosvg,io,os
from PIL import Image
os.chdir(os.path.dirname(os.path.abspath(__file__)))
# The mark: a V lying on its side makes the outer play shape (Play + Vio), with a solid play inside it.
DEFS='''<linearGradient id="{p}a" x1="120" y1="90" x2="420" y2="300" gradientUnits="userSpaceOnUse"><stop offset="0" stop-color="#8A5BFF"/><stop offset=".5" stop-color="#FF4F9A"/><stop offset="1" stop-color="#FF9A4A"/></linearGradient>
<linearGradient id="{p}b" x1="420" y1="230" x2="130" y2="430" gradientUnits="userSpaceOnUse"><stop offset="0" stop-color="#FF8A4A"/><stop offset=".45" stop-color="#F0358B"/><stop offset="1" stop-color="#5B3DF5"/></linearGradient>
<linearGradient id="{p}c" x1="150" y1="180" x2="270" y2="330" gradientUnits="userSpaceOnUse"><stop offset="0" stop-color="#FFFFFF"/><stop offset="1" stop-color="#FFD9EC"/></linearGradient>
<linearGradient id="{p}g" x1="140" y1="80" x2="380" y2="250" gradientUnits="userSpaceOnUse"><stop offset="0" stop-color="#fff" stop-opacity=".75"/><stop offset="1" stop-color="#fff" stop-opacity="0"/></linearGradient>
<radialGradient id="{p}t" cx=".3" cy=".15" r="1.1"><stop offset="0" stop-color="#3A2A66"/><stop offset=".55" stop-color="#1B1430"/><stop offset="1" stop-color="#0E0A1A"/></radialGradient>'''
def mark(p='m',gloss=True):
    s=f'<path d="M150 122L372 256" stroke="url(#{p}a)" stroke-width="78" stroke-linecap="round" fill="none"/><path d="M372 256L150 390" stroke="url(#{p}b)" stroke-width="78" stroke-linecap="round" fill="none"/>'
    if gloss: s+=f'<path d="M148 100L350 222" stroke="url(#{p}g)" stroke-width="9" stroke-linecap="round" fill="none"/>'
    return s+f'<path d="M150 219L212 256L150 293Z" fill="url(#{p}c)" stroke="url(#{p}c)" stroke-width="40" stroke-linejoin="round"/>'
def icon(bg=True,sc=.94,r=118,p='m'):
    g=f'<g transform="translate(256 256) scale({sc}) translate(-258 -256)">{mark(p)}</g>'
    b=f'<rect width="512" height="512" rx="{r}" fill="url(#{p}t)"/><rect x="5" y="5" width="502" height="502" rx="{r-5}" fill="none" stroke="#fff" stroke-opacity=".16" stroke-width="6"/>' if bg else ''
    return f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512"><defs>{DEFS.replace("{p}",p)}</defs>{b}{g}</svg>'
f=instantiateVariableFont(TTFont('../ui/outfit.woff2'),{'wght':680});gs=f.getGlyphSet();cm=f.getBestCmap();cap=f['OS/2'].sCapHeight
def word(t):
    x=0;o=''
    for ch in t:
        p=SVGPathPen(gs,ntos=lambda v:str(round(v)));g=gs[cm[ord(ch)]];g.draw(TransformPen(p,(1,0,0,-1,x,cap)));o+=p.getCommands();x+=g.width+14
    return o,round(x)
W1,x1=word('Playvio')
def lock(c,p='w'):
    h=cap*1.75;k=h/512
    return f'<svg xmlns="http://www.w3.org/2000/svg" class="mark" viewBox="0 {-cap*.32:.0f} {x1+h+110:.0f} {h:.0f}" role="img" aria-label="PLAYVIO"><defs>{DEFS.replace("{p}",p)}</defs><g transform="translate(0 {-cap*.375:.0f}) scale({k*1.12:.4f}) translate(-60 -30)">{mark(p)}</g><path transform="translate({h+20:.0f} 0)" fill="{c}" d="{W1}"/></svg>'
open('../ui/logo.js','w').write('const LOGO='+repr(lock('currentColor'))+';\n')
open('icon.svg','w').write(icon());open('logo-light.svg','w').write(lock('#FFFFFF'));open('logo-dark.svg','w').write(lock('#1B1430'))
png=lambda s,w:cairosvg.svg2png(bytestring=s.encode(),output_width=w)
im=[Image.open(io.BytesIO(png(icon(sc=1.08 if z<=32 else .94),z))).convert('RGBA') for z in (16,24,32,48,64,128,256)]
im[-1].save('icon.ico',sizes=[(i.width,i.width) for i in im],append_images=im[:-1]);open('icon.png','wb').write(png(icon(),1024));open('mark.png','wb').write(png(icon(False),432))
B=Image.new('RGB',(1400,620),'#120C22');a=Image.open(io.BytesIO(png(icon(),380))).convert('RGBA');B.paste(a,(90,120),a);l=Image.open(io.BytesIO(png(lock('#FFFFFF'),820))).convert('RGBA');B.paste(l,(530,310-l.height//2),l)
for i,z in enumerate((64,32,16)): B.paste(im[{64:4,32:2,16:0}[z]],(530+i*90,470),im[{64:4,32:2,16:0}[z]])
B.save('brand.png')
