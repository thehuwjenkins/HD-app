import {staffEmail} from './access.js';
import {applyChanges,undoTo,replaceAll,isMigrated,loadState,currentState,legacyState} from './store.js';
import {listAudit,restoreBackup,runBackup,listBackups,status,counts,BACKUP_KEY,alert} from './safety.js';
import {storeFile,serveFile,MAX_FILE} from './files.js';
import {migrate} from './migrate.js';
import {generateImage,showAssistant} from './ai.js';
import {crewPage,upgradePage} from './pages.js';
import {whoIs,describe,visibleState,prepareChanges,checkAccessSetting} from './roles.js';
import {syncAccess,accessStatus} from './accesssync.js';
import {handleCrew} from './crew.js';
import {handleClientLink} from './clientlink.js';
import {stripeReady,checkPendingPayments} from './payments.js';
import {handlePublicEvents} from './publicevents.js';
import {handleSignup,signupCount,listSignups,deleteSignups,LISTS} from './signups.js';
import {handleEnquiry} from './enquiries.js';
import {connectRedirect,finishConnect,googleStatus,disconnect,saveToDrive,eventFolderLink,offsiteBackup,offsiteStatus,REF as DRIVE_REF} from './google.js';
import {submitSitemap,sitemapStatus} from './searchconsole.js';
import {sendMail,syncReplies,mailSummary,jobMail,jobThread,otherThreads,attachThread,googleTest} from './gmail.js';
import {viewSummary,jobViews} from './tracking.js';
import {syncCalendar} from './calendar.js';
import {STATIC} from './static.gen.js';
// App code, styles and logo bundled into the worker (see tools/bundle-static.mjs).
function bundled(path){
  const f=Object.hasOwn(STATIC,path)?STATIC[path]:null;
  if(!f)return reply('Not found',404);
  return reply(Uint8Array.from(atob(f.b64),c=>c.charCodeAt(0)),200,f.type,{'cache-control':'private, no-cache'});
}
import template from './owner.html';

const headers={'cache-control':'private, no-store','x-content-type-options':'nosniff','referrer-policy':'no-referrer','x-frame-options':'DENY','strict-transport-security':'max-age=31536000',
  // The owner page uses inline event handlers, so script-src is left open; these directives block framing, plugins, <base> hijacking and off-site form posts.
  'content-security-policy':"frame-ancestors 'none'; base-uri 'none'; object-src 'none'; form-action 'self'"};
function reply(body,status=200,type='text/plain;charset=utf-8',extra={}){return new Response(body,{status,headers:{...headers,'content-type':type,...extra}});}
const json=(value,status=200)=>reply(JSON.stringify(value),status,'application/json');
const html=body=>reply(body,200,'text/html;charset=utf-8');

// Writes must come from someone allowed to make them, from this site.
function writeCheck(req,url,allowed,type='application/json'){
  if(!allowed||req.headers.get('origin')!==url.origin)return reply('Forbidden',403);
  if(type&&!req.headers.get('content-type')?.startsWith(type))return reply(type==='image/'?'Image required':'JSON required',415);
  return null;
}
async function readJson(req,limit){
  const raw=await req.text();
  if(new TextEncoder().encode(raw).length>limit)throw Object.assign(Error('Too much data in one save. Export a backup and contact support.'),{status:413});
  try{return JSON.parse(raw);}catch{throw Object.assign(Error('Invalid JSON'),{status:400});}
}
// Turns thrown errors with a status (conflicts, validation, size) into replies.
async function guarded(fn){
  try{return await fn();}
  catch(e){if(e?.status)return reply(e.message,e.status);throw e;}
}

async function api(req,env,url,email,owner){
  const path=url.pathname,method=req.method;
  const migrated=await isMigrated(env);
  // Crew reports from the "My jobs" page (damage, debrief, photos): checked against the jobs each person is assigned to.
  if(path.startsWith('/api/crew/')){
    if(!migrated)return reply('Not ready',409);
    return guarded(()=>handleCrew(req,env,url,email));
  }
  // Team members may use the data API within their areas; everything else here is the owner's.
  let who={kind:owner?'owner':'none'};
  if(!owner&&migrated)who=whoIs(env,email,(await loadState(env)).state);
  const member=who.kind==='member';
  if(!owner&&!member)return reply('Forbidden',403);
  if(member&&!['/api/changes','/api/activity','/api/activity/job','/api/mail/thread','/api/mail/other','/api/files','/api/ai/image','/api/ai/show','/api/google/status','/api/google/save','/api/signups','/api/signups/delete'].includes(path))return reply('Forbidden',403);

  if(method==='POST'&&path==='/api/migrate'){
    const denied=writeCheck(req,url,owner);if(denied)return denied;
    const r=await migrate(env,email);
    return json(r,r.ok?200:r.status||500);
  }
  if(!migrated)return reply('Storage upgrade needed. Reload the page.',409);

  if(method==='POST'&&path==='/api/changes'){
    const denied=writeCheck(req,url,true);if(denied)return denied;
    return guarded(async()=>{
      let {changes}=await readJson(req,4_000_000);
      if(!Array.isArray(changes))return reply('Invalid change list',422);
      if(member)changes=prepareChanges(changes,(await loadState(env)).state,who);
      for(const ch of changes)if(ch?.collection==='settings'&&ch.id==='access'&&ch.op==='put'){
        try{checkAccessSetting(ch.data,env.OWNER_EMAIL);}catch(e){return reply(e.message,422);}
      }
      const r=await applyChanges(env,email,changes);
      // Adding or removing crew or team members updates who can sign in.
      let access;
      if(changes.some(ch=>ch.collection==='staff'||(ch.collection==='settings'&&ch.id==='access')))access=await syncAccess(env,(await loadState(env)).state);
      return json({versions:r.versions,access,numbers:r.numbers,renumbered:r.renumbered});
    });
  }
  if(method==='PUT'&&path==='/api/workspace')return reply('HD Events HQ has been updated. Reload the page; your last change was not saved.',410);
  if(method==='POST'&&path==='/api/files'){
    const type=req.headers.get('content-type')||'';
    const denied=writeCheck(req,url,true,'');if(denied)return denied;
    if(Number(req.headers.get('content-length'))>MAX_FILE)return reply('Files must be under 25 MB.',413);
    return guarded(async()=>json({url:await storeFile(env,url.searchParams.get('kind')||'',type.split(';')[0].trim(),await req.arrayBuffer())}));
  }

  if(method==='POST'&&path==='/api/ai/image'){
    const denied=writeCheck(req,url,owner||who.sections?.includes('planner'));if(denied)return denied;
    return guarded(async()=>{const {prompt}=await readJson(req,10_000);return json({url:await generateImage(env,prompt)});});
  }
  // Show designer AI helper: the owner and team members with Jobs.
  if(method==='POST'&&path==='/api/ai/show'){
    const denied=writeCheck(req,url,owner||who.sections?.includes('jobs'));if(denied)return denied;
    return guarded(async()=>json(await showAssistant(env,await readJson(req,400_000))));
  }
  // Google Drive: the owner connects; the owner and team members with the planner or jobs save event documents.
  if(path.startsWith('/api/google/'))return guarded(async()=>{
    if(method==='GET'&&path==='/api/google/connect'&&owner)return connectRedirect(env,url);
    if(method==='GET'&&path==='/api/google/callback'&&owner)return finishConnect(req,env,url,email);
    if(method==='GET'&&path==='/api/google/status'){
      const ref=url.searchParams.get('ref')||'';
      return json({...await googleStatus(env),sitemap:owner?await sitemapStatus(env):undefined,folderLink:DRIVE_REF.test(ref)?await eventFolderLink(env,ref):''});
    }
    if(method==='POST'&&path==='/api/google/test'){
      const denied=writeCheck(req,url,owner);if(denied)return denied;
      const {state}=await loadState(env);
      return json({results:await googleTest(env,state.company?.sendFrom||'')});
    }
    if(method==='POST'&&path==='/api/google/sitemap'){
      const denied=writeCheck(req,url,owner);if(denied)return denied;
      return json(await submitSitemap(env,{force:true}));
    }
    if(method==='POST'&&path==='/api/google/disconnect'){
      const denied=writeCheck(req,url,owner);if(denied)return denied;
      await disconnect(env);return json({ok:true});
    }
    if(method==='POST'&&path==='/api/google/save'){
      const item=await readJson(req,3_500_000);
      const r0=String(item?.ref||''),area=r0.startsWith('job:')?'jobs':r0.startsWith('show:')?'shows':'plans';
      const denied=writeCheck(req,url,owner||(member&&(who.write.has(area)||(area!=='shows'&&who.write.has('plans')))));if(denied)return denied;
      return json(await saveToDrive(env,item));
    }
    return reply('Not found',404);
  });
  // Public sign-ups (register interest): the owner and team members with the Events.
  if(path==='/api/signups'||path==='/api/signups/delete'){
    if(!owner&&!who.sections?.includes('planner'))return reply('Forbidden',403);
    if(method==='GET'){const list=url.searchParams.get('list')||'';return Object.hasOwn(LISTS,list)?json({list,name:LISTS[list],signups:await listSignups(env,list)}):reply('Unknown list',404);}
    const denied=writeCheck(req,url,owner);if(denied)return denied;
    return guarded(async()=>json({deleted:await deleteSignups(env,(await readJson(req,100_000)).ids)}));
  }
  // Who opened their quote or invoice, and the emails sent and received for each job.
  if(method==='GET'&&(path==='/api/activity'||path==='/api/activity/job')){
    if(!owner&&!who.sections?.includes('jobs'))return reply('Forbidden',403);
    if(path==='/api/activity')return json({views:await viewSummary(env),mail:await mailSummary(env),google:await googleStatus(env).catch(()=>({}))});
    const id=url.searchParams.get('id')||'';
    if(!/^\d{1,20}$/.test(id))return reply('Unknown job',400);
    return json({views:await jobViews(env,id),mail:await jobMail(env,id)});
  }
  // The whole email conversation on one job, for the job's Email tab.
  if(method==='GET'&&(path==='/api/mail/thread'||path==='/api/mail/other')){
    if(!owner&&!who.sections?.includes('jobs'))return reply('Forbidden',403);
    const id=url.searchParams.get('id')||'';
    if(!/^\d{1,20}$/.test(id))return reply('Unknown job',400);
    return guarded(async()=>{
      const {state}=await loadState(env);
      const j=state.jobs.find(x=>String(x.id)===id),c=j&&state.clients.find(x=>String(x.id)===String(j.clientId));
      if(path==='/api/mail/other')return j?json(await otherThreads(env,j,state.jobs,c?.email||'')):reply('Unknown job',404);
      return json(await jobThread(env,id,j));
    });
  }
  // "This is about this job": put one of the client's other conversations on the job.
  if(method==='POST'&&path==='/api/mail/attach'){
    const denied=writeCheck(req,url,owner);if(denied)return denied;
    return guarded(async()=>{
      const b=await readJson(req,10_000),{state}=await loadState(env);
      const j=state.jobs.find(x=>String(x.id)===String(b.jobId));
      return j?json(await attachThread(env,j,b.threadId,state.jobs)):reply('Unknown job',404);
    });
  }
  // Send an email from the owner's Google Workspace address (quotes, invoices, reminders).
  if(method==='POST'&&path==='/api/mail/send'){
    const denied=writeCheck(req,url,owner);if(denied)return denied;
    return guarded(async()=>{
      const b=await readJson(req,100_000);
      const jobId=/^\d{1,20}$/.test(String(b.jobId??''))?String(b.jobId):null;
      const kind=['quote','invoice','reminder','other'].includes(b.kind)?b.kind:'other';
      const {state}=await loadState(env);
      const r=await sendMail(env,{jobId,kind,to:b.to,subject:b.subject,text:b.body,thread:kind==='reminder'||(b.thread===true&&jobId!=null),fromName:state.company?.name||'HD Events',from:state.company?.sendFrom||'',by:email});
      return json(r);
    });
  }
  if(method==='POST'&&path==='/api/mail/check'){
    const denied=writeCheck(req,url,owner);if(denied)return denied;
    return guarded(async()=>json(await syncReplies(env)));
  }
  if(method==='POST'&&path==='/api/calendar/sync'){
    const denied=writeCheck(req,url,owner);if(denied)return denied;
    return guarded(async()=>json(await syncCalendar(env,{force:true})));
  }
  // Card payments: whether Stripe is connected, and a manual check for payments not yet picked up.
  if(method==='GET'&&path==='/api/payments/status')return json({stripe:stripeReady(env)});
  if(method==='POST'&&path==='/api/payments/check'){
    const denied=writeCheck(req,url,owner);if(denied)return denied;
    return guarded(async()=>json({recorded:await checkPendingPayments(env)}));
  }
  if(method==='GET'&&path==='/api/access/status')return json(await accessStatus(env,(await loadState(env)).state));
  if(method==='POST'&&path==='/api/access/sync'){
    const denied=writeCheck(req,url,owner);if(denied)return denied;
    return json({access:await syncAccess(env,(await loadState(env)).state)});
  }
  if(path.startsWith('/api/safety/')){
    const route=method+' '+path.slice(12);
    if(route==='GET status')return json({...await status(env),offsite:await offsiteView(env)});
    if(route==='GET audit')return json(await listAudit(env,Number(url.searchParams.get('limit'))||200));
    if(route==='GET backups')return json(await listBackups(env));
    if(route==='GET download'){
      const key=url.searchParams.get('key')||'';
      if(!env.BACKUPS||!BACKUP_KEY.test(key))return reply('Not found',404);
      const obj=await env.BACKUPS.get(key);if(!obj)return reply('Not found',404);
      return new Response(obj.body,{headers:{...headers,'content-type':'application/json','content-disposition':'attachment; filename="HD_Events_HQ_'+key.replace('/','_')+'"'}});
    }
    if(method==='POST'){
      const denied=writeCheck(req,url,owner);if(denied)return denied;
      return guarded(async()=>{
        const body=await readJson(req,route==='POST import'?16_000_000:10_000);
        if(route==='POST undo'){const r=await undoTo(env,email,body.saveId);return json({saveId:r.saveId,records:r.versions.length});}
        if(route==='POST restore'){const r=await restoreBackup(env,email,body.backupKey);return r.status===200?json({saveId:r.saveId,records:r.versions.length}):reply(r.message,r.status);}
        if(route==='POST import'){
          if(!body.state||typeof body.state!=='object')return reply('Invalid backup',400);
          const r=await replaceAll(env,email,body.state,{imported:true});return json({saveId:r.saveId,records:r.versions.length});
        }
        if(route==='POST backup-now'){const r=await runBackup(env,{kind:'manual',by:email});return json(r,r.ok?200:500);}
        if(route==='POST offsite-now'){const r=await copyOffsite(env,{force:true});return json(r,r.ok?200:500);}
        return reply('Not found',404);
      });
    }
  }
  return reply('Not found',404);
}

// Off-site copy in Google Drive: the data weekly (Sundays, or straight away if the last copy is over 7 days old),
// and any uploaded files not yet copied, every night. Failures alert like a failed backup.
async function copyOffsite(env,{now=new Date(),force=false}={}){
  if(!env.BACKUPS||!(await googleStatus(env)).connected)return {ok:false,error:'Google Drive is not connected.'};
  const prev=await offsiteStatus(env);
  const age=prev?.dataFile?.at?(now-Date.parse(prev.dataFile.at))/86400000:Infinity;
  let text=null;
  if(force||now.getUTCDay()===0||age>7){
    const list=await listBackups(env),latest=list.find(b=>b.key.startsWith('daily/')||b.key.startsWith('manual/'));
    if(latest)text=await (await env.BACKUPS.get(latest.key))?.text()||null;
  }
  const r=await offsiteBackup(env,{text,day:now.toISOString().slice(0,10)});
  if(!r.ok)await alert(env,'HD Events HQ off-site copy to Google Drive FAILED: '+r.error);
  return r;
}
async function offsiteView(env){
  const o=await offsiteStatus(env).catch(()=>null);
  return o?{at:o.at,ok:o.ok,error:o.error||'',dataDay:o.dataFile?.day||'',dataAt:o.dataFile?.at||'',files:o.filesCopied||0,pending:o.pending||0,folder:o.folder||''}:null;
}

// The full app, with only the data this person may see.
function ownerPage({state,versions,numbers},who){
  const safe=JSON.stringify({state,versions,numbers,me:describe(who)}).replaceAll('<','\\u003c');
  // Map tile servers (OpenStreetMap) require a referrer; send only the site's origin, never the path.
  return reply(template.replace('/*BOOTSTRAP*/null',()=>safe),200,'text/html;charset=utf-8',{'referrer-policy':'strict-origin'});
}

export default {
async fetch(req,env){
  // Client quote links (/q/<token>) are public: Cloudflare Access bypasses /q, and the random token is the key.
  const path0=new URL(req.url).pathname;
  if(path0==='/q/logo.png'){const r=bundled('/logo-print.png');r.headers.set('cache-control','public, max-age=86400');return r;}
  // The website's Events page: events published from HQ, and their posters.
  if(path0==='/q/enquiry')return handleEnquiry(req,env);
  if(path0==='/q/signup')return handleSignup(req,env);
  if(path0==='/q/signup-count')return signupCount(req,env,new URL(req.url));
  if(path0==='/q/events.json'||path0.startsWith('/q/poster/'))return handlePublicEvents(req,env,new URL(req.url));
  if(path0.startsWith('/q/'))return handleClientLink(req,env,new URL(req.url));
  let email;
  try{email=await staffEmail(req,env);}
  catch(e){
    // The reason says which check failed (never any token contents), so sign-in problems can be diagnosed.
    console.error('sign-in check failed:',e?.message);
    return reply('HD Events HQ · Staff sign-in required.\n\nThe sign-in pass could not be checked: '+String(e?.message||'unknown').slice(0,120)+'.\nTry signing out at /cdn-cgi/access/logout and in again. If it keeps happening, send this message to Huw.',403);
  }
  const url=new URL(req.url),owner=email===env.OWNER_EMAIL.trim().toLowerCase(),path=url.pathname;

  if(path.startsWith('/api/'))return api(req,env,url,email,owner);
  if(req.method!=='GET')return reply('Not found',404);
  // App code, styles and the logo: any signed-in person may load them (they hold no business data).
  if(path.startsWith('/app/')||path==='/logo.png'||path==='/logo-print.png')return env.ASSETS?env.ASSETS.fetch(req):bundled(path);
  if(path.startsWith('/files/'))return serveFile(env,path);
  if(path!=='/')return reply('Not found',404);

  if(owner){
    if(!await isMigrated(env)){
      const legacy=await legacyState(env);
      if(!legacy)return reply('Workspace setup is incomplete',503);
      return html(upgradePage(counts(legacy.state),!!env.BACKUPS&&!!env.FILES));
    }
    return ownerPage(await loadState(env),{kind:'owner',email});
  }
  if(await isMigrated(env)){
    const full=await loadState(env),who=whoIs(env,email,full.state);
    if(who.kind==='member')return ownerPage({...visibleState(full.state,full.versions,who),numbers:full.numbers},who);
  }
  const state=await currentState(env);
  if(!state)return reply('Workspace setup is incomplete',503);
  if(!state.staff.some(s=>String(s.email||'').trim().toLowerCase()===email))return reply('This email has not been invited to HD Events HQ. Ask Huw to add you.',403);
  // 'same-origin' referrer policy: the crew page's forms post back here and must carry their origin.
  return reply(crewPage(state,email,undefined,url.searchParams.get('msg')||''),200,'text/html;charset=utf-8',{'referrer-policy':'same-origin'});
},
// Daily backup, set by the cron trigger in wrangler.toml; then the off-site copy in Google Drive.
async scheduled(event,env,ctx){
  // Every 10 minutes: replies on HQ's email threads, and booked jobs onto Google Calendar, and the website's sitemap to Google if it changed.
  if(event.cron&&event.cron!=='17 2 * * *'){
    ctx.waitUntil(syncReplies(env).catch(e=>console.error('mail sync:',e?.message)));
    ctx.waitUntil(syncCalendar(env).catch(e=>console.error('calendar sync:',e?.message)));
    ctx.waitUntil(submitSitemap(env).catch(e=>console.error('sitemap:',e?.message)));
    return;
  }
  ctx.waitUntil(runBackup(env,{kind:'daily',now:new Date(event.scheduledTime)}).then(r=>r.ok&&copyOffsite(env,{now:new Date(event.scheduledTime)})).catch(()=>{}));
  // Nightly check that the Cloudflare sign-in list still matches Staff and People & access.
  ctx.waitUntil((async()=>{if(await isMigrated(env))await syncAccess(env,(await loadState(env)).state);})().catch(()=>{}));
  // Card payments whose client closed the tab before coming back to the invoice link.
  ctx.waitUntil(checkPendingPayments(env).catch(()=>{}));
}
};
