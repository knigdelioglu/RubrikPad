import React, { Suspense, lazy } from 'react';
import { IndividualEvaluationView } from './evaluation/IndividualEvaluationView.tsx';
import { SwipeCardEvaluationView } from './evaluation/SwipeCardEvaluationView.tsx';
import { ClassScoreDistributeBar } from './evaluation/ClassScoreDistributeBar.tsx';
import { SessionEmptyLauncher } from './evaluation/SessionEmptyLauncher.tsx';
import {
  EvaluationDownloadMenu,
  EvaluationSessionHeader,
} from './evaluation/EvaluationSessionHeader.tsx';
import {
  EvaluationDeleteSessionModal,
  EvaluationNewSessionPanel,
  EvaluationOverlays,
} from './evaluation/EvaluationModals.tsx';
import {
  useEvaluationController,
  type EvaluationWorkspaceProps,
} from './evaluation/useEvaluationController.ts';

const FastEvaluationView = lazy(() =>
  import('./evaluation/FastEvaluationView.tsx').then((m) => ({
    default: m.FastEvaluationView,
  }))
);
const MatrixEvaluationView = lazy(() =>
  import('./evaluation/MatrixEvaluationView.tsx').then((m) => ({
    default: m.MatrixEvaluationView,
  }))
);
const GroupEvaluationView = lazy(() =>
  import('./evaluation/GroupEvaluationView.tsx').then((m) => ({
    default: m.GroupEvaluationView,
  }))
);

const ViewLoadingFallback = (
  <div
    className="w-full py-20 flex items-center justify-center"
    role="status"
    aria-label="Yükleniyor"
  >
    <div className="w-5 h-5 border-2 border-[var(--ink-rule-strong)] border-t-[var(--accent-stamp)] animate-spin rounded-[2px]" />
  </div>
);

export const EvaluationWorkspace: React.FC<EvaluationWorkspaceProps> = (
  props
) => {
  const controller = useEvaluationController(props);
  const { activeSession, activeRubric } = controller;

  if (!activeSession || !activeRubric) {
    return (
      <SessionEmptyLauncher
        classrooms={controller.classrooms}
        rubrics={controller.rubrics}
        selectedGradeLevel={props.selectedGradeLevel || ''}
        selectedSubject={props.selectedSubject || ''}
        previewServiceRubrics={controller.previewServiceRubrics}
        newSessionTitle={controller.newSessionTitle}
        newSessionClassIds={controller.newSessionClassIds}
        newSessionRubricId={controller.newSessionRubricId}
        availableNewSessionRubrics={controller.availableNewSessionRubrics}
        onChangeGradeLevel={props.onChangeGradeLevel}
        onChangeSubject={props.onChangeSubject}
        onChangeNewSessionTitle={controller.setNewSessionTitle}
        onToggleNewSessionClassId={controller.toggleNewSessionClassId}
        onChangeNewSessionRubricId={controller.setNewSessionRubricId}
        onSubmitNewSession={controller.createNewSessionSubmit}
        onNavigateTab={props.onNavigateTab}
      />
    );
  }

  const downloadControl = <EvaluationDownloadMenu controller={controller} />;

  const compactDistributeControl = (
    <ClassScoreDistributeBar
      compact
      classStudentsCount={controller.classStudents.length}
      pendingStudentsCount={controller.pendingStudentsCount}
      classroomName={controller.activeClassroom?.name}
      currentStudent={controller.selectedStudent}
      classStudents={controller.classStudents}
      evaluations={activeSession.evaluations}
      activeRubric={activeRubric}
      onDistributeScore={controller.distributeScoreToClassroom}
      canUndo={controller.canUndoSession}
      onUndo={controller.undoLastSessionAction}
    />
  );

  if (activeSession.mode === 'grid') {
    return (
      <>
        <EvaluationOverlays controller={controller} />
        <Suspense fallback={ViewLoadingFallback}>
          {controller.fastFlowSubMode === 'matrix' ? (
            <MatrixEvaluationView
              controller={controller}
              distributeControl={compactDistributeControl}
              downloadControl={downloadControl}
            />
          ) : (
            <FastEvaluationView
              controller={controller}
              distributeControl={compactDistributeControl}
              downloadControl={downloadControl}
            />
          )}
        </Suspense>
      </>
    );
  }

  if (props.swipeGradingEnabled && activeSession.mode === 'individual') {
    return (
      <>
        <div className="sr-only" role="status" aria-live="polite">
          {controller.statusAnnouncement}
        </div>
        <SwipeCardEvaluationView
          controller={controller}
          onExitSwipeMode={() => props.onUpdateSwipeGradingEnabled?.(false)}
        />
      </>
    );
  }

  return (
    <div className="w-full max-w-[1440px] mx-auto px-4 sm:px-6 lg:px-8 py-5 space-y-5">
      <div className="sr-only" role="status" aria-live="polite">
        {controller.statusAnnouncement}
      </div>

      <EvaluationSessionHeader
        controller={controller}
        downloadControl={downloadControl}
      />

      <EvaluationNewSessionPanel controller={controller} />

      {activeSession.mode === 'individual' && (
        <IndividualEvaluationView controller={controller} />
      )}

      {activeSession.mode === 'group' && (
        <Suspense fallback={ViewLoadingFallback}>
          <GroupEvaluationView controller={controller} />
        </Suspense>
      )}

      <EvaluationDeleteSessionModal controller={controller} />
      <EvaluationOverlays controller={controller} />
    </div>
  );
};
