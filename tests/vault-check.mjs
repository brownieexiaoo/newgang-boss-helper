import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { setImmediate as nextTurn } from 'node:timers/promises';
import vm from 'node:vm';
import { isDeepStrictEqual } from 'node:util';
import {
  HOST_VERSION, validateVaultDirPath, handleVaultCheckDir, handleVaultInspect,
  handleVaultReadSnapshot, handleVaultWrite, handleVaultWritePreRestore, buildVaultWireMessages,
} from '../native-host/host.mjs';

const source = Object.fromEntries(['core.js', 'vault.js', 'background.js'].map(name =>
  [name, new vm.Script(fs.readFileSync(new URL(`../${name}`, import.meta.url), 'utf8'), { filename: name })]));
const START = new Date(2026, 0, 15, 12).getTime();
const HISTORY = 'newgang:resumeHistory';
const META = 'newgang:vaultMeta';
const EXTENSION_VERSION = '2.3.1';
const SETTINGS = {
  hideSeen: false,
  showManualHidden: true,
  exclude: '驻场, 夜班',
  includeAreas: '滨江, 余杭',
  excludeAreas: '临平, 临安',
  presets: [{ name: '杭州', url: 'https://www.zhipin.com/web/geek/jobs?city=101210100' }],
  tabFilters: { 'tab:hz': { label: '杭州', includeAreas: '滨江', minSalary: 20 } },
  highlightRules: { positive: '远程办公, 双休', negative: '弹性下班, 长期出差' },
  blockedCompanies: ['示例外包'],
  greetingTemplates: [{ id: 'hello', name: '招呼', text: '您好，我对这个岗位感兴趣。' }],
};

function job(id, fields = {}) {
  return { id, title: '后端工程师', company: '示例公司', stage: 'saved', createdAt: START, updatedAt: START, ...fields };
}

function resume(n, fields = {}) {
  const parsedAt = fields.parsedAt ?? START + n;
  return {
    id: `resume-${n}`,
    fileName: `样本-${n}.pdf`,
    parsedAt,
    updatedAt: fields.updatedAt ?? parsedAt,
    parsedByLabel: '本地 Agent',
    data: {
      schemaVersion: 'boss-resume/v2',
      advantage: `后端架构经验 ${n}`,
      skills: 'Node.js, Go',
      works: [],
      projects: [],
      educations: [],
      certificates: ['PMP'],
      volunteers: [],
      notes: [],
    },
    warnings: [],
    syncedCardKeys: [],
    ...fields,
  };
}

const history = (count, start = 0) => Array.from({ length: count }, (_, i) => resume(start + count - i - 1));

function fullBackupData() {
  return {
    ...SETTINGS,
    'job:shared': job('shared'),
    'seen:shared': START,
    'hidden:shared': { ts: START, company: '示例公司' },
    [HISTORY]: history(26),
  };
}

function createRuntime(globals = {}, clock = { now: START }) {
  class FixedDate extends Date {
    constructor(...args) { super(...(args.length ? args : [clock.now])); }
    static now() { return clock.now; }
  }
  const context = vm.createContext({ Date: FixedDate, URL, ...globals });
  source['core.js'].runInContext(context);
  source['vault.js'].runInContext(context);
  return { context, Core: context.JobCore, Vault: context.JobVault, clock };
}

function checkAccess(state) {
  if (state.missing) throw new DOMException('Directory was removed', 'NotFoundError');
  if (state.permission !== 'granted') throw new DOMException('Directory access denied', 'NotAllowedError');
}

class MemoryFileHandle {
  kind = 'file';
  text = '';

  constructor(name, state) {
    this.name = name;
    this.state = state;
  }

  async getFile() {
    checkAccess(this.state);
    const text = this.text;
    return { text: async () => text };
  }

  async createWritable() {
    checkAccess(this.state);
    let contents = '';
    return {
      write: async value => { checkAccess(this.state); contents = value; },
      close: async () => {
        checkAccess(this.state);
        this.text = contents;
        this.state.mutations++;
      },
    };
  }
}

class MemoryDirectoryHandle {
  kind = 'directory';
  children = new Map();

  constructor(name = '本地金库', state = { permission: 'granted', mutations: 0 }) {
    this.name = name;
    this.state = state;
  }

  async queryPermission() { return this.state.permission; }
  async requestPermission() {
    this.state.permission = this.state.requestedPermission ?? this.state.permission;
    return this.state.permission;
  }

  #getHandle(name, create, kind, Handle) {
    checkAccess(this.state);
    let child = this.children.get(name);
    if (!child) {
      if (!create) throw new DOMException(`Missing entry: ${name}`, 'NotFoundError');
      child = new Handle(name, this.state);
      this.children.set(name, child);
      this.state.mutations++;
    }
    if (child.kind !== kind) throw new DOMException(`Wrong entry kind: ${name}`, 'TypeMismatchError');
    return child;
  }

  async getDirectoryHandle(name, { create = false } = {}) {
    return this.#getHandle(name, create, 'directory', MemoryDirectoryHandle);
  }

  async getFileHandle(name, { create = false } = {}) {
    return this.#getHandle(name, create, 'file', MemoryFileHandle);
  }

  async removeEntry(name, { recursive = false } = {}) {
    checkAccess(this.state);
    const child = this.children.get(name);
    if (!child) throw new DOMException(`Missing entry: ${name}`, 'NotFoundError');
    if (child.kind === 'directory' && child.children.size && !recursive) {
      throw new DOMException(`Directory is not empty: ${name}`, 'InvalidModificationError');
    }
    this.children.delete(name);
    this.state.mutations++;
  }

  async *entries() {
    checkAccess(this.state);
    yield* this.children;
  }
}

async function names(dir) {
  const result = [];
  for await (const [name] of dir.entries()) result.push(name);
  return result.sort();
}

async function readFile(dir, name) {
  return (await (await dir.getFileHandle(name)).getFile()).text();
}

async function putFile(dir, name, text) {
  const writable = await (await dir.getFileHandle(name, { create: true })).createWritable();
  await writable.write(text);
  await writable.close();
}

function memoryStorage(initial = {}) {
  const data = structuredClone(initial);
  const listeners = [];
  const writes = [];
  function commit(values, removals) {
    const changes = {};
    for (const key of new Set([...Object.keys(values), ...removals])) {
      const oldValue = data[key];
      if (Object.hasOwn(values, key)) data[key] = values[key];
      else delete data[key];
      if (!isDeepStrictEqual(oldValue, data[key])) changes[key] = { oldValue, newValue: data[key] };
    }
    if (Object.keys(changes).length) {
      writes.push({ keys: Object.keys(changes), suppressUntil: data[META]?.suppressAutoSyncUntil });
      queueMicrotask(() => {
        for (const listener of listeners) listener(structuredClone(changes));
      });
    }
  }
  const storage = {
    data,
    writes,
    failHistoryWrites: false,
    onChanged: { addListener: listener => listeners.push(listener) },
    async get(key) {
      if (key == null) return structuredClone(data);
      return Object.hasOwn(data, key) ? { [key]: structuredClone(data[key]) } : {};
    },
    async set(values) {
      if (storage.failHistoryWrites && Object.hasOwn(values, HISTORY)) {
        throw new DOMException('QUOTA_BYTES', 'QuotaExceededError');
      }
      commit(structuredClone(values), []);
    },
    async remove(keys) { commit({}, Array.isArray(keys) ? keys : [keys]); },
  };
  return storage;
}

function tempVaultDir(t) {
  const baseTmp = process.platform === 'darwin' && fs.existsSync('/tmp') ? '/tmp' : os.tmpdir();
  const tmpDir = fs.mkdtempSync(path.join(baseTmp, 'newgang-vault-'));
  t.after(() => fs.rmSync(tmpDir, { recursive: true, force: true }));
  return tmpDir;
}

const latestPath = dirPath => path.join(dirPath, '.newgang-vault', 'latest.json');
const readDisk = file => fs.readFileSync(file, 'utf8');

function writeHostVault(dirPath, payload) {
  const result = handleVaultWrite({ dirPath, ...payload });
  assert.equal(result.ok, true, result.message);
  return result;
}

const nativeVaultHandlers = new Map([
  ['detect', () => ({ ok: true, hostVersion: HOST_VERSION })],
  ['vault:checkDir', handleVaultCheckDir],
  ['vault:inspect', handleVaultInspect],
  ['vault:readSnapshot', handleVaultReadSnapshot],
  ['vault:write', handleVaultWrite],
  ['vault:writePreRestore', handleVaultWritePreRestore],
]);

function worker({ dirPath = '', bridge = true, initial = {} } = {}) {
  const storage = memoryStorage(dirPath ? {
    ...initial,
    [META]: { permissionState: 'granted', dirPath, dirName: path.basename(dirPath), ...initial[META] },
  } : initial);
  const badge = [];
  const openedTabs = [];
  const nativeCalls = [];
  const messageListeners = [];
  const timers = new Map();
  const clock = { now: START };
  const extensionId = 'synthetic-extension';
  let nextTimer = 0;
  const runtime = createRuntime({
    __newgangNativeVaultCall(message) {
      nativeCalls.push(message.type);
      if (!bridge) return { ok: false, code: 'bridge_missing', message: '未检测到本地桥接' };
      const handle = nativeVaultHandlers.get(message.type);
      assert.ok(handle, `Unhandled Native Host message: ${message.type}`);
      return handle(message);
    },
    chrome: {
      storage: { local: storage },
      action: { setBadgeText: async ({ text }) => { badge.push(text); } },
      runtime: {
        id: extensionId,
        getURL: file => `chrome-extension://${extensionId}/${file}`,
        getManifest: () => ({ version: EXTENSION_VERSION }),
        onMessage: { addListener: listener => messageListeners.push(listener) },
      },
      tabs: {
        query: async () => [],
        create: async ({ url }) => { openedTabs.push(url); },
        onUpdated: { addListener() {} },
      },
    },
    setTimeout(fn, delay) {
      const id = ++nextTimer;
      timers.set(id, { fn, at: clock.now + delay });
      return id;
    },
    clearTimeout: id => timers.delete(id),
  }, clock);
  source['background.js'].runInContext(runtime.context);
  return {
    ...runtime, storage, badge, openedTabs, nativeCalls, timers,
    sendMessage(message, sender = { id: extensionId }) {
      return new Promise((resolve, reject) => {
        if (!messageListeners.some(listener => listener(message, sender, resolve) === true)) {
          reject(new Error(`Unhandled worker message: ${message.type}`));
        }
      });
    },
    async runTimers(until = Infinity) {
      for (const [id, { fn, at }] of [...timers]) {
        if (at > until || !timers.delete(id)) continue;
        clock.now = Math.max(clock.now, at);
        fn();
      }
      await nextTurn();
    },
  };
}

test('v3 full backup exports all settings, card state and every resume', () => {
  const { Core } = createRuntime();
  const full = fullBackupData();
  const payload = Core.exportBackupPayload({ ...full, [META]: { dirty: true }, other: 42 }, {
    extensionVersion: EXTENSION_VERSION,
  });
  assert.equal(payload.schemaVersion, 3);
  assert.equal(payload.extensionVersion, EXTENSION_VERSION);
  assert.deepEqual(structuredClone(payload.data), full);
  const counts = { jobs: 1, hidden: 1, seen: 1, tabs: 1, presets: 1, resumeHistory: 26, settings: 10 };
  assert.deepEqual(structuredClone(payload.counts), counts);
  const parsed = Core.parseBackupPayload(JSON.stringify(payload));
  assert.equal(parsed.ok, true);
  assert.equal(parsed.schemaVersion, 3);
  assert.deepEqual(structuredClone(parsed.stats), counts);
  assert.deepEqual(structuredClone(parsed.data[HISTORY]), full[HISTORY]);
  assert.deepEqual(structuredClone(parsed.data.highlightRules), SETTINGS.highlightRules);
  for (const key of ['exclude', 'includeAreas', 'excludeAreas']) {
    assert.equal(parsed.data[key], SETTINGS[key]);
  }
});

test('v2 backup with legacy numeric card timestamps remains readable', () => {
  const { Core } = createRuntime();
  const legacy = {
    app: 'newgang-boss-helper', schemaVersion: 2, exportedAt: START - 1,
    data: { hideSeen: false, 'job:legacy': job('legacy'), 'seen:legacy': START },
  };
  const old = Core.parseBackupPayload(JSON.stringify(legacy));
  assert.equal(old.ok, true);
  assert.equal(old.schemaVersion, 2);
  assert.equal(old.exportedAt, START - 1);
  assert.equal(old.data.hideSeen, false);
  assert.equal(old.data['job:legacy'].id, 'legacy');
  assert.equal(old.data['seen:legacy'], START);
  assert.equal(old.stats.resumeHistory, 0);
});

for (const [name, overrides] of [
  ['wrong application', { app: 'unrelated-app' }],
  ['unsupported schema version', { schemaVersion: 99 }],
  ['non-empty data with no valid keys', { data: { hideSeen: 'false', 'job:bad': false } }],
]) {
  test(`backup parser rejects a wrapper with ${name}`, () => {
    const { Core } = createRuntime();
    const wrapper = { app: 'newgang-boss-helper', schemaVersion: 3, data: { hideSeen: false }, ...overrides };
    assert.equal(Core.parseBackupPayload(JSON.stringify(wrapper)).ok, false);
  });
}

test('backup parser accepts a genuinely empty backup', () => {
  const { Core } = createRuntime();
  assert.equal(Core.parseBackupPayload(JSON.stringify(Core.exportBackupPayload({}))).ok, true);
});

test('vault metadata and default settings are not user data, but records and custom settings are', () => {
  const { Core } = createRuntime();
  const defaults = { [META]: { dirty: true }, hideSeen: true, [HISTORY]: [] };
  assert.equal(Core.hasUserData(defaults), false);
  const incomingJob = { 'job:added': job('added') };
  assert.equal(Core.diffBackupState(defaults, incomingJob).hasConflict, false);
  for (const data of [incomingJob, { hideSeen: false }, { [HISTORY]: [resume(0)] }]) {
    assert.equal(Core.hasUserData(data), true);
    assert.equal(Core.diffBackupState(data, incomingJob).hasConflict, true);
  }
  assert.equal(Core.diffBackupState(incomingJob, { [META]: { dirty: true } }).hasConflict, false);
});

test('demo edits count as user data, but untouched seeded demos do not affect backup diff', () => {
  const { Core } = createRuntime();
  const [first, second] = Core.DEMO_JOB_RECORDS.map((demo, index) => {
    const at = START - index * 60_000;
    return Core.normalizeJobRecord({ ...demo, createdAt: at, updatedAt: at }, demo.id);
  });
  const key = `job:${first.id}`;
  const untouched = { [key]: first };
  const edited = { [key]: { ...first, memo: '有价值的求职笔记', updatedAt: START + 1 } };
  const incomingJob = { 'job:new': job('new') };
  const otherDemo = { [`job:${second.id}`]: second };

  assert.equal(Core.hasUserData(untouched), false);
  assert.equal(Core.hasUserData(edited), true);
  const cleanDiff = Core.diffBackupState(untouched, { ...otherDemo, ...incomingJob });
  assert.equal(cleanDiff.jobs.added, 1);
  assert.equal(cleanDiff.jobs.removedOnReplace, 0);
  assert.equal(cleanDiff.hasConflict, false);
  assert.equal(Core.diffBackupState(incomingJob, otherDemo).hasConflict, false);
  const editedDiff = Core.diffBackupState(edited, incomingJob);
  assert.equal(editedDiff.jobs.removedOnReplace, 1);
  assert.equal(editedDiff.hasConflict, true);
});

test('backup diff separates incoming updates, local newer records, and unchanged records', () => {
  const { Core } = createRuntime();
  const same = job('same');
  const local = {
    'job:updated': job('updated'),
    'job:local-newer': job('local-newer', { updatedAt: START + 2 }),
    'job:same': same,
    'job:removed': job('removed'),
    hideSeen: true,
    [HISTORY]: [resume(0)],
  };
  const incoming = {
    'job:added': job('added'),
    'job:updated': job('updated', { updatedAt: START + 1, title: '更新岗位' }),
    'job:local-newer': job('local-newer', { updatedAt: START + 1 }),
    'job:same': { ...same },
    'seen:added': START, 'hidden:added': { ts: START, title: '隐藏岗位' },
    hideSeen: false,
    [HISTORY]: [resume(0), resume(1)],
  };
  const diff = structuredClone(Core.diffBackupState(local, incoming));
  assert.deepEqual(diff.jobs, { added: 1, updated: 1, localNewer: 1, unchanged: 1, removedOnReplace: 1 });
  assert.deepEqual(diff.resumeHistory, { added: 1, unchanged: 1 });
  assert.equal(diff.seenAdded, 1);
  assert.equal(diff.hiddenAdded, 1);
  assert.equal(diff.settingsChanged, 1);
  assert.equal(diff.hasConflict, true);
});

test('merge takes newer job scalars and unions annotations, stage events and all 29 resumes', () => {
  const { Core } = createRuntime();
  const saved = { stage: 'saved', at: START };
  const applied = { stage: 'applied', at: START + 1 };
  const interview = { stage: 'interview', at: START + 2 };
  const local = {
    'job:shared': job('shared', {
      title: '旧岗位', memo: '旧笔记', stage: 'applied', updatedAt: START + 1, stageHistory: [applied, saved],
      annotations: [{ id: 'shared', note: '旧批注', createdAt: START }, { id: 'local', note: '本地批注', createdAt: START }],
    }),
    'job:local-newer': job('local-newer', { memo: '本机较新', updatedAt: START + 3 }),
    [HISTORY]: [...history(14, 1), resume(0, { syncedCardKeys: ['works:0', 'projects:0'] })],
  };
  const incoming = {
    'job:shared': job('shared', {
      title: '新岗位', memo: '新笔记', stage: 'interview', updatedAt: START + 2, stageHistory: [interview, saved],
      annotations: [{ id: 'shared', note: '新批注', createdAt: START + 1 }, { id: 'incoming', note: '目录批注', createdAt: START }],
    }),
    'job:local-newer': job('local-newer', { memo: '目录较旧', updatedAt: START + 2 }),
    [HISTORY]: [...history(14, 15), resume(0, {
      fileName: '新版.pdf', parsedAt: START + 40, syncedCardKeys: ['works:0', 'educations:0'],
    })],
  };
  const { data, stats } = structuredClone(Core.mergeBackupPayloads(local, incoming));
  const mergedJob = data['job:shared'];
  assert.equal(mergedJob.title, '新岗位');
  assert.equal(mergedJob.memo, '新笔记');
  assert.equal(mergedJob.stage, 'interview');
  assert.equal(mergedJob.updatedAt, START + 2);
  assert.equal(data['job:local-newer'].memo, '本机较新');
  assert.deepEqual(Object.fromEntries(mergedJob.annotations.map(({ id, note }) => [id, note])), {
    shared: '新批注', local: '本地批注', incoming: '目录批注',
  });
  assert.equal(mergedJob.annotations.length, 3);
  assert.deepEqual(mergedJob.stageHistory, [saved, applied, interview]);
  assert.equal(stats.resumeHistory, 29);
  assert.deepEqual(data[HISTORY].map(({ id }) => id), ['resume-0', ...history(28, 1).map(({ id }) => id)]);
  assert.equal(data[HISTORY][0].fileName, '新版.pdf');
  assert.deepEqual(data[HISTORY][0].syncedCardKeys.sort(), ['educations:0', 'works:0']);
});

test('merge keeps both filters and highlight rules as comma-joined phrases', () => {
  const { Core } = createRuntime();
  const local = {
    highlightRules: SETTINGS.highlightRules,
    exclude: '驻场, 外包', includeAreas: '滨江', excludeAreas: '临平；临安',
  };
  const incoming = {
    highlightRules: { positive: '双休；带薪年假', negative: '长期出差；长期加班' },
    exclude: '外包；劳务派遣', includeAreas: '滨江、余杭', excludeAreas: '临安, 萧山',
  };
  const { data } = structuredClone(Core.mergeBackupPayloads(local, incoming));
  assert.equal(data.exclude, '驻场, 外包, 劳务派遣');
  assert.equal(data.includeAreas, '滨江, 余杭');
  assert.equal(data.excludeAreas, '临平, 临安, 萧山');
  assert.deepEqual(data.highlightRules, {
    positive: '远程办公, 双休, 带薪年假', negative: '弹性下班, 长期出差, 长期加班',
  });
});

test('merge keeps seen and hidden card metadata over bare timestamps on a tie', () => {
  const { Core } = createRuntime();
  const seen = { ts: START, title: '看过的岗位', company: '甲公司' };
  const hidden = { ts: START, title: '隐藏的岗位', company: '乙公司' };
  const local = { 'seen:shared': seen, 'hidden:shared': START };
  const incoming = { 'seen:shared': START, 'hidden:shared': hidden };
  const { data } = structuredClone(Core.mergeBackupPayloads(local, incoming));
  assert.deepEqual(data['seen:shared'], seen);
  assert.deepEqual(data['hidden:shared'], hidden);
});

for (const mode of ['merge', 'replace']) {
  test(`${mode} restore protects non-backup keys, suppresses auto-sync and returns a full rollback`, async () => {
    const { Vault } = createRuntime();
    const full = fullBackupData();
    const local = {
      ...full, [META]: { permissionState: 'granted', dirName: '本地金库' }, 'local:cache': { page: 2 },
    };
    const incoming = {
      'job:shared': job('shared', { title: '目录岗位', updatedAt: START + 1 }),
      'job:added': job('added'), exclude: '外包', [HISTORY]: [resume(30)],
    };
    const storage = memoryStorage(local);
    const result = await Vault.applyRestoreToStorage(storage, local, incoming, mode, { extensionVersion: EXTENSION_VERSION });
    assert.equal(result.ok, true);
    assert.equal(result.mode, mode);
    assert.deepEqual(structuredClone(result.rollbackPayload.data), full);
    assert.equal(result.rollbackPayload.schemaVersion, 3);
    assert.equal(storage.data['job:shared'].title, '目录岗位');
    assert.equal(storage.data['job:added'].id, 'added');
    assert.deepEqual(storage.data['local:cache'], { page: 2 });
    assert.equal(storage.data[META].dirName, '本地金库');
    assert.ok(storage.data[META].suppressAutoSyncUntil > START);
    const backupWrites = storage.writes.filter(write => write.keys.some(key => key !== META));
    assert.ok(backupWrites.length > 0 && backupWrites.every(write => write.suppressUntil > START));
    assert.ok(storage.data[META].suppressAutoSyncUntil <= backupWrites[0].suppressUntil);
    if (mode === 'replace') {
      const { [META]: _meta, 'local:cache': _cache, ...storedBackup } = storage.data;
      assert.deepEqual(storedBackup, incoming);
      assert.equal(result.removedKeysCount, Object.keys(full).length - 3);
    } else {
      assert.equal(result.removedKeysCount, 0);
      assert.equal(storage.data.exclude, '驻场, 夜班, 外包');
      assert.deepEqual(storage.data['hidden:shared'], full['hidden:shared']);
      assert.deepEqual(storage.data[HISTORY], [resume(30), ...full[HISTORY]]);
    }
  });
}

test('replace restore does not delete existing backup keys when the incoming write exceeds quota', async () => {
  const { Vault } = createRuntime();
  const local = { ...fullBackupData(), 'local:cache': { page: 2 } };
  const storage = memoryStorage(local);
  storage.failHistoryWrites = true;
  const incoming = { 'job:added': job('added'), [HISTORY]: [resume(30)] };

  await assert.rejects(Vault.applyRestoreToStorage(storage, local, incoming, 'replace'), {
    name: 'QuotaExceededError',
  });
  const { [META]: _meta, ...remaining } = storage.data;
  assert.deepEqual(remaining, local);
});

test('vault writes the full backup and Markdown/CSV, then removes only stale managed job Markdown', async () => {
  const { Core, Vault } = createRuntime();
  const root = new MemoryDirectoryHandle();
  await putFile(root, '个人笔记.md', '# 不属于金库');
  await putFile(root, '外部.csv', '个人数据');
  await putFile(root, 'README.md', '# User notes');
  const first = {
    'job:rename': job('rename', { title: '旧岗位' }),
    'job:delete': job('delete', { title: '将删除' }),
    'job:keep': job('keep', { title: '保留岗位' }),
    [HISTORY]: history(26),
  };
  assert.equal((await Vault.writeVaultToDirectory(root, first, { extensionVersion: EXTENSION_VERSION })).ok, true);
  const vault = await root.getDirectoryHandle('.newgang-vault');
  const snapshots = await vault.getDirectoryHandle('snapshots');
  const latest = await readFile(vault, 'latest.json');
  assert.equal(JSON.parse(latest).schemaVersion, 3);
  assert.deepEqual(JSON.parse(latest).data[HISTORY], first[HISTORY]);
  assert.equal(await readFile(snapshots, '2026-01-15.json'), latest);
  const previous = JSON.parse(await readFile(vault, 'manifest.json'));
  const oldName = Core.jobMarkdownFilename(first['job:rename']);
  const deletedName = Core.jobMarkdownFilename(first['job:delete']);
  const keptName = Core.jobMarkdownFilename(first['job:keep']);
  assert.deepEqual(previous.managedMarkdownFiles.sort(), [oldName, deletedName, keptName].sort());
  assert.equal(previous.counts.jobs, 3);
  assert.match(await readFile(root, oldName), /title: "旧岗位"/);
  assert.match(await readFile(root, '投递汇总.md'), /旧岗位/);
  const csv = await readFile(root, '投递汇总.csv');
  assert.match(csv, /^\uFEFF岗位,公司,薪资/);
  assert.match(csv, /旧岗位,示例公司,/);

  previous.managedMarkdownFiles.push('外部.csv', 'README.md');
  await putFile(vault, 'manifest.json', JSON.stringify(previous));
  const second = { 'job:rename': job('rename', { title: '新岗位' }), 'job:keep': first['job:keep'] };
  const updated = await Vault.writeVaultToDirectory(root, second);
  const newName = Core.jobMarkdownFilename(second['job:rename']);
  assert.equal(await readFile(root, 'README.md'), '# User notes');
  assert.deepEqual(Array.from(updated.removedFiles).sort(), [deletedName, oldName].sort());
  const managed = [keptName, newName];
  assert.deepEqual(JSON.parse(await readFile(vault, 'manifest.json')).managedMarkdownFiles.sort(), managed.sort());
  assert.deepEqual(await names(root),
    ['.newgang-vault', 'README.md', '个人笔记.md', '外部.csv', '投递汇总.md', '投递汇总.csv', ...managed].sort());
  assert.equal(await readFile(root, '个人笔记.md'), '# 不属于金库');
  assert.equal(await readFile(root, '外部.csv'), '个人数据');
  assert.match(await readFile(root, newName), /title: "新岗位"/);
  assert.doesNotMatch(await readFile(root, '投递汇总.md'), /旧岗位|将删除/);
  assert.doesNotMatch(await readFile(root, '投递汇总.csv'), /旧岗位|将删除/);
});

test('manual jobs at the same company and title produce distinct Markdown files', async () => {
  const { Core, Vault } = createRuntime();
  const first = job(`manual-${START}`);
  const second = job(`manual-${START + 1}`);
  const firstFilename = Core.jobMarkdownFilename(first);
  const secondFilename = Core.jobMarkdownFilename(second);
  assert.notEqual(firstFilename, secondFilename);

  const root = new MemoryDirectoryHandle();
  await Vault.writeVaultToDirectory(root, { [`job:${first.id}`]: first, [`job:${second.id}`]: second });
  assert.ok((await readFile(root, firstFilename)).includes(`id: "${first.id}"`));
  assert.ok((await readFile(root, secondFilename)).includes(`id: "${second.id}"`));
});

test('daily and pre-restore retention are independent, and same-second rollback files are distinct', async () => {
  const { Vault } = createRuntime();
  const root = new MemoryDirectoryHandle();
  const vault = await root.getDirectoryHandle('.newgang-vault', { create: true });
  const snapshots = await vault.getDirectoryHandle('snapshots', { create: true });
  const dayFiles = Array.from({ length: 12 }, (_, i) => `2026-01-${String(i + 1).padStart(2, '0')}.json`);
  for (const name of dayFiles) await putFile(snapshots, name, '{}');
  const preExisting = 'pre-restore-20260101-120000.json';
  await putFile(snapshots, preExisting, 'existing rollback');
  await Vault.writeVaultToDirectory(root, { hideSeen: false });
  const keptDays = [...dayFiles.slice(3), '2026-01-15.json'];
  assert.deepEqual(await names(snapshots), [...keptDays, preExisting].sort());
  assert.equal(await readFile(snapshots, preExisting), 'existing rollback');

  const created = [];
  for (let i = 0; i < 6; i++) {
    const snapshot = await Vault.writePreRestoreSnapshot(root, { exclude: `回滚点${i}` });
    assert.match(snapshot.filename, /^pre-restore-.*\.json$/);
    created.push(snapshot.filename);
  }
  assert.equal(new Set(created).size, 6);
  assert.deepEqual(await names(snapshots), [...keptDays, ...created.slice(1)].sort());
  for (const [i, name] of created.entries()) {
    if (i > 0) assert.equal(JSON.parse(await readFile(snapshots, name)).data.exclude, `回滚点${i}`);
  }
});

test('inspect is read-only on empty and populated directories and surfaces valid snapshots if latest is corrupt', async () => {
  const { Vault } = createRuntime();
  const root = new MemoryDirectoryHandle();
  assert.deepEqual(structuredClone(await Vault.inspectDirectoryVault(root)), {
    hasVault: false, latest: null, manifest: null, snapshots: [], validSnapshots: [], hasLegacyMarkdown: false,
  });
  assert.equal(root.state.mutations, 0);
  assert.deepEqual(await names(root), []);

  await Vault.writeVaultToDirectory(root, { 'job:shared': job('shared') });
  const vault = await root.getDirectoryHandle('.newgang-vault');
  const snapshots = await vault.getDirectoryHandle('snapshots');
  await putFile(snapshots, '2026-01-14.json', '{broken');
  const beforeValid = root.state.mutations;
  const valid = await Vault.inspectDirectoryVault(root);
  assert.equal(valid.hasVault, true);
  assert.equal(valid.latest.ok, true);
  assert.equal(valid.latest.parsed.data['job:shared'].id, 'shared');
  assert.equal(valid.manifest.schemaVersion, 3);
  assert.equal(root.state.mutations, beforeValid);

  await putFile(vault, 'latest.json', '{broken');
  const beforeCorrupt = root.state.mutations;
  const fallback = await Vault.inspectDirectoryVault(root);
  assert.equal(fallback.latest.ok, false);
  assert.ok(fallback.latest.error);
  assert.ok(fallback.snapshots.some(item => item.name === '2026-01-14.json' && !item.ok));
  assert.deepEqual(Array.from(fallback.validSnapshots, item => item.name), ['2026-01-15.json']);
  assert.equal(fallback.validSnapshots[0].data['job:shared'].id, 'shared');
  assert.equal(root.state.mutations, beforeCorrupt);
});

test('Native Host rejects protected directory paths and checks an existing vault directory', t => {
  const dirPath = tempVaultDir(t);
  for (const invalid of ['/', '/System', '/etc', `${dirPath}\0`]) {
    assert.throws(() => validateVaultDirPath(invalid), { vaultCode: 'invalid_path' });
  }
  assert.equal(validateVaultDirPath(dirPath), dirPath);
  const checked = handleVaultCheckDir({ dirPath });
  assert.equal(checked.ok, true, checked.message);
  assert.equal(checked.dirPath, dirPath);
  assert.equal(checked.dirName, path.basename(dirPath));
  assert.deepEqual(fs.readdirSync(dirPath), []);
});

test('Native Host atomically replaces vault files while preserving unmanaged Markdown', t => {
  const dirPath = tempVaultDir(t);
  const { Vault } = createRuntime();
  const first = Vault.buildVaultWritePayload({ 'job:shared': job('shared'), [HISTORY]: history(26) });
  const { filename, content } = first.markdownFiles[0];
  const alternate = `${filename.slice(0, -3)}-newgang.md`;
  const unmanaged = path.join(dirPath, filename);
  const readme = path.join(dirPath, 'README.md');
  fs.writeFileSync(unmanaged, '# My job notes');
  fs.writeFileSync(readme, '# User notes');

  const vaultDir = path.dirname(latestPath(dirPath));
  const snapshotsDir = path.join(vaultDir, 'snapshots');
  const daily = path.join(snapshotsDir, '2026-01-15.json');
  const manifestPath = path.join(vaultDir, 'manifest.json');
  const jobPath = path.join(dirPath, alternate);
  const summaryMd = path.join(dirPath, '投递汇总.md');
  const summaryCsv = path.join(dirPath, '投递汇总.csv');

  const written = writeHostVault(dirPath, first);
  assert.equal(readDisk(latestPath(dirPath)), first.latestText);
  assert.deepEqual(JSON.parse(readDisk(latestPath(dirPath))).data[HISTORY], history(26));
  assert.equal(readDisk(daily), first.latestText);
  assert.equal(readDisk(jobPath), content);
  assert.equal(readDisk(summaryMd), first.summaryMd);
  assert.equal(readDisk(summaryCsv), first.summaryCsv);
  const manifest = JSON.parse(readDisk(manifestPath));
  assert.equal(typeof manifest.vaultId, 'string');
  assert.ok(manifest.vaultId.length > 0);
  assert.equal(manifest.vaultId, written.vaultId);
  assert.deepEqual(manifest, {
    schemaVersion: 3, vaultId: written.vaultId, lastSyncedAt: written.syncedAt,
    counts: JSON.parse(first.latestText).counts, managedMarkdownFiles: [alternate],
  });

  manifest.managedMarkdownFiles.push('README.md', filename);
  fs.writeFileSync(manifestPath, JSON.stringify(manifest));
  // Readers holding old descriptors must still see complete old files after replacement.
  const openFiles = [latestPath(dirPath), manifestPath, daily, jobPath, summaryMd, summaryCsv].map(file => {
    const before = readDisk(file);
    const fd = fs.openSync(file, 'r');
    t.after(() => fs.closeSync(fd));
    return { file, fd, before };
  });
  const second = Vault.buildVaultWritePayload({
    'job:shared': job('shared', { stage: 'interview', memo: '最新进度', updatedAt: START + 1 }),
    exclude: '外包',
  }, { forceDailySnapshot: true });
  const updated = writeHostVault(dirPath, second);
  assert.deepEqual(updated.removedFiles, []);
  for (const { file, fd, before } of openFiles) {
    assert.equal(readDisk(fd), before, `previous reader of ${file}`);
    assert.notEqual(readDisk(file), before, `new reader of ${file}`);
  }
  assert.equal(readDisk(latestPath(dirPath)), second.latestText);
  assert.equal(readDisk(daily), second.latestText);
  assert.equal(readDisk(jobPath), second.markdownFiles[0].content);
  assert.equal(readDisk(summaryMd), second.summaryMd);
  assert.equal(readDisk(summaryCsv), second.summaryCsv);
  assert.deepEqual(JSON.parse(readDisk(manifestPath)).managedMarkdownFiles, [alternate]);
  assert.equal(readDisk(unmanaged), '# My job notes');
  assert.equal(readDisk(readme), '# User notes');
  assert.deepEqual(fs.readdirSync(dirPath).sort(),
    ['.newgang-vault', filename, alternate, 'README.md', '投递汇总.md', '投递汇总.csv'].sort());
  assert.deepEqual(fs.readdirSync(vaultDir).sort(), ['latest.json', 'manifest.json', 'snapshots']);
  assert.deepEqual(fs.readdirSync(snapshotsDir), ['2026-01-15.json']);
});

test('Native Host inspects lightweight summaries and reads only the requested snapshot', t => {
  const dirPath = tempVaultDir(t);
  const { Vault } = createRuntime();
  const daily = Vault.buildVaultWritePayload(fullBackupData());
  const latest = Vault.buildVaultWritePayload({ 'job:new': job('new') });
  writeHostVault(dirPath, daily);
  writeHostVault(dirPath, latest);

  const inspected = handleVaultInspect({ dirPath });
  assert.equal(inspected.ok, true, inspected.message);
  assert.equal(inspected.hasVault, true);
  assert.equal(inspected.latestRawText, latest.latestText);
  assert.equal(Object.hasOwn(inspected, 'snapshotFiles'), false);
  assert.deepEqual(inspected.snapshotSummaries, [{
    name: daily.dailyFilename, kind: 'daily', ok: true, exportedAt: START,
    counts: { ...daily.counts }, error: null,
  }]);

  const selected = handleVaultReadSnapshot({ dirPath, filename: daily.dailyFilename });
  assert.equal(selected.ok, true, selected.message);
  assert.equal(selected.name, daily.dailyFilename);
  assert.equal(selected.rawText, daily.latestText);
  const traversal = handleVaultReadSnapshot({ dirPath, filename: '../latest.json' });
  assert.equal(traversal.ok, false);
  assert.equal(traversal.code, 'invalid_path');
  assert.equal(Object.hasOwn(traversal, 'rawText'), false);
});

test('Native Host keeps the five newest distinct pre-restore files even within the same second', t => {
  const dirPath = tempVaultDir(t);
  const { Vault } = createRuntime();
  const daily = Vault.buildVaultWritePayload({ hideSeen: false });
  writeHostVault(dirPath, daily);
  const snapshotsDir = path.join(path.dirname(latestPath(dirPath)), 'snapshots');

  const created = [];
  for (let i = 0; i < 12; i++) {
    const payload = Vault.buildPreRestoreWritePayload({ exclude: `回滚点${i}` });
    const result = handleVaultWritePreRestore({ dirPath, ...payload });
    assert.equal(result.ok, true, result.message);
    assert.match(result.filename, /^pre-restore-20260115-120000(?:-\d+)?\.json$/);
    assert.equal(readDisk(path.join(snapshotsDir, result.filename)), payload.payloadText);
    created.push(result.filename);
  }
  assert.equal(new Set(created).size, 12);
  assert.deepEqual(fs.readdirSync(snapshotsDir).sort(), [daily.dailyFilename, ...created.slice(-5)].sort());
  assert.equal(readDisk(path.join(snapshotsDir, daily.dailyFilename)), daily.latestText);
  for (const [i, filename] of created.entries()) {
    if (i >= 7) assert.equal(JSON.parse(readDisk(path.join(snapshotsDir, filename))).data.exclude, `回滚点${i}`);
  }
});

test('worker reports a missing bridge on fresh startup without writing files', async () => {
  const { storage, badge, nativeCalls, timers } = worker({ bridge: false });
  await nextTurn();
  assert.equal(storage.data[META].permissionState, 'bridge_missing');
  assert.equal(storage.data[META].bridgeAvailable, false);
  assert.equal(storage.data[META].dirty, false);
  assert.equal(badge.at(-1), '!');
  assert.deepEqual(nativeCalls, ['detect']);
  assert.equal(timers.size, 0);
});

test('worker hydrates unbound vault metadata when the bridge is available on fresh startup', async () => {
  const { storage, badge, nativeCalls, timers } = worker();
  await nextTurn();
  assert.equal(storage.data[META].permissionState, 'unbound');
  assert.equal(storage.data[META].bridgeAvailable, true);
  assert.equal(storage.data[META].bridgeVersion, HOST_VERSION);
  assert.equal(storage.data[META].dirPath, '');
  assert.equal(storage.data[META].dirName, '');
  assert.equal(storage.data[META].dirty, false);
  assert.equal(badge.at(-1), '');
  assert.deepEqual(nativeCalls, ['detect']);
  assert.equal(timers.size, 0);
});

test('worker marks backup changes dirty, auto-writes when granted and does not loop on vault metadata', async t => {
  const dirPath = tempVaultDir(t);
  const { Core, storage, timers, runTimers, badge, nativeCalls } = worker({ dirPath });
  const record = job('shared');
  await nextTurn();
  await storage.set({ 'job:shared': record });
  await nextTurn();
  assert.equal(storage.data[META].dirty, true);
  assert.equal(storage.data[META].lastChangeAt, START);
  assert.equal(timers.size, 1);
  assert.deepEqual(fs.readdirSync(dirPath), []);

  await runTimers();
  const latest = JSON.parse(readDisk(latestPath(dirPath)));
  assert.deepEqual(latest.data, { 'job:shared': record });
  assert.equal(latest.extensionVersion, EXTENSION_VERSION);
  assert.match(readDisk(path.join(dirPath, Core.jobMarkdownFilename(record))), /id: "shared"/);
  assert.match(readDisk(path.join(dirPath, '投递汇总.md')), /后端工程师/);
  const manifest = JSON.parse(readDisk(path.join(path.dirname(latestPath(dirPath)), 'manifest.json')));
  assert.equal(storage.data[META].dirty, false);
  assert.equal(storage.data[META].lastSyncedAt, manifest.lastSyncedAt);
  assert.equal(storage.data[META].permissionState, 'granted');
  assert.equal(badge.at(-1), '');
  assert.equal(timers.size, 0);
  assert.equal(nativeCalls.filter(type => type === 'vault:write').length, 1);

  const before = nativeCalls.length;
  const writeCount = storage.writes.length;
  await storage.set({ [META]: { ...storage.data[META], lastError: '仅改元数据' } });
  await nextTurn();
  assert.equal(storage.writes.length, writeCount + 1);
  assert.equal(storage.data[META].dirty, false);
  assert.equal(timers.size, 0);
  assert.equal(nativeCalls.length, before);
});

test('worker skips writes during restore suppression and reconciles concurrent edits after it expires', async t => {
  const dirPath = tempVaultDir(t);
  const { storage, timers, runTimers, clock, nativeCalls } = worker({ dirPath });
  await nextTurn();
  await storage.set({ hideSeen: false });
  await nextTurn();
  assert.equal(timers.size, 1);
  const suppressAutoSyncUntil = START + 60_000;
  await storage.set({ [META]: { ...storage.data[META], suppressAutoSyncUntil } });
  await runTimers(suppressAutoSyncUntil - 1);
  assert.equal(storage.data[META].dirty, true);
  assert.deepEqual(fs.readdirSync(dirPath), []);

  // A restore can mark its own changes clean; subsequent edits must still reach disk.
  await storage.set({ [META]: { ...storage.data[META], dirty: false, lastSyncedAt: clock.now } });
  const editedAt = ++clock.now;
  const concurrent = { 'job:shared': job('shared', { updatedAt: editedAt }) };
  await Promise.all([storage.set({ exclude: '外包' }), storage.set(concurrent)]);
  await nextTurn();
  await runTimers(suppressAutoSyncUntil - 1);
  assert.equal(storage.data[META].dirty, false);
  assert.equal(nativeCalls.includes('vault:write'), false);
  assert.deepEqual(fs.readdirSync(dirPath), []);

  await runTimers();
  assert.equal(storage.data[META].dirty, true);
  assert.equal(storage.data[META].lastChangeAt, editedAt);
  await runTimers();
  assert.deepEqual(JSON.parse(readDisk(latestPath(dirPath))).data, {
    hideSeen: false, exclude: '外包', ...concurrent,
  });
  assert.equal(storage.data[META].dirty, false);
  assert.equal(nativeCalls.filter(type => type === 'vault:write').length, 1);
});

test('worker does not auto-overwrite a populated vault after local backup data becomes empty', async t => {
  const dirPath = tempVaultDir(t);
  const { Vault } = createRuntime();
  const fileData = { 'job:directory': job('directory') };
  writeHostVault(dirPath, Vault.buildVaultWritePayload(fileData));
  const latest = readDisk(latestPath(dirPath));
  const { storage, badge, runTimers, nativeCalls } = worker({
    dirPath, initial: { 'job:local': job('local'), [META]: { vaultInitialized: true } },
  });
  await nextTurn();
  await storage.remove('job:local');
  await nextTurn();
  await runTimers();

  assert.equal(storage.data[META].permissionState, 'conflict_empty_local');
  assert.equal(storage.data[META].dirty, true);
  assert.equal(badge.at(-1), '!');
  assert.equal(nativeCalls.includes('vault:inspect'), true);
  assert.equal(nativeCalls.includes('vault:write'), false);
  assert.equal(readDisk(latestPath(dirPath)), latest);
});

test('worker keeps edits dirty while paused and flushes them on unpause without another data change', async t => {
  const dirPath = tempVaultDir(t);
  const { storage, sendMessage, runTimers, nativeCalls } = worker({ dirPath });
  assert.equal((await sendMessage({ type: 'vault:setPaused', paused: true })).ok, true);
  await storage.set({ 'job:queued': job('queued'), exclude: '外包' });
  await nextTurn();
  await runTimers();
  assert.equal(storage.data[META].syncPaused, true);
  assert.equal(storage.data[META].dirty, true);
  assert.equal(nativeCalls.includes('vault:write'), false);
  assert.deepEqual(fs.readdirSync(dirPath), []);

  // The dashboard persists the new pause state before notifying the worker.
  await storage.set({ [META]: { ...storage.data[META], syncPaused: false } });
  assert.equal((await sendMessage({ type: 'vault:setPaused', paused: false })).ok, true);
  await nextTurn();
  await runTimers();

  const latest = JSON.parse(readDisk(latestPath(dirPath)));
  assert.equal(latest.data['job:queued'].id, 'queued');
  assert.equal(latest.data.exclude, '外包');
  assert.equal(storage.data[META].syncPaused, false);
  assert.equal(storage.data[META].dirty, false);
});

test('worker warns and retains dirty data when its bound directory is deleted', async t => {
  const dirPath = tempVaultDir(t);
  const { storage, badge, runTimers } = worker({ dirPath, initial: { [META]: { vaultInitialized: true } } });
  await nextTurn();
  assert.equal(storage.data[META].permissionState, 'granted');
  fs.rmdirSync(dirPath);
  await storage.set({ 'job:shared': job('shared') });
  await nextTurn();
  await runTimers();
  assert.equal(storage.data[META].permissionState, 'missing_dir');
  assert.equal(storage.data[META].dirty, true);
  assert.equal(badge.at(-1), '!');
  assert.equal(fs.existsSync(dirPath), false);
});

test('worker persists 26 serialized resume mutations and retains all records on quota error', async t => {
  const dirPath = tempVaultDir(t);
  const { Core, storage, sendMessage, nativeCalls } = worker({
    dirPath, initial: { [META]: { syncPaused: true } },
  });
  await nextTurn();
  assert.equal(Core.isVaultReady(storage.data[META]), true);
  assert.equal(storage.data[META].syncPaused, true);
  const mutate = record => sendMessage({ type: 'resume:history:mutate', op: 'prepend', record });
  const records = history(26);
  const results = await Promise.all([...records].reverse().map(mutate));
  assert.ok(results.every(result => result.ok));
  assert.deepEqual(storage.data[HISTORY], records);
  storage.failHistoryWrites = true;
  const rejected = await mutate(resume(26));
  assert.equal(rejected.ok, false);
  assert.equal(rejected.error, 'quota_exceeded');
  assert.deepEqual(structuredClone(rejected.records), records);
  assert.deepEqual(storage.data[HISTORY], records);
  await nextTurn();
  assert.equal(storage.data[META].dirty, true);
  assert.equal(nativeCalls.includes('vault:write'), false);
  assert.deepEqual(fs.readdirSync(dirPath), []);
});

test('worker returns parsed full data for the selected vault snapshot', async t => {
  const dirPath = tempVaultDir(t);
  const { Vault, sendMessage } = worker({ dirPath });
  const snapshotData = { exclude: '旧快照', 'seen:shared': START, [HISTORY]: history(26) };
  const daily = Vault.buildVaultWritePayload(snapshotData);
  writeHostVault(dirPath, daily);
  writeHostVault(dirPath, Vault.buildVaultWritePayload({ exclude: '最新数据' }));

  const { ok, snapshot } = await sendMessage({ type: 'vault:readSnapshot', dirPath, filename: daily.dailyFilename });
  assert.equal(ok, true);
  assert.equal(snapshot.name, daily.dailyFilename);
  assert.equal(snapshot.kind, 'daily');
  assert.equal(snapshot.exportedAt, START);
  assert.equal(snapshot.stats.resumeHistory, 26);
  assert.deepEqual(structuredClone(snapshot.data), snapshotData);
});

test('worker opens the dashboard vault fragment without a job ID', async () => {
  const { context, openedTabs } = worker();
  await vm.runInContext("openDashboard(undefined, 'vault')", context);
  assert.deepEqual(openedTabs, ['chrome-extension://synthetic-extension/dashboard.html#vault']);
});

test('isVaultReady requires granted permission and non-empty directory path and name', () => {
  const { Core } = createRuntime();
  const dirName = '本地金库';
  const ready = { permissionState: 'granted', dirPath: path.join(os.tmpdir(), dirName), dirName };
  assert.equal(Core.isVaultReady(null), false);
  for (const permissionState of ['bridge_missing', 'unbound', 'needs_permission', 'missing_dir', 'conflict_empty_local']) {
    assert.equal(Core.isVaultReady({ ...ready, permissionState }), false);
  }
  for (const empty of [undefined, '', '   ']) {
    assert.equal(Core.isVaultReady({ ...ready, dirPath: empty }), false);
    assert.equal(Core.isVaultReady({ ...ready, dirName: empty }), false);
  }
  assert.equal(Core.isVaultReady(ready), true);
});

test('ellipsis job titles sync cleanly and garbage snapshots are rejected in inspect summaries', t => {
  const dirPath = tempVaultDir(t);
  const { Core, Vault } = createRuntime();
  const ellipsisJob = job('ellipsis-1', { title: '高级AI产品...急招', company: '星云...科技' });
  const filename = Core.jobMarkdownFilename(ellipsisJob);
  assert.doesNotMatch(filename, /\.\./);
  const payload = Vault.buildVaultWritePayload({ [`job:${ellipsisJob.id}`]: ellipsisJob });
  const written = writeHostVault(dirPath, payload);
  assert.equal(written.ok, true);

  const snapshotsDir = path.join(path.dirname(latestPath(dirPath)), 'snapshots');
  fs.writeFileSync(path.join(snapshotsDir, '2026-01-14.json'), '{}');
  const inspected = handleVaultInspect({ dirPath });
  assert.equal(inspected.ok, true);
  const garbage = inspected.snapshotSummaries.find(s => s.name === '2026-01-14.json');
  assert.equal(garbage?.ok, false);
});

test('worker blocks content-script senders for mutating vault commands and detects vaultId swaps', async t => {
  const dirPath = tempVaultDir(t);
  const { Vault, storage, sendMessage } = worker({ dirPath });
  const written = writeHostVault(dirPath, Vault.buildVaultWritePayload({ 'job:a': job('a') }));
  await nextTurn();

  const contentTabSender = { id: 'synthetic-extension', url: 'https://www.zhipin.com/web/geek/jobs', tab: { id: 99, url: 'https://www.zhipin.com/web/geek/jobs' } };
  const blockedWrite = await sendMessage({ type: 'vault:writeDir', dirPath }, contentTabSender);
  assert.equal(blockedWrite.ok, false);
  assert.equal(blockedWrite.error, 'forbidden_sender');
  const allowedStatus = await sendMessage({ type: 'vault:getStatus' }, contentTabSender);
  assert.equal(allowedStatus.ok, true);

  const dashboardTabSender = { id: 'synthetic-extension', url: 'chrome-extension://synthetic-extension/dashboard.html#vault', tab: { id: 100, url: 'chrome-extension://synthetic-extension/dashboard.html#vault' } };
  const allowedDashboardCheck = await sendMessage({ type: 'vault:checkDir', dirPath }, dashboardTabSender);
  assert.equal(allowedDashboardCheck.ok, true);

  await storage.set({ [META]: { ...storage.data[META], vaultId: 'different-vault-id' } });
  const swapped = await sendMessage({ type: 'vault:getStatus' });
  assert.equal(swapped.ok, true);
  assert.equal(swapped.meta.permissionState, 'conflict_empty_local');
  assert.notEqual(written.vaultId, 'different-vault-id');
});

test('callNativeVault reassembles chunked host responses transparently', async () => {
  const { context } = createRuntime({
    chrome: {
      storage: { local: memoryStorage({}) },
      runtime: {
        id: 'synthetic-extension',
        getURL: f => `chrome-extension://synthetic-extension/${f}`,
        getManifest: () => ({ version: EXTENSION_VERSION }),
        onMessage: { addListener() {} },
        connectNative() {
          const listeners = [];
          return {
            onMessage: { addListener: fn => listeners.push(fn) },
            onDisconnect: { addListener() {} },
            disconnect() {},
            postMessage(msg) {
              queueMicrotask(() => {
                for (const fn of listeners) {
                  fn({ type: 'vault:chunk', requestId: msg.requestId, field: 'rawText', index: 0, total: 2, data: '{"part":' });
                  fn({ type: 'vault:chunk', requestId: msg.requestId, field: 'rawText', index: 1, total: 2, data: '"ok"}' });
                  fn({ type: 'vault:readSnapshot:result', requestId: msg.requestId, ok: true, rawText: null, chunkedField: 'rawText', chunkCount: 2 });
                }
              });
            },
          };
        },
      },
      tabs: { query: async () => [], onUpdated: { addListener() {} } },
    },
    setTimeout,
    clearTimeout,
  });
  source['background.js'].runInContext(context);
  const res = await vm.runInContext("callNativeVault({ type: 'vault:readSnapshot' }, 5000)", context);
  assert.equal(res.ok, true);
  assert.equal(res.rawText, '{"part":"ok"}');
});

test('host rejects expectedVaultId writes when manifest is missing, malformed, or lacks vaultId while latest exists', async t => {
  const dirPath = tempVaultDir(t);
  const { Vault, storage, sendMessage } = worker({ dirPath });
  const initialPayload = Vault.buildVaultWritePayload({ 'job:keep': job('keep') });
  const first = writeHostVault(dirPath, initialPayload);
  const vaultDir = path.dirname(latestPath(dirPath));
  const manifestPath = path.join(vaultDir, 'manifest.json');
  const nextPayload = Vault.buildVaultWritePayload({ 'job:new': job('new') });

  // Case 1: manifest.json deleted while latest.json remains
  fs.unlinkSync(manifestPath);
  const missingManifest = handleVaultWrite({ dirPath, expectedVaultId: first.vaultId, ...nextPayload });
  assert.equal(missingManifest.ok, false);
  assert.equal(missingManifest.code, 'vault_mismatch');
  assert.equal(readDisk(latestPath(dirPath)), initialPayload.latestText);

  // Case 2: manifest.json malformed
  fs.writeFileSync(manifestPath, '{corrupt');
  const corruptManifest = handleVaultWrite({ dirPath, expectedVaultId: first.vaultId, ...nextPayload });
  assert.equal(corruptManifest.ok, false);
  assert.equal(corruptManifest.code, 'vault_mismatch');

  // Case 3: manifest.json lacks vaultId and vault:writeDir passes expectedVaultId
  fs.writeFileSync(manifestPath, JSON.stringify({ schemaVersion: 3 }));
  await storage.set({ [META]: { ...storage.data[META], dirPath, vaultId: first.vaultId } });
  const blockedWriteDir = await sendMessage({ type: 'vault:writeDir', dirPath, expectedVaultId: first.vaultId });
  assert.equal(blockedWriteDir.ok, false);
  assert.equal(blockedWriteDir.code, 'vault_mismatch');
  assert.equal(readDisk(latestPath(dirPath)), initialPayload.latestText);
});

test('host chunks oversized full vault envelopes even when latestRawText is null, and callNativeVault reassembles them', async () => {
  const oversized = {
    type: 'vault:inspect:result',
    requestId: 'vault-1',
    ok: true,
    hasVault: true,
    latestRawText: null,
    manifest: { schemaVersion: 3, managedMarkdownFiles: Array.from({ length: 400 }, (_, i) => `file-${i}-${'x'.repeat(80)}.md`) },
    snapshotSummaries: Array.from({ length: 15 }, (_, i) => ({ name: `2026-01-${String(i + 1).padStart(2, '0')}.json`, ok: true })),
  };
  const frames = buildVaultWireMessages(oversized, 'vault-1', 10 * 1024, 4 * 1024);
  assert.ok(frames.length > 2);
  assert.equal(frames.at(-1).chunkedEnvelope, true);
  assert.equal(frames.at(-1).chunkCount, frames.length - 1);
  for (const frame of frames) {
    assert.ok(Buffer.byteLength(JSON.stringify(frame), 'utf8') < 10 * 1024);
  }

  const { context } = createRuntime({
    chrome: {
      storage: { local: memoryStorage({}) },
      runtime: {
        id: 'synthetic-extension',
        getURL: f => `chrome-extension://synthetic-extension/${f}`,
        getManifest: () => ({ version: EXTENSION_VERSION }),
        onMessage: { addListener() {} },
        connectNative() {
          const listeners = [];
          return {
            onMessage: { addListener: fn => listeners.push(fn) },
            onDisconnect: { addListener() {} },
            disconnect() {},
            postMessage(msg) {
              const wireFrames = buildVaultWireMessages({ ...oversized, requestId: msg.requestId }, msg.requestId, 10 * 1024, 4 * 1024);
              queueMicrotask(() => {
                for (const fn of listeners) {
                  for (const frame of wireFrames) fn(frame);
                }
              });
            },
          };
        },
      },
      tabs: { query: async () => [], onUpdated: { addListener() {} } },
    },
    setTimeout,
    clearTimeout,
  });
  source['background.js'].runInContext(context);
  const reassembled = await vm.runInContext("callNativeVault({ type: 'vault:inspect' }, 5000)", context);
  assert.equal(reassembled.ok, true);
  assert.equal(reassembled.latestRawText, null);
  assert.equal(reassembled.manifest.managedMarkdownFiles.length, 400);
  assert.equal(reassembled.snapshotSummaries.length, 15);
});

test('colliding sanitized job IDs receive distinct Markdown filenames matching summary links', t => {
  const dirPath = tempVaultDir(t);
  const { Vault } = createRuntime();
  const jobA = job('a.b', { title: '前端工程师', company: '测试科技' });
  const jobB = job('ab', { title: '前端工程师', company: '测试科技' });
  const payload = Vault.buildVaultWritePayload({ 'job:a.b': jobA, 'job:ab': jobB });

  const filenames = payload.markdownFiles.map(file => file.filename);
  assert.equal(filenames.length, 2);
  assert.equal(new Set(filenames).size, 2);
  for (const filename of filenames) {
    const encoded = encodeURIComponent(filename);
    assert.ok(payload.summaryMd.includes(`./${encoded})`), `summary should link to ${filename}`);
  }

  writeHostVault(dirPath, payload);
  for (const { filename, content } of payload.markdownFiles) {
    assert.equal(readDisk(path.join(dirPath, filename)), content);
  }
  assert.equal(readDisk(path.join(dirPath, '投递汇总.md')), payload.summaryMd);
});
