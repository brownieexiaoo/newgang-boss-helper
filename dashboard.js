(() => {
  'use strict';

  const JOB_PREFIX = 'job:';
  const Core = globalThis.JobCore;
  const Vault = globalThis.JobVault;
  const CopilotSchema = globalThis.JobCopilotSchema;
  const SUMMARY_MD_FILENAME = Vault.SUMMARY_MD_FILENAME;
  const SUMMARY_CSV_FILENAME = Vault.SUMMARY_CSV_FILENAME;
  const RESUME_PAGE_URL = 'https://www.zhipin.com/web/geek/resume';

  const STAGE_TONES = {
    saved: 'muted',
    chatted: 'info',
    applied: 'accent',
    test: 'warn',
    interview: 'accent',
    offer: 'ok',
    rejected: 'danger',
  };

  const VERDICT_META = {
    strong: { label: '强匹配', shortLabel: '强匹配', tone: 'strong' },
    stretch: { label: '可冲刺', shortLabel: '可冲刺', tone: 'stretch' },
    caution: { label: '谨慎投递', shortLabel: '谨慎', tone: 'caution' },
    jd_only: { label: '仅 JD 拆解', shortLabel: '仅JD拆解', tone: 'jd-only' },
  };

  const GREETING_STYLE_LABELS = {
    project_fit: '项目对标',
    concise: '简洁约聊',
    pain_point: '直击痛点',
  };

  const COPILOT_TASK_LABELS = {
    match: '匹配诊断',
    greeting: '定制开场白',
    interview: '面试提纲',
  };

  const ANNOTATION_COLORS = [
    { key: 'amber', label: '重点' },
    { key: 'green', label: '加分' },
    { key: 'red', label: '雷点 / 疑问' },
  ];

  const els = {
    totalCountPill: document.getElementById('total-count-pill'),
    vaultMenuWrap: document.getElementById('vault-menu-wrap'),
    dirStatus: document.getElementById('dir-status'),
    dirStatusText: document.getElementById('dir-status-text'),
    vaultMenu: document.getElementById('vault-menu'),
    vaultMenuStatus: document.getElementById('vault-menu-status'),
    reauthDirBtn: document.getElementById('reauth-dir-btn'),
    pickDirBtn: document.getElementById('pick-dir-btn'),
    syncDirBtn: document.getElementById('sync-dir-btn'),
    vaultSnapshotsBtn: document.getElementById('vault-snapshots-btn'),
    downloadSummaryMdBtn: document.getElementById('download-summary-md-btn'),
    exportCsvBtn: document.getElementById('export-csv-btn'),
    exportJsonBtn: document.getElementById('export-json-btn'),
    importJsonBtn: document.getElementById('import-json-btn'),
    importJsonInput: document.getElementById('import-json-input'),

    restoreUndoBanner: document.getElementById('restore-undo-banner'),
    restoreUndoText: document.getElementById('restore-undo-text'),
    restoreUndoBtn: document.getElementById('restore-undo-btn'),
    restoreUndoCloseBtn: document.getElementById('restore-undo-close-btn'),

    vaultGate: document.getElementById('vault-gate'),
    vaultGateBadge: document.getElementById('vault-gate-badge'),
    vaultGateTitle: document.getElementById('vault-gate-title'),
    vaultGateDesc: document.getElementById('vault-gate-desc'),
    vaultGateInstallBox: document.getElementById('vault-gate-install-box'),
    vaultGateExtId: document.getElementById('vault-gate-ext-id'),
    vaultGateInstallCmd: document.getElementById('vault-gate-install-cmd'),
    vaultGateCopyCmdBtn: document.getElementById('vault-gate-copy-cmd-btn'),
    vaultGatePrimaryBtn: document.getElementById('vault-gate-primary-btn'),
    vaultGateSecondaryBtn: document.getElementById('vault-gate-secondary-btn'),
    vaultGatePathBox: document.getElementById('vault-gate-path-box'),
    vaultGatePathInput: document.getElementById('vault-gate-path-input'),
    vaultGatePathBtn: document.getElementById('vault-gate-path-btn'),
    vaultGateHint: document.getElementById('vault-gate-hint'),

    funnelFilters: document.getElementById('funnel-filters'),
    clearDemoBtn: document.getElementById('clear-demo-btn'),

    searchInput: document.getElementById('search-input'),
    newJobBtn: document.getElementById('new-job-btn'),
    recordsList: document.getElementById('records-list'),
    recordsEmpty: document.getElementById('records-empty'),
    recordsEmptyTitle: document.getElementById('records-empty-title'),
    recordsEmptyDesc: document.getElementById('records-empty-desc'),
    recordsEmptyAction: document.getElementById('records-empty-action'),
    loadDemoBtn: document.getElementById('load-demo-btn'),

    editorEmpty: document.getElementById('editor-empty'),
    editorEmptyNewBtn: document.getElementById('editor-empty-new-btn'),
    editorEmptyDemoBtn: document.getElementById('editor-empty-demo-btn'),
    editorView: document.getElementById('editor-view'),
    editorTitle: document.getElementById('editor-title'),
    editorCompany: document.getElementById('editor-company'),
    editorSalary: document.getElementById('editor-salary'),
    editorArea: document.getElementById('editor-area'),
    editorHrActive: document.getElementById('editor-hr-active'),
    editorOpenUrlBtn: document.getElementById('editor-open-url-btn'),
    editorDownloadMdBtn: document.getElementById('editor-download-md-btn'),
    editorDeleteBtn: document.getElementById('editor-delete-btn'),
    editorDeleteConfirm: document.getElementById('editor-delete-confirm'),
    editorDeleteConfirmYes: document.getElementById('editor-delete-confirm-yes'),
    editorDeleteConfirmNo: document.getElementById('editor-delete-confirm-no'),
    editorUpdatedAt: document.getElementById('editor-updated-at'),
    editorStages: document.getElementById('editor-stages'),
    editorNextStep: document.getElementById('editor-next-step'),
    editorDirtyHint: document.getElementById('editor-dirty-hint'),
    editorSaveBtn: document.getElementById('editor-save-btn'),
    editorMemo: document.getElementById('editor-memo'),

    aiCopilotSection: document.getElementById('aiCopilotSection'),
    aiSummaryBadge: document.getElementById('aiSummaryBadge'),
    aiSummaryStaleBadge: document.getElementById('aiSummaryStaleBadge'),
    aiCopilotBody: document.getElementById('aiCopilotBody'),
    aiResumePickerWrap: document.getElementById('aiResumePickerWrap'),
    aiResumePickerBtn: document.getElementById('aiResumePickerBtn'),
    aiResumePickerText: document.getElementById('aiResumePickerText'),
    aiResumeMenu: document.getElementById('aiResumeMenu'),
    aiAgentPickerWrap: document.getElementById('aiAgentPickerWrap'),
    aiAgentPickerBtn: document.getElementById('aiAgentPickerBtn'),
    aiAgentPickerText: document.getElementById('aiAgentPickerText'),
    aiAgentMenu: document.getElementById('aiAgentMenu'),
    aiGoImportResumeBtn: document.getElementById('aiGoImportResumeBtn'),
    aiManualToggleBtn: document.getElementById('aiManualToggleBtn'),
    aiTabMatchBtn: document.getElementById('aiTabMatchBtn'),
    aiTabGreetingBtn: document.getElementById('aiTabGreetingBtn'),
    aiTabInterviewBtn: document.getElementById('aiTabInterviewBtn'),
    aiRunBtn: document.getElementById('aiRunBtn'),
    aiStopBtn: document.getElementById('aiStopBtn'),
    aiStaleBadge: document.getElementById('aiStaleBadge'),
    aiStatusLine: document.getElementById('aiStatusLine'),
    aiProgressTrack: document.getElementById('aiProgressTrack'),
    aiProgressFill: document.getElementById('aiProgressFill'),
    aiManualPanel: document.getElementById('aiManualPanel'),
    aiManualHint: document.getElementById('aiManualHint'),
    aiCopyPromptBtn: document.getElementById('aiCopyPromptBtn'),
    aiManualInput: document.getElementById('aiManualInput'),
    aiApplyManualBtn: document.getElementById('aiApplyManualBtn'),
    aiResultContainer: document.getElementById('aiResultContainer'),
    aiResultFooterActions: document.getElementById('aiResultFooterActions'),
    aiAppendMemoBtn: document.getElementById('aiAppendMemoBtn'),

    editorAnnotationsCount: document.getElementById('editor-annotations-count'),
    editorAnnotationsEmpty: document.getElementById('editor-annotations-empty'),
    editorAnnotationsList: document.getElementById('editor-annotations-list'),
    addAnnotationForm: document.getElementById('add-annotation-form'),
    annColorPicker: document.getElementById('ann-color-picker'),
    annQuoteInput: document.getElementById('ann-quote-input'),
    annNoteInput: document.getElementById('ann-note-input'),
    annAddBtn: document.getElementById('ann-add-btn'),

    editorHistoryCount: document.getElementById('editor-history-count'),
    editorHistory: document.getElementById('editor-history'),

    editorJdDetails: document.getElementById('editor-jd-details'),
    editorJdLength: document.getElementById('editor-jd-length'),
    editorCopyJdBtn: document.getElementById('editor-copy-jd-btn'),
    editorJdText: document.getElementById('editor-jd-text'),

    newJobModal: document.getElementById('new-job-modal'),
    newJobCloseBtn: document.getElementById('new-job-close-btn'),
    newJobForm: document.getElementById('new-job-form'),
    newJobTitle: document.getElementById('new-job-title'),
    newJobCompany: document.getElementById('new-job-company'),
    newJobSalary: document.getElementById('new-job-salary'),
    newJobArea: document.getElementById('new-job-area'),
    newJobStagePills: document.getElementById('new-job-stage-pills'),
    newJobUrl: document.getElementById('new-job-url'),
    newJobCancelBtn: document.getElementById('new-job-cancel-btn'),
    newJobSubmitBtn: document.getElementById('new-job-submit-btn'),

    vaultRestoreModal: document.getElementById('vault-restore-modal'),
    vaultRestoreTitle: document.getElementById('vault-restore-title'),
    vaultRestoreCloseBtn: document.getElementById('vault-restore-close-btn'),
    vaultRestoreSummary: document.getElementById('vault-restore-summary'),
    vaultRestoreDiff: document.getElementById('vault-restore-diff'),
    vaultRestoreMergeBtn: document.getElementById('vault-restore-merge-btn'),
    vaultRestoreReplaceBtn: document.getElementById('vault-restore-replace-btn'),
    vaultRestoreOverwriteDirBtn: document.getElementById('vault-restore-overwrite-dir-btn'),
    vaultRestoreCancelBtn: document.getElementById('vault-restore-cancel-btn'),

    vaultSnapshotsModal: document.getElementById('vault-snapshots-modal'),
    vaultSnapshotsTitle: document.getElementById('vault-snapshots-title'),
    vaultSnapshotsCloseBtn: document.getElementById('vault-snapshots-close-btn'),
    vaultSnapshotsDesc: document.getElementById('vault-snapshots-desc'),
    vaultSnapshotsList: document.getElementById('vault-snapshots-list'),
    vaultSnapshotsEmpty: document.getElementById('vault-snapshots-empty'),
    vaultSnapshotsInitBtn: document.getElementById('vault-snapshots-init-btn'),
    vaultSnapshotsCancelBtn: document.getElementById('vault-snapshots-cancel-btn'),

    toast: document.getElementById('toast'),
  };

  const state = {
    recordsById: new Map(),
    records: [],
    selectedId: null,
    stageFilter: 'all',
    searchQuery: '',
    isDirty: false,
    dirtyFields: new Set(),
    newAnnotationColor: 'amber',
    newJobStage: 'saved',
    dirPath: '',
    dirName: '',
    vaultMeta: Vault.defaultVaultMeta(),
    vaultResolved: false,
    syncing: false,
    lastRollbackPayload: null,
    pendingRestore: null,
    pendingSnapshots: null,
    copilot: {
      activeTab: 'match',
      manualOpen: false,
      resumes: [],
      settings: { ...Core.DEFAULT_COPILOT_SETTINGS },
      resumeFallbackNotice: '',
      agents: [],
      agentsLoaded: false,
      agentsDetecting: false,
      selectedAgentId: '',
      hostVersion: '',
      hostOutdated: false,
      bridgeAvailable: false,
      activeTasksByKey: new Map(),
      errorsByKey: new Map(),
      lastManualPromptMeta: null,
    },
  };

  const EDITOR_DRAFT_FIELDS = [
    ['title', () => els.editorTitle],
    ['company', () => els.editorCompany],
    ['salary', () => els.editorSalary],
    ['area', () => els.editorArea],
    ['nextStep', () => els.editorNextStep],
    ['memo', () => els.editorMemo],
    ['jdText', () => els.editorJdText],
  ];

  let toastTimer = null;
  let vaultPulseTimer = null;
  let copilotTickTimer = null;

  /* ---------- Utilities ---------- */

  function getExtensionVersion() {
    try {
      return chrome.runtime?.getManifest?.()?.version || '';
    } catch {
      return '';
    }
  }

  function getExtensionId() {
    try {
      return chrome.runtime?.id || '';
    } catch {
      return '';
    }
  }

  function getInstallCommand() {
    const extId = getExtensionId() || '<扩展ID>';
    return `node native-host/install.mjs ${extId}`;
  }

  function dirNameFromPath(dirPath, fallback = '') {
    if (fallback && String(fallback).trim()) return String(fallback).trim();
    const cleaned = String(dirPath || '').trim().replace(/[\\/]+$/, '');
    if (!cleaned) return '';
    const parts = cleaned.split(/[\\/]/);
    return parts[parts.length - 1] || cleaned;
  }

  function setVaultMeta(meta) {
    state.vaultMeta = { ...Vault.defaultVaultMeta(), ...(meta || {}) };
    state.dirPath = String(state.vaultMeta.dirPath || '').trim();
    state.dirName = String(state.vaultMeta.dirName || '').trim();
    return state.vaultMeta;
  }

  function showToast(message, kind = 'default', durationMs = null) {
    if (!els.toast) return;
    if (toastTimer) {
      clearTimeout(toastTimer);
      toastTimer = null;
    }
    els.toast.textContent = message;
    els.toast.classList.remove('is-error', 'is-ok');
    if (kind === 'error') els.toast.classList.add('is-error');
    if (kind === 'ok') els.toast.classList.add('is-ok');
    els.toast.hidden = false;
    const timeout = durationMs ?? (kind === 'error' ? 4200 : 2800);
    toastTimer = setTimeout(() => {
      els.toast.hidden = true;
      toastTimer = null;
    }, timeout);
  }

  function safeHttpUrl(raw) {
    if (typeof raw !== 'string') return '';
    const trimmed = raw.trim();
    if (!trimmed) return '';
    try {
      const parsed = new URL(trimmed);
      return parsed.protocol === 'http:' || parsed.protocol === 'https:' ? parsed.href : '';
    } catch {
      return '';
    }
  }

  function formatShortDate(ts) {
    const full = Core.formatDateTime(ts);
    if (!full) return '';
    const now = new Date();
    const yearPrefix = `${String(now.getFullYear()).padStart(4, '0')}-`;
    return full.startsWith(yearPrefix) ? full.slice(5) : full.slice(0, 10);
  }

  function stageTone(stage) {
    return STAGE_TONES[stage] || 'muted';
  }

  function colorLabel(color) {
    const found = ANNOTATION_COLORS.find(item => item.key === color);
    return found ? found.label : '重点';
  }

  function parseHashRoute(hashStr = window.location.hash) {
    const raw = String(hashStr || '').trim();
    if (!raw || raw === '#') {
      return { isVault: false, jobId: null, panel: '', company: '', title: '' };
    }
    const body = raw.startsWith('#') ? raw.slice(1) : raw;
    if (body.toLowerCase() === 'vault') {
      return { isVault: true, jobId: null, panel: '', company: '', title: '' };
    }
    if (body.toLowerCase().startsWith('ai-') && !body.includes('=')) {
      return { isVault: false, jobId: null, panel: body, company: '', title: '' };
    }
    try {
      const params = new URLSearchParams(body);
      const jobId = (params.get('job') || '').trim() || null;
      const panel = (params.get('panel') || '').trim();
      const company = (params.get('company') || '').trim();
      const title = (params.get('title') || '').trim();
      return { isVault: false, jobId, panel, company, title };
    } catch {
      return { isVault: false, jobId: null, panel: '', company: '', title: '' };
    }
  }

  function isVaultHash() {
    return parseHashRoute().isVault;
  }

  function formatTimeHHmm(ts) {
    if (!Number.isFinite(ts) || ts <= 0) return '';
    const date = new Date(ts);
    if (!Number.isFinite(date.getTime())) return '';
    const pad = value => String(value).padStart(2, '0');
    return `${pad(date.getHours())}:${pad(date.getMinutes())}`;
  }

  function setHashJobId(id) {
    const nextHash = id ? `#job=${encodeURIComponent(id)}` : '';
    if (window.location.hash === nextHash) return;
    if (nextHash) {
      window.history.replaceState(null, '', nextHash);
    } else {
      window.history.replaceState(null, '', window.location.pathname + window.location.search);
    }
  }

  function resolvePanelToCopilotTab(panel) {
    const clean = String(panel || '').trim().toLowerCase();
    if (!clean.startsWith('ai-')) return '';
    if (clean === 'ai-greeting' || clean === 'ai-greetings') return 'greeting';
    if (clean === 'ai-interview') return 'interview';
    return 'match';
  }

  function applyAdhocGreetingRoute(route) {
    const hasContext = Boolean(route && (route.company || route.title));
    state.copilot.adhocGreeting = hasContext ? { company: route.company || '', title: route.title || '' } : null;
    if (getActiveRecord()) {
      applyHashPanel(route.panel || 'ai-greeting');
      setCopilotManualOpen(true);
      if (hasContext) {
        const label = [route.company, route.title].filter(Boolean).join(' · ');
        showToast(`已载入未绑定聊天会话上下文「${label}」，可点击「复制完整提示词」生成开场白提示词`, 'ok', 4800);
      }
      renderCopilotSection(getActiveRecord());
    } else if (hasContext) {
      openNewJobModal();
      if (els.newJobCompany) els.newJobCompany.value = route.company || '';
      if (els.newJobTitle) els.newJobTitle.value = route.title || '';
      showToast('当前尚无已存岗位，已预填聊天会话的公司与岗位名，保存后即可复制提示词', 'ok', 4800);
    }
  }

  function applyHashPanel(panel) {
    const tab = resolvePanelToCopilotTab(panel);
    if (!tab) return;
    if (els.aiCopilotSection) {
      els.aiCopilotSection.open = true;
    }
    setCopilotActiveTab(tab);
    requestAnimationFrame(() => {
      els.aiCopilotSection?.scrollIntoView?.({ behavior: 'smooth', block: 'start' });
    });
  }

  function rebuildSortedRecords() {
    const list = Array.from(state.recordsById.values());
    list.sort((a, b) => {
      const diff = (b.updatedAt || 0) - (a.updatedAt || 0);
      if (diff !== 0) return diff;
      return String(a.id).localeCompare(String(b.id));
    });
    state.records = list;
  }

  function getActiveRecord() {
    return state.selectedId ? state.recordsById.get(state.selectedId) || null : null;
  }

  function getDraftPatchFromEditor(fields = state.dirtyFields) {
    const patch = {};
    for (const [fieldName, getInput] of EDITOR_DRAFT_FIELDS) {
      if (!fields.has(fieldName)) continue;
      const input = getInput();
      if (input) patch[fieldName] = input.value;
    }
    return patch;
  }

  function getDraftMergedRecord(baseRecord) {
    if (!baseRecord) return null;
    if (!state.isDirty || state.dirtyFields.size === 0) {
      return Core.normalizeJobRecord(baseRecord, baseRecord.id);
    }
    return Core.normalizeJobRecord({
      ...baseRecord,
      ...getDraftPatchFromEditor(state.dirtyFields),
    }, baseRecord.id);
  }

  function setDirty(dirty) {
    state.isDirty = Boolean(dirty);
    if (!state.isDirty) {
      state.dirtyFields.clear();
    }
    els.editorSaveBtn.classList.toggle('is-dirty', state.isDirty);
    els.editorDirtyHint.hidden = !state.isDirty;
  }

  function markFieldDirty(fieldName) {
    if (fieldName) {
      state.dirtyFields.add(fieldName);
    }
    setDirty(true);
  }

  function clearSavedDirtyFields(savedValues) {
    for (const [fieldName, getInput] of EDITOR_DRAFT_FIELDS) {
      if (!Object.hasOwn(savedValues, fieldName)) continue;
      const input = getInput();
      if (!input || input.value === savedValues[fieldName]) {
        state.dirtyFields.delete(fieldName);
      }
    }
    setDirty(state.dirtyFields.size > 0);
  }

  /* ---------- Chrome Storage ---------- */

  async function loadAllJobs() {
    const all = await chrome.storage.local.get(null);
    state.recordsById.clear();
    for (const [key, value] of Object.entries(all || {})) {
      if (!key.startsWith(JOB_PREFIX)) continue;
      const fallbackId = key.slice(JOB_PREFIX.length);
      const record = Core.normalizeJobRecord(value, fallbackId);
      if (record) {
        state.recordsById.set(record.id, record);
      }
    }
    rebuildSortedRecords();
  }

  async function saveJobRecord(record, options = {}) {
    if (!isVaultReady(state.vaultMeta)) {
      showToast('请先完成本机桥接与目录绑定后再保存数据', 'error');
      return null;
    }
    const normalized = Core.normalizeJobRecord(record, record?.id);
    if (!normalized) return null;

    const createIfMissing = Boolean(options.createIfMissing);
    const { ai: _omitAi, ...basePatch } = normalized;
    const hasSetAiSlot = Boolean(options.setAiSlot && typeof options.setAiSlot === 'object');
    const patch = options.patch && typeof options.patch === 'object'
      ? options.patch
      : (hasSetAiSlot ? null : basePatch);
    const message = {
      type: 'job:mutate',
      jobId: normalized.id,
      createIfMissing,
      ...(patch ? { patch } : {}),
      ...(hasSetAiSlot ? { setAiSlot: options.setAiSlot } : {}),
    };

    if (typeof chrome.runtime?.sendMessage !== 'function') {
      const existing = state.recordsById.get(normalized.id);
      if (!createIfMissing && !existing) {
        return null;
      }
      const aiUpdate = hasSetAiSlot && Core.TASK_TO_AI_KEY[options.setAiSlot.task]
        ? { ai: { ...(existing?.ai || {}), [Core.TASK_TO_AI_KEY[options.setAiSlot.task]]: options.setAiSlot.value } }
        : {};
      const fallbackRecord = Core.normalizeJobRecord({
        ...(existing || {}),
        ...(patch || {}),
        ...aiUpdate,
        id: normalized.id,
      }, normalized.id) || normalized;
      await chrome.storage.local.set({ [`${JOB_PREFIX}${fallbackRecord.id}`]: fallbackRecord });
      state.recordsById.set(fallbackRecord.id, fallbackRecord);
      rebuildSortedRecords();
      return fallbackRecord;
    }

    const res = await sendMessageWithTimeout(message, 10000);
    if (!res?.ok) {
      showToast(res?.message || res?.error || '保存岗位档案失败，请稍后重试', 'error');
      return null;
    }
    if (!createIfMissing && (res.skipped || res.deleted || res.record === null)) {
      state.recordsById.delete(normalized.id);
      rebuildSortedRecords();
      return null;
    }

    const existing = state.recordsById.get(normalized.id);
    const aiUpdate = hasSetAiSlot && Core.TASK_TO_AI_KEY[options.setAiSlot.task]
      ? { ai: { ...(existing?.ai || {}), [Core.TASK_TO_AI_KEY[options.setAiSlot.task]]: options.setAiSlot.value } }
      : {};
    const saved = Core.normalizeJobRecord(
      res.record || res.job || {
        ...(existing || {}),
        ...(patch || {}),
        ...aiUpdate,
        id: normalized.id,
      },
      normalized.id
    ) || normalized;
    state.recordsById.set(saved.id, saved);
    rebuildSortedRecords();
    return saved;
  }

  async function removeJobRecord(id) {
    if (!id) return false;
    if (!isVaultReady(state.vaultMeta)) {
      showToast('请先完成本机桥接与目录绑定后再修改数据', 'error');
      return false;
    }

    if (typeof chrome.runtime?.sendMessage !== 'function') {
      await chrome.storage.local.remove(`${JOB_PREFIX}${id}`);
      state.recordsById.delete(id);
      rebuildSortedRecords();
      return true;
    }

    const res = await sendMessageWithTimeout({ type: 'job:delete', jobId: id }, 10000);
    if (!res?.ok) {
      showToast(res?.message || res?.error || '删除岗位档案失败，请稍后重试', 'error');
      return false;
    }
    state.recordsById.delete(id);
    rebuildSortedRecords();
    return true;
  }

  /* ---------- Local Vault (Native Host via background.js) & Restore Flow ---------- */

  function sendMessageWithTimeout(payload, timeoutMs = 2000) {
    if (!chrome.runtime?.sendMessage) return Promise.resolve(null);
    return Promise.race([
      chrome.runtime.sendMessage(payload).catch(() => null),
      new Promise(resolve => setTimeout(() => resolve(null), timeoutMs)),
    ]);
  }

  async function sendVaultPausedMessage(paused, timeoutMs = 5000) {
    if (!chrome.runtime?.sendMessage) return { ok: true };
    return sendMessageWithTimeout({ type: 'vault:setPaused', paused: Boolean(paused) }, timeoutMs);
  }

  async function setBackgroundSyncPaused(paused) {
    if (!paused) {
      setVaultMeta(await Vault.patchVaultMeta(chrome.storage.local, { syncPaused: false, syncPausedAt: 0 }));
      await sendVaultPausedMessage(false, 2000);
      return true;
    }
    setVaultMeta(await Vault.patchVaultMeta(chrome.storage.local, {
      syncPaused: true,
      syncPausedAt: Date.now(),
    }));
    const ack = await sendVaultPausedMessage(true, 5000);
    if (!ack?.ok) {
      setVaultMeta(await Vault.patchVaultMeta(chrome.storage.local, { syncPaused: false, syncPausedAt: 0 }));
      await sendVaultPausedMessage(false, 2000);
      return false;
    }
    return true;
  }

  function showRestoreUndoBanner(message) {
    els.restoreUndoText.textContent = message;
    els.restoreUndoBanner.hidden = false;
  }

  function hideRestoreUndoBanner() {
    els.restoreUndoBanner.hidden = true;
    els.restoreUndoText.textContent = '';
  }

  async function reloadDashboardFromStorage() {
    await Promise.all([
      loadAllJobs(),
      loadCopilotResumesAndSettingsFromStorage(),
    ]);
    if (!state.copilot.bridgeAvailable && isVaultReady(state.vaultMeta)) {
      detectCopilotAgents(false).catch(() => {});
    }
    setDirty(false);
    if (state.selectedId && !state.recordsById.has(state.selectedId)) {
      state.selectedId = null;
    }
    if (!state.selectedId && state.records.length > 0) {
      state.selectedId = state.records[0].id;
    }
    if (!isVaultHash()) {
      setHashJobId(state.selectedId);
    }
    renderHeaderCount();
    renderFunnelStrip();
    renderRecordsList();
    renderEditor(getActiveRecord());
  }

  function openVaultMenu() {
    if (!els.vaultMenu || !els.dirStatus) return;
    els.vaultMenu.hidden = false;
    els.dirStatus.setAttribute('aria-expanded', 'true');
  }

  function closeVaultMenu() {
    if (!els.vaultMenu || !els.dirStatus) return;
    els.vaultMenu.hidden = true;
    els.dirStatus.setAttribute('aria-expanded', 'false');
  }

  function toggleVaultMenu() {
    if (!els.vaultMenu) return;
    if (els.vaultMenu.hidden) {
      openVaultMenu();
    } else {
      closeVaultMenu();
    }
  }

  function setVaultMenuStatus(text, tone = '') {
    if (!els.vaultMenuStatus) return;
    els.vaultMenuStatus.textContent = text;
    if (tone) {
      els.vaultMenuStatus.dataset.tone = tone;
    } else {
      delete els.vaultMenuStatus.dataset.tone;
    }
  }

  function isVaultReady(meta) {
    return Boolean(
      meta &&
      meta.permissionState === 'granted' &&
      String(meta.dirPath || '').trim() &&
      String(meta.dirName || '').trim()
    );
  }

  function renderVaultGate() {
    if (!state.vaultResolved || !els.vaultGate) return;

    const meta = state.vaultMeta || Vault.defaultVaultMeta();

    if (isVaultReady(meta)) {
      document.body.dataset.vaultGate = 'ready';
      els.vaultGate.hidden = true;
      delete els.vaultGate.dataset.gateState;
      return;
    }

    const dirName = state.dirName || dirNameFromPath(state.dirPath);
    const perm = meta.permissionState || 'bridge_missing';

    document.body.dataset.vaultGate = 'gated';
    els.vaultGate.hidden = false;
    closeVaultMenu();
    if (els.newJobModal && !els.newJobModal.hidden) {
      els.newJobModal.hidden = true;
    }
    if (els.editorDeleteConfirm && !els.editorDeleteConfirm.hidden) {
      els.editorDeleteConfirm.hidden = true;
    }

    els.vaultGatePrimaryBtn.disabled = false;

    if (perm === 'bridge_missing') {
      els.vaultGate.dataset.gateState = 'bridge_missing';
      els.vaultGateBadge.textContent = '第 1 步 · 安装本机桥接';
      els.vaultGateTitle.textContent = '先连接本机存储桥接，关闭页面不断开';
      els.vaultGateDesc.textContent =
        '由于浏览器关闭扩展页后会收回文件夹权限，新岗通过本机按需桥接（写完即退、零后台常驻）实现持续自动落盘。请在终端运行下方命令一次，然后点击重新检测。';
      els.vaultGateExtId.textContent = getExtensionId() || '<扩展ID>';
      els.vaultGateInstallCmd.textContent = getInstallCommand();
      els.vaultGateInstallBox.hidden = false;
      els.vaultGatePathBox.hidden = true;
      els.vaultGatePrimaryBtn.textContent = '我已安装，重新检测';
      els.vaultGateSecondaryBtn.hidden = true;
      els.vaultGateHint.textContent =
        '需先在项目目录终端执行上述安装命令（macOS / Linux，需本机已安装 Node.js）；重装或更换扩展 ID 时重新执行一次即可。';
      return;
    }

    if (perm === 'conflict_empty_local') {
      els.vaultGate.dataset.gateState = 'conflict_empty_local';
      els.vaultGateBadge.textContent = '发现已有金库备份';
      els.vaultGateTitle.textContent = '本地目录已有新岗数据';
      els.vaultGateDesc.textContent =
        '检测到本机数据为空但目录已有完整金库快照，已暂停自动写入以防覆盖。';
      els.vaultGateInstallBox.hidden = true;
      els.vaultGatePathBox.hidden = true;
      els.vaultGatePrimaryBtn.textContent = '检测并恢复目录数据';
      els.vaultGateSecondaryBtn.textContent = '更换其他目录';
      els.vaultGateSecondaryBtn.hidden = false;
      els.vaultGateHint.textContent = dirName
        ? `当前绑定目录：「${dirName}」。恢复前会自动校验目录快照并保留回滚能力，不会覆盖目录已有数据。`
        : '恢复前会自动校验目录快照并保留回滚能力，不会覆盖目录已有数据。';
      return;
    }

    if (perm === 'missing_dir' || perm === 'io_error') {
      els.vaultGate.dataset.gateState = 'error';
      els.vaultGateBadge.textContent = '目录不可访问';
      els.vaultGateTitle.textContent = '本地数据目录已移动或不可访问';
      els.vaultGateDesc.textContent = meta.lastError || '原目录无法访问，请重新选择数据目录。';
      els.vaultGateInstallBox.hidden = true;
      els.vaultGatePathBox.hidden = false;
      els.vaultGatePrimaryBtn.textContent = '重新选择数据目录';
      els.vaultGateSecondaryBtn.hidden = true;
      els.vaultGateHint.textContent =
        '如果原目录仅被移动了位置，重新选中或粘贴新路径即可自动恢复全部历史数据。';
      return;
    }

    els.vaultGate.dataset.gateState = 'unbound';
    els.vaultGateBadge.textContent = '第 2 步 · 绑定数据目录';
    els.vaultGateTitle.textContent = '选择本地数据目录，开启自动落盘';
    els.vaultGateDesc.textContent =
      '选定本机文件夹后，所有筛岗配置、岗位档案、JD 批注与全量简历历史都会自动落盘；换机或重装时重新选择同一目录即可自动恢复。';
    els.vaultGateInstallBox.hidden = true;
    els.vaultGatePathBox.hidden = false;
    els.vaultGatePrimaryBtn.textContent = '选择本地数据目录';
    els.vaultGateSecondaryBtn.hidden = true;
    els.vaultGateHint.textContent =
      '点击上方按钮将唤起系统文件夹选择器；也可直接在下方粘贴本机绝对路径（支持 ~/ 开头）。';
  }

  function renderDirStatus() {
    renderVaultGate();

    const meta = state.vaultMeta || Vault.defaultVaultMeta();
    const hasDir = Boolean(state.dirPath);
    const dirName = state.dirName || dirNameFromPath(state.dirPath);
    const perm = meta.permissionState || 'bridge_missing';

    els.dirStatus.classList.remove('is-bound', 'is-dirty', 'is-warn', 'is-error');
    els.reauthDirBtn.hidden = true;
    els.reauthDirBtn.textContent = '检查并恢复';
    els.vaultSnapshotsBtn.hidden = !hasDir || perm === 'bridge_missing' || perm === 'unbound' || perm === 'missing_dir';

    if (perm === 'bridge_missing') {
      els.dirStatus.classList.add('is-error');
      els.dirStatusText.textContent = '未连接本机桥接';
      els.dirStatus.title = meta.lastError || '尚未连接本机存储桥接，请先完成第 1 步安装';
      setVaultMenuStatus(meta.lastError || '本机存储桥接未连接', 'error');
      els.vaultSnapshotsBtn.hidden = true;
      return;
    }

    if (perm === 'unbound' || !hasDir) {
      els.dirStatusText.textContent = '未绑定目录';
      els.dirStatus.title = '尚未绑定本地数据目录，点击打开金库与导出菜单';
      setVaultMenuStatus('尚未绑定本地目录');
      els.vaultSnapshotsBtn.hidden = true;
      return;
    }

    if (perm === 'conflict_empty_local') {
      els.dirStatus.classList.add('is-warn');
      els.dirStatusText.textContent = dirName ? `${dirName} · 待恢复` : '目录有备份 · 待恢复';
      els.dirStatus.title = dirName
        ? `本机暂无用户数据，但目录「${dirName}」存有备份；自动落盘已暂停以防覆盖，请点击恢复`
        : '本机暂无用户数据，但目录存有备份；自动落盘已暂停以防覆盖，请点击恢复';
      setVaultMenuStatus(
        dirName ? `「${dirName}」存在已有备份 · 自动写入已暂停` : '本地目录存在已有备份 · 自动写入已暂停',
        'warn'
      );
      els.reauthDirBtn.textContent = '检查并恢复';
      els.reauthDirBtn.hidden = !hasDir;
      return;
    }

    if (perm === 'missing_dir') {
      els.dirStatus.classList.add('is-error');
      els.dirStatusText.textContent = dirName ? `${dirName} · 目录失效` : '目录已失效';
      els.dirStatus.title = meta.lastError || '原绑定目录已移动或不可访问，请重新选择数据目录';
      setVaultMenuStatus(
        dirName
          ? `「${dirName}」不可访问：${meta.lastError || '目录已移动或删除'}`
          : (meta.lastError || '原绑定目录已移动或删除'),
        'error'
      );
      els.vaultSnapshotsBtn.hidden = true;
      return;
    }

    if (perm === 'io_error') {
      els.dirStatus.classList.add('is-error');
      els.dirStatusText.textContent = dirName ? `${dirName} · 落盘异常` : '目录落盘异常';
      els.dirStatus.title = meta.lastError
        ? `自动落盘出错：${meta.lastError}`
        : '写入本地目录失败，可点击「立即同步一次」重试';
      setVaultMenuStatus(
        meta.lastError
          ? `「${dirName || '本地目录'}」异常：${meta.lastError}`
          : `「${dirName || '本地目录'}」写入失败，可立即同步重试`,
        'error'
      );
      return;
    }

    if (meta.dirty) {
      els.dirStatus.classList.add('is-dirty');
      els.dirStatusText.textContent = dirName ? `${dirName} · 待同步` : '有未落盘变更';
      els.dirStatus.title = `目录「${state.dirPath || dirName}」有未落盘变更，后台即将自动同步，也可点击立即同步`;
      const lastFull = meta.lastSyncedAt ? Core.formatDateTime(meta.lastSyncedAt) : '';
      setVaultMenuStatus(
        dirName
          ? (lastFull ? `「${dirName}」待同步 · 上次 ${lastFull}` : `「${dirName}」有未落盘变更`)
          : (lastFull ? `待同步 · 上次 ${lastFull}` : '有未落盘变更')
      );
      return;
    }

    els.dirStatus.classList.add('is-bound');
    const hhmm = formatTimeHHmm(meta.lastSyncedAt);
    if (hhmm) {
      const fullTime = Core.formatDateTime(meta.lastSyncedAt);
      els.dirStatusText.textContent = dirName ? `${dirName} · ${hhmm}` : `已同步 · ${hhmm}`;
      els.dirStatus.title = `已自动落盘到「${state.dirPath || dirName}」（最近同步：${fullTime}）`;
      setVaultMenuStatus(dirName ? `「${dirName}」· ${fullTime}` : `最近同步 · ${fullTime}`);
    } else {
      els.dirStatusText.textContent = dirName ? `${dirName} · 自动落盘` : '自动落盘中';
      els.dirStatus.title = `已绑定本地数据目录「${state.dirPath || dirName}」`;
      setVaultMenuStatus(dirName ? `「${dirName}」· 自动落盘中` : '自动落盘中');
    }
  }

  function handleVaultHashFocus() {
    if (!isVaultHash()) return;
    window.scrollTo({ top: 0, behavior: 'smooth' });
    if (!isVaultReady(state.vaultMeta)) {
      setTimeout(() => {
        if (els.vaultGatePrimaryBtn && !els.vaultGatePrimaryBtn.disabled) {
          els.vaultGatePrimaryBtn.focus();
        }
      }, 60);
      return;
    }
    if (els.dirStatus) {
      els.dirStatus.classList.remove('is-vault-highlight');
      void els.dirStatus.offsetWidth;
      els.dirStatus.classList.add('is-vault-highlight');
      if (vaultPulseTimer) clearTimeout(vaultPulseTimer);
      vaultPulseTimer = setTimeout(() => {
        els.dirStatus.classList.remove('is-vault-highlight');
        vaultPulseTimer = null;
      }, 1700);
      setTimeout(() => {
        els.dirStatus.focus();
      }, 60);
    }
  }

  function mapNativeErrorToPermissionState(res) {
    const code = res?.state || res?.code || '';
    if (code === 'bridge_missing') return 'bridge_missing';
    if (code === 'missing_dir' || code === 'not_writable') return 'missing_dir';
    if (code === 'conflict_empty_local' || code === 'vault_mismatch') return 'conflict_empty_local';
    return 'io_error';
  }

  async function handleNativeVaultError(res, fallbackMsg, { updateMeta = true } = {}) {
    if (res?.code === 'cancelled') return;
    const msg = res?.message || res?.error || (res === null ? '本机桥接响应超时，请确认桥接状态后重试' : fallbackMsg);
    const nextState = mapNativeErrorToPermissionState(res);

    if (updateMeta) {
      if (nextState === 'bridge_missing') {
        setVaultMeta(await Vault.patchVaultMeta(chrome.storage.local, {
          permissionState: 'bridge_missing',
          bridgeAvailable: false,
          bridgeVersion: '',
          lastError: msg,
        }));
      } else if (nextState === 'missing_dir') {
        setVaultMeta(await Vault.patchVaultMeta(chrome.storage.local, {
          permissionState: 'missing_dir',
          lastError: msg,
        }));
      } else if (nextState === 'conflict_empty_local') {
        setVaultMeta(await Vault.patchVaultMeta(chrome.storage.local, {
          permissionState: 'conflict_empty_local',
          lastError: msg,
        }));
      } else if (state.dirPath) {
        setVaultMeta(await Vault.patchVaultMeta(chrome.storage.local, {
          permissionState: 'io_error',
          lastError: msg,
        }));
      }
      renderDirStatus();
    }

    showToast(msg === fallbackMsg ? msg : `${fallbackMsg}：${msg}`, 'error', 4600);
  }

  async function flushDraftIfDirty() {
    if (state.isDirty && getActiveRecord()) {
      await persistActiveEditorEdits(true);
    }
  }

  async function writeVaultAndFinalizeMeta(dirPath, options = {}) {
    const msg = {
      type: 'vault:writeDir',
      dirPath,
      forceDailySnapshot: Boolean(options.forceDailySnapshot),
    };
    if (typeof options.expectedVaultId === 'string') {
      msg.expectedVaultId = options.expectedVaultId;
    }
    const res = await sendMessageWithTimeout(msg, 25000);
    if (!res?.ok) {
      const err = new Error(res?.message || res?.error || '写入本地金库失败');
      err.vaultResponse = res;
      throw err;
    }
    if (res.meta && typeof res.meta === 'object') {
      setVaultMeta(res.meta);
    } else {
      setVaultMeta(await Vault.readVaultMeta(chrome.storage.local));
    }
    return { writeRes: res };
  }

  async function writePreRestoreToDir(dirPath, allStorage) {
    if (!dirPath) {
      const err = new Error('未指定本地目录');
      err.vaultResponse = { ok: false, code: 'missing_dir', message: '未指定本地目录' };
      throw err;
    }
    const res = await sendMessageWithTimeout(
      { type: 'vault:writePreRestore', dirPath, allStorage },
      20000
    );
    if (!res?.ok) {
      const err = new Error(res?.message || res?.error || '保存恢复前备份快照失败');
      err.vaultResponse = res;
      throw err;
    }
    return res;
  }

  async function syncToLocalFolder() {
    if (state.syncing) return;

    if (state.vaultMeta?.permissionState === 'bridge_missing') {
      showToast('尚未连接本机存储桥接，请先完成第 1 步安装', 'error');
      renderDirStatus();
      return;
    }

    if (!state.dirPath) {
      await handlePickDirectoryFlow();
      return;
    }

    if (state.vaultMeta?.permissionState === 'conflict_empty_local') {
      await inspectAndBindDirectory(state.dirPath, { fromEmptyLocalConflict: true });
      return;
    }

    state.syncing = true;
    els.syncDirBtn.disabled = true;
    els.syncDirBtn.textContent = '同步中…';

    try {
      await flushDraftIfDirty();
      const res = await sendMessageWithTimeout({ type: 'vault:syncNow' }, 25000);
      setVaultMeta(await Vault.readVaultMeta(chrome.storage.local));
      renderDirStatus();

      if (!res?.ok) {
        if (res?.state === 'conflict_empty_local') {
          showToast('检测到目录存在未合并的金库备份，已暂停覆盖，请确认恢复', 'error', 4600);
          return;
        }
        if (res?.skipped) {
          showToast('当前暂停同步中，请先完成弹窗确认后再试', 'error');
          return;
        }
        await handleNativeVaultError(res, '同步失败', { updateMeta: false });
        return;
      }

      const jobsCount = res.counts?.jobs ?? state.records.length;
      const resumeCount = res.counts?.resumeHistory ?? 0;
      const dirLabel = state.dirName || dirNameFromPath(state.dirPath) || '本地目录';
      showToast(
        `已同步全量数据到「${dirLabel}」（${jobsCount} 条岗位、${resumeCount} 条简历历史及全部配置）`,
        'ok',
        3600
      );
    } catch (err) {
      showToast(`同步失败：${err?.message || '未知错误'}`, 'error');
    } finally {
      state.syncing = false;
      els.syncDirBtn.disabled = false;
      els.syncDirBtn.textContent = '立即同步一次';
    }
  }

  /* ---------- Vault Restore Diff Modal ---------- */

  function createDiffCountCard(title, subtitle, counts, isIncoming = false) {
    const card = document.createElement('div');
    card.className = `vault-diff-card${isIncoming ? ' is-incoming' : ''}`;

    const head = document.createElement('div');
    head.className = 'vault-diff-card-head';

    const titleEl = document.createElement('span');
    titleEl.className = 'vault-diff-card-title';
    titleEl.textContent = title;
    head.appendChild(titleEl);

    if (subtitle) {
      const subEl = document.createElement('span');
      subEl.className = 'vault-diff-card-sub';
      subEl.textContent = subtitle;
      head.appendChild(subEl);
    }
    card.appendChild(head);

    const grid = document.createElement('div');
    grid.className = 'vault-diff-metrics';
    const rows = [
      ['岗位档案', `${counts?.jobs ?? 0} 条`],
      ['简历历史', `${counts?.resumeHistory ?? 0} 条`],
      ['筛选配置', `${counts?.settings ?? 0} 项`],
      ['已看 / 隐藏', `${counts?.seen ?? 0} / ${counts?.hidden ?? 0}`],
    ];
    for (const [label, value] of rows) {
      const row = document.createElement('div');
      row.className = 'vault-diff-metric';
      const labelEl = document.createElement('span');
      labelEl.className = 'vault-diff-metric-label';
      labelEl.textContent = label;
      const valueEl = document.createElement('span');
      valueEl.className = 'vault-diff-metric-value';
      valueEl.textContent = value;
      row.append(labelEl, valueEl);
      grid.appendChild(row);
    }
    card.appendChild(grid);
    return card;
  }

  function createDeltaChip(text, tone = '') {
    const chip = document.createElement('span');
    chip.className = `vault-delta-chip${tone ? ` is-${tone}` : ''}`;
    chip.textContent = text;
    return chip;
  }

  function renderVaultRestoreDiff(pending) {
    const { diff, source, sourceLabel, incomingExportedAt } = pending;
    const incomingTitle = source === 'json'
      ? '待导入 JSON 备份'
      : (source === 'snapshot' ? '选中的历史快照' : '目录金库快照');
    const incomingTime = incomingExportedAt ? Core.formatDateTime(incomingExportedAt) : sourceLabel;

    const frag = document.createDocumentFragment();
    frag.appendChild(createDiffCountCard('当前本机数据', '浏览器本地', diff.localCounts, false));
    frag.appendChild(createDiffCountCard(incomingTitle, incomingTime, diff.incomingCounts, true));

    const summaryCard = document.createElement('div');
    summaryCard.className = 'vault-diff-card is-full';

    const head = document.createElement('div');
    head.className = 'vault-diff-card-head';
    const titleEl = document.createElement('span');
    titleEl.className = 'vault-diff-card-title';
    titleEl.textContent = '差异明细与合并预览';
    head.appendChild(titleEl);
    summaryCard.appendChild(head);

    const chips = document.createElement('div');
    chips.className = 'vault-diff-chips';
    chips.appendChild(createDeltaChip(`新增岗位 +${diff.jobs.added}`, diff.jobs.added > 0 ? 'added' : ''));
    chips.appendChild(createDeltaChip(`更新岗位 ${diff.jobs.updated}`, diff.jobs.updated > 0 ? 'info' : ''));
    if (diff.jobs.localNewer > 0) {
      chips.appendChild(createDeltaChip(`本机较新（冲突）${diff.jobs.localNewer}`, 'warn'));
    }
    if (diff.jobs.removedOnReplace > 0) {
      chips.appendChild(createDeltaChip(`覆盖本机将移除独有岗位 ${diff.jobs.removedOnReplace}`, 'danger'));
    }
    chips.appendChild(
      createDeltaChip(`新增简历历史 +${diff.resumeHistory.added}`, diff.resumeHistory.added > 0 ? 'added' : '')
    );
    if (diff.seenAdded > 0 || diff.hiddenAdded > 0) {
      chips.appendChild(createDeltaChip(`新增已看/隐藏 +${diff.seenAdded} / +${diff.hiddenAdded}`, 'info'));
    }
    chips.appendChild(
      createDeltaChip(`配置差异 ${diff.settingsChanged} 项`, diff.settingsChanged > 0 ? 'warn' : '')
    );
    summaryCard.appendChild(chips);

    const note = document.createElement('p');
    note.className = 'vault-diff-note';
    note.textContent =
      '智能合并会保留双端全部岗位与简历历史；同岗位以更新时间较新者为主体，并自动去重合并 JD 批注与流程时间线。';
    summaryCard.appendChild(note);

    frag.appendChild(summaryCard);
    els.vaultRestoreDiff.replaceChildren(frag);
  }

  function setVaultRestoreModalBusy(busy) {
    els.vaultRestoreMergeBtn.disabled = busy;
    els.vaultRestoreReplaceBtn.disabled = busy;
    els.vaultRestoreOverwriteDirBtn.disabled = busy;
    els.vaultRestoreCancelBtn.disabled = busy;
    els.vaultRestoreCloseBtn.disabled = busy;
  }

  function openVaultRestoreModal(pending) {
    state.pendingRestore = pending;
    const isJson = pending.source === 'json';
    const isSnapshot = pending.source === 'snapshot';

    if (isJson) {
      els.vaultRestoreTitle.textContent = '导入 JSON 备份前确认';
      els.vaultRestoreSummary.textContent =
        `备份文件「${pending.sourceLabel}」与本机现有数据存在重叠。请选择合并或覆盖方式（操作后支持顶部一键撤销）：`;
      els.vaultRestoreMergeBtn.hidden = false;
      els.vaultRestoreMergeBtn.textContent = state.dirPath ? '智能合并并同步目录（推荐）' : '智能合并（推荐）';
      els.vaultRestoreReplaceBtn.textContent = '以备份覆盖本机';
      els.vaultRestoreOverwriteDirBtn.hidden = true;
    } else if (isSnapshot) {
      els.vaultRestoreTitle.textContent = '从历史快照恢复前确认';
      els.vaultRestoreSummary.textContent =
        `即将从历史快照「${pending.sourceLabel}」恢复数据。本机当前已有数据，恢复前会自动保存回滚点并支持一键撤销：`;
      els.vaultRestoreMergeBtn.hidden = false;
      els.vaultRestoreMergeBtn.textContent = '智能合并并开启自动落盘（推荐）';
      els.vaultRestoreReplaceBtn.textContent = '以目录覆盖本机';
      els.vaultRestoreOverwriteDirBtn.hidden = true;
    } else if (pending.emptyLocalConflict) {
      els.vaultRestoreTitle.textContent = '本机为空，但目录已有金库备份';
      els.vaultRestoreSummary.textContent =
        `目录「${pending.sourceLabel}」中存有历史备份，而当前浏览器没有用户数据。可直接从目录恢复，或在备份原快照后保留当前空状态：`;
      els.vaultRestoreMergeBtn.hidden = true;
      els.vaultRestoreReplaceBtn.textContent = '从目录恢复全部数据（推荐）';
      els.vaultRestoreOverwriteDirBtn.textContent = '保留当前空状态并清空目录（先备份原快照）';
      els.vaultRestoreOverwriteDirBtn.hidden = false;
    } else {
      els.vaultRestoreTitle.textContent = '检测到已有本地数据金库';
      els.vaultRestoreSummary.textContent =
        `目录「${pending.sourceLabel}」已存有历史数据，且当前浏览器本地也有数据。请选择如何处理（恢复前会自动留存回滚点）：`;
      els.vaultRestoreMergeBtn.hidden = false;
      els.vaultRestoreMergeBtn.textContent = '智能合并并开启自动落盘（推荐）';
      els.vaultRestoreReplaceBtn.textContent = '以目录覆盖本机';
      els.vaultRestoreOverwriteDirBtn.textContent = '以本机覆盖目录';
      els.vaultRestoreOverwriteDirBtn.hidden = false;
    }

    renderVaultRestoreDiff(pending);
    setVaultRestoreModalBusy(false);
    els.vaultRestoreModal.hidden = false;
    setTimeout(() => (els.vaultRestoreMergeBtn.hidden ? els.vaultRestoreReplaceBtn : els.vaultRestoreMergeBtn).focus(), 0);
  }

  function closeVaultRestoreModal() {
    els.vaultRestoreModal.hidden = true;
    state.pendingRestore = null;
    setVaultRestoreModalBusy(false);
  }

  async function handleCancelVaultRestore() {
    const pending = state.pendingRestore;
    closeVaultRestoreModal();
    if (pending?.pauseOnCancel) {
      await setBackgroundSyncPaused(false);
    }
  }

  async function executeVaultRestoreChoice(action) {
    const pending = state.pendingRestore;
    if (!pending) return;

    setVaultRestoreModalBusy(true);
    const extensionVersion = getExtensionVersion();

    try {
      await flushDraftIfDirty();
      const localAll = await chrome.storage.local.get(null);

      if (action === 'overwrite_dir') {
        if (!pending.dirPath) return;
        const preRestoreSource = pending.incomingData || localAll;
        await writePreRestoreToDir(pending.dirPath, preRestoreSource);
        const overwriteExpectedVaultId = typeof pending.expectedVaultId === 'string'
          ? pending.expectedVaultId
          : (pending.dirPath === state.dirPath ? (state.vaultMeta?.vaultId || '') : '');
        await writeVaultAndFinalizeMeta(pending.dirPath, { expectedVaultId: overwriteExpectedVaultId });
        closeVaultRestoreModal();
        renderDirStatus();
        const dirLabel = dirNameFromPath(pending.dirPath, pending.dirName);
        showToast(`已以本机数据覆盖「${dirLabel}」（原目录快照已备份至 snapshots）`, 'ok', 4200);
        return;
      }

      const mode = action === 'merge' ? 'merge' : 'replace';
      const prevDirPath = state.dirPath;
      const prevBinding = {
        dirPath: state.vaultMeta?.dirPath || '',
        dirName: state.vaultMeta?.dirName || '',
        vaultId: state.vaultMeta?.vaultId || '',
        vaultInitialized: Boolean(state.vaultMeta?.vaultInitialized),
      };
      const isCrossDirSwitch = Boolean(pending.dirPath && prevDirPath && pending.dirPath !== prevDirPath);

      // Always write a pre-restore snapshot of local state before applying restore when directory is available.
      // When switching from dir A to dir B with 'replace', save dir A's local data in dir A instead of polluting dir B.
      let writtenPreRestoreDir = '';
      if (mode === 'replace' && isCrossDirSwitch) {
        if (isVaultReady(state.vaultMeta)) {
          await writePreRestoreToDir(prevDirPath, localAll);
          writtenPreRestoreDir = prevDirPath;
        } else {
          try {
            await writePreRestoreToDir(prevDirPath, localAll);
            writtenPreRestoreDir = prevDirPath;
          } catch {
            // Previous directory is already inaccessible; avoid polluting the new directory with old data
          }
        }
      } else {
        const preRestoreDirPath = pending.dirPath || (isVaultReady(state.vaultMeta) ? state.dirPath : '');
        if (preRestoreDirPath) {
          await writePreRestoreToDir(preRestoreDirPath, localAll);
          writtenPreRestoreDir = preRestoreDirPath;
        }
      }

      // Re-read local storage right after pre-restore snapshot; if backup keys changed during the disk write,
      // refresh the pre-restore snapshot from freshLocalAll so replace mode never drops unsnapshotted records.
      const freshLocalAll = await chrome.storage.local.get(null);
      if (writtenPreRestoreDir) {
        const beforeBackupJson = JSON.stringify(Core.exportBackupPayload(localAll, { includeResumeHistory: true }).data);
        const freshBackupJson = JSON.stringify(Core.exportBackupPayload(freshLocalAll, { includeResumeHistory: true }).data);
        if (beforeBackupJson !== freshBackupJson) {
          await writePreRestoreToDir(writtenPreRestoreDir, freshLocalAll);
        }
      }

      // Pre-bind the target directory path with vaultInitialized: false before mutating local data when switching directories,
      // and roll back the binding metadata if local restore fails before storage commits.
      if (isCrossDirSwitch) {
        const targetDirName = dirNameFromPath(pending.dirPath, pending.dirName);
        setVaultMeta(await Vault.patchVaultMeta(chrome.storage.local, {
          dirPath: pending.dirPath,
          dirName: targetDirName,
          vaultId: '',
          vaultInitialized: false,
          dirty: true,
          syncPaused: true,
          syncPausedAt: Date.now(),
        }));
      }

      let restoreRes;
      try {
        restoreRes = await Vault.applyRestoreToStorage(
          chrome.storage.local,
          freshLocalAll,
          pending.incomingData,
          mode,
          {
            extensionVersion,
            incomingExportedAt: pending.incomingExportedAt ?? Date.now(),
            localUpdatedAt: state.vaultMeta?.lastChangeAt || 0,
          }
        );
      } catch (restoreErr) {
        if (isCrossDirSwitch) {
          setVaultMeta(await Vault.patchVaultMeta(chrome.storage.local, {
            dirPath: prevBinding.dirPath,
            dirName: prevBinding.dirName,
            vaultId: prevBinding.vaultId,
            vaultInitialized: prevBinding.vaultInitialized,
          }));
        }
        throw restoreErr;
      }

      // Immediately commit local restore state, close modal (preventing double-click), reload UI, and show undo banner
      state.lastRollbackPayload = isCrossDirSwitch
        ? { ...restoreRes.rollbackPayload, previousDirPath: prevDirPath, previousVaultId: prevBinding.vaultId }
        : restoreRes.rollbackPayload;
      closeVaultRestoreModal();
      await reloadDashboardFromStorage();

      const actionLabel = mode === 'merge' ? '智能合并' : '覆盖恢复';
      const totalJobs = state.records.length;
      const resumeCount = (await chrome.storage.local.get(Core.RESUME_HISTORY_KEY))[Core.RESUME_HISTORY_KEY]?.length ?? 0;
      const bannerText =
        `已完成「${pending.sourceLabel}」${actionLabel}（当前共 ${totalJobs} 条岗位、${resumeCount} 条简历历史）。如不符合预期，可一键撤销。`;
      showRestoreUndoBanner(bannerText);

      // Separate try/catch for directory binding & disk sync via Native Host
      const targetDirPath = pending.dirPath || state.dirPath;
      const targetExpectedVaultId = typeof pending.expectedVaultId === 'string'
        ? pending.expectedVaultId
        : (targetDirPath === prevBinding.dirPath ? prevBinding.vaultId : '');
      if (targetDirPath) {
        try {
          await writeVaultAndFinalizeMeta(targetDirPath, { expectedVaultId: targetExpectedVaultId });
          renderDirStatus();
          showToast(`已完成${actionLabel}，自动落盘已保持同步`, 'ok', 3800);
        } catch (syncErr) {
          const nextState = mapNativeErrorToPermissionState(syncErr?.vaultResponse);
          const resolvedName = dirNameFromPath(targetDirPath, pending.dirName || state.dirName);
          setVaultMeta(await Vault.patchVaultMeta(chrome.storage.local, {
            dirty: true,
            syncPaused: false,
            syncPausedAt: 0,
            permissionState: nextState,
            dirPath: targetDirPath,
            dirName: resolvedName,
            lastError: syncErr?.message || '目录同步失败',
            ...(nextState === 'bridge_missing' ? { bridgeAvailable: false, bridgeVersion: '' } : {}),
          }));
          await sendVaultPausedMessage(false);
          renderDirStatus();
          showToast('本地数据已恢复，但本地目录同步失败，请稍后重试同步', 'error', 4800);
        }
        return;
      }

      if (pending.pauseOnCancel || state.vaultMeta?.syncPaused) {
        await setBackgroundSyncPaused(false);
      }
      renderDirStatus();
      showToast(`已完成${actionLabel}，本地数据已更新`, 'ok', 3800);
    } catch (err) {
      setVaultRestoreModalBusy(false);
      await handleNativeVaultError(err?.vaultResponse || { code: 'io_error', message: err?.message }, '恢复操作失败', {
        updateMeta: Boolean(err?.vaultResponse && mapNativeErrorToPermissionState(err.vaultResponse) === 'bridge_missing'),
      });
    }
  }

  /* ---------- Vault Snapshots Modal ---------- */

  function setVaultSnapshotsModalBusy(busy) {
    els.vaultSnapshotsInitBtn.disabled = busy;
    els.vaultSnapshotsCancelBtn.disabled = busy;
    els.vaultSnapshotsCloseBtn.disabled = busy;
    if (els.vaultSnapshotsList) {
      for (const btn of els.vaultSnapshotsList.querySelectorAll('button')) {
        btn.disabled = busy;
      }
    }
  }

  function resolveSnapshotPayload(readRes, fallbackSnapshot) {
    if (!readRes?.ok) return null;
    if (readRes.snapshot && typeof readRes.snapshot === 'object') {
      const snap = readRes.snapshot;
      if (snap.ok === false) return { ok: false, error: snap.error || '快照文件损坏或格式无效' };
      if (snap.data && typeof snap.data === 'object') {
        return {
          ok: true,
          data: snap.data,
          exportedAt: snap.exportedAt ?? fallbackSnapshot?.exportedAt ?? null,
          stats: snap.stats ?? snap.counts ?? fallbackSnapshot?.stats ?? fallbackSnapshot?.counts ?? null,
        };
      }
    }
    if (readRes.parsed && typeof readRes.parsed === 'object') {
      if (readRes.parsed.ok === false) return { ok: false, error: readRes.parsed.error || '快照文件损坏或格式无效' };
      if (readRes.parsed.data && typeof readRes.parsed.data === 'object') {
        return {
          ok: true,
          data: readRes.parsed.data,
          exportedAt: readRes.parsed.exportedAt ?? fallbackSnapshot?.exportedAt ?? null,
          stats: readRes.parsed.stats ?? fallbackSnapshot?.stats ?? fallbackSnapshot?.counts ?? null,
        };
      }
    }
    if (readRes.data && typeof readRes.data === 'object') {
      return {
        ok: true,
        data: readRes.data,
        exportedAt: readRes.exportedAt ?? fallbackSnapshot?.exportedAt ?? null,
        stats: readRes.stats ?? readRes.counts ?? fallbackSnapshot?.stats ?? fallbackSnapshot?.counts ?? null,
      };
    }
    if (typeof readRes.rawText === 'string') {
      let rawObj = null;
      try {
        rawObj = JSON.parse(readRes.rawText);
      } catch {
        rawObj = null;
      }
      const parsed = Core.parseBackupPayload(rawObj ?? readRes.rawText);
      if (!parsed?.ok) return { ok: false, error: parsed?.error || '快照文件校验失败' };
      return {
        ok: true,
        data: parsed.data,
        exportedAt: Number.isFinite(rawObj?.exportedAt)
          ? rawObj.exportedAt
          : (parsed.exportedAt ?? fallbackSnapshot?.exportedAt ?? null),
        stats: parsed.stats ?? fallbackSnapshot?.stats ?? fallbackSnapshot?.counts ?? null,
      };
    }
    return null;
  }

  function openVaultSnapshotsModal(config) {
    state.pendingSnapshots = config;
    const { mode, dirPath, dirName, inspection } = config;
    const labelName = dirNameFromPath(dirPath, dirName);
    const validSnapshots = Array.isArray(inspection?.validSnapshots) ? inspection.validSnapshots : [];

    if (mode === 'corrupted') {
      els.vaultSnapshotsTitle.textContent = '主快照损坏或缺失，请选择历史快照';
      els.vaultSnapshotsDesc.textContent =
        `目录「${labelName}」的 .newgang-vault/latest.json 无法读取或校验失败。自动落盘已暂停以保护现有文件，可从下方健康的历史快照恢复，或用本机数据重新初始化。`;
      els.vaultSnapshotsInitBtn.hidden = false;
    } else {
      els.vaultSnapshotsTitle.textContent = '历史快照与恢复点';
      els.vaultSnapshotsDesc.textContent =
        `目录「${labelName}」共检测到 ${validSnapshots.length} 份可用快照（每日快照保留最近 10 份，恢复前备份保留最近 5 份）。`;
      els.vaultSnapshotsInitBtn.hidden = true;
    }

    if (validSnapshots.length === 0) {
      els.vaultSnapshotsList.hidden = true;
      els.vaultSnapshotsList.replaceChildren();
      els.vaultSnapshotsEmpty.hidden = false;
      els.vaultSnapshotsEmpty.textContent = mode === 'corrupted'
        ? '未检测到可用的历史快照，可点击下方按钮用本机数据重新初始化，或取消并手动检查目录。'
        : '当前目录暂无历史快照，完成首次同步后会自动生成每日快照。';
    } else {
      els.vaultSnapshotsEmpty.hidden = true;
      els.vaultSnapshotsList.hidden = false;

      const frag = document.createDocumentFragment();
      for (const snap of validSnapshots) {
        const li = document.createElement('li');
        li.className = 'vault-snapshot-item';

        const main = document.createElement('div');
        main.className = 'vault-snapshot-main';

        const head = document.createElement('div');
        head.className = 'vault-snapshot-head';

        const badge = document.createElement('span');
        const isPreRestore = snap.kind === 'pre-restore';
        badge.className = `pill ${isPreRestore ? 'pill-warn' : 'pill-info'}`;
        badge.textContent = isPreRestore ? '恢复前备份' : '每日快照';

        const timeEl = document.createElement('span');
        timeEl.className = 'vault-snapshot-time';
        timeEl.textContent = snap.exportedAt ? Core.formatDateTime(snap.exportedAt) : snap.name;

        head.append(badge, timeEl);

        const metaRow = document.createElement('div');
        metaRow.className = 'vault-snapshot-meta';

        const counts = snap.stats || snap.counts || {};
        const countsEl = document.createElement('span');
        countsEl.textContent =
          `${counts.jobs ?? 0} 条岗位 · ${counts.resumeHistory ?? 0} 条简历历史 · ${counts.settings ?? 0} 项配置`;

        const fileEl = document.createElement('span');
        fileEl.className = 'vault-snapshot-filename';
        fileEl.textContent = snap.name;

        metaRow.append(countsEl, fileEl);
        main.append(head, metaRow);

        const restoreBtn = document.createElement('button');
        restoreBtn.type = 'button';
        restoreBtn.className = 'btn btn-subtle btn-xs';
        restoreBtn.textContent = '从此快照恢复';
        restoreBtn.addEventListener('click', () => {
          handleChooseSnapshotForRestore(snap);
        });

        li.append(main, restoreBtn);
        frag.appendChild(li);
      }
      els.vaultSnapshotsList.replaceChildren(frag);
    }

    setVaultSnapshotsModalBusy(false);
    els.vaultSnapshotsModal.hidden = false;
  }

  function closeVaultSnapshotsModal() {
    els.vaultSnapshotsModal.hidden = true;
    state.pendingSnapshots = null;
    setVaultSnapshotsModalBusy(false);
  }

  async function handleCancelVaultSnapshots() {
    const pending = state.pendingSnapshots;
    closeVaultSnapshotsModal();
    if (pending?.pauseOnCancel) {
      await setBackgroundSyncPaused(false);
    }
  }

  async function handleChooseSnapshotForRestore(snapshot) {
    const pending = state.pendingSnapshots;
    if (!pending?.dirPath || !snapshot?.name) return;

    const { dirPath, dirName } = pending;
    const labelName = dirNameFromPath(dirPath, dirName);
    const alreadyPaused = Boolean(pending.pauseOnCancel);

    let snapshotData = snapshot.data || null;
    let snapshotExportedAt = snapshot.exportedAt ?? null;
    let snapshotStats = snapshot.stats ?? snapshot.counts ?? null;

    if (!snapshotData) {
      setVaultSnapshotsModalBusy(true);
      try {
        const readRes = await sendMessageWithTimeout(
          { type: 'vault:readSnapshot', dirPath, filename: snapshot.name },
          15000
        );
        if (!readRes?.ok) {
          setVaultSnapshotsModalBusy(false);
          await handleNativeVaultError(readRes, `读取历史快照「${snapshot.name}」失败`, {
            updateMeta: readRes?.code === 'bridge_missing',
          });
          return;
        }
        const resolved = resolveSnapshotPayload(readRes, snapshot);
        if (!resolved?.ok || !resolved.data) {
          setVaultSnapshotsModalBusy(false);
          showToast(resolved?.error || `快照「${snapshot.name}」内容无效，无法恢复`, 'error');
          return;
        }
        snapshotData = resolved.data;
        snapshotExportedAt = resolved.exportedAt ?? snapshotExportedAt;
        snapshotStats = resolved.stats ?? snapshotStats;
      } catch (err) {
        setVaultSnapshotsModalBusy(false);
        showToast(`读取历史快照失败：${err?.message || '未知错误'}`, 'error');
        return;
      }
    }

    closeVaultSnapshotsModal();

    if (!alreadyPaused) {
      const pausedOk = await setBackgroundSyncPaused(true);
      if (!pausedOk) {
        showToast('后台仍在完成上一次目录同步，请稍后重试', 'error');
        return;
      }
    }

    let syncPausedActive = true;
    try {
      await flushDraftIfDirty();
      const localAll = await chrome.storage.local.get(null);
      const localHasData = Core.hasUserData(localAll);
      const extensionVersion = getExtensionVersion();

      if (!localHasData) {
        // Preserve existing latest.json as a pre-restore snapshot before replacing it
        try {
          const currentInspectRes = await sendMessageWithTimeout({ type: 'vault:inspect', dirPath }, 15000);
          const currentInspection = currentInspectRes?.ok ? currentInspectRes.inspection : null;
          if (currentInspection?.latest?.ok && Core.hasUserData(currentInspection.latest.parsed.data)) {
            await writePreRestoreToDir(dirPath, currentInspection.latest.parsed.data);
          }
        } catch {
          // Best effort when latest.json is corrupted or unreadable
        }
        // Restore local storage FIRST before writing to directory
        const prevDirPath = state.dirPath;
        const prevVaultId = state.vaultMeta?.vaultId || '';
        const isCrossDirSwitch = Boolean(dirPath && prevDirPath && dirPath !== prevDirPath);
        let restoreRes;
        try {
          restoreRes = await Vault.applyRestoreToStorage(
            chrome.storage.local,
            localAll,
            snapshotData,
            'replace',
            { extensionVersion, incomingExportedAt: snapshotExportedAt ?? Date.now() }
          );
        } catch (restoreErr) {
          showToast(`自动恢复本地数据失败：${restoreErr?.message || '未知错误'}`, 'error');
          return;
        }
        state.lastRollbackPayload = isCrossDirSwitch
          ? { ...restoreRes.rollbackPayload, previousDirPath: prevDirPath, previousVaultId: prevVaultId }
          : restoreRes.rollbackPayload;
        await reloadDashboardFromStorage();
        const restoredJobs = state.records.length;
        const restoredResumes = (await chrome.storage.local.get(Core.RESUME_HISTORY_KEY))[Core.RESUME_HISTORY_KEY]?.length ?? 0;
        showRestoreUndoBanner(
          `已从历史快照「${labelName} / ${snapshot.name}」恢复全部数据（共 ${restoredJobs} 条岗位、${restoredResumes} 条简历历史）。如不符合预期，可一键撤销。`
        );

        const expectedVaultId = String(pending.inspection?.manifest?.vaultId || (dirPath === prevDirPath ? prevVaultId : ''));
        try {
          const { writeRes } = await writeVaultAndFinalizeMeta(dirPath, { expectedVaultId });
          syncPausedActive = false;
          renderDirStatus();
          const jobsCount = snapshotStats?.jobs ?? writeRes.counts?.jobs ?? 0;
          const resumeCount = snapshotStats?.resumeHistory ?? writeRes.counts?.resumeHistory ?? 0;
          showToast(
            `已自动从「${labelName} / ${snapshot.name}」恢复全部数据（${jobsCount} 条岗位、${resumeCount} 条简历历史及全部配置），自动落盘已开启`,
            'ok',
            5200
          );
        } catch (syncErr) {
          const nextState = mapNativeErrorToPermissionState(syncErr?.vaultResponse);
          setVaultMeta(await Vault.patchVaultMeta(chrome.storage.local, {
            dirty: true,
            syncPaused: false,
            syncPausedAt: 0,
            vaultInitialized: true,
            permissionState: nextState,
            dirPath,
            dirName: labelName,
            lastError: syncErr?.message || '目录同步失败',
            ...(nextState === 'bridge_missing' ? { bridgeAvailable: false, bridgeVersion: '' } : {}),
          }));
          await sendVaultPausedMessage(false);
          syncPausedActive = false;
          renderDirStatus();
          showToast('本地数据已恢复，但本地目录同步失败，请稍后重试同步', 'error', 4800);
        }
        return;
      }

      const diff = Core.diffBackupState(localAll, snapshotData);
      syncPausedActive = false;
      openVaultRestoreModal({
        source: 'snapshot',
        dirPath,
        dirName: labelName,
        expectedVaultId: String(pending.inspection?.manifest?.vaultId || (dirPath === state.dirPath ? (state.vaultMeta?.vaultId || '') : '')),
        incomingData: snapshotData,
        incomingExportedAt: snapshotExportedAt,
        incomingStats: snapshotStats,
        sourceLabel: `${labelName} / ${snapshot.name}`,
        diff,
        pauseOnCancel: true,
      });
    } catch (err) {
      await handleNativeVaultError(err?.vaultResponse || { code: 'io_error', message: err?.message }, '读取历史快照失败', {
        updateMeta: Boolean(err?.vaultResponse && mapNativeErrorToPermissionState(err.vaultResponse) === 'bridge_missing'),
      });
    } finally {
      if (syncPausedActive) {
        await setBackgroundSyncPaused(false);
      }
    }
  }

  async function handleInitFromCorruptedVault() {
    const pending = state.pendingSnapshots;
    if (!pending?.dirPath) return;

    const { dirPath, dirName } = pending;
    const labelName = dirNameFromPath(dirPath, dirName);
    setVaultSnapshotsModalBusy(true);
    try {
      await flushDraftIfDirty();
      await writeVaultAndFinalizeMeta(dirPath, { expectedVaultId: String(pending.inspection?.manifest?.vaultId || '') });
      closeVaultSnapshotsModal();
      renderDirStatus();
      showToast(`已用本机数据重新初始化「${labelName}」并开启自动落盘`, 'ok', 4200);
    } catch (err) {
      setVaultSnapshotsModalBusy(false);
      await handleNativeVaultError(err?.vaultResponse || { code: 'io_error', message: err?.message }, '重新初始化目录失败');
    }
  }

  async function handleOpenBoundSnapshots() {
    const dirPath = String(state.vaultMeta?.dirPath || '').trim();
    if (!dirPath) {
      showToast('请先绑定本地数据目录', 'error');
      return;
    }

    els.vaultSnapshotsBtn.disabled = true;
    try {
      const res = await sendMessageWithTimeout({ type: 'vault:inspect', dirPath }, 15000);
      if (!res?.ok || !res.inspection) {
        await handleNativeVaultError(res, '读取历史快照失败', {
          updateMeta: res?.code === 'bridge_missing' || res?.code === 'missing_dir' || res?.code === 'not_writable',
        });
        return;
      }

      const inspection = res.inspection;
      const resolvedPath = inspection.dirPath || dirPath;
      const resolvedName = dirNameFromPath(resolvedPath, inspection.dirName || state.dirName);
      openVaultSnapshotsModal({
        mode: 'browse',
        dirPath: resolvedPath,
        dirName: resolvedName,
        inspection,
        pauseOnCancel: false,
      });
    } catch (err) {
      showToast(`读取历史快照失败：${err?.message || '未知错误'}`, 'error');
    } finally {
      els.vaultSnapshotsBtn.disabled = false;
    }
  }

  async function inspectAndBindDirectory(dirPath, { alreadyPaused = false, fromEmptyLocalConflict = false } = {}) {
    const cleanPath = String(dirPath || '').trim();
    if (!cleanPath) {
      showToast('请先选择有效的本地数据目录', 'error');
      return;
    }

    if (!alreadyPaused) {
      const pausedOk = await setBackgroundSyncPaused(true);
      if (!pausedOk) {
        showToast('后台仍在完成上一次目录同步，请稍后重试', 'error');
        return;
      }
    }
    let syncPausedActive = true;

    try {
      // Strictly READ-ONLY probe before binding or writing anything
      const inspectRes = await sendMessageWithTimeout({ type: 'vault:inspect', dirPath: cleanPath }, 15000);
      if (!inspectRes?.ok || !inspectRes.inspection) {
        await handleNativeVaultError(inspectRes, '检测本地目录失败', {
          updateMeta: inspectRes?.code === 'bridge_missing',
        });
        return;
      }

      const inspection = inspectRes.inspection;
      const resolvedPath = inspection.dirPath || cleanPath;
      const resolvedName = dirNameFromPath(resolvedPath, inspection.dirName);

      await flushDraftIfDirty();
      const localAll = await chrome.storage.local.get(null);
      const localHasData = Core.hasUserData(localAll);
      const extensionVersion = getExtensionVersion();

      // Case 1a: Empty-local conflict on an existing vault -> offer explicit restore OR confirmed empty overwrite (with pre-restore backup)
      if (inspection.latest?.ok && !localHasData && fromEmptyLocalConflict) {
        const diff = Core.diffBackupState(localAll, inspection.latest.parsed.data);
        syncPausedActive = false;
        openVaultRestoreModal({
          source: 'directory',
          dirPath: resolvedPath,
          dirName: resolvedName,
          expectedVaultId: String(inspection.manifest?.vaultId || ''),
          incomingData: inspection.latest.parsed.data,
          incomingExportedAt: inspection.latest.parsed.exportedAt,
          incomingStats: inspection.latest.parsed.stats,
          sourceLabel: resolvedName,
          diff,
          pauseOnCancel: true,
          emptyLocalConflict: true,
        });
        return;
      }

      // Case 1b: Valid vault & empty local browser (fresh bind / reinstall) -> auto-restore FIRST, then write vault & bind
      if (inspection.latest?.ok && !localHasData) {
        const incomingData = inspection.latest.parsed.data;
        const incomingStats = inspection.latest.parsed.stats;
        try {
          await Vault.applyRestoreToStorage(
            chrome.storage.local,
            localAll,
            incomingData,
            'replace',
            { extensionVersion, incomingExportedAt: inspection.latest.parsed.exportedAt ?? Date.now() }
          );
        } catch (restoreErr) {
          showToast(`自动恢复本地数据失败：${restoreErr?.message || '未知错误'}`, 'error');
          return;
        }
        await reloadDashboardFromStorage();

        // Only after local restore succeeds: write vault & finalize meta
        try {
          const { writeRes } = await writeVaultAndFinalizeMeta(resolvedPath, {
            expectedVaultId: String(inspection.manifest?.vaultId || ''),
          });
          syncPausedActive = false;
          renderDirStatus();

          const jobsCount = incomingStats?.jobs ?? writeRes.counts?.jobs ?? 0;
          const resumeCount = incomingStats?.resumeHistory ?? writeRes.counts?.resumeHistory ?? 0;
          showToast(
            `已自动从「${resolvedName}」恢复全部数据（${jobsCount} 条岗位、${resumeCount} 条简历历史及全部配置），自动落盘已开启`,
            'ok',
            5200
          );
        } catch (syncErr) {
          const nextState = mapNativeErrorToPermissionState(syncErr?.vaultResponse);
          setVaultMeta(await Vault.patchVaultMeta(chrome.storage.local, {
            dirty: true,
            syncPaused: false,
            syncPausedAt: 0,
            vaultInitialized: true,
            permissionState: nextState,
            dirPath: resolvedPath,
            dirName: resolvedName,
            lastError: syncErr?.message || '目录同步失败',
            ...(nextState === 'bridge_missing' ? { bridgeAvailable: false, bridgeVersion: '' } : {}),
          }));
          await sendVaultPausedMessage(false);
          syncPausedActive = false;
          renderDirStatus();
          showToast('本地数据已恢复，但本地目录同步失败，请稍后重试同步', 'error', 4800);
        }
        return;
      }

      // Case 2: Valid vault & local also has user data -> conflict merge/replace preview modal
      if (inspection.latest?.ok && localHasData) {
        const diff = Core.diffBackupState(localAll, inspection.latest.parsed.data);
        syncPausedActive = false;
        openVaultRestoreModal({
          source: 'directory',
          dirPath: resolvedPath,
          dirName: resolvedName,
          expectedVaultId: String(inspection.manifest?.vaultId || ''),
          incomingData: inspection.latest.parsed.data,
          incomingExportedAt: inspection.latest.parsed.exportedAt,
          incomingStats: inspection.latest.parsed.stats,
          sourceLabel: resolvedName,
          diff,
          pauseOnCancel: true,
        });
        return;
      }

      // Case 3: Vault folder exists but latest.json is missing or corrupted -> snapshots fallback modal
      if (inspection.hasVault && !inspection.latest?.ok) {
        syncPausedActive = false;
        openVaultSnapshotsModal({
          mode: 'corrupted',
          dirPath: resolvedPath,
          dirName: resolvedName,
          inspection,
          pauseOnCancel: true,
        });
        return;
      }

      // Case 4: Empty directory or legacy v2.2.0 .md only -> bind & perform initial full persist
      await writeVaultAndFinalizeMeta(resolvedPath, {
        expectedVaultId: String(inspection.manifest?.vaultId || ''),
      });
      syncPausedActive = false;
      renderDirStatus();
      showToast(`已绑定「${resolvedName}」并完成首次全量落盘，后续变更自动同步`, 'ok', 4200);
    } catch (err) {
      await handleNativeVaultError(err?.vaultResponse || { code: 'io_error', message: err?.message }, '绑定目录失败', {
        updateMeta: Boolean(err?.vaultResponse && mapNativeErrorToPermissionState(err.vaultResponse) === 'bridge_missing'),
      });
    } finally {
      if (syncPausedActive) {
        await setBackgroundSyncPaused(false);
      }
    }
  }

  async function handlePickDirectoryFlow() {
    const res = await sendMessageWithTimeout(
      { type: 'vault:pickDir', defaultPath: state.vaultMeta?.dirPath || '' },
      120000
    );
    if (res?.code === 'cancelled') return;
    if (!res?.ok || !res.dirPath) {
      if (res?.code === 'picker_unavailable') {
        showToast(`${res.message || '系统目录选择器不可用'}，可直接在下方粘贴本机文件夹路径`, 'error', 4800);
        if (els.vaultGatePathBox && !els.vaultGatePathBox.hidden && els.vaultGatePathInput) {
          els.vaultGatePathInput.focus();
        }
        return;
      }
      await handleNativeVaultError(res, '选择目录失败', {
        updateMeta: res?.code === 'bridge_missing',
      });
      return;
    }

    await inspectAndBindDirectory(res.dirPath);
    if (isVaultReady(state.vaultMeta) && els.vaultGatePathInput) {
      els.vaultGatePathInput.value = '';
    }
  }

  async function handleUsePathInputFlow() {
    const dirPath = String(els.vaultGatePathInput?.value || '').trim();
    if (!dirPath) {
      showToast('请先粘贴本机文件夹绝对路径', 'error');
      els.vaultGatePathInput?.focus();
      return;
    }

    const prevText = els.vaultGatePathBtn.textContent;
    els.vaultGatePathBtn.disabled = true;
    els.vaultGatePrimaryBtn.disabled = true;
    els.vaultGateSecondaryBtn.disabled = true;
    els.vaultGatePathBtn.textContent = '校验中…';

    try {
      const checkRes = await sendMessageWithTimeout({ type: 'vault:checkDir', dirPath }, 8000);
      if (!checkRes?.ok || !checkRes.dirPath) {
        await handleNativeVaultError(checkRes, '目录路径不可用', {
          updateMeta: checkRes?.code === 'bridge_missing',
        });
        if (els.vaultGatePathBox && !els.vaultGatePathBox.hidden) {
          els.vaultGatePathInput?.focus();
        }
        return;
      }
      await inspectAndBindDirectory(checkRes.dirPath);
      if (isVaultReady(state.vaultMeta) && els.vaultGatePathInput) {
        els.vaultGatePathInput.value = '';
      }
    } finally {
      els.vaultGatePathBtn.disabled = false;
      els.vaultGatePrimaryBtn.disabled = false;
      els.vaultGateSecondaryBtn.disabled = false;
      els.vaultGatePathBtn.textContent = prevText;
      renderVaultGate();
    }
  }

  async function handleUndoLastRestore() {
    if (!isVaultReady(state.vaultMeta)) {
      showToast('请先完成本机桥接与目录绑定后再撤销恢复', 'error');
      return;
    }

    const rollbackPayload = state.lastRollbackPayload;
    const rollbackData = rollbackPayload?.data;
    if (!rollbackData) {
      hideRestoreUndoBanner();
      return;
    }

    const currentDirPath = state.dirPath;
    const previousDirPath = String(rollbackPayload.previousDirPath || '').trim();
    const isCrossDirUndo = Boolean(previousDirPath && previousDirPath !== currentDirPath);
    const undoTargetDirPath = isCrossDirUndo ? previousDirPath : currentDirPath;

    els.restoreUndoBtn.disabled = true;
    const extensionVersion = getExtensionVersion();
    let syncPausedActive = false;
    try {
      if (isCrossDirUndo) {
        const pausedOk = await setBackgroundSyncPaused(true);
        if (!pausedOk) {
          showToast('后台仍在完成上一次目录同步，请稍后重试', 'error');
          return;
        }
        syncPausedActive = true;
      }

      // Flush any dirty active editor edits before snapshotting & rolling back
      await flushDraftIfDirty();
      const currentAll = await chrome.storage.local.get(null);

      // Require pre-restore snapshot to succeed before overwriting when bound
      if (currentDirPath) {
        await writePreRestoreToDir(currentDirPath, currentAll);
      }

      await Vault.applyRestoreToStorage(
        chrome.storage.local,
        currentAll,
        rollbackData,
        'replace',
        { extensionVersion }
      );
      state.lastRollbackPayload = null;
      hideRestoreUndoBanner();
      await reloadDashboardFromStorage();

      if (undoTargetDirPath) {
        const undoExpectedVaultId = isCrossDirUndo
          ? String(rollbackPayload.previousVaultId || '')
          : String(state.vaultMeta?.vaultId || '');
        try {
          await writeVaultAndFinalizeMeta(undoTargetDirPath, { expectedVaultId: undoExpectedVaultId });
          syncPausedActive = false;
          renderDirStatus();
        } catch (syncErr) {
          const nextState = mapNativeErrorToPermissionState(syncErr?.vaultResponse);
          setVaultMeta(await Vault.patchVaultMeta(chrome.storage.local, {
            dirty: true,
            syncPaused: false,
            syncPausedAt: 0,
            permissionState: nextState,
            dirPath: undoTargetDirPath,
            dirName: dirNameFromPath(undoTargetDirPath, undoTargetDirPath === currentDirPath ? state.dirName : ''),
            lastError: syncErr?.message || '目录同步失败',
            ...(nextState === 'bridge_missing' ? { bridgeAvailable: false, bridgeVersion: '' } : {}),
          }));
          await sendVaultPausedMessage(false);
          syncPausedActive = false;
          renderDirStatus();
          showToast('已撤销本机恢复，但本地目录同步失败，请稍后重试同步', 'error', 4800);
          return;
        }
      }

      showToast('已撤销恢复并回到恢复前状态', 'ok', 3600);
    } catch (err) {
      await handleNativeVaultError(err?.vaultResponse || { code: 'io_error', message: err?.message }, '撤销恢复失败', {
        updateMeta: Boolean(err?.vaultResponse && mapNativeErrorToPermissionState(err.vaultResponse) === 'bridge_missing'),
      });
    } finally {
      if (syncPausedActive) {
        await setBackgroundSyncPaused(false);
      }
      els.restoreUndoBtn.disabled = false;
    }
  }

  /* ---------- Fallback Direct Download ---------- */

  function downloadTextFile(filename, content, mimeType) {
    const blob = new Blob([content], { type: mimeType });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = filename;
    document.body.appendChild(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  /* ---------- Filtering & Search ---------- */

  function matchesSearch(record, query) {
    if (!query) return true;
    const needle = query.toLowerCase();
    const fields = [
      record.title,
      record.company,
      record.area,
      record.salary,
      record.nextStep,
      record.memo,
      Core.jobStageLabel(record.stage),
    ];
    if (fields.some(val => typeof val === 'string' && val.toLowerCase().includes(needle))) {
      return true;
    }
    if (Array.isArray(record.annotations)) {
      return record.annotations.some(ann =>
        (ann.quote && ann.quote.toLowerCase().includes(needle)) ||
        (ann.note && ann.note.toLowerCase().includes(needle))
      );
    }
    return false;
  }

  function getFilteredRecords() {
    const q = state.searchQuery.trim();
    return state.records.filter(rec => {
      if (state.stageFilter !== 'all' && rec.stage !== state.stageFilter) return false;
      return matchesSearch(rec, q);
    });
  }

  /* ---------- Rendering: Header, Funnel Strip & Sidebar ---------- */

  function renderHeaderCount() {
    els.totalCountPill.textContent = `共 ${state.records.length} 个岗位`;
  }

  function createFunnelMetricButton(key, label, count, extraClass = '') {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'funnel-item';
    if (extraClass) btn.classList.add(extraClass);
    if (count === 0) btn.classList.add('is-zero');
    const isActive = state.stageFilter === key;
    if (isActive) btn.classList.add('is-active');
    btn.setAttribute('role', 'tab');
    btn.setAttribute('aria-selected', isActive ? 'true' : 'false');
    btn.dataset.stage = key;

    const countSpan = document.createElement('span');
    countSpan.className = 'funnel-count';
    countSpan.textContent = String(count);

    const labelSpan = document.createElement('span');
    labelSpan.className = 'funnel-label';
    labelSpan.textContent = label;

    btn.append(countSpan, labelSpan);
    btn.addEventListener('click', () => {
      if (state.stageFilter === key) return;
      state.stageFilter = key;
      renderFunnelStrip();
      renderRecordsList();
    });
    return btn;
  }

  function renderFunnelStrip() {
    const counts = { all: state.records.length };
    for (const stage of Core.JOB_STAGES) {
      counts[stage.key] = 0;
    }
    let hasDemoRecords = false;
    for (const rec of state.records) {
      if (Object.hasOwn(counts, rec.stage)) {
        counts[rec.stage] += 1;
      }
      if (rec.id.startsWith('demo-')) {
        hasDemoRecords = true;
      }
    }

    const frag = document.createDocumentFragment();
    frag.appendChild(createFunnelMetricButton('all', '全部', counts.all, 'is-all'));

    const leftDivider = document.createElement('span');
    leftDivider.className = 'funnel-divider';
    leftDivider.setAttribute('aria-hidden', 'true');
    frag.appendChild(leftDivider);

    const funnelStages = Core.JOB_STAGES.filter(stage => stage.key !== 'rejected');
    funnelStages.forEach((stage, index) => {
      if (index > 0) {
        const chevron = document.createElement('span');
        chevron.className = 'funnel-chevron';
        chevron.setAttribute('aria-hidden', 'true');
        chevron.textContent = '›';
        frag.appendChild(chevron);
      }
      const extraClass = stage.key === 'offer' ? 'is-offer' : '';
      frag.appendChild(createFunnelMetricButton(stage.key, stage.label, counts[stage.key] || 0, extraClass));
    });

    const rightDivider = document.createElement('span');
    rightDivider.className = 'funnel-divider';
    rightDivider.setAttribute('aria-hidden', 'true');
    frag.appendChild(rightDivider);

    const rejectedStage = Core.JOB_STAGES.find(stage => stage.key === 'rejected') || {
      key: 'rejected',
      label: '已结束',
    };
    frag.appendChild(
      createFunnelMetricButton(rejectedStage.key, rejectedStage.label, counts[rejectedStage.key] || 0, 'is-muted')
    );

    els.funnelFilters.replaceChildren(frag);
    els.clearDemoBtn.hidden = !hasDemoRecords;
  }

  function createRecordCardElement(record) {
    const li = document.createElement('li');

    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'record-card';
    if (record.id === state.selectedId) {
      btn.classList.add('is-active');
      btn.setAttribute('aria-current', 'true');
    }
    btn.dataset.id = record.id;

    // Row 1: Title + Salary
    const row1 = document.createElement('div');
    row1.className = 'record-card-row1';

    const titleEl = document.createElement('span');
    titleEl.className = 'record-title';
    titleEl.textContent = record.title || '未命名岗位';
    row1.appendChild(titleEl);

    if (record.salary) {
      const salaryEl = document.createElement('span');
      salaryEl.className = 'record-salary';
      salaryEl.textContent = record.salary;
      row1.appendChild(salaryEl);
    }
    btn.appendChild(row1);

    // Row 2: Company · Area
    const subParts = [];
    if (record.company) subParts.push(record.company);
    if (record.area) subParts.push(record.area);
    const subEl = document.createElement('div');
    subEl.className = 'record-sub';
    subEl.textContent = subParts.length ? subParts.join(' · ') : '未填写公司或地区';
    btn.appendChild(subEl);

    // Row 3: Stage pill + nextStep badge
    const badges = document.createElement('div');
    badges.className = 'record-badges';

    const stagePill = document.createElement('span');
    stagePill.className = `pill pill-${stageTone(record.stage)}`;
    stagePill.textContent = Core.jobStageLabel(record.stage);
    badges.appendChild(stagePill);

    const verdict = record.ai?.match?.verdict;
    if (verdict && VERDICT_META[verdict]) {
      const verdictInfo = VERDICT_META[verdict];
      const verdictPill = document.createElement('span');
      verdictPill.className = `pill pill-ai-verdict ai-verdict-${verdictInfo.tone}`;
      verdictPill.textContent = verdictInfo.shortLabel;
      verdictPill.title = `AI 诊断：${verdictInfo.label}`;
      badges.appendChild(verdictPill);
    }

    if (record.id.startsWith('demo-')) {
      const demoPill = document.createElement('span');
      demoPill.className = 'pill pill-demo';
      demoPill.textContent = '示例';
      badges.appendChild(demoPill);
    }

    if (record.nextStep) {
      const nextEl = document.createElement('span');
      nextEl.className = 'record-next-step';
      nextEl.textContent = record.nextStep;
      nextEl.title = record.nextStep;
      badges.appendChild(nextEl);
    }
    btn.appendChild(badges);

    // Row 4: Memo/annotation counts + updated date
    const foot = document.createElement('div');
    foot.className = 'record-foot';

    const countsWrap = document.createElement('span');
    countsWrap.className = 'record-counts';

    if (record.memo) {
      const memoTag = document.createElement('span');
      memoTag.className = 'record-count-tag';
      memoTag.textContent = `笔记 ${record.memo.length} 字`;
      countsWrap.appendChild(memoTag);
    }

    if (record.annotations.length > 0) {
      const annTag = document.createElement('span');
      annTag.className = 'record-count-tag';
      annTag.textContent = `批注 ${record.annotations.length}`;
      countsWrap.appendChild(annTag);
    }

    if (!record.memo && record.annotations.length === 0) {
      const idleTag = document.createElement('span');
      idleTag.className = 'record-count-tag';
      idleTag.textContent = '暂无笔记';
      countsWrap.appendChild(idleTag);
    }

    const timeEl = document.createElement('span');
    timeEl.textContent = formatShortDate(record.updatedAt);

    foot.append(countsWrap, timeEl);
    btn.appendChild(foot);

    btn.addEventListener('click', () => {
      selectJob(record.id);
    });

    li.appendChild(btn);
    return li;
  }

  function renderRecordsList() {
    const filtered = getFilteredRecords();
    if (filtered.length === 0) {
      els.recordsList.hidden = true;
      els.recordsList.replaceChildren();
      els.recordsEmpty.hidden = false;

      if (state.records.length === 0) {
        els.recordsEmptyTitle.textContent = '还没有追踪中的岗位';
        els.recordsEmptyDesc.textContent =
          '在 BOSS 直聘职位详情页点击顶部追踪栏即可自动归档，或点击下方按钮手动录入或加载示例体验。';
        els.recordsEmptyAction.textContent = '+ 手动新增岗位';
        els.recordsEmptyAction.dataset.mode = 'new';
        els.loadDemoBtn.hidden = false;
      } else {
        els.recordsEmptyTitle.textContent = '没有匹配的岗位';
        els.recordsEmptyDesc.textContent = '试试调整搜索词或切换回顶部「全部」阶段查看所有记录。';
        els.recordsEmptyAction.textContent = '重置筛选';
        els.recordsEmptyAction.dataset.mode = 'reset';
        els.loadDemoBtn.hidden = true;
      }
      return;
    }

    els.recordsEmpty.hidden = true;
    els.recordsList.hidden = false;

    const frag = document.createDocumentFragment();
    for (const rec of filtered) {
      frag.appendChild(createRecordCardElement(rec));
    }
    els.recordsList.replaceChildren(frag);
  }

  /* ---------- Rendering: Editor ---------- */

  function renderStageSelector(activeStage) {
    const frag = document.createDocumentFragment();
    for (const stage of Core.JOB_STAGES) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = `stage-pill-btn tone-${stageTone(stage.key)}`;
      const isActive = stage.key === activeStage;
      if (isActive) btn.classList.add('is-active');
      btn.setAttribute('role', 'radio');
      btn.setAttribute('aria-checked', isActive ? 'true' : 'false');
      btn.textContent = stage.label;
      btn.addEventListener('click', () => handleStageTransition(stage.key));
      frag.appendChild(btn);
    }
    els.editorStages.replaceChildren(frag);
  }

  function renderAnnotationColorPicker() {
    const frag = document.createDocumentFragment();
    for (const item of ANNOTATION_COLORS) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'color-dot-btn';
      const selected = state.newAnnotationColor === item.key;
      if (selected) btn.classList.add('is-selected');
      btn.setAttribute('role', 'radio');
      btn.setAttribute('aria-checked', selected ? 'true' : 'false');

      const dot = document.createElement('span');
      dot.className = `ann-dot color-${item.key}`;
      dot.setAttribute('aria-hidden', 'true');

      const label = document.createElement('span');
      label.textContent = item.label;

      btn.append(dot, label);
      btn.addEventListener('click', () => {
        state.newAnnotationColor = item.key;
        renderAnnotationColorPicker();
      });
      frag.appendChild(btn);
    }
    els.annColorPicker.replaceChildren(frag);
  }

  function renderAnnotations(record) {
    const annotations = Array.isArray(record.annotations) ? record.annotations : [];
    els.editorAnnotationsCount.textContent = String(annotations.length);

    // Preserve uncommitted annotation note drafts if the user is editing an annotation when a background update arrives.
    const uncommittedDrafts = new Map();
    let focusedAnnId = '';
    if (els.editorAnnotationsList && els.editorAnnotationsList.dataset.jobId === record.id) {
      for (const input of els.editorAnnotationsList.querySelectorAll('.annotation-note-input')) {
        const annId = input.dataset.annId || '';
        const baseline = input.dataset.baseline ?? '';
        if (annId && input.value !== baseline) {
          uncommittedDrafts.set(annId, input.value);
        }
        if (annId && document.activeElement === input) {
          focusedAnnId = annId;
        }
      }
    }
    if (els.editorAnnotationsList) {
      els.editorAnnotationsList.dataset.jobId = record.id;
    }

    if (annotations.length === 0) {
      els.editorAnnotationsEmpty.hidden = false;
      els.editorAnnotationsList.hidden = true;
      els.editorAnnotationsList.replaceChildren();
      return;
    }

    els.editorAnnotationsEmpty.hidden = true;
    els.editorAnnotationsList.hidden = false;

    const frag = document.createDocumentFragment();
    let focusTarget = null;
    for (const ann of annotations) {
      const li = document.createElement('li');
      li.className = `annotation-item color-${ann.color}`;

      const top = document.createElement('div');
      top.className = 'annotation-top';

      const meta = document.createElement('div');
      meta.className = 'annotation-meta';

      const dot = document.createElement('span');
      dot.className = `ann-dot color-${ann.color}`;
      dot.setAttribute('aria-hidden', 'true');

      const tagText = document.createElement('span');
      tagText.textContent = colorLabel(ann.color);

      const timeText = document.createElement('span');
      timeText.textContent = Core.formatDateTime(ann.createdAt);

      meta.append(dot, tagText, timeText);

      const delBtn = document.createElement('button');
      delBtn.type = 'button';
      delBtn.className = 'annotation-del-btn';
      delBtn.textContent = '删除';
      delBtn.addEventListener('click', () => handleDeleteAnnotation(ann.id));

      top.append(meta, delBtn);
      li.appendChild(top);

      if (ann.quote) {
        const quote = document.createElement('blockquote');
        quote.className = 'annotation-quote';
        quote.textContent = ann.quote;
        li.appendChild(quote);
      }

      const noteInput = document.createElement('input');
      noteInput.type = 'text';
      noteInput.className = 'annotation-note-input';
      noteInput.dataset.annId = ann.id;
      noteInput.dataset.baseline = ann.note || '';
      noteInput.value = uncommittedDrafts.has(ann.id) ? uncommittedDrafts.get(ann.id) : (ann.note || '');
      noteInput.placeholder = '点击补充这条批注的思考或面试问题…';
      noteInput.setAttribute('aria-label', '编辑批注内容');
      noteInput.addEventListener('change', () => {
        handleUpdateAnnotationNote(ann.id, noteInput.value);
      });
      noteInput.addEventListener('keydown', (e) => {
        if (e.key === 'Enter') {
          e.preventDefault();
          noteInput.blur();
        }
      });
      if (focusedAnnId && focusedAnnId === ann.id) {
        focusTarget = noteInput;
      }

      li.appendChild(noteInput);
      frag.appendChild(li);
    }

    els.editorAnnotationsList.replaceChildren(frag);
    if (focusTarget) focusTarget.focus();
  }

  function renderHistory(record) {
    const history = Array.isArray(record.stageHistory) ? record.stageHistory : [];
    els.editorHistoryCount.textContent = String(history.length);

    if (history.length === 0) {
      const emptyLi = document.createElement('li');
      emptyLi.className = 'history-empty';
      emptyLi.textContent = '暂无阶段变更记录';
      els.editorHistory.replaceChildren(emptyLi);
      return;
    }

    const frag = document.createDocumentFragment();
    for (const entry of history) {
      const li = document.createElement('li');
      li.className = 'history-item';

      const stagePill = document.createElement('span');
      stagePill.className = `pill pill-${stageTone(entry.stage)}`;
      stagePill.textContent = Core.jobStageLabel(entry.stage);

      const time = document.createElement('span');
      time.className = 'history-time';
      time.textContent = Core.formatDateTime(entry.at);

      li.append(stagePill, time);
      frag.appendChild(li);
    }

    els.editorHistory.replaceChildren(frag);
  }

  function updateJdLengthBadge(jdText) {
    const len = (jdText || '').trim().length;
    els.editorJdLength.textContent = len > 0 ? `${len} 字` : '未录入';
  }

  /* ---------- Editorial AI Copilot Workbench ---------- */

  function copilotTaskKey(jobId, task) {
    return `${jobId || ''}::${task || ''}`;
  }

  function isHostVersionOutdated(version) {
    const raw = String(version || '').trim();
    if (!raw) return false;
    const parts = raw.split('.').map(part => Number.parseInt(part, 10));
    if (!Number.isFinite(parts[0])) return false;
    const major = parts[0];
    const minor = Number.isFinite(parts[1]) ? parts[1] : 0;
    return major < 2 || (major === 2 && minor < 1);
  }

  function sortResumesNewestFirst(list) {
    const normalized = Core.normalizeResumeHistoryList(list);
    return normalized.sort((a, b) => {
      const ta = Math.max(a.updatedAt || 0, a.parsedAt || 0);
      const tb = Math.max(b.updatedAt || 0, b.parsedAt || 0);
      if (tb !== ta) return tb - ta;
      return String(a.id).localeCompare(String(b.id));
    });
  }

  function normalizeDashboardCopilotSettings(value) {
    return {
      defaultResumeId: typeof value?.defaultResumeId === 'string' ? value.defaultResumeId.trim() : '',
      preferredAgent: typeof value?.preferredAgent === 'string' ? value.preferredAgent.trim() : '',
    };
  }

  async function loadCopilotResumesAndSettingsFromStorage() {
    try {
      const res = await chrome.storage.local.get([Core.RESUME_HISTORY_KEY, Core.COPILOT_SETTINGS_KEY]);
      state.copilot.resumes = sortResumesNewestFirst(res?.[Core.RESUME_HISTORY_KEY] || []);
      state.copilot.settings = normalizeDashboardCopilotSettings(res?.[Core.COPILOT_SETTINGS_KEY]);
      syncCopilotFallbackNotice();
    } catch {
      // Keep current in-memory state if storage read fails
    }
  }

  function syncCopilotFallbackNotice() {
    const { resumes, settings } = state.copilot;
    if (settings.defaultResumeId && resumes.length > 0 && !resumes.some(item => item.id === settings.defaultResumeId)) {
      state.copilot.resumeFallbackNotice = `原简历已移除，已切换为「${resumes[0].fileName}」`;
    } else {
      state.copilot.resumeFallbackNotice = '';
    }
  }

  function getSelectedResume() {
    const { resumes, settings } = state.copilot;
    if (!resumes.length) return null;
    if (settings.defaultResumeId) {
      const exact = resumes.find(item => item.id === settings.defaultResumeId);
      if (exact) return exact;
    }
    return resumes[0];
  }

  function getAvailableAgents() {
    return (Array.isArray(state.copilot.agents) ? state.copilot.agents : [])
      .filter(agent => agent && agent.available !== false && typeof agent.id === 'string' && agent.id);
  }

  function matchAgentByPreference(agents, preferred) {
    if (!preferred || !agents.length) return null;
    const exact = agents.find(agent => agent.id === preferred);
    if (exact) return exact;
    if (preferred === 'opencode') {
      return agents.find(agent => agent.id.startsWith('opencode')) || null;
    }
    return null;
  }

  function getSelectedAgent() {
    const available = getAvailableAgents();
    if (!available.length) return null;
    const byLocal = matchAgentByPreference(available, state.copilot.selectedAgentId);
    if (byLocal) return byLocal;
    const byPref = matchAgentByPreference(available, state.copilot.settings.preferredAgent);
    if (byPref) return byPref;
    return available[0];
  }

  async function saveCopilotSettings(patch) {
    const next = normalizeDashboardCopilotSettings({
      ...state.copilot.settings,
      ...patch,
    });
    state.copilot.settings = next;
    syncCopilotFallbackNotice();

    if (typeof chrome.runtime?.sendMessage === 'function') {
      const res = await sendMessageWithTimeout({
        type: 'copilot:saveSettings',
        patch: next,
        defaultResumeId: next.defaultResumeId,
        preferredAgent: next.preferredAgent,
      }, 6000);
      if (res?.ok && (res.settings || res.copilotSettings)) {
        state.copilot.settings = normalizeDashboardCopilotSettings(res.settings || res.copilotSettings);
        syncCopilotFallbackNotice();
        return true;
      }
      if (res && res.ok === false) {
        showToast(res.message || res.error || '保存助手偏好失败', 'error');
        return false;
      }
    }

    if (isVaultReady(state.vaultMeta)) {
      await chrome.storage.local.set({ [Core.COPILOT_SETTINGS_KEY]: next }).catch(() => {});
    }
    return true;
  }

  async function detectCopilotAgents(force = false) {
    if (state.copilot.agentsDetecting) return;
    state.copilot.agentsDetecting = true;
    renderAgentPicker();

    try {
      const res = await sendMessageWithTimeout({ type: 'copilot:detectAgents', force: Boolean(force) }, 10000);
      if (res && res.ok) {
        state.copilot.bridgeAvailable = res.bridgeAvailable !== false;
        state.copilot.hostVersion = String(res.hostVersion || res.bridgeVersion || '').trim();
        state.copilot.hostOutdated = Boolean(
          res.hostOutdated || res.code === 'host_outdated' || isHostVersionOutdated(state.copilot.hostVersion)
        );
        state.copilot.agents = Array.isArray(res.agents) ? res.agents : [];
        if (res.settings || res.copilotSettings) {
          state.copilot.settings = normalizeDashboardCopilotSettings(res.settings || res.copilotSettings);
        } else if (typeof res.preferredAgent === 'string' || typeof res.defaultResumeId === 'string') {
          state.copilot.settings = normalizeDashboardCopilotSettings({
            ...state.copilot.settings,
            ...(typeof res.preferredAgent === 'string' ? { preferredAgent: res.preferredAgent } : {}),
            ...(typeof res.defaultResumeId === 'string' ? { defaultResumeId: res.defaultResumeId } : {}),
          });
        }
        if (Array.isArray(res.resumes) && state.copilot.resumes.length === 0) {
          const normalized = sortResumesNewestFirst(res.resumes);
          if (normalized.length > 0) state.copilot.resumes = normalized;
        }
        syncCopilotFallbackNotice();
        const resolved = getSelectedAgent();
        if (resolved) state.copilot.selectedAgentId = resolved.id;
      } else if (res && (res.code === 'host_outdated' || res.hostOutdated)) {
        state.copilot.hostOutdated = true;
        state.copilot.hostVersion = String(res.hostVersion || '').trim();
        state.copilot.agents = [];
      } else {
        state.copilot.bridgeAvailable = false;
        state.copilot.agents = [];
      }
    } finally {
      state.copilot.agentsLoaded = true;
      state.copilot.agentsDetecting = false;
      renderCopilotSection(getActiveRecord());
    }
  }

  function normalizeActiveTaskEntry(item) {
    if (!item || typeof item !== 'object') return null;
    if (typeof item.scopeKey === 'string' && !item.scopeKey.startsWith('dashboard:')) return null;
    const jobId = String(item.jobId || '').trim();
    const task = String(item.task || '').trim();
    if (!jobId || !Core.TASK_TO_AI_KEY[task]) return null;
    const startedAt = Number.isFinite(item.startedAt) && item.startedAt > 0
      ? item.startedAt
      : (Number.isFinite(item.elapsedMs) ? Date.now() - item.elapsedMs : Date.now());
    return {
      requestId: String(item.requestId || '').trim(),
      requestKey: String(item.requestKey || item.scopeKey || `dashboard:${jobId}:${task}`).trim(),
      jobId,
      task,
      mode: item.mode || 'resume_jd',
      stage: String(item.stage || 'running'),
      attempt: Number.isFinite(item.attempt) && item.attempt > 0 ? item.attempt : 1,
      maxAttempts: Number.isFinite(item.maxAttempts) && item.maxAttempts > 0 ? item.maxAttempts : 3,
      startedAt,
      elapsedMs: Number.isFinite(item.elapsedMs) ? item.elapsedMs : Math.max(0, Date.now() - startedAt),
      message: String(item.message || '正在分析中…'),
    };
  }

  async function loadActiveCopilotTasks() {
    const res = await sendMessageWithTimeout({ type: 'copilot:getActive' }, 6000);
    if (!res?.ok) return;
    const rawTasks = Array.isArray(res.tasks)
      ? res.tasks
      : (Array.isArray(res.active)
        ? res.active
        : (res.tasks && typeof res.tasks === 'object' ? Object.values(res.tasks) : []));
    state.copilot.activeTasksByKey.clear();
    for (const raw of rawTasks) {
      const entry = normalizeActiveTaskEntry(raw);
      if (entry) {
        state.copilot.activeTasksByKey.set(copilotTaskKey(entry.jobId, entry.task), entry);
      }
    }
    syncCopilotTickTimer();
    renderCopilotSection(getActiveRecord());
  }

  function getActiveCopilotTask(jobId, task) {
    if (!jobId || !task) return null;
    return state.copilot.activeTasksByKey.get(copilotTaskKey(jobId, task)) || null;
  }

  function hasAnyActiveTaskForJob(jobId) {
    if (!jobId) return false;
    for (const entry of state.copilot.activeTasksByKey.values()) {
      if (entry.jobId === jobId) return true;
    }
    return false;
  }

  function syncCopilotTickTimer() {
    if (state.copilot.activeTasksByKey.size > 0) {
      if (!copilotTickTimer) {
        copilotTickTimer = setInterval(() => {
          if (state.copilot.activeTasksByKey.size === 0) {
            clearInterval(copilotTickTimer);
            copilotTickTimer = null;
            return;
          }
          const current = getActiveRecord();
          if (current && getActiveCopilotTask(current.id, state.copilot.activeTab)) {
            renderCopilotActionBar(current);
          }
        }, 1000);
      }
    } else if (copilotTickTimer) {
      clearInterval(copilotTickTimer);
      copilotTickTimer = null;
    }
  }

  function openResumeMenu() {
    closeAgentMenu();
    if (!els.aiResumeMenu || !els.aiResumePickerBtn) return;
    renderResumeMenuItems();
    els.aiResumeMenu.hidden = false;
    els.aiResumePickerBtn.setAttribute('aria-expanded', 'true');
  }

  function closeResumeMenu() {
    if (!els.aiResumeMenu || !els.aiResumePickerBtn) return;
    els.aiResumeMenu.hidden = true;
    els.aiResumePickerBtn.setAttribute('aria-expanded', 'false');
  }

  function openAgentMenu() {
    closeResumeMenu();
    if (!els.aiAgentMenu || !els.aiAgentPickerBtn) return;
    renderAgentMenuItems();
    els.aiAgentMenu.hidden = false;
    els.aiAgentPickerBtn.setAttribute('aria-expanded', 'true');
  }

  function closeAgentMenu() {
    if (!els.aiAgentMenu || !els.aiAgentPickerBtn) return;
    els.aiAgentMenu.hidden = true;
    els.aiAgentPickerBtn.setAttribute('aria-expanded', 'false');
  }

  function closeCopilotMenus() {
    closeResumeMenu();
    closeAgentMenu();
  }

  function openBossResumePage() {
    if (chrome.tabs?.create) {
      chrome.tabs.create({ url: RESUME_PAGE_URL }).catch(() => {
        window.open(RESUME_PAGE_URL, '_blank', 'noopener,noreferrer');
      });
    } else {
      window.open(RESUME_PAGE_URL, '_blank', 'noopener,noreferrer');
    }
  }

  function renderResumeMenuItems() {
    const frag = document.createDocumentFragment();
    const { resumes } = state.copilot;
    const selected = getSelectedResume();

    if (!resumes.length) {
      const empty = document.createElement('div');
      empty.className = 'ai-popover-empty';
      empty.textContent = '尚无已导入简历档案。请前往 BOSS 在线简历页导入 PDF。';
      frag.appendChild(empty);

      const importBtn = document.createElement('button');
      importBtn.type = 'button';
      importBtn.className = 'ai-popover-item is-action';
      importBtn.setAttribute('role', 'menuitem');
      importBtn.textContent = '前往 BOSS 简历页导入 PDF ↗';
      importBtn.addEventListener('click', () => {
        closeResumeMenu();
        openBossResumePage();
      });
      frag.appendChild(importBtn);
      els.aiResumeMenu.replaceChildren(frag);
      return;
    }

    for (const resume of resumes) {
      const isSelected = selected?.id === resume.id;
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = `ai-popover-item${isSelected ? ' is-selected' : ''}`;
      btn.setAttribute('role', 'menuitemradio');
      btn.setAttribute('aria-checked', isSelected ? 'true' : 'false');

      const main = document.createElement('span');
      main.className = 'ai-popover-item-main';

      const nameEl = document.createElement('span');
      nameEl.className = 'ai-popover-item-title';
      nameEl.textContent = resume.fileName || '简历档案';

      const subEl = document.createElement('span');
      subEl.className = 'ai-popover-item-sub';
      const ts = Math.max(resume.updatedAt || 0, resume.parsedAt || 0);
      subEl.textContent = ts ? `更新于 ${formatShortDate(ts)}` : '本地简历';

      main.append(nameEl, subEl);

      const check = document.createElement('span');
      check.className = 'ai-popover-check';
      check.setAttribute('aria-hidden', 'true');
      check.textContent = isSelected ? '✓' : '';

      btn.append(main, check);
      btn.addEventListener('click', async () => {
        closeResumeMenu();
        if (resume.id === state.copilot.settings.defaultResumeId && !state.copilot.resumeFallbackNotice) {
          return;
        }
        await saveCopilotSettings({ defaultResumeId: resume.id });
        renderCopilotSection(getActiveRecord());
        showToast(`已切换简历：${resume.fileName}`);
      });
      frag.appendChild(btn);
    }

    const divider = document.createElement('div');
    divider.className = 'ai-popover-divider';
    divider.setAttribute('aria-hidden', 'true');
    frag.appendChild(divider);

    const importMoreBtn = document.createElement('button');
    importMoreBtn.type = 'button';
    importMoreBtn.className = 'ai-popover-item is-action';
    importMoreBtn.setAttribute('role', 'menuitem');
    importMoreBtn.textContent = '导入或更新 PDF 简历 ↗';
    importMoreBtn.addEventListener('click', () => {
      closeResumeMenu();
      openBossResumePage();
    });
    frag.appendChild(importMoreBtn);

    els.aiResumeMenu.replaceChildren(frag);
  }

  function renderAgentMenuItems() {
    const frag = document.createDocumentFragment();
    const available = getAvailableAgents();
    const selected = getSelectedAgent();

    if (state.copilot.hostOutdated) {
      const warn = document.createElement('div');
      warn.className = 'ai-popover-notice is-warn';
      warn.textContent = `本地桥接版本${state.copilot.hostVersion ? ` (${state.copilot.hostVersion})` : ''}偏旧，请重跑 ${getInstallCommand()}，或先使用手动模式。`;
      frag.appendChild(warn);
    }

    if (!available.length) {
      const empty = document.createElement('div');
      empty.className = 'ai-popover-empty';
      empty.textContent = state.copilot.agentsDetecting
        ? '正在检测本机 CLI Agent…'
        : '未检测到可用本地 CLI Agent（agy / claude / codex / opencode / gemini），可先使用右侧「手动模式」。';
      frag.appendChild(empty);
    } else {
      for (const agent of available) {
        const isSelected = selected?.id === agent.id;
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = `ai-popover-item${isSelected ? ' is-selected' : ''}`;
        btn.setAttribute('role', 'menuitemradio');
        btn.setAttribute('aria-checked', isSelected ? 'true' : 'false');

        const main = document.createElement('span');
        main.className = 'ai-popover-item-main';

        const nameEl = document.createElement('span');
        nameEl.className = 'ai-popover-item-title';
        nameEl.textContent = agent.name || agent.id;

        const subEl = document.createElement('span');
        subEl.className = 'ai-popover-item-sub';
        subEl.textContent = agent.protocol ? `${String(agent.protocol).toUpperCase()} · ${agent.id}` : agent.id;

        main.append(nameEl, subEl);

        const check = document.createElement('span');
        check.className = 'ai-popover-check';
        check.setAttribute('aria-hidden', 'true');
        check.textContent = isSelected ? '✓' : '';

        btn.append(main, check);
        btn.addEventListener('click', async () => {
          closeAgentMenu();
          state.copilot.selectedAgentId = agent.id;
          await saveCopilotSettings({ preferredAgent: agent.id });
          renderCopilotSection(getActiveRecord());
          showToast(`已切换本地 Agent：${agent.name || agent.id}`);
        });
        frag.appendChild(btn);
      }
    }

    const divider = document.createElement('div');
    divider.className = 'ai-popover-divider';
    divider.setAttribute('aria-hidden', 'true');
    frag.appendChild(divider);

    const redetectBtn = document.createElement('button');
    redetectBtn.type = 'button';
    redetectBtn.className = 'ai-popover-item is-action';
    redetectBtn.setAttribute('role', 'menuitem');
    redetectBtn.textContent = state.copilot.agentsDetecting ? '正在检测…' : '重新检测本机 Agent';
    redetectBtn.disabled = state.copilot.agentsDetecting;
    redetectBtn.addEventListener('click', () => {
      closeAgentMenu();
      detectCopilotAgents(true);
    });
    frag.appendChild(redetectBtn);

    els.aiAgentMenu.replaceChildren(frag);
  }

  function renderResumePicker() {
    const selected = getSelectedResume();
    const hasResumes = state.copilot.resumes.length > 0;
    els.aiGoImportResumeBtn.hidden = hasResumes;

    if (!selected) {
      els.aiResumePickerText.textContent = '未导入简历';
      els.aiResumePickerBtn.classList.add('is-empty');
      els.aiResumePickerBtn.title = '尚无已导入简历，点击前往 BOSS 简历页导入 PDF';
    } else {
      const ts = Math.max(selected.updatedAt || 0, selected.parsedAt || 0);
      els.aiResumePickerText.textContent = selected.fileName || '简历档案';
      els.aiResumePickerBtn.classList.remove('is-empty');
      els.aiResumePickerBtn.title = ts
        ? `当前简历：${selected.fileName}（更新于 ${Core.formatDateTime(ts)}）`
        : `当前简历：${selected.fileName}`;
    }

    if (els.aiResumeMenu && !els.aiResumeMenu.hidden) {
      renderResumeMenuItems();
    }
  }

  function renderAgentPicker() {
    const selected = getSelectedAgent();
    if (state.copilot.agentsDetecting && !state.copilot.agentsLoaded) {
      els.aiAgentPickerText.textContent = '检测中…';
      els.aiAgentPickerBtn.classList.remove('is-empty', 'is-warn');
      els.aiAgentPickerBtn.title = '正在检测本机 CLI Agent';
    } else if (state.copilot.hostOutdated) {
      els.aiAgentPickerText.textContent = '桥接需升级';
      els.aiAgentPickerBtn.classList.remove('is-empty');
      els.aiAgentPickerBtn.classList.add('is-warn');
      els.aiAgentPickerBtn.title = `本地桥接版本过旧，请运行 ${getInstallCommand()}`;
    } else if (!selected) {
      els.aiAgentPickerText.textContent = '无可用 CLI';
      els.aiAgentPickerBtn.classList.remove('is-warn');
      els.aiAgentPickerBtn.classList.add('is-empty');
      els.aiAgentPickerBtn.title = '未检测到本地 CLI Agent，可使用右侧手动模式';
    } else {
      els.aiAgentPickerText.textContent = selected.name || selected.id;
      els.aiAgentPickerBtn.classList.remove('is-empty', 'is-warn');
      els.aiAgentPickerBtn.title = `当前偏好 Agent：${selected.name || selected.id}`;
    }

    if (els.aiAgentMenu && !els.aiAgentMenu.hidden) {
      renderAgentMenuItems();
    }
  }

  function getCopilotOutputForTab(record, tab) {
    if (!record?.ai) return null;
    const aiKey = Core.TASK_TO_AI_KEY[tab];
    return aiKey ? (record.ai[aiKey] || null) : null;
  }

  function getCopilotStaleInfo(record, output, selectedResume, resumes) {
    if (!record || !output) return null;
    const effectiveRecord = state.isDirty && record.id === state.selectedId
      ? (getDraftMergedRecord(record) || record)
      : record;
    const currentFp = Core.computeJdFingerprint(effectiveRecord);
    const reasons = [];

    if (output.jdFingerprint && currentFp && output.jdFingerprint !== currentFp) {
      reasons.push('JD 已更新 · 结果可能过期');
    } else if (!output.jdFingerprint && currentFp) {
      reasons.push('JD 已补充 · 可重新生成');
    }

    if (output.mode === 'jd_only') {
      if (Array.isArray(resumes) && resumes.length > 0) {
        reasons.push('已导入个人简历 · 可升级为个性化分析');
      }
    } else if (output.mode === 'resume_jd') {
      const originResume = output.resumeId
        ? resumes.find(item => item.id === output.resumeId)
        : null;
      if (output.resumeId && !originResume) {
        reasons.push('原简历已移除 · 结果可能过期');
      } else if (originResume && output.resumeUpdatedAt && originResume.updatedAt !== output.resumeUpdatedAt) {
        reasons.push('简历已更新 · 结果可能过期');
      } else if (selectedResume && output.resumeId && selectedResume.id !== output.resumeId) {
        reasons.push('已切换简历 · 结果可能过期');
      }
    }

    if (!reasons.length) return null;
    const isUpgradeOnly = output.mode === 'jd_only' && reasons.length === 1 && resumes.length > 0;
    return {
      isStale: true,
      isUpgrade: isUpgradeOnly,
      label: reasons[0],
      details: reasons.join('；'),
    };
  }

  function setCopilotActiveTab(tab) {
    if (!Core.TASK_TO_AI_KEY[tab]) return;
    state.copilot.activeTab = tab;
    renderCopilotSection(getActiveRecord());
  }

  function setCopilotManualOpen(open) {
    state.copilot.manualOpen = Boolean(open);
    els.aiManualPanel.hidden = !state.copilot.manualOpen;
    els.aiManualToggleBtn.setAttribute('aria-pressed', state.copilot.manualOpen ? 'true' : 'false');
    els.aiManualToggleBtn.classList.toggle('is-active', state.copilot.manualOpen);
  }

  function renderCopilotTabs() {
    const tabMap = [
      ['match', els.aiTabMatchBtn],
      ['greeting', els.aiTabGreetingBtn],
      ['interview', els.aiTabInterviewBtn],
    ];
    for (const [key, btn] of tabMap) {
      const active = state.copilot.activeTab === key;
      btn.classList.toggle('is-active', active);
      btn.setAttribute('aria-selected', active ? 'true' : 'false');
    }
  }

  function renderCopilotHeaderSummary(record) {
    const badge = els.aiSummaryBadge;
    const staleBadge = els.aiSummaryStaleBadge;
    badge.className = 'pill';
    staleBadge.hidden = true;

    if (!record) {
      badge.classList.add('pill-muted');
      badge.textContent = '未诊断';
      return;
    }

    if (hasAnyActiveTaskForJob(record.id)) {
      badge.classList.add('pill-accent');
      badge.textContent = '分析中…';
      return;
    }

    const match = record.ai?.match;
    const selectedResume = getSelectedResume();
    if (match && VERDICT_META[match.verdict]) {
      const info = VERDICT_META[match.verdict];
      badge.classList.add(`ai-verdict-${info.tone}`);
      badge.textContent = info.label;
      const matchStale = getCopilotStaleInfo(record, match, selectedResume, state.copilot.resumes);
      if (matchStale) {
        staleBadge.textContent = matchStale.isUpgrade ? '可升级' : '可能过期';
        staleBadge.title = matchStale.details;
        staleBadge.hidden = false;
      }
      return;
    }

    if (record.ai?.interview || record.ai?.greetings) {
      badge.classList.add('pill-info');
      badge.textContent = '已有 AI 建议';
      const activeOut = getCopilotOutputForTab(record, state.copilot.activeTab) || record.ai.interview || record.ai.greetings;
      const stale = getCopilotStaleInfo(record, activeOut, selectedResume, state.copilot.resumes);
      if (stale) {
        staleBadge.textContent = stale.isUpgrade ? '可升级' : '可能过期';
        staleBadge.title = stale.details;
        staleBadge.hidden = false;
      }
      return;
    }

    badge.classList.add('pill-muted');
    badge.textContent = '未诊断';
  }

  function formatCopilotStageText(taskEntry) {
    if (!taskEntry) return '';
    const sec = Math.max(0, Math.floor((Date.now() - taskEntry.startedAt) / 1000));
    const stageLabels = {
      starting: '正在启动本地 Agent',
      running: '本地 Agent 正在分析',
      validating: '正在校验结构化输出',
      repairing: '正在自动修正格式',
    };
    const base = taskEntry.message || stageLabels[taskEntry.stage] || '正在分析中';
    const attemptPart = taskEntry.attempt > 1 ? `（第 ${taskEntry.attempt}/${taskEntry.maxAttempts} 次）` : '';
    return `${base}${attemptPart} · ${sec}s`;
  }

  function progressPercentForTask(taskEntry) {
    if (!taskEntry) return 0;
    if (taskEntry.stage === 'starting') return 18;
    if (taskEntry.stage === 'validating') return 88;
    if (taskEntry.stage === 'repairing') return 72;
    const sec = Math.max(0, (Date.now() - taskEntry.startedAt) / 1000);
    return Math.min(82, Math.round(28 + sec * 1.4));
  }

  function renderCopilotActionBar(record) {
    const task = state.copilot.activeTab;
    const selectedResume = getSelectedResume();
    const selectedAgent = getSelectedAgent();
    const activeTask = record ? getActiveCopilotTask(record.id, task) : null;
    const output = getCopilotOutputForTab(record, task);
    const staleInfo = getCopilotStaleInfo(record, output, selectedResume, state.copilot.resumes);
    const errInfo = record ? state.copilot.errorsByKey.get(copilotTaskKey(record.id, task)) : null;

    // Primary Run & Stop buttons
    const isRunning = Boolean(activeTask);
    els.aiStopBtn.hidden = !isRunning;
    els.aiStopBtn.disabled = false;

    if (isRunning) {
      els.aiRunBtn.disabled = true;
      els.aiRunBtn.textContent = `${COPILOT_TASK_LABELS[task]}生成中…`;
    } else if (!selectedResume && task === 'greeting') {
      els.aiRunBtn.disabled = true;
      els.aiRunBtn.textContent = '需先导入个人简历';
    } else {
      els.aiRunBtn.disabled = !record;
      if (staleInfo?.isUpgrade) {
        els.aiRunBtn.textContent = '结合简历重新生成';
      } else if (output) {
        els.aiRunBtn.textContent = !selectedResume
          ? `重新仅拆解 JD`
          : `重新生成${COPILOT_TASK_LABELS[task]}`;
      } else if (!selectedResume) {
        els.aiRunBtn.textContent = task === 'match' ? '仅拆解 JD（未导入简历）' : '仅基于 JD 生成提纲';
      } else if (!selectedAgent && state.copilot.agentsLoaded) {
        els.aiRunBtn.textContent = `生成${COPILOT_TASK_LABELS[task]}（转手动）`;
      } else {
        els.aiRunBtn.textContent = `生成${COPILOT_TASK_LABELS[task]}`;
      }
    }

    // Stale warning badge (never auto-reruns)
    if (staleInfo && !isRunning) {
      els.aiStaleBadge.textContent = staleInfo.label;
      els.aiStaleBadge.title = staleInfo.details;
      els.aiStaleBadge.classList.toggle('is-upgrade', Boolean(staleInfo.isUpgrade));
      els.aiStaleBadge.hidden = false;
    } else {
      els.aiStaleBadge.textContent = '';
      els.aiStaleBadge.hidden = true;
    }

    // Progress track & live status line
    els.aiStatusLine.classList.remove('is-error', 'is-ok', 'is-running');
    if (isRunning) {
      els.aiStatusLine.textContent = formatCopilotStageText(activeTask);
      els.aiStatusLine.classList.add('is-running');
      els.aiProgressTrack.hidden = false;
      els.aiProgressFill.style.width = `${progressPercentForTask(activeTask)}%`;
    } else {
      els.aiProgressTrack.hidden = true;
      els.aiProgressFill.style.width = '0%';
      if (errInfo?.message) {
        els.aiStatusLine.textContent = errInfo.message;
        if (errInfo.code !== 'cancelled') {
          els.aiStatusLine.classList.add('is-error');
        }
      } else if (state.copilot.hostOutdated) {
        els.aiStatusLine.textContent = `本地桥接版本过旧，请运行 ${getInstallCommand()}，或先使用手动模式`;
        els.aiStatusLine.classList.add('is-error');
      } else if (state.copilot.resumeFallbackNotice) {
        els.aiStatusLine.textContent = state.copilot.resumeFallbackNotice;
      } else if (state.copilot.agentsLoaded && !selectedAgent) {
        els.aiStatusLine.textContent = '未检测到本地 CLI Agent，可展开右侧「手动模式」复制提示词使用';
      } else {
        els.aiStatusLine.textContent = '';
      }
    }

    // Manual mode hint text tailored to active tab
    if (els.aiManualHint) {
      if (task === 'greeting') {
        els.aiManualHint.textContent = !selectedResume
          ? '定制开场白需先导入个人简历；导入后可复制提示词或直接粘贴纯文本草稿'
          : '复制完整提示词发给任意模型，可粘贴返回的 JSON，或直接粘贴一条纯文本开场白草稿';
      } else {
        els.aiManualHint.textContent = !selectedResume
          ? '当前无简历，提示词将按「仅分析 JD」模式生成；发给任意模型后将返回的 JSON 粘贴到下方'
          : '复制完整提示词发给任意模型，再将返回的 JSON 粘贴到下方校验入库';
      }
    }
    els.aiCopyPromptBtn.disabled = !record || (task === 'greeting' && !selectedResume);
    els.aiApplyManualBtn.disabled = !record || (task === 'greeting' && !selectedResume);
  }

  function createCopilotFooter(output) {
    const footer = document.createElement('div');
    footer.className = 'ai-result-footer';

    const parts = [];
    if (output.mode === 'jd_only') {
      parts.push('模式：仅分析 JD（未结合简历）');
    } else if (output.resumeFileName) {
      parts.push(`简历：${output.resumeFileName}`);
    }
    if (output.agentLabel) {
      parts.push(`来源：${output.agentLabel}`);
    }
    if (output.generatedAt) {
      parts.push(`生成于 ${Core.formatDateTime(output.generatedAt)}`);
    }

    for (const part of parts) {
      const span = document.createElement('span');
      span.className = 'ai-footer-item';
      span.textContent = part;
      footer.appendChild(span);
    }
    return footer;
  }

  function createJdOnlyNoticeBanner(resumes) {
    const banner = document.createElement('div');
    banner.className = 'ai-jd-only-banner';

    const badge = document.createElement('span');
    badge.className = 'pill ai-verdict-jd-only';
    badge.textContent = '仅分析 JD（未结合简历）';
    banner.appendChild(badge);

    const text = document.createElement('span');
    text.className = 'ai-jd-only-text';
    text.textContent = resumes.length > 0
      ? '检测到已有个人简历，点击上方「结合简历重新生成」即可升级为个性化分析。'
      : '导入 PDF 简历后可升级为结合个人经历的个性化分析。';
    banner.appendChild(text);

    if (!resumes.length) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'btn btn-subtle btn-xs';
      btn.textContent = '去导入简历 ↗';
      btn.addEventListener('click', openBossResumePage);
      banner.appendChild(btn);
    }
    return banner;
  }

  function renderMatchResult(container, match, resumes) {
    const wrap = document.createElement('div');
    wrap.className = 'ai-result-stack';

    // Verdict hero card
    const hero = document.createElement('div');
    hero.className = 'ai-verdict-hero';

    const heroTop = document.createElement('div');
    heroTop.className = 'ai-verdict-hero-top';

    const verdictInfo = VERDICT_META[match.verdict] || VERDICT_META.jd_only;
    const verdictPill = document.createElement('span');
    verdictPill.className = `ai-verdict-pill ai-verdict-${verdictInfo.tone}`;
    verdictPill.textContent = verdictInfo.label;
    heroTop.appendChild(verdictPill);

    if (match.mode === 'jd_only') {
      const modeTag = document.createElement('span');
      modeTag.className = 'ai-mode-tag';
      modeTag.textContent = '仅分析 JD（未结合简历）';
      heroTop.appendChild(modeTag);
    }

    hero.appendChild(heroTop);

    const summaryEl = document.createElement('p');
    summaryEl.className = 'ai-verdict-summary';
    summaryEl.textContent = match.summary;
    hero.appendChild(summaryEl);

    if (match.mode === 'jd_only') {
      hero.appendChild(createJdOnlyNoticeBanner(resumes));
    }

    wrap.appendChild(hero);

    // Core requirements (primary for jd_only, or fallback if highlights empty)
    if (
      Array.isArray(match.coreRequirements) &&
      match.coreRequirements.length > 0 &&
      (match.mode === 'jd_only' || !Array.isArray(match.highlights) || match.highlights.length === 0)
    ) {
      const sec = document.createElement('div');
      sec.className = 'ai-block';

      const heading = document.createElement('h3');
      heading.className = 'ai-block-title';
      heading.textContent = '核心岗位要求拆解';
      sec.appendChild(heading);

      const list = document.createElement('ul');
      list.className = 'ai-bullet-list';
      for (const req of match.coreRequirements) {
        const li = document.createElement('li');
        li.textContent = req;
        list.appendChild(li);
      }
      sec.appendChild(list);
      wrap.appendChild(sec);
    }

    // Core Matching Evidence (requirement -> evidence two-column rows)
    if (match.mode === 'resume_jd' && Array.isArray(match.highlights) && match.highlights.length > 0) {
      const sec = document.createElement('div');
      sec.className = 'ai-block';

      const heading = document.createElement('h3');
      heading.className = 'ai-block-title';
      heading.textContent = '核心匹配证据';
      sec.appendChild(heading);

      const grid = document.createElement('div');
      grid.className = 'ai-pair-list';
      for (const item of match.highlights) {
        const card = document.createElement('div');
        card.className = 'ai-pair-card is-evidence';

        const left = document.createElement('div');
        left.className = 'ai-pair-col';
        const leftLabel = document.createElement('span');
        leftLabel.className = 'ai-pair-label';
        leftLabel.textContent = 'JD 要求';
        const leftText = document.createElement('p');
        leftText.className = 'ai-pair-text';
        leftText.textContent = item.requirement;
        left.append(leftLabel, leftText);

        const right = document.createElement('div');
        right.className = 'ai-pair-col';
        const rightLabel = document.createElement('span');
        rightLabel.className = 'ai-pair-label is-ok';
        rightLabel.textContent = '简历证据';
        const rightText = document.createElement('p');
        rightText.className = 'ai-pair-text';
        rightText.textContent = item.evidence;
        right.append(rightLabel, rightText);

        card.append(left, right);
        grid.appendChild(card);
      }
      sec.appendChild(grid);
      wrap.appendChild(sec);
    }

    // Key Gaps & Mitigation (two-column cards)
    if (match.mode === 'resume_jd' && Array.isArray(match.gaps) && match.gaps.length > 0) {
      const sec = document.createElement('div');
      sec.className = 'ai-block';

      const heading = document.createElement('h3');
      heading.className = 'ai-block-title';
      heading.textContent = '关键缺口与应对';
      sec.appendChild(heading);

      const grid = document.createElement('div');
      grid.className = 'ai-pair-list';
      for (const item of match.gaps) {
        const card = document.createElement('div');
        card.className = 'ai-pair-card is-gap';

        const left = document.createElement('div');
        left.className = 'ai-pair-col';
        const leftLabel = document.createElement('span');
        leftLabel.className = 'ai-pair-label is-warn';
        leftLabel.textContent = '能力缺口';
        const leftText = document.createElement('p');
        leftText.className = 'ai-pair-text';
        leftText.textContent = item.gap;
        left.append(leftLabel, leftText);

        const right = document.createElement('div');
        right.className = 'ai-pair-col';
        const rightLabel = document.createElement('span');
        rightLabel.className = 'ai-pair-label';
        rightLabel.textContent = '沟通 / 面试应对';
        const rightText = document.createElement('p');
        rightText.className = 'ai-pair-text';
        rightText.textContent = item.mitigation;
        right.append(rightLabel, rightText);

        card.append(left, right);
        grid.appendChild(card);
      }
      sec.appendChild(grid);
      wrap.appendChild(sec);
    }

    // Risks
    if (Array.isArray(match.risks) && match.risks.length > 0) {
      const sec = document.createElement('div');
      sec.className = 'ai-block';

      const heading = document.createElement('h3');
      heading.className = 'ai-block-title';
      heading.textContent = '风险与关注点';
      sec.appendChild(heading);

      const list = document.createElement('ul');
      list.className = 'ai-risk-list';
      for (const risk of match.risks) {
        const li = document.createElement('li');
        li.textContent = risk;
        list.appendChild(li);
      }
      sec.appendChild(list);
      wrap.appendChild(sec);
    }

    wrap.appendChild(createCopilotFooter(match));
    container.replaceChildren(wrap);
  }

  function renderGreetingResult(container, greetings) {
    const wrap = document.createElement('div');
    wrap.className = 'ai-result-stack';

    const metaRow = document.createElement('div');
    metaRow.className = 'ai-greeting-meta-row';

    const jdBadge = document.createElement('span');
    jdBadge.className = greetings.hasFullJd ? 'pill pill-ok' : 'pill pill-warn';
    jdBadge.textContent = greetings.hasFullJd
      ? '基于完整 JD 定制'
      : '未关联完整 JD · 基于公司与岗位名生成';
    metaRow.appendChild(jdBadge);

    const safeNote = document.createElement('span');
    safeNote.className = 'ai-safe-note';
    safeNote.textContent = '仅生成草稿供复制核对，绝不自动发送';
    metaRow.appendChild(safeNote);
    wrap.appendChild(metaRow);

    const list = document.createElement('div');
    list.className = 'ai-draft-list';
    for (const draft of greetings.drafts || []) {
      const card = document.createElement('div');
      card.className = 'ai-draft-card';

      const head = document.createElement('div');
      head.className = 'ai-draft-head';

      const left = document.createElement('div');
      left.className = 'ai-draft-title-group';

      const styleLabel = GREETING_STYLE_LABELS[draft.style] || '定制草稿';
      const stylePill = document.createElement('span');
      stylePill.className = 'pill pill-accent';
      stylePill.textContent = styleLabel;
      left.appendChild(stylePill);

      if (draft.label && draft.label !== styleLabel) {
        const labelEl = document.createElement('span');
        labelEl.className = 'ai-draft-label';
        labelEl.textContent = draft.label;
        left.appendChild(labelEl);
      }

      const lenEl = document.createElement('span');
      lenEl.className = 'ai-draft-len';
      lenEl.textContent = `${draft.text.length} 字`;
      left.appendChild(lenEl);

      const copyBtn = document.createElement('button');
      copyBtn.type = 'button';
      copyBtn.className = 'btn btn-subtle btn-xs';
      copyBtn.textContent = '复制开场白';
      copyBtn.addEventListener('click', async () => {
        try {
          await navigator.clipboard.writeText(draft.text);
          copyBtn.textContent = '已复制 ✓';
          showToast('已复制开场白，可粘贴核对后手动发送', 'ok');
          setTimeout(() => {
            copyBtn.textContent = '复制开场白';
          }, 1600);
        } catch {
          showToast('自动复制失败，请手动选中文本复制', 'error');
        }
      });

      head.append(left, copyBtn);

      const body = document.createElement('p');
      body.className = 'ai-draft-text';
      body.textContent = draft.text;

      card.append(head, body);
      list.appendChild(card);
    }

    wrap.appendChild(list);
    wrap.appendChild(createCopilotFooter(greetings));
    container.replaceChildren(wrap);
  }

  function renderInterviewResult(container, interview, resumes) {
    const wrap = document.createElement('div');
    wrap.className = 'ai-result-stack';

    if (interview.mode === 'jd_only') {
      wrap.appendChild(createJdOnlyNoticeBanner(resumes));
    }

    // 1. Focus Areas chips
    if (Array.isArray(interview.focusAreas) && interview.focusAreas.length > 0) {
      const sec = document.createElement('div');
      sec.className = 'ai-block';

      const heading = document.createElement('h3');
      heading.className = 'ai-block-title';
      heading.textContent = '岗位核心考察维度';
      sec.appendChild(heading);

      const chips = document.createElement('div');
      chips.className = 'ai-focus-chips';
      for (const area of interview.focusAreas) {
        const chip = document.createElement('span');
        chip.className = 'ai-focus-chip';
        chip.textContent = area;
        chips.appendChild(chip);
      }
      sec.appendChild(chips);
      wrap.appendChild(sec);
    }

    // 2. Deep-Dive Questions
    if (Array.isArray(interview.deepDiveQuestions) && interview.deepDiveQuestions.length > 0) {
      const sec = document.createElement('div');
      sec.className = 'ai-block';

      const heading = document.createElement('h3');
      heading.className = 'ai-block-title';
      heading.textContent = '深挖题与答题抓手';
      sec.appendChild(heading);

      const list = document.createElement('ol');
      list.className = 'ai-question-list';
      interview.deepDiveQuestions.forEach((item, index) => {
        const li = document.createElement('li');
        li.className = 'ai-question-card';

        const qHead = document.createElement('div');
        qHead.className = 'ai-question-head';

        const num = document.createElement('span');
        num.className = 'ai-question-index';
        num.textContent = `Q${index + 1}`;

        const qText = document.createElement('span');
        qText.className = 'ai-question-text';
        qText.textContent = item.question;

        qHead.append(num, qText);
        li.appendChild(qHead);

        if (item.resumeAnchor) {
          const anchorRow = document.createElement('div');
          anchorRow.className = 'ai-question-detail';
          const label = document.createElement('span');
          label.className = 'ai-detail-tag is-anchor';
          label.textContent = '简历锚点';
          const text = document.createElement('span');
          text.textContent = item.resumeAnchor;
          anchorRow.append(label, text);
          li.appendChild(anchorRow);
        }

        if (item.angle) {
          const angleRow = document.createElement('div');
          angleRow.className = 'ai-question-detail';
          const label = document.createElement('span');
          label.className = 'ai-detail-tag';
          label.textContent = '答题切入';
          const text = document.createElement('span');
          text.textContent = item.angle;
          angleRow.append(label, text);
          li.appendChild(angleRow);
        }

        list.appendChild(li);
      });
      sec.appendChild(list);
      wrap.appendChild(sec);
    }

    // 3. Weakness Defenses
    if (Array.isArray(interview.weaknessDefenses) && interview.weaknessDefenses.length > 0) {
      const sec = document.createElement('div');
      sec.className = 'ai-block';

      const heading = document.createElement('h3');
      heading.className = 'ai-block-title';
      heading.textContent = '短板追问与防守口径';
      sec.appendChild(heading);

      const grid = document.createElement('div');
      grid.className = 'ai-pair-list';
      for (const item of interview.weaknessDefenses) {
        const card = document.createElement('div');
        card.className = 'ai-pair-card is-gap';

        const left = document.createElement('div');
        left.className = 'ai-pair-col';
        const leftLabel = document.createElement('span');
        leftLabel.className = 'ai-pair-label is-warn';
        leftLabel.textContent = '可能追问';
        const leftText = document.createElement('p');
        leftText.className = 'ai-pair-text';
        leftText.textContent = item.point;
        left.append(leftLabel, leftText);

        const right = document.createElement('div');
        right.className = 'ai-pair-col';
        const rightLabel = document.createElement('span');
        rightLabel.className = 'ai-pair-label';
        rightLabel.textContent = '防守口径';
        const rightText = document.createElement('p');
        rightText.className = 'ai-pair-text';
        rightText.textContent = item.defense;
        right.append(rightLabel, rightText);

        card.append(left, right);
        grid.appendChild(card);
      }
      sec.appendChild(grid);
      wrap.appendChild(sec);
    }

    // 4. Reverse Questions
    if (Array.isArray(interview.reverseQuestions) && interview.reverseQuestions.length > 0) {
      const sec = document.createElement('div');
      sec.className = 'ai-block';

      const heading = document.createElement('h3');
      heading.className = 'ai-block-title';
      heading.textContent = '建议反问清单';
      sec.appendChild(heading);

      const list = document.createElement('ul');
      list.className = 'ai-bullet-list';
      for (const q of interview.reverseQuestions) {
        const li = document.createElement('li');
        li.textContent = q;
        list.appendChild(li);
      }
      sec.appendChild(list);
      wrap.appendChild(sec);
    }

    wrap.appendChild(createCopilotFooter(interview));
    container.replaceChildren(wrap);
  }

  function renderCopilotEmptyState(container, record, task, selectedResume) {
    const box = document.createElement('div');
    box.className = 'ai-empty-state';

    if (!selectedResume && task === 'greeting') {
      const title = document.createElement('div');
      title.className = 'ai-empty-title';
      title.textContent = '定制开场白需先导入个人简历';

      const desc = document.createElement('p');
      desc.className = 'ai-empty-desc';
      desc.textContent = '开场白需要结合你的项目亮点与真实经历，暂不支持无简历纯 JD 生成。请先前往 BOSS 在线简历页导入 PDF 简历，或暂时使用聊天页静态模板。';

      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'btn btn-primary btn-xs';
      btn.textContent = '前往 BOSS 简历页导入 PDF ↗';
      btn.addEventListener('click', openBossResumePage);

      box.append(title, desc, btn);
      container.replaceChildren(box);
      return;
    }

    if (!selectedResume) {
      const badge = document.createElement('span');
      badge.className = 'pill ai-verdict-jd-only';
      badge.textContent = '仅分析 JD（未结合简历）';
      box.appendChild(badge);
    }

    const title = document.createElement('div');
    title.className = 'ai-empty-title';
    const desc = document.createElement('p');
    desc.className = 'ai-empty-desc';

    if (task === 'match') {
      title.textContent = selectedResume ? '尚未生成岗位匹配诊断' : '尚无简历，可先执行纯 JD 拆解';
      desc.textContent = selectedResume
        ? `将结合「${selectedResume.fileName}」与当前岗位 JD，输出定性匹配档位、核心匹配证据、能力缺口与风险提示。`
        : '当前将仅拆解 JD 核心要求与风险点（不编造个人经历）；导入 PDF 简历后可一键升级为个性化诊断。';
    } else if (task === 'greeting') {
      const hasFullJd = Boolean(record?.jdText && record.jdText.trim().length >= 20);
      title.textContent = '尚未生成定制开场白';
      desc.textContent = hasFullJd
        ? `将结合「${selectedResume.fileName}」与完整 JD 生成 2–3 条差异化中文开场白，生成后同步可供 BOSS 沟通页一键填入。`
        : `当前岗位暂无完整 JD，将基于公司与岗位名结合「${selectedResume.fileName}」生成开场白（建议先补充 JD 获得更佳效果）。`;
    } else {
      title.textContent = selectedResume ? '尚未生成单岗面试准备提纲' : '尚无简历，可先生成纯 JD 考察提纲';
      desc.textContent = selectedResume
        ? `将结合「${selectedResume.fileName}」与岗位 JD 提炼考察维度、简历深挖题、短板防守口径与反问清单；生成后可一键追加到面试笔记。`
        : '当前仅根据 JD 拆解考察维度、通用追问与反问清单（不虚构简历锚点）；导入简历后可随时升级。';
    }

    box.append(title, desc);
    if (!selectedResume) {
      const importBtn = document.createElement('button');
      importBtn.type = 'button';
      importBtn.className = 'btn btn-subtle btn-xs';
      importBtn.textContent = '去 BOSS 简历页导入 PDF ↗';
      importBtn.addEventListener('click', openBossResumePage);
      box.appendChild(importBtn);
    }
    container.replaceChildren(box);
  }

  function renderCopilotResult(record) {
    const task = state.copilot.activeTab;
    const output = getCopilotOutputForTab(record, task);
    const selectedResume = getSelectedResume();
    const showAppendMemo = Boolean(record && task === 'interview' && record.ai?.interview);

    els.aiAppendMemoBtn.hidden = !showAppendMemo;
    els.aiResultFooterActions.hidden = !showAppendMemo;

    if (!record) {
      els.aiResultContainer.replaceChildren();
      return;
    }

    if (!output) {
      renderCopilotEmptyState(els.aiResultContainer, record, task, selectedResume);
      return;
    }

    if (task === 'match') {
      renderMatchResult(els.aiResultContainer, output, state.copilot.resumes);
    } else if (task === 'greeting') {
      renderGreetingResult(els.aiResultContainer, output);
    } else {
      renderInterviewResult(els.aiResultContainer, output, state.copilot.resumes);
    }
  }

  function renderCopilotSection(record) {
    renderResumePicker();
    renderAgentPicker();
    renderCopilotTabs();
    setCopilotManualOpen(state.copilot.manualOpen);
    renderCopilotHeaderSummary(record);
    renderCopilotActionBar(record);
    renderCopilotResult(record);
  }

  function formatCopilotErrorMessage(code, rawMessage) {
    switch (code) {
      case 'cancelled':
        return '已停止生成';
      case 'host_outdated':
        return `本地桥接版本过旧，请重跑 ${getInstallCommand()}，或先使用手动模式`;
      case 'quota_exceeded':
        return '当前 Agent 额度已用尽或触发限流，请切换其他 Agent 或使用手动模式';
      case 'auth_required':
        return '当前 Agent 尚未登录或登录失效，请先在终端登录，或切换其他 Agent / 手动模式';
      case 'timeout':
        return '本地 Agent 响应超时，可重试、切换 Agent 或使用手动模式';
      case 'binary_missing':
        return '未找到所选 Agent 可执行文件，请重新检测或切换其他 Agent';
      case 'vault_not_ready':
        return '请先完成本地目录绑定后再使用 AI 助手';
      default:
        return rawMessage || '生成失败，请重试或切换手动模式';
    }
  }

  async function handleRunCopilot() {
    if (!isVaultReady(state.vaultMeta)) {
      showToast('请先完成本机桥接与目录绑定后再使用 AI 助手', 'error');
      return;
    }
    let current = getActiveRecord();
    if (!current) return;

    if (state.isDirty) {
      current = await persistActiveEditorEdits(true);
      if (!current || state.selectedId !== current.id) return;
    }

    const task = state.copilot.activeTab;
    const selectedResume = getSelectedResume();
    const mode = selectedResume ? 'resume_jd' : (task === 'greeting' ? null : 'jd_only');
    if (!mode) {
      showToast('定制开场白需先导入个人简历，请前往 BOSS 简历页导入 PDF', 'error');
      return;
    }

    if ((task === 'match' || task === 'interview') && !current.jdText.trim()) {
      showToast('当前岗位暂无 JD 原文，请先在下方「JD 原文备份」补充后再分析', 'error', 4200);
      if (els.editorJdDetails) els.editorJdDetails.open = true;
      els.editorJdText?.focus();
      return;
    }

    if (task === 'greeting' && !current.jdText.trim() && !current.title.trim() && !current.company.trim()) {
      showToast('请至少填写岗位名称或公司后再生成开场白', 'error');
      return;
    }

    if (state.copilot.hostOutdated) {
      setCopilotManualOpen(true);
      showToast(`本地桥接版本偏旧，请重跑 ${getInstallCommand()}，已为你展开手动模式`, 'error', 4800);
      return;
    }

    const selectedAgent = getSelectedAgent();
    if (!selectedAgent) {
      setCopilotManualOpen(true);
      showToast('未检测到本地 CLI Agent，已为你展开手动模式', 'default', 3600);
      return;
    }

    const key = copilotTaskKey(current.id, task);
    const requestKey = `dashboard:${current.id}:${task}`;
    state.copilot.errorsByKey.delete(key);
    state.copilot.activeTasksByKey.set(key, {
      requestId: '',
      requestKey,
      jobId: current.id,
      task,
      mode,
      stage: 'starting',
      attempt: 1,
      maxAttempts: 3,
      startedAt: Date.now(),
      elapsedMs: 0,
      message: `正在调用 ${selectedAgent.name || selectedAgent.id}…`,
    });
    syncCopilotTickTimer();
    renderCopilotSection(current);

    const res = await sendMessageWithTimeout({
      type: 'copilot:run',
      task,
      mode,
      jobId: current.id,
      resumeId: mode === 'resume_jd' ? selectedResume.id : '',
      agentId: selectedAgent.id,
      requestKey,
    }, 15000);

    if (!res?.ok) {
      state.copilot.activeTasksByKey.delete(key);
      syncCopilotTickTimer();
      const code = res?.code || res?.error || 'run_failed';
      if (code === 'host_outdated') {
        state.copilot.hostOutdated = true;
        setCopilotManualOpen(true);
      }
      const message = formatCopilotErrorMessage(code, res?.message || res?.error);
      state.copilot.errorsByKey.set(key, { code, message });
      renderCopilotSection(getActiveRecord());
      showToast(message, 'error', 4600);
      return;
    }

    const existingTask = state.copilot.activeTasksByKey.get(key);
    if (existingTask && res.requestId) {
      existingTask.requestId = res.requestId;
    }
    if (res.done || res.data) {
      handleCopilotDoneMessage({
        type: 'copilot:done',
        requestId: res.requestId || existingTask?.requestId || '',
        scopeKey: requestKey,
        jobId: current.id,
        task,
        mode,
        ok: true,
        data: res.data,
        record: res.record,
      });
    }
  }

  async function handleStopCopilot() {
    const current = getActiveRecord();
    if (!current) return;
    const task = state.copilot.activeTab;
    const key = copilotTaskKey(current.id, task);
    const activeTask = state.copilot.activeTasksByKey.get(key);
    if (!activeTask) return;

    els.aiStopBtn.disabled = true;
    els.aiStatusLine.textContent = '正在停止…';

    const res = await sendMessageWithTimeout({
      type: 'copilot:cancel',
      requestId: activeTask.requestId || '',
      scopeKey: activeTask.requestKey || `dashboard:${current.id}:${task}`,
      jobId: current.id,
      task,
    }, 6000);

    if (res?.ok || !state.copilot.activeTasksByKey.has(key)) {
      state.copilot.activeTasksByKey.delete(key);
      state.copilot.errorsByKey.set(key, { code: 'cancelled', message: '已停止生成' });
      syncCopilotTickTimer();
      renderCopilotSection(getActiveRecord());
      showToast('已停止当前生成任务');
    } else {
      els.aiStopBtn.disabled = false;
      renderCopilotActionBar(getActiveRecord());
    }
  }

  async function handleCopyCopilotPrompt() {
    const base = getActiveRecord();
    if (!CopilotSchema) return;
    const task = state.copilot.activeTab;
    const adhoc = task === 'greeting' && state.copilot.adhocGreeting ? state.copilot.adhocGreeting : null;
    if (!base && !adhoc) return;
    const current = adhoc
      ? { id: '', company: adhoc.company, title: adhoc.title, salary: '', area: '', jdText: '', annotations: [] }
      : (state.isDirty ? (getDraftMergedRecord(base) || base) : base);
    const selectedResume = getSelectedResume();
    const mode = selectedResume ? 'resume_jd' : (task === 'greeting' ? null : 'jd_only');
    if (!mode) {
      showToast('定制开场白需先导入个人简历', 'error');
      return;
    }

    try {
      const jobCtx = CopilotSchema.serializeJobForCopilot(current);
      const prompt = CopilotSchema.buildCopilotPrompt(task, mode, {
        job: current,
        resume: selectedResume,
      });
      await navigator.clipboard.writeText(prompt);
      if (adhoc) {
        const label = [adhoc.company, adhoc.title].filter(Boolean).join(' · ') || '当前聊天会话';
        showToast(`已复制「${label}」的开场白提示词，可回聊天页粘贴结果`, 'ok', 4200);
        return;
      }
      state.copilot.lastManualPromptMeta = {
        jobId: current.id,
        task,
        mode,
        resumeId: mode === 'resume_jd' && selectedResume ? selectedResume.id : '',
        resumeFileName: mode === 'resume_jd' && selectedResume ? selectedResume.fileName : '',
        resumeUpdatedAt: mode === 'resume_jd' && selectedResume
          ? Math.max(selectedResume.updatedAt || 0, selectedResume.parsedAt || 0)
          : 0,
        jdFingerprint: Core.computeJdFingerprint(current),
        hasFullJd: Boolean(jobCtx.hasFullJd),
      };
      showToast('已复制完整提示词，发给任意大模型后将结果粘贴回下方', 'ok', 3600);
    } catch (err) {
      showToast(`复制提示词失败：${err?.message || '请重试'}`, 'error');
    }
  }

  async function handleApplyManualCopilot() {
    if (!isVaultReady(state.vaultMeta)) {
      showToast('请先完成本机桥接与目录绑定后再保存数据', 'error');
      return;
    }
    let current = getActiveRecord();
    if (!current || !CopilotSchema) return;

    if (state.isDirty) {
      current = await persistActiveEditorEdits(true);
      if (!current || state.selectedId !== current.id) return;
    }

    const targetId = current.id;
    const task = state.copilot.activeTab;
    const selectedResume = getSelectedResume();
    const mode = selectedResume ? 'resume_jd' : (task === 'greeting' ? null : 'jd_only');
    if (!mode) {
      showToast('定制开场白需先导入个人简历', 'error');
      return;
    }

    const rawText = els.aiManualInput.value;
    const promptSnapshot = state.copilot.lastManualPromptMeta;
    const useSnapshot = Boolean(
      promptSnapshot &&
      promptSnapshot.jobId === targetId &&
      promptSnapshot.task === task &&
      promptSnapshot.mode === mode
    );
    const jobCtx = useSnapshot ? null : CopilotSchema.serializeJobForCopilot(current);
    const meta = {
      resumeId: useSnapshot
        ? promptSnapshot.resumeId
        : (mode === 'resume_jd' && selectedResume ? selectedResume.id : ''),
      resumeFileName: useSnapshot
        ? promptSnapshot.resumeFileName
        : (mode === 'resume_jd' && selectedResume ? selectedResume.fileName : ''),
      resumeUpdatedAt: useSnapshot
        ? promptSnapshot.resumeUpdatedAt
        : (mode === 'resume_jd' && selectedResume
          ? Math.max(selectedResume.updatedAt || 0, selectedResume.parsedAt || 0)
          : 0),
      jdFingerprint: useSnapshot ? promptSnapshot.jdFingerprint : Core.computeJdFingerprint(current),
      generatedAt: Date.now(),
      agentLabel: '手动导入',
      ...(task === 'greeting'
        ? { hasFullJd: useSnapshot ? Boolean(promptSnapshot.hasFullJd) : Boolean(jobCtx?.hasFullJd) }
        : {}),
    };

    const parsed = CopilotSchema.parseManualCopilotInput(task, mode, rawText, meta);
    const key = copilotTaskKey(targetId, task);
    if (!parsed.ok) {
      const errSummary = (parsed.errors || [])
        .slice(0, 3)
        .map(item => `${item.path}: ${item.message}`)
        .join('；');
      const msg = errSummary ? `校验未通过：${errSummary}` : '粘贴内容未通过格式校验，请检查 JSON 结构';
      state.copilot.errorsByKey.set(key, { code: 'validation_failed', message: msg });
      if (state.selectedId === targetId) {
        renderCopilotActionBar(current);
      }
      showToast(msg, 'error', 4800);
      return;
    }

    const saved = await saveJobRecord(current, {
      createIfMissing: false,
      setAiSlot: { task, value: parsed.data },
    });
    if (!saved) return;

    if (useSnapshot && state.copilot.lastManualPromptMeta === promptSnapshot) {
      state.copilot.lastManualPromptMeta = null;
    }
    state.copilot.errorsByKey.delete(key);
    renderRecordsList();
    if (state.selectedId === saved.id) {
      els.aiManualInput.value = '';
      setCopilotManualOpen(false);
      renderEditor(saved, { preserveDraft: state.isDirty });
    }
    const warnSuffix = parsed.warnings?.length ? '（超长文本已自动裁剪）' : '';
    showToast(`校验通过，已保存${COPILOT_TASK_LABELS[task]}${warnSuffix}`, 'ok', 3400);
  }

  function formatInterviewMemoMarkdown(interview) {
    if (!interview) return '';
    const lines = ['## AI 面试准备提纲'];
    if (interview.mode === 'jd_only') {
      lines.push('', '> 仅基于 JD 拆解（未结合简历）');
    }
    if (Array.isArray(interview.focusAreas) && interview.focusAreas.length > 0) {
      lines.push('', '### 岗位核心考察维度', ...interview.focusAreas.map(item => `- ${item}`));
    }
    if (Array.isArray(interview.deepDiveQuestions) && interview.deepDiveQuestions.length > 0) {
      lines.push('', '### 深挖题与答题抓手');
      for (const q of interview.deepDiveQuestions) {
        const sub = [`- **${q.question}**`];
        if (q.resumeAnchor) sub.push(`  - 简历锚点：${q.resumeAnchor}`);
        if (q.angle) sub.push(`  - 答题切入点：${q.angle}`);
        lines.push(sub.join('\n'));
      }
    }
    if (Array.isArray(interview.weaknessDefenses) && interview.weaknessDefenses.length > 0) {
      lines.push('', '### 短板追问与防守口径');
      for (const w of interview.weaknessDefenses) {
        lines.push(`- **${w.point}**：${w.defense}`);
      }
    }
    if (Array.isArray(interview.reverseQuestions) && interview.reverseQuestions.length > 0) {
      lines.push('', '### 建议反问清单', ...interview.reverseQuestions.map(item => `- ${item}`));
    }
    return lines.join('\n');
  }

  async function handleAppendInterviewToMemo() {
    if (!isVaultReady(state.vaultMeta)) {
      showToast('请先完成本机桥接与目录绑定后再保存数据', 'error');
      return;
    }
    let current = getActiveRecord();
    if (!current?.ai?.interview) return;

    if (state.isDirty) {
      current = await persistActiveEditorEdits(true);
      if (!current?.ai?.interview || state.selectedId !== current.id) return;
    }

    const section = formatInterviewMemoMarkdown(current.ai.interview);
    if (!section) return;

    const targetId = current.id;
    els.aiAppendMemoBtn.disabled = true;
    try {
      let saved = null;
      if (typeof chrome.runtime?.sendMessage === 'function') {
        const res = await sendMessageWithTimeout({
          type: 'job:mutate',
          jobId: targetId,
          createIfMissing: false,
          appendMemoSection: section,
        }, 10000);
        if (!res?.ok) {
          showToast(res?.message || res?.error || '追加到面试笔记失败', 'error');
          return;
        }
        if (res.skipped || res.deleted || res.record === null) {
          state.recordsById.delete(targetId);
          rebuildSortedRecords();
          renderRecordsList();
          showToast('该岗位已删除，无法追加面试笔记', 'error');
          return;
        }
        const existingMemo = (current.memo || '').trim();
        const fallbackMemo = existingMemo ? `${existingMemo}\n\n${section}` : section;
        saved = Core.normalizeJobRecord(
          res.record || res.job || { ...current, memo: fallbackMemo, updatedAt: Date.now() },
          targetId
        );
      } else {
        const existingMemo = (current.memo || '').trim();
        const nextMemo = existingMemo ? `${existingMemo}\n\n${section}` : section;
        saved = await saveJobRecord(current, {
          createIfMissing: false,
          patch: { memo: nextMemo, updatedAt: Date.now() },
        });
      }

      if (!saved) return;
      state.recordsById.set(saved.id, saved);
      rebuildSortedRecords();
      renderRecordsList();
      if (state.selectedId === saved.id) {
        if (!state.dirtyFields.has('memo')) {
          els.editorMemo.value = saved.memo || '';
        }
        if (state.dirtyFields.size === 0) {
          setDirty(false);
          renderEditor(saved);
        } else {
          renderEditor(saved, { preserveDraft: true });
        }
      }
      showToast('已追加面试提纲到面试笔记（原笔记已保留）', 'ok', 3400);
    } finally {
      els.aiAppendMemoBtn.disabled = false;
    }
  }

  function handleCopilotProgressMessage(msg) {
    if (typeof msg?.scopeKey === 'string' && !msg.scopeKey.startsWith('dashboard:')) return;
    const entry = normalizeActiveTaskEntry(msg);
    if (!entry) return;
    const key = copilotTaskKey(entry.jobId, entry.task);
    const prev = state.copilot.activeTasksByKey.get(key);
    if (prev && prev.requestId && entry.requestId && prev.requestId !== entry.requestId) {
      return;
    }
    state.copilot.activeTasksByKey.set(key, {
      ...(prev || {}),
      ...entry,
      startedAt: prev?.startedAt || entry.startedAt,
    });
    syncCopilotTickTimer();

    if (entry.jobId === state.selectedId) {
      const current = getActiveRecord();
      renderCopilotHeaderSummary(current);
      if (entry.task === state.copilot.activeTab) {
        renderCopilotActionBar(current);
      }
    }
  }

  function handleCopilotDoneMessage(msg) {
    if (typeof msg?.scopeKey === 'string' && !msg.scopeKey.startsWith('dashboard:')) return;
    const jobId = String(msg?.jobId || '').trim();
    const task = String(msg?.task || '').trim();
    if (!jobId || !Core.TASK_TO_AI_KEY[task]) return;
    const key = copilotTaskKey(jobId, task);
    const activeTask = state.copilot.activeTasksByKey.get(key);
    if (activeTask && activeTask.requestId && msg.requestId && activeTask.requestId !== msg.requestId) {
      return;
    }
    state.copilot.activeTasksByKey.delete(key);
    syncCopilotTickTimer();

    if (msg.ok) {
      state.copilot.errorsByKey.delete(key);
      if (msg.record) {
        const normalized = Core.normalizeJobRecord(msg.record, jobId);
        if (normalized) {
          state.recordsById.set(normalized.id, normalized);
          rebuildSortedRecords();
        }
      } else if (msg.data && state.recordsById.has(jobId)) {
        const existing = state.recordsById.get(jobId);
        const aiKey = Core.TASK_TO_AI_KEY[task];
        const merged = Core.normalizeJobRecord({
          ...existing,
          ai: { ...(existing.ai || {}), [aiKey]: msg.data },
        }, jobId);
        if (merged) {
          state.recordsById.set(merged.id, merged);
          rebuildSortedRecords();
        }
      }

      renderRecordsList();
      const targetRecord = state.recordsById.get(jobId);
      if (jobId === state.selectedId) {
        renderCopilotSection(getActiveRecord());
        showToast(`${COPILOT_TASK_LABELS[task]}已生成`, 'ok');
      } else if (targetRecord) {
        showToast(`「${targetRecord.title || '岗位'}」的${COPILOT_TASK_LABELS[task]}已完成`, 'ok', 3600);
      }
      return;
    }

    const code = msg.code || msg.error || 'run_failed';
    if (code === 'host_outdated') {
      state.copilot.hostOutdated = true;
    }
    const errMsg = formatCopilotErrorMessage(code, msg.message || msg.error);
    state.copilot.errorsByKey.set(key, { code, message: errMsg });

    if (jobId === state.selectedId) {
      renderCopilotSection(getActiveRecord());
      if (code !== 'cancelled') {
        showToast(errMsg, 'error', 4600);
      }
    }
  }

  function renderEditor(record, options = {}) {
    const { preserveDraft = false } = options;

    if (!record) {
      els.editorView.hidden = true;
      els.editorEmpty.hidden = false;
      els.editorEmptyDemoBtn.hidden = state.records.length > 0;
      els.editorDeleteConfirm.hidden = true;
      setDirty(false);
      return;
    }

    els.editorEmpty.hidden = true;
    els.editorView.hidden = false;
    els.editorDeleteConfirm.hidden = true;

    if (!preserveDraft) {
      for (const [fieldName, getInput] of EDITOR_DRAFT_FIELDS) {
        const input = getInput();
        if (input) input.value = record[fieldName] || '';
      }
      updateJdLengthBadge(record.jdText);
      setDirty(false);
    } else {
      for (const [fieldName, getInput] of EDITOR_DRAFT_FIELDS) {
        if (state.dirtyFields.has(fieldName)) continue;
        const input = getInput();
        if (input) input.value = record[fieldName] || '';
      }
      if (!state.dirtyFields.has('jdText')) {
        updateJdLengthBadge(record.jdText);
      }
    }

    if (record.hrActive) {
      els.editorHrActive.textContent = record.hrActive;
      els.editorHrActive.hidden = false;
    } else {
      els.editorHrActive.textContent = '';
      els.editorHrActive.hidden = true;
    }

    const rawUrl = safeHttpUrl(record.url);
    const isSyntheticUrl =
      (record.id.startsWith('manual-') || record.id.startsWith('demo-')) &&
      rawUrl === `https://www.zhipin.com/job_detail/${record.id}.html`;
    const validUrl = isSyntheticUrl ? '' : rawUrl;
    if (validUrl) {
      els.editorOpenUrlBtn.href = validUrl;
      els.editorOpenUrlBtn.hidden = false;
    } else {
      els.editorOpenUrlBtn.removeAttribute('href');
      els.editorOpenUrlBtn.hidden = true;
    }

    els.editorUpdatedAt.textContent = record.updatedAt
      ? `最近更新：${Core.formatDateTime(record.updatedAt)}`
      : '';

    renderStageSelector(record.stage);
    renderCopilotSection(record);
    renderAnnotations(record);
    renderHistory(record);
  }

  /* ---------- Editor Actions ---------- */

  async function selectJob(id, options = {}) {
    const { updateHash = true } = options;
    if (id === state.selectedId) return false;

    if (state.isDirty && getActiveRecord()) {
      const flushed = await persistActiveEditorEdits(true);
      if (!flushed) return false;
    }

    closeCopilotMenus();
    state.copilot.adhocGreeting = null;
    if (els.aiManualInput) {
      els.aiManualInput.value = '';
    }

    const target = id ? state.recordsById.get(id) || null : null;
    state.selectedId = target ? target.id : null;

    if (updateHash) {
      setHashJobId(state.selectedId);
    }

    renderRecordsList();
    renderEditor(target);
    return true;
  }

  async function persistActiveEditorEdits(silent = false) {
    const current = getActiveRecord();
    if (!current) return null;

    const fieldsToSave = new Set(state.dirtyFields);
    if (!state.isDirty || fieldsToSave.size === 0) {
      if (!silent) showToast('当前没有待保存的修改');
      return current;
    }

    const rawSnapshot = getDraftPatchFromEditor(fieldsToSave);
    const merged = getDraftMergedRecord(current);
    if (!merged) return null;
    const updatedAt = Date.now();
    merged.updatedAt = updatedAt;

    const patch = { updatedAt };
    for (const fieldName of fieldsToSave) {
      patch[fieldName] = merged[fieldName];
    }

    const saved = await saveJobRecord(merged, {
      createIfMissing: false,
      patch,
    });
    if (!saved) return null;

    renderHeaderCount();
    renderFunnelStrip();
    renderRecordsList();
    if (state.selectedId === saved.id) {
      clearSavedDirtyFields(rawSnapshot);
      renderEditor(saved, { preserveDraft: state.isDirty });
    }

    if (!silent) {
      showToast('已保存岗位档案', 'ok');
    }
    return saved;
  }

  async function handleStageTransition(nextStage) {
    const current = getActiveRecord();
    if (!current || current.stage === nextStage) return;

    const fieldsToSave = state.isDirty ? new Set(state.dirtyFields) : new Set();
    const rawSnapshot = fieldsToSave.size > 0 ? getDraftPatchFromEditor(fieldsToSave) : {};
    const base = fieldsToSave.size > 0 ? getDraftMergedRecord(current) : current;
    const transitioned = Core.transitionJobStage(base, nextStage, Date.now());
    if (!transitioned) return;

    const patch = {
      stage: transitioned.stage,
      stageHistory: transitioned.stageHistory,
      updatedAt: transitioned.updatedAt,
    };
    for (const fieldName of fieldsToSave) {
      patch[fieldName] = transitioned[fieldName];
    }
    const saved = await saveJobRecord(transitioned, {
      createIfMissing: false,
      patch,
    });
    if (!saved) return;

    renderHeaderCount();
    renderFunnelStrip();
    renderRecordsList();
    if (state.selectedId === saved.id) {
      if (fieldsToSave.size > 0) {
        clearSavedDirtyFields(rawSnapshot);
      }
      renderEditor(saved, { preserveDraft: state.isDirty });
    }
    showToast(`已切换阶段：${Core.jobStageLabel(saved.stage)}`);
  }

  async function mutateAnnotationById(jobId, mutationFields, fallbackUpdater) {
    if (!isVaultReady(state.vaultMeta)) {
      showToast('请先完成本机桥接与目录绑定后再修改数据', 'error');
      return null;
    }
    if (typeof chrome.runtime?.sendMessage === 'function') {
      const res = await sendMessageWithTimeout({
        type: 'job:mutate',
        jobId,
        createIfMissing: false,
        ...mutationFields,
      }, 10000);
      if (!res?.ok) {
        showToast(res?.message || res?.error || '保存批注失败，请稍后重试', 'error');
        return null;
      }
      const saved = Core.normalizeJobRecord(res.record || res.job, jobId);
      if (saved) {
        state.recordsById.set(saved.id, saved);
        rebuildSortedRecords();
      }
      return saved;
    }
    const existing = state.recordsById.get(jobId);
    if (!existing) return null;
    const updated = fallbackUpdater(existing);
    if (!updated) return null;
    await chrome.storage.local.set({ [`${JOB_PREFIX}${updated.id}`]: updated });
    state.recordsById.set(updated.id, updated);
    rebuildSortedRecords();
    return updated;
  }

  async function handleAddAnnotation(event) {
    event.preventDefault();
    const current = getActiveRecord();
    if (!current) return;

    const quote = els.annQuoteInput.value.trim();
    const note = els.annNoteInput.value.trim();
    if (!quote && !note) {
      showToast('请至少填写 JD 原文摘录或批注内容', 'error');
      els.annNoteInput.focus();
      return;
    }

    const annotation = Core.normalizeAnnotation({
      id: `ann-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      quote,
      note,
      color: state.newAnnotationColor,
      createdAt: Date.now(),
    });
    if (!annotation) return;

    const saved = await mutateAnnotationById(
      current.id,
      { addAnnotation: annotation },
      (existing) => Core.normalizeJobRecord({
        ...existing,
        annotations: [...existing.annotations, annotation],
        updatedAt: Date.now(),
      }, existing.id)
    );
    if (!saved) return;
    renderRecordsList();
    if (state.selectedId === saved.id) {
      els.annQuoteInput.value = '';
      els.annNoteInput.value = '';
      renderEditor(saved, { preserveDraft: state.isDirty });
    }
    showToast('已添加 JD 批注');
  }

  async function handleUpdateAnnotationNote(annId, nextNote) {
    const current = getActiveRecord();
    if (!current) return;

    const trimmed = nextNote.trim();
    const existingAnn = current.annotations.find(ann => ann.id === annId);
    if (!existingAnn || existingAnn.note === trimmed) return;

    const saved = await mutateAnnotationById(
      current.id,
      { updateAnnotation: { id: annId, note: trimmed } },
      (existing) => Core.normalizeJobRecord({
        ...existing,
        annotations: existing.annotations.map(ann => (ann.id === annId ? { ...ann, note: trimmed } : ann)),
        updatedAt: Date.now(),
      }, existing.id)
    );
    if (!saved) return;
    renderRecordsList();
    if (state.selectedId === saved.id) {
      renderEditor(saved, { preserveDraft: state.isDirty });
    }
    showToast('批注已更新');
  }

  async function handleDeleteAnnotation(annId) {
    const current = getActiveRecord();
    if (!current) return;

    const saved = await mutateAnnotationById(
      current.id,
      { removeAnnotationId: annId },
      (existing) => Core.normalizeJobRecord({
        ...existing,
        annotations: existing.annotations.filter(ann => ann.id !== annId),
        updatedAt: Date.now(),
      }, existing.id)
    );
    if (!saved) return;
    renderRecordsList();
    if (state.selectedId === saved.id) {
      renderEditor(saved, { preserveDraft: state.isDirty });
    }
    showToast('已删除批注');
  }

  async function handleDeleteActiveJob() {
    const current = getActiveRecord();
    if (!current) return;
    const deletedTitle = current.title || '该岗位';
    const deletedId = current.id;

    const removed = await removeJobRecord(deletedId);
    if (!removed) return;

    for (const task of Object.keys(Core.TASK_TO_AI_KEY)) {
      const k = copilotTaskKey(deletedId, task);
      state.copilot.activeTasksByKey.delete(k);
      state.copilot.errorsByKey.delete(k);
    }
    syncCopilotTickTimer();

    state.selectedId = null;
    setDirty(false);
    setHashJobId(null);

    const nextVisible = getFilteredRecords()[0] || state.records[0] || null;
    if (nextVisible) {
      state.selectedId = nextVisible.id;
      setHashJobId(nextVisible.id);
    }

    renderHeaderCount();
    renderFunnelStrip();
    renderRecordsList();
    renderEditor(nextVisible);
    showToast(`已删除「${deletedTitle}」`);
  }

  /* ---------- Demo Sample Data & Full JSON Backup / Restore ---------- */

  async function handleLoadDemoRecords() {
    if (!isVaultReady(state.vaultMeta)) {
      showToast('请先完成本机桥接与目录绑定后再加载示例档案', 'error');
      return;
    }
    const demos = Array.isArray(Core.DEMO_JOB_RECORDS) ? Core.DEMO_JOB_RECORDS : [];
    if (demos.length === 0) {
      showToast('示例档案数据不可用', 'error');
      return;
    }

    const now = Date.now();
    let firstId = null;

    for (let index = 0; index < demos.length; index++) {
      const raw = demos[index];
      const id = raw?.id || `demo-${index + 1}`;
      const ts = now - index * 60 * 1000;
      const normalized = Core.normalizeJobRecord({
        ...raw,
        id,
        createdAt: ts,
        updatedAt: ts,
      }, id);
      if (!normalized) continue;
      const saved = await saveJobRecord(normalized, { createIfMissing: true });
      if (saved && !firstId) firstId = saved.id;
    }
    if (!firstId) return;

    state.stageFilter = 'all';
    state.searchQuery = '';
    els.searchInput.value = '';
    rebuildSortedRecords();

    const targetId = state.recordsById.has('demo-1') ? 'demo-1' : firstId;
    state.selectedId = targetId;
    setHashJobId(targetId);
    setDirty(false);

    renderHeaderCount();
    renderFunnelStrip();
    renderRecordsList();
    renderEditor(getActiveRecord());
    showToast('已加载 2 条示例档案，体验完可随时点击「清空示例数据」', 'ok');
  }

  async function handleClearDemoRecords() {
    const demoIds = state.records
      .map(rec => rec.id)
      .filter(id => id.startsWith('demo-'));
    if (demoIds.length === 0) return;

    const wasSelectedDemo = Boolean(state.selectedId && state.selectedId.startsWith('demo-'));
    let removedCount = 0;
    for (const id of demoIds) {
      if (await removeJobRecord(id)) {
        removedCount += 1;
      }
    }
    if (removedCount === 0) return;

    if (wasSelectedDemo && !state.recordsById.has(state.selectedId)) {
      state.selectedId = null;
      setDirty(false);
      setHashJobId(null);
      const nextVisible = getFilteredRecords()[0] || state.records[0] || null;
      if (nextVisible) {
        state.selectedId = nextVisible.id;
        setHashJobId(nextVisible.id);
      }
    }

    renderHeaderCount();
    renderFunnelStrip();
    renderRecordsList();
    if (wasSelectedDemo || !getActiveRecord()) {
      renderEditor(getActiveRecord());
    }
    showToast(`已清空 ${removedCount} 条示例数据`, 'ok');
  }

  async function handleExportJsonBackup() {
    try {
      await flushDraftIfDirty();
      const all = await chrome.storage.local.get(null);
      const payload = Core.exportBackupPayload(all, {
        includeResumeHistory: true,
        extensionVersion: getExtensionVersion(),
      });
      const now = new Date();
      const pad = val => String(val).padStart(2, '0');
      const ymd = `${String(now.getFullYear()).padStart(4, '0')}${pad(now.getMonth() + 1)}${pad(now.getDate())}`;
      const filename = `newgang-backup-${ymd}.json`;
      downloadTextFile(filename, JSON.stringify(payload, null, 2), 'application/json;charset=utf-8');
      showToast(`已导出备份 ${filename}`, 'ok');
    } catch (err) {
      showToast(`备份失败：${err?.message || '未知错误'}`, 'error');
    }
  }

  async function handleImportJsonFile(event) {
    const input = event.target;
    const file = input?.files?.[0];
    if (!file) return;

    try {
      const text = await file.text();
      const parsed = Core.parseBackupPayload(text);
      if (!parsed || !parsed.ok) {
        showToast(parsed?.error || '备份文件格式无效，请检查后重试', 'error');
        return;
      }

      await flushDraftIfDirty();
      const localAll = await chrome.storage.local.get(null);
      const localHasData = Core.hasUserData(localAll);

      if (!localHasData) {
        const extensionVersion = getExtensionVersion();
        const restoreRes = await Vault.applyRestoreToStorage(
          chrome.storage.local,
          localAll,
          parsed.data || {},
          'replace',
          { extensionVersion, incomingExportedAt: parsed.exportedAt ?? Date.now() }
        );
        state.lastRollbackPayload = restoreRes.rollbackPayload;
        await reloadDashboardFromStorage();

        const jobCount = parsed.stats?.jobs ?? 0;
        const resumeCount = parsed.stats?.resumeHistory ?? 0;
        showRestoreUndoBanner(
          `已导入备份「${file.name}」（${jobCount} 条岗位、${resumeCount} 条简历历史及全部配置）。如不符合预期，可一键撤销。`
        );

        if (state.dirPath) {
          try {
            await writeVaultAndFinalizeMeta(state.dirPath, { expectedVaultId: String(state.vaultMeta?.vaultId || '') });
            renderDirStatus();
          } catch (syncErr) {
            const nextState = mapNativeErrorToPermissionState(syncErr?.vaultResponse);
            setVaultMeta(await Vault.patchVaultMeta(chrome.storage.local, {
              dirty: true,
              syncPaused: false,
              syncPausedAt: 0,
              permissionState: nextState,
              dirPath: state.dirPath,
              dirName: state.dirName || dirNameFromPath(state.dirPath),
              lastError: syncErr?.message || '目录同步失败',
              ...(nextState === 'bridge_missing' ? { bridgeAvailable: false, bridgeVersion: '' } : {}),
            }));
            await sendVaultPausedMessage(false);
            renderDirStatus();
            showToast('本地数据已恢复，但本地目录同步失败，请稍后重试同步', 'error', 4800);
            return;
          }
        }

        showToast(`已恢复备份：${jobCount} 条岗位、${resumeCount} 条简历历史及全部配置`, 'ok', 4000);
        return;
      }

      const diff = Core.diffBackupState(localAll, parsed.data || {});
      openVaultRestoreModal({
        source: 'json',
        dirPath: '',
        dirName: '',
        expectedVaultId: String(state.vaultMeta?.vaultId || ''),
        incomingData: parsed.data || {},
        incomingExportedAt: parsed.exportedAt,
        incomingStats: parsed.stats,
        sourceLabel: file.name,
        diff,
        pauseOnCancel: false,
      });
    } catch (err) {
      showToast(`恢复备份失败：${err?.message || '无法读取文件'}`, 'error');
    } finally {
      if (input) input.value = '';
    }
  }

  /* ---------- New Job Modal ---------- */

  function renderNewJobStagePills() {
    const frag = document.createDocumentFragment();
    for (const stage of Core.JOB_STAGES) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = `stage-pill-btn tone-${stageTone(stage.key)}`;
      const isActive = stage.key === state.newJobStage;
      if (isActive) btn.classList.add('is-active');
      btn.setAttribute('role', 'radio');
      btn.setAttribute('aria-checked', isActive ? 'true' : 'false');
      btn.textContent = stage.label;
      btn.addEventListener('click', () => {
        if (state.newJobStage === stage.key) return;
        state.newJobStage = stage.key;
        renderNewJobStagePills();
      });
      frag.appendChild(btn);
    }
    els.newJobStagePills.replaceChildren(frag);
  }

  function openNewJobModal() {
    els.newJobForm.reset();
    state.newJobStage = state.stageFilter !== 'all' ? state.stageFilter : 'saved';
    renderNewJobStagePills();
    els.newJobModal.hidden = false;
    setTimeout(() => els.newJobTitle.focus(), 0);
  }

  function closeNewJobModal() {
    els.newJobModal.hidden = true;
  }

  async function handleCreateJob(event) {
    event.preventDefault();
    if (!isVaultReady(state.vaultMeta)) {
      closeNewJobModal();
      showToast('请先完成本机桥接与目录绑定后再新增岗位', 'error');
      return;
    }
    const title = els.newJobTitle.value.trim();
    if (!title) {
      els.newJobTitle.focus();
      return;
    }

    const rawUrl = els.newJobUrl.value.trim();
    const validUrl = rawUrl ? safeHttpUrl(rawUrl) : '';
    if (rawUrl && !validUrl) {
      showToast('请输入有效的 http:// 或 https:// 岗位链接', 'error');
      els.newJobUrl.focus();
      return;
    }

    if (state.isDirty && getActiveRecord()) {
      const flushed = await persistActiveEditorEdits(true);
      if (!flushed) return;
    }

    const now = Date.now();
    const id = `manual-${now}`;
    const stage = state.newJobStage || 'saved';
    const record = Core.normalizeJobRecord({
      id,
      title,
      company: els.newJobCompany.value.trim(),
      salary: els.newJobSalary.value.trim(),
      area: els.newJobArea.value.trim(),
      url: validUrl,
      stage,
      stageHistory: [{ stage, at: now }],
      createdAt: now,
      updatedAt: now,
    }, id);

    const saved = await saveJobRecord(record, { createIfMissing: true });
    if (!saved) return;
    closeNewJobModal();

    if (state.stageFilter !== 'all' && state.stageFilter !== saved.stage) {
      state.stageFilter = 'all';
    }
    if (state.searchQuery.trim() && !matchesSearch(saved, state.searchQuery.trim())) {
      state.searchQuery = '';
      els.searchInput.value = '';
    }

    state.selectedId = saved.id;
    setHashJobId(saved.id);
    renderHeaderCount();
    renderFunnelStrip();
    renderRecordsList();
    renderEditor(saved);
    showToast(`已创建「${saved.title}」`, 'ok');
  }

  /* ---------- Event Wiring ---------- */

  function bindEvents() {
    // Full-page vault gate actions
    els.vaultGateCopyCmdBtn.addEventListener('click', async () => {
      const cmd = getInstallCommand();
      try {
        await navigator.clipboard.writeText(cmd);
        showToast('已复制安装命令到剪贴板，请在终端粘贴执行', 'ok');
      } catch {
        showToast('自动复制失败，请手动选中命令复制', 'error');
      }
    });

    els.vaultGatePathBtn.addEventListener('click', () => {
      handleUsePathInputFlow();
    });

    els.vaultGatePathInput.addEventListener('keydown', (event) => {
      if (event.key === 'Enter') {
        event.preventDefault();
        handleUsePathInputFlow();
      }
    });

    els.vaultGatePrimaryBtn.addEventListener('click', async () => {
      const prevPrimaryLabel = els.vaultGatePrimaryBtn.textContent;
      els.vaultGatePrimaryBtn.disabled = true;
      els.vaultGateSecondaryBtn.disabled = true;
      els.vaultGatePathBtn.disabled = true;
      try {
        const perm = state.vaultMeta?.permissionState || 'bridge_missing';
        if (perm === 'bridge_missing') {
          els.vaultGatePrimaryBtn.textContent = '正在检测本机桥接…';
          const statusRes = await sendMessageWithTimeout({ type: 'vault:getStatus' }, 12000);
          if (statusRes?.ok && statusRes.meta && typeof statusRes.meta === 'object') {
            setVaultMeta(statusRes.meta);
            renderDirStatus();
            if (isVaultReady(state.vaultMeta)) {
              await reloadDashboardFromStorage();
              showToast(`已连接本机桥接并就绪（目录：${state.dirName}）`, 'ok', 3600);
            } else if (state.vaultMeta.permissionState === 'unbound') {
              showToast('本机桥接已连接，请选择本地数据目录完成绑定', 'ok', 3600);
            } else if (state.vaultMeta.permissionState === 'bridge_missing') {
              showToast('仍未检测到本机桥接，请确认终端命令已成功执行后重试', 'error', 4600);
            } else if (state.vaultMeta.permissionState === 'conflict_empty_local') {
              showToast('已连接本机桥接，检测到目录有历史金库，请确认恢复', 'ok', 4200);
            } else {
              showToast(state.vaultMeta.lastError || '本机桥接已连接，请重新确认数据目录', 'error', 4200);
            }
          } else {
            showToast('检测本机桥接超时，请确认扩展与终端安装状态后重试', 'error', 4200);
          }
        } else if (perm === 'conflict_empty_local') {
          if (state.vaultMeta?.dirPath) {
            els.vaultGatePrimaryBtn.textContent = '正在检测目录备份…';
            await inspectAndBindDirectory(state.vaultMeta.dirPath, { fromEmptyLocalConflict: true });
          } else {
            els.vaultGatePrimaryBtn.textContent = '请在系统窗口选择目录…';
            await handlePickDirectoryFlow();
          }
        } else {
          els.vaultGatePrimaryBtn.textContent = '请在系统窗口选择目录…';
          await handlePickDirectoryFlow();
        }
      } finally {
        els.vaultGatePrimaryBtn.disabled = false;
        els.vaultGateSecondaryBtn.disabled = false;
        els.vaultGatePathBtn.disabled = false;
        if (
          els.vaultGatePrimaryBtn.textContent === '正在检测本机桥接…' ||
          els.vaultGatePrimaryBtn.textContent === '请在系统窗口选择目录…' ||
          els.vaultGatePrimaryBtn.textContent === '正在检测目录备份…'
        ) {
          els.vaultGatePrimaryBtn.textContent = prevPrimaryLabel;
        }
        renderVaultGate();
      }
    });

    els.vaultGateSecondaryBtn.addEventListener('click', async () => {
      els.vaultGatePrimaryBtn.disabled = true;
      els.vaultGateSecondaryBtn.disabled = true;
      els.vaultGatePathBtn.disabled = true;
      try {
        await handlePickDirectoryFlow();
      } finally {
        els.vaultGatePrimaryBtn.disabled = false;
        els.vaultGateSecondaryBtn.disabled = false;
        els.vaultGatePathBtn.disabled = false;
        renderVaultGate();
      }
    });

    // Topbar vault status pill & popover menu
    els.dirStatus.addEventListener('click', () => {
      toggleVaultMenu();
    });

    document.addEventListener('click', (event) => {
      if (els.vaultMenu && !els.vaultMenu.hidden && els.vaultMenuWrap && !els.vaultMenuWrap.contains(event.target)) {
        closeVaultMenu();
      }
      if (els.aiResumeMenu && !els.aiResumeMenu.hidden && els.aiResumePickerWrap && !els.aiResumePickerWrap.contains(event.target)) {
        closeResumeMenu();
      }
      if (els.aiAgentMenu && !els.aiAgentMenu.hidden && els.aiAgentPickerWrap && !els.aiAgentPickerWrap.contains(event.target)) {
        closeAgentMenu();
      }
    }, true);

    els.vaultMenuWrap.addEventListener('focusout', (event) => {
      if (els.vaultMenu && !els.vaultMenu.hidden && !els.vaultMenuWrap.contains(event.relatedTarget)) {
        closeVaultMenu();
      }
    });

    // AI Copilot controls, popovers, tabs, manual fallback & memo append
    els.aiResumePickerBtn.addEventListener('click', () => {
      if (els.aiResumeMenu.hidden) openResumeMenu();
      else closeResumeMenu();
    });
    els.aiResumePickerWrap.addEventListener('focusout', (event) => {
      if (els.aiResumeMenu && !els.aiResumeMenu.hidden && !els.aiResumePickerWrap.contains(event.relatedTarget)) {
        closeResumeMenu();
      }
    });

    els.aiAgentPickerBtn.addEventListener('click', () => {
      if (els.aiAgentMenu.hidden) openAgentMenu();
      else closeAgentMenu();
    });
    els.aiAgentPickerWrap.addEventListener('focusout', (event) => {
      if (els.aiAgentMenu && !els.aiAgentMenu.hidden && !els.aiAgentPickerWrap.contains(event.relatedTarget)) {
        closeAgentMenu();
      }
    });

    els.aiGoImportResumeBtn.addEventListener('click', openBossResumePage);
    els.aiManualToggleBtn.addEventListener('click', () => {
      setCopilotManualOpen(!state.copilot.manualOpen);
    });
    els.aiTabMatchBtn.addEventListener('click', () => setCopilotActiveTab('match'));
    els.aiTabGreetingBtn.addEventListener('click', () => setCopilotActiveTab('greeting'));
    els.aiTabInterviewBtn.addEventListener('click', () => setCopilotActiveTab('interview'));
    els.aiRunBtn.addEventListener('click', handleRunCopilot);
    els.aiStopBtn.addEventListener('click', handleStopCopilot);
    els.aiCopyPromptBtn.addEventListener('click', handleCopyCopilotPrompt);
    els.aiApplyManualBtn.addEventListener('click', handleApplyManualCopilot);
    els.aiAppendMemoBtn.addEventListener('click', handleAppendInterviewToMemo);

    els.reauthDirBtn.addEventListener('click', () => {
      closeVaultMenu();
      if (state.vaultMeta?.permissionState === 'conflict_empty_local' && state.dirPath) {
        inspectAndBindDirectory(state.dirPath, { fromEmptyLocalConflict: true });
      } else {
        handlePickDirectoryFlow();
      }
    });

    els.pickDirBtn.addEventListener('click', () => {
      closeVaultMenu();
      handlePickDirectoryFlow();
    });

    els.syncDirBtn.addEventListener('click', () => {
      closeVaultMenu();
      syncToLocalFolder();
    });

    els.vaultSnapshotsBtn.addEventListener('click', () => {
      closeVaultMenu();
      handleOpenBoundSnapshots();
    });

    // Undo restore banner
    els.restoreUndoBtn.addEventListener('click', () => {
      handleUndoLastRestore();
    });
    els.restoreUndoCloseBtn.addEventListener('click', () => {
      state.lastRollbackPayload = null;
      hideRestoreUndoBanner();
    });

    // Vault restore conflict modal
    els.vaultRestoreMergeBtn.addEventListener('click', () => {
      executeVaultRestoreChoice('merge');
    });
    els.vaultRestoreReplaceBtn.addEventListener('click', () => {
      executeVaultRestoreChoice('replace');
    });
    els.vaultRestoreOverwriteDirBtn.addEventListener('click', () => {
      executeVaultRestoreChoice('overwrite_dir');
    });
    els.vaultRestoreCancelBtn.addEventListener('click', () => {
      handleCancelVaultRestore();
    });
    els.vaultRestoreCloseBtn.addEventListener('click', () => {
      handleCancelVaultRestore();
    });
    els.vaultRestoreModal.addEventListener('click', (event) => {
      if (event.target === els.vaultRestoreModal && !els.vaultRestoreCancelBtn.disabled) {
        handleCancelVaultRestore();
      }
    });

    // Vault snapshots modal
    els.vaultSnapshotsInitBtn.addEventListener('click', () => {
      handleInitFromCorruptedVault();
    });
    els.vaultSnapshotsCancelBtn.addEventListener('click', () => {
      handleCancelVaultSnapshots();
    });
    els.vaultSnapshotsCloseBtn.addEventListener('click', () => {
      handleCancelVaultSnapshots();
    });
    els.vaultSnapshotsModal.addEventListener('click', (event) => {
      if (event.target === els.vaultSnapshotsModal && !els.vaultSnapshotsCancelBtn.disabled) {
        handleCancelVaultSnapshots();
      }
    });

    els.downloadSummaryMdBtn.addEventListener('click', async () => {
      closeVaultMenu();
      if (state.isDirty && getActiveRecord()) {
        await persistActiveEditorEdits(true);
      }
      const md = Core.renderSummaryMarkdown(state.records);
      downloadTextFile(SUMMARY_MD_FILENAME, md, 'text/markdown;charset=utf-8');
      showToast(`已下载 ${SUMMARY_MD_FILENAME}`);
    });

    els.exportCsvBtn.addEventListener('click', async () => {
      closeVaultMenu();
      if (state.isDirty && getActiveRecord()) {
        await persistActiveEditorEdits(true);
      }
      const csv = Core.renderSummaryCsv(state.records);
      downloadTextFile(SUMMARY_CSV_FILENAME, csv, 'text/csv;charset=utf-8');
      showToast(`已导出 ${SUMMARY_CSV_FILENAME}`);
    });

    els.exportJsonBtn.addEventListener('click', () => {
      closeVaultMenu();
      handleExportJsonBackup();
    });
    els.importJsonBtn.addEventListener('click', () => {
      closeVaultMenu();
      els.importJsonInput.value = '';
      els.importJsonInput.click();
    });
    els.importJsonInput.addEventListener('change', handleImportJsonFile);

    // Funnel strip demo cleanup & empty-state demo loaders
    els.clearDemoBtn.addEventListener('click', handleClearDemoRecords);
    els.loadDemoBtn.addEventListener('click', handleLoadDemoRecords);
    els.editorEmptyDemoBtn.addEventListener('click', handleLoadDemoRecords);

    // Sidebar controls
    els.searchInput.addEventListener('input', () => {
      state.searchQuery = els.searchInput.value;
      renderRecordsList();
    });

    els.newJobBtn.addEventListener('click', openNewJobModal);
    els.editorEmptyNewBtn.addEventListener('click', openNewJobModal);

    els.recordsEmptyAction.addEventListener('click', () => {
      if (els.recordsEmptyAction.dataset.mode === 'reset') {
        state.stageFilter = 'all';
        state.searchQuery = '';
        els.searchInput.value = '';
        renderFunnelStrip();
        renderRecordsList();
      } else {
        openNewJobModal();
      }
    });

    // Editor dirty tracking (per-field Set for partial saves and non-clobbering sync)
    for (const [fieldName, getInput] of EDITOR_DRAFT_FIELDS) {
      const input = getInput();
      if (!input) continue;
      input.addEventListener('input', () => {
        const active = getActiveRecord();
        if (!active) return;
        markFieldDirty(fieldName);
        if (fieldName === 'jdText') {
          updateJdLengthBadge(input.value);
        }
        if (fieldName !== 'nextStep' && fieldName !== 'memo') {
          renderCopilotHeaderSummary(active);
          renderCopilotActionBar(active);
        }
      });
    }

    els.editorSaveBtn.addEventListener('click', () => {
      persistActiveEditorEdits(false);
    });

    els.editorDownloadMdBtn.addEventListener('click', () => {
      const current = getActiveRecord();
      if (!current) return;
      const snapshot = state.isDirty ? getDraftMergedRecord(current) : current;
      const filename = Core.jobMarkdownFilename(snapshot);
      const md = Core.renderJobMarkdown(snapshot);
      downloadTextFile(filename, md, 'text/markdown;charset=utf-8');
      showToast(`已下载 ${filename}`);
    });

    els.editorDeleteBtn.addEventListener('click', () => {
      els.editorDeleteConfirm.hidden = !els.editorDeleteConfirm.hidden;
    });

    els.editorDeleteConfirmNo.addEventListener('click', () => {
      els.editorDeleteConfirm.hidden = true;
    });

    els.editorDeleteConfirmYes.addEventListener('click', () => {
      handleDeleteActiveJob();
    });

    // Annotations form
    els.addAnnotationForm.addEventListener('submit', handleAddAnnotation);

    // JD copy button (prevent toggling <details>)
    els.editorCopyJdBtn.addEventListener('click', async (event) => {
      event.preventDefault();
      event.stopPropagation();
      const text = els.editorJdText.value.trim();
      if (!text) {
        showToast('暂无 JD 原文可复制', 'error');
        return;
      }
      try {
        await navigator.clipboard.writeText(text);
        showToast('已复制 JD 原文到剪贴板', 'ok');
      } catch {
        showToast('复制失败，请展开下方文本框手动复制', 'error');
      }
    });

    // New job modal
    els.newJobForm.addEventListener('submit', handleCreateJob);
    els.newJobCloseBtn.addEventListener('click', closeNewJobModal);
    els.newJobCancelBtn.addEventListener('click', closeNewJobModal);
    els.newJobModal.addEventListener('click', (event) => {
      if (event.target === els.newJobModal) {
        closeNewJobModal();
      }
    });

    // Global keyboard shortcuts
    document.addEventListener('keydown', (event) => {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 's') {
        const noModalOpen = els.newJobModal.hidden && els.vaultRestoreModal.hidden && els.vaultSnapshotsModal.hidden;
        if (isVaultReady(state.vaultMeta) && getActiveRecord() && noModalOpen) {
          event.preventDefault();
          persistActiveEditorEdits(false);
        }
        return;
      }

      if (event.key === 'Escape') {
        if (!els.vaultRestoreModal.hidden && !els.vaultRestoreCancelBtn.disabled) {
          handleCancelVaultRestore();
        } else if (!els.vaultSnapshotsModal.hidden && !els.vaultSnapshotsCancelBtn.disabled) {
          handleCancelVaultSnapshots();
        } else if (!els.newJobModal.hidden) {
          closeNewJobModal();
        } else if (els.vaultMenu && !els.vaultMenu.hidden) {
          closeVaultMenu();
          els.dirStatus.focus();
        } else if (els.aiResumeMenu && !els.aiResumeMenu.hidden) {
          closeResumeMenu();
          els.aiResumePickerBtn.focus();
        } else if (els.aiAgentMenu && !els.aiAgentMenu.hidden) {
          closeAgentMenu();
          els.aiAgentPickerBtn.focus();
        } else if (!els.editorDeleteConfirm.hidden) {
          els.editorDeleteConfirm.hidden = true;
        }
      }
    });

    // Hash deep-link navigation (#vault, #job=<id>, #job=<id>&panel=ai-*, #panel=ai-greeting&company=...&title=...)
    window.addEventListener('hashchange', async () => {
      const route = parseHashRoute();
      if (route.isVault) {
        handleVaultHashFocus();
        return;
      }
      if (route.jobId && state.recordsById.has(route.jobId)) {
        state.copilot.adhocGreeting = null;
        let switched = true;
        if (route.jobId !== state.selectedId) {
          switched = await selectJob(route.jobId, { updateHash: false });
        }
        if (switched && route.panel && route.panel.toLowerCase().startsWith('ai-')) {
          applyHashPanel(route.panel);
        }
      } else if (!route.jobId && route.panel && route.panel.toLowerCase().startsWith('ai-')) {
        applyAdhocGreetingRoute(route);
      }
    });

    // Live AI Copilot progress & completion events from background.js
    if (chrome.runtime?.onMessage?.addListener) {
      chrome.runtime.onMessage.addListener((message) => {
        if (!message || typeof message !== 'object') return;
        if (message.type === 'copilot:progress') {
          handleCopilotProgressMessage(message);
        } else if (message.type === 'copilot:done') {
          handleCopilotDoneMessage(message);
        }
      });
    }

    // Live sync from BOSS pages / other extension contexts
    chrome.storage.onChanged.addListener((changes, areaName) => {
      if (areaName !== 'local' || !changes) return;

      if (Object.hasOwn(changes, Vault.VAULT_META_KEY)) {
        const nextMeta = changes[Vault.VAULT_META_KEY].newValue;
        setVaultMeta(nextMeta);
        renderDirStatus();
      }

      let copilotContextChanged = false;
      if (Object.hasOwn(changes, Core.RESUME_HISTORY_KEY)) {
        state.copilot.resumes = sortResumesNewestFirst(changes[Core.RESUME_HISTORY_KEY].newValue || []);
        syncCopilotFallbackNotice();
        copilotContextChanged = true;
      }
      if (Object.hasOwn(changes, Core.COPILOT_SETTINGS_KEY)) {
        state.copilot.settings = normalizeDashboardCopilotSettings(changes[Core.COPILOT_SETTINGS_KEY].newValue);
        syncCopilotFallbackNotice();
        copilotContextChanged = true;
      }

      let jobChanged = false;
      let activeAffected = false;
      let activeRemoved = false;
      let activeAiOnlyChange = false;

      for (const [key, change] of Object.entries(changes)) {
        if (!key.startsWith(JOB_PREFIX)) continue;
        jobChanged = true;
        const id = key.slice(JOB_PREFIX.length);

        if (change.newValue === undefined || change.newValue === null) {
          state.recordsById.delete(id);
          if (id === state.selectedId) {
            activeAffected = true;
            activeRemoved = true;
          }
        } else {
          const prevActive = id === state.selectedId ? state.recordsById.get(id) : null;
          const normalized = Core.normalizeJobRecord(change.newValue, id);
          if (normalized) {
            state.recordsById.set(normalized.id, normalized);
            if (normalized.id === state.selectedId) {
              activeAffected = true;
              if (prevActive) {
                const { ai: _prevAi, ...prevRest } = prevActive;
                const { ai: _nextAi, ...nextRest } = normalized;
                activeAiOnlyChange = JSON.stringify(prevRest) === JSON.stringify(nextRest);
              }
            }
          }
        }
      }

      if (!jobChanged) {
        if (copilotContextChanged && getActiveRecord()) {
          renderCopilotSection(getActiveRecord());
        }
        return;
      }

      rebuildSortedRecords();
      renderHeaderCount();
      renderFunnelStrip();
      renderRecordsList();

      if (activeRemoved) {
        state.selectedId = null;
        setHashJobId(null);
        renderEditor(null);
        showToast('当前岗位记录已在其他页面移除');
      } else if (activeAffected) {
        const latest = getActiveRecord();
        if (latest) {
          if (activeAiOnlyChange) {
            renderCopilotSection(latest);
          } else {
            renderEditor(latest, { preserveDraft: state.isDirty });
          }
        }
      } else if (!state.selectedId) {
        const route = parseHashRoute();
        if (route.jobId && state.recordsById.has(route.jobId)) {
          selectJob(route.jobId, { updateHash: false }).then(() => {
            if (route.panel && route.panel.toLowerCase().startsWith('ai-')) {
              applyHashPanel(route.panel);
            }
          });
        } else {
          renderEditor(null);
        }
      } else if (copilotContextChanged && getActiveRecord()) {
        renderCopilotSection(getActiveRecord());
      }
    });
  }

  /* ---------- Bootstrap ---------- */

  async function init() {
    renderNewJobStagePills();
    renderAnnotationColorPicker();
    bindEvents();

    try {
      const [, storedMeta] = await Promise.all([
        loadAllJobs(),
        Vault.readVaultMeta(chrome.storage.local),
        loadCopilotResumesAndSettingsFromStorage(),
      ]);

      setVaultMeta(storedMeta);

      // Clear stale syncPaused left behind if a previous tab closed while a modal was open
      if (state.vaultMeta.syncPaused) {
        setVaultMeta(await Vault.patchVaultMeta(chrome.storage.local, { syncPaused: false, syncPausedAt: 0 }));
        await sendVaultPausedMessage(false);
      }

      const statusRes = await sendMessageWithTimeout({ type: 'vault:getStatus' }, 12000);
      if (statusRes?.ok && statusRes.meta && typeof statusRes.meta === 'object') {
        setVaultMeta(statusRes.meta);
      } else {
        setVaultMeta({
          ...state.vaultMeta,
          permissionState: 'io_error',
          lastError: '连接本机桥接超时，请检查桥接状态后重试',
        });
      }
    } finally {
      state.vaultResolved = true;
      renderDirStatus();
    }

    renderHeaderCount();
    renderFunnelStrip();

    const route = parseHashRoute();
    if (route.jobId && state.recordsById.has(route.jobId)) {
      state.selectedId = route.jobId;
    } else if (state.records.length > 0) {
      state.selectedId = state.records[0].id;
      if (!route.isVault) {
        setHashJobId(state.selectedId);
      }
    }

    renderRecordsList();
    renderEditor(getActiveRecord());

    if (route.isVault) {
      handleVaultHashFocus();
    } else if (!route.jobId && route.panel && route.panel.toLowerCase().startsWith('ai-')) {
      applyAdhocGreetingRoute(route);
    } else if (route.panel && route.panel.toLowerCase().startsWith('ai-') && getActiveRecord()) {
      applyHashPanel(route.panel);
    }

    Promise.all([
      detectCopilotAgents(false),
      loadActiveCopilotTasks(),
    ]).catch(() => {});
  }

  init();
})();
