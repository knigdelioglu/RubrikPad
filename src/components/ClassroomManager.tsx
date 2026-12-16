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

  const [importTab, setImportTab] = useState<'local_photo_ocr' | 'local_text'>(
    'local_photo_ocr'
  );
  const [bulkText, setBulkText] = useState('');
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
      setNewClassError(validation.error || 'Geçersiz');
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
      setSingleStudentError(validation.error || 'Geçersiz');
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
      setEditError(validation.error || 'Geçersiz');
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
    setImportSuccessBanner(`+${created.length} · ${activeClassroom.name}`);
    setTimeout(() => setImportSuccessBanner(null), 3500);
  };

  const invalidRowCount = verificationRows.filter((r) => !r.isValid).length;
  const validRowCount = verificationRows.filter((r) => r.isValid).length;

  return (
    <div className="w-full max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-6 space-y-5">
      {/* Header */}
      <div className="flex items-center justify-between gap-4 border-b border-slate-200 pb-4">
        <h1 className="text-xl font-extrabold text-slate-900 tracking-tight">
          Sınıflar
        </h1>

        {(classrooms.length > 0 || showNewClassForm) && (
          <button
            type="button"
            onClick={() => setShowNewClassForm(!showNewClassForm)}
            className="px-3.5 py-2 text-xs font-bold text-white bg-blue-900 hover:bg-blue-950 rounded-xl flex items-center gap-1.5 cursor-pointer shadow-xs"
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
          className="bg-white border border-slate-300 rounded-2xl p-4 grid grid-cols-1 sm:grid-cols-4 gap-3 items-center shadow-xs"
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
            className="w-full px-3 py-2 text-xs font-bold uppercase tracking-wider bg-white border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-blue-900 placeholder:normal-case placeholder:font-normal placeholder:tracking-normal"
          />
          <select
            id="new-cls-grade"
            aria-label="Kademe"
            value={newClassGrade}
            onChange={(e) => setNewClassGrade(e.target.value)}
            className="w-full px-3 py-2 text-xs font-medium bg-white border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-blue-900"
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
            className="w-full px-3 py-2 text-xs font-medium bg-white border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-blue-900"
          >
            {STANDARD_SUBJECTS.map((subj) => (
              <option key={subj} value={subj}>
                {subj}
              </option>
            ))}
          </select>
          <div className="flex items-center gap-2">
            <button
              type="submit"
              className="flex-1 px-3 py-2 text-xs font-bold text-white bg-blue-900 rounded-xl hover:bg-blue-950 cursor-pointer"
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
              className="p-2 text-slate-500 bg-slate-100 rounded-xl hover:bg-slate-200 cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
          {newClassError && (
            <div
              role="alert"
              className="sm:col-span-4 text-xs text-red-700 font-semibold flex items-center gap-1.5"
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
              className={`relative p-3.5 rounded-2xl border transition-all ${
                isSelected
                  ? 'bg-slate-100 border-2 border-blue-900 shadow-xs'
                  : 'bg-white border-slate-200 hover:border-slate-300'
              }`}
            >
              <button
                type="button"
                onClick={() => onSelectClass(cls.id)}
                className="w-full text-left cursor-pointer"
              >
                <div className="flex items-center justify-between mb-1">
                  <span className="text-xs font-semibold text-slate-500">
                    {cls.gradeLevel}
                  </span>
                  <div className="flex items-center gap-1.5 font-mono-num text-[11px] font-bold">
                    <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-blue-50 text-blue-950 border border-blue-200">
                      <BookOpen className="w-3 h-3" />
                      {matchingRubricCount}
                    </span>
                    <span
                      className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded ${
                        isSelected
                          ? 'bg-blue-900 text-white'
                          : 'bg-slate-100 text-slate-700'
                      }`}
                    >
                      <Users className="w-3 h-3" />
                      {count}
                    </span>
                  </div>
                </div>
                <div className="text-base font-extrabold text-slate-900">
                  {cls.name}
                </div>
                <div className="text-xs text-slate-500 mt-0.5 pr-7 truncate">
                  {cls.subject}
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
                  className="absolute bottom-3 right-3 p-1.5 text-slate-400 hover:text-red-600 rounded-lg cursor-pointer"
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
              className="bg-amber-50 border border-amber-300 rounded-xl px-4 py-3 flex items-center justify-between gap-3 text-xs text-amber-950"
            >
              <span className="font-bold truncate">
                {activeClassroom.name}
                {!canDeleteEmpty && ` · ${clsImpact.studentCount}/${clsImpact.sessionCount}`}
              </span>
              <div className="flex items-center gap-1.5 shrink-0">
                {canDeleteEmpty && onDeleteClassroom && (
                  <button
                    type="button"
                    onClick={() => {
                      onDeleteClassroom(activeClassroom.id);
                      setConfirmDeleteClassId(null);
                    }}
                    className="px-3 py-1.5 rounded-lg bg-red-600 hover:bg-red-700 text-white font-bold cursor-pointer"
                  >
                    Sil
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setConfirmDeleteClassId(null)}
                  aria-label="Kapat"
                  className="p-1.5 rounded-lg bg-white border border-slate-300 text-slate-600 cursor-pointer"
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
          className="bg-slate-100 border border-slate-300 text-slate-900 px-3.5 py-2.5 rounded-xl text-xs font-bold flex items-center gap-2"
        >
          <Check className="w-4 h-4 text-blue-900 shrink-0" />
          {importSuccessBanner}
        </div>
      )}

      {!activeClassroom ? (
        <div className="bg-white border border-slate-200 rounded-2xl p-8 flex justify-center">
          <button
            type="button"
            onClick={() => setShowNewClassForm(true)}
            className="px-4 py-2.5 text-xs font-bold text-white bg-blue-900 hover:bg-blue-950 rounded-xl inline-flex items-center gap-1.5 cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            Sınıf
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
          {/* Left: Existing Students List */}
          <div className="lg:col-span-6 bg-white border border-slate-200 rounded-2xl p-4 space-y-3.5">
            <div className="flex items-center justify-between gap-2 pb-2.5 border-b border-slate-200">
              <h2 className="text-sm font-bold text-slate-900 flex items-center gap-2">
                <Users className="w-4 h-4 text-blue-900" />
                <span>{activeClassroom.name}</span>
                <span className="font-mono-num text-xs text-slate-400">
                  {classStudents.length}
                </span>
              </h2>
              {archivedCount > 0 && (
                <button
                  type="button"
                  onClick={() => setShowArchived(!showArchived)}
                  aria-pressed={showArchived}
                  aria-label="Arşiv"
                  className={`px-2.5 py-1 text-xs font-bold rounded-lg flex items-center gap-1.5 cursor-pointer font-mono-num ${
                    showArchived
                      ? 'bg-slate-900 text-white'
                      : 'text-slate-600 bg-slate-100 hover:bg-slate-200'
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
              className="space-y-2 bg-slate-50 p-2.5 rounded-xl border border-slate-200"
            >
              <div className="grid grid-cols-12 gap-2">
                <input
                  type="text"
                  aria-label="No"
                  value={singleStudentNum}
                  onChange={(e) => setSingleStudentNum(e.target.value)}
                  placeholder="No"
                  className="col-span-3 px-2.5 py-1.5 text-xs font-mono-num bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-900"
                />
                <input
                  type="text"
                  aria-label="Ad"
                  value={singleFirstName}
                  onChange={(e) => setSingleFirstName(e.target.value)}
                  placeholder="Ad"
                  className="col-span-4 px-2.5 py-1.5 text-xs bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-900"
                />
                <input
                  type="text"
                  aria-label="Soyad"
                  value={singleLastName}
                  onChange={(e) => setSingleLastName(e.target.value)}
                  placeholder="Soyad"
                  className="col-span-3 px-2.5 py-1.5 text-xs bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-900"
                />
                <button
                  type="submit"
                  aria-label="Ekle"
                  className="col-span-2 py-1.5 text-white bg-blue-900 hover:bg-blue-950 rounded-lg cursor-pointer flex items-center justify-center"
                >
                  <Plus className="w-4 h-4" />
                </button>
              </div>
              {singleStudentError && (
                <div
                  role="alert"
                  className="text-xs text-red-700 font-semibold flex items-center gap-1"
                >
                  <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                  {singleStudentError}
                </div>
              )}
            </form>

            {restoreError && (
              <div
                role="alert"
                className="p-2.5 rounded-xl bg-red-50 border border-red-200 text-xs text-red-800 font-semibold flex items-center justify-between gap-2"
              >
                <span>{restoreError}</span>
                <button
                  type="button"
                  onClick={() => setRestoreError(null)}
                  aria-label="Kapat"
                  className="p-1 text-red-700 cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
            )}

            {/* Student Table */}
            <div className="border border-slate-200 rounded-xl overflow-hidden max-h-[520px] overflow-y-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="bg-slate-50 border-b border-slate-200 text-[11px] font-bold text-slate-500">
                    <th className="py-2 px-3 w-16">No</th>
                    <th className="py-2 px-3">Ad</th>
                    <th className="py-2 px-3">Soyad</th>
                    <th className="py-2 px-2 w-14 text-center">
                      <History className="w-3.5 h-3.5 mx-auto" />
                    </th>
                    <th className="py-2 px-3 w-20 text-right" />
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200 text-xs">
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
                            ? 'bg-slate-100/80 text-slate-400'
                            : 'hover:bg-slate-50/80'
                        }`}
                      >
                        {isEditingThis ? (
                          <td colSpan={5} className="p-2.5 bg-slate-50 space-y-2">
                            <div className="grid grid-cols-12 gap-1.5 items-center">
                              <input
                                type="text"
                                aria-label="No"
                                value={editNum}
                                onChange={(e) => setEditNum(e.target.value)}
                                className="col-span-2 px-2 py-1 text-xs font-mono-num bg-white border border-slate-400 rounded-lg"
                              />
                              <input
                                type="text"
                                aria-label="Ad"
                                value={editFirst}
                                onChange={(e) => setEditFirst(e.target.value)}
                                className="col-span-4 px-2 py-1 text-xs bg-white border border-slate-400 rounded-lg"
                              />
                              <input
                                type="text"
                                aria-label="Soyad"
                                value={editLast}
                                onChange={(e) => setEditLast(e.target.value)}
                                className="col-span-3 px-2 py-1 text-xs bg-white border border-slate-400 rounded-lg"
                              />
                              <div className="col-span-3 flex items-center justify-end gap-1">
                                <button
                                  type="button"
                                  onClick={() => handleSaveEditStudent(stu)}
                                  aria-label="Kaydet"
                                  className="p-1.5 text-white bg-blue-900 rounded-lg cursor-pointer"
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
                                  className="p-1.5 text-slate-600 bg-white border border-slate-300 rounded-lg cursor-pointer"
                                >
                                  <X className="w-3.5 h-3.5" />
                                </button>
                              </div>
                            </div>
                            {editError && (
                              <div className="text-xs text-red-700 font-semibold">
                                {editError}
                              </div>
                            )}
                          </td>
                        ) : (
                          <>
                            <td className="py-2 px-3 font-mono-num font-bold text-slate-600">
                              {stu.studentNumber}
                            </td>
                            <td className="py-2 px-3 font-medium text-slate-900">
                              {firstName}
                            </td>
                            <td className="py-2 px-3 font-semibold text-slate-900">
                              {lastName}
                            </td>
                            <td className="py-2 px-2 text-center">
                              <button
                                type="button"
                                onClick={() => setHistoryStudent(stu)}
                                aria-label="Geçmiş"
                                className="inline-flex items-center justify-center min-w-[28px] text-[11px] font-mono-num font-bold text-slate-700 bg-slate-100 hover:bg-slate-200 px-1.5 py-0.5 rounded border border-slate-200 cursor-pointer"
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
                                    className="p-1.5 text-slate-400 hover:text-blue-900 cursor-pointer"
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
                                    className="p-1.5 text-blue-900 hover:text-blue-950 cursor-pointer"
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
                                    className="p-1.5 text-slate-400 hover:text-red-600 cursor-pointer"
                                  >
                                    {impact.hasHistory ? (
                                      <Archive className="w-3.5 h-3.5 text-amber-700" />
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
                        className="py-8 text-center text-sm font-mono-num text-slate-400"
                      >
                        —
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>

          {/* Right: OCR & Text Import */}
          <div className="lg:col-span-6 bg-white border border-slate-200 rounded-2xl p-4 space-y-3.5">
            <div className="grid grid-cols-2 gap-1 p-1 bg-slate-100 rounded-xl">
              <button
                type="button"
                onClick={() => {
                  setImportTab('local_photo_ocr');
                  setOcrError(null);
                }}
                className={`py-2 px-3 rounded-lg text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer transition-colors ${
                  importTab === 'local_photo_ocr'
                    ? 'bg-blue-900 text-white shadow-2xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                <Camera className="w-3.5 h-3.5" />
                OCR
              </button>
              <button
                type="button"
                onClick={() => {
                  setImportTab('local_text');
                  setOcrError(null);
                }}
                className={`py-2 px-3 rounded-lg text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer transition-colors ${
                  importTab === 'local_text'
                    ? 'bg-blue-900 text-white shadow-2xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                <FileText className="w-3.5 h-3.5" />
                Metin
              </button>
            </div>

            {importTab === 'local_photo_ocr' ? (
              <Suspense
                fallback={
                  <div className="p-8 flex items-center justify-center text-slate-400">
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
                      `+${created.length} · ${activeClassroom.name}`
                    );
                    setTimeout(() => setImportSuccessBanner(null), 3500);
                  }}
                />
              </Suspense>
            ) : (
              <div className="space-y-2.5">
                <textarea
                  id="bulk-roster-textarea"
                  aria-label="Liste"
                  rows={5}
                  value={bulkText}
                  onChange={(e) => setBulkText(e.target.value)}
                  placeholder={'101 Ad Soyad\n102 Ad Soyad'}
                  className="w-full p-3 text-xs font-mono-num bg-slate-50 border border-slate-300 rounded-xl focus:bg-white focus:outline-none focus:ring-2 focus:ring-blue-900"
                />

                <button
                  type="button"
                  onClick={handleParseLocalRoster}
                  disabled={!bulkText.trim()}
                  className="w-full py-2 px-4 text-xs font-bold text-white bg-blue-900 hover:bg-blue-950 disabled:opacity-40 rounded-xl cursor-pointer"
                >
                  Ayrıştır
                </button>
              </div>
            )}

            {ocrError && (
              <div
                role="alert"
                className="flex items-center gap-2 text-xs text-red-900 bg-red-50 border border-red-200 rounded-xl px-3 py-2 font-semibold"
              >
                <AlertCircle className="w-4 h-4 shrink-0 text-red-700" />
                <span>{ocrError}</span>
              </div>
            )}

            {verificationRows.length > 0 && (
              <div className="border border-slate-200 rounded-xl p-3 bg-slate-50 space-y-2.5">
                <div className="flex items-center justify-between gap-2 text-xs font-mono-num">
                  <span className="font-bold text-slate-900">
                    {validRowCount} ✓
                    {invalidRowCount > 0 ? ` · ${invalidRowCount} !` : ''}
                  </span>
                  <button
                    type="button"
                    onClick={() => setVerificationRows([])}
                    aria-label="Temizle"
                    className="p-1 text-slate-400 hover:text-slate-800 cursor-pointer"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>

                <div className="max-h-60 overflow-y-auto border border-slate-200 rounded-lg bg-white">
                  <table className="w-full text-left border-collapse text-xs">
                    <thead>
                      <tr className="bg-slate-100 border-b border-slate-200 text-[10px] font-bold text-slate-600">
                        <th className="p-2 w-20">No</th>
                        <th className="p-2">Ad</th>
                        <th className="p-2">Soyad</th>
                        <th className="p-2 w-8" />
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-200">
                      {verificationRows.map((row, rIdx) => (
                        <React.Fragment key={rIdx}>
                          <tr className={row.isValid ? 'bg-white' : 'bg-red-50/70'}>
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
                                className={`w-full px-2 py-1 text-xs font-mono-num rounded border ${
                                  !row.studentNumber
                                    ? 'border-red-400 bg-red-50'
                                    : 'border-slate-300 bg-white'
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
                                className="w-full px-2 py-1 text-xs rounded border border-slate-300 bg-white"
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
                                className={`w-full px-2 py-1 text-xs rounded border ${
                                  !row.lastName
                                    ? 'border-red-400 bg-red-50'
                                    : 'border-slate-300 bg-white'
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
                                className="text-slate-400 hover:text-red-600 cursor-pointer"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            </td>
                          </tr>
                          {!row.isValid && (
                            <tr className="bg-red-50/90">
                              <td
                                colSpan={4}
                                className="px-2 py-1 text-[11px] font-semibold text-red-800"
                              >
                                {row.validationErrors.join(' · ')}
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
                  className="w-full py-2 px-4 text-xs font-bold text-white bg-blue-900 hover:bg-blue-950 disabled:opacity-40 rounded-xl flex items-center justify-center gap-1.5 cursor-pointer"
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
          className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="bg-white border border-slate-200 rounded-2xl max-w-md w-full p-5 space-y-3.5 shadow-xl"
          >
            <div className="flex items-center justify-between border-b border-slate-200 pb-2.5">
              <div className="flex items-center gap-2 min-w-0">
                <span className="font-mono-num text-xs font-bold text-blue-900">
                  #{historyStudent.studentNumber}
                </span>
                <h3 className="text-sm font-bold text-slate-900 truncate">
                  {historyStudent.fullName}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setHistoryStudent(null)}
                aria-label="Kapat"
                className="p-1 text-slate-400 hover:text-slate-900 cursor-pointer"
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
                  <div className="bg-slate-50 border border-slate-200 rounded-xl p-2.5">
                    <div className="text-[11px] text-slate-500">Oturum</div>
                    <div className="font-mono-num text-base font-extrabold text-slate-900">
                      {impact.sessionCount}
                    </div>
                  </div>
                  <div className="bg-slate-50 border border-slate-200 rounded-xl p-2.5">
                    <div className="text-[11px] text-slate-500">Grup</div>
                    <div className="font-mono-num text-base font-extrabold text-slate-900">
                      {impact.groupCount}
                    </div>
                  </div>
                </div>
              );
            })()}

            {historyStudent.auditLog && historyStudent.auditLog.length > 0 ? (
              <div className="max-h-48 overflow-y-auto divide-y divide-slate-200 border border-slate-200 rounded-xl text-xs">
                {historyStudent.auditLog.map((entry, idx) => (
                  <div key={idx} className="p-2.5 bg-white">
                    <div className="font-mono-num text-[10px] text-slate-400">
                      {entry.timestamp.slice(0, 19).replace('T', ' ')}
                    </div>
                    <div className="text-slate-800 font-medium mt-0.5">
                      {entry.details}
                    </div>
                  </div>
                ))}
              </div>
            ) : (
              <p className="text-center text-xs font-mono-num text-slate-400 py-2">
                —
              </p>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
