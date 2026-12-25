import React,{useEffect,useRef,useState} from "react";
import {GMAIL_SCOPE,readExpenseEmails,duplicateStatus,mergeReviewed,setReviewSelection,needsRepair,repairProposal,mergeRepairs,recommendedCategory,invalidPayee} from "./gmail.js";
import {TYPES,CATEGORIES,DIRECTIONS,directionOf,money,toPaise,safeSource,normalizeTxn,today} from "./finance.js";
const CLIENT="expense-hq.gmail.client-id";
let gis;
function loadGIS(){
 if(window.google?.accounts?.oauth2)return Promise.resolve();
 if(!gis)gis=new Promise((resolve,reject)=>{const s=document.createElement("script");s.src="https://accounts.google.com/gsi/client";s.async=true;s.onload=()=>window.google?.accounts?.oauth2?resolve():reject(Error("Google OAuth not available"));s.onerror=()=>reject(Error("Google OAuth could not load"));document.head.appendChild(s)}).catch(e=>{gis=null;throw e});
 return gis
}
function initial(){try{return localStorage.getItem(CLIENT)||""}catch{return""}}
function sourceAccount(row){try{return new URL(safeSource(row.source)).searchParams.get("authuser")||""}catch{return""}}
export default function GmailSync({open,data,onApply,onClose,notify}){
 const ref=useRef(null),token=useRef(null),run=useRef(0),controller=useRef(null),read=useRef(new Set());
 const [id,setId]=useState(initial),[ready,setReady]=useState(false),[busy,setBusy]=useState(false),[error,setError]=useState(""),[msg,setMsg]=useState(""),[result,setResult]=useState(null),[items,setItems]=useState([]),[mode,setMode]=useState("import");
 const base=data.rows.filter(r=>r.evidence!=="Demo"),repairRows=base.filter(needsRepair).filter(r=>sourceAccount(r));
 useEffect(()=>{if(!open){if(ref.current?.open)ref.current.close();return}if(!ref.current.open)ref.current.showModal();setError("");loadGIS().then(()=>setReady(true)).catch(e=>setError(e.message))},[open]);
 function close(force=false){if(!force&&items.some(r=>r.selected)&&!window.confirm("You still have selected records that have not been applied. Close without applying them?"))return;run.current++;controller.current?.abort();setBusy(false);setMsg("");onClose()}
 function reset(){read.current=new Set();setResult(null);setItems([])}
 function updateId(v){setId(v);controller.current?.abort();token.current=null;reset();try{localStorage.setItem(CLIENT,v.trim())}catch{}}
 async function scan(value,seq,{pageToken="",append=false,kind="import",repairIds=[],repairAccount=""}={}){
  controller.current?.abort();const control=new AbortController();controller.current=control;setBusy(true);setError("");setMsg(kind==="repair"?"Re-reading selected original bank alerts…":"Finding transaction alerts…");
  const prev=append?items:[],previous=append?result:null;
  if(!append){reset();setMode(kind)}
  try{
   const knownIds=kind==="repair"?[...read.current]:[...new Set([...base,...prev].map(r=>r.sourceId).filter(Boolean).concat([...read.current]))];
   const options={pageToken,expectedAccount:kind==="repair"?repairAccount:previous?.account||"",knownSourceIds:knownIds,signal:control.signal,onWait:s=>{if(seq===run.current)setMsg(s)}};
   if(kind==="repair")options.repairSourceIds=repairIds;else if(kind==="credits")options.creditsOnly=true;
   const r=await readExpenseEmails(value,(n,nTotal)=>{if(seq===run.current)setMsg("Reading "+n+" / "+nTotal+" alerts in this batch…")},fetch,options);
   if(seq!==run.current)return;
   for(const key of r.readIds||[])read.current.add(key);
   const seen=[...base,...prev];let proposed=[];
   if(kind==="repair"){
    const already=new Set(prev.map(x=>x.sourceId));
    proposed=r.candidates.filter(c=>!already.has(c.sourceId)).map(c=>repairProposal(c,base.find(x=>x.sourceId===c.sourceId),base)).filter(Boolean)
   }else{
    proposed=r.candidates.filter(c=>duplicateStatus(c,seen)!=="Exact message already imported").map(c=>{const duplicate=duplicateStatus(c,seen);seen.push(c);const category=(c.type==="Expense"||c.type==="Refund")?recommendedCategory(c.payee,base):c.category;return {...c,category,amountInput:(c.amountPaise/100).toFixed(2),duplicate,selected:!duplicate&&c.type!=="Transfer"&&c.confidence!=="Review"&&(c.type!=="Expense"||category!=="Uncategorized")}})
   }
   setResult({...r,candidates:undefined,readIds:undefined,kind,repairIds,repairAccount,scanned:(previous?.scanned||0)+r.scanned,known:(previous?.known||0)+r.alreadyKnown,unmatched:(previous?.unmatched||0)+r.unmatched,failures:(previous?.failures||0)+r.failures});
   setItems([...prev,...proposed]);setMsg(r.retryPage?"Partial scan saved for review. Retry this batch when ready.":kind==="repair"?"Review the corrected names and categories; amounts and dates will not be changed.":r.nextPageToken?"Batch complete. Review these alerts or scan the next 50.":"All matching pages scanned.");if(r.issue)setError(r.issue);
  }catch(e){if(seq===run.current){setError(e.message);setMsg("");if(e.status===401)token.current=null}}finally{if(seq===run.current)setBusy(false)}
 }
 function connect(options={kind:"import"}){
  if(busy)return;const clientId=id.trim();if(!/^[\w.-]+\.apps\.googleusercontent\.com$/.test(clientId)){setError("Paste a valid Google OAuth Web client ID, not a secret.");return}if(!ready){setError("Google OAuth library is not ready.");return}
  const seq=++run.current;if(token.current?.id===clientId&&Date.now()<token.current.exp)return scan(token.current.value,seq,options);
  setBusy(true);setError("");setMsg("Waiting for Google consent…");
  try{const c=window.google.accounts.oauth2.initTokenClient({client_id:clientId,scope:GMAIL_SCOPE,include_granted_scopes:false,prompt:"select_account",callback:r=>{if(seq!==run.current)return;if(r.error||!r.access_token||!String(r.scope||"").split(" ").includes(GMAIL_SCOPE)){setBusy(false);setMsg("");setError("Gmail read-only access not granted.");return}token.current={id:clientId,value:r.access_token,exp:Date.now()+Math.max(0,Number(r.expires_in||3600)-60)*1000};scan(r.access_token,seq,options)},error_callback:e=>{if(seq!==run.current)return;setBusy(false);setMsg("");setError("Google popup did not complete ("+(e.type||"error")+")")}});c.requestAccessToken()}catch(e){setBusy(false);setError(e.message);setMsg("")}
 }
 function begin(kind){
  if(items.some(r=>r.selected)&&!window.confirm("Start a different review? Unapplied selections will be cleared."))return;
  if(kind==="repair"){
   const account=sourceAccount(repairRows[0]||{});if(!account){setError("No source-linked transactions available to repair.");return}
   const ids=[...new Set(repairRows.filter(r=>sourceAccount(r)===account).map(r=>r.sourceId))];
   connect({kind,repairIds:ids,repairAccount:account})
  }else connect({kind})
 }
 function more(){
  if(!result||busy)return;
  if(result.kind==="repair"){
   const ids=result.repairIds.filter(x=>!read.current.has(x));
   if(!ids.length){setMsg("All accessible repair emails have been scanned.");return}
   connect({kind:"repair",repairIds:ids,repairAccount:result.repairAccount,append:true});
  }else{
   const next=result.retryPage?result.retryPageToken:result.nextPageToken;
   if(!next&&!result.retryPage)return;connect({kind:result.kind,pageToken:next,append:true})
  }
 }
 function edit(i,patch){setItems(old=>old.map((r,j)=>i===j?{...r,...patch}:r))}
 function updatePayee(i,r,payee){edit(i,{payee,...((r.type==="Expense"||r.type==="Refund")&&(!r.repair||r.originalCategory==="Uncategorized")?{category:recommendedCategory(payee,base)}:{})})}
 function apply(done=false){
  try{
   const selected=items.filter(r=>r.selected);if(!selected.length)throw Error("Select at least one reviewed transaction");
   if(mode!=="repair"&&selected.some(r=>invalidPayee(r.payee)&&r.payee!=="Unknown recipient — review"))throw Error("Some selected records contain invalid merchant text. Edit or deselect them before applying.");
   if(mode==="repair"){
    const merged=mergeRepairs(data.rows,selected);
    onApply({...data,rows:merged.rows,lastSync:today()});notify(merged.updated+" transaction names/categories corrected; "+merged.skipped+" unchanged or skipped. Amounts and dates preserved.");setItems(old=>old.filter(r=>!merged.updatedIds.includes(r.id)).map(r=>merged.skippedIds.includes(r.id)?{...r,selected:false}:r))
   }else{
    const normalized=selected.map(r=>normalizeTxn({...r,amountPaise:toPaise(r.amountInput)}));const merged=mergeReviewed(base,normalized);
    onApply({...data,demo:false,rows:merged.rows,lastSync:today()});notify(merged.added+" transactions added; "+merged.skipped+" exact duplicates skipped.")
   }
   if(mode!=="repair")setItems(old=>old.filter(r=>!r.selected));setError("");
   if(done){close(true);return}setMsg("Selected records saved locally. Click Done when finished to allow private cloud sync.")
  }catch(e){setError(e.message)}
 }
 const count=items.filter(r=>r.selected).length;
 const moreRepair=result?.kind==="repair"&&result.repairIds.some(x=>!read.current.has(x));
 return <dialog ref={ref} className="gmail-dialog" onCancel={e=>{e.preventDefault();close()}}>
 <div className="dialog-head"><div><span className="eyebrow">READ ONLY · ON DEMAND</span><h2>Refresh bank emails</h2></div><button className="iconbtn" aria-label="Close Gmail sync" onClick={()=>close()}>×</button></div>
 <div className="evidence-box"><strong>Connect your banking Gmail</strong><p>Read-only access. Review up to 50 alert messages per batch. The app pauses for Gmail quota limits and never stores raw email bodies or access tokens permanently.</p><p>Use Repair imported transactions to re-read original source emails and correct merchant names/categories in place. Amounts, dates and existing references are preserved. Unrecognized recipients must be reviewed manually.</p><p><a href="https://console.cloud.google.com/apis/library/gmail.googleapis.com" target="_blank" rel="noopener noreferrer">Gmail API</a> · <a href="https://developers.google.com/workspace/guides/configure-oauth-consent" target="_blank" rel="noopener noreferrer">OAuth setup</a></p></div>
 <label className="gmail-label">OAuth Web Client ID<input value={id} disabled={busy} placeholder="…apps.googleusercontent.com" onChange={e=>updateId(e.target.value)} autoComplete="off"/></label>
 <p className="gmail-hint">Authorized JavaScript origin: <code>{location.origin}</code>. Add your banking Gmail to the test users of your OAuth project.</p>
 <div className="gmail-controls"><button className="btn primary" onClick={()=>begin("import")} disabled={busy||!ready}>{busy?"Scanning…":"Connect / Refresh Gmail"}</button><button className="btn" disabled={busy||!ready} onClick={()=>begin("credits")}>Find credit alerts</button><button className="btn" disabled={busy||!ready||!repairRows.length} onClick={()=>begin("repair")}>Repair imported transactions ({repairRows.length})</button><button className="btn" disabled={busy} onClick={()=>{controller.current?.abort();token.current=null;reset();setMsg("Disconnected locally.")}}>Disconnect</button></div>
 {msg&&<p role="status" className="gmail-hint">{msg}</p>}{error&&<p role="alert" className="gmail-error">{error}</p>}
 <div className="gmail-review-toolbar"><span className="status good">{count} selected</span><div className="gmail-controls"><button className="btn" onClick={()=>close()}>Done</button><button className="btn" disabled={busy||!count} onClick={()=>apply(false)}>Apply selected</button><button className="btn primary" disabled={busy||!count} onClick={()=>apply(true)}>Apply &amp; Done</button></div></div>
 {result&&<section><div className="section-head"><div><h3>{mode==="repair"?"Review corrections":mode==="credits"?"Review incoming credits":"Review extracted transactions"}</h3><p className="gmail-hint">{result.scanned} emails scanned · {result.known} already skipped · {result.unmatched} unsupported or ambiguous · {result.failures} unreadable{result.nextPageToken?" · more pages available":""}</p></div></div>
 <div className="gmail-controls">{mode==="repair"&&<button className="textbtn" disabled={busy} onClick={()=>setItems(old=>old.map(r=>({...r,selected:r.confidence==="Suggested correction"&&!r.mismatch})))}>Select suggested corrections</button>}<button className="textbtn" disabled={busy||!items.some(r=>!r.selected)} onClick={()=>setItems(old=>setReviewSelection(old,true))}>Select all</button><button className="textbtn" disabled={busy||!items.some(r=>r.selected)} onClick={()=>setItems(old=>setReviewSelection(old,false))}>Deselect all</button>{(result.nextPageToken||result.retryPage||moreRepair)&&<button className="btn primary-import" disabled={busy} onClick={more}>{result.retryPage?"Retry this batch":mode==="repair"?"Scan next repair batch":"Scan next 50 older alerts"}</button>}</div>
 {items.map((r,i)=><div className="gmail-candidate" key={r.id}><div className="gmail-cand-head"><label><input type="checkbox" disabled={busy} checked={r.selected} onChange={e=>edit(i,{selected:e.target.checked})}/>Include</label><span className={"status "+(r.duplicate||r.repair?"attn":"")}>{r.duplicate||r.confidence}</span><strong>{directionOf(r)==="Credit"?"+":directionOf(r)==="Debit"?"−":""}{money(r.amountPaise)}</strong><span className="status">{directionOf(r)}</span><small>{r.account}</small>{safeSource(r.source)&&<a href={r.source} target="_blank" rel="noopener noreferrer">Original email</a>}</div>
 {r.repair&&<p className="gmail-hint">Existing: {r.originalPayee} · {r.originalCategory}{r.mismatch?" · Alert amount/direction differs; verify manually. Existing amount/date/type kept.":""}</p>}
 <div className="form-grid"><label>Merchant / person<input disabled={busy} value={r.payee} onChange={e=>updatePayee(i,r,e.target.value)}/></label><label>Amount (₹)<input disabled={busy||r.repair} type="text" inputMode="decimal" value={r.amountInput} onChange={e=>edit(i,{amountInput:e.target.value})}/></label><label>Type<select disabled={busy||r.repair} value={r.type} onChange={e=>edit(i,{type:e.target.value})}>{TYPES.map(x=><option key={x}>{x}</option>)}</select></label>{r.type==="Transfer"&&<label>Transfer direction<select disabled={busy||r.repair} value={directionOf(r)} onChange={e=>edit(i,{direction:e.target.value})}>{DIRECTIONS.map(x=><option key={x}>{x}</option>)}</select></label>}<label>Category<select disabled={busy} value={r.category} onChange={e=>edit(i,{category:e.target.value})}>{CATEGORIES.map(x=><option key={x}>{x}</option>)}</select></label><label>Transaction date<input disabled={busy||r.repair} type="date" value={r.date} onChange={e=>edit(i,{date:e.target.value})}/></label><label>Account (masked)<input disabled={busy||r.repair} maxLength={60} value={r.account} onChange={e=>edit(i,{account:e.target.value})}/></label></div></div>)}
 {items.length===0&&<div className="empty">{mode==="repair"?"No remaining supported corrections. You can edit uncertain transactions manually.":"No new supported transaction alerts."}</div>}
 </section>}
 </dialog>
}
