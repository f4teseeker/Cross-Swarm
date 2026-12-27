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
const HOOK_SCRIPT = path.join(PLUGIN_ROOT, 'bin', 'hook-telemetry.mjs');
const WAIT_SCRIPT = path.join(PLUGIN_ROOT, 'bin', 'wait-job.mjs');
const DIST_HTML = path.join(PLUGIN_ROOT, 'dist', 'board.html');

const tmpBase = fs.mkdtempSync(path.join(os.tmpdir(), 'cross-swarm-test-'));
const dataDir = path.join(tmpBase, 'data');
const repoDir = path.join(tmpBase, 'repo');

function git(cwd, args) {
  return execFileSync('git', args, { cwd, encoding: 'utf8', windowsHide: true });
}

function runHook(payload) {
  const out = execFileSync(process.execPath, [HOOK_SCRIPT], {
    input: JSON.stringify(payload),
    env: { ...process.env, PLUGIN_DATA: dataDir },
    encoding: 'utf8',
    windowsHide: true,
  });
  return JSON.parse(out.trim() || '{}');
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
assert.ok(html.includes('Strict Gate'), 'board.html must include v0.3 governance UI');
assert.ok(html.includes('严格门禁'), 'board.html must include Simplified Chinese UI translations');
assert.ok(!html.includes('/* __APP_BUNDLE__ */'), 'bundle placeholder must be replaced');
assert.ok(Buffer.byteLength(html, 'utf8') < 10 * 1024 * 1024, 'board.html must be < 10 MiB');
console.log(`   OK (${(Buffer.byteLength(html, 'utf8') / 1024).toFixed(1)} KB)`);

console.log('2. Starting MCP Server over stdio and verifying capabilities/tools/resource...');
const transport = new StdioClientTransport({
  command: process.execPath,
  args: [SERVER_PATH, `--data-dir=${dataDir}`],
});
const client = new Client({ name: 'cross-swarm-test', version: '0.3.0' }, {});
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
    'gate_review',
    'worker_diff',
    'worker_merge',
    'board_post',
    'board_read',
    'manual_submit',
    'app_get_state',
    'app_approve_merge',
    'app_set_governance',
    'app_set_worker_status',
    'app_set_preferences',
    'app_delete_swarm',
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

  console.log('3. Testing swarm_create, pinned lossless contract, Gemini worker, and Manual User slot...');
  const created = await client.callTool({
    name: 'swarm_create',
    arguments: {
      title: 'E2E v0.3 Verification Swarm',
      goal: 'Verify Hard Gates + Territory Locks + Hooks + Codex + Manual Slot pipeline.',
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
  assert.equal(opened.structuredContent.swarm.governance.requireDryRunBeforeMerge, true);
  assert.equal(opened.structuredContent.swarm.governance.strictGate, false);

  // Post a pinned interface contract & verify lossless Markdown archive
  const contractRes = await client.callTool({
    name: 'board_post',
    arguments: {
      swarmId,
      author: 'neon-coordinator',
      authorType: 'gemini',
      kind: 'contract',
      summary: 'Interface Contract v1',
      content: 'Contract details:\n' + 'Do not break hello.txt line 1-2.\n'.repeat(25),
    },
  });
  assert.ok(!contractRes.isError);
  assert.equal(contractRes.structuredContent.message.pinned, true, 'contract messages must auto-pin');
  assert.ok(contractRes.structuredContent.message.fullPath, 'contract messages must archive full Markdown');
  assert.ok(fs.existsSync(contractRes.structuredContent.message.fullPath), 'archived Markdown file must exist on disk');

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
  assert.ok(afterGem.structuredContent.fleetSummary.governance.pinnedCount >= 2);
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
  console.log('   OK (Pinned lossless contract + Gemini worker + Manual slot + git exclude verified)');

  console.log('4. Testing real local Codex worker (exec + resume), live events, and fs.watch wait-job...');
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

  const waitOut = execFileSync(
    process.execPath,
    [WAIT_SCRIPT, '--data-dir', dataDir, '--swarm', swarmId, '--workers', 'astra-auditor'],
    { encoding: 'utf8', windowsHide: true },
  );
  const waitJson = JSON.parse(waitOut.trim());
  assert.equal(waitJson.swarmId, swarmId);
  assert.equal(waitJson.timedOut, false);
  assert.equal(typeof waitJson.unreadHumanNotes, 'number');

  const dash = await client.callTool({ name: 'app_get_state', arguments: { swarmId } });
  const astraWorker = dash.structuredContent.swarm.workers['astra-auditor'];
  assert.ok(astraWorker.threadId, 'Codex worker must persist threadId');
  assert.equal(astraWorker.turnsCompleted, 2, 'Codex worker should have 2 completed turns');
  assert.ok(dash.structuredContent.workerEvents['astra-auditor'].length >= 4, 'Live events should be recorded');
  console.log(`   OK (Codex thread ${astraWorker.threadId.slice(0, 8)} completed 2 turns + wait-job verified)`);

  console.log('5. Testing Territory Locks, Separation-of-Powers Gate, Fingerprint Invalidation, and Merge...');
  const { createWorkerWorktree } = await import('../src/worktree.mjs');
  const wt = createWorkerWorktree({
    workspace: repoDir,
    worktreesDir: path.join(dataDir, 'worktrees'),
    swarmId,
    workerName: 'astra-coder',
  });
  fs.writeFileSync(path.join(wt.worktreePath, 'hello.txt'), 'line 1\nline 2\nline 3 from worktree\n', 'utf8');
  fs.writeFileSync(path.join(wt.worktreePath, 'new_file.txt'), 'created in worktree\n', 'utf8');
  fs.writeFileSync(path.join(wt.worktreePath, 'forbidden.txt'), 'out of bounds\n', 'utf8');

  // Register this worktree worker with ownedPaths territory lock
  const swarmFile = path.join(dataDir, 'swarms', swarmId, 'swarm.json');
  const swObj = JSON.parse(fs.readFileSync(swarmFile, 'utf8'));
  swObj.workers['astra-coder'] = {
    name: 'astra-coder',
    provider: 'codex',
    role: 'Worktree Coder',
    mode: 'worktree',
    ownedPaths: ['hello.txt', 'new_file.txt'],
    status: 'idle',
    worktree: wt,
    mergeGate: { lastDryRun: null, auditVerdict: null, humanApprovedFingerprint: null },
    turnsCompleted: 1,
  };
  fs.writeFileSync(swarmFile, JSON.stringify(swObj, null, 2), 'utf8');

  // 5a. Territory overlap rejection on worker_spawn
  const overlapSpawn = await client.callTool({
    name: 'worker_spawn',
    arguments: {
      swarmId,
      name: 'astra-overlap',
      provider: 'codex',
      mode: 'worktree',
      ownedPaths: ['hello.txt'],
      role: 'Conflicting Coder',
      brief: 'Should be rejected before spawning',
    },
  });
  assert.equal(overlapSpawn.isError, true, 'Overlapping ownedPaths must be rejected');
  assert.ok(overlapSpawn.content[0].text.includes('Territory lock conflict'));

  // 5b. Out-of-bounds edit detection in worker_diff & rejection in worker_merge(dryRun=true)
  const diffViolation = await client.callTool({
    name: 'worker_diff',
    arguments: { swarmId, workerName: 'astra-coder' },
  });
  assert.ok(!diffViolation.isError);
  assert.deepEqual(diffViolation.structuredContent.territoryViolations, ['forbidden.txt']);

  const dryBlockedByTerritory = await client.callTool({
    name: 'worker_merge',
    arguments: { swarmId, workerName: 'astra-coder', strategy: 'patch', dryRun: true },
  });
  assert.equal(dryBlockedByTerritory.isError, true, 'Out-of-bounds edit must block dryRun');
  assert.ok(dryBlockedByTerritory.content[0].text.includes('Territory lock violation'));

  // Remove out-of-bounds file
  fs.unlinkSync(path.join(wt.worktreePath, 'forbidden.txt'));

  // 5c. Hard-block merge BEFORE dryRun=true passes
  const applyBeforeDry = await client.callTool({
    name: 'worker_merge',
    arguments: { swarmId, workerName: 'astra-coder', strategy: 'patch', dryRun: false },
  });
  assert.equal(applyBeforeDry.isError, true, 'Apply before dryRun=true must be blocked');
  assert.ok(applyBeforeDry.content[0].text.includes('Merge Gate BLOCKED'));

  // 5d. Run dryRun=true cleanly
  const diffRes = await client.callTool({
    name: 'worker_diff',
    arguments: { swarmId, workerName: 'astra-coder' },
  });
  assert.ok(!diffRes.isError);
  assert.equal(diffRes.structuredContent.territoryViolations.length, 0);
  assert.ok(diffRes.structuredContent.diff.includes('line 3 from worktree'));

  const dryRes = await client.callTool({
    name: 'worker_merge',
    arguments: { swarmId, workerName: 'astra-coder', strategy: 'patch', dryRun: true },
  });
  assert.ok(!dryRes.isError);
  assert.equal(dryRes.structuredContent.ok, true);

  // 5e. Separation-of-powers: self-audit rejected
  const selfAudit = await client.callTool({
    name: 'gate_review',
    arguments: {
      swarmId,
      workerName: 'astra-coder',
      reviewer: 'astra-coder',
      verdict: 'pass',
      summary: 'Self approval attempt',
    },
  });
  assert.equal(selfAudit.isError, true, 'Coder must not audit its own worktree');
  assert.ok(selfAudit.content[0].text.includes('Separation-of-powers'));

  // 5f. Independent auditor BLOCK vetoes merge even with strictGate=false
  const blockReview = await client.callTool({
    name: 'gate_review',
    arguments: {
      swarmId,
      workerName: 'astra-coder',
      reviewer: 'astra-auditor',
      verdict: 'block',
      summary: 'Found edge-case bug',
    },
  });
  assert.ok(!blockReview.isError);

  const vetoedApply = await client.callTool({
    name: 'worker_merge',
    arguments: { swarmId, workerName: 'astra-coder', strategy: 'patch', dryRun: false },
  });
  assert.equal(vetoedApply.isError, true, 'BLOCK verdict must veto worker_merge');
  assert.ok(vetoedApply.content[0].text.includes('Merge Gate VETOED'));

  // 5g. Enable strictGate, issue independent PASS, then mutate file to verify fingerprint invalidation
  const govOn = await client.callTool({
    name: 'app_set_governance',
    arguments: { swarmId, strictGate: true },
  });
  assert.ok(!govOn.isError);
  assert.equal(govOn.structuredContent.governance.strictGate, true);

  const passReview = await client.callTool({
    name: 'gate_review',
    arguments: {
      swarmId,
      workerName: 'astra-coder',
      reviewer: 'astra-auditor',
      verdict: 'pass',
      summary: 'Bug fixed and verified',
    },
  });
  assert.ok(!passReview.isError);

  // Mutate worktree post-audit -> old dryRun & audit fingerprints become stale!
  fs.writeFileSync(path.join(wt.worktreePath, 'hello.txt'), 'line 1\nline 2\nline 3 from worktree (v2)\n', 'utf8');
  const staleDryBlock = await client.callTool({
    name: 'worker_merge',
    arguments: { swarmId, workerName: 'astra-coder', strategy: 'patch', dryRun: false },
  });
  assert.equal(staleDryBlock.isError, true, 'Post-audit edit must invalidate dryRun fingerprint');

  // Re-run dryRun for v2 -> still blocked by strictGate because audit fp is stale!
  const dryRes2 = await client.callTool({
    name: 'worker_merge',
    arguments: { swarmId, workerName: 'astra-coder', strategy: 'patch', dryRun: true },
  });
  assert.ok(!dryRes2.isError);

  const strictBlocked = await client.callTool({
    name: 'worker_merge',
    arguments: { swarmId, workerName: 'astra-coder', strategy: 'patch', dryRun: false },
  });
  assert.equal(strictBlocked.isError, true, 'strictGate must block stale audit fingerprint');
  assert.ok(strictBlocked.content[0].text.includes('Strict Merge Gate BLOCKED'));

  // 5h. Human Boss clicks "Approve Merge" in dashboard -> unlocks strictGate for current fingerprint!
  const humanApprove = await client.callTool({
    name: 'app_approve_merge',
    arguments: { swarmId, workerName: 'astra-coder', approved: true },
  });
  assert.ok(!humanApprove.isError);

  const applyRes = await client.callTool({
    name: 'worker_merge',
    arguments: { swarmId, workerName: 'astra-coder', strategy: 'patch', dryRun: false, cleanup: true },
  });
  assert.ok(!applyRes.isError, `Merge should succeed after human approval: ${JSON.stringify(applyRes)}`);
  assert.equal(applyRes.structuredContent.ok, true);
  assert.ok(fs.readFileSync(path.join(repoDir, 'hello.txt'), 'utf8').includes('line 3 from worktree (v2)'));
  assert.ok(fs.existsSync(path.join(repoDir, 'new_file.txt')));
  assert.ok(!fs.existsSync(wt.worktreePath), 'Worktree should be cleaned up');
  console.log('   OK (Territory locks, separation of powers, BLOCK veto, strictGate, fp invalidation & human approval verified)');

  console.log('6. Testing sinceVersion delta polling & Antigravity Lifecycle Hooks (bin/hook-telemetry.mjs)...');
  // Ensure coordinator is idle so sinceVersion fast-path triggers
  await client.callTool({
    name: 'app_set_worker_status',
    arguments: { swarmId, workerName: 'neon-coordinator', status: 'idle' },
  });
  const snapFull = await client.callTool({ name: 'app_get_state', arguments: { swarmId } });
  const ver = snapFull.structuredContent.stateVersion;
  assert.ok(ver > 0);
  const snapDelta = await client.callTool({
    name: 'app_get_state',
    arguments: { swarmId, sinceVersion: ver },
  });
  assert.equal(snapDelta.structuredContent.unchanged, true, 'Idle swarm with matching stateVersion must return unchanged=true');

  // 6-pref. Verify UI language preference persistence (zh-CN / en)
  const prefSet = await client.callTool({
    name: 'app_set_preferences',
    arguments: { lang: 'zh-CN' },
  });
  assert.ok(!prefSet.isError);
  assert.equal(prefSet.structuredContent.preferences.lang, 'zh-CN');
  const snapPref = await client.callTool({ name: 'app_get_state', arguments: { swarmId } });
  assert.equal(snapPref.structuredContent.preferences.lang, 'zh-CN');

  // 6a. PostToolUse hook auto-tracks invoke_subagent
  const postHookOut = runHook({
    hookEventName: 'PostToolUse',
    cwd: repoDir,
    conversationId: 'conv-e2e-hook',
    toolCall: {
      name: 'invoke_subagent',
      args: {
        Role: 'Hook Auto Researcher',
        Model: 'Gemini Hydrogen (High)',
        Prompt: 'Inspect methodology section automatically',
      },
    },
  });
  assert.deepEqual(postHookOut, {});
  const afterHook = await client.callTool({ name: 'app_get_state', arguments: { swarmId } });
  const autoWorker = afterHook.structuredContent.swarm.workers['sub-hook-auto-researcher'];
  assert.ok(autoWorker, 'PostToolUse hook must auto-register Gemini subagent');
  assert.equal(autoWorker.autoTrackedByHook, true);
  assert.equal(autoWorker.status, 'running');

  // 6b. PreInvocation hook injects unread Human Steering Notes exactly once
  await client.callTool({
    name: 'app_post_human_note',
    arguments: { swarmId, content: 'STOP and switch tolerance to 0.01 immediately.' },
  });
  const preHook1 = runHook({
    hookEventName: 'PreInvocation',
    cwd: repoDir,
    conversationId: 'conv-e2e-hook',
  });
  assert.ok(Array.isArray(preHook1.injectSteps) && preHook1.injectSteps.length === 1, 'PreInvocation must inject unread human note');
  assert.ok(preHook1.injectSteps[0].systemMessage.systemMessage.includes('switch tolerance to 0.01'));

  const preHook2 = runHook({
    hookEventName: 'PreInvocation',
    cwd: repoDir,
    conversationId: 'conv-e2e-hook',
  });
  assert.deepEqual(preHook2, {}, 'Second PreInvocation must not re-inject already acknowledged human note');

  // 6c. Stop hook transitions running neon-coordinator to idle when no workers run
  await client.callTool({
    name: 'app_set_worker_status',
    arguments: { swarmId, workerName: 'sub-hook-auto-researcher', status: 'idle' },
  });
  await client.callTool({
    name: 'worker_update',
    arguments: { swarmId, workerName: 'neon-coordinator', status: 'running', liveSummary: 'Working...' },
  });
  const stopHookOut = runHook({
    hookEventName: 'Stop',
    cwd: repoDir,
    conversationId: 'conv-e2e-hook',
  });
  assert.deepEqual(stopHookOut, {});
  const afterStop = await client.callTool({ name: 'app_get_state', arguments: { swarmId } });
  assert.equal(afterStop.structuredContent.swarm.workers['neon-coordinator'].status, 'idle', 'Stop hook must clear running coordinator');
  console.log('   OK (Delta polling + PostToolUse + PreInvocation human injection + Stop hooks verified)');

  console.log('7. Testing legacy v0.1 swarm backward compatibility (auto-synthesizing Gemini Neon Coordinator)...');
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

  console.log('8. Testing app_delete_swarm (safe deletion, path-traversal guard & fallback)...');
  const badDel = await client.callTool({
    name: 'app_delete_swarm',
    arguments: { swarmId: '../escape' },
  });
  assert.equal(badDel.isError, true, 'Path-traversal swarmId must be rejected');

  const delLegacy = await client.callTool({
    name: 'app_delete_swarm',
    arguments: { swarmId: legacyId },
  });
  assert.ok(!delLegacy.isError, `app_delete_swarm failed: ${JSON.stringify(delLegacy)}`);
  assert.equal(delLegacy.structuredContent.deletedId, legacyId);
  assert.ok(!fs.existsSync(legacyDir), 'Deleted swarm directory must be removed from disk');
  assert.ok(fs.existsSync(path.join(repoDir, 'hello.txt')), 'Project workspace files must remain untouched');

  // Verify requesting deleted swarmId gracefully falls back to remaining swarm
  const fallbackSnap = await client.callTool({ name: 'app_get_state', arguments: { swarmId: legacyId } });
  assert.ok(!fallbackSnap.isError);
  assert.equal(fallbackSnap.structuredContent.swarm.id, swarmId);
  assert.ok(!fallbackSnap.structuredContent.swarms.some((s) => s.id === legacyId));
  console.log('   OK (Safe session deletion, path guard & graceful fallback verified)');

  console.log('\nALL CROSS-SWARM v0.3.1 E2E TESTS PASSED!');
} finally {
  await client.close();
  fs.rmSync(tmpBase, { recursive: true, force: true });
}
