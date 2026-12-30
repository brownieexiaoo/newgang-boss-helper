(() => {
  'use strict';

  const BOSS_SEARCH_BASE_URL = 'https://www.zhipin.com/web/geek/jobs';
  const DEFAULT_BOSS_SEARCH_URL = 'https://www.zhipin.com/web/geek/jobs';
  const BOSS_ORIGIN = 'https://www.zhipin.com';
  const JOB_DETAIL_PREFIX = `${BOSS_ORIGIN}/job_detail/`;
  const SEEN_PREFIX = 'seen:';
  const HIDDEN_PREFIX = 'hidden:';
  const JOB_PREFIX = 'job:';
  const VAULT_META_KEY = 'newgang:vaultMeta';
  const GLOBAL_SCOPE_KEY = 'global';
  const GLOBAL_SCOPE_LABEL = '全局默认';
  const GLOBAL_SCOPE_OPTION_TEXT = '全局默认（所有 Tab 兜底）';
  const HIDDEN_REASON_LABELS = {
    manualHidden: '手动隐藏',
    companyBlocked: '拉黑公司',
    area: '区域过滤',
    salary: '薪资过滤',
    experience: '经验过滤',
    degree: '学历过滤',
    activity: '活跃度过滤',
    keyword: '关键词过滤',
    excluded: '排除词',
    seen: '已看',
    duplicate: '重复',
  };

  const FALLBACK_EXPERIENCE_OPTIONS = [
    '经验不限',
    '在校/应届',
    '1年以内',
    '1-3年',
    '3-5年',
    '5-10年',
    '10年以上',
  ];
  const FALLBACK_DEGREE_OPTIONS = ['学历不限', '大专', '本科', '硕士', '博士'];
  const FALLBACK_ACTIVITY_OPTIONS = ['今日内', '3日内', '本周内', '本月内'];
  const FALLBACK_HIGHLIGHT_RULES = {
    positive: ['Agent', 'RAG', '大模型', '工作流', 'LLM', 'AIGC', 'AI产品'],
    negative: ['外包', '驻场', '出差', '销售', '电销', '大小周'],
  };
  const FALLBACK_GREETING_TEMPLATES = [
    {
      id: 'ai-pm-direct',
      name: 'AI 产品直投',
      text: '您好！看到贵司在招{岗位}，我过往深耕 AI 产品落地（含 RAG、Agent 与工作流方向），与岗位需求比较契合，方便发一份简历给您参考吗？',
    },
    {
      id: 'ai-pm-project',
      name: '项目成果切入',
      text: '您好！关注到{公司}的{岗位}机会，我此前主导过 AI 知识库与 RAG 系统的从 0 到 1 落地，对业务场景拆解和效果评测有实战经验，期待与您进一步沟通。',
    },
  ];
  const TAB_KEYS = ['filter', 'rules', 'chat'];

  const RESUME_ROUTE_URL = 'https://www.zhipin.com/web/geek/resume';
  const RESUME_ROUTE_RE = /^https:\/\/www\.zhipin\.com\/web\/geek\/resume\/?(?:[?#].*)?$/;
  const isResumeUrl = (url) => RESUME_ROUTE_RE.test(String(url || ''));

  const els = {
    openResumePanelBtn: document.getElementById('open-resume-panel-btn'),
    resumeQuickCard: document.getElementById('resume-quick-card'),
    resumeQuickOpenBtn: document.getElementById('resume-quick-open-btn'),
    openDashboardBtn: document.getElementById('open-dashboard-btn'),
    dashboardCount: document.getElementById('dashboard-count'),
    pagePill: document.getElementById('page-pill'),
    vaultStatusBar: document.getElementById('vault-status-bar'),
    vaultStatusDot: document.getElementById('vault-status-dot'),
    vaultStatusText: document.getElementById('vault-status-text'),
    vaultStatusAction: document.getElementById('vault-status-action'),
    vaultGate: document.getElementById('vault-gate'),
    vaultGateBadge: document.getElementById('vault-gate-badge'),
    vaultGateTitle: document.getElementById('vault-gate-title'),
    vaultGateDesc: document.getElementById('vault-gate-desc'),
    vaultGateBtn: document.getElementById('vault-gate-btn'),
    tabBtns: {
      filter: document.getElementById('tab-btn-filter'),
      rules: document.getElementById('tab-btn-rules'),
      chat: document.getElementById('tab-btn-chat'),
    },
    tabPanels: {
      filter: document.getElementById('panel-filter'),
      rules: document.getElementById('panel-rules'),
      chat: document.getElementById('panel-chat'),
    },
    tabRulesBadge: document.getElementById('tab-rules-badge'),
    statsPanel: document.getElementById('stats-panel'),
    statsHeadline: document.getElementById('stats-headline'),
    statsTotal: document.getElementById('stats-total'),
    toggleHiddenListBtn: document.getElementById('toggle-hidden-list-btn'),
    statsDetail: document.getElementById('stats-detail'),
    hideSeenToggle: document.getElementById('hide-seen-toggle'),
    seenCount: document.getElementById('seen-count'),
    clearSeenBtn: document.getElementById('clear-seen-btn'),
    clearConfirm: document.getElementById('clear-confirm'),
    clearConfirmText: document.getElementById('clear-confirm-text'),
    clearConfirmYes: document.getElementById('clear-confirm-yes'),
    clearConfirmNo: document.getElementById('clear-confirm-no'),
    manualHiddenCount: document.getElementById('manual-hidden-count'),
    manualHiddenLink: document.getElementById('manual-hidden-link'),
    toggleManualHiddenBtn: document.getElementById('toggle-manual-hidden-btn'),
    clearManualHiddenBtn: document.getElementById('clear-manual-hidden-btn'),
    clearManualHiddenConfirm: document.getElementById('clear-manual-hidden-confirm'),
    clearManualHiddenConfirmText: document.getElementById('clear-manual-hidden-confirm-text'),
    clearManualHiddenConfirmYes: document.getElementById('clear-manual-hidden-confirm-yes'),
    clearManualHiddenConfirmNo: document.getElementById('clear-manual-hidden-confirm-no'),
    hiddenListPanel: document.getElementById('hidden-list-panel'),
    hiddenListTabPage: document.getElementById('hidden-list-tab-page'),
    hiddenListTabManual: document.getElementById('hidden-list-tab-manual'),
    closeHiddenListBtn: document.getElementById('close-hidden-list-btn'),
    hiddenListEmpty: document.getElementById('hidden-list-empty'),
    hiddenJobsList: document.getElementById('hidden-jobs-list'),
    tabFilterStatus: document.getElementById('tab-filter-status'),
    tabScopePills: document.getElementById('tab-scope-pills'),
    tabScopeNote: document.getElementById('tab-scope-note'),
    tabFilterForm: document.getElementById('tab-filter-form'),
    includeAreasInput: document.getElementById('include-areas-input'),
    excludeAreasInput: document.getElementById('exclude-areas-input'),
    minSalaryInput: document.getElementById('min-salary-input'),
    maxSalaryInput: document.getElementById('max-salary-input'),
    experienceChips: document.getElementById('experience-chips'),
    degreeChips: document.getElementById('degree-chips'),
    activityChips: document.getElementById('activity-chips'),
    includeKeywordsInput: document.getElementById('include-keywords-input'),
    clearTabFilterBtn: document.getElementById('clear-tab-filter-btn'),
    saveTabFilterBtn: document.getElementById('save-tab-filter-btn'),
    presetsAccordion: document.getElementById('presets-accordion'),
    presetsAccordionStatus: document.getElementById('presets-accordion-status'),
    excludeAccordion: document.getElementById('exclude-accordion'),
    currentBadge: document.getElementById('current-badge'),
    searchActiveView: document.getElementById('search-active-view'),
    searchEmptyView: document.getElementById('search-empty-view'),
    emptySearchTitle: document.getElementById('empty-search-title'),
    emptySearchDesc: document.getElementById('empty-search-desc'),
    openBossBtn: document.getElementById('open-boss-btn'),
    currentSummary: document.getElementById('current-summary'),
    savePresetForm: document.getElementById('save-preset-form'),
    presetNameInput: document.getElementById('preset-name-input'),
    savePresetBtn: document.getElementById('save-preset-btn'),
    presetsCount: document.getElementById('presets-count'),
    presetsEmpty: document.getElementById('presets-empty'),
    presetsList: document.getElementById('presets-list'),
    excludeStatus: document.getElementById('exclude-status'),
    excludeForm: document.getElementById('exclude-form'),
    excludeInput: document.getElementById('exclude-input'),
    saveExcludeBtn: document.getElementById('save-exclude-btn'),
    highlightStatus: document.getElementById('highlight-status'),
    highlightForm: document.getElementById('highlight-form'),
    hlPositiveInput: document.getElementById('hl-positive-input'),
    hlNegativeInput: document.getElementById('hl-negative-input'),
    resetHighlightBtn: document.getElementById('reset-highlight-btn'),
    saveHighlightBtn: document.getElementById('save-highlight-btn'),
    blockedCompaniesCount: document.getElementById('blocked-companies-count'),
    clearBlockedCompaniesBtn: document.getElementById('clear-blocked-companies-btn'),
    addBlockedCompanyForm: document.getElementById('add-blocked-company-form'),
    addBlockedCompanyInput: document.getElementById('add-blocked-company-input'),
    clearBlockedConfirm: document.getElementById('clear-blocked-confirm'),
    clearBlockedConfirmText: document.getElementById('clear-blocked-confirm-text'),
    clearBlockedConfirmYes: document.getElementById('clear-blocked-confirm-yes'),
    clearBlockedConfirmNo: document.getElementById('clear-blocked-confirm-no'),
    blockedCompaniesEmpty: document.getElementById('blocked-companies-empty'),
    blockedCompaniesList: document.getElementById('blocked-companies-list'),
    templatesCount: document.getElementById('templates-count'),
    templatesEmpty: document.getElementById('templates-empty'),
    templatesList: document.getElementById('templates-list'),
    addTemplateBtn: document.getElementById('add-template-btn'),
    resetTemplatesBtn: document.getElementById('reset-templates-btn'),
    saveTemplatesBtn: document.getElementById('save-templates-btn'),
    toast: document.getElementById('toast'),
  };

  const state = {
    activeTabId: null,
    activeTabUrl: '',
    pageKind: 'other',
    onBoss: false,
    currentSearchUrl: null,
    activePopupTab: 'filter',
    popupTabManuallySelected: false,
    presets: [],
    hideSeen: true,
    includeAreas: '',
    excludeAreas: '',
    tabFilters: {},
    activeTab: null,
    selectedScopeKey: GLOBAL_SCOPE_KEY,
    scopeManuallySelected: false,
    tabFilterDirty: false,
    salaryReadable: true,
    exclude: '',
    highlightRules: { positive: [], negative: [] },
    highlightPositiveText: '',
    highlightNegativeText: '',
    highlightDirty: false,
    blockedCompanies: [],
    greetingTemplates: [],
    templateDrafts: [],
    templatesDirty: false,
    seenCount: 0,
    trackedJobCount: 0,
    manualHiddenCount: 0,
    showManualHidden: false,
    pageHiddenJobs: [],
    manualHiddenRecords: [],
    hiddenListOpen: false,
    hiddenListTab: 'page',
    statsState: { kind: 'loading', data: null },
    presetNameDirty: false,
    lastCurrentPresetKey: null,
    presetsAccordionUserToggled: false,
    presetsAccordionAutoOpenedKey: null,
    excludeDirty: false,
    vaultMeta: null,
    vaultSyncing: false,
  };

  let toastTimer = null;
  let statsRefreshTimer = null;

  function safeSearchUrl(url) {
    if (typeof url !== 'string' || !globalThis.JobCore || typeof JobCore.searchUrl !== 'function') {
      return null;
    }
    return JobCore.searchUrl(url);
  }

  function safeJobId(url) {
    if (typeof url !== 'string' || !url) return null;
    if (globalThis.JobCore && typeof JobCore.jobId === 'function') {
      return JobCore.jobId(url);
    }
    try {
      const parsed = new URL(url, BOSS_ORIGIN);
      if (parsed.origin !== BOSS_ORIGIN) return null;
      return /^\/job_detail\/([A-Za-z0-9_-]+)\.html$/.exec(parsed.pathname)?.[1] ?? null;
    } catch {
      return null;
    }
  }

  function safeJobDetailUrl(rawUrl, fallbackId = '') {
    if (typeof rawUrl === 'string') {
      const trimmed = rawUrl.trim();
      if (trimmed.startsWith(JOB_DETAIL_PREFIX) && safeJobId(trimmed)) {
        return trimmed;
      }
    }
    if (typeof fallbackId === 'string' && fallbackId.trim()) {
      const candidate = `${JOB_DETAIL_PREFIX}${fallbackId.trim()}.html`;
      if (candidate.startsWith(JOB_DETAIL_PREFIX) && safeJobId(candidate)) {
        return candidate;
      }
    }
    return null;
  }

  function safeDecodeSalaryText(text) {
    if (typeof text !== 'string') return '';
    if (globalThis.JobCore && typeof JobCore.decodeSalaryText === 'function') {
      return JobCore.decodeSalaryText(text);
    }
    return text.trim();
  }

  function parseManualHiddenRecord(id, val) {
    const cleanId = typeof id === 'string' ? id.trim() : '';
    if (!cleanId || val === undefined || val === null) return null;
    const fallbackUrl = `${JOB_DETAIL_PREFIX}${cleanId}.html`;
    const fallbackTitle = `已隐藏岗位 (${cleanId.slice(0, 8)})`;

    if (typeof val === 'number' && Number.isFinite(val)) {
      return {
        id: cleanId,
        ts: val,
        title: fallbackTitle,
        company: '',
        salary: '',
        area: '',
        url: fallbackUrl,
        legacy: true,
      };
    }

    if (val && typeof val === 'object') {
      const ts = typeof val.ts === 'number' && Number.isFinite(val.ts) ? val.ts : 0;
      const title =
        typeof val.title === 'string' && val.title.trim() ? val.title.trim() : fallbackTitle;
      const company = typeof val.company === 'string' ? val.company.trim() : '';
      const salary = safeDecodeSalaryText(val.salary);
      const area = typeof val.area === 'string' ? val.area.trim() : '';
      const url = safeJobDetailUrl(val.url, cleanId) || fallbackUrl;
      const legacy =
        !(typeof val.title === 'string' && val.title.trim()) && !company && !area && !salary;
      return {
        id: cleanId,
        ts,
        title,
        company,
        salary,
        area,
        url,
        legacy,
      };
    }

    return {
      id: cleanId,
      ts: 0,
      title: fallbackTitle,
      company: '',
      salary: '',
      area: '',
      url: fallbackUrl,
      legacy: true,
    };
  }

  function sortManualHiddenRecords(records) {
    records.sort((a, b) => {
      const diff = (Number(b.ts) || 0) - (Number(a.ts) || 0);
      if (diff !== 0) return diff;
      return String(a.id).localeCompare(String(b.id));
    });
    return records;
  }

  function normalizePageHiddenJob(raw) {
    if (!raw || typeof raw !== 'object') return null;
    const id = typeof raw.id === 'string' ? raw.id.trim() : '';
    const reason = typeof raw.reason === 'string' ? raw.reason.trim() : '';
    const title =
      typeof raw.title === 'string' && raw.title.trim()
        ? raw.title.trim()
        : id
          ? `已隐藏岗位 (${id.slice(0, 8)})`
          : '未命名岗位';
    const company = typeof raw.company === 'string' ? raw.company.trim() : '';
    const salary = safeDecodeSalaryText(raw.salary);
    const area = typeof raw.area === 'string' ? raw.area.trim() : '';
    const url = safeJobDetailUrl(raw.url, id) || '';
    const reasonLabel =
      typeof raw.reasonLabel === 'string' && raw.reasonLabel.trim()
        ? raw.reasonLabel.trim()
        : HIDDEN_REASON_LABELS[reason] || '已隐藏';
    return {
      id,
      title,
      company,
      salary,
      area,
      url,
      reason,
      reasonLabel,
      legacy: false,
    };
  }

  function getHiddenReasonCategoryClass(reason) {
    if (reason === 'manualHidden' || reason === 'companyBlocked') {
      return 'is-accent';
    }
    if (reason === 'seen' || reason === 'duplicate') {
      return 'is-muted';
    }
    return 'is-warn';
  }

  function safeSummary(url) {
    if (typeof url !== 'string' || !globalThis.JobCore || typeof JobCore.summary !== 'function') {
      return '';
    }
    return JobCore.summary(url) || '';
  }

  function safeParseTerms(text) {
    if (typeof text !== 'string' || !text.trim()) return [];
    if (globalThis.JobCore && typeof JobCore.parseTerms === 'function') {
      const terms = JobCore.parseTerms(text);
      return Array.isArray(terms) ? terms : [];
    }
    return text
      .split(/[,，、;；\r\n]+/)
      .map((term) => term.trim())
      .filter(Boolean);
  }

  function safePageKind(url) {
    if (typeof url !== 'string' || !url) return 'other';
    if (globalThis.JobCore && typeof JobCore.pageKind === 'function') {
      const kind = JobCore.pageKind(url);
      if (
        kind === 'search' ||
        kind === 'recommend' ||
        kind === 'chat' ||
        kind === 'boss' ||
        kind === 'other'
      ) {
        return kind;
      }
    }
    try {
      const parsed = new URL(url);
      if (parsed.origin !== BOSS_ORIGIN) return 'other';
      const path = parsed.pathname.replace(/\/$/, '');
      if (path === '/web/geek/jobs' || path === '/web/geek/job') return 'search';
      if (path === '/web/geek/job-recommend') return 'recommend';
      if (path === '/web/geek/chat' || path.startsWith('/web/geek/chat/')) return 'chat';
      return 'boss';
    } catch {
      return 'other';
    }
  }

  function safePresetKey(url, includeAreas, excludeAreas) {
    if (globalThis.JobCore && typeof JobCore.presetKey === 'function') {
      return JobCore.presetKey(url, includeAreas, excludeAreas) || null;
    }
    const canonical = safeSearchUrl(url);
    if (!canonical) return null;
    const inc = safeParseTerms(includeAreas).join(',');
    const exc = safeParseTerms(excludeAreas).join(',');
    return `${canonical}||${inc}||${exc}`;
  }

  function safePresetSummary(url, includeAreas, excludeAreas) {
    if (globalThis.JobCore && typeof JobCore.presetSummary === 'function') {
      return JobCore.presetSummary(url, includeAreas, excludeAreas) || '';
    }
    return safeSummary(url);
  }

  function parseSalaryNumber(raw) {
    if (raw === '' || raw === null || raw === undefined) return null;
    const num = Number(raw);
    if (!Number.isFinite(num) || num <= 0) return null;
    return Math.min(999, Math.max(1, Math.round(num)));
  }

  function getActivityOptions() {
    const source =
      globalThis.JobCore &&
      Array.isArray(JobCore.ACTIVITY_OPTIONS) &&
      JobCore.ACTIVITY_OPTIONS.length > 0
        ? JobCore.ACTIVITY_OPTIONS
        : FALLBACK_ACTIVITY_OPTIONS;
    const options = [];
    const seen = new Set();
    for (const item of source) {
      let value = '';
      let label = '';
      if (typeof item === 'string') {
        label = item.trim();
        value = label === '不限' ? '' : label;
      } else if (item && typeof item === 'object') {
        const rawVal = typeof item.value === 'string' ? item.value.trim() : '';
        const rawLabel = typeof item.label === 'string' ? item.label.trim() : rawVal;
        label = rawLabel || (rawVal === '' ? '不限' : rawVal);
        value = rawVal === '不限' ? '' : rawVal;
      } else {
        continue;
      }
      if (!label || seen.has(value)) continue;
      seen.add(value);
      options.push({ value, label });
    }
    if (!seen.has('')) {
      options.unshift({ value: '', label: '不限' });
    }
    return options;
  }

  function normalizeActivityValue(raw) {
    if (typeof raw !== 'string') return '';
    const trimmed = raw.trim();
    if (!trimmed || trimmed === '不限') return '';
    const validValues = new Set(getActivityOptions().map((opt) => opt.value).filter(Boolean));
    return validValues.has(trimmed) ? trimmed : '';
  }

  function safeEmptyTabFilter(label = '') {
    if (globalThis.JobCore && typeof JobCore.emptyTabFilter === 'function') {
      const base = JobCore.emptyTabFilter(label);
      if (base && typeof base === 'object') {
        return {
          ...base,
          label: typeof base.label === 'string' && base.label ? base.label : label,
          minActivity: normalizeActivityValue(base.minActivity),
        };
      }
    }
    return {
      label,
      includeAreas: '',
      excludeAreas: '',
      minSalary: null,
      maxSalary: null,
      experiences: [],
      degrees: [],
      minActivity: '',
      includeKeywords: '',
    };
  }

  function safeNormalizeTabFilter(raw) {
    if (globalThis.JobCore && typeof JobCore.normalizeTabFilter === 'function') {
      const normalized = JobCore.normalizeTabFilter(raw);
      if (normalized && typeof normalized === 'object') {
        return {
          ...normalized,
          minActivity: normalizeActivityValue(normalized.minActivity),
        };
      }
    }
    const src = raw && typeof raw === 'object' ? raw : {};
    let minSalary = parseSalaryNumber(src.minSalary);
    let maxSalary = parseSalaryNumber(src.maxSalary);
    if (minSalary !== null && maxSalary !== null && minSalary > maxSalary) {
      [minSalary, maxSalary] = [maxSalary, minSalary];
    }
    const normalizeList = (list) => {
      if (!Array.isArray(list)) return [];
      const seen = new Set();
      const out = [];
      for (const item of list) {
        if (typeof item !== 'string') continue;
        const trimmed = item.trim();
        if (!trimmed || seen.has(trimmed)) continue;
        seen.add(trimmed);
        out.push(trimmed);
      }
      return out;
    };
    return {
      label: typeof src.label === 'string' ? src.label.trim() : '',
      includeAreas: typeof src.includeAreas === 'string' ? src.includeAreas.trim() : '',
      excludeAreas: typeof src.excludeAreas === 'string' ? src.excludeAreas.trim() : '',
      minSalary,
      maxSalary,
      experiences: normalizeList(src.experiences),
      degrees: normalizeList(src.degrees),
      minActivity: normalizeActivityValue(src.minActivity),
      includeKeywords: typeof src.includeKeywords === 'string' ? src.includeKeywords.trim() : '',
    };
  }

  function safeCountActiveFilterDimensions(cfg) {
    if (globalThis.JobCore && typeof JobCore.countActiveFilterDimensions === 'function') {
      return Number(JobCore.countActiveFilterDimensions(cfg)) || 0;
    }
    const norm = safeNormalizeTabFilter(cfg);
    let count = 0;
    if (safeParseTerms(norm.includeAreas).length > 0 || safeParseTerms(norm.excludeAreas).length > 0) {
      count += 1;
    }
    if (norm.minSalary !== null || norm.maxSalary !== null) {
      count += 1;
    }
    if (Array.isArray(norm.experiences) && norm.experiences.length > 0) {
      count += 1;
    }
    if (Array.isArray(norm.degrees) && norm.degrees.length > 0) {
      count += 1;
    }
    if (norm.minActivity) {
      count += 1;
    }
    if (safeParseTerms(norm.includeKeywords).length > 0) {
      count += 1;
    }
    return count;
  }

  function safeHasActiveFilter(cfg) {
    if (globalThis.JobCore && typeof JobCore.hasActiveFilter === 'function') {
      return Boolean(JobCore.hasActiveFilter(cfg));
    }
    return safeCountActiveFilterDimensions(cfg) > 0;
  }

  function getOptionList(coreList, fallbackList) {
    const source = Array.isArray(coreList) && coreList.length > 0 ? coreList : fallbackList;
    return source
      .map((item) => {
        if (typeof item === 'string') {
          return { value: item, label: item };
        }
        if (item && typeof item === 'object') {
          const value = typeof item.value === 'string' ? item.value : String(item.label ?? '');
          const label = typeof item.label === 'string' ? item.label : value;
          return value ? { value, label } : null;
        }
        return null;
      })
      .filter(Boolean);
  }

  function normalizeTabFiltersMap(rawMap, legacyInclude = '', legacyExclude = '') {
    const result = {};
    if (rawMap && typeof rawMap === 'object' && !Array.isArray(rawMap)) {
      for (const [key, rawCfg] of Object.entries(rawMap)) {
        if (typeof key !== 'string' || !key.trim() || !rawCfg || typeof rawCfg !== 'object') {
          continue;
        }
        const normalized = safeNormalizeTabFilter(rawCfg);
        if (safeCountActiveFilterDimensions(normalized) > 0) {
          if (key === GLOBAL_SCOPE_KEY && !normalized.label) {
            normalized.label = GLOBAL_SCOPE_LABEL;
          }
          result[key] = normalized;
        }
      }
    }

    if (!result[GLOBAL_SCOPE_KEY] && (legacyInclude.trim() || legacyExclude.trim())) {
      const fallbackGlobal = safeNormalizeTabFilter({
        label: GLOBAL_SCOPE_LABEL,
        includeAreas: legacyInclude,
        excludeAreas: legacyExclude,
      });
      if (safeCountActiveFilterDimensions(fallbackGlobal) > 0) {
        result[GLOBAL_SCOPE_KEY] = fallbackGlobal;
      }
    }
    return result;
  }

  function getGlobalAreasForPresets() {
    const globalCfg = state.tabFilters[GLOBAL_SCOPE_KEY];
    if (globalCfg) {
      return {
        includeAreas: typeof globalCfg.includeAreas === 'string' ? globalCfg.includeAreas : '',
        excludeAreas: typeof globalCfg.excludeAreas === 'string' ? globalCfg.excludeAreas : '',
      };
    }
    return {
      includeAreas: state.includeAreas,
      excludeAreas: state.excludeAreas,
    };
  }

  function getCurrentPresetKey() {
    if (state.pageKind !== 'search' || !state.currentSearchUrl) return null;
    const { includeAreas, excludeAreas } = getGlobalAreasForPresets();
    return safePresetKey(state.currentSearchUrl, includeAreas, excludeAreas);
  }

  function getDetectedActiveTab() {
    if (
      state.onBoss &&
      state.activeTab &&
      typeof state.activeTab.key === 'string' &&
      state.activeTab.key &&
      state.activeTab.key !== GLOBAL_SCOPE_KEY
    ) {
      return state.activeTab;
    }
    return null;
  }

  function getEffectiveFilterForActiveTab() {
    const activeKey =
      state.activeTab && typeof state.activeTab.key === 'string' && state.activeTab.key
        ? state.activeTab.key
        : GLOBAL_SCOPE_KEY;

    if (globalThis.JobCore && typeof JobCore.resolveTabFilter === 'function') {
      const resolved = JobCore.resolveTabFilter(
        state.tabFilters,
        activeKey,
        state.includeAreas,
        state.excludeAreas
      );
      if (resolved && typeof resolved === 'object') {
        const candidate = resolved.filter && typeof resolved.filter === 'object' ? resolved.filter : resolved;
        return safeNormalizeTabFilter(candidate);
      }
    }

    const perTab = state.tabFilters[activeKey];
    if (activeKey !== GLOBAL_SCOPE_KEY && perTab && safeHasActiveFilter(perTab)) {
      return safeNormalizeTabFilter(perTab);
    }
    const globalCfg = state.tabFilters[GLOBAL_SCOPE_KEY];
    if (globalCfg && safeHasActiveFilter(globalCfg)) {
      return safeNormalizeTabFilter(globalCfg);
    }
    if (state.includeAreas || state.excludeAreas) {
      return safeNormalizeTabFilter({
        label: GLOBAL_SCOPE_LABEL,
        includeAreas: state.includeAreas,
        excludeAreas: state.excludeAreas,
      });
    }
    return safeEmptyTabFilter();
  }

  function filterHasAreas(cfg) {
    if (!cfg || typeof cfg !== 'object') return false;
    return (
      safeParseTerms(cfg.includeAreas).length > 0 ||
      safeParseTerms(cfg.excludeAreas).length > 0
    );
  }

  function filterHasSalary(cfg) {
    if (!cfg || typeof cfg !== 'object') return false;
    return (
      (cfg.minSalary !== null && cfg.minSalary !== undefined) ||
      (cfg.maxSalary !== null && cfg.maxSalary !== undefined)
    );
  }

  function filterHasNonAreaConditions(cfg) {
    if (!cfg || typeof cfg !== 'object') return false;
    return (
      filterHasSalary(cfg) ||
      (Array.isArray(cfg.experiences) && cfg.experiences.length > 0) ||
      (Array.isArray(cfg.degrees) && cfg.degrees.length > 0) ||
      Boolean(normalizeActivityValue(cfg.minActivity)) ||
      safeParseTerms(cfg.includeKeywords).length > 0
    );
  }

  function safeNormalizeCompanyName(name) {
    if (typeof name !== 'string') return '';
    if (globalThis.JobCore && typeof JobCore.normalizeCompanyName === 'function') {
      const normalized = JobCore.normalizeCompanyName(name);
      return typeof normalized === 'string' ? normalized.trim() : '';
    }
    return name.trim().replace(/\s+/g, ' ');
  }

  function normalizeBlockedCompanies(raw) {
    if (!Array.isArray(raw)) return [];
    const seen = new Set();
    const out = [];
    for (const item of raw) {
      const normalized = safeNormalizeCompanyName(item);
      if (!normalized) continue;
      const key = normalized.toLowerCase();
      if (seen.has(key)) continue;
      seen.add(key);
      out.push(normalized);
    }
    return out;
  }

  function extractTermArray(value) {
    if (Array.isArray(value)) {
      const seen = new Set();
      const out = [];
      for (const item of value) {
        if (typeof item !== 'string') continue;
        const trimmed = item.trim();
        if (!trimmed) continue;
        const key = trimmed.toLowerCase();
        if (seen.has(key)) continue;
        seen.add(key);
        out.push(trimmed);
      }
      return out;
    }
    if (typeof value === 'string') {
      return safeParseTerms(value);
    }
    return [];
  }

  function formatHighlightField(value) {
    if (typeof value === 'string') return value;
    if (Array.isArray(value)) return value.join(', ');
    return '';
  }

  function highlightRulesUseArrays() {
    if (globalThis.JobCore && JobCore.DEFAULT_HIGHLIGHT_RULES) {
      if (Array.isArray(JobCore.DEFAULT_HIGHLIGHT_RULES.positive)) return true;
      if (typeof JobCore.DEFAULT_HIGHLIGHT_RULES.positive === 'string') return false;
    }
    if (globalThis.JobCore && typeof JobCore.normalizeHighlightRules === 'function') {
      const probed = JobCore.normalizeHighlightRules({ positive: 'test', negative: '' });
      if (probed && Array.isArray(probed.positive)) return true;
    }
    return true;
  }

  function getDefaultHighlightRules() {
    if (globalThis.JobCore && JobCore.DEFAULT_HIGHLIGHT_RULES) {
      const def = JobCore.DEFAULT_HIGHLIGHT_RULES;
      if (typeof JobCore.normalizeHighlightRules === 'function') {
        const norm = JobCore.normalizeHighlightRules(def);
        if (norm && typeof norm === 'object') return norm;
      }
      return {
        positive: Array.isArray(def.positive) ? [...def.positive] : String(def.positive ?? ''),
        negative: Array.isArray(def.negative) ? [...def.negative] : String(def.negative ?? ''),
      };
    }
    return {
      positive: [...FALLBACK_HIGHLIGHT_RULES.positive],
      negative: [...FALLBACK_HIGHLIGHT_RULES.negative],
    };
  }

  function safeNormalizeHighlightRules(raw) {
    if (raw === undefined || raw === null) {
      if (globalThis.JobCore && typeof JobCore.normalizeHighlightRules === 'function') {
        const res = JobCore.normalizeHighlightRules(undefined);
        if (res && typeof res === 'object') {
          const hasAny =
            extractTermArray(res.positive).length > 0 || extractTermArray(res.negative).length > 0;
          if (hasAny) return res;
        }
      }
      return getDefaultHighlightRules();
    }

    if (globalThis.JobCore && typeof JobCore.normalizeHighlightRules === 'function') {
      const res = JobCore.normalizeHighlightRules(raw);
      if (res && typeof res === 'object') return res;
    }

    return {
      positive: extractTermArray(raw.positive),
      negative: extractTermArray(raw.negative),
    };
  }

  function buildHighlightRulesPayload(posText, negText) {
    const useArrays = highlightRulesUseArrays();
    const raw = useArrays
      ? { positive: safeParseTerms(posText), negative: safeParseTerms(negText) }
      : { positive: posText.trim(), negative: negText.trim() };

    if (globalThis.JobCore && typeof JobCore.normalizeHighlightRules === 'function') {
      const norm = JobCore.normalizeHighlightRules(raw);
      if (norm && typeof norm === 'object') return norm;
    }
    return raw;
  }

  function cloneTemplates(list) {
    if (!Array.isArray(list)) return [];
    return list.map((item, idx) => ({
      id: typeof item?.id === 'string' && item.id.trim() ? item.id.trim() : `tpl-${idx + 1}`,
      name: typeof item?.name === 'string' ? item.name : '',
      text: typeof item?.text === 'string' ? item.text : '',
    }));
  }

  function getDefaultGreetingTemplates() {
    if (globalThis.JobCore && Array.isArray(JobCore.DEFAULT_GREETING_TEMPLATES)) {
      if (typeof JobCore.normalizeGreetingTemplates === 'function') {
        const norm = JobCore.normalizeGreetingTemplates(JobCore.DEFAULT_GREETING_TEMPLATES);
        if (Array.isArray(norm) && norm.length > 0) return cloneTemplates(norm);
      }
      return cloneTemplates(JobCore.DEFAULT_GREETING_TEMPLATES);
    }
    return cloneTemplates(FALLBACK_GREETING_TEMPLATES);
  }

  function safeNormalizeGreetingTemplates(raw) {
    if (raw === undefined || raw === null) {
      if (globalThis.JobCore && typeof JobCore.normalizeGreetingTemplates === 'function') {
        const norm = JobCore.normalizeGreetingTemplates(undefined);
        if (Array.isArray(norm) && norm.length > 0) return cloneTemplates(norm);
      }
      return getDefaultGreetingTemplates();
    }

    if (globalThis.JobCore && typeof JobCore.normalizeGreetingTemplates === 'function') {
      const norm = JobCore.normalizeGreetingTemplates(raw);
      if (Array.isArray(norm)) return cloneTemplates(norm);
    }

    if (!Array.isArray(raw)) return [];
    const seenIds = new Set();
    const out = [];
    for (let i = 0; i < raw.length; i += 1) {
      const item = raw[i];
      if (!item || typeof item !== 'object') continue;
      const text = typeof item.text === 'string' ? item.text.trim() : '';
      if (!text) continue;
      let id = typeof item.id === 'string' && item.id.trim() ? item.id.trim() : `tpl-${i + 1}`;
      while (seenIds.has(id)) {
        id = `${id}-${i + 1}`;
      }
      seenIds.add(id);
      const name =
        typeof item.name === 'string' && item.name.trim()
          ? item.name.trim()
          : `模板 ${out.length + 1}`;
      out.push({ id, name, text });
    }
    return out;
  }

  function createTemplateId() {
    return `tpl-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
  }

  function getScopeLabel(scopeKey) {
    if (scopeKey === GLOBAL_SCOPE_KEY) return GLOBAL_SCOPE_LABEL;
    if (state.activeTab && state.activeTab.key === scopeKey && state.activeTab.label) {
      return state.activeTab.label;
    }
    if (state.tabFilters[scopeKey] && state.tabFilters[scopeKey].label) {
      return state.tabFilters[scopeKey].label;
    }
    return scopeKey;
  }

  function getSavedConfigForScope(scopeKey) {
    const existing = state.tabFilters[scopeKey];
    if (existing && typeof existing === 'object') {
      return safeNormalizeTabFilter(existing);
    }
    return safeEmptyTabFilter(getScopeLabel(scopeKey));
  }

  function applyPageUrl(url, reportedPageKind) {
    const nextUrl = typeof url === 'string' ? url : '';
    const computedKind = safePageKind(nextUrl);
    const validReported =
      reportedPageKind === 'search' ||
      reportedPageKind === 'recommend' ||
      reportedPageKind === 'chat' ||
      reportedPageKind === 'boss' ||
      reportedPageKind === 'other';

    state.activeTabUrl = nextUrl;
    state.pageKind = validReported ? reportedPageKind : computedKind;
    state.onBoss = state.pageKind === 'search' || state.pageKind === 'recommend';
    state.currentSearchUrl = state.pageKind === 'search' ? safeSearchUrl(nextUrl) : null;
  }

  function normalizePresets(raw) {
    if (!Array.isArray(raw)) return [];
    const seenKeys = new Set();
    const result = [];
    for (const item of raw) {
      if (!item || typeof item !== 'object') continue;
      const canonical = safeSearchUrl(item.url);
      if (!canonical) continue;
      const includeAreas = typeof item.includeAreas === 'string' ? item.includeAreas : undefined;
      const excludeAreas = typeof item.excludeAreas === 'string' ? item.excludeAreas : undefined;
      const key = safePresetKey(canonical, includeAreas, excludeAreas);
      if (!key || seenKeys.has(key)) continue;
      seenKeys.add(key);

      const rawName = typeof item.name === 'string' ? item.name.trim() : '';
      const summary = safePresetSummary(canonical, includeAreas, excludeAreas);
      const name = rawName || summary || '常用筛选';
      const normalized = { name, url: canonical };
      if (includeAreas !== undefined) normalized.includeAreas = includeAreas;
      if (excludeAreas !== undefined) normalized.excludeAreas = excludeAreas;
      result.push(normalized);
    }
    return result;
  }

  function showToast(message, isError = false) {
    if (toastTimer) {
      clearTimeout(toastTimer);
      toastTimer = null;
    }
    els.toast.textContent = message;
    els.toast.classList.toggle('is-error', isError);
    els.toast.hidden = false;
    toastTimer = setTimeout(() => {
      els.toast.hidden = true;
      toastTimer = null;
    }, 2200);
  }

  function renderChipOptions(container, options) {
    container.replaceChildren();
    const fragment = document.createDocumentFragment();
    for (const opt of options) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'filter-chip';
      btn.dataset.value = opt.value;
      btn.textContent = opt.label;
      btn.setAttribute('aria-pressed', 'false');
      btn.addEventListener('click', () => {
        const nextSelected = !btn.classList.contains('is-selected');
        btn.classList.toggle('is-selected', nextSelected);
        btn.setAttribute('aria-pressed', String(nextSelected));
        renderTabFilterStatus();
        renderTabScopeNote();
      });
      fragment.appendChild(btn);
    }
    container.appendChild(fragment);
  }

  function renderActivityChipOptions(container, options) {
    container.replaceChildren();
    const fragment = document.createDocumentFragment();
    for (const opt of options) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'filter-chip';
      if (opt.value === '') {
        btn.classList.add('is-neutral');
      }
      btn.dataset.value = opt.value;
      btn.textContent = opt.label;
      btn.setAttribute('role', 'radio');
      btn.setAttribute('aria-checked', String(opt.value === ''));
      btn.addEventListener('click', () => {
        const current = getSelectedActivityValue();
        const nextVal = opt.value && current === opt.value ? '' : opt.value;
        setSelectedActivityValue(nextVal);
        renderTabFilterStatus();
        renderTabScopeNote();
      });
      fragment.appendChild(btn);
    }
    container.appendChild(fragment);
  }

  function setSelectedActivityValue(value) {
    const normalized = normalizeActivityValue(value);
    for (const btn of els.activityChips.querySelectorAll('.filter-chip')) {
      const isSelected = (btn.dataset.value || '') === normalized;
      btn.classList.toggle('is-selected', isSelected);
      btn.setAttribute('aria-checked', String(isSelected));
    }
  }

  function getSelectedActivityValue() {
    const selected = els.activityChips.querySelector('.filter-chip.is-selected');
    return selected ? normalizeActivityValue(selected.dataset.value || '') : '';
  }

  function initChips() {
    const expOptions = getOptionList(
      globalThis.JobCore && JobCore.EXPERIENCE_OPTIONS,
      FALLBACK_EXPERIENCE_OPTIONS
    );
    const degOptions = getOptionList(
      globalThis.JobCore && JobCore.DEGREE_OPTIONS,
      FALLBACK_DEGREE_OPTIONS
    );
    const actOptions = getActivityOptions();
    renderChipOptions(els.experienceChips, expOptions);
    renderChipOptions(els.degreeChips, degOptions);
    renderActivityChipOptions(els.activityChips, actOptions);
    setSelectedActivityValue('');
  }

  function setSelectedChipValues(container, values) {
    const selectedSet = new Set(Array.isArray(values) ? values : []);
    for (const btn of container.querySelectorAll('.filter-chip')) {
      const isSelected = selectedSet.has(btn.dataset.value);
      btn.classList.toggle('is-selected', isSelected);
      btn.setAttribute('aria-pressed', String(isSelected));
    }
  }

  function getSelectedChipValues(container) {
    const values = [];
    for (const btn of container.querySelectorAll('.filter-chip.is-selected')) {
      if (btn.dataset.value) {
        values.push(btn.dataset.value);
      }
    }
    return values;
  }

  function sameStringSet(a, b) {
    const setA = new Set(Array.isArray(a) ? a : []);
    const setB = new Set(Array.isArray(b) ? b : []);
    if (setA.size !== setB.size) return false;
    for (const item of setA) {
      if (!setB.has(item)) return false;
    }
    return true;
  }

  function readRawFormValues() {
    return {
      includeAreas: els.includeAreasInput.value.trim(),
      excludeAreas: els.excludeAreasInput.value.trim(),
      minSalaryRaw: els.minSalaryInput.value.trim(),
      maxSalaryRaw: els.maxSalaryInput.value.trim(),
      minSalary: parseSalaryNumber(els.minSalaryInput.value.trim()),
      maxSalary: parseSalaryNumber(els.maxSalaryInput.value.trim()),
      experiences: getSelectedChipValues(els.experienceChips),
      degrees: getSelectedChipValues(els.degreeChips),
      minActivity: getSelectedActivityValue(),
      includeKeywords: els.includeKeywordsInput.value.trim(),
    };
  }

  function isFormDirtyComparedTo(saved) {
    const form = readRawFormValues();
    const savedMinStr = saved.minSalary != null ? String(saved.minSalary) : '';
    const savedMaxStr = saved.maxSalary != null ? String(saved.maxSalary) : '';
    if (form.includeAreas !== (saved.includeAreas || '')) return true;
    if (form.excludeAreas !== (saved.excludeAreas || '')) return true;
    if (form.minSalaryRaw !== savedMinStr) return true;
    if (form.maxSalaryRaw !== savedMaxStr) return true;
    if (!sameStringSet(form.experiences, saved.experiences)) return true;
    if (!sameStringSet(form.degrees, saved.degrees)) return true;
    if (form.minActivity !== normalizeActivityValue(saved.minActivity)) return true;
    if (form.includeKeywords !== (saved.includeKeywords || '')) return true;
    return false;
  }

  function formHasAnyValue() {
    const form = readRawFormValues();
    return Boolean(
      form.includeAreas ||
      form.excludeAreas ||
      form.minSalaryRaw ||
      form.maxSalaryRaw ||
      form.experiences.length > 0 ||
      form.degrees.length > 0 ||
      form.minActivity ||
      form.includeKeywords
    );
  }

  function populateFormFromConfig(cfg) {
    const norm = safeNormalizeTabFilter(cfg);
    els.includeAreasInput.value = norm.includeAreas || '';
    els.excludeAreasInput.value = norm.excludeAreas || '';
    els.minSalaryInput.value = norm.minSalary != null ? String(norm.minSalary) : '';
    els.maxSalaryInput.value = norm.maxSalary != null ? String(norm.maxSalary) : '';
    setSelectedChipValues(els.experienceChips, norm.experiences);
    setSelectedChipValues(els.degreeChips, norm.degrees);
    setSelectedActivityValue(norm.minActivity || '');
    els.includeKeywordsInput.value = norm.includeKeywords || '';
  }

  function selectPopupTab(tabKey, isManual = false) {
    const nextTab = TAB_KEYS.includes(tabKey) ? tabKey : 'filter';
    state.activePopupTab = nextTab;
    if (isManual) {
      state.popupTabManuallySelected = true;
    }

    for (const key of TAB_KEYS) {
      const btn = els.tabBtns[key];
      const panel = els.tabPanels[key];
      const active = key === nextTab;
      if (btn) {
        btn.classList.toggle('is-active', active);
        btn.setAttribute('aria-selected', String(active));
        btn.tabIndex = active ? 0 : -1;
      }
      if (panel) {
        panel.hidden = !active;
      }
    }
  }

  function renderTabBarBadges() {
    const count = state.blockedCompanies.length;
    if (count > 0) {
      els.tabRulesBadge.textContent = count > 99 ? '99+' : String(count);
      els.tabRulesBadge.hidden = false;
    } else {
      els.tabRulesBadge.textContent = '0';
      els.tabRulesBadge.hidden = true;
    }
  }

  function renderDashboardBadge() {
    if (!els.dashboardCount) return;
    const count = state.trackedJobCount;
    if (count > 0) {
      els.dashboardCount.textContent = count > 99 ? '99+' : String(count);
      els.dashboardCount.hidden = false;
    } else {
      els.dashboardCount.textContent = '0';
      els.dashboardCount.hidden = true;
    }
  }

  function renderHeaderPill() {
    const onResume = isResumeUrl(state.activeTabUrl);
    if (els.resumeQuickCard) els.resumeQuickCard.hidden = !onResume;
    els.pagePill.className = 'pill';
    if (onResume) {
      els.pagePill.textContent = 'BOSS 简历页';
      els.pagePill.classList.add('pill-accent');
    } else if (state.pageKind === 'chat') {
      els.pagePill.textContent = 'BOSS 沟通页';
      els.pagePill.classList.add('pill-accent');
    } else if (state.pageKind === 'search' && state.currentSearchUrl) {
      els.pagePill.textContent = 'BOSS 搜索页';
      els.pagePill.classList.add('pill-accent');
    } else if (state.pageKind === 'recommend') {
      els.pagePill.textContent = 'BOSS 推荐页';
      els.pagePill.classList.add('pill-ok');
    } else if (state.pageKind === 'search') {
      els.pagePill.textContent = 'BOSS 职位页';
      els.pagePill.classList.add('pill-ok');
    } else if (state.pageKind === 'boss') {
      els.pagePill.textContent = 'BOSS 页面';
      els.pagePill.classList.add('pill-ok');
    } else {
      els.pagePill.textContent = '非 BOSS 页';
      els.pagePill.classList.add('pill-muted');
    }
  }

  function renderStats() {
    els.statsPanel.className = 'stats-panel';
    const { kind, data } = state.statsState;

    if (kind === 'loading') {
      els.statsPanel.classList.add('is-muted');
      els.statsHeadline.textContent = '正在读取当前页面…';
      els.statsTotal.hidden = true;
      els.statsDetail.textContent = '获取本页去重与隐藏统计';
      renderHiddenListControls();
      return;
    }

    if (kind === 'not-boss') {
      els.statsPanel.classList.add('is-muted');
      els.statsTotal.hidden = true;
      if (state.pageKind === 'chat') {
        els.statsHeadline.textContent = '当前在 BOSS 沟通页';
        els.statsDetail.textContent = '切换到 BOSS 职位页后可查看本页隐藏与去重数';
      } else {
        els.statsHeadline.textContent = '未在 BOSS 职位页';
        els.statsDetail.textContent = '打开 BOSS 职位页后可查看本页隐藏与去重数';
      }
      renderHiddenListControls();
      return;
    }

    if (kind === 'needs-refresh') {
      els.statsPanel.classList.add('is-warn');
      els.statsHeadline.textContent = '未连接到当前 BOSS 页面';
      els.statsTotal.hidden = true;
      els.statsDetail.textContent = '请刷新当前 BOSS 标签页，以启用去重和统计';
      renderHiddenListControls();
      return;
    }

    if (kind === 'empty') {
      els.statsPanel.classList.add('is-warn');
      els.statsHeadline.textContent = '本页暂未识别到岗位列表';
      els.statsTotal.hidden = true;
      els.statsDetail.textContent = '可等待列表加载完成，或切换至 BOSS 职位搜索/列表页';
      renderHiddenListControls();
      return;
    }

    const total = Number(data.total) || 0;
    const hidden = Number(data.hidden) || 0;
    const seen = Number(data.seen) || 0;
    const manualHidden = Number(data.manualHidden) || 0;
    const companyBlocked = Number(data.companyBlocked) || 0;
    const duplicates = Number(data.duplicates) || 0;
    const areaFiltered = Number(data.areaFiltered) || 0;
    const tabFiltered = Number(data.tabFiltered) || 0;
    const excluded = Number(data.excluded) || 0;
    const effectiveFilter = getEffectiveFilterForActiveTab();

    if (hidden > 0) {
      els.statsPanel.classList.add('is-active');
    } else {
      els.statsPanel.classList.add('is-muted');
    }

    els.statsHeadline.textContent = `本页已隐藏 ${hidden} 条`;
    els.statsTotal.textContent = `共识别 ${total} 条`;
    els.statsTotal.hidden = false;

    const parts = [`重复 ${duplicates}`];
    if (manualHidden > 0 || state.manualHiddenCount > 0) {
      parts.push(`手动隐藏 ${manualHidden}`);
    }
    if (companyBlocked > 0 || state.blockedCompanies.length > 0) {
      parts.push(`拉黑公司 ${companyBlocked}`);
    }
    parts.push(`已看 ${seen}`);
    if (areaFiltered > 0 || filterHasAreas(effectiveFilter)) {
      parts.push(`区域 ${areaFiltered}`);
    }
    if (tabFiltered > 0 || filterHasNonAreaConditions(effectiveFilter)) {
      parts.push(`条件 ${tabFiltered}`);
    }
    parts.push(`排除词 ${excluded}`);
    els.statsDetail.textContent = parts.join(' · ');
    renderHiddenListControls();
  }

  function renderSeenSection() {
    els.hideSeenToggle.checked = state.hideSeen;
    els.seenCount.textContent = String(state.seenCount);
    els.clearSeenBtn.disabled = state.seenCount === 0;
    if (state.seenCount === 0) {
      els.clearConfirm.hidden = true;
    } else if (!els.clearConfirm.hidden) {
      els.clearConfirmText.textContent = `确认清空 ${state.seenCount} 条已看记录？不影响手动隐藏、常用筛选、Tab 筛选与排除词。`;
    }
  }

  function renderManualHiddenSection() {
    els.manualHiddenCount.textContent = String(state.manualHiddenCount);
    els.toggleManualHiddenBtn.textContent = state.showManualHidden ? '恢复隐藏' : '页面显示';
    els.toggleManualHiddenBtn.title = state.showManualHidden
      ? '重新隐藏手动隐藏的岗位'
      : '临时显示手动隐藏的岗位以便恢复';
    els.toggleManualHiddenBtn.classList.toggle('is-active', state.showManualHidden);
    els.toggleManualHiddenBtn.setAttribute('aria-pressed', String(state.showManualHidden));
    els.toggleManualHiddenBtn.disabled =
      state.manualHiddenCount === 0 && !state.showManualHidden;
    els.clearManualHiddenBtn.disabled = state.manualHiddenCount === 0;

    if (state.manualHiddenCount === 0) {
      els.clearManualHiddenConfirm.hidden = true;
    } else if (!els.clearManualHiddenConfirm.hidden) {
      els.clearManualHiddenConfirmText.textContent = `确认清空 ${state.manualHiddenCount} 条手动隐藏记录？不影响已看记录、常用筛选、Tab 筛选与排除词。`;
    }

    renderHiddenListControls();
  }

  function renderHiddenListControls() {
    const canInspect = state.pageHiddenJobs.length > 0 || state.manualHiddenCount > 0;
    els.toggleHiddenListBtn.hidden = !canInspect;
    els.toggleHiddenListBtn.textContent = state.hiddenListOpen ? '收起清单' : '查看清单';
    els.toggleHiddenListBtn.classList.toggle('is-active', state.hiddenListOpen);
    els.toggleHiddenListBtn.setAttribute('aria-expanded', String(state.hiddenListOpen));

    const manualTabActive = state.hiddenListOpen && state.hiddenListTab === 'manual';
    if (els.manualHiddenLink) {
      els.manualHiddenLink.disabled = state.manualHiddenCount === 0;
      els.manualHiddenLink.classList.toggle('is-active', manualTabActive);
      els.manualHiddenLink.setAttribute('aria-expanded', String(manualTabActive));
      els.manualHiddenLink.title =
        state.manualHiddenCount > 0
          ? '点击查看全部手动隐藏的岗位清单'
          : '暂无手动隐藏的岗位';
    }
  }

  function formatHiddenJobMeta(item) {
    if (item.legacy) {
      return `旧版记录 · ID ${(item.id || '').slice(0, 8)}`;
    }
    const parts = [];
    if (item.company) parts.push(item.company);
    if (item.area) parts.push(item.area);
    if (parts.length > 0) return parts.join(' · ');
    if (item.id) return `ID ${item.id.slice(0, 8)}`;
    return '暂无公司与地区信息';
  }

  function renderHiddenListPanel() {
    els.hiddenListPanel.hidden = !state.hiddenListOpen;
    renderHiddenListControls();
    if (!state.hiddenListOpen) return;

    const pageCount = state.pageHiddenJobs.length;
    const manualCount = state.manualHiddenRecords.length;
    els.hiddenListTabPage.textContent = `本页隐藏 (${pageCount})`;
    els.hiddenListTabManual.textContent = `全部手动隐藏 (${manualCount})`;

    const isPageTab = state.hiddenListTab === 'page';
    els.hiddenListTabPage.classList.toggle('is-active', isPageTab);
    els.hiddenListTabPage.setAttribute('aria-selected', String(isPageTab));
    els.hiddenListTabManual.classList.toggle('is-active', !isPageTab);
    els.hiddenListTabManual.setAttribute('aria-selected', String(!isPageTab));

    const items = isPageTab
      ? state.pageHiddenJobs
      : state.manualHiddenRecords.map((record) => ({
          ...record,
          reason: 'manualHidden',
          reasonLabel: HIDDEN_REASON_LABELS.manualHidden,
        }));

    els.hiddenJobsList.replaceChildren();

    if (items.length === 0) {
      els.hiddenJobsList.hidden = true;
      els.hiddenListEmpty.hidden = false;
      if (isPageTab) {
        els.hiddenListEmpty.textContent = state.onBoss
          ? '本页暂无被隐藏的岗位。'
          : '打开 BOSS 职位页后可查看本页被隐藏的岗位。';
      } else {
        els.hiddenListEmpty.textContent =
          '暂无手动隐藏的岗位；在 BOSS 职位卡上点「隐藏」后会保存在这里。';
      }
      return;
    }

    els.hiddenListEmpty.hidden = true;
    els.hiddenJobsList.hidden = false;

    const fragment = document.createDocumentFragment();
    for (const item of items) {
      const li = document.createElement('li');
      li.className = 'hidden-job-item';

      const row1 = document.createElement('div');
      row1.className = 'hidden-job-row1';

      const titleBtn = document.createElement('button');
      titleBtn.type = 'button';
      titleBtn.className = 'hidden-job-title';
      titleBtn.textContent = item.title;
      titleBtn.title = `${item.title}（在新标签页打开）`;
      titleBtn.addEventListener('click', () => {
        openJobLink(item);
      });
      row1.appendChild(titleBtn);

      if (item.salary) {
        const salarySpan = document.createElement('span');
        salarySpan.className = 'hidden-job-salary';
        salarySpan.textContent = item.salary;
        row1.appendChild(salarySpan);
      }

      const row2 = document.createElement('div');
      row2.className = 'hidden-job-row2';

      const metaSpan = document.createElement('span');
      metaSpan.className = 'hidden-job-meta';
      const metaText = formatHiddenJobMeta(item);
      metaSpan.textContent = metaText;
      metaSpan.title = metaText;
      row2.appendChild(metaSpan);

      const tail = document.createElement('div');
      tail.className = 'hidden-job-tail';

      const reasonPill = document.createElement('span');
      reasonPill.className = `hidden-job-reason ${getHiddenReasonCategoryClass(item.reason)}`;
      reasonPill.textContent = item.reasonLabel || HIDDEN_REASON_LABELS[item.reason] || '已隐藏';
      tail.appendChild(reasonPill);

      if ((!isPageTab || item.reason === 'manualHidden') && item.id) {
        const restoreBtn = document.createElement('button');
        restoreBtn.type = 'button';
        restoreBtn.className = 'hidden-job-action';
        restoreBtn.textContent = '恢复';
        restoreBtn.setAttribute('aria-label', `恢复岗位 ${item.title}`);
        restoreBtn.addEventListener('click', () => {
          restoreHiddenJob(item.id, 'manualHidden');
        });
        tail.appendChild(restoreBtn);
      } else if (item.reason === 'seen' && item.id) {
        const restoreBtn = document.createElement('button');
        restoreBtn.type = 'button';
        restoreBtn.className = 'hidden-job-action';
        restoreBtn.textContent = '恢复';
        restoreBtn.setAttribute('aria-label', `恢复已看岗位 ${item.title}`);
        restoreBtn.addEventListener('click', () => {
          restoreHiddenJob(item.id, 'seen');
        });
        tail.appendChild(restoreBtn);
      } else if (item.reason === 'companyBlocked' && safeNormalizeCompanyName(item.company)) {
        const unblockBtn = document.createElement('button');
        unblockBtn.type = 'button';
        unblockBtn.className = 'hidden-job-action';
        unblockBtn.textContent = '解除拉黑';
        unblockBtn.setAttribute('aria-label', `解除拉黑 ${item.company}`);
        unblockBtn.addEventListener('click', () => {
          unblockCompanyFromList(item.company);
        });
        tail.appendChild(unblockBtn);
      }

      row2.appendChild(tail);
      li.appendChild(row1);
      li.appendChild(row2);
      fragment.appendChild(li);
    }

    els.hiddenJobsList.appendChild(fragment);
  }

  function setHiddenListOpen(open, tab) {
    state.hiddenListOpen = Boolean(open);
    if (tab === 'page' || tab === 'manual') {
      state.hiddenListTab = tab;
    }
    renderHiddenListPanel();
  }

  function selectHiddenListTab(tab) {
    state.hiddenListTab = tab === 'manual' ? 'manual' : 'page';
    if (state.hiddenListOpen) {
      renderHiddenListPanel();
    } else {
      renderHiddenListControls();
    }
  }

  function renderTabScopePills() {
    const detectedTab = getDetectedActiveTab();
    const options = [];
    const availableKeys = new Set();

    if (detectedTab) {
      const key = detectedTab.key;
      const isSaved = Boolean(state.tabFilters[key] && safeHasActiveFilter(state.tabFilters[key]));
      const label = detectedTab.label || key;
      options.push({
        value: key,
        label: `当前：${label}`,
        title: `当前 Tab：${label}${isSaved ? '（已设）' : ''}`,
        hasSaved: isSaved,
      });
      availableKeys.add(key);
    }

    for (const [key, cfg] of Object.entries(state.tabFilters)) {
      if (key === GLOBAL_SCOPE_KEY) continue;
      if (detectedTab && key === detectedTab.key) continue;
      if (!safeHasActiveFilter(cfg)) continue;
      const label = (cfg && cfg.label) || key;
      options.push({
        value: key,
        label,
        title: `${label}（已设）`,
        hasSaved: true,
      });
      availableKeys.add(key);
    }

    const isGlobalSaved = Boolean(
      state.tabFilters[GLOBAL_SCOPE_KEY] && safeHasActiveFilter(state.tabFilters[GLOBAL_SCOPE_KEY])
    );
    options.push({
      value: GLOBAL_SCOPE_KEY,
      label: GLOBAL_SCOPE_LABEL,
      title: `${GLOBAL_SCOPE_OPTION_TEXT}${isGlobalSaved ? '（已设）' : ''}`,
      hasSaved: isGlobalSaved,
    });
    availableKeys.add(GLOBAL_SCOPE_KEY);

    if (!availableKeys.has(state.selectedScopeKey)) {
      state.selectedScopeKey = detectedTab ? detectedTab.key : GLOBAL_SCOPE_KEY;
      state.scopeManuallySelected = false;
    }

    els.tabScopePills.replaceChildren();
    const fragment = document.createDocumentFragment();
    options.forEach((opt, idx) => {
      const isSelected = opt.value === state.selectedScopeKey;
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'scope-pill';
      if (isSelected) {
        btn.classList.add('is-active');
      }
      btn.setAttribute('role', 'tab');
      btn.setAttribute('aria-selected', String(isSelected));
      btn.tabIndex = isSelected ? 0 : -1;
      btn.dataset.scopeKey = opt.value;
      btn.title = opt.title;

      if (opt.hasSaved) {
        const dot = document.createElement('span');
        dot.className = 'scope-pill-dot';
        dot.setAttribute('aria-hidden', 'true');
        btn.appendChild(dot);
      }

      const labelSpan = document.createElement('span');
      labelSpan.className = 'scope-pill-label';
      labelSpan.textContent = opt.label;
      btn.appendChild(labelSpan);

      btn.addEventListener('click', () => {
        selectTabScope(opt.value);
      });

      btn.addEventListener('keydown', (event) => {
        let nextIdx = -1;
        if (event.key === 'ArrowRight') nextIdx = (idx + 1) % options.length;
        if (event.key === 'ArrowLeft') nextIdx = (idx - 1 + options.length) % options.length;
        if (event.key === 'Home') nextIdx = 0;
        if (event.key === 'End') nextIdx = options.length - 1;
        if (nextIdx >= 0) {
          event.preventDefault();
          const nextKey = options[nextIdx].value;
          selectTabScope(nextKey);
          const nextBtn = els.tabScopePills.querySelector(
            `.scope-pill[data-scope-key="${CSS.escape(nextKey)}"]`
          );
          nextBtn?.focus();
        }
      });

      fragment.appendChild(btn);
    });
    els.tabScopePills.appendChild(fragment);
  }

  function renderTabScopeNote() {
    const scopeKey = state.selectedScopeKey || GLOBAL_SCOPE_KEY;
    const detectedTab = getDetectedActiveTab();
    const hasGlobalSaved = Boolean(
      state.tabFilters[GLOBAL_SCOPE_KEY] && safeHasActiveFilter(state.tabFilters[GLOBAL_SCOPE_KEY])
    );
    const hasScopeSaved = Boolean(
      state.tabFilters[scopeKey] && safeHasActiveFilter(state.tabFilters[scopeKey])
    );

    let noteText = '';
    if (scopeKey === GLOBAL_SCOPE_KEY) {
      noteText = '对所有未单独配置的 Tab 生效，作为全局兜底筛选。';
    } else if (detectedTab && scopeKey === detectedTab.key) {
      if (hasScopeSaved) {
        noteText = '正在独立编辑当前 Tab 的筛选，优先于全局默认。';
      } else if (hasGlobalSaved) {
        noteText = '当前 Tab 尚未单独配置，正沿用全局默认；保存后将独立覆盖。';
      } else {
        noteText = '正在独立配置当前 Tab，仅作用于本 Tab，优先于全局默认。';
      }
    } else {
      noteText = '正在编辑已保存的其他 Tab 配置，切回该 Tab 时自动生效并覆盖全局默认。';
    }

    const effectiveFilter = getEffectiveFilterForActiveTab();
    const form = readRawFormValues();
    const salaryFilterActive =
      filterHasSalary(effectiveFilter) || form.minSalary !== null || form.maxSalary !== null;
    const showSalaryWarn = state.onBoss && state.salaryReadable === false && salaryFilterActive;

    els.tabScopeNote.replaceChildren();
    const textSpan = document.createElement('div');
    textSpan.textContent = noteText;
    els.tabScopeNote.appendChild(textSpan);

    if (showSalaryWarn) {
      const warnDiv = document.createElement('div');
      warnDiv.className = 'tab-scope-note-warn';
      warnDiv.textContent = '当前页面薪资数字可能已加密，薪资过滤已自动跳过以免误藏';
      els.tabScopeNote.appendChild(warnDiv);
    }
  }

  function renderTabFilterStatus() {
    const scopeKey = state.selectedScopeKey || GLOBAL_SCOPE_KEY;
    const saved = getSavedConfigForScope(scopeKey);
    const dirty = isFormDirtyComparedTo(saved);
    state.tabFilterDirty = dirty;

    const dimCount = safeCountActiveFilterDimensions(saved);
    const hasAnyInput = formHasAnyValue();

    els.clearTabFilterBtn.disabled = !hasAnyInput && dimCount === 0;
    els.saveTabFilterBtn.classList.toggle('is-dirty', dirty);
    els.tabFilterStatus.className = 'pill';

    if (dirty) {
      els.tabFilterStatus.textContent = '未保存';
      els.tabFilterStatus.classList.add('pill-warn');
      return;
    }

    if (dimCount > 0) {
      els.tabFilterStatus.textContent = `已生效 ${dimCount} 项`;
      els.tabFilterStatus.classList.add('pill-ok');
    } else {
      els.tabFilterStatus.textContent = '未设置';
      els.tabFilterStatus.classList.add('pill-muted');
    }
  }

  function renderTabFilterSection(forceSyncInput = false) {
    renderTabScopePills();
    if (forceSyncInput || !state.tabFilterDirty) {
      populateFormFromConfig(getSavedConfigForScope(state.selectedScopeKey));
    }
    renderTabFilterStatus();
    renderTabScopeNote();
  }

  function renderPresetsAccordionStatus() {
    if (!els.presetsAccordionStatus) return;
    const isActiveSearch = state.pageKind === 'search' && Boolean(state.currentSearchUrl);
    const currentKey = isActiveSearch ? getCurrentPresetKey() : null;
    const existing = currentKey
      ? state.presets.find(
          (item) => safePresetKey(item.url, item.includeAreas, item.excludeAreas) === currentKey
        )
      : null;
    const hasUnsavedSearch = isActiveSearch && !existing;

    els.presetsAccordionStatus.className = 'pill';
    if (hasUnsavedSearch) {
      els.presetsAccordionStatus.textContent =
        state.presets.length > 0 ? `可保存 · ${state.presets.length} 个` : '可保存';
      els.presetsAccordionStatus.classList.add('pill-accent');
      if (
        els.presetsAccordion &&
        !state.presetsAccordionUserToggled &&
        state.presetsAccordionAutoOpenedKey !== currentKey
      ) {
        els.presetsAccordion.open = true;
        state.presetsAccordionAutoOpenedKey = currentKey;
      }
      return;
    }

    if (state.presets.length > 0) {
      els.presetsAccordionStatus.textContent = `${state.presets.length} 个`;
      els.presetsAccordionStatus.classList.add('pill-ok');
    } else {
      els.presetsAccordionStatus.textContent = '0 个';
      els.presetsAccordionStatus.classList.add('pill-muted');
    }
  }

  function renderCurrentSearch() {
    const isActiveSearch = state.pageKind === 'search' && Boolean(state.currentSearchUrl);
    if (!isActiveSearch) {
      state.lastCurrentPresetKey = null;
      state.presetNameDirty = false;
      els.searchActiveView.hidden = true;
      els.searchEmptyView.hidden = false;
      els.currentBadge.hidden = true;
      els.searchEmptyView.classList.toggle('is-recommend', state.pageKind === 'recommend');

      if (state.pageKind === 'recommend') {
        els.emptySearchTitle.hidden = true;
        els.emptySearchDesc.textContent =
          '推荐页与期望 Tab 已由上方「Tab 筛选」自动按 Tab 记住；需要保存网址搜索时可打开搜索页。';
        els.openBossBtn.textContent = '打开搜索页';
        els.openBossBtn.className = 'btn btn-subtle btn-sm';
        els.openBossBtn.dataset.url = BOSS_SEARCH_BASE_URL;
        els.openBossBtn.hidden = false;
      } else if (state.pageKind === 'search') {
        els.emptySearchTitle.hidden = false;
        els.emptySearchTitle.textContent = '选好筛选条件后即可保存';
        els.emptySearchDesc.textContent =
          '在当前 BOSS 页面输入关键词或选择城市、薪资、经验等条件后，可在此一键保存。';
        els.openBossBtn.hidden = true;
      } else {
        els.emptySearchTitle.hidden = false;
        els.emptySearchTitle.textContent = '从搜索职位页开始筛选';
        els.emptySearchDesc.textContent =
          '支持保存关键词、城市、经验、学历、薪资、融资、规模及区域筛选。';
        els.openBossBtn.textContent = '打开 BOSS 搜索';
        els.openBossBtn.className = 'btn btn-primary btn-sm';
        els.openBossBtn.dataset.url = DEFAULT_BOSS_SEARCH_URL;
        els.openBossBtn.hidden = false;
      }
      renderPresetsAccordionStatus();
      return;
    }

    const { includeAreas, excludeAreas } = getGlobalAreasForPresets();
    const summary =
      safePresetSummary(state.currentSearchUrl, includeAreas, excludeAreas) || 'BOSS 职位搜索';
    const currentKey = getCurrentPresetKey();
    if (currentKey !== state.lastCurrentPresetKey) {
      state.lastCurrentPresetKey = currentKey;
      state.presetNameDirty = false;
    }

    const existing = currentKey
      ? state.presets.find(
          (item) => safePresetKey(item.url, item.includeAreas, item.excludeAreas) === currentKey
        )
      : null;

    els.searchActiveView.hidden = false;
    els.searchEmptyView.hidden = true;
    els.currentSummary.replaceChildren();
    for (const part of summary.split(' · ').filter(Boolean)) {
      const pill = document.createElement('span');
      pill.className = 'summary-pill';
      pill.textContent = part;
      els.currentSummary.append(pill);
    }

    els.currentBadge.className = 'pill';
    if (existing) {
      els.currentBadge.hidden = false;
      els.currentBadge.textContent = '已保存';
      els.currentBadge.classList.add('pill-ok');
      els.savePresetBtn.textContent = '改名';
    } else {
      els.currentBadge.hidden = true;
      els.currentBadge.classList.add('pill-muted');
      els.savePresetBtn.textContent = '保存';
    }

    if (!state.presetNameDirty) {
      els.presetNameInput.value = existing ? existing.name : summary;
    }
    renderPresetsAccordionStatus();
  }

  function createDeleteIcon() {
    const svgNS = 'http://www.w3.org/2000/svg';
    const svg = document.createElementNS(svgNS, 'svg');
    svg.setAttribute('width', '13');
    svg.setAttribute('height', '13');
    svg.setAttribute('viewBox', '0 0 16 16');
    svg.setAttribute('fill', 'none');
    svg.setAttribute('aria-hidden', 'true');

    const path = document.createElementNS(svgNS, 'path');
    path.setAttribute('d', 'M4.5 4.5L11.5 11.5M11.5 4.5L4.5 11.5');
    path.setAttribute('stroke', 'currentColor');
    path.setAttribute('stroke-width', '1.6');
    path.setAttribute('stroke-linecap', 'round');
    svg.appendChild(path);
    return svg;
  }

  function renderPresets() {
    els.presetsCount.textContent = String(state.presets.length);
    els.presetsList.textContent = '';
    renderPresetsAccordionStatus();

    if (state.presets.length === 0) {
      els.presetsEmpty.hidden = false;
      els.presetsList.hidden = true;
      return;
    }

    els.presetsEmpty.hidden = true;
    els.presetsList.hidden = false;

    const currentKey = getCurrentPresetKey();
    const fragment = document.createDocumentFragment();
    for (const preset of state.presets) {
      const li = document.createElement('li');
      li.className = 'preset-item';
      const itemKey = safePresetKey(preset.url, preset.includeAreas, preset.excludeAreas);
      const isCurrent = Boolean(currentKey && itemKey && itemKey === currentKey);
      if (isCurrent) {
        li.classList.add('is-current');
      }

      const openBtn = document.createElement('button');
      openBtn.type = 'button';
      openBtn.className = 'preset-open';
      openBtn.title = `在新标签页打开：${preset.name}`;

      const meta = document.createElement('div');
      meta.className = 'preset-meta';

      const nameRow = document.createElement('div');
      nameRow.className = 'preset-name-row';

      const nameSpan = document.createElement('span');
      nameSpan.className = 'preset-name';
      nameSpan.textContent = preset.name;
      nameRow.appendChild(nameSpan);

      if (isCurrent) {
        const tag = document.createElement('span');
        tag.className = 'preset-current-tag';
        tag.textContent = '当前';
        nameRow.appendChild(tag);
      }

      meta.appendChild(nameRow);

      const summary = safePresetSummary(preset.url, preset.includeAreas, preset.excludeAreas);
      if (summary && summary !== preset.name) {
        const summaryDiv = document.createElement('div');
        summaryDiv.className = 'preset-summary';
        summaryDiv.textContent = summary;
        meta.appendChild(summaryDiv);
      }

      const arrow = document.createElement('span');
      arrow.className = 'preset-arrow';
      arrow.setAttribute('aria-hidden', 'true');
      arrow.textContent = '↗';

      openBtn.appendChild(meta);
      openBtn.appendChild(arrow);
      openBtn.addEventListener('click', () => {
        openPreset(preset);
      });

      const delBtn = document.createElement('button');
      delBtn.type = 'button';
      delBtn.className = 'preset-delete';
      delBtn.title = `删除「${preset.name}」`;
      delBtn.setAttribute('aria-label', `删除常用筛选 ${preset.name}`);
      delBtn.appendChild(createDeleteIcon());
      delBtn.addEventListener('click', () => {
        deletePreset(itemKey, preset.name);
      });

      li.appendChild(openBtn);
      li.appendChild(delBtn);
      fragment.appendChild(li);
    }

    els.presetsList.appendChild(fragment);
  }

  function renderExcludeStatus() {
    const dirty = els.excludeInput.value !== state.exclude;
    state.excludeDirty = dirty;

    els.excludeStatus.className = 'pill';
    els.saveExcludeBtn.classList.toggle('is-dirty', dirty);

    if (dirty) {
      els.excludeStatus.textContent = '未保存';
      els.excludeStatus.classList.add('pill-warn');
      return;
    }

    const count = safeParseTerms(state.exclude).length;
    if (count > 0) {
      els.excludeStatus.textContent = `已生效 ${count} 个`;
      els.excludeStatus.classList.add('pill-ok');
    } else {
      els.excludeStatus.textContent = '未设置';
      els.excludeStatus.classList.add('pill-muted');
    }
  }

  function renderExcludeSection(forceSyncInput = false) {
    if (forceSyncInput || !state.excludeDirty) {
      els.excludeInput.value = state.exclude;
    }
    renderExcludeStatus();
  }

  function renderHighlightStatus() {
    const dirty =
      els.hlPositiveInput.value !== state.highlightPositiveText ||
      els.hlNegativeInput.value !== state.highlightNegativeText;
    state.highlightDirty = dirty;

    els.highlightStatus.className = 'pill';
    els.saveHighlightBtn.classList.toggle('is-dirty', dirty);

    if (dirty) {
      els.highlightStatus.textContent = '未保存';
      els.highlightStatus.classList.add('pill-warn');
      return;
    }

    const posCount = extractTermArray(state.highlightRules.positive).length;
    const negCount = extractTermArray(state.highlightRules.negative).length;
    if (posCount + negCount > 0) {
      els.highlightStatus.textContent = '已生效';
      els.highlightStatus.classList.add('pill-ok');
    } else {
      els.highlightStatus.textContent = '未设置';
      els.highlightStatus.classList.add('pill-muted');
    }
  }

  function renderHighlightSection(forceSyncInput = false) {
    state.highlightPositiveText = formatHighlightField(state.highlightRules.positive);
    state.highlightNegativeText = formatHighlightField(state.highlightRules.negative);
    if (forceSyncInput || !state.highlightDirty) {
      els.hlPositiveInput.value = state.highlightPositiveText;
      els.hlNegativeInput.value = state.highlightNegativeText;
    }
    renderHighlightStatus();
  }

  function renderBlockedCompaniesSection() {
    const list = state.blockedCompanies;
    els.blockedCompaniesCount.textContent = String(list.length);
    els.clearBlockedCompaniesBtn.disabled = list.length === 0;
    renderTabBarBadges();

    if (list.length === 0) {
      els.clearBlockedConfirm.hidden = true;
      els.blockedCompaniesEmpty.hidden = false;
      els.blockedCompaniesList.hidden = true;
      els.blockedCompaniesList.replaceChildren();
      return;
    }

    if (!els.clearBlockedConfirm.hidden) {
      els.clearBlockedConfirmText.textContent = `确认清空 ${list.length} 家已拉黑公司？`;
    }

    els.blockedCompaniesEmpty.hidden = true;
    els.blockedCompaniesList.hidden = false;
    els.blockedCompaniesList.replaceChildren();

    const fragment = document.createDocumentFragment();
    for (const company of list) {
      const li = document.createElement('li');
      li.className = 'blocked-item';

      const nameSpan = document.createElement('span');
      nameSpan.className = 'blocked-name';
      nameSpan.textContent = company;
      nameSpan.title = company;

      const removeBtn = document.createElement('button');
      removeBtn.type = 'button';
      removeBtn.className = 'btn btn-ghost btn-xs blocked-remove-btn';
      removeBtn.textContent = '解除';
      removeBtn.setAttribute('aria-label', `解除拉黑 ${company}`);
      removeBtn.addEventListener('click', () => {
        removeBlockedCompany(company);
      });

      li.appendChild(nameSpan);
      li.appendChild(removeBtn);
      fragment.appendChild(li);
    }
    els.blockedCompaniesList.appendChild(fragment);
  }

  function areTemplatesEqual(drafts, saved) {
    if (drafts.length !== saved.length) return false;
    for (let i = 0; i < drafts.length; i += 1) {
      const d = drafts[i];
      const s = saved[i];
      if (!d || !s) return false;
      if (d.id !== s.id || d.name !== s.name || d.text !== s.text) return false;
    }
    return true;
  }

  function updateTemplatesDirtyState() {
    const dirty = !areTemplatesEqual(state.templateDrafts, state.greetingTemplates);
    state.templatesDirty = dirty;
    els.saveTemplatesBtn.classList.toggle('is-dirty', dirty);
    els.templatesCount.textContent = String(state.templateDrafts.length);
  }

  function renderTemplatesList() {
    els.templatesList.replaceChildren();
    const drafts = state.templateDrafts;
    els.templatesCount.textContent = String(drafts.length);

    if (drafts.length === 0) {
      els.templatesEmpty.hidden = false;
      els.templatesList.hidden = true;
      updateTemplatesDirtyState();
      return;
    }

    els.templatesEmpty.hidden = true;
    els.templatesList.hidden = false;

    const fragment = document.createDocumentFragment();
    drafts.forEach((tpl, index) => {
      const card = document.createElement('div');
      card.className = 'tpl-card';
      card.dataset.templateId = tpl.id;

      const head = document.createElement('div');
      head.className = 'tpl-card-head';

      const nameInput = document.createElement('input');
      nameInput.type = 'text';
      nameInput.className = 'input input-compact tpl-name-input';
      nameInput.maxLength = 32;
      nameInput.autocomplete = 'off';
      nameInput.placeholder = '模板名称';
      nameInput.setAttribute('aria-label', `模板 ${index + 1} 名称`);
      nameInput.value = tpl.name;
      nameInput.addEventListener('input', () => {
        tpl.name = nameInput.value;
        updateTemplatesDirtyState();
      });

      const copyBtn = document.createElement('button');
      copyBtn.type = 'button';
      copyBtn.className = 'btn btn-subtle btn-xs tpl-copy-btn';
      copyBtn.textContent = '复制';
      copyBtn.title = '复制该模板内容';
      copyBtn.addEventListener('click', () => {
        handleCopyTemplate(tpl.text);
      });

      const deleteBtn = document.createElement('button');
      deleteBtn.type = 'button';
      deleteBtn.className = 'tpl-delete-btn';
      deleteBtn.title = `删除「${tpl.name || '模板'}」`;
      deleteBtn.setAttribute('aria-label', `删除模板 ${tpl.name || index + 1}`);
      deleteBtn.appendChild(createDeleteIcon());
      deleteBtn.addEventListener('click', () => {
        state.templateDrafts = state.templateDrafts.filter((item) => item.id !== tpl.id);
        renderTemplatesList();
      });

      head.appendChild(nameInput);
      head.appendChild(copyBtn);
      head.appendChild(deleteBtn);

      const textInput = document.createElement('textarea');
      textInput.className = 'textarea tpl-text-input';
      textInput.rows = 3;
      textInput.placeholder = '输入开场白内容，可使用 {岗位} 和 {公司}';
      textInput.setAttribute('aria-label', `模板 ${index + 1} 内容`);
      textInput.value = tpl.text;
      textInput.addEventListener('input', () => {
        tpl.text = textInput.value;
        updateTemplatesDirtyState();
      });

      card.appendChild(head);
      card.appendChild(textInput);
      fragment.appendChild(card);
    });

    els.templatesList.appendChild(fragment);
    updateTemplatesDirtyState();
  }

  function renderTemplatesSection(forceSyncDrafts = false) {
    if (forceSyncDrafts || !state.templatesDirty) {
      state.templateDrafts = cloneTemplates(state.greetingTemplates);
      renderTemplatesList();
    } else {
      updateTemplatesDirtyState();
    }
  }

  async function openTab(url) {
    try {
      await chrome.tabs.create({ url });
    } catch {
      showToast('打开新标签页失败', true);
    }
  }

  async function handleOpenResumePanel() {
    const onResume = isResumeUrl(state.activeTabUrl);
    if (onResume && Number.isInteger(state.activeTabId)) {
      if (!chrome.sidePanel?.open) {
        showToast('当前浏览器不支持侧栏（需 Chrome 114+ 或 Edge 114+）', true);
        return;
      }
      try {
        // Only ensure enabled without overwriting path so an already-open side panel never reloads.
        const opts = chrome.sidePanel.setOptions?.({
          tabId: state.activeTabId,
          enabled: true,
        });
        await Promise.all([opts, chrome.sidePanel.open({ tabId: state.activeTabId })]);
        window.close();
        return;
      } catch {
        showToast('未能打开简历侧栏，请点击页面上的「新岗 · 简历回填」', true);
        return;
      }
    }
    try {
      const existing = await chrome.tabs.query({ url: `${RESUME_ROUTE_URL}*` });
      if (existing?.[0]) {
        await chrome.tabs.update(existing[0].id, { active: true });
        await chrome.windows.update(existing[0].windowId, { focused: true }).catch(() => {});
        window.close();
        return;
      }
    } catch {
      // Fallback to creating a new tab below.
    }
    await openTab(RESUME_ROUTE_URL);
    window.close();
  }

  async function handleOpenDashboard() {
    try {
      const res = await chrome.runtime.sendMessage({ type: 'openDashboard' });
      if (res && res.ok === false) {
        await openTab(chrome.runtime.getURL('dashboard.html'));
      }
    } catch {
      await openTab(chrome.runtime.getURL('dashboard.html'));
    }
  }

  function extractVaultMeta(response) {
    if (!response || typeof response !== 'object') return null;
    if (response.meta && typeof response.meta === 'object') return response.meta;
    if (response.vaultMeta && typeof response.vaultMeta === 'object') return response.vaultMeta;
    if (response.status && typeof response.status === 'object') return response.status;
    if (typeof response.permissionState === 'string') return response;
    return null;
  }

  function normalizeVaultMeta(raw) {
    const src = raw && typeof raw === 'object' ? raw : {};
    return {
      dirty: Boolean(src.dirty),
      lastChangeAt: Number.isFinite(Number(src.lastChangeAt)) ? Number(src.lastChangeAt) : 0,
      lastSyncedAt: Number.isFinite(Number(src.lastSyncedAt)) ? Number(src.lastSyncedAt) : 0,
      permissionState:
        typeof src.permissionState === 'string' && src.permissionState
          ? src.permissionState
          : 'bridge_missing',
      lastError: typeof src.lastError === 'string' ? src.lastError : '',
      dirPath: typeof src.dirPath === 'string' ? src.dirPath.trim() : '',
      dirName: typeof src.dirName === 'string' ? src.dirName.trim() : '',
    };
  }

  function isVaultReady(meta) {
    return Boolean(
      meta &&
        meta.permissionState === 'granted' &&
        String(meta.dirPath || '').trim() &&
        String(meta.dirName || '').trim()
    );
  }

  function formatVaultTime(ts) {
    if (!ts) return '';
    const date = new Date(ts);
    if (Number.isNaN(date.getTime())) return '';
    const hh = String(date.getHours()).padStart(2, '0');
    const mm = String(date.getMinutes()).padStart(2, '0');
    return `${hh}:${mm}`;
  }

  function renderVaultStatus(rawMeta) {
    const meta = normalizeVaultMeta(rawMeta);
    state.vaultMeta = meta;
    const ready = isVaultReady(meta);
    document.body.dataset.vaultGate = ready ? 'ready' : 'gated';

    if (!ready) {
      if (els.vaultStatusBar) {
        els.vaultStatusBar.hidden = true;
      }
      if (els.vaultGate) {
        let gateState = 'unbound';
        let gateClass = 'is-unbound';
        let badge = '第 2 步 · 绑定目录';
        let title = '请先绑定本地数据目录';
        let desc =
          '本机桥接已就绪。选定数据目录后，筛岗规则、岗位档案、JD 批注与简历历史将自动落盘，关闭页面也不断开。';
        let btnLabel = '前往选择数据目录';

        if (meta.permissionState === 'bridge_missing') {
          gateState = 'bridge_missing';
          gateClass = 'is-bridge-missing';
          badge = '第 1 步 · 安装桥接';
          title = '请先连接本机存储桥接';
          desc =
            '为确保关闭页面后目录永不断开，请前往看板按指引完成一次本机桥接安装并绑定数据目录。';
          btnLabel = '前往配置桥接';
        } else if (meta.permissionState === 'needs_permission') {
          gateState = 'needs_permission';
          gateClass = 'is-warn';
          badge = '目录授权已暂停';
          title = '恢复本地目录读写授权';
          desc = '请前往看板确认本机桥接与目录状态，恢复后立即补齐未落盘数据。';
          btnLabel = '前往恢复授权';
        } else if (meta.permissionState === 'conflict_empty_local') {
          gateState = 'conflict_empty_local';
          gateClass = 'is-warn';
          badge = '发现已有备份';
          title = '本地目录已有新岗备份数据';
          desc =
            '当前浏览器数据为空但目录已有金库快照，已暂停写入以防覆盖，请前往看板确认恢复。';
          btnLabel = '前往确认恢复';
        } else if (meta.permissionState === 'missing_dir') {
          gateState = 'missing_dir';
          gateClass = 'is-error';
          badge = '目录不可访问';
          title = '本地数据目录已移动或失效';
          desc = meta.lastError || '原绑定目录无法访问，请重新选择数据目录以继续自动落盘。';
          btnLabel = '重新选择目录';
        } else if (meta.permissionState === 'io_error') {
          gateState = 'io_error';
          gateClass = 'is-error';
          badge = '目录读写异常';
          title = '本地数据目录读写失败';
          desc = meta.lastError || '写入本地数据目录时发生异常，请前往看板检查目录权限与磁盘状态。';
          btnLabel = '前往看板检查';
        }

        els.vaultGate.className = `vault-gate ${gateClass}`;
        els.vaultGate.dataset.vaultState = gateState;
        if (els.vaultGateBadge) els.vaultGateBadge.textContent = badge;
        if (els.vaultGateTitle) els.vaultGateTitle.textContent = title;
        if (els.vaultGateDesc) els.vaultGateDesc.textContent = desc;
        if (els.vaultGateBtn) els.vaultGateBtn.textContent = btnLabel;
        els.vaultGate.hidden = false;
      }
      return;
    }

    if (els.vaultGate) {
      els.vaultGate.hidden = true;
      delete els.vaultGate.dataset.vaultState;
    }
    if (!els.vaultStatusBar || !els.vaultStatusText || !els.vaultStatusAction) return;
    els.vaultStatusBar.hidden = false;

    let stateClass = 'is-ok';
    let text = '';
    let actionLabel = '管理';

    if (!meta.dirty) {
      stateClass = 'is-ok';
      const time = formatVaultTime(meta.lastSyncedAt);
      text = `自动落盘 · ${meta.dirName || '已绑定'}${time ? ` · ${time}` : ''}`;
      actionLabel = '管理';
    } else {
      stateClass = 'is-syncing';
      text = '自动落盘 · 有待同步变更';
      actionLabel = '立即同步';
    }

    els.vaultStatusBar.className = `vault-status-bar ${stateClass}`;
    els.vaultStatusText.textContent = text;
    els.vaultStatusText.title = meta.lastError
      ? `${text}（${meta.lastError}）`
      : meta.dirPath
        ? `${text}（${meta.dirPath}）`
        : text;
    els.vaultStatusAction.textContent = state.vaultSyncing ? '同步中…' : actionLabel;
    els.vaultStatusAction.disabled = Boolean(state.vaultSyncing);
  }

  async function loadVaultStatus() {
    let meta = null;
    try {
      const res = await chrome.runtime.sendMessage({ type: 'vault:getStatus' });
      meta = extractVaultMeta(res);
    } catch {
      meta = null;
    }
    if (!meta) {
      try {
        const stored = await chrome.storage.local.get(VAULT_META_KEY);
        if (stored && typeof stored[VAULT_META_KEY] === 'object') {
          meta = stored[VAULT_META_KEY];
        }
      } catch {
        meta = null;
      }
    }
    renderVaultStatus(meta);
  }

  async function openVaultDashboard() {
    const fallbackUrl = chrome.runtime.getURL('dashboard.html#vault');
    try {
      const res = await chrome.runtime.sendMessage({ type: 'openDashboard', hash: 'vault' });
      if (res && res.ok === false) {
        await openTab(fallbackUrl);
      }
    } catch {
      await openTab(fallbackUrl);
    }
    window.close();
  }

  async function handleVaultStatusAction() {
    const meta = state.vaultMeta;
    if (isVaultReady(meta) && meta.dirty) {
      if (state.vaultSyncing) return;
      state.vaultSyncing = true;
      renderVaultStatus(meta);
      try {
        const res = await chrome.runtime.sendMessage({ type: 'vault:syncNow' });
        if (res && res.ok === false) {
          showToast(res.error || '同步失败，请前往看板检查目录状态', true);
        } else if (res) {
          showToast('已同步到本地数据目录');
        }
      } catch {
        showToast('同步失败，请前往看板检查目录状态', true);
      } finally {
        state.vaultSyncing = false;
        await loadVaultStatus();
      }
      return;
    }

    await openVaultDashboard();
  }

  async function openJobLink(item) {
    const safeUrl = safeJobDetailUrl(item?.url, item?.id);
    if (!safeUrl) {
      showToast('该岗位链接无效，无法打开', true);
      return;
    }
    await openTab(safeUrl);
  }

  async function openPreset(preset) {
    const safeUrl = safeSearchUrl(preset.url);
    if (!safeUrl) {
      showToast('该筛选链接无效，无法打开', true);
      return;
    }

    if (typeof preset.includeAreas === 'string' || typeof preset.excludeAreas === 'string') {
      const nextInclude = typeof preset.includeAreas === 'string' ? preset.includeAreas.trim() : '';
      const nextExclude = typeof preset.excludeAreas === 'string' ? preset.excludeAreas.trim() : '';
      const nextTabFilters = { ...state.tabFilters };
      const existingGlobal = state.tabFilters[GLOBAL_SCOPE_KEY]
        ? safeNormalizeTabFilter(state.tabFilters[GLOBAL_SCOPE_KEY])
        : safeEmptyTabFilter(GLOBAL_SCOPE_LABEL);
      const nextGlobal = safeNormalizeTabFilter({
        ...existingGlobal,
        label: GLOBAL_SCOPE_LABEL,
        includeAreas: nextInclude,
        excludeAreas: nextExclude,
      });

      if (safeCountActiveFilterDimensions(nextGlobal) === 0) {
        delete nextTabFilters[GLOBAL_SCOPE_KEY];
      } else {
        nextTabFilters[GLOBAL_SCOPE_KEY] = nextGlobal;
      }

      try {
        await chrome.storage.local.set({
          tabFilters: nextTabFilters,
          includeAreas: nextInclude,
          excludeAreas: nextExclude,
        });
        state.tabFilters = nextTabFilters;
        state.includeAreas = nextInclude;
        state.excludeAreas = nextExclude;
        if (state.selectedScopeKey === GLOBAL_SCOPE_KEY) {
          state.tabFilterDirty = false;
          renderTabFilterSection(true);
        } else {
          renderTabFilterSection(false);
        }
        renderCurrentSearch();
        renderPresets();
        renderStats();
      } catch {
        showToast('恢复区域筛选失败', true);
        return;
      }
    }

    await openTab(safeUrl);
  }

  async function loadStorageState() {
    try {
      const all = await chrome.storage.local.get(null);
      const keys = Object.keys(all);
      state.presets = normalizePresets(all.presets);
      state.hideSeen = all.hideSeen !== false;
      state.showManualHidden = all.showManualHidden === true;
      state.includeAreas = typeof all.includeAreas === 'string' ? all.includeAreas : '';
      state.excludeAreas = typeof all.excludeAreas === 'string' ? all.excludeAreas : '';
      state.tabFilters = normalizeTabFiltersMap(
        all.tabFilters,
        state.includeAreas,
        state.excludeAreas
      );
      state.exclude = typeof all.exclude === 'string' ? all.exclude : '';
      state.highlightRules = safeNormalizeHighlightRules(
        all.highlightRules === undefined ? undefined : all.highlightRules
      );
      state.blockedCompanies = normalizeBlockedCompanies(all.blockedCompanies);
      state.greetingTemplates = safeNormalizeGreetingTemplates(
        all.greetingTemplates === undefined ? undefined : all.greetingTemplates
      );
      state.templateDrafts = cloneTemplates(state.greetingTemplates);
      state.seenCount = keys.filter((key) => key.startsWith(SEEN_PREFIX)).length;
      state.trackedJobCount = keys.filter((key) => key.startsWith(JOB_PREFIX)).length;
      const manualHiddenRecords = [];
      for (const key of keys) {
        if (!key.startsWith(HIDDEN_PREFIX)) continue;
        const record = parseManualHiddenRecord(key.slice(HIDDEN_PREFIX.length), all[key]);
        if (record) {
          manualHiddenRecords.push(record);
        }
      }
      state.manualHiddenRecords = sortManualHiddenRecords(manualHiddenRecords);
      state.manualHiddenCount = state.manualHiddenRecords.length;
    } catch {
      showToast('读取本地配置失败', true);
    }
  }

  async function refreshTabStats() {
    if (!state.onBoss || state.activeTabId == null) {
      state.activeTab = null;
      state.salaryReadable = true;
      state.pageHiddenJobs = [];
      state.statsState = { kind: 'not-boss', data: null };
      renderTabFilterSection(false);
      renderStats();
      if (state.hiddenListOpen) {
        renderHiddenListPanel();
      }
      return;
    }

    try {
      const res = await chrome.tabs.sendMessage(state.activeTabId, { type: 'stats' });
      if (!res || typeof res !== 'object' || typeof res.total !== 'number') {
        state.pageHiddenJobs = [];
        state.statsState = { kind: 'needs-refresh', data: null };
      } else {
        if (typeof res.currentUrl === 'string' && res.currentUrl) {
          applyPageUrl(res.currentUrl, res.pageKind);
          if (state.pageKind === 'chat' && !state.popupTabManuallySelected) {
            selectPopupTab('chat', false);
          }
          renderHeaderPill();
          renderCurrentSearch();
          renderPresets();
        }

        state.pageHiddenJobs = Array.isArray(res.hiddenJobs)
          ? res.hiddenJobs.map(normalizePageHiddenJob).filter(Boolean)
          : [];
        state.salaryReadable = res.salaryReadable !== false;
        if (
          res.activeTab &&
          typeof res.activeTab === 'object' &&
          typeof res.activeTab.key === 'string' &&
          res.activeTab.key.trim()
        ) {
          const tabKey = res.activeTab.key.trim();
          const tabLabel =
            typeof res.activeTab.label === 'string' && res.activeTab.label.trim()
              ? res.activeTab.label.trim()
              : tabKey;
          state.activeTab = {
            key: tabKey,
            label: tabLabel,
            source: typeof res.activeTab.source === 'string' ? res.activeTab.source : '',
          };
        } else {
          state.activeTab = null;
        }

        const autoScopeKey =
          state.activeTab && state.activeTab.key ? state.activeTab.key : GLOBAL_SCOPE_KEY;
        if (!state.tabFilterDirty && !state.scopeManuallySelected) {
          state.selectedScopeKey = autoScopeKey;
          renderTabFilterSection(true);
        } else {
          renderTabScopePills();
          renderTabScopeNote();
          renderTabFilterStatus();
        }

        if (res.total === 0) {
          state.statsState = { kind: 'empty', data: res };
        } else {
          state.statsState = { kind: 'ready', data: res };
        }
      }
    } catch {
      state.pageHiddenJobs = [];
      state.statsState = { kind: 'needs-refresh', data: null };
    }
    renderStats();
    if (state.hiddenListOpen) {
      renderHiddenListPanel();
    }
  }

  function scheduleStatsRefresh(delay = 140) {
    if (statsRefreshTimer) {
      clearTimeout(statsRefreshTimer);
    }
    statsRefreshTimer = setTimeout(() => {
      statsRefreshTimer = null;
      refreshTabStats();
    }, delay);
  }

  async function loadActiveTab() {
    try {
      const tabs = await chrome.tabs.query({ active: true, currentWindow: true });
      const tab = tabs && tabs[0] ? tabs[0] : null;
      state.activeTabId = tab && typeof tab.id === 'number' ? tab.id : null;
      applyPageUrl(tab && typeof tab.url === 'string' ? tab.url : '');
    } catch {
      state.activeTabId = null;
      applyPageUrl('');
    }
  }

  async function handleSavePreset(event) {
    event.preventDefault();
    if (state.pageKind !== 'search' || !state.currentSearchUrl) return;

    const { includeAreas, excludeAreas } = getGlobalAreasForPresets();
    const summary =
      safePresetSummary(state.currentSearchUrl, includeAreas, excludeAreas) || '常用筛选';
    const name = els.presetNameInput.value.trim() || summary;
    const targetKey = safePresetKey(state.currentSearchUrl, includeAreas, excludeAreas);
    if (!targetKey) return;

    const nextPresets = state.presets.map((item) => ({ ...item }));
    const existingIndex = nextPresets.findIndex(
      (item) => safePresetKey(item.url, item.includeAreas, item.excludeAreas) === targetKey
    );
    const isUpdate = existingIndex >= 0;
    const entry = {
      name,
      url: state.currentSearchUrl,
      includeAreas,
      excludeAreas,
    };

    if (isUpdate) {
      nextPresets[existingIndex] = entry;
    } else {
      nextPresets.unshift(entry);
    }

    try {
      await chrome.storage.local.set({ presets: nextPresets });
      state.presets = nextPresets;
      state.presetNameDirty = false;
      els.presetNameInput.value = name;
      renderCurrentSearch();
      renderPresets();
      showToast(isUpdate ? `已更新「${name}」` : `已保存「${name}」`);
    } catch {
      showToast('保存常用筛选失败', true);
    }
  }

  async function deletePreset(targetKey, name) {
    const nextPresets = state.presets.filter(
      (item) => safePresetKey(item.url, item.includeAreas, item.excludeAreas) !== targetKey
    );
    try {
      await chrome.storage.local.set({ presets: nextPresets });
      state.presets = nextPresets;
      if (targetKey && targetKey === getCurrentPresetKey()) {
        state.presetNameDirty = false;
      }
      renderCurrentSearch();
      renderPresets();
      showToast(`已删除「${name}」`);
    } catch {
      showToast('删除常用筛选失败', true);
    }
  }

  async function handleHideSeenChange() {
    const nextValue = Boolean(els.hideSeenToggle.checked);
    state.hideSeen = nextValue;
    try {
      await chrome.storage.local.set({ hideSeen: nextValue });
      renderStats();
      showToast(nextValue ? '已开启隐藏已看岗位' : '已关闭隐藏，可查看已看岗位');
      scheduleStatsRefresh();
    } catch {
      state.hideSeen = !nextValue;
      els.hideSeenToggle.checked = state.hideSeen;
      showToast('保存隐藏设置失败', true);
    }
  }

  function openClearConfirm() {
    if (state.seenCount === 0) return;
    closeClearManualHiddenConfirm();
    els.clearConfirmText.textContent = `确认清空 ${state.seenCount} 条已看记录？不影响手动隐藏、常用筛选、Tab 筛选与排除词。`;
    els.clearConfirm.hidden = false;
  }

  function closeClearConfirm() {
    els.clearConfirm.hidden = true;
  }

  async function handleConfirmClearSeen() {
    try {
      const all = await chrome.storage.local.get(null);
      const seenKeys = Object.keys(all).filter((key) => key.startsWith(SEEN_PREFIX));
      if (seenKeys.length > 0) {
        await chrome.storage.local.remove(seenKeys);
      }
      state.seenCount = 0;
      closeClearConfirm();
      renderSeenSection();
      showToast(seenKeys.length > 0 ? `已清空 ${seenKeys.length} 条已看记录` : '当前没有已看记录');
      scheduleStatsRefresh();
    } catch {
      showToast('清空已看记录失败', true);
    }
  }

  async function handleToggleManualHidden() {
    if (state.manualHiddenCount === 0 && !state.showManualHidden) return;
    const nextValue = !state.showManualHidden;
    state.showManualHidden = nextValue;
    renderManualHiddenSection();
    try {
      await chrome.storage.local.set({ showManualHidden: nextValue });
      showToast(
        nextValue
          ? '已在页面临时显示手动隐藏岗位，可点「恢复」'
          : '已重新隐藏手动隐藏的岗位'
      );
      scheduleStatsRefresh();
    } catch {
      state.showManualHidden = !nextValue;
      renderManualHiddenSection();
      showToast('切换手动隐藏显示失败', true);
    }
  }

  function openClearManualHiddenConfirm() {
    if (state.manualHiddenCount === 0) return;
    closeClearConfirm();
    els.clearManualHiddenConfirmText.textContent = `确认清空 ${state.manualHiddenCount} 条手动隐藏记录？不影响已看记录、常用筛选、Tab 筛选与排除词。`;
    els.clearManualHiddenConfirm.hidden = false;
  }

  function closeClearManualHiddenConfirm() {
    els.clearManualHiddenConfirm.hidden = true;
  }

  async function handleConfirmClearManualHidden() {
    try {
      const all = await chrome.storage.local.get(null);
      const hiddenKeys = Object.keys(all).filter((key) => key.startsWith(HIDDEN_PREFIX));
      if (hiddenKeys.length > 0) {
        await chrome.storage.local.remove(hiddenKeys);
      }
      await chrome.storage.local.set({ showManualHidden: false });
      state.manualHiddenRecords = [];
      state.manualHiddenCount = 0;
      state.showManualHidden = false;
      closeClearManualHiddenConfirm();
      renderManualHiddenSection();
      renderStats();
      if (state.hiddenListOpen) {
        renderHiddenListPanel();
      }
      showToast(
        hiddenKeys.length > 0 ? `已清空 ${hiddenKeys.length} 条手动隐藏记录` : '当前没有手动隐藏记录'
      );
      scheduleStatsRefresh();
    } catch {
      showToast('清空手动隐藏记录失败', true);
    }
  }

  async function restoreHiddenJob(id, reason) {
    const jobId = typeof id === 'string' ? id.trim() : '';
    if (!jobId) return;

    const keysToRemove =
      reason === 'seen'
        ? [`${SEEN_PREFIX}${jobId}`]
        : [`${HIDDEN_PREFIX}${jobId}`, `${SEEN_PREFIX}${jobId}`];

    try {
      await chrome.storage.local.remove(keysToRemove);
      if (reason !== 'seen') {
        state.manualHiddenRecords = state.manualHiddenRecords.filter((item) => item.id !== jobId);
        state.manualHiddenCount = state.manualHiddenRecords.length;
      }
      state.pageHiddenJobs = state.pageHiddenJobs.filter((item) => {
        if (item.id !== jobId) return true;
        if (reason === 'seen') return item.reason !== 'seen';
        return item.reason !== 'manualHidden' && item.reason !== 'seen';
      });
      renderManualHiddenSection();
      renderStats();
      if (state.hiddenListOpen) {
        renderHiddenListPanel();
      }
      showToast('已恢复该岗位');
      scheduleStatsRefresh();
    } catch {
      showToast('恢复岗位失败', true);
    }
  }

  async function unblockCompanyFromList(company) {
    const normalized = safeNormalizeCompanyName(company);
    if (!normalized) return;
    const removed = await removeBlockedCompany(normalized);
    if (!removed) return;

    const targetKey = normalized.toLowerCase();
    state.pageHiddenJobs = state.pageHiddenJobs.filter(
      (item) =>
        !(
          item.reason === 'companyBlocked' &&
          safeNormalizeCompanyName(item.company).toLowerCase() === targetKey
        )
    );
    renderHiddenListControls();
    if (state.hiddenListOpen) {
      renderHiddenListPanel();
    }
  }

  function handleToggleHiddenList() {
    if (state.hiddenListOpen) {
      setHiddenListOpen(false);
      return;
    }
    const initialTab = state.pageHiddenJobs.length > 0 ? 'page' : 'manual';
    setHiddenListOpen(true, initialTab);
  }

  function handleOpenManualList() {
    if (state.manualHiddenCount === 0) return;
    if (state.hiddenListOpen && state.hiddenListTab === 'manual') {
      setHiddenListOpen(false);
      return;
    }
    setHiddenListOpen(true, 'manual');
  }

  function selectTabScope(scopeKey) {
    const nextKey = scopeKey || GLOBAL_SCOPE_KEY;
    if (nextKey === state.selectedScopeKey) return;
    state.selectedScopeKey = nextKey;
    state.scopeManuallySelected = true;
    state.tabFilterDirty = false;
    renderTabFilterSection(true);
  }

  async function handleSaveTabFilter(event) {
    event.preventDefault();
    const scopeKey = state.selectedScopeKey || GLOBAL_SCOPE_KEY;
    const label = getScopeLabel(scopeKey);
    const form = readRawFormValues();

    const cfg = safeNormalizeTabFilter({
      label,
      includeAreas: form.includeAreas,
      excludeAreas: form.excludeAreas,
      minSalary: form.minSalary,
      maxSalary: form.maxSalary,
      experiences: form.experiences,
      degrees: form.degrees,
      minActivity: form.minActivity,
      includeKeywords: form.includeKeywords,
    });
    if (!cfg.label && label) {
      cfg.label = label;
    }

    const activeDims = safeCountActiveFilterDimensions(cfg);
    const nextTabFilters = { ...state.tabFilters };
    if (activeDims === 0) {
      delete nextTabFilters[scopeKey];
    } else {
      nextTabFilters[scopeKey] = cfg;
    }

    const payload = { tabFilters: nextTabFilters };
    if (scopeKey === GLOBAL_SCOPE_KEY) {
      payload.includeAreas = activeDims === 0 ? '' : cfg.includeAreas;
      payload.excludeAreas = activeDims === 0 ? '' : cfg.excludeAreas;
    }

    try {
      await chrome.storage.local.set(payload);
      state.tabFilters = nextTabFilters;
      if (scopeKey === GLOBAL_SCOPE_KEY) {
        state.includeAreas = payload.includeAreas;
        state.excludeAreas = payload.excludeAreas;
      }
      state.tabFilterDirty = false;
      renderTabFilterSection(true);
      renderCurrentSearch();
      renderPresets();
      renderStats();
      showToast(
        activeDims > 0 ? `已保存「${label}」的筛选并生效` : `已清空「${label}」的筛选`
      );
      scheduleStatsRefresh();
    } catch {
      showToast('保存 Tab 筛选失败', true);
    }
  }

  async function handleClearTabFilter() {
    const scopeKey = state.selectedScopeKey || GLOBAL_SCOPE_KEY;
    const label = getScopeLabel(scopeKey);
    const nextTabFilters = { ...state.tabFilters };
    delete nextTabFilters[scopeKey];

    const payload = { tabFilters: nextTabFilters };
    if (scopeKey === GLOBAL_SCOPE_KEY) {
      payload.includeAreas = '';
      payload.excludeAreas = '';
    }

    try {
      await chrome.storage.local.set(payload);
      state.tabFilters = nextTabFilters;
      if (scopeKey === GLOBAL_SCOPE_KEY) {
        state.includeAreas = '';
        state.excludeAreas = '';
      }
      state.tabFilterDirty = false;
      renderTabFilterSection(true);
      renderCurrentSearch();
      renderPresets();
      renderStats();
      showToast(`已清空「${label}」的筛选`);
      scheduleStatsRefresh();
    } catch {
      showToast('清空 Tab 筛选失败', true);
    }
  }

  async function handleSaveExclude(event) {
    event.preventDefault();
    const nextExclude = els.excludeInput.value.trim();
    try {
      await chrome.storage.local.set({ exclude: nextExclude });
      state.exclude = nextExclude;
      state.excludeDirty = false;
      renderExcludeSection(true);
      const count = safeParseTerms(nextExclude).length;
      showToast(count > 0 ? `已保存 ${count} 个排除词并生效` : '已清空排除词');
      scheduleStatsRefresh();
    } catch {
      showToast('保存排除词失败', true);
    }
  }

  async function handleSaveHighlight(event) {
    event.preventDefault();
    const nextRules = buildHighlightRulesPayload(
      els.hlPositiveInput.value,
      els.hlNegativeInput.value
    );
    try {
      await chrome.storage.local.set({ highlightRules: nextRules });
      state.highlightRules = nextRules;
      state.highlightDirty = false;
      renderHighlightSection(true);
      const total =
        extractTermArray(nextRules.positive).length + extractTermArray(nextRules.negative).length;
      showToast(total > 0 ? '已保存 JD 高亮词并生效' : '已清空 JD 高亮词');
    } catch {
      showToast('保存 JD 高亮词失败', true);
    }
  }

  async function handleResetHighlight() {
    const defaults = getDefaultHighlightRules();
    try {
      await chrome.storage.local.set({ highlightRules: defaults });
      state.highlightRules = defaults;
      state.highlightDirty = false;
      renderHighlightSection(true);
      showToast('已恢复默认 JD 高亮词');
    } catch {
      showToast('恢复默认高亮词失败', true);
    }
  }

  async function handleAddBlockedCompany(event) {
    event.preventDefault();
    const normalized = safeNormalizeCompanyName(els.addBlockedCompanyInput.value);
    if (!normalized) {
      els.addBlockedCompanyInput.focus();
      showToast('请输入公司全称', true);
      return;
    }

    const exists = state.blockedCompanies.some(
      (item) => item.toLowerCase() === normalized.toLowerCase()
    );
    if (exists) {
      els.addBlockedCompanyInput.select();
      showToast(`「${normalized}」已在拉黑名单中`);
      return;
    }

    const nextList = [normalized, ...state.blockedCompanies];
    try {
      await chrome.storage.local.set({ blockedCompanies: nextList });
      state.blockedCompanies = nextList;
      els.addBlockedCompanyInput.value = '';
      renderBlockedCompaniesSection();
      renderStats();
      showToast(`已拉黑「${normalized}」`);
      scheduleStatsRefresh();
    } catch {
      showToast('拉黑公司失败', true);
    }
  }

  async function removeBlockedCompany(company) {
    const targetKey = safeNormalizeCompanyName(company).toLowerCase();
    const nextList = state.blockedCompanies.filter(
      (item) => item.toLowerCase() !== targetKey
    );
    try {
      await chrome.storage.local.set({ blockedCompanies: nextList });
      state.blockedCompanies = nextList;
      renderBlockedCompaniesSection();
      renderStats();
      showToast(`已解除拉黑「${company}」`);
      scheduleStatsRefresh();
      return true;
    } catch {
      showToast('解除拉黑失败', true);
      return false;
    }
  }

  function openClearBlockedConfirm() {
    if (state.blockedCompanies.length === 0) return;
    els.clearBlockedConfirmText.textContent = `确认清空 ${state.blockedCompanies.length} 家已拉黑公司？`;
    els.clearBlockedConfirm.hidden = false;
  }

  function closeClearBlockedConfirm() {
    els.clearBlockedConfirm.hidden = true;
  }

  async function handleConfirmClearBlocked() {
    const prevCount = state.blockedCompanies.length;
    try {
      await chrome.storage.local.set({ blockedCompanies: [] });
      state.blockedCompanies = [];
      closeClearBlockedConfirm();
      renderBlockedCompaniesSection();
      renderStats();
      showToast(prevCount > 0 ? `已清空 ${prevCount} 家已拉黑公司` : '当前没有拉黑公司');
      scheduleStatsRefresh();
    } catch {
      showToast('清空拉黑名单失败', true);
    }
  }

  async function handleCopyTemplate(text) {
    const content = typeof text === 'string' ? text.trim() : '';
    if (!content) {
      showToast('模板内容为空', true);
      return;
    }
    try {
      await navigator.clipboard.writeText(content);
      showToast('已复制开场白到剪贴板');
    } catch {
      showToast('复制失败，请手动复制', true);
    }
  }

  function handleAddTemplate() {
    const newTpl = {
      id: createTemplateId(),
      name: `自定义模板 ${state.templateDrafts.length + 1}`,
      text: '',
    };
    state.templateDrafts.push(newTpl);
    renderTemplatesList();
    const newCard = els.templatesList.lastElementChild;
    if (newCard) {
      newCard.scrollIntoView({ block: 'nearest' });
      const nameInput = newCard.querySelector('.tpl-name-input');
      if (nameInput) {
        nameInput.focus();
        nameInput.select();
      }
    }
  }

  async function handleSaveTemplates() {
    const hasEmptyText = state.templateDrafts.some((item) => !item.text.trim());
    if (hasEmptyText) {
      showToast('请先填写空白模板的内容，或将其删除', true);
      return;
    }

    const prepared = state.templateDrafts.map((item, idx) => ({
      id: item.id || createTemplateId(),
      name: item.name.trim() || `模板 ${idx + 1}`,
      text: item.text.trim(),
    }));
    const normalized = safeNormalizeGreetingTemplates(prepared);

    try {
      await chrome.storage.local.set({ greetingTemplates: normalized });
      state.greetingTemplates = normalized;
      state.templateDrafts = cloneTemplates(normalized);
      state.templatesDirty = false;
      renderTemplatesList();
      showToast(
        normalized.length > 0 ? `已保存 ${normalized.length} 条开场白模板` : '已清空开场白模板'
      );
    } catch {
      showToast('保存开场白模板失败', true);
    }
  }

  async function handleResetTemplates() {
    const defaults = getDefaultGreetingTemplates();
    try {
      await chrome.storage.local.set({ greetingTemplates: defaults });
      state.greetingTemplates = defaults;
      state.templateDrafts = cloneTemplates(defaults);
      state.templatesDirty = false;
      renderTemplatesList();
      showToast('已恢复默认开场白模板');
    } catch {
      showToast('恢复默认模板失败', true);
    }
  }

  function handleTabFilterInput() {
    renderTabFilterStatus();
    renderTabScopeNote();
  }

  function bindEvents() {
    if (els.openResumePanelBtn) {
      els.openResumePanelBtn.addEventListener('click', handleOpenResumePanel);
    }
    if (els.resumeQuickOpenBtn) {
      els.resumeQuickOpenBtn.addEventListener('click', handleOpenResumePanel);
    }
    if (els.openDashboardBtn) {
      els.openDashboardBtn.addEventListener('click', handleOpenDashboard);
    }
    if (els.vaultStatusAction) {
      els.vaultStatusAction.addEventListener('click', handleVaultStatusAction);
    }
    if (els.vaultGateBtn) {
      els.vaultGateBtn.addEventListener('click', openVaultDashboard);
    }

    for (const key of TAB_KEYS) {
      const btn = els.tabBtns[key];
      if (!btn) continue;
      btn.addEventListener('click', () => {
        selectPopupTab(key, true);
      });
      btn.addEventListener('keydown', (event) => {
        const idx = TAB_KEYS.indexOf(key);
        let nextIdx = -1;
        if (event.key === 'ArrowRight') nextIdx = (idx + 1) % TAB_KEYS.length;
        if (event.key === 'ArrowLeft') nextIdx = (idx - 1 + TAB_KEYS.length) % TAB_KEYS.length;
        if (event.key === 'Home') nextIdx = 0;
        if (event.key === 'End') nextIdx = TAB_KEYS.length - 1;
        if (nextIdx >= 0) {
          event.preventDefault();
          const nextKey = TAB_KEYS[nextIdx];
          selectPopupTab(nextKey, true);
          els.tabBtns[nextKey]?.focus();
        }
      });
    }

    els.savePresetForm.addEventListener('submit', handleSavePreset);
    els.presetNameInput.addEventListener('input', () => {
      state.presetNameDirty = true;
    });

    els.openBossBtn.addEventListener('click', () => {
      const targetUrl = els.openBossBtn.dataset.url || DEFAULT_BOSS_SEARCH_URL;
      openTab(targetUrl);
    });

    els.hideSeenToggle.addEventListener('change', handleHideSeenChange);
    els.clearSeenBtn.addEventListener('click', openClearConfirm);
    els.clearConfirmNo.addEventListener('click', closeClearConfirm);
    els.clearConfirmYes.addEventListener('click', handleConfirmClearSeen);
    els.toggleHiddenListBtn.addEventListener('click', handleToggleHiddenList);
    if (els.manualHiddenLink) {
      els.manualHiddenLink.addEventListener('click', handleOpenManualList);
    }
    els.hiddenListTabPage.addEventListener('click', () => selectHiddenListTab('page'));
    els.hiddenListTabManual.addEventListener('click', () => selectHiddenListTab('manual'));
    els.closeHiddenListBtn.addEventListener('click', () => setHiddenListOpen(false));
    els.toggleManualHiddenBtn.addEventListener('click', handleToggleManualHidden);
    els.clearManualHiddenBtn.addEventListener('click', openClearManualHiddenConfirm);
    els.clearManualHiddenConfirmNo.addEventListener('click', closeClearManualHiddenConfirm);
    els.clearManualHiddenConfirmYes.addEventListener('click', handleConfirmClearManualHidden);

    const presetsSummary = els.presetsAccordion?.querySelector('summary');
    if (presetsSummary) {
      presetsSummary.addEventListener('click', () => {
        state.presetsAccordionUserToggled = true;
      });
    }

    els.tabFilterForm.addEventListener('submit', handleSaveTabFilter);
    els.includeAreasInput.addEventListener('input', handleTabFilterInput);
    els.excludeAreasInput.addEventListener('input', handleTabFilterInput);
    els.minSalaryInput.addEventListener('input', handleTabFilterInput);
    els.maxSalaryInput.addEventListener('input', handleTabFilterInput);
    els.includeKeywordsInput.addEventListener('input', handleTabFilterInput);
    els.clearTabFilterBtn.addEventListener('click', handleClearTabFilter);

    els.excludeForm.addEventListener('submit', handleSaveExclude);
    els.excludeInput.addEventListener('input', renderExcludeStatus);
    els.excludeInput.addEventListener('keydown', (event) => {
      if ((event.metaKey || event.ctrlKey) && event.key === 'Enter') {
        handleSaveExclude(event);
      }
    });

    els.highlightForm.addEventListener('submit', handleSaveHighlight);
    els.hlPositiveInput.addEventListener('input', renderHighlightStatus);
    els.hlNegativeInput.addEventListener('input', renderHighlightStatus);
    const handleHighlightKeydown = (event) => {
      if ((event.metaKey || event.ctrlKey) && event.key === 'Enter') {
        handleSaveHighlight(event);
      }
    };
    els.hlPositiveInput.addEventListener('keydown', handleHighlightKeydown);
    els.hlNegativeInput.addEventListener('keydown', handleHighlightKeydown);
    els.resetHighlightBtn.addEventListener('click', handleResetHighlight);

    els.addBlockedCompanyForm.addEventListener('submit', handleAddBlockedCompany);
    els.clearBlockedCompaniesBtn.addEventListener('click', openClearBlockedConfirm);
    els.clearBlockedConfirmNo.addEventListener('click', closeClearBlockedConfirm);
    els.clearBlockedConfirmYes.addEventListener('click', handleConfirmClearBlocked);

    els.addTemplateBtn.addEventListener('click', handleAddTemplate);
    els.resetTemplatesBtn.addEventListener('click', handleResetTemplates);
    els.saveTemplatesBtn.addEventListener('click', handleSaveTemplates);

    if (chrome.storage && chrome.storage.onChanged) {
      chrome.storage.onChanged.addListener((changes, area) => {
        if (area !== 'local') return;

        let statsMayChange = false;
        let tabFiltersChanged = false;
        let legacyAreasChanged = false;
        let seenDelta = 0;
        let trackedJobDelta = 0;
        let manualHiddenChanged = false;

        for (const [key, change] of Object.entries(changes)) {
          if (key.startsWith(SEEN_PREFIX)) {
            const hadOld = change.oldValue !== undefined;
            const hasNew = change.newValue !== undefined;
            if (!hadOld && hasNew) seenDelta += 1;
            if (hadOld && !hasNew) seenDelta -= 1;
            statsMayChange = true;
          } else if (key.startsWith(JOB_PREFIX)) {
            const hadOld = change.oldValue !== undefined;
            const hasNew = change.newValue !== undefined;
            if (!hadOld && hasNew) trackedJobDelta += 1;
            if (hadOld && !hasNew) trackedJobDelta -= 1;
          } else if (key.startsWith(HIDDEN_PREFIX)) {
            const id = key.slice(HIDDEN_PREFIX.length);
            state.manualHiddenRecords = state.manualHiddenRecords.filter((item) => item.id !== id);
            if (change.newValue !== undefined) {
              const record = parseManualHiddenRecord(id, change.newValue);
              if (record) {
                state.manualHiddenRecords.push(record);
              }
            }
            manualHiddenChanged = true;
            statsMayChange = true;
          }
        }

        if (seenDelta !== 0) {
          state.seenCount = Math.max(0, state.seenCount + seenDelta);
          renderSeenSection();
        }

        if (trackedJobDelta !== 0) {
          state.trackedJobCount = Math.max(0, state.trackedJobCount + trackedJobDelta);
          renderDashboardBadge();
        }

        if (manualHiddenChanged) {
          sortManualHiddenRecords(state.manualHiddenRecords);
          state.manualHiddenCount = state.manualHiddenRecords.length;
          renderManualHiddenSection();
          renderStats();
          if (state.hiddenListOpen) {
            renderHiddenListPanel();
          }
        }

        if (changes.presets) {
          state.presets = normalizePresets(changes.presets.newValue);
          renderCurrentSearch();
          renderPresets();
        }

        if (changes.hideSeen) {
          state.hideSeen = changes.hideSeen.newValue !== false;
          renderSeenSection();
          statsMayChange = true;
        }

        if (changes.showManualHidden) {
          state.showManualHidden = changes.showManualHidden.newValue === true;
          renderManualHiddenSection();
          statsMayChange = true;
        }

        if (changes.includeAreas) {
          state.includeAreas =
            typeof changes.includeAreas.newValue === 'string'
              ? changes.includeAreas.newValue
              : '';
          legacyAreasChanged = true;
          statsMayChange = true;
        }

        if (changes.excludeAreas) {
          state.excludeAreas =
            typeof changes.excludeAreas.newValue === 'string'
              ? changes.excludeAreas.newValue
              : '';
          legacyAreasChanged = true;
          statsMayChange = true;
        }

        if (changes.tabFilters) {
          state.tabFilters = normalizeTabFiltersMap(
            changes.tabFilters.newValue,
            state.includeAreas,
            state.excludeAreas
          );
          tabFiltersChanged = true;
          statsMayChange = true;
        } else if (legacyAreasChanged) {
          const nextTabFilters = { ...state.tabFilters };
          const existingGlobal = nextTabFilters[GLOBAL_SCOPE_KEY];
          if (existingGlobal) {
            const updatedGlobal = safeNormalizeTabFilter({
              ...existingGlobal,
              label: existingGlobal.label || GLOBAL_SCOPE_LABEL,
              includeAreas: state.includeAreas,
              excludeAreas: state.excludeAreas,
            });
            if (safeCountActiveFilterDimensions(updatedGlobal) === 0) {
              delete nextTabFilters[GLOBAL_SCOPE_KEY];
            } else {
              nextTabFilters[GLOBAL_SCOPE_KEY] = updatedGlobal;
            }
          } else if (state.includeAreas.trim() || state.excludeAreas.trim()) {
            const fallbackGlobal = safeNormalizeTabFilter({
              label: GLOBAL_SCOPE_LABEL,
              includeAreas: state.includeAreas,
              excludeAreas: state.excludeAreas,
            });
            if (safeCountActiveFilterDimensions(fallbackGlobal) > 0) {
              nextTabFilters[GLOBAL_SCOPE_KEY] = fallbackGlobal;
            }
          }
          state.tabFilters = nextTabFilters;
          tabFiltersChanged = true;
        }

        if (tabFiltersChanged) {
          renderTabFilterSection(false);
          renderCurrentSearch();
          renderPresets();
          renderStats();
        }

        if (changes.exclude) {
          const nextExclude =
            typeof changes.exclude.newValue === 'string' ? changes.exclude.newValue : '';
          state.exclude = nextExclude;
          renderExcludeSection(false);
          statsMayChange = true;
        }

        if (changes.highlightRules) {
          state.highlightRules = safeNormalizeHighlightRules(changes.highlightRules.newValue);
          renderHighlightSection(false);
        }

        if (changes.blockedCompanies) {
          state.blockedCompanies = normalizeBlockedCompanies(changes.blockedCompanies.newValue);
          renderBlockedCompaniesSection();
          renderStats();
          statsMayChange = true;
        }

        if (changes.greetingTemplates) {
          state.greetingTemplates = safeNormalizeGreetingTemplates(
            changes.greetingTemplates.newValue
          );
          renderTemplatesSection(false);
        }

        if (changes[VAULT_META_KEY]) {
          renderVaultStatus(changes[VAULT_META_KEY].newValue);
        }

        if (statsMayChange) {
          scheduleStatsRefresh(180);
        }
      });
    }
  }

  async function init() {
    initChips();
    bindEvents();
    await Promise.all([loadStorageState(), loadActiveTab(), loadVaultStatus()]);
    selectPopupTab(state.pageKind === 'chat' ? 'chat' : 'filter', false);
    renderHeaderPill();
    renderDashboardBadge();
    renderSeenSection();
    renderManualHiddenSection();
    renderTabFilterSection(true);
    renderCurrentSearch();
    renderPresets();
    renderExcludeSection(true);
    renderHighlightSection(true);
    renderBlockedCompaniesSection();
    renderTemplatesSection(true);
    await refreshTabStats();
  }

  init();
})();
