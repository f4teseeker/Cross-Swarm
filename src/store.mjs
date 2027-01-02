import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';

const SLEEP_BUF = new Int32Array(new SharedArrayBuffer(4));

function sleepSync(ms) {
  try {
    Atomics.wait(SLEEP_BUF, 0, 0, Math.max(1, ms));
  } catch {
    const end = Date.now() + ms;
    while (Date.now() < end) {
      // fallback busy wait
    }
  }
}

function ensureDir(dir) {
  fs.mkdirSync(dir, { recursive: true });
}

function atomicWriteJson(filePath, obj) {
  ensureDir(path.dirname(filePath));
  const payload = JSON.stringify(obj, null, 2);
  const delays = [15, 30, 55, 90, 140, 220];
  let lastErr = null;

  for (let attempt = 0; attempt <= delays.length; attempt += 1) {
    const tmp = `${filePath}.${process.pid}.${Date.now()}.${crypto.randomBytes(2).toString('hex')}.tmp`;
    try {
      fs.writeFileSync(tmp, payload, 'utf8');
      fs.renameSync(tmp, filePath);
      return;
    } catch (err) {
      lastErr = err;
      try {
        if (fs.existsSync(tmp)) fs.unlinkSync(tmp);
      } catch {
        // ignore temp cleanup failure
      }
      const code = err?.code;
      const retryable = code === 'EPERM' || code === 'EBUSY' || code === 'EACCES' || code === 'ENOENT';
      if (!retryable || attempt >= delays.length) break;
      sleepSync(delays[attempt]);
    }
  }
  throw lastErr;
}

function readJsonRetry(filePath) {
  if (!fs.existsSync(filePath)) return null;
  const delays = [10, 25, 50, 90];
  for (let attempt = 0; attempt <= delays.length; attempt += 1) {
    try {
      return JSON.parse(fs.readFileSync(filePath, 'utf8'));
    } catch (err) {
      if (attempt >= delays.length) return null;
      sleepSync(delays[attempt]);
    }
  }
  return null;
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
    .slice(0, 32)
    .replace(/^-+|-+$/g, '');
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

export function normalizeOwnedPattern(p) {
  let s = String(p || '')
    .trim()
    .replace(/\\/g, '/')
    .replace(/^\.\//, '')
    .replace(/^\/+/, '');
  if (!s) return null;
  s = s.replace(/\/\*\*$/, '/').replace(/\/\*$/, '/');
  return s;
}

export function pathMatchesOwned(filePath, ownedPaths) {
  if (!Array.isArray(ownedPaths) || ownedPaths.length === 0) return true;
  const norm = String(filePath || '')
    .replace(/\\/g, '/')
    .replace(/^\.\//, '')
    .replace(/^\/+/, '');
  for (const raw of ownedPaths) {
    const pat = normalizeOwnedPattern(raw);
    if (!pat) continue;
    if (pat === '*' || pat === '**' || pat === '.') return true;
    if (pat.endsWith('/')) {
      if (norm.startsWith(pat)) return true;
    } else if (pat.includes('*')) {
      const rx = new RegExp(
        `^${pat.replace(/[.+^${}()|[\]\\]/g, '\\$&').replace(/\*\*/g, '.*').replace(/\*/g, '[^/]*')}$`,
      );
      if (rx.test(norm)) return true;
    } else if (norm === pat || norm.startsWith(`${pat}/`)) {
      return true;
    }
  }
  return false;
}

export function findOwnershipOverlaps(pathsA, pathsB) {
  const a = (pathsA || []).map(normalizeOwnedPattern).filter(Boolean);
  const b = (pathsB || []).map(normalizeOwnedPattern).filter(Boolean);
  if (!a.length || !b.length) return [];
  const overlaps = [];
  for (const pa of a) {
    for (const pb of b) {
      if (pa === '*' || pa === '**' || pb === '*' || pb === '**') {
        overlaps.push(`${pa} <-> ${pb}`);
        continue;
      }
      const ba = pa.replace(/\/$/, '');
      const bb = pb.replace(/\/$/, '');
      if (ba === bb || ba.startsWith(`${bb}/`) || bb.startsWith(`${ba}/`)) {
        overlaps.push(`${pa} <-> ${pb}`);
      }
    }
  }
  return overlaps;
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

  boardMdDir(swarmId) {
    const d = path.join(this.swarmDir(swarmId), 'board_md');
    ensureDir(d);
    return d;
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

  peerRequestsDir(swarmId) {
    const d = path.join(this.swarmDir(swarmId), 'peer_requests');
    ensureDir(d);
    return d;
  }

  prefsFile() {
    return path.join(this.dataDir, 'preferences.json');
  }

  getPreferences() {
    const saved = readJsonRetry(this.prefsFile());
    const lang = saved?.lang === 'zh-CN' || saved?.lang === 'en' ? saved.lang : null;
    return { lang };
  }

  setPreferences(patch = {}) {
    const current = this.getPreferences();
    const next = { ...current };
    if (patch.lang === 'zh-CN' || patch.lang === 'en') {
      next.lang = patch.lang;
    }
    next.updatedAt = new Date().toISOString();
    atomicWriteJson(this.prefsFile(), next);
    return { lang: next.lang };
  }

  createSwarm({
    title,
    goal,
    workspace,
    topology = 'peer',
    maxRounds = 4,
    maxConcurrentCodex = 2,
    mirrorManualToWorkspace = true,
    strictGate = false,
    requireDryRunBeforeMerge = true,
    maxBlockRounds = 2,
    maxAutoHops = 2,
    autoRouteMentions = true,
    styleProfile = 'none',
    styleGuidePath = null,
    coordinatorName = 'neon-coordinator',
    coordinatorModel = 'Gemini Neon (XHigh)',
    coordinatorRole = 'Peer Facilitator & Synthesizer',
    coordinatorConversationId = null,
  }) {
    const now = new Date().toISOString();
    const id = `sw-${now.slice(0, 10).replace(/-/g, '')}-${crypto.randomBytes(3).toString('hex')}`;
    const safeCoordName = sanitizeName(coordinatorName || 'neon-coordinator');
    const coordConvId = coordinatorConversationId || process.env.ANTIGRAVITY_CONVERSATION_ID || null;
    const coordEffort = inferEffortFromModel(coordinatorModel, null);
    const resolvedStyleProfile = ['none', 'academic-en', 'concise-cn', 'custom'].includes(styleProfile)
      ? styleProfile
      : 'none';

    const swarm = {
      id,
      title: title || 'Cross-Agent Swarm',
      goal: goal || '',
      workspace: workspace ? path.resolve(workspace) : process.cwd(),
      topology: topology === 'hub' ? 'hub' : 'peer',
      status: 'active',
      stateVersion: 1,
      maxRounds: Math.max(1, Math.min(20, Number(maxRounds) || 4)),
      maxConcurrentCodex: Math.max(1, Math.min(4, Number(maxConcurrentCodex) || 2)),
      mirrorManualToWorkspace: Boolean(mirrorManualToWorkspace),
      governance: {
        requireDryRunBeforeMerge: Boolean(requireDryRunBeforeMerge),
        strictGate: Boolean(strictGate),
        maxBlockRounds: Math.max(1, Math.min(6, Number(maxBlockRounds) || 2)),
        maxAutoHops: Math.max(0, Math.min(6, Number(maxAutoHops ?? 2))),
        autoRouteMentions: Boolean(autoRouteMentions),
        styleProfile: resolvedStyleProfile,
        styleGuidePath: styleGuidePath || null,
      },
      styleGate: {
        profile: resolvedStyleProfile,
        guidePath: styleGuidePath || null,
        status: resolvedStyleProfile === 'none' ? 'disabled' : 'pending',
        lastCheckAt: null,
        targetFile: null,
        score: null,
        summary: null,
        issuesCount: 0,
      },
      deferredNotes: [],
      nextDeferredNoteId: 1,
      round: 1,
      autoHopsUsed: 0,
      nextMessageId: 1,
      lastHumanMessageId: 0,
      acknowledgedHumanMessageId: 0,
      peerInboxAck: {},
      createdAt: now,
      updatedAt: now,
      coordinatorName: safeCoordName,
      coordinatorConversationId: coordConvId,
      workers: {
        [safeCoordName]: {
          name: safeCoordName,
          provider: 'gemini',
          isCoordinator: true,
          role: coordinatorRole || 'Peer Facilitator & Synthesizer',
          mode: 'orchestrator',
          model: coordinatorModel || 'Gemini Neon (XHigh)',
          reasoningEffort: coordEffort,
          phase: 'Facilitating',
          progress: null,
          conversationId: coordConvId,
          cwd: workspace ? path.resolve(workspace) : process.cwd(),
          status: 'running',
          turnsCompleted: 0,
          toolCalls: 0,
          turnStartedAt: now,
          lastEventAt: now,
          liveSummary: goal ? `Facilitating: ${String(goal).slice(0, 110)}` : 'Facilitating peer dual-fleet swarm',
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
        pinned: true,
        summary: `Swarm goal: ${swarm.title}`,
        content: swarm.goal,
      });
    }
    return this.getSwarm(id);
  }

  getSwarm(swarmId) {
    return readJsonRetry(this.swarmFile(swarmId));
  }

  saveSwarm(swarm) {
    swarm.stateVersion = (Number(swarm.stateVersion) || 0) + 1;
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

  deleteSwarm(swarmId) {
    const id = String(swarmId || '').trim();
    if (!id || id.includes('..') || id.includes('/') || id.includes('\\') || !/^[a-z0-9._-]+$/i.test(id)) {
      throw new Error(`Invalid swarmId: ${swarmId}`);
    }
    const swDir = this.swarmDir(id);
    const wtDir = path.join(this.worktreesDir, id);
    const existed = fs.existsSync(swDir);

    const removeDirRetry = (target) => {
      if (!fs.existsSync(target)) return;
      const delays = [25, 60, 120, 240];
      let lastErr = null;
      for (let i = 0; i <= delays.length; i += 1) {
        try {
          fs.rmSync(target, { recursive: true, force: true });
          return;
        } catch (err) {
          lastErr = err;
          if (i >= delays.length) break;
          sleepSync(delays[i]);
        }
      }
      throw lastErr;
    };

    removeDirRetry(wtDir);
    removeDirRetry(swDir);
    return existed;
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
    const trimmed = String(rawName).trim();
    if (swarm.workers?.[trimmed]) return trimmed;
    const safe = sanitizeName(trimmed);
    if (swarm.workers?.[safe]) return safe;
    // Backward-compatible lookup for legacy worker keys created with a trailing hyphen at 32-char slice
    const legacyKey = Object.keys(swarm.workers || {}).find((k) => {
      try {
        return sanitizeName(k) === safe;
      } catch {
        return false;
      }
    });
    if (legacyKey) return legacyKey;
    if ((safe === 'coordinator' || safe === 'neon' || safe === 'neon-coordinator') && swarm.coordinatorName) {
      if (swarm.workers?.[swarm.coordinatorName]) return swarm.coordinatorName;
    }
    return safe;
  }

  postBoardMessage(
    swarmId,
    {
      author,
      authorType = 'system',
      to = null,
      mentions = [],
      kind = 'update',
      summary = '',
      content = '',
      artifacts = [],
      round = null,
      pinned = false,
    },
  ) {
    const swarm = this.getSwarm(swarmId);
    if (!swarm) throw new Error(`Swarm not found: ${swarmId}`);
    const id = swarm.nextMessageId || 1;
    swarm.nextMessageId = id + 1;
    const textContent = String(content || '');
    const isPinned = Boolean(pinned || kind === 'goal' || kind === 'contract' || kind === 'decision');
    const mentionList = Array.from(
      new Set([
        ...(Array.isArray(mentions) ? mentions : []),
        ...(to ? [to] : []),
      ].map((m) => String(m || '').replace(/^@/, '').trim()).filter(Boolean)),
    );

    let fullPath = null;
    const shouldArchiveMd =
      textContent.length >= 600 ||
      kind === 'contract' ||
      kind === 'review' ||
      kind === 'verdict' ||
      kind === 'decision';
    if (shouldArchiveMd) {
      const safeAuthor = sanitizeName(author || 'agent');
      const fname = `msg_${String(id).padStart(4, '0')}_${safeAuthor}.md`;
      fullPath = path.join(this.boardMdDir(swarmId), fname);
      const mdDoc = [
        `# Board #${id} — ${author} (${authorType}/${kind})`,
        '',
        `- **Swarm**: ${swarm.title} (\`${swarm.id}\`)`,
        `- **Round**: ${round ?? swarm.round ?? 1}`,
        `- **Timestamp**: ${new Date().toISOString()}`,
        ...(to ? [`- **To**: @${to}`] : []),
        '',
        '---',
        '',
        textContent,
        '',
      ].join('\n');
      fs.writeFileSync(fullPath, mdDoc, 'utf8');
    }

    const msg = {
      id,
      ts: new Date().toISOString(),
      round: round ?? swarm.round ?? 1,
      author,
      authorType,
      to,
      mentions: mentionList,
      kind,
      pinned: isPinned,
      summary: summary || textContent.replace(/\s+/g, ' ').slice(0, 140),
      content: textContent,
      fullPath,
      artifacts: Array.isArray(artifacts) ? artifacts : [],
    };
    appendJsonLine(this.boardFile(swarmId), msg);

    if (authorType === 'human' || kind === 'human') {
      swarm.lastHumanMessageId = Math.max(Number(swarm.lastHumanMessageId) || 0, id);
      swarm.autoHopsUsed = 0; // Fresh human input resets peer auto-hop budget
    }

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

  getUnreadHumanNotes(swarmId) {
    const swarm = this.getSwarm(swarmId);
    if (!swarm) return [];
    const ack = Number(swarm.acknowledgedHumanMessageId) || 0;
    const last = Number(swarm.lastHumanMessageId) || 0;
    if (last <= ack) return [];
    return this.readBoard(swarmId, { sinceId: ack, limit: 50 }).filter(
      (m) => m.authorType === 'human' || m.kind === 'human',
    );
  }

  acknowledgeHumanNotes(swarmId, upToId = null) {
    const swarm = this.getSwarm(swarmId);
    if (!swarm) return 0;
    const target = upToId !== null ? Number(upToId) : Number(swarm.lastHumanMessageId) || 0;
    if (target > (Number(swarm.acknowledgedHumanMessageId) || 0)) {
      swarm.acknowledgedHumanMessageId = target;
      this.saveSwarm(swarm);
    }
    return swarm.acknowledgedHumanMessageId;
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

  setGovernance(swarmId, patch) {
    const swarm = this.getSwarm(swarmId);
    if (!swarm) throw new Error(`Swarm not found: ${swarmId}`);
    swarm.governance = {
      requireDryRunBeforeMerge: true,
      strictGate: false,
      maxBlockRounds: 2,
      maxAutoHops: 2,
      autoRouteMentions: true,
      styleProfile: 'none',
      styleGuidePath: null,
      ...(swarm.governance || {}),
      ...patch,
    };
    if (patch.styleProfile !== undefined || patch.styleGuidePath !== undefined) {
      const nextProf = swarm.governance.styleProfile || 'none';
      swarm.styleGate = {
        ...(swarm.styleGate || {}),
        profile: nextProf,
        guidePath: swarm.governance.styleGuidePath || null,
        status: nextProf === 'none' ? 'disabled' : swarm.styleGate?.status === 'pass' ? 'pass' : 'pending',
      };
    }
    this.saveSwarm(swarm);
    return swarm.governance;
  }

  addDeferredNotes(swarmId, notes = []) {
    const swarm = this.getSwarm(swarmId);
    if (!swarm) throw new Error(`Swarm not found: ${swarmId}`);
    if (!Array.isArray(swarm.deferredNotes)) swarm.deferredNotes = [];
    let nextId = Number(swarm.nextDeferredNoteId) || swarm.deferredNotes.length + 1;
    const now = new Date().toISOString();
    const added = [];
    for (const raw of notes || []) {
      const text = String(typeof raw === 'string' ? raw : raw?.text || '').trim();
      if (!text) continue;
      // Avoid exact duplicate open notes
      const dup = swarm.deferredNotes.find(
        (n) => n.status === 'open' && n.text.toLowerCase() === text.toLowerCase(),
      );
      if (dup) {
        added.push(dup);
        continue;
      }
      const sevRaw = String(typeof raw === 'object' ? raw?.severity || 'P3' : 'P3').toUpperCase();
      const entry = {
        id: nextId,
        ts: now,
        author: (typeof raw === 'object' && raw?.author) || 'auditor',
        targetWorker: (typeof raw === 'object' && raw?.targetWorker) || null,
        severity: sevRaw === 'P2' ? 'P2' : 'P3',
        text: text.slice(0, 500),
        status: 'open',
      };
      nextId += 1;
      swarm.deferredNotes.push(entry);
      added.push(entry);
    }
    swarm.nextDeferredNoteId = nextId;
    this.saveSwarm(swarm);
    return added;
  }

  updateDeferredNote(swarmId, noteId, status) {
    const swarm = this.getSwarm(swarmId);
    if (!swarm) throw new Error(`Swarm not found: ${swarmId}`);
    const list = Array.isArray(swarm.deferredNotes) ? swarm.deferredNotes : [];
    const target = list.find((n) => Number(n.id) === Number(noteId));
    if (!target) throw new Error(`Deferred note #${noteId} not found.`);
    if (!['open', 'resolved', 'dismissed'].includes(status)) {
      throw new Error(`Invalid deferred note status: ${status}`);
    }
    target.status = status;
    target.updatedAt = new Date().toISOString();
    this.saveSwarm(swarm);
    return target;
  }

  updateStyleGate(swarmId, patch = {}) {
    const swarm = this.getSwarm(swarmId);
    if (!swarm) throw new Error(`Swarm not found: ${swarmId}`);
    swarm.styleGate = {
      profile: swarm.governance?.styleProfile || 'none',
      guidePath: swarm.governance?.styleGuidePath || null,
      status: 'pending',
      ...(swarm.styleGate || {}),
      ...patch,
    };
    this.saveSwarm(swarm);
    return swarm.styleGate;
  }

  getUnreadPeerFeedback(swarmId, peerName) {
    const swarm = this.getSwarm(swarmId);
    if (!swarm) return [];
    const safePeer = this.resolveWorkerAlias(swarm, peerName) || sanitizeName(peerName || 'neon-coordinator');
    const isFacilitator = safePeer === (swarm.coordinatorName || 'neon-coordinator');
    const ackId = Number(swarm.peerInboxAck?.[safePeer]) || 0;
    const msgs = this.readBoard(swarmId, { sinceId: ackId, limit: 80 });
    return msgs.filter((m) => {
      if (m.author === safePeer) return false;
      if (m.authorType === 'human' || m.kind === 'human') return false;
      const mentioned =
        m.to === safePeer ||
        (Array.isArray(m.mentions) && m.mentions.includes(safePeer));
      if (mentioned) return true;
      // Surface bottom-up peer challenges/questions to the facilitator so nothing gets silently dropped
      if (isFacilitator && (m.kind === 'challenge' || m.kind === 'question')) return true;
      return false;
    });
  }

  ackPeerFeedback(swarmId, peerName, upToId = null) {
    const swarm = this.getSwarm(swarmId);
    if (!swarm) return 0;
    const safePeer = this.resolveWorkerAlias(swarm, peerName) || sanitizeName(peerName || 'neon-coordinator');
    if (!swarm.peerInboxAck || typeof swarm.peerInboxAck !== 'object') swarm.peerInboxAck = {};
    const target = upToId !== null ? Number(upToId) : Math.max(0, (Number(swarm.nextMessageId) || 1) - 1);
    if (target > (Number(swarm.peerInboxAck[safePeer]) || 0)) {
      swarm.peerInboxAck[safePeer] = target;
      this.saveSwarm(swarm);
    }
    return swarm.peerInboxAck[safePeer];
  }

  queuePeerRouteRequest(swarmId, { from, to, message }) {
    const swarm = this.getSwarm(swarmId);
    if (!swarm) throw new Error(`Swarm not found: ${swarmId}`);
    const reqId = `req-${Date.now().toString(36)}-${crypto.randomBytes(2).toString('hex')}`;
    const payload = {
      id: reqId,
      ts: new Date().toISOString(),
      swarmId,
      from: sanitizeName(from || 'peer'),
      to: sanitizeName(to),
      message: String(message || '').trim(),
    };
    const filePath = path.join(this.peerRequestsDir(swarmId), `${reqId}.json`);
    atomicWriteJson(filePath, payload);
    return payload;
  }

  consumePeerRouteRequests(swarmId) {
    const dir = path.join(this.swarmDir(swarmId), 'peer_requests');
    if (!fs.existsSync(dir)) return [];
    const files = fs.readdirSync(dir).filter((f) => f.endsWith('.json')).sort();
    const out = [];
    for (const f of files) {
      const full = path.join(dir, f);
      const obj = readJsonRetry(full);
      try {
        fs.unlinkSync(full);
      } catch {
        // ignore if already consumed
      }
      if (obj && obj.to && obj.message) out.push(obj);
    }
    return out;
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
