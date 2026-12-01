// AI image generation for the event planner (moodboard visuals and poster artwork),
// using Cloudflare Workers AI on the same Cloudflare account. No separate API key.
// Images go straight into file storage; only their /files/... address is kept in the plan.
import {storeFile} from './files.js';
import {FIXTURE_TYPES,LIGHT_POSITIONS,cleanLighting,DESKS,DESK_COLOURS,cleanMixer} from '../public/app/showfile.js';

const DEFAULT_MODEL='@cf/black-forest-labs/flux-1-schnell';
export const MAX_PROMPT=1500;

export async function generateImage(env,prompt){
  if(!env.AI)throw Object.assign(Error('AI images are not switched on yet. See "AI images" in docs/DEPLOY.md.'),{status:503});
  prompt=String(prompt||'').trim();
  if(prompt.length<3)throw Object.assign(Error('Describe the image you want.'),{status:400});
  if(prompt.length>MAX_PROMPT)throw Object.assign(Error('Please keep the description under '+MAX_PROMPT+' characters.'),{status:400});
  let out;
  try{out=await env.AI.run(env.AI_IMAGE_MODEL||DEFAULT_MODEL,{prompt,steps:8});}
  catch(e){throw Object.assign(Error('The image service could not make that image: '+String(e?.message||e).slice(0,200)),{status:502});}
  const b64=typeof out?.image==='string'?out.image:null;
  if(!b64)throw Object.assign(Error('The image service returned no image. Try a different description.'),{status:502});
  const bytes=Uint8Array.from(atob(b64),c=>c.charCodeAt(0));
  const type=bytes[0]===0x89?'image/png':'image/jpeg';
  return storeFile(env,'creative',type,bytes.buffer);
}

// ---------- Show designer assistant ----------
// Answers questions about a lighting rig or a mixing desk setup, and can build or change the design.
// Uses a Workers AI text model; set AI_TEXT_MODEL under [vars] to try another one.
const DEFAULT_TEXT_MODEL='@cf/meta/llama-3.3-70b-instruct-fp8-fast';
export const MAX_QUESTION=2000;

const LIGHTING_GUIDE=`You help an events production company design simple lighting shows for QLC+.
A lighting design is JSON: {"fixtures":[...],"scenes":[...],"chases":[...]}.
- fixture: {"id":int,"name":str,"type":one of ${Object.keys(FIXTURE_TYPES).join('|')},"universe":1-16,"address":1-512,"position":one of ${LIGHT_POSITIONS.join('|')},"x":0-100 (stage left to right as seen from the audience),"y":0-100 (0 = top of the rig, 100 = stage floor)}.
  Fixture types: ${Object.entries(FIXTURE_TYPES).filter(([k])=>k!=='custom').map(([k,t])=>k+' = '+t.label+' ['+t.channels.join(', ')+']').join('; ')}.
  Give each fixture its own DMX addresses, one after another without overlapping (address + channel count).
- scene (a look): {"id":int,"name":str,"looks":{"<fixture id>":{"dim":0-100,"colour":"#rrggbb","strobe":0-100,"pan":-100..100 (left/right),"tilt":0-100 (0 up, 50 straight, 100 down)}}}. Fixtures missing from looks are off.
- chase: {"id":int,"name":str,"steps":[{"scene":scene id,"fade":ms,"hold":ms}]}. Steps loop.`;
const MIXER_GUIDE=`You help an events production company fill in show sheets for mixing desks.
A show sheet is JSON: {"desk":one of ${Object.keys(DESKS).join('|')},"channels":[...],"outputs":[...],"matrices":[...],"groups":[...]}.
- channel (input): {"name":str (max 12 characters is safest on desks),"mic":str (mic or DI, e.g. "SM58", "Active DI"),"stand":str (e.g. "Short boom", "Tall boom", "Clip"),"phantom":bool (48V, true for condensers and active DI boxes),"source":str (e.g. "Stagebox 1", "Local 1"),"colour":one of ${Object.keys(DESK_COLOURS).join('|')},"group":str (e.g. Drums, Vocals),"notes":str}.
- output (aux / mix sends: monitor wedges, IEMs, FX sends, PA feeds): {"name":str,"feeds":str (what it feeds, e.g. "Wedge DS centre", "IEM drummer", "Reverb FX"),"notes":str}. Usually 16.
- matrix: {"name":str,"feeds":str (e.g. "Delay towers", "Front fills", "Record feed"),"notes":str}. Usually 6.
- group (subgroups / buses): {"name":str,"feeds":str (what goes into it, e.g. "Drums 1-10"),"notes":str}. Usually 8.
Number channels from 1 in order; leave unused slots out. Use sensible colour coding by group (e.g. drums red, bass/guitars green or yellow, keys purple, vocals blue, playback white).`;

function parseReply(raw){
  if(raw&&typeof raw==='object')return raw;
  const s=String(raw||'').trim();
  try{return JSON.parse(s);}catch{}
  const a=s.indexOf('{'),b=s.lastIndexOf('}');
  if(a>=0&&b>a){try{return JSON.parse(s.slice(a,b+1));}catch{}}
  return {reply:s};
}

// kind: 'lighting' | 'mixer'. design: the current design (sent so the AI can explain or change it).
export async function showAssistant(env,{kind,prompt,design}){
  if(!env.AI)throw Object.assign(Error('The AI helper is not switched on yet. See "AI" in docs/DEPLOY.md.'),{status:503});
  if(kind!=='lighting'&&kind!=='mixer')throw Object.assign(Error('Unknown design type'),{status:400});
  prompt=String(prompt||'').trim();
  if(prompt.length<2)throw Object.assign(Error('Type a question or what you want built.'),{status:400});
  if(prompt.length>MAX_QUESTION)throw Object.assign(Error('Please keep it under '+MAX_QUESTION+' characters.'),{status:400});
  const lighting=kind==='lighting';
  const current=lighting?cleanLighting(design):cleanMixer(design);
  const system=(lighting?LIGHTING_GUIDE:MIXER_GUIDE)+`
Reply with one JSON object only, no other text: {"reply":"your answer in plain British English, short and practical","design":null or the COMPLETE new design}.
Only include "design" when the user asks you to build, add, change or remove something; otherwise set it to null and just explain.
When you change a design, keep everything the user did not ask to change, including ids.`;
  const messages=[{role:'system',content:system},{role:'user',content:'Current design:\n'+JSON.stringify(current)+'\n\nRequest: '+prompt}];
  let out;
  try{out=await env.AI.run(env.AI_TEXT_MODEL||DEFAULT_TEXT_MODEL,{messages,max_tokens:4096,temperature:0.3});}
  catch(e){throw Object.assign(Error('The AI service could not answer: '+String(e?.message||e).slice(0,200)),{status:502});}
  const r=parseReply(out?.response??out?.result?.response??'');
  const reply=String(r.reply||'').slice(0,4000)||(r.design?'Here is the updated design.':'');
  if(!reply&&!r.design)throw Object.assign(Error('The AI returned an empty answer. Try asking a different way.'),{status:502});
  let next=null;
  if(r.design&&typeof r.design==='object')next=lighting?cleanLighting(r.design):cleanMixer({desk:current.desk,...r.design});
  return {reply,design:next};
}
