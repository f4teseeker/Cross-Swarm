---
name: cross-swarm
description: >-
  Orchestrate a Dual-Fleet Cross-Agent Multi-Agent Swarm combining Antigravity
  (Gemini Neon/Hydrogen Coordinator + subagents/native swarm), local Codex CLI
  (gpt-6.3-astra), and optional zero-automation manual human-in-the-loop slots
  on a shared persistent board with Git worktree isolation and a live side-pane
  Apple HIG visual dashboard.
---

# Cross-Swarm Coordinator Playbook (v0.2 — Dual-Fleet Edition)

Use the `cross-swarm_board` MCP tools to coordinate **both** the **Gemini · Neon Swarm** (Lead Coordinator + parallel Gemini Neon/Hydrogen/Flash subagents) and the **GPT · Astra Swarm** (`gpt-6.3-astra` via local `codex.exe`), plus optional zero-risk Manual Slots, on a unified live dashboard.

## Golden Rules

1. **Always open the live dashboard early.** Right after `swarm_create` (which auto-registers `neon-coordinator` as a first-class Gemini Lead node!), call `open_board(swarmId)` so the user watches both Gemini Neon and GPT-6.3-Astra live in the side pane.
2. **Keep Gemini / Neon's swarm 100% visible (Never Astra-only!).**
   - Pass accurate `coordinatorModel` (e.g., `"Gemini Neon (XHigh)"`) in `swarm_create`.
   - Whenever you launch Gemini subagents via `invoke_subagent` (or mirror native `/swarm` members), register **every** Gemini worker via `worker_spawn(provider="gemini", model="Gemini Neon (XHigh)" | "Gemini Hydrogen (High)" | ..., reasoningEffort=..., phase=..., conversationId=...)`.
   - Push lightweight live milestones via `worker_update(swarmId, workerName, status, phase, progress, liveSummary, eventLabel, eventDetail)` as Neon Coordinator or Gemini subagents transition phases, and call `board_post(..., markWorkerIdle=true)` when each subagent finishes (automatically recording exact turn duration!).
3. **Respect zero-automation user slots.** Only include human-in-the-loop user reviewers via `worker_spawn(provider="manual")` so the user controls every external interaction manually.
4. **Choose the safest isolation mode per Codex worker:**
   - `mode: "read-only"` (default): Use for **auditors, reviewers, methodology theorists, code analysts**. Zero write-conflict risk; sees current uncommitted files directly.
   - `mode: "worktree"`: Use for **parallel coders or experimenters** inside a Git repository. Each worker edits in an isolated Git worktree & branch; inspect via `worker_diff` and verify with `worker_merge(dryRun: true)` before applying.
   - `mode: "shared-write"`: Use **only** when the directory is not a Git repo or when strictly one writer is active at a time.
5. **Never busy-poll slow reasoning turns.**
   - `worker_spawn` and `worker_send` return immediately (non-blocking).
   - Use `worker_wait(swarmId, workerNames, timeoutSec=55)` for normal/medium tasks.
   - If a heavy `gpt-6.3-astra (high/xhigh)` turn is still running after `worker_wait`, run the returned `waitCommand` via `run_command` with `WaitMsBeforeAsync: 500` and `NotificationTimeoutSeconds: 300`, then stop calling tools and let Antigravity wake you up reactively at **0 token cost**.
6. **Respect round & concurrency guardrails.** Default limits (`maxRounds: 4`, `maxConcurrentCodex: 2`) prevent runaway debate loops and preserve 5-hour quota.

## Standard Workflows

### A. Dual-Agent Cross-Review / Debate (Gemini Neon + GPT-6.3-Astra)
1. `swarm_create(title, goal, workspace, coordinatorModel="Gemini Neon (XHigh)")`
2. `open_board(swarmId)`
3. Post Neon Coordinator's initial proposal/analysis to the board via `board_post(author="neon-coordinator", kind="brief", ...)` and update its phase via `worker_update(workerName="neon-coordinator", phase="Awaiting Audit", status="waiting", ...)`.
4. Spawn `worker_spawn(swarmId, name="astra-auditor", provider="codex", mode="read-only", role="Independent Reviewer", brief=...)`.
5. Wait via `worker_wait` (or background `waitCommand`).
6. Update `neon-coordinator` to `status="running", phase="Synthesizing"` via `worker_update`, read Astra's full reply with `board_read`, evaluate critically, and either run a follow-up with `worker_send` or post the final synthesis via `board_post(author="neon-coordinator", kind="verdict", markWorkerIdle=true)`.

### B. True Parallel Dual-Fleet Hybrid Swarm (Gemini Neon Swarm + GPT Astra Swarm)
1. `swarm_create` + `open_board`.
2. In the **same turn**:
   - Spawn 1–2 Codex workers via `worker_spawn(provider="codex", mode="worktree" | "read-only", phase=..., ...)`.
   - Launch parallel Gemini subagents via `invoke_subagent`, registering each on the board via `worker_spawn(provider="gemini", model="Gemini Neon (XHigh)" | "Gemini Hydrogen (High)", phase=..., conversationId=<returned-id>, ...)` (or attach `conversationId` via `worker_update` right after `invoke_subagent` returns!).
3. As Gemini subagents report progress or complete, update their live status via `worker_update` and publish final findings via `board_post(author="<gemini-worker>", authorType="gemini", markWorkerIdle=true)`.
4. Collect Codex results (`worker_wait` -> `board_read`), cross-check diffs (`worker_diff`), dry-run merge (`worker_merge(dryRun: true)`), apply cleanly (`worker_merge(dryRun: false, cleanup: true)`), and close out `neon-coordinator` via `worker_update(workerName="neon-coordinator", status="completed", progress=100, ...)`.
