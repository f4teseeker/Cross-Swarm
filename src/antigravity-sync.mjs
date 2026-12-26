/**
 * Optional documented Antigravity ConversationService sync.
 * Uses ONLY documented env vars (ANTIGRAVITY_LS_ADDRESS, ANTIGRAVITY_CSRF_TOKEN)
 * and documented product.v1.ConversationService methods when present.
 * Gracefully degrades to a no-op if unavailable in the MCP server environment.
 */

const CACHE_TTL_MS = 3000;
const syncCache = new Map();

export function getAntigravitySyncStatus() {
  const address = process.env.ANTIGRAVITY_LS_ADDRESS || '';
  const token = process.env.ANTIGRAVITY_CSRF_TOKEN || '';
  return {
    available: Boolean(address && token),
    hasConversationId: Boolean(process.env.ANTIGRAVITY_CONVERSATION_ID),
  };
}

async function callConversationService(method, body, timeoutMs = 600) {
  const address = process.env.ANTIGRAVITY_LS_ADDRESS;
  const token = process.env.ANTIGRAVITY_CSRF_TOKEN;
  if (!address || !token) return null;

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(`http://${address}/product.v1.ConversationService/${method}`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Connect-Protocol-Version': '1',
        'x-antigravity-csrf-token': token,
      },
      body: JSON.stringify(body || {}),
      signal: controller.signal,
    });
    if (!res.ok) return null;
    return await res.json();
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

function mapRunState(runState) {
  if (runState === 'RUN_STATE_RUNNING') return 'running';
  if (runState === 'RUN_STATE_CANCELLING') return 'stopped';
  if (runState === 'RUN_STATE_IDLE') return 'idle';
  return null;
}

export async function fetchConversationLiveState(conversationId) {
  if (!conversationId) return null;
  if (!getAntigravitySyncStatus().available) return null;

  const now = Date.now();
  const cached = syncCache.get(`get:${conversationId}`);
  if (cached && now - cached.ts < CACHE_TTL_MS) {
    return cached.value;
  }

  const data = await callConversationService('GetConversation', { conversationId });
  const conv = data?.conversation || null;
  const value = conv
    ? {
        id: conv.id || conversationId,
        title: conv.annotations?.title || conv.state?.summary || '',
        summary: conv.state?.summary || '',
        runState: conv.state?.runState || null,
        mappedStatus: mapRunState(conv.state?.runState),
        updateTime: conv.state?.updateTime || null,
      }
    : null;

  syncCache.set(`get:${conversationId}`, { ts: now, value });
  return value;
}

export async function fetchChildConversations(parentConversationId) {
  if (!parentConversationId) return [];
  if (!getAntigravitySyncStatus().available) return [];

  const now = Date.now();
  const cached = syncCache.get(`children:${parentConversationId}`);
  if (cached && now - cached.ts < CACHE_TTL_MS) {
    return cached.value;
  }

  const data = await callConversationService('ListConversations', {
    parentConversationId,
    pageSize: 30,
    includeArchived: false,
  });
  const list = Array.isArray(data?.conversations) ? data.conversations : [];
  const value = list.map((conv) => ({
    id: conv.id,
    title: conv.annotations?.title || conv.state?.summary || `Subagent ${String(conv.id || '').slice(0, 8)}`,
    summary: conv.state?.summary || '',
    runState: conv.state?.runState || null,
    mappedStatus: mapRunState(conv.state?.runState) || 'idle',
    updateTime: conv.state?.updateTime || conv.metadata?.createTime || null,
    createTime: conv.metadata?.createTime || null,
  }));

  syncCache.set(`children:${parentConversationId}`, { ts: now, value });
  return value;
}
