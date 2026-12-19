import React, { useState, useMemo, Suspense, lazy } from 'react';
import {
  Users,
  Plus,
  Trash2,
  Camera,
  FileText,
  Check,
  AlertCircle,
  Loader2,
  Edit3,
  History,
  Archive,
  RotateCcw,
  BookOpen,
  Upload,
  X,
} from 'lucide-react';
import type {
  Classroom,
  Student,
  Rubric,
  EvaluationSession,
  ParsedRosterRow,
} from '../types.ts';
import {
  appendStudentAuditLog,
  checkClassroomDeletionImpact,
  checkStudentDeletionImpact,
  createUniqueEntityId,
  normalizeClassroomBranchInput,
  parseStudentRosterText,
  splitTurkishFullName,
  validateClassroomRecord,
  validateStudentRecord,
} from '../domain/rubricMigration.ts';
import {
  STANDARD_GRADE_LEVELS,
  STANDARD_SUBJECTS,
  getRubricsForClassrooms,
} from '../utils/rubricService.ts';
import { isNativeMlKitAvailable } from '../utils/ocr/mlKitOcrEngine.ts';
import {
  ACCEPTED_ROSTER_FILE_EXTENSIONS,
  parseRosterFile,
} from '../utils/rosterFileImport.ts';
import {
  compactToMaxWords,
  formatCompactError,
  formatStudentShortName,
  formatSubjectLabel,
} from '../utils/compactUiText.ts';
const LocalOcrVerificationPanel = lazy(() =>
  import('./ocr/LocalOcrVerificationPanel.tsx').then((m) => ({
    default: m.LocalOcrVerificationPanel,
  }))
);

interface ClassroomManagerProps {
  classrooms: Classroom[];
  students: Student[];
  rubrics?: Rubric[];
  sessions?: EvaluationSession[];
  activeClassId: string;
  onSelectClass: (id: string) => void;
  onAddClassroom: (cls: Classroom) => void;
  onUpdateClassroom?: (cls: Classroom) => void;
  onDeleteClassroom?: (classroomId: string) => void;
  onAddStudents: (newStudents: Student[]) => void;
  onUpdateStudent?: (updated: Student) => void;
  onDeleteStudent: (studentId: string) => void;
}

export const ClassroomManager: React.FC<ClassroomManagerProps> = ({
  classrooms,
  students,
  rubrics = [],
  sessions = [],
  activeClassId,
  onSelectClass,
  onAddClassroom,
  onDeleteClassroom,
  onAddStudents,
  onUpdateStudent,
  onDeleteStudent,
}) => {
  const activeClassroom = useMemo(
    () => classrooms.find((c) => c.id === activeClassId) || classrooms[0],
    [classrooms, activeClassId]
  );

  const [showArchived, setShowArchived] = useState(false);

  const classStudents = useMemo(
    () =>
      students
        .filter(
          (s) =>
            s.classId === activeClassroom?.id &&
            (showArchived ? true : !s.archived)
        )
        .sort((a, b) =>
          a.studentNumber.localeCompare(b.studentNumber, undefined, {
            numeric: true,
          })
        ),
    [students, activeClassroom, showArchived]
  );

  const archivedCount = useMemo(
    () =>
      students.filter((s) => s.classId === activeClassroom?.id && s.archived)
        .length,
    [students, activeClassroom]
  );

  const [showNewClassForm, setShowNewClassForm] = useState(false);
  const [newClassName, setNewClassName] = useState('');
  const [newClassGrade, setNewClassGrade] = useState('11. Sınıf');
  const [newClassSubject, setNewClassSubject] = useState(
    'Türk Dili ve Edebiyatı'
  );
  const [newClassError, setNewClassError] = useState<string | null>(null);
  const [confirmDeleteClassId, setConfirmDeleteClassId] = useState<string | null>(null);

  const [singleStudentNum, setSingleStudentNum] = useState('');
  const [singleFirstName, setSingleFirstName] = useState('');
  const [singleLastName, setSingleLastName] = useState('');
  const [singleStudentError, setSingleStudentError] = useState<string | null>(
    null
  );

  const [editingStudentId, setEditingStudentId] = useState<string | null>(null);
  const [editNum, setEditNum] = useState('');
  const [editFirst, setEditFirst] = useState('');
  const [editLast, setEditLast] = useState('');
  const [editError, setEditError] = useState<string | null>(null);
  const [restoreError, setRestoreError] = useState<string | null>(null);

  const [historyStudent, setHistoryStudent] = useState<Student | null>(null);

  const [importTab, setImportTab] = useState<
    'local_photo_ocr' | 'file_import' | 'local_text'
  >(() => (isNativeMlKitAvailable() ? 'local_photo_ocr' : 'file_import'));
  const [bulkText, setBulkText] = useState('');
  const [fileImporting, setFileImporting] = useState(false);
  const [ocrError, setOcrError] = useState<string | null>(null);

  const [verificationRows, setVerificationRows] = useState<ParsedRosterRow[]>(
    []
  );
  const [importSuccessBanner, setImportSuccessBanner] = useState<string | null>(
    null
  );

  const existingNumbersSet = useMemo(
    () =>
      new Set(
        students
          .filter((s) => s.classId === activeClassroom?.id && !s.archived)
          .map((s) => s.studentNumber)
      ),
    [students, activeClassroom]
  );

  const revalidateRows = (rows: ParsedRosterRow[]): ParsedRosterRow[] => {
    const seen = new Set<string>();
    return rows.map((r) => {
      const num = r.studentNumber.trim();
      const first = r.firstName.trim();
      const last = r.lastName.trim();
      const errs: string[] = [];

      if (!num) {
        errs.push('No');
      } else if (!/^\d+$/.test(num)) {
        errs.push('Rakam');
      } else if (existingNumbersSet.has(num) || seen.has(num)) {
        errs.push('Mükerrer');
      }

      if (first.length < 2) {
        errs.push('Ad');
      }
      if (last.length < 2) {
        errs.push('Soyad');
      }

      if (num) seen.add(num);

      return {
        studentNumber: num,
        firstName: first,
        lastName: last,
        fullName: `${first} ${last}`.trim(),
        isValid: errs.length === 0,
        validationErrors: errs,
      };
    });
  };

  const handleCreateClassroom = (e: React.FormEvent) => {
    e.preventDefault();
    setNewClassError(null);
    const branchName = normalizeClassroomBranchInput(newClassName);
    const validation = validateClassroomRecord(
      {
        name: branchName,
        gradeLevel: newClassGrade,
        subject: newClassSubject,
        academicYear: '2026-2027',
        branchOnly: true,
      },
      classrooms
    );
    if (!validation.isValid) {
      setNewClassError(formatCompactError(validation.error, 'Geçersiz'));
      return;
    }
    const newCls: Classroom = {
      id: createUniqueEntityId('cls'),
      name: branchName,
      gradeLevel: newClassGrade.trim() || 'Genel',
      subject: newClassSubject.trim() || 'Genel Ders',
      academicYear: '2026-2027',
    };
    onAddClassroom(newCls);
    onSelectClass(newCls.id);
    setNewClassName('');
    setNewClassError(null);
    setShowNewClassForm(false);
  };

  const handleAddSingleStudent = (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeClassroom) return;
    setSingleStudentError(null);

    const validation = validateStudentRecord(
      {
        studentNumber: singleStudentNum,
        firstName: singleFirstName,
        lastName: singleLastName,
      },
      students.filter((s) => s.classId === activeClassroom.id)
    );

    if (!validation.isValid) {
      setSingleStudentError(formatCompactError(validation.error, 'Geçersiz'));
      return;
    }

    const nowIso = new Date().toISOString();
    const first = singleFirstName.trim();
    const last = singleLastName.trim();
    const newStu: Student = {
      id: createUniqueEntityId('stu'),
      studentNumber: singleStudentNum.trim(),
      firstName: first,
      lastName: last,
      fullName: `${first} ${last}`,
      classId: activeClassroom.id,
      createdAt: nowIso,
      updatedAt: nowIso,
      auditLog: [
        {
          timestamp: nowIso,
          action: 'created',
          details: `#${singleStudentNum.trim()} ${first} ${last}`,
        },
      ],
    };
    onAddStudents([newStu]);
    setSingleStudentNum('');
    setSingleFirstName('');
    setSingleLastName('');
  };

  const handleStartEditStudent = (stu: Student) => {
    const split = splitTurkishFullName(stu.fullName);
    setEditingStudentId(stu.id);
    setEditNum(stu.studentNumber);
    setEditFirst(stu.firstName || split.firstName);
    setEditLast(stu.lastName || split.lastName);
    setEditError(null);
  };

  const handleSaveEditStudent = (stu: Student) => {
    if (!activeClassroom || !onUpdateStudent) return;
    const validation = validateStudentRecord(
      {
        studentNumber: editNum,
        firstName: editFirst,
        lastName: editLast,
      },
      students.filter((s) => s.classId === activeClassroom.id),
      stu.id
    );

    if (!validation.isValid) {
      setEditError(formatCompactError(validation.error, 'Geçersiz'));
      return;
    }

    const nowIso = new Date().toISOString();
    const first = editFirst.trim();
    const last = editLast.trim();
    const full = `${first} ${last}`;
    const updated: Student = {
      ...stu,
      studentNumber: editNum.trim(),
      firstName: first,
      lastName: last,
      fullName: full,
      updatedAt: nowIso,
      auditLog: appendStudentAuditLog(stu.auditLog, {
        timestamp: nowIso,
        action: 'updated',
        details: `#${stu.studentNumber} ${stu.fullName} → #${editNum.trim()} ${full}`,
      }),
    };
    onUpdateStudent(updated);
    setEditingStudentId(null);
    setEditError(null);
  };

  const handleParseLocalRoster = () => {
    setOcrError(null);
    const parsed = parseStudentRosterText(bulkText, existingNumbersSet);
    if (parsed.length === 0) {
      setOcrError('Satır yok');
      return;
    }
    setVerificationRows(parsed);
  };

  const handleCommitVerifiedRoster = () => {
    if (!activeClassroom || verificationRows.length === 0) return;
    const validRows = verificationRows.filter((r) => r.isValid);
    if (validRows.length === 0) {
      setOcrError('Geçersiz');
      return;
    }

    const nowIso = new Date().toISOString();
    const created: Student[] = validRows.map((item) => ({
      id: createUniqueEntityId('stu'),
      studentNumber: item.studentNumber.trim(),
      firstName: item.firstName.trim(),
      lastName: item.lastName.trim(),
      fullName: `${item.firstName.trim()} ${item.lastName.trim()}`,
      classId: activeClassroom.id,
      createdAt: nowIso,
      updatedAt: nowIso,
      auditLog: [
        {
          timestamp: nowIso,
          action: 'created',
          details: `#${item.studentNumber.trim()}`,
        },
      ],
    }));

    onAddStudents(created);
    setVerificationRows([]);
    setBulkText('');
    setImportSuccessBanner(`+${created.length} ${activeClassroom.name}`);
    setTimeout(() => setImportSuccessBanner(null), 3500);
  };

  const invalidRowCount = verificationRows.filter((r) => !r.isValid).length;
  const validRowCount = verificationRows.filter((r) => r.isValid).length;

  return (
    <div className="w-full max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-6 space-y-5">
      {/* Header */}
      <div className="flex items-end justify-between gap-4 border-b border-[var(--ink-rule-strong)] pb-4">
        <div className="flex items-center gap-2.5">
          <span className="w-8 h-8 rounded-[4px] bg-[var(--accent-stamp-soft)] border border-[var(--accent-stamp-rule)] text-[var(--accent-stamp)] flex items-center justify-center shrink-0">
            <Users className="w-4 h-4" />
          </span>
          <h1 className="font-display text-2xl sm:text-3xl font-semibold text-[var(--ink-primary)] tracking-tight">
            Sınıflar
          </h1>
        </div>

        {(classrooms.length > 0 || showNewClassForm) && (
          <button
            type="button"
            onClick={() => setShowNewClassForm(!showNewClassForm)}
            className="ink-btn-stamp px-3.5 py-2 text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            Sınıf
          </button>
        )}
      </div>

      {/* New Classroom Drawer */}
      {showNewClassForm && (
        <form
          onSubmit={handleCreateClassroom}
          className="folio-sheet p-4 grid grid-cols-1 sm:grid-cols-4 gap-3 items-center"
        >
          <input
            id="new-cls-name"
            type="text"
            aria-label="Şube"
            required
            maxLength={6}
            autoCapitalize="characters"
            value={newClassName}
            onChange={(e) =>
              setNewClassName(normalizeClassroomBranchInput(e.target.value))
            }
            placeholder="Şube"
            className="ink-input w-full px-3 py-2 text-xs font-mono-num font-bold uppercase tracking-wider placeholder:normal-case placeholder:font-normal placeholder:tracking-normal"
          />
          <select
            id="new-cls-grade"
            aria-label="Kademe"
            value={newClassGrade}
            onChange={(e) => setNewClassGrade(e.target.value)}
            className="ink-input w-full px-3 py-2 text-xs font-medium cursor-pointer"
          >
            {STANDARD_GRADE_LEVELS.map((grade) => (
              <option key={grade} value={grade}>
                {grade}
              </option>
            ))}
          </select>
          <select
            id="new-cls-subject"
            aria-label="Ders"
            value={newClassSubject}
            onChange={(e) => setNewClassSubject(e.target.value)}
            className="ink-input w-full px-3 py-2 text-xs font-medium cursor-pointer"
          >
            {STANDARD_SUBJECTS.map((subj) => (
              <option key={subj} value={subj}>
                {formatSubjectLabel(subj)}
              </option>
            ))}
          </select>
          <div className="flex items-center gap-2">
            <button
              type="submit"
              className="ink-btn-primary flex-1 px-3 py-2 text-xs font-semibold cursor-pointer"
            >
              Kaydet
            </button>
            <button
              type="button"
              onClick={() => {
                setShowNewClassForm(false);
                setNewClassError(null);
              }}
              aria-label="İptal"
              className="ink-btn-secondary p-2 cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
          {newClassError && (
            <div
              role="alert"
              className="sm:col-span-4 ink-notice-carmine px-3 py-2 text-xs font-semibold flex items-center gap-1.5"
            >
              <AlertCircle className="w-3.5 h-3.5 shrink-0" />
              {newClassError}
            </div>
          )}
        </form>
      )}

      {/* Classroom Selector Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
        {classrooms.map((cls) => {
          const isSelected = activeClassroom?.id === cls.id;
          const count = students.filter(
            (s) => s.classId === cls.id && !s.archived
          ).length;
          const matchingRubricCount = getRubricsForClassrooms(rubrics, [
            cls,
          ]).length;
          return (
            <div
              key={cls.id}
              className={`relative p-4 rounded-[4px] border transition-colors ${
                isSelected
                  ? 'bg-[var(--paper-sheet)] border-[var(--ink-primary)] border-l-[3px] border-l-[var(--accent-stamp)] shadow-[var(--shadow-sheet)]'
                  : 'bg-[var(--paper-sheet)]/75 border-[var(--ink-rule)] hover:border-[var(--ink-rule-strong)] hover:bg-[var(--paper-sheet)]'
              }`}
            >
              <button
                type="button"
                onClick={() => onSelectClass(cls.id)}
                className="w-full text-left cursor-pointer"
              >
                <div className="flex items-center justify-between mb-1.5">
                  <span className="text-[11px] font-mono-num uppercase tracking-wider text-[var(--ink-muted)]">
                    {cls.gradeLevel}
                  </span>
                  <div className="flex items-center gap-1.5 font-mono-num text-[11px] font-semibold">
                    <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-[3px] bg-[var(--paper-recessed)] text-[var(--ink-secondary)] border border-[var(--ink-rule)]">
                      <BookOpen className="w-3 h-3" />
                      {matchingRubricCount}
                    </span>
                    <span
                      className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded-[3px] border ${
                        isSelected
                          ? 'bg-[var(--ink-primary)] text-[var(--paper-sheet)] border-[var(--ink-primary)]'
                          : 'bg-[var(--paper-recessed)] text-[var(--ink-primary)] border-[var(--ink-rule)]'
                      }`}
                    >
                      <Users className="w-3 h-3" />
                      {count}
                    </span>
                  </div>
                </div>
                <div className="font-display text-lg font-semibold text-[var(--ink-primary)] leading-tight">
                  {cls.name}
                </div>
                <div className="text-xs text-[var(--ink-secondary)] mt-1 pr-7 truncate">
                  {formatSubjectLabel(cls.subject)}
                </div>
              </button>
              {onDeleteClassroom && isSelected && (
                <button
                  type="button"
                  onClick={() =>
                    setConfirmDeleteClassId(
                      confirmDeleteClassId === cls.id ? null : cls.id
                    )
                  }
                  aria-label={`${cls.name} sil`}
                  className="absolute bottom-3 right-3 p-1.5 text-[var(--ink-muted)] hover:text-[var(--accent-carmine)] rounded-[3px] cursor-pointer transition-colors"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              )}
            </div>
          );
        })}
      </div>

      {confirmDeleteClassId &&
        activeClassroom &&
        confirmDeleteClassId === activeClassroom.id &&
        (() => {
          const clsImpact = checkClassroomDeletionImpact(
            activeClassroom.id,
            classrooms,
            students,
            sessions
          );
          const canDeleteEmpty =
            clsImpact.studentCount === 0 && clsImpact.sessionCount === 0;
          return (
            <div
              role="alert"
              className="ink-notice-ochre px-4 py-3 flex items-center justify-between gap-3 text-xs"
            >
              <div className="flex items-center gap-2 min-w-0 font-semibold">
                <span className="truncate">{activeClassroom.name}</span>
                {!canDeleteEmpty && (
                  <span className="font-mono-num inline-flex items-center gap-1 shrink-0">
                    <Users className="w-3 h-3" />
                    {clsImpact.studentCount}
                  </span>
                )}
                {!canDeleteEmpty && (
                  <span className="font-mono-num inline-flex items-center gap-1 shrink-0">
                    <BookOpen className="w-3 h-3" />
                    {clsImpact.sessionCount}
                  </span>
                )}
              </div>
              <div className="flex items-center gap-1.5 shrink-0">
                {canDeleteEmpty && onDeleteClassroom && (
                  <button
                    type="button"
                    onClick={() => {
                      onDeleteClassroom(activeClassroom.id);
                      setConfirmDeleteClassId(null);
                    }}
                    className="ink-btn-danger px-3 py-1.5 font-semibold cursor-pointer"
                  >
                    Sil
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setConfirmDeleteClassId(null)}
                  aria-label="Kapat"
                  className="ink-btn-secondary p-1.5 cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          );
        })()}

      {importSuccessBanner && (
        <div
          role="status"
          aria-live="polite"
          className="ink-notice-pine px-3.5 py-2.5 text-xs font-semibold flex items-center gap-2"
        >
          <Check className="w-4 h-4 shrink-0" />
          {importSuccessBanner}
        </div>
      )}

      {!activeClassroom ? (
        <div className="folio-sheet p-10 flex flex-col items-center justify-center gap-3 text-center">
          <div className="w-11 h-11 rounded-[4px] bg-[var(--paper-recessed)] border border-[var(--ink-rule)] text-[var(--ink-muted)] flex items-center justify-center">
            <Users className="w-5 h-5" />
          </div>
          <div className="text-xs font-mono-num uppercase tracking-[0.14em] text-[var(--ink-muted)]">
            Sınıf yok
          </div>
          <button
            type="button"
            onClick={() => setShowNewClassForm(true)}
            className="ink-btn-stamp px-4 py-2.5 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            Sınıf
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
          {/* Left: Existing Students List */}
          <div className="lg:col-span-6 folio-sheet p-4 space-y-3.5">
            <div className="flex items-center justify-between gap-2 pb-2.5 border-b border-[var(--ink-rule)]">
              <h2 className="font-display text-base font-semibold text-[var(--ink-primary)] flex items-center gap-2">
                <Users className="w-4 h-4 text-[var(--accent-stamp)]" />
                <span>{activeClassroom.name}</span>
                <span className="font-mono-num text-xs text-[var(--ink-muted)] font-normal">
                  {classStudents.length}
                </span>
              </h2>
              {archivedCount > 0 && (
                <button
                  type="button"
                  onClick={() => setShowArchived(!showArchived)}
                  aria-pressed={showArchived}
                  aria-label="Arşiv"
                  className={`px-2.5 py-1 text-xs font-semibold rounded-[4px] flex items-center gap-1.5 cursor-pointer font-mono-num border transition-colors ${
                    showArchived
                      ? 'bg-[var(--ink-primary)] text-[var(--paper-sheet)] border-[var(--ink-primary)]'
                      : 'bg-[var(--paper-recessed)] text-[var(--ink-secondary)] border-[var(--ink-rule)] hover:text-[var(--ink-primary)]'
                  }`}
                >
                  <Archive className="w-3.5 h-3.5" />
                  {archivedCount}
                </button>
              )}
            </div>

            {/* Quick Single Student Form */}
            <form
              onSubmit={handleAddSingleStudent}
              className="folio-inset p-2.5 space-y-2"
            >
              <div className="grid grid-cols-12 gap-2">
                <input
                  type="text"
                  aria-label="No"
                  value={singleStudentNum}
                  onChange={(e) => setSingleStudentNum(e.target.value)}
                  placeholder="No"
                  className="ink-input col-span-3 px-2.5 py-1.5 text-xs font-mono-num"
                />
                <input
                  type="text"
                  aria-label="Ad"
                  value={singleFirstName}
                  onChange={(e) => setSingleFirstName(e.target.value)}
                  placeholder="Ad"
                  className="ink-input col-span-4 px-2.5 py-1.5 text-xs"
                />
                <input
                  type="text"
                  aria-label="Soyad"
                  value={singleLastName}
                  onChange={(e) => setSingleLastName(e.target.value)}
                  placeholder="Soyad"
                  className="ink-input col-span-3 px-2.5 py-1.5 text-xs"
                />
                <button
                  type="submit"
                  aria-label="Ekle"
                  className="ink-btn-stamp col-span-2 py-1.5 cursor-pointer flex items-center justify-center"
                >
                  <Plus className="w-4 h-4" />
                </button>
              </div>
              {singleStudentError && (
                <div
                  role="alert"
                  className="text-xs text-[var(--accent-carmine)] font-semibold flex items-center gap-1"
                >
                  <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                  {singleStudentError}
                </div>
              )}
            </form>

            {restoreError && (
              <div
                role="alert"
                className="ink-notice-carmine p-2.5 text-xs font-semibold flex items-center justify-between gap-2"
              >
                <span>{restoreError}</span>
                <button
                  type="button"
                  onClick={() => setRestoreError(null)}
                  aria-label="Kapat"
                  className="p-1 text-[var(--accent-carmine)] cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
            )}

            {/* Student Table */}
            <div className="border border-[var(--ink-rule)] rounded-[4px] overflow-hidden max-h-[520px] overflow-y-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="bg-[var(--paper-recessed)] border-b border-[var(--ink-rule-strong)] text-[11px] font-mono-num uppercase tracking-wider text-[var(--ink-muted)]">
                    <th className="py-2 px-3 w-16 font-semibold">No</th>
                    <th className="py-2 px-3 font-semibold">Ad</th>
                    <th className="py-2 px-3 font-semibold">Soyad</th>
                    <th className="py-2 px-2 w-14 text-center font-semibold">
                      <History className="w-3.5 h-3.5 mx-auto" />
                    </th>
                    <th className="py-2 px-3 w-20 text-right" />
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--ink-rule)] text-xs">
                  {classStudents.map((stu) => {
                    const split = splitTurkishFullName(stu.fullName);
                    const firstName = stu.firstName || split.firstName;
                    const lastName = stu.lastName || split.lastName;
                    const impact = checkStudentDeletionImpact(stu.id, sessions);
                    const isEditingThis = editingStudentId === stu.id;

                    return (
                      <tr
                        key={stu.id}
                        className={`${
                          stu.archived
                            ? 'bg-[var(--paper-recessed)]/70 text-[var(--ink-muted)]'
                            : 'hover:bg-[var(--paper-hover)]'
                        }`}
                      >
                        {isEditingThis ? (
                          <td colSpan={5} className="p-2.5 bg-[var(--paper-recessed)] space-y-2">
                            <div className="grid grid-cols-12 gap-1.5 items-center">
                              <input
                                type="text"
                                aria-label="No"
                                value={editNum}
                                onChange={(e) => setEditNum(e.target.value)}
                                className="ink-input col-span-2 px-2 py-1 text-xs font-mono-num"
                              />
                              <input
                                type="text"
                                aria-label="Ad"
                                value={editFirst}
                                onChange={(e) => setEditFirst(e.target.value)}
                                className="ink-input col-span-4 px-2 py-1 text-xs"
                              />
                              <input
                                type="text"
                                aria-label="Soyad"
                                value={editLast}
                                onChange={(e) => setEditLast(e.target.value)}
                                className="ink-input col-span-3 px-2 py-1 text-xs"
                              />
                              <div className="col-span-3 flex items-center justify-end gap-1">
                                <button
                                  type="button"
                                  onClick={() => handleSaveEditStudent(stu)}
                                  aria-label="Kaydet"
                                  className="ink-btn-primary p-1.5 cursor-pointer"
                                >
                                  <Check className="w-3.5 h-3.5" />
                                </button>
                                <button
                                  type="button"
                                  onClick={() => {
                                    setEditingStudentId(null);
                                    setEditError(null);
                                  }}
                                  aria-label="İptal"
                                  className="ink-btn-secondary p-1.5 cursor-pointer"
                                >
                                  <X className="w-3.5 h-3.5" />
                                </button>
                              </div>
                            </div>
                            {editError && (
                              <div className="text-xs text-[var(--accent-carmine)] font-semibold">
                                {editError}
                              </div>
                            )}
                          </td>
                        ) : (
                          <>
                            <td className="py-2 px-3 font-mono-num font-semibold text-[var(--ink-secondary)]">
                              {stu.studentNumber}
                            </td>
                            <td className="py-2 px-3 font-medium text-[var(--ink-primary)]">
                              {compactToMaxWords(firstName, 2)}
                            </td>
                            <td className="py-2 px-3 font-semibold text-[var(--ink-primary)]">
                              {compactToMaxWords(lastName, 2)}
                            </td>
                            <td className="py-2 px-2 text-center">
                              <button
                                type="button"
                                onClick={() => setHistoryStudent(stu)}
                                aria-label="Geçmiş"
                                className="inline-flex items-center justify-center min-w-[28px] text-[11px] font-mono-num font-semibold text-[var(--ink-secondary)] bg-[var(--paper-recessed)] hover:bg-[var(--paper-hover)] hover:text-[var(--ink-primary)] px-1.5 py-0.5 rounded-[3px] border border-[var(--ink-rule)] cursor-pointer transition-colors"
                              >
                                {impact.sessionCount}
                              </button>
                            </td>
                            <td className="py-2 px-3 text-right">
                              <div className="inline-flex items-center gap-0.5">
                                {!stu.archived && onUpdateStudent && (
                                  <button
                                    type="button"
                                    onClick={() => handleStartEditStudent(stu)}
                                    aria-label={`${stu.fullName} düzenle`}
                                    className="p-1.5 text-[var(--ink-muted)] hover:text-[var(--ink-primary)] cursor-pointer transition-colors"
                                  >
                                    <Edit3 className="w-3.5 h-3.5" />
                                  </button>
                                )}
                                {stu.archived && onUpdateStudent ? (
                                  <button
                                    type="button"
                                    onClick={() => {
                                      const normalizedStuNum = stu.studentNumber
                                        .trim()
                                        .toLocaleLowerCase('tr-TR');
                                      const conflictingActive = students.find(
                                        (other) =>
                                          other.id !== stu.id &&
                                          other.classId === stu.classId &&
                                          !other.archived &&
                                          other.studentNumber
                                            .trim()
                                            .toLocaleLowerCase('tr-TR') ===
                                            normalizedStuNum
                                      );
                                      if (conflictingActive) {
                                        setRestoreError(`#${stu.studentNumber}`);
                                        return;
                                      }
                                      setRestoreError(null);
                                      const nowIso = new Date().toISOString();
                                      onUpdateStudent({
                                        ...stu,
                                        archived: false,
                                        updatedAt: nowIso,
                                        auditLog: appendStudentAuditLog(
                                          stu.auditLog,
                                          {
                                            timestamp: nowIso,
                                            action: 'restored',
                                            details: 'Geri yüklendi',
                                          }
                                        ),
                                      });
                                    }}
                                    aria-label={`${stu.fullName} çıkar`}
                                    className="p-1.5 text-[var(--accent-pine)] hover:opacity-80 cursor-pointer transition-opacity"
                                  >
                                    <RotateCcw className="w-3.5 h-3.5" />
                                  </button>
                                ) : (
                                  <button
                                    type="button"
                                    onClick={() => onDeleteStudent(stu.id)}
                                    aria-label={
                                      impact.hasHistory
                                        ? `${stu.fullName} arşivle`
                                        : `${stu.fullName} sil`
                                    }
                                    className="p-1.5 text-[var(--ink-muted)] hover:text-[var(--accent-carmine)] cursor-pointer transition-colors"
                                  >
                                    {impact.hasHistory ? (
                                      <Archive className="w-3.5 h-3.5 text-[var(--accent-ochre)]" />
                                    ) : (
                                      <Trash2 className="w-3.5 h-3.5" />
                                    )}
                                  </button>
                                )}
                              </div>
                            </td>
                          </>
                        )}
                      </tr>
                    );
                  })}
                  {classStudents.length === 0 && (
                    <tr>
                      <td
                        colSpan={5}
                        className="py-8 text-center text-sm font-mono-num text-[var(--ink-muted)]"
                      >
                        —
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>

          {/* Right: Camera / File / Text Import */}
          <div className="lg:col-span-6 folio-sheet p-4 space-y-3.5">
            <div className="ink-segment-track grid grid-cols-3 gap-1">
              <button
                type="button"
                onClick={() => {
                  setImportTab('local_photo_ocr');
                  setOcrError(null);
                }}
                className={`py-2 px-2 text-xs font-semibold flex items-center justify-center gap-1 cursor-pointer transition-colors ${
                  importTab === 'local_photo_ocr'
                    ? 'ink-segment-active'
                    : 'ink-segment-idle'
                }`}
              >
                <Camera className="w-3.5 h-3.5 shrink-0" />
                Kamera Tara
              </button>
              <button
                type="button"
                onClick={() => {
                  setImportTab('file_import');
                  setOcrError(null);
                }}
                className={`py-2 px-2 text-xs font-semibold flex items-center justify-center gap-1 cursor-pointer transition-colors ${
                  importTab === 'file_import'
                    ? 'ink-segment-active'
                    : 'ink-segment-idle'
                }`}
              >
                <Upload className="w-3.5 h-3.5 shrink-0" />
                Dosya Yükle
              </button>
              <button
                type="button"
                onClick={() => {
                  setImportTab('local_text');
                  setOcrError(null);
                }}
                className={`py-2 px-2 text-xs font-semibold flex items-center justify-center gap-1 cursor-pointer transition-colors ${
                  importTab === 'local_text'
                    ? 'ink-segment-active'
                    : 'ink-segment-idle'
                }`}
              >
                <FileText className="w-3.5 h-3.5 shrink-0" />
                Metin Yapıştır
              </button>
            </div>

            {importTab === 'local_photo_ocr' ? (
              <Suspense
                fallback={
                  <div className="p-8 flex items-center justify-center text-[var(--ink-muted)]">
                    <Loader2 className="w-5 h-5 animate-spin" />
                  </div>
                }
              >
                <LocalOcrVerificationPanel
                  activeClassId={activeClassroom.id}
                  activeClassName={activeClassroom.name}
                  existingClassroomStudents={students.filter(
                    (s) => s.classId === activeClassroom.id
                  )}
                  onCommitStudents={(created) => {
                    onAddStudents(created);
                    setImportSuccessBanner(
                      `+${created.length} ${activeClassroom.name}`
                    );
                    setTimeout(() => setImportSuccessBanner(null), 3500);
                  }}
                />
              </Suspense>
            ) : importTab === 'file_import' ? (
              <label className="border border-dashed border-[var(--ink-rule-strong)] hover:border-[var(--accent-stamp)] rounded-[4px] py-8 px-4 bg-[var(--paper-recessed)]/65 hover:bg-[var(--paper-recessed)] flex flex-col items-center justify-center gap-2 cursor-pointer transition-colors">
                <input
                  type="file"
                  accept={ACCEPTED_ROSTER_FILE_EXTENSIONS}
                  disabled={fileImporting}
                  className="hidden"
                  onChange={async (e) => {
                    const file = e.target.files?.[0];
                    e.target.value = '';
                    if (!file) return;
                    setOcrError(null);
                    setFileImporting(true);
                    try {
                      const parsed = await parseRosterFile(file, existingNumbersSet);
                      if (parsed.length === 0) {
                        setOcrError('Satır yok');
                      } else {
                        setVerificationRows(revalidateRows(parsed));
                      }
                    } catch {
                      setOcrError('Dosya okunamadı');
                    } finally {
                      setFileImporting(false);
                    }
                  }}
                />
                {fileImporting ? (
                  <Loader2 className="w-6 h-6 text-[var(--accent-stamp)] animate-spin" />
                ) : (
                  <Upload className="w-6 h-6 text-[var(--accent-stamp)]" />
                )}
                <span className="text-xs font-semibold text-[var(--ink-primary)]">
                  Excel / CSV
                </span>
              </label>
            ) : (
              <div className="space-y-2.5">
                <textarea
                  id="bulk-roster-textarea"
                  aria-label="Liste"
                  rows={5}
                  value={bulkText}
                  onChange={(e) => setBulkText(e.target.value)}
                  placeholder="101 Ad Soyad"
                  className="ink-input w-full p-3 text-xs font-mono-num"
                />

                <button
                  type="button"
                  onClick={handleParseLocalRoster}
                  disabled={!bulkText.trim()}
                  className="ink-btn-primary w-full py-2 px-4 text-xs font-semibold disabled:opacity-40 cursor-pointer"
                >
                  Ayrıştır
                </button>
              </div>
            )}

            {ocrError && (
              <div
                role="alert"
                className="ink-notice-carmine flex items-center gap-2 text-xs px-3 py-2 font-semibold"
              >
                <AlertCircle className="w-4 h-4 shrink-0" />
                <span>{ocrError}</span>
              </div>
            )}

            {verificationRows.length > 0 && (
              <div className="folio-inset p-3 space-y-2.5">
                <div className="flex items-center justify-between gap-2 text-xs font-mono-num">
                  <div className="flex items-center gap-2 font-semibold">
                    <span className="text-[var(--accent-pine)]">{validRowCount} ✓</span>
                    {invalidRowCount > 0 && (
                      <span className="text-[var(--accent-carmine)]">{invalidRowCount} !</span>
                    )}
                  </div>
                  <button
                    type="button"
                    onClick={() => setVerificationRows([])}
                    aria-label="Temizle"
                    className="p-1 text-[var(--ink-muted)] hover:text-[var(--ink-primary)] cursor-pointer"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>

                <div className="max-h-60 overflow-y-auto border border-[var(--ink-rule)] rounded-[4px] bg-[var(--paper-sheet)]">
                  <table className="w-full text-left border-collapse text-xs">
                    <thead>
                      <tr className="bg-[var(--paper-recessed)] border-b border-[var(--ink-rule)] text-[10px] font-mono-num uppercase tracking-wider text-[var(--ink-muted)]">
                        <th className="p-2 w-20 font-semibold">No</th>
                        <th className="p-2 font-semibold">Ad</th>
                        <th className="p-2 font-semibold">Soyad</th>
                        <th className="p-2 w-8" />
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[var(--ink-rule)]">
                      {verificationRows.map((row, rIdx) => (
                        <React.Fragment key={rIdx}>
                          <tr
                            className={
                              row.isValid
                                ? 'bg-[var(--paper-sheet)]'
                                : 'bg-[var(--accent-carmine-soft)]'
                            }
                          >
                            <td className="p-1.5">
                              <input
                                type="text"
                                aria-label={`${rIdx + 1} No`}
                                value={row.studentNumber}
                                placeholder="No"
                                onChange={(e) => {
                                  const updated = verificationRows.map(
                                    (item, i) =>
                                      i === rIdx
                                        ? {
                                            ...item,
                                            studentNumber: e.target.value,
                                          }
                                        : item
                                  );
                                  setVerificationRows(revalidateRows(updated));
                                }}
                                className={`ink-input w-full px-2 py-1 text-xs font-mono-num ${
                                  !row.studentNumber
                                    ? 'border-[var(--accent-carmine)]'
                                    : ''
                                }`}
                              />
                            </td>
                            <td className="p-1.5">
                              <input
                                type="text"
                                aria-label={`${rIdx + 1} Ad`}
                                value={row.firstName}
                                placeholder="Ad"
                                onChange={(e) => {
                                  const updated = verificationRows.map(
                                    (item, i) =>
                                      i === rIdx
                                        ? { ...item, firstName: e.target.value }
                                        : item
                                  );
                                  setVerificationRows(revalidateRows(updated));
                                }}
                                className="ink-input w-full px-2 py-1 text-xs"
                              />
                            </td>
                            <td className="p-1.5">
                              <input
                                type="text"
                                aria-label={`${rIdx + 1} Soyad`}
                                value={row.lastName}
                                placeholder="Soyad"
                                onChange={(e) => {
                                  const updated = verificationRows.map(
                                    (item, i) =>
                                      i === rIdx
                                        ? { ...item, lastName: e.target.value }
                                        : item
                                  );
                                  setVerificationRows(revalidateRows(updated));
                                }}
                                className={`ink-input w-full px-2 py-1 text-xs ${
                                  !row.lastName
                                    ? 'border-[var(--accent-carmine)]'
                                    : ''
                                }`}
                              />
                            </td>
                            <td className="p-1.5 text-center">
                              <button
                                type="button"
                                onClick={() => {
                                  const filtered = verificationRows.filter(
                                    (_, i) => i !== rIdx
                                  );
                                  setVerificationRows(revalidateRows(filtered));
                                }}
                                aria-label={`${rIdx + 1} sil`}
                                className="text-[var(--ink-muted)] hover:text-[var(--accent-carmine)] cursor-pointer"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            </td>
                          </tr>
                          {!row.isValid && (
                            <tr className="bg-[var(--accent-carmine-soft)]">
                              <td
                                colSpan={4}
                                className="px-2 py-1 text-[11px] font-semibold text-[var(--accent-carmine)]"
                              >
                                <div className="flex flex-wrap items-center gap-1">
                                  {row.validationErrors.map((err, eIdx) => (
                                    <span
                                      key={eIdx}
                                      className="px-1.5 py-0.5 rounded-[2px] border border-[var(--accent-carmine-rule)]"
                                    >
                                      {formatCompactError(err)}
                                    </span>
                                  ))}
                                </div>
                              </td>
                            </tr>
                          )}
                        </React.Fragment>
                      ))}
                    </tbody>
                  </table>
                </div>

                <button
                  type="button"
                  disabled={validRowCount === 0}
                  onClick={handleCommitVerifiedRoster}
                  className="ink-btn-stamp w-full py-2 px-4 text-xs font-semibold disabled:opacity-40 flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  <Check className="w-4 h-4" />
                  Kaydet ({validRowCount})
                </button>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Student Audit History Modal */}
      {historyStudent && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={historyStudent.fullName}
          onClick={() => setHistoryStudent(null)}
          className="fixed inset-0 z-50 bg-[#151310]/65 backdrop-blur-[2px] flex items-center justify-center p-4"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="folio-modal max-w-md w-full p-5 space-y-3.5"
          >
            <div className="flex items-center justify-between border-b border-[var(--ink-rule)] pb-2.5">
              <div className="flex items-center gap-2 min-w-0">
                <span className="font-mono-num text-xs font-semibold text-[var(--accent-stamp)]">
                  #{historyStudent.studentNumber}
                </span>
                <h3 className="font-display text-base font-semibold text-[var(--ink-primary)] truncate">
                  {formatStudentShortName(historyStudent.fullName)}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setHistoryStudent(null)}
                aria-label="Kapat"
                className="p-1 text-[var(--ink-muted)] hover:text-[var(--ink-primary)] cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {(() => {
              const impact = checkStudentDeletionImpact(
                historyStudent.id,
                sessions
              );
              return (
                <div className="grid grid-cols-2 gap-2 text-center text-xs">
                  <div className="folio-inset p-2.5">
                    <div className="text-[11px] text-[var(--ink-muted)]">Oturum</div>
                    <div className="font-mono-num text-base font-semibold text-[var(--ink-primary)]">
                      {impact.sessionCount}
                    </div>
                  </div>
                  <div className="folio-inset p-2.5">
                    <div className="text-[11px] text-[var(--ink-muted)]">Grup</div>
                    <div className="font-mono-num text-base font-semibold text-[var(--ink-primary)]">
                      {impact.groupCount}
                    </div>
                  </div>
                </div>
              );
            })()}

            {historyStudent.auditLog && historyStudent.auditLog.length > 0 ? (
              <div className="max-h-48 overflow-y-auto divide-y divide-[var(--ink-rule)] border border-[var(--ink-rule)] rounded-[4px] text-xs">
                {historyStudent.auditLog.map((entry, idx) => (
                  <div key={idx} className="p-2.5 bg-[var(--paper-sheet)]">
                    <div className="font-mono-num text-[10px] text-[var(--ink-muted)]">
                      {entry.timestamp.slice(0, 10)}
                    </div>
                    <div className="text-[var(--ink-primary)] font-medium mt-0.5">
                      {compactToMaxWords(entry.details, 3)}
                    </div>
                  </div>
                ))}
              </div>
            ) : (
              <p className="text-center text-xs font-mono-num text-[var(--ink-muted)] py-2">
                —
              </p>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
