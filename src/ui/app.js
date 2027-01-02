import {
  App,
  applyDocumentTheme,
  applyHostStyleVariables,
} from '@modelcontextprotocol/ext-apps';
import { z } from 'zod';

const app = new App({ name: 'Cross-Swarm', version: '0.4.0' }, {});

// Crisp Linear/Geist-inspired 14px stroke SVG icons
const ICONS = {
  spark: `<svg class="ico" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><path d="M8 1.75 9.65 6.35 14.25 8 9.65 9.65 8 14.25 6.35 9.65 1.75 8 6.35 6.35Z"/></svg>`,
  terminal: `<svg class="ico" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><rect x="2" y="2.5" width="12" height="11" rx="2.2"/><path d="M5 6.25 7.25 8 5 9.75M8.5 9.75H11"/></svg>`,
  shield: `<svg class="ico" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><path d="M8 1.75 13 3.75V7.8c0 3.1-2.1 5.45-5 6.45-2.9-1-5-3.35-5-6.45V3.75L8 1.75Z"/></svg>`,
  shieldCheck: `<svg class="ico" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><path d="M8 1.75 13 3.75V7.8c0 3.1-2.1 5.45-5 6.45-2.9-1-5-3.35-5-6.45V3.75L8 1.75Z"/><path d="m5.75 8 1.5 1.5L10.5 6.25"/></svg>`,
  pin: `<svg class="ico-sm" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><path d="M9.5 2.5 13.5 6.5 11.2 8.8l-.6 2.8-1.4 1.4-2.5-2.5-3.2 3.2M6.7 10.5 3 6.8l1.4-1.4 2.8-.6L9.5 2.5"/></svg>`,
  bell: `<svg class="ico-sm" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><path d="M4.2 6.5a3.8 3.8 0 0 1 7.6 0c0 3.2 1.2 4.3 1.2 4.3H3s1.2-1.1 1.2-4.3ZM6.7 13a1.4 1.4 0 0 0 2.6 0"/></svg>`,
  branch: `<svg class="ico-sm" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><circle cx="4.5" cy="3.5" r="1.5"/><circle cx="4.5" cy="12.5" r="1.5"/><circle cx="11.5" cy="6" r="1.5"/><path d="M4.5 5v6M11.5 7.5c0 2.2-1.8 3.5-7 3.5"/></svg>`,
  lock: `<svg class="ico-sm" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><rect x="3.2" y="7" width="9.6" height="6.8" rx="1.6"/><path d="M5.5 7V5a2.5 2.5 0 0 1 5 0v2"/></svg>`,
  refresh: `<svg class="ico-sm" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><path d="M13.2 8a5.2 5.2 0 1 1-1.3-3.45M13.2 2.8v2.7h-2.7"/></svg>`,
  check: `<svg class="ico-sm" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round"><path d="m3.5 8.5 3 3 6-6.5"/></svg>`,
  alert: `<svg class="ico-sm" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><path d="M8 2.2 14 13H2L8 2.2ZM8 6.2v3M8 11.2h.01"/></svg>`,
  rows: `<svg class="ico-sm" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"><path d="M2.5 4h11M2.5 8h11M2.5 12h11"/></svg>`,
  grid: `<svg class="ico-sm" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><rect x="2.2" y="2.2" width="4.8" height="4.8" rx="1"/><rect x="9" y="2.2" width="4.8" height="4.8" rx="1"/><rect x="2.2" y="9" width="4.8" height="4.8" rx="1"/><rect x="9" y="9" width="4.8" height="4.8" rx="1"/></svg>`,
  chevronDown: `<svg class="ico-sm swarm-chevron" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><path d="m4.2 6.2 3.8 3.8 3.8-3.8"/></svg>`,
  trash: `<svg class="ico-sm" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><path d="M2.8 4.4h10.4M6 4.4V3.1c0-.5.4-.9.9-.9h2.2c.5 0 .9.4.9.9v1.3M4.4 4.4l.6 8.3c.1.7.6 1.2 1.3 1.2h3.4c.7 0 1.2-.5 1.3-1.2l.6-8.3M6.8 7.2v4.2M9.2 7.2v4.2"/></svg>`,
  search: `<svg class="ico-sm swarm-search-ico" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"><circle cx="7.2" cy="7.2" r="4.5"/><path d="m10.7 10.7 2.8 2.8"/></svg>`,
  feather: `<svg class="ico-sm" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><path d="M13.5 2.5C10.5 2.5 7 4.4 5.2 7.6L3 13l5.4-2.2c3.2-1.8 5.1-5.3 5.1-8.3Z"/><path d="M3 13 9.5 6.5"/></svg>`,
  inbox: `<svg class="ico-sm" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><path d="M2.5 9.5 4.2 3.5h7.6l1.7 6v3.2c0 .5-.4.8-.8.8H3.3c-.4 0-.8-.3-.8-.8V9.5Z"/><path d="M2.5 9.5h3.2l1 1.6h2.6l1-1.6h3.2"/></svg>`,
};

// Complete Bilingual Dictionary (English & Simplified Chinese)
const I18N = {
  en: {
    langSwitched: 'Interface language set to English',
    langSwitchTitle: 'Switch interface language',
    selectSwarm: 'Select Swarm',
    sessionsHeader: 'Swarm Sessions ({n})',
    searchSessionsPlaceholder: 'Filter sessions by title, workspace, or ID…',
    noMatchingSessions: 'No matching sessions.',
    deleteSessionTip: 'Remove from session list',
    confirmDeleteBtn: 'Delete',
    forceDeleteBtn: 'Stop & Delete',
    cancelBtn: 'Cancel',
    deletingLabel: 'Deleting…',
    deletedSessionToast: 'Removed session: {title}',
    deleteFailed: 'Delete failed: {err}',
    deleteSafeHint: 'Deletes plugin record & temp worktrees only · project files stay untouched',
    relJustNow: 'just now',
    relMinsAgo: '{n}m ago',
    relHoursAgo: '{n}h ago',
    relDaysAgo: '{n}d ago',
    sessionMetaFleets: '{g} Neon · {c} Astra',
    syncNow: 'Sync now',
    sync: 'Sync',
    synced: 'Synced',
    refreshFailed: 'Refresh failed: {err}',
    codexChecking: 'Codex…',
    codexMissing: 'Codex missing',
    connectionError: 'Connection Error',
    unableToOpen: 'Unable to open: {path}',
    copiedFilePath: 'Copied file path',
    stoppedWorker: 'Stopped {name}',
    stopFailed: 'Stop failed: {err}',
    markedIdle: 'Marked {name} idle',
    updateFailed: 'Update failed: {err}',
    strictGateEnabled: 'Strict Merge Gate enabled',
    strictGateDisabled: 'Strict Merge Gate disabled',
    gateToggleFailed: 'Gate toggle failed: {err}',
    approvedMerge: 'Approved merge for {name}',
    revokedMerge: 'Revoked approval for {name}',
    approvalFailed: 'Approval failed: {err}',
    pasteReplyFirst: 'Paste a reply first, or load from reply file',
    importedReply: 'Imported {name} reply (#{id})',
    submitFailed: 'Submit failed: {err}',
    typeNoteFirst: 'Type a steering note first',
    noteQueued: 'Steering note #{id} queued for next turn',
    postFailed: 'Post failed: {err}',
    briefCopied: 'Brief copied',
    copyFailed: 'Copy failed — use Open Brief',
    mergeReqSent: 'Merge request sent to Coordinator',

    readyTitle: 'Ready for Dual-Fleet Collaboration',
    readyDesc: 'Start a Cross-Swarm session to orchestrate <strong>Gemini · Neon Swarm</strong> and <strong>GPT · Astra Swarm</strong> with hard governance gates.',

    postsCount: '{n} posts',
    roundBadge: 'Round {r}/{m}',
    strictGateOn: 'Strict Gate: ON',
    strictGateOff: 'Strict Gate: OFF',
    strictGateTip: 'When ON, worker_merge requires independent auditor PASS or your explicit approval in Diffs',
    dryRunRequired: 'Dry-Run Required',
    pinnedCount: 'Pinned ({n})',
    deferredBtn: 'Deferred ({n})',
    deferredTip: 'Non-blocking P2/P3 nitpicks parked so audits converge cleanly',
    deferredTitle: 'Deferred Notes Parking Lot (Passed · Non-Blocking P2/P3)',
    deferredEmpty: 'No deferred nitpicks parked yet.',
    deferredShowAll: 'Show resolved',
    deferredOpenOnly: 'Open only',
    resolveBtn: 'Resolve',
    dismissBtn: 'Dismiss',
    reopenBtn: 'Reopen',
    deferredUpdated: 'Deferred note #{id} marked {st}',
    styleGateTip: 'Click to cycle Style Purification Gate profile (Off / Academic EN / Concise CN / Custom)',
    styleOff: 'Style: Off',
    styleAcademic: 'Style: Academic',
    styleCn: 'Style: Concise CN',
    styleCustom: 'Style: Custom',
    stylePassTag: 'PASS',
    styleNeedsTag: 'Needs Clean',
    styleSwitched: 'Style Gate set to {label}',
    gateAuditNotes: 'Pass + Notes',
    stage2PassNotes: 'PASS + {n} Note(s)',
    convergenceWarn: 'Convergence cap reached ({c}/{m} blocks): park P2/P3 nitpicks in Deferred Notes or click Approve Merge to proceed.',
    unreadNotes: '{n} unread note(s)',
    autoInjectActive: 'Auto-inject steering active',

    geminiSwarm: 'Gemini · Neon Swarm',
    codexSwarm: 'GPT · Astra Swarm',
    manualSectionTitle: 'Human-in-the-Loop Manual Slots',
    activeCount: '{n} Active',
    staleCount: '{n} Stale',
    runningCount: '{n} Running',
    standby: 'Standby',
    idle: 'Idle',
    nodesSub: 'Nodes ({sub} sub)',
    workersWt: 'Workers ({wt} wt)',
    turnsLabel: 'Turns',
    postsLabel: 'Posts',
    outputTokLabel: 'Output Tok',
    cachePct: 'Cache {pct}%',
    inTok: 'in {n}',

    tabOverview: 'Overview',
    tabBoard: 'Board',
    tabDiffs: 'Diffs & Gate',
    tabManual: 'Manual',

    filterAll: 'All',
    filterNeon: 'Neon',
    filterAstra: 'Astra',
    filterHuman: 'Human',
    densityCards: 'Cards',
    densityCompact: 'Compact',
    densityTip: 'Toggle Card / Compact List density',

    agentsSub: '{n} agent(s) · Coordinator & Subagents',
    workersConcurrentSub: '{n} worker(s) · max {m} concurrent',
    slotsSub: '{n} slot(s)',
    noGeminiWorkers: 'No Gemini workers registered yet.',
    noCodexWorkers: 'No GPT-6.3-Astra workers spawned yet.',

    leadBadge: 'Lead',
    hookSyncedBadge: 'Hook-Synced',
    autoSyncedBadge: 'Auto-Synced',
    turnsShort: '{n}t',
    outCacheChip: 'out {out} · {pct}%',
    ownedTooltip: 'Owned territory: {paths}',
    gateBlocked: 'Blocked',
    gateApproved: 'Approved',
    gateAuditOk: 'Audit OK',
    gateDryOk: 'Dry-Run OK',
    gateUnchecked: 'Unchecked',
    standingBy: 'Standing by',
    readyShort: 'Ready',
    hide: 'Hide',
    logCount: 'Log ({n})',
    diffAndGate: 'Diff & Gate',
    gateShort: 'Gate',
    slotBtn: 'Slot',
    markIdleBtn: 'Mark Idle',
    idleShort: 'Idle',
    stopBtn: 'Stop',
    noEventsYet: 'No recorded events yet.',

    timelineTitle: 'Unified Activity Timeline',
    liveDeltaSync: 'Live · 2s delta sync',
    idleDeltaSync: 'Idle · 5s delta sync',
    noActivityFilter: 'No activity recorded for this filter yet.',

    pinnedDeckTitle: 'Pinned Goal, Contracts & Decisions (Always Retained in Context)',
    itemsCount: '{n} item(s)',
    openMd: 'Open .md',
    allAuthors: 'All authors ({n})',
    pinnedChip: 'Pinned',
    fullMd: 'Full .md',
    openArtifact: 'Open {name}',
    showLess: 'Show less',
    expandChars: 'Expand ({n} chars)',
    noMatchingMsgs: 'No Matching Messages',
    adjustFilter: 'Adjust the fleet or author filter.',
    steeringTitle: 'Steering Note (Auto-Injected into Next Model Turn)',
    steeringPlaceholder: 'Send guidance, stop orders, or a decision to Gemini Neon + GPT-6.3-Astra…',
    steeringHelp: 'Persisted to board.jsonl · Auto-delivered via PreInvocation hook & tool banners',
    queueNoteBtn: 'Queue Note',
    postWakeBtn: 'Post & Wake Coordinator',

    noManualTitle: 'No Manual Slots Active',
    noManualDesc: 'Ask Antigravity to spawn a zero-automation manual user slot whenever you want human-in-the-loop review.',
    manualChip: 'Manual',
    roundNum: 'Round {r}',
    briefPrefix: 'Brief: {p}',
    replyPrefix: 'Reply: {p}',
    openBrief: 'Open Brief',
    copyBrief: 'Copy Brief',
    loadReplyFile: 'Load from Reply File',
    pasteReplyPlaceholder: 'Paste manual reply here…',
    submitBoardBtn: 'Submit to Board',
    submitNotifyBtn: 'Submit & Notify Coordinator',

    noWorktreesTitle: 'No Active Isolated Worktrees',
    noWorktreesDesc: 'Spawn a Codex worker with <code>mode: "worktree"</code> (and optional <code>ownedPaths</code>) to inspect diffs and enforce the 3-stage Merge Gate here.',
    diffsTitle: 'Worktree Diff & Merge Gate',
    reloadBtn: 'Reload',
    approveMergeBtn: 'Approve Merge',
    revokeApprovalBtn: 'Revoke Approval',
    askMergeBtn: 'Ask Coordinator to Merge',
    stage1Label: '1. Dry-Run Check',
    stage1Pass: 'Verified',
    stage1Pending: 'Pending',
    stage1PassSub: 'Clean patch apply verified',
    stage1PendingSub: 'Required before merge apply',
    stage2Label: '2. Independent Audit',
    stage2Veto: 'VETOED',
    stage2Pass: 'PASS',
    stage2Required: 'Required',
    stage2Optional: 'Optional',
    stage2By: 'by {name}',
    stage2Hint: 'Via gate_review tool',
    stage3Label: '3. Human Boss Gate',
    stage3Approved: 'Approved',
    stage3Unsigned: 'Not Signed',
    stage3Bound: 'Bound to fp:{fp}',
    stage3Hint: 'Fingerprint locked',
    branchChip: 'branch {b}',
    baseChip: 'base {c}',
    ownsChip: 'owns: {p}',
    unrestrictedPaths: 'Unrestricted paths',
    territoryViolationTitle: 'Territory Lock Violation:',
    territoryViolationBody: 'edited files outside ownedPaths:',
    loadingDiff: 'Loading unified diff…',
    noDiffChanges: 'No diff changes yet.',
    clickReloadDiff: 'Click Reload to inspect worktree changes.',

    staleBadge: 'Stale · {m}m',
    status_running: 'Running',
    status_idle: 'Idle',
    status_waiting: 'Waiting',
    status_completed: 'Completed',
    status_awaiting_human: 'Awaiting human',
    status_blocked: 'Blocked',
    status_error: 'Error',
    status_stopped: 'Stopped',
    status_interrupted: 'Interrupted',
    status_starting: 'Starting',

    kind_goal: 'goal',
    kind_contract: 'contract',
    kind_brief: 'brief',
    kind_update: 'update',
    kind_review: 'review',
    kind_verdict: 'verdict',
    kind_decision: 'decision',
    kind_challenge: 'challenge',
    kind_question: 'question',
    kind_defer: 'deferred',
    kind_style: 'style gate',
    kind_human: 'human',
    kind_error: 'error',

    authorType_manual: 'Manual',
    authorType_human: 'Human',
    authorType_system: 'System',
  },
  'zh-CN': {
    langSwitched: '界面语言已切换为简体中文',
    langSwitchTitle: '切换界面语言',
    selectSwarm: '选择任务集群',
    sessionsHeader: '任务会话 ({n})',
    searchSessionsPlaceholder: '按名称、项目目录或 ID 筛选会话…',
    noMatchingSessions: '没有匹配的会话记录。',
    deleteSessionTip: '从列表中删除该会话',
    confirmDeleteBtn: '确认删除',
    forceDeleteBtn: '停止并删除',
    cancelBtn: '取消',
    deletingLabel: '删除中…',
    deletedSessionToast: '已移除会话：{title}',
    deleteFailed: '删除失败：{err}',
    deleteSafeHint: '删除仅移除插件记录与临时工作树，不影响本地项目文件',
    relJustNow: '刚刚',
    relMinsAgo: '{n}分钟前',
    relHoursAgo: '{n}小时前',
    relDaysAgo: '{n}天前',
    sessionMetaFleets: '{g} Neon · {c} Astra',
    syncNow: '立即同步',
    sync: '同步',
    synced: '已同步',
    refreshFailed: '刷新失败：{err}',
    codexChecking: 'Codex 检测中…',
    codexMissing: '未检测到 Codex',
    connectionError: '连接异常',
    unableToOpen: '无法打开文件：{path}',
    copiedFilePath: '已复制文件路径',
    stoppedWorker: '已停止 {name}',
    stopFailed: '停止失败：{err}',
    markedIdle: '已将 {name} 标记为空闲',
    updateFailed: '状态更新失败：{err}',
    strictGateEnabled: '已开启严格合并门禁',
    strictGateDisabled: '已关闭严格合并门禁',
    gateToggleFailed: '门禁切换失败：{err}',
    approvedMerge: '已批准 {name} 合并代码',
    revokedMerge: '已撤销 {name} 的合并批准',
    approvalFailed: '审批操作失败：{err}',
    pasteReplyFirst: '请先粘贴回复内容，或点击从回复文件导入',
    importedReply: '已导入 {name} 的回复 (#{id})',
    submitFailed: '提交失败：{err}',
    typeNoteFirst: '请先输入指导便签内容',
    noteQueued: '指导便签 #{id} 已入队，将在下一轮自动注入',
    postFailed: '发送失败：{err}',
    briefCopied: '简报已复制',
    copyFailed: '复制失败，请点击「打开简报」',
    mergeReqSent: '已通知总控核验并执行合并',

    readyTitle: '双舰队协作已就绪',
    readyDesc: '启动 Cross-Swarm 任务集群，即可协同编排 <strong>Gemini · Neon 舰队</strong> 与 <strong>GPT · Astra 舰队</strong>，并启用代码级硬门禁治理。',

    postsCount: '{n} 条消息',
    roundBadge: '第 {r}/{m} 轮',
    strictGateOn: '严格门禁：开启',
    strictGateOff: '严格门禁：关闭',
    strictGateTip: '开启后，必须经独立审计 PASS 或你在「变更与门禁」中点击批准，系统才允许合入代码',
    dryRunRequired: '合入前必做预检',
    pinnedCount: '置顶契约 ({n})',
    deferredBtn: '延后备忘 ({n})',
    deferredTip: '查看已放行但暂不修改的 P2/P3 细节备忘（防 GPT 死抠细节不收敛）',
    deferredTitle: '延后备忘录（已放行 · 暂不修改的 P2/P3 细节）',
    deferredEmpty: '暂无延后记录的次要细节。',
    deferredShowAll: '显示已处理',
    deferredOpenOnly: '仅看待处理',
    resolveBtn: '已处理',
    dismissBtn: '忽略',
    reopenBtn: '重开',
    deferredUpdated: '备忘 #{id} 已更新为 {st}',
    styleGateTip: '点击切换出口文风净化门模式（关闭 / 学术去AI / 中文精炼 / 自定义风格卡）',
    styleOff: '文风门：关闭',
    styleAcademic: '文风门：学术去AI',
    styleCn: '文风门：中文精炼',
    styleCustom: '文风门：自定义',
    stylePassTag: '已净化',
    styleNeedsTag: '待净化',
    styleSwitched: '文风净化门已切换为：{label}',
    gateAuditNotes: '通过+备忘',
    stage2PassNotes: '通过（+{n} 备忘）',
    convergenceWarn: '已达阻断上限（{c}/{m} 轮）：建议将 P2/P3 细节记入延后备忘录放行，或由你直接点击「批准合入」。',
    unreadNotes: '{n} 条未读指令',
    autoInjectActive: '人类指令自动注入已启用',

    geminiSwarm: 'Gemini · Neon 舰队',
    codexSwarm: 'GPT · Astra 舰队',
    manualSectionTitle: '人工介入审阅槽位',
    activeCount: '{n} 活跃',
    staleCount: '{n} 疑似停滞',
    runningCount: '{n} 运行中',
    standby: '待命中',
    idle: '空闲',
    nodesSub: '节点（含 {sub} 子代理）',
    workersWt: '成员（{wt} 工作树）',
    turnsLabel: '轮次',
    postsLabel: '消息',
    outputTokLabel: '输出 Token',
    cachePct: '缓存命中 {pct}%',
    inTok: '输入 {n}',

    tabOverview: '总览',
    tabBoard: '消息板',
    tabDiffs: '变更与门禁',
    tabManual: '人工槽位',

    filterAll: '全部',
    filterNeon: 'Neon',
    filterAstra: 'Astra',
    filterHuman: '人类指令',
    densityCards: '卡片',
    densityCompact: '紧凑列表',
    densityTip: '切换卡片 / 紧凑列表视图密度',

    agentsSub: '{n} 个节点 · 总控与子代理',
    workersConcurrentSub: '{n} 个成员 · 最多并行 {m}',
    slotsSub: '{n} 个槽位',
    noGeminiWorkers: '暂无已登记的 Gemini 节点。',
    noCodexWorkers: '暂未派发 GPT-6.3-Astra 成员。',

    leadBadge: '总控',
    hookSyncedBadge: '钩子自动追踪',
    autoSyncedBadge: '自动发现',
    turnsShort: '{n}轮',
    outCacheChip: '输出 {out} · 缓存 {pct}%',
    ownedTooltip: '文件领地锁：{paths}',
    gateBlocked: '审计驳回',
    gateApproved: '人类已批',
    gateAuditOk: '审计通过',
    gateDryOk: '预检通过',
    gateUnchecked: '待核验',
    standingBy: '待命中',
    readyShort: '就绪',
    hide: '收起',
    logCount: '日志 ({n})',
    diffAndGate: '变更与门禁',
    gateShort: '门禁',
    slotBtn: '槽位',
    markIdleBtn: '标记空闲',
    idleShort: '置空',
    stopBtn: '停止',
    noEventsYet: '暂无活动记录。',

    timelineTitle: '双舰队统一活动流',
    liveDeltaSync: '实时 · 2秒增量同步',
    idleDeltaSync: '空闲 · 5秒增量同步',
    noActivityFilter: '当前筛选条件下暂无活动记录。',

    pinnedDeckTitle: '置顶目标、接口契约与关键决策（跨轮永不截断）',
    itemsCount: '{n} 条',
    openMd: '打开 .md',
    allAuthors: '全部发言人 ({n})',
    pinnedChip: '置顶',
    fullMd: '全文 .md',
    openArtifact: '打开 {name}',
    showLess: '收起',
    expandChars: '展开全文 ({n} 字)',
    noMatchingMsgs: '没有匹配的消息',
    adjustFilter: '请调整舰队或发言人筛选条件。',
    steeringTitle: '人类指导便签（将自动注入下一轮模型调用）',
    steeringPlaceholder: '向 Gemini Neon 与 GPT-6.3-Astra 发送纠偏指令、暂停要求或关键决策…',
    steeringHelp: '持久化写入 board.jsonl · 由 PreInvocation 钩子与工具横幅双重必达',
    queueNoteBtn: '仅写入消息板',
    postWakeBtn: '发送并唤醒总控',

    noManualTitle: '暂无人工审阅槽位',
    noManualDesc: '需要人工介入外部审阅时，让 Antigravity 创建一个零自动化人工槽位即可。',
    manualChip: '人工',
    roundNum: '第 {r} 轮',
    briefPrefix: '简报：{p}',
    replyPrefix: '回复：{p}',
    openBrief: '打开简报',
    copyBrief: '复制简报',
    loadReplyFile: '从回复文件导入',
    pasteReplyPlaceholder: '在此粘贴人工审阅回复…',
    submitBoardBtn: '提交到消息板',
    submitNotifyBtn: '提交并通知总控',

    noWorktreesTitle: '暂无活跃的隔离工作树',
    noWorktreesDesc: '以 <code>mode: "worktree"</code>（可附带 <code>ownedPaths</code> 文件领地锁）派发 Codex 写代码后，即可在此查看代码差异并执行三段式合并门禁。',
    diffsTitle: '工作树变更与三段式合并门禁',
    reloadBtn: '刷新',
    approveMergeBtn: '批准合入',
    revokeApprovalBtn: '撤销批准',
    askMergeBtn: '通知总控执行合并',
    stage1Label: '1. 补丁预检 Dry-Run',
    stage1Pass: '已通过',
    stage1Pending: '待执行',
    stage1PassSub: '补丁预检无冲突',
    stage1PendingSub: '合入前强制校验',
    stage2Label: '2. 独立审计 Audit',
    stage2Veto: '已驳回',
    stage2Pass: '审计通过',
    stage2Required: '必需',
    stage2Optional: '可选',
    stage2By: '审阅人：{name}',
    stage2Hint: '通过 gate_review 签发',
    stage3Label: '3. 人类终审 Boss Gate',
    stage3Approved: '已批准',
    stage3Unsigned: '未签发',
    stage3Bound: '已绑定指纹：{fp}',
    stage3Hint: '内容指纹强绑定',
    branchChip: '分支 {b}',
    baseChip: '基线 {c}',
    ownsChip: '领地：{p}',
    unrestrictedPaths: '未限制路径',
    territoryViolationTitle: '文件领地越界告警：',
    territoryViolationBody: '修改了 ownedPaths 允许范围之外的文件：',
    loadingDiff: '正在加载代码变更…',
    noDiffChanges: '暂无代码改动。',
    clickReloadDiff: '点击「刷新」查看当前工作树改动。',

    staleBadge: '疑似停滞 · {m}分钟',
    status_running: '运行中',
    status_idle: '空闲',
    status_waiting: '等待中',
    status_completed: '已完成',
    status_awaiting_human: '待人工回复',
    status_blocked: '已阻塞',
    status_error: '异常',
    status_stopped: '已停止',
    status_interrupted: '已中断',
    status_starting: '启动中',

    kind_goal: '目标',
    kind_contract: '契约',
    kind_brief: '任务',
    kind_update: '进展',
    kind_review: '审计',
    kind_verdict: '裁决',
    kind_decision: '决策',
    kind_challenge: '质疑',
    kind_question: '提问',
    kind_defer: '延后',
    kind_style: '文风体检',
    kind_human: '人类',
    kind_error: '异常',

    authorType_manual: '人工',
    authorType_human: '人类',
    authorType_system: '系统',
  },
};

function detectDefaultLang(localeHint) {
  const loc = String(localeHint || navigator?.language || '').toLowerCase();
  return loc.startsWith('zh') ? 'zh-CN' : 'en';
}

const state = {
  connected: false,
  canMessage: false,
  theme: 'dark',
  lang: detectDefaultLang(),
  langExplicit: false,
  stateVersion: null,
  swarms: [],
  selectedSwarmId: null,
  swarmMenuOpen: false,
  swarmSearch: '',
  confirmDeleteSwarmId: null,
  deletingSwarmId: null,
  deferredOpen: false,
  deferredShowAll: false,
  swarm: null,
  fleetSummary: null,
  geminiHealth: null,
  codexHealth: null,
  board: [],
  workerEvents: {},
  activeTab: 'overview',
  density: 'auto', // 'auto' | 'cards' | 'compact'
  fleetFilter: 'all',
  timelineFilter: 'all',
  boardFleetFilter: 'all',
  boardAuthorFilter: 'all',
  expandedWorkerEvents: new Set(),
  expandedMessages: new Set(),
  selectedDiffWorker: null,
  diffData: null,
  diffLoading: false,
  manualDrafts: {},
  humanDraft: '',
  pollTimer: null,
  tickTimer: null,
  inFlight: false,
  pendingSnap: false,
};

function t(key, params = null) {
  const dict = I18N[state.lang] || I18N.en;
  let str = dict[key] ?? I18N.en[key] ?? key;
  if (params) {
    for (const [k, v] of Object.entries(params)) {
      str = str.replaceAll(`{${k}}`, String(v ?? ''));
    }
  }
  return str;
}

function tStatus(st) {
  const key = `status_${String(st || 'idle')}`;
  const dict = I18N[state.lang] || I18N.en;
  if (dict[key]) return dict[key];
  return String(st || 'idle').replace('_', ' ').replace(/^\w/, (c) => c.toUpperCase());
}

function tKind(kind) {
  const key = `kind_${String(kind || 'update')}`;
  const dict = I18N[state.lang] || I18N.en;
  return dict[key] || String(kind || 'update');
}

function tAuthorType(typeCls) {
  if (typeCls === 'codex') return 'GPT · Astra';
  if (typeCls === 'gemini') return 'Gemini · Neon';
  const key = `authorType_${typeCls}`;
  const dict = I18N[state.lang] || I18N.en;
  return dict[key] || String(typeCls);
}

function applyLang(lang, { explicit = false } = {}) {
  const normalized = lang === 'zh-CN' ? 'zh-CN' : 'en';
  state.lang = normalized;
  if (explicit) state.langExplicit = true;
  document.documentElement.lang = normalized;
}

async function switchLang(nextLang) {
  if (nextLang !== 'en' && nextLang !== 'zh-CN') return;
  if (state.lang === nextLang && state.langExplicit) return;
  applyLang(nextLang, { explicit: true });
  renderPreservingScroll();
  showToast(t('langSwitched'));
  if (!state.connected) return;
  try {
    await app.callServerTool({ name: 'app_set_preferences', arguments: { lang: nextLang } });
  } catch {
    // non-fatal: local UI already switched
  }
}

function esc(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function fmtTime(iso) {
  if (!iso) return '';
  try {
    return new Date(iso).toTimeString().slice(0, 8);
  } catch {
    return '';
  }
}

function fmtRelativeTime(iso) {
  if (!iso) return '';
  const ms = Date.now() - Date.parse(iso);
  if (!Number.isFinite(ms) || ms < 60_000) return t('relJustNow');
  const mins = Math.floor(ms / 60_000);
  if (mins < 60) return t('relMinsAgo', { n: mins });
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return t('relHoursAgo', { n: hrs });
  return t('relDaysAgo', { n: Math.floor(hrs / 24) });
}

function baseName(p) {
  if (!p) return '';
  const parts = String(p).replace(/\\/g, '/').split('/').filter(Boolean);
  return parts[parts.length - 1] || String(p);
}

function fmtNum(n) {
  const v = Number(n || 0);
  if (v >= 1_000_000) return `${(v / 1_000_000).toFixed(1)}M`;
  if (v >= 1_000) return `${(v / 1_000).toFixed(1)}k`;
  return String(v);
}

function fmtDuration(sec) {
  if (sec === null || sec === undefined || !Number.isFinite(Number(sec))) return '';
  const total = Math.max(0, Math.floor(Number(sec)));
  const m = Math.floor(total / 60);
  const s = total % 60;
  return m === 0 ? `${s}s` : `${m}:${String(s).padStart(2, '0')}`;
}

function shortPath(p) {
  if (!p) return '';
  const parts = String(p).replace(/\\/g, '/').split('/').filter(Boolean);
  return parts.length <= 2 ? String(p) : `…/${parts.slice(-2).join('/')}`;
}

function showToast(msg) {
  const el = document.getElementById('toast');
  if (!el) return;
  el.textContent = msg;
  el.classList.add('show');
  clearTimeout(showToast._t);
  showToast._t = setTimeout(() => el.classList.remove('show'), 2400);
}

function applyTheme(theme) {
  const resolved = theme === 'light' ? 'light' : 'dark';
  state.theme = resolved;
  document.documentElement.setAttribute('data-theme', resolved);
  applyDocumentTheme(resolved);
}

function toFileUri(p) {
  if (!p) return '';
  const norm = String(p).replace(/\\/g, '/');
  if (norm.startsWith('file://')) return norm;
  if (/^[A-Za-z]:\//.test(norm)) return `file:///${norm}`;
  return `file://${norm}`;
}

async function openFileInPane(filePath) {
  const uri = toFileUri(filePath);
  if (!uri) return;
  try {
    const res = await app.request(
      {
        method: 'com.google.antigravity/toggle-aux-pane',
        params: { tabType: 'fileView', uri },
      },
      z.object({ isError: z.boolean().optional() }).passthrough(),
    );
    if (res?.isError) showToast(t('unableToOpen', { path: shortPath(filePath) }));
  } catch {
    try {
      await navigator.clipboard.writeText(filePath);
      showToast(t('copiedFilePath'));
    } catch {
      showToast(shortPath(filePath));
    }
  }
}

function renderInlineMd(escaped) {
  return escaped
    .replace(/`([^`]+)`/g, '<code>$1</code>')
    .replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>');
}

function renderMarkdownSafe(raw) {
  const text = String(raw || '');
  const blocks = [];
  const codeFenceRe = /```([a-zA-Z0-9_-]*)\n([\s\S]*?)```/g;
  let lastIndex = 0;
  let m;
  while ((m = codeFenceRe.exec(text)) !== null) {
    if (m.index > lastIndex) blocks.push({ type: 'text', value: text.slice(lastIndex, m.index) });
    blocks.push({ type: 'code', value: m[2] });
    lastIndex = codeFenceRe.lastIndex;
  }
  if (lastIndex < text.length) blocks.push({ type: 'text', value: text.slice(lastIndex) });

  const htmlParts = [];
  for (const b of blocks) {
    if (b.type === 'code') {
      htmlParts.push(`<pre><code>${esc(b.value.replace(/\n$/, ''))}</code></pre>`);
      continue;
    }
    const lines = b.value.split(/\r?\n/);
    let inList = false;
    let paraBuf = [];
    const flushPara = () => {
      if (!paraBuf.length) return;
      htmlParts.push(`<p>${paraBuf.map((l) => renderInlineMd(esc(l))).join('<br>')}</p>`);
      paraBuf = [];
    };
    const closeList = () => {
      if (!inList) return;
      htmlParts.push('</ul>');
      inList = false;
    };
    for (const line of lines) {
      const trimmed = line.trim();
      if (!trimmed) {
        flushPara();
        closeList();
        continue;
      }
      const heading = trimmed.match(/^(#{1,4})\s+(.+)$/);
      if (heading) {
        flushPara();
        closeList();
        htmlParts.push(`<h${Math.min(4, heading[1].length + 1)}>${renderInlineMd(esc(heading[2]))}</h${Math.min(4, heading[1].length + 1)}>`);
        continue;
      }
      const bullet = trimmed.match(/^[-*•]\s+(.+)$/);
      if (bullet) {
        flushPara();
        if (!inList) {
          htmlParts.push('<ul>');
          inList = true;
        }
        htmlParts.push(`<li>${renderInlineMd(esc(bullet[1]))}</li>`);
        continue;
      }
      closeList();
      paraBuf.push(line);
    }
    flushPara();
    closeList();
  }
  return htmlParts.join('');
}

function isUserTyping() {
  if (state.swarmMenuOpen) return true;
  const el = document.activeElement;
  return Boolean(el && (el.tagName === 'TEXTAREA' || el.tagName === 'INPUT' || el.tagName === 'SELECT'));
}

function applySnapshot(snap, forceRender = false) {
  if (!snap || typeof snap !== 'object') return;
  if (snap.unchanged) {
    schedulePoll();
    return;
  }
  if (!state.langExplicit && (snap.preferences?.lang === 'en' || snap.preferences?.lang === 'zh-CN')) {
    applyLang(snap.preferences.lang, { explicit: true });
  }
  if (typeof snap.stateVersion === 'number') state.stateVersion = snap.stateVersion;
  if (Array.isArray(snap.swarms)) state.swarms = snap.swarms;
  if (snap.codexHealth) state.codexHealth = snap.codexHealth;
  if (snap.geminiHealth) state.geminiHealth = snap.geminiHealth;
  if (snap.fleetSummary !== undefined) state.fleetSummary = snap.fleetSummary;
  if (snap.swarm) {
    state.swarm = snap.swarm;
    state.selectedSwarmId = snap.swarm.id;
  } else if (snap.swarm === null) {
    state.swarm = null;
  }
  if (Array.isArray(snap.board)) state.board = snap.board;
  if (snap.workerEvents && typeof snap.workerEvents === 'object') {
    state.workerEvents = snap.workerEvents;
  }

  if (!forceRender && isUserTyping()) {
    state.pendingSnap = true;
  } else {
    state.pendingSnap = false;
    renderPreservingScroll();
  }
  schedulePoll();
}

function hasRunningWorkers() {
  if (!state.swarm?.workers) return false;
  return Object.values(state.swarm.workers).some((w) => w.status === 'running' && !w.isStale);
}

function schedulePoll() {
  if (state.pollTimer) clearTimeout(state.pollTimer);
  const delay = hasRunningWorkers() ? 2000 : 5000;
  state.pollTimer = setTimeout(() => refreshState(false), delay);
}

function startElapsedTicker() {
  if (state.tickTimer) clearInterval(state.tickTimer);
  state.tickTimer = setInterval(() => {
    document.querySelectorAll('[data-elapsed-start]').forEach((el) => {
      const iso = el.getAttribute('data-elapsed-start');
      if (!iso) return;
      const sec = Math.max(0, (Date.now() - Date.parse(iso)) / 1000);
      if (Number.isFinite(sec)) el.textContent = fmtDuration(sec);
    });
  }, 1000);
}

async function refreshState(manual = false) {
  if (!state.connected || state.inFlight) return;
  state.inFlight = true;
  try {
    const args = {};
    if (state.selectedSwarmId) args.swarmId = state.selectedSwarmId;
    if (!manual && state.stateVersion !== null) args.sinceVersion = state.stateVersion;
    const res = await app.callServerTool({ name: 'app_get_state', arguments: args });
    if (res?.structuredContent) {
      applySnapshot(res.structuredContent, manual);
      if (manual) showToast(t('synced'));
    }
  } catch (err) {
    if (manual) showToast(t('refreshFailed', { err: err?.message || err }));
  } finally {
    state.inFlight = false;
  }
}

async function deleteSwarmSession(swarmId) {
  if (!swarmId || state.deletingSwarmId) return;
  const target = state.swarms.find((s) => s.id === swarmId);
  state.deletingSwarmId = swarmId;
  renderSwarmListOnly();
  try {
    const res = await app.callServerTool({
      name: 'app_delete_swarm',
      arguments: { swarmId },
    });
    const sc = res?.structuredContent;
    if (sc?.error) {
      showToast(t('deleteFailed', { err: sc.error }));
      return;
    }
    state.confirmDeleteSwarmId = null;
    state.deletingSwarmId = null;
    state.swarms = state.swarms.filter((s) => s.id !== swarmId);
    if (state.selectedSwarmId === swarmId) {
      state.selectedSwarmId = sc?.nextSwarmId || state.swarms[0]?.id || null;
      state.diffData = null;
      state.selectedDiffWorker = null;
    }
    if (state.swarms.length === 0) {
      state.swarmMenuOpen = false;
      state.swarmSearch = '';
    }
    state.stateVersion = null;
    showToast(t('deletedSessionToast', { title: sc?.title || target?.title || swarmId }));
    await refreshState(true);
  } catch (err) {
    showToast(t('deleteFailed', { err: err?.message || err }));
  } finally {
    state.deletingSwarmId = null;
  }
}

function closeSwarmMenu() {
  if (!state.swarmMenuOpen) return;
  state.swarmMenuOpen = false;
  state.confirmDeleteSwarmId = null;
  state.swarmSearch = '';
  if (state.pendingSnap) {
    state.pendingSnap = false;
  }
  renderPreservingScroll();
}

function getFilteredSwarms() {
  const q = state.swarmSearch.trim().toLowerCase();
  if (!q) return state.swarms;
  return state.swarms.filter((s) => {
    const hay = `${s.title || ''} ${s.id || ''} ${s.workspace || ''}`.toLowerCase();
    return hay.includes(q);
  });
}

function renderSwarmOptionRows() {
  const items = getFilteredSwarms();
  if (!items.length) {
    return `<div style="padding:18px 10px;text-align:center;font-size:11.8px;color:var(--text-3);">${esc(t('noMatchingSessions'))}</div>`;
  }
  return items
    .map((s) => {
      const isSelected = s.id === state.selectedSwarmId;
      const isConfirm = state.confirmDeleteSwarmId === s.id;
      const isDeleting = state.deletingSwarmId === s.id;
      const isLive = (s.runningCount || 0) > 0;
      const dotColor = isLive ? 'var(--green)' : isSelected ? 'var(--blue)' : 'var(--text-3)';

      return `
        <div class="swarm-opt ${isSelected ? 'active' : ''} ${isConfirm ? 'confirming' : ''}">
          <button type="button" class="swarm-opt-main" data-swarm-pick="${esc(s.id)}">
            <div class="swarm-opt-row1">
              <span class="status-dot ${isLive ? 'live' : ''}" style="color:${dotColor};background:${dotColor};"></span>
              <span class="swarm-opt-name" title="${esc(s.title)}">${esc(s.title)}</span>
              ${isSelected ? `<span style="color:var(--blue);display:inline-flex;">${ICONS.check}</span>` : ''}
              <span class="swarm-opt-id">#${esc(s.id.slice(-6))}</span>
            </div>
            <div class="swarm-opt-meta tabular">
              ${s.workspace ? `<span title="${esc(s.workspace)}">${esc(baseName(s.workspace))}</span><span>·</span>` : ''}
              <span>${esc(t('sessionMetaFleets', { g: s.geminiCount ?? 0, c: s.codexCount ?? 0 }))}</span>
              <span>·</span>
              <span>R${s.round || 1}/${s.maxRounds || 4}</span>
              ${s.worktreeCount > 0 ? `<span>· ${s.worktreeCount} wt</span>` : ''}
              ${s.updatedAt ? `<span>· ${esc(fmtRelativeTime(s.updatedAt))}</span>` : ''}
            </div>
          </button>
          <div class="swarm-opt-actions">
            ${
              isDeleting
                ? `<span style="font-size:11px;color:var(--text-3);padding:0 4px;">${esc(t('deletingLabel'))}</span>`
                : isConfirm
                  ? `<button type="button" class="sm quiet" data-swarm-cancel-del="${esc(s.id)}">${esc(t('cancelBtn'))}</button>
                     <button type="button" class="swarm-confirm-btn" data-swarm-confirm-del="${esc(s.id)}">${esc(s.codexRunningCount > 0 ? t('forceDeleteBtn') : t('confirmDeleteBtn'))}</button>`
                  : `<button type="button" class="swarm-del-btn" data-swarm-ask-del="${esc(s.id)}" title="${esc(t('deleteSessionTip'))}" aria-label="${esc(t('deleteSessionTip'))}">${ICONS.trash}</button>`
            }
          </div>
        </div>
      `;
    })
    .join('');
}

function renderSwarmListOnly() {
  const listEl = document.getElementById('swarm-popover-list');
  if (!listEl) {
    renderPreservingScroll();
    return;
  }
  listEl.innerHTML = renderSwarmOptionRows();
  bindSwarmPopoverListEvents();
}

function renderSwarmPicker() {
  if (!state.swarms.length) return '';
  const current = state.swarms.find((s) => s.id === state.selectedSwarmId) || state.swarms[0];
  const isLive = (current?.runningCount || 0) > 0;
  const dotColor = isLive ? 'var(--green)' : 'var(--blue)';

  return `
    <div class="swarm-picker" id="swarm-picker">
      <button
        type="button"
        id="btn-swarm-picker"
        class="swarm-picker-btn ${state.swarmMenuOpen ? 'open' : ''}"
        aria-haspopup="listbox"
        aria-expanded="${state.swarmMenuOpen ? 'true' : 'false'}"
        aria-label="${esc(t('selectSwarm'))}"
        title="${esc(current?.title || '')}"
      >
        <span class="status-dot ${isLive ? 'live' : ''}" style="color:${dotColor};background:${dotColor};"></span>
        <span class="swarm-picker-title">${esc(current?.title || t('selectSwarm'))}</span>
        <span class="swarm-picker-count tabular">${state.swarms.length}</span>
        ${ICONS.chevronDown}
      </button>
      ${
        state.swarmMenuOpen
          ? `<div class="swarm-popover" id="swarm-popover" role="dialog" aria-label="${esc(t('selectSwarm'))}">
              <div class="swarm-popover-head">
                <span class="swarm-popover-title tabular">${esc(t('sessionsHeader', { n: state.swarms.length }))}</span>
                <span class="swarm-opt-id">ESC</span>
              </div>
              ${
                state.swarms.length >= 4
                  ? `<div class="swarm-search-wrap">
                      ${ICONS.search}
                      <input
                        type="text"
                        id="swarm-search-input"
                        class="swarm-search-input"
                        value="${esc(state.swarmSearch)}"
                        placeholder="${esc(t('searchSessionsPlaceholder'))}"
                        autocomplete="off"
                      />
                    </div>`
                  : ''
              }
              <div class="swarm-popover-list" id="swarm-popover-list" data-scroll-id="swarm-popover-list">
                ${renderSwarmOptionRows()}
              </div>
              <div class="swarm-popover-foot">
                ${ICONS.shield}
                <span>${esc(t('deleteSafeHint'))}</span>
              </div>
            </div>`
          : ''
      }
    </div>
  `;
}

function bindSwarmPopoverListEvents() {
  document.querySelectorAll('[data-swarm-pick]').forEach((btn) => {
    btn.addEventListener('click', (e) => {
      e.stopPropagation();
      const id = btn.getAttribute('data-swarm-pick');
      if (!id) return;
      state.selectedSwarmId = id;
      state.swarmMenuOpen = false;
      state.confirmDeleteSwarmId = null;
      state.swarmSearch = '';
      state.stateVersion = null;
      state.diffData = null;
      state.selectedDiffWorker = null;
      refreshState(true);
    });
  });

  document.querySelectorAll('[data-swarm-ask-del]').forEach((btn) => {
    btn.addEventListener('click', (e) => {
      e.stopPropagation();
      state.confirmDeleteSwarmId = btn.getAttribute('data-swarm-ask-del');
      renderSwarmListOnly();
    });
  });

  document.querySelectorAll('[data-swarm-cancel-del]').forEach((btn) => {
    btn.addEventListener('click', (e) => {
      e.stopPropagation();
      state.confirmDeleteSwarmId = null;
      renderSwarmListOnly();
    });
  });

  document.querySelectorAll('[data-swarm-confirm-del]').forEach((btn) => {
    btn.addEventListener('click', (e) => {
      e.stopPropagation();
      deleteSwarmSession(btn.getAttribute('data-swarm-confirm-del'));
    });
  });
}

async function stopWorker(workerName) {
  if (!state.swarm) return;
  try {
    await app.callServerTool({ name: 'app_stop_worker', arguments: { swarmId: state.swarm.id, workerName } });
    showToast(t('stoppedWorker', { name: workerName }));
    state.stateVersion = null;
    await refreshState(true);
  } catch (err) {
    showToast(t('stopFailed', { err: err?.message || err }));
  }
}

async function setWorkerIdle(workerName) {
  if (!state.swarm) return;
  try {
    await app.callServerTool({
      name: 'app_set_worker_status',
      arguments: { swarmId: state.swarm.id, workerName, status: 'idle' },
    });
    showToast(t('markedIdle', { name: workerName }));
    state.stateVersion = null;
    await refreshState(true);
  } catch (err) {
    showToast(t('updateFailed', { err: err?.message || err }));
  }
}

async function toggleStrictGate() {
  if (!state.swarm) return;
  const next = !Boolean(state.swarm.governance?.strictGate);
  try {
    await app.callServerTool({
      name: 'app_set_governance',
      arguments: { swarmId: state.swarm.id, strictGate: next },
    });
    showToast(next ? t('strictGateEnabled') : t('strictGateDisabled'));
    state.stateVersion = null;
    await refreshState(true);
  } catch (err) {
    showToast(t('gateToggleFailed', { err: err?.message || err }));
  }
}

async function cycleStyleProfile() {
  if (!state.swarm) return;
  const order = ['none', 'academic-en', 'concise-cn', 'custom'];
  const cur = state.swarm.governance?.styleProfile || 'none';
  const next = order[(order.indexOf(cur) + 1) % order.length];
  const labelMap = {
    none: t('styleOff'),
    'academic-en': t('styleAcademic'),
    'concise-cn': t('styleCn'),
    custom: t('styleCustom'),
  };
  try {
    await app.callServerTool({
      name: 'app_set_governance',
      arguments: { swarmId: state.swarm.id, styleProfile: next },
    });
    showToast(t('styleSwitched', { label: labelMap[next] || next }));
    state.stateVersion = null;
    await refreshState(true);
  } catch (err) {
    showToast(t('gateToggleFailed', { err: err?.message || err }));
  }
}

async function updateDeferredNoteStatus(noteId, status) {
  if (!state.swarm) return;
  try {
    await app.callServerTool({
      name: 'app_update_deferred_note',
      arguments: { swarmId: state.swarm.id, noteId: Number(noteId), status },
    });
    showToast(t('deferredUpdated', { id: noteId, st: status }));
    state.stateVersion = null;
    await refreshState(true);
  } catch (err) {
    showToast(t('updateFailed', { err: err?.message || err }));
  }
}

async function toggleHumanMergeApproval(workerName, approved) {
  if (!state.swarm) return;
  try {
    const res = await app.callServerTool({
      name: 'app_approve_merge',
      arguments: { swarmId: state.swarm.id, workerName, approved },
    });
    if (res?.structuredContent?.error) {
      showToast(res.structuredContent.error);
      return;
    }
    showToast(approved ? t('approvedMerge', { name: workerName }) : t('revokedMerge', { name: workerName }));
    state.stateVersion = null;
    await refreshState(true);
  } catch (err) {
    showToast(t('approvalFailed', { err: err?.message || err }));
  }
}

async function loadDiff(workerName) {
  if (!state.swarm || !workerName) return;
  state.selectedDiffWorker = workerName;
  state.diffLoading = true;
  renderPreservingScroll();
  try {
    const res = await app.callServerTool({
      name: 'app_get_diff',
      arguments: { swarmId: state.swarm.id, workerName },
    });
    state.diffData = res?.structuredContent || null;
  } catch (err) {
    state.diffData = { error: err?.message || String(err) };
  } finally {
    state.diffLoading = false;
    renderPreservingScroll();
  }
}

async function submitManual(workerName, { fromFile = false, notifyCoordinator = false } = {}) {
  if (!state.swarm) return;
  const content = fromFile ? '' : (state.manualDrafts[workerName] || '').trim();
  if (!fromFile && !content) {
    showToast(t('pasteReplyFirst'));
    return;
  }
  try {
    const res = await app.callServerTool({
      name: 'app_submit_manual',
      arguments: { swarmId: state.swarm.id, workerName, content },
    });
    const sc = res?.structuredContent;
    if (sc?.error) {
      showToast(sc.error);
      return;
    }
    state.manualDrafts[workerName] = '';
    showToast(t('importedReply', { name: workerName, id: sc?.messageId || '' }));
    state.stateVersion = null;
    await refreshState(true);
    if (notifyCoordinator && state.canMessage) {
      await app.sendMessage({
        role: 'user',
        content: [{
          type: 'text',
          text: `[Cross-Swarm] Manual worker "${workerName}" submitted a reply (Board #${sc?.messageId}) in swarm ${state.swarm.id}. Please read it with board_read and continue coordination.`,
        }],
      });
    }
  } catch (err) {
    showToast(t('submitFailed', { err: err?.message || err }));
  }
}

async function postHumanNote(notifyCoordinator = false) {
  if (!state.swarm) return;
  const content = state.humanDraft.trim();
  if (!content) {
    showToast(t('typeNoteFirst'));
    return;
  }
  try {
    const res = await app.callServerTool({
      name: 'app_post_human_note',
      arguments: { swarmId: state.swarm.id, content },
    });
    const sc = res?.structuredContent;
    state.humanDraft = '';
    showToast(t('noteQueued', { id: sc?.messageId || '' }));
    state.stateVersion = null;
    await refreshState(true);
    if (notifyCoordinator && state.canMessage) {
      await app.sendMessage({
        role: 'user',
        content: [{
          type: 'text',
          text: `[Cross-Swarm] Steering note (Board #${sc?.messageId}) in swarm ${state.swarm.id}: ${content.slice(0, 300)}`,
        }],
      });
    }
  } catch (err) {
    showToast(t('postFailed', { err: err?.message || err }));
  }
}

function renderStatusBadge(w) {
  if (w.isStale) {
    return `<span class="state-pill stale tabular">${esc(t('staleBadge', { m: w.staleMinutes || 20 }))}</span>`;
  }
  const st = String(w.status || 'idle');
  const isRunning = st === 'running';
  const runningCls = w.provider === 'gemini' ? 'running-gemini' : 'running-codex';
  const cls = isRunning ? runningCls : st;
  const label = tStatus(st);
  const startIso = isRunning ? w.turnStartedAt || w.lastEventAt || w.updatedAt : null;
  const elapsedNow = startIso ? fmtDuration((Date.now() - Date.parse(startIso)) / 1000) : '';

  return `
    <span class="state-pill ${esc(cls)} tabular">
      ${isRunning ? '<span class="status-dot live"></span>' : ''}
      <span>${esc(label)}</span>
      ${isRunning && startIso ? `<span data-elapsed-start="${esc(startIso)}">${esc(elapsedNow)}</span>` : ''}
    </span>
  `;
}

function getGateSummaryForWorker(w) {
  if (!w.worktree?.worktreePath || w.worktree?.cleanedUp) return null;
  const fp = w.worktree.currentFingerprint;
  const g = w.mergeGate || {};
  const dryOk = Boolean(g.lastDryRun?.ok && (!fp || g.lastDryRun?.fingerprint === fp));
  const auditPassWithNotes = Boolean(g.auditVerdict === 'pass_with_notes' && (!fp || g.auditFingerprint === fp));
  const auditPass = Boolean((g.auditVerdict === 'pass' || g.auditVerdict === 'pass_with_notes') && (!fp || g.auditFingerprint === fp));
  const auditBlock = Boolean(g.auditVerdict === 'block' && (!fp || g.auditFingerprint === fp));
  const humanApproved = Boolean(fp && g.humanApprovedFingerprint === fp);
  return {
    fp,
    dryOk,
    auditPass,
    auditPassWithNotes,
    auditDeferredCount: Number(g.auditDeferredCount || 0),
    auditBlock,
    blockCount: Number(g.blockCount || 0),
    convergenceEscalation: Boolean(g.convergenceEscalation),
    humanApproved,
    auditReviewer: g.auditReviewer,
    auditSummary: g.auditSummary,
  };
}

function renderWorkerCard(w) {
  const isExpanded = state.expandedWorkerEvents.has(w.name);
  const allEvs = state.workerEvents[w.name] || [];
  const evs = allEvs.slice(-10).reverse();
  const isGemini = w.provider === 'gemini';
  const isCodex = w.provider === 'codex';
  const isRunning = w.status === 'running';
  const u = w.usage || {};
  const cachePct = u.input_tokens > 0 ? Math.round(((u.cached_input_tokens || 0) / u.input_tokens) * 100) : 0;
  const gate = getGateSummaryForWorker(w);

  const modelBadgeCls = isGemini
    ? String(w.model || '').toLowerCase().includes('hydrogen')
      ? 'indigo'
      : 'gemini'
    : isCodex
      ? 'codex'
      : 'manual';
  const modelLabel = w.model
    ? `${w.model}${w.reasoningEffort && !String(w.model).toLowerCase().includes(w.reasoningEffort) ? ` · ${w.reasoningEffort}` : ''}`
    : w.provider;

  const gateText = gate
    ? gate.auditBlock
      ? t('gateBlocked')
      : gate.humanApproved
        ? t('gateApproved')
        : gate.auditPassWithNotes
          ? t('gateAuditNotes')
          : gate.auditPass
            ? t('gateAuditOk')
            : gate.dryOk
              ? t('gateDryOk')
              : t('gateUnchecked')
    : '';

  return `
    <div class="worker-card provider-${esc(w.provider)} status-${esc(w.status)} ${w.isStale ? 'stale' : ''}">
      <div class="worker-head">
        <div style="min-width:0;">
          <div class="worker-title-row">
            <span class="worker-name">${esc(w.name)}</span>
            ${w.isCoordinator ? `<span class="chip indigo">${esc(t('leadBadge'))}</span>` : ''}
            ${w.autoTrackedByHook ? `<span class="chip gemini">${esc(t('hookSyncedBadge'))}</span>` : ''}
            ${w.autoDiscovered ? `<span class="chip gemini">${esc(t('autoSyncedBadge'))}</span>` : ''}
            ${w.phase ? `<span class="chip">${esc(w.phase)}</span>` : ''}
          </div>
          <div class="worker-role">${esc(w.role || '')}</div>
        </div>
        ${renderStatusBadge(w)}
      </div>

      <div class="model-chips">
        <span class="chip ${modelBadgeCls}">${esc(modelLabel)}</span>
        ${w.mode && w.mode !== 'orchestrator' ? `<span class="chip mono">${esc(w.mode)}</span>` : ''}
        <span class="chip mono tabular">${esc(t('turnsShort', { n: w.turnsCompleted || 0 }))}${w.lastDurationSec ? ` · ${esc(fmtDuration(w.lastDurationSec))}` : ''}</span>
        ${u.output_tokens ? `<span class="chip mono tabular">${esc(t('outCacheChip', { out: fmtNum(u.output_tokens), pct: cachePct }))}</span>` : ''}
        ${w.ownedPaths?.length ? `<span class="chip mono" title="${esc(t('ownedTooltip', { paths: w.ownedPaths.join(', ') }))}">${ICONS.lock}${esc(w.ownedPaths.slice(0, 2).join(', '))}${w.ownedPaths.length > 2 ? '…' : ''}</span>` : ''}
        ${gate ? `<span class="chip ${gate.auditBlock ? 'danger' : gate.humanApproved || gate.auditPass ? 'codex' : ''}">${ICONS.shield}${esc(gateText)}</span>` : ''}
      </div>

      ${
        typeof w.progress === 'number'
          ? `<div class="micro-bar-wrap tabular">
              <div class="micro-bar"><div class="micro-bar-fill ${isGemini ? 'gemini' : ''}" style="width:${Math.max(0, Math.min(100, w.progress))}%"></div></div>
              <span>${Math.round(w.progress)}%</span>
            </div>`
          : ''
      }

      <div class="live-capsule">${esc(w.liveSummary || t('standingBy'))}</div>

      <div class="worker-footer">
        <div class="worker-actions">
          <button class="sm quiet" data-action="toggle-events" data-worker="${esc(w.name)}">
            ${isExpanded ? esc(t('hide')) : esc(t('logCount', { n: allEvs.length }))}
          </button>
          ${w.lastMessageId ? `<button class="sm quiet" data-action="jump-board" data-worker="${esc(w.name)}">#${w.lastMessageId}</button>` : ''}
          ${w.worktree?.worktreePath && !w.worktree?.cleanedUp ? `<button class="sm" data-action="open-diff" data-worker="${esc(w.name)}">${ICONS.branch}${esc(t('diffAndGate'))}</button>` : ''}
          ${w.provider === 'manual' ? `<button class="sm primary" data-action="goto-manual" data-worker="${esc(w.name)}">${esc(t('slotBtn'))}</button>` : ''}
        </div>
        <div style="display:flex;gap:4px;">
          ${isGemini && (isRunning || w.isStale) ? `<button class="sm ${w.isStale ? 'warn-btn' : 'quiet'}" data-action="mark-idle" data-worker="${esc(w.name)}">${esc(t('markIdleBtn'))}</button>` : ''}
          ${isRunning && isCodex ? `<button class="sm danger" data-action="stop-worker" data-worker="${esc(w.name)}">${esc(t('stopBtn'))}</button>` : ''}
        </div>
      </div>

      ${
        isExpanded
          ? `<div class="timeline-list" data-scroll-id="worker-ev-${esc(w.name)}" style="max-height:155px;">
              ${
                evs.length
                  ? evs
                      .map(
                        (e) => `
                        <div class="timeline-row" style="grid-template-columns:8px 50px 92px 1fr;">
                          <span class="tl-dot ${esc(w.provider)}"></span>
                          <span class="tl-time tabular">${esc(fmtTime(e.ts))}</span>
                          <span class="tl-label ${esc(w.provider)}">${esc(e.label || e.type)}</span>
                          <span class="tl-detail">${esc(e.detail || '')}</span>
                        </div>`,
                      )
                      .join('')
                  : `<div style="font-size:11px;color:var(--text-3);padding:4px;">${esc(t('noEventsYet'))}</div>`
              }
            </div>`
          : ''
      }
    </div>
  `;
}

function renderCompactRow(w) {
  const u = w.usage || {};
  const gate = getGateSummaryForWorker(w);
  return `
    <div class="compact-row">
      <div style="display:flex;align-items:center;gap:6px;min-width:0;">
        <span class="tl-dot ${esc(w.provider)}"></span>
        <span class="worker-name" style="overflow:hidden;text-overflow:ellipsis;white-space:nowrap;" title="${esc(w.name)}">${esc(w.name)}</span>
      </div>
      <span class="chip ${w.provider === 'gemini' ? 'gemini' : w.provider === 'codex' ? 'codex' : 'manual'} hide-sm" style="width:fit-content;">${esc(w.model || w.provider)}</span>
      <div class="hide-sm">${renderStatusBadge(w)}</div>
      <div class="compact-summary hide-sm" title="${esc(w.liveSummary || '')}">
        ${u.output_tokens ? `<span class="tabular" style="font-family:var(--mono);color:var(--text-3);margin-right:6px;">${fmtNum(u.output_tokens)} tok</span>` : ''}
        ${esc(w.liveSummary || w.role || t('readyShort'))}
      </div>
      <div style="display:flex;gap:4px;justify-content:flex-end;">
        ${gate ? `<button class="sm" data-action="open-diff" data-worker="${esc(w.name)}">${ICONS.branch}${esc(t('gateShort'))}</button>` : ''}
        ${w.lastMessageId ? `<button class="sm quiet" data-action="jump-board" data-worker="${esc(w.name)}">#${w.lastMessageId}</button>` : ''}
        ${w.provider === 'gemini' && (w.status === 'running' || w.isStale) ? `<button class="sm ${w.isStale ? 'warn-btn' : 'quiet'}" data-action="mark-idle" data-worker="${esc(w.name)}">${esc(t('idleShort'))}</button>` : ''}
        ${w.status === 'running' && w.provider === 'codex' ? `<button class="sm danger" data-action="stop-worker" data-worker="${esc(w.name)}">${esc(t('stopBtn'))}</button>` : ''}
      </div>
    </div>
  `;
}

function renderDualFleetHero(swarm, fleet) {
  const g = fleet?.gemini || { total: 0, subagents: 0, running: 0, turns: 0, messages: 0, models: [] };
  const c = fleet?.codex || { total: 0, running: 0, turns: 0, messages: 0, totalIn: 0, totalOut: 0, cachePct: 0, worktrees: 0 };
  const gov = fleet?.governance || { strictGate: false, requireDryRunBeforeMerge: true, unreadHumanCount: 0, pinnedCount: 0 };
  const roundPct = Math.min(100, Math.round(((swarm.round || 1) / Math.max(1, swarm.maxRounds || 4)) * 100));

  return `
    <div class="hero-card">
      <div class="hero-top">
        <div style="min-width:0;flex:1;">
          <h1 class="hero-title">${esc(swarm.title)}</h1>
          <div class="hero-meta">
            <code>${esc(swarm.id)}</code>
            <code title="${esc(swarm.workspace)}">${esc(shortPath(swarm.workspace))}</code>
            <span class="tabular">${esc(t('postsCount', { n: state.board.length }))}</span>
          </div>
        </div>
        <div class="round-badge">
          <span class="round-text tabular">${esc(t('roundBadge', { r: swarm.round || 1, m: swarm.maxRounds || 4 }))}</span>
          <div class="round-bar"><div class="round-fill" style="width:${roundPct}%"></div></div>
        </div>
      </div>

      ${swarm.goal ? `<p class="hero-goal">${esc(swarm.goal)}</p>` : ''}

      <div class="gov-strip">
        <div class="gov-left">
          <button class="sm ${gov.strictGate ? 'primary' : ''}" id="btn-toggle-strict-gate" title="${esc(t('strictGateTip'))}">
            ${gov.strictGate ? ICONS.shieldCheck : ICONS.shield}
            ${esc(gov.strictGate ? t('strictGateOn') : t('strictGateOff'))}
          </button>
          <span class="chip">${ICONS.check}${esc(t('dryRunRequired'))}</span>
          ${(() => {
            const prof = gov.styleProfile || 'none';
            const sg = swarm.styleGate || {};
            const profLabel =
              prof === 'academic-en'
                ? t('styleAcademic')
                : prof === 'concise-cn'
                  ? t('styleCn')
                  : prof === 'custom'
                    ? t('styleCustom')
                    : t('styleOff');
            const stCls =
              prof === 'none'
                ? 'quiet'
                : sg.status === 'pass'
                  ? ''
                  : sg.status === 'needs_purification'
                    ? 'warn-btn'
                    : '';
            const suffix =
              prof === 'none'
                ? ''
                : sg.status === 'pass'
                  ? ` · ${t('stylePassTag')}${sg.score !== null && sg.score !== undefined ? ` (${sg.score})` : ''}`
                  : sg.status === 'needs_purification'
                    ? ` · ${t('styleNeedsTag')}`
                    : '';
            return `<button class="sm ${stCls}" id="btn-cycle-style-profile" style="${sg.status === 'pass' && prof !== 'none' ? 'border-color:var(--green-border);color:var(--green);background:var(--green-tint);' : ''}" title="${esc(t('styleGateTip'))}">${ICONS.feather}${esc(profLabel + suffix)}</button>`;
          })()}
          <button class="sm ${state.deferredOpen ? 'primary' : gov.openDeferredCount > 0 ? '' : 'quiet'}" id="btn-toggle-deferred" title="${esc(t('deferredTip'))}">
            ${ICONS.inbox}${esc(t('deferredBtn', { n: gov.openDeferredCount || 0 }))}
          </button>
          <button class="sm quiet" id="btn-jump-pinned">${ICONS.pin}${esc(t('pinnedCount', { n: gov.pinnedCount }))}</button>
        </div>
        <div class="gov-right">
          ${
            gov.unreadHumanCount > 0
              ? `<button class="sm warn-btn" id="btn-jump-unread">${ICONS.bell}${esc(t('unreadNotes', { n: gov.unreadHumanCount }))}</button>`
              : `<span class="section-sub">${esc(t('autoInjectActive'))}</span>`
          }
        </div>
      </div>

      ${
        state.deferredOpen
          ? (() => {
              const allNotes = Array.isArray(swarm.deferredNotes) ? swarm.deferredNotes : [];
              const shown = state.deferredShowAll ? allNotes : allNotes.filter((n) => n.status === 'open');
              return `
                <div class="deferred-drawer">
                  <div class="panel-head">
                    <span class="panel-title">${ICONS.inbox}<span>${esc(t('deferredTitle'))}</span></span>
                    <div style="display:flex;gap:5px;align-items:center;">
                      <button class="sm quiet" id="btn-deferred-filter">${esc(state.deferredShowAll ? t('deferredOpenOnly') : t('deferredShowAll'))}</button>
                      <button class="sm quiet" id="btn-close-deferred">${esc(t('hide'))}</button>
                    </div>
                  </div>
                  <div class="deferred-list" data-scroll-id="deferred-list">
                    ${
                      shown.length
                        ? shown
                            .slice()
                            .reverse()
                            .map(
                              (n) => `
                              <div class="deferred-row ${n.status !== 'open' ? 'done' : ''}">
                                <div class="deferred-row-main">
                                  <span class="chip ${n.severity === 'P2' ? 'manual' : ''}">${esc(n.severity || 'P3')}</span>
                                  <span class="deferred-text">${esc(n.text)}</span>
                                </div>
                                <div style="display:flex;align-items:center;gap:5px;flex-shrink:0;">
                                  <span class="deferred-meta">${esc(n.author || '')}${n.targetWorker ? ` → @${esc(n.targetWorker)}` : ''}</span>
                                  ${
                                    n.status === 'open'
                                      ? `<button class="sm quiet" data-defer-act="resolved" data-defer-id="${n.id}">${esc(t('resolveBtn'))}</button>
                                         <button class="sm quiet" data-defer-act="dismissed" data-defer-id="${n.id}">${esc(t('dismissBtn'))}</button>`
                                      : `<button class="sm quiet" data-defer-act="open" data-defer-id="${n.id}">${esc(t('reopenBtn'))}</button>`
                                  }
                                </div>
                              </div>`,
                            )
                            .join('')
                        : `<div style="font-size:11.5px;color:var(--text-3);padding:6px 4px;">${esc(t('deferredEmpty'))}</div>`
                    }
                  </div>
                </div>
              `;
            })()
          : ''
      }

      <div class="fleet-bento">
        <div class="fleet-tile gemini">
          <div class="fleet-tile-head">
            <span class="fleet-name" style="color:var(--blue);">${ICONS.spark}<span style="color:var(--text-1);">${esc(t('geminiSwarm'))}</span></span>
            <span class="chip ${g.running ? 'gemini' : ''} tabular">
              ${g.running ? esc(t('activeCount', { n: g.running })) : g.stale ? esc(t('staleCount', { n: g.stale })) : esc(t('standby'))}
            </span>
          </div>
          <div class="fleet-kpis tabular">
            <div class="kpi-item"><span class="kpi-val">${g.total}</span><span class="kpi-label">${esc(t('nodesSub', { sub: g.subagents }))}</span></div>
            <div class="kpi-item"><span class="kpi-val">${g.turns}</span><span class="kpi-label">${esc(t('turnsLabel'))}</span></div>
            <div class="kpi-item"><span class="kpi-val">${g.messages}</span><span class="kpi-label">${esc(t('postsLabel'))}</span></div>
          </div>
          <div class="model-chips">
            ${
              (g.models || []).length
                ? g.models.slice(0, 4).map((m) => `<span class="chip gemini">${esc(m)}</span>`).join('')
                : '<span class="chip gemini">Gemini Neon</span>'
            }
            ${g.coordinatorPhase ? `<span class="chip">${esc(g.coordinatorPhase)}</span>` : ''}
          </div>
        </div>

        <div class="fleet-tile codex">
          <div class="fleet-tile-head">
            <span class="fleet-name" style="color:var(--green);">${ICONS.terminal}<span style="color:var(--text-1);">${esc(t('codexSwarm'))}</span></span>
            <span class="chip ${c.running ? 'codex' : ''} tabular">
              ${c.running ? esc(t('runningCount', { n: c.running })) : c.total ? esc(t('idle')) : esc(t('standby'))}
            </span>
          </div>
          <div class="fleet-kpis tabular">
            <div class="kpi-item"><span class="kpi-val">${c.total}</span><span class="kpi-label">${esc(t('workersWt', { wt: c.worktrees }))}</span></div>
            <div class="kpi-item"><span class="kpi-val">${fmtNum(c.totalOut)}</span><span class="kpi-label">${esc(t('outputTokLabel'))}</span></div>
            <div class="kpi-item"><span class="kpi-val">${c.turns}</span><span class="kpi-label">${esc(t('turnsLabel'))}</span></div>
          </div>
          <div class="micro-bar-wrap tabular">
            <span>${esc(t('cachePct', { pct: c.cachePct }))}</span>
            <div class="micro-bar"><div class="micro-bar-fill" style="width:${c.cachePct}%"></div></div>
            <span>${esc(t('inTok', { n: fmtNum(c.totalIn) }))}</span>
          </div>
        </div>
      </div>
    </div>
  `;
}

function renderFleetGroup(workers, useCompact) {
  if (!workers.length) return '';
  if (!useCompact) {
    return `<div class="workers-grid">${workers.map(renderWorkerCard).join('')}</div>`;
  }
  const active = workers.filter((w) => w.status === 'running' || w.status === 'awaiting_human' || w.isStale);
  const rest = workers.filter((w) => !active.includes(w));
  return `
    ${active.length ? `<div class="workers-grid">${active.map(renderWorkerCard).join('')}</div>` : ''}
    ${rest.length ? `<div class="workers-compact">${rest.map(renderCompactRow).join('')}</div>` : ''}
  `;
}

function renderOverview(swarm, workers) {
  const geminiWorkers = workers
    .filter((w) => w.provider === 'gemini')
    .sort((a, b) => Number(Boolean(b.isCoordinator)) - Number(Boolean(a.isCoordinator)));
  const codexWorkers = workers.filter((w) => w.provider === 'codex');
  const manualWorkers = workers.filter((w) => w.provider === 'manual');

  const autoCompact = workers.length >= 7;
  const useCompact = state.density === 'compact' || (state.density === 'auto' && autoCompact);

  const providerMap = {};
  for (const w of workers) providerMap[w.name] = w.provider;

  const mergedEvents = [];
  for (const [wName, evs] of Object.entries(state.workerEvents || {})) {
    const prov = providerMap[wName] || (wName.includes('astra') ? 'codex' : 'gemini');
    for (const ev of evs || []) mergedEvents.push({ ...ev, workerName: wName, provider: prov });
  }
  mergedEvents.sort((a, b) => String(b.ts || '').localeCompare(String(a.ts || '')));
  const filteredEvents =
    state.timelineFilter === 'all'
      ? mergedEvents.slice(0, 40)
      : mergedEvents.filter((e) => e.provider === state.timelineFilter).slice(0, 40);

  const showGemini = state.fleetFilter === 'all' || state.fleetFilter === 'gemini';
  const showCodex = state.fleetFilter === 'all' || state.fleetFilter === 'codex';
  const showManual = manualWorkers.length > 0 && (state.fleetFilter === 'all' || state.fleetFilter === 'manual');

  return `
    ${
      showGemini
        ? `<section class="fleet-section">
            <div class="section-header">
              <span class="section-title" style="color:var(--blue);">${ICONS.spark}<span style="color:var(--text-2);">${esc(t('geminiSwarm'))}</span></span>
              <span class="section-sub tabular">${esc(t('agentsSub', { n: geminiWorkers.length }))}</span>
            </div>
            ${geminiWorkers.length ? renderFleetGroup(geminiWorkers, useCompact) : `<div class="empty">${esc(t('noGeminiWorkers'))}</div>`}
          </section>`
        : ''
    }

    ${
      showCodex
        ? `<section class="fleet-section">
            <div class="section-header">
              <span class="section-title" style="color:var(--green);">${ICONS.terminal}<span style="color:var(--text-2);">${esc(t('codexSwarm'))}</span></span>
              <span class="section-sub tabular">${esc(t('workersConcurrentSub', { n: codexWorkers.length, m: swarm.maxConcurrentCodex || 2 }))}</span>
            </div>
            ${codexWorkers.length ? renderFleetGroup(codexWorkers, useCompact) : `<div class="empty">${esc(t('noCodexWorkers'))}</div>`}
          </section>`
        : ''
    }

    ${
      showManual
        ? `<section class="fleet-section">
            <div class="section-header">
              <span class="section-title">${esc(t('manualSectionTitle'))}</span>
              <span class="section-sub tabular">${esc(t('slotsSub', { n: manualWorkers.length }))}</span>
            </div>
            <div class="workers-grid">${manualWorkers.map(renderWorkerCard).join('')}</div>
          </section>`
        : ''
    }

    <div class="panel">
      <div class="panel-head">
        <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;">
          <span class="panel-title">${esc(t('timelineTitle'))}</span>
          <div class="filter-pills">
            <button class="filter-pill ${state.timelineFilter === 'all' ? 'active' : ''}" data-tl-filter="all">${esc(t('filterAll'))}</button>
            <button class="filter-pill gemini ${state.timelineFilter === 'gemini' ? 'active' : ''}" data-tl-filter="gemini">Gemini · Neon</button>
            <button class="filter-pill codex ${state.timelineFilter === 'codex' ? 'active' : ''}" data-tl-filter="codex">GPT · Astra</button>
          </div>
        </div>
        <span class="section-sub tabular">${esc(hasRunningWorkers() ? t('liveDeltaSync') : t('idleDeltaSync'))}</span>
      </div>
      <div class="timeline-list" data-scroll-id="main-timeline">
        ${
          filteredEvents.length
            ? filteredEvents
                .map(
                  (e) => `
                  <div class="timeline-row">
                    <span class="tl-dot ${esc(e.provider)}"></span>
                    <span class="tl-time tabular">${esc(fmtTime(e.ts))}</span>
                    <span class="tl-who" title="${esc(e.workerName)}">${esc(e.workerName)}</span>
                    <span class="tl-label ${esc(e.provider)}" title="${esc(e.label || e.type)}">${esc(e.label || e.type)}</span>
                    <span class="tl-detail">${esc(e.detail || '')}</span>
                  </div>`,
                )
                .join('')
            : `<div style="font-size:12px;color:var(--text-3);padding:8px 4px;">${esc(t('noActivityFilter'))}</div>`
        }
      </div>
    </div>
  `;
}

function renderBoard() {
  const pinnedMsgs = state.board.filter(
    (m) => m.pinned || m.kind === 'goal' || m.kind === 'contract' || m.kind === 'decision',
  );
  const authors = Array.from(new Set(state.board.map((m) => m.author)));
  let msgs = state.board;
  if (state.boardFleetFilter !== 'all') {
    msgs = msgs.filter((m) => (m.authorType || 'gemini') === state.boardFleetFilter);
  }
  if (state.boardAuthorFilter !== 'all') {
    msgs = msgs.filter((m) => m.author === state.boardAuthorFilter);
  }

  return `
    ${
      pinnedMsgs.length
        ? `<div class="pinned-deck">
            <div class="panel-head">
              <span class="panel-title" style="color:var(--indigo);">${ICONS.pin}<span>${esc(t('pinnedDeckTitle'))}</span></span>
              <span class="section-sub tabular">${esc(t('itemsCount', { n: pinnedMsgs.length }))}</span>
            </div>
            ${pinnedMsgs
              .slice(-5)
              .reverse()
              .map(
                (m) => `
                <div class="pinned-item">
                  <div style="min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">
                    <span class="chip indigo" style="margin-right:6px;">${esc(tKind(m.kind))}</span>
                    <strong>#${m.id}</strong> · ${esc(m.summary || m.content.slice(0, 120))}
                  </div>
                  ${m.fullPath ? `<button class="sm quiet" data-action="open-file" data-path="${esc(m.fullPath)}">${esc(t('openMd'))}</button>` : ''}
                </div>`,
              )
              .join('')}
          </div>`
        : ''
    }

    <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap;">
      <div class="filter-pills">
        <button class="filter-pill ${state.boardFleetFilter === 'all' ? 'active' : ''}" data-board-fleet="all">${esc(t('filterAll'))}</button>
        <button class="filter-pill gemini ${state.boardFleetFilter === 'gemini' ? 'active' : ''}" data-board-fleet="gemini">Gemini · Neon</button>
        <button class="filter-pill codex ${state.boardFleetFilter === 'codex' ? 'active' : ''}" data-board-fleet="codex">GPT · Astra</button>
        <button class="filter-pill ${state.boardFleetFilter === 'human' ? 'active' : ''}" data-board-fleet="human">${esc(t('filterHuman'))}</button>
      </div>
      <select id="board-author-filter">
        <option value="all" ${state.boardAuthorFilter === 'all' ? 'selected' : ''}>${esc(t('allAuthors', { n: state.board.length }))}</option>
        ${authors.map((a) => `<option value="${esc(a)}" ${state.boardAuthorFilter === a ? 'selected' : ''}>${esc(a)}</option>`).join('')}
      </select>
    </div>

    <div class="msg-list">
      ${
        msgs.length
          ? msgs
              .slice()
              .reverse()
              .map((m) => {
                const raw = String(m.content || m.summary || '');
                const isLong = raw.length > 1100;
                const expanded = state.expandedMessages.has(m.id);
                const shownText = isLong && !expanded ? `${raw.slice(0, 1100)}\n…` : raw;
                const typeCls = m.authorType || 'gemini';
                const chipCls = typeCls === 'codex' ? 'codex' : typeCls === 'manual' ? 'manual' : typeCls === 'human' ? 'indigo' : 'gemini';

                return `
                  <article class="msg-card type-${esc(typeCls)}">
                    <div class="msg-head">
                      <div class="msg-author">
                        <span class="chip ${chipCls}">${esc(tAuthorType(typeCls))}</span>
                        <span>${esc(m.author)}</span>
                        ${m.to ? `<span style="color:var(--text-3);font-weight:400;">→ @${esc(m.to)}</span>` : ''}
                        <span class="chip">${esc(tKind(m.kind || 'update'))}</span>
                        ${m.pinned ? `<span class="chip indigo">${ICONS.pin}${esc(t('pinnedChip'))}</span>` : ''}
                      </div>
                      <div class="msg-meta tabular">#${m.id} · R${m.round || 1} · ${esc(fmtTime(m.ts))}</div>
                    </div>
                    <div class="msg-body">${renderMarkdownSafe(shownText)}</div>
                    <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap;">
                      <div class="msg-artifacts">
                        ${m.fullPath ? `<button class="sm" data-action="open-file" data-path="${esc(m.fullPath)}">${esc(t('fullMd'))}</button>` : ''}
                        ${(m.artifacts || [])
                          .map((a) => `<button class="sm" data-action="open-file" data-path="${esc(a)}">${esc(t('openArtifact', { name: String(a).split(/[\\/]/).pop() }))}</button>`)
                          .join('')}
                      </div>
                      ${
                        isLong
                          ? `<button class="sm quiet" data-action="toggle-msg" data-msg-id="${m.id}">
                              ${expanded ? esc(t('showLess')) : esc(t('expandChars', { n: fmtNum(raw.length) }))}
                            </button>`
                          : ''
                      }
                    </div>
                  </article>
                `;
              })
              .join('')
          : `<div class="empty"><div class="empty-title">${esc(t('noMatchingMsgs'))}</div><div>${esc(t('adjustFilter'))}</div></div>`
      }
    </div>

    <div class="composer">
      <div class="panel-title">${ICONS.bell}<span>${esc(t('steeringTitle'))}</span></div>
      <textarea id="human-note-input" placeholder="${esc(t('steeringPlaceholder'))}">${esc(state.humanDraft)}</textarea>
      <div class="composer-row">
        <span class="section-sub">${esc(t('steeringHelp'))}</span>
        <div style="display:flex;gap:6px;">
          <button id="btn-post-note">${esc(t('queueNoteBtn'))}</button>
          ${state.canMessage ? `<button id="btn-post-notify" class="primary">${esc(t('postWakeBtn'))}</button>` : ''}
        </div>
      </div>
    </div>
  `;
}

function renderManual(workers) {
  const manualWorkers = workers.filter((w) => w.provider === 'manual');
  if (!manualWorkers.length) {
    return `
      <div class="empty">
        <div class="empty-title">${esc(t('noManualTitle'))}</div>
        <div>${esc(t('noManualDesc'))}</div>
      </div>
    `;
  }

  return manualWorkers
    .map((w) => {
      const m = w.manual || {};
      const draft = state.manualDrafts[w.name] || '';
      return `
        <div class="panel">
          <div class="panel-head">
            <div style="display:flex;align-items:center;gap:8px;">
              <span class="chip manual">${esc(t('manualChip'))}</span>
              <span class="panel-title">${esc(w.name)}</span>
              <span class="section-sub">${esc(w.role || '')}</span>
            </div>
            ${renderStatusBadge(w)}
          </div>
          <div class="model-chips">
            <span class="chip tabular">${esc(t('roundNum', { r: m.round || 1 }))}</span>
            ${m.briefPath ? `<span class="chip mono" title="${esc(m.briefPath)}">${esc(t('briefPrefix', { p: shortPath(m.briefPath) }))}</span>` : ''}
            ${m.replyPath ? `<span class="chip mono" title="${esc(m.replyPath)}">${esc(t('replyPrefix', { p: shortPath(m.replyPath) }))}</span>` : ''}
          </div>
          <div style="display:flex;gap:6px;flex-wrap:wrap;">
            ${m.briefPath ? `<button class="sm" data-action="open-file" data-path="${esc(m.briefPath)}">${esc(t('openBrief'))}</button>` : ''}
            ${m.briefPreview ? `<button class="sm" data-action="copy-brief" data-worker="${esc(w.name)}">${esc(t('copyBrief'))}</button>` : ''}
            <button class="sm" data-action="manual-load-file" data-worker="${esc(w.name)}">${esc(t('loadReplyFile'))}</button>
          </div>
          ${m.briefPreview ? `<div class="code-well">${esc(m.briefPreview)}</div>` : ''}
          <textarea data-manual-draft="${esc(w.name)}" placeholder="${esc(t('pasteReplyPlaceholder'))}" style="width:100%;min-height:88px;resize:vertical;">${esc(draft)}</textarea>
          <div style="display:flex;gap:6px;justify-content:flex-end;flex-wrap:wrap;">
            <button data-action="manual-submit" data-worker="${esc(w.name)}">${esc(t('submitBoardBtn'))}</button>
            ${state.canMessage ? `<button class="primary" data-action="manual-submit-notify" data-worker="${esc(w.name)}">${esc(t('submitNotifyBtn'))}</button>` : ''}
          </div>
        </div>
      `;
    })
    .join('');
}

function renderDiffHtml(diffText) {
  if (!diffText) return `<div class="empty">${esc(t('noDiffChanges'))}</div>`;
  const html = diffText
    .split(/\r?\n/)
    .map((line) => {
      if (line.startsWith('+') && !line.startsWith('+++')) return `<span class="diff-add">${esc(line)}</span>`;
      if (line.startsWith('-') && !line.startsWith('---')) return `<span class="diff-del">${esc(line)}</span>`;
      if (line.startsWith('@@') || line.startsWith('diff --git')) return `<span class="diff-hunk">${esc(line)}</span>`;
      return esc(line);
    })
    .join('\n');
  return `<div class="diff-pre" data-scroll-id="diff-pre">${html}</div>`;
}

function renderDiffs(workers) {
  const wtWorkers = workers.filter((w) => w.worktree?.worktreePath && !w.worktree?.cleanedUp);
  if (!wtWorkers.length) {
    return `
      <div class="empty">
        <div class="empty-title">${esc(t('noWorktreesTitle'))}</div>
        <div>${t('noWorktreesDesc')}</div>
      </div>
    `;
  }

  const activeName =
    state.selectedDiffWorker && wtWorkers.some((w) => w.name === state.selectedDiffWorker)
      ? state.selectedDiffWorker
      : wtWorkers[0].name;
  const activeWorker = wtWorkers.find((w) => w.name === activeName);
  const gate = getGateSummaryForWorker(activeWorker) || {};
  const strictGate = Boolean(state.swarm?.governance?.strictGate);
  const violations = state.diffData?.territoryViolations || [];

  return `
    <div class="panel">
      <div class="panel-head">
        <div style="display:flex;gap:8px;align-items:center;flex-wrap:wrap;">
          <span class="panel-title">${ICONS.branch}<span>${esc(t('diffsTitle'))}</span></span>
          <select id="diff-worker-select">
            ${wtWorkers
              .map((w) => `<option value="${esc(w.name)}" ${w.name === activeName ? 'selected' : ''}>${esc(w.name)} · ${esc(w.worktree.branch)}</option>`)
              .join('')}
          </select>
          <button class="sm" id="btn-reload-diff">${ICONS.refresh}${esc(t('reloadBtn'))}</button>
        </div>
        <div style="display:flex;gap:6px;flex-wrap:wrap;">
          ${
            gate.humanApproved
              ? `<button class="sm warn-btn" id="btn-revoke-merge" data-worker="${esc(activeName)}">${esc(t('revokeApprovalBtn'))}</button>`
              : `<button class="sm approve" id="btn-approve-merge" data-worker="${esc(activeName)}">${ICONS.check}${esc(t('approveMergeBtn'))}</button>`
          }
          ${state.canMessage ? `<button class="sm primary" id="btn-ask-merge">${esc(t('askMergeBtn'))}</button>` : ''}
        </div>
      </div>

      <div class="gate-pipeline">
        <div class="gate-step ${gate.dryOk ? 'pass' : ''}">
          <span class="gate-step-label">${esc(t('stage1Label'))}</span>
          <span class="gate-step-val">${gate.dryOk ? `${ICONS.check}${esc(t('stage1Pass'))}` : esc(t('stage1Pending'))}</span>
          <span class="gate-step-sub">${esc(gate.dryOk ? t('stage1PassSub') : t('stage1PendingSub'))}</span>
        </div>
        <div class="gate-step ${gate.auditBlock ? 'block' : gate.auditPass ? 'pass' : ''}">
          <span class="gate-step-label">${esc(t('stage2Label'))}</span>
          <span class="gate-step-val">${gate.auditBlock ? `${ICONS.alert}${esc(t('stage2Veto'))}${gate.blockCount ? ` (${gate.blockCount}/${state.swarm?.governance?.maxBlockRounds || 2})` : ''}` : gate.auditPassWithNotes ? `${ICONS.shieldCheck}${esc(t('stage2PassNotes', { n: gate.auditDeferredCount || 0 }))}` : gate.auditPass ? `${ICONS.shieldCheck}${esc(t('stage2Pass'))}` : esc(strictGate ? t('stage2Required') : t('stage2Optional'))}</span>
          <span class="gate-step-sub">${gate.auditReviewer ? esc(t('stage2By', { name: gate.auditReviewer })) : esc(t('stage2Hint'))}</span>
        </div>
        <div class="gate-step ${gate.humanApproved ? 'pass' : ''}">
          <span class="gate-step-label">${esc(t('stage3Label'))}</span>
          <span class="gate-step-val">${gate.humanApproved ? `${ICONS.check}${esc(t('stage3Approved'))}` : esc(t('stage3Unsigned'))}</span>
          <span class="gate-step-sub">${gate.fp ? esc(t('stage3Bound', { fp: gate.fp.slice(0, 8) })) : esc(t('stage3Hint'))}</span>
        </div>
      </div>

      <div class="model-chips">
        <span class="chip mono">${esc(t('branchChip', { b: activeWorker?.worktree?.branch || '' }))}</span>
        <span class="chip mono">${esc(t('baseChip', { c: (activeWorker?.worktree?.baseCommit || '').slice(0, 8) }))}</span>
        ${activeWorker?.ownedPaths?.length ? `<span class="chip mono">${ICONS.lock}${esc(t('ownsChip', { p: activeWorker.ownedPaths.join(', ') }))}</span>` : `<span class="chip">${esc(t('unrestrictedPaths'))}</span>`}
      </div>

      ${
        gate.convergenceEscalation
          ? `<div class="alert-box warn">${ICONS.alert}<span>${esc(t('convergenceWarn', { c: gate.blockCount, m: state.swarm?.governance?.maxBlockRounds || 2 }))}</span></div>`
          : ''
      }

      ${
        violations.length
          ? `<div class="alert-box danger">${ICONS.alert}<span><strong>${esc(t('territoryViolationTitle'))}</strong> ${esc(t('territoryViolationBody'))} <code>${esc(violations.join(', '))}</code></span></div>`
          : ''
      }

      ${
        state.diffLoading
          ? `<div class="empty">${esc(t('loadingDiff'))}</div>`
          : state.diffData?.error
            ? `<div class="empty">${esc(state.diffData.error)}</div>`
            : state.diffData
              ? `
                ${state.diffData.stat ? `<div class="code-well" style="max-height:130px;">${esc(state.diffData.stat)}</div>` : ''}
                ${renderDiffHtml(state.diffData.diff)}
              `
              : `<div class="empty">${esc(t('clickReloadDiff'))}</div>`
      }
    </div>
  `;
}

function renderPreservingScroll() {
  const savedWindowY = window.scrollY;
  const savedScrolls = {};
  document.querySelectorAll('[data-scroll-id]').forEach((el) => {
    savedScrolls[el.getAttribute('data-scroll-id')] = el.scrollTop;
  });

  render();

  window.scrollTo(0, savedWindowY);
  document.querySelectorAll('[data-scroll-id]').forEach((el) => {
    const id = el.getAttribute('data-scroll-id');
    if (savedScrolls[id] !== undefined) el.scrollTop = savedScrolls[id];
  });
}

function render() {
  const root = document.getElementById('root');
  if (!root) return;

  const swarm = state.swarm;
  const workers = swarm ? Object.values(swarm.workers || {}) : [];
  const fleet = state.fleetSummary;
  const wtCount = workers.filter((w) => w.worktree?.worktreePath && !w.worktree?.cleanedUp).length;
  const manualCount = workers.filter((w) => w.provider === 'manual').length;
  const useCompact = state.density === 'compact' || (state.density === 'auto' && workers.length >= 7);

  const gHealth = state.geminiHealth || { engine: 'Gemini Neon', ready: true, activeCount: 0 };
  const cHealth = state.codexHealth;
  const cCls = !cHealth ? 'warn' : cHealth.found && cHealth.authPresent ? 'codex' : 'err';
  const cText = !cHealth
    ? t('codexChecking')
    : cHealth.found
      ? `${cHealth.defaultModel || 'GPT-6.3-Astra'}${fleet?.codex?.running ? ` · ${fleet.codex.running}` : ''}`
      : t('codexMissing');
  const gText = `${gHealth.engine || 'Gemini Neon'}${gHealth.activeCount ? ` · ${gHealth.activeCount}` : ''}`;

  let contentHtml = '';
  if (!swarm) {
    contentHtml = `
      <div class="empty">
        <div class="empty-title">${esc(t('readyTitle'))}</div>
        <div>${t('readyDesc')}</div>
      </div>
    `;
  } else {
    const heroHtml = renderDualFleetHero(swarm, fleet);
    const navHtml = `
      <div class="nav-row">
        <div class="segmented" role="tablist">
          <button class="seg-btn ${state.activeTab === 'overview' ? 'active' : ''}" data-tab="overview">
            ${esc(t('tabOverview'))} <span class="seg-count tabular">${workers.length}</span>
          </button>
          <button class="seg-btn ${state.activeTab === 'board' ? 'active' : ''}" data-tab="board">
            ${esc(t('tabBoard'))} <span class="seg-count tabular">${state.board.length}</span>
          </button>
          <button class="seg-btn ${state.activeTab === 'diffs' ? 'active' : ''}" data-tab="diffs">
            ${esc(t('tabDiffs'))} <span class="seg-count tabular">${wtCount}</span>
          </button>
          ${
            manualCount > 0 || state.activeTab === 'manual'
              ? `<button class="seg-btn ${state.activeTab === 'manual' ? 'active' : ''}" data-tab="manual">
                  ${esc(t('tabManual'))} <span class="seg-count tabular">${manualCount}</span>
                </button>`
              : ''
          }
        </div>

        ${
          state.activeTab === 'overview'
            ? `<div style="display:flex;align-items:center;gap:6px;flex-wrap:wrap;">
                <div class="filter-pills">
                  <button class="filter-pill ${state.fleetFilter === 'all' ? 'active' : ''}" data-fleet-filter="all">${esc(t('filterAll'))}</button>
                  <button class="filter-pill gemini ${state.fleetFilter === 'gemini' ? 'active' : ''}" data-fleet-filter="gemini">${esc(t('filterNeon'))}</button>
                  <button class="filter-pill codex ${state.fleetFilter === 'codex' ? 'active' : ''}" data-fleet-filter="codex">${esc(t('filterAstra'))}</button>
                </div>
                <button class="sm quiet" id="btn-toggle-density" title="${esc(t('densityTip'))}">
                  ${useCompact ? `${ICONS.grid}${esc(t('densityCards'))}` : `${ICONS.rows}${esc(t('densityCompact'))}`}
                </button>
              </div>`
            : ''
        }
      </div>
    `;

    let tabBody = '';
    if (state.activeTab === 'overview') tabBody = renderOverview(swarm, workers);
    else if (state.activeTab === 'board') tabBody = renderBoard();
    else if (state.activeTab === 'diffs') tabBody = renderDiffs(workers);
    else if (state.activeTab === 'manual') tabBody = renderManual(workers);

    contentHtml = heroHtml + navHtml + tabBody;
  }

  root.innerHTML = `
    <header class="topbar">
      <div class="brand-group">
        <div class="brand">
          <span class="brand-mark" aria-hidden="true">
            <svg width="13" height="13" viewBox="0 0 24 24" fill="none">
              <circle cx="7" cy="12" r="4" fill="#fff"/>
              <circle cx="17" cy="12" r="4" fill="#fff" fill-opacity="0.88"/>
              <path d="M9 8C11 6 13 6 15 8M9 16C11 18 13 18 15 16" stroke="#fff" stroke-width="1.8" stroke-linecap="round"/>
            </svg>
          </span>
          <span>Cross-Swarm</span>
        </div>
        <div class="engine-pills">
          <span class="engine-pill gemini tabular">
            <span class="status-dot ${gHealth.activeCount > 0 ? 'live' : ''}"></span>
            ${esc(gText)}
          </span>
          <span class="engine-pill ${cCls} tabular">
            <span class="status-dot ${fleet?.codex?.running > 0 ? 'live' : ''}"></span>
            ${esc(cText)}
          </span>
        </div>
      </div>

      <div class="topbar-controls">
        ${renderSwarmPicker()}
        <div class="lang-switch" role="group" aria-label="${esc(t('langSwitchTitle'))}" title="${esc(t('langSwitchTitle'))}">
          <button type="button" class="lang-btn ${state.lang === 'zh-CN' ? 'active' : ''}" data-lang="zh-CN">中文</button>
          <button type="button" class="lang-btn ${state.lang === 'en' ? 'active' : ''}" data-lang="en">EN</button>
        </div>
        <button id="btn-refresh" title="${esc(t('syncNow'))}">${ICONS.refresh}${esc(t('sync'))}</button>
      </div>
    </header>
    ${contentHtml}
  `;

  bindEvents();
}

function bindEvents() {
  document.querySelectorAll('[data-lang]').forEach((btn) => {
    btn.addEventListener('click', () => switchLang(btn.getAttribute('data-lang')));
  });

  document.getElementById('btn-refresh')?.addEventListener('click', () => {
    state.stateVersion = null;
    refreshState(true);
  });

  document.getElementById('btn-swarm-picker')?.addEventListener('click', (e) => {
    e.stopPropagation();
    state.swarmMenuOpen = !state.swarmMenuOpen;
    if (!state.swarmMenuOpen) {
      state.confirmDeleteSwarmId = null;
      state.swarmSearch = '';
    }
    renderPreservingScroll();
    if (state.swarmMenuOpen) {
      const searchEl = document.getElementById('swarm-search-input');
      if (searchEl) searchEl.focus();
    }
  });

  document.getElementById('swarm-popover')?.addEventListener('click', (e) => {
    e.stopPropagation();
  });

  document.getElementById('swarm-search-input')?.addEventListener('input', (e) => {
    state.swarmSearch = e.target.value;
    renderSwarmListOnly();
  });

  bindSwarmPopoverListEvents();

  document.getElementById('btn-toggle-strict-gate')?.addEventListener('click', toggleStrictGate);
  document.getElementById('btn-cycle-style-profile')?.addEventListener('click', cycleStyleProfile);
  document.getElementById('btn-toggle-deferred')?.addEventListener('click', () => {
    state.deferredOpen = !state.deferredOpen;
    renderPreservingScroll();
  });
  document.getElementById('btn-close-deferred')?.addEventListener('click', () => {
    state.deferredOpen = false;
    renderPreservingScroll();
  });
  document.getElementById('btn-deferred-filter')?.addEventListener('click', () => {
    state.deferredShowAll = !state.deferredShowAll;
    renderPreservingScroll();
  });
  document.querySelectorAll('[data-defer-act]').forEach((btn) => {
    btn.addEventListener('click', () => {
      updateDeferredNoteStatus(btn.getAttribute('data-defer-id'), btn.getAttribute('data-defer-act'));
    });
  });
  document.getElementById('btn-jump-pinned')?.addEventListener('click', () => {
    state.activeTab = 'board';
    state.boardFleetFilter = 'all';
    state.boardAuthorFilter = 'all';
    render();
  });
  document.getElementById('btn-jump-unread')?.addEventListener('click', () => {
    state.activeTab = 'board';
    state.boardFleetFilter = 'human';
    state.boardAuthorFilter = 'all';
    render();
  });
  document.getElementById('btn-toggle-density')?.addEventListener('click', () => {
    const workersCount = Object.keys(state.swarm?.workers || {}).length;
    const currentlyCompact = state.density === 'compact' || (state.density === 'auto' && workersCount >= 7);
    state.density = currentlyCompact ? 'cards' : 'compact';
    renderPreservingScroll();
  });

  document.querySelectorAll('[data-tab]').forEach((btn) => {
    btn.addEventListener('click', () => {
      state.activeTab = btn.getAttribute('data-tab');
      renderPreservingScroll();
      if (state.activeTab === 'diffs' && state.swarm) {
        const wt = Object.values(state.swarm.workers || {}).find((w) => w.worktree?.worktreePath && !w.worktree?.cleanedUp);
        if (wt && !state.diffData) loadDiff(state.selectedDiffWorker || wt.name);
      }
    });
  });

  document.querySelectorAll('[data-fleet-filter]').forEach((btn) => {
    btn.addEventListener('click', () => {
      state.fleetFilter = btn.getAttribute('data-fleet-filter');
      renderPreservingScroll();
    });
  });

  document.querySelectorAll('[data-tl-filter]').forEach((btn) => {
    btn.addEventListener('click', () => {
      state.timelineFilter = btn.getAttribute('data-tl-filter');
      renderPreservingScroll();
    });
  });

  document.querySelectorAll('[data-board-fleet]').forEach((btn) => {
    btn.addEventListener('click', () => {
      state.boardFleetFilter = btn.getAttribute('data-board-fleet');
      renderPreservingScroll();
    });
  });

  document.getElementById('board-author-filter')?.addEventListener('change', (e) => {
    state.boardAuthorFilter = e.target.value;
    renderPreservingScroll();
  });

  document.querySelectorAll('[data-action="toggle-events"]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const w = btn.getAttribute('data-worker');
      if (state.expandedWorkerEvents.has(w)) state.expandedWorkerEvents.delete(w);
      else state.expandedWorkerEvents.add(w);
      renderPreservingScroll();
    });
  });

  document.querySelectorAll('[data-action="jump-board"]').forEach((btn) => {
    btn.addEventListener('click', () => {
      state.activeTab = 'board';
      state.boardFleetFilter = 'all';
      state.boardAuthorFilter = btn.getAttribute('data-worker');
      render();
    });
  });

  document.querySelectorAll('[data-action="toggle-msg"]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const id = Number(btn.getAttribute('data-msg-id'));
      if (state.expandedMessages.has(id)) state.expandedMessages.delete(id);
      else state.expandedMessages.add(id);
      renderPreservingScroll();
    });
  });

  document.querySelectorAll('[data-action="stop-worker"]').forEach((btn) => {
    btn.addEventListener('click', () => stopWorker(btn.getAttribute('data-worker')));
  });
  document.querySelectorAll('[data-action="mark-idle"]').forEach((btn) => {
    btn.addEventListener('click', () => setWorkerIdle(btn.getAttribute('data-worker')));
  });

  document.querySelectorAll('[data-action="open-diff"]').forEach((btn) => {
    btn.addEventListener('click', () => {
      state.activeTab = 'diffs';
      loadDiff(btn.getAttribute('data-worker'));
    });
  });

  document.querySelectorAll('[data-action="goto-manual"]').forEach((btn) => {
    btn.addEventListener('click', () => {
      state.activeTab = 'manual';
      render();
    });
  });

  document.querySelectorAll('[data-action="open-file"]').forEach((btn) => {
    btn.addEventListener('click', () => openFileInPane(btn.getAttribute('data-path')));
  });

  document.querySelectorAll('[data-action="copy-brief"]').forEach((btn) => {
    btn.addEventListener('click', async () => {
      const w = state.swarm?.workers?.[btn.getAttribute('data-worker')];
      try {
        await navigator.clipboard.writeText(w?.manual?.briefPreview || '');
        showToast(t('briefCopied'));
      } catch {
        showToast(t('copyFailed'));
      }
    });
  });

  document.querySelectorAll('[data-manual-draft]').forEach((ta) => {
    ta.addEventListener('input', (e) => {
      state.manualDrafts[ta.getAttribute('data-manual-draft')] = e.target.value;
    });
    ta.addEventListener('blur', () => {
      if (state.pendingSnap) {
        state.pendingSnap = false;
        renderPreservingScroll();
      }
    });
  });

  document.querySelectorAll('[data-action="manual-load-file"]').forEach((btn) => {
    btn.addEventListener('click', () => submitManual(btn.getAttribute('data-worker'), { fromFile: true }));
  });
  document.querySelectorAll('[data-action="manual-submit"]').forEach((btn) => {
    btn.addEventListener('click', () => submitManual(btn.getAttribute('data-worker'), { notifyCoordinator: false }));
  });
  document.querySelectorAll('[data-action="manual-submit-notify"]').forEach((btn) => {
    btn.addEventListener('click', () => submitManual(btn.getAttribute('data-worker'), { notifyCoordinator: true }));
  });

  const noteInput = document.getElementById('human-note-input');
  noteInput?.addEventListener('input', (e) => {
    state.humanDraft = e.target.value;
  });
  noteInput?.addEventListener('blur', () => {
    if (state.pendingSnap) {
      state.pendingSnap = false;
      renderPreservingScroll();
    }
  });

  document.getElementById('btn-post-note')?.addEventListener('click', () => postHumanNote(false));
  document.getElementById('btn-post-notify')?.addEventListener('click', () => postHumanNote(true));

  document.getElementById('diff-worker-select')?.addEventListener('change', (e) => loadDiff(e.target.value));
  document.getElementById('btn-reload-diff')?.addEventListener('click', () => {
    const sel = document.getElementById('diff-worker-select');
    loadDiff(sel ? sel.value : state.selectedDiffWorker);
  });
  document.getElementById('btn-approve-merge')?.addEventListener('click', (e) => {
    toggleHumanMergeApproval(e.currentTarget.getAttribute('data-worker'), true);
  });
  document.getElementById('btn-revoke-merge')?.addEventListener('click', (e) => {
    toggleHumanMergeApproval(e.currentTarget.getAttribute('data-worker'), false);
  });
  document.getElementById('btn-ask-merge')?.addEventListener('click', async () => {
    if (!state.swarm || !state.canMessage) return;
    const w = state.selectedDiffWorker || document.getElementById('diff-worker-select')?.value;
    if (!w) return;
    await app.sendMessage({
      role: 'user',
      content: [{
        type: 'text',
        text: `[Cross-Swarm] Please inspect the worktree diff for "${w}" in swarm ${state.swarm.id} using worker_diff, ensure Dry-Run & Merge Gate requirements pass, and run worker_merge.`,
      }],
    });
    showToast(t('mergeReqSent'));
  });
}

document.addEventListener('click', (e) => {
  if (!state.swarmMenuOpen) return;
  const picker = document.getElementById('swarm-picker');
  if (picker && !picker.contains(e.target)) {
    closeSwarmMenu();
  }
});

document.addEventListener('keydown', (e) => {
  if (e.key !== 'Escape' || !state.swarmMenuOpen) return;
  if (state.confirmDeleteSwarmId) {
    state.confirmDeleteSwarmId = null;
    renderSwarmListOnly();
  } else {
    closeSwarmMenu();
  }
});

app.ontoolinput = () => {};
app.ontoolresult = (result) => {
  if (result?.structuredContent) {
    state.stateVersion = null;
    applySnapshot(result.structuredContent, true);
  }
};
app.onhostcontextchanged = (ctx) => {
  if (ctx?.theme) applyTheme(ctx.theme);
  if (ctx?.styles?.variables) applyHostStyleVariables(ctx.styles.variables);
  if (!state.langExplicit && ctx?.locale) {
    applyLang(detectDefaultLang(ctx.locale), { explicit: false });
    renderPreservingScroll();
  }
};

async function boot() {
  try {
    await app.connect();
    state.connected = true;
    const caps = app.getHostCapabilities() || {};
    state.canMessage = Boolean(caps.message);
    const ctx = app.getHostContext();
    if (ctx?.theme) applyTheme(ctx.theme);
    if (ctx?.styles?.variables) applyHostStyleVariables(ctx.styles.variables);
    if (!state.langExplicit && ctx?.locale) {
      applyLang(detectDefaultLang(ctx.locale), { explicit: false });
    }
    startElapsedTicker();
    await refreshState(true);
  } catch (err) {
    const root = document.getElementById('root');
    if (root) {
      root.innerHTML = `<div class="empty"><div class="empty-title">${esc(t('connectionError'))}</div><div>${esc(err?.message || err)}</div></div>`;
    }
  }
}

boot();
