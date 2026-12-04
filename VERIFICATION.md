# Windows verification

This release joins one Connect Apps selector, the geometry-locked 360-degree cliff-house orbit, and the reviewed Alpha-v2 animations. The Windows test executable embeds the original room, the new orbit, and the eleven H3 clips (four room cues and seven wardrobe clips). Bookcase and completion clips that did not pass visual review are not shipped as replacements.

## Direct tests

- Windows browser playback: actual MP4/window tour, return to room, error/reduced-motion fallback, and transparent VP9 fireplace cue. All eleven imported WebMs matched their manifest hashes and decoded with alpha.
- Native embedded-data checks: original room-related assets, fish attention atlas, new window video/posters, H3 manifest and clips.
- Windows local model calls: Ollama cold start, process reuse and streamed answer. Pi tested real idle → busy → done and question → answered/cleared via the packaged EXE's receipt reader.
- OpenCode CLI started and resumed a Hearth-scoped Windows session and ran a real task against local Ollama. Claude Code returned a benign no-tool reply in an isolated test. The DSH normal-profile start/reuse logic was exercised against a real DSH server with an isolated test home and port; the actual Connect target is fixed at loopback 3080.
- Unit and integration checks: 111 frontend, 22 Rust, 23 Python monitor, plus browser integration for selector, Grok and archive. Model/audio and user decisions were not simulated as confirmed live provider events.

## Scope

OpenCode resumes only Hearth-scoped sessions and does not monitor approvals. DSH opens the regular service, not a specific browser tab. Connecting does not send a prompt. The desktop verification ran on the available Windows host, not a fresh Windows install or multi-DPI matrix.

Exact Windows x64 EXE SHA-256: D1329579BABB6804759FE0CA5E53A822CB3914ECC4B3C09624AFBE1659A40EF5. Native desktop geometry and icon priority passed at 144 DPI.
