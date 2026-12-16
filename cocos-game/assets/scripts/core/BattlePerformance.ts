import type { EnemyInstance } from '../config/GameTypes';

// Each bit is the index in the current frame's enemy array. Scanning in index
// order keeps equal-score targeting identical across cell boundaries.
export class EnemyGrid {
  private cells=new Map<number,Uint32Array>();
  private used:Uint32Array[]=[];
  private mask=new Uint32Array(5);
  private result:EnemyInstance[]=[];
  private active=false;
  private size=160;

  rebuild(enemies:EnemyInstance[]){
    this.active=enemies.length>=32&&enemies.length<=160;
    if(!this.active)return;
    for(const bits of this.used)bits.fill(0);
    this.used.length=0;
    for(let i=0;i<enemies.length;i++){
      const e=enemies[i];
      if(e.dead)continue;
      const key=Math.floor(e.y/this.size)*65536+Math.floor(e.x/this.size);
      let cell=this.cells.get(key);
      if(!cell){cell=new Uint32Array(5);this.cells.set(key,cell);}
      if(!(cell[0]|cell[1]|cell[2]|cell[3]|cell[4]))this.used.push(cell);
      cell[i>>>5]|=1<<(i&31);
    }
  }

  invalidate(){this.active=false;}

  candidates(enemies:EnemyInstance[],x:number,y:number,range:number){
    if(!this.active||range>480)return enemies;
    this.mask.fill(0);
    const x1=Math.floor((x-range)/this.size),x2=Math.floor((x+range)/this.size);
    const y1=Math.floor((y-range)/this.size),y2=Math.floor((y+range)/this.size);
    for(let row=y1;row<=y2;row++)for(let col=x1;col<=x2;col++){
      const cell=this.cells.get(row*65536+col);
      if(cell)for(let i=0;i<5;i++)this.mask[i]|=cell[i];
    }
    this.result.length=0;
    for(let i=0;i<5;i++){
      let bits=this.mask[i];
      while(bits){
        const index=31-Math.clz32(bits&-bits);
        this.result.push(enemies[i*32+index]);
        bits&=bits-1;
      }
    }
    return this.result;
  }
}

export class QualityController {
  reduced=false;
  private time=0;
  private frames=0;
  private lowFpsStreak=0;
  private recovery=0;
  sample(dt:number,mode='auto'){
    if(mode!=='auto'){
      this.reduced=mode==='low';
      this.time=this.frames=this.lowFpsStreak=this.recovery=0;
      return;
    }
    if(dt<=0||dt>.5)return;
    this.time+=dt;this.frames++;
    if(this.time<1)return;
    const fps=this.frames/this.time;
    this.recovery=fps>48?this.recovery+1:0;
    if(fps<38){
      this.lowFpsStreak++;
      if(this.lowFpsStreak>=3)this.reduced=true;
    }else{
      this.lowFpsStreak=0;
    }
    if(this.recovery>=4)this.reduced=false;
    this.time=this.frames=0;
  }
}
