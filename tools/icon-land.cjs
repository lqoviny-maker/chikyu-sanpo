// アイコンの地球の陸地を、アプリの地図データからドットにする。使い方: node tools/icon-land.cjs 直径 > tools/icon-land.txt
global.window=global;const fs=require('fs'),vm=require('vm'),path=require('path'),P=path.join(__dirname,'..');
for(const f of['d3-array','d3-geo','topojson-client'])vm.runInThisContext(fs.readFileSync(P+'/vendor/'+f+'.min.js','utf8').replace(/typeof exports/g,'"undefined"').replace(/typeof define/g,'"undefined"'));
const t=JSON.parse(fs.readFileSync(P+'/data/world-low.json')),N=+process.argv[2]||80,p=d3.geoOrthographic().rotate([-122,-16]).scale(N/2).translate([N/2,N/2]),L=[];
for(const f of topojson.feature(t,t.objects.countries).features)if(f.geometry)for(const c of f.geometry.type=='Polygon'?[f.geometry.coordinates]:f.geometry.coordinates){const g={type:'Polygon',coordinates:[c[0]]},a=d3.geoArea(g);if(a>.0004&&a<6)L.push([g,d3.geoCentroid(g),Math.max(...c[0].map(q=>d3.geoDistance(q,d3.geoCentroid(g)))),f.properties.id])}
const out=[];for(let y=0;y<N;y++){let s='';for(let x=0;x<N;x++){const q=[x+.5,y+.5];if(Math.hypot(q[0]-N/2,q[1]-N/2)>N/2-.3){s+=' ';continue}const a=p.invert(q),h=L.find(l=>d3.geoDistance(a,l[1])<=l[2]&&d3.geoContains(l[0],a));s+=h?h[3]=='JPN'?'j':h[3]=='ATA'||h[3]=='GRL'||a[1]>72?'i':'#':'.'}out.push(s)}
console.log(out.join('\n'));
