import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';

const HOME = os.homedir();
const CODEX_HOME = process.env.CODEX_HOME || path.join(HOME, '.codex');

function safeExists(p) {
  try {
    return Boolean(p) && fs.existsSync(p) && fs.statSync(p).isFile();
  } catch {
    return false;
  }
}

function readConfigToml() {
  const cfgPath = path.join(CODEX_HOME, 'config.toml');
  try {
    return fs.readFileSync(cfgPath, 'utf8');
  } catch {
    return '';
  }
}

function extractTomlString(content, key) {
  if (!content) return null;
  const re = new RegExp(`^\\s*${key}\\s*=\\s*(['"])(.*?)\\1`, 'm');
  const m = content.match(re);
  return m ? m[2] : null;
}

export function readCodexDefaults() {
  const toml = readConfigToml();
  const defaultModel = extractTomlString(toml, 'model') || 'gpt-6.3-astra';
  const defaultReasoningEffort = extractTomlString(toml, 'model_reasoning_effort') || 'high';
  const configCliPath = extractTomlString(toml, 'CODEX_CLI_PATH');
  return {
    codexHome: CODEX_HOME,
    defaultModel,
    defaultReasoningEffort,
    configCliPath,
    authPresent: safeExists(path.join(CODEX_HOME, 'auth.json')),
  };
}

function findNewestLocalAppDataCodex() {
  const localAppData = process.env.LOCALAPPDATA || path.join(HOME, 'AppData', 'Local');
  const binRoot = path.join(localAppData, 'OpenAI', 'Codex', 'bin');
  try {
    if (!fs.existsSync(binRoot)) return null;
    const dirs = fs.readdirSync(binRoot, { withFileTypes: true }).filter((d) => d.isDirectory());
    const candidates = [];
    for (const d of dirs) {
      const exe = path.join(binRoot, d.name, 'codex.exe');
      if (safeExists(exe)) {
        candidates.push({ exe, mtimeMs: fs.statSync(exe).mtimeMs });
      }
    }
    candidates.sort((a, b) => b.mtimeMs - a.mtimeMs);
    return candidates[0]?.exe || null;
  } catch {
    return null;
  }
}

function findWindowsAppsCodex() {
  if (process.platform !== 'win32') return null;
  try {
    const out = execFileSync(
      'powershell.exe',
      [
        '-NoProfile',
        '-NonInteractive',
        '-Command',
        '(Get-AppxPackage *Codex* | Select-Object -First 1).InstallLocation',
      ],
      { encoding: 'utf8', timeout: 5000, windowsHide: true, stdio: ['ignore', 'pipe', 'ignore'] },
    ).trim();
    if (out) {
      const candidate = path.join(out, 'app', 'resources', 'codex.exe');
      if (safeExists(candidate)) return candidate;
    }
  } catch {
    // ignore
  }
  return null;
}

function findOnPath() {
  const cmd = process.platform === 'win32' ? 'where.exe' : 'which';
  const target = process.platform === 'win32' ? 'codex.exe' : 'codex';
  try {
    const out = execFileSync(cmd, [target], {
      encoding: 'utf8',
      timeout: 3000,
      windowsHide: true,
      stdio: ['ignore', 'pipe', 'ignore'],
    }).trim();
    const first = out.split(/\r?\n/)[0]?.trim();
    if (safeExists(first)) return first;
  } catch {
    // ignore
  }
  return null;
}

let cachedBinary = null;

export function locateCodexBinary({ forceRefresh = false } = {}) {
  if (!forceRefresh && cachedBinary && safeExists(cachedBinary)) {
    return cachedBinary;
  }

  const defaults = readCodexDefaults();
  const probes = [
    () => process.env.CROSS_SWARM_CODEX_BIN,
    () => defaults.configCliPath,
    () => findNewestLocalAppDataCodex(),
    () => findOnPath(),
    () => findWindowsAppsCodex(),
  ];

  for (const probe of probes) {
    const p = probe();
    if (safeExists(p)) {
      cachedBinary = p;
      return p;
    }
  }
  return null;
}

export function checkCodexHealth() {
  const defaults = readCodexDefaults();
  const binaryPath = locateCodexBinary();
  let version = null;
  if (binaryPath) {
    try {
      version = execFileSync(binaryPath, ['--version'], {
        encoding: 'utf8',
        timeout: 5000,
        windowsHide: true,
      }).trim();
    } catch {
      version = null;
    }
  }
  return {
    found: Boolean(binaryPath),
    binaryPath,
    version,
    ...defaults,
  };
}
