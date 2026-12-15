// Run from cocos-game after rebuilding the atlases. Requires ffmpeg.
const assert=require('node:assert/strict');
const {execFileSync}=require('node:child_process');
const {createHash}=require('node:crypto');
const manifest=require('../assets/resources/enemies/animations.json');
const width=160,height=192,pitch=width+2;
let total=0;
for(const {id,clips} of manifest.enemies){
  const move=clips.move;
  if(!move.stride)continue;
  const file=move.frames[0].sprite;
  const pixels=execFileSync('ffmpeg',['-v','error','-i','assets/resources/'+file,
    '-pix_fmt','rgba','-f','rawvideo','-'],{maxBuffer:18000000});
  const seen=new Set();
  for(const {cell} of move.frames){
    const mask=new Uint8Array(pitch*(height+2));
    const hash=createHash('sha256');
    for(let y=0;y<height;y++){
      const offset=((Math.floor(cell/4)*height+y)*width*4+cell%4*width)*4;
      hash.update(pixels.subarray(offset,offset+4*width));
      for(let x=0;x<width;x++){
        if(pixels[offset+4*x+3]<90)continue;
        mask[(y+1)*pitch+x+1]=1;
        assert.ok(x&&y&&x<width-1&&y<height-1,id+' touches edge at '+cell);
      }
    }
    seen.add(hash.digest('hex'));
    const parts=[];
    for(let i=0;i<mask.length;i++){
      if(!mask[i])continue;
      const queue=[i];mask[i]=0;
      for(let j=0;j<queue.length;j++){
        for(const d of [-pitch-1,-pitch,-pitch+1,-1,1,pitch-1,pitch,pitch+1]){
          const n=queue[j]+d;
          if(mask[n]){mask[n]=0;queue.push(n);}
        }
      }
      parts.push({size:queue.length,x:i%pitch-1,y:Math.floor(queue[0]/pitch)-1});
    }
    parts.sort((a,b)=>b.size-a.size);
    assert.ok(parts[0]?.size>500,id+' empty at '+cell);
    for(const part of parts.slice(1)){
      // The original bomber has isolated sparks above its fuse.
      assert.ok(id==='forest-10'&&part.x>=23&&part.x<=75&&part.y>=27&&part.y<=56&&part.size<=13,id+' detached fragment at '+cell);
    }
    total++;
  }
  assert.equal(seen.size,move.frames.length,id+' has a repeated pose');
}
console.log(total+' poses passed silhouette, margin and unique frame checks');
