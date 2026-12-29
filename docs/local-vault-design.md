# 新岗 v2.3.0 · 全流程本地数据金库与恢复设计方案

2026-12-28 · 基于 v2.2.0（`0bcca08`）· 面向 Chrome / Edge 桌面端

**先安装一次本地桥接，再绑定一次数据目录，才能使用扩展。** 绑定后全流程数据自动落盘；换机、重装或清除扩展数据后，桥接可用时重绑原目录即可恢复。桥接同时服务本地金库和本地 Agent 简历解析。不新增浏览器权限，沿用现有 `storage` / `sidePanel` / `nativeMessaging`。

---

## 1. 目标与现状缺口

v2.2.0 存在四处明确的数据完整性断层：
1. **备份漏项**：`core.js` 的 `exportBackupPayload` / `parseBackupPayload` 漏掉 `newgang:resumeHistory`（简历解析历史与回填记录），且 `background.js` 硬限 10 条超限静默淘汰。
2. **本地目录不可恢复**：`dashboard.js` 的 `syncToLocalFolder` 只单向导出岗位 `.md` 与汇总表，不存筛选配置、拉黑公司、已看/隐藏记录、招呼模板与简历历史，也无法从目录反向恢复，且不清理删改岗位遗留的旧 `.md`。
3. **恢复无保护**：`handleImportJsonFile` 直接 `chrome.storage.local.set(parsed.data)` 盲写，无差异预览、无合并/覆盖模式选择，也无恢复前自动回滚点。
4. **未落盘无感知**：用户在 BOSS 页面划批注、改阶段、拉黑或解析简历后，没有自动落盘，也没有未同步提醒。

---

## 2. 浏览器能力边界与核心决策

**为什么不再使用 File System Access API。** 原方案依赖 Chrome 为扩展页面来源授予的目录读写权限。关闭该来源最后一个扩展标签页后，Chrome 会回收这类会话授权；BOSS 网页属于另一个来源，保持打开也不能保住权限。IndexedDB 能保存 `FileSystemDirectoryHandle`，但不能保住授权。MV3 Service Worker 即使被存储变更唤醒，也不能在后台弹窗补授权；浏览器重启和扩展重载同样不能依赖原授权仍然有效。

**为什么 Native Messaging 可以持续落盘。** 看板只保存选定目录的绝对路径；扩展后台经已有的 Native Messaging 注册按需启动 `native-host/host.mjs`（v2.0.0），由它以当前系统用户的文件权限完成选择、检查、读取和写入。金库不再使用浏览器目录句柄或页面授权。桥接请求结束后断开，宿主进程随之退出，无需常驻进程或开机服务。关闭所有扩展标签页不会停掉自动同步；浏览器重启或扩展重载后，后台唤醒时可用同一份注册和绑定补写待同步数据。

- **写入调度**：`background.js` 监听本地存储的业务数据变更，约 1 秒防抖；自动同步、看板主动写入及恢复前快照共用后台写入队列。仅在本次写入成功且没有更新的待同步变更时清除脏标记。
- **读取协议**：Chrome 限制 Native Host 发给扩展的单条消息不超过 1 MiB。`vault:inspect` 的历史快照列表只返回文件名、时间、计数等摘要，不打包历史快照正文，避免多个快照累加超限。需要恢复时，按需调用 `vault:readSnapshot` 读取选中的单份快照并校验正文；正文回传同样须遵守单条消息上限。

### 哪些情况下需要修复桥接或绑定

| 变化 | 恢复办法 |
| --- | --- |
| 扩展 ID 变化 | Native Messaging 注册只允许指定 ID；用新 ID 重新运行安装命令。 |
| 扩展源码或解压目录移动 | 宿主注册和启动脚本引用安装时的绝对路径；从新位置重新运行安装命令。 |
| 注册时使用的 Node 二进制被卸载或移走 | 启动脚本固定了该二进制路径；使用可用的 Node 重新运行安装命令。 |
| 目标金库目录移动或被删除 | 桥接仍可用，但旧绑定路径已失效。自动落盘暂停，浏览器数据保留；在看板重绑移动后的原目录或另一个可写目录即可，无需重装桥接。 |

---

## 3. 用户路径：绑定即落盘，重绑即恢复

1. **首次使用（Binding-First Gate）**：本地桥接可用且绑定的金库目录已就绪，工具栏弹窗、看板、BOSS 页面注入与简历侧栏才解锁业务功能，避免产生未落盘的数据。门禁按以下顺序引导：
   1. **一次性安装桥接**：在扩展根目录运行 `node native-host/install.mjs <扩展ID>`，扩展 ID 从浏览器扩展管理页复制。回到看板检测桥接。
   2. **选择数据目录**：在看板打开系统文件夹选择器（macOS 为 Finder 文件夹选择窗口），或直接输入绝对路径。若目录内无 `.newgang-vault/`，立即写入当前数据、开启后台自动落盘并解锁功能，无需刷新 BOSS 标签页。
2. **日常无感自动落盘**：在 BOSS 职位页、沟通页、在线简历页或看板产生任何变更（筛岗规则、预设、拉黑、已看/隐藏、岗位阶段、JD 批注、笔记、简历解析历史），后台自动防抖落盘；弹窗与看板展示「已自动落盘 · 刚刚」。
3. **重装 / 换机 / 清除扩展数据后恢复**：如果当前浏览器未注册桥接，先完成步骤 1；桥接就绪后，在看板选中原目录。扩展**先通过桥接只读探测并校验 `.newgang-vault/latest.json`，恢复完成前绝不触发自动落盘**（防止空浏览器覆盖已有金库）：
   - **本机无用户数据且快照有效（无冲突）**：选定目录后**直接自动恢复全部数据**并开启自动落盘，同时以摘要横幅/提示展示已恢复的岗位数、配置项与简历历史条数，无需额外点击确认。
   - **本机与目录均有用户数据（存在冲突）**：展示差异预览卡（新增/更新/冲突数），默认推荐**「智能合并并开启自动落盘」**，次选「以目录覆盖本机」或「以本机覆盖目录」。
   - **主快照损坏兜底**：若 `latest.json` 校验失败，暂停写盘并列出 `.newgang-vault/snapshots/` 中的可用历史快照摘要；用户选定后再读取该份快照并校验恢复。
4. **手动 JSON 兜底保留**：看板保留手动「导出 / 导入 JSON」用于临时迁移（复用同一套差异预览、合并/还原与回滚引擎），不替代首次使用的两步门禁。

---

## 4. 本地金库双层目录结构

```text
<用户选定的本地目录>/
├── 投递汇总.md                         # 人类可读汇总表（延续 v2.2.0）
├── 投递汇总.csv                        # 表格导出（延续 v2.2.0）
├── <公司-岗位>-<id前6位>.md            # 单岗 Markdown（延续 v2.2.0）
└── .newgang-vault/                     # 机器完整恢复层（隐藏目录）
    ├── latest.json                     # 最新全量快照（schemaVersion: 3，唯一恢复事实源）
    ├── manifest.json                   # 托管文件清单（managedMarkdownFiles、lastSyncedAt、counts）
    └── snapshots/                      # 滚动历史快照与恢复前自动回滚点
        ├── 2026-12-28.json             # 按日滚动保留最近 10 份
        └── pre-restore-20261228-221500.json  # 恢复前自动保存，保留最近 5 份
```

**原子写入与防误删顺序**：后台队列串行处理写请求；Native Host 为每个目标在同一目录写入临时文件，关闭后用 `rename` 原子替换，写入失败则清理临时文件。这保证单文件不会被半写内容替换，不构成跨文件事务。

1. 原子替换 `.newgang-vault/latest.json`；
2. 若当日尚无日快照，写入 `.newgang-vault/snapshots/YYYY-MM-DD.json` 并裁剪超限旧快照；
3. 写入全部当前岗位 `.md`、`投递汇总.md`、`投递汇总.csv`；
4. 读取上一版 `manifest.json` 的 `managedMarkdownFiles`，**仅删除已不在当前集合中的托管 `.md`**（绝不触碰用户自建或未托管文件）；
5. 写入新版 `.newgang-vault/manifest.json`；
6. 更新本机 `newgang:vaultMeta`（清 `dirty`、记录 `lastSyncedAt`）。

---

## 5. 全流程数据契约（`schemaVersion: 3`）

### 纳入全量快照的数据（100% 覆盖用户业务状态）
- **配置项（10 项）**：`hideSeen`、`showManualHidden`、`exclude`、`includeAreas`、`excludeAreas`、`presets`、`tabFilters`、`highlightRules`、`blockedCompanies`、`greetingTemplates`。
- **求职流转记录**：全部 `job:<id>`（基本信息、阶段、阶段时间线、下一步、笔记、JD 原文、划词批注）、`seen:<id>`、`hidden:<id>`。
- **简历解析资产（默认全量纳入）**：`newgang:resumeHistory`（`id`、`fileName`、`parsedAt`、`parsedByLabel`、`data`、`warnings`、`syncedCardKeys`）；**取消持久化条数截断限制**（不再按 10/20 条静默淘汰，仅在侧栏 UI 分页或折叠展示，写入接近浏览器存储配额时显式告警而不静默删旧）。
- **快照元信息**：`app`、`schemaVersion: 3`、`extensionVersion`、`exportedAt`、`counts`（岗位/已看/隐藏/简历/Tab/预设数）。

### 明确排除的本机运行态（防同步死循环）
- `newgang:vaultMeta`（记录本机目录 `dirPath` / `dirName`、桥接可用性和版本、门禁状态 `permissionState`、脏标记、同步时间、错误与暂停状态）
- `chrome.storage.session`（侧栏标签页绑定与最近一次解析会话态）

### 兼容性与确定性合并规则
- **向下兼容**：`parseBackupPayload` 同时识别 `schemaVersion: 2`（无简历历史）与 `v3`（含简历历史），并对 `newgang:resumeHistory` 做结构清洗与非法项过滤。
- **智能合并（默认推荐）**：
  - `job:<id>`：不同 ID 取并集；同 ID 取 `updatedAt` 较新者为主体，同时对 `annotations` 按 `id` 去重并集、对 `stageHistory` 按 `(stage, at)` 去重排序合并，避免双端编辑丢批注或时间线。
  - `seen:<id>` / `hidden:<id>`：取并集；同 ID 保留较新 `ts` 且优先保留含卡片详情的对象。
  - `blockedCompanies` / `presets` / `greetingTemplates` / `highlightRules`：按规范化名称或 URL/ID 去重合并。
  - `tabFilters`：按 Tab 键合并；同 Tab 优先较新快照的非空筛选维度。
  - `newgang:resumeHistory`：按 `id`（兜底 `fileName + parsedAt`）去重并按 `parsedAt` 倒序合并。
- **完整还原**：先自动将当前本机状态写入 `pre-restore-*.json`（若已绑定目录）并在本地留存单次可撤回回滚快照；清理所有受管备份键后写入快照全量键；写入期间抑制 `onChanged` 自激同步，完成后主动写盘一次确认一致。

---

## 6. 模块改动规划与验收清单

| 模块 | 计划改动 |
| --- | --- |
| `core.js` | 升级 `BACKUP_SCHEMA_VERSION = 3`，纳入 `newgang:resumeHistory` 规范化与校验；新增 `diffBackupState`、`mergeBackupPayloads` 纯函数。 |
| `native-host/host.mjs` v2.0.0 | 沿用本地 Agent 桥接，新增系统目录选择、路径检查、托管文件清理、单文件原子写入、快照摘要与单份读取。 |
| `vault.js`（供 `background.js` 与 `dashboard.js` 共用） | 构造写盘与回滚点载荷，解析探测结果和快照摘要，维护 `newgang:vaultMeta` 与恢复流程。 |
| `background.js` | 监听本地业务数据变更触发防抖落盘，串行调度写请求并按需转发 Native Messaging 请求（包括 `vault:readSnapshot`）；提供 `vault:getStatus` / `vault:syncNow`，显示桥接与目录异常；移除 `mutateHistorySerialized` 中 `MAX_HISTORY_RECORDS` 截断限制。 |
| `resume-panel.mjs` | 接入桥接与目录两步门禁；移除 `sanitizeStoredHistoryList` 与 `serializeHistoryRecords` 中的条数截断，改为持久化全量保存、侧栏列表分页/展开展示。 |
| `dashboard.html` / `dashboard.js` / `dashboard.css` | 引导安装桥接，再用系统选择器或绝对路径绑定目录；绑定前只读探测，支持空机自动恢复、冲突预览、按需读取历史快照及目录失效后重绑。 |
| `popup.html` / `popup.js` / `popup.css` | 显示待装桥接、待绑定、已同步或目录失效等状态，点击直达 `dashboard.html#vault`。 |
| `tests/check.js` + `tests/vault-check.mjs` | 离线覆盖：v2/v3 备份兼容、简历历史全量往返、智能合并冲突边界、托管 `.md` 清理不误删用户文件、空机绑定先探测不覆写已有金库、主快照损坏时列历史摘要并按需读取。 |

### 发布前实机必验项（Chrome 与 Edge 分别验证）
1. **两步门禁 → 自动落盘**：未安装桥接或未绑定目录时均不能使用业务功能。完成两步后，在 BOSS 职位页划批注、改阶段、拉黑公司并解析一份 PDF 简历；关闭全部扩展标签页，确认后台仍更新 `.newgang-vault/latest.json` 与可读 `.md`。
2. **重启、重载与路径失效**：浏览器重启或扩展重载后，无需重装桥接、重选目录或补授权，待同步变更可继续落盘。移动目标目录后，确认暂停写入且浏览器数据仍在，重绑后恢复同步。
3. **清数据 / 重装恢复**：清空扩展存储后，在桥接就绪时重新绑定同一目录，验证不覆写金库、不需额外点击，即可还原筛选、黑名单、岗位、批注和完整简历历史，并自动恢复后续落盘。
4. **大历史列表与误恢复回滚**：历史快照正文合计超过 1 MiB 时，仍可查看摘要、选中并读取单份可回传的快照。用旧快照执行完整还原后，验证「撤销本次恢复」能回到恢复前状态。
