(() => {
  'use strict';

  if (location.hostname !== 'www.zhipin.com') return;

  const { normalizeGreetingTemplates, renderGreetingTemplate } = globalThis.JobCore;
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
  const citySelector = '.city, .city-name, .job-area, [class*="location"], [class*="position-city"]';
  const salaryPattern = /^(?:薪资[:：]\s*)?(?:面议|薪资面议|(?:[¥￥]\s*)?\d+(?:\.\d+)?\s*[kK千万元]?(?:\s*[-~–—至]\s*\d+(?:\.\d+)?\s*[kK千万元]?)?(?:\s*(?:[·×xX/]\s*)?(?:\d+薪|[年月日天时]))?\+?)$/;
  const cityPattern = /^(?:北京|上海|广州|深圳|杭州|成都|武汉|南京|苏州|天津|重庆|西安|长沙|郑州|青岛|宁波|合肥|福州|厦门|济南|东莞|佛山|昆明|大连|沈阳|无锡|珠海|南昌|贵阳|南宁|太原|哈尔滨|长春|石家庄|[\p{Script=Han}]{2,12}(?:市|区|县|省|镇|特别行政区))(?:[·・/／]\s*[\p{Script=Han}]{1,12})*$/u;
  const companySuffix = /(?:公司|集团|企业|工作室|研究院|事务所|银行|商行|合作社)$/;
  const uiAttribute = 'data-boss-job-helper-ui';
  const uiSelector = `[${uiAttribute}]`;
  const barSelector = `${uiSelector}.boss-job-helper-chat-bar`;
  const storageKey = 'greetingTemplates';
  const storage = chrome.storage.local;
  const VAULT_META_KEY = globalThis.JobCore?.VAULT_META_KEY || 'newgang:vaultMeta';
  const isVaultReady = meta => typeof globalThis.JobCore?.isVaultReady === 'function'
    ? globalThis.JobCore.isVaultReady(meta)
    : Boolean(meta && meta.permissionState === 'granted' && String(meta.dirName || '').trim());

  let vaultReady = false;
  let vaultMetaChanged = false;
  let templates;
  let requestedTemplates = false;
  let renderedTemplates;
  let bar;
  let status;
  let statusTimer;
  let mountFrame = 0;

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
        const text = elementText(element);
        if (text) return text;
      }
    }
    return '';
  }

  function extractChatContext(input) {
    const conversation = input.closest('.chat-conversation');
    const header = document.querySelector('.conversation-header');
    const headers = (conversation
      ? [conversation.querySelector('.top-info-content'), conversation.querySelector('.base-info'),
        conversation.querySelector('.position-content'), conversation.querySelector('.conversation-header') || header,
        conversation]
      : [document.querySelector('.chat-conversation .top-info-content'),
        document.querySelector('.chat-conversation .base-info'),
        document.querySelector('.chat-conversation .position-content'),
        header, document.querySelector('.chat-conversation')]
    ).filter(Boolean);
    const city = firstText(headers, citySelector);
    const isMetadata = text => text === city || salaryPattern.test(text) || cityPattern.test(text);
    const jobLines = firstText(headers, jobSelector).split(/\r?\n/).map(line => line.trim()).filter(Boolean);
    while (jobLines.length > 1 && isMetadata(jobLines.at(-1))) jobLines.pop();

    let company = firstText(headers, companySelector);
    if (!company) {
      for (const scope of headers) {
        const base = scope.matches('.base-info') ? scope : scope.querySelector('.base-info');
        const second = base?.querySelectorAll('span:not(:has(span))')[1];
        if (!second) continue;
        const text = elementText(second);
        if (text && !isMetadata(text) && !second.closest(citySelector) && (
          companySuffix.test(text) || second.closest('[class*="company"], [class*="employer"], [class*="enterprise"]')
        )) {
          company = text;
          break;
        }
      }
    }
    return { job: jobLines.join(' '), company };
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

  function createElement(tag, className) {
    const element = document.createElement(tag);
    element.className = className;
    element.setAttribute(uiAttribute, '');
    return element;
  }

  function createBar() {
    const sheet = new CSSStyleSheet();
    sheet.replaceSync(`
      ${barSelector} {
        display: flex; flex-wrap: wrap; align-items: center; gap: 6px 8px;
        box-sizing: border-box; min-width: 0; padding: 8px 10px;
        background: #FAF7F2; border: 1px solid #E6DFD3; border-radius: 10px;
        color: #1B1917; font: 13px/1.4 system-ui, sans-serif;
      }
      ${barSelector} .boss-job-helper-chat-brand {
        display: inline-flex; align-items: center; gap: 6px; margin-inline-end: 2px;
        font-weight: 650; white-space: nowrap;
      }
      ${barSelector} .boss-job-helper-chat-brand svg { flex: none; color: #C63F1B; }
      ${barSelector} .boss-job-helper-chat-pill {
        box-sizing: border-box; min-height: 28px; max-width: 100%; height: auto;
        margin: 0; padding: 3px 10px; border: 1px solid #E6DFD3; border-radius: 999px;
        background: #FFFFFF; color: #1B1917; font: inherit; white-space: normal;
        overflow-wrap: anywhere; cursor: pointer;
        transition: background-color 0.14s ease, border-color 0.14s ease, color 0.14s ease;
      }
      ${barSelector} .boss-job-helper-chat-pill:hover {
        background: #FAF7F2; border-color: #C63F1B; color: #C63F1B;
      }
      ${barSelector} .boss-job-helper-chat-pill:active {
        background: #C63F1B; border-color: #C63F1B; color: #FFFFFF;
      }
      ${barSelector} .boss-job-helper-chat-pill:focus-visible { outline: 2px solid #C63F1B; outline-offset: 1px; }
      @media (prefers-reduced-motion: reduce) {
        ${barSelector} .boss-job-helper-chat-pill { transition: none; }
      }
      ${barSelector} .boss-job-helper-chat-status { color: #65584D; overflow-wrap: anywhere; }
      ${barSelector} .boss-job-helper-chat-status:empty { position: absolute; }
      @media (pointer: coarse) {
        ${barSelector} .boss-job-helper-chat-pill { min-height: 44px; }
      }
    `);
    document.adoptedStyleSheets = [...document.adoptedStyleSheets, sheet];

    bar = createElement('div', 'boss-job-helper-chat-bar');
    bar.setAttribute('role', 'group');
    bar.setAttribute('aria-label', '招呼模板');
    const brand = createElement('span', 'boss-job-helper-chat-brand');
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
    path.setAttribute('d', 'M5 2h6a3 3 0 0 1 3 3v3a3 3 0 0 1-3 3H7l-4 3v-3.8A3 3 0 0 1 2 8V5a3 3 0 0 1 3-3ZM5.5 6.5h5');
    icon.append(path);
    brand.append(icon, '新岗 · 招呼');
    status = createElement('span', 'boss-job-helper-chat-status');
    status.setAttribute('role', 'status');
    bar.append(brand, status);
  }

  function clearStatus() {
    clearTimeout(statusTimer);
    if (status) status.textContent = '';
  }

  function renderPills() {
    while (bar.firstElementChild.nextElementSibling !== status) bar.firstElementChild.nextElementSibling.remove();
    const pills = document.createDocumentFragment();
    for (const tpl of templates) {
      const pill = createElement('button', 'boss-job-helper-chat-pill');
      pill.type = 'button';
      pill.textContent = tpl.name;
      pill.title = tpl.text;
      pill.addEventListener('click', event => {
        event.stopPropagation();
        if (!vaultReady || !isChatRoute()) return;
        const input = findChatInput();
        if (!input) return;
        fillInput(input, renderGreetingTemplate(tpl.text, extractChatContext(input)));
        clearTimeout(statusTimer);
        status.textContent = `已填入「${tpl.name}」，确认后手动发送`;
        statusTimer = setTimeout(clearStatus, 2500);
      });
      pills.append(pill);
    }
    bar.insertBefore(pills, status);
    renderedTemplates = templates;
  }

  function unmountBar() {
    if (!bar?.parentNode) return;
    clearStatus();
    bar.remove();
  }

  function syncBar() {
    mountFrame = 0;
    if (!vaultReady || !isChatRoute() || !templates?.length) {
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

    if (!bar) createBar();
    if (renderedTemplates !== templates) renderPills();
    if (bar.parentElement !== parent || bar.nextElementSibling !== container) {
      clearStatus();
      parent.insertBefore(bar, container);
    }
  }

  function scheduleMount() {
    if (vaultReady && !mountFrame) mountFrame = requestAnimationFrame(syncBar);
  }

  function isHelperNode(node) {
    const element = node.nodeType === Node.ELEMENT_NODE ? node : node.parentElement;
    return Boolean(element?.closest(uiSelector));
  }

  const observer = new MutationObserver(records => {
    if (!templates?.length) return;
    for (const record of records) {
      if (isHelperNode(record.target)) continue;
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
      attributes: true,
      attributeFilter: ['id', 'class', 'contenteditable', 'disabled', 'readonly', 'hidden', 'aria-hidden', 'inert', 'style'],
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
