import {createHmac,timingSafeEqual} from "node:crypto";
import {Sandbox} from "@vercel/sandbox";
import {USER_VM_BOOTSTRAP} from "../lib/user-vm-bootstrap.js";
const json=(r,s,d)=>{r.statusCode=s;r.setHeader("Content-Type","application/json; charset=utf-8");r.setHeader("Cache-Control","no-store");r.setHeader("X-Content-Type-Options","nosniff");r.end(JSON.stringify(d))};
function matches(a,b){if(!a||!b)return false;const x=Buffer.from(a),y=Buffer.from(b);return x.length===y.length&&timingSafeEqual(x,y)}
function password(id){const k=process.env.SIW_VNC_MASTER_SECRET;if(!k)throw Error("VNC master secret missing");return createHmac("sha256",k).update(id).digest("base64url").slice(0,8)}
function cfg(){const u=process.env.SUPABASE_URL,k=process.env.SUPABASE_SECRET_KEY||process.env.SUPABASE_SERVICE_ROLE_KEY;if(!u||!k)throw Error("Supabase server credentials missing");return {u:u.replace(/\/$/,""),k}}
async function db(path,opt={}){const {u,k}=cfg(),r=await fetch(u+"/rest/v1/"+path,{...opt,headers:{apikey:k,...(k.startsWith("sb_secret_")?{}:{Authorization:"Bearer "+k}),"Content-Type":"application/json",...(opt.headers||{})},cache:"no-store"}),t=await r.text();if(!r.ok)throw Error("Database "+r.status+": "+t.slice(0,300));return t?JSON.parse(t):null}
async function patchRequest(id,body){return db("vm_requests?id=eq."+encodeURIComponent(id),{method:"PATCH",headers:{Prefer:"return=minimal"},body:JSON.stringify({...body,updated_at:new Date().toISOString()})})}
async function saveVm(body){return db("user_vms?on_conflict=user_id",{method:"POST",headers:{Prefer:"resolution=merge-duplicates,return=minimal"},body:JSON.stringify(body)})}
async function processOne(){
 const claimed=await db("rpc/claim_next_vm_request",{method:"POST",body:"{}"}),request=Array.isArray(claimed)?claimed[0]:claimed;
 if(!request?.id)return {processed:false,message:"No pending VM requests."};
 const userId=request.user_id,name="siw-user-"+userId.replace(/-/g,"").slice(0,20),region=process.env.SIW_SANDBOX_REGION||"bom1";
 try{
  const existing=await db("user_vms?select=id,status&user_id=eq."+encodeURIComponent(userId)+"&limit=1");
  const active=await db("user_vms?select=id&status=in.(provisioning,ready,stopped)&limit=1000");
  const capacity=Math.max(1,Math.min(100,Number(process.env.SIW_MAX_USER_VMS||8)));
  if(!existing.length&&active.length>=capacity){await patchRequest(request.id,{status:"pending",lease_until:new Date(Date.now()+10*60*1000).toISOString(),last_error:"Virtual Lab capacity is full; request remains queued."});return {processed:true,ready:false,queued:true,message:"Current VM capacity is full. Your request remains safely queued."};}
  const box=await Sandbox.getOrCreate({name,region,resources:{vcpus:1},architecture:"amd64",networkPolicy:"allow-all",ports:[8080,8081],timeout:Number(process.env.SIW_SANDBOX_TIMEOUT_MS||1200000),persistent:true,snapshotExpiration:0,keepLastSnapshots:{count:3,expiration:0},env:{SIW_VNC_PASSWORD:password(userId)},tags:{app:"super-it-world-vm",ownerUserId:userId,managedBy:"siw-provisioner"},
   onCreate:async sbx=>{await sbx.fs.writeFile("/vercel/sandbox/siw-bootstrap-user-vm.sh",USER_VM_BOOTSTRAP);await sbx.runCommand({cmd:"bash",args:["-lc","chmod +x /vercel/sandbox/siw-bootstrap-user-vm.sh && nohup bash /vercel/sandbox/siw-bootstrap-user-vm.sh >/tmp/siw-bootstrap.log 2>&1 </dev/null &"],detached:true})},
   onResume:async sbx=>{await sbx.runCommand({cmd:"bash",args:["-lc","if [ ! -f /var/lib/siw/bootstrap-complete ] && [ -x /vercel/sandbox/siw-bootstrap-user-vm.sh ] && ! pgrep -af '[s]iw-bootstrap-user-vm.sh' >/dev/null 2>&1; then nohup bash /vercel/sandbox/siw-bootstrap-user-vm.sh >/tmp/siw-bootstrap.log 2>&1 </dev/null & fi; if [ -x /usr/local/bin/siw-start-desktop ]; then nohup /usr/local/bin/siw-start-desktop >/tmp/siw-desktop.log 2>&1 </dev/null & fi"],env:{SIW_VNC_PASSWORD:password(userId)},detached:true})}
  });
  const test=await box.runCommand({cmd:"bash",args:["-lc","test -f /var/lib/siw/bootstrap-complete"]}),ready=test.exitCode===0;
  if(!ready){const failed=await box.runCommand({cmd:"bash",args:["-lc","test -f /var/lib/siw/bootstrap-failed"]});const canRetry=Number(request.attempt_count||0)===1&&(!existing.length||existing[0].status==="failed");if(failed.exitCode===0&&!canRetry)throw Error("VM bootstrap failed. Submit a new VM request to retry.");await box.runCommand({cmd:"bash",args:["-lc","if [ ! -f /var/lib/siw/bootstrap-complete ] && [ -x /vercel/sandbox/siw-bootstrap-user-vm.sh ] && ! pgrep -af '[s]iw-bootstrap-user-vm.sh' >/dev/null 2>&1; then nohup bash /vercel/sandbox/siw-bootstrap-user-vm.sh >/tmp/siw-bootstrap.log 2>&1 </dev/null & fi"],detached:true});}
  await saveVm({user_id:userId,request_id:request.id,sandbox_name:name,region,status:ready?"ready":"provisioning",desktop_port:8081,terminal_port:8080,last_heartbeat:new Date().toISOString()});
  await patchRequest(request.id,{status:ready?"ready":"provisioning",sandbox_name:name,lease_until:null,last_error:null});
  return {processed:true,ready,sandbox:name,region,message:ready?"VM ready with Chrome and desktop":"VM created; Chrome and desktop installation is still running"};
 }catch(e){const n=Number(request.attempt_count||0);if(n>=3)await db("user_vms?user_id=eq."+encodeURIComponent(userId),{method:"PATCH",headers:{Prefer:"return=minimal"},body:JSON.stringify({status:"failed",updated_at:new Date().toISOString()})}).catch(()=>{});await patchRequest(request.id,{status:n>=3?"failed":"pending",lease_until:null,last_error:String(e.message||"Provisioning failed").slice(0,300)});return {processed:true,ready:false,error:String(e.message||"Provisioning failed").slice(0,300),retry:n<3}}
}
export default async function handler(req,res){if(!["GET","POST"].includes(req.method)){res.setHeader("Allow","GET, POST");return json(res,405,{error:"Method not allowed"})}const token=String(req.headers.authorization||"").replace(/^Bearer\s+/i,"");if(!matches(token,process.env.PROVISIONER_SECRET))return json(res,401,{error:"Provisioner authentication failed"});try{return json(res,200,await processOne())}catch(e){return json(res,503,{error:"Provisioner unavailable",detail:String(e.message||"").slice(0,250)})}}
