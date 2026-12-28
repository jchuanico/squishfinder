/* Trivia 2032: builds the questions. Country questions come from the flag data, the rest from trivia-bank.js. */
import { BANK } from "./trivia-bank.js";
let rand=Math.random;export function seed(a){rand=a==null?Math.random:function(){a|=0;a=a+0x6D2B79F5|0;let t=Math.imul(a^a>>>15,1|a);t=t+Math.imul(t^t>>>7,61|t)^t;return((t^t>>>14)>>>0)/4294967296;};}
export const rnd=n=>Math.floor(rand()*n);
export const shuffle=a=>{for(let i=a.length-1;i>0;i--){const j=rnd(i+1);[a[i],a[j]]=[a[j],a[i]];}return a;};
const FD=window.TRIVIA_DATA.flags;
const BY=Object.fromEntries(FD.countries.map(c=>[c.c,c]));
const CONTINENTS=['Africa','Asia','Europe','North America','South America','Oceania'];
const TIER_MAX={3:1,4:2,5:3,6:3,7:4,8:5};
const MIX={3:{id:45,pick:25,cont:12,cur:18},4:{id:42,pick:23,cont:10,cur:25},5:{id:38,pick:20,cont:8,cur:27,cap:7},
           6:{id:36,pick:20,cont:5,cur:28,cap:11},7:{id:34,pick:20,cur:31,cap:15},8:{id:34,pick:20,cur:31,cap:15}};
function mates(code){const s=new Set();for(const g of FD.lookalike)if(g.includes(code))for(const k of g)if(k!==code)s.add(k);return [...s];}
function pickWeighted(obj){const tot=Object.values(obj).reduce((a,b)=>a+b,0);let r=rand()*tot;for(const k in obj){r-=obj[k];if(r<=0)return k;}return Object.keys(obj)[0];}
function chooseCountry(pool,used,grade){
  const tm=TIER_MAX[grade];const cand=pool.filter(c=>!used.has(c.c));if(!cand.length)return null;
  const w=cand.map(c=>grade<=3?1:c.t===tm?3:c.t===tm-1?2:1);const tot=w.reduce((a,b)=>a+b,0);let r=rand()*tot;
  for(let i=0;i<cand.length;i++){r-=w[i];if(r<=0)return cand[i];}return cand[cand.length-1];
}
function distractors(ans,grade,n){
  const tm=TIER_MAX[grade],m=mates(ans.c).filter(k=>BY[k]&&BY[k].t<=Math.min(5,tm+1));
  const out=[];
  const hard=grade>=8?2:grade>=6?1:0;
  shuffle(m);for(let i=0;i<hard&&i<m.length;i++)out.push(BY[m[i]]);
  const avoid=new Set([ans.c,...out.map(o=>o.c)]);if(grade<=5)for(const k of mates(ans.c))avoid.add(k);
  const pool=shuffle(FD.countries.filter(c=>c.t<=Math.max(tm,grade<=3?2:tm)&&!avoid.has(c.c)));
  // younger grades: prefer answers from other continents so the choice isn't a coin-flip between neighbours
  if(grade<=4)pool.sort((a,b)=>(a.ct===ans.ct)-(b.ct===ans.ct));
  while(out.length<n&&pool.length)out.push(pool.shift());
  return out;
}
function explainCountry(c){return {code:c.c,title:c.n,text:c.f,chips:[c.cap&&('Capital: '+c.cap),'Continent: '+c.ct].filter(Boolean)};}
function makeFlagQuestion(type,c,grade){
  if(type==='id'){const d=distractors(c,grade,3);const opts=shuffle([c,...d]);
    return {type,prompt:'Which country does this flag belong to?',img:c.c,choices:opts.map(o=>({label:o.n,code:o.c})),answer:opts.indexOf(c),
      ansLabel:c.n,ansCode:c.c,ex:explainCountry(c),tag:'Flag match'};}
  if(type==='pick'){const d=distractors(c,grade,3);const opts=shuffle([c,...d]);
    return {type,prompt:`Which of these is the flag of ${c.n}?`,img:null,flagChoices:true,choices:opts.map(o=>({label:o.n,code:o.c,flagOnly:true})),answer:opts.indexOf(c),
      ansLabel:c.n,ansCode:c.c,ex:explainCountry(c),tag:'Find the flag'};}
  if(type==='cont'){const others=shuffle(CONTINENTS.filter(k=>k!==c.ct)).slice(0,3);const opts=shuffle([c.ct,...others]);
    return {type,prompt:'This flag belongs to a country on which continent?',img:c.c,choices:opts.map(o=>({label:o})),answer:opts.indexOf(c.ct),
      ansLabel:`${c.n} · ${c.ct}`,ansCode:c.c,ex:explainCountry(c),tag:'Continents'};}
  if(type==='cap'){
    const pool=shuffle(FD.countries.filter(o=>o.c!==c.c&&o.cap&&o.t<=5));pool.sort((a,b)=>(b.ct===c.ct)-(a.ct===c.ct));
    const opts=shuffle([c.cap,...pool.slice(0,3).map(o=>o.cap)]);
    return {type,prompt:'What is the capital city of the country with this flag?',img:c.c,choices:opts.map(o=>({label:o})),answer:opts.indexOf(c.cap),
      ansLabel:`${c.cap}, ${c.n}`,ansCode:c.c,ex:explainCountry(c),tag:'Flags & capitals'};}
}
function makeCurated(q){
  const ord=shuffle([0,1,2,3]);const code=q.img||q.after;const c=code&&BY[code];
  return {type:'cur',prompt:q.q,img:q.img||null,choices:ord.map(i=>({label:q.c[i]})),answer:ord.indexOf(q.a),ansLabel:q.c[q.a],ansCode:code||null,
    ex:{code:code||null,title:c?c.n:null,text:q.why,chips:c?[c.cap&&('Capital: '+c.cap),'Continent: '+c.ct].filter(Boolean):[]},tag:'Flag facts'};
}
function genFlags(grade,n){
  const tm=TIER_MAX[grade];const pool=FD.countries.filter(c=>c.t<=tm||(grade===3&&c.t===2&&rand()<.25));
  const cur=shuffle(FD.curated.filter(q=>q.g<=grade&&q.g>=grade-3));
  const used=new Set(),qs=[];let ci=0;
  let guard=0;
  while(qs.length<n&&guard++<500){
    let type=pickWeighted(MIX[grade]);
    if(type==='cur'){if(ci<cur.length){const q=cur[ci++];const k=q.img||q.after;if(k&&used.has(k))continue;if(k)used.add(k);qs.push(makeCurated(q));continue;}type='id';}
    const c=chooseCountry(type==='cap'?pool.filter(x=>x.cap):type==='cont'?pool.filter(x=>!x.tc):pool,used,grade);if(!c)break;
    used.add(c.c);qs.push(makeFlagQuestion(type,c,grade));
  }
  return qs;
}


/* capitals, both ways round */
function genCapitals(grade,n){const tm=TIER_MAX[grade],pool=FD.countries.filter(c=>c.cap&&c.t<=tm&&c.cap!==c.n),used=new Set(),qs=[];while(qs.length<n){const c=chooseCountry(pool,used,grade);if(!c)break;used.add(c.c);const near=shuffle(FD.countries.filter(o=>o.c!==c.c&&o.cap&&o.t<=Math.max(2,tm)));near.sort((a,b)=>(grade>=6?1:-1)*((b.ct===c.ct)-(a.ct===c.ct)));const D=near.slice(0,3),o=shuffle([c,...D]);
  if(rand()<.55)qs.push({type:'cap2',prompt:`What is the capital of ${c.n}?`,img:null,choices:o.map(x=>({label:x.cap})),answer:o.indexOf(c),ansLabel:`${c.cap}, ${c.n}`,ansCode:c.c,ex:explainCountry(c),tag:'Capitals'});
  else qs.push({type:'cap3',prompt:`${c.cap} is the capital of which country?`,img:null,choices:o.map(x=>({label:x.n,code:x.c})),answer:o.indexOf(c),ansLabel:c.n,ansCode:c.c,ex:explainCountry(c),tag:'Capitals'});}return qs;}
const genBank=(id,tag)=>(grade,n)=>shuffle(BANK[id].slice()).sort((a,b)=>Math.max(0,Math.abs(a.g-grade)-1)-Math.max(0,Math.abs(b.g-grade)-1)).slice(0,n).map(q=>{const o=shuffle([0,1,2,3]);return {type:'bank',prompt:q.q,img:null,choices:o.map(i=>({label:q.c[i]})),answer:o.indexOf(0),ansLabel:q.c[0],ansCode:null,ex:{code:null,title:null,text:q.w,chips:[]},tag};});
export const SUBJECTS=[{id:'mix',name:'Mix of everything'},{id:'flags',name:'Country flags',gen:genFlags},{id:'capitals',name:'World capitals',gen:genCapitals},{id:'animals',name:'Amazing animals',gen:genBank('animals','Animals')},{id:'space',name:'Space',gen:genBank('space','Space')},{id:'body',name:'Human body',gen:genBank('body','Human body')}];
export function generate(id,grade,n){const real=SUBJECTS.filter(s=>s.gen);let qs=[];if(id==='mix'){const per={};for(let i=0;i<n;i++){const s=real[(i+rnd(5))%5];per[s.id]=(per[s.id]||0)+1;}for(const k in per)qs=qs.concat(real.find(s=>s.id===k).gen(grade,per[k]).map(q=>Object.assign(q,{sub:k})));return shuffle(qs);}return real.find(s=>s.id===id).gen(grade,n).map(q=>Object.assign(q,{sub:id}));}
export { FD, BY };
