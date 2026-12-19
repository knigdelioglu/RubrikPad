import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
  MAX_UI_WORDS,
  countUiWords,
  countRawTokens,
  compactToMaxWords,
  formatSubjectLabel,
  formatRubricTitle,
  formatCriterionTitle,
  formatLevelLabel,
  formatCategoryLabel,
  formatSessionTitle,
  formatStudentShortName,
  formatCompactError,
  formatGroupName,
} from './compactUiText.ts';
import { INITIAL_RUBRICS } from '../data/seedData.ts';

function collectTsxFiles(dir: string): string[] {
  const results: string[] = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const fullPath = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      results.push(...collectTsxFiles(fullPath));
    } else if (entry.isFile() && entry.name.endsWith('.tsx')) {
      results.push(fullPath);
    }
  }
  return results;
}

test('compactUiText word counting and clamping enforce strict <= 3 word budget', () => {
  assert.equal(MAX_UI_WORDS, 3);
  assert.equal(countUiWords(''), 0);
  assert.equal(countUiWords('   '), 0);
  assert.equal(countUiWords('· — |'), 0);
  assert.equal(countUiWords('Edebiyat'), 1);
  assert.equal(countUiWords('Kitap 70+30'), 2);
  assert.equal(countUiWords('En Sert Kırılma'), 3);
  assert.equal(countUiWords('Bu metin dört kelimedir'), 4);

  assert.equal(countRawTokens('En Sert Kırılma'), 3);
  assert.equal(countRawTokens('A · B'), 3);

  assert.equal(
    compactToMaxWords('Çok uzun bir açıklama paragrafı buraya yazıldı'),
    'Çok uzun bir'
  );
  assert.equal(
    compactToMaxWords('Başlık (parantez içi uzun detay) — alt başlık | ekstra'),
    'Başlık alt başlık'
  );
  assert.equal(formatSubjectLabel('Türk Dili ve Edebiyatı'), 'Edebiyat');
  assert.equal(formatSubjectLabel('Din Kültürü ve Ahlak Bilgisi'), 'Din Kültürü');
  assert.equal(formatRubricTitle('Edebî Eser Okuma ve Sunum'), 'Edebî Sunum');
  assert.equal(
    formatCriterionTitle('Yorumları metinsel kanıt ve karşılaştırmalarla destekleme'),
    'Metinsel Kanıt'
  );
  assert.equal(formatLevelLabel('Çok İyi / Tam Başarı'), 'Çok İyi');
  assert.equal(formatCategoryLabel('1. Kitap İçeriği (70 Puan)'), 'Kitap İçeriği');
  assert.equal(formatSessionTitle('Edebî Eser Okuma ve Sunum'), 'Edebî Sunum');
  assert.equal(
    formatStudentShortName('Ahmet Mehmet Caner Yılmaz Kaya'),
    'Ahmet Mehmet Caner'
  );
  assert.equal(
    formatCompactError('Veritabanı bağlantısı beklenmeyen bir hata nedeniyle kesildi'),
    'Veritabanı bağlantısı beklenmeyen'
  );
  assert.equal(formatCompactError('', 'Hata'), 'Hata');
  assert.equal(formatGroupName('Grup 1: Çalışma Ekibi'), 'Grup 1');
  assert.equal(formatCategoryLabel('İçerik ve Amaç'), 'İçerik Amaç');
  assert.equal(compactToMaxWords('Bilgi ve İletişim Becerileri', 2), 'Bilgi');
});

test('all built-in rubrics, criteria, categories, subjects, and levels compact to <= 3 words', () => {
  assert.ok(INITIAL_RUBRICS.length > 0);
  const violations: string[] = [];

  for (const rubric of INITIAL_RUBRICS) {
    const title = formatRubricTitle(rubric.title);
    if (!title || countUiWords(title) > MAX_UI_WORDS || countRawTokens(title) > MAX_UI_WORDS) {
      violations.push(`Rubric title "${rubric.title}" -> "${title}"`);
    }

    const subject = formatSubjectLabel(rubric.subject);
    if (!subject || countUiWords(subject) > MAX_UI_WORDS || countRawTokens(subject) > MAX_UI_WORDS) {
      violations.push(`Rubric subject "${rubric.subject}" -> "${subject}"`);
    }

    for (const criterion of rubric.criteria) {
      const cTitle = formatCriterionTitle(criterion.title);
      if (!cTitle || countUiWords(cTitle) > MAX_UI_WORDS || countRawTokens(cTitle) > MAX_UI_WORDS) {
        violations.push(`Criterion "${criterion.title}" -> "${cTitle}"`);
      }
      if (criterion.category) {
        const cat = formatCategoryLabel(criterion.category);
        if (!cat || countUiWords(cat) > MAX_UI_WORDS || countRawTokens(cat) > MAX_UI_WORDS) {
          violations.push(`Category "${criterion.category}" -> "${cat}"`);
        }
      }
      for (const level of criterion.levels) {
        const lvl = formatLevelLabel(level.label);
        if (!lvl || countUiWords(lvl) > MAX_UI_WORDS || countRawTokens(lvl) > MAX_UI_WORDS) {
          violations.push(`Level "${level.label}" -> "${lvl}"`);
        }
      }
    }
  }

  assert.deepEqual(violations, []);
});

interface TextHit {
  line: number;
  kind: 'jsx-text' | 'placeholder' | 'title';
  text: string;
}

/**
 * Extracts static visible JSX text nodes and placeholder/title attributes
 * from TSX source code without external AST dependencies.
 */
function extractVisibleStaticStrings(source: string): TextHit[] {
  const hits: TextHit[] = [];

  // Strip block comments and single-line comments (preserving newlines for line numbers)
  const stripped = source
    .replace(/\/\*[\s\S]*?\*\//g, (m) => m.replace(/[^\n]/g, ' '))
    .replace(/(^|[^:\\])\/\/[^\n]*/g, (m, prefix: string) => prefix + ' '.repeat(m.length - prefix.length));

  const lineOf = (idx: number): number => {
    let line = 1;
    for (let i = 0; i < idx; i++) {
      if (stripped.charCodeAt(i) === 10) line++;
    }
    return line;
  };

  // 1. Check placeholder="..." and title="..." string literal attributes
  for (const attr of ['placeholder', 'title'] as const) {
    const regex = new RegExp(`\\b${attr}=(?:"([^"\\n]+)"|'([^'\\n]+)')`, 'g');
    for (const match of stripped.matchAll(regex)) {
      const text = (match[1] ?? match[2] ?? '').trim();
      if (!text) continue;
      if (countUiWords(text) > MAX_UI_WORDS) {
        hits.push({
          line: lineOf(match.index ?? 0),
          kind: attr,
          text,
        });
      }
    }
  }

  // 2. Check static JSX text segments between closing `>` of a JSX opening tag and next `<` or `{`
  // We scan tags safely by finding `return (` JSX bodies or matching `>text<` where the preceding tag
  // is a real JSX tag (not an arrow function `=>` or TypeScript generic/comparison).
  const jsxTextRegex = /<([A-Za-z][A-Za-z0-9._-]*)(\s(?:[^>"']|"[^"]*"|'[^']*'|\{[^}]*\})*)?>([^<>{}]+)</g;
  for (const match of stripped.matchAll(jsxTextRegex)) {
    const tagName = match[1] ?? '';
    const attrs = match[2] ?? '';
    const rawText = match[3] ?? '';

    // Skip screen-reader-only helper nodes and non-rendered style/script/title tags
    if (attrs.includes('sr-only') || tagName === 'style' || tagName === 'script') {
      continue;
    }

    const normalized = rawText.replace(/\s+/g, ' ').trim();
    if (!normalized) continue;
    // Ignore TypeScript/JS code fragments accidentally matching `<T> ... <`
    if (/[;={}()[\]]/.test(normalized) || /^(&&|\|\||=>|\?:)/.test(normalized)) {
      continue;
    }

    if (countUiWords(normalized) > MAX_UI_WORDS) {
      hits.push({
        line: lineOf(match.index ?? 0),
        kind: 'jsx-text',
        text: normalized,
      });
    }
  }

  return hits;
}

test('all static JSX text, placeholders, and tooltips in src/App.tsx and src/components stay <= 3 words', () => {
  const rootDir = process.cwd();
  const files = [
    path.join(rootDir, 'src', 'App.tsx'),
    ...collectTsxFiles(path.join(rootDir, 'src', 'components')),
  ];

  const violations: string[] = [];

  for (const filePath of files) {
    const content = fs.readFileSync(filePath, 'utf8');
    const relPath = path.relative(rootDir, filePath);
    const hits = extractVisibleStaticStrings(content);
    for (const hit of hits) {
      violations.push(
        `${relPath}:${hit.line} [${hit.kind}] (${countUiWords(hit.text)} words): "${hit.text}"`
      );
    }
  }

  assert.deepEqual(violations, []);
});
