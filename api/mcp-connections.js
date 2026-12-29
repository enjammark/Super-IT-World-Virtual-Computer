function originOk(req){const o=req.headers.origin;if(!o)return false;try{const u=new URL(o);if(u.protocol!=="https:"||u.username||u.password||u.port||u.pathname!=="/"||u.search||u.hash)return false;const h=u.hostname.toLowerCase(),ok=h==="super-it-world-vm.vercel.app"||/^super-it-world-[a-z0-9-]+-iknow1\.vercel\.app$/.test(h),hosts=[req.headers["x-forwarded-host"],req.headers.host].filter(Boolean).flatMap(v=>String(v).split(",")).map(v=>{try{return new URL("https://"+v.trim()).hostname.toLowerCase()}catch{return ""}});return ok&&hosts.includes(h)}catch{return false}}
const send=(r,s,d)=>{r.statusCode=s;r.setHeader("Content-Type","application/json; charset=utf-8");r.setHeader("Cache-Control","no-store");r.end(JSON.stringify(d))};
export default async function handler(req,res){
 if(!["GET","POST","DELETE"].includes(req.method)){res.setHeader("Allow","GET, POST, DELETE");return send(res,405,{error:"Method not allowed"})}
 if(req.method!=="GET"&&!originOk(req))return send(res,403,{error:"Request origin rejected"});
 const base=process.env.SUPABASE_URL,key=process.env.SUPABASE_PUBLISHABLE_KEY||process.env.SUPABASE_ANON_KEY,auth=String(req.headers.authorization||""),token=auth.startsWith("Bearer ")?auth.slice(7):"";
 if(!base||!key)return send(res,503,{error:"Account service is not configured"});if(!token)return send(res,401,{error:"Sign in required"});
 try{
  const root=base.replace(/\/$/,""),headers={apikey:key,Authorization:"Bearer "+token,"Content-Type":"application/json"},v=await fetch(root+"/auth/v1/user",{headers,cache:"no-store"});
  if(!v.ok)return send(res,401,{error:"Session expired"});const user=await v.json();
  if(req.method==="GET"){const r=await fetch(root+"/rest/v1/mcp_connections?select=id,name,endpoint_url,transport,auth_mode,status,created_at&order=created_at.desc",{headers,cache:"no-store"}),d=await r.json();return send(res,r.ok?200:502,{connections:r.ok?d:[]})}
  if(req.method==="DELETE"){const id=new URL(req.url,"https://local.invalid").searchParams.get("id");if(!id)return send(res,400,{error:"Connection id required"});const r=await fetch(root+"/rest/v1/mcp_connections?id=eq."+encodeURIComponent(id),{method:"DELETE",headers:{...headers,Prefer:"return=minimal"}});return send(res,r.ok?200:502,{ok:r.ok})}
  const b=req.body&&typeof req.body==="object"?req.body:{},name=String(b.name||"").trim(),endpoint=String(b.endpoint_url||"").trim();if(name.length<2||name.length>80)return send(res,400,{error:"Name must be 2–80 characters"});
  let u;try{u=new URL(endpoint)}catch{return send(res,400,{error:"Enter a valid HTTPS MCP endpoint"})}
  const h=u.hostname.toLowerCase(),ip=/^\d{1,3}(\.\d{1,3}){3}$/.test(h)||h.includes(":");
  if(u.protocol!=="https:"||u.username||u.password||(u.port&&u.port!=="443")||u.hash||ip||h==="localhost"||h.endsWith(".local")||h.endsWith(".internal"))return send(res,400,{error:"MCP endpoint must use a public HTTPS hostname without embedded credentials or custom ports"});
  const r=await fetch(root+"/rest/v1/mcp_connections",{method:"POST",headers:{...headers,Prefer:"return=representation"},body:JSON.stringify({user_id:user.id,name,endpoint_url:u.toString(),transport:"streamable-http",auth_mode:"public",status:"pending"})}),d=await r.json().catch(()=>[]);
  if(!r.ok)return send(res,409,{error:"Could not register endpoint; it may already exist"});
  return send(res,201,{connection:d[0]||null,message:"Endpoint saved to your private registry. Live MCP tool discovery and execution require the secure gateway."});
 }catch{return send(res,502,{error:"MCP service temporarily unavailable"})}
}
