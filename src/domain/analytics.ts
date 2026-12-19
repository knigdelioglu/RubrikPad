import type {
  EvaluationSession,
  Rubric,
  RubricCriterion,
  RubricCriterionSection,
  Student,
} from '../types.ts';
import {
  OUTPUT_ID_BOOK,
  OUTPUT_ID_CONTENT,
  OUTPUT_ID_SPEAKING,
  evaluateCriterionEntry,
  evaluateOutputCriterion,
  evaluateProgressBreakdownCriteria,
  extractStudentScoreSheets,
  getOutputReportCriteria,
  resolveCriterionLevelRatio,
} from '../scoring/index.ts';
import {
  getEffectiveSessionRubric,
  getStudentEvaluationBreakdown,
  inferLegacyBookRubricSnapshotIfNeeded,
  isDualBookSpeakingRubric,
  splitTurkishFullName,
} from './rubricMigration.ts';

/**
 * Computes longitudinal progress points for a given student across chronological evaluation sessions.
 */
export function getStudentProgressHistory(
  studentId: string,
  sessions: EvaluationSession[],
  rubricsById: Record<string, Rubric>
): Array<{
  sessionId: string;
  sessionTitle: string;
  date: string;
  rubricTitle: string;
  scoreOutOf100: number;
  finalScoreOutOf100: number | null;
  individualScoreOutOf100: number | null;
  groupScoreOutOf100: number | null;
  isDualEvaluation?: boolean;
  bookPresentationScoreOutOf100?: number | null;
  speakingExamScoreOutOf100?: number | null;
  contentScoreOutOf70?: number | null;
  speakingContributionOutOf30?: number | null;
  isComplete: boolean;
  performanceLabel: string;
  note: string;
  groupNote?: string;
  criterionBreakdown: Array<{
    criterionTitle: string;
    scorePercent: number;
    selectedPoints: number;
    maxPoints: number;
    section?: RubricCriterionSection | null;
  }>;
}> {
  const sortedSessions = [...sessions].sort((a, b) => a.date.localeCompare(b.date));
  const history: Array<{
    sessionId: string;
    sessionTitle: string;
    date: string;
    rubricTitle: string;
    scoreOutOf100: number;
    finalScoreOutOf100: number | null;
    individualScoreOutOf100: number | null;
    groupScoreOutOf100: number | null;
    isDualEvaluation?: boolean;
    bookPresentationScoreOutOf100?: number | null;
    speakingExamScoreOutOf100?: number | null;
    contentScoreOutOf70?: number | null;
    speakingContributionOutOf30?: number | null;
    isComplete: boolean;
    performanceLabel: string;
    note: string;
    groupNote?: string;
    criterionBreakdown: Array<{
      criterionTitle: string;
      scorePercent: number;
      selectedPoints: number;
      maxPoints: number;
      section?: RubricCriterionSection | null;
    }>;
  }> = [];

  for (const session of sortedSessions) {
    const evalRecord = session.evaluations[studentId];
    const rubric = getEffectiveSessionRubric(session, rubricsById);
    if (!evalRecord || !rubric) continue;

    const { individualCalc, groupCalc, effectiveCalc } =
      getStudentEvaluationBreakdown(rubric, evalRecord);

    if (effectiveCalc.finalScoreOutOf100 === null) continue;

    const { effectiveSheet } = extractStudentScoreSheets(evalRecord);
    const criterionBreakdown = evaluateProgressBreakdownCriteria(
      rubric,
      effectiveSheet
    );

    const contentOut = effectiveCalc.outputs[OUTPUT_ID_CONTENT];
    const speakingOut = effectiveCalc.outputs[OUTPUT_ID_SPEAKING];
    const bookOut = effectiveCalc.outputs[OUTPUT_ID_BOOK];
    const isComposite = Boolean(effectiveCalc.dualResult);

    history.push({
      sessionId: session.id,
      sessionTitle: session.title,
      date: session.date,
      rubricTitle: rubric.title,
      scoreOutOf100: effectiveCalc.finalScoreOutOf100,
      finalScoreOutOf100: effectiveCalc.finalScoreOutOf100,
      individualScoreOutOf100: individualCalc.finalScoreOutOf100,
      groupScoreOutOf100: groupCalc.finalScoreOutOf100,
      isDualEvaluation: isComposite,
      bookPresentationScoreOutOf100: isComposite
        ? bookOut?.finalScore ?? null
        : undefined,
      speakingExamScoreOutOf100: isComposite
        ? speakingOut?.finalScore ?? null
        : undefined,
      contentScoreOutOf70: isComposite
        ? contentOut?.finalScore ?? null
        : undefined,
      speakingContributionOutOf30: isComposite
        ? effectiveCalc.dualResult?.speakingContributionOutOf30
        : undefined,
      isComplete: true,
      performanceLabel: effectiveCalc.performanceLabel,
      note: evalRecord.note || '',
      groupNote: evalRecord.groupNote,
      criterionBreakdown,
    });
  }

  return history;
}

export interface ConsecutiveLowScoreReminder {
  shouldRemind: boolean;
  consecutiveCount: number;
  triggerType: 'consecutive_criteria' | 'consecutive_sessions' | null;
  reminderLabel: 'Gözlem notu ekle';
  message: string;
  hasObservationNote: boolean;
}

/**
 * Checks whether a student has received a low score in 3 consecutive criteria or sessions.
 */
export function getStudentConsecutiveLowScoreReminder(
  studentId: string,
  activeSession: EvaluationSession | null | undefined,
  allSessions: EvaluationSession[],
  rubricsById: Record<string, Rubric>
): ConsecutiveLowScoreReminder {
  const defaultResult: ConsecutiveLowScoreReminder = {
    shouldRemind: false,
    consecutiveCount: 0,
    triggerType: null,
    reminderLabel: 'Gözlem notu ekle',
    message: '',
    hasObservationNote: false,
  };

  if (!studentId || !activeSession) {
    return defaultResult;
  }

  const currentEval = activeSession.evaluations?.[studentId];
  const hasObservationNote = Boolean(
    (currentEval?.note && currentEval.note.trim().length > 0) ||
      (currentEval?.groupNote && currentEval.groupNote.trim().length > 0)
  );

  const isLowEntry = (
    criterion: RubricCriterion,
    entry: import('../scoring/types.ts').CriterionScoreEntry | undefined
  ): 'low' | 'high_or_zero' | 'unscored' => {
    if (!entry) return 'unscored';
    if (entry.kind === 'direct') {
      const maxDirect = criterion.maxPoints ?? criterion.weight;
      if (entry.points === 0) return 'low';
      if (maxDirect > 2 && (entry.points === 1 || entry.points === 2)) return 'low';
      if (maxDirect > 0 && entry.points / maxDirect <= 0.5) {
        return 'low';
      }
      return 'high_or_zero';
    }
    const maxLevelPts = Math.max(...criterion.levels.map((l) => l.points), 1);
    if (maxLevelPts <= 2) {
      const ratio = resolveCriterionLevelRatio(criterion, entry.levelPoints);
      if (ratio <= 0.5) return 'low';
      return 'high_or_zero';
    }
    if (entry.levelPoints === 0 || entry.levelPoints === 1 || entry.levelPoints === 2) {
      return 'low';
    }
    return 'high_or_zero';
  };

  const activeRubric = getEffectiveSessionRubric(activeSession, rubricsById);
  let maxCriteriaStreak = 0;
  let currentCriteriaStreak = 0;

  if (activeRubric && currentEval) {
    const { effectiveSheet } = extractStudentScoreSheets(currentEval);
    for (const crit of activeRubric.criteria) {
      const status = isLowEntry(crit, effectiveSheet[crit.id]);
      if (status === 'low') {
        currentCriteriaStreak += 1;
        if (currentCriteriaStreak > maxCriteriaStreak) {
          maxCriteriaStreak = currentCriteriaStreak;
        }
      } else if (status === 'high_or_zero') {
        currentCriteriaStreak = 0;
      }
    }
  }

  const mergedSessions = [
    ...allSessions.filter((s) => s.id !== activeSession.id),
    activeSession,
  ].sort((a, b) => a.date.localeCompare(b.date));

  let maxSessionStreak = 0;
  let currentSessionStreak = 0;

  for (const ses of mergedSessions) {
    const ev = ses.evaluations?.[studentId];
    const rub = getEffectiveSessionRubric(ses, rubricsById);
    if (!ev || !rub) continue;

    const { effectiveCalc } = getStudentEvaluationBreakdown(rub, ev);
    if (effectiveCalc.completedCriteriaCount === 0) continue;

    const { effectiveSheet } = extractStudentScoreSheets(ev);

    let lowCount = 0;
    let scoredCount = 0;
    let sumLevels = 0;

    for (const crit of rub.criteria) {
      const entry = effectiveSheet[crit.id];
      const st = isLowEntry(crit, entry);
      if (st !== 'unscored') {
        scoredCount += 1;
        if (st === 'low') {
          lowCount += 1;
          sumLevels += entry?.kind === 'level' ? entry.levelPoints : 1.5;
        } else {
          sumLevels += entry?.kind === 'level' ? entry.levelPoints : 3;
        }
      }
    }

    const avgLevel = scoredCount > 0 ? sumLevels / scoredCount : 0;
    const isLowSession =
      scoredCount > 0 &&
      (lowCount === scoredCount ||
        (lowCount >= 1 && avgLevel >= 1 && avgLevel <= 2.25) ||
        (effectiveCalc.provisionalScoreOutOf100 > 0 &&
          effectiveCalc.provisionalScoreOutOf100 <= 50));

    if (isLowSession) {
      currentSessionStreak += 1;
      if (currentSessionStreak > maxSessionStreak) {
        maxSessionStreak = currentSessionStreak;
      }
    } else {
      currentSessionStreak = 0;
    }
  }

  if (maxCriteriaStreak >= 3) {
    return {
      shouldRemind: !hasObservationNote,
      consecutiveCount: maxCriteriaStreak,
      triggerType: 'consecutive_criteria',
      reminderLabel: 'Gözlem notu ekle',
      message: `Üst üste ${maxCriteriaStreak} değerlendirmede düşük puan (1 veya 2) verildi`,
      hasObservationNote,
    };
  }

  if (maxSessionStreak >= 3) {
    return {
      shouldRemind: !hasObservationNote,
      consecutiveCount: maxSessionStreak,
      triggerType: 'consecutive_sessions',
      reminderLabel: 'Gözlem notu ekle',
      message: `Üst üste ${maxSessionStreak} değerlendirme oturumunda düşük puan (1 veya 2) alındı`,
      hasObservationNote,
    };
  }

  return defaultResult;
}

/**
 * Neutralizes Spreadsheet / CSV Formula Injection.
 */
export function sanitizeCsvFormulaInjection(val: string | number): string {
  if (typeof val === 'number') return String(val);
  const str = String(val ?? '');
  if (!str || str === '-') return str;
  const trimmedStart = str.trimStart();
  if (
    /^[=+\-@|\t\r\n]/.test(str) ||
    (trimmedStart.length > 0 &&
      trimmedStart !== '-' &&
      /^[=+\-@|]/.test(trimmedStart))
  ) {
    return `'${str}`;
  }
  return str;
}

/**
 * Generates a UTF-8 BOM CSV string for an evaluation session using declarative scoring outputs.
 */
export function generateSessionCsv(
  session: EvaluationSession,
  rubric: Rubric | null | undefined,
  students: Student[],
  targetClassId?: string,
  dualReportMode: 'both' | 'book' | 'speaking' = 'both'
): string {
  const effectiveRubric =
    session.rubricSnapshot && session.rubricSnapshot.id === session.rubricId
      ? session.rubricSnapshot
      : inferLegacyBookRubricSnapshotIfNeeded(session) ?? rubric;

  if (!effectiveRubric || effectiveRubric.id !== session.rubricId) {
    throw new Error(
      'Rapor oluşturulamadı: Oturuma ait geçerli rubrik bulunamadı veya rubrik eşleşmiyor.'
    );
  }

  const allowedClassIds = new Set(
    session.classIds && session.classIds.length > 0 ? session.classIds : [session.classId]
  );

  if (targetClassId && !allowedClassIds.has(targetClassId)) {
    throw new Error(
      'Rapor oluşturulamadı: Seçilen sınıf bu değerlendirme oturumuna dahil değil.'
    );
  }

  const sessionStudents = students.filter((s) => {
    if (s.archived && !session.evaluations[s.id]) return false;
    if (targetClassId) {
      return s.classId === targetClassId;
    }
    return allowedClassIds.has(s.classId);
  });

  const escapeCsvCell = (val: string | number): string => {
    const safeStr = sanitizeCsvFormulaInjection(val);
    if (
      safeStr.includes(',') ||
      safeStr.includes('"') ||
      safeStr.includes('\n') ||
      safeStr.includes('\r')
    ) {
      return `"${safeStr.replace(/"/g, '""')}"`;
    }
    return safeStr;
  };

  const isDual = isDualBookSpeakingRubric(effectiveRubric);
  const criterionColumns = isDual
    ? [
        ...(dualReportMode !== 'speaking'
          ? getOutputReportCriteria(effectiveRubric, OUTPUT_ID_BOOK).map(
              (entry) => ({
                criterion: entry.criterion,
                index: entry.index,
                maximum: entry.maximum,
                outputId: OUTPUT_ID_BOOK,
                report: 'book' as const,
              })
            )
          : []),
        ...(dualReportMode !== 'book'
          ? getOutputReportCriteria(effectiveRubric, OUTPUT_ID_SPEAKING).map(
              (entry) => ({
                criterion: entry.criterion,
                index: entry.index,
                maximum: entry.maximum,
                outputId: OUTPUT_ID_SPEAKING,
                report: 'speaking' as const,
              })
            )
          : []),
      ]
    : effectiveRubric.criteria.map((criterion, index) => ({
        criterion,
        index,
        maximum: criterion.maxPoints ?? criterion.weight,
        outputId: null,
        report: null,
      }));

  const headers = [
    'Öğrenci No',
    'Ad',
    'Soyad',
    'Ad Soyad',
    ...criterionColumns.map(({ criterion, index, maximum, report }) =>
      report
        ? `${report === 'book' ? 'Kitap' : 'Konuşma'} K${index + 1}: ${criterion.title} (${maximum}P)`
        : `${criterion.title} (${criterion.maxPoints ?? criterion.weight}P / %${criterion.weight})`
    ),
    ...(isDual
      ? dualReportMode === 'book'
        ? [
            'Kitap İçeriği Puanı (70)',
            'Sunum Katkısı (30)',
            'Kitap Sunumu Notu (100)',
          ]
        : dualReportMode === 'speaking'
        ? ['Konuşma Sınavı Notu (100)']
        : [
            'Kitap İçeriği Puanı (70)',
            'Sunum Katkısı (30)',
            'Kitap Sunumu Notu (100)',
            'Konuşma Sınavı Notu (100)',
          ]
      : []),
    'Bireysel Puan (100)',
    'Grup Puanı (100)',
    'Kesin Toplam Puan (100)',
    'Düzey',
    'Değerlendirme Yöntemi',
    'Bireysel Gözlem Notu',
    'Grup Gözlem Notu',
    'Etiketler',
  ];

  const rows = sessionStudents.map((student) => {
    const evaluation = session.evaluations[student.id];
    const { individualCalc, groupCalc, effectiveCalc } =
      getStudentEvaluationBreakdown(effectiveRubric, evaluation);
    const { effectiveSheet } = extractStudentScoreSheets(evaluation);

    const criterionCells = criterionColumns.map(
      ({ criterion: c, index, outputId }) => {
        const earned = outputId
          ? evaluateOutputCriterion(effectiveRubric, index, outputId, effectiveSheet)
              ?.earned
          : evaluateCriterionEntry(c, effectiveSheet[c.id]).earnedPoints;
        return earned != null ? earned : '-';
      }
    );

    const splitName = splitTurkishFullName(student.fullName);
    const firstName = student.firstName || splitName.firstName;
    const lastName = student.lastName || splitName.lastName;

    const method =
      individualCalc.completedCriteriaCount > 0 && groupCalc.completedCriteriaCount > 0
        ? `Bireysel + Grup (${evaluation?.evaluatedViaGroup || 'Grup'})`
        : groupCalc.completedCriteriaCount > 0
        ? `Grup (${evaluation?.evaluatedViaGroup || 'Grup'})`
        : individualCalc.completedCriteriaCount > 0
        ? 'Bireysel'
        : 'Değerlendirilmedi';

    const indScoreCell =
      individualCalc.finalScoreOutOf100 !== null
        ? individualCalc.finalScoreOutOf100
        : individualCalc.completedCriteriaCount > 0
        ? `Eksik (${individualCalc.completedCriteriaCount}/${individualCalc.totalCriteriaCount})`
        : '-';

    const grpScoreCell =
      groupCalc.finalScoreOutOf100 !== null
        ? groupCalc.finalScoreOutOf100
        : groupCalc.completedCriteriaCount > 0
        ? `Eksik (${groupCalc.completedCriteriaCount}/${groupCalc.totalCriteriaCount})`
        : '-';

    const finalScoreCell =
      effectiveCalc.finalScoreOutOf100 !== null
        ? effectiveCalc.finalScoreOutOf100
        : effectiveCalc.completedCriteriaCount > 0
        ? `Eksik (${effectiveCalc.completedCriteriaCount}/${effectiveCalc.totalCriteriaCount})`
        : '-';

    const dual = effectiveCalc.dualResult;
    const contentCell =
      dual?.finalContentScoreOutOf70 !== null &&
      dual?.finalContentScoreOutOf70 !== undefined
        ? dual.finalContentScoreOutOf70
        : dual && dual.contentCompletedCount > 0
        ? `Eksik (${dual.contentCompletedCount}/${dual.contentTotalCount})`
        : '-';
    const contribCell =
      dual && dual.speakingCompletedCount > 0
        ? dual.speakingContributionOutOf30
        : '-';
    const bookFinalCell =
      dual?.finalBookPresentationScoreOutOf100 !== null &&
      dual?.finalBookPresentationScoreOutOf100 !== undefined
        ? dual.finalBookPresentationScoreOutOf100
        : dual &&
          dual.contentCompletedCount + dual.speakingCompletedCount > 0
        ? dual.bookPresentationPerformanceLabel
        : '-';
    const speakingFinalCell =
      dual?.finalSpeakingScoreOutOf100 !== null &&
      dual?.finalSpeakingScoreOutOf100 !== undefined
        ? dual.finalSpeakingScoreOutOf100
        : dual && dual.speakingCompletedCount > 0
        ? `Eksik (${dual.speakingCompletedCount}/${dual.speakingTotalCount})`
        : '-';

    const dualCells = isDual
      ? dualReportMode === 'book'
        ? [contentCell, contribCell, bookFinalCell]
        : dualReportMode === 'speaking'
        ? [speakingFinalCell]
        : [contentCell, contribCell, bookFinalCell, speakingFinalCell]
      : [];

    const effectiveLevel =
      isDual && dualReportMode === 'speaking' && dual
        ? dual.speakingPerformanceLabel
        : effectiveCalc.performanceLabel;

    return [
      student.studentNumber,
      firstName,
      lastName,
      student.fullName,
      ...criterionCells,
      ...dualCells,
      indScoreCell,
      grpScoreCell,
      finalScoreCell,
      effectiveLevel,
      method,
      (evaluation?.note || '').replace(/\r?\n/g, ' | '),
      (evaluation?.groupNote || '').replace(/\r?\n/g, ' | '),
      (evaluation?.tags || []).join('; '),
    ]
      .map(escapeCsvCell)
      .join(',');
  });

  return '\uFEFF' + [headers.map(escapeCsvCell).join(','), ...rows].join('\n');
}
