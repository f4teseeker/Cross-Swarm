# Cross-Swarm (v0.3.1) — Hard-Gated Dual-Fleet Antigravity × Codex Multi-Agent Swarm Plugin

A zero-native-dependency Antigravity plugin for **hard-gated dual-fleet cross-agent collaboration** connecting:

- **Gemini · Neon Swarm** (Antigravity Lead Coordinator + parallel Gemini Neon / Hydrogen / Flash subagents with **automatic lifecycle hook telemetry** and stale-card guard)
- **GPT · Astra Swarm** (Local Codex CLI `gpt-6.3-astra` via non-blocking `codex exec --json` and multi-turn `codex exec resume <thread_id>`)
- **Zero-Risk Human-in-the-Loop Manual Slots & Boss Steering** (live Human Steering Notes auto-injected into Gemini's next turn + 1-click Merge Gate Approval)

## What's New in v0.3.1

- **Glass Popover Session Switcher & Safe Session Delete**: Replaced the native topbar `<select>` with a frosted-glass Apple HIG × Linear session popover featuring live running status dots, dual-fleet counts, relative timestamps, quick search, and an **inline 2-step safe Delete** (`app_delete_swarm`) that stops running jobs and prunes temporary worktrees while leaving project workspace files completely untouched.

## What's New in v0.3.0

- **Hard Merge Gates & Separation of Powers (`gate_review` + `worker_merge`)**:
  - `worker_merge(dryRun=false)` is code-blocked unless `dryRun=true` passed against the **exact current worktree SHA-256 fingerprint**.
  - Independent auditors record `gate_review(verdict="pass"|"block")` (self-audit rejected in code). Any active `BLOCK` vetoes merge until resolved or explicitly overridden by the human in the dashboard; `strictGate: true` requires independent auditor `PASS` or human dashboard approval.
- **File Territory Locks (`ownedPaths`) & Pinned Lossless Contracts**:
  - `worker_spawn` rejects overlapping `ownedPaths` across active writers, and `worker_diff` / `worker_merge` hard-block edits outside assigned paths.
  - `goal`, `contract`, and `decision` posts are pinned (never evicted from shared context), and long board messages are automatically archived to full on-disk Markdown (`board_md/`) with exact file paths indexed for on-demand reads.
- **Zero-Tax Antigravity Lifecycle Hooks (`hooks.json` + `bin/hook-telemetry.mjs`)**:
  - `PostToolUse` auto-tracks `invoke_subagent` and native `swarm` workers on the dashboard.
  - `PreInvocation` auto-injects unread Human Steering Notes into the next model invocation (delivered exactly once).
  - `Stop` clears lingering running coordinator states to eliminate zombie cards.
- **Storage, Concurrency & Cross-Platform Hardening (Zero Native Dependencies)**:
  - 600ms write throttling for `swarm.json` during Codex streaming + Windows `EPERM`/`EBUSY` exponential retry on atomic JSON read/write.
  - Event-driven `fs.watch` in `bin/wait-job.mjs` (replacing 1.5s polling) and `sinceVersion` delta fast-path in `app_get_state`.
  - Fixed macOS/Linux process-group termination (`detached: true` on non-Windows `spawn`).
- **Refined Apple HIG × Linear × Vercel/Stripe Live Dashboard (Bilingual EN / 简体中文)**:
  - Crisp 14px stroke SVG icon system, adaptive Dark (`#09090B`) / Light (`#F5F5F7`) themes, instant persistent **EN / 中文** interface language switcher, Hero Governance Control Bar (`Strict Gate` live toggle, `Dry-Run` badge, `Pinned` count, unread human alerts), **Cards / Compact Linear List density toggle** (auto-compact at `>=7` workers), **Pinned Contracts Deck**, and a **3-Stage Stripe-style Merge Gate Pipeline** (`1. Dry-Run` → `2. Independent Audit` → `3. Human Boss Gate`) with 1-click **Approve Merge**.

## Multi-Device Sync (Existing Devices with v0.1.0 / v0.2.0)

Because `dist/board.html` is tracked in Git and v0.3.0 adds **zero** new runtime or native dependencies:

```bash
cd ~/.gemini/config/plugins/cross-swarm
git pull
```

Then restart/refresh **`cross-swarm_board`** in Antigravity **MCP Servers** settings (or restart Antigravity) so the new MCP server and `hooks.json` load.

### First-Time Setup on a Brand-New Device

```bash
git clone https://github.com/f4teseeker/Cross-Swarm.git ~/.gemini/config/plugins/cross-swarm
cd ~/.gemini/config/plugins/cross-swarm
npm ci --omit=dev
```

## Development / Rebuild UI

```bash
npm install
npm run build:ui
npm test
```
