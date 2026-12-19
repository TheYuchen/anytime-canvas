import {create} from "./engine.mjs";
let engine,pending,busy=false;
const fail=e=>postMessage({type:"error",error:String(e.stack||e)});
async function respond(req){
  if(req.type==="init"){
    if(engine)await engine.release();
    engine=await create(req.domain,req.variant,req.ep,req.threads,req.baseURL,req.cacheName);
    postMessage({type:"ready",loaded:engine.loaded()});
  } else {
    const start=performance.now();
    const msg=await engine.render(req);
    postMessage({...msg,type:"frame",ms:performance.now()-start,loaded:engine.loaded()},[msg.image.buffer,msg.evidence.buffer,...(msg.footprint?[msg.footprint.buffer]:[])]);
  }
}

onmessage=async e=>{
  pending=e.data;
  if(busy)return;
  busy=true;
  try{while(pending){const req=pending;pending=null;await respond(req);}}
  catch(e){fail(e);}
  finally{busy=false;}
};
