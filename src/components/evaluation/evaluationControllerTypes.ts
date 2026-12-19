import type React from 'react';
import type {
  Classroom,
  Student,
  Rubric,
  RubricCriterion,
  EvaluationSession,
  StudentGroup,
} from '../../types.ts';
import type { CriterionScoreSheet } from '../../scoring/types.ts';
import type { ScoringEntryMode } from '../../storage/index.ts';
import type {
  ConsecutiveLowScoreReminder,
  CriterionFocusDisplayMode,
  getFocusModeStepSummary,
  getSessionProgressStats,
  getStudentEvaluationBreakdown,
  GroupLifecycleStatus,
} from '../../domain/index.ts';
import type { DualReportMode } from '../../utils/pdfGenerator.ts';
import type { RubricCardViewMode } from './RubricCriterionCard.tsx';

export type FocusModeStepSummary = ReturnType<typeof getFocusModeStepSummary>;
export type SessionProgressStats = ReturnType<typeof getSessionProgressStats>;
export type StudentEvaluationBreakdown = ReturnType<typeof getStudentEvaluationBreakdown>;
export type WeightedScoreCalculation = StudentEvaluationBreakdown['effectiveCalc'];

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

export const EMPTY_SHEET: CriterionScoreSheet = {};

export const EMPTY_RUBRIC: Rubric = {
  id: 'empty',
  title: '',
  subject: '',
  description: '',
  maxLevelPoints: 4,
  criteria: [],
  createdAt: '',
};

export function sheetToLegacyMaps(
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
