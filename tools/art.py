# イラスト(tools/art.cjs の書き出し)を img/sites に入れ、地図用の小さな画像 img/sites.webp を作り直す。
# 使い方: python3 tools/art.py <pngの置き場所>   写真がある名所は写真を優先する
import sys,json,pathlib
from PIL import Image,ImageOps
root=pathlib.Path(__file__).resolve().parent.parent;src=pathlib.Path(sys.argv[1])
photo=json.loads((root/'src-data/credits.json').read_text())
ids=[l.split('|')[0] for l in (root/'src-data/sites.txt').read_text().splitlines() if l and l[0]!='#']
for x in ids:
    if x not in photo and (src/f'{x}.png').exists():Image.open(src/f'{x}.png').convert('RGB').save(root/f'img/sites/{x}.jpg',quality=82,optimize=True,progressive=True)
sheet=Image.new('RGB',(96*12,96*-(-len(ids)//12)),'#ccc')
for n,x in enumerate(ids):
    p=root/f'img/sites/{x}.jpg'
    if p.exists():sheet.paste(ImageOps.fit(Image.open(p),(96,96),Image.LANCZOS,centering=(.5,.4)),(n%12*96,n//12*96))
    else:print('画像なし',x)
sheet.save(root/'img/sites.webp',quality=80);print(len(ids),'件')
