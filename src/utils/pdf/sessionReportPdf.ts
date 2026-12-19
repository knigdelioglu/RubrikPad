import type {
  Classroom,
  EvaluationSession,
  Rubric,
  RubricCriterion,
  Student,
} from '../../types.ts';
import {
  getEffectiveSessionRubric,
  getStudentEvaluationBreakdown,
  isDualBookSpeakingRubric,
} from '../../domain/index.ts';
import {
  OUTPUT_ID_BOOK,
  OUTPUT_ID_CONTENT,
  OUTPUT_ID_SPEAKING,
  evaluateCriterionEntry,
  evaluateOutputCriterion,
  extractStudentScoreSheets,
  getOutputReportCriteria,
} from '../../scoring/index.ts';
import {
  chunkArray,
  createTurkishPdfDocument,
  drawFooterSignatures,
  drawHeaderBanner,
  drawPdfText,
  formatPdfClassLabel,
  resolvePdfColumnOptions,
  type PdfColumnOptions,
} from './pdfCore.ts';
import { rgb } from 'pdf-lib';

const PAGE_W = 842; // A4 Landscape
const PAGE_H = 595;
const MARGIN_X = 36;

export async function generatePaginatedSessionPdfBytes(
  session: EvaluationSession,
  rubric: Rubric | null | undefined,
  classroom: Classroom | null | undefined,
  students: Student[],
  rowsPerPage = 16,
  columnOptions?: PdfColumnOptions
): Promise<Uint8Array> {
  const effectiveRubric = getEffectiveSessionRubric(
    session,
    rubric ? { [rubric.id]: rubric } : {}
  );
  if (!effectiveRubric) {
    throw new Error('PDF oluşturmak için geçerli bir rubrik gerekli.');
  }

  const colOpts = resolvePdfColumnOptions(columnOptions);
  const targetClassId = classroom?.id || session.classId;
  const classStudents = students
    .filter((s) => s.classId === targetClassId && (!s.archived || Boolean(session.evaluations[s.id])))
    .sort((a, b) => Number(a.studentNumber) - Number(b.studentNumber));

  const isDual = isDualBookSpeakingRubric(effectiveRubric);
  const allCriteria: RubricCriterion[] = effectiveRubric.criteria || [];
  const bookCriteria = isDual
    ? getOutputReportCriteria(effectiveRubric, OUTPUT_ID_BOOK).map((e) => e.criterion)
    : allCriteria;
  const speakingCriteria = isDual
    ? getOutputReportCriteria(effectiveRubric, OUTPUT_ID_SPEAKING).map((e) => e.criterion)
    : [];

  const showBook = !isDual || colOpts.dualReportMode === 'both' || colOpts.dualReportMode === 'book';
  const showSpeaking = isDual && (colOpts.dualReportMode === 'both' || colOpts.dualReportMode === 'speaking');

  const { doc, fonts } = await createTurkishPdfDocument();
  const studentPages = classStudents.length > 0 ? chunkArray(classStudents, Math.max(1, rowsPerPage)) : [[]];

  const pageMeta: Array<{ page: ReturnType<typeof doc.addPage> }> = [];
  const classLabel = formatPdfClassLabel(classroom);

  if (showBook) {
    for (const pageStudents of studentPages) {
      const page = doc.addPage([PAGE_W, PAGE_H]);
      pageMeta.push({ page });
      let y = drawHeaderBanner(
        page,
        fonts,
        isDual ? `ÖLÇÜT TEMELLİ DEĞERLENDİRME RAPORU (KİTAP SUNUMU - 100 PUAN) - ${classLabel}` : `ÖLÇÜT TEMELLİ DEĞERLENDİRME RAPORU - ${classLabel}`,
        `Oturum: ${session.title} | Rubrik: ${effectiveRubric.title} | Tarih: ${session.date}`,
        colOpts.schoolName,
        MARGIN_X
      );

      if (colOpts.showCriterionScores && bookCriteria.length > 0) {
        const legend = bookCriteria.map((c) => {
          const idx = allCriteria.indexOf(c);
          const maxP = isDual
            ? evaluateOutputCriterion(effectiveRubric, idx, OUTPUT_ID_BOOK, {})?.maximum ?? c.maxPoints ?? c.weight
            : c.maxPoints ?? c.weight;
          return `K${idx + 1}: ${c.title} (${maxP}P)`;
        });
        for (const pair of chunkArray(legend, 2)) {
          drawPdfText(page, pair.join('   |   '), MARGIN_X, y, fonts.regular, 6.8, rgb(0.32, 0.29, 0.26));
          y -= 10;
        }
        y -= 4;
      }

      const isBookOnly = isDual && colOpts.dualReportMode === 'book';
      const headerLine = colOpts.showCriterionScores
        ? `No    Ad Soyad                         ${bookCriteria.map((c) => `K${allCriteria.indexOf(c) + 1}`.padEnd(6, ' ')).join(' ')}${colOpts.showFinalScoreAndLevel ? (isBookOnly ? '  Kitap(100)' : isDual ? '  70P    30P    Kitap(100)' : '  Bir    Grp    Sonuç') : ''}`
        : `No    Ad Soyad${colOpts.showFinalScoreAndLevel ? (isBookOnly ? '                           Kitap(100)' : isDual ? '                           70P    30P    Kitap(100)' : '                           Bir    Grp    Sonuç') : ''}`;
      drawPdfText(page, headerLine, MARGIN_X, y, fonts.bold, 7.2);
      y -= 4;
      page.drawLine({ start: { x: MARGIN_X, y }, end: { x: PAGE_W - MARGIN_X, y }, thickness: 0.6, color: rgb(0.2, 0.18, 0.16) });
      y -= 12;

      for (const stu of pageStudents) {
        const ev = session.evaluations[stu.id];
        const { individualCalc, groupCalc, effectiveCalc, activeSource } = getStudentEvaluationBreakdown(effectiveRubric, ev);
        const { individualSheet, groupSheet } = extractStudentScoreSheets(ev);
        const activeSheet = activeSource === 'group' ? groupSheet : individualSheet;
        const contentOut = effectiveCalc.outputs[OUTPUT_ID_CONTENT];
        const dual = effectiveCalc.dualResult;

        const critCols = colOpts.showCriterionScores
          ? bookCriteria.map((c) => {
              const idx = allCriteria.indexOf(c);
              const prefix = `K${idx + 1}:`;
              const out = isDual ? evaluateOutputCriterion(effectiveRubric, idx, OUTPUT_ID_BOOK, activeSheet) : null;
              if (out) return `${prefix}${out.earned ?? '-'}`.padEnd(7, ' ');
              const entry = activeSheet[c.id];
              if (!entry) return `${prefix}-`.padEnd(7, ' ');
              const maxLvl = Math.max(...(c.levels || []).map((l) => l.points), 1);
              const val = entry.kind === 'direct'
                ? entry.points
                : maxLvl === 2
                ? evaluateCriterionEntry(c, entry).earnedPoints ?? entry.levelPoints
                : entry.levelPoints;
              return `${prefix}${val}`.padEnd(7, ' ');
            }).join(' ')
          : '';

        const scoreCols = colOpts.showFinalScoreAndLevel
          ? isBookOnly
            ? `  ${dual?.finalBookPresentationScoreOutOf100 ?? '-'}`
            : isDual && contentOut
            ? `  ${(contentOut.completedCount > 0 ? `${contentOut.finalScore ?? contentOut.provisionalScore}/${contentOut.maxScore}` : '-').padEnd(6, ' ')} ${(dual && dual.completedSpeakingCount > 0 ? `${dual.speakingContributionOutOf30}/30` : '-').padEnd(6, ' ')} ${dual?.finalBookPresentationScoreOutOf100 ?? '-'}`
            : `  ${String(individualCalc.finalScoreOutOf100 ?? '-').padEnd(6, ' ')} ${String(groupCalc.finalScoreOutOf100 ?? '-').padEnd(6, ' ')} ${effectiveCalc.finalScoreOutOf100 ?? '-'}`
          : '';

        const rowText = `${stu.studentNumber.padEnd(5, ' ')} ${stu.fullName.slice(0, 30).padEnd(32, ' ')} ${critCols}${scoreCols}`;
        drawPdfText(page, rowText, MARGIN_X, y, fonts.regular, 7.2);
        y -= 13;

        if (isDual && !isBookOnly && dual && dual.finalSpeakingScoreOutOf100 !== null && colOpts.showFinalScoreAndLevel) {
          drawPdfText(page, `Konuşma Sınavı Notu: ${dual.finalSpeakingScoreOutOf100}/100`, MARGIN_X + 20, y + 2, fonts.regular, 6.4, rgb(0.2, 0.35, 0.25));
          y -= 10;
        }

        if (colOpts.showObservationNotes) {
          const noteText = [ev?.note, ev?.groupNote ? `[Grup]: ${ev.groupNote}` : ''].filter(Boolean).join(' | ');
          if (noteText) {
            drawPdfText(page, `Not: ${noteText.slice(0, 120)}`, MARGIN_X + 20, y + 2, fonts.regular, 6.4, rgb(0.35, 0.31, 0.27));
            y -= 10;
          }
        }
      }
    }
  }

  if (showSpeaking && speakingCriteria.length > 0) {
    for (const pageStudents of studentPages) {
      const page = doc.addPage([PAGE_W, PAGE_H]);
      pageMeta.push({ page });
      let y = drawHeaderBanner(
        page,
        fonts,
        `KONUŞMA SINAVI DEĞERLENDİRME RAPORU (100 PUAN) - ${classLabel}`,
        `Oturum: ${session.title} | Rubrik: ${effectiveRubric.title} | Tarih: ${session.date}`,
        colOpts.schoolName,
        MARGIN_X
      );

      if (colOpts.showCriterionScores) {
        const legend = speakingCriteria.map((c) => {
          const critIdx = allCriteria.indexOf(c);
          const maxP = evaluateOutputCriterion(effectiveRubric, critIdx, OUTPUT_ID_SPEAKING, {})?.maximum ?? c.maxPoints ?? c.weight;
          return `K${critIdx + 1}: ${c.title} (${maxP}P)`;
        });
        for (const pair of chunkArray(legend, 2)) {
          drawPdfText(page, pair.join('   |   '), MARGIN_X, y, fonts.regular, 6.8, rgb(0.32, 0.29, 0.26));
          y -= 10;
        }
        y -= 4;
      }

      const spkHeaders = speakingCriteria.map((c) => {
        const critIdx = allCriteria.indexOf(c);
        const maxP = evaluateOutputCriterion(effectiveRubric, critIdx, OUTPUT_ID_SPEAKING, {})?.maximum ?? c.maxPoints ?? c.weight;
        return `K${critIdx + 1}(${maxP}P)`.padEnd(9, ' ');
      }).join(' ');
      const headerLine = `No    Ad Soyad                         ${colOpts.showCriterionScores ? spkHeaders : ''}${colOpts.showFinalScoreAndLevel ? '  Konuşma(100)' : ''}`;
      drawPdfText(page, headerLine, MARGIN_X, y, fonts.bold, 7.2);
      y -= 4;
      page.drawLine({ start: { x: MARGIN_X, y }, end: { x: PAGE_W - MARGIN_X, y }, thickness: 0.6, color: rgb(0.2, 0.18, 0.16) });
      y -= 12;

      for (const stu of pageStudents) {
        const ev = session.evaluations[stu.id];
        const { effectiveCalc, activeSource } = getStudentEvaluationBreakdown(effectiveRubric, ev);
        const { individualSheet, groupSheet } = extractStudentScoreSheets(ev);
        const activeSheet = activeSource === 'group' ? groupSheet : individualSheet;
        const speakingOut = effectiveCalc.outputs[OUTPUT_ID_SPEAKING];
        const spkCols = colOpts.showCriterionScores
          ? speakingCriteria.map((c) => {
              const critIdx = allCriteria.indexOf(c);
              const out = evaluateOutputCriterion(effectiveRubric, critIdx, OUTPUT_ID_SPEAKING, activeSheet);
              return `K${critIdx + 1}:${out?.earned ?? '-'}`.padEnd(8, ' ');
            }).join(' ')
          : '';
        const finalCol = colOpts.showFinalScoreAndLevel
          ? `  ${speakingOut?.finalScore !== null && speakingOut?.finalScore !== undefined ? `${speakingOut.finalScore}/100` : '-'}`
          : '';
        drawPdfText(page, `${stu.studentNumber.padEnd(5, ' ')} ${stu.fullName.slice(0, 30).padEnd(32, ' ')} ${spkCols}${finalCol}`, MARGIN_X, y, fonts.regular, 7.2);
        y -= 13;
      }
    }
  }

  pageMeta.forEach(({ page }, idx) => drawFooterSignatures(page, fonts, colOpts, idx, pageMeta.length, MARGIN_X, classroom?.subject));
  return doc.save({ useObjectStreams: false });
}
