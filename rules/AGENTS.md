# Cross-Swarm Plugin Routing Hint

When the user asks to collaborate with Codex / GPT-6.3-Astra, run a dual-fleet / cross-agent / multi-model swarm (Gemini Neon + GPT-6.3-Astra), perform Gemini + Astra cross-review, or open the Cross-Swarm live dashboard:
- Read and follow the `cross-swarm` skill (`skills/cross-swarm/SKILL.md`).
- Use the `cross-swarm_board` MCP tools (`swarm_create`, `open_board`, `worker_spawn`, `worker_update`, `worker_send`, `worker_wait`, `gate_review`, `board_post`, `board_read`, `worker_diff`, `worker_merge`, `manual_submit`).
- Before spawning parallel coders, pin a shared interface contract (`board_post(kind="contract")`) and assign disjoint `ownedPaths` territory locks to each `worktree` writer.
- Use `gate_review` for independent auditor PASS/BLOCK sign-off (separation of powers enforced in code) and always run `worker_merge(dryRun=true)` before applying changes.
- Lifecycle hooks (`hooks.json`) automatically mirror `invoke_subagent` / native `swarm` launches onto the board and auto-inject unread Human Steering Notes on the next invocation; still use `worker_update` for rich phase/progress milestones when helpful.
- Use `provider: "manual"` whenever you want to include a zero-automation user / human-in-the-loop review slot.
