// Optional Pages adapter. Import from the static site; do not autoload weights.
export async function liveOptions(baseURL="./live/v1.0/"){
  const base=new URL(baseURL,document.baseURI);
  if(base.origin!==location.origin || !window.isSecureContext)return null;
  try{
    const res=await fetch(new URL("index.json",base),{cache:"no-cache"});
    if(!res.ok)return null;
    const cfg=await res.json();
    if(cfg.version!=="v1.0")return null;
    return {base,cfg};
  }catch{return null;}
}

export function openLive(options,domain,ep,onFrame,onFallback){
  const {base,cfg}=options;
  if(!cfg.domains[domain]){onFallback("Replay only");return null;}
  const worker=new Worker(new URL("runtime/worker.mjs",base),{type:"module"});
  let revision=0,ready=false;
  const stop=()=>{worker.terminate();ready=false;};
  function fallback(msg){stop();onFallback(msg);}
  worker.onerror=e=>fallback(e.message);
  worker.onmessage=({data})=>{
    if(data.type==="error")return fallback(data.error);
    if(data.type==="progress"){onFrame(data);return;}
    if(data.type==="ready"){ready=true;onFrame({...data,ep});}
    if(data.type==="frame"&&data.domain===domain&&data.revision===revision)onFrame(data);
  };
  worker.postMessage({type:"init",domain,ep,variant:cfg.domains[domain].variant,baseURL:base.href,
    cacheName:"anytime-live-"+cfg.version,threads:crossOriginIsolated?4:1});
  return {stop,send({sampleId,donorId,mask,focusId}){
    if(!ready)throw Error("Load the model first");
    worker.postMessage({type:"frame",domain,sampleId,donorId,mask,focusId,revision:++revision});
  }};
}
