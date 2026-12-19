import type { Classroom, Rubric, Student } from '../../types.ts';
import { isDualBookSpeakingRubric } from '../../domain/index.ts';
import {
  OUTPUT_ID_BOOK,
  OUTPUT_ID_SPEAKING,
  getOutputReportCriteria,
} from '../../scoring/index.ts';
import {
  chunkArray,
  createTurkishPdfDocument,
  drawHeaderBanner,
  drawPdfCellBox,
  drawPdfText,
  wrapTextToWidth,
} from './pdfCore.ts';
import { rgb } from 'pdf-lib';

const LAND_W = 842;
const LAND_H = 595;
const MARGIN_X = 32;

export async function generateRubricCatalogPdfBytes(rubrics: Rubric[]): Promise<Uint8Array> {
  if (!rubrics || rubrics.length === 0) {
    throw new Error('PDF oluşturmak için en az bir rubrik bulunamadı.');
  }

  const { doc, fonts } = await createTurkishPdfDocument();
  const pages: Array<ReturnType<typeof doc.addPage>> = [];

  const addPage = (title: string, subtitle: string) => {
    const page = doc.addPage([LAND_W, LAND_H]);
    pages.push(page);
    return { page, y: drawHeaderBanner(page, fonts, title, subtitle, undefined, MARGIN_X) };
  };

  for (const rubric of rubrics) {
    const isDual = isDualBookSpeakingRubric(rubric);
    const bookMap = new Map<string, number>();
    const spkMap = new Map<string, number>();
    if (isDual) {
      for (const e of getOutputReportCriteria(rubric, OUTPUT_ID_BOOK)) bookMap.set(e.criterion.id, e.maximum);
      for (const e of getOutputReportCriteria(rubric, OUTPUT_ID_SPEAKING)) spkMap.set(e.criterion.id, e.maximum);
    }

    const subtitle = `${rubric.subject || 'Genel'}${rubric.gradeLevel ? ` | ${rubric.gradeLevel}` : ''}`;
    let { page, y } = addPage(rubric.title, subtitle);

    // Table column layout: Criterion (180px) + Levels (remaining width)
    const tableW = LAND_W - MARGIN_X * 2;
    const critColW = 165;
    const headerH = 20;

    drawPdfCellBox(page, MARGIN_X, y - headerH, critColW, headerH);
    drawPdfText(page, 'Ölçüt | Puan & Ağırlık', MARGIN_X + 4, y - 13, fonts.bold, 7.2);
    drawPdfCellBox(page, MARGIN_X + critColW, y - headerH, tableW - critColW, headerH);
    drawPdfText(page, 'Düzeyler ve Açıklamalar', MARGIN_X + critColW + 6, y - 13, fonts.bold, 7.2);
    y -= headerH;

    for (const criterion of rubric.criteria) {
      const levels = [...(criterion.levels || [])].sort((a, b) => a.points - b.points);
      const maxLevelPts = Math.max(...levels.map((l) => l.points), 1);
      const weightLabel = isDual
        ? [
            bookMap.has(criterion.id) ? `Kitap: ${bookMap.get(criterion.id)} Puan` : '',
            spkMap.has(criterion.id) ? `Konuşma: ${spkMap.get(criterion.id)} Puan` : '',
          ].filter(Boolean).join(' ')
        : `Ağırlık: %${criterion.weight}`;

      const critLines = [
        ...wrapTextToWidth(criterion.title, fonts.bold, 7.4, critColW - 8),
        ...wrapTextToWidth(weightLabel, fonts.regular, 6.8, critColW - 8),
      ];

      // Build line arrays for every level so zero text is ever truncated across page breaks
      const levelBlockLines: Array<{ header: string; descLines: string[] }> = levels.map((lvl, idx) => ({
        header: `${lvl.level ?? idx + 1}. Düzey - ${lvl.label} (${lvl.points}/${maxLevelPts})`,
        descLines: wrapTextToWidth(lvl.description, fonts.regular, 7.0, tableW - critColW - 14),
      }));

      // Render criterion row chunk by chunk so giant descriptions flow cleanly across pages
      const lineH = 10.6;
      const flatLines: Array<{ text: string; bold: boolean }> = [];
      for (const blk of levelBlockLines) {
        flatLines.push({ text: blk.header, bold: true });
        for (const dl of blk.descLines) flatLines.push({ text: dl, bold: false });
      }

      let cursor = 0;
      let firstSlice = true;
      while (cursor < flatLines.length || firstSlice) {
        const availH = y - 42;
        if (availH < 40) {
          ({ page, y } = addPage(`${rubric.title} (devam)`, subtitle));
          continue;
        }
        const maxRowsHere = Math.max(1, Math.floor((availH - 10) / lineH));
        const slice = flatLines.slice(cursor, cursor + maxRowsHere);
        const contentLinesCount = Math.max(slice.length, firstSlice ? critLines.length : 0);
        const boxH = Math.max(24, contentLinesCount * lineH + 10);

        drawPdfCellBox(page, MARGIN_X, y - boxH, critColW, boxH);
        if (firstSlice) {
          critLines.forEach((cl, idx) => {
            drawPdfText(page, cl, MARGIN_X + 4, y - 10 - idx * lineH, idx === 0 ? fonts.bold : fonts.regular, idx === 0 ? 7.2 : 6.6);
          });
        }

        drawPdfCellBox(page, MARGIN_X + critColW, y - boxH, tableW - critColW, boxH);
        slice.forEach((item, idx) => {
          drawPdfText(page, item.text, MARGIN_X + critColW + 6, y - 10 - idx * lineH, item.bold ? fonts.bold : fonts.regular, item.bold ? 7.2 : 7.0);
        });

        y -= boxH;
        cursor += slice.length;
        firstSlice = false;
        if (cursor < flatLines.length) {
          ({ page, y } = addPage(`${rubric.title} (devam)`, subtitle));
        }
      }
    }
  }

  pages.forEach((p, idx) => {
    drawPdfText(p, `Sayfa ${idx + 1} / ${pages.length}`, LAND_W - MARGIN_X - 70, 18, fonts.regular, 7.5, rgb(0.35, 0.32, 0.29));
  });
  return doc.save({ useObjectStreams: false });
}

export async function generateBlankRubricSheetPdfBytes(
  rubric: Rubric,
  classroom: Classroom,
  students: Student[]
): Promise<Uint8Array> {
  const activeStudents = students
    .filter((s) => s.classId === classroom.id && !s.archived)
    .sort((a, b) => Number(a.studentNumber) - Number(b.studentNumber));

  if (activeStudents.length === 0) {
    throw new Error('Bu sınıfta aktif öğrenci bulunamadı.');
  }

  const isDual = isDualBookSpeakingRubric(rubric);
  const sections = isDual
    ? [
        {
          label: 'Kitap Sunumu',
          entries: getOutputReportCriteria(rubric, OUTPUT_ID_BOOK).map((e) => ({
            code: `K${e.index + 1} (${e.maximum})`,
            title: e.criterion.title,
          })),
        },
        {
          label: 'Konuşma Sınavı',
          entries: getOutputReportCriteria(rubric, OUTPUT_ID_SPEAKING).map((e) => ({
            code: `K${e.index + 1} (${e.maximum})`,
            title: e.criterion.title,
          })),
        },
      ]
    : [
        {
          label: rubric.title,
          entries: rubric.criteria.map((c, idx) => ({
            code: `K${idx + 1} (${c.maxPoints ?? c.weight})`,
            title: c.title,
          })),
        },
      ];

  const { doc, fonts } = await createTurkishPdfDocument();
  const pages: Array<ReturnType<typeof doc.addPage>> = [];
  const gradePrefix = classroom.gradeLevel ? classroom.gradeLevel.replace(/\.\s*Sınıf/i, '') : '';
  const classTitle = gradePrefix ? `${gradePrefix}/${classroom.name} Sınıfı` : `${classroom.name} Sınıfı`;
  const studentChunks = chunkArray(activeStudents, 24);
  const tableW = LAND_W - MARGIN_X * 2;
  const noColW = 40;
  const nameColW = 165;
  const scoreColW = 55;

  for (const sec of sections) {
    const critChunks = chunkArray(sec.entries, 8);
    for (const cChunk of critChunks) {
      const critW = Math.max(48, Math.floor((tableW - noColW - nameColW - scoreColW) / Math.max(1, cChunk.length)));
      for (const sChunk of studentChunks) {
        const page = doc.addPage([LAND_W, LAND_H]);
        pages.push(page);
        let y = drawHeaderBanner(
          page,
          fonts,
          `${classTitle} — ${sec.label}`,
          `${rubric.title} | Boş Değerlendirme Çizelgesi`,
          undefined,
          MARGIN_X
        );

        // Criteria legend
        for (const pair of chunkArray(cChunk, 2)) {
          drawPdfText(page, pair.map((e) => `${e.code}: ${e.title}`).join('   |   '), MARGIN_X, y, fonts.regular, 6.8, rgb(0.3, 0.27, 0.24));
          y -= 10;
        }
        y -= 4;

        // Header row
        const headerH = 20;
        let x = MARGIN_X;
        drawPdfCellBox(page, x, y - headerH, noColW, headerH);
        drawPdfText(page, 'No', x + 4, y - 13, fonts.bold, 7.2);
        x += noColW;
        drawPdfCellBox(page, x, y - headerH, nameColW, headerH);
        drawPdfText(page, 'Ad Soyad', x + 4, y - 13, fonts.bold, 7.2);
        x += nameColW;
        for (const ce of cChunk) {
          drawPdfCellBox(page, x, y - headerH, critW, headerH);
          drawPdfText(page, ce.code, x + 3, y - 13, fonts.bold, 6.8);
          x += critW;
        }
        drawPdfCellBox(page, x, y - headerH, scoreColW, headerH);
        drawPdfText(page, 'Toplam', x + 4, y - 13, fonts.bold, 7.2);
        y -= headerH;

        // Blank scoring grid rows
        const rowH = 16;
        for (const stu of sChunk) {
          x = MARGIN_X;
          drawPdfCellBox(page, x, y - rowH, noColW, rowH);
          drawPdfText(page, stu.studentNumber, x + 4, y - 11, fonts.regular, 7.2);
          x += noColW;
          drawPdfCellBox(page, x, y - rowH, nameColW, rowH);
          drawPdfText(page, stu.fullName.slice(0, 26), x + 4, y - 11, fonts.regular, 7.2);
          x += nameColW;
          for (const _ce of cChunk) {
            drawPdfCellBox(page, x, y - rowH, critW, rowH);
            x += critW;
          }
          drawPdfCellBox(page, x, y - rowH, scoreColW, rowH);
          y -= rowH;
        }
      }
    }
  }

  pages.forEach((p, idx) => {
    drawPdfText(p, `Sayfa ${idx + 1} / ${pages.length}`, LAND_W - MARGIN_X - 70, 18, fonts.regular, 7.5, rgb(0.35, 0.32, 0.29));
  });
  return doc.save({ useObjectStreams: false });
}
