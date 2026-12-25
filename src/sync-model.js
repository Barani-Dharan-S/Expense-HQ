// A small versioned snapshot protocol. Firestore Security Rules enforce ownership.
export const LIMIT_BYTES = 850_000;
export function serialize(data) {
 const payload=JSON.stringify(data);
 if(new TextEncoder().encode(payload).length>LIMIT_BYTES) throw new Error("Cloud snapshot exceeds 850 KB. Download a backup; your browser copy is unchanged.");
 return payload;
}
export function parseConfig(input){
 const c=typeof input==="string"?JSON.parse(input):input;
 if(!c||typeof c!=="object"||Array.isArray(c)) throw Error("Paste the Firebase web app configuration as JSON.");
 const keys=["apiKey","authDomain","projectId","appId"];
 const result={};
 for(const k of keys){if(typeof c[k]!=="string"||!c[k].trim())throw Error("Firebase config needs "+k);result[k]=c[k].trim()}
 if(!/^[a-z0-9-]+$/.test(result.projectId)||result.authDomain!==result.projectId+".firebaseapp.com")throw Error("Invalid Firebase project or domain.");
 return result;
}
export function decodeRemote(snapshot,parse){
 if(!snapshot.exists())return null;
 const r=snapshot.data();
 if(!Number.isSafeInteger(r.revision)||r.revision<1||typeof r.payload!=="string")throw Error("Invalid cloud snapshot. Keep your local backup.");
 const data=parse(JSON.parse(r.payload));
 if(data.demo)throw Error("Cloud snapshot unexpectedly contains demo data.");
 return {revision:r.revision,payload:serialize(data)};
}
export function sameRemote(a,b){return a===null&&b===null||!!a&&!!b&&a.revision===b.revision&&a.payload===b.payload}
export function decideRemote({local,localDemo,known,remote,marker}) {
 // known undefined: first server snapshot in this session. null: known empty.
 if(known!==undefined&&sameRemote(known,remote))return "stay";
 if(remote===null){
   if(known||marker?.revision>0)return "conflict"; // never recreate a removed remote document silently
   return "stay";
 }
 if(local===remote.payload)return "stay";
 const previous=known===undefined?marker:known;
 if(localDemo||previous?.payload===local)return "adopt";
 if(known===undefined&&sameRemote(marker,remote))return "stay"; // unsaved work on this device
 return "conflict";
}
export function assertRevision(actual,expected) {
 if((actual?.revision||0)!==(expected?.revision||0)||(actual&&expected&&actual.payload!==expected.payload)){
  const e=Error("Another device updated the dashboard. Review both versions.");e.code="revision-conflict";throw e;
 }
}
