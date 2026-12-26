#!/usr/bin/env node
/**
 * Zero-token background watcher for Antigravity run_command.
 * Watches swarm.json until specified Codex worker(s) finish, then prints compact JSON and exits.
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
    else if (a === '--timeout') out.timeoutSec = Number(argv[++i] || 900);
  }
  return out;
}

const opts = parseArgs(process.argv.slice(2));
if (!opts.dataDir || !opts.swarm) {
  console.error('Usage: node wait-job.mjs --data-dir <dir> --swarm <swarmId> [--workers a,b] [--mode all|any] [--timeout 900]');
  process.exit(2);
}

const swarmFile = path.join(opts.dataDir, 'swarms', opts.swarm, 'swarm.json');
const deadline = Date.now() + Math.max(5, opts.timeoutSec) * 1000;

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
  return { swarmId: opts.swarm, timedOut, workers };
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

function tick() {
  const swarm = readSwarm();
  if (checkDone(swarm)) {
    console.log(JSON.stringify(summarize(swarm, false), null, 2));
    process.exit(0);
  }
  if (Date.now() >= deadline) {
    console.log(JSON.stringify(summarize(swarm, true), null, 2));
    process.exit(0);
  }
}

tick();
setInterval(tick, 1500);
