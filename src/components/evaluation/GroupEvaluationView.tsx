import React, { useState, useMemo, useEffect } from 'react';
import {
  AlertCircle,
  ArrowLeft,
  ArrowRight,
  Check,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Clock,
  History,
  Plus,
  RotateCcw,
  Send,
  Shuffle,
  Sliders,
  Trash2,
  UserPlus,
  Users,
  X,
} from 'lucide-react';
import type { Student, StudentGroup } from '../../types.ts';
import {
  canApplyGroupScoresToMembers,
  createUniqueEntityId,
  findDuplicateGroupMemberships,
  getGroupProgressHistory,
  getSessionGroupsForClassroom,
  getSessionStudentsForClassroom,
  hasGroupEvaluationData,
  redistributeGroupsSafely,
} from '../../domain/index.ts';
import { CriterionFocusToolbar } from './RubricCriterionCard.tsx';
import {
  DualResultsStrip,
  EvaluationCriterionDeck,
  getPersonInitials,
} from './EvaluationSharedBlocks.tsx';
import type { EvaluationController } from './useEvaluationController.ts';

interface GroupEvaluationViewProps {
  controller: EvaluationController;
}

export const GroupEvaluationView: React.FC<GroupEvaluationViewProps> = ({
  controller,
}) => {
  const {
    activeSession,
    activeRubric,
    isDualRubric,
    sessions,
    rubricsById,
    students: allStudents,
    classStudents,
    classGroups,
    sessionClassrooms,
    activeClassroom,
    selectSessionClassroom,
    selectedGroup,
    selectGroup,
    cardViewMode,
    precisionScoringMode,
    togglePrecisionScoringMode,
    focusModeEnabled,
    setFocusModeEnabled,
    focusDisplayMode,
    setFocusDisplayMode,
    setFocusedCriterionIndex,
    toggleFocusModeForSheet,
    syncFocusToFirstUnscored,
    getFocusStepSummaryForSheet,
    advanceFocusAfterEdit,
    addGroup,
    replaceAllGroups,
    deleteGroup,
    toggleGroupMember,
    selectGroupCriterionLevel,
    setGroupDirectCriterionScore,
    clearGroupCriterionScore,
    resetGroupScores,
    updateGroupNote,
    applyGroupScoresToMembers,
    transferAllCompletedGroups,
    autoTransferGroupScores,
    toggleAutoTransferGroupScores,
    inspectStudentInIndividualMode,
    groupAppliedFeedback,
    lastAppliedGroupBanner,
    dismissLastAppliedGroupBanner,
    getStudentBreakdown,
    getStudentGroupSheet,
    getGroupSheet,
    getGroupLifecycle,
    getGroupEvaluationCalc,
    getCriterionValuesFromSheet,
  } = controller;

  const [showNewGroupForm, setShowNewGroupForm] = useState(false);
  const [newGroupName, setNewGroupName] = useState('');
  const [newGroupMemberIds, setNewGroupMemberIds] = useState<string[]>([]);
  const [groupFormError, setGroupFormError] = useState<string | null>(null);

  const [showRandomModal, setShowRandomModal] = useState(false);
  const [randomTargetSize, setRandomTargetSize] = useState(3);
  const [preserveScoredGroups, setPreserveScoredGroups] = useState(true);
  const [confirmOverwriteScoredGroups, setConfirmOverwriteScoredGroups] =
    useState(false);
  const [randomRedistributeWarning, setRandomRedistributeWarning] = useState<
    string | null
  >(null);

  const [showGroupHistory, setShowGroupHistory] = useState(false);
  const [showMemberPicker, setShowMemberPicker] = useState(false);
  const [memberSearchQuery, setMemberSearchQuery] = useState('');
  const [showPortraitGroupDrawer, setShowPortraitGroupDrawer] = useState(false);

  const effectiveClassId =
    activeClassroom?.id || activeSession?.classId || '';
  const effectiveGroups = classGroups;

  const selectedGroupSheet = useMemo(
    () => getGroupSheet(selectedGroup),
    [selectedGroup, getGroupSheet]
  );

  useEffect(() => {
    syncFocusToFirstUnscored(selectedGroupSheet);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedGroup?.id, activeRubric?.id]);

  const selectedGroupIndex = useMemo(
    () => effectiveGroups.findIndex((g) => g.id === selectedGroup?.id),
    [effectiveGroups, selectedGroup]
  );

  const prevGroup =
    selectedGroupIndex > 0 ? effectiveGroups[selectedGroupIndex - 1] : null;
  const nextGroup =
    selectedGroupIndex >= 0 && selectedGroupIndex < effectiveGroups.length - 1
      ? effectiveGroups[selectedGroupIndex + 1]
      : null;

  const evaluatedGroupsCount = useMemo(
    () => effectiveGroups.filter((g) => hasGroupEvaluationData(g)).length,
    [effectiveGroups]
  );

  const completedGroupsCount = useMemo(
    () =>
      activeRubric
        ? effectiveGroups.filter(
            (g) => canApplyGroupScoresToMembers(g, activeRubric).allowed
          ).length
        : 0,
    [effectiveGroups, activeRubric]
  );

  const unappliedCompletedGroupsCount = useMemo(
    () =>
      effectiveGroups.filter((g) => {
        const st = getGroupLifecycle(g);
        return st.state === 'completed_unapplied' && g.studentIds.length > 0;
      }).length,
    [effectiveGroups, getGroupLifecycle]
  );

  const groupHistory = useMemo(
    () =>
      getGroupProgressHistory(
        sessions,
        rubricsById,
        effectiveClassId,
        allStudents.length > 0 ? allStudents : classStudents
      ),
    [sessions, rubricsById, effectiveClassId, allStudents, classStudents]
  );

  const studentsById = useMemo(() => {
    const map: Record<string, Student> = {};
    for (const s of classStudents) map[s.id] = s;
    return map;
  }, [classStudents]);

  const assignedGroupByStudentId = useMemo(() => {
    const map: Record<string, { groupId: string; groupName: string }> = {};
    for (const g of effectiveGroups) {
      for (const sid of g.studentIds) {
        map[sid] = { groupId: g.id, groupName: g.name };
      }
    }
    return map;
  }, [effectiveGroups]);

  const filteredMemberCandidates = useMemo(() => {
    const q = memberSearchQuery.trim().toLocaleLowerCase('tr-TR');
    if (!q) return classStudents;
    return classStudents.filter(
      (s) =>
        s.fullName.toLocaleLowerCase('tr-TR').includes(q) ||
        s.studentNumber.toLocaleLowerCase('tr-TR').includes(q)
    );
  }, [classStudents, memberSearchQuery]);

  if (!activeSession || !activeRubric) return null;

  const activeGroupLifecycle = selectedGroup
    ? getGroupLifecycle(selectedGroup)
    : null;
  const activeGroupCalc = selectedGroup
    ? getGroupEvaluationCalc(selectedGroup)
    : null;
  const focusStepSummary = getFocusStepSummaryForSheet(selectedGroupSheet);

  const handleCreateGroup = (e: React.FormEvent) => {
    e.preventDefault();
    setGroupFormError(null);
    if (!newGroupName.trim()) {
      setGroupFormError('Ad');
      return;
    }

    const conflicts = findDuplicateGroupMemberships(
      effectiveGroups,
      newGroupMemberIds
    );
    if (conflicts.length > 0) {
      setGroupFormError(conflicts[0].existingGroupName);
      return;
    }

    const newGroup: StudentGroup = {
      id: createUniqueEntityId('grp'),
      name: newGroupName.trim(),
      classId: effectiveClassId,
      studentIds: newGroupMemberIds,
      criterionScores: {},
      scoreSheet: {},
      groupNote: '',
    };
    addGroup(newGroup);
    selectGroup(newGroup.id);
    setNewGroupName('');
    setNewGroupMemberIds([]);
    setShowNewGroupForm(false);
  };

  const handleGenerateBalancedRandom = () => {
    setRandomRedistributeWarning(null);
    const result = redistributeGroupsSafely(effectiveGroups, classStudents, {
      targetGroupSize: randomTargetSize,
      preserveEvaluatedGroups: preserveScoredGroups,
      allowOverwriteEvaluated: confirmOverwriteScoredGroups,
      classId: effectiveClassId,
    });

    if (result.blocked) {
      setRandomRedistributeWarning('Onayla');
      return;
    }

    if (result.groups.length > 0) {
      replaceAllGroups(result.groups);
      selectGroup(result.groups[result.groups.length - 1].id);
      setShowRandomModal(false);
      setConfirmOverwriteScoredGroups(false);
    }
  };

  return (
    <div className="space-y-4">
      {/* Compact Group Action Bar */}
      <div className="bg-white border border-slate-300 rounded-2xl p-3 space-y-2.5 shadow-xs">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-2">
            {activeClassroom && (
              <span
                data-testid="group-active-classroom-badge"
                className="px-2.5 py-1 rounded-lg bg-blue-50 border border-blue-200 text-xs font-bold text-blue-900 font-mono-num"
              >
                {activeClassroom.name} · {effectiveGroups.length}
              </span>
            )}

            {sessionClassrooms.length > 1 && (
              <div
                data-testid="group-view-class-switcher"
                className="flex flex-wrap items-center gap-1"
              >
                {sessionClassrooms.map((cls) => {
                  const isSelectedCls = activeClassroom?.id === cls.id;
                  const pool =
                    allStudents.length > 0 ? allStudents : classStudents;
                  const clsGroups = getSessionGroupsForClassroom(
                    activeSession.groups,
                    pool,
                    cls.id,
                    activeSession.classId
                  );
                  const clsStudents = getSessionStudentsForClassroom(
                    pool,
                    activeSession,
                    cls.id
                  );
                  return (
                    <button
                      key={cls.id}
                      type="button"
                      data-testid={`group-class-tab-${cls.id}`}
                      onClick={() => selectSessionClassroom(cls.id)}
                      className={`px-2.5 py-1 rounded-lg text-xs font-bold border transition-all flex items-center gap-1.5 cursor-pointer ${
                        isSelectedCls
                          ? 'bg-blue-900 text-white border-blue-950'
                          : 'bg-slate-50 text-slate-700 border-slate-300 hover:bg-slate-100'
                      }`}
                    >
                      <span>{cls.name}</span>
                      <span
                        className={`text-[10px] font-mono-num ${
                          isSelectedCls ? 'text-blue-200' : 'text-slate-500'
                        }`}
                      >
                        {clsGroups.length}/{clsStudents.length}
                      </span>
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-1.5 ml-auto">
            <button
              type="button"
              onClick={toggleAutoTransferGroupScores}
              aria-pressed={autoTransferGroupScores}
              aria-label="Otomatik aktarım"
              className={`px-2.5 py-1.5 text-xs font-bold rounded-xl border flex items-center gap-1.5 cursor-pointer min-h-[36px] transition-colors ${
                autoTransferGroupScores
                  ? 'bg-slate-900 text-white border-slate-950'
                  : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-50'
              }`}
            >
              <CheckCircle2
                className={`w-3.5 h-3.5 ${
                  autoTransferGroupScores ? 'text-blue-300' : 'text-slate-400'
                }`}
              />
              Oto
            </button>

            {completedGroupsCount > 0 && (
              <button
                type="button"
                onClick={transferAllCompletedGroups}
                aria-label="Grupları aktar"
                className={`px-2.5 py-1.5 text-xs font-bold rounded-xl border flex items-center gap-1.5 cursor-pointer min-h-[36px] transition-colors ${
                  unappliedCompletedGroupsCount > 0
                    ? 'bg-blue-900 text-white border-blue-950 hover:bg-blue-950 shadow-xs'
                    : 'bg-slate-100 text-slate-900 border-slate-300 hover:bg-slate-200'
                }`}
              >
                <Send className="w-3.5 h-3.5" />
                <span>Aktar</span>
                <span className="font-mono-num">
                  {unappliedCompletedGroupsCount > 0
                    ? unappliedCompletedGroupsCount
                    : completedGroupsCount}
                </span>
              </button>
            )}

            <button
              type="button"
              onClick={() => {
                setRandomRedistributeWarning(null);
                setShowRandomModal(!showRandomModal);
              }}
              aria-label="Rastgele dağıt"
              className={`px-2.5 py-1.5 text-xs font-bold rounded-xl border flex items-center gap-1.5 cursor-pointer min-h-[36px] ${
                showRandomModal
                  ? 'bg-slate-900 text-white border-slate-950'
                  : 'text-slate-800 bg-slate-100 hover:bg-slate-200 border-slate-300'
              }`}
            >
              <Shuffle className="w-3.5 h-3.5" />
              Dağıt
            </button>

            <button
              type="button"
              onClick={() => setShowGroupHistory(!showGroupHistory)}
              aria-label="Grup geçmişi"
              className={`px-2.5 py-1.5 text-xs font-bold rounded-xl border flex items-center gap-1.5 cursor-pointer min-h-[36px] font-mono-num ${
                showGroupHistory
                  ? 'bg-blue-900 text-white border-blue-950'
                  : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-50'
              }`}
            >
              <History className="w-3.5 h-3.5" />
              {groupHistory.length}
            </button>
          </div>
        </div>
      </div>

      {/* Balanced Random Group Drawer */}
      {showRandomModal && (
        <div className="bg-slate-100 border border-slate-300 rounded-2xl p-3.5 space-y-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-1.5">
              <Users className="w-4 h-4 text-slate-500" />
              {[2, 3, 4, 5].map((size) => (
                <button
                  key={size}
                  type="button"
                  onClick={() => setRandomTargetSize(size)}
                  className={`w-8 h-8 rounded-lg text-xs font-mono-num font-bold border cursor-pointer ${
                    randomTargetSize === size
                      ? 'bg-slate-900 text-white border-slate-950'
                      : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-50'
                  }`}
                >
                  {size}
                </button>
              ))}
            </div>

            {evaluatedGroupsCount > 0 && (
              <div className="flex flex-wrap items-center gap-2 text-xs">
                <label className="flex items-center gap-1 font-semibold text-slate-900 cursor-pointer">
                  <input
                    type="radio"
                    name="group-redistribute-mode"
                    checked={preserveScoredGroups}
                    onChange={() => {
                      setPreserveScoredGroups(true);
                      setRandomRedistributeWarning(null);
                    }}
                  />
                  Koru ({evaluatedGroupsCount})
                </label>
                <label className="flex items-center gap-1 font-semibold text-amber-900 cursor-pointer">
                  <input
                    type="radio"
                    name="group-redistribute-mode"
                    checked={!preserveScoredGroups}
                    onChange={() => setPreserveScoredGroups(false)}
                  />
                  Sıfırla
                </label>
                {!preserveScoredGroups && (
                  <label className="flex items-center gap-1 font-bold text-red-800 bg-white px-2 py-0.5 rounded border border-red-200 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={confirmOverwriteScoredGroups}
                      onChange={(e) =>
                        setConfirmOverwriteScoredGroups(e.target.checked)
                      }
                    />
                    Onayla
                  </label>
                )}
              </div>
            )}

            <div className="flex items-center gap-1.5 ml-auto">
              <button
                type="button"
                onClick={handleGenerateBalancedRandom}
                className="px-3 py-1.5 text-xs font-bold text-white bg-blue-900 hover:bg-blue-950 rounded-lg cursor-pointer"
              >
                Dağıt
              </button>
              <button
                type="button"
                onClick={() => setShowRandomModal(false)}
                aria-label="Kapat"
                className="p-1.5 text-slate-500 hover:text-slate-900 bg-white border border-slate-300 rounded-lg cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>

          {randomRedistributeWarning && (
            <div
              role="alert"
              className="p-2 rounded-lg bg-red-50 border border-red-200 text-red-900 text-xs font-semibold flex items-center gap-1.5"
            >
              <AlertCircle className="w-3.5 h-3.5 text-red-700 shrink-0" />
              <span>{randomRedistributeWarning}</span>
            </div>
          )}
        </div>
      )}

      {/* Group History */}
      {showGroupHistory && (
        <div className="bg-white border border-slate-300 rounded-2xl p-3.5 shadow-xs">
          {groupHistory.length === 0 ? (
            <div className="text-xs text-slate-400 py-3 text-center font-mono-num">
              —
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-3 gap-2.5">
              {groupHistory.map((item, idx) => (
                <div
                  key={`${item.sessionId}-${item.groupId}-${idx}`}
                  className="p-3 rounded-xl border border-slate-200 bg-slate-50/70 space-y-1 text-xs"
                >
                  <div className="flex items-center justify-between text-[11px] text-slate-500 font-mono-num">
                    <span>{item.date}</span>
                    <span>{item.memberCount}</span>
                  </div>
                  <div className="font-bold text-slate-900 truncate">
                    {item.groupName}
                  </div>
                  <div className="text-[11px] text-slate-500 truncate">
                    {item.sessionTitle}
                  </div>
                  <div className="pt-0.5 flex items-center justify-between">
                    <span className="font-mono-num font-bold text-blue-900">
                      {item.isComplete && item.scoreOutOf100 !== null
                        ? `${item.scoreOutOf100}/100`
                        : '—'}
                    </span>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Portrait Tablet Quick Group Switcher (< 1024px) */}
      <div className="lg:hidden bg-white border border-slate-200 rounded-xl p-2 shadow-xs flex items-center justify-between gap-2">
        <button
          type="button"
          disabled={!prevGroup}
          onClick={() => prevGroup && selectGroup(prevGroup.id)}
          aria-label="Önceki grup"
          className="min-h-[40px] w-10 rounded-lg border border-slate-200 bg-slate-50 text-slate-700 disabled:opacity-40 flex items-center justify-center cursor-pointer shrink-0"
        >
          <ChevronLeft className="w-4 h-4" />
        </button>

        <button
          type="button"
          onClick={() => setShowPortraitGroupDrawer(!showPortraitGroupDrawer)}
          className="flex-1 min-h-[40px] px-3 py-1.5 rounded-lg bg-slate-100 border border-slate-300 text-left flex items-center justify-between gap-2 cursor-pointer"
        >
          <span className="text-xs font-bold text-slate-900 truncate">
            {selectedGroup ? selectedGroup.name : '—'}
          </span>
          <span className="text-[11px] font-mono-num font-bold text-slate-600 shrink-0">
            {effectiveGroups.length > 0 ? selectedGroupIndex + 1 : 0}/
            {effectiveGroups.length}
          </span>
        </button>

        <button
          type="button"
          disabled={!nextGroup}
          onClick={() => nextGroup && selectGroup(nextGroup.id)}
          aria-label="Sonraki grup"
          className="min-h-[40px] w-10 rounded-lg border border-slate-200 bg-slate-50 text-slate-700 disabled:opacity-40 flex items-center justify-center cursor-pointer shrink-0"
        >
          <ChevronRight className="w-4 h-4" />
        </button>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        {/* Left: Visual Team Cards Deck */}
        <aside
          className={`${
            showPortraitGroupDrawer ? 'block' : 'hidden'
          } lg:block lg:col-span-4 xl:col-span-3 bg-white border border-slate-300 rounded-2xl p-3.5 space-y-3 shadow-xs lg:sticky lg:top-4`}
        >
          <div className="flex items-center justify-between border-b border-slate-200 pb-2.5">
            <span className="text-xs font-mono-num font-bold text-slate-600 flex items-center gap-1.5">
              <Users className="w-3.5 h-3.5 text-slate-500" />
              {effectiveGroups.length}
            </span>
            <button
              type="button"
              onClick={() => setShowNewGroupForm(!showNewGroupForm)}
              aria-label="Yeni grup"
              className="w-8 h-8 text-white bg-blue-900 hover:bg-blue-950 rounded-lg flex items-center justify-center cursor-pointer"
            >
              <Plus className="w-4 h-4" />
            </button>
          </div>

          {showNewGroupForm && (
            <form
              onSubmit={handleCreateGroup}
              className="p-3 rounded-xl bg-slate-50 border border-slate-200 space-y-2.5"
            >
              <input
                id="new-group-name"
                type="text"
                required
                value={newGroupName}
                onChange={(e) => setNewGroupName(e.target.value)}
                placeholder="Grup"
                aria-label="Grup adı"
                className="w-full px-3 py-2 text-xs bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-900"
              />

              <div className="max-h-36 overflow-y-auto space-y-1 bg-white p-1.5 rounded-lg border border-slate-200">
                {classStudents.map((stu) => {
                  const checked = newGroupMemberIds.includes(stu.id);
                  const existingGroup = assignedGroupByStudentId[stu.id];
                  return (
                    <label
                      key={stu.id}
                      className={`flex items-center justify-between gap-2 text-xs py-1 px-1.5 rounded-md ${
                        existingGroup
                          ? 'opacity-45 cursor-not-allowed bg-slate-50'
                          : 'hover:bg-slate-50 cursor-pointer'
                      }`}
                    >
                      <span className="flex items-center gap-1.5 min-w-0">
                        <input
                          type="checkbox"
                          disabled={Boolean(existingGroup)}
                          checked={checked}
                          onChange={() => {
                            setNewGroupMemberIds((prev) =>
                              prev.includes(stu.id)
                                ? prev.filter((id) => id !== stu.id)
                                : [...prev, stu.id]
                            );
                          }}
                          className="rounded border-slate-300 text-blue-900 focus:ring-blue-900"
                        />
                        <span className="font-mono-num text-[11px] text-slate-400">
                          {stu.studentNumber}
                        </span>
                        <span className="text-slate-800 font-medium truncate">
                          {stu.fullName}
                        </span>
                      </span>
                      {existingGroup && (
                        <span className="text-[10px] text-slate-400 truncate max-w-[68px]">
                          {existingGroup.groupName}
                        </span>
                      )}
                    </label>
                  );
                })}
              </div>

              {groupFormError && (
                <div className="text-xs text-red-700 font-semibold flex items-center gap-1">
                  <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                  {groupFormError}
                </div>
              )}

              <div className="flex items-center gap-1.5">
                <button
                  type="submit"
                  className="flex-1 py-1.5 text-xs font-bold text-white bg-blue-900 rounded-lg hover:bg-blue-950 cursor-pointer"
                >
                  Ekle
                </button>
                <button
                  type="button"
                  onClick={() => setShowNewGroupForm(false)}
                  className="px-2.5 py-1.5 text-xs font-medium text-slate-600 bg-white border border-slate-300 rounded-lg hover:bg-slate-100 cursor-pointer"
                >
                  İptal
                </button>
              </div>
            </form>
          )}

          {/* Visual Team Cards List */}
          <div className="space-y-2 max-h-[580px] overflow-y-auto pr-0.5">
            {effectiveGroups.length === 0 ? (
              <button
                type="button"
                onClick={() => setShowNewGroupForm(true)}
                className="w-full py-6 rounded-xl border border-dashed border-slate-300 text-slate-500 hover:border-blue-900 hover:text-blue-900 flex items-center justify-center gap-1.5 text-xs font-bold cursor-pointer"
              >
                <Plus className="w-4 h-4" />
                Grup
              </button>
            ) : null}
            {effectiveGroups.map((grp) => {
              const isSelected = selectedGroup?.id === grp.id;
              const lifecycle = getGroupLifecycle(grp);
              const memberStudents = grp.studentIds
                .map((id) => studentsById[id])
                .filter(Boolean);

              return (
                <div
                  key={grp.id}
                  onClick={() => {
                    selectGroup(grp.id);
                    setShowPortraitGroupDrawer(false);
                  }}
                  className={`p-3 rounded-xl border transition-all cursor-pointer space-y-2 ${
                    isSelected
                      ? 'bg-blue-50/90 border-2 border-blue-900 shadow-xs'
                      : lifecycle.state === 'applied'
                      ? 'bg-slate-50 border-slate-300 hover:bg-slate-100'
                      : lifecycle.state === 'completed_unapplied'
                      ? 'bg-white border-blue-800 hover:bg-slate-50'
                      : 'bg-white border-slate-200 hover:bg-slate-50'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="min-w-0">
                      <div className="text-sm font-bold text-slate-900 truncate">
                        {grp.name}
                      </div>
                    </div>

                    <div className="flex items-center gap-1 shrink-0">
                      {lifecycle.isComplete &&
                      lifecycle.finalScoreOutOf100 !== null ? (
                        <span
                          className={`font-mono-num text-xs font-bold px-2 py-0.5 rounded-md border ${
                            isSelected
                              ? 'bg-blue-900 text-white border-blue-950'
                              : 'bg-slate-100 text-slate-900 border-slate-300'
                          }`}
                        >
                          {lifecycle.finalScoreOutOf100}
                        </span>
                      ) : null}

                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          deleteGroup(grp.id);
                        }}
                        aria-label={`${grp.name} sil`}
                        className="p-1 text-slate-400 hover:text-red-600 rounded-md hover:bg-red-50 cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>

                  {memberStudents.length > 0 && (
                    <div className="flex flex-wrap items-center gap-1">
                      {memberStudents.map((stu) => (
                        <span
                          key={stu.id}
                          className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md bg-white border border-slate-200 text-[11px] font-medium text-slate-700"
                        >
                          <span className="w-4 h-4 rounded-full bg-slate-800 text-white text-[9px] font-bold flex items-center justify-center shrink-0">
                            {getPersonInitials(stu.fullName)}
                          </span>
                          <span className="truncate max-w-[105px]">
                            {stu.fullName}
                          </span>
                        </span>
                      ))}
                    </div>
                  )}

                  <div className="pt-1 border-t border-slate-200/70 flex items-center justify-between text-[11px] font-mono-num">
                    {lifecycle.state === 'applied' ? (
                      <span className="inline-flex items-center gap-1 font-bold text-slate-700">
                        <CheckCircle2 className="w-3.5 h-3.5 text-emerald-700" />
                        {lifecycle.appliedMemberCount}/{lifecycle.totalMemberCount}
                      </span>
                    ) : lifecycle.state === 'completed_unapplied' ? (
                      <span className="inline-flex items-center gap-1 font-bold text-blue-900">
                        <Send className="w-3 h-3" />
                        Aktar
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1 font-semibold text-slate-500">
                        <Clock className="w-3 h-3" />
                        {lifecycle.completedCriteriaCount}/
                        {lifecycle.totalCriteriaCount}
                      </span>
                    )}
                    <span className="text-slate-400">
                      {grp.studentIds.length}
                    </span>
                  </div>
                </div>
              );
            })}
          </div>
        </aside>

        {/* Right: Active Group Rubric Deck & Lifecycle Controls */}
        <div className="lg:col-span-8 xl:col-span-9 space-y-4">
          {lastAppliedGroupBanner && (
            <div
              role="status"
              aria-live="polite"
              className="bg-slate-900 text-white rounded-2xl px-4 py-2.5 shadow-sm border border-slate-800 flex items-center justify-between gap-3"
            >
              <div className="flex items-center gap-2 text-xs font-bold min-w-0">
                <CheckCircle2 className="w-4 h-4 text-blue-300 shrink-0" />
                <span className="truncate">
                  {lastAppliedGroupBanner.previousGroupName} →{' '}
                  {lastAppliedGroupBanner.memberCount}
                  {lastAppliedGroupBanner.appliedScoreOutOf100 !== null
                    ? ` · ${lastAppliedGroupBanner.appliedScoreOutOf100}`
                    : ''}
                </span>
              </div>

              <div className="flex items-center gap-1.5 shrink-0">
                {lastAppliedGroupBanner.previousGroupId !==
                  selectedGroup?.id && (
                  <button
                    type="button"
                    onClick={() => {
                      selectGroup(lastAppliedGroupBanner.previousGroupId);
                      dismissLastAppliedGroupBanner();
                    }}
                    aria-label="Önceki gruba dön"
                    className="p-1.5 rounded-lg bg-white text-slate-900 hover:bg-slate-100 cursor-pointer"
                  >
                    <ArrowLeft className="w-3.5 h-3.5" />
                  </button>
                )}
                <button
                  type="button"
                  onClick={dismissLastAppliedGroupBanner}
                  aria-label="Kapat"
                  className="p-1 text-slate-400 hover:text-white cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>
          )}

          {selectedGroup && activeGroupLifecycle && activeGroupCalc ? (
            <div className="bg-white border border-slate-200/90 rounded-2xl p-5 sm:p-6 space-y-5 shadow-xs">
              <div className="space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="flex items-center gap-2.5 min-w-0">
                    <h2 className="text-xl sm:text-2xl font-extrabold text-slate-900 tracking-tight truncate max-w-[300px] sm:max-w-[460px]">
                      {selectedGroup.name}
                    </h2>
                    <span className="font-mono-num text-xs font-bold px-2 py-0.5 rounded-md bg-slate-100 text-slate-600 shrink-0">
                      {selectedGroup.studentIds.length}
                    </span>
                  </div>

                  <div className="flex items-baseline gap-1 shrink-0 ml-auto">
                    <span className="font-mono-num text-2xl sm:text-3xl font-extrabold text-slate-900 tracking-tight">
                      {activeGroupLifecycle.finalScoreOutOf100 ??
                        activeGroupCalc.provisionalScoreOutOf100 ??
                        0}
                    </span>
                    <span className="font-mono-num text-xs font-medium text-slate-400">
                      /100
                    </span>
                  </div>
                </div>

                <div className="w-full h-1.5 bg-slate-100 rounded-full overflow-hidden">
                  <div
                    className="h-full bg-slate-900 rounded-full transition-all duration-300"
                    style={{
                      width: `${Math.max(
                        0,
                        Math.min(
                          100,
                          activeGroupLifecycle.completedCriteriaCount === 0
                            ? 0
                            : activeGroupLifecycle.finalScoreOutOf100 ??
                                activeGroupCalc.provisionalScoreOutOf100 ??
                                0
                        )
                      )}%`,
                    }}
                  />
                </div>

                <div
                  data-testid="group-evaluation-controls-toolbar"
                  className="flex flex-wrap items-center justify-between gap-2 pt-0.5"
                >
                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    <CriterionFocusToolbar
                      focusModeEnabled={focusModeEnabled}
                      onToggleFocusMode={() =>
                        toggleFocusModeForSheet(selectedGroupSheet)
                      }
                      focusDisplayMode={focusDisplayMode}
                      onChangeFocusDisplayMode={setFocusDisplayMode}
                    />
                  </div>

                  <div className="flex flex-wrap items-center gap-1.5 ml-auto">
                    <button
                      type="button"
                      onClick={() => setShowMemberPicker(!showMemberPicker)}
                      aria-label="Üyeler"
                      className={`px-2.5 py-1.5 rounded-xl text-xs font-bold flex items-center gap-1.5 border cursor-pointer min-h-[34px] font-mono-num ${
                        showMemberPicker
                          ? 'bg-slate-900 text-white border-slate-950'
                          : 'bg-white text-slate-800 border-slate-200 hover:bg-slate-50'
                      }`}
                    >
                      <UserPlus className="w-3.5 h-3.5" />
                      {selectedGroup.studentIds.length}
                    </button>

                    <button
                      type="button"
                      disabled={
                        selectedGroup.studentIds.length === 0 ||
                        !activeGroupLifecycle.isComplete
                      }
                      onClick={() =>
                        applyGroupScoresToMembers(selectedGroup, {
                          advanceToNextGroup: false,
                        })
                      }
                      className="px-3 py-1.5 rounded-xl bg-slate-900 hover:bg-slate-950 text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer min-h-[34px] disabled:opacity-40 disabled:cursor-not-allowed shadow-2xs"
                    >
                      <Send className="w-3.5 h-3.5" />
                      Aktar
                    </button>

                    <button
                      type="button"
                      onClick={togglePrecisionScoringMode}
                      aria-pressed={precisionScoringMode}
                      className={`px-2.5 py-1.5 rounded-xl text-xs font-bold flex items-center gap-1.5 border cursor-pointer min-h-[34px] ${
                        precisionScoringMode
                          ? 'bg-slate-900 text-white border-slate-950'
                          : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
                      }`}
                    >
                      <Sliders className="w-3.5 h-3.5" />
                      Hassas
                    </button>

                    <button
                      type="button"
                      onClick={() => resetGroupScores(selectedGroup.id)}
                      aria-label="Sıfırla"
                      className="w-8 h-[34px] rounded-xl border border-slate-200 text-slate-500 hover:text-rose-700 hover:bg-rose-50 flex items-center justify-center cursor-pointer"
                    >
                      <RotateCcw className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>

                {activeGroupLifecycle.dualResult && (
                  <DualResultsStrip
                    dualResult={activeGroupLifecycle.dualResult}
                    completedCriteriaCount={
                      activeGroupLifecycle.completedCriteriaCount
                    }
                    totalCriteriaCount={activeGroupLifecycle.totalCriteriaCount}
                  />
                )}
              </div>

              {/* Compact Group Members Chips / Collapsible Picker */}
              {(selectedGroup.studentIds.length > 0 || showMemberPicker) && (
                <div className="rounded-xl border border-slate-200/90 bg-slate-50/70 p-3 space-y-2.5">
                  {selectedGroup.studentIds.length > 0 && (
                    <div className="flex flex-wrap items-center gap-1.5">
                      {selectedGroup.studentIds.map((stuId) => {
                        const stu = studentsById[stuId];
                        if (!stu) return null;
                        return (
                          <button
                            key={stu.id}
                            type="button"
                            onClick={() =>
                              toggleGroupMember(selectedGroup.id, stu.id)
                            }
                            aria-label={`${stu.fullName} çıkar`}
                            className="px-2 py-1 rounded-lg bg-white border border-slate-200 text-slate-800 text-xs font-semibold flex items-center gap-1.5 hover:border-slate-400 cursor-pointer"
                          >
                            <span className="w-4 h-4 rounded-full bg-slate-900 text-white text-[9px] font-bold flex items-center justify-center">
                              {getPersonInitials(stu.fullName)}
                            </span>
                            <span>
                              {stu.studentNumber} {stu.fullName}
                            </span>
                            <X className="w-3 h-3 text-slate-400 hover:text-slate-700" />
                          </button>
                        );
                      })}
                    </div>
                  )}

                  {showMemberPicker && (
                    <div className="pt-2 border-t border-slate-200 space-y-2">
                      <input
                        type="search"
                        placeholder="Ara"
                        aria-label="Öğrenci ara"
                        value={memberSearchQuery}
                        onChange={(e) => setMemberSearchQuery(e.target.value)}
                        className="px-2.5 py-1 text-xs bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-slate-900 w-44"
                      />
                      <div className="flex flex-wrap gap-1.5 max-h-48 overflow-y-auto p-0.5">
                        {filteredMemberCandidates.map((stu) => {
                          const isMember = selectedGroup.studentIds.includes(
                            stu.id
                          );
                          const assignedOther =
                            assignedGroupByStudentId[stu.id] &&
                            assignedGroupByStudentId[stu.id].groupId !==
                              selectedGroup.id;

                          return (
                            <button
                              key={stu.id}
                              type="button"
                              disabled={Boolean(assignedOther)}
                              onClick={() =>
                                toggleGroupMember(selectedGroup.id, stu.id)
                              }
                              className={`px-2.5 py-1.5 rounded-lg text-xs font-semibold border transition-colors min-h-[34px] flex items-center gap-1.5 ${
                                isMember
                                  ? 'bg-slate-900 text-white border-slate-950 cursor-pointer'
                                  : assignedOther
                                  ? 'bg-slate-100 text-slate-400 border-slate-200 cursor-not-allowed'
                                  : 'bg-white text-slate-700 border-slate-200 hover:border-slate-900 hover:bg-slate-50 cursor-pointer'
                              }`}
                            >
                              <span>
                                {stu.studentNumber} {stu.fullName}
                              </span>
                              {assignedOther && (
                                <span className="text-[10px] opacity-75">
                                  ({assignedGroupByStudentId[stu.id].groupName})
                                </span>
                              )}
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  )}
                </div>
              )}

              {groupAppliedFeedback && (
                <div
                  role="status"
                  aria-live="polite"
                  className="px-3 py-2 rounded-xl bg-slate-100 border border-slate-300 text-slate-900 text-xs font-semibold flex items-center gap-2"
                >
                  <Check className="w-3.5 h-3.5 text-slate-900 shrink-0" />
                  {groupAppliedFeedback}
                </div>
              )}

              <EvaluationCriterionDeck
                rubric={activeRubric}
                sheet={selectedGroupSheet}
                isDualRubric={isDualRubric}
                viewMode={cardViewMode}
                precisionScoringMode={precisionScoringMode}
                focusModeEnabled={focusModeEnabled}
                focusDisplayMode={focusDisplayMode}
                focusStepSummary={focusStepSummary}
                onSelectFocusStep={setFocusedCriterionIndex}
                onExitFocusMode={() => setFocusModeEnabled(false)}
                getCriterionValues={getCriterionValuesFromSheet}
                onSelectLevel={(critId, pts, cIdx) => {
                  selectGroupCriterionLevel(critId, pts);
                  advanceFocusAfterEdit(selectedGroupSheet, cIdx, critId, {
                    type: 'level',
                    points: pts,
                  });
                }}
                onSetDirectScore={(critId, dPts, cIdx) => {
                  setGroupDirectCriterionScore(critId, dPts);
                  advanceFocusAfterEdit(selectedGroupSheet, cIdx, critId, {
                    type: 'direct',
                    directPoints: dPts,
                  });
                }}
                onClearScore={clearGroupCriterionScore}
              />

              {/* Inline Group Observation Note Input Bar */}
              <div className="bg-white border border-slate-200/90 rounded-xl px-3 py-2 flex items-center gap-2.5">
                <label htmlFor="group-obs-note" className="sr-only">
                  Not
                </label>
                <Users className="w-4 h-4 text-slate-400 shrink-0" />
                <input
                  id="group-obs-note"
                  type="text"
                  value={selectedGroup.groupNote}
                  onChange={(e) => updateGroupNote(e.target.value)}
                  placeholder="Not"
                  className="flex-1 px-2 py-1 text-xs sm:text-sm text-slate-800 bg-transparent focus:outline-none"
                />
              </div>

              {/* Group-to-Student Evaluation Transfer Table */}
              {selectedGroup.studentIds.length > 0 && (
                <div className="pt-1 space-y-2">
                  {activeGroupLifecycle.isComplete &&
                    activeGroupLifecycle.state !== 'applied' && (
                      <div className="flex justify-end">
                        <button
                          type="button"
                          onClick={() =>
                            applyGroupScoresToMembers(selectedGroup, {
                              advanceToNextGroup: false,
                            })
                          }
                          className="px-3 py-1.5 rounded-xl bg-slate-900 hover:bg-slate-950 text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer shadow-2xs"
                        >
                          <Send className="w-3.5 h-3.5" />
                          Aktar
                        </button>
                      </div>
                    )}

                  <div className="overflow-x-auto rounded-xl border border-slate-200">
                    <table className="w-full text-left border-collapse text-xs">
                      <thead className="bg-slate-50 border-b border-slate-200 text-slate-500 font-semibold">
                        <tr>
                          <th className="py-2 px-3">Öğrenci</th>
                          {activeRubric.criteria.map((c, idx) => (
                            <th
                              key={c.id}
                              className="py-2 px-2 text-center font-mono-num"
                            >
                              {String(idx + 1).padStart(2, '0')}
                            </th>
                          ))}
                          <th className="py-2 px-3 text-right">Puan</th>
                          <th className="py-2 px-2 text-center w-12" />
                          <th className="py-2 px-2 text-right w-10" />
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-200 bg-white">
                        {selectedGroup.studentIds.map((stuId) => {
                          const stu = studentsById[stuId];
                          if (!stu) return null;
                          const ev = activeSession.evaluations[stu.id];
                          const stuBreakdown = getStudentBreakdown(stu.id);
                          const grpCalc = stuBreakdown.groupCalc;
                          const memberGroupSheet = getStudentGroupSheet(stu.id);
                          const isTransferred =
                            grpCalc.isComplete &&
                            grpCalc.finalScoreOutOf100 !== null &&
                            (ev?.groupId === selectedGroup.id ||
                              ev?.evaluatedViaGroup === selectedGroup.name);

                          return (
                            <tr
                              key={stu.id}
                              className={
                                isTransferred
                                  ? 'bg-slate-50/70'
                                  : 'hover:bg-slate-50'
                              }
                            >
                              <td className="py-2 px-3 font-semibold text-slate-900">
                                <span className="font-mono-num text-slate-400 mr-1.5">
                                  {stu.studentNumber}
                                </span>
                                {stu.fullName}
                                {ev?.groupNote && isTransferred && (
                                  <div className="text-[11px] font-normal text-slate-500 truncate max-w-[200px]">
                                    {ev.groupNote}
                                  </div>
                                )}
                              </td>

                              {activeRubric.criteria.map((c) => {
                                const { selectedPoints, directPoints } =
                                  getCriterionValuesFromSheet(
                                    memberGroupSheet,
                                    c.id
                                  );
                                const shownVal =
                                  directPoints !== undefined
                                    ? `${directPoints}/${c.maxPoints ?? c.weight}`
                                    : selectedPoints !== undefined
                                    ? `${selectedPoints}`
                                    : '—';
                                return (
                                  <td
                                    key={c.id}
                                    className="py-2 px-2 text-center font-mono-num font-bold text-slate-800"
                                  >
                                    {isTransferred ? shownVal : '—'}
                                  </td>
                                );
                              })}

                              <td className="py-2 px-3 text-right font-mono-num">
                                {isTransferred &&
                                grpCalc.finalScoreOutOf100 !== null ? (
                                  grpCalc.dualResult ? (
                                    <div className="inline-flex items-center gap-1">
                                      <span className="px-1.5 py-0.5 rounded bg-slate-900 text-white font-bold text-[11px]">
                                        {
                                          grpCalc.dualResult
                                            .finalBookPresentationScoreOutOf100
                                        }
                                      </span>
                                      <span className="px-1.5 py-0.5 rounded bg-slate-700 text-white font-bold text-[11px]">
                                        {
                                          grpCalc.dualResult
                                            .finalSpeakingScoreOutOf100
                                        }
                                      </span>
                                    </div>
                                  ) : (
                                    <span className="px-2 py-0.5 rounded-md bg-slate-900 text-white font-bold">
                                      {grpCalc.finalScoreOutOf100}
                                    </span>
                                  )
                                ) : (
                                  <span className="text-slate-400">—</span>
                                )}
                              </td>

                              <td className="py-2 px-2 text-center">
                                {isTransferred ? (
                                  <Check className="w-3.5 h-3.5 text-emerald-700 stroke-[2.5] mx-auto" />
                                ) : activeGroupLifecycle.isComplete ? (
                                  <Send className="w-3.5 h-3.5 text-blue-800 mx-auto" />
                                ) : (
                                  <span className="text-[11px] font-mono-num text-slate-400">
                                    {activeGroupLifecycle.completedCriteriaCount}/
                                    {activeGroupLifecycle.totalCriteriaCount}
                                  </span>
                                )}
                              </td>

                              <td className="py-2 px-2 text-right">
                                <button
                                  type="button"
                                  onClick={() =>
                                    inspectStudentInIndividualMode(stu.id)
                                  }
                                  aria-label={`${stu.fullName} kartı`}
                                  className="p-1.5 rounded-lg bg-white border border-slate-200 hover:border-slate-900 text-slate-600 hover:text-slate-900 cursor-pointer"
                                >
                                  <ArrowRight className="w-3.5 h-3.5" />
                                </button>
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}

              {/* Bottom Navigation Footer Bar */}
              <div className="pt-3 border-t border-slate-200/80 flex items-center justify-between gap-4">
                <button
                  type="button"
                  disabled={!prevGroup}
                  onClick={() => {
                    if (prevGroup) {
                      selectGroup(prevGroup.id);
                      dismissLastAppliedGroupBanner();
                    }
                  }}
                  className="inline-flex items-center gap-1 text-xs sm:text-sm font-semibold text-slate-600 hover:text-slate-900 disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer py-1.5 px-1 transition-colors"
                >
                  <ChevronLeft className="w-4 h-4" />
                  <span>Önceki</span>
                </button>

                <button
                  type="button"
                  disabled={!nextGroup}
                  onClick={() => {
                    if (nextGroup) {
                      selectGroup(nextGroup.id);
                      dismissLastAppliedGroupBanner();
                    }
                  }}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-slate-900 hover:bg-slate-950 text-white text-xs sm:text-sm font-bold shadow-xs disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer transition-colors"
                >
                  <span>Sonraki</span>
                  <ChevronRight className="w-4 h-4" />
                </button>
              </div>
            </div>
          ) : null}
        </div>
      </div>
    </div>
  );
};
