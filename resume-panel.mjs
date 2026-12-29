// Side panel controller for 新岗 · 简历回填 (Editorial AI Copilot · Local Agent CLI/ACP + Strict JSON Schema v2).
// Local parse history persisted strictly in chrome.storage.local; zero innerHTML, zero <select>, zero Enter forwarding to BOSS.

import {
  LIMITS,
  buildResumeParsePrompt,
  classifyPdfError,
  extractAndValidateResumeJson,
  extractPlainTextFromPdfPages,
  validatePdfBuffer,
  validateResumePayload,
} from './resume-schema.mjs';

const PORT_NAME = 'newgang-resume-panel';
const BRIDGE_PORT_NAME = 'newgang-resume-bridge';
const PANEL_SCOPE_KEY = new URLSearchParams(location.search).get('bind') || 'default';
const RESUME_URL_RE = /^https:\/\/www\.zhipin\.com\/web\/geek\/resume\/?(?:[?#].*)?$/;
const LONG_FIELD_THRESHOLD = 140;
const HISTORY_STORAGE_KEY = 'newgang:resumeHistory';
const VAULT_META_KEY = 'newgang:vaultMeta';
const HISTORY_PAGE_SIZE = 10;
const HISTORY_QUOTA_STATUS = '本地存储空间已满，未删除旧记录，请先清理不需要的简历记录或检查本地目录同步';
const EDIT_SAVE_DEBOUNCE_MS = 400;
const CLEAR_CONFIRM_TIMEOUT_MS = 3500;

const SECTION_META = [
  { key: 'advantage', shortLabel: '优势', title: '个人优势' },
  { key: 'work', shortLabel: '工作', title: '工作 / 实习经历' },
  { key: 'project', shortLabel: '项目', title: '项目经历' },
  { key: 'education', shortLabel: '教育', title: '教育经历' },
  { key: 'skills', shortLabel: '技能', title: '专业技能' },
  { key: 'certificate', shortLabel: '证书', title: '资格证书' },
  { key: 'volunteer', shortLabel: '志愿', title: '志愿者 / 社团经历' },
];

const DOM = {
  vaultGate: document.getElementById('vault-gate'),
  vaultGateTitle: document.getElementById('vault-gate-title'),
  vaultGateDesc: document.getElementById('vault-gate-desc'),
  vaultGateBtn: document.getElementById('vault-gate-btn'),
  syncProgressPill: document.getElementById('sync-progress-pill'),
  connectionPill: document.getElementById('connection-pill'),
  connectionDot: document.getElementById('connection-dot'),
  connectionLabel: document.getElementById('connection-label'),
  clearBtn: document.getElementById('clear-btn'),
  connectionBar: document.getElementById('connection-bar'),
  connectionBarText: document.getElementById('connection-bar-text'),
  reconnectBtn: document.getElementById('reconnect-btn'),
  statusBanner: document.getElementById('status-banner'),
  statusBannerText: document.getElementById('status-banner-text'),
  statusDismissBtn: document.getElementById('status-dismiss-btn'),
  activeFormStrip: document.getElementById('active-form-strip'),
  activeFormDot: document.getElementById('active-form-dot'),
  activeFormBadge: document.getElementById('active-form-badge'),
  activeFormText: document.getElementById('active-form-text'),
  focusActiveBtn: document.getElementById('focus-active-btn'),
  refreshFormBtn: document.getElementById('refresh-form-btn'),
  loadedBar: document.getElementById('loaded-bar'),
  loadedSourcePill: document.getElementById('loaded-source-pill'),
  loadedFilename: document.getElementById('loaded-filename'),
  loadedMeta: document.getElementById('loaded-meta'),
  toggleHistoryBtn: document.getElementById('toggle-history-btn'),
  historyToggleCount: document.getElementById('history-toggle-count'),
  toggleImportBtn: document.getElementById('toggle-import-btn'),
  importCard: document.getElementById('import-card'),
  pdfDropzone: document.getElementById('pdf-dropzone'),
  pdfDropzoneTitle: document.getElementById('pdf-dropzone-title'),
  pdfDropzoneSub: document.getElementById('pdf-dropzone-sub'),
  pickPdfBtn: document.getElementById('pick-pdf-btn'),
  pdfFileInput: document.getElementById('pdf-file-input'),
  parseProgressBox: document.getElementById('parse-progress-box'),
  parseProgressText: document.getElementById('parse-progress-text'),
  parseElapsedTime: document.getElementById('parse-elapsed-time'),
  stopParseBtn: document.getElementById('stop-parse-btn'),
  stepExtract: document.getElementById('step-extract'),
  stepUnderstand: document.getElementById('step-understand'),
  stepValidate: document.getElementById('step-validate'),
  parseProgressFill: document.getElementById('parse-progress-fill'),
  agentPickerWrap: document.getElementById('agent-picker-wrap'),
  agentPickerBtn: document.getElementById('agent-picker-btn'),
  agentActiveName: document.getElementById('agent-active-name'),
  agentActiveProto: document.getElementById('agent-active-proto'),
  detectAgentsBtn: document.getElementById('detect-agents-btn'),
  startParseBtn: document.getElementById('start-parse-btn'),
  agentPickerTray: document.getElementById('agent-picker-tray'),
  agentStatusText: document.getElementById('agent-status-text'),
  agentList: document.getElementById('agent-list'),
  agentEmptyHint: document.getElementById('agent-empty-hint'),
  installGuideBox: document.getElementById('install-guide-box'),
  installCmdText: document.getElementById('install-cmd-text'),
  copyInstallCmdBtn: document.getElementById('copy-install-cmd-btn'),
  toggleManualJsonBtn: document.getElementById('toggle-manual-json-btn'),
  manualJsonBody: document.getElementById('manual-json-body'),
  copyPromptBtn: document.getElementById('copy-prompt-btn'),
  clearJsonBtn: document.getElementById('clear-json-btn'),
  manualJsonInput: document.getElementById('manual-json-input'),
  loadJsonBtn: document.getElementById('load-json-btn'),
  historyPanel: document.getElementById('history-panel'),
  historyCountBadge: document.getElementById('history-count-badge'),
  clearHistoryBtn: document.getElementById('clear-history-btn'),
  closeHistoryBtn: document.getElementById('close-history-btn'),
  historyList: document.getElementById('history-list'),
  historyMoreBtn: el('button', {
    type: 'button',
    className: 'btn btn-ghost',
    attrs: { 'aria-controls': 'history-list' },
    style: { margin: '0 10px 10px' },
  }),
  resumeView: document.getElementById('resume-view'),
  resumeNotesBox: document.getElementById('resume-notes-box'),
  sectionNavBar: document.getElementById('section-nav-bar'),
  sectionPills: document.getElementById('section-pills'),
  resumeSections: document.getElementById('resume-sections'),
};

const state = {
  port: null,
  sessionId: null,
  connectionStatus: 'checking', // checking | connected | not_resume_page | disconnected | route_left
  connectionNote: '',
  activeForm: null,

  // PDF text state (memory only)
  pdfFileName: '',
  pdfPageCount: 0,
  pdfText: '',
  pdfAbortController: null,
  readEpoch: 0,

  // Local Agent Native Messaging bridge state (owned by background.js)
  nativePort: null,
  bridgeAutoDetectSent: false,
  nativeAvailable: false,
  nativeChecked: false,
  agents: [],
  selectedAgentId: '',
  agentPickerOpen: false,
  activeParseReqId: null,
  cancelledParseReqIds: new Set(),
  isBusy: false,
  busyText: '',
  busyPct: 0,
  busyPhase: 'idle', // idle | pdf | agent | validate
  busyStartedAt: 0,
  busyTimerId: null,

  // Parsed structured resume (boss-resume/v2)
  resumeData: null,
  resumeWarnings: [],
  parsedByLabel: '',
  importExpanded: true,
  activeFilter: 'all',
  focusActiveOnly: false,
  editingCardKey: null,
  expandedFields: new Set(),
  fillFeedbackByCard: new Map(),
  restoredSyncedCards: new Set(),
  pendingFillCardKey: null,
  shouldAnimateEntrance: false,
  reqSeq: 0,

  // Local parse history (chrome.storage.local)
  history: [],
  historyVisibleCount: HISTORY_PAGE_SIZE,
  historyReady: false,
  historyLoading: false,
  historyLoadFailed: false,
  autoLoadedHistory: false,
  pendingOutcomeRecordId: null,
  pendingOutcomeMeta: null,
  activeHistoryId: null,
  activeHistoryData: null, // Last stored data applied to the form, separate from the editable copy.
  historyOpen: false,
  hasPendingEditSave: false,
  editRevision: 0,
  pendingDiscardSwitchId: null,
  pendingDiscardTimerId: null,
  editSaveTimerId: null,
  clearHistoryArmed: false,
  clearHistoryTimerId: null,
};

let pdfModulePromise = null;

function lazyLoadPdf() {
  if (!pdfModulePromise) {
    pdfModulePromise = import('./resume-pdf.mjs').catch((err) => {
      pdfModulePromise = null;
      throw err;
    });
  }
  return pdfModulePromise;
}

function nextReqId(prefix) {
  state.reqSeq += 1;
  return `${prefix}-${Date.now()}-${state.reqSeq}`;
}

function el(tag, opts, children) {
  const node = document.createElement(tag);
  if (opts) {
    if (opts.className) node.className = opts.className;
    if (opts.text !== undefined) node.textContent = String(opts.text);
    if (opts.type) node.type = opts.type;
    if (opts.value !== undefined) node.value = String(opts.value);
    if (opts.rows) node.rows = opts.rows;
    if (opts.disabled !== undefined) node.disabled = Boolean(opts.disabled);
    if (opts.title) node.title = opts.title;
    if (opts.style) {
      for (const [k, v] of Object.entries(opts.style)) {
        node.style.setProperty(k, String(v));
      }
    }
    if (opts.attrs) {
      for (const [k, v] of Object.entries(opts.attrs)) {
        if (v !== undefined && v !== null) node.setAttribute(k, String(v));
      }
    }
    if (opts.on) {
      for (const [evt, fn] of Object.entries(opts.on)) {
        node.addEventListener(evt, fn);
      }
    }
  }
  if (children) {
    for (const child of children) {
      if (child !== null && child !== undefined) {
        node.appendChild(typeof child === 'string' ? document.createTextNode(child) : child);
      }
    }
  }
  return node;
}

function showStatus(text, tone = 'info') {
  DOM.statusBannerText.textContent = text;
  DOM.statusBanner.className = 'status-banner';
  if (tone === 'ok') DOM.statusBanner.classList.add('is-ok');
  if (tone === 'warn') DOM.statusBanner.classList.add('is-warn');
  if (tone === 'danger') DOM.statusBanner.classList.add('is-danger');
  DOM.statusBanner.hidden = false;
}

function hideStatus() {
  DOM.statusBanner.hidden = true;
  DOM.statusBannerText.textContent = '';
}

function formatElapsed(ms) {
  const totalSec = Math.max(0, Math.floor(ms / 1000));
  const mins = Math.floor(totalSec / 60);
  const secs = totalSec % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

function updateElapsedDisplay() {
  if (!state.isBusy || !state.busyStartedAt) {
    DOM.parseElapsedTime.textContent = '00:00';
    return;
  }
  DOM.parseElapsedTime.textContent = formatElapsed(Date.now() - state.busyStartedAt);
}

function clearBusyTimer() {
  if (state.busyTimerId !== null) {
    window.clearInterval(state.busyTimerId);
    state.busyTimerId = null;
  }
  state.busyStartedAt = 0;
}

function setBusy(busy, text = '', pct = 0, phase = null, startedAt = null) {
  const wasBusy = state.isBusy;
  const validStartedAt = Number.isFinite(startedAt) && startedAt > 0 ? startedAt : null;
  state.isBusy = busy;
  state.busyText = text;
  state.busyPct = pct;
  if (busy) {
    state.agentPickerOpen = false;
    if (phase) state.busyPhase = phase;
    else if (!wasBusy) state.busyPhase = 'pdf';
    if (!wasBusy) {
      clearBusyTimer();
      state.busyStartedAt = validStartedAt || Date.now();
      updateElapsedDisplay();
      state.busyTimerId = window.setInterval(updateElapsedDisplay, 1000);
    } else if (validStartedAt && state.busyStartedAt !== validStartedAt) {
      state.busyStartedAt = validStartedAt;
      updateElapsedDisplay();
      if (state.busyTimerId === null) {
        state.busyTimerId = window.setInterval(updateElapsedDisplay, 1000);
      }
    }
  } else {
    state.busyPhase = 'idle';
    clearBusyTimer();
  }
  renderConnection();
  renderImportArea();
  renderHistoryPanel();
}

function flashButtonCopied(btn, idleText) {
  if (!btn) return;
  if (btn._copyResetTimer) window.clearTimeout(btn._copyResetTimer);
  btn.textContent = '已复制 ✓';
  btn.classList.add('is-copied');
  btn._copyResetTimer = window.setTimeout(() => {
    btn._copyResetTimer = null;
    if (!btn.isConnected) return;
    btn.textContent = idleText;
    btn.classList.remove('is-copied');
  }, 1600);
}

async function copyText(value, label, { button = null, idleText = '复制', silentSuccess = false } = {}) {
  try {
    await navigator.clipboard.writeText(String(value ?? ''));
    if (button) flashButtonCopied(button, idleText);
    if (!silentSuccess) {
      showStatus(`已复制「${label}」，可直接粘贴。`, 'ok');
    }
  } catch {
    showStatus('复制失败，请手动选中复制。', 'warn');
  }
}

function normalizeFormSection(section) {
  if (!section) return '';
  if (section === 'internship') return 'work';
  return section;
}

function getSectionCardKeys(data) {
  if (!data) return new Map();
  const map = new Map();
  if (data.advantage) map.set('advantage', ['advantage']);
  if (data.works.length > 0) map.set('work', data.works.map((_, idx) => `work-${idx}`));
  if (data.projects.length > 0) map.set('project', data.projects.map((_, idx) => `project-${idx}`));
  if (data.educations.length > 0) map.set('education', data.educations.map((_, idx) => `edu-${idx}`));
  if (data.skills) map.set('skills', ['skills']);
  if (data.certificates.length > 0) map.set('certificate', data.certificates.map((_, idx) => `cert-${idx}`));
  if (data.volunteers.length > 0) map.set('volunteer', data.volunteers.map((_, idx) => `vol-${idx}`));
  return map;
}

function getCardSyncState(cardKey) {
  const fb = state.fillFeedbackByCard.get(cardKey);
  if (fb) {
    if (fb.filled.length === 0) return 'none';
    if (fb.manual.length === 0 && fb.failed.length === 0) return 'complete';
    return 'partial';
  }
  return 'none';
}

function hasPreviousFillRecord(cardKey) {
  return !state.fillFeedbackByCard.has(cardKey) && state.restoredSyncedCards.has(cardKey);
}

function isCardSynced(cardKey) {
  return getCardSyncState(cardKey) === 'complete';
}

function collectHistoricalSyncedCardKeys(data) {
  const keys = [];
  const sectionMap = getSectionCardKeys(data);
  for (const cardKeys of sectionMap.values()) {
    for (const key of cardKeys) {
      if (getCardSyncState(key) === 'complete' || hasPreviousFillRecord(key)) {
        keys.push(key);
      }
    }
  }
  return keys;
}

function getSyncCounts(data) {
  const sectionMap = getSectionCardKeys(data);
  let total = 0;
  let synced = 0;
  let partial = 0;
  for (const keys of sectionMap.values()) {
    total += keys.length;
    for (const key of keys) {
      const status = getCardSyncState(key);
      if (status === 'complete') synced += 1;
      else if (status === 'partial') partial += 1;
    }
  }
  return { total, synced, partial, sectionMap };
}

function clearPendingDiscardSwitch() {
  if (state.pendingDiscardTimerId !== null) {
    window.clearTimeout(state.pendingDiscardTimerId);
    state.pendingDiscardTimerId = null;
  }
  state.pendingDiscardSwitchId = null;
}

function clearCardFeedbackOnEdit(cardKey, inputEl) {
  clearPendingDiscardSwitch();
  const hadFeedback = state.fillFeedbackByCard.delete(cardKey);
  const hadRestored = state.restoredSyncedCards.delete(cardKey);
  if (state.activeHistoryId) {
    state.autoLoadedHistory = false;
    state.hasPendingEditSave = true;
    state.editRevision += 1;
  }
  if (hadFeedback || hadRestored) {
    const cardEl = inputEl?.closest?.('.entry-card');
    if (cardEl) {
      cardEl.classList.remove('is-synced');
      cardEl.querySelector('.synced-badge')?.remove();
      cardEl.querySelector('.fill-feedback')?.remove();
    }
    renderSyncProgress();
    if (state.resumeData) {
      const { total, sectionMap } = getSyncCounts(state.resumeData);
      renderSectionNav(sectionMap, total);
    }
  }
  if (state.activeHistoryId) {
    scheduleActiveHistorySave();
  }
}

// ---- Local Parse History Persistence (chrome.storage.local only) ----

let historyMutationQueue = Promise.resolve();
let historyStorageRevision = 0;
let activeEditSave = null;

function getLocalStorage() {
  return typeof chrome !== 'undefined' && chrome.storage?.local ? chrome.storage.local : null;
}

function createHistoryId() {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `hist-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

function cloneResumeData(data) {
  if (typeof structuredClone === 'function') return structuredClone(data);
  return JSON.parse(JSON.stringify(data));
}

function formatHistoryTime(ts) {
  const d = new Date(ts);
  if (Number.isNaN(d.getTime())) return '-- --:--';
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  const dd = String(d.getDate()).padStart(2, '0');
  const hh = String(d.getHours()).padStart(2, '0');
  const min = String(d.getMinutes()).padStart(2, '0');
  return `${mm}-${dd} ${hh}:${min}`;
}

function formatShortSourceLabel(label) {
  const raw = String(label || '').trim();
  if (!raw) return '本地解析';
  if (raw.startsWith('手动粘贴 JSON')) return '手动 JSON';
  return raw.replace(/（[^）]*）$/u, '').trim() || raw;
}

function formatHistorySummary(data) {
  if (!data) return '';
  const parts = [];
  if (data.works?.length) parts.push(`工作 ${data.works.length}`);
  if (data.projects?.length) parts.push(`项目 ${data.projects.length}`);
  if (data.educations?.length) parts.push(`教育 ${data.educations.length}`);
  if (data.advantage) parts.push('优势');
  if (data.skills) parts.push('技能');
  if (data.certificates?.length) parts.push(`证书 ${data.certificates.length}`);
  if (data.volunteers?.length) parts.push(`志愿 ${data.volunteers.length}`);
  return parts.join(' · ') || '已解析简历';
}

function applyPeriodEdit(item, value) {
  const trimmed = String(value ?? '').trim();
  const rangeMatch = /^(.+?)\s*(?:至\s*(?=至今)|至(?!今)|[~～—–－]|\s+-\s+|\s+to\s+)\s*(.+)$/i.exec(trimmed);
  if (rangeMatch) {
    item.startDate = rangeMatch[1].trim();
    item.endDate = rangeMatch[2].trim();
    return;
  }
  const compactPresent = /^(\d{4}(?:[./年-]\d{1,2}月?)?)\s*(至今)$/.exec(trimmed);
  if (compactPresent) {
    item.startDate = compactPresent[1].trim();
    item.endDate = compactPresent[2];
    return;
  }
  item.startDate = trimmed;
  item.endDate = '';
}

function sanitizeStoredHistoryList(rawList) {
  if (!Array.isArray(rawList) || rawList.length === 0) return [];
  const seenIds = new Set();
  const validRecords = [];
  for (const entry of rawList) {
    if (!entry || typeof entry !== 'object' || Array.isArray(entry)) continue;
    const checked = validateResumePayload(entry.data);
    if (!checked.ok) continue;

    let id = typeof entry.id === 'string' && entry.id.trim() ? entry.id.trim() : createHistoryId();
    if (seenIds.has(id)) id = createHistoryId();
    seenIds.add(id);

    const warnings = Array.isArray(entry.warnings)
      ? [...new Set(entry.warnings.filter((w) => typeof w === 'string' && w.trim()))]
      : [...(checked.warnings || [])];
    const syncedCardKeys = Array.isArray(entry.syncedCardKeys)
      ? [...new Set(entry.syncedCardKeys.filter((k) => typeof k === 'string' && k.trim()))]
      : [];

    const parsedAt = Number.isFinite(entry.parsedAt) && entry.parsedAt > 0 ? entry.parsedAt : Date.now();
    const updatedAt = Number.isFinite(entry.updatedAt) && entry.updatedAt > 0 ? entry.updatedAt : parsedAt;
    validRecords.push({
      id,
      fileName: typeof entry.fileName === 'string' && entry.fileName.trim() ? entry.fileName.trim() : '简历数据',
      parsedAt,
      updatedAt,
      parsedByLabel: typeof entry.parsedByLabel === 'string' && entry.parsedByLabel.trim() ? entry.parsedByLabel.trim() : '本地解析',
      data: checked.data,
      warnings,
      syncedCardKeys,
    });
  }
  return validRecords;
}

function serializeHistoryRecords(records) {
  return records.map((rec) => {
    const parsedAt = Number(rec.parsedAt) || Date.now();
    const updatedAt = Number.isFinite(rec.updatedAt) && rec.updatedAt > 0 ? rec.updatedAt : parsedAt;
    return {
      id: String(rec.id),
      fileName: String(rec.fileName || '简历数据'),
      parsedAt,
      updatedAt,
      parsedByLabel: String(rec.parsedByLabel || '本地解析'),
      data: cloneResumeData(rec.data),
      warnings: Array.isArray(rec.warnings) ? rec.warnings.filter((w) => typeof w === 'string' && w.trim()) : [],
      syncedCardKeys: Array.isArray(rec.syncedCardKeys)
        ? [...new Set(rec.syncedCardKeys.filter((k) => typeof k === 'string' && k.trim()))]
        : [],
    };
  });
}

function isHistoryQuotaError(error) {
  return /quota/i.test(typeof error === 'string' ? error : `${error?.name ?? ''} ${error?.message ?? ''}`);
}

function showHistorySaveError(error, fallback) {
  if (isHistoryQuotaError(error)) {
    showStatus(HISTORY_QUOTA_STATUS, 'danger');
  } else {
    showStatus(fallback, 'warn');
  }
}

function showHistoryQuotaWarning(warning) {
  if (!warning) return;
  historyQuotaNoticeText.textContent = typeof warning === 'string'
    ? warning
    : '本地存储空间即将用尽，请清理不需要的简历记录或检查本地目录同步。';
  historyQuotaNotice.hidden = false;
}

const historyQuotaNoticeText = el('p', { className: 'status-banner-text' });
const historyQuotaNotice = el('div', {
  className: 'status-banner is-warn',
  attrs: { role: 'status', hidden: '' },
}, [
  historyQuotaNoticeText,
  el('button', {
    type: 'button',
    className: 'status-dismiss-btn',
    text: '×',
    attrs: { 'aria-label': '关闭存储空间提示' },
    on: { click: () => { historyQuotaNotice.hidden = true; } },
  }),
]);

function updateHistoryAfterMutation(records, storageRevision) {
  // A storage event during the request is newer than its starting snapshot.
  if (storageRevision !== historyStorageRevision) return;
  state.history = records;
  state.historyReady = true;
  state.historyLoadFailed = false;
  renderImportArea();
  renderHistoryPanel();
}

function enqueueHistoryMutation(mutator, { allowWithoutRead = false } = {}) {
  const storage = getLocalStorage();
  if (!storage) {
    showStatus('无法访问本机历史，当前修改仍保留在侧栏。', 'warn');
    return Promise.resolve(false);
  }

  const run = async () => {
    const storageRevision = historyStorageRevision;
    let latest = [];
    if (!allowWithoutRead) {
      let res;
      try {
        res = await storage.get(HISTORY_STORAGE_KEY);
      } catch {
        state.historyLoadFailed = true;
        showStatus('无法读取已有本机历史，为避免覆盖旧记录已暂缓写入，请稍后重试。', 'warn');
        return false;
      }
      latest = sanitizeStoredHistoryList(res?.[HISTORY_STORAGE_KEY]);
      state.historyReady = true;
      state.historyLoadFailed = false;
    }

    const next = mutator(latest);
    if (next === null || next === undefined) {
      updateHistoryAfterMutation(latest, storageRevision);
      showStatus('要更新的本机记录已不存在，当前内容仍保留在侧栏。', 'warn');
      return false;
    }

    const serialized = serializeHistoryRecords(next);
    try {
      if (serialized.length === 0 && typeof storage.remove === 'function') {
        await storage.remove(HISTORY_STORAGE_KEY);
      } else {
        await storage.set({ [HISTORY_STORAGE_KEY]: serialized });
      }
      updateHistoryAfterMutation(serialized, storageRevision);
      return true;
    } catch (error) {
      showHistorySaveError(error, '本机历史记录保存失败，当前会话数据仍保留在内存中。');
      return false;
    }
  };

  historyMutationQueue = historyMutationQueue.then(run, run);
  return historyMutationQueue;
}

function cancelActiveHistorySave() {
  if (state.editSaveTimerId !== null) {
    window.clearTimeout(state.editSaveTimerId);
    state.editSaveTimerId = null;
  }
}

function mutateHistoryViaOwner(op, payload, fallbackMutator) {
  if (typeof chrome !== 'undefined' && chrome.runtime?.sendMessage) {
    const run = async () => {
      const storageRevision = historyStorageRevision;
      try {
        const res = await chrome.runtime.sendMessage({ type: 'resume:history:mutate', op, ...payload });
        showHistoryQuotaWarning(res?.quotaWarning);
        if (res?.ok === true) {
          if (Array.isArray(res.records) && storageRevision === historyStorageRevision) {
            updateHistoryAfterMutation(sanitizeStoredHistoryList(res.records), storageRevision);
          }
          if (res.skipped) {
            showStatus('要更新的本机记录已不存在，当前内容仍保留在侧栏。', 'warn');
            return false;
          }
          return true;
        }
        showHistorySaveError(res?.error, '本机历史记录保存失败，当前会话数据仍保留在内存中。');
        return false;
      } catch (error) {
        showHistorySaveError(error, '本机历史记录保存失败，请稍后重试。');
        return false;
      }
    };
    historyMutationQueue = historyMutationQueue.then(run, run);
    return historyMutationQueue;
  }
  return enqueueHistoryMutation(fallbackMutator, { allowWithoutRead: op === 'clear' });
}

async function syncActiveHistoryRecord() {
  if (!state.hasPendingEditSave) return { saved: true, invalidReason: '' };
  if (!vaultReadyState) {
    return { saved: false, invalidReason: '本地数据目录未就绪，已暂停保存修改。' };
  }
  const recordId = state.activeHistoryId;
  const revision = state.editRevision;
  if (activeEditSave?.recordId === recordId && activeEditSave.revision === revision) {
    return activeEditSave.result;
  }

  const checked = validateResumePayload(state.resumeData);
  if (!checked.ok) {
    const reason = checked.errors.slice(0, 2).map((e) => e.message).join('；');
    return { saved: false, invalidReason: reason };
  }

  const data = checked.data;
  const syncedCardKeys = collectHistoricalSyncedCardKeys(data);
  const result = mutateHistoryViaOwner(
    'update',
    { id: recordId, data, syncedCardKeys },
    (latest) => {
      const idx = latest.findIndex((item) => item.id === recordId);
      if (idx === -1) return null;
      const updated = [...latest];
      updated[idx] = { ...updated[idx], data, syncedCardKeys };
      return updated;
    }
  ).then((saved) => {
    if (activeEditSave?.result === result) activeEditSave = null;
    if (saved && state.hasPendingEditSave && state.activeHistoryId === recordId && state.editRevision === revision) {
      state.hasPendingEditSave = false;
      state.activeHistoryData = data;
    }
    return { saved, invalidReason: '' };
  });
  activeEditSave = { recordId, revision, result };
  return result;
}

function scheduleActiveHistorySave() {
  cancelActiveHistorySave();
  state.editSaveTimerId = window.setTimeout(() => {
    state.editSaveTimerId = null;
    syncActiveHistoryRecord();
  }, EDIT_SAVE_DEBOUNCE_MS);
}

function flushActiveHistorySave() {
  cancelActiveHistorySave();
  return syncActiveHistoryRecord();
}

async function saveEditsBeforeChangingView() {
  const { saved, invalidReason } = await flushActiveHistorySave();
  if (invalidReason) {
    showStatus(`部分修改格式不符合校验规则，暂未写入本机历史：${invalidReason}`, 'warn');
  }
  return saved && !state.hasPendingEditSave;
}

function disarmClearHistory() {
  if (state.clearHistoryTimerId !== null) {
    window.clearTimeout(state.clearHistoryTimerId);
    state.clearHistoryTimerId = null;
  }
  state.clearHistoryArmed = false;
}

function recordParseResult({ fileName, parsedByLabel, data, warnings }) {
  cancelActiveHistorySave();
  clearPendingDiscardSwitch();
  disarmClearHistory();
  state.hasPendingEditSave = false;
  state.autoLoadedHistory = false;
  const record = {
    id: createHistoryId(),
    fileName: String(fileName || '简历数据'),
    parsedAt: Date.now(),
    parsedByLabel: String(parsedByLabel || '本地解析'),
    data: cloneResumeData(data),
    warnings: Array.isArray(warnings) ? [...warnings] : [],
    syncedCardKeys: [],
  };
  state.history = [record, ...state.history.filter((item) => item.id !== record.id)];
  state.activeHistoryId = record.id;
  state.activeHistoryData = record.data;
  state.restoredSyncedCards = new Set();
  state.historyOpen = false;

  mutateHistoryViaOwner(
    'prepend',
    { record },
    (latest) => [record, ...latest.filter((item) => item.id !== record.id)]
  );
}

function resetActiveResumeState() {
  cancelActiveHistorySave();
  clearPendingDiscardSwitch();
  state.hasPendingEditSave = false;
  state.autoLoadedHistory = false;
  state.pdfFileName = '';
  state.pdfPageCount = 0;
  state.pdfText = '';
  state.resumeData = null;
  state.resumeWarnings = [];
  state.parsedByLabel = '';
  state.activeHistoryId = null;
  state.activeHistoryData = null;
  state.restoredSyncedCards.clear();
  state.importExpanded = true;
  state.activeFilter = 'all';
  state.focusActiveOnly = false;
  state.editingCardKey = null;
  state.expandedFields.clear();
  state.fillFeedbackByCard.clear();
  state.pendingFillCardKey = null;
  state.shouldAnimateEntrance = false;
  DOM.pdfFileInput.value = '';
}

async function loadHistoryRecord(recordId, { silent = false, animate = true, auto = false } = {}) {
  if (state.isBusy) return false;
  let record = state.history.find((item) => item.id === recordId);
  if (!record) return false;

  disarmClearHistory();
  if (state.hasPendingEditSave && (silent || state.pendingDiscardSwitchId !== recordId)) {
    const activeId = state.activeHistoryId;
    const { saved, invalidReason } = await flushActiveHistorySave();
    if (invalidReason) {
      if (!silent) {
        clearPendingDiscardSwitch();
        state.pendingDiscardSwitchId = recordId;
        state.pendingDiscardTimerId = window.setTimeout(() => {
          state.pendingDiscardTimerId = null;
          state.pendingDiscardSwitchId = null;
        }, 6000);
      }
      showStatus(
        silent
          ? `当前修改未通过校验（${invalidReason}），已保留当前简历。`
          : `当前修改未通过校验（${invalidReason}），请先修正，或再次点击「${record.fileName}」放弃修改并切换。`,
        'warn'
      );
    }
    if (!saved || state.hasPendingEditSave || state.isBusy || state.activeHistoryId !== activeId) return false;
    record = state.history.find((item) => item.id === recordId);
    if (!record) return false;
  }
  cancelActiveHistorySave();
  clearPendingDiscardSwitch();

  state.activeHistoryId = record.id;
  state.activeHistoryData = record.data;
  state.hasPendingEditSave = false;
  state.autoLoadedHistory = Boolean(auto);
  state.resumeData = cloneResumeData(record.data);
  state.resumeWarnings = Array.isArray(record.warnings) ? [...record.warnings] : [];
  state.parsedByLabel = record.parsedByLabel || '本地解析';
  state.pdfFileName = record.fileName || '简历数据';
  state.pdfPageCount = 0;
  state.pdfText = '';
  DOM.pdfFileInput.value = '';
  state.importExpanded = false;
  state.historyOpen = false;
  state.activeFilter = 'all';
  state.focusActiveOnly = false;
  state.editingCardKey = null;
  state.expandedFields.clear();
  state.fillFeedbackByCard.clear();
  state.restoredSyncedCards = new Set(Array.isArray(record.syncedCardKeys) ? record.syncedCardKeys : []);
  state.pendingFillCardKey = null;
  state.shouldAnimateEntrance = animate;

  renderAll();
  if (!silent) {
    showStatus(`已读取解析记录「${record.fileName}」（${formatHistoryTime(record.parsedAt)}）。`, 'ok');
  }
  if (state.activeForm) {
    const mapped = normalizeFormSection(state.activeForm.section);
    if (getSectionCardKeys(state.resumeData).has(mapped)) {
      window.requestAnimationFrame(() => scrollToSection(mapped));
    }
  }
  return true;
}

function deleteHistoryRecord(recordId) {
  if (state.isBusy) return;
  disarmClearHistory();
  clearPendingDiscardSwitch();
  const prevLen = state.history.length;
  state.history = state.history.filter((item) => item.id !== recordId);
  if (state.history.length === prevLen) return;

  if (state.activeHistoryId === recordId) {
    resetActiveResumeState();
    state.historyOpen = false;
  }
  if (state.history.length === 0) {
    state.historyOpen = false;
  }
  mutateHistoryViaOwner('delete', { id: recordId }, (latest) => latest.filter((item) => item.id !== recordId));
  renderAll();
  showStatus('已删除该条解析记录。', 'info');
}

function handleClearHistoryClick() {
  if (state.isBusy || state.history.length === 0) return;
  if (!state.clearHistoryArmed) {
    state.clearHistoryArmed = true;
    state.clearHistoryTimerId = window.setTimeout(() => {
      state.clearHistoryTimerId = null;
      state.clearHistoryArmed = false;
      renderHistoryPanel();
    }, CLEAR_CONFIRM_TIMEOUT_MS);
    renderHistoryPanel();
    return;
  }
  disarmClearHistory();
  clearPendingDiscardSwitch();
  state.history = [];
  state.historyVisibleCount = HISTORY_PAGE_SIZE;
  state.historyOpen = false;
  if (state.activeHistoryId) {
    resetActiveResumeState();
  }
  mutateHistoryViaOwner('clear', {}, () => []);
  renderAll();
  showStatus('已清空全部本机解析记录。', 'info');
}

function refreshActiveHistoryRecord(record) {
  const dataChanged = record.data !== state.activeHistoryData
    && JSON.stringify(record.data) !== JSON.stringify(state.activeHistoryData);
  state.activeHistoryData = record.data;
  const syncChanged = record.syncedCardKeys.length !== state.restoredSyncedCards.size
    || record.syncedCardKeys.some((key) => !state.restoredSyncedCards.has(key));
  const warningsChanged = JSON.stringify(record.warnings) !== JSON.stringify(state.resumeWarnings);
  const sourceChanged = record.fileName !== state.pdfFileName || record.parsedByLabel !== state.parsedByLabel;
  if (!dataChanged && !syncChanged && !warningsChanged && !sourceChanged) return false;

  if (dataChanged) {
    state.resumeData = cloneResumeData(record.data);
    state.editingCardKey = null;
    state.expandedFields.clear();
  }
  if (dataChanged || syncChanged) {
    state.restoredSyncedCards = new Set(record.syncedCardKeys);
    state.fillFeedbackByCard.clear();
    state.pendingFillCardKey = null;
  }
  if (warningsChanged) state.resumeWarnings = [...record.warnings];
  if (sourceChanged) {
    state.pdfFileName = record.fileName;
    state.parsedByLabel = record.parsedByLabel;
    state.pdfPageCount = 0;
    state.pdfText = '';
    DOM.pdfFileInput.value = '';
  }
  return true;
}

// ---- Local Vault Binding-First Gate ----

let vaultMetaRevision = 0;

function isVaultReady(meta) {
  return Boolean(
    meta &&
    meta.permissionState === 'granted' &&
    String(meta.dirPath || '').trim() &&
    String(meta.dirName || '').trim()
  );
}

function getVaultGateCopy(meta) {
  const permState = String(meta?.permissionState || 'bridge_missing');
  const dirName = String(meta?.dirName || '').trim();
  const lastError = String(meta?.lastError || '').trim();

  if (permState === 'bridge_missing') {
    return {
      state: 'bridge_missing',
      title: '请先安装本机存储桥接',
      desc: '连接本机轻量桥接并绑定数据目录后，简历解析历史与求职数据才会自动落盘、永不掉线。',
      btnText: '前往看板配置',
    };
  }
  if (permState === 'needs_permission') {
    return {
      state: 'needs_permission',
      title: '需要重新授权本地数据目录',
      desc: dirName
        ? `已绑定目录「${dirName}」的读写权限已失效，请前往看板重新授权，确保简历解析历史与回填记录自动落盘保存。`
        : '本地数据目录的读写权限已失效，请前往看板重新授权，确保简历解析历史与回填记录自动落盘保存。',
      btnText: '前往重新授权',
    };
  }
  if (permState === 'conflict_empty_local') {
    return {
      state: 'conflict_empty_local',
      title: '请先处理本地目录数据冲突',
      desc: lastError || (dirName
        ? `检测到目录「${dirName}」中已有金库备份，请先前往看板确认恢复或合并，避免覆盖历史记录。`
        : '检测到本地目录已有金库备份，请先前往看板确认恢复或合并，避免覆盖历史记录。'),
      btnText: '前往看板处理',
    };
  }
  if (permState === 'missing_dir') {
    return {
      state: 'missing_dir',
      title: '原本地数据目录不可用',
      desc: dirName
        ? `无法访问已绑定目录「${dirName}」（可能已被移动或删除），请前往看板重新选择本地目录。`
        : '无法访问原本地数据目录（可能已被移动或删除），请前往看板重新选择本地目录。',
      btnText: '前往重新绑定',
    };
  }
  if (permState === 'io_error') {
    return {
      state: 'io_error',
      title: '本地数据目录读写异常',
      desc: lastError || '本地数据目录暂时无法正常读写，请前往看板检查目录状态后再继续使用。',
      btnText: '前往看板检查',
    };
  }
  return {
    state: 'unbound',
    title: '请先绑定本地数据目录',
    desc: '绑定本地目录后，简历解析历史与回填记录才会自动落盘保存，避免丢失。',
    btnText: '前往绑定目录',
  };
}

let vaultReadyState = false;
let panelRuntimeBooted = false;

function ensurePanelRuntimeBooted() {
  if (panelRuntimeBooted) return;
  panelRuntimeBooted = true;
  renderAll();
  connectBridge();
  loadHistoryFromStorage();
  connectToBossTab();
}

function applyVaultGate(meta) {
  const ready = isVaultReady(meta);
  const wasReady = vaultReadyState;
  vaultReadyState = ready;
  document.body.dataset.vaultGate = ready ? 'ready' : 'gated';
  if (!DOM.vaultGate) return;
  DOM.vaultGate.hidden = ready;
  if (ready) {
    delete DOM.vaultGate.dataset.vaultState;
    ensurePanelRuntimeBooted();
    return;
  }
  if (wasReady) {
    cancelActiveHistorySave();
    stopAllParsing({ cancelRemote: false });
  }
  const copy = getVaultGateCopy(meta);
  DOM.vaultGate.dataset.vaultState = copy.state;
  if (DOM.vaultGateTitle) DOM.vaultGateTitle.textContent = copy.title;
  if (DOM.vaultGateDesc) DOM.vaultGateDesc.textContent = copy.desc;
  if (DOM.vaultGateBtn) DOM.vaultGateBtn.textContent = copy.btnText;
}

async function initVaultGate() {
  const startRev = vaultMetaRevision;
  let hasStoredMeta = false;
  const storage = getLocalStorage();
  if (storage) {
    try {
      const res = await storage.get(VAULT_META_KEY);
      if (startRev !== vaultMetaRevision) return;
      if (res && Object.hasOwn(res, VAULT_META_KEY) && res[VAULT_META_KEY] && typeof res[VAULT_META_KEY] === 'object') {
        hasStoredMeta = true;
        applyVaultGate(res[VAULT_META_KEY]);
      }
    } catch {
      // Fall back to background status query.
    }
  }

  if (!hasStoredMeta && startRev === vaultMetaRevision) {
    applyVaultGate(null);
  }

  if (typeof chrome !== 'undefined' && chrome.runtime?.sendMessage) {
    try {
      const res = await chrome.runtime.sendMessage({ type: 'vault:getStatus' });
      if (startRev !== vaultMetaRevision) return;
      if (res?.ok && res.meta && typeof res.meta === 'object') {
        applyVaultGate(res.meta);
      }
    } catch {
      // Keep stored or default gate state when background query fails.
    }
  }
}

function bindStorageSyncListener() {
  if (typeof chrome === 'undefined' || !chrome.storage?.onChanged?.addListener) return;
  chrome.storage.onChanged.addListener((changes, areaName) => {
    if (areaName !== 'local') return;
    if (Object.hasOwn(changes, VAULT_META_KEY)) {
      vaultMetaRevision += 1;
      applyVaultGate(changes[VAULT_META_KEY]?.newValue || null);
    }
    if (!Object.hasOwn(changes, HISTORY_STORAGE_KEY)) return;
    historyStorageRevision += 1;
    const validRecords = sanitizeStoredHistoryList(changes[HISTORY_STORAGE_KEY]?.newValue);
    const activeId = state.activeHistoryId;
    const activeRecord = activeId && validRecords.find((item) => item.id === activeId);
    state.history = validRecords;
    state.historyReady = true;
    state.historyLoadFailed = false;
    if (state.history.length === 0) {
      state.historyVisibleCount = HISTORY_PAGE_SIZE;
      state.historyOpen = false;
    }
    if (activeId && !activeRecord) {
      cancelActiveHistorySave();
      clearPendingDiscardSwitch();
      state.activeHistoryId = null;
      state.activeHistoryData = null;
      if (state.hasPendingEditSave) {
        showStatus('当前记录已从本机历史移除，未保存的修改仍保留在侧栏。', 'warn');
        state.hasPendingEditSave = false;
      }
    } else if (activeRecord && !state.hasPendingEditSave && refreshActiveHistoryRecord(activeRecord)) {
      renderAll();
      return;
    }
    renderImportArea();
    renderHistoryPanel();
  });
}

async function loadHistoryFromStorage() {
  const storage = getLocalStorage();
  if (!storage) return;
  state.historyLoading = true;
  const storageRevision = historyStorageRevision;
  try {
    const res = await storage.get(HISTORY_STORAGE_KEY);
    if (storageRevision === historyStorageRevision) {
      const validRecords = sanitizeStoredHistoryList(res?.[HISTORY_STORAGE_KEY]);
      if (state.historyReady || state.history.length === 0) {
        state.history = validRecords;
      } else {
        const storageIds = new Set(validRecords.map((item) => item.id));
        state.history = [
          ...state.history.filter((item) => !storageIds.has(item.id)),
          ...validRecords,
        ];
      }
      state.historyReady = true;
      state.historyLoadFailed = false;
    }

    if (state.isBusy || state.activeParseReqId) {
      renderImportArea();
      renderHistoryPanel();
      return;
    }

    if (state.pendingOutcomeRecordId) {
      const targetId = state.pendingOutcomeRecordId;
      const meta = state.pendingOutcomeMeta;
      const matched = state.history.find((item) => item.id === targetId);
      state.pendingOutcomeRecordId = null;
      state.pendingOutcomeMeta = null;
      if (matched && state.connectionStatus !== 'route_left') {
        state.autoLoadedHistory = false;
        if ((state.activeHistoryId === targetId && state.resumeData)
          || await loadHistoryRecord(targetId, { silent: true, animate: true, auto: false })) {
          showStatus(`后台解析已完成：「${meta?.fileName || matched.fileName}」已自动载入。`, 'ok');
        }
        showHistoryQuotaWarning(meta?.quotaWarning);
        ackPendingOutcome(meta?.requestId || '');
        return;
      }
      if (meta) {
        showStatus(`后台解析已完成，但记录「${meta.fileName || '简历'}」未在本机历史中找到（可能已被删除）。`, 'warn');
        ackPendingOutcome(meta.requestId || '');
      }
    }

    if (
      state.history.length > 0 &&
      !state.resumeData &&
      !state.isBusy &&
      !state.activeParseReqId &&
      !state.pdfText &&
      state.connectionStatus !== 'route_left'
    ) {
      loadHistoryRecord(state.history[0].id, { silent: true, animate: false, auto: true });
      return;
    }

    renderImportArea();
    renderHistoryPanel();
  } catch {
    state.historyLoadFailed = true;
    showStatus('读取本机历史记录失败，为保护已有记录将暂缓覆盖写入。', 'warn');
  } finally {
    state.historyLoading = false;
  }
}

function scrollToSection(sectionKey) {
  if (!sectionKey) return;
  const target = DOM.resumeSections.querySelector(`[data-section="${sectionKey}"]`);
  if (!target) return;
  const reduceMotion = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
  target.scrollIntoView({ behavior: reduceMotion ? 'auto' : 'smooth', block: 'start' });
}

function handleActiveFormChanged(prevForm, nextForm) {
  const prevSig = prevForm ? `${prevForm.formInstanceId || ''}:${prevForm.section || ''}` : '';
  const nextSig = nextForm ? `${nextForm.formInstanceId || ''}:${nextForm.section || ''}` : '';
  if (!nextForm) {
    state.focusActiveOnly = false;
    return;
  }
  if (!state.resumeData || prevSig === nextSig) return;
  const mappedSection = normalizeFormSection(nextForm.section);
  const sectionMap = getSectionCardKeys(state.resumeData);
  if (!sectionMap.has(mappedSection)) return;
  if (state.activeFilter !== 'all' && state.activeFilter !== mappedSection) {
    state.activeFilter = mappedSection;
  }
  window.requestAnimationFrame(() => scrollToSection(mappedSection));
}

// ---- Tab Connection (BOSS Resume Page) ----

function disconnectTabPort() {
  if (state.port) {
    try {
      state.port.disconnect();
    } catch {
      // Ignore
    }
    state.port = null;
  }
}

async function connectToBossTab() {
  disconnectTabPort();
  state.sessionId = null;
  state.connectionStatus = 'checking';
  state.connectionNote = '';
  renderConnection();

  if (typeof chrome === 'undefined' || !chrome.tabs?.query) {
    state.connectionStatus = 'not_resume_page';
    state.connectionNote = '未检测到浏览器扩展环境。';
    renderAll();
    return;
  }

  try {
    let tab = null;
    const bindToken = new URLSearchParams(location.search).get('bind');
    if (bindToken && chrome.runtime?.sendMessage) {
      const bound = await chrome.runtime.sendMessage({ type: 'resume:getBindingTab', token: bindToken });
      if (!bound?.ok || !Number.isInteger(bound.tabId) || !RESUME_URL_RE.test(bound.url || '')) {
        state.connectionStatus = 'disconnected';
        state.connectionNote = '原简历页绑定已失效，请在 BOSS 在线简历页重新点「新岗 · 简历回填」。';
        renderAll();
        return;
      }
      tab = await chrome.tabs.get(bound.tabId).catch(() => null);
    } else {
      const tabs = await chrome.tabs.query({ active: true, currentWindow: true });
      tab = tabs?.[0] || null;
    }

    if (!tab || !Number.isInteger(tab.id) || !RESUME_URL_RE.test(tab.url || '')) {
      state.connectionStatus = 'not_resume_page';
      state.connectionNote = '当前标签页不是 BOSS 在线简历页（zhipin.com/web/geek/resume）。';
      renderAll();
      return;
    }

    const port = chrome.tabs.connect(tab.id, { name: PORT_NAME });
    state.port = port;

    port.onMessage.addListener(async (msg) => {
      if (state.port !== port || !msg) return;
      if (msg.type === 'session:ready') {
        const prevForm = state.activeForm;
        state.sessionId = msg.sessionId || null;
        state.connectionStatus = 'connected';
        state.activeForm = msg.activeForm || null;
        handleActiveFormChanged(prevForm, state.activeForm);
        renderAll();
      } else if (msg.type === 'form:state') {
        const prevForm = state.activeForm;
        state.activeForm = msg.activeForm || null;
        handleActiveFormChanged(prevForm, state.activeForm);
        renderActiveFormStrip();
        renderResumeCards();
      } else if (msg.type === 'form:filled') {
        state.activeForm = msg.activeForm || null;
        const cardKey = state.pendingFillCardKey;
        state.pendingFillCardKey = null;
        if (cardKey) {
          state.fillFeedbackByCard.set(cardKey, {
            ok: Boolean(msg.ok),
            message: msg.message || '',
            filled: Array.isArray(msg.filled) ? msg.filled : [],
            manual: Array.isArray(msg.manual) ? msg.manual : [],
            failed: Array.isArray(msg.failed) ? msg.failed : [],
          });
          if (getCardSyncState(cardKey) === 'complete') {
            state.restoredSyncedCards.add(cardKey);
          } else {
            state.restoredSyncedCards.delete(cardKey);
          }
          if (state.activeHistoryId && state.resumeData) {
            const recordId = state.activeHistoryId;
            const nextKeys = collectHistoricalSyncedCardKeys(state.resumeData);
            const activeRec = state.history.find((item) => item.id === recordId);
            if (activeRec) activeRec.syncedCardKeys = nextKeys;
            mutateHistoryViaOwner(
              'update',
              { id: recordId, syncedCardKeys: nextKeys },
              (latest) => {
                const idx = latest.findIndex((item) => item.id === recordId);
                if (idx === -1) return null;
                const updated = [...latest];
                updated[idx] = { ...updated[idx], syncedCardKeys: nextKeys };
                return updated;
              }
            );
          }
        }
        if (msg.filled?.length) {
          showStatus(`已填入 ${msg.filled.length} 个字段，请在左侧检查并点「完成」保存。`, 'ok');
        } else if (msg.message) {
          showStatus(msg.message, 'warn');
        } else {
          showStatus('没有可直接写入的字段，请使用下方快捷复制按钮手动填入。', 'warn');
        }
        renderSyncProgress();
        renderActiveFormStrip();
        renderHistoryPanel();
        renderResumeCards();
      } else if (msg.type === 'route:left') {
        const mayClear = !state.hasPendingEditSave || await saveEditsBeforeChangingView();
        if (state.port !== port) return;
        if (mayClear) {
          clearAll(false);
        } else {
          disconnectTabPort();
          state.sessionId = null;
          state.activeForm = null;
          state.focusActiveOnly = false;
        }
        state.connectionStatus = 'route_left';
        state.connectionNote = '已离开 BOSS 在线简历页，已断开当前页面连接（本机解析记录仍保留）。';
        renderAll();
      }
    });

    port.onDisconnect.addListener(() => {
      if (state.port !== port) return;
      state.port = null;
      state.sessionId = null;
      state.activeForm = null;
      state.focusActiveOnly = false;
      state.connectionStatus = 'disconnected';
      state.connectionNote = '与 BOSS 简历页连接已断开，刷新页面后点「重新连接」。';
      renderAll();
    });
  } catch {
    state.connectionStatus = 'disconnected';
    state.connectionNote = '未能连接到 BOSS 在线简历页，请刷新页面后点「重新连接」。';
    renderAll();
  }
}

// ---- Background-Owned Native Messaging Bridge ----

function closeNativePort() {
  state.bridgeAutoDetectSent = false;
  if (state.nativePort) {
    const port = state.nativePort;
    state.nativePort = null;
    try {
      port.disconnect();
    } catch {
      // Ignore
    }
  }
}

function ackPendingOutcome(requestId) {
  if (!state.nativePort) return;
  try {
    state.nativePort.postMessage({ type: 'outcome:ack', requestId: requestId || '' });
  } catch {
    // Ignore if bridge disconnected
  }
}

function ensureNativePort() {
  if (state.nativePort) return state.nativePort;
  if (typeof chrome === 'undefined' || !chrome.runtime?.connect) {
    return null;
  }
  const port = chrome.runtime.connect({ name: `${BRIDGE_PORT_NAME}:${encodeURIComponent(PANEL_SCOPE_KEY)}` });
  state.nativePort = port;
  state.bridgeAutoDetectSent = false;

  port.onMessage.addListener(async (msg) => {
    if (state.nativePort !== port || !msg) return;

    if (msg.type === 'bridge:state') {
      state.nativeChecked = Boolean(msg.nativeChecked);
      state.nativeAvailable = Boolean(msg.nativeAvailable);
      state.agents = Array.isArray(msg.agents) ? msg.agents : [];
      if (msg.activeJob?.agentId && state.agents.some((a) => a.id === msg.activeJob.agentId)) {
        state.selectedAgentId = msg.activeJob.agentId;
      } else if (!state.agents.some((a) => a.id === state.selectedAgentId)) {
        state.selectedAgentId = state.agents[0]?.id || '';
      }

      if (!msg.nativeChecked && !msg.activeJob && !state.activeParseReqId && !state.bridgeAutoDetectSent) {
        state.bridgeAutoDetectSent = true;
        try {
          port.postMessage({ type: 'detect', requestId: nextReqId('detect'), force: false });
        } catch {
          state.nativeChecked = true;
          state.nativeAvailable = false;
        }
      }

      if (msg.activeJob && !state.cancelledParseReqIds.has(msg.activeJob.requestId)) {
        const clearedAutoLoaded = state.autoLoadedHistory && !state.activeParseReqId;
        if (clearedAutoLoaded) {
          resetActiveResumeState();
        }
        state.pendingOutcomeRecordId = null;
        state.pendingOutcomeMeta = null;
        state.activeParseReqId = msg.activeJob.requestId;
        state.pdfFileName = msg.activeJob.fileName || state.pdfFileName;
        if (typeof msg.activeJob.resumeText === 'string' && msg.activeJob.resumeText) {
          state.pdfText = msg.activeJob.resumeText;
        }
        if (Number(msg.activeJob.pdfPageCount) > 0) {
          state.pdfPageCount = Number(msg.activeJob.pdfPageCount);
        }
        state.importExpanded = true;
        state.historyOpen = false;
        const restoredPhase = msg.activeJob.stage === 'validating' ? 'validate' : (msg.activeJob.stage || 'agent');
        setBusy(
          true,
          msg.activeJob.message || '本地 Agent 正在解析…',
          msg.activeJob.pct || 45,
          restoredPhase,
          msg.activeJob.startedAt
        );
        if (clearedAutoLoaded) {
          renderAll();
        } else {
          renderImportArea();
          renderHistoryPanel();
        }
        return;
      }

      if (msg.pendingOutcome) {
        const outcome = msg.pendingOutcome;
        if (outcome.ok) {
          const fileName = outcome.fileName || '简历';
          const recordId = outcome.historyRecordId || null;
          if (recordId) {
            const existing = state.history.find((item) => item.id === recordId);
            if (existing) {
              state.pendingOutcomeRecordId = null;
              state.pendingOutcomeMeta = null;
              state.autoLoadedHistory = false;
              if ((state.activeHistoryId === recordId && state.resumeData)
                || await loadHistoryRecord(recordId, { silent: true, animate: true, auto: false })) {
                showStatus(`后台解析已完成：「${fileName}」已自动载入。`, 'ok');
              }
              showHistoryQuotaWarning(outcome.quotaWarning);
              ackPendingOutcome(outcome.requestId);
            } else {
              state.pendingOutcomeRecordId = recordId;
              state.pendingOutcomeMeta = { requestId: outcome.requestId || '', fileName, quotaWarning: outcome.quotaWarning };
              if (!state.historyLoading) {
                loadHistoryFromStorage();
              }
            }
          } else if (outcome.data) {
            if (state.hasPendingEditSave && !await saveEditsBeforeChangingView()) return;
            const checked = validateResumePayload(outcome.data);
            if (checked.ok) {
              cancelActiveHistorySave();
              clearPendingDiscardSwitch();
              disarmClearHistory();
              state.autoLoadedHistory = false;
              state.pendingOutcomeRecordId = null;
              state.pendingOutcomeMeta = null;
              state.activeHistoryId = null;
              state.activeHistoryData = null;
              state.hasPendingEditSave = false;
              state.restoredSyncedCards = new Set();
              state.pdfFileName = fileName;
              state.parsedByLabel = outcome.parsedByLabel || '本地 Agent';
              state.resumeData = checked.data;
              const outcomeWarnings = Array.isArray(outcome.warnings) ? outcome.warnings.filter((w) => typeof w === 'string' && w.trim()) : [];
              state.resumeWarnings = [...new Set([...outcomeWarnings, ...checked.warnings])];
              state.importExpanded = false;
              state.historyOpen = false;
              state.activeFilter = 'all';
              state.focusActiveOnly = false;
              state.editingCardKey = null;
              state.expandedFields.clear();
              state.fillFeedbackByCard.clear();
              state.shouldAnimateEntrance = true;
              showHistorySaveError(outcome.historyError, '后台解析已完成并已载入当前页面，但写入本机历史失败，请注意及时填入。');
              renderAll();
            } else {
              showStatus(`后台解析结果未能通过校验（${fileName}），请重新解析。`, 'danger');
            }
            ackPendingOutcome(outcome.requestId);
          } else {
            showHistorySaveError(outcome.historyError, `后台解析结果未能写入本机历史（${fileName}），请重新解析。`);
            ackPendingOutcome(outcome.requestId);
          }
        } else {
          if (typeof outcome.resumeText === 'string' && outcome.resumeText && !state.pdfText) {
            state.pdfText = outcome.resumeText;
            state.pdfFileName = outcome.fileName || state.pdfFileName;
            state.pdfPageCount = Number(outcome.pdfPageCount) || state.pdfPageCount;
          }
          showStatus(
            `后台解析未完成（${outcome.fileName || '简历'}）：${outcome.message || '解析失败'}`,
            'danger'
          );
          ackPendingOutcome(outcome.requestId);
        }
      }

      renderImportArea();
      return;
    }

    if (msg.type === 'detect:result') {
      state.nativeChecked = true;
      state.nativeAvailable = true;
      state.agents = Array.isArray(msg.agents) ? msg.agents : [];
      if (!state.agents.some((a) => a.id === state.selectedAgentId)) {
        state.selectedAgentId = state.agents[0]?.id || '';
      }
      renderImportArea();
      return;
    }

    if (msg.type === 'parse:progress') {
      if (msg.requestId && state.cancelledParseReqIds.has(msg.requestId)) return;
      if (msg.requestId !== state.activeParseReqId) return;
      const phase = msg.phase || (msg.stage === 'validating' ? 'validate' : 'agent');
      const fallbackMsg = phase === 'validate'
        ? '正在执行 Schema 严格校验与字段对齐…'
        : '本地 Agent 正在理解简历结构…';
      setBusy(true, msg.message || fallbackMsg, msg.pct || 55, phase, msg.startedAt || null);
      return;
    }

    if (msg.type === 'error') {
      if (!msg.requestId || msg.requestId === state.activeParseReqId) {
        state.activeParseReqId = null;
        setBusy(false);
        showStatus(msg.message || '本地 Agent 桥接发生异常，已停止解析。', 'danger');
        renderImportArea();
      }
      return;
    }

    if (msg.type === 'parse:result') {
      if (msg.requestId && state.cancelledParseReqIds.has(msg.requestId)) {
        state.cancelledParseReqIds.delete(msg.requestId);
        return;
      }
      if (state.activeParseReqId && msg.requestId && msg.requestId !== state.activeParseReqId) {
        return;
      }
      state.activeParseReqId = null;
      setBusy(false);

      if (msg.ok && msg.data) {
        const checked = validateResumePayload(msg.data);
        if (!checked.ok) {
          const reason = checked.errors.slice(0, 2).map((e) => `${e.path}: ${e.message}`).join('；');
          showStatus(`本地 Agent 返回的数据与当前版本不兼容（请重启浏览器或重新注册桥接）：${reason}`, 'danger');
          renderImportArea();
          if (!state.nativeChecked && state.nativePort) detectLocalAgents(false);
          return;
        }
        if (state.hasPendingEditSave && !await saveEditsBeforeChangingView()) return;
        const hostWarnings = Array.isArray(msg.warnings) ? msg.warnings.filter((w) => typeof w === 'string' && w.trim()) : [];
        const mergedWarnings = [...new Set([...hostWarnings, ...checked.warnings])];
        const fileName = msg.fileName || state.pdfFileName || '简历数据';
        const parsedByLabel = msg.parsedByLabel || `${msg.agentName || msg.agentId || '本地 Agent'}（第 ${msg.attempt || 1} 次校验通过）`;

        cancelActiveHistorySave();
        clearPendingDiscardSwitch();
        disarmClearHistory();
        state.autoLoadedHistory = false;
        state.pendingOutcomeRecordId = null;

        state.pdfFileName = fileName;
        state.parsedByLabel = parsedByLabel;
        state.resumeData = checked.data;
        state.resumeWarnings = mergedWarnings;
        state.importExpanded = false;
        state.historyOpen = false;
        state.activeFilter = 'all';
        state.focusActiveOnly = false;
        state.editingCardKey = null;
        state.expandedFields.clear();
        state.fillFeedbackByCard.clear();
        state.shouldAnimateEntrance = true;

        const quotaExceeded = isHistoryQuotaError(msg.historyError);
        if (msg.historyRecordId) {
          const existingRec = state.history.find((item) => item.id === msg.historyRecordId);
          const record = {
            id: msg.historyRecordId,
            fileName,
            parsedAt: existingRec?.parsedAt || Date.now(),
            parsedByLabel,
            data: cloneResumeData(checked.data),
            warnings: [...mergedWarnings],
            syncedCardKeys: [],
          };
          state.history = [
            record,
            ...state.history.filter((item) => item.id !== record.id),
          ];
          state.activeHistoryId = msg.historyRecordId;
          state.activeHistoryData = record.data;
          state.hasPendingEditSave = false;
          state.restoredSyncedCards = new Set();
          showHistoryQuotaWarning(msg.quotaWarning);
        } else if (quotaExceeded) {
          state.activeHistoryId = null;
          state.activeHistoryData = null;
          state.hasPendingEditSave = false;
          state.restoredSyncedCards.clear();
        } else {
          recordParseResult({
            fileName,
            parsedByLabel,
            data: state.resumeData,
            warnings: state.resumeWarnings,
          });
        }

        if (quotaExceeded) {
          showStatus(HISTORY_QUOTA_STATUS, 'danger');
        } else {
          const { total } = getSyncCounts(checked.data);
          showStatus(
            state.resumeWarnings.length > 0
              ? `解析完成：共识别 ${total} 块内容，有 ${state.resumeWarnings.length} 条长度或格式提醒，请先核对再填入。`
              : `解析完成：共识别 ${total} 块内容，左侧点开任意表单即可一键填入。`,
            state.resumeWarnings.length > 0 ? 'warn' : 'ok'
          );
        }
        renderAll();
        if (state.activeForm) {
          const mapped = normalizeFormSection(state.activeForm.section);
          if (getSectionCardKeys(checked.data).has(mapped)) {
            window.requestAnimationFrame(() => scrollToSection(mapped));
          }
        }
      } else {
        showStatus(msg.message || '本地 Agent 解析失败，可切换 Agent 或使用下方手动 JSON 模式。', msg.code === 'cancelled' ? 'info' : 'danger');
        renderImportArea();
      }
      if (!state.nativeChecked && state.nativePort) {
        detectLocalAgents(false);
      }
    }
  });

  port.onDisconnect.addListener(() => {
    const errText = chrome.runtime?.lastError?.message || '';
    if (state.nativePort !== port) return;
    state.nativePort = null;
    state.bridgeAutoDetectSent = false;
    state.nativeChecked = true;
    const wasParsing = Boolean(state.activeParseReqId);
    state.activeParseReqId = null;
    if (wasParsing) {
      setBusy(false);
      showStatus(`本地桥接已断开${errText ? `：${errText}` : ''}，解析已终止。`, 'danger');
    } else if (!state.nativeAvailable) {
      state.agents = [];
    }
    renderImportArea();
  });

  return port;
}

function connectBridge() {
  try {
    const port = ensureNativePort();
    if (!port) {
      state.nativeChecked = true;
      state.nativeAvailable = false;
      renderImportArea();
    }
  } catch {
    state.nativeChecked = true;
    state.nativeAvailable = false;
    renderImportArea();
  }
}

function detectLocalAgents(force = false) {
  if (state.isBusy || state.activeParseReqId) {
    return;
  }
  state.nativeChecked = false;
  state.nativeAvailable = false;
  state.agentPickerOpen = false;
  renderImportArea();

  try {
    const port = ensureNativePort();
    if (!port) {
      state.nativeChecked = true;
      state.nativeAvailable = false;
      renderImportArea();
      return;
    }
    state.bridgeAutoDetectSent = true;
    port.postMessage({ type: 'detect', requestId: nextReqId('detect'), force: Boolean(force) });
  } catch {
    closeNativePort();
    state.nativeChecked = true;
    state.nativeAvailable = false;
    renderImportArea();
  }
}

// ---- Local PDF Extraction & Agent Parse Flow ----

function stopAllParsing({ cancelRemote = true } = {}) {
  state.readEpoch += 1;
  if (state.pdfAbortController) {
    try {
      state.pdfAbortController.abort();
    } catch {
      // Ignore
    }
    state.pdfAbortController = null;
  }
  if (state.activeParseReqId) {
    const reqId = state.activeParseReqId;
    state.activeParseReqId = null;
    if (cancelRemote) {
      state.cancelledParseReqIds.add(reqId);
      if (state.cancelledParseReqIds.size > 20) {
        const oldest = state.cancelledParseReqIds.values().next().value;
        state.cancelledParseReqIds.delete(oldest);
      }
      if (state.nativePort) {
        try {
          state.nativePort.postMessage({ type: 'cancel', requestId: reqId });
        } catch {
          closeNativePort();
        }
      }
    }
  }
  setBusy(false);
}

async function handlePdfSelected(file) {
  if (!file) return;
  if (state.hasPendingEditSave && !await saveEditsBeforeChangingView()) return;
  stopAllParsing();
  hideStatus();
  // Invalidate any previously parsed resume so replacing the PDF never leaves stale cards under the new filename.
  resetActiveResumeState();
  state.historyOpen = false;
  renderAll();

  const epoch = ++state.readEpoch;

  if (file.size > LIMITS.maxPdfBytes) {
    showStatus('PDF 超过 20 MiB 上限，请压缩后再试。', 'danger');
    return;
  }

  const controller = new AbortController();
  state.pdfAbortController = controller;
  setBusy(true, '正在本机提取 PDF 文字…', 18, 'pdf');

  let buffer = null;
  try {
    buffer = await file.arrayBuffer();
    if (epoch !== state.readEpoch || controller.signal.aborted) return;
    const bytes = new Uint8Array(buffer);
    buffer = null;

    const valid = validatePdfBuffer(bytes);
    if (!valid.ok) {
      showStatus(valid.message, 'danger');
      return;
    }

    const { extractPagesFromPdfBuffer } = await lazyLoadPdf();
    if (epoch !== state.readEpoch || controller.signal.aborted) return;

    const pages = await extractPagesFromPdfBuffer(bytes, {
      signal: controller.signal,
      maxPages: LIMITS.maxPdfPages,
      timeoutMs: LIMITS.pdfTimeoutMs,
      onProgress: ({ current, total }) => {
        if (epoch !== state.readEpoch) return;
        if (total > 0) {
          setBusy(true, `正在提取第 ${current}/${total} 页文字…`, Math.round(18 + (current / total) * 58), 'pdf');
        }
      },
    });
    if (epoch !== state.readEpoch || controller.signal.aborted) return;

    const extracted = extractPlainTextFromPdfPages(pages);
    if (extracted.noText) {
      showStatus('未从该 PDF 提取到可读文字（可能是图片扫描件），请换文本版 PDF。', 'danger');
      return;
    }
    state.pdfFileName = file.name || '本地简历.pdf';
    state.pdfPageCount = extracted.pageCount;
    state.pdfText = extracted.text;

    if (extracted.suspectedGarbled) {
      showStatus(`已提取 ${extracted.pageCount} 页文字，但第 ${extracted.garbledPages.join('、')} 页疑似乱码，请注意核对。`, 'warn');
    } else {
      showStatus(`已提取「${state.pdfFileName}」（${extracted.pageCount} 页，${extracted.text.length} 字），可点击「AI 解析简历」。`, 'ok');
    }
  } catch (err) {
    if (epoch !== state.readEpoch) return;
    const classified = classifyPdfError(err);
    showStatus(classified.message, classified.code === 'cancelled' ? 'info' : 'danger');
  } finally {
    buffer = null;
    if (state.pdfAbortController === controller) state.pdfAbortController = null;
    if (epoch === state.readEpoch) setBusy(false);
    renderImportArea();
  }
}

function startAgentParse() {
  if (!state.pdfText) {
    showStatus('请先选择一份本地 PDF 简历。', 'warn');
    return;
  }
  if (!state.nativeAvailable || !state.selectedAgentId) {
    showStatus('未连接到本地 Agent 桥接，请先运行安装命令或展开下方手动 JSON 模式。', 'warn');
    return;
  }
  stopAllParsing();
  hideStatus();

  const port = ensureNativePort();
  if (!port) {
    showStatus('无法连接本地 Agent 桥接。', 'danger');
    return;
  }

  const reqId = nextReqId('parse');
  const agent = state.agents.find((a) => a.id === state.selectedAgentId);
  const agentName = agent?.name || state.selectedAgentId;
  state.activeParseReqId = reqId;
  setBusy(true, `正在调用 ${agentName} 理解简历结构…`, 38, 'agent');

  try {
    port.postMessage({
      type: 'parse',
      requestId: reqId,
      agentId: state.selectedAgentId,
      agentName,
      fileName: state.pdfFileName,
      pdfPageCount: state.pdfPageCount,
      resumeText: state.pdfText,
      maxRetries: LIMITS.maxRetries,
      timeoutMs: LIMITS.agentTimeoutMs,
    });
  } catch {
    state.activeParseReqId = null;
    setBusy(false);
    closeNativePort();
    showStatus('向本地 Agent 桥接发送请求失败，请点击重新检测。', 'danger');
  }
}

async function handleLoadManualJson() {
  const raw = DOM.manualJsonInput.value.trim();
  if (!raw) {
    showStatus('请先粘贴大模型输出的 JSON。', 'warn');
    return;
  }
  const checked = extractAndValidateResumeJson(raw);
  if (!checked.ok) {
    const reason = checked.errors.slice(0, 3).map((e) => `${e.path}: ${e.message}`).join('；');
    showStatus(`JSON Schema 校验未通过：${reason}`, 'danger');
    return;
  }
  if (state.hasPendingEditSave && !await saveEditsBeforeChangingView()) return;
  const importedFileName = state.pdfText && state.pdfFileName ? state.pdfFileName : 'JSON 导入简历';
  state.autoLoadedHistory = false;
  state.pendingOutcomeRecordId = null;
  state.resumeData = checked.data;
  state.resumeWarnings = checked.warnings || [];
  state.parsedByLabel = '手动粘贴 JSON（Schema 校验通过）';
  state.importExpanded = false;
  state.activeFilter = 'all';
  state.focusActiveOnly = false;
  state.editingCardKey = null;
  state.expandedFields.clear();
  state.fillFeedbackByCard.clear();
  state.shouldAnimateEntrance = true;
  state.pdfFileName = importedFileName;

  recordParseResult({
    fileName: importedFileName,
    parsedByLabel: state.parsedByLabel,
    data: state.resumeData,
    warnings: state.resumeWarnings,
  });
  showStatus(
    state.resumeWarnings.length > 0
      ? `JSON 校验通过，有 ${state.resumeWarnings.length} 条长度或格式提醒，请核对后填入。`
      : 'JSON 严格校验通过，已在下方按 BOSS 板块展示。',
    state.resumeWarnings.length > 0 ? 'warn' : 'ok'
  );
  renderAll();
  if (state.activeForm) {
    const mapped = normalizeFormSection(state.activeForm.section);
    if (getSectionCardKeys(checked.data).has(mapped)) {
      window.requestAnimationFrame(() => scrollToSection(mapped));
    }
  }
}

function clearAll(keepTabConnection = true) {
  stopAllParsing();
  disarmClearHistory();
  resetActiveResumeState();
  state.historyOpen = false;
  DOM.manualJsonInput.value = '';
  if (!keepTabConnection) {
    state.activeForm = null;
    disconnectTabPort();
  }
  renderAll();
}

// ---- Fill to Left BOSS Form ----

function canFillSection(cardSection) {
  if (!state.activeForm || state.connectionStatus !== 'connected') return false;
  const live = state.activeForm.section;
  if (cardSection === 'work') return live === 'work' || live === 'internship';
  return live === cardSection;
}

function triggerFillCard(cardKey, fields) {
  if (!state.port || !state.sessionId || !state.activeForm) {
    showStatus('请先在左侧 BOSS 点开对应板块的「编辑」或「添加」表单。', 'warn');
    return;
  }
  state.pendingFillCardKey = cardKey;
  state.port.postMessage({
    type: 'form:fill',
    sessionId: state.sessionId,
    requestId: nextReqId('fill'),
    formInstanceId: state.activeForm.formInstanceId,
    fields,
  });
}

// ---- Rendering ----

function renderAll() {
  renderConnection();
  renderSyncProgress();
  renderActiveFormStrip();
  renderImportArea();
  renderHistoryPanel();
  renderResumeCards();
}

function renderSyncProgress() {
  if (!state.resumeData) {
    DOM.syncProgressPill.hidden = true;
    return;
  }
  const { total, synced, partial } = getSyncCounts(state.resumeData);
  if (total === 0) {
    DOM.syncProgressPill.hidden = true;
    return;
  }
  DOM.syncProgressPill.hidden = false;
  DOM.syncProgressPill.textContent = partial > 0
    ? `已同步 ${synced}/${total} · 部分 ${partial}`
    : `已同步 ${synced}/${total}`;
  DOM.syncProgressPill.className = 'sync-pill';
  if (synced === total) {
    DOM.syncProgressPill.classList.add('is-complete');
  } else if (synced > 0 || partial > 0) {
    DOM.syncProgressPill.classList.add('has-progress');
  }
}

function renderConnection() {
  const pill = DOM.connectionPill;
  pill.className = 'conn-pill';
  if (state.connectionStatus === 'connected') {
    pill.classList.add('is-connected');
    DOM.connectionLabel.textContent = '已连接';
    DOM.connectionBar.hidden = true;
  } else if (state.connectionStatus === 'checking') {
    pill.classList.add('is-checking');
    DOM.connectionLabel.textContent = '检测中';
    DOM.connectionBar.hidden = true;
  } else {
    pill.classList.add(state.connectionStatus === 'disconnected' ? 'is-danger' : 'is-warn');
    DOM.connectionLabel.textContent = state.connectionStatus === 'not_resume_page' ? '未在简历页' : '已断开';
    DOM.connectionBarText.textContent = state.connectionNote;
    DOM.connectionBar.hidden = false;
  }
  DOM.clearBtn.disabled = !state.pdfText && !state.resumeData && !state.isBusy;
}

function renderActiveFormStrip() {
  const form = state.activeForm;
  const hasResume = Boolean(state.resumeData);
  const mappedSection = form ? normalizeFormSection(form.section) : '';
  const sectionMap = hasResume ? getSectionCardKeys(state.resumeData) : new Map();
  const hasMatchingSection = hasResume && mappedSection && sectionMap.has(mappedSection);
  const effectiveFilter = state.focusActiveOnly && hasMatchingSection ? mappedSection : state.activeFilter;
  const sectionMeta = SECTION_META.find((m) => m.key === mappedSection);

  if (form) {
    const verb = form.mode === 'create' ? '添加' : '编辑';
    DOM.activeFormStrip.classList.add('is-active');
    DOM.activeFormBadge.textContent = `已锁定左侧 · ${verb}${form.sectionLabel}`;
    if (!hasResume) {
      DOM.activeFormText.textContent = '先在下方导入并解析简历，即可一键填入此表单';
    } else if (!hasMatchingSection) {
      DOM.activeFormText.textContent = `当前简历无「${form.sectionLabel}」条目，请切换左侧表单`;
    } else if (effectiveFilter !== 'all' && effectiveFilter !== mappedSection) {
      DOM.activeFormText.textContent = `当前筛选为其他板块，点「仅看当前」或切回「${sectionMeta?.shortLabel || form.sectionLabel}」填入`;
    } else {
      DOM.activeFormText.textContent = '匹配卡片已高亮，点击「填入左侧」写入';
    }
  } else {
    DOM.activeFormStrip.classList.remove('is-active');
    DOM.activeFormBadge.textContent = '待命';
    DOM.activeFormText.textContent = '左侧点开任意编辑/添加表单，右侧将自动定位';
  }

  DOM.focusActiveBtn.hidden = !hasMatchingSection;
  if (hasMatchingSection) {
    DOM.focusActiveBtn.setAttribute('aria-pressed', String(state.focusActiveOnly));
    DOM.focusActiveBtn.textContent = state.focusActiveOnly ? '仅看当前 ✓' : '仅看当前';
  }
  DOM.refreshFormBtn.disabled = state.connectionStatus !== 'connected';
}

function renderPipelineSteps() {
  const phase = state.busyPhase;
  const setStepState = (node, mode) => {
    node.className = 'pipeline-step';
    if (mode) node.classList.add(`is-${mode}`);
  };
  if (phase === 'pdf') {
    setStepState(DOM.stepExtract, 'active');
    setStepState(DOM.stepUnderstand, '');
    setStepState(DOM.stepValidate, '');
  } else if (phase === 'agent') {
    setStepState(DOM.stepExtract, 'done');
    setStepState(DOM.stepUnderstand, 'active');
    setStepState(DOM.stepValidate, '');
  } else if (phase === 'validate') {
    setStepState(DOM.stepExtract, 'done');
    setStepState(DOM.stepUnderstand, 'done');
    setStepState(DOM.stepValidate, 'active');
  } else {
    setStepState(DOM.stepExtract, '');
    setStepState(DOM.stepUnderstand, '');
    setStepState(DOM.stepValidate, '');
  }
}

function renderImportArea() {
  const hasResume = Boolean(state.resumeData);
  DOM.loadedBar.hidden = !hasResume;
  if (hasResume) {
    const activeRec = state.activeHistoryId ? state.history.find((item) => item.id === state.activeHistoryId) : null;
    DOM.loadedFilename.textContent = activeRec?.fileName || state.pdfFileName || '简历数据';
    const d = state.resumeData;
    const extras = [];
    if (d.skills) extras.push('技能');
    if (d.certificates.length) extras.push(`证书 ${d.certificates.length}`);
    if (d.volunteers.length) extras.push(`志愿 ${d.volunteers.length}`);
    DOM.loadedMeta.textContent = `${state.parsedByLabel} · 工作 ${d.works.length} / 项目 ${d.projects.length} / 教育 ${d.educations.length}${extras.length ? ` / ${extras.join(' · ')}` : ''}`;
    DOM.toggleImportBtn.textContent = state.importExpanded ? '收起导入区' : '更换简历';
    const historyCount = state.history.length;
    DOM.toggleHistoryBtn.hidden = historyCount === 0;
    DOM.historyToggleCount.textContent = String(historyCount);
    DOM.toggleHistoryBtn.setAttribute('aria-expanded', String(state.historyOpen && historyCount > 0));
    DOM.toggleHistoryBtn.setAttribute('aria-label', `历史记录（共 ${historyCount} 条）`);
  } else {
    DOM.toggleHistoryBtn.hidden = true;
    DOM.toggleHistoryBtn.setAttribute('aria-expanded', 'false');
  }
  DOM.importCard.hidden = hasResume && !state.importExpanded;

  const hasPdf = Boolean(state.pdfFileName && state.pdfText);
  const hasRestoredJobFile = Boolean(!hasPdf && state.isBusy && state.activeParseReqId && state.pdfFileName);
  DOM.pdfDropzone.classList.toggle('has-file', hasPdf || hasRestoredJobFile);
  if (hasPdf) {
    DOM.pdfDropzoneTitle.textContent = state.pdfFileName;
    DOM.pdfDropzoneSub.textContent = `${state.pdfPageCount} 页 · ${state.pdfText.length} 字`;
    DOM.pickPdfBtn.textContent = '更换';
  } else if (hasRestoredJobFile) {
    DOM.pdfDropzoneTitle.textContent = state.pdfFileName;
    DOM.pdfDropzoneSub.textContent = '后台解析任务进行中，关闭侧栏不会中断';
    DOM.pickPdfBtn.textContent = '解析中';
  } else {
    DOM.pdfDropzoneTitle.textContent = '拖放或选择本地 PDF 简历';
    DOM.pdfDropzoneSub.textContent = '本机提取 PDF 文字，AI 解析去向取决于所选 Agent 配置 · 上限 20 MiB / 30 页';
    DOM.pickPdfBtn.textContent = '选择 PDF';
  }

  const extId = typeof chrome !== 'undefined' && chrome.runtime?.id ? chrome.runtime.id : '<你的32位扩展ID>';
  DOM.installCmdText.textContent = `node native-host/install.mjs ${extId}`;

  DOM.detectAgentsBtn.classList.toggle('is-spinning', !state.nativeChecked);

  const activeAgent = state.agents.find((a) => a.id === state.selectedAgentId) || null;
  DOM.agentPickerBtn.className = 'engine-trigger';

  if (!state.nativeChecked) {
    DOM.agentActiveName.textContent = '检测引擎…';
    DOM.agentActiveProto.hidden = true;
    DOM.agentPickerBtn.disabled = true;
    DOM.agentPickerBtn.setAttribute('aria-expanded', 'false');
    DOM.agentPickerTray.hidden = true;
    DOM.agentEmptyHint.hidden = true;
    DOM.installGuideBox.hidden = true;
  } else if (!state.nativeAvailable) {
    DOM.agentPickerBtn.classList.add('is-missing');
    DOM.agentActiveName.textContent = '未连接桥接';
    DOM.agentActiveProto.hidden = true;
    DOM.agentPickerBtn.disabled = true;
    DOM.agentPickerBtn.setAttribute('aria-expanded', 'false');
    DOM.agentPickerTray.hidden = true;
    DOM.agentEmptyHint.hidden = true;
    DOM.installGuideBox.hidden = false;
  } else if (state.agents.length === 0) {
    DOM.agentPickerBtn.classList.add('is-missing');
    DOM.agentActiveName.textContent = '无可用 Agent';
    DOM.agentActiveProto.hidden = true;
    DOM.agentPickerBtn.disabled = true;
    DOM.agentPickerBtn.setAttribute('aria-expanded', 'false');
    DOM.agentPickerTray.hidden = true;
    DOM.installGuideBox.hidden = true;
    DOM.agentEmptyHint.hidden = false;
    DOM.agentEmptyHint.textContent = '桥接已就绪，但未在 PATH 检测到 agy / claude / codex / opencode / gemini，可使用下方手动 JSON。';
  } else {
    DOM.agentPickerBtn.classList.add('is-ready');
    DOM.agentActiveName.textContent = activeAgent ? activeAgent.name : '选择引擎';
    if (activeAgent?.protocol) {
      DOM.agentActiveProto.textContent = activeAgent.protocol.toUpperCase();
      DOM.agentActiveProto.hidden = false;
    } else {
      DOM.agentActiveProto.hidden = true;
    }
    DOM.agentPickerBtn.disabled = state.isBusy;
    DOM.agentPickerBtn.setAttribute('aria-expanded', String(state.agentPickerOpen && !state.isBusy));
    DOM.installGuideBox.hidden = true;
    DOM.agentEmptyHint.hidden = true;
    DOM.agentStatusText.textContent = `已检测到 ${state.agents.length} 个本机 Agent，点击切换解析引擎：`;
    DOM.agentList.hidden = false;
    DOM.agentPickerTray.hidden = !state.agentPickerOpen || state.isBusy;

    DOM.agentList.replaceChildren(
      ...state.agents.map((agent, idx) => {
        const selected = agent.id === state.selectedAgentId;
        return el(
          'button',
          {
            type: 'button',
            className: 'agent-option',
            attrs: {
              role: 'radio',
              'aria-checked': String(selected),
              tabindex: selected ? '0' : '-1',
            },
            disabled: state.isBusy,
            on: {
              click: () => {
                state.selectedAgentId = agent.id;
                state.agentPickerOpen = false;
                renderImportArea();
                DOM.agentPickerBtn.focus();
              },
              keydown: (e) => {
                if (!['ArrowRight', 'ArrowDown', 'ArrowLeft', 'ArrowUp'].includes(e.key)) return;
                e.preventDefault();
                const delta = e.key === 'ArrowRight' || e.key === 'ArrowDown' ? 1 : -1;
                const nextIdx = (idx + delta + state.agents.length) % state.agents.length;
                state.selectedAgentId = state.agents[nextIdx].id;
                renderImportArea();
                const buttons = DOM.agentList.querySelectorAll('[role="radio"]');
                buttons[nextIdx]?.focus();
              },
            },
          },
          [
            el('span', { className: 'agent-option-main' }, [
              el('span', { className: 'agent-option-name', text: agent.name }),
              el('span', { className: 'agent-proto', text: agent.protocol.toUpperCase() }),
            ]),
            selected ? el('span', { className: 'agent-check', text: '✓', attrs: { 'aria-hidden': 'true' } }) : null,
          ]
        );
      })
    );
  }

  DOM.pickPdfBtn.disabled = state.isBusy;
  DOM.detectAgentsBtn.disabled = state.isBusy;
  DOM.copyPromptBtn.disabled = !state.pdfText || state.isBusy;
  DOM.startParseBtn.disabled = !state.pdfText || !state.nativeAvailable || !state.selectedAgentId || state.isBusy;
  DOM.parseProgressBox.hidden = !state.isBusy;
  if (state.isBusy) {
    DOM.parseProgressText.textContent = state.busyText || '处理中…';
    DOM.parseProgressFill.style.width = `${Math.max(12, Math.min(100, state.busyPct || 25))}%`;
    updateElapsedDisplay();
    renderPipelineSteps();
  }
}

function renderHistoryPanel() {
  const hasResume = Boolean(state.resumeData);
  const count = state.history.length;
  const showPanel = count > 0 && (!hasResume || state.historyOpen);

  DOM.historyPanel.hidden = !showPanel;
  DOM.historyPanel.classList.toggle('is-drawer', hasResume && state.historyOpen);
  DOM.closeHistoryBtn.hidden = !hasResume;
  DOM.historyCountBadge.textContent = String(count);

  DOM.clearHistoryBtn.disabled = state.isBusy || count === 0;
  DOM.clearHistoryBtn.textContent = state.clearHistoryArmed ? '确认清空？' : '清空全部';
  DOM.clearHistoryBtn.classList.toggle('is-armed', state.clearHistoryArmed);
  DOM.clearHistoryBtn.setAttribute(
    'aria-label',
    state.clearHistoryArmed ? '再次点击确认清空全部本机解析记录' : '清空全部本机解析记录'
  );

  if (!showPanel) return;

  const visibleCount = Math.min(state.historyVisibleCount, count);
  DOM.historyMoreBtn.hidden = visibleCount === count;
  if (!DOM.historyMoreBtn.hidden) {
    DOM.historyMoreBtn.textContent = `展开更多历史（已显示 ${visibleCount} / 共 ${count} 条）`;
  }

  const items = Array.from({ length: visibleCount }, (_, index) => {
    const rec = state.history[index];
    const isActive = rec.id === state.activeHistoryId;
    const shortSource = formatShortSourceLabel(rec.parsedByLabel);
    const summaryText = formatHistorySummary(rec.data);
    const timeLabel = formatHistoryTime(rec.parsedAt);

    const sectionMap = getSectionCardKeys(rec.data);
    const validCardKeys = new Set();
    for (const keys of sectionMap.values()) {
      for (const key of keys) validCardKeys.add(key);
    }
    const syncedCount = Array.isArray(rec.syncedCardKeys)
      ? rec.syncedCardKeys.filter((k) => validCardKeys.has(k)).length
      : 0;
    const totalCards = validCardKeys.size;

    const handleActivate = () => {
      if (state.isBusy) return;
      if (isActive && state.resumeData) {
        if (state.editingCardKey) {
          flushActiveHistorySave();
          state.editingCardKey = null;
        }
        state.importExpanded = false;
        state.historyOpen = false;
        disarmClearHistory();
        renderAll();
        return;
      }
      loadHistoryRecord(rec.id);
    };

    return el(
      'div',
      {
        className: [
          'history-item',
          isActive ? 'is-active' : '',
          state.isBusy ? 'is-disabled' : '',
        ]
          .filter(Boolean)
          .join(' '),
        attrs: {
          role: 'listitem',
          tabindex: state.isBusy ? '-1' : '0',
          'aria-current': isActive ? 'true' : null,
        },
        title: state.isBusy
          ? '解析进行中，请等待完成或先点击停止'
          : `${rec.fileName} · ${rec.parsedByLabel}`,
        on: {
          click: (e) => {
            if (e.target.closest('button')) return;
            handleActivate();
          },
          keydown: (e) => {
            if (e.target !== e.currentTarget) return;
            if (e.key === 'Enter' || e.key === ' ') {
              e.preventDefault();
              handleActivate();
            }
          },
        },
      },
      [
        el('div', { className: 'history-item-top' }, [
          el('div', { className: 'history-item-title-wrap' }, [
            el('span', { className: 'history-item-name', text: rec.fileName }),
            isActive ? el('span', { className: 'history-active-pill', text: '当前' }) : null,
          ]),
          el('span', { className: 'history-item-time', text: timeLabel }),
        ]),
        el('div', { className: 'history-item-bottom' }, [
          el('div', { className: 'history-item-meta' }, [
            el('div', { className: 'history-summary-text', text: summaryText }),
            el('div', { className: 'history-item-subrow' }, [
              el('span', { className: 'history-source-tag', text: shortSource, title: rec.parsedByLabel }),
              syncedCount > 0 && totalCards > 0
                ? el('span', { className: 'history-sync-tag', text: `已填 ${syncedCount}/${totalCards}` })
                : null,
            ]),
          ]),
          el('div', { className: 'history-item-actions' }, [
            el('button', {
              type: 'button',
              className: 'btn btn-subtle btn-history-load',
              text: isActive ? '查看' : '读取',
              disabled: state.isBusy,
              attrs: { 'aria-label': `${isActive ? '查看' : '读取'} ${rec.fileName}` },
              on: {
                click: (e) => {
                  e.stopPropagation();
                  handleActivate();
                },
              },
            }),
            el('button', {
              type: 'button',
              className: 'btn btn-ghost btn-history-delete',
              text: '删除',
              disabled: state.isBusy,
              attrs: { 'aria-label': `删除 ${rec.fileName}` },
              on: {
                click: (e) => {
                  e.stopPropagation();
                  deleteHistoryRecord(rec.id);
                },
              },
            }),
          ]),
        ]),
      ]
    );
  });

  DOM.historyList.replaceChildren(...items);
}

function formatPeriod(start, end) {
  if (start && end) return `${start} 至 ${end}`;
  return start || end || '';
}

function renderFieldRow(cardKey, label, value, isEditing, onChange, { isTabular = false } = {}) {
  const strVal = String(value ?? '');
  if (!isEditing && !strVal.trim()) return null;

  if (isEditing) {
    const isLong = strVal.length > 50 || strVal.includes('\n');
    const handleEditInput = (e) => {
      onChange(e.target.value);
      clearCardFeedbackOnEdit(cardKey, e.currentTarget);
    };
    const control = isLong
      ? el('textarea', {
          className: 'textarea',
          value: strVal,
          rows: Math.min(8, Math.max(3, strVal.split('\n').length + 1)),
          attrs: { 'aria-label': label },
          on: { input: handleEditInput },
        })
      : el('input', {
          type: 'text',
          className: 'input',
          value: strVal,
          attrs: { 'aria-label': label },
          on: { input: handleEditInput },
        });
    return el('div', { className: 'field-row is-editing' }, [
      el('div', { className: 'field-row-head' }, [el('span', { className: 'field-row-label', text: label })]),
      control,
    ]);
  }

  const fieldId = `${cardKey}:${label}`;
  const isLongBody = strVal.length > LONG_FIELD_THRESHOLD;
  const isExpanded = state.expandedFields.has(fieldId);
  const valueClass = [
    'field-row-value',
    isTabular ? 'is-tabular' : '',
    isLongBody && !isExpanded ? 'is-clamped' : '',
  ]
    .filter(Boolean)
    .join(' ');

  const copyBtn = el('button', {
    type: 'button',
    className: 'copy-pill',
    text: '复制',
    attrs: { 'aria-label': `复制${label}` },
    on: {
      click: (e) => {
        copyText(strVal, label, { button: e.currentTarget, idleText: '复制', silentSuccess: true });
      },
    },
  });

  const valueEl = el('p', { className: valueClass, text: strVal });

  const expandBtn = isLongBody
    ? el('button', {
        type: 'button',
        className: 'expand-link',
        text: isExpanded ? '收起' : `展开全文（${strVal.length} 字）`,
        attrs: { 'aria-expanded': String(isExpanded) },
        on: {
          click: (e) => {
            const nowExpanded = !state.expandedFields.has(fieldId);
            if (nowExpanded) state.expandedFields.add(fieldId);
            else state.expandedFields.delete(fieldId);
            valueEl.classList.toggle('is-clamped', !nowExpanded);
            e.currentTarget.textContent = nowExpanded ? '收起' : `展开全文（${strVal.length} 字）`;
            e.currentTarget.setAttribute('aria-expanded', String(nowExpanded));
          },
        },
      })
    : null;

  return el('div', { className: 'field-row' }, [
    el('div', { className: 'field-row-head' }, [
      el('span', { className: 'field-row-label', text: label }),
      copyBtn,
    ]),
    valueEl,
    expandBtn,
  ]);
}

function renderFillFeedback(cardKey) {
  const fb = state.fillFeedbackByCard.get(cardKey);
  if (!fb) return null;
  const hasManualOrFail = fb.manual.length > 0 || fb.failed.length > 0;
  const parts = [];
  if (fb.filled.length > 0) parts.push(`已填入：${fb.filled.map((f) => f.label).join('、')}`);
  if (fb.manual.length > 0) parts.push(`需左侧手选：${fb.manual.map((m) => m.label).join('、')}`);
  if (fb.failed.length > 0) parts.push(`未写入：${fb.failed.map((f) => `${f.label}（${f.reason}）`).join('、')}`);
  const summary = parts.length > 0 ? `${parts.join('；')}。请在左侧核对后点「完成」保存。` : fb.message;

  const copyItems = [...fb.manual, ...fb.failed].filter((x) => x.value);
  return el('div', { className: `fill-feedback${hasManualOrFail ? ' is-warn' : ''}` }, [
    el('div', { text: summary }),
    copyItems.length > 0
      ? el(
          'div',
          { className: 'fill-feedback-list' },
          copyItems.map((item) => {
            const btnText = `复制${item.label}`;
            return el('button', {
              type: 'button',
              className: 'btn fill-copy-chip',
              text: btnText,
              on: {
                click: (e) => copyText(item.value, item.label, { button: e.currentTarget, idleText: btnText, silentSuccess: true }),
              },
            });
          })
        )
      : null,
  ]);
}

function renderExperienceCard({ cardKey, section, title, subtitle, fields, onFill, staggerIndex }) {
  const targetReady = canFillSection(section);
  const isEditing = state.editingCardKey === cardKey;
  const syncState = getCardSyncState(cardKey);
  const previouslyFilled = hasPreviousFillRecord(cardKey);
  const fieldNodes = fields
    .map((f) => renderFieldRow(cardKey, f.label, f.value, isEditing, f.onChange, { isTabular: Boolean(f.isTabular) }))
    .filter(Boolean);

  const cardClasses = [
    'entry-card',
    targetReady ? 'is-target' : '',
    syncState === 'complete' ? 'is-synced' : '',
    state.shouldAnimateEntrance ? 'is-entering' : '',
  ]
    .filter(Boolean)
    .join(' ');

  const statusBadge =
    syncState === 'complete'
      ? el('span', { className: 'synced-badge', text: '已填入 ✓' })
      : syncState === 'partial'
        ? el('span', { className: 'synced-badge is-partial', text: '部分填入' })
        : previouslyFilled
          ? el('span', { className: 'synced-badge is-previous', text: '上次曾填入', title: '上次会话曾填入，当前页面以左侧 BOSS 表单为准' })
          : null;

  return el(
    'article',
    {
      className: cardClasses,
      style: state.shouldAnimateEntrance ? { '--stagger': staggerIndex } : null,
    },
    [
      el('div', { className: 'entry-card-head' }, [
        el('div', { className: 'entry-card-meta' }, [
          el('div', { className: 'entry-card-title-row' }, [
            el('div', { className: 'entry-card-title', text: title }),
            statusBadge,
          ]),
          subtitle ? el('div', { className: 'entry-card-sub', text: subtitle }) : null,
        ]),
        el('div', { className: 'entry-card-actions' }, [
          el('button', {
            type: 'button',
            className: `btn btn-edit-toggle${isEditing ? ' is-editing' : ''}`,
            text: isEditing ? '完成' : '微调',
            on: {
              click: async () => {
                if (isEditing) {
                  if (state.hasPendingEditSave && !await saveEditsBeforeChangingView()) return;
                  if (state.editingCardKey !== cardKey) return;
                  state.editingCardKey = null;
                  renderImportArea();
                  renderHistoryPanel();
                  renderResumeCards();
                } else {
                  if (state.editingCardKey) {
                    flushActiveHistorySave();
                  }
                  state.editingCardKey = cardKey;
                  renderResumeCards();
                }
              },
            },
          }),
          el('button', {
            type: 'button',
            className: `btn btn-fill ${targetReady ? 'btn-primary' : 'btn-fill-muted'}`,
            text: '填入左侧',
            disabled: !targetReady,
            title: targetReady
              ? '将此条经历的文本字段填入左侧已打开的 BOSS 表单'
              : '请先在左侧 BOSS 点开该板块的「编辑」或「添加」表单',
            on: { click: onFill },
          }),
        ]),
      ]),
      el('div', { className: 'entry-fields' }, fieldNodes),
      renderFillFeedback(cardKey),
    ]
  );
}

function renderSectionNav(sectionMap, totalCards) {
  if (sectionMap.size === 0) {
    DOM.sectionNavBar.hidden = true;
    DOM.sectionPills.replaceChildren();
    return;
  }

  DOM.sectionNavBar.hidden = false;
  const activeMapped = state.activeForm ? normalizeFormSection(state.activeForm.section) : '';
  const effectiveFilter = state.focusActiveOnly && activeMapped && sectionMap.has(activeMapped)
    ? activeMapped
    : state.activeFilter;

  const pills = [];

  // '全部' pill
  const allSelected = effectiveFilter === 'all';
  pills.push(
    el(
      'button',
      {
        type: 'button',
        className: `section-pill${allSelected ? ' is-selected' : ''}`,
        attrs: { role: 'tab', 'aria-selected': String(allSelected) },
        on: {
          click: () => {
            state.focusActiveOnly = false;
            state.activeFilter = 'all';
            renderActiveFormStrip();
            renderResumeCards();
          },
        },
      },
      [
        '全部',
        el('span', { className: 'section-pill-count', text: String(totalCards) }),
      ]
    )
  );

  for (const meta of SECTION_META) {
    const keys = sectionMap.get(meta.key);
    if (!keys || keys.length === 0) continue;
    const isSelected = effectiveFilter === meta.key;
    const isLockedMatch = activeMapped === meta.key;
    const allSynced = keys.every((k) => isCardSynced(k));

    pills.push(
      el(
        'button',
        {
          type: 'button',
          className: [
            'section-pill',
            isSelected ? 'is-selected' : '',
            isLockedMatch ? 'is-locked-match' : '',
          ]
            .filter(Boolean)
            .join(' '),
          attrs: { role: 'tab', 'aria-selected': String(isSelected) },
          on: {
            click: () => {
              state.focusActiveOnly = false;
              state.activeFilter = meta.key;
              renderActiveFormStrip();
              renderResumeCards();
              window.requestAnimationFrame(() => scrollToSection(meta.key));
            },
          },
        },
        [
          isLockedMatch ? el('span', { className: 'section-pill-live-dot', attrs: { 'aria-hidden': 'true' } }) : null,
          meta.shortLabel,
          el('span', { className: 'section-pill-count', text: String(keys.length) }),
          allSynced ? el('span', { className: 'section-pill-done', text: '✓', attrs: { 'aria-label': '已全部填入' } }) : null,
        ]
      )
    );
  }

  DOM.sectionPills.replaceChildren(...pills);
}

function buildSectionBlock({ key, title, count, cards, activeMapped }) {
  const isMatching = Boolean(activeMapped && activeMapped === key);
  const isDimmed = Boolean(activeMapped && activeMapped !== key);
  const blockClasses = [
    'section-block',
    isMatching ? 'is-matching' : '',
    isDimmed ? 'is-dimmed' : '',
  ]
    .filter(Boolean)
    .join(' ');

  return el('div', { className: blockClasses, attrs: { 'data-section': key } }, [
    el('div', { className: 'section-block-head' }, [
      el('div', { className: 'section-block-title-wrap' }, [
        el('h2', { className: 'section-block-title', text: title }),
        count > 1 ? el('span', { className: 'section-block-count', text: String(count) }) : null,
      ]),
      isMatching ? el('span', { className: 'section-match-tag', text: '已锁定左侧表单' }) : null,
    ]),
    ...cards,
  ]);
}

function renderResumeCards() {
  const data = state.resumeData;
  if (!data) {
    DOM.resumeView.hidden = true;
    DOM.sectionNavBar.hidden = true;
    DOM.sectionPills.replaceChildren();
    DOM.resumeSections.replaceChildren();
    return;
  }

  DOM.resumeView.hidden = false;
  const notices = [...state.resumeWarnings, ...data.notes].filter(Boolean);
  if (notices.length > 0) {
    DOM.resumeNotesBox.hidden = false;
    DOM.resumeNotesBox.textContent = `核对提醒：${notices.join('；')}`;
  } else {
    DOM.resumeNotesBox.hidden = true;
  }

  const { total, sectionMap } = getSyncCounts(data);
  if (state.activeFilter !== 'all' && !sectionMap.has(state.activeFilter)) {
    state.activeFilter = 'all';
  }
  renderSectionNav(sectionMap, total);

  const activeMapped = state.activeForm ? normalizeFormSection(state.activeForm.section) : '';
  const visibleSection = state.focusActiveOnly && activeMapped && sectionMap.has(activeMapped)
    ? activeMapped
    : state.activeFilter;
  const shouldShow = (sectionKey) => visibleSection === 'all' || visibleSection === sectionKey;

  const blocks = [];
  let staggerIndex = 0;

  // 1. Advantage
  if (data.advantage && shouldShow('advantage')) {
    blocks.push(
      buildSectionBlock({
        key: 'advantage',
        title: '个人优势',
        count: 1,
        activeMapped,
        cards: [
          renderExperienceCard({
            cardKey: 'advantage',
            section: 'advantage',
            title: '个人优势',
            subtitle: `${data.advantage.length} 字`,
            staggerIndex: staggerIndex++,
            fields: [
              {
                label: '个人优势',
                value: data.advantage,
                onChange: (v) => { data.advantage = v; },
              },
            ],
            onFill: () => triggerFillCard('advantage', [{ key: 'content', label: '个人优势', value: data.advantage }]),
          }),
        ],
      })
    );
  }

  // 2. Works & Internships
  if (data.works.length > 0 && shouldShow('work')) {
    blocks.push(
      buildSectionBlock({
        key: 'work',
        title: '工作 / 实习经历',
        count: data.works.length,
        activeMapped,
        cards: data.works.map((w, idx) => {
          const period = formatPeriod(w.startDate, w.endDate);
          const skillsText = Array.isArray(w.skills) ? w.skills.join('、') : '';
          return renderExperienceCard({
            cardKey: `work-${idx}`,
            section: 'work',
            title: `${w.company || '未命名公司'}${w.isInternship ? '（实习）' : ''}`,
            subtitle: [w.role, period].filter(Boolean).join(' · '),
            staggerIndex: staggerIndex++,
            fields: [
              { label: '公司名称', value: w.company, onChange: (v) => { w.company = v; } },
              { label: '职位名称', value: w.role, onChange: (v) => { w.role = v; } },
              { label: '所属部门', value: w.department, onChange: (v) => { w.department = v; } },
              { label: '所属行业', value: w.industry, onChange: (v) => { w.industry = v; } },
              { label: '在职时间', value: period, isTabular: true, onChange: (v) => { applyPeriodEdit(w, v); } },
              {
                label: '技能标签',
                value: skillsText,
                onChange: (v) => {
                  w.skills = v.split(/[、,，/]+/).map((s) => s.trim()).filter(Boolean).slice(0, 10);
                },
              },
              { label: '工作内容', value: w.content, onChange: (v) => { w.content = v; } },
            ],
            onFill: () => {
              const livePeriod = formatPeriod(w.startDate, w.endDate);
              const liveSkills = Array.isArray(w.skills) ? w.skills.join('、') : '';
              triggerFillCard(`work-${idx}`, [
                { key: 'company', label: '公司名称', value: w.company },
                { key: 'role', label: '职位名称', value: w.role },
                { key: 'department', label: '所属部门', value: w.department },
                { key: 'industry', label: '所属行业', value: w.industry },
                { key: 'period', label: '在职时间', value: livePeriod },
                { key: 'skills', label: '技能标签', value: liveSkills },
                { key: 'content', label: '工作内容', value: w.content },
              ]);
            },
          });
        }),
      })
    );
  }

  // 3. Projects
  if (data.projects.length > 0 && shouldShow('project')) {
    blocks.push(
      buildSectionBlock({
        key: 'project',
        title: '项目经历',
        count: data.projects.length,
        activeMapped,
        cards: data.projects.map((p, idx) => {
          const period = formatPeriod(p.startDate, p.endDate);
          return renderExperienceCard({
            cardKey: `project-${idx}`,
            section: 'project',
            title: p.name || `项目 ${idx + 1}`,
            subtitle: [p.role, period].filter(Boolean).join(' · '),
            staggerIndex: staggerIndex++,
            fields: [
              { label: '项目名称', value: p.name, onChange: (v) => { p.name = v; } },
              { label: '项目角色', value: p.role, onChange: (v) => { p.role = v; } },
              { label: '项目链接', value: p.url, onChange: (v) => { p.url = v; } },
              { label: '项目时间', value: period, isTabular: true, onChange: (v) => { applyPeriodEdit(p, v); } },
              { label: '项目描述', value: p.description, onChange: (v) => { p.description = v; } },
              { label: '项目业绩', value: p.achievements, onChange: (v) => { p.achievements = v; } },
            ],
            onFill: () =>
              triggerFillCard(`project-${idx}`, [
                { key: 'name', label: '项目名称', value: p.name },
                { key: 'role', label: '项目角色', value: p.role },
                { key: 'url', label: '项目链接', value: p.url },
                { key: 'period', label: '项目时间', value: formatPeriod(p.startDate, p.endDate) },
                { key: 'description', label: '项目描述', value: p.description },
                { key: 'achievements', label: '项目业绩', value: p.achievements },
              ]),
          });
        }),
      })
    );
  }

  // 4. Educations
  if (data.educations.length > 0 && shouldShow('education')) {
    blocks.push(
      buildSectionBlock({
        key: 'education',
        title: '教育经历',
        count: data.educations.length,
        activeMapped,
        cards: data.educations.map((ed, idx) => {
          const period = formatPeriod(ed.startDate, ed.endDate);
          return renderExperienceCard({
            cardKey: `edu-${idx}`,
            section: 'education',
            title: ed.school || `学校 ${idx + 1}`,
            subtitle: [ed.major, ed.degree, ed.educationType, period].filter(Boolean).join(' · '),
            staggerIndex: staggerIndex++,
            fields: [
              { label: '学校名称', value: ed.school, onChange: (v) => { ed.school = v; } },
              { label: '专业', value: ed.major, onChange: (v) => { ed.major = v; } },
              { label: '学历', value: ed.degree, onChange: (v) => { ed.degree = v; } },
              { label: '教育类型', value: ed.educationType, onChange: (v) => { ed.educationType = v; } },
              { label: '在校时间', value: period, isTabular: true, onChange: (v) => { applyPeriodEdit(ed, v); } },
              { label: '在校经历', value: ed.experience, onChange: (v) => { ed.experience = v; } },
            ],
            onFill: () =>
              triggerFillCard(`edu-${idx}`, [
                { key: 'school', label: '学校名称', value: ed.school },
                { key: 'major', label: '专业', value: ed.major },
                { key: 'degree', label: '学历', value: ed.degree },
                { key: 'educationType', label: '教育类型', value: ed.educationType },
                { key: 'period', label: '在校时间', value: formatPeriod(ed.startDate, ed.endDate) },
                { key: 'experience', label: '在校经历', value: ed.experience },
              ]),
          });
        }),
      })
    );
  }

  // 5. Professional Skills
  if (data.skills && shouldShow('skills')) {
    blocks.push(
      buildSectionBlock({
        key: 'skills',
        title: '专业技能',
        count: 1,
        activeMapped,
        cards: [
          renderExperienceCard({
            cardKey: 'skills',
            section: 'skills',
            title: '专业技能',
            subtitle: `${data.skills.length} 字`,
            staggerIndex: staggerIndex++,
            fields: [
              {
                label: '专业技能',
                value: data.skills,
                onChange: (v) => { data.skills = v; },
              },
            ],
            onFill: () => triggerFillCard('skills', [{ key: 'content', label: '专业技能', value: data.skills }]),
          }),
        ],
      })
    );
  }

  // 6. Certificates (one card per certificate so each can be edited and filled independently)
  if (data.certificates.length > 0 && shouldShow('certificate')) {
    blocks.push(
      buildSectionBlock({
        key: 'certificate',
        title: '资格证书',
        count: data.certificates.length,
        activeMapped,
        cards: data.certificates.map((cert, idx) =>
          renderExperienceCard({
            cardKey: `cert-${idx}`,
            section: 'certificate',
            title: cert || `证书 ${idx + 1}`,
            subtitle: `第 ${idx + 1} 项`,
            staggerIndex: staggerIndex++,
            fields: [
              {
                label: '证书名称',
                value: cert,
                onChange: (v) => { data.certificates[idx] = v; },
              },
            ],
            onFill: () =>
              triggerFillCard(`cert-${idx}`, [{ key: 'name', label: '证书名称', value: data.certificates[idx] || '' }]),
          })
        ),
      })
    );
  }

  // 7. Volunteers / Organizations
  if (data.volunteers.length > 0 && shouldShow('volunteer')) {
    blocks.push(
      buildSectionBlock({
        key: 'volunteer',
        title: '志愿者 / 社团经历',
        count: data.volunteers.length,
        activeMapped,
        cards: data.volunteers.map((v, idx) => {
          const period = formatPeriod(v.startDate, v.endDate);
          return renderExperienceCard({
            cardKey: `vol-${idx}`,
            section: 'volunteer',
            title: v.organization || `经历 ${idx + 1}`,
            subtitle: [v.role, period].filter(Boolean).join(' · '),
            staggerIndex: staggerIndex++,
            fields: [
              { label: '组织名称', value: v.organization, onChange: (val) => { v.organization = val; } },
              { label: '担任角色', value: v.role, onChange: (val) => { v.role = val; } },
              { label: '服务时间', value: period, isTabular: true, onChange: (val) => { applyPeriodEdit(v, val); } },
              { label: '经历描述', value: v.description, onChange: (val) => { v.description = val; } },
            ],
            onFill: () =>
              triggerFillCard(`vol-${idx}`, [
                { key: 'organization', label: '组织名称', value: v.organization },
                { key: 'role', label: '担任角色', value: v.role },
                { key: 'period', label: '服务时间', value: formatPeriod(v.startDate, v.endDate) },
                { key: 'description', label: '经历描述', value: v.description },
              ]),
          });
        }),
      })
    );
  }

  if (blocks.length === 0) {
    DOM.resumeSections.replaceChildren(
      el('div', { className: 'empty-filter-state', text: '当前筛选条件下没有简历条目，点击「全部」查看完整内容。' })
    );
  } else {
    DOM.resumeSections.replaceChildren(...blocks);
  }

  // Only play staggered entrance once right after parse/load.
  state.shouldAnimateEntrance = false;
}

// ---- Events & Bootstrap ----

function bindEvents() {
  DOM.vaultGateBtn.addEventListener('click', () => {
    if (typeof chrome !== 'undefined' && chrome.runtime?.sendMessage) {
      Promise.resolve(chrome.runtime.sendMessage({ type: 'openDashboard', hash: 'vault' })).catch(() => {});
    }
  });
  DOM.statusDismissBtn.addEventListener('click', hideStatus);
  DOM.statusBanner.after(historyQuotaNotice);
  DOM.reconnectBtn.addEventListener('click', connectToBossTab);
  DOM.clearBtn.addEventListener('click', async () => {
    if (state.hasPendingEditSave && !await saveEditsBeforeChangingView()) return;
    clearAll(true);
    showStatus(
      state.history.length > 0
        ? '已清空当前视图（解析记录仍保留在下方，随时可重新读取）。'
        : '已清空侧栏中的简历数据（不影响 BOSS 页面已填草稿）。',
      'info'
    );
  });

  DOM.focusActiveBtn.addEventListener('click', () => {
    state.focusActiveOnly = !state.focusActiveOnly;
    if (!state.focusActiveOnly && state.activeFilter !== 'all') {
      state.activeFilter = 'all';
    }
    renderActiveFormStrip();
    renderResumeCards();
  });

  DOM.refreshFormBtn.addEventListener('click', () => {
    if (state.port && state.sessionId) {
      state.port.postMessage({ type: 'form:refresh', sessionId: state.sessionId, requestId: nextReqId('form') });
    }
  });

  DOM.toggleHistoryBtn.addEventListener('click', () => {
    if (state.history.length === 0) return;
    state.historyOpen = !state.historyOpen;
    if (state.historyOpen) {
      state.importExpanded = false;
      state.agentPickerOpen = false;
    } else {
      disarmClearHistory();
    }
    renderImportArea();
    renderHistoryPanel();
  });

  DOM.closeHistoryBtn.addEventListener('click', () => {
    state.historyOpen = false;
    disarmClearHistory();
    renderImportArea();
    renderHistoryPanel();
    DOM.toggleHistoryBtn.focus();
  });

  DOM.clearHistoryBtn.addEventListener('click', handleClearHistoryClick);
  DOM.historyList.after(DOM.historyMoreBtn);
  DOM.historyMoreBtn.addEventListener('click', () => {
    const firstNewIndex = state.historyVisibleCount;
    state.historyVisibleCount += HISTORY_PAGE_SIZE;
    renderHistoryPanel();
    DOM.historyList.children[firstNewIndex].focus();
  });

  DOM.toggleImportBtn.addEventListener('click', () => {
    state.importExpanded = !state.importExpanded;
    if (state.importExpanded) {
      state.historyOpen = false;
      disarmClearHistory();
    } else {
      state.agentPickerOpen = false;
    }
    renderImportArea();
    renderHistoryPanel();
  });

  DOM.pickPdfBtn.addEventListener('click', (e) => {
    e.stopPropagation();
    if (!state.isBusy) DOM.pdfFileInput.click();
  });

  DOM.pdfDropzone.addEventListener('click', () => {
    if (!state.isBusy) DOM.pdfFileInput.click();
  });
  DOM.pdfDropzone.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      if (!state.isBusy) DOM.pdfFileInput.click();
    }
  });
  DOM.pdfDropzone.addEventListener('dragover', (e) => {
    e.preventDefault();
    DOM.pdfDropzone.classList.add('is-dragover');
  });
  DOM.pdfDropzone.addEventListener('dragleave', () => {
    DOM.pdfDropzone.classList.remove('is-dragover');
  });
  DOM.pdfDropzone.addEventListener('drop', (e) => {
    e.preventDefault();
    DOM.pdfDropzone.classList.remove('is-dragover');
    const file = e.dataTransfer?.files?.[0];
    if (file && !state.isBusy) handlePdfSelected(file);
  });

  DOM.pdfFileInput.addEventListener('change', () => {
    const file = DOM.pdfFileInput.files?.[0];
    DOM.pdfFileInput.value = '';
    if (file) handlePdfSelected(file);
  });

  DOM.agentPickerBtn.addEventListener('click', () => {
    if (state.isBusy || state.agents.length === 0) return;
    state.agentPickerOpen = !state.agentPickerOpen;
    renderImportArea();
  });

  document.addEventListener('click', (e) => {
    if (!state.agentPickerOpen) return;
    const inside = DOM.agentPickerWrap.contains(e.target) || DOM.agentPickerTray.contains(e.target);
    if (!inside) {
      state.agentPickerOpen = false;
      renderImportArea();
    }
  });

  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') {
      if (state.agentPickerOpen) {
        state.agentPickerOpen = false;
        renderImportArea();
        DOM.agentPickerBtn.focus();
      } else if (state.historyOpen && state.resumeData) {
        state.historyOpen = false;
        disarmClearHistory();
        renderImportArea();
        renderHistoryPanel();
        DOM.toggleHistoryBtn.focus();
      }
    }
  });

  DOM.detectAgentsBtn.addEventListener('click', () => detectLocalAgents(true));
  DOM.copyInstallCmdBtn.addEventListener('click', (e) => {
    copyText(DOM.installCmdText.textContent, '安装命令', {
      button: e.currentTarget,
      idleText: '复制命令',
      silentSuccess: true,
    });
  });
  DOM.startParseBtn.addEventListener('click', startAgentParse);
  DOM.stopParseBtn.addEventListener('click', () => {
    stopAllParsing();
    showStatus('已停止本地解析。', 'info');
  });

  DOM.toggleManualJsonBtn.addEventListener('click', () => {
    const expanded = DOM.toggleManualJsonBtn.getAttribute('aria-expanded') === 'true';
    DOM.toggleManualJsonBtn.setAttribute('aria-expanded', String(!expanded));
    DOM.manualJsonBody.hidden = expanded;
  });

  DOM.copyPromptBtn.addEventListener('click', (e) => {
    if (!state.pdfText) return;
    copyText(buildResumeParsePrompt(state.pdfText), '结构化解析提示词', {
      button: e.currentTarget,
      idleText: '复制解析提示词',
    });
  });
  DOM.clearJsonBtn.addEventListener('click', () => {
    DOM.manualJsonInput.value = '';
  });
  DOM.loadJsonBtn.addEventListener('click', handleLoadManualJson);

  window.addEventListener('pagehide', () => {
    stopAllParsing({ cancelRemote: false });
    if (vaultReadyState) {
      flushActiveHistorySave();
    } else {
      cancelActiveHistorySave();
    }
    clearPendingDiscardSwitch();
    disarmClearHistory();
    clearBusyTimer();
    closeNativePort();
    disconnectTabPort();
  });
}

bindEvents();
bindStorageSyncListener();
initVaultGate();
