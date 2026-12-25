import React,{useEffect,useRef,useState} from "react";
import {parseConfig,serialize,decodeRemote,decideRemote,assertRevision} from "./sync-model.js";
import "./cloud-sync.css";
const CONFIG_KEY="personal-hq.firebase-config.v1";
const prefix="https://www.gstatic.com/firebasejs/13.5.1/";
let loading;
function sdk(){
 if(!loading)loading=Promise.all([
  import(/* @vite-ignore */ prefix+"firebase-app.js"),
  import(/* @vite-ignore */ prefix+"firebase-auth.js"),
  import(/* @vite-ignore */ prefix+"firebase-firestore.js")
 ]).then(xs=>Object.assign({},...xs)).catch(e=>{loading=null;throw Error("Firebase SDK could not load. Check your internet connection.")});
 return loading;
}
function setting(){try{return parseConfig(import.meta.env.VITE_FIREBASE_CONFIG||localStorage.getItem(CONFIG_KEY)||"")}catch{return null}}
function stored(key){try{return JSON.parse(localStorage.getItem(key)||"null")}catch{return null}}
function store(key,val){try{localStorage.setItem(key,JSON.stringify(val))}catch{}}
function message(e){return e.code==="permission-denied"?"Cloud access denied. Check the owner-only Firestore rules and signed-in Google account.":e.message||String(e)}
function downloadBackup(appId,data){const url=URL.createObjectURL(new Blob([JSON.stringify(data,null,2)],{type:"application/json"}));const link=document.createElement("a");link.href=url;link.download=appId+"-before-cloud-change.json";link.click();setTimeout(()=>URL.revokeObjectURL(url),500)}
export default function CloudSync({appId,data,setData,parse,editing=false}){
 const [config,setConfig]=useState(setting),[raw,setRaw]=useState(""),[showSetup,setShowSetup]=useState(false),[ui,setUI]=useState({phase:"local",text:"Only this device; connect to sync."}),[identity,setIdentity]=useState(""),[readySDK,setReadySDK]=useState(false);
 const current=useRef(data),editingRef=useRef(editing),sessionRef=useRef(null),authRef=useRef(null);
 current.current=data;editingRef.current=editing;
 function show(s,phase,text){if(!s||sessionRef.current===s){if(s)s.phase=phase;setUI({phase,text})}}
 function accept(s,remote){s.base=remote;if(remote)store(s.marker,remote);else store(s.marker,null)}
 function incoming(s,remote,force=false){
  if(sessionRef.current!==s)return;
  if(editingRef.current&&!force){s.queued=remote;s.queuedSet=true;show(s,"editing","Cloud update waiting while you edit.");return}
  if(s.pending&&remote?.payload===s.pending.payload&&remote.revision===s.pending.revision){accept(s,remote);s.conflict=undefined;s.conflicted=false;show(s,"ready","Saved to cloud.");return}
  const local=serialize(parse(current.current)),marker=stored(s.marker);
  if(s.conflicted&&remote?.payload!==local){s.base=remote;s.conflict=remote;s.conflicted=true;show(s,"conflict","This device and cloud differ. Choose which version to keep; nothing was overwritten.");return}
  const action=decideRemote({local,localDemo:current.current.demo,known:s.base,remote,marker});
  if(action==="conflict"){s.base=remote;s.conflict=remote;s.conflicted=true;show(s,"conflict","This device and cloud differ. Choose which version to keep; nothing was overwritten.");return}
  accept(s,remote);s.conflict=undefined;s.conflicted=false;
  if(action==="adopt"&&remote){const parsed=parse(JSON.parse(remote.payload));current.current=parsed;setData(parsed)}
  show(s,"ready",remote?"Cloud connected · synced changes appear on your other device.":"Cloud connected · next real record will be synced.");
 }
 function openSession(service,user){
  const s={service,user,marker:"hq.sync."+service.projectId+"."+user.uid+"."+appId,base:undefined,phase:"connecting",pending:null,queuedSet:false,conflict:undefined,unsubscribe:null};
  sessionRef.current=s;
  s.document=service.doc(service.db,"owners",user.uid,"dashboards",appId);
  show(s,"connecting","Checking your private cloud copy…");
  s.unsubscribe=service.onSnapshot(s.document,{includeMetadataChanges:true},snap=>{
    if(sessionRef.current!==s||snap.metadata.fromCache||snap.metadata.hasPendingWrites)return;
    try{incoming(s,decodeRemote(snap,parse))}catch(e){show(s,"error",message(e))}
  },e=>show(s,"error",message(e)));
  return s;
 }
 function stopSession(){const s=sessionRef.current;s?.unsubscribe?.();sessionRef.current=null}
 useEffect(()=>{
  if(!config)return;
  let active=true,unsub;
  setReadySDK(false);show(null,"connecting","Preparing Google sign-in…");
  sdk().then(f=>{
   if(!active)return;
   const appName=appId+"-"+config.projectId;
   const app=f.getApps().find(a=>a.name===appName)||f.initializeApp(config,appName);
   const auth=f.getAuth(app),db=f.getFirestore(app);
   authRef.current={...f,auth,db,projectId:config.projectId};setReadySDK(true);
   unsub=f.onAuthStateChanged(auth,user=>{
    if(!active)return;stopSession();setIdentity(user?.email||"");
    if(!user){show(null,"local","Sign in with the same Google account on both devices.");return}
    if(!user.emailVerified){show(null,"error","Use a verified Google account.");return}
    openSession(authRef.current,user)
   },e=>show(null,"error",message(e)))
  }).catch(e=>{if(active)show(null,"error",message(e))});
  return()=>{active=false;unsub?.();stopSession();authRef.current=null};
 },[config,appId]);
 useEffect(()=>{
  const s=sessionRef.current;if(!s||editing||!s.queuedSet)return;
  const r=s.queued;s.queuedSet=false;try{incoming(s,r,true)}catch(e){show(s,"error",message(e))}
 },[editing]);
 async function send(s,force=false){
  if(sessionRef.current!==s||s.pending||(!force&&s.phase!=="ready")||s.base===undefined||current.current.demo)return;
  let payload;try{payload=serialize(parse(current.current))}catch(e){show(s,"error",message(e));return}
  if(!force&&s.base?.payload===payload)return;
  const expected=s.base,revision=(expected?.revision||0)+1;
  s.pending={payload,revision};show(s,"saving","Saving to cloud…");
  const f=s.service;
  try{
   await f.runTransaction(f.db,async tx=>{
    const actual=decodeRemote(await tx.get(s.document),parse);
    assertRevision(actual,expected);
    tx.set(s.document,{revision,payload,updatedAt:f.serverTimestamp()})
   });
   if(sessionRef.current!==s)return;
   // Do not roll back a newer snapshot received while this write was in flight.
   if(!s.base||s.base.revision<=revision){accept(s,{revision,payload});s.conflict=undefined;s.conflicted=false;show(s,"ready","Saved to cloud.")}
  }catch(e){
   if(sessionRef.current!==s)return;
   if(e.code==="revision-conflict"){try{s.pending=null;incoming(s,decodeRemote(await f.getDocFromServer(s.document),parse),true)}catch(err){show(s,"error",message(err))}}
   else show(s,"error",message(e))
  }finally{if(sessionRef.current===s){s.pending=null;setUI(v=>({...v}))}}
 }
 useEffect(()=>{
  const s=sessionRef.current;if(!s||editing||ui.phase!=="ready"||s.pending||data.demo||s.base===undefined)return;
  try{if(s.base?.payload===serialize(parse(data)))return}catch(e){show(s,"error",message(e));return}
  const t=setTimeout(()=>send(s),950);return()=>clearTimeout(t);
 },[data,ui,editing]);
 async function login(){
  const f=authRef.current;if(!f)return;
  show(null,"connecting","Opening Google sign-in…");
  try{const provider=new f.GoogleAuthProvider();provider.setCustomParameters({prompt:"select_account"});await f.signInWithPopup(f.auth,provider)}
  catch(e){show(null,"error",message(e))}
 }
 async function logout(){const f=authRef.current,s=sessionRef.current;if(!f||s?.pending)return;if(s&&!current.current.demo&&s.base?.payload!==serialize(parse(current.current))&&!window.confirm("Some changes may not be synced. Sign out and keep them only on this device?"))return;try{stopSession();await f.signOut(f.auth);setIdentity("");show(null,"local","Signed out. Existing local copy remains on this device.")}catch(e){show(null,"error",message(e))}}
 function saveConfig(e){e.preventDefault();try{const c=parseConfig(raw);store(CONFIG_KEY,c);setConfig(c);setShowSetup(false);setRaw("")}catch(e){show(null,"error",message(e))}}
 function useCloud(){const s=sessionRef.current;if(!s?.conflict&&s?.base===null){show(s,"error","Cloud copy no longer exists. Keep your device copy and download a private backup.");return}const remote=s?.conflict??s?.base;if(!remote||!window.confirm("Replace this device with the cloud version? A private backup of this device will be downloaded first."))return;downloadBackup(appId,current.current);const parsed=parse(JSON.parse(remote.payload));current.current=parsed;setData(parsed);accept(s,remote);s.conflict=undefined;s.conflicted=false;show(s,"ready","Cloud copy loaded.")}
 function keepDevice(){const s=sessionRef.current;if(!s||!window.confirm("Replace the cloud copy with this device's data? Other devices will receive this version."))return;if(current.current.demo){show(s,"conflict","Demo data cannot replace your private cloud copy.");return}if(s.base)downloadBackup(appId,parse(JSON.parse(s.base.payload)));send(s,true)}
 function retry(){const s=sessionRef.current;if(!s){if(config)setConfig({...config});return}stopSession();openSession(s.service,s.user)}
 return <section className="cloud-sync" aria-label="Private cloud sync">
  <div className="cloud-sync-head"><div><span className="eyebrow">CROSS-DEVICE CLOUD SYNC</span><strong>{identity?"Google account connected":config?"Sync from any device":"Stay in sync across Mac and iPhone"}</strong><p role="status">{ui.text}{data.demo&&identity?" Demo is never uploaded.":""}</p>{identity&&<small>{identity} · Sign in with this account on your other device.</small>}</div><div className="cloud-sync-actions">
   {!config?<button className="btn primary" onClick={()=>setShowSetup(x=>!x)}>Set up cloud sync</button>:!identity?<><button className="btn primary" onClick={login} disabled={!readySDK||ui.phase==="connecting"}>Sign in with Google</button><button className="btn" onClick={()=>setShowSetup(x=>!x)}>Settings</button></>:<button className="btn" onClick={logout} disabled={ui.phase==="saving"}>Sign out</button>}
   {identity&&ui.phase==="error"&&<button className="btn" onClick={retry}>Retry cloud sync</button>}
   {identity&&ui.phase==="ready"&&data.demo&&sessionRef.current?.base&&<button className="btn" onClick={useCloud}>Load cloud data</button>}
  </div></div>
  {ui.phase==="conflict"&&<div className="cloud-conflict"><p>Back up edits before resolving a mismatch. Keep this device overwrites the cloud copy; use cloud replaces this device.</p><div className="cloud-sync-actions"><button className="btn" onClick={useCloud}>Use cloud version</button><button className="btn primary" onClick={keepDevice}>Keep this device</button></div></div>}
  {showSetup&&!identity&&<form className="cloud-setup" onSubmit={saveConfig}><label>Firebase web app configuration (JSON, not a private key)<textarea value={raw} onChange={e=>setRaw(e.target.value)} placeholder={'{"apiKey":"…","authDomain":"…","projectId":"…","appId":"…"}'} rows="4" required/></label><p>Set up the free project and owner-only Firestore rules first. See CLOUD-SETUP.md. The configuration is public; never paste a service-account key or OAuth secret.</p><button className="btn primary" type="submit">Save configuration</button></form>}
 </section>
}
