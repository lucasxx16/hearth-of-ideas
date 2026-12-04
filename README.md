# The Hearth of Ideas (#22)

Hearth is a Windows desktop room for keeping track of work across local models and coding agents. The bookcase connects tools. The chest records task history. The exterior is temporarily disabled; the room itself is unchanged. Settings turn into objects rather than a toolbar.

## Build and run on Windows

Requirements: Windows 10/11 x64, WebView2 Runtime, Node.js/npm, Rust with the MSVC x64 target, Visual Studio Build Tools with Desktop development with C++, and Python 3 for optional CLI integrations. Use an x64 Developer PowerShell or Native Tools shell.

```powershell
.Build-Windows.ps1
```

The script installs locked npm dependencies, compiles the Tauri executable, and makes a self-contained application folder under `build-output`. If needed it downloads the x64 loader from the pinned Microsoft WebView2 NuGet SDK. For a cached, offline build use `-Offline` with the dependencies already installed, and pass `-WebView2Loader` if there is no cached Microsoft SDK loader. Keep the loader and `tools` beside the EXE. If SmartScreen warns about the unsigned private test build, verify the release SHA-256 before proceeding.

No model or provider account is required to open the room or try the archive example. To try local chat, install a supported service separately with a model already stored on the machine. Hearth does not fetch weights, install tools, sign in, send initial prompts, or approve agent actions on your behalf.

## Try it

- **Bookcase → Connect Apps:** choose a supported entry and click **Connect**. Use the existing tool or session when Hearth recognizes it; ambiguous or manual choices are not shown as a failed connection. Local inference opens the Grok panel. The regular DSH profile uses loopback port 3080.
- **Chest → Sessions:** load the marked sample trail, checkpoint it, and restore a separate local draft. Rename it and Undo to see the original and inverse records. Nothing replays an external agent action. Ordinary Pi turns are listed under Recent session events, without any prompt or answer. See the release notes for observer upgrade steps.
- **Window:** exterior navigation is disabled in this release.
- **Fireplace** opens the focus timer. **Penguin's desk** opens the journal.

## Development checks

```powershell
cd app
npm ci
npm test
npm run build
python -m unittest discover -s tools -p 'test_hearth_monitor*.py'
cargo test --manifest-path src-tauri/Cargo.toml --locked --target x86_64-pc-windows-msvc
```

The browser integration checks under `app/checks` run against the compiled web assets and use fixture receipts for UI states. Live provider and native verification are recorded separately in VERIFICATION.md so that fixtures are not confused with a provider test.

## Kiro and asset provenance

Root `.kiro/specs` contains the original room and rooftop/chimney specs. The room spec is visible in the bookcase, chest, and window navigation; historical explorations are not a promise that every prototype shipped. The active Kiro assembly workspace is unchanged.

This repository is a private source handoff. Do not assume the art or source is licensed for public redistribution. The owner can choose a repository license and review asset rights before publishing.
## Connect Apps

The shipping picker lists Ollama, Pi, Claude Code, DSH (port 3080), and OpenCode CLI. Tools that were not verified are hidden rather than presented as connectable. OpenCode requires a user-installed [official CLI](https://opencode.ai/docs/cli/commands/) on PATH. It opens or resumes a conversation in the Hearth workspace; it does not read arbitrary existing OpenCode projects or monitor OpenCode approvals. Connecting does not send a prompt.
