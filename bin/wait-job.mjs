#!/usr/bin/env node
/**
 * Event-driven zero-token background watcher for Antigravity run_command.
 * Uses fs.watch on the swarm directory (with a 5s fallback heartbeat) so completion
 * wakes Antigravity within ~50ms without hammering Windows file handles.
 */
import fs from 'node:fs';
import path from 'node:path';

function parseArgs(argv) {
  const out = { dataDir: '', swarm: '', workers: [], mode: 'all', timeoutSec: 900 };
  for (let i = 0; i < argv.length; i += 1) {
    const a = argv[i];
    if (a === '--data-dir') out.dataDir = argv[++i] || '';
    else if (a.startsWith('--data-dir=')) out.dataDir = a.slice('--data-dir='.length);
    else if (a === '--swarm') out.swarm = argv[++i] || '';
    else if (a.startsWith('--swarm=')) out.swarm = a.slice('--swarm='.length);
    else if (a === '--workers') out.workers = (argv[++i] || '').split(',').map((s) => s.trim()).filter(Boolean);
    else if (a.startsWith('--workers=')) out.workers = a.slice('--workers='.length).split(',').map((s) => s.trim()).filter(Boolean);
    else if (a === '--mode') out.mode = argv[++i] || 'all';
    else if (a.startsWith('--mode=')) out.mode = a.slice('--mode='.length);
    else if (a === '--timeout') out.timeoutSec = Number(argv[++i] || 900);
    else if (a.startsWith('--timeout=')) out.timeoutSec = Number(a.slice('--timeout='.length) || 900);
  }
  return out;
}

const opts = parseArgs(process.argv.slice(2));
if (!opts.dataDir || !opts.swarm) {
  console.error('Usage: node wait-job.mjs --data-dir <dir> --swarm <swarmId> [--workers a,b] [--mode all|any] [--timeout 900]');
  process.exit(2);
}

const swarmDir = path.join(opts.dataDir, 'swarms', opts.swarm);
const swarmFile = path.join(swarmDir, 'swarm.json');
const deadline = Date.now() + Math.max(5, opts.timeoutSec) * 1000;

let watcher = null;
let heartbeat = null;
let debounceTimer = null;
let exited = false;

function cleanup() {
  if (debounceTimer) clearTimeout(debounceTimer);
  if (heartbeat) clearInterval(heartbeat);
  if (watcher) {
    try {
      watcher.close();
    } catch {
      // ignore
    }
  }
}

function readSwarm() {
  try {
    return JSON.parse(fs.readFileSync(swarmFile, 'utf8'));
  } catch {
    return null;
  }
}

function summarize(swarm, timedOut) {
  const workers = Object.values(swarm?.workers || {})
    .filter((w) => opts.workers.length === 0 || opts.workers.includes(w.name))
    .map((w) => ({
      name: w.name,
      provider: w.provider,
      status: w.status,
      turnsCompleted: w.turnsCompleted || 0,
      lastMessageId: w.lastMessageId || null,
      liveSummary: w.liveSummary || '',
      lastError: w.lastError || null,
    }));
  const unreadHuman = Math.max(
    0,
    (Number(swarm?.lastHumanMessageId) || 0) - (Number(swarm?.acknowledgedHumanMessageId) || 0),
  );
  return { swarmId: opts.swarm, timedOut, unreadHumanNotes: unreadHuman, workers };
}

function checkDone(swarm) {
  if (!swarm) return false;
  const targets = opts.workers.length > 0
    ? opts.workers.map((n) => swarm.workers?.[n]).filter(Boolean)
    : Object.values(swarm.workers || {}).filter((w) => w.provider === 'codex');
  if (targets.length === 0) return true;
  const running = targets.filter((w) => w.status === 'running');
  return opts.mode === 'any' ? running.length < targets.length : running.length === 0;
}

function evaluate() {
  if (exited) return;
  const swarm = readSwarm();
  if (checkDone(swarm)) {
    exited = true;
    cleanup();
    console.log(JSON.stringify(summarize(swarm, false), null, 2));
    process.exit(0);
  }
  if (Date.now() >= deadline) {
    exited = true;
    cleanup();
    console.log(JSON.stringify(summarize(swarm, true), null, 2));
    process.exit(0);
  }
}

function scheduleEval() {
  if (exited) return;
  if (debounceTimer) clearTimeout(debounceTimer);
  debounceTimer = setTimeout(evaluate, 60);
}

evaluate();

try {
  if (fs.existsSync(swarmDir)) {
    watcher = fs.watch(swarmDir, { persistent: true }, (_ev, filename) => {
      if (!filename || String(filename).includes('swarm.json')) {
        scheduleEval();
      }
    });
    watcher.on('error', () => {
      // fall back silently to heartbeat interval
    });
  }
} catch {
  // fs.watch unavailable; heartbeat handles it
}

heartbeat = setInterval(evaluate, 5000);
