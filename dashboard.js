(() => {
  'use strict';

  const JOB_PREFIX = 'job:';
  const FS_DB_NAME = 'newgang-fs-v1';
  const FS_STORE_NAME = 'handles';
  const FS_DIR_KEY = 'exportDir';
  const SUMMARY_MD_FILENAME = '投递汇总.md';
  const SUMMARY_CSV_FILENAME = '投递汇总.csv';

  const STAGE_TONES = {
    saved: 'muted',
    chatted: 'info',
    applied: 'accent',
    test: 'warn',
    interview: 'accent',
    offer: 'ok',
    rejected: 'danger',
  };

  const ANNOTATION_COLORS = [
    { key: 'amber', label: '重点' },
    { key: 'green', label: '加分' },
    { key: 'red', label: '雷点 / 疑问' },
  ];

  const Core = globalThis.JobCore;

  const els = {
    totalCountPill: document.getElementById('total-count-pill'),
    dirStatus: document.getElementById('dir-status'),
    dirStatusText: document.getElementById('dir-status-text'),
    pickDirBtn: document.getElementById('pick-dir-btn'),
    syncDirBtn: document.getElementById('sync-dir-btn'),
    downloadSummaryMdBtn: document.getElementById('download-summary-md-btn'),
    exportCsvBtn: document.getElementById('export-csv-btn'),
    exportJsonBtn: document.getElementById('export-json-btn'),
    importJsonBtn: document.getElementById('import-json-btn'),
    importJsonInput: document.getElementById('import-json-input'),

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

    toast: document.getElementById('toast'),
  };

  const state = {
    recordsById: new Map(),
    records: [],
    selectedId: null,
    stageFilter: 'all',
    searchQuery: '',
    isDirty: false,
    newAnnotationColor: 'amber',
    newJobStage: 'saved',
    dirHandle: null,
    syncing: false,
  };

  let toastTimer = null;

  /* ---------- Utilities ---------- */

  function showToast(message, kind = 'default') {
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
    toastTimer = setTimeout(() => {
      els.toast.hidden = true;
      toastTimer = null;
    }, kind === 'error' ? 4200 : 2800);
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

  function parseHashJobId() {
    const raw = window.location.hash || '';
    const match = /^#job=(.+)$/.exec(raw);
    if (!match) return null;
    try {
      return decodeURIComponent(match[1]).trim() || null;
    } catch {
      return match[1].trim() || null;
    }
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

  function getDraftMergedRecord(baseRecord) {
    if (!baseRecord) return null;
    return Core.normalizeJobRecord({
      ...baseRecord,
      title: els.editorTitle.value,
      company: els.editorCompany.value,
      salary: els.editorSalary.value,
      area: els.editorArea.value,
      nextStep: els.editorNextStep.value,
      memo: els.editorMemo.value,
      jdText: els.editorJdText.value,
    }, baseRecord.id);
  }

  function setDirty(dirty) {
    state.isDirty = Boolean(dirty);
    els.editorSaveBtn.classList.toggle('is-dirty', state.isDirty);
    els.editorDirtyHint.hidden = !state.isDirty;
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

  async function saveJobRecord(record) {
    const normalized = Core.normalizeJobRecord(record, record?.id);
    if (!normalized) return null;
    await chrome.storage.local.set({ [`${JOB_PREFIX}${normalized.id}`]: normalized });
    state.recordsById.set(normalized.id, normalized);
    rebuildSortedRecords();
    return normalized;
  }

  async function removeJobRecord(id) {
    if (!id) return;
    await chrome.storage.local.remove(`${JOB_PREFIX}${id}`);
    state.recordsById.delete(id);
    rebuildSortedRecords();
  }

  /* ---------- IndexedDB for FileSystemDirectoryHandle ---------- */

  function openFsDb() {
    return new Promise((resolve, reject) => {
      if (!('indexedDB' in window)) {
        reject(new Error('IndexedDB unavailable'));
        return;
      }
      const req = window.indexedDB.open(FS_DB_NAME, 1);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(FS_STORE_NAME)) {
          db.createObjectStore(FS_STORE_NAME);
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error || new Error('Failed to open IndexedDB'));
    });
  }

  async function loadSavedDirHandle() {
    try {
      const db = await openFsDb();
      return await new Promise((resolve, reject) => {
        const tx = db.transaction(FS_STORE_NAME, 'readonly');
        const store = tx.objectStore(FS_STORE_NAME);
        const req = store.get(FS_DIR_KEY);
        req.onsuccess = () => resolve(req.result || null);
        req.onerror = () => reject(req.error);
        tx.oncomplete = () => db.close();
      });
    } catch {
      return null;
    }
  }

  async function saveDirHandle(handle) {
    const db = await openFsDb();
    return await new Promise((resolve, reject) => {
      const tx = db.transaction(FS_STORE_NAME, 'readwrite');
      const store = tx.objectStore(FS_STORE_NAME);
      const req = store.put(handle, FS_DIR_KEY);
      req.onsuccess = () => resolve();
      req.onerror = () => reject(req.error);
      tx.oncomplete = () => db.close();
    });
  }

  function renderDirStatus() {
    if (state.dirHandle && state.dirHandle.name) {
      els.dirStatus.classList.add('is-bound');
      els.dirStatusText.textContent = `已绑定：${state.dirHandle.name}`;
      els.dirStatus.title = `当前绑定目录：${state.dirHandle.name}`;
    } else {
      els.dirStatus.classList.remove('is-bound');
      els.dirStatusText.textContent = '未绑定目录';
      els.dirStatus.title = '尚未绑定本地同步目录';
    }
  }

  async function pickDirectoryHandle() {
    if (typeof window.showDirectoryPicker !== 'function') {
      showToast('当前浏览器不支持本地目录 API，请使用右侧「汇总 .md / 导出 .csv」', 'error');
      return null;
    }
    try {
      const handle = await window.showDirectoryPicker({ mode: 'readwrite' });
      state.dirHandle = handle;
      try {
        await saveDirHandle(handle);
      } catch {
        // Keep handle in memory even if IndexedDB persistence fails
      }
      renderDirStatus();
      return handle;
    } catch (err) {
      if (err && err.name === 'AbortError') return null;
      showToast(`选择目录失败：${err?.message || '请重试或改用直接下载'}`, 'error');
      return null;
    }
  }

  async function ensureDirWritePermission(handle) {
    const opts = { mode: 'readwrite' };
    if (typeof handle.queryPermission === 'function') {
      const current = await handle.queryPermission(opts);
      if (current === 'granted') return true;
    }
    if (typeof handle.requestPermission === 'function') {
      const requested = await handle.requestPermission(opts);
      return requested === 'granted';
    }
    return true;
  }

  async function writeTextFile(dirHandle, filename, content) {
    const fileHandle = await dirHandle.getFileHandle(filename, { create: true });
    const writable = await fileHandle.createWritable();
    await writable.write(content);
    await writable.close();
  }

  async function syncToLocalFolder() {
    if (state.syncing) return;

    if (typeof window.showDirectoryPicker !== 'function') {
      showToast('当前浏览器不支持本地目录同步，请使用右侧「汇总 .md / 导出 .csv」', 'error');
      return;
    }

    state.syncing = true;
    els.syncDirBtn.disabled = true;
    const prevLabel = els.syncDirBtn.textContent;
    els.syncDirBtn.textContent = '同步中…';

    try {
      if (state.isDirty && getActiveRecord()) {
        await persistActiveEditorEdits(true);
      }

      let handle = state.dirHandle;
      if (!handle) {
        handle = await pickDirectoryHandle();
        if (!handle) return;
      }

      let granted = false;
      try {
        granted = await ensureDirWritePermission(handle);
      } catch (err) {
        if (err && err.name === 'AbortError') return;
        throw err;
      }

      if (!granted) {
        showToast('未获得本地文件夹写入权限，请重新授权或使用右侧直接下载', 'error');
        return;
      }

      const records = [...state.records];
      for (const rec of records) {
        const filename = Core.jobMarkdownFilename(rec);
        const markdown = Core.renderJobMarkdown(rec);
        await writeTextFile(handle, filename, markdown);
      }

      await writeTextFile(handle, SUMMARY_MD_FILENAME, Core.renderSummaryMarkdown(records));
      await writeTextFile(handle, SUMMARY_CSV_FILENAME, Core.renderSummaryCsv(records));

      showToast(`已同步 ${records.length} 篇岗位文档及汇总表到「${handle.name}」`, 'ok');
    } catch (err) {
      if (err && err.name === 'AbortError') return;
      if (err && (err.name === 'NotFoundError' || err.name === 'NotAllowedError')) {
        showToast('目录不可访问或权限已失效，请重新点击「选择文件夹」或使用直接下载', 'error');
      } else {
        showToast(`同步失败：${err?.message || '未知错误'}，可改用右侧直接下载`, 'error');
      }
    } finally {
      state.syncing = false;
      els.syncDirBtn.disabled = false;
      els.syncDirBtn.textContent = prevLabel;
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

    if (annotations.length === 0) {
      els.editorAnnotationsEmpty.hidden = false;
      els.editorAnnotationsList.hidden = true;
      els.editorAnnotationsList.replaceChildren();
      return;
    }

    els.editorAnnotationsEmpty.hidden = true;
    els.editorAnnotationsList.hidden = false;

    const frag = document.createDocumentFragment();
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
      noteInput.value = ann.note || '';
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

      li.appendChild(noteInput);
      frag.appendChild(li);
    }

    els.editorAnnotationsList.replaceChildren(frag);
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
      els.editorTitle.value = record.title || '';
      els.editorCompany.value = record.company || '';
      els.editorSalary.value = record.salary || '';
      els.editorArea.value = record.area || '';
      els.editorNextStep.value = record.nextStep || '';
      els.editorMemo.value = record.memo || '';
      els.editorJdText.value = record.jdText || '';
      updateJdLengthBadge(record.jdText);
      setDirty(false);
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
    renderAnnotations(record);
    renderHistory(record);
  }

  /* ---------- Editor Actions ---------- */

  async function selectJob(id, options = {}) {
    const { updateHash = true } = options;
    if (id === state.selectedId) return;

    if (state.isDirty && getActiveRecord()) {
      await persistActiveEditorEdits(true);
    }

    const target = id ? state.recordsById.get(id) || null : null;
    state.selectedId = target ? target.id : null;

    if (updateHash) {
      setHashJobId(state.selectedId);
    }

    renderRecordsList();
    renderEditor(target);
  }

  async function persistActiveEditorEdits(silent = false) {
    const current = getActiveRecord();
    if (!current) return null;

    const merged = getDraftMergedRecord(current);
    if (!merged) return null;
    merged.updatedAt = Date.now();

    const saved = await saveJobRecord(merged);
    setDirty(false);
    renderHeaderCount();
    renderFunnelStrip();
    renderRecordsList();
    renderEditor(saved);

    if (!silent) {
      showToast('已保存岗位档案', 'ok');
    }
    return saved;
  }

  async function handleStageTransition(nextStage) {
    const current = getActiveRecord();
    if (!current || current.stage === nextStage) return;

    const base = state.isDirty ? getDraftMergedRecord(current) : current;
    const transitioned = Core.transitionJobStage(base, nextStage, Date.now());
    if (!transitioned) return;

    const saved = await saveJobRecord(transitioned);
    setDirty(false);
    renderHeaderCount();
    renderFunnelStrip();
    renderRecordsList();
    renderEditor(saved);
    showToast(`已切换阶段：${Core.jobStageLabel(saved.stage)}`);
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

    const updated = Core.normalizeJobRecord({
      ...current,
      annotations: [...current.annotations, annotation],
      updatedAt: Date.now(),
    }, current.id);

    const saved = await saveJobRecord(updated);
    els.annQuoteInput.value = '';
    els.annNoteInput.value = '';
    renderRecordsList();
    renderEditor(saved, { preserveDraft: state.isDirty });
    showToast('已添加 JD 批注');
  }

  async function handleUpdateAnnotationNote(annId, nextNote) {
    const current = getActiveRecord();
    if (!current) return;

    const trimmed = nextNote.trim();
    let changed = false;
    const nextAnnotations = [];

    for (const ann of current.annotations) {
      if (ann.id !== annId) {
        nextAnnotations.push(ann);
        continue;
      }
      if (ann.note === trimmed) {
        nextAnnotations.push(ann);
        continue;
      }
      changed = true;
      const updatedAnn = Core.normalizeAnnotation({ ...ann, note: trimmed });
      if (updatedAnn) nextAnnotations.push(updatedAnn);
    }

    if (!changed) return;

    const updated = Core.normalizeJobRecord({
      ...current,
      annotations: nextAnnotations,
      updatedAt: Date.now(),
    }, current.id);

    const saved = await saveJobRecord(updated);
    renderRecordsList();
    renderEditor(saved, { preserveDraft: state.isDirty });
    showToast('批注已更新');
  }

  async function handleDeleteAnnotation(annId) {
    const current = getActiveRecord();
    if (!current) return;

    const nextAnnotations = current.annotations.filter(ann => ann.id !== annId);
    const updated = Core.normalizeJobRecord({
      ...current,
      annotations: nextAnnotations,
      updatedAt: Date.now(),
    }, current.id);

    const saved = await saveJobRecord(updated);
    renderRecordsList();
    renderEditor(saved, { preserveDraft: state.isDirty });
    showToast('已删除批注');
  }

  async function handleDeleteActiveJob() {
    const current = getActiveRecord();
    if (!current) return;
    const deletedTitle = current.title || '该岗位';
    const deletedId = current.id;

    state.selectedId = null;
    setDirty(false);
    setHashJobId(null);
    await removeJobRecord(deletedId);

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
    const demos = Array.isArray(Core.DEMO_JOB_RECORDS) ? Core.DEMO_JOB_RECORDS : [];
    if (demos.length === 0) {
      showToast('示例档案数据不可用', 'error');
      return;
    }

    const now = Date.now();
    const payload = {};
    let firstId = null;

    demos.forEach((raw, index) => {
      const id = raw?.id || `demo-${index + 1}`;
      const ts = now - index * 60 * 1000;
      const normalized = Core.normalizeJobRecord({
        ...raw,
        id,
        createdAt: ts,
        updatedAt: ts,
      }, id);
      if (!normalized) return;
      payload[`${JOB_PREFIX}${normalized.id}`] = normalized;
      state.recordsById.set(normalized.id, normalized);
      if (!firstId) firstId = normalized.id;
    });

    await chrome.storage.local.set(payload);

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
    if (wasSelectedDemo) {
      state.selectedId = null;
      setDirty(false);
      setHashJobId(null);
    }

    for (const id of demoIds) {
      state.recordsById.delete(id);
    }
    rebuildSortedRecords();

    await chrome.storage.local.remove(demoIds.map(id => `${JOB_PREFIX}${id}`));

    if (wasSelectedDemo) {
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
    showToast(`已清空 ${demoIds.length} 条示例数据`, 'ok');
  }

  async function handleExportJsonBackup() {
    try {
      if (state.isDirty && getActiveRecord()) {
        await persistActiveEditorEdits(true);
      }
      const all = await chrome.storage.local.get(null);
      const payload = Core.exportBackupPayload(all);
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

      await chrome.storage.local.set(parsed.data || {});
      await loadAllJobs();

      setDirty(false);
      if (state.selectedId && !state.recordsById.has(state.selectedId)) {
        state.selectedId = null;
      }
      if (!state.selectedId && state.records.length > 0) {
        state.selectedId = state.records[0].id;
      }
      setHashJobId(state.selectedId);

      renderHeaderCount();
      renderFunnelStrip();
      renderRecordsList();
      renderEditor(getActiveRecord());

      const jobCount = parsed.stats?.jobs ?? 0;
      showToast(`已恢复备份：${jobCount} 条岗位档案及全部配置`, 'ok');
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
      await persistActiveEditorEdits(true);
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

    const saved = await saveJobRecord(record);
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
    // Topbar folder & export controls
    els.pickDirBtn.addEventListener('click', async () => {
      const handle = await pickDirectoryHandle();
      if (handle) {
        showToast(`已绑定本地目录「${handle.name}」`, 'ok');
      }
    });

    els.syncDirBtn.addEventListener('click', () => {
      syncToLocalFolder();
    });

    els.downloadSummaryMdBtn.addEventListener('click', async () => {
      if (state.isDirty && getActiveRecord()) {
        await persistActiveEditorEdits(true);
      }
      const md = Core.renderSummaryMarkdown(state.records);
      downloadTextFile(SUMMARY_MD_FILENAME, md, 'text/markdown;charset=utf-8');
      showToast(`已下载 ${SUMMARY_MD_FILENAME}`);
    });

    els.exportCsvBtn.addEventListener('click', async () => {
      if (state.isDirty && getActiveRecord()) {
        await persistActiveEditorEdits(true);
      }
      const csv = Core.renderSummaryCsv(state.records);
      downloadTextFile(SUMMARY_CSV_FILENAME, csv, 'text/csv;charset=utf-8');
      showToast(`已导出 ${SUMMARY_CSV_FILENAME}`);
    });

    els.exportJsonBtn.addEventListener('click', handleExportJsonBackup);
    els.importJsonBtn.addEventListener('click', () => {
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

    // Editor dirty tracking
    const draftInputs = [
      els.editorTitle,
      els.editorCompany,
      els.editorSalary,
      els.editorArea,
      els.editorNextStep,
      els.editorMemo,
      els.editorJdText,
    ];
    for (const input of draftInputs) {
      input.addEventListener('input', () => {
        if (!getActiveRecord()) return;
        setDirty(true);
        if (input === els.editorJdText) {
          updateJdLengthBadge(els.editorJdText.value);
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
        if (getActiveRecord() && els.newJobModal.hidden) {
          event.preventDefault();
          persistActiveEditorEdits(false);
        }
        return;
      }

      if (event.key === 'Escape') {
        if (!els.newJobModal.hidden) {
          closeNewJobModal();
        } else if (!els.editorDeleteConfirm.hidden) {
          els.editorDeleteConfirm.hidden = true;
        }
      }
    });

    // Hash deep-link navigation
    window.addEventListener('hashchange', () => {
      const hashId = parseHashJobId();
      if (hashId && state.recordsById.has(hashId) && hashId !== state.selectedId) {
        selectJob(hashId, { updateHash: false });
      }
    });

    // Live sync from BOSS pages / other extension contexts
    chrome.storage.onChanged.addListener((changes, areaName) => {
      if (areaName !== 'local' || !changes) return;

      let jobChanged = false;
      let activeAffected = false;
      let activeRemoved = false;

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
          const normalized = Core.normalizeJobRecord(change.newValue, id);
          if (normalized) {
            state.recordsById.set(normalized.id, normalized);
            if (normalized.id === state.selectedId) {
              activeAffected = true;
            }
          }
        }
      }

      if (!jobChanged) return;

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
          renderEditor(latest, { preserveDraft: state.isDirty });
        }
      } else if (!state.selectedId) {
        const hashId = parseHashJobId();
        if (hashId && state.recordsById.has(hashId)) {
          selectJob(hashId, { updateHash: false });
        } else {
          renderEditor(null);
        }
      }
    });
  }

  /* ---------- Bootstrap ---------- */

  async function init() {
    renderNewJobStagePills();
    renderAnnotationColorPicker();
    bindEvents();

    const [, savedHandle] = await Promise.all([
      loadAllJobs(),
      loadSavedDirHandle(),
    ]);

    state.dirHandle = savedHandle;
    renderDirStatus();
    renderHeaderCount();
    renderFunnelStrip();

    const hashId = parseHashJobId();
    if (hashId && state.recordsById.has(hashId)) {
      state.selectedId = hashId;
    } else if (state.records.length > 0) {
      state.selectedId = state.records[0].id;
      setHashJobId(state.selectedId);
    }

    renderRecordsList();
    renderEditor(getActiveRecord());
  }

  init();
})();
