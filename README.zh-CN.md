# Cross-Swarm (v0.4.1) — Antigravity (`/swarm`) × Codex 双舰队平权协作插件

<p align="center">
  <a href="./README.md">English</a> &nbsp;|&nbsp; <strong>简体中文</strong>
</p>

一款零 C++ 原生依赖的 Antigravity 插件，用于在统一共享白板上连接并治理双模型多智能体协作：

- **Antigravity 原生 `/swarm` 与 Gemini 成员**：通过生命周期钩子与免 MCP 的 `bin/cs.mjs` 桥接命令行，把原生 `/swarm` 里的 Gemini（Neon / Hydrogen / Flash）平权成员直接接入共享白板。
- **GPT · Astra 成员**：通过非阻塞本地 Codex CLI（`gpt-6.3-astra`）、持久化多轮缓存恢复（`codex exec resume`）、有界 `@mention` 自动路由与三态防死抠收敛门禁深度协作。
- **人工介入与人类实时控场**：支持零自动化人工槽位、看板「人类指导便签」自动注入下一轮模型调用、一键合并审批与延后备忘录管理。

---

## 实战使用指南

### 一、看板顶部 5 个常用控制按钮

打开侧边栏看板（`open_board`）后，所有高频控场都在顶部两行完成，无需记忆命令：

| 位置 / 按钮 | 作用与用法 |
| :--- | :--- |
| **顶部毛玻璃会话选择器** | 切换历史任务、查看双舰队实时状态与轮次、按名称/目录检索；悬停点击垃圾桶 → **`确认删除`** 可清理已完成会话（仅删插件记录与临时 worktree，**绝不触碰本地项目文件**）。 |
| **`中文 \| EN`** | 顶栏右侧一键切换简体中文 / 英文界面，偏好持久化保存。 |
| **`严格门禁：开启 / 关闭`** | 高风险改代码时点开：**必须通过当前内容指纹的补丁预检（Dry-Run）+ 独立审计放行（或你在「变更与门禁」点「批准合入」）**，代码层才允许合并。 |
| **`文风门：关闭 / 学术去AI / 中文精炼 / 自定义`** | 点击循环切换出口文风净化模式。纯写代码保持 **`关闭`**（零开销）；写英文学术稿切 **`学术去AI`**；写中文汇报切 **`中文精炼`**；体检后实时显示绿标 **`已净化`** 或黄标 **`待净化`**。 |
| **`延后备忘 (N)`** | 点击原地展开折叠抽屉，集中查看已放行但暂不修改的 **P2 / P3 次要细节**，随时一键标记 **`已处理`** / **`忽略`** / **`重开`**。 |

> **中途纠偏随时喊停**：切到 **`消息板`** 标签页最底部发一条 **人类指导便签**——点击「仅写入消息板」会在模型下一次调用前经 `PreInvocation` 钩子自动注入；点击「发送并唤醒总控」会立即插话打断。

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

### 三、跨学科 DIY 文风规则自定义（`v0.4.1`）

不同学科（金融计量、中文工科硕博论文、医学、法学、人文社科）对句长、括号编号、分号和术语的容忍度差异很大。你无需修改插件源码（`git pull` 升级插件永远不会覆盖个人规则），可通过以下任意一种方式按学科自由定制：

1. **项目级 JSON**：在项目根目录放置 `.cross-swarm/style.json`（或全局默认 `~/.gemini/cross-swarm/style.json`）；
2. **一份 Markdown 双用**：直接在 `styleGuidePath`（`.md` 写作风格卡）最顶部加入 YAML Frontmatter，同一份文件同时驱动 **0-Token 确定性体检参数** 与 **净化子代理的改写准则**。

所有字段均为可选，支持通过 `"extends": "academic-en"` 或 `"extends": "concise-cn"` 增量继承、只改自己关心的几项：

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
  "extraCliches": ["毋庸置疑", "不难发现"],
  "extraJargon": ["内部实验标签"],
  "allowTerms": ["Row 3"],
  "disableRules": ["semicolon_chaining"]
}
```

> 省心提示：你甚至不需要手写 JSON——直接对 Antigravity 说一句：“我是 [XX 学科] 的 [中文硕博论文 / 英文期刊论文]，帮我生成一份适合本学科的 `.cross-swarm/style.json`”即可自动配好。

---

### 四、使用小贴士与桥接命令行速查

1. **写代码关文风门，写文章开文风门**：纯代码任务保持 `文风门：关闭`，零额外开销；面向人类阅读的文稿再开 `学术去AI` / `中文精炼` / `自定义`。
2. **GPT 连续驳回不收敛时直接拍板**：连续阻断达到上限（默认 2 轮）时，看板会自动弹出收敛告警；切到「变更与门禁」确认无实质硬伤后，直接点绿色 **`批准合入`** 放行，次要细节留在「延后备忘录」里即可。
3. **长报告点 `全文 .md` 侧栏直读**：超过 600 字的审计或评审消息会自动无损落盘至 `board_md/`，在消息卡片上点击 **`全文 .md`** 即可打开完整 Markdown。
4. **原生 `/swarm` 免 MCP 桥接 CLI（`bin/cs.mjs`）常用命令**：
   ```bash
   node bin/cs.mjs --data-dir "<DATA_DIR>" --swarm "<SWARM_ID>" status
   node bin/cs.mjs --data-dir "<DATA_DIR>" --swarm "<SWARM_ID>" read --limit 15
   node bin/cs.mjs --data-dir "<DATA_DIR>" --swarm "<SWARM_ID>" post --author worker-a --kind challenge --to astra-auditor --content "..."
   node bin/cs.mjs --data-dir "<DATA_DIR>" --swarm "<SWARM_ID>" defer --author worker-a --severity P3 --text "..."
   node bin/cs.mjs --data-dir "<DATA_DIR>" --swarm "<SWARM_ID>" route --from worker-a --to astra-auditor --message "..."
   node bin/cs.mjs --data-dir "<DATA_DIR>" --swarm "<SWARM_ID>" style-check --file path/to/draft.tex --profile academic-en --record
   ```

---

## 安装与多设备一键同步

因为 `dist/board.html` 已随仓库跟踪，且 `v0.4.1` 保持**零 C++ 原生依赖、零新增运行依赖**：

### 已有设备升级（`v0.1.x` – `v0.4.0` → `v0.4.1`）

```bash
cd ~/.gemini/config/plugins/cross-swarm
git pull
```

拉取后在 Antigravity 的 **MCP Servers** 设置中刷新 **`cross-swarm_board`**（或重启 Antigravity）即可加载新版服务端与 `hooks.json`。

### 全新设备首次安装

```bash
git clone https://github.com/f4teseeker/Cross-Swarm.git ~/.gemini/config/plugins/cross-swarm
cd ~/.gemini/config/plugins/cross-swarm
npm ci --omit=dev
```

### 本地开发与测试

```bash
npm install
npm run build:ui
npm test
```

---

## 版本更新日志

### v0.4.1
- **Markdown 与 TeX 全量公式剥离及学术符号白名单**：在 Markdown 与纯文本模式同步剥离块级/行内 LaTeX 公式（`$$...$$`、`$...$`、`\[...\]`、`\(...\)`、`amsmath` 环境与 Word `<m:oMath>`），修复 TeX 注释剥离对转义百分号 `\%` 的误截断，自动豁免公式编号 `(3.12)`、模型阶数（`AR(1)`、`GARCH(1,1)`）、图表交叉引用 `(Table 2)` / `（图 3-1）` 与作者年份引文，同时精准保留对正文括号统计量/p 值轰炸的检出。
- **长篇章节与整篇论文自适应占比计分（Ratio-Based Scoring）**：默认按总句数占比 + 分项扣分上限（`penaltyCap`）计分，并将 `concise-cn` 默认长句预警放宽至 90 字（严重超长 125 字），彻底解决 150+ 句硕博论文整章检测因绝对句数累加直接扣到 0 分的问题。
- **跨学科零改源码 DIY 文风配置接口**：支持 `<workspace>/.cross-swarm/style.json`、`~/.gemini/cross-swarm/style.json`、`styleConfigPath` 以及 `styleGuidePath` Markdown 顶部 YAML Frontmatter 分层覆盖（支持 `extends`、`sentenceLength`、`singleBlockSections`、`ignoreParenPatterns`、`extraCliches`、`extraJargon`、`allowTerms`、`disableRules`）。

### v0.4.0
- **平权共享白板与原生 `/swarm` 桥接 CLI（`bin/cs.mjs`）**：无 MCP 的 Antigravity 原生 `/swarm` 成员可直接读板、发帖、发质疑、`@mention`、记入延后备忘、直接唤醒空闲 Codex 成员及执行文风体检；Codex 成员支持 `@@MENTION` / `@@CHALLENGE` / `@@QUESTION` / `@@DEFER [P2|P3]` 指令，Codex 之间在 `maxAutoHops` 内自动路由，底层发给 Gemini 的质疑经 `PreInvocation` 钩子自动注入。
- **防死抠三态收敛门禁（`pass` / `pass_with_notes` / `block` + 延后备忘录）**：代码强制要求 `block` 必须附带非空 P0/重要 P1 `blockers[]`；P2/P3 次要细节通过 `pass_with_notes` / `deferred_notes` 自动收拢进看板折叠抽屉并立刻放行；达到 `maxBlockRounds` 阻断上限时弹出收敛告警。
- **出口文风净化门（`style_check` + 干净上下文去 AI 腔）**：0 Token 确定性体检引擎（支持 `academic-en`、`concise-cn`、`custom` 风格卡），定量捕获超长句、括号数字轰炸、破折号、正文加粗、尾随 `-ing` 分词、AI 套话及内部工程黑话。
- **治理栏极简升级（中 / 英双语）**：顶部治理条原地融合 **`文风门`** 切换状态与 **`延后备忘 (N)`** 折叠抽屉。

### v0.3.1
- **毛玻璃悬浮会话选择器与行内两步安全删除**：以 Apple HIG × Linear 风格毛玻璃浮层替代原生 `<select>`，展示实时状态点、双舰队节点数、相对时间与快速搜索，支持行内两步安全删除（`app_delete_swarm`），自动清理临时工作树且绝不触碰本地项目文件。

### v0.3.0
- **硬合并门禁与权责分离**：合入前强制校验当前内容指纹的 `dryRun=true`，新增独立审计 `gate_review`（代码禁止自审）、`strictGate` 开关与人类一键批准合入。
- **文件领地锁（`ownedPaths`）与置顶无损契约**：并行派活拦截重叠路径、合入拦截越界改动、`goal` / `contract` / `decision` 自动置顶、长消息自动无损落盘至 `board_md/`。
- **免打卡生命周期钩子与并发加固**：接入 `hooks.json`（`PostToolUse` / `PreInvocation` / `Stop`）、600ms 写节流与 Windows 锁重试、`fs.watch` 事件驱动唤醒、`sinceVersion` 增量跳过与非 Windows `detached: true` 进程组修复。
- **Apple HIG × Linear × Vercel/Stripe 双语看板**：统一 14px 矢量线性图标、深浅双主题、`中文 | EN` 持久化切换、卡片/紧凑列表切换、置顶契约区与三段式合并门禁流水线。
