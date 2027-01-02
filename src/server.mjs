#!/usr/bin/env node
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { z } from 'zod';

import { checkCodexHealth } from './codex-locator.mjs';
import {
  SwarmStore,
  sanitizeName,
  inferEffortFromModel,
  findOwnershipOverlaps,
  normalizeOwnedPattern,
} from './store.mjs';
import { CodexRunner } from './codex-runner.mjs';
import {
  fetchChildConversations,
  fetchConversationLiveState,
  getAntigravitySyncStatus,
} from './antigravity-sync.mjs';
import {
  computeWorktreeFingerprint,
  createWorkerWorktree,
  getWorktreeDiff,
  mergeWorkerWorktree,
  removeWorkerWorktree,
} from './worktree.mjs';
import { runStyleCheck } from './style-checker.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PLUGIN_ROOT = path.resolve(__dirname, '..');
const WAIT_SCRIPT = path.join(PLUGIN_ROOT, 'bin', 'wait-job.mjs');
const BRIDGE_CLI_SCRIPT = path.join(PLUGIN_ROOT, 'bin', 'cs.mjs');
const DEFAULT_HTML_PATH = path.join(PLUGIN_ROOT, 'dist', 'board.html');

const APP_URI = 'ui://cross-swarm/board.html';
const APP_MIME = 'text/html;profile=mcp-app';
const GEMINI_STALE_AFTER_SEC = 1200; // 20 minutes without heartbeat -> mark stale in UI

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

function formatUnreadHumanBanner(swarmId) {
  const unread = store.getUnreadHumanNotes(swarmId);
  if (!unread.length) return '';
  const items = unread.map((m) => `  - [#${m.id} @ ${m.ts}]: ${m.content.slice(0, 320)}`);
  return [
    `⚠️ UNREAD HUMAN STEERING NOTES (${unread.length}) — Address before proceeding:`,
    ...items,
    '',
  ].join('\n');
}

/**
 * Lossless structured context builder:
 * 1. Always preserves unread Human steering notes at top;
 * 2. Always pins goal / contract / decision / pinned messages (never evicted);
 * 3. Provides recent messages with concise preview + exact on-disk full Markdown path
 *    so Codex/Gemini workers can inspect full artifacts on demand without blind truncation.
 */
function buildBoardContextText(swarmId, limit = 10, maxChars = 7000) {
  const allMsgs = store.readBoard(swarmId, { limit: 200 });
  if (!allMsgs.length) return '';

  const unreadHuman = store.getUnreadHumanNotes(swarmId);
  const pinned = allMsgs.filter(
    (m) => m.pinned || m.kind === 'goal' || m.kind === 'contract' || m.kind === 'decision',
  );
  const pinnedIds = new Set(pinned.map((m) => m.id));
  const recent = allMsgs.filter((m) => !pinnedIds.has(m.id)).slice(-limit);

  const sections = [];

  if (unreadHuman.length) {
    sections.push(
      '### Unread Human Steering Notes (Highest Priority)',
      ...unreadHuman.map((m) => `- [#${m.id} HUMAN]: ${m.content.slice(0, 1200)}`),
      '',
    );
  }

  if (pinned.length) {
    sections.push('### Pinned Contracts, Goal & Decisions (Always Retained)');
    for (const m of pinned.slice(-8)) {
      const ref = m.fullPath ? ` | Full file: ${m.fullPath}` : '';
      const body = m.content.length > 900 ? `${m.content.slice(0, 900)}… (see full file)` : m.content;
      sections.push(`[#${m.id} R${m.round} ${m.author} (${m.kind.toUpperCase()})${ref}]:\n${body}`);
    }
    sections.push('');
  }

  if (recent.length) {
    sections.push('### Recent Board Index (Read full file path when deeper detail is needed)');
    for (const m of recent) {
      const ref = m.fullPath ? `\n  Full markdown: ${m.fullPath}` : '';
      const preview = m.content.length > 480 ? `${m.content.slice(0, 480)}…` : m.content;
      sections.push(`- [#${m.id} R${m.round} ${m.author} (${m.authorType}/${m.kind})]: ${preview}${ref}`);
    }
  }

  const joined = sections.join('\n');
  return joined.length > maxChars ? `${joined.slice(0, maxChars)}\n... [index capped; read full files listed above]` : joined;
}

function composeCodexPrompt({ swarm, workerName, role, brief, ownedPaths = null, autoIncludeBoard = true, isFollowUp = false }) {
  const worker = swarm.workers?.[workerName];
  const paths = ownedPaths || worker?.ownedPaths || [];
  const gov = swarm.governance || {};
  const styleProf = gov.styleProfile || 'none';
  const peerNames = Object.keys(swarm.workers || {}).filter((n) => n !== workerName);

  const header = [
    `[Cross-Swarm Peer Context]`,
    `Swarm: ${swarm.title} (${swarm.id}) | Topology: ${swarm.topology || 'peer'} | Round: ${swarm.round}/${swarm.maxRounds}`,
    `Your Peer Name: ${workerName}`,
    `Your Role: ${role}`,
    ...(peerNames.length ? [`Other Peers on Shared Board: ${peerNames.join(', ')}`] : []),
    `Working Directory: ${worker?.cwd || swarm.workspace}`,
    `Mode: ${worker?.mode || 'read-only'}`,
    ...(paths.length
      ? [`Assigned File Ownership (STRICT — do NOT modify files outside these paths): ${paths.join(', ')}`]
      : []),
    '',
    '[Peer Collaboration & Anti-Nitpick Convergence Charter]',
    '- Equal-peer board: You may directly address or challenge any peer using directives on their own line:',
    '    @@MENTION: @peer-name  |  @@CHALLENGE: @peer-name  |  @@QUESTION: @peer-name',
    '- Anti-nitpick convergence (STRICT): Classify issues into P0 (correctness/math/build/contract blocker), P1 (important substantive flaw), P2 (optional improvement), P3 (minor nitpick).',
    '- Only P0 or important P1 justify blocking progress. When P0 and important P1 are zero, APPROVE/PASS and park any P2/P3 details using:',
    '    @@DEFER [P2]: <optional improvement>   or   @@DEFER [P3]: <minor nitpick>',
    ...(styleProf !== 'none'
      ? [
          `- Prose hygiene (styleProfile=${styleProf}): Keep your audit factual and concise. Avoid lawyer-style disclaimers or stacked parenthetical numbers, and never force drafting peers to copy defensive audit wording into final prose.`,
        ]
      : []),
    '',
    'Please deliver a concise, evidence-backed response structured clearly with:',
    '- Key Findings / Deliverables (explicitly tagged P0 / P1 / P2 / P3 when auditing)',
    '- Agreements & Disagreements (if reviewing peers)',
    '- Blockers (P0/important P1 only) or PASS WITH DEFERRED NOTES',
    '- Recommended Next Step',
  ].join('\n');

  const sections = [header, '', isFollowUp ? '## Follow-up Message' : '## Assignment', '', brief.trim()];
  if (autoIncludeBoard) {
    const boardCtx = buildBoardContextText(swarm.id, 10, 7000);
    if (boardCtx) {
      sections.push('', '## Shared Board Context (Pinned Contracts + Full-File Index)', '', boardCtx);
    }
  }
  return sections.join('\n');
}

function dispatchCodexPeerHop(swarmId, { from, to, message, reason = 'peer @mention' }) {
  const swarm = store.getSwarm(swarmId);
  if (!swarm) return false;
  const gov = swarm.governance || {};
  const maxHops = Number(gov.maxAutoHops ?? 2);
  if ((Number(swarm.autoHopsUsed) || 0) >= maxHops) return false;

  const targetName = store.resolveWorkerAlias(swarm, to);
  const target = swarm.workers?.[targetName];
  if (!target || target.provider !== 'codex') return false;
  if (runner.isWorkerRunning(swarmId, targetName)) return false;
  if ((target.turnsCompleted || 0) >= (swarm.maxRounds || 4)) return false;
  if (runner.getActiveCodexCount(swarmId) >= (swarm.maxConcurrentCodex || 2)) return false;

  swarm.autoHopsUsed = (Number(swarm.autoHopsUsed) || 0) + 1;
  store.saveSwarm(swarm);

  const brief = `[Direct Peer Message from @${from} (${reason})]\n\n${message}`;
  const prompt = composeCodexPrompt({
    swarm: store.getSwarm(swarmId),
    workerName: targetName,
    role: target.role,
    brief,
    autoIncludeBoard: true,
    isFollowUp: Boolean(target.threadId),
  });

  const sandbox = target.mode === 'read-only' ? 'read-only' : 'workspace-write';
  store.appendWorkerEvent(swarmId, targetName, {
    type: 'peer.auto_routed',
    label: `Auto-routed from @${from}`,
    detail: `Hop ${swarm.autoHopsUsed}/${maxHops} (${reason})`,
  });

  try {
    runner.startTurn({
      swarmId,
      workerName: targetName,
      prompt,
      isResume: Boolean(target.threadId),
      threadId: target.threadId,
      model: target.model,
      reasoningEffort: target.reasoningEffort,
      sandbox,
      cwd: target.cwd || swarm.workspace,
      postKind: 'update',
    });
    return true;
  } catch {
    return false;
  }
}

function processPeerRouteRequests(swarmId) {
  if (!swarmId) return;
  const reqs = store.consumePeerRouteRequests(swarmId);
  for (const r of reqs) {
    store.postBoardMessage(swarmId, {
      author: r.from,
      authorType: 'gemini',
      to: r.to,
      mentions: [r.to],
      kind: 'question',
      summary: `Direct peer route @${r.from} -> @${r.to}`,
      content: r.message,
    });
    dispatchCodexPeerHop(swarmId, {
      from: r.from,
      to: r.to,
      message: r.message,
      reason: 'native /swarm CLI bridge',
    });
  }
}

// Auto-route Codex -> Codex @mentions within maxAutoHops budget
runner.on('done', (ev) => {
  if (!ev || ev.status !== 'completed' || !Array.isArray(ev.mentions) || !ev.mentions.length) return;
  const swarm = store.getSwarm(ev.swarmId);
  if (!swarm || swarm.governance?.autoRouteMentions === false) return;
  for (const mention of ev.mentions) {
    const resolved = store.resolveWorkerAlias(swarm, mention);
    const target = swarm.workers?.[resolved];
    if (target?.provider === 'codex' && resolved !== ev.workerName) {
      const dispatched = dispatchCodexPeerHop(ev.swarmId, {
        from: ev.workerName,
        to: resolved,
        message: (ev.finalMessage || '').slice(0, 2200),
        reason: `peer @mention from #${ev.messageId || ''}`,
      });
      if (dispatched) break; // route at most 1 hop per completion to preserve quota
    }
  }
});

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
  const nextWorkers = { ...workers };
  const trackedConvIds = new Set();

  // Flag stale Gemini workers (> 20m without heartbeat) so dashboard never shows fake zombies
  for (const w of Object.values(nextWorkers)) {
    if (w.provider === 'gemini' && w.status === 'running') {
      const elapsed = computeElapsedSec(w.lastEventAt || w.turnStartedAt || w.updatedAt);
      if (elapsed !== null && elapsed > GEMINI_STALE_AFTER_SEC) {
        nextWorkers[w.name] = { ...w, isStale: true, staleMinutes: Math.floor(elapsed / 60) };
      }
    }
  }

  if (!syncStatus.available) return nextWorkers;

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
            isStale: false,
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

  const geminiRunning = geminiWorkers.filter((w) => w.status === 'running' && !w.isStale).length;
  const geminiStale = geminiWorkers.filter((w) => w.isStale).length;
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
  const unreadHumanCount = store.getUnreadHumanNotes(swarm.id).length;
  const pinnedCount = board.filter(
    (m) => m.pinned || m.kind === 'goal' || m.kind === 'contract' || m.kind === 'decision',
  ).length;

  return {
    gemini: {
      total: geminiWorkers.length,
      subagents: geminiWorkers.filter((w) => !w.isCoordinator).length,
      running: geminiRunning,
      stale: geminiStale,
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
      worktrees: codexWorkers.filter((w) => w.worktree?.worktreePath && !w.worktree?.cleanedUp).length,
    },
    manual: {
      total: manualWorkers.length,
      awaiting: manualAwaiting,
      messages: board.filter((m) => m.authorType === 'manual').length,
    },
    governance: {
      requireDryRunBeforeMerge: swarm?.governance?.requireDryRunBeforeMerge ?? true,
      strictGate: Boolean(swarm?.governance?.strictGate),
      maxBlockRounds: Number(swarm?.governance?.maxBlockRounds || 2),
      maxAutoHops: Number(swarm?.governance?.maxAutoHops ?? 2),
      autoRouteMentions: swarm?.governance?.autoRouteMentions ?? true,
      styleProfile: swarm?.governance?.styleProfile || 'none',
      styleGuidePath: swarm?.governance?.styleGuidePath || null,
      styleGateStatus: swarm?.styleGate?.status || (swarm?.governance?.styleProfile && swarm.governance.styleProfile !== 'none' ? 'pending' : 'disabled'),
      openDeferredCount: (swarm?.deferredNotes || []).filter((n) => n.status === 'open').length,
      unreadHumanCount,
      pinnedCount,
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

async function buildDashboardSnapshot(swarmId = null, workspace = null, { sinceVersion = null } = {}) {
  let resolvedId = null;
  if (swarmId && store.getSwarm(swarmId)) {
    resolvedId = swarmId;
  } else {
    resolvedId = store.resolveSwarmId(null, workspace);
  }
  if (resolvedId) {
    processPeerRouteRequests(resolvedId);
  }
  const rawSwarm = resolvedId ? store.getSwarm(resolvedId) : null;

  // Fast-path: if client already has latest stateVersion and no workers are actively streaming
  if (
    rawSwarm &&
    sinceVersion !== null &&
    Number(rawSwarm.stateVersion || 0) === Number(sinceVersion) &&
    !Object.values(rawSwarm.workers || {}).some((w) => w.status === 'running')
  ) {
    return {
      unchanged: true,
      swarmId: rawSwarm.id,
      stateVersion: Number(rawSwarm.stateVersion || 0),
    };
  }

  const swarms = store.listSwarms(40).map((s) => {
    const ws = Object.values(s.workers || {});
    const gemCount = ws.filter((w) => w.provider === 'gemini').length;
    const codexCount = ws.filter((w) => w.provider === 'codex').length;
    const runningCount = ws.filter((w) => w.status === 'running').length;
    const codexRunningCount = ws.filter((w) => w.provider === 'codex' && w.status === 'running').length;
    const worktreeCount = ws.filter((w) => w.worktree?.worktreePath && !w.worktree?.cleanedUp).length;
    return {
      id: s.id,
      title: s.title,
      workspace: s.workspace,
      status: s.status,
      round: s.round || 1,
      maxRounds: s.maxRounds || 4,
      updatedAt: s.updatedAt,
      workerCount: ws.length,
      geminiCount: gemCount,
      codexCount,
      runningCount,
      codexRunningCount,
      worktreeCount,
    };
  });

  const board = resolvedId ? store.readBoard(resolvedId, { limit: 100 }) : [];
  const workerEvents = {};
  let swarm = null;
  let fleetSummary = null;

  if (rawSwarm) {
    for (const wName of Object.keys(rawSwarm.workers || {})) {
      workerEvents[wName] = store.readWorkerEvents(rawSwarm.id, wName, 30);
    }
    let enrichedWorkers = synthesizeLegacyCoordinator(rawSwarm, board, workerEvents);
    enrichedWorkers = await enrichWithAntigravitySync(rawSwarm, enrichedWorkers, workerEvents);

    // Attach live worktree fingerprint to active worktrees so Gate pills stay accurate
    for (const w of Object.values(enrichedWorkers)) {
      if (w.worktree?.worktreePath && !w.worktree?.cleanedUp) {
        const fp = computeWorktreeFingerprint(w.worktree.worktreePath, w.worktree.baseCommit);
        enrichedWorkers[w.name] = {
          ...w,
          worktree: { ...w.worktree, currentFingerprint: fp },
        };
      }
    }

    swarm = {
      ...rawSwarm,
      governance: {
        requireDryRunBeforeMerge: true,
        strictGate: false,
        maxBlockRounds: 2,
        maxAutoHops: 2,
        autoRouteMentions: true,
        styleProfile: 'none',
        styleGuidePath: null,
        ...(rawSwarm.governance || {}),
      },
      styleGate: rawSwarm.styleGate || {
        profile: rawSwarm.governance?.styleProfile || 'none',
        guidePath: rawSwarm.governance?.styleGuidePath || null,
        status: rawSwarm.governance?.styleProfile && rawSwarm.governance.styleProfile !== 'none' ? 'pending' : 'disabled',
      },
      deferredNotes: Array.isArray(rawSwarm.deferredNotes) ? rawSwarm.deferredNotes : [],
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
    unchanged: false,
    stateVersion: Number(swarm?.stateVersion || 0),
    preferences: store.getPreferences(),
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
  const gov = swarm.governance || {};

  const lines = [
    formatUnreadHumanBanner(swarm.id),
    `Swarm: ${swarm.title} (${swarm.id})`,
    `Workspace: ${swarm.workspace} | Round: ${swarm.round}/${swarm.maxRounds} | Status: ${swarm.status}`,
    `Fleets: Gemini/Neon (${gemini.length}) · GPT/Astra (${codex.length})${manual.length ? ` · Manual (${manual.length})` : ''} | StrictGate=${Boolean(gov.strictGate)}`,
  ].filter(Boolean);

  for (const w of workers) {
    const u = w.usage || {};
    const tok = u.output_tokens ? ` | out=${u.output_tokens} tok` : '';
    const sid = w.threadId ? ` | sid=${w.threadId.slice(0, 8)}` : w.conversationId ? ` | cid=${w.conversationId.slice(0, 8)}` : '';
    const phase = w.phase ? ` | phase=${w.phase}` : '';
    const own = w.ownedPaths?.length ? ` | owns=[${w.ownedPaths.join(',')}]` : '';
    const gate = w.mergeGate?.auditVerdict ? ` | audit=${w.mergeGate.auditVerdict.toUpperCase()}` : '';
    const wt = w.worktree?.branch ? ` | branch=${w.worktree.branch}` : '';
    const tag = w.isCoordinator ? 'lead' : w.mode || 'default';
    lines.push(
      `  - ${w.name} [${w.provider}/${w.model || tag}] (${w.status}${w.isStale ? '/stale' : ''}) turns=${w.turnsCompleted || 0}${phase}${own}${gate}${tok}${sid}${wt} — ${w.liveSummary || 'ready'}`,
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
  { name: 'cross-swarm', version: '0.4.0' },
  { capabilities: { tools: {}, resources: {} } },
);

// 1. Register MCP App HTML Resource
server.registerResource(
  'cross-swarm-board',
  APP_URI,
  {
    title: 'Cross-Swarm Live Dashboard',
    description: 'Interactive dual-fleet live dashboard for Gemini (Neon) + Codex (GPT-6.3-Astra) + Governance Gates.',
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

// 2. Dashboard Opener Tool
server.registerTool(
  'open_board',
  {
    title: 'Cross-Swarm Dashboard',
    description:
      'Open or refresh the interactive Cross-Swarm dual-fleet live dashboard (Gemini Neon + GPT-6.3-Astra + Merge Gates) in the side pane. All arguments are optional.',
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
      'Create a new dual-fleet cross-agent swarm session with hard governance gates, pinned contracts, and a shared message board connecting Gemini Neon and local Codex CLI (gpt-6.3-astra).',
    inputSchema: {
      title: z.string().describe('Short title for this swarm.'),
      goal: z.string().describe('Clear mission / objective for the swarm (automatically pinned).'),
      workspace: z.string().describe('Absolute path to the target project workspace.'),
      topology: z.enum(['peer', 'hub']).optional().describe('Collaboration topology (default "peer" for flat shared-board peer exchange; "hub" for coordinator-led).'),
      maxRounds: z.number().int().min(1).max(20).optional().describe('Max debate/iteration rounds guardrail (default 4).'),
      maxConcurrentCodex: z.number().int().min(1).max(4).optional().describe('Max parallel Codex workers (default 2).'),
      strictGate: z
        .boolean()
        .optional()
        .describe('When true, worker_merge(dryRun=false) is hard-blocked until an independent auditor signs gate_review(verdict="pass"|"pass_with_notes") OR the human approves in the dashboard (default false).'),
      requireDryRunBeforeMerge: z
        .boolean()
        .optional()
        .describe('Hard-block worker_merge(dryRun=false) unless a matching dryRun=true check passed first (default true).'),
      maxBlockRounds: z
        .number()
        .int()
        .min(1)
        .max(6)
        .optional()
        .describe('Anti-nitpick convergence cap on consecutive BLOCK verdicts before escalation (default 2).'),
      maxAutoHops: z
        .number()
        .int()
        .min(0)
        .max(6)
        .optional()
        .describe('Max automatic peer-to-peer @mention hops per user turn to protect quota (default 2).'),
      autoRouteMentions: z
        .boolean()
        .optional()
        .describe('Auto-wake idle Codex peers when @mentioned by another peer within maxAutoHops (default true).'),
      styleProfile: z
        .enum(['none', 'academic-en', 'concise-cn', 'custom'])
        .optional()
        .describe('Optional exit Style Purification Gate profile ("none" for pure coding; "academic-en" / "concise-cn" / "custom" for prose/papers).'),
      styleGuidePath: z
        .string()
        .optional()
        .describe('Optional path to custom style guide Markdown (used with styleProfile="custom" or "academic-en").'),
      mirrorManualToWorkspace: z
        .boolean()
        .optional()
        .describe('Mirror manual slot briefs to <workspace>/.cross-swarm/manual/ (default true).'),
      coordinatorName: z.string().optional().describe('Roster name for the Gemini Facilitator node (default "neon-coordinator").'),
      coordinatorModel: z.string().optional().describe('Display model for the Gemini Facilitator (default "Gemini Neon (XHigh)").'),
      coordinatorRole: z.string().optional().describe('Role description for the Gemini Facilitator.'),
      coordinatorConversationId: z.string().optional().describe('Optional Antigravity conversationId to enable live state sync.'),
    },
  },
  async ({
    title,
    goal,
    workspace,
    topology = 'peer',
    maxRounds,
    maxConcurrentCodex,
    strictGate = false,
    requireDryRunBeforeMerge = true,
    maxBlockRounds = 2,
    maxAutoHops = 2,
    autoRouteMentions = true,
    styleProfile = 'none',
    styleGuidePath = null,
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
        topology,
        maxRounds,
        maxConcurrentCodex,
        strictGate,
        requireDryRunBeforeMerge,
        maxBlockRounds,
        maxAutoHops,
        autoRouteMentions,
        styleProfile,
        styleGuidePath,
        mirrorManualToWorkspace,
        coordinatorName,
        coordinatorModel,
        coordinatorRole,
        coordinatorConversationId,
      });
      const health = checkCodexHealth();
      const bridgeCli = `node "${BRIDGE_CLI_SCRIPT}" --data-dir "${DATA_DIR}" --swarm "${swarm.id}"`;
      const text = [
        `Created Cross-Swarm: ${swarm.id} (topology=${swarm.topology})`,
        `Title: ${swarm.title}`,
        `Workspace: ${swarm.workspace}`,
        `Gemini Facilitator: ${swarm.coordinatorName} (${swarm.workers[swarm.coordinatorName]?.model})`,
        `Governance: requireDryRun=${swarm.governance.requireDryRunBeforeMerge}, strictGate=${swarm.governance.strictGate}, maxBlockRounds=${swarm.governance.maxBlockRounds}, maxAutoHops=${swarm.governance.maxAutoHops}, styleProfile=${swarm.governance.styleProfile}`,
        `Native /swarm Peer Bridge CLI (for MCP-less Gemini workers): ${bridgeCli} <status|read|post|defer|route|style-check>`,
        `Codex CLI: ${health.found ? `${health.binaryPath} (${health.version || 'ok'}, default=${health.defaultModel})` : 'NOT FOUND'}`,
        `Tip: Call open_board(swarmId="${swarm.id}") so the user can watch both fleets, deferred notes, and Style Gate live.`,
      ].join('\n');
      return okText(text, { swarm, codexHealth: health, bridgeCli });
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
    description: 'Get live status of both Gemini Neon and Codex Astra workers, governance gate state, token usage, unread human notes, and recent activity events.',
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
      'Add a worker to a swarm with optional ownedPaths file-territory locks. Supports provider="gemini", provider="codex" (read-only, worktree, shared-write), or provider="manual" (zero-automation user slot).',
    inputSchema: {
      swarmId: z.string().describe('Target swarm ID.'),
      name: z.string().describe('Unique worker name (e.g. "neon-r1-domain", "hydrogen-r4-visual", "astra-r2-auditor", "user-manual").'),
      provider: z.enum(['codex', 'gemini', 'manual']).describe('Worker backend provider.'),
      role: z.string().describe('Short role description.'),
      brief: z.string().describe('Task assignment / instructions for the worker.'),
      mode: z
        .enum(['read-only', 'worktree', 'shared-write', 'manual', 'subagent', 'orchestrator'])
        .optional()
        .describe('Workspace/execution mode. Codex defaults to "read-only"; Gemini defaults to "subagent".'),
      ownedPaths: z
        .array(z.string())
        .optional()
        .describe('Optional file/directory ownership territory (e.g. ["src/ui/", "assets/"]). Prevents overlapping writers and hard-blocks out-of-bounds edits at worker_merge.'),
      model: z
        .string()
        .optional()
        .describe('Model label (e.g. "Gemini Neon (XHigh)", "Gemini Hydrogen (High)", "gpt-6.3-astra").'),
      reasoningEffort: z.enum(['low', 'medium', 'high', 'xhigh']).optional().describe('Reasoning effort tier (both Gemini and Codex).'),
      phase: z.string().optional().describe('Optional workflow phase badge.'),
      taskGroup: z.string().optional().describe('Optional task thread/group label.'),
      conversationId: z.string().optional().describe('Optional Antigravity subagent conversationId.'),
      autoIncludeBoard: z.boolean().optional().describe('Append structured pinned + indexed board context (default true).'),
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
    ownedPaths,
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
      const normalizedOwned = Array.isArray(ownedPaths)
        ? ownedPaths.map(normalizeOwnedPattern).filter(Boolean)
        : [];

      // Hard territory conflict check for active writers
      if (normalizedOwned.length && (resolvedMode === 'worktree' || resolvedMode === 'shared-write')) {
        for (const other of Object.values(swarm.workers || {})) {
          const otherActiveWriter =
            (other.mode === 'worktree' || other.mode === 'shared-write') &&
            !other.worktree?.cleanedUp &&
            other.status !== 'stopped';
          if (!otherActiveWriter || !other.ownedPaths?.length) continue;
          const overlaps = findOwnershipOverlaps(normalizedOwned, other.ownedPaths);
          if (overlaps.length > 0) {
            return errText(
              `Territory lock conflict: "${workerName}" ownedPaths overlap with active writer "${other.name}" (${overlaps.join('; ')}). Assign disjoint paths or clean up "${other.name}" first.`,
            );
          }
        }
      }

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
        ownedPaths: normalizedOwned,
        model: resolvedModel,
        reasoningEffort: resolvedEffort,
        phase: phase || (provider === 'gemini' ? 'Active' : null),
        taskGroup: taskGroup || null,
        progress: null,
        conversationId: conversationId || null,
        cwd: workerCwd,
        worktree: worktreeInfo,
        mergeGate: worktreeInfo ? { lastDryRun: null, auditVerdict: null, humanApprovedFingerprint: null } : null,
        status: provider === 'manual' ? 'awaiting_human' : provider === 'gemini' ? 'running' : 'starting',
        turnsCompleted: 0,
        threadId: null,
        activeJobId: null,
        turnStartedAt: provider === 'manual' ? null : now,
        lastEventAt: now,
        liveSummary:
          provider === 'manual'
            ? 'Awaiting user reply'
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
        summary: `Assigned ${workerName} (${resolvedModel}/${resolvedMode}): ${role}${normalizedOwned.length ? ` [owns: ${normalizedOwned.join(', ')}]` : ''}`,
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
          `Registered Gemini worker "${workerName}" (${resolvedModel}) on swarm ${swarmId}. Launch it with invoke_subagent, update milestones via worker_update, and post findings via board_post(markWorkerIdle=true).`,
          { worker: store.getSwarm(swarmId).workers[workerName] },
        );
      }

      if (provider === 'manual') {
        const boardContext = autoIncludeBoard ? buildBoardContextText(swarmId, 8, 6000) : '';
        const manualMeta = store.exportManualBrief(swarmId, workerName, { role, brief, boardContext });
        store.upsertWorker(swarmId, workerName, {
          status: 'awaiting_human',
          manual: manualMeta,
          liveSummary: `Brief ready (Round ${manualMeta.round}) — awaiting user reply`,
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

      const sandbox = resolvedMode === 'read-only' ? 'read-only' : 'workspace-write';
      const updatedSwarm = store.getSwarm(swarmId);
      const prompt = composeCodexPrompt({
        swarm: updatedSwarm,
        workerName,
        role,
        brief,
        ownedPaths: normalizedOwned,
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
      if (normalizedOwned.length) {
        lines.push(`Territory lock (ownedPaths): ${normalizedOwned.join(', ')}`);
      }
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
      'Push live status, phase, progress, conversationId, or activity events for any Gemini Neon worker, Coordinator, or native swarm member.',
    inputSchema: {
      swarmId: z.string().describe('Target swarm ID.'),
      workerName: z.string().describe('Worker name (e.g. "neon-coordinator", "r1-domain", "hydrogen-r4").'),
      status: z.enum(['running', 'idle', 'waiting', 'blocked', 'completed', 'error', 'stopped']).optional(),
      liveSummary: z.string().optional().describe('Concise current activity summary.'),
      phase: z.string().optional().describe('Current phase or stage badge.'),
      progress: z.number().min(0).max(100).optional().describe('Optional completion percentage (0-100).'),
      eventLabel: z.string().optional().describe('Short label to append to Live Activity Stream.'),
      eventDetail: z.string().optional().describe('Detail text paired with eventLabel.'),
      model: z.string().optional().describe('Update displayed model name.'),
      reasoningEffort: z.enum(['low', 'medium', 'high', 'xhigh']).optional(),
      role: z.string().optional(),
      taskGroup: z.string().optional(),
      conversationId: z.string().optional().describe('Attach Antigravity subagent conversationId.'),
      durationSec: z.number().min(0).optional().describe('Explicit duration in seconds.'),
      markTurnComplete: z.boolean().optional().describe('Increment turnsCompleted, compute elapsed duration, and set status to idle.'),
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
        isStale: false,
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

// Independent Merge Gate Review Tool (Separation of Powers)
server.registerTool(
  'gate_review',
  {
    title: 'Record Independent Gate Verdict',
    description:
      'Record an independent Auditor PASS or BLOCK verdict bound to the exact current worktree fingerprint of a coder worker. Enforces separation of powers (reviewer cannot be the coder). A BLOCK verdict hard-blocks worker_merge until resolved or overridden by the human in the dashboard.',
    inputSchema: {
      swarmId: z.string().describe('Target swarm ID.'),
      workerName: z.string().describe('Worktree coder worker being audited.'),
      reviewer: z.string().describe('Independent auditor name (MUST differ from workerName).'),
      verdict: z
        .enum(['pass', 'pass_with_notes', 'block'])
        .describe('"pass" or "pass_with_notes" unlocks strict merge gate (parking P2/P3 nitpicks in deferredNotes); "block" hard-blocks worker_merge and REQUIRES non-empty P0/P1 blockers[].'),
      summary: z.string().describe('Concise evidence-backed audit verdict summary.'),
      blockers: z
        .array(z.string())
        .optional()
        .describe('REQUIRED when verdict="block": list of concrete P0 or important P1 blockers only (cosmetic P2/P3 nitpicks are forbidden here).'),
      deferredNotes: z
        .array(
          z.object({
            severity: z.enum(['P2', 'P3']).optional(),
            text: z.string(),
          }),
        )
        .optional()
        .describe('Non-blocking P2/P3 details recorded in the Deferred Notes Parking Lot while letting work proceed.'),
      findings: z.string().optional().describe('Optional detailed findings posted onto the shared board.'),
    },
  },
  async ({ swarmId, workerName: rawTarget, reviewer: rawReviewer, verdict, summary, blockers = [], deferredNotes = [], findings }) => {
    try {
      const swarm = store.getSwarm(swarmId);
      if (!swarm) return errText(`Swarm not found: ${swarmId}`);
      const targetName = store.resolveWorkerAlias(swarm, rawTarget);
      const reviewerName = store.resolveWorkerAlias(swarm, rawReviewer);
      const target = swarm.workers[targetName];
      if (!target) return errText(`Worker "${targetName}" not found in swarm ${swarmId}.`);
      if (reviewerName === targetName) {
        return errText(`Separation-of-powers violation: "${reviewerName}" cannot audit its own worktree "${targetName}".`);
      }
      if (!target.worktree?.worktreePath) {
        return errText(`Worker "${targetName}" does not have an isolated worktree to gate-review.`);
      }

      const cleanBlockers = (blockers || []).map((s) => String(s || '').trim()).filter(Boolean);
      // Code-enforced Anti-Nitpick Convergence Guard: BLOCK requires concrete P0/P1 blockers
      if (verdict === 'block' && cleanBlockers.length === 0) {
        return errText(
          `Anti-Nitpick Convergence Guard: verdict="block" REQUIRES at least one concrete P0 or important P1 item in blockers[]. If only P2/P3 details remain, call gate_review with verdict="pass_with_notes" and record them in deferredNotes[] so progress is not stalled.`,
        );
      }

      const fingerprint = computeWorktreeFingerprint(target.worktree.worktreePath, target.worktree.baseCommit);
      const reviewerWorker = swarm.workers[reviewerName];
      const authorType = reviewerWorker?.provider || (reviewerName.includes('astra') ? 'codex' : 'gemini');

      let parkedNotes = [];
      if (Array.isArray(deferredNotes) && deferredNotes.length > 0) {
        parkedNotes = store.addDeferredNotes(
          swarmId,
          deferredNotes.map((d) => ({
            author: reviewerName,
            targetWorker: targetName,
            severity: d.severity || 'P3',
            text: d.text,
          })),
        );
      }

      const prevGate = target.mergeGate || {};
      const maxBlockRounds = Number(swarm.governance?.maxBlockRounds || 2);
      const blockCount = verdict === 'block' ? (Number(prevGate.blockCount) || 0) + 1 : Number(prevGate.blockCount) || 0;
      const convergenceEscalation = verdict === 'block' && blockCount >= maxBlockRounds;

      const labelVerdict = verdict === 'pass_with_notes' ? 'PASS WITH NOTES' : verdict.toUpperCase();
      const bodyParts = [summary];
      if (cleanBlockers.length) {
        bodyParts.push('', '### Blockers (P0 / Important P1)', ...cleanBlockers.map((b) => `- ${b}`));
      }
      if (parkedNotes.length) {
        bodyParts.push('', '### Deferred Notes (P2/P3 — Parked, Non-Blocking)', ...parkedNotes.map((n) => `- [#${n.id} ${n.severity}] ${n.text}`));
      }
      if (convergenceEscalation) {
        bodyParts.push(
          '',
          `⚠️ CONVERGENCE CAP REACHED (${blockCount}/${maxBlockRounds} blocks): Consider converting remaining non-critical issues into deferred notes or requesting human approval in the dashboard.`,
        );
      }
      if (findings) bodyParts.push('', findings);

      const msg = store.postBoardMessage(swarmId, {
        author: reviewerName,
        authorType,
        to: targetName,
        kind: verdict === 'block' ? 'challenge' : 'verdict',
        pinned: verdict === 'block',
        summary: `Gate ${labelVerdict} for @${targetName} (fp:${fingerprint})${parkedNotes.length ? ` [+${parkedNotes.length} deferred]` : ''}: ${summary}`,
        content: bodyParts.join('\n'),
      });

      const nextGate = {
        ...prevGate,
        auditVerdict: verdict,
        auditReviewer: reviewerName,
        auditFingerprint: fingerprint,
        auditSummary: summary,
        auditBlockers: cleanBlockers,
        auditDeferredCount: parkedNotes.length,
        blockCount,
        convergenceEscalation,
        auditMessageId: msg.id,
        auditAt: new Date().toISOString(),
      };
      store.upsertWorker(swarmId, targetName, { mergeGate: nextGate });
      store.appendWorkerEvent(swarmId, targetName, {
        type: `gate.${verdict}`,
        label: `Gate ${labelVerdict} by ${reviewerName}`,
        detail: `fp:${fingerprint}${parkedNotes.length ? ` · ${parkedNotes.length} deferred` : ''}${convergenceEscalation ? ` · BLOCK CAP ${blockCount}/${maxBlockRounds}` : ''} · ${summary.slice(0, 100)}`,
      });

      return okText(
        `Recorded Gate ${labelVerdict} on "${targetName}" (fingerprint ${fingerprint}) by independent reviewer "${reviewerName}" (Board #${msg.id}${parkedNotes.length ? `, parked ${parkedNotes.length} P2/P3 deferred note(s)` : ''}${convergenceEscalation ? `, ⚠️ convergence cap ${blockCount}/${maxBlockRounds} reached` : ''}).`,
        {
          workerName: targetName,
          mergeGate: nextGate,
          messageId: msg.id,
          parkedNotes,
          convergenceEscalation,
        },
      );
    } catch (e) {
      return errText(e.message);
    }
  },
);

// Style Purification Gate Tool (Deterministic 0-token Scanner)
server.registerTool(
  'style_check',
  {
    title: 'Run Prose Style Purification Check',
    description:
      'Run a fast, 0-token deterministic anti-GPT / anti-report prose audit on a file or draft text before final delivery (checks sentence length, parenthetical number dumps, em-dashes, prose boldface, trailing -ing participles, AI cliches, and internal engineering jargon) and updates the swarm Style Gate status.',
    inputSchema: {
      swarmId: z.string().optional().describe('Optional swarm ID to record Style Gate status on.'),
      filePath: z.string().optional().describe('Path to target .tex / .md / .txt file to audit.'),
      text: z.string().optional().describe('Inline draft text to audit (when filePath is omitted).'),
      profile: z.enum(['none', 'academic-en', 'concise-cn', 'custom']).optional(),
      styleGuidePath: z.string().optional().describe('Optional custom style guide (.md with optional YAML frontmatter, or .json) file path.'),
      styleConfigPath: z.string().optional().describe('Optional path to custom style rules JSON (defaults to <workspace>/.cross-swarm/style.json or ~/.gemini/cross-swarm/style.json).'),
      purifiedBy: z.string().optional().describe('Optional peer name that performed purification.'),
    },
  },
  async ({ swarmId, filePath, text, profile, styleGuidePath, styleConfigPath, purifiedBy }) => {
    try {
      if (!filePath && !text) return errText('style_check requires either filePath or text.');
      const resolvedId = swarmId ? store.resolveSwarmId(swarmId) : null;
      const sw = resolvedId ? store.getSwarm(resolvedId) : null;
      const effectiveProfile =
        profile ||
        (sw?.governance?.styleProfile && sw.governance.styleProfile !== 'none'
          ? sw.governance.styleProfile
          : 'academic-en');
      const effectiveGuide = styleGuidePath || sw?.governance?.styleGuidePath || null;

      const report = runStyleCheck({
        text: text || '',
        filePath: filePath || null,
        profile: effectiveProfile,
        styleGuidePath: effectiveGuide,
        styleConfigPath: styleConfigPath || null,
        workspace: sw?.workspace || null,
      });

      if (resolvedId) {
        const now = new Date().toISOString();
        store.updateStyleGate(resolvedId, {
          profile: report.profile,
          guidePath: report.styleGuidePath,
          status: report.passed ? 'pass' : 'needs_purification',
          lastCheckAt: now,
          targetFile: report.targetFile,
          score: report.score,
          summary: report.summary,
          issuesCount: report.issues.length,
          ...(purifiedBy ? { purifiedBy, purifiedAt: now } : {}),
        });
        store.postBoardMessage(resolvedId, {
          author: purifiedBy || sw?.coordinatorName || 'style-gate',
          authorType: 'gemini',
          kind: 'style',
          summary: report.summary,
          content: [
            report.summary,
            report.targetFile ? `Target: ${report.targetFile}` : '',
            report.issues.length
              ? '\n### Detected Style Issues\n' + report.issues.map((i) => `- [${i.severity.toUpperCase()}] ${i.detail}`).join('\n')
              : '\nAll deterministic prose hygiene checks passed cleanly.',
            !report.passed
              ? '\n### Next Step (Clean-Context Purification)\nRun a clean purification pass WITHOUT GPT audit debate history (feeding only the draft + immutable facts + style guide) to remove GPT-style hedging, parenthetical dumps, and long compound clauses, then re-run style_check.'
              : '',
          ]
            .filter(Boolean)
            .join('\n'),
        });
      }

      const lines = [
        report.summary,
        ...report.issues.map((i) => `  - [${i.severity.toUpperCase()}] ${i.code}: ${i.detail}`),
      ];
      if (!report.passed) {
        lines.push(
          'Action: Run a clean-context Style Purification pass (do not include GPT audit chat history; preserve all facts/numbers verbatim), then re-run style_check.',
        );
      }
      return okText(lines.join('\n'), report);
    } catch (e) {
      return errText(e.message);
    }
  },
);

// Deferred Notes (Anti-Nitpick Parking Lot) Tool
server.registerTool(
  'deferred_notes',
  {
    title: 'Manage Deferred Nitpick Notes',
    description:
      'List, record, resolve, or dismiss non-blocking P2/P3 details parked in the swarm Deferred Notes Parking Lot so audits converge cleanly without stalling.',
    inputSchema: {
      swarmId: z.string(),
      action: z.enum(['list', 'add', 'resolve', 'dismiss']),
      noteId: z.number().int().optional().describe('Required for resolve/dismiss.'),
      author: z.string().optional(),
      severity: z.enum(['P2', 'P3']).optional(),
      text: z.string().optional().describe('Required for add.'),
      targetWorker: z.string().optional(),
    },
  },
  async ({ swarmId, action, noteId, author = 'peer', severity = 'P3', text, targetWorker }) => {
    try {
      const swarm = store.getSwarm(swarmId);
      if (!swarm) return errText(`Swarm not found: ${swarmId}`);

      if (action === 'list') {
        const notes = swarm.deferredNotes || [];
        const lines = notes.length
          ? notes.map((n) => `- [#${n.id} ${n.severity} | ${n.status}] (${n.author}${n.targetWorker ? ` -> @${n.targetWorker}` : ''}): ${n.text}`)
          : ['No deferred notes recorded.'];
        return okText(lines.join('\n'), { notes });
      }
      if (action === 'add') {
        if (!text?.trim()) return errText('text is required for action="add".');
        const added = store.addDeferredNotes(swarmId, [{ author, severity, text, targetWorker }]);
        return okText(`Parked deferred ${severity} note #${added[0].id}: ${added[0].text}`, { note: added[0] });
      }
      if (!noteId) return errText(`noteId is required for action="${action}".`);
      const nextStatus = action === 'resolve' ? 'resolved' : 'dismissed';
      const updated = store.updateDeferredNote(swarmId, noteId, nextStatus);
      return okText(`Marked deferred note #${updated.id} as ${updated.status}.`, { note: updated });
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
      'Continue an existing worker in multi-round collaboration. For Codex workers, runs `codex exec resume <thread_id>` preserving full conversation memory and prompt cache.',
    inputSchema: {
      swarmId: z.string(),
      workerName: z.string(),
      message: z.string().describe('Follow-up prompt, rebuttal, review feedback, or status update.'),
      autoIncludeBoard: z.boolean().optional().describe('Include structured board updates (default true).'),
      model: z.string().optional().describe('Optional model override for this turn.'),
      reasoningEffort: z.enum(['low', 'medium', 'high', 'xhigh']).optional(),
      phase: z.string().optional().describe('Optional updated phase badge for this round.'),
      postKind: z.enum(['update', 'review', 'verdict']).optional(),
      geminiStatus: z.enum(['running', 'idle', 'waiting', 'stopped']).optional(),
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

      const unreadBanner = formatUnreadHumanBanner(swarmId);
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
          isStale: false,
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
        return okText(`${unreadBanner}Updated Gemini worker "${workerName}" on board (Round ${swarm.round}).`, {
          worker: store.getSwarm(swarmId).workers[workerName],
        });
      }

      if (worker.provider === 'manual') {
        const boardContext = autoIncludeBoard ? buildBoardContextText(swarmId, 8, 6000) : '';
        const manualMeta = store.exportManualBrief(swarmId, workerName, {
          role: worker.role,
          brief: message,
          boardContext,
        });
        store.upsertWorker(swarmId, workerName, {
          status: 'awaiting_human',
          manual: manualMeta,
          liveSummary: `Brief ready (Round ${manualMeta.round}) — awaiting user reply`,
        });
        return okText(
          `${unreadBanner}Exported Round ${manualMeta.round} manual brief for "${workerName}".\nBrief: ${manualMeta.briefPath}\nExpected reply: ${manualMeta.replyPath}`,
          { worker: store.getSwarm(swarmId).workers[workerName], manual: manualMeta },
        );
      }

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
        `${unreadBanner}Dispatched ${isResume ? `resumed thread ${worker.threadId}` : 'new turn'} for Codex worker "${workerName}" (Job ${job.jobId}, PID ${job.pid}).\nWait command: ${waitCmd}`,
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
      'Wait up to timeoutSec (max 110s) for running Codex worker(s) to finish without busy-polling. Also surfaces any unread Human Steering Notes immediately.',
    inputSchema: {
      swarmId: z.string(),
      workerNames: z.array(z.string()).optional(),
      mode: z.enum(['any', 'all']).optional(),
      timeoutSec: z.number().int().min(1).max(110).optional(),
    },
  },
  async ({ swarmId, workerNames, mode = 'all', timeoutSec = 45 }) => {
    try {
      const normalized = workerNames ? workerNames.map(sanitizeName) : null;
      const result = await runner.waitForWorkers(swarmId, normalized, { timeoutSec, mode });
      const swarm = store.getSwarm(swarmId);
      const unreadBanner = formatUnreadHumanBanner(swarmId);
      const lines = [
        ...(unreadBanner ? [unreadBanner.trim()] : []),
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
      return okText(lines.join('\n'), {
        ...result,
        details,
        unreadHumanCount: store.getUnreadHumanNotes(swarmId).length,
        waitCommand,
      });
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
      const swarm = store.getSwarm(swarmId);
      const name = swarm ? store.resolveWorkerAlias(swarm, workerName) : sanitizeName(workerName);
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

// 5. Worktree Diff / Hard-Gated Merge / Cleanup
server.registerTool(
  'worker_diff',
  {
    title: 'Inspect Worker Worktree Diff',
    description: 'Inspect git status, diff stat, territory compliance, worktree fingerprint, and unified diff of a worktree-isolated worker.',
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
      const name = store.resolveWorkerAlias(swarm, workerName);
      const w = swarm.workers[name];
      if (!w?.worktree?.worktreePath) {
        return errText(`Worker "${workerName}" does not have an isolated Git worktree.`);
      }
      const diff = getWorktreeDiff(w.worktree.worktreePath, w.worktree.baseCommit, {
        maxChars,
        ownedPaths: w.ownedPaths || null,
      });
      const text = [
        `Worktree diff for ${w.name} (${w.worktree.branch} vs ${w.worktree.baseCommit.slice(0, 8)} | fp:${diff.fingerprint}):`,
        `Changed items: ${diff.changedCount}`,
        ...(diff.territoryViolations?.length
          ? [`⚠️ TERRITORY VIOLATIONS (outside ${w.ownedPaths.join(', ')}): ${diff.territoryViolations.join(', ')}`]
          : []),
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
    title: 'Merge Worker Worktree (Hard-Gated)',
    description:
      'Safely merge or patch-apply a worktree worker’s changes back into the main workspace. Enforces ownedPaths territory locks, mandatory dryRun=true before apply, auditor BLOCK veto, and strictGate (independent auditor PASS or human approval in dashboard).',
    inputSchema: {
      swarmId: z.string(),
      workerName: z.string(),
      strategy: z.enum(['patch', 'merge']).optional(),
      dryRun: z.boolean().optional().describe('Check cleanly without modifying main workspace (default true).'),
      cleanup: z.boolean().optional().describe('Remove worktree and temp branch after successful non-dryRun apply (default false).'),
    },
  },
  async ({ swarmId, workerName, strategy = 'patch', dryRun = true, cleanup = false }) => {
    try {
      const swarm = store.getSwarm(swarmId);
      if (!swarm) return errText(`Swarm not found: ${swarmId}`);
      const name = store.resolveWorkerAlias(swarm, workerName);
      const w = swarm.workers[name];
      if (!w?.worktree?.worktreePath) {
        return errText(`Worker "${workerName}" does not have a worktree.`);
      }

      const gov = {
        requireDryRunBeforeMerge: true,
        strictGate: false,
        ...(swarm.governance || {}),
      };
      const currentFp = computeWorktreeFingerprint(w.worktree.worktreePath, w.worktree.baseCommit);
      const gate = w.mergeGate || {};

      // Enforce Hard Gates BEFORE applying non-dryRun changes
      if (!dryRun) {
        if (gov.requireDryRunBeforeMerge) {
          const dryOk =
            gate.lastDryRun?.ok === true &&
            gate.lastDryRun?.fingerprint === currentFp &&
            gate.lastDryRun?.strategy === strategy;
          if (!dryOk) {
            return errText(
              `Merge Gate BLOCKED: run worker_merge(workerName="${name}", strategy="${strategy}", dryRun=true) against the current worktree state (fp:${currentFp}) before applying.`,
            );
          }
        }

        const humanApproved = gate.humanApprovedFingerprint === currentFp;
        const auditPassed =
          (gate.auditVerdict === 'pass' || gate.auditVerdict === 'pass_with_notes') &&
          gate.auditFingerprint === currentFp &&
          gate.auditReviewer &&
          gate.auditReviewer !== name;
        const auditBlocked = gate.auditVerdict === 'block' && gate.auditFingerprint === currentFp;

        if (auditBlocked && !humanApproved) {
          return errText(
            `Merge Gate VETOED by independent auditor "${gate.auditReviewer}" (fp:${currentFp}): ${gate.auditSummary || 'BLOCK verdict'}. Resolve P0/P1 blockers and get a new gate_review(verdict="pass"|"pass_with_notes"), or have the user click "Approve Merge" in the Cross-Swarm dashboard.`,
          );
        }

        if (gov.strictGate && !auditPassed && !humanApproved) {
          return errText(
            `Strict Merge Gate BLOCKED for "${name}" (fp:${currentFp}): requires either an independent gate_review(verdict="pass"|"pass_with_notes") OR the user clicking "Approve Merge" in the Cross-Swarm dashboard.`,
          );
        }
      }

      const res = mergeWorkerWorktree({
        workspace: swarm.workspace,
        worktreePath: w.worktree.worktreePath,
        branch: w.worktree.branch,
        baseCommit: w.worktree.baseCommit,
        workerName: name,
        ownedPaths: w.ownedPaths || null,
        strategy,
        dryRun,
        cleanup,
      });

      if (dryRun) {
        const nextGate = {
          ...gate,
          lastDryRun: {
            ok: Boolean(res.ok),
            fingerprint: res.fingerprint || currentFp,
            strategy,
            ts: new Date().toISOString(),
            error: res.ok ? null : res.error || 'failed',
          },
        };
        store.upsertWorker(swarmId, name, { mergeGate: nextGate });
        store.appendWorkerEvent(swarmId, name, {
          type: res.ok ? 'merge.dryrun_ok' : 'merge.dryrun_fail',
          label: res.ok ? `Dry-run PASS (${strategy})` : `Dry-run FAIL (${strategy})`,
          detail: res.ok ? `fp:${res.fingerprint || currentFp} · ${res.changedFiles?.length || 0} file(s)` : res.error || '',
        });
        if (!res.ok) return errText(res.error || 'Dry-run failed');
        return okText(res.message, res);
      }

      if (!res.ok) {
        return errText(res.error || 'Merge failed');
      }

      store.postBoardMessage(swarmId, {
        author: swarm.coordinatorName || 'coordinator',
        authorType: 'gemini',
        kind: 'decision',
        pinned: true,
        summary: `Merged worktree changes from ${name} (${strategy}, fp:${currentFp})`,
        content: res.message,
      });
      store.upsertWorker(swarmId, name, {
        mergeGate: { ...gate, mergedAt: new Date().toISOString(), mergedFingerprint: currentFp },
        ...(cleanup ? { worktree: { ...w.worktree, cleanedUp: true } } : {}),
      });
      return okText(res.message, res);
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
      const name = store.resolveWorkerAlias(swarm, workerName);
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
      'Post a message, pinned interface contract (kind="contract"), Gemini subagent result, synthesis, or verdict onto the shared message board. Long messages are automatically archived to full Markdown files so no worker suffers blind truncation.',
    inputSchema: {
      swarmId: z.string(),
      author: z.string().describe('Author name (e.g. "neon-coordinator", "r1-domain", "human").'),
      authorType: z.enum(['gemini', 'codex', 'manual', 'human', 'system']).optional(),
      to: z.string().optional().describe('Optional target worker name (@mention).'),
      mentions: z.array(z.string()).optional().describe('Optional list of @mentioned peer names.'),
      kind: z
        .enum(['goal', 'contract', 'brief', 'update', 'review', 'verdict', 'decision', 'challenge', 'question', 'defer', 'style', 'human', 'error'])
        .optional(),
      pinned: z.boolean().optional().describe('Pin this message so it is never evicted from shared board context (auto-true for goal/contract/decision).'),
      summary: z.string().optional(),
      content: z.string(),
      artifacts: z.array(z.string()).optional(),
      markWorkerIdle: z.boolean().optional().describe('If author is a registered gemini worker, mark it idle and record turn duration.'),
    },
  },
  async ({ swarmId, author, authorType = 'gemini', to, mentions = [], kind = 'update', pinned = false, summary, content, artifacts, markWorkerIdle }) => {
    try {
      const swarmBefore = store.getSwarm(swarmId);
      const resolvedWorkerName = swarmBefore ? store.resolveWorkerAlias(swarmBefore, author) : null;
      const msg = store.postBoardMessage(swarmId, {
        author: resolvedWorkerName && swarmBefore?.workers?.[resolvedWorkerName] ? resolvedWorkerName : author,
        authorType,
        to,
        mentions,
        kind,
        pinned,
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
          isStale: false,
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
      return okText(
        `Posted message #${msg.id} to swarm ${swarmId}${msg.pinned ? ' [PINNED]' : ''}${msg.fullPath ? ` (archived: ${msg.fullPath})` : ''}.`,
        { message: msg },
      );
    } catch (e) {
      return errText(e.message);
    }
  },
);

server.registerTool(
  'board_read',
  {
    title: 'Read Shared Board',
    description: 'Read messages from the shared message board (supports sinceId pagination, author filter, and automatically acknowledges unread human notes returned).',
    inputSchema: {
      swarmId: z.string(),
      sinceId: z.number().int().min(0).optional(),
      limit: z.number().int().min(1).max(100).optional(),
      author: z.string().optional(),
    },
  },
  async ({ swarmId, sinceId = 0, limit = 20, author }) => {
    try {
      const unreadBanner = formatUnreadHumanBanner(swarmId);
      const msgs = store.readBoard(swarmId, { sinceId, limit, author });
      if (!msgs.length) return okText(unreadBanner || 'No matching messages on the board.', { messages: [] });
      const humanIds = msgs.filter((m) => m.authorType === 'human' || m.kind === 'human').map((m) => m.id);
      if (humanIds.length) {
        store.acknowledgeHumanNotes(swarmId, Math.max(...humanIds));
      }
      const text = [
        ...(unreadBanner ? [unreadBanner.trim()] : []),
        ...msgs.map(
          (m) =>
            `=== #${m.id} | R${m.round} | ${m.author} (${m.authorType}/${m.kind})${m.pinned ? ' [PINNED]' : ''}${m.to ? ` -> @${m.to}` : ''} | ${m.ts}${m.fullPath ? ` | file=${m.fullPath}` : ''} ===\n${m.content}`,
        ),
      ].join('\n\n');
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
      content: z.string().optional(),
      fromFile: z.string().optional(),
      summary: z.string().optional(),
    },
  },
  async ({ swarmId, workerName, content, fromFile, summary }) => {
    try {
      const swarm = store.getSwarm(swarmId);
      const name = swarm ? store.resolveWorkerAlias(swarm, workerName) : sanitizeName(workerName);
      const res = store.submitManualReply(swarmId, name, { content, fromFile, summary });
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
    description: 'Fetch live Cross-Swarm dual-fleet dashboard snapshot (supports sinceVersion delta skip).',
    inputSchema: {
      swarmId: z.string().optional(),
      sinceVersion: z.number().int().optional(),
    },
    _meta: APP_ONLY,
  },
  async ({ swarmId, sinceVersion } = {}) => {
    try {
      const snap = await buildDashboardSnapshot(swarmId || null, null, {
        sinceVersion: sinceVersion !== undefined ? sinceVersion : null,
      });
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
      const swarm = store.getSwarm(swarmId);
      const name = swarm ? store.resolveWorkerAlias(swarm, workerName) : sanitizeName(workerName);
      const res = runner.stopWorker(swarmId, name);
      return okText('ok', res);
    } catch (e) {
      return errText(e.message);
    }
  },
);

server.registerTool(
  'app_set_worker_status',
  {
    title: 'Dashboard Update Worker Status',
    description: 'Allow user to mark a stale or lingering Gemini worker idle/stopped in 1 click.',
    inputSchema: {
      swarmId: z.string(),
      workerName: z.string(),
      status: z.enum(['idle', 'stopped']),
    },
    _meta: APP_ONLY,
  },
  async ({ swarmId, workerName, status }) => {
    try {
      const swarm = store.getSwarm(swarmId);
      if (!swarm) return errText(`Swarm not found: ${swarmId}`);
      const name = store.resolveWorkerAlias(swarm, workerName);
      if (!swarm.workers?.[name]) {
        return errText(`Worker "${name}" not found in swarm ${swarmId}.`);
      }
      const updated = store.upsertWorker(swarmId, name, {
        status,
        isStale: false,
        turnStartedAt: null,
        liveSummary: status === 'idle' ? 'Marked idle by user' : 'Marked stopped by user',
      });
      store.appendWorkerEvent(swarmId, name, {
        type: 'human.status_override',
        label: `User marked ${status}`,
        detail: 'Dashboard quick action',
      });
      return okText('ok', { worker: updated });
    } catch (e) {
      return errText(e.message);
    }
  },
);

server.registerTool(
  'app_approve_merge',
  {
    title: 'Dashboard Human Merge Gate Approval',
    description: 'Human Boss approves or revokes merge gate for a worktree worker bound to its current diff fingerprint.',
    inputSchema: {
      swarmId: z.string(),
      workerName: z.string(),
      approved: z.boolean(),
    },
    _meta: APP_ONLY,
  },
  async ({ swarmId, workerName, approved }) => {
    try {
      const swarm = store.getSwarm(swarmId);
      if (!swarm) return errText(`Swarm not found: ${swarmId}`);
      const name = store.resolveWorkerAlias(swarm, workerName);
      const w = swarm.workers[name];
      if (!w?.worktree?.worktreePath) return errText('No worktree for this worker.');
      const fp = computeWorktreeFingerprint(w.worktree.worktreePath, w.worktree.baseCommit);
      const nextGate = {
        ...(w.mergeGate || {}),
        humanApprovedFingerprint: approved ? fp : null,
        humanApprovedAt: approved ? new Date().toISOString() : null,
      };
      store.upsertWorker(swarmId, name, { mergeGate: nextGate });
      store.appendWorkerEvent(swarmId, name, {
        type: approved ? 'gate.human_approved' : 'gate.human_revoked',
        label: approved ? 'Human approved merge' : 'Human revoked merge',
        detail: `fp:${fp}`,
      });
      store.postBoardMessage(swarmId, {
        author: 'human',
        authorType: 'human',
        to: name,
        kind: 'decision',
        summary: approved ? `Human APPROVED merge for @${name} (fp:${fp})` : `Human REVOKED merge approval for @${name}`,
        content: approved
          ? `Approved worktree merge for "${name}" at fingerprint ${fp}.`
          : `Revoked merge approval for "${name}".`,
      });
      return okText('ok', { mergeGate: nextGate, fingerprint: fp });
    } catch (e) {
      return errText(e.message);
    }
  },
);

server.registerTool(
  'app_set_governance',
  {
    title: 'Dashboard Toggle Governance Gate',
    description: 'Toggle strictGate, convergence limits, auto-routing, or Style Gate profile from the dashboard.',
    inputSchema: {
      swarmId: z.string(),
      strictGate: z.boolean().optional(),
      requireDryRunBeforeMerge: z.boolean().optional(),
      maxBlockRounds: z.number().int().min(1).max(6).optional(),
      maxAutoHops: z.number().int().min(0).max(6).optional(),
      autoRouteMentions: z.boolean().optional(),
      styleProfile: z.enum(['none', 'academic-en', 'concise-cn', 'custom']).optional(),
      styleGuidePath: z.string().optional(),
    },
    _meta: APP_ONLY,
  },
  async ({ swarmId, strictGate, requireDryRunBeforeMerge, maxBlockRounds, maxAutoHops, autoRouteMentions, styleProfile, styleGuidePath }) => {
    try {
      const patch = {};
      if (strictGate !== undefined) patch.strictGate = strictGate;
      if (requireDryRunBeforeMerge !== undefined) patch.requireDryRunBeforeMerge = requireDryRunBeforeMerge;
      if (maxBlockRounds !== undefined) patch.maxBlockRounds = maxBlockRounds;
      if (maxAutoHops !== undefined) patch.maxAutoHops = maxAutoHops;
      if (autoRouteMentions !== undefined) patch.autoRouteMentions = autoRouteMentions;
      if (styleProfile !== undefined) patch.styleProfile = styleProfile;
      if (styleGuidePath !== undefined) patch.styleGuidePath = styleGuidePath;
      const gov = store.setGovernance(swarmId, patch);
      return okText('ok', { governance: gov });
    } catch (e) {
      return errText(e.message);
    }
  },
);

server.registerTool(
  'app_update_deferred_note',
  {
    title: 'Dashboard Update Deferred Note',
    description: 'Resolve, dismiss, or reopen a deferred P2/P3 nitpick note from the dashboard.',
    inputSchema: {
      swarmId: z.string(),
      noteId: z.number().int(),
      status: z.enum(['open', 'resolved', 'dismissed']),
    },
    _meta: APP_ONLY,
  },
  async ({ swarmId, noteId, status }) => {
    try {
      const note = store.updateDeferredNote(swarmId, noteId, status);
      return okText('ok', { note });
    } catch (e) {
      return errText(e.message);
    }
  },
);

server.registerTool(
  'app_get_diff',
  {
    title: 'Dashboard Worktree Diff',
    description: 'Load unified worktree diff + territory violation audit for dashboard.',
    inputSchema: {
      swarmId: z.string(),
      workerName: z.string(),
    },
    _meta: APP_ONLY,
  },
  async ({ swarmId, workerName }) => {
    try {
      const swarm = store.getSwarm(swarmId);
      const name = swarm ? store.resolveWorkerAlias(swarm, workerName) : sanitizeName(workerName);
      const w = swarm?.workers?.[name];
      if (!w?.worktree?.worktreePath) return errText('No worktree for this worker.');
      const diff = getWorktreeDiff(w.worktree.worktreePath, w.worktree.baseCommit, {
        maxChars: 60000,
        ownedPaths: w.ownedPaths || null,
      });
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
      const swarm = store.getSwarm(swarmId);
      const name = swarm ? store.resolveWorkerAlias(swarm, workerName) : sanitizeName(workerName);
      const res = store.submitManualReply(swarmId, name, { content });
      return okText('ok', { messageId: res.msg.id, usedPath: res.usedPath });
    } catch (e) {
      return errText(e.message);
    }
  },
);

server.registerTool(
  'app_delete_swarm',
  {
    title: 'Dashboard Delete Swarm Session',
    description:
      'Permanently delete a completed or unneeded swarm session from Cross-Swarm plugin storage (stops running Codex jobs and prunes temporary worktrees cleanly without touching project workspace files).',
    inputSchema: {
      swarmId: z.string(),
    },
    _meta: APP_ONLY,
  },
  async ({ swarmId }) => {
    try {
      const id = String(swarmId || '').trim();
      if (!id || id.includes('..') || id.includes('/') || id.includes('\\') || !/^[a-z0-9._-]+$/i.test(id)) {
        return errText(`Invalid swarmId: ${swarmId}`);
      }
      const swarm = store.getSwarm(id);
      if (!swarm) {
        return errText(`Swarm not found: ${id}`);
      }

      // Stop any running Codex processes belonging to this swarm first
      for (const w of Object.values(swarm.workers || {})) {
        if (w.provider === 'codex' && w.status === 'running') {
          try {
            runner.stopWorker(id, w.name);
          } catch {
            // non-fatal during cleanup
          }
        }
        if (w.worktree?.worktreePath && !w.worktree?.cleanedUp) {
          try {
            removeWorkerWorktree({
              workspace: swarm.workspace,
              worktreePath: w.worktree.worktreePath,
              branch: w.worktree.branch,
              deleteBranch: true,
            });
          } catch {
            // non-fatal if target workspace moved or deleted
          }
        }
      }

      store.deleteSwarm(id);
      const remaining = store.listSwarms(40);
      return okText('ok', {
        deletedId: id,
        title: swarm.title,
        nextSwarmId: remaining[0]?.id || null,
        remainingCount: remaining.length,
      });
    } catch (e) {
      return errText(e.message);
    }
  },
);

server.registerTool(
  'app_set_preferences',
  {
    title: 'Dashboard UI Preferences',
    description: 'Persist Cross-Swarm dashboard UI preferences (such as interface language en / zh-CN) across reloads.',
    inputSchema: {
      lang: z.enum(['en', 'zh-CN']).optional(),
    },
    _meta: APP_ONLY,
  },
  async ({ lang } = {}) => {
    try {
      const preferences = store.setPreferences({ lang });
      return okText('ok', { preferences });
    } catch (e) {
      return errText(e.message);
    }
  },
);

server.registerTool(
  'app_post_human_note',
  {
    title: 'Dashboard Human Note',
    description: 'Post a human steering note from the dashboard (auto-injected on next model invocation via PreInvocation hook).',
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
