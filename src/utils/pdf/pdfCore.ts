import { PDFDocument, rgb, type PDFFont, type PDFPage } from 'pdf-lib';
import fontkit from '@pdf-lib/fontkit';
import { Capacitor } from '@capacitor/core';
import { SafBackupBridge } from '../backupFileService.ts';
import {
  LIBERATION_MONO_REGULAR_TTF_BASE64,
  LIBERATION_MONO_BOLD_TTF_BASE64,
} from '../embeddedTurkishFont.ts';
import {
  loadInstitutionSettings,
  sanitizeInstitutionSettings,
} from '../../storage/preferences.ts';

export type PdfColumnPreset = 'names_only' | 'with_scores' | 'with_notes';
export type DualReportMode = 'both' | 'book' | 'speaking';

export interface PdfColumnOptions {
  preset?: PdfColumnPreset;
  showCriterionScores?: boolean;
  showFinalScoreAndLevel?: boolean;
  showObservationNotes?: boolean;
  showSignatures?: boolean;
  dualReportMode?: DualReportMode;
  schoolName?: string;
  teacherName?: string;
  principalName?: string;
}

export interface PdfFonts {
  regular: PDFFont;
  bold: PDFFont;
}

let cachedRegularBytes: Uint8Array | null = null;
let cachedBoldBytes: Uint8Array | null = null;

function decodeBase64ToBytes(b64: string): Uint8Array {
  if (typeof Buffer !== 'undefined') {
    const buf = Buffer.from(b64, 'base64');
    return new Uint8Array(buf.buffer, buf.byteOffset, buf.byteLength);
  }
  const binary = atob(b64);
  const out = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) out[i] = binary.charCodeAt(i);
  return out;
}

export function resolvePdfColumnOptions(
  options?: PdfColumnOptions
): Required<PdfColumnOptions> {
  const preset: PdfColumnPreset = options?.preset || 'with_notes';
  const stored = loadInstitutionSettings();
  const institution = sanitizeInstitutionSettings({
    schoolName: options?.schoolName ?? stored.schoolName,
    teacherName: options?.teacherName ?? stored.teacherName,
    principalName: options?.principalName ?? stored.principalName,
  });
  const defaults = {
    names_only: { showCriterionScores: false, showFinalScoreAndLevel: false, showObservationNotes: false, showSignatures: true },
    with_scores: { showCriterionScores: true, showFinalScoreAndLevel: true, showObservationNotes: false, showSignatures: true },
    with_notes: { showCriterionScores: true, showFinalScoreAndLevel: true, showObservationNotes: true, showSignatures: true },
  }[preset];
  return {
    preset,
    showCriterionScores: options?.showCriterionScores ?? defaults.showCriterionScores,
    showFinalScoreAndLevel: options?.showFinalScoreAndLevel ?? defaults.showFinalScoreAndLevel,
    showObservationNotes: options?.showObservationNotes ?? defaults.showObservationNotes,
    showSignatures: options?.showSignatures ?? defaults.showSignatures,
    dualReportMode: options?.dualReportMode || 'both',
    schoolName: institution.schoolName,
    teacherName: institution.teacherName,
    principalName: institution.principalName,
  };
}

export async function createTurkishPdfDocument(): Promise<{ doc: PDFDocument; fonts: PdfFonts }> {
  const doc = await PDFDocument.create();
  doc.registerFontkit(fontkit);
  if (!cachedRegularBytes) cachedRegularBytes = decodeBase64ToBytes(LIBERATION_MONO_REGULAR_TTF_BASE64);
  if (!cachedBoldBytes) cachedBoldBytes = decodeBase64ToBytes(LIBERATION_MONO_BOLD_TTF_BASE64);
  const regular = await doc.embedFont(cachedRegularBytes, { subset: true });
  const bold = await doc.embedFont(cachedBoldBytes, { subset: true });
  return { doc, fonts: { regular, bold } };
}

export function normalizePdfTextLine(text: string): string {
  return String(text ?? '')
    .normalize('NFC')
    .replace(/\u2014|\u2013/g, '-')
    .replace(/\u2026/g, '...')
    .replace(/\u00a0/g, ' ')
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/[\u201c\u201d]/g, '"')
    .replace(/[\u2022\u00b7]/g, '-')
    .replace(/\u2192/g, '->')
    .replace(/\u2190/g, '<-')
    .replace(/\u2265/g, '>=')
    .replace(/\u2264/g, '<=')
    .replace(/[\u0000-\u001f\u007f\u2028\u2029]+/g, ' ')
    .replace(/\s{2,}/g, ' ')
    .trim();
}

export function chunkArray<T>(items: T[], size: number): T[][] {
  const out: T[][] = [];
  for (let i = 0; i < items.length; i += size) out.push(items.slice(i, i + size));
  return out;
}

export function wrapTextToWidth(
  text: string,
  font: PDFFont,
  fontSize: number,
  maxWidth: number
): string[] {
  const normalized = normalizePdfTextLine(text);
  if (!normalized) return [''];
  const words = normalized.split(' ');
  const lines: string[] = [];
  let current = '';

  for (const word of words) {
    const candidate = current ? `${current} ${word}` : word;
    if (font.widthOfTextAtSize(candidate, fontSize) <= maxWidth) {
      current = candidate;
      continue;
    }
    if (current) lines.push(current);
    if (font.widthOfTextAtSize(word, fontSize) <= maxWidth) {
      current = word;
    } else {
      let chunk = '';
      for (const ch of word) {
        if (chunk && font.widthOfTextAtSize(chunk + ch, fontSize) > maxWidth) {
          lines.push(chunk);
          chunk = ch;
        } else {
          chunk += ch;
        }
      }
      current = chunk;
    }
  }
  if (current) lines.push(current);
  return lines.length > 0 ? lines : [''];
}

export function drawPdfText(
  page: PDFPage,
  text: string,
  x: number,
  y: number,
  font: PDFFont,
  size: number,
  color = rgb(0.1, 0.09, 0.08)
): void {
  const clean = normalizePdfTextLine(text);
  if (!clean) return;
  page.drawText(clean, { x, y, size, font, color });
}

export function drawPdfCellBox(
  page: PDFPage,
  x: number,
  y: number,
  width: number,
  height: number,
  borderColor = rgb(0.25, 0.22, 0.19),
  lineWidth = 0.5
): void {
  page.drawRectangle({
    x,
    y,
    width,
    height,
    borderColor,
    borderWidth: lineWidth,
  });
}

export function drawHeaderBanner(
  page: PDFPage,
  fonts: PdfFonts,
  title: string,
  subtitle: string,
  schoolName?: string,
  marginX = 36
): number {
  const { width, height } = page.getSize();
  let y = height - 32;
  if (schoolName) {
    drawPdfText(page, schoolName, marginX, y, fonts.bold, 9, rgb(0.3, 0.27, 0.24));
    y -= 16;
  }
  drawPdfText(page, title, marginX, y, fonts.bold, 12.5);
  y -= 14;
  if (subtitle) {
    drawPdfText(page, subtitle, marginX, y, fonts.regular, 8.5, rgb(0.3, 0.27, 0.24));
    y -= 12;
  }
  page.drawLine({
    start: { x: marginX, y },
    end: { x: width - marginX, y },
    thickness: 0.9,
    color: rgb(0.2, 0.18, 0.16),
  });
  return y - 14;
}

export function drawFooterSignatures(
  page: PDFPage,
  fonts: PdfFonts,
  colOpts: Required<PdfColumnOptions>,
  pageIndex: number,
  totalPages: number,
  marginX = 36,
  subjectLabel?: string
): void {
  const { width } = page.getSize();
  const lineY = 44;
  page.drawLine({
    start: { x: marginX, y: lineY },
    end: { x: width - marginX, y: lineY },
    thickness: 0.5,
    color: rgb(0.45, 0.41, 0.36),
  });
  if (colOpts.showSignatures) {
    const teacherRole = subjectLabel ? `${subjectLabel} Öğretmeni` : 'Ders Öğretmeni';
    drawPdfText(page, `${teacherRole}: ${colOpts.teacherName || '....................'}`, marginX, 28, fonts.regular, 8);
    drawPdfText(page, `Okul Müdürü: ${colOpts.principalName || '....................'}`, width * 0.42, 28, fonts.regular, 8);
  }
  drawPdfText(page, `Sayfa ${pageIndex + 1} / ${totalPages}`, width - marginX - 72, 28, fonts.regular, 8, rgb(0.35, 0.32, 0.29));
}

export function formatPdfClassLabel(classroom?: { name?: string; gradeLevel?: string } | null): string {
  if (!classroom?.name) return 'Sınıf';
  const rawName = classroom.name.trim();
  if (/sınıfı$/i.test(rawName)) return rawName;
  const gradePrefix = classroom.gradeLevel ? classroom.gradeLevel.replace(/\.\s*Sınıf/i, '').trim() : '';
  if (rawName.includes('-') || rawName.includes('/')) {
    return `${rawName.toLocaleUpperCase('tr-TR')} Sınıfı`;
  }
  if (gradePrefix && rawName.length <= 2) {
    return `${gradePrefix}/${rawName.toLocaleUpperCase('tr-TR')} Sınıfı`;
  }
  return `${classroom.gradeLevel ? `${classroom.gradeLevel} ` : ''}${rawName} Sınıfı`.replace(/\s+/g, ' ').trim();
}

export function sanitizePdfFilename(raw: string, fallback: string): string {
  return (
    raw
      .toLocaleLowerCase('tr-TR')
      .replace(/[^a-z0-9ğüşıöç]+/gi, '_')
      .replace(/^_+|_+$/g, '')
      .slice(0, 64) || fallback
  );
}

export async function triggerPdfBlobDownload(bytes: Uint8Array, filename: string): Promise<string | null> {
  if (Capacitor.isNativePlatform() && Capacitor.getPlatform() === 'android') {
    let binary = '';
    for (let offset = 0; offset < bytes.length; offset += 8192) {
      binary += String.fromCharCode(...bytes.subarray(offset, offset + 8192));
    }
    if (!SafBackupBridge.savePdfDocument) {
      throw new Error('Android PDF kaydetme köprüsü kullanılamıyor.');
    }
    const result = await SafBackupBridge.savePdfDocument({ fileName: filename, content: btoa(binary) });
    if (result.cancelled) return null;
    if (!result.saved) throw new Error(result.error || 'PDF kaydedilemedi.');
    return result.fileName || filename;
  }
  const blob = new Blob([bytes.buffer as ArrayBuffer], { type: 'application/pdf' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.setAttribute('download', filename);
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  return filename;
}

/**
 * Extracts Unicode text from a `pdf-lib` generated PDF by inflating its FlateDecode streams
 * and mapping glyph IDs per font resource via each font's own embedded `ToUnicode` CMap.
 */
export async function decodePdfTextWithToUnicode(pdfBytes: Uint8Array): Promise<string> {
  const { inflateSync } = await import('node:zlib');
  const raw = new TextDecoder('latin1').decode(pdfBytes);

  // Index PDF indirect objects (`N 0 obj ... endobj`) with inflated stream text when present.
  const objHeaders = new Map<number, string>();
  const objStreams = new Map<number, string>();
  const objRegex = /(\d+)\s+0\s+obj\b/g;
  let objMatch: RegExpExecArray | null;
  while ((objMatch = objRegex.exec(raw)) !== null) {
    const objId = Number(objMatch[1]);
    const bodyStart = objMatch.index + objMatch[0].length;
    const endObjIdx = raw.indexOf('endobj', bodyStart);
    if (endObjIdx < 0) continue;
    const slice = raw.slice(bodyStart, endObjIdx);
    const streamIdx = slice.indexOf('stream');
    if (streamIdx < 0) {
      objHeaders.set(objId, slice);
      continue;
    }
    objHeaders.set(objId, slice.slice(0, streamIdx));
    const endStreamIdx = slice.indexOf('endstream', streamIdx + 6);
    if (endStreamIdx < 0) continue;
    let absStart = bodyStart + streamIdx + 6;
    if (pdfBytes[absStart] === 0x0d && pdfBytes[absStart + 1] === 0x0a) absStart += 2;
    else if (pdfBytes[absStart] === 0x0a || pdfBytes[absStart] === 0x0d) absStart += 1;
    let absEnd = bodyStart + endStreamIdx;
    while (absEnd > absStart && (pdfBytes[absEnd - 1] === 0x0a || pdfBytes[absEnd - 1] === 0x0d)) absEnd -= 1;
    const bytes = pdfBytes.subarray(absStart, absEnd);
    try {
      objStreams.set(objId, new TextDecoder('latin1').decode(inflateSync(bytes)));
    } catch {
      objStreams.set(objId, new TextDecoder('latin1').decode(bytes));
    }
  }

  const parseCmap = (cmapText: string): Map<string, string> => {
    const map = new Map<string, string>();
    for (const blk of cmapText.matchAll(/beginbfchar([\s\S]*?)endbfchar/g)) {
      for (const m of blk[1].matchAll(/<([0-9A-Fa-f]+)>\s*<([0-9A-Fa-f]+)>/g)) {
        const units = m[2].match(/.{1,4}/g) || [];
        map.set(m[1].toUpperCase(), units.map((u) => String.fromCharCode(parseInt(u, 16))).join(''));
      }
    }
    for (const blk of cmapText.matchAll(/beginbfrange([\s\S]*?)endbfrange/g)) {
      for (const m of blk[1].matchAll(/<([0-9A-Fa-f]+)>\s*<([0-9A-Fa-f]+)>\s*<([0-9A-Fa-f]+)>/g)) {
        const start = parseInt(m[1], 16);
        const end = parseInt(m[2], 16);
        let uni = parseInt(m[3], 16);
        const padLen = m[1].length;
        for (let g = start; g <= end; g++, uni++) {
          map.set(g.toString(16).toUpperCase().padStart(padLen, '0'), String.fromCharCode(uni));
        }
      }
    }
    return map;
  };

  // Build map from font objectId -> gidToChar CMap
  const fontCmaps = new Map<number, Map<string, string>>();
  for (const [objId, hdr] of objHeaders.entries()) {
    const toUniMatch = hdr.match(/\/ToUnicode\s+(\d+)\s+0\s+R/);
    if (!toUniMatch) continue;
    const cmapText = objStreams.get(Number(toUniMatch[1]));
    if (cmapText) fontCmaps.set(objId, parseCmap(cmapText));
  }

  // Decode each page's content stream(s) using that page's own /Font dictionary
  const lines: string[] = [];
  for (const [, hdr] of objHeaders.entries()) {
    if (!/\/Type\s+\/Page\b/.test(hdr)) continue;
    const resMatch = hdr.match(/\/Font\s*<<([\s\S]*?)>>/);
    const localFonts = new Map<string, Map<string, string>>();
    if (resMatch) {
      for (const fm of resMatch[1].matchAll(/\/([A-Za-z0-9_+-]+)\s+(\d+)\s+0\s+R/g)) {
        const cmap = fontCmaps.get(Number(fm[2]));
        if (cmap) localFonts.set(fm[1], cmap);
      }
    } else {
      // Fallback: check indirect /Resources reference
      const resRef = hdr.match(/\/Resources\s+(\d+)\s+0\s+R/);
      const resHdr = resRef ? objHeaders.get(Number(resRef[1])) || '' : '';
      const fMatch = resHdr.match(/\/Font\s*<<([\s\S]*?)>>/);
      if (fMatch) {
        for (const fm of fMatch[1].matchAll(/\/([A-Za-z0-9_+-]+)\s+(\d+)\s+0\s+R/g)) {
          const cmap = fontCmaps.get(Number(fm[2]));
          if (cmap) localFonts.set(fm[1], cmap);
        }
      }
    }

    const contentIds: number[] = [];
    const singleContent = hdr.match(/\/Contents\s+(\d+)\s+0\s+R/);
    if (singleContent) contentIds.push(Number(singleContent[1]));
    else {
      const arrContent = hdr.match(/\/Contents\s*\[([\s\S]*?)\]/);
      if (arrContent) {
        for (const cm of arrContent[1].matchAll(/(\d+)\s+0\s+R/g)) contentIds.push(Number(cm[1]));
      }
    }

    let activeCmap: Map<string, string> | undefined = localFonts.values().next().value;
    const decodeHex = (hexRaw: string) => {
      if (!activeCmap) return '';
      const hex = hexRaw.toUpperCase();
      let out = '';
      for (let i = 0; i + 3 < hex.length; i += 4) out += activeCmap.get(hex.slice(i, i + 4)) ?? '';
      return out;
    };

    for (const cid of contentIds) {
      const body = objStreams.get(cid);
      if (!body) continue;
      for (const token of body.matchAll(/\/([A-Za-z0-9_+-]+)\s+[\d.]+\s+Tf|<([0-9A-Fa-f]+)>\s*Tj|\[([\s\S]*?)\]\s*TJ/g)) {
        if (token[1]) {
          activeCmap = localFonts.get(token[1]) ?? activeCmap;
        } else if (token[2]) {
          const txt = decodeHex(token[2]);
          if (txt) lines.push(txt);
        } else if (token[3]) {
          let combined = '';
          for (const h of token[3].matchAll(/<([0-9A-Fa-f]+)>/g)) combined += decodeHex(h[1]);
          if (combined) lines.push(combined);
        }
      }
    }
  }
  return lines.join('\n');
}
