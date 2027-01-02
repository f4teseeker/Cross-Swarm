# Cross-Swarm (v0.4.1) — Peer Dual-Fleet Antigravity (`/swarm`) × Codex Bridge Plugin

<p align="center">
  <strong>English</strong> &nbsp;|&nbsp; <a href="./README.zh-CN.md">简体中文</a>
</p>

A zero-native-dependency Antigravity plugin for **peer-to-peer dual-fleet cross-agent collaboration** connecting:

- **Antigravity Native `/swarm` & Gemini Peers** — Facilitator + parallel Gemini Neon / Hydrogen / Flash peers via automatic lifecycle hooks and the zero-MCP `bin/cs.mjs` bridge CLI.
- **GPT · Astra Peers** — Local Codex CLI (`gpt-6.3-astra`) via non-blocking `codex exec --json`, persistent multi-turn `codex exec resume`, bounded `@mention` routing, and 3-state anti-nitpick convergence gates.
- **Human-in-the-Loop Manual Slots & Boss Steering** — Live Human Steering Notes auto-injected on the next invocation, 1-click Merge Gate Approval, and Deferred Notes triage.

---

## Quick-Start Guide

### 1. Five Dashboard Controls at a Glance

Open the side-pane dashboard (`open_board`) to control the entire swarm visually without memorizing commands:

| Control | What It Does |
| :--- | :--- |
| **Top Glass Session Switcher** | Switch between swarm sessions, view live fleet/round status, filter by name/workspace, or hover the trash icon → **Delete** to remove completed sessions (removes plugin records & temporary worktrees only — **never touches local project files**). |
| **`中文 \| EN` Switcher** | One-click Simplified Chinese / English toggle in the top bar, persisted across reloads. |
| **`Strict Gate: ON / OFF`** | Enable on high-stakes coding tasks: blocks `worker_merge(dryRun=false)` in code until a fingerprint-matched `dryRun` passes AND either an independent auditor signs `pass` / `pass_with_notes` OR you click **Approve Merge** in **Diffs & Gate**. |
| **`Style Gate` Pill** | Click to cycle exit prose hygiene profiles: **Off** (coding default, zero overhead) / **Academic** (`academic-en`) / **Concise CN** (`concise-cn`) / **Custom**. Displays live green **PASS** or amber **Needs Clean** status after `style_check`. |
| **`Deferred (N)` Parking Lot** | Click to open an inline collapsible drawer holding non-blocking **P2 / P3** nitpicks parked by auditors so work converges smoothly. Mark items **Resolve**, **Dismiss**, or **Reopen** in one click. |

> **Mid-flight Steering**: Open the **Board** tab and post a **Steering Note** at the bottom — **Queue Note** auto-injects it into the next model invocation via the `PreInvocation` hook; **Post & Wake Coordinator** interrupts and wakes the active session immediately.

---

### 2. Four Ready-to-Use Workflows (Copy-Paste Prompts)

#### Workflow A — Native `/swarm` + GPT Equal-Peer Collaboration
> Best for complex engineering, multi-angle research, or paper sprints where Gemini and GPT peers should challenge and collaborate directly on one shared board.

```text
/swarm We are collaborating on: [describe your task].
First create a Cross-Swarm peer board (topology="peer", maxAutoHops=2, maxBlockRounds=2), open the live dashboard, and pin our core constraints as kind="contract".
Then form our dual-model peer swarm:
1. Launch native /swarm Gemini peers (e.g. worker-a for implementation/drafting, worker-b for research/visuals) and include the bridgeCli command returned by swarm_create in each worker's brief so they can directly read the board, post challenges, park deferred notes, or route to Astra without MCP;
2. Spawn a read-only GPT peer astra-auditor (gpt-6.3-astra) for independent skeptical verification;
3. Enforce anti-nitpick convergence: only P0 or important P1 defects may block; park all P2/P3 details in Deferred Notes and allow progress.
```

#### Workflow B — Academic Paper / Report Writing with Exit Style Purification Gate
> Best for manuscripts, referee responses, and reports — captures GPT's mathematical/logical rigor while completely eliminating GPT-style hedging, parenthetical number dumps, and report jargon.

```text
Start a Cross-Swarm writing & audit session (styleProfile="academic-en", styleGuidePath="[optional path to custom style guide]") and open the dashboard:
1. Pin immutable data definitions and claim boundaries via board_post(kind="contract");
2. Dispatch read-only GPT (astra-auditor) strictly for factual, logical, and numerical checks — block only on P0 or important P1 defects, and park minor phrasing suggestions via @@DEFER [P2/P3];
3. When editing prose, absorb factual corrections only — never copy GPT's lawyer-style disclaimers, stacked qualifiers, or internal engineering jargon into final text;
4. Before final delivery, run style_check. If flagged Needs Clean, spawn a clean-context purification subagent (WITHOUT GPT's audit chat history) to rewrite prose cleanly while keeping every number and fact intact, then re-run style_check until Style Gate: PASS.
```
> For Simplified Chinese deliverables, switch `styleProfile="academic-en"` to `styleProfile="concise-cn"`.

#### Workflow C — Parallel Coding with Territory Locks & 3-State Merge Gate
> Best for simultaneous multi-module edits where overlapping files and silent regressions must be impossible.

```text
Create a strict-gate Cross-Swarm (strictGate=true, maxBlockRounds=2, styleProfile="none") and open the dashboard:
1. Freeze interfaces first with board_post(kind="contract");
2. Spawn parallel worktree Codex coders with disjoint ownedPaths territory locks:
   - astra-part1: ownedPaths=["dirA/"] for [Task A];
   - astra-part2: ownedPaths=["dirB/"] for [Task B];
3. Once coding completes, have an independent auditor inspect worker_diff and sign gate_review:
   - Use verdict="block" ONLY with concrete P0/important P1 blockers[];
   - When P0/P1 are clear, sign verdict="pass_with_notes" and park minor P2/P3 suggestions in deferredNotes[];
4. Verify worker_merge(dryRun=true), then apply cleanly with worker_merge(dryRun=false, cleanup=true).
```

#### Workflow D — Lightweight Single-Window Cross-Review
> Best for quick, quota-friendly verification of finished code or analysis.

```text
Open the Cross-Swarm dashboard and spawn a read-only astra-auditor (gpt-6.3-astra) to review [target file(s)].
Focus strictly on P0 and important P1 defects; park non-blocking P2/P3 polish items via @@DEFER instead of dragging out extra rounds. Summarize the findings for me when done.
```

---

### 3. Cross-Discipline DIY Style Rules (`v0.4.1`)

Different disciplines (financial econometrics, engineering dissertations, medicine, law, humanities) have very different conventions for sentence length, notation, and terminology. You can customize `style_check` **without editing plugin code** (100% preserved across `git pull` upgrades) via either:

1. **Workspace JSON**: `<your-project>/.cross-swarm/style.json` (or user-global `~/.gemini/cross-swarm/style.json`), OR
2. **Single Dual-Use Markdown**: Add YAML Frontmatter at the top of your `styleGuidePath` `.md` file so one file configures **both** the 0-token deterministic scanner and the prose instructions for the purification subagent.

All fields are optional and inherit via `"extends": "academic-en"` or `"extends": "concise-cn"`:

```json
{
  "extends": "concise-cn",
  "scoringMode": "ratio",
  "sentenceLength": {
    "warn": 95,
    "fail": 130,
    "maxWarnRatio": 0.12,
    "maxFailRatio": 0.04,
    "penaltyCap": 28
  },
  "singleBlockSections": ["Introduction", "Conclusion"],
  "ignoreParenPatterns": ["^\\d+\\.\\d+$", "^GB/T\\s*"],
  "extraCliches": ["needless to say"],
  "extraJargon": ["internal-lab-tag"],
  "allowTerms": ["Row 3"],
  "disableRules": ["semicolon_chaining"]
}
```

> Tip: You don't even have to write JSON by hand — just tell Antigravity: *"Generate a `.cross-swarm/style.json` tailored for a [your discipline & language] thesis/journal paper."*

---

### 4. Practical Tips & Zero-MCP Bridge CLI

1. **Keep Style Gate Off for pure code, On for human-facing prose**: Zero overhead during engineering; deterministic anti-GPT protection during writing.
2. **Break perfectionist loops in one click**: If an auditor hits `maxBlockRounds` (default 2), the dashboard displays a convergence alert — open **Diffs & Gate**, verify no true P0 remains, and click **Approve Merge**.
3. **Read long audits without truncation**: Board posts over 600 characters are archived automatically to `board_md/`. Click **Full .md** on any card to open the complete report in the side pane.
4. **Native `/swarm` Bridge CLI (`bin/cs.mjs`) Reference**:
   ```bash
   node bin/cs.mjs --data-dir "<DATA_DIR>" --swarm "<SWARM_ID>" status
   node bin/cs.mjs --data-dir "<DATA_DIR>" --swarm "<SWARM_ID>" read --limit 15
   node bin/cs.mjs --data-dir "<DATA_DIR>" --swarm "<SWARM_ID>" post --author worker-a --kind challenge --to astra-auditor --content "..."
   node bin/cs.mjs --data-dir "<DATA_DIR>" --swarm "<SWARM_ID>" defer --author worker-a --severity P3 --text "..."
   node bin/cs.mjs --data-dir "<DATA_DIR>" --swarm "<SWARM_ID>" route --from worker-a --to astra-auditor --message "..."
   node bin/cs.mjs --data-dir "<DATA_DIR>" --swarm "<SWARM_ID>" style-check --file path/to/draft.tex --profile academic-en --record
   ```

---

## Multi-Device Sync & Installation

Because `dist/board.html` is tracked in Git and v0.4.1 adds **zero** native C++ or extra runtime dependencies:

### Upgrade Existing Devices (`v0.1.x` – `v0.4.0` → `v0.4.1`)

```bash
cd ~/.gemini/config/plugins/cross-swarm
git pull
```

Then refresh **`cross-swarm_board`** in Antigravity **MCP Servers** settings (or restart Antigravity) so the updated MCP server and `hooks.json` load.

### First-Time Setup on a Brand-New Device

```bash
git clone https://github.com/f4teseeker/Cross-Swarm.git ~/.gemini/config/plugins/cross-swarm
cd ~/.gemini/config/plugins/cross-swarm
npm ci --omit=dev
```

### Development / Rebuild UI

```bash
npm install
npm run build:ui
npm test
```

---

## Release Notes

### v0.4.1
- **Full Math & Academic Notation Filtering in `.md` & `.tex`**: Strips display/inline LaTeX math (`$$...$$`, `$...$`, `\[...\]`, `\(...\)`, `amsmath` blocks, Word `<m:oMath>`) in Markdown as well as TeX, preserves escaped `\%` safely when stripping TeX comments, and exempts equation tags `(3.12)`, model orders (`AR(1)`, `GARCH(1,1)`), cross-references `(Table 2)`, and author-year citations from parenthetical number counts while still catching prose p-value/statistic dumps.
- **Length-Normalized Ratio Scoring for Long Chapters & Full Papers**: Replaces uncapped absolute-count deductions with document-length-normalized ratio thresholds (`scoringMode: "ratio"` default, per-category `penaltyCap`, and 90-char warn / 125-char fail baseline for `concise-cn`) so 150–400 sentence thesis chapters and journal papers score smoothly without collapsing to 0.
- **Cross-Discipline DIY Style Configuration**: Supports layered, `git pull`-safe customization via `<workspace>/.cross-swarm/style.json`, `~/.gemini/cross-swarm/style.json`, `styleConfigPath`, or YAML Frontmatter inside `styleGuidePath` `.md` files (`extends`, `sentenceLength`, `singleBlockSections`, `ignoreParenPatterns`, `extraCliches`, `extraJargon`, `allowTerms`, `disableRules`).

### v0.4.0
- **Equal-Peer Board & Native `/swarm` Bridge CLI (`bin/cs.mjs`)**: MCP-less Antigravity native `/swarm` workers can directly `read`, `post`, `challenge`, `@mention`, `defer`, `route` to idle Codex peers, and run `style-check`. Codex peers can emit `@@MENTION`, `@@CHALLENGE`, `@@QUESTION`, and `@@DEFER [P2|P3]` directives with bounded `maxAutoHops` auto-routing and `PreInvocation` peer-feedback auto-injection.
- **3-State Anti-Nitpick Convergence Gate (`pass` / `pass_with_notes` / `block` + Deferred Notes Parking Lot)**: `gate_review(verdict="block")` enforces non-empty P0/important P1 `blockers[]` in code; non-blocking P2/P3 items park cleanly into the dashboard's collapsible **Deferred Notes** drawer; hitting `maxBlockRounds` triggers a convergence alert.
- **Exit Style Purification Gate (`style_check` + Clean-Context Anti-GPT Prose Hygiene)**: Zero-token deterministic prose scanner (`academic-en`, `concise-cn`, or `custom` guide) catches GPT-induced long sentences, parenthetical number dumps, em-dashes, prose boldface, trailing `-ing` participles, AI cliches, and leaked engineering jargon.
- **Minimalist Governance Bar Upgrade (EN / 简体中文)**: Integrated **Style Gate** and **Deferred (N)** cleanly into the Hero Governance Strip.

### v0.3.1
- **Glass Popover Session Switcher & Safe Session Delete**: Frosted-glass Apple HIG × Linear session popover with live status dots, dual-fleet counts, relative timestamps, live search, and inline 2-step safe delete (`app_delete_swarm`) that stops running jobs and prunes temporary worktrees without touching project files.

### v0.3.0
- **Hard Merge Gates & Separation of Powers**: Mandatory SHA-256 fingerprint-bound `dryRun=true`, independent `gate_review`, `strictGate` enforcement, and 1-click Human Boss Approval.
- **File Territory Locks (`ownedPaths`) & Pinned Lossless Contracts**: Overlap rejection at `worker_spawn`, out-of-bounds edit blocking at `worker_merge`, auto-pinned `goal`/`contract`/`decision`, and lossless Markdown archiving (`board_md/`).
- **Zero-Tax Lifecycle Hooks & Concurrency Hardening**: `hooks.json` (`PostToolUse`, `PreInvocation`, `Stop`), 600ms `swarm.json` write throttling + Windows lock retry, `fs.watch` in `bin/wait-job.mjs`, `sinceVersion` delta polling, and cross-platform `detached: true` process-group fix.
- **Apple HIG × Linear × Vercel/Stripe Bilingual Dashboard**: Crisp 14px SVG icon system, Dark/Light themes, persistent **EN / 中文** switcher, Cards/Compact density toggle, Pinned Contracts Deck, and 3-Stage Merge Gate Pipeline.
