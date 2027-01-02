/**
 * Deterministic, 0-token Prose Style & Anti-GPT-Contagion Scanner (Cross-Swarm v0.4.0).
 * Supports:
 *  - academic-en : Financial econometrics / top journal anti-AI & anti-report prose hygiene
 *  - concise-cn  : Crisp, direct Simplified Chinese without AI boilerplate or corporate filler
 *  - custom      : Runs baseline structural checks + attaches user's custom style guide path
 */
import fs from 'node:fs';
import path from 'node:path';

const EN_AI_CLICHES = [
  /\bcrucially\b/gi,
  /\bwithout a single exception\b/gi,
  /\bon every single one of\b/gi,
  /\bmask(?:s|ed|ing)? marked differences\b/gi,
  /\bwhere economic stakes are highest\b/gi,
  /\bmethodologically,\b[\s\S]{0,400}\bpractically,\b/gi,
  /\bdelve(?:s|d|ing)? into\b/gi,
  /\bunderscor(?:e|es|ed|ing) the importance\b/gi,
  /\bcool-blue\b/gi,
  /\bwarm-amber\b/gi,
  /\bhorizontally spanning\b/gi,
  /\bdashed asset lanes\b/gi,
];

const EN_ENGINEERING_JARGON = [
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
  /\b(strictly historical|strictly causal|strictly below|regular-exchange|executable self-financing)\b/gi;

const CN_AI_BOILERPLATE = [
  /值得注意的是/g,
  /总而言之/g,
  /综上所述/g,
  /不可否认的是/g,
  /显而易见的是/g,
  /核心抓手/g,
  /全面赋能/g,
  /形成(?:完整)?闭环/g,
  /不仅如此，更重要的是/g,
  /从某种意义上来说/g,
];

function stripNonProse(raw, ext = '') {
  let text = String(raw || '');
  const isTex = ext === '.tex' || /\\begin\{document\}|\\section\{/.test(text);

  if (isTex) {
    // Remove preamble if full document
    const docIdx = text.indexOf('\\begin{document}');
    if (docIdx !== -1) text = text.slice(docIdx + '\\begin{document}'.length);
    const endIdx = text.indexOf('\\end{document}');
    if (endIdx !== -1) text = text.slice(0, endIdx);

    // Preserve raw body for TeX-specific checks BEFORE stripping formatting commands
    const rawBody = text
      .replace(/%.*$/gm, '')
      .replace(/\\begin\{(equation|align|figure|table|tabular|highlights|keyword|thebibliography)\*?\}[\s\S]*?\\end\{\1\*?\}/g, ' ');

    const bodyBoldCount = (rawBody.match(/\\textbf\{/g) || []).length;
    const bodyTextttCount = (rawBody.match(/\\texttt\{/g) || []).length;
    const emDashCount = (rawBody.match(/---|—/g) || []).length;

    const clean = rawBody
      .replace(/\\input\{[^}]+\}/g, ' ')
      .replace(/\\(label|caption|section|subsection|subsubsection|paragraph|bibliographystyle|bibliography)\*?\{[^}]*\}/g, ' ')
      .replace(/\\cite[pt]?(?:\[[^\]]*\])?\{[^}]+\}/g, 'Citation')
      .replace(/\\(?:eq)?ref\{[^}]+\}/g, 'X')
      .replace(/\\(?:emph|textit|textbf|texttt)\{([^}]*)\}/g, '$1')
      .replace(/\$[^$]+\$/g, ' MATH ')
      .replace(/\\[a-zA-Z]+\*?(?:\[[^\]]*\])?/g, ' ')
      .replace(/[{}~]/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();

    return { clean, rawBody, bodyBoldCount, bodyTextttCount, emDashCount, isTex: true };
  }

  // Markdown / plain text
  const rawBody = text.replace(/```[\s\S]*?```/g, ' ');
  const bodyBoldCount = (rawBody.match(/\*\*[^*\n]{2,80}\*\*/g) || []).length;
  const emDashCount = (rawBody.match(/---|——|—/g) || []).length;
  const clean = rawBody
    .replace(/^#{1,6}\s+.*$/gm, ' ')
    .replace(/^\|.*\|$/gm, ' ')
    .replace(/`[^`]+`/g, ' CODE ')
    .replace(/\[([^\]]+)\]\([^)]+\)/g, '$1')
    .replace(/[*_>]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

  return { clean, rawBody, bodyBoldCount, bodyTextttCount: 0, emDashCount, isTex: false };
}

function splitEnglishSentences(clean) {
  return clean
    .replace(/\b(e\.g|i\.e|vs|et al|Fig|Tab|Eq|Sec|No|Dr|Prof|U\.S)\./gi, '$1_DOT_')
    .split(/(?<=[.!?])\s+(?=[A-Z0-9"'])/)
    .map((s) => s.replace(/_DOT_/g, '.').trim())
    .filter((s) => s.split(/\s+/).filter(Boolean).length >= 5);
}

function splitChineseSentences(clean) {
  return clean
    .split(/[。！？\n]+/)
    .map((s) => s.trim())
    .filter((s) => s.length >= 6);
}

function collectPatternMatches(text, patterns) {
  const hits = [];
  for (const re of patterns) {
    const m = text.match(re);
    if (m && m.length) {
      hits.push(...m.slice(0, 4).map((x) => x.replace(/\s+/g, ' ').trim()));
    }
  }
  return hits;
}

export function runStyleCheck({
  text = '',
  filePath = null,
  profile = 'academic-en',
  styleGuidePath = null,
} = {}) {
  let content = String(text || '');
  let ext = '';
  if (filePath) {
    const resolved = path.resolve(filePath);
    if (!fs.existsSync(resolved)) {
      throw new Error(`Style check target file not found: ${resolved}`);
    }
    content = fs.readFileSync(resolved, 'utf8');
    ext = path.extname(resolved).toLowerCase();
  }

  const effectiveProfile = profile || 'academic-en';
  if (effectiveProfile === 'none') {
    return {
      passed: true,
      score: 100,
      profile: 'none',
      targetFile: filePath ? path.resolve(filePath) : null,
      metrics: {},
      issues: [],
      summary: 'Style Gate disabled (profile=none).',
    };
  }

  const { clean, rawBody, bodyBoldCount, bodyTextttCount, emDashCount, isTex } = stripNonProse(content, ext);
  const issues = [];
  let penalty = 0;

  if (effectiveProfile === 'concise-cn') {
    const sents = splitChineseSentences(clean);
    const lens = sents.map((s) => s.length);
    const avgChars = lens.length ? Math.round((lens.reduce((a, b) => a + b, 0) / lens.length) * 10) / 10 : 0;
    const maxChars = lens.length ? Math.max(...lens) : 0;
    const long80 = lens.filter((n) => n >= 80).length;
    const numParens = (rawBody.match(/[（(][^）)\n]*\d[^）)\n]*[）)]/g) || []).length;
    const boilerplateHits = collectPatternMatches(clean, CN_AI_BOILERPLATE);

    if (long80 > 0) {
      issues.push({
        severity: long80 >= 3 ? 'fail' : 'warn',
        code: 'cn_long_sentences',
        count: long80,
        detail: `${long80} Chinese sentence(s) >= 80 chars (max ${maxChars}); split stacked clauses.`,
      });
      penalty += long80 * 8;
    }
    if (boilerplateHits.length > 0) {
      issues.push({
        severity: boilerplateHits.length >= 2 ? 'fail' : 'warn',
        code: 'cn_ai_boilerplate',
        count: boilerplateHits.length,
        detail: `AI/corporate filler detected: ${Array.from(new Set(boilerplateHits)).slice(0, 6).join(', ')}`,
      });
      penalty += boilerplateHits.length * 10;
    }
    if (numParens >= 6) {
      issues.push({
        severity: 'warn',
        code: 'cn_parenthetical_numbers',
        count: numParens,
        detail: `${numParens} parenthetical number groups; let tables carry raw numbers.`,
      });
      penalty += Math.min(20, numParens * 2);
    }
    if (bodyBoldCount >= 12) {
      issues.push({
        severity: 'warn',
        code: 'cn_excessive_bold',
        count: bodyBoldCount,
        detail: `${bodyBoldCount} bold spans in prose; reduce visual bold clutter.`,
      });
      penalty += 8;
    }

    const score = Math.max(0, 100 - penalty);
    const hasFail = issues.some((i) => i.severity === 'fail');
    const passed = !hasFail && score >= 78;
    return {
      passed,
      score,
      profile: effectiveProfile,
      styleGuidePath: styleGuidePath || null,
      targetFile: filePath ? path.resolve(filePath) : null,
      metrics: {
        sentences: sents.length,
        avgSentenceChars: avgChars,
        maxSentenceChars: maxChars,
        longSentences80: long80,
        parentheticalNumbers: numParens,
        aiBoilerplateCount: boilerplateHits.length,
        bodyBoldCount,
      },
      issues,
      summary: passed
        ? `Style PASS (concise-cn, score ${score}/100, avg ${avgChars} chars/sent).`
        : `Style NEEDS PURIFICATION (concise-cn, score ${score}/100, ${issues.length} issue group(s)).`,
    };
  }

  // Default: academic-en & custom (financial econometrics / top journal English prose hygiene)
  const sents = splitEnglishSentences(clean);
  const lens = sents.map((s) => s.split(/\s+/).filter(Boolean).length);
  const avgWords = lens.length ? Math.round((lens.reduce((a, b) => a + b, 0) / lens.length) * 10) / 10 : 0;
  const maxWords = lens.length ? Math.max(...lens) : 0;
  const long40 = lens.filter((n) => n >= 40).length;
  const long55 = lens.filter((n) => n >= 55).length;
  const commas3 = sents.filter((s) => (s.match(/,/g) || []).length >= 3).length;
  const semicolons = (clean.match(/;/g) || []).length;
  const numParens = (rawBody.match(/\([^)\n]*\d[^)\n]*\)/g) || []).length;
  const trailingIng = (clean.match(EN_TRAILING_PARTICIPLE_RE) || []).length;
  const stackedQuals = (clean.match(EN_STACKED_QUALIFIERS_RE) || []).length;
  const clicheHits = collectPatternMatches(clean, EN_AI_CLICHES);
  const jargonHits = collectPatternMatches(clean, EN_ENGINEERING_JARGON);

  if (long55 > 0) {
    issues.push({
      severity: 'fail',
      code: 'ultra_long_sentences',
      count: long55,
      detail: `${long55} sentence(s) >= 55 words (max ${maxWords}w). Must split into crisp SVO sentences.`,
    });
    penalty += long55 * 14;
  }
  if (avgWords > 26 || long40 >= Math.max(3, Math.ceil(sents.length * 0.14))) {
    issues.push({
      severity: avgWords > 30 ? 'fail' : 'warn',
      code: 'high_sentence_length',
      count: long40,
      detail: `Average sentence length ${avgWords}w (target 18–24w), with ${long40} sentence(s) >= 40w.`,
    });
    penalty += avgWords > 30 ? 18 : 9;
  }
  if (numParens >= Math.max(4, Math.ceil(sents.length * 0.12))) {
    issues.push({
      severity: numParens >= 10 ? 'fail' : 'warn',
      code: 'parenthetical_number_dump',
      count: numParens,
      detail: `${numParens} parenthetical number groups in prose; let tables carry raw numbers and p-values.`,
    });
    penalty += Math.min(24, numParens * 2);
  }
  if (trailingIng >= Math.max(2, Math.ceil(sents.length * 0.1))) {
    issues.push({
      severity: trailingIng >= 4 ? 'fail' : 'warn',
      code: 'trailing_participles',
      count: trailingIng,
      detail: `${trailingIng} trailing "-ing" participial clause(s) (", leaving/showing/confirming/underscoring..."). Convert to clean independent sentences.`,
    });
    penalty += trailingIng * 5;
  }
  if (clicheHits.length > 0) {
    issues.push({
      severity: 'fail',
      code: 'ai_cliches',
      count: clicheHits.length,
      detail: `AI rhetoric / visual-spec phrasing detected: ${Array.from(new Set(clicheHits)).slice(0, 6).join(', ')}`,
    });
    penalty += clicheHits.length * 10;
  }
  if (jargonHits.length > 0) {
    issues.push({
      severity: 'fail',
      code: 'internal_engineering_jargon',
      count: jargonHits.length,
      detail: `Internal engineering terms leaked into prose: ${Array.from(new Set(jargonHits)).slice(0, 6).join(', ')}`,
    });
    penalty += jargonHits.length * 10;
  }
  if (emDashCount > 0 && isTex) {
    issues.push({
      severity: emDashCount >= 3 ? 'fail' : 'warn',
      code: 'em_dash_interruptions',
      count: emDashCount,
      detail: `${emDashCount} em-dash ("---") interruption(s) in body text.`,
    });
    penalty += emDashCount * 5;
  }
  if (bodyBoldCount > 0 && isTex) {
    issues.push({
      severity: 'fail',
      code: 'prose_boldface',
      count: bodyBoldCount,
      detail: `${bodyBoldCount} \\textbf{} occurrence(s) in running prose (reserve bold strictly for tables/headings).`,
    });
    penalty += bodyBoldCount * 8;
  }
  if (bodyTextttCount > 0 && isTex) {
    issues.push({
      severity: 'warn',
      code: 'prose_texttt',
      count: bodyTextttCount,
      detail: `${bodyTextttCount} \\texttt{} code-font token(s) in body prose.`,
    });
    penalty += Math.min(12, bodyTextttCount * 3);
  }
  if (stackedQuals >= 3) {
    issues.push({
      severity: 'warn',
      code: 'defensive_qualifiers',
      count: stackedQuals,
      detail: `${stackedQuals} repeated mechanical qualifier(s) ("strictly ...", "regular-exchange", etc.); state once in Methodology/Data.`,
    });
    penalty += stackedQuals * 3;
  }
  if (semicolons >= Math.max(3, Math.ceil(sents.length * 0.1))) {
    issues.push({
      severity: 'warn',
      code: 'semicolon_chaining',
      count: semicolons,
      detail: `${semicolons} semicolon(s) splicing distinct claims; prefer clean separate sentences.`,
    });
    penalty += Math.min(12, semicolons * 2);
  }

  const score = Math.max(0, 100 - penalty);
  const hasFail = issues.some((i) => i.severity === 'fail');
  const passed = !hasFail && score >= 78;

  return {
    passed,
    score,
    profile: effectiveProfile,
    styleGuidePath: styleGuidePath || null,
    targetFile: filePath ? path.resolve(filePath) : null,
    metrics: {
      sentences: sents.length,
      avgSentenceWords: avgWords,
      maxSentenceWords: maxWords,
      longSentences40: long40,
      longSentences55: long55,
      complexCommaSentences: commas3,
      semicolons,
      parentheticalNumbers: numParens,
      trailingParticiples: trailingIng,
      emDashes: emDashCount,
      bodyBoldCount,
      aiClicheCount: clicheHits.length,
      engineeringJargonCount: jargonHits.length,
      stackedQualifiers: stackedQuals,
    },
    issues,
    summary: passed
      ? `Style PASS (${effectiveProfile}, score ${score}/100, avg ${avgWords}w/sent, 0 blockers).`
      : `Style NEEDS PURIFICATION (${effectiveProfile}, score ${score}/100, avg ${avgWords}w/sent, ${issues.length} issue group(s)).`,
  };
}
