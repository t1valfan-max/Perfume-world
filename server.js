const http = require('http');
const fs = require('fs');
const crypto = require('crypto');

const players = new Map();
const items = [];
let effects = [];
let logs = [];
let next = Date.now() + 60000;

const W = 1600, H = 1000;

const perfumes = [
 {name:'헤스페리데스',type:'시트러스',damage:25,color:'#ffe36b'},
 {name:'블루밍부케',type:'플로럴',damage:30,color:'#ff9dcc'},
 {name:'오데썽',type:'시트러스',damage:35,color:'#ffa65c'},
 {name:'프레쉬커런트',type:'프루티',damage:40,color:'#b795ff'},
 {name:'블루드포맨',type:'우디',damage:45,color:'#78c9ff'},
 {name:'롬브로단로',type:'그린',damage:50,color:'#91ed83'}
];

const quiz = [
 ['향수의 영어 이름은?',['Perfume','Paper','Water'],0],
 ['가장 먼저 느껴지는 향은?',['베이스 노트','탑 노트','미들 노트'],1],
 ['잔향에 해당하는 것은?',['탑 노트','베이스 노트','첫 향'],1],
 ['시트러스 계열의 대표적인 향은?',['레몬','나무','바닐라'],0],
 ['체험 중 피부 자극을 줄이려면?',['눈 주변에 뿌리기','상처에 뿌리기','옷에 소량 뿌리기'],2],
 ['향수의 중간 향은?',['미들 노트','탑 노트','베이스 노트'],0],
 ['향수 시향에 사용하는 종이는?',['시향지','신문지','도화지'],0],
 ['플로럴 계열은 어떤 향인가요?',['꽃 향','바다 향','나무 향'],0],
 ['우디 계열은 어떤 향인가요?',['과일 향','나무 향','꽃 향'],1],
 ['향수는 어디에 보관하는 것이 좋을까요?',['직사광선 아래','서늘하고 어두운 곳','뜨거운 곳'],1]
];

function randomPosition(){
 return {
  x:70+Math.random()*(W-140),
  y:70+Math.random()*(H-140)
 };
}

function addLog(text){
 logs.push({text,time:Date.now()});
 logs=logs.slice(-8);
}

function effect(data){
 effects.push({
  ...data,
  id:crypto.randomUUID(),
  time:Date.now()
 });
}

function newQuiz(){
 const q=quiz.map((_,i)=>i);
 for(let i=q.length-1;i>0;i--){
  const j=Math.floor(Math.random()*(i+1));
  [q[i],q[j]]=[q[j],q[i]];
 }
 return q.slice(0,5);
}

function spawn(p){
 Object.assign(p,{
  ...randomPosition(),
  hp:100,
  dead:false,
  item:null,
  cd:0,
  dx:0,
  dy:1,
  hitAt:0,
  shield:Date.now()+3000,
  moveAt:Date.now(),
  death:'',
  q:[]
 });
}

function state(p){
 return {
  me:p.id,
  now:Date.now(),
  next,
  cd:p.cd,
  players:[...players.values()].map(v=>({
   id:v.id,name:v.name,slot:v.slot,
   x:v.x,y:v.y,hp:v.hp,
   dead:v.dead,item:v.item,
   dx:v.dx,dy:v.dy,
   shield:v.shield,hitAt:v.hitAt
  })),
  items,
  effects,
  logs,
  perfumes,
  quiz:p.dead?p.q.map(i=>quiz[i].slice(0,2)):null,
  death:p.death
 };
}

function reply(res,data,status=200){
 res.writeHead(status,{
  'Content-Type':'application/json; charset=utf-8',
  'Cache-Control':'no-store'
 });
 res.end(JSON.stringify(data));
}

setInterval(()=>{
 const now=Date.now();

 for(const [token,p] of players){
  if(now-p.seen>30000)players.delete(token);
 }

 effects=effects.filter(e=>now-e.time<1800);

 if(now>=next){
  if(players.size>0){
   const k=Math.floor(Math.random()*6);

   items.push({
    id:crypto.randomUUID(),
    ...randomPosition(),k
   });

   while(items.length>20)items.shift();

   addLog('새로운 향수 아이템이 등장했습니다!');
  }
  next=now+60000;
 }
},50);

function attack(p,special){
 const now=Date.now();

 if(special&&p.item===null)return;
 if(!special&&now<p.cd)return;

 const k=special?p.item:-1;
 const data=special?perfumes[k]:{
  name:'기본 향수',
  type:'기본',
  damage:10,
  color:'#f0f8ff'
 };

 const range=special?180:125;

 if(special)p.item=null;
 else p.cd=now+5000;

 const target=[...players.values()]
 .filter(t=>
  t!==p&&!t.dead&&t.shield<=now&&
  Math.hypot(t.x-p.x,t.y-p.y)<=range
 )
 .sort((a,b)=>
  Math.hypot(a.x-p.x,a.y-p.y)-
  Math.hypot(b.x-p.x,b.y-p.y)
 )[0];

 let dx=p.dx,dy=p.dy;

 if(target){
  const dist=Math.hypot(target.x-p.x,target.y-p.y)||1;
  dx=(target.x-p.x)/dist;
  dy=(target.y-p.y)/dist;
 }

 effect({
  kind:'spray',x:p.x,y:p.y,
  dx,dy,range,k,
  color:data.color
 });

 if(!target)return;

 target.hp=Math.max(0,target.hp-data.damage);
 target.hitAt=now;

 effect({
  kind:'hit',
  target:target.id,
  x:target.x,y:target.y,
  damage:data.damage
 });

 addLog(`${p.name} → ${target.name} -${data.damage} HP`);

 if(target.hp===0){
  target.dead=true;
  target.item=null;
  target.q=newQuiz();

  target.death=special
   ?`${data.type} 향의 향기를 맞고 쓰러지게 되었습니다.`
   :'기본 향수의 향기를 맞고 쓰러지게 되었습니다.';

  addLog(`${target.name}님이 ${data.name}에 쓰러졌습니다.`);
 }
}

const html=fs.readFileSync(__dirname+'/public/index.html');

http.createServer(async(req,res)=>{
 if(req.url==='/'&&req.method==='GET'){
  res.writeHead(200,{
   'Content-Type':'text/html; charset=utf-8'
  });
  return res.end(html);
 }

 if(req.url!=='/api'||req.method!=='POST'){
  res.writeHead(404);
  return res.end();
 }

 try{
  let raw='';

  for await(const chunk of req){
   raw+=chunk;
   if(raw.length>12000)
    return reply(res,{error:'잘못된 요청'},400);
  }

  const a=JSON.parse(raw);
  let p=players.get(a.token);

  if(a.action==='join'&&!p){
   if(players.size>=30)
    return reply(res,{error:'서버 정원 30명이 가득 찼습니다.'},409);

   const slot=Array.from({length:30},(_,i)=>i)
    .find(i=>![...players.values()].some(v=>v.slot===i));

   const token=crypto.randomUUID();

   p={
    id:crypto.randomUUID(),
    token,
    slot,
    name:String(a.name||'조향사').trim().slice(0,12)||'조향사',
    seen:Date.now()
   };

   spawn(p);

   if(players.size===0){
    items.length=0;
    effects=[];
    logs=[];
    next=Date.now()+60000;
   }

   players.set(token,p);
   addLog(p.name+'님이 입장했습니다.');

   return reply(res,{...state(p),token});
  }

  if(!p)return reply(res,{error:'다시 접속해주세요.'},401);

  const now=Date.now();
  p.seen=now;

  if(!p.dead){
   if(a.action==='move'){
    let dx=Number(a.dx)||0;
    let dy=Number(a.dy)||0;

    if(!Number.isFinite(dx))dx=0;
    if(!Number.isFinite(dy))dy=0;

    const length=Math.hypot(dx,dy);
    const dt=Math.min(0.12,Math.max(0,(now-p.moveAt)/1000));

    p.moveAt=now;

    if(length>0){
     dx/=Math.max(1,length);
     dy/=Math.max(1,length);

     p.x=Math.max(25,Math.min(W-25,p.x+dx*190*dt));
     p.y=Math.max(25,Math.min(H-25,p.y+dy*190*dt));

     p.dx=dx;
     p.dy=dy;
    }
   }

   if(a.action==='pickup'&&p.item===null){
    const i=items.findIndex(v=>
     Math.hypot(v.x-p.x,v.y-p.y)<55
    );

    if(i>=0){
     p.item=items.splice(i,1)[0].k;
     addLog(p.name+'님이 '+perfumes[p.item].name+' 획득!');
    }
   }

   if(a.action==='attack')attack(p,false);
   if(a.action==='use')attack(p,true);

  }else if(a.action==='revive'&&
   Array.isArray(a.answers)&&a.answers.length===5&&
   now-(p.quizAt||0)>1000){

   p.quizAt=now;

   const score=p.q.filter((q,i)=>
    quiz[q][2]===a.answers[i]
   ).length;

   if(score>=3){
    spawn(p);
    addLog(p.name+'님이 부활했습니다!');
   }else{
    p.q=newQuiz();
    p.death=`${score}/5 정답! 다시 도전해주세요.`;
   }
  }

  reply(res,state(p));

 }catch(e){
  reply(res,{error:'요청 처리 오류'},400);
 }

}).listen(process.env.PORT||3000,'0.0.0.0',()=>{
 console.log('PERFUME WORLD V2.0 server started');
});
