function sameOrigin(req){
 const origin=req.headers.origin;
 if(!origin)return false;
 try{
  const u=new URL(origin);
  const hosts=[req.headers["x-forwarded-host"],req.headers.host].filter(Boolean).flatMap(v=>String(v).split(",")).map(v=>v.trim().toLowerCase());
  const proto=String(req.headers["x-forwarded-proto"]||"https").split(",")[0].trim().toLowerCase();
  return u.protocol==="https:"&&proto==="https:"&&hosts.includes(u.host.toLowerCase());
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
 if(!expires||!sig||!/^\\d+$/.test(expires)||Number(expires)<Math.floor(Date.now()/1000))return false;
 const a=Buffer.from(sig),b=Buffer.from(sign(expires));
 return a.length===b.length&&timingSafeEqual(a,b);
}
function setCookie(res){
 const expires=String(Math.floor(Date.now()/1000)+TTL);
 const value=expires+"."+sign(expires);
 res.setHeader("Set-Cookie",COOKIE+"="+encodeURIComponent(value)+"; Path=/; HttpOnly; Secure; SameSite=Strict; Max-Age="+TTL);
}
function clearCookie(res){res.setHeader("Set-Cookie",COOKIE+"=; Path=/; HttpOnly; Secure; SameSite=Strict; Max-Age=0");}
function send(res,status,body){res.statusCode=status;res.setHeader("Content-Type","application/json; charset=utf-8");res.setHeader("Cache-Control","no-store");res.setHeader("X-Content-Type-Options","nosniff");res.end(JSON.stringify(body));}
function body(req){if(req.body&&typeof req.body==="object")return req.body;if(typeof req.body==="string"){try{return JSON.parse(req.body)}catch{}}return {};}

function send(res,status,data){res.statusCode=status;res.setHeader("Content-Type","application/json; charset=utf-8");res.setHeader("Cache-Control","no-store");res.end(JSON.stringify(data));}
function body(req){if(req.body&&typeof req.body==="object")return req.body;if(typeof req.body==="string"){try{return JSON.parse(req.body)}catch{}}return {};}
export default async function handler(req,res){
 if(req.method!=="POST"){res.setHeader("Allow","POST");return send(res,405,{error:"Use POST."});}
 if(!sameOrigin(req))return send(res,403,{error:"Request origin rejected."});
 if(!getSession(req))return send(res,401,{error:"Owner session required."});
 try{
  const upstream=await fetch("https://super-it-world-abp81ddy6-iknow1.vercel.app/api/owner-fleet",{method:"POST",headers:{cookie:req.headers.cookie||"",origin:"https://super-it-world-abp81ddy6-iknow1.vercel.app","content-type":"application/json"},body:JSON.stringify(body(req)),redirect:"manual",cache:"no-store",signal:AbortSignal.timeout(55000)});
  res.statusCode=upstream.status;res.setHeader("Content-Type",upstream.headers.get("content-type")||"application/json");res.setHeader("Cache-Control","no-store");return res.end(await upstream.text());
 }catch(e){return send(res,502,{error:"Owner fleet service is temporarily unavailable."});}
}
