function sameOrigin(req){const o=req.headers.origin;if(!o)return false;try{const u=new URL(o);if(u.protocol!=="https:"||u.username||u.password||u.port||u.pathname!=="/"||u.search||u.hash)return false;const h=u.hostname.toLowerCase(),ok=h==="super-it-world-vm.vercel.app"||/^super-it-world-[a-z0-9-]+-iknow1\.vercel\.app$/.test(h),hosts=[req.headers["x-forwarded-host"],req.headers.host].filter(Boolean).flatMap(v=>String(v).split(",")).map(v=>{try{return new URL("https://"+v.trim()).hostname.toLowerCase()}catch{return ""}});return ok&&hosts.includes(h)}catch{return false}}
function appOrigin(req){const hosts=[req.headers.host,req.headers["x-forwarded-host"]].filter(Boolean).flatMap(v=>String(v).split(",")).map(v=>String(v).trim().toLowerCase().split(":")[0]);const allowed=hosts.find(h=>h==="super-it-world-vm.vercel.app"||/^super-it-world-[a-z0-9-]+-iknow1\\.vercel\\.app$/.test(h));return allowed?"https://"+allowed:(process.env.PUBLIC_SITE_URL||"")}
const send=(r,s,d)=>{r.statusCode=s;r.setHeader("Content-Type","application/json; charset=utf-8");r.setHeader("Cache-Control","no-store");r.setHeader("X-Content-Type-Options","nosniff");r.end(JSON.stringify(d))};
export default async function handler(req,res){
 if(!["GET","POST"].includes(req.method)){res.setHeader("Allow","GET, POST");return send(res,405,{error:"Method not allowed"})}
 if(req.method==="POST"&&!sameOrigin(req))return send(res,403,{error:"Request origin rejected"});
 const base=process.env.SUPABASE_URL,key=process.env.SUPABASE_PUBLISHABLE_KEY||process.env.SUPABASE_ANON_KEY,auth=String(req.headers.authorization||""),token=auth.startsWith("Bearer ")?auth.slice(7):"";
 if(!base||!key)return send(res,503,{error:"User account service is not configured"});if(!token||token.length>10000)return send(res,401,{error:"Sign in is required"});
 try{
  const root=base.replace(/\/$/,""),headers={apikey:key,Authorization:"Bearer "+token},v=await fetch(root+"/auth/v1/user",{headers,cache:"no-store"});if(!v.ok)return send(res,401,{error:"Session invalid or expired"});
  const user=await v.json();
  const pair=await Promise.all([
   fetch(root+"/rest/v1/vm_requests?select=id,status,created_at,updated_at&order=created_at.desc&limit=1",{headers,cache:"no-store"}),
   fetch(root+"/rest/v1/user_vms?select=id,status,region,sandbox_name,created_at,updated_at&limit=1",{headers,cache:"no-store"})
  ]);
  const requests=await pair[0].json(),vms=await pair[1].json();if(!pair[0].ok||!pair[1].ok)return send(res,502,{error:"Could not load your workspace status"});
  const request=Array.isArray(requests)?requests[0]||null:null,vm=Array.isArray(vms)?vms[0]||null:null;
  if(req.method==="GET"){if((request&&["pending","provisioning"].includes(request.status))||(vm&&vm.status==="provisioning")){const site=appOrigin(req),secret=process.env.PROVISIONER_SECRET;if(site&&secret){try{await fetch(new URL("/api/provisioner",site),{method:"POST",headers:{Authorization:"Bearer "+secret},signal:AbortSignal.timeout(45000),cache:"no-store"})}catch{}}}return send(res,200,{request,vm});}
  if(vm&&vm.status!=="failed")return send(res,409,{request,vm,message:"Your personal VM is already assigned"});
  const b=req.body&&typeof req.body==="object"?req.body:{};if(b.action!=="request")return send(res,400,{error:"Unknown request action"});
  const ins=await fetch(root+"/rest/v1/vm_requests",{method:"POST",headers:{...headers,"Content-Type":"application/json",Prefer:"return=representation"},body:JSON.stringify({user_id:user.id,status:"pending"})});
  const created=await ins.json().catch(()=>[]);
  if(ins.status===409)return send(res,200,{request,message:"You already have a pending VM request"});
  if(!ins.ok)return send(res,ins.status===403?403:502,{error:"Could not save VM request"});
  let worker="queued";const site=appOrigin(req),secret=process.env.PROVISIONER_SECRET;
  if(site&&secret){try{const w=await fetch(new URL("/api/provisioner",site),{method:"POST",headers:{Authorization:"Bearer "+secret},signal:AbortSignal.timeout(45000),cache:"no-store"});worker=w.ok?"started":"queued"}catch{}}
  return send(res,201,{request:created[0]||null,worker,message:worker==="started"?"Request accepted; provisioning has started":"Request safely queued for the provisioning worker"});
 }catch{return send(res,502,{error:"Workspace service temporarily unavailable"})}
}
