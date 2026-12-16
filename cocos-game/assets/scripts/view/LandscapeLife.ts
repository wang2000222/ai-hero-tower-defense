import {Color, Graphics, Node, Sprite, SpriteFrame, UITransform} from 'cc';
import {scenes} from './SceneData';
import {createUINode} from './UiNodeUtils';

interface Grazer {
  sprite:Sprite;
  id:number;
  x:number;y:number;size:number;walk:number;
  last:number;
  fleeX:number;fleeY:number;
}

export interface ThreatPoint {
  x:number;
  y:number;
  dead?:boolean;
}

// Split across Ground/Water/Wildlife (root, below units) and Layer 11 Foreground Atmosphere (fgRoot, above units & VFX).
// Completely decoupled from combat RNG, targeting, and touch input; animal nodes are pooled and reused across stages.
export class LandscapeLife {
  private clock=0;
  private pending=0;
  private stage=0;
  private animals:Grazer[]=[];
  private animalPool:Sprite[]=[];
  private inkHolder:Node;
  private fgInkHolder:Node;
  private ink:Graphics;
  private fgInk:Graphics;
  constructor(private root:Node,private fgRoot:Node,private art:Map<string,SpriteFrame>,private scale:number,center:number){
    root.setPosition(-526*scale,center+747*scale,0);
    root.setScale(scale,scale,1);
    this.inkHolder=createUINode('InkHolder',1052,1494);
    root.addChild(this.inkHolder);
    this.ink=this.createInkGfx(this.inkHolder,'GroundInkGfx');
    fgRoot.setPosition(-526*scale,center+747*scale,0);
    fgRoot.setScale(scale,scale,1);
    this.fgInkHolder=createUINode('FgInkHolder',1052,1494);
    fgRoot.addChild(this.fgInkHolder);
    this.fgInk=this.createInkGfx(this.fgInkHolder,'FgInkGfx');
  }

  private createInkGfx(parent:Node,name:string):Graphics{
    const n=createUINode(name,1052,1494);
    parent.addChild(n);
    return n.addComponent(Graphics);
  }

  public releaseGpuBuffers():void{
    if(this.ink?.node?.isValid){this.ink.clear();this.ink.node.destroy();}
    if(this.fgInk?.node?.isValid){this.fgInk.clear();this.fgInk.node.destroy();}
    this.ink=this.createInkGfx(this.inkHolder,'GroundInkGfx');
    this.fgInk=this.createInkGfx(this.fgInkHolder,'FgInkGfx');
  }

  startleNear(mx: number, my: number, radius: number): void {
    const r2 = radius * radius;
    for (const a of this.animals) {
      const dx = a.x + a.fleeX - mx;
      const dy = a.y + a.fleeY - my;
      const d2 = dx * dx + dy * dy;
      if (d2 < r2 && d2 > 1) {
        const d = Math.sqrt(d2);
        const strength = ((radius - d) / radius) * 38;
        a.fleeX = Math.max(-46, Math.min(46, a.fleeX + (dx / d) * strength));
        a.fleeY = Math.max(-36, Math.min(36, a.fleeY + (dy / d) * strength));
      }
    }
  }

  open(stage:number){
    // Recycle existing animal nodes into object pool instead of destroying/recreating
    for(const a of this.animals){
      a.sprite.node.active=false;
      this.animalPool.push(a.sprite);
    }
    this.animals=[];
    this.stage=stage;
    this.pending=1;
    this.clock=0;
    for(const [id,x,y,size,walk] of scenes[stage].animals){
      let sprite=this.animalPool.pop();
      if(!sprite){
        const node=createUINode('Pasture-'+id,size,size);
        this.root.addChild(node);
        sprite=node.addComponent(Sprite);
        sprite.sizeMode=Sprite.SizeMode.CUSTOM;
      }else{
        sprite.node.active=true;
        const ut=sprite.node.getComponent(UITransform);
        if(ut)ut.setContentSize(size,size);
      }
      this.animals.push({sprite,id,x,y,size,walk,last:-1,fleeX:0,fleeY:0});
    }
    this.update(0,false);
  }

  update(dt:number,low:boolean,threats?:readonly ThreatPoint[]){
    this.pending+=dt;
    if(!this.stage||this.pending<(low?.1:1/24))return;
    const stepDt=Math.min(.15,this.pending);
    this.clock+=stepDt;this.pending=0;
    const t=this.clock,g=this.ink,fg=this.fgInk,scene=scenes[this.stage];
    g.clear();
    fg.clear();

    // 1. River water currents, underwater waterweeds, schooling fish, leaping fish & bridge wakes
    if(scene.river)this.stream(t,low);

    // 1b. Small cascading rocky waterfalls with churning foam & rising mist (Stages 4, 7)
    if(scene.waterfalls?.length)this.drawWaterfalls(scene.waterfalls,t,low);

    // 1c. Mid-stream boulder V-wakes & water splash foam (Stages 4, 5, 7, 9)
    if(scene.riverRocks?.length&&!low)this.drawRiverRocks(scene.riverRocks,t);

    // 1d. Swaying riverbank cattail reeds (Stages 4, 5, 7, 9)
    if(scene.reeds?.length&&!low)this.drawReeds(scene.reeds,t);

    // 2. Rotating creekside wooden waterwheel & splashing water foam (Stage 4)
    if(scene.waterwheel)this.drawWaterwheel(scene.waterwheel[0],scene.waterwheel[1],scene.waterwheel[2],t,low);

    // 3. Rotating windmill timber-and-canvas sails (Stages 8, 13)
    if(scene.windmill)this.drawWindmill(scene.windmill[0],scene.windmill[1],scene.windmill[2],t);

    // 3b. Wind-swaying village clotheslines with colorful garments (Stages 1, 4, 8, 13)
    if(scene.clotheslines?.length)this.drawClotheslines(scene.clotheslines,t);

    // 4. Bubbling toxic swamp pools & hopping frogs (Stage 9)
    if(scene.swamps?.length)this.drawSwampPools(scene.swamps,t,low);

    // 5. Rotating glowing cyan rune rings & rising arcane orbs on ancient altars (Stages 9, 10, 12)
    if(scene.altars?.length)this.drawAltars(scene.altars,t,low);

    // 6. Distinct per-species pasture & forest wildlife behaviors
    //    (cows/sheep: stroll, graze, rest, turn, gentle herd gathering, combat flee;
    //     chickens: brisk walk + 3-tap rapid pecking; rabbits: rhythmic parabolic hops)
    const shadow=new Color(37,39,16,88);
    // Compute gentle herd gathering center for cows & sheep on pasture stages
    let herdX=0,herdY=0,herdCount=0;
    for(const a of this.animals){
      if(a.id===0||a.id===1){herdX+=a.x;herdY+=a.y;herdCount++;}
    }
    if(herdCount>0){herdX/=herdCount;herdY/=herdCount;}
    const gatherWave=herdCount>1?Math.max(0,Math.sin(t*.16))*.22:0;

    this.animals.forEach((a,i)=>{
      const cycleSec=a.id===3?6.5:a.id===2?7.5:10+i%4;
      const phase=(t/cycleSec+i*.273)%1;
      let right=phase<.5;
      const u=(phase%.5)*2;
      const moveFrac=a.id===3?.55:a.id===2?.42:.46;
      let moving=u<moveFrac;
      const f=Math.min(1,u/moveFrac);
      let x=a.x+(right?-1:1)*a.walk*Math.cos(f*Math.PI);
      let y=a.y+Math.sin(phase*2*Math.PI)*a.walk*.25;
      // Occasional gentle herd gathering for cows & sheep (bounded within their safe walk radius)
      if((a.id===0||a.id===1)&&gatherWave>0){
        const gx=herdX-a.x,gy=herdY-a.y,gd=Math.max(1,Math.hypot(gx,gy));
        const shift=Math.min(a.walk*.32,gd*gatherWave);
        x+=(gx/gd)*shift;y+=(gy/gd)*shift;
      }

      let scared=false;
      if(threats&&threats.length>0){
        let pushX=0,pushY=0;
        for(const th of threats){
          if(th.dead)continue;
          const dx=(x+a.fleeX)-th.x,dy=(y+a.fleeY)-th.y;
          const d2=dx*dx+dy*dy;
          if(d2<145*145&&d2>1){
            const d=Math.sqrt(d2);
            const w=(145-d)/145;
            pushX+=(dx/d)*w*42;
            pushY+=(dy/d)*w*42;
            scared=true;
          }
        }
        const targetFx=Math.max(-46,Math.min(46,pushX));
        const targetFy=Math.max(-36,Math.min(36,pushY));
        const lerp=Math.min(1,stepDt*(scared?5.5:1.8));
        a.fleeX+=(targetFx-a.fleeX)*lerp;
        a.fleeY+=(targetFy-a.fleeY)*lerp;
        if(scared){
          moving=true;
          right=targetFx>=0;
        }
      }else{
        a.fleeX*=Math.max(0,1-stepDt*2);
        a.fleeY*=Math.max(0,1-stepDt*2);
      }

      x+=a.fleeX;y+=a.fleeY;
      const step=t*(scared?14:a.id===3?7.5:a.id===2?10:5.5)+i*1.7;
      let bounce=0,scaleY=1,tiltX=0;
      const resting=!moving&&u>=moveFrac&&u<.66;
      const foraging=!moving&&u>=.66&&u<.95;
      if(moving){
        // Rabbits hop in distinct high parabolic arcs; chickens briskly bob; cows/sheep gently stride
        bounce=a.id===3
          ?Math.pow(Math.abs(Math.sin(step)),.75)*(scared?15:11.5)
          :Math.abs(Math.sin(step))*(scared?7:a.id===2?3.2:1.8);
      }else if(foraging){
        if(a.id===2){
          // Rapid 3-tap chicken pecking motion
          const peck=Math.max(0,Math.sin(t*14+i*3));
          scaleY=1-peck*.14;
          tiltX=(right?1:-1)*peck*2.5;
        }else if(a.id===0||a.id===1){
          // Slow rhythmic cow/sheep head-down grazing
          const chew=Math.sin(t*4.5+i)*.5+.5;
          scaleY=.94+chew*.05;
        }
      }
      const frame=a.id*4+(moving?(Math.sin(step)>0?1:2):foraging?3:0);
      if(a.last!==frame){a.sprite.spriteFrame=this.art.get('pasture-'+frame)!;a.last=frame;}
      a.sprite.node.setPosition(x+tiltX,-y+bounce-(resting?1.5:0),0);
      a.sprite.node.setScale(right?1:-1,scaleY,1);
      const shScale=Math.max(.55,1-bounce/28);
      this.oval(x,y+a.size*.36,a.size*.38*shScale,a.size*.09*shScale,shadow);
    });

    // 7. Layer 11: Cozy rising chimney smoke drifting cleanly above cottages & units
    for(const [x,y] of scene.smoke){
      for(let i=0;i<5;i++){
        const p=(t*.28+i*.2)%1;
        this.ovalFg(x+28*p*p+Math.sin(t*2-p*6)*p*8,y-91*p,4+11*p,5+9*p,new Color(255,245,219,Math.round(135*(1-p))));
      }
    }

    // 8. Dancing campfire flames, royal braziers, mine lanterns & glowing crystals
    for(const [x,y,kind] of scene.lights){
      const warm=kind===28||kind===4;
      const v=y+(kind===4?32:0);
      if(warm){
        const flick=Math.sin(t*11+x)*.5+.5;
        // Pulsing firelight halo
        this.oval(x,v,28+flick*6,21+flick*4,new Color(255,146,36,52));
        // Animated dancing flame tongues
        const sway=Math.sin(t*13+x)*3;
        g.fillColor=new Color(255,118,24,215);
        g.moveTo(x-9,-v);g.lineTo(x+sway,-v+22+flick*7);g.lineTo(x+9,-v);g.close();g.fill();
        g.fillColor=new Color(255,226,96,230);
        g.moveTo(x-5,-v);g.lineTo(x+sway*.6,-v+14+flick*4);g.lineTo(x+5,-v);g.close();g.fill();
        // Rising embers
        for(let i=0;i<(low?2:5);i++){
          const p=(t*.68+i*.21)%1;
          this.oval(x+Math.sin(i*9+t*3)*11,v-6-p*56,2.2*(1-p*.4),2.4*(1-p*.4),new Color(255,218,86,Math.round(220*(1-p))));
        }
      }else{
        const pulse=Math.sin(t*3.2+x)*.5+.5;
        this.oval(x,v,26+pulse*7,20+pulse*5,new Color(88,238,255,Math.round(42+28*pulse)));
        // Twinkling crystal cross glint
        const gx=x+Math.sin(x)*.01,gy=v-8;
        const r=5+pulse*5;
        g.lineWidth=1.8;
        g.strokeColor=new Color(220,255,255,Math.round(180*pulse));
        g.moveTo(gx-r,-gy);g.lineTo(gx+r,-gy);g.moveTo(gx,-gy-r);g.lineTo(gx,-gy+r);g.stroke();
        for(let i=0;i<(low?2:4);i++){
          const p=(t*.34+i*.25)%1;
          this.oval(x+Math.sin(i*7+t*2)*18,v-p*52,2.2,2.6,new Color(148,255,250,Math.round(205*(1-p))));
        }
      }
    }

    // 9. Mine tunnel hanging lanterns & troll gate flaming torches (Stages 6, 11, 14)
    if(scene.lanterns?.length)this.drawLanterns(scene.lanterns,t,low);

    // 10. Wind-rippling watchtower flags, war banners & castle turret pennants
    if(scene.flags?.length)this.drawFlags(scene.flags,t);

    // 11. Layer 11: Dangling silk spiders on cobwebbed trees (Stages 2, 12)
    if(scene.webs?.length&&!low)this.drawWebSpiders(scene.webs,t);

    // 12. Layer 11: Swaying foreground corner canopy leaves, sunbeams, birds, butterflies, mist & fireflies
    if(!low)this.drawForegroundCanopy(t);
    this.drawAtmosphere(t,low);
  }

  private drawWaterfalls(waterfalls:number[][],t:number,low:boolean){
    const g=this.ink;
    waterfalls.forEach(([x,y,sz],idx)=>{
      // Animated cascading aqua & white water ribbons falling over cliff rocks
      const strips=low?3:6;
      for(let i=0;i<strips;i++){
        const p=(t*1.9+i/strips+idx*.3)%1;
        const rx=x-4+i*6;
        const ry=y-20+p*36;
        g.lineWidth=i%2===0?3.4:2.2;
        g.strokeColor=new Color(224,252,255,Math.round(185*(1-Math.abs(p-.5)*1.4)));
        g.moveTo(rx,-ry);
        g.lineTo(rx+4+Math.sin(t*7+i)*1.5,-ry-15);
        g.stroke();
      }
      // Churning white foam plunge pool & mist droplets
      const foamPulse=.82+.18*Math.sin(t*8+idx);
      this.oval(x+14,y+22,sz*.72*foamPulse,sz*.28*foamPulse,new Color(235,254,255,165));
      if(!low){
        for(let k=0;k<4;k++){
          const mp=(t*1.45+k*.25+idx*.2)%1;
          const mx=x+6+mp*26+Math.sin(k*5+t*3)*6;
          const my=y+20-Math.sin(mp*Math.PI)*20;
          this.oval(mx,my,4.2*(1-mp*.4),3.6*(1-mp*.4),new Color(236,254,255,Math.round(190*(1-mp))));
        }
        const ring=(t*1.1+idx*.4)%1;
        g.lineWidth=1.8;
        g.strokeColor=new Color(228,252,255,Math.round(165*(1-ring)));
        g.ellipse(x+16,-(y+22),sz*.48+ring*22,sz*.18+ring*8);
        g.stroke();
      }
    });
  }

  private drawRiverRocks(rocks:number[][],t:number){
    const g=this.ink;
    rocks.forEach(([x,y,r],idx)=>{
      // Downstream V-shaped white current foam & splash rings around mid-river boulders
      for(let i=0;i<3;i++){
        const p=(t*1.25+i/3+idx*.27)%1;
        const alpha=Math.round(185*(1-p));
        g.lineWidth=1.8;
        g.strokeColor=new Color(232,254,255,alpha);
        g.moveTo(x+r*.5,-y+r*.35);
        g.lineTo(x+r+p*26,-y+r*.35+p*10);
        g.moveTo(x+r*.5,-y-r*.35);
        g.lineTo(x+r+p*26,-y-r*.35-p*10);
        g.stroke();
      }
      const sp=(t*1.6+idx*.45)%1;
      this.oval(x+r*.8+sp*16,y-Math.sin(sp*Math.PI)*8,2.6,2.2,new Color(240,255,255,Math.round(195*(1-sp))));
    });
  }

  private drawReeds(reeds:number[][],t:number){
    const g=this.ink;
    reeds.forEach(([x,y,count],idx)=>{
      const n=Math.min(5,count);
      for(let i=0;i<n;i++){
        const ox=(i-(n-1)/2)*5.5;
        const sway=Math.sin(t*2.4+idx*.8+i*.6)*4.8;
        const h=16+(i%2)*6;
        g.lineWidth=2.0;
        g.strokeColor=new Color(56,126,44,215);
        g.moveTo(x+ox,-y);
        g.quadraticCurveTo(x+ox+sway*.5,-y+h*.55,x+ox+sway,-y+h);
        g.stroke();
        if(i%2===0){
          // Velvet brown cattail head swaying at stalk tip
          this.oval(x+ox+sway,y-h+2,2.4,5.2,new Color(118,66,32,235));
        }
      }
    });
  }

  private drawClotheslines(lines:number[][],t:number){
    const g=this.ink;
    const palette=[
      new Color(246,240,224,242), // cream linen shirt
      new Color(216,74,62,242),   // warm crimson tunic
      new Color(98,176,226,242),  // sky-blue apron
      new Color(242,198,88,242),  // ochre scarf
    ];
    lines.forEach(([x,y,w],idx)=>{
      const half=w/2;
      const topY=y-15;
      // Gently sagging rope line between the two baked wooden posts
      g.lineWidth=1.5;
      g.strokeColor=new Color(102,72,44,220);
      g.moveTo(x-half,-topY);
      g.quadraticCurveTo(x,-topY-5,x+half,-topY);
      g.stroke();
      // 4 colorful fluttering garments swaying in the breeze
      for(let i=0;i<4;i++){
        const u=(i+.5)/4;
        const gx=x-half+u*w;
        const sag=4*u*(1-u)*5;
        const gy=topY+sag;
        const sway=Math.sin(t*3.8+idx*1.7+i*1.1)*4.2;
        const gw=i===0||i===2?9:7.5;
        const gh=i===2?13:11;
        g.fillColor=palette[i%palette.length];
        g.moveTo(gx-gw*.5,-gy);
        g.lineTo(gx+gw*.5,-gy);
        g.lineTo(gx+gw*.55+sway,-gy-gh);
        g.lineTo(gx-gw*.45+sway*.85,-gy-gh+1.5);
        g.close();
        g.fill();
        g.lineWidth=1.1;
        g.strokeColor=new Color(68,46,32,190);
        g.stroke();
      }
    });
  }

  private drawWaterwheel(x:number,y:number,r:number,t:number,low:boolean){
    const g=this.ink;
    const angle=t*1.35;
    this.oval(x,y+r*.62,r*1.15,r*.32,new Color(14,48,62,115));
    g.lineWidth=7;g.strokeColor=new Color(68,38,18,240);g.circle(x,-y,r*.82);g.stroke();
    g.lineWidth=4;g.strokeColor=new Color(188,124,62,245);g.circle(x,-y,r*.82);g.stroke();
    for(let i=0;i<8;i++){
      const a=angle+i*Math.PI/4;
      const cx=Math.cos(a),sy=Math.sin(a);
      g.lineWidth=3.6;g.strokeColor=new Color(92,52,24,235);
      g.moveTo(x,-y);g.lineTo(x+cx*r,-y+sy*r);g.stroke();
      this.oval(x+cx*r*.95,y-sy*r*.95,7.5,4.2,new Color(214,154,84,240));
    }
    this.oval(x,y,9,9,new Color(62,36,18,255));
    this.oval(x,y,5,5,new Color(230,186,112,255));
    if(!low){
      for(let i=0;i<5;i++){
        const p=(t*1.4+i*.2)%1;
        const sx=x-14+p*34+Math.sin(i*5)*6;
        const sy=y+r*.55-Math.sin(p*Math.PI)*18;
        this.oval(sx,sy,3.8*(1-p*.4),3.2*(1-p*.4),new Color(230,252,255,Math.round(215*(1-p))));
      }
      const wave=(t*.9)%1;
      g.lineWidth=1.8;g.strokeColor=new Color(220,252,255,Math.round(165*(1-wave)));
      g.ellipse(x+4,-y-r*.58,r*.5+wave*18,4+wave*7);g.stroke();
    }
  }

  private drawWindmill(x:number,y:number,r:number,t:number){
    const g=this.ink;
    const angle=-t*.85;
    for(let i=0;i<4;i++){
      const a=angle+i*Math.PI/2;
      const cx=Math.cos(a),sy=Math.sin(a);
      const tx=-sy,ty=cx;
      g.fillColor=new Color(248,236,204,225);
      g.moveTo(x+cx*12,-y+sy*12);
      g.lineTo(x+cx*r,-y+sy*r);
      g.lineTo(x+cx*r+tx*15,-y+sy*r+ty*15);
      g.lineTo(x+cx*16+tx*12,-y+sy*16+ty*12);
      g.close();g.fill();
      g.lineWidth=2.2;g.strokeColor=new Color(122,74,36,230);g.stroke();
      g.lineWidth=4.2;g.strokeColor=new Color(88,48,22,245);
      g.moveTo(x,-y);g.lineTo(x+cx*(r+3),-y+sy*(r+3));g.stroke();
    }
    this.oval(x,y,10,10,new Color(74,40,18,255));
    this.oval(x,y,5.5,5.5,new Color(242,196,118,255));
  }

  private drawSwampPools(swamps:number[][],t:number,low:boolean){
    const g=this.ink;
    swamps.forEach(([x,y,r],idx)=>{
      // Rising & popping toxic lime-green swamp bubbles
      for(let i=0;i<(low?2:5);i++){
        const p=(t*.62+i*.21+idx*.37)%1;
        const bx=x+Math.sin(i*4.7+idx)*r*.65;
        const by=y+Math.cos(i*3.1+idx)*r*.38;
        if(p<.75){
          const br=2.2+p*6.5;
          this.oval(bx,by,br,br*.85,new Color(152,238,68,185));
          this.oval(bx-br*.3,by-br*.25,br*.3,br*.25,new Color(235,255,190,210));
        }else{
          const pop=(p-.75)/.25;
          g.lineWidth=1.6;
          g.strokeColor=new Color(185,255,105,Math.round(190*(1-pop)));
          g.ellipse(bx,-by,6+pop*11,4+pop*7);g.stroke();
        }
      }
      // Tiny hopping green swamp frog along the pool bank
      if(!low){
        const hopCycle=(t*.55+idx*.45)%1;
        const side=Math.floor((t*.55+idx*.45))%2===0?1:-1;
        const jumping=hopCycle<.26;
        const u=jumping?hopCycle/.26:1;
        const fx=x+side*(r*.88)*(jumping?(1-2*u):-1);
        const fy=y+r*.55-(jumping?Math.sin(u*Math.PI)*20:0);
        this.oval(fx,y+r*.55+4,6,2.5,new Color(20,42,18,110));
        this.oval(fx,fy,6.5,4.8,new Color(74,178,56,245));
        this.oval(fx+side*3,fy-3,2.2,2.2,new Color(242,248,136,245));
      }
    });
  }

  private drawAltars(altars:number[][],t:number,low:boolean){
    const g=this.ink;
    altars.forEach(([x,y,r],idx)=>{
      const pulse=.6+.4*Math.sin(t*2.6+idx);
      g.lineWidth=2.2;
      g.strokeColor=new Color(92,244,255,Math.round(145*pulse));
      g.ellipse(x,-y-4,r,r*.58);g.stroke();
      // Orbiting arcane rune nodes
      const count=low?3:6;
      for(let i=0;i<count;i++){
        const a=t*1.1+i*Math.PI*2/count+idx;
        const ox=x+Math.cos(a)*r;
        const oy=y+4+Math.sin(a)*r*.58;
        this.oval(ox,oy,5.5,5.5,new Color(96,242,255,115));
        this.oval(ox,oy,2.4,2.4,new Color(224,255,255,240));
      }
    });
  }

  private drawLanterns(lanterns:number[][],t:number,low:boolean){
    lanterns.forEach(([x,y],i)=>{
      const flick=.65+.35*Math.sin(t*9.5+i*3.7);
      this.oval(x,y,22+flick*7,18+flick*5,new Color(255,176,54,Math.round(62*flick)));
      this.oval(x,y,6+flick*2,7+flick*2,new Color(255,232,126,230));
      if(!low){
        for(let k=0;k<3;k++){
          const p=(t*.7+k*.33+i*.2)%1;
          this.oval(x+Math.sin(t*3+k*5)*6,y-4-p*32,1.8,2.2,new Color(255,212,92,Math.round(195*(1-p))));
        }
      }
    });
  }

  private drawFlags(flags:number[][],t:number){
    const g=this.ink;
    flags.forEach(([x,y,kind],i)=>{
      const col=kind===0?new Color(220,52,40,235):kind===1?new Color(44,126,220,235):new Color(52,148,238,235);
      const hi=kind===0?new Color(255,134,96,170):new Color(140,210,255,175);
      const wave1=Math.sin(t*7.2+i*1.9)*3.8;
      const wave2=Math.sin(t*7.2+i*1.9-1.5)*5.2;
      if(kind===1){
        // Hanging vertical war banner fluttering softly at the bottom hem
        g.fillColor=col;
        g.moveTo(x-13,-y);g.lineTo(x+13,-y);
        g.lineTo(x+13+wave1*.6,-y-28);g.lineTo(x+wave2*.5,-y-36);g.lineTo(x-13+wave1*.6,-y-28);
        g.close();g.fill();
        g.lineWidth=1.8;g.strokeColor=new Color(244,202,94,225);g.stroke();
      }else{
        // Horizontal pennant streaming in the breeze
        g.fillColor=col;
        g.moveTo(x,-y+5);
        g.lineTo(x+14,-y+5+wave1);
        g.lineTo(x+28,-y+2+wave2);
        g.lineTo(x+14,-y-4+wave1);
        g.lineTo(x,-y-5);
        g.close();g.fill();
        g.lineWidth=1.5;g.strokeColor=hi;
        g.moveTo(x+2,-y+2);g.lineTo(x+22,-y+1+wave2*.8);g.stroke();
      }
    });
  }

  private drawWebSpiders(webs:number[][],t:number){
    const g=this.fgInk;
    webs.forEach(([x,y,s],i)=>{
      const drop=(Math.sin(t*1.15+i*2.3)*.5+.5)*34;
      const sx=x+(i%2===0?-s*.35:s*.35);
      const topY=y-s*.15;
      const sy=topY+10+drop;
      g.lineWidth=1.1;
      g.strokeColor=new Color(235,244,248,145);
      g.moveTo(sx,-topY);g.lineTo(sx,-sy);g.stroke();
      // Tiny dangling dark spider body + legs
      this.ovalFg(sx,sy,4.2,3.4,new Color(28,24,30,235));
      this.ovalFg(sx,sy-3.5,2.4,2.2,new Color(38,32,42,235));
      g.lineWidth=1.1;g.strokeColor=new Color(28,24,30,220);
      for(const side of [-1,1]){
        g.moveTo(sx,-sy);g.lineTo(sx+side*6,-sy+2);
        g.moveTo(sx,-sy);g.lineTo(sx+side*6,-sy-2);
      }
      g.stroke();
    });
  }

  private drawForegroundCanopy(t:number){
    // Layer 11: Soft swaying foreground canopy leaf clusters tucked cleanly into outer screen corners
    const dusk=this.stage===15,night=this.stage===12,swamp=this.stage===9,autumn=this.stage===3||this.stage===6||this.stage===11||this.stage===14;
    const baseCol=night?new Color(22,38,68,145):dusk?new Color(98,52,26,135):swamp?new Color(28,68,42,140):autumn?new Color(78,86,32,135):new Color(34,78,28,140);
    const tipCol=night?new Color(54,88,136,125):dusk?new Color(172,102,42,125):swamp?new Color(74,132,58,125):autumn?new Color(156,142,54,125):new Color(98,162,48,130);
    const corners:Array<[number,number,number,number]>=[
      [26,38,1,1],[1026,38,-1,1],[28,1452,1,-1],[1024,1452,-1,-1],
    ];
    corners.forEach(([cx,cy,sx,sy],idx)=>{
      const sway=Math.sin(t*1.65+idx*1.5)*5.5;
      for(let k=0;k<3;k++){
        const lx=cx+sx*(10+k*20)+sway*(.6+k*.25);
        const ly=cy+sy*(8+k*14)+Math.cos(t*1.4+k+idx)*2.5;
        this.ovalFg(lx,ly,26-k*3,16-k*2,baseCol);
        this.ovalFg(lx+sx*6,ly-sy*3,16-k*2,10-k,tipCol);
      }
    });
  }

  private drawAtmosphere(t:number,low:boolean){
    const g=this.fgInk;
    // Warm diagonal golden forest sunbeams filtering over units & canopies (Stages 1, 4, 5, 7, 8, 13)
    // and cool silver moonbeams on Stage 12
    if(!low&&[1,4,5,7,8,12,13].includes(this.stage)){
      const moon=this.stage===12;
      for(let i=0;i<3;i++){
        const breathe=.55+.45*Math.sin(t*.75+i*2.1);
        const sx=130+i*330,sy=180+i*290;
        g.fillColor=moon
          ?new Color(168,214,255,Math.round(20*breathe))
          :new Color(255,244,178,Math.round(20*breathe));
        g.moveTo(sx-32,-sy+110);
        g.lineTo(sx+26,-sy+110);
        g.lineTo(sx+125,-sy-140);
        g.lineTo(sx+38,-sy-140);
        g.close();
        g.fill();
      }
    }

    // Sunlit butterflies in pleasant meadow/village stages (1, 4, 5, 8, 13)
    if(!low&&[1,4,5,8,13].includes(this.stage)){
      const colors=[new Color(255,224,96,225),new Color(156,228,255,220),new Color(255,188,204,215)];
      for(let i=0;i<3;i++){
        const ax=220+i*290,ay=320+((i*397)%820);
        const bx=ax+Math.sin(t*.75+i*2.1)*54;
        const by=ay+Math.sin(t*1.5+i*1.7)*26;
        const flap=.35+.65*Math.abs(Math.sin(t*11+i*2));
        const col=colors[i%colors.length];
        this.ovalFg(bx-5*flap,by,5.2*flap,3.8,col);
        this.ovalFg(bx+5*flap,by,5.2*flap,3.8,col);
        this.ovalFg(bx,by,1.4,3.4,new Color(44,30,18,200));
      }
    }

    // Drifting forest leaves or sunlit dust motes (Stages 1, 4, 5, 7, 8, 13, 15)
    if(!low&&[1,4,5,7,8,13,15].includes(this.stage)){
      const count=6;
      for(let i=0;i<count;i++){
        const lx=(i*197+t*(22+i%3*8))%1052;
        const ly=(i*251+t*(18+i%2*7))%1494;
        const col=this.stage===15?new Color(255,224,132,165):i%2===0?new Color(138,214,88,185):new Color(236,196,86,180);
        this.ovalFg(lx+Math.sin(t*2+i)*14,ly,4.8,2.5,col);
      }
    }

    // Soaring birds / dark battlefield ravens (Stages 1, 3, 4, 5, 6, 7, 8, 11, 13, 14, 15)
    if(!low&&[1,3,4,5,6,7,8,11,13,14,15].includes(this.stage)){
      const darkBird=[3,11,14,15].includes(this.stage);
      for(let i=0;i<2;i++){
        const dir=i===0?1:-1;
        const raw=((t*(34+i*11)+i*520)%1240);
        const bx=dir>0?raw-90:1140-raw;
        const by=180+i*280+Math.sin(t*1.3+i*3)*22;
        const wing=Math.sin(t*(6.2+i)+i*2)*7;
        g.lineWidth=2.4;
        g.strokeColor=darkBird?new Color(38,26,24,195):new Color(42,56,48,175);
        g.moveTo(bx-13,-by+wing);
        g.quadraticCurveTo(bx-5,-by+Math.abs(wing)*.4+2,bx,-by);
        g.quadraticCurveTo(bx+5,-by+Math.abs(wing)*.4+2,bx+13,-by+wing);
        g.stroke();
      }
    }

    // Stage 7 (狼嚎山谷): intermittent blinking amber wolf eyes peering from dark edge shadows
    if(this.stage===7&&!low){
      const dens=[[58,420],[988,610],[66,940]];
      dens.forEach(([ex,ey],i)=>{
        const cycle=(t*.42+i*.35)%1;
        if(cycle>.15&&cycle<.72){
          const blink=Math.abs(cycle-.45)<.04?0:1;
          if(blink){
            this.ovalFg(ex-5,ey,2.8,1.8,new Color(255,212,64,225));
            this.ovalFg(ex+5,ey,2.8,1.8,new Color(255,212,64,225));
          }
        }
      });
    }

    // Drifting mist / swamp miasma / night fog (Stages 2, 9, 12)
    if(!low&&(this.stage===2||this.stage===9||this.stage===12)){
      const mistCol=this.stage===9?new Color(148,218,128,32):this.stage===12?new Color(142,164,248,36):new Color(224,238,236,32);
      for(let i=0;i<5;i++){
        const mx=((i*240+t*(14+i*3))%1280)-110;
        const my=220+i*245+Math.sin(t*.7+i)*18;
        this.ovalFg(mx,my,125,36,mistCol);
      }
    }

    // Glowing fireflies & arcane motes (Stages 2, 9, 10, 12)
    if(this.stage===12||this.stage===2||this.stage===9||this.stage===10){
      const count=low?8:this.stage===12?24:18;
      for(let i=0;i<count;i++){
        const light=Math.sin(t*1.8+i*4)*.5+.5;
        const x=45+(i*347)%951+Math.sin(i+t*.6)*18,y=117+(i*139)%1245+Math.sin(t+i)*12;
        const cyan=this.stage===10||(this.stage===12&&i%2===0);
        this.ovalFg(x,y,7.5,7.5,cyan?new Color(116,238,255,Math.round(46*light)):new Color(168,245,128,Math.round(42*light)));
        this.ovalFg(x,y,2.2,2.2,cyan?new Color(220,255,255,Math.round(240*light)):new Color(248,255,162,Math.round(235*light)));
      }
    }

    // Drifting battlefield ash & sparks (Stages 3, 11, 14, 15)
    if(!low&&[3,11,14,15].includes(this.stage)){
      for(let i=0;i<10;i++){
        const ax=(i*137+t*(16+i%3*6))%1052;
        const ay=1494-((i*181+t*(32+i%4*9))%1494);
        const col=i%3===0?new Color(255,168,62,205):new Color(185,172,162,140);
        this.ovalFg(ax+Math.sin(t*2+i)*12,ay,2.6,2.6,col);
      }
    }
  }

  private oval(x:number,y:number,w:number,h:number,color:Color){
    const g=this.ink;g.fillColor=color;g.ellipse(x,-y,w,h);g.fill();
  }

  private ovalFg(x:number,y:number,w:number,h:number,color:Color){
    const g=this.fgInk;g.fillColor=color;g.ellipse(x,-y,w,h);g.fill();
  }

  private stream(t:number,low:boolean){
    const {river,bridges}=scenes[this.stage],g=this.ink;
    const water=(x:number)=>this.stage===5?river:river+16*Math.sin(x/104)+(this.stage===9&&x<300?45*(1-Math.cos(Math.PI*(300-x)/300)):this.stage===9&&x>820?52.5*(1-Math.cos(Math.PI*(x-820)/232)):0);
    const visible=(x:number)=>bridges.every(b=>Math.abs(x-b)>(this.stage===5?100:83))
      &&(this.stage!==5||![137,609,969].some(stone=>Math.abs(x-stone)<42));
    const swamp=this.stage===9;
    // Swaying underwater dark-emerald waterweed fronds waving with the river current
    if(!low){
      for(let i=0;i<14;i++){
        const wx=58+i*72;
        if(!visible(wx))continue;
        const wy=water(wx)+((i%3)-1)*18;
        const sway=Math.sin(t*2.6+i*1.3)*6.5;
        g.lineWidth=2.6;
        g.strokeColor=swamp?new Color(46,96,42,135):new Color(24,116,84,135);
        g.moveTo(wx,-wy);
        g.quadraticCurveTo(wx+10,-wy+sway*.5,wx+20,-wy+sway);
        g.stroke();
      }
    }
    // Flowing sunlit water current ribbons
    for(let i=0;i<(low?24:56);i++){
      const x=(i*181+t*((swamp?26:48)+i%4*8))%1052;
      if(x<16||x>1031||!visible(x))continue;
      const d=(i*29%68)-34+Math.sin(i+2*t)*2;
      const w=6+i%12;
      g.lineWidth=i%3===0?2.8:1.7;
      g.strokeColor=swamp
        ?new Color(162,226,158,Math.round(78+48*Math.sin(i+t*2.4)))
        :new Color(196,255,250,Math.round(92+64*Math.sin(i+t*3)));
      g.moveTo(x-w,-water(x-w)-d);
      g.lineTo(x,-water(x)-d-1.5);
      g.lineTo(x+w,-water(x+w)-d);g.stroke();
    }
    // Schooling swimming fish (2 tight multi-fish schools + independent fish, tail-wagging, occluded under bridges)
    const fishCount=low?5:12;
    for(let i=0;i<fishCount;i++){
      const school=Math.floor(i/3);
      const member=i%3;
      const dir=school%2===0?1:-1;
      const baseSpeed=18+(school%3)*5;
      const x=((school*245+member*22+dir*t*baseSpeed)%1080+1080)%1080-14;
      if(!visible(x)||x<17||x>1035)continue;
      const y=water(x)+Math.sin(t*1.4+school+member*.5)*7+(member-1)*11+(school%2===0?-6:6);
      const wiggle=Math.sin(t*11+i*1.3)*4.2;
      const body=swamp
        ?(i%2?new Color(118,162,74,210):new Color(38,76,56,195))
        :(school%2===0?new Color(255,168,72,235):new Color(26,96,114,210));
      this.oval(x+2,y+4,10,3.5,new Color(10,43,72,82));
      g.fillColor=body;
      g.moveTo(x-5*dir,-y);g.lineTo(x-15*dir,-y+wiggle+4);
      g.lineTo(x-15*dir,-y+wiggle-4);g.close();g.fill();
      this.oval(x,y,8.8,4.0,body);
      this.oval(x+dir*4,y-1,1.3,1.3,new Color(243,248,202,220));
    }
    // Occasional leaping fish (2 alternating spots across Stages 4, 5, 7) or rising creek bubbles (Stage 9)
    if(!low&&!swamp){
      const spots=this.stage===4?[270,845]:this.stage===7?[330,710]:[460,565];
      spots.forEach((jx,sIdx)=>{
        const jumpPeriod=5.2+sIdx*1.3;
        const cycle=((t+sIdx*2.4)%jumpPeriod)/jumpPeriod;
        if(!visible(jx))return;
        const jy=water(jx);
        if(cycle<.24){
          const u=cycle/.24;
          const lx=jx-22+u*44;
          const arc=Math.sin(u*Math.PI)*34;
          const col=new Color(255,196,92,245);
          this.oval(lx,jy-arc,8.8,4.3,col);
          this.oval(lx-7,jy-arc+2,4.6,3.1,col);
          if(u<.18||u>.82){
            g.lineWidth=1.8;g.strokeColor=new Color(235,255,255,195);
            g.ellipse(lx,-jy,8+u*10,3+u*4);g.stroke();
          }
        }else if(cycle<.42){
          const r=(cycle-.24)/.18;
          g.lineWidth=1.7;g.strokeColor=new Color(230,255,255,Math.round(170*(1-r)));
          g.ellipse(jx+22,-jy,6+r*22,2.5+r*9);g.stroke();
        }
      });
    }
    if(!low&&swamp){
      for(let i=0;i<6;i++){
        const bx=90+i*170;
        if(!visible(bx))continue;
        const p=(t*.7+i*.19)%1;
        const by=water(bx)+(i%2===0?-14:16);
        g.lineWidth=1.5;g.strokeColor=new Color(176,246,108,Math.round(175*(1-p)));
        g.ellipse(bx,-by,3+p*11,2+p*6);g.stroke();
      }
    }
    // Bridge downstream wake ripples
    if(!low)for(const b of bridges){
      const x=b+(this.stage===5?102:78);
      for(let i=0;i<3;i++){
        const p=(t*.85+i/3)%1;
        g.strokeColor=new Color(225,255,255,Math.round(175*(1-p)));g.lineWidth=1.7;
        g.ellipse(x+p*24,-water(x)+Math.sin(i*4)*19,3+p*9,1+p*4);g.stroke();
      }
    }
  }
}
