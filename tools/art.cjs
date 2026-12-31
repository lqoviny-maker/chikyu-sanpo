// 写真のない名所のイラストを描く。使い方: node tools/art.cjs <書き出し先(png)> [id,id…]
const fs=require('fs'),path=require('path'),{chromium}=require('playwright');
const out=path.resolve(process.argv[2]),only=process.argv[3]&&process.argv[3].split(','),dir=path.join(__dirname,'art'),A={};
for(const f of fs.readdirSync(dir))if(f!='kit.cjs')Object.assign(A,require(path.join(dir,f)));
(async()=>{fs.mkdirSync(out,{recursive:true});const b=await chromium.launch(),ids=Object.keys(A).filter(i=>!only||only.includes(i));
await Promise.all([0,1,2,3].map(async k=>{const p=await b.newPage({viewport:{width:900,height:600}});for(const id of ids.filter((_,i)=>i%4==k)){await p.setContent(`<body style="margin:0"><svg xmlns="http://www.w3.org/2000/svg" width="900" height="600" viewBox="0 0 900 600">${A[id]()}</svg>`);await p.screenshot({path:path.join(out,id+'.png')})}}));
await b.close();console.log(ids.length,'枚')})();
