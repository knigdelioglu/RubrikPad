import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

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

test('UI components contain zero banned default blue, capsule pill, or slate white card classes', () => {
  const rootDir = process.cwd();
  const files = [
    path.join(rootDir, 'src', 'App.tsx'),
    ...collectTsxFiles(path.join(rootDir, 'src', 'components')),
  ];

  const bannedPatterns: { label: string; regex: RegExp }[] = [
    { label: 'default Tailwind blue-* utility', regex: /\b(?:bg|text|border|ring|from|to|via|accent|fill|stroke)-blue-\d+\b/ },
    { label: 'rounded-full capsule utility', regex: /\brounded-full\b/ },
    { label: 'stark bg-white card surface', regex: /\bbg-white\b/ },
    { label: 'cold slate border/background', regex: /\b(?:bg|border|text)-slate-\d+\b/ },
  ];

  const violations: string[] = [];

  for (const filePath of files) {
    const content = fs.readFileSync(filePath, 'utf8');
    const relPath = path.relative(rootDir, filePath);
    for (const { label, regex } of bannedPatterns) {
      const match = content.match(regex);
      if (match) {
        violations.push(`${relPath}: found ${label} (${match[0]})`);
      }
    }
  }

  assert.deepEqual(violations, []);
});

test('global stylesheet defines warm cotton paper, carbon ink, vermilion stamp tokens, and dark mode variant', () => {
  const cssPath = path.join(process.cwd(), 'src', 'index.css');
  const css = fs.readFileSync(cssPath, 'utf8');

  assert.match(css, /@custom-variant dark/);
  assert.match(css, /--paper-canvas:\s*#F3EDE2/i);
  assert.match(css, /--paper-sheet:\s*#FAF6EE/i);
  assert.match(css, /--ink-primary:\s*#1A1714/i);
  assert.match(css, /--accent-stamp:\s*#B53924/i);
  assert.match(css, /feTurbulence/);
});

test('HTML entry point loads Fraunces, Plus Jakarta Sans, and IBM Plex Mono typography', () => {
  const htmlPath = path.join(process.cwd(), 'index.html');
  const html = fs.readFileSync(htmlPath, 'utf8');

  assert.match(html, /Fraunces/);
  assert.match(html, /Plus\+Jakarta\+Sans/);
  assert.match(html, /IBM\+Plex\+Mono/);
});
