function sameOrigin(req){
 const origin=req.headers.origin;
 if(!origin)return false;
 try{
  const u=new URL(origin);
  if(u.protocol!=="https:"||u.username||u.password||u.port||u.pathname!=="/"||u.search||u.hash)return false;
  const host=u.hostname.toLowerCase();
  const isCanonical=host==="super-it-world-vm.vercel.app";
  const isProjectDeployment=/^super-it-world-[a-z0-9-]+-iknow1\.vercel\.app$/.test(host);
  if(!isCanonical&&!isProjectDeployment)return false;
  const requestHosts=[req.headers["x-forwarded-host"],req.headers.host].filter(Boolean)
   .flatMap(v=>String(v).split(",")).map(v=>v.trim().toLowerCase().split(":")[0]);
  return requestHosts.includes(host);
 }catch{return false;}
}
import {createHmac,timingSafeEqual} from "node:crypto";
import {Sandbox} from "@vercel/sandbox";
const COOKIE="siw_owner_session";
const TTL=12*60*60;
function secret(){const s=process.env.SIW_SESSION_SECRET;if(!s)throw new Error("Owner session service is not configured.");return s;}
function sign(value){return createHmac("sha256",secret()).update(value).digest("base64url");}
function getSession(req){
 const raw=String(req.headers.cookie||"").split(";").map(x=>x.trim()).find(x=>x.startsWith(COOKIE+"="));
 if(!raw)return false;
 let value;try{value=decodeURIComponent(raw.slice(COOKIE.length+1));}catch{return false;}
 const [expires,sig]=value.split(".");
 if(!expires||!sig||!/^[0-9]+$/.test(expires)||Number(expires)<Math.floor(Date.now()/1000))return false;
 const a=Buffer.from(sig),b=Buffer.from(sign(expires));
 return a.length===b.length&&timingSafeEqual(a,b);
}
function setCookie(res){
 const expires=String(Math.floor(Date.now()/1000)+TTL);
 const value=expires+"."+sign(expires);
 res.setHeader("Set-Cookie",COOKIE+"="+encodeURIComponent(value)+"; Path=/; HttpOnly; Secure; SameSite=Strict; Max-Age="+TTL);
}
function clearCookie(res){res.setHeader("Set-Cookie",COOKIE+"=; Path=/; HttpOnly; Secure; SameSite=Strict; Max-Age=0");}
function send(res,status,data){res.statusCode=status;res.setHeader("Content-Type","application/json; charset=utf-8");res.setHeader("Cache-Control","no-store");res.setHeader("X-Content-Type-Options","nosniff");res.end(JSON.stringify(data));}
function body(req){if(req.body&&typeof req.body==="object")return req.body;if(typeof req.body==="string"){try{return JSON.parse(req.body)}catch{}}return {};}

export default async function handler(req,res){
 if(req.method!=="POST"){res.setHeader("Allow","POST");return send(res,405,{error:"Use POST."});}
 if(!sameOrigin(req))return send(res,403,{error:"Request origin rejected."});
 if(!getSession(req))return send(res,401,{error:"Owner session required."});
 const payload=body(req);
 if(payload.action==="user-vm-list"||payload.action==="user-vm-stop"){
  const base=process.env.SUPABASE_URL,key=process.env.SUPABASE_SECRET_KEY||process.env.SUPABASE_SERVICE_ROLE_KEY;
  if(!base||!key)return send(res,503,{error:"Personal VM fleet requires Supabase server credentials."});
  const root=base.replace(/\\/$/,""),headers={apikey:key,Authorization:"Bearer "+key,"Content-Type":"application/json"};
  const db=async(path,opt={})=>{const r=await fetch(root+path,{...opt,headers:{...headers,...(opt.headers||{})},cache:"no-store"}),raw=await r.text();if(!r.ok)throw Error("Supabase returned "+r.status);return raw?JSON.parse(raw):null};
  try{
   if(payload.action==="user-vm-list"){
    const rows=await db("/rest/v1/user_vms?select=id,user_id,request_id,sandbox_name,region,status,created_at,updated_at,last_heartbeat&order=created_at.desc&limit=1000");
    let users=[];try{const u=await fetch(root+"/auth/v1/admin/users?page=1&per_page=1000",{headers:{apikey:key,Authorization:"Bearer "+key},cache:"no-store"});if(u.ok){const j=await u.json();users=j.users||[];}}catch{}
    const emails=new Map(users.map(u=>[u.id,u.email||""]));
    return send(res,200,{vms:(rows||[]).map(v=>({...v,email:emails.get(v.user_id)||"—"})),count:(rows||[]).length});
   }
   const id=String(payload.id||"");
   if(!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(id))return send(res,400,{error:"A valid VM identifier is required."});
   const rows=await db("/rest/v1/user_vms?select=id,user_id,sandbox_name,region,status&id=eq."+encodeURIComponent(id)+"&limit=1");
   const vm=rows?.[0];if(!vm)return send(res,404,{error:"Personal VM not found."});
   if(vm.status!=="ready")return send(res,409,{error:"Only a running VM can be stopped. Current status: "+vm.status});
   const sandbox=await Sandbox.get({name:vm.sandbox_name});
   await sandbox.stop();
   await db("/rest/v1/user_vms?id=eq."+encodeURIComponent(id),{method:"PATCH",headers:{Prefer:"return=minimal"},body:JSON.stringify({status:"stopped",updated_at:new Date().toISOString()})});
   return send(res,200,{ok:true,message:"Personal VM stopped and its persistent snapshot saved.",vm:{...vm,status:"stopped"}});
  }catch(e){return send(res,502,{error:"Personal VM fleet operation failed: "+String(e.message||"Unknown error").slice(0,180)});}
 }
 try{
  const upstream=await fetch("https://super-it-world-abp81ddy6-iknow1.vercel.app/api/owner-fleet",{method:"POST",headers:{cookie:req.headers.cookie||"",origin:"https://super-it-world-abp81ddy6-iknow1.vercel.app","content-type":"application/json"},body:JSON.stringify(body(req)),redirect:"manual",cache:"no-store",signal:AbortSignal.timeout(55000)});
  res.statusCode=upstream.status;res.setHeader("Content-Type",upstream.headers.get("content-type")||"application/json");res.setHeader("Cache-Control","no-store");return res.end(await upstream.text());
 }catch(e){return send(res,502,{error:"Owner fleet service is temporarily unavailable."});}
}
