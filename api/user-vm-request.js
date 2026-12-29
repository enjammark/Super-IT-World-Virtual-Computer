function sameOrigin(req){
 const origin=req.headers.origin;if(!origin)return false;
 try{
  const u=new URL(origin);
  if(u.protocol!=="https:"||u.username||u.password||u.port||u.pathname!=="/"||u.search||u.hash)return false;
  const host=u.hostname.toLowerCase();
  const ok=host==="super-it-world-vm.vercel.app"||/^super-it-world-[a-z0-9-]+-iknow1\.vercel\.app$/.test(host);
  const hosts=[req.headers["x-forwarded-host"],req.headers.host].filter(Boolean)
   .flatMap(v=>String(v).split(",")).map(v=>{try{return new URL("https://"+v.trim()).hostname.toLowerCase()}catch{return ""}});
  return ok&&hosts.includes(host);
 }catch{return false}
}
function send(res,status,data){res.statusCode=status;res.setHeader("Content-Type","application/json; charset=utf-8");res.setHeader("Cache-Control","no-store");res.setHeader("X-Content-Type-Options","nosniff");res.end(JSON.stringify(data))}
export default async function handler(req,res){
 if(!["GET","POST"].includes(req.method)){res.setHeader("Allow","GET, POST");return send(res,405,{error:"Method not allowed."})}
 if(req.method==="POST"&&!sameOrigin(req))return send(res,403,{error:"Request origin rejected."});
 const url=process.env.SUPABASE_URL,key=process.env.SUPABASE_PUBLISHABLE_KEY||process.env.SUPABASE_ANON_KEY,auth=String(req.headers.authorization||"");
 const token=auth.startsWith("Bearer ")?auth.slice(7):"";
 if(!url||!key)return send(res,503,{error:"User account service is not configured."});
 if(!token||token.length>10000)return send(res,401,{error:"Sign in is required."});
 try{
  const base=url.replace(/\/$/,"");
  const verify=await fetch(base+"/auth/v1/user",{headers:{apikey:key,Authorization:"Bearer "+token},cache:"no-store"});
  if(!verify.ok)return send(res,401,{error:"Your session is invalid or expired. Please sign in again."});
  const user=await verify.json();if(!user?.id)return send(res,401,{error:"Could not verify your account."});
  if(req.method==="GET"){
   const q=await fetch(base+"/rest/v1/vm_requests?select=id,status,created_at,updated_at&order=created_at.desc&limit=1",{headers:{apikey:key,Authorization:"Bearer "+token},cache:"no-store"});
   const rows=await q.json();if(!q.ok)return send(res,502,{error:"Could not load your VM request."});
   return send(res,200,{request:Array.isArray(rows)?rows[0]||null:null});
  }
  const body=req.body&&typeof req.body==="object"?req.body:{};
  if(body.action!=="request")return send(res,400,{error:"Unknown request action."});
  const insert=await fetch(base+"/rest/v1/vm_requests",{method:"POST",headers:{apikey:key,Authorization:"Bearer "+token,"Content-Type":"application/json",Prefer:"return=representation"},body:JSON.stringify({user_id:user.id,status:"pending"})});
  const result=await insert.json().catch(()=>[]);
  if(insert.status===409){
   const q=await fetch(base+"/rest/v1/vm_requests?select=id,status,created_at,updated_at&status=in.(pending,provisioning)&order=created_at.desc&limit=1",{headers:{apikey:key,Authorization:"Bearer "+token},cache:"no-store"});
   const rows=await q.json();return send(res,200,{request:rows?.[0]||null,message:"You already have a pending VM request."});
  }
  if(!insert.ok)return send(res,insert.status===401?401:insert.status===403?403:502,{error:"Could not save the VM request. Please try again later."});
  return send(res,201,{request:result[0]||null,message:"Your VM request has been received. Provisioning will begin when the service is available."});
 }catch(e){return send(res,502,{error:"User workspace service is temporarily unavailable."})}
}