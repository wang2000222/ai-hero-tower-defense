// Standalone movement review with the actual game assets, no server or game saves.
const fs=require('node:fs');
const res='assets/resources/';
const clips=JSON.parse(fs.readFileSync(res+'enemies/animations.json')).enemies;
const names='杂兵 蜘蛛 盾兵 弓箭手 萨满 巨人 野狼 狼骑 毒蛛 祭司 爆破手 刺客 投石手 巨魔 禁卫 暴君'.split(' ');
const ids=['goblin-grunt','swift-spider','shield-goblin','forest-3','goblin-shaman','goblin-giant',...names.slice(6).map((_,i)=>'forest-'+(i+6))];
const bank={};
const actors=ids.map((id,i)=>{
 const unit=clips.find(e=>e.id===id);
 const {frames,stride}=unit.clips.move;
 const idle=unit.clips.idle.frames[0].sprite;
 for(const key of [idle,...frames.map(f=>f.sprite)])bank[key]??=fs.readFileSync(res+key).toString('base64');
 return {name:names[i],frames,stride:stride??(i?74:92),idle};
});
function show(units,bank){
 const $=s=>document.getElementById(s);
 const images={};
 for(const [key,data] of Object.entries(bank)){
  const im=new Image();im.src='data:image/png;base64,'+data;images[key]=im;
 }
 const board=$('board'),ctx=board.getContext('2d');
 let active=6,running=true,elapsed=0,previous=0,current=0,offset=0;
 const controls=units.map((a,i)=>{
  const b=document.createElement('button');b.textContent=a.name;
  $('roster').appendChild(b);b.onclick=()=>choose(i);
  return b;
 });
 function choose(i){
  active=i;elapsed=current=offset=0;
  controls.forEach((b,k)=>b.classList.toggle('on',i===k));
  $('scrub').max=units[i].frames.length-1;
  $('unit').textContent=units[i].name;
  $('badge').textContent=(i<2?'原有动作':'分关节动作')+'  /  '+units[i].frames.length+' 帧';
 }
 function pause(value){running=!value;$('play').textContent=running?'暂停':'播放';}
 $('play').onclick=()=>pause(running);
 function set(n){
  pause(true);const a=units[active];
  current=(n+a.frames.length)%a.frames.length;
  elapsed=current/a.frames.length;
 }
 $('prev').onclick=()=>set(current-1);$('next').onclick=()=>set(current+1);
 $('scrub').oninput=e=>set(+e.target.value);
 $('direction').onclick=()=>{$('direction').textContent=$('direction').textContent==='向左'?'向右':'向左';};
 function sprite(c,u,index,x,y,scale,mirror){
  const f=u.frames[index],im=images[f.sprite];
  if(!im.complete||!im.naturalWidth)return;
  c.save();c.translate(x,y);c.scale(mirror?-1:1,1);
  if(f.cell!==undefined)c.drawImage(im,f.cell%4*160,Math.floor(f.cell/4)*192,160,192,-160*scale,-352*scale,320*scale,384*scale);
  else c.drawImage(im,-160*scale,-352*scale,320*scale,384*scale);
  c.restore();
 }
 function tick(ms){
  const dt=Math.min(.05,(ms-previous)/1000)*Number($('speed').value);previous=ms;
  const u=units[active],mirror=$('direction').textContent==='向右';
  const rate=[1.9,3.4,1.25,1.7,1.6,.76,2.3,1.93,2.6,1.7,1.6,1.8,1.1,.82,1.05,.57][active];
  if(running){elapsed+=dt*rate;offset+=dt*rate*u.stride;current=Math.floor(elapsed*u.frames.length)%u.frames.length;}
  const mode=$('mode').value;
  const base=mode==='inplace'?1:.64;
  const x=mode==='inplace'?480:480+(mirror?1:-1)*((offset*base+344)%688-344);
  const ground=x=>mode==='bend'?344+43*Math.sin(x/127):368;
  const y=ground(x);
  ctx.clearRect(0,0,960,456);
  ctx.lineWidth=2;ctx.strokeStyle='#c5e8bb65';ctx.beginPath();
  for(let i=0;i<962;i+=4)ctx.lineTo(i,ground(i));ctx.stroke();
  ctx.fillStyle='#10261f70';ctx.beginPath();ctx.ellipse(x,y,83*base,14*base,0,0,Math.PI*2);ctx.fill();
  sprite(ctx,u,current,x,y,base,mirror);
  if($('axes').checked){
   ctx.strokeStyle='#ffdd87';ctx.beginPath();ctx.moveTo(x-15,y);ctx.lineTo(x+15,y);ctx.moveTo(x,y-14);ctx.lineTo(x,y+14);ctx.stroke();
  }
  $('frame').textContent=String(current+1).padStart(2,'0')+' / '+u.frames.length;
  $('scrub').value=current;
  mini.forEach((c,i)=>{const a=units[i];c.clearRect(0,0,180,175);sprite(c,a,Math.floor((elapsed%1)*a.frames.length),90,159,.445,mirror)});
  requestAnimationFrame(tick);
 }
 const mini=controls.map(b=>{const c=document.createElement('canvas');c.width=180;c.height=175;b.prepend(c);return c.getContext('2d')});
 choose(6);requestAnimationFrame(tick);
}
const html=`<!doctype html><html lang="zh"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>哥布林之森 · 步态预览</title>
<style>*{box-sizing:border-box}body{margin:auto;max-width:1000px;padding:24px 16px 48px;color:#f4eed7;background:#101e1b;font:16px system-ui,sans-serif}header,section{display:flex;align-items:center;gap:10px;flex-wrap:wrap}header{justify-content:space-between}h1{font-size:24px;margin:0 0 12px}small,#badge,output{color:#dbbb78}button,select{border:1px solid #527065;background:#213b33;color:inherit;border-radius:9px;padding:10px 15px;font:inherit;cursor:pointer}button:hover,.on{border-color:#e3bf70;background:#395348}#board{width:100%;display:block;margin:10px 0 14px;background:radial-gradient(ellipse at center,#839b70,#496855 79%,#3b5849);border-radius:16px}section{margin-top:12px}input{accent-color:#eec77e}#scrub{flex:1;min-width:90px}#roster{display:grid;grid-template-columns:repeat(8,1fr);gap:8px;margin-top:15px}#roster button{font-size:14px;padding:2px 2px 10px}#roster canvas{width:100%;display:block}#play{background:#e3bf70;color:#182e24;font-weight:700}h2{font-size:18px;margin:25px 0 0}@media(max-width:650px){#roster{grid-template-columns:repeat(4,1fr)}button,select{padding:8px;font-size:14px}}</style>
<header><h1>哥布林之森　/　<span id="unit"></span></h1><span id="badge"></span></header>
<canvas id="board" width="960" height="456"></canvas>
<section><button id="play">暂停</button><button id="prev">上一帧</button><input aria-label="帧" type="range" id="scrub" min="0" step="1"><button id="next">下一帧</button><output id="frame"></output></section>
<section><select id="mode"><option value="inplace">原地观察</option><option value="straight">直线移动</option><option value="bend">弯道移动</option></select><select id="speed"><option value=".25">0.25 ×</option><option value=".5">0.5 ×</option><option value="1" selected>1 ×</option><option value="2">2 ×</option></select><button id="direction">向左</button><label><input type="checkbox" id="axes">显示脚底锚点</label></section>
<h2>选择兵种</h2><small>共 16 种移动单位 · 使用项目实际动作贴图，预览速度独立于战斗数值</small><div id="roster"></div>
<script>(${show.toString()})(${JSON.stringify(actors)},${JSON.stringify(bank)})</script></html>`;
fs.mkdirSync('build',{recursive:true});fs.writeFileSync('build/gaits.html',html);
