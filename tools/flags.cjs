// 国旗の一覧画像 img/flags.webp を作る。使い方: node tools/flags.cjs <flag-iconsのあるnode_modules>
const {chromium}=require('playwright'),fs=require('fs'),path=require('path');
(async()=>{const c=JSON.parse(fs.readFileSync(path.join(__dirname,'../data/countries.json'))),d=path.resolve(process.argv[2],'flag-icons/flags/4x3');
const h='<body style="margin:0;display:grid;grid-template-columns:repeat(15,96px);width:1440px">'+c.map(x=>`<img width=96 height=72 src="data:image/svg+xml;base64,${fs.readFileSync(path.join(d,x.cc.toLowerCase()+'.svg')).toString('base64')}">`).join('');
const b=await chromium.launch(),p=await b.newPage({viewport:{width:1440,height:Math.ceil(c.length/15)*72}});await p.setContent(h);await p.waitForTimeout(800);
await p.screenshot({path:path.join(__dirname,'../img/flags.png')});await b.close()})()
