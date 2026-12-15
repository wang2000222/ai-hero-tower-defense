// Run from cocos-game. The same coordinates drive both terrain and gameplay.
const fs=require('fs'),cp=require('child_process'),crypto=require('crypto');
const ts=require('C:/ProgramData/cocos/editors/Creator/3.8.8/resources/app.asar.unpacked/node_modules/typescript');
require.extensions['.ts']=(m,f)=>m._compile(ts.transpileModule(fs.readFileSync(f,'utf8'),{compilerOptions:{target:7,module:1}}).outputText,f);
const {battlefield}=require('../assets/scripts/core/Campaign.ts');
const {distToSegment}=require('../assets/scripts/core/MathUtils.ts');
const base=require('../assets/resources/maps/twin-fork-bridges/map.json');
const dir='assets/resources/art/';
fs.mkdirSync('build',{recursive:true});
const info={};
for(let i=1;i<=15;i++){
 const map=battlefield(base,i),topBase=map.id.startsWith('keep'),lines=[];
 const lanes=[...new Set(Object.values(map.enemyRoutes).filter(Boolean))];
 let seed=i*359;
 const rand=()=>((seed=(Math.imul(1664525,seed)+1013904223)>>>0)/4294967296);
 // 4 distinct river & bridge stages across the campaign:
 // Stage 4 (1 wooden bridge + waterwheel), Stage 5 (2 stone bridges),
 // Stage 7 (3 mountain stream timber bridges), Stage 9 (4 swamp pontoon bridges)
 const river=i===4?600:i===5?365:i===7?255:i===9?596:0;
 const bridges=i===4?[520]:i===5?[248,778]:i===7?[145,520,890]:i===9?[155,420,660,895]:[];
 const scene=info[i]={
   river,bridges,animals:[],smoke:[],lights:[],
   windmill:null,waterwheel:null,
   flags:[],swamps:[],altars:[],webs:[],lanterns:[],
   clotheslines:[],waterfalls:[],riverRocks:[],reeds:[]
 };
 if(i===4){
   scene.waterwheel=[755,Math.round(river+16*Math.sin(755/104)-20),34];
   scene.waterfalls.push([44,Math.round(river+16*Math.sin(44/104)-16),44]);
   scene.riverRocks.push([235,Math.round(river+16*Math.sin(235/104)+6),18],[378,Math.round(river+16*Math.sin(378/104)-10),15],[895,Math.round(river+16*Math.sin(895/104)+4),17]);
 }
 if(i===5){
   scene.lights.push([526,1335,30]);
   scene.riverRocks.push([460,river+6,15],[609,river-4,17]);
 }
 if(i===7){
   scene.waterfalls.push([1004,Math.round(river+16*Math.sin(1004/104)-14),42]);
   scene.riverRocks.push([315,Math.round(river+16*Math.sin(315/104)+4),16],[715,Math.round(river+16*Math.sin(715/104)-6),18]);
 }
 if(i===9){
   scene.riverRocks.push([288,Math.round(river+16*Math.sin(288/104)+6),16],[545,Math.round(river+16*Math.sin(545/104)-4),15],[775,Math.round(river+16*Math.sin(775/104)+6),16]);
 }
 // Swaying bank cattail reeds along all river stages
 if(river>0){
   const bendY=x=>Math.round(river+16*Math.sin(x/104)+(i===9&&x<300?45*(1-Math.cos(Math.PI*(300-x)/300)):i===9&&x>820?52.5*(1-Math.cos(Math.PI*(x-820)/232)):0));
   for(let rx=75;rx<990;rx+=92){
     if(bridges.some(b=>Math.abs(rx-b)<94))continue;
     if(scene.waterwheel&&Math.abs(rx-scene.waterwheel[0])<70)continue;
     const side=(rx%184<92)?-1:1;
     scene.reeds.push([rx,bendY(rx)+side*52,4+(rx%3)]);
   }
 }
 lines.push('map '+i+' '+river+' '+bridges.join(' '));
 for(const wf of scene.waterfalls)lines.push('waterfall '+wf.join(' '));
 for(const rr of scene.riverRocks)lines.push('rrock '+rr.join(' '));
 // Paint each stage's actual active road(s) (except Stage 5 which uses the hand-painted twin-bridge illustration)
 if(i!==5)for(const path of lanes)lines.push('path '+path.flat().map(Math.round).join(' '));
 const used=[],things=[];
 const distRoad=(x,y)=>Math.min(...lanes.map(route=>Math.min(...route.slice(1).map(([a,b],j)=>distToSegment(x,y,...route[j],a,b)))));
 const fits=(x,y,r)=>{
   if(x<r*.86||x>1052-r*.86||y<r||y>1494-r||river&&Math.abs(y-river)<r+64)return false;
   if(Math.hypot(x-map.base.x,y-map.base.y)<r+118||Math.hypot(x-map.commander.spawn[0],y-map.commander.spawn[1])<r+38)return false;
   if(map.towerSlots.some(t=>Math.hypot(t.x-x,t.y-y)<r+68))return false;
   if(topBase&&y<245)return false;
   return !used.some(([a,b,s])=>Math.hypot(x-a,y-b)<(r+s)*.94)&&distRoad(x,y)>r+51;
 };
 function spot(x,y,r,spread=135){
   if(fits(x,y,r))return [x,y];
   for(let k=1;k<180;k++){
     const d=spread*Math.sqrt(k/180),a=k*2.4;
     const u=Math.round(x+Math.cos(a)*d),v=Math.round(y+Math.sin(a)*d);
     if(fits(u,v,r))return [u,v];
   }
 }
 function place(id,x,y,w,spread=135,flip=false){
   const r=Math.abs(w)*.46,p=spot(x,y,r,spread);
   if(!p)return;
   [x,y]=p;used.push([x,y,r]);things.push([id,x,y,flip?-Math.abs(w):Math.abs(w)]);
   const aw=Math.abs(w);
   if(id===16||id===19)scene.smoke.push([Math.round(x-aw*.16),Math.round(y-aw*.34)]);
   if(id===18)scene.windmill=[Math.round(x+aw*.15),Math.round(y-aw*.08),Math.round(aw*.40)];
   if([28,30,9,4].includes(id))scene.lights.push([x,y,id]);
   if(id===8)scene.flags.push([Math.round(x+aw*.06),Math.round(y-aw*.41),0]);
   if(id===15)scene.flags.push([x,Math.round(y-aw*.12),1]);
   if(id===11)scene.swamps.push([x,y,Math.round(aw*.34)]);
   if(id===9)scene.altars.push([x,y,Math.round(aw*.38)]);
   if(id===6)scene.webs.push([x,y,Math.round(aw*.40)]);
   if(id===10)scene.lanterns.push([Math.round(x+aw*.02),Math.round(y-aw*.08)]);
   if(id===13){
     scene.lanterns.push([Math.round(x-aw*.24),Math.round(y+aw*.16)]);
     scene.lanterns.push([Math.round(x+aw*.24),Math.round(y+aw*.16)]);
   }
   return p;
 }
 function animal(id,x,y,w,range){
   const pos=spot(x,y,range+w/2,175);
   if(!pos)return;
   used.push([...pos,range+w/2]);scene.animals.push([id,...pos,w,range]);
 }
 // 0-15 original forest props, 16-31 village/topdown buildings sheet.
 const sets=[
 [],
 // Stage 1 (1 source): 林间小径 (完整伐木场叙事区: 木屋+炊烟+树桩原木堆+运木车+村舍+水井+晾衣绳+牧群)
 [[19,785,155,172],[2,905,210,104],[3,645,175,112],[20,665,245,88],[16,245,1215,164],[21,148,1265,82],[23,785,1225,96],[22,895,1265,86],[1,165,650,96]],
 // Stage 2 (2 sources): 蛛网密林 (双源夹击 · 幽暗蜘蛛林、巨网枯树、藤蔓遗迹、树根蘑菇)
 [[6,725,180,192],[1,615,235,98],[29,185,205,152],[6,240,1185,182],[6,795,1195,174],[1,355,1255,96],[25,705,1265,86],[3,675,710,96]],
 // Stage 3 (2 sources): 木盾营地 (双路折返 · 暖秋哥布林营地、骷髅帐篷、瞭望塔、补给车、篝火栅栏)
 [[4,525,185,188],[28,635,235,74],[20,425,245,104],[8,240,1205,144],[4,795,1215,182],[28,675,1265,74],[20,765,1315,112],[3,290,515,114],[2,355,1255,94]],
 // Stage 4 (2 sources): 溪流哨站 (进阶 · 瀑布+流动小溪+木桥+水车+河石水花+村舍晾衣+伐木点+牧群)
 [[16,336,195,180],[21,455,255,78],[20,275,286,92],[8,735,192,146],[19,827,1038,164],[2,914,1110,110],[3,670,1125,98],[22,740,1190,82]],
 // Stage 5 (2 sources): 双岔古桥 (进阶 · 双石桥、清澈溪水、藤蔓遗迹、伐木屋、水井、鱼群)
 [[19,797,1009,134],[2,884,1074,82],[21,130,1180,81],[20,778,1104,79],[29,190,1045,118],[22,875,1155,76]],
 // Stage 6 (3 sources): 碎石峡谷 (三源岩道 · 岩壁峡谷、废弃矿洞、铁轨矿车、工棚补给、发光晶簇)
 [[10,522,190,210],[3,645,288,108],[30,395,255,78],[31,135,345,174],[19,821,1215,168],[2,941,1282,98],[28,254,1225,75],[5,142,1152,162]],
 // Stage 7 (3 sources): 狼嚎山谷 (三桥溪谷 · 山谷瀑布、三桥流水、狼穴兽骨、猎人木屋、原木篝火)
 [[31,320,405,172],[5,715,400,136],[19,817,1215,158],[2,912,1265,98],[28,270,1235,76],[7,144,1325,168],[1,330,1140,94],[3,725,1280,94]],
 // Stage 8 (3 sources): 奔袭平原 (完整村庄+牧场样板: 旋转风车+牧场棚屋谷仓+马车+围栏饲料槽+菜田南瓜+村屋水井晾衣+大牧群)
 [[18,375,192,182],[17,676,204,178],[22,771,278,88],[3,475,185,108],[16,308,1252,172],[21,172,1274,84],[20,485,334,94],[20,582,334,94],[20,678,334,94],[23,752,1262,114],[22,845,1225,84]],
 // Stage 9 (4 sources): 瘟疫沼泽 (四桥毒沼 · 沼泽四浮桥、冒泡毒池、青蛙、藤蔓遗迹、祭坛)
 [[29,145,178,146],[11,725,186,144],[1,195,1195,152],[9,805,1235,154],[25,540,810,76],[11,685,1175,122],[25,295,840,74]],
 // Stage 10 (4 sources): 祭祀遗迹 (四源祭坛 · 交叉古道、古代石环与旋转青色符文祭坛、藤蔓拱门)
 [[9,354,192,164],[29,690,196,166],[29,261,1218,176],[30,812,1232,148],[28,935,1292,66],[1,140,860,96]],
 // Stage 11 (4 sources): 爆裂矿洞 (四井矿轨 · 双矿洞铁轨、矿灯、矿车、补给木箱、晶矿脉)
 [[10,701,188,195],[10,266,1255,182],[3,808,1235,118],[30,749,365,98],[30,348,382,116],[2,902,1282,94]],
 // Stage 12 (5 sources): 暗影森林 (五源夜袭 · 月光林地、萤火虫、垂丝蜘蛛、树根蘑菇、月光祭坛)
 [[1,355,185,158],[6,705,185,158],[9,252,1210,152],[30,815,1238,128],[25,168,1278,94],[6,520,185,142]],
 // Stage 13 (5 sources): 王城外围 (五路围城 · 城郊旋转风车、谷仓围栏饲料槽、红顶村屋晾衣绳、马车、水井、牧群)
 [[18,340,188,174],[17,710,188,166],[3,785,265,104],[16,225,1220,164],[21,340,1275,80],[23,795,1235,98],[22,885,1275,82],[20,665,275,92],[15,365,1295,92],[15,675,1295,92]],
 // Stage 14 (6 sources): 巨魔要塞 (六源裂谷 · 焦土六向攻山、双营帐篝火、补给车、哨塔战旗与木石寨墙)
 [[4,340,186,174],[4,705,186,174],[8,215,1215,148],[8,835,1215,148],[28,350,1265,76],[28,700,1265,76],[15,360,1175,96],[15,690,1175,96],[3,275,715,96]],
 // Stage 15 (6 sources): 暴君王座 (六路决战 · 暮光王城星阵广场、对称石雕、皇家火盆、遗迹拱门与哨塔战旗)
 [[29,355,185,146],[29,695,185,146],[8,230,1220,158],[8,820,1220,158],[15,355,1275,112],[15,695,1275,112],[15,355,345,96],[15,695,345,96]]
 ];
 for(const item of sets[i]){
   const p=place(...item);
   // Place swaying village clotheslines right beside red-roofed village cottages!
   if(p&&item[0]===16&&[1,4,8,13].includes(i)){
     const cx=p[0]+(p[0]<520?92:-92),cy=p[1]+22;
     const cp=spot(cx,cy,32,95);
     if(cp){
       used.push([cp[0],cp[1],28]);
       scene.clotheslines.push([cp[0],cp[1],64]);
       lines.push('clothesline '+cp[0]+' '+cp[1]+' 64');
     }
   }
 }
 // Rich, stage-matched wildlife & pasture herds (cows=0, sheep=1, chickens=2, rabbits=3)
 if(i===8){
   // Full bustling pasture on Stage 8: 3 cows, 4 sheep, 3 chickens, 2 rabbits
   for(const item of [
     [0,354,375,74,34],[1,560,248,58,28],[1,690,410,56,26],[0,520,565,72,34],
     [1,425,740,56,28],[0,320,910,70,30],[1,690,940,54,24],
     [2,395,1275,42,22],[2,250,1320,38,20],[2,670,1265,40,22],
     [3,485,435,44,26],[3,675,795,42,24]
   ])animal(...item);
 }else if(i===13){
   // Royal outskirts pasture: 2 cows, 3 sheep, 3 chickens, 2 rabbits
   for(const item of [
     [0,670,360,72,30],[1,365,360,58,26],[1,615,740,56,26],[0,295,1095,70,28],
     [1,760,1115,54,24],[2,315,1245,40,20],[2,185,1305,38,18],[2,730,1275,40,20],
     [3,420,660,42,24],[3,585,990,42,24]
   ])animal(...item);
 }else if(i===1){
   // Sunlit forest logging camp & village: rabbits by lumber camp, chickens & sheep by cottage
   for(const item of [
     [3,560,165,44,26],[3,675,375,42,24],[1,375,1165,58,26],
     [2,295,1295,40,20],[2,710,1285,38,20],[0,375,650,70,30]
   ])animal(...item);
 }else if(i===4){
   // Creekside village outpost: cows, sheep, chickens, rabbits
   for(const item of [
     [0,255,1195,72,28],[1,750,1185,58,26],[1,250,255,54,24],
     [2,380,265,38,20],[2,775,1105,38,20],[3,675,850,42,24],[3,265,785,42,24]
   ])animal(...item);
 }else if(i===5){
   for(const item of [[1,220,1225,56,24],[2,730,1140,38,20],[3,672,896,44,25],[3,275,920,42,22]])animal(...item);
 }else if(i===6||i===7){
   for(const item of [[2,740,1262,40,22],[2,880,1295,38,20],[3,672,896,44,25],[3,320,910,42,24]])animal(...item);
 }else if([2,3,9,10,12].includes(i)){
   for(const item of [[3,672,896,44,25],[3,325,740,42,24]])animal(...item);
   if(i===3)animal(2,695,1175,38,20);
 }
 // Roadside wooden crossroads signposts (baked in Terrain.cs) at scenic road-edge bends
 const signAnchors={
   1:[[355,345],[710,735]],
   3:[[315,675],[735,585]],
   4:[[430,445],[415,965]],
   6:[[335,455],[520,895]],
   7:[[275,515],[765,730]],
   8:[[290,455],[610,720]],
   10:[[430,445],[615,825]],
   13:[[265,650],[620,890]]
 }[i]||[];
 for(const [sx,sy] of signAnchors){
   const sp=spot(sx,sy,20,85);
   if(sp){
     used.push([sp[0],sp[1],22]);
     lines.push('sign '+sp[0]+' '+sp[1]);
   }
 }
 const palette=[
 [],[24,25,27],[25,6,1],[20,2,22],[0,24,26],[24,27],[5,27,31,30],[7,31,5],[0,24,22],[1,11,25],[29,27,24],[5,30,27],[6,25,1],[20,24,22],[2,5,27],[27,15,5]
 ][i];
 // Dense multi-row overlapping border forest canopies / canyon walls for ALL non-Stage-5 maps!
 if(i!==5){
   const canBorder=(x,y,r)=>{
     if(x<-20||x>1072||y<20||y>1485||river&&Math.abs(y-river)<r+52)return false;
     if(Math.hypot(x-map.base.x,y-map.base.y)<r+118||Math.hypot(x-map.commander.spawn[0],y-map.commander.spawn[1])<r+42)return false;
     if(map.towerSlots.some(t=>Math.hypot(t.x-x,t.y-y)<r+62))return false;
     if(topBase&&y<210)return false;
     return distRoad(x,y)>r+44;
   };
   const isRockStage=[6,11,14,15].includes(i);
   const isWebStage=[2,12].includes(i);
   for(const side of [-1,1]){
     for(let y=topBase?220:42;y<1440;y+=64){
       const jx=Math.round((rand()-.5)*22),jy=Math.round((rand()-.5)*20);
       const bx=(side<0?34:1018)+jx,by=y+jy;
       const w=146+Math.round(rand()*48);
       const id=isRockStage?[5,31,5,7][Math.floor(rand()*4)]:isWebStage?[6,7,0,6][Math.floor(rand()*4)]:[7,0,7,0,31][Math.floor(rand()*5)];
       if(canBorder(bx,by,w*.34))things.push([id,bx,by,side>0&&rand()<.55?-w:w]);
     }
     for(let y=topBase?255:78;y<1400;y+=108){
       if(rand()<.25)continue;
       const jx=Math.round((rand()-.5)*24),jy=Math.round((rand()-.5)*26);
       const bx=(side<0?92:960)+jx,by=y+jy;
       const w=122+Math.round(rand()*42);
       const id=isRockStage?[31,5,27][Math.floor(rand()*3)]:isWebStage?[6,1,7][Math.floor(rand()*3)]:[0,7,0,27][Math.floor(rand()*4)];
       if(canBorder(bx,by,w*.38))things.push([id,bx,by,side>0&&rand()<.55?-w:w]);
     }
   }
   // Bottom border foliage framing
   for(let k=0;k<16;k++){
     const bx=26+k*66+Math.round((rand()-.5)*14);
     const by=1432+Math.round((rand()-.5)*24);
     const w=132+Math.round(rand()*36);
     const id=isRockStage?(k%3===0?5:7):(k%4===1?27:k%2===0?7:0);
     if(canBorder(bx,by,w*.34))things.push([id,bx,by,k%2===1?-w:w]);
   }
   // Place 50-degree North-facing Fortress Gatehouse at the bottom base for all non-Stage-5 maps
   const gw=i>=13?236:218;
   things.push([12,520,1303,gw]);
   scene.flags.push([520-Math.round(gw*.25),1244,2],[520+Math.round(gw*.25),1244,2]);
   if(i>=14)scene.lanterns.push([452,1306],[588,1306]);
   if(i===15)scene.lights.push([432,1274,28],[608,1274,28],[360,217,28],[690,217,28]);
 }
 for(let k=0;k<(i===5?6:22);k++){
   const id=palette[Math.floor(rand()*palette.length)];
   place(id,Math.round(60+rand()*930),Math.round((topBase?260:65)+rand()*(topBase?1130:1330)),Math.round(59+rand()*48),28);
 }
 for(let k=0;k<85;k++)place([24,25,24,27][k%4],Math.round(35+rand()*982),Math.round((topBase?245:35)+rand()*(topBase?1170:1400)),Math.round(21+rand()*27),0);
 if(i===4||i===7||i===9)for(let x=38;x<1052;x+=68){
   const y=river+Math.sin(x/104)*16+(i===9&&x<300?90*(1-Math.cos(Math.PI*(300-x)/300))/2:i===9&&x>820?105*(1-Math.cos(Math.PI*(x-820)/232))/2:0)+(rand()<.5?-59:57);
   if(distRoad(x,y)>85&&map.towerSlots.every(t=>Math.hypot(t.x-x,t.y-y)>82))things.push([rand()<.6?26:27,x,Math.round(y),39+Math.round(rand()*33)]);
 }
 things.sort((a,b)=>a[2]+Math.abs(a[3])/2-b[2]-Math.abs(b[3])/2);
 for(const t of things)lines.push('prop '+t.join(' '));
 for(const t of map.towerSlots)lines.push('slot '+[t.x,t.y].map(Math.round).join(' '));
 fs.writeFileSync('build/scene'+i+'.txt',lines.join('\n'));
}
cp.execFileSync('C:/Windows/Microsoft.NET/Framework64/v4.0.30319/csc.exe',['/nologo','/optimize+','/out:build\\Terrain.exe','tools\\Terrain.cs'],{stdio:'inherit'});
cp.execFileSync('build/Terrain.exe',[],{stdio:'inherit'});
function meta(name,from,w,h){
 const path=dir+name+'.meta';
 if(fs.existsSync(path))return;
 const old=JSON.parse(fs.readFileSync(dir+from+'.meta'));
 const frame=old.subMetas.f9941.userData;
 const verts=frame.vertices;
 for(const key of ['minPos','maxPos','rawPosition'])verts[key]=verts[key].map((v,i)=>v===0?0:Math.sign(v)*(i%3===0?w:h)/2);
 verts.uv=[0,h,w,h,0,0,w,0];
 frame.width=frame.rawWidth=w;frame.height=frame.rawHeight=h;
 fs.writeFileSync(path,JSON.stringify(old,null,2).replaceAll(old.uuid,crypto.randomUUID()).replaceAll(from.split('.')[0],name.split('.')[0]));
}
for(let i=1;i<=15;i++)meta('land-'+i+'.jpg','forest.jpg',842,1195);
meta('pasture.png','props.png',384,384);
const path='assets/scripts/view/SceneData.ts';
fs.writeFileSync(path,'// Generated by tools/bake-landscapes.cjs. Positions are in battlefield coordinates.\nexport const scenes:Record<number,{river:number;bridges:number[];animals:number[][];smoke:number[][];lights:number[][];windmill?:number[]|null;waterwheel?:number[]|null;flags:number[][];swamps:number[][];altars:number[][];webs:number[][];lanterns:number[][];clotheslines:number[][];waterfalls:number[][];riverRocks:number[][];reeds:number[][]}>='+JSON.stringify(info,null,1)+';\n');
for(const name of ['SceneData','LandscapeLife']){
 const p='assets/scripts/view/'+name+'.ts.meta';
 if(!fs.existsSync(p)){
   const data=JSON.parse(fs.readFileSync('assets/scripts/view/AmbientLifeLayer.ts.meta'));
   data.uuid=crypto.randomUUID();fs.writeFileSync(p,JSON.stringify(data,null,2));
 }
}
