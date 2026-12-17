#!/usr/bin/env node
'use strict'
const os=require('node:os'),fs=require('node:fs'),path=require('node:path')
const {Readable}=require('node:stream'),{execFile}=require('node:child_process')
const {createInterface}=require('node:readline'),aggregate=require('./reader.cjs')
const {join,basename}=path,home=os.homedir(),args=process.argv.slice(2)
const mcp=args.includes('--mcp')
const webIndex=args.findIndex(a=>a.startsWith('--web='))
let recipient,browser
if(webIndex>=0){
 try{
  if(!args.includes('replay'))throw Error()
  recipient=require('./web.cjs').receiver(args.splice(webIndex,1)[0].slice(6))
  const i=args.findIndex(a=>a.startsWith('--browser='))
  if(i>=0){
   browser=require('./web.cjs').macBrowsers.get(args.splice(i,1)[0].slice(10))
   if(!browser)throw Error()
  }
 }catch{console.error('Copy a fresh Replay command from the website.');process.exit(1)}
}
function files(){
 const found=new Map()
 function walk(dir,pattern,depth=0,sub=''){
  if(depth>10)return
  let entries
  try{
   if(fs.lstatSync(dir).isSymbolicLink())return
   entries=fs.readdirSync(dir,{withFileTypes:true})
  }catch{return}
  for(const e of entries){
   if(e.isSymbolicLink())continue
   const file=join(dir,e.name),name=sub+e.name
   if(e.isDirectory()){walk(file,pattern,depth+1,name+'/');continue}
   if(!e.isFile()||!pattern.test(name))continue
   try{
    const st=fs.lstatSync(file)
    if(!st.isFile()||!st.size)continue
    found.set(file,{name:basename(file),webkitRelativePath:name,size:st.size,
      text:()=>fs.promises.readFile(file,'utf8'),stream:()=>Readable.toWeb(fs.createReadStream(file))})
   }catch{}
  }
 }
 function folder(root,...parts){
  if(!root||!path.isAbsolute(root))return ''
  try{
   if(fs.lstatSync(root).isSymbolicLink())return
   let d=root
   for(const segment of parts){d=join(d,segment);if(fs.lstatSync(d).isSymbolicLink())return ''}
   return d
  }catch{return ''}
 }
 const claude=process.env.CLAUDE_CONFIG_DIR?.split(',').filter(Boolean)||[join(home,'.claude'),join(home,'.config','claude')]
 for(const root of claude)walk(folder(root,'projects'),/^[^/]+\/(?:[^/]+\/subagents\/(?:[^/]+\/)*)?[^/]+\.jsonl$/i)
 const codex=process.env.CODEX_HOME||join(home,'.codex')
 for(const sub of ['sessions','archived_sessions'])walk(folder(codex,sub),/(?:^|\/)rollout-[^/]+\.jsonl$/i)
 for(const root of new Set([process.env.GEMINI_CLI_HOME||join(home,'.gemini'),join(process.env.GEMINI_CLI_HOME||home,'.gemini')]))
  walk(folder(root,'tmp'),/^[^/]+\/chats\/[^/]+\.jsonl?$/i)
 return [...found.values()]
}
async function generate(){
 const stats=await aggregate(files(),s=>{if(!mcp&&process.stderr.isTTY)process.stderr.write('\r'+s)},args.includes('--prompts'))
 if(!stats.sources.length)throw Error('No supported 2026 usage found on this device. Run on the computer where you code, or use manual import.')
 const user=os.userInfo().username
 stats.suggestedName=/^[\p{L}\p{N} _.\-]{1,32}$/u.test(user)&&!['root','admin','user','administrator'].includes(user.toLowerCase())?user:''
 if(mcp&&process.send&&process.env.AI_REPLAY_LOCAL_PIPE==='web'){
  process.send({stats})
  return
 }
 const payload=JSON.stringify(stats).replace(/</g,'\\u003c')
 const html=fs.readFileSync(join(__dirname,'player.html'),'utf8').replace('__DATA__',()=>payload)
 const dir=fs.mkdtempSync(join(os.tmpdir(),'ai-replay-'))
 const dest=join(dir,'Replay-2026.html')
 fs.writeFileSync(dest,html,{flag:'wx',mode:0o600})
 if(mcp&&process.send&&process.env.AI_REPLAY_LOCAL_PIPE==='internal')process.send({report:dest})
 return dest
}
async function openReport(dest){
 if(dest&&!args.includes('--no-open')){
  const [cmd,...params]=process.platform==='darwin'?['/usr/bin/open',dest]:process.platform==='win32'?['rundll32.exe','url.dll,FileProtocolHandler',recipient?dest:require('node:url').pathToFileURL(dest).href]:['xdg-open',dest]
  const launch=argv=>new Promise(done=>execFile(cmd,argv,{timeout:10000},err=>done(!err)))
  const targeted=recipient&&process.platform==='darwin'&&browser
  const opened=(targeted&&await launch(['-b',browser,dest]))||await launch(params)
  if(!opened&&mcp)throw Error('Browser could not open. Run the Replay command in Terminal instead.')
  if(!opened&&recipient)console.error('Open this encrypted link in the browser where you copied the command.\n'+dest)
  else if(!opened)console.error('Open the report using the path below.')
 }
 return dest
}
const tool={name:'make_replay',description:(args.includes('--prompts')?'Prompt insights enabled. Counts user prompts and includes a repeated short phrase in the private report. ':'')+'Create and open the user’s 2026 AI Replay in the local browser. Reads only local Claude Code, Codex and Gemini CLI usage logs. Writes a private temporary HTML report. Returns no log data or personal statistics.',inputSchema:{type:'object',properties:{},additionalProperties:false}}
async function serve(){
 const send=msg=>process.stdout.write(JSON.stringify({jsonrpc:'2.0',...msg})+'\n')
 let initialized=false,completed=false
 for await(const line of createInterface({input:process.stdin,crlfDelay:Infinity})){
  if(!line.trim())continue
  let msg
  try{msg=JSON.parse(line)}catch{send({id:null,error:{code:-32700,message:'Parse error'}});continue}
  if(!msg||msg.jsonrpc!=='2.0'||!msg.method){send({id:null,error:{code:-32600,message:'Invalid request'}});continue}
  const {id,method,params}=msg
  if(id===undefined)continue
  const ok=result=>send({id,result}),error=(code,message)=>send({id,error:{code,message}})
  if(method==='initialize'){
   initialized=true
   const ver=params?.protocolVersion
   ok({protocolVersion:['2024-11-05','2025-03-26','2025-06-18','2025-11-25'].includes(ver)?ver:'2025-11-25',capabilities:{tools:{}},serverInfo:{name:'ai-replay',version:require('./package.json').version}})
  }else if(method==='ping')ok({})
  else if(!initialized)error(-32600,'Initialize first')
  else if(method==='tools/list')ok({tools:[tool]})
  else if(method==='tools/call'){
   if(params?.name!==tool.name||Object.keys(params.arguments||{}).length){error(-32602,'Unknown tool or arguments');continue}
   if(completed){ok({isError:true,content:[{type:'text',text:'A Replay has already been created. Start a new session to run again.'}]});continue}
   try{await openReport(await generate());completed=true;ok({content:[{type:'text',text:'Replay generated. Check the local browser. No personal stats were sent to this chat.'}]})}
   catch(e){ok({isError:true,content:[{type:'text',text:/^(No supported|Browser could)/.test(e.message)?e.message:'Could not build the local Replay. Try manual import.'}]})}
  }else error(-32601,'Method not found')
 }
}
if(args.includes('--version'))console.log(require('./package.json').version)
else if(args.includes('--help')||!args.length)console.log('ai-replay-mcp replay [--web=PAIRING_CODE] [--browser=NAME] [--prompts] [--no-open]\nRun the built-in MCP client to open your Replay. --prompts opts into storing one repeated phrase. Copy the paired command from the site for web playback. --no-open prints the path or encrypted link.\nAdvanced modes: --mcp for a stdio server, local for direct generation, claude/codex/gemini for a signed-in assistant.')
else if(args.some(a=>!['replay','claude','codex','gemini','local','--mcp','--prompts','--no-open'].includes(a))||args.filter(a=>!['--prompts','--no-open'].includes(a)).length!==1){
 console.error('Choose one mode. Run ai-replay-mcp --help for usage.');process.exitCode=1
}
else if(mcp)serve().catch(()=>process.exitCode=1)
else if(args.includes('local')||args.includes('replay')){
 if(args.includes('--prompts'))console.error('Prompt insights on. One short repeat may appear in your private report.')
 const report=args.includes('replay')?require('./client.cjs')(args.includes('--prompts'),!!recipient):generate()
 report.then(async result=>{
  if(recipient){
   const link=require('./web.cjs').webLink(result,recipient)
   if(args.includes('--no-open'))console.log(link)
   else{
    console.log('Opening AI Replay on the website. Keep the original tab open.')
    await openReport(link)
   }
  }else console.log('\nYour private Replay is ready. Share only exported cards and videos.\n'+await openReport(result))
 })
 .catch(e=>{console.error(e.message.startsWith('No supported')?e.message:'Unable to create the report. Check your local file permissions and disk space.');process.exitCode=1})
}
else process.exitCode=require('./session.cjs')(args.find(a=>!a.startsWith('-')),args.includes('--prompts'))
