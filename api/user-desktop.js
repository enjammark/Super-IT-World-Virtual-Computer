import {createHmac} from "node:crypto";
import {Sandbox} from "@vercel/sandbox";
import {DESKTOP_RUNTIME} from "../lib/desktop-runtime.js";
function originOk(req){const o=req.headers.origin;if(!o)return false;try{const u=new URL(o);if(u.protocol!=="https:"||u.username||u.password||u.port||u.pathname!=="/"||u.search||u.hash)return false;const h=u.hostname.toLowerCase(),allow=h==="super-it-world-vm.vercel.app"||/^super-it-world-[a-z0-9-]+-iknow1\.vercel\.app$/.test(h),hosts=[req.headers["x-forwarded-host"],req.headers.host].filter(Boolean).flatMap(x=>String(x).split(",")).map(x=>{try{return new URL("https://"+x.trim()).hostname.toLowerCase()}catch{return ""}});return allow&&hosts.includes(h)}catch{return false}}
const send=(r,s,d)=>{r.statusCode=s;r.setHeader("Content-Type","application/json; charset=utf-8");r.setHeader("Cache-Control","no-store");r.end(JSON.stringify(d))};
export default async function handler(req,res){
 if(req.method!=="POST"){res.setHeader("Allow","POST");return send(res,405,{error:"Use POST"});}
 if(!originOk(req))return send(res,403,{error:"Request origin rejected"});
 const base=process.env.SUPABASE_URL,key=process.env.SUPABASE_PUBLISHABLE_KEY||process.env.SUPABASE_ANON_KEY,auth=String(req.headers.authorization||""),token=auth.startsWith("Bearer ")?auth.slice(7):"";
 if(!base||!key)return send(res,503,{error:"Account service not configured"});
 if(!token)return send(res,401,{error:"Sign in required"});
 try{
  const root=base.replace(/\/$/,""),headers={apikey:key,Authorization:"Bearer "+token},v=await fetch(root+"/auth/v1/user",{headers,cache:"no-store"});
  if(!v.ok)return send(res,401,{error:"Session expired"});
  const user=await v.json(),q=await fetch(root+"/rest/v1/user_vms?select=sandbox_name,status,region&user_id=eq."+encodeURIComponent(user.id)+"&limit=1",{headers,cache:"no-store"}),rows=await q.json();
  if(!q.ok)return send(res,502,{error:"Could not read VM assignment"});
  const vm=rows?.[0];if(!vm)return send(res,404,{error:"No VM assigned. Request one from your dashboard."});
  if(!["ready","stopped"].includes(vm.status))return send(res,409,{error:"Your VM is still provisioning"});
  const master=process.env.SIW_VNC_MASTER_SECRET;if(!master)throw Error("Desktop auth secret missing");
  const pass=createHmac("sha256",master).update(user.id).digest("base64url").slice(0,8),box=await Sandbox.get({name:vm.sandbox_name,resume:true});
  await box.fs.writeFile("/tmp/siw-start-desktop",DESKTOP_RUNTIME);
  await box.runCommand({cmd:"bash",args:["-lc","chmod +x /tmp/siw-start-desktop && nohup /tmp/siw-start-desktop >/tmp/siw-desktop.log 2>&1 </dev/null &"],env:{SIW_VNC_PASSWORD:pass},detached:true});
  const ready=await box.runCommand({cmd:"bash",args:["-lc","for i in $(seq 1 38); do if xdpyinfo -display :0 >/dev/null 2>&1 && pgrep -x lxqt-session >/dev/null 2>&1 && pgrep -x openbox >/dev/null 2>&1 && pgrep -x lxqt-panel >/dev/null 2>&1 && pgrep -x x11vnc >/dev/null 2>&1 && pgrep -af '[p]cmanfm-qt --desktop' >/dev/null 2>&1 && pgrep -af 'websockify.*--heartbeat=30.*8081' >/dev/null 2>&1 && (echo >/dev/tcp/127.0.0.1/5900) >/dev/null 2>&1 && (echo >/dev/tcp/127.0.0.1/8081) >/dev/null 2>&1; then exit 0; fi; sleep 1; done; echo 'Super IT World OS services did not become healthy'; tail -60 /tmp/siw-lxqt.log /tmp/siw-openbox.log /tmp/siw-pcmanfm.log /tmp/siw-panel.log /tmp/siw-x11vnc.log /tmp/siw-websockify.log 2>/dev/null; exit 1"],timeoutMs:50000});
  if(ready.exitCode!==0)return send(res,502,{error:"Super IT World OS is starting but its remote display is not healthy yet. Reconnect in a few seconds."});
  const ws=new URL(box.domain(8081));ws.protocol="wss:";ws.pathname="/websockify";ws.search="";
  return send(res,200,{websocket:ws.toString(),password:pass,region:vm.region,desktop:"LXQt"});
 }catch(e){console.error("[SIW user desktop]",String(e?.message||e).slice(0,240));return send(res,502,{error:"Private desktop could not be resumed"});}
}
