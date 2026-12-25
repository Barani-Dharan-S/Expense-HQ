import test from "node:test";import assert from "node:assert/strict";
import {toPaise,periodRange,normalizeData,stats,groups,filterRows,parseCSV,csv,trend} from "../src/finance.js";
import {parseBankAlert,duplicateStatus,mergeReviewed,readExpenseEmails} from "../src/gmail.js";
import {DEMO} from "../src/demo.js";
const m=(id,subject,body,from="HDFC Bank <alerts@example.com>")=>({id,internalDate:String(Date.UTC(2026,11,24,10)),payload:{headers:[{name:"Subject",value:subject},{name:"From",value:from}],mimeType:"text/plain",body:{data:Buffer.from(body).toString("base64url")}}});
test("money integers, rejects malformed decimal values",()=>{assert.equal(toPaise("₹1,000.05"),100005);assert.equal(toPaise("0.25"),25);assert.equal(toPaise("12.345"),null);assert.equal(toPaise("0"),null)});
test("Monday–Sunday and month custom dates",()=>{assert.deepEqual(periodRange("week","2026-12-24"),{start:"2026-12-21",end:"2026-12-27"});assert.deepEqual(periodRange("lastMonth","2026-12-24"),{start:"2026-11-01",end:"2026-11-30"})});
test("totals exclude transfers and income; refunds reduce net only",()=>{const rows=[{type:"Expense",amountPaise:10000,payee:"Test",category:"Food & Dining"},{type:"Refund",amountPaise:2000,payee:"Test"},{type:"Income",amountPaise:50000},{type:"Transfer",amountPaise:3000}];assert.deepEqual(stats(rows),{gross:10000,refunds:2000,income:50000,transfers:3000,count:1,net:8000});assert.equal(groups(rows,"payee")[0].total,10000)});
test("demo data normalizes and weekly trend includes seven days",()=>{assert.equal(normalizeData(DEMO).rows.length,16);assert.equal(trend([],"2026-12-21","2026-12-27").length,7);assert.equal(filterRows(DEMO.rows,{query:"swiggy"}).length,2)});
test("CSV template import and formula safety",()=>{const r=parseCSV('date,payee,amount_inr,type,category\n2026-12-24,"Cafe, Test",125.50,Expense,Food & Dining');assert.equal(r[0].amountPaise,12550);assert.equal(r[0].payee,"Cafe, Test");r[0].payee="=1+1";assert.ok(csv(r).includes("'=1+1"));assert.throws(()=>parseCSV("date,amount\n2026-12-24,100"))});
test("card charge not available credit limit",()=>{const c=parseBankAlert(m("a","Credit Card transaction alert","INR 499.00 spent on HDFC Bank Credit Card ending 1234 at ZOMATO on 24-Dec-2026. Available limit INR 20000.00."));assert.equal(c.amountPaise,49900);assert.equal(c.type,"Expense");assert.equal(c.category,"Food & Dining");assert.equal(c.account,"HDFC Bank ••••1234");assert.equal(c.date,"2026-12-24")});
test("UPI debit category and recipient",()=>{const c=parseBankAlert(m("b","UPI transaction alert","Rs. 250.00 debited from HDFC Bank A/c XX1234 to SWIGGY on 24/12/2026. UPI Ref No: 123456789012."));assert.equal(c.amountPaise,25000);assert.equal(c.type,"Expense");assert.equal(c.payee,"SWIGGY");assert.equal(c.category,"Food & Dining")});
test("refund and repayment distinguished from expense",()=>{const refund=parseBankAlert(m("c","UPI refund alert","INR 200 credited to your HDFC Bank account from AMAZON on 24-Dec-2026 as refund."));assert.equal(refund.type,"Refund");const bill=parseBankAlert(m("d","Credit card payment received","Payment received on HDFC Bank Credit Card. INR 4000 credited to your card on 24-Dec-2026."));assert.equal(bill.type,"Transfer")});
test("ignore OTP, statement and ambiguous multiple amounts",()=>{assert.equal(parseBankAlert(m("x","OTP for transaction","Use this OTP for INR 1000 spent on card")),null);assert.equal(parseBankAlert(m("y","Card statement","Total due INR 1200")),null);assert.equal(parseBankAlert(m("z","Transaction alert","INR 100 debited from bank account and INR 200 credited")),null)});
test("reviewed Gmail entries dedupe exact IDs",()=>{const c=parseBankAlert(m("a","Transaction alert","INR 100 debited from HDFC Bank account to SWIGGY on 24-Dec-2026."));const first=mergeReviewed([], [c]);assert.equal(first.added,1);assert.equal(duplicateStatus(c,first.rows),"Exact message already imported");assert.equal(mergeReviewed(first.rows,[c]).skipped,1)});
test("mocked Gmail profile/list/detail fetch",async()=>{const fake=async(u,opts)=>{assert.equal(opts.headers.Authorization,"Bearer test");const path=new URL(u).pathname;return {ok:true,status:200,json:async()=>path.endsWith("/profile")?{emailAddress:"demo@example.com"}:path.endsWith("/messages")?{messages:[{id:"a"}]}:m("a","Transaction alert","INR 100 debited from HDFC Bank account to SWIGGY on 24-Dec-2026.")}};const r=await readExpenseEmails("test",()=>{},fake);assert.equal(r.scanned,1);assert.equal(r.candidates.length,1)});


import {categoryBudgetReport,normalizeCategoryBudgets} from '../src/finance.js';
test('category budgets are current-month gross only and flag over limits',()=>{const rows=[{date:'2026-12-01',category:'Food & Dining',type:'Expense',amountPaise:80000,id:'1'},{date:'2026-12-20',category:'Food & Dining',type:'Refund',amountPaise:5000,id:'2'},{date:'2026-11-30',category:'Food & Dining',type:'Expense',amountPaise:10000,id:'3'},{date:'2026-12-20',category:'Groceries',type:'Expense',amountPaise:60000,id:'4'},{date:'2026-12-20',category:'Groceries',type:'Transfer',amountPaise:70000,id:'5'}];rows.forEach(x=>{x.archived=false});const result=categoryBudgetReport(rows,{'Food & Dining':75000,Groceries:75000},'2026-12-24');const food=result.find(x=>x.category==='Food & Dining'),grocery=result.find(x=>x.category==='Groceries');assert.equal(food.spent,80000);assert.equal(food.remaining,-5000);assert.equal(food.status,'Over budget');assert.equal(grocery.percent,80);assert.equal(grocery.status,'Near limit')});
test('old backup remains compatible and invalid caps are ignored',()=>{assert.deepEqual(normalizeData(DEMO).categoryBudgets,{});assert.deepEqual(normalizeCategoryBudgets({'Shopping':100000,'Food & Dining':0,'Rent & Home':-1,'Nonexistent':20000}),{Shopping:100000});assert.equal(normalizeData({...DEMO,categoryBudgets:{Shopping:100000}}).categoryBudgets.Shopping,100000)});

import {createQuotaLimiter,gmailErrorInfo,GMAIL_PAGE_SIZE} from '../src/gmail.js';
test('quota classification distinguishes rate limits from permission and daily limits',()=>{const rate=gmailErrorInfo(403,{error:{errors:[{reason:'rateLimitExceeded'}],details:[{reason:'RATE_LIMIT_EXCEEDED',metadata:{window_start_time:'123'}}],message:'Quota exceeded'}});assert.equal(rate.rate,true);assert.equal(rate.windowStart,123);assert.equal(gmailErrorInfo(403,{error:{errors:[{reason:'insufficientPermissions'}]}}).rate,false);assert.equal(gmailErrorInfo(403,{error:{errors:[{reason:'dailyLimitExceeded'}]}}).daily,true)});
test('rolling limiter pauses before exceeding 4,200 units',async()=>{let time=0;const delays=[];const reserve=createQuotaLimiter({now:()=>time,wait:async ms=>{delays.push(ms);time+=ms}});for(let i=0;i<70;i++)await reserve(60);assert.equal(delays.length,0);await reserve(60);assert.ok(delays[0]>=61000);assert.equal(delays.length,1)});
test('50-message page, skip known IDs and return next cursor',async()=>{const details=[];const fake=async(url)=>{const u=new URL(url);if(u.pathname.endsWith('/profile'))return{ok:true,json:async()=>({emailAddress:'test@example.com'})};if(u.pathname.endsWith('/messages')){assert.equal(u.searchParams.get('maxResults'),String(GMAIL_PAGE_SIZE));assert.equal(u.searchParams.get('pageToken'),'older');return{ok:true,json:async()=>({messages:[{id:'existing'},{id:'next'}],nextPageToken:'following'})}}details.push(u.pathname);return{ok:true,json:async()=>m('next','Transaction alert','INR 100 debited from HDFC Bank account to SWIGGY on 24-Dec-2026.')}};const r=await readExpenseEmails('mock',()=>{},fake,{pageToken:'older',knownSourceIds:['existing'],expectedAccount:'test@example.com',useLimiter:false});assert.equal(r.alreadyKnown,1);assert.equal(r.scanned,1);assert.equal(r.nextPageToken,'following');assert.equal(details.length,1)});
test('rateLimitExceeded retries once after minute delay and continues',async()=>{let calls=0;const delays=[];const fake=async(url)=>{const path=new URL(url).pathname;if(path.endsWith('/profile'))return{ok:true,status:200,json:async()=>({emailAddress:'test@example.com'})};if(path.endsWith('/messages')){calls++;if(calls===1)return{ok:false,status:403,json:async()=>({error:{message:'Quota exceeded',errors:[{reason:'rateLimitExceeded'}]}})};return{ok:true,json:async()=>({messages:[{id:'x'}]})}}return{ok:true,json:async()=>m('x','Transaction alert','INR 100 debited from HDFC Bank account to SWIGGY on 24-Dec-2026.')}};const r=await readExpenseEmails('mock',()=>{},fake,{useLimiter:false,wait:async ms=>{delays.push(ms)}});assert.equal(calls,2);assert.ok(delays[0]>=65000);assert.equal(r.candidates.length,1)});
test('ordinary permission denial is surfaced without quota retry',async()=>{let count=0;const fake=async()=>{count++;return{ok:false,status:403,json:async()=>({error:{message:'Insufficient permissions',errors:[{reason:'insufficientPermissions'}]}})}};await assert.rejects(()=>readExpenseEmails('mock',()=>{},fake,{useLimiter:false,wait:async()=>{throw Error('Should not retry')}}),/insufficientPermissions/);assert.equal(count,1)});

import {setReviewSelection} from "../src/gmail.js";
test("select all and deselect all preserve candidate fields and duplicate warnings",()=>{
 const items=[{id:"1",selected:true,payee:"Cafe",amountInput:"100",duplicate:""},{id:"2",selected:false,payee:"Shop",amountInput:"200",duplicate:"Same reference/account"}];
 const selected=setReviewSelection(items,true);
 assert.equal(selected.filter(x=>x.selected).length,2);
 assert.equal(selected[1].duplicate,"Same reference/account");
 assert.equal(selected[1].amountInput,"200");
 assert.equal(items[1].selected,false);
 assert.equal(setReviewSelection(selected,false).filter(x=>x.selected).length,0);
 assert.deepEqual(setReviewSelection([],true),[]);
});

import {needsRepair,repairProposal,mergeRepairs,recommendedCategory,invalidPayee} from "../src/gmail.js";
test("HDFC towards VPA parenthesized name wins over customer service footer",()=>{
 const body="Dear Customer,\n\nGreetings from HDFC Bank!\n\nRs.420.00 is debited from your account ending 0000 towards VPA *1234@pty (EXAMPLE MULTIPLEX) on 24-12-26.\n\nUPI transaction reference no.: 123456789012.\n\nIf you did not authorize this transaction, please report it immediately at:\na. When in India (Toll free): 1800 000 0000\nb. When abroad: 0000000000\nc. Or SMS 'BLOCK UPI' to 0000000000.\nWe're here to support you in every step of the way.";
 const c=parseBankAlert(m("hdfc-format","UPI transaction alert",body));
 assert.equal(c.payee,"EXAMPLE MULTIPLEX");assert.equal(c.category,"Entertainment");assert.equal(c.amountPaise,42000);assert.equal(c.date,"2026-12-24");assert.equal(c.reference,"123456789012");assert.equal(c.method,"UPI");assert.match(c.account,/0000$/);
});
test("HDFC VPA descriptor works with HTML formatting; unknown spending purpose stays uncategorized",()=>{
 const msg=m("html-format","UPI transaction alert","");
 msg.payload.mimeType="text/html";
 msg.payload.body.data=Buffer.from("<p>Dear Customer</p><p>Rs.15.00 is debited from your account ending 0000 towards VPA ***0000@bank (SAMPLE PERSON) on 24-12-26.</p><p>If you did not authorize this transaction, please report it immediately at:</p><p>When in India (Toll free): 1800 000 0000</p>").toString("base64url");
 const c=parseBankAlert(msg);assert.equal(c.payee,"SAMPLE PERSON");assert.equal(c.category,"Uncategorized");
});
test("footer without an identified recipient never becomes the payee",()=>{
 const c=parseBankAlert(m("footer","UPI transaction alert","Rs.25.00 is debited from your account ending 0000 on 24-12-26. If you did not authorize this transaction, please report it immediately at: a. When in India (Toll free): 1800 000 0000. Or SMS BLOCK UPI to 0000000000."));
 assert.equal(c.payee,"Unknown recipient — review");assert.equal(c.category,"Uncategorized");assert.equal(c.confidence,"Review");
 assert.equal(invalidPayee(": a. When in India (Toll free): 1800 000 0000"),true);
});
test("existing incorrect Gmail merchant repair updates exact record without duplicate or monetary changes",()=>{
 const c=parseBankAlert(m("r1","UPI transaction alert","Rs.25.00 is debited from your account ending 0000 towards VPA *0000@bank (EXAMPLE MULTIPLEX) on 24-12-26."));
 const old={...normalizeData({rows:[c]}).rows[0],payee:": a. When in India (Toll free)",category:"Uncategorized",amountPaise:999,date:"2026-12-23",note:"My edited note",reference:"preserved",archived:false};
 assert.equal(needsRepair(old),true);const proposed=repairProposal(c,old,[old]);assert.equal(proposed.payee,"EXAMPLE MULTIPLEX");assert.equal(proposed.category,"Entertainment");assert.equal(proposed.mismatch,true);assert.equal(proposed.selected,false);
 const out=mergeRepairs([old],[proposed]);assert.equal(out.updated,1);assert.equal(out.rows.length,1);assert.equal(out.rows[0].id,old.id);assert.equal(out.rows[0].sourceId,old.sourceId);assert.equal(out.rows[0].amountPaise,999);assert.equal(out.rows[0].date,"2026-12-23");assert.equal(out.rows[0].note,"My edited note");assert.equal(out.rows[0].reference,"preserved");assert.equal(mergeRepairs(out.rows,[proposed]).updated,0);
});
test("preserve manually classified name and category, learn only a consistent previous category",()=>{
 const c=parseBankAlert(m("r2","UPI transaction alert","Rs.25.00 is debited from your account ending 0000 towards VPA *0000@bank (SAMPLE STORE) on 24-12-26."));
 const old={...normalizeData({rows:[c]}).rows[0],payee:"My renamed store",category:"Shopping"};assert.equal(needsRepair(old),false);assert.equal(repairProposal(c,old,[old]),null);
 assert.equal(recommendedCategory("Sample Person",[{payee:"Sample Person",category:"People & Gifts",archived:false}]),"People & Gifts");
 assert.equal(recommendedCategory("Sample Person",[{payee:"Sample Person",category:"People & Gifts",archived:false},{payee:"Sample Person",category:"Food & Dining",archived:false}]),"Uncategorized");
});
test("repair re-reads source IDs directly without mailbox listing and rejects a different mailbox",async()=>{
 const urls=[];const fake=async url=>{const path=new URL(url).pathname;urls.push(path);if(path.endsWith("/profile"))return{ok:true,json:async()=>({emailAddress:"bank@example.com"})};return{ok:true,json:async()=>m("r1","UPI transaction alert","Rs.25.00 is debited from your account ending 0000 towards VPA *0000@bank (EXAMPLE MULTIPLEX) on 24-12-26.")}};
 const r=await readExpenseEmails("mock",()=>{},fake,{repairSourceIds:["r1"],expectedAccount:"bank@example.com",useLimiter:false});
 assert.equal(r.candidates[0].payee,"EXAMPLE MULTIPLEX");assert.equal(urls.length,2);assert.ok(urls[1].endsWith("/messages/r1"));assert.deepEqual(r.readIds,["r1"]);
 await assert.rejects(()=>readExpenseEmails("mock",()=>{},fake,{repairSourceIds:["r1"],expectedAccount:"wrong@example.com",useLimiter:false}),/mailbox changed/);
});

import {directionOf,reconciliation} from "../src/finance.js";
import {CREDIT_QUERY} from "../src/gmail.js";
test("HDFC separate-date and sender credit email parses successfully credited amount and actual date",()=>{
 const c=parseBankAlert(m("credit-format","Credit alert","Dear Customer,\nGreetings from HDFC Bank!\nWe're writing to inform you that Rs.1000.00 has been successfully credited to your HDFC Bank account ending in 0000.\nTransaction Details:\na. Date: 23-11-26\nb. Sender: SAMPLE REMITTER (VPA: ************00-1@bank)\nc. UPI Reference No.: 123456789012\nNeed Help?\nIndia (Toll-Free): 1800 000 0000\nThank you for banking with HDFC Bank."));
 assert.ok(c);assert.equal(c.type,"Income");assert.equal(c.direction,"Credit");assert.equal(c.amountPaise,100000);assert.equal(c.date,"2026-11-23");assert.equal(c.payee,"SAMPLE REMITTER");assert.equal(c.reference,"123456789012");assert.match(c.account,/0000$/);assert.equal(c.method,"UPI");
});
test("credit query only returns genuinely parsed credits including refunds, not outgoing alerts",async()=>{
 const fake=async url=>{const u=new URL(url);if(u.pathname.endsWith("/profile"))return{ok:true,json:async()=>({emailAddress:"demo@example.com"})};if(u.pathname.endsWith("/messages")){
 assert.equal(u.searchParams.get("q"),CREDIT_QUERY);
 return{ok:true,json:async()=>({messages:[{id:"credit"},{id:"debit"},{id:"refund"}]})};}
 return{ok:true,json:async()=>u.pathname.endsWith("/credit")?m("credit","Credit alert","Rs.200.00 has been successfully credited to HDFC Bank account ending in 0000. Transaction Details: a. Date: 25-12-26 b. Sender: SAMPLE PERSON (VPA: masked@bank) c. UPI Reference No.: 123456789012"):u.pathname.endsWith("/refund")?m("refund","UPI refund alert","INR 50 credited to HDFC Bank account from EXAMPLE STORE on 24-Dec-2026 as refund."):m("debit","Transaction alert","Rs.100 debited from HDFC Bank account to EXAMPLE CAFE on 24-Dec-2026.")}};
 const r=await readExpenseEmails("mock",()=>{},fake,{creditsOnly:true,useLimiter:false});assert.deepEqual(r.candidates.map(x=>x.sourceId).sort(),["credit","refund"]);assert.equal(r.unmatched,1)
});
test("reconciliation distinguishes gross expense, refund, income, transfer directions and unknown old transfers",()=>{
 const rows=[{type:"Expense",amountPaise:100000},{type:"Refund",amountPaise:15000},{type:"Income",amountPaise:200000},{type:"Transfer",direction:"Debit",amountPaise:40000},{type:"Transfer",direction:"Credit",amountPaise:10000},{type:"Transfer",amountPaise:8000},{type:"Income",amountPaise:900000,archived:true}];
 const r=reconciliation(rows);assert.equal(r.expenseDebits,100000);assert.equal(r.debits,140000);assert.equal(r.credits,225000);assert.equal(r.netMovement,85000);assert.equal(r.netSpend,85000);assert.equal(r.netAfterCredits,115000);assert.equal(r.unknownTransfers,8000);assert.equal(r.creditCount,3);assert.equal(r.debitCount,2);assert.equal(r.unknownCount,1);
 assert.equal(stats(rows).gross,r.expenseDebits);assert.equal(stats(rows).net,r.netSpend);
 assert.equal(directionOf({type:"Expense",direction:"Credit"}),"Debit");assert.equal(directionOf({type:"Transfer"}),"Unknown");assert.equal(directionOf({type:"Refund"}),"Credit");
});
test("older backups infer expense/refund/credit directions without guessing transfers; CSV preserves explicit transfer direction",()=>{
 const old=normalizeData(DEMO);assert.equal(old.rows.find(r=>r.type==="Expense").direction,"Debit");assert.equal(old.rows.find(r=>r.type==="Income").direction,"Credit");
 const row={...old.rows.find(x=>x.type==="Transfer"),direction:undefined};
 assert.equal(normalizeData({rows:[row]}).rows[0].direction,"Unknown");
 const imported=parseCSV("date,payee,amount_inr,type,direction,category\n2026-12-24,Example repayment,10,Transfer,Credit,Uncategorized");
 assert.equal(imported[0].direction,"Credit");assert.ok(csv(imported).split('\n')[0].includes(',direction,'));assert.equal(filterRows(imported,{direction:"Credit"}).length,1);assert.equal(filterRows(imported,{direction:"Debit"}).length,0);
});
