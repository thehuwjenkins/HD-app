// Server-built pages: the crew portal and the one-off "move to tables" screen.
import {stageOf,jobPhases,crewTimes,phaseWhen,PHASES} from '../public/app/stock.js';
export function escapeText(s){return String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));}
const shell=(title,body)=>'<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>'+title+'</title><style>body{background:#050609;color:#f2f2f0;font:17px \"DM Sans\",Arial,sans-serif;max-width:760px;margin:3rem auto;padding:1rem}img{width:160px}article{background:#0c0d14;border:1px solid #ffffff1c;padding:1rem 1.5rem;margin:1rem 0;border-radius:12px}a{color:#8fc5ff}table{border-collapse:collapse;width:100%}td,th{padding:6px 10px;border-bottom:1px solid #2a3b54;text-align:left}button{font:inherit;background:#f2f2f0;color:#050609;border:0;border-radius:999px;padding:16px 28px;font-weight:700;cursor:pointer}.bad{color:#ffbb9f}.good{color:#9de4bf}</style></head><body><img alt="HD Events" src="/logo.png">'+body+'</body></html>';

// Crew see only the jobs assigned to them, and only these fields (no prices, notes or client details).
export function crewJobs(state,email){
  const ids=new Set(state.staff.filter(s=>String(s.email||'').trim().toLowerCase()===email).map(s=>String(s.id)));
  // On the job as its staff member, or by accepting a crew invite.
  const accepted=new Set((state.crewInvites||[]).filter(i=>ids.has(String(i.staffId))&&i.status==='Accepted').map(i=>String(i.jobId)));
  return state.jobs.filter(j=>ids.has(String(j.staffId))||accepted.has(String(j.id))).map(j=>({id:j.id,title:j.title,venue:j.venue,start:j.start,end:j.end,load:j.load,phases:j.phases,stage:stageOf(j),
    items:[...new Set((j.kit||[]).filter(k=>k.category!=='Labour / Crew').map(k=>k.item))]}));
}
const ukToday=()=>new Intl.DateTimeFormat('en-CA',{timeZone:'Europe/London'}).format(new Date()); // YYYY-MM-DD
const day=s=>/^\d{4}-\d\d-\d\d/.exec(s||'')?.[0]||'';
const fmt=(s,o)=>new Date(day(s)+'T00:00:00Z').toLocaleDateString('en-GB',{timeZone:'UTC',...o});
const time=s=>/T(\d\d:\d\d)$/.exec(s||'')?.[1]||'';
const STATUS={enquiry:['Provisional','prov'],quote:['Provisional','prov'],booked:['Confirmed','conf'],out:['Confirmed','conf'],returned:['Finished','done'],invoiced:['Finished','done']};
// Report damage, write a debrief and upload receipts / venue photos for a job.
function crewTools(j,reports){
  const mine=reports.filter(r=>r.jobId===j.id);
  const list=mine.length?'<ul class="mine">'+mine.map(r=>'<li><b>'+({damage:r.item?'Damage: '+escapeText(r.item):'Damage report',debrief:'Debrief',photo:escapeText(r.label)}[r.kind]||'')+'</b> · '+escapeText(new Date(r.at).toLocaleDateString('en-GB',{day:'numeric',month:'short'}))+(r.kind==='photo'?' · <a href="'+escapeText(r.url)+'" target="_blank" rel="noopener">view</a>':'')+(r.text?'<br>'+escapeText(r.text.slice(0,160))+(r.text.length>160?'…':''):'')+'</li>').join('')+'</ul>':'';
  const f=(action,inner,multi)=>'<form method="post" action="/api/crew/'+action+'"'+(multi?' enctype="multipart/form-data"':'')+'><input type="hidden" name="jobId" value="'+j.id+'">'+inner+'</form>';
  return '<details class="tools"><summary>Report damage, debrief and photos'+(mine.length?' ('+mine.length+' sent)':'')+'</summary>'
    +'<h3>Report damage</h3>'+f('damage','<label>What was damaged, and what happened? (list as many items as you need)<textarea name="text" rows="6" required placeholder="e.g. 2 x SM58: grilles dented when the mic stand fell. Both still work but rattle.&#10;1 x 10m XLR: connector pin bent at the stage box end, not working."></textarea></label><button>Save damage report</button>')
    +'<h3>Job debrief</h3>'+f('debrief','<label>Client feedback, problems on the day, and what to plan next time<textarea name="text" rows="4" required placeholder="e.g. Client was happy with the sound, but we needed two extra lights for the stage. One radio mic dropped out during the speeches (reported as damage)."></textarea></label><button>Save debrief</button>')
    +'<h3>Receipts and venue photos</h3>'+f('photo','<label>Receipts (choose as many as you like)<input type="file" name="receipts" accept="image/*" multiple></label><label>Venue photos (choose as many as you like)<input type="file" name="venue" accept="image/*" multiple></label><label>Note (optional)<input name="note" maxlength="300" placeholder="e.g. Fuel and parking receipts, or best shots of the stage"></label><button>Upload photos</button>',true)
    +(list?'<h3>What you have sent</h3>'+list:'')+'</details>';
}
// Call time, show start and load-out, then every phase if there's more to know.
function crewSchedule(j){
  const key=crewTimes(j),all=jobPhases(j),name=Object.fromEntries(PHASES);
  if(!all.length)return '';
  const row=(l,t)=>'<b>'+escapeText(l)+':</b> '+escapeText(t);
  const until=p=>!p.end||p.end===p.start?'':' – '+(p.end.slice(0,10)===p.start.slice(0,10)?p.end.slice(11):phaseWhen(p.end));
  return '<p class="sched">'+key.map(t=>row(t.label,phaseWhen(t.at))).join('<br>')+'</p><details class="tools"><summary>All times</summary><p>'+all.map(p=>row(name[p.type],phaseWhen(p.start)+until(p))).join('<br>')+'</p></details>';
}
function crewCard(j,reports=[]){
  const [label,cls]=STATUS[j.stage];
  const when=day(j.start)?fmt(j.start,{weekday:'long',day:'numeric',month:'long'})+(time(j.start)?' from '+time(j.start):''):'Date to be confirmed';
  const until=day(j.end)&&day(j.end)!==day(j.start)?'Until '+fmt(j.end,{weekday:'short',day:'numeric',month:'short'})+(time(j.end)?' '+time(j.end):''):(time(j.end)?'Until '+time(j.end):'');
  const box=day(j.start)?'<div class="date"><b>'+Number(day(j.start).slice(8))+'</b><span>'+fmt(j.start,{month:'short'})+'</span></div>':'<div class="date"><b>?</b></div>';
  const maps=j.venue?' · <a href="https://www.google.com/maps/search/?api=1&amp;query='+encodeURIComponent(j.venue)+'" target="_blank" rel="noopener">Map</a>':'';
  return '<article id="job-'+j.id+'">'+box+'<div class="body"><span class="status '+cls+'">'+label+'</span><h2>'+escapeText(j.title)+'</h2><p>'+escapeText(when)+(until?'<br>'+escapeText(until):'')+'</p>'+(j.venue?'<p>'+escapeText(j.venue)+maps+'</p>':'')+crewSchedule(j)+(j.load?'<p class="sched">'+escapeText(j.load)+'</p>':'')+crewTools(j,reports)+'</div></article>';
}
// Invitations waiting for a reply: job details, fee, and Accept / Decline.
function crewInvites(state,email){
  const ids=new Set(state.staff.filter(s=>String(s.email||'').trim().toLowerCase()===email).map(s=>String(s.id)));
  const open=(state.crewInvites||[]).filter(i=>ids.has(String(i.staffId))&&i.status==='Invited');
  if(!open.length)return '';
  const money=n=>'£'+(Number(n)||0).toLocaleString('en-GB',{minimumFractionDigits:2,maximumFractionDigits:2});
  return '<h2 class="inv-h">Invitations</h2>'+open.map(i=>{
    const j=state.jobs.find(x=>String(x.id)===String(i.jobId));if(!j)return '';
    const when=day(j.start)?fmt(j.start,{weekday:'long',day:'numeric',month:'long'})+(time(j.start)?' from '+time(j.start):''):'Date to be confirmed';
    const f=(answer,label,cls)=>'<form method="post" action="/api/crew/invite"><input type="hidden" name="inviteId" value="'+escapeText(i.id)+'"><input type="hidden" name="answer" value="'+answer+'"><button class="'+cls+'">'+label+'</button></form>';
    return '<article class="invite"><div class="body"><span class="status prov">Invitation</span><h2>'+escapeText(j.title)+'</h2><p>'+escapeText(when)+'</p>'+(j.venue?'<p>'+escapeText(j.venue)+'</p>':'')+crewSchedule(j)+(j.load?'<p class="sched">'+escapeText(j.load)+'</p>':'')
      +(i.role?'<p><b>Role:</b> '+escapeText(i.role)+'</p>':'')
      +(i.requirements?'<p><b>What we need:</b> '+escapeText(i.requirements)+'</p>':'')+'<p><b>Fee for the whole job:</b> '+money(i.fee)+'</p><div class="answer">'+f('accept','Accept job','yes')+f('decline','Decline','no')+'</div></div></article>';
  }).join('');
}
export function crewPage(state,email,today=ukToday(),msg=''){
  const reports=(state.jobReports||[]).filter(r=>r.by===email);
  const card=j=>crewCard(j,reports);
  const mine=crewJobs(state,email).sort((a,b)=>(a.start||'9999').localeCompare(b.start||'9999'));
  const name=state.staff.find(s=>String(s.email||'').trim().toLowerCase()===email)?.name;
  const upcoming=mine.filter(j=>!day(j.start)||(day(j.end)||day(j.start))>=today);
  const past=mine.filter(j=>!upcoming.includes(j)).reverse().slice(0,10);
  return crewShell('<h1>'+(name?'Hi '+escapeText(name.split(' ')[0]):'Your jobs')+'</h1><p class="lead">Your upcoming jobs with HD Events.</p>'
    +(msg?'<p class="msg" role="status">'+escapeText(msg.slice(0,200))+'</p>':'')
    +crewInvites(state,email)
    +(upcoming.map(card).join('')||'<p class="none">No upcoming jobs assigned to you.</p>')
    +(past.length?'<details><summary>Recent jobs ('+past.length+')</summary>'+past.map(card).join('')+'</details>':'')
    +'<p class="foot">Questions about a job? Contact Huw. · <a href="/cdn-cgi/access/logout">Sign out</a></p>');
}
const crewShell=body=>'<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>HD Events · My jobs</title><style>'
  +':root{--bg:#f2f4f8;--card:#fff;--line:#dbe1ea;--text:#111827;--muted:#556070;--accent:#00777f;color-scheme:light}*{box-sizing:border-box}body{background:var(--bg);color:var(--text);font:16px/1.5 \"DM Sans\",Arial,sans-serif;margin:0 auto;max-width:640px;padding:16px}'
  +'header{background:#0f1630;margin:-16px -16px 0;padding:14px 16px}header img{height:44px;width:auto;display:block}h1{font-size:24px;margin:18px 0 2px}.lead{color:var(--muted);margin:0 0 16px}a{color:var(--accent)}'
  +'article{display:flex;gap:14px;background:var(--card);border:1px solid var(--line);border-radius:14px;padding:14px;margin:10px 0}.date{flex:0 0 52px;text-align:center;background:#e3f6f7;border:1px solid #9fd8dc;border-radius:10px;padding:8px 0;align-self:flex-start;line-height:1.1}.date b{display:block;font-size:22px}.date span{font-size:11px;color:var(--muted);text-transform:uppercase}'
  +'.body{min-width:0}.body h2{font-size:18px;margin:4px 0}.body p{margin:4px 0;color:#2f3a4b}.sched{background:#f6f8fb;border:1px solid var(--line);border-radius:8px;padding:8px 10px;white-space:pre-wrap}'
  +'.status{font-size:12px;font-weight:700;border-radius:20px;padding:2px 9px}.conf{background:#e1f4ea;color:#0f6138}.prov{background:#efe8ff;color:#5521b5}.done{background:#e9eef5;color:var(--muted)}'
  +'details{margin-top:18px}summary{cursor:pointer;color:var(--muted);padding:8px 0}'
  +'.tools{margin-top:10px;border-top:1px solid var(--line);padding-top:4px}.tools summary{color:var(--accent);font-weight:700}.tools h3{font-size:15px;margin:14px 0 6px}'
  +'.tools form{display:flex;flex-direction:column;gap:8px}.tools label{display:flex;flex-direction:column;gap:4px;font-size:14px;color:#2f3a4b}.tools label.inline{flex-direction:row;align-items:center;gap:8px;font-size:16px}'
  +'.tools select,.tools textarea,.tools input:not([type=radio]):not([type=hidden]){font:inherit;padding:12px;border:1px solid #b4bfce;border-radius:12px;background:#fff;color:#111827;width:100%}'
  +'.tools fieldset{border:0;padding:0;margin:0;display:flex;gap:18px;flex-wrap:wrap}.tools legend{font-size:14px;color:#2f3a4b;margin-bottom:4px}.tools input[type=radio]{width:20px;height:20px;accent-color:#6d35e8}'
  +'.tools button{font:600 16px inherit;min-height:48px;border:0;border-radius:30px;color:#fff;background:linear-gradient(120deg,#00808c,#2f6fd0,#6d35e8);cursor:pointer}'
  +'.inv-h{font-size:18px;margin:18px 0 0}.invite{border-color:#cfc2f7;background:linear-gradient(120deg,#f4fbfb,#f6f1ff)}.answer{display:flex;gap:10px;margin-top:8px}.answer form{flex:1}.answer button{width:100%;font:600 16px inherit;min-height:48px;border-radius:30px;cursor:pointer}.answer .yes{border:0;color:#fff;background:linear-gradient(120deg,#00808c,#2f6fd0,#6d35e8)}.answer .no{background:#fff;border:1px solid #b4bfce;color:#111827}'
  +'.mine{padding-left:18px;font-size:14px}.mine li{margin:6px 0}.msg{background:#e1f4ea;color:#0f6138;border-radius:12px;padding:12px 14px;font-weight:600}'
  +'.none{background:var(--card);border-radius:14px;padding:20px;text-align:center;color:var(--muted)}.foot{color:var(--muted);font-size:14px;margin-top:24px}'
  +'</style><link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=DM+Sans:wght@300;400;500;700&display=swap"></head><body><header><img alt="HD Events" src="/logo.png"></header>'+body+'</body></html>';

const NAMES={jobs:'Jobs',inventory:'Equipment',staff:'Staff',clients:'Contacts',tasks:'Tasks',projects:'Projects',packages:'Packages',crewInvites:'Crew invitations',crossHires:'Cross-hires',quotes:'Quotes',plans:'Event plans',jobReports:'Crew reports',jobTemplates:'Job templates',shows:'Show designs'};
export function upgradePage(counts,ready){
  const rows=Object.entries(counts).map(([k,n])=>'<tr><td>'+NAMES[k]+'</td><td id="b-'+k+'">'+n+'</td><td id="a-'+k+'">–</td></tr>').join('');
  return shell('HD Events HQ · Storage upgrade',`<h1>One-off storage upgrade</h1>
<p>HD Events HQ now stores each job, item and contact as its own record, instead of one large saved file.
This removes the size limit and means each change saves only what changed.</p>
<p>The upgrade copies your records across, then checks every one. Before it starts it takes a verified cloud backup,
and your current saved data is kept exactly as it is. Nothing is deleted.</p>
<table><tr><th>Records</th><th>Now</th><th>After upgrade</th></tr>${rows}</table>
${ready?'<p><button id="go">Upgrade now</button></p>':'<p class="bad">Backups must be switched on first (Phase 1 setup), because the upgrade starts with a safety backup.</p>'}
<p id="msg" role="status"></p>
<script>
document.getElementById('go')?.addEventListener('click',async e=>{
  e.target.disabled=true;const msg=document.getElementById('msg');msg.textContent='Copying and checking records…';
  const res=await fetch('/api/migrate',{method:'POST',headers:{'Content-Type':'application/json'},body:'{}'});
  const r=await res.json().catch(()=>({ok:false,error:res.statusText}));
  if(r.after)for(const[k,n]of Object.entries(r.after))document.getElementById('a-'+k).textContent=n;
  if(r.ok){msg.className='good';msg.innerHTML='Done. Every record matched. Safety backup: '+r.backup+(r.moved.length?'. Images moved to file storage: '+r.moved.length:'')+'. <a href="/">Open HD Events HQ</a>';}
  else{msg.className='bad';msg.textContent='Upgrade stopped, nothing was switched over: '+r.error;e.target.disabled=false;}
});
</script>`);
}
