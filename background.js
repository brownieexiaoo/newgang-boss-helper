'use strict';

const resumeRoute = /^https:\/\/www\.zhipin\.com\/web\/geek\/resume\/?(?:[?#].*)?$/;
const resumePanelPath = 'resume-panel.html';
const unsupportedSidePanel = '当前浏览器不支持侧栏（需 Chrome 114+ 或 Edge 114+）';
const BINDINGS_SESSION_KEY = 'newgang:resumeTabBindings';
const tabBindings = new Map();
const tokenToTabId = new Map();

function extractBindTokenFromPath(panelPath) {
  if (typeof panelPath !== 'string' || !panelPath.startsWith(`${resumePanelPath}?`)) return '';
  try {
    const query = panelPath.slice(panelPath.indexOf('?') + 1);
    return new URLSearchParams(query).get('bind') || '';
  } catch {
    return '';
  }
}

function persistTabBindings() {
  if (!chrome.storage?.session?.set) return;
  const serialized = {};
  for (const [tabId, entry] of tabBindings) {
    serialized[String(tabId)] = {
      tabId: entry.tabId,
      token: entry.token,
      path: entry.path,
      url: entry.url,
      windowId: entry.windowId,
      configured: Boolean(entry.configured),
    };
  }
  chrome.storage.session.set({ [BINDINGS_SESSION_KEY]: serialized }).catch(() => {});
}

let bindingsHydrated = !chrome.storage?.session?.get;
const hydrationPromise = chrome.storage?.session?.get
  ? chrome.storage.session
      .get(BINDINGS_SESSION_KEY)
      .then((res) => {
        const stored = res?.[BINDINGS_SESSION_KEY];
        if (stored && typeof stored === 'object') {
          for (const entry of Object.values(stored)) {
            if (!entry || !Number.isInteger(entry.tabId) || typeof entry.token !== 'string' || !entry.token) continue;
            if (!tabBindings.has(entry.tabId)) {
              const restored = {
                tabId: entry.tabId,
                token: entry.token,
                path: typeof entry.path === 'string' && entry.path ? entry.path : `${resumePanelPath}?bind=${encodeURIComponent(entry.token)}`,
                url: typeof entry.url === 'string' ? entry.url : '',
                windowId: entry.windowId ?? null,
                configured: Boolean(entry.configured),
              };
              tabBindings.set(restored.tabId, restored);
              tokenToTabId.set(restored.token, restored.tabId);
            }
          }
        }
      })
      .catch(() => {})
      .finally(() => {
        bindingsHydrated = true;
      })
  : Promise.resolve();

async function openDashboard(jobId) {
  const baseUrl = chrome.runtime.getURL('dashboard.html');
  const targetUrl = jobId ? `${baseUrl}#job=${encodeURIComponent(String(jobId))}` : baseUrl;
  let existing;
  try {
    [existing] = await chrome.tabs.query({ url: `${baseUrl}*` });
  } catch {
    existing = undefined;
  }
  if (existing) {
    await chrome.tabs.update(existing.id, { url: targetUrl, active: true });
    await chrome.windows.update(existing.windowId, { focused: true }).catch(() => {});
  } else {
    await chrome.tabs.create({ url: targetUrl });
  }
}

chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
  if (message?.type !== 'openDashboard') return;
  openDashboard(message.jobId).then(
    () => sendResponse({ ok: true }),
    () => sendResponse({ ok: false }),
  );
  return true;
});

function createBindingToken() {
  if (globalThis.crypto?.randomUUID) return globalThis.crypto.randomUUID();
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 12)}`;
}

function ensureTabBinding(tabId, url = '', windowId = null, existingToken = '') {
  const existing = tabBindings.get(tabId);
  if (existing) {
    let changed = false;
    if (url && existing.url !== url) {
      existing.url = url;
      changed = true;
    }
    if (windowId !== null && windowId !== undefined && existing.windowId !== windowId) {
      existing.windowId = windowId;
      changed = true;
    }
    if (changed) persistTabBindings();
    return existing;
  }
  const token = existingToken || createBindingToken();
  const entry = {
    tabId,
    token,
    path: `${resumePanelPath}?bind=${encodeURIComponent(token)}`,
    url,
    windowId,
    configured: false,
  };
  tabBindings.set(tabId, entry);
  tokenToTabId.set(token, tabId);
  persistTabBindings();
  return entry;
}

function clearTabBinding(tabId) {
  const existing = tabBindings.get(tabId);
  if (!existing) return;
  const scopeKey = existing.token;
  tokenToTabId.delete(scopeKey);
  tabBindings.delete(tabId);
  persistTabBindings();
  cleanupScopeResources(scopeKey);
}

async function recoverTabBindingFromSidePanel(tabId, url = '', windowId = null) {
  await hydrationPromise;
  const cached = tabBindings.get(tabId);
  if (cached) {
    ensureTabBinding(tabId, url, windowId);
    return cached;
  }
  if (chrome.sidePanel?.getOptions) {
    try {
      const opts = await chrome.sidePanel.getOptions({ tabId });
      const existingToken = extractBindTokenFromPath(opts?.path);
      if (existingToken && opts?.enabled) {
        const recovered = ensureTabBinding(tabId, url, windowId, existingToken);
        recovered.configured = true;
        persistTabBindings();
        return recovered;
      }
    } catch {
      // Ignore getOptions errors and fall through
    }
  }
  return null;
}

async function syncResumeSidePanel(tabId, enabled, url = '', windowId = null) {
  if (!chrome.sidePanel?.setOptions) return { ok: false, supported: false };
  try {
    await hydrationPromise;
    if (!enabled) {
      clearTabBinding(tabId);
      await chrome.sidePanel.setOptions({ tabId, path: resumePanelPath, enabled: false });
      return { ok: true, supported: true };
    }
    const recovered = await recoverTabBindingFromSidePanel(tabId, url, windowId);
    const entry = recovered || ensureTabBinding(tabId, url, windowId);
    if (entry.configured) return { ok: true, supported: true };
    entry.configured = true;
    persistTabBindings();
    await chrome.sidePanel.setOptions({ tabId, path: entry.path, enabled: true });
    return { ok: true, supported: true };
  } catch {
    const entry = tabBindings.get(tabId);
    if (entry) {
      entry.configured = false;
      persistTabBindings();
    }
    return { ok: false, supported: false };
  }
}

async function openResumeSidePanel(tabId, url = '', windowId = null) {
  if (!chrome.sidePanel?.open) return { ok: false, supported: false, reason: unsupportedSidePanel };
  try {
    if (bindingsHydrated) {
      const entry = ensureTabBinding(tabId, url, windowId);
      if (entry.configured) {
        // Side panel path is already bound for this tab; avoid setOptions so an open panel never reloads.
        await chrome.sidePanel.open({ tabId });
        return { ok: true, supported: true };
      }
      entry.configured = true;
      persistTabBindings();
      const options = chrome.sidePanel.setOptions?.({ tabId, path: entry.path, enabled: true });
      // Call open before yielding; awaiting setOptions would lose the click gesture.
      await Promise.all([options, chrome.sidePanel.open({ tabId })]);
      return { ok: true, supported: true };
    }

    // Service worker just restarted: invoke open synchronously to keep the user gesture
    // without touching setOptions until we recover any existing binding.
    const openAttempt = chrome.sidePanel.open({ tabId });
    const recovered = await recoverTabBindingFromSidePanel(tabId, url, windowId);
    if (recovered?.configured) {
      await openAttempt;
      return { ok: true, supported: true };
    }
    const entry = ensureTabBinding(tabId, url, windowId);
    entry.configured = true;
    persistTabBindings();
    await chrome.sidePanel.setOptions?.({ tabId, path: entry.path, enabled: true });
    try {
      await openAttempt;
    } catch {
      await chrome.sidePanel.open({ tabId });
    }
    return { ok: true, supported: true };
  } catch {
    const entry = tabBindings.get(tabId);
    if (entry) {
      entry.configured = false;
      persistTabBindings();
    }
    return { ok: false, supported: true, reason: '未能打开简历侧栏，请重试。' };
  }
}

chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  if (message?.type === 'resume:getBindingTab' && sender.id === chrome.runtime.id && !sender.tab) {
    const token = typeof message.token === 'string' ? message.token.trim() : '';
    if (!token) {
      sendResponse({ ok: false, reason: 'missing_token' });
      return;
    }
    hydrationPromise.then(() => {
      const boundTabId = tokenToTabId.get(token);
      const entry = boundTabId !== undefined ? tabBindings.get(boundTabId) : null;
      if (!entry) {
        sendResponse({ ok: false, reason: 'invalid_token' });
        return;
      }
      sendResponse({ ok: true, tabId: entry.tabId, url: entry.url });
    });
    return true;
  }
  const tabId = sender.tab?.id;
  if (!Number.isInteger(tabId) || tabId < 0 || sender.frameId !== 0) return;
  if (message?.type === 'resume:syncSidePanel') {
    const enabled = Boolean(message.enabled);
    if (enabled && !resumeRoute.test(sender.url ?? '')) return;
    syncResumeSidePanel(tabId, enabled, sender.url ?? '', sender.tab?.windowId ?? null).then(sendResponse);
    return true;
  }
  if (message?.type === 'resume:openSidePanel' && resumeRoute.test(sender.url ?? '')) {
    openResumeSidePanel(tabId, sender.url ?? '', sender.tab?.windowId ?? null).then(sendResponse);
    return true;
  }
});

chrome.tabs.onUpdated.addListener((tabId, changeInfo, tab) => {
  if (!chrome.sidePanel?.setOptions) return;
  const { url, status } = changeInfo;
  // Chrome can redact a destination outside the extension's host permission.
  if (url === undefined && (status !== 'loading' || tab?.url)) return;
  if (!resumeRoute.test(url ?? '')) {
    hydrationPromise.then(() => {
      clearTabBinding(tabId);
    });
    chrome.sidePanel.setOptions({ tabId, enabled: false }).catch(() => {});
  }
});

chrome.tabs.onRemoved?.addListener((tabId) => {
  hydrationPromise.then(() => {
    clearTabBinding(tabId);
  });
});

// ---- Background-Owned Native Messaging Bridge & Persistent Parse Lifecycle ----

const BRIDGE_PORT_NAME = 'newgang-resume-bridge';
const NATIVE_HOST_NAME = 'com.newgang.resume_bridge';
const HISTORY_STORAGE_KEY = 'newgang:resumeHistory';
const LAST_OUTCOME_SESSION_KEY = 'newgang:resumeLastOutcome';
const MAX_HISTORY_RECORDS = 10;

const bridgePortsByScope = new Map();
const activeJobsByScope = new Map();
const requestIdToScope = new Map();
const pendingOutcomesByScope = new Map();
let nativePort = null;
const nativeState = {
  nativeChecked: false,
  nativeAvailable: false,
  agents: [],
};
let bgHistoryQueue = Promise.resolve();

function extractPortScopeKey(portName) {
  if (typeof portName !== 'string') return 'default';
  if (portName === BRIDGE_PORT_NAME) return 'default';
  if (portName.startsWith(`${BRIDGE_PORT_NAME}:`)) {
    try {
      return decodeURIComponent(portName.slice(BRIDGE_PORT_NAME.length + 1)) || 'default';
    } catch {
      return 'default';
    }
  }
  return '';
}

function getScopePorts(scopeKey) {
  let set = bridgePortsByScope.get(scopeKey);
  if (!set) {
    set = new Set();
    bridgePortsByScope.set(scopeKey, set);
  }
  return set;
}

function totalBridgePortCount() {
  let count = 0;
  for (const set of bridgePortsByScope.values()) count += set.size;
  return count;
}

function stripTransientFieldsForSession(outcome) {
  if (!outcome || typeof outcome !== 'object') return null;
  const copy = { ...outcome };
  delete copy.resumeText;
  return copy;
}

function persistPendingOutcomesToSession() {
  if (!chrome.storage?.session) return;
  const serialized = {};
  for (const [scopeKey, outcome] of pendingOutcomesByScope) {
    const clean = stripTransientFieldsForSession(outcome);
    if (clean) serialized[scopeKey] = clean;
  }
  if (Object.keys(serialized).length === 0 && chrome.storage.session.remove) {
    chrome.storage.session.remove(LAST_OUTCOME_SESSION_KEY).catch(() => {});
  } else if (chrome.storage.session.set) {
    chrome.storage.session.set({ [LAST_OUTCOME_SESSION_KEY]: serialized }).catch(() => {});
  }
}

const outcomeHydrationPromise = chrome.storage?.session?.get
  ? chrome.storage.session
      .get(LAST_OUTCOME_SESSION_KEY)
      .then((res) => {
        const stored = res?.[LAST_OUTCOME_SESSION_KEY];
        if (!stored || typeof stored !== 'object') return;
        for (const [scopeKey, outcome] of Object.entries(stored)) {
          if (outcome && typeof outcome === 'object' && !pendingOutcomesByScope.has(scopeKey)) {
            pendingOutcomesByScope.set(scopeKey, outcome);
          }
        }
      })
      .catch(() => {})
  : Promise.resolve();

function setPendingParseOutcome(scopeKey, outcome) {
  if (outcome) pendingOutcomesByScope.set(scopeKey, outcome);
  else pendingOutcomesByScope.delete(scopeKey);
  persistPendingOutcomesToSession();
}

function clearPendingParseOutcome(scopeKey, requestId = '') {
  const existing = pendingOutcomesByScope.get(scopeKey);
  if (!existing) return;
  if (requestId && existing.requestId && existing.requestId !== requestId) return;
  pendingOutcomesByScope.delete(scopeKey);
  persistPendingOutcomesToSession();
}

function broadcastToScope(scopeKey, payload) {
  const set = bridgePortsByScope.get(scopeKey);
  if (!set) return;
  for (const port of [...set]) {
    try {
      port.postMessage(payload);
    } catch {
      set.delete(port);
    }
  }
  if (set.size === 0) bridgePortsByScope.delete(scopeKey);
}

function broadcastToAllScopes(payload) {
  for (const scopeKey of [...bridgePortsByScope.keys()]) {
    broadcastToScope(scopeKey, payload);
  }
}

function sendBridgeStateToScope(scopeKey) {
  broadcastToScope(scopeKey, {
    type: 'bridge:state',
    nativeChecked: nativeState.nativeChecked,
    nativeAvailable: nativeState.nativeAvailable,
    agents: nativeState.agents,
    activeJob: activeJobsByScope.get(scopeKey) || null,
    pendingOutcome: pendingOutcomesByScope.get(scopeKey) || null,
  });
}

function closeNativeHostIfIdle() {
  if (activeJobsByScope.size === 0 && totalBridgePortCount() === 0 && nativePort) {
    const port = nativePort;
    nativePort = null;
    try {
      port.disconnect();
    } catch {
      // Ignore already disconnected
    }
  }
}

function cleanupScopeResources(scopeKey) {
  if (!scopeKey) return;
  clearPendingParseOutcome(scopeKey);
  const job = activeJobsByScope.get(scopeKey);
  if (job) {
    activeJobsByScope.delete(scopeKey);
    requestIdToScope.delete(job.requestId);
    if (nativePort) {
      try {
        nativePort.postMessage({ type: 'cancel', requestId: job.requestId });
      } catch {
        // Ignore
      }
    }
  }
  closeNativeHostIfIdle();
}

function isPlausibleResumeData(data) {
  return Boolean(
    data &&
      typeof data === 'object' &&
      !Array.isArray(data) &&
      (data.schemaVersion === 'boss-resume/v2' || data.schemaVersion === 'boss-resume/v1') &&
      Array.isArray(data.works) &&
      Array.isArray(data.projects) &&
      Array.isArray(data.educations)
  );
}

// Single serialized owner for all chrome.storage.local['newgang:resumeHistory'] mutations.
function mutateHistorySerialized(op, payload = {}) {
  if (!chrome.storage?.local?.get || !chrome.storage?.local?.set) {
    return Promise.resolve({ ok: false, error: 'storage_unavailable', recordId: null, records: null });
  }
  const task = async () => {
    try {
      if (op === 'clear') {
        if (typeof chrome.storage.local.remove === 'function') {
          await chrome.storage.local.remove(HISTORY_STORAGE_KEY);
        } else {
          await chrome.storage.local.set({ [HISTORY_STORAGE_KEY]: [] });
        }
        return { ok: true, recordId: null, records: [] };
      }

      const res = await chrome.storage.local.get(HISTORY_STORAGE_KEY);
      const existing = Array.isArray(res?.[HISTORY_STORAGE_KEY]) ? res[HISTORY_STORAGE_KEY] : [];
      let next = existing;
      let recordId = null;

      if (op === 'prepend') {
        const rec = payload.record;
        if (!rec || !isPlausibleResumeData(rec.data)) {
          return { ok: false, error: 'invalid_record', recordId: null, records: existing };
        }
        recordId = typeof rec.id === 'string' && rec.id.trim() ? rec.id.trim() : createBindingToken();
        const normalized = {
          id: recordId,
          fileName: String(rec.fileName || '本地简历.pdf'),
          parsedAt: Number(rec.parsedAt) || Date.now(),
          parsedByLabel: String(rec.parsedByLabel || '本地 Agent'),
          data: rec.data,
          warnings: Array.isArray(rec.warnings) ? rec.warnings.filter((w) => typeof w === 'string' && w.trim()) : [],
          syncedCardKeys: Array.isArray(rec.syncedCardKeys)
            ? [...new Set(rec.syncedCardKeys.filter((k) => typeof k === 'string' && k.trim()))]
            : [],
        };
        next = [normalized, ...existing.filter((item) => item && item.id !== recordId)].slice(0, MAX_HISTORY_RECORDS);
      } else if (op === 'update') {
        const id = typeof payload.id === 'string' ? payload.id : '';
        const idx = existing.findIndex((item) => item && item.id === id);
        if (idx === -1) {
          // Record was deleted elsewhere; do not resurrect.
          return { ok: true, recordId: null, records: existing, skipped: true };
        }
        const updated = { ...existing[idx] };
        if (payload.data !== undefined) {
          if (!isPlausibleResumeData(payload.data)) {
            return { ok: false, error: 'invalid_record', recordId: id, records: existing };
          }
          updated.data = payload.data;
        }
        if (Array.isArray(payload.syncedCardKeys)) {
          updated.syncedCardKeys = [...new Set(payload.syncedCardKeys.filter((k) => typeof k === 'string' && k.trim()))];
        }
        next = [...existing];
        next[idx] = updated;
        recordId = id;
      } else if (op === 'delete') {
        const id = typeof payload.id === 'string' ? payload.id : '';
        next = existing.filter((item) => item && item.id !== id);
        recordId = id;
      } else {
        return { ok: false, error: 'unknown_op', recordId: null, records: existing };
      }

      if (next.length === 0 && typeof chrome.storage.local.remove === 'function') {
        await chrome.storage.local.remove(HISTORY_STORAGE_KEY);
      } else {
        await chrome.storage.local.set({ [HISTORY_STORAGE_KEY]: next });
      }
      return { ok: true, recordId, records: next };
    } catch {
      return { ok: false, error: 'storage_error', recordId: null, records: null };
    }
  };
  bgHistoryQueue = bgHistoryQueue.then(task, task);
  return bgHistoryQueue;
}

function persistCompletedParseToHistory({ fileName, parsedByLabel, data, warnings }) {
  return mutateHistorySerialized('prepend', {
    record: {
      id: createBindingToken(),
      fileName: String(fileName || '本地简历.pdf'),
      parsedAt: Date.now(),
      parsedByLabel: String(parsedByLabel || '本地 Agent'),
      data,
      warnings,
      syncedCardKeys: [],
    },
  });
}

chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  if (message?.type !== 'resume:history:mutate') return;
  if (sender.id !== chrome.runtime.id || sender.tab) return;
  mutateHistorySerialized(message.op, message).then(sendResponse);
  return true;
});

function ensureNativeHostPort() {
  if (nativePort) return nativePort;
  if (!chrome.runtime?.connectNative) return null;
  let port;
  try {
    port = chrome.runtime.connectNative(NATIVE_HOST_NAME);
  } catch {
    nativeState.nativeChecked = true;
    nativeState.nativeAvailable = false;
    nativeState.agents = [];
    return null;
  }
  nativePort = port;

  port.onMessage.addListener((msg) => {
    if (nativePort !== port || !msg) return;

    if (msg.type === 'detect:result') {
      nativeState.nativeChecked = true;
      nativeState.nativeAvailable = true;
      nativeState.agents = Array.isArray(msg.agents) ? msg.agents : [];
      broadcastToAllScopes({
        type: 'detect:result',
        requestId: msg.requestId || '',
        hostVersion: msg.hostVersion || '',
        agents: nativeState.agents,
      });
      closeNativeHostIfIdle();
      return;
    }

    if (msg.type === 'parse:progress') {
      const scopeKey = requestIdToScope.get(msg.requestId);
      if (!scopeKey) return;
      const activeJob = activeJobsByScope.get(scopeKey);
      if (!activeJob || msg.requestId !== activeJob.requestId) return;
      const attempt = Number(msg.attempt) || activeJob.attempt || 1;
      const isValidating = msg.stage === 'validating';
      const isRetry = msg.stage === 'retrying' || attempt > 1;
      const updated = {
        ...activeJob,
        attempt,
        maxAttempts: Number(msg.maxAttempts) || activeJob.maxAttempts,
        stage: isValidating ? 'validate' : 'agent',
        pct: isValidating ? 90 : isRetry ? Math.min(82, 52 + attempt * 12) : 52,
        message: msg.message || activeJob.message,
      };
      activeJobsByScope.set(scopeKey, updated);
      broadcastToScope(scopeKey, {
        type: 'parse:progress',
        requestId: updated.requestId,
        stage: msg.stage,
        phase: updated.stage,
        attempt: updated.attempt,
        maxAttempts: updated.maxAttempts,
        pct: updated.pct,
        message: updated.message,
        startedAt: updated.startedAt,
        fileName: updated.fileName,
      });
      return;
    }

    if (msg.type === 'error') {
      const scopeKey = msg.requestId ? requestIdToScope.get(msg.requestId) : null;
      if (!scopeKey) {
        if (!msg.requestId) broadcastToAllScopes(msg);
        return;
      }
      const failedJob = activeJobsByScope.get(scopeKey);
      if (!failedJob || (msg.requestId && msg.requestId !== failedJob.requestId)) return;
      activeJobsByScope.delete(scopeKey);
      requestIdToScope.delete(failedJob.requestId);
      const errMsg = msg.message || '本地 Agent 桥接发生异常，已停止解析。';
      const scopePorts = bridgePortsByScope.get(scopeKey);
      if (scopePorts && scopePorts.size > 0) {
        broadcastToScope(scopeKey, {
          type: 'parse:result',
          requestId: failedJob.requestId,
          ok: false,
          code: msg.code || 'host_error',
          message: errMsg,
          fileName: failedJob.fileName,
        });
      } else {
        setPendingParseOutcome(scopeKey, {
          requestId: failedJob.requestId,
          ok: false,
          code: msg.code || 'host_error',
          message: errMsg,
          fileName: failedJob.fileName,
          pdfPageCount: failedJob.pdfPageCount || 0,
          resumeText: failedJob.resumeText || '',
          finishedAt: Date.now(),
        });
      }
      closeNativeHostIfIdle();
      return;
    }

    if (msg.type === 'parse:result') {
      const scopeKey = requestIdToScope.get(msg.requestId);
      if (!scopeKey) return;
      const finishedJob = activeJobsByScope.get(scopeKey);
      if (!finishedJob || msg.requestId !== finishedJob.requestId) return;
      activeJobsByScope.delete(scopeKey);
      requestIdToScope.delete(finishedJob.requestId);

      if (msg.ok && isPlausibleResumeData(msg.data)) {
        const parsedByLabel = `${msg.agentName || finishedJob.agentName || msg.agentId || finishedJob.agentId}（第 ${msg.attempt || 1} 次校验通过）`;
        persistCompletedParseToHistory({
          fileName: finishedJob.fileName,
          parsedByLabel,
          data: msg.data,
          warnings: msg.warnings,
        }).then(({ ok: persistedOk, recordId }) => {
          const payload = {
            ...msg,
            fileName: finishedJob.fileName,
            parsedByLabel,
            historyRecordId: persistedOk ? recordId : null,
            persistenceFailed: !persistedOk,
          };
          const scopePorts = bridgePortsByScope.get(scopeKey);
          if (scopePorts && scopePorts.size > 0) {
            broadcastToScope(scopeKey, payload);
          } else {
            setPendingParseOutcome(scopeKey, {
              requestId: finishedJob.requestId,
              ok: true,
              fileName: finishedJob.fileName,
              parsedByLabel,
              historyRecordId: persistedOk ? recordId : null,
              persistenceFailed: !persistedOk,
              data: persistedOk ? undefined : msg.data,
              warnings: persistedOk ? undefined : (Array.isArray(msg.warnings) ? msg.warnings : []),
              finishedAt: Date.now(),
            });
          }
          closeNativeHostIfIdle();
        });
        return;
      }

      const scopePorts = bridgePortsByScope.get(scopeKey);
      if (scopePorts && scopePorts.size > 0) {
        broadcastToScope(scopeKey, {
          ...msg,
          fileName: finishedJob.fileName,
        });
      } else if (msg.code !== 'cancelled') {
        setPendingParseOutcome(scopeKey, {
          requestId: finishedJob.requestId,
          ok: false,
          code: msg.code || 'parse_failed',
          message: msg.message || '本地 Agent 解析失败。',
          fileName: finishedJob.fileName,
          pdfPageCount: finishedJob.pdfPageCount || 0,
          resumeText: finishedJob.resumeText || '',
          finishedAt: Date.now(),
        });
      }
      closeNativeHostIfIdle();
    }
  });

  port.onDisconnect.addListener(() => {
    const errText = chrome.runtime?.lastError?.message || '';
    if (nativePort !== port) return;
    nativePort = null;
    nativeState.nativeChecked = true;
    if (!nativeState.nativeAvailable) {
      nativeState.agents = [];
    }
    const interruptedEntries = [...activeJobsByScope.entries()];
    activeJobsByScope.clear();
    requestIdToScope.clear();
    const disconnectMsg = `本地桥接已断开${errText ? `：${errText}` : ''}，解析已终止。`;
    for (const [scopeKey, job] of interruptedEntries) {
      const scopePorts = bridgePortsByScope.get(scopeKey);
      if (scopePorts && scopePorts.size > 0) {
        broadcastToScope(scopeKey, {
          type: 'parse:result',
          requestId: job.requestId,
          ok: false,
          code: 'disconnected',
          message: disconnectMsg,
          fileName: job.fileName,
        });
      } else {
        setPendingParseOutcome(scopeKey, {
          requestId: job.requestId,
          ok: false,
          code: 'disconnected',
          message: disconnectMsg,
          fileName: job.fileName,
          pdfPageCount: job.pdfPageCount || 0,
          resumeText: job.resumeText || '',
          finishedAt: Date.now(),
        });
      }
    }
    for (const scopeKey of [...bridgePortsByScope.keys()]) {
      sendBridgeStateToScope(scopeKey);
    }
  });

  return port;
}

function runNativeDetect(scopeKey, requestId, { forceRestart = false } = {}) {
  if (activeJobsByScope.size > 0) {
    sendBridgeStateToScope(scopeKey);
    return;
  }
  nativeState.nativeChecked = false;
  nativeState.nativeAvailable = false;
  if (forceRestart && nativePort) {
    const old = nativePort;
    nativePort = null;
    try {
      old.disconnect();
    } catch {
      // Ignore
    }
  }
  const port = ensureNativeHostPort();
  if (!port) {
    nativeState.nativeChecked = true;
    nativeState.nativeAvailable = false;
    nativeState.agents = [];
    for (const key of [...bridgePortsByScope.keys()]) sendBridgeStateToScope(key);
    return;
  }
  try {
    port.postMessage({ type: 'detect', requestId: requestId || createBindingToken() });
  } catch {
    nativePort = null;
    nativeState.nativeChecked = true;
    nativeState.nativeAvailable = false;
    nativeState.agents = [];
    for (const key of [...bridgePortsByScope.keys()]) sendBridgeStateToScope(key);
  }
}

chrome.runtime.onConnect?.addListener((port) => {
  const scopeKey = extractPortScopeKey(port.name);
  if (!scopeKey) return;
  if (port.sender?.id !== chrome.runtime.id || port.sender?.tab) return;

  const scopePorts = getScopePorts(scopeKey);
  scopePorts.add(port);

  outcomeHydrationPromise.then(() => {
    if (!scopePorts.has(port)) return;
    try {
      port.postMessage({
        type: 'bridge:state',
        nativeChecked: nativeState.nativeChecked,
        nativeAvailable: nativeState.nativeAvailable,
        agents: nativeState.agents,
        activeJob: activeJobsByScope.get(scopeKey) || null,
        pendingOutcome: pendingOutcomesByScope.get(scopeKey) || null,
      });
    } catch {
      scopePorts.delete(port);
    }
  });

  port.onMessage.addListener((msg) => {
    if (!msg || typeof msg !== 'object') return;

    if (msg.type === 'outcome:ack') {
      clearPendingParseOutcome(scopeKey, typeof msg.requestId === 'string' ? msg.requestId : '');
      return;
    }

    if (msg.type === 'detect') {
      runNativeDetect(scopeKey, msg.requestId, { forceRestart: Boolean(msg.force) });
      return;
    }

    if (msg.type === 'cancel') {
      const currentJob = activeJobsByScope.get(scopeKey);
      if (!currentJob) return;
      if (msg.requestId && msg.requestId !== currentJob.requestId) return;
      activeJobsByScope.delete(scopeKey);
      requestIdToScope.delete(currentJob.requestId);
      if (nativePort) {
        try {
          nativePort.postMessage({ type: 'cancel', requestId: currentJob.requestId });
        } catch {
          // Ignore
        }
      }
      broadcastToScope(scopeKey, {
        type: 'parse:result',
        requestId: currentJob.requestId,
        ok: false,
        code: 'cancelled',
        message: '已停止本地解析。',
        fileName: currentJob.fileName,
      });
      closeNativeHostIfIdle();
      return;
    }

    if (msg.type === 'parse') {
      const prevJob = activeJobsByScope.get(scopeKey);
      if (prevJob) {
        activeJobsByScope.delete(scopeKey);
        requestIdToScope.delete(prevJob.requestId);
        if (nativePort) {
          try {
            nativePort.postMessage({ type: 'cancel', requestId: prevJob.requestId });
          } catch {
            // Ignore
          }
        }
      }
      const requestId = msg.requestId || createBindingToken();
      const agent = nativeState.agents.find((a) => a.id === msg.agentId);
      const agentName = msg.agentName || agent?.name || msg.agentId || '本地 Agent';
      const maxAttempts = Math.max(1, Math.min(3, (Number.isInteger(msg.maxRetries) ? msg.maxRetries : 2) + 1));
      clearPendingParseOutcome(scopeKey);
      const job = {
        requestId,
        agentId: msg.agentId || '',
        agentName,
        fileName: msg.fileName || '本地简历.pdf',
        pdfPageCount: Number(msg.pdfPageCount) || 0,
        resumeText: typeof msg.resumeText === 'string' ? msg.resumeText : '',
        startedAt: Date.now(),
        stage: 'agent',
        attempt: 1,
        maxAttempts,
        pct: 38,
        message: `正在调用 ${agentName} 理解简历结构…`,
      };
      activeJobsByScope.set(scopeKey, job);
      requestIdToScope.set(requestId, scopeKey);

      const host = ensureNativeHostPort();
      if (!host) {
        activeJobsByScope.delete(scopeKey);
        requestIdToScope.delete(requestId);
        broadcastToScope(scopeKey, {
          type: 'parse:result',
          requestId,
          ok: false,
          code: 'bridge_unavailable',
          message: '无法连接本地 Agent 桥接。',
          fileName: job.fileName,
        });
        return;
      }
      try {
        host.postMessage({
          type: 'parse',
          requestId,
          agentId: msg.agentId,
          resumeText: msg.resumeText,
          maxRetries: msg.maxRetries,
          timeoutMs: msg.timeoutMs,
        });
      } catch {
        activeJobsByScope.delete(scopeKey);
        requestIdToScope.delete(requestId);
        broadcastToScope(scopeKey, {
          type: 'parse:result',
          requestId,
          ok: false,
          code: 'bridge_error',
          message: '向本地 Agent 桥接发送请求失败，请点击重新检测。',
          fileName: job.fileName,
        });
      }
    }
  });

  port.onDisconnect.addListener(() => {
    scopePorts.delete(port);
    if (scopePorts.size === 0) bridgePortsByScope.delete(scopeKey);
    // Keep activeJobsByScope running in the background even when the side panel closes!
    closeNativeHostIfIdle();
  });
});
