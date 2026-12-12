const express=require('express'),http=require('http'),path=require('path'),fs=require('fs'),{WebSocketServer}=require('ws');
const app=express();
// Файлы ищем в public/ и рядом с server.js (плоская загрузка). Отдаём только разрешённые.
const DIRS=[path.join(__dirname,'public'),__dirname];
const ALLOW=['index.html','sw.js','manifest.webmanifest','icon-192.png','icon-512.png'];
const find=f=>{for(const d of DIRS){const p=path.join(d,f);if(fs.existsSync(p))return p}};
app.get(['/','/:f'],(q,r,n)=>{const f=q.params.f||'index.html';if(!ALLOW.includes(f))return n();const p=find(f);if(!p)return n();r.sendFile(p)});
app.get('/healthz',(q,r)=>r.send('ok'));
app.use((q,r)=>r.status(404).send('Файл не найден. Файлы: '+ALLOW.map(f=>f+(find(f)?' ✓':' ✗')).join(', ')));
console.log('Файлы:',ALLOW.map(f=>f+(find(f)?' ok':' MISSING')).join(', '));
const srv=http.createServer(app),wss=new WebSocketServer({server:srv,path:'/ws'});

// ===== гео-утилиты =====
const rad=x=>x*Math.PI/180;
const hav=(a,b)=>{const R=6371000,dl=rad(b.lat-a.lat),dn=rad(b.lon-a.lon),s=Math.sin(dl/2)**2+Math.cos(rad(a.lat))*Math.cos(rad(b.lat))*Math.sin(dn/2)**2;return 2*R*Math.asin(Math.sqrt(s))};
const brg=(a,b)=>{const y=Math.sin(rad(b.lon-a.lon))*Math.cos(rad(b.lat)),x=Math.cos(rad(a.lat))*Math.sin(rad(b.lat))-Math.sin(rad(a.lat))*Math.cos(rad(b.lat))*Math.cos(rad(b.lon-a.lon));return(Math.atan2(y,x)*180/Math.PI+360)%360};
const angd=(a,b)=>((a-b+540)%360)-180;
const ok=p=>p&&p.lat!=null&&Date.now()-p.at<15000;

// ===== оружие и урон (сервер — главный) =====
const W={pistol:{d:25,cd:300,rng:60},smg:{d:14,cd:90,rng:60},rifle:{d:22,cd:120,rng:120},shotgun:{d:45,cd:700,rng:25},sniper:{d:90,cd:1300,rng:250}};
const MULT={head:2.5,body:1,arm:.8,leg:.6};
const rooms={};let uid=1,iid=1;
const send=(w,o)=>w.readyState===1&&w.send(JSON.stringify(o));
const bc=(r,o)=>{for(const p of r.players.values())send(p.ws,o)};
const pick=a=>a[Math.floor(Math.random()*a.length)];
function spawnItem(r,type){const o=r.origin,dLa=(Math.random()*140-70)/111320,dLo=(Math.random()*140-70)/(111320*Math.cos(rad(o.lat)));
  const it={id:iid++,type,lat:o.lat+dLa,lon:o.lon+dLo,h:Math.random()<.35?1.6:0};
  if(type==='coin')it.val=25;else it.w=pick(['smg','smg','smg','shotgun','shotgun','rifle','rifle','sniper']);
  r.items.push(it)}
wss.on('connection',ws=>{
  const me={id:uid++,ws,name:'Игрок',hp:100,lat:null,lon:null,acc:50,hd:0,at:0,team:0,room:null,kills:0,deaths:0,last:0,dead:false};
  ws.isAlive=true;ws.on('pong',()=>ws.isAlive=true);
  ws.on('message',d=>{let m;try{m=JSON.parse(d)}catch{return}
    if(m.t==='create'||m.t==='join'){
      const c=m.t==='create'?Math.random().toString(36).slice(2,8).toUpperCase():String(m.code||'').toUpperCase();
      if(m.t==='create')rooms[c]={players:new Map(),items:[],origin:null};
      const r=rooms[c];if(!r)return send(ws,{t:'err',msg:'Комната не найдена'});
      if(r.players.size>=10)return send(ws,{t:'err',msg:'Комната полна'});
      me.name=String(m.name||'Игрок').slice(0,16);me.room=c;me.team=r.players.size%2;r.players.set(me.id,me);
      send(ws,{t:'joined',code:c,id:me.id,team:me.team});return}
    const r=rooms[me.room];if(!r)return;
    if(m.t==='pos'){const la=+m.lat,lo=+m.lon;if(!(Math.abs(la)<=90&&Math.abs(lo)<=180))return;
      me.lat=la;me.lon=lo;me.acc=Math.min(200,+m.acc||50);me.hd=+m.hd||0;me.at=Date.now();
      if(!r.origin){r.origin={lat:la,lon:lo};for(let i=0;i<10;i++)spawnItem(r,'coin');for(let i=0;i<4;i++)spawnItem(r,'weapon')}}
    if(m.t==='pick'){const i=r.items.findIndex(x=>x.id===m.id);if(i<0||!ok(me))return;const it=r.items[i];
      if(hav(me,it)>Math.min(40,15+me.acc/2))return;r.items.splice(i,1);
      bc(r,{t:'picked',id:it.id,by:me.id,type:it.type,w:it.w,val:it.val});
      setTimeout(()=>{if(rooms[me.room]===r)spawnItem(r,it.type)},45000)}
    if(m.t==='hit'&&!me.dead){const w=W[m.w],tg=r.players.get(m.target),now=Date.now();
      if(!w||!tg||tg.dead||tg.team===me.team||!MULT[m.part]||now-me.last<w.cd*.7)return;
      if(!ok(me)||!ok(tg))return;
      const dist=hav(me,tg),slack=Math.min(60,me.acc/2+tg.acc/2);
      if(dist>w.rng+slack)return;                                   // дальность
      if(dist>12){const tol=Math.min(60,Math.max(25,Math.atan2(me.acc+tg.acc,dist)*57.3));
        if(Math.abs(angd(brg(me,tg),+m.hd||me.hd))>tol)return}      // направление взгляда
      me.last=now;const dm=Math.round(w.d*MULT[m.part]);tg.hp-=dm;
      bc(r,{t:'dmg',target:tg.id,by:me.id,part:m.part,dm,hp:Math.max(0,tg.hp)});
      if(tg.hp<=0){tg.dead=true;tg.deaths++;me.kills++;bc(r,{t:'kill',by:me.id,target:tg.id,part:m.part,name:me.name,tname:tg.name});
        setTimeout(()=>{tg.hp=100;tg.dead=false;bc(r,{t:'spawn',id:tg.id})},4000)}}
    if(m.t==='shot')bc(r,{t:'shot',id:me.id});
  });
  ws.on('close',()=>{const r=rooms[me.room];if(!r)return;r.players.delete(me.id);bc(r,{t:'left',id:me.id});if(!r.players.size)delete rooms[me.room]});
});
setInterval(()=>{for(const r of Object.values(rooms))bc(r,{t:'state',
  p:[...r.players.values()].map(p=>({id:p.id,n:p.name,tm:p.team,lat:p.lat,lon:p.lon,acc:p.acc,hd:p.hd,hp:p.hp,k:p.kills,d:p.deaths})),
  it:r.items})},500);
setInterval(()=>wss.clients.forEach(w=>{if(!w.isAlive)return w.terminate();w.isAlive=false;w.ping()}),30000);
srv.listen(process.env.PORT||3000,()=>console.log('ESA server up'));
