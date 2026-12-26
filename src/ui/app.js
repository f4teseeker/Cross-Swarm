import {
  App,
  applyDocumentTheme,
  applyHostStyleVariables,
} from '@modelcontextprotocol/ext-apps';
import { z } from 'zod';

const app = new App({ name: 'Cross-Swarm', version: '0.3.0' }, {});

// Crisp Linear/Geist-inspired 14px stroke SVG icons
const ICONS = {
  spark: `<svg class="ico" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><path d="M8 1.75 9.65 6.35 14.25 8 9.65 9.65 8 14.25 6.35 9.65 1.75 8 6.35 6.35Z"/></svg>`,
  terminal: `<svg class="ico" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><rect x="2" y="2.5" width="12" height="11" rx="2.2"/><path d="M5 6.25 7.25 8 5 9.75M8.5 9.75H11"/></svg>`,
  shield: `<svg class="ico" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><path d="M8 1.75 13 3.75V7.8c0 3.1-2.1 5.45-5 6.45-2.9-1-5-3.35-5-6.45V3.75L8 1.75Z"/></svg>`,
  shieldCheck: `<svg class="ico" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><path d="M8 1.75 13 3.75V7.8c0 3.1-2.1 5.45-5 6.45-2.9-1-5-3.35-5-6.45V3.75L8 1.75Z"/><path d="m5.75 8 1.5 1.5L10.5 6.25"/></svg>`,
  pin: `<svg class="ico-sm" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><path d="M9.5 2.5 13.5 6.5 11.2 8.8l-.6 2.8-1.4 1.4-2.5-2.5-3.2 3.2M6.7 10.5 3 6.8l1.4-1.4 2.8-.6L9.5 2.5"/></svg>`,
  bell: `<svg class="ico-sm" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><path d="M4.2 6.5a3.8 3.8 0 0 1 7.6 0c0 3.2 1.2 4.3 1.2 4.3H3s1.2-1.1 1.2-4.3ZM6.7 13a1.4 1.4 0 0 0 2.6 0"/></svg>`,
  branch: `<svg class="ico-sm" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><circle cx="4.5" cy="3.5" r="1.5"/><circle cx="4.5" cy="12.5" r="1.5"/><circle cx="11.5" cy="6" r="1.5"/><path d="M4.5 5v6M11.5 7.5c0 2.2-1.8 3.5-7 3.5"/></svg>`,
  lock: `<svg class="ico-sm" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><rect x="3.2" y="7" width="9.6" height="6.8" rx="1.6"/><path d="M5.5 7V5a2.5 2.5 0 0 1 5 0v2"/></svg>`,
  refresh: `<svg class="ico-sm" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><path d="M13.2 8a5.2 5.2 0 1 1-1.3-3.45M13.2 2.8v2.7h-2.7"/></svg>`,
  check: `<svg class="ico-sm" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round"><path d="m3.5 8.5 3 3 6-6.5"/></svg>`,
  alert: `<svg class="ico-sm" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><path d="M8 2.2 14 13H2L8 2.2ZM8 6.2v3M8 11.2h.01"/></svg>`,
  rows: `<svg class="ico-sm" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"><path d="M2.5 4h11M2.5 8h11M2.5 12h11"/></svg>`,
  grid: `<svg class="ico-sm" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><rect x="2.2" y="2.2" width="4.8" height="4.8" rx="1"/><rect x="9" y="2.2" width="4.8" height="4.8" rx="1"/><rect x="2.2" y="9" width="4.8" height="4.8" rx="1"/><rect x="9" y="9" width="4.8" height="4.8" rx="1"/></svg>`,
};

const state = {
  connected: false,
  canMessage: false,
  theme: 'dark',
  stateVersion: null,
  swarms: [],
  selectedSwarmId: null,
  swarm: null,
  fleetSummary: null,
  geminiHealth: null,
  codexHealth: null,
  board: [],
  workerEvents: {},
  activeTab: 'overview',
  density: 'auto', // 'auto' | 'cards' | 'compact'
  fleetFilter: 'all',
  timelineFilter: 'all',
  boardFleetFilter: 'all',
  boardAuthorFilter: 'all',
  expandedWorkerEvents: new Set(),
  expandedMessages: new Set(),
  selectedDiffWorker: null,
  diffData: null,
  diffLoading: false,
  manualDrafts: {},
  humanDraft: '',
  pollTimer: null,
  tickTimer: null,
  inFlight: false,
  pendingSnap: false,
};

function esc(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function fmtTime(iso) {
  if (!iso) return '';
  try {
    return new Date(iso).toTimeString().slice(0, 8);
  } catch {
    return '';
  }
}

function fmtNum(n) {
  const v = Number(n || 0);
  if (v >= 1_000_000) return `${(v / 1_000_000).toFixed(1)}M`;
  if (v >= 1_000) return `${(v / 1_000).toFixed(1)}k`;
  return String(v);
}

function fmtDuration(sec) {
  if (sec === null || sec === undefined || !Number.isFinite(Number(sec))) return '';
  const total = Math.max(0, Math.floor(Number(sec)));
  const m = Math.floor(total / 60);
  const s = total % 60;
  return m === 0 ? `${s}s` : `${m}:${String(s).padStart(2, '0')}`;
}

function shortPath(p) {
  if (!p) return '';
  const parts = String(p).replace(/\\/g, '/').split('/').filter(Boolean);
  return parts.length <= 2 ? String(p) : `…/${parts.slice(-2).join('/')}`;
}

function showToast(msg) {
  const el = document.getElementById('toast');
  if (!el) return;
  el.textContent = msg;
  el.classList.add('show');
  clearTimeout(showToast._t);
  showToast._t = setTimeout(() => el.classList.remove('show'), 2400);
}

function applyTheme(theme) {
  const resolved = theme === 'light' ? 'light' : 'dark';
  state.theme = resolved;
  document.documentElement.setAttribute('data-theme', resolved);
  applyDocumentTheme(resolved);
}

function toFileUri(p) {
  if (!p) return '';
  const norm = String(p).replace(/\\/g, '/');
  if (norm.startsWith('file://')) return norm;
  if (/^[A-Za-z]:\//.test(norm)) return `file:///${norm}`;
  return `file://${norm}`;
}

async function openFileInPane(filePath) {
  const uri = toFileUri(filePath);
  if (!uri) return;
  try {
    const res = await app.request(
      {
        method: 'com.google.antigravity/toggle-aux-pane',
        params: { tabType: 'fileView', uri },
      },
      z.object({ isError: z.boolean().optional() }).passthrough(),
    );
    if (res?.isError) showToast(`Unable to open: ${shortPath(filePath)}`);
  } catch {
    try {
      await navigator.clipboard.writeText(filePath);
      showToast('Copied file path');
    } catch {
      showToast(shortPath(filePath));
    }
  }
}

function renderInlineMd(escaped) {
  return escaped
    .replace(/`([^`]+)`/g, '<code>$1</code>')
    .replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>');
}

function renderMarkdownSafe(raw) {
  const text = String(raw || '');
  const blocks = [];
  const codeFenceRe = /```([a-zA-Z0-9_-]*)\n([\s\S]*?)```/g;
  let lastIndex = 0;
  let m;
  while ((m = codeFenceRe.exec(text)) !== null) {
    if (m.index > lastIndex) blocks.push({ type: 'text', value: text.slice(lastIndex, m.index) });
    blocks.push({ type: 'code', value: m[2] });
    lastIndex = codeFenceRe.lastIndex;
  }
  if (lastIndex < text.length) blocks.push({ type: 'text', value: text.slice(lastIndex) });

  const htmlParts = [];
  for (const b of blocks) {
    if (b.type === 'code') {
      htmlParts.push(`<pre><code>${esc(b.value.replace(/\n$/, ''))}</code></pre>`);
      continue;
    }
    const lines = b.value.split(/\r?\n/);
    let inList = false;
    let paraBuf = [];
    const flushPara = () => {
      if (!paraBuf.length) return;
      htmlParts.push(`<p>${paraBuf.map((l) => renderInlineMd(esc(l))).join('<br>')}</p>`);
      paraBuf = [];
    };
    const closeList = () => {
      if (!inList) return;
      htmlParts.push('</ul>');
      inList = false;
    };
    for (const line of lines) {
      const trimmed = line.trim();
      if (!trimmed) {
        flushPara();
        closeList();
        continue;
      }
      const heading = trimmed.match(/^(#{1,4})\s+(.+)$/);
      if (heading) {
        flushPara();
        closeList();
        htmlParts.push(`<h${Math.min(4, heading[1].length + 1)}>${renderInlineMd(esc(heading[2]))}</h${Math.min(4, heading[1].length + 1)}>`);
        continue;
      }
      const bullet = trimmed.match(/^[-*•]\s+(.+)$/);
      if (bullet) {
        flushPara();
        if (!inList) {
          htmlParts.push('<ul>');
          inList = true;
        }
        htmlParts.push(`<li>${renderInlineMd(esc(bullet[1]))}</li>`);
        continue;
      }
      closeList();
      paraBuf.push(line);
    }
    flushPara();
    closeList();
  }
  return htmlParts.join('');
}

function isUserTyping() {
  const el = document.activeElement;
  return Boolean(el && (el.tagName === 'TEXTAREA' || el.tagName === 'INPUT' || el.tagName === 'SELECT'));
}

function applySnapshot(snap, forceRender = false) {
  if (!snap || typeof snap !== 'object') return;
  if (snap.unchanged) {
    schedulePoll();
    return;
  }
  if (typeof snap.stateVersion === 'number') state.stateVersion = snap.stateVersion;
  if (Array.isArray(snap.swarms)) state.swarms = snap.swarms;
  if (snap.codexHealth) state.codexHealth = snap.codexHealth;
  if (snap.geminiHealth) state.geminiHealth = snap.geminiHealth;
  if (snap.fleetSummary !== undefined) state.fleetSummary = snap.fleetSummary;
  if (snap.swarm) {
    state.swarm = snap.swarm;
    state.selectedSwarmId = snap.swarm.id;
  } else if (snap.swarm === null) {
    state.swarm = null;
  }
  if (Array.isArray(snap.board)) state.board = snap.board;
  if (snap.workerEvents && typeof snap.workerEvents === 'object') {
    state.workerEvents = snap.workerEvents;
  }

  if (!forceRender && isUserTyping()) {
    state.pendingSnap = true;
  } else {
    state.pendingSnap = false;
    renderPreservingScroll();
  }
  schedulePoll();
}

function hasRunningWorkers() {
  if (!state.swarm?.workers) return false;
  return Object.values(state.swarm.workers).some((w) => w.status === 'running' && !w.isStale);
}

function schedulePoll() {
  if (state.pollTimer) clearTimeout(state.pollTimer);
  const delay = hasRunningWorkers() ? 2000 : 5000;
  state.pollTimer = setTimeout(() => refreshState(false), delay);
}

function startElapsedTicker() {
  if (state.tickTimer) clearInterval(state.tickTimer);
  state.tickTimer = setInterval(() => {
    document.querySelectorAll('[data-elapsed-start]').forEach((el) => {
      const iso = el.getAttribute('data-elapsed-start');
      if (!iso) return;
      const sec = Math.max(0, (Date.now() - Date.parse(iso)) / 1000);
      if (Number.isFinite(sec)) el.textContent = fmtDuration(sec);
    });
  }, 1000);
}

async function refreshState(manual = false) {
  if (!state.connected || state.inFlight) return;
  state.inFlight = true;
  try {
    const args = {};
    if (state.selectedSwarmId) args.swarmId = state.selectedSwarmId;
    if (!manual && state.stateVersion !== null) args.sinceVersion = state.stateVersion;
    const res = await app.callServerTool({ name: 'app_get_state', arguments: args });
    if (res?.structuredContent) {
      applySnapshot(res.structuredContent, manual);
      if (manual) showToast('Synced');
    }
  } catch (err) {
    if (manual) showToast(`Refresh failed: ${err?.message || err}`);
  } finally {
    state.inFlight = false;
  }
}

async function stopWorker(workerName) {
  if (!state.swarm) return;
  try {
    await app.callServerTool({ name: 'app_stop_worker', arguments: { swarmId: state.swarm.id, workerName } });
    showToast(`Stopped ${workerName}`);
    state.stateVersion = null;
    await refreshState(true);
  } catch (err) {
    showToast(`Stop failed: ${err?.message || err}`);
  }
}

async function setWorkerIdle(workerName) {
  if (!state.swarm) return;
  try {
    await app.callServerTool({
      name: 'app_set_worker_status',
      arguments: { swarmId: state.swarm.id, workerName, status: 'idle' },
    });
    showToast(`Marked ${workerName} idle`);
    state.stateVersion = null;
    await refreshState(true);
  } catch (err) {
    showToast(`Update failed: ${err?.message || err}`);
  }
}

async function toggleStrictGate() {
  if (!state.swarm) return;
  const next = !Boolean(state.swarm.governance?.strictGate);
  try {
    await app.callServerTool({
      name: 'app_set_governance',
      arguments: { swarmId: state.swarm.id, strictGate: next },
    });
    showToast(next ? 'Strict Merge Gate enabled' : 'Strict Merge Gate disabled');
    state.stateVersion = null;
    await refreshState(true);
  } catch (err) {
    showToast(`Gate toggle failed: ${err?.message || err}`);
  }
}

async function toggleHumanMergeApproval(workerName, approved) {
  if (!state.swarm) return;
  try {
    const res = await app.callServerTool({
      name: 'app_approve_merge',
      arguments: { swarmId: state.swarm.id, workerName, approved },
    });
    if (res?.structuredContent?.error) {
      showToast(res.structuredContent.error);
      return;
    }
    showToast(approved ? `Approved merge for ${workerName}` : `Revoked approval for ${workerName}`);
    state.stateVersion = null;
    await refreshState(true);
  } catch (err) {
    showToast(`Approval failed: ${err?.message || err}`);
  }
}

async function loadDiff(workerName) {
  if (!state.swarm || !workerName) return;
  state.selectedDiffWorker = workerName;
  state.diffLoading = true;
  renderPreservingScroll();
  try {
    const res = await app.callServerTool({
      name: 'app_get_diff',
      arguments: { swarmId: state.swarm.id, workerName },
    });
    state.diffData = res?.structuredContent || null;
  } catch (err) {
    state.diffData = { error: err?.message || String(err) };
  } finally {
    state.diffLoading = false;
    renderPreservingScroll();
  }
}

async function submitManual(workerName, { fromFile = false, notifyCoordinator = false } = {}) {
  if (!state.swarm) return;
  const content = fromFile ? '' : (state.manualDrafts[workerName] || '').trim();
  if (!fromFile && !content) {
    showToast('Paste a reply first, or load from reply file');
    return;
  }
  try {
    const res = await app.callServerTool({
      name: 'app_submit_manual',
      arguments: { swarmId: state.swarm.id, workerName, content },
    });
    const sc = res?.structuredContent;
    if (sc?.error) {
      showToast(sc.error);
      return;
    }
    state.manualDrafts[workerName] = '';
    showToast(`Imported ${workerName} reply (#${sc?.messageId || ''})`);
    state.stateVersion = null;
    await refreshState(true);
    if (notifyCoordinator && state.canMessage) {
      await app.sendMessage({
        role: 'user',
        content: [{
          type: 'text',
          text: `[Cross-Swarm] Manual worker "${workerName}" submitted a reply (Board #${sc?.messageId}) in swarm ${state.swarm.id}. Please read it with board_read and continue coordination.`,
        }],
      });
    }
  } catch (err) {
    showToast(`Submit failed: ${err?.message || err}`);
  }
}

async function postHumanNote(notifyCoordinator = false) {
  if (!state.swarm) return;
  const content = state.humanDraft.trim();
  if (!content) {
    showToast('Type a steering note first');
    return;
  }
  try {
    const res = await app.callServerTool({
      name: 'app_post_human_note',
      arguments: { swarmId: state.swarm.id, content },
    });
    const sc = res?.structuredContent;
    state.humanDraft = '';
    showToast(`Steering note #${sc?.messageId || ''} queued for next turn`);
    state.stateVersion = null;
    await refreshState(true);
    if (notifyCoordinator && state.canMessage) {
      await app.sendMessage({
        role: 'user',
        content: [{
          type: 'text',
          text: `[Cross-Swarm] Steering note (Board #${sc?.messageId}) in swarm ${state.swarm.id}: ${content.slice(0, 300)}`,
        }],
      });
    }
  } catch (err) {
    showToast(`Post failed: ${err?.message || err}`);
  }
}

function renderStatusBadge(w) {
  if (w.isStale) {
    return `<span class="state-pill stale tabular">Stale · ${w.staleMinutes || 20}m</span>`;
  }
  const st = String(w.status || 'idle');
  const isRunning = st === 'running';
  const runningCls = w.provider === 'gemini' ? 'running-gemini' : 'running-codex';
  const cls = isRunning ? runningCls : st;
  const label = st.replace('_', ' ').replace(/^\w/, (c) => c.toUpperCase());
  const startIso = isRunning ? w.turnStartedAt || w.lastEventAt || w.updatedAt : null;
  const elapsedNow = startIso ? fmtDuration((Date.now() - Date.parse(startIso)) / 1000) : '';

  return `
    <span class="state-pill ${esc(cls)} tabular">
      ${isRunning ? '<span class="status-dot live"></span>' : ''}
      <span>${esc(label)}</span>
      ${isRunning && startIso ? `<span data-elapsed-start="${esc(startIso)}">${esc(elapsedNow)}</span>` : ''}
    </span>
  `;
}

function getGateSummaryForWorker(w) {
  if (!w.worktree?.worktreePath || w.worktree?.cleanedUp) return null;
  const fp = w.worktree.currentFingerprint;
  const g = w.mergeGate || {};
  const dryOk = Boolean(g.lastDryRun?.ok && (!fp || g.lastDryRun?.fingerprint === fp));
  const auditPass = Boolean(g.auditVerdict === 'pass' && (!fp || g.auditFingerprint === fp));
  const auditBlock = Boolean(g.auditVerdict === 'block' && (!fp || g.auditFingerprint === fp));
  const humanApproved = Boolean(fp && g.humanApprovedFingerprint === fp);
  return { fp, dryOk, auditPass, auditBlock, humanApproved, auditReviewer: g.auditReviewer, auditSummary: g.auditSummary };
}

function renderWorkerCard(w) {
  const isExpanded = state.expandedWorkerEvents.has(w.name);
  const allEvs = state.workerEvents[w.name] || [];
  const evs = allEvs.slice(-10).reverse();
  const isGemini = w.provider === 'gemini';
  const isCodex = w.provider === 'codex';
  const isRunning = w.status === 'running';
  const u = w.usage || {};
  const cachePct = u.input_tokens > 0 ? Math.round(((u.cached_input_tokens || 0) / u.input_tokens) * 100) : 0;
  const gate = getGateSummaryForWorker(w);

  const modelBadgeCls = isGemini
    ? String(w.model || '').toLowerCase().includes('hydrogen')
      ? 'indigo'
      : 'gemini'
    : isCodex
      ? 'codex'
      : 'manual';
  const modelLabel = w.model
    ? `${w.model}${w.reasoningEffort && !String(w.model).toLowerCase().includes(w.reasoningEffort) ? ` · ${w.reasoningEffort}` : ''}`
    : w.provider;

  return `
    <div class="worker-card provider-${esc(w.provider)} status-${esc(w.status)} ${w.isStale ? 'stale' : ''}">
      <div class="worker-head">
        <div style="min-width:0;">
          <div class="worker-title-row">
            <span class="worker-name">${esc(w.name)}</span>
            ${w.isCoordinator ? '<span class="chip indigo">Lead</span>' : ''}
            ${w.autoTrackedByHook ? '<span class="chip gemini">Hook-Synced</span>' : ''}
            ${w.autoDiscovered ? '<span class="chip gemini">Auto-Synced</span>' : ''}
            ${w.phase ? `<span class="chip">${esc(w.phase)}</span>` : ''}
          </div>
          <div class="worker-role">${esc(w.role || '')}</div>
        </div>
        ${renderStatusBadge(w)}
      </div>

      <div class="model-chips">
        <span class="chip ${modelBadgeCls}">${esc(modelLabel)}</span>
        ${w.mode && w.mode !== 'orchestrator' ? `<span class="chip mono">${esc(w.mode)}</span>` : ''}
        <span class="chip mono tabular">${w.turnsCompleted || 0}t${w.lastDurationSec ? ` · ${esc(fmtDuration(w.lastDurationSec))}` : ''}</span>
        ${u.output_tokens ? `<span class="chip mono tabular">out ${fmtNum(u.output_tokens)} · ${cachePct}%</span>` : ''}
        ${w.ownedPaths?.length ? `<span class="chip mono" title="Owned territory: ${esc(w.ownedPaths.join(', '))}">${ICONS.lock}${esc(w.ownedPaths.slice(0, 2).join(', '))}${w.ownedPaths.length > 2 ? '…' : ''}</span>` : ''}
        ${gate ? `<span class="chip ${gate.auditBlock ? 'danger' : gate.humanApproved || gate.auditPass ? 'codex' : ''}">${ICONS.shield}${gate.auditBlock ? 'Blocked' : gate.humanApproved ? 'Approved' : gate.auditPass ? 'Audit OK' : gate.dryOk ? 'Dry-Run OK' : 'Unchecked'}</span>` : ''}
      </div>

      ${
        typeof w.progress === 'number'
          ? `<div class="micro-bar-wrap tabular">
              <div class="micro-bar"><div class="micro-bar-fill ${isGemini ? 'gemini' : ''}" style="width:${Math.max(0, Math.min(100, w.progress))}%"></div></div>
              <span>${Math.round(w.progress)}%</span>
            </div>`
          : ''
      }

      <div class="live-capsule">${esc(w.liveSummary || 'Standing by')}</div>

      <div class="worker-footer">
        <div class="worker-actions">
          <button class="sm quiet" data-action="toggle-events" data-worker="${esc(w.name)}">
            ${isExpanded ? 'Hide' : `Log (${allEvs.length})`}
          </button>
          ${w.lastMessageId ? `<button class="sm quiet" data-action="jump-board" data-worker="${esc(w.name)}">#${w.lastMessageId}</button>` : ''}
          ${w.worktree?.worktreePath && !w.worktree?.cleanedUp ? `<button class="sm" data-action="open-diff" data-worker="${esc(w.name)}">${ICONS.branch}Diff &amp; Gate</button>` : ''}
          ${w.provider === 'manual' ? `<button class="sm primary" data-action="goto-manual" data-worker="${esc(w.name)}">Slot</button>` : ''}
        </div>
        <div style="display:flex;gap:4px;">
          ${w.isStale && isGemini ? `<button class="sm warn-btn" data-action="mark-idle" data-worker="${esc(w.name)}">Mark Idle</button>` : ''}
          ${isRunning && isCodex ? `<button class="sm danger" data-action="stop-worker" data-worker="${esc(w.name)}">Stop</button>` : ''}
        </div>
      </div>

      ${
        isExpanded
          ? `<div class="timeline-list" data-scroll-id="worker-ev-${esc(w.name)}" style="max-height:155px;">
              ${
                evs.length
                  ? evs
                      .map(
                        (e) => `
                        <div class="timeline-row" style="grid-template-columns:8px 50px 92px 1fr;">
                          <span class="tl-dot ${esc(w.provider)}"></span>
                          <span class="tl-time tabular">${esc(fmtTime(e.ts))}</span>
                          <span class="tl-label ${esc(w.provider)}">${esc(e.label || e.type)}</span>
                          <span class="tl-detail">${esc(e.detail || '')}</span>
                        </div>`,
                      )
                      .join('')
                  : '<div style="font-size:11px;color:var(--text-3);padding:4px;">No recorded events yet.</div>'
              }
            </div>`
          : ''
      }
    </div>
  `;
}

function renderCompactRow(w) {
  const u = w.usage || {};
  const gate = getGateSummaryForWorker(w);
  return `
    <div class="compact-row">
      <div style="display:flex;align-items:center;gap:6px;min-width:0;">
        <span class="tl-dot ${esc(w.provider)}"></span>
        <span class="worker-name" style="overflow:hidden;text-overflow:ellipsis;white-space:nowrap;" title="${esc(w.name)}">${esc(w.name)}</span>
      </div>
      <span class="chip ${w.provider === 'gemini' ? 'gemini' : w.provider === 'codex' ? 'codex' : 'manual'} hide-sm" style="width:fit-content;">${esc(w.model || w.provider)}</span>
      <div class="hide-sm">${renderStatusBadge(w)}</div>
      <div class="compact-summary hide-sm" title="${esc(w.liveSummary || '')}">
        ${u.output_tokens ? `<span class="tabular" style="font-family:var(--mono);color:var(--text-3);margin-right:6px;">${fmtNum(u.output_tokens)} tok</span>` : ''}
        ${esc(w.liveSummary || w.role || 'Ready')}
      </div>
      <div style="display:flex;gap:4px;justify-content:flex-end;">
        ${gate ? `<button class="sm" data-action="open-diff" data-worker="${esc(w.name)}">${ICONS.branch}Gate</button>` : ''}
        ${w.lastMessageId ? `<button class="sm quiet" data-action="jump-board" data-worker="${esc(w.name)}">#${w.lastMessageId}</button>` : ''}
        ${w.isStale ? `<button class="sm warn-btn" data-action="mark-idle" data-worker="${esc(w.name)}">Idle</button>` : ''}
        ${w.status === 'running' && w.provider === 'codex' ? `<button class="sm danger" data-action="stop-worker" data-worker="${esc(w.name)}">Stop</button>` : ''}
      </div>
    </div>
  `;
}

function renderDualFleetHero(swarm, fleet) {
  const g = fleet?.gemini || { total: 0, subagents: 0, running: 0, turns: 0, messages: 0, models: [] };
  const c = fleet?.codex || { total: 0, running: 0, turns: 0, messages: 0, totalIn: 0, totalOut: 0, cachePct: 0, worktrees: 0 };
  const gov = fleet?.governance || { strictGate: false, requireDryRunBeforeMerge: true, unreadHumanCount: 0, pinnedCount: 0 };
  const roundPct = Math.min(100, Math.round(((swarm.round || 1) / Math.max(1, swarm.maxRounds || 4)) * 100));

  return `
    <div class="hero-card">
      <div class="hero-top">
        <div style="min-width:0;flex:1;">
          <h1 class="hero-title">${esc(swarm.title)}</h1>
          <div class="hero-meta">
            <code>${esc(swarm.id)}</code>
            <code title="${esc(swarm.workspace)}">${esc(shortPath(swarm.workspace))}</code>
            <span class="tabular">${state.board.length} posts</span>
          </div>
        </div>
        <div class="round-badge">
          <span class="round-text tabular">Round ${swarm.round || 1}/${swarm.maxRounds || 4}</span>
          <div class="round-bar"><div class="round-fill" style="width:${roundPct}%"></div></div>
        </div>
      </div>

      ${swarm.goal ? `<p class="hero-goal">${esc(swarm.goal)}</p>` : ''}

      <div class="gov-strip">
        <div class="gov-left">
          <button class="sm ${gov.strictGate ? 'primary' : ''}" id="btn-toggle-strict-gate" title="When ON, worker_merge requires independent auditor PASS or your explicit approval in Diffs">
            ${gov.strictGate ? ICONS.shieldCheck : ICONS.shield}
            Strict Gate: ${gov.strictGate ? 'ON' : 'OFF'}
          </button>
          <span class="chip">${ICONS.check}Dry-Run Required</span>
          <button class="sm quiet" id="btn-jump-pinned">${ICONS.pin}Pinned (${gov.pinnedCount})</button>
        </div>
        <div class="gov-right">
          ${
            gov.unreadHumanCount > 0
              ? `<button class="sm warn-btn" id="btn-jump-unread">${ICONS.bell}${gov.unreadHumanCount} unread note${gov.unreadHumanCount === 1 ? '' : 's'}</button>`
              : '<span class="section-sub">Auto-inject steering active</span>'
          }
        </div>
      </div>

      <div class="fleet-bento">
        <div class="fleet-tile gemini">
          <div class="fleet-tile-head">
            <span class="fleet-name" style="color:var(--blue);">${ICONS.spark}<span style="color:var(--text-1);">Gemini · Neon Swarm</span></span>
            <span class="chip ${g.running ? 'gemini' : ''} tabular">
              ${g.running ? `${g.running} Active` : g.stale ? `${g.stale} Stale` : 'Standby'}
            </span>
          </div>
          <div class="fleet-kpis tabular">
            <div class="kpi-item"><span class="kpi-val">${g.total}</span><span class="kpi-label">Nodes (${g.subagents} sub)</span></div>
            <div class="kpi-item"><span class="kpi-val">${g.turns}</span><span class="kpi-label">Turns</span></div>
            <div class="kpi-item"><span class="kpi-val">${g.messages}</span><span class="kpi-label">Posts</span></div>
          </div>
          <div class="model-chips">
            ${
              (g.models || []).length
                ? g.models.slice(0, 4).map((m) => `<span class="chip gemini">${esc(m)}</span>`).join('')
                : '<span class="chip gemini">Gemini Neon</span>'
            }
            ${g.coordinatorPhase ? `<span class="chip">${esc(g.coordinatorPhase)}</span>` : ''}
          </div>
        </div>

        <div class="fleet-tile codex">
          <div class="fleet-tile-head">
            <span class="fleet-name" style="color:var(--green);">${ICONS.terminal}<span style="color:var(--text-1);">GPT · Astra Swarm</span></span>
            <span class="chip ${c.running ? 'codex' : ''} tabular">
              ${c.running ? `${c.running} Running` : c.total ? 'Idle' : 'Standby'}
            </span>
          </div>
          <div class="fleet-kpis tabular">
            <div class="kpi-item"><span class="kpi-val">${c.total}</span><span class="kpi-label">Workers (${c.worktrees} wt)</span></div>
            <div class="kpi-item"><span class="kpi-val">${fmtNum(c.totalOut)}</span><span class="kpi-label">Output Tok</span></div>
            <div class="kpi-item"><span class="kpi-val">${c.turns}</span><span class="kpi-label">Turns</span></div>
          </div>
          <div class="micro-bar-wrap tabular">
            <span>Cache ${c.cachePct}%</span>
            <div class="micro-bar"><div class="micro-bar-fill" style="width:${c.cachePct}%"></div></div>
            <span>in ${fmtNum(c.totalIn)}</span>
          </div>
        </div>
      </div>
    </div>
  `;
}

function renderFleetGroup(workers, useCompact) {
  if (!workers.length) return '';
  if (!useCompact) {
    return `<div class="workers-grid">${workers.map(renderWorkerCard).join('')}</div>`;
  }
  const active = workers.filter((w) => w.status === 'running' || w.status === 'awaiting_human' || w.isStale);
  const rest = workers.filter((w) => !active.includes(w));
  return `
    ${active.length ? `<div class="workers-grid">${active.map(renderWorkerCard).join('')}</div>` : ''}
    ${rest.length ? `<div class="workers-compact">${rest.map(renderCompactRow).join('')}</div>` : ''}
  `;
}

function renderOverview(swarm, workers) {
  const geminiWorkers = workers
    .filter((w) => w.provider === 'gemini')
    .sort((a, b) => Number(Boolean(b.isCoordinator)) - Number(Boolean(a.isCoordinator)));
  const codexWorkers = workers.filter((w) => w.provider === 'codex');
  const manualWorkers = workers.filter((w) => w.provider === 'manual');

  const autoCompact = workers.length >= 7;
  const useCompact = state.density === 'compact' || (state.density === 'auto' && autoCompact);

  const providerMap = {};
  for (const w of workers) providerMap[w.name] = w.provider;

  const mergedEvents = [];
  for (const [wName, evs] of Object.entries(state.workerEvents || {})) {
    const prov = providerMap[wName] || (wName.includes('astra') ? 'codex' : 'gemini');
    for (const ev of evs || []) mergedEvents.push({ ...ev, workerName: wName, provider: prov });
  }
  mergedEvents.sort((a, b) => String(b.ts || '').localeCompare(String(a.ts || '')));
  const filteredEvents =
    state.timelineFilter === 'all'
      ? mergedEvents.slice(0, 40)
      : mergedEvents.filter((e) => e.provider === state.timelineFilter).slice(0, 40);

  const showGemini = state.fleetFilter === 'all' || state.fleetFilter === 'gemini';
  const showCodex = state.fleetFilter === 'all' || state.fleetFilter === 'codex';
  const showManual = manualWorkers.length > 0 && (state.fleetFilter === 'all' || state.fleetFilter === 'manual');

  return `
    ${
      showGemini
        ? `<section class="fleet-section">
            <div class="section-header">
              <span class="section-title" style="color:var(--blue);">${ICONS.spark}<span style="color:var(--text-2);">Gemini · Neon Swarm</span></span>
              <span class="section-sub tabular">${geminiWorkers.length} agent${geminiWorkers.length === 1 ? '' : 's'} · Coordinator &amp; Subagents</span>
            </div>
            ${geminiWorkers.length ? renderFleetGroup(geminiWorkers, useCompact) : '<div class="empty">No Gemini workers registered yet.</div>'}
          </section>`
        : ''
    }

    ${
      showCodex
        ? `<section class="fleet-section">
            <div class="section-header">
              <span class="section-title" style="color:var(--green);">${ICONS.terminal}<span style="color:var(--text-2);">GPT · Astra Swarm</span></span>
              <span class="section-sub tabular">${codexWorkers.length} worker${codexWorkers.length === 1 ? '' : 's'} · max ${swarm.maxConcurrentCodex || 2} concurrent</span>
            </div>
            ${codexWorkers.length ? renderFleetGroup(codexWorkers, useCompact) : '<div class="empty">No GPT-6.3-Astra workers spawned yet.</div>'}
          </section>`
        : ''
    }

    ${
      showManual
        ? `<section class="fleet-section">
            <div class="section-header">
              <span class="section-title">Human-in-the-Loop Manual Slots</span>
              <span class="section-sub tabular">${manualWorkers.length} slot${manualWorkers.length === 1 ? '' : 's'}</span>
            </div>
            <div class="workers-grid">${manualWorkers.map(renderWorkerCard).join('')}</div>
          </section>`
        : ''
    }

    <div class="panel">
      <div class="panel-head">
        <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;">
          <span class="panel-title">Unified Activity Timeline</span>
          <div class="filter-pills">
            <button class="filter-pill ${state.timelineFilter === 'all' ? 'active' : ''}" data-tl-filter="all">All</button>
            <button class="filter-pill gemini ${state.timelineFilter === 'gemini' ? 'active' : ''}" data-tl-filter="gemini">Gemini · Neon</button>
            <button class="filter-pill codex ${state.timelineFilter === 'codex' ? 'active' : ''}" data-tl-filter="codex">GPT · Astra</button>
          </div>
        </div>
        <span class="section-sub tabular">${hasRunningWorkers() ? 'Live · 2s delta sync' : 'Idle · 5s delta sync'}</span>
      </div>
      <div class="timeline-list" data-scroll-id="main-timeline">
        ${
          filteredEvents.length
            ? filteredEvents
                .map(
                  (e) => `
                  <div class="timeline-row">
                    <span class="tl-dot ${esc(e.provider)}"></span>
                    <span class="tl-time tabular">${esc(fmtTime(e.ts))}</span>
                    <span class="tl-who" title="${esc(e.workerName)}">${esc(e.workerName)}</span>
                    <span class="tl-label ${esc(e.provider)}" title="${esc(e.label || e.type)}">${esc(e.label || e.type)}</span>
                    <span class="tl-detail">${esc(e.detail || '')}</span>
                  </div>`,
                )
                .join('')
            : '<div style="font-size:12px;color:var(--text-3);padding:8px 4px;">No activity recorded for this filter yet.</div>'
        }
      </div>
    </div>
  `;
}

function renderBoard() {
  const pinnedMsgs = state.board.filter(
    (m) => m.pinned || m.kind === 'goal' || m.kind === 'contract' || m.kind === 'decision',
  );
  const authors = Array.from(new Set(state.board.map((m) => m.author)));
  let msgs = state.board;
  if (state.boardFleetFilter !== 'all') {
    msgs = msgs.filter((m) => (m.authorType || 'gemini') === state.boardFleetFilter);
  }
  if (state.boardAuthorFilter !== 'all') {
    msgs = msgs.filter((m) => m.author === state.boardAuthorFilter);
  }

  return `
    ${
      pinnedMsgs.length
        ? `<div class="pinned-deck">
            <div class="panel-head">
              <span class="panel-title" style="color:var(--indigo);">${ICONS.pin}<span>Pinned Goal, Contracts &amp; Decisions (Always Retained in Context)</span></span>
              <span class="section-sub tabular">${pinnedMsgs.length} item${pinnedMsgs.length === 1 ? '' : 's'}</span>
            </div>
            ${pinnedMsgs
              .slice(-5)
              .reverse()
              .map(
                (m) => `
                <div class="pinned-item">
                  <div style="min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">
                    <span class="chip indigo" style="margin-right:6px;">${esc(m.kind)}</span>
                    <strong>#${m.id}</strong> · ${esc(m.summary || m.content.slice(0, 120))}
                  </div>
                  ${m.fullPath ? `<button class="sm quiet" data-action="open-file" data-path="${esc(m.fullPath)}">Open .md</button>` : ''}
                </div>`,
              )
              .join('')}
          </div>`
        : ''
    }

    <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap;">
      <div class="filter-pills">
        <button class="filter-pill ${state.boardFleetFilter === 'all' ? 'active' : ''}" data-board-fleet="all">All</button>
        <button class="filter-pill gemini ${state.boardFleetFilter === 'gemini' ? 'active' : ''}" data-board-fleet="gemini">Gemini · Neon</button>
        <button class="filter-pill codex ${state.boardFleetFilter === 'codex' ? 'active' : ''}" data-board-fleet="codex">GPT · Astra</button>
        <button class="filter-pill ${state.boardFleetFilter === 'human' ? 'active' : ''}" data-board-fleet="human">Human</button>
      </div>
      <select id="board-author-filter">
        <option value="all" ${state.boardAuthorFilter === 'all' ? 'selected' : ''}>All authors (${state.board.length})</option>
        ${authors.map((a) => `<option value="${esc(a)}" ${state.boardAuthorFilter === a ? 'selected' : ''}>${esc(a)}</option>`).join('')}
      </select>
    </div>

    <div class="msg-list">
      ${
        msgs.length
          ? msgs
              .slice()
              .reverse()
              .map((m) => {
                const raw = String(m.content || m.summary || '');
                const isLong = raw.length > 1100;
                const expanded = state.expandedMessages.has(m.id);
                const shownText = isLong && !expanded ? `${raw.slice(0, 1100)}\n…` : raw;
                const typeCls = m.authorType || 'gemini';
                const chipCls = typeCls === 'codex' ? 'codex' : typeCls === 'manual' ? 'manual' : typeCls === 'human' ? 'indigo' : 'gemini';

                return `
                  <article class="msg-card type-${esc(typeCls)}">
                    <div class="msg-head">
                      <div class="msg-author">
                        <span class="chip ${chipCls}">${esc(typeCls === 'codex' ? 'GPT · Astra' : typeCls === 'gemini' ? 'Gemini · Neon' : typeCls)}</span>
                        <span>${esc(m.author)}</span>
                        ${m.to ? `<span style="color:var(--text-3);font-weight:400;">→ @${esc(m.to)}</span>` : ''}
                        <span class="chip">${esc(m.kind || 'update')}</span>
                        ${m.pinned ? `<span class="chip indigo">${ICONS.pin}Pinned</span>` : ''}
                      </div>
                      <div class="msg-meta tabular">#${m.id} · R${m.round || 1} · ${esc(fmtTime(m.ts))}</div>
                    </div>
                    <div class="msg-body">${renderMarkdownSafe(shownText)}</div>
                    <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap;">
                      <div class="msg-artifacts">
                        ${m.fullPath ? `<button class="sm" data-action="open-file" data-path="${esc(m.fullPath)}">Full .md</button>` : ''}
                        ${(m.artifacts || [])
                          .map((a) => `<button class="sm" data-action="open-file" data-path="${esc(a)}">Open ${esc(String(a).split(/[\\/]/).pop())}</button>`)
                          .join('')}
                      </div>
                      ${
                        isLong
                          ? `<button class="sm quiet" data-action="toggle-msg" data-msg-id="${m.id}">
                              ${expanded ? 'Show less' : `Expand (${fmtNum(raw.length)} chars)`}
                            </button>`
                          : ''
                      }
                    </div>
                  </article>
                `;
              })
              .join('')
          : '<div class="empty"><div class="empty-title">No Matching Messages</div><div>Adjust the fleet or author filter.</div></div>'
      }
    </div>

    <div class="composer">
      <div class="panel-title">${ICONS.bell}<span>Steering Note (Auto-Injected into Next Model Turn)</span></div>
      <textarea id="human-note-input" placeholder="Send guidance, stop orders, or a decision to Gemini Neon + GPT-6.3-Astra…">${esc(state.humanDraft)}</textarea>
      <div class="composer-row">
        <span class="section-sub">Persisted to board.jsonl · Auto-delivered via PreInvocation hook &amp; tool banners</span>
        <div style="display:flex;gap:6px;">
          <button id="btn-post-note">Queue Note</button>
          ${state.canMessage ? '<button id="btn-post-notify" class="primary">Post &amp; Wake Coordinator</button>' : ''}
        </div>
      </div>
    </div>
  `;
}

function renderManual(workers) {
  const manualWorkers = workers.filter((w) => w.provider === 'manual');
  if (!manualWorkers.length) {
    return `
      <div class="empty">
        <div class="empty-title">No Manual Slots Active</div>
        <div>Ask Antigravity to spawn a zero-automation manual user slot whenever you want human-in-the-loop review.</div>
      </div>
    `;
  }

  return manualWorkers
    .map((w) => {
      const m = w.manual || {};
      const draft = state.manualDrafts[w.name] || '';
      return `
        <div class="panel">
          <div class="panel-head">
            <div style="display:flex;align-items:center;gap:8px;">
              <span class="chip manual">Manual</span>
              <span class="panel-title">${esc(w.name)}</span>
              <span class="section-sub">${esc(w.role || '')}</span>
            </div>
            ${renderStatusBadge(w)}
          </div>
          <div class="model-chips">
            <span class="chip tabular">Round ${m.round || 1}</span>
            ${m.briefPath ? `<span class="chip mono" title="${esc(m.briefPath)}">Brief: ${esc(shortPath(m.briefPath))}</span>` : ''}
            ${m.replyPath ? `<span class="chip mono" title="${esc(m.replyPath)}">Reply: ${esc(shortPath(m.replyPath))}</span>` : ''}
          </div>
          <div style="display:flex;gap:6px;flex-wrap:wrap;">
            ${m.briefPath ? `<button class="sm" data-action="open-file" data-path="${esc(m.briefPath)}">Open Brief</button>` : ''}
            ${m.briefPreview ? `<button class="sm" data-action="copy-brief" data-worker="${esc(w.name)}">Copy Brief</button>` : ''}
            <button class="sm" data-action="manual-load-file" data-worker="${esc(w.name)}">Load from Reply File</button>
          </div>
          ${m.briefPreview ? `<div class="code-well">${esc(m.briefPreview)}</div>` : ''}
          <textarea data-manual-draft="${esc(w.name)}" placeholder="Paste manual reply here…" style="width:100%;min-height:88px;resize:vertical;">${esc(draft)}</textarea>
          <div style="display:flex;gap:6px;justify-content:flex-end;flex-wrap:wrap;">
            <button data-action="manual-submit" data-worker="${esc(w.name)}">Submit to Board</button>
            ${state.canMessage ? `<button class="primary" data-action="manual-submit-notify" data-worker="${esc(w.name)}">Submit &amp; Notify Coordinator</button>` : ''}
          </div>
        </div>
      `;
    })
    .join('');
}

function renderDiffHtml(diffText) {
  if (!diffText) return '<div class="empty">No diff changes yet.</div>';
  const html = diffText
    .split(/\r?\n/)
    .map((line) => {
      if (line.startsWith('+') && !line.startsWith('+++')) return `<span class="diff-add">${esc(line)}</span>`;
      if (line.startsWith('-') && !line.startsWith('---')) return `<span class="diff-del">${esc(line)}</span>`;
      if (line.startsWith('@@') || line.startsWith('diff --git')) return `<span class="diff-hunk">${esc(line)}</span>`;
      return esc(line);
    })
    .join('\n');
  return `<div class="diff-pre" data-scroll-id="diff-pre">${html}</div>`;
}

function renderDiffs(workers) {
  const wtWorkers = workers.filter((w) => w.worktree?.worktreePath && !w.worktree?.cleanedUp);
  if (!wtWorkers.length) {
    return `
      <div class="empty">
        <div class="empty-title">No Active Isolated Worktrees</div>
        <div>Spawn a Codex worker with <code>mode: "worktree"</code> (and optional <code>ownedPaths</code>) to inspect diffs and enforce the 3-stage Merge Gate here.</div>
      </div>
    `;
  }

  const activeName =
    state.selectedDiffWorker && wtWorkers.some((w) => w.name === state.selectedDiffWorker)
      ? state.selectedDiffWorker
      : wtWorkers[0].name;
  const activeWorker = wtWorkers.find((w) => w.name === activeName);
  const gate = getGateSummaryForWorker(activeWorker) || {};
  const strictGate = Boolean(state.swarm?.governance?.strictGate);
  const violations = state.diffData?.territoryViolations || [];

  return `
    <div class="panel">
      <div class="panel-head">
        <div style="display:flex;gap:8px;align-items:center;flex-wrap:wrap;">
          <span class="panel-title">${ICONS.branch}<span>Worktree Diff &amp; Merge Gate</span></span>
          <select id="diff-worker-select">
            ${wtWorkers
              .map((w) => `<option value="${esc(w.name)}" ${w.name === activeName ? 'selected' : ''}>${esc(w.name)} · ${esc(w.worktree.branch)}</option>`)
              .join('')}
          </select>
          <button class="sm" id="btn-reload-diff">${ICONS.refresh}Reload</button>
        </div>
        <div style="display:flex;gap:6px;flex-wrap:wrap;">
          ${
            gate.humanApproved
              ? `<button class="sm warn-btn" id="btn-revoke-merge" data-worker="${esc(activeName)}">Revoke Approval</button>`
              : `<button class="sm approve" id="btn-approve-merge" data-worker="${esc(activeName)}">${ICONS.check}Approve Merge</button>`
          }
          ${state.canMessage ? '<button class="sm primary" id="btn-ask-merge">Ask Coordinator to Merge</button>' : ''}
        </div>
      </div>

      <div class="gate-pipeline">
        <div class="gate-step ${gate.dryOk ? 'pass' : ''}">
          <span class="gate-step-label">1. Dry-Run Check</span>
          <span class="gate-step-val">${gate.dryOk ? `${ICONS.check}Verified` : 'Pending'}</span>
          <span class="gate-step-sub">${gate.dryOk ? 'Clean patch apply verified' : 'Required before merge apply'}</span>
        </div>
        <div class="gate-step ${gate.auditBlock ? 'block' : gate.auditPass ? 'pass' : ''}">
          <span class="gate-step-label">2. Independent Audit</span>
          <span class="gate-step-val">${gate.auditBlock ? `${ICONS.alert}VETOED` : gate.auditPass ? `${ICONS.shieldCheck}PASS` : strictGate ? 'Required' : 'Optional'}</span>
          <span class="gate-step-sub">${gate.auditReviewer ? `by ${esc(gate.auditReviewer)}` : 'Via gate_review tool'}</span>
        </div>
        <div class="gate-step ${gate.humanApproved ? 'pass' : ''}">
          <span class="gate-step-label">3. Human Boss Gate</span>
          <span class="gate-step-val">${gate.humanApproved ? `${ICONS.check}Approved` : 'Not Signed'}</span>
          <span class="gate-step-sub">${gate.fp ? `Bound to fp:${esc(gate.fp.slice(0, 8))}` : 'Fingerprint locked'}</span>
        </div>
      </div>

      <div class="model-chips">
        <span class="chip mono">branch ${esc(activeWorker?.worktree?.branch || '')}</span>
        <span class="chip mono">base ${esc((activeWorker?.worktree?.baseCommit || '').slice(0, 8))}</span>
        ${activeWorker?.ownedPaths?.length ? `<span class="chip mono">${ICONS.lock}owns: ${esc(activeWorker.ownedPaths.join(', '))}</span>` : '<span class="chip">Unrestricted paths</span>'}
      </div>

      ${
        violations.length
          ? `<div class="alert-box danger">${ICONS.alert}<span><strong>Territory Lock Violation:</strong> edited files outside ownedPaths: <code>${esc(violations.join(', '))}</code></span></div>`
          : ''
      }

      ${
        state.diffLoading
          ? '<div class="empty">Loading unified diff…</div>'
          : state.diffData?.error
            ? `<div class="empty">${esc(state.diffData.error)}</div>`
            : state.diffData
              ? `
                ${state.diffData.stat ? `<div class="code-well" style="max-height:130px;">${esc(state.diffData.stat)}</div>` : ''}
                ${renderDiffHtml(state.diffData.diff)}
              `
              : '<div class="empty">Click Reload to inspect worktree changes.</div>'
      }
    </div>
  `;
}

function renderPreservingScroll() {
  const savedWindowY = window.scrollY;
  const savedScrolls = {};
  document.querySelectorAll('[data-scroll-id]').forEach((el) => {
    savedScrolls[el.getAttribute('data-scroll-id')] = el.scrollTop;
  });

  render();

  window.scrollTo(0, savedWindowY);
  document.querySelectorAll('[data-scroll-id]').forEach((el) => {
    const id = el.getAttribute('data-scroll-id');
    if (savedScrolls[id] !== undefined) el.scrollTop = savedScrolls[id];
  });
}

function render() {
  const root = document.getElementById('root');
  if (!root) return;

  const swarm = state.swarm;
  const workers = swarm ? Object.values(swarm.workers || {}) : [];
  const fleet = state.fleetSummary;
  const wtCount = workers.filter((w) => w.worktree?.worktreePath && !w.worktree?.cleanedUp).length;
  const manualCount = workers.filter((w) => w.provider === 'manual').length;
  const useCompact = state.density === 'compact' || (state.density === 'auto' && workers.length >= 7);

  const gHealth = state.geminiHealth || { engine: 'Gemini Neon', ready: true, activeCount: 0 };
  const cHealth = state.codexHealth;
  const cCls = !cHealth ? 'warn' : cHealth.found && cHealth.authPresent ? 'codex' : 'err';
  const cText = !cHealth
    ? 'Codex…'
    : cHealth.found
      ? `${cHealth.defaultModel || 'GPT-6.3-Astra'}${fleet?.codex?.running ? ` · ${fleet.codex.running}` : ''}`
      : 'Codex missing';
  const gText = `${gHealth.engine || 'Gemini Neon'}${gHealth.activeCount ? ` · ${gHealth.activeCount}` : ''}`;

  let contentHtml = '';
  if (!swarm) {
    contentHtml = `
      <div class="empty">
        <div class="empty-title">Ready for Dual-Fleet Collaboration</div>
        <div>Start a Cross-Swarm session to orchestrate <strong>Gemini · Neon Swarm</strong> and <strong>GPT · Astra Swarm</strong> with hard governance gates.</div>
      </div>
    `;
  } else {
    const heroHtml = renderDualFleetHero(swarm, fleet);
    const navHtml = `
      <div class="nav-row">
        <div class="segmented" role="tablist">
          <button class="seg-btn ${state.activeTab === 'overview' ? 'active' : ''}" data-tab="overview">
            Overview <span class="seg-count tabular">${workers.length}</span>
          </button>
          <button class="seg-btn ${state.activeTab === 'board' ? 'active' : ''}" data-tab="board">
            Board <span class="seg-count tabular">${state.board.length}</span>
          </button>
          <button class="seg-btn ${state.activeTab === 'diffs' ? 'active' : ''}" data-tab="diffs">
            Diffs &amp; Gate <span class="seg-count tabular">${wtCount}</span>
          </button>
          ${
            manualCount > 0 || state.activeTab === 'manual'
              ? `<button class="seg-btn ${state.activeTab === 'manual' ? 'active' : ''}" data-tab="manual">
                  Manual <span class="seg-count tabular">${manualCount}</span>
                </button>`
              : ''
          }
        </div>

        ${
          state.activeTab === 'overview'
            ? `<div style="display:flex;align-items:center;gap:6px;flex-wrap:wrap;">
                <div class="filter-pills">
                  <button class="filter-pill ${state.fleetFilter === 'all' ? 'active' : ''}" data-fleet-filter="all">All</button>
                  <button class="filter-pill gemini ${state.fleetFilter === 'gemini' ? 'active' : ''}" data-fleet-filter="gemini">Neon</button>
                  <button class="filter-pill codex ${state.fleetFilter === 'codex' ? 'active' : ''}" data-fleet-filter="codex">Astra</button>
                </div>
                <button class="sm quiet" id="btn-toggle-density" title="Toggle Card / Compact List density">
                  ${useCompact ? `${ICONS.grid}Cards` : `${ICONS.rows}Compact`}
                </button>
              </div>`
            : ''
        }
      </div>
    `;

    let tabBody = '';
    if (state.activeTab === 'overview') tabBody = renderOverview(swarm, workers);
    else if (state.activeTab === 'board') tabBody = renderBoard();
    else if (state.activeTab === 'diffs') tabBody = renderDiffs(workers);
    else if (state.activeTab === 'manual') tabBody = renderManual(workers);

    contentHtml = heroHtml + navHtml + tabBody;
  }

  root.innerHTML = `
    <header class="topbar">
      <div class="brand-group">
        <div class="brand">
          <span class="brand-mark" aria-hidden="true">
            <svg width="13" height="13" viewBox="0 0 24 24" fill="none">
              <circle cx="7" cy="12" r="4" fill="#fff"/>
              <circle cx="17" cy="12" r="4" fill="#fff" fill-opacity="0.88"/>
              <path d="M9 8C11 6 13 6 15 8M9 16C11 18 13 18 15 16" stroke="#fff" stroke-width="1.8" stroke-linecap="round"/>
            </svg>
          </span>
          <span>Cross-Swarm</span>
        </div>
        <div class="engine-pills">
          <span class="engine-pill gemini tabular">
            <span class="status-dot ${gHealth.activeCount > 0 ? 'live' : ''}"></span>
            ${esc(gText)}
          </span>
          <span class="engine-pill ${cCls} tabular">
            <span class="status-dot ${fleet?.codex?.running > 0 ? 'live' : ''}"></span>
            ${esc(cText)}
          </span>
        </div>
      </div>

      <div class="topbar-controls">
        ${
          state.swarms.length
            ? `<select id="swarm-select" aria-label="Select Swarm">
                ${state.swarms
                  .map((s) => `<option value="${esc(s.id)}" ${s.id === state.selectedSwarmId ? 'selected' : ''}>${esc(s.title)} · ${esc(s.id.slice(-6))}</option>`)
                  .join('')}
              </select>`
            : ''
        }
        <button id="btn-refresh" title="Sync now">${ICONS.refresh}Sync</button>
      </div>
    </header>
    ${contentHtml}
  `;

  bindEvents();
}

function bindEvents() {
  document.getElementById('btn-refresh')?.addEventListener('click', () => {
    state.stateVersion = null;
    refreshState(true);
  });

  document.getElementById('swarm-select')?.addEventListener('change', (e) => {
    state.selectedSwarmId = e.target.value;
    state.stateVersion = null;
    state.diffData = null;
    refreshState(true);
  });

  document.getElementById('btn-toggle-strict-gate')?.addEventListener('click', toggleStrictGate);
  document.getElementById('btn-jump-pinned')?.addEventListener('click', () => {
    state.activeTab = 'board';
    state.boardFleetFilter = 'all';
    state.boardAuthorFilter = 'all';
    render();
  });
  document.getElementById('btn-jump-unread')?.addEventListener('click', () => {
    state.activeTab = 'board';
    state.boardFleetFilter = 'human';
    state.boardAuthorFilter = 'all';
    render();
  });
  document.getElementById('btn-toggle-density')?.addEventListener('click', () => {
    const workersCount = Object.keys(state.swarm?.workers || {}).length;
    const currentlyCompact = state.density === 'compact' || (state.density === 'auto' && workersCount >= 7);
    state.density = currentlyCompact ? 'cards' : 'compact';
    renderPreservingScroll();
  });

  document.querySelectorAll('[data-tab]').forEach((btn) => {
    btn.addEventListener('click', () => {
      state.activeTab = btn.getAttribute('data-tab');
      renderPreservingScroll();
      if (state.activeTab === 'diffs' && state.swarm) {
        const wt = Object.values(state.swarm.workers || {}).find((w) => w.worktree?.worktreePath && !w.worktree?.cleanedUp);
        if (wt && !state.diffData) loadDiff(state.selectedDiffWorker || wt.name);
      }
    });
  });

  document.querySelectorAll('[data-fleet-filter]').forEach((btn) => {
    btn.addEventListener('click', () => {
      state.fleetFilter = btn.getAttribute('data-fleet-filter');
      renderPreservingScroll();
    });
  });

  document.querySelectorAll('[data-tl-filter]').forEach((btn) => {
    btn.addEventListener('click', () => {
      state.timelineFilter = btn.getAttribute('data-tl-filter');
      renderPreservingScroll();
    });
  });

  document.querySelectorAll('[data-board-fleet]').forEach((btn) => {
    btn.addEventListener('click', () => {
      state.boardFleetFilter = btn.getAttribute('data-board-fleet');
      renderPreservingScroll();
    });
  });

  document.getElementById('board-author-filter')?.addEventListener('change', (e) => {
    state.boardAuthorFilter = e.target.value;
    renderPreservingScroll();
  });

  document.querySelectorAll('[data-action="toggle-events"]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const w = btn.getAttribute('data-worker');
      if (state.expandedWorkerEvents.has(w)) state.expandedWorkerEvents.delete(w);
      else state.expandedWorkerEvents.add(w);
      renderPreservingScroll();
    });
  });

  document.querySelectorAll('[data-action="jump-board"]').forEach((btn) => {
    btn.addEventListener('click', () => {
      state.activeTab = 'board';
      state.boardFleetFilter = 'all';
      state.boardAuthorFilter = btn.getAttribute('data-worker');
      render();
    });
  });

  document.querySelectorAll('[data-action="toggle-msg"]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const id = Number(btn.getAttribute('data-msg-id'));
      if (state.expandedMessages.has(id)) state.expandedMessages.delete(id);
      else state.expandedMessages.add(id);
      renderPreservingScroll();
    });
  });

  document.querySelectorAll('[data-action="stop-worker"]').forEach((btn) => {
    btn.addEventListener('click', () => stopWorker(btn.getAttribute('data-worker')));
  });
  document.querySelectorAll('[data-action="mark-idle"]').forEach((btn) => {
    btn.addEventListener('click', () => setWorkerIdle(btn.getAttribute('data-worker')));
  });

  document.querySelectorAll('[data-action="open-diff"]').forEach((btn) => {
    btn.addEventListener('click', () => {
      state.activeTab = 'diffs';
      loadDiff(btn.getAttribute('data-worker'));
    });
  });

  document.querySelectorAll('[data-action="goto-manual"]').forEach((btn) => {
    btn.addEventListener('click', () => {
      state.activeTab = 'manual';
      render();
    });
  });

  document.querySelectorAll('[data-action="open-file"]').forEach((btn) => {
    btn.addEventListener('click', () => openFileInPane(btn.getAttribute('data-path')));
  });

  document.querySelectorAll('[data-action="copy-brief"]').forEach((btn) => {
    btn.addEventListener('click', async () => {
      const w = state.swarm?.workers?.[btn.getAttribute('data-worker')];
      try {
        await navigator.clipboard.writeText(w?.manual?.briefPreview || '');
        showToast('Brief copied');
      } catch {
        showToast('Copy failed — use Open Brief');
      }
    });
  });

  document.querySelectorAll('[data-manual-draft]').forEach((ta) => {
    ta.addEventListener('input', (e) => {
      state.manualDrafts[ta.getAttribute('data-manual-draft')] = e.target.value;
    });
    ta.addEventListener('blur', () => {
      if (state.pendingSnap) {
        state.pendingSnap = false;
        renderPreservingScroll();
      }
    });
  });

  document.querySelectorAll('[data-action="manual-load-file"]').forEach((btn) => {
    btn.addEventListener('click', () => submitManual(btn.getAttribute('data-worker'), { fromFile: true }));
  });
  document.querySelectorAll('[data-action="manual-submit"]').forEach((btn) => {
    btn.addEventListener('click', () => submitManual(btn.getAttribute('data-worker'), { notifyCoordinator: false }));
  });
  document.querySelectorAll('[data-action="manual-submit-notify"]').forEach((btn) => {
    btn.addEventListener('click', () => submitManual(btn.getAttribute('data-worker'), { notifyCoordinator: true }));
  });

  const noteInput = document.getElementById('human-note-input');
  noteInput?.addEventListener('input', (e) => {
    state.humanDraft = e.target.value;
  });
  noteInput?.addEventListener('blur', () => {
    if (state.pendingSnap) {
      state.pendingSnap = false;
      renderPreservingScroll();
    }
  });

  document.getElementById('btn-post-note')?.addEventListener('click', () => postHumanNote(false));
  document.getElementById('btn-post-notify')?.addEventListener('click', () => postHumanNote(true));

  document.getElementById('diff-worker-select')?.addEventListener('change', (e) => loadDiff(e.target.value));
  document.getElementById('btn-reload-diff')?.addEventListener('click', () => {
    const sel = document.getElementById('diff-worker-select');
    loadDiff(sel ? sel.value : state.selectedDiffWorker);
  });
  document.getElementById('btn-approve-merge')?.addEventListener('click', (e) => {
    toggleHumanMergeApproval(e.currentTarget.getAttribute('data-worker'), true);
  });
  document.getElementById('btn-revoke-merge')?.addEventListener('click', (e) => {
    toggleHumanMergeApproval(e.currentTarget.getAttribute('data-worker'), false);
  });
  document.getElementById('btn-ask-merge')?.addEventListener('click', async () => {
    if (!state.swarm || !state.canMessage) return;
    const w = state.selectedDiffWorker || document.getElementById('diff-worker-select')?.value;
    if (!w) return;
    await app.sendMessage({
      role: 'user',
      content: [{
        type: 'text',
        text: `[Cross-Swarm] Please inspect the worktree diff for "${w}" in swarm ${state.swarm.id} using worker_diff, ensure Dry-Run & Merge Gate requirements pass, and run worker_merge.`,
      }],
    });
    showToast('Merge request sent to Coordinator');
  });
}

app.ontoolinput = () => {};
app.ontoolresult = (result) => {
  if (result?.structuredContent) {
    state.stateVersion = null;
    applySnapshot(result.structuredContent, true);
  }
};
app.onhostcontextchanged = (ctx) => {
  if (ctx?.theme) applyTheme(ctx.theme);
  if (ctx?.styles?.variables) applyHostStyleVariables(ctx.styles.variables);
};

async function boot() {
  try {
    await app.connect();
    state.connected = true;
    const caps = app.getHostCapabilities() || {};
    state.canMessage = Boolean(caps.message);
    const ctx = app.getHostContext();
    if (ctx?.theme) applyTheme(ctx.theme);
    if (ctx?.styles?.variables) applyHostStyleVariables(ctx.styles.variables);
    startElapsedTicker();
    await refreshState(true);
  } catch (err) {
    const root = document.getElementById('root');
    if (root) {
      root.innerHTML = `<div class="empty"><div class="empty-title">Connection Error</div><div>${esc(err?.message || err)}</div></div>`;
    }
  }
}

boot();
