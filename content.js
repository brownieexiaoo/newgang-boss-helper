(() => {
  'use strict';

  if (location.hostname !== 'www.zhipin.com') return;

  const {
    jobId, searchUrl, summary, excluded, presetKey, presetSummary, pageKind, parseTerms,
    resolveTabFilter, countActiveFilterDimensions, parseSalaryRange, decodeSalaryText, cardFilterReason,
    parseActivityRank, isLowActivity, normalizeCompanyName, isCompanyBlocked, normalizeHighlightRules,
  } = globalThis.JobCore;
  const local = chrome.storage.local;
  const VAULT_META_KEY = globalThis.JobCore?.VAULT_META_KEY || 'newgang:vaultMeta';
  const isVaultReady = meta => typeof globalThis.JobCore?.isVaultReady === 'function'
    ? globalThis.JobCore.isVaultReady(meta)
    : Boolean(meta && meta.permissionState === 'granted' && String(meta.dirName || '').trim());
  const routes = new Set(['/web/geek/jobs', '/web/geek/job-recommend', '/web/geek/job']);
  const cardSelector = 'li.job-card-box, .job-card-wrap, .job-card-wrapper, li.job-card-item';
  const linkSelector = 'a[href*="/job_detail/"]';
  const detailSelector = '.job-detail, .job-detail-panel, .job-detail-pane, .job-detail-container, .job-detail-wrapper, .job-detail-box, .job-detail-section, .job-detail-content, .job-detail-body';
  const detailTextSelector = '.job-sec-text, .job-detail-section .desc, .job-detail-body .desc, .job-detail-box .job-sec-text, .job-detail-content .desc, .job-detail-box p.desc';
  const detailMutationSelector = `${detailSelector}, ${detailTextSelector}`;
  const cardOrDetailSelector = `${cardSelector}, ${detailMutationSelector}`;
  const listSelector = `.job-list, .job-list-box, .job-list-container, .job-list-wrapper, :is(ul, ol, [role="list"]):has(:is(${cardSelector}), ${linkSelector})`;
  const boundarySelector = `${detailSelector}, ${listSelector}`;
  const nameSelector = '.job-name, .job-card-name, .job-card-job-name, .job-title:not(:has(*))';
  const companySelector = '.company-name, .job-card-company-name, .company-text h3';
  const areaSelector = '.company-location, .job-area, .job-card-location, .job-area-wrapper, .location-address';
  const salarySelector = '.job-salary, .salary, .job-card-salary, .job-info .red, .job-card-header .red';
  const tagSelector = '.tag-list li, .job-tag-list span, .job-card-tags span, .job-info .tag-list span, .job-card-body .tag-list li';
  const activitySelector = '.boss-active-time, .boss-online-tag, [class*="active-time"], [class*="online-tag"]';
  const activityFallbackSelector = `${tagSelector}, span, div, em`;
  const cardTextSelector = `${nameSelector}, ${companySelector}, ${areaSelector}, ${salarySelector}, ${activitySelector}, ${activityFallbackSelector}`;
  const actionSelector = [
    'button', 'input', 'select', 'textarea', 'label', '[contenteditable]',
    '[role="button"]', '[role="menuitem"]', '[role="checkbox"]',
    '.job-card-actions', '.job-card-operate', '.job-card-operation', '.job-card-btn', '.job-card-menu',
    '.btn-chat', '.btn-greet', '.start-chat', '.job-chat', '.btn-collect', '.collect-btn',
    '.job-collect', '.job-card-collect', '.icon-collect', '.icon-star', '.favorite-btn',
    '[title*="沟通"]', '[title*="收藏"]', '[title*="不感兴趣"]',
    '[aria-label*="沟通"]', '[aria-label*="收藏"]', '[aria-label*="不感兴趣"]',
  ].join(', ');
  const uiSelector = '[data-boss-job-helper-ui]';
  const activitySkipSelector = `${nameSelector}, ${companySelector}, ${areaSelector}, ${salarySelector}, ${detailTextSelector}, ${uiSelector}`;
  const markSelector = "mark[data-boss-job-helper-ui='mark']";
  const highlightSkipSelector = `script, style, textarea, input, ${uiSelector}`;
  const tabItemSelector = '.expect-item, .job-tab, .recommend-tab, .recommend-item, [class*="expect-item"], [class*="job-tab-item"], [class*="recommend-tab"], .tab-bar .tab-item';
  const tabBoundarySelector = `${cardSelector}, ${detailSelector}, ${uiSelector}`;
  const activeTabClass = /(?:^|[\W_])(?:active|selected|cur|current|checked|on)(?=$|[\W_])/i;
  const hiddenAttribute = 'data-boss-job-helper-hidden';
  const settingKeys = ['hideSeen', 'showManualHidden', 'exclude', 'includeAreas', 'excludeAreas', 'presets', 'tabFilters', 'highlightRules', 'blockedCompanies'];
  const settings = {};
  const emptyStats = { total: 0, hidden: 0, seen: 0, manualHidden: 0, duplicates: 0, companyBlocked: 0, areaFiltered: 0, tabFiltered: 0, excluded: 0 };
  const hiddenReasonLabels = {
    manualHidden: '手动隐藏', companyBlocked: '拉黑公司', area: '区域不符', salary: '薪资不符',
    experience: '经验不符', degree: '学历不符', activity: '活跃度不符', keyword: '缺少关键词',
    excluded: '命中排除词', seen: '已看', duplicate: '重复',
  };
  const hiddenJobFilters = {
    all: '全部', manualHidden: hiddenReasonLabels.manualHidden, filtered: '筛选过滤',
    companyBlocked: hiddenReasonLabels.companyBlocked, seen: hiddenReasonLabels.seen,
    duplicate: hiddenReasonLabels.duplicate,
  };
  const loading = Symbol('loading');
  const history = new Map();
  const writes = new Map();
  const hiddenHistory = new Map();
  const hiddenWrites = new Map();

  let vaultReady = false;
  let vaultMetaChanged = false;
  let vaultVersion = 0;
  let cards = new Map();
  let stats = emptyStats;
  let hiddenJobs = [];
  let opened = null;
  let route = null;
  let lastLocation;
  let currentTab;
  let salaryReadable = true;
  let frame = 0;
  let sheet;
  let toast;
  let toastTimer;
  let quickBar;
  let hiddenDrawer;
  let hiddenJobFilter = 'all';
  let settingsLoaded;
  let savingPreset = false;
  let companyBlockWrite = Promise.resolve();
  let detailHighlight;
  let jdBanner;

  function tabLabel(element) {
    return (element.getAttribute('title') || element.getAttribute('aria-label') || element.textContent)
      .replace(/\s+/g, ' ').trim();
  }

  function visibleTabItem(element, topOnly = false) {
    const { width, height, top } = element.getBoundingClientRect();
    return width > 0 && height > 0 && (!topOnly || (top >= 0 && top < 260)) &&
      getComputedStyle(element).visibility === 'visible';
  }

  function structuralTabs() {
    if (!document.body) return [];
    const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_ELEMENT, element => {
      if (element.matches(tabBoundarySelector)) return NodeFilter.FILTER_REJECT;
      return element.textContent.trim() === '推荐' ? NodeFilter.FILTER_ACCEPT : NodeFilter.FILTER_SKIP;
    });
    for (let element = walker.nextNode(); element; element = walker.nextNode()) {
      if (!visibleTabItem(element, true)) continue;
      const parent = element.parentElement;
      const bar = parent.children.length === 1 ? parent.parentElement : parent;
      const items = Array.from(bar.children).filter(item => {
        if (!item.matches('a, button, li, span, div') || item.matches(tabBoundarySelector)) return false;
        const text = item.textContent.trim();
        return text && text.length <= 40 && !/^[\p{P}\p{S}\s]+$/u.test(text) && visibleTabItem(item);
      });
      if (items.length >= 2) return items;
    }
    return [];
  }

  function isAccentColor(color) {
    const match = /^rgba?\((\d+), (\d+), (\d+)(?:, ([\d.]+))?\)$/.exec(color);
    if (!match) return false;
    const [, r, g, b, alpha = 1] = match;
    return (Math.max(r, g, b) - Math.min(r, g, b)) * alpha >= 24;
  }

  function highlightedTab(items) {
    if (items.length < 2) return undefined;
    const styles = items.map(item => getComputedStyle(item));
    for (const property of ['color', 'backgroundColor']) {
      const counts = new Map();
      for (const style of styles) {
        const color = style[property];
        counts.set(color, (counts.get(color) || 0) + 1);
      }
      if (counts.size !== 2) continue;
      if (items.length === 2) {
        // Two tabs have no majority color. Prefer a distinctive accent over a neutral.
        const first = isAccentColor(styles[0][property]);
        const second = isAccentColor(styles[1][property]);
        if (first !== second) return items[first ? 0 : 1];
      } else {
        const index = styles.findIndex(style => counts.get(style[property]) === 1);
        if (index >= 0) return items[index];
      }
    }
    return undefined;
  }

  function tabExpectId(element, params) {
    const dataId = element.dataset?.expectId || element.dataset?.id || element.getAttribute('data-expect-id');
    if (dataId) return dataId;
    const href = element.getAttribute('href') || element.querySelector('a[href]')?.getAttribute('href');
    if (href) {
      try {
        const { searchParams } = new URL(href, location.href);
        const id = searchParams.get('expectId') || searchParams.get('expect');
        if (id) return id;
      } catch {
        // An invalid tab link cannot supply an expectation ID.
      }
    }
    return params.get('expectId');
  }

  function detectActiveTab() {
    const { href, pathname, search } = location;
    const params = new URLSearchParams(search);
    if (routes.has(pathname.replace(/\/$/, ''))) {
      let items = Array.from(document.querySelectorAll(tabItemSelector)).filter(
        item => !item.closest(tabBoundarySelector) && visibleTabItem(item),
      );
      if (items.length < 2) {
        const structural = structuralTabs();
        if (structural.length) items = structural;
      }
      const active = items.find(item => item.matches('[aria-selected="true"], [aria-current="page"]')) ||
        items.find(item => activeTabClass.test(item.getAttribute('class') || '')) ||
        highlightedTab(items);
      if (active) {
        const label = tabLabel(active);
        if (label === '推荐') return { key: 'tab:recommend', label, source: 'dom' };
        const labels = items.map(tabLabel);
        const index = labels.slice(0, items.indexOf(active)).filter(text => text !== '推荐').length + 1;
        const expectId = tabExpectId(active, params);
        if (expectId) return { key: `tab:expect:${expectId}`, label: label || `期望 ${index}`, source: 'dom' };
        if (labels.filter(text => text === label).length > 1) {
          return { key: `tab:idx:${index}:${label}`, label: `${label} #${index}`, source: 'dom' };
        }
        return { key: `tab:label:${label}`, label, source: 'dom' };
      }
    }
    const expectId = params.get('expectId');
    if (expectId) return { key: `tab:expect:${expectId}`, label: `期望 ${expectId}`, source: 'url' };
    const kind = pageKind(href);
    if (kind === 'recommend') return { key: 'tab:recommend', label: '推荐', source: 'fallback' };
    if (kind === 'search') {
      const query = params.get('query') || '';
      const city = params.get('city') || '';
      return { key: `search:${city || 'all'}:${query || 'all'}`, label: query || (city ? summary(href) : '搜索页'), source: 'url' };
    }
    return { key: 'global', label: '全局默认', source: 'fallback' };
  }

  function tabFilter() {
    return resolveTabFilter(settings.tabFilters, currentTab?.key, settings.includeAreas || '', settings.excludeAreas || '');
  }

  function installStyle() {
    const controls = `${uiSelector}.boss-job-helper-controls`;
    sheet = new CSSStyleSheet();
    sheet.replaceSync(`
      [${hiddenAttribute}] { display: none !important; }
      ${controls} {
        display: flex; align-items: center; justify-content: flex-end; gap: 6px;
        width: 100%; box-sizing: border-box; padding: 4px 12px 6px;
        color: #5C5C62; font: 12px/1.4 -apple-system, BlinkMacSystemFont, "SF Pro Text", "PingFang SC", sans-serif;
        opacity: 0.56; transition: opacity 0.14s ease;
      }
      :is(${cardSelector}):is(:hover, :focus-within) > ${controls},
      ${controls}:is(:hover, :focus, :focus-within, :has(> .boss-job-helper-tag:not(:empty))) { opacity: 1; }
      ${controls} :is(.boss-job-helper-hide-btn, .boss-job-helper-block-company-btn) {
        display: inline-flex; align-items: center; gap: 4px;
      }
      ${controls} svg { flex: none; opacity: 0.78; }
      @media (prefers-reduced-motion: reduce) {
        ${controls} { transition: none; }
      }
      ${uiSelector} button {
        border: 0; border-radius: 999px; background: transparent; color: inherit;
        font: inherit; padding: 4px 9px; cursor: pointer; white-space: nowrap;
      }
      ${uiSelector} button:hover { text-decoration: underline; }
      ${uiSelector} button:focus-visible { outline: 2px solid #009BFF; outline-offset: 2px; }
      ${uiSelector}.boss-job-helper-controls .boss-job-helper-hide-btn,
      ${uiSelector}.boss-job-helper-controls .boss-job-helper-restore-btn {
        padding: 2px 10px; min-height: 26px; border: 1px solid rgba(23, 23, 23, 0.08); border-radius: 999px;
        background: #FFFFFF; color: #5C5C62; font-weight: 500;
        transition: background-color 0.13s ease, border-color 0.13s ease, color 0.13s ease;
      }
      ${uiSelector}.boss-job-helper-controls .boss-job-helper-hide-btn:hover {
        background: #F5F5F7; border-color: rgba(23, 23, 23, 0.14); color: #1F1F23; text-decoration: none;
      }
      ${uiSelector}.boss-job-helper-controls .boss-job-helper-block-company-btn {
        padding: 2px 10px; min-height: 26px; border-radius: 999px; color: #5C5C62;
        transition: background-color 0.13s ease, color 0.13s ease;
      }
      ${uiSelector}.boss-job-helper-controls .boss-job-helper-block-company-btn:hover {
        background: #FCE0EE; color: #C42B6E; text-decoration: none;
      }
      ${uiSelector}.boss-job-helper-controls .boss-job-helper-restore-btn {
        background: #E6F4FF; border-color: #BFE3FF; color: #0077CC; font-weight: 600;
      }
      ${uiSelector}.boss-job-helper-controls .boss-job-helper-restore-btn:hover {
        background: #D9EFFF; border-color: #9DD5FF; color: #0077CC; text-decoration: none;
      }
      ${uiSelector}.boss-job-helper-controls .boss-job-helper-tag {
        padding: 2px 9px; border: 1px solid rgba(23, 23, 23, 0.08); border-radius: 999px;
        background: #FAFAFA; color: #5C5C62; font-size: 11.5px; font-weight: 500;
      }
      ${uiSelector}.boss-job-helper-controls > [hidden],
      ${uiSelector}.boss-job-helper-controls .boss-job-helper-tag:empty { display: none !important; }
      ${uiSelector}.boss-job-helper-quickbar {
        position: fixed; right: 20px; bottom: 20px; z-index: 2147483646;
        display: flex; flex-wrap: wrap; align-items: center; gap: 6px;
        box-sizing: border-box; max-width: calc(100% - 40px);
        padding: 6px 8px 6px 12px; border: 1px solid rgba(23, 23, 23, 0.08); border-radius: 14px;
        background: #FFFFFF; color: #5C5C62;
        box-shadow: 0 1px 2px rgba(0, 0, 0, 0.05), 0 8px 24px rgba(0, 0, 0, 0.08);
        font: 12.5px/1.4 -apple-system, BlinkMacSystemFont, "SF Pro Text", "PingFang SC", sans-serif;
        -webkit-font-smoothing: antialiased;
      }
      ${uiSelector}.boss-job-helper-collapsed { padding: 4px; border-radius: 999px; }
      ${uiSelector}.boss-job-helper-collapsed > :not(.boss-job-helper-toggle),
      ${uiSelector}.boss-job-helper-quickbar > [hidden] { display: none !important; }
      ${uiSelector}.boss-job-helper-quickbar .boss-job-helper-brand {
        display: inline-flex; align-items: center; gap: 6px;
        padding-right: 8px; border-right: 1px solid #F0F0F3;
        color: #1F1F23; font-weight: 700; letter-spacing: -0.02em; white-space: nowrap;
      }
      ${uiSelector}.boss-job-helper-quickbar .boss-job-helper-brand svg { flex: none; display: block; }
      ${uiSelector}.boss-job-helper-collapsed .boss-job-helper-toggle { color: #1F1F23; font-weight: 700; }
      ${uiSelector}.boss-job-helper-collapsed .boss-job-helper-toggle::before {
        content: ''; display: inline-block; vertical-align: -0.05em;
        width: 8px; height: 8px; margin-right: 6px; border-radius: 3px; background: #009BFF;
      }
      ${uiSelector}.boss-job-helper-quickbar .boss-job-helper-tab {
        max-width: 130px; color: #5C5C62; text-overflow: ellipsis; white-space: nowrap; overflow: hidden;
      }
      ${uiSelector}.boss-job-helper-quickbar .boss-job-helper-filter {
        padding: 2px 9px; border: 1px solid #BFE3FF; border-radius: 999px;
        background: #E6F4FF; color: #0077CC;
        font-size: 11.5px; font-weight: 600; font-variant-numeric: tabular-nums;
      }
      ${uiSelector}.boss-job-helper-quickbar button {
        min-height: 28px; border-radius: 999px;
        transition: background-color 0.13s ease, border-color 0.13s ease, color 0.13s ease;
      }
      ${uiSelector}.boss-job-helper-quickbar button:hover {
        background: #F5F5F7; color: #1F1F23; text-decoration: none;
      }
      ${uiSelector}.boss-job-helper-quickbar .boss-job-helper-save {
        padding: 4px 12px; background: #0066B3; color: #FFFFFF; font-weight: 600;
      }
      ${uiSelector}.boss-job-helper-quickbar .boss-job-helper-save:hover {
        background: #005699; color: #FFFFFF;
      }
      ${uiSelector}.boss-job-helper-quickbar .boss-job-helper-hide-current {
        display: inline-flex; align-items: center; gap: 5px;
        border: 1px solid rgba(23, 23, 23, 0.08); background: #FFFFFF; color: #5C5C62; font-weight: 500;
      }
      ${uiSelector}.boss-job-helper-quickbar .boss-job-helper-hide-current:hover {
        background: #F5F5F7; border-color: rgba(23, 23, 23, 0.14); color: #1F1F23;
      }
      ${uiSelector} .boss-job-helper-kbd {
        font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace;
        font-size: 10px; line-height: 1.2; padding: 1px 5px; border-radius: 4px;
        border: 1px solid rgba(23, 23, 23, 0.08); background: #FAFAFA; color: #5C5C62;
      }
      ${uiSelector}.boss-job-helper-quickbar button:focus-visible { outline-color: #009BFF; }
      ${uiSelector}.boss-job-helper-quickbar .boss-job-helper-toggle { min-width: 28px; color: #5C5C62; font-size: 16px; }
      ${uiSelector}.boss-job-helper-collapsed .boss-job-helper-toggle {
        padding: 4px 12px; border-radius: 999px; font-size: inherit;
      }
      ${uiSelector}.boss-job-helper-quickbar .boss-job-helper-status-btn {
        background: #F5F5F7; color: #1F1F23; font-weight: 600; font-variant-numeric: tabular-nums;
      }
      ${uiSelector}.boss-job-helper-quickbar .boss-job-helper-status-btn:hover { background: #EBEBEF; }
      ${uiSelector}.boss-job-helper-drawer {
        --boss-job-helper-drawer-bottom: 68px;
        position: fixed; right: 20px; bottom: var(--boss-job-helper-drawer-bottom); z-index: 2147483646;
        display: flex; flex-direction: column; box-sizing: border-box;
        width: 352px; max-width: calc(100vw - 40px); max-height: 390px;
        max-height: min(390px, calc(100dvh - var(--boss-job-helper-drawer-bottom) - 12px));
        border: 1px solid rgba(23, 23, 23, 0.08); border-radius: 16px;
        background: #FFFFFF; color: #5C5C62;
        box-shadow: 0 1px 2px rgba(0, 0, 0, 0.05), 0 8px 24px rgba(0, 0, 0, 0.08);
        font: 12.5px/1.45 -apple-system, BlinkMacSystemFont, "SF Pro Text", "PingFang SC", sans-serif;
        -webkit-font-smoothing: antialiased;
      }
      .boss-job-helper-drawer-header {
        display: flex; align-items: center; justify-content: space-between; gap: 8px;
        padding: 12px 12px 8px 16px;
      }
      .boss-job-helper-drawer-title {
        margin: 0; color: #1F1F23; font: inherit; font-size: 13.5px; font-weight: 600;
        letter-spacing: -0.02em; font-variant-numeric: tabular-nums;
      }
      .boss-job-helper-drawer .boss-job-helper-drawer-close {
        min-width: 28px; min-height: 28px; color: #5C5C62; font-size: 16px; line-height: 1;
      }
      .boss-job-helper-drawer .boss-job-helper-drawer-close:hover {
        background: #F5F5F7; color: #1F1F23; text-decoration: none;
      }
      .boss-job-helper-drawer-filters {
        display: flex; flex-wrap: wrap; gap: 5px; padding: 0 16px 11px; border-bottom: 1px solid #F0F0F3;
      }
      .boss-job-helper-drawer-filters button {
        padding: 3px 10px; min-height: 26px; border-radius: 999px;
        background: #F5F5F7; color: #5C5C62; font-size: 12px; font-weight: 500;
        transition: background-color 0.13s ease, color 0.13s ease;
      }
      .boss-job-helper-drawer-filters button:hover {
        background: #EBEBEF; color: #1F1F23; text-decoration: none;
      }
      .boss-job-helper-drawer-filters button[hidden] { display: none !important; }
      .boss-job-helper-drawer-filters button[aria-pressed='true'] {
        background: #E6F4FF; color: #0077CC; font-weight: 600;
        box-shadow: inset 0 0 0 1px #BFE3FF;
      }
      .boss-job-helper-drawer-filters button[aria-pressed='true']:hover {
        background: #D9EFFF; color: #0077CC;
      }
      .boss-job-helper-drawer-list {
        min-height: 0; overflow-y: auto; overscroll-behavior: contain;
        margin: 0; padding: 4px 10px 8px; list-style: none;
      }
      .boss-job-helper-drawer-row {
        padding: 9px 8px; border-radius: 10px;
        transition: background-color 0.13s ease;
      }
      .boss-job-helper-drawer-row:hover { background: #F5F5F7; }
      .boss-job-helper-drawer-row + .boss-job-helper-drawer-row { border-top: 1px solid #F0F0F3; }
      .boss-job-helper-drawer-line { display: flex; align-items: baseline; justify-content: space-between; gap: 8px; }
      .boss-job-helper-drawer-line + .boss-job-helper-drawer-line { justify-content: flex-start; flex-wrap: wrap; gap: 5px 7px; margin-top: 4px; }
      .boss-job-helper-drawer-link { min-width: 0; color: #1F1F23; font-weight: 600; overflow-wrap: anywhere; text-decoration: none; }
      .boss-job-helper-drawer-link:hover { color: #0077CC; text-decoration: underline; }
      .boss-job-helper-drawer-salary { flex: none; color: #5C5C62; font-weight: 600; font-variant-numeric: tabular-nums; }
      .boss-job-helper-drawer-meta, .boss-job-helper-drawer-empty { color: #5C5C62; overflow-wrap: anywhere; }
      .boss-job-helper-drawer-reason {
        padding: 2px 8px; border-radius: 999px; background: #F5F5F7; color: #5C5C62; font-size: 11.5px; font-weight: 600;
      }
      .boss-job-helper-drawer-reason[data-category='manualHidden'] { background: #F2F2F5; color: #1F1F23; }
      .boss-job-helper-drawer-reason[data-category='companyBlocked'] { background: #FCE0EE; color: #C42B6E; }
      .boss-job-helper-drawer-reason[data-category='filtered'] { background: #FFE4CC; color: #A34100; }
      .boss-job-helper-drawer .boss-job-helper-drawer-action {
        padding: 2px 9px; min-height: 24px; border-radius: 999px; color: #0077CC; font-weight: 600;
      }
      .boss-job-helper-drawer .boss-job-helper-drawer-action:hover {
        background: #E6F4FF; color: #0077CC; text-decoration: none;
      }
      .boss-job-helper-drawer-empty { padding: 20px 0; text-align: center; }
      ${uiSelector}.boss-job-helper-toast {
        position: fixed; inset: auto auto 78px 50%; transform: translateX(-50%);
        display: flex; align-items: center; gap: 10px; z-index: 2147483647;
        padding: 8px 12px 8px 16px; border-radius: 999px; color: #FFFFFF; background: #1F1F23;
        font: 12.5px/1.45 -apple-system, BlinkMacSystemFont, "SF Pro Text", "PingFang SC", sans-serif;
        box-shadow: 0 1px 2px rgba(0, 0, 0, 0.05), 0 8px 24px rgba(0, 0, 0, 0.08);
      }
      ${uiSelector}.boss-job-helper-toast button {
        padding: 2px 10px; border-radius: 999px; background: rgba(255, 255, 255, 0.16);
        color: #FFFFFF; font-weight: 600;
      }
      ${uiSelector}.boss-job-helper-toast button:hover {
        background: rgba(255, 255, 255, 0.26); text-decoration: none;
      }
      body:has(.boss-job-helper-drawer) > ${uiSelector}.boss-job-helper-toast { inset: 20px auto auto 50%; }
      ${markSelector} {
        border-radius: 5px; padding: 1px 4px;
      }
      ${markSelector}.boss-job-helper-hl-pos, ${uiSelector}.boss-job-helper-jd-banner .boss-job-helper-jd-pos {
        background: #E2F2B8; color: #3F7D20; font-weight: 600;
      }
      ${markSelector}.boss-job-helper-hl-neg, ${uiSelector}.boss-job-helper-jd-banner .boss-job-helper-jd-neg {
        background: #FCE0EE; color: #C42B6E; font-weight: 600;
      }
      ${uiSelector}.boss-job-helper-jd-banner {
        display: flex; flex-wrap: wrap; align-items: center; gap: 6px;
        margin: 0 0 8px; font: 12px/1.4 -apple-system, BlinkMacSystemFont, "SF Pro Text", "PingFang SC", sans-serif;
      }
      ${uiSelector}.boss-job-helper-jd-banner > span {
        max-width: 100%; box-sizing: border-box; padding: 2px 10px; border-radius: 999px; overflow-wrap: anywhere;
      }
      ${uiSelector}.boss-job-helper-jd-banner .boss-job-helper-jd-activity {
        background: #FFE4CC; color: #A34100; font-weight: 600;
      }
    `);
    document.adoptedStyleSheets = [...document.adoptedStyleSheets, sheet];
  }

  function removeToast() {
    clearTimeout(toastTimer);
    toast?.remove();
    toast = null;
  }

  function notify(text, undo, keyboard = false) {
    removeToast();
    const node = document.createElement('div');
    node.setAttribute('data-boss-job-helper-ui', '');
    node.className = 'boss-job-helper-toast';
    const label = document.createElement('span');
    label.setAttribute('role', 'status');
    node.append(label);
    const expire = () => {
      clearTimeout(toastTimer);
      toastTimer = setTimeout(() => {
        if (toast === node && !node.matches(':hover, :focus-within')) removeToast();
      }, 8000);
    };
    node.addEventListener('pointerleave', expire);
    node.addEventListener('focusout', expire);
    let button;
    if (undo) {
      button = document.createElement('button');
      button.type = 'button';
      button.textContent = '撤销';
      button.addEventListener('click', () => {
        if (!vaultReady || toast !== node) return;
        removeToast();
        undo();
      });
      node.append(button);
    }
    document.body.append(node);
    toast = node;
    label.textContent = text;
    if (keyboard) button?.focus();
    expire();
    return node;
  }

  function hasPreset(presets, key) {
    return Array.isArray(presets) && presets.some(item => item && presetKey(item.url, item.includeAreas || '', item.excludeAreas || '') === key);
  }

  async function onQuickAction() {
    syncRoute();
    if (!route) return;
    const canonical = pageKind(location.href) === 'search' && searchUrl(location.href);
    if (!canonical || savingPreset) return;

    const version = vaultVersion;
    savingPreset = true;
    try {
      await settingsLoaded;
      if (version !== vaultVersion) return;
      const { includeAreas: inc, excludeAreas: exc } = tabFilter();
      const key = presetKey(canonical, inc, exc);
      const alreadySaved = '当前筛选已保存在「常用筛选」中';
      if (hasPreset(settings.presets, key)) {
        if (route) notify(alreadySaved);
        return;
      }
      const stored = await local.get('presets');
      if (version !== vaultVersion) return;
      const previous = Array.isArray(stored.presets) ? stored.presets : [];
      if (hasPreset(previous, key)) {
        if (route) notify(alreadySaved);
        return;
      }
      const preset = { name: presetSummary(canonical, inc, exc) || '常用筛选', url: canonical, includeAreas: inc, excludeAreas: exc };
      await local.set({ presets: [preset, ...previous] });
      if (route && version === vaultVersion) notify('已保存当前筛选，点工具栏「新岗」可重开', () => {
        if (!contextAlive()) { teardown(); return; }
        Promise.resolve().then(() => {
          if (version === vaultVersion) return local.set({ presets: previous });
        }).catch(() => {
          if (route && version === vaultVersion && contextAlive()) notify('未能撤销保存，请重试');
        });
      });
    } catch {
      if (route && version === vaultVersion) notify('未能保存筛选，请重试');
    } finally {
      savingPreset = false;
    }
  }

  function brandMarkIcon(size = 18) {
    const ns = 'http://www.w3.org/2000/svg';
    const icon = document.createElementNS(ns, 'svg');
    icon.setAttribute('width', String(size));
    icon.setAttribute('height', String(size));
    icon.setAttribute('viewBox', '0 0 18 18');
    icon.setAttribute('aria-hidden', 'true');
    icon.setAttribute('fill', 'none');
    const rect = document.createElementNS(ns, 'rect');
    rect.setAttribute('width', '18');
    rect.setAttribute('height', '18');
    rect.setAttribute('rx', '5.2');
    rect.setAttribute('fill', '#009BFF');
    const group = document.createElementNS(ns, 'g');
    group.setAttribute('transform', 'translate(2.5 2.6) scale(0.8125)');
    const mainSail = document.createElementNS(ns, 'path');
    mainSail.setAttribute('d', 'M8.5 2L3.5 11.5H8.5V2Z');
    mainSail.setAttribute('fill', '#FFFFFF');
    const jibSail = document.createElementNS(ns, 'path');
    jibSail.setAttribute('d', 'M9.6 4.8L13 11.5H9.6V4.8Z');
    jibSail.setAttribute('fill', '#FFFFFF');
    jibSail.setAttribute('fill-opacity', '0.72');
    const hull = document.createElementNS(ns, 'path');
    hull.setAttribute('d', 'M2.6 13H13.4');
    hull.setAttribute('stroke', '#FFFFFF');
    hull.setAttribute('stroke-width', '1.5');
    hull.setAttribute('stroke-linecap', 'round');
    group.append(mainSail, jibSail, hull);
    icon.append(rect, group);
    return icon;
  }

  function mountQuickBar() {
    const element = document.createElement('div');
    element.setAttribute('data-boss-job-helper-ui', '');
    element.className = 'boss-job-helper-quickbar';
    const brand = document.createElement('strong');
    brand.className = 'boss-job-helper-brand';
    brand.append(brandMarkIcon(18), '新岗');
    const tab = document.createElement('span');
    tab.className = 'boss-job-helper-tab';
    const status = document.createElement('span');
    const statusButton = document.createElement('button');
    statusButton.type = 'button';
    statusButton.className = 'boss-job-helper-status-btn';
    statusButton.addEventListener('click', () => {
      if (syncRoute()) return;
      if (hiddenDrawer) closeHiddenDrawer(true);
      else if (hiddenJobs.length) openHiddenDrawer();
    });
    const badge = document.createElement('span');
    badge.className = 'boss-job-helper-filter';
    const action = document.createElement('button');
    action.type = 'button';
    action.addEventListener('click', onQuickAction);
    const hideCurrent = document.createElement('button');
    hideCurrent.type = 'button';
    hideCurrent.className = 'boss-job-helper-hide-current';
    const hideCurrentKey = document.createElement('kbd');
    hideCurrentKey.className = 'boss-job-helper-kbd';
    hideCurrentKey.textContent = 'H';
    hideCurrent.append('隐藏当前', hideCurrentKey);
    hideCurrent.title = '隐藏当前岗位（快捷键 H）';
    hideCurrent.addEventListener('click', event => {
      stopButtonEvent(event);
      if (!syncRoute() && canHideCurrent()) manualHide(opened, false);
    });
    hideCurrent.addEventListener('auxclick', stopButtonEvent);
    const hint = document.createElement('span');
    hint.textContent = '选好条件后可保存';
    const toggle = document.createElement('button');
    toggle.type = 'button';
    toggle.className = 'boss-job-helper-toggle';
    toggle.textContent = '×';
    toggle.setAttribute('aria-expanded', 'true');
    toggle.setAttribute('aria-label', '收起新岗工具条');
    toggle.addEventListener('click', () => {
      const collapsed = element.classList.toggle('boss-job-helper-collapsed');
      toggle.textContent = collapsed ? '新岗' : '×';
      toggle.setAttribute('aria-expanded', String(!collapsed));
      toggle.setAttribute('aria-label', collapsed ? '展开新岗工具条' : '收起新岗工具条');
      if (collapsed) closeHiddenDrawer();
    });
    element.append(brand, tab, status, statusButton, badge, action, hint, hideCurrent, toggle);
    return { element, tab, status, statusButton, badge, action, hint, hideCurrent, toggle };
  }

  function hiddenJobCategory(reason) {
    return Object.hasOwn(hiddenJobFilters, reason) ? reason : 'filtered';
  }

  function drawerNode(tag, name, text) {
    const node = document.createElement(tag);
    node.setAttribute('data-boss-job-helper-ui', '');
    if (name) node.className = name === 'drawer' ? 'boss-job-helper-drawer' : `boss-job-helper-drawer-${name}`;
    if (text !== undefined) node.textContent = text;
    if (tag === 'button') node.type = 'button';
    return node;
  }

  function openHiddenDrawer() {
    const element = drawerNode('section', 'drawer');
    element.id = 'boss-job-helper-hidden-jobs';
    const header = drawerNode('header', 'header');
    const title = drawerNode('h2', 'title');
    title.id = 'boss-job-helper-hidden-jobs-title';
    element.setAttribute('aria-labelledby', title.id);
    const close = drawerNode('button', 'close', '×');
    close.setAttribute('aria-label', '关闭本页已隐藏岗位');
    close.addEventListener('click', () => closeHiddenDrawer(true));
    header.append(title, close);
    const filters = drawerNode('div', 'filters');
    filters.setAttribute('role', 'group');
    filters.setAttribute('aria-label', '按隐藏原因筛选');
    const list = drawerNode('ul', 'list');
    const buttons = new Map();
    for (const [category, label] of Object.entries(hiddenJobFilters)) {
      const button = drawerNode('button', '', label);
      button.addEventListener('click', () => {
        if (hiddenJobFilter === category) return;
        hiddenJobFilter = category;
        updateHiddenDrawer();
        list.scrollTop = 0;
      });
      buttons.set(category, button);
      filters.append(button);
    }
    element.addEventListener('keydown', event => {
      if (event.key !== 'Escape') return;
      stopButtonEvent(event);
      closeHiddenDrawer(true);
    });
    element.append(header, filters, list);
    const { element: bar, statusButton } = quickBar;
    const resize = new ResizeObserver(() => {
      element.style.setProperty('--boss-job-helper-drawer-bottom', `${Math.max(68, bar.offsetHeight + 26)}px`);
    });
    hiddenDrawer = { element, title, list, buttons, resize };
    bar.append(element);
    resize.observe(bar);
    statusButton.setAttribute('aria-controls', element.id);
    updateQuickStats();
    updateHiddenDrawer();
    close.focus();
  }

  function closeHiddenDrawer(returnFocus = false) {
    if (!hiddenDrawer) return;
    hiddenDrawer.resize.disconnect();
    hiddenDrawer.element.remove();
    hiddenDrawer = undefined;
    const { statusButton, toggle } = quickBar;
    statusButton.removeAttribute('aria-controls');
    updateQuickStats();
    if (returnFocus) (statusButton.hidden ? toggle : statusButton).focus();
  }

  function hiddenJobRow(item) {
    const row = drawerNode('li', 'row');
    const top = drawerNode('div', 'line');
    const link = drawerNode('a', 'link', item.title);
    link.href = item.url;
    link.target = '_blank';
    link.rel = 'noopener';
    top.append(link);
    if (item.salary) top.append(drawerNode('span', 'salary', item.salary));

    const bottom = drawerNode('div', 'line');
    const meta = item.company && item.area ? `${item.company} · ${item.area}` : item.company || item.area;
    if (meta) bottom.append(drawerNode('span', 'meta', meta));
    const reason = drawerNode('span', 'reason', item.reasonLabel);
    reason.dataset.category = hiddenJobCategory(item.reason);
    bottom.append(reason);

    const unblock = item.reason === 'companyBlocked';
    if (unblock || item.reason === 'manualHidden' || item.reason === 'seen') {
      const action = drawerNode('button', 'action', unblock ? '解除拉黑' : '恢复');
      action.setAttribute('aria-label', unblock ? `解除拉黑公司 ${item.company}` : `恢复岗位 ${item.title}`);
      action.addEventListener('click', event => {
        stopButtonEvent(event);
        if (syncRoute()) return;
        if (unblock) unblockCompany(item.company);
        else if (item.reason === 'manualHidden') restoreManualHide(item.id);
        else restoreSeen(item.id);
      });
      bottom.append(action);
    }
    row.append(top, bottom);
    return row;
  }

  function updateHiddenDrawer() {
    const { title, list, buttons, items: previous } = hiddenDrawer;
    const categories = new Set();
    for (const item of hiddenJobs) categories.add(hiddenJobCategory(item.reason));
    if (hiddenJobFilter !== 'all' && !categories.has(hiddenJobFilter)) hiddenJobFilter = 'all';

    const focused = document.activeElement;
    for (const [category, button] of buttons) {
      button.hidden = category !== 'all' && !categories.has(category);
      button.setAttribute('aria-pressed', String(category === hiddenJobFilter));
      if (button === focused && button.hidden) buttons.get('all').focus();
    }
    title.textContent = `本页已隐藏岗位 (${hiddenJobs.length})`;

    const items = hiddenJobFilter === 'all' ? hiddenJobs :
      hiddenJobs.filter(item => hiddenJobCategory(item.reason) === hiddenJobFilter);
    // Preserve links, focus, and scroll position when a scan finds the same visible rows.
    if (items.length === previous?.length && items.every((item, index) => {
      const other = previous[index];
      return item.id === other.id && item.title === other.title && item.company === other.company &&
        item.salary === other.salary && item.area === other.area && item.url === other.url && item.reason === other.reason;
    })) return;

    const scrollTop = list.scrollTop;
    list.replaceChildren(...(items.length ? items.map(hiddenJobRow) :
      [drawerNode('li', 'empty', '当前页面没有被隐藏的岗位')]));
    list.scrollTop = scrollTop;
    if (focused && !focused.isConnected) buttons.get(hiddenJobFilter).focus();
    hiddenDrawer.items = items;
  }

  function canHideCurrent() {
    return opened && cards.get(opened.element) === opened && !opened.element.hasAttribute(hiddenAttribute);
  }

  function updateQuickStats() {
    const { status, statusButton, hideCurrent } = quickBar;
    const interactive = stats.hidden > 0 || Boolean(hiddenDrawer);
    const label = interactive ? `已隐藏 ${stats.hidden} ${hiddenDrawer ? '▴' : '▾'}` :
      stats.total ? `识别 ${stats.total}` : '监控中';
    status.hidden = interactive;
    statusButton.hidden = !interactive;
    statusButton.setAttribute('aria-expanded', String(Boolean(hiddenDrawer)));
    const activeStatus = interactive ? statusButton : status;
    if (activeStatus.textContent !== label) activeStatus.textContent = label;
    hideCurrent.hidden = !canHideCurrent();
  }

  function updateQuickBar() {
    if (!route) return;
    quickBar ??= mountQuickBar();
    const { element, tab, badge, action, hint } = quickBar;
    const effective = tabFilter();
    const { includeAreas: inc, excludeAreas: exc } = effective;
    const kind = pageKind(location.href);
    const canonical = kind === 'search' && searchUrl(location.href);
    const saved = canonical && hasPreset(settings.presets, presetKey(canonical, inc, exc));
    const canSave = Boolean(canonical && !saved);
    const label = saved ? '已保存筛选' : '保存当前筛选';
    const tabLabel = currentTab?.label || '';
    tab.hidden = !tabLabel;
    if (tab.textContent !== tabLabel) {
      tab.textContent = tabLabel;
      tab.title = tabLabel;
    }
    const activeCount = countActiveFilterDimensions(effective);
    const badgeLabel = activeCount ? `筛选 ${activeCount}` : '';
    badge.hidden = !activeCount;
    if (badge.textContent !== badgeLabel) badge.textContent = badgeLabel;
    hint.hidden = kind !== 'search' || Boolean(canonical);
    action.hidden = !canonical;
    action.classList.toggle('boss-job-helper-save', canSave);
    if (action.textContent !== label) action.textContent = label;
    updateQuickStats();
    if (!element.isConnected) document.body.append(element);
  }

  function cardStateValue(id, stateHistory, stateWrites) {
    const write = stateWrites.get(id);
    const value = write ? write.value : stateHistory.get(id);
    return Number.isFinite(value) || (value && typeof value === 'object' && Number.isFinite(value.ts))
      ? value : undefined;
  }

  function seenValue(id) {
    return cardStateValue(id, history, writes);
  }

  function hiddenValue(id) {
    return cardStateValue(id, hiddenHistory, hiddenWrites);
  }

  function contextAlive() {
    try {
      return Boolean(chrome.runtime?.id);
    } catch {
      return false;
    }
  }

  function teardown() {
    updateVaultReady(undefined);
    window.navigation?.removeEventListener('currententrychange', syncRoute);
    window.removeEventListener('popstate', syncRoute);
  }

  function loadCardStates(ids) {
    if (ids.length === 0) return;
    if (!contextAlive()) {
      teardown();
      return;
    }
    const keys = [];
    for (const id of ids) keys.push(`seen:${id}`, `hidden:${id}`);
    let request;
    try {
      request = local.get(keys);
    } catch {
      teardown();
      return;
    }
    request.then(values => {
      if (!contextAlive()) {
        teardown();
        return;
      }
      for (let i = 0; i < ids.length; i++) {
        const id = ids[i];
        if (history.get(id) === loading) history.set(id, values[keys[2 * i]]);
        if (hiddenHistory.get(id) === loading) hiddenHistory.set(id, values[keys[2 * i + 1]]);
      }
      render();
    }, () => {
      for (const id of ids) {
        if (history.get(id) === loading) history.delete(id);
        if (hiddenHistory.get(id) === loading) hiddenHistory.delete(id);
      }
    });
  }

  async function saveCardState(key, id, value, stateHistory, stateWrites, rollback) {
    if (!vaultReady) return false;
    if (!contextAlive()) {
      teardown();
      return false;
    }
    const write = { value, changed: false };
    stateWrites.set(id, write);
    render();
    try {
      if (value === undefined) await local.remove(key);
      else await local.set({ [key]: value });
      if (stateWrites.get(id) === write && !write.changed) stateHistory.set(id, value);
      return true;
    } catch {
      if (!contextAlive()) teardown();
      if (stateWrites.get(id) === write) rollback?.();
      return false;
    } finally {
      if (stateWrites.get(id) === write) {
        stateWrites.delete(id);
        render();
      }
    }
  }

  function saveSeen(id, value) {
    return saveCardState(`seen:${id}`, id, value, history, writes);
  }

  function saveHidden(id, value, rollback) {
    return saveCardState(`hidden:${id}`, id, value, hiddenHistory, hiddenWrites, rollback);
  }

  function focusCardControl(card, keyboard) {
    if (keyboard && cards.get(card.element) === card && !card.element.hasAttribute(hiddenAttribute)) {
      (card.hideButton.hidden ? card.restoreButton : card.hideButton).focus();
    }
  }

  function restoreSeen(id) {
    saveSeen(id, undefined).then(saved => {
      if (!saved && route) notify('未能恢复岗位，请重试');
    });
  }

  function undoManualHide(card, previous, keepOpen, keyboard) {
    const reopen = keepOpen && !opened && cards.get(card.element) === card;
    if (reopen) opened = card;
    saveHidden(card.id, previous, () => {
      if (reopen && opened === card) opened = null;
    }).then(saved => {
      if (!saved && route) notify('未能撤销隐藏，请重试');
    });
    focusCardControl(card, keyboard);
  }

  function manualHide(card, keyboard) {
    const previous = hiddenValue(card.id);
    const keepOpen = opened === card;
    if (keepOpen) opened = null;
    const saving = saveHidden(card.id, {
      ts: Date.now(),
      title: card.info?.title || '',
      company: card.info?.company || '',
      salary: card.info?.salary || '',
      area: card.info?.area || '',
      url: card.info?.url || jobUrl(card.id),
    }, () => {
      if (keepOpen && !opened && cards.get(card.element) === card) opened = card;
    });
    const notice = notify('已隐藏岗位', () => undoManualHide(card, previous, keepOpen, keyboard), keyboard);
    saving.then(saved => {
      if (!saved && toast === notice) notify('未能隐藏岗位，请重试');
    });
  }

  function restoreManualHide(id) {
    Promise.all([saveSeen(id, undefined), saveHidden(id, undefined)]).then(([seenCleared, hiddenCleared]) => {
      if ((!seenCleared || !hiddenCleared) && route) notify('未能恢复岗位，请重试');
    });
  }

  function onHideShortcut(event) {
    if (!vaultReady || event.ctrlKey || event.metaKey || event.altKey || event.repeat || !route || !contextAlive()) return;
    if (event.target instanceof Element &&
        event.target.closest(`input, textarea, select, [contenteditable="true"], ${uiSelector}`)) return;
    if (event.key.toLowerCase() !== 'h' || !canHideCurrent()) return;
    event.preventDefault();
    manualHide(opened, true);
  }

  function stopButtonEvent(event) {
    event.preventDefault();
    event.stopPropagation();
  }

  function blockCompany(company, keyboard) {
    if (!vaultReady) return;
    const name = normalizeCompanyName(company);
    if (!name) return;
    const version = vaultVersion;
    companyBlockWrite = companyBlockWrite.then(async () => {
      if (version !== vaultVersion) return;
      const stored = await local.get('blockedCompanies');
      if (version !== vaultVersion) return;
      const previous = Array.isArray(stored.blockedCompanies) ? stored.blockedCompanies : [];
      if (isCompanyBlocked(name, previous)) return;
      await local.set({ blockedCompanies: [...previous, name] });
      if (route && version === vaultVersion) notify(`已拉黑公司「${name}」`, () => {
        if (!contextAlive()) { teardown(); return; }
        Promise.resolve().then(() => {
          if (version === vaultVersion) return local.set({ blockedCompanies: previous });
        }).catch(() => {
          if (route && version === vaultVersion && contextAlive()) notify('未能撤销拉黑，请重试');
        });
      }, keyboard);
    }).catch(() => {
      if (route && version === vaultVersion) notify('未能拉黑公司，请重试');
    });
  }

  function unblockCompany(company) {
    if (!vaultReady) return;
    const name = normalizeCompanyName(company).toLowerCase();
    const version = vaultVersion;
    companyBlockWrite = companyBlockWrite.then(async () => {
      if (version !== vaultVersion) return;
      const { blockedCompanies } = await local.get('blockedCompanies');
      if (version !== vaultVersion || !Array.isArray(blockedCompanies)) return;
      const remaining = blockedCompanies.filter(item => normalizeCompanyName(item).toLowerCase() !== name);
      if (remaining.length !== blockedCompanies.length) await local.set({ blockedCompanies: remaining });
    }).catch(() => {
      if (route && version === vaultVersion) notify('未能解除拉黑，请重试');
    });
  }

  function controlIcon(line) {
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

  function mountControls(card, seen, manualHidden) {
    const { element } = card;
    if (!card.controls) {
      const controls = document.createElement('div');
      controls.setAttribute('data-boss-job-helper-ui', '');
      controls.className = 'boss-job-helper-controls';
      const label = document.createElement('span');
      label.className = 'boss-job-helper-tag';
      const blockCompanyButton = document.createElement('button');
      blockCompanyButton.type = 'button';
      blockCompanyButton.className = 'boss-job-helper-block-company-btn';
      blockCompanyButton.append(controlIcon('M13.5 8a5.5 5.5 0 1 1-11 0 5.5 5.5 0 1 1 11 0ZM4.1 4.1l7.8 7.8'), '拉黑公司');
      blockCompanyButton.addEventListener('click', event => {
        stopButtonEvent(event);
        if (!syncRoute() && cards.get(element) === card) blockCompany(card.info.company, event.detail === 0);
      });
      blockCompanyButton.addEventListener('auxclick', stopButtonEvent);
      const hideButton = document.createElement('button');
      hideButton.type = 'button';
      hideButton.className = 'boss-job-helper-hide-btn';
      hideButton.append(controlIcon('m2 2 12 12M6.2 4.2A6.4 6.4 0 0 1 8 4c4 0 6.5 4 6.5 4a10 10 0 0 1-2.1 2.3M4.1 5.2A11 11 0 0 0 1.5 8S4 12 8 12a6.5 6.5 0 0 0 2.1-.4'), '隐藏');
      hideButton.addEventListener('click', event => {
        stopButtonEvent(event);
        if (!syncRoute() && cards.get(element) === card) manualHide(card, event.detail === 0);
      });
      hideButton.addEventListener('auxclick', stopButtonEvent);
      const restoreButton = document.createElement('button');
      restoreButton.type = 'button';
      restoreButton.className = 'boss-job-helper-restore-btn';
      restoreButton.textContent = '恢复';
      restoreButton.addEventListener('click', event => {
        stopButtonEvent(event);
        if (syncRoute() || cards.get(element) !== card) return;
        if (hiddenValue(card.id) !== undefined) restoreManualHide(card.id);
        else restoreSeen(card.id);
        focusCardControl(card, event.detail === 0);
      });
      restoreButton.addEventListener('auxclick', stopButtonEvent);
      controls.append(label, restoreButton, blockCompanyButton, hideButton);
      Object.assign(card, { controls, label, blockCompanyButton, hideButton, restoreButton });
    }
    if (card.controls.parentElement !== element) element.append(card.controls);
    card.blockCompanyButton.hidden = manualHidden || !normalizeCompanyName(card.info.company);
    card.hideButton.hidden = manualHidden;
    card.restoreButton.hidden = !manualHidden && (!seen || opened === card);
    const label = manualHidden ? '已手动隐藏' : seen ? '已看' : '';
    if (card.label.textContent !== label) card.label.textContent = label;
  }

  function isCardFiltered(card) {
    return card.companyBlocked || card.filterReason !== null || card.excluded;
  }

  function render() {
    if (!route) return;
    const keepers = new Map();
    for (const card of cards.values()) {
      const first = keepers.get(card.id);
      const filtered = isCardFiltered(card);
      const firstFiltered = first && isCardFiltered(first);
      if (!first || (firstFiltered && !filtered) || (card === opened && firstFiltered === filtered)) {
        keepers.set(card.id, card);
      }
    }
    const next = { ...emptyStats, total: cards.size };
    const nextHiddenJobs = [];
    for (const card of cards.values()) {
      const duplicate = keepers.get(card.id) !== card;
      const seen = seenValue(card.id) !== undefined;
      const manualHidden = hiddenValue(card.id) !== undefined;
      const revealManual = manualHidden && settings.showManualHidden === true;
      const hideForManual = manualHidden && !revealManual;
      const hideForSeen = seen && settings.hideSeen !== false && opened !== card && !revealManual;
      const reason = duplicate ? 'duplicate' : hideForManual ? 'manualHidden' : card.companyBlocked ? 'companyBlocked' :
        card.filterReason || (card.excluded ? 'excluded' : hideForSeen ? 'seen' : null);
      card.element.toggleAttribute(hiddenAttribute, reason !== null);
      if (reason === null) {
        mountControls(card, seen, manualHidden);
        continue;
      }
      const statKey = reason === 'duplicate' ? 'duplicates' : reason === 'area' ? 'areaFiltered' :
        reason === card.filterReason ? 'tabFiltered' : reason;
      next[statKey]++;
      nextHiddenJobs.push({
        id: card.id,
        title: card.info?.title || `职位 ${card.id}`,
        company: card.info?.company || '',
        salary: card.info?.salary || '',
        area: card.info?.area || '',
        url: card.info?.url || jobUrl(card.id),
        reason,
        reasonLabel: hiddenReasonLabels[reason],
      });
    }
    next.hidden = nextHiddenJobs.length;
    stats = next;
    hiddenJobs = nextHiddenJobs;
    if (quickBar?.element.isConnected) updateQuickStats();
    else updateQuickBar();
    if (hiddenDrawer) updateHiddenDrawer();
  }

  function jobUrl(id) {
    return `https://www.zhipin.com/job_detail/${id}.html`;
  }

  function singleId(element) {
    let id = null;
    for (const link of element.querySelectorAll(linkSelector)) {
      const value = jobId(link.getAttribute('href'));
      if (!value) continue;
      if (id !== null && value !== id) return null;
      id = value;
    }
    return id;
  }

  function isExcluded({ title, company }) {
    const exclude = settings.exclude;
    return Boolean(exclude && ((title && excluded(title, exclude)) || (company && excluded(company, exclude))));
  }

  function firstCardText(element, selector) {
    for (const node of element.querySelectorAll(selector)) {
      const text = node.textContent.trim();
      if (text) return text;
    }
    return '';
  }

  function extractActivity(root) {
    const direct = firstCardText(root, activitySelector);
    if (direct) return direct;
    for (const node of root.querySelectorAll(activityFallbackSelector)) {
      if (node.closest(activitySkipSelector)) continue;
      const isTag = node.matches(tagSelector);
      if (!isTag && node.childElementCount && !Array.prototype.some.call(
        node.childNodes, child => child.nodeType === Node.TEXT_NODE && child.data.trim(),
      )) continue;
      const text = node.textContent.trim();
      if (text && (isTag || text.length <= 24) && parseActivityRank(text) !== null) return text;
    }
    return '';
  }

  function cardTags(element) {
    const tags = new Set();
    for (const node of element.querySelectorAll(tagSelector)) {
      const tag = node.textContent.trim();
      if (tag) tags.add(tag);
    }
    return [...tags];
  }

  function cardInfo(element, id) {
    return {
      title: element.querySelector(nameSelector)?.textContent.trim() || '',
      company: element.querySelector(companySelector)?.textContent.trim() || '',
      salary: typeof decodeSalaryText === 'function'
        ? decodeSalaryText(firstCardText(element, salarySelector))
        : firstCardText(element, salarySelector),
      area: firstCardText(element, areaSelector),
      url: jobUrl(id),
    };
  }

  function unwrapDetailMarks() {
    const marks = new Set(document.querySelectorAll(markSelector));
    for (const block of detailHighlight?.blocks ?? []) {
      for (const mark of block.marks) marks.add(mark);
    }
    const parents = new Set();
    for (const mark of marks) {
      if (!mark.parentNode) continue;
      parents.add(mark.parentNode);
      mark.replaceWith(document.createTextNode(mark.textContent));
    }
    for (const parent of parents) parent.normalize();
  }

  function highlightBlock(element, pattern, positiveTerms, negativeTerms, positiveHits, negativeHits) {
    const marks = [];
    const walker = document.createTreeWalker(element, NodeFilter.SHOW_TEXT, node =>
      node.parentElement.closest(highlightSkipSelector) ? NodeFilter.FILTER_REJECT : NodeFilter.FILTER_ACCEPT);
    let node = walker.nextNode();
    while (node) {
      const next = walker.nextNode();
      const text = node.data;
      let match = pattern.exec(text);
      if (match) {
        const fragment = document.createDocumentFragment();
        let offset = 0;
        do {
          const word = match[0];
          const key = word.toLowerCase();
          const negative = negativeTerms.has(key);
          const hits = negative ? negativeHits : positiveHits;
          if (!hits.has(key)) hits.set(key, (negative ? negativeTerms : positiveTerms).get(key) ?? word);
          if (match.index > offset) fragment.append(text.slice(offset, match.index));
          const mark = document.createElement('mark');
          mark.setAttribute('data-boss-job-helper-ui', 'mark');
          mark.className = negative ? 'boss-job-helper-hl-neg' : 'boss-job-helper-hl-pos';
          mark.textContent = word;
          fragment.append(mark);
          marks.push(mark);
          offset = match.index + word.length;
          match = pattern.exec(text);
        } while (match);
        if (offset < text.length) fragment.append(text.slice(offset));
        node.replaceWith(fragment);
      }
      node = next;
    }
    return marks;
  }

  function removeJdBanner() {
    jdBanner?.element.remove();
    jdBanner = undefined;
  }

  function renderJdBanner(primary, detailBox) {
    const activity = detailBox ? extractActivity(detailBox) : '';
    const warning = isLowActivity(activity) ? `活跃度偏低：${activity}` : '';
    const { positiveHits, negativeHits } = detailHighlight ?? {};
    if (!positiveHits?.size && !negativeHits?.size && !warning) {
      removeJdBanner();
      return;
    }
    const positive = [...(positiveHits?.values() ?? [])];
    const negative = [...(negativeHits?.values() ?? [])];
    const signature = JSON.stringify([positive, negative, warning]);
    const anchor = primary || detailBox;
    if (jdBanner?.signature === signature && (primary
      ? jdBanner.element.nextSibling === primary
      : jdBanner.element === detailBox.firstChild)) return;
    removeJdBanner();

    const element = document.createElement('div');
    element.setAttribute('data-boss-job-helper-ui', '');
    element.className = 'boss-job-helper-jd-banner';
    function addPill(kind, text) {
      const pill = document.createElement('span');
      pill.className = `boss-job-helper-jd-${kind}`;
      pill.textContent = text;
      element.append(pill);
    }
    for (const term of positive) addPill('pos', `加分：${term}`);
    for (const term of negative) addPill('neg', `注意：${term}`);
    if (warning) addPill('activity', warning);
    if (primary) primary.before(element);
    else detailBox.prepend(element);
    jdBanner = { anchor, element, signature };
  }

  function highlightDetailPane() {
    const elements = Array.from(document.querySelectorAll(detailTextSelector)).filter(element =>
      !element.parentElement?.closest(detailTextSelector) && !element.closest(highlightSkipSelector));
    const primary = elements[0];
    let detailBox = primary?.closest(detailSelector);
    if (detailBox) {
      for (let outer = detailBox.parentElement?.closest(detailSelector); outer; outer = outer.parentElement?.closest(detailSelector)) {
        detailBox = outer;
      }
    } else {
      detailBox = primary?.parentElement || document.querySelector(detailSelector);
    }

    if (!elements.length) {
      if (detailHighlight) unwrapDetailMarks();
      detailHighlight = undefined;
    } else {
      const rules = normalizeHighlightRules(settings.highlightRules);
      const signature = JSON.stringify([rules.positive, rules.negative]);
      const blocks = elements.map(element => ({ element, text: element.textContent }));
      // Mark edits can schedule a scan too; the original text and intact marks keep it read-only.
      const unchanged = detailHighlight?.signature === signature && detailHighlight.blocks.length === blocks.length &&
        blocks.every(({ element, text }, i) => {
          const previous = detailHighlight.blocks[i];
          return previous.element === element && previous.text === text &&
            previous.marks.every(mark => element.contains(mark));
        });
      if (!unchanged) {
        unwrapDetailMarks();
        const positiveTerms = new Map(parseTerms(rules.positive).map(term => [term.toLowerCase(), term]));
        const negativeTerms = new Map(parseTerms(rules.negative).map(term => [term.toLowerCase(), term]));
        const terms = [...new Map([...positiveTerms, ...negativeTerms]).values()].sort((a, b) => b.length - a.length);
        const pattern = terms.length ? new RegExp(terms.map(term => term.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|'), 'gi') : null;
        const positiveHits = new Map();
        const negativeHits = new Map();
        for (const block of blocks) {
          block.marks = pattern ? highlightBlock(block.element, pattern, positiveTerms, negativeTerms, positiveHits, negativeHits) : [];
        }
        detailHighlight = { signature, blocks, positiveHits, negativeHits };
      }
    }
    renderJdBanner(primary, detailBox);
  }

  function clearCard(card) {
    card.element.removeAttribute(hiddenAttribute);
    card.controls?.remove();
    if (opened === card) opened = null;
  }

  function scan() {
    syncRoute();
    cancelAnimationFrame(frame);
    frame = 0;
    if (!route) return;

    const effectiveFilter = tabFilter();
    let readableSalary = false;
    const candidates = new Map();
    for (const element of document.querySelectorAll(cardSelector)) {
      const parent = candidates.get(element.parentElement?.closest(cardSelector));
      if (parent) parent.children++;
      candidates.set(element, { parent, children: 0, covered: false });
    }

    const next = new Map();
    const unknown = [];
    for (const [element, candidate] of candidates) {
      if (candidate.parent?.covered) {
        candidate.covered = true;
        continue;
      }
      // Accept one job only. Sibling card branches may be duplicates or still loading.
      if (candidate.children > 1 || element.closest(`a, button, ${detailSelector}`) ||
          element.matches(listSelector) || element.querySelector(boundarySelector)) continue;
      const id = singleId(element);
      if (!id) continue;
      candidate.covered = true;
      const previous = cards.get(element);
      if (previous && previous.id !== id) clearCard(previous);
      const card = previous?.id === id ? previous : { element, id };
      const info = cardInfo(element, id);
      card.info = info;
      card.companyBlocked = isCompanyBlocked(info.company, settings.blockedCompanies);
      card.filterReason = cardFilterReason({
        title: info.title, area: info.area, salary: info.salary,
        activity: extractActivity(element), tags: cardTags(element),
      }, effectiveFilter);
      card.excluded = isExcluded(info);
      if (!readableSalary) readableSalary = parseSalaryRange(info.salary) !== null;
      next.set(element, card);
      if (!history.has(id) || !hiddenHistory.has(id)) {
        if (!history.has(id)) history.set(id, loading);
        if (!hiddenHistory.has(id)) hiddenHistory.set(id, loading);
        unknown.push(id);
      }
    }
    for (const [element, card] of cards) {
      if (!next.has(element)) clearCard(card);
    }
    cards = next;
    salaryReadable = cards.size === 0 || readableSalary;
    render();
    loadCardStates(unknown);
    highlightDetailPane();
  }

  function schedule() {
    if (route && !frame) frame = requestAnimationFrame(scan);
  }

  function mutationElement(record) {
    return record.target instanceof Element ? record.target : record.target.parentElement;
  }

  function affectsCards(record) {
    const target = mutationElement(record);
    if (target?.closest(uiSelector) || record.attributeName === hiddenAttribute) return false;
    if (target?.closest(detailMutationSelector)) return true;
    const inCard = target && (cards.has(target) || target.closest(cardSelector));
    if (record.type === 'characterData') return inCard && target.closest(cardTextSelector);
    if (record.type === 'attributes') {
      if (record.attributeName === 'class') {
        return inCard || target.querySelector(cardOrDetailSelector) ||
          detailHighlight?.blocks.some(({ element }) => target.contains(element)) ||
          (jdBanner && target.contains(jdBanner.anchor));
      }
      return record.attributeName === 'href' && inCard;
    }
    for (const nodes of [record.addedNodes, record.removedNodes]) {
      for (const node of nodes) {
        if (node instanceof Element && node.matches(uiSelector)) continue;
        if (inCard || (node instanceof Element && (node.matches(cardOrDetailSelector) || node.querySelector(cardOrDetailSelector)))) return true;
      }
    }
    return false;
  }

  const observer = new MutationObserver(records => {
    if (!records.some(record => record.attributeName !== hiddenAttribute && !mutationElement(record)?.closest(uiSelector))) return;
    if (syncRoute() || !route) return;
    // A removed/reinserted card belongs to a new render, even if its ID is unchanged.
    if (opened && records.some(record => Array.prototype.some.call(record.removedNodes, node => node.contains(opened.element)))) {
      opened = null;
      updateQuickStats();
      schedule();
    }
    if (records.some(affectsCards)) schedule();
  });

  function stopRoute() {
    route = null;
    opened = null;
    removeToast();
    cancelAnimationFrame(frame);
    frame = 0;
    observer.disconnect();
    document.removeEventListener('click', onOpen, true);
    document.removeEventListener('auxclick', onOpen, true);
    document.removeEventListener('keydown', onHideShortcut);
    removeJdBanner();
    if (detailHighlight) unwrapDetailMarks();
    detailHighlight = undefined;
    closeHiddenDrawer();
    quickBar?.element.remove();
    quickBar = null;
    for (const card of cards.values()) clearCard(card);
    cards.clear();
    stats = emptyStats;
    hiddenJobs = [];
    salaryReadable = true;
  }

  function updateVaultReady(meta) {
    const ready = isVaultReady(meta);
    if (ready === vaultReady) return false;
    vaultReady = ready;
    vaultVersion++;
    if (ready) {
      scan();
    } else {
      stopRoute();
      lastLocation = currentTab = undefined;
      if (sheet) document.adoptedStyleSheets = document.adoptedStyleSheets.filter(item => item !== sheet);
      sheet = undefined;
    }
    return true;
  }

  function syncRoute() {
    if (!contextAlive()) {
      teardown();
      return false;
    }
    if (!vaultReady) return false;
    const { href, pathname, search } = location;
    if (!route && href === lastLocation) return false;
    const tab = detectActiveTab();
    const tabChanged = tab.key !== currentTab?.key;
    const labelChanged = tab.label !== currentTab?.label;
    currentTab = tab;
    if (href === lastLocation) {
      if (tabChanged) schedule();
      if (tabChanged || labelChanged) updateQuickBar();
      return false;
    }
    lastLocation = href;
    const path = pathname.replace(/\/$/, '');
    let next = null;
    if (routes.has(path)) {
      const query = new URLSearchParams(search);
      for (const key of ['jobId', 'encryptJobId', 'securityId']) query.delete(key);
      query.sort();
      next = `${path}?${query}`;
    }
    if (next === route) {
      if (tabChanged) schedule();
      updateQuickBar();
      return false;
    }
    if (!next) {
      stopRoute();
      return true;
    }
    const wasActive = Boolean(route);
    route = next;
    opened = null;
    removeToast();
    if (!sheet) installStyle();
    if (!wasActive) {
      document.addEventListener('click', onOpen, true);
      document.addEventListener('auxclick', onOpen, true);
      document.addEventListener('keydown', onHideShortcut);
      observer.observe(document, {
        subtree: true, childList: true, characterData: true,
        attributes: true,
      });
    }
    updateQuickBar();
    schedule();
    return true;
  }

  function onOpen(event) {
    if (!contextAlive()) {
      teardown();
      return;
    }
    const middle = event.type === 'auxclick';
    if (event.button !== (middle ? 1 : 0) || !(event.target instanceof Element)) return;
    const target = event.target;
    if (target.closest(uiSelector)) return;
    if (!target.closest(cardSelector)) {
      if (!middle) schedule();
      return;
    }
    syncRoute();
    if (!route) return;
    if (frame) scan();
    let card;
    for (let element = target.closest(cardSelector); element; element = element.parentElement?.closest(cardSelector)) {
      card = cards.get(element);
      if (card) break;
    }
    if (!card || card.element.hasAttribute(hiddenAttribute)) return;
    const action = target.closest(actionSelector);
    if (action && action !== card.element && card.element.contains(action)) return;
    const link = target.closest('a');
    if (link ? !link.matches(linkSelector) || jobId(link.getAttribute('href')) !== card.id : middle) return;
    opened = card;
    saveSeen(card.id, Date.now()).then(saved => {
      if (!saved && route) notify('未能记录已看岗位');
    });
  }

  chrome.storage.onChanged.addListener((changes, area) => {
    if (area !== 'local') return;
    let cardStatesChanged = false;
    let settingsChanged = false;
    let scanChanged = false;
    for (const [key, { newValue }] of Object.entries(changes)) {
      if (settingKeys.includes(key)) {
        settings[key] = newValue;
        settingsChanged = true;
        if (key === 'exclude' || key === 'includeAreas' || key === 'excludeAreas' || key === 'tabFilters' ||
            key === 'highlightRules' || key === 'blockedCompanies') scanChanged = true;
        if (key === 'hideSeen' || key === 'showManualHidden') cardStatesChanged = true;
      } else {
        const isSeen = key.startsWith('seen:');
        if (!isSeen && !key.startsWith('hidden:')) continue;
        const id = key.slice(isSeen ? 5 : 7);
        const stateWrites = isSeen ? writes : hiddenWrites;
        const stateHistory = isSeen ? history : hiddenHistory;
        const write = stateWrites.get(id);
        if (write) write.changed = true;
        if (stateHistory.has(id) || write) stateHistory.set(id, newValue);
        if (isSeen && newValue === undefined && !write && opened?.id === id) opened = null;
        cardStatesChanged = true;
      }
    }
    if (changes[VAULT_META_KEY]) {
      vaultMetaChanged = true;
      if (updateVaultReady(changes[VAULT_META_KEY].newValue)) return;
    }
    if (settingsChanged) updateQuickBar();
    if (scanChanged) schedule();
    else if (cardStatesChanged) render();
  });

  chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
    if (message?.type !== 'stats') return;
    if (vaultReady) scan();
    sendResponse({ ...stats, hiddenJobs, pageKind: pageKind(location.href), currentUrl: location.href, activeTab: currentTab ?? null, salaryReadable });
  });
  window.navigation?.addEventListener('currententrychange', syncRoute);
  window.addEventListener('popstate', syncRoute);
  settingsLoaded = local.get([...settingKeys, VAULT_META_KEY]).then(values => {
    if (!contextAlive()) {
      teardown();
      return;
    }
    for (const key of settingKeys) {
      if (!Object.hasOwn(settings, key)) settings[key] = values[key];
    }
    if (!vaultMetaChanged && updateVaultReady(values[VAULT_META_KEY])) return;
    updateQuickBar();
    schedule();
  }, error => {
    if (!contextAlive()) teardown();
    else console.warn('BOSS找岗助手：未能读取筛选设置', error);
  });
})();
