#!/usr/bin/env node
/**
 * Cross-Swarm v0.4.0 Zero-MCP Peer Bridge CLI (`bin/cs.mjs`).
 *
 * Allows Antigravity native `/swarm` Gemini workers (which do not mount MCP servers)
 * AND Codex workers to interact directly as equal peers on the shared Cross-Swarm board:
 *   - read / post / @mention / challenge / question
 *   - park non-blocking P2/P3 details into Deferred Notes (Parking Lot)
 *   - queue direct peer route requests to wake a Codex peer (handled by server.mjs)
 *   - run deterministic 0-token Style Gate checks (`style-check`)
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { SwarmStore, sanitizeName } from '../src/store.mjs';
import { runStyleCheck } from '../src/style-checker.mjs';

const KNOWN_CMDS = new Set(['status', 'read', 'post', 'inbox', 'defer', 'route', 'style-check', 'help']);

function parseArgs(argv) {
  let cmd = null;
  const flags = {};
  for (let i = 0; i < argv.length; i += 1) {
    const a = argv[i];
    if (!a.startsWith('-')) {
      if (!cmd) cmd = a;
      continue;
    }
    if (!a.startsWith('--')) continue;
    const eq = a.indexOf('=');
    if (eq !== -1) {
      flags[a.slice(2, eq)] = a.slice(eq + 1);
    } else {
      const key = a.slice(2);
      const next = argv[i + 1];
      if (next !== undefined && !next.startsWith('--') && (cmd || !KNOWN_CMDS.has(next))) {
        flags[key] = next;
        i += 1;
      } else {
        flags[key] = true;
      }
    }
  }
  return { cmd: cmd || 'help', flags };
}

function resolveDataDir(flags) {
  if (flags['data-dir']) return path.resolve(String(flags['data-dir']));
  if (process.env.CROSS_SWARM_DATA_DIR) return path.resolve(process.env.CROSS_SWARM_DATA_DIR);
  if (process.env.PLUGIN_DATA) return path.resolve(process.env.PLUGIN_DATA);
  // Default Antigravity plugin persistent data directory fallback
  const agyPluginData = path.join(os.homedir(), '.gemini', 'config', 'plugin-data', 'cross-swarm');
  if (fs.existsSync(path.join(agyPluginData, 'swarms'))) return agyPluginData;
  return path.join(os.homedir(), '.cross-swarm', 'data');
}

function resolveSwarmId(store, flags) {
  const explicit = flags.swarm ? String(flags.swarm) : null;
  const ws = flags.workspace ? String(flags.workspace) : process.cwd();
  const id = store.resolveSwarmId(explicit, ws);
  if (!id) throw new Error('No active Cross-Swarm found. Pass --swarm <id> or --data-dir <dir>.');
  return id;
}

function outJson(obj) {
  process.stdout.write(`${JSON.stringify(obj, null, 2)}\n`);
}

function printHelp() {
  console.log(`Cross-Swarm Peer Bridge CLI (v0.4.0)

Usage:
  node bin/cs.mjs <command> [options]

Global Options:
  --data-dir <path>      Cross-Swarm data directory (or set CROSS_SWARM_DATA_DIR / PLUGIN_DATA)
  --swarm <swarmId>      Target swarm ID (defaults to latest matching workspace)

Commands:
  status                 Show swarm roster, governance, deferred notes count, and Style Gate state
  read                   Read recent board messages (--since <id> --limit <n> --author <name>)
  post                   Post peer message to board (--author <name> --kind update|challenge|question|review|contract|verdict --content "..."|--file <path> [--to <peer>] [--mentions a,b] [--pin])
  inbox                  Read unread peer @mentions/challenges for a peer (--peer <name> [--ack])
  defer                  Park non-blocking P2/P3 nitpick (--author <name> --text "..." [--severity P2|P3] [--target <worker>])
  route                  Request server.mjs to auto-wake a Codex peer (--from <name> --to <codexWorker> --message "...")
  style-check            Run 0-token Style Gate check (--file <path>|--text "..." [--profile academic-en|concise-cn|custom] [--guide <md/json>] [--config <json>] [--record])`);
}

function main() {
  const { cmd, flags } = parseArgs(process.argv.slice(2));
  if (cmd === 'help' || flags.help) {
    printHelp();
    return;
  }

  const dataDir = resolveDataDir(flags);
  const store = new SwarmStore(dataDir);

  if (cmd === 'status') {
    const swarmId = resolveSwarmId(store, flags);
    const swarm = store.getSwarm(swarmId);
    const openDeferred = (swarm.deferredNotes || []).filter((n) => n.status === 'open').length;
    outJson({
      swarmId: swarm.id,
      title: swarm.title,
      topology: swarm.topology || 'peer',
      round: `${swarm.round}/${swarm.maxRounds}`,
      governance: swarm.governance,
      styleGate: swarm.styleGate || null,
      openDeferredNotes: openDeferred,
      workers: Object.values(swarm.workers || {}).map((w) => ({
        name: w.name,
        provider: w.provider,
        model: w.model,
        status: w.status,
        phase: w.phase || null,
        turns: w.turnsCompleted || 0,
      })),
    });
    return;
  }

  if (cmd === 'read') {
    const swarmId = resolveSwarmId(store, flags);
    const sinceId = Number(flags.since || 0);
    const limit = Number(flags.limit || 20);
    const author = flags.author ? String(flags.author) : null;
    const msgs = store.readBoard(swarmId, { sinceId, limit, author });
    outJson({ swarmId, count: msgs.length, messages: msgs });
    return;
  }

  if (cmd === 'post') {
    const swarmId = resolveSwarmId(store, flags);
    const author = sanitizeName(flags.author || 'peer');
    const authorType = String(flags['author-type'] || 'gemini');
    const kind = String(flags.kind || 'update');
    const to = flags.to ? sanitizeName(String(flags.to).replace(/^@/, '')) : null;
    const mentions = flags.mentions
      ? String(flags.mentions)
          .split(',')
          .map((s) => s.trim().replace(/^@/, ''))
          .filter(Boolean)
          .map(sanitizeName)
      : [];
    if (to && !mentions.includes(to)) mentions.push(to);

    let content = flags.content ? String(flags.content) : '';
    if (!content && flags.file) {
      content = fs.readFileSync(path.resolve(String(flags.file)), 'utf8');
    }
    if (!content.trim()) {
      throw new Error('post requires --content "..." or --file <path>.');
    }
    const summary = flags.summary ? String(flags.summary) : '';
    const pinned = Boolean(flags.pin);

    const swarm = store.getSwarm(swarmId);
    if (!swarm.workers?.[author]) {
      store.upsertWorker(swarmId, author, {
        provider: authorType === 'codex' ? 'codex' : 'gemini',
        role: 'Peer Swarm Member',
        mode: 'peer',
        model: authorType === 'codex' ? 'gpt-6.3-astra' : 'Gemini Peer',
        status: 'idle',
        turnsCompleted: 1,
        liveSummary: summary || content.slice(0, 110),
        createdAt: new Date().toISOString(),
      });
    }

    const msg = store.postBoardMessage(swarmId, {
      author,
      authorType,
      to,
      mentions,
      kind,
      pinned,
      summary,
      content,
    });
    store.appendWorkerEvent(swarmId, author, {
      type: `peer.${kind}`,
      label: to ? `Peer ${kind} -> @${to}` : `Peer ${kind} (#${msg.id})`,
      detail: msg.summary,
    });
    outJson({ ok: true, swarmId, message: msg });
    return;
  }

  if (cmd === 'inbox') {
    const swarmId = resolveSwarmId(store, flags);
    const peer = sanitizeName(flags.peer || 'neon-coordinator');
    const items = store.getUnreadPeerFeedback(swarmId, peer);
    if (flags.ack && items.length) {
      const maxId = Math.max(...items.map((m) => Number(m.id) || 0));
      store.ackPeerFeedback(swarmId, peer, maxId);
    }
    outJson({ swarmId, peer, unreadCount: items.length, messages: items });
    return;
  }

  if (cmd === 'defer') {
    const swarmId = resolveSwarmId(store, flags);
    const author = sanitizeName(flags.author || 'peer');
    const severity = String(flags.severity || 'P3').toUpperCase() === 'P2' ? 'P2' : 'P3';
    const text = String(flags.text || '').trim();
    if (!text) throw new Error('defer requires --text "...".');
    const targetWorker = flags.target ? sanitizeName(String(flags.target)) : null;
    const added = store.addDeferredNotes(swarmId, [{ author, severity, text, targetWorker }]);
    outJson({ ok: true, swarmId, deferred: added[0] });
    return;
  }

  if (cmd === 'route') {
    const swarmId = resolveSwarmId(store, flags);
    const from = sanitizeName(flags.from || 'gemini-peer');
    const to = sanitizeName(String(flags.to || '').replace(/^@/, ''));
    const message = String(flags.message || '').trim();
    if (!to || !message) throw new Error('route requires --to <codexWorker> and --message "...".');
    const req = store.queuePeerRouteRequest(swarmId, { from, to, message });
    outJson({ ok: true, swarmId, request: req });
    return;
  }

  if (cmd === 'style-check') {
    const filePath = flags.file ? String(flags.file) : null;
    const text = flags.text ? String(flags.text) : '';
    if (!filePath && !text) throw new Error('style-check requires --file <path> or --text "...".');

    let swarmId = null;
    let sw = null;
    let profile = flags.profile ? String(flags.profile) : null;
    let styleGuidePath = flags.guide ? String(flags.guide) : null;
    const styleConfigPath = flags.config ? String(flags.config) : null;

    if (flags.record || flags.swarm || !profile) {
      try {
        swarmId = resolveSwarmId(store, flags);
        sw = store.getSwarm(swarmId);
        if (!profile) profile = sw?.governance?.styleProfile && sw.governance.styleProfile !== 'none' ? sw.governance.styleProfile : 'academic-en';
        if (!styleGuidePath) styleGuidePath = sw?.governance?.styleGuidePath || null;
      } catch {
        if (!profile) profile = 'academic-en';
      }
    }

    const report = runStyleCheck({
      text,
      filePath,
      profile,
      styleGuidePath,
      styleConfigPath,
      workspace: flags.workspace ? String(flags.workspace) : sw?.workspace || process.cwd(),
    });
    if (flags.record && swarmId) {
      store.updateStyleGate(swarmId, {
        profile: report.profile,
        guidePath: report.styleGuidePath,
        status: report.passed ? 'pass' : 'needs_purification',
        lastCheckAt: new Date().toISOString(),
        targetFile: report.targetFile,
        score: report.score,
        summary: report.summary,
        issuesCount: report.issues.length,
      });
    }
    outJson(report);
    return;
  }

  throw new Error(`Unknown command: ${cmd}. Run with --help.`);
}

try {
  main();
} catch (err) {
  console.error(err?.message || String(err));
  process.exit(1);
}
