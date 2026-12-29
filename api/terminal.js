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
import {createHmac,timingSafeEqual,randomUUID} from "node:crypto";
import {Sandbox} from "@vercel/sandbox";
const COOKIE="siw_owner_session";
const MACHINES={admin:{name:"siw-owner-admin-sandbox-01",session:"siw-admin"},personal:{name:"siw-owner-workspace-01",session:"siw-personal"}};
function getSession(req){
 const raw=String(req.headers.cookie||"").split(";").map(x=>x.trim()).find(x=>x.startsWith(COOKIE+"="));
 if(!raw)return false;
 let value;try{value=decodeURIComponent(raw.slice(COOKIE.length+1));}catch{return false;}
 const [expires,sig]=value.split(".");
 const secret=process.env.SIW_SESSION_SECRET;
 if(!secret||!expires||!sig||!/^[0-9]+$/.test(expires)||Number(expires)<Math.floor(Date.now()/1000))return false;
 const expected=createHmac("sha256",secret).update(expires).digest("base64url");
 const a=Buffer.from(sig),b=Buffer.from(expected);
 return a.length===b.length&&timingSafeEqual(a,b);
}
function send(res,status,data){res.statusCode=status;res.setHeader("Content-Type","application/json; charset=utf-8");res.setHeader("Cache-Control","no-store");res.setHeader("X-Content-Type-Options","nosniff");res.end(JSON.stringify(data));}
function body(req){if(req.body&&typeof req.body==="object")return req.body;if(typeof req.body==="string"){try{return JSON.parse(req.body)}catch{}}return {};}
function shellQuote(value){return "'"+value.replace(/'/g,"'\\''")+"'";}
const wait=ms=>new Promise(resolve=>setTimeout(resolve,ms));
export default async function handler(req,res){
 if(req.method!=="POST"){res.setHeader("Allow","POST");return send(res,405,{error:"Use POST."});}
 if(!sameOrigin(req))return send(res,403,{error:"Request origin rejected."});
 if(!getSession(req))return send(res,401,{error:"Owner session required."});
 const data=body(req),terminal=data.terminal,command=typeof data.command==="string"?data.command.trim():"";
 if(!Object.hasOwn(MACHINES,terminal))return send(res,400,{error:"Choose admin or personal terminal."});
 if(!command||command.length>5000||/[\r\n]/.test(command))return send(res,400,{error:"Enter one command up to 5,000 characters."});
 const machine=MACHINES[terminal],startMarker="__SIW_START_"+randomUUID().replace(/-/g,"")+"__",endMarker="__SIW_DONE_"+randomUUID().replace(/-/g,"")+"__";
 try{
  const sandbox=await Sandbox.get({name:machine.name,resume:true});
  const initCommand="tmux has-session -t "+machine.session+" 2>/dev/null || tmux new-session -d -s "+machine.session+" -c /vercel/workspace";
  const init=await sandbox.runCommand({cmd:"bash",args:["-lc",initCommand],cwd:"/vercel",timeoutMs:5000});
  if(init.exitCode!==0)return send(res,502,{error:"Could not initialise the terminal shell."});
  const line="printf '\\n"+startMarker+"\\n'; "+command+"; __siw_rc=$?; printf '\\n"+endMarker+":%s\\n' \"$__siw_rc\"";
  const sendCommand="tmux send-keys -t "+machine.session+":0 -l "+shellQuote(line)+"; sleep 0.15; tmux send-keys -t "+machine.session+":0 Enter";
  const sent=await sandbox.runCommand({cmd:"bash",args:["-lc",sendCommand],cwd:"/vercel",timeoutMs:5000});
  if(sent.exitCode!==0)return send(res,502,{error:"Could not send the command to the terminal shell."});
  let captured="";
  const startPattern=new RegExp("\n"+startMarker+"\r?\n");
  const endPattern=new RegExp("\n"+endMarker+":(-?[0-9]+)\r?\n");
  for(let i=0;i<150;i++){
   const capture=await sandbox.runCommand("tmux",["capture-pane","-t",machine.session+":0","-p","-S","-200"]);
   captured=await capture.output("stdout");
   const endMatch=endPattern.exec(captured);
   const startMatch=startPattern.exec(captured);
   if(startMatch&&endMatch&&endMatch.index>startMatch.index){
    const outputStart=startMatch.index+startMatch[0].length;
    const stdout=captured.slice(outputStart,endMatch.index).replace(/\r/g,"").trimEnd();
    return send(res,200,{terminal,sandbox:machine.name,stdout:stdout.slice(0,12000),stderr:"",exitCode:Number(endMatch[1]),running:false});
   }
   await wait(300);
  }
  return send(res,200,{terminal,sandbox:machine.name,stdout:"Command is still running. Wait for it to finish before sending another command.",stderr:"",exitCode:null,running:true});
 }catch(e){return send(res,502,{error:"Could not run the command in the "+terminal+" sandbox. The session may need to resume."});}
}
