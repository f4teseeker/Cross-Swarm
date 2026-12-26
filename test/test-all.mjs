import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PLUGIN_ROOT = path.resolve(__dirname, '..');
const SERVER_PATH = path.join(PLUGIN_ROOT, 'src', 'server.mjs');
const DIST_HTML = path.join(PLUGIN_ROOT, 'dist', 'board.html');

const tmpBase = fs.mkdtempSync(path.join(os.tmpdir(), 'cross-swarm-test-'));
const dataDir = path.join(tmpBase, 'data');
const repoDir = path.join(tmpBase, 'repo');

function git(cwd, args) {
  return execFileSync('git', args, { cwd, encoding: 'utf8', windowsHide: true });
}

// Prepare temp git repo
fs.mkdirSync(repoDir, { recursive: true });
git(repoDir, ['init']);
git(repoDir, ['config', 'user.email', 'test@example.com']);
git(repoDir, ['config', 'user.name', 'Test User']);
fs.writeFileSync(path.join(repoDir, 'hello.txt'), 'line 1\nline 2\n', 'utf8');
git(repoDir, ['add', '.']);
git(repoDir, ['commit', '-m', 'init']);

console.log('1. Checking bundled MCP App HTML...');
assert.ok(fs.existsSync(DIST_HTML), 'dist/board.html must exist');
const html = fs.readFileSync(DIST_HTML, 'utf8');
assert.ok(html.includes('Cross-Swarm'), 'board.html must include app title');
assert.ok(!html.includes('/* __APP_BUNDLE__ */'), 'bundle placeholder must be replaced');
assert.ok(Buffer.byteLength(html, 'utf8') < 10 * 1024 * 1024, 'board.html must be < 10 MiB');
console.log(`   OK (${(Buffer.byteLength(html, 'utf8') / 1024).toFixed(1)} KB)`);

console.log('2. Starting MCP Server over stdio and verifying capabilities/tools/resource...');
const transport = new StdioClientTransport({
  command: process.execPath,
  args: [SERVER_PATH, `--data-dir=${dataDir}`],
});
const client = new Client({ name: 'cross-swarm-test', version: '0.1.0' }, {});
await client.connect(transport);

try {
  const { tools } = await client.listTools();
  const toolNames = tools.map((t) => t.name);
  for (const req of [
    'open_board',
    'swarm_create',
    'swarm_status',
    'worker_spawn',
    'worker_update',
    'worker_send',
    'worker_wait',
    'worker_diff',
    'worker_merge',
    'board_post',
    'board_read',
    'manual_submit',
    'app_get_state',
  ]) {
    assert.ok(toolNames.includes(req), `Missing expected tool: ${req}`);
  }
  const openBoardTool = tools.find((t) => t.name === 'open_board');
  assert.equal(openBoardTool?._meta?.ui?.resourceUri, 'ui://cross-swarm/board.html');
  assert.ok(Array.isArray(openBoardTool?._meta?.['com.google.antigravity/ui']?.entrypoints));
  assert.equal(openBoardTool?._meta?.['com.google.antigravity/ui']?.entrypoints?.[0]?.hideFloatingComposer, true);

  const appStateTool = tools.find((t) => t.name === 'app_get_state');
  assert.deepEqual(appStateTool?._meta?.ui?.visibility, ['app']);

  const { resources } = await client.listResources();
  const uiRes = resources.find((r) => r.uri === 'ui://cross-swarm/board.html');
  assert.ok(uiRes, 'ui://cross-swarm/board.html resource must be registered');
  assert.equal(uiRes.mimeType, 'text/html;profile=mcp-app');

  const readRes = await client.readResource({ uri: 'ui://cross-swarm/board.html' });
  assert.equal(readRes.contents[0].mimeType, 'text/html;profile=mcp-app');
  assert.ok(readRes.contents[0].text.length > 5000);
  console.log(`   OK (${toolNames.length} tools, UI resource verified)`);

  console.log('3. Testing swarm_create, open_board({}), Gemini worker, and Manual User slot...');
  const created = await client.callTool({
    name: 'swarm_create',
    arguments: {
      title: 'E2E Verification Swarm',
      goal: 'Verify Gemini + Codex + Manual Slot + Worktree pipeline.',
      workspace: repoDir,
    },
  });
  assert.ok(!created.isError, `swarm_create error: ${JSON.stringify(created)}`);
  const swarmId = created.structuredContent.swarm.id;
  assert.ok(swarmId.startsWith('sw-'));

  const opened = await client.callTool({ name: 'open_board', arguments: {} });
  assert.ok(!opened.isError);
  assert.equal(opened.structuredContent.swarm.id, swarmId);
  assert.ok(opened.structuredContent.swarm.workers['neon-coordinator'], 'Coordinator must be auto-registered in Gemini fleet');
  assert.equal(opened.structuredContent.swarm.workers['neon-coordinator'].provider, 'gemini');
  assert.ok(opened.structuredContent.geminiHealth?.ready, 'geminiHealth must be present');
  assert.ok(opened.structuredContent.fleetSummary?.gemini?.total >= 1, 'fleetSummary.gemini must include coordinator');

  // Register Gemini Neon subagent + stream live update via worker_update + post result
  const gem = await client.callTool({
    name: 'worker_spawn',
    arguments: {
      swarmId,
      name: 'gemini-researcher',
      provider: 'gemini',
      model: 'Gemini Neon (XHigh)',
      reasoningEffort: 'xhigh',
      phase: 'Phase 2 · Code Review',
      role: 'Codebase Researcher',
      brief: 'Inspect hello.txt',
    },
  });
  assert.ok(!gem.isError);
  assert.equal(gem.structuredContent.worker.model, 'Gemini Neon (XHigh)');
  assert.equal(gem.structuredContent.worker.reasoningEffort, 'xhigh');

  const gemUpd = await client.callTool({
    name: 'worker_update',
    arguments: {
      swarmId,
      workerName: 'gemini-researcher',
      status: 'running',
      phase: 'Phase 2 · Verifying',
      progress: 65,
      liveSummary: 'Auditing hello.txt structure',
      eventLabel: 'Read file',
      eventDetail: 'hello.txt (2 lines)',
    },
  });
  assert.ok(!gemUpd.isError);
  assert.equal(gemUpd.structuredContent.worker.progress, 65);

  const gPost = await client.callTool({
    name: 'board_post',
    arguments: {
      swarmId,
      author: 'gemini-researcher',
      authorType: 'gemini',
      kind: 'review',
      content: 'hello.txt has 2 lines.',
      markWorkerIdle: true,
    },
  });
  assert.ok(!gPost.isError);

  const afterGem = await client.callTool({ name: 'app_get_state', arguments: { swarmId } });
  assert.equal(afterGem.structuredContent.fleetSummary.gemini.total, 2);
  assert.equal(afterGem.structuredContent.fleetSummary.gemini.subagents, 1);
  assert.ok(afterGem.structuredContent.workerEvents['gemini-researcher'].length >= 3);
  assert.equal(afterGem.structuredContent.swarm.workers['gemini-researcher'].status, 'idle');

  // Spawn zero-automation manual user slot
  const manual = await client.callTool({
    name: 'worker_spawn',
    arguments: {
      swarmId,
      name: 'user-manual',
      provider: 'manual',
      role: 'Manual User Reviewer',
      brief: 'Please review hello.txt manually.',
    },
  });
  assert.ok(!manual.isError);
  const briefPath = manual.structuredContent.manual.briefPath;
  const replyPath = manual.structuredContent.manual.replyPath;
  assert.ok(fs.existsSync(briefPath), 'Manual brief file should be written');

  // Verify .cross-swarm/ was added to .git/info/exclude so git status stays clean
  const gitStatusAfterManual = git(repoDir, ['status', '--porcelain']).trim();
  assert.equal(gitStatusAfterManual, '', 'Manual workspace mirror must not dirty git status');

  // Simulate user saving manual reply into replyPath and importing via app_submit_manual
  fs.writeFileSync(replyPath, 'User manual review: looks clean and minimal.', 'utf8');
  const mSub = await client.callTool({
    name: 'app_submit_manual',
    arguments: { swarmId, workerName: 'user-manual', content: '' },
  });
  assert.ok(!mSub.isError);
  assert.ok(mSub.structuredContent.messageId > 0);
  console.log('   OK (Gemini worker + Manual slot + git exclude + reply import verified)');

  console.log('4. Testing real local Codex worker (exec + resume) & live JSONL events...');
  const codexSpawn = await client.callTool({
    name: 'worker_spawn',
    arguments: {
      swarmId,
      name: 'astra-auditor',
      provider: 'codex',
      mode: 'read-only',
      model: 'gpt-6.3-astra',
      reasoningEffort: 'low',
      role: 'Fast E2E Auditor',
      brief: 'Reply with exactly "E2E_CODEX_OK" and do not run any shell commands.',
      autoIncludeBoard: false,
    },
  });
  assert.ok(!codexSpawn.isError, `codex spawn failed: ${JSON.stringify(codexSpawn)}`);

  const w1 = await client.callTool({
    name: 'worker_wait',
    arguments: { swarmId, workerNames: ['astra-auditor'], timeoutSec: 90 },
  });
  assert.ok(!w1.isError);
  assert.equal(w1.structuredContent.satisfied, true, 'First Codex turn should finish cleanly');
  assert.equal(w1.structuredContent.details[0].status, 'idle');

  // Resume the exact same Codex worker thread
  const codexResume = await client.callTool({
    name: 'worker_send',
    arguments: {
      swarmId,
      workerName: 'astra-auditor',
      reasoningEffort: 'low',
      message: 'Reply with exactly "E2E_RESUME_OK" and do not run any shell commands.',
      autoIncludeBoard: false,
    },
  });
  assert.ok(!codexResume.isError, `codex resume failed: ${JSON.stringify(codexResume)}`);

  const w2 = await client.callTool({
    name: 'worker_wait',
    arguments: { swarmId, workerNames: ['astra-auditor'], timeoutSec: 90 },
  });
  assert.ok(!w2.isError);
  assert.equal(w2.structuredContent.satisfied, true, 'Resumed Codex turn should finish cleanly');

  const dash = await client.callTool({ name: 'app_get_state', arguments: { swarmId } });
  const astraWorker = dash.structuredContent.swarm.workers['astra-auditor'];
  assert.ok(astraWorker.threadId, 'Codex worker must persist threadId');
  assert.equal(astraWorker.turnsCompleted, 2, 'Codex worker should have 2 completed turns');
  assert.ok(dash.structuredContent.workerEvents['astra-auditor'].length >= 4, 'Live events should be recorded');
  console.log(`   OK (Codex thread ${astraWorker.threadId.slice(0, 8)} completed 2 turns with live events)`);

  console.log('5. Testing Worktree isolation, diff inspection, dry-run & clean patch merge...');
  // Test worktree module directly via MCP worktree worker (simulated edit in worktree)
  const { createWorkerWorktree } = await import('../src/worktree.mjs');
  const wt = createWorkerWorktree({
    workspace: repoDir,
    worktreesDir: path.join(dataDir, 'worktrees'),
    swarmId,
    workerName: 'astra-coder',
  });
  fs.writeFileSync(path.join(wt.worktreePath, 'hello.txt'), 'line 1\nline 2\nline 3 from worktree\n', 'utf8');
  fs.writeFileSync(path.join(wt.worktreePath, 'new_file.txt'), 'created in worktree\n', 'utf8');

  // Register this worktree worker in store so MCP tools can diff/merge it
  const swarmFile = path.join(dataDir, 'swarms', swarmId, 'swarm.json');
  const swObj = JSON.parse(fs.readFileSync(swarmFile, 'utf8'));
  swObj.workers['astra-coder'] = {
    name: 'astra-coder',
    provider: 'codex',
    role: 'Worktree Coder',
    mode: 'worktree',
    status: 'idle',
    worktree: wt,
    turnsCompleted: 1,
  };
  fs.writeFileSync(swarmFile, JSON.stringify(swObj, null, 2), 'utf8');

  const diffRes = await client.callTool({
    name: 'worker_diff',
    arguments: { swarmId, workerName: 'astra-coder' },
  });
  assert.ok(!diffRes.isError);
  assert.ok(diffRes.structuredContent.diff.includes('line 3 from worktree'));
  assert.ok(diffRes.structuredContent.diff.includes('created in worktree'));

  const dryRes = await client.callTool({
    name: 'worker_merge',
    arguments: { swarmId, workerName: 'astra-coder', strategy: 'patch', dryRun: true },
  });
  assert.ok(!dryRes.isError);
  assert.equal(dryRes.structuredContent.ok, true);

  const applyRes = await client.callTool({
    name: 'worker_merge',
    arguments: { swarmId, workerName: 'astra-coder', strategy: 'patch', dryRun: false, cleanup: true },
  });
  assert.ok(!applyRes.isError);
  assert.equal(applyRes.structuredContent.ok, true);
  assert.ok(fs.readFileSync(path.join(repoDir, 'hello.txt'), 'utf8').includes('line 3 from worktree'));
  assert.ok(fs.existsSync(path.join(repoDir, 'new_file.txt')));
  assert.ok(!fs.existsSync(wt.worktreePath), 'Worktree should be cleaned up');
  console.log('   OK (Worktree diff, dryRun check, patch apply, and cleanup verified)');

  console.log('6. Testing legacy v0.1 swarm backward compatibility (auto-synthesizing Gemini Neon Coordinator)...');
  const legacyId = 'sw-20261224-legacy';
  const legacyDir = path.join(dataDir, 'swarms', legacyId);
  fs.mkdirSync(legacyDir, { recursive: true });
  fs.writeFileSync(
    path.join(legacyDir, 'swarm.json'),
    JSON.stringify(
      {
        id: legacyId,
        title: 'Legacy Astra-Only Swarm',
        goal: 'Old v0.1 swarm without explicit Gemini coordinator node',
        workspace: repoDir,
        status: 'active',
        maxRounds: 4,
        maxConcurrentCodex: 2,
        round: 1,
        nextMessageId: 2,
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
        workers: {
          'astra-old': { name: 'astra-old', provider: 'codex', role: 'Auditor', status: 'idle', turnsCompleted: 1 },
        },
        jobs: {},
      },
      null,
      2,
    ),
    'utf8',
  );
  fs.writeFileSync(
    path.join(legacyDir, 'board.jsonl'),
    `${JSON.stringify({
      id: 1,
      ts: new Date().toISOString(),
      round: 1,
      author: 'coordinator',
      authorType: 'gemini',
      kind: 'brief',
      summary: 'Legacy brief from Gemini coordinator',
      content: 'Please audit legacy repo.',
      artifacts: [],
    })}\n`,
    'utf8',
  );
  const legSnap = await client.callTool({ name: 'app_get_state', arguments: { swarmId: legacyId } });
  assert.ok(!legSnap.isError);
  assert.ok(legSnap.structuredContent.swarm.workers['neon-coordinator'], 'Legacy swarm should auto-synthesize neon-coordinator');
  assert.equal(legSnap.structuredContent.fleetSummary.gemini.total, 1);
  assert.equal(legSnap.structuredContent.fleetSummary.codex.total, 1);
  assert.ok(legSnap.structuredContent.workerEvents['neon-coordinator'].length >= 1);
  console.log('   OK (Legacy swarm auto-enriched with Gemini Neon Coordinator)');

  console.log('\nALL CROSS-SWARM E2E TESTS PASSED!');
} finally {
  await client.close();
  fs.rmSync(tmpBase, { recursive: true, force: true });
}
