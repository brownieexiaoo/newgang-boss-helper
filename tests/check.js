#!/usr/bin/env node
'use strict';

const assert = require('assert');
const { execFileSync } = require('child_process');
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const root = path.resolve(__dirname, '..');
const jsFiles = [
  'core.js',
  'copilot-schema.js',
  'vault.js',
  'background.js',
  'content.js',
  'records.js',
  'chat.js',
  'popup.js',
  'dashboard.js',
  'resume.js',
];
const esmFiles = [
  'resume-schema.mjs',
  'resume-pdf.mjs',
  'resume-panel.mjs',
  'native-host/host.mjs',
  'native-host/install.mjs',
  'tests/resume-check.mjs',
  'tests/vault-check.mjs',
  'tests/copilot-check.mjs',
];
const scriptFiles = [...jsFiles, ...esmFiles];

// 1. JS syntax checks
for (const file of scriptFiles) {
  execFileSync(process.execPath, ['--check', path.join(root, file)], { stdio: 'inherit' });
}

// 2. Manifest contract check
const manifest = JSON.parse(fs.readFileSync(path.join(root, 'manifest.json'), 'utf8'));
assert.strictEqual(manifest.manifest_version, 3);
assert.match(manifest.version, /^\d+\.\d+\.\d+$/);
assert.strictEqual(manifest.background?.service_worker, 'background.js');
assert(Array.isArray(manifest.content_scripts) && manifest.content_scripts.length >= 2);
assert(manifest.permissions?.includes('sidePanel'), 'Missing sidePanel permission');
assert(manifest.permissions?.includes('nativeMessaging'), 'Missing nativeMessaging permission');
assert.deepStrictEqual(manifest.host_permissions, ['https://www.zhipin.com/*']);
assert(manifest.content_scripts[0].js.includes('resume.js'), 'Missing resume.js in the first content-script group');
assert(!Object.hasOwn(manifest, 'content_security_policy'), 'Do not override the default MV3 CSP');
for (const entry of manifest.content_scripts) {
  for (const script of entry.js) {
    assert(fs.existsSync(path.join(root, script)), `Missing content script in manifest: ${script}`);
  }
}

// 2b. Branch / prerelease version contract (ENG-03)
const checkBranchManifestContract = (branchName, manifestObj, isReleaseTag = false) => {
  const hasTestName = typeof manifestObj.name === 'string' && manifestObj.name.includes('[测试版]');
  const hasTestTitle = typeof manifestObj.action?.default_title === 'string' && manifestObj.action.default_title.includes('[测试版]');
  const hasVersionName = Object.hasOwn(manifestObj, 'version_name');
  if (isReleaseTag || branchName === 'main') {
    assert(!hasTestName, 'Formal release on main/tag must not contain "[测试版]" in manifest.name');
    assert(!hasTestTitle, 'Formal release on main/tag must not contain "[测试版]" in manifest.action.default_title');
    assert(!hasVersionName, 'Formal release on main/tag must not define manifest.version_name');
  } else if (branchName) {
    assert(hasTestName, `Non-main branch "${branchName}" must include "[测试版]" in manifest.name`);
    assert(hasTestTitle, `Non-main branch "${branchName}" must include "[测试版]" in manifest.action.default_title`);
    assert(
      typeof manifestObj.version_name === 'string' &&
        manifestObj.version_name.startsWith(`${manifestObj.version}-`) &&
        /-(?:rc|beta|alpha)\.\d+/i.test(manifestObj.version_name),
      `Non-main branch "${branchName}" must set manifest.version_name starting with "${manifestObj.version}-" (e.g. "${manifestObj.version}-rc.1 测试版")`
    );
  }
};
{
  let currentBranch = '';
  try {
    const rawBranch = execFileSync('git', ['rev-parse', '--abbrev-ref', 'HEAD'], { cwd: root, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim();
    if (rawBranch && rawBranch !== 'HEAD') {
      currentBranch = rawBranch;
    } else if (process.env.GITHUB_HEAD_REF) {
      currentBranch = process.env.GITHUB_HEAD_REF.trim();
    } else if (process.env.GITHUB_REF_TYPE === 'branch' && process.env.GITHUB_REF_NAME) {
      currentBranch = process.env.GITHUB_REF_NAME.trim();
    }
  } catch {
    // Non-git export (e.g. release zip); skip branch check.
  }
  const isReleaseTag = process.env.GITHUB_REF_TYPE === 'tag';
  checkBranchManifestContract(currentBranch, manifest, isReleaseTag);

  // Self-verify both directions of the branch contract
  assert.throws(() => checkBranchManifestContract('feat/sample', { name: '新岗', version: '2.5.0', action: { default_title: '新岗' } }));
  assert.throws(() => checkBranchManifestContract('main', { name: '新岗 [测试版]', version: '2.5.0', version_name: '2.5.0-rc.1 测试版', action: { default_title: '新岗 [测试版]' } }));
  checkBranchManifestContract('main', { name: '新岗', version: '2.5.0', action: { default_title: '新岗' } });
  checkBranchManifestContract('feat/sample', { name: '新岗 [测试版]', version: '2.5.0', version_name: '2.5.0-rc.1 测试版', action: { default_title: '新岗 [测试版]' } });
}

// 3. DOM ID contract check (popup, dashboard and resume side panel)
for (const script of ['popup.js', 'dashboard.js', 'resume-panel.mjs']) {
  const base = path.parse(script).name;
  const html = fs.readFileSync(path.join(root, `${base}.html`), 'utf8');
  const js = fs.readFileSync(path.join(root, script), 'utf8');
  const ids = [...js.matchAll(/\bgetElementById\s*\(\s*(['"`])([^'"`]+)\1\s*\)/g)].map(m => m[2]);
  assert(ids.length > 10, `Expected DOM IDs in ${script}`);
  const htmlIds = new Set([...html.matchAll(/\s+id\s*=\s*(['"])([^'"]+)\1/gi)].map(m => m[2]));
  for (const id of ids) {
    assert(htmlIds.has(id), `Missing id="${id}" in ${base}.html`);
  }
  assert(!html.includes('<select') && !/<select\b/i.test(html), `Unexpected <select> dropdown in ${base}.html`);
  if (script === 'dashboard.js') {
    const sources = [...html.matchAll(/<script\b[^>]*\ssrc\s*=\s*(['"])([^'"]+)\1/gi)].map(match => match[2]);
    const schemaIndex = sources.indexOf('copilot-schema.js');
    assert(schemaIndex >= 0 && schemaIndex < sources.indexOf('dashboard.js'),
      'dashboard.html must load copilot-schema.js before dashboard.js');
  }
}

// 4. Bundled PDF.js assets must be present and private to the extension.
const pdfjsRoot = 'vendor/pdfjs';
for (const asset of [
  'pdf.min.mjs',
  'pdf.worker.min.mjs',
  'LICENSE',
  'VERSION.json',
  'cmaps/LICENSE',
  'cmaps/UniGB-UCS2-H.bcmap',
  'cmaps/Adobe-GB1-UCS2.bcmap',
  'standard_fonts/LICENSE_FOXIT',
  'standard_fonts/LICENSE_LIBERATION',
]) {
  assert(fs.statSync(path.join(root, pdfjsRoot, asset), { throwIfNoEntry: false })?.isFile(),
    `Missing bundled PDF.js asset: ${asset}`);
}
const pdfjsVersion = JSON.parse(fs.readFileSync(path.join(root, pdfjsRoot, 'VERSION.json'), 'utf8'));
assert.strictEqual(pdfjsVersion.version, '6.5.438');
assert.strictEqual(pdfjsVersion.wasmDisabled, true);

if (manifest.web_accessible_resources?.length) {
  const filePaths = fs.readdirSync(path.join(root, pdfjsRoot), { recursive: true, withFileTypes: true })
    .filter(entry => entry.isFile())
    .map(entry => path.relative(root, path.join(entry.parentPath ?? entry.path, entry.name)).split(path.sep).join('/'));
  for (const { resources } of manifest.web_accessible_resources) {
    for (const resource of resources) {
      const glob = resource.replace(/^\/+/, '').split('*')
        .map(part => part.replace(/[|\\{}()[\]^$+?.]/g, '\\$&')).join('.*');
      const matches = new RegExp(`^${glob}$`);
      assert(!filePaths.some(file => matches.test(file)), `Web-accessible resource exposes PDF.js: ${resource}`);
    }
  }
}

// 5. Privacy & secret guard on repository source files
const scanFiles = [
  ...scriptFiles,
  'popup.html', 'dashboard.html', 'manifest.json', 'README.md', 'resume-panel.html', 'resume-panel.css',
];
const resumeRuntimeFiles = new Set([
  'resume.js',
  ...esmFiles.filter(file => !file.startsWith('tests/') && !file.startsWith('native-host/')),
]);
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
  if (file === 'chat.js' || file === 'records.js') {
    assert.doesNotMatch(content, /\binnerHTML\b/, `Unexpected innerHTML in ${file}`);
  }
  if (resumeRuntimeFiles.has(file)) {
    if (file === 'resume-panel.mjs') {
      // Side panel may persist user-approved local parse history strictly in chrome.storage.local (never sync/web storage).
      assert.doesNotMatch(content, /\b(?:localStorage|sessionStorage|indexedDB)\b|\bchrome\s*\.\s*storage\s*\.\s*sync\b/,
        `Resume side panel must only use chrome.storage.local: ${file}`);
    } else {
      assert.doesNotMatch(content, /\b(?:localStorage|sessionStorage|indexedDB)\b|\bchrome\s*(?:(?:\?\.|\.)\s*storage\b|(?:\?\.\s*)?\[\s*['"`]storage['"`]\s*\])/,
        `Resume runtime must not use browser storage: ${file}`);
    }
    assert.doesNotMatch(content, /(?:\.\s*innerHTML\b|\[\s*['"`]innerHTML['"`]\s*\])\s*(?:\+|\|\||&&|\?\?)?=(?!=|>)/,
      `Resume runtime must render untrusted data as text: ${file}`);
    for (const [, url] of content.matchAll(/['"`]((?:https?:)?\/\/[^'"`\s]+)/gi)) {
      assert.strictEqual(new URL(url, 'https://www.zhipin.com').origin, 'https://www.zhipin.com',
        `External URL in resume runtime: ${file}`);
    }
  }
  if (file === 'resume-panel.html') {
    assert.doesNotMatch(content, /<script\b[^>]*\bsrc\s*=\s*['"]?(?:https?:)?\/\//i,
      'Resume side panel must load bundled scripts');
  }
}

// 6. Core unit tests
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
assert.strictEqual(C.decodeSalaryText('\ue032\ue036-\ue033\ue036K·\ue032\ue035薪'), '15-25K·14薪');
assert.deepStrictEqual(C.parseSalaryRange('\ue032\ue036-\ue033\ue036K·\ue032\ue035薪'), { min: 15, max: 25 });
assert.strictEqual(C.normalizeJobRecord({ id: 'j-pua', salary: '\ue032\ue037-\ue034\ue031K' }).salary, '16-30K');
assert.strictEqual(C.decodeSalaryText('\ue031\ue038-\ue033\ue030K'), '\ue031\ue038-\ue033\ue030K');
assert.strictEqual(C.normalizeJobRecord({ id: 'j-mixed', salary: '\ue031\ue038-\ue033\ue030K' }).salary, '\ue031\ue038-\ue033\ue030K');
assert.strictEqual(C.parseSalaryRange('\ue031\ue038-\ue033\ue030K'), null);
assert.strictEqual(C.parseSalaryRange('\ue100\ue101-\ue102\ue103K'), null);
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
assert.strictEqual(backup.schemaVersion, 3);
const parsed = C.parseBackupPayload(JSON.stringify(backup));
assert.strictEqual(parsed.ok, true);
assert.strictEqual(parsed.schemaVersion, 3);
assert.strictEqual(parsed.stats.jobs, 1);
assert.strictEqual(parsed.stats.hidden, 1);
assert.strictEqual(C.parseBackupPayload('{bad json').ok, false);

// 7. Popup init regression check with PUA-encoded hidden record
{
  const makeEl = (tag = 'div') => {
    const attrs = new Map();
    const classes = new Set();
    const listeners = new Map();
    const children = [];
    const el = {
      tagName: tag.toUpperCase(),
      value: '',
      checked: false,
      disabled: false,
      hidden: false,
      open: false,
      dataset: {},
      style: {},
      children,
      _text: '',
      get textContent() {
        return this._text || children.map(c => c.textContent).join('');
      },
      set textContent(v) {
        this._text = String(v ?? '');
        children.length = 0;
      },
      className: '',
      classList: {
        add: (...c) => c.forEach(x => classes.add(x)),
        remove: (...c) => c.forEach(x => classes.delete(x)),
        toggle: (x, force) => (force === undefined ? (classes.has(x) ? classes.delete(x) : classes.add(x)) : (force ? classes.add(x) : classes.delete(x))),
        contains: x => classes.has(x),
      },
      setAttribute: (k, v) => attrs.set(k, String(v)),
      getAttribute: k => attrs.get(k) ?? null,
      removeAttribute: k => attrs.delete(k),
      addEventListener: (ev, fn) => {
        if (!listeners.has(ev)) listeners.set(ev, []);
        listeners.get(ev).push(fn);
      },
      dispatchEvent: (ev) => {
        for (const fn of listeners.get(ev.type) || []) fn(ev);
      },
      click() {
        this.dispatchEvent({ type: 'click', preventDefault() {}, stopPropagation() {}, target: this, currentTarget: this });
      },
      appendChild(child) {
        children.push(child);
        return child;
      },
      append(...nodes) {
        for (const node of nodes) children.push(typeof node === 'string' ? { textContent: node } : node);
      },
      replaceChildren(...nodes) {
        children.length = 0;
        this.append(...nodes);
      },
      querySelector: () => null,
      querySelectorAll: () => [],
      closest: () => null,
      focus() {},
      blur() {},
    };
    return el;
  };
  const elements = new Map();
  const getEl = (id) => {
    if (!elements.has(id)) elements.set(id, makeEl());
    return elements.get(id);
  };
  const sandbox = {
    URL,
    console,
    setTimeout: () => 0,
    clearTimeout: () => {},
    window: { close() {}, addEventListener() {} },
    document: {
      body: makeEl('body'),
      getElementById: getEl,
      createElement: tag => makeEl(tag),
      createElementNS: (_ns, tag) => makeEl(tag),
      createDocumentFragment: () => makeEl('fragment'),
      createTextNode: text => ({ textContent: String(text) }),
      querySelector: () => null,
      querySelectorAll: () => [],
      addEventListener() {},
    },
    chrome: {
      storage: {
        local: {
          async get() {
            return {
              'seen:s1': Date.now(),
              'job:j1': { id: 'j1', title: 'AI PM', stage: 'saved' },
              'hidden:h1': {
                ts: 1700000000000,
                title: '编码薪资岗位',
                company: '示例公司',
                salary: '\ue032\ue036-\ue033\ue036K·\ue032\ue035薪',
                area: '杭州',
              },
            };
          },
          async set() {},
          async remove() {},
        },
        onChanged: { addListener() {} },
      },
      tabs: {
        async query() { return [{ id: 1, url: 'https://example.com' }]; },
        async sendMessage() { return null; },
        async create() {},
      },
      runtime: {
        getURL: p => `chrome-extension://test/${p}`,
        async sendMessage() { return { ok: true, meta: null }; },
      },
      sidePanel: { open: async () => {} },
    },
  };
  sandbox.globalThis = sandbox;
  sandbox.self = sandbox;
  vm.createContext(sandbox);
  vm.runInContext(fs.readFileSync(path.join(root, 'core.js'), 'utf8'), sandbox, { filename: 'core.js' });
  vm.runInContext(fs.readFileSync(path.join(root, 'popup.js'), 'utf8'), sandbox, { filename: 'popup.js' });
  // Flush microtasks for async init(), then run sub-suites and report success
  (async () => {
    for (let i = 0; i < 20; i++) await Promise.resolve();
    const toast = getEl('toast');
    assert.strictEqual(toast.textContent, '', `Popup init should not toast error, got: ${toast.textContent}`);
    assert.strictEqual(getEl('manual-hidden-count').textContent, '1');
    getEl('manual-hidden-link').click();
    const hiddenListText = getEl('hidden-jobs-list').textContent;
    assert(hiddenListText.includes('15-25K·14薪'), `Expected decoded hidden job salary in popup list, got: ${hiddenListText}`);
    for (const file of ['resume-check.mjs', 'vault-check.mjs', 'copilot-check.mjs']) {
      execFileSync(process.execPath, [path.join(root, 'tests', file)], { stdio: 'inherit' });
    }
    console.log(`All checks passed (v${manifest.version}, ${scriptFiles.length} scripts verified).`);
  })().catch(err => {
    console.error(err);
    process.exit(1);
  });
}
