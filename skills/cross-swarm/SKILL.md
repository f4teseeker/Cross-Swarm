---
name: cross-swarm
description: >-
  Orchestrate a Peer-to-Peer Dual-Fleet Multi-Agent Swarm bridging Antigravity
  (including native /swarm Gemini peers + subagents) and local Codex CLI
  (gpt-6.3-astra) on a shared board with 3-state anti-nitpick convergence gates
  (pass / pass_with_notes / block + Deferred Notes Parking Lot), exit Style
  Purification Gate, territory locks, pinned contracts, lifecycle hooks, and a
  bilingual Apple HIG x Linear x Vercel live dashboard.
---

# Cross-Swarm Peer Playbook (v0.4.1 — Equal-Peer Bridge, Convergence & DIY Style Gate)

Use `cross-swarm_board` MCP tools together with the zero-MCP peer bridge CLI (`bin/cs.mjs`) to connect **Gemini peers** (Antigravity native `/swarm` members or subagents) and **GPT peers** (`gpt-6.3-astra` via local `codex.exe`) as equal collaborators on a shared persistent board.

## Golden Rules

1. **Equal-Peer Board & Native `/swarm` Integration (Zero-MCP Bridge CLI).**
   - `swarm_create` defaults to `topology="peer"` and returns a ready-to-paste `bridgeCli` command (`node "<PLUGIN_ROOT>/bin/cs.mjs" --data-dir "<DATA_DIR>" --swarm "<swarmId>"`).
   - Whenever running alongside Antigravity's native `/swarm`, include that `bridgeCli` command in each native Gemini worker's brief so any MCP-less Gemini peer can directly:
     - Read board & contracts: `<bridgeCli> read --limit 15`
     - Post findings, challenges, or questions: `<bridgeCli> post --author <name> --kind challenge|question|update --to <peer> --content "..."`
     - Directly wake an idle Codex peer: `<bridgeCli> route --from <name> --to <astra-worker> --message "..."`
     - Park non-blocking P2/P3 nitpicks: `<bridgeCli> defer --author <name> --severity P3 --text "..."`
     - Run 0-token prose audit: `<bridgeCli> style-check --file <path> --record`
   - Codex peers can likewise emit `@@MENTION: @peer`, `@@CHALLENGE: @peer`, `@@QUESTION: @peer`, and `@@DEFER [P2|P3]: <detail>` lines. Codex-to-Codex mentions auto-route within `maxAutoHops` (default 2), and bottom-up peer challenges/mentions to Gemini are auto-injected via the `PreInvocation` hook so peer feedback is never ignored.

2. **Prevent Infinite GPT Nitpicking — 3-State Convergence Gate (`pass` / `pass_with_notes` / `block`).**
   - Only **P0** (correctness/math/build/contract failure) or **important P1** (substantive defect) may trigger `gate_review(verdict="block", blockers=[...])`. Code enforces non-empty `blockers[]` on every `block`.
   - When P0 and important P1 are zero, **DO NOT stall convergence**: call `gate_review(verdict="pass_with_notes", deferredNotes=[{severity:"P2"|"P3", text:"..."}])`. This unlocks `strictGate` merges AND parks minor details in the dashboard's **Deferred Notes Parking Lot**.
   - Respect `maxBlockRounds` (default 2): if a unit hits the block cap, escalate cleanly to the user or convert non-critical items to deferred notes.

3. **Prevent GPT Style Contagion — Source Separation + Exit Style Purification Gate.**
   - For coding-only swarms, keep `styleProfile="none"` (zero overhead).
   - For academic papers, reports, or user-facing prose, set `styleProfile="academic-en" | "concise-cn" | "custom"` (and optional `styleGuidePath` / `styleConfigPath`) in `swarm_create` or via the dashboard Governance Bar.
   - **Cross-Discipline DIY Customization (`git pull` safe)**: Users in any field (finance, Chinese engineering theses, medicine, law, humanities) can drop `.cross-swarm/style.json` in their project root (or `~/.gemini/cross-swarm/style.json` globally, or add YAML Frontmatter at the top of their `styleGuidePath` `.md` file) with `"extends": "academic-en" | "concise-cn"` to customize `sentenceLength` (`warn`, `fail`, `maxWarnRatio`, `penaltyCap`), `scoringMode` (`"ratio"` default vs `"count"`), `ignoreParenPatterns`, `extraCliches`, `extraJargon`, `allowTerms`, `disableRules`, and `singleBlockSections`.
   - **Source separation**: Treat GPT audit replies as factual/logical evidence ONLY; NEVER copy GPT's defensive hedging, lawyer-style disclaimers, stacked parenthetical numbers, or internal engineering jargon into final prose.
   - **Exit purification**: Before final delivery, run `style_check(swarmId, filePath=...)` (0 tokens). If it returns `needs_purification`, run a **clean-context purification pass** (a fresh subagent that does NOT read GPT's audit chat history — only the draft + immutable facts + style guide + `style_check` report), preserve every number/fact verbatim, then re-run `style_check` until `Style Gate: PASS`.

4. **Pin Contracts First & Assign `ownedPaths` Territory Locks Before Parallel Coding.**
   - Post interface/scope contracts via `board_post(kind="contract")` (auto-pinned, never evicted, lossless Markdown archived under `board_md/`).
   - Assign disjoint `ownedPaths` to parallel `worktree` coders. `worker_merge(dryRun=false)` enforces matching `dryRun=true` fingerprint, territory compliance, auditor `BLOCK` veto, and `strictGate`.

5. **Never Busy-Poll Slow Reasoning Turns & Open the Dashboard Early.**
   - Call `open_board(swarmId)` right after `swarm_create`.
   - Use `worker_wait(timeoutSec=55)` or the event-driven (`fs.watch`) background `waitCommand` via `run_command(WaitMsBeforeAsync=500)` for heavy `xhigh` turns at 0 token cost.

## Standard Workflows

### A. Native `/swarm` + GPT Peer Collaboration (Flat Multi-Model Swarm)
1. `swarm_create(title, goal, workspace, topology="peer", styleProfile="none"|"academic-en"|"concise-cn")` + `open_board(swarmId)`.
2. Pin shared constraints via `board_post(kind="contract", ...)`.
3. Spawn GPT peer(s) (`worker_spawn(provider="codex", ...)`) and pass the returned `bridgeCli` command in native `/swarm` Gemini workers' briefs so Gemini and GPT peers exchange direct feedback, `@mentions`, and `@@DEFER` notes on one shared board.
4. Keep `maxAutoHops` (default 2) and `maxBlockRounds` (default 2) active to protect quota and guarantee convergence.

### B. Prose / Paper Deliverable with Style Purification Gate
1. Run peer drafting & GPT numerical/logical audit (recording P2/P3 nitpicks in `deferred_notes` instead of stalling).
2. Run `style_check(swarmId, filePath="<draft>")`.
3. If `needs_purification`, spawn a fresh clean-context Gemini subagent (NO GPT audit transcript in context) with the draft + fact sheet + style guide to rewrite prose cleanly, then re-run `style_check` to flip `Style Gate` to `PASS`.
