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

  function parseSalaryRange(text) {
    if (typeof text !== 'string' || /元\s*[/／]\s*(?:天|日|小时|时)|\p{Co}/u.test(text)) return null;
    const match = /(\d+(?:\.\d+)?)(?:\s*[-–—~～至]\s*(\d+(?:\.\d+)?))?\s*k(?![a-z])/i.exec(text);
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

  function normalizeAnnotation(raw, fallbackIndex = 0) {
    if (!raw || typeof raw !== 'object') return null;
    const quote = trimmedString(raw.quote);
    const note = trimmedString(raw.note);
    if (!quote && !note) return null;

    return {
      id: trimmedString(raw.id) || `ann-${Date.now()}-${fallbackIndex}`,
      quote,
      note,
      color: ['amber', 'green', 'red'].includes(raw.color) ? raw.color : 'amber',
      createdAt: Number.isFinite(raw.createdAt) ? raw.createdAt : Date.now(),
    };
  }

  function normalizeJobRecord(raw, fallbackId = '') {
    const id = trimmedString(raw?.id) || trimmedString(fallbackId);
    if (!id) return null;

    const stage = isJobStage(raw?.stage) ? raw.stage : 'saved';
    const createdAt = Number.isFinite(raw?.createdAt) ? raw.createdAt : Date.now();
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
        const annotation = normalizeAnnotation(item, index);
        if (annotation) annotations.push(annotation);
      });
    }

    const detailUrl = id.startsWith('manual-') || id.startsWith('demo-') ? '' : `${origin}/job_detail/${id}.html`;
    return {
      id,
      title: trimmedString(raw?.title),
      company: trimmedString(raw?.company),
      salary: trimmedString(raw?.salary),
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
      .replace(/[\s-]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .replace(/^(.{48}).+/u, '$1')
      .replace(/-+$/, '');
    return `${base || '岗位档案'}-${record.id.slice(0, 6)}.md`;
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
    return jobs.sort((a, b) => b.updatedAt - a.updatedAt);
  }

  function memoSummary(memo) {
    return memo.replace(/\s+/g, ' ').replace(/^(.{80}).+/u, '$1…');
  }

  function renderSummaryMarkdown(records) {
    const jobs = sortedJobRecords(records);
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
        const filename = encodeURIComponent(jobMarkdownFilename(job)).replace(/[()]/g, char => char === '(' ? '%28' : '%29');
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

  const BACKUP_SCHEMA_VERSION = 2;
  const BACKUP_SETTINGS = new Set([
    'hideSeen', 'showManualHidden', 'exclude', 'includeAreas', 'excludeAreas',
    'presets', 'tabFilters', 'highlightRules', 'blockedCompanies', 'greetingTemplates',
  ]);
  const BACKUP_RECORD_KEY = /^(job|seen|hidden):/;

  function isBackupKey(key) {
    return BACKUP_SETTINGS.has(key) || BACKUP_RECORD_KEY.test(key);
  }

  function exportBackupPayload(allStorage) {
    const data = Object.fromEntries(Object.entries(allStorage).filter(([key]) => isBackupKey(key)));
    return { app: 'newgang-boss-helper', schemaVersion: BACKUP_SCHEMA_VERSION, exportedAt: Date.now(), data };
  }

  function isPlainObject(value) {
    if (value === null || typeof value !== 'object') return false;
    const proto = Object.getPrototypeOf(value);
    return proto === null || (
      Object.hasOwn(proto, 'constructor') && typeof proto.constructor === 'function' &&
      Function.prototype.toString.call(proto.constructor) === Function.prototype.toString.call(Object)
    );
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

  function normalizeBackupCardState(value) {
    if (Number.isFinite(value)) return value;
    if (!isPlainObject(value) || !Number.isFinite(value.ts)) return undefined;
    const card = { ts: value.ts };
    for (const key of ['title', 'company', 'salary', 'area', 'url']) {
      if (typeof value[key] === 'string') card[key] = value[key];
    }
    return card;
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

    let source = raw;
    if (Object.hasOwn(raw, 'data')) {
      if (!isPlainObject(raw.data)) return { ok: false, error: '备份的 data 字段必须是 JSON 对象。' };
      source = raw.data;
    } else if (!Object.keys(raw).some(isBackupKey)) {
      return { ok: false, error: '未找到可识别的「新岗」备份数据。' };
    }

    const data = {};
    const stats = { jobs: 0, hidden: 0, seen: 0, tabs: 0, presets: 0 };
    for (const [key, value] of Object.entries(source)) {
      if (BACKUP_SETTINGS.has(key)) {
        const setting = normalizeBackupSetting(key, value);
        if (setting !== undefined) data[key] = setting;
        continue;
      }

      const match = BACKUP_RECORD_KEY.exec(key);
      if (!match) continue;
      const [, kind] = match;
      const id = key.slice(match[0].length);
      if (!id.trim()) continue;
      if (kind === 'job') {
        if (!isPlainObject(value)) continue;
        const job = normalizeJobRecord(value, id);
        if (job.id !== id) continue;
        data[key] = job;
        stats.jobs++;
      } else {
        const card = normalizeBackupCardState(value);
        if (card === undefined) continue;
        data[key] = card;
        stats[kind]++;
      }
    }
    stats.tabs = data.tabFilters ? Object.keys(data.tabFilters).length : 0;
    stats.presets = data.presets?.length ?? 0;
    return { ok: true, data, stats };
  }

  globalThis.JobCore = {
    jobId, parseTerms, pageKind, searchUrl, summary, excluded,
    areaMatchesTerm, areaFiltered, presetKey, presetSummary,
    EXPERIENCE_OPTIONS, DEGREE_OPTIONS, ACTIVITY_OPTIONS, DEFAULT_HIGHLIGHT_RULES, DEFAULT_GREETING_TEMPLATES,
    parseActivityRank, activityThresholdRank, isLowActivity, normalizeCompanyName, isCompanyBlocked,
    normalizeHighlightRules, normalizeGreetingTemplates, renderGreetingTemplate,
    emptyTabFilter, normalizeTabFilter, countActiveFilterDimensions, hasActiveFilter, resolveTabFilter,
    parseSalaryRange, normalizeExperienceTag, normalizeDegreeTag, cardFilterReason,
    JOB_STAGES, JOB_STAGE_MAP, jobStageLabel, normalizeAnnotation, normalizeJobRecord, transitionJobStage,
    jobMarkdownFilename, formatDateTime, renderJobMarkdown, renderSummaryMarkdown, renderSummaryCsv,
    DEMO_JOB_RECORDS, BACKUP_SCHEMA_VERSION, exportBackupPayload, parseBackupPayload,
  };
})();
