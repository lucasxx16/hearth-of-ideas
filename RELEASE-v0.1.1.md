# Hearth #22 Windows x64

- Ordinary Hearth-managed Pi turns now appear in **Archive → Sessions → Recent session events**, including completed, failed, cancelled and unconfirmed outcomes. Only status and time are archived. Prompts, responses and transcripts are not copied. Existing turns from older builds are not reconstructed. Close the old Pi window and open Pi from this Hearth build to load the new observer.
- The Pi Connect button ignores stale registration files unless they match an actual running Windows Terminal window.
- Disconnected fish no longer keep standing because of old registrations. The per-tool session sheet has a dedicated Close button and Escape dismissal.
- Exterior navigation is disabled. The room, original source assets, and other H3 clips are retained.

## Backend archive audit

- Pi: ordinary turns and resolved question receipts.
- Claude Code and DSH: monitored question/approval events may show while pending; not currently a durable task history. The normal DSH connection opens the regular service on port 3080.
- Ollama/Grok: recent conversation context remains in memory; not copied to Archive.
- OpenCode: conversation history is managed by OpenCode in its Hearth workspace, not by Archive.
- PyTorch and Deeplurk: structured research/run events can appear in Archive. Hearth does not import full backend chat transcripts.

## Install

Extract the entire Windows x64 ZIP. Run Hearth22.exe with WebView2Loader.dll and tools beside it. Windows needs the Microsoft WebView2 Runtime. Optional connectors require their own installed tools and models. The package does not include tokens, transcripts, model weights or user profiles.
