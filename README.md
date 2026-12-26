# Cross-Swarm (v0.2.0) — Dual-Fleet Antigravity × Codex Multi-Agent Swarm Plugin

A local Antigravity plugin for **dual-fleet cross-agent collaboration** connecting:

- **Gemini · Neon Swarm** (Antigravity Lead Coordinator + parallel Gemini Neon / Hydrogen / Flash subagents with live telemetry via `worker_update` and optional `ConversationService` sync)
- **GPT · Astra Swarm** (Local Codex CLI `gpt-6.3-astra` via non-blocking `codex exec --json` and multi-turn `codex exec resume <thread_id>`)
- **Zero-Risk Human-in-the-Loop Manual Slots** (optional manual bridge with zero automated external CLI calls)

## Highlights (v0.2.0)

- **Apple HIG Live Side-Pane Dashboard (MCP App)**: Dual-theme Light/Dark adaptive macOS-inspired glass surface hierarchy, dual-engine status bar, side-by-side Gemini Neon & GPT Astra Bento fleet overview, Apple Segmented Control, live ticking elapsed timers, unified cross-agent activity timeline with fleet filters, safe Markdown rendering, and zero-jitter polling.
- **First-Class Gemini Neon Tracking**: Auto-registers `neon-coordinator` on `swarm_create`, retroactively enriches legacy v0.1 swarms from `board.jsonl`, and exposes eager `worker_update` for streaming subagent phases, progress bars, durations, and activity events.
- **Persistent Multi-Turn Codex Memory**: Reuses Codex `thread_id` (`codex exec resume`) preserving full context and prompt cache across rounds.
- **Git Worktree Isolation & Safe Merge**: Supports `read-only` auditors and `worktree` parallel coders with `worker_diff` and `dryRun` patch verification.

## Multi-Device Sync (Existing Devices with v0.1.0)

Because `dist/board.html` is tracked in Git and v0.2.0 adds zero new runtime dependencies:

```bash
# On another device already running v0.1.0 (keeps its own node_modules & ${PLUGIN_DATA}):
cd ~/.gemini/config/plugins/cross-swarm
git pull
```

Then restart/refresh **`cross-swarm_board`** in Antigravity **MCP Servers** settings (or restart Antigravity).

### First-Time Setup on a Brand-New Device

```bash
git clone <your-private-repo-url> ~/.gemini/config/plugins/cross-swarm
cd ~/.gemini/config/plugins/cross-swarm
npm ci --omit=dev
```

## Development / Rebuild UI

```bash
npm install
npm run build:ui
npm test
```
