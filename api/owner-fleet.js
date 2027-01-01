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
import {USER_VM_BOOTSTRAP} from "../lib/user-vm-bootstrap.js";
import {DESKTOP_RUNTIME} from "../lib/desktop-runtime.js";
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

async function ownerFleetCall(action,data={}){
 const base=(process.env.SUPABASE_URL||"").replace(/\\/+$/, "");
 const key=process.env.SUPABASE_PUBLISHABLE_KEY||process.env.SUPABASE_ANON_KEY;
 const serviceToken=process.env.SIW_OWNER_FLEET_TOKEN;
 if(!base||!key||!serviceToken)throw new Error("Owner VM fleet service is not configured.");
 const response=await fetch(base+"/functions/v1/owner-fleet",{
  method:"POST",
  headers:{apikey:key,Authorization:"Bearer "+serviceToken,"Content-Type":"application/json"},
  body:JSON.stringify({action,...data}),cache:"no-store",
  signal:AbortSignal.timeout(20000)
 });
 const result=await response.json().catch(()=>({}));
 if(!response.ok)throw new Error(result.error||"Owner VM fleet service returned "+response.status);
 return result;
}
function userVncPassword(userId){
 const master=process.env.SIW_VNC_MASTER_SECRET;
 if(!master)throw new Error("Per-user desktop security is not configured.");
 return createHmac("sha256",master).update(userId).digest("base64url").slice(0,8);
}
async function provisionApprovedRequest(requestId){
 let claimed=null;
 try{
  const claim=await ownerFleetCall("claim-approved-request",{id:requestId,capacity:Number(process.env.SIW_MAX_USER_VMS||8)});
  if(!claim.canWork)return {started:false,queued:!!claim.queued,message:claim.message||"Approved request is queued."};
  claimed=claim.request;
  const userId=claimed.user_id;
  const name="siw-user-"+userId.replace(/-/g,"").slice(0,20);
  const region=process.env.SIW_SANDBOX_REGION||"bom1";
  const password=userVncPassword(userId);
  const box=await Sandbox.getOrCreate({
   name,resume:true,region,resources:{vcpus:2},architecture:"amd64",
   networkPolicy:"allow-all",ports:[8080,8081],
   timeout:Number(process.env.SIW_SANDBOX_TIMEOUT_MS||1200000),
   persistent:true,snapshotExpiration:0,keepLastSnapshots:{count:3,expiration:0},
   env:{SIW_VNC_PASSWORD:password},
   tags:{app:"super-it-world-vm",ownerUserId:userId,managedBy:"siw-owner-approval",osProfile:"siw-lxqt-v1"},
   onCreate:async sbx=>{
    await sbx.fs.writeFile("/vercel/sandbox/siw-bootstrap-user-vm.sh",USER_VM_BOOTSTRAP);
    await sbx.fs.writeFile("/vercel/sandbox/siw-start-desktop",DESKTOP_RUNTIME);
    await sbx.runCommand({cmd:"bash",args:["-lc","chmod +x /vercel/sandbox/siw-bootstrap-user-vm.sh /vercel/sandbox/siw-start-desktop && nohup bash /vercel/sandbox/siw-bootstrap-user-vm.sh >/tmp/siw-bootstrap.log 2>&1 </dev/null &"],detached:true});
   },
   onResume:async sbx=>{
    await sbx.fs.writeFile("/vercel/sandbox/siw-start-desktop",DESKTOP_RUNTIME);
    await sbx.runCommand({cmd:"bash",args:["-lc","chmod +x /vercel/sandbox/siw-start-desktop; if [ ! -f /var/lib/siw/bootstrap-complete ] && [ -x /vercel/sandbox/siw-bootstrap-user-vm.sh ] && ! pgrep -af '[s]iw-bootstrap-user-vm.sh' >/dev/null 2>&1; then nohup bash /vercel/sandbox/siw-bootstrap-user-vm.sh >/tmp/siw-bootstrap.log 2>&1 </dev/null & elif [ -f /var/lib/siw/bootstrap-complete ]; then nohup /vercel/sandbox/siw-start-desktop >/tmp/siw-desktop.log 2>&1 </dev/null & fi"],env:{SIW_VNC_PASSWORD:password},detached:true});
   }
  });
  const test=await box.runCommand({cmd:"bash",args:["-lc","test -f /var/lib/siw/bootstrap-complete"]});
  const ready=test.exitCode===0;
  if(!ready){
   const failed=await box.runCommand({cmd:"bash",args:["-lc","test -f /var/lib/siw/bootstrap-failed"]});
   if(failed.exitCode===0)throw new Error("Super IT World OS installation failed. Check the sandbox bootstrap log.");
  }
  await ownerFleetCall("save-approved-request",{requestId,sandboxName:name,region,status:ready?"ready":"provisioning"});
  return {started:true,ready,sandbox:name,region,message:ready?"The approved VM is ready.": "The approved VM has started and the operating system is still installing."};
 }catch(error){
  if(claimed){
   try{await ownerFleetCall("fail-approved-request",{id:requestId,message:String(error?.message||"VM provisioning failed").slice(0,300)});}catch(_){}
  }
  throw error;
 }
}

export default async function handler(req,res){
 if(req.method!=="POST"){res.setHeader("Allow","POST");return send(res,405,{error:"Use POST."});}
 if(!sameOrigin(req))return send(res,403,{error:"Request origin rejected."});
 if(!getSession(req))return send(res,401,{error:"Owner session required."});
 const payload=body(req);
 if(payload.action==="stop-users"){
  const base=(process.env.SUPABASE_URL||"").replace(/\/+$/, ""),key=process.env.SUPABASE_PUBLISHABLE_KEY||process.env.SUPABASE_ANON_KEY,serviceToken=process.env.SIW_OWNER_FLEET_TOKEN;
  if(!base||!key||!serviceToken)return send(res,503,{error:"Owner VM fleet service is not configured."});
  const ownerFleet=async(action,data={})=>{const r=await fetch(base+"/functions/v1/owner-fleet",{method:"POST",headers:{apikey:key,Authorization:"Bearer "+serviceToken,"Content-Type":"application/json"},body:JSON.stringify({action,...data}),cache:"no-store",signal:AbortSignal.timeout(12000)});const out=await r.json().catch(()=>({}));if(!r.ok)throw Error(out.error||"Owner VM fleet service returned "+r.status);return out;};
  const results=[];
  try{
   const inventory=await ownerFleet("list");
   for(const vm of inventory.vms||[]){
    if(String(vm.status||"").toLowerCase()!=="ready"){results.push({label:vm.email||vm.sandbox_name,name:vm.sandbox_name,status:"skipped",detail:"Not in a running state ("+String(vm.status||"unknown")+")"});continue;}
    try{const sandbox=await Sandbox.get({name:vm.sandbox_name});await sandbox.stop();const updated=await ownerFleet("mark-stopped",{id:vm.id});results.push({label:vm.email||vm.sandbox_name,name:vm.sandbox_name,status:"stopped",vm:updated.vm});}
    catch(e){results.push({label:vm.email||vm.sandbox_name,name:vm.sandbox_name,status:"error",error:String(e?.message||"Could not stop user sandbox").slice(0,180)});}
   }
  }catch(e){results.push({label:"User sandbox inventory",status:"error",error:String(e?.message||"Could not read user sandbox inventory").slice(0,180)});}
  const stopped=results.filter(x=>x.status==="stopped").length,failed=results.filter(x=>x.status==="error").length,skipped=results.filter(x=>x.status==="skipped").length;
  return send(res,failed?207:200,{ok:failed===0,action:"stop-users",summary:{stopped,failed,skipped,total:results.length},results,note:"Stopped registered user sandboxes only. Owner Admin and Owner Personal machines were not accessed."});
 }
 if(payload.action==="stop-all"){
  const base=(process.env.SUPABASE_URL||"").replace(/\/+$/, ""),key=process.env.SUPABASE_PUBLISHABLE_KEY||process.env.SUPABASE_ANON_KEY,serviceToken=process.env.SIW_OWNER_FLEET_TOKEN;
  if(!base||!key||!serviceToken)return send(res,503,{error:"Owner VM fleet service is not configured."});
  const ownerFleet=async(action,data={})=>{const r=await fetch(base+"/functions/v1/owner-fleet",{method:"POST",headers:{apikey:key,Authorization:"Bearer "+serviceToken,"Content-Type":"application/json"},body:JSON.stringify({action,...data}),cache:"no-store",signal:AbortSignal.timeout(12000)});const out=await r.json().catch(()=>({}));if(!r.ok)throw Error(out.error||"Owner VM fleet service returned "+r.status);return out;};
  const results=[];
  for(const [label,name] of [["Owner Admin","siw-owner-admin-sandbox-01"],["Owner Personal","siw-owner-workspace-01"]]){
   try{const sandbox=await Sandbox.get({name});await sandbox.stop();results.push({label,name,status:"stopped"});}
   catch(e){results.push({label,name,status:"error",error:String(e?.message||"Could not stop owner sandbox").slice(0,180)});}
  }
  try{
   const inventory=await ownerFleet("list");
   for(const vm of inventory.vms||[]){
    if(String(vm.status||"").toLowerCase()!=="ready"){results.push({label:vm.email||vm.sandbox_name,name:vm.sandbox_name,status:"skipped",detail:"Not in a running state ("+String(vm.status||"unknown")+")"});continue;}
    try{const sandbox=await Sandbox.get({name:vm.sandbox_name});await sandbox.stop();await ownerFleet("mark-stopped",{id:vm.id});results.push({label:vm.email||vm.sandbox_name,name:vm.sandbox_name,status:"stopped"});}
    catch(e){results.push({label:vm.email||vm.sandbox_name,name:vm.sandbox_name,status:"error",error:String(e?.message||"Could not stop user sandbox").slice(0,180)});}
   }
  }catch(e){results.push({label:"User sandbox inventory",status:"error",error:String(e?.message||"Could not read user sandbox inventory").slice(0,180)});}
  const stopped=results.filter(x=>x.status==="stopped").length,failed=results.filter(x=>x.status==="error").length,skipped=results.filter(x=>x.status==="skipped").length;
  return send(res,failed?207:200,{ok:failed===0,action:"stop-all",summary:{stopped,failed,skipped,total:results.length},results,note:"Includes Owner Admin, Owner Personal, and every registered user sandbox. Each machine result is reported individually."});
 }
 if(payload.action==="user-vm-delete"){
  const base=(process.env.SUPABASE_URL||"").replace(/\/+$/, ""),key=process.env.SUPABASE_PUBLISHABLE_KEY||process.env.SUPABASE_ANON_KEY,serviceToken=process.env.SIW_OWNER_FLEET_TOKEN;
  if(!base||!key||!serviceToken)return send(res,503,{error:"Owner VM fleet service is not configured."});
  const ownerFleet=async(action,data={})=>{const r=await fetch(base+"/functions/v1/owner-fleet",{method:"POST",headers:{apikey:key,Authorization:"Bearer "+serviceToken,"Content-Type":"application/json"},body:JSON.stringify({action,...data}),cache:"no-store",signal:AbortSignal.timeout(12000)});const out=await r.json().catch(()=>({}));if(!r.ok)throw Error(out.error||"Owner VM fleet service returned "+r.status);return out;};
  const id=String(payload.id||"");
  if(!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(id))return send(res,400,{error:"A valid VM identifier is required."});
  try{
   const selected=await ownerFleet("get",{id}),vm=selected.vm;
   if(!vm)return send(res,404,{error:"Personal VM not found."});
   const sandbox=await Sandbox.get({name:vm.sandbox_name});
   await sandbox.delete({deleteOrphanSnapshots:true});
   try{
    const removed=await ownerFleet("delete",{id});
    return send(res,200,{ok:true,action:"delete",message:"Sandbox permanently deleted. Unused snapshots were also requested for deletion; snapshots shared by another sandbox are retained.",vm:removed.vm||{id,sandbox_name:vm.sandbox_name,status:"deleted"}});
   }catch(dbError){
    return send(res,207,{ok:false,action:"delete",partial:true,error:"The Vercel sandbox was deleted, but its fleet record could not be removed: "+String(dbError.message||"database cleanup failed").slice(0,180),vm:{id,sandbox_name:vm.sandbox_name,status:"deleted"}});
   }
  }catch(e){return send(res,502,{error:"Personal VM termination failed: "+String(e.message||"Unknown error").slice(0,180)});}
 }
 if(payload.action==="request-list"||payload.action==="approve-request"||payload.action==="reject-request"){
  try{
   const data=await ownerFleetCall(payload.action,payload);
   if(payload.action==="approve-request"&&data.ok){
    try{
     const provisioning=await provisionApprovedRequest(String(payload.id||""));
     data.provisioning=provisioning;
     data.message=provisioning.started
      ? (provisioning.ready?"Request approved. The VM is ready.":"Request approved and VM provisioning has started.")
      : (provisioning.queued?"Request approved and queued until VM capacity is available.":(provisioning.message||"Request approved."));
    }catch(e){
     data.provisioning={started:false,status:"failed",error:String(e?.message||"VM provisioning failed").slice(0,300)};
     data.message="Request approved, but VM provisioning failed: "+data.provisioning.error;
    }
   }
   return send(res,200,data);
  }catch(e){return send(res,502,{error:String(e?.message||"Owner VM request service is unavailable.").slice(0,250)});}
 }
 if(payload.action==="user-vm-list"||payload.action==="user-vm-stop"){
  const base=(process.env.SUPABASE_URL||"").replace(/\/+$/, ""),key=process.env.SUPABASE_PUBLISHABLE_KEY||process.env.SUPABASE_ANON_KEY,serviceToken=process.env.SIW_OWNER_FLEET_TOKEN;
  if(!base||!key||!serviceToken)return send(res,503,{error:"Owner VM fleet service is not configured."});
  const ownerFleet=async(action,data={})=>{const r=await fetch(base+"/functions/v1/owner-fleet",{method:"POST",headers:{apikey:key,Authorization:"Bearer "+serviceToken,"Content-Type":"application/json"},body:JSON.stringify({action,...data}),cache:"no-store"});const out=await r.json().catch(()=>({}));if(!r.ok)throw Error(out.error||"Owner VM fleet service returned "+r.status);return out;};
  try{
   if(payload.action==="user-vm-list")return send(res,200,await ownerFleet("list"));
   const id=String(payload.id||"");
   if(!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(id))return send(res,400,{error:"A valid VM identifier is required."});
   const selected=await ownerFleet("get",{id}),vm=selected.vm;
   if(!vm)return send(res,404,{error:"Personal VM not found."});
   if(vm.status!=="ready")return send(res,409,{error:"Only a running VM can be stopped. Current status: "+vm.status});
   const sandbox=await Sandbox.get({name:vm.sandbox_name});
   await sandbox.stop();
   const updated=await ownerFleet("mark-stopped",{id});
   return send(res,200,{ok:true,message:"Personal VM stopped and its persistent snapshot saved.",vm:updated.vm});
  }catch(e){return send(res,502,{error:"Personal VM fleet operation failed: "+String(e.message||"Unknown error").slice(0,180)});}
 }
 try{
  const upstream=await fetch("https://super-it-world-abp81ddy6-iknow1.vercel.app/api/owner-fleet",{method:"POST",headers:{cookie:req.headers.cookie||"",origin:"https://super-it-world-abp81ddy6-iknow1.vercel.app","content-type":"application/json"},body:JSON.stringify(body(req)),redirect:"manual",cache:"no-store",signal:AbortSignal.timeout(55000)});
  res.statusCode=upstream.status;res.setHeader("Content-Type",upstream.headers.get("content-type")||"application/json");res.setHeader("Cache-Control","no-store");return res.end(await upstream.text());
 }catch(e){return send(res,502,{error:"Owner fleet service is temporarily unavailable."});}
}
