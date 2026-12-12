"""Render the store covers and YouTube teaser using the game's own art and footage."""
from collections import deque
from pathlib import Path
import json
import subprocess
from PIL import Image, ImageDraw, ImageFilter, ImageFont, ImageOps

ROOT = Path(__file__).resolve().parents[1]
KIT = ROOT / 'release/itch-kit'
RAW = ROOT / 'qa-artifacts/release-media'
ART = ROOT / 'public/assets'
SHOTS = [('harvest','Break open the island','pickaxe_gold'),
         ('workshop','Fire up the workshop','furnace'),
         ('islands','Cross five biomes','bridge'),
         ('relics','Unleash the relics','thunder_rod'),
         ('spire','Face Vaelkor','sword_astral')]
NEAREST = Image.Resampling.NEAREST
CREAM = '#fff2cb'
GOLD = '#ffd873'


def font(size, display=False):
    file = 'pixelFont-7-8x14-sproutLands.ttf' if display else 'pixelFont-4-7x7-sproutLands.ttf'
    return ImageFont.truetype(str(ART / 'fonts' / file), size)


def title(draw, xy, words, size, fill, align='la'):
    draw.text((xy[0]+3,xy[1]+5),words,font=font(size,True),fill='#172d2b',anchor=align,stroke_width=2,stroke_fill='#172d2b')
    draw.text(xy,words,font=font(size,True),fill=fill,anchor=align,stroke_width=1,stroke_fill='#193830')


def island_mark():
    mark = Image.open(ROOT / 'public/favicon.png').convert('RGBA')
    # Only cut out the connected ocean; preserve the original shoreline and chest.
    px = mark.load()
    queue = deque([(0,0)])
    visited = set()
    while queue:
        x,y = queue.popleft()
        if (x,y) in visited or not (0 <= x < mark.width and 0 <= y < mark.height):
            continue
        visited.add((x,y))
        r,g,b,a = px[x,y]
        if b < r or b < g or b < 150:
            continue
        px[x,y] = (r,g,b,0)
        queue.extend(((x-1,y),(x+1,y),(x,y-1),(x,y+1)))
    return mark.crop(mark.getbbox())


def paste_mark(image, center, width):
    mark = island_mark()
    mark = mark.resize((width,round(width*mark.height/mark.width)),NEAREST)
    x,y = center[0]-mark.width//2,center[1]-mark.height//2
    shadow = Image.new('RGBA',image.size)
    shadow.paste((4,26,31,255),(x+5,y+12,x+5+mark.width,y+12+mark.height),mark)
    image.alpha_composite(shadow.filter(ImageFilter.GaussianBlur(9)))
    image.alpha_composite(mark,(x,y))


def wide_cover(subtitle):
    image = ImageOps.fit(Image.open(KIT/'screenshots/harvest.png').convert('RGBA'),(1280,720))
    gradient = Image.new('RGBA',image.size)
    draw = ImageDraw.Draw(gradient)
    for x in range(1280):
        draw.line((x,0,x,719),fill=(8,35,37,round(236-135*(x/1279)**1.5)))
    image.alpha_composite(gradient)
    paste_mark(image,(949,357),370)
    d = ImageDraw.Draw(image)
    title(d,(78,285),'FORAGE',112,CREAM,'ls')
    title(d,(78,424),'AHEAD',136,GOLD,'ls')
    d.rectangle((84,476,144,483),fill=GOLD)
    d.text((83,531),subtitle,font=font(26),fill=CREAM,anchor='ls')
    return image


def cover():
    # The horizontal water strip and its ripples come from the original game icon.
    mark = Image.open(ROOT/'public/favicon.png').convert('RGBA')
    water = mark.crop((0,0,128,10)).resize((384,30),NEAREST)
    cover = Image.new('RGBA',(630,500), '#14adcf')
    for row in range(17):
        offset = (row*101)%384
        for x in range(-offset,630,384):
            cover.alpha_composite(water,(x,row*30))
    shade = Image.new('RGBA',cover.size)
    d = ImageDraw.Draw(shade)
    for y in range(500):
        d.line((0,y,629,y), fill=(4,39,49,int(215*(y/499)**1.5)+12))
    cover.alpha_composite(shade)
    paste_mark(cover,(315,149),246)
    d = ImageDraw.Draw(cover)
    title(d,(315,354),'FORAGE',79,CREAM,'ms')
    title(d,(315,462),'AHEAD',104,GOLD,'ms')
    cover.convert('RGB').save(KIT/'itch-cover.png')
    wide_cover('GAMEPLAY TEASER').convert('RGB').save(KIT/'youtube-thumbnail.jpg',quality=94)
    wide_cover('PLAY ON LINUX OR IN YOUR BROWSER').convert('RGB').save(RAW/'end-card.png')


def tag(name, label, icon):
    frame = Image.new('RGBA',(1280,720))
    d = ImageDraw.Draw(frame)
    f = font(27,True)
    width = int(d.textlength(label.upper(),font=f)) + 100
    d.rectangle((28,620,28+width,686),fill=(11,37,38,231),outline=(126,182,150,240),width=2)
    d.rectangle((28,620,33,686),fill=GOLD)
    ico = Image.open(ART/'ui_icons'/(icon+'.png')).convert('RGBA').resize((40,40),NEAREST)
    frame.alpha_composite(ico,(47,634))
    d.text((100,654),label.upper(),font=f,fill=CREAM,anchor='lm')
    frame.save(RAW/(name+'-tag.png'))


def ff(*args):
    subprocess.run(['ffmpeg','-hide_banner','-loglevel','error','-y',*map(str,args)],check=True)


def duration(file):
    out = subprocess.check_output(['ffprobe','-v','error','-show_format','-of','json',str(file)])
    return float(json.loads(out)['format']['duration'])


if __name__ == '__main__':
    RAW.mkdir(parents=True,exist_ok=True)
    cover()
    encode = ['-c:v','libx264','-preset','veryfast','-crf','17','-pix_fmt','yuv420p','-threads','4','-r','30']
    parts = []
    for name,label,icon in SHOTS:
        tag(name,label,icon)
        original = RAW/(name+'.webm')
        # The final 4.6 seconds are recorded after the scene has signalled readiness.
        begin = max(0, duration(original)-4.5)
        segment = RAW/(name+'-cut.mp4')
        ff('-ss',begin,'-i',original,'-i',RAW/(name+'-tag.png'),'-filter_complex',
           '[0:v]fps=30[base];[base][1:v]overlay=0:0', '-t','3.75','-an',*encode,segment)
        parts.append(segment)
        if name == 'islands':
            tag('journal','Follow ten hidden trails','ring_copper')
            journal = KIT/'screenshots/discovery.png'
            if not journal.exists():
                journal = KIT/'screenshots/journal.png'
            insert = RAW/'journal-cut.mp4'
            ff('-loop','1','-framerate','30','-i',journal,'-i',RAW/'journal-tag.png',
               '-filter_complex','[0:v]scale=1280:-2:flags=neighbor,crop=1280:720:0:0[page];[page][1:v]overlay=0:0',
               '-t','2.8','-an',*encode,insert)
            parts.append(insert)
    end = RAW/'end-cut.mp4'
    ff('-loop','1','-framerate','30','-i',RAW/'end-card.png','-t','2.8','-an',*encode,end)
    parts.append(end)
    concat = RAW/'release-cuts.txt'
    concat.write_text(''.join("file '"+p.name+"'\n" for p in parts),encoding='ascii')
    total = sum(duration(p) for p in parts)
    ff('-f','concat','-safe','1','-i',concat,'-i',ROOT/'promo/audio/promo_soundtrack_30s.wav',
       '-map','0:v','-map','1:a','-t',total,'-c:v','copy','-c:a','aac','-b:a','192k','-ar','48000',
       '-af',f'afade=t=in:d=0.2,afade=t=out:st={total-1.25:.2f}:d=1.25','-movflags','+faststart',
       KIT/'forage-ahead-gameplay-teaser.mp4')
    print(f'Created {total:.1f}s of 1280x720 gameplay and end card; audio fades at the cut.')

