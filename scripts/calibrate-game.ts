// Calibration check: simulates N games between random-strength squads and prints win rates by gold lead (5 to 30 min), first blood/tower/drake/herald/Baron/Elder/inhibitor, Soul, tower leads, and win rate against the draft odds.
// Run: npx tsx scripts/calibrate-game.ts 2000   (targets: the Worlds tables in Roster-Mania-Roadmap.md decision 11)
const SD=(g:number)=>{const r=(n:number)=>{const x=Math.sin(n*12.9898+g*78.233)*43758.5453;return x-Math.floor(x)};return (r(1)+r(2)+r(3)+r(4)-2)*Number(process.env.SDV||9)};
import { generateMatch, teamGold } from '../src/engine/matchSim';
import { seededRng } from '../src/engine/rng';
import { ROLES } from '../src/types/run';
const mk=(n:string)=>({players:ROLES.map((r)=>({role:r,handle:n+r,rating:80,playerId:n+r,year:2020})) as never,champions:Object.fromEntries(ROLES.map((r)=>[r,'Ahri'])) as never});
const N=Number(process.argv[2]||1500);
const T=[300,600,900,1200,1500,1800]; const TH=[0.001,1000,2000,3000,5000];
const gs:Record<string,[number,number]>={}; const add=(k:string,w:boolean)=>{(gs[k]??=[0,0]); gs[k][1]++; if(w)gs[k][0]++;};
let len=[0,0,0]; let wins=0; const cb:Record<string,[number,number,number]>={};
for(let g=0;g<N;g++){
 const m=generateMatch({blue:mk("b"),red:mk("r")} as never,SD(g),seededRng(g*13+5)); const W=m.winner; const ev=m.events;

 const sd=SD(g); const pr=1/(1+Math.exp(-sd/8)); const bk=Math.abs(sd)<4?'0-4':Math.abs(sd)<9?'4-9':Math.abs(sd)<14?'9-14':'14+'; const fav=sd>=0?'blue':'red'; const pf=sd>=0?pr:1-pr; (cb[bk]??=[0,0,0]); cb[bk][0]++; cb[bk][1]+=pf; cb[bk][2]+=(W===fav?1:0);
 len[m.durationSec<1800?0:m.durationSec<=2400?1:2]++;
 for(const t of T){ if(m.durationSec<t+30) continue; const d=teamGold(m as never,'blue',t)-teamGold(m as never,'red',t); const lead=Math.abs(d); const ls=d>0?'blue':'red'; for(const th of TH) if(lead>=th) add(`gold@${t/60} >=${th<1?'any':th}`,ls===W); }
 const first=(k:string,f?:(e:any)=>boolean)=>ev.find((e:any)=>e.kind===k&&e.side&&(!f||f(e)));
 const fb=first('firstblood'); if(fb) add('firstBlood',fb.side===W);
 const ft=first('tower'); if(ft) add('firstTower',ft.side===W);
 const fd=first('dragon'); if(fd) add('firstDrake',fd.side===W);
 const fh=first('herald'); if(fh) add('firstHerald',fh.side===W);
 const fb2=first('baron'); if(fb2) add('firstBaron',fb2.side===W);
 const fe=first('elder'); if(fe) add('firstElder',fe.side===W);
 const fi=first('inhibitor'); if(fi) add('firstInhib',fi.side===W);
 const gr={blue:0,red:0} as any; ev.forEach((e:any)=>{if(e.kind==='grubs'&&e.side)gr[e.side]++;}); if(gr.blue!==gr.red) add('grubsMajority',(gr.blue>gr.red?'blue':'red')===W);
 const dr={blue:0,red:0} as any; let soul:any=null; ev.forEach((e:any)=>{if(e.kind==='dragon'&&e.side){dr[e.side]++; if(dr[e.side]===4&&!soul)soul=e.side;}}); if(soul) add('soul',soul===W);
 // tower diff at 15m
 const tw={blue:0,red:0} as any; ev.forEach((e:any)=>{if(e.kind==='tower'&&e.side&&e.t<=900)tw[e.side]++;}); const td=Math.abs(tw.blue-tw.red); const tl=tw.blue>tw.red?'blue':'red'; if(td>=1) add('tower+1@15',tl===W); if(td>=3) add('tower+3@15',tl===W);
 const tw2={blue:0,red:0} as any; ev.forEach((e:any)=>{if(e.kind==='tower'&&e.side&&e.t<=1500)tw2[e.side]++;}); if(Math.abs(tw2.blue-tw2.red)>=5) add('tower+5@25',(tw2.blue>tw2.red?'blue':'red')===W);
 const ih={blue:0,red:0} as any; ev.forEach((e:any)=>{if(e.kind==='inhibitor'&&e.side)ih[e.side]++;}); if(Math.max(ih.blue,ih.red)>=2) add('2+inhibs',(ih.blue>ih.red?'blue':'red')===W);
}
const keys=Object.keys(gs).sort(); const out:Record<string,string>={};
for(const k of keys) out[k]=`${(100*gs[k][0]/gs[k][1]).toFixed(0)}% (n=${gs[k][1]})`;
const cal:Record<string,string>={}; for(const k in cb) cal[k]=`pred ${(100*cb[k][1]/cb[k][0]).toFixed(1)} actual ${(100*cb[k][2]/cb[k][0]).toFixed(1)} n=${cb[k][0]}`;
console.log(JSON.stringify({cal,len:len.map(x=>(100*x/N).toFixed(0)),out},null,1));
