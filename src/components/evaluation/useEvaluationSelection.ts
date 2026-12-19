import { useState, useMemo, useEffect, useCallback } from 'react';
import type {
  Classroom,
  Student,
  Rubric,
  RubricCriterion,
  EvaluationSession,
  StudentGroup,
} from '../../types.ts';
import type { CriterionScoreSheet } from '../../scoring/types.ts';
import {
  evaluateCriterionEntry,
  evaluateGroupScoreSheet,
  getLegacyCriterionValuesFromSheet,
  isCompositeScoringRubric,
  readGroupScoreSheet,
  readIndividualScoreSheet,
  readMemberGroupScoreSheet,
} from '../../scoring/index.ts';
import {
  getEffectiveSessionRubric,
  getGroupLifecycleStatus,
  getSessionClassIds,
  getSessionGroupsForClassroom,
  getSessionProgressStats,
  getSessionStudentsForClassroom,
  getStudentConsecutiveLowScoreReminder,
  getStudentEvaluationBreakdown,
  resolveActiveSessionClassId,
  type ConsecutiveLowScoreReminder,
  type GroupLifecycleStatus,
} from '../../domain/index.ts';
import {
  getRubricsForClassrooms,
  getRubricsByGradeAndSubject,
} from '../../utils/rubricService.ts';
import {
  EMPTY_RUBRIC,
  EMPTY_SHEET,
  type CriterionDisplayValues,
  type SessionProgressStats,
  type StudentEvaluationBreakdown,
  type WeightedScoreCalculation,
} from './evaluationControllerTypes.ts';

export interface UseEvaluationSelectionParams {
  classrooms: Classroom[];
  students: Student[];
  rubrics: Rubric[];
  sessions: EvaluationSession[];
  activeSessionId: string;
  selectedGradeLevel: string;
  selectedSubject: string;
}

export function useEvaluationSelection(params: UseEvaluationSelectionParams) {
  const {
    classrooms,
    students,
    rubrics,
    sessions,
    activeSessionId,
    selectedGradeLevel,
    selectedSubject,
  } = params;

  const activeSession = useMemo(
    () => sessions.find((s) => s.id === activeSessionId) || sessions[0],
    [sessions, activeSessionId]
  );

  const rubricsById = useMemo(() => {
    const map: Record<string, Rubric> = {};
    for (const r of rubrics) map[r.id] = r;
    return map;
  }, [rubrics]);

  const activeRubric = useMemo(
    () =>
      activeSession
        ? getEffectiveSessionRubric(activeSession, rubricsById) || null
        : rubrics[0] || null,
    [activeSession, rubricsById, rubrics]
  );

  const isDualRubric = useMemo(
    () => (activeRubric ? isCompositeScoringRubric(activeRubric) : false),
    [activeRubric]
  );

  const sessionClassIds = useMemo(
    () => getSessionClassIds(activeSession),
    [activeSession]
  );

  const [selectedSessionClassId, setSelectedSessionClassId] = useState<string>(
    () => activeSession?.classId || ''
  );

  useEffect(() => {
    setSelectedSessionClassId((prev) =>
      resolveActiveSessionClassId(activeSession, prev)
    );
  }, [activeSession]);

  const activeClassroomId = useMemo(
    () => resolveActiveSessionClassId(activeSession, selectedSessionClassId),
    [activeSession, selectedSessionClassId]
  );

  const activeClassroom = useMemo(
    () =>
      classrooms.find((c) => c.id === activeClassroomId) ||
      classrooms.find((c) => c.id === activeSession?.classId) ||
      classrooms[0],
    [classrooms, activeClassroomId, activeSession]
  );

  const classStudents = useMemo(
    () =>
      getSessionStudentsForClassroom(students, activeSession, activeClassroomId),
    [students, activeSession, activeClassroomId]
  );

  const classGroups = useMemo(
    () =>
      activeSession
        ? getSessionGroupsForClassroom(
            activeSession.groups,
            students,
            activeClassroomId,
            activeSession.classId
          )
        : [],
    [activeSession, students, activeClassroomId]
  );

  const [selectedStudentId, setSelectedStudentId] = useState<string>(() => {
    return (
      (activeRubric &&
        classStudents.find(
          (student) =>
            !getStudentEvaluationBreakdown(
              activeRubric,
              activeSession?.evaluations[student.id]
            ).effectiveCalc.isComplete
        ))?.id ||
      classStudents[0]?.id ||
      ''
    );
  });

  const [studentFilter, setStudentFilter] = useState<
    'all' | 'pending' | 'completed'
  >('all');
  const [selectedGroupId, setSelectedGroupId] = useState<string>(() => {
    return classGroups[0]?.id || activeSession?.groups[0]?.id || '';
  });

  const [showArchivedSessions, setShowArchivedSessions] = useState(false);

  const archivedSessionsCount = useMemo(
    () => sessions.filter((s) => s.archived).length,
    [sessions]
  );

  const visibleSessions = useMemo(() => {
    if (showArchivedSessions) return sessions;
    return sessions.filter((s) => !s.archived || s.id === activeSession?.id);
  }, [sessions, showArchivedSessions, activeSession?.id]);

  const sessionClassrooms = useMemo(
    () => classrooms.filter((c) => sessionClassIds.includes(c.id)),
    [classrooms, sessionClassIds]
  );

  const sessionClassNames = useMemo(
    () => sessionClassrooms.map((c) => c.name).join(' + '),
    [sessionClassrooms]
  );

  const availableSessionRubrics = useMemo(() => {
    const matched = getRubricsForClassrooms(rubrics, sessionClassrooms);
    if (activeRubric && !matched.some((r) => r.id === activeRubric.id)) {
      return [activeRubric, ...matched];
    }
    return matched;
  }, [rubrics, sessionClassrooms, activeRubric]);

  const previewServiceRubrics = useMemo(
    () => getRubricsByGradeAndSubject(rubrics, selectedGradeLevel, selectedSubject),
    [rubrics, selectedGradeLevel, selectedSubject]
  );

  useEffect(() => {
    if (classGroups.length > 0) {
      if (!classGroups.some((g) => g.id === selectedGroupId)) {
        setSelectedGroupId(classGroups[0].id);
      }
    } else {
      setSelectedGroupId('');
    }
  }, [classGroups, selectedGroupId]);

  const progressStats = useMemo<SessionProgressStats>(() => {
    if (!activeSession || !activeRubric) {
      return {
        totalStudents: 0,
        fullyEvaluatedCount: 0,
        partialCount: 0,
        unstartedCount: 0,
        completionPercent: 0,
      };
    }
    return getSessionProgressStats(
      classStudents,
      activeSession.evaluations,
      activeRubric
    );
  }, [classStudents, activeSession, activeRubric]);

  const pendingStudentsCount = Math.max(
    0,
    progressStats.totalStudents - progressStats.fullyEvaluatedCount
  );

  const canUndoSession = Boolean(
    activeSession?.undoHistory && activeSession.undoHistory.length > 0
  );

  const filteredStudents = useMemo(() => {
    if (!activeSession || !activeRubric) return classStudents;
    return classStudents.filter((stu) => {
      const ev = activeSession.evaluations[stu.id];
      const calc = getStudentEvaluationBreakdown(activeRubric, ev).effectiveCalc;
      if (studentFilter === 'completed') return calc.isComplete;
      if (studentFilter === 'pending') return !calc.isComplete;
      return true;
    });
  }, [classStudents, activeSession, activeRubric, studentFilter]);

  const selectedStudent = useMemo(
    () =>
      classStudents.find((s) => s.id === selectedStudentId) || classStudents[0],
    [classStudents, selectedStudentId]
  );

  const selectedGroup = useMemo(
    () => classGroups.find((g) => g.id === selectedGroupId) || classGroups[0],
    [classGroups, selectedGroupId]
  );

  // --- Canonical Scoring Lookups ---

  const getStudentBreakdown = useCallback(
    (studentId: string): StudentEvaluationBreakdown => {
      const ev = activeSession?.evaluations[studentId];
      return getStudentEvaluationBreakdown(activeRubric || EMPTY_RUBRIC, ev);
    },
    [activeRubric, activeSession]
  );

  const getStudentEffectiveSheet = useCallback(
    (studentId: string): CriterionScoreSheet => {
      if (!activeSession || !activeRubric) return EMPTY_SHEET;
      const ev = activeSession.evaluations[studentId];
      if (!ev) return EMPTY_SHEET;
      const breakdown = getStudentEvaluationBreakdown(activeRubric, ev);
      return breakdown.activeSource === 'group'
        ? readMemberGroupScoreSheet(ev)
        : readIndividualScoreSheet(ev);
    },
    [activeSession, activeRubric]
  );

  const getStudentGroupSheet = useCallback(
    (studentId: string): CriterionScoreSheet => {
      const ev = activeSession?.evaluations[studentId];
      return ev ? readMemberGroupScoreSheet(ev) : EMPTY_SHEET;
    },
    [activeSession]
  );

  const getGroupSheet = useCallback(
    (group: StudentGroup | undefined): CriterionScoreSheet => {
      return group ? readGroupScoreSheet(group) : EMPTY_SHEET;
    },
    []
  );

  const getGroupLifecycle = useCallback(
    (group: StudentGroup): GroupLifecycleStatus => {
      return getGroupLifecycleStatus(
        activeRubric || EMPTY_RUBRIC,
        group,
        activeSession?.evaluations || {}
      );
    },
    [activeRubric, activeSession]
  );

  const getGroupEvaluationCalc = useCallback(
    (group: StudentGroup): WeightedScoreCalculation => {
      return evaluateGroupScoreSheet(activeRubric || EMPTY_RUBRIC, group);
    },
    [activeRubric]
  );

  const getLowScoreReminder = useCallback(
    (studentId: string): ConsecutiveLowScoreReminder => {
      if (!activeSession) {
        return {
          shouldRemind: false,
          consecutiveCount: 0,
          triggerType: null,
          reminderLabel: 'Gözlem notu ekle',
          hasObservationNote: false,
          message: '',
        };
      }
      const effectiveSessions =
        sessions.length > 0 ? sessions : [activeSession];
      const effectiveRubricsMap =
        Object.keys(rubricsById).length > 0
          ? rubricsById
          : activeRubric
          ? { [activeRubric.id]: activeRubric }
          : {};
      return getStudentConsecutiveLowScoreReminder(
        studentId,
        activeSession,
        effectiveSessions,
        effectiveRubricsMap
      );
    },
    [activeSession, sessions, rubricsById, activeRubric]
  );

  const getCriterionValuesFromSheet = useCallback(
    (sheet: CriterionScoreSheet, criterionId: string): CriterionDisplayValues => {
      const vals = getLegacyCriterionValuesFromSheet(sheet, criterionId);
      const selectedPoints =
        vals.levelPoints === null ? undefined : vals.levelPoints;
      const directPoints =
        vals.directPoints === null ? undefined : vals.directPoints;
      return {
        selectedPoints,
        directPoints,
        hasScore: directPoints !== undefined || selectedPoints !== undefined,
      };
    },
    []
  );

  const getReflectedGroupEarnedPoints = useCallback(
    (studentId: string, criterion: RubricCriterion): number | undefined => {
      const ev = activeSession?.evaluations[studentId];
      if (!ev) return undefined;
      const groupSheet = readMemberGroupScoreSheet(ev);
      const entry = groupSheet[criterion.id];
      if (!entry) return undefined;
      const earned = evaluateCriterionEntry(criterion, entry).earnedPoints;
      return earned === null ? undefined : earned;
    },
    [activeSession]
  );

  return {
    rubricsById,
    activeSession,
    activeRubric,
    isDualRubric,
    sessionClassIds,
    sessionClassrooms,
    sessionClassNames,
    selectedSessionClassId,
    setSelectedSessionClassId,
    activeClassroomId,
    activeClassroom,
    classStudents,
    classGroups,
    selectedStudentId,
    setSelectedStudentId,
    studentFilter,
    setStudentFilter,
    selectedGroupId,
    setSelectedGroupId,
    showArchivedSessions,
    setShowArchivedSessions,
    archivedSessionsCount,
    visibleSessions,
    availableSessionRubrics,
    previewServiceRubrics,
    progressStats,
    pendingStudentsCount,
    canUndoSession,
    filteredStudents,
    selectedStudent,
    selectedGroup,
    getStudentBreakdown,
    getStudentEffectiveSheet,
    getStudentGroupSheet,
    getGroupSheet,
    getGroupLifecycle,
    getGroupEvaluationCalc,
    getLowScoreReminder,
    getCriterionValuesFromSheet,
    getReflectedGroupEarnedPoints,
  };
}
