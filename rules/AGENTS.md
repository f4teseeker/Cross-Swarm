# Cross-Swarm Plugin Routing Hint

When the user asks to collaborate with Codex / GPT-6.3-Astra, run a dual-fleet / cross-agent / multi-model swarm (Gemini Neon + GPT-6.3-Astra), perform Gemini + Astra cross-review, or open the Cross-Swarm live dashboard:
- Read and follow the `cross-swarm` skill (`skills/cross-swarm/SKILL.md`).
- Use the `cross-swarm_board` MCP tools (`swarm_create`, `open_board`, `worker_spawn`, `worker_update`, `worker_send`, `worker_wait`, `board_post`, `board_read`, `worker_diff`, `worker_merge`, `manual_submit`).
- Always keep **both** the Gemini Neon fleet (Coordinator + Gemini subagents/native swarm) and the GPT-6.3-Astra fleet visible on the board by passing exact `model`, `phase`, `conversationId`, and live `worker_update` heartbeats.
- Use `provider: "manual"` whenever you want to include a zero-automation user / human-in-the-loop review slot.
