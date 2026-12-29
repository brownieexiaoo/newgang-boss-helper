#!/usr/bin/env node
// One-command installer / uninstaller for 新岗 Native Messaging Host (macOS & Linux).
// Usage:
//   node native-host/install.mjs <extension-id>
//   node native-host/install.mjs --uninstall

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HOST_NAME = 'com.newgang.resume_bridge';
const EXT_ID_RE = /^[a-p]{32}$/;

const scriptDir = path.dirname(fileURLToPath(import.meta.url));
const hostScript = path.join(scriptDir, 'host.mjs');
const launcherScript = path.join(scriptDir, 'run-host.sh');

function targetBrowserHostDirs() {
  const home = os.homedir();
  if (process.platform === 'darwin') {
    const appSupport = path.join(home, 'Library', 'Application Support');
    return [
      ['Chrome', path.join(appSupport, 'Google', 'Chrome'), path.join(appSupport, 'Google', 'Chrome', 'NativeMessagingHosts')],
      ['Edge', path.join(appSupport, 'Microsoft Edge'), path.join(appSupport, 'Microsoft Edge', 'NativeMessagingHosts')],
      ['Arc', path.join(appSupport, 'Arc', 'User Data'), path.join(appSupport, 'Arc', 'User Data', 'NativeMessagingHosts')],
      ['Dia', path.join(appSupport, 'Dia', 'User Data'), path.join(appSupport, 'Dia', 'User Data', 'NativeMessagingHosts')],
      ['Brave', path.join(appSupport, 'BraveSoftware', 'Brave-Browser'), path.join(appSupport, 'BraveSoftware', 'Brave-Browser', 'NativeMessagingHosts')],
      ['Chromium', path.join(appSupport, 'Chromium'), path.join(appSupport, 'Chromium', 'NativeMessagingHosts')],
    ];
  }
  const config = path.join(home, '.config');
  return [
    ['Chrome', path.join(config, 'google-chrome'), path.join(config, 'google-chrome', 'NativeMessagingHosts')],
    ['Edge', path.join(config, 'microsoft-edge'), path.join(config, 'microsoft-edge', 'NativeMessagingHosts')],
    ['Chromium', path.join(config, 'chromium'), path.join(config, 'chromium', 'NativeMessagingHosts')],
    ['Brave', path.join(config, 'BraveSoftware', 'Brave-Browser'), path.join(config, 'BraveSoftware', 'Brave-Browser', 'NativeMessagingHosts')],
  ];
}

function uninstall() {
  let removed = 0;
  for (const [label, , hostDir] of targetBrowserHostDirs()) {
    const manifestPath = path.join(hostDir, `${HOST_NAME}.json`);
    if (fs.existsSync(manifestPath)) {
      fs.unlinkSync(manifestPath);
      console.log(`已移除 ${label}: ${manifestPath}`);
      removed += 1;
    }
  }
  if (fs.existsSync(launcherScript)) {
    fs.unlinkSync(launcherScript);
  }
  console.log(removed > 0 ? `卸载完成，共清理 ${removed} 个浏览器注册项。` : '未发现已注册的 Native Host。');
}

function install(extensionId) {
  if (!EXT_ID_RE.test(extensionId)) {
    console.error('错误：请提供有效的 32 位小写 Chrome/Edge 扩展 ID。');
    console.error('用法：node native-host/install.mjs <32位扩展ID>');
    process.exit(1);
  }

  // Write a wrapper shell script pinned to the current Node binary so GUI browsers find Node reliably.
  const shellEsc = (p) => `'${String(p).replace(/'/g, "'\\''")}'`;
  const wrapper = `#!/bin/sh\nexec ${shellEsc(process.execPath)} ${shellEsc(hostScript)}\n`;
  fs.writeFileSync(launcherScript, wrapper, { encoding: 'utf8', mode: 0o755 });
  fs.chmodSync(launcherScript, 0o755);

  const manifest = {
    name: HOST_NAME,
    description: '新岗 · 本地金库同步与 Agent 简历解析桥接（按需启动，无后台常驻）',
    path: launcherScript,
    type: 'stdio',
    allowed_origins: [`chrome-extension://${extensionId}/`],
  };

  let installed = 0;
  for (const [label, browserRoot, hostDir] of targetBrowserHostDirs()) {
    if (!fs.existsSync(browserRoot)) continue;
    fs.mkdirSync(hostDir, { recursive: true });
    const manifestPath = path.join(hostDir, `${HOST_NAME}.json`);
    fs.writeFileSync(manifestPath, `${JSON.stringify(manifest, null, 2)}\n`, 'utf8');
    console.log(`已注册 ${label}: ${manifestPath}`);
    installed += 1;
  }

  if (installed === 0) {
    console.error('未检测到已安装的 Chrome / Edge / Arc / Dia / Brave 配置目录。');
    process.exit(1);
  }
  console.log(`安装完成（已注册 ${installed} 个浏览器）。请回到侧栏点击「重新检测」。`);
}

const arg = process.argv[2];
if (!arg || arg === '-h' || arg === '--help') {
  console.log('用法:');
  console.log('  安装: node native-host/install.mjs <32位扩展ID>');
  console.log('  卸载: node native-host/install.mjs --uninstall');
  process.exit(0);
}

if (arg === '--uninstall') {
  uninstall();
} else {
  install(arg.trim());
}
