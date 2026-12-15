import type {
  Classroom,
  EvaluationSession,
  Rubric,
  Student,
} from '../types.ts';
import type { AppDataState } from '../utils/storageLayer.ts';
import {
  appendStudentAuditLog,
  checkClassroomDeletionImpact,
  checkStudentDeletionImpact,
  freezeRubricSnapshot,
} from '../utils/rubricLogic.ts';
import { RubrikService } from '../services/RubrikService.ts';

export interface AppDomainState extends AppDataState {
  activeClassId: string;
  activeSessionId: string;
  selectedGradeLevel: string;
  selectedSubject: string;
}

export type AppDomainAction =
  | {
      type: 'HYDRATE_OR_REPLACE';
      state: AppDataState;
      preserveSelection?: boolean;
    }
  | { type: 'SELECT_CLASSROOM'; classId: string }
  | { type: 'SET_GRADE_LEVEL'; gradeLevel: string }
  | { type: 'SET_SUBJECT'; subject: string }
  | { type: 'SELECT_SESSION'; sessionId: string }
  | { type: 'ADD_CLASSROOM'; classroom: Classroom }
  | { type: 'UPDATE_CLASSROOM'; classroom: Classroom }
  | { type: 'DELETE_CLASSROOM'; classroomId: string }
  | { type: 'ADD_STUDENTS'; students: Student[] }
  | { type: 'UPDATE_STUDENT'; student: Student }
  | { type: 'DELETE_STUDENT'; studentId: string; nowIso?: string }
  | { type: 'SAVE_RUBRIC'; rubric: Rubric }
  | { type: 'DELETE_RUBRIC'; rubricId: string }
  | { type: 'CREATE_SESSION'; session: EvaluationSession }
  | { type: 'UPDATE_SESSION'; session: EvaluationSession }
  | { type: 'REPLACE_SESSIONS'; sessions: EvaluationSession[] }
  | { type: 'DELETE_SESSION'; sessionId: string }
  | {
      type: 'ARCHIVE_SESSION';
      sessionId: string;
      archived: boolean;
      nowIso?: string;
    };

export function createInitialAppDomainState(
  initial: AppDataState
): AppDomainState {
  const firstClass = initial.classrooms[0];
  const activeSessions = initial.sessions.filter((s) => !s.archived);
  return {
    classrooms: initial.classrooms,
    students: initial.students,
    rubrics: initial.rubrics,
    sessions: initial.sessions,
    activeClassId: firstClass?.id || '',
    selectedGradeLevel:
      firstClass?.gradeLevel || RubrikService.DEFAULT_GRADE_LEVEL,
    selectedSubject: firstClass?.subject || RubrikService.DEFAULT_SUBJECT,
    activeSessionId: activeSessions[activeSessions.length - 1]?.id || '',
  };
}

export function extractAppDataState(state: AppDomainState): AppDataState {
  return {
    classrooms: state.classrooms,
    students: state.students,
    rubrics: state.rubrics,
    sessions: state.sessions,
  };
}

/**
 * Pure, deterministic state transition reducer for all RubrikPad domain entities.
 * Enforces relational guards (student history archiving, classroom deletion guard,
 * frozen rubric snapshots on template edit/delete, active session/classroom reconciliation).
 */
export function appDomainReducer(
  state: AppDomainState,
  action: AppDomainAction
): AppDomainState {
  switch (action.type) {
    case 'HYDRATE_OR_REPLACE': {
      const incoming = action.state;
      const incomingActiveSessions = incoming.sessions.filter(
        (s) => !s.archived
      );

      if (action.preserveSelection) {
        const nextActiveClassId = incoming.classrooms.some(
          (c) => c.id === state.activeClassId
        )
          ? state.activeClassId
          : incoming.classrooms[0]?.id || '';
        const nextActiveSessionId = incomingActiveSessions.some(
          (s) => s.id === state.activeSessionId
        )
          ? state.activeSessionId
          : incomingActiveSessions[incomingActiveSessions.length - 1]?.id || '';
        return {
          ...state,
          classrooms: incoming.classrooms,
          students: incoming.students,
          rubrics: incoming.rubrics,
          sessions: incoming.sessions,
          activeClassId: nextActiveClassId,
          activeSessionId: nextActiveSessionId,
        };
      }

      const firstClass = incoming.classrooms[0];
      return {
        classrooms: incoming.classrooms,
        students: incoming.students,
        rubrics: incoming.rubrics,
        sessions: incoming.sessions,
        activeClassId: firstClass?.id || '',
        selectedGradeLevel:
          firstClass?.gradeLevel || state.selectedGradeLevel,
        selectedSubject: firstClass?.subject || state.selectedSubject,
        activeSessionId:
          incomingActiveSessions[incomingActiveSessions.length - 1]?.id || '',
      };
    }

    case 'SELECT_CLASSROOM': {
      const cls = state.classrooms.find((c) => c.id === action.classId);
      return {
        ...state,
        activeClassId: action.classId,
        selectedGradeLevel: cls?.gradeLevel ?? state.selectedGradeLevel,
        selectedSubject: cls?.subject ?? state.selectedSubject,
      };
    }

    case 'SET_GRADE_LEVEL':
      return { ...state, selectedGradeLevel: action.gradeLevel };

    case 'SET_SUBJECT':
      return { ...state, selectedSubject: action.subject };

    case 'SELECT_SESSION':
      return { ...state, activeSessionId: action.sessionId };

    case 'ADD_CLASSROOM':
      return {
        ...state,
        classrooms: [...state.classrooms, action.classroom],
        activeClassId: action.classroom.id,
        selectedGradeLevel: action.classroom.gradeLevel,
        selectedSubject: action.classroom.subject,
      };

    case 'UPDATE_CLASSROOM': {
      const classrooms = state.classrooms.map((c) =>
        c.id === action.classroom.id ? action.classroom : c
      );
      const isSelected = state.activeClassId === action.classroom.id;
      return {
        ...state,
        classrooms,
        selectedGradeLevel: isSelected
          ? action.classroom.gradeLevel
          : state.selectedGradeLevel,
        selectedSubject: isSelected
          ? action.classroom.subject
          : state.selectedSubject,
      };
    }

    case 'DELETE_CLASSROOM': {
      const impact = checkClassroomDeletionImpact(
        action.classroomId,
        state.classrooms,
        state.students,
        state.sessions
      );
      if (impact.studentCount > 0 || impact.sessionCount > 0) {
        return state;
      }
      const remaining = state.classrooms.filter(
        (c) => c.id !== action.classroomId
      );
      if (state.activeClassId !== action.classroomId) {
        return { ...state, classrooms: remaining };
      }
      const nextCls = remaining[0];
      return {
        ...state,
        classrooms: remaining,
        activeClassId: nextCls?.id || '',
        selectedGradeLevel:
          nextCls?.gradeLevel || RubrikService.DEFAULT_GRADE_LEVEL,
        selectedSubject: nextCls?.subject || RubrikService.DEFAULT_SUBJECT,
      };
    }

    case 'ADD_STUDENTS':
      if (action.students.length === 0) return state;
      return {
        ...state,
        students: [...state.students, ...action.students],
      };

    case 'UPDATE_STUDENT':
      return {
        ...state,
        students: state.students.map((s) =>
          s.id === action.student.id ? action.student : s
        ),
      };

    case 'DELETE_STUDENT': {
      const impact = checkStudentDeletionImpact(
        action.studentId,
        state.sessions
      );
      if (impact.hasHistory) {
        const nowIso = action.nowIso ?? new Date().toISOString();
        return {
          ...state,
          students: state.students.map((s) =>
            s.id === action.studentId
              ? {
                  ...s,
                  archived: true,
                  updatedAt: nowIso,
                  auditLog: appendStudentAuditLog(s.auditLog, {
                    timestamp: nowIso,
                    action: 'archived',
                    details: `Öğrencinin ${impact.sessionCount} oturumda değerlendirme geçmişi bulunduğu için silinmek yerine güvenli arşivlendi.`,
                  }),
                }
              : s
          ),
        };
      }
      return {
        ...state,
        students: state.students.filter((s) => s.id !== action.studentId),
      };
    }

    case 'SAVE_RUBRIC': {
      const normalizedRubric = RubrikService.assignCourseToRubric(
        action.rubric,
        action.rubric.gradeLevel,
        action.rubric.subject
      );
      const previousRubric = state.rubrics.find(
        (r) => r.id === normalizedRubric.id
      );

      const sessions = previousRubric
        ? state.sessions.map((ses) =>
            ses.rubricId === normalizedRubric.id && !ses.rubricSnapshot
              ? {
                  ...ses,
                  rubricSnapshot: freezeRubricSnapshot(previousRubric),
                }
              : ses
          )
        : state.sessions;

      const exists = state.rubrics.some((r) => r.id === normalizedRubric.id);
      const rubrics = exists
        ? state.rubrics.map((r) =>
            r.id === normalizedRubric.id ? normalizedRubric : r
          )
        : [...state.rubrics, normalizedRubric];

      return { ...state, rubrics, sessions };
    }

    case 'DELETE_RUBRIC': {
      const targetRubric = state.rubrics.find((r) => r.id === action.rubricId);
      const sessions = targetRubric
        ? state.sessions.map((ses) =>
            ses.rubricId === action.rubricId && !ses.rubricSnapshot
              ? { ...ses, rubricSnapshot: freezeRubricSnapshot(targetRubric) }
              : ses
          )
        : state.sessions;

      return {
        ...state,
        rubrics: state.rubrics.filter((r) => r.id !== action.rubricId),
        sessions,
      };
    }

    case 'CREATE_SESSION':
      return {
        ...state,
        sessions: [...state.sessions, action.session],
        activeSessionId: action.session.id,
      };

    case 'UPDATE_SESSION':
      return {
        ...state,
        sessions: state.sessions.map((s) =>
          s.id === action.session.id ? action.session : s
        ),
      };

    case 'REPLACE_SESSIONS':
      return {
        ...state,
        sessions: action.sessions,
      };

    case 'DELETE_SESSION': {
      const remaining = state.sessions.filter(
        (s) => s.id !== action.sessionId
      );
      const nextActiveSessionId =
        state.activeSessionId === action.sessionId
          ? remaining.find((s) => !s.archived)?.id || ''
          : state.activeSessionId;
      return {
        ...state,
        sessions: remaining,
        activeSessionId: nextActiveSessionId,
      };
    }

    case 'ARCHIVE_SESSION': {
      const nowIso = action.nowIso ?? new Date().toISOString();
      const updatedSessions = state.sessions.map((s) =>
        s.id === action.sessionId
          ? {
              ...s,
              archived: action.archived,
              archivedAt: action.archived ? nowIso : undefined,
            }
          : s
      );
      let nextActiveSessionId = state.activeSessionId;
      if (action.archived && state.activeSessionId === action.sessionId) {
        nextActiveSessionId =
          updatedSessions.find((s) => !s.archived && s.id !== action.sessionId)
            ?.id || '';
      } else if (!action.archived && !state.activeSessionId) {
        nextActiveSessionId = action.sessionId;
      }
      return {
        ...state,
        sessions: updatedSessions,
        activeSessionId: nextActiveSessionId,
      };
    }

    default:
      return state;
  }
}
