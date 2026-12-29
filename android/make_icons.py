#!/usr/bin/env python3
"""Every picture of the Android app from the client's own logo: launcher (square, round, adaptive, themed), splash, the
full-colour mark beside a notification, and the white status-bar shape. Run: python3 android/make_icons.py
Needs Pillow, and node with playwright to draw the glyph."""
import os, subprocess
from PIL import Image, ImageDraw

HERE = os.path.dirname(os.path.abspath(__file__)); ROOT = os.path.dirname(HERE); RES = os.path.join(HERE, 'app/src/main/res')
DENS = {'mdpi': 1, 'hdpi': 1.5, 'xhdpi': 2, 'xxhdpi': 3, 'xxxhdpi': 4}
basket = Image.open(os.path.join(ROOT, 'apps/web/public/brand/fruitphil/basket.webp')).convert('RGBA')
png = os.path.join(HERE, 'brand/status-glyph.png')
subprocess.run(['node', '-e', f"""const {{chromium}}=require('playwright');(async()=>{{const b=await chromium.launch();const p=await b.newPage({{viewport:{{width:960,height:960}}}});await p.setContent('<style>body{{margin:0}}svg{{width:960px;height:960px;display:block}}</style>'+require('fs').readFileSync('{HERE}/brand/status-glyph.svg','utf8'));await p.screenshot({{path:'{png}',omitBackground:true}});await b.close()}})()"""], check=True, env={**os.environ, 'NODE_PATH': subprocess.run(['npm', 'root', '-g'], capture_output=True, text=True).stdout.strip()})
glyph = Image.open(png).convert('RGBA').split()[3]


def art(size, part):
    """The basket on nothing, `part` of the width."""
    w = int(size * part); im = basket.resize((w, round(w * basket.height / basket.width)), Image.LANCZOS)
    out = Image.new('RGBA', (size, size), (0, 0, 0, 0)); out.paste(im, ((size - im.width) // 2, (size - im.height) // 2), im); return out


def white(size, part):
    n = int(size * part); w = Image.new('RGBA', (n, n), (255, 255, 255, 255)); w.putalpha(glyph.resize((n, n), Image.LANCZOS))
    out = Image.new('RGBA', (size, size), (0, 0, 0, 0)); out.paste(w, ((size - n) // 2, (size - n) // 2), w); return out


def cut(im, round_):
    big = im.width * 4; m = Image.new('L', (big, big), 0); d = ImageDraw.Draw(m)
    d.ellipse((0, 0, big - 1, big - 1), fill=255) if round_ else d.rounded_rectangle((0, 0, big - 1, big - 1), radius=int(big * .22), fill=255)
    out = Image.new('RGBA', im.size, (0, 0, 0, 0)); out.paste(im, (0, 0), m.resize(im.size, Image.LANCZOS)); return out


def save(im, folder, name): os.makedirs(os.path.join(RES, folder), exist_ok=True); im.save(os.path.join(RES, folder, name), optimize=True)


for d, k in DENS.items():
    n = int(48 * k); sq = Image.new('RGBA', (n, n), (0, 0, 0, 255)); sq.alpha_composite(art(n, .84))
    save(cut(sq, False), f'mipmap-{d}', 'ic_launcher.png'); save(cut(sq, True), f'mipmap-{d}', 'ic_launcher_round.png')
    f = int(108 * k); save(art(f, .58), f'mipmap-{d}', 'ic_launcher_foreground.png'); save(white(f, .46), f'mipmap-{d}', 'ic_launcher_monochrome.png')
    save(art(int(288 * k), .52), f'mipmap-{d}', 'ic_splash.png'); save(white(int(24 * k), .92), f'drawable-{d}', 'ic_stat_notify.png')
big = Image.new('RGBA', (256, 256), (0, 0, 0, 255)); big.alpha_composite(art(256, .82)); save(cut(big, True), 'drawable-nodpi', 'emblem.png')
white(96, .92).save(os.path.join(ROOT, 'apps/web/public/status-96.png'), optimize=True)
print('icons made')
