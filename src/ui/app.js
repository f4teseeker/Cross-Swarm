import {
  App,
  applyDocumentTheme,
  applyHostStyleVariables,
} from '@modelcontextprotocol/ext-apps';
import { z } from 'zod';

const app = new App({ name: 'Cross-Swarm', version: '0.2.0' }, {});

const state = {
  connected: false,
  canMessage: false,
  theme: 'dark',
  swarms: [],
  selectedSwarmId: null,
  swarm: null,
  fleetSummary: null,
  geminiHealth: null,
  codexHealth: null,
  board: [],
  workerEvents: {},
  activeTab: 'overview',
  fleetFilter: 'all', // 'all' | 'gemini' | 'codex' | 'manual'
  timelineFilter: 'all', // 'all' | 'gemini' | 'codex' | 'human'
  boardFleetFilter: 'all', // 'all' | 'gemini' | 'codex' | 'human'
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
  pendingSnap: null,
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
  if (m === 0) return `${s}s`;
  return `${m}:${String(s).padStart(2, '0')}`;
}

function shortPath(p) {
  if (!p) return '';
  const parts = String(p).replace(/\\/g, '/').split('/').filter(Boolean);
  if (parts.length <= 2) return String(p);
  return `…/${parts.slice(-2).join('/')}`;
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
    if (res?.isError) {
      showToast(`Unable to open in pane: ${shortPath(filePath)}`);
    }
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
    if (m.index > lastIndex) {
      blocks.push({ type: 'text', value: text.slice(lastIndex, m.index) });
    }
    blocks.push({ type: 'code', value: m[2] });
    lastIndex = codeFenceRe.lastIndex;
  }
  if (lastIndex < text.length) {
    blocks.push({ type: 'text', value: text.slice(lastIndex) });
  }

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
        const level = Math.min(4, heading[1].length + 1);
        htmlParts.push(`<h${level}>${renderInlineMd(esc(heading[2]))}</h${level}>`);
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
  if (!el) return false;
  const tag = el.tagName;
  return tag === 'TEXTAREA' || tag === 'INPUT' || tag === 'SELECT';
}

function applySnapshot(snap, forceRender = false) {
  if (!snap || typeof snap !== 'object') return;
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
  return Object.values(state.swarm.workers).some((w) => w.status === 'running');
}

function schedulePoll() {
  if (state.pollTimer) clearTimeout(state.pollTimer);
  const delay = hasRunningWorkers() ? 2000 : 6000;
  state.pollTimer = setTimeout(() => {
    refreshState(false);
  }, delay);
}

function startElapsedTicker() {
  if (state.tickTimer) clearInterval(state.tickTimer);
  state.tickTimer = setInterval(() => {
    document.querySelectorAll('[data-elapsed-start]').forEach((el) => {
      const iso = el.getAttribute('data-elapsed-start');
      if (!iso) return;
      const sec = Math.max(0, (Date.now() - Date.parse(iso)) / 1000);
      if (Number.isFinite(sec)) {
        el.textContent = fmtDuration(sec);
      }
    });
  }, 1000);
}

async function refreshState(manual = false) {
  if (!state.connected || state.inFlight) return;
  state.inFlight = true;
  try {
    const res = await app.callServerTool({
      name: 'app_get_state',
      arguments: state.selectedSwarmId ? { swarmId: state.selectedSwarmId } : {},
    });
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
    await app.callServerTool({
      name: 'app_stop_worker',
      arguments: { swarmId: state.swarm.id, workerName },
    });
    showToast(`Stop signal sent to ${workerName}`);
    await refreshState(true);
  } catch (err) {
    showToast(`Stop failed: ${err?.message || err}`);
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
    await refreshState(true);
    if (notifyCoordinator && state.canMessage) {
      await app.sendMessage({
        role: 'user',
        content: [
          {
            type: 'text',
            text: `[Cross-Swarm] Manual worker "${workerName}" submitted a reply (Board #${sc?.messageId}) in swarm ${state.swarm.id}. Please read it with board_read and continue coordination.`,
          },
        ],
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
    showToast(`Posted note #${sc?.messageId || ''}`);
    await refreshState(true);
    if (notifyCoordinator && state.canMessage) {
      await app.sendMessage({
        role: 'user',
        content: [
          {
            type: 'text',
            text: `[Cross-Swarm] I posted a steering note (Board #${sc?.messageId}) to swarm ${state.swarm.id}: ${content.slice(0, 300)}`,
          },
        ],
      });
    }
  } catch (err) {
    showToast(`Post failed: ${err?.message || err}`);
  }
}

function renderStatusBadge(w) {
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

function renderWorkerCard(w) {
  const isExpanded = state.expandedWorkerEvents.has(w.name);
  const allEvs = state.workerEvents[w.name] || [];
  const evs = allEvs.slice(-10).reverse();
  const isGemini = w.provider === 'gemini';
  const isCodex = w.provider === 'codex';
  const isRunning = w.status === 'running';
  const u = w.usage || {};
  const cachePct = u.input_tokens > 0 ? Math.round(((u.cached_input_tokens || 0) / u.input_tokens) * 100) : 0;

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
    <div class="worker-card provider-${esc(w.provider)} status-${esc(w.status)}">
      <div class="worker-head">
        <div style="min-width:0;">
          <div class="worker-title-row">
            <span class="worker-name">${esc(w.name)}</span>
            ${w.isCoordinator ? '<span class="chip indigo">Lead</span>' : ''}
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
        <span class="chip mono tabular">${w.turnsCompleted || 0} turn${(w.turnsCompleted || 0) === 1 ? '' : 's'}</span>
        ${w.lastDurationSec ? `<span class="chip mono tabular">${esc(fmtDuration(w.lastDurationSec))}</span>` : ''}
        ${u.output_tokens ? `<span class="chip mono tabular">out ${fmtNum(u.output_tokens)} · ${cachePct}% cache</span>` : ''}
        ${w.threadId ? `<span class="chip mono" title="${esc(w.threadId)}">sid ${esc(w.threadId.slice(0, 7))}</span>` : ''}
        ${w.conversationId ? `<span class="chip mono" title="${esc(w.conversationId)}">cid ${esc(w.conversationId.slice(0, 7))}</span>` : ''}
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
            ${isExpanded ? 'Hide Activity' : `Activity (${allEvs.length})`}
          </button>
          ${w.lastMessageId ? `<button class="sm quiet" data-action="jump-board" data-worker="${esc(w.name)}">Board #${w.lastMessageId}</button>` : ''}
          ${w.worktree?.worktreePath ? `<button class="sm" data-action="open-diff" data-worker="${esc(w.name)}">Diff</button>` : ''}
          ${w.provider === 'manual' ? `<button class="sm primary" data-action="goto-manual" data-worker="${esc(w.name)}">Open Slot</button>` : ''}
        </div>
        ${isRunning && isCodex ? `<button class="sm danger" data-action="stop-worker" data-worker="${esc(w.name)}">Stop</button>` : ''}
      </div>

      ${
        isExpanded
          ? `<div class="timeline-list" data-scroll-id="worker-ev-${esc(w.name)}" style="max-height:160px;">
              ${
                evs.length
                  ? evs
                      .map(
                        (e) => `
                        <div class="timeline-row" style="grid-template-columns:8px 52px 92px 1fr;">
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

function renderDualFleetHero(swarm, fleet) {
  const g = fleet?.gemini || { total: 0, subagents: 0, running: 0, turns: 0, messages: 0, models: [] };
  const c = fleet?.codex || { total: 0, running: 0, turns: 0, messages: 0, totalIn: 0, totalOut: 0, cachePct: 0, worktrees: 0 };
  const roundPct = Math.min(100, Math.round(((swarm.round || 1) / Math.max(1, swarm.maxRounds || 4)) * 100));

  return `
    <div class="hero-card">
      <div class="hero-top">
        <div style="min-width:0;flex:1;">
          <h1 class="hero-title">${esc(swarm.title)}</h1>
          <div class="hero-meta">
            <code>${esc(swarm.id)}</code>
            <code title="${esc(swarm.workspace)}">${esc(shortPath(swarm.workspace))}</code>
            <span class="tabular">${state.board.length} board posts</span>
          </div>
        </div>
        <div class="round-badge">
          <span class="round-text tabular">Round ${swarm.round || 1} of ${swarm.maxRounds || 4}</span>
          <div class="round-bar"><div class="round-fill" style="width:${roundPct}%"></div></div>
        </div>
      </div>

      ${swarm.goal ? `<p class="hero-goal">${esc(swarm.goal)}</p>` : ''}

      <div class="fleet-bento">
        <div class="fleet-tile gemini">
          <div class="fleet-tile-head">
            <span class="fleet-name"><span class="fleet-dot gemini"></span>Gemini · Neon Swarm</span>
            <span class="chip ${g.running ? 'gemini' : ''} tabular">
              ${g.running ? `${g.running} Active` : 'Standby'}
            </span>
          </div>
          <div class="fleet-kpis tabular">
            <div class="kpi-item">
              <span class="kpi-val">${g.total}</span>
              <span class="kpi-label">Nodes (${g.subagents} sub)</span>
            </div>
            <div class="kpi-item">
              <span class="kpi-val">${g.turns}</span>
              <span class="kpi-label">Turns</span>
            </div>
            <div class="kpi-item">
              <span class="kpi-val">${g.messages}</span>
              <span class="kpi-label">Board Posts</span>
            </div>
          </div>
          <div class="model-chips">
            ${
              (g.models || []).length
                ? g.models.slice(0, 4).map((m) => `<span class="chip gemini">${esc(m)}</span>`).join('')
                : '<span class="chip gemini">Gemini Neon</span>'
            }
            ${g.coordinatorPhase ? `<span class="chip">${esc(g.coordinatorPhase)}</span>` : ''}
            ${g.nativeSyncAvailable ? '<span class="chip indigo">Live Sync</span>' : ''}
          </div>
        </div>

        <div class="fleet-tile codex">
          <div class="fleet-tile-head">
            <span class="fleet-name"><span class="fleet-dot codex"></span>GPT · Astra Swarm</span>
            <span class="chip ${c.running ? 'codex' : ''} tabular">
              ${c.running ? `${c.running} Running` : c.total ? 'Idle' : 'Not Spawned'}
            </span>
          </div>
          <div class="fleet-kpis tabular">
            <div class="kpi-item">
              <span class="kpi-val">${c.total}</span>
              <span class="kpi-label">Workers (${c.worktrees} wt)</span>
            </div>
            <div class="kpi-item">
              <span class="kpi-val">${fmtNum(c.totalOut)}</span>
              <span class="kpi-label">Output Tok</span>
            </div>
            <div class="kpi-item">
              <span class="kpi-val">${c.turns}</span>
              <span class="kpi-label">Turns</span>
            </div>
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

function renderOverview(swarm, workers) {
  const geminiWorkers = workers
    .filter((w) => w.provider === 'gemini')
    .sort((a, b) => Number(Boolean(b.isCoordinator)) - Number(Boolean(a.isCoordinator)));
  const codexWorkers = workers.filter((w) => w.provider === 'codex');
  const manualWorkers = workers.filter((w) => w.provider === 'manual');

  const providerMap = {};
  for (const w of workers) providerMap[w.name] = w.provider;

  const mergedEvents = [];
  for (const [wName, evs] of Object.entries(state.workerEvents || {})) {
    const prov = providerMap[wName] || (wName.includes('astra') ? 'codex' : 'gemini');
    for (const ev of evs || []) {
      mergedEvents.push({ ...ev, workerName: wName, provider: prov });
    }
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
              <span class="section-title"><span class="fleet-dot gemini"></span>Gemini · Neon Swarm</span>
              <span class="section-sub tabular">${geminiWorkers.length} agent${geminiWorkers.length === 1 ? '' : 's'} · Coordinator &amp; Antigravity Subagents</span>
            </div>
            <div class="workers-grid">
              ${
                geminiWorkers.length
                  ? geminiWorkers.map(renderWorkerCard).join('')
                  : '<div class="empty">No Gemini workers registered yet.</div>'
              }
            </div>
          </section>`
        : ''
    }

    ${
      showCodex
        ? `<section class="fleet-section">
            <div class="section-header">
              <span class="section-title"><span class="fleet-dot codex"></span>GPT · Astra Swarm</span>
              <span class="section-sub tabular">${codexWorkers.length} worker${codexWorkers.length === 1 ? '' : 's'} · Local Codex CLI (max ${swarm.maxConcurrentCodex || 2} concurrent)</span>
            </div>
            <div class="workers-grid">
              ${
                codexWorkers.length
                  ? codexWorkers.map(renderWorkerCard).join('')
                  : '<div class="empty">No GPT-6.3-Astra workers spawned yet. Ask Antigravity to spawn an Astra auditor or worktree coder.</div>'
              }
            </div>
          </section>`
        : ''
    }

    ${
      showManual
        ? `<section class="fleet-section">
            <div class="section-header">
              <span class="section-title"><span class="fleet-dot manual"></span>Human-in-the-Loop Manual Slots</span>
              <span class="section-sub tabular">${manualWorkers.length} zero-automation slot${manualWorkers.length === 1 ? '' : 's'}</span>
            </div>
            <div class="workers-grid">${manualWorkers.map(renderWorkerCard).join('')}</div>
          </section>`
        : ''
    }

    <div class="panel">
      <div class="panel-head">
        <div style="display:flex;align-items:center;gap:10px;flex-wrap:wrap;">
          <span class="panel-title">Unified Activity Timeline</span>
          <div class="filter-pills">
            <button class="filter-pill ${state.timelineFilter === 'all' ? 'active' : ''}" data-tl-filter="all">All</button>
            <button class="filter-pill gemini ${state.timelineFilter === 'gemini' ? 'active' : ''}" data-tl-filter="gemini">Gemini · Neon</button>
            <button class="filter-pill codex ${state.timelineFilter === 'codex' ? 'active' : ''}" data-tl-filter="codex">GPT · Astra</button>
          </div>
        </div>
        <span class="section-sub tabular">${hasRunningWorkers() ? 'Live · 2s sync' : 'Idle · 6s sync'}</span>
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
  const authors = Array.from(new Set(state.board.map((m) => m.author)));
  let msgs = state.board;
  if (state.boardFleetFilter !== 'all') {
    msgs = msgs.filter((m) => (m.authorType || 'gemini') === state.boardFleetFilter);
  }
  if (state.boardAuthorFilter !== 'all') {
    msgs = msgs.filter((m) => m.author === state.boardAuthorFilter);
  }

  return `
    <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap;">
      <div class="filter-pills">
        <button class="filter-pill ${state.boardFleetFilter === 'all' ? 'active' : ''}" data-board-fleet="all">All</button>
        <button class="filter-pill gemini ${state.boardFleetFilter === 'gemini' ? 'active' : ''}" data-board-fleet="gemini">Gemini · Neon</button>
        <button class="filter-pill codex ${state.boardFleetFilter === 'codex' ? 'active' : ''}" data-board-fleet="codex">GPT · Astra</button>
        <button class="filter-pill ${state.boardFleetFilter === 'human' ? 'active' : ''}" data-board-fleet="human">Human</button>
      </div>
      <div style="display:flex;align-items:center;gap:8px;">
        <select id="board-author-filter">
          <option value="all" ${state.boardAuthorFilter === 'all' ? 'selected' : ''}>All authors (${state.board.length})</option>
          ${authors
            .map((a) => `<option value="${esc(a)}" ${state.boardAuthorFilter === a ? 'selected' : ''}>${esc(a)}</option>`)
            .join('')}
        </select>
      </div>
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
                      </div>
                      <div class="msg-meta tabular">#${m.id} · R${m.round || 1} · ${esc(fmtTime(m.ts))}</div>
                    </div>
                    <div class="msg-body">${renderMarkdownSafe(shownText)}</div>
                    <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap;">
                      <div class="msg-artifacts">
                        ${(m.artifacts || [])
                          .map(
                            (a) =>
                              `<button class="sm" data-action="open-file" data-path="${esc(a)}">Open ${esc(
                                String(a).split(/[\\/]/).pop(),
                              )}</button>`,
                          )
                          .join('')}
                      </div>
                      ${
                        isLong
                          ? `<button class="sm quiet" data-action="toggle-msg" data-msg-id="${m.id}">
                              ${expanded ? 'Show less' : `Show full message (${fmtNum(raw.length)} chars)`}
                            </button>`
                          : ''
                      }
                    </div>
                  </article>
                `;
              })
              .join('')
          : '<div class="empty"><div class="empty-title">No Matching Messages</div><div>Adjust the fleet or author filter to view the shared board.</div></div>'
      }
    </div>

    <div class="composer">
      <div class="panel-title">Steering Note</div>
      <textarea id="human-note-input" placeholder="Send guidance, constraints, or a decision to both Gemini Neon and GPT-6.3-Astra…">${esc(state.humanDraft)}</textarea>
      <div class="composer-row">
        <span class="section-sub">Saved directly to shared board.jsonl</span>
        <div style="display:flex;gap:6px;">
          <button id="btn-post-note">Post to Board</button>
          ${state.canMessage ? '<button id="btn-post-notify" class="primary">Post &amp; Notify Coordinator</button>' : ''}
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
        <div>When needed, ask Antigravity to create a zero-automation manual slot for external human-in-the-loop review.</div>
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
            ${
              state.canMessage
                ? `<button class="primary" data-action="manual-submit-notify" data-worker="${esc(w.name)}">Submit &amp; Notify Coordinator</button>`
                : ''
            }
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
  const wtWorkers = workers.filter((w) => w.worktree?.worktreePath);
  if (!wtWorkers.length) {
    return `
      <div class="empty">
        <div class="empty-title">No Isolated Worktrees</div>
        <div>Spawn a Codex worker with <code>mode: "worktree"</code> to inspect branch diffs and dry-run merges here.</div>
      </div>
    `;
  }

  const activeName =
    state.selectedDiffWorker && wtWorkers.some((w) => w.name === state.selectedDiffWorker)
      ? state.selectedDiffWorker
      : wtWorkers[0].name;
  const activeWorker = wtWorkers.find((w) => w.name === activeName);

  return `
    <div class="panel">
      <div class="panel-head">
        <div style="display:flex;gap:8px;align-items:center;flex-wrap:wrap;">
          <span class="panel-title">Worktree Diff</span>
          <select id="diff-worker-select">
            ${wtWorkers
              .map(
                (w) =>
                  `<option value="${esc(w.name)}" ${w.name === activeName ? 'selected' : ''}>${esc(w.name)} · ${esc(w.worktree.branch)}</option>`,
              )
              .join('')}
          </select>
          <button class="sm" id="btn-reload-diff">Reload</button>
        </div>
        ${state.canMessage ? '<button class="sm primary" id="btn-ask-merge">Review &amp; Merge</button>' : ''}
      </div>

      <div class="model-chips">
        <span class="chip mono">branch ${esc(activeWorker?.worktree?.branch || '')}</span>
        <span class="chip mono">base ${esc((activeWorker?.worktree?.baseCommit || '').slice(0, 8))}</span>
        <span class="chip mono" title="${esc(activeWorker?.worktree?.worktreePath || '')}">${esc(shortPath(activeWorker?.worktree?.worktreePath || ''))}</span>
      </div>

      ${
        state.diffLoading
          ? '<div class="empty">Loading unified diff…</div>'
          : state.diffData?.error
            ? `<div class="empty">${esc(state.diffData.error)}</div>`
            : state.diffData
              ? `
                ${state.diffData.stat ? `<div class="code-well" style="max-height:140px;">${esc(state.diffData.stat)}</div>` : ''}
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
    if (savedScrolls[id] !== undefined) {
      el.scrollTop = savedScrolls[id];
    }
  });
}

function render() {
  const root = document.getElementById('root');
  if (!root) return;

  const swarm = state.swarm;
  const workers = swarm ? Object.values(swarm.workers || {}) : [];
  const fleet = state.fleetSummary;
  const wtCount = workers.filter((w) => w.worktree?.worktreePath).length;
  const manualCount = workers.filter((w) => w.provider === 'manual').length;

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
        <div>Start a Cross-Swarm session to monitor your <strong>Gemini · Neon Swarm</strong> and <strong>GPT · Astra Swarm</strong> side by side in real time.</div>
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
            Diffs <span class="seg-count tabular">${wtCount}</span>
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
            ? `<div class="filter-pills">
                <button class="filter-pill ${state.fleetFilter === 'all' ? 'active' : ''}" data-fleet-filter="all">All Fleets</button>
                <button class="filter-pill gemini ${state.fleetFilter === 'gemini' ? 'active' : ''}" data-fleet-filter="gemini">Gemini · Neon</button>
                <button class="filter-pill codex ${state.fleetFilter === 'codex' ? 'active' : ''}" data-fleet-filter="codex">GPT · Astra</button>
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
                  .map(
                    (s) =>
                      `<option value="${esc(s.id)}" ${s.id === state.selectedSwarmId ? 'selected' : ''}>${esc(
                        s.title,
                      )} · ${esc(s.id.slice(-6))}</option>`,
                  )
                  .join('')}
              </select>`
            : ''
        }
        <button id="btn-refresh" title="Refresh live state">Refresh</button>
      </div>
    </header>
    ${contentHtml}
  `;

  bindEvents();
}

function bindEvents() {
  document.getElementById('btn-refresh')?.addEventListener('click', () => refreshState(true));

  document.getElementById('swarm-select')?.addEventListener('change', (e) => {
    state.selectedSwarmId = e.target.value;
    state.diffData = null;
    refreshState(true);
  });

  document.querySelectorAll('[data-tab]').forEach((btn) => {
    btn.addEventListener('click', () => {
      state.activeTab = btn.getAttribute('data-tab');
      renderPreservingScroll();
      if (state.activeTab === 'diffs' && state.swarm) {
        const wt = Object.values(state.swarm.workers || {}).find((w) => w.worktree?.worktreePath);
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
      const w = btn.getAttribute('data-worker');
      state.activeTab = 'board';
      state.boardFleetFilter = 'all';
      state.boardAuthorFilter = w;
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
  document.getElementById('btn-ask-merge')?.addEventListener('click', async () => {
    if (!state.swarm || !state.canMessage) return;
    const w = state.selectedDiffWorker || document.getElementById('diff-worker-select')?.value;
    if (!w) return;
    await app.sendMessage({
      role: 'user',
      content: [
        {
          type: 'text',
          text: `[Cross-Swarm] Please inspect the worktree diff for "${w}" in swarm ${state.swarm.id} using worker_diff, verify there are no regressions, and run worker_merge (dryRun first) if it looks good.`,
        },
      ],
    });
    showToast('Merge review requested');
  });
}

// Register handlers BEFORE connect() per MCP Apps spec
app.ontoolinput = () => {};
app.ontoolresult = (result) => {
  if (result?.structuredContent) {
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
