function sameOrigin(req){
 const origin=req.headers.origin;if(!origin)return false;
 try{const u=new URL(origin);if(u.protocol!=="https:"||u.username||u.password||u.port||u.pathname!=="/"||u.search||u.hash)return false;
 const h=u.hostname.toLowerCase(),allowed=h==="super-it-world-vm.vercel.app"||/^super-it-world-[a-z0-9-]+-iknow1\.vercel\.app$/.test(h);
 const hosts=[req.headers["x-forwarded-host"],req.headers.host].filter(Boolean).flatMap(v=>String(v).split(",")).map(v=>{try{return new URL("https://"+v.trim()).hostname.toLowerCase()}catch{return ""}});
 return allowed&&hosts.includes(h);}catch{return false;}
}
const send=(res,status,data)=>{res.statusCode=status;res.setHeader("Content-Type","application/json; charset=utf-8");res.setHeader("Cache-Control","no-store");res.setHeader("X-Content-Type-Options","nosniff");res.end(JSON.stringify(data));};
const config=()=>({url:(process.env.SUPABASE_URL||"").replace(/\/$/,""),key:process.env.SUPABASE_PUBLISHABLE_KEY||process.env.SUPABASE_ANON_KEY||""});
async function state(url,headers,userId){
 const [rq,vm]=await Promise.all([
  fetch(url+"/rest/v1/vm_requests?select=id,status,created_at,updated_at,lease_until,attempt_count,last_error&user_id=eq."+encodeURIComponent(userId)+"&order=created_at.desc&limit=1",{headers,cache:"no-store"}),
  fetch(url+"/rest/v1/user_vms?select=id,status,region,sandbox_name,created_at,updated_at&user_id=eq."+encodeURIComponent(userId)+"&limit=1",{headers,cache:"no-store"})
 ]);
 const [requests,vms]=await Promise.all([rq.json(),vm.json()]);
 if(!rq.ok||!vm.ok)throw Error("Could not load your VM status");
 return {request:Array.isArray(requests)?requests[0]||null:null,vm:Array.isArray(vms)?vms[0]||null:null};
}
async function runWorker(token){
 const site=(process.env.PUBLIC_SITE_URL||"https://super-it-world-vm.vercel.app").replace(/\/$/,"");
 const r=await fetch(site+"/api/provisioner",{method:"POST",headers:{Authorization:"Bearer "+token},signal:AbortSignal.timeout(50000),cache:"no-store"});
 const data=await r.json().catch(()=>({}));
 return {ok:r.ok,data};
}
export default async function handler(req,res){
 if(!["GET","POST"].includes(req.method)){res.setHeader("Allow","GET, POST");return send(res,405,{error:"Method not allowed"});}
 if(req.method==="POST"&&!sameOrigin(req))return send(res,403,{error:"Request origin rejected"});
 const {url,key}=config(),auth=String(req.headers.authorization||""),token=auth.startsWith("Bearer ")?auth.slice(7):"";
 if(!url||!key)return send(res,503,{error:"User account service is not configured"});
 if(!token||token.length>10000)return send(res,401,{error:"Sign in is required"});
 try{
  const headers={apikey:key,Authorization:"Bearer "+token};
  const verified=await fetch(url+"/auth/v1/user",{headers,cache:"no-store"});
  if(!verified.ok)return send(res,401,{error:"Session invalid or expired"});
  const user=await verified.json();
  let current=await state(url,headers,user.id);
  if(req.method==="GET"){
   const request=current.request,now=Date.now(),lease=request?.lease_until?Date.parse(request.lease_until):0;
   const due=request&&(["pending","provisioning"].includes(request.status))&&lease<=now;
   if(due){await runWorker(token);current=await state(url,headers,user.id);}
   return send(res,200,current);
  }
  if(current.vm&&current.vm.status!=="failed")return send(res,409,{...current,message:"Your personal VM is already assigned"});
  if(current.request&&["pending","provisioning"].includes(current.request.status))return send(res,200,{...current,message:"Your VM request is already in the queue"});
  const ins=await fetch(url+"/rest/v1/vm_requests",{method:"POST",headers:{...headers,"Content-Type":"application/json",Prefer:"return=representation"},body:JSON.stringify({user_id:user.id,status:"pending"})});
  const created=await ins.json().catch(()=>[]);
  if(!ins.ok){
   if(ins.status===409){current=await state(url,headers,user.id);return send(res,200,{...current,message:"Your VM request is already queued"});}
   return send(res,ins.status===403?403:502,{error:"Could not save your VM request"});
  }
  const request=Array.isArray(created)?created[0]||null:null;
  const worker=await runWorker(token).catch(e=>({ok:false,data:{message:String(e.message||"Provisioner unavailable")}}));
  current=await state(url,headers,user.id).catch(()=>({request,vm:null}));
  return send(res,201,{...current,worker:worker.ok?"started":"queued",message:worker.data?.message||(worker.ok?"Your request was accepted.":"Your request was saved and is waiting for the provisioning worker.")});
 }catch(e){return send(res,502,{error:String(e.message||"Workspace service temporarily unavailable")});}
}
