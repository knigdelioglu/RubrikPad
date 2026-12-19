import test from 'node:test';
import assert from 'node:assert/strict';
import * as XLSX from 'xlsx';
import {
  parseRosterMatrix,
  parseRosterSpreadsheetBytes,
} from './rosterFileImport.ts';

test('parseRosterSpreadsheetBytes parses e-Okul XLSX with Turkish headers and skips title rows', () => {
  const wb = XLSX.utils.book_new();
  const sheet = XLSX.utils.aoa_to_sheet([
    ['T.C. MİLLÎ EĞİTİM BAKANLIĞI'],
    ['11/A Sınıf Listesi'],
    ['Sıra No', 'Okul No', 'Adı', 'Soyadı', 'Cinsiyet'],
    [1, 245, 'AYŞE NUR', 'ÇELİK', 'K'],
    [2, 246, 'ÖMER FARUK', 'ŞAHİN', 'E'],
    ['Toplam', '2 öğrenci', '', '', ''],
  ]);
  XLSX.utils.book_append_sheet(wb, sheet, 'Liste');
  const buf = XLSX.write(wb, { type: 'array', bookType: 'xlsx' }) as ArrayBuffer;

  const rows = parseRosterSpreadsheetBytes(
    '11A-liste.xlsx',
    new Uint8Array(buf),
    new Set(['246'])
  );
  assert.equal(rows.length, 2);
  assert.equal(rows[0].studentNumber, '245');
  assert.equal(rows[0].fullName, 'AYŞE NUR ÇELİK');
  assert.equal(rows[0].isValid, true);
  assert.equal(rows[1].studentNumber, '246');
  assert.equal(rows[1].isValid, false);
  assert.ok(rows[1].validationErrors.length > 0);
});

test('parseRosterSpreadsheetBytes parses semicolon CSV and TSV with full name column', () => {
  const csv = 'Okul No;Adı Soyadı\n101;ZEYNEP GÜNEŞ\n102;KADİR DEMİR';
  const csvRows = parseRosterSpreadsheetBytes(
    'liste.csv',
    new TextEncoder().encode(csv)
  );
  assert.equal(csvRows.length, 2);
  assert.equal(csvRows[0].studentNumber, '101');
  assert.equal(csvRows[0].firstName, 'ZEYNEP');
  assert.equal(csvRows[0].lastName, 'GÜNEŞ');

  const tsv = 'No\tAd Soyad\n301\tİREM KAYA\n302\tALİ ÖZTÜRK';
  const tsvRows = parseRosterSpreadsheetBytes(
    'liste.tsv',
    new TextEncoder().encode(tsv)
  );
  assert.equal(tsvRows.length, 2);
  assert.equal(tsvRows[1].fullName, 'ALİ ÖZTÜRK');
});

test('parseRosterMatrix falls back cleanly when no header row exists', () => {
  const rows = parseRosterMatrix([
    ['401', 'MEHMET YILMAZ'],
    ['402', 'ELİF ARSLAN'],
  ]);
  assert.equal(rows.length, 2);
  assert.equal(rows[0].studentNumber, '401');
  assert.equal(rows[1].studentNumber, '402');
});
