import React, { useState, useMemo, useEffect } from 'react';
import {
  Shuffle,
  RotateCcw,
  CheckCircle2,
  X,
  Users,
  CheckSquare,
  Square,
  Search,
} from 'lucide-react';
import type { Student, StudentEvaluation, Rubric } from '../../types.ts';
import {
  DEFAULT_DISTRIBUTE_SCOPE_MODE,
  getStudentEvaluationBreakdown,
  resolveDistributeScopeTarget,
  type DistributeScopeMode,
} from '../../domain/index.ts';
import {
  formatCompactError,
  formatStudentShortName,
} from '../../utils/compactUiText.ts';

export type { DistributeScopeMode };

interface ClassScoreDistributeBarProps {
  classStudentsCount: number;
  pendingStudentsCount: number;
  classroomName?: string;
  currentStudent?: Pick<Student, 'id' | 'fullName' | 'studentNumber'> | null;
  classStudents?: Student[];
  evaluations?: Record<string, StudentEvaluation>;
  activeRubric?: Rubric;
  onDistributeScore: (
    targetScore: number,
    onlyUnscored: boolean,
    targetStudentIds?: string[]
  ) => void;
  canUndo?: boolean;
  onUndo?: () => void;
  feedbackMessage?: string | null;
  onDismissFeedback?: () => void;
  compact?: boolean;
}

export const ClassScoreDistributeBar: React.FC<ClassScoreDistributeBarProps> = ({
  classStudentsCount,
  pendingStudentsCount,
  classroomName,
  currentStudent = null,
  classStudents = [],
  evaluations = {},
  activeRubric,
  onDistributeScore,
  canUndo = false,
  onUndo,
  feedbackMessage,
  onDismissFeedback,
  compact = false,
}) => {
  const [scoreInput, setScoreInput] = useState<string>('90');
  const [scope, setScope] = useState<DistributeScopeMode>(
    DEFAULT_DISTRIBUTE_SCOPE_MODE
  );
  const [selectedStudentIds, setSelectedStudentIds] = useState<string[]>([]);
  const [isStudentPickerOpen, setIsStudentPickerOpen] = useState<boolean>(false);
  const [pickerSearchQuery, setPickerSearchQuery] = useState<string>('');
  const [validationError, setValidationError] = useState<string | null>(null);

  useEffect(() => {
    const validIds = new Set(classStudents.map((s) => s.id));
    setSelectedStudentIds((prev) => prev.filter((id) => validIds.has(id)));
  }, [classStudents]);

  const studentStatusMap = useMemo(() => {
    const map = new Map<
      string,
      { isComplete: boolean; scoreOutOf100: number | null }
    >();
    if (!activeRubric) return map;
    for (const stu of classStudents) {
      const existing = evaluations[stu.id];
      const { effectiveCalc } = getStudentEvaluationBreakdown(
        activeRubric,
        existing
      );
      map.set(stu.id, {
        isComplete: effectiveCalc.isComplete,
        scoreOutOf100: effectiveCalc.finalScoreOutOf100,
      });
    }
    return map;
  }, [classStudents, evaluations, activeRubric]);

  const filteredPickerStudents = useMemo(() => {
    const q = pickerSearchQuery.trim().toLocaleLowerCase('tr-TR');
    if (!q) return classStudents;
    return classStudents.filter(
      (stu) =>
        stu.fullName.toLocaleLowerCase('tr-TR').includes(q) ||
        stu.studentNumber.toLocaleLowerCase('tr-TR').includes(q)
    );
  }, [classStudents, pickerSearchQuery]);

  const parsedScore = scoreInput.trim() === '' ? NaN : Number(scoreInput);
  const isValidScore =
    Number.isFinite(parsedScore) && parsedScore >= 0 && parsedScore <= 100;

  const currentStudentOptionLabel = currentStudent
    ? formatStudentShortName(currentStudent.fullName)
    : 'Öğrenci';

  const isSubmitDisabled =
    classStudentsCount === 0 || (scope === 'current' && !currentStudent);

  const handleScopeChange = (nextScope: DistributeScopeMode) => {
    setScope(nextScope);
    if (validationError) setValidationError(null);
    if (nextScope === 'selected') {
      setIsStudentPickerOpen(true);
    }
  };

  const handleToggleStudentId = (studentId: string) => {
    setSelectedStudentIds((prev) =>
      prev.includes(studentId)
        ? prev.filter((id) => id !== studentId)
        : [...prev, studentId]
    );
    if (validationError) setValidationError(null);
  };

  const handleSelectAllStudents = () => {
    setSelectedStudentIds(classStudents.map((s) => s.id));
    if (validationError) setValidationError(null);
  };

  const handleSelectUnscoredStudents = () => {
    const unscoredIds = classStudents
      .filter((s) => !studentStatusMap.get(s.id)?.isComplete)
      .map((s) => s.id);
    setSelectedStudentIds(unscoredIds);
    if (validationError) setValidationError(null);
  };

  const handleClearSelectedStudents = () => {
    setSelectedStudentIds([]);
  };

  const executeDistribute = (overrideScope?: DistributeScopeMode) => {
    const effectiveScope = overrideScope || scope;
    if (!isValidScore) {
      setValidationError('0–100');
      return false;
    }

    const resolution = resolveDistributeScopeTarget({
      scope: effectiveScope,
      currentStudentId: currentStudent?.id,
      selectedStudentIds,
      classStudentsCount,
      pendingStudentsCount,
    });

    if (resolution.validationError) {
      setValidationError(
        formatCompactError(resolution.validationError, 'Seçim gerekli')
      );
      if (resolution.requiresStudentPicker) {
        setIsStudentPickerOpen(true);
      }
      return false;
    }

    setValidationError(null);
    onDistributeScore(
      Math.round(parsedScore),
      resolution.onlyUnscored,
      resolution.targetStudentIds
    );
    return true;
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    executeDistribute();
  };

  const studentPickerModal = isStudentPickerOpen ? (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#1A1714]/55 backdrop-blur-[1px] p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="distribute-student-picker-title"
      data-testid="distribute-student-picker-modal"
    >
      <div className="folio-modal w-full max-w-lg flex flex-col max-h-[85vh] overflow-hidden">
        <div className="px-4 py-3 border-b border-[var(--ink-rule)] flex items-center justify-between gap-2 bg-[var(--paper-recessed)]/60">
          <div className="flex items-center gap-2 min-w-0">
            <Users className="w-4 h-4 text-[var(--accent-stamp)] shrink-0" />
            <h3
              id="distribute-student-picker-title"
              className="font-display text-sm font-semibold text-[var(--ink-primary)] flex items-center gap-2 truncate"
            >
              <span>{classroomName || 'Öğrenciler'}</span>
              <span className="font-mono-num text-xs font-semibold text-[var(--accent-stamp)]">
                {selectedStudentIds.length}/{classStudents.length}
              </span>
            </h3>
          </div>
          <button
            type="button"
            onClick={() => setIsStudentPickerOpen(false)}
            aria-label="Kapat"
            data-testid="distribute-picker-close-btn"
            className="ink-btn-ghost p-1.5 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-3 border-b border-[var(--ink-rule)] space-y-2.5 bg-[var(--paper-sheet)]">
          <div className="relative">
            <Search className="w-3.5 h-3.5 text-[var(--ink-muted)] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={pickerSearchQuery}
              onChange={(e) => setPickerSearchQuery(e.target.value)}
              placeholder="Ara"
              aria-label="Ara"
              data-testid="distribute-picker-search-input"
              className="ink-input w-full pl-8 pr-3 py-1.5 text-xs"
            />
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              onClick={handleSelectAllStudents}
              data-testid="distribute-picker-select-all"
              className="ink-btn-secondary px-2.5 py-1 text-[11px] font-semibold cursor-pointer"
            >
              Tümü ({classStudents.length})
            </button>
            <button
              type="button"
              onClick={handleSelectUnscoredStudents}
              data-testid="distribute-picker-select-unscored"
              className="ink-btn-secondary px-2.5 py-1 text-[11px] font-semibold cursor-pointer"
            >
              Bekleyen ({pendingStudentsCount})
            </button>
            <button
              type="button"
              onClick={handleClearSelectedStudents}
              data-testid="distribute-picker-clear-all"
              className="ink-btn-ghost px-2.5 py-1 text-[11px] font-semibold cursor-pointer"
            >
              Temizle
            </button>
          </div>
        </div>

        <div
          className="flex-1 overflow-y-auto divide-y divide-[var(--ink-rule-soft)] max-h-72 bg-[var(--paper-sheet)]"
          data-testid="distribute-picker-list"
        >
          {filteredPickerStudents.length === 0 ? (
            <div className="py-8 text-center text-xs text-[var(--ink-faint)] font-mono-num">
              —
            </div>
          ) : (
            filteredPickerStudents.map((stu) => {
              const isChecked = selectedStudentIds.includes(stu.id);
              const status = studentStatusMap.get(stu.id);
              return (
                <button
                  key={stu.id}
                  type="button"
                  role="checkbox"
                  aria-checked={isChecked}
                  onClick={() => handleToggleStudentId(stu.id)}
                  data-testid={`distribute-picker-student-${stu.id}`}
                  className={`w-full flex items-center justify-between gap-3 px-4 py-2 text-left cursor-pointer transition-colors select-none ${
                    isChecked
                      ? 'bg-[var(--accent-stamp-soft)]'
                      : 'hover:bg-[var(--paper-hover)]'
                  }`}
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    {isChecked ? (
                      <CheckSquare className="w-4 h-4 text-[var(--accent-stamp)] shrink-0" />
                    ) : (
                      <Square className="w-4 h-4 text-[var(--ink-muted)] shrink-0" />
                    )}
                    <span className="text-xs font-mono-num font-semibold text-[var(--ink-muted)] shrink-0">
                      #{stu.studentNumber}
                    </span>
                    <span className="text-xs font-semibold text-[var(--ink-primary)] truncate">
                      {formatStudentShortName(stu.fullName)}
                    </span>
                  </div>

                  <span
                    className={`shrink-0 font-mono-num text-xs font-semibold ${
                      status?.isComplete && status.scoreOutOf100 !== null
                        ? 'text-[var(--accent-pine)]'
                        : 'text-[var(--ink-faint)]'
                    }`}
                  >
                    {status?.isComplete && status.scoreOutOf100 !== null
                      ? status.scoreOutOf100
                      : '—'}
                  </span>
                </button>
              );
            })
          )}
        </div>

        <div className="px-4 py-3 border-t border-[var(--ink-rule)] bg-[var(--paper-recessed)]/50 flex items-center justify-between gap-2">
          <input
            id="distribute-picker-score-input"
            data-testid="distribute-picker-score-input"
            type="number"
            min={0}
            max={100}
            step={1}
            aria-label="Puan"
            value={scoreInput}
            onChange={(e) => {
              setScoreInput(e.target.value);
              if (validationError) setValidationError(null);
            }}
            className="ink-input w-18 px-2.5 py-1.5 text-xs font-mono-num font-semibold"
          />

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setIsStudentPickerOpen(false)}
              data-testid="distribute-picker-confirm-btn"
              className="ink-btn-secondary px-3 py-1.5 text-xs font-semibold cursor-pointer"
            >
              Tamam
            </button>
            <button
              type="button"
              disabled={selectedStudentIds.length === 0 || !isValidScore}
              onClick={() => {
                if (executeDistribute('selected')) {
                  setIsStudentPickerOpen(false);
                }
              }}
              data-testid="distribute-picker-apply-btn"
              className="ink-btn-stamp px-3.5 py-1.5 disabled:opacity-40 text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
            >
              <Shuffle className="w-3.5 h-3.5" />
              <span>Dağıt ({selectedStudentIds.length})</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  ) : null;

  const controls = (
    <>
      <Shuffle className="w-3.5 h-3.5 text-[var(--accent-stamp)] shrink-0" />
      <input
        id={
          compact
            ? 'distribute-class-score-input-compact'
            : 'distribute-class-score-input'
        }
        data-testid="distribute-class-score-input"
        type="number"
        min={0}
        max={100}
        step={1}
        aria-label="Hedef puan"
        value={scoreInput}
        onChange={(e) => {
          setScoreInput(e.target.value);
          if (validationError) setValidationError(null);
        }}
        className="ink-input w-15 px-2 py-1 text-xs font-mono-num font-semibold"
      />
      <select
        id={compact ? undefined : 'distribute-class-score-scope'}
        aria-label="Kapsam"
        data-testid="distribute-class-score-scope"
        value={scope}
        onChange={(e) =>
          handleScopeChange(e.target.value as DistributeScopeMode)
        }
        className="ink-input max-w-[180px] truncate px-2 py-1 text-xs font-semibold cursor-pointer"
      >
        <option value="current">{currentStudentOptionLabel}</option>
        <option value="all">Tümü ({classStudentsCount})</option>
        <option value="unscored">Bekleyen ({pendingStudentsCount})</option>
        <option value="selected">Seç ({selectedStudentIds.length})</option>
      </select>
      {scope === 'selected' && (
        <button
          type="button"
          onClick={() => setIsStudentPickerOpen(true)}
          data-testid="distribute-open-student-picker-btn"
          aria-label="Öğrenci seç"
          className="ink-btn-secondary px-2 py-1 text-xs font-mono-num font-semibold text-[var(--accent-stamp)] flex items-center gap-1 cursor-pointer"
        >
          <CheckSquare className="w-3.5 h-3.5" />
          <span>{selectedStudentIds.length}</span>
        </button>
      )}
      <button
        type="submit"
        data-testid="distribute-class-score-btn"
        disabled={isSubmitDisabled}
        className="ink-btn-primary px-3 py-1 disabled:opacity-40 text-xs font-semibold flex items-center gap-1 cursor-pointer whitespace-nowrap"
      >
        <span>Dağıt</span>
      </button>
      {canUndo && onUndo && (
        <button
          type="button"
          onClick={onUndo}
          data-testid="distribute-class-undo-btn"
          aria-label="Geri Al"
          className="ink-btn-secondary w-7 h-7 flex items-center justify-center cursor-pointer"
        >
          <RotateCcw className="w-3.5 h-3.5" />
        </button>
      )}
    </>
  );

  if (compact) {
    return (
      <>
        <form
          onSubmit={handleSubmit}
          data-testid="distribute-class-score-bar-compact"
          className="folio-inset inline-flex flex-wrap items-center gap-1.5 px-2 py-1"
        >
          {controls}
          {validationError && (
            <span
              role="alert"
              data-testid="distribute-class-score-error"
              className="ink-notice-carmine text-[11px] font-semibold px-1.5 py-0.5"
            >
              {validationError}
            </span>
          )}
        </form>
        {studentPickerModal}
      </>
    );
  }

  return (
    <div
      data-testid="distribute-class-score-bar"
      className="mt-3.5 pt-3 border-t border-[var(--ink-rule)] space-y-2"
    >
      <form
        onSubmit={handleSubmit}
        className="flex flex-wrap items-center gap-2"
      >
        {controls}
        {validationError && (
          <span
            role="alert"
            data-testid="distribute-class-score-error"
            className="ink-notice-carmine text-xs font-semibold px-2 py-0.5"
          >
            {validationError}
          </span>
        )}
      </form>

      {feedbackMessage && (
        <div
          role="status"
          aria-live="polite"
          data-testid="distribute-class-score-feedback"
          className="ink-notice-pine px-3 py-1.5 text-xs font-semibold flex items-center justify-between gap-2"
        >
          <div className="flex items-center gap-1.5">
            <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
            <span>{formatCompactError(feedbackMessage, 'Dağıtıldı')}</span>
          </div>
          {onDismissFeedback && (
            <button
              type="button"
              onClick={onDismissFeedback}
              aria-label="Kapat"
              className="p-0.5 hover:opacity-75 cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          )}
        </div>
      )}

      {studentPickerModal}
    </div>
  );
};
