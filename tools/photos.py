# Wikimedia Commons から名所の写真と作者・ライセンスを取得する。使い方: python3 -I tools/photos.py <原寸の保存先>
import json,re,sys,time,html,pathlib,urllib.request,urllib.parse,urllib.error,io
from concurrent.futures import ThreadPoolExecutor
from PIL import Image,ImageOps
root=pathlib.Path(__file__).resolve().parent.parent;raw=pathlib.Path(sys.argv[1]);OFF='--offline' in sys.argv  # 保存済みの写真だけで作り直す
# Wikimedia の利用ルール(https://w.wiki/4wJS)に従い、連絡先を環境変数 PHOTO_CONTACT で渡す
import os
CONTACT=os.environ.get('PHOTO_CONTACT','')
if not OFF and not CONTACT:sys.exit('PHOTO_CONTACT に連絡先を設定してください(保存済みだけ使うなら --offline)')
UA={'User-Agent':f'geo-learning-app/1.0 ({CONTACT})'}
# 記事名が表示名と違うもの
T=dict(yakushima='縄文杉',kiyomizu='清水寺',kinkaku='鹿苑寺',shirakawago='白川郷',todaiji='東大寺',shuri='首里城',kumano='那智滝',iwami='石見銀山',hiraizumi='中尊寺',gunkanjima='端島 (長崎県)',seibi='国立西洋美術館',okinoshima='宗像大社',mozu='大仙陵古墳',amami='西表島',sado='佐渡金山',asuka='石舞台古墳',forbidden='紫禁城',hoian='ホイアン市',kathmandu='ボダナート',jerusalem='岩のドーム',eiffel='エッフェル塔',msm='モン・サン＝ミシェル',versailles='ヴェルサイユ宮殿',colosseum='コロッセオ',venice='ヴェネツィア',belem='ベレンの塔',prague='カレル橋',budapest='国会議事堂 (ハンガリー)',acropolis='パルテノン神殿',sofiakyiv='聖ソフィア大聖堂 (キエフ)',windmill='キンデルダイク＝エルスハウトの風車網',giza='ギザの大ピラミッド',marrakesh='ジャマ・エル・フナ広場',lalibela='ラリベラ',baobab='バオバブの並木道',capetown='テーブルマウンテン',liberty='自由の女神像 (ニューヨーク)',grandcanyon='グランド・キャニオン',yellowstone='グランド・プリズマティック・スプリング',rockies='モレーン湖',quebec='ケベック旧市街',uyuni='ウユニ塩原',moai='モアイ',rio='コルコバードのキリスト像',iguazu='イグアスの滝',marina='マリーナベイ・サンズ',samarkand='レギスタン広場',rice='フィリピン・コルディリェーラの棚田群',ayutthaya='アユタヤ遺跡',wall='万里の長城',terracotta='兵馬俑',varanasi='ワーラーナシー',everest='エベレスト',bigben='ビッグ・ベン',cappadocia='カッパドキア',budapest_='')
F=json.loads((root/'src-data/photo-files.json').read_text()) if (root/'src-data/photo-files.json').exists() else {}  # 写真を名指しする場合 {id: "File名"}
def get(u,n=5):
    for i in range(n):
        try:return urllib.request.urlopen(urllib.request.Request(u,headers=UA),timeout=30).read()
        except urllib.error.HTTPError as e:
            if e.code not in(429,503) or i==n-1:raise
            print('待機',e.headers.get('Retry-After'),u[8:30],flush=True);time.sleep(min(int(e.headers.get('Retry-After') or 5),90)+1)
cache=raw/'api.json';C=json.loads(cache.read_text()) if cache.exists() else {}
def api(host,**k):  # 同じ問い合わせは保存済みの結果を使う
    u=f'https://{host}/w/api.php?'+urllib.parse.urlencode(dict(action='query',format='json',formatversion=2,**k))
    if u not in C and OFF:return {'query':{'pages':[]}}
    if u not in C:C[u]=json.loads(get(u));cache.write_text(json.dumps(C));time.sleep(1)
    return C[u]
sites=[l.split('|') for l in (root/'src-data/sites.txt').read_text().splitlines() if l and l[0]!='#']
want={a[0]:T.get(a[0]) or re.sub(r'\(.*?\)','',a[1]) for a in sites}
ids=list(want);files={}
for i in range(0,len(ids),50):
    q=api('ja.wikipedia.org',titles='|'.join(want[x] for x in ids[i:i+50]),prop='pageimages',piprop='name',pilimit=50,redirects=1)['query']
    m={x['from']:x['to'] for k in('normalized','redirects') for x in q.get(k,[])};pg={p['title']:p.get('pageimage') for p in q['pages']}
    for x in ids[i:i+50]:
        t=want[x]
        for _ in range(3):t=m.get(t,t)
        if pg.get(t):files[x]=pg[t]
files.update(F)
print('写真なし:',{x:want[x] for x in ids if x not in files},flush=True)
info={};names=[(x,f) for x,f in files.items() if not re.search(r'\.(svg|gif)$|map',f,re.I)];print('地図などを除外:',[x for x,f in files.items() if (x,f) not in names],flush=True)
norm=lambda f:f.replace('_',' ')
def known():return {p['title'][5:]:p['imageinfo'][0] for j in C.values() for p in j.get('query',{}).get('pages',[]) if p.get('imageinfo') and 'extmetadata' in p['imageinfo'][0]}
miss=[norm(f) for _,f in names if norm(f) not in known()]
for i in range(0,len(miss),40):api('commons.wikimedia.org',titles='|'.join('File:'+f for f in miss[i:i+40]),prop='imageinfo',iiprop='url|extmetadata|mime',iiurlwidth=960)
K=known();info={x:K[norm(f)] for x,f in names if norm(f) in K};print('情報なし:',[x for x,f in names if x not in info])
strip=lambda s:re.sub(r'\s+',' ',html.unescape(re.sub(r'<[^>]+>','',s or ''))).strip()
def one(x):
    i=info[x];e=i['extmetadata'];g=lambda k:strip(e.get(k,{}).get('value'))
    p=raw/(x+'__'+re.sub(r'\W','',files[x])[-40:])
    if not p.exists() and OFF:return x,None
    if not p.exists():p.write_bytes(get(i['thumburl'].replace('//thumb.wikimedia.org/','//upload.wikimedia.org/').split('?')[0]))
    im=ImageOps.exif_transpose(Image.open(p)).convert('RGB');im.thumbnail((900,1100));im.save(root/f'img/sites/{x}.jpg',quality=76,optimize=True,progressive=True)
    return x,dict(by=(g('Artist') or g('Credit') or '不明')[:90],lic=g('LicenseShortName'),lurl=g('LicenseUrl'),url=i['descriptionurl'])
with ThreadPoolExecutor(1) as ex:cr={k:v for k,v in ex.map(one,info) if v}
order=[a[0] for a in sites];(root/'src-data/credits.json').write_text(json.dumps({x:cr[x] for x in order if x in cr},ensure_ascii=False,indent=1))
sheet=Image.new('RGB',(96*12,96*-(-len(order)//12)),'#ccc')
for n,x in enumerate(order):
    if (root/f'img/sites/{x}.jpg').exists():sheet.paste(ImageOps.fit(Image.open(root/f'img/sites/{x}.jpg'),(96,96),centering=(.5,.4)),(n%12*96,n//12*96))
sheet.save(root/'img/sites.webp',quality=80)
print(len(cr),'枚', {c['lic'] for c in cr.values()})
