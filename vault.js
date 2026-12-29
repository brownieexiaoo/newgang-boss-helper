(() => {
  'use strict';

  const Core = globalThis.JobCore;
  const VAULT_DIR = '.newgang-vault';
  const LATEST_FILE = 'latest.json';
  const MANIFEST_FILE = 'manifest.json';
  const SNAPSHOTS_DIR = 'snapshots';
  const SUMMARY_MD_FILENAME = '投递汇总.md';
  const SUMMARY_CSV_FILENAME = '投递汇总.csv';
  const LOCK_NAME = 'newgang-vault-sync';
  const FS_DB_NAME = 'newgang-fs-v1';
  const FS_STORE_NAME = 'handles';
  const FS_DIR_KEY = 'exportDir';
  const MAX_DAILY_SNAPSHOTS = 10;
  const MAX_PRERESTORE_SNAPSHOTS = 5;
  const VAULT_META_KEY = 'newgang:vaultMeta';
  const DAILY_FILENAME = /^\d{4}-\d{2}-\d{2}\.json$/;
  const PRERESTORE_PREFIX = 'pre-restore-';
  const PRERESTORE_FILENAME = /^pre-restore-(\d{4})(\d{2})(\d{2})-(\d{2})(\d{2})(\d{2})\.json$/;
  const MARKDOWN_FILENAME = /^[^/\\\p{Cc}]+\.md$/iu;

  function openFsDb() {
    return new Promise((resolve, reject) => {
      if (!globalThis.indexedDB) {
        reject(new Error('IndexedDB unavailable'));
        return;
      }
      const req = globalThis.indexedDB.open(FS_DB_NAME, 1);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(FS_STORE_NAME)) {
          db.createObjectStore(FS_STORE_NAME);
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error || new Error('Failed to open IndexedDB'));
    });
  }

  async function runHandleTransaction(mode, operation) {
    const db = await openFsDb();
    try {
      return await new Promise((resolve, reject) => {
        const tx = db.transaction(FS_STORE_NAME, mode);
        const req = operation(tx.objectStore(FS_STORE_NAME));
        tx.oncomplete = () => resolve(req.result);
        tx.onerror = () => reject(tx.error || req.error || new Error('IndexedDB transaction failed'));
        tx.onabort = () => reject(tx.error || req.error || new Error('IndexedDB transaction aborted'));
      });
    } finally {
      db.close();
    }
  }

  async function loadSavedDirHandle() {
    try {
      return (await runHandleTransaction('readonly', store => store.get(FS_DIR_KEY))) ?? null;
    } catch {
      return null;
    }
  }

  async function saveDirHandle(handle) {
    await runHandleTransaction('readwrite', store => store.put(handle, FS_DIR_KEY));
  }

  async function clearSavedDirHandle() {
    await runHandleTransaction('readwrite', store => store.delete(FS_DIR_KEY));
  }

  async function queryDirPermission(handle, mode = 'readwrite') {
    return typeof handle?.queryPermission === 'function' ? handle.queryPermission({ mode }) : 'denied';
  }

  async function requestDirPermission(handle, mode = 'readwrite') {
    return typeof handle?.requestPermission === 'function' ? handle.requestPermission({ mode }) : 'denied';
  }

  function classifyFsError(err) {
    switch (err?.name) {
      case 'AbortError': return 'aborted';
      case 'NotFoundError': return 'missing_dir';
      case 'NotAllowedError':
      case 'SecurityError': return 'needs_permission';
      case 'QuotaExceededError': return 'quota_exceeded';
      default: return 'io_error';
    }
  }

  let vaultQueue = Promise.resolve();

  function withVaultLock(fn) {
    const locks = globalThis.navigator?.locks;
    if (typeof locks?.request === 'function') return locks.request(LOCK_NAME, fn);
    const result = vaultQueue.then(fn);
    vaultQueue = result.catch(() => {});
    return result;
  }

  async function readTextFile(dirHandle, filename) {
    try {
      const handle = await dirHandle.getFileHandle(filename);
      const file = await handle.getFile();
      return await file.text();
    } catch (err) {
      if (err?.name === 'NotFoundError') return null;
      throw err;
    }
  }

  async function writeTextFile(dirHandle, filename, content) {
    const handle = await dirHandle.getFileHandle(filename, { create: true });
    const writable = await handle.createWritable();
    await writable.write(content);
    await writable.close();
  }

  const pad = value => String(value).padStart(2, '0');

  function dateKey(date, separator) {
    return `${String(date.getFullYear()).padStart(4, '0')}${separator}${pad(date.getMonth() + 1)}${separator}${pad(date.getDate())}`;
  }

  function formatDateKey(ts) {
    return dateKey(new Date(ts), '-');
  }

  function formatTimestampKey(ts) {
    const date = new Date(ts);
    return `${dateKey(date, '')}-${pad(date.getHours())}${pad(date.getMinutes())}${pad(date.getSeconds())}`;
  }

  async function findDirectory(dirHandle, name) {
    try {
      return await dirHandle.getDirectoryHandle(name);
    } catch (err) {
      if (err?.name === 'NotFoundError') return null;
      throw err;
    }
  }

  function parseJson(text) {
    if (text === null) return null;
    try {
      return JSON.parse(text);
    } catch {
      return null;
    }
  }

  async function readManifest(vaultDir) {
    let text;
    try {
      text = await readTextFile(vaultDir, MANIFEST_FILE);
    } catch (err) {
      if (err?.name === 'TypeMismatchError') return null;
      throw err;
    }
    const manifest = parseJson(text);
    return manifest && typeof manifest === 'object' && !Array.isArray(manifest) ? manifest : null;
  }

  async function inspectLatest(vaultDir) {
    let rawText;
    try {
      rawText = await readTextFile(vaultDir, LATEST_FILE);
    } catch (err) {
      return { ok: false, rawText: null, parsed: null, error: err?.message || String(err) };
    }
    return parseLatestText(rawText);
  }

  function parseLatestText(rawText) {
    if (rawText === null) return null;
    const parsed = Core.parseBackupPayload(rawText);
    return { ok: parsed.ok, rawText, parsed, error: parsed.error ?? null };
  }

  function snapshotKind(name) {
    return name.startsWith(PRERESTORE_PREFIX) ? 'pre-restore' : 'daily';
  }

  async function inspectSnapshot(handle, name) {
    let rawText;
    try {
      const file = await handle.getFile();
      rawText = await file.text();
    } catch (err) {
      return { name, kind: snapshotKind(name), ok: false, exportedAt: null, stats: null, data: null, error: err?.message || String(err) };
    }
    return parseSnapshotText(name, rawText);
  }

  function parseSnapshotText(name, rawText) {
    const raw = parseJson(rawText);
    const parsed = Core.parseBackupPayload(raw ?? rawText);
    return {
      name, kind: snapshotKind(name), ok: parsed.ok,
      exportedAt: Number.isFinite(raw?.exportedAt) ? raw.exportedAt : null,
      stats: parsed.stats ?? null,
      data: parsed.data ?? null,
      error: parsed.error ?? null,
    };
  }

  function snapshotSortTime(snapshot) {
    if (snapshot.exportedAt !== null) return snapshot.exportedAt;
    const { name } = snapshot;
    if (DAILY_FILENAME.test(name)) return new Date(`${name.slice(0, 10)}T00:00:00`).getTime() || 0;
    const match = PRERESTORE_FILENAME.exec(name);
    if (match) {
      const [, year, month, day, hour, minute, second] = match;
      return new Date(`${year}-${month}-${day}T${hour}:${minute}:${second}`).getTime() || 0;
    }
    return 0;
  }

  function compareSnapshots(a, b) {
    return snapshotSortTime(b) - snapshotSortTime(a) || b.name.localeCompare(a.name);
  }

  function parseNativeInspectResult(rawResult) {
    const {
      dirPath, dirName, hasVault, latestRawText = null, manifest = null,
      snapshotSummaries, snapshotFiles = [], hasLegacyMarkdown,
    } = rawResult;
    const snapshots = Array.isArray(snapshotSummaries)
      ? snapshotSummaries.map(item => ({
        name: item.name,
        kind: item.kind,
        ok: Boolean(item.ok),
        exportedAt: Number.isFinite(item.exportedAt) ? item.exportedAt : null,
        stats: item.counts || item.stats || null,
        data: null,
        error: item.error ?? null,
      }))
      : snapshotFiles.map(({ name, rawText }) => parseSnapshotText(name, rawText));
    snapshots.sort(compareSnapshots);
    return {
      dirPath, dirName, hasVault, latest: parseLatestText(latestRawText), manifest,
      snapshots, validSnapshots: snapshots.filter(item => item.ok), hasLegacyMarkdown,
    };
  }

  async function inspectDirectoryVault(dirHandle) {
    const vaultDir = await findDirectory(dirHandle, VAULT_DIR);
    const snapshots = [];
    let latest = null;
    let manifest = null;
    if (vaultDir) {
      latest = await inspectLatest(vaultDir);
      manifest = await readManifest(vaultDir);
      const snapshotsDir = await findDirectory(vaultDir, SNAPSHOTS_DIR);
      if (snapshotsDir) {
        for await (const [name, handle] of snapshotsDir.entries()) {
          if (handle.kind === 'file' && name.endsWith('.json')) {
            snapshots.push(await inspectSnapshot(handle, name));
          }
        }
        snapshots.sort(compareSnapshots);
      }
    }

    let hasLegacyMarkdown = false;
    for await (const [name, handle] of dirHandle.entries()) {
      if (handle.kind === 'file' && MARKDOWN_FILENAME.test(name)) {
        hasLegacyMarkdown = true;
        break;
      }
    }
    return { hasVault: Boolean(vaultDir), latest, manifest, snapshots, validSnapshots: snapshots.filter(item => item.ok), hasLegacyMarkdown };
  }

  function exportFullBackup(allStorage, options) {
    return Core.exportBackupPayload(allStorage, { includeResumeHistory: true, extensionVersion: options.extensionVersion || '' });
  }

  function* backupJobs(data) {
    for (const key of Object.keys(data)) {
      if (!key.startsWith('job:')) continue;
      const job = Core.normalizeJobRecord(data[key], key.slice(4));
      if (job) yield job;
    }
  }

  function buildVaultWritePayload(allStorage, options = {}) {
    const payload = exportFullBackup(allStorage, options);
    const jobs = [...backupJobs(payload.data)];
    const filenameById = Core.allocateJobMarkdownFilenames(jobs);
    const markdownFiles = jobs.map(job => ({
      filename: filenameById.get(job.id) || Core.jobMarkdownFilename(job),
      content: Core.renderJobMarkdown(job),
    }));
    return {
      payload,
      latestText: JSON.stringify(payload, null, 2),
      dailyFilename: `${formatDateKey(payload.exportedAt)}.json`,
      forceDailySnapshot: Boolean(options.forceDailySnapshot),
      markdownFiles,
      summaryMd: Core.renderSummaryMarkdown(jobs, filenameById),
      summaryCsv: Core.renderSummaryCsv(jobs),
      schemaVersion: Core.BACKUP_SCHEMA_VERSION,
      counts: payload.counts,
    };
  }

  function buildPreRestoreWritePayload(allStorage, options = {}) {
    const payload = exportFullBackup(allStorage, options);
    return {
      payload,
      payloadText: JSON.stringify(payload, null, 2),
      timestampKey: formatTimestampKey(payload.exportedAt),
    };
  }

  async function fileExists(dirHandle, name) {
    try {
      await dirHandle.getFileHandle(name);
      return true;
    } catch (err) {
      if (err?.name === 'NotFoundError') return false;
      throw err;
    }
  }

  async function removeFileIfPresent(dirHandle, name) {
    try {
      await dirHandle.removeEntry(name);
      return true;
    } catch (err) {
      if (err?.name === 'NotFoundError') return false;
      throw err;
    }
  }

  async function pruneSnapshots(dirHandle, pattern, limit) {
    const names = [];
    for await (const [name, handle] of dirHandle.entries()) {
      if (handle.kind === 'file' && pattern.test(name)) names.push(name);
    }
    if (names.length <= limit) return;
    names.sort();
    for (let i = 0; i < names.length - limit; i++) {
      await removeFileIfPresent(dirHandle, names[i]);
    }
  }

  const filenameKey = name => name.normalize('NFC').toLowerCase();

  function isManagedJobMarkdown(text) {
    if (typeof text !== 'string') return false;
    const frontmatter = /^---\r?\n([\s\S]*?)^---\r?$/m.exec(text);
    return Boolean(frontmatter?.index === 0 && /^id: "/m.test(frontmatter[1]) && /^stage_label: "/m.test(frontmatter[1]));
  }

  function isManagedSummaryMarkdown(text) {
    return typeof text === 'string' && /^# 求职投递汇总\r?\n/.test(text);
  }

  function isManagedSummaryCsv(text) {
    return typeof text === 'string' && /^\uFEFF?岗位,公司,薪资,地区,阶段,下一步,批注数,笔记摘要,更新时间,链接\r?\n/.test(text);
  }

  async function resolveWritableFilename(dirHandle, preferredName, isOwnedContent, previousManaged) {
    const extIdx = preferredName.lastIndexOf('.');
    const stem = extIdx > 0 ? preferredName.slice(0, extIdx) : preferredName;
    const ext = extIdx > 0 ? preferredName.slice(extIdx) : '';
    let candidate = preferredName;
    for (let attempt = 0; attempt < 50; attempt++) {
      if (previousManaged?.has(candidate)) return candidate;
      let existing = null;
      try {
        existing = await readTextFile(dirHandle, candidate);
      } catch (err) {
        if (err?.name !== 'TypeMismatchError') throw err;
        existing = '';
      }
      if (existing === null || isOwnedContent(existing)) return candidate;
      candidate = attempt === 0 ? `${stem}-newgang${ext}` : `${stem}-newgang-${attempt + 1}${ext}`;
    }
    return candidate;
  }

  async function removeStaleMarkdown(dirHandle, previousFiles, currentFiles) {
    const removed = [];
    if (!Array.isArray(previousFiles)) return removed;
    const summaryKey = filenameKey(SUMMARY_MD_FILENAME);
    const currentByKey = new Map();
    for (const name of currentFiles) currentByKey.set(filenameKey(name), name);
    let rootFiles;
    for (const name of previousFiles) {
      if (typeof name !== 'string' || !MARKDOWN_FILENAME.test(name) || currentFiles.has(name)) continue;
      const key = filenameKey(name);
      if (key === summaryKey) continue;
      const currentName = currentByKey.get(key);
      if (currentName) {
        // Delete a case-only rename only if both names are distinct directory entries.
        if (!rootFiles) {
          rootFiles = new Set();
          for await (const [entryName, handle] of dirHandle.entries()) {
            if (handle.kind === 'file') rootFiles.add(entryName);
          }
        }
        if (!rootFiles.has(name) || !rootFiles.has(currentName)) continue;
      }
      let text;
      try {
        text = await readTextFile(dirHandle, name);
      } catch {
        continue;
      }
      if (text === null || !isManagedJobMarkdown(text)) continue;
      if (await removeFileIfPresent(dirHandle, name)) removed.push(name);
    }
    return removed;
  }

  function writeVaultToDirectory(dirHandle, allStorage, options = {}) {
    return withVaultLock(async () => {
      const payload = exportFullBackup(allStorage, options);
      const text = JSON.stringify(payload, null, 2);
      const vaultDir = await dirHandle.getDirectoryHandle(VAULT_DIR, { create: true });
      const snapshotsDir = await vaultDir.getDirectoryHandle(SNAPSHOTS_DIR, { create: true });
      const previous = await readManifest(vaultDir);
      const previousManaged = new Set(Array.isArray(previous?.managedMarkdownFiles) ? previous.managedMarkdownFiles : []);
      await writeTextFile(vaultDir, LATEST_FILE, text);

      const daily = `${formatDateKey(payload.exportedAt)}.json`;
      if (options.forceDailySnapshot || !await fileExists(snapshotsDir, daily)) {
        await writeTextFile(snapshotsDir, daily, text);
      }
      await pruneSnapshots(snapshotsDir, DAILY_FILENAME, MAX_DAILY_SNAPSHOTS);

      const jobs = [...backupJobs(payload.data)];
      const allocatedById = Core.allocateJobMarkdownFilenames(jobs);
      const writtenById = new Map();
      const managed = new Set();
      for (const job of jobs) {
        const preferredFilename = allocatedById.get(job.id) || Core.jobMarkdownFilename(job);
        const filename = await resolveWritableFilename(dirHandle, preferredFilename, isManagedJobMarkdown, previousManaged);
        await writeTextFile(dirHandle, filename, Core.renderJobMarkdown(job));
        managed.add(filename);
        writtenById.set(job.id, filename);
      }
      const summaryMdName = await resolveWritableFilename(dirHandle, SUMMARY_MD_FILENAME, isManagedSummaryMarkdown);
      const summaryCsvName = await resolveWritableFilename(dirHandle, SUMMARY_CSV_FILENAME, isManagedSummaryCsv);
      await writeTextFile(dirHandle, summaryMdName, Core.renderSummaryMarkdown(jobs, writtenById));
      await writeTextFile(dirHandle, summaryCsvName, Core.renderSummaryCsv(jobs));

      const removedFiles = await removeStaleMarkdown(dirHandle, previous?.managedMarkdownFiles, managed);
      const syncedAt = Date.now();
      await writeTextFile(vaultDir, MANIFEST_FILE, JSON.stringify({
        schemaVersion: Core.BACKUP_SCHEMA_VERSION,
        lastSyncedAt: syncedAt,
        counts: payload.counts,
        managedMarkdownFiles: [...managed],
      }, null, 2));
      return { ok: true, syncedAt, counts: payload.counts, removedFiles };
    });
  }

  function writePreRestoreSnapshot(dirHandle, allStorage, options = {}) {
    return withVaultLock(async () => {
      const payload = exportFullBackup(allStorage, options);
      const vaultDir = await dirHandle.getDirectoryHandle(VAULT_DIR, { create: true });
      const snapshotsDir = await vaultDir.getDirectoryHandle(SNAPSHOTS_DIR, { create: true });
      let ts = payload.exportedAt;
      let filename = `${PRERESTORE_PREFIX}${formatTimestampKey(ts)}.json`;
      // Two restores in the same second still need distinct rollback points.
      while (await fileExists(snapshotsDir, filename)) {
        ts += 1000;
        filename = `${PRERESTORE_PREFIX}${formatTimestampKey(ts)}.json`;
      }
      await writeTextFile(snapshotsDir, filename, JSON.stringify(payload, null, 2));
      await pruneSnapshots(snapshotsDir, PRERESTORE_FILENAME, MAX_PRERESTORE_SNAPSHOTS);
      return { ok: true, filename, payload };
    });
  }

  function defaultVaultMeta() {
    return {
      dirty: false,
      lastChangeAt: 0,
      lastSyncedAt: 0,
      permissionState: 'bridge_missing',
      bridgeAvailable: false,
      bridgeVersion: '',
      dirPath: '',
      dirName: '',
      vaultId: '',
      lastError: '',
      suppressAutoSyncUntil: 0,
      syncPaused: false,
      syncPausedAt: 0,
      vaultInitialized: false,
    };
  }

  async function readVaultMeta(storageApi) {
    const result = await storageApi.get(VAULT_META_KEY);
    return { ...defaultVaultMeta(), ...result[VAULT_META_KEY] };
  }

  async function patchVaultMeta(storageApi, patch) {
    const meta = { ...await readVaultMeta(storageApi), ...patch };
    await storageApi.set({ [VAULT_META_KEY]: meta });
    return meta;
  }

  async function applyRestoreToStorage(storageApi, localAll, incomingData, mode = 'replace', options = {}) {
    const rollbackPayload = exportFullBackup(localAll, options);
    let toSet;
    let toRemove = [];
    if (mode === 'merge') {
      toSet = Core.mergeBackupPayloads(localAll, incomingData, options).data;
    } else if (mode === 'replace') {
      ({ toSet, toRemove } = Core.computeReplaceChanges(localAll, incomingData));
    } else {
      throw new TypeError(`Unknown restore mode: ${mode}`);
    }

    const writtenKeys = Object.keys(toSet);
    await patchVaultMeta(storageApi, { suppressAutoSyncUntil: Date.now() + 2000 });
    try {
      await storageApi.set(toSet);
    } catch (err) {
      const overwritten = Object.fromEntries(writtenKeys
        .filter(key => Object.hasOwn(rollbackPayload.data, key))
        .map(key => [key, rollbackPayload.data[key]]));
      try {
        if (Object.keys(overwritten).length) await storageApi.set(overwritten);
      } catch {
        // The original write error and rollback payload remain available to the caller.
      }
      try {
        await patchVaultMeta(storageApi, { suppressAutoSyncUntil: 0 });
      } catch {
        // If storage still rejects writes, the suppression window expires on its own.
      }
      err.rollbackPayload = rollbackPayload;
      throw err;
    }
    if (toRemove.length) await storageApi.remove(toRemove);
    await patchVaultMeta(storageApi, { suppressAutoSyncUntil: Date.now() + 400 });
    return {
      ok: true, mode, rollbackPayload,
      writtenKeysCount: writtenKeys.length,
      removedKeysCount: toRemove.length,
    };
  }

  globalThis.JobVault = {
    VAULT_DIR, LATEST_FILE, MANIFEST_FILE, SNAPSHOTS_DIR, SUMMARY_MD_FILENAME, SUMMARY_CSV_FILENAME,
    LOCK_NAME, FS_DB_NAME, FS_STORE_NAME, FS_DIR_KEY, MAX_DAILY_SNAPSHOTS, MAX_PRERESTORE_SNAPSHOTS, VAULT_META_KEY,
    openFsDb, loadSavedDirHandle, saveDirHandle, clearSavedDirHandle,
    queryDirPermission, requestDirPermission, classifyFsError, withVaultLock,
    readTextFile, writeTextFile, formatDateKey, formatTimestampKey,
    inspectDirectoryVault, writeVaultToDirectory, writePreRestoreSnapshot, applyRestoreToStorage,
    buildVaultWritePayload, parseNativeInspectResult, buildPreRestoreWritePayload,
    defaultVaultMeta, readVaultMeta, patchVaultMeta,
  };
})();
