import { useCallback } from 'react';
import type {
  EvaluationController,
  EvaluationWorkspaceProps,
} from './evaluationControllerTypes.ts';
import { useEvaluationSelection } from './useEvaluationSelection.ts';
import { useEvaluationFocusFlow } from './useEvaluationFocusFlow.ts';
import { useEvaluationModals } from './useEvaluationModals.ts';
import { useEvaluationScoringActions } from './useEvaluationScoringActions.ts';

export type {
  EvaluationWorkspaceProps,
  PendingRubricChangeState,
  FastCompletionBannerState,
  JustCompletedBannerState,
  LastAppliedGroupBannerState,
  CompletionNoticeState,
  CriterionDisplayValues,
  EvaluationController,
} from './evaluationControllerTypes.ts';

export function useEvaluationController(
  props: EvaluationWorkspaceProps
): EvaluationController {
  const {
    classrooms,
    students,
    rubrics,
    sessions,
    activeSessionId,
    selectedGradeLevel = '',
    selectedSubject = '',
    onSelectSession,
    onUpdateSession,
    onCreateSession,
    onDeleteSession,
    onArchiveSession,
  } = props;

  const selection = useEvaluationSelection({
    classrooms,
    students,
    rubrics,
    sessions,
    activeSessionId,
    selectedGradeLevel,
    selectedSubject,
  });

  const focusFlow = useEvaluationFocusFlow({
    activeRubric: selection.activeRubric,
    isDualRubric: selection.isDualRubric,
  });

  const modals = useEvaluationModals({
    classrooms,
    students,
    rubrics,
    rubricsById: selection.rubricsById,
    activeSession: selection.activeSession,
    activeSessionId,
    activeRubric: selection.activeRubric,
    activeClassroomId: selection.activeClassroomId,
    activeClassroom: selection.activeClassroom,
    sessionClassIds: selection.sessionClassIds,
    classStudents: selection.classStudents,
    selectedStudentId: selection.selectedStudentId,
    setSelectedStudentId: selection.setSelectedStudentId,
    setSelectedSessionClassId: selection.setSelectedSessionClassId,
    setActiveCriterionIndex: focusFlow.setActiveCriterionIndex,
    onSelectSession,
    onUpdateSession,
    onCreateSession,
    onDeleteSession,
    onArchiveSession,
  });

  const scoring = useEvaluationScoringActions({
    activeSession: selection.activeSession,
    activeRubric: selection.activeRubric,
    activeClassroom: selection.activeClassroom,
    activeClassroomId: selection.activeClassroomId,
    students,
    classStudents: selection.classStudents,
    selectedStudent: selection.selectedStudent,
    selectedGroupId: selection.selectedGroupId,
    autoTransferGroupScores: focusFlow.autoTransferGroupScores,
    onUpdateSession,
    setSelectedSessionClassId: selection.setSelectedSessionClassId,
    setSelectedStudentId: selection.setSelectedStudentId,
    setSelectedGroupId: selection.setSelectedGroupId,
    setActiveCriterionIndex: focusFlow.setActiveCriterionIndex,
    setStatusAnnouncement: modals.setStatusAnnouncement,
    setDistributeFeedback: modals.setDistributeFeedback,
    setGroupAppliedFeedback: modals.setGroupAppliedFeedback,
    setJustCompletedBanner: modals.setJustCompletedBanner,
    setFastCompletionBanner: modals.setFastCompletionBanner,
    setCompletionNotice: modals.setCompletionNotice,
    setLastAppliedGroupBanner: modals.setLastAppliedGroupBanner,
    getStudentEffectiveSheet: selection.getStudentEffectiveSheet,
    getStudentBreakdown: selection.getStudentBreakdown,
    handleIndividualCompletionState: modals.handleIndividualCompletionState,
  });

  const selectSessionClassroom = useCallback(
    (classId: string) => {
      selection.setSelectedSessionClassId(classId);
      modals.setJustCompletedBanner(null);
      modals.setFastCompletionBanner(null);
      modals.setLastAppliedGroupBanner(null);
    },
    [
      selection.setSelectedSessionClassId,
      modals.setJustCompletedBanner,
      modals.setFastCompletionBanner,
      modals.setLastAppliedGroupBanner,
    ]
  );

  const selectCell = useCallback(
    (studentId: string, criterionIndex: number) => {
      selection.setSelectedStudentId(studentId);
      focusFlow.setActiveCriterionIndex(criterionIndex);
    },
    [selection.setSelectedStudentId, focusFlow.setActiveCriterionIndex]
  );

  const setSessionMode = useCallback(
    (mode: 'individual' | 'group' | 'grid') => {
      if (!selection.activeSession) return;
      onUpdateSession({ ...selection.activeSession, mode });
    },
    [selection.activeSession, onUpdateSession]
  );

  const openMatrixView = useCallback(() => {
    focusFlow.setFastFlowSubMode('matrix');
    if (selection.activeSession && selection.activeSession.mode !== 'grid') {
      onUpdateSession({ ...selection.activeSession, mode: 'grid' });
    }
  }, [focusFlow.setFastFlowSubMode, selection.activeSession, onUpdateSession]);

  const exitFastMode = useCallback(() => {
    if (!selection.activeSession) return;
    onUpdateSession({ ...selection.activeSession, mode: 'individual' });
  }, [selection.activeSession, onUpdateSession]);

  return {
    classrooms,
    students,
    rubrics,
    sessions,
    rubricsById: selection.rubricsById,
    activeSession: selection.activeSession,
    activeRubric: selection.activeRubric,
    isDualRubric: selection.isDualRubric,
    sessionClassIds: selection.sessionClassIds,
    sessionClassrooms: selection.sessionClassrooms,
    sessionClassNames: selection.sessionClassNames,
    activeClassroomId: selection.activeClassroomId,
    activeClassroom: selection.activeClassroom,
    classStudents: selection.classStudents,
    classGroups: selection.classGroups,
    selectedStudentId: selection.selectedStudent?.id || '',
    selectedStudent: selection.selectedStudent,
    selectedGroupId: selection.selectedGroup?.id || '',
    selectedGroup: selection.selectedGroup,

    showArchivedSessions: selection.showArchivedSessions,
    setShowArchivedSessions: selection.setShowArchivedSessions,
    archivedSessionsCount: selection.archivedSessionsCount,
    visibleSessions: selection.visibleSessions,
    availableSessionRubrics: selection.availableSessionRubrics,
    availableNewSessionRubrics: modals.availableNewSessionRubrics,
    previewServiceRubrics: selection.previewServiceRubrics,
    studentFilter: selection.studentFilter,
    setStudentFilter: selection.setStudentFilter,
    filteredStudents: selection.filteredStudents,
    progressStats: selection.progressStats,
    pendingStudentsCount: selection.pendingStudentsCount,
    canUndoSession: selection.canUndoSession,

    cardViewMode: focusFlow.cardViewMode,
    setCardViewMode: focusFlow.setCardViewMode,
    activeCriterionIndex: focusFlow.activeCriterionIndex,
    setActiveCriterionIndex: focusFlow.setActiveCriterionIndex,
    autoAdvanceStudent: focusFlow.autoAdvanceStudent,
    toggleAutoAdvanceStudent: focusFlow.toggleAutoAdvanceStudent,
    precisionScoringMode: focusFlow.precisionScoringMode,
    togglePrecisionScoringMode: focusFlow.togglePrecisionScoringMode,
    scoringEntryMode: focusFlow.scoringEntryMode,
    setScoringEntryMode: focusFlow.setScoringEntryMode,
    fastFlowSubMode: focusFlow.fastFlowSubMode,
    setFastFlowSubMode: focusFlow.setFastFlowSubMode,
    autoTransferGroupScores: focusFlow.autoTransferGroupScores,
    toggleAutoTransferGroupScores: focusFlow.toggleAutoTransferGroupScores,
    focusModeEnabled: focusFlow.focusModeEnabled,
    setFocusModeEnabled: focusFlow.setFocusModeEnabled,
    focusDisplayMode: focusFlow.focusDisplayMode,
    setFocusDisplayMode: focusFlow.setFocusDisplayMode,
    focusedCriterionIndex: focusFlow.focusedCriterionIndex,
    setFocusedCriterionIndex: focusFlow.setFocusedCriterionIndex,
    toggleFocusModeForSheet: focusFlow.toggleFocusModeForSheet,
    syncFocusToFirstUnscored: focusFlow.syncFocusToFirstUnscored,
    getFocusStepSummaryForSheet: focusFlow.getFocusStepSummaryForSheet,
    advanceFocusAfterEdit: focusFlow.advanceFocusAfterEdit,

    showNewSessionModal: modals.showNewSessionModal,
    setShowNewSessionModal: modals.setShowNewSessionModal,
    showDeleteConfirmModal: modals.showDeleteConfirmModal,
    setShowDeleteConfirmModal: modals.setShowDeleteConfirmModal,
    newSessionTitle: modals.newSessionTitle,
    setNewSessionTitle: modals.setNewSessionTitle,
    newSessionClassIds: modals.newSessionClassIds,
    toggleNewSessionClassId: modals.toggleNewSessionClassId,
    newSessionRubricId: modals.newSessionRubricId,
    setNewSessionRubricId: modals.setNewSessionRubricId,
    pendingRubricChange: modals.pendingRubricChange,
    dismissPendingRubricChange: modals.dismissPendingRubricChange,
    statusAnnouncement: modals.statusAnnouncement,
    pdfExportError: modals.pdfExportError,
    dismissPdfExportError: modals.dismissPdfExportError,
    quickNoteModalStudentId: modals.quickNoteModalStudentId,
    quickNoteModalStudent: modals.quickNoteModalStudent,
    openQuickNoteModal: modals.openQuickNoteModal,
    closeQuickNoteModal: modals.closeQuickNoteModal,
    completionNotice: modals.completionNotice,
    fastCompletionBanner: modals.fastCompletionBanner,
    dismissFastCompletionBanner: modals.dismissFastCompletionBanner,
    justCompletedBanner: modals.justCompletedBanner,
    dismissJustCompletedBanner: modals.dismissJustCompletedBanner,
    distributeFeedback: modals.distributeFeedback,
    dismissDistributeFeedback: modals.dismissDistributeFeedback,
    groupAppliedFeedback: modals.groupAppliedFeedback,
    lastAppliedGroupBanner: modals.lastAppliedGroupBanner,
    dismissLastAppliedGroupBanner: modals.dismissLastAppliedGroupBanner,

    getStudentBreakdown: selection.getStudentBreakdown,
    getStudentEffectiveSheet: selection.getStudentEffectiveSheet,
    getStudentGroupSheet: selection.getStudentGroupSheet,
    getGroupSheet: selection.getGroupSheet,
    getGroupLifecycle: selection.getGroupLifecycle,
    getGroupEvaluationCalc: selection.getGroupEvaluationCalc,
    getLowScoreReminder: selection.getLowScoreReminder,
    getCriterionValuesFromSheet: selection.getCriterionValuesFromSheet,
    getReflectedGroupEarnedPoints: selection.getReflectedGroupEarnedPoints,

    selectSession: onSelectSession,
    selectSessionClassroom,
    selectStudent: selection.setSelectedStudentId,
    selectGroup: selection.setSelectedGroupId,
    selectCell,
    setSessionMode,
    openMatrixView,
    exitFastMode,

    selectCriterionLevel: scoring.selectCriterionLevel,
    setDirectCriterionScore: scoring.setDirectCriterionScore,
    clearCriterionScore: scoring.clearCriterionScore,
    stepDownCriterionInDeductMode: scoring.stepDownCriterionInDeductMode,
    restoreCriterionFullInDeductMode: scoring.restoreCriterionFullInDeductMode,
    confirmDeductStudentAndAdvance: scoring.confirmDeductStudentAndAdvance,
    setStudentCriterionLevel: scoring.setStudentCriterionLevel,
    bulkAssignCriterion: scoring.bulkAssignCriterion,
    resetStudentScores: scoring.resetStudentScores,
    distributeScoreToClassroom: scoring.distributeScoreToClassroom,
    switchActiveScoreSource: scoring.switchActiveScoreSource,
    updateSelectedStudentNote: scoring.updateSelectedStudentNote,
    toggleSelectedStudentTag: scoring.toggleSelectedStudentTag,
    saveQuickObservationNote: scoring.saveQuickObservationNote,

    addGroup: scoring.addGroup,
    replaceAllGroups: scoring.replaceAllGroups,
    deleteGroup: scoring.deleteGroup,
    toggleGroupMember: scoring.toggleGroupMember,
    selectGroupCriterionLevel: scoring.selectGroupCriterionLevel,
    setGroupDirectCriterionScore: scoring.setGroupDirectCriterionScore,
    clearGroupCriterionScore: scoring.clearGroupCriterionScore,
    resetGroupScores: scoring.resetGroupScores,
    updateGroupNote: scoring.updateGroupNote,
    applyGroupScoresToMembers: scoring.applyGroupScoresToMembers,
    transferAllCompletedGroups: scoring.transferAllCompletedGroups,
    inspectStudentInIndividualMode: scoring.inspectStudentInIndividualMode,

    undoLastSessionAction: scoring.undoLastSessionAction,
    toggleSessionStatus: modals.toggleSessionStatus,
    setSessionArchived: modals.setSessionArchived,
    deleteActiveSession: modals.deleteActiveSession,
    changeSessionRubric: modals.changeSessionRubric,
    createNewSessionWithRubric: modals.createNewSessionWithRubric,
    confirmResetAndChangeRubric: modals.confirmResetAndChangeRubric,
    createNewSessionSubmit: modals.createNewSessionSubmit,
    exportCsv: modals.exportCsv,
    exportPdf: modals.exportPdf,
  };
}
