#!/usr/bin/env node
/**
 * Ultra-fast (<15ms) Antigravity Lifecycle Hook for Cross-Swarm v0.3.0.
 *
 * 1. PostToolUse (invoke_subagent | swarm): Auto-mirrors Gemini subagent / native swarm
 *    activity onto the active Cross-Swarm dashboard with zero manual check-in token tax.
 * 2. PreInvocation: Injects any unread Human Steering Notes posted on the dashboard
 *    directly into Gemini's next model invocation (exactly once per note).
 * 3. Stop: Cleans up running coordinator status when a turn ends to prevent zombie cards.
 *
 * Always fails open (outputs `{}` and exits 0) so it never blocks normal agent work.
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { SwarmStore, sanitizeName, inferEffortFromModel } from '../src/store.mjs';

const ACTIVE_WINDOW_MS = 6 * 60 * 60 * 1000; // Only attach to active swarms updated in last 6h

function emit(obj) {
  process.stdout.write(`${JSON.stringify(obj || {})}\n`);
}

function readStdin() {
  try {
    return fs.readFileSync(0, 'utf8');
  } catch {
    return '';
  }
}

function normPath(p) {
  if (!p) return '';
  try {
    return path.resolve(String(p)).replace(/\\/g, '/').toLowerCase();
  } catch {
    return String(p).replace(/\\/g, '/').toLowerCase();
  }
}

function findMatchingActiveSwarm(store, payload) {
  const swarms = store.listSwarms(12);
  if (!swarms.length) return null;

  const now = Date.now();
  const convId = payload.conversationId || '';
  const candidateDirs = new Set(
    [payload.cwd, ...(Array.isArray(payload.workspacePaths) ? payload.workspacePaths : [])]
      .filter(Boolean)
      .map(normPath),
  );

  for (const s of swarms) {
    if (s.status !== 'active') continue;
    const updatedMs = Date.parse(s.updatedAt || s.createdAt || '');
    if (!Number.isFinite(updatedMs) || now - updatedMs > ACTIVE_WINDOW_MS) continue;
    if (convId && s.coordinatorConversationId && s.coordinatorConversationId === convId) {
      return s;
    }
    const swWs = normPath(s.workspace);
    if (swWs && candidateDirs.has(swWs)) {
      return s;
    }
  }
  return null;
}

function extractConversationIdFromPayload(payload) {
  const candidates = [
    payload?.toolResponse,
    payload?.toolResult,
    payload?.result,
    payload?.output,
    payload?.toolCall?.result,
    payload?.toolCall?.output,
  ];
  for (const c of candidates) {
    if (!c) continue;
    if (typeof c === 'object') {
      if (typeof c.conversationId === 'string' && c.conversationId) return c.conversationId;
      try {
        const text = JSON.stringify(c);
        const m = text.match(/"conversationId"\s*:\s*"([0-9a-f-]{8,64})"/i);
        if (m) return m[1];
      } catch {
        // ignore unserializable object
      }
    } else if (typeof c === 'string') {
      const m = c.match(/"conversationId"\s*:\s*"([0-9a-f-]{8,64})"/i);
      if (m) return m[1];
    }
  }
  return null;
}

function handlePostToolUse(store, swarm, payload) {
  const tc = payload.toolCall || {};
  const toolName = String(tc.name || '').toLowerCase();
  const args = tc.args && typeof tc.args === 'object' ? tc.args : {};
  const now = new Date().toISOString();

  // Do not attach unrelated later subagents to a swarm whose coordinator already completed
  const coord = swarm.workers?.[swarm.coordinatorName || 'neon-coordinator'];
  const anyCodexRunning = Object.values(swarm.workers || {}).some(
    (w) => w.provider === 'codex' && w.status === 'running',
  );
  if (coord?.status === 'completed' && !anyCodexRunning) {
    return;
  }

  if (toolName === 'invoke_subagent') {
    const role = String(args.Role || args.role || args.TypeName || 'Gemini Subagent').trim();
    const rawModel = String(args.Model || args.model || payload.modelName || 'Gemini Subagent').trim();
    const displayModel = rawModel === 'inherit' ? 'Gemini Neon (Inherit)' : rawModel;
    const workerName = sanitizeName(`sub-${role}`);
    const subConvId = extractConversationIdFromPayload(payload);

    // Skip if already explicitly registered under a matching role
    const existingByRole = Object.values(swarm.workers || {}).find(
      (w) => w.provider === 'gemini' && !w.isCoordinator && String(w.role || '').toLowerCase() === role.toLowerCase(),
    );
    const targetName = existingByRole ? existingByRole.name : workerName;

    store.upsertWorker(swarm.id, targetName, {
      provider: 'gemini',
      autoTrackedByHook: !existingByRole,
      role,
      mode: 'subagent',
      model: existingByRole?.model || displayModel,
      reasoningEffort: inferEffortFromModel(existingByRole?.model || displayModel, existingByRole?.reasoningEffort || null),
      phase: existingByRole?.phase || 'Subagent Active',
      conversationId: subConvId || existingByRole?.conversationId || null,
      status: payload.error ? 'error' : 'running',
      turnStartedAt: now,
      lastEventAt: now,
      liveSummary: payload.error
        ? `Subagent launch error: ${String(payload.error).slice(0, 120)}`
        : String(args.Prompt || role).replace(/\s+/g, ' ').slice(0, 120),
      createdAt: existingByRole?.createdAt || now,
    });
    store.appendWorkerEvent(swarm.id, targetName, {
      type: 'hook.subagent_invoked',
      label: 'Auto-tracked subagent',
      detail: `${displayModel} · ${role}`,
    });
  } else if (toolName === 'swarm' && args.action === 'add' && args.name) {
    const wName = sanitizeName(args.name);
    const displayModel = String(args.model || payload.modelName || 'Gemini Swarm Worker');
    store.upsertWorker(swarm.id, wName, {
      provider: 'gemini',
      autoTrackedByHook: true,
      role: 'Native Swarm Worker',
      mode: args.workspace || 'inherit',
      model: displayModel,
      reasoningEffort: inferEffortFromModel(displayModel, null),
      phase: 'Native Swarm',
      status: 'running',
      turnStartedAt: now,
      lastEventAt: now,
      liveSummary: String(args.brief || 'Native swarm task').replace(/\s+/g, ' ').slice(0, 120),
      createdAt: swarm.workers?.[wName]?.createdAt || now,
    });
    store.appendWorkerEvent(swarm.id, wName, {
      type: 'hook.native_swarm_add',
      label: 'Native swarm spawned',
      detail: `${displayModel} · ${args.workspace || 'inherit'}`,
    });
  }
}

function handlePreInvocation(store, swarm) {
  const coord = swarm.coordinatorName || 'neon-coordinator';
  const unreadHuman = store.getUnreadHumanNotes(swarm.id);
  const unreadPeer = store.getUnreadPeerFeedback(swarm.id, coord);
  if (!unreadHuman.length && !unreadPeer.length) return {};

  const blocks = [];

  if (unreadHuman.length) {
    const maxHumanId = Math.max(...unreadHuman.map((m) => Number(m.id) || 0));
    store.acknowledgeHumanNotes(swarm.id, maxHumanId);
    if (swarm.workers?.[coord]) {
      store.appendWorkerEvent(swarm.id, coord, {
        type: 'hook.human_injected',
        label: `Received ${unreadHuman.length} human note(s)`,
        detail: unreadHuman.map((m) => `#${m.id}: ${m.summary}`).join(' | ').slice(0, 180),
      });
    }
    const hLines = unreadHuman.map((m) => `- [Board #${m.id} @ ${m.ts}]: ${m.content.slice(0, 1200)}`);
    blocks.push(
      `[Cross-Swarm Live Human Steering Note — Swarm ${swarm.id} (${swarm.title})]`,
      'The user just posted steering guidance on the Cross-Swarm dashboard. Prioritize this immediately before continuing:',
      ...hLines,
    );
  }

  if (unreadPeer.length) {
    const maxPeerId = Math.max(...unreadPeer.map((m) => Number(m.id) || 0));
    store.ackPeerFeedback(swarm.id, coord, maxPeerId);
    if (swarm.workers?.[coord]) {
      store.appendWorkerEvent(swarm.id, coord, {
        type: 'hook.peer_feedback',
        label: `Peer feedback (${unreadPeer.length})`,
        detail: unreadPeer.map((m) => `@${m.author} (${m.kind}): ${m.summary}`).join(' | ').slice(0, 180),
      });
    }
    const pLines = unreadPeer.map(
      (m) =>
        `- [Board #${m.id} from @${m.author} (${m.authorType}/${m.kind})${m.fullPath ? ` | file=${m.fullPath}` : ''}]: ${m.content.slice(0, 800)}`,
    );
    blocks.push(
      '',
      `[Cross-Swarm Direct Peer Feedback — Swarm ${swarm.id}]`,
      'Peer agents posted direct @mentions, challenges, or questions on the shared board. Address them directly (do not silently ignore peer feedback; park P2/P3 nitpicks in deferred_notes rather than stalling):',
      ...pLines,
    );
  }

  return {
    injectSteps: [
      {
        systemMessage: {
          systemMessage: blocks.join('\n').trim(),
        },
      },
    ],
    terminationBehavior: '',
  };
}

function handleStop(store, swarm) {
  const coordName = swarm.coordinatorName || 'neon-coordinator';
  const coord = swarm.workers?.[coordName];
  if (!coord || coord.status !== 'running') return;

  const anyWorkerRunning = Object.values(swarm.workers || {}).some(
    (w) => w.name !== coordName && w.status === 'running',
  );
  const nextStatus = anyWorkerRunning ? 'waiting' : 'idle';
  store.upsertWorker(swarm.id, coordName, {
    status: nextStatus,
    phase: anyWorkerRunning ? 'Awaiting Workers' : coord.phase || 'Idle',
    turnStartedAt: null,
    lastEventAt: new Date().toISOString(),
  });
}

function main() {
  const raw = readStdin();
  if (!raw.trim()) {
    emit({});
    return;
  }
  const payload = JSON.parse(raw);
  const dataDir =
    process.env.PLUGIN_DATA ||
    process.env.CROSS_SWARM_DATA_DIR ||
    path.join(os.homedir(), '.cross-swarm', 'data');

  if (!fs.existsSync(path.join(dataDir, 'swarms'))) {
    emit({});
    return;
  }

  const store = new SwarmStore(dataDir);
  const swarm = findMatchingActiveSwarm(store, payload);
  if (!swarm) {
    emit({});
    return;
  }

  // Bind conversationId lazily if missing
  if (payload.conversationId && !swarm.coordinatorConversationId) {
    swarm.coordinatorConversationId = payload.conversationId;
    const coord = swarm.workers?.[swarm.coordinatorName || 'neon-coordinator'];
    if (coord && !coord.conversationId) coord.conversationId = payload.conversationId;
    store.saveSwarm(swarm);
  }

  const ev = payload.hookEventName || '';
  if (ev === 'PostToolUse') {
    handlePostToolUse(store, swarm, payload);
    emit({});
    return;
  }
  if (ev === 'PreInvocation') {
    emit(handlePreInvocation(store, swarm));
    return;
  }
  if (ev === 'Stop') {
    handleStop(store, swarm);
    emit({});
    return;
  }
  emit({});
}

try {
  main();
} catch {
  emit({});
}
