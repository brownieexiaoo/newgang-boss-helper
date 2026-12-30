#!/usr/bin/env node
// Chrome Native Messaging host for 新岗 · 本地金库与 Agent 简历解析桥接.
// Zero external dependencies. Launched on demand by Chromium browsers and exits on disconnect.
// Supports local ACP (opencode acp) and headless CLI agents (agy, claude, codex, opencode, gemini)
// with strict JSON Schema validation, bounded automatic retries, fatal error stop, and child abort.

import { execFile, spawn } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { promisify } from 'node:util';
import {
  BOSS_RESUME_JSON_SCHEMA,
  LIMITS,
  buildRepairPrompt,
  buildResumeParsePrompt,
  extractAndValidateResumeJson,
} from '../resume-schema.mjs';
import copilotSchema from '../copilot-schema.js';

const {
  isValidTaskMode,
  getCopilotJsonSchemaString,
  buildCopilotPrompt,
  buildCopilotRepairPrompt,
  extractAndValidateCopilotJson,
} = copilotSchema;

export const HOST_NAME = 'com.newgang.resume_bridge';
export const HOST_VERSION = '2.1.0';

const SCHEMA_JSON_STRING = JSON.stringify(BOSS_RESUME_JSON_SCHEMA);
const COPILOT_MAX_ATTEMPTS = 3;

// ---- Native Messaging Framing (4-byte uint32 LE + UTF-8 JSON) ----

export function encodeNativeMessage(payload) {
  const body = Buffer.from(JSON.stringify(payload), 'utf8');
  const header = Buffer.alloc(4);
  header.writeUInt32LE(body.length, 0);
  return Buffer.concat([header, body]);
}

export function createNativeFrameDecoder(onMessage) {
  let buffer = Buffer.alloc(0);
  return function push(chunk) {
    buffer = Buffer.concat([buffer, Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk)]);
    while (buffer.length >= 4) {
      const length = buffer.readUInt32LE(0);
      if (length === 0 || length > 32 * 1024 * 1024) {
        throw new Error(`Invalid native message length: ${length}`);
      }
      if (buffer.length < 4 + length) break;
      const body = buffer.subarray(4, 4 + length).toString('utf8');
      buffer = buffer.subarray(4 + length);
      onMessage(JSON.parse(body));
    }
  };
}

// ---- PATH Discovery for GUI-launched Native Hosts (nvm/homebrew/local) ----

export function buildSearchPaths(env = process.env) {
  const home = os.homedir();
  const candidates = [];
  if (env.PATH) candidates.push(...env.PATH.split(path.delimiter));
  candidates.push(
    path.dirname(process.execPath),
    path.join(home, '.local', 'bin'),
    path.join(home, '.opencode', 'bin'),
    path.join(home, '.cargo', 'bin'),
    '/opt/homebrew/bin',
    '/usr/local/bin',
    '/usr/bin',
    '/bin'
  );
  // Also include active/installed nvm node bins on macOS/Linux
  const nvmVersions = path.join(home, '.nvm', 'versions', 'node');
  try {
    if (fs.existsSync(nvmVersions)) {
      const versions = fs.readdirSync(nvmVersions).sort().reverse();
      for (const ver of versions) {
        candidates.push(path.join(nvmVersions, ver, 'bin'));
      }
    }
  } catch {
    // Ignore unreadable nvm dir
  }
  return [...new Set(candidates.filter(Boolean))];
}

export function findExecutable(name, searchPaths = buildSearchPaths()) {
  const isWin = process.platform === 'win32';
  const exts = isWin ? ['', '.cmd', '.exe', '.bat'] : [''];
  for (const dir of searchPaths) {
    for (const ext of exts) {
      const full = path.join(dir, `${name}${ext}`);
      try {
        fs.accessSync(full, fs.constants.X_OK);
        if (fs.statSync(full).isFile()) return full;
      } catch {
        // Keep scanning
      }
    }
  }
  return null;
}

export const AGENT_DEFINITIONS = [
  { id: 'agy', binary: 'agy', name: 'Antigravity CLI', protocol: 'cli', priority: 1 },
  { id: 'claude', binary: 'claude', name: 'Claude Code CLI', protocol: 'cli', priority: 2 },
  { id: 'codex', binary: 'codex', name: 'Codex CLI', protocol: 'cli', priority: 3 },
  { id: 'opencode-acp', binary: 'opencode', name: 'OpenCode (ACP)', protocol: 'acp', priority: 4 },
  { id: 'opencode-cli', binary: 'opencode', name: 'OpenCode CLI', protocol: 'cli', priority: 5 },
  { id: 'gemini', binary: 'gemini', name: 'Gemini CLI', protocol: 'cli', priority: 6 },
];

export function detectLocalAgents(searchPaths = buildSearchPaths()) {
  const agents = [];
  for (const def of AGENT_DEFINITIONS) {
    const resolved = findExecutable(def.binary, searchPaths);
    if (resolved) {
      agents.push({
        id: def.id,
        name: def.name,
        protocol: def.protocol,
        binary: def.binary,
        command: resolved,
        available: true,
      });
    }
  }
  return agents;
}

// ---- Error Classification (distinguish fatal errors from retryable JSON/schema errors) ----

export function classifyAgentError(stderr, stdout, exitCode, err) {
  if (err?.code === 'cancelled' || err?.name === 'AbortError') {
    return { code: 'cancelled', fatal: true, message: '已手动停止本地 Agent 解析。' };
  }
  if (err?.code === 'timeout') {
    return { code: 'timeout', fatal: true, message: '本地 Agent 响应超时，已终止进程。可换一个 Agent 或重试。' };
  }
  if (err?.code === 'binary_missing' || err?.code === 'ENOENT') {
    return { code: 'binary_missing', fatal: true, message: '未找到所选本地 Agent 可执行文件，请重新检测。' };
  }
  const combined = `${stderr || ''}\n${stdout || ''}\n${err?.message || ''}`;
  if (/usage_limit|rate.?limit|quota|429|credit|billing|insufficient/i.test(combined)) {
    return { code: 'quota_exceeded', fatal: true, message: '该本地 Agent 额度已用尽或触发限流，请切换其他已检测到的 Agent。' };
  }
  if (/not logged in|unauthorized|authentication|auth required|login required|401|403|api key/i.test(combined)) {
    return { code: 'auth_required', fatal: true, message: '该本地 Agent 尚未登录或登录已失效，请先在终端登录，或切换其他 Agent。' };
  }
  if (exitCode && exitCode !== 0) {
    const brief = (stderr || stdout || '').trim().split(/\r?\n/).filter(Boolean).slice(-2).join(' | ').slice(0, 220);
    return {
      code: 'process_error',
      fatal: false,
      message: brief ? `本地 Agent 执行失败（退出码 ${exitCode}）：${brief}` : `本地 Agent 异常退出（退出码 ${exitCode}）。`,
    };
  }
  return { code: 'unknown', fatal: false, message: err?.message || '本地 Agent 执行异常。' };
}

// ---- Child Process Execution & Clean Process-Group Termination ----

const liveChildren = new Set();
const childTerminations = new Map();

function signalChildTree(child, sig) {
  if (!child) return;
  try {
    if (process.platform !== 'win32' && Number.isInteger(child.pid) && child.pid > 0) {
      process.kill(-child.pid, sig);
      return;
    }
  } catch {
    // Fall through to direct child signal if not a process group leader.
  }
  try {
    child.kill(sig);
  } catch {
    // Ignore already exited
  }
}

function killChildTree(child) {
  if (!child) return Promise.resolve();
  const pending = childTerminations.get(child);
  if (pending) return pending;

  const pid = child.pid;
  const group = process.platform !== 'win32' && Number.isInteger(pid) && pid > 0 ? -pid : null;
  const childExited = () => child.exitCode !== null || child.signalCode !== null;
  const treeGone = () => {
    if (group === null) return childExited();
    try {
      process.kill(group, 0);
      return false;
    } catch (err) {
      return err.code === 'ESRCH';
    }
  };
  if (treeGone()) return Promise.resolve();

  const termination = new Promise((resolve) => {
    const finish = () => {
      clearTimeout(forceTimer);
      clearTimeout(hardTimer);
      child.off('close', finishIfGone);
      child.off('exit', finishIfGone);
      childTerminations.delete(child);
      resolve();
    };
    const finishIfGone = () => {
      if (treeGone()) finish();
    };
    // Group members can survive the leader and close all of its pipes.
    const forceTimer = setTimeout(() => {
      if (treeGone()) {
        finish();
      } else {
        signalChildTree(child, 'SIGKILL');
        if (childExited()) finish();
      }
    }, 1200);
    const hardTimer = setTimeout(finish, 2500);
    child.once('close', finishIfGone);
    child.once('exit', finishIfGone);
    signalChildTree(child, 'SIGTERM');
  });
  childTerminations.set(child, termination);
  return termination;
}

function trackChild(child) {
  liveChildren.add(child);
  const untrack = () => liveChildren.delete(child);
  child.once('close', untrack);
  child.once('error', untrack);
  return child;
}

async function terminateAllChildren() {
  const pending = [...childTerminations.values()];
  for (const child of liveChildren) {
    if (!childTerminations.has(child)) pending.push(killChildTree(child));
  }
  await Promise.all(pending);
}

function createTempSchemaFile(schemaJsonString = SCHEMA_JSON_STRING, prefix = 'newgang-boss-resume-schema') {
  const file = path.join(
    os.tmpdir(),
    `${prefix}-${process.pid}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}.json`
  );
  fs.writeFileSync(file, schemaJsonString, { encoding: 'utf8', mode: 0o600 });
  return file;
}

function safeUnlink(filePath) {
  if (!filePath) return;
  try {
    fs.unlinkSync(filePath);
  } catch {
    // Ignore cleanup errors
  }
}

export function buildCliInvocation(agent, prompt, timeoutMs, schemaJsonString = SCHEMA_JSON_STRING) {
  const timeoutSec = Math.max(15, Math.ceil(timeoutMs / 1000));
  switch (agent.id) {
    case 'agy':
      return {
        command: agent.command,
        args: [
          '--output-format', 'json',
          '--json-schema', schemaJsonString,
          '--disable-slash-commands',
          '--effort', 'low',
          '--print-timeout', `${timeoutSec}s`,
          '-p', prompt,
        ],
        stdinText: null,
        cleanupFile: null,
      };
    case 'claude':
      return {
        command: agent.command,
        args: [
          '-p',
          '--output-format', 'json',
          '--json-schema', schemaJsonString,
          '--tools', '',
          '--no-session-persistence',
          '--strict-mcp-config',
          '--settings', '{"disableAllHooks":true}',
        ],
        stdinText: prompt,
        cleanupFile: null,
      };
    case 'codex': {
      const schemaFile = createTempSchemaFile(schemaJsonString);
      return {
        command: agent.command,
        args: [
          'exec',
          '--ephemeral',
          '--skip-git-repo-check',
          '--sandbox', 'read-only',
          '--output-schema', schemaFile,
          '--json',
          '-',
        ],
        stdinText: prompt,
        cleanupFile: schemaFile,
      };
    }
    case 'opencode-cli':
      return {
        command: agent.command,
        args: ['run', '--format', 'json', '--archived', prompt],
        stdinText: null,
        cleanupFile: null,
      };
    case 'gemini':
      return {
        command: agent.command,
        args: ['-p', '请严格按标准输入中的提示词，仅输出一个合法的 JSON 对象。'],
        stdinText: prompt,
        cleanupFile: null,
      };
    default:
      throw Object.assign(new Error(`Unsupported CLI agent: ${agent.id}`), { code: 'binary_missing' });
  }
}

function runCliAgent(agent, prompt, { signal, timeoutMs, env }, schemaJsonString) {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) {
      reject(Object.assign(new Error('Cancelled'), { code: 'cancelled', name: 'AbortError' }));
      return;
    }

    const invocation = buildCliInvocation(agent, prompt, timeoutMs, schemaJsonString);
    const child = trackChild(
      spawn(invocation.command, invocation.args, {
        cwd: os.tmpdir(),
        env,
        detached: process.platform !== 'win32',
        stdio: ['pipe', 'pipe', 'pipe'],
      })
    );

    let stdout = '';
    let stderr = '';
    let settled = false;
    let timer = null;

    const finish = (fn, value) => {
      if (settled) return;
      settled = true;
      if (timer) clearTimeout(timer);
      if (signal) signal.removeEventListener('abort', onAbort);
      safeUnlink(invocation.cleanupFile);
      fn(value);
    };

    const onAbort = () => {
      killChildTree(child);
      finish(reject, Object.assign(new Error('Cancelled'), { code: 'cancelled', name: 'AbortError' }));
    };

    if (signal) signal.addEventListener('abort', onAbort, { once: true });

    timer = setTimeout(() => {
      killChildTree(child);
      finish(reject, Object.assign(new Error('Timeout'), { code: 'timeout' }));
    }, timeoutMs);

    child.stdout.setEncoding('utf8');
    child.stderr.setEncoding('utf8');
    child.stdout.on('data', (chunk) => {
      if (stdout.length < 2 * 1024 * 1024) stdout += chunk;
    });
    child.stderr.on('data', (chunk) => {
      if (stderr.length < 512 * 1024) stderr += chunk;
    });

    child.on('error', (err) => {
      finish(reject, err);
    });

    child.on('close', (exitCode) => {
      finish(resolve, { stdout, stderr, exitCode });
    });

    if (invocation.stdinText !== null) {
      child.stdin.end(invocation.stdinText, 'utf8');
    } else {
      child.stdin.end();
    }
  });
}

// ---- Real ACP (Agent Client Protocol) JSON-RPC 2.0 Client over stdio ----

function runAcpAgent(agent, prompt, { signal, timeoutMs, env }) {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) {
      reject(Object.assign(new Error('Cancelled'), { code: 'cancelled', name: 'AbortError' }));
      return;
    }

    const child = trackChild(
      spawn(agent.command, ['acp'], {
        cwd: os.tmpdir(),
        env,
        detached: process.platform !== 'win32',
        stdio: ['pipe', 'pipe', 'pipe'],
      })
    );

    let stderr = '';
    let lineBuf = '';
    let collectedText = '';
    let settled = false;
    let promptCompleted = false;
    let rpcSeq = 1;
    const pending = new Map();

    const finish = (fn, value) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      if (signal) signal.removeEventListener('abort', onAbort);
      killChildTree(child);
      fn(value);
    };

    const onAbort = () => {
      finish(reject, Object.assign(new Error('Cancelled'), { code: 'cancelled', name: 'AbortError' }));
    };
    if (signal) signal.addEventListener('abort', onAbort, { once: true });

    const timer = setTimeout(() => {
      finish(reject, Object.assign(new Error('Timeout'), { code: 'timeout' }));
    }, timeoutMs);

    const sendRpc = (method, params) => {
      const id = rpcSeq++;
      child.stdin.write(`${JSON.stringify({ jsonrpc: '2.0', id, method, params })}\n`);
      return new Promise((res, rej) => {
        pending.set(id, { res, rej });
      });
    };

    const sendRpcResult = (id, result) => {
      try {
        child.stdin.write(`${JSON.stringify({ jsonrpc: '2.0', id, result })}\n`);
      } catch {
        // Ignore broken pipe
      }
    };

    const handleLine = (line) => {
      if (!line.trim().startsWith('{')) return;
      let msg;
      try {
        msg = JSON.parse(line);
      } catch {
        return;
      }

      // Server -> Client permission request: always reject tool execution so parsing stays read-only.
      if (msg.method === 'session/request_permission' && msg.id !== undefined) {
        sendRpcResult(msg.id, { outcome: { outcome: 'cancelled' } });
        return;
      }

      // Streaming updates
      if (msg.method === 'session/update' && msg.params?.update) {
        const u = msg.params.update;
        if (u.sessionUpdate === 'agent_message_chunk') {
          if (typeof u.content?.text === 'string') collectedText += u.content.text;
          else if (typeof u.text === 'string') collectedText += u.text;
        }
        return;
      }

      // RPC responses
      if (msg.id !== undefined && pending.has(msg.id)) {
        const entry = pending.get(msg.id);
        pending.delete(msg.id);
        if (msg.error) {
          entry.rej(new Error(msg.error.message || JSON.stringify(msg.error)));
        } else {
          entry.res(msg.result);
        }
      }
    };

    child.stdout.setEncoding('utf8');
    child.stderr.setEncoding('utf8');
    child.stdout.on('data', (chunk) => {
      lineBuf += chunk;
      let nl;
      while ((nl = lineBuf.indexOf('\n')) !== -1) {
        const line = lineBuf.slice(0, nl);
        lineBuf = lineBuf.slice(nl + 1);
        handleLine(line);
      }
    });
    child.stderr.on('data', (chunk) => {
      if (stderr.length < 512 * 1024) stderr += chunk;
    });
    child.on('error', (err) => finish(reject, err));
    child.on('close', (exitCode) => {
      if (!settled) {
        if (!promptCompleted) {
          finish(
            reject,
            Object.assign(new Error(`ACP 进程在 session/prompt 完成前异常退出（退出码 ${exitCode ?? 'unknown'}）`), {
              code: 'process_error',
              stderr,
            })
          );
        } else {
          finish(resolve, { stdout: collectedText, stderr, exitCode });
        }
      }
    });

    (async () => {
      try {
        await sendRpc('initialize', {
          protocolVersion: 1,
          clientCapabilities: {},
          clientInfo: { name: 'newgang-boss-helper', version: HOST_VERSION },
        });
        const session = await sendRpc('session/new', { cwd: os.tmpdir(), mcpServers: [] });
        const sessionId = session?.sessionId;
        if (!sessionId) throw new Error('ACP session/new did not return sessionId');
        const promptResult = await sendRpc('session/prompt', {
          sessionId,
          prompt: [{ type: 'text', text: prompt }],
        });
        const stopReason = String(promptResult?.stopReason ?? '').toLowerCase();
        if (stopReason === 'cancelled' || stopReason === 'error' || stopReason === 'refusal') {
          throw new Error(`ACP session/prompt 未正常完成（stopReason=${stopReason}）`);
        }
        promptCompleted = true;
        const finalText =
          collectedText.trim() ||
          (typeof promptResult?.text === 'string' ? promptResult.text : '') ||
          JSON.stringify(promptResult ?? {});
        finish(resolve, { stdout: finalText, stderr, exitCode: 0 });
      } catch (err) {
        finish(reject, Object.assign(err, { stderr }));
      }
    })();
  });
}

// ---- Structured Agent Tasks: Validate -> Repair Retry -> Fatal Abort ----

async function runStructuredAgentTask({
  agent,
  initialPrompt,
  schemaJsonString,
  validateOutput,
  buildRepair,
  maxAttempts = 3,
  timeoutMs = 90000,
  signal,
  onProgress,
  taskLabel,
  runner,
  searchPaths,
}) {
  const env = {
    ...process.env,
    PATH: (searchPaths || buildSearchPaths()).join(path.delimiter),
  };

  let prompt = initialPrompt;
  let lastErrors = [];
  let lastOutput = '';

  for (let attempt = 1; attempt <= maxAttempts; attempt += 1) {
    if (signal?.aborted) {
      return {
        ok: false,
        code: 'cancelled',
        message: '已取消本地 Agent 解析。',
        attempt,
        errors: [],
      };
    }

    onProgress?.({
      stage: attempt === 1 ? 'running' : 'retrying',
      attempt,
      maxAttempts,
      message:
        attempt === 1
          ? `正在调用 ${agent.name} ${taskLabel}（第 1/${maxAttempts} 次）…`
          : `JSON 校验未通过，正在让 ${agent.name} 自动修正（第 ${attempt}/${maxAttempts} 次）…`,
    });

    let execResult;
    try {
      const execute = runner || (agent.protocol === 'acp' ? runAcpAgent : null);
      const options = { signal, timeoutMs, env };
      execResult = execute
        ? await execute(agent, prompt, options)
        : await runCliAgent(agent, prompt, options, schemaJsonString);
    } catch (err) {
      const classified = classifyAgentError(err?.stderr || '', '', null, err);
      if (classified.fatal || attempt >= maxAttempts) {
        return {
          ok: false,
          code: classified.code,
          message: classified.message,
          attempt,
          errors: lastErrors,
        };
      }
      continue;
    }

    if (signal?.aborted) {
      return {
        ok: false,
        code: 'cancelled',
        message: '已取消本地 Agent 解析。',
        attempt,
        errors: [],
      };
    }

    if (execResult.exitCode && execResult.exitCode !== 0) {
      const classified = classifyAgentError(execResult.stderr, execResult.stdout, execResult.exitCode, null);
      if (classified.fatal || attempt >= maxAttempts) {
        return {
          ok: false,
          code: classified.code,
          message: classified.message,
          attempt,
          errors: lastErrors,
        };
      }
      continue;
    }

    lastOutput = String(execResult.stdout || '');
    onProgress?.({
      stage: 'validating',
      attempt,
      maxAttempts,
      message: '正在执行 Schema 严格校验与字段对齐…',
    });
    const validated = validateOutput(lastOutput);
    if (validated.ok) {
      return {
        ok: true,
        agentId: agent.id,
        agentName: agent.name,
        attempt,
        data: validated.data,
        warnings: validated.warnings,
      };
    }

    lastErrors = validated.errors;
    if (attempt < maxAttempts) {
      prompt = buildRepair(lastOutput, lastErrors);
    }
  }

  const summary = lastErrors.slice(0, 3).map((e) => `${e.path}: ${e.message}`).join('；');
  return {
    ok: false,
    code: 'schema_invalid',
    message: `重试 ${maxAttempts} 次后仍未通过 JSON Schema 校验：${summary || '格式不合法'}`,
    attempt: maxAttempts,
    errors: lastErrors,
  };
}

export async function parseResumeWithAgent({
  agent,
  resumeText,
  maxRetries = LIMITS.maxRetries,
  timeoutMs = LIMITS.agentTimeoutMs,
  signal,
  onProgress,
  runner,
  searchPaths,
}) {
  return runStructuredAgentTask({
    agent,
    initialPrompt: buildResumeParsePrompt(resumeText),
    schemaJsonString: SCHEMA_JSON_STRING,
    validateOutput: extractAndValidateResumeJson,
    buildRepair: (lastOutput, errors) => buildRepairPrompt(resumeText, lastOutput, errors),
    maxAttempts: Math.max(1, Math.min(3, Number(maxRetries) + 1)),
    timeoutMs,
    signal,
    onProgress,
    taskLabel: '解析简历',
    runner,
    searchPaths,
  });
}

function invalidCopilotRequest() {
  return { ok: false, code: 'invalid_request', message: '岗位助手任务或模式无效，定制开场白必须结合简历。' };
}

export async function runCopilotWithAgent({
  task,
  mode,
  agent,
  resumeContext,
  jobContext,
  styleHint,
  maxAttempts = COPILOT_MAX_ATTEMPTS,
  timeoutMs = 90000,
  signal,
  onProgress,
}) {
  if (!isValidTaskMode(task, mode)) return invalidCopilotRequest();

  const context = { resumeContext, jobContext, styleHint };
  return runStructuredAgentTask({
    agent,
    initialPrompt: buildCopilotPrompt(task, mode, context),
    schemaJsonString: getCopilotJsonSchemaString(task, mode),
    validateOutput: (raw) => extractAndValidateCopilotJson(task, mode, raw),
    buildRepair: (lastOutput, errors) => buildCopilotRepairPrompt(task, mode, context, lastOutput, errors),
    maxAttempts: Number.isFinite(maxAttempts)
      ? Math.max(1, Math.min(COPILOT_MAX_ATTEMPTS, Math.trunc(maxAttempts)))
      : COPILOT_MAX_ATTEMPTS,
    timeoutMs,
    signal,
    onProgress,
    taskLabel: '执行岗位助手任务',
  });
}

// ---- Local Vault Filesystem ----

const VAULT_DIR = '.newgang-vault';
const SNAPSHOTS_DIR = 'snapshots';
const LATEST_FILE = 'latest.json';
const MANIFEST_FILE = 'manifest.json';
const SUMMARY_MD = '投递汇总.md';
const SUMMARY_CSV = '投递汇总.csv';
const DAILY_FILENAME = /^\d{4}-\d{2}-\d{2}\.json$/;
const PRE_RESTORE_TIMESTAMP = /^\d{8}-\d{6}$/;
const PRE_RESTORE_FILENAME = /^pre-restore-(\d{8}-\d{6})(?:-(\d+))?\.json$/;
const SNAPSHOT_COUNT_KEYS = ['jobs', 'hidden', 'seen', 'tabs', 'presets', 'resumeHistory', 'settings'];
const SYSTEM_ROOTS = ['/System', '/usr', '/bin', '/sbin', '/etc', '/var', '/Library', '/private/etc', '/private/var'];

function vaultError(code, message) {
  return Object.assign(new Error(message), { vaultCode: code });
}

function rejectProtectedDir(dirPath) {
  const comparable = process.platform === 'darwin' ? dirPath.toLowerCase() : dirPath;
  if (dirPath === path.parse(dirPath).root || SYSTEM_ROOTS.some((root) => {
    const prefix = process.platform === 'darwin' ? root.toLowerCase() : root;
    return comparable === prefix || comparable.startsWith(`${prefix}/`);
  })) {
    throw vaultError('invalid_path', '不能将文件系统根目录或系统目录用作本地金库。');
  }
}

export function validateVaultDirPath(rawPath) {
  if (typeof rawPath !== 'string' || !rawPath.trim() || rawPath.includes('\0')) {
    throw vaultError('invalid_path', '金库目录路径无效。');
  }
  const dirPath = path.resolve(rawPath.startsWith('~/') ? path.join(os.homedir(), rawPath.slice(2)) : rawPath);
  rejectProtectedDir(dirPath);
  return dirPath;
}

function requireVaultDir(rawPath, writable = true) {
  const dirPath = validateVaultDirPath(rawPath);
  try {
    if (!fs.statSync(dirPath).isDirectory()) {
      throw vaultError('missing_dir', '金库路径不是目录。');
    }
    rejectProtectedDir(fs.realpathSync(dirPath));
    fs.accessSync(dirPath, fs.constants.R_OK | (writable ? fs.constants.W_OK : 0));
  } catch (err) {
    if (err.vaultCode) throw err;
    if (err.code === 'ENOENT' || err.code === 'ENOTDIR') {
      throw vaultError('missing_dir', '金库目录不存在，请重新选择。');
    }
    if (writable) throw vaultError('not_writable', '无法读取或写入金库目录。');
    throw err;
  }
  return dirPath;
}

function safeFilename(name) {
  return typeof name === 'string' && name.length > 0 && name !== '.' && name !== '..' &&
    path.basename(name) === name && !/[/\\:\p{Cc}]/u.test(name);
}

function lstatIfPresent(filePath) {
  try {
    return fs.lstatSync(filePath);
  } catch (err) {
    if (err.code === 'ENOENT') return null;
    throw err;
  }
}

function vaultSubdir(parent, name, create = false) {
  const dirPath = path.join(parent, name);
  const entry = lstatIfPresent(dirPath);
  if (entry) {
    if (!entry.isDirectory()) throw vaultError('io_error', `${name} 不是实际目录。`);
  } else if (create) {
    fs.mkdirSync(dirPath, { recursive: true });
  } else {
    return null;
  }
  return dirPath;
}

function readTextIfFile(filePath) {
  return lstatIfPresent(filePath)?.isFile() ? fs.readFileSync(filePath, 'utf8') : null;
}

function readVaultManifest(vaultDir) {
  const text = readTextIfFile(path.join(vaultDir, MANIFEST_FILE));
  if (text === null) return null;
  try {
    const manifest = JSON.parse(text);
    return manifest && typeof manifest === 'object' && !Array.isArray(manifest) ? manifest : null;
  } catch {
    return null;
  }
}

function writeFileAtomic(filePath, content) {
  const tmpPath = `${filePath}.tmp.${process.pid}.${Date.now()}.${Math.random().toString(36).slice(2, 8)}`;
  const fd = fs.openSync(tmpPath, 'wx', 0o600);
  try {
    try {
      fs.writeFileSync(fd, content, 'utf8');
    } finally {
      fs.closeSync(fd);
    }
    fs.renameSync(tmpPath, filePath);
  } catch (err) {
    safeUnlink(tmpPath);
    throw err;
  }
}

function isManagedJobMarkdown(text) {
  const frontmatter = /^---\r?\n([\s\S]*?)^---\r?$/m.exec(text);
  return Boolean(frontmatter?.index === 0 && /^id: "/m.test(frontmatter[1]) && /^stage_label: "/m.test(frontmatter[1]));
}

function isManagedSummaryMarkdown(text) {
  return /^# 求职投递汇总\r?\n/.test(text);
}

function isManagedSummaryCsv(text) {
  return /^\uFEFF?岗位,公司,薪资,地区,阶段,下一步,批注数,笔记摘要,更新时间,链接\r?\n/.test(text);
}

const filenameKey = (name) => name.normalize('NFC').toLowerCase();

function resolveWritableFilename(dirPath, preferredName, isOwned, previousManagedSet, claimed) {
  const ext = path.extname(preferredName);
  const stem = preferredName.slice(0, preferredName.length - ext.length);
  for (let attempt = 0; ; attempt++) {
    const suffix = attempt === 0 ? '' : attempt === 1 ? '-newgang' : `-newgang-${attempt}`;
    const candidate = `${stem}${suffix}${ext}`;
    if (claimed?.has(filenameKey(candidate))) continue;
    const filePath = path.join(dirPath, candidate);
    const entry = lstatIfPresent(filePath);
    // The old manifest is not proof that a file still belongs to the vault.
    if (entry && (!entry.isFile() || !isOwned(fs.readFileSync(filePath, 'utf8')))) continue;
    previousManagedSet?.delete(candidate);
    return candidate;
  }
}

function removeStaleMarkdown(dirPath, staleNames, claimed) {
  const removed = [];
  let rootFiles;
  for (const name of staleNames) {
    if (!safeFilename(name) || !/\.md$/i.test(name)) continue;
    const key = filenameKey(name);
    if (key === filenameKey(SUMMARY_MD)) continue;
    const currentName = claimed.get(key);
    if (currentName) {
      // On case-insensitive or normalization-insensitive filesystems these may alias.
      rootFiles ??= new Set(fs.readdirSync(dirPath));
      if (!rootFiles.has(name) || !rootFiles.has(currentName)) continue;
    }
    const filePath = path.join(dirPath, name);
    let text;
    try {
      text = readTextIfFile(filePath);
    } catch {
      // If ownership cannot be established, leave the file alone.
      continue;
    }
    if (text === null || !isManagedJobMarkdown(text)) continue;
    fs.unlinkSync(filePath);
    removed.push(name);
  }
  return removed;
}

function pruneSnapshots(dirPath, pattern, max, compare) {
  const names = fs.readdirSync(dirPath, { withFileTypes: true })
    .filter((entry) => entry.isFile() && safeFilename(entry.name) && pattern.test(entry.name))
    .map((entry) => entry.name);
  if (names.length <= max) return;
  names.sort(compare);
  for (let i = 0; i < names.length - max; i++) fs.unlinkSync(path.join(dirPath, names[i]));
}

function comparePreRestoreNames(a, b) {
  const [, aTimestamp, aSerial = '1'] = PRE_RESTORE_FILENAME.exec(a);
  const [, bTimestamp, bSerial = '1'] = PRE_RESTORE_FILENAME.exec(b);
  if (aTimestamp !== bTimestamp) return aTimestamp.localeCompare(bTimestamp);
  const aRank = BigInt(aSerial);
  const bRank = BigInt(bSerial);
  return aRank < bRank ? -1 : aRank > bRank ? 1 : 0;
}

function vaultResult(operation, { requestId = '' }, run) {
  const response = { type: `vault:${operation}:result`, requestId };
  try {
    return { ...response, ok: true, ...run() };
  } catch (err) {
    return { ...response, ok: false, code: err.vaultCode || 'io_error', message: err.message };
  }
}

function dirDetails(dirPath) {
  return { dirPath, dirName: path.basename(dirPath) };
}

// ---- System Directory Picker ----

const execPicker = promisify(execFile);
const CHOOSE_FOLDER_SCRIPT = [
  'on run argv',
  '  if (count of argv) > 0 then',
  '    set defaultFolder to (POSIX file (item 1 of argv)) as alias',
  '    set selectedFolder to choose folder with prompt "选择新岗本地金库目录" default location defaultFolder',
  '  else',
  '    set selectedFolder to choose folder with prompt "选择新岗本地金库目录"',
  '  end if',
  '  return POSIX path of selectedFolder',
  'end run',
];

async function pickLinuxDirectory(defaultPath) {
  const zenity = ['--file-selection', '--directory', '--title=选择新岗本地金库目录'];
  if (defaultPath) zenity.push(`--filename=${defaultPath}/`);
  const kdialog = ['--getexistingdirectory', defaultPath || os.homedir(), '--title', '选择新岗本地金库目录'];
  let pickerError;
  for (const [command, args] of [['zenity', zenity], ['kdialog', kdialog]]) {
    try {
      return await execPicker(command, args);
    } catch (err) {
      if (err.code === 1 && !err.stderr?.trim()) {
        throw vaultError('cancelled', '已取消选择目录。');
      }
      if (err.code !== 'ENOENT') pickerError = err;
    }
  }
  if (pickerError) throw pickerError;
  throw vaultError('picker_unavailable', '未找到系统目录选择器，请安装 zenity 或 kdialog。');
}

export async function handleVaultPickDir({ requestId = '', defaultPath } = {}) {
  const response = { type: 'vault:pickDir:result', requestId };
  let initialDir;
  if (defaultPath !== undefined) {
    try {
      initialDir = requireVaultDir(defaultPath, false);
    } catch {
      // A moved or inaccessible default must not prevent opening the picker.
    }
  }
  try {
    let selected;
    if (process.platform === 'darwin') {
      const args = CHOOSE_FOLDER_SCRIPT.flatMap((line) => ['-e', line]);
      if (initialDir) args.push(initialDir);
      try {
        selected = await execPicker('osascript', args);
      } catch (err) {
        if (err.stderr?.includes('(-128)')) throw vaultError('cancelled', '已取消选择目录。');
        if (err.code === 'ENOENT') throw vaultError('picker_unavailable', '未找到 macOS 系统目录选择器。');
        throw err;
      }
    } else if (process.platform === 'linux') {
      selected = await pickLinuxDirectory(initialDir);
    } else {
      throw vaultError('picker_unavailable', '当前系统不支持本地金库目录选择器。');
    }
    const selectedPath = selected.stdout.replace(/\r?\n$/, '');
    if (!selectedPath) throw vaultError('cancelled', '已取消选择目录。');
    return { ...response, ok: true, ...dirDetails(requireVaultDir(selectedPath, false)) };
  } catch (err) {
    const code = err.vaultCode === 'cancelled' || err.vaultCode === 'picker_unavailable' ? err.vaultCode : 'error';
    return { ...response, ok: false, code, message: err.message };
  }
}

export function handleVaultCheckDir(msg = {}) {
  return vaultResult('checkDir', msg, () => {
    const dirPath = requireVaultDir(msg.dirPath);
    const vaultDir = vaultSubdir(dirPath, VAULT_DIR);
    let vaultId = '';
    if (vaultDir) {
      try {
        fs.accessSync(vaultDir, fs.constants.R_OK | fs.constants.W_OK);
      } catch {
        throw vaultError('not_writable', '金库隐藏目录 .newgang-vault 无法读写。');
      }
      const manifest = readVaultManifest(vaultDir);
      if (typeof manifest?.vaultId === 'string') vaultId = manifest.vaultId;
    }
    return { ...dirDetails(dirPath), vaultId };
  });
}

function summarizeSnapshot(snapshotsDir, name) {
  const summary = {
    name,
    kind: name.startsWith('pre-restore-') ? 'pre-restore' : 'daily',
    ok: false,
    exportedAt: null,
    counts: null,
    error: null,
  };
  if (!safeFilename(name)) {
    summary.error = '快照文件名无效。';
    return summary;
  }

  let text;
  try {
    text = readTextIfFile(path.join(snapshotsDir, name));
  } catch {
    summary.error = '无法读取快照。';
    return summary;
  }
  if (text === null) {
    summary.error = '快照不存在。';
    return summary;
  }

  let payload;
  try {
    payload = JSON.parse(text);
  } catch {
    summary.error = '快照不是有效的 JSON。';
    return summary;
  }
  if (!payload || typeof payload !== 'object' || Array.isArray(payload)) {
    summary.error = '快照必须是 JSON 对象。';
    return summary;
  }
  if (payload.app !== 'newgang-boss-helper' || ![1, 2, 3].includes(payload.schemaVersion) ||
      !payload.data || typeof payload.data !== 'object' || Array.isArray(payload.data)) {
    summary.error = '快照不是有效的「新岗」备份结构。';
    return summary;
  }

  // Restore validates the actual backup payload after reading the chosen snapshot.
  summary.ok = true;
  if (Number.isFinite(payload.exportedAt)) summary.exportedAt = payload.exportedAt;
  if (payload.counts && typeof payload.counts === 'object' && !Array.isArray(payload.counts)) {
    summary.counts = {};
    for (const key of SNAPSHOT_COUNT_KEYS) {
      const count = payload.counts[key];
      if (Number.isSafeInteger(count) && count >= 0) summary.counts[key] = count;
    }
  }
  return summary;
}

export function handleVaultInspect(msg = {}) {
  return vaultResult('inspect', msg, () => {
    const dirPath = requireVaultDir(msg.dirPath, false);
    const vaultDir = vaultSubdir(dirPath, VAULT_DIR);
    const snapshotSummaries = [];
    let latestRawText = null;
    let manifest = null;
    if (vaultDir) {
      latestRawText = readTextIfFile(path.join(vaultDir, LATEST_FILE));
      manifest = readVaultManifest(vaultDir);
      const snapshotsDir = vaultSubdir(vaultDir, SNAPSHOTS_DIR);
      if (snapshotsDir) {
        for (const entry of fs.readdirSync(snapshotsDir, { withFileTypes: true })) {
          if (entry.isFile() && entry.name.endsWith('.json')) {
            snapshotSummaries.push(summarizeSnapshot(snapshotsDir, entry.name));
          }
        }
      }
    }
    const hasLegacyMarkdown = fs.readdirSync(dirPath, { withFileTypes: true })
      .some((entry) => entry.isFile() && /\.md$/i.test(entry.name));
    return { ...dirDetails(dirPath), hasVault: Boolean(vaultDir), latestRawText, manifest, snapshotSummaries, hasLegacyMarkdown };
  });
}

export function handleVaultReadSnapshot(msg = {}) {
  return vaultResult('readSnapshot', msg, () => {
    const { filename } = msg;
    if (!safeFilename(filename) || !filename.endsWith('.json')) {
      throw vaultError('invalid_path', '快照文件名无效。');
    }
    let rawText = null;
    try {
      const dirPath = requireVaultDir(msg.dirPath, false);
      const vaultDir = vaultSubdir(dirPath, VAULT_DIR);
      const snapshotsDir = vaultDir && vaultSubdir(vaultDir, SNAPSHOTS_DIR);
      if (snapshotsDir) rawText = readTextIfFile(path.join(snapshotsDir, filename));
    } catch (err) {
      if (err.vaultCode !== 'missing_dir' && err.code !== 'ENOENT') throw err;
    }
    if (rawText === null) throw vaultError('missing_snapshot', '快照不存在。');
    return { name: filename, rawText };
  });
}

export function handleVaultWrite(msg = {}) {
  return vaultResult('write', msg, () => {
    const dirPath = requireVaultDir(msg.dirPath);
    const { latestText, dailyFilename, forceDailySnapshot, markdownFiles, summaryMd, summaryCsv, schemaVersion, counts } = msg;
    if (!safeFilename(dailyFilename) || !DAILY_FILENAME.test(dailyFilename)) {
      throw vaultError('invalid_path', '日快照文件名无效。');
    }
    if (!Array.isArray(markdownFiles) || typeof latestText !== 'string' || typeof summaryMd !== 'string' ||
        typeof summaryCsv !== 'string' || !Number.isInteger(schemaVersion) || !counts ||
        typeof counts !== 'object' || Array.isArray(counts)) {
      throw vaultError('invalid_payload', '金库写入数据无效。');
    }
    for (const file of markdownFiles) {
      if (!safeFilename(file?.filename) || !/\.md$/i.test(file.filename)) {
        throw vaultError('invalid_path', '岗位 Markdown 文件名无效。');
      }
      if (typeof file.content !== 'string') throw vaultError('invalid_payload', '岗位 Markdown 内容无效。');
    }

    const vaultDir = vaultSubdir(dirPath, VAULT_DIR, true);
    const snapshotsDir = vaultSubdir(vaultDir, SNAPSHOTS_DIR, true);
    const previous = readVaultManifest(vaultDir);
    const expectedVaultId = typeof msg.expectedVaultId === 'string' ? msg.expectedVaultId.trim() : '';
    const previousVaultId = typeof previous?.vaultId === 'string' ? previous.vaultId.trim() : '';
    const hasExistingVaultArtifact = Boolean(
      previous ||
      lstatIfPresent(path.join(vaultDir, LATEST_FILE)) ||
      lstatIfPresent(path.join(vaultDir, MANIFEST_FILE)) ||
      fs.readdirSync(snapshotsDir).length > 0
    );
    if (expectedVaultId && hasExistingVaultArtifact && previousVaultId !== expectedVaultId) {
      throw vaultError('vault_mismatch', '目标目录中的金库标识缺失或与当前绑定不一致，已中止写入以防覆盖。');
    }
    const staleNames = new Set(Array.isArray(previous?.managedMarkdownFiles) ? previous.managedMarkdownFiles : []);
    writeFileAtomic(path.join(vaultDir, LATEST_FILE), latestText);
    const dailyPath = path.join(snapshotsDir, dailyFilename);
    if (forceDailySnapshot || !lstatIfPresent(dailyPath)) writeFileAtomic(dailyPath, latestText);
    pruneSnapshots(snapshotsDir, DAILY_FILENAME, 10);

    const claimed = new Map();
    for (const { filename: preferredName, content } of markdownFiles) {
      const filename = resolveWritableFilename(dirPath, preferredName, isManagedJobMarkdown, staleNames, claimed);
      writeFileAtomic(path.join(dirPath, filename), content);
      claimed.set(filenameKey(filename), filename);
    }
    const summaryMdName = resolveWritableFilename(dirPath, SUMMARY_MD, isManagedSummaryMarkdown, undefined, claimed);
    const summaryCsvName = resolveWritableFilename(dirPath, SUMMARY_CSV, isManagedSummaryCsv);
    writeFileAtomic(path.join(dirPath, summaryMdName), summaryMd);
    writeFileAtomic(path.join(dirPath, summaryCsvName), summaryCsv);

    const removedFiles = removeStaleMarkdown(dirPath, staleNames, claimed);
    const syncedAt = Date.now();
    const vaultId = typeof previous?.vaultId === 'string' && previous.vaultId.trim()
      ? previous.vaultId.trim()
      : crypto.randomUUID();
    writeFileAtomic(path.join(vaultDir, MANIFEST_FILE), JSON.stringify({
      schemaVersion, vaultId, lastSyncedAt: syncedAt, counts, managedMarkdownFiles: [...claimed.values()],
    }, null, 2));
    return { syncedAt, counts, removedFiles, dirName: path.basename(dirPath), vaultId };
  });
}

export function handleVaultWritePreRestore(msg = {}) {
  return vaultResult('writePreRestore', msg, () => {
    const dirPath = requireVaultDir(msg.dirPath);
    const { payloadText, timestampKey } = msg;
    if (!safeFilename(timestampKey) || !PRE_RESTORE_TIMESTAMP.test(timestampKey)) {
      throw vaultError('invalid_path', '恢复前快照时间戳无效。');
    }
    if (typeof payloadText !== 'string') throw vaultError('invalid_payload', '恢复前快照数据无效。');
    const vaultDir = vaultSubdir(dirPath, VAULT_DIR, true);
    const snapshotsDir = vaultSubdir(vaultDir, SNAPSHOTS_DIR, true);
    const stem = `pre-restore-${timestampKey}`;
    let nextSerial = 1n;
    for (const name of fs.readdirSync(snapshotsDir)) {
      const match = safeFilename(name) && PRE_RESTORE_FILENAME.exec(name);
      if (!match || match[1] !== timestampKey) continue;
      // Do not reuse a pruned suffix: the new snapshot must sort last for this second.
      const serial = BigInt(match[2] ?? '1');
      if (serial >= nextSerial) nextSerial = serial + 1n;
    }
    let filename = '';
    for (let attempt = 0; attempt < 200; attempt++) {
      const serial = nextSerial + BigInt(attempt);
      const candidate = serial === 1n ? `${stem}.json` : `${stem}-${serial}.json`;
      const targetPath = path.join(snapshotsDir, candidate);
      try {
        const fd = fs.openSync(targetPath, 'wx', 0o600);
        try {
          fs.writeFileSync(fd, payloadText, 'utf8');
        } finally {
          fs.closeSync(fd);
        }
        filename = candidate;
        break;
      } catch (err) {
        if (err.code === 'EEXIST') continue;
        throw err;
      }
    }
    if (!filename) throw vaultError('io_error', '无法创建唯一恢复前快照文件。');
    pruneSnapshots(snapshotsDir, PRE_RESTORE_FILENAME, 5, comparePreRestoreNames);
    return { filename };
  });
}

const VAULT_HANDLERS = new Map([
  ['vault:pickDir', handleVaultPickDir],
  ['vault:checkDir', handleVaultCheckDir],
  ['vault:inspect', handleVaultInspect],
  ['vault:readSnapshot', handleVaultReadSnapshot],
  ['vault:write', handleVaultWrite],
  ['vault:writePreRestore', handleVaultWritePreRestore],
]);

export function buildVaultWireMessages(result, requestId = '', maxBytes = 700 * 1024, chunkChars = 100 * 1024) {
  const serialized = JSON.stringify(result);
  if (Buffer.byteLength(serialized, 'utf8') <= maxBytes) {
    return [result];
  }
  const chunks = [];
  for (let offset = 0; offset < serialized.length; offset += chunkChars) {
    chunks.push(serialized.slice(offset, offset + chunkChars));
  }
  const frames = chunks.map((data, index) => ({
    type: 'vault:chunk',
    requestId,
    field: '__envelope__',
    index,
    total: chunks.length,
    data,
  }));
  frames.push({
    type: result?.type || 'vault:result',
    requestId,
    ok: Boolean(result?.ok),
    chunkedEnvelope: true,
    chunkCount: chunks.length,
  });
  return frames;
}

// ---- Native Messaging Main Loop ----

function startHost() {
  const activeJobs = new Map();
  const pendingVaultResponses = new Set();

  const send = (payload, onWritten) => {
    try {
      process.stdout.write(encodeNativeMessage(payload), onWritten);
    } catch {
      onWritten?.();
      // Extension disconnected
    }
  };

  const cancelAll = () => {
    for (const controller of activeJobs.values()) {
      try {
        controller.abort();
      } catch {
        // Ignore
      }
    }
    activeJobs.clear();
  };

  const handleMessage = async (msg) => {
    if (!msg || typeof msg !== 'object') return;
    const requestId = msg.requestId || '';

    const vaultHandler = VAULT_HANDLERS.get(msg.type);
    if (vaultHandler) {
      const sendVaultResult = (result) => new Promise((resolve) => {
        const frames = buildVaultWireMessages(result, requestId);
        for (let i = 0; i < frames.length - 1; i++) {
          send(frames[i]);
        }
        send(frames[frames.length - 1], resolve);
      });
      const response = Promise.resolve(vaultHandler(msg)).then(sendVaultResult);
      pendingVaultResponses.add(response);
      try {
        await response;
      } finally {
        pendingVaultResponses.delete(response);
      }
      return;
    }

    if (msg.type === 'ping' || msg.type === 'detect') {
      const agents = detectLocalAgents();
      send({
        type: 'detect:result',
        requestId,
        ok: true,
        hostVersion: HOST_VERSION,
        agents,
      });
      return;
    }

    if (msg.type === 'cancel') {
      const controller = activeJobs.get(requestId);
      if (controller) {
        controller.abort();
        activeJobs.delete(requestId);
      }
      send({ type: 'cancel:ack', requestId, ok: true });
      return;
    }

    if (msg.type === 'copilot:run') {
      const startedAt = Date.now();
      const { task, mode, resumeContext, jobContext, styleHint } = msg;
      const sendResult = ({ ok, data, warnings, code, message }, agent) => {
        const result = {
          type: 'copilot:result',
          requestId,
          ok,
          task: typeof task === 'string' ? task : undefined,
          mode: typeof mode === 'string' ? mode : undefined,
          data,
          warnings,
          agentId: agent?.id || '',
          agentLabel: agent?.name || '',
          durationMs: Date.now() - startedAt,
          code,
          message,
        };
        for (const frame of buildVaultWireMessages(result, requestId)) send(frame);
      };

      if (!isValidTaskMode(task, mode)) {
        sendResult(invalidCopilotRequest());
        return;
      }

      const agents = detectLocalAgents();
      const explicitId = typeof msg.agentId === 'string' ? msg.agentId.trim() : '';
      const chosen = explicitId
        ? agents.find((a) => explicitId === 'opencode' ? a.id.startsWith('opencode-') : a.id === explicitId)
        : agents[0];
      if (!chosen) {
        sendResult({
          ok: false,
          code: 'binary_missing',
          message: explicitId
            ? `所选本地 Agent（${explicitId}）当前不可用，请重新检测后再试。`
            : '未检测到可用的本地 Agent（支持 agy / claude / codex / opencode / gemini）。',
        });
        return;
      }

      activeJobs.get(requestId)?.abort();
      const controller = new AbortController();
      activeJobs.set(requestId, controller);

      const sendProgress = (progress) => {
        send({
          type: 'copilot:progress',
          requestId,
          ...progress,
          stage: progress.stage === 'retrying' ? 'repairing' : progress.stage,
          elapsedMs: Date.now() - startedAt,
        });
      };
      try {
        sendProgress({
          stage: 'starting',
          attempt: 1,
          maxAttempts: COPILOT_MAX_ATTEMPTS,
          message: '正在准备岗位助手任务…',
        });
        const result = await runCopilotWithAgent({
          task,
          mode,
          agent: chosen,
          resumeContext,
          jobContext,
          styleHint,
          signal: controller.signal,
          onProgress: sendProgress,
        });
        sendResult(result, chosen);
      } catch (err) {
        sendResult({
          ok: false,
          code: 'host_error',
          message: err?.message || 'Native Host 内部错误',
        }, chosen);
      } finally {
        if (activeJobs.get(requestId) === controller) activeJobs.delete(requestId);
      }
      return;
    }

    if (msg.type === 'parse') {
      const text = String(msg.resumeText ?? '').trim();
      if (!text) {
        send({
          type: 'parse:result',
          requestId,
          ok: false,
          code: 'empty_input',
          message: '简历文本为空，无法解析。',
        });
        return;
      }

      const agents = detectLocalAgents();
      const explicitId = typeof msg.agentId === 'string' ? msg.agentId.trim() : '';
      const chosen = explicitId
        ? agents.find((a) => a.id === explicitId) || null
        : agents[0] || null;

      if (!chosen) {
        send({
          type: 'parse:result',
          requestId,
          ok: false,
          code: 'binary_missing',
          message: explicitId
            ? `所选本地 Agent（${explicitId}）当前不可用，请重新检测后再试。`
            : '未检测到可用的本地 Agent（支持 agy / claude / codex / opencode / gemini）。',
        });
        return;
      }

      // Abort any previous job with same requestId
      activeJobs.get(requestId)?.abort();
      const controller = new AbortController();
      activeJobs.set(requestId, controller);

      try {
        const result = await parseResumeWithAgent({
          agent: chosen,
          resumeText: text,
          maxRetries: Number.isInteger(msg.maxRetries) ? msg.maxRetries : LIMITS.maxRetries,
          timeoutMs: Number.isFinite(msg.timeoutMs) ? msg.timeoutMs : LIMITS.agentTimeoutMs,
          signal: controller.signal,
          onProgress: (progress) => {
            send({ type: 'parse:progress', requestId, ...progress });
          },
        });
        send({ type: 'parse:result', requestId, ...result });
      } finally {
        if (activeJobs.get(requestId) === controller) activeJobs.delete(requestId);
      }
    }
  };

  const decode = createNativeFrameDecoder((msg) => {
    handleMessage(msg).catch((err) => {
      send({
        type: 'error',
        requestId: msg?.requestId || '',
        ok: false,
        code: 'host_error',
        message: err?.message || 'Native Host 内部错误',
      });
    });
  });

  let shuttingDown = false;
  const shutdown = (exitCode, drainVault = false) => {
    if (shuttingDown) return;
    shuttingDown = true;
    cancelAll();
    const terminated = terminateAllChildren();
    const readyToExit = drainVault ? Promise.allSettled([terminated, ...pendingVaultResponses]) : terminated;
    readyToExit.finally(() => {
      process.exit(exitCode);
    });
  };

  process.stdin.on('data', (chunk) => {
    try {
      decode(chunk);
    } catch {
      shutdown(1);
    }
  });
  process.stdin.on('end', () => shutdown(0, true));
  process.on('SIGINT', () => shutdown(0));
  process.on('SIGTERM', () => shutdown(0));
}

const isDirectRun =
  process.argv[1] && import.meta.url === pathToFileURL(fs.realpathSync(process.argv[1])).href;

if (isDirectRun) {
  if (process.argv.includes('--detect')) {
    console.log(JSON.stringify({ hostVersion: HOST_VERSION, agents: detectLocalAgents() }, null, 2));
  } else {
    startHost();
  }
}
