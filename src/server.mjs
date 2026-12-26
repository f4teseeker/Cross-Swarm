#!/usr/bin/env node
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { z } from 'zod';

import { checkCodexHealth } from './codex-locator.mjs';
import { SwarmStore, sanitizeName, inferEffortFromModel } from './store.mjs';
import { CodexRunner } from './codex-runner.mjs';
import {
  fetchChildConversations,
  fetchConversationLiveState,
  getAntigravitySyncStatus,
} from './antigravity-sync.mjs';
import {
  createWorkerWorktree,
  getWorktreeDiff,
  mergeWorkerWorktree,
  removeWorkerWorktree,
} from './worktree.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PLUGIN_ROOT = path.resolve(__dirname, '..');
const WAIT_SCRIPT = path.join(PLUGIN_ROOT, 'bin', 'wait-job.mjs');
const DEFAULT_HTML_PATH = path.join(PLUGIN_ROOT, 'dist', 'board.html');

const APP_URI = 'ui://cross-swarm/board.html';
const APP_MIME = 'text/html;profile=mcp-app';

function parseDataDir(argv) {
  for (let i = 0; i < argv.length; i += 1) {
    if (argv[i] === '--data-dir' && argv[i + 1]) return argv[i + 1];
    if (argv[i].startsWith('--data-dir=')) return argv[i].slice('--data-dir='.length);
  }
  return process.env.CROSS_SWARM_DATA_DIR || path.join(os.homedir(), '.cross-swarm', 'data');
}

const DATA_DIR = parseDataDir(process.argv.slice(2));
const store = new SwarmStore(DATA_DIR);
const runner = new CodexRunner(store);
runner.reconcileOrphanedJobs();

function loadBoardHtml() {
  const htmlPath = process.env.CROSS_SWARM_APP_HTML || DEFAULT_HTML_PATH;
  if (fs.existsSync(htmlPath)) {
    return fs.readFileSync(htmlPath, 'utf8');
  }
  return '<!doctype html><html><body><p>Cross-Swarm UI not built yet. Run npm run build:ui.</p></body></html>';
}

function buildBoardContextText(swarmId, limit = 8, maxChars = 6000) {
  const msgs = store.readBoard(swarmId, { limit });
  if (!msgs.length) return '';
  const parts = msgs.map(
    (m) => `[#${m.id} R${m.round} ${m.author} (${m.authorType}/${m.kind})]:\n${m.content.slice(0, 1200)}`,
  );
  const joined = parts.join('\n\n---\n\n');
  return joined.length > maxChars ? `${joined.slice(0, maxChars)}\n... [truncated]` : joined;
}

function composeCodexPrompt({ swarm, workerName, role, brief, autoIncludeBoard = true, isFollowUp = false }) {
  const header = [
    `[Cross-Swarm Context]`,
    `Swarm: ${swarm.title} (${swarm.id}) | Round: ${swarm.round}/${swarm.maxRounds}`,
    `Your Worker Name: ${workerName}`,
    `Your Role: ${role}`,
    `Working Directory: ${swarm.workers?.[workerName]?.cwd || swarm.workspace}`,
    `Mode: ${swarm.workers?.[workerName]?.mode || 'read-only'}`,
    '',
    'Please deliver a concise, evidence-backed response structured clearly with:',
    '- Key Findings / Deliverables',
    '- Agreements & Disagreements (if reviewing other agents)',
    '- Risks / Blockers (if any)',
    '- Recommended Next Step',
  ].join('\n');

  const sections = [header, '', isFollowUp ? '## Follow-up Message' : '## Assignment', '', brief.trim()];
  if (autoIncludeBoard) {
    const boardCtx = buildBoardContextText(swarm.id, 6, 4500);
    if (boardCtx) {
      sections.push('', '## Recent Shared Board Context', '', boardCtx);
    }
  }
  return sections.join('\n');
}

function computeElapsedSec(isoStart) {
  if (!isoStart) return null;
  const ms = Date.now() - Date.parse(isoStart);
  if (!Number.isFinite(ms) || ms < 0) return null;
  return Math.round(ms / 100) / 10;
}

function synthesizeLegacyCoordinator(swarm, allBoardMsgs, workerEvents) {
  const workers = { ...(swarm.workers || {}) };
  const hasCoordinator = Object.values(workers).some(
    (w) => w.isCoordinator || (w.provider === 'gemini' && (w.name === 'coordinator' || w.name === 'neon-coordinator')),
  );
  if (hasCoordinator) return workers;

  const coordMsgs = allBoardMsgs.filter(
    (m) => m.author === 'coordinator' || m.author === 'neon-coordinator' || (m.authorType === 'gemini' && !workers[m.author]),
  );
  const lastMsg = coordMsgs[coordMsgs.length - 1] || null;
  const anyCodexRunning = Object.values(workers).some((w) => w.provider === 'codex' && w.status === 'running');

  const coordName = 'neon-coordinator';
  workers[coordName] = {
    name: coordName,
    provider: 'gemini',
    isCoordinator: true,
    synthesizedLegacy: true,
    role: 'Lead Coordinator & Synthesizer',
    mode: 'orchestrator',
    model: 'Gemini Neon',
    reasoningEffort: null,
    phase: anyCodexRunning ? 'Monitoring Swarm' : 'Active',
    status: anyCodexRunning ? 'waiting' : 'idle',
    turnsCompleted: coordMsgs.length,
    lastMessageId: lastMsg?.id || null,
    lastMessagePreview: lastMsg?.content ? lastMsg.content.slice(0, 400) : '',
    liveSummary: lastMsg
      ? lastMsg.summary || `Posted #${lastMsg.id} (${lastMsg.kind})`
      : 'Orchestrating cross-agent swarm',
    createdAt: swarm.createdAt,
    updatedAt: lastMsg?.ts || swarm.updatedAt,
    lastEventAt: lastMsg?.ts || swarm.updatedAt,
  };

  if (!workerEvents[coordName]?.length && coordMsgs.length) {
    workerEvents[coordName] = coordMsgs.slice(-12).map((m) => ({
      ts: m.ts,
      type: `board.${m.kind || 'update'}`,
      label: m.to ? `Assigned @${m.to}` : `Posted #${m.id} (${m.kind || 'update'})`,
      detail: m.summary || '',
    }));
  }

  return workers;
}

async function enrichWithAntigravitySync(swarm, workers, workerEvents) {
  const syncStatus = getAntigravitySyncStatus();
  if (!syncStatus.available) return workers;

  const nextWorkers = { ...workers };
  const trackedConvIds = new Set();

  // 1. Live-refresh explicitly linked Gemini workers
  const liveChecks = [];
  for (const w of Object.values(nextWorkers)) {
    if (w.provider === 'gemini' && w.conversationId) {
      trackedConvIds.add(w.conversationId);
      liveChecks.push(
        fetchConversationLiveState(w.conversationId).then((live) => {
          if (!live) return;
          nextWorkers[w.name] = {
            ...nextWorkers[w.name],
            antigravitySync: live,
            status: live.mappedStatus || nextWorkers[w.name].status,
            liveSummary:
              live.mappedStatus === 'running' && live.summary
                ? live.summary
                : nextWorkers[w.name].liveSummary || live.summary,
            lastEventAt: live.updateTime || nextWorkers[w.name].lastEventAt,
          };
        }),
      );
    }
  }

  // 2. Discover native Antigravity child subagents spawned by the coordinator
  const parentId = swarm.coordinatorConversationId || process.env.ANTIGRAVITY_CONVERSATION_ID || null;
  if (parentId) {
    liveChecks.push(
      fetchChildConversations(parentId).then((children) => {
        for (const child of children) {
          if (!child.id || trackedConvIds.has(child.id)) continue;
          const shortId = String(child.id).slice(0, 6).toLowerCase();
          const autoName = sanitizeName(`neon-sub-${shortId}`);
          if (nextWorkers[autoName]) continue;
          nextWorkers[autoName] = {
            name: autoName,
            provider: 'gemini',
            autoDiscovered: true,
            role: child.title || 'Antigravity Subagent',
            mode: 'subagent',
            model: 'Gemini Subagent',
            phase: child.mappedStatus === 'running' ? 'Running' : 'Synced',
            conversationId: child.id,
            status: child.mappedStatus || 'idle',
            turnsCompleted: child.mappedStatus === 'idle' ? 1 : 0,
            liveSummary: child.summary || child.title || 'Native Antigravity subagent',
            antigravitySync: child,
            createdAt: child.createTime || child.updateTime,
            updatedAt: child.updateTime,
            lastEventAt: child.updateTime,
          };
          if (!workerEvents[autoName]) {
            workerEvents[autoName] = [
              {
                ts: child.updateTime || new Date().toISOString(),
                type: 'antigravity.synced',
                label: 'Synced subagent',
                detail: child.title || child.id,
              },
            ];
          }
        }
      }),
    );
  }

  if (liveChecks.length) {
    await Promise.allSettled(liveChecks);
  }
  return nextWorkers;
}

function computeFleetSummary(swarm, workers, board) {
  const list = Object.values(workers || {});
  const geminiWorkers = list.filter((w) => w.provider === 'gemini');
  const codexWorkers = list.filter((w) => w.provider === 'codex');
  const manualWorkers = list.filter((w) => w.provider === 'manual');

  const geminiRunning = geminiWorkers.filter((w) => w.status === 'running').length;
  const codexRunning = codexWorkers.filter((w) => w.status === 'running').length;
  const manualAwaiting = manualWorkers.filter((w) => w.status === 'awaiting_human').length;

  let codexIn = 0;
  let codexCached = 0;
  let codexOut = 0;
  for (const w of codexWorkers) {
    if (w.usage) {
      codexIn += w.usage.input_tokens || 0;
      codexCached += w.usage.cached_input_tokens || 0;
      codexOut += w.usage.output_tokens || 0;
    }
  }

  const geminiModels = Array.from(new Set(geminiWorkers.map((w) => w.model).filter(Boolean)));
  const codexModels = Array.from(new Set(codexWorkers.map((w) => w.model).filter(Boolean)));
  const coordinator = geminiWorkers.find((w) => w.isCoordinator) || geminiWorkers[0] || null;

  return {
    gemini: {
      total: geminiWorkers.length,
      subagents: geminiWorkers.filter((w) => !w.isCoordinator).length,
      running: geminiRunning,
      idle: geminiWorkers.length - geminiRunning,
      turns: geminiWorkers.reduce((acc, w) => acc + (w.turnsCompleted || 0), 0),
      messages: board.filter((m) => m.authorType === 'gemini').length,
      models: geminiModels,
      coordinatorModel: coordinator?.model || 'Gemini Neon',
      coordinatorPhase: coordinator?.phase || null,
      coordinatorStatus: coordinator?.status || 'idle',
      nativeSyncAvailable: getAntigravitySyncStatus().available,
    },
    codex: {
      total: codexWorkers.length,
      running: codexRunning,
      idle: codexWorkers.length - codexRunning,
      turns: codexWorkers.reduce((acc, w) => acc + (w.turnsCompleted || 0), 0),
      messages: board.filter((m) => m.authorType === 'codex').length,
      models: codexModels,
      totalIn: codexIn,
      totalCached: codexCached,
      totalOut: codexOut,
      cachePct: codexIn > 0 ? Math.round((codexCached / codexIn) * 100) : 0,
      worktrees: codexWorkers.filter((w) => w.worktree?.worktreePath).length,
    },
    manual: {
      total: manualWorkers.length,
      awaiting: manualAwaiting,
      messages: board.filter((m) => m.authorType === 'manual').length,
    },
    combined: {
      totalWorkers: list.length,
      runningWorkers: geminiRunning + codexRunning,
      totalMessages: board.length,
      round: swarm?.round || 1,
      maxRounds: swarm?.maxRounds || 4,
    },
  };
}

async function buildDashboardSnapshot(swarmId = null, workspace = null) {
  const swarms = store.listSwarms(20).map((s) => {
    const ws = Object.values(s.workers || {});
    const gemCount = ws.filter((w) => w.provider === 'gemini').length;
    const codexCount = ws.filter((w) => w.provider === 'codex').length;
    return {
      id: s.id,
      title: s.title,
      workspace: s.workspace,
      status: s.status,
      round: s.round,
      updatedAt: s.updatedAt,
      workerCount: ws.length,
      geminiCount: gemCount,
      codexCount,
    };
  });

  const resolvedId = store.resolveSwarmId(swarmId, workspace);
  const rawSwarm = resolvedId ? store.getSwarm(resolvedId) : null;
  const board = resolvedId ? store.readBoard(resolvedId, { limit: 80 }) : [];
  const workerEvents = {};
  let swarm = null;
  let fleetSummary = null;

  if (rawSwarm) {
    for (const wName of Object.keys(rawSwarm.workers || {})) {
      workerEvents[wName] = store.readWorkerEvents(rawSwarm.id, wName, 30);
    }
    let enrichedWorkers = synthesizeLegacyCoordinator(rawSwarm, board, workerEvents);
    enrichedWorkers = await enrichWithAntigravitySync(rawSwarm, enrichedWorkers, workerEvents);

    swarm = {
      ...rawSwarm,
      workers: enrichedWorkers,
    };
    fleetSummary = computeFleetSummary(swarm, enrichedWorkers, board);
  }

  const trimmedBoard = board.map((m) => ({
    ...m,
    content: m.content.length > 6000 ? `${m.content.slice(0, 6000)}\n... [truncated in UI]` : m.content,
  }));

  const codexHealth = checkCodexHealth();
  const geminiHealth = {
    engine: fleetSummary?.gemini?.coordinatorModel || 'Gemini Neon',
    ready: true,
    activeCount: fleetSummary?.gemini?.running || 0,
    totalCount: fleetSummary?.gemini?.total || 0,
    nativeSyncAvailable: getAntigravitySyncStatus().available,
  };

  return {
    codexHealth,
    geminiHealth,
    fleetSummary,
    swarms,
    swarm,
    board: trimmedBoard,
    workerEvents,
  };
}

function formatSwarmStatusText(swarm) {
  if (!swarm) return 'No active swarm found.';
  const workers = Object.values(swarm.workers || {});
  const gemini = workers.filter((w) => w.provider === 'gemini');
  const codex = workers.filter((w) => w.provider === 'codex');
  const manual = workers.filter((w) => w.provider === 'manual');

  const lines = [
    `Swarm: ${swarm.title} (${swarm.id})`,
    `Workspace: ${swarm.workspace} | Round: ${swarm.round}/${swarm.maxRounds} | Status: ${swarm.status}`,
    `Fleets: Gemini/Neon (${gemini.length}) · GPT/Astra (${codex.length})${manual.length ? ` · Manual (${manual.length})` : ''}`,
  ];
  for (const w of workers) {
    const u = w.usage || {};
    const tok = u.output_tokens ? ` | out=${u.output_tokens} tok` : '';
    const sid = w.threadId ? ` | sid=${w.threadId.slice(0, 8)}` : w.conversationId ? ` | cid=${w.conversationId.slice(0, 8)}` : '';
    const phase = w.phase ? ` | phase=${w.phase}` : '';
    const wt = w.worktree?.branch ? ` | branch=${w.worktree.branch}` : '';
    const tag = w.isCoordinator ? 'lead' : w.mode || 'default';
    lines.push(
      `  - ${w.name} [${w.provider}/${w.model || tag}] (${w.status}) turns=${w.turnsCompleted || 0}${phase}${tok}${sid}${wt} — ${w.liveSummary || 'ready'}`,
    );
  }
  return lines.join('\n');
}

function makeWaitCommand(swarmId, workerNames = []) {
  const wArg = workerNames.length ? ` --workers "${workerNames.join(',')}"` : '';
  return `node "${WAIT_SCRIPT}" --data-dir "${DATA_DIR}" --swarm "${swarmId}"${wArg}`;
}

function okText(text, structuredContent = undefined) {
  const res = { content: [{ type: 'text', text }] };
  if (structuredContent !== undefined) res.structuredContent = structuredContent;
  return res;
}

function errText(msg) {
  return {
    isError: true,
    content: [{ type: 'text', text: String(msg) }],
    structuredContent: { error: String(msg) },
  };
}

const server = new McpServer(
  { name: 'cross-swarm', version: '0.2.0' },
  { capabilities: { tools: {}, resources: {} } },
);

// 1. Register MCP App HTML Resource
server.registerResource(
  'cross-swarm-board',
  APP_URI,
  {
    title: 'Cross-Swarm Live Dashboard',
    description: 'Interactive dual-fleet live dashboard for Gemini (Neon) + Codex (GPT-6.3-Astra) + Manual cross-agent swarms.',
    mimeType: APP_MIME,
    _meta: {
      ui: {
        prefersBorder: false,
      },
    },
  },
  async () => ({
    contents: [
      {
        uri: APP_URI,
        mimeType: APP_MIME,
        text: loadBoardHtml(),
        _meta: {
          ui: {
            prefersBorder: false,
          },
        },
      },
    ],
  }),
);

// 2. Dashboard Opener Tool (with aux_pane + global entrypoints)
server.registerTool(
  'open_board',
  {
    title: 'Cross-Swarm Dashboard',
    description:
      'Open or refresh the interactive Cross-Swarm dual-fleet live dashboard (Gemini Neon + GPT-6.3-Astra) in the side pane. All arguments are optional; omitting swarmId opens the most recent swarm.',
    inputSchema: {
      swarmId: z.string().optional().describe('Optional swarm ID to focus.'),
      workspace: z.string().optional().describe('Optional workspace path to match the latest swarm.'),
    },
    _meta: {
      ui: {
        resourceUri: APP_URI,
      },
      'com.google.antigravity/ui': {
        entrypoints: [
          { type: 'aux_pane', title: 'Cross-Swarm', hideFloatingComposer: true },
          { type: 'global', title: 'Cross-Swarm' },
        ],
      },
    },
  },
  async ({ swarmId, workspace } = {}) => {
    try {
      const snap = await buildDashboardSnapshot(swarmId || null, workspace || null);
      const summary = snap.swarm
        ? `${formatSwarmStatusText(snap.swarm)}\nCodex: ${snap.codexHealth.found ? `${snap.codexHealth.defaultModel} (${snap.codexHealth.version || 'ok'})` : 'NOT FOUND'}`
        : `Cross-Swarm dashboard opened (no swarms yet). Gemini Neon ready · Codex: ${snap.codexHealth.found ? `${snap.codexHealth.defaultModel} ready` : 'NOT FOUND'}.`;
      return okText(summary, snap);
    } catch (e) {
      return errText(e.message);
    }
  },
);

// 3. Swarm Create / List / Status
server.registerTool(
  'swarm_create',
  {
    title: 'Create Cross-Agent Swarm',
    description:
      'Create a new dual-fleet cross-agent swarm session with a shared message board connecting Gemini Neon (Coordinator + subagents/native swarm), local Codex CLI (gpt-6.3-astra), and optional zero-automation manual slots.',
    inputSchema: {
      title: z.string().describe('Short title for this swarm.'),
      goal: z.string().describe('Clear mission / objective for the swarm.'),
      workspace: z.string().describe('Absolute path to the target project workspace.'),
      maxRounds: z.number().int().min(1).max(20).optional().describe('Max debate/iteration rounds guardrail (default 4).'),
      maxConcurrentCodex: z.number().int().min(1).max(4).optional().describe('Max parallel Codex workers (default 2).'),
      mirrorManualToWorkspace: z
        .boolean()
        .optional()
        .describe('Mirror manual slot briefs to <workspace>/.cross-swarm/manual/ (auto-excluded via .git/info/exclude; default true).'),
      coordinatorName: z.string().optional().describe('Roster name for the Gemini Coordinator lead node (default "neon-coordinator").'),
      coordinatorModel: z.string().optional().describe('Display model for the Gemini Coordinator (default "Gemini Neon (XHigh)").'),
      coordinatorRole: z.string().optional().describe('Role description for the Gemini Coordinator.'),
      coordinatorConversationId: z.string().optional().describe('Optional Antigravity conversationId to enable live state sync.'),
    },
  },
  async ({
    title,
    goal,
    workspace,
    maxRounds,
    maxConcurrentCodex,
    mirrorManualToWorkspace,
    coordinatorName,
    coordinatorModel,
    coordinatorRole,
    coordinatorConversationId,
  }) => {
    try {
      const swarm = store.createSwarm({
        title,
        goal,
        workspace,
        maxRounds,
        maxConcurrentCodex,
        mirrorManualToWorkspace,
        coordinatorName,
        coordinatorModel,
        coordinatorRole,
        coordinatorConversationId,
      });
      const health = checkCodexHealth();
      const text = [
        `Created Cross-Swarm: ${swarm.id}`,
        `Title: ${swarm.title}`,
        `Workspace: ${swarm.workspace}`,
        `Gemini Lead: ${swarm.coordinatorName} (${swarm.workers[swarm.coordinatorName]?.model})`,
        `Guardrails: maxRounds=${swarm.maxRounds}, maxConcurrentCodex=${swarm.maxConcurrentCodex}`,
        `Codex CLI: ${health.found ? `${health.binaryPath} (${health.version || 'ok'}, default=${health.defaultModel})` : 'NOT FOUND'}`,
        `Tip: Call open_board(swarmId="${swarm.id}") so the user can watch both Gemini Neon and GPT-6.3-Astra fleets live in the side pane.`,
      ].join('\n');
      return okText(text, { swarm, codexHealth: health });
    } catch (e) {
      return errText(e.message);
    }
  },
);

server.registerTool(
  'swarm_list',
  {
    title: 'List Swarms',
    description: 'List recent cross-agent swarms stored on disk.',
    inputSchema: {
      limit: z.number().int().min(1).max(50).optional(),
    },
  },
  async ({ limit = 15 } = {}) => {
    const swarms = store.listSwarms(limit);
    const lines = swarms.length
      ? swarms.map(
          (s) =>
            `- ${s.id} | ${s.title} | ws=${s.workspace} | workers=${Object.keys(s.workers || {}).length} | round=${s.round}/${s.maxRounds} | updated=${s.updatedAt}`,
        )
      : ['No swarms found.'];
    return okText(lines.join('\n'), { swarms });
  },
);

server.registerTool(
  'swarm_status',
  {
    title: 'Swarm Status',
    description: 'Get live status of both Gemini Neon and Codex Astra workers, running jobs, token usage, and recent activity events.',
    inputSchema: {
      swarmId: z.string().optional().describe('Swarm ID (defaults to latest swarm).'),
      includeEvents: z.boolean().optional().describe('Include recent live events per worker (default true).'),
    },
  },
  async ({ swarmId, includeEvents = true } = {}) => {
    try {
      const id = store.resolveSwarmId(swarmId);
      if (!id) return okText('No swarms exist yet.');
      const snap = await buildDashboardSnapshot(id);
      const swarm = snap.swarm;
      const events = {};
      if (includeEvents && swarm) {
        for (const wName of Object.keys(swarm.workers || {})) {
          events[wName] = (snap.workerEvents[wName] || []).slice(-8);
        }
      }
      let text = formatSwarmStatusText(swarm);
      if (includeEvents) {
        const tailLines = [];
        for (const [wName, evs] of Object.entries(events)) {
          if (evs.length) {
            const last = evs.slice(-3).map((e) => `${e.label}${e.detail ? `: ${e.detail}` : ''}`);
            tailLines.push(`  [${wName}] ${last.join(' -> ')}`);
          }
        }
        if (tailLines.length) text += `\nRecent activity:\n${tailLines.join('\n')}`;
      }
      return okText(text, { swarm, fleetSummary: snap.fleetSummary, events, codexHealth: snap.codexHealth, geminiHealth: snap.geminiHealth });
    } catch (e) {
      return errText(e.message);
    }
  },
);

// 4. Worker Spawn / Update / Send / Wait / Stop
server.registerTool(
  'worker_spawn',
  {
    title: 'Spawn Worker',
    description:
      'Add a worker to a swarm. Supports provider="gemini" (first-class Gemini Neon/Hydrogen/Flash subagent or native swarm member with model, effort, phase, progress, and conversationId tracking), provider="codex" (non-blocking local codex.exe exec --json with read-only, worktree, or shared-write mode), or provider="manual" (zero-automation human-in-the-loop slot).',
    inputSchema: {
      swarmId: z.string().describe('Target swarm ID.'),
      name: z.string().describe('Unique worker name (e.g. "neon-r1-domain", "hydrogen-r4-visual", "astra-r2-auditor", "user-manual").'),
      provider: z.enum(['codex', 'gemini', 'manual']).describe('Worker backend provider.'),
      role: z.string().describe('Short role description (e.g. "Volatility Domain Specialist", "Econometric Auditor").'),
      brief: z.string().describe('Task assignment / instructions for the worker.'),
      mode: z
        .enum(['read-only', 'worktree', 'shared-write', 'manual', 'subagent', 'orchestrator'])
        .optional()
        .describe('Workspace/execution mode. Codex defaults to "read-only"; Gemini defaults to "subagent".'),
      model: z
        .string()
        .optional()
        .describe('Model label (e.g. "Gemini Neon (XHigh)", "Gemini Hydrogen (High)", "gpt-6.3-astra").'),
      reasoningEffort: z.enum(['low', 'medium', 'high', 'xhigh']).optional().describe('Reasoning effort tier (supported for both Gemini and Codex).'),
      phase: z.string().optional().describe('Optional workflow phase badge (e.g. "Phase 2 · Blind Review", "Implementation").'),
      taskGroup: z.string().optional().describe('Optional task thread/group label.'),
      conversationId: z.string().optional().describe('Optional Antigravity subagent conversationId for live Gemini tracking.'),
      autoIncludeBoard: z.boolean().optional().describe('Append recent shared board context to brief (default true).'),
      postKind: z.enum(['update', 'review', 'verdict']).optional().describe('Board message kind when worker finishes.'),
      outputSchema: z.record(z.any()).optional().describe('Optional JSON Schema enforcing Codex final output format.'),
      images: z.array(z.string()).optional().describe('Optional image paths to attach to Codex prompt.'),
      timeoutSec: z.number().int().min(30).max(3600).optional().describe('Max execution seconds for Codex turn (default 900).'),
    },
  },
  async ({
    swarmId,
    name,
    provider,
    role,
    brief,
    mode,
    model,
    reasoningEffort,
    phase,
    taskGroup,
    conversationId,
    autoIncludeBoard = true,
    postKind = 'update',
    outputSchema,
    images,
    timeoutSec = 900,
  }) => {
    try {
      const swarm = store.getSwarm(swarmId);
      if (!swarm) return errText(`Swarm not found: ${swarmId}`);
      const workerName = sanitizeName(name);
      if (swarm.workers[workerName]) {
        return errText(`Worker "${workerName}" already exists in swarm ${swarmId}. Use worker_send or worker_update to continue it.`);
      }

      const resolvedMode =
        mode || (provider === 'manual' ? 'manual' : provider === 'codex' ? 'read-only' : 'subagent');
      const resolvedModel =
        model ||
        (provider === 'codex'
          ? 'gpt-6.3-astra'
          : provider === 'gemini'
            ? 'Gemini Neon (XHigh)'
            : 'human-in-the-loop');
      const resolvedEffort =
        provider === 'manual'
          ? null
          : inferEffortFromModel(resolvedModel, reasoningEffort || (provider === 'codex' ? 'high' : null));

      let worktreeInfo = null;
      let workerCwd = swarm.workspace;

      if (provider === 'codex' && resolvedMode === 'worktree') {
        worktreeInfo = createWorkerWorktree({
          workspace: swarm.workspace,
          worktreesDir: store.worktreesDir,
          swarmId,
          workerName,
        });
        workerCwd = worktreeInfo.worktreePath;
      }

      const now = new Date().toISOString();
      store.upsertWorker(swarmId, workerName, {
        name: workerName,
        provider,
        role,
        mode: resolvedMode,
        model: resolvedModel,
        reasoningEffort: resolvedEffort,
        phase: phase || (provider === 'gemini' ? 'Active' : null),
        taskGroup: taskGroup || null,
        progress: null,
        conversationId: conversationId || null,
        cwd: workerCwd,
        worktree: worktreeInfo,
        status: provider === 'manual' ? 'awaiting_human' : provider === 'gemini' ? 'running' : 'starting',
        turnsCompleted: 0,
        threadId: null,
        activeJobId: null,
        turnStartedAt: provider === 'manual' ? null : now,
        lastEventAt: now,
        liveSummary:
          provider === 'manual'
            ? 'Awaiting human reply'
            : provider === 'gemini'
              ? `${phase ? `[${phase}] ` : ''}${role}`
              : 'Initialized',
        createdAt: now,
      });

      const coordAuthor = swarm.coordinatorName || 'coordinator';
      store.postBoardMessage(swarmId, {
        author: coordAuthor,
        authorType: 'gemini',
        to: workerName,
        kind: 'brief',
        summary: `Assigned ${workerName} (${resolvedModel}/${resolvedMode}): ${role}`,
        content: brief,
      });

      if (swarm.workers?.[coordAuthor]) {
        store.upsertWorker(swarmId, coordAuthor, {
          liveSummary: `Dispatched @${workerName} (${resolvedModel})`,
          lastEventAt: now,
        });
        store.appendWorkerEvent(swarmId, coordAuthor, {
          type: 'coordinator.dispatch',
          label: `Dispatched @${workerName}`,
          detail: `${resolvedModel} · ${role}`,
        });
      }

      if (provider === 'gemini') {
        store.appendWorkerEvent(swarmId, workerName, {
          type: 'gemini.spawned',
          label: phase ? `Started (${phase})` : 'Gemini worker started',
          detail: `${resolvedModel}${conversationId ? ` · cid:${conversationId.slice(0, 8)}` : ''} · ${role}`,
        });
        return okText(
          `Registered Gemini worker "${workerName}" (${resolvedModel}) on swarm ${swarmId}. Launch it with invoke_subagent, stream progress via worker_update, and post final findings via board_post(markWorkerIdle=true).`,
          { worker: store.getSwarm(swarmId).workers[workerName] },
        );
      }

      if (provider === 'manual') {
        const boardContext = autoIncludeBoard ? buildBoardContextText(swarmId, 6, 4500) : '';
        const manualMeta = store.exportManualBrief(swarmId, workerName, { role, brief, boardContext });
        store.upsertWorker(swarmId, workerName, {
          status: 'awaiting_human',
          manual: manualMeta,
          liveSummary: `Brief ready (Round ${manualMeta.round}) — awaiting human reply`,
        });
        store.appendWorkerEvent(swarmId, workerName, {
          type: 'manual.brief_exported',
          label: `Exported manual brief (R${manualMeta.round})`,
          detail: manualMeta.briefPath,
        });
        const text = [
          `Created zero-automation manual slot "${workerName}" (Round ${manualMeta.round}).`,
          `Brief file: ${manualMeta.briefPath}`,
          `Expected reply file: ${manualMeta.replyPath}`,
          `The user can review this brief (or copy it into any preferred external workflow) and either paste the reply directly in the Cross-Swarm side pane or save it to the reply file, then run manual_submit.`,
        ].join('\n');
        return okText(text, { worker: store.getSwarm(swarmId).workers[workerName], manual: manualMeta });
      }

      // provider === 'codex'
      const sandbox = resolvedMode === 'read-only' ? 'read-only' : 'workspace-write';
      const updatedSwarm = store.getSwarm(swarmId);
      const prompt = composeCodexPrompt({
        swarm: updatedSwarm,
        workerName,
        role,
        brief,
        autoIncludeBoard,
        isFollowUp: false,
      });

      const job = runner.startTurn({
        swarmId,
        workerName,
        prompt,
        isResume: false,
        model,
        reasoningEffort,
        sandbox,
        cwd: workerCwd,
        outputSchema,
        images,
        timeoutSec,
        postKind,
      });

      const waitCmd = makeWaitCommand(swarmId, [workerName]);
      const lines = [
        `Spawned Codex worker "${workerName}" (non-blocking).`,
        `Job: ${job.jobId} | PID: ${job.pid} | Model: ${job.model} (${job.reasoningEffort}) | Mode: ${resolvedMode} (${sandbox})`,
        `CWD: ${job.cwd}`,
      ];
      if (worktreeInfo) {
        lines.push(`Worktree branch: ${worktreeInfo.branch} (base ${worktreeInfo.baseCommit.slice(0, 8)})`);
        if (worktreeInfo.dirtyWarning) lines.push(`Note: ${worktreeInfo.dirtyWarning}`);
      }
      lines.push(
        `Next: Call worker_wait(swarmId="${swarmId}", workerNames=["${workerName}"], timeoutSec=55) OR for long runs (>1m) use run_command background wakeup: ${waitCmd}`,
      );
      return okText(lines.join('\n'), {
        worker: store.getSwarm(swarmId).workers[workerName],
        job,
        waitCommand: waitCmd,
      });
    } catch (e) {
      return errText(e.message);
    }
  },
);

server.registerTool(
  'worker_update',
  {
    title: 'Update Worker Telemetry',
    description:
      'Push live status, phase, progress, conversationId, or activity events for any Gemini Neon worker, Coordinator, or native swarm member so the Cross-Swarm dashboard reflects real-time Neon activity alongside Astra.',
    inputSchema: {
      swarmId: z.string().describe('Target swarm ID.'),
      workerName: z.string().describe('Worker name (e.g. "neon-coordinator", "r1-domain", "hydrogen-r4").'),
      status: z.enum(['running', 'idle', 'waiting', 'blocked', 'completed', 'error', 'stopped']).optional(),
      liveSummary: z.string().optional().describe('Concise current activity summary displayed on the worker card.'),
      phase: z.string().optional().describe('Current phase or stage badge (e.g. "Phase 2 · Parallel Review").'),
      progress: z.number().min(0).max(100).optional().describe('Optional completion percentage (0-100).'),
      eventLabel: z.string().optional().describe('Short label to append to Live Activity Stream (e.g. "Reading PDF", "Verified Table 2").'),
      eventDetail: z.string().optional().describe('Detail text paired with eventLabel.'),
      model: z.string().optional().describe('Update displayed model name (e.g. "Gemini Neon (XHigh)", "Gemini Hydrogen (High)").'),
      reasoningEffort: z.enum(['low', 'medium', 'high', 'xhigh']).optional(),
      role: z.string().optional(),
      taskGroup: z.string().optional(),
      conversationId: z.string().optional().describe('Attach Antigravity subagent conversationId.'),
      durationSec: z.number().min(0).optional().describe('Explicit duration in seconds for the completed turn.'),
      markTurnComplete: z.boolean().optional().describe('Increment turnsCompleted, compute elapsed duration, and set status to idle unless status is explicitly given.'),
      upsert: z.boolean().optional().describe('If true and worker does not exist yet, auto-register as a Gemini worker.'),
    },
  },
  async ({
    swarmId,
    workerName: rawName,
    status,
    liveSummary,
    phase,
    progress,
    eventLabel,
    eventDetail,
    model,
    reasoningEffort,
    role,
    taskGroup,
    conversationId,
    durationSec,
    markTurnComplete = false,
    upsert = false,
  }) => {
    try {
      const swarm = store.getSwarm(swarmId);
      if (!swarm) return errText(`Swarm not found: ${swarmId}`);
      const workerName = store.resolveWorkerAlias(swarm, rawName);
      let existing = swarm.workers[workerName];

      const now = new Date().toISOString();
      if (!existing) {
        if (!upsert) {
          return errText(`Worker "${workerName}" not found in swarm ${swarmId}. Pass upsert=true or use worker_spawn first.`);
        }
        const resolvedModel = model || 'Gemini Neon (XHigh)';
        existing = {
          name: workerName,
          provider: 'gemini',
          role: role || 'Gemini Worker',
          mode: 'subagent',
          model: resolvedModel,
          reasoningEffort: inferEffortFromModel(resolvedModel, reasoningEffort || null),
          status: status || 'running',
          turnsCompleted: 0,
          turnStartedAt: now,
          createdAt: now,
        };
      }

      const nextStatus = status || (markTurnComplete ? 'idle' : existing.status || 'running');
      const patch = {
        ...existing,
        status: nextStatus,
        lastEventAt: now,
      };
      if (liveSummary !== undefined) patch.liveSummary = liveSummary;
      if (phase !== undefined) patch.phase = phase;
      if (progress !== undefined) patch.progress = Math.round(progress);
      if (model !== undefined) {
        patch.model = model;
        patch.reasoningEffort = inferEffortFromModel(model, reasoningEffort || patch.reasoningEffort);
      } else if (reasoningEffort !== undefined) {
        patch.reasoningEffort = reasoningEffort;
      }
      if (role !== undefined) patch.role = role;
      if (taskGroup !== undefined) patch.taskGroup = taskGroup;
      if (conversationId !== undefined) patch.conversationId = conversationId;

      if (nextStatus === 'running' && existing.status !== 'running') {
        patch.turnStartedAt = now;
      }
      if (markTurnComplete || (existing.status === 'running' && (nextStatus === 'idle' || nextStatus === 'completed'))) {
        const computed = durationSec !== undefined ? durationSec : computeElapsedSec(existing.turnStartedAt);
        if (computed !== null) patch.lastDurationSec = computed;
        patch.turnStartedAt = null;
        if (markTurnComplete) {
          patch.turnsCompleted = (existing.turnsCompleted || 0) + 1;
        }
      } else if (durationSec !== undefined) {
        patch.lastDurationSec = durationSec;
      }

      const updated = store.upsertWorker(swarmId, workerName, patch);

      if (eventLabel || liveSummary) {
        store.appendWorkerEvent(swarmId, workerName, {
          type: markTurnComplete ? 'gemini.turn_completed' : 'gemini.progress',
          label: eventLabel || (phase ? `${phase}` : markTurnComplete ? 'Turn completed' : 'Progress update'),
          detail: eventDetail || liveSummary || '',
        });
      }

      return okText(
        `Updated "${workerName}" [${updated.provider}/${updated.model}] -> ${updated.status}${updated.phase ? ` (${updated.phase})` : ''}: ${updated.liveSummary || ''}`,
        { worker: updated },
      );
    } catch (e) {
      return errText(e.message);
    }
  },
);

server.registerTool(
  'worker_send',
  {
    title: 'Send Follow-up to Worker',
    description:
      'Continue an existing worker in multi-round collaboration. For Codex workers, runs `codex exec resume <thread_id>` preserving full conversation memory and prompt cache. For Gemini workers, logs the follow-up round and resets the live timer. For manual slots, exports the next round brief.',
    inputSchema: {
      swarmId: z.string(),
      workerName: z.string(),
      message: z.string().describe('Follow-up prompt, rebuttal, review feedback, or status update.'),
      autoIncludeBoard: z.boolean().optional().describe('Include recent shared board updates (default true).'),
      model: z.string().optional().describe('Optional model override for this turn.'),
      reasoningEffort: z.enum(['low', 'medium', 'high', 'xhigh']).optional(),
      phase: z.string().optional().describe('Optional updated phase badge for this round.'),
      postKind: z.enum(['update', 'review', 'verdict']).optional(),
      geminiStatus: z.enum(['running', 'idle', 'waiting', 'stopped']).optional().describe('For gemini workers: update displayed status.'),
      timeoutSec: z.number().int().min(30).max(3600).optional(),
    },
  },
  async ({
    swarmId,
    workerName: rawName,
    message,
    autoIncludeBoard = true,
    model,
    reasoningEffort,
    phase,
    postKind = 'update',
    geminiStatus,
    timeoutSec = 900,
  }) => {
    try {
      const swarm = store.getSwarm(swarmId);
      if (!swarm) return errText(`Swarm not found: ${swarmId}`);
      const workerName = store.resolveWorkerAlias(swarm, rawName);
      const worker = swarm.workers[workerName];
      if (!worker) return errText(`Worker "${workerName}" not found in swarm ${swarmId}.`);

      if ((worker.turnsCompleted || 0) >= (swarm.maxRounds || 4) && worker.provider === 'codex') {
        return errText(
          `Guardrail reached: "${workerName}" already completed ${worker.turnsCompleted}/${swarm.maxRounds} rounds. Ask the user before extending further or start a new swarm.`,
        );
      }

      swarm.round = Math.max(swarm.round || 1, (worker.turnsCompleted || 0) + 1);
      store.saveSwarm(swarm);

      const coordAuthor = swarm.coordinatorName || 'coordinator';
      store.postBoardMessage(swarmId, {
        author: coordAuthor,
        authorType: 'gemini',
        to: workerName,
        kind: 'brief',
        summary: `Follow-up to @${workerName} (Round ${swarm.round})`,
        content: message,
      });

      const now = new Date().toISOString();
      if (worker.provider === 'gemini') {
        const nextStatus = geminiStatus || 'running';
        store.upsertWorker(swarmId, workerName, {
          status: nextStatus,
          phase: phase || worker.phase,
          model: model || worker.model,
          reasoningEffort: reasoningEffort || worker.reasoningEffort,
          turnStartedAt: nextStatus === 'running' ? now : worker.turnStartedAt,
          lastEventAt: now,
          liveSummary: message.slice(0, 140),
        });
        store.appendWorkerEvent(swarmId, workerName, {
          type: 'gemini.followup',
          label: `Follow-up (R${swarm.round})`,
          detail: message.slice(0, 160),
        });
        return okText(`Updated Gemini worker "${workerName}" on board (Round ${swarm.round}).`, {
          worker: store.getSwarm(swarmId).workers[workerName],
        });
      }

      if (worker.provider === 'manual') {
        const boardContext = autoIncludeBoard ? buildBoardContextText(swarmId, 6, 4500) : '';
        const manualMeta = store.exportManualBrief(swarmId, workerName, {
          role: worker.role,
          brief: message,
          boardContext,
        });
        store.upsertWorker(swarmId, workerName, {
          status: 'awaiting_human',
          manual: manualMeta,
          liveSummary: `Brief ready (Round ${manualMeta.round}) — awaiting human reply`,
        });
        return okText(
          `Exported Round ${manualMeta.round} manual brief for "${workerName}".\nBrief: ${manualMeta.briefPath}\nExpected reply: ${manualMeta.replyPath}`,
          { worker: store.getSwarm(swarmId).workers[workerName], manual: manualMeta },
        );
      }

      // Codex worker resume (or fresh start if threadId was never captured)
      const isResume = Boolean(worker.threadId);
      const sandbox = worker.mode === 'read-only' ? 'read-only' : 'workspace-write';
      const prompt = composeCodexPrompt({
        swarm: store.getSwarm(swarmId),
        workerName,
        role: worker.role,
        brief: message,
        autoIncludeBoard,
        isFollowUp: true,
      });

      if (phase) {
        store.upsertWorker(swarmId, workerName, { phase });
      }

      const job = runner.startTurn({
        swarmId,
        workerName,
        prompt,
        isResume,
        threadId: worker.threadId,
        model: model || worker.model,
        reasoningEffort: reasoningEffort || worker.reasoningEffort,
        sandbox,
        cwd: worker.cwd || swarm.workspace,
        timeoutSec,
        postKind,
      });

      const waitCmd = makeWaitCommand(swarmId, [workerName]);
      return okText(
        `Dispatched ${isResume ? `resumed thread ${worker.threadId}` : 'new turn'} for Codex worker "${workerName}" (Job ${job.jobId}, PID ${job.pid}).\nWait command: ${waitCmd}`,
        { worker: store.getSwarm(swarmId).workers[workerName], job, waitCommand: waitCmd },
      );
    } catch (e) {
      return errText(e.message);
    }
  },
);

server.registerTool(
  'worker_wait',
  {
    title: 'Wait for Worker(s)',
    description:
      'Wait up to timeoutSec (max 110s) for running Codex worker(s) to finish without busy-polling. Returns full completion summaries or live progress tail + background waitCommand if still running.',
    inputSchema: {
      swarmId: z.string(),
      workerNames: z.array(z.string()).optional().describe('Specific worker names to wait for (defaults to all running Codex workers).'),
      mode: z.enum(['any', 'all']).optional().describe('Return when "any" or "all" target workers finish (default "all").'),
      timeoutSec: z.number().int().min(1).max(110).optional().describe('Seconds to wait before returning progress snapshot (default 45).'),
    },
  },
  async ({ swarmId, workerNames, mode = 'all', timeoutSec = 45 }) => {
    try {
      const normalized = workerNames ? workerNames.map(sanitizeName) : null;
      const result = await runner.waitForWorkers(swarmId, normalized, { timeoutSec, mode });
      const swarm = store.getSwarm(swarmId);
      const lines = [
        result.satisfied
          ? `Wait satisfied (${mode}) for swarm ${swarmId}.`
          : `Still running after ${timeoutSec}s (mode=${mode}).`,
      ];
      const details = [];
      for (const n of result.targets) {
        const w = swarm?.workers?.[n];
        if (!w) continue;
        const evs = store.readWorkerEvents(swarmId, n, 5);
        details.push({
          name: n,
          status: w.status,
          lastMessageId: w.lastMessageId || null,
          liveSummary: w.liveSummary || '',
          lastMessagePreview: w.lastMessagePreview || '',
          recentEvents: evs,
        });
        lines.push(`- ${n} [${w.status}] ${w.liveSummary || ''}`);
        if (w.status === 'idle' && w.lastMessageId) {
          lines.push(`  Board #${w.lastMessageId} preview: ${String(w.lastMessagePreview || '').slice(0, 500)}`);
        } else if (evs.length) {
          lines.push(`  Latest: ${evs.slice(-2).map((e) => `${e.label}: ${e.detail}`).join(' | ')}`);
        }
      }
      const stillRunning = details.filter((d) => d.status === 'running').map((d) => d.name);
      const waitCommand = stillRunning.length ? makeWaitCommand(swarmId, stillRunning) : null;
      if (waitCommand) {
        lines.push(`Zero-token background wakeup command: ${waitCommand}`);
      }
      return okText(lines.join('\n'), { ...result, details, waitCommand });
    } catch (e) {
      return errText(e.message);
    }
  },
);

server.registerTool(
  'worker_stop',
  {
    title: 'Stop Worker',
    description: 'Terminate a running Codex worker process tree immediately and mark it stopped.',
    inputSchema: {
      swarmId: z.string(),
      workerName: z.string(),
    },
  },
  async ({ swarmId, workerName }) => {
    try {
      const name = sanitizeName(workerName);
      const res = runner.stopWorker(swarmId, name);
      return okText(
        res.stopped ? `Stopped running job ${res.jobId} for worker "${name}".` : `Worker "${name}" marked stopped.`,
        res,
      );
    } catch (e) {
      return errText(e.message);
    }
  },
);

// 5. Worktree Diff / Merge / Cleanup
server.registerTool(
  'worker_diff',
  {
    title: 'Inspect Worker Worktree Diff',
    description: 'Inspect git status, diff stat, and unified diff of a worktree-isolated worker.',
    inputSchema: {
      swarmId: z.string(),
      workerName: z.string(),
      maxChars: z.number().int().min(1000).max(40000).optional(),
    },
  },
  async ({ swarmId, workerName, maxChars = 16000 }) => {
    try {
      const swarm = store.getSwarm(swarmId);
      if (!swarm) return errText(`Swarm not found: ${swarmId}`);
      const w = swarm.workers[sanitizeName(workerName)];
      if (!w?.worktree?.worktreePath) {
        return errText(`Worker "${workerName}" does not have an isolated Git worktree.`);
      }
      const diff = getWorktreeDiff(w.worktree.worktreePath, w.worktree.baseCommit, { maxChars });
      const text = [
        `Worktree diff for ${w.name} (${w.worktree.branch} vs ${w.worktree.baseCommit.slice(0, 8)}):`,
        `Changed items: ${diff.changedCount}`,
        diff.stat || '(no tracked diff)',
        '',
        diff.diff || '(empty diff)',
      ].join('\n');
      return okText(text, diff);
    } catch (e) {
      return errText(e.message);
    }
  },
);

server.registerTool(
  'worker_merge',
  {
    title: 'Merge Worker Worktree',
    description:
      'Safely merge or patch-apply a worktree worker’s changes back into the main workspace. Run with dryRun=true first to verify zero conflicts.',
    inputSchema: {
      swarmId: z.string(),
      workerName: z.string(),
      strategy: z.enum(['patch', 'merge']).optional().describe('"patch" (default, preserves uncommitted edits on other files) or "merge" (git commit + merge --no-ff).'),
      dryRun: z.boolean().optional().describe('Check cleanly without modifying main workspace (default true).'),
      cleanup: z.boolean().optional().describe('Remove worktree and temp branch after successful non-dryRun apply (default false).'),
    },
  },
  async ({ swarmId, workerName, strategy = 'patch', dryRun = true, cleanup = false }) => {
    try {
      const swarm = store.getSwarm(swarmId);
      if (!swarm) return errText(`Swarm not found: ${swarmId}`);
      const name = sanitizeName(workerName);
      const w = swarm.workers[name];
      if (!w?.worktree?.worktreePath) {
        return errText(`Worker "${workerName}" does not have a worktree.`);
      }
      const res = mergeWorkerWorktree({
        workspace: swarm.workspace,
        worktreePath: w.worktree.worktreePath,
        branch: w.worktree.branch,
        baseCommit: w.worktree.baseCommit,
        workerName: name,
        strategy,
        dryRun,
        cleanup,
      });
      if (!dryRun && res.ok) {
        store.postBoardMessage(swarmId, {
          author: swarm.coordinatorName || 'coordinator',
          authorType: 'gemini',
          kind: 'decision',
          summary: `Merged worktree changes from ${name} (${strategy})`,
          content: res.message,
        });
        if (cleanup) {
          store.upsertWorker(swarmId, name, { worktree: { ...w.worktree, cleanedUp: true } });
        }
      }
      return okText(res.ok ? res.message : res.error || 'Merge failed', res);
    } catch (e) {
      return errText(e.message);
    }
  },
);

server.registerTool(
  'worker_cleanup_worktree',
  {
    title: 'Cleanup Worker Worktree',
    description: 'Remove a worker’s isolated Git worktree directory (and optionally delete its temporary branch).',
    inputSchema: {
      swarmId: z.string(),
      workerName: z.string(),
      deleteBranch: z.boolean().optional(),
    },
  },
  async ({ swarmId, workerName, deleteBranch = false }) => {
    try {
      const swarm = store.getSwarm(swarmId);
      if (!swarm) return errText(`Swarm not found: ${swarmId}`);
      const name = sanitizeName(workerName);
      const w = swarm.workers[name];
      if (!w?.worktree?.worktreePath) return okText(`Worker "${name}" has no worktree to clean up.`);
      removeWorkerWorktree({
        workspace: swarm.workspace,
        worktreePath: w.worktree.worktreePath,
        branch: w.worktree.branch,
        deleteBranch,
      });
      store.upsertWorker(swarmId, name, {
        worktree: { ...w.worktree, cleanedUp: true },
        liveSummary: 'Worktree cleaned up',
      });
      return okText(`Removed worktree for "${name}"${deleteBranch ? ` and deleted branch ${w.worktree.branch}` : ''}.`);
    } catch (e) {
      return errText(e.message);
    }
  },
);

// 6. Shared Message Board & Manual Slot Tools
server.registerTool(
  'board_post',
  {
    title: 'Post to Shared Board',
    description:
      'Post a message, Gemini Neon subagent result, synthesis, or verdict onto the shared message board so all agents and the live dashboard see it.',
    inputSchema: {
      swarmId: z.string(),
      author: z.string().describe('Author name (e.g. "neon-coordinator", "coordinator", "r1-domain", "human").'),
      authorType: z.enum(['gemini', 'codex', 'manual', 'human', 'system']).optional(),
      to: z.string().optional().describe('Optional target worker name (@mention).'),
      kind: z.enum(['goal', 'brief', 'update', 'review', 'verdict', 'decision', 'human', 'error']).optional(),
      summary: z.string().optional(),
      content: z.string(),
      artifacts: z.array(z.string()).optional(),
      markWorkerIdle: z.boolean().optional().describe('If author is a registered gemini worker, mark it idle and record turn duration.'),
    },
  },
  async ({ swarmId, author, authorType = 'gemini', to, kind = 'update', summary, content, artifacts, markWorkerIdle }) => {
    try {
      const swarmBefore = store.getSwarm(swarmId);
      const resolvedWorkerName = swarmBefore ? store.resolveWorkerAlias(swarmBefore, author) : null;
      const msg = store.postBoardMessage(swarmId, {
        author: resolvedWorkerName && swarmBefore?.workers?.[resolvedWorkerName] ? resolvedWorkerName : author,
        authorType,
        to,
        kind,
        summary,
        content,
        artifacts,
      });
      const swarm = store.getSwarm(swarmId);
      if (resolvedWorkerName && swarm?.workers?.[resolvedWorkerName]) {
        const w = swarm.workers[resolvedWorkerName];
        const elapsed = markWorkerIdle ? computeElapsedSec(w.turnStartedAt) : null;
        store.upsertWorker(swarmId, resolvedWorkerName, {
          status: markWorkerIdle ? 'idle' : w.status,
          turnsCompleted: (w.turnsCompleted || 0) + (markWorkerIdle || kind === 'verdict' || kind === 'review' ? 1 : 0),
          lastDurationSec: elapsed !== null ? elapsed : w.lastDurationSec,
          turnStartedAt: markWorkerIdle ? null : w.turnStartedAt,
          lastMessageId: msg.id,
          lastMessagePreview: content.slice(0, 600),
          liveSummary: summary || `Posted #${msg.id} (${kind})`,
          lastEventAt: msg.ts,
        });
        store.appendWorkerEvent(swarmId, resolvedWorkerName, {
          type: 'board.posted',
          label: `Posted #${msg.id} (${kind})`,
          detail: msg.summary,
        });
      }
      return okText(`Posted message #${msg.id} to swarm ${swarmId}.`, { message: msg });
    } catch (e) {
      return errText(e.message);
    }
  },
);

server.registerTool(
  'board_read',
  {
    title: 'Read Shared Board',
    description: 'Read messages from the shared message board (supports sinceId pagination and author filter).',
    inputSchema: {
      swarmId: z.string(),
      sinceId: z.number().int().min(0).optional(),
      limit: z.number().int().min(1).max(100).optional(),
      author: z.string().optional(),
    },
  },
  async ({ swarmId, sinceId = 0, limit = 20, author }) => {
    try {
      const msgs = store.readBoard(swarmId, { sinceId, limit, author });
      if (!msgs.length) return okText('No matching messages on the board.', { messages: [] });
      const text = msgs
        .map(
          (m) =>
            `=== #${m.id} | R${m.round} | ${m.author} (${m.authorType}/${m.kind})${m.to ? ` -> @${m.to}` : ''} | ${m.ts} ===\n${m.content}`,
        )
        .join('\n\n');
      return okText(text, { messages: msgs });
    } catch (e) {
      return errText(e.message);
    }
  },
);

server.registerTool(
  'manual_submit',
  {
    title: 'Submit Manual Slot Reply',
    description:
      'Import a human-in-the-loop user manual slot reply from pasted text or from its reply file onto the shared board.',
    inputSchema: {
      swarmId: z.string(),
      workerName: z.string(),
      content: z.string().optional().describe('Reply text; omit to auto-load from the expected reply file.'),
      fromFile: z.string().optional().describe('Optional explicit file path containing the reply.'),
      summary: z.string().optional(),
    },
  },
  async ({ swarmId, workerName, content, fromFile, summary }) => {
    try {
      const res = store.submitManualReply(swarmId, sanitizeName(workerName), { content, fromFile, summary });
      return okText(
        `Imported manual reply from "${workerName}" as board message #${res.msg.id}${res.usedPath ? ` (from ${res.usedPath})` : ''}.`,
        { messageId: res.msg.id, usedPath: res.usedPath },
      );
    } catch (e) {
      return errText(e.message);
    }
  },
);

// 7. App-Only UI Tools (hidden from model, callable only by the MCP App dashboard)
const APP_ONLY = { ui: { visibility: ['app'] } };

server.registerTool(
  'app_get_state',
  {
    title: 'Dashboard State',
    description: 'Fetch live Cross-Swarm dual-fleet dashboard snapshot.',
    inputSchema: {
      swarmId: z.string().optional(),
    },
    _meta: APP_ONLY,
  },
  async ({ swarmId } = {}) => {
    try {
      const snap = await buildDashboardSnapshot(swarmId || null);
      return okText('ok', snap);
    } catch (e) {
      return errText(e.message);
    }
  },
);

server.registerTool(
  'app_stop_worker',
  {
    title: 'Dashboard Stop Worker',
    description: 'Stop a running worker from the dashboard.',
    inputSchema: {
      swarmId: z.string(),
      workerName: z.string(),
    },
    _meta: APP_ONLY,
  },
  async ({ swarmId, workerName }) => {
    try {
      const res = runner.stopWorker(swarmId, sanitizeName(workerName));
      return okText('ok', res);
    } catch (e) {
      return errText(e.message);
    }
  },
);

server.registerTool(
  'app_get_diff',
  {
    title: 'Dashboard Worktree Diff',
    description: 'Load unified worktree diff for dashboard.',
    inputSchema: {
      swarmId: z.string(),
      workerName: z.string(),
    },
    _meta: APP_ONLY,
  },
  async ({ swarmId, workerName }) => {
    try {
      const swarm = store.getSwarm(swarmId);
      const w = swarm?.workers?.[sanitizeName(workerName)];
      if (!w?.worktree?.worktreePath) return errText('No worktree for this worker.');
      const diff = getWorktreeDiff(w.worktree.worktreePath, w.worktree.baseCommit, { maxChars: 60000 });
      return okText('ok', diff);
    } catch (e) {
      return errText(e.message);
    }
  },
);

server.registerTool(
  'app_submit_manual',
  {
    title: 'Dashboard Submit Manual Reply',
    description: 'Submit manual worker reply from dashboard.',
    inputSchema: {
      swarmId: z.string(),
      workerName: z.string(),
      content: z.string().optional(),
    },
    _meta: APP_ONLY,
  },
  async ({ swarmId, workerName, content }) => {
    try {
      const res = store.submitManualReply(swarmId, sanitizeName(workerName), { content });
      return okText('ok', { messageId: res.msg.id, usedPath: res.usedPath });
    } catch (e) {
      return errText(e.message);
    }
  },
);

server.registerTool(
  'app_post_human_note',
  {
    title: 'Dashboard Human Note',
    description: 'Post a human steering note from the dashboard.',
    inputSchema: {
      swarmId: z.string(),
      content: z.string(),
    },
    _meta: APP_ONLY,
  },
  async ({ swarmId, content }) => {
    try {
      const msg = store.postBoardMessage(swarmId, {
        author: 'human',
        authorType: 'human',
        kind: 'human',
        summary: `Human steering note: ${content.slice(0, 100)}`,
        content,
      });
      return okText('ok', { messageId: msg.id });
    } catch (e) {
      return errText(e.message);
    }
  },
);

const transport = new StdioServerTransport();
await server.connect(transport);
