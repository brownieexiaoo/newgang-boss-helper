(() => {
  'use strict';

  if (location.hostname !== 'www.zhipin.com') return;

  const {
    jobId, normalizeCompanyName, JOB_STAGES, jobStageLabel, normalizeAnnotation,
    normalizeJobRecord, decodeSalaryText, computeJdFingerprint, jobMarkdownFilename, renderJobMarkdown,
    formatDateTime, RESUME_HISTORY_KEY, COPILOT_SETTINGS_KEY = 'copilotSettings', normalizeCopilotSettings,
  } = globalThis.JobCore;
  const storage = chrome.storage.local;
  const VAULT_META_KEY = globalThis.JobCore?.VAULT_META_KEY || 'newgang:vaultMeta';
  const RESUME_PAGE_URL = 'https://www.zhipin.com/web/geek/resume';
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
    caution: ['谨慎投递', 'is-ai-caution'],
    jd_only: ['仅JD拆解', 'is-ai-jdonly'],
  };
  const COPILOT_STAGE_LABELS = {
    queued: '正在排队等待本地 Agent',
    starting: '正在启动本地 Agent',
    running: '本地 Agent 正在分析',
    validating: '正在校验结构化输出',
    repairing: '正在自动修正格式',
  };
  const STAGE_COLORS = {
    saved: '#5C5C62',
    chatted: '#0077CC',
    contacted: '#0077CC',
    applied: '#7C4DFF',
    test: '#A16207',
    interview: '#D95B00',
    offer: '#3F7D20',
    rejected: '#C42B6E',
    closed: '#C42B6E',
  };
  const ACTIVE_STAGE_COUNT = 6;

  const sheet = new CSSStyleSheet();
  sheet.replaceSync(`
    @keyframes bossJobHelperAiPulse {
      0%, 100% { opacity: 1; transform: scale(1); }
      50% { opacity: 0.42; transform: scale(0.8); }
    }
    :host {
      display: block !important;
      width: 100% !important;
      margin: 0 0 12px !important;
      padding: 0 !important;
      box-sizing: border-box !important;
    }
    .boss-job-helper-record-bar, .boss-job-helper-record-popover, .boss-job-helper-history-badge {
      --record-white: #FFFFFF; --record-paper: #FAFAFA; --record-hover: #F5F5F7; --record-active: #F2F2F5;
      --record-rule: rgba(23, 23, 23, 0.08); --record-hairline: #F0F0F3; --record-strong: rgba(23, 23, 23, 0.14);
      --record-ink: #1F1F23; --record-accent: #009BFF; --record-accent-hover: #008AE8;
      --record-cta: #0066B3; --record-cta-hover: #005699;
      --record-ice: #E6F4FF; --record-ice-ink: #0077CC; --record-ice-border: #BFE3FF;
      --record-muted: #5C5C62; --record-subtle: #6E6E73;
      --record-lav-bg: #E8DFFF; --record-lav-fg: #7C4DFF; --record-lav-ink: #5A2ED6;
      --record-sage-bg: #E2F2B8; --record-sage-fg: #3F7D20; --record-sage-ink: #2E6114;
      --record-peach-bg: #FFE4CC; --record-peach-fg: #D95B00; --record-peach-ink: #A34100;
      --record-rose-bg: #FCE0EE; --record-rose-fg: #C42B6E; --record-rose-ink: #9E1D56;
      --record-rose-surface: #FFF6FA; --record-rose-border: rgba(196, 43, 110, 0.18);
      --record-shadow-float: 0 1px 2px rgba(0, 0, 0, 0.05), 0 8px 24px rgba(0, 0, 0, 0.08);
      color: var(--record-ink);
      font-family: -apple-system, BlinkMacSystemFont, "SF Pro Text", "PingFang SC", sans-serif;
      font-size: 13px; line-height: 1.5;
      box-sizing: border-box; text-align: left;
      -webkit-font-smoothing: antialiased;
    }
    .boss-job-helper-record-bar *, .boss-job-helper-record-bar *::before, .boss-job-helper-record-bar *::after {
      box-sizing: border-box;
    }
    .boss-job-helper-record-bar {
      margin: 0; width: 100%; background: var(--record-white);
      border: 1px solid var(--record-rule); border-radius: 14px;
      min-width: 0; box-shadow: none;
    }
    .boss-job-helper-record-row, .boss-job-helper-record-actions, .boss-job-helper-record-pills {
      display: flex; align-items: center; flex-wrap: wrap; gap: 8px;
    }
    .boss-job-helper-record-row {
      display: flex; align-items: center; justify-content: space-between;
      flex-wrap: wrap; gap: 8px 12px; padding: 9px 14px; width: 100%;
    }
    .boss-job-helper-record-head-left, .boss-job-helper-record-head-actions {
      display: flex; align-items: center; flex-wrap: wrap; gap: 8px; min-width: 0;
    }
    .boss-job-helper-record-head-left { flex: 1 1 auto; }
    .boss-job-helper-record-head-actions { flex: 0 1 auto; justify-content: flex-end; margin-inline-start: auto; }
    .boss-job-helper-record-brand {
      display: inline-flex; align-items: center; gap: 6px;
      padding-right: 10px; border-right: 1px solid var(--record-hairline);
      font-size: 13px; font-weight: 700; letter-spacing: -0.02em; color: var(--record-ink); white-space: nowrap;
    }
    .boss-job-helper-record-brand svg { flex: none; display: block; }
    .boss-job-helper-record-pills { gap: 5px; flex-wrap: nowrap; }
    .boss-job-helper-record-pills:not(:has(> :not([hidden]))) { display: none; }
    .boss-job-helper-record-divider { width: 1px; height: 14px; background: var(--record-hairline); flex: none; margin: 0 2px; }
    .boss-job-helper-record-bar :is(button, input, textarea), .boss-job-helper-record-popover :is(button, input:not([type=radio])),
    .boss-job-helper-history-badge { border: 1px solid var(--record-rule); border-radius: 10px; font: inherit;
      font-size: 12.5px; line-height: 1.4; color: var(--record-ink); background: var(--record-white); margin: 0; }
    .boss-job-helper-record-bar button, .boss-job-helper-record-popover button, .boss-job-helper-history-badge {
      min-height: 28px; padding: 3px 11px; border-radius: 999px; cursor: pointer; }
    .boss-job-helper-record-head-actions > button {
      display: inline-flex; align-items: center; gap: 5px; height: 28px; min-height: 28px;
    }
    .boss-job-helper-record-head-actions > button svg { flex: none; opacity: 0.78; }
    .boss-job-helper-record-head-actions > .boss-job-helper-record-toggle,
    .boss-job-helper-record-head-actions > .boss-job-helper-record-dashboard {
      border-color: transparent; background: transparent; color: var(--record-muted);
      font-size: 12.5px; font-weight: 500; padding: 0 10px; border-radius: 999px;
      transition: background-color 0.14s ease, color 0.14s ease;
    }
    .boss-job-helper-record-head-actions > .boss-job-helper-record-toggle:enabled:hover,
    .boss-job-helper-record-head-actions > .boss-job-helper-record-dashboard:enabled:hover {
      border-color: transparent; background: var(--record-hover); color: var(--record-ink);
    }
    .boss-job-helper-record-head-actions > .boss-job-helper-record-toggle[aria-expanded="true"] {
      background: var(--record-active); color: var(--record-ink); font-weight: 600;
    }
    .boss-job-helper-record-bar .boss-job-helper-record-ai {
      display: inline-flex; align-items: center; gap: 6px;
      height: 28px; min-height: 28px; padding: 0 12px;
      border-radius: 999px; font-size: 12.5px; font-weight: 600; line-height: 1;
      white-space: nowrap; font-variant-numeric: tabular-nums;
      box-shadow: none;
      transition: background-color 0.14s ease, border-color 0.14s ease, color 0.14s ease;
    }
    .boss-job-helper-record-bar .boss-job-helper-record-ai svg { opacity: 1; flex: none; }
    .boss-job-helper-record-bar .boss-job-helper-record-ai.is-ai-idle {
      background: var(--record-lav-bg); border-color: rgba(124, 77, 255, 0.22); color: var(--record-lav-fg);
      box-shadow: none;
    }
    .boss-job-helper-record-bar .boss-job-helper-record-ai.is-ai-idle:enabled:hover {
      background: #DDD0FF; border-color: rgba(124, 77, 255, 0.34); color: var(--record-lav-ink);
      box-shadow: none;
    }
    .boss-job-helper-record-bar .boss-job-helper-record-ai.is-ai-idle[aria-expanded="true"] {
      background: var(--record-white); border-color: var(--record-lav-fg); color: var(--record-lav-fg);
      box-shadow: none;
    }
    .boss-job-helper-record-bar .boss-job-helper-record-ai.is-ai-idle[aria-expanded="true"]:enabled:hover {
      background: var(--record-lav-bg); border-color: var(--record-lav-fg); color: var(--record-lav-ink);
      box-shadow: none;
    }
    .boss-job-helper-record-bar .boss-job-helper-record-ai.is-ai-running {
      background: var(--record-lav-bg); border-color: rgba(124, 77, 255, 0.26); color: var(--record-lav-fg);
      box-shadow: none;
    }
    .boss-job-helper-record-bar .boss-job-helper-record-ai.is-ai-running:enabled:hover {
      background: #DDD0FF; border-color: rgba(124, 77, 255, 0.36); color: var(--record-lav-ink);
    }
    .boss-job-helper-record-bar .boss-job-helper-record-ai.is-ai-strong {
      background: var(--record-sage-bg); border-color: rgba(63, 125, 32, 0.22); color: var(--record-sage-fg); box-shadow: none;
    }
    .boss-job-helper-record-bar .boss-job-helper-record-ai.is-ai-strong:enabled:hover {
      background: #D6EC9F; border-color: rgba(63, 125, 32, 0.34); color: var(--record-sage-ink);
    }
    .boss-job-helper-record-bar .boss-job-helper-record-ai.is-ai-stretch {
      background: var(--record-peach-bg); border-color: rgba(217, 91, 0, 0.22); color: var(--record-peach-ink); box-shadow: none;
    }
    .boss-job-helper-record-bar .boss-job-helper-record-ai.is-ai-stretch:enabled:hover {
      background: #FFD7B3; border-color: rgba(217, 91, 0, 0.34); color: var(--record-peach-ink);
    }
    .boss-job-helper-record-bar .boss-job-helper-record-ai.is-ai-caution {
      background: var(--record-rose-bg); border-color: rgba(196, 43, 110, 0.22); color: var(--record-rose-fg); box-shadow: none;
    }
    .boss-job-helper-record-bar .boss-job-helper-record-ai.is-ai-caution:enabled:hover {
      background: #F9CEE3; border-color: rgba(196, 43, 110, 0.34); color: var(--record-rose-ink);
    }
    .boss-job-helper-record-bar .boss-job-helper-record-ai.is-ai-jdonly {
      background: var(--record-ice); border-color: var(--record-ice-border); color: var(--record-ice-ink); box-shadow: none;
    }
    .boss-job-helper-record-bar .boss-job-helper-record-ai.is-ai-jdonly:enabled:hover {
      background: #D9EFFF; border-color: #9DD5FF; color: var(--record-ice-ink);
    }
    .boss-job-helper-ai-pulse {
      width: 6px; height: 6px; border-radius: 50%; background: var(--record-lav-fg); flex: none;
      animation: bossJobHelperAiPulse 1.2s ease-in-out infinite;
    }
    .boss-job-helper-ai-btn-stale {
      font-size: 11px; font-weight: 600; opacity: 0.88;
    }
    .boss-job-helper-ai-btn-chevron {
      font-size: 10px; opacity: 0.78;
    }
    .boss-job-helper-record-bar button:enabled:hover, .boss-job-helper-record-popover button:enabled:hover,
    .boss-job-helper-history-badge:hover { border-color: var(--record-strong); text-decoration: none; }
    .boss-job-helper-record-bar :is(button, input, textarea):focus-visible,
    .boss-job-helper-record-popover :is(button, input):focus-visible, .boss-job-helper-history-badge:focus-visible {
      outline: 2px solid var(--record-accent); outline-offset: 2px; }
    .boss-job-helper-record-bar :disabled, .boss-job-helper-record-popover :disabled { opacity: .52; cursor: default; }
    .boss-job-helper-stage-capsule {
      display: inline-flex; align-items: center; max-width: 100%; min-width: 0;
      border-radius: 999px; border: 0 solid transparent; background: transparent; padding: 0;
      transition: background-color 180ms ease, border-color 180ms ease, padding 180ms ease, box-shadow 180ms ease;
    }
    .boss-job-helper-stage-capsule.is-expanded {
      background: var(--record-white); border: 1px solid var(--record-strong); border-radius: 999px; padding: 3px 5px;
      box-shadow: var(--record-shadow-float);
    }
    .boss-job-helper-stage-trigger-wrap {
      display: grid; grid-template-columns: 1fr; opacity: 1;
      transition: grid-template-columns 200ms cubic-bezier(0.22, 1, 0.36, 1), opacity 140ms ease;
    }
    .boss-job-helper-stage-trigger-inner {
      min-width: 0; overflow: hidden; padding: 3px 2px; margin: -3px -2px;
      transition: padding 180ms ease, margin 180ms ease;
    }
    .boss-job-helper-stage-capsule.is-expanded .boss-job-helper-stage-trigger-wrap {
      grid-template-columns: 0fr; opacity: 0; pointer-events: none;
    }
    .boss-job-helper-stage-capsule.is-expanded .boss-job-helper-stage-trigger-inner {
      padding: 0; margin: 0;
    }
    .boss-job-helper-record-bar .boss-job-helper-stage-trigger {
      display: inline-flex; align-items: center; gap: 7px;
      height: 28px; min-height: 28px; padding: 0 11px; border-radius: 999px;
      font-size: 12.5px; line-height: 1; white-space: nowrap;
      transition: background-color 0.14s ease, border-color 0.14s ease, color 0.14s ease;
    }
    .boss-job-helper-record-bar .boss-job-helper-stage-trigger.is-untracked {
      border: 1px dashed var(--record-strong); background: var(--record-white); color: var(--record-muted); font-weight: 500;
    }
    .boss-job-helper-record-bar .boss-job-helper-stage-trigger.is-untracked:enabled:hover {
      border-color: var(--record-ice-border); background: var(--record-ice); color: var(--record-ice-ink);
    }
    .boss-job-helper-record-bar .boss-job-helper-stage-trigger.is-tracked {
      border: 1px solid var(--record-ice-border); background: var(--record-ice); color: var(--record-ice-ink);
      box-shadow: none;
    }
    .boss-job-helper-record-bar .boss-job-helper-stage-trigger.is-tracked:enabled:hover {
      border-color: #9DD5FF; background: #D9EFFF; color: var(--record-ice-ink); box-shadow: none;
    }
    .boss-job-helper-record-bar .boss-job-helper-stage-trigger:focus-visible {
      outline: 2px solid var(--record-accent); outline-offset: -2px;
    }
    .boss-job-helper-kbd {
      display: inline-flex; align-items: center; justify-content: center;
      min-width: 16px; height: 16px; padding: 0 4px; border-radius: 5px;
      border: 1px solid var(--record-rule); background: var(--record-hover); color: var(--record-muted);
      font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace;
      font-size: 10px; font-weight: 600; line-height: 1; flex: none;
    }
    .boss-job-helper-stage-dot {
      width: 7px; height: 7px; border-radius: 50%; flex: none;
      background: var(--stage-color, #5C5C62);
    }
    .boss-job-helper-stage-current {
      font-size: 12.5px; font-weight: 600; color: var(--record-ice-ink); line-height: 1;
    }
    .boss-job-helper-stage-dots {
      display: inline-flex; align-items: center; gap: 3px; margin-left: 1px; flex: none;
    }
    .boss-job-helper-stage-pip {
      width: 4.5px; height: 4.5px; border-radius: 50%; background: rgba(0, 119, 204, 0.22); flex: none;
      transition: background-color 0.14s ease, opacity 0.14s ease;
    }
    .boss-job-helper-stage-pip.is-filled {
      background: var(--stage-color, #0077CC);
    }
    .boss-job-helper-stage-dots.is-closed .boss-job-helper-stage-pip {
      width: 4px; height: 2px; border-radius: 1px; background: rgba(196, 43, 110, 0.42); opacity: 0.85;
    }
    .boss-job-helper-stage-expand {
      display: grid; grid-template-columns: 0fr; opacity: 0; pointer-events: none;
      min-width: 0; max-width: 100%;
      transition: grid-template-columns 220ms cubic-bezier(0.22, 1, 0.36, 1), opacity 160ms ease;
    }
    .boss-job-helper-stage-capsule.is-expanded .boss-job-helper-stage-expand {
      grid-template-columns: 1fr; opacity: 1; pointer-events: auto;
    }
    .boss-job-helper-stage-expand-inner {
      min-width: 0; overflow: hidden; display: flex; align-items: center; gap: 3px;
    }
    .boss-job-helper-stage-options {
      display: inline-flex; align-items: center; gap: 3px; min-width: 0; max-width: 100%;
      overflow-x: auto; scrollbar-width: none;
    }
    .boss-job-helper-stage-options::-webkit-scrollbar { display: none; }
    .boss-job-helper-record-bar .boss-job-helper-stage-opt {
      display: inline-flex; align-items: center; gap: 4px;
      flex: none; min-height: 24px; height: 24px; padding: 0 9px;
      border: 0; border-radius: 999px; background: transparent;
      color: var(--record-muted); font-size: 12px; font-weight: 500; line-height: 1; white-space: nowrap;
      transition: background-color 0.12s ease, color 0.12s ease;
    }
    .boss-job-helper-record-bar .boss-job-helper-stage-opt:enabled:hover {
      border-color: transparent; background: var(--record-hover); color: var(--record-ink);
    }
    .boss-job-helper-record-bar .boss-job-helper-stage-opt[aria-checked="true"] {
      background: var(--record-ice); color: var(--record-ice-ink); font-weight: 600;
      box-shadow: none;
    }
    .boss-job-helper-record-bar .boss-job-helper-stage-opt[aria-checked="true"]:enabled:hover {
      background: #D9EFFF; color: var(--record-ice-ink);
    }
    .boss-job-helper-record-bar .boss-job-helper-stage-opt:focus-visible {
      outline: 2px solid var(--record-accent); outline-offset: -2px;
    }
    .boss-job-helper-stage-key {
      font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace;
      font-size: 10px; font-weight: 600; line-height: 1; color: var(--record-subtle); opacity: 0.88;
    }
    .boss-job-helper-record-bar .boss-job-helper-stage-opt[aria-checked="true"] .boss-job-helper-stage-key {
      color: var(--record-ice-ink); opacity: 0.82;
    }
    .boss-job-helper-record-bar .boss-job-helper-stage-close {
      display: inline-flex; align-items: center; justify-content: center; flex: none;
      width: 22px; height: 22px; min-height: 22px; padding: 0; margin-left: 2px;
      border: 0; border-radius: 999px; background: var(--record-hover); color: var(--record-muted);
      font-size: 13px; line-height: 1;
      transition: background-color 0.12s ease, color 0.12s ease;
    }
    .boss-job-helper-record-bar .boss-job-helper-stage-close:enabled:hover {
      border-color: transparent; background: var(--record-active); color: var(--record-ink);
    }
    .boss-job-helper-record-bar .boss-job-helper-stage-close:focus-visible {
      outline: 2px solid var(--record-accent); outline-offset: -2px;
    }
    .boss-job-helper-stage-options[aria-disabled="true"] button { cursor: default; }
    @media (prefers-reduced-motion: reduce) {
      .boss-job-helper-stage-capsule,
      .boss-job-helper-stage-trigger-wrap,
      .boss-job-helper-stage-trigger-inner,
      .boss-job-helper-stage-expand { transition: none; }
    }
    .boss-job-helper-record-bar .boss-job-helper-record-primary, .boss-job-helper-record-popover .boss-job-helper-record-primary {
      background: var(--record-cta); border-color: var(--record-cta); color: #FFFFFF; font-weight: 600; border-radius: 999px; }
    .boss-job-helper-record-bar .boss-job-helper-record-primary:enabled:hover,
    .boss-job-helper-record-popover .boss-job-helper-record-primary:enabled:hover {
      background: var(--record-cta-hover); border-color: var(--record-cta-hover); color: #FFFFFF; }
    .boss-job-helper-record-bar .boss-job-helper-record-actions button:not(.boss-job-helper-record-primary):not(.boss-job-helper-record-delete):enabled:hover,
    .boss-job-helper-record-popover button:not(.boss-job-helper-record-primary):enabled:hover {
      background: var(--record-hover); border-color: var(--record-strong); color: var(--record-ink); }
    .boss-job-helper-record-bar .boss-job-helper-record-delete { color: var(--record-rose-fg); border-color: transparent; background: transparent; }
    .boss-job-helper-record-bar .boss-job-helper-record-delete:enabled:hover {
      background: var(--record-rose-bg); border-color: rgba(196, 43, 110, 0.22); color: var(--record-rose-ink); }
    .boss-job-helper-record-pill {
      border: 0; border-radius: 999px; padding: 2px 8px;
      background: var(--record-hover); color: var(--record-muted); font-size: 11.5px; font-weight: 500; white-space: nowrap;
    }
    .boss-job-helper-record-drawer {
      display: grid; gap: 12px; border-top: 1px solid var(--record-hairline); padding: 16px 18px;
      background: var(--record-paper); border-bottom-left-radius: 14px; border-bottom-right-radius: 14px;
    }
    .boss-job-helper-ai-drawer {
      display: flex; flex-direction: column; gap: 12px;
      border-top: 1px solid var(--record-hairline);
      padding: 14px 16px 16px;
      background: var(--record-paper);
      border-bottom-left-radius: 14px; border-bottom-right-radius: 14px;
    }
    .boss-job-helper-ai-controls {
      display: flex; align-items: center; justify-content: space-between;
      gap: 6px 10px; flex-wrap: wrap;
    }
    .boss-job-helper-ai-pickers {
      display: flex; align-items: center; gap: 5px; flex-wrap: wrap; min-width: 0;
    }
    .boss-job-helper-ai-actions {
      display: flex; align-items: center; gap: 6px; flex-wrap: wrap; min-width: 0;
      margin-inline-start: auto;
    }
    .boss-job-helper-ai-sep {
      width: 1px; height: 12px; background: var(--record-hairline); flex: none; margin: 0 2px;
    }
    .boss-job-helper-ai-picker-wrap { position: relative; display: inline-flex; align-items: center; }
    .boss-job-helper-record-bar .boss-job-helper-ai-picker-btn {
      display: inline-flex; align-items: center; gap: 5px;
      max-width: 210px; height: 28px; min-height: 28px; padding: 0 10px;
      border-radius: 999px; border: 1px solid transparent;
      background: transparent; color: var(--record-ink);
      font-size: 12px; line-height: 1;
      transition: background-color 0.14s ease, border-color 0.14s ease, color 0.14s ease;
    }
    .boss-job-helper-record-bar .boss-job-helper-ai-picker-btn:enabled:hover {
      background: var(--record-hover); border-color: transparent;
    }
    .boss-job-helper-record-bar .boss-job-helper-ai-picker-btn[aria-expanded="true"],
    .boss-job-helper-record-bar .boss-job-helper-ai-picker-btn[aria-expanded="true"]:enabled:hover {
      background: var(--record-ice); border-color: var(--record-ice-border); color: var(--record-ice-ink); box-shadow: none;
    }
    .boss-job-helper-record-bar .boss-job-helper-ai-picker-btn.is-empty {
      border: 1px dashed var(--record-strong); color: var(--record-muted);
    }
    .boss-job-helper-record-bar .boss-job-helper-ai-picker-btn.is-empty:enabled:hover {
      background: var(--record-hover); border-color: rgba(23, 23, 23, 0.24); color: var(--record-ink);
    }
    .boss-job-helper-record-bar .boss-job-helper-ai-picker-btn.is-warn {
      background: var(--record-peach-bg); border-color: transparent; color: var(--record-peach-ink);
    }
    .boss-job-helper-record-bar .boss-job-helper-ai-picker-btn.is-warn:enabled:hover {
      background: #FFD7B3; border-color: transparent; color: var(--record-peach-ink);
    }
    .boss-job-helper-ai-picker-label { font-size: 11.5px; font-weight: 500; color: var(--record-muted); flex: none; }
    .boss-job-helper-record-bar .boss-job-helper-ai-picker-btn[aria-expanded="true"] .boss-job-helper-ai-picker-label {
      color: var(--record-ice-ink); opacity: 0.85;
    }
    .boss-job-helper-ai-picker-btn.is-warn .boss-job-helper-ai-picker-label { color: var(--record-peach-ink); opacity: 0.9; }
    .boss-job-helper-ai-picker-value {
      min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-weight: 600;
    }
    .boss-job-helper-ai-picker-chevron { flex: none; font-size: 10px; opacity: 0.7; }
    .boss-job-helper-ai-menu {
      position: absolute; top: calc(100% + 6px); left: 0; z-index: 2147483640;
      width: 272px; max-width: min(310px, calc(100vw - 32px)); max-height: 268px;
      overflow-y: auto; overscroll-behavior: contain;
      padding: 6px; background: var(--record-white);
      border: 1px solid var(--record-rule); border-radius: 14px;
      box-shadow: var(--record-shadow-float);
      display: flex; flex-direction: column; gap: 2px;
    }
    .boss-job-helper-record-bar .boss-job-helper-ai-menu-item {
      width: 100%; display: flex; align-items: center; justify-content: space-between; gap: 8px;
      min-height: 30px; padding: 6px 10px; border: 0; border-radius: 10px;
      background: transparent; color: var(--record-ink); text-align: left;
      font-size: 12.5px; line-height: 1.35;
    }
    .boss-job-helper-record-bar .boss-job-helper-ai-menu-item:enabled:hover {
      background: var(--record-hover); border-color: transparent;
    }
    .boss-job-helper-record-bar .boss-job-helper-ai-menu-item.is-selected {
      background: var(--record-ice); color: var(--record-ice-ink);
    }
    .boss-job-helper-record-bar .boss-job-helper-ai-menu-item.is-selected .boss-job-helper-ai-menu-title,
    .boss-job-helper-record-bar .boss-job-helper-ai-menu-item.is-selected .boss-job-helper-ai-menu-check {
      color: var(--record-ice-ink);
    }
    .boss-job-helper-record-bar .boss-job-helper-ai-menu-item.is-action {
      font-weight: 600; color: var(--record-ice-ink); font-size: 12px;
    }
    .boss-job-helper-ai-menu-main {
      min-width: 0; display: flex; flex-direction: column; gap: 1px;
    }
    .boss-job-helper-ai-menu-title {
      font-size: 12.5px; font-weight: 600; color: var(--record-ink);
      overflow: hidden; text-overflow: ellipsis; white-space: nowrap;
    }
    .boss-job-helper-ai-menu-sub {
      font-size: 11px; color: var(--record-muted); font-variant-numeric: tabular-nums;
    }
    .boss-job-helper-ai-menu-check { flex: none; font-size: 12px; font-weight: 700; color: var(--record-ice-ink); }
    .boss-job-helper-ai-menu-divider { height: 1px; background: var(--record-hairline); margin: 4px 6px; }
    .boss-job-helper-ai-menu-empty { padding: 8px 10px; font-size: 12px; line-height: 1.5; color: var(--record-muted); }
    .boss-job-helper-ai-menu-notice {
      padding: 8px 10px; margin-bottom: 4px; border-radius: 10px;
      background: var(--record-peach-bg); border: 1px solid rgba(217, 91, 0, 0.2); color: var(--record-peach-ink);
      font-size: 11.5px; line-height: 1.45; word-break: break-word;
    }
    .boss-job-helper-record-bar .boss-job-helper-ai-run-btn {
      display: inline-flex; align-items: center; justify-content: center;
      height: 28px; min-height: 28px; padding: 0 13px;
      border-radius: 999px; font-size: 12px; font-weight: 600; line-height: 1;
      white-space: nowrap; box-shadow: none;
      transition: background-color 0.14s ease, border-color 0.14s ease, color 0.14s ease;
    }
    .boss-job-helper-record-bar .boss-job-helper-ai-run-btn.is-secondary {
      background: var(--record-white); border: 1px solid var(--record-strong); color: var(--record-ink); font-weight: 500;
    }
    .boss-job-helper-record-bar .boss-job-helper-ai-run-btn.is-secondary:enabled:hover {
      background: var(--record-hover); border-color: rgba(23, 23, 23, 0.22); color: var(--record-ink);
    }
    .boss-job-helper-record-bar .boss-job-helper-ai-run-btn.is-stop {
      background: var(--record-rose-bg); border: 1px solid rgba(196, 43, 110, 0.22); color: var(--record-rose-fg);
    }
    .boss-job-helper-record-bar .boss-job-helper-ai-run-btn.is-stop:enabled:hover {
      background: #F9CEE3; border-color: var(--record-rose-fg); color: var(--record-rose-ink);
    }
    .boss-job-helper-record-bar .boss-job-helper-ai-dashboard-btn {
      display: inline-flex; align-items: center;
      height: 28px; min-height: 28px; padding: 0 10px;
      border-radius: 999px; border: 1px solid transparent;
      background: transparent; color: var(--record-muted);
      font-size: 12px; font-weight: 500; line-height: 1; white-space: nowrap;
      transition: background-color 0.14s ease, color 0.14s ease;
    }
    .boss-job-helper-record-bar .boss-job-helper-ai-dashboard-btn:enabled:hover {
      border-color: transparent; background: var(--record-hover); color: var(--record-ink);
    }
    .boss-job-helper-ai-body { display: flex; flex-direction: column; gap: 10px; }
    .boss-job-helper-ai-body:empty { display: none; }
    .boss-job-helper-ai-progress-card {
      border: 1px solid rgba(124, 77, 255, 0.18);
      padding: 12px 14px;
      background: var(--record-white); border-radius: 14px;
      display: flex; flex-direction: column; gap: 8px;
    }
    .boss-job-helper-ai-progress-top {
      display: flex; align-items: center; justify-content: space-between; gap: 8px 12px; flex-wrap: wrap;
    }
    .boss-job-helper-ai-progress-head {
      display: inline-flex; align-items: center; gap: 7px;
      font-size: 12.5px; font-weight: 600; color: var(--record-lav-fg);
      font-variant-numeric: tabular-nums;
    }
    .boss-job-helper-ai-progress-stage { font-size: 12px; color: var(--record-muted); }
    .boss-job-helper-ai-progress-track {
      width: 100%; height: 3px; border-radius: 999px; background: var(--record-lav-bg); overflow: hidden;
    }
    .boss-job-helper-ai-progress-fill {
      height: 100%; width: 16%; border-radius: 999px;
      background: var(--record-lav-fg);
      transition: width 0.35s ease;
    }
    .boss-job-helper-ai-progress-note { margin: 0; font-size: 11.5px; color: var(--record-muted); }
    .boss-job-helper-ai-banner {
      display: flex; align-items: center; justify-content: space-between; gap: 8px 10px; flex-wrap: wrap;
      padding: 9px 12px; border-radius: 12px; font-size: 12px; line-height: 1.45;
    }
    .boss-job-helper-ai-banner.is-stale {
      background: var(--record-peach-bg); border: 1px solid rgba(217, 91, 0, 0.2); color: var(--record-peach-ink);
    }
    .boss-job-helper-ai-banner.is-upgrade {
      background: var(--record-ice); border: 1px solid var(--record-ice-border); color: var(--record-ice-ink);
    }
    .boss-job-helper-ai-banner.is-error {
      background: var(--record-rose-surface); border: 1px solid var(--record-rose-border); color: var(--record-rose-fg);
    }
    .boss-job-helper-ai-banner.is-muted {
      background: var(--record-hover); border: 1px solid var(--record-rule); color: var(--record-muted);
    }
    .boss-job-helper-ai-banner-text { flex: 1; min-width: 180px; font-weight: 500; }
    .boss-job-helper-ai-banner-actions { display: flex; align-items: center; gap: 6px; flex-wrap: wrap; }
    .boss-job-helper-record-bar .boss-job-helper-ai-mini-btn {
      display: inline-flex; align-items: center; justify-content: center;
      height: 26px; min-height: 26px; padding: 0 11px;
      border-radius: 999px; font-size: 12px; font-weight: 500; line-height: 1;
      white-space: nowrap; box-shadow: none;
    }
    .boss-job-helper-record-bar .boss-job-helper-ai-mini-btn:not(.boss-job-helper-record-primary):enabled:hover {
      background: var(--record-hover); border-color: var(--record-strong); color: var(--record-ink);
    }
    .boss-job-helper-record-bar .boss-job-helper-ai-mini-btn.boss-job-helper-record-primary {
      font-weight: 600;
    }
    .boss-job-helper-ai-inline-notice {
      border-top: 1px solid var(--record-hairline);
      padding: 10px 2px 0;
      display: flex; align-items: center; justify-content: space-between;
      gap: 8px 12px; flex-wrap: wrap;
    }
    .boss-job-helper-ai-inline-notice-text {
      flex: 1 1 200px; margin: 0; font-size: 12px; line-height: 1.5; color: var(--record-muted);
    }
    .boss-job-helper-ai-inline-notice-text strong {
      font-weight: 600; color: var(--record-ink);
    }
    .boss-job-helper-ai-inline-notice.is-warn .boss-job-helper-ai-inline-notice-text strong {
      color: var(--record-peach-ink);
    }
    .boss-job-helper-ai-inline-notice-actions {
      display: flex; align-items: center; gap: 6px; flex-wrap: wrap; flex: none;
    }
    .boss-job-helper-ai-result { display: flex; flex-direction: column; gap: 10px; }
    .boss-job-helper-ai-sheet {
      background: var(--record-white);
      border: 1px solid var(--record-rule);
      border-radius: 16px;
      padding: 18px 20px;
      box-shadow: none;
      display: flex; flex-direction: column; gap: 14px;
    }
    .boss-job-helper-ai-verdict-section { display: flex; flex-direction: column; gap: 8px; }
    .boss-job-helper-ai-verdict-head { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; }
    .boss-job-helper-ai-verdict {
      display: inline-flex; align-items: center; gap: 6px;
      padding: 3px 10px; border-radius: 999px;
      font-size: 12.5px; font-weight: 600; line-height: 1.3;
      background: var(--verdict-bg, var(--record-hover));
      color: var(--verdict-color, var(--record-muted));
    }
    .boss-job-helper-ai-verdict.is-ai-strong { --verdict-bg: var(--record-sage-bg); --verdict-color: var(--record-sage-fg); }
    .boss-job-helper-ai-verdict.is-ai-stretch { --verdict-bg: var(--record-peach-bg); --verdict-color: var(--record-peach-ink); }
    .boss-job-helper-ai-verdict.is-ai-caution { --verdict-bg: var(--record-rose-bg); --verdict-color: var(--record-rose-fg); }
    .boss-job-helper-ai-verdict.is-ai-jdonly { --verdict-bg: var(--record-ice); --verdict-color: var(--record-ice-ink); }
    .boss-job-helper-ai-verdict-dot {
      width: 7px; height: 7px; border-radius: 50%; flex: none;
      background: var(--verdict-color, var(--record-muted));
    }
    .boss-job-helper-ai-mode-tag { font-size: 11.5px; color: var(--record-muted); font-weight: 500; }
    .boss-job-helper-ai-summary { margin: 0; font-size: 13.5px; line-height: 1.65; color: var(--record-ink); }
    .boss-job-helper-ai-inline-upgrade {
      border-top: 1px solid var(--record-hairline); padding-top: 10px; margin-top: 2px;
      display: flex; align-items: center; justify-content: space-between; gap: 8px 12px; flex-wrap: wrap;
      font-size: 12px; color: var(--record-muted);
    }
    .boss-job-helper-ai-section {
      border-top: 1px solid var(--record-hairline); padding-top: 12px;
      display: flex; flex-direction: column; gap: 8px;
    }
    .boss-job-helper-ai-section:has(.boss-job-helper-ai-risk-list) {
      border-top: 0;
      padding: 12px 14px;
      border-radius: 12px;
      background: var(--record-rose-surface);
      border: 1px solid var(--record-rose-border);
    }
    .boss-job-helper-ai-section:has(.boss-job-helper-ai-risk-list) .boss-job-helper-ai-section-title {
      color: var(--record-rose-fg);
    }
    .boss-job-helper-ai-section-title {
      margin: 0; font-size: 12px; font-weight: 600; letter-spacing: -0.01em; color: var(--record-muted);
    }
    .boss-job-helper-ai-pair-list { display: flex; flex-direction: column; gap: 4px; }
    .boss-job-helper-ai-pair-row {
      display: grid; grid-template-columns: repeat(auto-fit, minmax(190px, 1fr));
      gap: 8px 18px; padding: 10px 12px;
      border-radius: 10px; background: var(--record-paper);
      transition: background-color 0.13s ease;
    }
    .boss-job-helper-ai-pair-row:hover { background: var(--record-hover); }
    .boss-job-helper-ai-pair-col { display: flex; flex-direction: column; gap: 3px; min-width: 0; }
    .boss-job-helper-ai-pair-label {
      display: inline-flex; align-items: center; width: fit-content;
      font-size: 11px; font-weight: 600; letter-spacing: 0.01em; color: var(--record-muted);
    }
    .boss-job-helper-ai-pair-label.is-ok {
      padding: 1px 7px; border-radius: 999px;
      background: var(--record-sage-bg); color: var(--record-sage-fg);
    }
    .boss-job-helper-ai-pair-label.is-warn {
      padding: 1px 7px; border-radius: 999px;
      background: var(--record-peach-bg); color: var(--record-peach-ink);
    }
    .boss-job-helper-ai-pair-text { margin: 0; font-size: 12.5px; line-height: 1.6; color: var(--record-ink); word-break: break-word; }
    .boss-job-helper-ai-bullet-list, .boss-job-helper-ai-risk-list {
      margin: 2px 0 0; padding: 0 0 0 16px;
      display: flex; flex-direction: column; gap: 6px;
      font-size: 12.5px; line-height: 1.6; color: var(--record-ink);
    }
    .boss-job-helper-ai-bullet-list li::marker { color: var(--record-muted); }
    .boss-job-helper-ai-risk-list li::marker { color: var(--record-rose-fg); }
    .boss-job-helper-ai-footer {
      border-top: 1px solid var(--record-hairline); padding-top: 10px;
      font-size: 11.5px; line-height: 1.4; color: var(--record-muted);
      font-variant-numeric: tabular-nums;
    }
    .boss-job-helper-record-bar [hidden] { display: none !important; }
    .boss-job-helper-record-field { display: grid; gap: 5px; min-width: 0; font-size: 12.5px; font-weight: 600; color: var(--record-ink); }
    .boss-job-helper-record-field :is(input, textarea) { display: block; min-width: 0; width: 100%; padding: 8px 11px;
      box-sizing: border-box; font-weight: 400; border: 1px solid var(--record-strong); border-radius: 10px; background: var(--record-white);
      transition: border-color 0.14s ease; }
    .boss-job-helper-record-field :is(input, textarea):focus { border-color: var(--record-accent); outline: none; }
    .boss-job-helper-record-field textarea { resize: vertical; line-height: 1.6; }
    .boss-job-helper-record-ann-list { list-style: none; margin: 6px 0 0; padding: 0; }
    .boss-job-helper-record-ann-list li { display: grid; grid-template-columns: auto minmax(0, 1fr) auto; align-items: start;
      gap: 8px; padding: 9px 10px; border-radius: 10px; border-top: 1px solid var(--record-hairline); overflow-wrap: anywhere;
      transition: background-color 0.13s ease; }
    .boss-job-helper-record-ann-list li:hover { background: var(--record-hover); }
    .boss-job-helper-record-ann-list q, .boss-job-helper-record-ann-list p { display: block; margin: 0; white-space: pre-wrap; }
    .boss-job-helper-record-ann-list p, .boss-job-helper-record-hint { color: var(--record-muted); margin: 0; font-size: 12px; }
    .boss-job-helper-record-status:empty { display: none; }
    .boss-job-helper-record-status { color: var(--record-muted); font-size: 12px; margin: 0; }
    .boss-job-helper-record-bar > .boss-job-helper-record-status { padding: 0 14px 10px; }
    .boss-job-helper-record-popover { position: fixed; z-index: 2147483647; width: max-content;
      max-width: min(300px, calc(100vw - 16px)); max-height: calc(100vh - 16px); overflow: auto;
      padding: 8px; border: 1px solid var(--record-rule); border-radius: 14px; background: var(--record-white);
      box-shadow: var(--record-shadow-float); }
    .boss-job-helper-record-popover form { display: grid; gap: 10px; padding: 6px; width: 264px; max-width: 100%; }
    .boss-job-helper-record-popover q { display: block; overflow-wrap: anywhere; margin: 0; color: var(--record-muted); font-size: 12px; }
    .boss-job-helper-record-colors { display: flex; align-items: center; gap: 4px; padding: 0; margin: 0; border: 0; }
    .boss-job-helper-record-colors legend { padding: 0; font-weight: 600; font-size: 12px; color: var(--record-ink); }
    .boss-job-helper-record-color { display: grid; place-items: center; width: 28px; height: 28px; cursor: pointer; }
    .boss-job-helper-record-color input { position: absolute; opacity: 0; }
    .boss-job-helper-record-color input:is(:focus-visible, :checked) + span { outline: 2px solid var(--record-accent); outline-offset: 2px; }
    .boss-job-helper-record-dot { display: inline-block; width: 10px; height: 10px; border-radius: 50%; background: var(--record-ann); }
    .boss-job-helper-record-ann-list .boss-job-helper-record-dot { margin-top: 5px; }
    .boss-job-helper-record-color .boss-job-helper-record-dot { width: 14px; height: 14px; }
    :is(.boss-job-helper-ann, .boss-job-helper-record-dot).is-amber { --record-ann: #D95B00; }
    :is(.boss-job-helper-ann, .boss-job-helper-record-dot).is-green { --record-ann: #3F7D20; }
    :is(.boss-job-helper-ann, .boss-job-helper-record-dot).is-red { --record-ann: #C42B6E; }
    .boss-job-helper-ann { border-bottom: 2px solid var(--record-ann); }
    .boss-job-helper-history-badge { display: inline-flex; align-items: center; margin: 4px 8px 6px;
      border: 1px solid var(--record-rule); border-radius: 999px; background: var(--record-white); color: var(--record-muted);
      font-size: 12px; font-weight: 500;
      transition: background-color 0.14s ease, border-color 0.14s ease, color 0.14s ease; }
    .boss-job-helper-history-badge:hover { background: var(--record-hover); border-color: var(--record-strong); color: var(--record-ink); }
    .boss-job-helper-history-badge.is-same { color: var(--record-ice-ink); background: var(--record-ice); border-color: var(--record-ice-border); font-weight: 600; }
    .boss-job-helper-history-badge.is-same:hover { background: #D9EFFF; border-color: #9DD5FF; color: var(--record-ice-ink); }
  `);

  const records = new Map();
  const resumeUpdatedAtById = new Map();
  const companyIndex = new Map();
  const badges = new Map();
  const pending = new Set();
  const activeRuns = new Map();
  const aiErrors = new Map();
  const openAiDrawerJobIds = new Set();
  const cancelledRunTokens = new Set();
  const aiContext = {
    agents: [],
    agentsLoaded: false,
    detecting: false,
    bridgeAvailable: true,
    hostVersion: '',
    hostOutdated: false,
    resumes: [],
    settings: { defaultResumeId: '', preferredAgent: '' },
    selectedAgentId: '',
    version: 0,
  };
  let aiTickTimer = null;
  let aiRunGeneration = 0;
  let detectAgentsPromise = null;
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

  function actionIcon(line, size = 12) {
    const ns = 'http://www.w3.org/2000/svg';
    const icon = document.createElementNS(ns, 'svg');
    icon.setAttribute('width', String(size));
    icon.setAttribute('height', String(size));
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

  function sparkleIcon(size = 12) {
    const ns = 'http://www.w3.org/2000/svg';
    const icon = document.createElementNS(ns, 'svg');
    icon.setAttribute('width', String(size));
    icon.setAttribute('height', String(size));
    icon.setAttribute('viewBox', '0 0 16 16');
    icon.setAttribute('aria-hidden', 'true');
    icon.setAttribute('fill', 'none');
    const path = document.createElementNS(ns, 'path');
    path.setAttribute('d', 'M8 1.8L9.55 6.45L14.2 8L9.55 9.55L8 14.2L6.45 9.55L1.8 8L6.45 6.45L8 1.8Z');
    path.setAttribute('fill', 'currentColor');
    icon.append(path);
    return icon;
  }

  async function sendRuntimeMessage(payload) {
    try {
      return await chrome.runtime.sendMessage(payload);
    } catch {
      return null;
    }
  }

  function safeCopilotSettings(raw) {
    if (typeof normalizeCopilotSettings === 'function') return normalizeCopilotSettings(raw);
    return {
      defaultResumeId: typeof raw?.defaultResumeId === 'string' ? raw.defaultResumeId.trim() : '',
      preferredAgent: typeof raw?.preferredAgent === 'string' ? raw.preferredAgent.trim() : '',
    };
  }

  function isHostVersionOutdated(version) {
    const text = String(version || '').trim();
    if (!text) return false;
    const match = /^(\d+)\.(\d+)(?:\.|$)/.exec(text);
    if (!match) return false;
    const major = Number(match[1]);
    const minor = Number(match[2]);
    return major < 2 || (major === 2 && minor < 1);
  }

  function sanitizeResumeMeta(record) {
    if (!record || typeof record !== 'object' || typeof record.id !== 'string' || !record.id.trim()) return null;
    const parsedAt = Number.isFinite(record.parsedAt) && record.parsedAt > 0 ? record.parsedAt : 0;
    const updatedAt = Number.isFinite(record.updatedAt) && record.updatedAt > 0 ? record.updatedAt : parsedAt;
    return {
      id: record.id.trim(),
      fileName: typeof record.fileName === 'string' ? record.fileName.trim() : '',
      parsedAt,
      updatedAt,
      parsedByLabel: typeof record.parsedByLabel === 'string' ? record.parsedByLabel.trim() : '',
    };
  }

  function applyCopilotResumes(list) {
    const normalized = Array.isArray(list)
      ? list.map(sanitizeResumeMeta).filter(Boolean).sort((a, b) => (b.updatedAt || b.parsedAt || 0) - (a.updatedAt || a.parsedAt || 0))
      : [];
    aiContext.resumes = normalized;
    resumeUpdatedAtById.clear();
    for (const resume of normalized) {
      resumeUpdatedAtById.set(resume.id, resume.updatedAt || resume.parsedAt || 0);
    }
    aiContext.version++;
  }

  let settingsWriteGen = 0;

  function applyCopilotSettings(raw) {
    const next = safeCopilotSettings(raw);
    aiContext.settings = next;
    aiContext.selectedAgentId = next.preferredAgent || '';
    aiContext.version++;
  }

  function getSelectedResume() {
    if (!aiContext.resumes.length) return null;
    if (aiContext.settings.defaultResumeId) {
      const exact = aiContext.resumes.find(item => item.id === aiContext.settings.defaultResumeId);
      if (exact) return exact;
    }
    return aiContext.resumes[0];
  }

  function getAvailableAgents() {
    return (Array.isArray(aiContext.agents) ? aiContext.agents : [])
      .filter(agent => agent && agent.available !== false && typeof agent.id === 'string' && agent.id.trim());
  }

  function matchAgentPreference(agents, preferred) {
    if (!preferred || !agents.length) return null;
    const exact = agents.find(agent => agent.id === preferred);
    if (exact) return exact;
    if (preferred === 'opencode') return agents.find(agent => agent.id.startsWith('opencode')) || null;
    return null;
  }

  function getSelectedAgent() {
    const available = getAvailableAgents();
    if (!available.length) return null;
    return matchAgentPreference(available, aiContext.settings.preferredAgent)
      || matchAgentPreference(available, aiContext.selectedAgentId)
      || available[0];
  }

  function formatCopilotError(code, rawMessage) {
    switch (code) {
      case 'cancelled':
        return '已停止本次诊断';
      case 'host_outdated':
        return '本地桥接版本过旧，请重跑安装命令更新桥接，或去看板使用手动模式。';
      case 'quota_exceeded':
        return '当前 Agent 额度已用尽或触发限流，可切换其他 Agent 或去看板使用手动模式。';
      case 'auth_required':
        return '当前 Agent 尚未登录或登录已失效，请先在终端登录，或切换其他 Agent / 手动模式。';
      case 'timeout':
        return '本地 Agent 响应超时，可重试、切换 Agent 或去看板使用手动模式。';
      case 'binary_missing':
        return '未找到所选 Agent 可执行文件，请重新检测或切换其他 Agent。';
      case 'bridge_missing':
        return '未检测到本地桥接服务，可去看板查看安装指引或使用手动模式。';
      case 'no_resume':
        return '尚无可用简历档案，请先导入简历 PDF，或选择仅分析 JD。';
      case 'vault_not_ready':
        return '请先在看板完成本地目录绑定后再使用 AI 诊断。';
      default:
        return rawMessage || 'AI 诊断失败，请重试或去看板使用手动模式。';
    }
  }

  function formatElapsedSec(startedAt) {
    return Math.max(0, Math.floor((Date.now() - (startedAt || Date.now())) / 1000));
  }

  function formatStageText(run) {
    if (!run) return '';
    const base = run.message || COPILOT_STAGE_LABELS[run.stage] || '本地 Agent 正在分析';
    const attemptPart = run.attempt > 1 ? `（第 ${run.attempt}/${run.maxAttempts || 3} 次）` : '';
    return `${base}${attemptPart}`;
  }

  function computeProgressPercent(run) {
    if (!run) return 0;
    if (run.stage === 'queued') return 10;
    if (run.stage === 'starting') return 18;
    if (run.stage === 'validating') return 90;
    if (run.stage === 'repairing') return 78;
    const sec = formatElapsedSec(run.startedAt);
    return Math.min(86, Math.round(24 + 62 * (1 - Math.exp(-sec / 24))));
  }

  function formatShortTime(ts) {
    if (!Number.isFinite(ts) || ts <= 0) return '';
    const full = typeof formatDateTime === 'function' ? formatDateTime(ts) : '';
    return full ? full.slice(5) : '';
  }

  function openBossResumePage() {
    window.open(RESUME_PAGE_URL, '_blank', 'noopener,noreferrer');
  }

  async function saveCopilotSettings(patch) {
    const writeGen = ++settingsWriteGen;
    const next = safeCopilotSettings({ ...aiContext.settings, ...patch });
    aiContext.settings = next;
    if (typeof next.preferredAgent === 'string') {
      aiContext.selectedAgentId = next.preferredAgent;
    }
    aiContext.version++;
    schedule();
    const res = await sendRuntimeMessage({
      type: 'copilot:saveSettings',
      patch: next,
      defaultResumeId: next.defaultResumeId,
      preferredAgent: next.preferredAgent,
    });
    if (res?.ok && (res.settings || res.copilotSettings) && settingsWriteGen === writeGen) {
      applyCopilotSettings(res.settings || res.copilotSettings);
      schedule();
      return true;
    }
    return Boolean(res?.ok);
  }

  async function detectCopilotAgents(force = false) {
    if (detectAgentsPromise && !force) return detectAgentsPromise;
    const startSettingsGen = settingsWriteGen;
    aiContext.detecting = true;
    aiContext.version++;
    schedule();
    const run = (async () => {
      try {
        const res = await sendRuntimeMessage({ type: 'copilot:detectAgents', force: Boolean(force) });
        if (res) {
          if ((res.settings || res.copilotSettings) && settingsWriteGen === startSettingsGen) {
            applyCopilotSettings(res.settings || res.copilotSettings);
          }
          if (Array.isArray(res.resumes)) {
            applyCopilotResumes(res.resumes);
          }
          const hostVersion = String(res.hostVersion || res.bridgeVersion || '').trim();
          aiContext.hostVersion = hostVersion;
          const outdated = Boolean(res.hostOutdated || res.code === 'host_outdated' || isHostVersionOutdated(hostVersion));
          aiContext.hostOutdated = outdated;
          if (res.ok && !outdated) {
            aiContext.bridgeAvailable = res.bridgeAvailable !== false;
            aiContext.agents = Array.isArray(res.agents) ? res.agents : [];
            const resolved = getSelectedAgent();
            if (resolved) aiContext.selectedAgentId = resolved.id;
          } else {
            aiContext.bridgeAvailable = outdated;
            aiContext.agents = [];
          }
        } else {
          aiContext.bridgeAvailable = false;
          aiContext.agents = [];
        }
      } finally {
        if (detectAgentsPromise === run) detectAgentsPromise = null;
        aiContext.agentsLoaded = true;
        aiContext.detecting = false;
        aiContext.version++;
        schedule();
      }
      return aiContext;
    })();
    detectAgentsPromise = run;
    return run;
  }

  function normalizeActiveRun(raw) {
    if (!raw || typeof raw !== 'object') return null;
    if (raw.task && raw.task !== 'match') return null;
    const id = String(raw.jobId || '').trim();
    if (!id) return null;
    const startedAt = Number.isFinite(raw.startedAt) && raw.startedAt > 0
      ? raw.startedAt
      : (Number.isFinite(raw.queuedAt) && raw.queuedAt > 0
        ? raw.queuedAt
        : (Number.isFinite(raw.elapsedMs) && raw.elapsedMs >= 0 ? Date.now() - raw.elapsedMs : Date.now()));
    return {
      jobId: id,
      requestId: String(raw.requestId || '').trim(),
      scopeKey: String(raw.scopeKey || raw.requestKey || `dashboard:${id}:match`).trim(),
      mode: raw.mode || 'resume_jd',
      agentId: String(raw.agentId || '').trim(),
      stage: String(raw.stage || 'running'),
      attempt: Number.isFinite(raw.attempt) && raw.attempt > 0 ? raw.attempt : 1,
      maxAttempts: Number.isFinite(raw.maxAttempts) && raw.maxAttempts > 0 ? raw.maxAttempts : 3,
      startedAt,
      message: typeof raw.message === 'string' ? raw.message.trim() : '',
      stopping: false,
    };
  }

  async function syncActiveRuns(jobId = '') {
    const active = session;
    if (!active) return;
    const payload = jobId ? { type: 'copilot:getActive', jobId } : { type: 'copilot:getActive' };
    const res = await sendRuntimeMessage(payload);
    if (session !== active || !res?.ok) return;
    const rawTasks = Array.isArray(res.tasks)
      ? res.tasks
      : (Array.isArray(res.active) ? res.active : []);
    const seen = new Set();
    for (const raw of rawTasks) {
      const entry = normalizeActiveRun(raw);
      if (!entry) continue;
      seen.add(entry.jobId);
      const prev = activeRuns.get(entry.jobId);
      activeRuns.set(entry.jobId, {
        ...(prev || {}),
        ...entry,
        startedAt: prev?.startedAt || entry.startedAt,
        stopping: Boolean(prev?.stopping),
      });
    }
    if (jobId) {
      const existing = activeRuns.get(jobId);
      if (existing && !seen.has(jobId) && (existing.requestId || Date.now() - existing.startedAt > 2500)) {
        activeRuns.delete(jobId);
      }
    }
    syncAiTickTimer();
    schedule();
  }

  function tickActiveAiRun() {
    if (!session || activeRuns.size === 0) {
      if (aiTickTimer) {
        clearInterval(aiTickTimer);
        aiTickTimer = null;
      }
      return;
    }
    if (!dossier) return;
    const run = activeRuns.get(dossier.id);
    if (!run) return;
    const sec = formatElapsedSec(run.startedAt);
    dossier.aiBtnLabel.textContent = `诊断中 ${sec}s`;
    if (dossier.aiProgressTitle?.isConnected) {
      dossier.aiProgressTitle.textContent = `正在分析 · ${sec}s`;
    }
    if (dossier.aiProgressFill?.isConnected) {
      dossier.aiProgressFill.style.width = `${computeProgressPercent(run)}%`;
    }
  }

  function syncAiTickTimer() {
    if (session && activeRuns.size > 0) {
      if (!aiTickTimer) aiTickTimer = setInterval(tickActiveAiRun, 1000);
    } else if (aiTickTimer) {
      clearInterval(aiTickTimer);
      aiTickTimer = null;
    }
  }

  function handleCopilotProgress(message) {
    if (message?.task !== 'match') return;
    const entry = normalizeActiveRun(message);
    if (!entry) return;
    const prev = activeRuns.get(entry.jobId);
    if (prev?.requestId && entry.requestId && prev.requestId !== entry.requestId) return;
    activeRuns.set(entry.jobId, {
      ...(prev || {}),
      ...entry,
      startedAt: prev?.startedAt || entry.startedAt,
      stopping: Boolean(prev?.stopping),
    });
    aiErrors.delete(entry.jobId);
    syncAiTickTimer();
    schedule();
  }

  function handleCopilotDone(message) {
    if (message?.task !== 'match') return;
    const id = String(message.jobId || '').trim();
    if (!id) return;
    const activeRun = activeRuns.get(id);
    if (activeRun?.requestId && message.requestId && activeRun.requestId !== String(message.requestId)) return;
    activeRuns.delete(id);
    syncAiTickTimer();
    if (message.ok) {
      aiErrors.delete(id);
      if (message.record) {
        applyStorageChange(id, message.record);
      } else if (message.data && records.has(id)) {
        const existing = records.get(id);
        applyStorageChange(id, { ...existing, ai: { ...(existing.ai || {}), match: message.data } });
      }
      schedule();
      return;
    }
    const code = message.code || message.error || 'run_failed';
    if (code === 'host_outdated') {
      aiContext.hostOutdated = true;
      aiContext.version++;
    }
    aiErrors.set(id, { code, message: formatCopilotError(code, message.message || message.error) });
    schedule();
  }

  function onRuntimeMessage(message) {
    if (!session || !message || typeof message !== 'object') return;
    if (message.type === 'copilot:progress') handleCopilotProgress(message);
    else if (message.type === 'copilot:done') handleCopilotDone(message);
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

  function readReadableSalary(raw) {
    const decoded = typeof decodeSalaryText === 'function' ? decodeSalaryText(raw) : String(raw || '').trim();
    return decoded && !/\p{Co}/u.test(decoded) ? decoded : '';
  }

  function snapshot({ id, box, primary, standalone }, jdText = readJdText(primary)) {
    const root = standalone ? document : box;
    const result = { url: `https://www.zhipin.com/job_detail/${id}.html`, jdText };
    for (const [key, selectors] of Object.entries(detailFields)) result[key] = firstText(root, selectors);
    result.salary = readReadableSalary(result.salary);
    if (!standalone && Object.keys(cardFields).some(key => !result[key])) {
      for (const card of document.querySelectorAll(cardSelector)) {
        if (box.contains(card) || linkedId(card, true) !== id) continue;
        for (const [key, selector] of Object.entries(cardFields)) {
          if (result[key]) continue;
          const raw = firstText(card, [selector]);
          result[key] = key === 'salary' ? readReadableSalary(raw) : raw;
        }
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
    applyCopilotResumes(history);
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
    if (changes[COPILOT_SETTINGS_KEY]) {
      session.changedWhileLoading?.add(COPILOT_SETTINGS_KEY);
      settingsWriteGen++;
      applyCopilotSettings(changes[COPILOT_SETTINGS_KEY].newValue);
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
      if (!active.changedWhileLoading.has(COPILOT_SETTINGS_KEY)) applyCopilotSettings(values[COPILOT_SETTINGS_KEY]);
      for (const [key, value] of Object.entries(values)) {
        if (!key.startsWith(jobPrefix) || active.changedWhileLoading.has(key)) continue;
        const id = key.slice(jobPrefix.length);
        if (idPattern.test(id)) applyStorageChange(id, value);
      }
      active.ready = true;
      syncActiveRuns();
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

  async function saveLiveSnapshotIfNeeded(view, activeSession) {
    const { id, status } = view;
    if (!vaultReady || !activeSession?.ready) return { ok: false, context: null };
    const context = currentDetail(id, status);
    if (!context) return { ok: false, context: null };
    const record = records.get(id);
    const jdText = readJdText(context.primary);
    const live = snapshot(context, jdText);
    if (!record || snapshotHasChanges(record, live)) {
      if (pending.has(id)) return { ok: Boolean(record), context };
      const result = await changeRecord(id, status, { createIfMissing: canCreateRecord(view), jdText }, '', context);
      if (!result || session !== activeSession) return { ok: false, context: null };
      if (result.record) applyStorageChange(id, result.record);
    }
    return { ok: true, context };
  }

  async function openDashboardForAi(view) {
    const { id, status } = view;
    const active = session;
    if (!vaultReady || !active?.ready) return;
    if (!pending.has(id)) {
      const saved = await saveLiveSnapshotIfNeeded(view, active);
      if (!saved.ok || session !== active) return;
    }
    await openDashboard(id, status, 'ai-match');
  }

  function closeAiMenus(view) {
    if (!view) return;
    view.aiResumeMenu.hidden = true;
    view.aiResumeBtn.setAttribute('aria-expanded', 'false');
    view.aiAgentMenu.hidden = true;
    view.aiAgentBtn.setAttribute('aria-expanded', 'false');
  }

  function setNotesDrawerOpen(view, open) {
    view.drawer.hidden = !open;
    view.toggle.setAttribute('aria-expanded', String(open));
    view.toggleLabel.textContent = open ? '笔记与批注 ▴' : '笔记与批注 ▾';
  }

  function setAiDrawerOpen(view, open) {
    if (!open) {
      closeAiMenus(view);
      openAiDrawerJobIds.delete(view.id);
    } else {
      setNotesDrawerOpen(view, false);
      openAiDrawerJobIds.add(view.id);
    }
    view.aiDrawer.hidden = !open;
    view.aiMatch.setAttribute('aria-expanded', String(open));
    view.aiBtnChevron.textContent = open ? '▴' : '▾';
    schedule();
  }

  async function startAiMatch(view, options = {}) {
    const { id } = view;
    const active = session;
    if (!vaultReady || !active?.ready || activeRuns.has(id)) return;
    closeAiMenus(view);
    const agent = getSelectedAgent();
    if (!agent || aiContext.hostOutdated) {
      schedule();
      return;
    }
    const selectedResume = getSelectedResume();
    const mode = options.mode || (selectedResume ? 'resume_jd' : 'jd_only');
    if (mode === 'resume_jd' && !selectedResume) {
      schedule();
      return;
    }
    if (!options.skipSnapshotSave) {
      const saved = await saveLiveSnapshotIfNeeded(view, active);
      if (!saved.ok || session !== active || activeRuns.has(id)) return;
    }

    const token = ++aiRunGeneration;
    const scopeKey = `dashboard:${id}:match`;
    const run = {
      jobId: id,
      requestId: '',
      scopeKey,
      mode,
      agentId: agent.id,
      stage: 'starting',
      attempt: 1,
      maxAttempts: 3,
      startedAt: Date.now(),
      message: `正在调用 ${agent.name || agent.id}…`,
      stopping: false,
      token,
    };
    aiErrors.delete(id);
    activeRuns.set(id, run);
    syncAiTickTimer();
    schedule();

    const res = await sendRuntimeMessage({
      type: 'copilot:run',
      task: 'match',
      mode,
      jobId: id,
      resumeId: mode === 'resume_jd' ? selectedResume.id : '',
      agentId: agent.id,
      scopeKey,
    });

    if (cancelledRunTokens.has(token)) {
      cancelledRunTokens.delete(token);
      if (res?.requestId) {
        sendRuntimeMessage({
          type: 'copilot:cancel',
          jobId: id,
          task: 'match',
          scopeKey: res.scopeKey || scopeKey,
          requestId: String(res.requestId),
        });
      }
      return;
    }

    if (session !== active) return;

    if (!res?.ok) {
      if (activeRuns.get(id)?.token === token) {
        activeRuns.delete(id);
        syncAiTickTimer();
      }
      const code = res?.code || res?.error || 'run_failed';
      if (code === 'host_outdated') {
        aiContext.hostOutdated = true;
        aiContext.version++;
      }
      aiErrors.set(id, { code, message: formatCopilotError(code, res?.message || res?.error) });
      schedule();
      return;
    }

    const currentRun = activeRuns.get(id);
    if (currentRun?.token === token) {
      if (res.requestId) currentRun.requestId = String(res.requestId);
      if (res.scopeKey) currentRun.scopeKey = String(res.scopeKey);
    }

    if (res.done || res.data) {
      handleCopilotDone({
        type: 'copilot:done',
        ok: true,
        jobId: id,
        task: 'match',
        mode,
        requestId: res.requestId || currentRun?.requestId || '',
        scopeKey: res.scopeKey || scopeKey,
        data: res.data,
        record: res.record,
        warnings: res.warnings,
      });
    } else {
      schedule();
    }
  }

  async function cancelAiMatch(id) {
    const run = activeRuns.get(id);
    if (!run || run.stopping) return;
    run.stopping = true;
    if (run.token) cancelledRunTokens.add(run.token);
    schedule();
    const res = await sendRuntimeMessage({
      type: 'copilot:cancel',
      jobId: id,
      task: 'match',
      scopeKey: run.scopeKey || `dashboard:${id}:match`,
      requestId: run.requestId || '',
    });
    if (res?.ok && res.cancelled === true && activeRuns.get(id) === run) {
      activeRuns.delete(id);
      aiErrors.set(id, { code: 'cancelled', message: formatCopilotError('cancelled') });
      syncAiTickTimer();
      schedule();
    } else if (activeRuns.get(id) === run) {
      run.stopping = false;
      if (run.token) cancelledRunTokens.delete(run.token);
      schedule();
      await syncActiveRuns(id);
    }
  }

  async function openAiDrawer(view) {
    const { id } = view;
    const active = session;
    if (!vaultReady || !active?.ready) return;
    setAiDrawerOpen(view, true);
    Promise.all([detectCopilotAgents(false), syncActiveRuns(id)]);
  }

  function computeAiStaleInfo(record, detailCtx) {
    const match = record?.ai?.match;
    if (!match) return null;
    const primary = detailCtx?.primary;
    const live = detailCtx ? snapshot(detailCtx, readJdText(primary)) : null;
    const liveFingerprint = computeJdFingerprint(live ? overlayNonEmptySnapshot(record, live) : record);
    const recordFingerprint = computeJdFingerprint(record);
    const jdStale = Boolean(
      (match.jdFingerprint && recordFingerprint && match.jdFingerprint !== recordFingerprint)
      || (match.jdFingerprint && liveFingerprint && match.jdFingerprint !== liveFingerprint)
      || (!match.jdFingerprint && (liveFingerprint || recordFingerprint)),
    );
    const hasResumes = resumeUpdatedAtById.size > 0 || aiContext.resumes.length > 0;
    const selectedResume = getSelectedResume();

    let resumeReason = '';
    let upgradeAvailable = false;
    if (match.mode === 'jd_only') {
      if (hasResumes) upgradeAvailable = true;
    } else if (match.mode === 'resume_jd') {
      const originUpdatedAt = match.resumeId ? resumeUpdatedAtById.get(match.resumeId) : undefined;
      if (match.resumeId && originUpdatedAt === undefined) {
        resumeReason = '原简历已移除 · 结果可能过期';
      } else if (match.resumeId && match.resumeUpdatedAt && originUpdatedAt !== match.resumeUpdatedAt) {
        resumeReason = '简历已更新 · 结果可能过期';
      } else if (selectedResume && match.resumeId && selectedResume.id !== match.resumeId) {
        resumeReason = '已切换简历 · 结果可能过期';
      }
    }

    const jdReason = jdStale ? 'JD 内容已更新 · 结果可能过期' : '';
    const isStale = Boolean(jdStale || resumeReason || upgradeAvailable);
    if (!isStale) return { isStale: false, jdStale: false, upgradeAvailable: false, reason: '', liveFingerprint };
    const reason = upgradeAvailable
      ? (jdStale ? '已导入简历且 JD 已更新 · 建议升级为个性化诊断' : '已导入简历 · 升级为个性化诊断')
      : (jdReason || resumeReason);
    return { isStale: true, jdStale, upgradeAvailable, reason, liveFingerprint };
  }

  function downloadMarkdown(record) {
    const url = URL.createObjectURL(new Blob([renderJobMarkdown(record)], { type: 'text/markdown;charset=utf-8' }));
    const link = element('a');
    link.href = url;
    link.download = jobMarkdownFilename(record);
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  function renderResumeMenu(view) {
    const frag = document.createDocumentFragment();
    const selected = getSelectedResume();
    if (!aiContext.resumes.length) {
      frag.append(element('div', 'boss-job-helper-ai-menu-empty', '尚无已导入简历档案。请前往 BOSS 在线简历页导入 PDF。'));
      const importBtn = button('前往 BOSS 简历页导入 PDF ↗', 'boss-job-helper-ai-menu-item is-action');
      importBtn.setAttribute('role', 'menuitem');
      importBtn.addEventListener('click', () => {
        closeAiMenus(view);
        openBossResumePage();
      });
      frag.append(importBtn);
      view.aiResumeMenu.replaceChildren(frag);
      return;
    }

    for (const resume of aiContext.resumes) {
      const isSelected = selected?.id === resume.id;
      const item = button('', `boss-job-helper-ai-menu-item${isSelected ? ' is-selected' : ''}`);
      item.setAttribute('role', 'menuitemradio');
      item.setAttribute('aria-checked', String(isSelected));
      const main = element('span', 'boss-job-helper-ai-menu-main');
      main.append(element('span', 'boss-job-helper-ai-menu-title', resume.fileName || '简历档案'));
      const ts = resume.updatedAt || resume.parsedAt;
      const subText = ts ? `更新于 ${formatShortTime(ts)}` : (resume.parsedByLabel || '本地简历');
      main.append(element('span', 'boss-job-helper-ai-menu-sub', subText));
      const check = element('span', 'boss-job-helper-ai-menu-check', isSelected ? '✓' : '');
      check.setAttribute('aria-hidden', 'true');
      item.append(main, check);
      item.addEventListener('click', () => {
        closeAiMenus(view);
        if (resume.id === aiContext.settings.defaultResumeId) return;
        saveCopilotSettings({ defaultResumeId: resume.id });
      });
      frag.append(item);
    }

    const divider = element('div', 'boss-job-helper-ai-menu-divider');
    divider.setAttribute('aria-hidden', 'true');
    const importMore = button('导入或更新 PDF 简历 ↗', 'boss-job-helper-ai-menu-item is-action');
    importMore.setAttribute('role', 'menuitem');
    importMore.addEventListener('click', () => {
      closeAiMenus(view);
      openBossResumePage();
    });
    frag.append(divider, importMore);
    view.aiResumeMenu.replaceChildren(frag);
  }

  function renderAgentMenu(view) {
    const frag = document.createDocumentFragment();
    const available = getAvailableAgents();
    const selected = getSelectedAgent();
    if (aiContext.hostOutdated) {
      const ver = aiContext.hostVersion ? ` (${aiContext.hostVersion})` : '';
      frag.append(element('div', 'boss-job-helper-ai-menu-notice',
        `本地桥接版本${ver}偏旧，请在扩展根目录重跑 node native-host/install.mjs <扩展ID>，或去看板使用手动模式。`));
    }
    if (!available.length) {
      frag.append(element('div', 'boss-job-helper-ai-menu-empty', aiContext.detecting
        ? '正在检测本机 CLI Agent…'
        : '未检测到可用本地 CLI Agent（agy / claude / codex / opencode / gemini），可去看板使用手动模式。'));
    } else {
      for (const agent of available) {
        const isSelected = selected?.id === agent.id;
        const item = button('', `boss-job-helper-ai-menu-item${isSelected ? ' is-selected' : ''}`);
        item.setAttribute('role', 'menuitemradio');
        item.setAttribute('aria-checked', String(isSelected));
        const main = element('span', 'boss-job-helper-ai-menu-main');
        main.append(element('span', 'boss-job-helper-ai-menu-title', agent.name || agent.id));
        const sub = agent.protocol ? `${String(agent.protocol).toUpperCase()} · ${agent.id}` : agent.id;
        main.append(element('span', 'boss-job-helper-ai-menu-sub', sub));
        const check = element('span', 'boss-job-helper-ai-menu-check', isSelected ? '✓' : '');
        check.setAttribute('aria-hidden', 'true');
        item.append(main, check);
        item.addEventListener('click', () => {
          closeAiMenus(view);
          aiContext.selectedAgentId = agent.id;
          saveCopilotSettings({ preferredAgent: agent.id });
        });
        frag.append(item);
      }
    }

    const divider = element('div', 'boss-job-helper-ai-menu-divider');
    divider.setAttribute('aria-hidden', 'true');
    const redetect = button(aiContext.detecting ? '正在检测…' : '重新检测本机 Agent', 'boss-job-helper-ai-menu-item is-action');
    redetect.setAttribute('role', 'menuitem');
    redetect.disabled = aiContext.detecting;
    redetect.addEventListener('click', () => {
      closeAiMenus(view);
      detectCopilotAgents(true);
    });
    frag.append(divider, redetect);
    view.aiAgentMenu.replaceChildren(frag);
  }

  function renderAiPickers(view) {
    const selectedResume = getSelectedResume();
    if (!selectedResume) {
      view.aiResumeValue.textContent = '未导入简历';
      view.aiResumeBtn.classList.add('is-empty');
      view.aiResumeBtn.title = '尚无已导入简历，点击前往 BOSS 简历页导入 PDF';
    } else {
      view.aiResumeValue.textContent = selectedResume.fileName || '简历档案';
      view.aiResumeBtn.classList.remove('is-empty');
      const ts = selectedResume.updatedAt || selectedResume.parsedAt;
      view.aiResumeBtn.title = ts && typeof formatDateTime === 'function'
        ? `当前简历：${selectedResume.fileName}（更新于 ${formatDateTime(ts)}）`
        : `当前简历：${selectedResume.fileName || '简历档案'}`;
    }
    if (!view.aiResumeMenu.hidden) renderResumeMenu(view);

    const selectedAgent = getSelectedAgent();
    if (aiContext.detecting && !aiContext.agentsLoaded) {
      view.aiAgentValue.textContent = '检测中…';
      view.aiAgentBtn.classList.remove('is-empty', 'is-warn');
      view.aiAgentBtn.title = '正在检测本机 CLI Agent';
    } else if (aiContext.hostOutdated) {
      view.aiAgentValue.textContent = '桥接需升级';
      view.aiAgentBtn.classList.remove('is-empty');
      view.aiAgentBtn.classList.add('is-warn');
      view.aiAgentBtn.title = '本地桥接版本过旧，请重跑安装命令或去看板使用手动模式';
    } else if (!selectedAgent) {
      view.aiAgentValue.textContent = '无可用 CLI';
      view.aiAgentBtn.classList.remove('is-warn');
      view.aiAgentBtn.classList.add('is-empty');
      view.aiAgentBtn.title = '未检测到本地 CLI Agent，可去看板使用手动模式';
    } else {
      view.aiAgentValue.textContent = selectedAgent.name || selectedAgent.id;
      view.aiAgentBtn.classList.remove('is-empty', 'is-warn');
      view.aiAgentBtn.title = `当前 Agent：${selectedAgent.name || selectedAgent.id}`;
    }
    if (!view.aiAgentMenu.hidden) renderAgentMenu(view);
  }

  function buildAiProgressCard(view, run) {
    const card = element('div', 'boss-job-helper-ai-progress-card');
    const top = element('div', 'boss-job-helper-ai-progress-top');
    const head = element('div', 'boss-job-helper-ai-progress-head');
    const dot = element('span', 'boss-job-helper-ai-pulse');
    dot.setAttribute('aria-hidden', 'true');
    const title = element('span', '', `正在分析 · ${formatElapsedSec(run.startedAt)}s`);
    head.append(dot, title);
    const stageText = element('span', 'boss-job-helper-ai-progress-stage', formatStageText(run));
    top.append(head, stageText);

    const track = element('div', 'boss-job-helper-ai-progress-track');
    const fill = element('div', 'boss-job-helper-ai-progress-fill');
    fill.style.width = `${computeProgressPercent(run)}%`;
    track.append(fill);
    const note = element('p', 'boss-job-helper-ai-progress-note', '切到其他岗位不会中断，切回即可查看结果。');
    card.append(top, track, note);

    view.aiProgressTitle = title;
    view.aiProgressFill = fill;
    return card;
  }

  function buildAiErrorBanner(view, err, canRun) {
    const isCancelled = err.code === 'cancelled';
    const banner = element('div', `boss-job-helper-ai-banner ${isCancelled ? 'is-muted' : 'is-error'}`);
    banner.append(element('span', 'boss-job-helper-ai-banner-text', err.message));
    const actions = element('div', 'boss-job-helper-ai-banner-actions');
    if (canRun) {
      const retry = button(isCancelled ? '重新开始' : '重试', 'boss-job-helper-ai-mini-btn');
      retry.addEventListener('click', event => { if (event.isTrusted) startAiMatch(view); });
      actions.append(retry);
    }
    if (!isCancelled) {
      const manual = button('看板手动模式 ↗', 'boss-job-helper-ai-mini-btn');
      manual.addEventListener('click', () => openDashboardForAi(view));
      actions.append(manual);
    }
    if (actions.childNodes.length) banner.append(actions);
    return banner;
  }

  function buildAiEdgeNotice(view) {
    if (view.aiPreparing || (aiContext.detecting && !aiContext.agentsLoaded)) {
      const row = element('div', 'boss-job-helper-ai-inline-notice');
      row.append(element('p', 'boss-job-helper-ai-inline-notice-text', '正在检测本机 Agent 与简历档案…'));
      return row;
    }

    const available = getAvailableAgents();
    const selectedResume = getSelectedResume();
    if (aiContext.hostOutdated) {
      const row = element('div', 'boss-job-helper-ai-inline-notice is-warn');
      const ver = aiContext.hostVersion ? `（当前 ${aiContext.hostVersion}，需 ≥ 2.1）` : '';
      const text = element('p', 'boss-job-helper-ai-inline-notice-text');
      text.append(
        element('strong', '', '本地桥接需升级'),
        document.createTextNode(`${ver} · 请重跑安装脚本更新，或先去看板使用手动模式。`),
      );
      const actions = element('div', 'boss-job-helper-ai-inline-notice-actions');
      const redetectBtn = button('重新检测', 'boss-job-helper-ai-mini-btn');
      redetectBtn.disabled = aiContext.detecting;
      redetectBtn.addEventListener('click', () => detectCopilotAgents(true));
      const manualBtn = button('看板手动模式 ↗', 'boss-job-helper-ai-mini-btn boss-job-helper-record-primary');
      manualBtn.addEventListener('click', () => openDashboardForAi(view));
      actions.append(redetectBtn, manualBtn);
      row.append(text, actions);
      return row;
    }

    if (!available.length) {
      const row = element('div', 'boss-job-helper-ai-inline-notice');
      const text = element('p', 'boss-job-helper-ai-inline-notice-text');
      text.append(
        element('strong', '', '未检测到本地 CLI'),
        document.createTextNode(' · 未发现可用本机 Agent，可在看板一键复制提示词手动诊断。'),
      );
      const actions = element('div', 'boss-job-helper-ai-inline-notice-actions');
      if (!selectedResume) {
        const importBtn = button('导入简历 PDF ↗', 'boss-job-helper-ai-mini-btn');
        importBtn.addEventListener('click', openBossResumePage);
        actions.append(importBtn);
      }
      const redetectBtn = button('重新检测', 'boss-job-helper-ai-mini-btn');
      redetectBtn.disabled = aiContext.detecting;
      redetectBtn.addEventListener('click', () => detectCopilotAgents(true));
      const manualBtn = button('看板手动模式 ↗', 'boss-job-helper-ai-mini-btn boss-job-helper-record-primary');
      manualBtn.addEventListener('click', () => openDashboardForAi(view));
      actions.append(redetectBtn, manualBtn);
      row.append(text, actions);
      return row;
    }

    if (!selectedResume) {
      const row = element('div', 'boss-job-helper-ai-inline-notice');
      const text = element('p', 'boss-job-helper-ai-inline-notice-text');
      text.append(
        element('strong', '', '尚未导入简历 PDF'),
        document.createTextNode(' · 导入后可结合个人经历诊断，或先仅拆解当前 JD。'),
      );
      const actions = element('div', 'boss-job-helper-ai-inline-notice-actions');
      const jdOnlyBtn = button('仅分析 JD', 'boss-job-helper-ai-mini-btn');
      jdOnlyBtn.addEventListener('click', event => { if (event.isTrusted) startAiMatch(view, { mode: 'jd_only' }); });
      const importBtn = button('导入简历 PDF ↗', 'boss-job-helper-ai-mini-btn boss-job-helper-record-primary');
      importBtn.addEventListener('click', openBossResumePage);
      actions.append(jdOnlyBtn, importBtn);
      row.append(text, actions);
      return row;
    }

    return null;
  }

  function buildAiResultView(view, match, staleInfo, canRun) {
    const wrap = element('div', 'boss-job-helper-ai-result');
    const selectedResume = getSelectedResume();
    const isRunning = activeRuns.has(view.id);

    if (staleInfo?.isStale && !isRunning) {
      const isUpgrade = Boolean(staleInfo.upgradeAvailable);
      const banner = element('div', `boss-job-helper-ai-banner ${isUpgrade ? 'is-upgrade' : 'is-stale'}`);
      banner.append(element('span', 'boss-job-helper-ai-banner-text', staleInfo.reason));
      const actions = element('div', 'boss-job-helper-ai-banner-actions');
      if (canRun) {
        const rerun = button(isUpgrade ? '升级为个性化诊断' : '重新诊断', 'boss-job-helper-ai-mini-btn boss-job-helper-record-primary');
        rerun.addEventListener('click', event => {
          if (event.isTrusted) startAiMatch(view, isUpgrade ? { mode: 'resume_jd' } : {});
        });
        actions.append(rerun);
      } else {
        const manual = button('去看板更新 ↗', 'boss-job-helper-ai-mini-btn');
        manual.addEventListener('click', () => openDashboardForAi(view));
        actions.append(manual);
      }
      banner.append(actions);
      wrap.append(banner);
    }

    const sheetNode = element('div', 'boss-job-helper-ai-sheet');

    const verdictSection = element('div', 'boss-job-helper-ai-verdict-section');
    const verdictHead = element('div', 'boss-job-helper-ai-verdict-head');
    const verdictInfo = aiVerdicts[match.verdict] || aiVerdicts.jd_only;
    const verdictEl = element('span', `boss-job-helper-ai-verdict ${verdictInfo[1]}`);
    const verdictDot = element('span', 'boss-job-helper-ai-verdict-dot');
    verdictDot.setAttribute('aria-hidden', 'true');
    verdictEl.append(verdictDot, document.createTextNode(verdictInfo[0]));
    verdictHead.append(verdictEl);
    if (match.mode === 'jd_only') {
      verdictHead.append(element('span', 'boss-job-helper-ai-mode-tag', '仅分析 JD'));
    }
    verdictSection.append(verdictHead, element('p', 'boss-job-helper-ai-summary', match.summary || ''));
    if (match.mode === 'jd_only' && !selectedResume) {
      const hint = element('div', 'boss-job-helper-ai-inline-upgrade');
      hint.append(element('span', '', '导入 PDF 简历后可升级为结合个人经历的个性化诊断。'));
      const importBtn = button('导入简历 PDF ↗', 'boss-job-helper-ai-mini-btn');
      importBtn.addEventListener('click', openBossResumePage);
      hint.append(importBtn);
      verdictSection.append(hint);
    }
    sheetNode.append(verdictSection);

    if (match.mode === 'resume_jd' && Array.isArray(match.highlights) && match.highlights.length > 0) {
      const sec = element('div', 'boss-job-helper-ai-section');
      sec.append(element('h4', 'boss-job-helper-ai-section-title', '匹配证据'));
      const list = element('div', 'boss-job-helper-ai-pair-list');
      for (const item of match.highlights) {
        const row = element('div', 'boss-job-helper-ai-pair-row');
        const left = element('div', 'boss-job-helper-ai-pair-col');
        left.append(
          element('span', 'boss-job-helper-ai-pair-label', 'JD 要求'),
          element('p', 'boss-job-helper-ai-pair-text', item.requirement || ''),
        );
        const right = element('div', 'boss-job-helper-ai-pair-col');
        right.append(
          element('span', 'boss-job-helper-ai-pair-label is-ok', '简历证据'),
          element('p', 'boss-job-helper-ai-pair-text', item.evidence || ''),
        );
        row.append(left, right);
        list.append(row);
      }
      sec.append(list);
      sheetNode.append(sec);
    } else if (Array.isArray(match.coreRequirements) && match.coreRequirements.length > 0) {
      const sec = element('div', 'boss-job-helper-ai-section');
      sec.append(element('h4', 'boss-job-helper-ai-section-title', '核心诉求'));
      const list = element('ul', 'boss-job-helper-ai-bullet-list');
      for (const req of match.coreRequirements) {
        list.append(element('li', '', req));
      }
      sec.append(list);
      sheetNode.append(sec);
    }

    if (match.mode === 'resume_jd' && Array.isArray(match.gaps) && match.gaps.length > 0) {
      const sec = element('div', 'boss-job-helper-ai-section');
      sec.append(element('h4', 'boss-job-helper-ai-section-title', '缺口与应对'));
      const list = element('div', 'boss-job-helper-ai-pair-list');
      for (const item of match.gaps) {
        const row = element('div', 'boss-job-helper-ai-pair-row');
        const left = element('div', 'boss-job-helper-ai-pair-col');
        left.append(
          element('span', 'boss-job-helper-ai-pair-label is-warn', '能力缺口'),
          element('p', 'boss-job-helper-ai-pair-text', item.gap || ''),
        );
        const right = element('div', 'boss-job-helper-ai-pair-col');
        right.append(
          element('span', 'boss-job-helper-ai-pair-label', '应对思路'),
          element('p', 'boss-job-helper-ai-pair-text', item.mitigation || ''),
        );
        row.append(left, right);
        list.append(row);
      }
      sec.append(list);
      sheetNode.append(sec);
    }

    if (Array.isArray(match.risks) && match.risks.length > 0) {
      const sec = element('div', 'boss-job-helper-ai-section');
      sec.append(element('h4', 'boss-job-helper-ai-section-title', '风险提示'));
      const list = element('ul', 'boss-job-helper-ai-risk-list');
      for (const risk of match.risks) {
        list.append(element('li', '', risk));
      }
      sec.append(list);
      sheetNode.append(sec);
    }

    const footerParts = [];
    if (match.mode === 'jd_only') footerParts.push('仅分析 JD');
    else if (match.resumeFileName) footerParts.push(match.resumeFileName);
    if (match.agentLabel) footerParts.push(match.agentLabel);
    if (match.generatedAt && typeof formatDateTime === 'function') {
      const formatted = formatDateTime(match.generatedAt);
      if (formatted) footerParts.push(formatted);
    }
    if (footerParts.length) {
      sheetNode.append(element('div', 'boss-job-helper-ai-footer', footerParts.join(' · ')));
    }

    wrap.append(sheetNode);
    return wrap;
  }

  function renderAiDrawer(view, record, staleInfo) {
    if (view.aiDrawer.hidden) return;
    renderAiPickers(view);

    const run = activeRuns.get(view.id) || null;
    const err = aiErrors.get(view.id) || null;
    const match = record?.ai?.match || null;
    const agent = getSelectedAgent();
    const selectedResume = getSelectedResume();
    const canRun = Boolean(vaultReady && session?.ready && agent && !aiContext.hostOutdated && !aiContext.detecting);
    const canRunDirect = Boolean(canRun && !view.aiPreparing && (selectedResume || match));

    if (run) {
      view.aiRunBtn.hidden = false;
      view.aiRunBtn.textContent = run.stopping ? '正在停止…' : '停止';
      view.aiRunBtn.className = 'boss-job-helper-ai-run-btn is-stop';
      view.aiRunBtn.disabled = Boolean(run.stopping);
    } else if (!canRunDirect) {
      view.aiRunBtn.hidden = true;
    } else {
      view.aiRunBtn.hidden = false;
      view.aiRunBtn.textContent = match ? '重新诊断' : '开始诊断';
      view.aiRunBtn.className = match
        ? 'boss-job-helper-ai-run-btn is-secondary'
        : 'boss-job-helper-ai-run-btn boss-job-helper-record-primary';
      view.aiRunBtn.disabled = pending.has(view.id);
    }

    const bodySig = JSON.stringify([
      match || null,
      staleInfo ? `${staleInfo.isStale}|${staleInfo.upgradeAvailable}|${staleInfo.reason}` : '',
      run ? `${run.requestId}|${run.stage}|${run.attempt}|${run.message}|${run.stopping}` : '',
      err ? `${err.code}|${err.message}` : '',
      aiContext.version,
      Boolean(view.aiPreparing),
      canRun,
    ]);
    if (view.aiDrawerSig === bodySig) return;
    view.aiDrawerSig = bodySig;
    view.aiProgressTitle = null;
    view.aiProgressFill = null;

    const nodes = [];
    if (run) {
      nodes.push(buildAiProgressCard(view, run));
    } else if (err) {
      nodes.push(buildAiErrorBanner(view, err, canRun));
    }
    if (match) {
      nodes.push(buildAiResultView(view, match, staleInfo, canRun));
    } else if (!run) {
      const notice = buildAiEdgeNotice(view);
      if (notice) nodes.push(notice);
    }
    view.aiBody.replaceChildren(...nodes);
  }

  function isClosedStage(stageKey) {
    return stageKey === 'rejected' || stageKey === 'closed';
  }

  function isEditableNode(node) {
    if (!(node instanceof Element)) return false;
    if (node.isContentEditable) return true;
    return Boolean(node.closest('input, textarea, select, [contenteditable=""], [contenteditable="true"], [contenteditable="plaintext-only"]'));
  }

  function isEditableEvent(event) {
    const path = typeof event.composedPath === 'function' ? event.composedPath() : [event.target];
    const target = path[0] || event.target;
    if (isEditableNode(target)) return true;
    if (dossier && (target === dossier.bar || path.includes(dossier.bar))) {
      if (isEditableNode(dossier.shadow?.activeElement)) return true;
    }
    return false;
  }

  function syncStageTabStops(view) {
    const selected = JOB_STAGES.findIndex(({ key }) => key === view.record?.stage);
    const activeIndex = selected >= 0 ? selected : 0;
    view.stageButtons.forEach((opt, index) => {
      opt.setAttribute('aria-checked', String(selected === index));
      opt.tabIndex = view.stageExpanded && index === activeIndex ? 0 : -1;
    });
  }

  function focusStageOptionAt(view, index) {
    const buttons = view.stageButtons;
    const target = buttons[index];
    if (!target) return;
    buttons.forEach((btn, idx) => { btn.tabIndex = idx === index ? 0 : -1; });
    if (!target.disabled) {
      target.focus({ preventScroll: true });
      target.scrollIntoView?.({ block: 'nearest', inline: 'nearest' });
    }
  }

  function focusActiveStageOption(view) {
    const selected = JOB_STAGES.findIndex(({ key }) => key === view.record?.stage);
    focusStageOptionAt(view, selected >= 0 ? selected : 0);
  }

  function moveStageFocus(view, step) {
    const buttons = view.stageButtons;
    if (!buttons.length) return;
    const focused = view.shadow?.activeElement;
    const currentIndex = buttons.indexOf(focused);
    let nextIndex;
    if (currentIndex !== -1) {
      nextIndex = (currentIndex + step + buttons.length) % buttons.length;
    } else if (focused === view.stageClose) {
      nextIndex = step > 0 ? 0 : buttons.length - 1;
    } else {
      const selected = JOB_STAGES.findIndex(({ key }) => key === view.record?.stage);
      const base = selected >= 0 ? selected : (step > 0 ? -1 : 0);
      nextIndex = (base + step + buttons.length) % buttons.length;
    }
    focusStageOptionAt(view, nextIndex);
  }

  function hasFocusOutsideStageCapsule(view) {
    if (!view) return true;
    const shadowActive = view.shadow?.activeElement;
    if (shadowActive) return !view.stageCapsule.contains(shadowActive);
    const docActive = document.activeElement;
    if (!docActive || docActive === document.body || docActive === document.documentElement) return false;
    return docActive !== view.bar;
  }

  function setStageExpanded(view, expanded, options = {}) {
    if (!view) return;
    const next = Boolean(expanded) && Boolean(vaultReady && session?.ready && !pending.has(view.id));
    if (view.stageExpanded === next) {
      if (next && options.focusOption) focusActiveStageOption(view);
      return;
    }
    view.stageExpanded = next;
    view.stageCapsule.classList.toggle('is-expanded', next);
    view.stageTrigger.setAttribute('aria-expanded', String(next));
    view.stageTrigger.tabIndex = next ? -1 : 0;
    view.stageExpand.setAttribute('aria-hidden', String(!next));
    view.stageExpand.inert = !next;
    view.stageClose.tabIndex = next ? 0 : -1;
    syncStageTabStops(view);
    if (next) {
      closeAiMenus(view);
      if (options.focusOption) focusActiveStageOption(view);
    } else if (options.restoreFocus && view.stageTrigger.isConnected && !view.stageTrigger.disabled) {
      view.stageTrigger.focus({ preventScroll: true });
    }
  }

  function selectStage(view, key, options = {}) {
    if (!view || !vaultReady || !session?.ready || pending.has(view.id)) return;
    const currentKey = view.record?.stage || null;
    setStageExpanded(view, false, options);
    if (currentKey === key) return;
    changeRecord(view.id, view.status, { createIfMissing: canCreateRecord(view), transitionStage: key }, '阶段已保存。');
  }

  function updateStageCapsule(view, record) {
    const stageKey = record?.stage || '';
    const stageIndex = JOB_STAGES.findIndex(({ key }) => key === stageKey);
    const tracked = Boolean(record && stageIndex >= 0);
    const closed = tracked && isClosedStage(stageKey);
    const color = STAGE_COLORS[stageKey] || '#5C5C62';

    view.stageCapsule.classList.toggle('is-tracked', tracked);
    view.stageTrigger.classList.toggle('is-tracked', tracked);
    view.stageTrigger.classList.toggle('is-untracked', !tracked);
    view.stageTrigger.style.setProperty('--stage-color', color);

    view.stageUntrackedLabel.hidden = tracked;
    view.stageKbd.hidden = tracked;
    view.stageDot.hidden = !tracked;
    view.stageCurrent.hidden = !tracked;
    view.stageDots.hidden = !tracked;

    if (tracked) {
      const label = JOB_STAGES[stageIndex].label;
      view.stageCurrent.textContent = label;
      view.stageTrigger.title = `当前阶段：${label}（点击切换 · 快捷键 S）`;
      view.stageTrigger.setAttribute('aria-label', `岗位阶段：${label}，点击展开切换`);
      view.stageDots.classList.toggle('is-closed', closed);
      view.stagePips.forEach((pip, index) => {
        pip.classList.toggle('is-filled', !closed && index <= stageIndex);
      });
    } else {
      view.stageCurrent.textContent = '';
      view.stageTrigger.title = '追踪该岗位投递进度（点击展开 · 快捷键 S）';
      view.stageTrigger.setAttribute('aria-label', '追踪进度，点击展开选择岗位阶段');
      view.stageDots.classList.remove('is-closed');
      for (const pip of view.stagePips) pip.classList.remove('is-filled');
    }

    syncStageTabStops(view);
  }

  function createDossier(id) {
    const bar = element('section', 'boss-job-helper-record-bar');
    bar.setAttribute('aria-label', '新岗 · 岗位档案');
    const row = element('div', 'boss-job-helper-record-row');
    const brand = element('span', 'boss-job-helper-record-brand');
    brand.append(brandMarkIcon(18), element('span', '', '新岗'));
    brand.title = '新岗 · 岗位档案';

    const stageCapsule = element('div', 'boss-job-helper-stage-capsule');
    const stageTriggerWrap = element('div', 'boss-job-helper-stage-trigger-wrap');
    const stageTriggerInner = element('div', 'boss-job-helper-stage-trigger-inner');
    const stageTrigger = button('', 'boss-job-helper-stage-trigger is-untracked');
    stageTrigger.setAttribute('aria-expanded', 'false');
    stageTrigger.setAttribute('aria-controls', 'boss-job-helper-stage-track');
    const stageUntrackedLabel = element('span', 'boss-job-helper-stage-untracked', '+ 追踪进度');
    const stageKbd = element('kbd', 'boss-job-helper-kbd', 'S');
    stageKbd.setAttribute('aria-hidden', 'true');
    const stageDot = element('span', 'boss-job-helper-stage-dot');
    stageDot.setAttribute('aria-hidden', 'true');
    stageDot.hidden = true;
    const stageCurrent = element('span', 'boss-job-helper-stage-current');
    stageCurrent.hidden = true;
    const stageDots = element('span', 'boss-job-helper-stage-dots');
    stageDots.setAttribute('aria-hidden', 'true');
    stageDots.hidden = true;
    const stagePips = Array.from({ length: ACTIVE_STAGE_COUNT }, () => element('span', 'boss-job-helper-stage-pip'));
    stageDots.append(...stagePips);
    stageTrigger.append(stageUntrackedLabel, stageKbd, stageDot, stageCurrent, stageDots);
    stageTriggerInner.append(stageTrigger);
    stageTriggerWrap.append(stageTriggerInner);

    const stageExpand = element('div', 'boss-job-helper-stage-expand');
    stageExpand.id = 'boss-job-helper-stage-track';
    stageExpand.setAttribute('aria-hidden', 'true');
    stageExpand.inert = true;
    const stageExpandInner = element('div', 'boss-job-helper-stage-expand-inner');
    const stageOptions = element('div', 'boss-job-helper-stage-options');
    stageOptions.setAttribute('role', 'radiogroup');
    stageOptions.setAttribute('aria-label', '岗位阶段');
    const stageButtons = JOB_STAGES.map(({ key, label }, index) => {
      const opt = button('', 'boss-job-helper-stage-opt');
      opt.setAttribute('role', 'radio');
      opt.setAttribute('aria-checked', 'false');
      opt.tabIndex = -1;
      const keyHint = element('span', 'boss-job-helper-stage-key', String(index + 1));
      keyHint.setAttribute('aria-hidden', 'true');
      const optLabel = element('span', 'boss-job-helper-stage-opt-label', label);
      opt.append(keyHint, optLabel);
      opt.addEventListener('click', event => {
        if (!event.isTrusted) return;
        selectStage(view, key, { restoreFocus: event.detail === 0 });
      });
      return opt;
    });
    stageOptions.append(...stageButtons);
    const stageClose = button('×', 'boss-job-helper-stage-close');
    stageClose.setAttribute('aria-label', '收起阶段选择');
    stageClose.title = '收起 (Esc)';
    stageClose.tabIndex = -1;
    stageExpandInner.append(stageOptions, stageClose);
    stageExpand.append(stageExpandInner);
    stageCapsule.append(stageTriggerWrap, stageExpand);

    const pills = element('div', 'boss-job-helper-record-pills');
    const count = element('span', 'boss-job-helper-record-pill');
    count.hidden = true;
    const hasMemo = element('span', 'boss-job-helper-record-pill', '有笔记');
    hasMemo.hidden = true;
    pills.append(count, hasMemo);

    const aiMatch = button('', 'boss-job-helper-record-ai is-ai-idle');
    const aiBtnPulse = element('span', 'boss-job-helper-ai-pulse');
    aiBtnPulse.setAttribute('aria-hidden', 'true');
    aiBtnPulse.hidden = true;
    const aiBtnIcon = sparkleIcon(12);
    const aiBtnLabel = element('span', 'boss-job-helper-ai-btn-label', '匹配诊断');
    const aiBtnStale = element('span', 'boss-job-helper-ai-btn-stale');
    aiBtnStale.hidden = true;
    const aiBtnChevron = element('span', 'boss-job-helper-ai-btn-chevron', '▾');
    aiBtnChevron.setAttribute('aria-hidden', 'true');
    aiMatch.append(aiBtnPulse, aiBtnIcon, aiBtnLabel, aiBtnStale, aiBtnChevron);

    const divider = element('span', 'boss-job-helper-record-divider');
    divider.setAttribute('aria-hidden', 'true');
    const toggle = button('', 'boss-job-helper-record-toggle');
    const toggleLabel = element('span', '', '笔记与批注 ▾');
    toggle.append(actionIcon('M4 2h8a1 1 0 0 1 1 1v10a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V3a1 1 0 0 1 1-1ZM6 6h4M6 9h4'), toggleLabel);
    const dashboard = button('看板', 'boss-job-helper-record-dashboard');
    dashboard.prepend(actionIcon('M3 3h10v10H3zM6.5 3v10M9.5 3v10'));
    const headLeft = element('div', 'boss-job-helper-record-head-left');
    headLeft.append(brand, stageCapsule, pills);
    const headActions = element('div', 'boss-job-helper-record-head-actions');
    headActions.append(toggle, dashboard, divider, aiMatch);
    row.append(headLeft, headActions);

    const aiDrawer = element('div', 'boss-job-helper-ai-drawer');
    aiDrawer.id = 'boss-job-helper-ai-drawer';
    aiDrawer.hidden = true;
    aiMatch.setAttribute('aria-controls', aiDrawer.id);
    aiMatch.setAttribute('aria-expanded', 'false');

    const aiControls = element('div', 'boss-job-helper-ai-controls');
    const aiPickers = element('div', 'boss-job-helper-ai-pickers');

    const aiResumeWrap = element('div', 'boss-job-helper-ai-picker-wrap');
    const aiResumeBtn = button('', 'boss-job-helper-ai-picker-btn');
    aiResumeBtn.setAttribute('aria-haspopup', 'menu');
    aiResumeBtn.setAttribute('aria-expanded', 'false');
    const aiResumeValue = element('span', 'boss-job-helper-ai-picker-value', '未导入简历');
    aiResumeBtn.append(
      element('span', 'boss-job-helper-ai-picker-label', '简历'),
      aiResumeValue,
      element('span', 'boss-job-helper-ai-picker-chevron', '▾'),
    );
    const aiResumeMenu = element('div', 'boss-job-helper-ai-menu');
    aiResumeMenu.setAttribute('role', 'menu');
    aiResumeMenu.hidden = true;
    aiResumeWrap.append(aiResumeBtn, aiResumeMenu);

    const aiAgentWrap = element('div', 'boss-job-helper-ai-picker-wrap');
    const aiAgentBtn = button('', 'boss-job-helper-ai-picker-btn');
    aiAgentBtn.setAttribute('aria-haspopup', 'menu');
    aiAgentBtn.setAttribute('aria-expanded', 'false');
    const aiAgentValue = element('span', 'boss-job-helper-ai-picker-value', '检测中…');
    aiAgentBtn.append(
      element('span', 'boss-job-helper-ai-picker-label', 'Agent'),
      aiAgentValue,
      element('span', 'boss-job-helper-ai-picker-chevron', '▾'),
    );
    const aiAgentMenu = element('div', 'boss-job-helper-ai-menu');
    aiAgentMenu.setAttribute('role', 'menu');
    aiAgentMenu.hidden = true;
    aiAgentWrap.append(aiAgentBtn, aiAgentMenu);

    const aiSep = element('span', 'boss-job-helper-ai-sep');
    aiSep.setAttribute('aria-hidden', 'true');
    aiPickers.append(aiResumeWrap, aiSep, aiAgentWrap);

    const aiActions = element('div', 'boss-job-helper-ai-actions');
    const aiDashboardBtn = button('看板 / 手动 ↗', 'boss-job-helper-ai-dashboard-btn');
    const aiRunBtn = button('开始诊断', 'boss-job-helper-ai-run-btn boss-job-helper-record-primary');
    aiActions.append(aiDashboardBtn, aiRunBtn);
    aiControls.append(aiPickers, aiActions);

    const aiBody = element('div', 'boss-job-helper-ai-body');
    aiDrawer.append(aiControls, aiBody);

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
    bar.append(row, aiDrawer, drawer, status);

    // Isolate the entire tracking bar + AI diagnosis drawer inside a closed Shadow Root
    // so BOSS page CSS cannot corrupt alignment/spacing and main-world scripts cannot read resume evidence.
    const barHost = element('div', 'boss-job-helper-record-host');
    const barShadow = barHost.attachShadow({ mode: 'closed' });
    barShadow.adoptedStyleSheets = [sheet];
    barShadow.append(bar);

    const view = {
      id, bar: barHost, shadow: barShadow,
      stageCapsule, stageTrigger, stageUntrackedLabel, stageKbd, stageDot, stageCurrent, stageDots, stagePips,
      stageExpand, stageOptions, stageButtons, stageClose, stageExpanded: false,
      count, hasMemo,
      toggle, toggleLabel, drawer,
      aiMatch, aiBtnPulse, aiBtnIcon, aiBtnLabel, aiBtnStale, aiBtnChevron,
      aiDrawer, aiResumeWrap, aiResumeBtn, aiResumeValue, aiResumeMenu,
      aiAgentWrap, aiAgentBtn, aiAgentValue, aiAgentMenu,
      aiRunBtn, aiDashboardBtn, aiBody,
      aiProgressTitle: null, aiProgressFill: null, aiPreparing: false, aiDrawerSig: '', aiButtonSig: '',
      save, exportButton, remove, annotationList, status, record: null,
      drafts: { nextStep: { control: nextStep, baseline: '' }, memo: { control: memo, baseline: '' } },
    };

    stageTrigger.addEventListener('click', event => {
      if (!event.isTrusted) return;
      if (!vaultReady || !session?.ready || pending.has(id)) return;
      const opening = !view.stageExpanded;
      setStageExpanded(view, opening, {
        focusOption: opening && event.detail === 0,
        restoreFocus: !opening && event.detail === 0,
      });
    });
    stageClose.addEventListener('click', event => {
      setStageExpanded(view, false, { restoreFocus: event.detail === 0 });
    });
    barShadow.addEventListener('pointerdown', event => {
      const path = typeof event.composedPath === 'function' ? event.composedPath() : [event.target];
      if (view.stageExpanded && !path.includes(view.stageCapsule)) {
        setStageExpanded(view, false);
      }
    });
    barShadow.addEventListener('focusin', event => {
      if (view.stageExpanded && event.target instanceof Node && !view.stageCapsule.contains(event.target)) {
        setStageExpanded(view, false);
      }
    });
    stageCapsule.addEventListener('focusout', event => {
      if (view.stageExpanded && event.relatedTarget instanceof Node && !view.stageCapsule.contains(event.relatedTarget)) {
        setStageExpanded(view, false);
      }
    });
    updateStageCapsule(view, null);

    toggle.addEventListener('click', () => {
      const opening = drawer.hidden;
      if (opening && !aiDrawer.hidden) setAiDrawerOpen(view, false);
      setNotesDrawerOpen(view, opening);
    });
    dashboard.addEventListener('click', () => openDashboard(id, status));
    aiMatch.addEventListener('click', event => {
      if (!event.isTrusted) return;
      if (aiDrawer.hidden) openAiDrawer(view);
      else setAiDrawerOpen(view, false);
    });
    aiResumeBtn.addEventListener('click', () => {
      const opening = aiResumeMenu.hidden;
      closeAiMenus(view);
      if (opening) {
        renderResumeMenu(view);
        aiResumeMenu.hidden = false;
        aiResumeBtn.setAttribute('aria-expanded', 'true');
      }
    });
    aiAgentBtn.addEventListener('click', () => {
      const opening = aiAgentMenu.hidden;
      closeAiMenus(view);
      if (opening) {
        renderAgentMenu(view);
        aiAgentMenu.hidden = false;
        aiAgentBtn.setAttribute('aria-expanded', 'true');
      }
    });
    aiRunBtn.addEventListener('click', event => {
      if (!event.isTrusted) return;
      if (activeRuns.has(id)) cancelAiMatch(id);
      else startAiMatch(view);
    });
    aiDashboardBtn.addEventListener('click', () => openDashboardForAi(view));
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

    if (openAiDrawerJobIds.has(id)) {
      setAiDrawerOpen(view, true);
      Promise.all([detectCopilotAgents(false), syncActiveRuns(id)]);
    }
    return view;
  }

  function updateAiMatch(view, record, detailCtx) {
    const match = record?.ai?.match || null;
    const run = activeRuns.get(view.id) || null;
    const staleInfo = computeAiStaleInfo(record, detailCtx);
    const stale = Boolean(!run && staleInfo?.isStale);
    const open = !view.aiDrawer.hidden;

    let stateClass = 'is-ai-idle';
    let label = '匹配诊断';
    let tooltip = '展开匹配诊断';

    if (run) {
      stateClass = 'is-ai-running';
      label = `诊断中 ${formatElapsedSec(run.startedAt)}s`;
      tooltip = `${formatStageText(run)} · 点击展开进度或停止`;
    } else if (match) {
      const verdict = aiVerdicts[match.verdict] || aiVerdicts.jd_only;
      stateClass = verdict[1];
      label = verdict[0];
      tooltip = stale ? staleInfo.reason : `${label} · 点击展开完整诊断`;
    }

    const buttonSig = `${stateClass}|${label}|${stale}|${open}|${tooltip}`;
    if (view.aiButtonSig !== buttonSig) {
      view.aiButtonSig = buttonSig;
      view.aiMatch.className = `boss-job-helper-record-ai ${stateClass}${stale ? ' is-ai-stale' : ''}`;
      view.aiBtnPulse.hidden = !run;
      view.aiBtnIcon.toggleAttribute('hidden', Boolean(run));
      view.aiBtnLabel.textContent = label;
      view.aiBtnStale.hidden = !stale;
      view.aiBtnStale.textContent = stale ? ' · 待更新' : '';
      view.aiBtnChevron.textContent = open ? '▴' : '▾';
      view.aiMatch.title = tooltip;
      view.aiMatch.setAttribute('aria-label', stale ? `${label} · ${tooltip}` : label);
    }

    renderAiDrawer(view, record, staleInfo);
  }

  function updateDossier(view, record, detailCtx) {
    updateAiMatch(view, record, detailCtx);
    const busy = pending.has(view.id);
    const disabled = !vaultReady || !session.ready || busy;
    view.stageCapsule.classList.toggle('is-disabled', disabled);
    view.stageOptions.setAttribute('aria-disabled', String(disabled));
    view.stageTrigger.disabled = disabled;
    view.stageClose.disabled = disabled;
    for (const opt of view.stageButtons) opt.disabled = disabled;
    if (disabled && view.stageExpanded) setStageExpanded(view, false);
    view.aiMatch.disabled = !vaultReady || !session.ready;
    view.save.disabled = disabled;
    view.remove.disabled = view.exportButton.disabled = disabled || !record;
    for (const node of view.annotationList.querySelectorAll('button')) node.disabled = disabled;
    if (session.error) setStatus(view.status, session.error);
    if (view.record === record) return;
    const oldAnnotations = view.record?.annotations;
    view.record = record;
    updateStageCapsule(view, record);
    const annCount = record?.annotations?.length || 0;
    view.remove.hidden = !record;
    view.count.hidden = annCount === 0;
    view.count.textContent = annCount ? `批注 ${annCount}` : '';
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
      chrome.runtime.onMessage.removeListener(onRuntimeMessage);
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
    if (aiTickTimer) {
      clearInterval(aiTickTimer);
      aiTickTimer = null;
    }
    closePopover();
    clearHighlights();
    dossier?.bar.remove();
    dossier = detail = null;
    renderBadges(false);
    records.clear();
    resumeUpdatedAtById.clear();
    aiContext.resumes = [];
    activeRuns.clear();
    aiErrors.clear();
    openAiDrawerJobIds.clear();
    cancelledRunTokens.clear();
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
        const path = typeof event.composedPath === 'function' ? event.composedPath() : [event.target];
        if (popover && !path.includes(popover.node) && !popover.node.contains(event.target)) closePopover();
        if (dossier && (!dossier.aiResumeMenu.hidden || !dossier.aiAgentMenu.hidden)) {
          if (!path.includes(dossier.aiResumeWrap) && !path.includes(dossier.aiAgentWrap)) {
            closeAiMenus(dossier);
          }
        }
        if (dossier?.stageExpanded && !path.includes(dossier.stageCapsule) && !path.includes(dossier.bar)) {
          setStageExpanded(dossier, false);
        }
      }, { capture: true, signal });
      document.addEventListener('focusin', event => {
        if (dossier?.stageExpanded && event.target !== dossier.bar) {
          setStageExpanded(dossier, false);
        }
      }, { capture: true, signal });
      document.addEventListener('keydown', event => {
        if (event.key === 'Escape') {
          if (dossier && !dossier.aiResumeMenu.hidden) {
            closeAiMenus(dossier);
            dossier.aiResumeBtn.focus();
            return;
          }
          if (dossier && !dossier.aiAgentMenu.hidden) {
            closeAiMenus(dossier);
            dossier.aiAgentBtn.focus();
            return;
          }
          if (popover) {
            closePopover();
            return;
          }
          if (dossier?.stageExpanded) {
            event.preventDefault();
            setStageExpanded(dossier, false, { restoreFocus: true });
          }
          return;
        }
        if (!event.isTrusted) return;
        if (event.ctrlKey || event.metaKey || event.altKey || event.isComposing) return;
        if (isEditableEvent(event)) return;
        if (!dossier || !dossier.bar.isConnected || !vaultReady || !session?.ready || pending.has(dossier.id)) return;
        if (event.key === 's' || event.key === 'S') {
          if (event.repeat || popover) return;
          event.preventDefault();
          if (dossier.stageExpanded) {
            setStageExpanded(dossier, false, { restoreFocus: true });
          } else {
            setStageExpanded(dossier, true, { focusOption: true });
          }
          return;
        }
        if (!dossier.stageExpanded) return;
        if (hasFocusOutsideStageCapsule(dossier)) {
          setStageExpanded(dossier, false);
          return;
        }
        if (event.key.length === 1 && event.key >= '1' && event.key <= '7') {
          const stage = JOB_STAGES[Number(event.key) - 1];
          if (!stage) return;
          event.preventDefault();
          selectStage(dossier, stage.key, { restoreFocus: true });
          return;
        }
        if (event.key === 'ArrowRight' || event.key === 'ArrowLeft') {
          event.preventDefault();
          moveStageFocus(dossier, event.key === 'ArrowRight' ? 1 : -1);
          return;
        }
        if (event.key === 'Home' || event.key === 'End') {
          event.preventDefault();
          focusStageOptionAt(dossier, event.key === 'Home' ? 0 : dossier.stageButtons.length - 1);
        }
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
  chrome.runtime.onMessage.addListener(onRuntimeMessage);
  storage.get(VAULT_META_KEY).then(values => {
    if (!vaultMetaChanged) updateVaultReady(values[VAULT_META_KEY]);
  }, () => {
    if (!contextAlive()) teardownAll();
  });
})();
