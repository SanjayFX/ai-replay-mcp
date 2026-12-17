'use strict'
const fs = require('node:fs')
const os = require('node:os')
const path = require('node:path')
const {spawnSync} = require('node:child_process')

const ask = 'Call the ai-replay MCP tool make_replay once to open my 2026 Replay. Do not open my logs yourself. If the tool is unavailable, tell me and stop.'

// Keep the session outside the caller's project. Launch the client by its regular
// command name and use only fixed arguments. No install hook or global MCP edit.
module.exports = function launch(client, prompts) {
  if (!['claude', 'codex', 'gemini'].includes(client)) throw Error('Unsupported client')
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ai-replay-session-'))
  const config = {mcpServers: {'ai-replay': {
    command: process.execPath,
    args: [require.resolve('./cli.cjs'), '--mcp', ...(prompts ? ['--prompts'] : [])]
  }}}
  const files = []
  function write(name, body) {
    const file = path.join(dir, name)
    fs.writeFileSync(file, body, {mode: 0o600, flag:'wx'})
    files.push(file)
  }
  let argv
  try {
    if (client === 'claude') {
      write('replay.json', JSON.stringify(config))
      argv = ['--mcp-config', './replay.json', '--', ask]
    } else if (client === 'codex') {
      // Fixed relative path avoids shell quoting differences for the user's home directory.
      write('replay.cjs', 'process.argv.push("--mcp"' + (prompts ? ',"--prompts"' : '') +
        '); require(' + JSON.stringify(require.resolve('./cli.cjs')) + ')\n')
      argv = ['-c', "mcp_servers.ai-replay.command='node'",
        '-c', "mcp_servers.ai-replay.args=['./replay.cjs']", ask]
    } else {
      fs.mkdirSync(path.join(dir,'.gemini'), {mode:0o700})
      write('.gemini/settings.json', JSON.stringify(config))
      argv = ['--prompt-interactive', ask]
    }
    console.error('Starting a separate '+client+' session. Review the MCP request before approving it.')
    if(prompts)console.error('Prompt analysis is on. One repeated phrase may be saved in the temporary report.')
    const child = spawnSync(client, argv, {stdio:'inherit', cwd:dir, shell:process.platform==='win32'})
    if (child.error) {
      console.error('Could not open '+client+'. Check the CLI installation or use the local command.')
      return 1
    }
    return child.status ?? 1
  } finally {
    // Only remove the generated config. Never recursively remove a working folder.
    for (const f of files) { try { fs.unlinkSync(f) } catch {} }
    if(client==='gemini'){try { fs.rmdirSync(path.join(dir,'.gemini')) } catch {}}
    try { fs.rmdirSync(dir) } catch {}
  }
}
