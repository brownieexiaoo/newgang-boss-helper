import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import vm from 'node:vm';

import {
  BOSS_RESUME_JSON_SCHEMA,
  LEGACY_SCHEMA_VERSION,
  LIMITS,
  SCHEMA_VERSION,
  buildRepairPrompt,
  buildResumeParsePrompt,
  classifyPdfError,
  extractAndValidateResumeJson,
  extractPlainTextFromPdfPages,
  normalizeDateField,
  validatePdfBuffer,
  validateResumePayload,
} from '../resume-schema.mjs';
import {
  buildCliInvocation,
  classifyAgentError,
  createNativeFrameDecoder,
  detectLocalAgents,
  encodeNativeMessage,
  parseResumeWithAgent,
} from '../native-host/host.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const readSource = (relPath) => fs.readFileSync(path.join(root, relPath), 'utf8');

const VALID_RESUME = Object.freeze({
  schemaVersion: SCHEMA_VERSION,
  advantage: '专注 AIGC 产品落地，熟悉 Prompt 工程与 RAG 评测。',
  skills: 'AIGC：Prompt 工程、RAG、Dify 工作流\n产品：PRD、原型设计、Python 数据分析',
  works: [
    {
      company: '示例智能科技有限公司',
      role: 'AIGC 产品经理',
      department: 'AI 应用部',
      industry: '计算机服务',
      startDate: '2024.08',
      endDate: '2026/7',
      isInternship: false,
      skills: ['Prompt 工程', 'RAG'],
      content: '负责 AI 工作流编排与需求评审。\n推动核心模块上线，新人培训周期缩短 60%。',
    },
  ],
  projects: [
    {
      name: '示例记忆框架',
      role: '负责人',
      url: 'github.com/example/demo-repo',
      startDate: '2025年1月',
      endDate: 'Present',
      description: '跨工具轻量记忆管理。\n支持本地 Markdown 同步。',
      achievements: '在 5 个工具中稳定运行。',
    },
  ],
  educations: [
    {
      school: '示例大学',
      major: '认知科学',
      degree: '硕士',
      educationType: '全日制',
      startDate: '2022',
      endDate: '2023',
      experience: '信息学院 · 全日制',
    },
  ],
  certificates: ['英语六级'],
  volunteers: [
    {
      organization: '示例青年志愿者协会',
      role: '活动组织',
      startDate: '2021-03',
      endDate: '2021-09',
      description: '策划并执行校园技术分享活动。',
    },
  ],
  notes: [],
});

test('PDF buffer validation checks empty, size limit, and magic header', () => {
  assert.equal(validatePdfBuffer(new Uint8Array()).code, 'empty');
  assert.equal(validatePdfBuffer(new Uint8Array(LIMITS.maxPdfBytes + 1)).code, 'size_limit');
  assert.equal(validatePdfBuffer(new TextEncoder().encode('not a pdf')).code, 'invalid_pdf');
  assert.equal(validatePdfBuffer(new TextEncoder().encode('   %PDF-1.7\n')).ok, true);
});

test('PDF error classification preserves distinct user-facing codes', () => {
  assert.equal(classifyPdfError({ name: 'PasswordException' }).code, 'encrypted');
  assert.equal(classifyPdfError({ code: 'permission_denied' }).code, 'permission_denied');
  assert.equal(classifyPdfError({ name: 'InvalidPDFException' }).code, 'corrupted');
  assert.equal(classifyPdfError({ code: 'timeout' }).code, 'timeout');
  assert.equal(classifyPdfError({ name: 'AbortError' }).code, 'cancelled');
  assert.equal(classifyPdfError({ code: 'page_limit' }).code, 'page_limit');
});

test('PDF plain-text extraction orders pages and flags empty or garbled pages', () => {
  const res = extractPlainTextFromPdfPages([
    { pageNumber: 2, width: 600, height: 800, rotation: 0, items: [{ str: '第二页内容', transform: [12, 0, 0, 12, 40, 740], height: 12 }] },
    { pageNumber: 1, width: 600, height: 800, rotation: 0, items: [{ str: '第一页标题', transform: [14, 0, 0, 14, 40, 760], height: 14 }] },
    { pageNumber: 3, width: 600, height: 800, rotation: 0, items: [] },
    { pageNumber: 4, width: 600, height: 800, rotation: 0, items: [{ str: '乱码\uFFFD\uE001测试', transform: [12, 0, 0, 12, 40, 740], height: 12 }] },
  ]);
  assert.equal(res.pageCount, 4);
  assert.equal(res.noText, false);
  assert.deepEqual(res.emptyPages, [3]);
  assert.deepEqual(res.garbledPages, [4]);
  assert.ok(res.text.indexOf('第 1 页') < res.text.indexOf('第 2 页'));
});

test('strict schema validation normalizes valid payloads without fabricating months', () => {
  assert.equal(BOSS_RESUME_JSON_SCHEMA.additionalProperties, false);
  // Ensure no empty-string enum entries exist in wire JSON Schema (rejected by Gemini/AGY API).
  const enumWalk = (node) => {
    if (!node || typeof node !== 'object') return;
    if (Array.isArray(node.enum)) {
      for (const item of node.enum) assert.notEqual(item, '');
    }
    for (const val of Object.values(node)) enumWalk(val);
  };
  enumWalk(BOSS_RESUME_JSON_SCHEMA);
  const checked = validateResumePayload(VALID_RESUME);
  assert.equal(checked.ok, true);
  assert.equal(checked.data.works[0].startDate, '2024-08');
  assert.equal(checked.data.works[0].endDate, '2026-07');
  assert.equal(checked.data.projects[0].startDate, '2025-01');
  assert.equal(checked.data.projects[0].endDate, '至今');
  assert.equal(checked.data.projects[0].url, 'https://github.com/example/demo-repo');
  // Year-only stays year-only
  assert.equal(checked.data.educations[0].startDate, '2022');
  assert.equal(checked.data.educations[0].endDate, '2023');
  assert.equal(checked.data.educations[0].educationType, '全日制');
  assert.deepEqual(checked.data.works[0].skills, ['Prompt 工程', 'RAG']);
  assert.deepEqual(checked.data.certificates, ['英语六级']);
  assert.equal(checked.data.volunteers.length, 1);
  assert.ok(checked.data.skills.includes('Dify'));
});

test('strict schema validation rejects extra keys, bad dates, bad order, bad enum, and empty resumes', () => {
  assert.equal(normalizeDateField('2024-13'), null);
  assert.equal(normalizeDateField('abc'), null);

  const badVersion = validateResumePayload({ ...VALID_RESUME, schemaVersion: 'wrong' });
  assert.equal(badVersion.ok, false);
  assert.ok(badVersion.errors.some((e) => e.code === 'invalid_version'));

  const extraKey = validateResumePayload({ ...VALID_RESUME, extraField: 'nope' });
  assert.equal(extraKey.ok, false);
  assert.ok(extraKey.errors.some((e) => e.code === 'unexpected_key'));

  const badDate = validateResumePayload({
    ...VALID_RESUME,
    works: [{ ...VALID_RESUME.works[0], startDate: '去年夏天' }],
  });
  assert.equal(badDate.ok, false);
  assert.ok(badDate.errors.some((e) => e.code === 'invalid_date'));

  const presentStart = validateResumePayload({
    ...VALID_RESUME,
    works: [{ ...VALID_RESUME.works[0], startDate: '至今' }],
  });
  assert.equal(presentStart.ok, false);
  assert.ok(presentStart.errors.some((e) => e.code === 'invalid_date'));

  const reversedDate = validateResumePayload({
    ...VALID_RESUME,
    works: [{ ...VALID_RESUME.works[0], startDate: '2025-06', endDate: '2024-03' }],
  });
  assert.equal(reversedDate.ok, false);
  assert.ok(reversedDate.errors.some((e) => e.code === 'invalid_date_order'));

  const badEduType = validateResumePayload({
    ...VALID_RESUME,
    educations: [{ ...VALID_RESUME.educations[0], educationType: '海外留学' }],
  });
  assert.equal(badEduType.ok, false);
  assert.ok(badEduType.errors.some((e) => e.code === 'invalid_enum'));

  const empty = validateResumePayload({
    schemaVersion: SCHEMA_VERSION,
    advantage: '',
    skills: '',
    works: [],
    projects: [],
    educations: [],
    certificates: [],
    volunteers: [],
    notes: [],
  });
  assert.equal(empty.ok, false);
  assert.ok(empty.errors.some((e) => e.code === 'empty_resume'));

  // Non-string field with broken toString must return validation error instead of throwing.
  const hostile = validateResumePayload({
    ...VALID_RESUME,
    works: [{ ...VALID_RESUME.works[0], company: { toString: null } }],
  });
  assert.equal(hostile.ok, false);
  assert.ok(hostile.errors.some((e) => e.path === '$.works[0].company' && e.code === 'invalid_type'));
});

test('multi-envelope JSON extractor unwraps CLI JSON, JSONL streams, and markdown fences', () => {
  const claudeEnvelope = JSON.stringify({ type: 'result', structured_output: VALID_RESUME });
  assert.equal(extractAndValidateResumeJson(claudeEnvelope).ok, true);

  const fenced = `以下是解析结果：\n\`\`\`json\n${JSON.stringify(VALID_RESUME)}\n\`\`\``;
  assert.equal(extractAndValidateResumeJson(fenced).ok, true);

  const codexJsonl = [
    JSON.stringify({ type: 'thread.started' }),
    JSON.stringify({ type: 'item.completed', item: { type: 'agent_message', text: JSON.stringify(VALID_RESUME) } }),
  ].join('\n');
  assert.equal(extractAndValidateResumeJson(codexJsonl).ok, true);

  const broken = extractAndValidateResumeJson('抱歉我无法解析');
  assert.equal(broken.ok, false);
  assert.equal(broken.errors[0].code, 'invalid_json');

  // Root JSON array wrapping a valid resume must be rejected instead of falling through.
  const rootArray = extractAndValidateResumeJson(JSON.stringify([VALID_RESUME]));
  assert.equal(rootArray.ok, false);
  assert.equal(rootArray.errors[0].code, 'not_object');

  // Ambiguous multiple candidate objects in prose must be rejected for repair retry.
  const ambiguous = extractAndValidateResumeJson(`方案一：${JSON.stringify(VALID_RESUME)}\n方案二：${JSON.stringify(VALID_RESUME)}`);
  assert.equal(ambiguous.ok, false);
  assert.equal(ambiguous.errors[0].code, 'ambiguous_json');
});

test('strict schema validation migrates legacy v1 payloads and preserves oversized values with warnings', () => {
  const legacyV1 = {
    schemaVersion: LEGACY_SCHEMA_VERSION,
    advantage: 'v1 个人优势',
    works: [
      {
        company: '旧版科技公司',
        role: '产品经理',
        department: '',
        industry: '',
        startDate: '2023-01',
        endDate: '2024-06',
        isInternship: false,
        content: '负责核心需求设计。',
        achievements: '转化率提升 30%。',
      },
    ],
    projects: [],
    educations: [
      {
        school: '示例大学',
        major: '计算机',
        degree: '本科',
        startDate: '2019-09',
        endDate: '2023-06',
        experience: '',
      },
    ],
    notes: [],
  };
  const migrated = validateResumePayload(legacyV1);
  assert.equal(migrated.ok, true);
  assert.equal(migrated.data.schemaVersion, SCHEMA_VERSION);
  assert.equal(migrated.data.works[0].content, '负责核心需求设计。\n转化率提升 30%。');
  assert.deepEqual(migrated.data.works[0].skills, []);
  assert.equal(migrated.data.educations[0].educationType, '');
  assert.equal(migrated.data.skills, '');
  assert.deepEqual(migrated.data.certificates, []);
  assert.deepEqual(migrated.data.volunteers, []);

  // Oversized fields must be preserved verbatim and flagged in warnings rather than silently sliced
  const longName = '超长项目名称'.repeat(25); // 150 chars
  const longRole = '资深全栈架构与产品负责人'.repeat(9); // 108 chars
  const oversized = validateResumePayload({
    ...VALID_RESUME,
    projects: [{ ...VALID_RESUME.projects[0], name: longName, role: longRole }],
  });
  assert.equal(oversized.ok, true);
  assert.equal(oversized.data.projects[0].name, longName);
  assert.equal(oversized.data.projects[0].role, longRole);
  assert.ok(oversized.warnings.some((w) => w.includes('项目名称')));
  assert.ok(oversized.warnings.some((w) => w.includes('项目角色')));
});

test('prompt and repair prompt builders enforce schema version, volunteer template, and exact errors', () => {
  const prompt = buildResumeParsePrompt('测试简历原文');
  assert.ok(prompt.includes(SCHEMA_VERSION));
  assert.ok(prompt.includes('测试简历原文'));
  assert.ok(prompt.includes('"organization"'));
  assert.ok(prompt.includes('空数组 []'));

  const repair = buildRepairPrompt('测试简历原文', '{"bad":1}', [
    { path: '$.schemaVersion', code: 'invalid_version', message: `schemaVersion 必须为 "${SCHEMA_VERSION}"` },
  ]);
  assert.ok(repair.includes('$.schemaVersion'));
  assert.ok(repair.includes('{"bad":1}'));
});

test('CLI agent invocations bind prompt flags and duration formats cleanly', () => {
  const agyInv = buildCliInvocation({ id: 'agy', command: '/bin/agy' }, 'PROMPT_BODY', 90000);
  const pIdx = agyInv.args.indexOf('-p');
  assert.ok(pIdx >= 0 && agyInv.args[pIdx + 1] === 'PROMPT_BODY');
  const tIdx = agyInv.args.indexOf('--print-timeout');
  assert.equal(agyInv.args[tIdx + 1], '90s');

  const geminiInv = buildCliInvocation({ id: 'gemini', command: '/bin/gemini' }, 'PROMPT_BODY', 90000);
  assert.equal(geminiInv.args.includes('--output-format'), false);
  assert.equal(geminiInv.stdinText, 'PROMPT_BODY');

  const claudeInv = buildCliInvocation({ id: 'claude', command: '/bin/claude' }, 'PROMPT_BODY', 90000);
  assert.equal(claudeInv.stdinText, 'PROMPT_BODY');
});

test('Native Messaging frame encoder/decoder handles chunked and multi-message buffers', () => {
  const msg1 = { type: 'detect', requestId: 'r1' };
  const msg2 = { type: 'parse:progress', requestId: 'r2', message: '中文消息测试' };
  const combined = Buffer.concat([encodeNativeMessage(msg1), encodeNativeMessage(msg2)]);
  const received = [];
  const push = createNativeFrameDecoder((msg) => received.push(msg));
  // Feed in tiny arbitrary slices to verify framing reassembly
  for (let i = 0; i < combined.length; i += 3) {
    push(combined.subarray(i, i + 3));
  }
  assert.deepEqual(received, [msg1, msg2]);
});

test('parseResumeWithAgent retries with repair prompt on invalid JSON and succeeds on attempt 2', async () => {
  const prompts = [];
  const progressEvents = [];
  let calls = 0;
  const result = await parseResumeWithAgent({
    agent: { id: 'mock', name: 'Mock Agent', protocol: 'cli', command: '/bin/mock' },
    resumeText: '合成测试简历',
    maxRetries: 2,
    onProgress: (ev) => progressEvents.push(ev),
    runner: async (_agent, prompt) => {
      prompts.push(prompt);
      calls += 1;
      if (calls === 1) {
        return { stdout: '{"schemaVersion":"wrong"}', stderr: '', exitCode: 0 };
      }
      return { stdout: JSON.stringify(VALID_RESUME), stderr: '', exitCode: 0 };
    },
  });
  assert.equal(result.ok, true);
  assert.equal(result.attempt, 2);
  assert.equal(calls, 2);
  assert.deepEqual(
    progressEvents.map((e) => e.stage),
    ['running', 'validating', 'retrying', 'validating']
  );
  assert.ok(prompts[1].includes('invalid_version') || prompts[1].includes('schemaVersion'));
});

test('parseResumeWithAgent aborts immediately on fatal errors (quota/auth/cancel) without retrying', async () => {
  let quotaCalls = 0;
  const quotaRes = await parseResumeWithAgent({
    agent: { id: 'mock', name: 'Mock Agent', protocol: 'cli', command: '/bin/mock' },
    resumeText: '合成测试简历',
    maxRetries: 2,
    runner: async () => {
      quotaCalls += 1;
      return { stdout: '', stderr: 'Error: usage_limit_reached (429)', exitCode: 1 };
    },
  });
  assert.equal(quotaRes.ok, false);
  assert.equal(quotaRes.code, 'quota_exceeded');
  assert.equal(quotaCalls, 1);

  const ac = new AbortController();
  ac.abort();
  const cancelRes = await parseResumeWithAgent({
    agent: { id: 'mock', name: 'Mock Agent', protocol: 'cli', command: '/bin/mock' },
    resumeText: '合成测试简历',
    signal: ac.signal,
    runner: async () => {
      throw new Error('should not run');
    },
  });
  assert.equal(cancelRes.ok, false);
  assert.equal(cancelRes.code, 'cancelled');
  assert.equal(classifyAgentError('401 Unauthorized', '', 1, null).fatal, true);
  assert.ok(Array.isArray(detectLocalAgents([])));
});

test('background keeps openDashboard intact, preserves binding across worker restart, and avoids reload on repeated open', async () => {
  const sessionStore = {};
  const sidePanelState = new Map();
  const createRuntime = () => {
    const calls = [];
    const messages = [];
    const updates = [];
    const removals = [];
    const track = (method) => async (...args) => {
      calls.push([method, ...args]);
      if (method === 'options' && args[0] && Number.isInteger(args[0].tabId)) {
        const prev = sidePanelState.get(args[0].tabId) || {};
        sidePanelState.set(args[0].tabId, { ...prev, ...args[0] });
      }
    };
    vm.runInNewContext(readSource('background.js'), {
      crypto: globalThis.crypto,
      URLSearchParams: globalThis.URLSearchParams,
      chrome: {
        runtime: {
          id: 'synthetic-extension',
          getURL: (file) => `chrome-extension://synthetic-extension/${file}`,
          onMessage: { addListener: (fn) => messages.push(fn) },
        },
        storage: {
          session: {
            get: async (key) => ({ [key]: sessionStore[key] ? structuredClone(sessionStore[key]) : undefined }),
            set: async (obj) => { Object.assign(sessionStore, structuredClone(obj)); },
          },
        },
        tabs: {
          query: async () => [],
          create: track('create'),
          update: track('update'),
          onUpdated: { addListener: (fn) => updates.push(fn) },
          onRemoved: { addListener: (fn) => removals.push(fn) },
        },
        windows: { update: track('focus') },
        sidePanel: {
          setOptions: track('options'),
          getOptions: async ({ tabId }) => structuredClone(sidePanelState.get(tabId) || { enabled: false }),
          open: track('open'),
        },
      },
    }, { filename: 'background.js' });

    const send = (message, sender) => {
      for (const fn of messages) {
        let reply;
        const p = new Promise((r) => { reply = r; });
        const asyncRet = fn(message, sender, (res) => reply(structuredClone(res)));
        if (asyncRet === true) return p;
      }
      return undefined;
    };
    return { calls, send };
  };

  const resumeUrl = 'https://www.zhipin.com/web/geek/resume';
  const sw1 = createRuntime();
  assert.deepEqual(await sw1.send({ type: 'openDashboard', jobId: 'j1' }, { frameId: 0, tab: { id: 1 } }), { ok: true });
  assert.deepEqual(await sw1.send({ type: 'resume:openSidePanel' }, { frameId: 0, tab: { id: 8, windowId: 1 }, url: resumeUrl }), { ok: true, supported: true });
  const optionsAfterFirst = sw1.calls.filter(([m, arg]) => m === 'options' && arg.tabId === 8);
  assert.equal(optionsAfterFirst.length, 1);
  assert.ok(optionsAfterFirst[0][1].path.startsWith('resume-panel.html?bind='));
  const firstPath = optionsAfterFirst[0][1].path;

  // Second click in same SW must NOT call setOptions again
  assert.deepEqual(await sw1.send({ type: 'resume:openSidePanel' }, { frameId: 0, tab: { id: 8, windowId: 1 }, url: resumeUrl }), { ok: true, supported: true });
  assert.equal(sw1.calls.filter(([m, arg]) => m === 'options' && arg.tabId === 8).length, 1);

  // Simulated MV3 service worker restart: clicking again must recover existing binding and NOT rewrite setOptions/path
  const sw2 = createRuntime();
  assert.deepEqual(await sw2.send({ type: 'resume:openSidePanel' }, { frameId: 0, tab: { id: 8, windowId: 1 }, url: resumeUrl }), { ok: true, supported: true });
  assert.equal(sw2.calls.filter(([m, arg]) => m === 'options' && arg.tabId === 8).length, 0);
  assert.equal(sw2.calls.filter(([m, arg]) => m === 'open' && arg.tabId === 8).length, 1);
  assert.equal(sidePanelState.get(8).path, firstPath);
});

test('background isolates active parses per scope, retains input/outcome until ack, and serializes history mutations', async () => {
  const localStore = {};
  const sessionStore = {};
  const connectListeners = [];
  const messageListeners = [];
  const nativeMessagesSent = [];
  let nativeOnMessage = null;
  let nativeDisconnected = false;
  let failLocalSet = false;

  vm.runInNewContext(readSource('background.js'), {
    crypto: globalThis.crypto,
    URLSearchParams: globalThis.URLSearchParams,
    chrome: {
      runtime: {
        id: 'synthetic-extension',
        getURL: (file) => `chrome-extension://synthetic-extension/${file}`,
        onMessage: { addListener: (fn) => messageListeners.push(fn) },
        onConnect: { addListener: (fn) => connectListeners.push(fn) },
        connectNative: () => {
          nativeDisconnected = false;
          return {
            postMessage: (m) => nativeMessagesSent.push(structuredClone(m)),
            disconnect: () => { nativeDisconnected = true; },
            onMessage: { addListener: (fn) => { nativeOnMessage = fn; } },
            onDisconnect: { addListener: () => {} },
          };
        },
      },
      storage: {
        local: {
          get: async (key) => ({ [key]: localStore[key] ? structuredClone(localStore[key]) : undefined }),
          set: async (obj) => {
            if (failLocalSet) throw new Error('QUOTA_BYTES');
            Object.assign(localStore, structuredClone(obj));
          },
          remove: async (key) => { delete localStore[key]; },
        },
        session: {
          get: async (key) => ({ [key]: sessionStore[key] ? structuredClone(sessionStore[key]) : undefined }),
          set: async (obj) => { Object.assign(sessionStore, structuredClone(obj)); },
          remove: async (key) => { delete sessionStore[key]; },
        },
      },
      tabs: {
        query: async () => [],
        onUpdated: { addListener: () => {} },
        onRemoved: { addListener: () => {} },
      },
      windows: { update: async () => {} },
      sidePanel: { setOptions: async () => {}, open: async () => {} },
    },
  }, { filename: 'background.js' });

  const openPanelPort = (scope = 'tab-a') => {
    const received = [];
    let onMsg = null;
    let onDisc = null;
    const port = {
      name: `newgang-resume-bridge:${encodeURIComponent(scope)}`,
      sender: { id: 'synthetic-extension' },
      postMessage: (m) => received.push(structuredClone(m)),
      onMessage: { addListener: (fn) => { onMsg = fn; } },
      onDisconnect: { addListener: (fn) => { onDisc = fn; } },
    };
    connectListeners.forEach((fn) => fn(port));
    return {
      received,
      send: (m) => onMsg(m),
      close: () => onDisc(),
    };
  };

  // 1. Tab A starts parse; Tab B must NOT receive Tab A's job or cancel Tab A's job
  const tabA1 = openPanelPort('tab-a');
  const tabB = openPanelPort('tab-b');
  await new Promise((r) => setTimeout(r, 0));
  tabA1.send({ type: 'parse', requestId: 'req-a1', agentId: 'agy', agentName: 'Antigravity CLI', fileName: 'A.pdf', pdfPageCount: 2, resumeText: 'A正文' });
  tabB.send({ type: 'cancel' });
  assert.equal(nativeMessagesSent.some((m) => m.type === 'cancel'), false);

  // 2. Close Tab A mid-parse -> reopen Tab A restores activeJob WITH resumeText & pdfPageCount
  tabA1.close();
  assert.equal(nativeDisconnected, false);
  nativeOnMessage({ type: 'parse:progress', requestId: 'req-a1', stage: 'validating', attempt: 1, maxAttempts: 3, message: '校验中…' });
  assert.equal(tabB.received.some((m) => m.type === 'parse:progress'), false);

  const tabA2 = openPanelPort('tab-a');
  await new Promise((r) => setTimeout(r, 0));
  const restoredA = tabA2.received.find((m) => m.type === 'bridge:state');
  assert.equal(restoredA?.activeJob?.requestId, 'req-a1');
  assert.equal(restoredA?.activeJob?.resumeText, 'A正文');
  assert.equal(restoredA?.activeJob?.pdfPageCount, 2);
  assert.equal(restoredA?.activeJob?.stage, 'validate');

  // 3. Close both Tab A and Tab B; simulate storage.local failure -> outcome retains parsed data until ack
  tabA2.close();
  tabB.close();
  failLocalSet = true;
  nativeOnMessage({ type: 'parse:result', requestId: 'req-a1', ok: true, agentId: 'agy', agentName: 'Antigravity CLI', attempt: 1, data: VALID_RESUME, warnings: [] });
  await new Promise((r) => setTimeout(r, 20));
  assert.equal(nativeDisconnected, true);

  // Reopen Tab A WITHOUT sending ack -> closing again must still retain pendingOutcome for next open
  const tabA3 = openPanelPort('tab-a');
  await new Promise((r) => setTimeout(r, 0));
  const state3 = tabA3.received.find((m) => m.type === 'bridge:state');
  assert.equal(state3?.pendingOutcome?.ok, true);
  assert.equal(state3?.pendingOutcome?.persistenceFailed, true);
  assert.equal(state3?.pendingOutcome?.historyRecordId, null);
  assert.equal(state3?.pendingOutcome?.data?.schemaVersion, SCHEMA_VERSION);
  tabA3.close();

  const tabA4 = openPanelPort('tab-a');
  await new Promise((r) => setTimeout(r, 0));
  assert.equal(tabA4.received.find((m) => m.type === 'bridge:state')?.pendingOutcome?.requestId, 'req-a1');
  tabA4.send({ type: 'outcome:ack', requestId: 'req-a1' });
  tabA4.close();

  const tabA5 = openPanelPort('tab-a');
  await new Promise((r) => setTimeout(r, 0));
  assert.equal(tabA5.received.find((m) => m.type === 'bridge:state')?.pendingOutcome, null);
  tabA5.close();

  // 4. Single-owner history mutation via resume:history:mutate works cleanly
  failLocalSet = false;
  const sendRuntimeMsg = (msg) =>
    new Promise((resolve) => {
      for (const fn of messageListeners) {
        if (fn(msg, { id: 'synthetic-extension' }, (res) => resolve(structuredClone(res))) === true) return;
      }
    });
  const prep = await sendRuntimeMsg({ type: 'resume:history:mutate', op: 'prepend', record: { id: 'h1', fileName: 'B.pdf', parsedAt: 1, parsedByLabel: 'Codex', data: VALID_RESUME, warnings: [], syncedCardKeys: [] } });
  assert.equal(prep.ok, true);
  assert.equal(localStore['newgang:resumeHistory'].length, 1);
  const del = await sendRuntimeMsg({ type: 'resume:history:mutate', op: 'delete', id: 'h1' });
  assert.equal(del.ok, true);
  assert.equal(localStore['newgang:resumeHistory'], undefined);
});

test('resume content script scopes field patterns per section and never triggers submit/click/Enter', () => {
  const content = readSource('resume.js');
  assert.doesNotMatch(content, /(?:\.\s*(?:click|submit|requestSubmit)\b|\[\s*['"](?:click|submit|requestSubmit)['"]\s*\])\s*(?:\?\.\s*)?\(/);
  assert.doesNotMatch(content, /\bKeyboardEvent\s*\(|\b(?:Event|MouseEvent|PointerEvent)\s*\(\s*['"](?:click|submit|keydown|keypress|keyup)['"]/);
  assert.match(content, /SECTION_FIELD_PATTERNS/);
  assert.match(content, /function resolveFieldKey\(/);
  assert.match(content, /ambiguousKeys/);
});
