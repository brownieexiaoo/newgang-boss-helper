(() => {
  'use strict';

  const ORIGIN = 'https://www.zhipin.com';
  if (location.origin !== ORIGIN || window.top !== window) return;

  const isResumeRoute = () =>
    location.origin === ORIGIN &&
    window.top === window &&
    /^\/web\/geek\/resume\/?$/.test(location.pathname);

  const VAULT_META_KEY = globalThis.JobCore?.VAULT_META_KEY || 'newgang:vaultMeta';
  const isVaultReady = meta => typeof globalThis.JobCore?.isVaultReady === 'function'
    ? globalThis.JobCore.isVaultReady(meta)
    : Boolean(meta && meta.permissionState === 'granted' && String(meta.dirName || '').trim());
  const PORT_NAME = 'newgang-resume-panel';
  const UI_ATTR = 'data-boss-job-helper-ui';
  const UI_SELECTOR = `[${UI_ATTR}]`;
  const ENTRY_SELECTOR = `${UI_SELECTOR}.boss-job-helper-resume-entry`;
  const HIDDEN_SELECTOR = `${UI_SELECTOR}, [hidden], [aria-hidden="true"], [inert]`;
  const DIALOG_SELECTOR = 'dialog, [role="dialog"], [aria-modal="true"], .dialog-wrap, .dialog-container, .dialog, .modal, .boss-dialog';
  const EDITOR_SELECTOR = 'form, .item-form, .resume-form, .resume-editor, .resume-edit-form, .resume-item-edit, [data-resume-form]';
  const HEADING_SELECTOR = 'h1, h2, h3, h4, [role="heading"], .title, .item-title, .section-title, .dialog-title, .modal-title, .form-title, .edit-title, [class*="form-title"], [class*="edit-title"]';
  const ACTION_SELECTOR = 'button, a, [role="button"], input[type="submit"], input[type="button"], .btn, [class*="btn"]';
  const PICKER_SELECTOR = 'select, [role="combobox"], [aria-haspopup="listbox"], [aria-autocomplete]:not([aria-autocomplete="none"]), .ui-select, .list-select, .suggest-component, .autocomplete, .date-picker, .datepicker, .date-select, [class*="date-picker"], [class*="suggest-"]';
  const CONTROL_SELECTOR = `input:not([type="hidden"], [type="password"], [type="submit"], [type="button"], [type="reset"], [type="image"]), textarea, [contenteditable]:not([contenteditable="false"]), [role="textbox"], ${PICKER_SELECTOR}`;
  const CREDENTIAL_SELECTOR = 'input[type="password"], [autocomplete*="password"], [autocomplete="one-time-code"]';
  const FIELD_ROW_SELECTOR = '.form-item, .form-row, .form-field, [data-form-field], fieldset';
  const FIELD_LABEL_SELECTOR = 'label, legend, .label, .item-label, .form-label, .form-item-label, [data-field-label]';
  const AUTOSAVE_SELECTOR = '[data-autosave], [data-auto-save], [data-save-on-input], [data-immediate-save], .auto-save';
  const PRIVACY_PATTERN = /隐藏|隐私|保密|屏蔽|不(?:公开|展示|显示)|hide[-_ ]?company|privacy|isPublic/i;

  const SECTIONS = {
    advantage: ['个人优势', /^(?:个人优势|自我评价|个人简介)$/],
    work: ['工作经历', /^(?:工作经历|工作经验)$/],
    internship: ['实习经历', /^(?:实习经历|实习经验)$/],
    project: ['项目经历', /^项目经历$/],
    education: ['教育经历', /^(?:教育经历|教育背景)$/],
    skills: ['专业技能', /^(?:专业技能|技能特长|技能)$/],
    certificate: ['资格证书', /^(?:资格证书|证书|荣誉证书)$/],
    volunteer: ['志愿者经历', /^(?:志愿者(?:服务)?经历|志愿服务(?:经历)?|志愿经历|社团经历|社团\/组织经历)$/],
  };

  const WORK_FIELD_PATTERNS = [
    ['company', /^(?:公司(?:名称)?|企业名称|(?:工作|实习)单位)$/],
    ['role', /^(?:(?:公司|工作|实习)职位|职位(?:名称)?|岗位(?:名称)?|职务)$/],
    ['department', /^(?:部门|所属部门|所在部门)$/],
    ['industry', /^(?:行业|所属行业|公司行业)$/],
    ['skills', /^(?:拥有技能|技能标签|专业技能|工作技能)$/],
    ['period', /^(?:时间|时间段|(?:工作|实习|在职|任职)?(?:开始|结束|起止)?(?:时间|日期|年月)|入职时间|离职时间)$/],
    ['content', /^(?:(?:主要)?工作内容|实习内容|工作描述|工作职责|岗位职责|内容)$/],
    ['achievements', /^(?:(?:工作|实习)?(?:业绩|成果)|主要成就)$/],
  ];

  const SECTION_FIELD_PATTERNS = {
    advantage: [
      ['content', /^(?:个人优势|自我评价|个人简介|内容)$/],
    ],
    skills: [
      ['content', /^(?:专业技能|技能特长|技能描述|技能|内容)$/],
    ],
    work: WORK_FIELD_PATTERNS,
    internship: WORK_FIELD_PATTERNS,
    project: [
      ['name', /^(?:项目(?:名称|名)|名称)$/],
      ['role', /^(?:(?:项目)?角色|担任角色|职责角色)$/],
      ['url', /^(?:(?:项目|作品)?(?:链接|网址)|URL)$/i],
      ['period', /^(?:时间|时间段|(?:项目)?(?:开始|结束|起止)?(?:时间|日期|年月))$/],
      ['description', /^(?:(?:项目)?(?:描述|简介|内容)|描述)$/],
      ['achievements', /^(?:(?:项目)?(?:业绩|成果)|主要成就)$/],
    ],
    education: [
      ['school', /^(?:学校(?:名称)?|毕业院校|就读院校|就读学校|院校)$/],
      ['major', /^(?:专业(?:名称)?|所学专业)$/],
      ['degree', /^(?:学历|学位)$/],
      ['educationType', /^(?:教育类型|学历类型|是否全日制|学习形式|就读方式)$/],
      ['period', /^(?:时间|时间段|(?:在校|就读)?(?:开始|结束|起止)?(?:时间|日期|年月)|入学时间|毕业时间)$/],
      ['experience', /^(?:在校(?:经历|经验|表现)|校园经历)$/],
    ],
    certificate: [
      ['name', /^(?:证书(?:名称|名)|资格证书|名称)$/],
    ],
    volunteer: [
      ['organization', /^(?:(?:组织|社团|机构|项目|志愿项目|公益项目)(?:名称|名)?|服务组织|志愿组织|名称)$/],
      ['role', /^(?:(?:担任)?角色|职务|职位)$/],
      ['period', /^(?:时间|时间段|(?:服务|志愿|活动|项目)?(?:开始|结束|起止)?(?:时间|日期|年月))$/],
      ['description', /^(?:(?:志愿|社团|活动|服务|项目)?(?:描述|简介|内容)|描述)$/],
    ],
  };

  function resolveFieldKey(sectionKey, label) {
    const patterns = SECTION_FIELD_PATTERNS[sectionKey] || [];
    const matches = patterns.filter(([, re]) => re.test(label)).map(([k]) => k);
    return matches.length === 1 ? matches[0] : null;
  }

  const inputValueSetter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set;
  const textareaValueSetter = Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value')?.set;

  let vaultReady = false;
  let vaultMetaChanged = false;
  let route = false;
  let panelEnabled;
  let panelSync = Promise.resolve();
  let session = null;
  let entry = null;
  let sheet = null;
  let mountFrame = 0;
  let mountObserver = null;

  function contextAlive() {
    try {
      return Boolean(chrome.runtime?.id);
    } catch {
      return false;
    }
  }

  function isVisible(node) {
    if (!node?.isConnected || node.closest(HIDDEN_SELECTOR)) return false;
    if (node.checkVisibility) {
      return node.checkVisibility({ visibilityProperty: true, opacityProperty: true, checkVisibilityCSS: true, checkOpacity: true });
    }
    const view = node.ownerDocument?.defaultView;
    return Boolean(node.getClientRects().length && view?.getComputedStyle(node).visibility === 'visible');
  }

  function visible(root, selector) {
    return [...root.querySelectorAll(selector)].filter(isVisible);
  }

  function text(node) {
    return (node?.innerText ?? node?.textContent ?? '').trim();
  }

  function compact(value) {
    return String(value ?? '').replace(/\s+/g, ' ').trim();
  }

  function actionText(node) {
    return compact(node.getAttribute('aria-label') || (node.matches('input') ? node.value : text(node)));
  }

  function createElement(tag, className, label = '') {
    const node = document.createElement(tag);
    node.className = className;
    node.setAttribute(UI_ATTR, '');
    if (label) node.textContent = label;
    return node;
  }

  // ---- Lightweight Page Entry Button ----

  function createEntry() {
    sheet = new CSSStyleSheet();
    sheet.replaceSync(`
      ${ENTRY_SELECTOR} {
        display: inline-flex; align-items: center; flex-wrap: wrap; gap: 6px 8px; vertical-align: middle;
        margin-inline-start: 12px; color: #1F1F23;
        font: 13px/1.4 -apple-system, BlinkMacSystemFont, "SF Pro Text", "PingFang SC", "Hiragino Sans GB", sans-serif;
        -webkit-font-smoothing: antialiased;
      }
      ${ENTRY_SELECTOR}.is-fixed {
        position: fixed; z-index: 1000; inset: auto 24px 28px auto; max-width: min(320px, calc(100vw - 40px));
        justify-content: end; margin: 0; padding: 6px;
        border: 1px solid rgba(23, 23, 23, 0.08); border-radius: 14px;
        background: #FFFFFF;
        box-shadow: 0 1px 2px rgba(0, 0, 0, 0.05), 0 8px 24px rgba(0, 0, 0, 0.08);
      }
      ${ENTRY_SELECTOR} button {
        display: inline-flex; align-items: center; gap: 6px;
        min-height: 32px; padding: 0 14px; margin: 0;
        border: 1px solid #009BFF; border-radius: 999px;
        background: #009BFF; color: #FFFFFF; font: inherit; font-weight: 600; letter-spacing: -0.01em;
        box-shadow: none; cursor: pointer;
        transition: background-color 0.14s ease, border-color 0.14s ease, transform 0.1s ease;
      }
      ${ENTRY_SELECTOR} button::before {
        content: ''; width: 6px; height: 6px; border-radius: 50%; background: rgba(255, 255, 255, 0.92); flex: none;
      }
      ${ENTRY_SELECTOR} button:hover { background: #008AE8; border-color: #008AE8; color: #FFFFFF; }
      ${ENTRY_SELECTOR} button:active { background: #007AD1; border-color: #007AD1; transform: scale(0.985); }
      ${ENTRY_SELECTOR} button:focus-visible { outline: 2px solid #009BFF; outline-offset: 2px; }
      ${ENTRY_SELECTOR} [role="status"] {
        max-width: 32ch; padding: 5px 10px; border: 1px solid rgba(23, 23, 23, 0.08); border-radius: 10px;
        background: #FFFFFF; color: #1F1F23; font-size: 12px; line-height: 1.45; overflow-wrap: anywhere;
      }
      ${ENTRY_SELECTOR}.is-fixed [role="status"] {
        background: #F5F5F7; border-color: rgba(23, 23, 23, 0.08);
      }
      ${ENTRY_SELECTOR} [role="status"]:empty { position: absolute; width: 0; height: 0; padding: 0; border: 0; overflow: hidden; }
    `);
    document.adoptedStyleSheets = [...document.adoptedStyleSheets, sheet];
    const wrapper = createElement('span', 'boss-job-helper-resume-entry');
    const button = createElement('button', 'boss-job-helper-resume-open', '新岗 · 简历回填');
    const status = createElement('span', 'boss-job-helper-resume-status');
    status.setAttribute('role', 'status');
    button.type = 'button';
    button.addEventListener('click', async () => {
      if (!contextAlive()) { teardown(); return; }
      if (!vaultReady || !isResumeRoute()) return;
      status.textContent = '';
      try {
        const result = await chrome.runtime.sendMessage({ type: 'resume:openSidePanel' });
        if (entry !== wrapper || !isResumeRoute()) return;
        if (!result?.ok) {
          status.textContent = result?.reason || '当前浏览器不支持侧栏（需 Chrome 114+ 或 Edge 114+）';
        }
      } catch {
        if (!contextAlive()) teardown();
        else if (entry === wrapper) status.textContent = '未能打开简历侧栏，请重试。';
      }
    });
    wrapper.append(button, status);
    return wrapper;
  }

  function findResumeTitleAnchor() {
    const pattern = /^(?:我的在线简历|我的简历|在线简历|简历编辑|个人简历)$/;
    for (const node of visible(document, 'h1, h2, h3, [role="heading"], .resume-title, .resume-header .title, .title, span, div')) {
      if (node.closest(UI_SELECTOR) || node.closest(DIALOG_SELECTOR)) continue;
      if (node.childElementCount > 1) continue;
      if (pattern.test(compact(text(node)))) return node;
    }
    return null;
  }

  function stopMountObserver() {
    mountObserver?.disconnect();
    mountObserver = null;
  }

  function mountEntry() {
    mountFrame = 0;
    if (!route || !isResumeRoute()) return;
    if (!contextAlive()) { teardown(); return; }
    entry ??= createEntry();
    const title = findResumeTitleAnchor();
    entry.classList.toggle('is-fixed', !title);
    if (title) {
      if (entry.previousElementSibling !== title) title.after(entry);
      stopMountObserver();
    } else {
      if (entry.parentElement !== document.body) document.body.append(entry);
      if (!mountObserver && document.body) {
        mountObserver = new MutationObserver(() => {
          if (!route || !isResumeRoute()) { stopMountObserver(); return; }
          if (!mountFrame) mountFrame = requestAnimationFrame(mountEntry);
        });
        mountObserver.observe(document.body, { childList: true, subtree: true });
      }
    }
  }

  function syncSidePanel(enabled) {
    if (panelEnabled === enabled) return;
    panelEnabled = enabled;
    panelSync = panelSync.then(() => {
      if (panelEnabled === enabled && contextAlive()) {
        return chrome.runtime.sendMessage({ type: 'resume:syncSidePanel', enabled });
      }
    }).catch(() => {
      if (!contextAlive()) teardown();
    });
  }

  // ---- Active Form Inspection & Safe Field Fill ----

  function sectionFromHeading(heading) {
    const match = /^(新增|添加|编辑|修改)?\s*(.+)$/.exec(heading);
    if (!match) return null;
    for (const [key, [, pattern]] of Object.entries(SECTIONS)) {
      if (pattern.test(match[2])) {
        return {
          key,
          mode: /^(?:新增|添加)$/.test(match[1]) ? 'create' : match[1] ? 'edit' : null,
        };
      }
    }
    return null;
  }

  function leafActions(box) {
    const raw = visible(box, ACTION_SELECTOR).filter(
      (node) => !node.closest(CONTROL_SELECTOR) && actionText(node).length <= 12
    );
    return raw.filter((node) => !raw.some((other) => other !== node && node.contains(other)));
  }

  function enabledControl(node) {
    return !node.matches(':disabled, [readonly]') && !node.closest('[aria-disabled="true"], [aria-readonly="true"]');
  }

  function findFormHeading(box) {
    for (const node of visible(box, `${HEADING_SELECTOR}, [class*="title"], div, span, p`)) {
      if (node.childElementCount > 1 || node.closest(CONTROL_SELECTOR) || node.closest(ACTION_SELECTOR)) continue;
      const t = compact(text(node));
      if (!t || t.length > 20) continue;
      const parsed = sectionFromHeading(t);
      if (parsed?.mode) return parsed;
    }
    return null;
  }

  function findActiveFormCandidate() {
    const containers = new Set(visible(document, `${EDITOR_SELECTOR}, ${DIALOG_SELECTOR}`));

    for (const heading of visible(document, `${HEADING_SELECTOR}, [class*="title"], div, span, p`)) {
      if (heading.childElementCount > 1 || heading.closest(CONTROL_SELECTOR) || heading.closest(ACTION_SELECTOR)) continue;
      const label = compact(text(heading));
      if (!label || label.length > 20) continue;
      const parsed = sectionFromHeading(label);
      if (!parsed?.mode) continue;
      for (let box = heading.parentElement; box && box !== document.body; box = box.parentElement) {
        if (!isVisible(box)) break;
        const hasControl = visible(box, CONTROL_SELECTOR).some((n) => enabledControl(n) && !n.closest(CREDENTIAL_SELECTOR));
        if (!hasControl) continue;
        const actions = leafActions(box);
        if (actions.some((n) => /^(?:保存|保存修改|确认保存|完成|取消)$/.test(actionText(n)))) {
          containers.add(box);
          break;
        }
      }
    }

    const candidates = [];
    for (const element of containers) {
      const heading = findFormHeading(element);
      const key = heading?.key ?? null;
      if (!key) continue;
      const controls = visible(element, CONTROL_SELECTOR).filter(
        (n) => enabledControl(n) && !n.closest(CREDENTIAL_SELECTOR)
      );
      if (!controls.length) continue;
      const actions = leafActions(element);
      const save = actions.filter((n) => /^(?:保存|保存修改|确认保存|完成)$/.test(actionText(n)));
      const cancel = actions.filter((n) => actionText(n) === '取消');
      if (save.length !== 1 || cancel.length !== 1) continue;
      if (element.matches(AUTOSAVE_SELECTOR) || element.querySelector('[data-autosave="true"], [data-auto-save="true"]')) continue;
      candidates.push({ element, key, mode: heading.mode || 'edit', controls });
    }

    // Keep innermost containers if nested
    const innermost = candidates.filter(
      (form) => !candidates.some((other) => other !== form && form.element.contains(other.element))
    );
    return innermost.length === 1 ? innermost[0] : null;
  }

  function cleanLabel(value) {
    return compact(value)
      .replace(/^[*＊\s]+|(?:[（(](?:选填|必填)[)）]|[*＊:：\s])+$/g, '')
      .replace(/\s+/g, '');
  }

  function controlLabel(control, formEl) {
    const aria = control.getAttribute('aria-label');
    if (aria) return cleanLabel(aria);
    const associated = [...(control.labels ?? [])].find((n) => formEl.contains(n) && isVisible(n));
    if (associated) return cleanLabel(text(associated));
    const row = control.closest(FIELD_ROW_SELECTOR);
    if (row && row !== formEl && formEl.contains(row)) {
      const lbl = visible(row, FIELD_LABEL_SELECTOR).find(
        (n) => !n.closest(CONTROL_SELECTOR) && (!n.control || n.control === control)
      );
      const t = cleanLabel(text(lbl));
      if (t) return t;
    }
    for (let scope = control.parentElement, depth = 0; scope && scope !== formEl && formEl.contains(scope) && depth < 4; scope = scope.parentElement, depth++) {
      const siblingControls = visible(scope, CONTROL_SELECTOR).filter((n) => !n.closest(CREDENTIAL_SELECTOR));
      if (siblingControls.length > 2) break;
      const cand = visible(scope, `${FIELD_LABEL_SELECTOR}, h3, h4, h5, span, div, p`).find(
        (n) =>
          !n.contains(control) &&
          !control.contains(n) &&
          !n.closest(CONTROL_SELECTOR) &&
          !n.closest(ACTION_SELECTOR) &&
          n.childElementCount <= 1 &&
          cleanLabel(text(n)).length >= 2 &&
          cleanLabel(text(n)).length <= 16 &&
          !/^请(?:输入|填写|选择)/.test(cleanLabel(text(n)))
      );
      if (cand) return cleanLabel(text(cand));
    }
    return '';
  }

  function readControlValue(control) {
    if (typeof control.value === 'string') return control.value;
    if (control.isContentEditable || control.matches('[role="textbox"]')) return text(control);
    return '';
  }

  function inspectActiveForm(active) {
    const candidate = findActiveFormCandidate();
    if (!candidate) {
      active.form = null;
      return null;
    }
    const prev = active.form;
    const same = prev?.element === candidate.element && prev.key === candidate.key && prev.mode === candidate.mode;
    const binding = same
      ? prev
      : { element: candidate.element, key: candidate.key, mode: candidate.mode, id: crypto.randomUUID(), controlsByKey: new Map() };
    active.form = binding;

    const controlsByKey = new Map();
    const ambiguousKeys = new Set();
    const fields = [];
    const seenControls = new Set(candidate.controls);

    for (const control of seenControls) {
      if (!control.matches('input, textarea, select, [contenteditable]') &&
        candidate.controls.some((other) => other !== control && control.contains(other))) {
        continue;
      }
      if (control.parentElement?.closest('[contenteditable="true"]') &&
        seenControls.has(control.parentElement.closest('[contenteditable="true"]'))) {
        continue;
      }
      const label = controlLabel(control, candidate.element);
      if (PRIVACY_PATTERN.test(`${label} ${control.id} ${control.getAttribute('name') ?? ''}`)) continue;

      let key = resolveFieldKey(candidate.key, label);
      if (!key && !label && (candidate.key === 'advantage' || candidate.key === 'skills') && (control.matches('textarea') || control.isContentEditable)) {
        key = 'content';
      }
      if (!key) continue;

      const isPicker =
        key === 'period' ||
        key === 'industry' ||
        key === 'degree' ||
        key === 'educationType' ||
        key === 'skills' ||
        Boolean(control.closest(PICKER_SELECTOR)) ||
        control.hasAttribute('list');
      const isNativeText =
        control.matches('textarea') ||
        (control.matches('input') && (control.type === 'text' || (key === 'url' && control.type === 'url')));
      const isRichText =
        !isNativeText &&
        (control.isContentEditable || control.matches('[role="textbox"]'));
      const writable = !isPicker && (isNativeText || isRichText) && !control.closest(AUTOSAVE_SELECTOR);

      if (controlsByKey.has(key)) {
        if (key !== 'period') {
          ambiguousKeys.add(key);
          const existing = controlsByKey.get(key);
          existing.writable = false;
          existing.ambiguous = true;
        }
      } else {
        controlsByKey.set(key, {
          control,
          key,
          label: label || key,
          controlType: isRichText ? 'richtext' : isNativeText ? control.localName : 'picker',
          writable,
          ambiguous: false,
          maxLength: control.maxLength >= 0 ? control.maxLength : null,
        });
      }
    }

    for (const key of ambiguousKeys) {
      const existing = controlsByKey.get(key);
      if (existing) {
        existing.writable = false;
        existing.ambiguous = true;
      }
    }

    binding.controlsByKey = controlsByKey;
    for (const info of controlsByKey.values()) {
      fields.push({
        key: info.key,
        label: info.label,
        controlType: info.controlType,
        writable: info.writable,
        maxLength: info.maxLength,
        hasValue: Boolean(readControlValue(info.control).trim()),
      });
    }

    return {
      formInstanceId: binding.id,
      section: binding.key,
      sectionLabel: SECTIONS[binding.key]?.[0] ?? binding.key,
      mode: binding.mode,
      fields,
    };
  }

  function writeTextToControl(control, value) {
    if (control.matches('textarea')) {
      textareaValueSetter?.call(control, value);
      control.focus();
      control.dispatchEvent(new Event('input', { bubbles: true }));
      control.dispatchEvent(new Event('change', { bubbles: true }));
      return;
    }
    if (control.matches('input')) {
      inputValueSetter?.call(control, value);
      control.focus();
      control.dispatchEvent(new Event('input', { bubbles: true }));
      control.dispatchEvent(new Event('change', { bubbles: true }));
      return;
    }
    if (control.isContentEditable) {
      control.focus();
      control.textContent = value;
      let ev;
      try {
        ev = new InputEvent('input', { bubbles: true, inputType: 'insertText', data: value });
      } catch {
        ev = new Event('input', { bubbles: true });
      }
      control.dispatchEvent(ev);
      control.dispatchEvent(new Event('change', { bubbles: true }));
    }
  }

  function waitFrame() {
    return new Promise((resolve) => {
      const id = requestAnimationFrame(done);
      const t = setTimeout(done, 80);
      function done() {
        cancelAnimationFrame(id);
        clearTimeout(t);
        resolve();
      }
    });
  }

  async function fillActiveForm(active, { requestId, formInstanceId, fields }) {
    const live = inspectActiveForm(active);
    if (!live || live.formInstanceId !== formInstanceId || !active.form) {
      send(active, {
        type: 'form:filled',
        requestId,
        ok: false,
        message: '左侧表单已关闭或切换，请确认后再点填入。',
        filled: [],
        manual: [],
        failed: [],
        activeForm: live,
      });
      return;
    }

    const binding = active.form;
    const filled = [];
    const manual = [];
    const failed = [];

    for (const item of Array.isArray(fields) ? fields : []) {
      const value = String(item?.value ?? '').trim();
      if (!value) continue;
      const target = binding.controlsByKey.get(item.key);
      if (!target) {
        manual.push({ key: item.key, label: item.label || item.key, value, reason: '表单未找到该字段，请手动参考' });
        continue;
      }
      if (target.ambiguous) {
        failed.push({ key: item.key, label: target.label, value, reason: '表单存在多个同名控件，已跳过自动写入，请手动复制粘贴' });
        continue;
      }
      if (!target.writable) {
        manual.push({ key: item.key, label: target.label, value, reason: '日期或下拉选项请在左侧手动选择' });
        continue;
      }
      if (target.maxLength !== null && value.length > target.maxLength) {
        failed.push({
          key: item.key,
          label: target.label,
          value,
          reason: `超出字数上限（${value.length}/${target.maxLength}），未截断，请先精简`,
        });
        continue;
      }
      try {
        writeTextToControl(target.control, value);
        await waitFrame();
        if (!sessionAlive(active)) return;
        const readBack = readControlValue(target.control).trim();
        if (readBack === value || readBack.replace(/\s+/g, ' ') === value.replace(/\s+/g, ' ')) {
          filled.push({ key: item.key, label: target.label });
        } else {
          failed.push({ key: item.key, label: target.label, value, reason: '控件未接受自动写入，请点击复制手动粘贴' });
        }
      } catch {
        failed.push({ key: item.key, label: target.label, value, reason: '写入失败，请点击复制手动粘贴' });
      }
    }

    if (!sessionAlive(active)) return;
    send(active, {
      type: 'form:filled',
      requestId,
      ok: filled.length > 0 || (manual.length > 0 && failed.length === 0),
      filled,
      manual,
      failed,
      activeForm: inspectActiveForm(active),
    });
  }

  // ---- Session & Route Lifecycle ----

  function sessionAlive(active) {
    if (!contextAlive()) { teardown(); return false; }
    return vaultReady && session === active && isResumeRoute();
  }

  function send(active, message) {
    if (!sessionAlive(active)) return false;
    try {
      active.port.postMessage({ ...message, sessionId: active.id });
      return true;
    } catch {
      stopSession(active);
      return false;
    }
  }

  function sameForm(a, b) {
    if (!a || !b) return a === b;
    return (
      a.formInstanceId === b.formInstanceId &&
      a.section === b.section &&
      a.mode === b.mode &&
      a.fields.length === b.fields.length &&
      a.fields.every((f, i) => f.key === b.fields[i].key && f.writable === b.fields[i].writable && f.hasValue === b.fields[i].hasValue)
    );
  }

  function scheduleFormSync(active) {
    if (session !== active || active.frame) return;
    active.frame = requestAnimationFrame(() => {
      active.frame = 0;
      if (!sessionAlive(active)) return;
      mountEntry();
      const next = inspectActiveForm(active);
      if (sameForm(active.lastForm, next)) return;
      active.lastForm = next;
      send(active, { type: 'form:state', activeForm: next });
    });
  }

  function stopSession(active, disconnect = true) {
    if (!active || session !== active) return;
    session = null;
    cancelAnimationFrame(active.frame);
    active.observer.disconnect();
    active.form = null;
    if (contextAlive()) {
      active.port.onMessage.removeListener(active.onMessage);
      active.port.onDisconnect.removeListener(active.onDisconnect);
      if (disconnect) active.port.disconnect();
    }
  }

  function stopRoute() {
    if (!route) return;
    const active = session;
    if (active && contextAlive()) {
      try {
        active.port.postMessage({ type: 'route:left', sessionId: active.id });
      } catch {
        // Ignore
      }
    }
    route = false;
    stopMountObserver();
    stopSession(active);
    cancelAnimationFrame(mountFrame);
    mountFrame = 0;
    entry?.remove();
    entry = null;
    if (sheet) document.adoptedStyleSheets = document.adoptedStyleSheets.filter((s) => s !== sheet);
    sheet = null;
    if (contextAlive()) syncSidePanel(false);
  }

  function teardown() {
    stopRoute();
    window.navigation?.removeEventListener('currententrychange', syncRoute);
    window.removeEventListener('popstate', syncRoute);
    window.removeEventListener('pagehide', stopRoute);
    window.removeEventListener('pageshow', syncRoute);
  }

  let wasResumeUrl = false;

  function refreshVaultStatus() {
    if (!contextAlive()) return;
    chrome.runtime.sendMessage({ type: 'vault:getStatus' }).then((res) => {
      const ready = isVaultReady(res?.meta);
      if (ready === vaultReady) return;
      vaultReady = ready;
      syncRoute();
    }, () => {});
  }

  function syncRoute() {
    if (!contextAlive()) { teardown(); return; }
    const onResume = isResumeRoute();
    if (!onResume) {
      wasResumeUrl = false;
      stopRoute();
      return;
    }
    if (!wasResumeUrl) {
      wasResumeUrl = true;
      refreshVaultStatus();
    }
    if (!vaultReady) {
      stopRoute();
      syncSidePanel(false);
      return;
    }
    if (!route) {
      route = true;
      syncSidePanel(true);
      mountEntry();
      return;
    }
    if (session) scheduleFormSync(session);
    else if (!mountFrame) mountFrame = requestAnimationFrame(mountEntry);
  }

  chrome.runtime.onConnect.addListener((port) => {
    if (port.name !== PORT_NAME || !contextAlive() || port.sender?.id !== chrome.runtime.id || !route || !isResumeRoute()) {
      return;
    }
    stopSession(session);
    const active = {
      port,
      id: crypto.randomUUID(),
      frame: 0,
      form: null,
      lastForm: null,
    };
    active.observer = new MutationObserver((records) => {
      if (!sessionAlive(active)) return;
      for (const rec of records) {
        const node = rec.target instanceof Element ? rec.target : rec.target.parentElement;
        if (node?.closest(UI_SELECTOR)) continue;
        scheduleFormSync(active);
        return;
      }
    });
    active.onMessage = (msg) => {
      if (!sessionAlive(active) || !msg || (msg.sessionId && msg.sessionId !== active.id)) return;
      if (msg.type === 'form:refresh') {
        active.lastForm = inspectActiveForm(active);
        send(active, { type: 'form:state', requestId: msg.requestId, activeForm: active.lastForm });
      } else if (msg.type === 'form:fill') {
        fillActiveForm(active, msg);
      }
    };
    active.onDisconnect = () => {
      stopSession(active, false);
      if (!contextAlive()) teardown();
    };
    session = active;
    port.onMessage.addListener(active.onMessage);
    port.onDisconnect.addListener(active.onDisconnect);
    if (document.body) {
      active.observer.observe(document.body, {
        subtree: true,
        childList: true,
        attributes: true,
        attributeFilter: ['class', 'style', 'hidden', 'inert', 'open', 'aria-hidden'],
      });
    }
    active.lastForm = inspectActiveForm(active);
    send(active, { type: 'session:ready', activeForm: active.lastForm });
  });

  window.navigation?.addEventListener('currententrychange', syncRoute);
  window.addEventListener('popstate', syncRoute);
  window.addEventListener('pagehide', stopRoute);
  window.addEventListener('pageshow', syncRoute);
  chrome.runtime.onMessage?.addListener((message) => {
    if (message?.type !== 'vault:statusChanged') return;
    vaultMetaChanged = true;
    const ready = isVaultReady(message.meta);
    if (ready === vaultReady) return;
    vaultReady = ready;
    syncRoute();
  });
  chrome.runtime.sendMessage({ type: 'vault:getStatus' }).then(res => {
    if (!vaultMetaChanged) vaultReady = isVaultReady(res?.meta);
    syncRoute();
  }, syncRoute);
})();
