import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { EventEmitter } from 'node:events';
import { spawn, execFileSync } from 'node:child_process';
import { locateCodexBinary, readCodexDefaults } from './codex-locator.mjs';

function clip(str, max = 180) {
  const s = String(str || '').replace(/\s+/g, ' ').trim();
  return s.length > max ? `${s.slice(0, max - 1)}…` : s;
}

function parsePeerDirectives(text, knownWorkers = [], selfName = '') {
  const raw = String(text || '');
  const deferred = [];
  const mentions = new Set();
  let kindOverride = null;

  for (const line of raw.split(/\r?\n/)) {
    const trimmed = line.trim();
    const deferMatch = trimmed.match(/^@@DEFER(?:\s*\[(P2|P3)\])?\s*:\s*(.+)$/i);
    if (deferMatch) {
      deferred.push({
        severity: (deferMatch[1] || 'P3').toUpperCase(),
        text: deferMatch[2].trim(),
      });
      continue;
    }
    const mentionMatch = trimmed.match(/^@@(MENTION|CHALLENGE|QUESTION)\s*:\s*(.+)$/i);
    if (mentionMatch) {
      const directive = mentionMatch[1].toUpperCase();
      if (directive === 'CHALLENGE') kindOverride = 'challenge';
      else if (directive === 'QUESTION' && !kindOverride) kindOverride = 'question';
      for (const m of mentionMatch[2].matchAll(/@([a-z0-9_-]+)/gi)) {
        const name = m[1].toLowerCase();
        if (name && name !== selfName) mentions.add(name);
      }
    }
  }

  // Also detect direct @knownWorker mentions in the reply body
  const knownSet = new Set((knownWorkers || []).map((n) => String(n).toLowerCase()));
  for (const m of raw.matchAll(/(?:^|[\s(])@([a-z0-9_-]{2,32})\b/gi)) {
    const name = m[1].toLowerCase();
    if (name !== selfName && knownSet.has(name)) {
      mentions.add(name);
    }
  }

  return { deferred, mentions: Array.from(mentions), kindOverride };
}

function summarizeCodexEvent(ev) {
  if (!ev || typeof ev !== 'object') return null;

  if (ev.type === 'thread.started') {
    return {
      type: ev.type,
      label: 'Thread started',
      detail: ev.thread_id || '',
      threadId: ev.thread_id || null,
    };
  }

  if (ev.type === 'turn.started') {
    return {
      type: ev.type,
      label: 'Turn started',
      detail: 'Codex is thinking...',
    };
  }

  if (ev.type === 'turn.completed') {
    const u = ev.usage || {};
    return {
      type: ev.type,
      label: 'Turn completed',
      detail: `in=${u.input_tokens || 0} (cached=${u.cached_input_tokens || 0}) out=${u.output_tokens || 0}`,
      usage: u,
    };
  }

  if (ev.type === 'turn.failed' || ev.type === 'error') {
    return {
      type: ev.type,
      label: 'Error',
      detail: clip(ev.error?.message || ev.message || JSON.stringify(ev), 260),
    };
  }

  if (ev.type === 'item.started' || ev.type === 'item.updated' || ev.type === 'item.completed') {
    const item = ev.item || {};
    const itype = item.type || 'item';

    if (itype === 'agent_message') {
      return {
        type: `${ev.type}:agent_message`,
        label: item.phase === 'final_answer' ? 'Final answer' : 'Message',
        detail: clip(item.text || '', 240),
        agentMessage: ev.type === 'item.completed' ? item.text || '' : null,
        phase: item.phase || null,
      };
    }

    if (itype === 'reasoning') {
      const txt = item.text || (Array.isArray(item.summary) ? item.summary.join(' ') : '');
      return {
        type: `${ev.type}:reasoning`,
        label: 'Reasoning',
        detail: clip(txt || 'Thinking...', 200),
      };
    }

    if (itype === 'command_execution') {
      const cmd = clip(item.command || item.cmd || '', 160);
      const exitStr = item.exit_code !== undefined && item.exit_code !== null ? ` (exit ${item.exit_code})` : '';
      return {
        type: `${ev.type}:command`,
        label: ev.type === 'item.started' ? 'Running command' : `Command done${exitStr}`,
        detail: cmd || item.status || '',
      };
    }

    if (itype === 'file_change') {
      const changes = Array.isArray(item.changes)
        ? item.changes.map((c) => `${c.kind || 'edit'}:${c.path || ''}`).join(', ')
        : item.path || '';
      return {
        type: `${ev.type}:file_change`,
        label: 'File change',
        detail: clip(changes, 200),
      };
    }

    if (itype === 'mcp_tool_call') {
      return {
        type: `${ev.type}:mcp`,
        label: `MCP ${item.server || ''}/${item.tool || ''}`.trim(),
        detail: clip(item.status || '', 120),
      };
    }

    if (itype === 'web_search') {
      return {
        type: `${ev.type}:web_search`,
        label: 'Web search',
        detail: clip(item.query || '', 160),
      };
    }

    return {
      type: `${ev.type}:${itype}`,
      label: itype,
      detail: clip(item.text || item.status || '', 160),
    };
  }

  return null;
}

function killProcessTree(pid) {
  if (!pid) return;
  try {
    if (process.platform === 'win32') {
      execFileSync('taskkill.exe', ['/PID', String(pid), '/T', '/F'], {
        windowsHide: true,
        stdio: 'ignore',
        timeout: 5000,
      });
    } else {
      process.kill(-pid, 'SIGTERM');
    }
  } catch {
    try {
      process.kill(pid, 'SIGKILL');
    } catch {
      // already exited
    }
  }
}

export class CodexRunner extends EventEmitter {
  constructor(store) {
    super();
    this.store = store;
    this.activeJobs = new Map(); // jobId -> { proc, swarmId, workerName, startedAt, stopRequested }
  }

  getActiveCodexCount(swarmId) {
    let count = 0;
    for (const j of this.activeJobs.values()) {
      if (j.swarmId === swarmId) count += 1;
    }
    return count;
  }

  isWorkerRunning(swarmId, workerName) {
    for (const j of this.activeJobs.values()) {
      if (j.swarmId === swarmId && j.workerName === workerName) return true;
    }
    return false;
  }

  reconcileOrphanedJobs() {
    // On server restart, mark any previously 'running' codex jobs whose PIDs are gone as 'interrupted'
    for (const swarm of this.store.listSwarms(50)) {
      let dirty = false;
      for (const worker of Object.values(swarm.workers || {})) {
        if (worker.provider === 'codex' && worker.status === 'running' && !this.isWorkerRunning(swarm.id, worker.name)) {
          worker.status = 'interrupted';
          worker.liveSummary = 'Interrupted by server restart (can resume with worker_send)';
          dirty = true;
        }
      }
      for (const job of Object.values(swarm.jobs || {})) {
        if (job.status === 'running' && !this.activeJobs.has(job.id)) {
          job.status = 'interrupted';
          job.endedAt = new Date().toISOString();
          dirty = true;
        }
      }
      if (dirty) this.store.saveSwarm(swarm);
    }
  }

  startTurn({
    swarmId,
    workerName,
    prompt,
    isResume = false,
    threadId = null,
    model = null,
    reasoningEffort = null,
    sandbox = 'read-only',
    cwd,
    outputSchema = null,
    images = [],
    timeoutSec = 900,
    postKind = 'update',
    boardSummaryHint = '',
  }) {
    const swarm = this.store.getSwarm(swarmId);
    if (!swarm) throw new Error(`Swarm not found: ${swarmId}`);

    if (this.isWorkerRunning(swarmId, workerName)) {
      throw new Error(`Worker "${workerName}" is already running a job. Wait for it or stop it first.`);
    }

    const activeCount = this.getActiveCodexCount(swarmId);
    if (activeCount >= (swarm.maxConcurrentCodex || 2)) {
      throw new Error(
        `Concurrency limit reached (${activeCount}/${swarm.maxConcurrentCodex} Codex workers running in this swarm). Wait for one to finish or raise maxConcurrentCodex.`,
      );
    }

    const codexBin = locateCodexBinary();
    if (!codexBin) {
      throw new Error('Could not locate codex.exe on this machine. Install Codex or set CROSS_SWARM_CODEX_BIN.');
    }

    const defaults = readCodexDefaults();
    const resolvedModel = model || defaults.defaultModel || 'gpt-6.3-astra';
    const resolvedEffort = reasoningEffort || defaults.defaultReasoningEffort || 'high';
    const runCwd = path.resolve(cwd || swarm.workspace);

    const jobId = `job-${Date.now().toString(36)}-${crypto.randomBytes(2).toString('hex')}`;
    const runsDir = this.store.runsDir(swarmId);
    const stdoutLogPath = path.join(runsDir, `${jobId}.stdout.jsonl`);
    const stderrLogPath = path.join(runsDir, `${jobId}.stderr.log`);
    const lastMsgPath = path.join(runsDir, `${jobId}.last.md`);
    let schemaPath = null;

    if (outputSchema && typeof outputSchema === 'object') {
      schemaPath = path.join(runsDir, `${jobId}.schema.json`);
      fs.writeFileSync(schemaPath, JSON.stringify(outputSchema, null, 2), 'utf8');
    }

    const args = isResume
      ? ['exec', 'resume', threadId, '--json']
      : ['exec', '--json', '-s', sandbox, '-C', runCwd];

    args.push('-m', resolvedModel);
    args.push('-c', 'approval_policy="never"');
    args.push('-c', `model_reasoning_effort="${resolvedEffort}"`);
    args.push('--skip-git-repo-check');
    args.push('-o', lastMsgPath);

    if (schemaPath) {
      args.push('--output-schema', schemaPath);
    }
    for (const img of images || []) {
      if (img && fs.existsSync(img)) {
        args.push('-i', path.resolve(img));
      }
    }
    args.push('-'); // read prompt from stdin (avoids Windows CLI length & quoting limits)

    const startedAt = new Date().toISOString();
    this.store.upsertJob(swarmId, jobId, {
      workerName,
      provider: 'codex',
      isResume,
      threadId: threadId || null,
      model: resolvedModel,
      reasoningEffort: resolvedEffort,
      sandbox,
      cwd: runCwd,
      status: 'running',
      startedAt,
      endedAt: null,
      exitCode: null,
      stdoutLogPath,
      stderrLogPath,
      lastMsgPath,
      usage: null,
      error: null,
    });

    this.store.upsertWorker(swarmId, workerName, {
      status: 'running',
      activeJobId: jobId,
      model: resolvedModel,
      reasoningEffort: resolvedEffort,
      liveSummary: isResume ? 'Resuming Codex session...' : 'Starting Codex session...',
      lastEventAt: startedAt,
    });

    this.store.appendWorkerEvent(swarmId, workerName, {
      type: 'job.started',
      jobId,
      label: isResume ? 'Resumed turn' : 'Started turn',
      detail: `${resolvedModel} (${resolvedEffort}) · ${sandbox}`,
    });

    const proc = spawn(codexBin, args, {
      cwd: runCwd,
      detached: process.platform !== 'win32',
      windowsHide: true,
      stdio: ['pipe', 'pipe', 'pipe'],
      env: { ...process.env, TERM: 'dumb' },
    });

    const jobState = {
      jobId,
      proc,
      pid: proc.pid,
      swarmId,
      workerName,
      startedAt: Date.now(),
      stopRequested: false,
      parsedThreadId: threadId || null,
      lastAgentMessage: '',
      lastUsage: null,
      timeoutHandle: null,
      lastSwarmWriteMs: 0,
      pendingLiveSummary: null,
      flushTimer: null,
    };

    this.activeJobs.set(jobId, jobState);
    this.store.upsertJob(swarmId, jobId, { pid: proc.pid });

    if (timeoutSec > 0) {
      jobState.timeoutHandle = setTimeout(() => {
        if (this.activeJobs.has(jobId)) {
          jobState.stopRequested = true;
          jobState.timedOut = true;
          this.store.appendWorkerEvent(swarmId, workerName, {
            type: 'job.timeout',
            jobId,
            label: 'Job timed out',
            detail: `Exceeded ${timeoutSec}s limit`,
          });
          killProcessTree(proc.pid);
        }
      }, timeoutSec * 1000);
    }

    const outStream = fs.createWriteStream(stdoutLogPath, { flags: 'a', encoding: 'utf8' });
    const errStream = fs.createWriteStream(stderrLogPath, { flags: 'a', encoding: 'utf8' });

    let lineBuf = '';
    let stderrTail = '';

    const flushLiveSummary = () => {
      if (jobState.flushTimer) {
        clearTimeout(jobState.flushTimer);
        jobState.flushTimer = null;
      }
      if (!jobState.pendingLiveSummary) return;
      const text = jobState.pendingLiveSummary;
      jobState.pendingLiveSummary = null;
      jobState.lastSwarmWriteMs = Date.now();
      try {
        this.store.upsertWorker(swarmId, workerName, {
          liveSummary: text,
          lastEventAt: new Date().toISOString(),
        });
      } catch {
        // non-fatal during transient lock
      }
    };

    const scheduleLiveSummary = (text) => {
      jobState.pendingLiveSummary = text;
      const elapsed = Date.now() - jobState.lastSwarmWriteMs;
      if (elapsed >= 600) {
        flushLiveSummary();
      } else if (!jobState.flushTimer) {
        jobState.flushTimer = setTimeout(flushLiveSummary, 600 - elapsed);
      }
    };

    const handleLine = (rawLine) => {
      const line = rawLine.trim();
      if (!line) return;
      let ev = null;
      try {
        ev = JSON.parse(line);
      } catch {
        return;
      }

      const summary = summarizeCodexEvent(ev);
      if (!summary) return;

      if (summary.threadId) {
        jobState.parsedThreadId = summary.threadId;
        this.store.upsertWorker(swarmId, workerName, { threadId: summary.threadId });
        this.store.upsertJob(swarmId, jobId, { threadId: summary.threadId });
      }

      if (summary.agentMessage) {
        jobState.lastAgentMessage = summary.agentMessage;
      }

      if (summary.usage) {
        jobState.lastUsage = summary.usage;
      }

      this.store.appendWorkerEvent(swarmId, workerName, {
        jobId,
        type: summary.type,
        label: summary.label,
        detail: summary.detail,
      });

      scheduleLiveSummary(`${summary.label}${summary.detail ? `: ${clip(summary.detail, 110)}` : ''}`);

      this.emit('event', { swarmId, workerName, jobId, summary });
    };

    proc.stdout.on('data', (chunk) => {
      const text = chunk.toString('utf8');
      outStream.write(text);
      lineBuf += text;
      const lines = lineBuf.split(/\r?\n/);
      lineBuf = lines.pop() || '';
      for (const l of lines) handleLine(l);
    });

    proc.stderr.on('data', (chunk) => {
      const text = chunk.toString('utf8');
      errStream.write(text);
      stderrTail = (stderrTail + text).slice(-2000);
    });

    proc.on('error', (err) => {
      stderrTail = `${stderrTail}\nspawn error: ${err.message}`.slice(-2000);
    });

    proc.on('close', (code) => {
      if (jobState.timeoutHandle) clearTimeout(jobState.timeoutHandle);
      if (jobState.flushTimer) {
        clearTimeout(jobState.flushTimer);
        jobState.flushTimer = null;
      }
      if (lineBuf.trim()) handleLine(lineBuf);
      outStream.end();
      errStream.end();
      this.activeJobs.delete(jobId);

      let finalMessage = '';
      if (fs.existsSync(lastMsgPath)) {
        try {
          finalMessage = fs.readFileSync(lastMsgPath, 'utf8').trim();
        } catch {
          finalMessage = '';
        }
      }
      if (!finalMessage && jobState.lastAgentMessage) {
        finalMessage = jobState.lastAgentMessage.trim();
      }

      const endedAt = new Date().toISOString();
      const durationSec = Math.round((Date.now() - jobState.startedAt) / 100) / 10;

      let jobStatus = 'completed';
      let workerStatus = 'idle';
      let errMsg = null;

      if (jobState.timedOut) {
        jobStatus = 'timeout';
        workerStatus = 'error';
        errMsg = `Timed out after ${timeoutSec}s`;
      } else if (jobState.stopRequested) {
        jobStatus = 'stopped';
        workerStatus = 'stopped';
        errMsg = 'Stopped by user or coordinator';
      } else if (code !== 0) {
        jobStatus = 'failed';
        workerStatus = 'error';
        errMsg = `codex.exe exited with code ${code}: ${clip(stderrTail, 300)}`;
      }

      const prevWorker = this.store.getSwarm(swarmId)?.workers?.[workerName] || {};
      const prevUsage = prevWorker.usage || {
        input_tokens: 0,
        cached_input_tokens: 0,
        output_tokens: 0,
        reasoning_output_tokens: 0,
      };
      const u = jobState.lastUsage || {};
      const totalUsage = {
        input_tokens: (prevUsage.input_tokens || 0) + (u.input_tokens || 0),
        cached_input_tokens: (prevUsage.cached_input_tokens || 0) + (u.cached_input_tokens || 0),
        output_tokens: (prevUsage.output_tokens || 0) + (u.output_tokens || 0),
        reasoning_output_tokens: (prevUsage.reasoning_output_tokens || 0) + (u.reasoning_output_tokens || 0),
      };

      let postedMsg = null;
      let parsedDirectives = { deferred: [], mentions: [], kindOverride: null };
      if (finalMessage) {
        const curSwarm = this.store.getSwarm(swarmId);
        const knownWorkers = Object.keys(curSwarm?.workers || {});
        parsedDirectives = parsePeerDirectives(finalMessage, knownWorkers, workerName);

        if (parsedDirectives.deferred.length > 0) {
          this.store.addDeferredNotes(
            swarmId,
            parsedDirectives.deferred.map((d) => ({
              author: workerName,
              severity: d.severity,
              text: d.text,
            })),
          );
        }

        const effectiveKind =
          jobStatus === 'completed'
            ? parsedDirectives.kindOverride || postKind
            : 'error';
        postedMsg = this.store.postBoardMessage(swarmId, {
          author: workerName,
          authorType: 'codex',
          to: parsedDirectives.mentions[0] || null,
          mentions: parsedDirectives.mentions,
          kind: effectiveKind,
          summary: boardSummaryHint || `${workerName} (${resolvedModel}) finished in ${durationSec}s`,
          content: finalMessage,
          artifacts: [lastMsgPath],
        });
      } else if (errMsg) {
        postedMsg = this.store.postBoardMessage(swarmId, {
          author: workerName,
          authorType: 'codex',
          kind: 'error',
          summary: `${workerName} ${jobStatus}: ${clip(errMsg, 100)}`,
          content: errMsg,
          artifacts: [stderrLogPath],
        });
      }

      this.store.upsertJob(swarmId, jobId, {
        status: jobStatus,
        endedAt,
        durationSec,
        exitCode: code,
        threadId: jobState.parsedThreadId,
        usage: jobState.lastUsage,
        error: errMsg,
        messageId: postedMsg?.id || null,
      });

      this.store.upsertWorker(swarmId, workerName, {
        status: workerStatus,
        activeJobId: null,
        threadId: jobState.parsedThreadId || prevWorker.threadId || null,
        turnsCompleted: (prevWorker.turnsCompleted || 0) + (jobStatus === 'completed' ? 1 : 0),
        usage: totalUsage,
        lastDurationSec: durationSec,
        lastMessageId: postedMsg?.id || prevWorker.lastMessageId || null,
        lastMessagePreview: finalMessage ? finalMessage.slice(0, 800) : prevWorker.lastMessagePreview || '',
        lastError: errMsg,
        liveSummary:
          jobStatus === 'completed'
            ? `Done in ${durationSec}s (${u.output_tokens || 0} out tok)`
            : `${jobStatus}: ${clip(errMsg || '', 100)}`,
        lastEventAt: endedAt,
      });

      this.store.appendWorkerEvent(swarmId, workerName, {
        jobId,
        type: `job.${jobStatus}`,
        label: `Job ${jobStatus} (${durationSec}s)`,
        detail: postedMsg ? `Board #${postedMsg.id}` : errMsg || '',
      });

      this.emit('done', {
        swarmId,
        workerName,
        jobId,
        status: jobStatus,
        messageId: postedMsg?.id || null,
        mentions: parsedDirectives.mentions,
        deferredCount: parsedDirectives.deferred.length,
        finalMessage,
      });
    });

    // Pipe prompt through UTF-8 stdin and close stdin cleanly
    proc.stdin.on('error', () => {
      // ignore EPIPE if process exits early
    });
    proc.stdin.end(String(prompt || ''), 'utf8');

    return {
      jobId,
      pid: proc.pid,
      model: resolvedModel,
      reasoningEffort: resolvedEffort,
      sandbox,
      cwd: runCwd,
      status: 'running',
    };
  }

  stopWorker(swarmId, workerName) {
    let stoppedJobId = null;
    for (const [jobId, state] of this.activeJobs.entries()) {
      if (state.swarmId === swarmId && state.workerName === workerName) {
        state.stopRequested = true;
        killProcessTree(state.pid);
        stoppedJobId = jobId;
      }
    }
    if (!stoppedJobId) {
      const swarm = this.store.getSwarm(swarmId);
      if (swarm?.workers?.[workerName]) {
        this.store.upsertWorker(swarmId, workerName, {
          status: 'stopped',
          activeJobId: null,
          liveSummary: 'Marked stopped',
        });
      }
    }
    return { stopped: Boolean(stoppedJobId), jobId: stoppedJobId };
  }

  waitForWorkers(swarmId, workerNames = null, { timeoutSec = 45, mode = 'any' } = {}) {
    const swarm = this.store.getSwarm(swarmId);
    if (!swarm) throw new Error(`Swarm not found: ${swarmId}`);

    const targets = (workerNames && workerNames.length > 0
      ? workerNames
      : Object.values(swarm.workers || {})
          .filter((w) => w.provider === 'codex' && w.status === 'running')
          .map((w) => w.name)
    ).filter(Boolean);

    const checkSatisfied = () => {
      if (targets.length === 0) return true;
      const running = targets.filter((n) => this.isWorkerRunning(swarmId, n));
      if (mode === 'all') return running.length === 0;
      return running.length < targets.length;
    };

    if (checkSatisfied()) {
      return Promise.resolve({ satisfied: true, timedOut: false, targets });
    }

    const boundedMs = Math.max(1000, Math.min(110000, (Number(timeoutSec) || 45) * 1000));

    return new Promise((resolve) => {
      let timer = null;
      const onDone = (ev) => {
        if (ev.swarmId !== swarmId) return;
        if (checkSatisfied()) {
          cleanup();
          resolve({ satisfied: true, timedOut: false, targets });
        }
      };
      const cleanup = () => {
        if (timer) clearTimeout(timer);
        this.off('done', onDone);
      };
      this.on('done', onDone);
      timer = setTimeout(() => {
        cleanup();
        resolve({ satisfied: false, timedOut: true, targets });
      }, boundedMs);
    });
  }
}
