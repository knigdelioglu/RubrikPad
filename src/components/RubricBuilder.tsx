import React, { useState, useMemo, useEffect } from 'react';
import {
  Plus,
  Trash2,
  Check,
  Scale,
  Edit3,
  Copy,
  AlertTriangle,
  BookOpen,
  FileDown,
  X,
} from 'lucide-react';
import type {
  Classroom,
  Rubric,
  RubricCriterion,
  Student,
  EvaluationSession,
} from '../types.ts';
import {
  validateRubric,
  checkRubricDeletionImpact,
  createUniqueEntityId,
  isDualBookSpeakingRubric,
  getCriterionSection,
  sanitizeExportFilename,
} from '../domain/rubricMigration.ts';
import { describeScoringProfile } from '../scoring/index.ts';
import {
  RubrikService,
  STANDARD_GRADE_LEVELS,
  STANDARD_SUBJECTS,
  getEffectiveRubricGradeLevel,
  getEffectiveRubricSubject,
  summarizeRubricCatalogByGradeAndSubject,
  normalizeGradeLevel,
  normalizeSubjectName,
  type CurriculumGroupSummary,
} from '../services/RubrikService.ts';

interface RubricBuilderProps {
  rubrics: Rubric[];
  allRubrics?: Rubric[];
  catalogSummaries?: CurriculumGroupSummary[];
  sessions?: EvaluationSession[];
  classrooms?: Classroom[];
  students?: Student[];
  selectedGradeLevel?: string;
  selectedSubject?: string;
  onChangeGradeLevel?: (gradeLevel: string) => void;
  onChangeSubject?: (subject: string) => void;
  onSaveRubric: (rubric: Rubric) => void;
  onDeleteRubric: (rubricId: string) => void;
}

const DEFAULT_LEVELS = [
  {
    level: 0,
    label: 'Gözlenmedi',
    points: 0,
    description: 'Beklenen ölçüt çalışması hiç sergilenmemiştir.',
  },
  {
    level: 1,
    label: 'Destek',
    points: 1,
    description: 'Temel adımlarda yoğun öğretmen rehberliğine ihtiyaç duyar.',
  },
  {
    level: 2,
    label: 'Gelişmekte',
    points: 2,
    description: 'Beklenen beceriyi kısmen sergiler, küçük hatırlatmalarla ilerler.',
  },
  {
    level: 3,
    label: 'Yetkin',
    points: 3,
    description: 'Hedef kazanımı bağımsız ve doğru biçimde yerine getirir.',
  },
  {
    level: 4,
    label: 'Örnek',
    points: 4,
    description: 'Beceriyi üst düzeyde, özgün ve arkadaşlarına rehberlik ederek sergiler.',
  },
];

export const RubricBuilder: React.FC<RubricBuilderProps> = ({
  rubrics,
  allRubrics,
  catalogSummaries: externalCatalogSummaries,
  sessions = [],
  classrooms = [],
  students = [],
  selectedGradeLevel: externalGradeLevel,
  selectedSubject: externalSubject,
  onChangeGradeLevel,
  onChangeSubject,
  onSaveRubric,
  onDeleteRubric,
}) => {
  const [internalGradeLevel, setInternalGradeLevel] = useState<string>(
    RubrikService.DEFAULT_GRADE_LEVEL
  );
  const [internalSubject, setInternalSubject] = useState<string>(
    RubrikService.DEFAULT_SUBJECT
  );

  const activeGradeFilter =
    externalGradeLevel !== undefined ? externalGradeLevel : internalGradeLevel;
  const activeSubjectFilter =
    externalSubject !== undefined ? externalSubject : internalSubject;

  const handleSetGradeFilter = (grade: string) => {
    setInternalGradeLevel(grade);
    onChangeGradeLevel?.(grade);
  };

  const handleSetSubjectFilter = (subject: string) => {
    setInternalSubject(subject);
    onChangeSubject?.(subject);
  };

  const filteredRubrics = useMemo(
    () =>
      RubrikService.filterRubricsForSelection(
        rubrics,
        activeGradeFilter,
        activeSubjectFilter
      ),
    [rubrics, activeGradeFilter, activeSubjectFilter]
  );

  const catalogSummaries = useMemo(
    () =>
      externalCatalogSummaries ??
      summarizeRubricCatalogByGradeAndSubject(allRubrics ?? rubrics),
    [externalCatalogSummaries, allRubrics, rubrics]
  );

  const [selectedRubricId, setSelectedRubricId] = useState<string>(
    () => filteredRubrics[0]?.id || ''
  );
  const [isEditing, setIsEditing] = useState(false);

  useEffect(() => {
    if (
      filteredRubrics.length > 0 &&
      !filteredRubrics.some((r) => r.id === selectedRubricId)
    ) {
      setSelectedRubricId(filteredRubrics[0].id);
    } else if (filteredRubrics.length === 0) {
      setSelectedRubricId('');
    }
  }, [filteredRubrics, selectedRubricId]);

  const activeRubric = useMemo(
    () =>
      filteredRubrics.find((r) => r.id === selectedRubricId) ||
      filteredRubrics[0],
    [filteredRubrics, selectedRubricId]
  );

  const [draftRubric, setDraftRubric] = useState<Rubric | null>(null);
  const [saveNotification, setSaveNotification] = useState<string | null>(null);
  const [validationErrors, setValidationErrors] = useState<string[]>([]);
  const [confirmDeleteRubricId, setConfirmDeleteRubricId] = useState<string | null>(null);
  const [sheetClassId, setSheetClassId] = useState('');
  const [pdfExporting, setPdfExporting] = useState(false);
  const [pdfExportMessage, setPdfExportMessage] = useState<{ error: boolean; text: string } | null>(null);

  const exportRubrics = async (items: Rubric[], filename: string) => {
    if (pdfExporting) return;
    setPdfExporting(true);
    setPdfExportMessage(null);
    try {
      const { downloadRubricCatalogPdfFile } = await import('../utils/pdfGenerator.ts');
      const saved = await downloadRubricCatalogPdfFile(items, filename);
      if (saved) setPdfExportMessage({ error: false, text: saved });
    } catch {
      setPdfExportMessage({ error: true, text: 'Hata' });
    } finally {
      setPdfExporting(false);
    }
  };

  const exportBlankSheet = async () => {
    const classroom = classrooms.find(item => item.id === sheetClassId);
    if (!classroom || !activeRubric || pdfExporting) return;
    setPdfExporting(true);
    setPdfExportMessage(null);
    try {
      const { downloadBlankRubricSheetPdfFile } = await import('../utils/pdfGenerator.ts');
      const filename = `${sanitizeExportFilename(`${classroom.gradeLevel}-${classroom.name}-${activeRubric.title}-bos-cizelge`, 'bos-cizelge')}.pdf`;
      const saved = await downloadBlankRubricSheetPdfFile(activeRubric, classroom, students, filename);
      if (saved) setPdfExportMessage({ error: false, text: saved });
    } catch {
      setPdfExportMessage({ error: true, text: 'Hata' });
    } finally {
      setPdfExporting(false);
    }
  };

  const handleStartEdit = (rubric: Rubric) => {
    const cloned: Rubric = JSON.parse(JSON.stringify(rubric));
    cloned.gradeLevel = getEffectiveRubricGradeLevel(rubric);
    cloned.subject = getEffectiveRubricSubject(rubric);
    setDraftRubric(cloned);
    setValidationErrors([]);
    setIsEditing(true);
  };

  const handleStartCreateNew = () => {
    const defaultGrade =
      normalizeGradeLevel(activeGradeFilter) || '11. Sınıf';
    const defaultSubject =
      normalizeSubjectName(activeSubjectFilter) || 'Türk Dili ve Edebiyatı';
    const newRubric: Rubric = {
      id: createUniqueEntityId('rub'),
      title: 'Yeni Rubrik',
      subject: defaultSubject,
      gradeLevel: defaultGrade,
      description: '',
      maxLevelPoints: 4,
      createdAt: new Date().toISOString().slice(0, 10),
      version: 1,
      criteria: [
        {
          id: createUniqueEntityId('crit'),
          title: 'Hazırlık',
          category: 'Süreç',
          weight: 50,
          maxPoints: 50,
          required: true,
          levels: JSON.parse(JSON.stringify(DEFAULT_LEVELS)),
        },
        {
          id: createUniqueEntityId('crit'),
          title: 'Uygulama',
          category: 'Uygulama',
          weight: 50,
          maxPoints: 50,
          required: true,
          levels: JSON.parse(JSON.stringify(DEFAULT_LEVELS)),
        },
      ],
    };
    setDraftRubric(newRubric);
    setValidationErrors([]);
    setIsEditing(true);
  };

  const handleDuplicateRubric = (rubric: Rubric) => {
    const cloned: Rubric = {
      ...JSON.parse(JSON.stringify(rubric)),
      id: createUniqueEntityId('rub'),
      title: `${rubric.title} (Kopya)`,
      gradeLevel: getEffectiveRubricGradeLevel(rubric),
      subject: getEffectiveRubricSubject(rubric),
      createdAt: new Date().toISOString().slice(0, 10),
      version: isDualBookSpeakingRubric(rubric) ? (rubric.version ?? 8) : 1,
    };
    onSaveRubric(cloned);
    setSelectedRubricId(cloned.id);
    setSaveNotification('Kopyalandı');
    setTimeout(() => setSaveNotification(null), 2500);
  };

  const handleAddCriterionToDraft = () => {
    if (!draftRubric) return;
    const templateLevels =
      draftRubric.criteria.length > 0 &&
      draftRubric.criteria[0].levels.length === 3
        ? draftRubric.criteria[0].levels.map((l) => ({
            level: l.level,
            label: l.label,
            points: l.points,
            description: '',
          }))
        : JSON.parse(JSON.stringify(DEFAULT_LEVELS));
    const newCrit: RubricCriterion = {
      id: createUniqueEntityId('crit'),
      title: `Ölçüt ${draftRubric.criteria.length + 1}`,
      category: 'Genel',
      weight: 20,
      maxPoints: 20,
      required: true,
      levels: templateLevels,
    };
    setDraftRubric({
      ...draftRubric,
      criteria: [...draftRubric.criteria, newCrit],
    });
  };

  const handleBalanceWeights = () => {
    if (!draftRubric || draftRubric.criteria.length === 0) return;
    const count = draftRubric.criteria.length;
    const baseWeight = Math.floor(100 / count);
    const remainder = 100 - baseWeight * count;
    const balanced = draftRubric.criteria.map((c, idx) => {
      const val = idx === 0 ? baseWeight + remainder : baseWeight;
      return {
        ...c,
        weight: val,
        maxPoints: val,
      };
    });
    const nextDraft = {
      ...draftRubric,
      criteria: balanced,
    };
    setDraftRubric(nextDraft);
    const v = validateRubric(nextDraft);
    setValidationErrors(v.errors);
  };

  const handleSaveDraft = (e: React.FormEvent) => {
    e.preventDefault();
    if (!draftRubric) return;

    const validation = validateRubric(draftRubric);
    if (!validation.isValid) {
      setValidationErrors(validation.errors);
      return;
    }

    const existingList = allRubrics ?? rubrics;
    const isExistingRubric = existingList.some((r) => r.id === draftRubric.id);
    const nextVersion = isDualBookSpeakingRubric(draftRubric)
      ? (draftRubric.version ?? 8)
      : isExistingRubric
      ? (draftRubric.version || 1) + 1
      : (draftRubric.version || 1);
    const normalizedGrade =
      normalizeGradeLevel(draftRubric.gradeLevel) || '11. Sınıf';
    const normalizedSubj =
      normalizeSubjectName(draftRubric.subject) || 'Türk Dili ve Edebiyatı';
    const saved: Rubric = RubrikService.assignCourseToRubric(
      {
        ...draftRubric,
        gradeLevel: normalizedGrade,
        subject: normalizedSubj,
        version: nextVersion,
      },
      normalizedGrade,
      normalizedSubj
    );
    onSaveRubric(saved);
    handleSetGradeFilter(saved.gradeLevel || normalizedGrade);
    handleSetSubjectFilter(saved.subject || normalizedSubj);
    setSelectedRubricId(saved.id);
    setIsEditing(false);
    setDraftRubric(null);
    setValidationErrors([]);
    setSaveNotification('Kaydedildi');
    setTimeout(() => setSaveNotification(null), 2500);
  };

  const totalDraftWeight = draftRubric
    ? draftRubric.criteria.reduce((sum, c) => sum + Number(c.weight || 0), 0)
    : 100;

  const totalDraftPoints = draftRubric
    ? draftRubric.criteria.reduce(
        (sum, c) => sum + Number(c.maxPoints ?? c.weight ?? 0),
        0
      )
    : 100;

  const deletionImpact = useMemo(() => {
    if (!activeRubric) return null;
    return checkRubricDeletionImpact(activeRubric.id, rubrics, sessions);
  }, [activeRubric, rubrics, sessions]);

  return (
    <div className="w-full max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-6 space-y-4">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 pb-4">
        <h1 className="text-xl font-extrabold text-slate-900 tracking-tight">
          Rubrikler
        </h1>

        {!isEditing && (
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={pdfExporting || !activeRubric}
              onClick={() =>
                activeRubric &&
                void exportRubrics(
                  [activeRubric],
                  `${sanitizeExportFilename(activeRubric.title, 'rubrik')}.pdf`
                )
              }
              className="px-3 py-1.5 text-xs font-bold text-slate-800 bg-white border border-slate-300 hover:bg-slate-50 rounded-xl flex items-center gap-1.5 disabled:opacity-50 cursor-pointer"
            >
              <FileDown className="w-3.5 h-3.5" />
              PDF
            </button>
            <button
              type="button"
              disabled={pdfExporting || !(allRubrics ?? rubrics).length}
              onClick={() =>
                void exportRubrics(allRubrics ?? rubrics, 'tum_rubrikler.pdf')
              }
              className="px-3 py-1.5 text-xs font-bold text-slate-800 bg-white border border-slate-300 hover:bg-slate-50 rounded-xl flex items-center gap-1.5 disabled:opacity-50 cursor-pointer font-mono-num"
            >
              <FileDown className="w-3.5 h-3.5" />
              Tümü ({(allRubrics ?? rubrics).length})
            </button>
            <button
              type="button"
              onClick={handleStartCreateNew}
              className="px-3.5 py-1.5 text-xs font-bold text-white bg-blue-900 hover:bg-blue-950 rounded-xl flex items-center gap-1.5 cursor-pointer shadow-xs"
            >
              <Plus className="w-3.5 h-3.5" />
              Rubrik
            </button>
          </div>
        )}
      </div>

      {pdfExportMessage && (
        <p
          role={pdfExportMessage.error ? 'alert' : 'status'}
          className={`rounded-xl border px-3 py-2 text-xs font-bold ${
            pdfExportMessage.error
              ? 'border-rose-200 bg-rose-50 text-rose-800'
              : 'border-blue-200 bg-blue-50 text-blue-900'
          }`}
        >
          {pdfExportMessage.text}
        </p>
      )}

      {/* Filter & Blank Sheet Bar */}
      {!isEditing && (
        <div className="bg-white border border-slate-200 rounded-2xl p-3.5 shadow-2xs space-y-2.5">
          <div className="flex flex-wrap items-center gap-2">
            <select
              id="rubric-grade-filter"
              aria-label="Kademe"
              value={activeGradeFilter}
              onChange={(e) => handleSetGradeFilter(e.target.value)}
              className="px-3 py-1.5 text-xs font-bold text-slate-900 bg-slate-50 border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-blue-900 cursor-pointer"
            >
              <option value="">Kademe</option>
              {STANDARD_GRADE_LEVELS.map((grade) => (
                <option key={grade} value={grade}>
                  {grade}
                </option>
              ))}
            </select>

            <select
              id="rubric-subject-filter"
              aria-label="Ders"
              value={activeSubjectFilter}
              onChange={(e) => handleSetSubjectFilter(e.target.value)}
              className="px-3 py-1.5 text-xs font-bold text-slate-900 bg-slate-50 border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-blue-900 cursor-pointer"
            >
              <option value="">Ders</option>
              {STANDARD_SUBJECTS.map((subj) => (
                <option key={subj} value={subj}>
                  {subj}
                </option>
              ))}
            </select>

            {catalogSummaries.map((item) => {
              const isActiveGroup =
                normalizeGradeLevel(activeGradeFilter) === item.gradeLevel &&
                normalizeSubjectName(activeSubjectFilter) === item.subject;
              return (
                <button
                  key={`${item.gradeLevel}-${item.subject}`}
                  type="button"
                  onClick={() => {
                    handleSetGradeFilter(item.gradeLevel);
                    handleSetSubjectFilter(item.subject);
                  }}
                  className={`px-2.5 py-1.5 rounded-xl text-xs font-bold border transition-colors cursor-pointer flex items-center gap-1.5 ${
                    isActiveGroup
                      ? 'bg-blue-900 text-white border-blue-950'
                      : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
                  }`}
                >
                  <span>
                    {item.gradeLevel.replace('. Sınıf', '')}
                  </span>
                  <span className="font-mono-num opacity-75">
                    {item.rubricCount}
                  </span>
                </button>
              );
            })}

            <div className="flex items-center gap-1.5 ml-auto">
              <select
                id="blank-sheet-class"
                aria-label="Boş çizelge sınıfı"
                value={sheetClassId}
                onChange={(event) => setSheetClassId(event.target.value)}
                className="px-2.5 py-1.5 text-xs font-medium bg-slate-50 border border-slate-300 rounded-xl max-w-[160px]"
              >
                <option value="">Sınıf</option>
                {classrooms.map((item) => (
                  <option key={item.id} value={item.id}>
                    {item.name} · {item.gradeLevel}
                  </option>
                ))}
              </select>
              <button
                type="button"
                aria-label="Çizelge"
                disabled={
                  pdfExporting ||
                  !activeRubric ||
                  !classrooms.some((item) => item.id === sheetClassId) ||
                  !students.some(
                    (student) =>
                      student.classId === sheetClassId && !student.archived
                  )
                }
                onClick={() => void exportBlankSheet()}
                className="w-8 h-8 text-white bg-blue-900 hover:bg-blue-950 rounded-xl flex items-center justify-center disabled:opacity-40 cursor-pointer shrink-0"
              >
                <FileDown className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>

          {classrooms.length > 0 && (
            <div className="flex flex-wrap items-center gap-1.5 pt-2 border-t border-slate-100 text-xs">
              {classrooms.map((cls) => {
                const isMatched =
                  normalizeGradeLevel(activeGradeFilter) ===
                    normalizeGradeLevel(cls.gradeLevel) &&
                  normalizeSubjectName(activeSubjectFilter) ===
                    normalizeSubjectName(cls.subject);
                return (
                  <button
                    key={cls.id}
                    type="button"
                    onClick={() => {
                      handleSetGradeFilter(normalizeGradeLevel(cls.gradeLevel));
                      handleSetSubjectFilter(normalizeSubjectName(cls.subject));
                    }}
                    className={`px-2.5 py-1 rounded-lg font-bold cursor-pointer border ${
                      isMatched
                        ? 'bg-slate-800 text-white border-slate-900'
                        : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'
                    }`}
                  >
                    {cls.name}
                  </button>
                );
              })}
            </div>
          )}
        </div>
      )}

      {saveNotification && (
        <div
          role="status"
          aria-live="polite"
          className="bg-slate-100 border border-slate-300 text-slate-900 px-3.5 py-2 rounded-xl text-xs font-bold flex items-center gap-1.5"
        >
          <Check className="w-4 h-4 text-blue-900 shrink-0" />
          {saveNotification}
        </div>
      )}

      {/* EDITOR VIEW */}
      {isEditing && draftRubric ? (
        <form onSubmit={handleSaveDraft} className="space-y-4">
          <div className="bg-white border border-slate-200 rounded-2xl p-5 space-y-4">
            <div className="flex items-center justify-between gap-3 border-b border-slate-200 pb-3">
              <h2 className="text-base font-bold text-slate-900">Düzenle</h2>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setIsEditing(false);
                    setDraftRubric(null);
                    setValidationErrors([]);
                  }}
                  className="px-3 py-1.5 text-xs font-semibold text-slate-600 bg-slate-100 rounded-xl hover:bg-slate-200 cursor-pointer"
                >
                  İptal
                </button>
                <button
                  type="submit"
                  className="px-4 py-1.5 text-xs font-bold text-white bg-blue-900 rounded-xl hover:bg-blue-950 flex items-center gap-1.5 cursor-pointer shadow-xs"
                >
                  <Check className="w-3.5 h-3.5" />
                  Kaydet
                </button>
              </div>
            </div>

            {validationErrors.length > 0 && (
              <div
                role="alert"
                className="bg-red-50 border border-red-300 text-red-900 px-4 py-3 rounded-xl text-xs space-y-2"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="font-bold flex items-center gap-1.5 text-red-800">
                    <AlertTriangle className="w-4 h-4 shrink-0" />
                    {validationErrors.length}
                  </span>
                  {!isDualBookSpeakingRubric(draftRubric) &&
                    (totalDraftPoints !== 100 || totalDraftWeight !== 100) && (
                      <button
                        type="button"
                        onClick={handleBalanceWeights}
                        className="px-2.5 py-1 text-xs font-bold text-white bg-red-700 hover:bg-red-800 rounded-lg cursor-pointer"
                      >
                        Eşitle
                      </button>
                    )}
                </div>
                <ul className="list-disc list-inside space-y-0.5 text-red-800">
                  {validationErrors.map((err, i) => (
                    <li key={i}>{err}</li>
                  ))}
                </ul>
              </div>
            )}

            <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
              <input
                id="rubric-title-input"
                aria-label="Başlık"
                type="text"
                required
                placeholder="Başlık"
                value={draftRubric.title}
                onChange={(e) =>
                  setDraftRubric({ ...draftRubric, title: e.target.value })
                }
                className="w-full px-3 py-2 text-sm font-semibold bg-white border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-blue-900"
              />
              {(() => {
                const probeAssigned = RubrikService.assignCourseToRubric(
                  { ...draftRubric, gradeLevel: '9. Sınıf', subject: 'Matematik' },
                  '9. Sınıf',
                  'Matematik'
                );
                const isCourseLocked =
                  probeAssigned.gradeLevel !== '9. Sınıf' ||
                  probeAssigned.subject !== 'Matematik';
                return (
                  <>
                    <select
                      id="rubric-grade-input"
                      aria-label="Kademe"
                      disabled={isCourseLocked}
                      value={draftRubric.gradeLevel || '11. Sınıf'}
                      onChange={(e) =>
                        setDraftRubric({
                          ...draftRubric,
                          gradeLevel: e.target.value,
                        })
                      }
                      className="w-full px-3 py-2 text-xs font-semibold bg-white border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-blue-900 disabled:bg-slate-100 disabled:text-slate-500 disabled:cursor-not-allowed"
                    >
                      {STANDARD_GRADE_LEVELS.map((grade) => (
                        <option key={grade} value={grade}>
                          {grade}
                        </option>
                      ))}
                    </select>
                    <select
                      id="rubric-subject-input"
                      aria-label="Ders"
                      disabled={isCourseLocked}
                      value={draftRubric.subject}
                      onChange={(e) =>
                        setDraftRubric({
                          ...draftRubric,
                          subject: e.target.value,
                        })
                      }
                      className="w-full px-3 py-2 text-xs font-semibold bg-white border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-blue-900 disabled:bg-slate-100 disabled:text-slate-500 disabled:cursor-not-allowed"
                    >
                      {STANDARD_SUBJECTS.map((subj) => (
                        <option key={subj} value={subj}>
                          {subj}
                        </option>
                      ))}
                    </select>
                  </>
                );
              })()}
            </div>

            <input
              id="rubric-desc-input"
              aria-label="Açıklama"
              placeholder="Açıklama"
              type="text"
              value={draftRubric.description}
              onChange={(e) =>
                setDraftRubric({ ...draftRubric, description: e.target.value })
              }
              className="w-full px-3 py-2 text-xs bg-white border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-blue-900"
            />

            {/* Points & Weight Summary Bar */}
            <div className="flex flex-wrap items-center justify-between gap-3 bg-slate-50 border border-slate-200 rounded-xl p-3">
              <div className="flex items-center gap-2 font-mono-num text-xs font-bold">
                <Scale className="w-4 h-4 text-slate-500" />
                {isDualBookSpeakingRubric(draftRubric) ? (
                  <span className="px-2 py-0.5 rounded bg-blue-900 text-white">
                    70 + 100
                  </span>
                ) : (
                  <>
                    <span
                      className={`px-2 py-0.5 rounded ${
                        totalDraftPoints === 100
                          ? 'bg-blue-900 text-white'
                          : 'bg-amber-100 text-amber-900'
                      }`}
                    >
                      {totalDraftPoints}/100
                    </span>
                    <span
                      className={`px-2 py-0.5 rounded ${
                        totalDraftWeight === 100
                          ? 'bg-slate-800 text-white'
                          : 'bg-amber-100 text-amber-900'
                      }`}
                    >
                      %{totalDraftWeight}
                    </span>
                  </>
                )}
              </div>

              <div className="flex items-center gap-2">
                {!isDualBookSpeakingRubric(draftRubric) && (
                  <button
                    type="button"
                    onClick={handleBalanceWeights}
                    className="px-3 py-1.5 text-xs font-bold text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-100 cursor-pointer"
                  >
                    Eşitle
                  </button>
                )}
                <button
                  type="button"
                  onClick={handleAddCriterionToDraft}
                  className="px-3 py-1.5 text-xs font-bold text-white bg-blue-900 rounded-lg hover:bg-blue-950 flex items-center gap-1 cursor-pointer font-mono-num"
                >
                  <Plus className="w-3.5 h-3.5" />
                  Ölçüt ({draftRubric.criteria.length})
                </button>
              </div>
            </div>
          </div>

          {/* Criteria Editor Cards */}
          <div className="space-y-3">
            {draftRubric.criteria.map((crit, cIdx) => (
              <div
                key={crit.id}
                className="bg-white border border-slate-200 rounded-2xl p-4 space-y-3"
              >
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 pb-2.5 border-b border-slate-100">
                  <div className="flex items-center gap-2 flex-1">
                    <span className="font-mono-num text-xs font-bold px-2 py-1 rounded-lg bg-slate-100 text-slate-700">
                      {String(cIdx + 1).padStart(2, '0')}
                    </span>
                    <input
                      type="text"
                      aria-label={`${cIdx + 1} Başlık`}
                      value={crit.title}
                      onChange={(e) => {
                        const updated = draftRubric.criteria.map((item, i) =>
                          i === cIdx ? { ...item, title: e.target.value } : item
                        );
                        setDraftRubric({ ...draftRubric, criteria: updated });
                      }}
                      placeholder="Ölçüt"
                      className="flex-1 px-3 py-1.5 text-sm font-bold text-slate-900 bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-900"
                    />
                    <input
                      type="text"
                      aria-label={`${cIdx + 1} Kategori`}
                      value={crit.category}
                      onChange={(e) => {
                        const updated = draftRubric.criteria.map((item, i) =>
                          i === cIdx ? { ...item, category: e.target.value } : item
                        );
                        setDraftRubric({ ...draftRubric, criteria: updated });
                      }}
                      placeholder="Kategori"
                      className="w-32 px-2.5 py-1.5 text-xs text-slate-700 bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-900"
                    />
                  </div>

                  <div className="flex items-center gap-2">
                    <label
                      htmlFor={`crit-points-${crit.id}`}
                      className="text-xs font-mono-num font-bold text-slate-700 bg-slate-100 px-2 py-1 rounded-lg flex items-center gap-1"
                    >
                      <input
                        id={`crit-points-${crit.id}`}
                        type="number"
                        min={1}
                        max={100}
                        value={crit.maxPoints ?? crit.weight}
                        onChange={(e) => {
                          const val = Math.max(0, Number(e.target.value));
                          const updated = draftRubric.criteria.map((item, i) =>
                            i === cIdx
                              ? { ...item, maxPoints: val, weight: val }
                              : item
                          );
                          setDraftRubric({ ...draftRubric, criteria: updated });
                        }}
                        className="w-12 px-1.5 py-0.5 text-xs font-mono-num font-bold text-slate-900 bg-white border border-slate-300 rounded text-right"
                      />
                      <span>P</span>
                    </label>

                    <label
                      htmlFor={`crit-weight-${crit.id}`}
                      className="text-xs font-mono-num font-semibold text-slate-500 flex items-center gap-1"
                    >
                      <input
                        id={`crit-weight-${crit.id}`}
                        type="number"
                        min={1}
                        max={100}
                        value={crit.weight}
                        onChange={(e) => {
                          const val = Math.max(0, Number(e.target.value));
                          const updated = draftRubric.criteria.map((item, i) =>
                            i === cIdx
                              ? { ...item, weight: val, maxPoints: val }
                              : item
                          );
                          setDraftRubric({ ...draftRubric, criteria: updated });
                        }}
                        className="w-12 px-1.5 py-0.5 text-xs font-mono-num font-bold text-slate-900 bg-white border border-slate-300 rounded text-right"
                      />
                      <span>%</span>
                    </label>

                    {draftRubric.criteria.length > 1 && (
                      <button
                        type="button"
                        onClick={() => {
                          const updated = draftRubric.criteria.filter(
                            (_, i) => i !== cIdx
                          );
                          setDraftRubric({ ...draftRubric, criteria: updated });
                        }}
                        aria-label={`${crit.title} sil`}
                        className="p-1.5 text-slate-400 hover:text-red-600 cursor-pointer"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    )}
                  </div>
                </div>

                {/* Levels inside Criterion */}
                <div
                  className={`grid grid-cols-1 sm:grid-cols-2 ${
                    crit.levels.length === 3
                      ? 'lg:grid-cols-3'
                      : crit.levels.length === 4
                      ? 'lg:grid-cols-4'
                      : 'lg:grid-cols-5'
                  } gap-2.5`}
                >
                  {crit.levels.map((lvl, lIdx) => (
                    <div
                      key={lvl.level}
                      className="p-2.5 rounded-xl bg-slate-50 border border-slate-200 space-y-1.5"
                    >
                      <div className="flex items-center justify-between gap-2 text-xs font-bold text-slate-800">
                        <span className="truncate">{lvl.label}</span>
                        <input
                          id={`lvl-pts-${crit.id}-${lvl.level}`}
                          type="number"
                          min={0}
                          max={100}
                          aria-label={`${crit.title} ${lvl.label}`}
                          value={lvl.points}
                          onChange={(e) => {
                            const pts = Math.max(0, Number(e.target.value));
                            setDraftRubric({
                              ...draftRubric,
                              criteria: draftRubric.criteria.map((item, i) =>
                                i === cIdx
                                  ? {
                                      ...item,
                                      levels: item.levels.map((l, j) =>
                                        j === lIdx ? { ...l, points: pts } : l
                                      ),
                                    }
                                  : item
                              ),
                            });
                          }}
                          className="w-11 px-1.5 py-0.5 text-xs font-mono-num font-bold text-slate-900 bg-white border border-slate-300 rounded text-right"
                        />
                      </div>
                      <textarea
                        rows={2}
                        aria-label={`${crit.title} ${lvl.label} açıklama`}
                        value={lvl.description}
                        onChange={(e) => {
                          const desc = e.target.value;
                          setDraftRubric({
                            ...draftRubric,
                            criteria: draftRubric.criteria.map((item, i) =>
                              i === cIdx
                                ? {
                                    ...item,
                                    levels: item.levels.map((l, j) =>
                                      j === lIdx ? { ...l, description: desc } : l
                                    ),
                                  }
                                : item
                            ),
                          });
                        }}
                        className="w-full text-xs text-slate-700 border border-slate-200 rounded-lg p-1.5 bg-white focus:outline-none focus:ring-1 focus:ring-blue-900"
                      />
                    </div>
                  ))}
                </div>
              </div>
            ))}
          </div>
        </form>
      ) : (
        /* RUBRIC VIEWER & LIST */
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
          {/* Left: Rubric List */}
          <aside className="lg:col-span-4 bg-white border border-slate-200 rounded-2xl p-3.5 space-y-2.5">
            <div className="flex items-center justify-between text-xs font-mono-num font-bold text-slate-500 px-1">
              <span className="flex items-center gap-1.5">
                <BookOpen className="w-3.5 h-3.5 text-blue-900" />
                {filteredRubrics.length}
              </span>
            </div>
            <div className="space-y-1.5">
              {filteredRubrics.map((rub) => {
                const isSelected = activeRubric?.id === rub.id;
                const totalRubricPts = rub.criteria.reduce(
                  (s, c) => s + Number(c.maxPoints ?? c.weight ?? 0),
                  0
                );
                const vCheck = validateRubric(rub);
                return (
                  <button
                    key={rub.id}
                    type="button"
                    onClick={() => {
                      setSelectedRubricId(rub.id);
                      setConfirmDeleteRubricId(null);
                    }}
                    className={`w-full text-left p-3 rounded-xl border transition-colors cursor-pointer ${
                      isSelected
                        ? 'bg-slate-100 border-2 border-blue-900 text-slate-900 shadow-2xs'
                        : 'bg-white border-slate-200 hover:bg-slate-50 text-slate-700'
                    }`}
                  >
                    <div className="flex items-center justify-between text-[11px] text-slate-500 mb-0.5 font-mono-num">
                      <span>{rub.criteria.length}</span>
                      {vCheck.isValid ? (
                        <span className="font-bold text-slate-700">
                          {isDualBookSpeakingRubric(rub)
                            ? '100+100'
                            : `${totalRubricPts}`}
                        </span>
                      ) : (
                        <span className="font-bold text-amber-700">!</span>
                      )}
                    </div>
                    <div className="text-xs font-bold text-slate-900">
                      {rub.title}
                    </div>
                  </button>
                );
              })}
              {filteredRubrics.length === 0 && (
                <div className="py-6 px-3 text-center space-y-2">
                  <button
                    type="button"
                    onClick={() => {
                      handleSetGradeFilter('11. Sınıf');
                      handleSetSubjectFilter('Türk Dili ve Edebiyatı');
                    }}
                    className="px-3 py-1.5 rounded-xl bg-blue-900 text-white text-xs font-bold hover:bg-blue-950 cursor-pointer"
                  >
                    11 · Edebiyat
                  </button>
                </div>
              )}
            </div>
          </aside>

          {/* Right: Active Rubric Matrix Table */}
          <div className="lg:col-span-8 bg-white border border-slate-200 rounded-2xl p-5 space-y-4">
            {activeRubric ? (
              <>
                <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-3 pb-3.5 border-b border-slate-200">
                  <div className="min-w-0">
                    <div className="text-[11px] text-slate-500 mb-1 flex flex-wrap items-center gap-1.5 font-mono-num">
                      <span className="px-1.5 py-0.5 rounded bg-blue-50 text-blue-950 border border-blue-200 font-bold">
                        {getEffectiveRubricGradeLevel(activeRubric)}
                      </span>
                      <span className="font-sans font-semibold text-slate-600">
                        {activeRubric.subject}
                      </span>
                      {deletionImpact && deletionImpact.usedInSessionsCount > 0 && (
                        <span className="px-1.5 py-0.5 rounded bg-slate-100 text-slate-700 font-bold">
                          {deletionImpact.usedInSessionsCount}×
                        </span>
                      )}
                    </div>
                    <h2 className="text-lg font-extrabold text-slate-900">
                      {activeRubric.title}
                    </h2>
                  </div>

                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      onClick={() => handleStartEdit(activeRubric)}
                      className="px-3 py-1.5 text-xs font-bold text-white bg-blue-900 rounded-xl hover:bg-blue-950 flex items-center gap-1.5 cursor-pointer"
                    >
                      <Edit3 className="w-3.5 h-3.5" />
                      Düzenle
                    </button>
                    <button
                      type="button"
                      onClick={() => handleDuplicateRubric(activeRubric)}
                      aria-label="Çoğalt"
                      className="w-8 h-8 text-slate-600 bg-white border border-slate-200 rounded-xl hover:bg-slate-50 flex items-center justify-center cursor-pointer"
                    >
                      <Copy className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => setConfirmDeleteRubricId(activeRubric.id)}
                      aria-label={`${activeRubric.title} sil`}
                      className="w-8 h-8 text-slate-400 hover:text-red-600 hover:bg-red-50 rounded-xl flex items-center justify-center cursor-pointer"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>

                {confirmDeleteRubricId === activeRubric.id && (
                  <div className="bg-amber-50 border border-amber-300 rounded-xl px-4 py-3 flex items-center justify-between gap-3 text-xs">
                    <span className="font-bold text-amber-950 truncate">
                      {activeRubric.title}
                    </span>
                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        onClick={() => setConfirmDeleteRubricId(null)}
                        aria-label="İptal"
                        className="p-1.5 text-slate-600 bg-white border border-slate-300 rounded-lg cursor-pointer"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          const nextRub = filteredRubrics.find(
                            (r) => r.id !== activeRubric.id
                          );
                          onDeleteRubric(activeRubric.id);
                          if (nextRub) {
                            setSelectedRubricId(nextRub.id);
                          }
                          setConfirmDeleteRubricId(null);
                        }}
                        className="px-3 py-1.5 text-xs font-bold text-white bg-red-600 hover:bg-red-700 rounded-lg cursor-pointer"
                      >
                        Sil
                      </button>
                    </div>
                  </div>
                )}

                {(() => {
                  const profileDescription = describeScoringProfile(activeRubric);
                  if (!profileDescription) return null;
                  return (
                    <div
                      data-testid="rubric-dual-scoring-banner"
                      className="flex flex-wrap items-center gap-1.5 font-mono-num text-xs font-bold"
                    >
                      {profileDescription.badges.map((badge) => (
                        <span
                          key={badge.label}
                          className={`px-2.5 py-1 rounded-lg text-white ${
                            badge.tone === 'primary'
                              ? 'bg-blue-900'
                              : 'bg-emerald-800'
                          }`}
                        >
                          {badge.label}
                        </span>
                      ))}
                    </div>
                  );
                })()}

                {/* Rubric Matrix Table */}
                <div className="border border-slate-200 rounded-xl overflow-x-auto">
                  <table className="w-full text-left border-collapse min-w-[680px]">
                    <thead>
                      <tr className="bg-slate-50 border-b border-slate-200 text-xs font-bold text-slate-700">
                        <th className="py-2.5 px-3.5 w-44">Ölçüt</th>
                        {(activeRubric.criteria[0]?.levels || []).map((lvl) => (
                          <th
                            key={lvl.level}
                            className="py-2.5 px-3 border-l border-slate-200"
                          >
                            {lvl.label}
                          </th>
                        ))}
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-200 text-xs">
                      {activeRubric.criteria.map((crit, idx) => {
                        const critMaxPts = crit.maxPoints ?? crit.weight;
                        const maxLvlPts = Math.max(
                          ...crit.levels.map((l) => l.points),
                          1
                        );
                        const isThreeLevel =
                          crit.levels.length === 3 && maxLvlPts === 2;
                        const isDual = isDualBookSpeakingRubric(activeRubric);
                        const critSec = isDual
                          ? getCriterionSection(crit, idx, activeRubric)
                          : null;
                        return (
                          <tr key={crit.id} className="align-top">
                            <td className="py-3 px-3.5 bg-slate-50/50">
                              <div className="flex items-center gap-1.5">
                                <span className="font-mono-num text-[11px] font-bold text-slate-400">
                                  {String(idx + 1).padStart(2, '0')}
                                </span>
                                {isDual && (
                                  <span
                                    className={`px-1.5 py-0.5 rounded text-[10px] font-bold ${
                                      critSec === 'speaking'
                                        ? 'bg-emerald-100 text-emerald-900'
                                        : 'bg-blue-100 text-blue-900'
                                    }`}
                                  >
                                    {critSec === 'speaking' ? 'Konuşma' : 'Kitap'}
                                  </span>
                                )}
                              </div>
                              <div className="font-bold text-slate-900 text-xs mt-1">
                                {crit.title}
                              </div>
                              <div className="font-mono-num text-[11px] font-bold text-blue-900 mt-1">
                                {critMaxPts}
                              </div>
                            </td>
                            {crit.levels.map((lvl) => {
                              const earnedPts = Math.ceil(
                                (lvl.points / maxLvlPts) * critMaxPts
                              );
                              return (
                                <td
                                  key={lvl.level}
                                  className="py-3 px-3 text-slate-600 leading-relaxed border-l border-slate-100"
                                >
                                  <div className="mb-1">
                                    <span className="font-mono-num text-[11px] font-bold text-slate-800">
                                      {isThreeLevel ? earnedPts : lvl.points}
                                    </span>
                                  </div>
                                  <div>{lvl.description}</div>
                                </td>
                              );
                            })}
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </>
            ) : (
              <div className="py-12 flex items-center justify-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    handleSetGradeFilter('11. Sınıf');
                    handleSetSubjectFilter('Türk Dili ve Edebiyatı');
                  }}
                  className="px-4 py-2 text-xs font-bold text-white bg-blue-900 hover:bg-blue-950 rounded-xl inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <BookOpen className="w-3.5 h-3.5" />
                  11 · Edebiyat
                </button>
                <button
                  type="button"
                  onClick={handleStartCreateNew}
                  className="px-4 py-2 text-xs font-bold text-slate-800 bg-slate-100 hover:bg-slate-200 rounded-xl inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" />
                  Rubrik
                </button>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
