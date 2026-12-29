function sameOrigin(req){
 const origin=req.headers.origin;
 if(!origin)return false;
 try{
  const u=new URL(origin);
  if(u.protocol!=="https:"||u.username||u.password||u.port||u.pathname!=="/"||u.search||u.hash)return false;
  const host=u.hostname.toLowerCase();
  const isCanonical=host==="super-it-world-vm.vercel.app";
  const isProjectDeployment=/^super-it-world-[a-z0-9-]+-iknow1\\.vercel\\.app$/.test(host);
  if(!isCanonical&&!isProjectDeployment)return false;
  const requestHosts=[req.headers["x-forwarded-host"],req.headers.host].filter(Boolean)
   .flatMap(v=>String(v).split(",")).map(v=>v.trim().toLowerCase().split(":")[0]);
  return requestHosts.includes(host);
 }catch{return false;}
}
import {createHmac,timingSafeEqual} from "node:crypto";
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
 const allowed=["GET","HEAD"];
 if(!allowed.includes(req.method)){res.setHeader("Allow",allowed.join(", "));return send(res,405,{error:"Method not allowed."});}
 if(!getSession(req))return send(res,401,{error:"Owner session required."});
 if(!["GET","HEAD"].includes(req.method)&&!sameOrigin(req))return send(res,403,{error:"Request origin rejected."});
 try{
  const url=new URL(req.url,"https://super-it-world-vm.vercel.app");
  const headers={cookie:req.headers.cookie||"",origin:"https://super-it-world-q6wwcr2rt-iknow1.vercel.app","user-agent":req.headers["user-agent"]||"Super IT World Virtual Lab"};
  if(req.method!=="GET"&&req.method!=="HEAD")headers["content-type"]="application/json";
  const upstream=await fetch("https://super-it-world-q6wwcr2rt-iknow1.vercel.app/api/viewer-frame"+url.search,{method:req.method,headers,body:req.method==="GET"||req.method==="HEAD"?undefined:JSON.stringify(body(req)),redirect:"manual",cache:"no-store",signal:AbortSignal.timeout(55000)});
  res.statusCode=upstream.status;
  for(const k of ["content-type","cache-control","location","referrer-policy","allow"]){const v=upstream.headers.get(k);if(v)res.setHeader(k,v);}
  if(upstream.status===204||upstream.status===304)return res.end();
  return res.end(await upstream.text());
 }catch(e){return send(res,502,{error:"Virtual Lab service is temporarily unavailable."});}
}
