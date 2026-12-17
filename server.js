const http=require('http'),fs=require('fs'),crypto=require('crypto');
const players=new Map(),items=[];
let next=Date.now()+50000,logs=[];
const names=['헤스페리데스','블루밍부케','오데썽','프레쉬커런트','블루드포맨','롬브로단로'];
const types=['시트러스','플로럴','시트러스','프루티','우디','그린'];
const damage=[25,30,35,40,45,50];

const quiz=[
['향수의 영어 이름은?',['Perfume','Paper','Water'],0],
['처음 느껴지는 향은?',['베이스 노트','탑 노트','미들 노트'],1],
['잔향에 해당하는 것은?',['탑 노트','베이스 노트','첫 향'],1],
['시트러스 계열의 대표적인 향은?',['레몬','나무','바닐라'],0],
['향수 체험 시 피부 자극을 줄이려면?',['눈 주변에 뿌리기','상처에 뿌리기','옷에 소량 뿌리기'],2],
['향수의 중간 향은?',['미들 노트','탑 노트','베이스 노트'],0],
['향수 시향에 사용하는 종이는?',['시향지','신문지','도화지'],0]
];

function spawn(p){
 Object.assign(p,{
 x:80+Math.random()*1040,
 y:300,hp:100,dead:false,item:null,
 cd:0,shield:Date.now()+3000,vy:0
 });
}

function state(p){
 return {
 players:[...players.values()].map(
 ({id,name,slot,x,y,hp,dead,item,shield})=>
 ({id,name,slot,x,y,hp,dead,item,shield})),
 items,next,logs,me:p.id,cd:p.cd,
 quiz:p.dead?p.q.map(i=>quiz[i].slice(0,2)):null,
 death:p.death,now:Date.now()
 };
}

function reply(r,o,status=200){
 r.writeHead(status,{
 'Content-Type':'application/json',
 'Cache-Control':'no-store'
 });
 r.end(JSON.stringify(o));
}

setInterval(()=>{
 let now=Date.now();
 for(const [id,p] of players){
 if(now-p.seen>30000){
 players.delete(id);continue;
 }
 if(!p.dead){
 p.vy+=.65;
 p.y=Math.min(300,p.y+p.vy);
 if(p.y===300)p.vy=0;
 }
 }
 if(now>=next){
 for(let i=0;i<6;i++)
 items.push({
 id:crypto.randomUUID(),
 x:70+Math.random()*1060,k:i
 });
 while(items.length>18)items.shift();
 next=now+50000;
 }
},50);

http.createServer(async(req,res)=>{
 if(req.url==='/'){
 res.writeHead(200,{
 'Content-Type':'text/html; charset=utf-8'
 });
 return res.end(fs.readFileSync(
 __dirname+'/public/index.html'));
 }
 if(req.url!='/api'||req.method!=='POST'){
 res.writeHead(404);return res.end();
 }

 try{
 let raw='';
 for await(const c of req){
 raw+=c;
 if(raw.length>10000)
 return reply(res,{error:'요청 오류'},400);
 }

 let a=JSON.parse(raw),p=players.get(a.token);

 if(a.action==='join'&&!p){
 if(players.size>=30)
 return reply(res,{error:'서버 정원 30명 초과'},409);

 let slot=Array.from({length:30},(_,i)=>i)
 .find(i=>![...players.values()].some(p=>p.slot===i));

 p={
 id:crypto.randomUUID(),slot,
 name:String(a.name||'조향사').slice(0,12),
 seen:Date.now()
 };
 spawn(p);
 players.set(p.id,p);
 }

 if(!p)return reply(res,{error:'다시 접속해주세요'},401);

 let now=Date.now();
 p.seen=now;

 if(!p.dead){
 if(a.action==='move'&&now-(p.moveAt||0)>=65){
 p.moveAt=now;
 p.x=Math.max(25,Math.min(1175,
 p.x+Math.sign(Number(a.dir)||0)*13));
 if(a.jump&&p.y===300)p.vy=-12;
 }

 if(a.action==='pickup'&&p.item===null){
 let i=items.findIndex(i=>
 Math.abs(i.x-p.x)<55&&p.y>250);
 if(i>=0)p.item=items.splice(i,1)[0].k;
 }

 if(a.action==='attack'||a.action==='use'){
 let special=a.action==='use',k=p.item;

 if((special&&k!==null)||(!special&&now>=p.cd)){
 let t=[...players.values()].filter(t=>
 t!==p&&!t.dead&&t.shield<=now&&
 Math.hypot(t.x-p.x,t.y-p.y)<(special?170:110))
 .sort((a,b)=>Math.abs(a.x-p.x)-Math.abs(b.x-p.x))[0];

 if(t){
 if(special)p.item=null;
 else p.cd=now+5000;

 let d=special?damage[k]:10;
 t.hp=Math.max(0,t.hp-d);
 logs.push(`${p.name} → ${t.name} −${d} HP`);

 if(!t.hp){
 t.dead=true;
 t.death=`${special?types[k]+' 향 ('+names[k]+')':'기본 향수'}의 향기를 맞고 쓰러지게 되었습니다.`;
 t.q=Array.from({length:7},(_,i)=>i)
 .sort(()=>Math.random()-.5).slice(0,5);
 logs.push(t.name+'님이 '+t.death);
 }
 }
 }
 }
 }else if(a.action==='revive'&&
 Array.isArray(a.answers)&&a.answers.length===5&&
 now-(p.quizAt||0)>1500){

 p.quizAt=now;
 let score=p.q.filter((q,i)=>
 quiz[q][2]===a.answers[i]).length;

 if(score>=3){
 spawn(p);
 logs.push(p.name+'님 부활!');
 }else{
 p.q=Array.from({length:7},(_,i)=>i)
 .sort(()=>Math.random()-.5).slice(0,5);
 p.death=`${score}/5 정답 · 다시 도전하세요!`;
 }
 }

 logs=logs.slice(-5);
 reply(res,state(p));

 }catch(e){
 reply(res,{error:'요청 오류'},400);
 }
}).listen(process.env.PORT||3000,'0.0.0.0');
