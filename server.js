const express=require('express'),http=require('http'),{WebSocketServer}=require('ws');
const path=require('path'),fs=require('fs');
const app=express();
// Файлы ищем и в public/, и рядом с server.js (на случай плоской загрузки в GitHub). Отдаём только разрешённые.
const DIRS=[path.join(__dirname,'public'),__dirname];
const ALLOW=['index.html','sw.js','manifest.webmanifest','icon-192.png','icon-512.png'];
const find=f=>{for(const d of DIRS){const p=path.join(d,f);if(fs.existsSync(p))return p}};
app.get(['/','/:f'],(req,res,next)=>{const f=req.params.f||'index.html';if(!ALLOW.includes(f))return next();const p=find(f);if(!p)return next();res.sendFile(p)});
app.get('/healthz',(q,r)=>r.send('ok'));
app.use((q,r)=>r.status(404).send('Файл не найден. Файлы на сервере: '+ALLOW.map(f=>f+(find(f)?' ✓':' ✗')).join(', ')));
console.log('Файлы:',ALLOW.map(f=>f+(find(f)?' ok':' MISSING')).join(', '));
const srv=http.createServer(app),wss=new WebSocketServer({server:srv,path:'/ws'});
const rooms={};let uid=1;
const send=(w,o)=>w.readyState===1&&w.send(JSON.stringify(o));
const bc=(r,o)=>{for(const p of r.players.values())send(p.ws,o)};
const MULT={head:2.5,body:1,arm:.8,leg:.6};
wss.on('connection',ws=>{
  const me={id:uid++,ws,name:'Игрок',hp:100,x:0,y:0,z:0,ry:0,team:0,room:null,kills:0,deaths:0,last:0,dead:false};
  ws.isAlive=true;ws.on('pong',()=>ws.isAlive=true);
  ws.on('message',d=>{let m;try{m=JSON.parse(d)}catch{return}
    if(m.t==='create'||m.t==='join'){
      const c=m.t==='create'?Math.random().toString(36).slice(2,8).toUpperCase():String(m.code||'').toUpperCase();
      if(m.t==='create')rooms[c]={players:new Map()};
      const r=rooms[c];if(!r)return send(ws,{t:'err',msg:'Комната не найдена'});
      if(r.players.size>=10)return send(ws,{t:'err',msg:'Комната полна'});
      me.name=String(m.name||'Игрок').slice(0,16);me.room=c;me.team=r.players.size%2;
      me.x=(Math.random()-.5)*16;me.z=(Math.random()-.5)*16;r.players.set(me.id,me);
      send(ws,{t:'joined',code:c,id:me.id,team:me.team});return}
    const r=rooms[me.room];if(!r)return;
    if(m.t==='pos'&&!me.dead){me.x=+m.x||0;me.z=+m.z||0;me.ry=+m.ry||0}
    if(m.t==='hit'&&!me.dead){const tg=r.players.get(m.target),now=Date.now();
      if(!tg||tg.dead||tg.team===me.team||now-me.last<80||!MULT[m.part])return;
      if(Math.hypot(tg.x-me.x,tg.z-me.z)>80)return; // антиобман: дальность
      me.last=now;const dm=Math.round(22*MULT[m.part]);tg.hp-=dm;
      bc(r,{t:'dmg',target:tg.id,by:me.id,part:m.part,dm,hp:Math.max(0,tg.hp)});
      if(tg.hp<=0){tg.dead=true;tg.deaths++;me.kills++;bc(r,{t:'kill',by:me.id,target:tg.id,part:m.part});
        setTimeout(()=>{tg.hp=100;tg.dead=false;tg.x=(Math.random()-.5)*16;tg.z=(Math.random()-.5)*16;bc(r,{t:'spawn',id:tg.id,x:tg.x,z:tg.z})},3000)}}
    if(m.t==='shot')bc(r,{t:'shot',id:me.id});
  });
  ws.on('close',()=>{const r=rooms[me.room];if(!r)return;r.players.delete(me.id);bc(r,{t:'left',id:me.id});if(!r.players.size)delete rooms[me.room]});
});
setInterval(()=>{for(const r of Object.values(rooms))bc(r,{t:'state',p:[...r.players.values()].map(p=>({id:p.id,n:p.name,tm:p.team,x:p.x,z:p.z,ry:p.ry,hp:p.hp,k:p.kills,d:p.deaths}))})},50);
setInterval(()=>wss.clients.forEach(w=>{if(!w.isAlive)return w.terminate();w.isAlive=false;w.ping()}),30000);
srv.listen(process.env.PORT||3000,()=>console.log('ESA server up'));
