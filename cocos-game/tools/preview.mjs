// Local development preview. Uses an existing Creator web-mobile engine export;
// reloads current TypeScript and raw assets. Not a replacement for a release build.
import fs from 'node:fs';
import path from 'node:path';
import {createRequire} from 'node:module';
import {fileURLToPath} from 'node:url';
const require=createRequire(import.meta.url);
const ts=require('C:/ProgramData/cocos/editors/Creator/3.8.8/resources/app.asar.unpacked/node_modules/typescript');
const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..');
const src=path.join(root,'assets/scripts');
const res=path.join(root,'assets/resources');
const out=path.join(root,'build/forest-local');
const base=path.join(root,'build/deepseek-follow-check');
fs.mkdirSync(out,{recursive:true});
for(const dir of ['src','cocos-js','assets/internal','assets/main','assets/resources']){
  fs.cpSync(path.join(base,dir),path.join(out,dir),{recursive:true,filter:p=>!p.includes('resources'+path.sep+'native')});
}
for(const f of ['application.js','index.js','index.html','style.css'])fs.copyFileSync(path.join(base,f),path.join(out,f));
fs.cpSync(res,path.join(out,'raw'),{recursive:true,filter:p=>!p.endsWith('.meta')});
const keys=fs.readdirSync(path.join(res,'sfx')).filter(x=>x.endsWith('.wav'));
const modules=[];
for(const file of fs.readdirSync(src,{recursive:true}).filter(x=>x.endsWith('.ts'))){
  const id=file.replaceAll('\\','/').slice(0,-3);
  const code=fs.readFileSync(path.join(src,file),'utf8');
  const js=ts.transpileModule(code,{compilerOptions:{target:ts.ScriptTarget.ES2020,module:ts.ModuleKind.CommonJS,experimentalDecorators:true}}).outputText;
  modules.push(JSON.stringify(id)+':function(require,exports){\n'+js+'\n}');
}
function boot(cc,modules,keys){
  const cache={};
  const frames=new Map();
  const raw=Object.create(cc);
  const loadImage=key=>{
    const file='raw/'+key+((key.endsWith('/meadow')||key.startsWith('art/')&&key!=='art/props'&&key!=='art/pasture'&&!key.startsWith('art/element-'))?'.jpg':'.png');
    const cached=frames.get(file);
    if(cached){
      return cached.then(sf=>{
        if(sf&&sf.isValid&&sf.texture&&sf.texture.isValid)return sf;
        frames.delete(file);
        return loadImage(key);
      },()=>{
        frames.delete(file);
        return loadImage(key);
      });
    }
    const task=new Promise((ok,fail)=>{
      const img=new Image();
      img.onload=()=>{
        const t=new cc.Texture2D();
        t.image=new cc.ImageAsset(img);
        const frame=new cc.SpriteFrame();
        frame.texture=t;
        ok(frame);
      };
      img.onerror=()=>fail(Error(file));
      img.src=window.rawImage(file);
    });
    frames.set(file,task);
    return task;
  };
  Object.defineProperty(raw,'resources',{value:{
    load(key,Type,callback){
      if(Type===cc.EffectAsset){callback(new Error('EffectAsset runtime fallback'));return;}
      const task=Type===cc.JsonAsset?fetch('raw/'+key+'.json').then(r=>r.json()).then(json=>({json})):loadImage(key.replace(/\/spriteFrame$/,''));
      task.then(asset=>callback(null,asset),callback);
    },
    loadDir(key,Type,callback){
      Promise.all(keys.map(name=>new Promise(ok=>{
        cc.assetManager.loadRemote(new URL('raw/sfx/'+name,location.href).href,{ext:'.wav'},(err,clip)=>{
          if(err)console.warn(name,err);
          if(clip)clip.name=name.slice(0,-4);
          ok(clip);
        });
      }))).then(items=>callback(null,items.filter(Boolean)));
    }
  }});
  function load(id){
    if(id==='cc')return raw;
    if(cache[id])return cache[id];
    const exports=cache[id]={};
    const relative=key=>{
      if(!key.startsWith('.'))return load(key);
      const p=id.split('/');p.pop();
      for(const part of key.split('/'))if(part==='..')p.pop();else if(part!=='.')p.push(part);
      return load(p.join('/'));
    };
    modules[id](relative,exports);
    return exports;
  }
  cc.cclegacy._RF.push({},'a1b2cPUERFCIoMzAAAAAAAB','GameBootstrap',undefined);
  window.__TD_CC__=cc;
  try{load('GameBootstrap');}finally{cc.cclegacy._RF.pop();}
}
fs.writeFileSync(path.join(out,'assets/main/index.js'),
  'System.register("virtual:///prerequisite-imports/main",["cc"],function(){let cc;return{setters:[m=>cc=m],execute:function(){('+boot.toString()+')(cc,{'+modules.join(',\n')+'},'+JSON.stringify(keys)+');}}});');
console.log(out);
// Inline the package payload for offline builds. JS modules still use standard script tags.
const bank={};
for(const f of fs.readdirSync(out,{recursive:true})){
  const file=path.join(out,f);
  if(!fs.statSync(file).isFile()||!/\.(json|bin|png|jpg|wav|wasm|cconb)$/i.test(f))continue;
  bank[f.replaceAll('\\','/')]=fs.readFileSync(file).toString('base64');
}
function offline(data){
  const base=new URL('.',location.href).href;
  function find(input){
    const url=new URL(input,base).href;
    return url.startsWith(base)?data[decodeURIComponent(url.slice(base.length).split('?')[0])]:undefined;
  }
  const original=window.fetch;
  window.fetch=(url,opts)=>{
    const v=find(url);
    return v?original('data:'+(String(url).endsWith('.wasm')?'application/wasm':'application/octet-stream')+';base64,'+v):original(url,opts);
  };
  const open=XMLHttpRequest.prototype.open;
  XMLHttpRequest.prototype.open=function(verb,url,...rest){
    const v=find(url);
    return open.call(this,verb,v?'data:application/octet-stream;base64,'+v:url,...rest);
  };
  window.rawImage=key=>'data:image/'+(key.endsWith('.jpg')?'jpeg':'png')+';base64,'+find(key);
}
fs.writeFileSync(path.join(out,'payload.js'),'('+offline.toString()+')('+JSON.stringify(bank)+');');
const html=fs.readFileSync(path.join(base,'index.html'),'utf8')
.replace('<script src="src/import-map.json" type="systemjs-importmap" charset="utf-8"> </script>',
'<script src="payload.js"></script><script type="systemjs-importmap">{"imports":{"cc":"./cocos-js/cc.js"}}</script>');
fs.writeFileSync(path.join(out,'index.html'),html);

