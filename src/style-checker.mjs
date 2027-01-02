/**
 * Deterministic, 0-token Prose Style & Anti-GPT-Contagion Scanner (Cross-Swarm v0.4.1).
 *
 * Key v0.4.1 Capabilities:
 *  - Full LaTeX & Math stripping in BOTH .tex and .md / plain-text modes ($$...$$, $...$, \[...\], \(...\),
 *    amsmath environments, Word <m:oMath>, and escaped-\% safe TeX comment stripping).
 *  - Smart academic parenthetical filtering: catches prose stat/p-value dumps (including `($-0.60\%$, $p = 0.392$)`)
 *    while exempting model orders (`AR(1)`, `GARCH(1,1)`), equation tags `(3.12)`, cross-refs `(Table 2)` / `（图 3-1）`,
 *    and standard author-year citations `(Corsi, 2009)`.
 *  - Length-normalized ratio-based scoring with per-dimension penalty caps (`scoringMode: "ratio"` default)
 *    so 150-400 sentence chapters/manuscripts never collapse to 0/100 over a handful of borderline sentences.
 *  - Zero-edit Cross-Discipline DIY Customization (`git pull` safe):
 *      inline overrides > styleConfigPath > styleGuidePath YAML frontmatter > <workspace>/.cross-swarm/style.json
 *      > ~/.gemini/cross-swarm/style.json > built-in presets (`academic-en` | `concise-cn`).
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const DEFAULT_EN_AI_CLICHES = [
  /\bcrucially\b/gi,
  /\bwithout a single exception\b/gi,
  /\bon every single one of\b/gi,
  /\bmask(?:s|ed|ing)? marked differences\b/gi,
  /\bwhere economic stakes are highest\b/gi,
  /\bmethodologically,\b[\s\S]{0,400}\bpractically,\b/gi,
  /\bdelve(?:s|d|ing)? into\b/gi,
  /\bunderscor(?:e|es|ed|ing) the importance\b/gi,
  /\bit is worth noting that\b/gi,
  /\bcool-blue\b/gi,
  /\bwarm-amber\b/gi,
  /\bhorizontally spanning\b/gi,
  /\bdashed\s+[a-z]+\s+lanes\b/gi,
];

const DEFAULT_EN_ENGINEERING_JARGON = [
  /\bpre-locked\b/gi,
  /\blocked-npz\b/gi,
  /\bfactorial checks?\b/gi,
  /\bdisclosure\s+[1-9]\b/gi,
  /\bsplit\s+[ab]\b/gi,
  /\brow\s+[1-6]\b/gi,
  /\bper protocol\b/gi,
];

const EN_TRAILING_PARTICIPLE_RE =
  /,\s*(leaving|showing|confirming|reflecting|underscoring|highlighting|demonstrating|clarifying|ensuring|yielding)\b/gi;

const EN_STACKED_QUALIFIERS_RE =
  /\b(strictly historical|strictly causal|strictly below|strictly out-of-sample|regular-exchange|executable self-financing)\b/gi;

const DEFAULT_CN_AI_BOILERPLATE = [
  /值得注意的是/g,
  /总而言之/g,
  /综上所述/g,
  /不可否认的是/g,
  /显而易见的是/g,
  /毋庸置疑的是/g,
  /核心抓手/g,
  /全面赋能/g,
  /形成(?:完整)?闭环/g,
  /不仅如此，更重要的是/g,
  /从某种意义上来说/g,
];

const PRESET_CONFIGS = {
  'academic-en': {
    language: 'en',
    scoringMode: 'ratio',
    passScore: 78,
    stripMath: true,
    sentenceLength: {
      targetAvgMin: 18,
      targetAvgMax: 24,
      avgWarn: 26,
      avgFail: 30,
      warn: 40,
      fail: 55,
      maxWarnRatio: 0.10,
      maxFailRatio: 0.02,
      penaltyCap: 28,
    },
    parentheticalNumbers: {
      maxWarnRatio: 0.08,
      maxFailRatio: 0.16,
      minWarnCount: 4,
      minFailCount: 9,
      penaltyCap: 22,
    },
    trailingParticiples: {
      maxWarnRatio: 0.06,
      maxFailRatio: 0.12,
      minWarnCount: 2,
      minFailCount: 5,
      penaltyCap: 18,
    },
    semicolons: {
      maxWarnRatio: 0.08,
      minWarnCount: 3,
      penaltyCap: 10,
    },
    singleBlockSections: [],
    ignoreParenPatterns: [],
    extraCliches: [],
    extraJargon: [],
    allowTerms: [],
    disableRules: [],
  },
  'concise-cn': {
    language: 'zh',
    scoringMode: 'ratio',
    passScore: 78,
    stripMath: true,
    sentenceLength: {
      targetAvgMin: 24,
      targetAvgMax: 45,
      avgWarn: 50,
      avgFail: 65,
      warn: 90,
      fail: 125,
      maxWarnRatio: 0.10,
      maxFailRatio: 0.04,
      penaltyCap: 28,
    },
    parentheticalNumbers: {
      maxWarnRatio: 0.10,
      maxFailRatio: 0.22,
      minWarnCount: 5,
      minFailCount: 12,
      penaltyCap: 20,
    },
    bodyBold: {
      maxWarnRatio: 0.12,
      minWarnCount: 10,
      penaltyCap: 10,
    },
    singleBlockSections: [],
    ignoreParenPatterns: [],
    extraCliches: [],
    extraJargon: [],
    allowTerms: [],
    disableRules: [],
  },
};

function resolveFile(p, workspace = null) {
  if (!p) return null;
  const s = String(p).trim();
  if (!s) return null;
  if (path.isAbsolute(s)) return path.normalize(s);
  if (workspace) {
    const candidate = path.resolve(workspace, s);
    if (fs.existsSync(candidate)) return candidate;
  }
  return path.resolve(s);
}

function parseScalar(raw) {
  const s = raw.trim();
  if (!s) return '';
  if (s === 'true') return true;
  if (s === 'false') return false;
  if (s === 'null') return null;
  if (/^-?\d+(?:\.\d+)?$/.test(s)) return Number(s);
  if ((s.startsWith('"') && s.endsWith('"')) || (s.startsWith("'") && s.endsWith("'"))) {
    return s.slice(1, -1);
  }
  if ((s.startsWith('[') && s.endsWith(']')) || (s.startsWith('{') && s.endsWith('}'))) {
    try {
      return JSON.parse(s);
    } catch {
      try {
        return JSON.parse(s.replace(/'/g, '"'));
      } catch {
        return s;
      }
    }
  }
  return s;
}

export function parseFrontmatterConfig(mdContent) {
  const text = String(mdContent || '');
  const m = text.match(/^---\r?\n([\s\S]*?)\r?\n---(?:\r?\n|$)/);
  if (!m) return null;
  const block = m[1].trim();
  if (!block) return null;
  if (block.startsWith('{')) {
    try {
      return JSON.parse(block);
    } catch {
      return null;
    }
  }

  const out = {};
  let currentKey = null;
  let currentContainer = null; // 'list' | 'map'

  for (const rawLine of block.split(/\r?\n/)) {
    const trimmed = rawLine.trim();
    if (!trimmed || trimmed.startsWith('#')) continue;
    const indent = rawLine.match(/^\s*/)[0].length;

    if (indent > 0 && currentKey) {
      if (trimmed.startsWith('- ')) {
        if (!Array.isArray(out[currentKey])) out[currentKey] = [];
        out[currentKey].push(parseScalar(trimmed.slice(2)));
        currentContainer = 'list';
        continue;
      }
      const subColon = trimmed.indexOf(':');
      if (subColon !== -1 && (currentContainer === 'map' || (typeof out[currentKey] === 'object' && !Array.isArray(out[currentKey])))) {
        const subKey = trimmed.slice(0, subColon).trim();
        const subVal = trimmed.slice(subColon + 1).replace(/\s+#.*$/, '').trim();
        out[currentKey][subKey] = parseScalar(subVal);
        currentContainer = 'map';
        continue;
      }
    }

    const colon = trimmed.indexOf(':');
    if (colon === -1) continue;
    const key = trimmed.slice(0, colon).trim();
    const rest = trimmed.slice(colon + 1).replace(/\s+#.*$/, '').trim();
    currentKey = key;
    if (!rest) {
      out[key] = {};
      currentContainer = 'map';
    } else {
      out[key] = parseScalar(rest);
      currentContainer = null;
    }
  }

  // Convert empty `{}` created before `- item` lists if needed
  return Object.keys(out).length ? out : null;
}

function mergeStyleConfig(base, patch) {
  if (!patch || typeof patch !== 'object') return base;
  const next = { ...base };
  for (const [k, v] of Object.entries(patch)) {
    if (v === undefined || k === 'profiles') continue;
    if (
      v &&
      typeof v === 'object' &&
      !Array.isArray(v) &&
      next[k] &&
      typeof next[k] === 'object' &&
      !Array.isArray(next[k])
    ) {
      next[k] = { ...next[k], ...v };
    } else if (Array.isArray(v) && Array.isArray(next[k]) && ['extraCliches', 'extraJargon', 'ignoreParenPatterns', 'allowTerms', 'disableRules'].includes(k)) {
      next[k] = Array.from(new Set([...next[k], ...v]));
    } else {
      next[k] = Array.isArray(v) ? [...v] : v;
    }
  }
  return next;
}

function discoverWorkspaceConfigPath(targetFilePath, workspace) {
  if (workspace) {
    const p = path.join(path.resolve(workspace), '.cross-swarm', 'style.json');
    if (fs.existsSync(p)) return p;
  }
  if (targetFilePath) {
    let dir = path.dirname(path.resolve(targetFilePath));
    for (let depth = 0; depth < 5; depth += 1) {
      const candidate = path.join(dir, '.cross-swarm', 'style.json');
      if (fs.existsSync(candidate)) return candidate;
      const parent = path.dirname(dir);
      if (parent === dir) break;
      dir = parent;
    }
  }
  return null;
}

function loadJsonIfExists(filePath) {
  if (!filePath || !fs.existsSync(filePath)) return null;
  try {
    return JSON.parse(fs.readFileSync(filePath, 'utf8'));
  } catch (err) {
    throw new Error(`Invalid JSON in style config ${filePath}: ${err.message}`);
  }
}

function extractLayerForProfile(rawObj, profileName) {
  if (!rawObj || typeof rawObj !== 'object') return null;
  let merged = {};
  const topCopy = { ...rawObj };
  delete topCopy.profiles;
  merged = mergeStyleConfig(merged, topCopy);
  if (rawObj.profiles && typeof rawObj.profiles === 'object') {
    if (rawObj.profiles[profileName]) {
      merged = mergeStyleConfig(merged, rawObj.profiles[profileName]);
    } else if (profileName === 'custom' && rawObj.profiles.custom) {
      merged = mergeStyleConfig(merged, rawObj.profiles.custom);
    }
  }
  return merged;
}

function resolveEffectiveStyleConfig({
  requestedProfile,
  sampleText,
  targetFile,
  workspace,
  styleGuidePath,
  styleConfigPath,
  overrides,
}) {
  const globalCfgPath = path.join(os.homedir(), '.gemini', 'cross-swarm', 'style.json');
  const wsCfgPath = discoverWorkspaceConfigPath(targetFile, workspace);
  const resolvedGuide = resolveFile(styleGuidePath, workspace);
  const resolvedExplicitCfg = resolveFile(styleConfigPath, workspace);

  const layers = [];
  const globalRaw = loadJsonIfExists(globalCfgPath);
  if (globalRaw) layers.push({ source: globalCfgPath, data: extractLayerForProfile(globalRaw, requestedProfile) });

  const wsRaw = loadJsonIfExists(wsCfgPath);
  if (wsRaw) layers.push({ source: wsCfgPath, data: extractLayerForProfile(wsRaw, requestedProfile) });

  if (resolvedGuide && fs.existsSync(resolvedGuide)) {
    const ext = path.extname(resolvedGuide).toLowerCase();
    if (ext === '.json') {
      const gJson = loadJsonIfExists(resolvedGuide);
      if (gJson) layers.push({ source: resolvedGuide, data: extractLayerForProfile(gJson, requestedProfile) });
    } else {
      const fm = parseFrontmatterConfig(fs.readFileSync(resolvedGuide, 'utf8'));
      if (fm) layers.push({ source: `${resolvedGuide}#frontmatter`, data: extractLayerForProfile(fm, requestedProfile) });
    }
  }

  if (resolvedExplicitCfg && fs.existsSync(resolvedExplicitCfg)) {
    const cJson = loadJsonIfExists(resolvedExplicitCfg);
    if (cJson) layers.push({ source: resolvedExplicitCfg, data: extractLayerForProfile(cJson, requestedProfile) });
  }

  if (overrides && typeof overrides === 'object' && Object.keys(overrides).length > 0) {
    layers.push({ source: 'inline-overrides', data: overrides });
  }

  // Determine base preset (`extends` in layers can pick 'concise-cn' or 'academic-en')
  let basePresetName = requestedProfile === 'concise-cn' ? 'concise-cn' : 'academic-en';
  if (requestedProfile === 'custom') {
    const explicitExtends = [...layers].reverse().find((l) => l.data?.extends && PRESET_CONFIGS[l.data.extends])?.data?.extends;
    if (explicitExtends) {
      basePresetName = explicitExtends;
    } else {
      const cjk = (String(sampleText || '').match(/[\u4e00-\u9fff]/g) || []).length;
      const latin = (String(sampleText || '').match(/[A-Za-z]{2,}/g) || []).length;
      basePresetName = cjk >= 25 && cjk > latin ? 'concise-cn' : 'academic-en';
    }
  } else {
    const explicitExtends = [...layers].reverse().find((l) => l.data?.extends && PRESET_CONFIGS[l.data.extends])?.data?.extends;
    if (explicitExtends && requestedProfile !== 'concise-cn' && requestedProfile !== 'academic-en') {
      basePresetName = explicitExtends;
    }
  }

  let config = JSON.parse(JSON.stringify(PRESET_CONFIGS[basePresetName]));
  const configSources = [`preset:${basePresetName}`];
  for (const layer of layers) {
    if (layer.data) {
      config = mergeStyleConfig(config, layer.data);
      configSources.push(layer.source);
    }
  }

  if (config.language === 'auto') {
    const cjk = (String(sampleText || '').match(/[\u4e00-\u9fff]/g) || []).length;
    const latin = (String(sampleText || '').match(/[A-Za-z]{2,}/g) || []).length;
    config.language = cjk >= 25 && cjk > latin ? 'zh' : 'en';
  }

  return { config, configSources, resolvedGuide };
}

function compileUserPattern(entry, caseInsensitive = true) {
  if (entry instanceof RegExp) return entry;
  const s = String(entry || '').trim();
  if (!s) return null;
  const slashMatch = s.match(/^\/(.+)\/([gimsuy]*)$/);
  if (slashMatch) {
    const flags = slashMatch[2].includes('g') ? slashMatch[2] : `${slashMatch[2]}g`;
    return new RegExp(slashMatch[1], flags);
  }
  if (s.startsWith('regex:')) {
    return new RegExp(s.slice(6), caseInsensitive ? 'gi' : 'g');
  }
  const escaped = s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const leadBoundary = /^[A-Za-z0-9_]/.test(s) ? '\\b' : '';
  const tailBoundary = /[A-Za-z0-9_]$/.test(s) ? '\\b' : '';
  return new RegExp(`${leadBoundary}${escaped}${tailBoundary}`, caseInsensitive ? 'gi' : 'g');
}

/**
 * Replace inline `$...$` / `\(...\)` math:
 *  - Simple numeric/stat tokens without inner parens (e.g. `$-0.60\%$`, `$p = 0.392$`, `$\pm 2\%$`)
 *    expose their plain stat text so outer prose dumps like `($-0.60\%$, $p = 0.392$)` are still caught!
 *  - Symbolic math (`$\mathcal{N}(0,1)$`, `$(y_{t-1},\dots)^\top$`, `$\sigma_t^2$`) becomes ` MATH `
 *    so math formulas never bloat sentence word counts or trigger false parenthetical dumps.
 */
function stripInlineMathSmart(input) {
  const classifyInline = (_full, innerRaw) => {
    const inner = String(innerRaw || '').trim();
    if (!inner) return ' ';
    if (
      !/[()]/.test(inner) &&
      inner.length <= 36 &&
      /^(?:[ptzF]\s*[=<>]|\\pm\b|[+-−]?\s*\d)/i.test(inner) &&
      !/\\(?:sum|prod|int|frac|mathcal|mathbb|sqrt|log|exp|min|max)\b/.test(inner)
    ) {
      return ` ${inner.replace(/\\pm\b/g, '+-').replace(/\\%/g, '%').replace(/\\,/g, ' ')} `;
    }
    return ' MATH ';
  };

  return input
    .replace(/\\\(([\s\S]*?)\\\)/g, classifyInline)
    .replace(/(?<!\\)\$(?:([^$\s\\])|([^$\s][^$\n]*?[^$\s\\]))\$/g, (m, c1, c2) => classifyInline(m, c1 || c2));
}

function stripDisplayMathAll(input) {
  return input
    .replace(/<m:oMathPara[\s\S]*?<\/m:oMathPara>/gi, ' ')
    .replace(/<m:oMath[\s\S]*?<\/m:oMath>/gi, ' MATH ')
    .replace(/\$\$[\s\S]*?\$\$/g, ' ')
    .replace(/\\\[[\s\S]*?\\\]/g, ' ')
    .replace(
      /\\begin\{(equation|align|alignat|flalign|gather|multline|eqnarray|math|displaymath)\*?\}[\s\S]*?\\end\{\1\*?\}/g,
      ' ',
    );
}

function checkTeXSingleBlockSections(texBodyWithoutComments, sectionNames = []) {
  if (!Array.isArray(sectionNames) || !sectionNames.length) return [];
  const violations = [];
  const secRegex = /\\section\*?\{([^}]*)\}/g;
  const matches = [];
  let m;
  while ((m = secRegex.exec(texBodyWithoutComments)) !== null) {
    matches.push({ title: m[1].trim(), start: m.index + m[0].length, headerStart: m.index });
  }
  for (let i = 0; i < matches.length; i += 1) {
    const cur = matches[i];
    const nextStart = i + 1 < matches.length ? matches[i + 1].headerStart : texBodyWithoutComments.length;
    const targetHit = sectionNames.find((name) => cur.title.toLowerCase() === String(name).trim().toLowerCase());
    if (!targetHit) continue;
    const slice = texBodyWithoutComments.slice(cur.start, nextStart);
    const subHits = slice.match(/\\(?:subsection|subsubsection|paragraph)\*?\{[^}]*\}/g) || [];
    if (subHits.length > 0) {
      violations.push(`${cur.title} (${subHits.length} sub-heading(s): ${subHits.slice(0, 2).join(', ')})`);
    }
  }
  return violations;
}

function stripNonProse(raw, ext = '', stripMath = true, singleBlockSections = []) {
  let text = String(raw || '');
  const isTex = ext === '.tex' || /\\begin\{document\}|\\documentclass\b|\\section\{/.test(text);

  if (isTex) {
    const docIdx = text.indexOf('\\begin{document}');
    if (docIdx !== -1) text = text.slice(docIdx + '\\begin{document}'.length);
    const endIdx = text.indexOf('\\end{document}');
    if (endIdx !== -1) text = text.slice(0, endIdx);

    // Strip real TeX comments ONLY (preserve escaped `\%`!)
    const uncommented = text.replace(/(^|[^\\])%.*$/gm, '$1');
    const singleBlockViolations = checkTeXSingleBlockSections(uncommented, singleBlockSections);

    let rawBody = uncommented
      .replace(
        /\\begin\{(figure|table|tabular|tabularx|tabulary|longtable|threeparttable|tablenotes|tikzpicture|algorithm|algorithmic|lstlisting|verbatim|highlights|keyword|thebibliography)\*?\}[\s\S]*?\\end\{\1\*?\}/g,
        ' ',
      )
      .replace(/\\(?:title|author|address|journal|ead|cortext|affiliation)\*?\{[^{}]*(?:\{[^{}]*\}[^{}]*)*\}/g, ' ')
      .replace(/\\(?:input|include|bibliographystyle|bibliography)\{[^}]+\}/g, ' ');

    if (stripMath) {
      rawBody = stripDisplayMathAll(rawBody);
    }

    // Strip headings/labels before counting prose `\textbf{}` / `\texttt{}` / `---`
    const rawProseOnly = rawBody.replace(
      /\\(label|caption|section|subsection|subsubsection|paragraph)\*?\{[^{}]*(?:\{[^{}]*\}[^{}]*)*\}/g,
      ' ',
    );

    const bodyBoldCount = (rawProseOnly.match(/\\textbf\{/g) || []).length;
    const bodyTextttCount = (rawProseOnly.match(/\\texttt\{/g) || []).length;
    const emDashCount = (rawProseOnly.match(/---|—/g) || []).length;

    const mathCleanedForParens = stripMath ? stripInlineMathSmart(rawProseOnly) : rawProseOnly;
    const parenScanBody = mathCleanedForParens
      .replace(/\\cite[pt]?(?:\[[^\]]*\])?(?:\[[^\]]*\])?\{[^}]+\}/g, 'Citation')
      .replace(/\\eqref\{[^}]+\}/g, '(1)')
      .replace(/\\ref\{[^}]+\}/g, '1')
      .replace(/\\%/g, '%')
      .replace(/\\&/g, '&')
      .replace(/\\,/g, ' ');

    const clean = parenScanBody
      .replace(/\\item\b/g, '\n\n')
      .replace(/\\(?:emph|textit|textbf|texttt)\{([^}]*)\}/g, '$1')
      .replace(/\\[a-zA-Z]+\*?(?:\[[^\]]*\])?/g, ' ')
      .replace(/[{}~]/g, ' ')
      .replace(/\\ /g, ' ')
      .split(/\r?\n\s*\r?\n+/)
      .map((para) => para.replace(/\r?\n/g, ' ').replace(/\s+/g, ' ').trim())
      .filter(Boolean)
      .join('\n');

    return {
      clean,
      parenScanBody,
      bodyBoldCount,
      bodyTextttCount,
      emDashCount,
      singleBlockViolations,
      isTex: true,
    };
  }

  // Markdown / plain text mode (now with full display + inline LaTeX/OMath stripping!)
  let rawBody = text
    .replace(/^---\r?\n[\s\S]*?\r?\n---(?:\r?\n|$)/, ' ')
    .replace(/```[\s\S]*?```/g, ' ');

  if (stripMath) {
    rawBody = stripDisplayMathAll(rawBody);
  }

  const proseNoHeadersTables = rawBody
    .replace(/<\/?(?:p|div|details|summary|blockquote|li|ul|ol|hr|br)\b[^>]*>/gi, '\n\n')
    .replace(/<[^>]+>/g, ' ')
    .replace(/^#{1,6}\s+.*$/gm, '\n\n')
    .replace(/^\s*\|.*\|\s*$/gm, '\n\n')
    .replace(/^\s*(?:[-*+]|\d+\.)\s+/gm, '\n\n')
    .replace(/`[^`]+`/g, ' CODE ')
    .replace(/!\[[^\]]*\]\([^)]+\)/g, ' ')
    .replace(/\[([^\]]+)\]\([^)]+\)/g, '$1');

  const bodyBoldCount = (proseNoHeadersTables.match(/\*\*[^*\n]{2,80}\*\*/g) || []).length;
  const emDashCount = (proseNoHeadersTables.match(/---|——|—/g) || []).length;
  const parenScanBody = stripMath ? stripInlineMathSmart(proseNoHeadersTables) : proseNoHeadersTables;

  const clean = parenScanBody
    .replace(/[*_>]/g, ' ')
    .split(/\r?\n\s*\r?\n+/)
    .map((para) => para.replace(/\r?\n/g, ' ').replace(/\s+/g, ' ').trim())
    .filter(Boolean)
    .join('\n');

  return {
    clean,
    parenScanBody,
    bodyBoldCount,
    bodyTextttCount: 0,
    emDashCount,
    singleBlockViolations: [],
    isTex: false,
  };
}

const EXEMPT_EN_XREF_RE =
  /^\s*(?:see\s+|cf\.\s+|e\.g\.,?\s*|also\s+)?(?:Table|Tables|Tab\.|Figure|Figures|Fig\.|Figs\.|Section|Sections|Sec\.|Eq\.|Eqs\.|Equation|Equations|Appendix|Appendices|App\.|Panel|Panels|Proposition|Propositions|Theorem|Theorems|Lemma|Corollary|Step|Stage|Chapter|Ch\.|Footnote|Note|Model|Algorithm)s?\b[^;]*$/i;

const EXEMPT_CN_XREF_RE =
  /^\s*(?:参见|见|详见|如|参考)?\s*(?:图|表|式|公式|定理|命题|引理|附录|算法|步骤|第\s*[\d一二三四五六七八九十百]+\s*[章节条部分款])\s*[A-Za-z0-9.-]*[^；;]*$/;

const EXEMPT_EQ_TAG_RE = /^\s*[A-Za-z]?\d+(?:[.-]\d+)*[a-z]?\s*$/;
const EXEMPT_ROMAN_ENUM_RE = /^\s*(?:[ivx]{1,4}|[a-z])\s*$/i;
const EXEMPT_YEAR_LIST_RE = /^\s*(?:19|20)\d{2}[a-z]?(?:\s*(?:[,;–-]|--)\s*(?:19|20)\d{2}[a-z]?)*\s*$/;

function isAuthorYearCitation(inner) {
  // e.g. "Corsi, 2009", "Hansen and Lunde, 2005; Patton, 2011", "e.g., Bollerslev et al., 2016"
  if (!/\b(?:19|20)\d{2}[a-z]?\b/.test(inner)) return false;
  if (/%|\b[ptzF]\s*[=<>]|\b\d+\.\d{2,}\b/.test(inner)) return false;
  return /[A-Z][a-zA-Z'’-]+/.test(inner);
}

function countParentheticalNumberDumps(parenScanBody, extraIgnoreRegexes = []) {
  const re = /([（(])([^）)\n]{1,160})\d([^）)\n]{0,160})([）)])/g;
  // Use simpler single-pass matcher capturing full inner content with >=1 digit
  const fullRe = /[（(]([^）)\n]*\d[^）)\n]*)[）)]/g;
  const hits = [];
  let m;
  while ((m = fullRe.exec(parenScanBody)) !== null) {
    const fullMatch = m[0];
    const inner = m[1].trim();
    const prevChar = m.index > 0 ? parenScanBody[m.index - 1] : ' ';

    // 1. Function / model-order notation immediately attached to identifier: AR(1), GARCH(1,1), I(1), O(n^2)
    if (/[A-Za-z0-9_\\]/.test(prevChar) && fullMatch.startsWith('(')) continue;

    // 2. Pure equation / section / list numbering: (1), (3.12), (2.1a), (A.4), (i)
    if (EXEMPT_EQ_TAG_RE.test(inner) || EXEMPT_ROMAN_ENUM_RE.test(inner)) continue;

    // 3. Pure years or sample year ranges: (2009), (2018, 2020a), (2008-2026)
    if (EXEMPT_YEAR_LIST_RE.test(inner)) continue;

    // 4. Explicit cross-references: (Table 2), (Appendix B.1), （图 3-1）, （式 3.12）
    if (EXEMPT_EN_XREF_RE.test(inner) || EXEMPT_CN_XREF_RE.test(inner)) continue;

    // 5. Standard author-year citations: (Corsi, 2009; Patton, 2011)
    if (isAuthorYearCitation(inner)) continue;

    // 6. User DIY ignoreParenPatterns
    if (extraIgnoreRegexes.some((rx) => {
      rx.lastIndex = 0;
      return rx.test(inner) || rx.test(fullMatch);
    })) {
      continue;
    }

    hits.push(fullMatch.slice(0, 90));
  }
  return hits;
}

function splitEnglishSentences(clean) {
  return clean
    .replace(/\b(e\.g|i\.e|vs|et al|Fig|Figs|Tab|Tabs|Eq|Eqs|Sec|Secs|No|Dr|Prof|U\.S|U\.K|Vol|pp|cf|resp|App|Prop|Thm)\./gi, '$1_DOT_')
    .split(/\n+|(?<=[.!?])\s+(?=[A-Z0-9"'(])/)
    .map((s) => s.replace(/_DOT_/g, '.').trim())
    .filter((s) => s.split(/\s+/).filter(Boolean).length >= 5);
}

function splitChineseSentences(clean) {
  return clean
    .split(/[。！？\n]+/)
    .map((s) => s.trim())
    .filter((s) => s.length >= 6);
}

function isAllowedTerm(matchStr, allowRegexes) {
  if (!allowRegexes.length) return false;
  return allowRegexes.some((rx) => {
    rx.lastIndex = 0;
    return rx.test(matchStr);
  });
}

function collectPatternMatches(text, patterns, allowRegexes = []) {
  const hits = [];
  for (const re of patterns) {
    if (!re) continue;
    re.lastIndex = 0;
    const m = text.match(re);
    if (m && m.length) {
      for (const rawHit of m.slice(0, 6)) {
        const cleaned = rawHit.replace(/\s+/g, ' ').trim();
        if (!isAllowedTerm(cleaned, allowRegexes)) {
          hits.push(cleaned);
        }
      }
    }
  }
  return hits;
}

export function runStyleCheck({
  text = '',
  filePath = null,
  profile = 'academic-en',
  styleGuidePath = null,
  styleConfigPath = null,
  workspace = null,
  overrides = null,
} = {}) {
  let content = String(text || '');
  let ext = '';
  let resolvedTarget = null;
  if (filePath) {
    resolvedTarget = resolveFile(filePath, workspace);
    if (!fs.existsSync(resolvedTarget)) {
      throw new Error(`Style check target file not found: ${resolvedTarget}`);
    }
    content = fs.readFileSync(resolvedTarget, 'utf8');
    ext = path.extname(resolvedTarget).toLowerCase();
  }

  const effectiveProfile = profile || 'academic-en';
  if (effectiveProfile === 'none') {
    return {
      passed: true,
      score: 100,
      profile: 'none',
      targetFile: resolvedTarget,
      configSources: ['disabled'],
      metrics: {},
      issues: [],
      summary: 'Style Gate disabled (profile=none).',
    };
  }

  const { config, configSources, resolvedGuide } = resolveEffectiveStyleConfig({
    requestedProfile: effectiveProfile,
    sampleText: content.slice(0, 6000),
    targetFile: resolvedTarget,
    workspace,
    styleGuidePath,
    styleConfigPath,
    overrides,
  });

  const disabled = new Set((config.disableRules || []).map((s) => String(s).trim()));
  const allowRegexes = (config.allowTerms || []).map((p) => compileUserPattern(p, true)).filter(Boolean);
  const ignoreParenRegexes = (config.ignoreParenPatterns || []).map((p) => compileUserPattern(p, true)).filter(Boolean);
  const extraClicheRegexes = (config.extraCliches || []).map((p) => compileUserPattern(p, true)).filter(Boolean);
  const extraJargonRegexes = (config.extraJargon || []).map((p) => compileUserPattern(p, true)).filter(Boolean);

  const {
    clean,
    parenScanBody,
    bodyBoldCount,
    bodyTextttCount,
    emDashCount,
    singleBlockViolations,
    isTex,
  } = stripNonProse(content, ext, config.stripMath !== false, config.singleBlockSections || []);

  const parenHits = countParentheticalNumberDumps(parenScanBody, ignoreParenRegexes);
  const numParens = parenHits.length;
  const issues = [];
  let penalty = 0;
  const isRatioMode = config.scoringMode !== 'count';

  // Optional LaTeX narrative single-block chapter check (e.g. Intro / Lit Review / Conclusion)
  if (
    singleBlockViolations.length > 0 &&
    !disabled.has('forbidden_subsection_in_narrative_chapter')
  ) {
    issues.push({
      severity: 'fail',
      code: 'forbidden_subsection_in_narrative_chapter',
      count: singleBlockViolations.length,
      detail: `Forbidden subsection/paragraph headings inside single-block narrative chapter(s): ${singleBlockViolations.join('; ')}`,
    });
    penalty += Math.min(24, singleBlockViolations.length * 10);
  }

  if (config.language === 'zh') {
    const sents = splitChineseSentences(clean);
    const nSents = Math.max(1, sents.length);
    const lens = sents.map((s) => s.length);
    const avgChars = lens.length ? Math.round((lens.reduce((a, b) => a + b, 0) / lens.length) * 10) / 10 : 0;
    const maxChars = lens.length ? Math.max(...lens) : 0;

    const sl = config.sentenceLength || PRESET_CONFIGS['concise-cn'].sentenceLength;
    const warnThresh = Number(sl.warn ?? 90);
    const failThresh = Number(sl.fail ?? 125);
    const maxWarnRatio = Number(sl.maxWarnRatio ?? 0.10);
    const maxFailRatio = Number(sl.maxFailRatio ?? 0.04);
    const lenCap = Number(sl.penaltyCap ?? 28);

    const longWarnCount = lens.filter((n) => n >= warnThresh).length;
    const longFailCount = lens.filter((n) => n >= failThresh).length;
    const warnRatio = longWarnCount / nSents;
    const failRatio = longFailCount / nSents;

    if (!disabled.has('cn_ultra_long_sentences') && longFailCount > 0) {
      const failTriggered = isRatioMode
        ? (maxFailRatio === 0 || failRatio > maxFailRatio || (sents.length < 15 && longFailCount >= 1))
        : longFailCount >= 1;
      if (failTriggered) {
        issues.push({
          severity: 'fail',
          code: 'cn_ultra_long_sentences',
          count: longFailCount,
          detail: `${longFailCount} Chinese sentence(s) >= ${failThresh} chars (${Math.round(failRatio * 1000) / 10}%, max ${maxChars}); split stacked clauses.`,
        });
      }
    }

    if (!disabled.has('cn_long_sentences') && (longWarnCount > 0 || avgChars > Number(sl.avgWarn ?? 50))) {
      const warnTriggered = isRatioMode
        ? (warnRatio > maxWarnRatio || avgChars > Number(sl.avgWarn ?? 50))
        : longWarnCount > 0;
      if (warnTriggered) {
        const isSevere = avgChars > Number(sl.avgFail ?? 65) || (!isRatioMode && longWarnCount >= 3);
        issues.push({
          severity: isSevere ? 'fail' : 'warn',
          code: 'cn_long_sentences',
          count: longWarnCount,
          detail: `${longWarnCount}/${sents.length} Chinese sentence(s) >= ${warnThresh} chars (${Math.round(warnRatio * 1000) / 10}%, avg ${avgChars}, max ${maxChars}).`,
        });
      }
    }

    if (!disabled.has('cn_long_sentences') || !disabled.has('cn_ultra_long_sentences')) {
      let lenPenalty = 0;
      if (isRatioMode) {
        if (warnRatio > maxWarnRatio) {
          lenPenalty += Math.round(((warnRatio - maxWarnRatio) / Math.max(0.02, maxWarnRatio)) * 12) + 6;
        }
        if (longFailCount > 0 && (maxFailRatio === 0 || failRatio > maxFailRatio || sents.length < 15)) {
          lenPenalty += Math.round((failRatio / Math.max(0.01, maxFailRatio || 0.02)) * 10) + 8;
        }
        if (avgChars > Number(sl.avgWarn ?? 50)) lenPenalty += avgChars > Number(sl.avgFail ?? 65) ? 12 : 6;
      } else {
        lenPenalty = longWarnCount * 8;
      }
      penalty += Math.min(lenCap, lenPenalty);
    }

    const boilerPatterns = [...DEFAULT_CN_AI_BOILERPLATE, ...extraClicheRegexes];
    const boilerplateHits = disabled.has('cn_ai_boilerplate')
      ? []
      : collectPatternMatches(clean, boilerPatterns, allowRegexes);
    if (boilerplateHits.length > 0) {
      issues.push({
        severity: boilerplateHits.length >= 2 ? 'fail' : 'warn',
        code: 'cn_ai_boilerplate',
        count: boilerplateHits.length,
        detail: `AI/corporate filler detected: ${Array.from(new Set(boilerplateHits)).slice(0, 6).join(', ')}`,
      });
      penalty += Math.min(30, boilerplateHits.length * 10);
    }

    const jargonHits = disabled.has('internal_engineering_jargon')
      ? []
      : collectPatternMatches(clean, extraJargonRegexes, allowRegexes);
    if (jargonHits.length > 0) {
      issues.push({
        severity: 'fail',
        code: 'internal_engineering_jargon',
        count: jargonHits.length,
        detail: `Forbidden/jargon terms detected: ${Array.from(new Set(jargonHits)).slice(0, 6).join(', ')}`,
      });
      penalty += Math.min(28, jargonHits.length * 10);
    }

    const pn = config.parentheticalNumbers || PRESET_CONFIGS['concise-cn'].parentheticalNumbers;
    const parenRatio = numParens / nSents;
    if (
      !disabled.has('cn_parenthetical_numbers') &&
      numParens >= Number(pn.minWarnCount ?? 5) &&
      (!isRatioMode || parenRatio > Number(pn.maxWarnRatio ?? 0.10))
    ) {
      const parenFail = numParens >= Number(pn.minFailCount ?? 12) && parenRatio > Number(pn.maxFailRatio ?? 0.22);
      issues.push({
        severity: parenFail ? 'fail' : 'warn',
        code: 'cn_parenthetical_numbers',
        count: numParens,
        detail: `${numParens} parenthetical number dumps (${Math.round(parenRatio * 1000) / 10}% of sentences); let tables carry raw numbers.`,
      });
      penalty += Math.min(Number(pn.penaltyCap ?? 20), Math.round(parenRatio * 60) + 4);
    }

    const bb = config.bodyBold || PRESET_CONFIGS['concise-cn'].bodyBold;
    const boldRatio = bodyBoldCount / nSents;
    if (
      !disabled.has('cn_excessive_bold') &&
      bodyBoldCount >= Number(bb.minWarnCount ?? 10) &&
      (!isRatioMode || boldRatio > Number(bb.maxWarnRatio ?? 0.12))
    ) {
      issues.push({
        severity: 'warn',
        code: 'cn_excessive_bold',
        count: bodyBoldCount,
        detail: `${bodyBoldCount} bold spans in prose; reduce visual bold clutter.`,
      });
      penalty += Math.min(Number(bb.penaltyCap ?? 10), 8);
    }

    const score = Math.max(0, 100 - penalty);
    const hasFail = issues.some((i) => i.severity === 'fail');
    const passScore = Number(config.passScore ?? 78);
    const passed = !hasFail && score >= passScore;
    return {
      passed,
      score,
      profile: effectiveProfile,
      language: 'zh',
      scoringMode: config.scoringMode,
      styleGuidePath: resolvedGuide || styleGuidePath || null,
      configSources,
      targetFile: resolvedTarget,
      metrics: {
        sentences: sents.length,
        avgSentenceChars: avgChars,
        maxSentenceChars: maxChars,
        longSentencesWarn: longWarnCount,
        longSentencesFail: longFailCount,
        longSentenceWarnThreshold: warnThresh,
        longSentenceFailThreshold: failThresh,
        longSentenceRatio: Math.round(warnRatio * 1000) / 1000,
        parentheticalNumbers: numParens,
        aiBoilerplateCount: boilerplateHits.length,
        engineeringJargonCount: jargonHits.length,
        bodyBoldCount,
      },
      issues,
      summary: passed
        ? `Style PASS (${effectiveProfile}/zh, score ${score}/100, avg ${avgChars} chars/sent).`
        : `Style NEEDS PURIFICATION (${effectiveProfile}/zh, score ${score}/100, ${issues.length} issue group(s)).`,
    };
  }

  // English academic / custom prose hygiene
  const sents = splitEnglishSentences(clean);
  const nSents = Math.max(1, sents.length);
  const lens = sents.map((s) => s.split(/\s+/).filter(Boolean).length);
  const avgWords = lens.length ? Math.round((lens.reduce((a, b) => a + b, 0) / lens.length) * 10) / 10 : 0;
  const maxWords = lens.length ? Math.max(...lens) : 0;

  const sl = config.sentenceLength || PRESET_CONFIGS['academic-en'].sentenceLength;
  const warnWords = Number(sl.warn ?? 40);
  const failWords = Number(sl.fail ?? 55);
  const maxWarnRatio = Number(sl.maxWarnRatio ?? 0.10);
  const maxFailRatio = Number(sl.maxFailRatio ?? 0.02);
  const lenCap = Number(sl.penaltyCap ?? 28);

  const long40 = lens.filter((n) => n >= warnWords).length;
  const long55 = lens.filter((n) => n >= failWords).length;
  const warnRatio = long40 / nSents;
  const failRatio = long55 / nSents;

  const commas3 = sents.filter((s) => (s.match(/,/g) || []).length >= 3).length;
  const semicolons = (clean.match(/;/g) || []).length;
  const trailingRaw = collectPatternMatches(clean, [EN_TRAILING_PARTICIPLE_RE], allowRegexes);
  const trailingIng = (clean.match(EN_TRAILING_PARTICIPLE_RE) || []).filter((h) => !isAllowedTerm(h, allowRegexes)).length;
  const stackedQuals = (clean.match(EN_STACKED_QUALIFIERS_RE) || []).filter((h) => !isAllowedTerm(h, allowRegexes)).length;
  const clicheHits = collectPatternMatches(clean, [...DEFAULT_EN_AI_CLICHES, ...extraClicheRegexes], allowRegexes);
  const jargonHits = collectPatternMatches(clean, [...DEFAULT_EN_ENGINEERING_JARGON, ...extraJargonRegexes], allowRegexes);

  let lenPenalty = 0;
  if (!disabled.has('ultra_long_sentences') && long55 > 0) {
    const isUltraFail =
      !isRatioMode || maxFailRatio === 0 || failRatio > maxFailRatio || (sents.length < 20 && long55 >= 1);
    issues.push({
      severity: isUltraFail ? 'fail' : 'warn',
      code: 'ultra_long_sentences',
      count: long55,
      detail: `${long55} sentence(s) >= ${failWords} words (${Math.round(failRatio * 1000) / 10}%, max ${maxWords}w). Split into crisp SVO sentences.`,
    });
    lenPenalty += isRatioMode
      ? Math.min(lenCap, Math.round((failRatio / Math.max(0.01, maxFailRatio || 0.015)) * 10) + 10)
      : long55 * 14;
  }

  const avgWarn = Number(sl.avgWarn ?? 26);
  const avgFail = Number(sl.avgFail ?? 30);
  if (
    !disabled.has('high_sentence_length') &&
    (avgWords > avgWarn || (long40 >= (isRatioMode ? 2 : 3) && warnRatio > maxWarnRatio))
  ) {
    issues.push({
      severity: avgWords > avgFail ? 'fail' : 'warn',
      code: 'high_sentence_length',
      count: long40,
      detail: `Average sentence length ${avgWords}w (target ${sl.targetAvgMin ?? 18}–${sl.targetAvgMax ?? 24}w), with ${long40}/${sents.length} sentence(s) >= ${warnWords}w (${Math.round(warnRatio * 1000) / 10}%).`,
    });
    lenPenalty += avgWords > avgFail ? 16 : 9;
  }
  penalty += Math.min(lenCap, lenPenalty);

  const pn = config.parentheticalNumbers || PRESET_CONFIGS['academic-en'].parentheticalNumbers;
  const parenRatio = numParens / nSents;
  const hasMegaParen = parenHits.some((h) => (h.match(/[,;]/g) || []).length >= 2 && /\d/.test(h));
  if (
    !disabled.has('parenthetical_number_dump') &&
    ((numParens >= Number(pn.minWarnCount ?? 4) && parenRatio > Number(pn.maxWarnRatio ?? 0.08)) ||
      (sents.length <= 12 && hasMegaParen))
  ) {
    const isParenFail =
      (numParens >= Number(pn.minFailCount ?? 9) && parenRatio > Number(pn.maxFailRatio ?? 0.16)) ||
      (sents.length <= 12 && hasMegaParen && numParens >= 2);
    issues.push({
      severity: isParenFail ? 'fail' : 'warn',
      code: 'parenthetical_number_dump',
      count: numParens,
      detail: `${numParens} parenthetical number/p-value dump(s) in prose (${Math.round(parenRatio * 1000) / 10}% of sentences; e.g. ${parenHits.slice(0, 2).join(', ')}); let tables carry raw numbers.`,
    });
    penalty += Math.min(Number(pn.penaltyCap ?? 22), Math.round(parenRatio * 80) + 6);
  }

  const tp = config.trailingParticiples || PRESET_CONFIGS['academic-en'].trailingParticiples;
  const tpRatio = trailingIng / nSents;
  if (
    !disabled.has('trailing_participles') &&
    trailingIng >= Number(tp.minWarnCount ?? 2) &&
    tpRatio > Number(tp.maxWarnRatio ?? 0.06)
  ) {
    const isTpFail = trailingIng >= Number(tp.minFailCount ?? 5) && tpRatio > Number(tp.maxFailRatio ?? 0.12);
    issues.push({
      severity: isTpFail ? 'fail' : 'warn',
      code: 'trailing_participles',
      count: trailingIng,
      detail: `${trailingIng} trailing "-ing" participial clause(s) (${trailingRaw.slice(0, 3).join(' / ')}). Convert to clean independent sentences.`,
    });
    penalty += Math.min(Number(tp.penaltyCap ?? 18), Math.round(tpRatio * 90) + 5);
  }

  if (!disabled.has('ai_cliches') && clicheHits.length > 0) {
    issues.push({
      severity: 'fail',
      code: 'ai_cliches',
      count: clicheHits.length,
      detail: `AI rhetoric / visual-spec phrasing detected: ${Array.from(new Set(clicheHits)).slice(0, 6).join(', ')}`,
    });
    penalty += Math.min(28, clicheHits.length * 10);
  }

  if (!disabled.has('internal_engineering_jargon') && jargonHits.length > 0) {
    issues.push({
      severity: 'fail',
      code: 'internal_engineering_jargon',
      count: jargonHits.length,
      detail: `Internal engineering / forbidden jargon leaked into prose: ${Array.from(new Set(jargonHits)).slice(0, 6).join(', ')}`,
    });
    penalty += Math.min(28, jargonHits.length * 10);
  }

  if (!disabled.has('em_dash_interruptions') && emDashCount > 0 && isTex) {
    issues.push({
      severity: emDashCount >= 3 ? 'fail' : 'warn',
      code: 'em_dash_interruptions',
      count: emDashCount,
      detail: `${emDashCount} em-dash ("---") interruption(s) in body text.`,
    });
    penalty += Math.min(18, emDashCount * 5);
  }

  if (!disabled.has('prose_boldface') && bodyBoldCount > 0 && isTex) {
    issues.push({
      severity: 'fail',
      code: 'prose_boldface',
      count: bodyBoldCount,
      detail: `${bodyBoldCount} \\textbf{} occurrence(s) in running prose (reserve bold strictly for tables/headings).`,
    });
    penalty += Math.min(24, bodyBoldCount * 8);
  }

  if (!disabled.has('prose_texttt') && bodyTextttCount > 0 && isTex) {
    issues.push({
      severity: 'warn',
      code: 'prose_texttt',
      count: bodyTextttCount,
      detail: `${bodyTextttCount} \\texttt{} code-font token(s) in body prose.`,
    });
    penalty += Math.min(12, bodyTextttCount * 3);
  }

  if (!disabled.has('defensive_qualifiers') && stackedQuals >= Math.max(3, Math.ceil(nSents * 0.04))) {
    issues.push({
      severity: 'warn',
      code: 'defensive_qualifiers',
      count: stackedQuals,
      detail: `${stackedQuals} repeated mechanical qualifier(s) ("strictly ...", "regular-exchange", etc.); state once in Methodology/Data.`,
    });
    penalty += Math.min(14, stackedQuals * 3);
  }

  const sc = config.semicolons || PRESET_CONFIGS['academic-en'].semicolons;
  if (
    !disabled.has('semicolon_chaining') &&
    semicolons >= Number(sc.minWarnCount ?? 3) &&
    semicolons / nSents > Number(sc.maxWarnRatio ?? 0.08)
  ) {
    issues.push({
      severity: 'warn',
      code: 'semicolon_chaining',
      count: semicolons,
      detail: `${semicolons} semicolon(s) splicing distinct claims; prefer clean separate sentences.`,
    });
    penalty += Math.min(Number(sc.penaltyCap ?? 10), semicolons * 2);
  }

  const score = Math.max(0, 100 - penalty);
  const hasFail = issues.some((i) => i.severity === 'fail');
  const passScore = Number(config.passScore ?? 78);
  const passed = !hasFail && score >= passScore;

  return {
    passed,
    score,
    profile: effectiveProfile,
    language: 'en',
    scoringMode: config.scoringMode,
    styleGuidePath: resolvedGuide || styleGuidePath || null,
    configSources,
    targetFile: resolvedTarget,
    metrics: {
      sentences: sents.length,
      avgSentenceWords: avgWords,
      maxSentenceWords: maxWords,
      longSentences40: long40,
      longSentences55: long55,
      longSentenceWarnThreshold: warnWords,
      longSentenceFailThreshold: failWords,
      longSentenceRatio: Math.round(warnRatio * 1000) / 1000,
      complexCommaSentences: commas3,
      semicolons,
      parentheticalNumbers: numParens,
      trailingParticiples: trailingIng,
      emDashes: emDashCount,
      bodyBoldCount,
      aiClicheCount: clicheHits.length,
      engineeringJargonCount: jargonHits.length,
      stackedQualifiers: stackedQuals,
      singleBlockViolations: singleBlockViolations.length,
    },
    issues,
    summary: passed
      ? `Style PASS (${effectiveProfile}, score ${score}/100, avg ${avgWords}w/sent, 0 blockers).`
      : `Style NEEDS PURIFICATION (${effectiveProfile}, score ${score}/100, avg ${avgWords}w/sent, ${issues.length} issue group(s)).`,
  };
}
