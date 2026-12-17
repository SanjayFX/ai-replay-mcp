# AI Replay MCP

Create a 2026 coding recap from Claude Code, Codex and Gemini CLI usage on your computer. [Open AI Replay](https://ai-replay-studio-26.vercel.app) for the demo and browser import.

## Start one session

Use Node.js 18 or later with npm and your preferred CLI. In a terminal, run one of these commands. Review npm’s package prompt and your assistant’s tool request. No manual download, global registration or API key for Replay is required. Your assistant still needs its own sign-in.

| Client | Command |
| --- | --- |
| Claude Code | `npx github:SanjayFX/ai-replay-mcp#v2.0.0 claude` |
| Codex | `npx github:SanjayFX/ai-replay-mcp#v2.0.0 codex` |
| Gemini CLI | `npx github:SanjayFX/ai-replay-mcp#v2.0.0 gemini` |
| Local run without an assistant | `npx github:SanjayFX/ai-replay-mcp#v2.0.0 local` |

The GitHub shorthand may require Git. The launcher starts your selected CLI inside a fresh temporary directory and requests one call to `make_replay`. Close that session to disconnect. Normal assistant permissions still apply. If you previously configured an older AI Replay server, remove that entry before starting this one.

For a custom stdio client, use `--mcp` instead of a client name. With `local`, add `--no-open` to print the report path without opening a browser.

## What runs

* [session.cjs](session.cjs) launches the installed assistant with a per-session configuration. No persistent user-level MCP configuration is installed. Some clients may save their own session history.
* [cli.cjs](cli.cjs) exposes one tool without parameters. In server mode, the scanner runs only when the tool is called. One successful report is allowed per server process.
* [reader.cjs](reader.cjs) counts available local 2026 usage, including cached tokens. It looks in Claude Code projects, Codex sessions and archives, and Gemini CLI chats under their default or configured homes. The files may contain sensitive conversations. The result sent to the assistant is a status message.
* [player.html](player.html) is the self-contained report template. The generated local HTML contains aggregates and a suggested system username. It can remain in the OS temporary folder. Delete it when done and share only the exported artwork.
* Optional `--prompts` adds prompt counts and may save one repeated short phrase in that **local report**, even if hidden in the viewer. Filtering cannot guarantee that text is safe to share. Prompt analysis defaults to off.

npm fetches the package and the selected AI client can contact its provider. The Replay scanner and offline player have no network dependency. There are no npm dependencies or install scripts in the package.

## Verify the release

Use GitHub CLI to check the release and its attached npm archive.

```sh
gh release verify v2.0.0 -R SanjayFX/ai-replay-mcp
gh release download v2.0.0 -R SanjayFX/ai-replay-mcp -p ai-replay-mcp-2.0.0.tgz
gh release verify-asset v2.0.0 ai-replay-mcp-2.0.0.tgz -R SanjayFX/ai-replay-mcp
```

The release checks establish artifact origin and integrity. They do not assess code safety. The GitHub shorthand runs the tagged source. Read the launcher and reader before authorizing local access.

Run the synthetic integration tests with `node test.cjs`. Tests create their own temporary log fixtures.
