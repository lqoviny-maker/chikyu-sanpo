// 使い方: node tools/build.cjs <Natural Earth等の生データ置き場> <mapshaperとworld-countriesのあるnode_modules>
// src-data/*.txt と地図の生データから data/*.json を作る。
const fs=require('fs'),path=require('path'),{execFileSync}=require('child_process');
const [raw,nm]=process.argv.slice(2).map(p=>path.resolve(p)),root=path.join(__dirname,'..'),src=path.join(root,'src-data'),out=path.join(root,'data');
const rd=f=>JSON.parse(fs.readFileSync(path.join(raw,f+'.json'),'utf8')).features,txt=f=>fs.readFileSync(path.join(src,f),'utf8').split('\n').filter(Boolean);
const tmp=path.join(raw,'tmp');fs.mkdirSync(tmp,{recursive:true});
const ms=a=>execFileSync('node',['--max-old-space-size=6000',path.join(nm,'mapshaper/bin/mapshaper'),...a],{stdio:['ignore','ignore','pipe']});
const save=(f,rows)=>fs.writeFileSync(path.join(out,f),Array.isArray(rows)?'[\n'+rows.map(r=>JSON.stringify(r)).join(',\n')+'\n]\n':JSON.stringify(rows));
const r=(n,d=2)=>+n.toFixed(d);
const NE=rd('ne_10m_admin_0_countries_jpn');
// --- 国
const wc=JSON.parse(fs.readFileSync(path.join(nm,'world-countries/countries.json'))),alias={KOS:'UNK',PSX:'PSE',SDS:'SSD',SAH:'ESH'};
const countries=[],info={},feat=Object.fromEntries([1,2,3,4].flatMap(i=>txt(`feature${i}.txt`)).map(l=>l.split('|')).map(a=>[a[0],a.slice(1)]));
for(let i=1;i<=4;i++){let reg='';for(const l of txt(`countries${i}.txt`)){if(l[0]=='#'){reg=l.slice(1);continue}
 const [id,name,official,capital,lang,money,origin,ev]=l.split('|'),w=wc.find(x=>x.cca3==(alias[id]||id)),n=NE.find(f=>f.properties.ADM0_A3==id).properties;
 const c={id,name,official,region:reg,capital,lang,money,origin,ev:ev.split(';').map(e=>{const k=e.indexOf(':');return[e.slice(0,k),e.slice(k+1)]}),area:w.area,pop:Math.round(n.POP_EST),x:r(n.LABEL_X),y:r(n.LABEL_Y),en:w.name.common,cc:w.cca2,...(feat[id]?{f:feat[id]}:{})};
 countries.push(c);info[id]=c}}
save('countries.json',countries);
// --- 国境(日本政府の立場に基づく Natural Earth の日本版)
const sov={FR1:'フランス',GB1:'イギリス',US1:'アメリカ',NL1:'オランダ',AU1:'オーストラリア',NZ1:'ニュージーランド',DN1:'デンマーク',FI1:'フィンランド',CH1:'中国'};
const fc=NE.filter(f=>!['BRI','BRT','SCR','USG','ATC','CLP','CSI'].includes(f.properties.ADM0_A3)).map(f=>{const p=f.properties,i=info[p.ADM0_A3];return{type:'Feature',properties:{id:p.ADM0_A3,name:i?i.name:p.NAME_JA,c:p.MAPCOLOR7,x:r(p.LABEL_X),y:r(p.LABEL_Y),r:p.LABELRANK,...(i?{}:{sov:sov[p.SOV_A3]||''})},geometry:f.geometry}});
fs.writeFileSync(tmp+'/c.json',JSON.stringify({type:'FeatureCollection',features:fc}));
ms([tmp+'/c.json','-simplify','visvalingam','weighted','7%','keep-shapes','-rename-layers','countries','-o',out+'/world.json','format=topojson','quantization=40000']);
ms([tmp+'/c.json','-simplify','visvalingam','weighted','0.9%','-filter-islands','min-area=6000km2','keep-shapes','-rename-layers','countries','-o',out+'/world-low.json','format=topojson','quantization=8000']);
// --- 都道府県
const pf=Object.fromEntries(txt('prefs.txt').map(l=>l.split('|')).map(a=>[a[0],a]));
const jp=rd('japan').map(f=>({type:'Feature',properties:{id:f.properties.id,name:f.properties.nam_ja},geometry:f.geometry}));
fs.writeFileSync(tmp+'/j.json',JSON.stringify({type:'FeatureCollection',features:jp}));
ms([tmp+'/j.json','-simplify','visvalingam','weighted','5%','keep-shapes','-filter-islands','min-area=1km2','-rename-layers','prefs','-o',out+'/japan.json','format=topojson','quantization=30000']);
const cap={1:[141.35,43.06],2:[140.74,40.82],3:[141.15,39.70],4:[140.87,38.27],5:[140.10,39.72],6:[140.36,38.24],7:[140.47,37.75],8:[140.45,36.34],9:[139.88,36.57],10:[139.06,36.39],11:[139.65,35.86],12:[140.12,35.61],13:[139.69,35.69],14:[139.64,35.45],15:[139.02,37.90],16:[137.21,36.70],17:[136.63,36.59],18:[136.22,36.07],19:[138.57,35.66],20:[138.18,36.65],21:[136.72,35.39],22:[138.38,34.98],23:[136.91,35.18],24:[136.51,34.73],25:[135.87,35.00],26:[135.76,35.02],27:[135.52,34.69],28:[135.18,34.69],29:[135.83,34.69],30:[135.17,34.23],31:[134.24,35.50],32:[133.05,35.47],33:[133.93,34.66],34:[132.46,34.40],35:[131.47,34.19],36:[134.56,34.07],37:[134.04,34.34],38:[132.77,33.84],39:[133.53,33.56],40:[130.42,33.61],41:[130.30,33.25],42:[129.87,32.75],43:[130.74,32.79],44:[131.61,33.24],45:[131.42,31.91],46:[130.56,31.56],47:[127.68,26.21]};
save('prefs.json',Object.values(pf).map(a=>({id:+a[0],name:a[1],capital:a[2],region:a[3],origin:a[4],spots:a[5].split('、'),x:cap[a[0]][0],y:cap[a[0]][1]})));
// --- 都市  [名前, 英語名, 経度, 緯度, 国, 人口, 重要度, 首都=1/県庁所在地=2]
const fix={'キエフ':'キーウ','ヌル-スルタン':'アスタナ','ブリュッセル＝ヴィル':'ブリュッセル','マルキョク州':'マルキョク','フナフティ島':'フナフティ','サウス・タラワ':'タラワ','ハリコフ':'ハルキウ','オデッサ':'オデーサ','リヴォフ':'リヴィウ','東京都':'東京','グアテマラ市':'グアテマラシティ','バグダード':'バグダッド','カーブル':'カブール','ネピドー':'ネーピードー','タシュケント':'タシケント','アシガバート':'アシガバット','フランクフルト・アム・マイン':'フランクフルト','ハボローネ':'ハボロネ','パナマ市':'パナマシティ','レイキャヴィーク':'レイキャビク'};
const notCap=new Set(['京都市','バギオ','ハーグ','コロンボ','ダルエスサラーム','ラゴス','ヤンゴン','アビジャン','テルアビブ','ハルゲイサ','バルパライソ','ヨハネスブルグ','コトヌー','ブジュンブラ','マラボ','アイウン','ロバンバ','ビル・ラルフー','プトラジャヤ','スクレ']);
const clean=(n,c)=>{n=fix[n]||n;n=n.replace(/\s*[（(].*?[)）]/g,'').replace(/ヴァ/g,'バ').replace(/ヴィ/g,'ビ').replace(/ヴェ/g,'ベ').replace(/ヴォ/g,'ボ').replace(/ヴ/g,'ブ');if(c!='JPN'&&n.length>2)n=n.replace(/(直轄市|特別市|広域市|市)$/,'');return n};
const cities=[],seen=new Set;
for(const {properties:p} of rd('ne_10m_populated_places').sort((a,b)=>b.properties.POP_MAX-a.properties.POP_MAX)){
 const c=/^Admin-0 cap/.test(p.FEATURECLA)&&!notCap.has(p.NAME_JA);if(!c&&p.SCALERANK>7||!p.NAME_JA||/[A-Za-z]{3}/.test(p.NAME_JA)&&p.NAME_JA!='ワシントンD.C.')continue;
 const id=p.ADM0_A3=='SOL'?'SOM':p.ADM0_A3=='CYN'?'CYP':p.ADM0_A3=='SSD'?'SDS':p.ADM0_A3,n=clean(p.NAME_JA,id);if(id=='JPN'&&Object.values(pf).some(a=>a[2]==n))continue;
 const k=n+id;if(seen.has(k))continue;seen.add(k);cities.push([n,p.NAMEASCII,r(p.LONGITUDE),r(p.LATITUDE),id,Math.max(0,p.POP_MAX),c?Math.min(p.SCALERANK,3):p.SCALERANK,c?1:0])}
const popJ=Object.fromEntries(rd('ne_10m_populated_places').filter(f=>f.properties.ADM0_A3=='JPN').map(f=>[f.properties.NAME_JA,f.properties.POP_MIN]));
for(const a of Object.values(pf))if(a[0]!=13)cities.push([a[2],'',...cap[a[0]],'JPN',popJ[a[2]]||0,[1,4,14,23,26,27,28,34,40].includes(+a[0])?2:5,2]);
for(const x of [['ギテガ','Gitega',29.92,-3.43,'BDI'],['シウダ・デ・ラ・パス','Ciudad de la Paz',10.82,1.59,'GNQ'],['ヤレン','Yaren',166.92,-.55,'NRU'],['アバルア','Avarua',-159.78,-21.21,'COK'],['アロフィ','Alofi',-169.92,-19.06,'NIU'],['ラマッラ','Ramallah',35.2,31.9,'PSX'],['ヌーク','Nuuk',-51.72,64.18,'GRL']]){const i=cities.findIndex(c=>c[0]==x[0]&&c[4]==x[4]||c[1]==x[1]);if(i>=0)cities.splice(i,1);cities.push([...x,0,3,1])}
save('cities.json',cities);
// --- 川・湖
const rv=Object.fromEntries(txt('rivers.txt').map(l=>l.split('=')));
fs.writeFileSync(tmp+'/r.json',JSON.stringify({type:'FeatureCollection',features:rd('ne_50m_rivers_lake_centerlines').filter(f=>f.geometry&&f.properties.scalerank<=5).map(f=>({type:'Feature',properties:{n:rv[f.properties.name]||'',r:f.properties.scalerank},geometry:f.geometry}))}));
fs.writeFileSync(tmp+'/l.json',JSON.stringify({type:'FeatureCollection',features:rd('ne_50m_lakes').filter(f=>f.properties.scalerank<=1).map(f=>({type:'Feature',properties:{},geometry:f.geometry}))}));
ms([tmp+'/r.json','-simplify','25%','-rename-layers','rivers','-o',out+'/rivers.json','format=topojson','quantization=20000']);
ms([tmp+'/l.json','-simplify','55%','keep-shapes','-rename-layers','lakes','-o',out+'/lakes.json','format=topojson','quantization=20000']);
// --- 海・山・砂漠の名前 [名前, 経度, 緯度, 重要度, 種類 s=海 m=地形]
const cen=g=>{let best,ba=-1;for(const p of g.type=='Polygon'?[g.coordinates]:g.coordinates){let xs=p[0].map(c=>c[0]),ys=p[0].map(c=>c[1]);const a=Math.min(...xs),b=Math.max(...xs),c=Math.min(...ys),d=Math.max(...ys);if((b-a)*(d-c)>ba){ba=(b-a)*(d-c);
  let A=0,X=0,Y=0;p[0].forEach((q,i)=>{const n=p[0][(i+1)%p[0].length],k=q[0]*n[1]-n[0]*q[1];A+=k;X+=(q[0]+n[0])*k;Y+=(q[1]+n[1])*k});best=[X/3/A,Y/3/A]}}return best};
const labels=[['太平洋',-160,8,0,'s'],['太平洋',165,28,0,'s'],['太平洋',-120,-28,0,'s'],['大西洋',-40,28,0,'s'],['大西洋',-18,-22,0,'s'],['インド洋',78,-22,0,'s'],['北極海',-170,82,0,'s'],['南極海',60,-62,0,'s']],ls=new Set;
for(const f of rd('ne_50m_geography_marine_polys')){const p=f.properties;if(!p.scalerank||!p.name_ja||ls.has(p.name_ja)||/川$|北西航路/.test(p.name_ja))continue;ls.add(p.name_ja);labels.push([p.name_ja,...cen(f.geometry).map(n=>r(n)),p.scalerank,'s'])}
const good={'グレートディヴァイディング山脈':'グレートディバイディング山脈','エルブルス山':'エルブールズ山脈'},bad=/ホーリック|ドーム|テラ・|サヘル川|オクシデンタル山脈|アメリカ高原|ペンサコーラ|オリエンタル山脈|クリスタル山|マト|^武夷山$|コルディ|アルティプラニ|アルゲイニー|チャコ・|ロックフェラー|アラスカ北極/;
for(const f of rd('ne_50m_geography_regions_polys')){const p=Object.fromEntries(Object.entries(f.properties).map(([k,v])=>[k.toLowerCase(),v]));if(p.scalerank>3||!p.name_ja||ls.has(p.name_ja)||bad.test(p.name_ja)||!/Range|mtn|Desert|Plateau|Plain|Basin/i.test(p.featurecla))continue;ls.add(p.name_ja);labels.push([good[p.name_ja]||p.name_ja,...cen(f.geometry).map(n=>r(n)),p.scalerank+1,'m'])}
save('labels.json',labels);
// --- 海流・遺産
const pt=s=>s.split(',').map(Number);
save('currents.json',txt('currents.txt').map(l=>{const a=l.split('|');return{id:a[0],name:a[1],kind:a[2],sea:a[3],dir:a[4],text:a[5],path:a[6].split(' ').map(pt)}}));
let sec='',cr={};try{cr=JSON.parse(fs.readFileSync(path.join(src,'credits.json')))}catch{}
save('sites.json',txt('sites.txt').flatMap(l=>{if(l[0]=='#'){sec=l.slice(1);return[]}const a=l.split('|'),[x,y]=pt(a[4]);return[{id:a[0],name:a[1],official:a[2],c:a[3],area:sec,x,y,type:a[5],year:+a[6]||0,en:a[7],text:a[8],tip:a[9],...(cr[a[0]]?{img:cr[a[0]]}:fs.existsSync(path.join(root,'img/sites',a[0]+'.jpg'))?{img:{art:1}}:{})}]}));
for(const f of fs.readdirSync(out))console.log(f,(fs.statSync(path.join(out,f)).size/1024|0)+'KB');
console.log(cities.length,labels.length,countries.filter(c=>!cities.some(x=>x[4]==c.id&&x[7]==1)).map(c=>c.id),cities.filter(c=>c[7]==1).map(c=>c[0]).join(' '));
console.log(labels.map(l=>l[0]).join(' '))
