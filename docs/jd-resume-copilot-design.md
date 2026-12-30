# 新岗 v2.4.0 · 简历 × JD 本地 Agent 闭环设计方案

2026-12-29 · 基于 v2.3.1（`ce17faf`）· 面向 Chrome / Edge 桌面端

**把已沉淀的结构化简历库、岗位 JD 档案和零常驻本地 Agent 桥接打通，形成「看岗诊断 → 定制开场白 → 面试提纲沉淀」的本地求职闭环。** 不新增浏览器权限（沿用 `storage` / `sidePanel` / `nativeMessaging` + `https://www.zhipin.com/*`），无构建步骤、无后台常驻进程、无云端 API Key 配置；严格延续 **「只生成建议与填入输入框，绝不自动发送、不模拟回车、不代投」** 的交互红线。

---

## 1. 背景与现状断层

截至 `v2.3.1`，扩展的两套核心资产相互割裂：
1. **资产未联动**：`v2.2.0` 在 `newgang:resumeHistory` 沉淀了严格结构化的 `boss-resume/v2` 简历库，`v2.3.1` 在 `job:<id>` 与本地金库沉淀了完整 JD 原文、划词批注和投递进度，但看岗、打招呼和备面时仍需人工来回切换比对。
2. **开场白停留在静态占位符**：`chat.js` 仅能将模板中的 `{公司}`、`{岗位}` 替换后填入输入框，正文里的项目亮点与匹配话术仍需每次手动改写；且 `chat.js` 目前仅提取会话头部的岗位名和公司名，尚未与 `job:<id>` 档案关联。
3. **本地 Agent 通道硬编码简历解析**：`native-host/host.mjs`（v2.0.1）只暴露 `parse` 专用于简历解析，缺少面向多任务的结构化推理协议；`background.js` 也未持久化上次选用的默认简历与偏好 Agent。

---

## 2. 产品定位与核心原则

**信息架构原则：看板为深度分析主工作台，BOSS 网页仅做轻量触发与填入。** 不向 BOSS 页面注入臃肿侧边栏，不干扰原始浏览与沟通节奏。

### 核心能力范围（In Scope）
1. **JD × 简历匹配诊断**：在看板一键对比选定简历与当前岗位 JD，产出可核验的定性匹配档位（强匹配 / 可冲刺 / 谨慎投递）、核心匹配证据、能力缺口与应对、风险提示；在 BOSS 职位详情追踪条仅展示轻量入口或结论徽标。
2. **千岗千面定制开场白**：在 `/web/geek/chat` 现有「新岗 · 招呼」栏新增「AI 定制」按钮（同时支持在看板预生成并缓存），基于当前岗位 JD（或兜底岗位/公司名）与选定简历生成 2–3 条差异化开场白，点击后安全填入输入框，由用户核对并手动发送。
3. **单岗面试准备提纲**：在看板一键生成针对该岗位 JD 与个人简历的高频深挖题、短板防守口径与反问清单；独立存放在岗位 AI 区块，不覆盖用户手写 `job.memo`，提供显式「追加到面试笔记」按钮，并自动沉淀到单岗 Markdown 档案。
4. **无 CLI 手动模式等价兜底**：延续 `v2.2.0` 范式，未安装任何 CLI Agent（`agy`/`claude`/`codex`/`opencode`/`gemini`）时，三项能力均支持「一键复制完整提示词 → 粘贴外部模型返回的 JSON」经同一校验器入库；定制开场白额外支持直接粘贴纯文本草稿。

### 明确 Non-Goals（本版本坚决不做）
- **禁止自动化操作**：不自动发送消息、不派发回车键事件、不批量一键打招呼、不自动投递或提交表单。
- **不做泛化多轮聊天窗**：每项能力均为单次触发、严格 JSON Schema 约束、可持久化复用的结构化产出。
- **不做列表页静默批量分析**：绝不在搜索/推荐页自动对曝光卡片排队跑 AI（防偷跑额度与页面噪音）。
- **不做黑盒百分制排序**：不输出伪精确 `0–100` 匹配分，不覆盖用户既有的筛选规则与漏斗排序。
- **不改写简历原件**：只读消费 `newgang:resumeHistory`，不自动修改简历内容或导出重排 PDF。

---

## 3. 核心用户旅程与状态流转

### 3.1 路径 A：JD 匹配诊断（职位页轻入口 → 看板主视图）
1. **职位详情页（`records.js`）**：顶部追踪条新增单个胶囊按钮：
   - 未有诊断：显示「AI 诊断」；点击后先经统一的后台岗位写入通道确保当前页面元数据与 `jdText` 保存为 `job:<id>`，再调用 `openDashboard(jobId, 'ai-match')` 跳转到组合路由 `#job=<encodedJobId>&panel=ai-match`（同步更新 `background.js` `openDashboard` 保留 `jobId` 与 `panel` 组合参数，及 `dashboard.js` `parseHashRoute()` 解析 `#job=<id>`、`#job=<id>&panel=<section>` 与 `#vault`，向后兼容既有链接）。
   - 已有未过期诊断：显示简洁档位徽标（`强匹配` / `可冲刺` / `谨慎`；无简历纯 JD 模式显示 `仅JD拆解`），点击直达看板查看明细；若过期则附轻提示点。
2. **看板主视图（`dashboard.html` / `dashboard.js`）**：在岗位详情页「基本信息」与「面试与笔试笔记」之间新增可折叠的 **「AI 岗位助手」** 区域，顶部为共用选择栏（当前所用简历 + 偏好 Agent + 手动模式切换），下方为三枚纯按钮切换页签：**匹配诊断 / 定制开场白 / 面试提纲**。
3. **诊断卡片结构**：
   - 结论档位徽标 + 一句话判断摘要；
   - **核心匹配证据**（3–5 条）：左侧 JD 诉求 ↔ 右侧对应简历经历事实；
   - **关键缺口与应对**（1–3 条）：指出缺口并给出沟通或面试弥补建议；
   - **风险与关注点**（0–4 条）：结合 JD 原文、薪资/地点与用户已有划词批注。

### 3.2 路径 B：千岗千面开场白（沟通页即点即填 + 看板复用）
1. **触发入口（`chat.js`）**：在 `/web/geek/chat*` 现有「新岗 · 招呼」条末尾新增「AI 定制」胶囊按钮；点击在招呼条上方展开锚定浮层（支持 `Esc` 或点击外部关闭，零 `<select>`）。
2. **岗位上下文 4 级确定性匹配**：
   1. **精确 `jobId` 匹配**：若当前会话头部存在可解析的 `/job_detail/<id>.html` 链接或 `jobId` 属性且命中 `job:<id>`，直接绑定；
   2. **已知 `jobId` 未保存时的冲突防误绑**：若会话头部已提取到明确 `jobId`，但本地 `job:*` 中不存在该 ID，**绝不静默按 `company + title` 自动绑定另一条不同 ID 的已存岗位**；若存在同公司同岗位名的候选记录，仅以候选列表呈现并提示「当前会话岗位 ID 未保存，请手动确认是否复用以下已存岗位，或按未关联 JD 生成」；
   3. **无 `jobId` 时的规范化 `company + title` 匹配与手动关联**：仅当会话头部无法提取 `jobId` 时，才允许对唯一命中的规范化 `company + title` 自动绑定；多条命中或未命中时支持手动从近期已存岗位中选择绑定；
   4. **轻量降级生成**：仍无已存 JD 时，明确标注「未关联完整 JD · 仅按当前公司/岗位名与简历生成」，用户仍可生成或直接切回原有静态模板。
3. **缓存复用与安全填入**：
   - 若绑定岗位已有未过期 `job.ai.greetings`，浮层秒开展示 2–3 条差异化草稿（如「项目对标」「简洁约聊」「直击痛点」），零等待；
   - 点击「填入输入框」前校验两项防线：① **会话指纹一致性**（`conversationKey` 未切换，防跨会话串写）；② **草稿保护**（输入框已有用户手打内容时，内联提示「覆盖填入 / 末尾追加 / 取消」，填入后提供单次「撤销」）；
   - 沿用 `chat.js` 的 `fillInput()` 仅写入编辑器并派发 `input` 事件，状态提示固定为「已填入，请核对后手动发送」。

### 3.3 路径 C：单岗面试准备提纲（看板深度沉淀）
1. 在看板「面试提纲」页签一键生成（任意含 JD 的岗位均可触发，无简历时仅提供受限的「纯 JD 考察拆解」并显式标注未结合简历）。
2. 卡片结构分四块：① **岗位核心考察维度**（3–5 项）；② **简历深挖题与答题抓手**（4–6 题，每题锚定具体工作/项目经历与回答切入点）；③ **短板追问与防守口径**（2–3 项）；④ **建议反问清单**（3–5 题）。
3. **非破坏性沉淀**：结果保存在 `job.ai.interview`，**绝不覆写用户手写 `job.memo`**；点击「追加到面试笔记」时，在 `job.memo` 末尾以清晰二级标题追加结构化 Markdown 并保存，同时在单岗 `.md` 导出时自动包含独立章节。

---

## 4. 数据契约与金库兼容性

### 4.1 保持 `BACKUP_SCHEMA_VERSION = 3`（向后兼容扩展）
不升级备份主版本号，继续沿用 `schemaVersion: 3`，以可选字段扩展 `job:<id>` 与配置白名单：
- **向下兼容**：`parseBackupPayload` 仍兼容 `v1 / v2 / v3` 历史快照；旧快照缺少 `job.ai` 或 `copilotSettings` 时按缺省值处理，零迁移成本、零报错。
- **体积控制（UTF-8 总字节预算 + 确定性裁剪）**：每岗仅保留最新 1 份结构化 AI 产出（不存多版 AI 生成历史）；除单字段字符上限外，在 `validateCopilotOutput` 与 `normalizeJobRecord` 强制校验三项产出的 **UTF-8 序列化总字节预算 `MAX_JOB_AI_BYTES = 12 * 1024`**（单项软上限：`match <= 4 KB`、`greetings <= 3 KB`、`interview <= 5 KB`，按中文 3 字节/字核算字段上限）。若超出预算，执行确定性溢出裁剪（优先裁剪超限子项的列表尾部非核心条目，再按比例截断最长说明文本并补 `…`，保留必填键与合法 JSON 结构），确保不会挤压 `chrome.storage.local` 配额与金库传输。

### 4.2 新增数据结构与任务键映射

#### 统一任务键映射（避免单复数不一致）
全链路共用常量 `TASK_TO_AI_KEY = { match: 'match', greeting: 'greetings', interview: 'interview' }`：任务请求 `task` 为 `'match' | 'greeting' | 'interview'`，写入/读取/合并 `job:<id>.ai` 时统一经 `TASK_TO_AI_KEY[task]` 定位到 `ai.match`、`ai.greetings`、`ai.interview`。

#### A. 岗位扩展字段 `job:<id>.ai`（由 `core.js` `normalizeJobRecord` 显式规范化）
支持两种明确模式：`mode: 'resume_jd'`（结合个人简历）与 `mode: 'jd_only'`（仅分析 JD，仅适用于 `match` 与 `interview`；`greeting` 必须依赖简历，无简历时不进入 `jd_only` 模式）：
```json
{
  "match": {
    "mode": "resume_jd | jd_only",
    "verdict": "strong | stretch | caution | jd_only",
    "summary": "string (<= 160 chars)",
    "coreRequirements": ["string (<= 80, jd_only 模式必填，最多 5 条)"],
    "highlights": [{ "requirement": "string (<= 60)", "evidence": "string (<= 100)" }],
    "gaps": [{ "gap": "string (<= 60)", "mitigation": "string (<= 100)" }],
    "risks": ["string (<= 80, 最多 4 条)"],
    "resumeId": "string (jd_only 时固定为空字符串)",
    "resumeFileName": "string (jd_only 时固定为空字符串)",
    "resumeUpdatedAt": 1735400000000,
    "jdFingerprint": "string",
    "generatedAt": 1735400100000,
    "agentLabel": "string"
  },
  "greetings": {
    "mode": "resume_jd",
    "drafts": [{ "style": "project_fit | concise | pain_point", "label": "string (<= 16)", "text": "string (<= 220)" }],
    "hasFullJd": true,
    "resumeId": "string",
    "resumeFileName": "string",
    "resumeUpdatedAt": 1735400000000,
    "jdFingerprint": "string",
    "generatedAt": 1735400200000,
    "agentLabel": "string"
  },
  "interview": {
    "mode": "resume_jd | jd_only",
    "focusAreas": ["string (<= 60, 最多 4 条)"],
    "deepDiveQuestions": [{ "question": "string (<= 90)", "resumeAnchor": "string (<= 60, jd_only 固定为空字符串)", "angle": "string (<= 120)" }],
    "weaknessDefenses": [{ "point": "string (<= 60)", "defense": "string (<= 120)" }],
    "reverseQuestions": ["string (<= 80, 最多 4 条)"],
    "resumeId": "string (jd_only 时固定为空字符串)",
    "resumeFileName": "string (jd_only 时固定为空字符串)",
    "resumeUpdatedAt": 1735400000000,
    "jdFingerprint": "string",
    "generatedAt": 1735400300000,
    "agentLabel": "string"
  }
}
```
注：三个子项各自允许为 `null`，全部为空时省略 `ai` 键；`highlights` 最多 4 条、`gaps` 最多 3 条、`drafts` 最多 3 条、`deepDiveQuestions` 最多 5 条、`weaknessDefenses` 最多 3 条。`jd_only` 模式下走独立 Schema 校验：`resumeId` / `resumeFileName` 必须为空字符串、`resumeUpdatedAt` 必须为 `0`、`match` 禁止输出 `highlights` / `gaps`（仅输出 `verdict: 'jd_only'`、`summary`、`coreRequirements`、`risks`）、`interview` 禁止编造 `resumeAnchor` 与简历短板（`resumeAnchor` 为空、`weaknessDefenses` 为空数组，仅输出 JD 考察维度、通用能力追问与反问清单）。

#### B. 新增配置键 `copilotSettings`（纳入配置白名单与金库快照）
```json
{
  "defaultResumeId": "string (缺省回退至 newgang:resumeHistory 中 updatedAt 最新项)",
  "preferredAgent": "string ('agy' | 'claude' | 'codex' | 'opencode' | 'gemini' | '')"
}
```
- `hasUserData()` 将非默认 `copilotSettings` 及含 `ai` 产出的岗位计入用户数据。
- **冲突合并规则（`mergeBackupPayloads`）**：
  - 同 ID 岗位主体字段仍按 `updatedAt` 择新，`annotations` / `stageHistory` 继续做并集；
  - **`job.ai.match`、`job.ai.greetings`、`job.ai.interview` 按子项独立按 `generatedAt` 择新**，确保一端生成了诊断、另一端生成了面试提纲时合并双全不互覆；
  - `copilotSettings` 按较新快照优先，若 `defaultResumeId` 不在合并后的简历历史中则清空回退。

### 4.3 过期检测指纹（`computeJdFingerprint`）
- 纯同步确定性哈希（规范化 `title + company + salary + area + jdText` 的 FNV-1a 32-bit 十六进制字符串 + 长度），零异步依赖。
- 渲染任一 AI 产出时实时比对：
  - `output.jdFingerprint !== computeJdFingerprint(job)` → 展示「JD 已更新 · 结果可能过期」；
  - 当 `output.mode === 'jd_only'` 且当前 `newgang:resumeHistory` 已有可用简历 → 展示「已导入个人简历 · 可升级为个性化分析」；
  - 当 `output.mode === 'resume_jd'` 且对应 `resumeId` 已被删除、当前简历 `updatedAt !== output.resumeUpdatedAt` 或用户切换了另一份简历 → 展示「简历已变动 · 结果可能过期」。
- 过期仅提示并提供「重新生成」按钮，**绝不静默自动重跑，也不自动清空旧结果**。

### 4.4 本地金库与可读 Markdown 同步
- 写入 `job:<id>.ai` 或 `copilotSettings` 自动触发 `background.js` 现有 1 秒防抖落盘，进入 `.newgang-vault/latest.json` 与滚动日快照。
- `core.js` `renderJobMarkdown(record)` 扩展规则：
  - 当 `job.ai?.match` 非空时，在 `## 面试与笔试笔记` 之后输出 `## AI 匹配诊断` 只读章节；
  - 当 `job.ai?.interview` 非空时，输出 `## AI 面试准备提纲` 只读章节；
  - 无对应 AI 产出时不输出空标题，确保既有岗位 `.md` 零噪声。
- `投递汇总.md` 与 `投递汇总.csv` 保持现有列结构稳定（避免破坏用户既有表格习惯），仅在看板侧边列表展示轻量匹配档位标签。

---

## 5. Native Host 协议与后台编排架构

### 5.1 共享契约模块 `copilot-schema.js`（Single Source of Truth）
新建零依赖双兼容模块 `copilot-schema.js`（同时挂到 `globalThis.JobCopilotSchema` 并支持 `module.exports`）：扩展侧 `background.js` 通过既有 classic Service Worker `importScripts('core.js', 'vault.js', 'copilot-schema.js')` 加载、`dashboard.html` 通过 `<script src="copilot-schema.js">` 加载，Node ESM 侧 `native-host/host.mjs` 与 `tests/copilot-check.mjs` 直接 `import` 同一份文件，避免任何逻辑双写：
1. **`serializeResumeForCopilot(record, task)`**：先对 `record.data` 做 v1/v2 归一化，剔除 `warnings`/`syncedCardKeys` 等运行态字段，按任务裁剪空值并限制总字符预算（≤ 6,000 字符），保留 `works`、`projects`、`skills`、`advantage`、`educations`、`certificates` 的事实关联。
2. **`serializeJobForCopilot(job, options)`**：规范化提取 `title`、`company`、`salary`、`area`、`jdText`（超长截断至 6,000 字符并标注截断）及用户已有 `annotations`（供风险与关注点参考，绝不把 `memo` 中无关隐私无上限塞入）。
3. **`getCopilotJsonSchema(task, mode)`**：为 `(match, resume_jd)`、`(match, jd_only)`、`(greeting, resume_jd)`、`(interview, resume_jd)`、`(interview, jd_only)` 分别提供严格 JSON Schema（供 `agy` / `claude` / `codex` 原生 schema 约束及通用 Prompt 注入）。
4. **`buildCopilotPrompt(task, mode, context)` / `buildCopilotRepairPrompt(task, mode, context, rawOutput, errors)`**：内置反幻觉硬约束（`resume_jd` 模式不得编造简历中不存在的项目、数据、年限或学历；`jd_only` 模式严格禁止虚构候选人经历并要求相关简历字段留空；中文输出；严格 JSON；禁用 markdown 代码块外废话）。
5. **`validateCopilotOutput(task, mode, raw)` / `enforceJobAiByteBudget(ai)`**：严格校验字段类型、枚举、数组上限、字符串长度与 `MAX_JOB_AI_BYTES = 12 * 1024` UTF-8 总字节上限，返回 `{ ok, data, errors }`（轻微超长或总字节溢出执行确定性裁剪，字段缺失或结构非法时触发 repair 重试）。

### 5.2 Native Host 升级（`native-host/host.mjs` `v2.1.0`）
保持 `detect` / `parse` / `cancel` / `vault:*` 100% 向后兼容，对既有执行链做参数化重构并新增 `copilot:run`：
- **请求**：`{ type: 'copilot:run', requestId, task: 'match' | 'greeting' | 'interview', mode: 'resume_jd' | 'jd_only', agentId, resumeContext, jobContext, styleHint? }`
- **进度**：`{ type: 'copilot:progress', requestId, stage: 'starting' | 'running' | 'validating' | 'repairing', attempt, maxAttempts, elapsedMs, message }`
- **结果**：`{ type: 'copilot:result', requestId, ok, task, mode, data?, agentId, agentLabel, durationMs, code?, message? }`
- **参数化重构与安全边界**：
  - 将现有 `native-host/host.mjs` 中硬编码简历 Schema 的 `createTempSchemaFile()`、`buildCliInvocation(agent, prompt, timeoutMs)` 与 `parseResumeWithAgent(...)` 参数化：新增 `createTempSchemaFile(schemaJsonString)`、`buildCliInvocation(agent, prompt, timeoutMs, schemaJsonString = SCHEMA_JSON_STRING)` 与共享执行器 `runStructuredAgentTask({ agent, initialPrompt, schemaJsonString, validateOutput, buildRepair, maxAttempts, timeoutMs, signal, onProgress })`；`parseResumeWithAgent` 保留全部既有简历默认参数（`SCHEMA_JSON_STRING`、`extractAndValidateResumeJson`、`buildRepairPrompt`），`copilot:run` 传入来自 `copilot-schema.js` 的按 `(task, mode)` 选择的 Schema、校验器与修复提示词构造器；
  - `host.mjs` 白名单校验 `task` 与 `mode` 枚举（禁止 `greeting + jd_only`），直接调用共享 `copilot-schema.js` 在宿主内组装 Prompt 与 Schema，**不接受外部任意自由 Prompt 透传**；
  - 完整复用 5 家 CLI 适配器（`claude` 禁用工具、`codex` 只读沙箱、`opencode` ACP 拒绝全部工具权限请求）、多形态 JSON 抽取器、最多 2 次 repair 重试（单次超时 90s，总计最多 3 次尝试）、致命错误立即终止、`cancel` 调用 `killChildTree` 回收子进程树；
  - 若扩展端检测到宿主版本 `< 2.1.0`（旧桥接），返回明确错误码 `host_outdated` 并提示在扩展根目录重新运行一次 `node native-host/install.mjs <扩展ID>`。

### 5.3 后台编排、统一岗位写入队列与权限隔离（`background.js`）
- **最小权限边界（保留既有合法内容脚本白名单）**：
  - `vault:*` 写操作、简历桥接 Port 与 `resume:history:*` 仍严格仅允许可信扩展页面（`isTrustedExtensionPageSender` / 无 `sender.tab`）；
  - **显式保留既有已校验的内容脚本消息例外**：`vault:getStatus`、`resume:openSidePanel`（顶层 BOSS 简历页 tab）、`resume:syncSidePanel`（同上）与 `openDashboard`（同步升级支持 `panel` 参数）；
  - 新增 `copilot:*` 与统一岗位写入通道：
    - `job:mutate` / `job:delete`（全项目统一单岗位串行写入入口，见下方防丢改设计，允许可信扩展页及经校验的 BOSS 职位页 `records.js` 调用，校验 `isVaultReady` 门禁）；
    - `copilot:detectAgents`：看板与 `chat.js` 可调用，返回已检测 CLI 列表、宿主版本与 `copilotSettings.preferredAgent`；
    - `copilot:getChatContext`：供 `chat.js` 传入 `{ jobId?, company, title }`，由后台完成 4 级岗位匹配（含已知 `jobId` 未保存时的防误绑规则），仅返回匹配摘要（`matchedJob`、候选岗位列表、已有未过期 `greetings`、脱敏后的简历选项列表 `{ id, fileName, updatedAt }` 与默认简历 ID），**不向内容脚本暴露全量简历正文**；
    - `copilot:run`：接受 `{ task, mode?, jobId?, adhocContext?, resumeId?, agentId?, styleHint?, requestKey }`；校验 `isVaultReady` 门禁后，由后台直接从 `chrome.storage.local` 读取 `job:<id>` 与选定简历构造结构化上下文并调起 Native Host；
    - `copilot:cancel`：按 `requestId` 或 `requestKey` 中止对应任务；
    - `copilot:getActive`：供看板切岗或重开页面时恢复运行中任务状态。
- **全链路单岗位串行写回与并发防丢改**：
  - **解决整条覆盖竞态**：当前 `dashboard.js`（`saveJobRecord` / `removeJobRecord`）与 `records.js`（`changeRecord`）均直接对 `chrome.storage.local` 做整条读写，仅串行化 AI 写入无法避免并发覆盖或误复活已删岗位。因此由 `background.js` 维护 **按 `jobId` 分片的单岗位串行队列 `queueJobMutation(jobId, fn)`**，统一接管所有 `job:<id>` 变更（看板字段/笔记/批注保存、职位页阶段/批注更新、岗位删除、以及 `copilot:run` 的 `ai[TASK_TO_AI_KEY[task]]` 局部合入）；
  - **删除优先与防复活**：若岗位在 AI 推理期间已被 `job:delete` 删除，后台任务完成落库时读取 `job:<id>` 为空，立即放弃写回（不复活已删岗位）；删除岗位时同时取消该 `jobId` 下所有进行中的看板 `copilot:run` 任务；
  - **任务池隔离**：看板任务按 `dashboard:<jobId>:<task>` 隔离，聊天页任务按 `chat:<tabId>:<conversationKey>` 隔离；全局默认最多 2 路并发 CLI 任务；同 `scopeKey` 重复触发自动取消前序任务；
  - 聊天页任务若关联了已存 `job:<id>` 则通过 `queueJobMutation` 写入 `job.ai.greetings`；返回给 `chat.js` 时附带原始 `conversationKey`，若页面已切会话则仅保留后台缓存、绝不写入新会话 DOM。

---

## 6. 关键边界与失效态设计

| 边界场景 | 明确处理策略 |
| --- | --- |
| **尚未导入任何简历** | 看板与沟通页明确提示「尚无可用简历档案」，提供直达按钮打开 BOSS 在线简历页（`/web/geek/resume`）导入 PDF；匹配诊断与面试提纲允许走独立 `mode: 'jd_only'` Schema 运行（不要求简历证据/锚点，明确标示「未结合简历」，后续导入简历即提示升级）；沟通页定制招呼依赖简历，无简历时不启用 `jd_only`，提示导入并保留静态模板立即可用。 |
| **多份简历并存或原简历被删** | 顶部显式展示当前所用简历名与更新时间，一键切换并记住 `defaultResumeId`；若原简历已删除，自动回退至最新一份并标示「原简历已移除，已切换为……」。 |
| **未装任何 CLI Agent / 桥接版本偏旧** | 检测到无可用 Agent 时直接突出「手动模式（复制提示词 / 粘贴 JSON）」，不阻断使用；桥接版本 `< 2.1.0` 时明确提示重跑一次 `install.mjs`，同时允许先用手动模式。 |
| **Agent 慢、超额、未登录或用户取消** | 实时显示阶段与已用秒数 + 「停止」按钮；`quota_exceeded` / `auth_required` / `timeout` / `binary_missing` 立即停止并给出对应引导（切换 Agent / 终端登录 / 转手动模式）；失败时绝不清空既有结果或聊天输入框草稿。 |
| **生成中途切岗位 / 切会话 / 关标签页** | 看板任务后台跑完按原 `jobId` 局部合并写回 `job.ai[task]`，不覆盖用户正在编辑的 `memo`；聊天页切会话后丢弃 DOM 填入权限，杜绝跨会话串写。 |
| **金库未就绪（Binding-First Gate）** | 沿用 `v2.3.1` 门禁：`!isVaultReady(meta)` 时 `records.js`、`chat.js` 与看板 AI 入口统一锁定。 |

---

## 7. 模块改动规划与实施分期

### 涉及文件清单
| 文件 | 改动摘要 |
| --- | --- |
| `copilot-schema.js`（新增） | 双兼容共享模块（`globalThis.JobCopilotSchema` + CJS/ESM 互操作）：`TASK_TO_AI_KEY`、按 `(task, mode)` 分离的 Schema、紧凑简历/JD 序列化、`computeJdFingerprint`、Prompt/Repair Prompt 生成、严格校验与 `MAX_JOB_AI_BYTES` UTF-8 字节预算裁剪。 |
| `core.js` | 扩展 `normalizeJobRecord` 支持 `ai`（含 `mode` 与字节预算裁剪）；扩展配置白名单支持 `copilotSettings`；更新 `mergeBackupPayloads` 按 `ai.{match, greetings, interview}` 独立择新；更新 `renderJobMarkdown` 条件输出诊断与面试提纲章节。 |
| `native-host/host.mjs` | 升级 `HOST_VERSION = '2.1.0'`，参数化 `createTempSchemaFile`、`buildCliInvocation` 与 `runStructuredAgentTask`（保留 `parseResumeWithAgent` 简历默认行为），新增 `copilot:run` 处理器。 |
| `background.js` | 新增按 `jobId` 串行的统一岗位写入通道（`job:mutate` / `job:delete`，防止并发覆写与复活已删岗位）、`copilot:*` 消息路由、聊天页 4 级匹配与组合哈希路由 `openDashboard(jobId, panel)`，保留现有 `resume:openSidePanel` / `resume:syncSidePanel` / `vault:getStatus` 内容脚本白名单。 |
| `dashboard.html` / `dashboard.js` / `dashboard.css` | 岗位详情新增可折叠「AI 岗位助手」卡片（简历/Agent 迷你栏 + 三页签 + 手动模式 + 过期徽标 + 「追加到面试笔记」）；改造 `saveJobRecord` / `removeJobRecord` 走 `job:mutate` / `job:delete`，升级 `parseHashRoute()` 支持 `#job=<id>&panel=<section>`；零原生 `<select>`、零 `innerHTML`。 |
| `records.js` | 改造 `changeRecord` 走 `job:mutate` / `job:delete` 统一写入通道；职位详情追踪条新增轻量「AI 诊断 / 档位徽标」胶囊按钮，点击自动保存岗位并跳转 `#job=<id>&panel=ai-match`。 |
| `chat.js` | 招呼栏新增「AI 定制」按钮与锚定浮层（4 级关联提示、草稿列表、非空输入框保护、单次撤销、严禁自动发送）。 |
| `tests/check.js` + `tests/copilot-check.mjs`（新增） | 纳入新模块语法/DOM/红线校验，新增离线契约测试覆盖 Schema、指纹过期、金库合并、Host 任务白名单、并发隔离与零自动发送静态检查。 |

### 推荐实施节奏（单一特性分支 `feat/jd-resume-copilot`）
- **阶段 1（契约与数据层）**：`copilot-schema.js` + `core.js`（`ai` 规范化、独立合并、Markdown 导出、指纹）+ 离线单测。
- **阶段 2（引擎与后台）**：`native-host/host.mjs` v2.1.0（`copilot:run`）+ `background.js`（任务路由、局部安全落库、聊天上下文匹配）+ 离线集成测试。
- **阶段 3（看板主工作台）**：`dashboard.html` / `dashboard.js` / `dashboard.css` 实现三页签 AI 助手、手动 Prompt/JSON 模式与「追加到面试笔记」。
- **阶段 4（BOSS 页面轻入口 & 实机验收）**：`records.js` 诊断轻入口 + `chat.js` AI 定制浮层 + 全量回归与 Chrome/Edge 实机验证。

---

## 8. 验收清单与回归红线

### 自动化验收（`node tests/check.js`）
1. **Schema 与容错**：`(task, mode)` 五类合法 JSON 全字段通过；`jd_only` 校验禁止编造简历字段与 `greeting + jd_only`；超长文本与三项合计超过 `MAX_JOB_AI_BYTES = 12 * 1024` UTF-8 字节时触发确定性裁剪；非法枚举/缺必填项触发错误并可被 repair 流程修复；无 CLI 手动 JSON 与纯文本开场白解析正常。
2. **数据与金库兼容**：`v2` / `v3` 旧快照无损读取；双端分别生成 `match` 与 `interview` 后 `mergeBackupPayloads` 两者均保留；`renderJobMarkdown` 仅在有 AI 产出时追加对应章节。
3. **过期、路由与防串写**：改 JD、改/删简历或从 `jd_only` 首次导入简历后判定过期；经 `job:mutate` / `job:delete` 并发执行编辑、删除与 AI 回写时不丢失 `memo` / `annotations` 且不复活已删岗位；`#job=<id>&panel=ai-match` 与既有 `#job=<id>` / `#vault` 路由往返正确；`chat.js` 已知未存 `jobId` 不静默误绑同公司同名岗位，且静态检查禁止 `.click()` / `.submit()` / `KeyboardEvent('Enter')` 与 `innerHTML`。
4. **安全边界**：`host.mjs` 拒绝白名单外的 `task`/`mode`；`background.js` 保留 `resume:openSidePanel` / `resume:syncSidePanel` / `vault:getStatus` 内容脚本例外，同时拒绝内容脚本调用 `vault:write*`、`resume:history:*` 与任意自由 Prompt 透传。

### 实机必验项（Chrome / Edge）
1. **端到端闭环**：对同一真实岗位依次完成「职位页点 AI 诊断 → 看板生成诊断 → 看板/聊天页生成定制开场白并填入输入框（核对无自动发送）→ 看板生成面试提纲并追加到笔记」，验证本地金库 `.newgang-vault/latest.json` 与单岗 `.md` 自动落盘完整。
2. **异常与降级**：无简历、无 CLI 手动模式、聊天页未保存 JD、输入框已有手打草稿、生成中途切换岗位/会话、点击停止中止子进程（无残留进程）六类场景全部符合预期。
3. **零回归**：`v2.3.1` 两步门禁、自动落盘与恢复/撤销、筛岗/拉黑/批注、静态招呼模板、以及 `v2.2.0` 简历解析与填入行为无退化。
