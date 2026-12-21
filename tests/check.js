#!/usr/bin/env node
'use strict';

const assert = require('assert');
const { execFileSync } = require('child_process');
const fs = require('fs');
const path = require('path');

const root = path.resolve(__dirname, '..');
const jsFiles = [
  'core.js',
  'background.js',
  'content.js',
  'records.js',
  'chat.js',
  'popup.js',
  'dashboard.js',
];

// 1. JS syntax checks
for (const file of jsFiles) {
  execFileSync(process.execPath, ['--check', path.join(root, file)], { stdio: 'inherit' });
}

// 2. Manifest contract check
const manifest = JSON.parse(fs.readFileSync(path.join(root, 'manifest.json'), 'utf8'));
assert.strictEqual(manifest.manifest_version, 3);
assert.match(manifest.version, /^\d+\.\d+\.\d+$/);
assert.strictEqual(manifest.background?.service_worker, 'background.js');
assert(Array.isArray(manifest.content_scripts) && manifest.content_scripts.length >= 2);
for (const entry of manifest.content_scripts) {
  for (const script of entry.js) {
    assert(fs.existsSync(path.join(root, script)), `Missing content script in manifest: ${script}`);
  }
}

// 3. DOM ID contract check (popup + dashboard)
for (const base of ['popup', 'dashboard']) {
  const html = fs.readFileSync(path.join(root, `${base}.html`), 'utf8');
  const js = fs.readFileSync(path.join(root, `${base}.js`), 'utf8');
  const ids = [...js.matchAll(/getElementById\(['"]([^'"]+)['"]\)/g)].map(m => m[1]);
  assert(ids.length > 10, `Expected DOM IDs in ${base}.js`);
  for (const id of ids) {
    assert(html.includes(`id="${id}"`), `Missing id="${id}" in ${base}.html`);
  }
  assert(!html.includes('<select'), `Unexpected <select> dropdown in ${base}.html`);
}

// 4. Privacy & secret guard on repository source files
const scanFiles = [...jsFiles, 'popup.html', 'dashboard.html', 'manifest.json', 'README.md'];
const secretPatterns = [
  /ghp_[A-Za-z0-9]{20,}/,
  /gho_[A-Za-z0-9]{20,}/,
  /sk-[A-Za-z0-9]{20,}/,
  /-----BEGIN (?:RSA |EC |OPENSSH )?PRIVATE KEY-----/,
];
for (const file of scanFiles) {
  const content = fs.readFileSync(path.join(root, file), 'utf8');
  for (const pattern of secretPatterns) {
    assert(!pattern.test(content), `Potential secret detected in ${file}`);
  }
}

// 5. Core unit tests
require(path.join(root, 'core.js'));
const C = globalThis.JobCore;
assert(C && typeof C === 'object', 'JobCore should be exported');

// URL & route parsing
assert.strictEqual(C.pageKind('https://www.zhipin.com/web/geek/jobs?city=101020100'), 'search');
assert.strictEqual(C.pageKind('https://www.zhipin.com/web/geek/job-recommend'), 'recommend');
assert.strictEqual(C.pageKind('https://www.zhipin.com/web/geek/chat'), 'chat');
assert.strictEqual(C.pageKind('https://example.com'), 'other');
assert.strictEqual(
  C.searchUrl('https://www.zhipin.com/web/geek/jobs?city=101020100&salary=406&stage=807&page=3&ka=x'),
  'https://www.zhipin.com/web/geek/jobs?city=101020100&salary=406&stage=807'
);
assert.strictEqual(C.searchUrl('https://www.zhipin.com/web/geek/jobs'), null);
assert.strictEqual(C.jobId('https://www.zhipin.com/job_detail/abc_123.html?lid=1'), 'abc_123');

// Area, salary, activity, company, cardFilterReason
assert.strictEqual(C.areaFiltered('上海·浦东新区·张江', '浦东, 徐汇', ''), false);
assert.strictEqual(C.areaFiltered('上海·松江区·九亭', '浦东, 徐汇', ''), true);
assert.strictEqual(C.areaFiltered('上海·浦东新区·临港', '浦东', '临港'), true);
assert.strictEqual(C.areaFiltered('', '浦东', '临港'), false);
assert.deepStrictEqual(C.parseSalaryRange('20-35K·15薪'), { min: 20, max: 35 });
assert.strictEqual(C.parseSalaryRange('300-400元/天'), null);
assert.strictEqual(C.parseSalaryRange('\ue031\ue038-\ue033\ue030K'), null);
assert.strictEqual(C.parseActivityRank('刚刚活跃'), 0);
assert.strictEqual(C.parseActivityRank('本月活跃'), 4);
assert.strictEqual(C.isLowActivity('本月活跃'), true);
assert.strictEqual(C.isLowActivity('本周活跃'), false);
assert.strictEqual(C.isCompanyBlocked(' 星云科技 ', ['星云科技']), true);

const effective = C.resolveTabFilter(
  {
    global: { label: '全局默认', degrees: ['本科'] },
    'tab:hz': { label: '杭州', includeAreas: '滨江区', minSalary: 20, minActivity: '本周内' },
  },
  'tab:hz'
);
assert.strictEqual(C.cardFilterReason({ area: '杭州·滨江区', salary: '20-30K', tags: ['本科'], activity: '今日活跃' }, effective), null);
assert.strictEqual(C.cardFilterReason({ area: '杭州·萧山区', salary: '20-30K', tags: ['本科'], activity: '今日活跃' }, effective), 'area');
assert.strictEqual(C.cardFilterReason({ area: '杭州·滨江区', salary: '10-15K', tags: ['本科'], activity: '今日活跃' }, effective), 'salary');
assert.strictEqual(C.cardFilterReason({ area: '杭州·滨江区', salary: '20-30K', tags: ['大专'], activity: '今日活跃' }, effective), 'degree');
assert.strictEqual(C.cardFilterReason({ area: '杭州·滨江区', salary: '20-30K', tags: ['本科'], activity: '本月活跃' }, effective), 'activity');

// Greeting template rendering
const rendered = C.renderGreetingTemplate(C.DEFAULT_GREETING_TEMPLATES[0].text, { company: '示例公司', job: '前端工程师' });
assert(rendered.includes('示例公司') && rendered.includes('前端工程师'));

// JobRecord, Markdown/CSV exports, JSON backup round-trip
assert.strictEqual(C.DEMO_JOB_RECORDS.length, 2);
const rec = C.transitionJobStage(C.normalizeJobRecord(C.DEMO_JOB_RECORDS[0]), 'offer', 1700000000000);
assert.strictEqual(rec.url, '');
assert.strictEqual(rec.stage, 'offer');
assert(C.renderJobMarkdown(rec).includes('stage_label: "Offer"'));
assert(C.renderSummaryMarkdown([rec]).includes('# 求职投递汇总'));
assert(C.renderSummaryCsv([rec]).startsWith('\uFEFF岗位,公司,薪资'));

const backup = C.exportBackupPayload({
  hideSeen: false,
  blockedCompanies: ['示例外包'],
  'job:demo-1': rec,
  'hidden:j1': { ts: 1700000000000, title: '示例岗' },
  ignoredKey: 'strip-me',
});
assert(!('ignoredKey' in backup.data));
const parsed = C.parseBackupPayload(JSON.stringify(backup));
assert.strictEqual(parsed.ok, true);
assert.strictEqual(parsed.stats.jobs, 1);
assert.strictEqual(parsed.stats.hidden, 1);
assert.strictEqual(C.parseBackupPayload('{bad json').ok, false);

console.log(`All checks passed (v${manifest.version}, ${jsFiles.length} scripts verified).`);
