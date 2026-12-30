(() => {
  'use strict';

  if (location.hostname !== 'www.zhipin.com') return;

  const {
    jobId: parseJobId,
    normalizeCompanyName,
    normalizeGreetingTemplates,
    renderGreetingTemplate,
  } = globalThis.JobCore;
  const isChatRoute = () => location.pathname.startsWith('/web/geek/chat');
  const inputSelectors = [
    '#chat-input',
    '[contenteditable="true"].chat-input',
    '.chat-input [contenteditable="true"]',
    '.chat-conversation [contenteditable="true"]',
    '.input-area [contenteditable="true"]',
    '.chat-editor textarea',
    'textarea.chat-input',
  ];
  const containerSelector = '.chat-input, .input-area, .chat-editor';
  const jobSelector = '.position-name, .job-name, [class*="position-name"], [class*="job-title"]';
  const companySelector = '.company-name, [class*="company-name"], .base-info .company, .top-info-content .company';
  const bossNameSelector = '.boss-name, [class*="boss-name"], .base-info .name, .top-info-content .name, .conversation-header .name, .base-info .name-box';
  const citySelector = '.city, .city-name, .job-area, [class*="location"], [class*="position-city"]';
  const jobLinkSelector = 'a[href*="/job_detail/"]';
  const jobIdAttrs = ['data-job-id', 'data-jid', 'data-encrypt-job-id', 'data-jobid', 'job-id', 'jobid'];
  const jobIdAttrSelector = jobIdAttrs.map(attr => `[${attr}]`).join(', ');
  const activeListItemSelector = [
    '.friend-content.active',
    '.geek-item.active',
    '.friend-item.active',
    '.chat-list .active',
    '.user-list .active',
    '.friend-list .active',
    '.geek-list .active',
    '[class*="friend"][class*="active"]',
    '[class*="chat-item"][class*="active"]',
    '.user-list [aria-selected="true"]',
    '.chat-list [aria-selected="true"]',
  ].join(', ');
  const uidAttrs = ['data-uid', 'data-encrypt-uid', 'data-friend-id', 'data-boss-id', 'data-chat-id', 'data-key', 'data-id', 'key'];
  const uidAttrSelector = uidAttrs.map(attr => `[${attr}]`).join(', ');
  const messageBubbleSelector = '.chat-message, .message-content, .chat-record, .message-list';
  const validJobIdPattern = /^[A-Za-z0-9_-]+$/;
  const salaryPattern = /^(?:薪资[:：]\s*)?(?:面议|薪资面议|(?:[¥￥]\s*)?\d+(?:\.\d+)?\s*[kK千万元]?(?:\s*[-~–—至]\s*\d+(?:\.\d+)?\s*[kK千万元]?)?(?:\s*(?:[·×xX/]\s*)?(?:\d+薪|[年月日天时]))?\+?)$/;
  const cityPattern = /^(?:北京|上海|广州|深圳|杭州|成都|武汉|南京|苏州|天津|重庆|西安|长沙|郑州|青岛|宁波|合肥|福州|厦门|济南|东莞|佛山|昆明|大连|沈阳|无锡|珠海|南昌|贵阳|南宁|太原|哈尔滨|长春|石家庄|[\p{Script=Han}]{2,12}(?:市|区|县|省|镇|特别行政区))(?:[·・/／]\s*[\p{Script=Han}]{1,12})*$/u;
  const companySuffix = /(?:公司|集团|企业|工作室|研究院|事务所|银行|商行|合作社)$/;
  const uiAttribute = 'data-boss-job-helper-ui';
  const uiSelector = `[${uiAttribute}]`;
  const barSelector = `${uiSelector}.boss-job-helper-chat-bar`;
  const popoverSelector = `${uiSelector}.boss-job-helper-chat-popover`;
  const storageKey = 'greetingTemplates';
  const storage = chrome.storage.local;
  const VAULT_META_KEY = globalThis.JobCore?.VAULT_META_KEY || 'newgang:vaultMeta';
  const isVaultReady = meta => typeof globalThis.JobCore?.isVaultReady === 'function'
    ? globalThis.JobCore.isVaultReady(meta)
    : Boolean(meta && meta.permissionState === 'granted' && String(meta.dirName || '').trim());
  const DRAFT_STYLE_LABELS = {
    project_fit: '项目对标',
    concise: '简洁约聊',
    pain_point: '直击痛点',
  };
  const RESUME_PAGE_URL = 'https://www.zhipin.com/web/geek/resume';

  let vaultReady = false;
  let vaultMetaChanged = false;
  let templates;
  let requestedTemplates = false;
  let renderedTemplates;
  let stylesAdopted = false;
  let bar;
  let aiTriggerBtn;
  let statusWrap;
  let status;
  let undoBtn;
  let statusTimer;
  let mountFrame = 0;
  let lastObservedConversationKey = '';
  let undoState = null;

  let popover;
  let popoverListenersBound = false;
  let progressTextNode = null;
  let openToken = 0;
  let nextRunGeneration = 0;
  const cancelledGenerations = new Set();
  let elapsedTimer = 0;

  function createEmptyPopoverState(runGeneration = nextRunGeneration) {
    return {
      open: false,
      openedConversationKey: '',
      openedContext: { job: '', company: '', jobId: '', bossName: '', activeUid: '', conversationKey: '' },
      loadingContext: false,
      loadingAgents: false,
      contextError: '',
      matchStatus: 'none',
      matchedJob: null,
      manualBoundJob: null,
      candidates: [],
      recentJobs: [],
      recentExpanded: false,
      resumes: [],
      selectedResumeId: '',
      resumeFallbackNotice: '',
      agents: [],
      selectedAgentId: '',
      preferredAgent: '',
      hostVersion: '',
      hostOutdated: false,
      agentsDetected: false,
      openMenu: '',
      greetings: null,
      staleOverride: null,
      runGeneration,
      activeRunGeneration: 0,
      runBoundJobId: '',
      running: false,
      activeRequestId: '',
      runStartedAt: 0,
      progressMessage: '',
      progressAttempt: 0,
      progressMaxAttempts: 0,
      runError: '',
      runErrorCode: '',
      runWarnings: [],
      manualMode: false,
      manualPasteText: '',
      manualApplyError: '',
      manualBusy: false,
      confirmDraftIndex: -1,
    };
  }

  let state = createEmptyPopoverState(0);

  function findChatInput() {
    for (const selector of inputSelectors) {
      for (const input of document.querySelectorAll(selector)) {
        if (!input.matches('textarea, input:not([type="hidden"])') && !input.isContentEditable) continue;
        if (input.matches(':disabled, [readonly]') || input.closest('[hidden], [aria-hidden="true"], [inert]')) continue;
        if (input.checkVisibility?.({ visibilityProperty: true }) === false) continue;
        return input;
      }
    }
    return null;
  }

  function elementText(element) {
    return (element.innerText ?? element.textContent).trim();
  }

  function firstText(scopes, selector) {
    for (const scope of scopes) {
      for (const element of scope.querySelectorAll(selector)) {
        if (element.closest(uiSelector)) continue;
        const text = elementText(element);
        if (text) return text;
      }
    }
    return '';
  }

  function normalizeKeyPart(text) {
    const normalized = typeof normalizeCompanyName === 'function'
      ? normalizeCompanyName(text)
      : String(text || '').trim().replace(/\s+/g, ' ');
    return normalized.toLowerCase();
  }

  function readJobIdAttribute(element) {
    if (!element || element.nodeType !== Node.ELEMENT_NODE) return '';
    for (const attr of jobIdAttrs) {
      const value = String(element.getAttribute(attr) || '').trim();
      if (value && validJobIdPattern.test(value)) return value;
    }
    return '';
  }

  function readUidAttribute(element) {
    if (!element || element.nodeType !== Node.ELEMENT_NODE) return '';
    for (const attr of uidAttrs) {
      const value = String(element.getAttribute(attr) || '').trim();
      if (value) return value;
    }
    return '';
  }

  function extractActiveUid(headerScopes, conversation) {
    for (const item of document.querySelectorAll(activeListItemSelector)) {
      if (item.closest(uiSelector) || item.closest('[hidden], [aria-hidden="true"]')) continue;
      if (item.checkVisibility?.({ visibilityProperty: true }) === false) continue;
      const direct = readUidAttribute(item);
      if (direct) return direct;
      for (const node of item.querySelectorAll(uidAttrSelector)) {
        if (node.closest(uiSelector)) continue;
        const nested = readUidAttribute(node);
        if (nested) return nested;
      }
      const ancestor = item.closest(uidAttrSelector);
      if (ancestor && !ancestor.closest(uiSelector)) {
        const up = readUidAttribute(ancestor);
        if (up) return up;
      }
      const domId = String(item.getAttribute('id') || '').trim();
      if (domId) return domId;
    }

    const fallbackScopes = conversation ? [conversation, ...headerScopes] : headerScopes;
    for (const scope of fallbackScopes) {
      if (scope.closest?.(uiSelector)) continue;
      const direct = readUidAttribute(scope);
      if (direct) return direct;
      if (scope === conversation) continue;
      for (const node of scope.querySelectorAll(uidAttrSelector)) {
        if (node.closest(uiSelector) || node.closest(messageBubbleSelector)) continue;
        const nested = readUidAttribute(node);
        if (nested) return nested;
      }
    }
    return '';
  }

  function extractHeaderJobId(headerScopes, conversation) {
    for (const scope of headerScopes) {
      if (scope.matches?.(jobLinkSelector)) {
        const id = parseJobId?.(scope.getAttribute('href') || scope.href);
        if (id) return id;
      }
      for (const link of scope.querySelectorAll(jobLinkSelector)) {
        if (link.closest(uiSelector) || link.closest(messageBubbleSelector)) continue;
        const id = parseJobId?.(link.getAttribute('href') || link.href);
        if (id) return id;
      }
    }

    const attrScopes = conversation ? [...headerScopes, conversation] : headerScopes;
    for (const scope of attrScopes) {
      if (scope.closest?.(uiSelector)) continue;
      const direct = readJobIdAttribute(scope);
      if (direct) return direct;
      if (scope === conversation) continue;
      for (const node of scope.querySelectorAll(jobIdAttrSelector)) {
        if (node.closest(uiSelector) || node.closest(messageBubbleSelector)) continue;
        const id = readJobIdAttribute(node);
        if (id) return id;
      }
    }

    if (conversation) {
      for (const link of conversation.querySelectorAll(jobLinkSelector)) {
        if (link.closest(uiSelector) || link.closest(messageBubbleSelector)) continue;
        const id = parseJobId?.(link.getAttribute('href') || link.href);
        if (id) return id;
      }
    }
    return '';
  }

  function extractChatContext(input) {
    const conversation = input.closest('.chat-conversation');
    const header = document.querySelector('.conversation-header');
    const headerScopes = (conversation
      ? [conversation.querySelector('.top-info-content'), conversation.querySelector('.base-info'),
        conversation.querySelector('.position-content'), conversation.querySelector('.chat-position'),
        conversation.querySelector('.conversation-header') || header]
      : [document.querySelector('.chat-conversation .top-info-content'),
        document.querySelector('.chat-conversation .base-info'),
        document.querySelector('.chat-conversation .position-content'),
        document.querySelector('.chat-conversation .chat-position'),
        header]
    ).filter(Boolean);
    const headers = conversation
      ? [...headerScopes, conversation]
      : [...headerScopes, document.querySelector('.chat-conversation')].filter(Boolean);
    const city = firstText(headers, citySelector);
    const isMetadata = text => text === city || salaryPattern.test(text) || cityPattern.test(text);
    const jobLines = firstText(headers, jobSelector).split(/\r?\n/).map(line => line.trim()).filter(Boolean);
    while (jobLines.length > 1 && isMetadata(jobLines.at(-1))) jobLines.pop();

    let company = firstText(headers, companySelector);
    if (!company) {
      for (const scope of headers) {
        const base = scope.matches('.base-info') ? scope : scope.querySelector('.base-info');
        const second = base?.querySelectorAll('span:not(:has(span))')[1];
        if (!second || second.closest(uiSelector)) continue;
        const text = elementText(second);
        if (text && !isMetadata(text) && !second.closest(citySelector) && (
          companySuffix.test(text) || second.closest('[class*="company"], [class*="employer"], [class*="enterprise"]')
        )) {
          company = text;
          break;
        }
      }
    }

    const job = jobLines.join(' ');
    const foundJobId = extractHeaderJobId(headerScopes, conversation);
    const rawBossName = firstText(headerScopes, bossNameSelector);
    const bossName = rawBossName
      .split(/\r?\n/)
      .map(line => line.trim())
      .find(line => line && line !== company && line !== job && !isMetadata(line)) || '';
    const activeUid = extractActiveUid(headerScopes, conversation);

    const normCompany = normalizeKeyPart(company);
    const normJob = normalizeKeyPart(job);
    const normBoss = normalizeKeyPart(bossName);
    const normUid = activeUid.trim();
    const normJobId = foundJobId.trim();

    // Require a distinct conversation/party identifier (recruiter UID or name) so two recruiters
    // discussing the same job never collide on conversationKey and cross-fill/undo each other.
    let conversationKey = '';
    const partyPart = normUid ? `uid:${normUid}` : (normBoss ? `boss:${normBoss}` : '');
    if (partyPart) {
      const jobPart = normJobId ? `job:${normJobId}` : ((normCompany || normJob) ? `ct:${normCompany}|${normJob}` : '');
      conversationKey = [partyPart, jobPart].filter(Boolean).join('::');
    }

    return { job, company, jobId: foundJobId, bossName, activeUid: normUid, conversationKey };
  }

  function readInputText(input) {
    if (input.matches('textarea, input')) return input.value ?? '';
    return input.innerText ?? input.textContent ?? '';
  }

  function fillInput(input, text) {
    if (input.matches('textarea, input')) {
      input.value = text;
      input.focus();
      input.dispatchEvent(new Event('input', { bubbles: true }));
      input.dispatchEvent(new Event('change', { bubbles: true }));
      return;
    }

    input.focus();
    input.textContent = text;
    const selection = document.getSelection();
    const range = document.createRange();
    range.selectNodeContents(input);
    range.collapse(false);
    if (selection) {
      selection.removeAllRanges();
      selection.addRange(range);
    }

    let event;
    try {
      event = new InputEvent('input', { bubbles: true, inputType: 'insertText', data: text });
    } catch {
      event = new Event('input', { bubbles: true });
    }
    input.dispatchEvent(event);
  }

  function createElement(tag, className = '', text = '') {
    const element = document.createElement(tag);
    if (className) element.className = className;
    if (text) element.textContent = text;
    element.setAttribute(uiAttribute, '');
    return element;
  }

  function createButton(text, className = '') {
    const button = createElement('button', className, text);
    button.type = 'button';
    return button;
  }

  function createEditorialIcon(size = 18) {
    const ns = 'http://www.w3.org/2000/svg';
    const icon = document.createElementNS(ns, 'svg');
    icon.setAttribute('width', String(size));
    icon.setAttribute('height', String(size));
    icon.setAttribute('viewBox', '0 0 18 18');
    icon.setAttribute('aria-hidden', 'true');
    icon.setAttribute('fill', 'none');
    icon.setAttribute(uiAttribute, '');
    const rect = document.createElementNS(ns, 'rect');
    rect.setAttribute('width', '18');
    rect.setAttribute('height', '18');
    rect.setAttribute('rx', '5.2');
    rect.setAttribute('fill', '#009BFF');
    rect.setAttribute(uiAttribute, '');
    const group = document.createElementNS(ns, 'g');
    group.setAttribute('transform', 'translate(2.5 2.6) scale(0.8125)');
    group.setAttribute(uiAttribute, '');
    const mainSail = document.createElementNS(ns, 'path');
    mainSail.setAttribute('d', 'M8.5 2L3.5 11.5H8.5V2Z');
    mainSail.setAttribute('fill', '#FFFFFF');
    mainSail.setAttribute(uiAttribute, '');
    const jibSail = document.createElementNS(ns, 'path');
    jibSail.setAttribute('d', 'M9.6 4.8L13 11.5H9.6V4.8Z');
    jibSail.setAttribute('fill', '#FFFFFF');
    jibSail.setAttribute('fill-opacity', '0.72');
    jibSail.setAttribute(uiAttribute, '');
    const hull = document.createElementNS(ns, 'path');
    hull.setAttribute('d', 'M2.6 13H13.4');
    hull.setAttribute('stroke', '#FFFFFF');
    hull.setAttribute('stroke-width', '1.5');
    hull.setAttribute('stroke-linecap', 'round');
    hull.setAttribute(uiAttribute, '');
    group.append(mainSail, jibSail, hull);
    icon.append(rect, group);
    return icon;
  }

  function createSparkleIcon(size = 12) {
    const ns = 'http://www.w3.org/2000/svg';
    const icon = document.createElementNS(ns, 'svg');
    icon.setAttribute('width', String(size));
    icon.setAttribute('height', String(size));
    icon.setAttribute('viewBox', '0 0 16 16');
    icon.setAttribute('aria-hidden', 'true');
    icon.setAttribute('fill', 'none');
    icon.setAttribute(uiAttribute, '');
    const path = document.createElementNS(ns, 'path');
    path.setAttribute('d', 'M8 1.8L9.55 6.45L14.2 8L9.55 9.55L8 14.2L6.45 9.55L1.8 8L6.45 6.45L8 1.8Z');
    path.setAttribute('fill', 'currentColor');
    path.setAttribute(uiAttribute, '');
    icon.append(path);
    return icon;
  }

  function copyDraftText(text, button) {
    if (!text) return;
    const handleFailure = () => {
      showBarStatus('复制失败，请手动选中草稿文本复制。', { autoClearMs: 4000 });
      if (!button?.isConnected) return;
      button.textContent = '复制失败';
      setTimeout(() => {
        if (button.isConnected) button.textContent = '复制';
      }, 1800);
    };
    if (!navigator.clipboard?.writeText) {
      handleFailure();
      return;
    }
    navigator.clipboard.writeText(text).then(() => {
      if (!button?.isConnected) return;
      button.textContent = '已复制';
      setTimeout(() => {
        if (button.isConnected) button.textContent = '复制';
      }, 1400);
    }, handleFailure);
  }

  function sendRuntimeMessage(payload) {
    if (!contextAlive()) {
      return Promise.resolve({ ok: false, code: 'context_invalidated', message: '扩展上下文已失效，请刷新页面后重试。' });
    }
    try {
      return chrome.runtime.sendMessage(payload).then(
        res => (res && typeof res === 'object' ? res : { ok: false, code: 'empty_response', message: '后台未返回响应，请重试。' }),
        err => ({ ok: false, code: 'runtime_error', message: err?.message || '与扩展后台通信失败。' }),
      );
    } catch (err) {
      return Promise.resolve({ ok: false, code: 'runtime_error', message: err?.message || '与扩展后台通信失败。' });
    }
  }

  function isHostVersionOutdated(version) {
    if (typeof version !== 'string' || !version.trim()) return false;
    const parts = version.trim().split('.').map(part => Number.parseInt(part, 10));
    if (!Number.isFinite(parts[0])) return false;
    const major = parts[0];
    const minor = Number.isFinite(parts[1]) ? parts[1] : 0;
    return major < 2 || (major === 2 && minor < 1);
  }

  function formatShortDate(ts) {
    if (!Number.isFinite(ts) || ts <= 0) return '';
    const d = new Date(ts);
    const m = String(d.getMonth() + 1).padStart(2, '0');
    const day = String(d.getDate()).padStart(2, '0');
    const h = String(d.getHours()).padStart(2, '0');
    const min = String(d.getMinutes()).padStart(2, '0');
    return `${m}-${day} ${h}:${min}`;
  }

  function formatJobTitle(job) {
    if (!job) return '';
    return [job.company, job.title].filter(Boolean).join(' · ') || job.id || '已存岗位';
  }

  function jobHasFullJd(job) {
    if (!job) return false;
    if (typeof job.hasFullJd === 'boolean') return job.hasFullJd;
    return typeof job.jdText === 'string' && job.jdText.trim().length >= 20;
  }

  function extractGreetings(source) {
    if (!source || typeof source !== 'object') return null;
    const candidate = source.aiGreetings || source.greetings || source.ai?.greetings || (Array.isArray(source.drafts) ? source : null);
    if (!candidate || !Array.isArray(candidate.drafts) || !candidate.drafts.length) return null;
    return candidate;
  }

  function getActiveBoundJob() {
    if (state.manualBoundJob) return state.manualBoundJob;
    if (state.matchStatus === 'exact_id' || state.matchStatus === 'company_title_unique') return state.matchedJob;
    return null;
  }

  function getSelectedResume() {
    return state.resumes.find(item => item.id === state.selectedResumeId) || null;
  }

  function getSelectedAgent() {
    return state.agents.find(item => item.id === state.selectedAgentId) || null;
  }

  function resolveAgentSelection(agents, preferred, current) {
    if (!Array.isArray(agents) || !agents.length) return '';
    if (current && agents.some(item => item.id === current)) return current;
    if (preferred) {
      const exact = agents.find(item => item.id === preferred);
      if (exact) return exact.id;
      const byBinary = agents.find(item => item.binary === preferred || item.id.startsWith(`${preferred}-`));
      if (byBinary) return byBinary.id;
    }
    return agents[0].id;
  }

  function computeStaleReasons() {
    const greetings = state.greetings;
    if (!greetings) return [];
    const reasons = [];
    const boundJob = getActiveBoundJob();
    const jobFp = boundJob?.jdFingerprint || (boundJob?.jdText && typeof globalThis.JobCore?.computeJdFingerprint === 'function'
      ? globalThis.JobCore.computeJdFingerprint(boundJob)
      : '');
    if (jobFp && greetings.jdFingerprint && greetings.jdFingerprint !== jobFp) {
      reasons.push('JD 已更新');
    }
    const resume = getSelectedResume();
    if (resume) {
      const resumeChanged = (greetings.resumeId && greetings.resumeId !== resume.id)
        || (Number.isFinite(greetings.resumeUpdatedAt) && greetings.resumeUpdatedAt > 0
          && Number.isFinite(resume.updatedAt) && resume.updatedAt > 0
          && greetings.resumeUpdatedAt !== resume.updatedAt);
      if (resumeChanged) reasons.push('简历已变动');
    } else if (greetings.resumeId && state.resumes.length > 0) {
      reasons.push('简历已变动');
    }
    if (!reasons.length && state.staleOverride) {
      reasons.push(state.staleOverride);
    }
    return reasons;
  }

  function formatCopilotError(code, fallbackMessage) {
    const msg = typeof fallbackMessage === 'string' ? fallbackMessage.trim() : '';
    switch (code) {
      case 'host_outdated':
        return msg || '本地桥接版本偏旧（需 v2.1.0+），请重新运行 install.mjs，或切换手动模式。';
      case 'quota_exceeded':
        return msg || '当前 Agent 额度不足或触发限流，请切换其他 Agent 或改用手动模式。';
      case 'auth_required':
        return msg || '当前 Agent 尚未登录或授权失效，请先在终端登录，或切换其他 Agent。';
      case 'timeout':
        return msg || '生成超时，已终止任务。可重试、切换 Agent 或改用手动模式。';
      case 'binary_missing':
        return msg || '未找到所选本地 Agent，请重新检测或切换手动模式。';
      case 'vault_not_ready':
        return msg || '本地数据目录未就绪，请先在看板恢复目录授权。';
      case 'cancelled':
        return '已停止生成。';
      default:
        return msg || '生成失败，请重试或切换手动模式。';
    }
  }

  function adoptStyles() {
    if (stylesAdopted) return;
    stylesAdopted = true;
    const sheet = new CSSStyleSheet();
    sheet.replaceSync(`
      ${barSelector} {
        display: flex; flex-wrap: wrap; align-items: center; gap: 6px;
        box-sizing: border-box; min-width: 0; padding: 8px 12px;
        background: #FFFFFF; border: 1px solid rgba(23, 23, 23, 0.08); border-radius: 14px;
        color: #1F1F23; font: 12.5px/1.45 -apple-system, BlinkMacSystemFont, "SF Pro Text", "PingFang SC", sans-serif;
        -webkit-font-smoothing: antialiased;
      }
      ${barSelector} [hidden], ${popoverSelector} [hidden] { display: none !important; }
      ${barSelector} .boss-job-helper-chat-brand {
        display: inline-flex; align-items: center; gap: 6px;
        padding-right: 10px; margin-inline-end: 2px; border-right: 1px solid #F0F0F3;
        color: #1F1F23; font-weight: 700; letter-spacing: -0.02em; white-space: nowrap;
      }
      ${barSelector} .boss-job-helper-chat-brand svg { flex: none; display: block; }
      ${barSelector} .boss-job-helper-chat-pill {
        display: inline-flex; align-items: center; gap: 5px;
        box-sizing: border-box; min-height: 28px; max-width: 100%; height: auto;
        margin: 0; padding: 3px 11px; border: 1px solid rgba(23, 23, 23, 0.08); border-radius: 999px;
        background: #FAFAFA; color: #5C5C62; font: inherit; font-size: 12px; font-weight: 500;
        white-space: normal; overflow-wrap: anywhere; cursor: pointer;
        transition: background-color 0.13s ease, border-color 0.13s ease, color 0.13s ease;
      }
      ${barSelector} .boss-job-helper-chat-pill:hover {
        background: #F5F5F7; border-color: rgba(23, 23, 23, 0.14); color: #1F1F23;
      }
      ${barSelector} .boss-job-helper-chat-pill:active {
        background: #E6F4FF; border-color: #BFE3FF; color: #0077CC;
      }
      ${barSelector} .boss-job-helper-chat-pill:focus-visible,
      ${barSelector} .boss-job-helper-chat-undo:focus-visible { outline: 2px solid #009BFF; outline-offset: 2px; }
      ${barSelector} .boss-job-helper-chat-ai-trigger {
        background: #E8DFFF; border-color: rgba(124, 77, 255, 0.22); color: #7C4DFF; font-weight: 600;
      }
      ${barSelector} .boss-job-helper-chat-ai-trigger svg { flex: none; color: #7C4DFF; }
      ${barSelector} .boss-job-helper-chat-ai-trigger:hover {
        background: #DDD0FF; border-color: rgba(124, 77, 255, 0.34); color: #5A2ED6;
      }
      ${barSelector} .boss-job-helper-chat-ai-trigger[aria-expanded="true"] {
        background: #FFFFFF; border-color: #7C4DFF; color: #7C4DFF;
        box-shadow: 0 0 0 2px rgba(124, 77, 255, 0.14);
      }
      ${barSelector} .boss-job-helper-chat-status-wrap {
        display: inline-flex; align-items: center; flex-wrap: wrap; gap: 6px; min-width: 0;
      }
      ${barSelector} .boss-job-helper-chat-status-wrap:empty { display: none; }
      ${barSelector} .boss-job-helper-chat-status { color: #5C5C62; overflow-wrap: anywhere; font-size: 12px; }
      ${barSelector} .boss-job-helper-chat-status:empty { display: none; }
      ${barSelector} .boss-job-helper-chat-undo {
        box-sizing: border-box; min-height: 26px; margin: 0; padding: 2px 10px;
        border: 1px solid #BFE3FF; border-radius: 999px; background: #E6F4FF;
        color: #0077CC; font: inherit; font-size: 12px; font-weight: 600; cursor: pointer;
        transition: background-color 0.13s ease, border-color 0.13s ease;
      }
      ${barSelector} .boss-job-helper-chat-undo:hover { background: #D9EFFF; border-color: #9DD5FF; }

      ${popoverSelector} {
        position: fixed; z-index: 2147483647; box-sizing: border-box;
        width: min(444px, calc(100vw - 24px)); max-height: min(560px, calc(100vh - 24px));
        display: flex; flex-direction: column; overflow: hidden;
        background: #FFFFFF; border: 1px solid rgba(23, 23, 23, 0.08); border-radius: 16px;
        box-shadow: 0 1px 2px rgba(0, 0, 0, 0.05), 0 8px 24px rgba(0, 0, 0, 0.08);
        color: #1F1F23; text-align: left;
        font: 13px/1.5 -apple-system, BlinkMacSystemFont, "SF Pro Text", "PingFang SC", sans-serif;
        -webkit-font-smoothing: antialiased;
      }
      ${popoverSelector} *, ${popoverSelector} *::before, ${popoverSelector} *::after { box-sizing: border-box; }
      ${popoverSelector} button, ${popoverSelector} textarea { font: inherit; color: inherit; }
      ${popoverSelector} button:focus-visible, ${popoverSelector} textarea:focus-visible, ${popoverSelector} a:focus-visible {
        outline: 2px solid #009BFF; outline-offset: 2px;
      }

      ${popoverSelector} .boss-job-helper-ai-head {
        display: flex; align-items: center; justify-content: space-between; gap: 8px;
        padding: 12px 16px; background: #FFFFFF; border-bottom: 1px solid #F0F0F3; flex: none;
      }
      ${popoverSelector} .boss-job-helper-ai-title-wrap { display: flex; align-items: center; gap: 8px; min-width: 0; }
      ${popoverSelector} .boss-job-helper-ai-medallion {
        width: 24px; height: 24px; border-radius: 50%; flex: none;
        display: inline-flex; align-items: center; justify-content: center;
        background: #E8DFFF; color: #7C4DFF;
      }
      ${popoverSelector} .boss-job-helper-ai-title-wrap svg { flex: none; display: block; }
      ${popoverSelector} .boss-job-helper-ai-title {
        margin: 0; font-size: 13.5px; font-weight: 600; letter-spacing: -0.02em; color: #1F1F23; white-space: nowrap;
      }
      ${popoverSelector} .boss-job-helper-ai-target {
        font-size: 12px; color: #5C5C62; overflow: hidden; text-overflow: ellipsis; white-space: nowrap;
      }
      ${popoverSelector} .boss-job-helper-ai-head-actions { display: inline-flex; align-items: center; gap: 4px; flex: none; }
      ${popoverSelector} .boss-job-helper-ai-mode-btn {
        min-height: 26px; padding: 2px 10px; border: 0; border-radius: 999px;
        background: transparent; color: #5C5C62; font-size: 12px; font-weight: 500; cursor: pointer;
        transition: background-color 0.13s ease, color 0.13s ease;
      }
      ${popoverSelector} .boss-job-helper-ai-mode-btn:hover:enabled { background: #F5F5F7; color: #1F1F23; }
      ${popoverSelector} .boss-job-helper-ai-mode-btn:disabled { opacity: 0.45; cursor: not-allowed; }
      ${popoverSelector} .boss-job-helper-ai-mode-btn[aria-pressed="true"] {
        background: #E6F4FF; color: #0077CC; font-weight: 600;
      }
      ${popoverSelector} .boss-job-helper-ai-close {
        display: inline-flex; align-items: center; justify-content: center;
        width: 26px; height: 26px; padding: 0; border: 0; border-radius: 999px;
        background: transparent; color: #5C5C62; font-size: 16px; line-height: 1; cursor: pointer;
        transition: background-color 0.13s ease, color 0.13s ease;
      }
      ${popoverSelector} .boss-job-helper-ai-close:hover { background: #F5F5F7; color: #1F1F23; }

      ${popoverSelector} .boss-job-helper-ai-body {
        display: flex; flex-direction: column; gap: 10px; padding: 12px 16px 14px;
        overflow-y: auto; min-height: 0; background: #FFFFFF;
      }

      ${popoverSelector} .boss-job-helper-ai-strip {
        display: flex; flex-direction: column; gap: 6px; padding: 9px 12px;
        border: 1px solid rgba(23, 23, 23, 0.08); border-radius: 12px; background: #FAFAFA; color: #5C5C62; font-size: 12px;
      }
      ${popoverSelector} .boss-job-helper-ai-strip.is-ok {
        background: #E2F2B8; border-color: rgba(63, 125, 32, 0.2); color: #3F7D20;
      }
      ${popoverSelector} .boss-job-helper-ai-strip.is-warn {
        background: #FFE4CC; border-color: rgba(217, 91, 0, 0.2); color: #D95B00;
      }
      ${popoverSelector} .boss-job-helper-ai-strip.is-danger {
        background: #FCE0EE; border-color: rgba(196, 43, 110, 0.2); color: #C42B6E;
      }
      ${popoverSelector} .boss-job-helper-ai-strip.is-muted {
        background: #FAFAFA; border-color: rgba(23, 23, 23, 0.08); color: #5C5C62;
      }
      ${popoverSelector} .boss-job-helper-ai-strip-row {
        display: flex; align-items: center; justify-content: space-between; gap: 8px; flex-wrap: wrap;
      }
      ${popoverSelector} .boss-job-helper-ai-strip-text { min-width: 0; overflow-wrap: anywhere; }
      ${popoverSelector} .boss-job-helper-ai-badge {
        display: inline-flex; align-items: center; padding: 2px 8px; border-radius: 999px;
        font-size: 11.5px; font-weight: 600; white-space: nowrap;
        background: #F5F5F7; color: #5C5C62; border: 0;
      }
      ${popoverSelector} .boss-job-helper-ai-badge.is-warn {
        background: #FFE4CC; color: #D95B00;
      }
      ${popoverSelector} .boss-job-helper-ai-badge.is-accent {
        padding: 2px 9px; background: #E8DFFF; color: #7C4DFF; font-size: 11.5px; font-weight: 600;
      }
      ${popoverSelector} .boss-job-helper-ai-link-btn {
        padding: 0; border: 0; background: transparent; color: #0077CC; font-size: 12px;
        font-weight: 600; cursor: pointer; text-decoration: underline; text-underline-offset: 2px;
        text-decoration-color: #BFE3FF; white-space: nowrap;
      }
      ${popoverSelector} .boss-job-helper-ai-link-btn:hover { text-decoration-color: #0077CC; }
      ${popoverSelector} a.boss-job-helper-ai-link-btn { text-decoration: underline; }

      ${popoverSelector} .boss-job-helper-ai-candidates {
        display: flex; flex-wrap: wrap; gap: 6px; margin-top: 2px;
      }
      ${popoverSelector} .boss-job-helper-ai-cand-pill {
        display: inline-flex; align-items: center; gap: 4px; max-width: 100%;
        min-height: 28px; padding: 3px 10px; border: 1px solid rgba(23, 23, 23, 0.08); border-radius: 999px;
        background: #FFFFFF; color: #1F1F23; font-size: 12px; cursor: pointer;
        overflow-wrap: anywhere; text-align: left;
        transition: background-color 0.13s ease, border-color 0.13s ease;
      }
      ${popoverSelector} .boss-job-helper-ai-cand-pill:hover {
        border-color: rgba(23, 23, 23, 0.14); background: #F5F5F7;
      }

      ${popoverSelector} .boss-job-helper-ai-recent-list {
        display: flex; flex-direction: column; gap: 4px; max-height: 150px; overflow-y: auto;
        margin-top: 4px; padding-top: 6px; border-top: 1px solid #F0F0F3;
      }
      ${popoverSelector} .boss-job-helper-ai-recent-item {
        display: flex; align-items: center; justify-content: space-between; gap: 8px; width: 100%;
        padding: 6px 10px; border: 1px solid rgba(23, 23, 23, 0.08); border-radius: 10px;
        background: #FFFFFF; color: #1F1F23; font-size: 12px; text-align: left; cursor: pointer;
        transition: background-color 0.13s ease, border-color 0.13s ease;
      }
      ${popoverSelector} .boss-job-helper-ai-recent-item:hover { border-color: rgba(23, 23, 23, 0.14); background: #F5F5F7; }
      ${popoverSelector} .boss-job-helper-ai-recent-meta { color: #5C5C62; font-size: 11px; white-space: nowrap; }

      ${popoverSelector} .boss-job-helper-ai-selector-group {
        display: flex; flex-direction: column; gap: 6px;
      }
      ${popoverSelector} .boss-job-helper-ai-selectors {
        display: flex; flex-wrap: wrap; align-items: center; gap: 6px;
      }
      ${popoverSelector} .boss-job-helper-ai-select-pill {
        display: inline-flex; align-items: center; gap: 5px; max-width: 198px; min-height: 28px;
        padding: 3px 10px; border: 1px solid rgba(23, 23, 23, 0.12); border-radius: 999px;
        background: #FFFFFF; color: #5C5C62; font-size: 12px; font-weight: 500; cursor: pointer;
        transition: border-color 0.13s ease, background-color 0.13s ease, color 0.13s ease;
      }
      ${popoverSelector} .boss-job-helper-ai-select-pill:hover:enabled {
        border-color: rgba(23, 23, 23, 0.18); background: #F5F5F7; color: #1F1F23;
      }
      ${popoverSelector} .boss-job-helper-ai-select-pill:disabled { opacity: 0.48; cursor: not-allowed; }
      ${popoverSelector} .boss-job-helper-ai-select-pill[aria-expanded="true"] {
        border-color: #BFE3FF; background: #E6F4FF; color: #0077CC; font-weight: 600;
      }
      ${popoverSelector} .boss-job-helper-ai-select-label {
        overflow: hidden; text-overflow: ellipsis; white-space: nowrap;
      }
      ${popoverSelector} .boss-job-helper-ai-menu {
        width: 100%; max-height: 184px; overflow-y: auto; padding: 6px;
        border: 1px solid rgba(23, 23, 23, 0.08); border-radius: 14px; background: #FFFFFF;
        box-shadow: 0 1px 2px rgba(0, 0, 0, 0.05), 0 8px 24px rgba(0, 0, 0, 0.08);
        display: flex; flex-direction: column; gap: 2px;
      }
      ${popoverSelector} .boss-job-helper-ai-menu-item {
        display: flex; align-items: center; justify-content: space-between; gap: 8px; width: 100%;
        padding: 7px 10px; border: 0; border-radius: 10px; background: transparent;
        color: #1F1F23; font-size: 12.5px; text-align: left; cursor: pointer;
        transition: background-color 0.12s ease;
      }
      ${popoverSelector} .boss-job-helper-ai-menu-item:hover { background: #F5F5F7; }
      ${popoverSelector} .boss-job-helper-ai-menu-item[aria-checked="true"] {
        background: #E6F4FF; color: #0077CC; font-weight: 600;
      }
      ${popoverSelector} .boss-job-helper-ai-menu-sub { color: #5C5C62; font-size: 11px; white-space: nowrap; }
      ${popoverSelector} .boss-job-helper-ai-menu-sep { height: 1px; margin: 4px 6px; background: #F0F0F3; }

      ${popoverSelector} .boss-job-helper-ai-actions {
        display: flex; align-items: center; justify-content: space-between; gap: 8px; flex-wrap: wrap;
      }
      ${popoverSelector} .boss-job-helper-ai-btn-group { display: inline-flex; align-items: center; gap: 6px; flex-wrap: wrap; }
      ${popoverSelector} .boss-job-helper-ai-primary {
        min-height: 30px; padding: 0 14px; border: 1px solid #009BFF; border-radius: 999px;
        background: #009BFF; color: #FFFFFF; font-size: 12.5px; font-weight: 600; cursor: pointer;
        transition: background-color 0.13s ease, border-color 0.13s ease;
      }
      ${popoverSelector} .boss-job-helper-ai-primary:hover:enabled { background: #008AE8; border-color: #008AE8; }
      ${popoverSelector} .boss-job-helper-ai-primary:disabled { opacity: 0.42; cursor: not-allowed; }
      ${popoverSelector} .boss-job-helper-ai-secondary {
        min-height: 28px; padding: 0 11px; border: 0; border-radius: 999px;
        background: transparent; color: #5C5C62; font-size: 12px; font-weight: 500; cursor: pointer;
        transition: background-color 0.13s ease, color 0.13s ease;
      }
      ${popoverSelector} .boss-job-helper-ai-secondary:hover:enabled { background: #F5F5F7; color: #1F1F23; }
      ${popoverSelector} .boss-job-helper-ai-secondary:disabled { opacity: 0.42; cursor: not-allowed; }
      ${popoverSelector} .boss-job-helper-ai-stop {
        min-height: 30px; padding: 0 12px; border: 1px solid rgba(196, 43, 110, 0.22); border-radius: 999px;
        background: #FCE0EE; color: #C42B6E; font-size: 12px; font-weight: 600; cursor: pointer;
        transition: background-color 0.13s ease, border-color 0.13s ease;
      }
      ${popoverSelector} .boss-job-helper-ai-stop:hover { background: #F9CEE3; border-color: #C42B6E; }

      ${popoverSelector} .boss-job-helper-ai-progress {
        display: flex; align-items: center; gap: 8px; padding: 9px 12px;
        border: 1px solid rgba(124, 77, 255, 0.2); border-radius: 12px; background: #F7F4FF;
        color: #7C4DFF; font-size: 12px; font-weight: 500;
      }
      ${popoverSelector} .boss-job-helper-ai-dot {
        width: 7px; height: 7px; border-radius: 50%; background: #7C4DFF; flex: none;
        animation: boss-job-helper-pulse 1.2s ease-in-out infinite;
      }
      @keyframes boss-job-helper-pulse {
        0%, 100% { opacity: 0.35; transform: scale(0.9); }
        50% { opacity: 1; transform: scale(1.1); }
      }

      ${popoverSelector} .boss-job-helper-ai-drafts {
        display: flex; flex-direction: column; gap: 8px; padding-top: 2px;
      }
      ${popoverSelector} .boss-job-helper-ai-drafts-meta {
        display: flex; align-items: center; justify-content: space-between; gap: 6px; flex-wrap: wrap;
        padding-bottom: 2px; font-size: 11.5px; color: #5C5C62;
      }
      ${popoverSelector} .boss-job-helper-ai-card {
        display: flex; flex-direction: column; gap: 8px; padding: 13px 14px;
        border: 1px solid #F0F0F3; border-radius: 12px; background: #FFFFFF;
        transition: background-color 0.13s ease, border-color 0.13s ease;
      }
      ${popoverSelector} .boss-job-helper-ai-card:hover {
        background: #FAFAFA; border-color: rgba(23, 23, 23, 0.08);
      }
      ${popoverSelector} .boss-job-helper-ai-card-head {
        display: flex; align-items: center; justify-content: space-between; gap: 8px;
      }
      ${popoverSelector} .boss-job-helper-ai-card-chars {
        font-size: 11.5px; color: #5C5C62; font-variant-numeric: tabular-nums; white-space: nowrap;
      }
      ${popoverSelector} .boss-job-helper-ai-card-text {
        margin: 0; font-size: 13.5px; line-height: 1.65; color: #1F1F23;
        white-space: pre-wrap; overflow-wrap: anywhere;
      }
      ${popoverSelector} .boss-job-helper-ai-card-actions {
        display: flex; align-items: center; gap: 6px; margin-top: 2px;
      }
      ${popoverSelector} .boss-job-helper-ai-fill-btn {
        min-height: 28px; padding: 0 12px; border: 1px solid #009BFF; border-radius: 999px;
        background: #009BFF; color: #FFFFFF; font-size: 12px; font-weight: 600; cursor: pointer;
        white-space: nowrap; transition: background-color 0.13s ease, border-color 0.13s ease;
      }
      ${popoverSelector} .boss-job-helper-ai-fill-btn:hover {
        background: #008AE8; border-color: #008AE8; color: #FFFFFF;
      }

      ${popoverSelector} .boss-job-helper-ai-confirm {
        display: flex; flex-direction: column; gap: 6px; padding: 9px 11px;
        border: 1px solid rgba(217, 91, 0, 0.2); border-radius: 10px; background: #FFE4CC;
        color: #D95B00; font-size: 12px; font-weight: 500;
      }
      ${popoverSelector} .boss-job-helper-ai-confirm-btns { display: flex; flex-wrap: wrap; gap: 6px; }
      ${popoverSelector} .boss-job-helper-ai-confirm-btn {
        min-height: 26px; padding: 0 11px; border: 1px solid rgba(23, 23, 23, 0.12); border-radius: 999px;
        background: #FFFFFF; color: #5C5C62; font-size: 12px; font-weight: 500; cursor: pointer;
        transition: background-color 0.13s ease, border-color 0.13s ease, color 0.13s ease;
      }
      ${popoverSelector} .boss-job-helper-ai-confirm-btn:hover {
        border-color: rgba(23, 23, 23, 0.18); background: #F5F5F7; color: #1F1F23;
      }
      ${popoverSelector} .boss-job-helper-ai-confirm-btn.is-primary {
        background: #009BFF; border-color: #009BFF; color: #FFFFFF; font-weight: 600;
      }
      ${popoverSelector} .boss-job-helper-ai-confirm-btn.is-primary:hover {
        background: #008AE8; border-color: #008AE8; color: #FFFFFF;
      }

      ${popoverSelector} .boss-job-helper-ai-manual {
        display: flex; flex-direction: column; gap: 8px; padding-top: 10px;
        border-top: 1px solid #F0F0F3; background: transparent;
      }
      ${popoverSelector} .boss-job-helper-ai-manual-hint {
        margin: 0; font-size: 12px; line-height: 1.55; color: #5C5C62;
      }
      ${popoverSelector} .boss-job-helper-ai-textarea {
        width: 100%; min-height: 76px; padding: 9px 11px;
        border: 1px solid rgba(23, 23, 23, 0.14); border-radius: 10px; background: #FAFAFA;
        color: #1F1F23; font-size: 12.5px; line-height: 1.5; resize: vertical;
        transition: border-color 0.13s ease, background-color 0.13s ease;
      }
      ${popoverSelector} .boss-job-helper-ai-textarea:focus {
        background: #FFFFFF; border-color: #009BFF; outline: none;
      }

      ${popoverSelector} .boss-job-helper-ai-foot {
        display: flex; align-items: center; justify-content: space-between; gap: 8px;
        padding: 9px 16px; background: #FAFAFA; border-top: 1px solid #F0F0F3;
        font-size: 11.5px; color: #5C5C62; flex: none;
      }

      @media (prefers-reduced-motion: reduce) {
        ${barSelector} .boss-job-helper-chat-pill,
        ${barSelector} .boss-job-helper-chat-undo,
        ${popoverSelector} .boss-job-helper-ai-mode-btn,
        ${popoverSelector} .boss-job-helper-ai-select-pill,
        ${popoverSelector} .boss-job-helper-ai-primary,
        ${popoverSelector} .boss-job-helper-ai-secondary,
        ${popoverSelector} .boss-job-helper-ai-fill-btn,
        ${popoverSelector} .boss-job-helper-ai-card { transition: none; }
        ${popoverSelector} .boss-job-helper-ai-dot { animation: none; }
      }
      @media (pointer: coarse) {
        ${barSelector} .boss-job-helper-chat-pill { min-height: 44px; }
      }
    `);
    document.adoptedStyleSheets = [...document.adoptedStyleSheets, sheet];
  }

  function createBar() {
    adoptStyles();

    bar = createElement('div', 'boss-job-helper-chat-bar');
    bar.setAttribute('role', 'group');
    bar.setAttribute('aria-label', '招呼模板');

    const brand = createElement('span', 'boss-job-helper-chat-brand');
    const icon = createEditorialIcon(18);
    brand.append(icon, '新岗 · 招呼');

    aiTriggerBtn = createButton('', 'boss-job-helper-chat-pill boss-job-helper-chat-ai-trigger');
    aiTriggerBtn.setAttribute('aria-haspopup', 'dialog');
    aiTriggerBtn.setAttribute('aria-expanded', 'false');
    const triggerIcon = createSparkleIcon(12);
    aiTriggerBtn.append(triggerIcon, '生成开场白');
    aiTriggerBtn.addEventListener('click', event => {
      event.stopPropagation();
      if (!vaultReady || !isChatRoute()) return;
      if (state.open) {
        closePopover({ restoreFocus: false });
      } else {
        openPopover();
      }
    });

    statusWrap = createElement('span', 'boss-job-helper-chat-status-wrap');
    status = createElement('span', 'boss-job-helper-chat-status');
    status.setAttribute('role', 'status');
    status.setAttribute('aria-live', 'polite');

    undoBtn = createButton('撤销填入', 'boss-job-helper-chat-undo');
    undoBtn.hidden = true;
    undoBtn.addEventListener('click', event => {
      event.stopPropagation();
      handleUndoFill();
    });

    statusWrap.append(status, undoBtn);
    bar.append(brand, aiTriggerBtn, statusWrap);
  }

  function clearStatus(keepUndo = false) {
    clearTimeout(statusTimer);
    if (status) status.textContent = '';
    if (!keepUndo) {
      undoState = null;
      if (undoBtn) undoBtn.hidden = true;
    }
  }

  function showBarStatus(message, { autoClearMs = 0, showUndo = false } = {}) {
    clearTimeout(statusTimer);
    if (status) status.textContent = message;
    if (undoBtn) undoBtn.hidden = !showUndo;
    if (!showUndo) undoState = null;
    if (autoClearMs > 0) {
      statusTimer = setTimeout(() => {
        if (!undoState) clearStatus();
      }, autoClearMs);
    }
  }

  function handleUndoFill() {
    if (!undoState || !undoState.conversationKey || !vaultReady || !isChatRoute()) {
      clearStatus();
      return;
    }
    const input = findChatInput();
    if (!input) {
      showBarStatus('未找到输入框，已取消撤销', { autoClearMs: 2500 });
      return;
    }
    const liveCtx = extractChatContext(input);
    if (!liveCtx.conversationKey || liveCtx.conversationKey !== undoState.conversationKey) {
      showBarStatus(liveCtx.conversationKey ? '会话已切换，已取消撤销' : '未能识别当前会话，已取消撤销', { autoClearMs: 2500 });
      return;
    }
    const currentText = readInputText(input);
    if (currentText !== undoState.filledText && currentText !== undoState.observedFilledText) {
      showBarStatus('输入框已手动修改，未执行撤销以防覆盖', { autoClearMs: 3500, showUndo: false });
      return;
    }
    const previousText = undoState.previousText;
    undoState = null;
    fillInput(input, previousText);
    showBarStatus('已撤销填入', { autoClearMs: 2500 });
  }

  function renderPills() {
    while (bar.firstElementChild.nextElementSibling !== aiTriggerBtn) {
      bar.firstElementChild.nextElementSibling.remove();
    }
    const list = Array.isArray(templates) ? templates : [];
    const pills = document.createDocumentFragment();
    for (const tpl of list) {
      const pill = createButton(tpl.name, 'boss-job-helper-chat-pill');
      pill.title = tpl.text;
      pill.addEventListener('click', event => {
        event.stopPropagation();
        if (!vaultReady || !isChatRoute()) return;
        const input = findChatInput();
        if (!input) return;
        fillInput(input, renderGreetingTemplate(tpl.text, extractChatContext(input)));
        showBarStatus(`已填入「${tpl.name}」，确认后手动发送`, { autoClearMs: 2500, showUndo: false });
      });
      pills.append(pill);
    }
    bar.insertBefore(pills, aiTriggerBtn);
    renderedTemplates = templates;
  }

  function positionPopover() {
    if (!state.open || !popover || !bar?.isConnected) return;
    const rect = bar.getBoundingClientRect();
    const popWidth = Math.min(440, Math.max(280, window.innerWidth - 24));
    popover.style.width = `${popWidth}px`;

    let left = rect.left;
    if (left + popWidth > window.innerWidth - 12) {
      left = Math.max(12, window.innerWidth - popWidth - 12);
    }
    if (left < 12) left = 12;
    popover.style.left = `${Math.round(left)}px`;

    const spaceAbove = rect.top - 16;
    if (spaceAbove >= 220) {
      popover.style.top = 'auto';
      popover.style.bottom = `${Math.max(12, Math.round(window.innerHeight - rect.top + 8))}px`;
      popover.style.maxHeight = `${Math.min(560, Math.max(220, Math.floor(spaceAbove)))}px`;
    } else {
      popover.style.bottom = 'auto';
      popover.style.top = '12px';
      popover.style.maxHeight = `${Math.max(220, window.innerHeight - 24)}px`;
    }
  }

  function formatProgressText() {
    const elapsedSec = state.runStartedAt > 0 ? Math.max(0, Math.floor((Date.now() - state.runStartedAt) / 1000)) : 0;
    const suffixParts = [];
    if (state.progressAttempt > 0 && state.progressMaxAttempts > 0) {
      suffixParts.push(`第 ${state.progressAttempt}/${state.progressMaxAttempts} 次`);
    }
    suffixParts.push(`${elapsedSec}s`);
    return `${state.progressMessage || '正在生成定制开场白…'}（${suffixParts.join(' · ')}）`;
  }

  function stopElapsedTimer() {
    if (elapsedTimer) {
      clearInterval(elapsedTimer);
      elapsedTimer = 0;
    }
  }

  function startElapsedTimer() {
    stopElapsedTimer();
    elapsedTimer = setInterval(() => {
      if (!state.open || !state.running) {
        stopElapsedTimer();
        return;
      }
      if (progressTextNode?.isConnected) {
        progressTextNode.textContent = formatProgressText();
      }
    }, 1000);
  }

  function onDocumentPointerDown(event) {
    if (!state.open) return;
    const target = event.target;
    if (popover?.contains(target)) {
      if (state.openMenu && !target.closest?.('.boss-job-helper-ai-selector-group')) {
        state.openMenu = '';
        renderPopover();
      }
      return;
    }
    if (aiTriggerBtn?.contains(target)) return;
    closePopover({ restoreFocus: false });
  }

  function onDocumentKeyDown(event) {
    if (!state.open || event.key !== 'Escape') return;
    event.preventDefault();
    event.stopPropagation();
    if (state.openMenu) {
      state.openMenu = '';
      renderPopover();
      return;
    }
    if (state.confirmDraftIndex >= 0) {
      state.confirmDraftIndex = -1;
      renderPopover();
      return;
    }
    closePopover({ restoreFocus: true });
  }

  function onViewportChange() {
    positionPopover();
  }

  function bindPopoverListeners() {
    if (popoverListenersBound) return;
    popoverListenersBound = true;
    document.addEventListener('pointerdown', onDocumentPointerDown, true);
    document.addEventListener('keydown', onDocumentKeyDown, true);
    window.addEventListener('resize', onViewportChange, { passive: true });
    window.addEventListener('scroll', onViewportChange, { capture: true, passive: true });
  }

  function unbindPopoverListeners() {
    if (!popoverListenersBound) return;
    popoverListenersBound = false;
    document.removeEventListener('pointerdown', onDocumentPointerDown, true);
    document.removeEventListener('keydown', onDocumentKeyDown, true);
    window.removeEventListener('resize', onViewportChange);
    window.removeEventListener('scroll', onViewportChange, { capture: true });
  }

  function markGenerationCancelled(gen) {
    if (!Number.isInteger(gen) || gen <= 0) return;
    cancelledGenerations.add(gen);
    if (cancelledGenerations.size > 64) {
      const oldest = cancelledGenerations.values().next().value;
      cancelledGenerations.delete(oldest);
    }
  }

  function cancelActiveRun({ recordCancelled = true, showCancelledNotice = false } = {}) {
    const wasRunning = state.running;
    const activeGen = state.activeRunGeneration || state.runGeneration;
    const reqId = state.activeRequestId;
    const convKey = state.openedConversationKey;
    if (wasRunning && recordCancelled) markGenerationCancelled(activeGen);
    state.runGeneration = ++nextRunGeneration;
    state.running = false;
    state.activeRequestId = '';
    state.activeRunGeneration = 0;
    state.runBoundJobId = '';
    stopElapsedTimer();
    if (showCancelledNotice) {
      state.runErrorCode = 'cancelled';
      state.runError = '已停止生成。';
    }
    if (wasRunning && convKey) {
      sendRuntimeMessage({
        type: 'copilot:cancel',
        requestId: reqId || '',
        conversationKey: convKey,
      });
    }
  }

  function closePopover({ restoreFocus = false } = {}) {
    openToken++;
    stopElapsedTimer();
    progressTextNode = null;
    const wasOpen = state.open;
    state = createEmptyPopoverState(++nextRunGeneration);
    unbindPopoverListeners();
    if (popover?.parentNode) popover.remove();
    if (aiTriggerBtn) {
      aiTriggerBtn.setAttribute('aria-expanded', 'false');
      if (restoreFocus && wasOpen && aiTriggerBtn.isConnected) aiTriggerBtn.focus();
    }
  }

  function openPopover() {
    const input = findChatInput();
    if (!input || !bar?.isConnected) return;
    const ctx = extractChatContext(input);
    if (!ctx.conversationKey) {
      showBarStatus('未能识别当前会话，请先选中具体聊天后再试', { autoClearMs: 2500, showUndo: false });
      return;
    }
    const token = ++openToken;
    stopElapsedTimer();
    state = createEmptyPopoverState(++nextRunGeneration);
    state.open = true;
    state.openedContext = ctx;
    state.openedConversationKey = ctx.conversationKey;
    state.loadingContext = true;
    state.loadingAgents = true;
    lastObservedConversationKey = ctx.conversationKey;

    if (!popover) {
      adoptStyles();
      popover = createElement('div', 'boss-job-helper-chat-popover');
      popover.setAttribute('role', 'dialog');
      popover.setAttribute('aria-label', 'AI 定制开场白');
    }
    if (!popover.isConnected) document.body.append(popover);
    if (aiTriggerBtn) aiTriggerBtn.setAttribute('aria-expanded', 'true');
    bindPopoverListeners();
    renderPopover();
    positionPopover();

    loadChatContext(token, ctx);
    loadAgents(token, false);
  }

  function applyChatContextResponse(res) {
    if (!res?.ok) {
      state.contextError = res?.message || res?.error || '未能读取岗位与简历上下文，请重试。';
      return;
    }
    state.contextError = '';
    const matchStatus = res.matchStatus || res.matchType || res.status || (res.matchedJob ? 'exact_id' : 'none');
    state.matchStatus = matchStatus;
    state.matchedJob = res.matchedJob || res.job || null;
    state.candidates = Array.isArray(res.candidates) ? res.candidates : [];
    state.recentJobs = Array.isArray(res.recentJobs) ? res.recentJobs : [];
    state.resumes = Array.isArray(res.resumes) ? res.resumes : [];

    const savedDefaultId = res.preferredDefaultResumeId ?? res.settings?.defaultResumeId ?? res.copilotSettings?.defaultResumeId ?? '';
    const resolvedDefaultId = res.defaultResumeId || savedDefaultId;
    const preferredAgent = res.preferredAgent || res.copilotSettings?.preferredAgent || res.settings?.preferredAgent || '';
    if (preferredAgent && !state.preferredAgent) state.preferredAgent = preferredAgent;

    if (state.resumes.length > 0) {
      const savedMatch = savedDefaultId && state.resumes.find(item => item.id === savedDefaultId);
      const resolvedMatch = resolvedDefaultId && state.resumes.find(item => item.id === resolvedDefaultId);
      const chosen = savedMatch || resolvedMatch || state.resumes[0];
      state.selectedResumeId = chosen.id;
      const defaultMissing = Boolean(res.defaultResumeMissing || (savedDefaultId && !savedMatch));
      state.resumeFallbackNotice = defaultMissing
        ? `原简历已移除，已切换为「${chosen.fileName || '最新简历'}」`
        : '';
    } else {
      state.selectedResumeId = '';
      state.resumeFallbackNotice = '';
    }

    if (state.agents.length > 0) {
      state.selectedAgentId = resolveAgentSelection(state.agents, state.preferredAgent, state.selectedAgentId);
    }

    const active = res.activeTask || res.activeRun || null;
    if (active && (!active.conversationKey || active.conversationKey === state.openedConversationKey)) {
      const activeJobId = typeof active.jobId === 'string' ? active.jobId.trim() : '';
      const autoBoundId = getActiveBoundJob()?.id || '';
      if (activeJobId && activeJobId !== autoBoundId) {
        const restoredJob = active.activeJob
          || (state.matchedJob?.id === activeJobId ? state.matchedJob : null)
          || state.candidates.find(item => item.id === activeJobId)
          || state.recentJobs.find(item => item.id === activeJobId)
          || { id: activeJobId, title: state.openedContext.job || '', company: state.openedContext.company || '', hasFullJd: false };
        state.manualBoundJob = restoredJob;
      } else if (!activeJobId && autoBoundId) {
        state.manualBoundJob = null;
      }
      state.running = true;
      state.activeRunGeneration = state.runGeneration;
      state.runBoundJobId = activeJobId;
      state.activeRequestId = active.requestId || '';
      state.runStartedAt = Number.isFinite(active.startedAt) && active.startedAt > 0 ? active.startedAt : Date.now();
      state.progressMessage = active.message || '正在生成定制开场白…';
      state.progressAttempt = Number(active.attempt) || 1;
      state.progressMaxAttempts = Number(active.maxAttempts) || 3;
      startElapsedTimer();
    }

    const boundJob = getActiveBoundJob();
    state.greetings = extractGreetings(res) || extractGreetings(boundJob);
    state.staleOverride = res.staleReason || (res.stale === true ? '结果可能已过期' : null);
  }

  async function loadChatContext(token, ctx) {
    const res = await sendRuntimeMessage({
      type: 'copilot:getChatContext',
      jobId: ctx.jobId || '',
      company: ctx.company || '',
      title: ctx.job || '',
      conversationKey: ctx.conversationKey || '',
    });
    if (token !== openToken || !state.open) return;
    state.loadingContext = false;
    applyChatContextResponse(res);
    renderPopover();
    positionPopover();
  }

  async function loadAgents(token, force = false) {
    state.loadingAgents = true;
    renderPopover();
    const res = await sendRuntimeMessage({
      type: 'copilot:detectAgents',
      ...(force ? { force: true } : {}),
    });
    if (token !== openToken || !state.open) return;
    state.loadingAgents = false;
    state.agentsDetected = true;

    const hostVersion = String(res?.hostVersion || res?.bridgeVersion || '');
    state.hostVersion = hostVersion;
    state.hostOutdated = Boolean(
      res?.hostOutdated === true || res?.code === 'host_outdated' || isHostVersionOutdated(hostVersion),
    );
    const preferred = res?.preferredAgent || res?.copilotSettings?.preferredAgent || res?.settings?.preferredAgent || state.preferredAgent;
    if (preferred) state.preferredAgent = preferred;

    const agents = Array.isArray(res?.agents) ? res.agents.filter(item => item && item.id && item.available !== false) : [];
    state.agents = agents;
    state.selectedAgentId = resolveAgentSelection(agents, state.preferredAgent, state.selectedAgentId);
    renderPopover();
    positionPopover();
  }

  async function bindSavedJob(job) {
    if (!job?.id) return;
    const token = openToken;
    cancelActiveRun({ recordCancelled: true, showCancelledNotice: false });
    const gen = state.runGeneration;
    state.manualBoundJob = job;
    state.recentExpanded = false;
    state.confirmDraftIndex = -1;
    state.runError = '';
    state.runErrorCode = '';
    state.greetings = extractGreetings(job);
    state.staleOverride = null;
    renderPopover();
    positionPopover();

    const res = await sendRuntimeMessage({
      type: 'copilot:getChatContext',
      jobId: job.id,
      company: job.company || '',
      title: job.title || '',
      conversationKey: state.openedConversationKey,
    });
    if (token !== openToken || !state.open || state.runGeneration !== gen || state.manualBoundJob?.id !== job.id) return;
    if (res?.ok) {
      if (res.matchedJob) state.manualBoundJob = res.matchedJob;
      const fetched = extractGreetings(res) || extractGreetings(res.matchedJob);
      if (fetched) state.greetings = fetched;
      state.staleOverride = res.staleReason || (res.stale === true ? '结果可能已过期' : null);
      renderPopover();
      positionPopover();
    }
  }

  function unbindManualJob() {
    cancelActiveRun({ recordCancelled: true, showCancelledNotice: false });
    state.manualBoundJob = null;
    state.confirmDraftIndex = -1;
    state.runError = '';
    state.runErrorCode = '';
    state.greetings = (state.matchStatus === 'exact_id' || state.matchStatus === 'company_title_unique')
      ? extractGreetings(state.matchedJob)
      : null;
    state.staleOverride = null;
    renderPopover();
    positionPopover();
  }

  function persistCopilotSettings() {
    const patch = {
      defaultResumeId: state.selectedResumeId || '',
      preferredAgent: state.selectedAgentId || '',
    };
    sendRuntimeMessage({
      type: 'copilot:saveSettings',
      patch,
      ...patch,
    });
  }

  function buildTaskTargetPayload() {
    const boundJob = getActiveBoundJob();
    if (boundJob?.id) return { jobId: boundJob.id };
    return {
      adhocContext: {
        title: state.openedContext.job || '',
        company: state.openedContext.company || '',
      },
    };
  }

  async function handleRunGreeting() {
    if (!state.open || !state.openedConversationKey || state.running || !state.resumes.length || !state.selectedResumeId) return;
    if (!state.agents.length || state.hostOutdated) return;

    const token = openToken;
    const convKey = state.openedConversationKey;
    const myGen = ++nextRunGeneration;
    const myBoundJobId = getActiveBoundJob()?.id || '';
    state.runGeneration = myGen;
    state.activeRunGeneration = myGen;
    state.runBoundJobId = myBoundJobId;
    state.running = true;
    state.activeRequestId = '';
    state.runStartedAt = Date.now();
    state.progressMessage = '正在连接本地 Agent 生成定制开场白…';
    state.progressAttempt = 1;
    state.progressMaxAttempts = 3;
    state.runError = '';
    state.runErrorCode = '';
    state.runWarnings = [];
    state.confirmDraftIndex = -1;
    state.openMenu = '';
    startElapsedTimer();
    renderPopover();
    positionPopover();

    const res = await sendRuntimeMessage({
      type: 'copilot:run',
      task: 'greeting',
      mode: 'resume_jd',
      ...buildTaskTargetPayload(),
      resumeId: state.selectedResumeId,
      agentId: state.selectedAgentId,
      conversationKey: convKey,
    });

    if (cancelledGenerations.has(myGen)) {
      if (res?.requestId) {
        sendRuntimeMessage({
          type: 'copilot:cancel',
          requestId: String(res.requestId),
          conversationKey: convKey,
        });
      }
      return;
    }

    if (
      token !== openToken
      || !state.open
      || state.openedConversationKey !== convKey
      || state.runGeneration !== myGen
      || (getActiveBoundJob()?.id || '') !== myBoundJobId
    ) {
      return;
    }

    if (!res?.ok) {
      state.running = false;
      state.activeRequestId = '';
      state.activeRunGeneration = 0;
      state.runBoundJobId = '';
      stopElapsedTimer();
      state.runErrorCode = res?.code || res?.error || '';
      state.runError = formatCopilotError(state.runErrorCode, res?.message || res?.error);
      if (state.runErrorCode === 'host_outdated') state.hostOutdated = true;
      renderPopover();
      positionPopover();
      return;
    }

    if (res.requestId) state.activeRequestId = String(res.requestId);

    const immediate = extractGreetings(res.data || res);
    if (immediate) {
      applyCompletedGreetings(immediate, res.warnings, res.record || res.job);
    } else {
      renderPopover();
    }
  }

  function mergeUpdatedJobSummary(existing, updatedJob, greetings) {
    if (!updatedJob || !updatedJob.id) return existing;
    const hasFullJd = typeof updatedJob.hasFullJd === 'boolean'
      ? updatedJob.hasFullJd
      : (typeof updatedJob.jdText === 'string' ? updatedJob.jdText.trim().length >= 20 : existing?.hasFullJd);
    const jdFingerprint = updatedJob.jdFingerprint
      || (typeof globalThis.JobCore?.computeJdFingerprint === 'function' ? globalThis.JobCore.computeJdFingerprint(updatedJob) : '')
      || existing?.jdFingerprint
      || '';
    return {
      ...(existing || {}),
      id: updatedJob.id,
      title: updatedJob.title ?? existing?.title ?? '',
      company: updatedJob.company ?? existing?.company ?? '',
      salary: updatedJob.salary ?? existing?.salary ?? '',
      area: updatedJob.area ?? existing?.area ?? '',
      hasFullJd: Boolean(hasFullJd),
      jdFingerprint,
      aiGreetings: greetings || updatedJob.aiGreetings || updatedJob.ai?.greetings || existing?.aiGreetings || null,
    };
  }

  function applyCompletedGreetings(greetings, warnings, updatedJob) {
    state.running = false;
    state.activeRequestId = '';
    state.activeRunGeneration = 0;
    state.runBoundJobId = '';
    stopElapsedTimer();
    state.runError = '';
    state.runErrorCode = '';
    state.runWarnings = Array.isArray(warnings) ? warnings.filter(Boolean) : [];
    state.greetings = greetings;
    state.staleOverride = null;
    state.confirmDraftIndex = -1;
    if (updatedJob && updatedJob.id) {
      if (state.manualBoundJob?.id === updatedJob.id) {
        state.manualBoundJob = mergeUpdatedJobSummary(state.manualBoundJob, updatedJob, greetings);
      } else if (state.matchedJob?.id === updatedJob.id) {
        state.matchedJob = mergeUpdatedJobSummary(state.matchedJob, updatedJob, greetings);
      }
    }
    renderPopover();
    positionPopover();
  }

  function handleCancelRun() {
    if (!state.open || !state.running) return;
    cancelActiveRun({ recordCancelled: true, showCancelledNotice: true });
    renderPopover();
    positionPopover();
  }

  function handleOpenDashboardForPrompt() {
    const boundJob = getActiveBoundJob();
    sendRuntimeMessage({
      type: 'openDashboard',
      jobId: boundJob?.id || '',
      panel: 'ai-greeting',
      ...(!boundJob?.id ? {
        adhocCompany: state.openedContext.company || '',
        adhocTitle: state.openedContext.job || '',
      } : {}),
    });
  }

  async function handleApplyManualDraft() {
    if (!state.open || !state.openedConversationKey || state.manualBusy || !state.resumes.length || !state.selectedResumeId) return;
    const rawText = state.manualPasteText.trim();
    if (!rawText) {
      state.manualApplyError = '请先粘贴模型返回的 JSON，或直接粘贴一条中文开场白纯文本。';
      renderPopover();
      return;
    }

    const token = openToken;
    const myGen = state.runGeneration;
    const myBoundJobId = getActiveBoundJob()?.id || '';
    state.manualBusy = true;
    state.manualApplyError = '';
    renderPopover();

    const res = await sendRuntimeMessage({
      type: 'copilot:applyManual',
      task: 'greeting',
      mode: 'resume_jd',
      ...buildTaskTargetPayload(),
      resumeId: state.selectedResumeId,
      rawText,
      conversationKey: state.openedConversationKey,
    });
    if (
      token !== openToken
      || !state.open
      || state.runGeneration !== myGen
      || (getActiveBoundJob()?.id || '') !== myBoundJobId
    ) {
      return;
    }
    state.manualBusy = false;

    const greetings = extractGreetings(res?.data || res);
    if (!res?.ok || !greetings) {
      const errorList = Array.isArray(res?.errors)
        ? res.errors.map(item => (typeof item === 'string' ? item : item?.message)).filter(Boolean)
        : [];
      state.manualApplyError = res?.message || errorList.join('；') || res?.error || '未能解析输入内容，请检查 JSON 或改贴纯文本。';
      renderPopover();
      positionPopover();
      return;
    }

    state.manualPasteText = '';
    state.manualApplyError = '';
    state.manualMode = false;
    applyCompletedGreetings(greetings, res.warnings, res.record || res.job);
  }

  function verifyLiveFillTarget() {
    if (!vaultReady || !isChatRoute()) return null;
    if (!state.openedConversationKey) {
      closePopover({ restoreFocus: false });
      showBarStatus('未能识别当前会话，已阻止写入', { autoClearMs: 3000, showUndo: false });
      return null;
    }
    const input = findChatInput();
    if (!input) {
      state.runError = '未找到当前聊天输入框，请先打开具体会话。';
      renderPopover();
      return null;
    }
    const liveCtx = extractChatContext(input);
    if (!liveCtx.conversationKey || liveCtx.conversationKey !== state.openedConversationKey) {
      closePopover({ restoreFocus: false });
      showBarStatus(
        liveCtx.conversationKey ? '会话已切换，已阻止跨会话写入' : '未能识别当前会话，已阻止写入',
        { autoClearMs: 3000, showUndo: false },
      );
      return null;
    }
    return { input, liveCtx };
  }

  function executeSafeFill(draftText, mode) {
    const verified = verifyLiveFillTarget();
    if (!verified) return;
    const { input } = verified;
    const previousText = readInputText(input);
    let nextText = draftText;
    if (mode === 'append') {
      const trimmedEnd = previousText.replace(/\s+$/, '');
      nextText = trimmedEnd ? `${trimmedEnd}\n${draftText}` : draftText;
    }

    const convKey = state.openedConversationKey;
    fillInput(input, nextText);
    const observedFilledText = readInputText(input);
    undoState = { previousText, filledText: nextText, observedFilledText, conversationKey: convKey };
    closePopover({ restoreFocus: false });
    showBarStatus('已填入，请核对后手动发送', { showUndo: true });
  }

  function handleDraftFillRequest(draftIndex) {
    const draft = state.greetings?.drafts?.[draftIndex];
    if (!draft?.text) return;
    const verified = verifyLiveFillTarget();
    if (!verified) return;
    const currentText = readInputText(verified.input);
    if (currentText.trim().length > 0) {
      state.confirmDraftIndex = draftIndex;
      renderPopover();
      positionPopover();
      return;
    }
    executeSafeFill(draft.text, 'replace');
  }

  function renderContextStrip() {
    if (state.loadingContext) {
      const loading = createElement('div', 'boss-job-helper-ai-strip is-muted', '正在匹配当前会话岗位与简历档案…');
      return loading;
    }
    if (state.contextError) {
      const errBox = createElement('div', 'boss-job-helper-ai-strip is-danger');
      const row = createElement('div', 'boss-job-helper-ai-strip-row');
      row.append(createElement('span', 'boss-job-helper-ai-strip-text', state.contextError));
      const retry = createButton('重试', 'boss-job-helper-ai-link-btn');
      retry.addEventListener('click', () => {
        state.loadingContext = true;
        renderPopover();
        loadChatContext(openToken, state.openedContext);
      });
      row.append(retry);
      errBox.append(row);
      return errBox;
    }

    const boundJob = getActiveBoundJob();
    if (boundJob) {
      const fullJd = jobHasFullJd(boundJob);
      const strip = createElement('div', `boss-job-helper-ai-strip ${fullJd ? 'is-ok' : 'is-muted'}`);
      const row = createElement('div', 'boss-job-helper-ai-strip-row');
      const labelText = fullJd
        ? `已关联完整 JD：${formatJobTitle(boundJob)}`
        : `已关联岗位：${formatJobTitle(boundJob)}`;
      row.append(createElement('span', 'boss-job-helper-ai-strip-text', labelText));

      const right = createElement('span', 'boss-job-helper-ai-btn-group');
      if (!fullJd) {
        right.append(createElement('span', 'boss-job-helper-ai-badge is-warn', '无完整 JD'));
      }
      if (state.manualBoundJob) {
        const unbind = createButton('取消关联', 'boss-job-helper-ai-link-btn');
        unbind.addEventListener('click', unbindManualJob);
        right.append(unbind);
      }
      if (right.childNodes.length) row.append(right);
      strip.append(row);
      return strip;
    }

    if (state.matchStatus === 'id_not_saved') {
      const strip = createElement('div', 'boss-job-helper-ai-strip is-warn');
      strip.append(createElement(
        'div',
        'boss-job-helper-ai-strip-text',
        '当前会话岗位 ID 未保存，请手动确认是否复用同公司同名岗位，或按未关联 JD 生成',
      ));
      if (state.candidates.length > 0) {
        const list = createElement('div', 'boss-job-helper-ai-candidates');
        for (const cand of state.candidates) {
          const pill = createButton('', 'boss-job-helper-ai-cand-pill');
          const parts = [formatJobTitle(cand)];
          if (cand.salary) parts.push(cand.salary);
          if (jobHasFullJd(cand)) parts.push('完整 JD');
          pill.textContent = parts.join(' · ');
          pill.addEventListener('click', () => bindSavedJob(cand));
          list.append(pill);
        }
        strip.append(list);
      }
      return strip;
    }

    if (state.matchStatus === 'company_title_ambiguous') {
      const strip = createElement('div', 'boss-job-helper-ai-strip is-warn');
      strip.append(createElement(
        'div',
        'boss-job-helper-ai-strip-text',
        '存在多条同公司同名岗位，请点选要关联的岗位，或直接按当前岗位名生成',
      ));
      if (state.candidates.length > 0) {
        const list = createElement('div', 'boss-job-helper-ai-candidates');
        for (const cand of state.candidates) {
          const pill = createButton('', 'boss-job-helper-ai-cand-pill');
          const parts = [formatJobTitle(cand)];
          if (cand.salary) parts.push(cand.salary);
          if (cand.area) parts.push(cand.area);
          if (jobHasFullJd(cand)) parts.push('完整 JD');
          pill.textContent = parts.join(' · ');
          pill.addEventListener('click', () => bindSavedJob(cand));
          list.append(pill);
        }
        strip.append(list);
      }
      return strip;
    }

    const strip = createElement('div', 'boss-job-helper-ai-strip is-muted');
    const row = createElement('div', 'boss-job-helper-ai-strip-row');
    row.append(createElement('span', 'boss-job-helper-ai-strip-text', '未关联已存 JD · 仅按当前岗位名与简历生成'));
    if (state.recentJobs.length > 0) {
      const toggle = createButton(state.recentExpanded ? '收起岗位列表' : '关联已存岗位', 'boss-job-helper-ai-link-btn');
      toggle.setAttribute('aria-expanded', String(state.recentExpanded));
      toggle.addEventListener('click', () => {
        state.recentExpanded = !state.recentExpanded;
        renderPopover();
        positionPopover();
      });
      row.append(toggle);
    }
    strip.append(row);

    if (state.recentExpanded && state.recentJobs.length > 0) {
      const recentList = createElement('div', 'boss-job-helper-ai-recent-list');
      for (const job of state.recentJobs) {
        const item = createButton('', 'boss-job-helper-ai-recent-item');
        item.append(createElement('span', '', formatJobTitle(job)));
        const metaParts = [];
        if (job.salary) metaParts.push(job.salary);
        if (jobHasFullJd(job)) metaParts.push('完整 JD');
        if (metaParts.length) {
          item.append(createElement('span', 'boss-job-helper-ai-recent-meta', metaParts.join(' · ')));
        }
        item.addEventListener('click', () => bindSavedJob(job));
        recentList.append(item);
      }
      strip.append(recentList);
    }
    return strip;
  }

  function renderSelectorsRow() {
    const group = createElement('div', 'boss-job-helper-ai-selector-group');
    const row = createElement('div', 'boss-job-helper-ai-selectors');

    // Resume pill trigger
    const activeResume = getSelectedResume();
    const resumeBtn = createButton('', 'boss-job-helper-ai-select-pill');
    resumeBtn.setAttribute('aria-haspopup', 'menu');
    resumeBtn.setAttribute('aria-expanded', String(state.openMenu === 'resume'));
    resumeBtn.disabled = state.loadingContext || state.resumes.length === 0;
    const resumeLabel = activeResume
      ? `简历：${activeResume.fileName || '未命名简历'}`
      : (state.loadingContext ? '简历：读取中…' : '简历：暂无档案');
    resumeBtn.title = resumeLabel;
    resumeBtn.append(
      createElement('span', 'boss-job-helper-ai-select-label', resumeLabel),
      createElement('span', '', '▾'),
    );
    resumeBtn.addEventListener('click', event => {
      event.stopPropagation();
      state.openMenu = state.openMenu === 'resume' ? '' : 'resume';
      renderPopover();
      positionPopover();
    });
    row.append(resumeBtn);

    // Agent pill trigger
    const activeAgent = getSelectedAgent();
    const agentBtn = createButton('', 'boss-job-helper-ai-select-pill');
    agentBtn.setAttribute('aria-haspopup', 'menu');
    agentBtn.setAttribute('aria-expanded', String(state.openMenu === 'agent'));
    const agentLabel = state.loadingAgents
      ? 'Agent：检测中…'
      : state.hostOutdated
        ? 'Agent：桥接需升级'
        : activeAgent
          ? `Agent：${activeAgent.name || activeAgent.id}`
          : 'Agent：未检测到 CLI';
    agentBtn.title = agentLabel;
    agentBtn.append(
      createElement('span', 'boss-job-helper-ai-select-label', agentLabel),
      createElement('span', '', '▾'),
    );
    agentBtn.addEventListener('click', event => {
      event.stopPropagation();
      state.openMenu = state.openMenu === 'agent' ? '' : 'agent';
      renderPopover();
      positionPopover();
    });
    row.append(agentBtn);

    group.append(row);

    // Inline menu for active selector (never clipped by popover bounds)
    if (state.openMenu === 'resume' && state.resumes.length > 0) {
      const menu = createElement('div', 'boss-job-helper-ai-menu');
      menu.setAttribute('role', 'menu');
      menu.setAttribute('aria-label', '选择简历档案');
      for (const resume of state.resumes) {
        const item = createButton('', 'boss-job-helper-ai-menu-item');
        item.setAttribute('role', 'menuitemradio');
        item.setAttribute('aria-checked', String(resume.id === state.selectedResumeId));
        item.append(createElement('span', '', resume.fileName || '未命名简历'));
        const timeStr = formatShortDate(resume.updatedAt || resume.parsedAt);
        if (timeStr) item.append(createElement('span', 'boss-job-helper-ai-menu-sub', timeStr));
        item.addEventListener('click', event => {
          event.stopPropagation();
          state.selectedResumeId = resume.id;
          state.resumeFallbackNotice = '';
          state.openMenu = '';
          persistCopilotSettings();
          renderPopover();
          positionPopover();
        });
        menu.append(item);
      }
      group.append(menu);
    } else if (state.openMenu === 'agent') {
      const menu = createElement('div', 'boss-job-helper-ai-menu');
      menu.setAttribute('role', 'menu');
      menu.setAttribute('aria-label', '选择本地 Agent');
      if (state.agents.length > 0) {
        for (const agent of state.agents) {
          const item = createButton('', 'boss-job-helper-ai-menu-item');
          item.setAttribute('role', 'menuitemradio');
          item.setAttribute('aria-checked', String(agent.id === state.selectedAgentId));
          item.append(createElement('span', '', agent.name || agent.id));
          if (agent.protocol) item.append(createElement('span', 'boss-job-helper-ai-menu-sub', agent.protocol.toUpperCase()));
          item.addEventListener('click', event => {
            event.stopPropagation();
            state.selectedAgentId = agent.id;
            state.preferredAgent = agent.id;
            state.openMenu = '';
            persistCopilotSettings();
            renderPopover();
            positionPopover();
          });
          menu.append(item);
        }
        menu.append(createElement('div', 'boss-job-helper-ai-menu-sep'));
      } else {
        const empty = createElement('div', 'boss-job-helper-ai-menu-sub', '未检测到可用本地 CLI Agent');
        empty.style.padding = '6px 8px';
        menu.append(empty);
      }
      const redetect = createButton('重新检测本地 Agent', 'boss-job-helper-ai-menu-item');
      redetect.addEventListener('click', event => {
        event.stopPropagation();
        state.openMenu = '';
        loadAgents(openToken, true);
      });
      menu.append(redetect);
      group.append(menu);
    }

    return group;
  }

  function renderDraftsSection() {
    const greetings = state.greetings;
    if (!greetings?.drafts?.length) return null;

    const section = createElement('div', 'boss-job-helper-ai-drafts');
    const staleReasons = computeStaleReasons();

    const metaRow = createElement('div', 'boss-job-helper-ai-drafts-meta');
    const metaParts = [];
    if (greetings.agentLabel) metaParts.push(greetings.agentLabel);
    if (greetings.hasFullJd === true) metaParts.push('已结合完整 JD');
    else if (greetings.hasFullJd === false) metaParts.push('未关联完整 JD');
    const timeStr = formatShortDate(greetings.generatedAt);
    if (timeStr) metaParts.push(timeStr);
    metaRow.append(createElement('span', '', metaParts.join(' · ') || '定制开场白草稿'));

    if (staleReasons.length > 0) {
      metaRow.append(createElement('span', 'boss-job-helper-ai-badge is-warn', `${staleReasons.join(' / ')} · 可能过期`));
    }
    section.append(metaRow);

    greetings.drafts.forEach((draft, index) => {
      const card = createElement('div', 'boss-job-helper-ai-card');
      const cardHead = createElement('div', 'boss-job-helper-ai-card-head');
      const label = draft.label || DRAFT_STYLE_LABELS[draft.style] || `版本 ${index + 1}`;
      cardHead.append(
        createElement('span', 'boss-job-helper-ai-badge is-accent', label),
        createElement('span', 'boss-job-helper-ai-card-chars', `${draft.text.length} 字`),
      );
      card.append(cardHead);

      card.append(createElement('p', 'boss-job-helper-ai-card-text', draft.text));

      const cardActions = createElement('div', 'boss-job-helper-ai-card-actions');
      const fillBtn = createButton('填入输入框', 'boss-job-helper-ai-fill-btn');
      fillBtn.addEventListener('click', event => {
        event.stopPropagation();
        handleDraftFillRequest(index);
      });
      const copyBtn = createButton('复制', 'boss-job-helper-ai-secondary');
      copyBtn.addEventListener('click', event => {
        event.stopPropagation();
        copyDraftText(draft.text, copyBtn);
      });
      cardActions.append(fillBtn, copyBtn);
      card.append(cardActions);

      if (state.confirmDraftIndex === index) {
        const confirm = createElement('div', 'boss-job-helper-ai-confirm');
        confirm.append(createElement('span', '', '输入框已有内容'));
        const btns = createElement('div', 'boss-job-helper-ai-confirm-btns');

        const overwriteBtn = createButton('覆盖填入', 'boss-job-helper-ai-confirm-btn is-primary');
        overwriteBtn.addEventListener('click', event => {
          event.stopPropagation();
          executeSafeFill(draft.text, 'replace');
        });

        const appendBtn = createButton('末尾追加', 'boss-job-helper-ai-confirm-btn');
        appendBtn.addEventListener('click', event => {
          event.stopPropagation();
          executeSafeFill(draft.text, 'append');
        });

        const cancelBtn = createButton('取消', 'boss-job-helper-ai-confirm-btn');
        cancelBtn.addEventListener('click', event => {
          event.stopPropagation();
          state.confirmDraftIndex = -1;
          renderPopover();
          positionPopover();
        });

        btns.append(overwriteBtn, appendBtn, cancelBtn);
        confirm.append(btns);
        card.append(confirm);
      }

      section.append(card);
    });

    return section;
  }

  function renderManualPanel() {
    const panel = createElement('div', 'boss-job-helper-ai-manual');
    panel.append(createElement(
      'p',
      'boss-job-helper-ai-manual-hint',
      '手动模式：为保护简历隐私，请前往扩展看板复制完整提示词，再将大模型返回的 JSON 或纯文本开场白粘贴到下方导入。',
    ));

    const openRow = createElement('div', 'boss-job-helper-ai-btn-group');
    const openDashboardBtn = createButton('打开看板复制完整提示词', 'boss-job-helper-ai-secondary');
    openDashboardBtn.addEventListener('click', handleOpenDashboardForPrompt);
    openRow.append(openDashboardBtn);
    panel.append(openRow);

    const pasteBox = createElement('textarea', 'boss-job-helper-ai-textarea');
    pasteBox.rows = 4;
    pasteBox.placeholder = '粘贴大模型返回的 JSON，或直接粘贴一条中文开场白纯文本…';
    pasteBox.value = state.manualPasteText;
    pasteBox.addEventListener('input', () => {
      state.manualPasteText = pasteBox.value;
    });
    panel.append(pasteBox);

    if (state.manualApplyError) {
      panel.append(createElement('div', 'boss-job-helper-ai-strip is-danger', state.manualApplyError));
    }

    const submitRow = createElement('div', 'boss-job-helper-ai-btn-group');
    const applyBtn = createButton(state.manualBusy ? '校验导入中…' : '导入草稿', 'boss-job-helper-ai-primary');
    applyBtn.disabled = state.manualBusy;
    applyBtn.addEventListener('click', handleApplyManualDraft);
    submitRow.append(applyBtn);
    panel.append(submitRow);

    return panel;
  }

  function renderPopover() {
    if (!popover || !state.open) return;

    const header = createElement('div', 'boss-job-helper-ai-head');
    const titleWrap = createElement('div', 'boss-job-helper-ai-title-wrap');
    const medallion = createElement('span', 'boss-job-helper-ai-medallion');
    medallion.setAttribute('aria-hidden', 'true');
    medallion.append(createSparkleIcon(12));
    titleWrap.append(
      medallion,
      createElement('span', 'boss-job-helper-ai-title', '定制开场白'),
    );
    const targetText = [state.openedContext.company, state.openedContext.job].filter(Boolean).join(' · ');
    if (targetText) {
      const target = createElement('span', 'boss-job-helper-ai-target', targetText);
      target.title = targetText;
      titleWrap.append(target);
    }

    const headActions = createElement('div', 'boss-job-helper-ai-head-actions');
    const manualBtn = createButton('手动模式', 'boss-job-helper-ai-mode-btn');
    manualBtn.setAttribute('aria-pressed', String(state.manualMode));
    manualBtn.disabled = !state.loadingContext && state.resumes.length === 0;
    manualBtn.addEventListener('click', () => {
      state.manualMode = !state.manualMode;
      state.openMenu = '';
      renderPopover();
      positionPopover();
    });

    const closeBtn = createButton('×', 'boss-job-helper-ai-close');
    closeBtn.setAttribute('aria-label', '关闭');
    closeBtn.addEventListener('click', () => closePopover({ restoreFocus: true }));

    headActions.append(manualBtn, closeBtn);
    header.append(titleWrap, headActions);

    const body = createElement('div', 'boss-job-helper-ai-body');
    body.append(renderContextStrip());

    const noResumes = !state.loadingContext && !state.contextError && state.resumes.length === 0;
    if (noResumes) {
      const emptyBox = createElement('div', 'boss-job-helper-ai-strip is-warn');
      emptyBox.append(createElement(
        'div',
        'boss-job-helper-ai-strip-text',
        '尚无可用简历档案，请先在 BOSS 在线简历页导入 PDF',
      ));
      const row = createElement('div', 'boss-job-helper-ai-strip-row');
      const link = createElement('a', 'boss-job-helper-ai-link-btn', '前往 BOSS 在线简历页导入');
      link.href = RESUME_PAGE_URL;
      link.target = '_blank';
      link.rel = 'noopener noreferrer';
      row.append(link, createElement('span', '', '静态招呼模板仍可直接使用'));
      emptyBox.append(row);
      body.append(emptyBox);
    } else {
      body.append(renderSelectorsRow());

      if (state.resumeFallbackNotice) {
        body.append(createElement('div', 'boss-job-helper-ai-strip is-warn', state.resumeFallbackNotice));
      }

      if (state.hostOutdated && !state.manualMode) {
        const outdated = createElement('div', 'boss-job-helper-ai-strip is-warn');
        const row = createElement('div', 'boss-job-helper-ai-strip-row');
        row.append(createElement(
          'span',
          'boss-job-helper-ai-strip-text',
          '本地桥接版本偏旧（需 v2.1.0+），请重新运行 install.mjs，或先切换手动模式。',
        ));
        const switchBtn = createButton('切换手动模式', 'boss-job-helper-ai-link-btn');
        switchBtn.addEventListener('click', () => {
          state.manualMode = true;
          renderPopover();
          positionPopover();
        });
        row.append(switchBtn);
        outdated.append(row);
        body.append(outdated);
      } else if (state.agentsDetected && !state.loadingAgents && state.agents.length === 0 && !state.manualMode) {
        const noAgent = createElement('div', 'boss-job-helper-ai-strip is-muted');
        const row = createElement('div', 'boss-job-helper-ai-strip-row');
        row.append(createElement(
          'span',
          'boss-job-helper-ai-strip-text',
          '未检测到本地 CLI Agent，可切换手动模式粘贴草稿或前往看板复制提示词。',
        ));
        const switchBtn = createButton('切换手动模式', 'boss-job-helper-ai-link-btn');
        switchBtn.addEventListener('click', () => {
          state.manualMode = true;
          renderPopover();
          positionPopover();
        });
        row.append(switchBtn);
        noAgent.append(row);
        body.append(noAgent);
      }

      if (state.manualMode) {
        body.append(renderManualPanel());
      } else {
        const actions = createElement('div', 'boss-job-helper-ai-actions');
        const btnGroup = createElement('div', 'boss-job-helper-ai-btn-group');
        const hasDrafts = Boolean(state.greetings?.drafts?.length);
        const runLabel = hasDrafts ? '重新生成' : '生成开场白';
        const runBtn = createButton(
          state.running ? '生成中…' : runLabel,
          hasDrafts ? 'boss-job-helper-ai-secondary' : 'boss-job-helper-ai-primary',
        );
        runBtn.disabled = state.running || state.loadingContext || state.loadingAgents
          || !state.selectedResumeId || !state.agents.length || state.hostOutdated;
        runBtn.addEventListener('click', handleRunGreeting);
        btnGroup.append(runBtn);

        if (state.running) {
          const stopBtn = createButton('停止', 'boss-job-helper-ai-stop');
          stopBtn.addEventListener('click', handleCancelRun);
          btnGroup.append(stopBtn);
        }
        actions.append(btnGroup);
        body.append(actions);
      }

      progressTextNode = null;
      if (state.running) {
        const progress = createElement('div', 'boss-job-helper-ai-progress');
        progress.append(createElement('span', 'boss-job-helper-ai-dot'));
        progressTextNode = createElement('span', '', formatProgressText());
        progress.append(progressTextNode);
        body.append(progress);
      }

      if (state.runError) {
        const isCancel = state.runErrorCode === 'cancelled';
        const errStrip = createElement('div', `boss-job-helper-ai-strip ${isCancel ? 'is-muted' : 'is-danger'}`);
        const row = createElement('div', 'boss-job-helper-ai-strip-row');
        row.append(createElement('span', 'boss-job-helper-ai-strip-text', state.runError));
        if (!isCancel && !state.manualMode) {
          const toManual = createButton('转手动模式', 'boss-job-helper-ai-link-btn');
          toManual.addEventListener('click', () => {
            state.manualMode = true;
            renderPopover();
            positionPopover();
          });
          row.append(toManual);
        }
        errStrip.append(row);
        body.append(errStrip);
      }

      if (state.runWarnings.length > 0) {
        body.append(createElement('div', 'boss-job-helper-ai-strip is-warn', state.runWarnings.join('；')));
      }

      const draftsNode = renderDraftsSection();
      if (draftsNode) body.append(draftsNode);
    }

    const footer = createElement('div', 'boss-job-helper-ai-foot');
    footer.append(createElement('span', '', '仅填入输入框，不会自动发送'));
    const dashboardBtn = createButton('去看板', 'boss-job-helper-ai-secondary');
    dashboardBtn.addEventListener('click', handleOpenDashboardForPrompt);
    footer.append(dashboardBtn);

    popover.replaceChildren(header, body, footer);
  }

  function handleCopilotRuntimeMessage(message) {
    if (!message || (message.type !== 'copilot:progress' && message.type !== 'copilot:done')) return;
    if (message.task && message.task !== 'greeting') return;
    if (!state.open || !state.openedConversationKey) return;

    const msgConvKey = typeof message.conversationKey === 'string' ? message.conversationKey : '';
    if (!msgConvKey || msgConvKey !== state.openedConversationKey) return;

    const liveInput = findChatInput();
    if (!liveInput || extractChatContext(liveInput).conversationKey !== state.openedConversationKey) {
      closePopover({ restoreFocus: false });
      return;
    }

    const currentBoundJobId = getActiveBoundJob()?.id || '';
    if (!state.running || state.activeRunGeneration !== state.runGeneration) return;
    if (currentBoundJobId !== state.runBoundJobId) return;
    if (message.jobId !== undefined && String(message.jobId || '') !== state.runBoundJobId) return;
    if (state.activeRequestId && message.requestId && String(message.requestId) !== state.activeRequestId) return;

    if (message.type === 'copilot:progress') {
      if (message.requestId && !state.activeRequestId) state.activeRequestId = String(message.requestId);
      if (Number.isFinite(message.elapsedMs) && message.elapsedMs >= 0) {
        state.runStartedAt = Date.now() - message.elapsedMs;
      } else if (!state.runStartedAt) {
        state.runStartedAt = Date.now();
      }
      if (Number.isFinite(message.attempt) && message.attempt > 0) state.progressAttempt = message.attempt;
      if (Number.isFinite(message.maxAttempts) && message.maxAttempts > 0) state.progressMaxAttempts = message.maxAttempts;
      if (typeof message.message === 'string' && message.message.trim()) {
        state.progressMessage = message.message.trim();
      }
      startElapsedTimer();
      if (progressTextNode?.isConnected) {
        progressTextNode.textContent = formatProgressText();
      } else {
        renderPopover();
        positionPopover();
      }
      return;
    }

    if (message.type === 'copilot:done') {
      const ok = message.ok ?? message.result?.ok ?? false;
      if (ok) {
        const greetings = extractGreetings(
          message.data || message.aiGreetings || message.greetings || message.result?.data || message.result || message,
        );
        if (greetings) {
          applyCompletedGreetings(greetings, message.warnings || message.result?.warnings, message.record || message.job);
          return;
        }
      }
      state.running = false;
      state.activeRequestId = '';
      state.activeRunGeneration = 0;
      state.runBoundJobId = '';
      stopElapsedTimer();
      state.runErrorCode = message.code || message.error || message.result?.code || '';
      state.runError = formatCopilotError(state.runErrorCode, message.message || message.error || message.result?.message);
      if (state.runErrorCode === 'host_outdated') state.hostOutdated = true;
      renderPopover();
      positionPopover();
    }
  }

  function checkConversationChange(input) {
    if (!input) return;
    const currentKey = extractChatContext(input).conversationKey;
    if (state.open && (!currentKey || currentKey !== state.openedConversationKey)) {
      closePopover({ restoreFocus: false });
    }
    if (undoState && (!currentKey || undoState.conversationKey !== currentKey)) {
      clearStatus();
    }
    lastObservedConversationKey = currentKey;
  }

  function unmountBar() {
    closePopover({ restoreFocus: false });
    if (!bar?.parentNode) return;
    clearStatus();
    bar.remove();
  }

  function syncBar() {
    mountFrame = 0;
    if (!vaultReady || !isChatRoute()) {
      unmountBar();
      return;
    }

    const input = findChatInput();
    const container = input && (input.closest(containerSelector) || input.parentElement);
    const parent = container?.parentElement;
    if (!parent) {
      unmountBar();
      return;
    }

    checkConversationChange(input);

    if (!bar) createBar();
    if (renderedTemplates !== templates) renderPills();
    if (bar.parentElement !== parent || bar.nextElementSibling !== container) {
      clearStatus();
      parent.insertBefore(bar, container);
    }
    if (state.open) positionPopover();
  }

  function scheduleMount() {
    if (vaultReady && !mountFrame) mountFrame = requestAnimationFrame(syncBar);
  }

  function isHelperNode(node) {
    const element = node.nodeType === Node.ELEMENT_NODE ? node : node.parentElement;
    return Boolean(element?.closest(uiSelector));
  }

  function isInsideEditable(node) {
    const element = node.nodeType === Node.ELEMENT_NODE ? node : node.parentElement;
    return Boolean(element?.closest('[contenteditable="true"], textarea, input'));
  }

  const observer = new MutationObserver(records => {
    if (!vaultReady || !isChatRoute()) return;
    for (const record of records) {
      if (isHelperNode(record.target)) continue;
      if (record.type === 'characterData') {
        if ((state.open || undoState) && !isInsideEditable(record.target)) {
          scheduleMount();
          return;
        }
        continue;
      }
      if (record.type === 'attributes') {
        scheduleMount();
        return;
      }
      for (const nodes of [record.addedNodes, record.removedNodes]) {
        for (const node of nodes) {
          if (isHelperNode(node) && (node !== bar || bar.isConnected)) continue;
          scheduleMount();
          return;
        }
      }
    }
  });

  function contextAlive() {
    try {
      return Boolean(chrome.runtime?.id);
    } catch {
      return false;
    }
  }

  function teardown() {
    cancelAnimationFrame(mountFrame);
    mountFrame = 0;
    observer.disconnect();
    window.navigation?.removeEventListener('currententrychange', syncRoute);
    window.removeEventListener('popstate', syncRoute);
    chrome.runtime?.onMessage?.removeListener?.(handleCopilotRuntimeMessage);
    unmountBar();
  }

  function updateTemplates(value) {
    templates = normalizeGreetingTemplates(value);
    if (isChatRoute()) scheduleMount();
  }

  function updateVaultReady(meta) {
    const ready = isVaultReady(meta);
    if (ready === vaultReady) return;
    vaultReady = ready;
    syncRoute();
  }

  function syncRoute() {
    if (!contextAlive()) {
      teardown();
      return;
    }
    if (!vaultReady || !isChatRoute()) {
      observer.disconnect();
      cancelAnimationFrame(mountFrame);
      mountFrame = 0;
      unmountBar();
      return;
    }

    observer.observe(document, {
      subtree: true,
      childList: true,
      characterData: true,
      attributes: true,
      attributeFilter: [
        'id', 'class', 'contenteditable', 'disabled', 'readonly', 'hidden',
        'aria-hidden', 'aria-selected', 'inert', 'style', 'href',
        'data-job-id', 'data-jid', 'data-encrypt-job-id', 'data-jobid', 'job-id', 'jobid',
        'data-uid', 'data-encrypt-uid',
      ],
    });
    if (!requestedTemplates) {
      requestedTemplates = true;
      try {
        storage.get(storageKey).then(values => {
          if (!contextAlive()) { teardown(); return; }
          if (templates === undefined) updateTemplates(values[storageKey]);
        }, error => {
          if (!contextAlive()) teardown();
          else console.warn('BOSS找岗助手：未能读取招呼模板', error);
        });
      } catch {
        teardown();
        return;
      }
    }
    scheduleMount();
  }

  chrome.runtime?.onMessage?.addListener?.(handleCopilotRuntimeMessage);
  window.navigation?.addEventListener('currententrychange', syncRoute);
  window.addEventListener('popstate', syncRoute);
  chrome.storage.onChanged.addListener((changes, area) => {
    if (area !== 'local') return;
    if (changes[VAULT_META_KEY]) {
      vaultMetaChanged = true;
      updateVaultReady(changes[VAULT_META_KEY].newValue);
    }
    if (requestedTemplates && changes[storageKey]) updateTemplates(changes[storageKey].newValue);
  });
  storage.get(VAULT_META_KEY).then(values => {
    if (!vaultMetaChanged) updateVaultReady(values[VAULT_META_KEY]);
  }, () => {
    if (!contextAlive()) teardown();
  });
})();
