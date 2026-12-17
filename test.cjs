'use strict'
const fs=require('node:fs'),os=require('node:os'),{join}=require('node:path')
const assert=require('node:assert/strict'),{spawnSync}=require('node:child_process')
const dir=fs.mkdtempSync(join(os.tmpdir(),'replay-test-'))
const env={...process.env,HOME:dir,USERPROFILE:dir,TMPDIR:dir,TEMP:dir,TMP:dir,
 CLAUDE_CONFIG_DIR:join(dir,'.claude'),CODEX_HOME:join(dir,'.codex'),GEMINI_CLI_HOME:join(dir,'.gemini')}
function run(args,requests=[]){
 const input=requests.map((msg,i)=>JSON.stringify({jsonrpc:'2.0',id:i+1,...msg})).join('\n')+'\n'
 const res=spawnSync(process.execPath,[join(__dirname,'cli.cjs'),...args],{input,env,cwd:dir,encoding:'utf8',timeout:15000})
 assert.equal(res.status,0,res.stderr)
 assert(!res.stdout.includes('private-sample'))
 return res.stdout.trim().split('\n').map(s=>JSON.parse(s))
}
const init={method:'initialize',params:{protocolVersion:'2025-11-25'}}
const call={method:'tools/call',params:{name:'make_replay',arguments:{}}}
function plugAndPlay(prompts){
 const result=spawnSync(process.execPath,[join(__dirname,'cli.cjs'),'replay','--no-open',...(prompts?['--prompts']:[])],{
  cwd:dir,env:{...env,PATH:''},input:'',timeout:12000,encoding:'utf8'
 })
 assert.match(result.stderr,/MCP connected/)
 assert(!/private-sample|Make it smoother/.test(result.stdout+result.stderr))
 return result
}
try{
 const empty=plugAndPlay(false)
 assert.equal(empty.status,1)
 assert.match(empty.stderr,/No supported 2026 usage/)
 const [server,tools]=run(['--mcp','--no-open'],[init,{method:'tools/list'}])
 assert.equal(server.result.serverInfo.version,require('./package.json').version)
 assert.equal(tools.result.tools[0].name,'make_replay')
 assert(!fs.readdirSync(dir).some(s=>s.startsWith('ai-replay-')))
 const file=join(dir,'.claude','projects','sample')
 fs.mkdirSync(file,{recursive:true})
 const timestamp='2026-01-01T20:00:00Z'
 const turn={type:'assistant',timestamp,requestId:'r',message:{id:'a',content:'private-sample',usage:{input_tokens:120,output_tokens:19}}}
 const user=uuid=>({type:'user',timestamp,uuid,message:{role:'user',content:'Make it smoother'}})
 fs.writeFileSync(join(file,'test.jsonl'),[turn,turn,user('one'),user('two')].map(r=>JSON.stringify(r)).join('\n'))
 for(const enabled of [false,true]){
  const rows=run(['--mcp','--no-open',...(enabled?['--prompts']:[])],[init,{method:'tools/call',params:{name:'make_replay',arguments:{path:'other'}}},call,call])
  assert(rows[1].error)
  assert(!rows[2].result.isError)
  assert(rows[3].result.isError)
  assert(!JSON.stringify(rows).includes('Make it smoother'))
  const folder=join(dir,fs.readdirSync(dir).find(s=>s.startsWith('ai-replay-')))
  const html=fs.readFileSync(join(folder,'Replay-2026.html'),'utf8')
  assert(!html.includes('private-sample'))
  const stats=JSON.parse(html.split('window.RECAP=')[1].split(';')[0])
  assert.equal(stats.sources[0].tot.reduce((a,b)=>a+b,0),139)
  if(enabled)assert.equal(stats.prompts.top.count,2)
  else assert(!stats.prompts)
  fs.rmSync(folder,{recursive:true})
  const result=plugAndPlay(enabled)
  assert.equal(result.status,0,result.stderr)
  const report=result.stdout.trim().split('\n').at(-1)
  assert.equal(fs.readdirSync(dir).filter(s=>s.startsWith('ai-replay-')).length,1)
  const page=fs.readFileSync(report,'utf8')
  assert(!page.includes('private-sample'))
  const data=JSON.parse(page.split('window.RECAP=')[1].split(';')[0])
  assert.deepEqual(data.sources,stats.sources)
  assert.deepEqual(data.prompts,stats.prompts)
  if(process.platform!=='win32')assert.equal(fs.statSync(report).mode&0o077,0)
  fs.rmSync(require('node:path').dirname(report),{recursive:true})
  // Website pairing produces only a sealed link, with no private file left behind.
  const {createECDH,hkdfSync,createDecipheriv}=require('node:crypto')
  const tab=createECDH('prime256v1')
  const pub=tab.generateKeys('base64url','compressed')
  const badBrowser=spawnSync(process.execPath,[join(__dirname,'cli.cjs'),'replay','--web='+pub,'--browser=unsupported','--no-open'],{env,cwd:dir,encoding:'utf8'})
  assert.equal(badBrowser.status,1)
  assert(!badBrowser.stderr.includes('MCP connected'))
  const web=spawnSync(process.execPath,[join(__dirname,'cli.cjs'),'replay','--web='+pub,'--browser=chrome','--no-open',...(enabled?['--prompts']:[])],{
   cwd:dir,env:{...env,PATH:''},input:'',timeout:15000,encoding:'utf8'
  })
  assert.equal(web.status,0,web.stderr)
  const url=new URL(web.stdout.trim())
  assert.equal(url.origin,require('./package.json').homepage)
  assert.equal(url.pathname,'/')
  assert.equal(url.search,'')
  assert.match(url.hash,/^#r1\.[a-f0-9]{32}\.[a-zA-Z0-9_-]+$/)
  assert(!fs.readdirSync(dir).some(s=>s.startsWith('ai-replay-')))
  const bytes=Buffer.from(url.hash.split('.')[2],'base64url')
  const iv=bytes.subarray(65,77)
  const key=hkdfSync('sha256',tab.computeSecret(bytes.subarray(0,65)),iv,Buffer.from('AI Replay web v1'),32)
  const open=()=>{
   const dec=createDecipheriv('aes-256-gcm',key,iv)
   dec.setAuthTag(bytes.subarray(-16))
   return JSON.parse(require('node:zlib').gunzipSync(Buffer.concat([dec.update(bytes.subarray(77,-16)),dec.final()])))
  }
  assert.deepEqual(open(),data)
  bytes[80]^=1
  assert.throws(open)
 }
 console.log('MCP discovery, validation, report, duplicate handling, opt-in and privacy tests passed.')
}finally{fs.rmSync(dir,{recursive:true,force:true})}
