// Model data and the runtime are fetched from the same origin.
async function fetchOK(url) {
  const r = await fetch(url);
  if (!r.ok) throw Error(url + " HTTP " + r.status);
  return r;
}
export async function json(url) { return (await fetchOK(url)).json(); }
export async function bytes(url) { return (await fetchOK(url)).arrayBuffer(); }

const table = Float32Array.from({length:65536}, (_,i) => {
  const s = (i & 32768) ? -1 : 1, e=(i>>10)&31, m=i&1023;
  if (e===31) return m?NaN:s*Infinity;
  return e ? s*2**(e-15)*(1+m/1024) : s*m*2**-24;
});
function expand(buf) {
  const v=new Uint16Array(buf), a=new Float32Array(v.length);
  for(let i=0;i<a.length;i++) a[i]=table[v[i]];
  return a;
}
function requireOK(ok,why) { if(!ok) throw Error(why); }
export async function create(domain,variant,ep,threads=1,baseURL="./",cacheName=null){
  const base=new URL(baseURL,self.location.href);
  requireOK(base.origin===self.location.origin,"same-origin assets required");
  const root=new URL(domain+"/",base).href;
  let cache;
  if(cacheName && self.caches){
    try {cache=await caches.open(cacheName);} catch { /* Storage is optional. */ }
  }
  const meta=await json(root+"assets.json");
  const native=await json(root+"native.json");
  requireOK(native.variants[variant]?.valid && native.variants[variant].count===native.count,"unqualified variant "+variant);
  const [mode,rhoMode]=variant.split("-"), pre=mode.startsWith("pre");
  const ort=await import(ep==="webgpu"?"./vendor/ort.webgpu.min.mjs":"./vendor/ort.wasm.min.mjs");
  ort.env.wasm.numThreads=self.crossOriginIsolated?threads:1;
  ort.env.wasm.wasmPaths=new URL("./vendor/",self.location.href).href;
  ort.env.wasm.proxy=false;
  let loaded=0, lastNotice=-Infinity;
  const setupBytes=Object.entries(meta.files).filter(([file])=>!/^\d+\./.test(file))
    .reduce((sum,[,desc])=>sum+desc.bytes,0);
  function progress(done,force=false){
    if(!cacheName || loaded>=setupBytes)return;
    if(force || performance.now()-lastNotice>=100){
      lastNotice=performance.now();
      self.postMessage({type:"progress",loaded:Math.min(done,setupBytes),total:setupBytes});
    }
  }
  progress(0,true);
  async function get(filename){
    const desc=meta.files[filename];
    const key=root+filename+"?sha256="+desc.sha256;
    const hit=cache?await cache.match(key).catch(()=>null):null;
    let buf;
    if(cacheName && !hit){
      const response=await fetchOK(key);
      if(response.body){
        const reader=response.body.getReader(),payload=new Uint8Array(desc.bytes);
        let offset=0;
        for(;;){
          const {value,done}=await reader.read();
          if(done)break;
          payload.set(value,offset);offset+=value.length;
          progress(loaded+offset);
        }
        requireOK(offset===desc.bytes,"incomplete "+filename);
        buf=payload.buffer;
      }else buf=await response.arrayBuffer();
    }else buf=hit?await hit.arrayBuffer():await bytes(root+filename);
    requireOK(buf.byteLength===desc.bytes,"length "+filename);
    const h=Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256",buf)),n=>n.toString(16).padStart(2,"0")).join("");
    if(h!==desc.sha256 && cache)await cache.delete(key).catch(()=>false);
    requireOK(h===desc.sha256,"hash "+filename);
    if(cache && !hit)await cache.put(key,new Response(buf)).catch(()=>{});
    progress(loaded+buf.byteLength,true);
    loaded+=buf.byteLength;
    return buf;
  }
  async function graph(name,half){
    const cfg={executionProviders:[ep],graphOptimizationLevel:"all"};
    if(half){
      const info=meta.graphs[name];
      const f32=expand(await get(name+"16.f16"));
      requireOK(f32.byteLength===info.bytes,"packed bytes");
      cfg.externalData=[{path:info.location,data:new Uint8Array(f32.buffer)}];
    }
    const data=new Uint8Array(await get(name+(half?"16":"")+".onnx"));
    return ort.InferenceSession.create(data,cfg);
  }
  const prior=new Float32Array(await get("prior.bin"));
  const rho=await graph("rho",rhoMode==="rho16");
  const phi=pre?null:await graph("phi",mode==="phi16");
  const positions=pre?null:new Float32Array(await get("positions.bin"));
  const nodes=meta.nodes,k=8*nodes,g=meta.side,plane=g*g,volume=256*plane;
  const tensor=(v,dims)=>new ort.Tensor("float32",v,dims);
  const dims=[1,256,g,g], banks=new Map();
  async function loadSample(id){
    if(banks.has(id))return;
    requireOK(meta.ids.includes(id),"unrecognized sample");
    const values=[];
    if(pre){
      const buf=await get(id+".packets"+mode.slice(-2));
      const arr=mode==="pre16"?expand(buf):new Float32Array(buf);
      requireOK(arr.length===2*k*volume,"packet length");
      for(let t=0;t<k*2;t++) values.push(arr.subarray(t*volume,(t+1)*volume));
    } else {
      const z=new Float32Array(await get(id+".z"));
      for(let j=0;j<nodes;j++){
        const pos=new Float32Array(4096);
        for(let s=0;s<8;s++) pos.set(positions.subarray(j*512,(j+1)*512),s*512);
        const outs=await phi.run({z:tensor(z.subarray(j*512,(j+1)*512),[8,64]),pos:tensor(pos,[8,512])});
        const d=await outs.delta.getData(),w=await outs.weight.getData();
        for(let s=0;s<8;s++){
          values.push(d.slice(s*volume,(s+1)*volume),w.slice(s*volume,(s+1)*volume));
        }
        outs.delta.dispose();outs.weight.dispose();
      }
    }
    banks.set(id,values);
  }
  const H=new Float32Array(volume),P=new Float32Array(volume),C=new Float32Array(147);
  const mask=new Uint8Array(k);
  let current=null,donor=null,edits=0,rebuilds=0;
  function reset(){
    H.set(prior.subarray(0,volume));P.set(prior.subarray(volume));C.fill(0);mask.fill(0);edits=0;
  }
  function adjust(t,id,sign){
    const arr=banks.get(id), d=arr[2*t],w=arr[2*t+1];
    for(let i=0;i<volume;i++){H[i]+=sign*d[i];P[i]+=sign*w[i];}
  }
  function area(t,sign){
    const j=t>>3,band=(t&7)<4?1:2;
    for(let c=0;c<7;c++){
      const v=sign*Math.max(0,Math.min(14*j+14,10*c+10)-Math.max(14*j,10*c))/10;
      for(let r=0;r<7;r++){C[r*7+c]+=v/8;C[49*band+r*7+c]+=v/4;}
    }
  }
  async function update(req,force=false){
    const {sampleId,donorId,mask:next}=req;
    requireOK(next.length===k && next.every(x=>x===0||x===1||x===2),"mask");
    if(next.includes(2))requireOK(meta.ids.includes(donorId)&&donorId!==sampleId,"donor");
    const changed=next.some((v,i)=>v!==mask[i]||(v===2&&donor!==donorId));
    if(current!==sampleId||force||(edits>=128 && changed)){reset();rebuilds++;}
    await loadSample(sampleId);
    if(next.includes(2))await loadSample(donorId);
    for(let t=0;t<k;t++){
      const a=mask[t],b=next[t];
      if(a===b && (a!==2||donor===donorId))continue;
      if(a)adjust(t,a===2?donor:sampleId,-1);
      if(b)adjust(t,b===2?donorId:sampleId,1);
      if(g===7 && !!a!==!!b)area(t,b?1:-1);
      mask[t]=b;
    }
    current=sampleId;donor=donorId;if(changed)edits++;
    if(!mask.some(Boolean))reset();
    for(const id of banks.keys())if(id!==current && id!==donor)banks.delete(id);
    for(let i=0;i<volume;i++)requireOK(P[i]>0&&Number.isFinite(P[i])&&Number.isFinite(H[i]),"invalid H or P");
  }
  async function render(req,force=false){
    await update(req,force);
    const feeds={H:tensor(H,dims),P:tensor(P,dims)};
    if(g===7)feeds.coverage=tensor(C.map(v=>Math.min(1,Math.max(0,v))),[1,3,7,7]);
    const out=await rho.run(feeds);
    const image=(await out.image.getData()).slice();
    out.image.dispose();
    const psnr=null;
    const evidence=new Float32Array(plane);
    const id=req.focusId;
    const focus=mask[id]?banks.get(mask[id]===2?donor:current)[2*id]:null;
    const footprint=focus?new Float32Array(plane):null;
    for(let i=0;i<volume;i++){
      evidence[i%plane]+=P[i];
      if(focus)footprint[i%plane]+=Math.abs(focus[i])/256;
    }
    return {domain,sampleId:current,revision:req.revision,width:meta.image,height:meta.image,image,evidence,footprint,psnr};
  }
  return {render,update,meta,H,P,C,loaded:()=>loaded,rebuilds:()=>rebuilds,
    release:async()=>{await rho.release();if(phi)await phi.release();}};
}
