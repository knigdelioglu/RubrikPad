import type { Classroom, EvaluationSession, Rubric, Student } from '../types.ts';
import {
  decodePdfTextWithToUnicode,
  normalizePdfTextLine,
  resolvePdfColumnOptions,
  sanitizePdfFilename,
  triggerPdfBlobDownload,
  type DualReportMode,
  type PdfColumnOptions,
  type PdfColumnPreset,
} from './pdf/pdfCore.ts';
import { generatePaginatedSessionPdfBytes } from './pdf/sessionReportPdf.ts';
import {
  generateClassroomOverviewPdfBytes,
  generateStudentPortfolioPdfBytes,
} from './pdf/portfolioAndOverviewPdf.ts';
import {
  generateBlankRubricSheetPdfBytes,
  generateRubricCatalogPdfBytes,
} from './pdf/rubricAndBlankSheetPdf.ts';

export type { PdfColumnPreset, DualReportMode, PdfColumnOptions };
export {
  normalizePdfTextLine,
  resolvePdfColumnOptions,
  decodePdfTextWithToUnicode,
  generatePaginatedSessionPdfBytes,
  generateStudentPortfolioPdfBytes,
  generateClassroomOverviewPdfBytes,
  generateRubricCatalogPdfBytes,
  generateBlankRubricSheetPdfBytes,
};

export async function downloadBlankRubricSheetPdfFile(
  rubric: Rubric,
  classroom: Classroom,
  students: Student[],
  filename = 'bos_degerlendirme_cizelgesi.pdf'
): Promise<string | null> {
  const bytes = await generateBlankRubricSheetPdfBytes(rubric, classroom, students);
  return triggerPdfBlobDownload(bytes, filename);
}

export async function downloadRubricCatalogPdfFile(
  rubrics: Rubric[],
  filename = 'tum_rubrikler.pdf'
): Promise<string | null> {
  const bytes = await generateRubricCatalogPdfBytes(rubrics);
  return triggerPdfBlobDownload(bytes, filename);
}

export async function downloadSessionPdfFile(
  session: EvaluationSession,
  rubric: Rubric | null | undefined,
  classroom: Classroom | null | undefined,
  students: Student[],
  columnOptions?: PdfColumnOptions
): Promise<string | null> {
  const bytes = await generatePaginatedSessionPdfBytes(
    session,
    rubric,
    classroom,
    students,
    16,
    columnOptions
  );
  const safeTitle = sanitizePdfFilename(session.title, 'oturum');
  const prefix =
    columnOptions?.dualReportMode === 'book'
      ? 'kitap_sunumu_raporu'
      : columnOptions?.dualReportMode === 'speaking'
      ? 'konusma_sinavi_raporu'
      : 'degerlendirme_raporu';
  return triggerPdfBlobDownload(bytes, `${prefix}_${safeTitle}.pdf`);
}

export async function downloadStudentPortfolioPdfFile(
  student: Student,
  classroom: Classroom | null | undefined,
  sessions: EvaluationSession[],
  rubricsById: Record<string, Rubric>,
  columnOptions?: PdfColumnOptions
): Promise<string | null> {
  const bytes = await generateStudentPortfolioPdfBytes(
    student,
    classroom,
    sessions,
    rubricsById,
    columnOptions
  );
  const safeStudent = sanitizePdfFilename(student.fullName, 'ogrenci');
  return triggerPdfBlobDownload(
    bytes,
    `veli_gelisim_raporu_${student.studentNumber}_${safeStudent}.pdf`
  );
}

export async function downloadClassroomOverviewPdfFile(
  classroom: Classroom | null | undefined,
  students: Student[],
  sessions: EvaluationSession[],
  rubrics: Rubric[],
  columnOptions?: PdfColumnOptions
): Promise<string | null> {
  const bytes = await generateClassroomOverviewPdfBytes(
    classroom,
    students,
    sessions,
    rubrics,
    columnOptions
  );
  const safeClass = sanitizePdfFilename(classroom?.name || '11_sinif_tde', 'sinif');
  return triggerPdfBlobDownload(bytes, `sinif_degerlendirme_raporu_${safeClass}.pdf`);
}
