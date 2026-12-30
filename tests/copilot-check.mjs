import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { setImmediate } from 'node:timers/promises';
import { test } from 'node:test';
import vm from 'node:vm';
import schema from '../copilot-schema.js';
import '../core.js';
import { HOST_VERSION, buildCliInvocation, runCopilotWithAgent } from '../native-host/host.mjs';

const core = globalThis.JobCore;
const START = new Date(2025, 0, 2, 3, 4).getTime();
const JOB_ID = 'manual-fixture';
const JOB_KEY = `job:${JOB_ID}`;
const JD = '负责订单服务的接口设计、故障演练与上线后的监控告警维护。';

function job(fields = {}) {
  return {
    id: JOB_ID, title: '后端工程师', company: '示例研发组', stage: 'saved',
    jdText: JD, memo: '手写面试笔记', nextStep: '复习接口设计', createdAt: START, updatedAt: START,
    ...fields,
  };
}

const RESUME = {
  id: 'resume-fixture', fileName: '合成履历.pdf', parsedAt: START, updatedAt: START,
  warnings: ['合成解析警告'], syncedCardKeys: ['已同步测试卡片'],
  data: {
    schemaVersion: 'boss-resume/v2', skills: '接口设计与监控',
    works: [{ company: '示例软件组', role: '后端开发', content: '维护订单服务的告警规则。' }],
    projects: [{ name: '订单演练', description: '模拟超时并回放请求。' }],
  },
};

const MATCH = {
  verdict: 'strong', summary: '告警维护经历与岗位职责匹配。',
  highlights: [{ requirement: '维护告警', evidence: '维护订单服务的告警规则' }],
  gaps: [{ gap: '未体现值班经验', mitigation: '准备说明演练时如何处理超时' }],
  risks: ['需确认轮值安排'],
};
const MATCH_JD = {
  verdict: 'jd_only', summary: '岗位同时关注接口设计与故障响应。',
  coreRequirements: ['维护监控告警'], risks: ['需确认轮值安排'],
};
const GREETING = {
  drafts: [
    { style: 'project_fit', label: '项目对标', text: '您好，我维护过订单告警，希望了解贵组的监控建设。' },
    { style: 'concise', label: '简洁约聊', text: '您好，我对订单服务岗位感兴趣，方便交流吗？' },
  ],
};
const INTERVIEW_JD = {
  focusAreas: ['监控和故障演练'],
  deepDiveQuestions: [{ question: '如何排查订单超时？', angle: '从监控指标和请求链路入手' }],
  reverseQuestions: ['团队如何组织故障演练？'],
};
const INTERVIEW = {
  ...INTERVIEW_JD,
  deepDiveQuestions: [{ ...INTERVIEW_JD.deepDiveQuestions[0], resumeAnchor: '订单演练' }],
  weaknessDefenses: [{ point: '未体现值班经验', defense: '说明演练中的告警定位步骤' }],
};
const VALID_CASES = [
  ['match', 'resume_jd', MATCH], ['match', 'jd_only', MATCH_JD],
  ['greeting', 'resume_jd', GREETING],
  ['interview', 'resume_jd', INTERVIEW], ['interview', 'jd_only', INTERVIEW_JD],
];

for (const [task, mode, payload] of VALID_CASES) {
  test(`${task}/${mode} accepts structured output and manual JSON`, () => {
    const validated = schema.validateCopilotOutput(task, mode, payload);
    assert.equal(validated.ok, true, JSON.stringify(validated.errors));
    assert.equal(validated.data.mode, mode);
    const manual = schema.parseManualCopilotInput(task, mode, JSON.stringify(payload));
    assert.equal(manual.ok, true, JSON.stringify(manual.errors));
    assert.deepEqual(manual.data, validated.data);
  });
}

test('JD-only output rejects greeting, resume evidence, anchors and model-supplied resume metadata', () => {
  const rejectedGreeting = schema.validateCopilotOutput('greeting', 'jd_only', GREETING);
  assert.equal(rejectedGreeting.ok, false);
  assert.equal(rejectedGreeting.errors[0].code, 'invalid_task_mode');
  const injected = { resumeId: RESUME.id, resumeFileName: RESUME.fileName, resumeUpdatedAt: START };
  const cases = [
    ['match', { ...MATCH_JD, highlights: MATCH.highlights }, ['$.highlights']],
    ['match', { ...MATCH_JD, gaps: MATCH.gaps }, ['$.gaps']],
    ['interview', { ...INTERVIEW_JD, deepDiveQuestions: INTERVIEW.deepDiveQuestions }, ['$.deepDiveQuestions[0].resumeAnchor']],
    ['interview', { ...INTERVIEW_JD, weaknessDefenses: INTERVIEW.weaknessDefenses }, ['$.weaknessDefenses']],
    ...[['match', MATCH_JD], ['interview', INTERVIEW_JD]].map(([task, content]) =>
      [task, { ...content, ...injected }, Object.keys(injected).map(key => `$.${key}`)]),
  ];
  for (const [task, payload, fields] of cases) {
    const result = schema.validateCopilotOutput(task, 'jd_only', payload);
    assert.equal(result.ok, false, `${task}: ${fields.join(', ')}`);
    assert.deepEqual(result.errors.map(error => error.path).sort(), fields.sort());
  }
  for (const [task, payload] of [['match', MATCH_JD], ['interview', INTERVIEW_JD]]) {
    const result = schema.validateCopilotOutput(task, 'jd_only', payload, injected);
    assert.equal(result.ok, true);
    assert.equal(result.data.resumeId, '');
    assert.equal(result.data.resumeFileName, '');
    assert.equal(result.data.resumeUpdatedAt, 0);
  }
});

test('resume context retains facts under 6000 characters without runtime fields', () => {
  const oversized = {
    ...RESUME,
    data: {
      ...RESUME.data, warnings: RESUME.warnings, syncedCardKeys: RESUME.syncedCardKeys,
      works: Array.from({ length: 20 }, (_, i) => ({
        ...RESUME.data.works[0], content: `合成工作${i}：${'维护监控与告警。'.repeat(200)}`,
      })),
    },
  };
  assert.ok(JSON.stringify(oversized.data.works).length > 6000);
  for (const task of ['match', 'greeting', 'interview']) {
    const context = schema.serializeResumeForCopilot(oversized, task);
    const json = JSON.stringify(context);
    assert.ok(json.length <= 6000, `${task}: ${json.length} characters`);
    assert.doesNotMatch(json, /warnings|syncedCardKeys|合成解析警告|已同步测试卡片|合成履历/);
    assert.equal(context.works[0].role, '后端开发');
    assert.match(context.works[0].content, /^合成工作0：维护监控与告警。/);
    assert.equal(context.projects[0].name, '订单演练');
    assert.equal(context.skills, RESUME.data.skills);
  }
});

test('job context omits notes and cached AI and distinguishes full JD from a short excerpt', () => {
  const source = job({ ai: { match: MATCH }, annotations: [{ quote: '故障演练', note: '确认频率' }] });
  const context = schema.serializeJobForCopilot(source);
  assert.equal(context.hasFullJd, true);
  assert.equal(context.jdText, JD);
  assert.deepEqual(context.annotations, [{ quote: '故障演练', note: '确认频率' }]);
  assert.equal(Object.hasOwn(context, 'memo'), false);
  assert.equal(Object.hasOwn(context, 'ai'), false);
  assert.doesNotMatch(JSON.stringify(context), /手写面试笔记|告警维护经历与岗位职责匹配/);
  for (const jdText of ['', '负责接口']) {
    assert.equal(schema.serializeJobForCopilot(job({ jdText })).hasFullJd, false);
  }
});

test('combined AI payload is trimmed deterministically by UTF-8 bytes and remains valid JSON', () => {
  const rows = (count, make) => Array.from({ length: count }, (_, index) => make(index));
  const bulk = {
    match: {
      mode: 'resume_jd', verdict: 'stretch', summary: '诊断'.repeat(80),
      highlights: rows(4, () => ({ requirement: '岗位'.repeat(30), evidence: '证据'.repeat(50) })),
      gaps: rows(3, () => ({ gap: '缺口'.repeat(30), mitigation: '建议'.repeat(50) })),
      risks: rows(4, () => '风险'.repeat(40)),
    },
    greetings: {
      mode: 'resume_jd', drafts: ['project_fit', 'concise', 'pain_point'].map(style => ({
        style, label: '招呼'.repeat(8), text: `您好！“订单”\\${'很期待交流'.repeat(42)}`,
      })),
    },
    interview: {
      mode: 'resume_jd', focusAreas: rows(4, () => '重点'.repeat(30)),
      deepDiveQuestions: rows(5, () => ({ question: '问题'.repeat(45), resumeAnchor: '经历'.repeat(30), angle: '思路'.repeat(60) })),
      weaknessDefenses: rows(3, () => ({ point: '短板'.repeat(30), defense: '回应'.repeat(60) })),
      reverseQuestions: rows(4, () => '反问'.repeat(40)),
    },
  };
  const original = JSON.stringify(bulk);
  assert.ok(original.length < 12288 && Buffer.byteLength(original, 'utf8') > 12288);
  const result = schema.enforceJobAiByteBudget(bulk);
  const bounded = JSON.stringify(result);
  assert.ok(Buffer.byteLength(bounded, 'utf8') <= 12288);
  assert.equal(JSON.stringify(bulk), original, 'trimming must not mutate the source');
  assert.equal(JSON.stringify(schema.enforceJobAiByteBudget(JSON.parse(original))), bounded);
  const parsed = JSON.parse(bounded);
  for (const [task, key] of [['match', 'match'], ['greeting', 'greetings'], ['interview', 'interview']]) {
    const { mode, ...content } = parsed[key];
    assert.equal(mode, 'resume_jd');
    const validation = schema.validateCopilotOutput(task, mode, content);
    assert.equal(validation.ok, true, `${key}: ${JSON.stringify(validation.errors)}`);
  }
});

test('manual plain-text fallback is greeting-only and never accepts broken JSON', () => {
  const text = '您好，想和您聊聊订单接口的维护工作。';
  const greeting = schema.parseManualCopilotInput('greeting', 'resume_jd', `  ${text}\n`);
  assert.equal(greeting.ok, true);
  assert.equal(greeting.data.drafts.length, 1);
  assert.equal(greeting.data.drafts[0].text, text);
  for (const [task, mode] of VALID_CASES) {
    if (task !== 'greeting') assert.equal(schema.parseManualCopilotInput(task, mode, text).ok, false);
    assert.equal(schema.parseManualCopilotInput(task, mode, '  {"草稿":').ok, false);
  }
  assert.equal(schema.parseManualCopilotInput('greeting', 'jd_only', text).ok, false);
});

test('core JD fingerprint matches the shared schema for empty, whitespace and Unicode inputs', () => {
  const unicode = job({ title: '  后端\t工程师 ', jdText: '  接口\r\n  演练 😀  é  \ud800 ' });
  const normalized = { ...unicode, title: '后端 工程师', jdText: '接口 演练 😀 é \ufffd' };
  for (const input of [undefined, {}, { jdText: '\t' }, job(), unicode, normalized, { ...unicode, salary: '20-30K' }]) {
    assert.equal(core.computeJdFingerprint(input), schema.computeJdFingerprint(input));
  }
  assert.equal(core.computeJdFingerprint({}), '');
  assert.equal(core.computeJdFingerprint(unicode), core.computeJdFingerprint(normalized));
  assert.notEqual(core.computeJdFingerprint(job()), core.computeJdFingerprint(job({ jdText: '工作要求已调整' })));
});

test('legacy v2 and v3 backups without Copilot data still restore the job and notes', () => {
  for (const schemaVersion of [2, 3]) {
    const restored = core.parseBackupPayload(JSON.stringify({
      app: 'newgang-boss-helper', schemaVersion, exportedAt: START, data: { [JOB_KEY]: job() },
    }));
    assert.equal(restored.ok, true, restored.error);
    assert.equal(restored.schemaVersion, schemaVersion);
    assert.equal(restored.stats.jobs, 1);
    assert.equal(restored.data[JOB_KEY].jdText, JD);
    assert.equal(restored.data[JOB_KEY].memo, '手写面试笔记');
    assert.equal(Object.hasOwn(restored.data[JOB_KEY], 'ai'), false);
    assert.equal(Object.hasOwn(restored.data, 'copilotSettings'), false);
  }
});

function storedOutput(content, generatedAt = START) {
  return { ...content, mode: 'resume_jd', generatedAt };
}

test('merge retains complementary AI slots and clears a missing default resume', () => {
  const local = {
    [JOB_KEY]: job({ ai: { match: storedOutput(MATCH) } }),
    'newgang:resumeHistory': [RESUME],
    copilotSettings: { defaultResumeId: RESUME.id, preferredAgent: 'agy' },
  };
  const incoming = {
    [JOB_KEY]: job({ memo: '更新的手写笔记', updatedAt: START + 1, ai: { interview: storedOutput(INTERVIEW, START + 1) } }),
    copilotSettings: { defaultResumeId: '已删除履历', preferredAgent: 'codex' },
  };
  const { data } = core.mergeBackupPayloads(local, incoming, { localUpdatedAt: START, incomingExportedAt: START + 1 });
  assert.equal(data[JOB_KEY].memo, '更新的手写笔记');
  assert.equal(data[JOB_KEY].ai.match.summary, MATCH.summary);
  assert.deepEqual(data[JOB_KEY].ai.interview.deepDiveQuestions, INTERVIEW.deepDiveQuestions);
  assert.deepEqual(data['newgang:resumeHistory'].map(({ id }) => id), [RESUME.id]);
  assert.deepEqual(data.copilotSettings, { defaultResumeId: '', preferredAgent: 'codex' });
});

test('merge selects the newer generatedAt separately for all three AI slots', () => {
  const local = job({ updatedAt: START + 4, ai: {
    match: storedOutput({ ...MATCH, summary: '新诊断' }, START + 3),
    greetings: storedOutput(GREETING, START + 1),
    interview: storedOutput({ ...INTERVIEW, focusAreas: ['新考察重点'] }, START + 3),
  } });
  const incoming = job({ updatedAt: START + 5, ai: {
    match: storedOutput(MATCH, START + 1),
    greetings: storedOutput({ drafts: [{ ...GREETING.drafts[0], text: '新招呼草稿' }, GREETING.drafts[1]] }, START + 3),
    interview: storedOutput(INTERVIEW, START + 1),
  } });
  const { data } = core.mergeBackupPayloads({ [JOB_KEY]: local }, { [JOB_KEY]: incoming });
  const { match, greetings, interview } = data[JOB_KEY].ai;
  assert.deepEqual([match.generatedAt, greetings.generatedAt, interview.generatedAt], Array(3).fill(START + 3));
  assert.equal(match.summary, '新诊断');
  assert.equal(greetings.drafts[0].text, '新招呼草稿');
  assert.deepEqual(interview.focusAreas, ['新考察重点']);
});

test('Markdown adds only existing AI sections and preserves the original non-AI export', () => {
  const original = `---
id: "manual-fixture"
title: "后端工程师"
company: "示例研发组"
salary: ""
area: ""
stage: "saved"
stage_label: "待投递"
next_step: "复习接口设计"
hr_active: ""
url: ""
created_at: "2025-01-02 03:04"
updated_at: "2025-01-02 03:04"
---

# 后端工程师 - 示例研发组

- 薪资：— / 地区：— / 阶段：待投递 / 下一步：复习接口设计 / 原链接：—

## 面试与笔试笔记

手写面试笔记

## JD 划词批注

（暂无批注）

## 流程时间线

- 2025-01-02 03:04 · 待投递

## JD 原文备份

${JD}
`;
  const match = storedOutput(MATCH);
  const interview = storedOutput(INTERVIEW);
  assert.equal(core.renderJobMarkdown(job()), original);
  assert.equal(core.renderJobMarkdown(job({ ai: { greetings: storedOutput(GREETING) } })), original);
  for (const ai of [{ match }, { interview }, { match, interview }]) {
    const markdown = core.renderJobMarkdown(job({ ai }));
    const headings = markdown.match(/^## AI .+$/gm);
    assert.deepEqual(headings, [
      ...(ai.match ? ['## AI 匹配诊断'] : []),
      ...(ai.interview ? ['## AI 面试准备提纲'] : []),
    ]);
    if (ai.match) assert.ok(markdown.includes(MATCH.highlights[0].evidence));
    if (ai.interview) assert.ok(markdown.includes(INTERVIEW.deepDiveQuestions[0].question));
    assert.equal(markdown.replace(/^## AI [\s\S]*?(?=^## JD 划词批注)/m, ''), original);
  }
});

test('host 2.1.0 passes the custom schema through all schema-enabled CLI adapters', t => {
  assert.equal(HOST_VERSION, '2.1.0');
  const schemaJsonString = '{"type":"object","description":"合成任务契约"}';
  for (const id of ['agy', 'claude', 'codex']) {
    const invocation = buildCliInvocation({ id, command: 'synthetic-agent' }, '合成提示词', 90000, schemaJsonString);
    const flag = id === 'codex' ? '--output-schema' : '--json-schema';
    const index = invocation.args.indexOf(flag);
    if (invocation.cleanupFile) t.after(() => fs.rmSync(invocation.cleanupFile, { force: true }));
    assert.ok(index >= 0, `${id} omitted ${flag}`);
    const value = invocation.args[index + 1];
    assert.equal(id === 'codex' ? fs.readFileSync(value, 'utf8') : value, schemaJsonString);
  }
});

test('host rejects unknown task/mode and greeting without a resume mode before running an agent', async () => {
  for (const [task, mode] of [['unknown', 'jd_only'], ['match', 'unknown'], ['greeting', 'jd_only']]) {
    const result = await runCopilotWithAgent({ task, mode, onProgress: () => assert.fail('invalid request reached the CLI') });
    assert.equal(result.ok, false);
    assert.equal(result.code, 'invalid_request');
  }
});

// Use a local executable double: runCopilotWithAgent does not accept an injected runner.
function fakeClaude(t, { stdout = '', stderr = '', exitCode = 0, repairedOutput = stdout } = {}) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'newgang-copilot-test-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const command = path.join(dir, 'synthetic-agent.cjs');
  const transcript = path.join(dir, 'prompts.jsonl');
  fs.writeFileSync(command, `#!/usr/bin/env node
const fs = require('node:fs');
const prompt = fs.readFileSync(0, 'utf8');
fs.appendFileSync(${JSON.stringify(transcript)}, JSON.stringify(prompt) + '\\n');
process.stdout.write(prompt.includes('上一条输出未通过校验') ? ${JSON.stringify(repairedOutput)} : ${JSON.stringify(stdout)});
process.stderr.write(${JSON.stringify(stderr)});
process.exitCode = ${exitCode};
`, { mode: 0o700 });
  return {
    agent: { id: 'claude', name: '合成 Agent', command },
    prompts: () => fs.readFileSync(transcript, 'utf8').trimEnd().split('\n').map(line => JSON.parse(line)),
  };
}

function runHost(agent, overrides = {}) {
  return runCopilotWithAgent({ agent, task: 'match', mode: 'jd_only', jobContext: job(), timeoutMs: 4000, ...overrides });
}

test('host repairs invalid JSON once and succeeds on attempt 2', async t => {
  const bad = '{"不完整":';
  const cli = fakeClaude(t, { stdout: bad, repairedOutput: JSON.stringify(MATCH_JD) });
  const result = await runHost(cli.agent);
  assert.equal(result.ok, true, result.message);
  assert.equal(result.attempt, 2);
  assert.equal(result.data.summary, MATCH_JD.summary);
  const prompts = cli.prompts();
  assert.equal(prompts.length, 2);
  assert.ok(prompts[0].includes(JD));
  assert.doesNotMatch(prompts[0], /上一条输出未通过校验/);
  assert.match(prompts[1], /上一条输出未通过校验/);
  assert.ok(prompts[1].includes(JSON.stringify(bad)));
  assert.match(prompts[1], /invalid_json/);
});

for (const [code, stderr] of [['quota_exceeded', '429 quota exceeded'], ['auth_required', '401 Unauthorized']]) {
  test(`host returns ${code} on attempt 1 without retrying`, async t => {
    const cli = fakeClaude(t, { stderr, exitCode: 1 });
    const result = await runHost(cli.agent);
    assert.equal(result.ok, false);
    assert.equal(result.code, code);
    assert.equal(result.attempt, 1);
    assert.equal(cli.prompts().length, 1);
  });
}

test('host aborts a running attempt without validation or retry', async t => {
  const cli = fakeClaude(t, { stdout: JSON.stringify(MATCH_JD) });
  const controller = new AbortController();
  const progress = [];
  const result = await runHost(cli.agent, {
    signal: controller.signal,
    onProgress(event) {
      progress.push(event.stage);
      if (event.stage === 'running') queueMicrotask(() => controller.abort());
    },
  });
  assert.equal(result.ok, false);
  assert.equal(result.code, 'cancelled');
  assert.equal(result.attempt, 1);
  assert.deepEqual(progress, ['running']);
});

const readSource = file => fs.readFileSync(new URL(`../${file}`, import.meta.url), 'utf8');
const workerScripts = new Map(['core.js', 'copilot-schema.js', 'vault.js', 'background.js'].map(file =>
  [file, new vm.Script(readSource(file), { filename: file })]));
const EXTENSION_ID = 'synthetic-extension';
const DASHBOARD_URL = `chrome-extension://${EXTENSION_ID}/dashboard.html`;
const VAULT_META = { permissionState: 'granted', dirName: '合成金库', dirPath: '合成金库' };

function contentSender(tabId, route) {
  const url = `https://www.zhipin.com${route}`;
  return { id: EXTENSION_ID, frameId: 0, url, tab: { id: tabId, windowId: 1, url } };
}
const CHAT = contentSender(7, '/web/geek/chat');
const RESUME_TAB = contentSender(8, '/web/geek/resume');
const JOB_TAB = contentSender(9, `/job_detail/${JOB_ID}.html`);
const JOB_LIST_TAB = contentSender(10, '/web/geek/jobs');

function createWorker(t, initial = {}) {
  const store = structuredClone({ [core.VAULT_META_KEY]: VAULT_META, ...initial });
  const listeners = [];
  const tabs = [];
  const tabMessages = [];
  const ports = [];
  const broadcasts = [];
  const panelOptions = [];
  const panelOpens = [];
  const chrome = {
    storage: { local: {
      async get(key) { return structuredClone(key == null ? store : Object.hasOwn(store, key) ? { [key]: store[key] } : {}); },
      async set(values) { Object.assign(store, structuredClone(values)); },
      async remove(key) { delete store[key]; },
    } },
    tabs: {
      query: async () => [],
      create: async ({ url }) => { tabs.push(url); },
      sendMessage: async (tabId, message) => { tabMessages.push({ tabId, message: structuredClone(message) }); },
      onUpdated: { addListener() {} },
    },
    sidePanel: {
      setOptions: async options => { panelOptions.push(structuredClone(options)); },
      open: async options => { panelOpens.push(structuredClone(options)); },
    },
    runtime: {
      id: EXTENSION_ID,
      getURL: file => `chrome-extension://${EXTENSION_ID}/${file}`,
      onMessage: { addListener: listener => listeners.push(listener) },
      sendMessage: async message => { broadcasts.push(structuredClone(message)); },
      connectNative() {
        let receive, onDisconnect;
        const port = {
          sent: [], disconnected: false,
          onMessage: { addListener: listener => { receive = listener; } },
          onDisconnect: { addListener: listener => { onDisconnect = listener; } },
          emit: response => receive(response),
          disconnect() {
            if (port.disconnected) return;
            port.disconnected = true;
            onDisconnect?.();
          },
          postMessage(message) {
            port.sent.push(structuredClone(message));
            if (message.type === 'detect') queueMicrotask(() => port.emit({
              type: 'detect:result', requestId: message.requestId, hostVersion: HOST_VERSION, ok: true,
            }));
          },
        };
        ports.push(port);
        return port;
      },
    },
  };
  t.after(() => { for (const port of ports) port.disconnect(); });
  const context = vm.createContext({
    chrome, TextEncoder, AbortController, URLSearchParams, setTimeout, clearTimeout,
    importScripts: (...files) => { for (const file of files) workerScripts.get(file).runInContext(context); },
    __newgangNativeVaultCall({ type }) {
      if (type === 'detect') return { ok: true, hostVersion: HOST_VERSION };
      if (type === 'vault:checkDir') return { ok: true, dirName: VAULT_META.dirName };
      assert.fail(`unexpected native vault call: ${type}`);
    },
  });
  workerScripts.get('background.js').runInContext(context);
  return {
    store, tabs, tabMessages, ports, broadcasts, panelOptions, panelOpens,
    send(message, sender = { id: EXTENSION_ID }) {
      return new Promise(resolve => {
        for (const listener of listeners) {
          let responded = false;
          const keepOpen = listener(message, sender, value => {
            responded = true;
            resolve(structuredClone(value));
          });
          if (responded || keepOpen === true) return;
        }
        resolve(undefined);
      });
    },
  };
}

test('dashboard routing supports the combined job/panel fragment and the legacy fragments', async t => {
  const worker = createWorker(t);
  const jobId = '示例 岗位&甲';
  for (const message of [{ jobId, panel: 'ai-match' }, { jobId }, { hash: '#vault' }]) {
    assert.equal((await worker.send({ type: 'openDashboard', ...message })).ok, true);
  }
  const id = encodeURIComponent(jobId);
  assert.deepEqual(worker.tabs, [
    `${DASHBOARD_URL}#job=${id}&panel=ai-match`, `${DASHBOARD_URL}#job=${id}`, `${DASHBOARD_URL}#vault`,
  ]);
});

test('job mutation preserves nonempty snapshot fields but allows clearing memo and next step', async t => {
  const source = job();
  const worker = createWorker(t, { [JOB_KEY]: source });
  const response = await worker.send({
    type: 'job:mutate', jobId: JOB_ID, preserveExistingNonEmpty: true,
    patch: { title: '  ', jdText: '', memo: '', nextStep: '' },
  }, JOB_TAB);
  assert.equal(response.ok, true);
  const { title, jdText, memo, nextStep } = worker.store[JOB_KEY];
  assert.deepEqual({ title, jdText, memo, nextStep }, { title: source.title, jdText: JD, memo: '', nextStep: '' });
});

test('job mutation appends interview notes without overwriting the existing memo', async t => {
  const worker = createWorker(t, { [JOB_KEY]: job() });
  const section = '## 面试提纲\n\n- 准备故障演练案例';
  const response = await worker.send({ type: 'job:mutate', jobId: JOB_ID, appendMemoSection: section });
  assert.equal(response.ok, true);
  assert.equal(worker.store[JOB_KEY].memo, `手写面试笔记\n\n${section}`);
});

test('deleting a job cancels its in-flight Copilot request and discards late success', async t => {
  const worker = createWorker(t, { [JOB_KEY]: job() });
  const start = await worker.send({ type: 'copilot:run', jobId: JOB_ID, task: 'match', mode: 'jd_only' });
  assert.equal(start.started, true);
  await setImmediate();
  const [port] = worker.ports;
  assert.deepEqual(port.sent.map(message => message.type), ['detect', 'copilot:run']);
  assert.equal(port.sent[1].requestId, start.requestId);
  assert.equal((await worker.send({ type: 'job:delete', jobId: JOB_ID })).ok, true);
  assert.equal(Object.hasOwn(worker.store, JOB_KEY), false);
  assert.deepEqual(port.sent.at(-1), { type: 'cancel', requestId: start.requestId });
  assert.deepEqual((await worker.send({ type: 'copilot:getActive', jobId: JOB_ID })).tasks, []);

  port.emit({ type: 'copilot:result', requestId: start.requestId, ok: true, data: MATCH_JD });
  await setImmediate();
  assert.equal(Object.hasOwn(worker.store, JOB_KEY), false);
  const outcomes = worker.broadcasts.filter(message => message.type === 'copilot:done' && message.requestId === start.requestId);
  assert.deepEqual(outcomes.map(({ ok, code }) => ({ ok, code })), [{ ok: false, code: 'cancelled' }]);
});

test('chat context distinguishes exact ID, unsaved ID, unique and ambiguous names, and no match', async t => {
  const worker = createWorker(t, {
    [JOB_KEY]: job(),
    'job:peer': job({ id: 'peer', updatedAt: START + 1 }),
    'job:unique': job({ id: 'unique', company: '示例 QA 组', title: '测试工程师' }),
    [core.RESUME_HISTORY_KEY]: [RESUME],
  });
  const names = { company: '  示例   qa 组 ', title: ' 测试工程师 ' };
  const match = { company: '示例研发组', title: '后端工程师' };
  const cases = [
    [{ ...names, jobId: JOB_ID }, 'exact_id', JOB_ID, []],
    [{ ...names, jobId: '尚未保存' }, 'id_not_saved', null, ['unique']],
    [names, 'company_title_unique', 'unique', []],
    [match, 'company_title_ambiguous', null, ['peer', JOB_ID]],
    [{ company: '未关联公司', title: '未关联岗位' }, 'none', null, []],
  ];
  for (const [fields, matchType, matchedId, candidates] of cases) {
    const result = await worker.send({ type: 'copilot:getChatContext', ...fields }, CHAT);
    assert.equal(result.ok, true);
    assert.equal(result.matchType, matchType);
    if (matchedId === null) assert.equal(result.matchedJob, null);
    else assert.equal(result.matchedJob.id, matchedId);
    assert.deepEqual(result.candidates.map(({ id }) => id), candidates);
    assert.deepEqual(result.resumes.map(({ id }) => id), [RESUME.id]);
    assert.equal(Object.hasOwn(result.resumes[0], 'data'), false);
  }
});

test('chat sender may generate resume greetings only; resume content-script exceptions still work', async t => {
  const worker = createWorker(t, { [JOB_KEY]: job(), [core.RESUME_HISTORY_KEY]: [RESUME] });
  const base = { type: 'copilot:run', conversationKey: '会话甲', jobId: JOB_ID };
  for (const [task, mode] of [...VALID_CASES.filter(([task]) => task !== 'greeting'), ['greeting', 'jd_only']]) {
    const result = await worker.send({ ...base, task, mode }, CHAT);
    assert.equal(result?.ok, false, `${task}/${mode}`);
    assert.equal(result.error, 'forbidden_sender', `${task}/${mode}`);
  }
  const write = await worker.send({ type: 'vault:writeDir', dirPath: VAULT_META.dirPath }, CHAT);
  assert.equal(write?.ok, false);
  assert.equal(write.error, 'forbidden_sender');
  assert.equal(worker.ports.length, 0);

  const start = await worker.send({ ...base, task: 'greeting', mode: 'resume_jd' }, CHAT);
  assert.equal(start.started, true);
  await setImmediate();
  const [port] = worker.ports;
  const run = port.sent.find(({ type }) => type === 'copilot:run');
  assert.equal(run.task, 'greeting');
  assert.equal(run.mode, 'resume_jd');
  port.emit({ type: 'copilot:result', requestId: start.requestId, ok: true, data: GREETING });
  await setImmediate();
  const doneEntry = worker.tabMessages.find(entry => entry.tabId === CHAT.tab.id && entry.message.type === 'copilot:done' && entry.message.requestId === start.requestId);
  assert.equal(doneEntry?.message.ok, true);
  assert.equal(doneEntry.message.conversationKey, base.conversationKey);
  assert.equal(worker.broadcasts.some(message => message.requestId === start.requestId), false);
  assert.deepEqual(worker.store[JOB_KEY].ai.greetings.drafts, GREETING.drafts);

  const blockedPrompt = await worker.send({ type: 'copilot:buildManualPrompt', task: 'greeting', mode: 'resume_jd', jobId: JOB_ID }, CHAT);
  assert.equal(blockedPrompt?.ok, false);
  assert.equal(blockedPrompt.code, 'open_dashboard_manual');
  const blockedChatMutate = await worker.send({ type: 'job:mutate', jobId: JOB_ID, patch: { memo: '越权' } }, CHAT);
  assert.equal(blockedChatMutate?.ok, false);
  assert.equal(blockedChatMutate.error, 'forbidden_sender');
  const blockedResumeDelete = await worker.send({ type: 'job:delete', jobId: JOB_ID }, RESUME_TAB);
  assert.equal(blockedResumeDelete?.ok, false);
  assert.equal(blockedResumeDelete.error, 'forbidden_sender');

  const sync = await worker.send({ type: 'resume:syncSidePanel', enabled: true }, RESUME_TAB);
  assert.deepEqual(sync, { ok: true, supported: true });
  assert.equal(worker.panelOptions[0].tabId, RESUME_TAB.tab.id);
  assert.equal(worker.panelOptions[0].enabled, true);
  const open = await worker.send({ type: 'resume:openSidePanel' }, RESUME_TAB);
  assert.deepEqual(open, { ok: true, supported: true });
  assert.deepEqual(worker.panelOpens, [{ tabId: RESUME_TAB.tab.id }]);
  const status = await worker.send({ type: 'vault:getStatus' }, RESUME_TAB);
  assert.equal(status.ok, true);
  assert.equal(status.meta.permissionState, 'granted');
});

for (const sender of [JOB_LIST_TAB, JOB_TAB]) {
  test(`inline match runs, reports progress, persists, and cancels on ${sender.url}`, async t => {
    const worker = createWorker(t, { [JOB_KEY]: job(), [core.RESUME_HISTORY_KEY]: [RESUME] });
    const settings = { preferredAgent: 'claude', defaultResumeId: RESUME.id };
    const saved = await worker.send({ type: 'copilot:saveSettings', patch: settings }, sender);
    assert.equal(saved.ok, true);
    assert.deepEqual(worker.store[core.COPILOT_SETTINGS_KEY], settings);

    const detected = await worker.send({ type: 'copilot:detectAgents' }, sender);
    assert.equal(detected.ok, true);
    assert.equal(detected.hostVersion, HOST_VERSION);
    assert.deepEqual(detected.settings, settings);
    assert.deepEqual(detected.resumes.map(({ id }) => id), [RESUME.id]);
    assert.equal(Object.hasOwn(detected.resumes[0], 'data'), false);

    const match = { type: 'copilot:run', jobId: JOB_ID, task: 'match' };
    const getActive = { type: 'copilot:getActive', jobId: JOB_ID };
    const scopeKey = `dashboard:${JOB_ID}:match`;
    for (const [mode, data] of [['resume_jd', MATCH], ['jd_only', MATCH_JD]]) {
      const start = await worker.send({ ...match, mode }, sender);
      assert.equal(start.started, true, mode);
      assert.equal(start.scopeKey, scopeKey);
      const { requestId } = start;
      await setImmediate();
      const port = worker.ports.at(-1);
      const native = port.sent.find(message => message.type === 'copilot:run');
      assert.equal(native.requestId, requestId);
      assert.equal(native.mode, mode);
      assert.equal(native.agentId, settings.preferredAgent);
      assert.equal(Boolean(native.resumeContext), mode === 'resume_jd');

      port.emit({ type: 'copilot:progress', requestId, stage: 'running', attempt: 1 });
      const active = await worker.send(getActive, sender);
      assert.equal(active.ok, true);
      assert.deepEqual(active.tasks.map(task => [task.requestId, task.scopeKey, task.mode, task.stage]),
        [[requestId, scopeKey, mode, 'running']]);
      const progress = worker.tabMessages.find(({ message }) =>
        message.type === 'copilot:progress' && message.requestId === requestId && message.stage === 'running');
      assert.equal(progress?.tabId, sender.tab.id);
      assert.equal(progress.message.scopeKey, scopeKey);
      assert.equal(progress.message.attempt, 1);

      port.emit({ type: 'copilot:result', requestId, ok: true, data });
      await setImmediate();
      const done = worker.tabMessages.find(({ message }) => message.type === 'copilot:done' && message.requestId === requestId);
      assert.equal(done?.tabId, sender.tab.id);
      assert.equal(done.message.ok, true, done.message.message);
      assert.equal(done.message.jobId, JOB_ID);
      assert.equal(done.message.scopeKey, scopeKey);
      const stored = worker.store[JOB_KEY].ai.match;
      assert.equal(stored.mode, mode);
      assert.equal(stored.summary, data.summary);
      assert.equal(stored.resumeId, mode === 'resume_jd' ? RESUME.id : '');
      assert.deepEqual(done.message.record.ai.match, stored);
      assert.equal(worker.broadcasts.some(message => message.type === 'copilot:done' && message.requestId === requestId && message.ok), true);
      assert.deepEqual((await worker.send(getActive, sender)).tasks, []);
    }

    const stored = worker.store[JOB_KEY].ai.match;
    const { started, requestId } = await worker.send({ ...match, mode: 'jd_only' }, sender);
    assert.equal(started, true);
    await setImmediate();
    const port = worker.ports.at(-1);
    const stopped = await worker.send({ type: 'copilot:cancel', jobId: JOB_ID, task: 'match', scopeKey, requestId }, sender);
    assert.equal(stopped.cancelled, true);
    assert.deepEqual(port.sent.at(-1), { type: 'cancel', requestId });
    assert.deepEqual((await worker.send(getActive, sender)).tasks, []);

    port.emit({ type: 'copilot:result', requestId, ok: true, data: { ...MATCH_JD, summary: '停止后晚到的诊断' } });
    await setImmediate();
    const outcomes = worker.tabMessages.filter(({ message }) => message.type === 'copilot:done' && message.requestId === requestId);
    assert.deepEqual(outcomes.map(({ tabId, message }) => [tabId, message.ok, message.code]),
      [[sender.tab.id, false, 'cancelled']]);
    assert.deepEqual(worker.store[JOB_KEY].ai.match, stored);
  });

  test(`inline match rejects chat, manual, and jobless operations on ${sender.url}`, async t => {
    const source = job();
    const worker = createWorker(t, { [JOB_KEY]: source, [core.RESUME_HISTORY_KEY]: [RESUME] });
    const context = { jobId: JOB_ID, conversationKey: '会话甲', task: 'match', mode: 'jd_only' };
    const forbidden = [
      ...VALID_CASES.filter(([task]) => task !== 'match').map(([task, mode]) =>
        ({ ...context, type: 'copilot:run', task, mode })),
      { type: 'copilot:run', task: 'match', mode: 'jd_only' },
      { ...context, type: 'copilot:run', jobId: '' },
      { ...context, type: 'copilot:run', jobId: '  ' },
      { ...context, type: 'copilot:getChatContext', company: source.company, title: source.title },
    ];
    for (const request of forbidden) {
      const result = await worker.send(request, sender);
      const label = JSON.stringify(request);
      assert.equal(result?.ok, false, label);
      assert.equal(result.error ?? result.code, 'forbidden_sender', label);
    }
    for (const request of [
      { ...context, type: 'copilot:buildManualPrompt' },
      { ...context, type: 'copilot:applyManual', rawText: JSON.stringify(MATCH_JD) },
      { ...context, type: 'copilot:applyManual', task: 'greeting', mode: 'resume_jd', rawText: JSON.stringify(GREETING) },
    ]) {
      const result = await worker.send(request, sender);
      const label = `${request.type}/${request.task}`;
      assert.equal(result?.ok, false, label);
      assert.ok(['forbidden_sender', 'open_dashboard_manual'].includes(result.error ?? result.code), label);
    }
    assert.equal(worker.ports.length, 0);
    assert.deepEqual(worker.store[JOB_KEY], source);
  });
}

test('dashboard and inline match supersede one another in the same job scope', async t => {
  const worker = createWorker(t, { [JOB_KEY]: job() });
  const dashboard = { id: EXTENSION_ID, url: DASHBOARD_URL, tab: { id: 11, url: DASHBOARD_URL } };
  const request = { type: 'copilot:run', jobId: JOB_ID, task: 'match', mode: 'jd_only' };
  const start = async sender => {
    const result = await worker.send(request, sender);
    assert.equal(result.started, true);
    assert.equal(result.scopeKey, `dashboard:${JOB_ID}:match`);
    await setImmediate();
    const port = worker.ports.at(-1);
    assert.ok(port.sent.some(message => message.type === 'copilot:run' && message.requestId === result.requestId));
    return { requestId: result.requestId, port };
  };

  const first = await start(dashboard);
  const inline = await start(JOB_LIST_TAB);
  const last = await start(dashboard);
  for (const run of [first, inline]) {
    assert.deepEqual(run.port.sent.at(-1), { type: 'cancel', requestId: run.requestId });
    run.port.emit({
      type: 'copilot:result', requestId: run.requestId, ok: true,
      data: { ...MATCH_JD, summary: '已被替换的诊断' },
    });
  }
  await setImmediate();
  assert.equal(worker.store[JOB_KEY].ai?.match, undefined);
  last.port.emit({ type: 'copilot:result', requestId: last.requestId, ok: true, data: MATCH_JD });
  await setImmediate();

  const outcomes = messages => messages.filter(message => message.type === 'copilot:done')
    .map(({ requestId, ok, code }) => [requestId, ok, code]);
  assert.deepEqual(outcomes(worker.broadcasts), [
    [first.requestId, false, 'cancelled'],
    [inline.requestId, false, 'cancelled'],
    [last.requestId, true, ''],
  ]);
  const inlineMessages = worker.tabMessages.filter(({ message }) => message.requestId === inline.requestId);
  assert.ok(inlineMessages.every(({ tabId }) => tabId === JOB_LIST_TAB.tab.id));
  assert.deepEqual(outcomes(inlineMessages.map(({ message }) => message)), [[inline.requestId, false, 'cancelled']]);
  assert.equal(worker.store[JOB_KEY].ai.match.summary, MATCH_JD.summary);
});

test('review regressions: dashboard annotations persist, OpenCode IDs survive normalization, empty personalized match rejected', async t => {
  const emptyMatch = schema.validateCopilotOutput('match', 'resume_jd', {
    verdict: 'stretch', summary: '仅摘要无证据和缺口。', highlights: [], gaps: [], risks: [],
  });
  assert.equal(emptyMatch.ok, false);

  assert.equal(core.normalizeCopilotSettings({ preferredAgent: 'opencode-cli' }).preferredAgent, 'opencode-cli');
  assert.equal(core.normalizeCopilotSettings({ preferredAgent: 'opencode-acp' }).preferredAgent, 'opencode-acp');

  const worker = createWorker(t, { [JOB_KEY]: job() });
  const added = await worker.send({
    type: 'job:mutate',
    jobId: JOB_ID,
    createIfMissing: false,
    patch: { annotations: [{ id: 'ann-1', quote: '故障演练', note: '重点确认', color: 'amber', createdAt: START }] },
  });
  assert.equal(added.ok, true);
  assert.equal(added.record.annotations.length, 1);
  assert.equal(added.record.annotations[0].note, '重点确认');

  const cleared = await worker.send({
    type: 'job:mutate',
    jobId: JOB_ID,
    createIfMissing: false,
    patch: { annotations: [] },
  });
  assert.equal(cleared.ok, true);
  assert.equal(cleared.record.annotations.length, 0);
});

test('final review regressions: native normalized revalidation, ID annotation ops, adhoc route, and deleted default resume preference', async t => {
  const worker = createWorker(t, {
    [JOB_KEY]: job(),
    [core.RESUME_HISTORY_KEY]: [RESUME],
    [core.COPILOT_SETTINGS_KEY]: { defaultResumeId: 'deleted-resume-id', preferredAgent: '' },
  });

  // Finding 1: host returns normalized match/resume_jd (coreRequirements: []) and interview/jd_only (resumeAnchor: '')
  const matchStart = await worker.send({ type: 'copilot:run', task: 'match', mode: 'resume_jd', jobId: JOB_ID });
  assert.equal(matchStart.started, true);
  await setImmediate();
  const hostNormalizedMatch = schema.validateCopilotOutput('match', 'resume_jd', MATCH).data;
  assert.deepEqual(hostNormalizedMatch.coreRequirements, []);
  worker.ports.at(-1).emit({ type: 'copilot:result', requestId: matchStart.requestId, ok: true, data: hostNormalizedMatch });
  await setImmediate();
  assert.equal(worker.store[JOB_KEY].ai?.match?.verdict, 'strong');

  const interviewStart = await worker.send({ type: 'copilot:run', task: 'interview', mode: 'jd_only', jobId: JOB_ID });
  assert.equal(interviewStart.started, true);
  await setImmediate();
  const hostNormalizedInterview = schema.validateCopilotOutput('interview', 'jd_only', INTERVIEW_JD).data;
  assert.equal(hostNormalizedInterview.deepDiveQuestions[0].resumeAnchor, '');
  worker.ports.at(-1).emit({ type: 'copilot:result', requestId: interviewStart.requestId, ok: true, data: hostNormalizedInterview });
  await setImmediate();
  assert.equal(worker.store[JOB_KEY].ai?.interview?.mode, 'jd_only');

  // Finding 3: ID-based annotation update preserves concurrent annotations
  await worker.send({ type: 'job:mutate', jobId: JOB_ID, createIfMissing: false, addAnnotation: { id: 'a1', quote: '故障演练', note: '旧注', color: 'amber' } });
  await worker.send({ type: 'job:mutate', jobId: JOB_ID, createIfMissing: false, addAnnotation: { id: 'a2', quote: '监控告警', note: '并发新增', color: 'green' } });
  const updated = await worker.send({ type: 'job:mutate', jobId: JOB_ID, createIfMissing: false, updateAnnotation: { id: 'a1', note: '新注' } });
  assert.equal(updated.ok, true);
  assert.deepEqual(updated.record.annotations.map(a => [a.id, a.note]), [['a1', '新注'], ['a2', '并发新增']]);

  // Finding 7: unbound adhoc greeting dashboard route carries company and title
  await worker.send({ type: 'openDashboard', jobId: '', panel: 'ai-greeting', adhocCompany: '示例研发组', adhocTitle: '后端工程师' });
  const openedUrl = worker.tabs.at(-1);
  assert.match(openedUrl, /#panel=ai-greeting&company=.*&title=/);

  // Finding 8: deleted default resume ID is reported alongside resolved defaultResumeId
  const chatCtx = await worker.send({ type: 'copilot:getChatContext', company: '示例研发组', title: '后端工程师' }, CHAT);
  assert.equal(chatCtx.ok, true);
  assert.equal(chatCtx.preferredDefaultResumeId, 'deleted-resume-id');
  assert.equal(chatCtx.defaultResumeMissing, true);
  assert.equal(chatCtx.defaultResumeId, RESUME.id);
});

test('records inline match uses neither innerHTML nor select markup', () => {
  const records = readSource('records.js');
  assert.doesNotMatch(records, /\binnerHTML\b/);
  assert.doesNotMatch(records, /<\s*select\b/i);
});

test('chat and dashboard preserve manual-send and safe-rendering redlines', () => {
  const chat = readSource('chat.js');
  assert.doesNotMatch(chat, /\.\s*(?:submit|requestSubmit)\s*(?:\?\.\s*)?\(|\[\s*(['"`])(?:submit|requestSubmit)\1\s*\]\s*(?:\?\.\s*)?\(/);
  assert.doesNotMatch(chat, /\b(?:KeyboardEvent|innerHTML)\b/);
  assert.doesNotMatch(chat, /<\s*select\b/i);
  assert.doesNotMatch(readSource('dashboard.js'), /\binnerHTML\b/);
  assert.doesNotMatch(readSource('dashboard.html'), /<\s*select\b/i);
});
