import type { Classroom, EvaluationSession, Rubric, Student } from '../../types.ts';
import {
  getEffectiveSessionRubric,
  getStudentEvaluationBreakdown,
  getStudentProgressHistory,
} from '../../domain/index.ts';
import {
  createTurkishPdfDocument,
  drawFooterSignatures,
  drawHeaderBanner,
  drawPdfText,
  formatPdfClassLabel,
  resolvePdfColumnOptions,
  wrapTextToWidth,
  type PdfColumnOptions,
} from './pdfCore.ts';
import { rgb } from 'pdf-lib';

const PORT_W = 595; // A4 Portrait
const PORT_H = 842;
const LAND_W = 842; // A4 Landscape
const LAND_H = 595;
const MARGIN_X = 36;

export async function generateStudentPortfolioPdfBytes(
  student: Student,
  classroom: Classroom | null | undefined,
  sessions: EvaluationSession[],
  rubricsById: Record<string, Rubric>,
  columnOptions?: PdfColumnOptions
): Promise<Uint8Array> {
  const colOpts = resolvePdfColumnOptions(columnOptions);
  const history = getStudentProgressHistory(student.id, sessions, rubricsById);
  const { doc, fonts } = await createTurkishPdfDocument();
  const pages: Array<ReturnType<typeof doc.addPage>> = [];

  const classLabel = formatPdfClassLabel(classroom);
  const startPage = () => {
    const page = doc.addPage([PORT_W, PORT_H]);
    pages.push(page);
    return drawHeaderBanner(
      page,
      fonts,
      `ÖĞRENCİ GELİŞİM VE PERFORMANS RAPORU`,
      `${student.fullName} | No: ${student.studentNumber} | Sınıf: ${classLabel} | Toplam Oturum: ${history.length}`,
      colOpts.schoolName,
      MARGIN_X
    );
  };

  let y = startPage();
  if (history.length === 0) {
    drawPdfText(pages[pages.length - 1], 'Bu öğrenci için tamamlanmış değerlendirme bulunmamaktadır.', MARGIN_X, y, fonts.regular, 9);
  } else {
    for (const item of history) {
      if (y < 120) y = startPage();
      const scoreSummary = item.isDualEvaluation
        ? `Kitap Sunumu Notu: ${item.bookPresentationScoreOutOf100 ?? '-'} / 100 | Konuşma Sınavı Notu: ${item.speakingExamScoreOutOf100 ?? '-'} / 100`
        : `Puan: ${item.finalScoreOutOf100 ?? item.scoreOutOf100}/100 (${item.performanceLabel})`;
      drawPdfText(pages[pages.length - 1], `${item.date} — ${item.sessionTitle}`, MARGIN_X, y, fonts.bold, 9.5);
      y -= 13;
      drawPdfText(pages[pages.length - 1], `Rubrik: ${item.rubricTitle} | ${scoreSummary}`, MARGIN_X + 8, y, fonts.regular, 8, rgb(0.28, 0.25, 0.22));
      y -= 12;

      if (colOpts.showCriterionScores && item.criterionBreakdown.length > 0) {
        for (const cb of item.criterionBreakdown) {
          if (y < 72) y = startPage();
          drawPdfText(pages[pages.length - 1], `- ${cb.criterionTitle}: ${cb.selectedPoints}/${cb.maxPoints}`, MARGIN_X + 14, y, fonts.regular, 7.6);
          y -= 10;
        }
      }
      if (colOpts.showObservationNotes && item.note) {
        for (const line of wrapTextToWidth(`Gözlem: ${item.note}`, fonts.regular, 7.6, PORT_W - MARGIN_X * 2 - 14)) {
          if (y < 72) y = startPage();
          drawPdfText(pages[pages.length - 1], line, MARGIN_X + 14, y, fonts.regular, 7.6, rgb(0.35, 0.31, 0.27));
          y -= 10;
        }
      }
      y -= 8;
    }
  }

  pages.forEach((p, idx) => drawFooterSignatures(p, fonts, colOpts, idx, pages.length, MARGIN_X, classroom?.subject));
  return doc.save({ useObjectStreams: false });
}

export async function generateClassroomOverviewPdfBytes(
  classroom: Classroom | null | undefined,
  students: Student[],
  sessions: EvaluationSession[],
  rubrics: Rubric[],
  columnOptions?: PdfColumnOptions
): Promise<Uint8Array> {
  const colOpts = resolvePdfColumnOptions(columnOptions);
  const rubricsById: Record<string, Rubric> = {};
  for (const r of rubrics) rubricsById[r.id] = r;

  const classStudents = students
    .filter((s) => (!classroom || s.classId === classroom.id) && !s.archived)
    .sort((a, b) => Number(a.studentNumber) - Number(b.studentNumber));

  const classSessions = sessions.filter((s) => {
    if (!classroom) return true;
    return s.classId === classroom.id || (s.classIds && s.classIds.includes(classroom.id));
  });

  const presetLabel =
    colOpts.preset === 'names_only'
      ? 'Sadece İsimler'
      : colOpts.preset === 'with_scores'
      ? 'Puanlar ile'
      : 'Gözlem Notları ile';
  const usedRubricTitles = Array.from(
    new Set([
      ...classSessions.map((s) => getEffectiveSessionRubric(s, rubricsById)?.title),
      ...rubrics.map((r) => r.title),
    ].filter(Boolean))
  ).join(', ');
  const classLabel = formatPdfClassLabel(classroom);

  const { doc, fonts } = await createTurkishPdfDocument();
  const pages: Array<ReturnType<typeof doc.addPage>> = [];

  const startPage = () => {
    const page = doc.addPage([LAND_W, LAND_H]);
    pages.push(page);
    return drawHeaderBanner(
      page,
      fonts,
      `SINIF GELİŞİM VE RUBRİK DEĞERLENDİRME ÖZET RAPORU - ${classLabel}`,
      `Görünüm: ${presetLabel} | Öğrenci: ${classStudents.length} | Oturum: ${classSessions.length} | Ders: ${classroom?.subject || '-'}`,
      colOpts.schoolName,
      MARGIN_X
    );
  };

  const overviewHdr = colOpts.showFinalScoreAndLevel
    ? 'No    Ad Soyad                         Oturum   Ort'
    : 'No    Ad Soyad';
  let y = startPage();
  if (usedRubricTitles) {
    drawPdfText(pages[pages.length - 1], `Rubrikler: ${usedRubricTitles}`, MARGIN_X, y, fonts.regular, 7.6, rgb(0.3, 0.27, 0.24));
    y -= 13;
  }
  drawPdfText(pages[pages.length - 1], overviewHdr, MARGIN_X, y, fonts.bold, 8.2);
  y -= 5;
  pages[pages.length - 1].drawLine({ start: { x: MARGIN_X, y }, end: { x: LAND_W - MARGIN_X, y }, thickness: 0.6, color: rgb(0.2, 0.18, 0.16) });
  y -= 13;

  for (const stu of classStudents) {
    if (y < 68) {
      y = startPage();
      drawPdfText(pages[pages.length - 1], overviewHdr, MARGIN_X, y, fonts.bold, 8.2);
      y -= 15;
    }
    const scores: number[] = [];
    for (const ses of classSessions) {
      const rub = getEffectiveSessionRubric(ses, rubricsById);
      if (!rub) continue;
      const calc = getStudentEvaluationBreakdown(rub, ses.evaluations[stu.id]).effectiveCalc;
      if (calc.finalScoreOutOf100 !== null) scores.push(calc.finalScoreOutOf100);
    }
    const avg = scores.length > 0 ? Math.round(scores.reduce((a, b) => a + b, 0) / scores.length) : null;
    const scorePart = colOpts.showFinalScoreAndLevel
      ? `${String(scores.length).padEnd(8, ' ')} ${avg !== null ? `${avg}` : '-'}`
      : '';
    drawPdfText(pages[pages.length - 1], `${stu.studentNumber.padEnd(5, ' ')} ${stu.fullName.slice(0, 30).padEnd(32, ' ')} ${scorePart}`, MARGIN_X, y, fonts.regular, 8);
    y -= 13;
  }

  pages.forEach((p, idx) => drawFooterSignatures(p, fonts, colOpts, idx, pages.length, MARGIN_X, classroom?.subject));
  return doc.save({ useObjectStreams: false });
}
