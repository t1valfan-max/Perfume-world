const http = require('http');
// V4.3 GRAPHIC UPDATE
const originalCreateServer = require('http').createServer;

require('http').createServer = function(handler) {
 return originalCreateServer.call(this, async (req, res) => {
  const pathname = new URL(
   req.url, 'http://localhost'
  ).pathname;

  const assets = [
   '/characters.png',
   '/map.png',
   '/perfumes.png',
   '/effects.png'
  ];

  if (req.method === 'GET' && assets.includes(pathname)) {
   require('fs').readFile(
    __dirname + '/public' + pathname,
    (err, data) => {
     if (err) {
      res.writeHead(404);
      return res.end('Image not found');
     }

     res.writeHead(200, {
      'Content-Type': 'image/png',
      'Cache-Control': 'no-cache'
     });

     res.end(data);
    }
   );
   return;
  }

  req.url = pathname;
  return handler(req, res);
 });
};

// 기존 서버 코드 유지const http = require('http');
const fs = require('fs');
const crypto = require('crypto');

const rooms = new Map();
const sessions = new Map();

const MAX_ROOM = 7;
const MAX_TOTAL = 28;
const MAX_ROOMS = 4;

const W = 1600;
const H = 1000;

const perfumes = [
 {name:'헤스페리데스',damage:25,color:'#ffe36b'},
 {name:'블루밍부케',damage:30,color:'#ff9dcc'},
 {name:'오데썽',damage:35,color:'#ffa65c'},
 {name:'프레쉬커런트',damage:40,color:'#b795ff'},
 {name:'블루드포맨',damage:45,color:'#78c9ff'},
 {name:'롬브로단로',damage:50,color:'#91ed83'}
];

const quiz = [
 ['가장 먼저 느껴지는 향은?',['탑 노트','미들 노트','베이스 노트'],0],
 ['잔향에 해당하는 것은?',['탑 노트','베이스 노트','미들 노트'],1],
 ['시트러스 계열의 대표적인 향은?',['레몬','나무','바닐라'],0],
 ['플로럴 계열은 어떤 향인가요?',['나무','꽃','바다'],1],
 ['향수 시향에 사용하는 종이는?',['신문지','도화지','시향지'],2],
 ['향수의 영어 이름은?',['Paper','Perfume','Water'],1],
 ['우디 계열은 어떤 향인가요?',['나무','꽃','과일'],0],
 ['향수의 중간 향은?',['탑 노트','미들 노트','베이스 노트'],1],
 ['향수 보관에 적절한 장소는?',['직사광선 아래','서늘하고 어두운 곳','뜨거운 곳'],1],
 ['시트러스 계열에 가까운 과일은?',['오렌지','포도','바나나'],0]
];

function position(){
 return {
  x:70+Math.random()*(W-140),
  y:70+Math.random()*(H-140)
 };
}

function spawn(p){
 Object.assign(p,{
  ...position(),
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

function makeCode(){
 let code;
 do{
  code=String(crypto.randomInt(100000,1000000));
 }while(rooms.has(code));
 return code;
}

function newQuiz(){
 const ids=quiz.map((_,i)=>i);

 for(let i=ids.length-1;i>0;i--){
  const j=crypto.randomInt(i+1);
  [ids[i],ids[j]]=[ids[j],ids[i]];
 }

 return ids.slice(0,5);
}

function log(r,text){
 r.logs.push({
  text,
  time:Date.now()
 });

 r.logs=r.logs.slice(-8);
}

function effect(r,data){
 r.effects.push({
  ...data,
  id:crypto.randomUUID(),
  time:Date.now()
 });
}

// 방 나가기 및 방 삭제
function leave(p){
 const r=rooms.get(p.room);

 sessions.delete(p.token);

 if(!r)return;

 // 방장이 나가면 방 전체 삭제
 if(r.host===p.id){

  for(const v of r.players.values()){
   sessions.delete(v.token);
  }

  r.players.clear();
  r.items=[];
  r.effects=[];
  r.logs=[];

  rooms.delete(r.code);

  console.log('방 삭제:',r.code);

  return;
 }

 // 일반 참가자 퇴장
 r.players.delete(p.id);

 if(!r.players.size){
  rooms.delete(r.code);
  return;
 }

 log(r,p.name+'님이 퇴장했습니다.');
}

function state(r,p){
 return {
  me:p.id,
  code:r.code,
  host:r.host,
  phase:r.phase,
  now:Date.now(),
  next:r.next,
  cd:p.cd,

  players:[...r.players.values()].map(v=>({
   id:v.id,
   name:v.name,
   slot:v.slot,
   x:v.x,
   y:v.y,
   hp:v.hp,
   dead:v.dead,
   item:v.item,
   dx:v.dx,
   dy:v.dy,
   shield:v.shield,
   hitAt:v.hitAt
  })),

  items:r.items,
  effects:r.effects,
  logs:r.logs,
  perfumes,

  quiz:p.dead
   ?p.q.map(i=>quiz[i].slice(0,2))
   :null,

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

// 연결 상태 및 아이템 생성 관리
setInterval(()=>{
 const now=Date.now();

 // 30초 이상 연결이 없으면 퇴장 처리
 for(const p of sessions.values()){
  if(now-p.seen>30000){
   leave(p);
  }
 }

 for(const r of rooms.values()){

  r.effects=r.effects.filter(
   e=>now-e.time<1800
  );

  if(r.phase!=='playing')continue;

  // 60초마다 랜덤 향수 1개 생성
  if(now>=r.next){

   r.items.push({
    id:crypto.randomUUID(),
    ...position(),
    k:crypto.randomInt(6)
   });

   while(r.items.length>20){
    r.items.shift();
   }

   r.next=now+60000;

   log(r,'새로운 향수 아이템이 등장했습니다!');
  }
 }

},100);

// 공격 시스템
function attack(r,p,special){
 const now=Date.now();

 if(special&&p.item===null)return;
 if(!special&&now<p.cd)return;

 const k=special?p.item:-1;

 const data=special?perfumes[k]:{
  name:'기본 향수',
  damage:10,
  color:'#effaff'
 };

 const range=special?180:125;

 if(special){
  p.item=null;
 }else{
  p.cd=now+5000;
 }

 const target=[...r.players.values()]

 .filter(t=>
  t!==p&&
  !t.dead&&
  t.shield<=now&&
  Math.hypot(t.x-p.x,t.y-p.y)<=range
 )

 .sort((a,b)=>
  Math.hypot(a.x-p.x,a.y-p.y)-
  Math.hypot(b.x-p.x,b.y-p.y)
 )[0];

 let dx=p.dx;
 let dy=p.dy;

 if(target){
  const d=Math.hypot(
   target.x-p.x,
   target.y-p.y
  )||1;

  dx=(target.x-p.x)/d;
  dy=(target.y-p.y)/d;
 }

 effect(r,{
  kind:'spray',
  x:p.x,
  y:p.y,
  dx,
  dy,
  range,
  k,
  color:data.color
 });

 if(!target)return;

 target.hp=Math.max(
  0,target.hp-data.damage
 );

 target.hitAt=now;

 effect(r,{
  kind:'hit',
  x:target.x,
  y:target.y,
  damage:data.damage
 });

 if(target.hp===0){

  target.dead=true;
  target.item=null;
  target.q=newQuiz();

  target.death=
   data.name+
   '의 향기를 맞고 쓰러지게 되었습니다.';

  log(r,target.name+'님이 쓰러졌습니다.');
 }
}

const html=fs.readFileSync(
 __dirname+'/public/index.html'
);

// 웹 서버
http.createServer(async(req,res)=>{

 if(req.url==='/'&&req.method==='GET'){

  res.writeHead(200,{
   'Content-Type':'text/html; charset=utf-8',
   'Cache-Control':'no-store'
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

   if(raw.length>12000){
    return reply(res,{
     error:'잘못된 요청'
    },400);
   }
  }

  const a=JSON.parse(raw);

  let p=sessions.get(a.token);

  // 방 만들기 및 입장
  if(a.action==='create'||a.action==='join'){

   if(p){
    return reply(res,{
     error:'이미 방에 입장했습니다.'
    },400);
   }

   // 최대 방 4개 제한
   if(a.action==='create'&&rooms.size>=MAX_ROOMS){
    return reply(res,{
     error:'최대 4개의 방만 만들 수 있습니다.'
    },409);
   }

   // 전체 서버 최대 28명 제한
   if(sessions.size>=MAX_TOTAL){
    return reply(res,{
     error:'서버 정원 28명이 가득 찼습니다.'
    },409);
   }

   let r;

   if(a.action==='create'){

    const code=makeCode();

    r={
     code,
     host:null,
     phase:'waiting',
     players:new Map(),
     items:[],
     effects:[],
     logs:[],
     next:0
    };

    rooms.set(code,r);

    console.log(
     '방 생성:',code,
     '현재 방:',rooms.size+'/4'
    );

   }else{

    r=rooms.get(
     String(a.code||'').trim()
    );

    if(!r){
     return reply(res,{
      error:'존재하지 않거나 삭제된 방입니다.'
     },404);
    }

    if(r.phase!=='waiting'){
     return reply(res,{
      error:'이미 게임이 시작되었습니다.'
     },409);
    }

    if(r.players.size>=MAX_ROOM){
     return reply(res,{
      error:'방 정원 7명이 가득 찼습니다.'
     },409);
    }
   }

   const slot=Array.from(
    {length:MAX_ROOM},(_,i)=>i
   ).find(i=>
    ![...r.players.values()]
    .some(v=>v.slot===i)
   );

   p={
    id:crypto.randomUUID(),
    token:crypto.randomUUID(),

    name:String(a.name||'조향사')
     .trim().slice(0,12)||'조향사',

    slot,
    room:r.code,
    seen:Date.now()
   };

   spawn(p);

   r.players.set(p.id,p);
   sessions.set(p.token,p);

   if(!r.host){
    r.host=p.id;
   }

   log(r,p.name+'님이 입장했습니다.');

   return reply(res,{
    ...state(r,p),
    token:p.token
   });
  }

  // 삭제된 방 참가자는 시작 화면으로 이동
  if(!p){
   return reply(res,{
    error:'방이 삭제되었거나 연결이 종료되었습니다.'
   },401);
  }

  const r=rooms.get(p.room);

  if(!r){
   sessions.delete(p.token);

   return reply(res,{
    error:'방장이 퇴장하여 방이 삭제되었습니다.'
   },401);
  }

  const now=Date.now();

  p.seen=now;

  // 방 나가기
  if(a.action==='leave'){
   leave(p);
   return reply(res,{left:true});
  }

  // 게임 시작
  if(a.action==='start'){

   if(r.host!==p.id){
    return reply(res,{
     error:'방장만 시작할 수 있습니다.'
    },403);
   }

   if(r.phase!=='waiting'){
    return reply(res,{
     error:'이미 시작된 게임입니다.'
    },409);
   }

   if(r.players.size<2){
    return reply(res,{
     error:'최소 2명이 필요합니다.'
    },400);
   }

   r.phase='playing';
   r.next=now+60000;

   for(const v of r.players.values()){
    spawn(v);
   }

   log(r,'게임이 시작되었습니다!');
  }

  // 전투 진행
  if(r.phase==='playing'){

   if(!p.dead){

    // 이동
    if(a.action==='move'){

     let dx=Number(a.dx)||0;
     let dy=Number(a.dy)||0;

     if(!Number.isFinite(dx))dx=0;
     if(!Number.isFinite(dy))dy=0;

     const len=Math.max(
      1,Math.hypot(dx,dy)
     );

     dx/=len;
     dy/=len;

     const dt=Math.min(
      .12,
      Math.max(0,(now-p.moveAt)/1000)
     );

     p.moveAt=now;

     p.x=Math.max(
      25,
      Math.min(W-25,p.x+dx*190*dt)
     );

     p.y=Math.max(
      25,
      Math.min(H-25,p.y+dy*190*dt)
     );

     if(dx||dy){
      p.dx=dx;
      p.dy=dy;
     }
    }

    // 기본 공격
    if(a.action==='attack'){
     attack(r,p,false);
    }

    // 특수 향수 사용
    if(a.action==='use'){
     attack(r,p,true);
    }

    // 향수 아이템 획득
    if(a.action==='pickup'&&p.item===null){

     const i=r.items.findIndex(v=>
      Math.hypot(v.x-p.x,v.y-p.y)<55
     );

     if(i>=0){

      p.item=r.items.splice(i,1)[0].k;

      log(
       r,
       p.name+'님이 '+
       perfumes[p.item].name+
       ' 획득!'
      );
     }
    }

   // 부활 퀴즈
   }else if(
    a.action==='revive'&&
    Array.isArray(a.answers)&&
    a.answers.length===5&&
    now-(p.quizAt||0)>1000
   ){

    p.quizAt=now;

    const score=p.q.filter(
     (q,i)=>quiz[q][2]===a.answers[i]
    ).length;

    if(score>=3){

     spawn(p);

     log(r,p.name+'님이 부활했습니다!');

    }else{

     p.q=newQuiz();

     p.death=
      score+'/5 정답! 다시 도전하세요.';
    }
   }
  }

  reply(res,state(r,p));

 }catch(e){

  console.error(e);

  reply(res,{
   error:'서버 요청 처리 오류'
  },400);
 }

}).listen(
 process.env.PORT||3000,
 '0.0.0.0',
 ()=>{

  console.log('==============================');
  console.log('PERFUME WORLD V3.1 STARTED');
  console.log('최대 방: 4개');
  console.log('방당 최대 인원: 7명');
  console.log('전체 최대 인원: 28명');
  console.log('방장 퇴장 시 방 자동 삭제');
  console.log('PORT:',process.env.PORT||3000);
  console.log('==============================');

 }
);
