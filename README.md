# Cross-Swarm (v0.4.0) — Peer Dual-Fleet Antigravity (`/swarm`) × Codex Bridge Plugin

A zero-native-dependency Antigravity plugin for **peer-to-peer dual-fleet cross-agent collaboration** connecting:

- **Antigravity Native `/swarm` & Gemini Peers** (Facilitator + parallel Gemini Neon / Hydrogen / Flash peers via automatic lifecycle hooks & the zero-MCP `bin/cs.mjs` bridge CLI)
- **GPT · Astra Peers** (Local Codex CLI `gpt-6.3-astra` via non-blocking `codex exec --json`, `codex exec resume`, bounded `@mention` routing, and 3-state anti-nitpick convergence gates)
- **Zero-Risk Human-in-the-Loop Manual Slots & Boss Steering** (live Human Steering Notes auto-injected on next turn + 1-click Merge Gate Approval & Deferred Notes triage)

---

## 实战使用指南（Quick-Start Guide）

### 一、看板顶部 5 个常用控制按钮

打开侧边栏看板后，所有高频控场都在顶部两行完成，无需记忆命令：

| 位置 / 按钮 | 作用与用法 |
| :--- | :--- |
| **顶部毛玻璃会话选择器** | 切换历史任务；悬停点击垃圾桶 → **`确认删除`** 可清理已完成会话（仅删插件记录与临时 worktree，**绝不触碰本地项目文件**）。 |
| **`中文 \| EN`** | 顶栏右侧一键切换简体中文 / 英文，偏好持久化保存。 |
| **`严格门禁：开启 / 关闭`** | 高风险改代码时点开：**必须通过补丁预检（Dry-Run）+ 独立审计放行（或用户在「变更与门禁」点「批准合入」）**，系统才允许合并代码。 |
| **`文风门：关闭 / 学术去AI / 中文精炼 / 自定义`** | 点击循环切换出口文风净化模式。纯写代码保持 **`关闭`**；写英文学术稿切 **`学术去AI`**；写中文汇报切 **`中文精炼`**；体检后实时显示 **`已净化`** 或 **`待净化`**。 |
| **`延后备忘 (N)`** | 点击原地展开折叠抽屉，集中查看已放行但暂不修改的 **P2 / P3 次要细节**，随时一键标记 **`已处理`** / **`忽略`** / **`重开`**。 |

> **中途纠偏随时喊停**：切到 **`消息板`** 标签页最底部发一条 **人类指导便签**——点击「仅写入消息板」会在模型下一次调用前经 `PreInvocation` 钩子自动注入；点击「发送并唤醒总控」会立即插话唤醒。

---

### 二、四大高频实战场景（可直接复制的提示词）

#### 场景 1：深度联动原生 `/swarm`（多 Gemini + GPT 平权共享白板）
> 适用：复杂研发、多维度深度调研或论文联合攻坚，希望各 Agent 平等讨论、直接互相质疑和接力。

```text
/swarm 我们要协同完成：[填你的任务目标]。
请先用 cross-swarm 创建一个平权共享白板（topology="peer", maxAutoHops=2, maxBlockRounds=2）并打开看板，把核心边界和目标用 kind="contract" 置顶。
然后按以下分工组建双模型平权蜂群：
1. 在原生 /swarm 里拉起 Gemini 成员（如 worker-a 负责方案/实现，worker-b 负责资料/视觉），并在每个原生 Gemini 成员的 brief 里附上 swarm_create 返回的 bin/cs.mjs 桥接命令，让他们可以直接读板、发质疑、记录延后备忘或直接 route 给 Astra；
2. 同时拉起只读 GPT 成员 astra-auditor（gpt-6.3-astra）担任独立怀疑派审计。
3. 严守防死抠收敛纪律：只有 P0 或重要 P1 才能阻断，其余 P2/P3 细节全部记入延后备忘录并放行。
```

#### 场景 2：学术论文 / 报告写作（开启出口“文风净化门”，切断 GPT 腔传染）
> 适用：论文润色、审稿回复、方法论报告——既要 GPT 严苛查数学/数值，又要成品自然干爽、无防御性叠甲与 AI 腔。

```text
开启一个 Cross-Swarm 写作与审计会话（styleProfile="academic-en"，styleGuidePath="填自定义风格文件路径，没有就省略"）并打开看板：
1. 先将不可变的数据口径和结论红线用 kind="contract" 置顶；
2. 让 GPT（astra-auditor，只读）仅负责事实、逻辑与数值核查——只阻断 P0/重要 P1，次要措辞建议一律用 @@DEFER [P2/P3] 记入延后备忘录并放行；
3. 执笔修改时严禁照抄 GPT 的律师式叠甲、免责括号和工程黑话；
4. 终稿交付前必须先跑 style_check 体检；若状态为待净化，单独开一个不读 GPT 审计历史的干净子代理按体检报告重写表达（严禁改数字和核心事实），复检至 Style Gate: PASS 再交给我。
```
> 若撰写中文材料，将 `styleProfile="academic-en"` 改为 `styleProfile="concise-cn"` 即可。

#### 场景 3：多 Agent 并行写代码（接口契约 + 领地锁 + 三态防死抠门禁）
> 适用：前后端并行开发、制表与画图脚本并行编写，既防文件撞车又防合并冲突。

```text
创建一个严格门禁的 Cross-Swarm（strictGate=true, maxBlockRounds=2, styleProfile="none"）并打开看板：
1. 先用 board_post(kind="contract") 冻结接口契约；
2. 并行派发两个 worktree 模式的 Astra 编码成员并分配互斥领地锁：
   - astra-part1：ownedPaths=["目录A/"]，负责 [任务A]；
   - astra-part2：ownedPaths=["目录B/"]，负责 [任务B]；
3. 编码完成后，由独立审计员检查 worker_diff 并调用 gate_review：
   - 有 P0/重要 P1 才投 block（必填 blockers[]）；
   - 无硬伤时用 verdict="pass_with_notes" 把 P2/P3 小细节存进 deferredNotes[] 并立即放行；
4. 通过 dryRun=true 与门禁后，再执行 worker_merge(dryRun=false, cleanup=true)。
```

#### 场景 4：日常单窗口轻度交叉审查（最省配额）
> 适用：写完一段代码或分析，想请 GPT 快速挑一次真刺、不要无休止拉扯。

```text
打开 Cross-Swarm 看板，派一个只读 astra-auditor（gpt-6.3-astra）审一下 [文件路径]。
要求：只抓 P0 和重要 P1 硬伤；其余无关紧要的 P2/P3 优化点直接用 @@DEFER 记到延后备忘录里、不要反复拉扯。审完给我汇总。
```

---

### 三、使用小贴士

1. **写代码关文风门，写文章开文风门**：纯代码任务保持 `文风门：关闭`，零额外开销；面向人类阅读的文稿再开 `学术去AI` / `中文精炼` / `自定义`。
2. **GPT 连续驳回不收敛时直接拍板**：连续阻断达到上限（默认 2 轮）时，看板会自动弹出收敛告警；切到「变更与门禁」确认无实质硬伤后，直接点绿色 **`批准合入`** 放行，次要细节留在「延后备忘录」里即可。
3. **长报告点 `全文 .md` 侧栏直读**：超过 600 字的审计或评审消息会自动无损落盘至 `board_md/`，在消息卡片上点击 **`全文 .md`** 即可打开完整 Markdown。
4. **原生 `/swarm` 桥接 CLI 常用子命令**：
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

Because `dist/board.html` is tracked in Git and v0.4.0 adds **zero** native C++ or extra runtime dependencies:

### Upgrade Existing Devices (v0.1.0 / v0.2.0 / v0.3.x → v0.4.0)

```bash
cd ~/.gemini/config/plugins/cross-swarm
git pull
```

Then restart/refresh **`cross-swarm_board`** in Antigravity **MCP Servers** settings (or restart Antigravity) so the updated MCP server and `hooks.json` load.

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

### v0.4.0
- **True Equal-Peer Board & Native `/swarm` Bridge CLI (`bin/cs.mjs`)**: Antigravity native `/swarm` workers (which do not mount MCP servers) can directly `read`, `post`, `challenge`, `@mention`, `defer`, `route` to idle Codex peers, and run `style-check`. Codex peers can emit `@@MENTION`, `@@CHALLENGE`, `@@QUESTION`, and `@@DEFER [P2|P3]` directives with bounded `maxAutoHops` auto-routing and `PreInvocation` peer-feedback auto-injection.
- **Anti-Nitpick Convergence Gate (`pass` / `pass_with_notes` / `block` + Deferred Notes Parking Lot)**: `gate_review(verdict="block")` requires concrete P0 or important P1 `blockers[]` in code; non-blocking P2/P3 details are parked via `pass_with_notes` / `deferred_notes` into the dashboard's collapsible **Deferred Notes** drawer; hitting `maxBlockRounds` triggers a convergence escalation notice.
- **Exit Style Purification Gate (`style_check` + Clean-Context Anti-GPT Prose Hygiene)**: Zero-token deterministic prose scanner (`academic-en`, `concise-cn`, or `custom` guide) catches GPT-induced long sentences, parenthetical number dumps, em-dashes, prose boldface, trailing `-ing` participles, AI cliches, and internal engineering jargon.
- **Minimalist Governance Bar Upgrade (EN / 简体中文)**: Integrated **`Style Gate`** and **`Deferred (N)` / `延后备忘 (N)`** cleanly into the Hero Governance Strip.

### v0.3.1
- **Glass Popover Session Switcher & Safe Session Delete**: Frosted-glass Apple HIG × Linear session popover with live status dots, dual-fleet counts, relative timestamps, quick search, and inline 2-step safe delete (`app_delete_swarm`) that stops running jobs and prunes temporary worktrees without touching project files.

### v0.3.0
- **Hard Merge Gates & Separation of Powers**: Mandatory SHA-256 fingerprint-bound `dryRun=true`, independent `gate_review`, `strictGate` enforcement, and 1-click Human Boss Approval.
- **File Territory Locks (`ownedPaths`) & Pinned Lossless Contracts**: Overlap rejection at `worker_spawn`, out-of-bounds edit blocking at `worker_merge`, auto-pinned `goal`/`contract`/`decision`, and lossless Markdown archiving (`board_md/`).
- **Zero-Tax Lifecycle Hooks & Concurrency Hardening**: `hooks.json` (`PostToolUse`, `PreInvocation`, `Stop`), 600ms `swarm.json` write throttling + Windows lock retry, `fs.watch` in `bin/wait-job.mjs`, `sinceVersion` delta polling, and cross-platform `detached: true` process-group fix.
- **Apple HIG × Linear × Vercel/Stripe Bilingual Dashboard**: Crisp 14px SVG icon system, Dark/Light themes, persistent **EN / 中文** switcher, Cards/Compact density toggle, Pinned Contracts Deck, and 3-Stage Merge Gate Pipeline.
