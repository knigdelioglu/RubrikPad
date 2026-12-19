import type React from 'react';
import { useState, useMemo, useEffect, useCallback, useRef } from 'react';
import type {
  Classroom,
  Student,
  Rubric,
  EvaluationSession,
} from '../../types.ts';
import {
  changeSessionRubricSafely,
  createInitialSessionGroups,
  createUniqueEntityId,
  freezeRubricSnapshot,
  generateSessionCsv,
  getNextPendingStudent,
  getStudentEvaluationBreakdown,
  MAX_SESSION_TITLE_LENGTH,
  sanitizeExportFilename,
  sanitizeObservationText,
  shouldTriggerAutoAdvance,
} from '../../domain/index.ts';
import type { DualReportMode } from '../../utils/pdfGenerator.ts';
import { getRubricsForClassrooms } from '../../utils/rubricService.ts';
import type {
  CompletionNoticeState,
  FastCompletionBannerState,
  JustCompletedBannerState,
  LastAppliedGroupBannerState,
  PendingRubricChangeState,
  WeightedScoreCalculation,
} from './evaluationControllerTypes.ts';

export interface UseEvaluationModalsParams {
  classrooms: Classroom[];
  students: Student[];
  rubrics: Rubric[];
  rubricsById: Record<string, Rubric>;
  activeSession: EvaluationSession | undefined;
  activeSessionId: string;
  activeRubric: Rubric | null;
  activeClassroomId: string;
  activeClassroom: Classroom | undefined;
  sessionClassIds: string[];
  classStudents: Student[];
  selectedStudentId: string;
  setSelectedStudentId: (id: string) => void;
  setSelectedSessionClassId: (id: string) => void;
  setActiveCriterionIndex: (idx: number) => void;
  onSelectSession: (id: string) => void;
  onUpdateSession: (updatedSession: EvaluationSession) => void;
  onCreateSession: (newSession: EvaluationSession) => void;
  onDeleteSession?: (sessionId: string) => void;
  onArchiveSession?: (sessionId: string, archived: boolean) => void;
}

export function useEvaluationModals(params: UseEvaluationModalsParams) {
  const {
    classrooms,
    students,
    rubrics,
    rubricsById,
    activeSession,
    activeSessionId,
    activeRubric,
    activeClassroomId,
    activeClassroom,
    sessionClassIds,
    classStudents,
    selectedStudentId,
    setSelectedStudentId,
    setSelectedSessionClassId,
    setActiveCriterionIndex,
    onSelectSession,
    onUpdateSession,
    onCreateSession,
    onDeleteSession,
    onArchiveSession,
  } = params;

  const [showNewSessionModal, setShowNewSessionModal] = useState(false);
  const [showDeleteConfirmModal, setShowDeleteConfirmModal] = useState(false);
  const [newSessionTitle, setNewSessionTitle] = useState('');
  const [newSessionClassIds, setNewSessionClassIds] = useState<string[]>(() =>
    classrooms[0]?.id ? [classrooms[0].id] : []
  );

  const selectedNewSessionClassrooms = useMemo(
    () => classrooms.filter((c) => newSessionClassIds.includes(c.id)),
    [classrooms, newSessionClassIds]
  );

  const availableNewSessionRubrics = useMemo(
    () => getRubricsForClassrooms(rubrics, selectedNewSessionClassrooms),
    [rubrics, selectedNewSessionClassrooms]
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
  const [statusAnnouncement, setStatusAnnouncement] = useState<string>('');
  const [pdfExportError, setPdfExportError] = useState<string | null>(null);
  const [quickNoteModalStudentId, setQuickNoteModalStudentId] = useState<
    string | null
  >(null);
  const [fastCompletionBanner, setFastCompletionBanner] =
    useState<FastCompletionBannerState | null>(null);
  const [justCompletedBanner, setJustCompletedBanner] =
    useState<JustCompletedBannerState | null>(null);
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
  }, [
    activeSession,
    activeClassroomId,
    activeRubric,
    classStudents,
    setSelectedStudentId,
    setActiveCriterionIndex,
  ]);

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
    setSelectedStudentId,
    setActiveCriterionIndex,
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
  }, [
    classStudents,
    selectedStudentId,
    activeRubric,
    activeSession,
    setSelectedStudentId,
    setActiveCriterionIndex,
  ]);

  useEffect(() => {
    setPendingRubricChange(null);
  }, [activeSessionId]);

  useEffect(() => {
    setDistributeFeedback(null);
  }, [activeSessionId, activeClassroomId]);

  const quickNoteModalStudent = useMemo(
    () =>
      quickNoteModalStudentId
        ? classStudents.find((s) => s.id === quickNoteModalStudentId) ||
          students.find((s) => s.id === quickNoteModalStudentId)
        : undefined,
    [quickNoteModalStudentId, classStudents, students]
  );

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
      setSelectedSessionClassId,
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

  const dismissPendingRubricChange = useCallback(
    () => setPendingRubricChange(null),
    []
  );
  const dismissPdfExportError = useCallback(() => setPdfExportError(null), []);
  const openQuickNoteModal = useCallback(
    (studentId: string) => setQuickNoteModalStudentId(studentId),
    []
  );
  const closeQuickNoteModal = useCallback(
    () => setQuickNoteModalStudentId(null),
    []
  );
  const dismissFastCompletionBanner = useCallback(
    () => setFastCompletionBanner(null),
    []
  );
  const dismissJustCompletedBanner = useCallback(
    () => setJustCompletedBanner(null),
    []
  );
  const dismissDistributeFeedback = useCallback(
    () => setDistributeFeedback(null),
    []
  );
  const dismissLastAppliedGroupBanner = useCallback(
    () => setLastAppliedGroupBanner(null),
    []
  );

  return {
    availableNewSessionRubrics,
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
    dismissPendingRubricChange,
    statusAnnouncement,
    setStatusAnnouncement,
    pdfExportError,
    dismissPdfExportError,
    quickNoteModalStudentId,
    quickNoteModalStudent,
    openQuickNoteModal,
    closeQuickNoteModal,
    completionNotice,
    setCompletionNotice,
    fastCompletionBanner,
    setFastCompletionBanner,
    dismissFastCompletionBanner,
    justCompletedBanner,
    setJustCompletedBanner,
    dismissJustCompletedBanner,
    distributeFeedback,
    setDistributeFeedback,
    dismissDistributeFeedback,
    groupAppliedFeedback,
    setGroupAppliedFeedback,
    lastAppliedGroupBanner,
    setLastAppliedGroupBanner,
    dismissLastAppliedGroupBanner,
    handleIndividualCompletionState,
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
