/* Flag Conquest: the world map, who borders whom, and hand-drawn flags. */
const FW=180, FH=120;
function hs(c,w,h,cols,rat){rat=rat||cols.map(()=>1);const t=rat.reduce((a,b)=>a+b,0);let y=0;cols.forEach((col,i)=>{const hh=h*rat[i]/t;c.fillStyle=col;c.fillRect(0,Math.floor(y),w,Math.ceil(hh)+1);y+=hh;});}
function vs(c,w,h,cols,rat){rat=rat||cols.map(()=>1);const t=rat.reduce((a,b)=>a+b,0);let x=0;cols.forEach((col,i)=>{const ww=w*rat[i]/t;c.fillStyle=col;c.fillRect(Math.floor(x),0,Math.ceil(ww)+1,h);x+=ww;});}
function star(c,cx,cy,r,col,pts=5,inner=0.382,rot=-Math.PI/2){c.beginPath();for(let i=0;i<pts*2;i++){const rr=i%2?r*inner:r;const a=rot+i*Math.PI/pts;c.lineTo(cx+Math.cos(a)*rr,cy+Math.sin(a)*rr);}c.closePath();c.fillStyle=col;c.fill();}
function circ(c,x,y,r,col){c.beginPath();c.arc(x,y,r,0,Math.PI*2);c.fillStyle=col;c.fill();}
function line(c,x1,y1,x2,y2){c.beginPath();c.moveTo(x1,y1);c.lineTo(x2,y2);c.stroke();}
function poly(c,pts,col){c.beginPath();pts.forEach((p,i)=>i?c.lineTo(p[0],p[1]):c.moveTo(p[0],p[1]));c.closePath();c.fillStyle=col;c.fill();}
function pentagram(c,cx,cy,r,col,lw){const v=[];for(let k=0;k<5;k++){const a=-Math.PI/2+k*2*Math.PI/5;v.push([cx+Math.cos(a)*r,cy+Math.sin(a)*r]);}c.beginPath();[0,2,4,1,3].forEach((i,j)=>j?c.lineTo(v[i][0],v[i][1]):c.moveTo(v[i][0],v[i][1]));c.closePath();c.strokeStyle=col;c.lineWidth=lw;c.lineJoin='miter';c.stroke();}
function uj(c,w,h){
  c.save();c.beginPath();c.rect(0,0,w,h);c.clip();
  c.fillStyle='#012169';c.fillRect(0,0,w,h);c.lineCap='butt';
  c.strokeStyle='#fff';c.lineWidth=h*0.2;line(c,0,0,w,h);line(c,w,0,0,h);
  c.strokeStyle='#c8102e';c.lineWidth=h*0.067;line(c,0,0,w,h);line(c,w,0,0,h);
  c.fillStyle='#fff';c.fillRect(w/2-h/6,0,h/3,h);c.fillRect(0,h/2-h/6,w,h/3);
  c.fillStyle='#c8102e';c.fillRect(w/2-h/10,0,h/5,h);c.fillRect(0,h/2-h/10,w,h/5);
  c.restore();
}
const MAPLE=[[0,-1],[.12,-.78],[.28,-.84],[.22,-.4],[.44,-.62],[.5,-.5],[.72,-.56],[.64,-.3],[.86,-.22],[.5,.12],[.58,.3],[.08,.24],[.06,.7],[-.06,.7],[-.08,.24],[-.58,.3],[-.5,.12],[-.86,-.22],[-.64,-.3],[-.72,-.56],[-.5,-.5],[-.44,-.62],[-.22,-.4],[-.28,-.84],[-.12,-.78]];
const FLAGS={
  ca:(c,w,h)=>{vs(c,w,h,['#d80621','#fff','#d80621'],[1,2,1]);poly(c,MAPLE.map(p=>[w/2+p[0]*h*.36,h*.5+p[1]*h*.36]),'#d80621');},
  us:(c,w,h)=>{for(let i=0;i<13;i++){c.fillStyle=i%2?'#fff':'#b22234';c.fillRect(0,Math.floor(i*h/13),w,Math.ceil(h/13)+1);}
    const cw=w*.4,ch=h*7/13;c.fillStyle='#3c3b6e';c.fillRect(0,0,cw,ch);
    for(let r=0;r<9;r++){const n=r%2?5:6;for(let k=0;k<n;k++){const x=cw*((r%2?k+1:k+.5)/6);const y=ch*(r+1)/10;star(c,x,y,2.6,'#fff');}}},
  mx:(c,w,h)=>{vs(c,w,h,['#006847','#fff','#ce1126']);c.fillStyle='#8c5a2b';c.beginPath();c.ellipse(w/2,h*.47,h*.09,h*.11,0,0,Math.PI*2);c.fill();
    c.strokeStyle='#2e7d32';c.lineWidth=4;c.beginPath();c.arc(w/2,h*.48,h*.16,.15*Math.PI,.85*Math.PI);c.stroke();},
  cu:(c,w,h)=>{for(let i=0;i<5;i++){c.fillStyle=i%2?'#fff':'#002a8f';c.fillRect(0,Math.floor(i*h/5),w,Math.ceil(h/5)+1);}
    poly(c,[[0,0],[h*.866,h/2],[0,h]],'#cf142b');star(c,h*.29,h/2,h*.13,'#fff');},
  co:(c,w,h)=>hs(c,w,h,['#fcd116','#003893','#ce1126'],[2,1,1]),
  pe:(c,w,h)=>vs(c,w,h,['#d91023','#fff','#d91023']),
  br:(c,w,h)=>{c.fillStyle='#009c3b';c.fillRect(0,0,w,h);poly(c,[[w*.085,h/2],[w/2,h*.1],[w*.915,h/2],[w/2,h*.9]],'#ffdf00');
    circ(c,w/2,h/2,h*.25,'#002776');c.save();c.beginPath();c.arc(w/2,h/2,h*.25,0,Math.PI*2);c.clip();
    c.strokeStyle='#fff';c.lineWidth=h*.045;c.beginPath();c.arc(w/2-h*.08,h,h*.58,0,Math.PI*2);c.stroke();
    [[.45,.62],[.52,.7],[.58,.6],[.48,.75],[.55,.8]].forEach(p=>circ(c,w*p[0],h*p[1],1.6,'#fff'));c.restore();},
  ar:(c,w,h)=>{hs(c,w,h,['#74acdf','#fff','#74acdf']);c.strokeStyle='#f6b40e';c.lineWidth=2;
    for(let k=0;k<16;k++){const a=k*Math.PI/8;line(c,w/2+Math.cos(a)*h*.07,h/2+Math.sin(a)*h*.07,w/2+Math.cos(a)*h*.13,h/2+Math.sin(a)*h*.13);}
    circ(c,w/2,h/2,h*.075,'#f6b40e');},
  gb:(c,w,h)=>uj(c,w,h),
  se:(c,w,h)=>{c.fillStyle='#006aa7';c.fillRect(0,0,w,h);c.fillStyle='#fecc00';c.fillRect(w*5/16,0,w*2/16,h);c.fillRect(0,h*.4,w,h*.2);},
  fr:(c,w,h)=>vs(c,w,h,['#0055a4','#fff','#ef4135']),
  de:(c,w,h)=>hs(c,w,h,['#000','#dd0000','#ffce00']),
  pl:(c,w,h)=>hs(c,w,h,['#fff','#dc143c']),
  es:(c,w,h)=>{hs(c,w,h,['#aa151b','#f1bf00','#aa151b'],[1,2,1]);
    c.fillStyle='#ad1519';c.strokeStyle='#c8a02a';c.lineWidth=2;c.beginPath();c.roundRect?c.roundRect(w*.25,h*.38,h*.16,h*.24,5):c.rect(w*.25,h*.38,h*.16,h*.24);c.fill();c.stroke();
    c.fillStyle='#c8a02a';c.fillRect(w*.25+2,h*.31,h*.16-4,h*.06);},
  it:(c,w,h)=>vs(c,w,h,['#009246','#fff','#ce2b37']),
  gr:(c,w,h)=>{for(let i=0;i<9;i++){c.fillStyle=i%2?'#fff':'#0d5eaf';c.fillRect(0,Math.floor(i*h/9),w,Math.ceil(h/9)+1);}
    const s=h*5/9;c.fillStyle='#0d5eaf';c.fillRect(0,0,s,s);c.fillStyle='#fff';c.fillRect(s*.4,0,s*.2,s);c.fillRect(0,s*.4,s,s*.2);},
  ua:(c,w,h)=>hs(c,w,h,['#0057b7','#ffd700']),
  ma:(c,w,h)=>{c.fillStyle='#c1272d';c.fillRect(0,0,w,h);pentagram(c,w/2,h*.52,h*.26,'#006233',h*.045);},
  eg:(c,w,h)=>{hs(c,w,h,['#ce1126','#fff','#000']);const cx=w/2,cy=h/2;poly(c,[[cx,cy-h*.11],[cx+h*.1,cy+h*.1],[cx,cy+h*.05],[cx-h*.1,cy+h*.1]],'#c09300');},
  ng:(c,w,h)=>vs(c,w,h,['#008751','#fff','#008751']),
  et:(c,w,h)=>{hs(c,w,h,['#078930','#fcdd09','#da121a']);circ(c,w/2,h/2,h*.22,'#0f47af');pentagram(c,w/2,h*.52,h*.15,'#fcdd09',h*.03);},
  cd:(c,w,h)=>{c.fillStyle='#007fff';c.fillRect(0,0,w,h);const d=Math.hypot(w,h);c.save();c.translate(0,h);c.rotate(-Math.atan2(h,w));
    c.fillStyle='#f7d618';c.fillRect(-10,-h*.17,d+20,h*.34);c.fillStyle='#ce1021';c.fillRect(-10,-h*.12,d+20,h*.24);c.restore();star(c,w*.17,h*.24,h*.14,'#f7d618');},
  za:(c,w,h)=>{c.fillStyle='#e03c31';c.fillRect(0,0,w,h/2);c.fillStyle='#001489';c.fillRect(0,h/2,w,h/2);
    const jx=w*.42;c.lineJoin='round';c.lineCap='round';
    const yp=()=>{c.beginPath();c.moveTo(-6,-4);c.lineTo(jx,h/2);c.lineTo(w+20,h/2);c.moveTo(-6,h+4);c.lineTo(jx,h/2);};
    c.strokeStyle='#fff';c.lineWidth=h/3;yp();c.stroke();c.strokeStyle='#007749';c.lineWidth=h/5;yp();c.stroke();
    poly(c,[[0,h*.14],[w*.3,h/2],[0,h*.86]],'#ffb612');poly(c,[[0,h*.23],[w*.24,h/2],[0,h*.77]],'#000');},
  tr:(c,w,h)=>{c.fillStyle='#e30a17';c.fillRect(0,0,w,h);circ(c,w*.36,h/2,h*.25,'#fff');circ(c,w*.4,h/2,h*.2,'#e30a17');star(c,w*.53,h/2,h*.11,'#fff',5,.382,Math.PI);},
  ru:(c,w,h)=>hs(c,w,h,['#fff','#0039a6','#d52b1e']),
  kz:(c,w,h)=>{c.fillStyle='#00afca';c.fillRect(0,0,w,h);c.strokeStyle='#fec50c';c.lineWidth=2;
    for(let k=0;k<24;k++){const a=k*Math.PI/12;line(c,w/2+Math.cos(a)*h*.15,h*.42+Math.sin(a)*h*.15,w/2+Math.cos(a)*h*.21,h*.42+Math.sin(a)*h*.21);}
    circ(c,w/2,h*.42,h*.13,'#fec50c');c.fillStyle='#fec50c';c.beginPath();c.ellipse(w/2,h*.7,h*.24,h*.05,0,0,Math.PI*2);c.fill();
    for(let y=6;y<h;y+=14){poly(c,[[w*.07,y],[w*.1,y+6],[w*.07,y+12],[w*.04,y+6]],'#fec50c');}},
  pk:(c,w,h)=>{c.fillStyle='#fff';c.fillRect(0,0,w/4,h);c.fillStyle='#01411c';c.fillRect(w/4,0,w*.75,h);
    circ(c,w*.625,h/2,h*.3,'#fff');circ(c,w*.66,h*.44,h*.265,'#01411c');star(c,w*.71,h*.35,h*.09,'#fff',5,.382,-Math.PI/2-.6);},
  in:(c,w,h)=>{hs(c,w,h,['#ff9933','#fff','#138808']);c.strokeStyle='#000080';c.lineWidth=2.4;c.beginPath();c.arc(w/2,h/2,h*.13,0,Math.PI*2);c.stroke();
    c.lineWidth=1;for(let k=0;k<24;k++){const a=k*Math.PI/12;line(c,w/2,h/2,w/2+Math.cos(a)*h*.13,h/2+Math.sin(a)*h*.13);}},
  cn:(c,w,h)=>{c.fillStyle='#ee1c25';c.fillRect(0,0,w,h);star(c,w*.167,h*.25,h*.15,'#ffde00');
    [[.333,.1],[.4,.2],[.4,.35],[.333,.45]].forEach(p=>star(c,w*p[0],h*p[1],h*.05,'#ffde00',5,.382,Math.atan2(h*.25-h*p[1],w*.167-w*p[0])));},
  kr:(c,w,h)=>{c.fillStyle='#fff';c.fillRect(0,0,w,h);const cx=w/2,cy=h/2,r=h*.25;
    c.save();c.translate(cx,cy);c.rotate(Math.atan2(2,3));
    circ(c,0,0,r,'#003478');c.fillStyle='#c60c30';c.beginPath();c.arc(0,0,r,Math.PI,0);c.fill();
    circ(c,-r/2,0,r/2,'#c60c30');circ(c,r/2,0,r/2,'#003478');c.restore();
    const pats=[[[-1,-1],[1,1,1]],[[1,-1],[0,1,0]],[[-1,1],[1,0,1]],[[1,1],[0,0,0]]];
    const L=h*.2,t=h*.035,gap=t*.65,dl=Math.hypot(w,h);
    pats.forEach(([d,p])=>{const dx=d[0]*w/dl,dy=d[1]*h/dl;c.save();c.translate(cx+dx*h*.43,cy+dy*h*.43);c.rotate(Math.atan2(dy,dx)+Math.PI/2);c.fillStyle='#000';
      p.forEach((solid,i)=>{const y=(i-1)*(t+gap)-t/2;if(solid)c.fillRect(-L/2,y,L,t);else{c.fillRect(-L/2,y,L/2-t*.4,t);c.fillRect(t*.4,y,L/2-t*.4,t);}});c.restore();});},
  jp:(c,w,h)=>{c.fillStyle='#fff';c.fillRect(0,0,w,h);circ(c,w/2,h/2,h*.3,'#bc002d');},
  th:(c,w,h)=>hs(c,w,h,['#a51931','#f4f5f8','#2d2a4a','#f4f5f8','#a51931'],[1,1,2,1,1]),
  vn:(c,w,h)=>{c.fillStyle='#da251d';c.fillRect(0,0,w,h);star(c,w/2,h/2,h*.3,'#ffff00');},
  id:(c,w,h)=>hs(c,w,h,['#ff0000','#fff']),
  au:(c,w,h)=>{c.fillStyle='#012169';c.fillRect(0,0,w,h);uj(c,w/2,h/2);star(c,w/4,h*.75,h*.15,'#fff',7,.44);
    [[.75,.84],[.62,.42],[.75,.17],[.88,.37]].forEach(p=>star(c,w*p[0],h*p[1],h*.07,'#fff',7,.44));star(c,w*.81,h*.53,h*.037,'#fff');},
  nz:(c,w,h)=>{c.fillStyle='#012169';c.fillRect(0,0,w,h);uj(c,w/2,h/2);
    [[.75,.8,.075],[.64,.42,.065],[.75,.2,.06],[.86,.37,.065]].forEach(p=>{star(c,w*p[0],h*p[1],h*p[2]+2.2,'#fff');star(c,w*p[0],h*p[1],h*p[2],'#c8102e');});},
};
const cache={};export function flagCanvas(id){if(cache[id])return cache[id];const cv=document.createElement("canvas");cv.width=FW;cv.height=FH;FLAGS[id](cv.getContext("2d"),FW,FH);return cache[id]=cv;}
const urls={};export const flagURL=id=>urls[id]||(urls[id]=flagCanvas(id).toDataURL());
const CONT={NA:{name:'North America',bonus:2},SA:{name:'South America',bonus:2},EU:{name:'Europe',bonus:5},AF:{name:'Africa',bonus:3},AS:{name:'Asia',bonus:6},OC:{name:'Oceania',bonus:1}};
const RAW=[
 ['ca','Canada',-15,-6,1.2,'NA','snow'],['us','United States',-14.5,-3.6,1.1,'NA','temperate'],['mx','Mexico',-14,-1.2,1,'NA','desert'],['cu','Cuba',-11.6,-1.6,.85,'NA','tropical'],
 ['co','Colombia',-11.5,1.2,1,'SA','tropical'],['pe','Peru',-12,3.6,1,'SA','temperate'],['br','Brazil',-9.6,3.2,1.15,'SA','tropical'],['ar','Argentina',-10.8,6,1,'SA','temperate'],
 ['gb','United Kingdom',-5.2,-6.2,.95,'EU','temperate'],['se','Sweden',-1.5,-7.6,.95,'EU','snow'],['fr','France',-4.4,-3.9,1,'EU','temperate'],['de','Germany',-2.4,-5.2,.95,'EU','temperate'],
 ['pl','Poland',-.2,-5.6,.95,'EU','temperate'],['es','Spain',-5.8,-1.9,1,'EU','desert'],['it','Italy',-2,-2.9,.95,'EU','temperate'],['gr','Greece',.2,-2.4,.9,'EU','temperate'],['ua','Ukraine',2,-4.6,1,'EU','temperate'],
 ['ma','Morocco',-5,.4,1,'AF','desert'],['eg','Egypt',-.8,-.2,1,'AF','desert'],['ng','Nigeria',-3.6,2.6,1,'AF','tropical'],['et','Ethiopia',.8,2.2,1,'AF','tropical'],['cd','DR Congo',-1.4,4.4,1,'AF','tropical'],['za','South Africa',-.8,6.8,1,'AF','temperate'],
 ['tr','Turkey',2.6,-2.3,.95,'AS','temperate'],['ru','Russia',6.5,-7.2,1.4,'AS','snow'],['kz','Kazakhstan',5.4,-4.6,1,'AS','desert'],['pk','Pakistan',4.6,-1.8,.95,'AS','desert'],
 ['in','India',6.4,.2,1.1,'AS','tropical'],['cn','China',8.4,-2.6,1.15,'AS','temperate'],['kr','South Korea',11.2,-3.4,.85,'AS','temperate'],['jp','Japan',13.2,-3.8,.9,'AS','temperate'],
 ['th','Thailand',8.8,1.2,.9,'AS','tropical'],['vn','Vietnam',10.8,0,.85,'AS','tropical'],['id','Indonesia',11,3.4,1,'AS','tropical'],
 ['au','Australia',12.6,6.2,1.25,'OC','desert'],['nz','New Zealand',15.4,8,.9,'OC','temperate'],
];
const C={}; const IDS=[];
RAW.forEach(r=>{C[r[0]]={id:r[0],name:r[1],x:r[2],z:r[3],s:r[4],cont:r[5],biome:r[6]};IDS.push(r[0]);});
const ADJ_RAW={ca:['us','gb'],us:['mx','cu'],mx:['cu','co'],cu:['co'],co:['pe','br'],pe:['br','ar'],br:['ar','ng'],
 gb:['fr','de','se'],se:['pl','ru'],fr:['de','es','it'],de:['pl','it'],pl:['ua'],es:['ma'],it:['gr'],gr:['tr','eg'],ua:['tr','kz','ru'],
 ma:['ng','eg'],eg:['et','tr','ng'],ng:['cd'],et:['cd','in'],cd:['za'],
 tr:['pk','kz'],ru:['kz','cn'],kz:['pk','cn'],pk:['in','cn'],in:['cn','th'],cn:['vn','kr','th'],kr:['jp'],th:['vn','id'],vn:['id'],id:['au'],au:['nz']};
const ADJ={}; IDS.forEach(id=>ADJ[id]=[]);
for(const a in ADJ_RAW) for(const b of ADJ_RAW[a]){ if(!ADJ[a].includes(b)) ADJ[a].push(b); if(!ADJ[b].includes(a)) ADJ[b].push(a); }

export {CONT,C,IDS,ADJ};
