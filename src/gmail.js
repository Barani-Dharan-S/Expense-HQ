import {toPaise,suggestCategory,normalizeTxn,today,directionOf} from "./finance.js";
export const GMAIL_SCOPE="https://www.googleapis.com/auth/gmail.readonly";
export const CREDIT_QUERY='newer_than:90d -in:spam -in:trash -subject:OTP -subject:"one time password" -subject:statement -subject:"payment due" {subject:credited subject:credit subject:received subject:refund subject:deposit subject:NEFT subject:IMPS "is credited" "has been credited"}';
const API="https://gmail.googleapis.com/gmail/v1/users/me";
const Q='newer_than:90d -in:spam -in:trash -subject:OTP -subject:"one time password" -subject:statement -subject:"payment due" {subject:transaction subject:debited subject:credited subject:"spent" subject:"UPI" subject:"refund" subject:"payment received" subject:credit subject:received subject:deposit subject:NEFT subject:IMPS}';
const clean=s=>String(s??"").replace(/[\u034f\u200b\u2060]/g,"").replace(/\s+/g," ").trim();
function header(m,name){return m.payload?.headers?.find(h=>h.name.toLowerCase()===name.toLowerCase())?.value||""}
function decode(s){try{return new TextDecoder().decode(Uint8Array.from(atob(s.replace(/-/g,"+").replace(/_/g,"/")),c=>c.charCodeAt(0)))}catch{return""}}
function textBody(m){
 const plain=[],html=[];function walk(p){if(p?.filename)return;if(p?.mimeType==="text/plain"&&p.body?.data)plain.push(decode(p.body.data));else if(p?.mimeType==="text/html"&&p.body?.data)html.push(decode(p.body.data));(p?.parts||[]).forEach(walk)}walk(m.payload);
 const h=html.join("\n").replace(/<style\b[^>]*>[\s\S]*?<\/style>/gi," ").replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi," ").replace(/<br\s*\/?>|<\/(?:p|div|tr|td|li|h[1-6])>/gi,"\n").replace(/<[^>]*>/g," ").replace(/&nbsp;|&#160;/g," ").replace(/&amp;/g,"&").replace(/&#8377;|&#x20b9;/gi,"₹");
 return (plain.join("\n")||h||m.snippet||"").slice(0,14000).replace(/[\u034f\u200b\u2060]/g,"");
}
const footer=/\b(?:if\s+(?:you\s+(?:have\s+not|haven['’]?t|did\s+not|do\s+not|don['’]?t|notice)|this\s+(?:transaction|payment)\s+(?:was\s+not|is\s+not))|if\s+not\s+done\s+by\s+you|not\s+you[?]|to\s+report\s+(?:a|this|an|unauthori[sz]ed)|report\s+(?:an?\s+)?unauthori[sz]ed|for\s+(?:any\s+)?(?:queries|assistance|help|support)|contact\s+(?:us|customer\s+care)|need\s+help|thank\s+you\s+for\s+banking|when\s+in\s+india|when\s+abroad|toll[ -]?free|block\s+upi|we['’]re\s+here\s+to\s+support)\b/i;
function transactionText(body){const i=body.search(footer);return clean(i>=0?body.slice(0,i):body)}
export function invalidPayee(value){const p=clean(value);return !p||p.length<2||/^unknown recipient|^not identified|^[:;.,]|^\d+$|^(?:us|bank|a|b|c|the bank)(?:[ .:]*)$/i.test(p)||footer.test(p)||/\b(?:customer support|customer care|support you|click here|helpline|call us|SMS ['’"]?BLOCK|report it)\b/i.test(p)}
function dateFrom(m,t){let match=t.match(/\b(?:on\s+|date\s*[:=-]\s*)(\d{4}-\d{2}-\d{2})\b/i);if(match)return match[1];match=t.match(/\b(?:on\s+|date\s*[:=-]\s*)(\d{1,2})[-/](\d{1,2})[-/](\d{2}|\d{4})\b/i);if(match){const y=match[3].length===2?"20"+match[3]:match[3];return y+"-"+match[2].padStart(2,"0")+"-"+match[1].padStart(2,"0")}match=t.match(/\b(?:on\s+|date\s*[:=-]\s*)(\d{1,2})[- ]([A-Za-z]{3})[- ,]+(\d{2}|\d{4})\b/i);if(match){const i=["jan","feb","mar","apr","may","jun","jul","aug","sep","oct","nov","dec"].indexOf(match[2].toLowerCase());if(i>=0)return (match[3].length===2?"20"+match[3]:match[3])+"-"+String(i+1).padStart(2,"0")+"-"+match[1].padStart(2,"0")}const date=new Date(Number(m.internalDate));return Number.isNaN(date.getTime())?today():date.toLocaleDateString("sv-SE",{timeZone:"Asia/Kolkata"})}
function bankName(from,t){const s=from+" "+t.slice(0,250);return [/HDFC/i,/ICICI/i,/AXIS/i,/SBI|State Bank/i,/KOTAK/i,/IDFC/i,/YES BANK/i,/Federal Bank/i].map((re,i)=>re.test(s)?["HDFC Bank","ICICI Bank","Axis Bank","SBI","Kotak Bank","IDFC Bank","YES Bank","Federal Bank"][i]:null).find(Boolean)||"Bank alert"}
const amountPattern="(?:INR|Rs\\.?|₹)\\s*([0-9][0-9,]*(?:\\.[0-9]{1,2})?)";
const act="(?:debited|spent|paid|credited|received|refunded|sent|deducted|withdrawn|purchased|charged)";
const takeAmount=new RegExp(amountPattern+"\\s*(?:(?:has|have)\\s+been\\s+|was\\s+|is\\s+|were\\s+)?(?:successfully\\s+)?("+act+")","gi");
const takeReversed=new RegExp("("+act+")\\s*(?:with|by|for|of|an amount of)?\\s*"+amountPattern,"gi");
function parseAmountAndType(t){
 const found=[];for(const m of t.matchAll(takeAmount))found.push({amount:toPaise(m[1]),verb:m[2]});for(const m of t.matchAll(takeReversed))found.push({amount:toPaise(m[2]),verb:m[1]});let candidates=found.filter(x=>x.amount);
 if(!candidates.length)return null;const distinct=[...new Set(candidates.map(x=>x.amount))];if(distinct.length!==1)return null;
 const words=candidates.map(x=>x.verb.toLowerCase()).join(" ");let type;
 const hasDebit=/\b(?:debited|spent|paid|sent|deducted|withdrawn|purchased|charged)\b/.test(words),hasCredit=/\b(?:credited|received|refunded)\b/.test(words);
 if(hasDebit===hasCredit)return null;
 const direction=hasCredit?"Credit":"Debit";
 if(/\b(?:credit card|card)\b.{0,60}\b(?:bill payment|payment received|payment credited|payment of)\b|\b(?:payment received|paid)\b.{0,70}\bcredit card\b/i.test(t))type="Transfer";
 else if(/refund(?:ed)?\b|reversal|reversed/i.test(t)&&/credited|refunded|received/.test(words))type="Refund";
 else if(/credited|received|refunded/.test(words)&&!/debited|spent|withdrawn|sent|charged/.test(words))type="Income";
 else if(/debited|spent|paid|sent|deducted|withdrawn|purchased|charged/.test(words)&&!/credited|refunded/.test(words))type="Expense";
 else return null;
 return{amountPaise:distinct[0],type,direction}
}
const unknownPayee="Unknown recipient — review";
function safePayee(value){
 let p=clean(value).replace(/^(?:VPA|UPI ID|merchant(?: name)?|beneficiary(?: name)?|payee|recipient|sender|remitter)\s*[:=-]?\s*/i,"").replace(/^[ :;,.\-]+|[ :;,.\-]+$/g,"");
 // Avoid copying phone/account numbers, reference numbers, or support text into a merchant field.
 if(invalidPayee(p)||p.length>120||/^(?:your\s+)?(?:a\/c|account|card|credit card|bank account|HDFC Bank|the bank)\b/i.test(p))return "";
 p=p.replace(/\b\d{7,}\b/g,"••••").replace(/\b(?:OTP|CVV|PIN)\b.*$/i,"").trim();return invalidPayee(p)?"":p;
}
function payeeFrom(t,type){
 // Match explicit recipient fields first, then a recipient within the transaction details.
 // A generic "to" or "at" outside a transaction is never a merchant.
 const outbound=type!=="Income"&&type!=="Refund";
 // HDFC incoming alert: separate Sender: NAME (VPA: masked-handle) field.
 if(!outbound){
  const sender=t.match(/\b(?:sender|remitter)(?:\s+name)?\s*[:=-]\s*(.{2,120}?)(?=\s*\(\s*VPA\s*:|\s+[a-z]\.\s*(?:UPI|transaction|reference|date)|\s+(?:UPI\s+reference|transaction\s+reference|reference\s+no|need\s+help)|$)/i);
  if(sender){const name=safePayee(sender[1]);if(name)return name}
 }

 // HDFC UPI: "towards VPA <masked-handle> (MERCHANT NAME) on DD-MM-YY".
 // The parenthesized descriptor, not the masked UPI handle or alert footer, is the payee.
 if(outbound||type==="Income"||type==="Refund"){
  const hdfc=t.match(outbound?/\b(?:towards|to)\s+(?:the\s+)?VPA\s*[:=-]?\s*([^\s(]+)(?:\s*\(([^)\r\n]{2,120})\))?/i:/\b(?:from|by)\s+(?:the\s+)?VPA\s*[:=-]?\s*([^\s(]+)(?:\s*\(([^)\r\n]{2,120})\))?/i);
  if(hdfc){const name=safePayee(hdfc[2]);if(name)return name;const handle=safePayee(hdfc[1]);if(handle)return handle}
 }

 const stop="(?=\\s+(?:on\\s+\\d|at\\s+\\d{1,2}:|ref(?:erence)?\\b|UPI\\s+(?:ref(?:erence)?|transaction|id|txn)|UTR\\b|txn\\b|transaction\\s+id|avl\\b|available\\b|balance\\b|via\\s+UPI|if\\b|for any\\b|date\\s*:)|[;!]|$)";
 const patterns=outbound?[
  new RegExp("\\b(?:merchant(?:\\s+name)?|beneficiary(?:\\s+name)?|payee(?:\\s+name)?|recipient(?:\\s+name)?)\\s*[:=-]\\s*(.{2,120}?)"+stop,"i"),
  new RegExp("\\b(?:to\\s+(?:VPA\\s*[:=-]?\\s*)?|at\\s+)(.{2,120}?)"+stop,"gi"),
  /\b(?:VPA|UPI ID)\s*[:=-]\s*([\w.+-]+@[\w.-]+)/i
 ]:[
  new RegExp("\\b(?:remitter(?:\\s+name)?|sender(?:\\s+name)?|from)\\s*[:=-]?\\s+(.{2,120}?)"+stop,"gi")
 ];
 for(const re of patterns){
  for(const match of t.matchAll(new RegExp(re.source,re.flags.includes("g")?re.flags:re.flags+"g"))){
   const found=safePayee(match[1]);if(found)return found;
  }
 }
 // HDFC sometimes puts a UPI handle directly in the transaction details.
 const vpa=outbound?t.match(/\b(?:to\s+)?(?:VPA|UPI ID)\s*[:=-]?\s*([\w.+-]+@[\w.-]+)/i):null;
 return safePayee(vpa?.[1])||unknownPayee;
}
function maskAccount(t,bank){const last=t.match(/(?:ending(?:\s+in)?|end[ing]*\s*with|(?:a\/c|account|card)\s*[xX*•]{2,})\s*(\d{4})\b/i)?.[1];return bank+(last?" ••••"+last:"")}
export function parseBankAlert(m,account=""){
 const subject=header(m,"Subject"),from=header(m,"From");if(!m.id||/\b(?:OTP|one.?time password|verification code|statement|payment due|minimum amount due|promotion|offer|security alert)\b/i.test(subject))return null;
 const body=transactionText(textBody(m)),t=clean(subject+" "+body);if(!/\b(?:bank|card|UPI|a\/c|account)\b/i.test(t))return null;
 const a=parseAmountAndType(t);if(!a)return null;const bank=bankName(from,t),masked=maskAccount(t,bank),type=a.type;const method=/\bupi\b/i.test(t)?"UPI":/credit card/i.test(t)?"Credit card":/debit card/i.test(t)?"Debit card":"Bank";
 const payee=type==="Transfer"?"Credit card repayment — review":payeeFrom(body||t,type);const ref=t.match(/(?:UPI\s*(?:transaction\s*)?(?:reference|ref)\b(?:\s*(?:number|no\.?))?|UTR\b|transaction\s*id\b|reference\s*(?:number|no\.?))\s*[:#-]?\s*([A-Za-z0-9]{6,40})\b/i)?.[1]||"";
 return {id:"gmail-"+m.id,sourceId:m.id,date:dateFrom(m,body||t),payee,amountPaise:a.amountPaise,type,direction:a.direction,category:type==="Expense"||type==="Refund"?suggestCategory(payee):"Uncategorized",account:masked,method,note:"Confirm amount, date, recipient and direction against the alert.",reference:ref,source:"https://mail.google.com/mail/u/?authuser="+encodeURIComponent(account)+"#all/"+encodeURIComponent(m.id),evidence:"Gmail reviewed",archived:false,confidence:payee.startsWith("Unknown")?"Review":"Proposed"};
}
export const GMAIL_PAGE_SIZE=50;
const QUOTA_BUDGET=4200;
const QUOTA_WINDOW_MS=61000;
const limiters=new Map();
const abortError=()=>new DOMException("Scan cancelled","AbortError");
export function waitFor(ms,signal){return new Promise((resolve,reject)=>{if(signal?.aborted)return reject(abortError());const done=()=>{signal?.removeEventListener("abort",abort);resolve()};const timer=setTimeout(done,ms);const abort=()=>{clearTimeout(timer);reject(abortError())};signal?.addEventListener("abort",abort,{once:true})})}
// Google charges 60 units per full message, 5 for list, 1 for profile.
// Use a sliding local budget below the documented 6,000 units/min/user.
export function createQuotaLimiter({now=Date.now,wait=waitFor,budget=QUOTA_BUDGET,windowMs=QUOTA_WINDOW_MS}={}){
 let entries=[];
 return async function reserve(cost,signal,onWait=()=>{}){
 for(;;){if(signal?.aborted)throw abortError();const t=now();entries=entries.filter(e=>t-e.t<windowMs);const used=entries.reduce((n,e)=>n+e.cost,0);if(used+cost<=budget){entries.push({t,cost});return}const delay=Math.max(100,entries[0].t+windowMs-t+100);onWait("Pausing "+Math.ceil(delay/1000)+"s to stay within the Gmail quota…");await wait(delay,signal)}
 };
}
function retryAfterMs(res,now){let val;try{val=res.headers?.get("Retry-After")}catch{}if(!val)return 0;const n=Number(val);return Number.isFinite(n)?Math.max(0,n*1000):Math.max(0,Date.parse(val)-now())||0}
export function gmailErrorInfo(status,payload){const e=payload?.error||{};const reasons=[...(e.errors||[]).map(x=>x.reason),...(e.details||[]).map(x=>x.reason)].filter(Boolean);const joined=reasons.join(" ");const detail=(e.details||[]).find(x=>x.metadata?.window_start_time);const message=String(e.message||"Gmail request failed").slice(0,300);return {status,reasons,message,rate:status===429||status===403&&/rate.?limit.?exceeded/i.test(joined),daily:/daily.?limit/i.test(joined),windowStart:Number(detail?.metadata?.window_start_time)||0}}
export async function readExpenseEmails(token,onProgress=()=>{},fetcher=fetch,options={}){
 const {pageToken="",expectedAccount="",knownSourceIds=[],repairSourceIds=null,creditsOnly=false,signal,onWait=()=>{},now=Date.now,wait=waitFor,useLimiter=true}=options;
 let reserve=async()=>{};
 async function get(path,params={},cost=1){
 const u=new URL(API+path);for(const [k,v]of Object.entries(params))if(v)u.searchParams.set(k,v);
 for(let attempt=0;;attempt++){
 if(signal?.aborted)throw abortError();await reserve(cost,signal,onWait);const res=await fetcher(u.toString(),{headers:{Authorization:"Bearer "+token},cache:"no-store",credentials:"omit",signal});
 if(res.ok)return res.json();
 let payload=null;try{payload=await res.json()}catch{}const error=gmailErrorInfo(res.status,payload);const reason=error.reasons[0]||"unknown";
 if(res.status===401)throw Object.assign(Error("Gmail authorization expired. Connect again."),{reason,status:401});
 if(error.rate&&!error.daily&&attempt<2){
 const windowDelay=error.windowStart?Math.max(0,error.windowStart*1000+61000-now()):0;
 const backoff=error.windowStart?Math.max(1000*2**attempt,windowDelay):Math.max(65000,1000*2**attempt);
 const delay=Math.max(retryAfterMs(res,now),backoff)+Math.round(Math.random()*500);
 onWait("Google rate limit reached. Retrying safely in "+Math.ceil(delay/1000)+"s…");await wait(delay,signal);continue
 }
 const prefix=error.rate?"Gmail quota reached":res.status===403?"Gmail denied this request":"Gmail HTTP "+res.status;
 throw Object.assign(Error(prefix+" ("+reason+"): "+error.message),{reason,status:res.status,quota:error.rate||error.daily})
 }
 }
 const profile=await get("/profile");
 if(expectedAccount&&expectedAccount!==profile.emailAddress)throw Error("The mailbox changed. Start a new refresh rather than using an older-page cursor.");
 if(useLimiter){const key=profile.emailAddress||"current-mailbox";if(!limiters.has(key))limiters.set(key,createQuotaLimiter());reserve=limiters.get(key)}
 const page=Array.isArray(repairSourceIds)?{messages:repairSourceIds.slice(0,GMAIL_PAGE_SIZE).map(id=>({id}))}:await get("/messages",{q:creditsOnly?CREDIT_QUERY:Q,maxResults:GMAIL_PAGE_SIZE,pageToken},5);
 const ids=[...new Set((page.messages||[]).map(x=>x.id))].slice(0,GMAIL_PAGE_SIZE),known=new Set(knownSourceIds);const pending=ids.filter(id=>!known.has(id));
 let results=[],readIds=[],failures=0,unmatched=0,done=0,issue="";
 for(let i=0;i<pending.length;i+=4){
 if(signal?.aborted)throw abortError();
 const batch=await Promise.allSettled(pending.slice(i,i+4).map(id=>get("/messages/"+encodeURIComponent(id),{format:"full"},60)));
 for(const [j,r] of batch.entries()){
 if(r.status==="fulfilled"){readIds.push(pending[i+j]);const candidate=parseBankAlert(r.value,profile.emailAddress);if(candidate&&(!creditsOnly||directionOf(candidate)==="Credit"))results.push(candidate);else unmatched++;done++}
 else{if(signal?.aborted)throw abortError();if(r.reason?.status===401)throw r.reason;if(r.reason?.quota||r.reason?.status===403){issue=r.reason.message}else failures++}
 }
 onProgress(done+failures,pending.length);
 if(issue)break;
 }
 return {scanned:done,readIds,listed:ids.length,alreadyKnown:ids.length-pending.length,account:profile.emailAddress,candidates:results,nextPageToken:issue?"":(page.nextPageToken||""),retryPage:!!issue,retryPageToken:pageToken,issue,failures,unmatched}
}
export function duplicateStatus(c,rows){if(rows.some(r=>r.id===c.id||c.sourceId&&r.sourceId===c.sourceId))return"Exact message already imported";if(c.reference&&rows.some(r=>r.reference===c.reference&&r.account===c.account&&r.type===c.type))return"Same reference/account";if(rows.some(r=>r.date===c.date&&r.amountPaise===c.amountPaise&&r.type===c.type&&r.payee.toLowerCase()===c.payee.toLowerCase()))return"Similar date, amount and recipient";return""}
export function mergeReviewed(rows,candidates){const result=rows.slice();let added=0,skipped=0;for(const raw of candidates){const c=normalizeTxn(raw);if(result.some(r=>r.id===c.id||c.sourceId&&r.sourceId===c.sourceId)){skipped++;continue}result.push(c);added++}return{rows:result,added,skipped}}


export function setReviewSelection(items,selected){return items.map(r=>({...r,selected}))}


// Re-read only source-linked uncategorized or visibly broken Gmail records. Never
// replace the whole ledger or change its amount, date, type, reference or notes.
export function needsRepair(row){
 return !!row?.sourceId&&row.evidence==="Gmail reviewed"&&!row.archived&&(invalidPayee(row.payee)||((row.type==="Expense"||row.type==="Refund")&&row.category==="Uncategorized"));
}
export function recommendedCategory(payee,rows=[]){
 const key=clean(payee).toLowerCase();if(invalidPayee(payee))return "Uncategorized";
 const known=new Set(rows.filter(r=>!r.archived&&clean(r.payee).toLowerCase()===key&&r.category!=="Uncategorized").map(r=>r.category));
 return known.size===1?[...known][0]:suggestCategory(payee);
}
export function repairProposal(candidate,old,rows=[]){
 if(!needsRepair(old)||candidate.sourceId!==old.sourceId)return null;
 const payee=invalidPayee(old.payee)?candidate.payee:old.payee;
 const category=old.category==="Uncategorized"?recommendedCategory(payee,rows):old.category;
 const changed=payee!==old.payee||category!==old.category;
 return {...old,payee,category,repair:true,originalPayee:old.payee,originalCategory:old.category,originalAmount:old.amountPaise,mismatch:candidate.amountPaise!==old.amountPaise||candidate.type!==old.type,selected:false,confidence:changed&&!invalidPayee(payee)?"Suggested correction":"Manual review needed",amountInput:(old.amountPaise/100).toFixed(2)};
}
export function mergeRepairs(rows,candidates){
 const result=rows.slice();let updated=0,skipped=0;const updatedIds=[],skippedIds=[];
 for(const p of candidates){
  const i=result.findIndex(r=>r.id===p.id&&r.sourceId===p.sourceId);
  const old=result[i];
  if(!old||old.payee!==p.originalPayee||old.category!==p.originalCategory||old.amountPaise!==p.originalAmount||invalidPayee(p.payee)||!p.payee.trim()){skipped++;skippedIds.push(p.id);continue}
  if(old.payee===p.payee&&old.category===p.category){skipped++;skippedIds.push(p.id);continue}
  result[i]=normalizeTxn({...old,payee:p.payee,category:p.category});updated++;updatedIds.push(p.id);
 }
 return {rows:result,updated,skipped,updatedIds,skippedIds};
}
