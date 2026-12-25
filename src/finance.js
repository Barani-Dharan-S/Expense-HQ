export const KEY="expense-hq.v1";
export const TYPES=["Expense","Refund","Income","Transfer"];
export const DIRECTIONS=["Debit","Credit","Unknown"];
export function directionOf(row){return row.type==="Expense"?"Debit":row.type==="Income"||row.type==="Refund"?"Credit":DIRECTIONS.includes(row.direction)?row.direction:"Unknown"}
export const CATEGORIES=["Food & Dining","Groceries","Transport","Shopping","Bills & Utilities","Rent & Home","Entertainment","Health","Travel","Education","Fitness","People & Gifts","Other","Uncategorized"];
const clean=(v,n=4000)=>String(v??"").trim().slice(0,n);
export function today(){return new Date().toLocaleDateString("sv-SE",{timeZone:"Asia/Kolkata"})}
export function shiftDate(d,days){const t=new Date(d+"T12:00:00Z");t.setUTCDate(t.getUTCDate()+days);return t.toISOString().slice(0,10)}
export function periodRange(period,anchor=today()){const d=new Date(anchor+"T12:00:00Z"),day=(d.getUTCDay()+6)%7;const monday=shiftDate(anchor,-day);switch(period){case"lastWeek":return{start:shiftDate(monday,-7),end:shiftDate(monday,-1)};case"week":return{start:monday,end:shiftDate(monday,6)};case"month":return{start:anchor.slice(0,7)+"-01",end:new Date(Date.UTC(d.getUTCFullYear(),d.getUTCMonth()+1,0,12)).toISOString().slice(0,10)};case"lastMonth":{const m=new Date(Date.UTC(d.getUTCFullYear(),d.getUTCMonth(),0,12));return{start:m.toISOString().slice(0,7)+"-01",end:m.toISOString().slice(0,10)}}default:return{start:"",end:""}}}
export function dateLabel(d){if(!d)return"—";return new Date(d+"T12:00:00Z").toLocaleDateString("en-IN",{day:"numeric",month:"short",year:"numeric",timeZone:"Asia/Kolkata"})}
export const money=p=>new Intl.NumberFormat("en-IN",{style:"currency",currency:"INR",minimumFractionDigits:2,maximumFractionDigits:2}).format(p/100);
export function toPaise(value){const s=String(value??"").trim().replace(/,/g,"").replace(/^(?:₹|INR\s*|Rs\.?\s*)/i,"");if(!/^\d+(?:\.\d{1,2})?$/.test(s))return null;const [whole,part=""]=s.split(".");const p=Number(whole)*100+Number(part.padEnd(2,"0"));return Number.isSafeInteger(p)&&p>0?p:null}
export function suggestCategory(payee){
 const p=String(payee).toLowerCase().replace(/[_-]+/g," ");
 if(/blinkit|zepto|bigbasket|bbnow|instamart|dmart|d mart|grocery|grocer|supermarket|more retail|reliance fresh|vegetable|fruit shop|milk booth/.test(p))return"Groceries";
 if(/swiggy|zomato|restaurant|cafe|coffee|domino|pizza|burger|hotel food|canteen|bakery|biryani|briyani|dhaba|tiffin|mess\b|food court|eatery|tea stall|juice|ice cream|kfc|mcdonald|subway|chaat|sweets/.test(p))return"Food & Dining";
 if(/uber|ola\b|rapido|metro|fuel|petrol|hpcl|iocl|irctc|parking|nammametro|bmtc|fastag|toll plaza|auto rickshaw/.test(p))return"Transport";
 if(/amazon|flipkart|myntra|ajio|decathlon|meesho|reliance digital|croma|fashion|garments|stationery|clothing|shop/.test(p))return"Shopping";
 if(/electric|bescom|airtel|jio\b|broadband|water bill|recharge|vi recharge|gas bill|act fibernet|bsnl/.test(p))return"Bills & Utilities";
 if(/netflix|spotify|prime video|cinema|multiplex|theatre|theater|bookmyshow|pvr|inox|cinepolis/.test(p))return"Entertainment";
 if(/apollo|pharmacy|hospital|clinic|medical|medplus|diagnostic|doctor|dental/.test(p))return"Health";
 if(/flight|airline|makemytrip|booking\.com|goibibo|redbus|indigo|air india/.test(p))return"Travel";
 if(/udemy|coursera|course|college|tuition/.test(p))return"Education";
 if(/gym|fitness|badminton|run registration|cultfit|cult fit/.test(p))return"Fitness";
 // A person's name or opaque UPI ID does not tell us the spending purpose.
 return"Uncategorized"
}
export function safeSource(v){try{const u=new URL(v);return u.protocol==="https:"&&u.hostname==="mail.google.com"?u.href:""}catch{return""}}
const validDate=d=>/^\d{4}-\d{2}-\d{2}$/.test(d||"")&&!Number.isNaN(new Date(d+"T12:00:00Z").getTime());
export function normalizeTxn(t){if(!t||!clean(t.id,200)||!validDate(t.date)||!Number.isSafeInteger(t.amountPaise)||t.amountPaise<=0||!TYPES.includes(t.type)||!clean(t.payee,160))throw Error("Invalid transaction");return {id:clean(t.id,200),date:t.date,payee:clean(t.payee,160),amountPaise:t.amountPaise,type:t.type,direction:directionOf(t),category:CATEGORIES.includes(t.category)?t.category:"Uncategorized",account:clean(t.account,60),method:clean(t.method,60),note:clean(t.note),reference:clean(t.reference,80),source:safeSource(t.source),sourceId:clean(t.sourceId,150),evidence:clean(t.evidence,60)||"Manual",archived:t.archived===true}}
export function normalizeCategoryBudgets(raw){const out={};if(!raw||typeof raw!=="object")return out;for(const c of CATEGORIES){const p=raw[c];if(Number.isSafeInteger(p)&&p>0)out[c]=p}return out}
export function normalizeData(d){if(!d||!Array.isArray(d.rows)||d.rows.length>50000)throw Error("Invalid expense backup");const rows=d.rows.map(normalizeTxn);if(new Set(rows.map(x=>x.id)).size!==rows.length)throw Error("Duplicate transaction IDs");return{format:"expense-hq-v1",demo:d.demo===true,rows,lastSync:clean(d.lastSync,80),budgetPaise:Number.isSafeInteger(d.budgetPaise)&&d.budgetPaise>=0?d.budgetPaise:0,categoryBudgets:normalizeCategoryBudgets(d.categoryBudgets)}}
export function filterRows(rows,{start="",end="",category="",type="",direction="",query="",archived=false}={}){const q=query.toLowerCase().trim();return rows.filter(r=>r.archived===archived&&(!start||r.date>=start)&&(!end||r.date<=end)&&(!category||r.category===category)&&(!type||r.type===type)&&(!direction||directionOf(r)===direction)&&(!q||[r.payee,r.category,r.account,r.method,r.note].some(x=>String(x||"").toLowerCase().includes(q)))).sort((a,b)=>b.date.localeCompare(a.date)||b.id.localeCompare(a.id))}
export function stats(rows){const out={gross:0,refunds:0,income:0,transfers:0,count:0};for(const r of rows){if(r.archived)continue;if(r.type==="Expense"){out.gross+=r.amountPaise;out.count++}else if(r.type==="Refund")out.refunds+=r.amountPaise;else if(r.type==="Income")out.income+=r.amountPaise;else if(r.type==="Transfer")out.transfers+=r.amountPaise}return {...out,net:out.gross-out.refunds}}
export function reconciliation(rows,{includeArchived=false}={}){
 const out={expenseDebits:0,transferDebits:0,incomeCredits:0,refundCredits:0,transferCredits:0,unknownTransfers:0,debitCount:0,creditCount:0,unknownCount:0};
 for(const r of rows){
  if(r.archived&&!includeArchived)continue;
  if(r.type==="Expense"){out.expenseDebits+=r.amountPaise;out.debitCount++}
  else if(r.type==="Income"){out.incomeCredits+=r.amountPaise;out.creditCount++}
  else if(r.type==="Refund"){out.refundCredits+=r.amountPaise;out.creditCount++}
  else if(r.type==="Transfer"){
   const d=directionOf(r);
   if(d==="Debit"){out.transferDebits+=r.amountPaise;out.debitCount++}
   else if(d==="Credit"){out.transferCredits+=r.amountPaise;out.creditCount++}
   else{out.unknownTransfers+=r.amountPaise;out.unknownCount++}
  }
 }
 const debits=out.expenseDebits+out.transferDebits,credits=out.incomeCredits+out.refundCredits+out.transferCredits;
 return {...out,debits,credits,netMovement:credits-debits,netSpend:out.expenseDebits-out.refundCredits,netAfterCredits:out.incomeCredits+out.refundCredits-out.expenseDebits};
}
export function groups(rows,key){const map=new Map();for(const r of rows){if(r.type!=="Expense"||r.archived)continue;const k=String(r[key]||"Uncategorized").trim()||"Uncategorized";const norm=key==="payee"?k.toLowerCase():k;const existing=map.get(norm)||{name:k,total:0,count:0};existing.total+=r.amountPaise;existing.count++;map.set(norm,existing)}return[...map.values()].sort((a,b)=>b.total-a.total)}
export function trend(rows,start,end){const map=new Map();for(const r of rows){if(r.type==="Expense"&&!r.archived)map.set(r.date,(map.get(r.date)||0)+r.amountPaise)}if(!start||!end||start>end)return [...map].sort(([a],[b])=>a.localeCompare(b)).map(([date,total])=>({date,total}));const list=[];for(let date=start;date<=end&&list.length<366;date=shiftDate(date,1))list.push({date,total:map.get(date)||0});return list}
export function csv(rows){const fields=["date","payee","amount_inr","type","direction","category","account","method","note","reference","source"];const safe=v=>{let s=String(v??"");if(/^[=+@-]/.test(s))s="'"+s;return '"'+s.replaceAll('"','""')+'"'};return "\ufeff"+[fields.join(","),...rows.map(r=>fields.map(f=>safe(f==="amount_inr"?(r.amountPaise/100).toFixed(2):r[f])).join(","))].join("\r\n")}
export function parseCSV(input){const out=[];let row=[],cell="",quoted=false;for(let i=0;i<input.length;i++){const c=input[i];if(quoted){if(c==='"'&&input[i+1]==='"'){cell+='"';i++}else if(c==='"')quoted=false;else cell+=c}else if(c==='"')quoted=true;else if(c===','){row.push(cell);cell=""}else if(c==='\n'){row.push(cell.replace(/\r$/,""));out.push(row);row=[];cell=""}else cell+=c}if(cell||row.length){row.push(cell.replace(/\r$/,""));out.push(row)}if(quoted)throw Error("Unclosed CSV quote");const headers=out.shift()?.map(x=>x.trim().toLowerCase().replace(/^\ufeff/,""))||[];for(const f of ["date","payee","amount_inr","type","category"])if(!headers.includes(f))throw Error("CSV needs column: "+f);return out.filter(r=>r.some(Boolean)).map((r,i)=>{const o=Object.fromEntries(headers.map((h,j)=>[h,r[j]||""]));const amountPaise=toPaise(o.amount_inr);if(!amountPaise)throw Error("Invalid positive amount at row "+(i+2));return normalizeTxn({...o,amountPaise,id:"csv-"+(globalThis.crypto?.randomUUID?.()||Date.now()+"-"+i),evidence:"CSV"})})}
export function download(name,type,body){const a=document.createElement("a"),url=URL.createObjectURL(new Blob([body],{type}));a.href=url;a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(url),500)}


export function categoryBudgetReport(rows,budgets,anchor=today()){const month=periodRange("month",anchor);const totals=new Map(groups(filterRows(rows,month),"category").map(r=>[r.name,r.total]));const limits=normalizeCategoryBudgets(budgets);return CATEGORIES.map(category=>{const limit=limits[category]||0,spent=totals.get(category)||0,remaining=limit-spent,percent=limit?spent/limit*100:null;const status=!limit?"No limit":spent>limit?"Over budget":spent===limit?"At limit":percent>=80?"Near limit":"On track";return{category,limit,spent,remaining,percent,status}})}
