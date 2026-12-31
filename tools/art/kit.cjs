// イラスト用の部品。画面は 900x600、光は左上から。
const n=v=>typeof v=='number'?+v.toFixed(1):v,A=o=>Object.entries(o||{}).map(([k,v])=>` ${k}="${n(v)}"`).join('');
let uid=0;
const K={
R:(x,y,w,h,f,o)=>`<rect x="${n(x)}" y="${n(y)}" width="${n(w)}" height="${n(h)}" fill="${f}"${A(o)}/>`,
C:(x,y,r,f,o)=>`<circle cx="${n(x)}" cy="${n(y)}" r="${n(r)}" fill="${f}"${A(o)}/>`,
E:(x,y,a,b,f,o)=>`<ellipse cx="${n(x)}" cy="${n(y)}" rx="${n(a)}" ry="${n(b)}" fill="${f}"${A(o)}/>`,
P:(p,f,o)=>`<polygon points="${p}" fill="${f}"${A(o)}/>`,
D:(d,f,o)=>`<path d="${d}" fill="${f}"${A(o)}/>`,
L:(d,c,w,o)=>`<path d="${d}" fill="none" stroke="${c}" stroke-width="${w}" stroke-linecap="round" stroke-linejoin="round"${A(o)}/>`,
G:(s,t,o)=>`<g transform="${t}"${A(o)}>${s}</g>`,
rep:(k,f)=>Array.from({length:k},(_,i)=>f(i)).join(''),
rnd(seed){let a=seed*7919|0;return(l=0,h=1)=>{a=a+0x6D2B79F5|0;let t=Math.imul(a^a>>>15,1|a);t=t+Math.imul(t^t>>>7,61|t)^t;return l+((t^t>>>14)>>>0)/4294967296*(h-l)}},
sky(a,b,y=600){const i='s'+uid++;return`<defs><linearGradient id="${i}" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${a}"/><stop offset="1" stop-color="${b}"/></linearGradient></defs>`+K.R(0,0,900,y,`url(#${i})`)},
sun:(x,y,r,c='#fff3c4')=>K.C(x,y,r*1.6,c,{opacity:.25})+K.C(x,y,r,c),
cloud:(x,y,s=1,c='#fff',o=.9)=>K.G(K.E(0,0,70,16,c)+K.C(-26,-10,20,c)+K.C(6,-20,28,c)+K.C(36,-8,18,c),`translate(${x} ${y}) scale(${s})`,{opacity:o}),
// なだらかな丘
hill(y,amp,f,seed=1,to=600){const r=K.rnd(seed);let d=`M-20 ${to}L-20 ${n(y+r(-amp,amp))}`;let px=-20,py=y+r(-amp,amp);for(let x=130;x<=1030;x+=150){const ny=y+r(-amp,amp);d+=`C${px+75} ${n(py)} ${x-75} ${n(ny)} ${x} ${n(ny)}`;px=x;py=ny}return K.D(d+`L1030 ${to}Z`,f)},
// 角ばった山
peak(x,y,w,h,f,snow,sh='#0003'){const t=`${x},${y-h}`;let s=K.P(`${x-w/2},${y} ${x-w*.2},${y-h*.55} ${t} ${x+w*.24},${y-h*.5} ${x+w/2},${y}`,f)+K.P(`${t} ${x+w*.24},${y-h*.5} ${x+w/2},${y} ${x+w*.08},${y} ${x-w*.03},${y-h*.4}`,sh);if(snow)s+=K.P(`${t} ${x-w*.127},${y-h*.7} ${x-w*.07},${y-h*.62} ${x-w*.02},${y-h*.72} ${x+w*.05},${y-h*.6} ${x+w*.1},${y-h*.7} ${x+w*.15},${y-h*.69}`,snow);return s},
wave:(y,c,k=14,seed=3,to=590,o=.5)=>{const r=K.rnd(seed);return K.rep(k,()=>{const yy=r(y,to),x=r(0,860),w=r(20,50)+(yy-y)*.25;return K.L(`M${n(x)} ${n(yy)}h${n(w)}`,c,n(2+(yy-y)/120),{opacity:o})})},
tree:(x,y,s,f='#3f7d4a',t='#6b4a30')=>K.R(x-3*s,y-20*s,6*s,20*s,t)+K.C(x,y-36*s,20*s,f)+K.C(x-13*s,y-26*s,14*s,f)+K.C(x+13*s,y-26*s,14*s,f)+K.C(x+8*s,y-32*s,14*s,'#0000001c'),
pine:(x,y,s,f='#2f5d46')=>K.R(x-2.5*s,y-10*s,5*s,10*s,'#5b4030')+K.P(`${n(x-20*s)},${n(y-8*s)} ${x},${n(y-46*s)} ${n(x+20*s)},${n(y-8*s)}`,f)+K.P(`${n(x-15*s)},${n(y-28*s)} ${x},${n(y-66*s)} ${n(x+15*s)},${n(y-28*s)}`,f)+K.P(`${x},${n(y-66*s)} ${n(x+15*s)},${n(y-28*s)} ${n(x+20*s)},${n(y-8*s)} ${x},${n(y-8*s)}`,'#0000001c'),
cypress:(x,y,h,f='#2f5b45')=>K.D(`M${x} ${y-h}C${x+h*.16} ${y-h*.55} ${x+h*.14} ${y-h*.1} ${x} ${y}C${x-h*.14} ${y-h*.1} ${x-h*.16} ${y-h*.55} ${x} ${y-h}Z`,f),
palm(x,y,h,f='#3f8a52',lean=18){const tx=x+lean,ty=y-h;return K.L(`M${x} ${y}Q${x} ${y-h*.5} ${tx} ${ty}`,'#8a6a48',h*.05)+[[-1,.15],[-.85,-.35],[-.35,-.55],[.35,-.55],[.85,-.35],[1,.15]].map(([a,b])=>K.D(`M${tx} ${ty}Q${n(tx+a*h*.2)} ${n(ty+b*h*.35-h*.08)} ${n(tx+a*h*.36)} ${n(ty+b*h*.3+h*.1)}Q${n(tx+a*h*.16)} ${n(ty+b*h*.3+h*.02)} ${tx} ${ty}Z`,f)).join('')},
wood(y,c1,c2,seed=5,k=26,s=1.6){const r=K.rnd(seed);return K.rep(k,i=>K.C(n(i*(940/k)-10+r(-12,12)),n(y+r(-12,12)),n(r(22,36)*s),i%2?c1:c2))},
arch:(x,y,w,h,f,o)=>K.D(`M${n(x)} ${n(y+h)}V${n(y+w/2)}A${n(w/2)} ${n(w/2)} 0 0 1 ${n(x+w)} ${n(y+w/2)}V${n(y+h)}Z`,f,o),
gothic:(x,y,w,h,f,o)=>K.D(`M${n(x)} ${n(y+h)}V${n(y+w*.8)}Q${n(x)} ${n(y+w*.25)} ${n(x+w/2)} ${n(y)}Q${n(x+w)} ${n(y+w*.25)} ${n(x+w)} ${n(y+w*.8)}V${n(y+h)}Z`,f,o),
arches:(x,y,w,h,k,gap,f,t='arch')=>K.rep(k,i=>K[t](x+i*(w+gap),y,w,h,f)),
wins:(x,y,w,h,cx,cy,gx,gy,f)=>K.rep(cy,j=>K.rep(cx,i=>K.R(x+i*gx,y+j*gy,w,h,f))),
// 右半分に影
sh:(x,y,w,h,o=.14)=>K.R(x,y,w,h,'#1b1030',{opacity:o}),
dome:(x,y,r,f,k=1)=>K.D(`M${n(x-r)} ${y}A${n(r)} ${n(r*k)} 0 0 1 ${n(x+r)} ${y}Z`,f)+K.D(`M${x} ${n(y-r*k)}A${n(r)} ${n(r*k)} 0 0 1 ${n(x+r)} ${y}H${n(x+r*.35)}Q${n(x+r*.5)} ${n(y-r*k*.6)} ${x} ${n(y-r*k)}Z`,'#1b1030',{opacity:.14}),
onion(x,y,r,f,stripes){const d=`M${n(x-r*.62)} ${y}C${n(x-r*1.45)} ${n(y-r*.7)} ${n(x-r*.9)} ${n(y-r*1.5)} ${x} ${n(y-r*2.35)}C${n(x+r*.9)} ${n(y-r*1.5)} ${n(x+r*1.45)} ${n(y-r*.7)} ${n(x+r*.62)} ${y}Z`,i='o'+uid++;return`<clipPath id="${i}"><path d="${d}"/></clipPath>`+K.D(d,f)+`<g clip-path="url(#${i})">${stripes||''}${K.D(`M${x} ${n(y-r*2.35)}C${n(x+r*.9)} ${n(y-r*1.5)} ${n(x+r*1.45)} ${n(y-r*.7)} ${n(x+r*.62)} ${y}H${n(x+r*.2)}C${n(x+r*.7)} ${n(y-r)} ${n(x+r*.3)} ${n(y-r*1.6)} ${x} ${n(y-r*2.35)}Z`,'#1b1030',{opacity:.16})}</g>`},
cols:(x,y,w,h,k,gap,f,s='#00000022')=>K.rep(k,i=>K.R(x+i*(w+gap),y,w,h,f)+K.R(x+i*(w+gap)+w*.62,y,w*.38,h,s)),
steps(cx,y,w,h,k,f1,f2,shrink){const hh=h/k;return K.rep(k,i=>{const ww=w-(w-shrink)*i/(k-1||1),yy=y-hh*(i+1);return K.R(cx-ww/2,yy,ww,hh+1,f1)+K.R(cx+ww*.12,yy,ww*.38,hh+1,f2)+K.R(cx-ww/2,yy,ww,3,'#ffffff40')})},
clip(d,s){const i='c'+uid++;return`<clipPath id="${i}"><path d="${d}"/></clipPath><g clip-path="url(#${i})">${s}</g>`},
boat:(x,y,s,f='#7a4a2c',sail)=>K.D(`M${x-34*s} ${y-8*s}Q${x} ${y+6*s} ${x+34*s} ${y-8*s}L${x+24*s} ${y+8*s}H${x-24*s}Z`,f)+(sail?K.R(x-1.5*s,y-60*s,3*s,56*s,'#5b4030')+K.P(`${x+3*s},${y-58*s} ${x+30*s},${y-14*s} ${x+3*s},${y-14*s}`,sail):''),
bird:(x,y,s,c='#33485a')=>K.L(`M${x-10*s} ${y-4*s}Q${x-4*s} ${y-8*s} ${x} ${y}Q${x+4*s} ${y-8*s} ${x+10*s} ${y-4*s}`,c,2.4*s),
flip:(s,y,o=.35)=>K.G(s,`translate(0 ${2*y}) scale(1 -1)`,{opacity:o}),
};
module.exports=K;
