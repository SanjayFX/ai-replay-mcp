'use strict'
const {fork}=require('node:child_process')
const {createInterface}=require('node:readline')
const {version}=require('./package.json')

// One local stdio connection. The fixed tool takes no file paths or other input.
// A separate pipe carries the result only to this process, never over MCP.
module.exports=async function replay(prompts,web=false){
 const child=fork(require.resolve('./cli.cjs'),['--mcp','--no-open',...(prompts?['--prompts']:[])],{
  stdio:['pipe','pipe','inherit','ipc'],execArgv:[],env:{...process.env,AI_REPLAY_LOCAL_PIPE:web?'web':'internal'}
 })
 const lines=createInterface({input:child.stdout,crlfDelay:Infinity})
 const output=lines[Symbol.asyncIterator]()
 let id=0,report=''
 child.on('message',msg=>{if(web&&msg?.stats?.sources)report=msg.stats;else if(!web&&typeof msg?.report==='string')report=msg.report})
 const closed=new Promise(resolve=>{
  child.on('error',()=>resolve(1))
  child.on('close',resolve)
 })
 child.stdin.on('error',()=>lines.close())
 const send=msg=>child.stdin.write(JSON.stringify({jsonrpc:'2.0',...msg})+'\n')
 async function request(method,params){
  send({id:++id,method,params})
  const {done,value}=await output.next()
  if(done)throw Error('Replay disconnected.')
  const msg=JSON.parse(value)
  if(msg.jsonrpc!=='2.0'||msg.id!==id||!msg.result)throw Error('Unexpected MCP response.')
  return msg.result
 }
 try{
  const hello=await request('initialize',{protocolVersion:'2025-11-25',clientInfo:{name:'ai-replay-local',version},capabilities:{}})
  if(!hello.capabilities.tools||hello.protocolVersion!=='2025-11-25')throw Error('Incompatible MCP server.')
  send({method:'notifications/initialized'})
  const {tools}=await request('tools/list',{})
  if(!tools.some(t=>t.name==='make_replay'))throw Error('Replay tool unavailable.')
  console.error('MCP connected. Reading local Claude Code, Codex and Gemini CLI usage…')
  const result=await request('tools/call',{name:'make_replay',arguments:{}})
  if(result.isError)throw Error(result.content[0].text)
  child.stdin.end()
  if(await closed!==0||!report)throw Error('Missing report.')
  return report
 }finally{
  lines.close()
  if(child.exitCode===null)child.kill()
 }
}
