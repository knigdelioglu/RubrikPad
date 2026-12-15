import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import type {
  Classroom,
  EvaluationSession,
  Rubric,
  Student,
} from '../types.ts';
import {
  appDomainReducer,
  createInitialAppDomainState,
  extractAppDataState,
} from './appReducer.ts';

function makeClassroom(id: string, name: string): Classroom {
  return {
    id,
    name,
    gradeLevel: '11. Sınıf',
    subject: 'Türk Dili ve Edebiyatı',
    academicYear: '2025-2026',
  };
}

function makeStudent(id: string, classId: string, num: string, fullName: string): Student {
  return {
    id,
    classId,
    studentNumber: num,
    fullName,
    createdAt: '2026-01-01T00:00:00.000Z',
  };
}

function makeRubric(id: string, title: string): Rubric {
  return {
    id,
    title,
    subject: 'Türk Dili ve Edebiyatı',
    gradeLevel: '11. Sınıf',
    description: 'Test rubric',
    maxLevelPoints: 2,
    scoringMode: 'standard_100',
    createdAt: '2026-01-01T00:00:00.000Z',
    criteria: [
      {
        id: 'c1',
        title: 'Ölçüt 1',
        category: 'Genel',
        weight: 100,
        maxPoints: 100,
        levels: [
          { level: 0, label: 'Hayır', points: 0, description: '' },
          { level: 1, label: 'Kısmen', points: 1, description: '' },
          { level: 2, label: 'Evet', points: 2, description: '' },
        ],
      },
    ],
  };
}

function makeSession(
  id: string,
  classId: string,
  rubricId: string,
  studentId?: string
): EvaluationSession {
  return {
    id,
    title: `Oturum ${id}`,
    classId,
    classIds: [classId],
    rubricId,
    date: '2026-03-01',
    status: 'in_progress',
    mode: 'individual',
    generalSessionNote: '',
    groups: [],
    evaluations: studentId
      ? {
          [studentId]: {
            studentId,
            criterionScores: { c1: 2 },
            note: '',
            tags: [],
            updatedAt: '2026-03-01T10:00:00.000Z',
          },
        }
      : {},
  };
}

describe('AppDomainReducer — Pure State Architecture & Relational Integrity', () => {
  it('handles classroom CRUD and enforces relational deletion guard when students or sessions exist', () => {
    const c1 = makeClassroom('cls-1', '11-A');
    const c2 = makeClassroom('cls-2', '11-B');
    const s1 = makeStudent('stu-1', 'cls-1', '101', 'Zeynep Kaya');

    let state = createInitialAppDomainState({
      classrooms: [],
      students: [],
      rubrics: [],
      sessions: [],
    });

    state = appDomainReducer(state, { type: 'ADD_CLASSROOM', classroom: c1 });
    assert.equal(state.activeClassId, 'cls-1');
    assert.equal(state.selectedGradeLevel, '11. Sınıf');

    state = appDomainReducer(state, { type: 'ADD_CLASSROOM', classroom: c2 });
    assert.equal(state.activeClassId, 'cls-2');

    state = appDomainReducer(state, { type: 'ADD_STUDENTS', students: [s1] });

    // Deleting cls-1 must be blocked because s1 belongs to cls-1
    const blocked = appDomainReducer(state, {
      type: 'DELETE_CLASSROOM',
      classroomId: 'cls-1',
    });
    assert.equal(blocked.classrooms.length, 2);

    // Deleting empty cls-2 succeeds and reconciles activeClassId back to cls-1
    const deleted = appDomainReducer(state, {
      type: 'DELETE_CLASSROOM',
      classroomId: 'cls-2',
    });
    assert.equal(deleted.classrooms.length, 1);
    assert.equal(deleted.activeClassId, 'cls-1');
  });

  it('archives students with evaluation history instead of hard-deleting them, while hard-deleting unused students', () => {
    const c1 = makeClassroom('cls-1', '11-A');
    const sWithHistory = makeStudent('stu-1', 'cls-1', '101', 'Zeynep Kaya');
    const sUnused = makeStudent('stu-2', 'cls-1', '102', 'Kerem Demir');
    const r1 = makeRubric('rub-1', 'Sunum');
    const ses = makeSession('ses-1', 'cls-1', 'rub-1', 'stu-1');

    let state = createInitialAppDomainState({
      classrooms: [c1],
      students: [sWithHistory, sUnused],
      rubrics: [r1],
      sessions: [ses],
    });

    state = appDomainReducer(state, {
      type: 'DELETE_STUDENT',
      studentId: 'stu-1',
      nowIso: '2026-04-01T12:00:00.000Z',
    });
    const archivedStu = state.students.find((s) => s.id === 'stu-1');
    assert.ok(archivedStu, 'Student with history must remain in store');
    assert.equal(archivedStu.archived, true);
    assert.equal(archivedStu.auditLog?.[0]?.action, 'archived');

    state = appDomainReducer(state, {
      type: 'DELETE_STUDENT',
      studentId: 'stu-2',
    });
    assert.equal(
      state.students.some((s) => s.id === 'stu-2'),
      false,
      'Unused student should be permanently removed'
    );
  });

  it('freezes rubric snapshots on existing sessions before editing or deleting a rubric template', () => {
    const c1 = makeClassroom('cls-1', '11-A');
    const r1 = makeRubric('rub-1', 'Orijinal Başlık');
    const ses = makeSession('ses-1', 'cls-1', 'rub-1');

    let state = createInitialAppDomainState({
      classrooms: [c1],
      students: [],
      rubrics: [r1],
      sessions: [ses],
    });

    // Editing template freezes old snapshot on session
    state = appDomainReducer(state, {
      type: 'SAVE_RUBRIC',
      rubric: { ...r1, title: 'Güncellenmiş Başlık' },
    });
    assert.equal(state.rubrics[0].title, 'Güncellenmiş Başlık');
    assert.equal(state.sessions[0].rubricSnapshot?.title, 'Orijinal Başlık');

    // Deleting a rubric with another un-snapshotted session also freezes snapshot
    const r2 = makeRubric('rub-2', 'Silinecek Rubrik');
    state = appDomainReducer(state, { type: 'SAVE_RUBRIC', rubric: r2 });
    state = appDomainReducer(state, {
      type: 'CREATE_SESSION',
      session: makeSession('ses-2', 'cls-1', 'rub-2'),
    });
    state = appDomainReducer(state, {
      type: 'DELETE_RUBRIC',
      rubricId: 'rub-2',
    });
    assert.equal(
      state.rubrics.some((r) => r.id === 'rub-2'),
      false
    );
    const ses2 = state.sessions.find((s) => s.id === 'ses-2');
    assert.equal(ses2?.rubricSnapshot?.title, 'Silinecek Rubrik');
  });

  it('reconciles activeSessionId cleanly on archive, unarchive, delete, and cross-tab sync hydration', () => {
    const c1 = makeClassroom('cls-1', '11-A');
    const r1 = makeRubric('rub-1', 'Sunum');
    const ses1 = makeSession('ses-1', 'cls-1', 'rub-1');
    const ses2 = makeSession('ses-2', 'cls-1', 'rub-1');

    let state = createInitialAppDomainState({
      classrooms: [c1],
      students: [],
      rubrics: [r1],
      sessions: [ses1, ses2],
    });
    assert.equal(state.activeSessionId, 'ses-2');

    // Archiving active session falls back to remaining active session
    state = appDomainReducer(state, {
      type: 'ARCHIVE_SESSION',
      sessionId: 'ses-2',
      archived: true,
      nowIso: '2026-04-02T00:00:00.000Z',
    });
    assert.equal(state.activeSessionId, 'ses-1');
    assert.equal(state.sessions[1].archived, true);

    // Archiving last active session clears activeSessionId
    state = appDomainReducer(state, {
      type: 'ARCHIVE_SESSION',
      sessionId: 'ses-1',
      archived: true,
    });
    assert.equal(state.activeSessionId, '');

    // Restoring ses-2 selects it automatically when no session is active
    state = appDomainReducer(state, {
      type: 'ARCHIVE_SESSION',
      sessionId: 'ses-2',
      archived: false,
    });
    assert.equal(state.activeSessionId, 'ses-2');

    // Cross-tab sync preserves active selection when still valid
    const synced = appDomainReducer(state, {
      type: 'HYDRATE_OR_REPLACE',
      state: extractAppDataState(state),
      preserveSelection: true,
    });
    assert.equal(synced.activeSessionId, 'ses-2');
    assert.equal(synced.activeClassId, 'cls-1');
  });
});
