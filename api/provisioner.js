import { createHmac } from "node:crypto";
import { Sandbox } from "@vercel/sandbox";
import { USER_VM_BOOTSTRAP } from "../lib/user-vm-bootstrap.js";
import { DESKTOP_RUNTIME } from "../lib/desktop-runtime.js";

const send=(res,status,data)=>{res.statusCode=status;res.setHeader("Content-Type","application/json; charset=utf-8");res.setHeader("Cache-Control","no-store");res.setHeader("X-Content-Type-Options","nosniff");res.end(JSON.stringify(data));};
const config=()=>({url:(process.env.SUPABASE_URL||"").replace(/\/$/,""),key:process.env.SUPABASE_PUBLISHABLE_KEY||process.env.SUPABASE_ANON_KEY||""});
async function getUser(token){const {url,key}=config();if(!url||!key)throw Error("Account service configuration is missing");const r=await fetch(url+"/auth/v1/user",{headers:{apikey:key,Authorization:"Bearer "+token},cache:"no-store"});if(!r.ok)return null;return r.json();}
async function dbAction(token,action,payload={}){const {url,key}=config();const r=await fetch(url+"/functions/v1/vm-provisioner",{method:"POST",headers:{apikey:key,Authorization:"Bearer "+token,"Content-Type":"application/json"},body:JSON.stringify({action,...payload}),cache:"no-store"});const data=await r.json().catch(()=>({}));if(!r.ok)throw Error(data.error||"Secure VM database operation failed ("+r.status+")");return data;}
function vncPassword(userId){const master=process.env.SIW_VNC_MASTER_SECRET;if(!master)throw Error("Per-user desktop security is not configured");return createHmac("sha256",master).update(userId).digest("base64url").slice(0,8);}
async function startSandbox(userId,request){
 const name="siw-user-"+userId.replace(/-/g,"").slice(0,20),region=process.env.SIW_SANDBOX_REGION||"bom1",password=vncPassword(userId);
 const box=await Sandbox.getOrCreate({name,resume:true,region,resources:{vcpus:2},architecture:"amd64",networkPolicy:"allow-all",ports:[8080,8081],timeout:Number(process.env.SIW_SANDBOX_TIMEOUT_MS||1200000),persistent:true,snapshotExpiration:0,keepLastSnapshots:{count:3,expiration:0},env:{SIW_VNC_PASSWORD:password},tags:{app:"super-it-world-vm",ownerUserId:userId,managedBy:"siw-provisioner",osProfile:"siw-lxqt-v1"},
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
 if(!ready){const failed=await box.runCommand({cmd:"bash",args:["-lc","test -f /var/lib/siw/bootstrap-failed"]});if(failed.exitCode===0)throw Error("Super IT World OS installation failed. Check the sandbox bootstrap log.");}
 await dbAction(request.token,"save",{requestId:request.id,sandboxName:name,region,status:ready?"ready":"provisioning"});
 return {processed:true,ready,sandbox:name,region,message:ready?"Your private Super IT World OS is ready with Chrome.":"Your private Super IT World OS is installing; Chrome and the desktop are being prepared."};
}
export default async function handler(req,res){
 if(req.method!=="POST"){res.setHeader("Allow","POST");return send(res,405,{error:"POST required"});}
 const auth=String(req.headers.authorization||"");const token=auth.startsWith("Bearer ")?auth.slice(7):"";
 if(!token||token.length>10000)return send(res,401,{error:"Sign in is required to provision your own VM."});
 let requestId=null;
 try{
  const user=await getUser(token);if(!user)return send(res,401,{error:"Your sign-in session has expired."});
  const claim=await dbAction(token,"claim",{capacity:Number(process.env.SIW_MAX_USER_VMS||8)});
  if(!claim.request)return send(res,200,{processed:false,vm:claim.vm||null,message:claim.message||"No pending VM request."});
  requestId=claim.request.id;
  if(!claim.canWork)return send(res,200,{processed:false,queued:!!claim.queued,request:claim.request,message:claim.message||"Your VM request is already being processed."});
  const result=await startSandbox(user.id,{...claim.request,token});
  return send(res,200,result);
 }catch(e){
  const message=String(e?.message||"VM provisioning failed").slice(0,300);
  try{if(requestId)await dbAction(token,"fail",{requestId,message});}catch{}
  return send(res,502,{error:message});
 }
}
