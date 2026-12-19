import React from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  Check,
  MessageSquare,
  Zap,
} from 'lucide-react';
import { hasStudentObservationData } from '../../domain/index.ts';
import { getScoreLevelVisualTheme } from './RubricCriterionCard.tsx';
import { MechanicalScoreReadout } from './MechanicalScoreReadout.tsx';
import type { EvaluationController } from './useEvaluationController.ts';
import {
  formatCriterionTitle,
  formatLevelLabel,
  formatRubricTitle,
  formatStudentShortName,
} from '../../utils/compactUiText.ts';

interface MatrixEvaluationViewProps {
  controller: EvaluationController;
  distributeControl?: React.ReactNode;
  downloadControl?: React.ReactNode;
}

export const MatrixEvaluationView: React.FC<MatrixEvaluationViewProps> = ({
  controller,
  distributeControl,
  downloadControl,
}) => {
  const {
    activeSession,
    activeRubric,
    isDualRubric,
    classStudents,
    sessionClassrooms,
    activeClassroom,
    selectSessionClassroom,
    selectedStudentId,
    activeCriterionIndex,
    selectCell,
    exitFastMode,
    setStudentCriterionLevel,
    bulkAssignCriterion,
    openQuickNoteModal,
    getStudentBreakdown,
    getStudentEffectiveSheet,
    getCriterionValuesFromSheet,
    getLowScoreReminder,
  } = controller;

  if (!activeSession || !activeRubric) return null;

  const safeCriterionIdx = Math.min(
    activeCriterionIndex,
    Math.max(0, activeRubric.criteria.length - 1)
  );
  const currentCriterion = activeRubric.criteria[safeCriterionIdx];

  return (
    <div className="w-full px-3 sm:px-5 py-2">
      <div className="folio-sheet overflow-hidden flex flex-col h-[calc(100vh-76px)] min-h-[500px]">
        <div className="px-3.5 py-2.5 bg-[var(--paper-recessed)]/55 border-b border-[var(--ink-rule)] flex flex-wrap items-center justify-between gap-2 shrink-0">
          <div className="flex flex-wrap items-center gap-2.5">
            <button
              type="button"
              onClick={exitFastMode}
              aria-label="Geri"
              className="w-9 h-9 ink-btn-primary flex items-center justify-center cursor-pointer"
            >
              <ArrowLeft className="w-4 h-4" />
            </button>
            <div className="flex items-baseline gap-2 min-w-0 max-w-xs sm:max-w-md">
              {activeClassroom && (
                <span className="font-mono-num text-xs font-semibold text-[var(--ink-muted)] shrink-0">
                  {activeClassroom.name}
                </span>
              )}
              <h2 className="font-display text-base font-semibold text-[var(--ink-primary)] truncate">
                {formatRubricTitle(activeRubric.title)}
              </h2>
            </div>
            {sessionClassrooms.length > 1 && (
              <div
                data-testid="matrix-view-class-switcher"
                className="ink-segment-track flex items-center gap-0.5"
              >
                {sessionClassrooms.map((cls) => {
                  const isSelectedCls = activeClassroom?.id === cls.id;
                  return (
                    <button
                      key={cls.id}
                      type="button"
                      data-testid={`matrix-class-tab-${cls.id}`}
                      onClick={() => selectSessionClassroom(cls.id)}
                      className={`px-2.5 py-1 text-xs font-semibold transition-colors cursor-pointer ${
                        isSelectedCls ? 'ink-segment-active' : 'ink-segment-idle'
                      }`}
                    >
                      {cls.name}
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {distributeControl}
            {currentCriterion && (
              <div className="flex items-center gap-1 bg-[var(--paper-sheet)] border border-[var(--ink-rule)] rounded-[4px] px-2 py-1">
                <Zap className="w-3.5 h-3.5 text-[var(--accent-stamp)] shrink-0" />
                <span className="font-mono-num text-[11px] font-semibold text-[var(--ink-muted)] mr-0.5">
                  {String(safeCriterionIdx + 1).padStart(2, '0')}
                </span>
                {currentCriterion.levels.map((lvl) => {
                  const maxPts = Math.max(
                    ...currentCriterion.levels.map((l) => l.points),
                    1
                  );
                  const isThreeLevel =
                    currentCriterion.levels.length === 3 && maxPts === 2;
                  const theme = getScoreLevelVisualTheme(lvl.points, maxPts);
                  return (
                    <button
                      key={lvl.level}
                      type="button"
                      onClick={() =>
                        bulkAssignCriterion(
                          currentCriterion.id,
                          lvl.points,
                          true
                        )
                      }
                      className={`px-2 py-0.5 text-[11px] font-mono-num font-bold rounded-[3px] border transition-colors cursor-pointer ${theme.compactUnselected}`}
                    >
                      {isThreeLevel ? formatLevelLabel(lvl.label) : lvl.points}
                    </button>
                  );
                })}
              </div>
            )}

            {downloadControl}
          </div>
        </div>

        <div className="flex-1 overflow-auto">
          <table className="w-full text-left border-collapse min-w-[820px]">
            <thead className="sticky top-0 z-20 bg-[var(--paper-recessed)] border-b border-[var(--ink-rule-strong)] text-xs font-semibold text-[var(--ink-secondary)]">
              <tr>
                <th className="py-2.5 px-3 w-52 sticky left-0 bg-[var(--paper-recessed)] z-20 border-r border-[var(--ink-rule)]">
                  Öğrenci
                </th>
                {activeRubric.criteria.map((c, idx) => (
                  <th
                    key={c.id}
                    onClick={() => selectCell(selectedStudentId, idx)}
                    className={`py-2 px-2.5 min-w-[164px] border-r border-[var(--ink-rule)] cursor-pointer transition-colors ${
                      idx === safeCriterionIdx
                        ? 'bg-[var(--accent-stamp-soft)] text-[var(--ink-primary)] border-b-2 border-b-[var(--accent-stamp)]'
                        : 'hover:bg-[var(--paper-hover)]'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-1 text-[10px] font-mono-num text-[var(--ink-muted)]">
                      <span>{String(idx + 1).padStart(2, '0')}</span>
                      <span className="font-bold text-[var(--ink-primary)]">
                        {c.maxPoints ?? c.weight}
                      </span>
                    </div>
                    <div className="text-[var(--ink-primary)] font-semibold text-xs line-clamp-1">
                      {formatCriterionTitle(c.title)}
                    </div>
                  </th>
                ))}
                {isDualRubric ? (
                  <>
                    <th className="py-2.5 px-3 w-20 text-right bg-[var(--paper-recessed)] border-r border-[var(--ink-rule)]">
                      Kitap
                    </th>
                    <th className="py-2.5 px-3 w-20 text-right bg-[var(--paper-recessed)]">
                      Konuşma
                    </th>
                  </>
                ) : (
                  <th className="py-2.5 px-3 w-20 text-right bg-[var(--paper-recessed)]">
                    Puan
                  </th>
                )}
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--ink-rule)] text-xs">
              {classStudents.map((stu) => {
                const ev = activeSession.evaluations[stu.id];
                const breakdown = getStudentBreakdown(stu.id);
                const calc = breakdown.effectiveCalc;
                const activeSource = breakdown.activeSource;
                const sheet = getStudentEffectiveSheet(stu.id);
                const isActiveRow = stu.id === selectedStudentId;
                const lowScoreRem = getLowScoreReminder(stu.id);

                return (
                  <tr
                    key={stu.id}
                    className={`transition-colors ${
                      isActiveRow
                        ? 'bg-[var(--accent-stamp-soft)]/50'
                        : calc.isComplete
                        ? 'bg-[var(--paper-recessed)]/35 hover:bg-[var(--paper-hover)]'
                        : 'bg-[var(--paper-sheet)] hover:bg-[var(--paper-hover)]'
                    }`}
                  >
                    <td
                      onClick={() => selectCell(stu.id, safeCriterionIdx)}
                      className={`py-2 px-3 sticky left-0 z-10 border-r border-[var(--ink-rule)] cursor-pointer ${
                        isActiveRow
                          ? 'bg-[var(--paper-recessed)]'
                          : 'bg-[var(--paper-sheet)]'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-1.5">
                        <div className="truncate">
                          <span className="font-mono-num text-[11px] font-semibold text-[var(--ink-muted)] mr-1.5">
                            #{stu.studentNumber}
                          </span>
                          <span className="font-semibold text-[var(--ink-primary)]">
                            {formatStudentShortName(stu.fullName)}
                          </span>
                        </div>
                        <div className="flex items-center gap-1 shrink-0">
                          {lowScoreRem.shouldRemind && (
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                openQuickNoteModal(stu.id);
                              }}
                              data-testid="low-score-observation-reminder"
                              aria-label="Uyarı"
                              className="inline-flex items-center justify-center w-6 h-6 ink-notice-ochre cursor-pointer"
                            >
                              <AlertTriangle className="w-3 h-3" />
                            </button>
                          )}
                          {activeSource === 'group' &&
                            calc.completedCriteriaCount > 0 && (
                              <span className="px-1.5 py-0.5 rounded-[2px] text-[10px] font-bold bg-[var(--paper-recessed)] text-[var(--ink-secondary)] border border-[var(--ink-rule)]">
                                G
                              </span>
                            )}
                          {calc.isComplete && (
                            <span className="inline-flex items-center justify-center w-5 h-5 rounded-[2px] bg-[var(--accent-pine)] text-[#FAF6EE]">
                              <Check className="w-3 h-3" />
                            </span>
                          )}
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              openQuickNoteModal(stu.id);
                            }}
                            data-testid={`matrix-quick-note-icon-${stu.id}`}
                            aria-label={`${stu.fullName} not`}
                            className={`p-1 rounded-[3px] border transition-colors cursor-pointer relative ${
                              hasStudentObservationData(ev)
                                ? 'bg-[var(--ink-primary)] text-[var(--paper-sheet)] border-[var(--ink-primary)]'
                                : 'bg-[var(--paper-sheet)] text-[var(--ink-muted)] border-[var(--ink-rule)] hover:border-[var(--accent-stamp)] hover:text-[var(--accent-stamp)]'
                            }`}
                          >
                            <MessageSquare className="w-3 h-3" />
                          </button>
                        </div>
                      </div>
                    </td>

                    {activeRubric.criteria.map((c, colIdx) => {
                      const { selectedPoints, directPoints, hasScore } =
                        getCriterionValuesFromSheet(sheet, c.id);
                      const hasDirect = directPoints !== undefined;
                      const isTargetCell =
                        isActiveRow && colIdx === safeCriterionIdx;
                      const maxLvlPts = Math.max(
                        ...c.levels.map((l) => l.points),
                        1
                      );
                      const isThreeLevel =
                        c.levels.length === 3 && maxLvlPts === 2;

                      return (
                        <td
                          key={c.id}
                          onClick={() => selectCell(stu.id, colIdx)}
                          className={`py-1.5 px-2 border-r border-[var(--ink-rule-soft)] ${
                            isTargetCell
                              ? 'ring-2 ring-inset ring-[var(--accent-stamp)] bg-[var(--accent-stamp-soft)]/50'
                              : hasScore
                              ? 'bg-[var(--accent-pine-soft)]/55'
                              : ''
                          }`}
                        >
                          <div className="flex items-center gap-1">
                            {hasDirect && (
                              <span className="px-1.5 py-1 rounded-[3px] bg-[var(--ink-primary)] text-[var(--paper-sheet)] font-mono-num text-[11px] font-bold shrink-0">
                                {directPoints}
                              </span>
                            )}
                            {c.levels.map((lvl) => {
                              const active =
                                !hasDirect && selectedPoints === lvl.points;
                              const lvlTheme = getScoreLevelVisualTheme(
                                lvl.points,
                                maxLvlPts
                              );
                              return (
                                <button
                                  key={lvl.level}
                                  type="button"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    selectCell(stu.id, colIdx);
                                    setStudentCriterionLevel(
                                      stu.id,
                                      c.id,
                                      lvl.points
                                    );
                                  }}
                                  className={`flex-1 min-w-[26px] py-1 px-1 rounded-[3px] font-mono-num text-[11px] font-bold mech-key cursor-pointer min-h-[28px] border ${
                                    active
                                      ? 'bg-[var(--accent-pine)] text-[#FAF6EE] border-[var(--accent-pine)]'
                                      : lvlTheme.compactUnselected
                                  }`}
                                >
                                  {isThreeLevel
                                    ? formatLevelLabel(lvl.label)
                                    : lvl.points}
                                </button>
                              );
                            })}
                          </div>
                        </td>
                      );
                    })}

                    {calc.dualResult ? (
                      <>
                        <td className="py-2 px-3 text-right font-mono-num border-r border-[var(--ink-rule-soft)]">
                          {calc.dualResult.isBookPresentationComplete &&
                          calc.dualResult.finalBookPresentationScoreOutOf100 !==
                            null ? (
                            <span className="font-bold text-[#FAF6EE] bg-[var(--accent-stamp)] px-2 py-0.5 rounded-[3px]">
                              {
                                calc.dualResult
                                  .finalBookPresentationScoreOutOf100
                              }
                            </span>
                          ) : calc.completedCriteriaCount > 0 ? (
                            <span className="text-[11px] font-semibold text-[var(--ink-secondary)]">
                              {calc.completedCriteriaCount}/
                              {calc.totalCriteriaCount}
                            </span>
                          ) : (
                            <span className="text-[var(--ink-faint)]">—</span>
                          )}
                        </td>
                        <td className="py-2 px-3 text-right font-mono-num">
                          {calc.dualResult.isSpeakingComplete &&
                          calc.dualResult.finalSpeakingScoreOutOf100 !==
                            null ? (
                            <span className="font-bold text-[var(--paper-sheet)] bg-[var(--ink-primary)] px-2 py-0.5 rounded-[3px]">
                              {calc.dualResult.finalSpeakingScoreOutOf100}
                            </span>
                          ) : calc.dualResult.completedSpeakingCount > 0 ? (
                            <span className="text-[11px] font-semibold text-[var(--ink-secondary)]">
                              {calc.dualResult.completedSpeakingCount}/
                              {calc.dualResult.totalSpeakingCount}
                            </span>
                          ) : (
                            <span className="text-[var(--ink-faint)]">—</span>
                          )}
                        </td>
                      </>
                    ) : (
                      <td className="py-2 px-3 text-right font-mono-num">
                        {calc.isComplete &&
                        calc.finalScoreOutOf100 !== null ? (
                          <span
                            className={`font-bold px-2 py-0.5 rounded-[3px] inline-flex items-center transition-colors duration-150 ${
                              calc.finalScoreOutOf100 === 100
                                ? 'bg-[var(--accent-pine)] text-[#FAF6EE]'
                                : 'bg-[var(--ink-primary)] text-[var(--paper-sheet)]'
                            }`}
                          >
                            <MechanicalScoreReadout
                              value={calc.finalScoreOutOf100}
                              resetKey={stu.id}
                              isPerfectSeal={calc.finalScoreOutOf100 === 100}
                            />
                          </span>
                        ) : calc.completedCriteriaCount > 0 ? (
                          <span className="text-[11px] font-semibold text-[var(--ink-secondary)]">
                            {calc.completedCriteriaCount}/
                            {calc.totalCriteriaCount}
                          </span>
                        ) : (
                          <span className="text-[var(--ink-faint)]">—</span>
                        )}
                      </td>
                    )}
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};
