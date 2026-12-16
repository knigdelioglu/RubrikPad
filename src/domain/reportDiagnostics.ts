import type {
  EvaluationSession,
  Rubric,
  RubricCriterion,
  Student,
} from '../types.ts';
import {
  evaluateCriterionEntry,
  extractStudentScoreSheets,
} from '../scoring/index.ts';
import {
  getEffectiveSessionRubric,
  getStudentEvaluationBreakdown,
} from './rubricMigration.ts';
import { getStudentProgressHistory } from './analytics.ts';

export type HeatBand = 'critical' | 'weak' | 'proficient' | 'strong' | 'empty';

export type AnomalyKind =
  | 'silent_drop'
  | 'sharp_drop'
  | 'criterion_blindspot'
  | 'group_masking'
  | 'chronic_stall';

export type AnomalyFilter = 'all' | 'decline' | 'criterion' | 'no_note';

export type HeatmapSortMode = 'severity' | 'roster';

export interface CriterionHotspot {
  criterionId: string;
  criterionTitle: string;
  category: string;
  maxPoints: number;
  scoredCount: number;
  criticalCount: number;
  weakCount: number;
  struggleCount: number;
  /** Percentage (0-100) of scored students who struggled (critical + weak). */
  struggleRatePct: number;
  /** Percentage (0-100) of scored students in critical failure (<=45%). */
  criticalRatePct: number;
  /** Severity score for ranking worst crash first (0-100+). */
  severityIndex: number;
  /** Student IDs who struggled (critical first, then weak). */
  strugglingStudentIds: string[];
  /** Individual student bands for rendering the compact 1-tile-per-student pulse strip. */
  studentBands: Array<{
    studentId: string;
    studentName: string;
    band: HeatBand;
    ratioPct: number | null;
  }>;
}

export interface HeatmapCell {
  criterionId: string;
  earnedPoints: number | null;
  maxPoints: number;
  ratioPct: number | null;
  band: HeatBand;
}

export interface HeatmapStudentRow {
  studentId: string;
  studentNumber: string;
  fullName: string;
  finalScoreOutOf100: number | null;
  provisionalScoreOutOf100: number;
  criticalCount: number;
  weakCount: number;
  scoredCount: number;
  totalCriteriaCount: number;
  hasObservationNote: boolean;
  note: string;
  groupNote: string;
  /** Higher means more urgent pain (used for top-left failure clustering). */
  painScore: number;
  cells: Record<string, HeatmapCell>;
}

export interface SessionHeatmapData {
  sessionId: string;
  sessionTitle: string;
  sessionDate: string;
  rubricTitle: string;
  criteria: CriterionHotspot[];
  rows: HeatmapStudentRow[];
  evaluatedStudentCount: number;
  totalStudentCount: number;
}

export interface TrajectoryCell {
  sessionId: string;
  sessionTitle: string;
  date: string;
  scoreOutOf100: number | null;
  deltaFromPrevious: number | null;
  band: HeatBand;
}

export interface StudentTrajectoryRow {
  studentId: string;
  studentNumber: string;
  fullName: string;
  latestScore: number | null;
  netDelta: number | null;
  consecutiveDrops: number;
  urgencyScore: number;
  cells: TrajectoryCell[];
}

export interface StudentAnomalyCard {
  id: string;
  studentId: string;
  studentNumber: string;
  fullName: string;
  kind: AnomalyKind;
  severity: 'high' | 'medium';
  /** Short 2-3 word Turkish classification tag (plain text, not pill). */
  kindLabel: string;
  /** Concise single-line evidence string (e.g. "92 → 81 → 69 (−23p) · Hâlâ geçer ama düşüşte"). */
  headline: string;
  /** Optional weak criterion or root cause hint. */
  causeHint: string;
  /** Chronological score trail for micro ink-stroke sparkline (2..N points, or criterion ratios if 1 session). */
  sparklinePoints: number[];
  /** Point change between baseline and latest (negative for drops). */
  deltaPoints: number | null;
  latestScore: number | null;
  hasObservationNote: boolean;
  /** Ranking key (higher = shown earlier). */
  priority: number;
}

export interface ClassDiagnosticReport {
  hasData: boolean;
  evaluatedSessionCount: number;
  totalStudentCount: number;
  canDetectLongitudinalDrop: boolean;
  /** Focus session used for the Student × Criterion heatmap. */
  focusHeatmap: SessionHeatmapData | null;
  /** Top failing criteria in the focus session (or across sessions), sorted worst first. */
  topHotspots: CriterionHotspot[];
  /** Single-line anomaly cards sorted by urgency. */
  anomalies: StudentAnomalyCard[];
  /** Dedicated subset of silent / sharp declining students for the 3-second right anchor. */
  decliningStudents: StudentAnomalyCard[];
  /** Cross-session Student × Session trajectory heatmap (ordered chronologically). */
  trajectorySessions: Array<{ id: string; title: string; date: string }>;
  trajectoryRows: StudentTrajectoryRow[];
}

export function classifyRatioToHeatBand(ratio: number | null): HeatBand {
  if (ratio === null || !Number.isFinite(ratio)) return 'empty';
  if (ratio <= 0.45) return 'critical';
  if (ratio <= 0.65) return 'weak';
  if (ratio < 0.85) return 'proficient';
  return 'strong';
}

export function classifyScore100ToHeatBand(score: number | null): HeatBand {
  if (score === null || !Number.isFinite(score)) return 'empty';
  return classifyRatioToHeatBand(score / 100);
}

function getCriterionMaxPoints(criterion: RubricCriterion): number {
  return criterion.maxPoints ?? criterion.weight ?? 1;
}

/**
 * Computes the Student × Criterion failure heatmap for a single session.
 */
export function buildSessionHeatmap(
  session: EvaluationSession,
  rubric: Rubric,
  students: Student[]
): SessionHeatmapData {
  const rawRows: HeatmapStudentRow[] = students.map((student) => {
    const evalRecord = session.evaluations?.[student.id];
    const { effectiveCalc } = getStudentEvaluationBreakdown(rubric, evalRecord);
    const { effectiveSheet } = extractStudentScoreSheets(evalRecord);

    const cells: Record<string, HeatmapCell> = {};
    let criticalCount = 0;
    let weakCount = 0;
    let scoredCount = 0;
    let ratioLossSum = 0;

    for (const criterion of rubric.criteria) {
      const maxPoints = getCriterionMaxPoints(criterion);
      const evaluation = evaluateCriterionEntry(
        criterion,
        effectiveSheet[criterion.id]
      );
      const earned = evaluation.earnedPoints;
      if (earned === null || maxPoints <= 0) {
        cells[criterion.id] = {
          criterionId: criterion.id,
          earnedPoints: null,
          maxPoints,
          ratioPct: null,
          band: 'empty',
        };
      } else {
        const ratio = Math.max(0, Math.min(1, earned / maxPoints));
        const ratioPct = Math.round(ratio * 100);
        const band = classifyRatioToHeatBand(ratio);
        scoredCount += 1;
        ratioLossSum += 1 - ratio;
        if (band === 'critical') criticalCount += 1;
        else if (band === 'weak') weakCount += 1;
        cells[criterion.id] = {
          criterionId: criterion.id,
          earnedPoints: earned,
          maxPoints,
          ratioPct,
          band,
        };
      }
    }

    const note = evalRecord?.note?.trim() || '';
    const groupNote = evalRecord?.groupNote?.trim() || '';
    const painScore =
      scoredCount === 0
        ? -1
        : criticalCount * 30 + weakCount * 12 + ratioLossSum * 10;

    return {
      studentId: student.id,
      studentNumber: student.studentNumber,
      fullName: student.fullName,
      finalScoreOutOf100: effectiveCalc.finalScoreOutOf100,
      provisionalScoreOutOf100: effectiveCalc.provisionalScoreOutOf100,
      criticalCount,
      weakCount,
      scoredCount,
      totalCriteriaCount: rubric.criteria.length,
      hasObservationNote: Boolean(note || groupNote),
      note,
      groupNote,
      painScore,
      cells,
    };
  });

  const evaluatedStudentCount = rawRows.filter((r) => r.scoredCount > 0).length;

  const hotspots: CriterionHotspot[] = rubric.criteria.map((criterion) => {
    const maxPoints = getCriterionMaxPoints(criterion);
    let scoredCount = 0;
    let criticalCount = 0;
    let weakCount = 0;
    const criticalIds: string[] = [];
    const weakIds: string[] = [];
    const studentBands: CriterionHotspot['studentBands'] = [];

    for (const row of rawRows) {
      const cell = row.cells[criterion.id];
      if (!cell || cell.band === 'empty') {
        studentBands.push({
          studentId: row.studentId,
          studentName: row.fullName,
          band: 'empty',
          ratioPct: null,
        });
        continue;
      }
      scoredCount += 1;
      if (cell.band === 'critical') {
        criticalCount += 1;
        criticalIds.push(row.studentId);
      } else if (cell.band === 'weak') {
        weakCount += 1;
        weakIds.push(row.studentId);
      }
      studentBands.push({
        studentId: row.studentId,
        studentName: row.fullName,
        band: cell.band,
        ratioPct: cell.ratioPct,
      });
    }

    const struggleCount = criticalCount + weakCount;
    const struggleRatePct =
      scoredCount > 0 ? Math.round((struggleCount / scoredCount) * 100) : 0;
    const criticalRatePct =
      scoredCount > 0 ? Math.round((criticalCount / scoredCount) * 100) : 0;

    // Order pulse strip tiles worst -> healthiest so the crimson mass sits cleanly on the left
    const bandOrder: Record<HeatBand, number> = {
      critical: 0,
      weak: 1,
      proficient: 2,
      strong: 3,
      empty: 4,
    };
    studentBands.sort((a, b) => bandOrder[a.band] - bandOrder[b.band]);

    // Severity prioritizes critical failures heavily, then weak struggles
    const severityIndex =
      scoredCount > 0
        ? Math.round(
            ((criticalCount * 2.2 + weakCount * 1.0) / scoredCount) * 100
          )
        : 0;

    return {
      criterionId: criterion.id,
      criterionTitle: criterion.title,
      category: criterion.category,
      maxPoints,
      scoredCount,
      criticalCount,
      weakCount,
      struggleCount,
      struggleRatePct,
      criticalRatePct,
      severityIndex,
      strugglingStudentIds: [...criticalIds, ...weakIds],
      studentBands,
    };
  });

  return {
    sessionId: session.id,
    sessionTitle: session.title,
    sessionDate: session.date,
    rubricTitle: rubric.title,
    criteria: hotspots,
    rows: rawRows,
    evaluatedStudentCount,
    totalStudentCount: students.length,
  };
}

/**
 * Returns sorted heatmap columns and rows according to sortMode.
 * In `severity` mode, worst criteria move left and worst students move top,
 * clustering all crimson tiles in the top-left corner for instant 1-second reading.
 */
export function sortSessionHeatmap(
  heatmap: SessionHeatmapData,
  sortMode: HeatmapSortMode
): { criteria: CriterionHotspot[]; rows: HeatmapStudentRow[] } {
  if (sortMode === 'roster') {
    return {
      criteria: [...heatmap.criteria],
      rows: [...heatmap.rows].sort((a, b) =>
        a.studentNumber.localeCompare(b.studentNumber, 'tr', { numeric: true })
      ),
    };
  }

  const criteria = [...heatmap.criteria].sort((a, b) => {
    if (b.severityIndex !== a.severityIndex) {
      return b.severityIndex - a.severityIndex;
    }
    if (b.struggleCount !== a.struggleCount) {
      return b.struggleCount - a.struggleCount;
    }
    return a.criterionTitle.localeCompare(b.criterionTitle, 'tr');
  });

  const rows = [...heatmap.rows].sort((a, b) => {
    if (b.painScore !== a.painScore) return b.painScore - a.painScore;
    return a.studentNumber.localeCompare(b.studentNumber, 'tr', {
      numeric: true,
    });
  });

  return { criteria, rows };
}

/**
 * Detects pedagogical anomalies across chronological sessions & the focus session.
 * Priority focus:
 * 1. Silent Decline (still passing >=55 yet slipping consecutively or dropping >=8 pts)
 * 2. Sharp Drop (steep drop >=15 pts or sliding below 55)
 * 3. Group Masking (individual score >=15 pts below group score)
 * 4. Criterion Blindspot (strong overall, crashed sharply on a specific criterion)
 * 5. Chronic Stall (3+ low criteria in latest session or 2+ consecutive low sessions)
 */
export function detectStudentAnomalies(
  students: Student[],
  chronologicalSessions: EvaluationSession[],
  rubricsById: Record<string, Rubric>,
  focusSession: EvaluationSession | null,
  focusHeatmap: SessionHeatmapData | null
): StudentAnomalyCard[] {
  const anomalies: StudentAnomalyCard[] = [];
  const focusRubric = focusSession
    ? getEffectiveSessionRubric(focusSession, rubricsById)
    : null;

  for (const student of students) {
    const history = getStudentProgressHistory(
      student.id,
      chronologicalSessions,
      rubricsById
    );
    const focusRow = focusHeatmap?.rows.find((r) => r.studentId === student.id);
    const focusEval = focusSession?.evaluations?.[student.id];

    // Check latest note status (either in focus session or latest completed session)
    const latestHistoryItem = history.at(-1);
    const hasObservationNote = Boolean(
      focusRow?.hasObservationNote ||
        (latestHistoryItem?.note && latestHistoryItem.note.trim().length > 0) ||
        (latestHistoryItem?.groupNote &&
          latestHistoryItem.groupNote.trim().length > 0)
    );

    // Find student's worst criterion in focus session (if any)
    let worstCriterionLabel = '';
    let worstCriterionRatio = 100;
    let studentAvgOtherRatio = 0;
    const scoredCells: Array<{ title: string; ratioPct: number }> = [];

    if (focusRow && focusHeatmap) {
      for (const crit of focusHeatmap.criteria) {
        const cell = focusRow.cells[crit.criterionId];
        if (cell && cell.ratioPct !== null) {
          scoredCells.push({
            title: crit.criterionTitle,
            ratioPct: cell.ratioPct,
          });
          if (cell.ratioPct < worstCriterionRatio) {
            worstCriterionRatio = cell.ratioPct;
            worstCriterionLabel = crit.criterionTitle;
          }
        }
      }
      if (scoredCells.length >= 2) {
        const sortedCells = [...scoredCells].sort(
          (a, b) => a.ratioPct - b.ratioPct
        );
        const others = sortedCells.slice(1);
        studentAvgOtherRatio = Math.round(
          others.reduce((acc, c) => acc + c.ratioPct, 0) / others.length
        );
      }
    }

    let flaggedForStudent = false;

    // 1 & 2. Longitudinal Drop Detection (needs >= 2 completed sessions)
    if (history.length >= 2) {
      const scores = history.map((h) => h.scoreOutOf100);
      const latest = scores[scores.length - 1];
      const prev = scores[scores.length - 2];
      const stepDrop = latest - prev; // negative when dropping

      // Count consecutive drops from the end
      let consecutiveDrops = 0;
      for (let i = scores.length - 1; i >= 1; i -= 1) {
        if (scores[i] < scores[i - 1]) {
          consecutiveDrops += 1;
        } else {
          break;
        }
      }

      const streakStartIdx = scores.length - 1 - consecutiveDrops;
      const streakDrop = latest - scores[streakStartIdx];

      const priorPeak = Math.max(...scores.slice(0, -1));
      const dropFromPeak = latest - priorPeak;

      const trailSlice = scores.slice(-4);
      const trailText = trailSlice.join(' → ');

      const isConsecutiveSlide = consecutiveDrops >= 2 && streakDrop <= -10;
      const isSingleStepSignificantDrop = stepDrop <= -15;
      const isPeakErosion = dropFromPeak <= -15 && stepDrop <= -5;
      const isPureSingleCriterionDip =
        consecutiveDrops < 2 &&
        scoredCells.length >= 3 &&
        worstCriterionRatio <= 50 &&
        studentAvgOtherRatio - worstCriterionRatio >= 35;

      if (
        (isConsecutiveSlide || isSingleStepSignificantDrop || isPeakErosion) &&
        !isPureSingleCriterionDip
      ) {
        const effectiveDrop =
          consecutiveDrops >= 2 ? streakDrop : Math.min(stepDrop, dropFromPeak);
        const isSilent = latest >= 55 && stepDrop > -22;
        const kind: AnomalyKind = isSilent ? 'silent_drop' : 'sharp_drop';

        anomalies.push({
          id: `${student.id}-${kind}`,
          studentId: student.id,
          studentNumber: student.studentNumber,
          fullName: student.fullName,
          kind,
          severity:
            consecutiveDrops >= 2 || effectiveDrop <= -15 || latest < 55
              ? 'high'
              : 'medium',
          kindLabel: isSilent ? 'Sessiz düşüş' : 'Sert düşüş',
          headline: isSilent
            ? `${trailText} (${effectiveDrop}p) · Hâlâ geçer ama inişte`
            : `${trailText} (${effectiveDrop}p) · Kritik eşiğe indi`,
          causeHint:
            worstCriterionLabel && worstCriterionRatio <= 65
              ? `En sert kırılma: ${worstCriterionLabel} (%${worstCriterionRatio})`
              : `${consecutiveDrops} oturumdur üst üste geriliyor`,
          sparklinePoints: trailSlice,
          deltaPoints: effectiveDrop,
          latestScore: latest,
          hasObservationNote,
          priority:
            (isSilent ? 110 : 120) +
            Math.abs(effectiveDrop) +
            consecutiveDrops * 12 +
            (hasObservationNote ? 0 : 8),
        });
        flaggedForStudent = true;
      }
    }

    // 3. Group Masking (individual score significantly below group score)
    if (!flaggedForStudent && focusRubric && focusEval) {
      const { individualCalc, groupCalc } = getStudentEvaluationBreakdown(
        focusRubric,
        focusEval
      );
      if (
        individualCalc.finalScoreOutOf100 !== null &&
        groupCalc.finalScoreOutOf100 !== null &&
        groupCalc.finalScoreOutOf100 - individualCalc.finalScoreOutOf100 >= 15
      ) {
        const gap =
          individualCalc.finalScoreOutOf100 - groupCalc.finalScoreOutOf100;
        anomalies.push({
          id: `${student.id}-group_masking`,
          studentId: student.id,
          studentNumber: student.studentNumber,
          fullName: student.fullName,
          kind: 'group_masking',
          severity: Math.abs(gap) >= 22 ? 'high' : 'medium',
          kindLabel: 'Grup maskesi',
          headline: `Grup ${groupCalc.finalScoreOutOf100} · Bireysel ${individualCalc.finalScoreOutOf100} (${gap}p fark)`,
          causeHint: worstCriterionLabel
            ? `Bireysel zayıf halka: ${worstCriterionLabel}`
            : 'Grup başarısı bireysel eksiği örtüyor',
          sparklinePoints: [
            groupCalc.finalScoreOutOf100,
            individualCalc.finalScoreOutOf100,
          ],
          deltaPoints: gap,
          latestScore: individualCalc.finalScoreOutOf100,
          hasObservationNote,
          priority: 95 + Math.abs(gap),
        });
        flaggedForStudent = true;
      }
    }

    // 4. Chronic Stall (multiple consecutive low sessions OR >=3 critical/weak criteria in focus session)
    if (!flaggedForStudent) {
      const recentLowSessions =
        history.length >= 2 &&
        history.slice(-2).every((h) => h.scoreOutOf100 <= 55);
      const focusMultiCrash =
        focusRow &&
        focusRow.scoredCount >= 3 &&
        (focusRow.criticalCount >= 2 ||
          focusRow.criticalCount + focusRow.weakCount >=
            Math.ceil(focusRow.scoredCount * 0.6));

      if (recentLowSessions || focusMultiCrash) {
        const latest =
          latestHistoryItem?.scoreOutOf100 ??
          focusRow?.finalScoreOutOf100 ??
          focusRow?.provisionalScoreOutOf100 ??
          null;
        const spark =
          history.length >= 2
            ? history.slice(-4).map((h) => h.scoreOutOf100)
            : scoredCells.map((c) => c.ratioPct);
        anomalies.push({
          id: `${student.id}-chronic_stall`,
          studentId: student.id,
          studentNumber: student.studentNumber,
          fullName: student.fullName,
          kind: 'chronic_stall',
          severity: 'high',
          kindLabel: 'Süregelen takılma',
          headline: recentLowSessions
            ? `Son ${Math.min(history.length, 3)} oturumda kritik bantta (${history
                .slice(-3)
                .map((h) => h.scoreOutOf100)
                .join(' → ')})`
            : `${focusRow!.scoredCount} ölçütün ${
                focusRow!.criticalCount + focusRow!.weakCount
              }'inde kırıldı`,
          causeHint: worstCriterionLabel
            ? `En düşük: ${worstCriterionLabel} (%${worstCriterionRatio})`
            : 'Acil bireysel destek önerilir',
          sparklinePoints: spark,
          deltaPoints:
            history.length >= 2
              ? history[history.length - 1].scoreOutOf100 -
                history[history.length - 2].scoreOutOf100
              : null,
          latestScore: latest,
          hasObservationNote,
          priority:
            88 +
            (focusRow ? focusRow.criticalCount * 8 : 0) +
            (hasObservationNote ? 0 : 10),
        });
        flaggedForStudent = true;
      }
    }

    // 5. Criterion Blindspot (strong overall, yet crashed sharply on 1 specific criterion)
    if (
      !flaggedForStudent &&
      focusRow &&
      scoredCells.length >= 3 &&
      worstCriterionRatio <= 50 &&
      studentAvgOtherRatio - worstCriterionRatio >= 30
    ) {
      const latest =
        focusRow.finalScoreOutOf100 ?? focusRow.provisionalScoreOutOf100;
      anomalies.push({
        id: `${student.id}-criterion_blindspot`,
        studentId: student.id,
        studentNumber: student.studentNumber,
        fullName: student.fullName,
        kind: 'criterion_blindspot',
        severity: 'medium',
        kindLabel: 'Tek ölçüt çöküşü',
        headline: `Diğer ölçütlerde %${studentAvgOtherRatio}, "${worstCriterionLabel}" %${worstCriterionRatio}`,
        causeHint: `Genel puanı (${latest}) tek alandaki çöküşü gizliyor`,
        sparklinePoints: scoredCells.map((c) => c.ratioPct),
        deltaPoints: worstCriterionRatio - studentAvgOtherRatio,
        latestScore: latest,
        hasObservationNote,
        priority: 72 + (studentAvgOtherRatio - worstCriterionRatio),
      });
    }
  }

  return anomalies.sort((a, b) => b.priority - a.priority);
}

export function filterAnomalies(
  anomalies: StudentAnomalyCard[],
  filter: AnomalyFilter
): StudentAnomalyCard[] {
  if (filter === 'all') return anomalies;
  if (filter === 'decline') {
    return anomalies.filter(
      (a) => a.kind === 'silent_drop' || a.kind === 'sharp_drop'
    );
  }
  if (filter === 'criterion') {
    return anomalies.filter(
      (a) =>
        a.kind === 'criterion_blindspot' ||
        a.kind === 'chronic_stall' ||
        a.kind === 'group_masking'
    );
  }
  return anomalies.filter((a) => !a.hasObservationNote);
}

/**
 * Builds the cross-session Student × Session trajectory matrix for multi-session trend scanning.
 */
function buildTrajectoryMatrix(
  students: Student[],
  chronologicalSessions: EvaluationSession[],
  rubricsById: Record<string, Rubric>
): {
  trajectorySessions: Array<{ id: string; title: string; date: string }>;
  trajectoryRows: StudentTrajectoryRow[];
} {
  const validSessions = chronologicalSessions.filter((s) =>
    Boolean(getEffectiveSessionRubric(s, rubricsById))
  );

  const trajectorySessions = validSessions.map((s) => ({
    id: s.id,
    title: s.title,
    date: s.date,
  }));

  const trajectoryRows: StudentTrajectoryRow[] = students.map((student) => {
    let prevScore: number | null = null;
    let firstScore: number | null = null;
    let latestScore: number | null = null;
    let consecutiveDrops = 0;

    const cells: TrajectoryCell[] = validSessions.map((session) => {
      const rubric = getEffectiveSessionRubric(session, rubricsById)!;
      const ev = session.evaluations?.[student.id];
      const { effectiveCalc } = getStudentEvaluationBreakdown(rubric, ev);
      const score =
        effectiveCalc.finalScoreOutOf100 ??
        (effectiveCalc.completedCriteriaCount > 0
          ? effectiveCalc.provisionalScoreOutOf100
          : null);

      let deltaFromPrevious: number | null = null;
      if (score !== null) {
        if (firstScore === null) firstScore = score;
        if (prevScore !== null) {
          deltaFromPrevious = score - prevScore;
          if (deltaFromPrevious < 0) {
            consecutiveDrops += 1;
          } else {
            consecutiveDrops = 0;
          }
        }
        prevScore = score;
        latestScore = score;
      }

      return {
        sessionId: session.id,
        sessionTitle: session.title,
        date: session.date,
        scoreOutOf100: score,
        deltaFromPrevious,
        band: classifyScore100ToHeatBand(score),
      };
    });

    const netDelta =
      firstScore !== null && latestScore !== null && validSessions.length >= 2
        ? latestScore - firstScore
        : null;

    // Higher urgency puts declining and low-scoring students at top
    const urgencyScore =
      latestScore === null
        ? -1
        : consecutiveDrops * 35 +
          (netDelta !== null && netDelta < 0 ? Math.abs(netDelta) * 2 : 0) +
          (100 - latestScore) * 0.6;

    return {
      studentId: student.id,
      studentNumber: student.studentNumber,
      fullName: student.fullName,
      latestScore,
      netDelta,
      consecutiveDrops,
      urgencyScore,
      cells,
    };
  });

  trajectoryRows.sort((a, b) => {
    if (b.urgencyScore !== a.urgencyScore) {
      return b.urgencyScore - a.urgencyScore;
    }
    return a.studentNumber.localeCompare(b.studentNumber, 'tr', {
      numeric: true,
    });
  });

  return { trajectorySessions, trajectoryRows };
}

/**
 * Main entry point: produces the complete 3-second diagnostic report for a classroom.
 */
export function buildClassDiagnosticReport(
  students: Student[],
  sessions: EvaluationSession[],
  rubricsById: Record<string, Rubric>,
  focusSessionId?: string
): ClassDiagnosticReport {
  const chronologicalSessions = [...sessions].sort((a, b) => {
    const cmp = a.date.localeCompare(b.date);
    if (cmp !== 0) return cmp;
    return a.id.localeCompare(b.id);
  });

  const sessionsWithEvaluations = chronologicalSessions.filter((s) => {
    const rubric = getEffectiveSessionRubric(s, rubricsById);
    if (!rubric) return false;
    return students.some((st) => {
      const ev = s.evaluations?.[st.id];
      if (!ev) return false;
      const { effectiveCalc } = getStudentEvaluationBreakdown(rubric, ev);
      return effectiveCalc.completedCriteriaCount > 0;
    });
  });

  if (students.length === 0 || sessionsWithEvaluations.length === 0) {
    return {
      hasData: false,
      evaluatedSessionCount: 0,
      totalStudentCount: students.length,
      canDetectLongitudinalDrop: false,
      focusHeatmap: null,
      topHotspots: [],
      anomalies: [],
      decliningStudents: [],
      trajectorySessions: [],
      trajectoryRows: [],
    };
  }

  const focusSession =
    (focusSessionId
      ? sessionsWithEvaluations.find((s) => s.id === focusSessionId)
      : null) || sessionsWithEvaluations[sessionsWithEvaluations.length - 1];

  const focusRubric = getEffectiveSessionRubric(focusSession, rubricsById)!;
  const focusHeatmap = buildSessionHeatmap(focusSession, focusRubric, students);
  const { criteria: rankedCriteria } = sortSessionHeatmap(
    focusHeatmap,
    'severity'
  );

  const anomalies = detectStudentAnomalies(
    students,
    sessionsWithEvaluations,
    rubricsById,
    focusSession,
    focusHeatmap
  );

  const decliningStudents = anomalies.filter(
    (a) => a.kind === 'silent_drop' || a.kind === 'sharp_drop'
  );

  const { trajectorySessions, trajectoryRows } = buildTrajectoryMatrix(
    students,
    sessionsWithEvaluations,
    rubricsById
  );

  return {
    hasData: true,
    evaluatedSessionCount: sessionsWithEvaluations.length,
    totalStudentCount: students.length,
    canDetectLongitudinalDrop: sessionsWithEvaluations.length >= 2,
    focusHeatmap,
    topHotspots: rankedCriteria,
    anomalies,
    decliningStudents,
    trajectorySessions,
    trajectoryRows,
  };
}
