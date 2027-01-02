# Cross-Swarm — 让 Gemini 蜂群和本地 GPT 在同一张桌子上并肩干活

<p align="center">
  <a href="./README.md">English</a> &nbsp;|&nbsp; <strong>简体中文</strong>
</p>

**一句话介绍**：
**Cross-Swarm** 是一款运行在 Antigravity 里的开源协作插件。它把 **Gemini 团队（包括 Antigravity 原生 `/swarm` 多智能体）** 和你电脑上的 **GPT（Codex CLI）** 拉进同一块共享白板，让两个不同家族的大模型像平级同事一样分工、互查、辩论，由你坐在侧边栏看板前随时控场拍板。

---

## 它解决了哪 4 个最真实的痛点？

### 1. 告别“人肉传话筒”，两个模型真正平起平坐
以前想让 Gemini 和 GPT 配合，往往得在两个窗口之间来回复制粘贴。Cross-Swarm 给它们搭了一块公共白板：无论是写方案的 Gemini、看图挑刺的视觉子代理，还是用 Python 跑验算的 GPT，都能直接读白板、`@` 对方提质疑、互相纠错，不再只靠一个主控单向派活。

### 2. 并行改代码不撞车，合入前先过“安全门”
多个 AI 同时改一个项目，最怕改乱同一个文件，或者自己写完自己点头放行。Cross-Swarm 要求并行写代码前先划好各自的“文件领地”，越界改动直接拦下；写完必须经过预检和**另一位独立 AI 审计员**签字（或者你在面板上点一下绿色的 **「批准合入」**），代码才能真正合进主工程。

### 3. 治好 GPT“死抠细节停不下来”的毛病
让 GPT 把关时，它很容易盯着几个无关紧要的措辞反复挑刺、迟迟不肯放行，白白烧掉大量额度。Cross-Swarm 把审核改成了**“抓大放小”三态门禁**：只有真正的逻辑、数学或代码硬伤才允许拦下；次要的小建议自动收进面板顶部的 **「延后备忘录」** 留档，先放行正事，绝不死循环。

### 4. 自带“出口文风净化门”，借用 GPT 的算力但不沾 AI 腔
多模型一起改论文或写报告时，很容易被传染上又长又绕的“防御性免责叠甲”和满篇括号报数的机器味。插件内置了 **0 Token 毫秒级文风体检**（自动剥离数学公式与公式编号，支持长篇硕博论文按比例计分），还能由任何学科的用户按自己的习惯自由定制句长和禁用词——体检不过线就用干净上下文单独洗一遍表达，保住自然地道的人类文风。

---

## 两步安装与一键升级

纯 JavaScript 实现，**零 C++ 编译依赖**，Windows / macOS / Linux 通用。

### 首次安装
```bash
git clone https://github.com/f4teseeker/Cross-Swarm.git ~/.gemini/config/plugins/cross-swarm
cd ~/.gemini/config/plugins/cross-swarm
npm ci --omit=dev
```

### 已有设备升级（一行命令）
```bash
cd ~/.gemini/config/plugins/cross-swarm && git pull
```
拉取后在 Antigravity 的 **MCP Servers** 设置里刷新一下 **`cross-swarm_board`**（或重启 Antigravity）即可生效。

---

## 侧边栏看板：5 个按钮掌控全场

打开实时看板后，常用操作都在顶部两行，不用记任何命令：

| 按钮 | 干什么用 |
| :--- | :--- |
| **顶部毛玻璃任务栏** | 检索、切换历史协作任务；不需要留档的旧任务点垃圾桶 → **`确认删除`** 即可清理（只删插件记录和临时分支，**绝不碰你本地的任何项目文件**）。 |
| **`中文 \| EN`** | 右上角一键切换简体中文 / 英文界面，自动记住偏好。 |
| **`严格门禁：开启 / 关闭`** | 重要改代码任务时打开：没通过预检和独立审核（或你本人点「批准合入」）的代码一律不准合入。 |
| **`文风门`** | 点击切换文风检查模式：**`关闭`**（写代码默认零开销）/ **`学术去AI`** / **`中文精炼`** / **`自定义`**，体检后亮起绿灯 **`已净化`** 或黄灯 **`待净化`**。 |
| **`延后备忘 (N)`** | 点开折叠抽屉，集中查看被 AI 记下但已放行的次要小建议，随时一键标为 **`已处理`** 或 **`忽略`**。 |

> **中途随时插话改方向**：不用傻等 AI 跑完一整套流程——切到 **「消息板」** 最底部发一张 **指导便签**，系统会在下一步自动把你的话塞进模型上下文里立刻纠偏；点「发送并唤醒总控」还能直接打断插话。
> **长篇报告不丢字**：长评审意见会自动保存为完整文档，点消息卡片上的 **`全文 .md`** 就能在侧栏直接通读。

---

## 4 个开箱即用的场景（复制提示词直接发）

### 场景 1：原生 `/swarm` + GPT 平权组队攻坚
> 适合复杂开发、多视角调研或论文联合打磨，让多个 Gemini 和本地 GPT 在同一块白板上直接对话互查。

```text
/swarm 我们要一起完成：[填你的任务目标]。
请先打开 Cross-Swarm 看板建立一块平权共享白板，把核心目标和边界置顶。
然后这样组队：
1. 在原生 /swarm 里拉起 Gemini 成员分工推进，并把桥接命令给他们，让他们能直接读白板、提质疑、记延后备忘或直接唤醒 GPT；
2. 同时拉起只读 GPT（astra-auditor）担任独立挑刺审计；
3. 遵守抓大放小原则：只有真正的硬伤才能拦下，次要细节全部收进延后备忘录并放行。
```

### 场景 2：写论文 / 硕博学位论文 / 报告（开启“文风净化门”去 AI 腔）
> 适合既想要 GPT 严苛核对数学推导与表格数字，又绝不能接受成品染上 AI 翻译腔和防御性叠甲的场景。

```text
开启一个 Cross-Swarm 写作与核查会话（开启文风门：英文论文用 academic-en，中文论文用 concise-cn）并打开看板：
1. 先把不可改的数据口径和核心结论置顶锁定；
2. 让只读 GPT（astra-auditor）专门查事实、逻辑和数字——只拦实质硬伤，细枝末节的措辞建议统一收进延后备忘录；
3. 修改正文时只吸收事实修正，严禁照抄 GPT 的免责叠甲和括号报数；
4. 交稿前先跑一次文风体检；如果亮黄灯待净化，单独开一个不看前面辩论记录的干净子代理把表达洗干净（严禁改动任何数字和事实），复检亮绿灯后再交给我。
```

### 场景 3：多 AI 并行写代码（划好领地 + 独立审核合入）
> 适合前后端同时改、制表与画图脚本同时写，彻底杜绝文件冲突。

```text
创建一个开启严格门禁的 Cross-Swarm 会话并打开看板：
1. 先把模块接口约定置顶；
2. 并行派两个独立工作树的 GPT 编码成员，划好互不重叠的文件领地：
   - astra-part1 只准改 [目录A/]，负责 [任务A]；
   - astra-part2 只准改 [目录B/]，负责 [任务B]；
3. 写完由独立审计员检查改动：没硬伤就用“带备注通过”把小优化收进延后备忘录并放行，预检无冲突后合入主工程。
```

### 场景 4：日常找 GPT 快速挑一次真刺（最省心、最省额度）
> 适合已经写完一段代码或分析，只想请异源模型帮忙把一道关、别啰嗦。

```text
打开 Cross-Swarm 看板，派一个只读 GPT（astra-auditor）帮我审一下 [文件路径]。
要求：只抓真正的硬伤；无关紧要的小细节直接记进延后备忘录，不要反复拉扯。审完给我汇总。
```

---

## 按你的学科自由定制文风规则（DIY）

金融计量、工科硕博论文、医学、法学、人文社科对句长、括号编号和术语的习惯各不相同。你不需要改插件代码（以后 `git pull` 升级也绝不会冲掉你的配置），只要在自己的项目根目录放一个 `.cross-swarm/style.json`（或者直接写在你的 `.md` 写作风格卡顶部）就行。

你甚至**不用自己手写配置**，直接对 Antigravity 说一句：
> “我是 **[你的学科]** 专业的 **[中文硕博论文 / 英文期刊论文]**，帮我生成一份适合我们学科习惯的 `.cross-swarm/style.json`。”

示例（以中文工科论文放宽长句阈值、豁免国标编号为例，只需写你想改的那几项）：
```json
{
  "extends": "concise-cn",
  "sentenceLength": {
    "warn": 95,
    "fail": 130,
    "maxWarnRatio": 0.12
  },
  "ignoreParenPatterns": ["^GB/T\\s*"],
  "extraCliches": ["毋庸置疑", "不难发现"],
  "disableRules": ["semicolon_chaining"]
}
```

---

<details>
<summary><strong>附：进阶桥接命令行参考与版本更新记录（点击展开）</strong></summary>

### 原生 `/swarm` 桥接 CLI（`bin/cs.mjs`）常用命令
```bash
node bin/cs.mjs --data-dir "<DATA_DIR>" --swarm "<SWARM_ID>" status
node bin/cs.mjs --data-dir "<DATA_DIR>" --swarm "<SWARM_ID>" read --limit 15
node bin/cs.mjs --data-dir "<DATA_DIR>" --swarm "<SWARM_ID>" post --author worker-a --kind challenge --to astra-auditor --content "..."
node bin/cs.mjs --data-dir "<DATA_DIR>" --swarm "<SWARM_ID>" defer --author worker-a --severity P3 --text "..."
node bin/cs.mjs --data-dir "<DATA_DIR>" --swarm "<SWARM_ID>" route --from worker-a --to astra-auditor --message "..."
node bin/cs.mjs --data-dir "<DATA_DIR>" --swarm "<SWARM_ID>" style-check --file path/to/draft.md --profile concise-cn --record
```

### 本地重新构建面板与运行测试
```bash
npm install
npm run build:ui
npm test
```

### 版本更新记录
- **`v0.4.1`**：支持 Markdown 与 TeX 全模式剥离数学公式及公式编号 `(3.12)`、豁免学科模型记号（如 `AR(1)`、`GARCH(1,1)`）与图表交叉引用；长篇论文改为“超长句占比 + 分项封顶”计分；开放 `.cross-swarm/style.json` 与 Markdown Frontmatter 跨学科 DIY 文风配置口子。
- **`v0.4.0`**：打通 Antigravity 原生 `/swarm` 免 MCP 平权白板桥接（`bin/cs.mjs`）与双向有界 `@mention` 接力；上线“通过 / 带备注放行 / 硬伤驳回”三态防死抠门禁与「延后备忘录」抽屉；新增 0 Token 出口文风净化门。
- **`v0.3.1`**：升级毛玻璃悬浮会话选择器，支持搜索过滤与两步安全删除历史任务。
- **`v0.3.0`**：引入文件领地锁、置顶无损契约、独立审计合入门禁、生命周期自动追踪钩子，以及中/英双语切换界面。

</details>
