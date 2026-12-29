(() => {
  'use strict';

  if (location.hostname !== 'www.zhipin.com') return;

  const {
    jobId, normalizeCompanyName, JOB_STAGES, jobStageLabel, normalizeAnnotation,
    normalizeJobRecord, computeJdFingerprint, jobMarkdownFilename, renderJobMarkdown, RESUME_HISTORY_KEY,
  } = globalThis.JobCore;
  const storage = chrome.storage.local;
  const VAULT_META_KEY = globalThis.JobCore?.VAULT_META_KEY || 'newgang:vaultMeta';
  const isVaultReady = meta => typeof globalThis.JobCore?.isVaultReady === 'function'
    ? globalThis.JobCore.isVaultReady(meta)
    : Boolean(meta && meta.permissionState === 'granted' && String(meta.dirName || '').trim());
  const jobPrefix = 'job:';
  const listPaths = new Set(['/web/geek/jobs', '/web/geek/job-recommend', '/web/geek/job']);
  const detailPath = /^\/job_detail\/[A-Za-z0-9_-]+\.html$/;
  const idPattern = /^[A-Za-z0-9_-]+$/;
  const uiAttribute = 'data-boss-job-helper-ui';
  const uiSelector = `[${uiAttribute}]`;
  const cardSelector = 'li.job-card-box, .job-card-wrap, .job-card-wrapper, li.job-card-item';
  const linkSelector = 'a[href*="/job_detail/"]';
  const activeCardSelector = '.job-card-box.active, .job-card-wrapper.active, .job-card-box.is-active, li.job-card-box.selected, [class*="job-card"][class*="active"]';
  const standaloneDetail = ['.job-box', '.job-detail', '.detail-content', 'main', 'body'];
  const splitDetail = '.job-detail-box, .job-detail-body, .job-detail-section, .job-detail-content, .job-detail-panel, .job-detail-pane';
  const jdSelector = '.job-sec-text, .job-detail-section .desc, .job-detail-body .desc, .job-detail-box .job-sec-text, .job-detail-content .desc, .job-detail-box p.desc';
  const watchSelector = `${cardSelector}, ${activeCardSelector}, ${splitDetail}, ${jdSelector}`;
  const cardFields = {
    title: '.job-name, .job-card-name, .job-card-job-name, .job-title',
    company: '.company-name, .job-card-company-name, .company-text h3',
    salary: '.job-salary, .salary, .job-card-salary, .job-info .red, .job-card-header .red',
    area: '.company-location, .job-area, .job-card-location, .job-area-wrapper, .location-address',
  };
  const detailFields = {
    title: ['.job-banner .name h1', '.job-detail-box .job-name', '.job-detail-header .job-name', '.job-name'],
    company: ['.job-detail-box .company-name', '.sider-company .company-info a', '.company-name'],
    salary: ['.job-detail-box .salary', '.job-banner .salary', '.job-salary', '.salary'],
    area: ['.job-detail-box .job-area', '.location-address', '.job-address-desc', '.company-location'],
    hrName: ['.job-boss-info .name', '.boss-info-name', '.detail-figure + .boss-info-attr'],
    hrActive: ['.boss-active-time', '.boss-online-tag', '[class*="active-time"]'],
  };
  const colors = [['amber', '琥珀色'], ['green', '绿色'], ['red', '红色']];
  const aiVerdicts = {
    strong: ['强匹配', 'is-ai-strong'],
    stretch: ['可冲刺', 'is-ai-stretch'],
    caution: ['谨慎', 'is-ai-caution'],
    jd_only: ['仅JD拆解', 'is-ai-jdonly'],
  };

  const sheet = new CSSStyleSheet();
  sheet.replaceSync(`
    .boss-job-helper-record-bar, .boss-job-helper-record-popover, .boss-job-helper-history-badge {
      --record-white: #FFFFFF; --record-paper: #FAF7F2; --record-rule: #E6DFD3;
      --record-ink: #1B1917; --record-accent: #C63F1B; --record-muted: #665C53;
      color: var(--record-ink);
      font-family: inherit; font-size: 13px; line-height: 1.5;
      box-sizing: border-box; text-align: left;
    }
    .boss-job-helper-record-bar { margin: 0 0 12px; background: var(--record-paper); border: 1px solid var(--record-rule);
      border-radius: 10px; min-width: 0; box-shadow: 0 2px 8px rgba(27,25,23,0.05); }
    .boss-job-helper-record-row, .boss-job-helper-record-actions, .boss-job-helper-record-pills {
      display: flex; align-items: center; flex-wrap: wrap; gap: 8px;
    }
    .boss-job-helper-record-row { gap: 6px; padding: 8px 10px; }
    .boss-job-helper-record-brand { display: inline-flex; align-items: center; gap: 6px; font-weight: 700; white-space: nowrap; }
    .boss-job-helper-record-brand::before { content: ''; width: 7px; height: 7px; border-radius: 50%; background: var(--record-accent); }
    .boss-job-helper-record-pills { gap: 4px; }
    .boss-job-helper-record-pills:not(:has(> :not([hidden]))) { display: none; }
    .boss-job-helper-record-toggle { margin-inline-start: auto; }
    .boss-job-helper-record-bar :is(button, input, textarea), .boss-job-helper-record-popover :is(button, input:not([type=radio])),
    .boss-job-helper-history-badge { border: 1px solid var(--record-rule); border-radius: 8px; font: inherit;
      font-size: 13px; line-height: 1.5; color: var(--record-ink); background: var(--record-white); }
    .boss-job-helper-record-bar button, .boss-job-helper-record-popover button, .boss-job-helper-history-badge {
      min-height: 28px; padding: 3px 8px; cursor: pointer; }
    .boss-job-helper-record-row > button { display: inline-flex; align-items: center; gap: 4px; }
    .boss-job-helper-record-row > button svg { flex: none; opacity: 0.72; }
    .boss-job-helper-record-bar .boss-job-helper-record-ai {
      border-radius: 999px; font-size: 12px; white-space: nowrap;
      color: var(--record-ai-ink, var(--record-muted));
      background: color-mix(in srgb, var(--record-ai-ink, var(--record-white)) 7%, var(--record-white));
    }
    .boss-job-helper-record-ai.is-ai-strong { --record-ai-ink: #2E6547; }
    .boss-job-helper-record-ai.is-ai-stretch { --record-ai-ink: #805706; }
    .boss-job-helper-record-ai.is-ai-caution { --record-ai-ink: #9C361C; }
    .boss-job-helper-record-ai.is-ai-jdonly { --record-ai-ink: #475B71; }
    .boss-job-helper-record-ai.is-ai-stale::after {
      content: ''; flex: none; width: 5px; height: 5px; border-radius: 50%; background: #A36A08;
    }
    .boss-job-helper-stage-pills {
      display: flex; align-items: center; gap: 4px; min-width: 0; overflow-x: auto; scrollbar-width: thin;
      padding: 4px; margin: -4px;
    }
    .boss-job-helper-stage-pills button {
      flex: none; min-height: 26px; padding: 2px 7px; border-radius: 999px; font-size: 12px; white-space: nowrap;
    }
    .boss-job-helper-stage-pills button[aria-checked="true"] {
      background: var(--record-accent); border-color: var(--record-accent); color: var(--record-white); font-weight: 600;
    }
    .boss-job-helper-stage-pills[aria-disabled="true"] { opacity: .55; }
    .boss-job-helper-stage-pills[aria-disabled="true"] button { cursor: default; }
    .boss-job-helper-record-bar button:enabled:hover, .boss-job-helper-record-popover button:enabled:hover,
    .boss-job-helper-history-badge:hover { border-color: var(--record-accent); text-decoration: none; }
    .boss-job-helper-stage-pills[aria-disabled="true"] button[aria-checked="false"]:hover { border-color: var(--record-rule); }
    .boss-job-helper-record-bar :is(button, input, textarea):focus-visible,
    .boss-job-helper-record-popover :is(button, input):focus-visible, .boss-job-helper-history-badge:focus-visible {
      outline: 2px solid var(--record-accent); outline-offset: 2px; }
    .boss-job-helper-record-bar :disabled, .boss-job-helper-record-popover :disabled { opacity: .55; cursor: default; }
    .boss-job-helper-record-bar .boss-job-helper-record-primary, .boss-job-helper-record-popover .boss-job-helper-record-primary {
      background: var(--record-accent); border-color: var(--record-accent); color: var(--record-white); font-weight: 600; }
    .boss-job-helper-record-bar .boss-job-helper-record-delete { color: var(--record-accent); }
    .boss-job-helper-record-pill { border: 1px solid var(--record-rule); border-radius: 999px; padding: 0 7px;
      background: var(--record-white); color: var(--record-muted); font-size: 12px; white-space: nowrap; }
    .boss-job-helper-record-drawer { display: grid; gap: 12px; border-top: 1px solid var(--record-rule); padding: 12px; }
    .boss-job-helper-record-bar [hidden] { display: none !important; }
    .boss-job-helper-record-field { display: grid; gap: 4px; min-width: 0; font-weight: 600; }
    .boss-job-helper-record-field :is(input, textarea) { display: block; min-width: 0; width: 100%; padding: 6px 8px;
      box-sizing: border-box; font-weight: 400; }
    .boss-job-helper-record-field textarea { resize: vertical; }
    .boss-job-helper-record-ann-list { list-style: none; margin: 4px 0 0; padding: 0; }
    .boss-job-helper-record-ann-list li { display: grid; grid-template-columns: auto minmax(0, 1fr) auto; align-items: start;
      gap: 8px; padding: 8px 0; border-top: 1px solid var(--record-rule); overflow-wrap: anywhere; }
    .boss-job-helper-record-ann-list q, .boss-job-helper-record-ann-list p { display: block; margin: 0; white-space: pre-wrap; }
    .boss-job-helper-record-ann-list p, .boss-job-helper-record-hint { color: var(--record-muted); margin: 0; }
    .boss-job-helper-record-status:empty { display: none; }
    .boss-job-helper-record-status { color: var(--record-accent); margin: 0; }
    .boss-job-helper-record-bar > .boss-job-helper-record-status { padding: 0 12px 8px; }
    .boss-job-helper-record-popover { position: fixed; z-index: 2147483647; width: max-content;
      max-width: min(300px, calc(100vw - 16px)); max-height: calc(100vh - 16px); overflow: auto;
      padding: 6px; border: 1px solid var(--record-rule); border-radius: 10px; background: var(--record-paper);
      box-shadow: 0 6px 20px rgba(27,25,23,0.16); }
    .boss-job-helper-record-popover form { display: grid; gap: 8px; padding: 6px; width: 260px; max-width: 100%; }
    .boss-job-helper-record-popover q { display: block; overflow-wrap: anywhere; margin: 0; color: var(--record-muted); }
    .boss-job-helper-record-colors { display: flex; align-items: center; gap: 4px; padding: 0; margin: 0; border: 0; }
    .boss-job-helper-record-colors legend { padding: 0; font-weight: 600; }
    .boss-job-helper-record-color { display: grid; place-items: center; width: 28px; height: 28px; cursor: pointer; }
    .boss-job-helper-record-color input { position: absolute; opacity: 0; }
    .boss-job-helper-record-color input:is(:focus-visible, :checked) + span { outline: 2px solid var(--record-ink); outline-offset: 2px; }
    .boss-job-helper-record-dot { display: inline-block; width: 10px; height: 10px; border-radius: 50%; background: var(--record-ann); }
    .boss-job-helper-record-ann-list .boss-job-helper-record-dot { margin-top: 5px; }
    .boss-job-helper-record-color .boss-job-helper-record-dot { width: 14px; height: 14px; }
    :is(.boss-job-helper-ann, .boss-job-helper-record-dot).is-amber { --record-ann: #A36A08; }
    :is(.boss-job-helper-ann, .boss-job-helper-record-dot).is-green { --record-ann: #35734D; }
    :is(.boss-job-helper-ann, .boss-job-helper-record-dot).is-red { --record-ann: #C63F1B; }
    .boss-job-helper-ann { border-bottom: 2px solid var(--record-ann); }
    .boss-job-helper-history-badge { display: inline-flex; align-items: center; margin: 4px 8px 6px;
      border-radius: 999px; font-size: 12px; }
    .boss-job-helper-history-badge.is-same { color: var(--record-accent); background: var(--record-paper); }
  `);

  const records = new Map();
  const resumeUpdatedAtById = new Map();
  const companyIndex = new Map();
  const badges = new Map();
  const pending = new Set();
  let vaultReady = false;
  let vaultMetaChanged = false;
  let session;
  let route;
  let detail;
  let dossier;
  let popover;
  let highlights;
  let lastClickedCardId;
  let frame = 0;
  let indexDirty = true;

  function element(tag, className = '', text = '', marker = '') {
    const node = document.createElement(tag);
    node.setAttribute(uiAttribute, marker);
    if (className) node.className = className;
    if (text) node.textContent = text;
    return node;
  }

  function button(text, className = '') {
    const node = element('button', className, text);
    node.type = 'button';
    return node;
  }

  function actionIcon(line) {
    const ns = 'http://www.w3.org/2000/svg';
    const icon = document.createElementNS(ns, 'svg');
    icon.setAttribute('width', '12');
    icon.setAttribute('height', '12');
    icon.setAttribute('viewBox', '0 0 16 16');
    icon.setAttribute('aria-hidden', 'true');
    icon.setAttribute('fill', 'none');
    icon.setAttribute('stroke', 'currentColor');
    icon.setAttribute('stroke-width', '1.5');
    icon.setAttribute('stroke-linecap', 'round');
    icon.setAttribute('stroke-linejoin', 'round');
    const path = document.createElementNS(ns, 'path');
    path.setAttribute('d', line);
    icon.append(path);
    return icon;
  }

  function field(labelText, control, placeholder) {
    const label = element('label', 'boss-job-helper-record-field', labelText);
    control.placeholder = placeholder;
    label.append(control);
    return label;
  }

  function firstText(root, selectors) {
    for (const selector of selectors) {
      for (const node of root.querySelectorAll(selector)) {
        if (node.closest(uiSelector)) continue;
        const text = node.textContent.trim();
        if (text) return text;
      }
    }
    return '';
  }

  function isVisible(node) {
    return !node.closest('[hidden], [aria-hidden="true"]') && node.checkVisibility?.({ visibilityProperty: true }) !== false;
  }

  function linkedId(root, single = false) {
    if (!root) return null;
    let id = root.matches(linkSelector) ? jobId(root.getAttribute('href')) : null;
    if (id && !single) return id;
    for (const link of root.querySelectorAll(linkSelector)) {
      const next = jobId(link.getAttribute('href'));
      if (!next) continue;
      if (!single) return next;
      if (id && id !== next) return null;
      id = next;
    }
    return id;
  }

  function detectDetailContext() {
    const standalone = detailPath.test(location.pathname);
    if (!standalone && !listPaths.has(location.pathname.replace(/\/$/, ''))) return null;
    const blocks = [...document.querySelectorAll(jdSelector)].filter(node =>
      !node.closest(`${uiSelector}, ${cardSelector}`) && isVisible(node) &&
      !node.parentElement?.closest(jdSelector));
    const primary = blocks[0];
    let box;
    let id;
    if (standalone) {
      id = jobId(location.href);
      for (const selector of standaloneDetail) {
        box = primary?.closest(selector) ?? (primary ? null : [...document.querySelectorAll(selector)].find(isVisible));
        if (box) break;
      }
    } else {
      box = primary?.closest(splitDetail) || [...document.querySelectorAll(splitDetail)].find(isVisible);
      if (box) {
        for (let outer = box.parentElement?.closest(splitDetail); outer; outer = outer.parentElement?.closest(splitDetail)) box = outer;
      }
      const params = new URLSearchParams(location.search);
      id = linkedId(box) || [params.get('jobId'), params.get('encryptJobId')].find(value => value && idPattern.test(value));
      if (!id) {
        for (const active of document.querySelectorAll(activeCardSelector)) {
          const card = active.closest(cardSelector) ?? active;
          if (!box?.contains(card) && (id = linkedId(card, true))) break;
        }
      }
      id ||= lastClickedCardId;
    }
    if (!box || !id) return null;
    const jdBlocks = blocks.filter(block => box.contains(block));
    return { id, box, primary: jdBlocks[0], blocks: jdBlocks, standalone };
  }

  function readJdText(primary) {
    return (primary?.innerText || primary?.textContent || '').trim();
  }

  function snapshot({ id, box, primary, standalone }, jdText = readJdText(primary)) {
    const root = standalone ? document : box;
    const result = { url: `https://www.zhipin.com/job_detail/${id}.html`, jdText };
    for (const [key, selectors] of Object.entries(detailFields)) result[key] = firstText(root, selectors);
    if (!standalone && Object.keys(cardFields).some(key => !result[key])) {
      for (const card of document.querySelectorAll(cardSelector)) {
        if (box.contains(card) || linkedId(card, true) !== id) continue;
        for (const [key, selector] of Object.entries(cardFields)) result[key] ||= firstText(card, [selector]);
        if (Object.keys(cardFields).every(key => result[key])) break;
      }
    }
    result.company ||= firstText(root, ['.boss-info-attr']).split(/\s*[·•｜|]\s*/, 1)[0].trim();
    return result;
  }

  function readRecord(id, raw) {
    return raw && typeof raw === 'object' ? normalizeJobRecord({ ...raw, id }) : null;
  }

  function applyStorageChange(id, value) {
    const record = readRecord(id, value);
    if (record) records.set(id, record);
    else records.delete(id);
    indexDirty = true;
  }

  function indexResumeMetadata(history) {
    resumeUpdatedAtById.clear();
    if (!Array.isArray(history)) return;
    for (const resume of history) {
      if (typeof resume?.id !== 'string' || !resume.id) continue;
      const { id, updatedAt, parsedAt } = resume;
      resumeUpdatedAtById.set(id, Number.isFinite(updatedAt) && updatedAt > 0 ? updatedAt : parsedAt);
    }
  }

  function updateVaultReady(meta) {
    const ready = isVaultReady(meta);
    if (ready === vaultReady) return;
    vaultReady = ready;
    syncRoute();
  }

  function onStorageChange(changes, area) {
    if (area !== 'local') return;
    if (changes[VAULT_META_KEY]) {
      vaultMetaChanged = true;
      updateVaultReady(changes[VAULT_META_KEY].newValue);
    }
    if (!session) return;
    let changed = false;
    if (changes[RESUME_HISTORY_KEY]) {
      session.changedWhileLoading?.add(RESUME_HISTORY_KEY);
      indexResumeMetadata(changes[RESUME_HISTORY_KEY].newValue);
      changed = true;
    }
    for (const [key, { newValue }] of Object.entries(changes)) {
      if (!key.startsWith(jobPrefix)) continue;
      const id = key.slice(jobPrefix.length);
      if (!idPattern.test(id)) continue;
      session.changedWhileLoading?.add(key);
      applyStorageChange(id, newValue);
      changed = true;
    }
    if (changed) schedule();
  }

  async function loadRecords(active) {
    try {
      const values = await storage.get(null);
      if (session !== active) return;
      if (!active.changedWhileLoading.has(RESUME_HISTORY_KEY)) indexResumeMetadata(values[RESUME_HISTORY_KEY]);
      for (const [key, value] of Object.entries(values)) {
        if (!key.startsWith(jobPrefix) || active.changedWhileLoading.has(key)) continue;
        const id = key.slice(jobPrefix.length);
        if (idPattern.test(id)) applyStorageChange(id, value);
      }
      active.ready = true;
    } catch {
      if (session !== active) return;
      active.error = '无法读取档案，请刷新页面重试。';
    }
    active.changedWhileLoading = null;
    schedule();
  }

  function setStatus(status, text) {
    if (status.textContent !== text) status.textContent = text;
  }

  function currentDetail(id, status) {
    const context = detectDetailContext();
    if (context?.id === id) return context;
    setStatus(status, '岗位已切换，请在当前岗位重试。');
    return null;
  }

  function canCreateRecord(view) {
    // A still-rendered saved record must not turn an edit into a create after concurrent deletion.
    return !view.record && !records.has(view.id);
  }

  async function changeRecord(id, status, operation, successText, context) {
    const active = session;
    if (!vaultReady || !active?.ready || pending.has(id)) return null;
    context ??= currentDetail(id, status);
    if (!context) return null;
    const { type = 'job:mutate', patch, createIfMissing = false, transitionStage, addAnnotation, removeAnnotationId, jdText } = operation;
    const message = type === 'job:delete' ? { type, jobId: id } : {
      type, jobId: id, patch: removeAnnotationId ? {} : Object.assign(snapshot(context, jdText), patch),
      createIfMissing, preserveExistingNonEmpty: true, transitionStage, addAnnotation, removeAnnotationId,
    };
    pending.add(id);
    schedule();
    try {
      const result = await chrome.runtime.sendMessage(message);
      if (session !== active) return null;
      if (!result?.ok) throw new Error();
      setStatus(status, successText);
      return result;
    } catch {
      if (session === active) setStatus(status, '档案未更新，请重试。');
      return null;
    } finally {
      pending.delete(id);
      schedule();
    }
  }

  async function openDashboard(id, status, panel) {
    if (!vaultReady) return;
    try {
      const result = await chrome.runtime.sendMessage({ type: 'openDashboard', jobId: id, ...(panel && { panel }) });
      if (result?.ok === false) throw new Error();
    } catch {
      if (status) setStatus(status, '未能打开看板，请重试。');
      else console.warn('新岗：未能打开看板。');
    }
  }

  function overlayNonEmptySnapshot(record, live) {
    const merged = { ...(record || {}) };
    for (const key of ['title', 'company', 'salary', 'area', 'hrName', 'hrActive', 'url', 'jdText']) {
      if (typeof live?.[key] === 'string' && live[key].trim()) {
        merged[key] = live[key];
      }
    }
    return merged;
  }

  function snapshotHasChanges(record, live) {
    if (!record) return true;
    for (const key of ['title', 'company', 'salary', 'area', 'hrName', 'hrActive', 'url', 'jdText']) {
      const next = typeof live?.[key] === 'string' ? live[key].trim() : '';
      if (next && next !== String(record[key] || '').trim()) return true;
    }
    return false;
  }

  async function openAiDiagnosis(view) {
    const { id, status } = view;
    const active = session;
    if (!vaultReady || !active?.ready || pending.has(id)) return;
    const context = currentDetail(id, status);
    if (!context) return;
    const record = records.get(id);
    const jdText = readJdText(context.primary);
    const live = snapshot(context, jdText);
    if (!record || snapshotHasChanges(record, live)) {
      const result = await changeRecord(id, status, { createIfMissing: canCreateRecord(view), jdText }, '', context);
      if (!result || session !== active || !currentDetail(id, status)) return;
    }
    await openDashboard(id, status, 'ai-match');
  }

  function downloadMarkdown(record) {
    const url = URL.createObjectURL(new Blob([renderJobMarkdown(record)], { type: 'text/markdown;charset=utf-8' }));
    const link = element('a');
    link.href = url;
    link.download = jobMarkdownFilename(record);
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  function createDossier(id) {
    const bar = element('section', 'boss-job-helper-record-bar');
    bar.setAttribute('aria-label', '新岗 · 岗位档案');
    const row = element('div', 'boss-job-helper-record-row');
    const brand = element('span', 'boss-job-helper-record-brand', '档案');
    brand.title = '新岗 · 岗位档案';
    const stagePills = element('div', 'boss-job-helper-stage-pills');
    stagePills.setAttribute('role', 'radiogroup');
    stagePills.setAttribute('aria-label', '岗位阶段');
    const stageButtons = JOB_STAGES.map(({ key, label }) => {
      const pill = button(label);
      pill.setAttribute('role', 'radio');
      pill.addEventListener('click', () => {
        if (pill.getAttribute('aria-checked') === 'true') return;
        changeRecord(id, status, { createIfMissing: canCreateRecord(view), transitionStage: key }, '阶段已保存。');
      });
      return pill;
    });
    stagePills.append(...stageButtons);
    stagePills.addEventListener('keydown', event => {
      const step = event.key === 'ArrowRight' || event.key === 'ArrowDown' ? 1
        : event.key === 'ArrowLeft' || event.key === 'ArrowUp' ? -1 : 0;
      if (!step || stagePills.getAttribute('aria-disabled') === 'true') return;
      const index = stageButtons.indexOf(event.target);
      if (index === -1) return;
      event.preventDefault();
      const next = stageButtons[(index + step + stageButtons.length) % stageButtons.length];
      next.focus();
      next.click();
    });
    const pills = element('div', 'boss-job-helper-record-pills');
    const count = element('span', 'boss-job-helper-record-pill');
    const hasMemo = element('span', 'boss-job-helper-record-pill', '有笔记');
    pills.append(count, hasMemo);
    const toggle = button('', 'boss-job-helper-record-toggle');
    const toggleLabel = element('span', '', '笔记与批注 ▾');
    toggle.append(actionIcon('M4 2h8a1 1 0 0 1 1 1v10a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V3a1 1 0 0 1 1-1ZM6 6h4M6 9h4'), toggleLabel);
    const dashboard = button('看板');
    dashboard.prepend(actionIcon('M3 3h10v10H3zM6.5 3v10M9.5 3v10'));
    const aiMatch = button('AI 诊断', 'boss-job-helper-record-ai');
    row.append(brand, stagePills, pills, toggle, dashboard, aiMatch);

    const drawer = element('div', 'boss-job-helper-record-drawer');
    drawer.id = 'boss-job-helper-record-drawer';
    drawer.hidden = true;
    toggle.setAttribute('aria-controls', drawer.id);
    toggle.setAttribute('aria-expanded', 'false');
    const nextStep = element('input');
    const memo = element('textarea');
    memo.rows = 4;
    const actions = element('div', 'boss-job-helper-record-actions');
    const save = button('保存笔记', 'boss-job-helper-record-primary');
    const exportButton = button('导出 .md');
    const remove = button('删除档案', 'boss-job-helper-record-delete');
    actions.append(save, exportButton, remove);
    const annotations = element('section');
    const annotationList = element('ul', 'boss-job-helper-record-ann-list');
    annotations.append(element('strong', '', 'JD 划词批注'),
      element('p', 'boss-job-helper-record-hint', '在下方 JD 中选中文字即可写批注'), annotationList);
    drawer.append(field('下一步 / 面试时间', nextStep, '如：周四 15:00 一面 / 待发作品集'),
      field('面试与笔试笔记', memo, '记录岗位匹配点、笔试重点、反问问题…'), actions, annotations);
    const status = element('p', 'boss-job-helper-record-status');
    status.setAttribute('role', 'status');
    bar.append(row, drawer, status);

    const view = {
      id, bar, stagePills, stageButtons, count, hasMemo, aiMatch, save, exportButton, remove, annotationList, status, record: null,
      drafts: { nextStep: { control: nextStep, baseline: '' }, memo: { control: memo, baseline: '' } },
    };
    toggle.addEventListener('click', () => {
      drawer.hidden = !drawer.hidden;
      toggle.setAttribute('aria-expanded', String(!drawer.hidden));
      toggleLabel.textContent = drawer.hidden ? '笔记与批注 ▾' : '笔记与批注 ▴';
    });
    dashboard.addEventListener('click', () => openDashboard(id, status));
    aiMatch.addEventListener('click', () => openAiDiagnosis(view));
    save.addEventListener('click', async () => {
      const changes = {};
      for (const [key, { control, baseline }] of Object.entries(view.drafts)) {
        if (control.value !== baseline) changes[key] = control.value;
      }
      const result = await changeRecord(id, status, { createIfMissing: canCreateRecord(view), patch: changes }, '笔记已保存。');
      if (!result) return;
      for (const [key, value] of Object.entries(changes)) {
        const draft = view.drafts[key];
        if (draft.control.value === value) draft.control.value = draft.baseline = result.record[key];
      }
    });
    exportButton.addEventListener('click', () => {
      const record = records.get(id);
      if (record) downloadMarkdown(record);
    });
    remove.addEventListener('click', async () => {
      if (!window.confirm('删除此岗位档案？阶段记录、笔记和批注将一起删除。')) return;
      if (!await changeRecord(id, status, { type: 'job:delete' }, '档案已删除。')) return;
      for (const draft of Object.values(view.drafts)) draft.control.value = draft.baseline = '';
    });
    return view;
  }

  function updateAiMatch(view, record, detailCtx) {
    const match = record?.ai?.match;
    const primary = detailCtx?.primary;
    const live = match && detailCtx ? snapshot(detailCtx, readJdText(primary)) : null;
    const liveFingerprint = match
      ? computeJdFingerprint(live ? overlayNonEmptySnapshot(record, live) : record)
      : '';
    const recordChanged = view.record !== record;
    if (recordChanged || view.aiLiveFingerprint !== liveFingerprint) {
      view.aiLiveFingerprint = liveFingerprint;
      view.aiJdStale = Boolean(match && (
        match.jdFingerprint !== computeJdFingerprint(record) ||
        (liveFingerprint && match.jdFingerprint !== liveFingerprint)
      ));
    }
    const resumeStale = match?.mode === 'jd_only' ? resumeUpdatedAtById.size > 0
      : match?.mode === 'resume_jd' && resumeUpdatedAtById.get(match.resumeId) !== match.resumeUpdatedAt;
    const stale = view.aiJdStale || resumeStale;
    const { aiMatch } = view;
    if (!recordChanged && aiMatch.classList.contains('is-ai-stale') === stale) return;

    const verdict = match && aiVerdicts[match.verdict];
    const label = verdict?.[0] ?? 'AI 诊断';
    aiMatch.textContent = label;
    aiMatch.className = verdict ? `boss-job-helper-record-ai ${verdict[1]}` : 'boss-job-helper-record-ai';
    aiMatch.classList.toggle('is-ai-stale', stale);
    aiMatch.title = stale ? 'JD 或简历已更新 · 结果可能过期' : '在看板查看 AI 诊断';
    aiMatch.setAttribute('aria-label', stale ? `${label} · ${aiMatch.title}` : label);
  }

  function updateDossier(view, record, detailCtx) {
    updateAiMatch(view, record, detailCtx);
    const busy = pending.has(view.id);
    const disabled = !session.ready || busy;
    view.stagePills.setAttribute('aria-disabled', String(disabled));
    view.aiMatch.disabled = view.save.disabled = disabled;
    view.remove.disabled = view.exportButton.disabled = disabled || !record;
    for (const node of view.annotationList.querySelectorAll('button')) node.disabled = disabled;
    if (session.error) setStatus(view.status, session.error);
    if (view.record === record) return;
    const oldAnnotations = view.record?.annotations;
    view.record = record;
    const selected = JOB_STAGES.findIndex(({ key }) => key === record?.stage);
    view.stageButtons.forEach((pill, index) => {
      pill.setAttribute('aria-checked', String(selected === index));
      pill.tabIndex = index === Math.max(0, selected) ? 0 : -1;
    });
    view.count.hidden = view.remove.hidden = !record;
    view.count.textContent = record ? `批注 ${record.annotations.length}` : '';
    view.hasMemo.hidden = !record?.memo;
    for (const [key, draft] of Object.entries(view.drafts)) {
      const dirty = draft.control.value !== draft.baseline;
      draft.baseline = record?.[key] ?? '';
      if (!dirty) draft.control.value = draft.baseline;
    }
    if (signature(oldAnnotations) === signature(record?.annotations)) return;
    view.annotationList.replaceChildren();
    for (const { id, quote, note, color } of record?.annotations ?? []) {
      const item = element('li');
      const dot = element('span', `boss-job-helper-record-dot is-${color}`);
      dot.setAttribute('aria-hidden', 'true');
      const body = element('div');
      if (quote) body.append(element('q', '', quote));
      if (note) body.append(element('p', '', note));
      const deleteButton = button('删除', 'boss-job-helper-record-delete');
      deleteButton.setAttribute('aria-label', `删除批注：${(quote || note).slice(0, 32)}`);
      deleteButton.disabled = disabled;
      deleteButton.addEventListener('click', () => changeRecord(view.id, view.status, { removeAnnotationId: id }, '批注已删除。'));
      item.append(dot, body, deleteButton);
      view.annotationList.append(item);
    }
  }

  function signature(annotations) {
    return annotations?.length ? JSON.stringify(annotations) : '';
  }

  function clearHighlights() {
    for (const mark of highlights?.marks ?? []) mark.replaceWith(...mark.childNodes);
    highlights = null;
  }

  function wrapAnnotations(blocks, annotations) {
    const remaining = annotations.filter(annotation => annotation.quote);
    const marks = [];
    for (const block of blocks) {
      if (!remaining.length) break;
      // Flatten JD text without moving site markup or the keyword marks from content.js.
      const runs = [];
      const walker = document.createTreeWalker(block, NodeFilter.SHOW_TEXT, node =>
        node.parentElement.closest(`${uiSelector}:not([${uiAttribute}="mark"]), script, style`)
          ? NodeFilter.FILTER_REJECT : NodeFilter.FILTER_ACCEPT);
      let text = '';
      for (let node; (node = walker.nextNode());) {
        runs.push({ node, start: text.length });
        text += node.data;
      }
      const ranges = [];
      for (let i = 0; i < remaining.length;) {
        const annotation = remaining[i];
        const start = text.indexOf(annotation.quote);
        const end = start + annotation.quote.length;
        if (start < 0 || ranges.some(range => range.start < end && start < range.end)) {
          i++;
          continue;
        }
        ranges.push({ start, end, annotation });
        remaining.splice(i, 1);
      }
      // Right-to-left splits leave every earlier run offset valid.
      for (const { start, end, annotation } of ranges.sort((a, b) => b.start - a.start)) {
        for (const run of runs) {
          if (run.start >= end) break;
          const from = Math.max(0, start - run.start);
          const to = Math.min(run.node.length, end - run.start);
          if (from >= to) continue;
          if (to < run.node.length) run.node.splitText(to);
          const selected = from ? run.node.splitText(from) : run.node;
          const mark = element('span', `boss-job-helper-ann is-${annotation.color}`, '', 'ann');
          mark.title = annotation.note;
          selected.replaceWith(mark);
          mark.append(selected);
          marks.push(mark);
        }
      }
    }
    return marks;
  }

  function renderHighlights(context, annotations) {
    if (!context?.blocks.length || !annotations?.length) {
      clearHighlights();
      return;
    }
    const { id, blocks } = context;
    const key = highlights?.annotations === annotations ? highlights.key : signature(annotations);
    const texts = blocks.map(block => block.textContent);
    if (highlights?.id === id && highlights.key === key && highlights.blocks.length === blocks.length &&
      blocks.every((block, index) => block === highlights.blocks[index] && texts[index] === highlights.texts[index]) &&
      highlights.marks.every(mark => mark.isConnected)) {
      highlights.annotations = annotations;
      return;
    }
    clearHighlights();
    highlights = { id, blocks, annotations, key, texts, marks: wrapAnnotations(blocks, annotations) };
  }

  function closePopover() {
    popover?.node.remove();
    popover = null;
  }

  function positionPopover({ node, rect }) {
    const margin = 8;
    const { offsetWidth: width, offsetHeight: height } = node;
    const left = Math.max(margin, Math.min(rect.left, window.innerWidth - width - margin));
    const top = rect.bottom + margin + height <= window.innerHeight - margin ? rect.bottom + margin : rect.top - height - margin;
    node.style.left = `${left}px`;
    node.style.top = `${Math.max(margin, Math.min(top, window.innerHeight - height - margin))}px`;
  }

  function editAnnotation(selection) {
    if (popover !== selection) return;
    selection.editing = true;
    const { node, quote, id } = selection;
    const form = element('form');
    const preview = element('q', '', quote.length > 72 ? `${quote.slice(0, 72)}…` : quote);
    preview.title = quote;
    const colorPicker = element('fieldset', 'boss-job-helper-record-colors');
    colorPicker.append(element('legend', '', '批注颜色'));
    for (const [color, label] of colors) {
      const choice = element('label', 'boss-job-helper-record-color');
      const radio = element('input');
      radio.type = 'radio';
      radio.name = 'color';
      radio.value = color;
      radio.checked = color === 'amber';
      radio.setAttribute('aria-label', label);
      choice.title = label;
      choice.append(radio, element('span', `boss-job-helper-record-dot is-${color}`));
      colorPicker.append(choice);
    }
    const note = element('input');
    const actions = element('div', 'boss-job-helper-record-actions');
    const save = button('保存', 'boss-job-helper-record-primary');
    save.type = 'submit';
    const cancel = button('取消');
    cancel.addEventListener('click', closePopover);
    const status = element('p', 'boss-job-helper-record-status');
    status.setAttribute('role', 'status');
    actions.append(save, cancel);
    form.append(preview, colorPicker, field('批注', note, '写下对此处的想法…'), actions, status);
    form.addEventListener('submit', async event => {
      event.preventDefault();
      if (pending.has(id)) return;
      const annotation = normalizeAnnotation({ id: crypto.randomUUID(), quote, note: note.value, color: form.elements.color.value });
      save.disabled = true;
      const result = await changeRecord(id, status, { createIfMissing: selection.createIfMissing, addAnnotation: annotation }, '批注已保存。');
      if (result && popover === selection) {
        closePopover();
        setStatus(dossier.status, '批注已保存。');
      } else if (!result) {
        save.disabled = false;
        if (popover === selection) positionPopover(selection);
      }
    });
    node.replaceChildren(form);
    positionPopover(selection);
    note.focus({ preventScroll: true });
  }

  function onSelection(event) {
    if (event.button !== 0 || event.target.closest?.(`${uiSelector}:not([${uiAttribute}="ann"]):not([${uiAttribute}="mark"])`)) return;
    const selection = window.getSelection();
    if (!session?.ready || !detail || !selection?.rangeCount || selection.isCollapsed) return;
    const range = selection.getRangeAt(0);
    const block = detail.blocks.find(jd => jd.contains(range.startContainer) && jd.contains(range.endContainer));
    if (!block || detectDetailContext()?.id !== detail.id) return;
    const quote = selection.toString().trim();
    if (quote.length < 2 || quote.length > 300) return;
    const rect = range.getBoundingClientRect();
    if (!rect.width && !rect.height) return;
    closePopover();
    const node = element('div', 'boss-job-helper-record-popover');
    const trigger = button('写批注', 'boss-job-helper-record-primary');
    const state = { id: detail.id, block, node, rect, quote, createIfMissing: canCreateRecord(dossier), editing: false };
    trigger.addEventListener('mousedown', event => event.preventDefault());
    trigger.addEventListener('click', () => editAnnotation(state));
    node.append(trigger);
    document.body.append(node);
    popover = state;
    positionPopover(state);
  }

  function companyKey(company) {
    return normalizeCompanyName(company).toLowerCase();
  }

  function rebuildCompanyIndex() {
    companyIndex.clear();
    for (const record of records.values()) {
      const key = companyKey(record.company);
      if (!key) continue;
      if (!companyIndex.has(key)) companyIndex.set(key, []);
      companyIndex.get(key).push(record);
    }
    for (const jobs of companyIndex.values()) jobs.sort((a, b) => b.updatedAt - a.updatedAt || a.id.localeCompare(b.id));
    indexDirty = false;
  }

  function renderBadges(isList) {
    if (!isList || !records.size) {
      for (const badge of badges.values()) badge.node.remove();
      badges.clear();
      return;
    }
    if (indexDirty) rebuildCompanyIndex();
    const accepted = new Set();
    const displayed = new Set();
    const candidates = document.querySelectorAll(cardSelector);
    const children = new Map();
    for (const card of candidates) {
      const parent = card.parentElement?.closest(cardSelector);
      if (parent) children.set(parent, (children.get(parent) ?? 0) + 1);
    }
    for (const card of candidates) {
      if (children.get(card) > 1 || card.closest(`a, button, ${splitDetail}`)) continue;
      let covered = false;
      for (let parent = card.parentElement?.closest(cardSelector); parent; parent = parent.parentElement?.closest(cardSelector)) {
        if (accepted.has(parent)) { covered = true; break; }
      }
      if (covered) continue;
      const id = linkedId(card, true);
      if (!id) continue;
      accepted.add(card);
      const exact = records.get(id);
      const companyRecords = exact ? null : companyIndex.get(companyKey(firstText(card, [cardFields.company])));
      const target = exact ?? companyRecords?.[0];
      if (!target) continue;
      displayed.add(card);
      let badge = badges.get(card);
      if (!badge) {
        const node = button('');
        node.setAttribute(uiAttribute, 'history');
        badge = { node, id: target.id };
        node.addEventListener('click', event => {
          event.preventDefault();
          event.stopPropagation();
          openDashboard(badge.id);
        });
        badges.set(card, badge);
      }
      badge.id = target.id;
      const className = `boss-job-helper-history-badge ${exact ? 'is-same' : 'is-company'}`;
      const label = jobStageLabel(target.stage);
      const text = exact ? `档案：${label}${exact.memo || exact.annotations.length ? ' · 笔' : ''}`
        : `同公司 ${companyRecords.length} 条：${label}`;
      if (badge.node.className !== className) badge.node.className = className;
      if (badge.node.textContent !== text) badge.node.textContent = text;
      if (badge.node.parentElement !== card) card.append(badge.node);
    }
    for (const [card, badge] of badges) {
      if (displayed.has(card)) continue;
      badge.node.remove();
      badges.delete(card);
    }
  }

  function captureCardClick(event) {
    if (!listPaths.has(route) || event.button !== 0 || !(event.target instanceof Element)) return;
    if (event.target.closest(`${uiSelector}, ${splitDetail}`)) return;
    const link = event.target.closest('a');
    if (link && !link.matches(linkSelector)) return;
    const cardTarget = `${cardSelector}, .job-card-box`;
    const action = event.target.closest('button, input, select, [role="button"]');
    for (let card = event.target.closest(cardTarget); card; card = card.parentElement?.closest(cardTarget)) {
      if (action && action !== card && card.contains(action) && !link) return;
      const id = linkedId(card, true);
      if (!id) continue;
      lastClickedCardId = id;
      schedule();
      return;
    }
  }

  function schedule() {
    if (session && !frame) frame = requestAnimationFrame(refresh);
  }

  function refresh() {
    frame = 0;
    if (!session) return;
    detail = detectDetailContext();
    if (popover && (detail?.id !== popover.id || !detail.blocks.includes(popover.block))) closePopover();
    if (dossier && dossier.id !== detail?.id) {
      dossier.bar.remove();
      dossier = null;
    }
    if (detail) {
      dossier ??= createDossier(detail.id);
      const { bar } = dossier;
      const { primary, box } = detail;
      if (primary) {
        if (bar.parentElement !== primary.parentElement || !(bar.compareDocumentPosition(primary) & Node.DOCUMENT_POSITION_FOLLOWING)) {
          const preceding = primary.previousElementSibling;
          (preceding?.matches('.boss-job-helper-jd-banner') ? preceding : primary).before(bar);
        }
      } else if (bar.parentElement !== box) {
        box.prepend(bar);
      }
      updateDossier(dossier, records.get(detail.id), detail);
    }
    renderHighlights(detail, records.get(detail?.id)?.annotations);
    renderBadges(listPaths.has(route));
    // DOM wrappers are tagged; drain just this render's text splits and substitutions as well.
    observer.takeRecords();
  }

  function mutationRelevant(change) {
    const node = change.target instanceof Element ? change.target : change.target.parentElement;
    if (node?.closest(uiSelector)) return false;
    const withinScope = node?.closest(watchSelector) || node === detail?.box || detail?.blocks.includes(node);
    if (change.type === 'characterData') return Boolean(withinScope);
    if (change.type === 'attributes') return Boolean(withinScope || node?.querySelector(watchSelector));
    for (const nodes of [change.addedNodes, change.removedNodes]) {
      for (const child of nodes) {
        if (child instanceof Element && child.matches(uiSelector)) continue;
        if (withinScope || (child instanceof Element && (child.matches(watchSelector) || child.querySelector(watchSelector)))) return true;
      }
    }
    return false;
  }

  function contextAlive() {
    try {
      return Boolean(chrome.runtime?.id);
    } catch {
      return false;
    }
  }

  function teardownAll() {
    stop();
    try {
      chrome.storage.onChanged.removeListener(onStorageChange);
    } catch {
      // Context may already be invalidated during extension reload.
    }
    window.navigation?.removeEventListener('currententrychange', syncRoute);
    window.removeEventListener('popstate', syncRoute);
    window.removeEventListener('pagehide', stop);
    window.removeEventListener('pageshow', syncRoute);
  }

  const observer = new MutationObserver(changes => {
    if (!contextAlive()) {
      teardownAll();
      return;
    }
    if ((dossier && !dossier.bar.isConnected) || changes.some(mutationRelevant)) schedule();
  });

  function stop() {
    if (!session) return;
    session.events.abort();
    session = null;
    observer.disconnect();
    cancelAnimationFrame(frame);
    frame = 0;
    closePopover();
    clearHighlights();
    dossier?.bar.remove();
    dossier = detail = null;
    renderBadges(false);
    records.clear();
    resumeUpdatedAtById.clear();
    companyIndex.clear();
    indexDirty = true;
    lastClickedCardId = null;
    document.adoptedStyleSheets = document.adoptedStyleSheets.filter(item => item !== sheet);
  }

  function syncRoute() {
    if (!contextAlive()) {
      teardownAll();
      return;
    }
    const path = location.pathname.replace(/\/$/, '');
    const next = vaultReady && (listPaths.has(path) || detailPath.test(location.pathname)) ? path : null;
    if (next !== route) lastClickedCardId = null;
    route = next;
    if (!route) {
      stop();
      return;
    }
    if (!session) {
      const events = new AbortController();
      const { signal } = events;
      session = { events, changedWhileLoading: new Set(), ready: false, error: '' };
      document.adoptedStyleSheets = [...document.adoptedStyleSheets, sheet];
      observer.observe(document, { subtree: true, childList: true, characterData: true, attributes: true,
        attributeFilter: ['href', 'class', 'hidden', 'aria-hidden'] });
      document.addEventListener('click', captureCardClick, { capture: true, signal });
      document.addEventListener('mouseup', onSelection, { signal });
      document.addEventListener('pointerdown', event => {
        if (popover && !popover.node.contains(event.target)) closePopover();
      }, { capture: true, signal });
      document.addEventListener('keydown', event => {
        if (event.key === 'Escape') closePopover();
      }, { signal });
      window.addEventListener('resize', () => { if (popover) positionPopover(popover); }, { signal });
      document.addEventListener('scroll', () => { if (popover && !popover.editing) closePopover(); }, { capture: true, signal });
      loadRecords(session);
    }
    schedule();
  }

  window.navigation?.addEventListener('currententrychange', syncRoute);
  window.addEventListener('popstate', syncRoute);
  window.addEventListener('pagehide', stop);
  window.addEventListener('pageshow', syncRoute);
  chrome.storage.onChanged.addListener(onStorageChange);
  storage.get(VAULT_META_KEY).then(values => {
    if (!vaultMetaChanged) updateVaultReady(values[VAULT_META_KEY]);
  }, () => {
    if (!contextAlive()) teardownAll();
  });
})();
