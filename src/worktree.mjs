import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { pathMatchesOwned } from './store.mjs';

function runGit(cwd, args, { allowFail = false, input = undefined } = {}) {
  try {
    const stdout = execFileSync('git', args, {
      cwd,
      encoding: 'utf8',
      input,
      maxBuffer: 16 * 1024 * 1024,
      windowsHide: true,
      stdio: ['pipe', 'pipe', 'pipe'],
    });
    return { ok: true, stdout, stderr: '' };
  } catch (err) {
    if (allowFail) {
      return {
        ok: false,
        stdout: err.stdout ? String(err.stdout) : '',
        stderr: err.stderr ? String(err.stderr) : err.message,
        status: err.status,
      };
    }
    const detail = err.stderr ? String(err.stderr).trim() : err.message;
    throw new Error(`git ${args.join(' ')} failed: ${detail}`);
  }
}

export function inspectGitRepo(workspace) {
  const res = runGit(workspace, ['rev-parse', '--show-toplevel'], { allowFail: true });
  if (!res.ok) return { isGit: false };
  const topLevel = path.resolve(res.stdout.trim());
  const head = runGit(topLevel, ['rev-parse', 'HEAD'], { allowFail: true });
  const branch = runGit(topLevel, ['rev-parse', '--abbrev-ref', 'HEAD'], { allowFail: true });
  const status = runGit(topLevel, ['status', '--porcelain'], { allowFail: true });
  const dirtyLines = (status.stdout || '').split(/\r?\n/).filter(Boolean);
  return {
    isGit: true,
    topLevel,
    headCommit: head.ok ? head.stdout.trim() : null,
    branch: branch.ok ? branch.stdout.trim() : null,
    dirtyCount: dirtyLines.length,
  };
}

export function createWorkerWorktree({ workspace, worktreesDir, swarmId, workerName }) {
  const repo = inspectGitRepo(workspace);
  if (!repo.isGit || !repo.headCommit) {
    throw new Error(`Cannot create git worktree: "${workspace}" is not a git repository with a HEAD commit.`);
  }

  const branch = `cross-swarm/${swarmId}/${workerName}`;
  const worktreePath = path.join(worktreesDir, swarmId, workerName);
  fs.mkdirSync(path.dirname(worktreePath), { recursive: true });

  if (fs.existsSync(worktreePath)) {
    throw new Error(`Worktree path already exists: ${worktreePath}`);
  }

  let finalBranch = branch;
  const check = runGit(repo.topLevel, ['show-ref', '--verify', `refs/heads/${finalBranch}`], { allowFail: true });
  if (check.ok) {
    finalBranch = `${branch}-${Date.now().toString(36).slice(-4)}`;
  }

  runGit(repo.topLevel, ['worktree', 'add', '-b', finalBranch, worktreePath, repo.headCommit]);

  return {
    topLevel: repo.topLevel,
    worktreePath,
    branch: finalBranch,
    baseCommit: repo.headCommit,
    baseBranch: repo.branch,
    dirtyWarning:
      repo.dirtyCount > 0
        ? `Main workspace had ${repo.dirtyCount} uncommitted/untracked item(s). Worktree starts cleanly from HEAD (${repo.headCommit.slice(0, 8)}).`
        : null,
  };
}

export function computeWorktreeFingerprint(worktreePath, baseCommit) {
  if (!worktreePath || !fs.existsSync(worktreePath)) return null;
  const status = runGit(worktreePath, ['status', '--porcelain'], { allowFail: true }).stdout || '';
  const diff = runGit(worktreePath, ['diff', baseCommit || 'HEAD'], { allowFail: true }).stdout || '';
  const head = runGit(worktreePath, ['rev-parse', 'HEAD'], { allowFail: true }).stdout || '';
  const h = crypto.createHash('sha256').update(`${head}\n---\n${status}\n---\n${diff}`);
  const untracked = status
    .split(/\r?\n/)
    .filter((l) => l.startsWith('?? '))
    .map((l) => l.slice(3).trim())
    .sort();
  for (const rel of untracked) {
    const abs = path.join(worktreePath, rel);
    h.update(`\n--untracked:${rel}\n`);
    try {
      const st = fs.statSync(abs);
      if (st.isFile() && st.size <= 1024 * 1024) {
        h.update(fs.readFileSync(abs));
      } else {
        h.update(`size:${st.size}:mtime:${st.mtimeMs}`);
      }
    } catch {
      h.update('unreadable');
    }
  }
  return h.digest('hex').slice(0, 16);
}

export function checkTerritoryViolations(changedFiles, ownedPaths) {
  if (!Array.isArray(ownedPaths) || ownedPaths.length === 0) return [];
  return (changedFiles || []).filter((f) => !pathMatchesOwned(f, ownedPaths));
}

export function getWorktreeDiff(worktreePath, baseCommit, { maxChars = 16000, ownedPaths = null } = {}) {
  if (!worktreePath || !fs.existsSync(worktreePath)) {
    return { exists: false, summary: 'Worktree directory not found.', files: [], diff: '', territoryViolations: [] };
  }

  const statusRes = runGit(worktreePath, ['status', '--porcelain'], { allowFail: true });
  const statusLines = (statusRes.stdout || '').split(/\r?\n/).filter(Boolean);
  const untracked = statusLines
    .filter((l) => l.startsWith('?? '))
    .map((l) => l.slice(3).trim());

  const ref = baseCommit || 'HEAD';
  const statRes = runGit(worktreePath, ['diff', '--stat', ref], { allowFail: true });
  const diffRes = runGit(worktreePath, ['diff', ref], { allowFail: true });
  const trackedNamesRes = runGit(worktreePath, ['diff', '--name-only', ref], { allowFail: true });
  const changedFiles = Array.from(
    new Set([
      ...(trackedNamesRes.stdout || '').split(/\r?\n/).filter(Boolean),
      ...untracked,
    ]),
  );

  let combinedDiff = diffRes.stdout || '';

  for (const rel of untracked.slice(0, 20)) {
    const abs = path.join(worktreePath, rel);
    try {
      const st = fs.statSync(abs);
      if (st.isFile() && st.size <= 64 * 1024) {
        const text = fs.readFileSync(abs, 'utf8');
        if (!text.includes('\u0000')) {
          combinedDiff += `\n--- /dev/null\n+++ b/${rel} (untracked, ${st.size} bytes)\n`;
          combinedDiff += text
            .split(/\r?\n/)
            .slice(0, 120)
            .map((line) => `+${line}`)
            .join('\n');
          combinedDiff += '\n';
        } else {
          combinedDiff += `\n[Binary untracked file: ${rel} (${st.size} bytes)]\n`;
        }
      }
    } catch {
      // ignore unreadable
    }
  }

  const territoryViolations = checkTerritoryViolations(changedFiles, ownedPaths);
  const truncated = combinedDiff.length > maxChars;
  return {
    exists: true,
    changedCount: statusLines.length || changedFiles.length,
    changedFiles,
    territoryViolations,
    fingerprint: computeWorktreeFingerprint(worktreePath, baseCommit),
    statusLines,
    untracked,
    stat: (statRes.stdout || '').trim(),
    diff: truncated ? `${combinedDiff.slice(0, maxChars)}\n... [truncated ${combinedDiff.length - maxChars} chars]` : combinedDiff,
    truncated,
    totalDiffChars: combinedDiff.length,
  };
}

export function mergeWorkerWorktree({
  workspace,
  worktreePath,
  branch,
  baseCommit,
  workerName,
  ownedPaths = null,
  strategy = 'patch',
  dryRun = false,
  cleanup = false,
}) {
  const repo = inspectGitRepo(workspace);
  if (!repo.isGit) {
    throw new Error(`Target workspace is not a git repository: ${workspace}`);
  }
  if (!worktreePath || !fs.existsSync(worktreePath)) {
    throw new Error(`Worktree directory does not exist: ${worktreePath}`);
  }

  const statusLines = (runGit(worktreePath, ['status', '--porcelain']).stdout || '').split(/\r?\n/).filter(Boolean);
  const commitCountRes = runGit(worktreePath, ['rev-list', '--count', `${baseCommit}..HEAD`], { allowFail: true });
  const extraCommits = Number(commitCountRes.stdout.trim() || 0);
  const fingerprint = computeWorktreeFingerprint(worktreePath, baseCommit);

  if (statusLines.length === 0 && extraCommits === 0) {
    return {
      ok: true,
      dryRun,
      strategy,
      fingerprint,
      message: 'No changes detected in worktree.',
      changedFiles: [],
    };
  }

  if (strategy === 'patch') {
    const untracked = statusLines.filter((l) => l.startsWith('?? ')).map((l) => l.slice(3).trim());
    const trackedNames = (runGit(worktreePath, ['diff', '--name-only', baseCommit], { allowFail: true }).stdout || '')
      .split(/\r?\n/)
      .filter(Boolean);
    const preChangedFiles = Array.from(new Set([...trackedNames, ...untracked]));
    const preViolations = checkTerritoryViolations(preChangedFiles, ownedPaths);
    if (preViolations.length > 0) {
      return {
        ok: false,
        dryRun,
        strategy,
        fingerprint,
        changedFiles: preChangedFiles,
        territoryViolations: preViolations,
        error: `Territory lock violation: "${workerName}" modified files outside ownedPaths (${ownedPaths.join(', ')}): ${preViolations.join(', ')}`,
      };
    }

    let patch = '';
    let changedFiles = preChangedFiles;
    try {
      if (untracked.length > 0) {
        runGit(worktreePath, ['add', '-N', '--', ...untracked]);
      }
      patch = runGit(worktreePath, ['diff', '--binary', baseCommit]).stdout || '';
      const filesRes = runGit(worktreePath, ['diff', '--name-only', baseCommit]);
      changedFiles = (filesRes.stdout || '').split(/\r?\n/).filter(Boolean);
    } finally {
      if (untracked.length > 0) {
        runGit(worktreePath, ['reset', '--', ...untracked], { allowFail: true });
      }
    }

    const violations = checkTerritoryViolations(changedFiles, ownedPaths);
    if (violations.length > 0) {
      return {
        ok: false,
        dryRun,
        strategy,
        fingerprint,
        changedFiles,
        territoryViolations: violations,
        error: `Territory lock violation: "${workerName}" modified files outside ownedPaths (${ownedPaths.join(', ')}): ${violations.join(', ')}`,
      };
    }

    if (!patch.trim()) {
      return { ok: true, dryRun, strategy, fingerprint, message: 'Patch is empty.', changedFiles: [] };
    }

    const check = runGit(repo.topLevel, ['apply', '--check', '--3way', '-'], { allowFail: true, input: patch });
    if (!check.ok) {
      return {
        ok: false,
        dryRun,
        strategy,
        fingerprint,
        changedFiles,
        error: `Patch conflict check failed: ${check.stderr.trim() || check.stdout.trim()}`,
      };
    }

    if (dryRun) {
      return {
        ok: true,
        dryRun: true,
        strategy,
        fingerprint,
        changedFiles,
        message: `Dry-run passed: ${changedFiles.length} file(s) can be applied cleanly to ${repo.topLevel}.`,
      };
    }

    runGit(repo.topLevel, ['apply', '--3way', '-'], { input: patch });
    if (cleanup) {
      removeWorkerWorktree({ workspace: repo.topLevel, worktreePath, branch, deleteBranch: true });
    }
    return {
      ok: true,
      dryRun: false,
      strategy,
      fingerprint,
      changedFiles,
      cleanedUp: Boolean(cleanup),
      message: `Applied ${changedFiles.length} file(s) from worktree "${workerName}" into ${repo.topLevel}.`,
    };
  }

  if (strategy === 'merge') {
    const untracked = statusLines.filter((l) => l.startsWith('?? ')).map((l) => l.slice(3).trim());
    const trackedNames = (runGit(worktreePath, ['diff', '--name-only', baseCommit], { allowFail: true }).stdout || '')
      .split(/\r?\n/)
      .filter(Boolean);
    const changedFiles = Array.from(new Set([...trackedNames, ...untracked]));
    const violations = checkTerritoryViolations(changedFiles, ownedPaths);
    if (violations.length > 0) {
      return {
        ok: false,
        dryRun,
        strategy,
        fingerprint,
        changedFiles,
        territoryViolations: violations,
        error: `Territory lock violation: "${workerName}" modified files outside ownedPaths (${ownedPaths.join(', ')}): ${violations.join(', ')}`,
      };
    }

    if (statusLines.length > 0) {
      if (dryRun) {
        return {
          ok: true,
          dryRun: true,
          strategy,
          fingerprint,
          message: `Worktree has ${statusLines.length} uncommitted change(s) that would be committed onto ${branch} before merging into ${repo.branch}.`,
          changedFiles,
        };
      }
      runGit(worktreePath, ['add', '-A']);
      runGit(worktreePath, ['commit', '-m', `[cross-swarm] ${workerName} worktree changes`]);
    }

    if (dryRun) {
      const mt = runGit(repo.topLevel, ['merge-tree', '--write-tree', 'HEAD', branch], { allowFail: true });
      return {
        ok: mt.ok,
        dryRun: true,
        strategy,
        fingerprint,
        changedFiles,
        message: mt.ok
          ? `Dry-run merge of ${branch} into ${repo.branch} succeeded cleanly.`
          : `Merge conflicts detected: ${mt.stderr || mt.stdout}`,
      };
    }

    const m = runGit(repo.topLevel, ['merge', '--no-ff', branch, '-m', `Merge cross-swarm worker ${workerName}`], {
      allowFail: true,
    });
    if (!m.ok) {
      return {
        ok: false,
        dryRun: false,
        strategy,
        fingerprint,
        error: `git merge failed: ${m.stderr || m.stdout}`,
      };
    }
    if (cleanup) {
      removeWorkerWorktree({ workspace: repo.topLevel, worktreePath, branch, deleteBranch: true });
    }
    return {
      ok: true,
      dryRun: false,
      strategy,
      fingerprint,
      changedFiles,
      cleanedUp: Boolean(cleanup),
      message: `Merged branch ${branch} into ${repo.branch}.`,
    };
  }

  throw new Error(`Unknown merge strategy: ${strategy}`);
}

export function removeWorkerWorktree({ workspace, worktreePath, branch, deleteBranch = false }) {
  const repo = inspectGitRepo(workspace);
  if (repo.isGit && worktreePath) {
    runGit(repo.topLevel, ['worktree', 'remove', '--force', worktreePath], { allowFail: true });
    runGit(repo.topLevel, ['worktree', 'prune'], { allowFail: true });
    if (deleteBranch && branch) {
      runGit(repo.topLevel, ['branch', '-D', branch], { allowFail: true });
    }
  }
  if (worktreePath && fs.existsSync(worktreePath)) {
    fs.rmSync(worktreePath, { recursive: true, force: true });
  }
}
