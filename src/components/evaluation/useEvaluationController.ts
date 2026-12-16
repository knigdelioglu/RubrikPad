import React, { useState, useMemo, useEffect, useCallback, useRef } from 'react';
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
  applyScoreSheetEdit,
  areScoreSheetsEqualForRubric,
  buildDeductDraftSheet,
  evaluateCriterionEntry,
  evaluateGroupScoreSheet,
  evaluateRubricSheet,
  extractStudentScoreSheets,
  getLegacyCriterionValuesFromSheet,
  getNextDeductStepAction,
  getRestoreFullAction,
  isCompositeScoringRubric,
  mergeIndividualWithGroupSheet,
  readGroupScoreSheet,
  readIndividualScoreSheet,
  readMemberGroupScoreSheet,
  resetEvaluationScoreSheets,
  writeIndividualScoreSheetToEvaluation,
  writeScoreSheetToGroup,
} from '../../scoring/index.ts';
import {
  loadScoringEntryMode,
  saveScoringEntryMode,
  type ScoringEntryMode,
} from '../../storage/index.ts';
import {
  applyCriterionScoreToStudents,
  applyGroupScoresToMembers,
  applyIndividualCriterionEdit,
  canApplyGroupScoresToMembers,
  changeSessionRubricSafely,
  createInitialSessionGroups,
  createUniqueEntityId,
  deleteGroupAndReconcile,
  distributeTargetScoreToStudents,
  evaluateGroupAndTransferToMembers,
  freezeRubricSnapshot,
  generateSessionCsv,
  getEffectiveSessionRubric,
  getFocusModeStepSummary,
  getGroupLifecycleStatus,
  getNextFocusedCriterionIndexAfterScore,
  getNextPendingGroup,
  getNextPendingStudent,
  getSessionClassIds,
  getSessionGroupsForClassroom,
  getSessionProgressStats,
  getSessionStudentsForClassroom,
  getStudentConsecutiveLowScoreReminder,
  getStudentEvaluationBreakdown,
  MAX_NOTE_LENGTH,
  MAX_SESSION_TITLE_LENGTH,
  reconcileGroupEvaluationsWithMemberships,
  recordSessionUndoEntry,
  replaceClassroomGroupsInSession,
  resolveActiveSessionClassId,
  resolveFocusedCriterionIndex,
  sanitizeExportFilename,
  sanitizeObservationText,
  shouldTriggerAutoAdvance,
  toggleGroupMemberAndReconcile,
  transferAllCompletedGroupsToMembers,
  upsertStudentQuickObservation,
  type ConsecutiveLowScoreReminder,
  type CriterionFocusDisplayMode,
  type GroupLifecycleStatus,
} from '../../domain/index.ts';
import type { DualReportMode } from '../../utils/pdfGenerator.ts';
import {
  getRubricsForClassrooms,
  getRubricsByGradeAndSubject,
} from '../../utils/rubricService.ts';
import type { RubricCardViewMode } from './RubricCriterionCard.tsx';

type FocusModeStepSummary = ReturnType<typeof getFocusModeStepSummary>;
type SessionProgressStats = ReturnType<typeof getSessionProgressStats>;
type StudentEvaluationBreakdown = ReturnType<typeof getStudentEvaluationBreakdown>;
type WeightedScoreCalculation = StudentEvaluationBreakdown['effectiveCalc'];

export interface EvaluationWorkspaceProps {
  classrooms: Classroom[];
  students: Student[];
  rubrics: Rubric[];
  sessions: EvaluationSession[];
  activeSessionId: string;
  selectedGradeLevel?: string;
  selectedSubject?: string;
  onChangeGradeLevel?: (grade: string) => void;
  onChangeSubject?: (subject: string) => void;
  onSelectSession: (id: string) => void;
  onUpdateSession: (updatedSession: EvaluationSession) => void;
  onCreateSession: (newSession: EvaluationSession) => void;
  onDeleteSession?: (sessionId: string) => void;
  onArchiveSession?: (sessionId: string, archived: boolean) => void;
  onNavigateTab?: (
    tab: 'evaluate' | 'classes' | 'rubrics' | 'reports' | 'settings'
  ) => void;
  swipeGradingEnabled?: boolean;
  onUpdateSwipeGradingEnabled?: (enabled: boolean) => void;
}

export interface PendingRubricChangeState {
  targetRubric: Rubric;
  evaluatedStudentCount: number;
  evaluatedGroupCount: number;
  reason: string;
}

export interface FastCompletionBannerState {
  completedStudentId?: string;
  completedStudentName: string;
  scoreOutOf100: number;
  nextStudentId: string | null;
  nextStudentName: string | null;
}

export interface JustCompletedBannerState {
  completedStudentId: string;
  completedStudentName: string;
  scoreOutOf100: number;
  performanceLabel: string;
  nextStudentId: string | null;
  nextStudentName: string | null;
  autoAdvanced?: boolean;
}

export interface LastAppliedGroupBannerState {
  previousGroupId: string;
  previousGroupName: string;
  appliedScoreOutOf100: number | null;
  memberCount: number;
  nextGroupName: string | null;
}

export interface CompletionNoticeState {
  studentId: string;
  studentName: string;
  advance: boolean;
}

export interface CriterionDisplayValues {
  selectedPoints?: number;
  directPoints?: number;
  hasScore: boolean;
}

export interface EvaluationController {
  // Core domain entities
  classrooms: Classroom[];
  students: Student[];
  rubrics: Rubric[];
  sessions: EvaluationSession[];
  rubricsById: Record<string, Rubric>;
  activeSession: EvaluationSession | undefined;
  activeRubric: Rubric | null;
  isDualRubric: boolean;
  sessionClassIds: string[];
  sessionClassrooms: Classroom[];
  sessionClassNames: string;
  activeClassroomId: string;
  activeClassroom: Classroom | undefined;
  classStudents: Student[];
  classGroups: StudentGroup[];
  selectedStudentId: string;
  selectedStudent: Student | undefined;
  selectedGroupId: string;
  selectedGroup: StudentGroup | undefined;

  // Session listing & filtering
  showArchivedSessions: boolean;
  setShowArchivedSessions: React.Dispatch<React.SetStateAction<boolean>>;
  archivedSessionsCount: number;
  visibleSessions: EvaluationSession[];
  availableSessionRubrics: Rubric[];
  availableNewSessionRubrics: Rubric[];
  previewServiceRubrics: Rubric[];
  studentFilter: 'all' | 'pending' | 'completed';
  setStudentFilter: (filter: 'all' | 'pending' | 'completed') => void;
  filteredStudents: Student[];
  progressStats: SessionProgressStats;
  pendingStudentsCount: number;
  canUndoSession: boolean;

  // View modes & focus state
  cardViewMode: RubricCardViewMode;
  setCardViewMode: (mode: RubricCardViewMode) => void;
  activeCriterionIndex: number;
  setActiveCriterionIndex: (idx: number) => void;
  autoAdvanceStudent: boolean;
  toggleAutoAdvanceStudent: () => void;
  precisionScoringMode: boolean;
  togglePrecisionScoringMode: () => void;
  scoringEntryMode: ScoringEntryMode;
  setScoringEntryMode: (mode: ScoringEntryMode) => void;
  fastFlowSubMode: 'serial' | 'matrix';
  setFastFlowSubMode: (mode: 'serial' | 'matrix') => void;
  autoTransferGroupScores: boolean;
  toggleAutoTransferGroupScores: () => void;
  focusModeEnabled: boolean;
  setFocusModeEnabled: (enabled: boolean) => void;
  focusDisplayMode: CriterionFocusDisplayMode;
  setFocusDisplayMode: (mode: CriterionFocusDisplayMode) => void;
  focusedCriterionIndex: number;
  setFocusedCriterionIndex: (idx: number) => void;
  toggleFocusModeForSheet: (sheet: CriterionScoreSheet) => void;
  syncFocusToFirstUnscored: (sheet: CriterionScoreSheet) => void;
  getFocusStepSummaryForSheet: (sheet: CriterionScoreSheet) => FocusModeStepSummary;
  advanceFocusAfterEdit: (
    currentSheet: CriterionScoreSheet,
    criterionIndex: number,
    criterionId: string,
    edit: { type: 'level'; points: number } | { type: 'direct'; directPoints: number | null }
  ) => void;

  // Modals & banners state
  showNewSessionModal: boolean;
  setShowNewSessionModal: (show: boolean) => void;
  showDeleteConfirmModal: boolean;
  setShowDeleteConfirmModal: (show: boolean) => void;
  newSessionTitle: string;
  setNewSessionTitle: (title: string) => void;
  newSessionClassIds: string[];
  toggleNewSessionClassId: (classId: string) => void;
  newSessionRubricId: string;
  setNewSessionRubricId: (rubricId: string) => void;
  pendingRubricChange: PendingRubricChangeState | null;
  dismissPendingRubricChange: () => void;
  statusAnnouncement: string;
  pdfExportError: string | null;
  dismissPdfExportError: () => void;
  quickNoteModalStudentId: string | null;
  quickNoteModalStudent: Student | undefined;
  openQuickNoteModal: (studentId: string) => void;
  closeQuickNoteModal: () => void;
  completionNotice: CompletionNoticeState | null;
  fastCompletionBanner: FastCompletionBannerState | null;
  dismissFastCompletionBanner: () => void;
  justCompletedBanner: JustCompletedBannerState | null;
  dismissJustCompletedBanner: () => void;
  distributeFeedback: string | null;
  dismissDistributeFeedback: () => void;
  groupAppliedFeedback: string | null;
  lastAppliedGroupBanner: LastAppliedGroupBannerState | null;
  dismissLastAppliedGroupBanner: () => void;

  // Canonical scoring lookups (zero raw-map access in views)
  getStudentBreakdown: (studentId: string) => StudentEvaluationBreakdown;
  getStudentEffectiveSheet: (studentId: string) => CriterionScoreSheet;
  getStudentGroupSheet: (studentId: string) => CriterionScoreSheet;
  getGroupSheet: (group: StudentGroup | undefined) => CriterionScoreSheet;
  getGroupLifecycle: (group: StudentGroup) => GroupLifecycleStatus;
  getGroupEvaluationCalc: (group: StudentGroup) => WeightedScoreCalculation;
  getLowScoreReminder: (studentId: string) => ConsecutiveLowScoreReminder;
  getCriterionValuesFromSheet: (
    sheet: CriterionScoreSheet,
    criterionId: string
  ) => CriterionDisplayValues;
  getReflectedGroupEarnedPoints: (
    studentId: string,
    criterion: RubricCriterion
  ) => number | undefined;

  // Navigation & selection actions
  selectSession: (id: string) => void;
  selectSessionClassroom: (classId: string) => void;
  selectStudent: (studentId: string) => void;
  selectGroup: (groupId: string) => void;
  selectCell: (studentId: string, criterionIndex: number) => void;
  setSessionMode: (mode: 'individual' | 'group' | 'grid') => void;
  openMatrixView: () => void;
  exitFastMode: () => void;

  // Individual scoring & note actions
  selectCriterionLevel: (
    criterionId: string,
    points: number,
    options?: { advanceStudentOnComplete?: boolean }
  ) => void;
  setDirectCriterionScore: (
    criterionId: string,
    directPoints: number | null,
    options?: { advanceStudentOnComplete?: boolean }
  ) => void;
  clearCriterionScore: (criterionId: string) => void;
  stepDownCriterionInDeductMode: (criterionId: string) => void;
  restoreCriterionFullInDeductMode: (criterionId: string) => void;
  confirmDeductStudentAndAdvance: () => void;
  setStudentCriterionLevel: (
    studentId: string,
    criterionId: string,
    points: number
  ) => void;
  bulkAssignCriterion: (
    criterionId: string,
    points: number,
    onlyUnscored: boolean
  ) => void;
  resetStudentScores: (studentId: string) => void;
  distributeScoreToClassroom: (
    targetScore: number,
    onlyUnscored: boolean,
    targetStudentIds?: string[]
  ) => void;
  switchActiveScoreSource: (
    studentId: string,
    source: 'individual' | 'group'
  ) => void;
  updateSelectedStudentNote: (note: string) => void;
  toggleSelectedStudentTag: (tag: string) => void;
  saveQuickObservationNote: (
    studentId: string,
    note: string,
    tags: string[]
  ) => void;

  // Group scoring & management actions
  addGroup: (newGroup: StudentGroup) => void;
  replaceAllGroups: (groupsForActiveClassroom: StudentGroup[]) => void;
  deleteGroup: (groupId: string) => void;
  toggleGroupMember: (groupId: string, studentId: string) => void;
  selectGroupCriterionLevel: (criterionId: string, points: number) => void;
  setGroupDirectCriterionScore: (
    criterionId: string,
    directPoints: number | null
  ) => void;
  clearGroupCriterionScore: (criterionId: string) => void;
  resetGroupScores: (groupId: string) => void;
  updateGroupNote: (note: string) => void;
  applyGroupScoresToMembers: (
    group: StudentGroup,
    options?: { advanceToNextGroup?: boolean }
  ) => void;
  transferAllCompletedGroups: () => void;
  inspectStudentInIndividualMode: (studentId: string) => void;

  // Session lifecycle & export actions
  undoLastSessionAction: () => void;
  toggleSessionStatus: () => void;
  setSessionArchived: (archived: boolean) => void;
  deleteActiveSession: () => void;
  changeSessionRubric: (rubricId: string) => void;
  createNewSessionWithRubric: (targetRubric: Rubric) => void;
  confirmResetAndChangeRubric: (targetRubric: Rubric) => void;
  createNewSessionSubmit: (e: React.FormEvent) => void;
  exportCsv: () => void;
  exportPdf: (dualMode?: DualReportMode) => Promise<void>;
}

const EMPTY_SHEET: CriterionScoreSheet = {};
const EMPTY_RUBRIC: Rubric = {
  id: 'empty',
  title: '',
  subject: '',
  description: '',
  maxLevelPoints: 4,
  criteria: [],
  createdAt: '',
};

function sheetToLegacyMaps(
  sheet: CriterionScoreSheet
): {
  scores: Record<string, number>;
  directScores: Record<string, number>;
} {
  const scores: Record<string, number> = {};
  const directScores: Record<string, number> = {};
  for (const [criterionId, entry] of Object.entries(sheet)) {
    if (!entry) continue;
    if (entry.kind === 'direct') {
      directScores[criterionId] = entry.points;
    } else if (entry.kind === 'level') {
      scores[criterionId] = entry.levelPoints;
    }
  }
  return { scores, directScores };
}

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

  const [showNewSessionModal, setShowNewSessionModal] = useState(false);
  const [showArchivedSessions, setShowArchivedSessions] = useState(false);
  const [showDeleteConfirmModal, setShowDeleteConfirmModal] = useState(false);
  const [newSessionTitle, setNewSessionTitle] = useState('');
  const [newSessionClassIds, setNewSessionClassIds] = useState<string[]>(() =>
    classrooms[0]?.id ? [classrooms[0].id] : []
  );

  const archivedSessionsCount = useMemo(
    () => sessions.filter((s) => s.archived).length,
    [sessions]
  );

  const visibleSessions = useMemo(() => {
    if (showArchivedSessions) return sessions;
    return sessions.filter((s) => !s.archived || s.id === activeSession?.id);
  }, [sessions, showArchivedSessions, activeSession?.id]);

  const selectedNewSessionClassrooms = useMemo(
    () => classrooms.filter((c) => newSessionClassIds.includes(c.id)),
    [classrooms, newSessionClassIds]
  );

  const availableNewSessionRubrics = useMemo(
    () => getRubricsForClassrooms(rubrics, selectedNewSessionClassrooms),
    [rubrics, selectedNewSessionClassrooms]
  );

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

  const [newSessionRubricId, setNewSessionRubricId] = useState(
    () => availableNewSessionRubrics[0]?.id || ''
  );

  useEffect(() => {
    setNewSessionClassIds((prev) => {
      const valid = prev.filter((id) => classrooms.some((c) => c.id === id));
      if (valid.length > 0) return valid;
      return classrooms[0]?.id ? [classrooms[0].id] : [];
    });
  }, [classrooms]);

  useEffect(() => {
    if (
      availableNewSessionRubrics.length > 0 &&
      !availableNewSessionRubrics.some((r) => r.id === newSessionRubricId)
    ) {
      setNewSessionRubricId(availableNewSessionRubrics[0].id);
    } else if (availableNewSessionRubrics.length === 0) {
      setNewSessionRubricId('');
    }
  }, [availableNewSessionRubrics, newSessionRubricId]);

  const [pendingRubricChange, setPendingRubricChange] =
    useState<PendingRubricChangeState | null>(null);
  const [cardViewMode, setCardViewMode] =
    useState<RubricCardViewMode>('detailed');
  const [activeCriterionIndex, setActiveCriterionIndex] = useState<number>(0);
  const [autoAdvanceStudent, setAutoAdvanceStudent] = useState<boolean>(true);
  const [precisionScoringMode, setPrecisionScoringMode] =
    useState<boolean>(false);
  const [scoringEntryMode, setScoringEntryModeState] =
    useState<ScoringEntryMode>(() => loadScoringEntryMode());
  const setScoringEntryMode = useCallback((mode: ScoringEntryMode) => {
    const saved = saveScoringEntryMode(mode);
    setScoringEntryModeState(saved);
  }, []);
  const [fastFlowSubMode, setFastFlowSubMode] = useState<'serial' | 'matrix'>(
    'matrix'
  );
  const [focusModeEnabled, setFocusModeEnabled] = useState<boolean>(false);
  const [focusDisplayMode, setFocusDisplayMode] =
    useState<CriterionFocusDisplayMode>('hide_others');
  const [focusedCriterionIndex, setFocusedCriterionIndex] = useState<number>(0);

  const [statusAnnouncement, setStatusAnnouncement] = useState<string>('');
  const [pdfExportError, setPdfExportError] = useState<string | null>(null);
  const [quickNoteModalStudentId, setQuickNoteModalStudentId] = useState<
    string | null
  >(null);
  const [fastCompletionBanner, setFastCompletionBanner] =
    useState<FastCompletionBannerState | null>(null);
  const [justCompletedBanner, setJustCompletedBanner] =
    useState<JustCompletedBannerState | null>(null);
  const [autoTransferGroupScores, setAutoTransferGroupScores] =
    useState<boolean>(true);
  const [groupAppliedFeedback, setGroupAppliedFeedback] = useState<
    string | null
  >(null);
  const [lastAppliedGroupBanner, setLastAppliedGroupBanner] =
    useState<LastAppliedGroupBannerState | null>(null);
  const [distributeFeedback, setDistributeFeedback] = useState<string | null>(
    null
  );
  const [completionNotice, setCompletionNotice] =
    useState<CompletionNoticeState | null>(null);

  const selectionContext = useRef(
    `${activeSession?.id || ''}:${activeClassroomId}`
  );

  // Disable single-criterion focus mode automatically on composite/multi-output rubrics
  useEffect(() => {
    if (isDualRubric) {
      setFocusModeEnabled(false);
    }
  }, [activeRubric?.id, isDualRubric]);

  useEffect(() => {
    const context = `${activeSession?.id || ''}:${activeClassroomId}`;
    if (selectionContext.current === context) return;
    selectionContext.current = context;
    const pending =
      activeRubric &&
      classStudents.find(
        (student) =>
          !getStudentEvaluationBreakdown(
            activeRubric,
            activeSession?.evaluations[student.id]
          ).effectiveCalc.isComplete
      );
    setSelectedStudentId(pending?.id || classStudents[0]?.id || '');
    setActiveCriterionIndex(0);
    setCompletionNotice(null);
    setJustCompletedBanner(null);
    setFastCompletionBanner(null);
  }, [activeSession, activeClassroomId, activeRubric, classStudents]);

  useEffect(() => {
    if (!completionNotice || !activeSession || !activeRubric) return;
    if (
      selectedStudentId !== completionNotice.studentId ||
      !getStudentEvaluationBreakdown(
        activeRubric,
        activeSession.evaluations[completionNotice.studentId]
      ).effectiveCalc.isComplete
    ) {
      setCompletionNotice(null);
      return;
    }
    const timer = window.setTimeout(() => {
      if (completionNotice.advance) {
        const next = getNextPendingStudent(
          classStudents,
          activeSession.evaluations,
          activeRubric,
          completionNotice.studentId
        );
        if (next) {
          setSelectedStudentId(next.id);
          setActiveCriterionIndex(0);
        }
      }
      setCompletionNotice(null);
      setJustCompletedBanner(null);
      setFastCompletionBanner(null);
    }, 2500);
    return () => window.clearTimeout(timer);
  }, [
    completionNotice,
    selectedStudentId,
    activeSession,
    activeRubric,
    classStudents,
  ]);

  useEffect(() => {
    if (
      classStudents.length > 0 &&
      !classStudents.some((s) => s.id === selectedStudentId)
    ) {
      const pending =
        activeRubric &&
        classStudents.find(
          (student) =>
            !getStudentEvaluationBreakdown(
              activeRubric,
              activeSession?.evaluations[student.id]
            ).effectiveCalc.isComplete
        );
      setSelectedStudentId(pending?.id || classStudents[0].id);
      setActiveCriterionIndex(0);
    }
  }, [classStudents, selectedStudentId, activeRubric, activeSession]);

  useEffect(() => {
    setPendingRubricChange(null);
  }, [activeSessionId]);

  useEffect(() => {
    setDistributeFeedback(null);
  }, [activeSessionId, activeClassroomId]);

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

  const quickNoteModalStudent = useMemo(
    () =>
      quickNoteModalStudentId
        ? classStudents.find((s) => s.id === quickNoteModalStudentId) ||
          students.find((s) => s.id === quickNoteModalStudentId)
        : undefined,
    [quickNoteModalStudentId, classStudents, students]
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

  // --- Focus Mode Helpers ---

  const syncFocusToFirstUnscored = useCallback(
    (sheet: CriterionScoreSheet) => {
      if (!activeRubric) return;
      const { scores, directScores } = sheetToLegacyMaps(sheet);
      setFocusedCriterionIndex(
        resolveFocusedCriterionIndex(
          activeRubric.criteria,
          0,
          scores,
          directScores,
          true
        )
      );
    },
    [activeRubric]
  );

  const toggleFocusModeForSheet = useCallback(
    (sheet: CriterionScoreSheet) => {
      setFocusModeEnabled((prev) => {
        const nextEnabled = !prev;
        if (nextEnabled && activeRubric) {
          const { scores, directScores } = sheetToLegacyMaps(sheet);
          setFocusedCriterionIndex(
            resolveFocusedCriterionIndex(
              activeRubric.criteria,
              focusedCriterionIndex,
              scores,
              directScores,
              true
            )
          );
        }
        return nextEnabled;
      });
    },
    [activeRubric, focusedCriterionIndex]
  );

  const getFocusStepSummaryForSheet = useCallback(
    (sheet: CriterionScoreSheet): FocusModeStepSummary => {
      if (!activeRubric) {
        return {
          steps: [],
          activeIndex: 0,
          activeCriterion: null,
          totalCount: 0,
          completedCount: 0,
          remainingCount: 0,
          canGoPrev: false,
          canGoNext: false,
        };
      }
      const { scores, directScores } = sheetToLegacyMaps(sheet);
      return getFocusModeStepSummary(
        activeRubric.criteria,
        focusedCriterionIndex,
        scores,
        directScores
      );
    },
    [activeRubric, focusedCriterionIndex]
  );

  const advanceFocusAfterEdit = useCallback(
    (
      currentSheet: CriterionScoreSheet,
      criterionIndex: number,
      criterionId: string,
      edit:
        | { type: 'level'; points: number }
        | { type: 'direct'; directPoints: number | null }
    ) => {
      if (!focusModeEnabled || !activeRubric) return;
      if (edit.type === 'direct' && edit.directPoints === null) return;
      const nextSheet = applyScoreSheetEdit(
        currentSheet,
        edit.type === 'level'
          ? { type: 'level', criterionId, points: edit.points }
          : { type: 'direct', criterionId, directPoints: edit.directPoints }
      );
      const { scores, directScores } = sheetToLegacyMaps(nextSheet);
      const nextFocus = getNextFocusedCriterionIndexAfterScore(
        activeRubric.criteria,
        criterionIndex,
        scores,
        directScores
      );
      if (!nextFocus.allCompleted) {
        setFocusedCriterionIndex(nextFocus.nextIndex);
      }
    },
    [focusModeEnabled, activeRubric]
  );

  // --- Shared Individual Completion Feedback Handler ---

  const handleIndividualCompletionState = useCallback(
    (
      student: Student,
      nextEvaluations: EvaluationSession['evaluations'],
      prevCalc: WeightedScoreCalculation,
      newCalc: WeightedScoreCalculation,
      advanceStudentOnComplete: boolean
    ) => {
      if (!activeSession || !activeRubric) return;
      if (newCalc.isComplete && newCalc.finalScoreOutOf100 !== null) {
        const nextPending = getNextPendingStudent(
          classStudents,
          nextEvaluations,
          activeRubric,
          student.id
        );
        const shouldAdvance = shouldTriggerAutoAdvance(
          prevCalc.isComplete,
          newCalc.isComplete,
          advanceStudentOnComplete
        );

        if (!prevCalc.isComplete) {
          setJustCompletedBanner({
            completedStudentId: student.id,
            completedStudentName: student.fullName,
            scoreOutOf100: newCalc.finalScoreOutOf100,
            performanceLabel: newCalc.performanceLabel,
            nextStudentId: nextPending?.id || null,
            nextStudentName: nextPending?.fullName || null,
            autoAdvanced: false,
          });
          setCompletionNotice({
            studentId: student.id,
            studentName: student.fullName,
            advance: Boolean(shouldAdvance && nextPending),
          });
          if (activeSession.mode === 'grid') {
            setFastCompletionBanner({
              completedStudentId: student.id,
              completedStudentName: student.fullName,
              scoreOutOf100: newCalc.finalScoreOutOf100,
              nextStudentId: nextPending?.id || null,
              nextStudentName: nextPending?.fullName || null,
            });
          }
        } else if (
          justCompletedBanner &&
          justCompletedBanner.completedStudentId === student.id
        ) {
          setJustCompletedBanner({
            ...justCompletedBanner,
            scoreOutOf100: newCalc.finalScoreOutOf100,
            performanceLabel: newCalc.performanceLabel,
          });
        }
      } else {
        setJustCompletedBanner(null);
      }
    },
    [activeSession, activeRubric, classStudents, justCompletedBanner]
  );

  // --- Navigation & Selection Actions ---

  const selectSessionClassroom = useCallback((classId: string) => {
    setSelectedSessionClassId(classId);
    setJustCompletedBanner(null);
    setFastCompletionBanner(null);
    setLastAppliedGroupBanner(null);
  }, []);

  const selectCell = useCallback((studentId: string, criterionIndex: number) => {
    setSelectedStudentId(studentId);
    setActiveCriterionIndex(criterionIndex);
  }, []);

  const setSessionMode = useCallback(
    (mode: 'individual' | 'group' | 'grid') => {
      if (!activeSession) return;
      onUpdateSession({ ...activeSession, mode });
    },
    [activeSession, onUpdateSession]
  );

  const openMatrixView = useCallback(() => {
    setFastFlowSubMode('matrix');
    if (activeSession && activeSession.mode !== 'grid') {
      onUpdateSession({ ...activeSession, mode: 'grid' });
    }
  }, [activeSession, onUpdateSession]);

  const exitFastMode = useCallback(() => {
    if (!activeSession) return;
    onUpdateSession({ ...activeSession, mode: 'individual' });
  }, [activeSession, onUpdateSession]);

  // --- Individual Scoring Actions (canonical CriterionScoreSheet via applyIndividualCriterionEdit) ---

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
    [activeSession, activeRubric, classStudents, onUpdateSession]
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
    [activeSession, onUpdateSession]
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
        ? `${clsLabel} şubesindeki ${singleStudent.fullName} için ${result.targetScoreOutOf100} puan, ölçütlere tam ve yarım/kısmi puanlar karışık dağıtılarak uygulandı.`
        : `${clsLabel} şubesindeki ${result.appliedStudentIds.length} öğrenciye ${result.targetScoreOutOf100} puan, ölçütlere tam ve yarım/kısmi puanlar karışık dağıtılarak uygulandı.`;
      setDistributeFeedback(message);
      setStatusAnnouncement(message);
    },
    [activeSession, activeRubric, classStudents, activeClassroom, onUpdateSession]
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
    [activeSession, classStudents, students, onUpdateSession]
  );

  // --- Group Scoring & Management Actions (strictly canonical CriterionScoreSheet) ---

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
    [activeSession, activeClassroom, activeClassroomId, students, onUpdateSession]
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
          `${targetGroup?.name || 'Grup'} değerlendirmesi tamamlandı ve gruptaki ${result.transferredMemberCount} öğrenciye otomatik aktarıldı.`
        );
        window.setTimeout(() => setGroupAppliedFeedback(null), 4000);
      }
    },
    [activeSession, activeRubric, autoTransferGroupScores, onUpdateSession]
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
          `${group.name} grup değerlendirmesi (${grpCalc.finalScoreOutOf100 ?? 0}/100) gruptaki ${group.studentIds.length} öğrenciye aktarıldı.`
        );
        window.setTimeout(() => setGroupAppliedFeedback(null), 4000);
      }
    },
    [activeSession, activeRubric, students, activeClassroomId, onUpdateSession]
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
        `Tamamlanan ${res.transferredGroupCount} grubun değerlendirmesi toplam ${res.transferredStudentCount} öğrenciye aktarıldı.`
      );
      window.setTimeout(() => setGroupAppliedFeedback(null), 4000);
    }
  }, [activeSession, activeRubric, activeClassroomId, students, onUpdateSession]);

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
    [activeSession, students, onUpdateSession]
  );

  // --- Session Lifecycle & Exports ---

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
  }, [activeSession, onUpdateSession]);

  const toggleSessionStatus = useCallback(() => {
    if (!activeSession) return;
    onUpdateSession({
      ...activeSession,
      status:
        activeSession.status === 'completed' ? 'in_progress' : 'completed',
    });
  }, [activeSession, onUpdateSession]);

  const setSessionArchived = useCallback(
    (archived: boolean) => {
      if (!activeSession) return;
      if (onArchiveSession) {
        onArchiveSession(activeSession.id, archived);
      } else {
        onUpdateSession({
          ...activeSession,
          archived,
          archivedAt: archived ? new Date().toISOString() : undefined,
        });
      }
    },
    [activeSession, onArchiveSession, onUpdateSession]
  );

  const deleteActiveSession = useCallback(() => {
    if (!activeSession) return;
    setShowDeleteConfirmModal(false);
    if (onDeleteSession) {
      onDeleteSession(activeSession.id);
    }
  }, [activeSession, onDeleteSession]);

  const changeSessionRubric = useCallback(
    (rubricId: string) => {
      if (!activeSession) return;
      const targetRubric = rubricsById[rubricId];
      if (!targetRubric) return;

      const checkResult = changeSessionRubricSafely(activeSession, targetRubric);
      if (!checkResult.allowed) {
        setPendingRubricChange({
          targetRubric,
          evaluatedStudentCount: checkResult.evaluatedStudentCount,
          evaluatedGroupCount: checkResult.evaluatedGroupCount,
          reason:
            checkResult.blockedReason ||
            'Bu oturumda kayıtlı puanlar bulunduğu için rubrik doğrudan değiştirilemez.',
        });
        return;
      }

      setPendingRubricChange(null);
      onUpdateSession(checkResult.updatedSession);
    },
    [activeSession, rubricsById, onUpdateSession]
  );

  const createNewSessionWithRubric = useCallback(
    (targetRubric: Rubric) => {
      if (!activeSession) return;
      const newSes: EvaluationSession = {
        id: createUniqueEntityId('ses'),
        title: sanitizeObservationText(
          `${targetRubric.title} Uygulaması`,
          MAX_SESSION_TITLE_LENGTH
        ),
        classId: activeSession.classId,
        classIds: sessionClassIds,
        rubricId: targetRubric.id,
        rubricSnapshot: freezeRubricSnapshot(targetRubric),
        date: new Date().toISOString().slice(0, 10),
        status: 'in_progress',
        mode: activeSession.mode,
        generalSessionNote: '',
        groups: createInitialSessionGroups(sessionClassIds),
        evaluations: {},
        undoHistory: [],
      };
      onCreateSession(newSes);
      onSelectSession(newSes.id);
      setPendingRubricChange(null);
    },
    [activeSession, sessionClassIds, onCreateSession, onSelectSession]
  );

  const confirmResetAndChangeRubric = useCallback(
    (targetRubric: Rubric) => {
      if (!activeSession) return;
      const forced = changeSessionRubricSafely(activeSession, targetRubric, {
        confirmResetExistingScores: true,
      });
      if (forced.allowed) {
        onUpdateSession(forced.updatedSession);
      }
      setPendingRubricChange(null);
    },
    [activeSession, onUpdateSession]
  );

  const toggleNewSessionClassId = useCallback((classId: string) => {
    setNewSessionClassIds((prev) =>
      prev.includes(classId)
        ? prev.length > 1
          ? prev.filter((id) => id !== classId)
          : prev
        : [...prev, classId]
    );
  }, []);

  const createNewSessionSubmit = useCallback(
    (e: React.FormEvent) => {
      e.preventDefault();
      const cleanedTitle = sanitizeObservationText(
        newSessionTitle.trim(),
        MAX_SESSION_TITLE_LENGTH
      );
      if (!cleanedTitle || newSessionClassIds.length === 0) return;
      const selectedRubric = availableNewSessionRubrics.find(
        (r) => r.id === newSessionRubricId
      );
      if (!selectedRubric) return;
      const newSession: EvaluationSession = {
        id: createUniqueEntityId('ses'),
        title: cleanedTitle,
        classId: newSessionClassIds[0],
        classIds: newSessionClassIds,
        rubricId: selectedRubric.id,
        rubricSnapshot: freezeRubricSnapshot(selectedRubric),
        date: new Date().toISOString().slice(0, 10),
        status: 'in_progress',
        mode: 'individual',
        generalSessionNote: '',
        groups: createInitialSessionGroups(newSessionClassIds),
        evaluations: {},
        undoHistory: [],
      };
      onCreateSession(newSession);
      onSelectSession(newSession.id);
      setSelectedSessionClassId(newSessionClassIds[0]);
      setNewSessionTitle('');
      setShowNewSessionModal(false);
    },
    [
      newSessionTitle,
      newSessionClassIds,
      availableNewSessionRubrics,
      newSessionRubricId,
      onCreateSession,
      onSelectSession,
    ]
  );

  const exportCsv = useCallback(() => {
    if (!activeSession || !activeRubric) return;
    const csvContent = generateSessionCsv(
      activeSession,
      activeRubric,
      students,
      activeClassroom?.id
    );
    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    const safeTitle = sanitizeExportFilename(activeSession.title, 'oturum');
    link.setAttribute('download', `degerlendirme_${safeTitle}.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  }, [activeSession, activeRubric, students, activeClassroom]);

  const exportPdf = useCallback(
    async (dualMode: DualReportMode = 'both') => {
      if (!activeSession || !activeRubric || !activeClassroom) return;
      setPdfExportError(null);
      try {
        const { downloadSessionPdfFile } = await import(
          '../../utils/pdfGenerator.ts'
        );
        await downloadSessionPdfFile(
          activeSession,
          activeRubric,
          activeClassroom,
          students,
          { dualReportMode: dualMode }
        );
      } catch (error) {
        setPdfExportError(
          error instanceof Error ? error.message : 'PDF kaydedilemedi.'
        );
      }
    },
    [activeSession, activeRubric, activeClassroom, students]
  );

  return {
    classrooms,
    students,
    rubrics,
    sessions,
    rubricsById,
    activeSession,
    activeRubric,
    isDualRubric,
    sessionClassIds,
    sessionClassrooms,
    sessionClassNames,
    activeClassroomId,
    activeClassroom,
    classStudents,
    classGroups,
    selectedStudentId: selectedStudent?.id || '',
    selectedStudent,
    selectedGroupId: selectedGroup?.id || '',
    selectedGroup,

    showArchivedSessions,
    setShowArchivedSessions,
    archivedSessionsCount,
    visibleSessions,
    availableSessionRubrics,
    availableNewSessionRubrics,
    previewServiceRubrics,
    studentFilter,
    setStudentFilter,
    filteredStudents,
    progressStats,
    pendingStudentsCount,
    canUndoSession,

    cardViewMode,
    setCardViewMode,
    activeCriterionIndex,
    setActiveCriterionIndex,
    autoAdvanceStudent,
    toggleAutoAdvanceStudent: useCallback(
      () => setAutoAdvanceStudent((v) => !v),
      []
    ),
    precisionScoringMode,
    togglePrecisionScoringMode: useCallback(
      () => setPrecisionScoringMode((v) => !v),
      []
    ),
    scoringEntryMode,
    setScoringEntryMode,
    fastFlowSubMode,
    setFastFlowSubMode,
    autoTransferGroupScores,
    toggleAutoTransferGroupScores: useCallback(
      () => setAutoTransferGroupScores((v) => !v),
      []
    ),
    focusModeEnabled,
    setFocusModeEnabled,
    focusDisplayMode,
    setFocusDisplayMode,
    focusedCriterionIndex,
    setFocusedCriterionIndex,
    toggleFocusModeForSheet,
    syncFocusToFirstUnscored,
    getFocusStepSummaryForSheet,
    advanceFocusAfterEdit,

    showNewSessionModal,
    setShowNewSessionModal,
    showDeleteConfirmModal,
    setShowDeleteConfirmModal,
    newSessionTitle,
    setNewSessionTitle,
    newSessionClassIds,
    toggleNewSessionClassId,
    newSessionRubricId,
    setNewSessionRubricId,
    pendingRubricChange,
    dismissPendingRubricChange: useCallback(
      () => setPendingRubricChange(null),
      []
    ),
    statusAnnouncement,
    pdfExportError,
    dismissPdfExportError: useCallback(() => setPdfExportError(null), []),
    quickNoteModalStudentId,
    quickNoteModalStudent,
    openQuickNoteModal: useCallback(
      (studentId: string) => setQuickNoteModalStudentId(studentId),
      []
    ),
    closeQuickNoteModal: useCallback(
      () => setQuickNoteModalStudentId(null),
      []
    ),
    completionNotice,
    fastCompletionBanner,
    dismissFastCompletionBanner: useCallback(
      () => setFastCompletionBanner(null),
      []
    ),
    justCompletedBanner,
    dismissJustCompletedBanner: useCallback(
      () => setJustCompletedBanner(null),
      []
    ),
    distributeFeedback,
    dismissDistributeFeedback: useCallback(
      () => setDistributeFeedback(null),
      []
    ),
    groupAppliedFeedback,
    lastAppliedGroupBanner,
    dismissLastAppliedGroupBanner: useCallback(
      () => setLastAppliedGroupBanner(null),
      []
    ),

    getStudentBreakdown,
    getStudentEffectiveSheet,
    getStudentGroupSheet,
    getGroupSheet,
    getGroupLifecycle,
    getGroupEvaluationCalc,
    getLowScoreReminder,
    getCriterionValuesFromSheet,
    getReflectedGroupEarnedPoints,

    selectSession: onSelectSession,
    selectSessionClassroom,
    selectStudent: setSelectedStudentId,
    selectGroup: setSelectedGroupId,
    selectCell,
    setSessionMode,
    openMatrixView,
    exitFastMode,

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
    toggleSessionStatus,
    setSessionArchived,
    deleteActiveSession,
    changeSessionRubric,
    createNewSessionWithRubric,
    confirmResetAndChangeRubric,
    createNewSessionSubmit,
    exportCsv,
    exportPdf,
  };
}
