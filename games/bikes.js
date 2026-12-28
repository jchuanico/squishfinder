/* Country Bikes: tracks, physics, rivals, sound and menus. The 3D stadium is drawn by bikes-view.js.
   Test switches: ?race=1 starts at once, ?bot=1 lets the computer ride for you. */
import { View } from "./bikes-view.js";
import { LITE, setLite } from "studio";

(function(){
'use strict';
const $=s=>document.querySelector(s);
const clamp=(v,a,b)=>v<a?a:v>b?b:v;
const lerp=(a,b,t)=>a+(b-a)*t;
const TAU=Math.PI*2;
const wrapA=a=>{a=(a+Math.PI)%TAU;if(a<0)a+=TAU;return a-Math.PI;};
const smooth=t=>t<=0?0:t>=1?1:t*t*(3-2*t);
function mulberry(a){return function(){a|=0;a=a+0x6D2B79F5|0;let t=Math.imul(a^a>>>15,1|a);t=t+Math.imul(t^t>>>7,61|t)^t;return((t^t>>>14)>>>0)/4294967296;};}
const store={get(k,d){try{const v=localStorage.getItem(k);return v==null?d:JSON.parse(v);}catch(e){return d;}},set(k,v){try{localStorage.setItem(k,JSON.stringify(v));}catch(e){}}};

/* =====================================================================
   FLAGS
   ===================================================================== */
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
Object.assign(FLAGS,{
 ie:(c,w,h)=>vs(c,w,h,['#169b62','#fff','#ff883e']),
 nl:(c,w,h)=>hs(c,w,h,['#ae1c28','#fff','#21468b']),
 be:(c,w,h)=>vs(c,w,h,['#000','#fdda24','#ef3340']),
 at:(c,w,h)=>hs(c,w,h,['#ed2939','#fff','#ed2939']),
 ch:(c,w,h)=>{c.fillStyle='#da291c';c.fillRect(0,0,w,h);c.fillStyle='#fff';const a=h*.2,l=h*.62;c.fillRect(w/2-a/2,h/2-l/2,a,l);c.fillRect(w/2-l/2,h/2-a/2,l,a);},
 no:(c,w,h)=>nordic(c,w,h,'#ba0c2f','#fff','#00205b'),
 fi:(c,w,h)=>nordic(c,w,h,'#fff','#002f6c',null),
 dk:(c,w,h)=>nordic(c,w,h,'#c8102e','#fff',null,.14),
 cl:(c,w,h)=>{c.fillStyle='#fff';c.fillRect(0,0,w,h/2);c.fillStyle='#d52b1e';c.fillRect(0,h/2,w,h/2);c.fillStyle='#0039a6';c.fillRect(0,0,h/2,h/2);star(c,h/4,h/4,h*.12,'#fff');},
 ph:(c,w,h)=>{c.fillStyle='#0038a8';c.fillRect(0,0,w,h/2);c.fillStyle='#ce1126';c.fillRect(0,h/2,w,h/2);poly(c,[[0,0],[h*.866,h/2],[0,h]],'#fff');circ(c,h*.29,h/2,h*.1,'#fcd116');
   [[.09,.12],[.09,.88],[.72,.5]].forEach(q=>star(c,h*q[0],h*q[1],h*.045,'#fcd116'));},
 gh:(c,w,h)=>{hs(c,w,h,['#ce1126','#fcd116','#006b3f']);star(c,w/2,h/2,h*.17,'#000');},
 ci:(c,w,h)=>vs(c,w,h,['#f77f00','#fff','#009e60']),
 ro:(c,w,h)=>vs(c,w,h,['#002b7f','#fcd116','#ce1126']),
 hu:(c,w,h)=>hs(c,w,h,['#cd2a3e','#fff','#436f4d']),
 ee:(c,w,h)=>hs(c,w,h,['#0072ce','#000','#fff']),
 lt:(c,w,h)=>hs(c,w,h,['#fdb913','#006a44','#c1272d']),
});
function nordic(c,w,h,bg,cr,inner,th){c.fillStyle=bg;c.fillRect(0,0,w,h);const x=w*.36,a=h*(th||.26);c.fillStyle=cr;c.fillRect(x-a/2,0,a,h);c.fillRect(0,h/2-a/2,w,a);
  if(inner){const b=a*.5;c.fillStyle=inner;c.fillRect(x-b/2,0,b,h);c.fillRect(0,h/2-b/2,w,b);}}
const NATIONS=[['at','Austria'],['be','Belgium'],['cl','Chile'],['dk','Denmark'],['ee','Estonia'],['fi','Finland'],['gh','Ghana'],['hu','Hungary'],['ie','Ireland'],
 ['ci','Ivory Coast'],['lt','Lithuania'],['nl','Netherlands'],['no','Norway'],['ph','Philippines'],['ro','Romania'],['ch','Switzerland'],['ar','Argentina'],['au','Australia'],['br','Brazil'],['ca','Canada'],['cn','China'],['co','Colombia'],['cu','Cuba'],['cd','DR Congo'],
 ['eg','Egypt'],['et','Ethiopia'],['fr','France'],['de','Germany'],['gr','Greece'],['in','India'],['id','Indonesia'],['it','Italy'],['jp','Japan'],
 ['kz','Kazakhstan'],['mx','Mexico'],['ma','Morocco'],['nz','New Zealand'],['ng','Nigeria'],['pk','Pakistan'],['pe','Peru'],['pl','Poland'],['ru','Russia'],
 ['za','South Africa'],['kr','South Korea'],['es','Spain'],['se','Sweden'],['th','Thailand'],['tr','Turkey'],['ua','Ukraine'],['gb','United Kingdom'],
 ['us','United States'],['vn','Vietnam']];
NATIONS.sort((a,b)=>a[1].localeCompare(b[1]));const NAT_NAME=Object.fromEntries(NATIONS);const MAX_RIDERS=50;
const flagCache={}, flagURLs={};
function flagImg(id){if(flagCache[id])return flagCache[id];const cv=document.createElement('canvas');cv.width=FW;cv.height=FH;FLAGS[id](cv.getContext('2d'),FW,FH);return flagCache[id]=cv;}
function flagURL(id){return flagURLs[id]||(flagURLs[id]=flagImg(id).toDataURL());}

/* =====================================================================
   TRACK PIECES & BUILDER  (units: metres, y up)
   ===================================================================== */
const LANE_W=3.6, LANE_Y=[0.35,1.25,2.15,3.05], LOOP_K=0.34, HMIN=-4, HMAX=8, MAX_PIECES=80;
function rampUp(H,deg){const L=2*H/Math.tan(deg*Math.PI/180);return [L,u=>H*(u/L)*(u/L)];}
class Builder{
  constructor(){this.pts=[{x:0,y:0}];this.attr=[];this.base=[{x:0,y:0}];this.x=0;this.h=0;this.hz=[];this.loops=[];this.piece=-1;this.post=null;this.loopN=0;}
  pt(x,y,surf,gate,phase,isLoop){this.pts.push({x,y});this.attr.push({surf:surf||'dirt',gate:gate||null,phase:phase||0,piece:this.piece,loop:!!isLoop});if(!isLoop)this.base.push({x,y});}
  run(len,f,surf,step){
    step=step||0.5;const n=Math.max(1,Math.ceil(len/step)),x0=this.x,h=this.h;const fn=typeof f==='function'?f:()=>(f||0);
    for(let k=1;k<=n;k++){const u=len*k/n,x=x0+u;const gate=this.post&&x<=this.post.end?{id:this.post.id,k:'P'}:null;this.pt(x,h+fn(u),surf,gate);}
    this.x=x0+len;
  }
}
function loopPiece(B,R,sh,runIn,runOut){
  B.run(runIn,0);const id=B.loopN++,x0=B.x,h=B.h,n=Math.round(20*R);
  for(let k=1;k<=n;k++){const ph=k/n,phi=TAU*ph,cx=x0+sh*ph,mid=(k-.5)/n;B.pt(cx+R*Math.sin(phi),h+R-R*Math.cos(phi),'loop',{id,k:mid<0.5?'A':'B'},mid,true);}
  B.x=x0+sh;const end=x0+sh+R+1.4;B.loops.push({id,x0,x1:x0+sh,R,h,end});B.post={id,end};B.run(runOut,0);B.post=null;}
function tableFn(H,up,top,down){return u=>u<up?H*smooth(u/up):u<up+top?H:u<up+top+down?H*(1-smooth((u-up-top)/down)):0;}
const PIECES=[
 {c:'F',name:'Flat',tag:'Breather',b:B=>B.run(12,0)},
 {c:'K',name:'Kicker',tag:'Small air',b:B=>{const[L,f]=rampUp(1.2,20);B.run(L,f,'kick');B.run(3,u=>1.2*(1-smooth(u/3)));B.run(4,0);}},
 {c:'B',name:'Big Ramp',tag:'Big air',b:B=>{const[L,f]=rampUp(2.6,27);B.run(L,f,'kick');B.run(4.5,u=>2.6*(1-smooth(u/4.5)));B.run(18,0);}},
 {c:'T',name:'Tabletop',tag:'Clear the top',b:B=>{const[L,f]=rampUp(2,22);B.run(L,f,'kick');B.run(9,2);B.run(8,u=>2*(1-smooth(u/8)));B.run(3,0);}},
 {c:'D',name:'Double',tag:'Needs speed',warn:1,b:B=>{const[L,f]=rampUp(2,24);B.run(L,f,'kick');B.run(1.2,u=>2*(1-u/1.2),0,0.2);B.run(7,0);B.run(1.2,u=>2*u/1.2,0,0.2);B.run(10,u=>2*(1-smooth(u/10)));B.run(4,0);}},
 {c:'G',name:'Gap Jump',tag:'Needs speed',warn:1,b:B=>{const[L,f]=rampUp(2.2,25);B.run(L,f,'kick');const xa=B.x,h=B.h;B.run(0.4,u=>2.2-7.2*u/0.4,'pit',0.1);B.run(11,-5,'pit');B.run(0.4,u=>-5+5*u/0.4,'pit',0.1);B.hz.push({x0:xa,x1:B.x,water:h-3.9,floor:h-5});B.run(12,0);}},
 {c:'W',name:'Whoops',tag:'Bumpy',b:B=>B.run(19.2,u=>0.42*(1-Math.cos(TAU*u/3.2))/2,0,0.25)},
 {c:'R',name:'Rhythm',tag:'3 small tables',b:B=>{const f=tableFn(1,3,2,3);for(let i=0;i<3;i++){B.run(8,f,'kick');B.run(1.5,0);}}},
 {c:'X',name:'Rocks',tag:'Rough',b:B=>{const r=mulberry(99),p=[r()*6,r()*6,r()*6];B.run(14,u=>{const e=Math.min(1,u,14-u);return e*(0.13*Math.sin(u*2.1+p[0])+0.1*Math.sin(u*4.3+p[1])+0.07*Math.sin(u*7.7+p[2])+0.18);},0,0.25);}},
 {c:'H',name:'Hill',tag:'Crest',b:B=>B.run(20,u=>1.6*(1-Math.cos(TAU*u/20)))},
 {c:'V',name:'Valley',tag:'Dip & launch',b:B=>B.run(20,u=>-1.5*(1-Math.cos(TAU*u/20)))},
 {c:'U',name:'Step Up',tag:'+2 m',dh:2,b:B=>{B.run(3.2,u=>2*smooth(u/3.2));B.run(7,2);}},
 {c:'N',name:'Step Down',tag:'−2 m',dh:-2,b:B=>{B.run(3,0);B.run(1.6,u=>-2*smooth(u/1.6),0,0.2);B.run(6,-2);}},
 {c:'C',name:'Climb',tag:'+3 m',dh:3,b:B=>{B.run(16,u=>3*smooth(u/16));B.run(3,3);}},
 {c:'E',name:'Descent',tag:'−3 m',dh:-3,b:B=>{B.run(16,u=>-3*smooth(u/16));B.run(3,-3);}},
 {c:'O',name:'Loop',tag:'Needs speed',warn:1,b:B=>loopPiece(B,4.2,2.6,4,12)},
 {c:'Z',name:'Giant Loop',tag:'Full speed or fall',warn:1,b:B=>loopPiece(B,8.5,4.6,10,18)},
 {c:'J',name:'Step-Up Jump',tag:'+2 m · needs speed',warn:1,dh:2,b:B=>{const[L,f]=rampUp(1.5,24);B.run(L,f,'kick');B.run(1,u=>1.5*(1-u),0,0.2);B.run(3.5,0);B.run(0.5,u=>2*u/0.5,0,0.1);B.run(8,2);}},
 {c:'Q',name:'Drop-Off',tag:'−3 m cliff',dh:-3,b:B=>{B.run(4,0);B.run(0.3,u=>-1.2*u/0.3,0,0.1);B.run(9,u=>-1.2-1.8*smooth(u/9));B.run(4,-3);}},
 {c:'S',name:'Spine',tag:'Sharp launch',b:B=>{B.run(5,u=>2*Math.pow(u/5,1.6),'kick');B.run(5,u=>2*Math.pow(1-u/5,1.6));B.run(6,0);}},
 {c:'Y',name:'Bowl',tag:'Deep dip + lip',b:B=>{B.run(20,u=>{const x=u/10-1;return -3*(1-x*x*x*x)+(x>0.6?0.9*smooth((x-0.6)/0.4):0);},0,0.3);B.run(4,u=>0.9*(1-smooth(u/4)));B.run(4,0);}},
 {c:'I',name:'Ice Patch',tag:'No grip',b:B=>{B.run(1,0);B.run(14,0,'ice');B.run(1,0);}},
 {c:'A',name:'Camel Humps',tag:'3 big humps',b:B=>B.run(27,u=>1.3*(1-Math.cos(TAU*u/9)),0,0.3)},
 {c:'M',name:'Mud Pit',tag:'Slow going',b:B=>{B.run(1,0);B.run(12,0,'mud');B.run(1,0);}},
 {c:'P',name:'Boost Pad',tag:'Speed up',b:B=>{B.run(2,0);B.run(8,0,'boost');B.run(2,0);}},
 {c:'L',name:'Launcher',tag:'Huge air',b:B=>{B.run(2,0);B.run(6,0,'boost');const[L,f]=rampUp(1.6,32);B.run(L,f,'kick');B.run(3,u=>1.6*(1-smooth(u/3)));B.run(24,0);}},
];
const PIECE=Object.fromEntries(PIECES.map(p=>[p.c,p]));
const PRESETS=[
 {name:'Classic',codes:'FKFTWHDFKRF'},
 {name:'Big Air',codes:'FPBFGFLTHF'},
 {name:'Loop Mania',codes:'FPOKFWPOFDF'},
 {name:'Mud & Guts',codes:'WMKXRFMDUFNF'},
 {name:'Mountain',codes:'FKCTFBNEPOF'},
 {name:'Giant Loop',codes:'FPZKFSIFJQPZF'},
 {name:'Ice & Bowls',codes:'FKIYFAMSFYIPOF'},
 {name:'Marathon',codes:'FKTWPOFDGFASJQHRXFPZKIYFBNECLTFMWDFPOSKF'},
];
function heightsOK(codes){let h=0;for(const c of codes){h+=PIECE[c].dh||0;if(h>HMAX||h<HMIN)return false;}return true;}
function randomTrack(rng,n){
  rng=rng||Math.random;n=n||(10+Math.floor(rng()*3));
  if(n>MAX_PIECES)n=MAX_PIECES;
  const pool='KKKBTTDDGWWRXHHVUNCEOMPPLFZJQSSYIAA';const out=[];let tries=0;
  while(out.length<n&&tries<3000){tries++;
    const c=pool[Math.floor(rng()*pool.length)],prev=out[out.length-1];
    if(c===prev)continue;
    if((c==='O'||c==='Z')&&!(prev==='F'||prev==='P'))continue;
    if((c==='G'||c==='D'||c==='L')&&(prev==='M'||prev==='W'||prev==='X'))continue;
    if(!heightsOK([...out,c]))continue;
    if(out.length<1&&c!=='F'&&c!=='K'&&c!=='P')continue;
    out.push(c);
    if(c==='B'||c==='G'||c==='L'||c==='T')if(rng()<.5&&out.length<n)out.push('F');
  }
  return out;
}
function buildTrack(codes,laps,rows){
  const pre=Math.max(0,(rows||1)-1)*2.6;const B=new Builder();B.run(16+pre,0);const startX=10+pre,lapXs=[],ranges=[];
  for(let l=0;l<laps;l++){
    if(l>0){if(Math.abs(B.h)>0.01){const h0=B.h,L=Math.max(8,Math.abs(h0)*5);B.run(L,u=>-h0*smooth(u/L));B.h=0;}B.run(6,0);lapXs.push(B.x-3);}
    codes.forEach((c,i)=>{B.piece=i;const x0=B.x;PIECE[c].b(B);B.h+=PIECE[c].dh||0;ranges.push({i,c,x0,x1:B.x,lap:l});});
    B.piece=-1;
  }
  B.run(4,0);const finishX=B.x;B.run(100,0);B.run(8,u=>3.5*smooth(u/8));B.run(16,3.5);
  return finalizeTrack(B,{startX,finishX,lapXs,ranges,laps,codes:codes.join('')});
}
function finalizeTrack(B,o){
  const segs=[];const P=B.pts;
  for(let i=0;i<P.length-1;i++){const a=P[i],b=P[i+1],at=B.attr[i];const dx=b.x-a.x,dy=b.y-a.y,l2=dx*dx+dy*dy,l=Math.sqrt(l2)||1e-6;
    segs.push({ax:a.x,ay:a.y,bx:b.x,by:b.y,dx,dy,l2:l2||1e-9,nx:-dy/l,ny:dx/l,surf:at.surf,gate:at.gate,phase:at.phase,loop:at.loop,piece:at.piece});}
  const maxX=Math.ceil(B.x)+4;const bk=new Array(maxX+2);const bMin=new Int32Array(maxX+2).fill(-1),bMax=new Int32Array(maxX+2).fill(-1);
  segs.forEach((s,i)=>{const x0=Math.max(0,Math.floor(Math.min(s.ax,s.bx)-0.05)),x1=Math.min(maxX,Math.floor(Math.max(s.ax,s.bx)+0.05));
    for(let x=x0;x<=x1;x++){(bk[x]||(bk[x]=[])).push(i);if(bMin[x]<0||i<bMin[x])bMin[x]=i;if(i>bMax[x])bMax[x]=i;}});
  const bx=new Float64Array(B.base.length),by=new Float64Array(B.base.length);B.base.forEach((p,i)=>{bx[i]=p.x;by[i]=p.y;});
  let minY=0,maxY=0;for(const p of P){if(p.y<minY)minY=p.y;if(p.y>maxY)maxY=p.y;}
  return Object.assign(o,{pts:P,segs,bk,bMin,bMax,bx,by,hz:B.hz,loops:B.loops,length:B.x,maxX,minY,maxY});
}
let TR=null;
function groundAt(x,tr){tr=tr||TR;const bx=tr.bx,by=tr.by;let lo=0,hi=bx.length-1;if(x<=bx[0])return by[0];if(x>=bx[hi])return by[hi];
  while(hi-lo>1){const m=(lo+hi)>>1;if(bx[m]<=x)lo=m;else hi=m;}const t=(x-bx[lo])/((bx[hi]-bx[lo])||1e-9);return by[lo]+(by[hi]-by[lo])*t;}
function slopeAt(x){return Math.atan2(groundAt(x+0.45)-groundAt(x-0.45),0.9);}

/* =====================================================================
   PHYSICS
   ===================================================================== */
const PH={G:9.81,R:0.34,MC:140,IC:34,MW:11,IW:0.8,KS:24000,CS:1500,KU:110000,CU:2000,AX:[-0.62,0.84],AY:-0.42,
  TMAX:520,VMAX:22,VT:27.5,REACT:0.22,LEAN_G:360,LEAN_A:440,EB:70,DRAG:0.0011,E:0.04,MU:1.05,SUB:10};
const HEAD=[0.1,0.98,0.2],HIP=[-0.3,0.52,0.16];
function laneY(k,nl){return nl<=1?1.25:0.35+k*(2.7/(nl-1));}
function newBike(nation,lane,ai,skill,ly){
  const w=()=>({x:0,y:0,vx:0,vy:0,a:0,av:0,gt:0,nx:0,ny:1,surf:'dirt',comp:0});
  return {nation,lane,ai,skill,c:{x:0,y:0,vx:0,vy:0,a:0,av:0},w:[w(),w()],in:{gas:0,turbo:0,lean:0},state:'ride',heat:0,over:0,loop:{},
    air:0,airRot:0,touch:false,crashT:0,ghost:0,bestX:0,stuckT:0,fin:null,lap:0,off:{x:0,y:0},z:(1.7-ly)*2.05,slip:0,style:0,ly,deb:null,rpm:0.2,crashes:0,respawns:0,
    leanVis:0,hold:true,aiHeat:70,dustT:0,maxSp:0,flips:0,splash:false,sparkT:0};
}
function placeBike(b,x,v){
  const gy=groundAt(x),a=slopeAt(x),co=Math.cos(a),si=Math.sin(a),c=b.c,H=PH.R-PH.AY+0.03;
  c.x=x-si*H;c.y=gy+co*H;c.a=a;c.av=0;c.vx=co*v;c.vy=si*v;
  for(let i=0;i<2;i++){const w=b.w[i],ax=PH.AX[i];w.x=c.x+ax*co-PH.AY*si;w.y=c.y+ax*si+PH.AY*co;w.vx=c.vx;w.vy=c.vy;w.av=-v/PH.R;w.gt=0;}
  b.loop={};for(const L of TR.loops)b.loop[L.id]=x>L.x0?2:0;
  b.air=0;b.airRot=0;b.stuckT=0;b.bestX=Math.max(b.bestX,x);
}
function gateOn(b,s){const st=b.loop[s.gate.id]||0,k=s.gate.k;return k==='A'?st<2:k==='B'?st>=1:st===2;}
function inLoop(b){for(const L of TR.loops){if((b.loop[L.id]||0)===1&&b.c.x>L.x0-1.5&&b.c.x<L.end+1)return true;}return false;}
function collideWheel(b,w){
  const R=PH.R;let hit=false;
  for(let it=0;it<2;it++){
    let best=-1,bp=0,bqx=0,bqy=0;const x0=Math.max(0,Math.floor(w.x-R)),x1=Math.min(TR.maxX,Math.floor(w.x+R));
    for(let bx=x0;bx<=x1;bx++){const arr=TR.bk[bx];if(!arr)continue;
      for(let j=0;j<arr.length;j++){const i=arr[j],s=TR.segs[i];if(s.gate&&!gateOn(b,s))continue;
        let t=((w.x-s.ax)*s.dx+(w.y-s.ay)*s.dy)/s.l2;t=t<0?0:t>1?1:t;const qx=s.ax+s.dx*t,qy=s.ay+s.dy*t,ex=w.x-qx,ey=w.y-qy,d2=ex*ex+ey*ey;
        if(d2>=R*R)continue;if((w.x-s.ax)*s.nx+(w.y-s.ay)*s.ny<0)continue;
        const pen=R-Math.sqrt(d2);if(pen>bp){bp=pen;best=i;bqx=qx;bqy=qy;}}}
    if(best<0)break;
    const s=TR.segs[best];let nx=w.x-bqx,ny=w.y-bqy;const d=Math.hypot(nx,ny);if(d<1e-6){nx=s.nx;ny=s.ny;}else{nx/=d;ny/=d;}
    w.x+=nx*bp;w.y+=ny*bp;
    const vn=w.vx*nx+w.vy*ny;let jn=0;
    if(vn<0){jn=-(1+PH.E)*vn*PH.MW;w.vx+=nx*jn/PH.MW;w.vy+=ny*jn/PH.MW;}
    const tx=ny,ty=-nx,vt=w.vx*tx+w.vy*ty+w.av*R,k=1/PH.MW+R*R/PH.IW;
    const mu=s.surf==='mud'?0.62:s.surf==='ice'?0.1:PH.MU,lim=mu*jn;const jt=clamp(-vt/k,-lim,lim);
    w.vx+=tx*jt/PH.MW;w.vy+=ty*jt/PH.MW;w.av+=jt*R/PH.IW;
    w.gt=4;w.nx=nx;w.ny=ny;w.surf=s.surf;hit=true;
    if(s.gate){const st=b.loop[s.gate.id]||0;if(s.gate.k==='A'&&s.phase>0.3&&st<1)b.loop[s.gate.id]=1;else if(s.gate.k==='B'&&s.phase>0.8)b.loop[s.gate.id]=2;}
  }
  return hit;
}
function pointHits(b,px,py,r){
  const x0=Math.max(0,Math.floor(px-r)),x1=Math.min(TR.maxX,Math.floor(px+r));
  for(let bx=x0;bx<=x1;bx++){const arr=TR.bk[bx];if(!arr)continue;
    for(let j=0;j<arr.length;j++){const s=TR.segs[arr[j]];if(s.gate&&!gateOn(b,s))continue;
      let t=((px-s.ax)*s.dx+(py-s.ay)*s.dy)/s.l2;t=t<0?0:t>1?1:t;const ex=px-(s.ax+s.dx*t),ey=py-(s.ay+s.dy*t);
      if(ex*ex+ey*ey<r*r&&(px-s.ax)*s.nx+(py-s.ay)*s.ny>-r)return true;}}
  return false;
}
function substep(W,b,h){
  const c=b.c,rw=b.w[0],fw=b.w[1];
  c.vy-=PH.G*h;rw.vy-=PH.G*h;fw.vy-=PH.G*h;
  let co=Math.cos(c.a),si=Math.sin(c.a);
  for(let i=0;i<2;i++){const w=b.w[i],ax=PH.AX[i],ay=PH.AY;
    const rx=ax*co-ay*si,ry=ax*si+ay*co,Ax=c.x+rx,Ay=c.y+ry,vAx=c.vx-c.av*ry,vAy=c.vy+c.av*rx;
    const dx=Ax-w.x,dy=Ay-w.y,dvx=vAx-w.vx,dvy=vAy-w.vy;
    const du=dx*co+dy*si,ds=-dx*si+dy*co,dvu=dvx*co+dvy*si,dvs=-dvx*si+dvy*co;
    let fs=PH.KS*ds+PH.CS*dvs;if(ds<-0.2)fs+=9*PH.KS*(ds+0.2);if(ds>0.12)fs+=5*PH.KS*(ds-0.12);
    const fu=PH.KU*du+PH.CU*dvu,Fx=fu*co-fs*si,Fy=fu*si+fs*co;
    w.vx+=Fx/PH.MW*h;w.vy+=Fy/PH.MW*h;c.vx-=Fx/PH.MC*h;c.vy-=Fy/PH.MC*h;c.av-=(rx*Fy-ry*Fx)/PH.IC*h;w.comp=ds;}
  const air=!(rw.gt>0||fw.gt>0);
  if(b.state==='ride'){
    const thr=b.in.gas&&b.over<=0?1:0;let vmax=PH.VMAX*b.skill*(1+0.09*b.slip),T=PH.TMAX*(1+0.25*b.slip);
    if(thr&&b.in.turbo){vmax=PH.VT*b.skill;T*=1.3;}
    if(rw.gt>0&&rw.surf==='mud')vmax*=0.55;
    const ws=-rw.av*PH.R;
    if(thr){let f=clamp((vmax-ws)/(vmax*0.3),0,1);
      if(rw.gt>0&&fw.gt<=0){const rel=wrapA(c.a-Math.atan2(-rw.nx,rw.ny)),lim=b.in.lean<0?0.75:0.22;if(rel>lim)f*=clamp(1-(rel-lim)/0.2,0,1);}
      const tq=T*f;rw.av-=tq/PH.IW*h;c.av+=tq*PH.REACT/PH.IC*h;}
    else if(Math.abs(ws)>0.3){const tq=PH.EB*Math.sign(ws);rw.av+=tq/PH.IW*h;}
    c.av+=-b.in.lean*(air?PH.LEAN_A:PH.LEAN_G)/PH.IC*h;
    if(b.fin!=null&&(rw.gt>0||fw.gt>0)){const sp=Math.hypot(c.vx,c.vy);if(sp>0.02){const k=Math.max(0,1-7*h/sp);for(const o of [c,rw,fw]){o.vx*=k;o.vy*=k;}rw.av*=k;fw.av*=k;}}
    if((rw.gt>0&&rw.surf==='boost')||(fw.gt>0&&fw.surf==='boost')){const sp=Math.hypot(c.vx,c.vy);if(sp<33){const a=15*h;
      c.vx+=co*a;c.vy+=si*a;rw.vx+=co*a;rw.vy+=si*a;fw.vx+=co*a;fw.vy+=si*a;rw.av=Math.min(rw.av,-(sp+a)/PH.R);b.boosting=0.3;}}
  }
  if(air)c.av*=1-1.0*h;
  if((rw.gt>0&&rw.surf==='mud')||(fw.gt>0&&fw.surf==='mud')){const k=1-0.75*h;for(const o of [c,rw,fw]){o.vx*=k;o.vy*=k;}}
  const sp=Math.hypot(c.vx,c.vy),dk=1-PH.DRAG*sp*h;c.vx*=dk;c.vy*=dk;
  c.x+=c.vx*h;c.y+=c.vy*h;c.a+=c.av*h;
  for(const w of b.w){w.x+=w.vx*h;w.y+=w.vy*h;w.a+=w.av*h;if(w.gt>0)w.gt--;}
  const t1=collideWheel(b,rw),t2=collideWheel(b,fw);
  if(t1||t2)b.touch=true;else b.airRot+=c.av*h;
  if(b.state==='ride'&&b.ghost<=0){co=Math.cos(c.a);si=Math.sin(c.a);const lx=b.leanVis*0.14;
    for(const p of [HEAD,HIP]){const px=p[0]+lx,py=p[1];if(pointHits(b,c.x+px*co-py*si,c.y+px*si+py*co,p[2])){crash(W,b);return;}}}
}
function crash(W,b){
  const c=b.c;b.state='crash';b.crashT=0;b.crashes++;
  if(W.hard&&W.phase!=='count'&&b.fin==null){b.out=true;b.outT=W.raceT;if(W.fx&&b===W.player)onEliminated(W);}
  const s=Math.random()<.5?-1:1;
  b.deb={x:c.x,y:c.y,vx:c.vx*0.75,vy:c.vy*0.6+2.5,a:c.a,av:c.av*0.6+s*(3+Math.random()*4),
    rx:c.x+0.1,ry:c.y+0.9,rvx:c.vx*0.95,rvy:Math.max(c.vy,0)+4.5,ra:c.a,rav:-s*(7+Math.random()*6)};
  if(W.fx){fxCrash(W,b);if(b===W.player){W.shake=Math.max(W.shake,0.9);if(!b.out)toast('CRASH!','hold ← or → to land cleaner');}}
}
function updDebris(W,b,dt){fxz=b.z;
  const d=b.deb;
  const body=(k,rad,bounce)=>{d[k+'vy']-=PH.G*dt;d[k+'x']+=d[k+'vx']*dt;d[k+'y']+=d[k+'vy']*dt;d[k+'a']+=d[k+'av']*dt;
    const gy=groundAt(d[k+'x'])+rad;if(d[k+'y']<gy){d[k+'y']=gy;if(d[k+'vy']<0)d[k+'vy']=-d[k+'vy']*bounce;d[k+'vx']*=0.86;d[k+'av']*=0.8;
      if(W.fx&&Math.abs(d[k+'vx'])>2&&Math.random()<.5)puff(W,d[k+'x'],gy-rad+b.off.y,-d[k+'vx']*0.1,0.6,0.3,'#c9955f',0.7);}};
  body('',0.5,0.3);body('r',0.3,0.35);
  for(const hz of TR.hz){if(d.x>hz.x0&&d.x<hz.x1&&d.y<hz.water+0.4){if(!b.splash){b.splash=true;if(W.fx)fxSplash(W,d.x,hz.water,b===W.player);}d.vx*=0.9;d.vy*=0.8;d.av*=0.9;}}
}
function safeX(x){
  for(let pass=0;pass<3;pass++){for(const hz of TR.hz)if(x>hz.x0-1.5&&x<hz.x1+1)x=hz.x1+1.8;for(const L of TR.loops)if(x>L.x0-0.8&&x<L.end+0.3)x=L.end+0.6;}
  for(let k=0;k<80&&Math.abs(slopeAt(x))>0.4;k++)x+=0.5;
  return Math.min(x,TR.length-5);
}
function respawn(W,b,x){
  x=safeX(x);placeBike(b,x,7);b.state='ride';b.ghost=1.4;b.deb=null;b.respawns++;b.splash=false;b.heat=Math.min(b.heat,60);b.over=0;fxz=b.z;
  if(W.fx)for(let i=0;i<10;i++)puff(W,x+(Math.random()-.5)*1.5,groundAt(x)+b.off.y,(Math.random()-.5),Math.random(),0.5,'#ffffff',0.8);
}
function surfAng(b){const w=b.w[0].gt>0?b.w[0]:b.w[1];return Math.atan2(-w.nx,w.ny);}
function applyBoost(b,dv){const co=Math.cos(b.c.a),si=Math.sin(b.c.a);for(const o of [b.c,b.w[0],b.w[1]]){o.vx+=co*dv;o.vy+=si*dv;}b.w[0].av-=dv/PH.R;b.w[1].av-=dv/PH.R;b.boosting=0.6;}
function land(W,b){
  const e=Math.abs(wrapA(b.c.a-surfAng(b))),flips=Math.floor((Math.abs(b.airRot)+0.9)/TAU);let msg=null,sub='';
  if(flips>0){const nm=b.airRot>0?'BACKFLIP':'FRONTFLIP';msg=(flips===2?'DOUBLE ':flips>2?flips+'× ':'')+nm+'!';sub='+turbo boost';applyBoost(b,3+flips*1.5);b.heat=Math.max(0,b.heat-35);b.flips+=flips;b.style+=flips*flips*100;}
  else if(e<0.2&&b.air>0.7){msg='PERFECT LANDING';sub='+boost';applyBoost(b,2.2);b.style+=50;}
  else if(e<0.35&&b.air>1.1){msg='NICE';applyBoost(b,1);}
  if(b.air>0.9)b.style+=Math.round(b.air*20);if(W.fx){const v=clamp(b.air/1.6,0.2,1);fxLand(W,b,v,b===W.player);if(b===W.player){W.shake=Math.max(W.shake,0.25*v);if(msg){toast(msg,sub);Snd.trick(flips>0);}}}
}
function updateBike(W,b,dt){
  if(b.state==='crash'){updDebris(W,b,dt);b.crashT+=dt;if(b.out)return;if(b.crashT>1.6)respawn(W,b,Math.max(b.deb.x,b.c.x-1));return;}
  if(b.ghost>0)b.ghost-=dt;
  if(b.fin!=null){b.in.gas=0;b.in.turbo=0;aiLean(b,0.6);}
  else if(b.ai||S.bot)aiControl(W,b,dt);
  else playerControl(W,b);
  if(b.over>0){b.over-=dt;if(b.over<=0)b.heat=55;}
  else if(b.in.turbo&&b.in.gas){b.heat+=34*dt;if(b.heat>=100){b.heat=100;b.over=2.2;if(W.fx&&b===W.player){toast('OVERHEAT!','engine cooling…');Snd.overheat();}}}
  else b.heat=Math.max(0,b.heat-13*dt);
  if(b.boosting>0)b.boosting-=dt;
  b.leanVis+=(b.in.lean-b.leanVis)*Math.min(1,dt*10);
  b.touch=false;const h=dt/PH.SUB;
  for(let k=0;k<PH.SUB;k++){substep(W,b,h);if(b.hold){b.c.vx=0;b.w[0].vx=0;b.w[1].vx=0;b.c.x=b.holdX;}if(b.state!=='ride')return;}
  const c=b.c;
  if(!b.touch)b.air+=dt;else{if(b.air>0.45&&!b.hold)land(W,b);b.air=0;b.airRot=0;}
  for(const L of TR.loops){if(c.x<L.x0-L.R-1.5)b.loop[L.id]=0;else if(c.x>L.end+3)b.loop[L.id]=2;}
  if(!b.hold&&b.fin==null){
    if(c.x>b.bestX+0.5){b.bestX=c.x;b.stuckT=0;}else b.stuckT+=dt;
    if(b.stuckT>2.2){respawn(W,b,b.bestX+2);return;}
    b.chkT=(b.chkT||0)+dt;if(b.chkT>6){const adv=b.bestX-(b.chkX||0);b.chkX=b.bestX;b.chkT=0;if(adv<8&&W.phase!=='count'){respawn(W,b,b.bestX+4);return;}}
    if(b.touch&&!inLoop(b)&&Math.abs(wrapA(c.a-surfAng(b)))>1.3){b.tipT=(b.tipT||0)+dt;if(b.tipT>0.6){b.tipT=0;crash(W,b);return;}}else b.tipT=0;
    for(const hz of TR.hz)if(c.x>hz.x0&&c.x<hz.x1&&c.y<hz.water+0.5){crash(W,b);return;}
    if(!Number.isFinite(c.x+c.y+c.vx+c.vy)){placeBike(b,b.bestX,6);}
  }
  b.lap=0;for(const lx of TR.lapXs)if(c.x>lx)b.lap++;
  if(b.fin==null&&c.x>=TR.finishX&&W.phase!=='count'){b.fin=W.raceT-(c.x-TR.finishX)/Math.max(1,c.vx);if(W.fx)onFinish(W,b);}
  const ws=Math.abs(b.w[0].av*PH.R),gears=[0,5.5,10,14.5,19,23.5,40];let g=0;while(g<5&&ws>gears[g+1])g++;
  const fr=clamp((ws-gears[g])/(gears[g+1]-gears[g]),0,1),thr=b.in.gas&&b.over<=0;
  const target=!b.touch&&thr?1:thr?0.32+0.68*fr:0.12+0.4*fr;b.rpm+=(target-b.rpm)*Math.min(1,dt*(thr?7:4));
  const spd=Math.hypot(c.vx,c.vy);if(spd>b.maxSp)b.maxSp=spd;
  if(W.fx)bikeFx(W,b,dt);
}
function randn(){return Math.sqrt(-2*Math.log(1-Math.random()))*Math.cos(TAU*Math.random());}
function aiLean(b,gain,err){
  const c=b.c;if(inLoop(b)){b.in.lean=0;return;}
  if(b.touch){const e=wrapA(c.a-surfAng(b));b.in.lean=Math.abs(e)>0.22?clamp(e*2.5+c.av*0.3,-1,1):0;return;}
  const gy=groundAt(c.x),hgt=Math.max(0,c.y-0.76-gy),t=(c.vy+Math.sqrt(Math.max(0,c.vy*c.vy+2*PH.G*hgt)))/PH.G;
  const e=wrapA(c.a-(slopeAt(c.x+c.vx*t)-0.04+(err||0)));b.in.lean=clamp((e*2.4+c.av*0.45)*gain,-gain,gain);
}
function aiControl(W,b,dt){
  const P=b.P;
  if(W.phase==='count'){b.in.gas=Math.random()<.4?1:0;b.in.turbo=0;aiLean(b,1,0);return;}
  // mistakes: throttle hesitations, mistimed landings, turbo greed
  if(b.liftT>0){b.liftT-=dt;b.in.gas=0;}else{b.in.gas=1;if(b.touch&&Math.random()<P.lift*dt)b.liftT=0.25+Math.random()*0.6;}
  b.in.turbo=b.over<=0&&b.heat<b.aiHeat&&b.touch&&b.in.gas;
  if(b.touch)b.aiErr=null;else if(b.aiErr==null)b.aiErr=clamp(randn()*P.err,-1.2,1.2);
  aiLean(b,P.gain,b.aiErr||0);
}
function playerControl(W,b){
  const K=S.K;b.in.gas=K.gas?1:0;b.in.turbo=(K.turbo||S.pump)&&K.gas?1:0;b.in.lean=(K.fwd?1:0)-(K.back?1:0);
  if(b.in.lean===0&&!b.touch&&!inLoop(b)){aiLean(b,0.6);}
}

/* =====================================================================
   WORLD
   ===================================================================== */
const AIP=[
  {name:'Easy',  sk:[0.8,0.86], err:0.55,gain:0.65,lift:0.35,heat:[55,120]},
  {name:'Normal',sk:[0.86,0.93],err:0.42,gain:0.8, lift:0.22,heat:[60,112]},
  {name:'Hard',  sk:[0.93,0.99],err:0.2, gain:0.95,lift:0.07,heat:[72,102]},
  {name:'Pro',   sk:[0.99,1.03],err:0.05,gain:1,   lift:0,   heat:[82,92]}];
const PERFECT={err:0,gain:1,lift:0};
function makeWorld(codes,laps,o){
  const nats=o.player?[o.player,...o.ais]:o.ais,n=nats.length,nl=Math.min(n,8),rows=Math.ceil(n/nl);
  const tr=buildTrack(codes,laps,rows);TR=tr;
  const W={tr,bikes:[],parts:[],t:0,raceT:0,phase:'count',count:3.9,lastCount:4,fx:o.fx!==false,shake:0,look:4,cam:{x:0,y:2,s:40},player:null,doneT:0,demo:!!o.demo,
    spec:!!o.spec,hard:!!o.hard,endT:0,follow:null,diff:clamp(o.diff==null?1:o.diff,0,3),rk:null};
  const P=AIP[W.diff];
  nats.forEach((nat,i)=>{const ai=!(o.player&&i===0),bench=!!o.bench&&i===0,k=i%nl,row=Math.floor(i/nl);
    const b=newBike(nat,k,ai,bench?1:ai?lerp(P.sk[0],P.sk[1],Math.random()):1,laneY(k,nl));
    b.P=bench?PERFECT:P;b.aiHeat=bench?85:lerp(P.heat[0],P.heat[1],Math.random());
    placeBike(b,tr.startX-1.6-row*2.6,0);b.holdX=b.c.x;b.bestX=b.c.x;W.bikes.push(b);if(!ai)W.player=b;});
  W.cam.x=tr.startX+2;W.cam.y=2.5;
  return W;
}
function pickAIs(player,n){const pool=NATIONS.map(x=>x[0]).filter(x=>x!==player);const out=[];while(out.length<n){const k=pool.splice(Math.floor(Math.random()*pool.length),1)[0];out.push(k);}return out;}
function rankBikes(W){const g=b=>b.fin!=null?0:b.out?2:1;return W.bikes.slice().sort((a,b)=>{const ga=g(a),gb=g(b);if(ga!==gb)return ga-gb;if(ga===0)return a.fin-b.fin;return posX(b)-posX(a);});}
function watching(W){return W.spec||(W.player&&W.player.out);}
function onEliminated(W){toast('ELIMINATED','DNP · watching the rest of the race');W.follow=null;$('#specbar').hidden=false;$('#touch').hidden=true;document.body.classList.add('spec');}
function posX(b){return b.state==='crash'?b.deb.x:b.c.x;}
function stepWorld(W,dt){
  TR=W.tr;W.t+=dt;
  if(W.phase==='count'){W.count-=dt;const n=Math.ceil(W.count);
    if(n!==W.lastCount&&n<=3&&n>=1){W.lastCount=n;if(W.fx&&!W.demo){showLights(n);Snd.beep(false);}}
    if(W.count<=0){W.phase='race';for(const b of W.bikes)b.hold=false;if(W.fx&&!W.demo){showGo();Snd.beep(true);}}}
  else if(W.phase==='race'||W.phase==='done')W.raceT+=dt;
  for(const b of W.bikes){let s=0;if(b.state==='ride'&&b.fin==null&&W.phase!=='count')for(const o of W.bikes){if(o===b||o.state!=='ride')continue;const d=o.c.x-b.c.x;if(d>1.6&&d<9&&Math.abs(o.c.y-b.c.y)<1.6&&Math.abs(o.z-b.z)<2.4&&o.c.vx>9)s=Math.max(s,1-(d-1.6)/7.4);}b.slip+=(s-b.slip)*Math.min(1,dt*3);}
  for(const b of W.bikes)updateBike(W,b,dt);
  if(W.phase==='done')W.doneT+=dt;
  W.rk=rankBikes(W);
  if(W.fx){updParts(W,dt);fireworks(W,dt);}
  W.shake=Math.max(0,W.shake-dt*1.8);
}

/* =====================================================================
   AUDIO — synthesized: EDM loop, engines, effects
   ===================================================================== */
const Snd=(()=>{
  let ctx=null,master,musicGain,musicLP,duck,delay,sfx,noiseBuf,eng=[],started=false,nextT=0,step=0;
  let musicOn=store.get('cb_music',true);
  const BPM=128,S16=60/BPM/4,mf=m=>440*Math.pow(2,(m-69)/12);
  function init(){
    if(ctx)return true;const AC=window.AudioContext||window.webkitAudioContext;if(!AC)return false;
    try{ctx=new AC();}catch(e){return false;}
    const comp=ctx.createDynamicsCompressor();comp.threshold.value=-12;comp.ratio.value=4;comp.attack.value=.003;comp.release.value=.2;comp.connect(ctx.destination);
    master=ctx.createGain();master.gain.value=.9;master.connect(comp);
    musicGain=ctx.createGain();musicGain.gain.value=musicOn?.6:0;musicGain.connect(master);
    musicLP=ctx.createBiquadFilter();musicLP.type='lowpass';musicLP.frequency.value=1100;musicLP.Q.value=.9;musicLP.connect(musicGain);
    duck=ctx.createGain();duck.connect(musicLP);
    delay=ctx.createDelay(1);delay.delayTime.value=S16*3;const fb=ctx.createGain();fb.gain.value=.36;const dlp=ctx.createBiquadFilter();dlp.type='lowpass';dlp.frequency.value=2600;
    delay.connect(dlp);dlp.connect(fb);fb.connect(delay);const dout=ctx.createGain();dout.gain.value=.55;dlp.connect(dout);dout.connect(duck);
    sfx=ctx.createGain();sfx.gain.value=.7;sfx.connect(master);
    noiseBuf=ctx.createBuffer(1,ctx.sampleRate,ctx.sampleRate);const d=noiseBuf.getChannelData(0);for(let i=0;i<d.length;i++)d[i]=Math.random()*2-1;
    eng=[makeEngine(),makeEngine()];
    return true;
  }
  function env(g,t,a,p,d){g.gain.setValueAtTime(.0001,t);g.gain.exponentialRampToValueAtTime(p,t+a);g.gain.exponentialRampToValueAtTime(.0001,t+a+d);}
  function osc(type,f,t,a,p,d,dest,o){o=o||{};const s=ctx.createOscillator();s.type=type;s.frequency.setValueAtTime(f,t);if(o.to)s.frequency.exponentialRampToValueAtTime(o.to,t+a+d);if(o.det)s.detune.value=o.det;
    const g=ctx.createGain();env(g,t,a,p,d);let n=s;if(o.lp){const fl=ctx.createBiquadFilter();fl.type='lowpass';fl.frequency.value=o.lp;fl.Q.value=o.q||.7;s.connect(fl);n=fl;}
    n.connect(g);g.connect(dest);if(o.send)g.connect(o.send);s.start(t);s.stop(t+a+d+.05);}
  function noise(t,a,p,d,type,f,q,dest,f2){const s=ctx.createBufferSource();s.buffer=noiseBuf;const fl=ctx.createBiquadFilter();fl.type=type;fl.frequency.setValueAtTime(f,t);if(f2)fl.frequency.exponentialRampToValueAtTime(f2,t+a+d);fl.Q.value=q||1;
    const g=ctx.createGain();env(g,t,a,p,d);s.connect(fl);fl.connect(g);g.connect(dest);s.start(t,Math.random()*.5);s.stop(t+a+d+.05);}
  // ---- drums & synths ----
  function kick(t){const o=ctx.createOscillator();o.type='sine';o.frequency.setValueAtTime(170,t);o.frequency.exponentialRampToValueAtTime(43,t+.11);
    const g=ctx.createGain();g.gain.setValueAtTime(.95,t);g.gain.exponentialRampToValueAtTime(.001,t+.36);o.connect(g);g.connect(musicLP);o.start(t);o.stop(t+.4);
    noise(t,.001,.18,.015,'highpass',2500,.7,musicLP);
    duck.gain.cancelScheduledValues(t);duck.gain.setValueAtTime(.2,t);duck.gain.linearRampToValueAtTime(1,t+.21);}
  const hat=(t,open,v)=>noise(t,.001,(open?.14:.08)*(v||1),open?.15:.032,'highpass',8200,.8,musicLP);
  function clap(t){for(let k=0;k<3;k++)noise(t+k*.011,.001,.28,.018,'bandpass',1350,1.3,musicLP);noise(t+.033,.001,.26,.16,'bandpass',1200,1,musicLP);}
  function bass(t,m,d,acc){const fl=ctx.createBiquadFilter();fl.type='lowpass';fl.Q.value=7;fl.frequency.setValueAtTime(150,t);fl.frequency.exponentialRampToValueAtTime(280+1300*acc,t+.012);fl.frequency.exponentialRampToValueAtTime(190,t+d);
    const g=ctx.createGain();env(g,t,.004,.26,d);fl.connect(g);g.connect(duck);
    for(const[ty,dt]of[['sawtooth',-8],['sawtooth',8],['square',0]]){const o=ctx.createOscillator();o.type=ty;o.frequency.value=mf(m);o.detune.value=dt;o.connect(fl);o.start(t);o.stop(t+d+.05);}
    const s=ctx.createOscillator();s.type='sine';s.frequency.value=mf(m);const sg=ctx.createGain();env(sg,t,.004,.42,d);s.connect(sg);sg.connect(duck);s.start(t);s.stop(t+d+.05);}
  function pluck(t,m,v){const fl=ctx.createBiquadFilter();fl.type='lowpass';fl.Q.value=4;fl.frequency.setValueAtTime(4600,t);fl.frequency.exponentialRampToValueAtTime(650,t+.17);
    const g=ctx.createGain();env(g,t,.003,v,.17);fl.connect(g);g.connect(duck);g.connect(delay);
    for(const[ty,r]of[['sawtooth',1],['square',1.004]]){const o=ctx.createOscillator();o.type=ty;o.frequency.value=mf(m)*r;o.connect(fl);o.start(t);o.stop(t+.24);}}
  function pad(t,ch,d){for(const m of ch)for(const dt of[-13,13]){const o=ctx.createOscillator();o.type='sawtooth';o.frequency.value=mf(m);o.detune.value=dt;const fl=ctx.createBiquadFilter();fl.type='lowpass';fl.frequency.value=1500;
    const g=ctx.createGain();g.gain.setValueAtTime(.0001,t);g.gain.linearRampToValueAtTime(.02,t+.3);g.gain.setValueAtTime(.02,t+d-.25);g.gain.linearRampToValueAtTime(.0001,t+d);o.connect(fl);fl.connect(g);g.connect(duck);o.start(t);o.stop(t+d+.05);}}
  function lead(t,m,d){const fl=ctx.createBiquadFilter();fl.type='lowpass';fl.frequency.value=3200;fl.Q.value=2;const g=ctx.createGain();env(g,t,.01,.07,d);fl.connect(g);g.connect(duck);g.connect(delay);
    for(const[ty,dt]of[['sawtooth',-6],['square',6]]){const o=ctx.createOscillator();o.type=ty;o.frequency.value=mf(m);o.detune.value=dt;o.connect(fl);o.start(t);o.stop(t+d+.1);}}
  const CH=[[57,60,64,69],[53,57,60,65],[55,60,64,67],[55,59,62,67]],ROOT=[33,29,36,31];
  const ARP=[0,1,2,3,2,1,0,1,2,3,3,2,1,2,3,1];
  const HOOK=[[0,76,2],[3,74,1],[4,72,2],[6,74,2],[8,76,3],[11,79,1],[12,76,2],[14,74,2]];
  function schedStep(i,t){
    const bar=Math.floor(i/16)%32,s=i%16,ci=bar%4,beat=s%4===0;
    const intro=bar<4,A=bar>=4&&bar<12,brk=bar>=12&&bar<16,drop=bar>=16&&bar<28,out=bar>=28;
    if(!brk&&beat)kick(t);
    if((A||drop||out)&&(s===4||s===12))clap(t);
    if(!brk){if(s%4===2)hat(t,drop&&s%8===2,1);else if((A||drop)&&s%2===1)hat(t,false,.55);}
    if(!brk&&s%4!==0){const acc=(s%4===2?1:0.45)*(intro?0.4:1);bass(t,ROOT[ci]+(s===14&&ci===3?2:0),S16*.85,acc);}
    if(brk&&s%8===0)bass(t,ROOT[ci],S16*6,0.25);
    if((A||brk||drop)&&!(intro))pluck(t,CH[ci][ARP[s]]+12,brk?.05:.042);
    if(s===0&&(brk||drop||out))pad(t,CH[ci],S16*16);
    if(drop&&bar%2===0)for(const[st,m,len]of HOOK)if(st===s)lead(t,m,len*S16);
    if(drop&&bar%2===1)for(const[st,m,len]of HOOK)if(st===s)lead(t,m-(st>=8?2:0),len*S16);
    if(bar===15&&s===0)noise(t,1.6,.16,.25,'bandpass',300,2,musicLP,7000);
    if(bar===15&&s>=8&&s%2===0)kick(t);
  }
  function tick(){if(!ctx)return;if(nextT<ctx.currentTime)nextT=ctx.currentTime+.05;while(nextT<ctx.currentTime+.13){schedStep(step,nextT);step++;nextT+=S16;}}
  function start(){if(!init())return;if(ctx.state==='suspended')ctx.resume();if(!started){started=true;nextT=ctx.currentTime+.1;setInterval(tick,30);}}
  function setRace(on){if(!ctx)return;musicLP.frequency.setTargetAtTime(on?17000:1100,ctx.currentTime,on?.4:.25);}
  function toggleMusic(){musicOn=!musicOn;store.set('cb_music',musicOn);if(ctx)musicGain.gain.setTargetAtTime(musicOn?.6:0,ctx.currentTime,.1);return musicOn;}
  // ---- engine voice ----
  function curve(k){const n=1024,c=new Float32Array(n);for(let i=0;i<n;i++){const x=i/(n-1)*2-1;c[i]=Math.tanh(k*x)/Math.tanh(k);}return c;}
  function makeEngine(){
    const o1=ctx.createOscillator();o1.type='sawtooth';const o2=ctx.createOscillator();o2.type='square';const g2=ctx.createGain();g2.gain.value=.6;
    const sh=ctx.createWaveShaper();sh.curve=curve(6);const lp=ctx.createBiquadFilter();lp.type='lowpass';lp.Q.value=3;lp.frequency.value=600;
    const am=ctx.createGain();am.gain.value=.6;const lfo=ctx.createOscillator();lfo.type='square';const lg=ctx.createGain();lg.gain.value=.4;lfo.connect(lg);lg.connect(am.gain);
    const wh=ctx.createOscillator();wh.type='sine';const wg=ctx.createGain();wg.gain.value=0;wh.connect(wg);
    const out=ctx.createGain();out.gain.value=0;const pan=ctx.createStereoPanner?ctx.createStereoPanner():null;
    o1.connect(sh);o2.connect(g2);g2.connect(sh);sh.connect(lp);lp.connect(am);am.connect(out);wg.connect(out);
    if(pan){out.connect(pan);pan.connect(sfx);}else out.connect(sfx);
    for(const o of[o1,o2,lfo,wh])o.start();
    return {set(rpm,thr,vol,turbo,p){const t=ctx.currentTime,f=36+rpm*150;o1.frequency.setTargetAtTime(f,t,.03);o2.frequency.setTargetAtTime(f*.5,t,.03);lfo.frequency.setTargetAtTime(f*.5,t,.03);
      wh.frequency.setTargetAtTime(f*6,t,.05);wg.gain.setTargetAtTime(turbo?vol*.05:0,t,.08);
      lp.frequency.setTargetAtTime(260+rpm*2100+thr*700,t,.04);out.gain.setTargetAtTime(vol*(0.3+0.5*thr+0.25*rpm),t,.05);if(pan)pan.pan.setTargetAtTime(p,t,.1);}};
  }
  function engines(a,b){if(!ctx)return;eng[0].set(...a);eng[1].set(...b);}
  // ---- effects ----
  const fx={
    beep(go){if(!ctx)return;const t=ctx.currentTime;osc('square',go?988:494,t,.005,.18,go?.5:.16,sfx,{lp:3000});if(go)osc('square',1480,t,.005,.08,.5,sfx,{lp:3000});},
    land(v){if(!ctx)return;const t=ctx.currentTime;osc('sine',110,t,.003,.5*v+.1,.2,sfx,{to:38});noise(t,.002,.3*v,.22,'lowpass',700,.7,sfx);},
    crash(){if(!ctx)return;const t=ctx.currentTime;noise(t,.002,.6,.6,'lowpass',1400,.8,sfx,200);osc('sine',90,t,.002,.6,.3,sfx,{to:30});
      [310,470,650].forEach((f,i)=>osc('square',f,t+.04+i*.07,.002,.06,.12,sfx,{lp:2400}));},
    splash(){if(!ctx)return;const t=ctx.currentTime;noise(t,.01,.5,.7,'bandpass',900,.8,sfx,300);for(let i=0;i<5;i++)osc('sine',400+Math.random()*500,t+.1+i*.07,.005,.06,.08,sfx,{to:900});},
    boost(){if(!ctx)return;const t=ctx.currentTime;noise(t,.02,.25,.45,'bandpass',500,1.5,sfx,4000);osc('sawtooth',180,t,.02,.06,.4,sfx,{to:700,lp:2000});},
    trick(big){if(!ctx)return;const t=ctx.currentTime;(big?[72,76,79,84,88]:[76,79,84]).forEach((m,i)=>osc('triangle',mf(m),t+i*.06,.005,.12,.18,sfx));},
    overheat(){if(!ctx)return;const t=ctx.currentTime;[0,1,2].forEach(i=>osc('square',i%2?660:880,t+i*.15,.005,.08,.12,sfx,{lp:2500}));noise(t,.05,.2,.9,'highpass',2000,.7,sfx);},
    finish(win){if(!ctx)return;const t=ctx.currentTime;(win?[69,73,76,81,85,88]:[69,72,76,81]).forEach((m,i)=>osc('sawtooth',mf(m),t+i*.11,.01,.08,i===5||(!win&&i===3)?.9:.14,sfx,{lp:3000}));},
    pop(){if(!ctx)return;const t=ctx.currentTime;noise(t,.002,.14,.35,'lowpass',1800,.8,sfx);noise(t+.05,.002,.05,.6,'highpass',5000,.7,sfx);},
    click(){if(!ctx)return;osc('triangle',1200,ctx.currentTime,.002,.05,.04,sfx);},
  };
  return Object.assign({init,start,setRace,toggleMusic,engines,isMusic:()=>musicOn,ctx:()=>ctx},fx);
})();

/* =====================================================================
   RENDERING
   ===================================================================== */
let VW=innerWidth,VH=innerHeight;const cv=$('#game'),view=new View(cv,{groundAt,flagImg,PH,LANE_Y,POD_X:44,TAU});
function resize(){VW=innerWidth;VH=innerHeight;view.size(VW,VH);$('#rotate').hidden=!(VH>VW*1.15&&(S.mode==='race'));if(S.mode==='editor')drawEditor();}
const POD_X=44;let fxz=0;
function fireworks(W,dt){
  if(!W.bikes.some(b=>b.fin!=null)||Math.abs(W.cam.x-(TR.finishX+POD_X))>70)return;
  W.fwT=(W.fwT||0)-dt;if(W.fwT>0)return;W.fwT=0.45+Math.random()*0.7;fxz=-14-Math.random()*16;
  const x=TR.finishX+POD_X+(Math.random()-.5)*40,y=groundAt(x)+13+Math.random()*8,cols=['#ff5a1f','#ffd23f','#26d6f5','#39e08a','#ffffff','#f25fb0','#b36bff'],c1=cols[Math.floor(Math.random()*cols.length)],c2=cols[Math.floor(Math.random()*cols.length)];
  for(let i=0;i<60;i++){const a=i/60*TAU,sp=6+Math.random()*3.5;bit(W,x,y,Math.cos(a)*sp,Math.sin(a)*sp+2,i%2?c1:c2,4,1.4);}
  Snd.pop();
}
function puff(W,x,y,vx,vy,r,col,life){if(W.parts.length>700)return;W.parts.push({k:0,z:fxz+(Math.random()-.5)*.5,vz:(Math.random()-.5)*1.2,x,y,vx,vy,r,col,life,max:life});}
function bit(W,x,y,vx,vy,col,k,life){if(W.parts.length>700)return;W.parts.push({k:k||1,z:fxz+(Math.random()-.5)*.4,vz:(Math.random()-.5)*(k===4?9:3),x,y,vx,vy,r:0.06+Math.random()*0.05,col,life:life||0.8,max:life||0.8,a:Math.random()*6,av:(Math.random()-.5)*14});}
function updParts(W,dt){const P=W.parts;for(let i=P.length-1;i>=0;i--){const p=P[i];p.life-=dt;if(p.life<=0){P.splice(i,1);continue;}
  if(p.k===0){p.vx*=1-1.8*dt;p.vy=p.vy*(1-1.8*dt)+0.4*dt;}else if(p.k===2){p.vx*=1-1.2*dt;p.vy=p.vy*(1-1.2*dt)-3*dt;}else if(p.k===3||p.k===4){p.vy-=2*dt;p.vx*=1-.8*dt;}else{p.vy-=PH.G*dt;}
  p.x+=p.vx*dt;p.y+=p.vy*dt;p.z+=p.vz*dt;if(p.av)p.a+=p.av*dt;}}
function bikeFx(W,b,dt){
  const c=b.c,rw=b.w[0],ox=b.off.x,oy=b.off.y,sp=Math.hypot(c.vx,c.vy);
  // lane offset follows loop normals
  fxz=b.z;
  if(Math.abs(c.x-W.cam.x)>32)return;
  const co=Math.cos(c.a),si=Math.sin(c.a);
  if(rw.gt>0&&!inLoop(b)){const slip=Math.abs(-rw.av*PH.R-sp);const rate=(b.in.gas?sp*0.8:sp*0.25)+slip*3;b.dustT+=rate*dt;
    const col=rw.surf==='mud'?'#6b4424':rw.surf==='boost'||rw.surf==='ice'?'#e8f8ff':'#d9a574';
    while(b.dustT>1){b.dustT-=1;const bx=rw.x-rw.nx*PH.R+ox,by=rw.y-rw.ny*PH.R+oy;puff(W,bx,by+0.1,-c.vx*0.15-Math.random(),Math.random()*1.2,0.16+Math.random()*0.14,col,0.7);
      if(b.in.gas&&(slip>2||rw.surf==='mud'||Math.random()<.35))bit(W,bx,by+0.1,-2-Math.random()*4+c.vx*0.3,2+Math.random()*3,rw.surf==='mud'?'#4a2d14':'#8a5a32',1,0.9);}}
  if(b.in.gas&&b.over<=0&&Math.random()<0.5){const ex=c.x+(-0.98)*co-0.1*si+ox,ey=c.y+(-0.98)*si+0.1*co+oy;
    if(b.in.turbo){for(let k=0;k<2;k++)bit(W,ex,ey,-co*6+(Math.random()-.5)*2,-si*6+(Math.random()-.5)*2,Math.random()<.5?'#ffb21e':'#ff5a1f',3,0.25);}
    else puff(W,ex,ey,-co*2,0.5,0.1,'#b8bcc6',0.5);}
  if(b.over>0&&Math.random()<0.4)puff(W,c.x+ox,c.y+oy,(Math.random()-.5),1.5,0.25,'#777b86',1.2);
  if(b.boosting>0&&Math.random()<0.6)bit(W,c.x-0.8*co+ox,c.y-0.8*si+oy,-co*8,-si*8,'#bff4ff',2,0.3);
}
function fxLand(W,b,v,me){fxz=b.z;const c=b.c;const gy=b.w[0].y-PH.R+b.off.y;for(let i=0;i<Math.round(8+14*v);i++)puff(W,c.x+(Math.random()-.5)*1.6+b.off.x,gy,(Math.random()-.5)*4+c.vx*0.2,Math.random()*1.5,0.22+Math.random()*0.2,'#d9a574',0.9);
  if(me)Snd.land(v);}
function fxCrash(W,b){fxz=b.z;const c=b.c,ox=b.off.x,oy=b.off.y;for(let i=0;i<24;i++)puff(W,c.x+ox+(Math.random()-.5),c.y+oy-0.4,(Math.random()-.5)*5+c.vx*0.2,Math.random()*2.5,0.26,'#d9a574',1.1);
  for(let i=0;i<16;i++)bit(W,c.x+ox,c.y+oy,(Math.random()-.5)*10+c.vx*0.3,Math.random()*7,Math.random()<.5?'#ffd23f':'#ffffff',2,0.4);
  for(let i=0;i<6;i++)bit(W,c.x+ox,c.y+oy,(Math.random()-.5)*6,2+Math.random()*5,['#f3f4f8','#2b2f38','#d9a520'][i%3],1,1.4);
  if(b===W.player||nearCam(W,c.x))Snd.crash();}
function fxSplash(W,x,y,me){for(let i=0;i<40;i++)bit(W,x+(Math.random()-.5)*1.5,y+0.8,(Math.random()-.5)*5,3+Math.random()*7,Math.random()<.5?'#bfe9ff':'#4fb6ff',1,1.1);if(me||nearCam(W,x))Snd.splash();if(me)toast('SPLASH!','respawning…');}
function nearCam(W,x){return Math.abs(x-W.cam.x)<14;}
function onFinish(W,b){fxz=b.z;const k=rankBikes(W).indexOf(b)+1;for(let i=0;i<50;i++){const c=b.c;bit(W,c.x+b.off.x,c.y+2,(Math.random()-.5)*8,3+Math.random()*8,['#ff5a1f','#ffd23f','#26d6f5','#39e08a','#ffffff','#f25fb0'][i%6],3,2.5);}
  if(b===W.player&&!W.demo){W.phase='done';W.doneT=0;Snd.finish(k===1);toast(k===1?'WINNER!':ord(k)+' PLACE',fmtT(b.fin));}
  else if(W.spec&&k===1){W.phase='done';W.doneT=0;Snd.finish(true);toast(NAT_NAME[b.nation].toUpperCase()+' WINS!',fmtT(b.fin));}}
function focusBike(W){if(W.player&&!W.player.out)return W.player;if(W.follow!=null)return W.bikes[W.follow];return (W.rk||rankBikes(W))[0];}
function updateCam(W,dt){
  if(W.free&&S.mode==='review'){const F=W.free,cam=W.cam;F.x=clamp(F.x,0,TR.length);cam.x+=(F.x-cam.x)*Math.min(1,dt*8);const gy=groundAt(cam.x);
    const far=clamp((0.5-F.z)/0.4,0,1),ty=lerp(gy+3.4,(TR.minY+TR.maxY)/2+LANE_W*0.5-(VH*0.08)/Math.max(1,cam.s),far);
    cam.y+=(ty-cam.y)*Math.min(1,dt*5);const ts=Math.min(VH/14,VW/20)*F.z;cam.s+=(ts-cam.s)*Math.min(1,dt*6);return;}
  const f=focusBike(W),cam=W.cam;const p=f.state==='crash'?{x:f.deb.x,y:f.deb.y}:f.c;const vx=f.state==='crash'?f.deb.vx:f.c.vx;
  W.look+=(clamp(vx*0.2,-2,4.5)-W.look)*Math.min(1,dt*1.5);
  const gy=groundAt(p.x),tx=p.x+W.look,ty=Math.max(gy+2.9,lerp(gy+2.9,p.y+1.2,0.8));
  const base=Math.min(VH/14,VW/20),sp=Math.hypot(f.c.vx,f.c.vy),ts=base/(1+sp*0.011+Math.max(0,p.y-gy-3)*0.03);
  if(W.t<0.05){cam.x=tx;cam.y=ty;cam.s=ts;}
  cam.x=tx;cam.y+=(ty-cam.y)*Math.min(1,dt*5);cam.s+=(ts-cam.s)*Math.min(1,dt*1.8);
}
/* =====================================================================
   UI / GAME STATE
   ===================================================================== */
/* eight events, each a little harder. Medals are kept on this device */
const TOUR=[{n:'Maple Valley',c:'FKFTWHF',l:2,r:4,d:0},{n:'Sunset Sands',c:'FPBFTKHDF',l:2,r:6,d:0},{n:'Loop City',c:'FPOKFWPOF',l:2,r:6,d:1},{n:'Mud Fair',c:'WMKXRFMDUFNF',l:2,r:8,d:1},{n:'Frost Bowl',c:'FKIYFAMSFYIPOF',l:2,r:8,d:1},{n:'High Pass',c:'FKCTFBNEPOFJF',l:2,r:10,d:2},{n:'Big Air Night',c:'FPBFGFLTHFSFL',l:2,r:12,d:2},{n:'The Grand Loop',c:'FPZKFSIFJQPZFGF',l:2,r:16,d:3}];
const MEDAL=['','Gold','Silver','Bronze'];
const S={tour:null,mode:'title',world:null,demo:null,demoN:0,K:{gas:0,turbo:0,back:0,fwd:0},diff:clamp(store.get('cb_diff',1),0,3),riders:clamp(store.get('cb_riders',4),2,MAX_RIDERS),hard:!!store.get('cb_hard',false),nation:store.get('cb_nation','ca'),
  current:null,hudT:0,results:false};
if(!NAT_NAME[S.nation])S.nation='ca';
const ED={codes:(store.get('cb_track',null)||PRESETS[0].codes).split('').filter(c=>PIECE[c]),sel:-1,laps:store.get('cb_laps',2),scroll:0,clearArm:false};
ED.sel=ED.codes.length-1;
function ord(n){return n+(n===1?'st':n===2?'nd':n===3?'rd':'th');}
function fmtT(t){if(t==null||!isFinite(t))return '—';const m=Math.floor(t/60),s=t-m*60;return m+':'+(s<10?'0':'')+s.toFixed(2);}
let toastTO=0;function toast(big,small){const el=$('#toast');el.innerHTML='';const d=document.createElement('div');d.textContent=big;if(small){const s=document.createElement('small');s.textContent=small;d.appendChild(s);}el.appendChild(d);}
let msgTO=0;function msg(t){const el=$('#msg');el.textContent=t;el.classList.add('show');clearTimeout(msgTO);msgTO=setTimeout(()=>el.classList.remove('show'),2200);}
function showLights(n){const el=$('#count');el.hidden=false;el.innerHTML='<div class="lights">'+[3,2,1].map(k=>`<i class="${n<=k?'r':''}"></i>`).join('')+'</div>';}
function showGo(){const el=$('#count');el.hidden=false;el.innerHTML='<div class="go">GO!</div>';setTimeout(()=>{if(S.world&&S.world.phase!=='count')el.hidden=true;},900);}
function setMode(m){
  S.mode=m;$('#title').hidden=m!=='title';$('#tour').hidden=m!=='tour';$('#editor').hidden=m!=='editor';$('#hud').hidden=!(m==='race'||m==='pause');$('#results').hidden=m!=='results';$('#pause').hidden=m!=='pause';
  const sp=!!(S.world&&watching(S.world))&&(m==='race'||m==='pause');
  $('#touch').hidden=!(m==='race'&&touchUI()&&!sp);$('#specbar').hidden=!(m==='race'&&sp);document.body.classList.toggle('touch',touchUI());document.body.classList.toggle('spec',sp);if(m!=='race'){$('#count').hidden=true;}
  $('#rotate').hidden=!(VH>VW*1.15&&m==='race');
  Snd.setRace(m==='race'||m==='review');
  $('#review').hidden=m!=='review';
  if(m==='editor'){requestAnimationFrame(()=>{drawEditor();});}
}
let isTouch=false;function touchUI(){return isTouch||matchMedia('(pointer:coarse)').matches;}
function newDemo(){const p=PRESETS[S.demoN++%PRESETS.length];const nats=pickAIs('xx',4);S.demo=makeWorld(p.codes.split(''),1,{ais:nats,diff:2,demo:true});S.demo.count=1.2;}
function startTour(i){const e=TOUR[i],keep=[S.riders,S.diff,S.hard];S.riders=e.r;S.diff=e.d;S.hard=false;startRace(e.c.split(''),e.l,false,i);[S.riders,S.diff,S.hard]=keep;}
function drawTour(){const m=store.get('cb_tour',[]);let open=true;$('#tourList').innerHTML=TOUR.map((e,i)=>{const can=open;open=!!m[i];return `<button class="ev" data-i="${i}" ${can?'':'disabled'}><i class="md m${m[i]||0}">${m[i]||''}</i><span><b>${e.n}</b><small>${can?e.r+' riders, '+AIP[e.d].name.toLowerCase()+' rivals':'Win a medal in the event before this'}</small></span></button>`;}).join('');}
function startRace(codes,laps,spec,tour){
  S.tour=tour==null?null:tour;spec=!!spec;S.current={codes:codes.slice(),laps,spec};const n=S.riders;
  S.world=spec?makeWorld(codes,laps,{ais:pickAIs('xx',n),diff:S.diff,spec:true,hard:S.hard}):makeWorld(codes,laps,{player:S.nation,ais:pickAIs(S.nation,n-1),diff:S.diff,hard:S.hard});
  $('#hWho').hidden=!spec;$('#hOf').textContent='/'+n;$('#rAgain').textContent=spec?'Watch again':'Race again';
  S.K={gas:0,turbo:0,back:0,fwd:0};gasReset();$('#toast').innerHTML='';buildProg(S.world);setMode('race');
}
function buildProg(W){const el=$('#hProg');el.innerHTML='';const tr=W.tr,span=tr.finishX-tr.startX;
  for(const lx of tr.lapXs){const m=document.createElement('div');m.className='lapmk';m.style.left=((lx-tr.startX)/span*100)+'%';el.appendChild(m);}
  W.dots=W.bikes.map(b=>{const d=document.createElement('i');if(b===W.player)d.className='me';d.style.backgroundImage=`url(${flagURL(b.nation)})`;el.appendChild(d);return d;});}
function updHud(W){
  const p=focusBike(W),tr=W.tr,rk=W.rk||rankBikes(W),pos=rk.indexOf(p)+1;
  const wt=watching(W);$('#hWho').hidden=!wt;if(wt)$('#hWho').textContent=(W.spec?'':'Eliminated · watching ')+NAT_NAME[p.nation]+(W.follow==null?' · leader':'')+(p.out?' · OUT':'');
  if(!W.hudN||++W.hudN%3===0){W.hudN=W.hudN||1;const show=W.spec?rk.slice(0,5):rk.slice(0,3);const ol=$('#hBoard');let h='';
    const row=(b,i)=>`<li class="${b===p?'me':''}"><b>${b.out?'✕':i+1}</b><img alt="" src="${flagURL(b.nation)}">${b===W.player?'You':NAT_NAME[b.nation]}</li>`;
    show.forEach((b,i)=>h+=row(b,i));if(pos>show.length){if(pos>show.length+1)h+='<li class="gap">⋯</li>';h+=row(p,pos-1);}ol.innerHTML=h;}
  $('#hPos').textContent=pos;$('#hSuf').textContent=ord(pos).slice(-2);
  $('#hLap').textContent=tr.laps>1?`LAP ${Math.min(tr.laps,p.lap+1)}/${tr.laps}`:(p.fin!=null?'FINISHED':'1 LAP');
  $('#hTime').textContent=fmtT(p.fin!=null?p.fin:W.raceT);if(wt)$('#hLap').textContent=tr.laps>1?`LAP ${Math.min(tr.laps,p.lap+1)}/${tr.laps}`:'1 LAP';
  $('#hSpd').textContent=Math.round(Math.hypot(p.c.vx,p.c.vy)*3.6*(p.state==='ride'?1:0));
  $('#hHeat').style.width=p.heat+'%';$('#hHeatBox').classList.toggle('hot',p.over>0||p.heat>80);$('#hHeatTxt').textContent=p.over>0?'OVERHEAT!':p.in.turbo&&!W.spec&&p===W.player?'TURBO!':W.player&&p===W.player?(p.slip>0.35?'SLIPSTREAM!':'TAP-TAP GAS = TURBO'):'TURBO';$('#hHeatBox').classList.toggle('slip',p.slip>0.35);
  const span=tr.finishX-tr.startX;W.bikes.forEach((b,i)=>{W.dots[i].style.left=clamp((posX(b)-tr.startX)/span,0,1)*100+'%';if(b.out&&!W.dots[i].classList.contains('out'))W.dots[i].classList.add('out');});
}
function showResults(W){
  if(S.mode==='results')return;
  const rk=rankBikes(W),p=W.player,pos=rk.indexOf(p)+1;const lead=rk[0];const fin=rk.filter(b=>b.fin!=null),alive=rk.filter(b=>!b.out),placed=rk.filter(b=>!b.out).length;
  // estimate unfinished times
  for(const b of rk)if(b.fin==null&&!b.out){const rem=W.tr.finishX-posX(b);b.est=W.raceT+Math.max(0,rem)/Math.max(8,(posX(b)-W.tr.startX)/Math.max(1,W.raceT));}
  const lb=alive[0];
  $('#rTitle').textContent=!lb?'No finishers!':W.spec?NAT_NAME[lb.nation]+' wins!':p.out?'Eliminated':pos===1?'You win!':ord(pos)+' place';
  $('#rSub').textContent=`${PRESET_NAME(S.current.codes)} · ${S.current.laps} lap${S.current.laps>1?'s':''} · ${Math.round(W.tr.finishX-W.tr.startX)} m · ${W.bikes.length} riders · ${AIP[W.diff].name}${W.hard?` · Hardcore (${rk.length-placed} out)`:''}`;
  const ol=$('#rList');ol.innerHTML='';
  const lt=lb?(lb.fin!=null?lb.fin:lb.est):0;
  rk.forEach((b,i)=>{const li=document.createElement('li');li.className=(b===p?'me ':'')+(b.out?'dnp':'');const t=b.fin!=null?b.fin:b.est;
    const tt=b.out?'DNP':b===lb?fmtT(t):'+'+(t-lt).toFixed(2)+(b.fin==null?'*':'');
    if(b.fin==null){li.classList.add('jump');li.title='Show on the course';li.onclick=()=>enterReview(posX(b));}
    li.innerHTML=`<span class="p">${b.out?'—':i+1}</span><img alt="" src="${flagURL(b.nation)}"><span>${b===p?'You · ':''}${NAT_NAME[b.nation]}</span><span class="t">${tt}</span>`;ol.appendChild(li);});
  const key='cb_best_'+S.current.codes.join('')+'_'+S.current.laps;const prev=store.get(key,null);let txt='';
  if(p&&p.fin!=null){if(prev==null||p.fin<prev){store.set(key,p.fin);txt=prev==null?`Track record set: ${fmtT(p.fin)}`:`New track record! ${fmtT(p.fin)} (was ${fmtT(prev)})`;}else txt=`Track record: ${fmtT(prev)}`;}
  if(W.spec)txt=lb?`Winning time: ${fmtT(lt)}`:'Every rider crashed out.';
  else if(p.out)txt='DNP: crashed out at '+fmtT(p.outT)+(lb?` · won by ${NAT_NAME[lb.nation]} in ${fmtT(lt)}`:'');
  else if(p.flips)txt+=(txt?' · ':'')+`${p.flips} flip${p.flips>1?'s':''}`;
  $('#rBest').textContent=txt;
  if(S.tour!=null&&p){const m=store.get('cb_tour',[]),g=!p.out&&pos<=3?pos:0;if(g&&(!m[S.tour]||g<m[S.tour])){m[S.tour]=g;store.set('cb_tour',m);}$('#rSub').textContent='World Tour, '+TOUR[S.tour].n+(g?': '+MEDAL[g]+' medal!':': finish in the top 3 to win a medal');}
  $('#rNext').hidden=!(S.tour!=null&&S.tour<TOUR.length-1&&store.get('cb_tour',[])[S.tour]);if(p&&!W.spec)$('#rBest').textContent+=($('#rBest').textContent?' · ':'')+'Style '+p.style;S.resT=performance.now();setMode('results');requestAnimationFrame(()=>{const me=$('#rList .me');if(me)me.scrollIntoView({block:'nearest'});});
}
function PRESET_NAME(codes){const s=codes.join('');const tv=TOUR.find(x=>x.c===s);if(tv)return tv.n;const p=PRESETS.find(x=>x.codes===s);return p?p.name:'Custom track';}

/* ---------- title ---------- */
(function title(){
  const grid=$('#natGrid');
  NATIONS.forEach(([id,nm])=>{const b=document.createElement('button');b.className='nat';b.setAttribute('aria-pressed',id===S.nation?'true':'false');b.title=nm;b.setAttribute('aria-label',nm);
    b.innerHTML=`<img alt="" src="${flagURL(id)}">`;b.onclick=()=>{S.nation=id;store.set('cb_nation',id);grid.querySelectorAll('.nat').forEach(x=>x.setAttribute('aria-pressed','false'));b.setAttribute('aria-pressed','true');$('#natName').textContent=nm;Snd.click();};grid.appendChild(b);});
  $('#natName').textContent=NAT_NAME[S.nation];
  const seg=$('#diffSeg');const setD=v=>{S.diff=v;store.set('cb_diff',v);seg.querySelectorAll('button').forEach(x=>x.setAttribute('aria-pressed',+x.dataset.v===v?'true':'false'));};
  seg.querySelectorAll('button').forEach(x=>x.onclick=()=>{setD(+x.dataset.v);Snd.click();});setD(S.diff);
  $('#bQuick').onclick=()=>{startRace(randomTrack(),2);};
  $('#bWatch').onclick=()=>{startRace(randomTrack(),2,true);};
  const rs=$('#riders');rs.value=S.riders;$('#ridersN').textContent=S.riders;
  const hb=$('#bHard');const setH=v=>{S.hard=v;store.set('cb_hard',v);hb.setAttribute('aria-pressed',v?'true':'false');hb.textContent='Hardcore: '+(v?'On':'Off');};
  setH(S.hard);hb.onclick=()=>{setH(!S.hard);Snd.click();msg(S.hard?'Hardcore on: one crash and you\'re out.':'Hardcore off: crashed riders respawn.');};
  rs.oninput=()=>{S.riders=+rs.value;$('#ridersN').textContent=S.riders;store.set('cb_riders',S.riders);};
  $('#bBuild').onclick=()=>{setMode('editor');edRefresh();};
  $('#bShared').onclick=()=>{startRace(ED.codes,ED.laps);};
  requestAnimationFrame(()=>{const sel=grid.querySelector('[aria-pressed="true"]');if(sel)sel.scrollIntoView({block:'nearest'});});
})();

/* ---------- editor ---------- */
const edc=$('#edCanvas'),ectx=edc.getContext('2d');let edTrack=null,edGeom=null;
function edRefresh(){
  ED.sel=clamp(ED.sel,-1,ED.codes.length-1);edTrack=buildTrack(ED.codes,1);
  store.set('cb_track',ED.codes.join(''));store.set('cb_laps',ED.laps);
  try{history.replaceState(null,'','#t='+ED.codes.join('')+'&l='+ED.laps);}catch(e){}
  $('#lapSeg').querySelectorAll('button').forEach(x=>x.setAttribute('aria-pressed',+x.dataset.v===ED.laps?'true':'false'));
  const sel=ED.sel>=0?PIECE[ED.codes[ED.sel]]:null;const len=Math.round(edTrack.finishX-edTrack.startX);
  $('#edInfo').textContent=`${ED.codes.length} piece${ED.codes.length===1?'':'s'} · ${len} m per lap · `+(sel?`Selected: #${ED.sel+1} ${sel.name}. New pieces go after it.`:`New pieces go at the start. Tap a piece to select it.`);
  ['tL','tR','tDup','tDel'].forEach(id=>$('#'+id).disabled=ED.sel<0);$('#tL').disabled=ED.sel<1;$('#tR').disabled=ED.sel<0||ED.sel>=ED.codes.length-1;
  $('#tDup').disabled=ED.sel<0||!canInsert(ED.codes[ED.sel]);$('#edRace').disabled=$('#edWatch').disabled=!ED.codes.length;
  document.querySelectorAll('.pc').forEach(b=>b.disabled=!canInsert(b.dataset.c));
  drawEditor();
}
function canInsert(c){if(ED.codes.length>=MAX_PIECES)return false;const n=ED.codes.slice();n.splice(ED.sel+1,0,c);return heightsOK(n);}
function edInsert(c){
  if(ED.codes.length>=MAX_PIECES){msg(`That's the limit: ${MAX_PIECES} pieces.`);return;}
  const n=ED.codes.slice();n.splice(ED.sel+1,0,c);if(!heightsOK(n)){msg((PIECE[c].dh||0)>0?'Too high. Add a Step Down or Descent first.':'Too low. Add a Step Up or Climb first.');return;}
  ED.codes=n;ED.sel++;Snd.click();edRefresh();edEnsureVisible();
}
function edEnsureVisible(){if(!edGeom||ED.sel<0)return;const r=edTrack.ranges[ED.sel];const x0=r.x0*edGeom.ppm,x1=r.x1*edGeom.ppm,w=edGeom.w;
  if(x1-ED.scroll>w-40)ED.scroll=x1-w+60;if(x0-ED.scroll<20)ED.scroll=x0-40;edClamp();drawEditor();}
function edClamp(){if(!edGeom)return;ED.scroll=clamp(ED.scroll,-20,Math.max(-20,edTrack.length*edGeom.ppm-edGeom.w+20));}
function drawEditor(){
  if(!edTrack||$('#editor').hidden)return;const r=edc.getBoundingClientRect();if(!r.width)return;const w=r.width,h=r.height,d=Math.min(2,devicePixelRatio||1);
  if(edc.width!==Math.round(w*d)){edc.width=Math.round(w*d);edc.height=Math.round(h*d);}
  const g=ectx;g.setTransform(d,0,0,d,0,0);const tr=edTrack;
  const span=Math.max(10,tr.maxY-tr.minY+LANE_W+6);const ppm=clamp(Math.min((h-70)/span,w/60),3,9);edGeom={ppm,w,h};edClamp();
  const mid=(tr.maxY+tr.minY)/2,base=h*0.56+mid*ppm;const X=x=>x*ppm-ED.scroll,Y=y=>base-y*ppm;
  const sky=g.createLinearGradient(0,0,0,h);sky.addColorStop(0,'#3b7fd8');sky.addColorStop(1,'#bfe4ff');g.fillStyle=sky;g.fillRect(0,0,w,h);
  // piece columns
  g.font="700 11px 'Exo 2',sans-serif";g.textBaseline='top';
  tr.ranges.forEach((rg,i)=>{const x0=X(rg.x0),x1=X(rg.x1);if(x1<0||x0>w)return;g.fillStyle=i===ED.sel?'rgba(255,178,30,.28)':i%2?'rgba(255,255,255,.08)':'rgba(255,255,255,0)';g.fillRect(x0,0,x1-x0,h);
    if(i===ED.sel){g.strokeStyle='#ffb21e';g.lineWidth=2;g.strokeRect(x0+1,1,x1-x0-2,h-2);}
    const nm=PIECE[rg.c].name,lab=(i+1)+'  '+nm;g.fillStyle=i===ED.sel?'#fff':'rgba(255,255,255,.85)';
    const tw=g.measureText(lab).width;g.fillText(tw<x1-x0-6?lab:String(i+1),x0+4,6);});
  // ground
  const bx=tr.bx,by=tr.by;g.beginPath();g.moveTo(X(bx[0]),h);for(let i=0;i<bx.length;i++)g.lineTo(X(bx[i]),Y(by[i]));g.lineTo(X(bx[bx.length-1]),h);g.closePath();
  const dg=g.createLinearGradient(0,Y(tr.maxY),0,h);dg.addColorStop(0,'#b0713f');dg.addColorStop(1,'#5a3319');g.fillStyle=dg;g.fill();
  g.lineWidth=3;g.strokeStyle='#e8b27a';g.beginPath();for(let i=0;i<bx.length;i++)i?g.lineTo(X(bx[i]),Y(by[i])):g.moveTo(X(bx[i]),Y(by[i]));g.stroke();
  for(const s of tr.segs){if(s.surf!=='mud'&&s.surf!=='boost'&&s.surf!=='kick'&&s.surf!=='ice')continue;g.strokeStyle=s.surf==='ice'?'#dff6ff':s.surf==='mud'?'#4a2a10':s.surf==='boost'?'#26d6f5':'#ff4a3d';g.lineWidth=5;g.beginPath();g.moveTo(X(s.ax),Y(s.ay));g.lineTo(X(s.bx),Y(s.by));g.stroke();}
  for(const hz of tr.hz){g.fillStyle='rgba(60,170,255,.9)';g.fillRect(X(hz.x0+0.4),Y(hz.water),(hz.x1-hz.x0-0.8)*ppm,(hz.water-hz.floor)*ppm);}
  g.lineWidth=4;g.strokeStyle='#dfe6f5';for(const L of tr.loops){g.beginPath();let st=false;for(const s of tr.segs){if(!s.loop||s.gate.id!==L.id)continue;if(!st){g.moveTo(X(s.ax),Y(s.ay));st=true;}g.lineTo(X(s.bx),Y(s.by));}g.stroke();}
  // start / finish
  const flagPole=(x,col,lab)=>{const px=X(x),py=Y(groundAt(x,tr));g.fillStyle='#fff';g.fillRect(px-1,py-34,2,34);g.fillStyle=col;g.fillRect(px+1,py-34,20,12);g.fillStyle='#fff';g.font="700 10px 'Exo 2',sans-serif";g.fillText(lab,px+3,py-20);};
  flagPole(tr.startX,'#39e08a','');flagPole(tr.finishX,'#111','');
  // insert caret
  const cx=X(ED.sel>=0?tr.ranges[ED.sel].x1:tr.ranges.length?tr.ranges[0].x0:tr.finishX);
  g.strokeStyle='#ffb21e';g.lineWidth=3;g.setLineDash([6,5]);g.beginPath();g.moveTo(cx,22);g.lineTo(cx,h-26);g.stroke();g.setLineDash([]);
  g.fillStyle='#ffb21e';g.beginPath();g.arc(cx,h*0.5-40,11,0,TAU);g.fill();g.fillStyle='#1b1405';g.font="800 17px 'Exo 2',sans-serif";g.textAlign='center';g.textBaseline='middle';g.fillText('+',cx,h*0.5-41);g.textAlign='left';
  if(!ED.codes.length){g.fillStyle='rgba(0,0,0,.45)';g.fillRect(0,0,w,h);g.fillStyle='#fff';g.font="800 16px 'Exo 2',sans-serif";g.textAlign='center';g.fillText('Empty track. Tap pieces below to build one.',w/2,h/2);g.textAlign='left';}
}
(function editorUI(){
  const pal=$('#palette');
  PIECES.forEach(p=>{const b=document.createElement('button');b.className='pc';b.dataset.c=p.c;const c=document.createElement('canvas');c.width=240;c.height=104;
    b.appendChild(c);b.insertAdjacentHTML('beforeend',`<b>${p.name}</b><i class="${p.warn?'warn':''}">${p.tag}</i>`);b.onclick=()=>edInsert(p.c);pal.appendChild(b);
    // icon
    const B=new Builder();B.run(2,0);p.b(B);B.h+=p.dh||0;B.run(2,0);const g=c.getContext('2d');let mnY=0,mxY=0;for(const q of B.pts){mnY=Math.min(mnY,q.y);mxY=Math.max(mxY,q.y);}
    const sc=Math.min(224/B.x,70/Math.max(3,mxY-mnY)),ox=8,oy=86-(-mnY)*sc*0+0;const X=x=>ox+x*sc,Y=y=>oy-(y-mnY)*sc;
    g.beginPath();g.moveTo(X(0),104);B.base.forEach(q=>g.lineTo(X(q.x),Y(q.y)));g.lineTo(X(B.x),104);g.closePath();g.fillStyle='#a8683a';g.fill();
    g.lineWidth=4;g.strokeStyle='#e8b27a';g.beginPath();B.base.forEach((q,i)=>i?g.lineTo(X(q.x),Y(q.y)):g.moveTo(X(q.x),Y(q.y)));g.stroke();
    for(let i=0;i<B.attr.length;i++){const a=B.attr[i],q0=B.pts[i],q1=B.pts[i+1];if(a.surf==='loop'){g.strokeStyle='#eef3ff';g.lineWidth=4;}else if(a.surf==='mud'){g.strokeStyle='#4a2a10';g.lineWidth=7;}else if(a.surf==='ice'){g.strokeStyle='#e4f8ff';g.lineWidth=7;}else if(a.surf==='boost'){g.strokeStyle='#26d6f5';g.lineWidth=7;}else if(a.surf==='kick'){g.strokeStyle='#ff4a3d';g.lineWidth=5;}else continue;
      g.beginPath();g.moveTo(X(q0.x),Y(q0.y));g.lineTo(X(q1.x),Y(q1.y));g.stroke();}
    for(const hz of B.hz){g.fillStyle='rgba(60,170,255,.9)';g.fillRect(X(hz.x0+0.4),Y(hz.water),(hz.x1-hz.x0-0.8)*sc,(hz.water-hz.floor)*sc);}
  });
  const sel=$('#tPreset');PRESETS.forEach((p,i)=>{const o=document.createElement('option');o.value=i;o.textContent=p.name;sel.appendChild(o);});
  sel.onchange=()=>{if(sel.value==='')return;ED.codes=PRESETS[+sel.value].codes.split('');ED.sel=ED.codes.length-1;ED.scroll=0;sel.value='';edRefresh();msg('Preset loaded');};
  $('#tRand').onclick=()=>{ED.codes=randomTrack();ED.sel=ED.codes.length-1;ED.scroll=0;edRefresh();Snd.click();};
  $('#tRandL').onclick=()=>{ED.codes=randomTrack(null,34+Math.floor(Math.random()*12));ED.sel=ED.codes.length-1;ED.scroll=0;edRefresh();Snd.click();msg(`Long track: ${ED.codes.length} pieces`);};
  $('#tL').onclick=()=>{const i=ED.sel;if(i<1)return;[ED.codes[i-1],ED.codes[i]]=[ED.codes[i],ED.codes[i-1]];if(!heightsOK(ED.codes)){[ED.codes[i-1],ED.codes[i]]=[ED.codes[i],ED.codes[i-1]];msg('That move would take the track out of bounds.');return;}ED.sel--;edRefresh();edEnsureVisible();};
  $('#tR').onclick=()=>{const i=ED.sel;if(i<0||i>=ED.codes.length-1)return;[ED.codes[i+1],ED.codes[i]]=[ED.codes[i],ED.codes[i+1]];if(!heightsOK(ED.codes)){[ED.codes[i+1],ED.codes[i]]=[ED.codes[i],ED.codes[i+1]];msg('That move would take the track out of bounds.');return;}ED.sel++;edRefresh();edEnsureVisible();};
  $('#tDup').onclick=()=>{if(ED.sel>=0)edInsert(ED.codes[ED.sel]);};
  $('#tDel').onclick=()=>{if(ED.sel<0)return;const n=ED.codes.slice();n.splice(ED.sel,1);if(!heightsOK(n)){msg('Removing that would take the track out of bounds.');return;}ED.codes=n;ED.sel=Math.min(ED.sel,ED.codes.length-1);if(ED.sel<0&&ED.codes.length)ED.sel=0;edRefresh();};
  $('#tClear').onclick=()=>{const b=$('#tClear');if(!ED.clearArm){ED.clearArm=true;b.textContent='Tap again to clear';setTimeout(()=>{ED.clearArm=false;b.textContent='Clear';},2500);return;}ED.clearArm=false;b.textContent='Clear';ED.codes=[];ED.sel=-1;ED.scroll=0;edRefresh();};
  $('#tShare').onclick=async()=>{const url=location.href.split('#')[0]+'#t='+ED.codes.join('')+'&l='+ED.laps;try{await navigator.clipboard.writeText(url);msg('Track link copied. Send it to a friend!');}catch(e){prompt('Copy this link to share your track:',url);}};
  $('#lapSeg').querySelectorAll('button').forEach(x=>x.onclick=()=>{ED.laps=+x.dataset.v;edRefresh();});
  $('#edBack').onclick=()=>setMode('title');
  $('#edRace').onclick=()=>{if(!ED.codes.length){msg('Add some pieces first.');return;}startRace(ED.codes,ED.laps);};
  $('#edWatch').onclick=()=>{if(!ED.codes.length){msg('Add some pieces first.');return;}startRace(ED.codes,ED.laps,true);};
  // canvas drag / tap
  let down=null;
  edc.addEventListener('pointerdown',e=>{down={x:e.clientX,s:ED.scroll,moved:false};edc.setPointerCapture(e.pointerId);});
  edc.addEventListener('pointermove',e=>{if(!down)return;const dx=e.clientX-down.x;if(Math.abs(dx)>6)down.moved=true;if(down.moved){ED.scroll=down.s-dx;edClamp();drawEditor();}});
  edc.addEventListener('pointerup',e=>{if(!down)return;if(!down.moved&&edGeom){const r=edc.getBoundingClientRect();const x=(e.clientX-r.left+ED.scroll)/edGeom.ppm;
    const i=edTrack.ranges.findIndex(q=>x>=q.x0&&x<q.x1);ED.sel=i>=0?i:(x<edTrack.startX+6?-1:ED.codes.length-1);Snd.click();edRefresh();}down=null;});
  edc.addEventListener('wheel',e=>{e.preventDefault();ED.scroll+=(Math.abs(e.deltaX)>Math.abs(e.deltaY)?e.deltaX:e.deltaY);edClamp();drawEditor();},{passive:false});
})();

/* ---------- results / pause buttons ---------- */
const redo=()=>S.tour!=null?startTour(S.tour):startRace(S.current.codes,S.current.laps,S.current.spec);$('#rAgain').onclick=redo;$('#rNext').onclick=()=>startTour(S.tour+1);$('#bTour').onclick=()=>{drawTour();setMode('tour');Snd.click();};$('#tourBack').onclick=()=>setMode('title');$('#tourList').onclick=e=>{const b=e.target.closest('.ev');if(b&&!b.disabled)startTour(+b.dataset.i);};
$('#rEdit').onclick=()=>{ED.codes=S.current.codes.slice();ED.laps=S.current.laps;ED.sel=ED.codes.length-1;setMode('editor');edRefresh();};
$('#rNew').onclick=()=>startRace(randomTrack(),S.current.laps,S.current.spec);
$('#rMenu').onclick=()=>setMode('title');
$('#bPause').onclick=()=>togglePause();
$('#pResume').onclick=()=>togglePause();
$('#pRestart').onclick=redo;
$('#pEdit').onclick=()=>$('#rEdit').onclick();
$('#pMenu').onclick=()=>setMode('title');
$('#bMusic').onclick=()=>{const on=Snd.toggleMusic();$('#bMusic').style.opacity=on?1:.45;msg(on?'Music on':'Music off');};
$('#bMusic').style.opacity=Snd.isMusic()?1:.45;
function specCycle(d){const W=S.world;if(!W||!watching(W))return;const rk=W.rk||rankBikes(W);if(d===0){W.follow=null;msg('Following the leader');return;}
  const cur=focusBike(W);let i=rk.indexOf(cur)+d;i=clamp(i,0,rk.length-1);W.follow=W.bikes.indexOf(rk[i]);Snd.click();}
$('#spSkip').onclick=()=>{if(S.world&&S.mode==='race')showResults(S.world);};
$('#spPrev').onclick=()=>specCycle(-1);$('#spNext').onclick=()=>specCycle(1);$('#spLead').onclick=()=>specCycle(0);
function reviewTargets(W){return W.bikes.filter(b=>b.fin==null).map(posX).sort((a,b)=>a-b);}
function enterReview(x){const W=S.world;if(!W)return;W.free={x:x==null?W.cam.x:x,z:0.75};if(x!=null)W.cam.x=x;setMode('review');updReview();}
function updReview(){const W=S.world;if(!W||!W.free)return;const n=W.bikes.filter(b=>b.fin==null).length,tr=W.tr;
  const at=W.free.x>tr.finishX?'Finish area':W.free.x<tr.startX?'Start':`${Math.round(W.free.x-tr.startX)} m of ${Math.round(tr.finishX-tr.startX)} m`;
  $('#rvInfo').textContent=at+' · '+(n?`${n} rider${n>1?'s':''} didn't finish`:'every rider finished')+' · drag to scroll · wheel or pinch to zoom';
  $('#rvPrev').disabled=$('#rvNext').disabled=!n;}
function reviewJump(d){const W=S.world;if(!W||!W.free)return;const t=reviewTargets(W);if(!t.length)return;const cx=W.free.x;
  let x=d>0?t.find(v=>v>cx+1):t.slice().reverse().find(v=>v<cx-1);if(x==null)x=d>0?t[0]:t[t.length-1];W.free.x=x;Snd.click();updReview();}
$('#rReview').onclick=()=>{const W=S.world;const t=W?reviewTargets(W):[];enterReview(t.length?t[t.length-1]:W.tr.startX+5);};
$('#rvBack').onclick=()=>{if(S.world)S.world.free=null;setMode('results');};
$('#rvStart').onclick=()=>{S.world.free.x=S.world.tr.startX;updReview();};
$('#rvEnd').onclick=()=>{S.world.free.x=S.world.tr.finishX+POD_X-4;updReview();};
$('#rvPrev').onclick=()=>reviewJump(-1);$('#rvNext').onclick=()=>reviewJump(1);
function fitZ(){const W=S.world;return Math.min(0.35,VW*0.92/((W.tr.length+6)*Math.min(VH/14,VW/20)));}
function reviewZoom(f){const W=S.world;if(!W||!W.free)return;W.free.z=clamp(W.free.z*f,fitZ(),2.6);updReview();}
function reviewFit(){const W=S.world;if(!W||!W.free)return;W.free.z=fitZ();W.free.x=W.tr.length/2-(VW*0.14)/(Math.min(VH/14,VW/20)*W.free.z);updReview();}
$('#rvIn').onclick=()=>reviewZoom(1.3);$('#rvOut').onclick=()=>reviewZoom(1/1.3);$('#rvFit').onclick=()=>reviewFit();
(function reviewDrag(){const P=new Map();let pinch=null;
  cv.addEventListener('pointerdown',e=>{if(S.mode!=='review')return;cv.setPointerCapture(e.pointerId);P.set(e.pointerId,{x:e.clientX,y:e.clientY});
    if(P.size===2){const q=[...P.values()];pinch={d:Math.hypot(q[0].x-q[1].x,q[0].y-q[1].y),z:S.world.free.z};}});
  cv.addEventListener('pointermove',e=>{const pt=P.get(e.pointerId);if(!pt||S.mode!=='review')return;const W=S.world,dx=e.clientX-pt.x;pt.x=e.clientX;pt.y=e.clientY;
    if(P.size>=2&&pinch){const q=[...P.values()];const d=Math.hypot(q[0].x-q[1].x,q[0].y-q[1].y);W.free.z=clamp(pinch.z*d/pinch.d,fitZ(),2.6);}
    else{W.free.x-=dx/W.cam.s;W.cam.x=W.free.x;}updReview();});
  ['pointerup','pointercancel'].forEach(t=>cv.addEventListener(t,e=>{P.delete(e.pointerId);if(P.size<2)pinch=null;}));
  cv.addEventListener('wheel',e=>{if(S.mode!=='review')return;e.preventDefault();const W=S.world;
    if(Math.abs(e.deltaX)>Math.abs(e.deltaY)){W.free.x+=e.deltaX/W.cam.s;updReview();}
    else reviewZoom(Math.exp(-e.deltaY*(e.ctrlKey?0.01:0.0018)));},{passive:false});})();
function togglePause(){if(S.mode==='race')setMode('pause');else if(S.mode==='pause')setMode('race');}

/* ---------- input ---------- */
const gasSrc=new Set();let gasDownT=-1e9,gasUpT=-1e9;S.pump=false;
function gasReset(){gasSrc.clear();S.pump=false;S.K.gas=0;const g=document.querySelector('.tbtn.gas');if(g)g.classList.remove('on','turbo');}
function setGas(src,on){const was=gasSrc.size>0;if(on)gasSrc.add(src);else gasSrc.delete(src);const now=performance.now(),is=gasSrc.size>0;
  if(is&&!was){if(now-gasUpT<320&&S.mode==='race'){S.pump=true;Snd.boost();}gasDownT=now;}
  else if(!is&&was){S.pump=false;gasUpT=now;}
  S.K.gas=is?1:0;const g=document.querySelector('.tbtn.gas');if(g){g.classList.toggle('on',is);g.classList.toggle('turbo',S.pump);}}
const KEYMAP={ArrowUp:'gas',KeyW:'gas',Space:'gas',KeyJ:'gas',ArrowLeft:'back',KeyA:'back',ArrowRight:'fwd',KeyD:'fwd',ShiftLeft:'turbo',ShiftRight:'turbo',KeyK:'turbo',KeyX:'turbo'};
addEventListener('keydown',e=>{
  unlock();const k=KEYMAP[e.code];
  if(S.mode==='race'&&S.world&&watching(S.world)){if(e.code==='ArrowLeft'||e.code==='KeyA'){specCycle(-1);e.preventDefault();}else if(e.code==='ArrowRight'||e.code==='KeyD'){specCycle(1);e.preventDefault();}else if(e.code==='KeyL'||e.code==='ArrowUp'){specCycle(0);e.preventDefault();}}
  else if((S.mode==='race'||S.mode==='review')&&k){if(k==='gas'){if(!e.repeat)setGas(e.code,1);}else S.K[k]=1;e.preventDefault();}
  if(S.mode==='review'&&(e.code==='Escape'||e.code==='Enter')){$('#rvBack').onclick();e.preventDefault();return;}
  if(S.mode==='review'&&(e.code==='PageDown'||e.code==='KeyN'))reviewJump(1);
  if(S.mode==='review'&&(e.code==='PageUp'||e.code==='KeyB'))reviewJump(-1);
  if(S.mode==='review'&&(e.key==='+'||e.key==='='))reviewZoom(1.3);
  if(S.mode==='review'&&(e.key==='-'||e.key==='_'))reviewZoom(1/1.3);
  if(S.mode==='review'&&e.key==='0')reviewFit();
  if(e.code==='Escape'||e.code==='KeyP'){if(S.mode==='race'||S.mode==='pause'){togglePause();e.preventDefault();}}
  if(e.code==='KeyR'&&(S.mode==='race'||S.mode==='pause'||S.mode==='results')&&S.current)startRace(S.current.codes,S.current.laps,S.current.spec);
  if(e.code==='Enter'&&S.mode==='results'&&!e.repeat&&performance.now()-(S.resT||0)>400)startRace(S.current.codes,S.current.laps,S.current.spec);
});
addEventListener('keyup',e=>{const k=KEYMAP[e.code];if(k==='gas')setGas(e.code,0);else if(k)S.K[k]=0;});
addEventListener('blur',()=>{S.K={gas:0,turbo:0,back:0,fwd:0};gasReset();});
document.querySelectorAll('.tbtn').forEach(btn=>{const k=btn.dataset.k;const on=v=>{if(k==='gas'){setGas('touch',v);return;}S.K[k]=v;btn.classList.toggle('on',!!v);};
  btn.addEventListener('pointerdown',e=>{e.preventDefault();try{btn.setPointerCapture(e.pointerId);}catch(err){}on(1);unlock();});
  ['pointerup','pointercancel','lostpointercapture'].forEach(t=>btn.addEventListener(t,()=>on(0)));
  btn.addEventListener('contextmenu',e=>e.preventDefault());});
addEventListener('touchstart',()=>{if(!isTouch){isTouch=true;if(S.mode==='race')setMode('race');}},{passive:true});
let unlocked=false;function unlock(){if(unlocked)return;unlocked=true;Snd.start();Snd.setRace(S.mode==='race');}
addEventListener('pointerdown',unlock);
document.addEventListener('visibilitychange',()=>{const c=Snd.ctx();if(!c)return;if(document.hidden){c.suspend();if(S.mode==='race')togglePause();}else c.resume();});

/* ---------- main loop ---------- */
const STEP=1/60;let last=performance.now(),acc=0;
function frame(now){
  requestAnimationFrame(frame);const dt=Math.min(0.1,(now-last)/1000);last=now;
  let W=null;
  if(S.mode==='title'||S.mode==='tour'){if(!S.demo)newDemo();W=S.demo;}
  else if(S.mode==='race'||S.mode==='pause'||S.mode==='results'||S.mode==='review')W=S.world;
  if(W){
    if(S.mode!=='pause'){acc+=dt;let n=0;while(acc>=STEP&&n<5){stepWorld(W,STEP);acc-=STEP;n++;}if(n>=5)acc=0;}
    if(S.mode==='review'&&W.free){const d=(S.K.fwd?1:0)-(S.K.back?1:0);if(d){W.free.x+=d*dt*32/Math.max(0.15,W.free.z);updReview();}}
    updateCam(W,dt);const fb=focusBike(W);view.render(W,{dt:S.mode==='pause'?0:dt,focus:fb,mine:W.player&&fb===W.player,mark:(W.player||W.spec)&&W.bikes.length>1&&S.mode!=='title'&&S.mode!=='tour',review:S.mode==='review',title:W===S.demo,rank:b=>(W.rk||rankBikes(W)).indexOf(b)+1});
    if(W===S.world&&S.mode==='race'){updHud(W);
      const alive=W.bikes.filter(b=>!b.out),win=alive.find(b=>b.fin!=null);
      const over=W.phase!=='count'&&(alive.every(b=>b.fin!=null)||(watching(W)?(win&&W.raceT-win.fin>9):(W.phase==='done'&&W.doneT>7)));
      W.endT=over?W.endT+dt:0;if(W.endT>2.2)showResults(W);}
    if(W===S.demo){const lead=rankBikes(W)[0];if(lead.fin!=null&&W.raceT-lead.fin>4)newDemo();}
    // engine audio
    if(Snd.ctx()){
      if(W===S.world&&S.mode==='race'){const p=focusBike(W);const ais=W.bikes.filter(b=>b!==p);let nb=ais[0],bd=1e9;for(const b of ais){const d=Math.abs(posX(b)-posX(p));if(d<bd){bd=d;nb=b;}}
        const alive=p.state==='ride';Snd.engines([p.rpm,alive&&p.in.gas&&p.over<=0?1:0,alive?0.15:0.03,alive&&p.in.turbo&&p.in.gas,0],[nb.rpm,nb.in.gas?1:0,clamp(0.085-bd*0.005,0,0.085),false,clamp((posX(nb)-posX(p))/14,-1,1)]);}
      else Snd.engines([0.1,0,0,false,0],[0.1,0,0,false,0]);
    }
  }
  else if(S.mode==='editor'){if(Snd.ctx())Snd.engines([0.1,0,0,false,0],[0.1,0,0,false,0]);}
}
addEventListener('resize',resize);
resize();

/* ---------- boot: shared-track link ---------- */
(function boot(){const m=location.hash.match(/t=([A-Z]+)(?:&l=(\d))?/);if(m){const codes=m[1].split('').filter(c=>PIECE[c]).slice(0,MAX_PIECES);if(codes.length&&heightsOK(codes)){ED.codes=codes;ED.sel=codes.length-1;ED.laps=clamp(+(m[2]||2),1,3);$('#bShared').hidden=false;}}})();
if(document.fonts&&document.fonts.ready)document.fonts.ready.then(()=>{if(S.mode==='editor')drawEditor();});
requestAnimationFrame(frame);

/* ---------- test hooks ---------- */
window.__CB={PIECES:PIECES.map(p=>p.c).join(''),PRESETS,buildTrack,heightsOK,randomTrack,
  bench(codes,laps,diff,n,maxT){const W=makeWorld(codes.split(''),laps||1,{ais:pickAIs('xx',n||4),diff,fx:false,bench:true});let t=0;
    while(t<(maxT||240)){stepWorld(W,STEP);t+=STEP;if(W.bikes[0].fin!=null&&W.bikes.filter(b=>b.fin!=null).length>=Math.min(3,W.bikes.length))break;}
    const rk=rankBikes(W);return {rank:rk.indexOf(W.bikes[0])+1,crashes:W.bikes[0].crashes,aiCrashes:W.bikes.slice(1).reduce((a,b)=>a+b.crashes,0)/(W.bikes.length-1)};},
  perf(n,frames){const W=makeWorld('FKTWDFOB'.split(''),1,{ais:pickAIs('xx',n),diff:1});W.count=0;const t0=performance.now();for(let i=0;i<frames;i++)stepWorld(W,STEP);return (performance.now()-t0)/frames;},
  sim(codes,laps,maxT,diff,hard){laps=laps||1;const W=makeWorld(codes.split(''),laps||1,{ais:['ca','us','fr','jp'],diff:diff==null?1:diff,fx:false,hard:!!hard});
    let t=0;while(t<(maxT||240)){stepWorld(W,STEP);t+=STEP;if(W.bikes.every(b=>b.fin!=null||b.out))break;}
    const bad=W.bikes.some(b=>!Number.isFinite(b.c.x+b.c.y));
    return {len:Math.round(W.tr.finishX-W.tr.startX),t:+t.toFixed(2),bad,bikes:W.bikes.map(b=>({out:!!b.out,fin:b.fin&&+b.fin.toFixed(2),x:Math.round(posX(b)),crashes:b.crashes,respawns:b.respawns,flips:b.flips,maxKmh:Math.round(b.maxSp*3.6)}))};},
  trace(codes,T,i,diff,laps){const W=makeWorld(codes.split(''),laps||1,{ais:['ca','us','fr','jp'],diff:diff==null?1:diff,fx:false});const b=W.bikes[i||0],out=[];let t=0,n=0;
    while(t<T){stepWorld(W,STEP);t+=STEP;if(n++%6===0)out.push([+t.toFixed(2),+b.c.x.toFixed(2),+b.c.y.toFixed(2),+b.c.a.toFixed(2),b.state,+b.c.vx.toFixed(1),b.w[0].gt,b.w[1].gt,b.crashes,+(b.w[0].av*-PH.R).toFixed(1),b.in.lean.toFixed?+b.in.lean.toFixed(2):b.in.lean]);}return out;},
  state:()=>S, keys:(k,v)=>{S.K[k]=v;}, world:()=>S.world};
{const g=document.getElementById('gfxBtn');g.textContent=LITE?'Graphics: Lite':'Graphics: HD';g.onclick=()=>{setLite(!LITE);location.reload();};const Q=new URLSearchParams(location.search);if(Q.get('race')==='1')startRace((Q.get('track')||'FKTPOFBDF').split('').filter(c=>PIECE[c]),+(Q.get('laps')||1));if(Q.get('bot')==='1')S.bot=true;}
})();
