'use strict';

if (typeof importScripts === 'function' && (!globalThis.JobCore || !globalThis.JobCopilotSchema || !globalThis.JobVault)) {
  try { importScripts('core.js', 'copilot-schema.js', 'vault.js'); } catch {}
}

const resumeRoute = /^https:\/\/www\.zhipin\.com\/web\/geek\/resume\/?(?:[?#].*)?$/;
const resumePanelPath = 'resume-panel.html';
const unsupportedSidePanel = '当前浏览器不支持侧栏（需 Chrome 114+ 或 Edge 114+）';
const BINDINGS_SESSION_KEY = 'newgang:resumeTabBindings';
const NATIVE_HOST_NAME = 'com.newgang.resume_bridge';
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

async function openDashboard(jobId, hashOrPanel = '', extra = {}) {
  const baseUrl = chrome.runtime.getURL('dashboard.html');
  const id = jobId == null ? '' : String(jobId).trim();
  const hash = hashOrPanel == null ? '' : String(hashOrPanel).trim();
  const panel = hash.replace(/^#/, '');
  let fragment = '';
  if (id) {
    fragment = `job=${encodeURIComponent(id)}`;
    if (panel) fragment += `&panel=${encodeURIComponent(panel)}`;
  } else if (panel) {
    if (panel.toLowerCase() === 'vault') {
      fragment = 'vault';
    } else {
      const params = new URLSearchParams();
      params.set('panel', panel);
      const company = typeof extra?.adhocCompany === 'string' ? extra.adhocCompany.trim() : '';
      const title = typeof extra?.adhocTitle === 'string' ? extra.adhocTitle.trim() : '';
      if (company) params.set('company', company);
      if (title) params.set('title', title);
      fragment = params.toString();
    }
  }
  const targetUrl = fragment ? `${baseUrl}#${fragment}` : baseUrl;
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
  openDashboard(message.jobId, message.panel || message.hash, {
    adhocCompany: message.adhocCompany,
    adhocTitle: message.adhocTitle,
  }).then(
    () => sendResponse({ ok: true }),
    () => sendResponse({ ok: false }),
  );
  return true;
});

// ---- Local Vault Auto-Sync ----

const VAULT_PAUSE_TIMEOUT_MS = 5 * 60 * 1000;
const EMPTY_LOCAL_VAULT_CONFLICT = 'conflict_empty_local';

let vaultSyncTimer = null;
let vaultSyncQueue = Promise.resolve();
let vaultMetaQueue = Promise.resolve();
let vaultChangeRevision = 0;
let nativeVaultRequestId = 0;

async function callNativeVault(message, timeoutMs = 15000) {
  if (typeof globalThis.__newgangNativeVaultCall === 'function') {
    return globalThis.__newgangNativeVaultCall(message, timeoutMs);
  }
  if (typeof chrome.runtime?.connectNative !== 'function') {
    return { ok: false, code: 'bridge_missing', message: '未检测到本地桥接' };
  }

  let port;
  try {
    port = chrome.runtime.connectNative(NATIVE_HOST_NAME);
  } catch (err) {
    return { ok: false, code: 'bridge_missing', message: err?.message || '未安装本机桥接' };
  }

  const requestId = `vault-${++nativeVaultRequestId}`;
  return new Promise((resolve) => {
    let settled = false;
    const chunkBuffers = new Map();
    const finish = (result, disconnected = false) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      if (!disconnected) port.disconnect();
      resolve(result);
    };

    const timer = setTimeout(() => {
      finish({ ok: false, code: 'timeout', message: '本地桥接响应超时' });
    }, timeoutMs);
    port.onMessage.addListener((response) => {
      if (response?.requestId !== requestId) return;
      if (response.type === 'vault:chunk' && typeof response.field === 'string' && Number.isInteger(response.index)) {
        let entry = chunkBuffers.get(response.field);
        if (!entry) {
          entry = [];
          chunkBuffers.set(response.field, entry);
        }
        entry[response.index] = typeof response.data === 'string' ? response.data : '';
        return;
      }
      if (response.chunkedEnvelope === true && Number.isInteger(response.chunkCount)) {
        const parts = chunkBuffers.get('__envelope__') || [];
        if (parts.length !== response.chunkCount || parts.some(part => typeof part !== 'string')) {
          finish({ ok: false, code: 'io_error', message: '本地桥接分片传输不完整，请重试。' });
          return;
        }
        try {
          finish(JSON.parse(parts.join('')));
        } catch {
          finish({ ok: false, code: 'io_error', message: '本地桥接分片解析失败，请重试。' });
        }
        return;
      }
      if (typeof response.chunkedField === 'string' && Number.isInteger(response.chunkCount)) {
        const parts = chunkBuffers.get(response.chunkedField) || [];
        if (parts.length !== response.chunkCount || parts.some(part => typeof part !== 'string')) {
          finish({ ok: false, code: 'io_error', message: '本地桥接分片传输不完整，请重试。' });
          return;
        }
        finish({ ...response, [response.chunkedField]: parts.join('') });
        return;
      }
      finish(response);
    });
    port.onDisconnect.addListener(() => {
      const error = chrome.runtime.lastError;
      finish({ ok: false, code: 'bridge_missing', message: error?.message || '未安装本机桥接' }, true);
    });

    try {
      port.postMessage({ ...message, requestId });
    } catch (err) {
      finish({ ok: false, code: 'io_error', message: err?.message || String(err) });
    }
  });
}

function queueVaultSync(task) {
  const result = vaultSyncQueue.then(task);
  vaultSyncQueue = result.catch(() => {});
  return result;
}

function queueVaultMeta(task) {
  // A storage change must not be lost to a concurrent read/modify/write of vault metadata.
  const result = vaultMetaQueue.then(task);
  vaultMetaQueue = result.catch(() => {});
  return result;
}

function isVaultSyncSuppressed(meta) {
  return meta.suppressAutoSyncUntil > Date.now();
}

function readVaultMetaWithPauseExpiry(vault, storage, meta) {
  if (meta.syncPaused && meta.syncPausedAt && Date.now() - meta.syncPausedAt > VAULT_PAUSE_TIMEOUT_MS) {
    return vault.patchVaultMeta(storage, { syncPaused: false, syncPausedAt: 0 });
  }
  return meta;
}

function isVaultErrorState(state) {
  return state === 'bridge_missing' || state === 'missing_dir' || state === 'io_error' || state === EMPTY_LOCAL_VAULT_CONFLICT;
}

function vaultErrorState(code) {
  if (code === 'bridge_missing') return 'bridge_missing';
  if (code === 'vault_mismatch') return EMPTY_LOCAL_VAULT_CONFLICT;
  if (code === 'missing_dir' || code === 'not_writable') return 'missing_dir';
  return 'io_error';
}

function updateVaultBadge(permissionState) {
  const warn = isVaultErrorState(permissionState);
  chrome.action?.setBadgeText?.({ text: warn ? '!' : '' })?.catch?.(() => {});
  if (warn) chrome.action?.setBadgeBackgroundColor?.({ color: '#C63F1B' })?.catch?.(() => {});
}

async function updateVaultDirectoryStatus(vault, storage, meta, patch) {
  if (Object.entries(patch).some(([key, value]) => meta[key] !== value)) {
    meta = await vault.patchVaultMeta(storage, patch);
  }
  updateVaultBadge(meta.permissionState);
  return meta;
}

function scheduleVaultSync() {
  clearTimeout(vaultSyncTimer);
  vaultSyncTimer = setTimeout(() => {
    vaultSyncTimer = null;
    syncVaultNow().catch(() => {});
  }, 1000);
}

function writeNativeVault(vault, dirPath, all, options) {
  const { expectedVaultId, ...buildOptions } = options || {};
  const { payload: _omitPayload, ...wirePayload } = vault.buildVaultWritePayload(all, {
    extensionVersion: chrome.runtime?.getManifest?.()?.version || '',
    ...buildOptions,
  });
  return callNativeVault({
    type: 'vault:write',
    dirPath,
    ...(expectedVaultId ? { expectedVaultId } : {}),
    ...wirePayload,
  }, 20000);
}

function recordVaultWrite(vault, storage, res, syncStartAt, syncStartRevision, bindingDirPath) {
  return queueVaultMeta(async () => {
    const current = await vault.readVaultMeta(storage);
    const dirty = current.lastChangeAt > syncStartAt || vaultChangeRevision !== syncStartRevision;
    const dirPath = bindingDirPath ?? current.dirPath;
    const dirName = res.dirName || dirPath.replace(/[\\/]+$/, '').split(/[\\/]/).pop() || dirPath;
    const meta = await vault.patchVaultMeta(storage, {
      dirty,
      lastSyncedAt: res.syncedAt,
      permissionState: 'granted',
      bridgeAvailable: true,
      dirName,
      vaultId: res.vaultId || current.vaultId || '',
      lastError: '',
      vaultInitialized: true,
      ...(bindingDirPath ? { dirPath, syncPaused: false, syncPausedAt: 0 } : {}),
    });
    updateVaultBadge('granted');
    if (dirty && !meta.syncPaused && !isVaultSyncSuppressed(meta)) scheduleVaultSync();
    return meta;
  });
}

async function syncVaultNow(reason = 'auto', options) {
  const core = globalThis.JobCore;
  const vault = globalThis.JobVault;
  const storage = chrome.storage?.local;
  if (!core || !vault || !storage?.get || !storage?.set) return { ok: false, error: 'storage_unavailable' };

  return queueVaultSync(async () => {
    const meta = await queueVaultMeta(async () =>
      readVaultMetaWithPauseExpiry(vault, storage, await vault.readVaultMeta(storage)));
    if (meta.permissionState === EMPTY_LOCAL_VAULT_CONFLICT && options?.force !== true) {
      updateVaultBadge(EMPTY_LOCAL_VAULT_CONFLICT);
      return { ok: false, state: EMPTY_LOCAL_VAULT_CONFLICT, meta };
    }
    if ((meta.syncPaused && options?.force !== true) ||
        (reason !== 'manual' && (!meta.dirty || isVaultSyncSuppressed(meta)))) {
      return { ok: false, skipped: true, meta };
    }

    const { dirPath } = meta;
    if (!dirPath) {
      const { meta: status } = await getVaultStatus(vault, storage);
      return { ok: false, state: status.permissionState, meta: status };
    }

    const setDirectoryStatus = (patch) => queueVaultMeta(async () =>
      updateVaultDirectoryStatus(vault, storage, await vault.readVaultMeta(storage), patch));
    const failSync = async (code, error) => {
      const state = vaultErrorState(code);
      await setDirectoryStatus({
        permissionState: state,
        lastError: error,
        ...(state === 'bridge_missing' ? { bridgeAvailable: false, bridgeVersion: '' } : {}),
      });
      return { ok: false, state, error };
    };

    try {
      const syncStartAt = Date.now();
      const syncStartRevision = vaultChangeRevision;
      const all = await storage.get(null);
      const hasLocalData = core.hasUserData(all);
      if (!hasLocalData || !meta.vaultInitialized) {
        const rawInspect = await callNativeVault({ type: 'vault:inspect', dirPath }, 10000);
        if (!rawInspect.ok) return failSync(rawInspect.code, rawInspect.message || '无法检查本地金库');
        const inspection = vault.parseNativeInspectResult(rawInspect);
        if (inspection.hasVault && inspection.latest?.ok && core.hasUserData(inspection.latest.parsed.data)) {
          await setDirectoryStatus({
            permissionState: EMPTY_LOCAL_VAULT_CONFLICT,
            lastError: hasLocalData
              ? '检测到该目录已有未合并的金库备份，已暂停自动覆盖，请打开看板确认合并或恢复。'
              : '检测到本机数据为空但本地目录已有金库备份，已暂停自动写入，请打开看板确认恢复。',
            dirty: true,
          });
          return { ok: false, state: EMPTY_LOCAL_VAULT_CONFLICT };
        }
      }

      const res = await writeNativeVault(vault, dirPath, all, { expectedVaultId: meta.vaultId || '' });
      if (!res.ok) return failSync(res.code, res.message || '本地金库写入失败');
      await recordVaultWrite(vault, storage, res, syncStartAt, syncStartRevision);
      return { ok: true, syncedAt: res.syncedAt, counts: res.counts, removedFiles: res.removedFiles };
    } catch (err) {
      return failSync('io_error', err?.message || String(err));
    }
  });
}

function writeVaultDir(vault, storage, { dirPath, forceDailySnapshot, expectedVaultId }) {
  return queueVaultSync(async () => {
    const syncStartAt = Date.now();
    const syncStartRevision = vaultChangeRevision;
    const all = await storage.get(null);
    let resolvedExpectedVaultId = '';
    if (typeof expectedVaultId === 'string') {
      resolvedExpectedVaultId = expectedVaultId.trim();
    } else {
      const currentMeta = await vault.readVaultMeta(storage);
      if (currentMeta.dirPath && currentMeta.dirPath === dirPath && currentMeta.vaultId) {
        resolvedExpectedVaultId = currentMeta.vaultId.trim();
      }
    }
    const res = await writeNativeVault(vault, dirPath, all, {
      forceDailySnapshot,
      expectedVaultId: resolvedExpectedVaultId,
    });
    if (!res.ok) return res;

    const meta = await recordVaultWrite(vault, storage, res, syncStartAt, syncStartRevision, dirPath);
    return { ok: true, syncedAt: res.syncedAt, counts: res.counts, removedFiles: res.removedFiles, meta };
  });
}

function writeVaultPreRestore(vault, storage, { dirPath, allStorage }) {
  return queueVaultSync(async () => {
    const { payload: _omitPayload, ...wirePayload } = vault.buildPreRestoreWritePayload(
      allStorage ?? await storage.get(null),
      { extensionVersion: chrome.runtime?.getManifest?.()?.version || '' },
    );
    return callNativeVault({ type: 'vault:writePreRestore', dirPath, ...wirePayload });
  });
}

let vaultSuppressionTimer = null;
let lastSuppressedChangeAt = 0;

function scheduleSuppressionReconcile(delayMs) {
  clearTimeout(vaultSuppressionTimer);
  vaultSuppressionTimer = setTimeout(() => {
    vaultSuppressionTimer = null;
    const vault = globalThis.JobVault;
    const storage = chrome.storage?.local;
    if (!vault || !storage?.get || !storage?.set) return;
    queueVaultMeta(async () => {
      const meta = await readVaultMetaWithPauseExpiry(vault, storage, await vault.readVaultMeta(storage));
      if (isVaultSyncSuppressed(meta)) {
        scheduleSuppressionReconcile(Math.max(50, meta.suppressAutoSyncUntil - Date.now() + 50));
        return;
      }
      if (lastSuppressedChangeAt > (meta.lastSyncedAt || 0)) {
        await vault.patchVaultMeta(storage, { dirty: true, lastChangeAt: lastSuppressedChangeAt });
        vaultChangeRevision++;
        if (!meta.syncPaused) scheduleVaultSync();
      }
    }).catch(() => {});
  }, Math.max(50, delayMs));
}

function notifyResumeTabsVaultStatus(meta) {
  if (!chrome.tabs?.query || !chrome.tabs?.sendMessage) return;
  chrome.tabs.query({ url: 'https://www.zhipin.com/web/geek/*' }).then((tabs) => {
    for (const tab of tabs || []) {
      if (Number.isInteger(tab?.id)) {
        chrome.tabs.sendMessage(tab.id, { type: 'vault:statusChanged', meta }).catch?.(() => {});
      }
    }
  }).catch?.(() => {});
}

function onVaultStorageChanged(changes) {
  const core = globalThis.JobCore;
  const vault = globalThis.JobVault;
  const storage = chrome.storage?.local;
  if (!vault) return;

  const metaChange = changes[vault.VAULT_META_KEY];
  if (metaChange) {
    updateVaultBadge(metaChange.newValue?.permissionState);
    notifyResumeTabsVaultStatus(metaChange.newValue);
  }
  if (!core || !storage?.get || !storage?.set || !Object.keys(changes).some(core.isBackupKey)) return;

  return queueVaultMeta(async () => {
    const storedMeta = await vault.readVaultMeta(storage);
    if (isVaultSyncSuppressed(storedMeta)) {
      lastSuppressedChangeAt = Date.now();
      vaultChangeRevision++;
      scheduleSuppressionReconcile(storedMeta.suppressAutoSyncUntil - lastSuppressedChangeAt + 50);
      return;
    }
    const meta = await readVaultMetaWithPauseExpiry(vault, storage, storedMeta);
    await vault.patchVaultMeta(storage, { dirty: true, lastChangeAt: Date.now() });
    vaultChangeRevision++;
    if (!meta.syncPaused) scheduleVaultSync();
  }).catch(() => {});
}

if (chrome.storage?.onChanged?.addListener) {
  chrome.storage.onChanged.addListener((changes, areaName) => {
    if (areaName === 'local') return onVaultStorageChanged(changes);
  });
} else {
  chrome.storage?.local?.onChanged?.addListener(onVaultStorageChanged);
}

async function healEncodedJobSalaries(storage) {
  const core = globalThis.JobCore;
  if (!core?.decodeSalaryText || !storage?.get || !storage?.set) return;
  let all;
  try {
    all = await storage.get(null);
  } catch {
    return;
  }
  const jobIds = [];
  const hiddenKeys = [];
  for (const [key, raw] of Object.entries(all || {})) {
    if (!raw || typeof raw !== 'object' || typeof raw.salary !== 'string') continue;
    if (!/[\uE031-\uE03A]/.test(raw.salary)) continue;
    const candidate = core.decodeSalaryText(raw.salary);
    if (candidate === raw.salary || /\p{Co}/u.test(candidate)) continue;
    if (key.startsWith('job:')) jobIds.push(key.slice(4));
    else if (key.startsWith('hidden:')) hiddenKeys.push(key);
  }
  for (const jobId of jobIds) {
    await queueJobMutation(jobId, async () => {
      const storageKey = `job:${jobId}`;
      const values = await storage.get(storageKey);
      const current = values?.[storageKey];
      if (!current || typeof current !== 'object' || typeof current.salary !== 'string') return;
      const decoded = core.decodeSalaryText(current.salary);
      if (decoded !== current.salary && !/\p{Co}/u.test(decoded)) {
        await storage.set({ [storageKey]: { ...current, salary: decoded } });
      }
    }).catch(() => {});
  }
  for (const hiddenKey of hiddenKeys) {
    try {
      const values = await storage.get(hiddenKey);
      const current = values?.[hiddenKey];
      if (!current || typeof current !== 'object' || typeof current.salary !== 'string') continue;
      const decoded = core.decodeSalaryText(current.salary);
      if (decoded !== current.salary && !/\p{Co}/u.test(decoded)) {
        await storage.set({ [hiddenKey]: { ...current, salary: decoded } });
      }
    } catch {
      // Ignore transient storage errors during startup cleanup.
    }
  }
}

function syncVaultOnWake() {
  const vault = globalThis.JobVault;
  const storage = chrome.storage?.local;
  if (!vault || !storage?.get || !storage?.set) return;

  return healEncodedJobSalaries(storage)
    .then(() => getVaultStatus(vault, storage))
    .then(({ meta }) => {
      if (meta.dirty && meta.permissionState === 'granted') return syncVaultNow('startup');
    })
    .catch(() => {});
}

chrome.runtime?.onStartup?.addListener?.(syncVaultOnWake);
chrome.runtime?.onInstalled?.addListener?.(syncVaultOnWake);
syncVaultOnWake();

function getVaultStatus(vault, storage) {
  return queueVaultMeta(async () => {
    const { [vault.VAULT_META_KEY]: rawMeta } = await storage.get(vault.VAULT_META_KEY);
    const storedMeta = { ...vault.defaultVaultMeta(), ...rawMeta };
    const meta = await readVaultMetaWithPauseExpiry(vault, storage, storedMeta);
    if (storedMeta.syncPaused && !meta.syncPaused && meta.dirty && !isVaultSyncSuppressed(meta)) scheduleVaultSync();
    const res = await callNativeVault({ type: 'detect' }, 5000);
    const bridgeVersion = res.hostVersion || '';
    const majorVersion = Number(String(bridgeVersion).split('.', 1)[0]);
    if (!res.ok || res.code === 'bridge_missing' || !Number.isInteger(majorVersion) || majorVersion < 2) {
      return { ok: true, meta: await updateVaultDirectoryStatus(vault, storage, meta, {
        permissionState: 'bridge_missing',
        bridgeAvailable: false,
        bridgeVersion: '',
        lastError: res.message || '',
      }) };
    }

    const patch = { bridgeAvailable: true, bridgeVersion, lastError: '' };
    if (!meta.dirPath) {
      patch.permissionState = 'unbound';
      patch.dirName = '';
    } else {
      const check = await callNativeVault({ type: 'vault:checkDir', dirPath: meta.dirPath }, 5000);
      if (!check.ok) {
        patch.permissionState = check.code === 'bridge_missing' ? 'bridge_missing' : 'missing_dir';
        patch.lastError = check.message || '目录不可访问';
      } else if (meta.vaultId && check.vaultId && meta.vaultId !== check.vaultId) {
        patch.permissionState = EMPTY_LOCAL_VAULT_CONFLICT;
        patch.dirName = check.dirName || meta.dirName;
        patch.lastError = '该目录中的金库标识与当前绑定不一致，已暂停自动写入以防覆盖，请打开看板确认。';
      } else if (meta.permissionState === EMPTY_LOCAL_VAULT_CONFLICT) {
        patch.permissionState = EMPTY_LOCAL_VAULT_CONFLICT;
        patch.dirName = check.dirName || meta.dirName;
        patch.lastError = meta.lastError;
      } else if (meta.permissionState === 'io_error') {
        patch.permissionState = 'io_error';
        patch.dirName = check.dirName || meta.dirName;
        patch.lastError = meta.lastError || '上次金库写入失败，请手动重试或重新选择目录。';
      } else {
        patch.permissionState = 'granted';
        patch.dirName = check.dirName || meta.dirName;
        if (check.vaultId && !meta.vaultId) patch.vaultId = check.vaultId;
      }
    }
    const updatedMeta = await updateVaultDirectoryStatus(vault, storage, meta, patch);
    if (updatedMeta.permissionState === 'granted' && updatedMeta.dirty && !updatedMeta.syncPaused && !isVaultSyncSuppressed(updatedMeta)) {
      scheduleVaultSync();
    }
    return { ok: true, meta: updatedMeta };
  });
}

async function setVaultPaused(vault, storage, paused) {
  await queueVaultMeta(async () => {
    if (paused) {
      clearTimeout(vaultSyncTimer);
      vaultSyncTimer = null;
    }
    const meta = await vault.patchVaultMeta(storage, {
      syncPaused: paused,
      syncPausedAt: paused ? Date.now() : 0,
    });
    if (!paused && meta.dirty) scheduleVaultSync();
  });
  // A running sync may still need the metadata queue to finish.
  if (paused) await vaultSyncQueue;
  return { ok: true };
}

function isTrustedExtensionPageSender(sender) {
  if (sender?.id !== chrome.runtime.id) return false;
  if (!sender?.tab) return true;
  const extPrefix = chrome.runtime.getURL('');
  const senderUrl = String(sender.url || sender.tab?.url || '');
  return Boolean(extPrefix && senderUrl.startsWith(extPrefix));
}

chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  const type = message?.type;
  if (typeof type !== 'string' || !type.startsWith('vault:')) return;

  if (sender?.id !== chrome.runtime.id) {
    sendResponse({ ok: false, error: 'forbidden_sender' });
    return;
  }
  if (type !== 'vault:getStatus' && !isTrustedExtensionPageSender(sender)) {
    sendResponse({ ok: false, error: 'forbidden_sender' });
    return;
  }

  const vault = globalThis.JobVault;
  const storage = chrome.storage?.local;
  if (!vault || !storage?.get || !storage?.set) {
    sendResponse({ ok: false, error: 'storage_unavailable' });
    return;
  }

  let result;
  switch (type) {
    case 'vault:getStatus':
      result = getVaultStatus(vault, storage);
      break;
    case 'vault:syncNow':
      result = syncVaultNow('manual', { force: message.force });
      break;
    case 'vault:setPaused':
      result = setVaultPaused(vault, storage, Boolean(message.paused));
      break;
    case 'vault:pickDir':
      result = callNativeVault({ type, defaultPath: message.defaultPath || '' }, 120000);
      break;
    case 'vault:checkDir':
      result = callNativeVault({ type, dirPath: message.dirPath }, 8000);
      break;
    case 'vault:inspect':
      result = callNativeVault({ type, dirPath: message.dirPath }, 15000).then(res =>
        res.ok ? { ok: true, inspection: vault.parseNativeInspectResult(res) } : res);
      break;
    case 'vault:readSnapshot':
      result = callNativeVault({ type, dirPath: message.dirPath, filename: message.filename }, 10000).then(res => {
        if (!res.ok) return res;
        const parsed = globalThis.JobCore.parseBackupPayload(res.rawText);
        const error = parsed.error || null;
        return {
          ok: parsed.ok,
          snapshot: {
            name: res.name || message.filename,
            kind: String(message.filename || '').startsWith('pre-restore-') ? 'pre-restore' : 'daily',
            ok: parsed.ok,
            exportedAt: parsed.exportedAt,
            stats: parsed.stats,
            data: parsed.data,
            error,
          },
          error,
        };
      });
      break;
    case 'vault:writeDir':
      result = writeVaultDir(vault, storage, message);
      break;
    case 'vault:writePreRestore':
      result = writeVaultPreRestore(vault, storage, message);
      break;
    default:
      return;
  }
  result.then(sendResponse, err => sendResponse({ ok: false, error: err?.message || String(err) }));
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
    // The panel owns the vault gate; awaiting storage here would lose the click gesture.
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
const HISTORY_STORAGE_KEY = 'newgang:resumeHistory';
const LAST_OUTCOME_SESSION_KEY = 'newgang:resumeLastOutcome';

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
      const vault = globalThis.JobVault;
      const core = globalThis.JobCore;
      if (vault && core?.isVaultReady) {
        const metaRes = await chrome.storage.local.get(vault.VAULT_META_KEY);
        const rawMeta = metaRes?.[vault.VAULT_META_KEY];
        if (!rawMeta || !core.isVaultReady(rawMeta)) {
          return {
            ok: false,
            error: 'vault_not_ready',
            message: '本地数据目录未就绪，已暂停写入简历历史，请先绑定或恢复目录授权。',
            recordId: null,
            records: null,
          };
        }
      }
      if (op === 'clear' && typeof chrome.storage.local.remove === 'function') {
        await chrome.storage.local.remove(HISTORY_STORAGE_KEY);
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
        const parsedAt = Number(rec.parsedAt) || Date.now();
        const updatedAt = Number.isFinite(rec.updatedAt) && rec.updatedAt > 0 ? rec.updatedAt : parsedAt;
        const normalized = {
          id: recordId,
          fileName: String(rec.fileName || '本地简历.pdf'),
          parsedAt,
          updatedAt,
          parsedByLabel: String(rec.parsedByLabel || '本地 Agent'),
          data: rec.data,
          warnings: Array.isArray(rec.warnings) ? rec.warnings.filter((w) => typeof w === 'string' && w.trim()) : [],
          syncedCardKeys: Array.isArray(rec.syncedCardKeys)
            ? [...new Set(rec.syncedCardKeys.filter((k) => typeof k === 'string' && k.trim()))]
            : [],
        };
        next = [normalized, ...existing.filter((item) => item && item.id !== recordId)];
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
        updated.updatedAt = Date.now();
        next = [...existing];
        next[idx] = updated;
        recordId = id;
      } else if (op === 'delete') {
        const id = typeof payload.id === 'string' ? payload.id : '';
        next = existing.filter((item) => item && item.id !== id);
        recordId = id;
      } else if (op === 'clear') {
        next = [];
      } else {
        return { ok: false, error: 'unknown_op', recordId: null, records: existing };
      }

      if (next.length === 0 && typeof chrome.storage.local.remove === 'function') {
        await chrome.storage.local.remove(HISTORY_STORAGE_KEY);
      } else {
        try {
          await chrome.storage.local.set({ [HISTORY_STORAGE_KEY]: next });
        } catch (err) {
          if (!/quota/i.test(`${err?.name ?? ''} ${err?.message ?? String(err)}`)) throw err;
          return {
            ok: false,
            error: 'quota_exceeded',
            message: '本地存储空间已满，未删除旧记录，请先清理不需要的简历记录或检查本地目录同步',
            recordId: null,
            records: existing,
          };
        }
        const storage = chrome.storage.local;
        if (typeof storage.getBytesInUse === 'function') {
          let bytesUsed;
          try {
            bytesUsed = await storage.getBytesInUse(null);
          } catch {
            // The mutation has already succeeded; usage telemetry is optional.
          }
          if (bytesUsed >= (storage.QUOTA_BYTES || 10485760) * 0.8) {
            return {
              ok: true,
              recordId,
              records: next,
              quotaWarning: '本地扩展存储已使用超过 80%，建议保持本地目录自动落盘并按需清理不再使用的简历记录。',
            };
          }
        }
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
        }).then(({ ok: persistedOk, recordId, error: historyError, quotaWarning }) => {
          const payload = {
            ...msg,
            fileName: finishedJob.fileName,
            parsedByLabel,
            historyRecordId: persistedOk ? recordId : null,
            persistenceFailed: !persistedOk,
            historyError,
            quotaWarning: quotaWarning || undefined,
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
              historyError,
              quotaWarning: quotaWarning || undefined,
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

// ---- Job Mutations & Copilot ----

const jobMutationQueues = new Map();
const activeCopilotTasks = new Map();
const copilotScopeGen = new Map();
const COPILOT_CONCURRENCY = 2;
const bossJobRoute = /^https:\/\/www\.zhipin\.com\/(?:web\/geek\/(?:jobs|job-recommend|job)(?:[/?#]|$)|job_detail\/)/;
const bossChatRoute = /^https:\/\/www\.zhipin\.com\/web\/geek\/chat/;
const bossJobCopilotTypes = new Set([
  'copilot:detectAgents', 'copilot:saveSettings', 'copilot:getActive', 'copilot:cancel', 'copilot:run',
]);
const editableJobFields = ['title', 'company', 'salary', 'area', 'hrName', 'hrActive', 'url', 'jdText', 'nextStep', 'memo'];
const snapshotPreservedFields = new Set(['title', 'company', 'salary', 'area', 'hrName', 'hrActive', 'url', 'jdText']);
let runningCopilotTasks = 0;
let copilotSettingsQueue = Promise.resolve();

const copilotString = value => typeof value === 'string' ? value.trim() : '';
const copilotFailure = (code, message) => ({ ok: false, code, message });
const vaultNotReady = () => copilotFailure('vault_not_ready', '本地数据目录未就绪，请先绑定或恢复目录授权。');

function isBossTabSender(sender, route) {
  return sender?.id === chrome.runtime.id && sender.frameId === 0 &&
    Number.isInteger(sender.tab?.id) && sender.tab.id >= 0 && route.test(sender.url ?? sender.tab.url ?? '');
}

function queueJobMutation(jobId, taskFn) {
  const previous = jobMutationQueues.get(jobId) ?? Promise.resolve();
  const result = previous.then(taskFn);
  const tail = result.catch(() => {}).finally(() => {
    if (jobMutationQueues.get(jobId) === tail) jobMutationQueues.delete(jobId);
  });
  jobMutationQueues.set(jobId, tail);
  return result;
}

async function readJobRecord(jobId) {
  const key = `job:${jobId}`;
  const values = await chrome.storage.local.get(key);
  const raw = values[key];
  return raw && typeof raw === 'object' ? raw : null;
}

async function readCopilotVaultReady() {
  const core = globalThis.JobCore;
  const values = await chrome.storage.local.get(core.VAULT_META_KEY);
  return core.isVaultReady(values[core.VAULT_META_KEY]);
}

function mutateJobRecord(jobId, op, { canWrite, expectedCreatedAt } = {}) {
  return queueJobMutation(jobId, async () => {
    const core = globalThis.JobCore;
    const storage = chrome.storage.local;
    if (!await readCopilotVaultReady()) return { ...vaultNotReady(), error: 'vault_not_ready' };
    const previous = await readJobRecord(jobId);
    if (op.setAiSlot && (!previous || (Number.isFinite(expectedCreatedAt) && previous.createdAt !== expectedCreatedAt))) {
      return { ok: false, error: 'not_found', discardedDeleted: true };
    }
    if (!previous && op.createIfMissing === false) return { ok: false, error: 'not_found' };
    if (canWrite && !canWrite()) return { ok: false, error: 'cancelled' };

    const now = Date.now();
    const patch = op.patch;
    const draft = { ...previous, id: jobId, createdAt: previous?.createdAt ?? now, updatedAt: now };
    for (const key of editableJobFields) {
      const value = patch?.[key];
      if (typeof value !== 'string') continue;
      if (op.preserveExistingNonEmpty && snapshotPreservedFields.has(key) && !value.trim() && copilotString(previous?.[key])) continue;
      draft[key] = value;
    }
    // Both write paths below normalize the replacement array via JobCore.normalizeAnnotation.
    if (Array.isArray(patch?.annotations)) draft.annotations = patch.annotations;
    const stage = op.transitionStage ?? patch?.stage;
    if (!previous && stage) draft.stage = stage;
    if (op.setAiSlot) {
      const { task, value } = op.setAiSlot;
      if (!Object.hasOwn(core.TASK_TO_AI_KEY, task)) return { ok: false, error: 'invalid_task' };
      draft.ai = { ...(previous?.ai || {}), [core.TASK_TO_AI_KEY[task]]: value };
    }

    const record = previous && stage
      ? core.transitionJobStage(draft, stage, now)
      : core.normalizeJobRecord(draft);
    // normalizeJobRecord also normalizes and bounds the combined AI slots.
    if (op.setAiSlot && Number.isFinite(previous.updatedAt)) record.updatedAt = previous.updatedAt;
    if (op.removeAnnotationId) {
      record.annotations = record.annotations.filter(annotation => annotation.id !== op.removeAnnotationId);
    }
    if (op.updateAnnotation && typeof op.updateAnnotation === 'object') {
      const targetAnnId = copilotString(op.updateAnnotation.id);
      if (targetAnnId) {
        record.annotations = record.annotations.map((annotation, idx) => {
          if (annotation.id !== targetAnnId) return annotation;
          return core.normalizeAnnotation({
            ...annotation,
            ...(typeof op.updateAnnotation.note === 'string' ? { note: op.updateAnnotation.note } : {}),
            ...(typeof op.updateAnnotation.quote === 'string' ? { quote: op.updateAnnotation.quote } : {}),
            ...(typeof op.updateAnnotation.color === 'string' ? { color: op.updateAnnotation.color } : {}),
          }, idx, annotation.createdAt || now) || annotation;
        });
      }
    }
    if (op.addAnnotation) {
      const id = copilotString(op.addAnnotation.id) || `ann-${createBindingToken()}`;
      const annotation = core.normalizeAnnotation({ ...op.addAnnotation, id }, record.annotations.length, now);
      if (annotation && !record.annotations.some(item => item.id === annotation.id)) record.annotations.push(annotation);
    }
    const section = copilotString(op.appendMemoSection);
    if (section) record.memo = record.memo ? `${record.memo}\n\n${section}` : section;
    await storage.set({ [`job:${jobId}`]: record });
    return { ok: true, record };
  });
}

function deleteJobRecord(jobId) {
  return queueJobMutation(jobId, async () => {
    if (!await readCopilotVaultReady()) return { ...vaultNotReady(), error: 'vault_not_ready' };
    await chrome.storage.local.remove(`job:${jobId}`);
    for (const task of activeCopilotTasks.values()) {
      if (task.jobId !== jobId) continue;
      if (task.tabId === null) cancelCopilotTask(task);
      else task.discardedDeleted = true;
    }
    return { ok: true };
  });
}

function isHostVersionAtLeast(version, minMajor, minMinor) {
  const match = /^(\d+)\.(\d+)(?:\.|$)/.exec(String(version || ''));
  if (!match) return false;
  const major = Number(match[1]);
  return major > minMajor || (major === minMajor && Number(match[2]) >= minMinor);
}

function copilotResumeUpdatedAt(record) {
  return Number(record.updatedAt) || Number(record.parsedAt) || 0;
}

function sortedCopilotResumes(raw) {
  return Array.isArray(raw)
    ? raw.filter(record => copilotString(record?.id)).sort((a, b) => copilotResumeUpdatedAt(b) - copilotResumeUpdatedAt(a))
    : [];
}

function copilotResumeMetadata(record) {
  return {
    id: record.id,
    fileName: copilotString(record.fileName),
    parsedAt: Number(record.parsedAt) || 0,
    updatedAt: copilotResumeUpdatedAt(record),
    parsedByLabel: copilotString(record.parsedByLabel),
  };
}

async function readCopilotSettings() {
  const core = globalThis.JobCore;
  const key = core.COPILOT_SETTINGS_KEY;
  const values = await chrome.storage.local.get(key);
  return core.normalizeCopilotSettings(values[key]);
}

function saveCopilotSettings(patch) {
  const result = copilotSettingsQueue.then(async () => {
    const core = globalThis.JobCore;
    const key = core.COPILOT_SETTINGS_KEY;
    const values = await chrome.storage.local.get(key);
    const previous = values[key];
    const settings = core.normalizeCopilotSettings({ ...previous, ...patch });
    if (settings.defaultResumeId !== previous?.defaultResumeId || settings.preferredAgent !== previous?.preferredAgent) {
      await chrome.storage.local.set({ [key]: settings });
    }
    return { ok: true, settings };
  });
  copilotSettingsQueue = result.catch(() => {});
  return result;
}

async function detectCopilotAgents() {
  const [result, settings, history] = await Promise.all([
    callNativeVault({ type: 'detect' }, 5000),
    readCopilotSettings(),
    chrome.storage.local.get(HISTORY_STORAGE_KEY),
  ]);
  const hostVersion = result.hostVersion || '';
  return {
    ok: Boolean(result.ok),
    hostVersion,
    hostOutdated: Boolean(hostVersion && !isHostVersionAtLeast(hostVersion, 2, 1)),
    agents: Array.isArray(result.agents) ? result.agents : [],
    settings,
    resumes: sortedCopilotResumes(history[HISTORY_STORAGE_KEY]).map(copilotResumeMetadata),
    ...(result.code && { code: result.code }),
    ...(result.message && { message: result.message }),
  };
}

function summarizeCopilotJob(raw, id) {
  const job = globalThis.JobCore.normalizeJobRecord({ ...raw, id }, id, 0);
  const schema = globalThis.JobCopilotSchema;
  return {
    id, title: job.title, company: job.company, salary: job.salary, area: job.area,
    hasFullJd: schema.serializeJobForCopilot(job).hasFullJd,
    jdFingerprint: schema.computeJdFingerprint(job),
    aiGreetings: job.ai?.greetings ?? null,
    aiMatchVerdict: job.ai?.match?.verdict ?? '',
  };
}

async function getCopilotChatContext(message, tabId = null) {
  const core = globalThis.JobCore;
  const jobId = copilotString(message.jobId);
  const read = () => chrome.storage.local.get(null);
  const all = await (jobId ? queueJobMutation(jobId, read) : read());
  const jobs = Object.entries(all).filter(([key, value]) => key.startsWith('job:') && key.length > 4 &&
    value && typeof value === 'object');
  jobs.sort(([aKey, a], [bKey, b]) => (b.updatedAt ?? b.createdAt ?? 0) - (a.updatedAt ?? a.createdAt ?? 0) ||
    (aKey < bKey ? -1 : Number(aKey > bKey)));
  const summaries = new Map();
  const summarize = ([key, raw]) => {
    if (!summaries.has(key)) summaries.set(key, summarizeCopilotJob(raw, key.slice(4)));
    return summaries.get(key);
  };

  const normalized = value => core.normalizeCompanyName(value).toLowerCase();
  const company = normalized(message.company);
  const title = normalized(message.title);
  const exact = jobId && jobs.find(([key]) => key === `job:${jobId}`);
  const matches = !exact && company && title
    ? jobs.filter(([, job]) => normalized(job.company) === company && normalized(job.title) === title)
    : [];
  let matchType = 'none';
  let matchedJob = null;
  let candidates = [];
  if (exact) {
    matchType = 'exact_id';
    matchedJob = summarize(exact);
  } else if (jobId) {
    matchType = 'id_not_saved';
    candidates = matches.map(summarize);
  } else if (matches.length === 1) {
    matchType = 'company_title_unique';
    matchedJob = summarize(matches[0]);
  } else if (matches.length > 1) {
    matchType = 'company_title_ambiguous';
    candidates = matches.map(summarize);
  }

  const settings = core.normalizeCopilotSettings(all[core.COPILOT_SETTINGS_KEY]);
  const resumes = sortedCopilotResumes(all[HISTORY_STORAGE_KEY]).map(copilotResumeMetadata);
  const preferredDefaultResumeId = settings.defaultResumeId || '';
  const hasPreferredDefault = Boolean(preferredDefaultResumeId && resumes.some(record => record.id === preferredDefaultResumeId));
  const defaultResumeId = hasPreferredDefault ? preferredDefaultResumeId : resumes[0]?.id || '';
  const defaultResumeMissing = Boolean(preferredDefaultResumeId && !hasPreferredDefault);
  const conversationKey = copilotString(message.conversationKey);
  const runningTask = tabId !== null && conversationKey
    ? activeCopilotTasks.get(`chat:${tabId}:${conversationKey}`) || null
    : null;
  const activeJobEntry = runningTask?.jobId ? jobs.find(([key]) => key === `job:${runningTask.jobId}`) : null;
  const activeTask = runningTask
    ? {
      scopeKey: runningTask.scopeKey,
      requestId: runningTask.requestId,
      jobId: runningTask.jobId,
      activeJob: activeJobEntry ? summarize(activeJobEntry) : null,
      task: runningTask.task,
      mode: runningTask.mode,
      conversationKey: runningTask.conversationKey,
      startedAt: runningTask.startedAt || runningTask.queuedAt,
      ...runningTask.progress,
    }
    : null;
  return {
    ok: true, matchType, matchedJob, candidates, recentJobs: jobs.slice(0, 15).map(summarize),
    resumes, defaultResumeId, preferredDefaultResumeId, defaultResumeMissing, settings,
    vaultReady: core.isVaultReady(all[core.VAULT_META_KEY]),
    ...(activeTask ? { activeTask } : {}),
  };
}

async function prepareCopilotContext(message) {
  const schema = globalThis.JobCopilotSchema;
  const { task, mode } = message;
  if (!schema.isValidTaskMode(task, mode)) return copilotFailure('invalid_task_mode', '岗位助手任务或模式无效。');
  if (!await readCopilotVaultReady()) return vaultNotReady();

  const settings = await readCopilotSettings();
  let resumeContext = null;
  let resume;
  if (mode === 'resume_jd') {
    const history = await chrome.storage.local.get(HISTORY_STORAGE_KEY);
    const resumes = sortedCopilotResumes(history[HISTORY_STORAGE_KEY]);
    const selectedId = copilotString(message.resumeId);
    const selected = selectedId && resumes.find(record => record.id === selectedId);
    const preferred = resumes.find(record => record.id === settings.defaultResumeId);
    for (const record of new Set([selected, preferred, ...resumes])) {
      if (!record) continue;
      resumeContext = schema.serializeResumeForCopilot(record, task);
      if (resumeContext) {
        resume = record;
        break;
      }
    }
    if (!resume) return copilotFailure('no_resume', '尚无可用简历档案，请先导入简历。');
  }

  const jobId = copilotString(message.jobId);
  const job = jobId ? await queueJobMutation(jobId, () => readJobRecord(jobId)) : null;
  if (jobId && !job) return copilotFailure('not_found', '岗位档案已删除或尚未保存。');
  const source = job ?? (task === 'greeting' ? message.adhocContext : null);
  if (!source) return copilotFailure('no_job', '请先保存或关联岗位档案。');
  const jobContext = schema.serializeJobForCopilot(source);
  const meta = {
    resumeId: resume?.id || '',
    resumeFileName: resume ? copilotString(resume.fileName) : '',
    resumeUpdatedAt: resume ? copilotResumeUpdatedAt(resume) : 0,
    jdFingerprint: schema.computeJdFingerprint(source),
    hasFullJd: jobContext.hasFullJd,
  };
  return {
    ok: true, jobId, jobContext, resumeContext, settings, meta,
    jobCreatedAt: job?.createdAt, styleHint: copilotString(message.styleHint).slice(0, 200),
  };
}

function broadcastCopilot(task, message) {
  const payload = {
    scopeKey: task.scopeKey,
    requestId: task.requestId,
    jobId: task.jobId,
    task: task.task,
    mode: task.mode,
    conversationKey: task.conversationKey,
    ...message,
  };
  if (task.tabId !== null) {
    chrome.tabs.sendMessage?.(task.tabId, payload)?.catch(() => {});
    return;
  }
  chrome.runtime.sendMessage?.(payload)?.catch(() => {});
  for (const tabId of task.notifyTabIds) {
    chrome.tabs.sendMessage?.(tabId, payload)?.catch(() => {});
  }
}

function isActiveCopilotTask(task) {
  return activeCopilotTasks.get(task.scopeKey) === task;
}

function finishCopilotTask(task, result) {
  if (!isActiveCopilotTask(task)) return;
  activeCopilotTasks.delete(task.scopeKey);
  broadcastCopilot(task, {
    type: 'copilot:done',
    ok: result.ok,
    data: result.data ?? null,
    warnings: result.warnings ?? [],
    record: result.record ?? null,
    code: result.code ?? '',
    message: result.message ?? '',
    agentId: result.agentId || task.agentId,
    agentLabel: result.agentLabel || '',
    durationMs: result.durationMs ?? Date.now() - (task.startedAt || task.queuedAt),
  });
}

function cancelCopilotTask(task) {
  task.controller?.abort();
  finishCopilotTask(task, copilotFailure('cancelled', '已停止岗位助手任务。'));
}

function callNativeCopilot(task, request, onProgress) {
  return new Promise(resolve => {
    const chunks = new Map();
    const signal = task.controller.signal;
    let port;
    let timer;
    let settled = false;

    const finish = (result, disconnected = false) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      signal.removeEventListener('abort', cancel);
      if (port && !disconnected) port.disconnect();
      resolve(result);
    };
    const cancel = () => {
      if (port) {
        try {
          port.postMessage({ type: 'cancel', requestId: task.requestId });
        } catch {
          // The connection can close before cancellation reaches the host.
        }
      }
      finish(copilotFailure('cancelled', '已停止岗位助手任务。'));
    };
    const send = message => {
      try {
        port.postMessage(message);
      } catch (err) {
        finish(copilotFailure('bridge_error', err?.message || '无法向本地桥接发送请求。'));
      }
    };
    const receive = response => {
      if (settled || !response || (response.requestId && response.requestId !== task.requestId)) return;
      if (response.type === 'detect:result') {
        if (!isHostVersionAtLeast(response.hostVersion, 2, 1)) {
          finish(copilotFailure('host_outdated', '本地桥接版本过旧，请在扩展根目录运行 node native-host/install.mjs <扩展ID>。'));
          return;
        }
        clearTimeout(timer);
        timer = setTimeout(() => finish(copilotFailure('timeout', '本地 Agent 响应超时。')), 5 * 60 * 1000);
        send(request);
      } else if (response.type === 'copilot:progress') {
        onProgress(response);
      } else if (response.type === 'vault:chunk' && response.field === '__envelope__') {
        if (Number.isInteger(response.index) && response.index >= 0 && typeof response.data === 'string') {
          chunks.set(response.index, response.data);
        }
      } else if (response.chunkedEnvelope === true) {
        const parts = [];
        for (let index = 0; index < response.chunkCount && chunks.has(index); index++) parts.push(chunks.get(index));
        if (!parts.length || parts.length !== response.chunkCount || parts.length !== chunks.size) {
          finish(copilotFailure('io_error', '本地桥接分片传输不完整，请重试。'));
          return;
        }
        try {
          const result = JSON.parse(parts.join(''));
          finish(typeof result?.ok === 'boolean' ? result : copilotFailure('io_error', '本地桥接结果无效，请重试。'));
        } catch {
          finish(copilotFailure('io_error', '本地桥接分片解析失败，请重试。'));
        }
      } else if (response.type === 'copilot:result' || response.type === 'error') {
        finish(response);
      }
    };

    signal.addEventListener('abort', cancel, { once: true });
    if (typeof globalThis.__newgangNativeCopilotRun === 'function') {
      const progress = value => receive({ type: 'copilot:progress', ...value });
      const callbacks = Object.assign(progress, { onProgress: progress, signal });
      Promise.resolve().then(() => {
        if (!signal.aborted) return globalThis.__newgangNativeCopilotRun(request, callbacks, signal);
      }).then(result => {
        if (result) receive({ type: 'copilot:result', ...result });
        else finish(copilotFailure('host_error', '本地 Agent 未返回结果。'));
      }, err => finish(copilotFailure('host_error', err?.message || '本地 Agent 执行失败。')));
      return;
    }

    try {
      port = chrome.runtime.connectNative?.(NATIVE_HOST_NAME);
    } catch (err) {
      finish(copilotFailure('bridge_missing', err?.message || '未安装本机桥接。'));
      return;
    }
    if (!port) {
      finish(copilotFailure('bridge_missing', '未安装本机桥接。'));
      return;
    }
    port.onMessage.addListener(response => {
      if (response?.requestId === task.requestId) receive(response);
    });
    port.onDisconnect.addListener(() => {
      const error = chrome.runtime.lastError;
      finish(copilotFailure('bridge_missing', error?.message || '本地桥接已断开。'), true);
    });
    timer = setTimeout(() => finish(copilotFailure('timeout', '本地桥接响应超时。')), 5000);
    send({ type: 'detect', requestId: task.requestId });
  });
}

function nativeCopilotContent(task, data) {
  if (!data || typeof data !== 'object' || Array.isArray(data) || data.mode !== task.mode) return data;
  // The host returns normalized output. Revalidate only the model fields, then attach local metadata.
  const { mode, resumeId, resumeFileName, resumeUpdatedAt, jdFingerprint, generatedAt, agentLabel, hasFullJd, ...content } = data;
  if (task.task === 'match' && mode === 'resume_jd' &&
      Array.isArray(content.coreRequirements) && content.coreRequirements.length === 0) {
    delete content.coreRequirements;
  }
  if (mode === 'jd_only') {
    for (const key of task.task === 'match' ? ['highlights', 'gaps'] : ['weaknessDefenses']) {
      if (Array.isArray(content[key]) && content[key].length === 0) delete content[key];
    }
    if (task.task === 'interview' && Array.isArray(content.deepDiveQuestions)) {
      content.deepDiveQuestions = content.deepDiveQuestions.map(item => {
        if (!item || typeof item !== 'object' || item.resumeAnchor !== '') return item;
        const { resumeAnchor: _omit, ...rest } = item;
        return rest;
      });
    }
  }
  return content;
}

async function runCopilotTask(task) {
  const { jobContext, resumeContext, styleHint, meta } = task.context;
  const result = await callNativeCopilot(task, {
    type: 'copilot:run', requestId: task.requestId, task: task.task, mode: task.mode,
    agentId: task.agentId, jobContext, resumeContext, styleHint,
  }, progress => {
    if (!isActiveCopilotTask(task)) return;
    const { stage, attempt, maxAttempts, elapsedMs, message } = progress;
    task.progress = { stage, attempt, maxAttempts, elapsedMs, message };
    broadcastCopilot(task, { type: 'copilot:progress', ...task.progress });
  });
  if (!result?.ok || !isActiveCopilotTask(task)) return result;
  const validated = globalThis.JobCopilotSchema.validateCopilotOutput(task.task, task.mode, nativeCopilotContent(task, result.data), {
    ...meta, generatedAt: Date.now(), agentLabel: result.agentLabel || '',
  });
  const warnings = [...new Set([...(result.warnings || []), ...validated.warnings])];
  const selectionWarning = await task.selectionWarning;
  if (selectionWarning) warnings.push(selectionWarning);
  if (!validated.ok) {
    return { ...result, ...copilotFailure('schema_invalid', validated.errors[0]?.message || '岗位助手输出格式无效。'), data: null, warnings };
  }

  let record = null;
  if (task.jobId) {
    const stored = task.discardedDeleted ? { ok: false, error: 'not_found' } : await mutateJobRecord(task.jobId, {
      setAiSlot: { task: task.task, value: validated.data },
    }, {
      canWrite: () => isActiveCopilotTask(task) && !task.discardedDeleted,
      expectedCreatedAt: task.context.jobCreatedAt,
    });
    if (!stored.ok) {
      return {
        ...result, ...copilotFailure(task.discardedDeleted ? 'not_found' : stored.error,
          stored.message || '岗位档案已删除或任务已停止。'), data: null, warnings,
      };
    }
    record = stored.record;
  }
  return { ...result, data: validated.data, warnings, record };
}

function pumpCopilotTasks() {
  for (const task of activeCopilotTasks.values()) {
    if (runningCopilotTasks >= COPILOT_CONCURRENCY) break;
    if (task.controller) continue;
    runningCopilotTasks++;
    task.startedAt = Date.now();
    task.controller = new AbortController();
    task.progress = { stage: 'starting' };
    runCopilotTask(task).then(
      result => finishCopilotTask(task, result),
      err => finishCopilotTask(task, copilotFailure('copilot_error', err?.message || '岗位助手执行失败。')),
    ).finally(() => {
      runningCopilotTasks--;
      pumpCopilotTasks();
    });
  }
}

async function startCopilotTask(message, senderTabId, senderKind) {
  const tabId = senderKind === 'chat' ? senderTabId : null;
  const { task, mode } = message;
  const conversationKey = copilotString(message.conversationKey);
  if (tabId !== null && !conversationKey) return copilotFailure('invalid_request', '当前会话尚未就绪。');
  if (!globalThis.JobCopilotSchema.isValidTaskMode(task, mode)) {
    return copilotFailure('invalid_task_mode', '岗位助手任务或模式无效。');
  }
  const scopeKey = tabId === null
    ? `dashboard:${copilotString(message.jobId)}:${task}`
    : `chat:${tabId}:${conversationKey}`;
  const generation = (copilotScopeGen.get(scopeKey)?.generation ?? 0) + 1;
  const preparation = { generation };
  copilotScopeGen.set(scopeKey, preparation);

  let context;
  try {
    context = await prepareCopilotContext(message);
    if (copilotScopeGen.get(scopeKey) !== preparation || preparation.generation !== generation) {
      return copilotFailure('cancelled', '已停止岗位助手任务。');
    }
  } finally {
    if (copilotScopeGen.get(scopeKey) === preparation) copilotScopeGen.delete(scopeKey);
  }
  if (!context.ok) return context;
  const previous = activeCopilotTasks.get(scopeKey);
  if (previous) cancelCopilotTask(previous);

  const selectedAgent = globalThis.JobCore.normalizeCopilotSettings({ preferredAgent: message.agentId }).preferredAgent;
  const agentId = selectedAgent || context.settings.preferredAgent;
  const remembered = {};
  if (selectedAgent) remembered.preferredAgent = selectedAgent;
  if (context.meta.resumeId && context.meta.resumeId === copilotString(message.resumeId)) remembered.defaultResumeId = context.meta.resumeId;
  const selectionWarning = Object.keys(remembered).length
    ? saveCopilotSettings(remembered).then(() => '', () => '未能保存本次使用的简历或 Agent 偏好。')
    : '';
  const requestId = createBindingToken();
  activeCopilotTasks.set(scopeKey, {
    context, scopeKey, requestId, task, mode, conversationKey, tabId, agentId, selectionWarning,
    notifyTabIds: tabId === null ? new Set(senderTabId !== null ? [senderTabId] : []) : null,
    jobId: context.jobId, queuedAt: Date.now(), progress: { stage: 'queued' },
  });
  return { ok: true, started: true, requestId, scopeKey };
}

function cancelRequestedCopilotTask(message, senderTabId, senderKind) {
  const tabId = senderKind === 'chat' ? senderTabId : null;
  const jobOnly = senderKind === 'job';
  const requestId = copilotString(message.requestId);
  const scopePrefix = tabId === null ? 'dashboard:' : `chat:${tabId}:`;
  const explicitScope = copilotString(message.scopeKey) || copilotString(message.requestKey);
  const jobId = copilotString(message.jobId);
  const kind = jobOnly ? 'match' : copilotString(message.task);
  const jobScope = tabId === null && jobId && kind ? `dashboard:${jobId}:${kind}` : '';
  if (explicitScope && (!explicitScope.startsWith(scopePrefix) ||
      (jobOnly && (!explicitScope.endsWith(':match') || (jobScope && explicitScope !== jobScope))))) {
    return { ok: true, cancelled: false };
  }
  const conversationKey = copilotString(message.conversationKey);
  const scopeKey = explicitScope || jobScope || (tabId !== null && conversationKey ? `${scopePrefix}${conversationKey}` : '');

  const preparation = scopeKey ? copilotScopeGen.get(scopeKey) : null;
  if (preparation) preparation.generation++;
  const canCancel = task => task.tabId === tabId && (!jobOnly || task.task === 'match') &&
    (!requestId || task.requestId === requestId);
  let task = scopeKey ? activeCopilotTasks.get(scopeKey) : null;
  if (!task && requestId && (!jobOnly || !scopeKey)) {
    for (const candidate of activeCopilotTasks.values()) {
      if (canCancel(candidate)) {
        task = candidate;
        break;
      }
    }
  }
  if (task && canCancel(task)) {
    cancelCopilotTask(task);
    return { ok: true, cancelled: true };
  }
  return { ok: true, cancelled: Boolean(preparation) };
}

function getActiveCopilotTasks(message, senderTabId, senderKind) {
  const tabId = senderKind === 'chat' ? senderTabId : null;
  const jobId = copilotString(message.jobId);
  const tasks = [];
  for (const task of activeCopilotTasks.values()) {
    if (task.tabId !== tabId || (jobId && task.jobId !== jobId)) continue;
    if (senderKind === 'job') {
      if (task.task !== 'match') continue;
      if (senderTabId !== null) task.notifyTabIds.add(senderTabId);
    }
    const { scopeKey, requestId, jobId: id, task: kind, mode, conversationKey, agentId, queuedAt, startedAt, progress } = task;
    tasks.push({ scopeKey, requestId, jobId: id, task: kind, mode, conversationKey, agentId, queuedAt, startedAt, ...progress });
  }
  return { ok: true, tasks };
}

async function buildManualCopilotPrompt(message) {
  const context = await prepareCopilotContext(message);
  if (!context.ok) return context;
  const { task, mode } = message;
  const schema = globalThis.JobCopilotSchema;
  return {
    ok: true,
    prompt: schema.buildCopilotPrompt(task, mode, context),
    schemaString: schema.getCopilotJsonSchemaString(task, mode),
    ...context.meta,
  };
}

async function applyManualCopilotInput(message) {
  const context = await prepareCopilotContext(message);
  if (!context.ok) return context;
  const { task, mode, rawText } = message;
  const result = globalThis.JobCopilotSchema.parseManualCopilotInput(task, mode, rawText, {
    ...context.meta, generatedAt: Date.now(), agentLabel: '手动模式',
  });
  if (!result.ok) return { ...result, record: null, message: result.errors[0]?.message || '岗位助手输出格式无效。' };
  if (!context.jobId) return { ...result, record: null, message: '' };
  const stored = await mutateJobRecord(context.jobId, { setAiSlot: { task, value: result.data } }, {
    expectedCreatedAt: context.jobCreatedAt,
  });
  if (!stored.ok) return { ...result, ...copilotFailure(stored.error, stored.message || '岗位档案已删除。'), data: null, record: null };
  return { ...result, record: stored.record, message: '' };
}

chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  const type = message?.type;
  const jobMessage = type === 'job:mutate' || type === 'job:delete';
  const copilotMessage = typeof type === 'string' && type.startsWith('copilot:');
  if (!jobMessage && !copilotMessage) return;

  const trusted = isTrustedExtensionPageSender(sender);
  const senderKind = trusted ? 'trusted'
    : !jobMessage && isBossTabSender(sender, bossChatRoute) ? 'chat'
    : isBossTabSender(sender, bossJobRoute) ? 'job' : null;
  if (!senderKind) {
    sendResponse({ ok: false, error: 'forbidden_sender' });
    return;
  }
  const senderTabId = trusted ? null : sender.tab.id;
  if (!trusted && type === 'copilot:buildManualPrompt') {
    const failure = copilotFailure('open_dashboard_manual', senderKind === 'chat'
      ? '为保护简历隐私，请前往新岗看板使用手动模式复制提示词，或直接在此粘贴纯文本开场白草稿。'
      : '为保护简历隐私，请前往新岗看板使用手动模式复制提示词。');
    sendResponse(senderKind === 'job' ? { ...failure, error: 'forbidden_sender' } : failure);
    return;
  }
  if (senderKind === 'chat' && (type === 'copilot:run' || type === 'copilot:applyManual') &&
      (message.task !== 'greeting' || message.mode !== 'resume_jd')) {
    sendResponse({ ok: false, error: 'forbidden_sender' });
    return;
  }
  if (copilotMessage && senderKind === 'job') {
    const { task, mode } = message;
    const run = type === 'copilot:run';
    if (!bossJobCopilotTypes.has(type) || ((run || task !== undefined) && task !== 'match') ||
        (run && ((mode !== 'resume_jd' && mode !== 'jd_only') || !copilotString(message.jobId)))) {
      sendResponse({ ok: false, error: 'forbidden_sender' });
      return;
    }
  }

  let result;
  if (jobMessage) {
    const jobId = copilotString(message.jobId);
    if (!jobId) {
      sendResponse({ ok: false, error: 'invalid_job_id' });
      return;
    }
    const op = message.op && typeof message.op === 'object' ? message.op : message;
    if (!trusted && (Object.hasOwn(op, 'setAiSlot') || Object.hasOwn(op, 'appendMemoSection'))) {
      sendResponse({ ok: false, error: 'forbidden_sender' });
      return;
    }
    result = type === 'job:delete' ? deleteJobRecord(jobId) : mutateJobRecord(jobId, op);
  } else {
    switch (type) {
      case 'copilot:detectAgents': result = detectCopilotAgents(); break;
      case 'copilot:saveSettings': result = saveCopilotSettings(message.patch || message.settings || message); break;
      case 'copilot:getChatContext': result = getCopilotChatContext(message, senderTabId); break;
      case 'copilot:run': result = startCopilotTask(message, senderTabId, senderKind); break;
      case 'copilot:cancel': sendResponse(cancelRequestedCopilotTask(message, senderTabId, senderKind)); return;
      case 'copilot:getActive': sendResponse(getActiveCopilotTasks(message, senderTabId, senderKind)); return;
      case 'copilot:buildManualPrompt': result = buildManualCopilotPrompt(message); break;
      case 'copilot:applyManual': result = applyManualCopilotInput(message); break;
      default: return;
    }
  }
  result.then(response => {
    sendResponse(response);
    if (type === 'copilot:run' && response.started) pumpCopilotTasks();
  }, err => {
    const message = err?.message || '无法读取或保存本地数据。';
    sendResponse({ ...copilotFailure('storage_error', message), error: 'storage_error' });
  });
  return true;
});
