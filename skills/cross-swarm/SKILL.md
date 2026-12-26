---
name: cross-swarm
description: >-
  Orchestrate a Dual-Fleet Cross-Agent Multi-Agent Swarm combining Antigravity
  (Gemini Neon/Hydrogen Coordinator + auto-tracked subagents/native swarm),
  local Codex CLI (gpt-6.3-astra), and optional zero-automation manual
  human-in-the-loop slots with hard merge gates, file territory locks, lossless
  pinned contracts, lifecycle hooks, and an Apple HIG x Linear x Vercel live
  dashboard.
---

# Cross-Swarm Coordinator Playbook (v0.3 — Hard-Gated Dual-Fleet Edition)

Use the `cross-swarm_board` MCP tools to coordinate **both** the **Gemini · Neon Swarm** (Lead Coordinator + parallel Gemini Neon/Hydrogen/Flash subagents) and the **GPT · Astra Swarm** (`gpt-6.3-astra` via local `codex.exe`), plus optional zero-risk Manual Slots, on a unified live dashboard with code-enforced governance gates.

## Golden Rules

1. **Open the live dashboard early.** Right after `swarm_create` (which auto-registers `neon-coordinator` and pins the `goal`), call `open_board(swarmId)` so the user sees both fleets, governance gates, and pinned contracts live in the side pane. Pass `strictGate: true` on high-stakes coding swarms so no worktree can merge without independent auditor `PASS` or human dashboard approval.
2. **Pin contracts first & assign `ownedPaths` territory locks before parallel coding.**
   - Before dispatching multiple writers, post an explicit interface/scope contract via `board_post(swarmId, author="neon-coordinator", kind="contract", content=...)` (auto-pinned and never evicted from worker context, with full Markdown archived on disk under `board_md/`).
   - Give every `worktree` coder disjoint `ownedPaths` (e.g., `["src/api/"]` vs `["src/ui/"]`). Overlapping writers are rejected at `worker_spawn`, and out-of-bounds edits are hard-blocked at `worker_merge`.
3. **Respect separation of powers & hard merge gates.**
   - `worker_merge(dryRun: false)` is code-blocked unless `worker_merge(dryRun: true)` passes against the **exact current worktree fingerprint**.
   - Use `gate_review(swarmId, workerName, reviewer, verdict="pass"|"block", summary)` to bind an independent auditor's verdict (`reviewer !== workerName`) to the current diff fingerprint.
   - Any active `BLOCK` verdict vetoes `worker_merge` until fixed + re-audited or explicitly overridden by the human clicking **Approve Merge** in the dashboard.
4. **Zero check-in tax with Antigravity Lifecycle Hooks (plus optional rich milestones).**
   - `hooks.json` (`PostToolUse` on `invoke_subagent|swarm`, `PreInvocation`, `Stop`) automatically mirrors Gemini subagent launches onto the dashboard, cleans up lingering coordinator status on turn end, and **auto-injects unread Human Steering Notes** posted from the dashboard directly into your next turn.
   - You only need explicit `worker_spawn(provider="gemini")` or `worker_update` when attaching custom `phase`, `progress`, or `board_post(..., markWorkerIdle=true)` deliverables.
5. **Respect zero-automation user slots & safe Codex isolation modes.**
   - Include human-in-the-loop user reviewers via `worker_spawn(provider="manual")`.
   - `mode: "read-only"` (default): for **auditors, reviewers, methodology theorists, code analysts** (zero write-conflict risk; reads current uncommitted files directly).
   - `mode: "worktree"`: for **parallel coders or experimenters** inside a Git repository. Always inspect with `worker_diff`, audit with `gate_review`, verify with `worker_merge(dryRun: true)`, then apply cleanly with `worker_merge(dryRun: false, cleanup: true)`.
   - `mode: "shared-write"`: **only** when the workspace is not a Git repo or strictly one writer is active.
6. **Never busy-poll slow reasoning turns.**
   - `worker_spawn` and `worker_send` return immediately (non-blocking).
   - Use `worker_wait(swarmId, workerNames, timeoutSec=55)` for normal/medium tasks.
   - If a heavy `gpt-6.3-astra (high/xhigh)` turn is still running after `worker_wait`, run the returned event-driven `waitCommand` via `run_command` with `WaitMsBeforeAsync: 500` and `NotificationTimeoutSeconds: 300`, then stop calling tools and let Antigravity wake you up reactively at **0 token cost**.
7. **Respect round & concurrency guardrails.** Default limits (`maxRounds: 4`, `maxConcurrentCodex: 2`) prevent runaway debate loops and preserve 5-hour quota.

## Standard Workflows

### A. Dual-Agent Cross-Review / Debate (Gemini Neon + GPT-6.3-Astra)
1. `swarm_create(title, goal, workspace, coordinatorModel="Gemini Neon (XHigh)")` + `open_board(swarmId)`.
2. Post the core constraints/spec via `board_post(author="neon-coordinator", kind="contract", ...)` so it stays pinned across all rounds (with lossless full Markdown path).
3. Spawn `worker_spawn(swarmId, name="astra-auditor", provider="codex", mode="read-only", role="Independent Reviewer", brief=...)`.
4. Wait via `worker_wait` (or background `waitCommand`). Check any surfaced unread Human Steering Notes immediately.
5. Read Astra's full reply with `board_read`, evaluate critically, and either continue with `worker_send` (resuming Astra's exact `thread_id` & prompt cache) or publish the final synthesis via `board_post(author="neon-coordinator", kind="verdict", markWorkerIdle=true)`.

### B. Hard-Gated Parallel Dual-Fleet Engineering Swarm
1. `swarm_create(..., strictGate=true)` + `open_board(swarmId)`.
2. Freeze interfaces via `board_post(author="neon-coordinator", kind="contract", content=...)`.
3. In the **same turn**, dispatch disjoint writers (`worker_spawn(provider="codex", mode="worktree", ownedPaths=[...])`) and parallel Gemini researchers/builders (`invoke_subagent`, auto-tracked by hooks).
4. Once a worktree coder finishes, inspect `worker_diff` (checks territory compliance & fingerprint), have an **independent** auditor (Gemini or read-only Astra) review and sign `gate_review(workerName, reviewer, verdict="pass"|"block", summary)`.
5. Run `worker_merge(dryRun: true)` to pass Stage 1, confirm Stage 2 (Auditor PASS) or Stage 3 (Human Dashboard Approval), then apply via `worker_merge(dryRun: false, cleanup: true)`.
