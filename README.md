# AI Replay MCP

Create a 2026 coding recap from Claude Code, Codex and Gemini CLI usage on your computer. [Open AI Replay](https://ai-replay-studio-26.vercel.app) for the demo and browser import.

## Open your Replay

Paste this in Terminal or PowerShell on the computer where you code. Requires Node.js 18+ and npm. Review npm’s download prompt if it appears.

```sh
npx https://github.com/SanjayFX/ai-replay-mcp/releases/download/v2.1.0/ai-replay-mcp-2.1.0.tgz replay
```

The built-in MCP client calls `make_replay` once and disconnects. Your browser opens the bundled Replay web player. No AI login, extra assistant session, folder selection or permanent MCP configuration is needed. All supported tools with recorded 2026 usage appear together. Web chats are excluded.

Append `--prompts` to opt in to prompt insights. Use `--no-open` to print the path without opening the player. For an existing MCP client, replace `replay` with `--mcp` to run the stdio server. The legacy `claude`, `codex` and `gemini` modes still launch a separate signed-in assistant with its own permissions. The `local` mode runs the scanner directly.

## What runs

* [client.cjs](client.cjs) starts the packaged server over stdio, discovers the tool and requests one report. A private process channel gives the browser launcher the file path. No network port is opened.
* [session.cjs](session.cjs) launches the installed assistant with a per-session configuration. No persistent user-level MCP configuration is installed. Some clients may save their own session history.
* [cli.cjs](cli.cjs) exposes one tool without parameters. In server mode, the scanner runs only when the tool is called. One successful report is allowed per server process.
* [reader.cjs](reader.cjs) counts available local 2026 usage, including cached tokens. It looks in Claude Code projects, Codex sessions and archives, and Gemini CLI chats under their default or configured homes. The files may contain sensitive conversations. The result sent to the assistant is a status message.
* [player.html](player.html) is the self-contained report template. The generated local HTML contains aggregates and a suggested system username. It can remain in the OS temporary folder. Delete it when done and share only the exported artwork.
* Optional `--prompts` adds prompt counts and may save one repeated short phrase in that **local report**, even if hidden in the viewer. Filtering cannot guarantee that text is safe to share. Prompt analysis defaults to off.

npm fetches the package. Only the optional assistant modes launch a client that can contact its provider. The Replay scanner and offline player have no network dependency. There are no npm dependencies or install scripts in the package.

## Verify the release

Use GitHub CLI to check the release and its attached npm archive.

```sh
gh release verify v2.1.0 -R SanjayFX/ai-replay-mcp
gh release download v2.1.0 -R SanjayFX/ai-replay-mcp -p ai-replay-mcp-2.1.0.tgz
gh release verify-asset v2.1.0 ai-replay-mcp-2.1.0.tgz -R SanjayFX/ai-replay-mcp
```

The release checks establish artifact origin and integrity. They do not assess code safety. Read the launcher and reader before authorizing local access.

Run the synthetic integration tests with `node test.cjs`. Tests create their own temporary log fixtures.
