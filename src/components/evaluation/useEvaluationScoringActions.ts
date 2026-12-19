import { useCallback } from 'react';
import type {
  Classroom,
  Student,
  Rubric,
  EvaluationSession,
  StudentGroup,
} from '../../types.ts';
import type { CriterionScoreSheet } from '../../scoring/types.ts';
import {
  applyScoreSheetEdit,
  areScoreSheetsEqualForRubric,
  buildDeductDraftSheet,
  evaluateGroupScoreSheet,
  evaluateRubricSheet,
  extractStudentScoreSheets,
  getNextDeductStepAction,
  getRestoreFullAction,
  mergeIndividualWithGroupSheet,
  readGroupScoreSheet,
  resetEvaluationScoreSheets,
  writeIndividualScoreSheetToEvaluation,
  writeScoreSheetToGroup,
} from '../../scoring/index.ts';
import {
  applyCriterionScoreToStudents,
  applyGroupScoresToMembers,
  applyIndividualCriterionEdit,
  canApplyGroupScoresToMembers,
  deleteGroupAndReconcile,
  distributeTargetScoreToStudents,
  evaluateGroupAndTransferToMembers,
  getNextPendingGroup,
  getNextPendingStudent,
  getSessionGroupsForClassroom,
  getStudentEvaluationBreakdown,
  MAX_NOTE_LENGTH,
  reconcileGroupEvaluationsWithMemberships,
  recordSessionUndoEntry,
  replaceClassroomGroupsInSession,
  sanitizeObservationText,
  toggleGroupMemberAndReconcile,
  transferAllCompletedGroupsToMembers,
  upsertStudentQuickObservation,
} from '../../domain/index.ts';
import type {
  CompletionNoticeState,
  FastCompletionBannerState,
  JustCompletedBannerState,
  LastAppliedGroupBannerState,
  StudentEvaluationBreakdown,
  WeightedScoreCalculation,
} from './evaluationControllerTypes.ts';

export interface UseEvaluationScoringActionsParams {
  activeSession: EvaluationSession | undefined;
  activeRubric: Rubric | null;
  activeClassroom: Classroom | undefined;
  activeClassroomId: string;
  students: Student[];
  classStudents: Student[];
  selectedStudent: Student | undefined;
  selectedGroupId: string;
  autoTransferGroupScores: boolean;
  onUpdateSession: (updatedSession: EvaluationSession) => void;
  setSelectedSessionClassId: (classId: string) => void;
  setSelectedStudentId: (studentId: string) => void;
  setSelectedGroupId: (groupId: string) => void;
  setActiveCriterionIndex: (idx: number) => void;
  setStatusAnnouncement: (message: string) => void;
  setDistributeFeedback: (message: string | null) => void;
  setGroupAppliedFeedback: (message: string | null) => void;
  setJustCompletedBanner: (banner: JustCompletedBannerState | null) => void;
  setFastCompletionBanner: (banner: FastCompletionBannerState | null) => void;
  setCompletionNotice: (notice: CompletionNoticeState | null) => void;
  setLastAppliedGroupBanner: (
    banner: LastAppliedGroupBannerState | null
  ) => void;
  getStudentEffectiveSheet: (studentId: string) => CriterionScoreSheet;
  getStudentBreakdown: (studentId: string) => StudentEvaluationBreakdown;
  handleIndividualCompletionState: (
    student: Student,
    nextEvaluations: EvaluationSession['evaluations'],
    prevCalc: WeightedScoreCalculation,
    newCalc: WeightedScoreCalculation,
    advanceStudentOnComplete: boolean
  ) => void;
}

export function useEvaluationScoringActions(
  params: UseEvaluationScoringActionsParams
) {
  const {
    activeSession,
    activeRubric,
    activeClassroom,
    activeClassroomId,
    students,
    classStudents,
    selectedStudent,
    selectedGroupId,
    autoTransferGroupScores,
    onUpdateSession,
    setSelectedSessionClassId,
    setSelectedStudentId,
    setSelectedGroupId,
    setActiveCriterionIndex,
    setStatusAnnouncement,
    setDistributeFeedback,
    setGroupAppliedFeedback,
    setJustCompletedBanner,
    setFastCompletionBanner,
    setCompletionNotice,
    setLastAppliedGroupBanner,
    getStudentEffectiveSheet,
    getStudentBreakdown,
    handleIndividualCompletionState,
  } = params;

  const selectCriterionLevel = useCallback(
    (
      criterionId: string,
      points: number,
      options?: { advanceStudentOnComplete?: boolean }
    ) => {
      if (!activeSession || !selectedStudent || !activeRubric) return;
      const existing = activeSession.evaluations[selectedStudent.id];
      const { updatedEvaluation, prevCalc, newCalc } =
        applyIndividualCriterionEdit(
          activeRubric,
          existing,
          selectedStudent.id,
          { type: 'level', criterionId, points },
          new Date().toISOString()
        );
      const nextEvaluations = {
        ...activeSession.evaluations,
        [selectedStudent.id]: updatedEvaluation,
      };
      const undoHistory = recordSessionUndoEntry(activeSession, {
        scope: 'criterion',
        studentId: selectedStudent.id,
        criterionId,
        description: `${selectedStudent.fullName} — ölçüt puanı (${points}P)`,
        previousEvaluations: activeSession.evaluations,
      });

      onUpdateSession({
        ...activeSession,
        evaluations: nextEvaluations,
        undoHistory,
      });

      setStatusAnnouncement(
        `${selectedStudent.fullName}: ${points} puan verildi (${newCalc.completedCriteriaCount}/${newCalc.totalCriteriaCount} ölçüt)`
      );

      handleIndividualCompletionState(
        selectedStudent,
        nextEvaluations,
        prevCalc,
        newCalc,
        Boolean(options?.advanceStudentOnComplete)
      );
    },
    [
      activeSession,
      selectedStudent,
      activeRubric,
      onUpdateSession,
      setStatusAnnouncement,
      handleIndividualCompletionState,
    ]
  );

  const setDirectCriterionScore = useCallback(
    (
      criterionId: string,
      directPoints: number | null,
      options?: { advanceStudentOnComplete?: boolean }
    ) => {
      if (!activeSession || !selectedStudent || !activeRubric) return;
      const existing = activeSession.evaluations[selectedStudent.id];
      const { updatedEvaluation, prevCalc, newCalc } =
        applyIndividualCriterionEdit(
          activeRubric,
          existing,
          selectedStudent.id,
          { type: 'direct', criterionId, directPoints },
          new Date().toISOString()
        );
      const nextEvaluations = {
        ...activeSession.evaluations,
        [selectedStudent.id]: updatedEvaluation,
      };
      const undoHistory = recordSessionUndoEntry(activeSession, {
        scope: 'criterion',
        studentId: selectedStudent.id,
        criterionId,
        description: `${selectedStudent.fullName} — hassas tam sayı puanı`,
        previousEvaluations: activeSession.evaluations,
      });

      onUpdateSession({
        ...activeSession,
        evaluations: nextEvaluations,
        undoHistory,
      });

      setStatusAnnouncement(
        `${selectedStudent.fullName}: ${directPoints ?? 'temizlendi'} hassas puan (${newCalc.completedCriteriaCount}/${newCalc.totalCriteriaCount} ölçüt)`
      );

      handleIndividualCompletionState(
        selectedStudent,
        nextEvaluations,
        prevCalc,
        newCalc,
        Boolean(options?.advanceStudentOnComplete)
      );
    },
    [
      activeSession,
      selectedStudent,
      activeRubric,
      onUpdateSession,
      setStatusAnnouncement,
      handleIndividualCompletionState,
    ]
  );

  const clearCriterionScore = useCallback(
    (criterionId: string) => {
      if (!activeSession || !selectedStudent || !activeRubric) return;
      const existing = activeSession.evaluations[selectedStudent.id];
      if (!existing) return;

      const { updatedEvaluation } = applyIndividualCriterionEdit(
        activeRubric,
        existing,
        selectedStudent.id,
        { type: 'clear', criterionId },
        new Date().toISOString()
      );
      const undoHistory = recordSessionUndoEntry(activeSession, {
        scope: 'criterion',
        studentId: selectedStudent.id,
        criterionId,
        description: `${selectedStudent.fullName} — ölçüt puanı temizlendi`,
        previousEvaluations: activeSession.evaluations,
      });

      onUpdateSession({
        ...activeSession,
        evaluations: {
          ...activeSession.evaluations,
          [selectedStudent.id]: updatedEvaluation,
        },
        undoHistory,
      });
    },
    [activeSession, selectedStudent, activeRubric, onUpdateSession]
  );

  const stepDownCriterionInDeductMode = useCallback(
    (criterionId: string) => {
      if (!activeSession || !selectedStudent || !activeRubric) return;
      const criterion = activeRubric.criteria.find((c) => c.id === criterionId);
      if (!criterion) return;
      const currentSheet = getStudentEffectiveSheet(selectedStudent.id);
      const isComplete = getStudentBreakdown(selectedStudent.id).effectiveCalc.isComplete;
      const stepAction = getNextDeductStepAction(
        criterion,
        currentSheet[criterionId],
        isComplete
      );
      if (stepAction.type === 'level') {
        selectCriterionLevel(criterionId, stepAction.points, {
          advanceStudentOnComplete: false,
        });
      } else {
        clearCriterionScore(criterionId);
      }
    },
    [
      activeSession,
      selectedStudent,
      activeRubric,
      getStudentEffectiveSheet,
      getStudentBreakdown,
      selectCriterionLevel,
      clearCriterionScore,
    ]
  );

  const restoreCriterionFullInDeductMode = useCallback(
    (criterionId: string) => {
      if (!activeSession || !selectedStudent || !activeRubric) return;
      const criterion = activeRubric.criteria.find((c) => c.id === criterionId);
      if (!criterion) return;
      const isComplete = getStudentBreakdown(selectedStudent.id).effectiveCalc.isComplete;
      const restoreAction = getRestoreFullAction(criterion, isComplete);
      if (restoreAction.type === 'level') {
        selectCriterionLevel(criterionId, restoreAction.points, {
          advanceStudentOnComplete: false,
        });
      } else {
        clearCriterionScore(criterionId);
      }
    },
    [
      activeSession,
      selectedStudent,
      activeRubric,
      getStudentBreakdown,
      selectCriterionLevel,
      clearCriterionScore,
    ]
  );

  const confirmDeductStudentAndAdvance = useCallback(() => {
    if (!activeSession || !selectedStudent || !activeRubric) return;

    const existing = activeSession.evaluations[selectedStudent.id];
    const breakdown = getStudentEvaluationBreakdown(activeRubric, existing);
    const { individualSheet, groupSheet } = extractStudentScoreSheets(existing);
    const baseSheet =
      breakdown.activeSource === 'group'
        ? mergeIndividualWithGroupSheet(individualSheet, groupSheet)
        : individualSheet;
    const committedSheet = buildDeductDraftSheet(activeRubric, baseSheet);
    const committedCalc = evaluateRubricSheet(activeRubric, committedSheet);
    const committedScore =
      committedCalc.finalScoreOutOf100 ?? committedCalc.provisionalScoreOutOf100;

    const needsCommit =
      !breakdown.effectiveCalc.isComplete ||
      breakdown.activeSource === 'group' ||
      !areScoreSheetsEqualForRubric(activeRubric, baseSheet, committedSheet);

    let nextEvaluations = activeSession.evaluations;
    if (needsCommit) {
      const updatedEvaluation = writeIndividualScoreSheetToEvaluation(
        existing,
        selectedStudent.id,
        committedSheet,
        {
          timestampIso: new Date().toISOString(),
          activeScoreSource: 'individual',
        }
      );
      nextEvaluations = {
        ...activeSession.evaluations,
        [selectedStudent.id]: updatedEvaluation,
      };
      const undoHistory = recordSessionUndoEntry(activeSession, {
        scope: 'student',
        studentId: selectedStudent.id,
        description: `${selectedStudent.fullName} — 100'den Düş onayı (${committedScore} puan)`,
        previousEvaluations: activeSession.evaluations,
      });
      onUpdateSession({
        ...activeSession,
        evaluations: nextEvaluations,
        undoHistory,
      });
    }

    setJustCompletedBanner(null);
    setFastCompletionBanner(null);
    setCompletionNotice(null);

    const nextPending = getNextPendingStudent(
      classStudents,
      nextEvaluations,
      activeRubric,
      selectedStudent.id
    );
    const currentIdx = classStudents.findIndex(
      (s) => s.id === selectedStudent.id
    );
    const sequentialNext =
      currentIdx >= 0 && currentIdx < classStudents.length - 1
        ? classStudents[currentIdx + 1]
        : null;
    const nextTarget = nextPending || sequentialNext;

    if (nextTarget) {
      setSelectedStudentId(nextTarget.id);
      setActiveCriterionIndex(0);
      setStatusAnnouncement(
        `${selectedStudent.fullName} ${committedScore} puan ile onaylandı. Sıradaki öğrenci: ${nextTarget.fullName}`
      );
    } else {
      setStatusAnnouncement(
        `${selectedStudent.fullName} ${committedScore} puan ile onaylandı.`
      );
    }
  }, [
    activeSession,
    selectedStudent,
    activeRubric,
    classStudents,
    onUpdateSession,
    setJustCompletedBanner,
    setFastCompletionBanner,
    setCompletionNotice,
    setSelectedStudentId,
    setActiveCriterionIndex,
    setStatusAnnouncement,
  ]);

  const setStudentCriterionLevel = useCallback(
    (studentId: string, criterionId: string, points: number) => {
      if (!activeSession || !activeRubric) return;
      const existing = activeSession.evaluations[studentId];
      const { updatedEvaluation, prevCalc, newCalc } =
        applyIndividualCriterionEdit(
          activeRubric,
          existing,
          studentId,
          { type: 'level', criterionId, points },
          new Date().toISOString()
        );
      if (!prevCalc.isComplete && newCalc.isComplete) {
        const student = classStudents.find((item) => item.id === studentId);
        if (student) {
          setCompletionNotice({
            studentId,
            studentName: student.fullName,
            advance: true,
          });
        }
      }
      const undoHistory = recordSessionUndoEntry(activeSession, {
        scope: 'criterion',
        studentId,
        criterionId,
        description: `Matris puanlama (${points}P)`,
        previousEvaluations: activeSession.evaluations,
      });
      onUpdateSession({
        ...activeSession,
        evaluations: {
          ...activeSession.evaluations,
          [studentId]: updatedEvaluation,
        },
        undoHistory,
      });
    },
    [
      activeSession,
      activeRubric,
      classStudents,
      onUpdateSession,
      setCompletionNotice,
    ]
  );

  const bulkAssignCriterion = useCallback(
    (criterionId: string, points: number, onlyUnscored: boolean) => {
      if (!activeSession || !activeRubric) return;
      const undoHistory = recordSessionUndoEntry(activeSession, {
        scope: 'session',
        criterionId,
        description: `Toplu ölçüt puanı atama (${points}P)`,
        previousEvaluations: activeSession.evaluations,
      });
      const updatedEvaluations = applyCriterionScoreToStudents(
        activeSession.evaluations,
        classStudents.map((s) => s.id),
        criterionId,
        points,
        new Date().toISOString(),
        onlyUnscored,
        activeRubric
      );
      onUpdateSession({
        ...activeSession,
        evaluations: updatedEvaluations,
        undoHistory,
      });
    },
    [activeSession, activeRubric, classStudents, onUpdateSession]
  );

  const resetStudentScores = useCallback(
    (studentId: string) => {
      if (!activeSession) return;
      const existing = activeSession.evaluations[studentId];
      if (!existing) return;

      const undoHistory = recordSessionUndoEntry(activeSession, {
        scope: 'student',
        studentId,
        description: 'Öğrenci bireysel puanları sıfırlandı',
        previousEvaluations: activeSession.evaluations,
      });

      onUpdateSession({
        ...activeSession,
        evaluations: {
          ...activeSession.evaluations,
          [studentId]: resetEvaluationScoreSheets(
            existing,
            studentId,
            new Date().toISOString()
          ),
        },
        undoHistory,
      });
      setJustCompletedBanner(null);
      setFastCompletionBanner(null);
    },
    [
      activeSession,
      onUpdateSession,
      setJustCompletedBanner,
      setFastCompletionBanner,
    ]
  );

  const distributeScoreToClassroom = useCallback(
    (
      targetScore: number,
      onlyUnscored: boolean,
      targetStudentIds?: string[]
    ) => {
      if (!activeSession || !activeRubric || classStudents.length === 0) return;
      const nowIso = new Date().toISOString();
      const result = distributeTargetScoreToStudents(
        activeRubric,
        classStudents,
        activeSession.evaluations,
        targetScore,
        { onlyUnscored, targetStudentIds, timestampIso: nowIso }
      );
      if (result.appliedStudentIds.length === 0) {
        setStatusAnnouncement('Dağıtım yapılacak uygun öğrenci bulunamadı.');
        return;
      }

      const clsLabel = activeClassroom?.name || 'Sınıf';
      const singleStudent =
        result.appliedStudentIds.length === 1
          ? classStudents.find((s) => s.id === result.appliedStudentIds[0])
          : undefined;
      const undoHistory = recordSessionUndoEntry(activeSession, {
        scope: 'session',
        description: singleStudent
          ? `${clsLabel} — ${singleStudent.fullName} için ${result.targetScoreOutOf100} puan karışık dağıtıldı`
          : `${clsLabel} — ${result.appliedStudentIds.length} öğrenciye ${result.targetScoreOutOf100} puan karışık dağıtıldı`,
        previousEvaluations: activeSession.evaluations,
      });

      onUpdateSession({
        ...activeSession,
        evaluations: result.updatedEvaluations,
        undoHistory,
      });

      setJustCompletedBanner(null);
      setFastCompletionBanner(null);
      setCompletionNotice(null);

      const message = singleStudent
        ? `${singleStudent.fullName.split(/\s+/).slice(0, 2).join(' ')} ${result.targetScoreOutOf100}P`
        : `${result.appliedStudentIds.length} kişi ${result.targetScoreOutOf100}P`;
      setDistributeFeedback(message);
      setStatusAnnouncement(message);
    },
    [
      activeSession,
      activeRubric,
      classStudents,
      activeClassroom,
      onUpdateSession,
      setJustCompletedBanner,
      setFastCompletionBanner,
      setCompletionNotice,
      setDistributeFeedback,
      setStatusAnnouncement,
    ]
  );

  const switchActiveScoreSource = useCallback(
    (studentId: string, source: 'individual' | 'group') => {
      if (!activeSession) return;
      const existing = activeSession.evaluations[studentId];
      if (!existing) return;
      onUpdateSession({
        ...activeSession,
        evaluations: {
          ...activeSession.evaluations,
          [studentId]: { ...existing, activeScoreSource: source },
        },
      });
    },
    [activeSession, onUpdateSession]
  );

  const updateSelectedStudentNote = useCallback(
    (note: string) => {
      if (!activeSession || !selectedStudent) return;
      const existing = activeSession.evaluations[selectedStudent.id];
      const cleanNote = sanitizeObservationText(note, MAX_NOTE_LENGTH);
      onUpdateSession({
        ...activeSession,
        evaluations: {
          ...activeSession.evaluations,
          [selectedStudent.id]: {
            ...existing,
            studentId: selectedStudent.id,
            criterionScores: existing?.criterionScores || {},
            note: cleanNote,
            tags: existing?.tags || [],
            updatedAt: new Date().toISOString(),
          },
        },
      });
    },
    [activeSession, selectedStudent, onUpdateSession]
  );

  const toggleSelectedStudentTag = useCallback(
    (tag: string) => {
      if (!activeSession || !selectedStudent) return;
      const existing = activeSession.evaluations[selectedStudent.id];
      const currentTags = (existing?.tags || []).map((t) =>
        t === 'Yaratıcı Çözüm' ? 'Çözüm Odaklı' : t
      );
      const nextTags = currentTags.includes(tag)
        ? currentTags.filter((t) => t !== tag)
        : [...currentTags, tag];
      onUpdateSession({
        ...activeSession,
        evaluations: {
          ...activeSession.evaluations,
          [selectedStudent.id]: {
            ...existing,
            studentId: selectedStudent.id,
            criterionScores: existing?.criterionScores || {},
            note: existing?.note || '',
            tags: nextTags,
            updatedAt: new Date().toISOString(),
          },
        },
      });
    },
    [activeSession, selectedStudent, onUpdateSession]
  );

  const saveQuickObservationNote = useCallback(
    (studentId: string, note: string, tags: string[]) => {
      if (!activeSession) return;
      const targetStu =
        classStudents.find((s) => s.id === studentId) ||
        students.find((s) => s.id === studentId);
      const nextSession = upsertStudentQuickObservation(
        activeSession,
        studentId,
        {
          note,
          tags,
          studentName: targetStu?.fullName,
          timestampIso: new Date().toISOString(),
        }
      );
      onUpdateSession(nextSession);
      if (targetStu) {
        setStatusAnnouncement(
          `${targetStu.fullName} için hızlı gözlem notu kaydedildi.`
        );
      }
    },
    [
      activeSession,
      classStudents,
      students,
      onUpdateSession,
      setStatusAnnouncement,
    ]
  );

  // --- Group Scoring & Management Actions ---

  const addGroup = useCallback(
    (newGroup: StudentGroup) => {
      if (!activeSession) return;
      const nowIso = new Date().toISOString();
      const groupWithClass: StudentGroup = {
        ...newGroup,
        classId: newGroup.classId || activeClassroomId || activeSession.classId,
      };
      const nextGroups = [...activeSession.groups, groupWithClass];
      const nextEvaluations = reconcileGroupEvaluationsWithMemberships(
        activeSession.evaluations,
        nextGroups,
        nowIso
      );
      onUpdateSession({
        ...activeSession,
        groups: nextGroups,
        evaluations: nextEvaluations,
      });
    },
    [activeSession, activeClassroomId, onUpdateSession]
  );

  const replaceAllGroups = useCallback(
    (groupsForActiveClassroom: StudentGroup[]) => {
      if (!activeSession) return;
      const nowIso = new Date().toISOString();
      const undoHistory = recordSessionUndoEntry(activeSession, {
        scope: 'group',
        description: `Dengeli rastgele gruplar oluşturuldu (${activeClassroom?.name || activeClassroomId})`,
        previousEvaluations: activeSession.evaluations,
        previousGroups: activeSession.groups,
      });
      const mergedSessionGroups = replaceClassroomGroupsInSession(
        activeSession.groups,
        groupsForActiveClassroom,
        students,
        activeClassroomId || activeSession.classId,
        activeSession.classId
      );
      const nextEvaluations = reconcileGroupEvaluationsWithMemberships(
        activeSession.evaluations,
        mergedSessionGroups,
        nowIso
      );
      onUpdateSession({
        ...activeSession,
        groups: mergedSessionGroups,
        evaluations: nextEvaluations,
        undoHistory,
      });
    },
    [
      activeSession,
      activeClassroom,
      activeClassroomId,
      students,
      onUpdateSession,
    ]
  );

  const deleteGroup = useCallback(
    (groupId: string) => {
      if (!activeSession) return;
      onUpdateSession(
        deleteGroupAndReconcile(activeSession, groupId, new Date().toISOString())
      );
    },
    [activeSession, onUpdateSession]
  );

  const toggleGroupMember = useCallback(
    (groupId: string, studentId: string) => {
      if (!activeSession || !activeRubric) return;
      onUpdateSession(
        toggleGroupMemberAndReconcile(
          activeSession,
          groupId,
          studentId,
          new Date().toISOString(),
          activeRubric,
          students
        )
      );
    },
    [activeSession, activeRubric, students, onUpdateSession]
  );

  const applyGroupSheetMutation = useCallback(
    (
      groupId: string,
      updater: (sheet: CriterionScoreSheet) => CriterionScoreSheet,
      undoDescription: string,
      criterionId?: string,
      showAutoTransferToast = true
    ) => {
      if (!activeSession || !activeRubric) return;
      const targetGroup = activeSession.groups.find((g) => g.id === groupId);
      const result = evaluateGroupAndTransferToMembers(
        activeSession,
        groupId,
        (g) => writeScoreSheetToGroup(g, updater(readGroupScoreSheet(g))),
        {
          rubric: activeRubric,
          autoTransferToMembers: autoTransferGroupScores,
          criterionId,
          undoDescription,
        }
      );
      onUpdateSession(result.updatedSession);
      if (
        showAutoTransferToast &&
        result.transferredToMembers &&
        !result.wasCompleteBefore
      ) {
        setGroupAppliedFeedback(
          `${targetGroup?.name || 'Grup'} → ${result.transferredMemberCount}`
        );
        window.setTimeout(() => setGroupAppliedFeedback(null), 4000);
      }
    },
    [
      activeSession,
      activeRubric,
      autoTransferGroupScores,
      onUpdateSession,
      setGroupAppliedFeedback,
    ]
  );

  const selectGroupCriterionLevel = useCallback(
    (criterionId: string, points: number) => {
      const targetGroup = activeSession?.groups.find(
        (g) => g.id === selectedGroupId
      );
      applyGroupSheetMutation(
        selectedGroupId,
        (sheet) =>
          applyScoreSheetEdit(sheet, { type: 'level', criterionId, points }),
        `${targetGroup?.name || 'Grup'} — ölçüt puanı (${points}P)`,
        criterionId,
        true
      );
    },
    [activeSession, selectedGroupId, applyGroupSheetMutation]
  );

  const setGroupDirectCriterionScore = useCallback(
    (criterionId: string, directPoints: number | null) => {
      const targetGroup = activeSession?.groups.find(
        (g) => g.id === selectedGroupId
      );
      applyGroupSheetMutation(
        selectedGroupId,
        (sheet) =>
          applyScoreSheetEdit(sheet, {
            type: 'direct',
            criterionId,
            directPoints,
          }),
        `${targetGroup?.name || 'Grup'} — hassas tam sayı puanı`,
        criterionId,
        true
      );
    },
    [activeSession, selectedGroupId, applyGroupSheetMutation]
  );

  const clearGroupCriterionScore = useCallback(
    (criterionId: string) => {
      const targetGroup = activeSession?.groups.find(
        (g) => g.id === selectedGroupId
      );
      applyGroupSheetMutation(
        selectedGroupId,
        (sheet) => applyScoreSheetEdit(sheet, { type: 'clear', criterionId }),
        `${targetGroup?.name || 'Grup'} — ölçüt puanı temizlendi`,
        criterionId,
        false
      );
    },
    [activeSession, selectedGroupId, applyGroupSheetMutation]
  );

  const resetGroupScores = useCallback(
    (groupId: string) => {
      const targetGroup = activeSession?.groups.find((g) => g.id === groupId);
      applyGroupSheetMutation(
        groupId,
        () => ({}),
        `${targetGroup?.name || 'Grup'} puanları sıfırlandı`,
        undefined,
        false
      );
    },
    [activeSession, applyGroupSheetMutation]
  );

  const updateGroupNote = useCallback(
    (note: string) => {
      if (!activeSession || !activeRubric) return;
      const result = evaluateGroupAndTransferToMembers(
        activeSession,
        selectedGroupId,
        (g) => ({ ...g, groupNote: note }),
        {
          rubric: activeRubric,
          autoTransferToMembers: autoTransferGroupScores,
        }
      );
      onUpdateSession(result.updatedSession);
    },
    [
      activeSession,
      activeRubric,
      selectedGroupId,
      autoTransferGroupScores,
      onUpdateSession,
    ]
  );

  const applyGroupScoresToMembersAction = useCallback(
    (group: StudentGroup, options?: { advanceToNextGroup?: boolean }) => {
      if (!activeSession || !activeRubric) return;
      const eligibility = canApplyGroupScoresToMembers(group, activeRubric);
      if (!eligibility.allowed) {
        setStatusAnnouncement(
          eligibility.reason || 'Eksik grup değerlendirmesi üyelere uygulanamaz.'
        );
        return;
      }

      const nowIso = new Date().toISOString();
      const undoHistory = recordSessionUndoEntry(activeSession, {
        scope: 'group',
        groupId: group.id,
        description: `${group.name} değerlendirmesi gruptaki öğrencilere aktarıldı`,
        previousEvaluations: activeSession.evaluations,
        previousGroups: activeSession.groups,
      });
      const updatedEvaluations = applyGroupScoresToMembers(
        activeSession.evaluations,
        group,
        nowIso,
        activeRubric
      );
      const updatedGroups = activeSession.groups.map((g) =>
        g.id === group.id ? { ...g, lastAppliedAt: nowIso } : g
      );
      onUpdateSession({
        ...activeSession,
        evaluations: updatedEvaluations,
        groups: updatedGroups,
        undoHistory,
      });

      const grpCalc = evaluateGroupScoreSheet(activeRubric, group);

      if (options?.advanceToNextGroup) {
        const updatedClassGroups = getSessionGroupsForClassroom(
          updatedGroups,
          students,
          activeClassroomId || activeSession.classId,
          activeSession.classId
        );
        const nextPendingGrp = getNextPendingGroup(
          updatedClassGroups,
          updatedEvaluations,
          activeRubric,
          group.id
        );
        setLastAppliedGroupBanner({
          previousGroupId: group.id,
          previousGroupName: group.name,
          appliedScoreOutOf100: grpCalc.finalScoreOutOf100,
          memberCount: group.studentIds.length,
          nextGroupName: nextPendingGrp?.name || null,
        });
        if (nextPendingGrp) {
          setSelectedGroupId(nextPendingGrp.id);
        }
      } else {
        setGroupAppliedFeedback(
          `${group.name} · ${grpCalc.finalScoreOutOf100 ?? 0} → ${group.studentIds.length}`
        );
        window.setTimeout(() => setGroupAppliedFeedback(null), 4000);
      }
    },
    [
      activeSession,
      activeRubric,
      students,
      activeClassroomId,
      onUpdateSession,
      setStatusAnnouncement,
      setLastAppliedGroupBanner,
      setSelectedGroupId,
      setGroupAppliedFeedback,
    ]
  );

  const transferAllCompletedGroups = useCallback(() => {
    if (!activeSession || !activeRubric) return;
    const res = transferAllCompletedGroupsToMembers(
      activeSession,
      activeRubric,
      new Date().toISOString(),
      activeClassroomId || activeSession.classId,
      students
    );
    if (res.transferredGroupCount > 0) {
      onUpdateSession(res.updatedSession);
      setGroupAppliedFeedback(
        `${res.transferredGroupCount} → ${res.transferredStudentCount}`
      );
      window.setTimeout(() => setGroupAppliedFeedback(null), 4000);
    }
  }, [
    activeSession,
    activeRubric,
    activeClassroomId,
    students,
    onUpdateSession,
    setGroupAppliedFeedback,
  ]);

  const inspectStudentInIndividualMode = useCallback(
    (studentId: string) => {
      if (!activeSession) return;
      const stu = students.find((s) => s.id === studentId);
      if (stu?.classId) {
        setSelectedSessionClassId(stu.classId);
      }
      setSelectedStudentId(studentId);
      onUpdateSession({ ...activeSession, mode: 'individual' });
    },
    [
      activeSession,
      students,
      setSelectedSessionClassId,
      setSelectedStudentId,
      onUpdateSession,
    ]
  );

  const undoLastSessionAction = useCallback(() => {
    if (
      !activeSession ||
      !Array.isArray(activeSession.undoHistory) ||
      activeSession.undoHistory.length === 0
    ) {
      return;
    }
    const [latest, ...remainingHistory] = activeSession.undoHistory;
    onUpdateSession({
      ...activeSession,
      evaluations: latest.previousEvaluations,
      groups: latest.previousGroups ?? activeSession.groups,
      rubricId: latest.previousRubricId ?? activeSession.rubricId,
      rubricSnapshot:
        latest.previousRubricSnapshot ?? activeSession.rubricSnapshot,
      undoHistory: remainingHistory,
    });
    setDistributeFeedback(null);
    setJustCompletedBanner(null);
    setFastCompletionBanner(null);
    setCompletionNotice(null);
    setStatusAnnouncement(`Geri alındı: ${latest.description}`);
  }, [
    activeSession,
    onUpdateSession,
    setDistributeFeedback,
    setJustCompletedBanner,
    setFastCompletionBanner,
    setCompletionNotice,
    setStatusAnnouncement,
  ]);

  return {
    selectCriterionLevel,
    setDirectCriterionScore,
    clearCriterionScore,
    stepDownCriterionInDeductMode,
    restoreCriterionFullInDeductMode,
    confirmDeductStudentAndAdvance,
    setStudentCriterionLevel,
    bulkAssignCriterion,
    resetStudentScores,
    distributeScoreToClassroom,
    switchActiveScoreSource,
    updateSelectedStudentNote,
    toggleSelectedStudentTag,
    saveQuickObservationNote,
    addGroup,
    replaceAllGroups,
    deleteGroup,
    toggleGroupMember,
    selectGroupCriterionLevel,
    setGroupDirectCriterionScore,
    clearGroupCriterionScore,
    resetGroupScores,
    updateGroupNote,
    applyGroupScoresToMembers: applyGroupScoresToMembersAction,
    transferAllCompletedGroups,
    inspectStudentInIndividualMode,
    undoLastSessionAction,
  };
}
