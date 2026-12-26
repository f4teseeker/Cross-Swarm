import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';

function ensureDir(dir) {
  fs.mkdirSync(dir, { recursive: true });
}

function atomicWriteJson(filePath, obj) {
  ensureDir(path.dirname(filePath));
  const tmp = `${filePath}.${process.pid}.${Date.now()}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(obj, null, 2), 'utf8');
  fs.renameSync(tmp, filePath);
}

function appendJsonLine(filePath, obj) {
  ensureDir(path.dirname(filePath));
  fs.appendFileSync(filePath, `${JSON.stringify(obj)}\n`, 'utf8');
}

function readJsonLines(filePath) {
  if (!fs.existsSync(filePath)) return [];
  const raw = fs.readFileSync(filePath, 'utf8');
  const out = [];
  for (const line of raw.split(/\r?\n/)) {
    if (!line.trim()) continue;
    try {
      out.push(JSON.parse(line));
    } catch {
      // ignore malformed trailing line
    }
  }
  return out;
}

export function sanitizeName(name) {
  const cleaned = String(name || '')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9_-]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 32);
  if (!cleaned) {
    throw new Error('Worker name must contain letters or digits.');
  }
  return cleaned;
}

export function inferEffortFromModel(model, explicitEffort = null) {
  if (explicitEffort) return explicitEffort;
  const m = String(model || '').toLowerCase();
  if (m.includes('xhigh')) return 'xhigh';
  if (m.includes('high')) return 'high';
  if (m.includes('medium')) return 'medium';
  if (m.includes('low')) return 'low';
  return null;
}

function ensureGitExclude(workspace) {
  if (!workspace) return;
  const excludePath = path.join(workspace, '.git', 'info', 'exclude');
  try {
    if (!fs.existsSync(excludePath)) return;
    const current = fs.readFileSync(excludePath, 'utf8');
    if (!current.split(/\r?\n/).some((l) => l.trim() === '.cross-swarm/')) {
      const sep = current.endsWith('\n') || current.length === 0 ? '' : '\n';
      fs.appendFileSync(excludePath, `${sep}.cross-swarm/\n`, 'utf8');
    }
  } catch {
    // non-fatal
  }
}

export class SwarmStore {
  constructor(dataDir) {
    this.dataDir = path.resolve(dataDir);
    this.swarmsDir = path.join(this.dataDir, 'swarms');
    this.worktreesDir = path.join(this.dataDir, 'worktrees');
    ensureDir(this.swarmsDir);
    ensureDir(this.worktreesDir);
  }

  swarmDir(swarmId) {
    return path.join(this.swarmsDir, swarmId);
  }

  swarmFile(swarmId) {
    return path.join(this.swarmDir(swarmId), 'swarm.json');
  }

  boardFile(swarmId) {
    return path.join(this.swarmDir(swarmId), 'board.jsonl');
  }

  eventsFile(swarmId, workerName) {
    return path.join(this.swarmDir(swarmId), 'events', `${workerName}.jsonl`);
  }

  runsDir(swarmId) {
    const d = path.join(this.swarmDir(swarmId), 'runs');
    ensureDir(d);
    return d;
  }

  manualDir(swarmId) {
    const d = path.join(this.swarmDir(swarmId), 'manual');
    ensureDir(d);
    return d;
  }

  createSwarm({
    title,
    goal,
    workspace,
    maxRounds = 4,
    maxConcurrentCodex = 2,
    mirrorManualToWorkspace = true,
    coordinatorName = 'neon-coordinator',
    coordinatorModel = 'Gemini Neon (XHigh)',
    coordinatorRole = 'Lead Coordinator & Synthesizer',
    coordinatorConversationId = null,
  }) {
    const now = new Date().toISOString();
    const id = `sw-${now.slice(0, 10).replace(/-/g, '')}-${crypto.randomBytes(3).toString('hex')}`;
    const safeCoordName = sanitizeName(coordinatorName || 'neon-coordinator');
    const coordConvId = coordinatorConversationId || process.env.ANTIGRAVITY_CONVERSATION_ID || null;
    const coordEffort = inferEffortFromModel(coordinatorModel, null);

    const swarm = {
      id,
      title: title || 'Cross-Agent Swarm',
      goal: goal || '',
      workspace: workspace ? path.resolve(workspace) : process.cwd(),
      status: 'active',
      maxRounds: Math.max(1, Math.min(20, Number(maxRounds) || 4)),
      maxConcurrentCodex: Math.max(1, Math.min(4, Number(maxConcurrentCodex) || 2)),
      mirrorManualToWorkspace: Boolean(mirrorManualToWorkspace),
      round: 1,
      nextMessageId: 1,
      createdAt: now,
      updatedAt: now,
      coordinatorName: safeCoordName,
      coordinatorConversationId: coordConvId,
      workers: {
        [safeCoordName]: {
          name: safeCoordName,
          provider: 'gemini',
          isCoordinator: true,
          role: coordinatorRole || 'Lead Coordinator & Synthesizer',
          mode: 'orchestrator',
          model: coordinatorModel || 'Gemini Neon (XHigh)',
          reasoningEffort: coordEffort,
          phase: 'Orchestrating',
          progress: null,
          conversationId: coordConvId,
          cwd: workspace ? path.resolve(workspace) : process.cwd(),
          status: 'running',
          turnsCompleted: 0,
          toolCalls: 0,
          turnStartedAt: now,
          lastEventAt: now,
          liveSummary: goal ? `Leading: ${String(goal).slice(0, 110)}` : 'Coordinating dual-fleet swarm',
          createdAt: now,
          updatedAt: now,
        },
      },
      jobs: {},
    };
    atomicWriteJson(this.swarmFile(id), swarm);
    this.appendWorkerEvent(id, safeCoordName, {
      type: 'gemini.coordinator_init',
      label: 'Coordinator online',
      detail: `${swarm.workers[safeCoordName].model} · ${swarm.title}`,
    });
    if (swarm.goal) {
      this.postBoardMessage(id, {
        author: safeCoordName,
        authorType: 'gemini',
        kind: 'goal',
        summary: `Swarm goal: ${swarm.title}`,
        content: swarm.goal,
      });
    }
    return this.getSwarm(id);
  }

  getSwarm(swarmId) {
    const file = this.swarmFile(swarmId);
    if (!fs.existsSync(file)) return null;
    try {
      return JSON.parse(fs.readFileSync(file, 'utf8'));
    } catch {
      return null;
    }
  }

  saveSwarm(swarm) {
    swarm.updatedAt = new Date().toISOString();
    atomicWriteJson(this.swarmFile(swarm.id), swarm);
    return swarm;
  }

  listSwarms(limit = 20) {
    ensureDir(this.swarmsDir);
    const dirs = fs.readdirSync(this.swarmsDir, { withFileTypes: true }).filter((d) => d.isDirectory());
    const swarms = [];
    for (const d of dirs) {
      const s = this.getSwarm(d.name);
      if (s) swarms.push(s);
    }
    swarms.sort((a, b) => String(b.updatedAt).localeCompare(String(a.updatedAt)));
    return swarms.slice(0, limit);
  }

  resolveSwarmId(swarmId, workspace = null) {
    if (swarmId) {
      const s = this.getSwarm(swarmId);
      if (!s) throw new Error(`Swarm not found: ${swarmId}`);
      return s.id;
    }
    const all = this.listSwarms(30);
    if (workspace) {
      const norm = path.resolve(workspace).toLowerCase();
      const match = all.find((s) => path.resolve(s.workspace || '').toLowerCase() === norm);
      if (match) return match.id;
    }
    return all[0]?.id || null;
  }

  resolveWorkerAlias(swarm, rawName) {
    if (!swarm || !rawName) return null;
    const safe = sanitizeName(rawName);
    if (swarm.workers?.[safe]) return safe;
    if ((safe === 'coordinator' || safe === 'neon' || safe === 'neon-coordinator') && swarm.coordinatorName) {
      if (swarm.workers?.[swarm.coordinatorName]) return swarm.coordinatorName;
    }
    return safe;
  }

  postBoardMessage(
    swarmId,
    { author, authorType = 'system', to = null, kind = 'update', summary = '', content = '', artifacts = [], round = null },
  ) {
    const swarm = this.getSwarm(swarmId);
    if (!swarm) throw new Error(`Swarm not found: ${swarmId}`);
    const id = swarm.nextMessageId || 1;
    swarm.nextMessageId = id + 1;
    const msg = {
      id,
      ts: new Date().toISOString(),
      round: round ?? swarm.round ?? 1,
      author,
      authorType,
      to,
      kind,
      summary: summary || String(content).replace(/\s+/g, ' ').slice(0, 140),
      content: String(content || ''),
      artifacts: Array.isArray(artifacts) ? artifacts : [],
    };
    appendJsonLine(this.boardFile(swarmId), msg);
    this.saveSwarm(swarm);
    return msg;
  }

  readBoard(swarmId, { sinceId = 0, limit = 50, author = null } = {}) {
    let msgs = readJsonLines(this.boardFile(swarmId));
    if (sinceId > 0) msgs = msgs.filter((m) => m.id > sinceId);
    if (author) msgs = msgs.filter((m) => m.author === author);
    if (limit > 0 && msgs.length > limit) {
      msgs = msgs.slice(-limit);
    }
    return msgs;
  }

  appendWorkerEvent(swarmId, workerName, event) {
    const entry = {
      ts: new Date().toISOString(),
      ...event,
    };
    appendJsonLine(this.eventsFile(swarmId, workerName), entry);
    return entry;
  }

  readWorkerEvents(swarmId, workerName, limit = 40) {
    const events = readJsonLines(this.eventsFile(swarmId, workerName));
    if (limit > 0 && events.length > limit) {
      return events.slice(-limit);
    }
    return events;
  }

  upsertWorker(swarmId, workerName, patch) {
    const swarm = this.getSwarm(swarmId);
    if (!swarm) throw new Error(`Swarm not found: ${swarmId}`);
    const prev = swarm.workers[workerName] || {};
    swarm.workers[workerName] = {
      ...prev,
      ...patch,
      name: workerName,
      updatedAt: new Date().toISOString(),
    };
    this.saveSwarm(swarm);
    return swarm.workers[workerName];
  }

  upsertJob(swarmId, jobId, patch) {
    const swarm = this.getSwarm(swarmId);
    if (!swarm) throw new Error(`Swarm not found: ${swarmId}`);
    const prev = swarm.jobs[jobId] || {};
    swarm.jobs[jobId] = {
      ...prev,
      ...patch,
      id: jobId,
      updatedAt: new Date().toISOString(),
    };
    this.saveSwarm(swarm);
    return swarm.jobs[jobId];
  }

  exportManualBrief(swarmId, workerName, { role, brief, boardContext = '' }) {
    const swarm = this.getSwarm(swarmId);
    if (!swarm) throw new Error(`Swarm not found: ${swarmId}`);
    const worker = swarm.workers[workerName];
    const round = (worker?.turnsCompleted || 0) + 1;
    const baseName = `${workerName}_round${round}`;

    const internalBriefPath = path.join(this.manualDir(swarmId), `${baseName}_brief.md`);
    const internalReplyPath = path.join(this.manualDir(swarmId), `${baseName}_reply.md`);

    let workspaceBriefPath = null;
    let workspaceReplyPath = null;

    if (swarm.mirrorManualToWorkspace && swarm.workspace && fs.existsSync(swarm.workspace)) {
      ensureGitExclude(swarm.workspace);
      const wsManualDir = path.join(swarm.workspace, '.cross-swarm', 'manual');
      ensureDir(wsManualDir);
      workspaceBriefPath = path.join(wsManualDir, `${baseName}_brief.md`);
      workspaceReplyPath = path.join(wsManualDir, `${baseName}_reply.md`);
    }

    const replyTargetDisplay = workspaceReplyPath || internalReplyPath;
    const doc = [
      `# Cross-Swarm Manual Slot Brief — ${workerName} (Round ${round})`,
      '',
      `- **Swarm**: ${swarm.title} (\`${swarm.id}\`)`,
      `- **Role**: ${role || worker?.role || 'External Reviewer / Collaborator'}`,
      `- **Workspace**: \`${swarm.workspace}\``,
      `- **Generated**: ${new Date().toISOString()}`,
      `- **Suggested Reply File**: \`${replyTargetDisplay}\``,
      '',
      '---',
      '',
      '## Task / Prompt',
      '',
      brief.trim(),
      '',
      ...(boardContext
        ? ['---', '', '## Relevant Shared Board Context', '', boardContext.trim(), '']
        : []),
      '---',
      '',
      '> **Human-in-the-Loop Note**: This slot is intentionally manual (zero automated API/CLI dispatch).',
      `> Review this brief manually (or copy it into your preferred external tool), then either save your reply to \`${replyTargetDisplay}\` or paste it directly into the Cross-Swarm side-pane dashboard.`,
      '',
    ].join('\n');

    fs.writeFileSync(internalBriefPath, doc, 'utf8');
    if (workspaceBriefPath) {
      fs.writeFileSync(workspaceBriefPath, doc, 'utf8');
    }

    return {
      round,
      briefPath: workspaceBriefPath || internalBriefPath,
      replyPath: workspaceReplyPath || internalReplyPath,
      internalBriefPath,
      internalReplyPath,
      briefPreview: doc.slice(0, 1200),
    };
  }

  submitManualReply(swarmId, workerName, { content = '', fromFile = null, summary = '' } = {}) {
    const swarm = this.getSwarm(swarmId);
    if (!swarm) throw new Error(`Swarm not found: ${swarmId}`);
    const worker = swarm.workers[workerName];
    if (!worker) throw new Error(`Worker not found: ${workerName}`);

    let finalContent = String(content || '').trim();
    let usedPath = null;

    if (!finalContent) {
      const candidates = [
        fromFile,
        worker.manual?.replyPath,
        worker.manual?.internalReplyPath,
      ].filter(Boolean);
      for (const p of candidates) {
        if (fs.existsSync(p) && fs.statSync(p).isFile()) {
          const text = fs.readFileSync(p, 'utf8').trim();
          if (text) {
            finalContent = text;
            usedPath = p;
            break;
          }
        }
      }
    }

    if (!finalContent) {
      throw new Error(
        `No reply content supplied and no non-empty reply file found at ${worker.manual?.replyPath || '(none)'}.`,
      );
    }

    const savedReplyPath = worker.manual?.internalReplyPath;
    if (savedReplyPath) {
      ensureDir(path.dirname(savedReplyPath));
      fs.writeFileSync(savedReplyPath, finalContent, 'utf8');
    }

    const msg = this.postBoardMessage(swarmId, {
      author: workerName,
      authorType: 'manual',
      kind: 'review',
      summary: summary || `${workerName} manual reply (Round ${worker.manual?.round || 1})`,
      content: finalContent,
      artifacts: usedPath ? [usedPath] : savedReplyPath ? [savedReplyPath] : [],
    });

    this.appendWorkerEvent(swarmId, workerName, {
      type: 'manual.submitted',
      label: `Manual reply imported (#${msg.id})`,
      detail: `${finalContent.length} chars${usedPath ? ` from ${path.basename(usedPath)}` : ''}`,
    });

    this.upsertWorker(swarmId, workerName, {
      status: 'idle',
      turnsCompleted: (worker.turnsCompleted || 0) + 1,
      lastMessageId: msg.id,
      lastMessagePreview: finalContent.slice(0, 600),
      liveSummary: `Replied (Round ${worker.manual?.round || 1})`,
    });

    return { msg, usedPath };
  }
}
