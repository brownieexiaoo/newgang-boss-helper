// Strict BOSS resume JSON Schema v2 (with legacy v1 migration), PDF plain-text formatter,
// multi-envelope JSON extractor, schema validator, and repair prompt builder.
// Pure ESM, zero browser or Node-only dependencies (runs in extension & Node 20+).

export const SCHEMA_VERSION = 'boss-resume/v2';
export const LEGACY_SCHEMA_VERSION = 'boss-resume/v1';

export const LIMITS = Object.freeze({
  maxPdfBytes: 20 * 1024 * 1024,
  maxPdfPages: 30,
  pdfTimeoutMs: 30000,
  maxResumeChars: 60000,
  maxRetries: 2,
  agentTimeoutMs: 90000,
});

export const BOSS_RESUME_JSON_SCHEMA = Object.freeze({
  type: 'object',
  additionalProperties: false,
  required: [
    'schemaVersion',
    'advantage',
    'skills',
    'works',
    'projects',
    'educations',
    'certificates',
    'volunteers',
    'notes',
  ],
  properties: {
    schemaVersion: {
      type: 'string',
      enum: [SCHEMA_VERSION],
    },
    advantage: {
      type: 'string',
      description: '个人优势/自我评价纯文本，没有则为空字符串',
    },
    skills: {
      type: 'string',
      description: '专业技能/能力清单纯文本（对应 BOSS 专业技能板块），没有则为空字符串',
    },
    works: {
      type: 'array',
      maxItems: 20,
      items: {
        type: 'object',
        additionalProperties: false,
        required: [
          'company',
          'role',
          'department',
          'industry',
          'startDate',
          'endDate',
          'isInternship',
          'skills',
          'content',
        ],
        properties: {
          company: { type: 'string' },
          role: { type: 'string' },
          department: { type: 'string' },
          industry: { type: 'string' },
          startDate: { type: 'string' },
          endDate: { type: 'string' },
          isInternship: { type: 'boolean' },
          skills: {
            type: 'array',
            maxItems: 10,
            items: { type: 'string' },
          },
          content: { type: 'string' },
        },
      },
    },
    projects: {
      type: 'array',
      maxItems: 25,
      items: {
        type: 'object',
        additionalProperties: false,
        required: ['name', 'role', 'url', 'startDate', 'endDate', 'description', 'achievements'],
        properties: {
          name: { type: 'string' },
          role: { type: 'string' },
          url: { type: 'string' },
          startDate: { type: 'string' },
          endDate: { type: 'string' },
          description: { type: 'string' },
          achievements: { type: 'string' },
        },
      },
    },
    educations: {
      type: 'array',
      maxItems: 10,
      items: {
        type: 'object',
        additionalProperties: false,
        required: ['school', 'major', 'degree', 'educationType', 'startDate', 'endDate', 'experience'],
        properties: {
          school: { type: 'string' },
          major: { type: 'string' },
          degree: { type: 'string' },
          educationType: {
            type: 'string',
            description: '教育类型，仅允许 "全日制"、"非全日制" 或空字符串 ""',
          },
          startDate: { type: 'string' },
          endDate: { type: 'string' },
          experience: { type: 'string' },
        },
      },
    },
    certificates: {
      type: 'array',
      maxItems: 20,
      items: { type: 'string' },
    },
    volunteers: {
      type: 'array',
      maxItems: 10,
      items: {
        type: 'object',
        additionalProperties: false,
        required: ['organization', 'role', 'startDate', 'endDate', 'description'],
        properties: {
          organization: { type: 'string' },
          role: { type: 'string' },
          startDate: { type: 'string' },
          endDate: { type: 'string' },
          description: { type: 'string' },
        },
      },
    },
    notes: {
      type: 'array',
      maxItems: 20,
      items: { type: 'string' },
    },
  },
});

const PDF_ERRORS = {
  empty: '文件为空，请选择有效的 PDF 简历。',
  invalid_pdf: '未检测到有效的 PDF 文件头，请选择真正的 PDF 文件。',
  encrypted: '该 PDF 已加密，请解除密码保护后再试。',
  permission_denied: '该 PDF 禁止提取文字，请换用可复制版本。',
  corrupted: 'PDF 文件损坏或无法解析，请换一份文件。',
  timeout: 'PDF 读取超时（超过 30 秒），请缩小文件后重试。',
  cancelled: '已取消解析。',
  page_limit: 'PDF 超过 30 页上限，请精简后再试。',
  size_limit: 'PDF 超过 20 MiB 上限，请压缩后再试。',
  unknown: 'PDF 读取失败，请换一份文件重试。',
};

export function validatePdfBuffer(bytes) {
  const data =
    bytes instanceof Uint8Array
      ? bytes
      : bytes instanceof ArrayBuffer
        ? new Uint8Array(bytes)
        : null;
  const byteLength = data?.byteLength ?? 0;
  let code = '';
  if (!data) code = 'invalid_pdf';
  else if (!byteLength) code = 'empty';
  else if (byteLength > LIMITS.maxPdfBytes) code = 'size_limit';
  else {
    const end = Math.min(byteLength, 1024) - 5;
    let found = false;
    for (let i = 0; i <= end; i += 1) {
      if (
        data[i] === 37 &&
        data[i + 1] === 80 &&
        data[i + 2] === 68 &&
        data[i + 3] === 70 &&
        data[i + 4] === 45
      ) {
        found = true;
        break;
      }
    }
    if (!found) code = 'invalid_pdf';
  }
  return { ok: !code, code, message: code ? PDF_ERRORS[code] : '', byteLength };
}

export function classifyPdfError(err) {
  let code = String(err?.code ?? '').toLowerCase();
  if (!Object.hasOwn(PDF_ERRORS, code)) {
    const text = `${code} ${err?.name ?? ''} ${err?.message ?? err ?? ''}`;
    if (/password|encrypt|密码|加密/i.test(text)) code = 'encrypted';
    else if (/permission|forbidden|not allowed|禁止提取|权限/i.test(text)) code = 'permission_denied';
    else if (/page.?limit|超过.*页/i.test(text)) code = 'page_limit';
    else if (/size.?limit|超过.*(?:MiB|MB)/i.test(text)) code = 'size_limit';
    else if (/timeout|timed?\s*out|超时/i.test(text)) code = 'timeout';
    else if (/abort|cancel|取消/i.test(text)) code = 'cancelled';
    else if (/invalidpdf|formaterror|corrupt|损坏/i.test(text)) code = 'corrupted';
    else code = 'unknown';
  }
  return { code, message: PDF_ERRORS[code] };
}

function normalizeRotation(rotation) {
  const angle = ((Number(rotation ?? 0) % 360) + 360) % 360;
  return angle === 90 || angle === 180 || angle === 270 ? angle : 0;
}

function pdfPoint(x, y, width, height, rotation) {
  if (rotation === 90) return [y, x];
  if (rotation === 180) return [width - x, y];
  if (rotation === 270) return [height - y, width - x];
  return [x, height - y];
}

function suspectedGarbled(text) {
  if (/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f-\u009f\uE000-\uF8FF\uFFFD]/u.test(text)) {
    return true;
  }
  let visible = 0;
  let questionable = 0;
  for (const ch of text) {
    if (/\s/u.test(ch)) continue;
    visible += 1;
    if (
      !/[\p{L}\p{M}\p{N}\p{P}\p{Sc}\u2100-\u214F\u2460-\u24FF\u25A0-\u25FF＋+=~×÷<>≤≥℃°]/u.test(ch) ||
      /[~`^|¦@#\\]/u.test(ch)
    ) {
      questionable += 1;
    }
  }
  return visible >= 6 && questionable / visible > 0.42;
}

/**
 * Convert PDF.js extracted page items into clean, readable plain text for an LLM agent.
 * Keeps page boundaries so the model has full context without regex section guessing.
 */
export function extractPlainTextFromPdfPages(pages) {
  const emptyPages = [];
  const garbledPages = [];
  const blocks = [];

  const sorted = [...(Array.isArray(pages) ? pages : [])].sort(
    (a, b) => (a.pageNumber ?? 0) - (b.pageNumber ?? 0)
  );

  for (let idx = 0; idx < sorted.length; idx += 1) {
    const page = sorted[idx];
    const pageNumber = page.pageNumber ?? idx + 1;
    const width = Number(page.width) || 0;
    const height = Number(page.height) || 0;
    const rotation = normalizeRotation(page.rotation);

    const atoms = [];
    for (const item of page.items ?? []) {
      const str = typeof item?.str === 'string' ? item.str : typeof item?.text === 'string' ? item.text : '';
      if (!str) continue;
      let x = 0;
      let y = 0;
      let fontSize = 12;
      if (Array.isArray(item.transform)) {
        const [, , c, d, tx, ty] = item.transform;
        const ascent = Math.hypot(c, d);
        fontSize = Math.abs(Number(item.height)) || (ascent > 1 ? ascent : 12);
        [x, y] = pdfPoint(tx, ty, width, height, rotation);
      } else if (Number.isFinite(item.x) && Number.isFinite(item.y)) {
        fontSize = Math.abs(Number(item.fontSize ?? item.height)) || 12;
        [x, y] = pdfPoint(item.x, item.y, width, height, rotation);
      }
      atoms.push({ str, x, y, fontSize, hasEOL: item.hasEOL === true });
    }

    atoms.sort((a, b) => a.y - b.y || a.x - b.x);
    const rows = [];
    for (const atom of atoms) {
      const last = rows.at(-1);
      if (last && Math.abs(last.y - atom.y) <= Math.max(2, Math.min(last.fontSize, atom.fontSize) * 0.35)) {
        last.atoms.push(atom);
      } else {
        rows.push({ y: atom.y, fontSize: atom.fontSize, atoms: [atom] });
      }
    }

    const lines = rows
      .map((row) => {
        row.atoms.sort((a, b) => a.x - b.x);
        let out = '';
        for (let i = 0; i < row.atoms.length; i += 1) {
          const cur = row.atoms[i];
          if (i > 0) {
            const prev = row.atoms[i - 1];
            const gap = cur.x - prev.x;
            if (gap > cur.fontSize * 3 && !out.endsWith('  ')) out += '  ';
            else if (!out.endsWith(' ') && !cur.str.startsWith(' ') && /[A-Za-z0-9]$/.test(out) && /^[A-Za-z0-9]/.test(cur.str)) {
              out += ' ';
            }
          }
          out += cur.str;
        }
        return out.trim();
      })
      .filter(Boolean);

    const pageText = lines.join('\n').trim();
    if (!pageText) {
      emptyPages.push(pageNumber);
    } else {
      if (suspectedGarbled(pageText)) garbledPages.push(pageNumber);
      blocks.push(`=== 第 ${pageNumber} 页 ===\n${pageText}`);
    }
  }

  const text = blocks.join('\n\n').trim();
  return {
    text,
    pageCount: sorted.length,
    emptyPages,
    garbledPages,
    noText: text.length === 0,
    suspectedGarbled: garbledPages.length > 0,
  };
}

const PRESENT_RE = /^(?:至今|现在|目前|present|current|now)$/i;

export function normalizeDateField(raw) {
  const s = String(raw ?? '').normalize('NFKC').trim();
  if (!s) return '';
  if (PRESENT_RE.test(s)) return '至今';
  const ym = /^(\d{4})\s*[./年-]\s*(\d{1,2})\s*月?$/.exec(s);
  if (ym) {
    const year = Number(ym[1]);
    const month = Number(ym[2]);
    if (year >= 1970 && year <= 2100 && month >= 1 && month <= 12) {
      return `${ym[1]}-${String(month).padStart(2, '0')}`;
    }
    return null;
  }
  const y = /^(\d{4})\s*年?$/.exec(s);
  if (y) {
    const year = Number(y[1]);
    if (year >= 1970 && year <= 2100) return y[1];
    return null;
  }
  return null;
}

function normalizeHttpUrl(raw) {
  const s = String(raw ?? '').trim();
  if (!s) return '';
  const candidate = /^(?:https?:)\/\//i.test(s)
    ? s
    : /^(?:github\.com|gitee\.com|gitlab\.com|www\.)\S+$/i.test(s)
      ? `https:${'//'+s}`
      : '';
  if (!candidate) return null;
  try {
    const url = new URL(candidate);
    if (url.protocol === 'http:' || url.protocol === 'https:') return url.href;
  } catch {
    // Invalid URL
  }
  return null;
}

function cleanString(val) {
  if (typeof val !== 'string') return '';
  return val
    .replace(/\r\n?/g, '\n')
    .trim();
}

function flagOversized(value, maxLen, label, warnings) {
  if (value.length > maxLen) {
    warnings.push(`${label}长度超出建议上限（${value.length}/${maxLen} 字），已保留原文，请在填入前微调精简`);
  }
  return value;
}

function checkAllowedKeys(obj, allowed, path, errors) {
  const allowedSet = new Set(allowed);
  for (const key of Object.keys(obj)) {
    if (!allowedSet.has(key)) {
      errors.push({ path: `${path}.${key}`, code: 'unexpected_key', message: `存在未定义字段 ${key}` });
    }
  }
}

function parseDateComparable(norm) {
  if (!norm || norm === '至今') return null;
  const parts = norm.split('-');
  return { year: Number(parts[0]), month: parts[1] ? Number(parts[1]) : null };
}

function validateDatePair(startRaw, endRaw, base, errors) {
  const startDate = typeof startRaw === 'string' ? normalizeDateField(startRaw) : '';
  const endDate = typeof endRaw === 'string' ? normalizeDateField(endRaw) : '';
  if (startDate === null || startDate === '至今') {
    errors.push({
      path: `${base}.startDate`,
      code: 'invalid_date',
      message: `startDate 格式无效（应为 YYYY-MM 或 YYYY）：${startRaw}`,
    });
  }
  if (endDate === null) {
    errors.push({
      path: `${base}.endDate`,
      code: 'invalid_date',
      message: `endDate 格式无效（应为 YYYY-MM、YYYY 或 至今）：${endRaw}`,
    });
  }
  if (startDate && endDate && startDate !== '至今' && endDate !== '至今') {
    const s = parseDateComparable(startDate);
    const e = parseDateComparable(endDate);
    if (s && e && (s.year > e.year || (s.year === e.year && s.month !== null && e.month !== null && s.month > e.month))) {
      errors.push({
        path: `${base}.endDate`,
        code: 'invalid_date_order',
        message: `结束时间（${endDate}）不能早于开始时间（${startDate}）`,
      });
    }
  }
  return { startDate: startDate && startDate !== '至今' ? startDate : '', endDate: endDate ?? '' };
}

const EDUCATION_TYPES = new Set(['全日制', '非全日制', '']);

/**
 * Strictly validate and normalize an agent-produced JSON object against boss-resume/v2
 * (with strict migration support for legacy boss-resume/v1 payloads).
 * Returns { ok, data, errors, warnings }.
 */
export function validateResumePayload(input) {
  const errors = [];
  const warnings = [];

  if (!input || typeof input !== 'object' || Array.isArray(input)) {
    return {
      ok: false,
      data: null,
      errors: [{ path: '$', code: 'not_object', message: '根节点必须是 JSON 对象' }],
      warnings,
    };
  }

  const isLegacyV1 = input.schemaVersion === LEGACY_SCHEMA_VERSION;
  const isV2 = input.schemaVersion === SCHEMA_VERSION;

  if (!isV2 && !isLegacyV1) {
    errors.push({
      path: '$.schemaVersion',
      code: 'invalid_version',
      message: `schemaVersion 必须为 "${SCHEMA_VERSION}"（或兼容的 "${LEGACY_SCHEMA_VERSION}"）`,
    });
  }

  const rootKeys = isLegacyV1
    ? ['schemaVersion', 'advantage', 'works', 'projects', 'educations', 'notes']
    : [
        'schemaVersion',
        'advantage',
        'skills',
        'works',
        'projects',
        'educations',
        'certificates',
        'volunteers',
        'notes',
      ];
  checkAllowedKeys(input, rootKeys, '$', errors);

  const requiredStrings = isLegacyV1 ? ['advantage'] : ['advantage', 'skills'];
  for (const strKey of requiredStrings) {
    if (typeof input[strKey] !== 'string') {
      errors.push({ path: `$.${strKey}`, code: 'invalid_type', message: `${strKey} 必须是字符串` });
    }
  }
  const requiredArrays = isLegacyV1
    ? ['works', 'projects', 'educations', 'notes']
    : ['works', 'projects', 'educations', 'certificates', 'volunteers', 'notes'];
  for (const arrKey of requiredArrays) {
    if (!Array.isArray(input[arrKey])) {
      errors.push({ path: `$.${arrKey}`, code: 'invalid_type', message: `${arrKey} 必须是数组` });
    }
  }

  if (errors.length > 0) {
    return { ok: false, data: null, errors, warnings };
  }

  const rawCertificates = isLegacyV1 ? [] : input.certificates;
  const rawVolunteers = isLegacyV1 ? [] : input.volunteers;
  const rawSkills = isLegacyV1 ? '' : input.skills;

  if (input.works.length > 20) errors.push({ path: '$.works', code: 'too_many', message: 'works 不能超过 20 条' });
  if (input.projects.length > 25) errors.push({ path: '$.projects', code: 'too_many', message: 'projects 不能超过 25 条' });
  if (input.educations.length > 10) errors.push({ path: '$.educations', code: 'too_many', message: 'educations 不能超过 10 条' });
  if (rawCertificates.length > 20) errors.push({ path: '$.certificates', code: 'too_many', message: 'certificates 不能超过 20 条' });
  if (rawVolunteers.length > 10) errors.push({ path: '$.volunteers', code: 'too_many', message: 'volunteers 不能超过 10 条' });
  if (input.notes.length > 20) errors.push({ path: '$.notes', code: 'too_many', message: 'notes 不能超过 20 条' });

  const workKeys = isLegacyV1
    ? ['company', 'role', 'department', 'industry', 'startDate', 'endDate', 'isInternship', 'content', 'achievements']
    : ['company', 'role', 'department', 'industry', 'startDate', 'endDate', 'isInternship', 'skills', 'content'];
  const works = input.works.map((item, idx) => {
    const base = `$.works[${idx}]`;
    if (!item || typeof item !== 'object' || Array.isArray(item)) {
      errors.push({ path: base, code: 'not_object', message: '工作经历条目必须是对象' });
      return null;
    }
    checkAllowedKeys(item, workKeys, base, errors);
    for (const k of workKeys) {
      if (k === 'isInternship') {
        if (typeof item[k] !== 'boolean') {
          errors.push({ path: `${base}.${k}`, code: 'invalid_type', message: 'isInternship 必须是布尔值' });
        }
      } else if (k === 'skills') {
        if (!Array.isArray(item[k])) {
          errors.push({ path: `${base}.skills`, code: 'invalid_type', message: 'skills 必须是字符串数组' });
        } else {
          if (item[k].length > 10) {
            errors.push({ path: `${base}.skills`, code: 'too_many', message: '单段工作经历 skills 不能超过 10 个' });
          }
          for (let si = 0; si < item[k].length; si += 1) {
            if (typeof item[k][si] !== 'string') {
              errors.push({ path: `${base}.skills[${si}]`, code: 'invalid_type', message: 'skills 元素必须是字符串' });
            }
          }
        }
      } else if (typeof item[k] !== 'string') {
        errors.push({ path: `${base}.${k}`, code: 'invalid_type', message: `${k} 必须是字符串` });
      }
    }
    const { startDate, endDate } = validateDatePair(item.startDate, item.endDate, base, errors);
    if (typeof item.company === 'string' && !item.company.trim() && typeof item.role === 'string' && !item.role.trim()) {
      errors.push({ path: base, code: 'empty_entry', message: '工作经历至少需包含 company 或 role' });
    }
    const workLabel = `工作经历 #${idx + 1}`;
    const workSkills = !isLegacyV1 && Array.isArray(item.skills)
      ? item.skills
          .filter((s) => typeof s === 'string' && s.trim())
          .map((s, si) => flagOversized(cleanString(s), 40, `${workLabel} 技能 #${si + 1}`, warnings))
          .slice(0, 10)
      : [];
    const baseContent = cleanString(item.content);
    const legacyAchievements = isLegacyV1 ? cleanString(item.achievements) : '';
    const mergedContent = legacyAchievements
      ? (baseContent ? `${baseContent}\n${legacyAchievements}` : legacyAchievements)
      : baseContent;
    return {
      company: flagOversized(cleanString(item.company), 120, `${workLabel} 公司名称`, warnings),
      role: flagOversized(cleanString(item.role), 80, `${workLabel} 职位名称`, warnings),
      department: flagOversized(cleanString(item.department), 80, `${workLabel} 所属部门`, warnings),
      industry: flagOversized(cleanString(item.industry), 80, `${workLabel} 所属行业`, warnings),
      startDate,
      endDate,
      isInternship: Boolean(item.isInternship),
      skills: workSkills,
      content: flagOversized(mergedContent, 4000, `${workLabel} 工作内容`, warnings),
    };
  });

  const projectKeys = ['name', 'role', 'url', 'startDate', 'endDate', 'description', 'achievements'];
  const projects = input.projects.map((item, idx) => {
    const base = `$.projects[${idx}]`;
    if (!item || typeof item !== 'object' || Array.isArray(item)) {
      errors.push({ path: base, code: 'not_object', message: '项目经历条目必须是对象' });
      return null;
    }
    checkAllowedKeys(item, projectKeys, base, errors);
    for (const k of projectKeys) {
      if (typeof item[k] !== 'string') {
        errors.push({ path: `${base}.${k}`, code: 'invalid_type', message: `${k} 必须是字符串` });
      }
    }
    const { startDate, endDate } = validateDatePair(item.startDate, item.endDate, base, errors);
    let normalizedUrl = '';
    const projLabel = `项目经历 #${idx + 1}`;
    if (typeof item.url === 'string' && item.url.trim()) {
      const checked = normalizeHttpUrl(item.url);
      if (checked === null) {
        warnings.push(`项目「${cleanString(item.name).slice(0, 40) || idx + 1}」的链接非标准 HTTP(S) 地址，已留空`);
      } else {
        normalizedUrl = checked;
      }
    }
    if (typeof item.name === 'string' && !item.name.trim()) {
      errors.push({ path: `${base}.name`, code: 'empty_entry', message: '项目经历必须包含 name' });
    }
    return {
      name: flagOversized(cleanString(item.name), 120, `${projLabel} 项目名称`, warnings),
      role: flagOversized(cleanString(item.role), 80, `${projLabel} 项目角色`, warnings),
      url: normalizedUrl,
      startDate,
      endDate,
      description: flagOversized(cleanString(item.description), 4000, `${projLabel} 项目描述`, warnings),
      achievements: flagOversized(cleanString(item.achievements), 2000, `${projLabel} 项目业绩`, warnings),
    };
  });

  const eduKeys = isLegacyV1
    ? ['school', 'major', 'degree', 'startDate', 'endDate', 'experience']
    : ['school', 'major', 'degree', 'educationType', 'startDate', 'endDate', 'experience'];
  const educations = input.educations.map((item, idx) => {
    const base = `$.educations[${idx}]`;
    if (!item || typeof item !== 'object' || Array.isArray(item)) {
      errors.push({ path: base, code: 'not_object', message: '教育经历条目必须是对象' });
      return null;
    }
    checkAllowedKeys(item, eduKeys, base, errors);
    for (const k of eduKeys) {
      if (typeof item[k] !== 'string') {
        errors.push({ path: `${base}.${k}`, code: 'invalid_type', message: `${k} 必须是字符串` });
      }
    }
    const { startDate, endDate } = validateDatePair(item.startDate, item.endDate, base, errors);
    const eduType = isLegacyV1 ? '' : typeof item.educationType === 'string' ? item.educationType.trim() : '';
    if (!isLegacyV1 && typeof item.educationType === 'string' && !EDUCATION_TYPES.has(eduType)) {
      errors.push({
        path: `${base}.educationType`,
        code: 'invalid_enum',
        message: `educationType 必须为 "全日制"、"非全日制" 或 ""`,
      });
    }
    if (typeof item.school === 'string' && !item.school.trim()) {
      errors.push({ path: `${base}.school`, code: 'empty_entry', message: '教育经历必须包含 school' });
    }
    const eduLabel = `教育经历 #${idx + 1}`;
    return {
      school: flagOversized(cleanString(item.school), 120, `${eduLabel} 学校名称`, warnings),
      major: flagOversized(cleanString(item.major), 120, `${eduLabel} 专业`, warnings),
      degree: flagOversized(cleanString(item.degree), 40, `${eduLabel} 学历`, warnings),
      educationType: EDUCATION_TYPES.has(eduType) ? eduType : '',
      startDate,
      endDate,
      experience: flagOversized(cleanString(item.experience), 2000, `${eduLabel} 在校经历`, warnings),
    };
  });

  const certificates = [];
  for (let i = 0; i < rawCertificates.length; i += 1) {
    if (typeof rawCertificates[i] !== 'string') {
      errors.push({ path: `$.certificates[${i}]`, code: 'invalid_type', message: 'certificates 元素必须是字符串' });
    } else if (rawCertificates[i].trim()) {
      certificates.push(flagOversized(cleanString(rawCertificates[i]), 100, `资格证书 #${i + 1}`, warnings));
    }
  }

  const volKeys = ['organization', 'role', 'startDate', 'endDate', 'description'];
  const volunteers = rawVolunteers.map((item, idx) => {
    const base = `$.volunteers[${idx}]`;
    if (!item || typeof item !== 'object' || Array.isArray(item)) {
      errors.push({ path: base, code: 'not_object', message: '志愿者/社团经历条目必须是对象' });
      return null;
    }
    checkAllowedKeys(item, volKeys, base, errors);
    for (const k of volKeys) {
      if (typeof item[k] !== 'string') {
        errors.push({ path: `${base}.${k}`, code: 'invalid_type', message: `${k} 必须是字符串` });
      }
    }
    const { startDate, endDate } = validateDatePair(item.startDate, item.endDate, base, errors);
    if (typeof item.organization === 'string' && !item.organization.trim()) {
      errors.push({ path: `${base}.organization`, code: 'empty_entry', message: '志愿者/社团经历必须包含 organization' });
    }
    const volLabel = `志愿者/社团经历 #${idx + 1}`;
    return {
      organization: flagOversized(cleanString(item.organization), 120, `${volLabel} 组织名称`, warnings),
      role: flagOversized(cleanString(item.role), 80, `${volLabel} 担任角色`, warnings),
      startDate,
      endDate,
      description: flagOversized(cleanString(item.description), 2000, `${volLabel} 经历描述`, warnings),
    };
  });

  const notes = [];
  for (let i = 0; i < input.notes.length; i += 1) {
    if (typeof input.notes[i] !== 'string') {
      errors.push({ path: `$.notes[${i}]`, code: 'invalid_type', message: 'notes 元素必须是字符串' });
    } else if (input.notes[i].trim()) {
      notes.push(cleanString(input.notes[i]));
    }
  }

  const advantage = flagOversized(cleanString(input.advantage), 4000, '个人优势', warnings);
  const skills = flagOversized(cleanString(rawSkills), 3000, '专业技能', warnings);
  if (
    errors.length === 0 &&
    !advantage &&
    !skills &&
    works.length === 0 &&
    projects.length === 0 &&
    educations.length === 0 &&
    certificates.length === 0 &&
    volunteers.length === 0
  ) {
    errors.push({
      path: '$',
      code: 'empty_resume',
      message: '未提取到任何有效简历内容（各板块均为空）',
    });
  }

  if (errors.length > 0) {
    return { ok: false, data: null, errors, warnings };
  }

  return {
    ok: true,
    data: {
      schemaVersion: SCHEMA_VERSION,
      advantage,
      skills,
      works,
      projects,
      educations,
      certificates,
      volunteers,
      notes,
    },
    errors: [],
    warnings,
  };
}

function tryJsonParse(str) {
  try {
    return { ok: true, value: JSON.parse(str) };
  } catch (err) {
    return { ok: false, error: err };
  }
}

function extractBalancedJsonObjects(text) {
  const candidates = [];
  let start = -1;
  let depth = 0;
  let inString = false;
  let escaped = false;

  for (let i = 0; i < text.length; i += 1) {
    const ch = text[i];
    if (inString) {
      if (escaped) escaped = false;
      else if (ch === '\\') escaped = true;
      else if (ch === '"') inString = false;
      continue;
    }
    if (ch === '"') {
      inString = true;
      continue;
    }
    if (ch === '{') {
      if (depth === 0) start = i;
      depth += 1;
    } else if (ch === '}') {
      if (depth > 0) {
        depth -= 1;
        if (depth === 0 && start !== -1) {
          candidates.push(text.slice(start, i + 1));
          start = -1;
        }
      }
    }
  }
  return candidates;
}

/**
 * Unwrap common Agent CLI / ACP envelopes (claude --output-format json, agy json,
 * codex exec --json JSONL, opencode run --format json JSONL, or fenced markdown)
 * and strictly validate against boss-resume/v1.
 */
export function extractAndValidateResumeJson(rawOutput) {
  const raw = String(rawOutput ?? '').trim();
  if (!raw) {
    return {
      ok: false,
      data: null,
      errors: [{ path: '$', code: 'empty_output', message: '模型未返回任何输出' }],
      warnings: [],
    };
  }

  const candidateTexts = [];

  // 1. Direct JSON or CLI single-object envelope
  const direct = tryJsonParse(raw);
  if (direct.ok) {
    const v = direct.value;
    if (!v || typeof v !== 'object' || Array.isArray(v)) {
      return validateResumePayload(v);
    }
    if (v.schemaVersion === SCHEMA_VERSION || v.schemaVersion === LEGACY_SCHEMA_VERSION) {
      return validateResumePayload(v);
    }
    if (v.structured_output && typeof v.structured_output === 'object') {
      return validateResumePayload(v.structured_output);
    }
    const envelopeFields = ['result', 'response', 'output', 'text', 'content', 'message'];
    let matchedEnvelope = false;
    for (const field of envelopeFields) {
      if (typeof v[field] === 'string' && v[field].trim()) {
        matchedEnvelope = true;
        candidateTexts.push(v[field].trim());
      } else if (v[field] && typeof v[field] === 'object' && !Array.isArray(v[field]) && Object.hasOwn(v[field], 'schemaVersion')) {
        return validateResumePayload(v[field]);
      }
    }
    if (!matchedEnvelope) {
      return validateResumePayload(v);
    }
  }

  // 2. JSONL stream (codex exec --json / opencode run --format json / stream-json)
  if (!direct.ok && raw.includes('\n')) {
    const lines = raw.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
    const jsonlParts = [];
    for (const line of lines) {
      if (!line.startsWith('{')) continue;
      const parsed = tryJsonParse(line);
      if (!parsed.ok || !parsed.value || typeof parsed.value !== 'object' || Array.isArray(parsed.value)) continue;
      const ev = parsed.value;
      if (ev.schemaVersion === SCHEMA_VERSION || ev.schemaVersion === LEGACY_SCHEMA_VERSION) {
        return validateResumePayload(ev);
      }
      if (ev.structured_output && typeof ev.structured_output === 'object') {
        return validateResumePayload(ev.structured_output);
      }
      if (typeof ev.item?.text === 'string') jsonlParts.push(ev.item.text);
      if (typeof ev.part?.text === 'string') jsonlParts.push(ev.part.text);
      if (typeof ev.text === 'string') jsonlParts.push(ev.text);
      if (typeof ev.result === 'string') jsonlParts.push(ev.result);
      if (typeof ev.delta === 'string') jsonlParts.push(ev.delta);
      if (typeof ev.content === 'string') jsonlParts.push(ev.content);
    }
    if (jsonlParts.length > 0) {
      candidateTexts.push(jsonlParts.at(-1));
      candidateTexts.push(jsonlParts.join(''));
    }
  }

  if (!direct.ok) candidateTexts.push(raw);

  let lastValidation = null;
  for (const text of candidateTexts) {
    // 3. Whole text as JSON (strictly reject non-object roots like arrays)
    const whole = tryJsonParse(text);
    if (whole.ok) {
      const checked = validateResumePayload(whole.value);
      if (checked.ok) return checked;
      lastValidation = checked;
      continue;
    }

    // 4. Fenced ```json ... ``` blocks
    const fencedMatches = [...text.matchAll(/```(?:json)?\s*([\s\S]*?)```/gi)];
    if (fencedMatches.length > 0) {
      const validFenced = [];
      for (const m of fencedMatches) {
        const parsed = tryJsonParse(m[1].trim());
        if (!parsed.ok) continue;
        const checked = validateResumePayload(parsed.value);
        if (checked.ok) validFenced.push(checked);
        else lastValidation = checked;
      }
      if (validFenced.length === 1) return validFenced[0];
      if (validFenced.length > 1) {
        return {
          ok: false,
          data: null,
          errors: [{ path: '$', code: 'ambiguous_json', message: '输出包含多个冲突的 JSON 代码块，仅允许返回一个对象' }],
          warnings: [],
        };
      }
      continue;
    }

    // 5. Balanced JSON object scan for plain prose wrappers (require exactly one valid resume object)
    const objects = extractBalancedJsonObjects(text);
    const validObjects = [];
    for (const rawObj of objects) {
      const parsed = tryJsonParse(rawObj);
      if (!parsed.ok) continue;
      const checked = validateResumePayload(parsed.value);
      if (checked.ok) validObjects.push(checked);
      else if (!lastValidation || rawObj.includes('schemaVersion')) {
        lastValidation = checked;
      }
    }
    if (validObjects.length === 1) return validObjects[0];
    if (validObjects.length > 1) {
      return {
        ok: false,
        data: null,
        errors: [{ path: '$', code: 'ambiguous_json', message: '输出包含多个候选 JSON 对象，无法确定唯一结果' }],
        warnings: [],
      };
    }
  }

  if (lastValidation) return lastValidation;
  return {
    ok: false,
    data: null,
    errors: [{ path: '$', code: 'invalid_json', message: '未在输出中找到合法的 JSON 对象' }],
    warnings: [],
  };
}

export function buildResumeParsePrompt(resumeText) {
  const clipped = String(resumeText ?? '').trim().slice(0, LIMITS.maxResumeChars);
  return [
    '你是一个严格的中文简历结构化解析器。任务：将下方 PDF 提取的简历原文整理成与 BOSS 直聘在线简历表单严格对齐的 JSON。',
    '',
    '硬性规则（必须全部遵守）：',
    `1. 只输出一个合法的 JSON 对象，不要输出任何解释文字、前缀、后缀或 Markdown 代码块标记。`,
    `2. schemaVersion 必须固定为 "${SCHEMA_VERSION}"，所有顶层和子项字段都必须存在，不得增删未定义字段。`,
    '3. 忠实于原文：原文未提及的字符串字段一律填 ""，未提及的数组字段（如 skills、certificates、volunteers、notes 等）一律填 []（不要填 ""；禁止编造月份、职级、业绩数字或公司部门）。',
    '4. 日期规范：startDate 和 endDate 统一用 YYYY-MM（如 2024-08）或纯年份 YYYY（原文只有年份时不得补月份）；进行中的结束时间用 "至今"，且不得出现结束时间早于开始时间。',
    '5. 工作与实习：公司工作和实习都放进 works[]（实习 isInternship=true，全职 false）；工作内容与业绩自然整理进单一 content 字段（对齐 BOSS 工作经历单框），可提取 0-5 个简短技能词放入 skills[]；role 保持简短职位名。',
    '6. 教育经历：school 只填纯学校名称（去掉 QS 前 30、985、211、中外合办等排名标签，不把二级学院拆成独立学校）；educationType 仅允许 "全日制"、"非全日制" 或 ""。',
    '7. 项目经历：每个独立项目拆成 projects[] 一条；name 保持简短项目名（去掉 01/02 序号与开源协议后缀，一般不超过 30 字）；项目背景与核心工作合并进 description（保留换行与要点），项目成果/业绩放进 achievements；url 只填明确 http/https 或 github.com 链接。',
    '8. 专业技能 / 证书 / 志愿：专业技能与能力清单放入 skills（不混进 advantage）；资格证书放 certificates[]（无则 []）；社团/志愿者经历放 volunteers[]（无则 []）；联系方式、姓名、薪资期望不要输出。',
    '',
    '严格 JSON 结构模板（如某数组板块在原文中不存在，请直接输出空数组 []）：',
    JSON.stringify(
      {
        schemaVersion: SCHEMA_VERSION,
        advantage: '个人优势/自我总结文本',
        skills: '专业技能/工具栈分组整理纯文本',
        works: [
          {
            company: '公司全称',
            role: '职位名称',
            department: '所属部门（选填）',
            industry: '所属行业（选填）',
            startDate: '2024-08',
            endDate: '2026-07',
            isInternship: false,
            skills: ['Prompt 工程', 'RAG'],
            content: '工作职责与成果（保留换行与要点）',
          },
        ],
        projects: [
          {
            name: '简短项目名称',
            role: '担任角色（没有则空串）',
            url: '',
            startDate: '2025-01',
            endDate: '至今',
            description: '项目背景与核心工作（保留换行）',
            achievements: '项目成果/业绩（没有则空串）',
          },
        ],
        educations: [
          {
            school: '学校名称',
            major: '专业名称',
            degree: '硕士',
            educationType: '全日制',
            startDate: '2022-09',
            endDate: '2023-11',
            experience: '在校经历或学院/荣誉信息（没有则空串）',
          },
        ],
        certificates: ['英语六级'],
        volunteers: [
          {
            organization: '组织/社团/志愿项目名称',
            role: '担任角色（没有则空串）',
            startDate: '2021-03',
            endDate: '2021-09',
            description: '活动职责与经历描述（没有则空串）',
          },
        ],
        notes: [],
      },
      null,
      2
    ),
    '',
    '=== 简历原文开始 ===',
    clipped,
    '=== 简历原文结束 ===',
  ].join('\n');
}

export function buildRepairPrompt(resumeText, previousOutput, errors) {
  const errorLines = (Array.isArray(errors) ? errors : [])
    .slice(0, 12)
    .map((e, i) => `${i + 1}. [${e.path || '$'}] ${e.message}`)
    .join('\n');
  const prevSnippet = String(previousOutput ?? '').trim().slice(0, 8000);

  return [
    '你上一次输出的简历 JSON 未通过严格 Schema 校验，请根据以下错误清单立即修正，并重新输出完整、合法的单个 JSON 对象。',
    '',
    '校验失败原因：',
    errorLines || `1. 输出不是合法的 ${SCHEMA_VERSION} JSON 对象`,
    '',
    '要求：',
    `1. 只输出一个纯 JSON 对象，不要 Markdown 代码块、不要解释。`,
    `2. 严格包含 schemaVersion="${SCHEMA_VERSION}", advantage, skills, works, projects, educations, certificates, volunteers, notes，且不得包含多余字段；不存在的数组填 []。`,
    '3. volunteers 每条必须包含 organization, role, startDate, endDate, description；日期只允许 YYYY-MM、YYYY、至今 或 ""，且 startDate 不能晚于 endDate；educationType 仅允许 "全日制"、"非全日制" 或 ""；不得编造原文没有的内容。',
    '',
    '你上一次的输出（供修正参考）：',
    prevSnippet,
    '',
    '原始简历文本（唯一事实源）：',
    String(resumeText ?? '').trim().slice(0, LIMITS.maxResumeChars),
  ].join('\n');
}
