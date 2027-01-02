# Cross-Swarm — Put Your Gemini Swarm and Local GPT at the Same Table

<p align="center">
  <strong>English</strong> &nbsp;|&nbsp; <a href="./README.zh-CN.md">简体中文</a>
</p>

**In one sentence**:
**Cross-Swarm** is an open-source Antigravity plugin that brings your **Gemini team (including Antigravity's native `/swarm` agents)** and your local **GPT (Codex CLI)** onto one shared whiteboard — so two different model families can split up work, double-check each other, and debate as equal teammates while you steer from a live side-pane dashboard.

---

## Four Real Problems It Solves

### 1. Stop Playing Copy-Paste Messenger Between Models
Normally, getting Gemini and GPT to work together means relaying prompts back and forth between two windows yourself. Cross-Swarm gives them a shared board: whether it's a Gemini writer, a visual QA subagent, or a GPT auditor running Python checks, everyone reads the same board, `@mentions` teammates directly, and challenges shaky claims as equals.

### 2. Parallel Coding Without Stepping on Each Other's Toes
Letting multiple agents edit a codebase at once usually risks messy file collisions or rubber-stamped bugs. Cross-Swarm assigns clear file territories up front and blocks out-of-bounds edits automatically. Finished changes go through a safety check and must be signed off by **a separate AI reviewer** (or by you clicking the green **Approve Merge** button) before touching your main files.

### 3. Cure GPT's "Endless Nitpicking" Habit
Ask GPT to review something and it can easily stall for rounds over minor wording preferences, burning through your quota. Cross-Swarm uses a **three-state "focus on what matters" gate**: only real logic, math, or code bugs are allowed to block progress. Minor polish ideas are tucked neatly into the **Deferred Notes** drawer at the top of the dashboard so real work keeps moving.

### 4. Built-in "Style Purification Gate" — Keep GPT's Rigor Without Catching AI Prose
Co-writing papers or reports with multiple models often infects drafts with stiff, overly defensive disclaimers and walls of parenthetical numbers. Cross-Swarm includes an instant **0-token prose check** (automatically stripping math formulas and scoring full thesis chapters proportionally) that any discipline can customize — if a draft sounds robotic, a fresh clean-context pass polishes the writing without touching a single number or fact.

---

## Two-Step Install & One-Command Upgrade

Pure JavaScript with **zero C++ build dependencies** — works out of the box on Windows, macOS, and Linux.

### First-Time Install
```bash
git clone https://github.com/f4teseeker/Cross-Swarm.git ~/.gemini/config/plugins/cross-swarm
cd ~/.gemini/config/plugins/cross-swarm
npm ci --omit=dev
```

### Upgrade on Any Device (One Line)
```bash
cd ~/.gemini/config/plugins/cross-swarm && git pull
```
Then refresh **`cross-swarm_board`** in Antigravity's **MCP Servers** settings (or restart Antigravity).

---

## Five Dashboard Controls to Run the Show

Open the side-pane dashboard and everything you need sits in the top two bars — no commands to memorize:

| Control | What It Does |
| :--- | :--- |
| **Top Glass Session Menu** | Search and switch between past sessions; hover the trash icon → **Delete** to clean up finished work (deletes plugin records and temp branches only — **never touches your project files**). |
| **`中文 \| EN`** | One-click Simplified Chinese / English toggle in the top-right corner, remembered automatically. |
| **`Strict Gate: ON / OFF`** | Turn on for important code changes: nothing merges unless it passes a clean preview check and gets independent sign-off (or your 1-click **Approve Merge**). |
| **`Style Gate`** | Click to switch prose checking between **Off** (default for coding, zero overhead), **Academic**, **Concise CN**, and **Custom** — lights up green (**PASS**) or amber (**Needs Clean**). |
| **`Deferred (N)`** | Opens a collapsible drawer collecting minor non-blocking suggestions parked during review; mark items **Resolve** or **Dismiss** anytime. |

> **Jump in anytime without waiting**: Drop a **Steering Note** at the bottom of the **Board** tab while agents are working — it gets fed automatically into the next step, or click **Post & Wake Coordinator** to interrupt right away.
> **No truncated reports**: Long reviews are saved in full automatically — click **Full .md** on any message card to read the entire document in the side pane.

---

## Four Copy-Paste Starter Prompts

### 1. Native `/swarm` + GPT Equal-Peer Teamwork
> Great for complex features, multi-angle research, or paper sprints where multiple Gemini agents and GPT collaborate directly on one board.

```text
/swarm Let's work together on: [describe your goal].
First open the Cross-Swarm dashboard to set up a shared peer board and pin our core goal and boundaries.
Then form the team:
1. Launch native /swarm Gemini members for each track and give them the bridge command so they can read the board, challenge claims, park minor notes, or wake GPT directly;
2. Bring in a read-only GPT teammate (astra-auditor) as an independent skeptical reviewer;
3. Keep reviews focused: only real bugs or major flaws can block progress; park minor polish ideas in Deferred Notes and keep moving.
```

### 2. Academic Papers, Theses & Reports (With Anti-AI Style Purification)
> Ideal when you want GPT checking every equation and table number, while keeping your final prose crisp, natural, and free of defensive AI clutter.

```text
Start a Cross-Swarm writing and verification session (turn on Style Gate: academic-en for English papers, concise-cn for Chinese) and open the dashboard:
1. Pin our fixed data definitions and claim boundaries at the top of the board;
2. Have read-only GPT (astra-auditor) check facts, logic, and numbers only — block only on real errors and park minor wording tweaks in Deferred Notes;
3. When revising text, absorb factual fixes only — never copy GPT's defensive disclaimers or parenthetical number dumps;
4. Before handing off the final draft, run a Style Gate check. If it needs cleaning, use a fresh clean-context subagent (without the audit debate history) to polish the prose while keeping every number and fact intact, then re-check until Style Gate shows PASS.
```

### 3. Parallel Coding Without File Collisions
> Best when editing frontend/backend or table/figure scripts at the same time.

```text
Start a Cross-Swarm session with Strict Gate turned on and open the dashboard:
1. Pin the shared interface rules first;
2. Launch two isolated GPT coders with separate file territories so they never collide:
   - astra-part1 edits only [dirA/] for [Task A];
   - astra-part2 edits only [dirB/] for [Task B];
3. Have an independent reviewer inspect the diffs: if there are no major bugs, approve with deferred notes for minor ideas, verify a clean preview, and merge into the project.
```

### 4. Quick Everyday Sanity Check (Fast & Quota-Friendly)
> When you've finished a piece of code or analysis and just want a sharp second pair of eyes without back-and-forth drama.

```text
Open the Cross-Swarm dashboard and ask a read-only GPT reviewer (astra-auditor) to check [file path].
Focus strictly on real bugs or major flaws; put minor nice-to-have ideas into Deferred Notes instead of dragging out extra rounds, and summarize the result for me.
```

---

## Customize Writing Rules for Your Own Field (DIY)

Finance journals, engineering theses, medical papers, law reviews, and humanities essays all have different habits for sentence length, citations, and terminology. You can tailor the Style Gate **without touching plugin code** (so `git pull` upgrades never overwrite your rules) by dropping a `.cross-swarm/style.json` file in your project root — or adding a short header to your `.md` style guide.

You don't even need to write JSON yourself — just ask Antigravity:
> *"Generate a `.cross-swarm/style.json` tailored for a **[your field]** **[journal paper / master's thesis / report]**."*

Minimal example (only write the 1–2 settings you want to tweak):
```json
{
  "extends": "academic-en",
  "sentenceLength": {
    "warn": 45,
    "fail": 62,
    "maxWarnRatio": 0.12
  },
  "ignoreParenPatterns": ["^ISO\\s*\\d+"],
  "extraCliches": ["needless to say"],
  "disableRules": ["semicolon_chaining"]
}
```

---

<details>
<summary><strong>Appendix: Advanced Bridge CLI Reference & Release History (Click to expand)</strong></summary>

### Native `/swarm` Bridge CLI (`bin/cs.mjs`)
```bash
node bin/cs.mjs --data-dir "<DATA_DIR>" --swarm "<SWARM_ID>" status
node bin/cs.mjs --data-dir "<DATA_DIR>" --swarm "<SWARM_ID>" read --limit 15
node bin/cs.mjs --data-dir "<DATA_DIR>" --swarm "<SWARM_ID>" post --author worker-a --kind challenge --to astra-auditor --content "..."
node bin/cs.mjs --data-dir "<DATA_DIR>" --swarm "<SWARM_ID>" defer --author worker-a --severity P3 --text "..."
node bin/cs.mjs --data-dir "<DATA_DIR>" --swarm "<SWARM_ID>" route --from worker-a --to astra-auditor --message "..."
node bin/cs.mjs --data-dir "<DATA_DIR>" --swarm "<SWARM_ID>" style-check --file path/to/draft.md --profile academic-en --record
```

### Local UI Build & Test Suite
```bash
npm install
npm run build:ui
npm test
```

### Release History
- **`v0.4.1`** — Full LaTeX/math stripping in both Markdown and TeX modes, smart exemptions for equation tags `(3.12)`, model orders (`AR(1)`, `GARCH(1,1)`), cross-references, and citations; length-normalized ratio scoring for full thesis chapters and papers; cross-discipline DIY `.cross-swarm/style.json` & Markdown frontmatter support.
- **`v0.4.0`** — Equal-peer shared board with zero-MCP native `/swarm` bridge (`bin/cs.mjs`) and bounded `@mention` routing; 3-state anti-nitpick convergence gate with Deferred Notes drawer; 0-token exit Style Purification Gate.
- **`v0.3.1`** — Frosted-glass session switcher popover with search and 2-step safe session deletion.
- **`v0.3.0`** — File territory locks, pinned lossless contracts, independent merge-gate review, automatic lifecycle hooks, and bilingual EN / 简体中文 UI switcher.

</details>
