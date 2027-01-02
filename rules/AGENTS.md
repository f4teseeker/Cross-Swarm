# Cross-Swarm Plugin Routing Hint (v0.4.0)

When the user asks to collaborate with Codex / GPT-6.3-Astra, run a dual-fleet / cross-agent / multi-model swarm (including bridging Antigravity native `/swarm` with GPT-6.3-Astra), perform Gemini + Astra cross-review, or open the Cross-Swarm live dashboard:
- Read and follow the `cross-swarm` skill (`skills/cross-swarm/SKILL.md`).
- Use the `cross-swarm_board` MCP tools (`swarm_create`, `open_board`, `worker_spawn`, `worker_update`, `worker_send`, `worker_wait`, `gate_review`, `style_check`, `deferred_notes`, `board_post`, `board_read`, `worker_diff`, `worker_merge`, `manual_submit`).
- **Peer Board & Native `/swarm` Bridge**: Treat all participating Gemini and GPT agents as equal peers on the shared board. When briefing Antigravity native `/swarm` workers (which do not mount MCP servers), include the `bin/cs.mjs` CLI path returned by `swarm_create` so they can directly `read`, `post`, `defer`, `route` to Codex peers, and run `style-check`.
- **Anti-Nitpick Convergence**: Only P0 or important P1 defects justify `gate_review(verdict="block", blockers=[...])`. When P0/P1 are clear, approve via `gate_review(verdict="pass_with_notes", deferredNotes=[...])` so P2/P3 details are parked without stalling convergence.
- **Exit Style Purification Gate**: For prose/academic/report deliverables (`styleProfile != "none"`), never copy GPT's defensive hedging or parenthetical number dumps into final text; run `style_check` and (if flagged) perform a clean-context purification pass without GPT audit debate history before final delivery.
- Before spawning parallel coders, pin an interface contract (`board_post(kind="contract")`) and assign disjoint `ownedPaths` territory locks to each `worktree` writer.
- Use `provider: "manual"` whenever you want to include a zero-automation user / human-in-the-loop review slot.
