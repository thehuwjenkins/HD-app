// Stock checks, shared by the server (every save is checked here) and the owner page.
// Job pipeline. Each stage decides whether the job holds stock (the `booking` the shortage checker uses).
export const STAGES=['enquiry','quote','booked','out','returned','invoiced'];
export const STAGE_LABELS={enquiry:'Enquiry',quote:'Quote sent',booked:'Booked',out:'Out on hire',returned:'Returned',invoiced:'Invoiced'};
export const STAGE_BOOKING={enquiry:'Draft',quote:'Draft',booked:'Reserved',out:'Reserved',returned:'Returned',invoiced:'Returned'};
// Jobs saved before the pipeline existed have only `booking`.
export function stageOf(job){return STAGES.includes(job?.stage)?job.stage:({Reserved:'booked',Returned:'returned'})[job?.booking]||'enquiry';}

// Legacy day-only jobs occupy the full return day. New jobs use local depot times.
export function bounds(job) {
  const stamp = (s, end) => {
    if (!/^\d{4}-\d\d-\d\d(?:T\d\d:\d\d)?$/.test(s)) return NaN;
    const t = Date.parse((s.length === 10 ? s + 'T00:00' : s) + ':00Z');
    if (!Number.isFinite(t) || new Date(t).toISOString().slice(0,s.length) !== s) return NaN;
    return t + (end && s.length === 10 ? 86400000 : 0);
  };
  return [stamp(job.start,false),stamp(job.end,true)];
}
// Accessories: other stock items that usually go out with an item (e.g. an IEC cable with a mixing desk).
// They are added to a job as their own priced lines (and can be removed), so stock is counted per job.
// allocated() = how many a full set of accessories for all units would need (used for information only).
export function allocated(inventory,name){
  let n=0;for(const i of inventory||[])for(const a of i.accessories||[])if(a.item===name)n+=(Number(a.qty)||0)*(Number(i.qty)||0);return n;
}
// Who an item is set aside with, e.g. [{main:'SQ5',qty:1}].
export function allocatedTo(inventory,name){
  const out=[];for(const i of inventory||[])for(const a of i.accessories||[])if(a.item===name)out.push({main:i.name,qty:(Number(a.qty)||0)*(Number(i.qty)||0)});return out;
}
// A package's pricing. Items marked free (e.g. the flight case two PS10s travel in) are included at no
// charge. A package can have its own hire price; otherwise it is the sum of its chargeable items. On a job
// each line still carries its own unit price (scaled so the lines add up to the package price), so section
// totals, quotes and invoices stay right. Each item keeps its own replacement value either way.
export function packagePricing(pkg,inventory=[]){
  const r2=n=>Math.round(n*100)/100;
  const lines=(pkg?.items||[]).map(k=>({qty:Number(k.qty)||0,free:!!k.free,item:inventory.find(i=>String(i.id)===String(k.id))})).filter(x=>x.item&&x.qty>0);
  const paid=lines.filter(x=>!x.free);
  const itemsPrice=r2(paid.reduce((s,x)=>s+x.qty*(Number(x.item.price)||0),0));
  const fixed=pkg?.price!==undefined&&pkg?.price!==null&&pkg?.price!==''&&Number.isFinite(Number(pkg.price));
  const price=fixed?r2(Number(pkg.price)):itemsPrice;
  for(const x of lines)x.unit=x.free?0:Number(x.item.price)||0;
  if(fixed&&paid.length){
    if(itemsPrice>0){const f=price/itemsPrice;for(const x of paid)x.unit=r2(x.unit*f);}
    else{for(const x of paid)x.unit=0;paid[0].unit=r2(price/paid[0].qty);}
    // Put any rounding pennies on one line (a single-unit line if there is one), so the lines add up exactly.
    const diff=r2(price-paid.reduce((s,x)=>s+x.qty*x.unit,0));
    if(diff){const one=paid.find(x=>x.qty===1)||paid[0];one.unit=Math.round((one.unit+diff/one.qty)*10000)/10000;}
  }
  const value=r2(lines.reduce((s,x)=>s+x.qty*(Number(x.item.value)||0),0));
  return {lines,itemsPrice,price,fixed,value,units:lines.reduce((s,x)=>s+x.qty,0)};
}
// Packages marked "keep this kit together" (e.g. a built PA rack): their contents are always set aside
// from hire stock, and the package itself can be on only one booked job at a time.
export function setAside(state,name){
  let n=0;
  for(const p of state.packages||[])if(p.keepTogether)for(const k of p.items||[]){const i=(state.inventory||[]).find(x=>String(x.id)===String(k.id));if(i&&i.name===name)n+=Number(k.qty)||0;}
  return n;
}
// ---------- Booking kit out and in ----------
// What gets picked for a job: every stock or hired-in item, not crew or services like delivery.
export function pickItems(job,inventory=[]){
  const inv=new Set(inventory.map(i=>i.name)),m=new Map();
  for(const k of job.kit||[]){
    if(k.category==='Labour / Crew')continue;
    if(!inv.has(k.item)&&['Transport','Install'].includes(k.category))continue;
    m.set(k.item,(m.get(k.item)||0)+(Number(k.qty)||0));
  }
  // Anything still out but no longer on the kit list stays listed until it's back.
  for(const [item,t] of Object.entries(movementTotals(job)))if(!m.has(item)&&t.out>t.in)m.set(item,0);
  return [...m].map(([item,need])=>({item,need}));
}
// Totals booked out and in, per item, from the job's movement log.
export function movementTotals(job){
  const t={};
  for(const mv of job.movements||[]){const x=t[mv.item]??={out:0,in:0};x[mv.dir]+=Number(mv.qty)||0;}
  return t;
}
// Kit physically out right now (booked out, not yet booked back in), across all jobs.
export function outNow(state,name){
  const jobs=[];let n=0;
  for(const j of state.jobs||[]){const q=outstandingQty(j,name);if(q){n+=q;jobs.push({title:j.title,id:j.id,qty:q});}}
  return {qty:n,jobs};
}
export function outstandingQty(job,item){const x=movementTotals(job)[item];return x?Math.max(0,x.out-x.in):0;}
// ---------- Warehouses and transfers ----------
// state.warehouses = [{id, name}], the first being the main one. An item's qty is everything owned; item.at says how
// many of those are kept at each other warehouse, {warehouseId: n}, and the rest are at the main one.
// A job goes out from one warehouse (job.warehouseId, or the main one). job.transfers brings stock to it from
// another: [{id, item, qty, from, status}]. A transfer holds that stock for the job from the moment it's requested
// until the job is back, when it counts at its own warehouse again.
export const TRANSFER_STATUSES=['Requested','In transit','Received'];
export const hasWarehouses=(state)=>(state.warehouses||[]).length>1;
export const jobWarehouse=(job,state)=>(state.warehouses||[]).find(w=>String(w.id)===String(job.warehouseId))||(state.warehouses||[])[0];
// What's kept where: [{id, name, qty}].
export function stockAt(item,state){
  const list=state.warehouses||[],away=list.slice(1).map(w=>({id:w.id,name:w.name,qty:Number(item.at?.[w.id])||0}));
  return list.length?[{id:list[0].id,name:list[0].name,qty:(Number(item.qty)||0)-away.reduce((n,w)=>n+w.qty,0)},...away]:[];
}
// The same, less what's out for service or kept in packages (taken from the main warehouse first).
function usableAt(item,state){
  let off=(Number(item.service)||0)+setAside(state,item.name);
  return stockAt(item,state).map(w=>{const cut=Math.min(off,Math.max(0,w.qty));off-=cut;return {...w,qty:w.qty-cut};});
}
const jobTransfers=(job,name)=>(job.transfers||[]).filter(t=>t.item===name);
const sumQty=(l)=>l.reduce((n,x)=>n+(Number(x.qty)||0),0);
// Free at each warehouse for this job's dates, after every other booked job's own stock and transfers.
export function freeAt(job,state,name){
  const item=(state.inventory||[]).find(i=>i.name===name);
  if(!item)return [];
  const [start,end]=bounds(job);
  const others=state.jobs.filter(j=>j.id!==job.id&&(j.booking==='Reserved'||outstandingQty(j,name)>0)).flatMap(j=>{
    const out=outstandingQty(j,name),t=bounds(j),home=String(jobWarehouse(j,state)?.id),moves=jobTransfers(j,name),moved=sumQty(moves);
    const planned=j.booking==='Reserved'?sumQty(j.kit.filter(k=>!k.external&&!k.kept&&k.item===name)):0;
    // While the job is on it holds its transfers in full; after its return date, only what's still out.
    const from=(total,held)=>id=>(home===id?Math.max(0,total-moved):0)+Math.min(held,sumQty(moves.filter(m=>String(m.from)===id)));
    return [{title:j.title,time:t,takes:from(Math.max(out,planned),j.booking==='Reserved'?Infinity:out)},...(out?[{title:j.title,time:[t[1],Infinity],takes:from(out,out)}]:[])];
  }).filter(j=>j.time[0]<end&&j.time[1]>start);
  return usableAt(item,state).map(w=>{
    const id=String(w.id);let peak=0;
    for(const time of new Set([start,...others.map(j=>Math.max(start,j.time[0]))]))peak=Math.max(peak,others.filter(j=>j.time[0]<=time&&time<j.time[1]).reduce((n,j)=>n+j.takes(id),0));
    return {id:w.id,name:w.name,free:Math.max(0,w.qty-peak)};
  });
}
// What a job is short of. With more than one warehouse each entry also says what the others can send (from) and
// what's left to hire in (toHire).
export function shortages(job,state){
  const all=totalShortages(job,state);
  if(!hasWarehouses(state))return all;
  const issues=all.filter(s=>s.name.endsWith(' (kept together)')),home=jobWarehouse(job,state),needed=new Map();
  for(const k of job.kit)if(!k.external&&!k.kept)needed.set(k.item,(needed.get(k.item)||0)+k.qty);
  for(const [name,need] of needed){
    const places=freeAt(job,state,name),moves=jobTransfers(job,name),cover=hiredIn(job,state,name);
    const here=places.find(w=>w.id===home.id)?.free||0,short=need-here-sumQty(moves)-cover;
    if(short<=0)continue;
    let left=short;
    const from=places.filter(w=>w.id!==home.id).map(w=>({...w,free:w.free-sumQty(moves.filter(m=>String(m.from)===String(w.id)))})).filter(w=>w.free>0).sort((a,b)=>b.free-a.free)
      .map(w=>{const send=Math.min(left,w.free);left-=send;return {...w,send};});
    issues.push({name,required:need,owned:here,at:home.name,short,from,toHire:left,conflicts:all.find(s=>s.name===name)?.conflicts||[],...(cover?{hiredIn:cover}:{}),...(moves.length?{moving:sumQty(moves)}:{})});
  }
  return issues;
}
// Shortages against everything owned, wherever it is.
function totalShortages(job, state) {
  const [start,end] = bounds(job);
  const issues = [];
  const needed = new Map();
  for (const line of job.kit) {
    if (!line.external && !line.kept) needed.set(line.item,(needed.get(line.item)||0)+line.qty);
  }
  // A kept-together package is one rig: clash if another booked job overlapping these dates has it too.
  for (const pkgId of new Set(job.kit.filter(k=>k.kept&&k.pkgId).map(k=>String(k.pkgId)))) {
    const p=(state.packages||[]).find(x=>String(x.id)===pkgId);
    const clash=state.jobs.filter(j=>j.id!==job.id&&j.booking==='Reserved'&&j.kit.some(k=>k.kept&&String(k.pkgId)===pkgId)).filter(j=>{const t=bounds(j);return t[0]<end&&t[1]>start;});
    if(clash.length)issues.push({name:(p?.name||'Package')+' (kept together)',required:1+clash.length,owned:1,short:clash.length,conflicts:clash.map(j=>j.title)});
  }
  for (const [name, quantity] of needed) {
    const item = state.inventory.find(i=>i.name===name);
    const owned = item ? item.qty-item.service-setAside(state,name) : 0;
    const other = state.jobs.filter(j=>j.id!==job.id && (j.booking==='Reserved'||outstandingQty(j,name)>0))
      .flatMap(j=>{
        // During the job's dates it needs what's on its kit list. Kit booked out and not yet booked
        // back in stays out after that, whatever the return date said.
        const out=outstandingQty(j,name),t=bounds(j);
        const planned=j.booking==='Reserved'?j.kit.filter(k=>!k.external && !k.kept && k.item===name).reduce((n,k)=>n+k.qty,0):0;
        return [{title:j.title,time:t,qty:Math.max(out,planned)},...(out?[{title:j.title,time:[t[1],Infinity],qty:out}]:[])];
      })
      .filter(j=>j.qty && j.time[0]<end && j.time[1]>start);
    let peak = quantity, conflicts = [];
    for(const time of new Set([start,...other.map(j=>Math.max(start,j.time[0]))])) {
      const active = other.filter(j=>j.time[0]<=time && time<j.time[1]);
      const demand = quantity + active.reduce((n,j)=>n+j.qty,0);
      if(demand>peak){peak=demand; conflicts=active.map(j=>j.title);}
    }
    // Kit hired in for this job (confirmed or further on) covers that much of the gap.
    const cover=hiredIn(job,state,name);
    if(peak>owned+cover) issues.push({name,required:peak,owned,short:peak-owned-cover,conflicts,...(cover?{hiredIn:cover}:{})});
  }
  return issues;
}
// ---------- Cross-hire (kit sourced from someone else for a job) ----------
export const CROSS_HIRE_STATUSES=['Asked','Confirmed','Collected','Returned'];
// Asked isn't relied on yet; from Confirmed on, the hired-in kit covers the shortage.
const covers=h=>['Confirmed','Collected','Returned'].includes(h.status);
export function jobCrossHires(job,state){return (state.crossHires||[]).filter(h=>h.jobId!=null&&String(h.jobId)===String(job.id));}
export function hiredIn(job,state,name){return jobCrossHires(job,state).filter(h=>h.item===name&&covers(h)).reduce((n,h)=>n+(Number(h.qty)||0),0);}
// Short fingerprint of a document's text. An approval stores the fingerprint of the exact text approved,
// so any later edit is detectable and the approval no longer applies.
export function fingerprint(text){
  let h1=0xdeadbeef,h2=0x41c6ce57;
  for(let i=0;i<text.length;i++){const c=text.charCodeAt(i);h1=Math.imul(h1^c,2654435761);h2=Math.imul(h2^c,1597334677);}
  h1=Math.imul(h1^(h1>>>16),2246822507)^Math.imul(h2^(h2>>>13),3266489909);
  h2=Math.imul(h2^(h2>>>16),2246822507)^Math.imul(h1^(h1>>>13),3266489909);
  return (4294967296*(2097151&h2)+(h1>>>0)).toString(36);
}
export const PLAN_STATUSES=['todo','doing','done','na'];
export const DOC_KINDS=['ra','fra','ms','hs','evac','medical','crowd','traffic','noise','bar','other'];
// Event plans: checklist shape, and safety documents can only be "approved" with a named approver
// and an approval that matches the current text.
function checkDoc(d,title,owner){
  if(!DOC_KINDS.includes(d.kind)||typeof d.content!=='string')throw Error(owner+' — invalid document');
  if(d.status==='approved'){
    const a=d.approval;
    if(!a||typeof a.by!=='string'||!a.by.trim()||typeof a.at!=='string')throw Error(title+' — approval needs a named approver');
    if(a.hash!==fingerprint(d.content))throw Error(title+' — text changed after approval; it must be approved again');
  }else if(d.status!=='draft')throw Error(owner+' — invalid document status');
}
function validatePlans(plans){
  if(plans===undefined)return;
  if(!Array.isArray(plans))throw Error('Missing plans');
  const ids=new Set();
  for(const p of plans){
    if(!Number.isSafeInteger(p.id)||ids.has(p.id))throw Error('Invalid or duplicate ID in plans');
    ids.add(p.id);
    if(typeof p.title!=='string'||!p.title.trim())throw Error('An event plan needs a name');
    if(!Array.isArray(p.stages))throw Error(p.title+' — checklist missing');
    if(p.suppliers!==undefined){
      if(!Array.isArray(p.suppliers))throw Error(p.title+' — suppliers list invalid');
      const sids=new Set();
      for(const s of p.suppliers){
        if(!Number.isSafeInteger(s.id)||sids.has(s.id))throw Error(p.title+' — invalid supplier');
        sids.add(s.id);
        if(typeof s.name!=='string'||!s.name.trim())throw Error(p.title+' — a supplier needs a name');
        if(s.kw!==undefined&&s.kw!==''&&!(Number(s.kw)>=0&&Number(s.kw)<=5000))throw Error(s.name+' — power must be between 0 and 5000 kW');
      }
    }
    for(const st of p.stages){
      if(!Array.isArray(st.items))throw Error(p.title+' — checklist stage missing items');
      for(const it of st.items){
        if(!PLAN_STATUSES.includes(it.status))throw Error(p.title+' — invalid checklist status');
        const d=it.doc;
        if(!d)continue;
        checkDoc(d,it.title,p.title);
      }
    }
  }
}
// Documents kept on a job follow the same approval rule as an event plan's.
function validateJobDocs(job){
  if(!Array.isArray(job.docs))throw Error(String(job.title)+' — invalid documents');
  const ids=new Set();
  for(const d of job.docs){
    if(!d||!Number.isSafeInteger(d.id)||ids.has(d.id)||typeof d.title!=='string'||!d.title.trim())throw Error(String(job.title)+' — invalid document');
    ids.add(d.id);
    checkDoc(d,d.title,String(job.title));
  }
}
export function validate(state) {
  validatePlans(state.plans);
  for(const key of ['jobs','inventory','staff','clients','tasks','projects','packages','crewInvites','crossHires','quotes','jobTemplates','shows']) {
    if((key==='jobTemplates'||key==='shows')&&state[key]===undefined) continue;
    if(!Array.isArray(state[key])) throw Error('Missing '+key);
    const ids = new Set();
    for(const row of state[key]){
      if(!Number.isSafeInteger(row.id)||ids.has(row.id)) throw Error('Invalid or duplicate ID in '+key);
      ids.add(row.id);
    }
  }
  const places=state.warehouses||[];
  if(!Array.isArray(places)||places.some(w=>!w||!Number.isSafeInteger(w.id)||typeof w.name!=='string'||!w.name.trim())||new Set(places.map(w=>w.id)).size!==places.length||new Set(places.map(w=>w.name.trim().toLowerCase())).size!==places.length)throw Error('Each warehouse needs its own name');
  const names = new Set();
  for(const item of state.inventory){
    if(item.at!==undefined){
      const away=Object.entries(item.at||{});
      for(const [id,n] of away)if(!places.slice(1).some(w=>String(w.id)===id)||!Number.isSafeInteger(n)||n<0)throw Error(item.name+' — invalid warehouse count');
      if(sumQty(away.map(([,qty])=>({qty})))>item.qty)throw Error(item.name+' — more kept at other warehouses than you own. Change where it\'s kept first.');
    }
    if(typeof item.name!=='string'||!item.name.trim()||names.has(item.name.toLowerCase())) throw Error('Equipment needs a unique name');
    names.add(item.name.toLowerCase());
    if(!Number.isSafeInteger(item.qty)||!Number.isSafeInteger(item.service)||item.service<0||item.qty<item.service) throw Error('Invalid stock count');
    for(const [f,max] of [['weightKg',5000],['value',1000000],['price',1000000],['lengthCm',2000],['widthCm',2000],['heightCm',2000]])
      if(item[f]!==undefined&&item[f]!==''&&item[f]!==null&&!(Number(item[f])>=0&&Number(item[f])<=max))throw Error(item.name+' — '+(f==='weightKg'?'weight':f)+' must be a number from 0 to '+max);
    if(item.accessories!==undefined){
      if(!Array.isArray(item.accessories))throw Error(item.name+' — invalid accessories');
      const seen=new Set();
      for(const a of item.accessories){
        if(!a||typeof a.item!=='string'||!state.inventory.some(x=>x.name===a.item))throw Error(item.name+' — accessory "'+(a?.item||'')+'" is not in the inventory');
        if(a.item===item.name)throw Error(item.name+' cannot be its own accessory');
        if(seen.has(a.item))throw Error(item.name+' — '+a.item+' is listed twice as an accessory');
        seen.add(a.item);
        if(!Number.isSafeInteger(a.qty)||a.qty<1||a.qty>100)throw Error(item.name+' — accessory quantity must be 1 to 100');
      }
    }
  }
  for(const p of state.packages||[]){
    if(p.price!==undefined&&p.price!==null&&p.price!==''&&!(Number(p.price)>=0&&Number(p.price)<=1000000))throw Error(String(p.name)+' — package price must be a number from 0 to 1000000');
    // Packages are built only from kit you own: every item must be in the inventory.
    if(!Array.isArray(p.items)||!p.items.length)throw Error(String(p.name)+' — a package needs at least one item from the inventory');
    for(const k of p.items){
      if(!(state.inventory||[]).some(i=>String(i.id)===String(k.id)))throw Error(String(p.name)+' — packages can only use items from your inventory');
      if(!Number.isSafeInteger(Number(k.qty))||Number(k.qty)<1||Number(k.qty)>999)throw Error(String(p.name)+' — item quantity must be 1 to 999');
      if(k.free!==undefined&&typeof k.free!=='boolean')throw Error(String(p.name)+' — invalid included item');
    }
  }
  for(const item of state.inventory){
    const kept=setAside(state,item.name);
    if(kept>item.qty-item.service)throw Error(item.name+' — '+kept+' kept together in packages but only '+(item.qty-item.service)+' in service');
  }
  for(const job of state.jobs){
    if(job.docs!==undefined)validateJobDocs(job);
    if(job.crewRoles!==undefined&&(!Array.isArray(job.crewRoles)||job.crewRoles.some(r=>!r||typeof r.role!=='string'||!r.role.trim()||!Number.isSafeInteger(r.qty)||r.qty<1||r.qty>50)))throw Error(String(job.title)+' — invalid crew role');
    if(job.transfers!==undefined&&(!Array.isArray(job.transfers)||job.transfers.some(t=>!t||!Number.isSafeInteger(t.id)||typeof t.item!=='string'||!Number.isSafeInteger(t.qty)||t.qty<1||t.from==null||!TRANSFER_STATUSES.includes(t.status))))throw Error(String(job.title)+' — invalid transfer');
    if(job.phases!==undefined){
      if(!Array.isArray(job.phases)||job.phases.length>60)throw Error(String(job.title)+' — invalid times');
      for(const p of job.phases){
        const name=PHASE_NAME[p?.type];
        if(!name||!PHASE_AT.test(p.start)||(p.end&&!PHASE_AT.test(p.end)))throw Error(String(job.title)+' — invalid times');
        if(p.end&&p.end<p.start)throw Error(String(job.title)+' — '+name+' ends before it starts');
      }
    }
    if(job.files!==undefined&&(!Array.isArray(job.files)||job.files.some(f=>!f||typeof f.name!=='string'||!/^\/files\/plan\/[0-9a-f]{64}\.[a-z]+$/.test(f.url))))throw Error(String(job.title)+' — invalid file');
    if(job.parentJobId!==undefined&&(!Number.isSafeInteger(job.parentJobId)||job.parentJobId===job.id))throw Error(String(job.title)+' — invalid main job');
    if(job.payments!==undefined){
      if(!Array.isArray(job.payments))throw Error(String(job.title)+' — invalid payments');
      for(const p of job.payments)if(!p||!(Number(p.amount)>0)||!(Number(p.fee||0)>=0)||typeof p.at!=='string'||(p.kind!==undefined&&!['payment','deposit','refund'].includes(p.kind)))throw Error(String(job.title)+' — invalid payment entry');
    }
    for(const f of ['discountPct','depositPct'])if(job[f]!==undefined&&job[f]!==''&&!(Number(job[f])>=0&&Number(job[f])<=100))throw Error(String(job.title)+' — '+(f==='depositPct'?'deposit':'discount')+' % must be 0 to 100');
    if(job.terms!==undefined&&!['hire','install','none'].includes(job.terms))throw Error(String(job.title)+' — invalid terms choice');
    if(job.movements!==undefined){
      if(!Array.isArray(job.movements))throw Error(String(job.title)+' — invalid booking out / in log');
      for(const mv of job.movements)if(!mv||typeof mv.item!=='string'||!['out','in'].includes(mv.dir)||!Number.isSafeInteger(mv.qty)||mv.qty<1)throw Error(String(job.title)+' — invalid booking out / in entry');
      for(const [item,t] of Object.entries(movementTotals(job)))if(t.in>t.out)throw Error(String(job.title)+' — more '+item+' booked in than were booked out');
    }
    if(!['Draft','Reserved','Returned'].includes(job.booking)||!Array.isArray(job.kit)) throw Error('Invalid booking');
    if(job.stage!==undefined&&(!STAGES.includes(job.stage)||STAGE_BOOKING[job.stage]!==job.booking)) throw Error(String(job.title)+' — stage and stock reservation do not match');
    for(const line of job.kit) if(!Number.isSafeInteger(line.qty)||line.qty<1||typeof line.item!=='string')throw Error('Invalid equipment line');
    if(job.booking!=='Reserved') continue;
    const [start,end]=bounds(job);
    if(!(end>start)||!job.kit.length) throw Error('Choose valid reservation times and equipment');
    // Shortages don't stop a booking: Huw often sources the missing kit on the way. HQ shows them as warnings.
  }
}

// ---------- Event power and supplier compliance ----------
// Rough generator sizing from what each supplier says they will plug in. A planning estimate only:
// a competent electrician designs the actual system (BS 7909).
export const GENERATOR_SIZES=[20,30,45,60,100,150,200,250,350,500,800,1000];
export function powerEstimate(suppliers=[],{diversity=0.7,powerFactor=0.8,headroom=1.25}={}){
  const kw=suppliers.reduce((t,s)=>t+(Number(s.kw)>0?Number(s.kw):0),0);
  const threePhase=suppliers.some(s=>s.phase==='3');
  const kva=kw*diversity/powerFactor*headroom;
  const size=kw?GENERATOR_SIZES.find(g=>g>=kva)||null:null;
  // Current per phase: single phase at 230 V, or balanced three phase at 400 V.
  const amps1=Math.round(kw*diversity*1000/230), amps3=Math.round(kw*diversity*1000/(Math.sqrt(3)*400*powerFactor));
  return {kw:Math.round(kw*10)/10, kva:Math.round(kva*10)/10, size, threePhase, amps1, amps3, missing:suppliers.filter(s=>s.needsPower!==false&&!(Number(s.kw)>0)).length};
}
// Which compliance evidence a supplier still owes, as plain-English labels.
export const SUPPLIER_TYPES={av:'AV, lighting & staging',bar:'Bar',food:'Food trader',structure:'Structures & marquees',power:'Power & generators',security:'Security',medical:'Medical',welfare:'Toilets & welfare',other:'Other'};
export function supplierGaps(s,onDate=''){
  const gaps=[], when=onDate||new Date().toISOString().slice(0,10);
  if(!s.pliExpiry)gaps.push('Public liability certificate');
  else if(s.pliExpiry<when)gaps.push('Public liability expired');
  if(!s.ra)gaps.push('Risk assessment');
  if(!s.ms)gaps.push('Method statement');
  if(s.needsPower!==false&&s.type!=='security'&&s.type!=='medical'&&!(Number(s.kw)>0))gaps.push('Power requirement');
  if(s.needsPower!==false&&['av','bar','food','power'].includes(s.type)&&!s.pat)gaps.push('PAT / electrical test records');
  else if(s.pat&&s.pat<addMonths(when,-12))gaps.push('PAT records over 12 months old');
  if(s.type==='food'){
    if(!s.foodReg)gaps.push('Food business registration');
    if(!s.hygiene)gaps.push('Food hygiene rating');
    if(s.gas!==false&&!s.gasCert)gaps.push('Gas safety certificate (LPG)');
  }
  if(s.type==='bar'&&!s.licence)gaps.push('Personal licence holder');
  if(s.type==='structure'&&!s.calcs)gaps.push('Structural calculations / design certificate');
  if(s.type==='power'&&!s.elecCert)gaps.push('Electrical installation certificate (BS 7909)');
  if(s.type==='security'&&!s.sia)gaps.push('SIA licence numbers');
  if(s.type==='medical'&&!s.medPlan)gaps.push('Medical plan / CQC registration');
  return gaps;
}
function addMonths(day,n){const d=new Date(day+'T12:00:00Z');d.setUTCMonth(d.getUTCMonth()+n);return d.toISOString().slice(0,10);}
// ---------- Weights, values and van loads ----------
const num = (v) => (Number.isFinite(Number(v)) && v !== '' && v !== null && v !== undefined ? Number(v) : null);
// Totals across the whole inventory. Items without a figure are counted in `missing`.
export function inventoryTotals(inventory=[]){
  let units=0,value=0,weight=0,missingValue=0,missingWeight=0,estValue=0,estWeight=0;
  for(const i of inventory){
    const q=Number(i.qty)||0;units+=q;
    const v=num(i.value),w=num(i.weightKg);
    if(v===null)missingValue++;else{value+=v*q;if(i.valueEst)estValue++;}
    if(w===null)missingWeight++;else{weight+=w*q;if(i.weightEst)estWeight++;}
  }
  return {lines:inventory.length,units,value:Math.round(value*100)/100,weight:Math.round(weight*10)/10,missingValue,missingWeight,estValue,estWeight};
}
// Weight of a job's kit against the payload of the vehicles chosen for it.
export function loadCheck(job,inventory=[],vehicles=[]){
  const byName=new Map(inventory.map(i=>[i.name,i]));
  let kg=0;const unknown=[];
  for(const line of job.kit||[]){
    if(line.category==='Labour / Crew')continue; // people, not kit
    const w=num(line.weightKg??byName.get(line.item)?.weightKg);
    if(w===null){unknown.push(line.item);continue;}
    kg+=w*(Number(line.qty)||0);
  }
  const chosen=vehicles.filter(v=>(job.vehicleIds||[]).map(String).includes(String(v.id)));
  const payload=chosen.reduce((s,v)=>s+(Number(v.payloadKg)||0),0);
  kg=Math.round(kg*10)/10;
  return {kg,unknown,payload,vehicles:chosen.map(v=>v.name),pct:payload?Math.round(kg/payload*100):null,over:payload>0&&kg>payload};
}
// ---------- Van load planner (3D packing) ----------
// Packs a job's kit into a vehicle's load space the way a crew would: big, heavy kit on the floor first,
// starting at the cab end, then lighter kit on top, layer by layer, so the load stays low and level.
// - Heaviest first (in weight bands, so within a band the biggest footprints go down first and cover the floor).
// - Every box takes the lowest spot it fits: the floor while there is room (light kit fills floor gaps too),
//   then the lowest flat tops. Within a level, the cab end first, then from the near side across.
// - Boxes stay upright (they may turn 90°). A stacked box needs a flat base under most of it, can't sit on
//   anything marked "don't stack on", and can't sit on something much lighter than itself.
// A planning aid: wheel arches and odd shapes are not modelled.
// Units: cm and kg. x = length from the bulkhead, y = across, z = up.
export function loadItems(kit=[],inventory=[]){
  const byName=new Map(inventory.map(i=>[i.name,i]));
  const boxes=[],noSize=[],inside=[];
  for(const line of kit){
    if(line.category==='Labour / Crew')continue;
    const i=byName.get(line.item)||{},qty=Number(line.qty)||0;
    if(i.inCase){inside.push({name:line.item,qty});continue;}
    const l=num(i.lengthCm),w=num(i.widthCm),h=num(i.heightCm);
    if(!(l>0&&w>0&&h>0)){if(qty)noSize.push({name:line.item,qty});continue;}
    for(let n=0;n<qty;n++)boxes.push({name:line.item,l,w,h,kg:num(i.weightKg)||0,stackable:i.stackable!==false});
  }
  return {boxes,noSize,inside};
}
const overlap1=(a0,a1,b0,b1)=>a0<b1-0.01&&b0<a1-0.01;
const WEIGHT_BANDS=[40,20,10,5,0];
export const weightBand=(kg)=>{const i=WEIGHT_BANDS.findIndex(t=>(Number(kg)||0)>=t);return i<0?WEIGHT_BANDS.length-1:i;};
export function packVehicle(boxes,v,{support=0.75,heavier=1.5}={}){
  const L=num(v.lengthCm),W=num(v.widthCm),H=num(v.heightCm);
  const placed=[],left=[];
  if(!(L>0&&W>0&&H>0))return {placed,left:boxes.slice(),error:'No load space size for '+v.name};
  const order=boxes.map((b,i)=>({...b,i})).sort((a,b)=>weightBand(a.kg)-weightBand(b.kg)||(b.l*b.w)-(a.l*a.w)||b.h-a.h||b.kg-a.kg||(a.stackable===b.stackable?0:a.stackable?-1:1)||a.i-b.i);
  const r2=(n)=>Math.round(n*100)/100;
  const fits=(x,y,z,l,w,h,kg)=>{
    if(x+l>L+0.01||y+w>W+0.01||z+h>H+0.01)return null;
    for(const p of placed)if(overlap1(x,x+l,p.x,p.x+p.l)&&overlap1(y,y+w,p.y,p.y+p.w)&&overlap1(z,z+h,p.z,p.z+p.h))return null;
    if(z===0)return {layer:1};
    let area=0,layer=1;
    for(const p of placed){
      if(Math.abs(p.z+p.h-z)>0.01)continue;
      const ox=Math.min(x+l,p.x+p.l)-Math.max(x,p.x),oy=Math.min(y+w,p.y+p.w)-Math.max(y,p.y);
      if(ox>0.01&&oy>0.01){
        if(!p.stackable)return null;
        if(p.kg>0&&kg>p.kg*heavier)return null; // nothing much heavier on top of lighter kit
        area+=ox*oy;layer=Math.max(layer,p.layer+1);
      }
    }
    return area>=support*l*w-0.01?{layer}:null;
  };
  for(const b of order){
    const turns=b.l===b.w?[[b.l,b.w]]:[[b.l,b.w],[b.w,b.l]];
    // Gap left across the van after a row of these from y: the orientation that leaves less gap wins a tie.
    const gap=(y,w)=>{const room=W-y;return room-Math.floor(room/w+1e-9)*w;};
    const levels=[0,...new Set(placed.filter(p=>p.stackable).map(p=>r2(p.z+p.h)))].sort((a,c)=>a-c);
    let best=null;
    for(const z of levels){
      if(z+b.h>H+0.01)break;
      // Corners worth trying at this level: the van walls and the edges of kit at, or supporting, this height.
      const near=placed.filter(p=>p.z<=z+0.01&&p.z+p.h>=z-0.01);
      const xs=[...new Set([0,...near.flatMap(p=>[r2(p.x),r2(p.x+p.l)])])].sort((a,c)=>a-c);
      const ys=[...new Set([0,...near.flatMap(p=>[r2(p.y),r2(p.y+p.w)])])];
      for(const x of xs){
        for(const [l,w] of turns){
          for(const y of [...new Set([...ys,r2(W-w)])].sort((a,c)=>a-c)){
            if(y<0||(best&&y>best.y+0.01))continue;
            const f=fits(x,y,z,l,w,b.h,b.kg);
            if(!f)continue;
            const better=!best||y<best.y-0.01||gap(y,w)<gap(best.y,best.w)-0.01||(Math.abs(gap(y,w)-gap(best.y,best.w))<=0.01&&l<best.l);
            if(better)best={x,y,z,l,w,layer:f.layer};
            break;
          }
        }
        if(best)break;
      }
      if(best)break;
    }
    if(!best){left.push(b);continue;}
    placed.push({name:b.name,x:best.x,y:best.y,z:best.z,l:best.l,w:best.w,h:b.h,kg:b.kg,stackable:b.stackable,layer:best.layer});
  }
  const vol=placed.reduce((s,p)=>s+p.l*p.w*p.h,0),kg=placed.reduce((s,p)=>s+p.kg,0);
  return {placed,left,volumePct:Math.round(vol/(L*W*H)*100),kg:Math.round(kg*10)/10,payload:num(v.payloadKg)||0,over:!!num(v.payloadKg)&&kg>num(v.payloadKg),
    lengthUsed:placed.reduce((m,p)=>Math.max(m,p.x+p.l),0),topHeight:placed.reduce((m,p)=>Math.max(m,p.z+p.h),0),
    floorPct:Math.round(placed.filter(p=>p.z===0).reduce((s,p)=>s+p.l*p.w,0)/(L*W)*100),
    layers:placed.reduce((m,p)=>Math.max(m,p.layer),0)};
}
// Fill the chosen vehicles in order; whatever does not fit in one goes on to the next.
export function planLoad(kit,inventory,vehicles){
  const {boxes,noSize,inside}=loadItems(kit,inventory);
  let rest=boxes;const loads=[];
  for(const v of vehicles){const r=packVehicle(rest,v);loads.push({vehicle:v,...r});rest=r.left;}
  return {loads,left:rest,noSize,inside,boxes:boxes.length};
}
// ---------- Inventory import (CSV or tab-separated, e.g. pasted from a spreadsheet or ChatGPT) ----------
export function parseTable(text){
  const t=String(text||'').replace(/^﻿/,'').trim();if(!t)return [];
  const sep=(t.split('\n')[0].match(/\t/g)||[]).length?'\t':',';
  const rows=[];let row=[],cell='',q=false;
  for(let i=0;i<t.length;i++){
    const c=t[i];
    if(q){if(c==='"'&&t[i+1]==='"'){cell+='"';i++;}else if(c==='"')q=false;else cell+=c;continue;}
    if(c==='"'&&cell==='')q=true;else if(c===sep){row.push(cell);cell='';}
    else if(c==='\n'||c==='\r'){if(c==='\r'&&t[i+1]==='\n')i++;row.push(cell);rows.push(row);row=[];cell='';}
    else cell+=c;
  }
  row.push(cell);rows.push(row);
  return rows.map(r=>r.map(x=>x.trim())).filter(r=>r.some(Boolean));
}
const IMPORT_COLS=[['name',/^(equipment|item|name|description)/],['category',/^categ/],['qty',/^(owned|qty|quantity)/],['service',/out of service|service/],
  ['lengthCm',/^length/],['widthCm',/^width/],['heightCm',/^height/],['weightEst',/weight.*estim/],['weightKg',/weight/],['valueEst',/value.*estim/],['value',/value|cost|worth/],
  ['price',/hire|price|rate/],['stackable',/stack/],['inCase',/inside|in case/],['notes',/note|source/]];
const yes=v=>/^(y|yes|true|1|x|✓)$/i.test(String(v).trim());
const numIn=v=>{const n=Number(String(v).replace(/[£,\skgcm~]/gi,''));return String(v).trim()!==''&&Number.isFinite(n)?n:undefined;};
// Turn a pasted table into inventory items. Returns {items, skipped, columns}.
export function importRows(text){
  const rows=parseTable(text);if(rows.length<2)return {items:[],skipped:[],columns:[]};
  const head=rows[0].map(h=>h.toLowerCase());
  const map=head.map(h=>{const hit=IMPORT_COLS.find(([,re])=>re.test(h));return hit?hit[0]:null;});
  // Avoid one heading claiming two fields (first match wins).
  const used=new Set();map.forEach((f,i)=>{if(f&&used.has(f))map[i]=null;else if(f)used.add(f);});
  if(!map.includes('name'))throw Error('The first row must be headings, including one called "Equipment" or "Item".');
  const items=[],skipped=[];
  rows.slice(1).forEach((r,n)=>{
    const o={};map.forEach((f,i)=>{if(f&&r[i]!==undefined&&r[i]!=='')o[f]=r[i];});
    if(!o.name||/^total/i.test(o.name)){if(r.some(Boolean)&&!/^total/i.test(o.name||''))skipped.push('Row '+(n+2)+': no equipment name');return;}
    const it={name:o.name.slice(0,120)};
    if(o.category)it.category=o.category;
    for(const f of ['qty','service','lengthCm','widthCm','heightCm','weightKg','value','price']){const v=numIn(o[f]);if(v!==undefined&&v>=0)it[f]=f==='qty'||f==='service'?Math.round(v):v;}
    for(const f of ['weightEst','valueEst','inCase'])if(o[f]!==undefined)it[f]=yes(o[f]);
    if(o.stackable!==undefined&&!yes(o.stackable))it.stackable=false;
    if(o.notes)it.notes=o.notes.slice(0,500);
    items.push(it);
  });
  return {items,skipped,columns:map.filter(Boolean)};
}
// ---------- Quote / invoice figures (shared by the app, printouts and the client's quote page) ----------
export const CREW_CATEGORY='Labour / Crew';
export const QUOTE_SECTIONS=['Audio','Visual','Lighting','Backline','Stage & Rigging','Power Distribution','Transport','Install','Labour / Crew'];
// Crew: people × days/hours × rate. Everything else: qty × price.
export function lineAmount(k){return (Number(k.qty)||0)*(Number(k.price)||0)*((k.category||'')===CREW_CATEGORY?(Number(k.time)||1):1);}
// Equipment as one total per section; crew itemised; then discount and VAT (20%, only if VAT registered).
export function quoteSummary(job,{vatRegistered=false}={}){
  const sums=new Map();
  for(const k of job.kit||[]){const c=k.category||'Audio';sums.set(c,(sums.get(c)||0)+lineAmount(k));}
  const order=c=>(QUOTE_SECTIONS.indexOf(c)+1)||99;
  const totals=[...sums].sort(([a],[b])=>order(a)-order(b)).map(([name,total])=>({name,total:Math.round(total*100)/100})).filter(x=>x.total>0);
  const crew=(job.kit||[]).filter(k=>(k.category||'')===CREW_CATEGORY&&lineAmount(k)>0).map(k=>({role:k.item,people:Number(k.qty)||0,time:Number(k.time)||1,unit:k.unit==='hour'?'hour':'day',rate:Number(k.price)||0,total:Math.round(lineAmount(k)*100)/100}));
  const sub=Math.round(totals.reduce((s,x)=>s+x.total,0)*100)/100;
  // A fixed £ discount plus a % discount (e.g. a client's standing discount).
  const pct=Math.min(100,Math.max(0,Number(job.discountPct)||0));
  const discount=Math.min(sub,Math.round(((Number(job.discount)||0)+sub*pct/100)*100)/100),net=Math.round((sub-discount)*100)/100;
  const vat=vatRegistered?Math.round(net*20)/100:0;
  return {totals,sections:totals.filter(x=>x.name!==CREW_CATEGORY),crew,sub,discount,net,vat,gross:Math.round((net+vat)*100)/100};
}
// Detailed (itemised) quote: every equipment line under its section, with qty, rate and total.
// Lines priced at nothing show as "Included" (e.g. free items in a package). Crew stays in quoteSummary().crew.
// Each package on the job is its own group, first: its items at their normal hire rates (what they
// would cost booked separately), the package price that is actually charged, and the saving.
export function quoteItemLines(job,inventory=[]){
  const r2=n=>Math.round(n*100)/100;
  const order=c=>(QUOTE_SECTIONS.indexOf(c)+1)||99;
  const groups=new Map(),packs=new Map();
  const listRate=k=>{if(k.listPrice!==undefined&&k.listPrice!==null&&k.listPrice!=='')return Number(k.listPrice)||0;const i=inventory.find(x=>x.name===k.item);return i?Number(i.price)||0:Number(k.price)||0;};
  for(const k of job.kit||[]){
    const c=k.category||'Audio';if(c===CREW_CATEGORY)continue;
    const total=r2(lineAmount(k)),qty=Number(k.qty)||0;
    if(k.package){
      const key=String(k.pkg||k.package);
      if(!packs.has(key))packs.set(key,{name:k.package,package:true,lines:[],total:0,listTotal:0});
      const g=packs.get(key),rate=listRate(k);
      g.lines.push({item:k.item,qty,rate,total:r2(qty*rate),included:!!k.included,note:k.included?'included free':''});
      g.total=r2(g.total+total);g.listTotal=r2(g.listTotal+qty*rate);
      continue;
    }
    if(!groups.has(c))groups.set(c,[]);
    groups.get(c).push({item:k.item,qty,rate:Number(k.price)||0,total,included:!total,note:k.accessoryOf?'for '+k.accessoryOf:''});
  }
  const pk=[...packs.values()].map(g=>({...g,saving:Math.max(0,r2(g.listTotal-g.total))}));
  return [...pk,...[...groups].sort(([a],[b])=>order(a)-order(b)).map(([name,lines])=>({name,lines,total:r2(lines.reduce((s,l)=>s+l.total,0))}))];
}
export const QUOTE_STYLES=[['category','By category (Audio, Lighting, Power, Crew…)','By category'],['itemised','Detailed (every item with its price)','Detailed: every item']];
// Quote reference: HDE0082, HDE0083, … (one higher than any used so far, starting at HDE0082).
export const QUOTE_NO_START=82;
// `used` is the highest number ever given out (kept by the server), so deleting a job never frees its number.
export const numberOf=no=>Number(String(no||'').replace(/\D/g,''))||0;
export const quoteNoText=n=>'HDE'+String(n).padStart(4,'0');
export const invoiceNoText=n=>'HD-'+n;
export function numbersUsed(jobs=[],used={}){
  const top=(f,from)=>jobs.reduce((m,j)=>Math.max(m,numberOf(j[f])),Math.max(from,Number(used[f])||0));
  return {quoteNo:top('quoteNo',QUOTE_NO_START-1),invoiceNo:top('invoiceNo',1000)};
}
export function nextQuoteNo(jobs=[],used={}){return quoteNoText(numbersUsed(jobs,used).quoteNo+1);}
export function quoteRef(job){return job.quoteNo||'Ref '+job.id;}
// Next invoice number: HD-1001, HD-1002, … (one higher than any used so far).
export function nextInvoiceNo(jobs=[],used={}){return invoiceNoText(numbersUsed(jobs,used).invoiceNo+1);}
// How many of an item are free for a job's dates (owned, minus out of service, kept in packages, and
// the busiest moment of other bookings and kit still out). Without dates: what isn't out right now.
export function freeFor(job,state,name){
  const item=(state.inventory||[]).find(i=>i.name===name);
  if(!item)return 0;
  const Q=1e6,probe={...job,id:job.id??-1,kit:[{item:name,qty:Q}]};
  const issue=totalShortages(probe,state).find(x=>x.name===name);
  const others=issue?issue.required-Q:0;
  const [a,b]=bounds(job);
  const owned=item.qty-item.service-setAside(state,name);
  return Math.max(0,owned-(a<b?others:outNow(state,name).qty));
}
// The picking list: each item once, with its total and where it's needed, however many packages it's in.
export function pickLines(kit=[]){
  const rows=new Map();
  for(const k of kit){
    const key=k.item+'|'+(k.external?1:0),from=k.package?'in '+k.package:k.accessoryOf?'with '+k.accessoryOf:'on its own';
    if(!rows.has(key))rows.set(key,{item:k.item,category:k.category,external:!!k.external,qty:0,from:new Map()});
    const r=rows.get(key),n=Number(k.qty)||0;
    r.qty+=n;r.from.set(from,(r.from.get(from)||0)+n);
  }
  return [...rows.values()].map(r=>({...r,from:[...r.from].map(([where,qty])=>({where,qty}))}));
}
// ---------- Job phases ----------
// A job's times: [{type, start, end}], local times as "YYYY-MM-DDTHH:MM". end is '' when only a start is known.
// A type can appear more than once (a show on two nights).
export const PHASES=[['prep','Prep'],['load','Load'],['delivery','Delivery'],['setup','Setup'],['show','Show'],['takedown','Take down'],['collection','Collection'],['unload','Unload'],['deprep','De-prep']];
export const MAIN_PHASES=['setup','show','takedown'];
const PHASE_NAME=Object.fromEntries(PHASES), PHASE_AT=/^\d{4}-\d\d-\d\dT\d\d:\d\d$/;
export const jobPhases=(job)=>[...(job?.phases||[])].sort((a,b)=>a.start.localeCompare(b.start)||PHASES.findIndex(p=>p[0]===a.type)-PHASES.findIndex(p=>p[0]===b.type));
const dayShift=(at,n)=>at?new Date(Date.parse(at.slice(0,10)+'T00:00:00Z')+n*86400000).toISOString().slice(0,10)+at.slice(10):at;
export const movePhases=(phases,days)=>(phases||[]).map(p=>({...p,start:dayShift(p.start,days),end:dayShift(p.end,days)}));
// What's happening on one day: [{type, label, time, start}], in time order.
export function phasesOn(job,day){
  return jobPhases(job).filter(p=>p.start.slice(0,10)<=day&&phaseLastDay(p)>=day).map(p=>{
    const first=p.start.slice(0,10)===day,last=phaseLastDay(p)===day,to=p.end&&p.end!==p.start?p.end.slice(11):'';
    const time=first&&last?p.start.slice(11)+(to?'–'+to:''):first?'from '+p.start.slice(11):last?(to==='00:00'?'all day':'until '+to):'all day';
    return {type:p.type,label:PHASE_NAME[p.type],time,start:first?p.start.slice(11):'00:00'};
  });
}
// A phase that ends at midnight belongs to the day before.
function phaseLastDay(p){
  if(!p.end||p.end<=p.start)return p.start.slice(0,10);
  return p.end.slice(11)==='00:00'?dayShift(p.end,-1).slice(0,10):p.end.slice(0,10);
}
// The job's dates stretched to take in every phase: {start, end}, unchanged when they already fit.
export function datesWithPhases(job){
  let start=job.start||'',end=job.end||'';
  for(const p of job.phases||[]){
    const to=p.end||p.start;
    if(!start||p.start<(start.length===10?start+'T00:00':start))start=p.start;
    if(!end||to>(end.length===10?end+'T23:59':end))end=to;
  }
  return {start,end};
}
// The three times crew need: when to arrive, when the show starts and when the load-out begins.
export function crewTimes(job){
  const list=jobPhases(job),first=t=>list.find(p=>p.type===t)?.start||'';
  const call=first('setup')||first('delivery')||first('show');
  const out=list.filter(p=>p.type==='takedown').pop()?.start||'';
  return [['Call time',call],['Show starts',first('show')],['Load-out',out]].filter(([,at])=>at).map(([label,at])=>({label,at}));
}
export const phaseWhen=(at)=>new Date(at.slice(0,10)+'T00:00:00Z').toLocaleDateString('en-GB',{weekday:'short',day:'numeric',month:'short',timeZone:'UTC'})+' '+at.slice(11);
export const crewTimesText=(job)=>crewTimes(job).map(t=>t.label+': '+phaseWhen(t.at)).join('\n');
// ---------- Crew roles ----------
// What a job needs, role by role: the crew lines on its quotes plus any roles added on the Crew tab (job.crewRoles).
// quotes = the main job and its booked extra quotes; invites = everyone booked or asked on them.
// open = places nobody has been allocated to yet (someone who declined frees their place).
export function crewNeeds(quotes,invites){
  const rows=new Map(),key=r=>String(r||'').trim().toLowerCase();
  const need=(role,n,where)=>{const k=key(role);if(!k||!(n>0))return;if(!rows.has(k))rows.set(k,{role:String(role).trim(),onQuote:0,added:0,people:[]});rows.get(k)[where]+=n;};
  for(const q of quotes){
    for(const k of q.kit||[])if((k.category||'')===CREW_CATEGORY)need(k.item,Number(k.qty)||0,'onQuote');
    for(const r of q.crewRoles||[])need(r.role,Number(r.qty)||0,'added');
  }
  const others=[];
  for(const i of invites)(rows.get(key(i.role))?.people||others).push(i);
  const count=(l,...s)=>l.filter(i=>s.includes(i.status)).length;
  const roles=[...rows.values()].map(r=>{
    const total=r.onQuote+r.added,on=r.people.filter(i=>i.status!=='Declined').length;
    return {...r,need:total,accepted:count(r.people,'Accepted'),waiting:count(r.people,'Invited'),open:Math.max(0,total-on)};
  });
  return {roles,others,open:roles.reduce((n,r)=>n+r.open,0)};
}
// Can this person do this role? Uses the roles ticked for them, or a guess from their job title when none are.
const ROLE_ALIKE={audio:'sound',lights:'lighting',lx:'lighting',technician:'tech'}, ROLE_VAGUE=new Set(['engineer','tech','skilled','and','operator','assistant','senior','junior','lead','of','the']);
const roleWords=s=>String(s||'').toLowerCase().split(/[^a-z0-9]+/).filter(Boolean).map(w=>ROLE_ALIKE[w]||w);
export function canDoRole(person,role){
  if(person.skills?.length)return person.skills.some(s=>s.toLowerCase()===String(role).toLowerCase());
  const has=new Set(roleWords(person.role)),all=roleWords(role),main=all.filter(w=>!ROLE_VAGUE.has(w));
  return main.length?main.some(w=>has.has(w)):all.some(w=>has.has(w));
}
// ---------- Payments ----------
// Card payments go through Stripe. UK law bans adding a card fee for consumers (and for most cards a
// business pays with), so the fee is only added for business clients (a company name on the client),
// and only when cardFeeMode is 'business'. The fee is grossed up so the payment covers Stripe's cut.
export function cardFee(amount,company={},client={}){
  const mode=company.cardFeeMode||'business';
  if(mode==='none'||!(amount>0)||(mode==='business'&&!String(client.company||'').trim()))return 0;
  const pct=Number.isFinite(Number(company.cardFeePct))&&company.cardFeePct!==''?Number(company.cardFeePct):1.5;
  const fixed=Number.isFinite(Number(company.cardFeeFixed))&&company.cardFeeFixed!==''?Number(company.cardFeeFixed):0.2;
  if(!(pct>=0&&pct<20&&fixed>=0&&fixed<5))return 0;
  const charge=Math.ceil(((amount+fixed)/(1-pct/100))*100)/100;
  return Math.round((charge-amount)*100)/100;
}
// Where a job's money stands. Payments (card, bank transfer, cash) add up; refunds take away; card fees
// are never counted towards the invoice. A deposit is a % of the total due when the job is booked; the
// balance is due a number of days before the event (company.balanceDays, default 7).
// Jobs marked paid before payments were recorded (paidAt, no payments) count as paid in full.
export const PAYMENT_STATUSES=['Payment due','Deposit due','Part paid','Paid','Overpaid','No charge'];
// The late payment line at the foot of an invoice: the owner's wording, or the standard one if they've not written any.
// A single "-" turns it off. Invoices sent before it was introduced don't gain it, and paid ones don't need it.
export const LATE_FOOTER_FROM='2026-12-31';
export const lateFooterText=(company={})=>`Late payments past the ${Number(company.paymentDays)||30}-day payment term will incur a 2% increase per week.`;
export function invoiceFooter(job,company={},{paid=false}={}){
  const own=String(company.invoiceFooter||'').trim();
  if(paid||own==='-'||(job.invoiceSentAt&&job.invoiceSentAt.slice(0,10)<LATE_FOOTER_FROM))return '';
  return own||lateFooterText(company);
}
// A late booking (made on or after the day the balance would be due) has no deposit: it's all due now.
// nextDue says what to pay next and by when: {kind:'full'|'deposit'|'balance', amount, date}, or null.
export function paymentStatus(job,{vatRegistered=false,company={},today=new Date().toISOString().slice(0,10)}={}){
  const r2=n=>Math.round(n*100)/100;
  const total=quoteSummary(job,{vatRegistered}).gross;
  const list=job.payments||[];
  let paid=r2(list.reduce((s,p)=>s+(p.kind==='refund'?-1:1)*(Number(p.amount)||0),0));
  if(!list.length&&job.paidAt)paid=total;
  const pct=Math.min(100,Math.max(0,Number(job.depositPct)||0));
  let deposit=r2(total*pct/100);
  const days=Number.isFinite(Number(company.balanceDays))&&company.balanceDays!==''?Number(company.balanceDays):7;
  const start=/^\d{4}-\d\d-\d\d/.test(job.start||'')?job.start.slice(0,10):'';
  const plus=(day,n)=>new Date(Date.parse(day+'T12:00:00Z')+n*86400000).toISOString().slice(0,10);
  let balanceDate=start?plus(start,-days):'';
  // When it was booked: the acceptance or the invoice, whichever came first (today if neither yet).
  const bookedOn=[job.acceptedAt,job.invoiceDate].filter(d=>/^\d{4}-\d\d-\d\d/.test(d||'')).map(d=>d.slice(0,10)).sort()[0]||today;
  const invoiceDue=plus(/^\d{4}-\d\d-\d\d/.test(job.invoiceDate||'')?job.invoiceDate.slice(0,10):bookedOn,Number(company.paymentDays)||30);
  const dueNow=deposit>0&&!!balanceDate&&balanceDate<=bookedOn;
  if(dueNow){deposit=0;balanceDate=bookedOn;}
  else if(!deposit&&balanceDate&&balanceDate<=bookedOn)balanceDate=invoiceDue; // no deposit asked for: the invoice's own terms
  const fully=total>0?paid>=total-0.005:!!job.paidAt;
  const status=total<=0?'No charge':paid>total+0.005?'Overpaid':fully?'Paid':paid>0.005?(paid<deposit-0.005?'Deposit due':'Part paid'):deposit>0?'Deposit due':'Payment due';
  const due=Math.max(0,r2(total-paid)),depositOwed=Math.max(0,r2(deposit-paid));
  // The day the whole amount has to be in by.
  const dueDate=dueNow?bookedOn:deposit>0&&balanceDate?balanceDate:invoiceDue;
  const nextDue=fully||!(due>0)?null
    :depositOwed>0&&dueDate>=today?{kind:'deposit',amount:depositOwed,date:bookedOn}
    :{kind:paid>0.005?'balance':'full',amount:due,date:dueDate};
  return {total,paid,due,deposit,depositOwed,balanceDate,dueNow,dueDate,nextDue,fully,status,overpaid:Math.max(0,r2(paid-total))};
}
// The job with a payment added (or removed), and paidAt kept in step with whether it is now paid in full.
export function withPayments(job,payments,opts={}){
  const next={...job,payments};
  if(!payments.length)delete next.payments;
  const ps=paymentStatus({...next,paidAt:undefined},opts);
  if(ps.fully&&ps.total>0)next.paidAt=job.paidAt&&paymentStatus({...job},opts).fully?job.paidAt:new Date().toISOString();
  else delete next.paidAt;
  return next;
}
// ---------- Terms of hire ----------
export const TERMS_KINDS={hire:'Terms of Hire',install:'Installation Agreement'};
// The terms that apply to a job, with 17hats-style tokens filled in, e.g. [client name], [event date].
// signed = {name, at} when the client is signing: the client signature line then carries their name and the date.
export function jobTerms(job,company={},client={},signed=null){
  const kind=job.terms==='none'?null:job.terms==='install'?'install':'hire';
  const raw=kind?String(company[kind==='install'?'termsInstall':'termsHire']||'').trim():'';
  if(!kind||!raw)return null;
  const day=s=>s?new Date(String(s).slice(0,10)+'T12:00:00Z').toLocaleDateString('en-GB',{day:'numeric',month:'long',year:'numeric',timeZone:'UTC'}):'';
  const name=client.name||job.client||'', start=day(job.start), end=day(job.end);
  const tokens={'client name':name,'client company':client.company||name,'client address':String(client.address||'').replace(/\s*\n\s*/g,', '),'client email':client.email||'','client phone':client.phone||'',
    'company name':company.name||'HD Events','business name':company.name||'HD Events',
    'project name':job.title||'','event name':job.title||'','event date':start,'event end date':end||start,'event dates':end&&end!==start?start+' to '+end:start,'venue':job.venue||'',
    'quote number':quoteRef(job),'invoice number':job.invoiceNo||quoteRef(job),'reference':job.invoiceNo||quoteRef(job),
    'date signed':signed?day(signed.at):'','signed by':signed?signed.name:''};
  // 17hats writes some tokens as "[account] Company name" / "[project] Project name"; ours are "[client name]".
  const legacy={'[account] company name':tokens['company name'],'[project] project name':tokens['project name'],'[project] event date':tokens['event date'],'[project] venue':tokens['venue'],'[contact] name':tokens['client name'],'[client] name':tokens['client name'],'[contact] first name':String(tokens['client name']).split(' ')[0]};
  let text=raw;
  // A private client has no company: "[client name], [client company]" becomes just their name.
  if(!client.company)text=text.replace(/\s*[,(]\s*\[client company\]\)?/gi,'');
  for(const [k,v] of Object.entries(legacy))text=text.replace(new RegExp(k.replace(/[[\]]/g,'\\$&'),'gi'),()=>v);
  text=text.replace(/\[([a-z ]+)\]/gi,(m,k)=>{const v=tokens[k.trim().toLowerCase()];return v===undefined?m:v;});
  // The client's signature line ("For the Client: Name ____ Signature ____ Date ____"): their name goes in
  // straight away; once they sign online, "Signed electronically" and the date do too.
  text=text.replace(/^(\s*(?:For the Client|Client signature|Signed for the Client|Hirer)\b.*)$/gim,line=>{
    const fill=(label,v)=>{if(v)line=line.replace(new RegExp('('+label+'\\s*:?\\s*)_{3,}','i'),(m,l)=>l+v);};
    fill('Name',signed?signed.name:name);fill('Signature',signed?'Signed electronically':'');fill('Date',signed?day(signed.at):'');
    return line;
  });
  return {kind,title:String(company[kind==='install'?'termsInstallTitle':'termsHireTitle']||'').trim()||TERMS_KINDS[kind],text};
}
// Places in contract wording still waiting for the owner's own details, e.g. "[FILL IN: your full name]".
export function termsGaps(text){return String(text||'').match(/\[\s*fill in[^\]]*\]/gi)||[];}
// Shared with the browser: the owner page loads this file as a module and uses the same checks.
// Bank details for invoices, one per line. Uses the separate fields from Branding, or the older
// single free-text box if that's all there is. Empty string when nothing is set.
export function bankText(co={}){
  const sort=String(co.bankSortCode||'').replace(/\D/g,'');
  const lines=[
    co.bankAccountName&&'Account name: '+co.bankAccountName,
    co.bankName&&'Bank: '+co.bankName,
    sort&&'Sort code: '+(sort.length===6?sort.replace(/(\d\d)(\d\d)(\d\d)/,'$1-$2-$3'):co.bankSortCode),
    co.bankAccountNo&&'Account number: '+co.bankAccountNo,
    co.bankIban&&'IBAN: '+co.bankIban,
  ].filter(Boolean);
  return lines.length?lines.join('\n'):String(co.bankDetails||'').trim();
}
if (typeof window !== 'undefined') Object.assign(window, {invoiceFooter, lateFooterText, TRANSFER_STATUSES, hasWarehouses, jobWarehouse, stockAt, freeAt, crewNeeds, canDoRole, PHASES, MAIN_PHASES, jobPhases, movePhases, phasesOn, datesWithPhases, crewTimes, phaseWhen, crewTimesText, pickLines, numbersUsed, termsGaps, bankText, bounds, shortages, validate, STAGES, STAGE_LABELS, STAGE_BOOKING, stageOf, fingerprint, PLAN_STATUSES, DOC_KINDS, freeFor, outNow, pickItems, movementTotals, outstandingQty, setAside, allocated, allocatedTo, lineAmount, quoteSummary, quoteItemLines, CROSS_HIRE_STATUSES, jobCrossHires, hiredIn, nextQuoteNo, quoteRef, QUOTE_STYLES, nextInvoiceNo, packagePricing, cardFee, paymentStatus, PAYMENT_STATUSES, withPayments, TERMS_KINDS, jobTerms, QUOTE_SECTIONS, inventoryTotals, loadCheck, parseTable, importRows, loadItems, packVehicle, weightBand, planLoad, GENERATOR_SIZES, powerEstimate, SUPPLIER_TYPES, supplierGaps});
