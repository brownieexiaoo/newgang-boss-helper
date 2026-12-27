#!/usr/bin/env node
// Chrome Native Messaging host for 新岗 · 本地 Agent 简历解析桥接.
// Zero external dependencies. Launched on demand by Chromium browsers and exits on disconnect.
// Supports local ACP (opencode acp) and headless CLI agents (agy, claude, codex, opencode, gemini)
// with strict JSON Schema validation, bounded automatic retries, fatal error stop, and child abort.

import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import {
  BOSS_RESUME_JSON_SCHEMA,
  LIMITS,
  buildRepairPrompt,
  buildResumeParsePrompt,
  extractAndValidateResumeJson,
} from '../resume-schema.mjs';

export const HOST_NAME = 'com.newgang.resume_bridge';
export const HOST_VERSION = '1.0.0';

const SCHEMA_JSON_STRING = JSON.stringify(BOSS_RESUME_JSON_SCHEMA);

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
      if (length === 0 || length > 16 * 1024 * 1024) {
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
  if (!child || child.exitCode !== null || child.signalCode !== null) return Promise.resolve();
  return new Promise((resolve) => {
    let done = false;
    const finish = () => {
      if (done) return;
      done = true;
      clearTimeout(forceTimer);
      clearTimeout(hardTimer);
      resolve();
    };
    child.once('close', finish);
    child.once('exit', finish);
    signalChildTree(child, 'SIGTERM');
    const forceTimer = setTimeout(() => {
      if (child.exitCode === null && child.signalCode === null) {
        signalChildTree(child, 'SIGKILL');
      }
    }, 1200);
    const hardTimer = setTimeout(finish, 2500);
    forceTimer.unref?.();
    hardTimer.unref?.();
  });
}

function trackChild(child) {
  liveChildren.add(child);
  const untrack = () => liveChildren.delete(child);
  child.once('close', untrack);
  child.once('error', untrack);
  return child;
}

async function terminateAllChildren() {
  const running = [...liveChildren];
  if (running.length === 0) return;
  await Promise.all(running.map((child) => killChildTree(child)));
}

function createTempSchemaFile() {
  const file = path.join(
    os.tmpdir(),
    `newgang-boss-resume-schema-${process.pid}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}.json`
  );
  fs.writeFileSync(file, SCHEMA_JSON_STRING, { encoding: 'utf8', mode: 0o600 });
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

export function buildCliInvocation(agent, prompt, timeoutMs) {
  const timeoutSec = Math.max(15, Math.ceil(timeoutMs / 1000));
  switch (agent.id) {
    case 'agy':
      return {
        command: agent.command,
        args: [
          '--output-format', 'json',
          '--json-schema', SCHEMA_JSON_STRING,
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
          '--json-schema', SCHEMA_JSON_STRING,
          '--tools', '',
          '--no-session-persistence',
          '--strict-mcp-config',
          '--settings', '{"disableAllHooks":true}',
        ],
        stdinText: prompt,
        cleanupFile: null,
      };
    case 'codex': {
      const schemaFile = createTempSchemaFile();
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

function runCliAgent(agent, prompt, { signal, timeoutMs, env }) {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) {
      reject(Object.assign(new Error('Cancelled'), { code: 'cancelled', name: 'AbortError' }));
      return;
    }

    const invocation = buildCliInvocation(agent, prompt, timeoutMs);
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

// ---- Orchestrated Parse Pipeline: Validate -> Repair Retry -> Fatal Abort ----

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
  const maxAttempts = Math.max(1, Math.min(3, Number(maxRetries) + 1));
  const env = {
    ...process.env,
    PATH: (searchPaths || buildSearchPaths()).join(path.delimiter),
  };

  let prompt = buildResumeParsePrompt(resumeText);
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
          ? `正在调用 ${agent.name} 解析简历（第 1/${maxAttempts} 次）…`
          : `JSON 校验未通过，正在让 ${agent.name} 自动修正（第 ${attempt}/${maxAttempts} 次）…`,
    });

    let execResult;
    try {
      const execute =
        runner ||
        (agent.protocol === 'acp' ? runAcpAgent : runCliAgent);
      execResult = await execute(agent, prompt, { signal, timeoutMs, env });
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
    const validated = extractAndValidateResumeJson(lastOutput);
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
      prompt = buildRepairPrompt(resumeText, lastOutput, lastErrors);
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

// ---- Native Messaging Main Loop ----

function startHost() {
  const activeJobs = new Map();

  const send = (payload) => {
    try {
      process.stdout.write(encodeNativeMessage(payload));
    } catch {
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
  const shutdown = (exitCode) => {
    if (shuttingDown) return;
    shuttingDown = true;
    cancelAll();
    terminateAllChildren().finally(() => {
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
  process.stdin.on('end', () => shutdown(0));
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
