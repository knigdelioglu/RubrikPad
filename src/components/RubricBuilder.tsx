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
  School,
  FileDown,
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
} from '../utils/rubricLogic.ts';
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
    label: 'Gözlenmedi (0)',
    points: 0,
    description: 'Beklenen ölçüt çalışması hiç sergilenmemiştir.',
  },
  {
    level: 1,
    label: 'Destek Gerekli',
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
    label: 'Örnek Düzey',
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
      if (saved) setPdfExportMessage({ error: false, text: `PDF oluşturuldu: ${saved}` });
    } catch (error) {
      setPdfExportMessage({ error: true, text: error instanceof Error ? error.message : 'PDF oluşturulamadı.' });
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
      if (saved) setPdfExportMessage({ error: false, text: `PDF oluşturuldu: ${saved}` });
    } catch (error) {
      setPdfExportMessage({ error: true, text: error instanceof Error ? error.message : 'Çizelge oluşturulamadı.' });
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
      title: 'Yeni Değerlendirme Rubriği',
      subject: defaultSubject,
      gradeLevel: defaultGrade,
      description: 'Öğrencilerin süreç ve ürün performanslarını ölçüt temelli değerlendirir.',
      maxLevelPoints: 4,
      createdAt: new Date().toISOString().slice(0, 10),
      version: 1,
      criteria: [
        {
          id: createUniqueEntityId('crit'),
          title: 'Hazırlık ve Planlama',
          category: 'Süreç',
          weight: 50,
          maxPoints: 50,
          required: true,
          levels: JSON.parse(JSON.stringify(DEFAULT_LEVELS)),
        },
        {
          id: createUniqueEntityId('crit'),
          title: 'Uygulama ve Sonuç Üretimi',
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
    setSaveNotification('Rubrik kopyalandı.');
    setTimeout(() => setSaveNotification(null), 3000);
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
            description: `${l.label} düzeyi açıklaması.`,
          }))
        : JSON.parse(JSON.stringify(DEFAULT_LEVELS));
    const newCrit: RubricCriterion = {
      id: createUniqueEntityId('crit'),
      title: `Yeni Ölçüt ${draftRubric.criteria.length + 1}`,
      category: 'Değerlendirme Boyutu',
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

    // P1 #1: Strict rubric validation (Total Points = 100, Total Weight = 100, non-empty titles & sorted levels)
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
    setSaveNotification(
      'Rubrik doğrulandı ve kaydedildi. Geçmiş oturumların notları dondurulmuş rubrik kopyasıyla korundu.'
    );
    setTimeout(() => setSaveNotification(null), 4000);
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
    <div className="w-full px-4 sm:px-6 lg:px-8 py-6 space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 border-b border-slate-200 pb-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">
            Rubrik ve Ölçüt Kütüphanesi
          </h1>
        </div>

        {!isEditing && <div className="flex flex-wrap gap-2">
          <button
            type="button"
            disabled={pdfExporting || !activeRubric}
            onClick={() => activeRubric && void exportRubrics([activeRubric], `${sanitizeExportFilename(activeRubric.title, 'rubrik')}.pdf`)}
            className="px-4 py-2.5 text-sm font-semibold text-slate-800 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg flex items-center gap-1.5 disabled:opacity-50"
          >
            <FileDown className="w-4 h-4" /> Seçili Rubriği PDF İndir
          </button>
          <button
            type="button"
            disabled={pdfExporting || !(allRubrics ?? rubrics).length}
            onClick={() => void exportRubrics(allRubrics ?? rubrics, 'tum_rubrikler.pdf')}
            className="px-4 py-2.5 text-sm font-semibold text-slate-800 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg flex items-center gap-1.5 disabled:opacity-50"
          >
            <FileDown className="w-4 h-4" /> Tüm Rubrikleri PDF İndir ({(allRubrics ?? rubrics).length})
          </button>
          <button
            type="button"
            onClick={handleStartCreateNew}
            className="px-4 py-2.5 text-sm font-semibold text-white bg-blue-900 hover:bg-blue-950 rounded-lg flex items-center gap-1.5 cursor-pointer self-start sm:self-auto shadow-xs"
          >
            <Plus className="w-4 h-4" />
            Yeni Rubrik Oluştur
          </button>
        </div>}
      </div>
      {pdfExportMessage && <p role={pdfExportMessage.error ? 'alert' : 'status'} className={`rounded-lg border px-3 py-2 text-sm ${pdfExportMessage.error ? 'border-rose-200 bg-rose-50 text-rose-800' : 'border-blue-200 bg-blue-50 text-blue-900'}`}>{pdfExportMessage.text}</p>}

      {!isEditing && <section aria-labelledby="blank-sheet-heading" className="bg-white border border-slate-300 rounded-xl p-4 shadow-2xs">
        <div className="flex flex-wrap items-end gap-3">
          <div className="min-w-48 flex-1">
            <h2 id="blank-sheet-heading" className="text-sm font-bold text-slate-900">Elle doldurulacak çizelge</h2>
            <p className="mt-1 text-sm text-slate-600">Seçili rubrik: {activeRubric?.title || 'Rubrik seçiniz'}</p>
          </div>
          <div className="min-w-52">
            <label htmlFor="blank-sheet-class" className="block text-xs font-semibold text-slate-700 mb-1">Sınıf</label>
            <select id="blank-sheet-class" value={sheetClassId} onChange={event => setSheetClassId(event.target.value)} className="w-full px-3 py-2 text-sm bg-slate-50 border border-slate-300 rounded-lg">
              <option value="">Sınıf seçiniz</option>
              {classrooms.map(item => <option key={item.id} value={item.id}>{item.gradeLevel} · {item.name} · {item.subject}</option>)}
            </select>
          </div>
          <button type="button" disabled={pdfExporting || !activeRubric || !classrooms.some(item => item.id === sheetClassId) || !students.some(student => student.classId === sheetClassId && !student.archived)} onClick={() => void exportBlankSheet()} className="px-4 py-2 text-sm font-semibold text-white bg-blue-900 hover:bg-blue-950 rounded-lg flex items-center gap-1.5 disabled:opacity-50">
            <FileDown className="w-4 h-4" /> Boş çizelgeyi PDF indir
          </button>
        </div>
        {sheetClassId && !students.some(student => student.classId === sheetClassId && !student.archived) && <p className="mt-2 text-sm text-amber-700">Bu sınıfta aktif öğrenci bulunmuyor.</p>}
      </section>}

      {/* Sınıf Bazlı Rubrik Servisi — Kademe & Ders Seçici */}
      {!isEditing && (
        <div className="bg-white border border-slate-300 rounded-xl p-4 shadow-2xs space-y-3">
          <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 flex-1">
              <div>
                <label
                  htmlFor="rubric-grade-filter"
                  className="block text-xs font-bold text-slate-700 mb-1 flex items-center gap-1.5"
                >
                  <School className="w-3.5 h-3.5 text-blue-900" />
                  Sınıf Düzeyi (Kademe)
                </label>
                <select
                  id="rubric-grade-filter"
                  value={activeGradeFilter}
                  onChange={(e) => handleSetGradeFilter(e.target.value)}
                  className="w-full px-3 py-2 text-sm font-semibold text-slate-900 bg-slate-50 border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-900 cursor-pointer"
                >
                  <option value="">Sınıf Düzeyi Seçiniz...</option>
                  {STANDARD_GRADE_LEVELS.map((grade) => (
                    <option key={grade} value={grade}>
                      {grade}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label
                  htmlFor="rubric-subject-filter"
                  className="block text-xs font-bold text-slate-700 mb-1 flex items-center gap-1.5"
                >
                  <BookOpen className="w-3.5 h-3.5 text-blue-900" />
                  Ders / Branş
                </label>
                <select
                  id="rubric-subject-filter"
                  value={activeSubjectFilter}
                  onChange={(e) => handleSetSubjectFilter(e.target.value)}
                  className="w-full px-3 py-2 text-sm font-semibold text-slate-900 bg-slate-50 border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-900 cursor-pointer"
                >
                  <option value="">Ders Seçiniz...</option>
                  {STANDARD_SUBJECTS.map((subj) => (
                    <option key={subj} value={subj}>
                      {subj}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            {catalogSummaries.length > 0 && (
              <div className="flex flex-wrap items-center gap-2">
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
                      className={`px-3 py-2 rounded-lg text-xs font-bold border transition-colors cursor-pointer flex items-center gap-1.5 ${
                        isActiveGroup
                          ? 'bg-blue-900 text-white border-blue-950 shadow-2xs'
                          : 'bg-slate-100 text-slate-800 border-slate-300 hover:bg-slate-200'
                      }`}
                    >
                      <span>
                        {item.gradeLevel} · {item.subject}
                      </span>
                      <span
                        className={`px-1.5 py-0.5 rounded text-[11px] font-mono-num ${
                          isActiveGroup
                            ? 'bg-blue-950 text-white'
                            : 'bg-white text-slate-800 border border-slate-300'
                        }`}
                      >
                        {item.rubricCount} Rubrik
                      </span>
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          {classrooms.length > 0 && (
            <div className="flex flex-wrap items-center gap-1.5 pt-2 border-t border-slate-200 text-xs">
              <span className="font-semibold text-slate-600 mr-1">
                Kayıtlı Şubeler:
              </span>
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
                    className={`px-2.5 py-1 rounded-md font-bold cursor-pointer border ${
                      isMatched
                        ? 'bg-slate-800 text-white border-slate-900'
                        : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-50'
                    }`}
                  >
                    {cls.name} ({cls.gradeLevel} · {cls.subject})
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
          className="bg-slate-100 border border-slate-300 text-slate-900 px-4 py-3 rounded-xl text-sm font-medium flex items-center gap-2"
        >
          <Check className="w-4 h-4 text-blue-900 shrink-0" />
          {saveNotification}
        </div>
      )}

      {/* EDITOR VIEW */}
      {isEditing && draftRubric ? (
        <form onSubmit={handleSaveDraft} className="space-y-6">
          <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 pb-4">
              <div>
                <h2 className="text-lg font-bold text-slate-900">
                  Rubrik Şablonu Düzenleyici
                </h2>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setIsEditing(false);
                    setDraftRubric(null);
                    setValidationErrors([]);
                  }}
                  className="px-4 py-2 text-xs font-semibold text-slate-600 bg-slate-100 rounded-lg hover:bg-slate-200 cursor-pointer"
                >
                  İptal
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 text-xs font-semibold text-white bg-blue-900 rounded-lg hover:bg-blue-950 flex items-center gap-1.5 cursor-pointer shadow-xs"
                >
                  <Check className="w-4 h-4" />
                  Doğrula ve Kaydet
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
                    Rubrik Doğrulama Hataları ({validationErrors.length}): Kaydetmeden önce düzeltilmelidir
                  </span>
                  {!isDualBookSpeakingRubric(draftRubric) &&
                    (totalDraftPoints !== 100 || totalDraftWeight !== 100) && (
                      <button
                        type="button"
                        onClick={handleBalanceWeights}
                        className="px-2.5 py-1 text-xs font-bold text-white bg-red-700 hover:bg-red-800 rounded-md cursor-pointer"
                      >
                        Puan ve Ağırlıkları 100&apos;e Eşitle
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

            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              <div>
                <label
                  htmlFor="rubric-title-input"
                  className="block text-xs font-semibold text-slate-700 mb-1"
                >
                  Rubrik Başlığı
                </label>
                <input
                  id="rubric-title-input"
                  type="text"
                  required
                  value={draftRubric.title}
                  onChange={(e) =>
                    setDraftRubric({ ...draftRubric, title: e.target.value })
                  }
                  className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-900"
                />
              </div>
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
                    <div>
                      <label
                        htmlFor="rubric-grade-input"
                        className="block text-xs font-semibold text-slate-700 mb-1"
                      >
                        Sınıf Düzeyi (Kademe)
                      </label>
                      <select
                        id="rubric-grade-input"
                        disabled={isCourseLocked}
                        value={draftRubric.gradeLevel || '11. Sınıf'}
                        onChange={(e) =>
                          setDraftRubric({
                            ...draftRubric,
                            gradeLevel: e.target.value,
                          })
                        }
                        title={
                          isCourseLocked
                            ? 'Yerleşik ders rubriğinin kademesi sabitlenmiştir; farklı kademede kullanmak için kopyalayın.'
                            : undefined
                        }
                        className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-900 disabled:bg-slate-100 disabled:text-slate-500 disabled:cursor-not-allowed"
                      >
                        {STANDARD_GRADE_LEVELS.map((grade) => (
                          <option key={grade} value={grade}>
                            {grade}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label
                        htmlFor="rubric-subject-input"
                        className="block text-xs font-semibold text-slate-700 mb-1"
                      >
                        Ders / Alan
                      </label>
                      <select
                        id="rubric-subject-input"
                        disabled={isCourseLocked}
                        value={draftRubric.subject}
                        onChange={(e) =>
                          setDraftRubric({
                            ...draftRubric,
                            subject: e.target.value,
                          })
                        }
                        title={
                          isCourseLocked
                            ? 'Yerleşik ders rubriğinin branşı sabitlenmiştir; farklı derste kullanmak için kopyalayın.'
                            : undefined
                        }
                        className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-900 disabled:bg-slate-100 disabled:text-slate-500 disabled:cursor-not-allowed"
                      >
                        {STANDARD_SUBJECTS.map((subj) => (
                          <option key={subj} value={subj}>
                            {subj}
                          </option>
                        ))}
                      </select>
                    </div>
                  </>
                );
              })()}
            </div>

            <div>
              <label
                htmlFor="rubric-desc-input"
                className="block text-xs font-semibold text-slate-700 mb-1"
              >
                Rubrik Açıklaması ve Kullanım Amacı
              </label>
              <input
                id="rubric-desc-input"
                type="text"
                value={draftRubric.description}
                onChange={(e) =>
                  setDraftRubric({ ...draftRubric, description: e.target.value })
                }
                className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-900"
              />
            </div>

            {/* Points & Weight Summary Bar */}
            <div className="flex flex-wrap items-center justify-between gap-3 bg-slate-50 border border-slate-200 rounded-xl p-3.5">
              <div className="flex flex-wrap items-center gap-4">
                {isDualBookSpeakingRubric(draftRubric) ? (
                  <div className="flex flex-wrap items-center gap-2">
                    <Scale className="w-4 h-4 text-blue-900" />
                    <span className="text-xs font-semibold text-slate-700">
                      Tek Değerlendirme, İki Sonuç:
                    </span>
                    <span className="font-mono-num text-xs font-bold px-2.5 py-0.5 rounded bg-blue-900 text-white">
                      1. Kitap İçeriği (70 Puan) + 2. Ortak Konuşma (100 Puan) → 2 Ayrı 100&apos;lük Not
                    </span>
                  </div>
                ) : (
                  <>
                    <div className="flex items-center gap-2">
                      <Scale className="w-4 h-4 text-slate-600" />
                      <span className="text-xs font-semibold text-slate-700">
                        Toplam Kriter Puanı:
                      </span>
                      <span
                        className={`font-mono-num text-sm font-bold px-2 py-0.5 rounded ${
                          totalDraftPoints === 100
                            ? 'bg-blue-900 text-white'
                            : 'bg-amber-100 text-amber-900'
                        }`}
                      >
                        {totalDraftPoints} / 100 Puan
                      </span>
                    </div>
                    <div className="flex items-center gap-2">
                      <span className="text-xs font-semibold text-slate-700">
                        Toplam Ağırlık:
                      </span>
                      <span
                        className={`font-mono-num text-sm font-bold px-2 py-0.5 rounded ${
                          totalDraftWeight === 100
                            ? 'bg-blue-900 text-white'
                            : 'bg-amber-100 text-amber-900'
                        }`}
                      >
                        %{totalDraftWeight}
                      </span>
                    </div>
                  </>
                )}
              </div>

              <div className="flex items-center gap-2">
                {!isDualBookSpeakingRubric(draftRubric) && (
                  <button
                    type="button"
                    onClick={handleBalanceWeights}
                    className="px-3 py-1.5 text-xs font-semibold text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-100 cursor-pointer"
                  >
                    Puanları Eşitle (100 Puan)
                  </button>
                )}
                <button
                  type="button"
                  onClick={handleAddCriterionToDraft}
                  className="px-3 py-1.5 text-xs font-semibold text-white bg-blue-900 border border-blue-900 rounded-lg hover:bg-blue-950 flex items-center gap-1 cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" />
                  Ölçüt Ekle ({draftRubric.criteria.length})
                </button>
              </div>
            </div>
          </div>

          {/* Criteria Editor Cards */}
          <div className="space-y-4">
            {draftRubric.criteria.map((crit, cIdx) => (
              <div
                key={crit.id}
                className="bg-white border border-slate-200 rounded-xl p-5 space-y-4"
              >
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-slate-100">
                  <div className="flex items-center gap-2 flex-1">
                    <span className="font-mono-num text-xs font-bold px-2.5 py-1 rounded bg-slate-100 text-slate-800 border border-slate-300">
                      {String(cIdx + 1).padStart(2, '0')}
                    </span>
                    <input
                      type="text"
                      aria-label={`${cIdx + 1}. Ölçüt Başlığı`}
                      value={crit.title}
                      onChange={(e) => {
                        const updated = draftRubric.criteria.map((item, i) =>
                          i === cIdx ? { ...item, title: e.target.value } : item
                        );
                        setDraftRubric({ ...draftRubric, criteria: updated });
                      }}
                      placeholder="Ölçüt Başlığı"
                      className="flex-1 px-3 py-1.5 text-sm font-bold text-slate-900 bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-900"
                    />
                    <input
                      type="text"
                      aria-label={`${cIdx + 1}. Ölçüt Kategorisi`}
                      value={crit.category}
                      onChange={(e) => {
                        const updated = draftRubric.criteria.map((item, i) =>
                          i === cIdx ? { ...item, category: e.target.value } : item
                        );
                        setDraftRubric({ ...draftRubric, criteria: updated });
                      }}
                      placeholder="Kategori"
                      className="w-36 px-3 py-1.5 text-xs text-slate-700 bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-900"
                    />
                  </div>

                  <div className="flex flex-wrap items-center gap-3">
                    <label
                      htmlFor={`crit-points-${crit.id}`}
                      className="text-xs font-bold text-slate-800 bg-slate-100 border border-slate-300 px-2.5 py-1 rounded-lg flex items-center gap-1.5"
                    >
                      Kriter Puanı:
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
                        className="w-14 px-2 py-0.5 text-sm font-mono-num font-bold text-slate-900 bg-white border border-slate-300 rounded focus:outline-none focus:ring-2 focus:ring-blue-900 text-right"
                      />
                      <span>Puan</span>
                    </label>

                    <label
                      htmlFor={`crit-weight-${crit.id}`}
                      className="text-xs font-semibold text-slate-600 flex items-center gap-1"
                    >
                      Ağırlık (%):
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
                        className="w-14 px-2 py-1 text-sm font-mono-num font-bold text-slate-900 bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-900 text-right"
                      />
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
                        aria-label={`${crit.title} ölçütünü sil`}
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
                  } gap-3`}
                >
                  {crit.levels.map((lvl, lIdx) => (
                    <div
                      key={lvl.level}
                      className="p-3 rounded-lg bg-slate-50 border border-slate-200 space-y-1.5"
                    >
                      <div className="flex items-center justify-between gap-2 text-xs font-bold text-slate-800">
                        <span className="truncate">
                          {crit.levels.length === 3 &&
                          draftRubric.maxLevelPoints === 2
                            ? `${lvl.label} (%${Math.round(
                                (lvl.points / 2) * 100
                              )})`
                            : `${lvl.level}. Düzey (${lvl.label})`}
                        </span>
                        <label
                          htmlFor={`lvl-pts-${crit.id}-${lvl.level}`}
                          className="flex items-center gap-1 text-[11px] font-mono-num text-blue-900 shrink-0"
                        >
                          <input
                            id={`lvl-pts-${crit.id}-${lvl.level}`}
                            type="number"
                            min={0}
                            max={100}
                            aria-label={`${crit.title} - ${lvl.label} puanı`}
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
                            className="w-12 px-1.5 py-0.5 text-xs font-mono-num font-bold text-slate-900 bg-white border border-slate-300 rounded text-right focus:outline-none focus:ring-1 focus:ring-blue-900"
                          />
                          <span>P</span>
                        </label>
                      </div>
                      <textarea
                        rows={2}
                        aria-label={`${crit.title} - ${lvl.label} açıklaması`}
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
                        className="w-full text-xs text-slate-700 border border-slate-200 rounded p-1.5 focus:outline-none focus:ring-1 focus:ring-blue-900"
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
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* Left: Rubric List */}
          <aside className="lg:col-span-4 bg-white border border-slate-200 rounded-xl p-4 space-y-3">
            <h2 className="text-base font-bold text-slate-900">
              Seçili Sınıf ve Ders Rubrikleri ({filteredRubrics.length})
            </h2>
            <div className="space-y-2">
              {filteredRubrics.map((rub) => {
                const isSelected = activeRubric?.id === rub.id;
                const totalRubricPts = rub.criteria.reduce(
                  (s, c) => s + Number(c.maxPoints ?? c.weight ?? 0),
                  0
                );
                const vCheck = validateRubric(rub);
                const effGrade = getEffectiveRubricGradeLevel(rub);
                return (
                  <button
                    key={rub.id}
                    type="button"
                    onClick={() => {
                      setSelectedRubricId(rub.id);
                      setConfirmDeleteRubricId(null);
                    }}
                    className={`w-full text-left p-3.5 rounded-lg border transition-colors cursor-pointer ${
                      isSelected
                        ? 'bg-slate-100 border-2 border-blue-900 text-slate-900 shadow-2xs'
                        : 'bg-white border-slate-200 hover:bg-slate-50 text-slate-700'
                    }`}
                  >
                    <div className="flex items-center justify-between text-xs text-slate-500 mb-0.5 font-mono-num">
                      <span>
                        {effGrade} · {rub.subject} · {rub.criteria.length} Ölçüt
                      </span>
                      {vCheck.isValid ? (
                        <span className="text-[10px] font-bold text-slate-700 bg-slate-200/80 px-1.5 py-0.5 rounded">
                          {isDualBookSpeakingRubric(rub)
                            ? '100P + 100P (2 Not)'
                            : `${totalRubricPts}P`}
                        </span>
                      ) : (
                        <span className="text-[10px] font-bold text-amber-800 bg-amber-50 px-1.5 py-0.5 rounded">
                          Düzenlenmeli
                        </span>
                      )}
                    </div>
                    <div className="text-sm font-bold text-slate-900">{rub.title}</div>
                  </button>
                );
              })}
              {filteredRubrics.length === 0 && (
                <div className="py-6 px-3 text-center text-xs text-slate-600 space-y-2 bg-slate-50 rounded-lg border border-slate-200">
                  <div className="font-bold text-slate-800">
                    {!activeGradeFilter || !activeSubjectFilter
                      ? 'Sınıf Düzeyi ve Ders Seçiniz'
                      : `${activeGradeFilter} · ${activeSubjectFilter} İçin Rubrik Bulunmuyor`}
                  </div>
                  <p>
                    8 adet Türk Dili ve Edebiyatı rubriği yalnızca{' '}
                    <strong>11. Sınıf — Türk Dili ve Edebiyatı</strong> dersi
                    seçildiğinde gösterilir.
                  </p>
                  <button
                    type="button"
                    onClick={() => {
                      handleSetGradeFilter('11. Sınıf');
                      handleSetSubjectFilter('Türk Dili ve Edebiyatı');
                    }}
                    className="px-3 py-1.5 rounded-lg bg-blue-900 text-white font-bold hover:bg-blue-950 cursor-pointer inline-flex items-center gap-1"
                  >
                    11. Sınıf · Türk Dili ve Edebiyatı Seç
                  </button>
                </div>
              )}
            </div>
          </aside>

          {/* Right: Active Rubric Matrix Table */}
          <div className="lg:col-span-8 bg-white border border-slate-200 rounded-xl p-6 space-y-5">
            {activeRubric ? (
              <>
                <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-4 pb-4 border-b border-slate-200">
                  <div>
                    <div className="text-xs text-slate-500 mb-1 flex flex-wrap items-center gap-2">
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-blue-50 text-blue-950 border border-blue-200 font-bold">
                        {getEffectiveRubricGradeLevel(activeRubric)}
                      </span>
                      <span className="font-semibold text-slate-700">
                        {activeRubric.subject}
                      </span>
                      <span>·</span>
                      <span className="font-mono-num">{activeRubric.createdAt}</span>
                      {deletionImpact && deletionImpact.usedInSessionsCount > 0 && (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-slate-100 text-slate-800 border border-slate-300 font-semibold">
                          {deletionImpact.usedInSessionsCount} oturum
                        </span>
                      )}
                    </div>
                    <h2 className="text-xl font-bold text-slate-900">
                      {activeRubric.title}
                    </h2>
                    <p className="text-sm text-slate-600 mt-1">
                      {activeRubric.description}
                    </p>
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() => handleStartEdit(activeRubric)}
                      className="px-3.5 py-2 text-xs font-bold text-white bg-blue-900 border border-blue-900 rounded-lg hover:bg-blue-950 flex items-center gap-1.5 cursor-pointer whitespace-nowrap shadow-2xs"
                    >
                      <Edit3 className="w-3.5 h-3.5" />
                      Rubriği Düzenle
                    </button>
                    <button
                      type="button"
                      onClick={() => handleDuplicateRubric(activeRubric)}
                      className="px-3 py-2 text-xs font-semibold text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
                    >
                      <Copy className="w-3.5 h-3.5" />
                      Çoğalt
                    </button>
                    <button
                      type="button"
                      onClick={() => setConfirmDeleteRubricId(activeRubric.id)}
                      aria-label={`${activeRubric.title} rubriğini sil`}
                      className="p-2 text-slate-400 hover:text-red-600 cursor-pointer"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>

                {confirmDeleteRubricId === activeRubric.id && (
                  <div className="bg-amber-50 border border-amber-300 rounded-xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    <div className="text-xs text-amber-950 space-y-0.5">
                      <div className="font-bold">
                        &ldquo;{activeRubric.title}&rdquo; şablonunu silmek istediğinize emin misiniz?
                      </div>
                      <div>
                        {deletionImpact && deletionImpact.usedInSessionsCount > 0
                          ? `Bu rubrik ${deletionImpact.usedInSessionsCount} oturumda kullanılmıştır. Silinse dahi geçmiş oturumların dondurulmuş rubrik anlık görüntüsü (rubricSnapshot) korunur ve geçmiş notlar etkilenmez.`
                          : 'Bu rubrik henüz hiçbir oturumda kullanılmamıştır.'}
                      </div>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      <button
                        type="button"
                        onClick={() => setConfirmDeleteRubricId(null)}
                        className="px-3 py-1.5 text-xs font-semibold text-slate-700 bg-white border border-slate-300 rounded-lg cursor-pointer"
                      >
                        Vazgeç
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
                        Şablonu Sil (Geçmişi Koru)
                      </button>
                    </div>
                  </div>
                )}

                {isDualBookSpeakingRubric(activeRubric) && (
                  <div
                    data-testid="rubric-dual-scoring-banner"
                    className="bg-blue-50/80 border border-blue-200 rounded-xl p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs text-slate-800"
                  >
                    <div>
                      <span className="font-bold text-blue-950">
                        Tek Değerlendirme, İki Sonuç Sistemi:
                      </span>{' '}
                      {activeRubric.scoringMode === 'dual_weighted_book_and_speaking' ? (activeRubric.version ?? 0) >= 8 ? 'Kitap notunda K1–K4 70, K5–K7 onar puandır. Konuşma notunda K5–K10 sırasıyla 20, 20, 20, 20, 10, 10 puandır.' : (activeRubric.version ?? 0) >= 7 ? 'Kitap notunda K1–K4 70, K5–K7 onar puandır. K8–K10 yalnızca konuşma sınavında kullanılır. Konuşma notunda K1 10, K5–K10 sırasıyla 15, 20, 20, 15, 15, 5 puandır.' : 'Kitap notunda K5–K10 beşer puandır; konuşma notunda K1 10, K5–K10 sırasıyla 15, 20, 20, 15, 15, 5 puandır.' : 'Dört içerik ve altı konuşma ölçütü birer kez puanlanır.'}
                    </div>
                    <div className="flex flex-wrap items-center gap-1.5 shrink-0 font-mono-num font-bold">
                      <span className="px-2 py-0.5 rounded bg-blue-900 text-white">
                        {activeRubric.scoringMode === 'dual_weighted_book_and_speaking' ? 'Kitap: İçerik 70 + Sunum 30' : 'Kitap: İçerik 70 + Konuşmanın %30’u'}
                      </span>
                      <span className="px-2 py-0.5 rounded bg-emerald-800 text-white">
                        {activeRubric.scoringMode === 'dual_weighted_book_and_speaking' && (activeRubric.version ?? 0) < 8 ? 'Konuşma: K1 10 + Konuşma 90' : 'Konuşma: 6 ölçüt 100'}
                      </span>
                    </div>
                  </div>
                )}

                {/* Rubric Matrix Table */}
                <div className="border border-slate-200 rounded-xl overflow-x-auto">
                  <table className="w-full text-left border-collapse min-w-[720px]">
                    <thead>
                      <tr className="bg-slate-100 border-b border-slate-200 text-xs font-bold text-slate-800">
                        <th className="py-3 px-4 w-48">Ölçüt · Puan & Ağırlık</th>
                        {(activeRubric.criteria[0]?.levels || []).map((lvl) => {
                          const isThreeLevel =
                            activeRubric.criteria[0]?.levels.length === 3 &&
                            activeRubric.maxLevelPoints === 2;
                          return (
                            <th
                              key={lvl.level}
                              className="py-3 px-3 border-l border-slate-200 bg-slate-50 text-slate-800"
                            >
                              {isThreeLevel
                                ? `${lvl.label} (%${Math.round(
                                    (lvl.points / 2) * 100
                                  )})`
                                : `${lvl.level}. Düzey — ${lvl.label}`}
                            </th>
                          );
                        })}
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
                            <td className="py-3 px-4 bg-slate-50/60">
                              <span className="text-[11px] text-slate-500 block">
                                {idx + 1 < 10 ? `0${idx + 1}` : idx + 1}. {crit.category}
                              </span>
                              {isDual && (
                                <span
                                  className={`inline-block mt-0.5 px-1.5 py-0.5 rounded text-[10px] font-bold ${
                                    critSec === 'speaking'
                                      ? 'bg-emerald-100 text-emerald-900 border border-emerald-300'
                                      : 'bg-blue-100 text-blue-900 border border-blue-300'
                                  }`}
                                >
                                  {critSec === 'speaking'
                                    ? '2. Ortak Konuşma (100P)'
                                    : '1. Kitap İçeriği (70P)'}
                                </span>
                              )}
                              <span className="font-bold text-slate-900 text-sm block mt-0.5">
                                {crit.title}
                              </span>
                              <span className="font-mono-num text-xs font-bold text-blue-900 mt-1 block">
                                {isDual
                                  ? `${critMaxPts} Puan`
                                  : `${critMaxPts} Puan · %${crit.weight}`}
                              </span>
                            </td>
                            {crit.levels.map((lvl) => {
                              const pct = Math.round(
                                (lvl.points / maxLvlPts) * 100
                              );
                              const earnedPts = Math.ceil(
                                (lvl.points / maxLvlPts) * critMaxPts
                              );
                              return (
                                <td
                                  key={lvl.level}
                                  className="py-3 px-3 text-slate-600 leading-relaxed border-l border-slate-100"
                                >
                                  <div className="mb-1">
                                    <span className="font-mono-num text-[11px] font-bold px-2 py-0.5 rounded bg-slate-100 text-slate-800 border border-slate-300">
                                      {isThreeLevel
                                        ? `%${pct} · ${earnedPts} Puan`
                                        : `${lvl.points} Puan`}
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
              <div className="py-12 text-center space-y-3">
                <div className="text-base font-bold text-slate-900">
                  {!activeGradeFilter || !activeSubjectFilter
                    ? 'Rubrikleri Görüntülemek İçin Sınıf ve Ders Seçin'
                    : `${activeGradeFilter} · ${activeSubjectFilter} İçin Kayıtlı Rubrik Bulunmuyor`}
                </div>
                <p className="text-xs text-slate-600 max-w-md mx-auto">
                  Türk Dili ve Edebiyatı dersine ait 8 rubrik yalnızca{' '}
                  <strong>11. Sınıf — Türk Dili ve Edebiyatı</strong> seçildiğinde
                  listelenir. Yukarıdan sınıf/ders seçebilir veya yeni bir rubrik
                  oluşturabilirsiniz.
                </p>
                <div className="flex flex-wrap items-center justify-center gap-2 pt-1">
                  <button
                    type="button"
                    onClick={() => {
                      handleSetGradeFilter('11. Sınıf');
                      handleSetSubjectFilter('Türk Dili ve Edebiyatı');
                    }}
                    className="px-4 py-2 text-xs font-bold text-white bg-blue-900 hover:bg-blue-950 rounded-lg inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <BookOpen className="w-3.5 h-3.5" />
                    11. Sınıf · Türk Dili ve Edebiyatı (8 Rubrik)
                  </button>
                  <button
                    type="button"
                    onClick={handleStartCreateNew}
                    className="px-4 py-2 text-xs font-bold text-slate-800 bg-slate-100 hover:bg-slate-200 border border-slate-300 rounded-lg inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    Yeni Rubrik Oluştur
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
