(() => {
  'use strict';

  const origin = 'https://www.zhipin.com';
  const searchPaths = new Set(['/web/geek/jobs', '/web/geek/job']);
  const fields = [
    ['query'],
    ['city', '城市', {
      '101010100': '北京', '101020100': '上海', '101030100': '天津',
      '101040100': '重庆', '101190100': '南京', '101190400': '苏州',
      '101200100': '武汉', '101210100': '杭州', '101250100': '长沙',
      '101280100': '广州', '101280600': '深圳', '101270100': '成都',
      '101110100': '西安', '100010000': '全国', '101050100': '哈尔滨',
      '101060100': '长春', '101070100': '沈阳', '101070200': '大连',
      '101090100': '石家庄', '101100100': '太原', '101120100': '济南',
      '101120200': '青岛', '101180100': '郑州', '101190200': '无锡',
      '101210400': '宁波', '101220100': '合肥', '101230100': '福州',
      '101230200': '厦门', '101240100': '南昌', '101281600': '东莞',
      '101280800': '佛山', '101280700': '珠海', '101290100': '昆明',
      '101300100': '南宁', '101310100': '海口',
    }],
    ['multiBusinessDistrict', '商圈'],
    ['areaBusiness', '商圈'],
    ['multiSubway', '地铁'],
    ['jobType', '求职类型', { '1901': '全职', '1902': '实习', '1903': '兼职' }],
    ['experience', '经验', {
      '101': '不限', '102': '应届生', '103': '1 年以内', '104': '1–3 年',
      '105': '3–5 年', '106': '5–10 年', '107': '10 年以上', '108': '在校生',
    }],
    ['degree', '学历', { '202': '大专', '203': '本科', '204': '硕士', '205': '博士', '206': '高中', '208': '中专/中技', '209': '初中及以下' }],
    ['salary', '薪资', {
      '402': '3K 以下', '403': '3–5K', '404': '5–10K',
      '405': '10–20K', '406': '20–50K', '407': '50K 以上',
    }],
    ['stage', '融资阶段', {
      '801': '未融资', '802': '天使轮', '803': 'A 轮', '804': 'B 轮',
      '805': 'C 轮', '806': 'D 轮及以上', '807': '已上市', '808': '不需要融资',
    }],
    ['scale', '规模', {
      '301': '0–20 人', '302': '20–99 人', '303': '100–499 人',
      '304': '500–999 人', '305': '1000–9999 人', '306': '10000 人以上',
    }],
    ['industry', '行业'],
    ['position', '职位类型'],
  ];

  function jobId(href) {
    if (typeof href !== 'string') return null;
    let url;
    try {
      url = new URL(href, origin);
    } catch {
      return null;
    }
    if (url.origin !== origin) return null;
    return /^\/job_detail\/([A-Za-z0-9_-]+)\.html$/.exec(url.pathname)?.[1] ?? null;
  }

  function parseTerms(text) {
    if (typeof text !== 'string' || !text) return [];
    const terms = [];
    const seen = new Set();
    for (const raw of text.split(/[,，、;；\r\n]+/)) {
      const term = raw.trim();
      if (!term) continue;
      const key = term.toLowerCase();
      if (seen.has(key)) continue;
      seen.add(key);
      terms.push(term);
    }
    return terms;
  }

  function parseBossUrl(input) {
    try {
      const url = new URL(input);
      return url.origin === origin ? url : null;
    } catch {
      return null;
    }
  }

  function pagePath(url) {
    return url.pathname.replace(/\/$/, '');
  }

  function pageKind(url) {
    const source = parseBossUrl(url);
    if (!source) return 'other';
    const path = pagePath(source);
    if (searchPaths.has(path)) return 'search';
    if (path === '/web/geek/chat' || path.startsWith('/web/geek/chat/')) return 'chat';
    return path === '/web/geek/job-recommend' ? 'recommend' : 'boss';
  }

  function normalizedSearch(input) {
    const source = parseBossUrl(input);
    if (!source) return null;
    const path = pagePath(source);
    if (!searchPaths.has(path)) return null;

    const url = new URL(path, origin);
    let substantive = false;
    for (const [key] of fields) {
      for (const raw of source.searchParams.getAll(key)) {
        const value = key === 'query' ? raw.trim() : raw;
        if (!value) continue;
        if (key !== 'query' && (!/^[A-Za-z0-9,:_-]+$/.test(value) || /(^,|,,|,$)/.test(value))) return null;
        url.searchParams.append(key, value);
        substantive = true;
      }
    }
    return substantive ? url : null;
  }

  function searchUrl(url) {
    return normalizedSearch(url)?.href ?? null;
  }

  function summary(url) {
    const search = normalizedSearch(url);
    if (!search) return '';

    const parts = [];
    for (const [key, label, names] of fields) {
      for (const value of search.searchParams.getAll(key)) {
        const text = names ? value.split(',').map(code => Object.hasOwn(names, code) ? names[code] : code).join('、') : value;
        parts.push(label ? `${label}：${text}` : text);
      }
    }
    return parts.join(' · ');
  }

  function excluded(text, exclude) {
    if (typeof text !== 'string') return false;
    const terms = parseTerms(exclude);
    if (!terms.length) return false;
    const haystack = text.toLowerCase();
    return terms.some(term => haystack.includes(term.toLowerCase()));
  }

  function areaMatchesTerm(areaText, term) {
    if (typeof areaText !== 'string' || typeof term !== 'string') return false;
    const haystack = areaText.trim().toLowerCase();
    const needle = term.trim().toLowerCase();
    if (!haystack || !needle) return false;
    if (haystack.includes(needle)) return true;

    let base;
    if (needle.endsWith('新区') && needle.length >= 4) {
      base = needle.slice(0, -2);
    } else if (/[区县市]$/.test(needle) && needle.length >= 3) {
      base = needle.slice(0, -1);
    }
    return base ? haystack.split(/[·・\s\-/|]+/).some(segment => segment.startsWith(base)) : false;
  }

  function areaFiltered(areaText, includeAreas, excludeAreas) {
    const includeTerms = parseTerms(includeAreas);
    const excludeTerms = parseTerms(excludeAreas);
    if (!includeTerms.length && !excludeTerms.length) return false;
    if (typeof areaText !== 'string' || !areaText.trim()) return false;
    if (excludeTerms.some(term => areaMatchesTerm(areaText, term))) return true;
    return includeTerms.length > 0 && !includeTerms.some(term => areaMatchesTerm(areaText, term));
  }

  function presetKey(url, includeAreas, excludeAreas) {
    const canonical = searchUrl(url);
    if (!canonical) return null;
    const inc = parseTerms(includeAreas).map(term => term.toLowerCase()).sort().join(',');
    const exc = parseTerms(excludeAreas).map(term => term.toLowerCase()).sort().join(',');
    return `${canonical}||${inc}||${exc}`;
  }

  function presetSummary(url, includeAreas, excludeAreas) {
    const parts = [];
    const search = summary(url);
    const includeTerms = parseTerms(includeAreas);
    const excludeTerms = parseTerms(excludeAreas);
    if (search) parts.push(search);
    if (includeTerms.length) parts.push(`只看区域：${includeTerms.join('、')}`);
    if (excludeTerms.length) parts.push(`排除区域：${excludeTerms.join('、')}`);
    return parts.join(' · ');
  }

  const EXPERIENCE_OPTIONS = ['经验不限', '在校/应届', '1年以内', '1-3年', '3-5年', '5-10年', '10年以上'];
  const DEGREE_OPTIONS = ['学历不限', '大专', '本科', '硕士', '博士'];
  const ACTIVITY_OPTIONS = ['不限', '今日内', '3日内', '本周内', '本月内'];
  const DEFAULT_HIGHLIGHT_RULES = {
    positive: '核心业务, 0-1, 弹性, 双休, 六险一金, 年终奖',
    negative: '外包, 驻场, 出差, 大小周, 单休, 销售, 电销',
  };
  const DEFAULT_GREETING_TEMPLATES = [
    {
      id: 'tpl-general',
      name: '通用简洁版',
      text: '您好！看到{公司}在招{岗位}，非常感兴趣。我有 [X年] 相关经验，曾主导 [核心项目/方向]，与岗位要求较匹配，方便发一份简历进一步沟通吗？',
    },
    {
      id: 'tpl-project',
      name: '项目亮点版',
      text: '您好！很关注{公司}的{岗位}。此前负责过 [代表项目]，取得了 [关键成果]，熟悉 [核心技能/领域]，目前 [在职看机会/随时到岗]，期待有机会交流！',
    },
  ];

  function parseActivityRank(text) {
    if (typeof text !== 'string') return null;
    const activity = text.trim();
    if (/在线|刚刚活跃/.test(activity)) return 0;
    if (/今日活跃|今天活跃/.test(activity)) return 1;
    if (/昨日活跃|昨天活跃|2日内活跃|3日内活跃|近3日活跃/.test(activity)) return 2;
    if (/本周活跃|近一周活跃|7日内活跃/.test(activity)) return 3;
    if (/本月活跃|近一月活跃|近1月活跃|30日内活跃/.test(activity)) return 4;
    if (/半年前活跃|近半年活跃|半年内活跃|很久未活跃|\d+个?月(?:内|前)活跃/.test(activity)) return 5;
    return null;
  }

  function activityThresholdRank(option) {
    const rank = ACTIVITY_OPTIONS.indexOf(option);
    return rank > 0 ? rank : null;
  }

  function isLowActivity(text) {
    const rank = parseActivityRank(text);
    return rank !== null && rank >= 4;
  }

  function normalizeCompanyName(name) {
    return trimmedString(name).replace(/\s+/g, ' ');
  }

  function isCompanyBlocked(company, blockedCompanies) {
    const lower = normalizeCompanyName(company).toLowerCase();
    if (!lower || !Array.isArray(blockedCompanies)) return false;
    return blockedCompanies.some(item => normalizeCompanyName(item).toLowerCase() === lower);
  }

  function normalizeHighlightRules(raw) {
    if (raw == null) return { ...DEFAULT_HIGHLIGHT_RULES };
    return { positive: trimmedString(raw.positive), negative: trimmedString(raw.negative) };
  }

  function normalizeGreetingTemplates(raw) {
    if (raw == null) return DEFAULT_GREETING_TEMPLATES.map(item => ({ ...item }));
    if (!Array.isArray(raw)) return [];

    const templates = [];
    raw.forEach((item, index) => {
      if (!item || typeof item !== 'object') return;
      const text = trimmedString(item.text);
      if (!text) return;
      templates.push({
        id: trimmedString(item.id) || `tpl-${index}`,
        name: trimmedString(item.name) || `招呼模板 ${index + 1}`,
        text,
      });
    });
    return templates;
  }

  function renderGreetingTemplate(text, context = {}) {
    if (typeof text !== 'string') return '';
    const job = trimmedString(context?.job) || '该岗位';
    const company = trimmedString(context?.company) || '贵司';
    return text.replace(/\{岗位\}|\{公司\}/g, token => token === '{岗位}' ? job : company);
  }

  function emptyTabFilter(label = '') {
    return {
      label: typeof label === 'string' ? label : '',
      includeAreas: '',
      excludeAreas: '',
      minSalary: null,
      maxSalary: null,
      experiences: [],
      degrees: [],
      minActivity: '',
      includeKeywords: '',
    };
  }

  function trimmedString(value) {
    return typeof value === 'string' ? value.trim() : '';
  }

  const TASK_TO_AI_KEY = Object.freeze({ match: 'match', greeting: 'greetings', interview: 'interview' });
  const MAX_JOB_AI_BYTES = 12 * 1024;
  const COPILOT_SETTINGS_KEY = 'copilotSettings';
  const DEFAULT_COPILOT_SETTINGS = Object.freeze({ defaultResumeId: '', preferredAgent: '' });
  const COPILOT_AGENTS = ['', 'agy', 'claude', 'codex', 'opencode-cli', 'opencode-acp', 'opencode', 'gemini'];
  const AI_KEYS = Object.values(TASK_TO_AI_KEY);

  function normalizeCopilotSettings(value) {
    const preferredAgent = trimmedString(value?.preferredAgent);
    return {
      defaultResumeId: trimmedString(value?.defaultResumeId),
      preferredAgent: COPILOT_AGENTS.includes(preferredAgent) ? preferredAgent : '',
    };
  }

  function computeJdFingerprint(job) {
    const fields = [job?.title, job?.company, job?.salary, job?.area, job?.jdText].map(normalizeCompanyName);
    if (!fields.some(Boolean)) return '';
    const text = fields.join('\n');
    let hash = 0x811c9dc5;
    for (const char of text) {
      let point = char.codePointAt(0);
      // UTF-8 replaces any unpaired UTF-16 surrogate with U+FFFD.
      if (point >= 0xd800 && point <= 0xdfff) point = 0xfffd;
      if (point < 0x80) {
        hash = Math.imul(hash ^ point, 0x01000193);
        continue;
      }
      if (point < 0x800) {
        hash = Math.imul(hash ^ (0xc0 | (point >> 6)), 0x01000193);
      } else {
        if (point < 0x10000) {
          hash = Math.imul(hash ^ (0xe0 | (point >> 12)), 0x01000193);
        } else {
          hash = Math.imul(hash ^ (0xf0 | (point >> 18)), 0x01000193);
          hash = Math.imul(hash ^ (0x80 | ((point >> 12) & 0x3f)), 0x01000193);
        }
        hash = Math.imul(hash ^ (0x80 | ((point >> 6) & 0x3f)), 0x01000193);
      }
      hash = Math.imul(hash ^ (0x80 | (point & 0x3f)), 0x01000193);
    }
    return `fnv1a-${(hash >>> 0).toString(16).padStart(8, '0')}-${text.length}`;
  }

  function normalizeSalaryBound(value) {
    if (typeof value !== 'string' && typeof value !== 'number') return null;
    const amount = Number(value);
    return amount > 0 && amount <= 9999 ? amount : null;
  }

  function normalizeOptions(values, options) {
    return Array.isArray(values) ? options.filter(option => values.includes(option)) : [];
  }

  function normalizeTabFilter(raw, fallbackLabel = '') {
    let minSalary = normalizeSalaryBound(raw?.minSalary);
    let maxSalary = normalizeSalaryBound(raw?.maxSalary);
    if (minSalary !== null && maxSalary !== null && minSalary > maxSalary) {
      [minSalary, maxSalary] = [maxSalary, minSalary];
    }

    const minActivity = raw?.minActivity;
    return {
      label: typeof raw?.label === 'string' ? raw.label.trim() : trimmedString(fallbackLabel),
      includeAreas: trimmedString(raw?.includeAreas),
      excludeAreas: trimmedString(raw?.excludeAreas),
      minSalary,
      maxSalary,
      experiences: normalizeOptions(raw?.experiences, EXPERIENCE_OPTIONS),
      degrees: normalizeOptions(raw?.degrees, DEGREE_OPTIONS),
      minActivity: activityThresholdRank(minActivity) !== null ? minActivity : '',
      includeKeywords: trimmedString(raw?.includeKeywords),
    };
  }

  function hasTerms(text) {
    return typeof text === 'string' && /[^,，、;；\s]/.test(text);
  }

  function hasAreaFilter(cfg) {
    return hasTerms(cfg.includeAreas) || hasTerms(cfg.excludeAreas);
  }

  function hasSalaryFilter(cfg) {
    return cfg.minSalary !== null || cfg.maxSalary !== null;
  }

  function countActiveFilterDimensions(filterConfig) {
    const cfg = normalizeTabFilter(filterConfig);
    return Number(hasAreaFilter(cfg)) + Number(hasSalaryFilter(cfg))
      + Number(cfg.experiences.length > 0) + Number(cfg.degrees.length > 0)
      + Number(cfg.minActivity !== '') + Number(hasTerms(cfg.includeKeywords));
  }

  function hasActiveFilter(cfg) {
    return countActiveFilterDimensions(cfg) > 0;
  }

  function resolveTabFilter(tabFilters, tabKey, legacyIncludeAreas = '', legacyExcludeAreas = '') {
    let defaults = tabFilters?.global;
    if (defaults == null && (hasTerms(legacyIncludeAreas) || hasTerms(legacyExcludeAreas))) {
      defaults = { label: '全局默认', includeAreas: legacyIncludeAreas, excludeAreas: legacyExcludeAreas };
    }
    const cfg = normalizeTabFilter(defaults);

    const tab = tabKey && tabKey !== 'global' ? tabFilters?.[tabKey] : null;
    if (!tab) return cfg;
    const tabCfg = normalizeTabFilter(tab);

    if (tabCfg.label) cfg.label = tabCfg.label;
    if (hasAreaFilter(tabCfg)) {
      cfg.includeAreas = tabCfg.includeAreas;
      cfg.excludeAreas = tabCfg.excludeAreas;
    }
    if (hasSalaryFilter(tabCfg)) {
      cfg.minSalary = tabCfg.minSalary;
      cfg.maxSalary = tabCfg.maxSalary;
    }
    if (tabCfg.experiences.length) cfg.experiences = tabCfg.experiences;
    if (tabCfg.degrees.length) cfg.degrees = tabCfg.degrees;
    if (tabCfg.minActivity) cfg.minActivity = tabCfg.minActivity;
    if (hasTerms(tabCfg.includeKeywords)) cfg.includeKeywords = tabCfg.includeKeywords;
    return cfg;
  }

  function decodeSalaryText(text) {
    if (typeof text !== 'string') return '';
    const trimmed = text.trim();
    if (!trimmed) return '';
    let out = '';
    for (const ch of trimmed) {
      const code = ch.codePointAt(0);
      if (code >= 0xE031 && code <= 0xE03A) {
        out += String(code - 0xE031);
      } else {
        out += ch;
      }
    }
    return /\p{Co}/u.test(out) ? trimmed : out;
  }

  function parseSalaryRange(text) {
    const decoded = decodeSalaryText(text);
    if (!decoded || /元\s*[/／]\s*(?:天|日|小时|时)|\p{Co}/u.test(decoded)) return null;
    const match = /(\d+(?:\.\d+)?)(?:\s*[-–—~～至]\s*(\d+(?:\.\d+)?))?\s*k(?![a-z])/i.exec(decoded);
    if (!match) return null;
    const first = Number(match[1]);
    const second = match[2] === undefined ? first : Number(match[2]);
    return { min: Math.min(first, second), max: Math.max(first, second) };
  }

  function normalizeExperienceTag(text) {
    if (typeof text !== 'string') return null;
    const tag = text.trim();
    if (tag === '不限' || tag.includes('经验不限')) return '经验不限';
    if (/在校|应届|实习/.test(tag)) return '在校/应届';
    if (/^1\s*年(?:以内|以下)$/.test(tag)) return '1年以内';
    if (/^1\s*[-–]\s*3\s*年$/.test(tag)) return '1-3年';
    if (/^3\s*[-–]\s*5\s*年$/.test(tag)) return '3-5年';
    if (/^5\s*[-–]\s*10\s*年$/.test(tag)) return '5-10年';
    if (/^10\s*年以上$/.test(tag)) return '10年以上';
    return null;
  }

  function normalizeDegreeTag(text) {
    if (typeof text !== 'string') return null;
    const tag = text.trim();
    return DEGREE_OPTIONS.find(option => tag.includes(option)) ?? null;
  }

  function hasMismatchedTag(tags, selected, normalizeTag) {
    if (!selected.length) return false;
    let recognized = false;
    for (const tag of tags) {
      const option = normalizeTag(tag);
      if (option === null) continue;
      if (selected.includes(option)) return false;
      recognized = true;
    }
    return recognized;
  }

  function cardFilterReason(cardInfo, filterConfig) {
    const cfg = normalizeTabFilter(filterConfig);
    if (areaFiltered(cardInfo?.area || '', cfg.includeAreas, cfg.excludeAreas)) return 'area';

    if (hasSalaryFilter(cfg)) {
      const range = parseSalaryRange(cardInfo?.salary || '');
      if (range && ((cfg.minSalary !== null && range.max < cfg.minSalary)
        || (cfg.maxSalary !== null && range.min > cfg.maxSalary))) return 'salary';
    }

    const tags = Array.isArray(cardInfo?.tags) ? cardInfo.tags : [];
    if (hasMismatchedTag(tags, cfg.experiences, normalizeExperienceTag)) return 'experience';
    if (hasMismatchedTag(tags, cfg.degrees, normalizeDegreeTag)) return 'degree';

    if (cfg.minActivity) {
      const maxRank = activityThresholdRank(cfg.minActivity);
      const cardRank = parseActivityRank(cardInfo?.activity || '');
      if (maxRank !== null && cardRank !== null && cardRank > maxRank) return 'activity';
    }

    const keywords = parseTerms(cfg.includeKeywords);
    if (keywords.length) {
      const haystack = [cardInfo?.title || '', ...tags].join(' ').trim().toLowerCase();
      if (haystack && !keywords.some(term => haystack.includes(term.toLowerCase()))) return 'keyword';
    }
    return null;
  }

  const JOB_STAGES = [
    { key: 'saved', label: '待投递' },
    { key: 'chatted', label: '已沟通' },
    { key: 'applied', label: '已投递' },
    { key: 'test', label: '笔试' },
    { key: 'interview', label: '面试中' },
    { key: 'offer', label: 'Offer' },
    { key: 'rejected', label: '已结束' },
  ];
  const JOB_STAGE_MAP = Object.fromEntries(JOB_STAGES.map(({ key, label }) => [key, label]));

  const DEMO_JOB_RECORDS = [
    {
      id: 'demo-1',
      title: '高级产品经理（示例）',
      company: '星云数据科技',
      salary: '25-40K·15薪',
      area: '杭州·滨江区',
      hrActive: '今日活跃',
      stage: 'interview',
      nextStep: '周四 15:00 一面',
      memo: '1. 准备核心项目复盘与量化成果\n2. 梳理业务指标体系与跨团队协作案例\n3. 反问：团队当前阶段与核心目标',
      annotations: [
        { id: 'demo-ann-1', quote: '负责核心业务从 0-1 规划与落地', note: '重点准备 0-1 案例', color: 'green' },
        { id: 'demo-ann-2', quote: '偶尔需要短期出差', note: '面试确认出差频率', color: 'amber' },
      ],
      jdText: '职位描述：\n1. 负责核心业务从 0-1 规划与落地，推动产品迭代与增长；\n2. 具备良好的数据分析与跨部门沟通能力；\n3. 偶尔需要短期出差支持重点客户。',
    },
    {
      id: 'demo-2',
      title: '全栈研发工程师（示例）',
      company: '轻舟智联',
      salary: '20-35K',
      area: '上海·徐汇区',
      hrActive: '刚刚活跃',
      stage: 'chatted',
      nextStep: '已发简历，等待反馈',
      memo: '技术栈与背景匹配，重点准备系统设计与性能优化案例。',
      annotations: [
        { id: 'demo-ann-3', quote: '双休弹性打卡', note: '工作节奏友好', color: 'green' },
      ],
      jdText: '职位描述：\n1. 负责 Web 核心平台架构设计与开发；\n2. 双休弹性打卡，团队氛围扁平务实。',
    },
  ];

  function isJobStage(stage) {
    return typeof stage === 'string' && Object.hasOwn(JOB_STAGE_MAP, stage);
  }

  function jobStageLabel(stage) {
    return isJobStage(stage) ? JOB_STAGE_MAP[stage] : '待投递';
  }

  function normalizeAnnotation(raw, fallbackIndex = 0, fallbackAt) {
    if (!raw || typeof raw !== 'object') return null;
    const quote = trimmedString(raw.quote);
    const note = trimmedString(raw.note);
    if (!quote && !note) return null;

    const id = trimmedString(raw.id);
    const legacyIdAt = !id && fallbackAt === undefined ? Date.now() : undefined;
    const createdAt = createdAtOr(raw, fallbackAt);
    return {
      id: id || `ann-${legacyIdAt ?? createdAt}-${fallbackIndex}`,
      quote,
      note,
      color: ['amber', 'green', 'red'].includes(raw.color) ? raw.color : 'amber',
      createdAt,
    };
  }

  function createdAtOr(raw, fallbackAt) {
    return Number.isFinite(raw?.createdAt) ? raw.createdAt : (fallbackAt ?? Date.now());
  }

  function aiText(value, limit) {
    const text = trimmedString(value);
    if (text.length <= limit) return text;
    let end = 0;
    for (const char of text) {
      if (--limit === 0) {
        return end + char.length === text.length ? text : `${text.slice(0, end).trimEnd()}…`;
      }
      end += char.length;
    }
    return text;
  }

  function aiList(value, limit, normalize) {
    const list = [];
    if (!Array.isArray(value)) return list;
    for (const item of value) {
      const normalized = normalize(item);
      if (!normalized) continue;
      list.push(normalized);
      if (list.length === limit) break;
    }
    return list;
  }

  function normalizeAiMetadata(raw) {
    const resumeJd = raw.mode === 'resume_jd';
    return {
      resumeId: resumeJd ? trimmedString(raw.resumeId) : '',
      resumeFileName: resumeJd ? trimmedString(raw.resumeFileName) : '',
      resumeUpdatedAt: resumeJd && Number.isFinite(raw.resumeUpdatedAt) && raw.resumeUpdatedAt > 0 ? raw.resumeUpdatedAt : 0,
      jdFingerprint: trimmedString(raw.jdFingerprint),
      generatedAt: Number.isFinite(raw.generatedAt) && raw.generatedAt > 0 ? raw.generatedAt : 0,
      agentLabel: trimmedString(raw.agentLabel),
    };
  }

  function normalizeAiMatch(raw) {
    if (!isPlainObject(raw) || !['resume_jd', 'jd_only'].includes(raw.mode)) return null;
    const jdOnly = raw.mode === 'jd_only';
    const verdict = jdOnly ? 'jd_only' : raw.verdict;
    if (!jdOnly && !['strong', 'stretch', 'caution'].includes(verdict)) return null;
    const summary = aiText(raw.summary, 160);
    if (!summary) return null;
    return {
      mode: raw.mode,
      verdict,
      summary,
      coreRequirements: aiList(raw.coreRequirements, 5, item => aiText(item, 80)),
      highlights: jdOnly ? [] : aiList(raw.highlights, 4, item => {
        const requirement = aiText(item?.requirement, 60);
        return requirement ? { requirement, evidence: aiText(item.evidence, 100) } : null;
      }),
      gaps: jdOnly ? [] : aiList(raw.gaps, 3, item => {
        const gap = aiText(item?.gap, 60);
        return gap ? { gap, mitigation: aiText(item.mitigation, 100) } : null;
      }),
      risks: aiList(raw.risks, 4, item => aiText(item, 80)),
      ...normalizeAiMetadata(raw),
    };
  }

  function normalizeAiGreetings(raw) {
    if (!isPlainObject(raw) || raw.mode !== 'resume_jd') return null;
    const drafts = aiList(raw.drafts, 3, item => {
      if (!['project_fit', 'concise', 'pain_point'].includes(item?.style)) return null;
      const text = aiText(item.text, 220);
      return text ? { style: item.style, label: aiText(item.label, 16), text } : null;
    });
    if (!drafts.length) return null;
    return {
      mode: raw.mode,
      drafts,
      hasFullJd: raw.hasFullJd === true,
      ...normalizeAiMetadata(raw),
    };
  }

  function normalizeAiInterview(raw) {
    if (!isPlainObject(raw) || !['resume_jd', 'jd_only'].includes(raw.mode)) return null;
    const jdOnly = raw.mode === 'jd_only';
    const focusAreas = aiList(raw.focusAreas, 4, item => aiText(item, 60));
    const deepDiveQuestions = aiList(raw.deepDiveQuestions, 5, item => {
      const question = aiText(item?.question, 90);
      return question ? {
        question,
        resumeAnchor: jdOnly ? '' : aiText(item.resumeAnchor, 60),
        angle: aiText(item.angle, 120),
      } : null;
    });
    const weaknessDefenses = jdOnly ? [] : aiList(raw.weaknessDefenses, 3, item => {
      const point = aiText(item?.point, 60);
      return point ? { point, defense: aiText(item.defense, 120) } : null;
    });
    const reverseQuestions = aiList(raw.reverseQuestions, 4, item => aiText(item, 80));
    if (!focusAreas.length && !deepDiveQuestions.length && !weaknessDefenses.length && !reverseQuestions.length) return null;
    return {
      mode: raw.mode,
      focusAreas,
      deepDiveQuestions,
      weaknessDefenses,
      reverseQuestions,
      ...normalizeAiMetadata(raw),
    };
  }

  function normalizeJobAi(rawAi) {
    if (!isPlainObject(rawAi)) return null;
    return enforceJobAiByteBudget({
      match: normalizeAiMatch(rawAi.match),
      greetings: normalizeAiGreetings(rawAi.greetings),
      interview: normalizeAiInterview(rawAi.interview),
    });
  }

  function utf8CodePointBytes(point) {
    return point < 0x80 ? 1 : point < 0x800 ? 2 : point < 0x10000 ? 3 : 4;
  }

  function aiJsonBytes(json) {
    let bytes = 0;
    for (const char of json) bytes += utf8CodePointBytes(char.codePointAt(0));
    return bytes;
  }

  function aiJsonTextCharBytes(char) {
    const point = char.codePointAt(0);
    if (point < 0x20) return '\b\t\n\f\r'.includes(char) ? 2 : 6;
    if (char === '"' || char === '\\') return 2;
    if (point >= 0xd800 && point <= 0xdfff) return 6;
    return utf8CodePointBytes(point);
  }

  function trimAiTextFields(fields, excess) {
    fields.sort((a, b) => b.bytes - a.bytes);
    let available = fields.reduce((sum, { bytes }) => sum + bytes - 3, 0);
    for (const { record, key, bytes } of fields) {
      if (excess <= 0) break;
      const removable = bytes - 3;
      const target = removable - Math.min(removable, Math.ceil(excess * removable / available));
      available -= removable;
      const text = record[key];
      let end = 0;
      let kept = 0;
      for (const char of text) {
        const width = aiJsonTextCharBytes(char);
        if (kept + width > target) break;
        kept += width;
        end += char.length;
      }
      record[key] = `${text.slice(0, end)}…`;
      excess -= bytes - kept - 3;
    }
    return excess;
  }

  const AI_SOFT_LIMITS = { match: 4 * 1024, greetings: 3 * 1024, interview: 5 * 1024 };
  const AI_OPTIONAL_TAILS = {
    match: [['risks', 0], ['gaps', 1, 'highlights'], ['highlights', 1, 'gaps']],
    interview: [['weaknessDefenses', 0], ['reverseQuestions', 1], ['deepDiveQuestions', 1]],
  };
  const AI_ENUM_FIELDS = new Set(['mode', 'style', 'verdict']);
  const AI_IDENTITY_FIELDS = new Set(['resumeId', 'jdFingerprint']);

  function collectAiTextFields(record, content, identity) {
    for (const [key, value] of Object.entries(record)) {
      if (value && typeof value === 'object') {
        collectAiTextFields(value, content, identity);
      } else if (typeof value === 'string' && !AI_ENUM_FIELDS.has(key)) {
        const bytes = aiJsonBytes(JSON.stringify(value)) - 2;
        if (bytes > 3) (AI_IDENTITY_FIELDS.has(key) ? identity : content).push({ record, key, bytes });
      }
    }
  }

  function enforceJobAiByteBudget(ai) {
    if (!ai || !AI_KEYS.some(key => ai[key])) return null;
    const serialized = JSON.stringify(ai);
    let excess = aiJsonBytes(serialized) - MAX_JOB_AI_BYTES;
    if (excess <= 0) return ai;

    // Copy only oversized results; the caller may still hold the original slots.
    const bounded = JSON.parse(serialized);
    for (const key of AI_KEYS) {
      const slot = bounded[key];
      if (!slot || !AI_OPTIONAL_TAILS[key]) continue;
      let slotBytes = aiJsonBytes(JSON.stringify(slot));
      for (const [field, minimum, alternate] of AI_OPTIONAL_TAILS[key]) {
        const items = slot[field];
        const keep = alternate && slot[alternate]?.length ? 0 : minimum;
        while (items?.length > keep && excess > 0 && slotBytes > AI_SOFT_LIMITS[key]) {
          const removed = aiJsonBytes(JSON.stringify(items.pop())) + Number(items.length > 0);
          slotBytes -= removed;
          excess -= removed;
        }
      }
    }
    if (excess > 0) {
      const content = [];
      const identity = [];
      for (const key of AI_KEYS) {
        if (bounded[key]) collectAiTextFields(bounded[key], content, identity);
      }
      excess = trimAiTextFields(content, excess);
      if (excess > 0) trimAiTextFields(identity, excess);
    }
    return bounded;
  }

  function normalizeJobRecord(raw, fallbackId = '', fallbackAt) {
    const id = trimmedString(raw?.id) || trimmedString(fallbackId);
    if (!id) return null;

    const stage = isJobStage(raw?.stage) ? raw.stage : 'saved';
    const createdAt = createdAtOr(raw, fallbackAt);
    const updatedAt = Number.isFinite(raw?.updatedAt) ? raw.updatedAt : createdAt;
    const stageHistory = [];
    if (Array.isArray(raw?.stageHistory)) {
      for (const entry of raw.stageHistory) {
        if (isJobStage(entry?.stage) && Number.isFinite(entry.at)) {
          stageHistory.push({ stage: entry.stage, at: entry.at });
        }
      }
    }
    if (!stageHistory.length) stageHistory.push({ stage, at: createdAt });

    const annotations = [];
    if (Array.isArray(raw?.annotations)) {
      raw.annotations.forEach((item, index) => {
        const annotation = normalizeAnnotation(item, index, fallbackAt);
        if (annotation) annotations.push(annotation);
      });
    }

    const detailUrl = id.startsWith('manual-') || id.startsWith('demo-') ? '' : `${origin}/job_detail/${id}.html`;
    const ai = normalizeJobAi(raw?.ai);
    return {
      id,
      title: trimmedString(raw?.title),
      company: trimmedString(raw?.company),
      salary: decodeSalaryText(trimmedString(raw?.salary)),
      area: trimmedString(raw?.area),
      hrName: trimmedString(raw?.hrName),
      hrActive: trimmedString(raw?.hrActive),
      url: trimmedString(raw?.url) || (detailUrl && jobId(detailUrl) ? detailUrl : ''),
      jdText: trimmedString(raw?.jdText),
      stage,
      stageHistory,
      nextStep: trimmedString(raw?.nextStep),
      annotations,
      memo: trimmedString(raw?.memo),
      createdAt,
      updatedAt,
      ...(ai && { ai }),
    };
  }

  function transitionJobStage(record, nextStage, now = Date.now()) {
    const job = normalizeJobRecord(record);
    if (job && isJobStage(nextStage) && nextStage !== job.stage) {
      job.stage = nextStage;
      job.stageHistory.push({ stage: nextStage, at: now });
      job.updatedAt = now;
    }
    return job;
  }

  function jobMarkdownFilename(record) {
    const base = `${trimmedString(record.company)} ${trimmedString(record.title)}`
      .replace(/[\\/:*?"<>|\p{Cc}]/gu, '-')
      .replace(/\.{2,}/g, '-')
      .replace(/[\s-]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .replace(/^(.{48}).+/u, '$1')
      .replace(/-+$/, '');
    const safeId = String(record.id || '').replace(/[^A-Za-z0-9_-]/g, '');
    const suffix = (record.id.startsWith('manual-') ? safeId.slice(-6) : safeId.slice(0, 6)) || 'job';
    return `${base || '岗位档案'}-${suffix}.md`;
  }

  function formatDateTime(ts) {
    if (!Number.isFinite(ts)) return '';
    const date = new Date(ts);
    if (!Number.isFinite(date.getTime())) return '';
    const pad = value => String(value).padStart(2, '0');
    return `${String(date.getFullYear()).padStart(4, '0')}-${pad(date.getMonth() + 1)}-${pad(date.getDate())} ${pad(date.getHours())}:${pad(date.getMinutes())}`;
  }

  function yamlString(value) {
    return JSON.stringify(value).replace(/[\u007f-\u009f\u2028\u2029]/g, char =>
      `\\u${char.charCodeAt(0).toString(16).padStart(4, '0')}`);
  }

  function markdownInline(value) {
    return value.replace(/\s+/g, ' ').replace(/[\\`*_{}\[\]<>|~]/g, '\\$&');
  }

  function appendAiMarkdownList(lines, label, entries, render = markdownInline) {
    if (entries.length) lines.push(`### ${label}`, '', ...entries.map(entry => `- ${render(entry)}`), '');
  }

  function aiMarkdownPair(first, second) {
    return second ? `${markdownInline(first)} — ${markdownInline(second)}` : markdownInline(first);
  }

  function renderJobAiMarkdown(ai) {
    const lines = [];
    if (ai?.match) {
      const match = ai.match;
      const label = { strong: '强匹配', stretch: '可冲刺', caution: '谨慎投递', jd_only: '仅 JD 拆解' }[match.verdict];
      lines.push('## AI 匹配诊断', '', `- 结论：${label}`, `- 摘要：${markdownInline(match.summary)}`, '');
      appendAiMarkdownList(lines, '核心要求', match.coreRequirements);
      appendAiMarkdownList(lines, '核心匹配证据', match.highlights, item => aiMarkdownPair(item.requirement, item.evidence));
      appendAiMarkdownList(lines, '关键缺口与应对', match.gaps, item => aiMarkdownPair(item.gap, item.mitigation));
      appendAiMarkdownList(lines, '风险与关注点', match.risks);
    }
    if (ai?.interview) {
      const interview = ai.interview;
      lines.push('## AI 面试准备提纲', '');
      if (interview.mode === 'jd_only') lines.push('（仅基于 JD，未结合简历）', '');
      appendAiMarkdownList(lines, '岗位核心考察维度', interview.focusAreas);
      appendAiMarkdownList(lines, '深挖题与答题抓手', interview.deepDiveQuestions, item =>
        [item.question, item.resumeAnchor, item.angle].filter(Boolean).map(markdownInline).join(' — '));
      appendAiMarkdownList(lines, '短板追问与防守口径', interview.weaknessDefenses, item => aiMarkdownPair(item.point, item.defense));
      appendAiMarkdownList(lines, '建议反问清单', interview.reverseQuestions);
    }
    return lines;
  }

  function renderJobMarkdown(record) {
    const job = normalizeJobRecord(record);
    if (!job) return '';
    const stageLabel = jobStageLabel(job.stage);
    const frontmatter = {
      id: job.id,
      title: job.title,
      company: job.company,
      salary: job.salary,
      area: job.area,
      stage: job.stage,
      stage_label: stageLabel,
      next_step: job.nextStep,
      hr_active: job.hrActive,
      url: job.url,
      created_at: formatDateTime(job.createdAt),
      updated_at: formatDateTime(job.updatedAt),
    };
    const title = markdownInline(job.title || '未命名岗位');
    const company = job.company ? ` - ${markdownInline(job.company)}` : '';
    const link = /^https?:\/\/[^\s<>]+$/i.test(job.url) ? `<${job.url}>` : markdownInline(job.url || '—');
    const annotations = job.annotations.map(({ quote, note, createdAt }) => {
      const parts = [];
      if (quote) parts.push(`“${markdownInline(quote)}”`);
      if (note) parts.push(markdownInline(note));
      const time = formatDateTime(createdAt);
      if (time) parts.push(time);
      return `- ${parts.join(' · ')}`;
    });
    const history = job.stageHistory.map(({ stage, at }) => `- ${formatDateTime(at)} · ${jobStageLabel(stage)}`);

    return [
      '---',
      ...Object.entries(frontmatter).map(([key, value]) => `${key}: ${yamlString(value)}`),
      '---',
      '',
      `# ${title}${company}`,
      '',
      `- 薪资：${markdownInline(job.salary || '—')} / 地区：${markdownInline(job.area || '—')} / 阶段：${stageLabel} / 下一步：${markdownInline(job.nextStep || '—')} / 原链接：${link}`,
      '',
      '## 面试与笔试笔记',
      '',
      job.memo || '（暂无笔记）',
      '',
      ...renderJobAiMarkdown(job.ai),
      '## JD 划词批注',
      '',
      annotations.length ? annotations.join('\n') : '（暂无批注）',
      '',
      '## 流程时间线',
      '',
      ...history,
      '',
      '## JD 原文备份',
      '',
      job.jdText || '（暂未抓取 JD 原文）',
      '',
    ].join('\n');
  }

  function sortedJobRecords(records) {
    const jobs = [];
    for (const record of records) {
      const job = normalizeJobRecord(record);
      if (job) jobs.push(job);
    }
    return jobs.sort((a, b) => (b.updatedAt - a.updatedAt) || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
  }

  function allocateJobMarkdownFilenames(records) {
    const jobs = sortedJobRecords(records);
    const filenameById = new Map();
    const used = new Set();
    for (const job of jobs) {
      const preferred = jobMarkdownFilename(job);
      const extIdx = preferred.lastIndexOf('.');
      const stem = extIdx > 0 ? preferred.slice(0, extIdx) : preferred;
      const ext = extIdx > 0 ? preferred.slice(extIdx) : '';
      let candidate = preferred;
      let serial = 2;
      while (used.has(candidate.normalize('NFC').toLowerCase())) {
        candidate = `${stem}-${serial++}${ext}`;
      }
      used.add(candidate.normalize('NFC').toLowerCase());
      filenameById.set(job.id, candidate);
    }
    return filenameById;
  }

  function memoSummary(memo) {
    return memo.replace(/\s+/g, ' ').replace(/^(.{80}).+/u, '$1…');
  }

  function renderSummaryMarkdown(records, filenameById) {
    const jobs = sortedJobRecords(records);
    const resolvedFilenames = filenameById instanceof Map
      ? filenameById
      : (filenameById && typeof filenameById === 'object'
        ? new Map(Object.entries(filenameById))
        : allocateJobMarkdownFilenames(jobs));
    const counts = Object.fromEntries(JOB_STAGES.map(({ key }) => [key, 0]));
    for (const job of jobs) counts[job.stage]++;

    return [
      '# 求职投递汇总',
      '',
      `生成时间：${formatDateTime(Date.now())}`,
      '',
      JOB_STAGES.map(({ key, label }) => `${label}：${counts[key]}`).join(' · '),
      '',
      '| 岗位 | 公司 | 薪资 | 地区 | 当前阶段 | 下一步 | 批注/笔记 | 更新时间 |',
      '| --- | --- | --- | --- | --- | --- | --- | --- |',
      ...jobs.map(job => {
        const rawFilename = resolvedFilenames.get(job.id) || jobMarkdownFilename(job);
        const filename = encodeURIComponent(rawFilename).replace(/[()]/g, char => char === '(' ? '%28' : '%29');
        const title = `[${markdownInline(job.title || '未命名岗位')}](./${filename})`;
        const notes = [`${job.annotations.length} 条批注`];
        if (job.memo) notes.push(memoSummary(job.memo));
        const details = [
          job.company, job.salary, job.area, jobStageLabel(job.stage),
          job.nextStep, notes.join(' / '), formatDateTime(job.updatedAt),
        ].map(markdownInline);
        return `| ${title} | ${details.join(' | ')} |`;
      }),
      '',
    ].join('\n');
  }

  function csvCell(value) {
    const text = String(value);
    return /[",\r\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
  }

  function renderSummaryCsv(records) {
    return [
      '\uFEFF岗位,公司,薪资,地区,阶段,下一步,批注数,笔记摘要,更新时间,链接',
      ...sortedJobRecords(records).map(job => [
        job.title, job.company, job.salary, job.area, jobStageLabel(job.stage),
        job.nextStep, job.annotations.length, memoSummary(job.memo), formatDateTime(job.updatedAt), job.url,
      ].map(csvCell).join(',')),
      '',
    ].join('\r\n');
  }

  const RESUME_HISTORY_KEY = 'newgang:resumeHistory';
  const VAULT_META_KEY = 'newgang:vaultMeta';
  const BACKUP_APP = 'newgang-boss-helper';
  const BACKUP_SCHEMA_VERSION = 3;
  const BACKUP_SETTINGS = new Set([
    'hideSeen', 'showManualHidden', 'exclude', 'includeAreas', 'excludeAreas',
    'presets', 'tabFilters', 'highlightRules', 'blockedCompanies', 'greetingTemplates', COPILOT_SETTINGS_KEY,
  ]);
  const BACKUP_RECORD_KEY = /^(job|seen|hidden):/;

  function isVaultReady(meta) {
    return Boolean(meta && meta.permissionState === 'granted' && trimmedString(meta.dirPath) && trimmedString(meta.dirName));
  }

  function isBackupKey(key) {
    return key !== VAULT_META_KEY &&
      (BACKUP_SETTINGS.has(key) || BACKUP_RECORD_KEY.test(key) || key === RESUME_HISTORY_KEY);
  }

  function isPlainObject(value) {
    if (value === null || typeof value !== 'object') return false;
    const proto = Object.getPrototypeOf(value);
    return proto === null || (
      Object.hasOwn(proto, 'constructor') && typeof proto.constructor === 'function' &&
      Function.prototype.toString.call(proto.constructor) === Function.prototype.toString.call(Object)
    );
  }

  const RESUME_SCHEMA_V1 = 'boss-resume/v1';
  const RESUME_SCHEMA_V2 = 'boss-resume/v2';
  const RESUME_SECTION_ARRAYS = {
    works: ['work', 'internship', 'internships'],
    projects: ['project'],
    educations: ['education'],
    certificates: ['certificate'],
    volunteers: ['volunteer'],
  };

  function isResumeHistoryEntry(raw) {
    if (!isPlainObject(raw) || !isPlainObject(raw.data)) return false;
    const data = raw.data;
    const versioned = Object.hasOwn(data, 'schemaVersion');
    if (versioned && data.schemaVersion !== RESUME_SCHEMA_V1 && data.schemaVersion !== RESUME_SCHEMA_V2) return false;

    const legacyV1 = data.schemaVersion === RESUME_SCHEMA_V1;
    let hasContent = false;
    for (const key of ['advantage', 'skills']) {
      if (!Object.hasOwn(data, key)) continue;
      if (typeof data[key] !== 'string' || (legacyV1 && key === 'skills')) return false;
      if (data[key].trim()) hasContent = true;
    }
    for (const [section, aliases] of Object.entries(RESUME_SECTION_ARRAYS)) {
      const validItem = section === 'certificates' ? item => typeof item === 'string' : isPlainObject;
      for (const key of [section, ...aliases]) {
        if (!Object.hasOwn(data, key)) continue;
        const entries = data[key];
        if ((legacyV1 && (section === 'certificates' || section === 'volunteers')) ||
            !Array.isArray(entries) || !entries.every(validItem)) return false;
        if (entries.length) hasContent = true;
      }
    }
    if (Object.hasOwn(data, 'notes') &&
        (!Array.isArray(data.notes) || !data.notes.every(note => typeof note === 'string'))) return false;
    return hasContent;
  }

  function normalizeResumeHistoryData(raw) {
    const data = cloneResumeValue(raw, new Set());
    data.schemaVersion ??= RESUME_SCHEMA_V2;
    data.advantage ??= '';
    data.notes ??= [];
    const legacyV1 = data.schemaVersion === RESUME_SCHEMA_V1;
    if (!legacyV1) data.skills ??= '';
    for (const [section, aliases] of Object.entries(RESUME_SECTION_ARRAYS)) {
      if (legacyV1 && (section === 'certificates' || section === 'volunteers')) continue;
      const entries = data[section] ??= [];
      for (const alias of aliases) {
        const items = data[alias];
        if (!items) continue;
        for (const item of items) {
          if (item && (alias === 'internship' || alias === 'internships')) item.isInternship = true;
          entries.push(item);
        }
        delete data[alias];
      }
    }
    return data;
  }

  function cloneResumeValue(value, ancestors) {
    if (value === null || typeof value === 'string' || typeof value === 'boolean' ||
        Number.isFinite(value)) return value;

    const array = Array.isArray(value);
    if ((!array && !isPlainObject(value)) || ancestors.has(value)) return undefined;
    ancestors.add(value);
    let copy;
    if (array) {
      copy = value.map(item => cloneResumeValue(item, ancestors) ?? null);
    } else {
      copy = {};
      for (const [key, item] of Object.entries(value)) {
        if (key === '__proto__' || key === 'constructor' || key === 'prototype') continue;
        const cloned = cloneResumeValue(item, ancestors);
        if (cloned !== undefined) copy[key] = cloned;
      }
    }
    ancestors.delete(value);
    return copy;
  }

  function uniqueStrings(values) {
    return Array.isArray(values) ? [...new Set(values.map(trimmedString).filter(Boolean))] : [];
  }

  function normalizeResumeHistoryRecord(raw, fallbackIndex = 0, fallbackAt) {
    if (!isResumeHistoryEntry(raw)) return null;
    const parsedAt = Number.isFinite(raw.parsedAt) && raw.parsedAt > 0
      ? raw.parsedAt : (fallbackAt ?? Date.now());
    const updatedAt = Number.isFinite(raw.updatedAt) && raw.updatedAt > 0 ? raw.updatedAt : parsedAt;
    return {
      id: trimmedString(raw.id) || `resume-${parsedAt}-${fallbackIndex}`,
      fileName: trimmedString(raw.fileName) || '简历数据',
      parsedAt,
      updatedAt,
      parsedByLabel: trimmedString(raw.parsedByLabel) || '本地解析',
      data: normalizeResumeHistoryData(raw.data),
      warnings: uniqueStrings(raw.warnings),
      syncedCardKeys: uniqueStrings(raw.syncedCardKeys),
    };
  }

  function* resumeHistoryEntries(rawList, fallbackAt) {
    if (!Array.isArray(rawList)) return;
    for (let index = 0; index < rawList.length; index++) {
      const raw = rawList[index];
      const record = normalizeResumeHistoryRecord(raw, index, fallbackAt);
      if (!record) continue;
      const identity = trimmedString(raw.id) ? `id:${record.id}` : `legacy:${record.fileName}|${record.parsedAt}`;
      yield [identity, record];
    }
  }

  function sortedResumeHistory(records) {
    const reserved = new Set(records.map(record => record.id));
    const assigned = new Set();
    const nextSuffix = new Map();
    for (const record of records) {
      const id = record.id;
      if (assigned.has(id)) {
        let suffix = nextSuffix.get(id) ?? 2;
        while (reserved.has(`${id}-${suffix}`)) suffix++;
        record.id = `${id}-${suffix}`;
        nextSuffix.set(id, suffix + 1);
      }
      assigned.add(record.id);
    }
    return records.sort((a, b) => b.parsedAt - a.parsedAt);
  }

  function normalizeResumeHistoryList(rawList) {
    return collectResumeHistory(rawList);
  }

  function collectResumeHistory(rawList, fallbackAt, onIdentity) {
    const records = [];
    for (const [identity, record] of resumeHistoryEntries(rawList, fallbackAt)) {
      records.push(record);
      onIdentity?.(identity);
    }
    return sortedResumeHistory(records);
  }

  function backupCounts(data) {
    const counts = { jobs: 0, hidden: 0, seen: 0, tabs: 0, presets: 0, resumeHistory: 0, settings: 0 };
    for (const key of Object.keys(data)) {
      if (key.startsWith('job:')) counts.jobs++;
      else if (key.startsWith('hidden:')) counts.hidden++;
      else if (key.startsWith('seen:')) counts.seen++;
      else if (BACKUP_SETTINGS.has(key)) counts.settings++;
    }
    counts.tabs = data.tabFilters ? Object.keys(data.tabFilters).length : 0;
    counts.presets = Array.isArray(data.presets) ? data.presets.length : 0;
    counts.resumeHistory = data[RESUME_HISTORY_KEY]?.length ?? 0;
    return counts;
  }

  function exportBackupPayload(allStorage, options = {}) {
    const data = {};
    for (const [key, value] of Object.entries(allStorage)) {
      if (!isBackupKey(key)) continue;
      if (key === RESUME_HISTORY_KEY) {
        if (options.includeResumeHistory === false) continue;
        data[key] = normalizeResumeHistoryList(value);
      } else if (key === COPILOT_SETTINGS_KEY) {
        const setting = normalizeBackupSetting(key, value);
        if (setting !== undefined) data[key] = setting;
      } else if (key.startsWith('job:') && isPlainObject(value) && Object.hasOwn(value, 'ai')) {
        const { ai: rawAi, ...job } = value;
        const ai = normalizeJobAi(rawAi);
        if (ai) job.ai = ai;
        data[key] = job;
      } else {
        data[key] = value;
      }
    }
    return {
      app: BACKUP_APP,
      schemaVersion: BACKUP_SCHEMA_VERSION,
      extensionVersion: trimmedString(options.extensionVersion),
      exportedAt: Date.now(),
      counts: backupCounts(data),
      data,
    };
  }

  function normalizeBackupPresets(presets) {
    const result = [];
    for (const preset of presets) {
      if (!isPlainObject(preset) || typeof preset.url !== 'string') continue;
      const url = searchUrl(preset.url);
      if (!url) continue;
      const { includeAreas, excludeAreas } = preset;
      const name = trimmedString(preset.name) || presetSummary(url, includeAreas, excludeAreas) || '常用筛选';
      const normalized = { name, url };
      if (typeof includeAreas === 'string') normalized.includeAreas = includeAreas;
      if (typeof excludeAreas === 'string') normalized.excludeAreas = excludeAreas;
      result.push(normalized);
    }
    return result;
  }

  function normalizeBackupSetting(key, value) {
    switch (key) {
      case 'hideSeen':
      case 'showManualHidden':
        return typeof value === 'boolean' ? value : undefined;
      case 'exclude':
      case 'includeAreas':
      case 'excludeAreas':
        return typeof value === 'string' ? value : undefined;
      case 'presets':
        return Array.isArray(value) ? normalizeBackupPresets(value) : undefined;
      case 'blockedCompanies':
        return Array.isArray(value) ? value.map(normalizeCompanyName).filter(Boolean) : undefined;
      case 'greetingTemplates':
        return Array.isArray(value) ? normalizeGreetingTemplates(value.filter(isPlainObject)) : undefined;
      case COPILOT_SETTINGS_KEY:
        return isPlainObject(value) ? normalizeCopilotSettings(value) : undefined;
      case 'highlightRules':
        return isPlainObject(value) ? normalizeHighlightRules(value) : undefined;
      case 'tabFilters': {
        if (!isPlainObject(value)) return undefined;
        const filters = {};
        for (const [tab, filter] of Object.entries(value)) {
          if (!tab.trim() || tab === '__proto__' || tab === 'constructor' || tab === 'prototype') continue;
          if (isPlainObject(filter)) filters[tab] = normalizeTabFilter(filter);
        }
        return filters;
      }
    }
  }

  const BACKUP_CARD_FIELDS = ['title', 'company', 'salary', 'area', 'url'];

  function normalizeBackupCardState(value) {
    if (Number.isFinite(value)) return value;
    if (!isPlainObject(value) || !Number.isFinite(value.ts)) return undefined;
    const card = { ts: value.ts };
    for (const key of BACKUP_CARD_FIELDS) {
      if (typeof value[key] === 'string') card[key] = value[key];
    }
    return card;
  }

  function normalizeBackupValue(key, value, fallbackAt) {
    if (BACKUP_SETTINGS.has(key)) return normalizeBackupSetting(key, value);
    const match = BACKUP_RECORD_KEY.exec(key);
    if (!match) return undefined;
    const id = key.slice(match[0].length);
    if (!id.trim()) return undefined;
    if (match[1] !== 'job') return normalizeBackupCardState(value);
    if (!isPlainObject(value)) return undefined;
    const job = normalizeJobRecord(value, id, fallbackAt);
    return job?.id === id ? job : undefined;
  }

  function normalizeBackupData(source, fallbackAt, onResumeIdentity, omitUntouchedDemos = false) {
    const data = {};
    for (const [key, value] of Object.entries(source ?? {})) {
      if (key === RESUME_HISTORY_KEY) {
        if (!Array.isArray(value)) continue;
        const records = collectResumeHistory(value, fallbackAt, onResumeIdentity);
        if (records.length || !value.length) data[key] = records;
        continue;
      }
      const normalized = normalizeBackupValue(key, value, fallbackAt);
      if (normalized === undefined) continue;
      if (omitUntouchedDemos && key.startsWith('job:') && isUntouchedDemoJob(normalized)) continue;
      data[key] = normalized;
    }
    return data;
  }

  function parseBackupPayload(raw) {
    if (typeof raw === 'string') {
      try {
        raw = JSON.parse(raw);
      } catch {
        return { ok: false, error: '备份不是有效的 JSON。' };
      }
    }
    if (!isPlainObject(raw)) return { ok: false, error: '备份必须是 JSON 对象。' };

    const wrapped = Object.hasOwn(raw, 'data');
    if (wrapped) {
      if (raw.app !== BACKUP_APP) return { ok: false, error: '备份不属于「新岗」。' };
      if (![1, 2, 3].includes(raw.schemaVersion)) return { ok: false, error: '不支持此备份版本。' };
      if (!isPlainObject(raw.data)) return { ok: false, error: '备份的 data 字段必须是 JSON 对象。' };
    } else if (!Object.keys(raw).some(isBackupKey)) {
      return { ok: false, error: '未找到可识别的「新岗」备份数据。' };
    }

    const source = wrapped ? raw.data : raw;
    if (Object.hasOwn(source, RESUME_HISTORY_KEY) && !Array.isArray(source[RESUME_HISTORY_KEY])) {
      return { ok: false, error: '备份的简历历史必须是数组。' };
    }
    const fallbackAt = Number.isFinite(raw.exportedAt) && raw.exportedAt > 0 ? raw.exportedAt : BACKUP_FALLBACK_AT;
    const data = normalizeBackupData(source, fallbackAt);
    if (Object.keys(source).length > 0 && Object.keys(data).length === 0) {
      return { ok: false, error: '备份中没有可恢复的「新岗」数据。' };
    }
    return {
      ok: true,
      schemaVersion: Number.isFinite(raw.schemaVersion) ? raw.schemaVersion : 1,
      exportedAt: Number.isFinite(raw.exportedAt) ? raw.exportedAt : null,
      data,
      stats: backupCounts(data),
    };
  }

  function sameBackupValue(a, b) {
    if (a === b) return true;
    if (!a || !b || typeof a !== 'object' || typeof b !== 'object' ||
        Array.isArray(a) !== Array.isArray(b)) return false;
    const keys = Object.keys(a);
    return keys.length === Object.keys(b).length &&
      keys.every(key => Object.hasOwn(b, key) && sameBackupValue(a[key], b[key]));
  }

  const DEMO_JOB_FIELDS = ['title', 'company', 'salary', 'area', 'stage', 'nextStep', 'memo', 'jdText'];

  function isUntouchedDemoJob(job) {
    if (!job?.id.startsWith('demo-') || job.ai) return false;
    const template = DEMO_JOB_RECORDS.find(record => record.id === job.id);
    return Boolean(template && DEMO_JOB_FIELDS.every(key => job[key] === template[key]) &&
      job.annotations.length === template.annotations.length &&
      template.annotations.every(({ quote, note, color }, index) => {
        const annotation = job.annotations[index];
        return annotation.quote === quote && annotation.note === note && annotation.color === color;
      }));
  }

  function hasUserData(storageMap) {
    for (const [key, value] of Object.entries(storageMap ?? {})) {
      const match = BACKUP_RECORD_KEY.exec(key);
      if (match) {
        const id = key.slice(match[0].length).trim();
        if (id && (match[1] !== 'job' || !id.startsWith('demo-') ||
            !isUntouchedDemoJob(normalizeBackupValue(key, value, BACKUP_FALLBACK_AT)))) return true;
      }
      if (key === RESUME_HISTORY_KEY && Array.isArray(value) && value.some(isResumeHistoryEntry)) return true;
      if (!BACKUP_SETTINGS.has(key)) continue;
      const setting = normalizeBackupSetting(key, value);
      if (setting === undefined) continue;
      switch (key) {
        case 'hideSeen':
          if (!setting) return true;
          break;
        case 'showManualHidden':
          if (setting) return true;
          break;
        case 'greetingTemplates':
          if (!sameBackupValue(setting, DEFAULT_GREETING_TEMPLATES)) return true;
          break;
        case COPILOT_SETTINGS_KEY:
          if (!sameBackupValue(setting, DEFAULT_COPILOT_SETTINGS)) return true;
          break;
        case 'highlightRules':
          if (!sameBackupValue(setting, DEFAULT_HIGHLIGHT_RULES)) return true;
          break;
        case 'tabFilters':
          if (Object.keys(setting).length) return true;
          break;
        case 'presets':
        case 'blockedCompanies':
          if (setting.length) return true;
          break;
        default:
          if (hasTerms(setting)) return true;
      }
    }
    return false;
  }

  // Comparison and merge must not manufacture a newer record from a missing timestamp.
  const BACKUP_FALLBACK_AT = 1;

  function diffBackupState(localStorageMap, incomingData) {
    const localResumeIds = new Set();
    const local = normalizeBackupData(localStorageMap, BACKUP_FALLBACK_AT, id => localResumeIds.add(id), true);
    const resumeHistory = { added: 0, unchanged: 0 };
    const incoming = normalizeBackupData(incomingData, BACKUP_FALLBACK_AT, id => {
      if (localResumeIds.has(id)) resumeHistory.unchanged++;
      else resumeHistory.added++;
    }, true);
    const jobs = { added: 0, updated: 0, localNewer: 0, unchanged: 0, removedOnReplace: 0 };
    let seenAdded = 0;
    let hiddenAdded = 0;
    let settingsChanged = 0;
    for (const [key, record] of Object.entries(incoming)) {
      const existed = Object.hasOwn(local, key);
      if (key.startsWith('job:')) {
        if (!existed) jobs.added++;
        else if (sameBackupValue(local[key], record)) jobs.unchanged++;
        else if (hasIncomingAiChanges(local[key].ai, record.ai)) jobs.updated++;
        else if (local[key].updatedAt > record.updatedAt || onlyJobAiDiffers(local[key], record)) jobs.localNewer++;
        else jobs.updated++;
      } else if (key.startsWith('seen:') && !existed) seenAdded++;
      else if (key.startsWith('hidden:') && !existed) hiddenAdded++;
      else if (BACKUP_SETTINGS.has(key)) {
        const previous = key === COPILOT_SETTINGS_KEY ? local[key] ?? DEFAULT_COPILOT_SETTINGS : local[key];
        if (!sameBackupValue(previous, record)) settingsChanged++;
      }
    }
    for (const key of Object.keys(local)) {
      if (key.startsWith('job:') && !Object.hasOwn(incoming, key)) jobs.removedOnReplace++;
    }

    return {
      localCounts: backupCounts(local),
      incomingCounts: backupCounts(incoming),
      jobs, resumeHistory, seenAdded, hiddenAdded, settingsChanged,
      hasConflict: Object.keys(incoming).length > 0 && hasUserData(localStorageMap),
    };
  }

  function unionBy(local, incoming, keyFor, resolve) {
    const items = new Map();
    for (const list of [local, incoming]) {
      for (const item of list) {
        const key = keyFor(item);
        if (!items.has(key)) items.set(key, item);
        else if (resolve) items.set(key, resolve(items.get(key), item));
      }
    }
    return [...items.values()];
  }

  function prefersIncomingAi(local, incoming) {
    return Boolean(incoming && (!local || incoming.generatedAt >= local.generatedAt));
  }

  function hasIncomingAiChanges(local, incoming) {
    return Boolean(incoming && AI_KEYS.some(key =>
      prefersIncomingAi(local?.[key], incoming[key]) && !sameBackupValue(local?.[key], incoming[key])));
  }

  function onlyJobAiDiffers(local, incoming) {
    return Boolean((local.ai || incoming.ai) &&
      Object.keys(local).every(key => key === 'ai' || sameBackupValue(local[key], incoming[key])));
  }

  function mergeBackupJobs(local, incoming) {
    const preferIncoming = incoming.updatedAt >= local.updatedAt;
    const ai = local.ai && incoming.ai
      ? enforceJobAiByteBudget(Object.fromEntries(AI_KEYS.map(key => [
        key, prefersIncomingAi(local.ai[key], incoming.ai[key]) ? incoming.ai[key] : local.ai[key],
      ])))
      : local.ai ?? incoming.ai;
    return {
      ...(preferIncoming ? incoming : local),
      createdAt: Math.min(local.createdAt, incoming.createdAt),
      updatedAt: Math.max(local.updatedAt, incoming.updatedAt),
      annotations: unionBy(local.annotations, incoming.annotations, item => item.id,
        (a, b) => (b.createdAt > a.createdAt || (b.createdAt === a.createdAt && preferIncoming)) ? b : a),
      stageHistory: unionBy(local.stageHistory, incoming.stageHistory, item => `${item.stage}:${item.at}`)
        .sort((a, b) => a.at - b.at),
      ...(ai && { ai }),
    };
  }

  function mergeBackupCardState(local, incoming) {
    const localIsNumber = typeof local === 'number';
    const incomingIsNumber = typeof incoming === 'number';
    const localTs = localIsNumber ? local : local.ts;
    const incomingTs = incomingIsNumber ? incoming : incoming.ts;
    if (localIsNumber !== incomingIsNumber) {
      const card = localIsNumber ? incoming : local;
      if (BACKUP_CARD_FIELDS.some(key => Object.hasOwn(card, key))) {
        const ts = Math.max(localTs, incomingTs);
        return ts === card.ts ? card : { ...card, ts };
      }
    }
    if (localTs !== incomingTs) return incomingTs > localTs ? incoming : local;
    return incomingIsNumber ? local : incoming;
  }

  function mergeResumeHistory(local, incoming) {
    const records = new Map();
    for (const list of [local, incoming]) {
      for (const [identity, record] of resumeHistoryEntries(list, BACKUP_FALLBACK_AT)) {
        const previous = records.get(identity);
        if (!previous) {
          records.set(identity, record);
          continue;
        }
        const previousTs = Math.max(previous.updatedAt, previous.parsedAt);
        const recordTs = Math.max(record.updatedAt, record.parsedAt);
        if (recordTs < previousTs) continue;
        if (recordTs === previousTs) {
          record.syncedCardKeys = [...new Set([...previous.syncedCardKeys, ...record.syncedCardKeys])];
        }
        records.set(identity, record);
      }
    }
    return sortedResumeHistory([...records.values()]);
  }

  function mergeGreetingTemplates(local, incoming) {
    const valid = item => isPlainObject(item) && trimmedString(item.text);
    const templates = unionBy(
      Array.isArray(local) ? local.filter(valid) : [],
      Array.isArray(incoming) ? incoming.filter(valid) : [],
      item => {
        const id = trimmedString(item.id);
        return id ? `id:${id}` : `legacy:${trimmedString(item.name)}|${trimmedString(item.text)}`;
      },
    );
    const normalized = normalizeGreetingTemplates(templates);
    const usedIds = new Set(templates.map(item => trimmedString(item.id)).filter(Boolean));
    normalized.forEach((item, index) => {
      if (trimmedString(templates[index].id)) return;
      const base = item.id;
      for (let suffix = 2; usedIds.has(item.id); suffix++) item.id = `${base}-${suffix}`;
      usedIds.add(item.id);
    });
    return normalized;
  }

  function mergeTabFilters(local, incoming, preferIncoming) {
    const filters = { ...local };
    for (const [tab, incomingFilter] of Object.entries(incoming ?? {})) {
      if (!local || !Object.hasOwn(local, tab)) {
        filters[tab] = incomingFilter;
        continue;
      }
      const preferred = preferIncoming ? incomingFilter : local[tab];
      const merged = { ...(preferIncoming ? local[tab] : incomingFilter) };
      for (const [key, value] of Object.entries(preferred)) {
        const filled = typeof value === 'string' ? value !== '' : Array.isArray(value) ? value.length > 0 : value !== null;
        if (filled) merged[key] = value;
      }
      filters[tab] = normalizeTabFilter(merged);
    }
    return filters;
  }

  function mergeTerms(local, incoming) {
    return parseTerms(`${local ?? ''},${incoming ?? ''}`).join(', ');
  }

  function mergeBackupPayloads(localStorageMap, incomingData, options = {}) {
    const local = localStorageMap ?? {};
    const incoming = incomingData ?? {};
    const data = {};
    const preferIncoming = options.incomingExportedAt >= (options.localUpdatedAt || 0);
    for (const key of new Set([...Object.keys(local), ...Object.keys(incoming)])) {
      if (!isBackupKey(key)) continue;
      const localValue = Object.hasOwn(local, key) ? local[key] : undefined;
      const incomingValue = Object.hasOwn(incoming, key) ? incoming[key] : undefined;
      if (key === RESUME_HISTORY_KEY) {
        data[key] = mergeResumeHistory(localValue, incomingValue);
        continue;
      }
      if (key === 'greetingTemplates') {
        if (Array.isArray(localValue) || Array.isArray(incomingValue)) {
          data[key] = mergeGreetingTemplates(localValue, incomingValue);
        }
        continue;
      }

      const a = normalizeBackupValue(key, localValue, BACKUP_FALLBACK_AT);
      const b = normalizeBackupValue(key, incomingValue, BACKUP_FALLBACK_AT);
      if (a === undefined && b === undefined) continue;
      switch (key) {
        case 'blockedCompanies':
          data[key] = unionBy(a ?? [], b ?? [], item => item.toLowerCase());
          break;
        case 'presets':
          data[key] = unionBy(a ?? [], b ?? [], item => presetKey(item.url, item.includeAreas, item.excludeAreas));
          break;
        case 'highlightRules':
          data[key] = {
            positive: mergeTerms(a?.positive, b?.positive),
            negative: mergeTerms(a?.negative, b?.negative),
          };
          break;
        case 'exclude':
        case 'includeAreas':
        case 'excludeAreas':
          data[key] = mergeTerms(a, b);
          break;
        case 'tabFilters':
          data[key] = mergeTabFilters(a, b, preferIncoming);
          break;
        case COPILOT_SETTINGS_KEY:
          data[key] = (preferIncoming ? b ?? a : a ?? b);
          break;
        default:
          if (a === undefined || b === undefined) data[key] = b ?? a;
          else if (key.startsWith('job:')) data[key] = mergeBackupJobs(a, b);
          else if (BACKUP_RECORD_KEY.test(key)) data[key] = mergeBackupCardState(a, b);
          else data[key] = b;
      }
    }
    const copilotSettings = data[COPILOT_SETTINGS_KEY];
    if (copilotSettings?.defaultResumeId &&
        !data[RESUME_HISTORY_KEY]?.some(record => record.id === copilotSettings.defaultResumeId)) {
      copilotSettings.defaultResumeId = '';
    }
    return { data, stats: backupCounts(data) };
  }

  function computeReplaceChanges(localStorageMap, incomingData) {
    return {
      toSet: { ...incomingData },
      toRemove: Object.keys(localStorageMap || {}).filter(key =>
        isBackupKey(key) && !Object.hasOwn(incomingData, key)),
    };
  }

  globalThis.JobCore = {
    jobId, parseTerms, pageKind, searchUrl, summary, excluded,
    areaMatchesTerm, areaFiltered, presetKey, presetSummary,
    EXPERIENCE_OPTIONS, DEGREE_OPTIONS, ACTIVITY_OPTIONS, DEFAULT_HIGHLIGHT_RULES, DEFAULT_GREETING_TEMPLATES,
    parseActivityRank, activityThresholdRank, isLowActivity, normalizeCompanyName, isCompanyBlocked,
    normalizeHighlightRules, normalizeGreetingTemplates, renderGreetingTemplate,
    emptyTabFilter, normalizeTabFilter, countActiveFilterDimensions, hasActiveFilter, resolveTabFilter,
    parseSalaryRange, decodeSalaryText, normalizeExperienceTag, normalizeDegreeTag, cardFilterReason,
    JOB_STAGES, JOB_STAGE_MAP, jobStageLabel, normalizeAnnotation, normalizeJobRecord, transitionJobStage,
    jobMarkdownFilename, allocateJobMarkdownFilenames, formatDateTime, renderJobMarkdown, renderSummaryMarkdown, renderSummaryCsv,
    DEMO_JOB_RECORDS, RESUME_HISTORY_KEY, VAULT_META_KEY, BACKUP_SCHEMA_VERSION, isVaultReady, isBackupKey,
    normalizeResumeHistoryRecord, normalizeResumeHistoryList, exportBackupPayload, parseBackupPayload,
    TASK_TO_AI_KEY, MAX_JOB_AI_BYTES, COPILOT_SETTINGS_KEY, DEFAULT_COPILOT_SETTINGS,
    computeJdFingerprint, normalizeCopilotSettings, normalizeJobAi, enforceJobAiByteBudget,
    hasUserData, diffBackupState, mergeBackupPayloads, computeReplaceChanges,
  };
})();
