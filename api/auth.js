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

function equal(a,b){if(typeof a!=="string"||typeof b!=="string")return false;const x=Buffer.from(a),y=Buffer.from(b);return x.length===y.length&&timingSafeEqual(x,y);}
export default async function handler(req,res){
 try{
  if(req.method==="GET"&&new URL(req.url,"https://super-it-world-vm.vercel.app").searchParams.get("config")==="1"){
   const url=process.env.SUPABASE_URL||"";
   const publishableKey=process.env.SUPABASE_PUBLISHABLE_KEY||process.env.SUPABASE_ANON_KEY||"";
   if(!url||!publishableKey)return send(res,503,{configured:false});
   return send(res,200,{configured:true,url,publishableKey});
  }
  if(req.method==="GET")return send(res,200,{authenticated:getSession(req),role:"owner"});
  if(req.method==="POST"){
   if(!sameOrigin(req))return send(res,403,{error:"Request origin rejected."});
   const code=process.env.SIW_OWNER_ACCESS_CODE;
   if(!code||!process.env.SIW_SESSION_SECRET)return send(res,503,{error:"Owner authentication is not configured."});
   if(!equal(body(req).code,code))return send(res,401,{error:"Access code is not correct."});
   setCookie(res);return send(res,200,{authenticated:true,role:"owner",expiresAt:Math.floor(Date.now()/1000)+TTL});
  }
  if(req.method==="DELETE"){if(!sameOrigin(req))return send(res,403,{error:"Request origin rejected."});clearCookie(res);return send(res,200,{authenticated:false});}
  res.setHeader("Allow","GET, POST, DELETE");return send(res,405,{error:"Method not allowed."});
 }catch(e){return send(res,500,{error:"Authentication service error."});}
}
