// Offline sprite atlas compiler. Run from cocos-game.
const fs=require('node:fs'), cp=require('node:child_process'),crypto=require('node:crypto');
const dir='assets/resources/enemies/', manifest=dir+'animations.json';
const json=JSON.parse(fs.readFileSync(manifest,'utf8'));
const units=['goblin-grunt','swift-spider','shield-goblin','forest-3','goblin-shaman','goblin-giant',...Array.from({length:11},(_,i)=>'forest-'+(i+6))];
const strides=[0,0,112,172,96,132,238,238,132,88,161,199,128,137,130,122];
cp.execFileSync('C:/Windows/Microsoft.NET/Framework64/v4.0.30319/csc.exe',['/nologo','/optimize+','/out:build\\EnemyGaits.exe','tools\\EnemyGaits.cs'],{stdio:'inherit'});
for(let i=2;i<16;i++){
 const id=units[i],unit=json.enemies.find(e=>e.id===id);
 const source=id.startsWith('forest')?'forest/'+id:id+'/walk-1';
 const rel='forest/gait-'+i+'.png';
 const count=i===15?32:[5,12,13,14].includes(i)?20:12;
 const height=count/4*192;
 const scratch='build/gait-'+i+'.png';
 cp.execFileSync('build/EnemyGaits.exe',[String(i),String(strides[i]),dir+source+'.png',scratch,String(count)],{stdio:'inherit'});
 cp.execFileSync('ffmpeg',['-v','error','-y','-i',scratch,'-filter_complex','split[x][y];[x]palettegen=reserve_transparent=1[p];[y][p]paletteuse=dither=none:alpha_threshold=90','-pix_fmt','pal8','-frames:v','1',dir+rel],{stdio:'inherit'});
 const metaPath=dir+rel+'.meta';
 {
   const uuid=fs.existsSync(metaPath)?JSON.parse(fs.readFileSync(metaPath)).uuid:crypto.randomUUID();
   const meta=JSON.parse(fs.readFileSync(dir+'forest/forest-3.png.meta','utf8'));
   const f=meta.subMetas.f9941.userData;f.packable=false;
   f.width=f.rawWidth=640;f.height=f.rawHeight=height;
   const v=f.vertices;
   for(const k of ['maxPos','minPos','rawPosition'])v[k]=v[k].map((x,j)=>Math.sign(x)*(j%3===0?320:height/2));
   v.uv=[0,height,640,height,0,0,640,0];
   fs.writeFileSync(metaPath,JSON.stringify(meta,null,2).replaceAll(meta.uuid,uuid).replaceAll('forest-3','gait-'+i)+'\n');
 }
 unit.clips.move={loop:true,stride:strides[i],frames:Array.from({length:count},(_,cell)=>({sprite:'enemies/'+rel,cell,ms:70}))};
}
const totem=json.enemies.find(e=>e.id==='forest-16');
totem.clips.move=totem.clips.idle;
fs.writeFileSync(manifest,JSON.stringify(json,null,2)+'\n');
