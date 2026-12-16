import React, { useState, useMemo, useEffect } from 'react';
import {
  AlertCircle,
  ArrowLeft,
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
      setGroupFormError('Lütfen grup adını girin.');
      return;
    }

    const conflicts = findDuplicateGroupMemberships(
      effectiveGroups,
      newGroupMemberIds
    );
    if (conflicts.length > 0) {
      setGroupFormError(
        `Seçilen öğrencilerden bazıları zaten başka bir grupta yer alıyor (${conflicts[0].existingGroupName}).`
      );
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
      setRandomRedistributeWarning(
        result.warning ||
          'Puanlanmış grupların üzerine yazmak için onay kutusunu işaretleyin.'
      );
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
      {/* Top Group Action Bar */}
      <div className="bg-white border border-slate-300 rounded-2xl p-3.5 space-y-3 shadow-xs">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="text-sm font-bold text-slate-900 flex items-center gap-2">
              <Users className="w-4 h-4 text-blue-900" />
              Grup Değerlendirmesi
            </h2>
            {activeClassroom && (
              <span
                data-testid="group-active-classroom-badge"
                className="px-2.5 py-0.5 rounded-lg bg-blue-50 border border-blue-200 text-xs font-bold text-blue-900"
              >
                {activeClassroom.name} ({classStudents.length} Öğrenci ·{' '}
                {effectiveGroups.length} Takım)
              </span>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={toggleAutoTransferGroupScores}
              aria-pressed={autoTransferGroupScores}
              title="Grup değerlendirmesinin tüm ölçütleri tamamlandığında puan ve gözlem notunu gruptaki öğrencilere otomatik aktarır"
              className={`px-3 py-1.5 text-xs font-bold rounded-xl border flex items-center gap-1.5 cursor-pointer min-h-[38px] transition-colors ${
                autoTransferGroupScores
                  ? 'bg-slate-800 text-white border-slate-900'
                  : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-50'
              }`}
            >
              <CheckCircle2
                className={`w-3.5 h-3.5 ${
                  autoTransferGroupScores ? 'text-blue-300' : 'text-slate-400'
                }`}
              />
              Otomatik Öğrenciye Aktarım:{' '}
              {autoTransferGroupScores ? 'Açık' : 'Kapalı'}
            </button>

            {completedGroupsCount > 0 && (
              <button
                type="button"
                onClick={transferAllCompletedGroups}
                className={`px-3 py-1.5 text-xs font-bold rounded-xl border flex items-center gap-1.5 cursor-pointer min-h-[38px] transition-colors ${
                  unappliedCompletedGroupsCount > 0
                    ? 'bg-blue-900 text-white border-blue-950 hover:bg-blue-950 shadow-xs'
                    : 'bg-slate-100 text-slate-900 border-slate-300 hover:bg-slate-200'
                }`}
              >
                <Send className="w-3.5 h-3.5" />
                {unappliedCompletedGroupsCount > 0
                  ? `Tamamlanan ${unappliedCompletedGroupsCount} Grubu Öğrencilere Aktar`
                  : `Tüm Tamamlanan Grupları Öğrencilere Eşitle (${completedGroupsCount})`}
              </button>
            )}

            <button
              type="button"
              onClick={() => {
                setRandomRedistributeWarning(null);
                setShowRandomModal(!showRandomModal);
              }}
              className="px-3 py-1.5 text-xs font-bold text-slate-800 bg-slate-100 hover:bg-slate-200 border border-slate-300 rounded-xl flex items-center gap-1.5 cursor-pointer min-h-[38px]"
            >
              <Shuffle className="w-3.5 h-3.5" />
              Dengeli Rastgele Grup Oluştur
            </button>

            <button
              type="button"
              onClick={() => setShowGroupHistory(!showGroupHistory)}
              className={`px-3 py-1.5 text-xs font-bold rounded-xl border flex items-center gap-1.5 cursor-pointer min-h-[38px] ${
                showGroupHistory
                  ? 'bg-blue-900 text-white border-blue-950'
                  : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-50'
              }`}
            >
              <History className="w-3.5 h-3.5" />
              Grup Dönemsel Geçmişi ({groupHistory.length})
            </button>
          </div>
        </div>

        {/* Multi-Classroom Session Switcher inside Group Mode */}
        {sessionClassrooms.length > 1 && (
          <div
            data-testid="group-view-class-switcher"
            className="pt-2.5 border-t border-slate-200 flex flex-wrap items-center justify-between gap-2"
          >
            <span className="text-xs font-bold text-slate-600">
              Sınıf Bazlı Grup Değerlendirmesi (Şube Seçin):
            </span>
            <div className="flex flex-wrap items-center gap-1.5">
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
                    className={`px-3 py-1.5 rounded-xl text-xs font-bold border transition-all flex items-center gap-1.5 cursor-pointer ${
                      isSelectedCls
                        ? 'bg-blue-900 text-white border-blue-950 shadow-2xs'
                        : 'bg-slate-50 text-slate-700 border-slate-300 hover:bg-slate-100'
                    }`}
                  >
                    <span>{cls.name}</span>
                    <span
                      className={`text-[10px] font-mono-num px-1.5 py-0.5 rounded-md ${
                        isSelectedCls
                          ? 'bg-blue-800 text-blue-100'
                          : 'bg-white text-slate-600 border border-slate-200'
                      }`}
                    >
                      {clsGroups.length} grup · {clsStudents.length} öğr.
                    </span>
                  </button>
                );
              })}
            </div>
          </div>
        )}
      </div>

      {/* Balanced Random Group Modal/Drawer */}
      {showRandomModal && (
        <div className="bg-slate-100 border border-slate-300 rounded-2xl p-4 space-y-3">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="text-sm font-bold text-slate-900">
              Dengeli Rastgele Grup Dağıtımı ({classStudents.length} Öğrenci)
            </div>
            <div className="flex flex-wrap items-center gap-2 shrink-0">
              <label
                htmlFor="rand-group-size"
                className="text-xs font-bold text-slate-900"
              >
                Grup Başına Öğrenci:
              </label>
              <select
                id="rand-group-size"
                value={randomTargetSize}
                onChange={(e) => setRandomTargetSize(Number(e.target.value))}
                className="px-2.5 py-1.5 text-xs font-bold bg-white border border-slate-300 rounded-lg"
              >
                <option value={2}>2 Kişilik Eşli Gruplar</option>
                <option value={3}>3 Kişilik Takımlar</option>
                <option value={4}>4 Kişilik Takımlar</option>
                <option value={5}>5 Kişilik Takımlar</option>
              </select>
              <button
                type="button"
                onClick={handleGenerateBalancedRandom}
                className="px-3.5 py-1.5 text-xs font-bold text-white bg-blue-900 hover:bg-blue-950 rounded-lg cursor-pointer"
              >
                Grupları Dağıt
              </button>
              <button
                type="button"
                onClick={() => setShowRandomModal(false)}
                className="px-2.5 py-1.5 text-xs font-medium text-slate-600 bg-white border border-slate-300 rounded-lg cursor-pointer"
              >
                Kapat
              </button>
            </div>
          </div>

          {evaluatedGroupsCount > 0 && (
            <div className="pt-2 border-t border-slate-200 flex flex-wrap items-center justify-between gap-3 text-xs">
              <div className="flex flex-wrap items-center gap-4">
                <label className="flex items-center gap-1.5 font-semibold text-slate-900 cursor-pointer">
                  <input
                    type="radio"
                    name="group-redistribute-mode"
                    checked={preserveScoredGroups}
                    onChange={() => {
                      setPreserveScoredGroups(true);
                      setRandomRedistributeWarning(null);
                    }}
                  />
                  Puanlanmış {evaluatedGroupsCount} Grubu Koru, Kalan Öğrencileri
                  Dağıt (Önerilen)
                </label>

                <label className="flex items-center gap-1.5 font-semibold text-amber-900 cursor-pointer">
                  <input
                    type="radio"
                    name="group-redistribute-mode"
                    checked={!preserveScoredGroups}
                    onChange={() => setPreserveScoredGroups(false)}
                  />
                  Tüm Grupları Baştan Oluştur
                </label>
              </div>

              {!preserveScoredGroups && (
                <label className="flex items-center gap-1.5 font-bold text-red-800 bg-white px-2.5 py-1 rounded border border-red-200 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={confirmOverwriteScoredGroups}
                    onChange={(e) =>
                      setConfirmOverwriteScoredGroups(e.target.checked)
                    }
                  />
                  Puanlanmış grupların sıfırlanacağını onaylıyorum
                </label>
              )}
            </div>
          )}

          {randomRedistributeWarning && (
            <div
              role="alert"
              className="p-2.5 rounded-lg bg-red-50 border border-red-200 text-red-900 text-xs font-semibold flex items-center gap-2"
            >
              <AlertCircle className="w-4 h-4 text-red-700 shrink-0" />
              <span>{randomRedistributeWarning}</span>
            </div>
          )}
        </div>
      )}

      {/* Longitudinal Group Evaluation History */}
      {showGroupHistory && (
        <div className="bg-white border border-slate-300 rounded-2xl p-4 space-y-3 shadow-xs">
          <div className="flex items-center justify-between border-b border-slate-200 pb-2">
            <h3 className="text-sm font-bold text-slate-900">
              Grup Değerlendirme Geçmişi
            </h3>
          </div>
          {groupHistory.length === 0 ? (
            <p className="text-xs text-slate-500 py-4 text-center">
              Bu sınıfa ait geçmiş grup değerlendirme kaydı bulunmuyor.
            </p>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
              {groupHistory.map((item, idx) => (
                <div
                  key={`${item.sessionId}-${item.groupId}-${idx}`}
                  className="p-3 rounded-xl border border-slate-200 bg-slate-50/70 space-y-1 text-xs"
                >
                  <div className="flex items-center justify-between text-[11px] text-slate-500 font-mono-num">
                    <span>{item.date}</span>
                    <span>{item.memberCount} Üye</span>
                  </div>
                  <div className="font-bold text-slate-900">
                    {item.groupName}
                  </div>
                  <div className="text-[11px] text-slate-600 truncate">
                    {item.sessionTitle}
                  </div>
                  <div className="pt-1 flex items-center justify-between">
                    <span className="font-mono-num font-bold text-blue-900">
                      {item.isComplete && item.scoreOutOf100 !== null
                        ? `${item.scoreOutOf100} / 100`
                        : 'Taslak (Eksik Ölçüt)'}
                    </span>
                    <span className="text-[10px] font-semibold px-2 py-0.5 rounded bg-white border border-slate-200 text-slate-700">
                      {item.performanceLabel}
                    </span>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Portrait Tablet Quick Group Switcher (< 1024px) */}
      <div className="lg:hidden bg-white border border-slate-200 rounded-xl p-2.5 shadow-xs flex items-center justify-between gap-2">
        <button
          type="button"
          disabled={!prevGroup}
          onClick={() => prevGroup && selectGroup(prevGroup.id)}
          className="min-h-[42px] px-3 rounded-lg border border-slate-200 bg-slate-50 text-xs font-bold text-slate-700 disabled:opacity-40 flex items-center gap-1 cursor-pointer shrink-0"
        >
          <ChevronLeft className="w-4 h-4" />
          Önceki
        </button>

        <button
          type="button"
          onClick={() => setShowPortraitGroupDrawer(!showPortraitGroupDrawer)}
          className="flex-1 min-h-[42px] px-3 py-1.5 rounded-lg bg-slate-100 border border-slate-300 text-left flex items-center justify-between gap-2 cursor-pointer"
        >
          <div className="min-w-0">
            <div className="text-[11px] font-bold text-blue-900">
              Takım Seçici (
              {effectiveGroups.length > 0 ? selectedGroupIndex + 1 : 0}/
              {effectiveGroups.length})
            </div>
            <div className="text-xs font-bold text-slate-900 truncate">
              {selectedGroup ? selectedGroup.name : 'Grup Seçin'}
            </div>
          </div>
          <span className="text-xs font-bold text-blue-900 bg-white px-2.5 py-1 rounded-md border border-slate-300 shrink-0">
            {showPortraitGroupDrawer ? 'Listeyi Kapat' : 'Takımlar'}
          </span>
        </button>

        <button
          type="button"
          disabled={!nextGroup}
          onClick={() => nextGroup && selectGroup(nextGroup.id)}
          className="min-h-[42px] px-3 rounded-lg border border-slate-200 bg-slate-50 text-xs font-bold text-slate-700 disabled:opacity-40 flex items-center gap-1 cursor-pointer shrink-0"
        >
          Sıradaki
          <ChevronRight className="w-4 h-4" />
        </button>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        {/* Left: Visual Team Cards Deck */}
        <aside
          className={`${
            showPortraitGroupDrawer ? 'block' : 'hidden'
          } lg:block lg:col-span-4 xl:col-span-3 bg-white border border-slate-300 rounded-2xl p-4 space-y-4 shadow-xs lg:sticky lg:top-4`}
        >
          <div className="flex items-center justify-between border-b border-slate-200 pb-3">
            <h3 className="text-sm font-bold text-slate-900">
              Çalışma Takımları ({effectiveGroups.length})
              {activeClassroom ? ` · ${activeClassroom.name}` : ''}
            </h3>
            <button
              type="button"
              onClick={() => setShowNewGroupForm(!showNewGroupForm)}
              className="px-3 py-1.5 text-xs font-bold text-white bg-blue-900 hover:bg-blue-950 rounded-xl flex items-center gap-1 cursor-pointer min-h-[36px]"
            >
              <Plus className="w-3.5 h-3.5" />
              Yeni Grup
            </button>
          </div>

          {showNewGroupForm && (
            <form
              onSubmit={handleCreateGroup}
              className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 space-y-3"
            >
              <div>
                <label
                  htmlFor="new-group-name"
                  className="block text-xs font-semibold text-slate-700 mb-1"
                >
                  Grup Adı / Proje Başlığı
                </label>
                <input
                  id="new-group-name"
                  type="text"
                  required
                  value={newGroupName}
                  onChange={(e) => setNewGroupName(e.target.value)}
                  placeholder="Örn: Grup 4: Yenilenebilir Enerji"
                  className="w-full px-3 py-2 text-xs bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-900"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Üyeleri Seçin (Başka grupta olmayanlar)
                </label>
                <div className="max-h-36 overflow-y-auto space-y-1 bg-white p-2 rounded-lg border border-slate-200">
                  {classStudents.map((stu) => {
                    const checked = newGroupMemberIds.includes(stu.id);
                    const existingGroup = assignedGroupByStudentId[stu.id];
                    return (
                      <label
                        key={stu.id}
                        className={`flex items-center justify-between gap-2 text-xs py-1.5 px-2 rounded-md ${
                          existingGroup
                            ? 'opacity-50 cursor-not-allowed bg-slate-50'
                            : 'hover:bg-slate-50 cursor-pointer'
                        }`}
                      >
                        <span className="flex items-center gap-2">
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
                            #{stu.studentNumber}
                          </span>
                          <span className="text-slate-800 font-medium">
                            {stu.fullName}
                          </span>
                        </span>
                        {existingGroup && (
                          <span className="text-[10px] font-semibold text-slate-500">
                            {existingGroup.groupName}
                          </span>
                        )}
                      </label>
                    );
                  })}
                </div>
              </div>

              {groupFormError && (
                <div className="text-xs text-red-700 font-semibold flex items-center gap-1">
                  <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                  {groupFormError}
                </div>
              )}

              <div className="flex items-center gap-2">
                <button
                  type="submit"
                  className="flex-1 py-2 text-xs font-bold text-white bg-blue-900 rounded-lg hover:bg-blue-950 cursor-pointer"
                >
                  Grubu Oluştur
                </button>
                <button
                  type="button"
                  onClick={() => setShowNewGroupForm(false)}
                  className="px-3 py-2 text-xs font-medium text-slate-600 bg-white border border-slate-300 rounded-lg hover:bg-slate-100 cursor-pointer"
                >
                  İptal
                </button>
              </div>
            </form>
          )}

          {/* Visual Team Cards List */}
          <div className="space-y-2.5 max-h-[580px] overflow-y-auto pr-0.5">
            {effectiveGroups.length === 0 ? (
              <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 text-xs text-slate-600 text-center space-y-2">
                <p>
                  {activeClassroom?.name || 'Bu şube'} için henüz çalışma grubu
                  oluşturulmadı.
                </p>
                <button
                  type="button"
                  onClick={() => setShowNewGroupForm(true)}
                  className="px-3 py-1.5 rounded-lg bg-blue-900 text-white font-bold hover:bg-blue-950 cursor-pointer"
                >
                  + İlk Grubu Oluştur
                </button>
              </div>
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
                  className={`p-3.5 rounded-2xl border transition-all cursor-pointer space-y-2.5 ${
                    isSelected
                      ? 'bg-blue-50/90 border-2 border-blue-900 shadow-xs'
                      : lifecycle.state === 'applied'
                      ? 'bg-slate-50 border-slate-300 hover:bg-slate-100'
                      : lifecycle.state === 'completed_unapplied'
                      ? 'bg-white border-blue-800 hover:bg-slate-50'
                      : 'bg-white border-slate-200 hover:bg-slate-50'
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="text-sm font-bold text-slate-900 truncate">
                        {grp.name}
                      </div>
                      <div className="text-xs text-slate-500 mt-0.5 font-mono-num">
                        {grp.studentIds.length} üye ·{' '}
                        {lifecycle.completedCriteriaCount}/
                        {lifecycle.totalCriteriaCount} ölçüt
                      </div>
                    </div>

                    <div className="flex items-center gap-1.5 shrink-0">
                      {lifecycle.isComplete &&
                      lifecycle.finalScoreOutOf100 !== null ? (
                        <span
                          className={`font-mono-num text-xs font-bold px-2.5 py-0.5 rounded-lg border ${
                            isSelected
                              ? 'bg-blue-900 text-white border-blue-950'
                              : 'bg-slate-100 text-slate-900 border-slate-300'
                          }`}
                        >
                          {lifecycle.finalScoreOutOf100} Puan
                        </span>
                      ) : null}

                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          deleteGroup(grp.id);
                        }}
                        aria-label={`${grp.name} grubunu sil`}
                        className="p-1.5 text-slate-400 hover:text-red-600 rounded-lg hover:bg-red-50 cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>

                  {memberStudents.length > 0 ? (
                    <div className="flex flex-wrap items-center gap-1.5">
                      {memberStudents.map((stu) => (
                        <span
                          key={stu.id}
                          className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-white border border-slate-200 text-[11px] font-medium text-slate-700"
                        >
                          <span className="w-4 h-4 rounded-full bg-slate-800 text-white text-[9px] font-bold flex items-center justify-center shrink-0">
                            {getPersonInitials(stu.fullName)}
                          </span>
                          <span className="truncate max-w-[115px]">
                            {stu.fullName}
                          </span>
                        </span>
                      ))}
                    </div>
                  ) : (
                    <div className="text-[11px] italic text-amber-800 bg-amber-50/80 px-2 py-1 rounded-lg border border-amber-200">
                      Henüz üye atanmadı
                    </div>
                  )}

                  <div className="pt-1 border-t border-slate-200/70 flex items-center justify-between gap-2">
                    {lifecycle.state === 'applied' ? (
                      <span className="inline-flex items-center gap-1.5 text-[11px] font-bold text-slate-800 bg-slate-200/80 px-2.5 py-1 rounded-lg border border-slate-300">
                        <CheckCircle2 className="w-3.5 h-3.5 text-slate-700" />
                        Üyelere Uygulandı ({lifecycle.appliedMemberCount}/
                        {lifecycle.totalMemberCount})
                      </span>
                    ) : lifecycle.state === 'completed_unapplied' ? (
                      <span className="inline-flex items-center gap-1.5 text-[11px] font-bold text-white bg-blue-900 px-2.5 py-1 rounded-lg border border-blue-950">
                        <Send className="w-3 h-3 text-blue-200" />
                        Tamamlandı · Üyelere Uygulanmayı Bekliyor
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-slate-700 bg-slate-100 px-2.5 py-1 rounded-lg border border-slate-300">
                        <Clock className="w-3 h-3 text-slate-500" />
                        Puanlanıyor ({lifecycle.completedCriteriaCount}/
                        {lifecycle.totalCriteriaCount} Ölçüt)
                      </span>
                    )}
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
              className="bg-slate-900 text-white rounded-2xl p-3.5 shadow-sm border border-slate-800 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3"
            >
              <div className="flex items-center gap-2.5">
                <CheckCircle2 className="w-5 h-5 text-blue-300 shrink-0" />
                <div>
                  <div className="text-xs sm:text-sm font-bold">
                    {lastAppliedGroupBanner.previousGroupName} puanları{' '}
                    {lastAppliedGroupBanner.memberCount} üyeye uygulandı
                    {lastAppliedGroupBanner.appliedScoreOutOf100 !== null
                      ? ` (${lastAppliedGroupBanner.appliedScoreOutOf100} / 100)`
                      : ''}
                  </div>
                  {lastAppliedGroupBanner.nextGroupName && (
                    <div className="text-[11px] text-slate-300">
                      Sıradaki gruba geçildi:{' '}
                      {lastAppliedGroupBanner.nextGroupName}
                    </div>
                  )}
                </div>
              </div>

              <div className="flex items-center gap-2 shrink-0">
                {lastAppliedGroupBanner.previousGroupId !==
                  selectedGroup?.id && (
                  <button
                    type="button"
                    onClick={() => {
                      selectGroup(lastAppliedGroupBanner.previousGroupId);
                      dismissLastAppliedGroupBanner();
                    }}
                    className="px-3.5 py-2 rounded-xl bg-white text-slate-900 text-xs font-bold hover:bg-slate-100 flex items-center gap-1.5 cursor-pointer shadow-xs"
                  >
                    <ArrowLeft className="w-3.5 h-3.5" />
                    {lastAppliedGroupBanner.previousGroupName} Grubuna Dön
                  </button>
                )}
                <button
                  type="button"
                  onClick={dismissLastAppliedGroupBanner}
                  aria-label="Grup bildirimini kapat"
                  className="p-1.5 text-slate-400 hover:text-white cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>
          )}

          {selectedGroup && activeGroupLifecycle && activeGroupCalc ? (
            <div className="bg-white border border-slate-200/90 rounded-2xl p-5 sm:p-7 space-y-5 shadow-xs">
              <div className="space-y-3.5">
                <div className="flex flex-wrap items-center justify-between gap-4">
                  <div className="flex flex-wrap items-center gap-3 min-w-0">
                    <h2
                      className="text-xl sm:text-2xl font-extrabold text-slate-900 tracking-tight truncate max-w-[260px] sm:max-w-[380px] md:max-w-[480px]"
                      title={selectedGroup.name}
                    >
                      {selectedGroup.name}
                    </h2>
                    <span className="font-mono-num text-sm font-medium text-slate-500 shrink-0">
                      • {selectedGroup.studentIds.length} Öğrenci
                    </span>
                    <span className="px-3 py-1 rounded-lg bg-slate-100 text-slate-700 text-xs font-semibold border border-slate-200/80 truncate max-w-[260px]">
                      {activeSession.title || activeRubric.title}
                    </span>
                  </div>

                  <div className="flex items-baseline gap-2 shrink-0 ml-auto">
                    <span className="text-xs sm:text-sm font-medium text-slate-500">
                      Toplam Puan:
                    </span>
                    <span className="font-mono-num text-2xl sm:text-3xl font-extrabold text-slate-900 tracking-tight">
                      {activeGroupLifecycle.finalScoreOutOf100 ??
                        activeGroupCalc.provisionalScoreOutOf100 ??
                        0}
                    </span>
                    <span className="font-mono-num text-sm font-medium text-slate-400">
                      / 100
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
                      className={`px-3 py-1.5 rounded-xl text-xs font-bold flex items-center gap-1.5 border cursor-pointer min-h-[34px] ${
                        showMemberPicker
                          ? 'bg-slate-900 text-white border-slate-950'
                          : 'bg-white text-slate-800 border-slate-200 hover:bg-slate-50'
                      }`}
                    >
                      <UserPlus className="w-3.5 h-3.5" />
                      {showMemberPicker
                        ? 'Üye Seçiciyi Kapat'
                        : `Üye Ekle / Düzenle (${selectedGroup.studentIds.length})`}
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
                      <Users className="w-3.5 h-3.5" />
                      {activeGroupLifecycle.state === 'applied'
                        ? `Tekrar Aktar (${selectedGroup.studentIds.length})`
                        : `Üyelere Aktar (${selectedGroup.studentIds.length})`}
                    </button>

                    <button
                      type="button"
                      onClick={togglePrecisionScoringMode}
                      aria-pressed={precisionScoringMode}
                      className={`px-3 py-1.5 rounded-xl text-xs font-bold flex items-center gap-1.5 border cursor-pointer min-h-[34px] ${
                        precisionScoringMode
                          ? 'bg-slate-900 text-white border-slate-950'
                          : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
                      }`}
                    >
                      <Sliders className="w-3.5 h-3.5" />
                      Hassas Puan
                    </button>

                    <button
                      type="button"
                      onClick={() => resetGroupScores(selectedGroup.id)}
                      title="Grup Puanlarını Sıfırla"
                      className="px-2.5 py-1.5 rounded-xl border border-slate-200 text-xs font-semibold text-slate-600 hover:text-rose-700 hover:bg-rose-50 flex items-center gap-1 cursor-pointer min-h-[34px]"
                    >
                      <RotateCcw className="w-3.5 h-3.5" />
                      Sıfırla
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
                      <span className="text-[11px] font-bold text-slate-500 mr-1">
                        Üyeler:
                      </span>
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
                            title="Gruptan çıkarmak için dokunun"
                            className="px-2.5 py-1 rounded-xl bg-white border border-slate-200 text-slate-800 text-xs font-semibold flex items-center gap-1.5 hover:border-slate-400 cursor-pointer"
                          >
                            <span className="w-4 h-4 rounded-full bg-slate-900 text-white text-[9px] font-bold flex items-center justify-center">
                              {getPersonInitials(stu.fullName)}
                            </span>
                            <span>
                              #{stu.studentNumber} {stu.fullName}
                            </span>
                            <X className="w-3 h-3 text-slate-400 hover:text-slate-700" />
                          </button>
                        );
                      })}
                    </div>
                  )}

                  {showMemberPicker && (
                    <div className="pt-2 border-t border-slate-200 space-y-2">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-[11px] font-bold text-slate-600">
                          Sınıf Listesinden Üye Seçin (Başka grupta olanlar
                          kilitlidir):
                        </span>
                        <input
                          type="search"
                          placeholder="Öğrenci ara..."
                          value={memberSearchQuery}
                          onChange={(e) => setMemberSearchQuery(e.target.value)}
                          className="px-2.5 py-1 text-xs bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-slate-900 w-44"
                        />
                      </div>
                      <div className="flex flex-wrap gap-1.5 max-h-48 overflow-y-auto p-1">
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
                              title={
                                assignedOther
                                  ? `Zaten ${assignedGroupByStudentId[stu.id].groupName} üyesi`
                                  : undefined
                              }
                              className={`px-3 py-1.5 rounded-xl text-xs font-semibold border transition-colors min-h-[36px] flex items-center gap-1.5 ${
                                isMember
                                  ? 'bg-slate-900 text-white border-slate-950 cursor-pointer'
                                  : assignedOther
                                  ? 'bg-slate-100 text-slate-400 border-slate-200 cursor-not-allowed'
                                  : 'bg-white text-slate-700 border-slate-200 hover:border-slate-900 hover:bg-slate-50 cursor-pointer'
                              }`}
                            >
                              <span>
                                {isMember ? '✓ ' : '+ '}#{stu.studentNumber}{' '}
                                {stu.fullName}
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
                  className="p-3 rounded-xl bg-slate-100 border border-slate-300 text-slate-900 text-xs font-semibold flex items-center gap-2"
                >
                  <Check className="w-4 h-4 text-slate-900 shrink-0" />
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
              <div className="bg-white border border-slate-200/90 rounded-2xl px-4 py-3 flex items-center gap-3 shadow-2xs">
                <label htmlFor="group-obs-note" className="sr-only">
                  Grup Gözlem Notu
                </label>
                <Users className="w-4 h-4 text-slate-400 shrink-0" />
                <input
                  id="group-obs-note"
                  type="text"
                  value={selectedGroup.groupNote}
                  onChange={(e) => updateGroupNote(e.target.value)}
                  placeholder="Gözlem notu ekleyin..."
                  className="flex-1 px-3.5 py-2 text-xs sm:text-sm text-slate-800 bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-slate-900"
                />
                <span className="text-xs font-medium text-slate-400 shrink-0">
                  Kaydedildi
                </span>
              </div>

              {/* Group-to-Student Evaluation Transfer Table */}
              {selectedGroup.studentIds.length > 0 && (
                <div className="pt-2 space-y-2.5">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                    <h3 className="text-xs font-bold text-slate-700 flex items-center gap-1.5">
                      <Users className="w-3.5 h-3.5 text-slate-500" />
                      Gruptaki Öğrencilere Aktarılan Değerlendirme Özeti (
                      {selectedGroup.studentIds.length} Öğrenci)
                    </h3>

                    {activeGroupLifecycle.isComplete &&
                      activeGroupLifecycle.state !== 'applied' && (
                        <button
                          type="button"
                          onClick={() =>
                            applyGroupScoresToMembers(selectedGroup, {
                              advanceToNextGroup: false,
                            })
                          }
                          className="px-3 py-1.5 rounded-xl bg-slate-900 hover:bg-slate-950 text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer shrink-0 shadow-2xs"
                        >
                          <Send className="w-3.5 h-3.5" />
                          Şimdi Öğrencilere Aktar
                        </button>
                      )}
                  </div>

                  <div className="overflow-x-auto rounded-xl border border-slate-200">
                    <table className="w-full text-left border-collapse text-xs">
                      <thead className="bg-slate-50 border-b border-slate-200 text-slate-600 font-semibold">
                        <tr>
                          <th className="py-2.5 px-3">Gruptaki Öğrenci</th>
                          {activeRubric.criteria.map((c, idx) => (
                            <th
                              key={c.id}
                              className="py-2.5 px-2.5 text-center font-mono-num"
                              title={c.title}
                            >
                              Ö{idx + 1} (%{c.weight})
                            </th>
                          ))}
                          <th className="py-2.5 px-3 text-right">
                            Aktarılan Grup Notu
                          </th>
                          <th className="py-2.5 px-3">Aktarım Durumu</th>
                          <th className="py-2.5 px-3 text-right">İşlem</th>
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
                              <td className="py-2.5 px-3 font-semibold text-slate-900">
                                <span className="font-mono-num text-slate-400 mr-1.5">
                                  #{stu.studentNumber}
                                </span>
                                {stu.fullName}
                                {ev?.groupNote && isTransferred && (
                                  <div className="text-[11px] font-normal text-slate-500 truncate max-w-[220px]">
                                    Not: &ldquo;{ev.groupNote}&rdquo;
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
                                    ? `${selectedPoints}P`
                                    : '—';
                                return (
                                  <td
                                    key={c.id}
                                    className="py-2.5 px-2.5 text-center font-mono-num font-bold text-slate-800"
                                  >
                                    {isTransferred ? shownVal : '—'}
                                  </td>
                                );
                              })}

                              <td className="py-2.5 px-3 text-right font-mono-num">
                                {isTransferred &&
                                grpCalc.finalScoreOutOf100 !== null ? (
                                  grpCalc.dualResult ? (
                                    <div className="inline-flex flex-col items-end gap-0.5">
                                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-slate-900 text-white font-bold text-[11px]">
                                        Kitap:{' '}
                                        {
                                          grpCalc.dualResult
                                            .finalBookPresentationScoreOutOf100
                                        }{' '}
                                        / 100
                                      </span>
                                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-slate-800 text-white font-bold text-[11px]">
                                        Konuşma:{' '}
                                        {
                                          grpCalc.dualResult
                                            .finalSpeakingScoreOutOf100
                                        }{' '}
                                        / 100
                                      </span>
                                    </div>
                                  ) : (
                                    <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-lg bg-slate-900 text-white font-bold">
                                      {grpCalc.finalScoreOutOf100} / 100
                                    </span>
                                  )
                                ) : (
                                  <span className="text-slate-400">—</span>
                                )}
                              </td>

                              <td className="py-2.5 px-3">
                                {isTransferred ? (
                                  <span className="inline-flex items-center gap-1 text-[11px] font-bold text-slate-800 bg-slate-100 px-2 py-0.5 rounded-md border border-slate-300">
                                    <Check className="w-3 h-3 text-slate-900 stroke-[2.5]" />
                                    Öğrenciye Aktarıldı
                                  </span>
                                ) : activeGroupLifecycle.isComplete ? (
                                  <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-slate-800 bg-slate-100 px-2 py-0.5 rounded-md border border-slate-200">
                                    Aktarım Bekliyor
                                  </span>
                                ) : (
                                  <span className="inline-flex items-center gap-1 text-[11px] text-slate-700 bg-slate-100 px-2 py-0.5 rounded-md border border-slate-300">
                                    Grup Puanlanıyor (
                                    {
                                      activeGroupLifecycle.completedCriteriaCount
                                    }
                                    /{activeGroupLifecycle.totalCriteriaCount})
                                  </span>
                                )}
                              </td>

                              <td className="py-2.5 px-3 text-right">
                                <button
                                  type="button"
                                  onClick={() =>
                                    inspectStudentInIndividualMode(stu.id)
                                  }
                                  className="px-2.5 py-1 rounded-lg bg-white border border-slate-300 hover:border-slate-900 hover:text-slate-900 text-[11px] font-bold text-slate-700 cursor-pointer"
                                >
                                  Öğrenci Kartı →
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
              <div className="pt-4 border-t border-slate-200/80 flex items-center justify-between gap-4">
                <button
                  type="button"
                  disabled={!prevGroup}
                  onClick={() => {
                    if (prevGroup) {
                      selectGroup(prevGroup.id);
                      dismissLastAppliedGroupBanner();
                    }
                  }}
                  className="inline-flex items-center gap-1.5 text-xs sm:text-sm font-semibold text-slate-600 hover:text-slate-900 disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer py-2 px-1 transition-colors"
                >
                  <ChevronLeft className="w-4 h-4" />
                  <span>Önceki Grup</span>
                </button>

                <div className="inline-flex items-center gap-2 text-xs font-medium text-slate-500">
                  <span className="w-2 h-2 rounded-full bg-emerald-500" />
                  <span>Otomatik Kaydedildi</span>
                </div>

                <button
                  type="button"
                  disabled={!nextGroup}
                  onClick={() => {
                    if (nextGroup) {
                      selectGroup(nextGroup.id);
                      dismissLastAppliedGroupBanner();
                    }
                  }}
                  className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-slate-900 hover:bg-slate-950 text-white text-xs sm:text-sm font-bold shadow-xs disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer transition-colors"
                >
                  <span>Sonraki Grup</span>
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
