import type {
  DualEvaluationResult,
  EvaluationSession,
  Rubric,
  Student,
  StudentEvaluation,
  StudentGroup,
} from '../types.ts';
import {
  areScoreSheetsEqualForRubric,
  clearGroupScoreSheetOnMemberEvaluation,
  evaluateGroupScoreSheet,
  evaluateRubricSheet,
  extractGroupScoreSheet,
  extractScoreSheet,
  extractStudentScoreSheets,
  writeGroupScoreSheetToMemberEvaluation,
  writeScoreSheetToGroup,
} from '../scoring/index.ts';
import {
  createUniqueEntityId,
  getEffectiveSessionRubric,
  isScoreAssigned,
} from './rubricMigration.ts';
import { recordSessionUndoEntry } from './sessions.ts';

/**
 * Checks whether a group's evaluation is complete and eligible to be applied to its member students.
 */
export function canApplyGroupScoresToMembers(
  group: StudentGroup | null | undefined,
  rubric?: Rubric
): {
  allowed: boolean;
  completedCriteriaCount: number;
  totalCriteriaCount: number;
  reason?: string;
} {
  if (!group) {
    return {
      allowed: false,
      completedCriteriaCount: 0,
      totalCriteriaCount: rubric?.criteria?.length || 0,
      reason: 'Geçerli bir grup seçilmedi.',
    };
  }

  if (!Array.isArray(group.studentIds) || group.studentIds.length === 0) {
    return {
      allowed: false,
      completedCriteriaCount: 0,
      totalCriteriaCount: rubric?.criteria?.length || 0,
      reason: 'Grupta henüz üye öğrenci bulunmuyor.',
    };
  }

  if (rubric) {
    const calc = evaluateGroupScoreSheet(rubric, group);
    if (!calc.isComplete) {
      return {
        allowed: false,
        completedCriteriaCount: calc.completedCriteriaCount,
        totalCriteriaCount: calc.totalCriteriaCount,
        reason: `Eksik grup değerlendirmesi (${calc.completedCriteriaCount}/${calc.totalCriteriaCount} ölçüt) üyelere uygulanamaz. Lütfen tüm ölçütleri tamamlayın.`,
      };
    }
    return {
      allowed: true,
      completedCriteriaCount: calc.completedCriteriaCount,
      totalCriteriaCount: calc.totalCriteriaCount,
    };
  }

  const groupSheet = extractGroupScoreSheet(group);
  const assignedCount = Object.keys(groupSheet).length;

  const levelEntries = Object.entries(group.criterionScores || {});
  const directEntries = Object.entries(group.directCriterionScores || {});
  const hasExplicitUnscored =
    !group.scoreSheet &&
    (levelEntries.some(
      ([k, v]) => !isScoreAssigned(v) && !isScoreAssigned(group.directCriterionScores?.[k])
    ) ||
      directEntries.some(
        ([k, v]) => !isScoreAssigned(v) && !isScoreAssigned(group.criterionScores?.[k])
      ));

  if (assignedCount === 0 || hasExplicitUnscored) {
    return {
      allowed: false,
      completedCriteriaCount: assignedCount,
      totalCriteriaCount: Math.max(assignedCount, levelEntries.length, directEntries.length, 1),
      reason: 'Eksik grup değerlendirmesi üyelere uygulanamaz.',
    };
  }

  return {
    allowed: true,
    completedCriteriaCount: assignedCount,
    totalCriteriaCount: assignedCount,
  };
}

/**
 * Propagates a group's canonical CriterionScoreSheet and observation note to all member students.
 */
export function applyGroupScoresToMembers(
  currentEvaluations: Record<string, StudentEvaluation>,
  group: StudentGroup,
  timestampIso: string,
  rubric?: Rubric
): Record<string, StudentEvaluation> {
  const eligibility = canApplyGroupScoresToMembers(group, rubric);
  if (!eligibility.allowed) {
    return currentEvaluations;
  }

  const groupSheet = extractGroupScoreSheet(group);
  const updated: Record<string, StudentEvaluation> = { ...currentEvaluations };

  for (const studentId of group.studentIds) {
    const existing = updated[studentId];
    updated[studentId] = writeGroupScoreSheetToMemberEvaluation(
      existing,
      studentId,
      group,
      groupSheet,
      {
        timestampIso,
        activeScoreSource: 'group',
      }
    );
  }

  return updated;
}

export type GroupLifecycleState =
  | 'in_progress'
  | 'completed_unapplied'
  | 'applied';

export interface GroupLifecycleStatus {
  state: GroupLifecycleState;
  shortLabel: string;
  label: string;
  completedCriteriaCount: number;
  totalCriteriaCount: number;
  isComplete: boolean;
  finalScoreOutOf100: number | null;
  performanceLabel: string;
  appliedMemberCount: number;
  totalMemberCount: number;
  hasStaleMemberScores: boolean;
  dualResult?: DualEvaluationResult;
}

/**
 * Computes the explicit 3-stage lifecycle status for a group evaluation using canonical score sheets.
 */
export function getGroupLifecycleStatus(
  rubric: Rubric,
  group: StudentGroup,
  evaluations: Record<string, StudentEvaluation>
): GroupLifecycleStatus {
  const groupSheet = extractGroupScoreSheet(group);
  const calc = evaluateRubricSheet(rubric, groupSheet);
  const totalMemberCount = group.studentIds.length;
  let appliedMemberCount = 0;
  let membersWithAnyGroupScore = 0;

  for (const stuId of group.studentIds) {
    const ev = evaluations[stuId];
    if (!ev) continue;

    const { groupSheet: memberGroupSheet, groupHasScores } =
      extractStudentScoreSheets(ev);

    const hasAnyReflected =
      groupHasScores || Boolean(ev.groupNote && ev.groupNote.trim());

    if (hasAnyReflected) {
      membersWithAnyGroupScore += 1;
    }

    const matchesGroupIdentity =
      ev.groupId === group.id || ev.evaluatedViaGroup === group.name;
    if (!matchesGroupIdentity || calc.completedCriteriaCount === 0) {
      continue;
    }

    const allCriteriaMatch = areScoreSheetsEqualForRubric(
      rubric,
      groupSheet,
      memberGroupSheet
    );

    const grpNoteClean = (group.groupNote || '').trim();
    const stuNoteClean = (ev.groupNote || '').trim();
    if (allCriteriaMatch && grpNoteClean === stuNoteClean) {
      appliedMemberCount += 1;
    }
  }

  const hasStaleMemberScores =
    membersWithAnyGroupScore > 0 && appliedMemberCount < totalMemberCount;

  if (!calc.isComplete) {
    return {
      state: 'in_progress',
      shortLabel: 'Puanlanıyor',
      label: `Puanlanıyor (${calc.completedCriteriaCount}/${calc.totalCriteriaCount} Ölçüt)`,
      completedCriteriaCount: calc.completedCriteriaCount,
      totalCriteriaCount: calc.totalCriteriaCount,
      isComplete: false,
      finalScoreOutOf100: null,
      performanceLabel: calc.performanceLabel,
      appliedMemberCount,
      totalMemberCount,
      hasStaleMemberScores,
      dualResult: calc.dualResult,
    };
  }

  if (totalMemberCount > 0 && appliedMemberCount === totalMemberCount) {
    return {
      state: 'applied',
      shortLabel: 'Üyelere Uygulandı',
      label: `Üyelere Uygulandı (${appliedMemberCount}/${totalMemberCount} Üye)`,
      completedCriteriaCount: calc.completedCriteriaCount,
      totalCriteriaCount: calc.totalCriteriaCount,
      isComplete: true,
      finalScoreOutOf100: calc.finalScoreOutOf100,
      performanceLabel: calc.performanceLabel,
      appliedMemberCount,
      totalMemberCount,
      hasStaleMemberScores: false,
      dualResult: calc.dualResult,
    };
  }

  return {
    state: 'completed_unapplied',
    shortLabel: 'Tamamlandı',
    label:
      totalMemberCount === 0
        ? 'Tamamlandı (Gruba Üye Ekleyin)'
        : hasStaleMemberScores
        ? 'Tamamlandı (Güncellemeyi Üyelere Uygulayın)'
        : 'Tamamlandı (Üyelere Uygulanmayı Bekliyor)',
    completedCriteriaCount: calc.completedCriteriaCount,
    totalCriteriaCount: calc.totalCriteriaCount,
    isComplete: true,
    finalScoreOutOf100: calc.finalScoreOutOf100,
    performanceLabel: calc.performanceLabel,
    appliedMemberCount,
    totalMemberCount,
    hasStaleMemberScores,
    dualResult: calc.dualResult,
  };
}

export function getNextPendingGroup(
  groups: StudentGroup[],
  evaluations: Record<string, StudentEvaluation>,
  rubric: Rubric,
  currentGroupId: string
): StudentGroup | null {
  if (groups.length === 0) return null;
  const currentIdx = groups.findIndex((g) => g.id === currentGroupId);

  for (let i = currentIdx + 1; i < groups.length; i++) {
    const g = groups[i];
    const status = getGroupLifecycleStatus(rubric, g, evaluations);
    if (status.state !== 'applied') {
      return g;
    }
  }

  for (let i = 0; i <= currentIdx && i < groups.length; i++) {
    const g = groups[i];
    if (g.id === currentGroupId) continue;
    const status = getGroupLifecycleStatus(rubric, g, evaluations);
    if (status.state !== 'applied') {
      return g;
    }
  }

  return null;
}

export function hasGroupEvaluationData(group: StudentGroup): boolean {
  const hasScores = Object.keys(extractGroupScoreSheet(group)).length > 0;
  const hasNote = Boolean(group.groupNote && group.groupNote.trim().length > 0);
  const hasApplied = Boolean(group.lastAppliedAt);
  return hasScores || hasNote || hasApplied;
}

export function resolveGroupClassId(
  group: StudentGroup,
  studentsOrMap: Student[] | Record<string, Student> | Map<string, Student>,
  fallbackClassId = ''
): string {
  if (group.classId && group.classId.trim()) {
    return group.classId.trim();
  }
  const lookup = (stuId: string): Student | undefined => {
    if (Array.isArray(studentsOrMap)) {
      return studentsOrMap.find((s) => s.id === stuId);
    }
    if (studentsOrMap instanceof Map) {
      return studentsOrMap.get(stuId);
    }
    return studentsOrMap[stuId];
  };
  for (const stuId of group.studentIds || []) {
    const stu = lookup(stuId);
    if (stu?.classId) {
      return stu.classId;
    }
  }
  return fallbackClassId;
}

export function getSessionGroupsForClassroom(
  groups: StudentGroup[],
  students: Student[],
  targetClassId: string,
  fallbackClassId = ''
): StudentGroup[] {
  if (!targetClassId) return groups || [];
  const studentsById = new Map<string, Student>();
  for (const s of students) {
    studentsById.set(s.id, s);
  }

  const matching: StudentGroup[] = [];
  for (const grp of groups || []) {
    const resolvedClassId = resolveGroupClassId(
      grp,
      studentsById,
      fallbackClassId || targetClassId
    );
    if (resolvedClassId === targetClassId) {
      const validClassMemberIds = (grp.studentIds || []).filter((sid) => {
        const stu = studentsById.get(sid);
        return !stu || stu.classId === targetClassId;
      });
      matching.push(
        validClassMemberIds.length === (grp.studentIds || []).length
          ? grp
          : { ...grp, classId: targetClassId, studentIds: validClassMemberIds }
      );
    }
  }
  return matching;
}

export function createInitialSessionGroups(classIds: string[]): StudentGroup[] {
  const uniqueIds = Array.from(
    new Set(classIds.map((id) => String(id || '').trim()).filter(Boolean))
  );
  if (uniqueIds.length === 0) {
    return [
      {
        id: createUniqueEntityId('grp'),
        name: 'Grup 1: Çalışma Ekibi',
        studentIds: [],
        scoreSheet: {},
        criterionScores: {},
        groupNote: '',
      },
    ];
  }
  return uniqueIds.map((classId) => ({
    id: createUniqueEntityId('grp'),
    name: 'Grup 1: Çalışma Ekibi',
    classId,
    studentIds: [],
    scoreSheet: {},
    criterionScores: {},
    groupNote: '',
  }));
}

export function replaceClassroomGroupsInSession(
  allGroups: StudentGroup[],
  replacementClassGroups: StudentGroup[],
  students: Student[],
  targetClassId: string,
  fallbackClassId = ''
): StudentGroup[] {
  if (!targetClassId) return replacementClassGroups;
  const studentsById = new Map<string, Student>();
  for (const s of students) {
    studentsById.set(s.id, s);
  }
  const otherClassGroups = (allGroups || []).filter(
    (g) =>
      resolveGroupClassId(g, studentsById, fallbackClassId || targetClassId) !==
      targetClassId
  );
  const taggedReplacement = replacementClassGroups.map((g) => ({
    ...g,
    classId: g.classId || targetClassId,
  }));
  return [...otherClassGroups, ...taggedReplacement];
}

export function generateBalancedRandomGroups(
  students: Student[],
  options: {
    groupCount?: number;
    targetGroupSize?: number;
    seed?: number;
    existingGroups?: StudentGroup[];
    preserveEvaluatedGroups?: boolean;
    classId?: string;
  }
): StudentGroup[] {
  const activeStudents = students.filter(
    (s) => !s.archived && (!options.classId || s.classId === options.classId)
  );
  if (activeStudents.length === 0) return [];

  const distinctClassIds = Array.from(
    new Set(activeStudents.map((s) => s.classId).filter(Boolean))
  );

  if (!options.classId && distinctClassIds.length > 1) {
    const allGenerated: StudentGroup[] = [];
    distinctClassIds.forEach((clsId, clsIdx) => {
      const clsStudents = activeStudents.filter((s) => s.classId === clsId);
      const clsExistingGroups = getSessionGroupsForClassroom(
        options.existingGroups || [],
        activeStudents,
        clsId,
        clsId
      );
      const clsGroups = generateBalancedRandomGroups(clsStudents, {
        ...options,
        seed: (options.seed ?? Date.now()) + clsIdx * 7919,
        existingGroups: clsExistingGroups,
        classId: clsId,
      });
      allGenerated.push(...clsGroups);
    });
    return allGenerated;
  }

  const effectiveClassId = options.classId || distinctClassIds[0];

  const shouldPreserve =
    Array.isArray(options.existingGroups) &&
    options.existingGroups.length > 0 &&
    options.preserveEvaluatedGroups !== false;

  const scopedExistingGroups = options.classId
    ? getSessionGroupsForClassroom(
        options.existingGroups || [],
        students,
        options.classId,
        options.classId
      )
    : options.existingGroups || [];

  const preservedGroups: StudentGroup[] = shouldPreserve
    ? scopedExistingGroups
        .filter((g) => hasGroupEvaluationData(g))
        .map((g) => ({
          ...JSON.parse(JSON.stringify(g)),
          ...(options.classId ? { classId: options.classId } : {}),
        }))
    : [];

  const lockedStudentIds = new Set<string>(
    preservedGroups.flatMap((g) => g.studentIds)
  );

  const availableStudents = activeStudents.filter(
    (s) => !lockedStudentIds.has(s.id)
  );

  if (availableStudents.length === 0) {
    return preservedGroups;
  }

  let numGroups = options.groupCount || 0;
  if (numGroups <= 0) {
    const size = Math.max(2, options.targetGroupSize || 3);
    numGroups = Math.max(1, Math.ceil(availableStudents.length / size));
  }
  numGroups = Math.min(numGroups, availableStudents.length);

  const pool = [...availableStudents];
  let currentSeed = options.seed ?? Date.now();
  const nextRand = () => {
    currentSeed = (currentSeed * 1664525 + 1013904223) % 4294967296;
    return currentSeed / 4294967296;
  };

  for (let i = pool.length - 1; i > 0; i--) {
    const j = Math.floor(nextRand() * (i + 1));
    const tmp = pool[i];
    pool[i] = pool[j];
    pool[j] = tmp;
  }

  const buckets: string[][] = Array.from({ length: numGroups }, () => []);
  pool.forEach((stu, idx) => {
    buckets[idx % numGroups].push(stu.id);
  });

  const startNum = preservedGroups.length;
  const newGroups: StudentGroup[] = buckets.map((studentIds, idx) => ({
    id: `grp-rand-${Date.now()}-${startNum + idx + 1}`,
    name: `Grup ${startNum + idx + 1}`,
    ...(effectiveClassId ? { classId: effectiveClassId } : {}),
    studentIds,
    scoreSheet: {},
    criterionScores: {},
    groupNote: '',
  }));

  return [...preservedGroups, ...newGroups];
}

export function redistributeGroupsSafely(
  existingGroups: StudentGroup[],
  students: Student[],
  options: {
    targetGroupSize?: number;
    groupCount?: number;
    seed?: number;
    preserveEvaluatedGroups?: boolean;
    allowOverwriteEvaluated?: boolean;
    classId?: string;
  }
): {
  groups: StudentGroup[];
  preservedGroupCount: number;
  newGroupCount: number;
  redistributedStudentCount: number;
  blocked: boolean;
  warning?: string;
} {
  const scopedExistingGroups = options.classId
    ? getSessionGroupsForClassroom(
        existingGroups || [],
        students,
        options.classId,
        options.classId
      )
    : existingGroups || [];

  const scopedStudents = options.classId
    ? students.filter((s) => !s.archived && s.classId === options.classId)
    : students;

  const evaluatedExisting = scopedExistingGroups.filter((g) =>
    hasGroupEvaluationData(g)
  );
  const preserve = options.preserveEvaluatedGroups !== false;

  if (!preserve && evaluatedExisting.length > 0 && !options.allowOverwriteEvaluated) {
    return {
      groups: scopedExistingGroups,
      preservedGroupCount: evaluatedExisting.length,
      newGroupCount: 0,
      redistributedStudentCount: 0,
      blocked: true,
      warning: `${evaluatedExisting.length} grupta kayıtlı puan veya gözlem notu bulunduğu için açık onay olmadan mevcut gruplar silinemez.`,
    };
  }

  const nextGroups = generateBalancedRandomGroups(scopedStudents, {
    targetGroupSize: options.targetGroupSize,
    groupCount: options.groupCount,
    seed: options.seed,
    existingGroups: scopedExistingGroups,
    preserveEvaluatedGroups: preserve,
    classId: options.classId,
  });

  const preservedCount = preserve ? evaluatedExisting.length : 0;
  const newGroupCount = Math.max(0, nextGroups.length - preservedCount);
  const lockedIds = new Set(
    preserve ? evaluatedExisting.flatMap((g) => g.studentIds) : []
  );
  const redistributedStudentCount = scopedStudents.filter(
    (s) => !s.archived && !lockedIds.has(s.id)
  ).length;

  return {
    groups: nextGroups,
    preservedGroupCount: preservedCount,
    newGroupCount,
    redistributedStudentCount,
    blocked: false,
  };
}

export function findDuplicateGroupMemberships(
  groups: StudentGroup[],
  candidateStudentIds: string[],
  excludeGroupId?: string
): Array<{ studentId: string; existingGroupName: string }> {
  const conflicts: Array<{ studentId: string; existingGroupName: string }> = [];
  for (const grp of groups) {
    if (grp.id === excludeGroupId) continue;
    for (const sid of candidateStudentIds) {
      if (grp.studentIds.includes(sid)) {
        conflicts.push({ studentId: sid, existingGroupName: grp.name });
      }
    }
  }
  return conflicts;
}

export function reconcileGroupEvaluationsWithMemberships(
  currentEvaluations: Record<string, StudentEvaluation>,
  groups: StudentGroup[],
  timestampIso = new Date().toISOString(),
  rubric?: Rubric
): Record<string, StudentEvaluation> {
  const updated: Record<string, StudentEvaluation> = { ...currentEvaluations };

  const currentGroupByStudentId = new Map<string, StudentGroup>();
  for (const grp of groups || []) {
    for (const sid of grp.studentIds || []) {
      currentGroupByStudentId.set(sid, grp);
    }
  }

  const isGroupEligibleToApply = (grp: StudentGroup): boolean => {
    if (!hasGroupEvaluationData(grp)) return false;
    return canApplyGroupScoresToMembers(grp, rubric).allowed;
  };

  for (const [stuId, existing] of Object.entries(updated)) {
    if (!existing) continue;
    const assignedGroup = currentGroupByStudentId.get(stuId);
    const { groupHasScores } = extractStudentScoreSheets(existing);

    const hadReflectedGroupData =
      Boolean(existing.groupId) ||
      Boolean(existing.evaluatedViaGroup) ||
      Boolean(existing.groupNote && existing.groupNote.trim()) ||
      groupHasScores ||
      existing.activeScoreSource === 'group';

    if (!assignedGroup) {
      if (hadReflectedGroupData) {
        updated[stuId] = clearGroupScoreSheetOnMemberEvaluation(
          existing,
          undefined,
          timestampIso
        );
      }
      continue;
    }

    const groupEligible = isGroupEligibleToApply(assignedGroup);
    if (!groupEligible) {
      if (hadReflectedGroupData) {
        updated[stuId] = clearGroupScoreSheetOnMemberEvaluation(
          existing,
          assignedGroup.id,
          timestampIso
        );
      }
    } else if (
      Boolean(assignedGroup.lastAppliedAt) ||
      hadReflectedGroupData
    ) {
      const wasAlreadyInSameGroup = existing.groupId === assignedGroup.id;
      const groupSheet = extractGroupScoreSheet(assignedGroup);

      updated[stuId] = writeGroupScoreSheetToMemberEvaluation(
        existing,
        stuId,
        assignedGroup,
        groupSheet,
        {
          timestampIso,
          activeScoreSource: wasAlreadyInSameGroup
            ? existing.activeScoreSource || 'group'
            : 'group',
        }
      );
    }
  }

  for (const [stuId, grp] of currentGroupByStudentId.entries()) {
    const groupWasAlreadyApplied =
      Boolean(grp.lastAppliedAt) ||
      grp.studentIds.some((id) => {
        const ev = updated[id];
        return (
          ev &&
          (ev.groupId === grp.id || ev.evaluatedViaGroup === grp.name) &&
          extractStudentScoreSheets(ev).groupHasScores
        );
      });

    if (
      !updated[stuId] &&
      isGroupEligibleToApply(grp) &&
      groupWasAlreadyApplied
    ) {
      const groupSheet = extractGroupScoreSheet(grp);
      updated[stuId] = writeGroupScoreSheetToMemberEvaluation(
        undefined,
        stuId,
        grp,
        groupSheet,
        {
          timestampIso,
          activeScoreSource: 'group',
        }
      );
    }
  }

  return updated;
}

export function evaluateGroupAndTransferToMembers(
  session: EvaluationSession,
  groupId: string,
  updater: (group: StudentGroup) => StudentGroup,
  options?: {
    rubric?: Rubric;
    timestampIso?: string;
    autoTransferToMembers?: boolean;
    undoDescription?: string;
    criterionId?: string;
  }
): {
  updatedSession: EvaluationSession;
  transferredToMembers: boolean;
  transferredMemberCount: number;
  wasCompleteBefore: boolean;
  isCompleteAfter: boolean;
} {
  const effectiveRubric = options?.rubric ?? session.rubricSnapshot;
  const nowIso = options?.timestampIso ?? new Date().toISOString();
  const autoTransfer = options?.autoTransferToMembers !== false;

  const targetGroup = (session.groups || []).find((g) => g.id === groupId);
  if (!targetGroup) {
    return {
      updatedSession: session,
      transferredToMembers: false,
      transferredMemberCount: 0,
      wasCompleteBefore: false,
      isCompleteAfter: false,
    };
  }

  const wasCompleteBefore = canApplyGroupScoresToMembers(
    targetGroup,
    effectiveRubric
  ).allowed;

  const nextGroupRaw = updater(targetGroup);
  const nextGroupSheet =
    nextGroupRaw.scoreSheet !== targetGroup.scoreSheet && nextGroupRaw.scoreSheet
      ? nextGroupRaw.scoreSheet
      : extractScoreSheet(
          nextGroupRaw.criterionScores,
          nextGroupRaw.directCriterionScores
        );
  const nextGroupWithScores: StudentGroup = writeScoreSheetToGroup(
    nextGroupRaw,
    nextGroupSheet
  );

  const eligibilityAfter = canApplyGroupScoresToMembers(
    nextGroupWithScores,
    effectiveRubric
  );
  const isCompleteAfter = eligibilityAfter.allowed;

  const shouldTransferNow =
    isCompleteAfter &&
    (autoTransfer || Boolean(targetGroup.lastAppliedAt));

  const finalizedGroup: StudentGroup = shouldTransferNow
    ? { ...nextGroupWithScores, lastAppliedAt: nowIso }
    : !isCompleteAfter
    ? { ...nextGroupWithScores, lastAppliedAt: undefined }
    : nextGroupWithScores;

  const updatedGroups = (session.groups || []).map((g) =>
    g.id === groupId ? finalizedGroup : g
  );

  let updatedEvaluations = session.evaluations;
  let transferredToMembers = false;

  if (shouldTransferNow) {
    updatedEvaluations = applyGroupScoresToMembers(
      session.evaluations,
      finalizedGroup,
      nowIso,
      effectiveRubric
    );
    transferredToMembers = true;
  } else if (!isCompleteAfter) {
    updatedEvaluations = reconcileGroupEvaluationsWithMemberships(
      session.evaluations,
      updatedGroups,
      nowIso,
      effectiveRubric
    );
  }

  const undoHistory = options?.undoDescription
    ? recordSessionUndoEntry(session, {
        scope: 'group',
        groupId,
        criterionId: options.criterionId,
        description: options.undoDescription,
        previousEvaluations: session.evaluations,
        previousGroups: session.groups,
      })
    : session.undoHistory;

  return {
    updatedSession: {
      ...session,
      groups: updatedGroups,
      evaluations: updatedEvaluations,
      undoHistory,
    },
    transferredToMembers,
    transferredMemberCount: transferredToMembers
      ? finalizedGroup.studentIds.length
      : 0,
    wasCompleteBefore,
    isCompleteAfter,
  };
}

export function transferAllCompletedGroupsToMembers(
  session: EvaluationSession,
  rubric?: Rubric,
  timestampIso = new Date().toISOString(),
  targetClassId?: string,
  students?: Student[]
): {
  updatedSession: EvaluationSession;
  transferredGroupCount: number;
  transferredStudentCount: number;
} {
  const effectiveRubric = rubric ?? session.rubricSnapshot;
  let nextEvaluations = { ...session.evaluations };
  let transferredGroupCount = 0;
  let transferredStudentCount = 0;

  const nextGroups = (session.groups || []).map((grp) => {
    if (targetClassId) {
      const grpClassId = resolveGroupClassId(
        grp,
        students || [],
        session.classId
      );
      if (grpClassId !== targetClassId) {
        return grp;
      }
    }
    const eligibility = canApplyGroupScoresToMembers(grp, effectiveRubric);
    if (!eligibility.allowed) {
      return grp;
    }
    transferredGroupCount += 1;
    transferredStudentCount += grp.studentIds.length;
    nextEvaluations = applyGroupScoresToMembers(
      nextEvaluations,
      grp,
      timestampIso,
      effectiveRubric
    );
    const groupSheet = extractGroupScoreSheet(grp);
    return writeScoreSheetToGroup(grp, groupSheet, {
      lastAppliedAt: timestampIso,
    });
  });

  if (transferredGroupCount === 0) {
    return {
      updatedSession: session,
      transferredGroupCount: 0,
      transferredStudentCount: 0,
    };
  }

  const undoHistory = recordSessionUndoEntry(session, {
    scope: 'group',
    description: `${transferredGroupCount} grubun değerlendirmesi ${transferredStudentCount} öğrenciye aktarıldı`,
    previousEvaluations: session.evaluations,
    previousGroups: session.groups,
  });

  return {
    updatedSession: {
      ...session,
      groups: nextGroups,
      evaluations: nextEvaluations,
      undoHistory,
    },
    transferredGroupCount,
    transferredStudentCount,
  };
}

export function deleteGroupAndReconcile(
  session: EvaluationSession,
  groupId: string,
  timestampIso = new Date().toISOString(),
  rubric?: Rubric
): EvaluationSession {
  const targetGroup = (session.groups || []).find((g) => g.id === groupId);
  const nextGroups = (session.groups || []).filter((g) => g.id !== groupId);
  const undoHistory = recordSessionUndoEntry(session, {
    scope: 'group',
    groupId,
    description: `${targetGroup?.name || 'Grup'} silindi ve üye grup puanları uzlaştırıldı`,
    previousEvaluations: session.evaluations,
    previousGroups: session.groups,
  });
  const nextEvaluations = reconcileGroupEvaluationsWithMemberships(
    session.evaluations,
    nextGroups,
    timestampIso,
    rubric ?? session.rubricSnapshot
  );

  return {
    ...session,
    groups: nextGroups,
    evaluations: nextEvaluations,
    undoHistory,
  };
}

export function toggleGroupMemberAndReconcile(
  session: EvaluationSession,
  groupId: string,
  studentId: string,
  timestampIso = new Date().toISOString(),
  rubric?: Rubric,
  students?: Student[]
): EvaluationSession {
  const conflicts = findDuplicateGroupMemberships(
    session.groups || [],
    [studentId],
    groupId
  );
  if (conflicts.length > 0) {
    return session;
  }

  const targetGroup = (session.groups || []).find((g) => g.id === groupId);
  if (!targetGroup) return session;

  const isRemoving = targetGroup.studentIds.includes(studentId);
  let resolvedGroupClassId = targetGroup.classId;

  if (!isRemoving && Array.isArray(students) && students.length > 0) {
    const candidateStudent = students.find((s) => s.id === studentId);
    if (candidateStudent) {
      const existingGroupClassId = resolveGroupClassId(
        targetGroup,
        students,
        ''
      );
      if (
        existingGroupClassId &&
        existingGroupClassId !== candidateStudent.classId
      ) {
        return session;
      }
      resolvedGroupClassId = candidateStudent.classId;
    }
  }

  const nextGroups = (session.groups || []).map((g) => {
    if (g.id !== groupId) return g;
    return {
      ...g,
      ...(resolvedGroupClassId ? { classId: resolvedGroupClassId } : {}),
      studentIds: isRemoving
        ? g.studentIds.filter((id) => id !== studentId)
        : [...g.studentIds, studentId],
    };
  });

  const undoHistory = recordSessionUndoEntry(session, {
    scope: 'group',
    groupId,
    studentId,
    description: isRemoving
      ? `${targetGroup.name} grubundan öğrenci çıkarıldı`
      : `${targetGroup.name} grubuna öğrenci eklendi`,
    previousEvaluations: session.evaluations,
    previousGroups: session.groups,
  });

  const nextEvaluations = reconcileGroupEvaluationsWithMemberships(
    session.evaluations,
    nextGroups,
    timestampIso,
    rubric ?? session.rubricSnapshot
  );

  return {
    ...session,
    groups: nextGroups,
    evaluations: nextEvaluations,
    undoHistory,
  };
}

export function getGroupProgressHistory(
  sessions: EvaluationSession[],
  rubricsById: Record<string, Rubric>,
  classId?: string,
  students?: Student[]
): Array<{
  sessionId: string;
  sessionTitle: string;
  date: string;
  groupId: string;
  groupName: string;
  classId?: string;
  memberCount: number;
  memberIds: string[];
  scoreOutOf100: number | null;
  provisionalScoreOutOf100: number;
  isComplete: boolean;
  performanceLabel: string;
  groupNote: string;
}> {
  const filteredSessions = [...sessions]
    .filter((s) => {
      if (!classId) return true;
      const classes =
        s.classIds && s.classIds.length > 0 ? s.classIds : [s.classId];
      return classes.includes(classId);
    })
    .sort((a, b) => a.date.localeCompare(b.date));

  const results: Array<{
    sessionId: string;
    sessionTitle: string;
    date: string;
    groupId: string;
    groupName: string;
    classId?: string;
    memberCount: number;
    memberIds: string[];
    scoreOutOf100: number | null;
    provisionalScoreOutOf100: number;
    isComplete: boolean;
    performanceLabel: string;
    groupNote: string;
  }> = [];

  for (const ses of filteredSessions) {
    const rubric = getEffectiveSessionRubric(ses, rubricsById);
    if (!rubric) continue;

    for (const grp of ses.groups || []) {
      const grpClassId = resolveGroupClassId(
        grp,
        students || [],
        ses.classId
      );
      if (classId && grpClassId && grpClassId !== classId) {
        continue;
      }

      const calc = evaluateGroupScoreSheet(rubric, grp);
      if (calc.completedCriteriaCount === 0 && !grp.groupNote) continue;

      results.push({
        sessionId: ses.id,
        sessionTitle: ses.title,
        date: ses.date,
        groupId: grp.id,
        groupName: grp.name,
        classId: grpClassId || undefined,
        memberCount: grp.studentIds.length,
        memberIds: grp.studentIds,
        scoreOutOf100: calc.finalScoreOutOf100,
        provisionalScoreOutOf100: calc.provisionalScoreOutOf100,
        isComplete: calc.isComplete,
        performanceLabel: calc.performanceLabel,
        groupNote: grp.groupNote || '',
      });
    }
  }

  return results;
}
