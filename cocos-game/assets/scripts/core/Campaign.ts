import {distToSegment} from './MathUtils';
import { ElementType, EnemyId, LaneId, LevelConfig, MapData } from '../config/GameTypes';

export const STAGE_ELEMENTS: readonly ElementType[] = [
  'fire',     // 1 林间小径
  'fire',     // 2 蛛网密林
  'electric', // 3 木盾营地
  'ice',      // 4 溪流哨站
  'electric', // 5 双岔古桥
  'fire',     // 6 碎石峡谷
  'ice',      // 7 狼嚎山谷
  'electric', // 8 奔袭平原
  'poison',   // 9 瘟疫沼泽
  'dark',     // 10 祭祀遗迹
  'fire',     // 11 爆裂矿洞
  'dark',     // 12 暗影森林
  'electric', // 13 王城外围
  'poison',   // 14 巨魔要塞
  'dark',     // 15 暴君王座
];

export function stageElement(stage: number): ElementType {
  const idx = Math.max(0, Math.min(STAGE_ELEMENTS.length - 1, Math.floor(stage) - 1));
  return STAGE_ELEMENTS[idx] ?? 'fire';
}

export const chapters = [
  [
    "林间小径 · 单路S形草地",
    "先锋·狂暴号令",
    "守弯道，练习集火",
    5,
    120,
    1
  ],
  [
    "蛛网密林 · 双源夹击",
    "蛛母·孵化蛛群",
    "北路与东侧林道同步布防",
    6,
    180,
    1
  ],
  [
    "木盾营地 · 双路折返",
    "铁壁队长·群盾",
    "分守左右营垒折返道",
    6,
    240,
    2
  ],
  [
    "溪流哨站 · 双源独木桥",
    "鹰眼射手·箭雨",
    "桥前汇流口集火",
    7,
    300,
    2
  ],
  [
    "双岔古桥 · 双桥汇流",
    "雷鸣萨满·图腾",
    "分路布防或守汇流口",
    8,
    400,
    3
  ],
  [
    "碎石峡谷 · 三源岩道",
    "破岩巨人·震地",
    "提防西侧矿洞突袭",
    8,
    480,
    3
  ],
  [
    "狼嚎山谷 · 三桥溪谷",
    "银牙狼王·召狼",
    "三桥来袭预留机动兵",
    9,
    560,
    4
  ],
  [
    "奔袭平原 · 三路牧场",
    "血骑统领·冲锋",
    "封锁东侧乡道奇袭",
    9,
    650,
    4
  ],
  [
    "瘟疫沼泽 · 四桥毒沼",
    "瘟疫蛛后·毒雾",
    "四座浮桥错位驻守",
    10,
    750,
    5
  ],
  [
    "祭祀遗迹 · 四源祭坛",
    "翡翠祭司·生命链接",
    "卡死中央交叉祭坛先断治疗",
    10,
    850,
    5
  ],
  [
    "爆裂矿洞 · 四井矿轨",
    "爆破王·延迟爆炸",
    "四处矿井提前远程点杀",
    11,
    950,
    6
  ],
  [
    "暗影森林 · 五源夜袭",
    "夜幕刺客·分身",
    "东西林隙潜入，范围技能揭露",
    11,
    1100,
    6
  ],
  [
    "王城外围 · 五路围城",
    "投石王·巨石陨落",
    "守住五道城郊大道交汇口",
    12,
    1250,
    7
  ],
  [
    "巨魔要塞 · 六源裂谷",
    "不死巨魔·复苏",
    "六路攻山保留爆发压制回复",
    13,
    1450,
    8
  ],
  [
    "暴君王座 · 六路决战",
    "禁卫长·王权守护",
    "六向合围拆护卫后集火暴君",
    15,
    1800,
    10
  ]
] as const;

export const wars = [["WS01","强健体魄","生命提高20%","持续伤害"],
  ["WS02","急行军","移速提高10%","提前拦截"],
  ["WS03","武器强化","攻击提高15%","前排护盾"],
  ["WS04","铁甲训练","护甲加8个百分点","魔法或光棱"],
  ["WS05","魔法抗性","魔抗加8个百分点","物理集火"],
  ["WS06","狂热军团","攻速提高15%","放风筝"],
  ["WS07","快速增援","普通敌人数量增加20%","范围攻击"],
  ["WS08","精英训练","精英生命提高30%","留单体爆发"],
  ["WS09","坚韧意志","受控时长缩短15%","分段施控"],
  ["WS10","战斗恢复","脱战3秒后每秒恢复1%生命","灼烧续伤"],
  ["WS11","临终狂暴","生命低于30%时移速提高20%","末段补漏"],
  ["WS12","密集进攻","普通出兵间隔缩短15%","利用密集分叉"],
  ["WG01","分裂繁殖","15%杂兵死亡分裂两只小怪，各继承20%生命","后段群攻"],
  ["WG02","魔法护盾","25%普通敌人获得20%最大生命护盾","先破盾"],
  ["WG03","战争图腾","每两波出现一座可摧毁的攻速图腾","点选拆除"],
  ["WG04","精英护卫","精英附近150范围普通兵减伤15%","优先点杀精英"],
  ["WG05","狂暴继承","精英死亡后附近敌军攻速提高25%，持续5秒","预留控制"],
  ["WG06","冲锋号角","每20秒吹号，2秒后全军加速25%持续4秒","听号调兵"],
  ["WG07","不死意志","15%普通敌人首次死亡后以30%生命复活一次","留后排"],
  ["WG08","医疗军团","每40名普通兵附一名祭司，每波最多3名","萨满类辅助优先"],
  ["WG09","反击装甲","带刺近战兵每2秒反击一次近战士兵","远程集火"],
  ["WG10","潜行部队","10%杂兵替换为刺客","范围揭露"],
  ["WG11","重装推进","前排盾兵正面额外减伤20%","侧面射击"],
  ["WG12","法力干扰","干扰兵周围160范围英雄回蓝减少30%","拉开距离"],
  ["WC01","无尽军团","普通敌人数量增加60%","持续清群"],
  ["WC02","巨型化","10%杂兵体型增大，生命翻倍、攻击提高30%","高血量优先"],
  ["WC03","精英时代","每个有精英的波次额外一名精英及四名护卫","先拆护卫"],
  ["WC04","双生灾厄","首名精英分为两名各有70%生命的个体，错开施法","分路防守"],
  ["WC05","战争复苏","每波首批死亡杂兵的20%于入口复生，最多12只","留机动队"],
  ["WC06","王国远征","每波附加盾兵4、射手4、祭司1","切后排"],
  ["WC07","巨兽降临","下个非首领精英波增加一只小型首领","保留超武"],
  ["WC08","灾厄迷雾","每25秒局部设施射程降低20%，持续6秒","分散建塔"],
  ["WC09","狂暴之潮","每30秒全体攻速和移速提高20%，持续6秒","错峰控制"],
  ["WC10","鲜血契约","每波最多两组三名敌人分担30%伤害","群攻破链"],
  ["WC11","虚空裂隙","每两波从已预告支路增援一队杂兵","调动第二驻守点"],
  ["WC12","最终进化","章节末波或无尽下个首领波，精英与首领各用一次额外技能","识别前摇躲避"]];

export const soldiers = '剑士 盾兵 长枪兵 弓箭手 弩手 火法 冰法 牧师 骑士 刺客 狂战士 圣骑士'.split(' ');
export const population=[1,2,1,1,2,2,2,2,3,2,2,3];
export const difficulties = ['简单','困难','噩梦','无尽'];
export const events = ['敌军增援','地下突袭','毒雾蔓延','狂暴号角','战争祭坛','巨兽入侵','夜幕降临','蜘蛛繁殖','精英护送','最后的疯狂'];
export const roles = '杂兵 蜘蛛 盾兵 弓箭手 萨满 巨人 野狼 狼骑 毒蛛 祭司 爆破手 刺客 投石手 巨魔 禁卫 暴君 图腾'.split(' ');
const skins: EnemyId[] = ['goblin-grunt','swift-spider','shield-goblin','goblin-shaman','goblin-giant'];
export const skin = (role:number) => skins[[0,1,2,0,3,4,1,0,1,3,0,0,2,4,2,4,0][role]];
export function scenario(stage:number, difficulty:number):LevelConfig {
  const [name,elite,tip] = chapters[stage-1];
  return {stage,difficulty,element:stageElement(stage),id:'forest-'+stage+'-'+difficulty, name:difficulty===3?'无尽守城':name.split(' ')[0],
    subtitle: name+' · '+difficulties[difficulty],focusTip:elite+' · '+tip,mapId:stage===5?'twin-fork-bridges':'forest-'+stage,
    startGold:difficulty===3?300:Math.round((195+stage*9)*(difficulty===2?.95:1)),
    baseMaxHp:[20,15,10,20][difficulty],waves:[]};
}
type Path = [number,number][];
// 15 completely original, non-repetitive maps scaling cleanly from 1 enemy source (Stage 1)
// up to 6 distinct enemy sources (Stages 14-15), with every stage from Stage 2 onward having >= 2 sources.
const plans:Path[][]=[
  // Stage 1 (1 source): Gentle sunlit S-winding forest trail
  [[[260,0],[260,260],[800,260],[800,480],[220,480],[220,820],[800,820],[800,1090],[520,1130]]],
  // Stage 2 (2 sources): Asymmetric northern spider hollow + eastern web forest flank
  [[[310,0],[310,270],[185,430],[185,840],[520,990],[520,1140]],[[1052,320],[780,320],[620,560],[835,770],[520,990],[520,1140]]],
  // Stage 3 (2 sources): Stepped goblin palisade camp twin switchback
  [[[180,0],[180,760],[405,760],[405,1030],[520,1120]],[[865,0],[865,330],[615,330],[615,670],[855,670],[855,1030],[520,1120]]],
  // Stage 4 (2 sources): Creekside outpost merging across wooden bridge + spinning waterwheel
  [[[155,0],[155,360],[520,360],[520,870],[300,870],[300,1110],[520,1110]],[[900,0],[900,360],[520,360],[520,870],[300,870],[300,1110],[520,1110]]],
  [], // Stage 5 (2 sources): The original two-bridge hand-painted illustration.
  // Stage 6 (3 sources): Rocky ravine twin ridges + western mine-mouth tunnel breach
  [[[240,0],[240,300],[410,540],[410,950],[520,1110]],[[820,0],[820,300],[630,540],[630,950],[520,1110]],[[0,540],[240,540],[410,720],[410,950],[520,1110]]],
  // Stage 7 (3 sources): Three-bridge braided mountain stream valley
  [[[145,0],[145,345],[375,600],[175,890],[520,1120]],[[890,0],[890,345],[665,600],[875,890],[520,1120]],[[520,0],[520,360],[375,600],[665,860],[520,1120]]],
  // Stage 8 (3 sources): Farmland & windmill plains + eastern country road flank
  [[[205,0],[205,390],[365,540],[185,775],[185,1090],[520,1170]],[[855,0],[855,460],[685,640],[855,830],[855,1090],[520,1170]],[[1052,640],[685,640],[515,820],[520,1170]]],
  // Stage 9 (4 sources): Toxic swamp 4-bridge floating causeways
  [[[285,0],[285,300],[420,300],[420,830],[320,1040],[520,1140]],[[895,0],[895,880],[520,1140]],[[585,0],[585,290],[660,420],[660,860],[520,1140]],[[0,375],[155,375],[155,920],[520,1140]]],
  // Stage 10 (4 sources): Ancient diagonal altar crossroads + western temple corridor
  [[[185,0],[185,325],[840,870],[840,1060],[520,1160]],[[865,0],[865,325],[200,870],[200,1060],[520,1160]],[[520,0],[520,320],[720,520],[720,730],[520,940],[520,1160]],[[0,585],[325,585],[520,940],[520,1160]]],
  // Stage 11 (4 sources): Blasting mine complex with 3 upper shafts + eastern rail tunnel
  [[[185,0],[185,535],[520,535],[520,790],[215,790],[215,1095],[520,1135]],[[860,0],[860,790],[520,790],[520,1135]],[[520,0],[520,260],[340,260],[340,535],[520,535],[520,1135]],[[1052,460],[860,460],[695,620],[695,970],[520,1135]]],
  // Stage 12 (5 sources): Moonlit shadow woods with 3 canopy paths + twin east/west ambush trails
  [[[185,0],[355,320],[185,655],[445,905],[520,1170]],[[860,0],[695,320],[865,655],[595,905],[520,1170]],[[520,0],[520,420],[355,595],[685,765],[520,1170]],[[0,480],[260,480],[185,655],[445,905],[520,1170]],[[1052,480],[785,480],[865,655],[595,905],[520,1170]]],
  // Stage 13 (5 sources): Royal outskirts 5-road siege converging southward through village & windmill
  [[[165,0],[165,780],[345,1040],[520,1140]],[[885,0],[885,780],[705,1040],[520,1140]],[[520,0],[520,520],[345,700],[520,900],[520,1140]],[[0,440],[345,440],[345,700],[345,1040],[520,1140]],[[1052,440],[705,440],[705,780],[705,1040],[520,1140]]],
  // Stage 14 (6 sources): Troll stronghold 6-front canyon assault (3 north + upper west/east + lower-west tunnel)
  [[[165,0],[165,375],[360,550],[170,840],[375,1060],[520,1150]],[[885,0],[885,375],[690,550],[880,840],[675,1060],[520,1150]],[[520,0],[520,390],[360,550],[690,770],[520,960],[520,1150]],[[0,375],[165,375],[360,550],[170,840],[375,1060],[520,1150]],[[1052,375],[885,375],[690,550],[880,840],[675,1060],[520,1150]],[[0,840],[170,840],[375,1060],[520,1150]]],
  // Stage 15 (6 sources): Twilight tyrant throne grand 6-front star-plaza finale
  [[[200,0],[200,320],[360,480],[200,660],[200,960],[520,1145]],[[850,0],[850,320],[690,480],[850,660],[850,960],[520,1145]],[[520,0],[520,1145]],[[0,480],[360,480],[520,660],[520,1145]],[[1052,480],[690,480],[520,660],[520,1145]],[[1052,920],[850,960],[520,1145]]],
];

function roundCorners(points:Path):Path{
  const out:Path=[points[0]];
  for(let i=1;i<points.length-1;i++){
    const [x,y]=points[i];
    const side=([a,b]:[number,number])=>{
      const f=Math.min(.35,82/Math.max(1,Math.hypot(a-x,b-y)));
      return [x+(a-x)*f,y+(b-y)*f];
    };
    const a=side(points[i-1]),b=side(points[i+1]);
    for(let k=0;k<=5;k++){
      const t=k/5,u=1-t;
      out.push([u*u*a[0]+2*t*u*x+t*t*b[0],u*u*a[1]+2*t*u*y+t*t*b[1]]);
    }
  }
  out.push(points[points.length-1]);
  // Uniform segment lengths keep progress-based targeting comparable across bends.
  const path:Path=[points[0]];
  for(let i=1;i<out.length;i++){
    const [x,y]=out[i-1],dx=out[i][0]-x,dy=out[i][1]-y;
    const n=Math.ceil(Math.hypot(dx,dy)/25);
    for(let j=1;j<=n;j++)path.push([x+dx*j/n,y+dy*j/n]);
  }
  return path;
}

export function battlefield(base:MapData,stage:number):MapData {
  if(stage===5)return base;
  const paths=plans[stage-1].map(p=>roundCorners([...p,[base.base.x,base.base.y]]));
  const count=[6,7,7,8,8,9,9,10,10,10,11,11,12,12,14][stage-1];
  const anchors=[[520,410],[410,365],[95,568],[955,568],[380,670],[675,755],[132,925],[920,940],[523,959],[345,850],[690,495],[90,720],[955,720],[341,1070],[710,1070]];
  const towerSlots:MapData['towerSlots']=[];
  const collect=(minRoad:number,maxRoad:number)=>{
    const out:{x:number;y:number;distance:number}[]=[];
    for(let y=225;y<=1155;y+=28)for(let x=74;x<988;x+=28){
      let distance=Infinity;
      for(const path of paths)for(let i=1;i<path.length;i++){
        const [a,b]=path[i-1],[c,d]=path[i];
        distance=Math.min(distance,distToSegment(x,y,a,b,c,d));
      }
      if(distance>=minRoad&&distance<=maxRoad&&Math.hypot(x-520,y-1119)>96)out.push({x,y,distance});
    }
    return out;
  };
  const primary=collect(106,190),fallback=collect(82,215);
  for(const [x,y] of anchors){
    if(towerSlots.length>=count)break;
    const score=(p:{x:number;y:number;distance:number})=>Math.hypot(x-p.x,y-p.y)+Math.abs(p.distance-136)*.4;
    let spot=primary.filter(p=>towerSlots.every(t=>Math.hypot(t.x-p.x,t.y-p.y)>=132)).sort((a,b)=>score(a)-score(b))[0];
    if(!spot)spot=fallback.filter(p=>towerSlots.every(t=>Math.hypot(t.x-p.x,t.y-p.y)>=114)).sort((a,b)=>score(a)-score(b))[0];
    if(!spot)continue;
    towerSlots.push({id:'T'+(towerSlots.length+1),x:spot.x,y:spot.y,radius:44});
  }
  while(towerSlots.length<count){
    const spot=fallback.filter(p=>towerSlots.every(t=>Math.hypot(t.x-p.x,t.y-p.y)>=108)).sort((a,b)=>b.distance-a.distance)[0];
    if(!spot)throw Error('No build location in stage '+stage);
    towerSlots.push({id:'T'+(towerSlots.length+1),x:spot.x,y:spot.y,radius:44});
  }
  return {...base,id:'forest-'+stage,name:chapters[stage-1][0],roadWidth:96,towerSlots,
    commander:{...base.commander,navigation:{status:'forest',walkablePolygons:[[[44,90],[1008,90],[1008,1310],[44,1310]]]}},
    enemyRoutes:{
      left:paths[0],
      right:paths[1]??paths[0],
      center:paths[2],
      west:paths[3],
      east:paths[4],
      north:paths[5],
    }};
}
export interface Profile {
  discovered?:number[];
  records?:number[];
  combo?:number;
  claimed?:string[];
  bestiaryClaimed?:number[];
  dailyWin?:number;
  dailyCount?:number;
  quality?:'auto'|'high'|'low';
  stars:Record<string,number>; scrolls:number; best:number; milestones:number[];
  research?:number[][];
  tech:number[]; checkpoint?:string;
}
export function profile():Profile { return {stars:{},scrolls:0,best:0,milestones:[],tech:[0,0,0]}; }
export function unlocked(p:Profile,s:number,d:number) {
  if(d===3)return s===15 && !!p.stars['forest-15-0'];
  return d>0?!!p.stars[scenario(s,d-1).id]:s===1||!!p.stars[scenario(s-1,0).id];
}
export type Research = [string,number,number,number,number[],string];
export const branches:Research[][]=[
 [
 ['陨石降临',1,20,1,[],'指定区域召唤一颗陨石'],
 ['陨石威力',5,25,3,[0],'伤害每级 +15%'],['爆炸范围',5,25,3,[0],'半径每级 +8%'],
 ['高温燃烧',3,50,6,[1],'灼烧每级延长1秒'],['冲击波',3,50,6,[2],'外围伤害每级 +10%'],
 ['熔岩地带',3,80,10,[3],'余烬持续时间每级 +2秒'],['碎片飞溅',3,80,10,[4],'每级追加2枚碎片'],
 ['多重陨石',2,150,15,[5,6],'每级多召唤一颗陨石'],['天火精通',5,100,15,[7],'冷却每级减少4%'],
 ['陨石雨',1,300,30,[8],'追加六颗小陨石'],['末日天灾',1,600,45,[9],'中心陨石半径和威力翻倍']
 ],
 [
 ['雷霆召唤',1,20,1,[],'召唤连锁闪电'],['雷电威力',5,25,3,[0],'伤害每级 +15%'],
 ['连锁距离',5,25,3,[0],'跳跃距离每级 +10%'],['雷电麻痹',3,50,6,[1],'每级麻痹0.4秒'],
 ['连锁次数',5,50,6,[2],'每级多连锁2个目标'],['静电标记',3,80,10,[3],'每级施加1秒易伤'],
 ['闪电分叉',2,100,10,[4],'每级多分支攻击一名敌人'],['雷电爆破',3,120,15,[5,6],'击杀爆破伤害每级 +30'],
 ['雷霆精通',5,100,15,[7],'冷却每级减少4%'],['雷霆风暴',1,300,30,[8],'命中附带持续雷伤'],
 ['万雷天引',1,600,45,[9],'全屏雷击']
 ],
 [
 ['友军支援',1,20,1,[],'传送两位剑士'],['兵力扩充',4,30,3,[0],'每级增加一名剑士'],
 ['武器强化',5,25,3,[0],'攻击每级 +12%'],['防具强化',5,25,3,[0],'生命每级 +15%'],
 ['后勤补给',5,40,3,[0],'每级延长3秒'],['远程增援',2,60,6,[1],'每级增加一名弓箭手'],
 ['重装增援',2,80,6,[3],'每级增加一名盾兵'],['医疗增援',1,120,6,[4],'额外一名牧师'],
 ['混编军队',1,150,10,[5,6,7],'弓手后撤，盾兵前移'],['骑兵增援',2,160,10,[8],'每级增加一名骑兵'],
 ['快速集结',5,100,15,[8],'冷却每级减少4%'],['精锐军团',1,300,30,[9,10],'援军攻防提升30%'],
 ['王国远征军',1,600,45,[11],'附加军团长']
 ]
];
export function rank(p:Profile,tree:number,node:number){
  return p.research?.[tree]?.[node]??(node===0&&p.tech[tree]?1:0);
}
export function researchStatus(p:Profile,tree:number,node:number){
  const [,max,base,gate,requires]=branches[tree][node];
  const n=rank(p,tree,node);
  const cost=Math.round(base*1.4**n);
  const missing=requires.filter(i=>!rank(p,tree,i)).map(i=>branches[tree][i][0]);
  const reason=n>=max?'已满级':gate>15?'第'+Math.ceil(gate/15)+'章通关后开放':!p.stars[scenario(gate,0).id]?'通关 1-'+gate:missing.length?'需要 '+missing.join('、'):p.scrolls<cost?'缺 '+(cost-p.scrolls)+' 卷轴':'可研究';
  return {n,cost,reason,allowed:reason==='可研究'};
}
export function research(p:Profile,tree:number,node:number){
  const info=researchStatus(p,tree,node);
  if(!info.allowed)return false;
  p.research??=[[],[],[]];
  p.scrolls-=info.cost;
  p.research[tree][node]=info.n+1;
  p.tech[tree]=1;
  return true;
}

export function researchSpent(p:Profile):{points:number;scrolls:number}{
  let points=0,scrolls=0;
  for(let t=0;t<branches.length;t++){
    for(let i=0;i<branches[t].length;i++){
      const n=rank(p,t,i);
      points+=n;
      const base=branches[t][i][2];
      for(let k=0;k<n;k++)scrolls+=Math.round(base*1.4**k);
    }
  }
  return {points,scrolls};
}

export function resetResearch(p:Profile):{points:number;scrolls:number}{
  const spent=researchSpent(p);
  if(spent.points>0){
    p.scrolls+=spent.scrolls;
    p.research=[[],[],[]];
    p.tech=[0,0,0];
  }
  return spent;
}

export const cards = [
 ['意外之财','立即获得100金币','扩充军备','驻守部队生命提高25%','能量增幅','光绫伤害提高20%','元素扩散','矩阵范围扩大20%','快速研究','科技冷却减少12%','全面强化','全军伤害提高12%','坚固核心','基地上限与生命加5'],
 ['富可敌国','立即获得220金币','棱镜分裂','命中多分叉2道','激光爆破','主目标周围追加50%爆炸','技能精通','统领技能冷却减少25%','精准猎杀','精英及首领受到25%额外伤害','极速充能','防御塔攻击间隔减少20%'],
 ['无限折射','每条分叉再折射至2名敌人','时间加速','塔攻速加45%，科技冷却减20%','战神觉醒','统领攻击加80%，生命加60%','最后的希望','首次致命伤恢复半血，冻结普通怪5秒','光能风暴','每6次主光束触发全范围扫射','元素共振','矩阵直击伤害提高80%']
];
cards[0].push(
  "精打细算","建造费用减10%",
  "旧物回收","拆除返还90%",
  "战争补贴","每波额外20金币",
  "悬赏猎人","精英赏金加60%",
  "扩充编制","兵营人口加2",
  "快速征召","补兵时间减25%",
  "武器锻造","士兵攻击加18%",
  "行军训练","士兵移速加35%",
  "前线指挥","指挥半径加30%",
  "精密瞄准","光绫射程加20%",
  "快速聚能","光绫间隔减15%",
  "能量传输","连线范围加35%",
  "棱镜扩散","分叉距离加40%",
  "烈焰升温","灼烧伤害加40%",
  "极寒侵袭","减速延长40%",
  "电流增幅","连锁加2次",
  "致命毒素","毒伤加35%",
  "暗影侵蚀","暗印敌人额外承伤10%",
  "备用能源","超武冷却减15%",
  "战略储备","超武建造升级减20%",
  "能量强化","超武首击与友军伤害加25%",
  "战斗经验","统领经验加40%",
  "强化训练","统领生命加30%",
  "法力泉涌","回蓝加50%",
  "疾风行者","统领移速加35%",
  "天火增幅","陨石伤害加30%",
  "雷电强化","闪电多击5人",
  "增援扩编","额外2名援军",
  "持久支援","援军延长15秒",
  "快速攻击","塔与士兵攻速加12%",
  "防线扩张","设施射程加12%",
  "集中轰击","集火目标额外承伤20%"
);
cards[1].push(
  "建筑大师","所有升级减20%",
  "利滚利","每波结息10%最多60",
  "战争工厂","每建3个新据点返还80金币",
  "精英赏金令","精英额外40金并减主动冷却2秒",
  "双重射击","弓箭手额外射击65%伤害",
  "钢铁洪流","盾兵生命与防御强化",
  "战地医护","兵营每秒恢复士兵生命",
  "背水一战","低血士兵攻速加50%并吸血",
  "法师学会","法师每四击双倍伤害",
  "全军出击","开波12秒内士兵攻速加30%",
  "能量贯穿","光束路径额外击中3人",
  "双重核心","每三击追加主光束伤害",
  "超级供能","供能增幅提高40%",
  "烈火燎原","灼烧击杀传播火焰",
  "冰晶破碎","冰冻击杀爆发碎冰",
  "雷电分支","连锁增加3次跳跃",
  "瘟疫传播","死亡传播一半毒层",
  "暗影吞噬","每五击吸附附近杂兵",
  "元素共鸣","元素反应增伤60%且冷却缩短",
  "二次爆炸","核弹追加60%冲击伤害",
  "精神入侵","心控额外3名",
  "巨人进化","重组巨人范围攻击及30%额外生命",
  "战术回收","每30击杀超武减冷却3秒",
  "致命一击","统领暴击率加20点暴伤加40点",
  "灵魂汲取","击杀恢复统领生命",
  "统帅光环","统领附近士兵攻速加30%",
  "双子陨石","追加70%伤害",
  "雷暴残留","落雷目标持续受伤4秒",
  "皇家援军","增加3位重甲支援",
  "战场充能","每40击杀科技减冷却3秒",
  "技能联动","使用科技后其他科技减冷却5秒",
  "处决","普通敌人剩余12%生命时斩杀",
  "敌军爆破","普通击杀25%概率范围爆破",
  "杀戮狂潮","每50击杀塔攻速加30%持续8秒"
);
cards[2].push(
  "帝国建设者","最先建造的两座未满级塔免费升一级",
  "无尽财富","每20击杀得12金每波至多6次",
  "全民皆兵","兵营容量增加75%",
  "不死军团","士兵阵亡后2秒补充",
  "万箭齐发","弓箭手每五击释放箭雨",
  "王国禁卫军","每座兵营免费增援一名圣骑士",
  "死亡射线","光绫连续锁定单体逐渐增伤",
  "超级光网","连线范围持续伤害",
  "焚天灭世","每30次灼烧击杀召唤陨石",
  "绝对零度","每12秒冻结全场普通怪",
  "雷神降临","每20次电击额外雷暴",
  "死亡瘟疫","高层毒死亡后毒素爆发",
  "元素融合","矩阵攻击附加另一元素",
  "双重打击","超武造成额外范围打击",
  "战争机器","每波首次超武立刻充能",
  "终极授权","超武同时召唤支援部队",
  "双生统领","增援一名持续作战的副官",
  "技能回响","统领施法目标追加范围冲击",
  "流星火雨","陨石额外打击8个目标",
  "天罚降临","闪电附带全场雷击",
  "千军万马","支援数量翻倍额外一名队长",
  "连环爆破","普通敌人死亡必定爆破",
  "镜像防线","首座输出塔攻击额外产生70%溅射"
);
export const grades=['白银','黄金','虹彩'];
export type Spawn = {time:number;role:number;right:boolean;lane?:LaneId;elite?:boolean;boss?:boolean;extra?:boolean;hpMult?:number};
export const groups:Record<string,number[]>={
      光绫:[2,16,17,18,19,101,102,116,117,118,200,204,212,213],
      兵营:[1,11,12,13,14,15,110,111,112,113,114,115,208,209,210,211],
      元素:[3,20,21,22,23,24,119,120,121,122,123,124,205,214,215,216,217,218],
      统领:[28,29,30,31,103,129,130,131,202,222,223],
      经济:[0,7,8,9,10,100,106,107,108,109,206,207],
      超武:[25,26,27,125,126,127,128,219,220,221],
      科技:[4,32,33,34,35,132,133,134,135,136,224,225,226],
    };
export const family=(id:number)=>Object.keys(groups).find(k=>groups[k].includes(id))??'通用';

export const counters=['弯道补矩阵，覆盖密集杂兵','出口补减速，优先攻击最前排','光棱集火盾兵，侧面布塔','调统领靠近弓箭手','优先击杀萨满，避免群体加速','集中火力攻击高血量巨人','出口增设拦截，防止野狼突进','兵营堵路，后排补群攻','分散驻军，优先清毒蛛','优先击杀祭司，阻止群体治疗','提前集火爆破手','统领回防，拦截刺客','调统领突进投石手','集中火力压制巨魔回复','用光棱集火禁卫','技能留给暴君与护卫','优先摧毁加速图腾'];
export const familyEffects:Record<string,string>={
  光绫:'光绫直接伤害',兵营:'兵营与友军伤害',元素:'矩阵直接伤害',统领:'统领直接伤害',
  科技:'科技冷却速度',超武:'超武冷却速度',经济:'每波额外金币'
};
export function familyCount(ids:number[],tag:string){
  return ids.reduce((n,id)=>n+Number(family(id)===tag),0);
}
export function familyBonus(tag:string,n:number){
  const tier=n>=4?2:n>=2?1:0;
  return (tag==='经济'?[0,12,30]:[0,12,28])[tier];
}
export function today(ms=Date.now()){return Math.floor((ms+8*3600000)/86400000);}
export const dailyRules=['轻装上阵 · 初始金币减少 15%','薄弱防线 · 基地仅 8 点生命','疾行军 · 敌军移速提高 12%'];
export function dailyLevel(day=today()):LevelConfig{
  const base=scenario(1+day%7,0);
  return {...base,daily:day,id:'daily-'+day,name:'每日 · '+base.name,
    subtitle:base.name+' · '+dailyRules[day%3],focusTip:'同日固定敌军与随机种子 · 首胜 30 卷轴',
    startGold:day%3===0?Math.round(base.startGold*.85):base.startGold,
    baseMaxHp:day%3===1?8:base.baseMaxHp};
}
export function achievements(p:Profile){
  const stars=Object.values(p.stars);
  return [
    {id:'first',name:'初守林地',hint:'通关章节关卡',value:stars.length,goal:1,reward:10},
    {id:'star',name:'坚不可摧',hint:'三星关卡',value:stars.filter(n=>n===3).length,goal:5,reward:25},
    {id:'book',name:'森林调查员',hint:'发现敌军种类',value:p.discovered?.length??0,goal:12,reward:20},
    {id:'combo',name:'势如破竹',hint:'最高连杀',value:p.combo??0,goal:30,reward:15},
    {id:'endless',name:'不落要塞',hint:'无尽守住波数',value:p.best,goal:30,reward:40},
    {id:'daily',name:'三日守望',hint:'不同日期挑战首胜',value:p.dailyCount??0,goal:3,reward:30}
  ];
}
export const BESTIARY_MILESTONES: ReadonlyArray<{count:number;reward:number}> = [
  {count:5,reward:15},
  {count:10,reward:30},
  {count:17,reward:50},
];
export function claimBestiaryMilestone(p:Profile,count:number):number{
  const m=BESTIARY_MILESTONES.find(x=>x.count===count);
  if(!m||(p.discovered?.length??0)<count||p.bestiaryClaimed?.includes(count))return 0;
  (p.bestiaryClaimed??=[]).push(count);
  p.scrolls+=m.reward;
  return m.reward;
}
export function dailyPreviewRoles(day=today()):Array<{id:number;elite:boolean}>{
  const lvl=dailyLevel(day);
  const stage=lvl.stage??1;
  const c=new Campaign(lvl,day*97+13);
  const seen=new Map<number,boolean>();
  const sigElite=Math.max(0,Math.min(roles.length-1,stage-1));
  seen.set(sigElite,true);
  for(let w=1;w<=c.total;w++){
    c.next=w;
    c.prepare();
    for(const sp of c.wave()){
      const prev=seen.get(sp.role)??false;
      seen.set(sp.role,prev||Boolean(sp.elite));
    }
  }
  return Array.from(seen.entries())
    .sort((a,b)=>{
      if(a[0]===sigElite)return -1;
      if(b[0]===sigElite)return 1;
      if(a[1]!==b[1])return a[1]?-1:1;
      return a[0]-b[0];
    })
    .slice(0,6)
    .map(([id,elite])=>({id,elite}));
}
export function stageEnemyRoles(level:LevelConfig):number[]{
  if(level.difficulty===3){
    return roles.map((_,i)=>i);
  }
  const stage=Math.max(1,Math.min(chapters.length,level.stage??1));
  const d=Math.max(0,Math.min(2,level.difficulty??0));
  const set=new Set<number>();
  for(let r=0;r<Math.min(roles.length,stage);r++)set.add(r);
  set.add(Math.max(0,Math.min(roles.length-1,stage-1)));
  if(stage===15){
    set.add(5);
    set.add(15);
  }
  const total=chapters[stage-1][3];
  const ec=[stage>3?1:0,2,4][d];
  if(ec>0){
    for(const r of [0,1,5,11,14,16])set.add(r);
  }
  const evolutions=Math.min(total-1,[Math.min(2,Math.floor(stage/4)),3,5][d]);
  if(evolutions>0){
    for(const r of [2,3,9,11,16])set.add(r);
  }
  return Array.from(set).sort((a,b)=>a-b);
}
export function claim(p:Profile,id:string){
  const a=achievements(p).find(x=>x.id===id);
  if(!a||a.value<a.goal||p.claimed?.includes(id))return false;
  (p.claimed??=[]).push(id);p.scrolls+=a.reward;return true;
}
export const workshop=[
  ['破阵','精英和首领受到的伤害每级增加 4%'],
  ['整备','统领、科技和超武冷却速度每级增加 4%'],
  ['固守','驻守士兵生命上限每级增加 6%']
];
export class Campaign {
  upgrades=[0,0,0];
  purchases=0;
  workshopCost(i:number){return 150+100*this.upgrades[i]+25*this.upgrades[i]**2;}
  bonuses:Record<string,number>={};
  refreshSets(){
    for(const tag of Object.keys(groups)){
      this.bonuses[tag]=familyBonus(tag,familyCount(this.used,tag));
    }
  }
  stage:number;
  difficulty:number;
  endless:boolean;
  total:number;
  seed:number;
  randomState:number;
  completed=0;
  next=1;
  mode:'draft'|'supply'|'ready'|'fight'|'done'='draft';
  choices:number[]=[];
  seen:number[]=[];
  refreshed:boolean[]=[];
  grade=0;
  relics:number[]=[];
  used:number[]=[];
  active:number[]=[];
  event=-1;
  eventAt=0;
  pulseAt=0;
  trained=0;
  blocked:number[]=[];
  built:string[]=[];
  bonusRefresh=false;
  freeRedraw=false;
  insurance=false;
  paid=0;
  kills=0;
  earned=0;
  stars=0;
  serial=0;
  techCd=[0,0,0];
  bought=false;
  bounty=0;
  budget=0;
  regular=0;
  forecast='';
  constructor(level:LevelConfig,seed:number) {
    this.stage=level.stage!;
    this.difficulty=level.difficulty!;
    this.endless=this.difficulty===3;
    this.total=this.endless?Infinity:chapters[this.stage-1][3];
    this.seed=seed;
    this.randomState=seed;
    this.draft();
  }
  rand() {
    this.randomState=(Math.imul(this.randomState,1664525)+1013904223)>>>0;
    return this.randomState/4294967296;
  }
  roll(w:number,key:number) {
    let n=(this.seed^Math.imul(w,2654435761)^Math.imul(key,1597334677))>>>0;
    n=Math.imul(n^(n>>>16),0x45d9f3b);
    return ((n^(n>>>16))>>>0)/4294967296;
  }
  has(id:number){return this.relics.includes(id);}
  war(id:number){return this.active.includes(id);}
  get slot(){return (this.next-1)%10+1;}
  get round(){return Math.floor((this.next-1)/10);}
  get boss(){return this.endless?this.slot===10:this.stage===15&&this.next===this.total;}
  get label(){return this.endless?'无尽 '+this.next+' 波':this.next+'/'+this.total+' 波';}
  isDraft(){
    if(this.endless)return [3,6,9].includes(this.slot);
    if(this.total===15)return [3,6,9,12,14].includes(this.completed);
    const n=this.total<=8?3:this.total<=11?4:5;
    return Array.from({length:n-1},(_,i)=>Math.round(this.total*(i+1)/n)).includes(this.completed);
  }
  draw(index:number) {
    if(this.refreshed[index])return;
    const pool=cards[this.grade].map((_,i)=>100*this.grade+i/2).filter(x=>Number.isInteger(x)&&!this.blocked.includes(x)&&!this.used.includes(x)&&!this.seen.includes(x));
    if(!pool.length)return;
    const id=pool[Math.floor(this.rand()*pool.length)];
    this.refreshed[index]=this.choices[index]!==undefined;
    this.choices[index]=id;
    this.seen.push(id);
  }
  draft(){
    this.mode='draft';
    const roll=this.rand();
    this.grade=this.next===1?(roll<.05?2:roll<.45?1:0):roll<.25?2:roll<.7?1:0;
    if((this.endless&&this.slot===9&&this.round===0||!this.endless&&this.total>=9&&this.next>=this.total*.7)&&!this.used.some(x=>x>=200))this.grade=2;
    if(!this.endless&&this.next>=this.total*.6&&!this.used.some(x=>x>=100))this.grade=Math.max(1,this.grade);
    if(!this.endless&&this.used.filter(x=>x>=200).length>=3)this.grade=1;
    this.choices=[];this.seen=[];this.refreshed=[];
    for(let i=0;i<3;i++)this.draw(i);
    this.freeRedraw=this.bonusRefresh;this.bonusRefresh=false;
  }


  evolution(w:number) {
    const d=this.difficulty;
    const count=this.endless?0:Math.min(this.total-1,[Math.min(2,Math.floor(this.stage/4)),3,5][d]);
    const index=this.endless?Math.floor((w-1)/10):Array.from({length:count},(_,i)=>2+Math.floor(i*(this.total-1)/count)).indexOf(w);
    if(index<0||this.endless&&w%10!==4)return -1;
    const tier=this.endless?(index===0?0:index%3===2?2:1):d===0?0:d===2&&index===count-1?2:index<2?0:1;
    const conflicts=[[6,24,29],[12,18,28],[26,27,30],[17,32]];
    for(let i=0;i<12;i++){
      const id=tier*12+(Math.floor(this.roll(w,7)*12)+i)%12;
      if(!this.war(id)&&!conflicts.some(group=>group.includes(id)&&group.some(k=>this.war(k))))return id;
    }
    return -1;
  }
  prepare(){
    const w=this.next;
    const add=this.evolution(w);
    if(add>=0){
      if(add>=24)this.active=this.active.filter(i=>i<24);
      this.active.push(add);
      if(this.active.length>5)this.active.shift();
    }
    const ec=[this.stage>3?1:0,2,4][this.difficulty];
    const trigger=this.endless?this.slot===7||this.round>0&&this.slot===2:
      Array.from({length:ec},(_,i)=>Math.max(2,Math.round((i+1)*this.total/(ec+1)))).includes(w);
    this.event=trigger?Math.floor(this.roll(w,15)*10):-1;
    this.eventAt=0;this.pulseAt=0;this.serial=0;
    const future=this.evolution(w+1);
    this.forecast=[add<0?'':'进化 '+wars[add][1],this.event<0?'':events[this.event],future<0?'':'下波 '+wars[future][1],this.boss?'暴君登场':''].filter(Boolean).join(' · ');
  }
  wave():Spawn[]{
    const [, , ,waves,base,elite]=chapters[this.stage-1],d=this.difficulty,w=this.next;
    const portion=(n:number)=>Math.floor(n*w/waves)-Math.floor(n*(w-1)/waves);
    const target=this.endless?Math.round([60,65,70,80,60,115,85,100,135,40][this.slot-1]*Math.min(1.8,1+.1*this.round)):
      portion(Math.round(base*[1,1.3,1.6][d]));
    let elites=this.endless?(this.slot===5?Math.min(5,1+Math.floor(this.round/2)):0):portion(Math.round(elite*[1,1.5,2][d]));
    if(elites&&this.war(26))elites++;
    const list:Spawn[]=[];
    const rawCount=Math.round(target*(this.war(24)?1.6:this.war(6)?1.2:1));
    // First 2 non-endless waves use fewer, slightly tougher enemies for clear readability (Stage 8 W1: ~22 vs 70).
    const earlyScale = !this.endless && w === 1 ? 0.34 : !this.endless && w === 2 ? 0.58 : 1;
    const count = earlyScale < 1 ? Math.max(8, Math.min(25, Math.round(rawCount * earlyScale))) : rawCount;
    const hpMult = earlyScale < 1 ? Math.min(2, rawCount / count) : 1;
    this.regular=count;this.bounty=0;
    this.budget=this.endless?(this.boss?150:elites?100:75)+Math.min(25,this.round*5):Math.round(70+this.stage*6+w*3);
    const groups=[[0,0,2,3,9],[1,6,1,7,0],[0,0,2,10,0],[0,13,9,14,0],[0,4,5,7,2]];
    const pack=groups[this.endless?[0,1,0,4,3,2,3,1,4,4][this.slot-1]:Math.floor(this.roll(w,4)*5)];
    // Ease new lanes in over the first three waves without lowering the total count.
    const ramp=this.endless?1:Math.max(0,1-(w-1)/3);
    const gap=Math.max(.22,Math.min(1.0,(16+10*d*ramp)/count))*(this.war(11)?.85:1);
    for(let i=0;i<count;i++){
      let role=i%10<7?0:pack[i%5];
      if(role>=this.stage)role=i%this.stage;
      if(i%13===0)role=this.stage-1;
      if(!this.endless&&w===1&&i%4!==0)role=0;
      if(this.war(21)&&i%10===1)role=11;
      list.push({role,time:i*gap,right:this.stage>3&&Math.floor(i/5+w)%2===0,hpMult});
    }
    const extra=(role:number,time:number,right=false)=>list.push({role,time,right,extra:true});
    if((this.war(14)&&w%2===0)||this.event===4)extra(16,1,this.stage>3&&w%2===0);
    if(this.war(19))for(let i=0;i<Math.min(3,Math.floor(count/40));i++)extra(9,2+i*3);
    if(this.war(29))[2,2,2,2,3,3,3,3,9].forEach((role,i)=>extra(role,2+i*.35));
    if(this.war(34)&&w%2===0)for(let i=0;i<10;i++)extra(0,7+i*.25,true);
    if(this.war(30)&&elites&&!this.boss){elites++;this.active=this.active.filter(x=>x!==30);}
    for(let i=0;i<elites;i++)list.push({role:this.endless?(this.round+i)%15:this.stage-1,elite:true,time:4+i*2,right:this.stage>3&&i%2===1});
    if(this.war(27)&&elites)list.push({role:this.stage-1,elite:true,extra:true,time:5,right:true});
    if(this.boss)list.push({role:5,boss:true,time:3,right:false});
    if([0,1,5,7,8].includes(this.event)){
      const size=[10,8,0,0,0,1,0,12,5][this.event];
      for(let i=0;i<size;i++)extra([0,11,0,0,0,5,0,1,14][this.event],7+i*(this.event===7?1:.3),true);
    }
    return list.sort((a,b)=>a.time-b.time);
  }
  settle(p:Profile,level:LevelConfig,hp:number,unhurt:boolean,final:boolean){
    if(this.mode==='done')return;
    if(level.daily!==undefined){
      if(final){
        const win=hp>0&&this.completed===this.total;
        if(win&&(p.dailyWin??-1)<level.daily&&level.daily===today()){
          p.dailyWin=level.daily;p.dailyCount=(p.dailyCount??0)+1;
          this.earned=30;p.scrolls+=30;
        }
        this.mode='done';
      }
      return;
    }
    if(this.endless){
      const n=this.completed;
      const reward=Math.min(150,Math.floor(n/5)*10+Math.floor(n/10)*15);
      let gain=Math.max(reward,final&&n>0?5:0)-this.paid;
      this.paid+=gain;
      [10,20,30,50,100].forEach((v,i)=>{
        if(n>=v&&!p.milestones.includes(v)){p.milestones.push(v);gain+=[30,40,50,80,150][i];}
      });
      p.best=Math.max(p.best,n);
      this.earned+=gain;p.scrolls+=gain;
      if(final)delete p.checkpoint;
    }else if(final){
      const d=this.difficulty,win=hp>0&&this.completed===this.total;
      const base=[10,15,25][d];
      this.stars=win?(unhurt?3:hp>=level.baseMaxHp*.6?2:1):0;
      this.earned=[5,8,12][d]+(win?base+this.stars*[2,3,5][d]+(p.stars[level.id]?0:[20,35,60][d])+(this.stage===15?[15,25,40][d]:0):Math.floor(base*Math.floor(4*this.completed/this.total)/4));
      if(win)p.stars[level.id]=Math.max(this.stars,p.stars[level.id]||0);
      p.scrolls+=this.earned;
    }
    if(final)this.mode='done';
  }
}

