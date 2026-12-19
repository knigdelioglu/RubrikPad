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
  Mic,
  Award,
  Minus,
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
import {
  formatCategoryLabel,
  formatCompactError,
  formatCriterionTitle,
  formatLevelLabel,
  formatRubricTitle,
  formatSubjectLabel,
} from '../utils/compactUiText.ts';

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
  { level: 0, label: 'Yok', points: 0, description: '' },
  { level: 1, label: 'Destek', points: 1, description: '' },
  { level: 2, label: 'Kısmi', points: 2, description: '' },
  { level: 3, label: 'Yetkin', points: 3, description: '' },
  { level: 4, label: 'Örnek', points: 4, description: '' },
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
    cloned.title = formatRubricTitle(rubric.title);
    cloned.gradeLevel = getEffectiveRubricGradeLevel(rubric);
    cloned.subject = getEffectiveRubricSubject(rubric);
    cloned.criteria = cloned.criteria.map((c) => ({
      ...c,
      title: formatCriterionTitle(c.title),
      category: formatCategoryLabel(c.category),
      levels: c.levels.map((l) => ({
        ...l,
        label: formatLevelLabel(l.label),
      })),
    }));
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
    const baseTitle = formatRubricTitle(rubric.title)
      .split(/\s+/)
      .slice(0, 2)
      .join(' ');
    const cloned: Rubric = {
      ...JSON.parse(JSON.stringify(rubric)),
      id: createUniqueEntityId('rub'),
      title: `${baseTitle} Kopya`.trim(),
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
    <div className="w-full max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-6 space-y-5">
      {/* Header */}
      <div className="flex flex-wrap items-end justify-between gap-3 border-b border-[var(--ink-rule-strong)] pb-4">
        <div className="flex items-center gap-2.5">
          <span className="w-8 h-8 rounded-[4px] bg-[var(--accent-stamp-soft)] border border-[var(--accent-stamp-rule)] text-[var(--accent-stamp)] flex items-center justify-center shrink-0">
            <Scale className="w-4 h-4" />
          </span>
          <h1 className="font-display text-2xl sm:text-3xl font-semibold text-[var(--ink-primary)] tracking-tight">
            Rubrikler
          </h1>
        </div>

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
              className="ink-btn-secondary px-3 py-1.5 text-xs font-semibold flex items-center gap-1.5 disabled:opacity-50 cursor-pointer"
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
              className="ink-btn-secondary px-3 py-1.5 text-xs font-semibold flex items-center gap-1.5 disabled:opacity-50 cursor-pointer font-mono-num"
            >
              <FileDown className="w-3.5 h-3.5" />
              Tümü ({(allRubrics ?? rubrics).length})
            </button>
            <button
              type="button"
              onClick={handleStartCreateNew}
              className="ink-btn-stamp px-3.5 py-1.5 text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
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
          className={`px-3 py-2 text-xs font-semibold ${
            pdfExportMessage.error
              ? 'ink-notice-carmine'
              : 'ink-notice-pine'
          }`}
        >
          {pdfExportMessage.text}
        </p>
      )}

      {/* Filter & Blank Sheet Bar */}
      {!isEditing && (
        <div className="folio-sheet p-3.5 space-y-2.5">
          <div className="flex flex-wrap items-center gap-2">
            <select
              id="rubric-grade-filter"
              aria-label="Kademe"
              value={activeGradeFilter}
              onChange={(e) => handleSetGradeFilter(e.target.value)}
              className="ink-input px-3 py-1.5 text-xs font-semibold cursor-pointer"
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
              className="ink-input px-3 py-1.5 text-xs font-semibold cursor-pointer"
            >
              <option value="">Ders</option>
              {STANDARD_SUBJECTS.map((subj) => (
                <option key={subj} value={subj}>
                  {formatSubjectLabel(subj)}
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
                  className={`px-2.5 py-1.5 rounded-[4px] text-xs font-semibold border transition-colors cursor-pointer flex items-center gap-1.5 ${
                    isActiveGroup
                      ? 'bg-[var(--ink-primary)] text-[var(--paper-sheet)] border-[var(--ink-primary)]'
                      : 'bg-[var(--paper-recessed)] text-[var(--ink-secondary)] border-[var(--ink-rule)] hover:text-[var(--ink-primary)]'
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
                className="ink-input px-2.5 py-1.5 text-xs font-medium max-w-[160px] cursor-pointer"
              >
                <option value="">Sınıf</option>
                {classrooms.map((item) => (
                  <option key={item.id} value={item.id}>
                    {item.name} ({item.gradeLevel.replace('. Sınıf', '')})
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
                className="ink-btn-primary w-8 h-8 flex items-center justify-center disabled:opacity-40 cursor-pointer shrink-0"
              >
                <FileDown className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>

          {classrooms.length > 0 && (
            <div className="flex flex-wrap items-center gap-1.5 pt-2.5 border-t border-[var(--ink-rule)] text-xs">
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
                    className={`px-2.5 py-1 rounded-[3px] font-semibold cursor-pointer border transition-colors ${
                      isMatched
                        ? 'bg-[var(--ink-primary)] text-[var(--paper-sheet)] border-[var(--ink-primary)]'
                        : 'bg-[var(--paper-sheet)] text-[var(--ink-secondary)] border-[var(--ink-rule)] hover:border-[var(--ink-rule-strong)]'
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
          className="ink-notice-pine px-3.5 py-2 text-xs font-semibold flex items-center gap-1.5"
        >
          <Check className="w-4 h-4 shrink-0" />
          {saveNotification}
        </div>
      )}

      {/* EDITOR VIEW */}
      {isEditing && draftRubric ? (
        <form onSubmit={handleSaveDraft} className="space-y-4">
          <div className="folio-sheet p-5 space-y-4">
            <div className="flex items-center justify-between gap-3 border-b border-[var(--ink-rule)] pb-3">
              <h2 className="font-display text-lg font-semibold text-[var(--ink-primary)]">
                Düzenle
              </h2>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setIsEditing(false);
                    setDraftRubric(null);
                    setValidationErrors([]);
                  }}
                  className="ink-btn-secondary px-3 py-1.5 text-xs font-semibold cursor-pointer"
                >
                  İptal
                </button>
                <button
                  type="submit"
                  className="ink-btn-stamp px-4 py-1.5 text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
                >
                  <Check className="w-3.5 h-3.5" />
                  Kaydet
                </button>
              </div>
            </div>

            {validationErrors.length > 0 && (
              <div
                role="alert"
                className="ink-notice-carmine px-4 py-3 text-xs space-y-2"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="font-semibold flex items-center gap-1.5">
                    <AlertTriangle className="w-4 h-4 shrink-0" />
                    {validationErrors.length}
                  </span>
                  {!isDualBookSpeakingRubric(draftRubric) &&
                    (totalDraftPoints !== 100 || totalDraftWeight !== 100) && (
                      <button
                        type="button"
                        onClick={handleBalanceWeights}
                        className="ink-btn-danger px-2.5 py-1 text-xs font-semibold cursor-pointer"
                      >
                        Eşitle
                      </button>
                    )}
                </div>
                <ul className="list-disc list-inside space-y-0.5">
                  {validationErrors.map((err, i) => (
                    <li key={i}>{formatCompactError(err)}</li>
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
                className="ink-input w-full px-3 py-2 text-sm font-semibold"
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
                      className="ink-input w-full px-3 py-2 text-xs font-semibold"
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
                      className="ink-input w-full px-3 py-2 text-xs font-semibold"
                    >
                      {STANDARD_SUBJECTS.map((subj) => (
                        <option key={subj} value={subj}>
                          {formatSubjectLabel(subj)}
                        </option>
                      ))}
                    </select>
                  </>
                );
              })()}
            </div>

            {/* Points & Weight Summary Bar */}
            <div className="folio-inset flex flex-wrap items-center justify-between gap-3 p-3">
              <div className="flex items-center gap-2 font-mono-num text-xs font-semibold">
                <Scale className="w-4 h-4 text-[var(--ink-muted)]" />
                {isDualBookSpeakingRubric(draftRubric) ? (
                  <span className="px-2 py-0.5 rounded-[3px] bg-[var(--ink-primary)] text-[var(--paper-sheet)]">
                    70 + 100
                  </span>
                ) : (
                  <>
                    <span
                      className={`px-2 py-0.5 rounded-[3px] border ${
                        totalDraftPoints === 100
                          ? 'bg-[var(--accent-pine)] text-[#FAF6EE] border-[var(--accent-pine)]'
                          : 'bg-[var(--accent-ochre-soft)] text-[var(--accent-ochre)] border-[var(--accent-ochre-rule)]'
                      }`}
                    >
                      {totalDraftPoints}/100
                    </span>
                    <span
                      className={`px-2 py-0.5 rounded-[3px] border ${
                        totalDraftWeight === 100
                          ? 'bg-[var(--ink-primary)] text-[var(--paper-sheet)] border-[var(--ink-primary)]'
                          : 'bg-[var(--accent-ochre-soft)] text-[var(--accent-ochre)] border-[var(--accent-ochre-rule)]'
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
                    className="ink-btn-secondary px-3 py-1.5 text-xs font-semibold cursor-pointer"
                  >
                    Eşitle
                  </button>
                )}
                <button
                  type="button"
                  onClick={handleAddCriterionToDraft}
                  className="ink-btn-primary px-3 py-1.5 text-xs font-semibold flex items-center gap-1 cursor-pointer font-mono-num"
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
                className="folio-sheet p-4 space-y-3"
              >
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 pb-2.5 border-b border-[var(--ink-rule)]">
                  <div className="flex items-center gap-2 flex-1">
                    <span className="font-mono-num text-xs font-semibold px-2 py-1 rounded-[3px] bg-[var(--paper-recessed)] text-[var(--ink-secondary)] border border-[var(--ink-rule)]">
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
                      className="ink-input flex-1 px-3 py-1.5 text-sm font-semibold"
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
                      className="ink-input w-32 px-2.5 py-1.5 text-xs"
                    />
                  </div>

                  <div className="flex items-center gap-2">
                    <label
                      htmlFor={`crit-points-${crit.id}`}
                      className="text-xs font-mono-num font-semibold text-[var(--ink-secondary)] bg-[var(--paper-recessed)] border border-[var(--ink-rule)] px-2 py-1 rounded-[3px] flex items-center gap-1"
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
                        className="ink-input w-12 px-1.5 py-0.5 text-xs font-mono-num font-semibold text-right"
                      />
                      <span>P</span>
                    </label>

                    <label
                      htmlFor={`crit-weight-${crit.id}`}
                      className="text-xs font-mono-num font-semibold text-[var(--ink-muted)] flex items-center gap-1"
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
                        className="ink-input w-12 px-1.5 py-0.5 text-xs font-mono-num font-semibold text-right"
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
                        className="p-1.5 text-[var(--ink-muted)] hover:text-[var(--accent-carmine)] cursor-pointer transition-colors"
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
                  {crit.levels.map((lvl, lIdx) => {
                    const maxDraftLvlPts = Math.max(
                      ...crit.levels.map((l) => l.points),
                      1
                    );
                    const pct = Math.round((lvl.points / maxDraftLvlPts) * 100);
                    const barColor =
                      pct === 0
                        ? 'bg-[var(--accent-carmine)]'
                        : pct <= 55
                        ? 'bg-[var(--accent-ochre)]'
                        : pct < 90
                        ? 'bg-[var(--ink-primary)]'
                        : 'bg-[var(--accent-pine)]';
                    return (
                      <div
                        key={lvl.level}
                        className="folio-inset p-2.5 space-y-2"
                      >
                        <div className="flex items-center justify-between gap-2 text-xs font-semibold text-[var(--ink-primary)]">
                          <span className="truncate">{formatLevelLabel(lvl.label)}</span>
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
                            className="ink-input w-12 px-1.5 py-0.5 text-xs font-mono-num font-semibold text-right"
                          />
                        </div>
                        <div className="w-full h-1.5 rounded-[1px] bg-[var(--ink-rule)] overflow-hidden">
                          <div
                            className={`h-full ${barColor}`}
                            style={{ width: `${Math.max(8, pct)}%` }}
                          />
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            ))}
          </div>
        </form>
      ) : (
        /* RUBRIC VIEWER & LIST */
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
          {/* Left: Rubric List */}
          <aside className="lg:col-span-4 folio-sheet p-3.5 space-y-2.5">
            <div className="flex items-center justify-between text-xs font-mono-num font-semibold text-[var(--ink-muted)] px-1 pb-1.5 border-b border-[var(--ink-rule)]">
              <span className="flex items-center gap-1.5">
                <BookOpen className="w-3.5 h-3.5 text-[var(--accent-stamp)]" />
                {filteredRubrics.length} Rubrik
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
                    className={`w-full text-left p-3 rounded-[4px] border transition-colors cursor-pointer ${
                      isSelected
                        ? 'bg-[var(--paper-recessed)] border-[var(--ink-primary)] border-l-[3px] border-l-[var(--accent-stamp)] text-[var(--ink-primary)]'
                        : 'bg-[var(--paper-sheet)] border-[var(--ink-rule)] hover:bg-[var(--paper-hover)] text-[var(--ink-secondary)]'
                    }`}
                  >
                    <div className="flex items-center justify-between text-[11px] text-[var(--ink-muted)] mb-1 font-mono-num">
                      <span>{rub.criteria.length} ölçüt</span>
                      {vCheck.isValid ? (
                        <span className="font-semibold text-[var(--ink-primary)]">
                          {isDualBookSpeakingRubric(rub)
                            ? '100+100'
                            : `${totalRubricPts}P`}
                        </span>
                      ) : (
                        <span className="font-semibold text-[var(--accent-ochre)]">!</span>
                      )}
                    </div>
                    <div className="text-xs font-semibold text-[var(--ink-primary)] leading-snug">
                      {formatRubricTitle(rub.title)}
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
                    className="ink-btn-stamp px-3 py-1.5 text-xs font-semibold cursor-pointer"
                  >
                    11 Edebiyat
                  </button>
                </div>
              )}
            </div>
          </aside>

          {/* Right: Active Rubric Matrix Table */}
          <div className="lg:col-span-8 folio-sheet p-5 space-y-4">
            {activeRubric ? (
              <>
                <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-3 pb-3.5 border-b border-[var(--ink-rule)]">
                  <div className="min-w-0">
                    <div className="text-[11px] text-[var(--ink-muted)] mb-1.5 flex flex-wrap items-center gap-1.5 font-mono-num">
                      <span className="px-1.5 py-0.5 rounded-[3px] bg-[var(--accent-stamp-soft)] text-[var(--accent-stamp)] border border-[var(--accent-stamp-rule)] font-semibold">
                        {getEffectiveRubricGradeLevel(activeRubric)}
                      </span>
                      <span className="font-sans font-medium text-[var(--ink-secondary)]">
                        {formatSubjectLabel(activeRubric.subject)}
                      </span>
                      {deletionImpact && deletionImpact.usedInSessionsCount > 0 && (
                        <span className="px-1.5 py-0.5 rounded-[3px] bg-[var(--paper-recessed)] text-[var(--ink-primary)] border border-[var(--ink-rule)] font-semibold">
                          {deletionImpact.usedInSessionsCount}×
                        </span>
                      )}
                    </div>
                    <h2 className="font-display text-xl font-semibold text-[var(--ink-primary)] leading-snug">
                      {formatRubricTitle(activeRubric.title)}
                    </h2>
                  </div>

                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      onClick={() => handleStartEdit(activeRubric)}
                      className="ink-btn-primary px-3 py-1.5 text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
                    >
                      <Edit3 className="w-3.5 h-3.5" />
                      Düzenle
                    </button>
                    <button
                      type="button"
                      onClick={() => handleDuplicateRubric(activeRubric)}
                      aria-label="Çoğalt"
                      className="ink-btn-secondary w-8 h-8 flex items-center justify-center cursor-pointer"
                    >
                      <Copy className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => setConfirmDeleteRubricId(activeRubric.id)}
                      aria-label={`${activeRubric.title} sil`}
                      className="w-8 h-8 text-[var(--ink-muted)] hover:text-[var(--accent-carmine)] hover:bg-[var(--accent-carmine-soft)] rounded-[4px] flex items-center justify-center cursor-pointer transition-colors"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>

                {confirmDeleteRubricId === activeRubric.id && (
                  <div className="ink-notice-ochre px-4 py-3 flex items-center justify-between gap-3 text-xs">
                    <span className="font-semibold truncate">
                      {formatRubricTitle(activeRubric.title)}
                    </span>
                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        onClick={() => setConfirmDeleteRubricId(null)}
                        aria-label="İptal"
                        className="ink-btn-secondary p-1.5 cursor-pointer"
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
                        className="ink-btn-danger px-3 py-1.5 text-xs font-semibold cursor-pointer"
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
                      className="flex flex-wrap items-center gap-2 font-mono-num text-xs font-semibold"
                    >
                      <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-[3px] bg-[var(--ink-primary)] text-[var(--paper-sheet)] border border-[var(--ink-primary)]">
                        <BookOpen className="w-3.5 h-3.5 shrink-0" />
                        <span>Kitap 70+30</span>
                      </span>
                      <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-[3px] bg-[var(--accent-pine)] text-[#FAF6EE] border border-[var(--accent-pine)]">
                        <Mic className="w-3.5 h-3.5 shrink-0" />
                        <span>Konuşma 100</span>
                      </span>
                    </div>
                  );
                })()}

                {/* Rubric Matrix Table — Visual Scale Readout (Zero Prose) */}
                <div className="border border-[var(--ink-rule)] rounded-[4px] overflow-x-auto">
                  <table className="w-full text-left border-collapse min-w-[540px]">
                    <thead>
                      <tr className="bg-[var(--paper-recessed)] border-b border-[var(--ink-rule-strong)] text-[11px] font-mono-num uppercase tracking-wider text-[var(--ink-secondary)]">
                        <th className="py-2.5 px-3.5 w-48 font-semibold">Ölçüt</th>
                        {(activeRubric.criteria[0]?.levels || []).map((lvl) => (
                          <th
                            key={lvl.level}
                            className="py-2.5 px-3 border-l border-[var(--ink-rule)] font-semibold text-center"
                          >
                            {formatLevelLabel(lvl.label)}
                          </th>
                        ))}
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[var(--ink-rule)] text-xs">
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
                          <tr key={crit.id} className="align-middle">
                            <td className="py-3 px-3.5 bg-[var(--paper-recessed)]/45">
                              <div className="flex items-center gap-1.5">
                                <span className="font-mono-num text-[11px] font-semibold text-[var(--ink-muted)]">
                                  {String(idx + 1).padStart(2, '0')}
                                </span>
                                {isDual && (
                                  <span
                                    className={`px-1.5 py-0.5 rounded-[3px] text-[10px] font-semibold border ${
                                      critSec === 'speaking'
                                        ? 'bg-[var(--accent-pine-soft)] text-[var(--accent-pine)] border-[var(--accent-pine-rule)]'
                                        : 'bg-[var(--accent-stamp-soft)] text-[var(--accent-stamp)] border-[var(--accent-stamp-rule)]'
                                    }`}
                                  >
                                    {critSec === 'speaking' ? 'Konuşma' : 'Kitap'}
                                  </span>
                                )}
                              </div>
                              <div className="font-semibold text-[var(--ink-primary)] text-xs mt-1">
                                {formatCriterionTitle(crit.title)}
                              </div>
                              <div className="font-mono-num text-[11px] font-semibold text-[var(--accent-stamp)] mt-0.5">
                                {critMaxPts} P
                              </div>
                            </td>
                            {crit.levels.map((lvl) => {
                              const earnedPts = Math.ceil(
                                (lvl.points / maxLvlPts) * critMaxPts
                              );
                              const ratioPct = Math.round(
                                (lvl.points / maxLvlPts) * 100
                              );
                              const barClass =
                                ratioPct === 0
                                  ? 'bg-[var(--accent-carmine)]'
                                  : ratioPct <= 55
                                  ? 'bg-[var(--accent-ochre)]'
                                  : ratioPct < 90
                                  ? 'bg-[var(--ink-primary)]'
                                  : 'bg-[var(--accent-pine)]';
                              const toneText =
                                ratioPct === 0
                                  ? 'text-[var(--accent-carmine)]'
                                  : ratioPct <= 55
                                  ? 'text-[var(--accent-ochre)]'
                                  : ratioPct < 90
                                  ? 'text-[var(--ink-primary)]'
                                  : 'text-[var(--accent-pine)]';
                              return (
                                <td
                                  key={lvl.level}
                                  className="py-3 px-3 border-l border-[var(--ink-rule)] text-center"
                                >
                                  <div className="flex flex-col items-center gap-1.5">
                                    <div className={`flex items-center gap-1 font-mono-num text-sm font-bold ${toneText}`}>
                                      {ratioPct === 0 ? (
                                        <X className="w-3.5 h-3.5" aria-hidden="true" />
                                      ) : ratioPct <= 55 ? (
                                        <Minus className="w-3.5 h-3.5" aria-hidden="true" />
                                      ) : ratioPct < 90 ? (
                                        <Check className="w-3.5 h-3.5" aria-hidden="true" />
                                      ) : (
                                        <Award className="w-3.5 h-3.5" aria-hidden="true" />
                                      )}
                                      <span>{isThreeLevel ? earnedPts : lvl.points}</span>
                                    </div>
                                    <div className="w-full max-w-[72px] h-1.5 rounded-[1px] bg-[var(--ink-rule)] overflow-hidden">
                                      <div
                                        className={`h-full ${barClass}`}
                                        style={{ width: `${Math.max(8, ratioPct)}%` }}
                                      />
                                    </div>
                                    <span className="font-mono-num text-[10px] text-[var(--ink-muted)]">
                                      %{ratioPct}
                                    </span>
                                  </div>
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
                  className="ink-btn-primary px-4 py-2 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <BookOpen className="w-3.5 h-3.5" />
                  11 Edebiyat
                </button>
                <button
                  type="button"
                  onClick={handleStartCreateNew}
                  className="ink-btn-secondary px-4 py-2 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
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
