'use strict'
async function aggregate(files,progress=()=>{},includePrompts=false){
const names=['Claude Code','Codex','Gemini CLI'],seen=new Map(),checks={repeats:0,bad:0},out=names.map(name=>({name,count:0,tot:[0,0,0,0],hours:Array(24).fill(0),days:{}}))
const num=n=>Number.isSafeInteger(n)&&n>0&&n<1e12?n:0,pad=n=>String(n).padStart(2,'0')
const now=new Date(),day=d=>[d.getFullYear(),pad(d.getMonth()+1),pad(d.getDate())].join('-')
let sourceKey='',modelName=''
const sessions=out.map(()=>new Set()),models=out.map(()=>new Map())
function safeModel(s){
 if(typeof s!=='string')return ''
 const id=s.trim().toLowerCase()
 return /^(?:claude-|gpt-|codex-|o[134](?:-|$)|gemini-)[a-z0-9._-]{0,60}$/.test(id)?id:''
}
function put(kind,id,t,fields){
 if(!id||typeof t!=='string'||!fields.some(Boolean))return
 const d=new Date(t)
 if(d.getFullYear()!==2026||d>now)return
 const k=JSON.stringify([kind,id]),prior=seen.get(k)
 if(prior){checks.repeats++;if(!prior.model)prior.model=modelName;if(!kind)prior.fields=fields.map((n,i)=>Math.max(n,prior.fields[i]));return}
 seen.set(k,{session:sourceKey,model:modelName,kind,date:day(d),hour:d.getHours(),fields})
}
// Optional local analysis. Keep only one short, repeated line in the result.
const promptSeen=new Set(),phrases=new Map(),promptDays=new Map()
let promptCount=0,eligible=0,words=0
function promptEvent(kind,id,stamp,content){
 if(!includePrompts||typeof stamp!=='string')return
 const date=new Date(stamp)
 if(date.getFullYear()!==2026||date>now)return
 let message=typeof content==='string'?content:Array.isArray(content)?content.filter(c=>c&&['text','input_text',undefined].includes(c.type)&&typeof c.text==='string').map(c=>c.text).join('\n'):content?.text
 if(typeof message!=='string')return
 message=message.trim()
 if(!message||/^(?:<|# (?:AGENTS\.md|Instructions for)|\[Request interrupted|This session is being continued|Caveat:|You are Codex,|# Files (?:mentioned|pasted) by the user:)/i.test(message))return
 const key=JSON.stringify([kind,id||stamp])
 if(promptSeen.has(key))return
 promptSeen.add(key);promptCount++
 const d=day(date)
 promptDays.set(d,1+(promptDays.get(d)||0))
 words+=message.split(/\s+/u).length
 if(message.length>80||!/^\p{L}[\p{L}\p{M} '’!?.,-]*$/u.test(message)||/[\p{L}]{24,}/u.test(message)||/\b(password|passcode|token|secret|key|private|credential|bearer|login|address|email|phone|otp|pin|replay)\b/i.test(message))return
 const normalized=message.replace(/\s+/gu,' ').replace(/[.!?,]+$/,'').trim().toLowerCase()
 if(!normalized||normalized.split(' ').length>14)return
 eligible++
 const hit=phrases.get(normalized)
 if(hit)hit.count++
 else phrases.set(normalized,{text:message,count:1})
}
function promptSummary(){
 let top=null,best=null
 for(const row of phrases.values())if(row.count>=2&&(!top||row.count>top.count))top=row
 for(const [date,n] of promptDays)if(!best||n>best.count)best={date,count:n}
 return {count:promptCount,words,eligible,top,best}
}
function gem(r,sid){
 if(includePrompts&&r?.type==='user')promptEvent(2,r.id,r.timestamp,r.content)
 if(r?.type!=='gemini'||!r.tokens)return
 sourceKey=sid;modelName=safeModel(r.model)
 const u=r.tokens,a=num(u.input),b=Math.min(a,num(u.cached)),o=num(u.output)+num(u.thoughts),tot=num(u.total)||a+o+num(u.tool)
 if(tot<o+b){checks.bad++;return}
 put(2,r.id||[sid,r.timestamp,tot],r.timestamp,[tot-o-b,b,0,o])
}
function code(id,t,u){
 const a=num(u.input_tokens),b=Math.min(a,num(u.cached_input_tokens))
 put(1,id,t,[a-b,b,0,num(u.output_tokens)])
}
async function read(file){
 sourceKey=file.webkitRelativePath||file.name;modelName=""
 let sid=sourceKey,fork=false,modern=false,prev=[0,0,0],legacy=[]
 let codexPrompts=[],hasUserEvents=false
 const parse=r=>{
  if(!r||typeof r!=='object')return
  const m=r.message,u=m?.usage,p=r.payload,t=r.timestamp
  if(includePrompts){
   if(r.type==='user'&&!r.isMeta&&!r.isSidechain&&!r.toolUseResult&&!r.isSynthetic&&m?.role==='user')promptEvent(0,r.uuid,t,m.content)
   if(r.type==='event_msg'&&p?.type==='user_message'){
    hasUserEvents=true
    promptEvent(1,p.id,t,p.message)
   }
   if(r.type==='response_item'&&p?.role==='user'&&!hasUserEvents)codexPrompts.push([1,p.id,t,p.content])
   if(r.type==='user'&&!m&&r.content)promptEvent(2,r.id,t,r.content)
  }
  if(r.type==='turn_context')modelName=safeModel(p?.model)
  if(r.type==='assistant'&&u&&m.model!=='<synthetic>'){
   if(!m.id&&!r.uuid){checks.bad++;return}
   sourceKey=r.sessionId||sourceKey;modelName=safeModel(m.model)
   put(0,[m.id||r.uuid,r.requestId||''],t,[num(u.input_tokens),num(u.cache_read_input_tokens),num(u.cache_creation_input_tokens),num(u.output_tokens)])
  }else if(r.type==='session_meta'&&p){sid=p.id||sid;sourceKey=sid;fork=!!p.forked_from_id}
  else if(r.type==='token_usage_record'&&p?.usage){modern=true;modelName=safeModel(p.model)||modelName;code(p.response_id||[sid,t,p.usage.total_tokens],t,p.usage)}
  else if(r.type==='event_msg'&&p?.type==='token_count'&&p.info?.total_token_usage){
   const a=p.info.total_token_usage,cur=[num(a.input_tokens),num(a.cached_input_tokens),num(a.output_tokens)],delta=cur.map((x,i)=>x-prev[i]);prev=cur
   if(delta.some(x=>x<0)){checks.bad++;return}
   if(delta.some(Boolean))legacy.push([modelName,[sid,cur],t,{input_tokens:delta[0],cached_input_tokens:delta[1],output_tokens:delta[2]}])
  }else if(Array.isArray(r.messages))r.messages.forEach(m=>gem(m,r.sessionId||sid))
  else gem(r,sid)
 }
 if(/\.json$/i.test(file.name)){
  if(file.size>100*1024*1024){checks.bad++;return}
  const obj=JSON.parse(await file.text())
  Array.isArray(obj)?obj.forEach(parse):parse(obj)
 }else{
  const reader=file.stream().pipeThrough(new TextDecoderStream()).getReader()
  let carry=''
  function row(s){if(!s.trim())return;try{parse(JSON.parse(s))}catch{checks.bad++}}
  for(;;){const {done,value}=await reader.read();if(done)break;const lines=(carry+value).split('\n');carry=lines.pop();lines.forEach(row)}
  row(carry)
 }
 if(!hasUserEvents&&!fork)for(const args of codexPrompts)promptEvent(...args)
 if(!modern&&!fork)legacy.forEach(([model,...r])=>{modelName=model;code(...r)})
 else if(!modern&&legacy.length)checks.bad++
}

 files=files.filter(f=>/\.jsonl?$/i.test(f.name))
 for(let i=0;i<files.length;i++){
  if(i%5===0)progress('Reading '+(i+1)+' of '+files.length+' files on this device…')
  try{await read(files[i])}catch{checks.bad++}
 }
 for(const {kind,date,hour,fields,session,model} of seen.values()){
   const s=out[kind],v=fields.reduce((x,y)=>x+y,0)
   sessions[kind].add(session)
   if(model)models[kind].set(model,(models[kind].get(model)||0)+v)
   s.count++;s.hours[hour]+=v;s.days[date]=(s.days[date]||0)+v;fields.forEach((n,i)=>s.tot[i]+=n)
 }
 out.forEach((s,i)=>{
  s.sessions=sessions[i].size
  s.models=Array.from(models[i]).sort((a,b)=>b[1]-a[1]).slice(0,8)
  s.days=Object.fromEntries(Object.entries(s.days).sort(([a],[b])=>a.localeCompare(b)))
 })
 return {...(includePrompts?{prompts:promptSummary()}:{}),year:2026,asof:day(now)+' '+pad(now.getHours())+':'+pad(now.getMinutes()),sources:out.filter(s=>s.count),checks}
}
if(typeof module!=='undefined')module.exports=aggregate
else self.onmessage=async event=>{
 try{postMessage({result:await aggregate(event.data.files,progress=>postMessage({progress}),event.data.includePrompts===true)})}
 catch{postMessage({failed:true})}
}
